-- Panel ATHLETE (LIRCA):
--  1) Códigos para atletas que promocionan la app: la gente que entra con su código recibe un descuento o días
--     de prueba, y el atleta gana una comisión por cada persona que termina pagando.
--  2) Editar el plan ATHLETE de un usuario desde el panel (cortesía, prueba o pago registrado a mano).

create table if not exists athlete3_private.referral_codes (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[A-Z0-9]{3,20}$'),
  owner_name text not null check (char_length(btrim(owner_name)) between 2 and 80),
  owner_email text check (owner_email is null or char_length(owner_email) <= 254),
  discount_percent integer not null default 0 check (discount_percent between 0 and 100),
  trial_days integer not null default 0 check (trial_days between 0 and 90),
  commission_mxn numeric(10,2) not null default 0 check (commission_mxn between 0 and 100000),
  max_uses integer check (max_uses is null or max_uses between 1 and 1000000),
  expires_on date,
  active boolean not null default true,
  notes text check (notes is null or char_length(notes) <= 500),
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists athlete3_private.referral_redemptions (
  user_id uuid primary key references auth.users (id) on delete cascade,  -- un código por persona
  code_id uuid not null references athlete3_private.referral_codes (id) on delete cascade,
  redeemed_at timestamptz not null default now()
);
create index if not exists referral_redemptions_code_idx on athlete3_private.referral_redemptions (code_id, redeemed_at desc);
alter table athlete3_private.referral_codes enable row level security;
alter table athlete3_private.referral_codes force row level security;
alter table athlete3_private.referral_redemptions enable row level security;
alter table athlete3_private.referral_redemptions force row level security;
revoke all on athlete3_private.referral_codes, athlete3_private.referral_redemptions from public, anon, authenticated;

create or replace function athlete3_private.referral_json(c athlete3_private.referral_codes)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', c.id, 'code', c.code, 'ownerName', c.owner_name, 'ownerEmail', c.owner_email,
    'discountPercent', c.discount_percent, 'trialDays', c.trial_days, 'commissionMxn', c.commission_mxn,
    'maxUses', c.max_uses, 'expiresOn', c.expires_on, 'active', c.active, 'notes', c.notes, 'createdAt', c.created_at,
    'uses', (select count(*) from athlete3_private.referral_redemptions r where r.code_id = c.id),
    'usesMonth', (select count(*) from athlete3_private.referral_redemptions r where r.code_id = c.id
                    and r.redeemed_at >= date_trunc('month', now() at time zone 'America/Mexico_City') at time zone 'America/Mexico_City'),
    -- personas que entraron con el código y hoy pagan su plan: sobre ellas se paga la comisión
    'paying', (select count(*) from athlete3_private.referral_redemptions r
                 join athlete3_private.entitlements e on e.user_id = r.user_id and e.source = 'store_subscription'
                 where r.code_id = c.id and (e.expires_at is null or e.expires_at > now())),
    'commissionDueMxn', c.commission_mxn * (select count(*) from athlete3_private.referral_redemptions r
                 join athlete3_private.entitlements e on e.user_id = r.user_id and e.source = 'store_subscription'
                 where r.code_id = c.id and (e.expires_at is null or e.expires_at > now())))
$$;
revoke all on function athlete3_private.referral_json(athlete3_private.referral_codes) from public, anon, authenticated;

create or replace function athlete3.platform_list_codes()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform athlete3_private.require_platform_admin();
  return coalesce((select jsonb_agg(athlete3_private.referral_json(c) order by c.active desc, c.created_at desc)
                   from athlete3_private.referral_codes c), '[]'::jsonb);
end;
$$;
revoke all on function athlete3.platform_list_codes() from public, anon;
grant execute on function athlete3.platform_list_codes() to authenticated;

create or replace function athlete3.platform_save_code(p_code jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_admin uuid := athlete3_private.require_platform_admin();
  v_id uuid := nullif(p_code->>'id', '')::uuid;
  v_code text := upper(regexp_replace(coalesce(p_code->>'code', ''), '\s', '', 'g'));
  v_row athlete3_private.referral_codes;
begin
  if p_code is null or jsonb_typeof(p_code) <> 'object' then
    raise exception using errcode = '22023', message = 'ATHLETE:VALIDATION_FAILED';
  end if;
  if v_code !~ '^[A-Z0-9]{3,20}$' then
    raise exception using errcode = '22023', message = 'ATHLETE:VALIDATION_FAILED', detail = 'el código lleva de 3 a 20 letras o números, sin espacios';
  end if;
  if exists (select 1 from athlete3_private.referral_codes c where c.code = v_code and c.id is distinct from v_id) then
    raise exception using errcode = '23505', message = 'ATHLETE:VALIDATION_FAILED', detail = 'ese código ya existe';
  end if;
  if v_id is null then
    insert into athlete3_private.referral_codes (code, owner_name, owner_email, discount_percent, trial_days, commission_mxn, max_uses, expires_on, active, notes, created_by)
    values (v_code, btrim(p_code->>'ownerName'), nullif(lower(btrim(coalesce(p_code->>'ownerEmail', ''))), ''),
            coalesce((p_code->>'discountPercent')::int, 0), coalesce((p_code->>'trialDays')::int, 0),
            coalesce((p_code->>'commissionMxn')::numeric, 0), nullif(p_code->>'maxUses', '')::int,
            nullif(p_code->>'expiresOn', '')::date, coalesce((p_code->>'active')::boolean, true),
            nullif(btrim(coalesce(p_code->>'notes', '')), ''), v_admin)
    returning * into v_row;
  else
    update athlete3_private.referral_codes set
      code = v_code, owner_name = btrim(p_code->>'ownerName'),
      owner_email = nullif(lower(btrim(coalesce(p_code->>'ownerEmail', ''))), ''),
      discount_percent = coalesce((p_code->>'discountPercent')::int, 0), trial_days = coalesce((p_code->>'trialDays')::int, 0),
      commission_mxn = coalesce((p_code->>'commissionMxn')::numeric, 0), max_uses = nullif(p_code->>'maxUses', '')::int,
      expires_on = nullif(p_code->>'expiresOn', '')::date, active = coalesce((p_code->>'active')::boolean, true),
      notes = nullif(btrim(coalesce(p_code->>'notes', '')), ''), updated_at = now()
    where id = v_id returning * into v_row;
    if v_row.id is null then raise exception using errcode = 'P0002', message = 'ATHLETE:NOT_FOUND'; end if;
  end if;
  return athlete3_private.referral_json(v_row);
end;
$$;
revoke all on function athlete3.platform_save_code(jsonb) from public, anon;
grant execute on function athlete3.platform_save_code(jsonb) to authenticated;

create or replace function athlete3.platform_code_people(p_code_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform athlete3_private.require_platform_admin();
  return coalesce((select jsonb_agg(jsonb_build_object(
      'userId', r.user_id, 'name', athlete3_private.display_name_of(r.user_id), 'email', u.email, 'redeemedAt', r.redeemed_at,
      'paying', exists (select 1 from athlete3_private.entitlements e where e.user_id = r.user_id and e.source = 'store_subscription'
                        and (e.expires_at is null or e.expires_at > now()))) order by r.redeemed_at desc)
    from athlete3_private.referral_redemptions r join auth.users u on u.id = r.user_id where r.code_id = p_code_id), '[]'::jsonb);
end;
$$;
revoke all on function athlete3.platform_code_people(uuid) from public, anon;
grant execute on function athlete3.platform_code_people(uuid) to authenticated;

-- Para la app (siguiente etapa): la persona escribe el código. Uno por persona; si trae días de prueba, se los da.
create or replace function athlete3.redeem_referral_code(p_code text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := athlete3_private.require_user_id();
  c athlete3_private.referral_codes;
begin
  perform athlete3_private.consume_rate_limit('redeem_referral_code', 10, 3600);
  select * into c from athlete3_private.referral_codes where code = upper(btrim(coalesce(p_code, '')));
  if c.id is null or not c.active or (c.expires_on is not null and c.expires_on < (now() at time zone 'America/Mexico_City')::date)
     or (c.max_uses is not null and (select count(*) from athlete3_private.referral_redemptions r where r.code_id = c.id) >= c.max_uses) then
    raise exception using errcode = 'P0002', message = 'ATHLETE:NOT_FOUND', detail = 'código no válido o vencido';
  end if;
  if exists (select 1 from athlete3_private.referral_redemptions r where r.user_id = v_uid) then
    raise exception using errcode = '22023', message = 'ATHLETE:VALIDATION_FAILED', detail = 'ya usaste un código';
  end if;
  insert into athlete3_private.referral_redemptions (user_id, code_id) values (v_uid, c.id);
  if c.trial_days > 0 then
    insert into athlete3_private.entitlements (user_id, source, reference, expires_at)
    values (v_uid, 'trial', 'codigo:' || c.code, now() + make_interval(days => c.trial_days))
    on conflict (user_id, source) do update set expires_at = greatest(athlete3_private.entitlements.expires_at, excluded.expires_at),
      reference = excluded.reference, updated_at = now();
  end if;
  return jsonb_build_object('code', c.code, 'discountPercent', c.discount_percent, 'trialDays', c.trial_days, 'by', c.owner_name);
end;
$$;
revoke all on function athlete3.redeem_referral_code(text) from public, anon;
grant execute on function athlete3.redeem_referral_code(text) to authenticated;

-- 2) Plan ATHLETE de un usuario, desde el panel --------------------------------------------------
-- p_days = 0 quita ese plan. 'store_subscription' sirve para registrar a mano un pago individual (transferencia).
create or replace function athlete3.platform_set_user_plan(p_user_id uuid, p_source text, p_days integer, p_reference text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_admin uuid := athlete3_private.require_platform_admin();
begin
  if p_source not in ('courtesy', 'trial', 'store_subscription') then
    raise exception using errcode = '22023', message = 'ATHLETE:VALIDATION_FAILED', detail = 'plan no válido';
  end if;
  if p_days is null or p_days < 0 or p_days > 3660 then
    raise exception using errcode = '22023', message = 'ATHLETE:VALIDATION_FAILED', detail = 'días de 0 a 3660';
  end if;
  if not exists (select 1 from auth.users u where u.id = p_user_id) then
    raise exception using errcode = 'P0002', message = 'ATHLETE:NOT_FOUND';
  end if;
  if p_days = 0 then
    delete from athlete3_private.entitlements where user_id = p_user_id and source = p_source;
  else
    insert into athlete3_private.entitlements (user_id, source, reference, expires_at, granted_by)
    values (p_user_id, p_source, nullif(left(btrim(coalesce(p_reference, '')), 120), ''), now() + make_interval(days => p_days), v_admin)
    on conflict (user_id, source) do update set expires_at = excluded.expires_at, reference = coalesce(excluded.reference, athlete3_private.entitlements.reference),
      granted_by = excluded.granted_by, updated_at = now();
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object('source', e.source, 'expiresAt', e.expires_at, 'reference', e.reference) order by e.source)
                   from athlete3_private.entitlements e where e.user_id = p_user_id and (e.expires_at is null or e.expires_at > now())), '[]'::jsonb);
end;
$$;
revoke all on function athlete3.platform_set_user_plan(uuid, text, integer, text) from public, anon;
grant execute on function athlete3.platform_set_user_plan(uuid, text, integer, text) to authenticated;

-- Planes vigentes de un usuario (para el detalle en el panel)
create or replace function athlete3.platform_user_plans(p_user_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform athlete3_private.require_platform_admin();
  return jsonb_build_object(
    'plans', coalesce((select jsonb_agg(jsonb_build_object('source', e.source, 'expiresAt', e.expires_at, 'reference', e.reference) order by e.source)
                       from athlete3_private.entitlements e where e.user_id = p_user_id and (e.expires_at is null or e.expires_at > now())), '[]'::jsonb),
    'code', (select c.code from athlete3_private.referral_redemptions r join athlete3_private.referral_codes c on c.id = r.code_id where r.user_id = p_user_id));
end;
$$;
revoke all on function athlete3.platform_user_plans(uuid) from public, anon;
grant execute on function athlete3.platform_user_plans(uuid) to authenticated;
