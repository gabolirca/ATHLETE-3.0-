-- ATHLETE · Entrada al gimnasio con QR (gimnasios sin control de acceso).
--  1) Cada socio tiene una credencial con un secreto. Su teléfono arma un código que cambia cada 20 segundos, también sin
--     internet; una captura de pantalla deja de servir en alrededor de un minuto.
--  2) Recepción lee el código en el panel: la base dice quién es y si su membresía está vigente, y anota la entrada.
--  3) El dueño lo prende en su gimnasio; viene apagado. Mundo Fit queda fuera (tiene su propio control de acceso).
--  Todo son tablas nuevas: no cambia ninguna tabla ni función que use Mundo Fit.

create table athlete3_private.gym_entry_settings (
  gym_id uuid primary key references athlete3.gyms (id) on delete cascade,
  enabled boolean not null default false,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) on delete set null
);
create table athlete3_private.entry_credentials (
  user_id uuid primary key references auth.users (id) on delete cascade,
  id uuid not null unique default gen_random_uuid(),
  secret bytea not null check (octet_length(secret) = 32),
  created_at timestamptz not null default now()
);
create table athlete3_private.gym_entries (
  id bigint generated always as identity primary key,
  gym_id uuid not null references athlete3.gyms (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  branch_slug text,
  method text not null check (method in ('qr', 'manual')),
  result text not null check (result in ('ok', 'grace', 'expired', 'pending', 'other_branch')),
  allowed boolean not null,
  entered_at timestamptz not null default now(),
  registered_by uuid references auth.users (id) on delete set null,
  foreign key (gym_id, branch_slug) references athlete3_private.gym_branches (gym_id, slug) on update cascade
);
create index gym_entries_gym_time on athlete3_private.gym_entries (gym_id, entered_at desc);
create index gym_entries_user_time on athlete3_private.gym_entries (user_id, entered_at desc);

do $$
declare t text;
begin
  foreach t in array array['gym_entry_settings', 'entry_credentials', 'gym_entries'] loop
    execute format('alter table athlete3_private.%I enable row level security', t);
    execute format('alter table athlete3_private.%I force row level security', t);
    execute format('revoke all on athlete3_private.%I from public, anon, authenticated', t);
    execute format('grant all on athlete3_private.%I to service_role', t);
  end loop;
end $$;

create function athlete3_private.entry_enabled(p_gym uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from athlete3_private.gym_entry_settings s join athlete3.gyms g on g.id = s.gym_id
    where s.gym_id = p_gym and s.enabled and g.status = 'active' and g.id <> athlete3_private.mundo_fit_id())
$$;

-- HMAC-SHA256 con llave de 32 bytes, sin depender de extensiones.
create function athlete3_private.hmac256(p_key bytea, p_msg bytea)
returns bytea language plpgsql immutable strict set search_path = '' as $$
declare
  k bytea := p_key || decode(repeat('00', 64 - octet_length(p_key)), 'hex');
  i_pad bytea := k; o_pad bytea := k;
begin
  for i in 0..63 loop
    i_pad := set_byte(i_pad, i, get_byte(k, i) # 54);
    o_pad := set_byte(o_pad, i, get_byte(k, i) # 92);
  end loop;
  return sha256(o_pad || sha256(i_pad || p_msg));
end;
$$;

-- ATH1.<credencial>.<ventana>.<firma>, en mayúsculas para que el QR sea más fácil de leer.
create function athlete3_private.entry_code(p_id uuid, p_secret bytea, p_window bigint)
returns text language sql immutable set search_path = '' as $$
  select b || '.' || upper(left(encode(athlete3_private.hmac256(p_secret, convert_to(b, 'UTF8')), 'hex'), 16))
  from (select 'ATH1.' || upper(replace(p_id::text, '-', '')) || '.' || p_window as b) x
$$;

-- ---------- App: mi credencial ----------
create function athlete3.my_entry_pass()
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  v_uid uuid := athlete3_private.require_user_id();
  v_gyms jsonb;
  c athlete3_private.entry_credentials;
begin
  select jsonb_agg(m.gym_id) into v_gyms from athlete3_private.gym_members m where m.user_id = v_uid and athlete3_private.entry_enabled(m.gym_id);
  if v_gyms is null then return jsonb_build_object('gyms', '[]'::jsonb); end if;
  insert into athlete3_private.entry_credentials (user_id, secret)
  values (v_uid, sha256(convert_to(gen_random_uuid()::text || gen_random_uuid()::text || gen_random_uuid()::text, 'UTF8')))
  on conflict (user_id) do nothing;
  select * into c from athlete3_private.entry_credentials where user_id = v_uid;
  return jsonb_build_object('gyms', v_gyms, 'id', upper(replace(c.id::text, '-', '')), 'secret', encode(c.secret, 'hex'),
    'stepSeconds', 20, 'now', floor(extract(epoch from clock_timestamp()) * 1000)::bigint);
end;
$$;

-- ---------- Panel ----------
-- Dice si pasa y lo anota. Quien ya entró hace menos de 10 minutos sale como repetido y no se cuenta dos veces.
create function athlete3_private.register_entry(p_gym uuid, p_user uuid, p_branch text, p_method text, p_by uuid)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  v_status jsonb := athlete3_private.membership_status(p_gym, p_user);
  v_state text := v_status ->> 'state';
  v_result text;
  v_allowed boolean;
  v_last timestamptz;
  p athlete3_private.gym_plans;
begin
  if v_status is null or not exists (select 1 from athlete3_private.gym_members m where m.gym_id = p_gym and m.user_id = p_user) then
    return jsonb_build_object('result', 'not_member', 'allowed', false); -- no se dice quién es: no es socio de aquí
  end if;
  select * into p from athlete3_private.gym_plans x where x.gym_id = p_gym and x.slug = v_status ->> 'planSlug';
  v_result := case v_state when 'active' then 'ok' when 'grace' then 'grace' when 'expired' then 'expired' else 'pending' end;
  if v_result in ('ok', 'grace') and p_branch is not null and not coalesce(p.all_branches, false)
     and not (p_branch = any (coalesce(p.branches, array[v_status ->> 'branchSlug']))) then
    v_result := 'other_branch';
  end if;
  v_allowed := v_result in ('ok', 'grace');
  perform pg_advisory_xact_lock(hashtextextended(p_gym::text || p_user::text, 7));
  if v_allowed then
    select max(e.entered_at) into v_last from athlete3_private.gym_entries e
    where e.gym_id = p_gym and e.user_id = p_user and e.allowed and e.entered_at > now() - interval '10 minutes';
  end if;
  if v_last is null then
    insert into athlete3_private.gym_entries (gym_id, user_id, branch_slug, method, result, allowed, registered_by)
    values (p_gym, p_user, p_branch, p_method, v_result, v_allowed, p_by);
  end if;
  return jsonb_build_object('result', v_result, 'allowed', v_allowed, 'repeatedAt', v_last,
    'userId', p_user, 'name', athlete3_private.display_name_of(p_user),
    'photo', (select a.path from athlete3_private.user_avatars a where a.user_id = p_user),
    'planName', p.name, 'validUntil', v_status -> 'validUntil', 'graceDaysLeft', v_status -> 'graceDaysLeft',
    'branchName', (select b.name from athlete3_private.gym_branches b where b.gym_id = p_gym and b.slug = v_status ->> 'branchSlug'));
end;
$$;

create function athlete3_private.require_entry_desk(p_gym uuid, p_branch text)
returns uuid language plpgsql stable security definer set search_path = '' as $$
declare v_uid uuid := athlete3_private.require_gym_role(p_gym, array['staff', 'owner']);
begin
  if not athlete3_private.entry_enabled(p_gym) then
    raise exception using errcode = '42501', message = 'ATHLETE:INVALID_STATE', detail = 'la entrada con QR está apagada en este gimnasio';
  end if;
  if p_branch is not null and not exists (select 1 from athlete3_private.gym_branches b where b.gym_id = p_gym and b.slug = p_branch) then
    raise exception using errcode = '22023', message = 'ATHLETE:VALIDATION_FAILED', detail = 'sede no válida';
  end if;
  return v_uid;
end;
$$;

create function athlete3.staff_check_in(p_gym_id uuid, p_code text, p_branch text default null)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  v_by uuid := athlete3_private.require_entry_desk(p_gym_id, p_branch);
  v_code text := upper(regexp_replace(coalesce(p_code, ''), '\s', '', 'g'));
  v_parts text[];
  v_now bigint := floor(extract(epoch from clock_timestamp()) / 20)::bigint;
  c athlete3_private.entry_credentials;
begin
  perform athlete3_private.consume_rate_limit('entry_check_in', 120, 60);
  if v_code !~ '^ATH1\.[0-9A-F]{32}\.[0-9]{1,12}\.[0-9A-F]{16}$' then return jsonb_build_object('result', 'invalid', 'allowed', false); end if;
  v_parts := string_to_array(v_code, '.');
  select * into c from athlete3_private.entry_credentials x where x.id = v_parts[2]::uuid;
  if c.user_id is null or v_code <> athlete3_private.entry_code(c.id, c.secret, v_parts[3]::bigint) then
    return jsonb_build_object('result', 'invalid', 'allowed', false);
  end if;
  if abs(v_parts[3]::bigint - v_now) > 3 then return jsonb_build_object('result', 'old_code', 'allowed', false); end if;
  return athlete3_private.register_entry(p_gym_id, c.user_id, p_branch, 'qr', v_by);
end;
$$;

-- Sin teléfono a la mano: recepción busca a la persona y la registra.
create function athlete3.staff_check_in_person(p_gym_id uuid, p_user_id uuid, p_branch text default null)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare v_by uuid := athlete3_private.require_entry_desk(p_gym_id, p_branch);
begin
  perform athlete3_private.consume_rate_limit('entry_check_in', 120, 60);
  return athlete3_private.register_entry(p_gym_id, p_user_id, p_branch, 'manual', v_by);
end;
$$;

-- Lo de hoy: cuántas personas entraron, cuántas en la última hora y las 40 más recientes.
create function athlete3.staff_entries_today(p_gym_id uuid, p_branch text default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_from timestamptz;
begin
  perform athlete3_private.require_gym_role(p_gym_id, array['staff', 'owner']);
  if not athlete3_private.entry_enabled(p_gym_id) then return jsonb_build_object('enabled', false); end if;
  select date_trunc('day', now() at time zone g.time_zone) at time zone g.time_zone into v_from from athlete3.gyms g where g.id = p_gym_id;
  return (with e as (select * from athlete3_private.gym_entries x where x.gym_id = p_gym_id and x.entered_at >= v_from and (p_branch is null or x.branch_slug = p_branch))
    select jsonb_build_object('enabled', true,
      'people', (select count(distinct user_id) from e where allowed),
      'lastHour', (select count(distinct user_id) from e where allowed and entered_at > now() - interval '1 hour'),
      'recent', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'at', r.entered_at, 'name', athlete3_private.display_name_of(r.user_id),
          'result', r.result, 'allowed', r.allowed, 'method', r.method) order by r.entered_at desc)
        from (select * from e order by entered_at desc limit 40) r), '[]'::jsonb)));
end;
$$;

create function athlete3.owner_set_entry(p_gym_id uuid, p_enabled boolean)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare v_by uuid := athlete3_private.require_gym_role(p_gym_id, array['owner']);
begin
  if p_gym_id = athlete3_private.mundo_fit_id() then
    raise exception using errcode = '42501', message = 'ATHLETE:FORBIDDEN', detail = 'este gimnasio tiene su propio control de acceso';
  end if;
  insert into athlete3_private.gym_entry_settings (gym_id, enabled, updated_by) values (p_gym_id, coalesce(p_enabled, false), v_by)
  on conflict (gym_id) do update set enabled = excluded.enabled, updated_at = now(), updated_by = excluded.updated_by;
  return jsonb_build_object('enabled', coalesce(p_enabled, false));
end;
$$;

-- Recepción ve la foto de los socios de su gimnasio solo si ahí está prendida la entrada.
create function athlete3_private.can_see_entry_photo(p_viewer uuid, p_owner uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from athlete3_private.gym_staff s join athlete3_private.gym_members m on m.gym_id = s.gym_id and m.user_id = p_owner
    where s.user_id = p_viewer and s.role in ('staff', 'owner') and athlete3_private.entry_enabled(s.gym_id))
$$;

revoke all on function athlete3_private.entry_enabled(uuid) from public, anon, authenticated;
revoke all on function athlete3_private.hmac256(bytea, bytea) from public, anon, authenticated;
revoke all on function athlete3_private.entry_code(uuid, bytea, bigint) from public, anon, authenticated;
revoke all on function athlete3_private.register_entry(uuid, uuid, text, text, uuid) from public, anon, authenticated;
revoke all on function athlete3_private.require_entry_desk(uuid, text) from public, anon, authenticated;
revoke all on function athlete3_private.can_see_entry_photo(uuid, uuid) from public, anon;
grant execute on function athlete3_private.can_see_entry_photo(uuid, uuid) to authenticated;
revoke all on function athlete3.my_entry_pass() from public, anon;
revoke all on function athlete3.staff_check_in(uuid, text, text) from public, anon;
revoke all on function athlete3.staff_check_in_person(uuid, uuid, text) from public, anon;
revoke all on function athlete3.staff_entries_today(uuid, text) from public, anon;
revoke all on function athlete3.owner_set_entry(uuid, boolean) from public, anon;
grant execute on function athlete3.my_entry_pass() to authenticated;
grant execute on function athlete3.staff_check_in(uuid, text, text) to authenticated;
grant execute on function athlete3.staff_check_in_person(uuid, uuid, text) to authenticated;
grant execute on function athlete3.staff_entries_today(uuid, text) to authenticated;
grant execute on function athlete3.owner_set_entry(uuid, boolean) to authenticated;

do $$
begin
  if exists (select 1 from information_schema.tables where table_schema = 'storage' and table_name = 'objects') then
    execute $p$create policy "avatars_entry_desk_read" on storage.objects for select to authenticated
      using (bucket_id = 'avatars' and athlete3_private.can_see_entry_photo((select auth.uid()), ((storage.foldername(name))[1])::uuid))$p$;
  end if;
end $$;
