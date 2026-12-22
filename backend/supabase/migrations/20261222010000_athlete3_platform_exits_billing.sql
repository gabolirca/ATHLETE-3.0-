-- Panel ATHLETE (LIRCA): usuarios por gimnasio, bajas para invitar a ATHLETE y cobro por gimnasio.
-- Aquí SÍ entra Mundo Fit (solo lectura): sus socios y sus bajas también le aparecen a LIRCA.
--  * Baja = el gimnasio lo quitó en su panel (queda registro) o dejó de pagar (venció y pasaron sus días de gracia).
--  * Cobro = socios con membresía vigente en el mes (los que siguen pagando), no todos los que alguna vez entraron.

-- 1) Registro de bajas: antes se borraba la fila del socio y no quedaba historia.
create table if not exists athlete3_private.gym_member_exits (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references athlete3.gyms (id) on delete cascade,
  user_id uuid not null,               -- sin FK: si la cuenta se borra, la baja deja de listarse
  reason text not null default 'removed' check (reason in ('removed', 'expired')),
  branch_slug text,
  plan_slug text,
  valid_until date,
  left_at timestamptz not null default now(),
  invited_at timestamptz,
  invited_by uuid,
  opt_out_token uuid not null default gen_random_uuid(),
  opted_out_at timestamptz
);
create index if not exists gym_member_exits_user_idx on athlete3_private.gym_member_exits (user_id, left_at desc);
create unique index if not exists gym_member_exits_token_idx on athlete3_private.gym_member_exits (opt_out_token);
alter table athlete3_private.gym_member_exits enable row level security;
alter table athlete3_private.gym_member_exits force row level security;
revoke all on athlete3_private.gym_member_exits from public, anon, authenticated;

create or replace function athlete3_private.tg_member_exit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Si se está borrando la cuenta completa, no hay a quién invitar.
  if exists (select 1 from auth.users u where u.id = old.user_id) then
    insert into athlete3_private.gym_member_exits (gym_id, user_id, reason, branch_slug, plan_slug, valid_until)
    values (old.gym_id, old.user_id, 'removed', old.branch_slug, old.plan_slug, old.valid_until);
  end if;
  return old;
end;
$$;
revoke all on function athlete3_private.tg_member_exit() from public, anon, authenticated;
drop trigger if exists gym_members_exit_log on athlete3_private.gym_members;
create trigger gym_members_exit_log after delete on athlete3_private.gym_members
  for each row execute function athlete3_private.tg_member_exit();

-- Quién NO quiere más mensajes de ATHLETE (por cualquier baja).
create or replace function athlete3_private.athlete_opted_out(p_uid uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from athlete3_private.gym_member_exits e where e.user_id = p_uid and e.opted_out_at is not null)
$$;
revoke all on function athlete3_private.athlete_opted_out(uuid) from public, anon, authenticated;

create or replace function athlete3_private.require_platform_admin()
returns uuid language plpgsql stable security definer set search_path = '' as $$
declare v_uid uuid := athlete3_private.require_user_id();
begin
  if not exists (select 1 from athlete3_private.user_roles r where r.user_id = v_uid and r.role = 'admin') then
    raise exception using errcode = '42501', message = 'ATHLETE:FORBIDDEN';
  end if;
  return v_uid;
end;
$$;
revoke all on function athlete3_private.require_platform_admin() from public, anon, authenticated;

create or replace function athlete3_private.last_seen(p_uid uuid)
returns timestamptz language sql stable security definer set search_path = '' as $$
  select greatest(
    (select u.last_sign_in_at from auth.users u where u.id = p_uid),
    (select max(greatest(s.created_at, s.updated_at, s.refreshed_at::timestamptz)) from auth.sessions s where s.user_id = p_uid))
$$;
revoke all on function athlete3_private.last_seen(uuid) from public, anon, authenticated;

create or replace function athlete3_private.last_trained(p_uid uuid)
returns date language sql stable security definer set search_path = '' as $$
  select greatest(
    (select max(w.local_date) from athlete3.workout_sessions w where w.user_id = p_uid and w.deleted_at is null and w.status = 'completed'),
    (select max(c.local_date) from athlete3.cardio_sessions c where c.user_id = p_uid and c.deleted_at is null))
$$;
revoke all on function athlete3_private.last_trained(uuid) from public, anon, authenticated;

-- 2) Usuarios (con filtro por gimnasio) --------------------------------------------------------
create or replace function athlete3.platform_users(p_gym_id uuid default null, p_query text default null, p_filter text default 'all')
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_today date := (now() at time zone 'America/Mexico_City')::date;
  v_q text := lower(btrim(coalesce(p_query, '')));
begin
  perform athlete3_private.require_platform_admin();
  if p_filter not in ('all', 'paying', 'unpaid', 'athlete') then
    raise exception using errcode = '22023', message = 'ATHLETE:VALIDATION_FAILED', detail = 'filtro no válido';
  end if;
  return coalesce((select jsonb_agg(x order by x->>'name') from (
    select jsonb_build_object(
      'userId', u.id,
      'name', athlete3_private.display_name_of(u.id),
      'email', u.email,
      'app', case when coalesce(u.raw_user_meta_data->>'app', '') = 'athlete' then 'athlete' else 'gym' end,
      'createdAt', u.created_at,
      'lastSeen', athlete3_private.last_seen(u.id),
      'lastTrained', athlete3_private.last_trained(u.id),
      'plan', (select e.source from athlete3_private.entitlements e where e.user_id = u.id and (e.expires_at is null or e.expires_at > now())
               order by case e.source when 'store_subscription' then 1 when 'gym_membership' then 2 when 'courtesy' then 3 else 4 end limit 1),
      'gyms', coalesce((select jsonb_agg(jsonb_build_object(
          'gymId', g.id, 'gymName', g.name, 'validUntil', m.valid_until, 'branchSlug', m.branch_slug,
          'state', case when m.valid_until >= v_today then 'active'
                        when m.valid_until + g.grace_days >= v_today then 'grace' else 'expired' end) order by g.name)
        from athlete3_private.gym_members m join athlete3.gyms g on g.id = m.gym_id where m.user_id = u.id), '[]'::jsonb)
    ) as x
    from auth.users u
    where u.deleted_at is null
      and (p_gym_id is null or exists (select 1 from athlete3_private.gym_members m where m.user_id = u.id and m.gym_id = p_gym_id))
      and (v_q = '' or lower(coalesce(u.email, '')) like '%' || v_q || '%'
           or lower(athlete3_private.display_name_of(u.id)) like '%' || v_q || '%')
      and case p_filter
        when 'paying' then exists (select 1 from athlete3_private.gym_members m where m.user_id = u.id
                                     and (p_gym_id is null or m.gym_id = p_gym_id) and m.valid_until >= v_today)
        when 'unpaid' then exists (select 1 from athlete3_private.gym_members m join athlete3.gyms g on g.id = m.gym_id
                                     where m.user_id = u.id and (p_gym_id is null or m.gym_id = p_gym_id)
                                       and m.valid_until + g.grace_days < v_today)
        when 'athlete' then not exists (select 1 from athlete3_private.gym_members m where m.user_id = u.id)
        else true end
    limit 500) t), '[]'::jsonb);
end;
$$;
revoke all on function athlete3.platform_users(uuid, text, text) from public, anon;
grant execute on function athlete3.platform_users(uuid, text, text) to authenticated;

-- 3) Bajas para invitar a ATHLETE ----------------------------------------------------------------
create or replace function athlete3.platform_exits(p_gym_id uuid default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_today date := (now() at time zone 'America/Mexico_City')::date;
begin
  perform athlete3_private.require_platform_admin();
  return coalesce((select jsonb_agg(x order by x->>'since' desc) from (
    -- a) el gimnasio lo quitó (y no volvió a ese gym)
    select distinct on (e.gym_id, e.user_id) jsonb_build_object(
      'userId', e.user_id, 'name', athlete3_private.display_name_of(e.user_id), 'email', u.email,
      'gymId', g.id, 'gymName', g.name, 'reason', 'removed', 'since', (e.left_at at time zone 'America/Mexico_City')::date,
      'invitedAt', (select max(z.invited_at) from athlete3_private.gym_member_exits z where z.user_id = e.user_id),
      'optedOut', athlete3_private.athlete_opted_out(e.user_id),
      'lastSeen', athlete3_private.last_seen(e.user_id), 'lastTrained', athlete3_private.last_trained(e.user_id),
      'hasAthletePlan', exists (select 1 from athlete3_private.entitlements t where t.user_id = e.user_id
                                and t.source in ('store_subscription', 'trial', 'courtesy') and (t.expires_at is null or t.expires_at > now()))) as x
    from athlete3_private.gym_member_exits e
    join auth.users u on u.id = e.user_id
    join athlete3.gyms g on g.id = e.gym_id
    where e.reason = 'removed' and (p_gym_id is null or e.gym_id = p_gym_id)
      and not exists (select 1 from athlete3_private.gym_members m where m.gym_id = e.gym_id and m.user_id = e.user_id)
    union all
    -- b) dejó de pagar: venció y ya pasaron sus días de gracia
    select jsonb_build_object(
      'userId', m.user_id, 'name', athlete3_private.display_name_of(m.user_id), 'email', u.email,
      'gymId', g.id, 'gymName', g.name, 'reason', 'expired', 'since', m.valid_until + g.grace_days + 1,
      'invitedAt', (select max(z.invited_at) from athlete3_private.gym_member_exits z where z.user_id = m.user_id),
      'optedOut', athlete3_private.athlete_opted_out(m.user_id),
      'lastSeen', athlete3_private.last_seen(m.user_id), 'lastTrained', athlete3_private.last_trained(m.user_id),
      'hasAthletePlan', exists (select 1 from athlete3_private.entitlements t where t.user_id = m.user_id
                                and t.source in ('store_subscription', 'trial', 'courtesy') and (t.expires_at is null or t.expires_at > now())))
    from athlete3_private.gym_members m
    join auth.users u on u.id = m.user_id
    join athlete3.gyms g on g.id = m.gym_id
    where m.valid_until + g.grace_days < v_today and (p_gym_id is null or m.gym_id = p_gym_id)
    limit 1000) t), '[]'::jsonb);
end;
$$;
revoke all on function athlete3.platform_exits(uuid) from public, anon;
grant execute on function athlete3.platform_exits(uuid) to authenticated;

-- Para el correo: devuelve a quién mandarle (no a quien pidió no recibir mensajes) y lo marca como invitado.
create or replace function athlete3.platform_invite_targets(p_user_ids uuid[])
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admin uuid := athlete3_private.require_platform_admin();
  v_today date := (now() at time zone 'America/Mexico_City')::date;
  r record;
  v_out jsonb := '[]'::jsonb;
  v_exit uuid;
begin
  if p_user_ids is null or cardinality(p_user_ids) = 0 or cardinality(p_user_ids) > 200 then
    raise exception using errcode = '22023', message = 'ATHLETE:VALIDATION_FAILED', detail = 'de 1 a 200 personas por envío';
  end if;
  for r in
    select u.id, u.email, athlete3_private.display_name_of(u.id) as name
    from auth.users u where u.id = any (p_user_ids) and u.email is not null
      and not athlete3_private.athlete_opted_out(u.id)
  loop
    -- La baja más reciente; si fue por dejar de pagar, se registra ahora.
    select e.id into v_exit from athlete3_private.gym_member_exits e where e.user_id = r.id order by e.left_at desc limit 1;
    if v_exit is null then
      insert into athlete3_private.gym_member_exits (gym_id, user_id, reason, branch_slug, plan_slug, valid_until)
      select m.gym_id, m.user_id, 'expired', m.branch_slug, m.plan_slug, m.valid_until
      from athlete3_private.gym_members m join athlete3.gyms g on g.id = m.gym_id
      where m.user_id = r.id and m.valid_until + g.grace_days < v_today
      order by m.valid_until desc limit 1
      returning id into v_exit;
    end if;
    if v_exit is null then continue; end if;  -- no es una baja
    update athlete3_private.gym_member_exits set invited_at = now(), invited_by = v_admin where id = v_exit;
    v_out := v_out || (select jsonb_build_object('userId', r.id, 'email', r.email, 'name', r.name,
      'gymName', g.name, 'optOutToken', e.opt_out_token)
      from athlete3_private.gym_member_exits e join athlete3.gyms g on g.id = e.gym_id where e.id = v_exit);
  end loop;
  return v_out;
end;
$$;
revoke all on function athlete3.platform_invite_targets(uuid[]) from public, anon;
grant execute on function athlete3.platform_invite_targets(uuid[]) to authenticated;

-- Liga "no quiero más mensajes" del correo: la llama la función invitar-athlete (servidor) con el token secreto del correo.
create or replace function athlete3.athlete_invite_opt_out(p_token uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  update athlete3_private.gym_member_exits set opted_out_at = coalesce(opted_out_at, now()) where opt_out_token = p_token;
  return found;
end;
$$;
revoke all on function athlete3.athlete_invite_opt_out(uuid) from public, anon, authenticated;
grant execute on function athlete3.athlete_invite_opt_out(uuid) to service_role;

-- 4) Cobro por gimnasio (incluye Mundo Fit) --------------------------------------------------------
create or replace function athlete3.platform_billing()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_today date := (now() at time zone 'America/Mexico_City')::date;
  v_month date := date_trunc('month', v_today)::date;
begin
  perform athlete3_private.require_platform_admin();
  return jsonb_build_object('month', to_char(v_month, 'YYYY-MM'), 'gyms', coalesce((select jsonb_agg(jsonb_build_object(
      'gymId', g.id, 'gymName', g.name, 'slug', g.slug, 'ownApp', g.id = athlete3_private.mundo_fit_id(),
      'members', (select count(*) from athlete3_private.gym_members m where m.gym_id = g.id),
      -- a cobrar: tuvieron membresía vigente en algún día de este mes
      'billable', (select count(*) from athlete3_private.gym_members m where m.gym_id = g.id and m.valid_until >= v_month),
      'payingNow', (select count(*) from athlete3_private.gym_members m where m.gym_id = g.id and m.valid_until >= v_today),
      'grace', (select count(*) from athlete3_private.gym_members m where m.gym_id = g.id
                  and m.valid_until < v_today and m.valid_until + g.grace_days >= v_today),
      -- pagan pero no han abierto la app este mes (borraron la app o no la usan)
      'payingNoApp', (select count(*) from athlete3_private.gym_members m where m.gym_id = g.id and m.valid_until >= v_today
                        and coalesce(athlete3_private.last_seen(m.user_id), '-infinity') < v_month::timestamptz),
      'exitsMonth', (select count(distinct e.user_id) from athlete3_private.gym_member_exits e where e.gym_id = g.id and e.reason = 'removed'
                       and e.left_at >= v_month::timestamptz)
                    + (select count(*) from athlete3_private.gym_members m where m.gym_id = g.id
                         and m.valid_until + g.grace_days < v_today and m.valid_until + g.grace_days >= v_month - 1)
    ) order by (g.id = athlete3_private.mundo_fit_id()) desc, g.name) from athlete3.gyms g), '[]'::jsonb));
end;
$$;
revoke all on function athlete3.platform_billing() from public, anon;
grant execute on function athlete3.platform_billing() to authenticated;
