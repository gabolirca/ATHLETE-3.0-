-- ATHLETE · Regalo por código de atleta.
--  Cada código puede traer un regalo: qué plan (Pro u Olímpico) y cuánto tiempo (7 días, 1 mes…).
--  El regalo lo activa Apple con una oferta del mismo nombre; aquí solo se anota para que la app sepa qué ofrecer.
--  gift_ready = LIRCA ya creó esa oferta en App Store Connect. Mientras no, la app no ofrece el regalo.
--  is_free = suscripción por la que todavía no se ha pagado nada: abre el plan, pero no genera comisión.
-- Mundo Fit no usa nada de esto.

alter table athlete3_private.referral_codes
  add column if not exists gift_plan text check (gift_plan in ('pro', 'olimpico')),
  add column if not exists gift_period text check (gift_period in ('P3D', 'P1W', 'P2W', 'P1M', 'P2M', 'P3M', 'P6M', 'P1Y')),
  add column if not exists gift_ready boolean not null default false;
alter table athlete3_private.referral_codes drop constraint if exists referral_codes_gift_check;
alter table athlete3_private.referral_codes add constraint referral_codes_gift_check
  check ((gift_plan is null) = (gift_period is null) and (gift_plan is not null or not gift_ready));
alter table athlete3_private.entitlements add column if not exists is_free boolean not null default false;

create or replace function athlete3_private.referral_json(c athlete3_private.referral_codes)
returns jsonb language sql stable security definer set search_path = '' as $$
  with pagan as (
    select count(*) as n from athlete3_private.referral_redemptions r
      join athlete3_private.entitlements e on e.user_id = r.user_id and e.source = 'store_subscription' and not e.is_test and not e.is_free
     where r.code_id = c.id and (e.expires_at is null or e.expires_at > now()))
  select jsonb_build_object(
    'id', c.id, 'code', c.code, 'ownerName', c.owner_name, 'ownerEmail', c.owner_email,
    'discountPercent', c.discount_percent, 'trialDays', c.trial_days, 'commissionMxn', c.commission_mxn,
    'giftPlan', c.gift_plan, 'giftPeriod', c.gift_period, 'giftReady', c.gift_ready,
    'maxUses', c.max_uses, 'expiresOn', c.expires_on, 'active', c.active, 'notes', c.notes, 'createdAt', c.created_at,
    'uses', (select count(*) from athlete3_private.referral_redemptions r where r.code_id = c.id),
    'usesMonth', (select count(*) from athlete3_private.referral_redemptions r where r.code_id = c.id
                    and r.redeemed_at >= date_trunc('month', now() at time zone 'America/Mexico_City') at time zone 'America/Mexico_City'),
    'paying', (select n from pagan), 'commissionDueMxn', c.commission_mxn * (select n from pagan))
$$;
revoke all on function athlete3_private.referral_json(athlete3_private.referral_codes) from public, anon, authenticated;

create or replace function athlete3.platform_code_people(p_code_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform athlete3_private.require_platform_admin();
  return coalesce((select jsonb_agg(jsonb_build_object(
      'userId', r.user_id, 'name', athlete3_private.display_name_of(r.user_id), 'email', u.email, 'redeemedAt', r.redeemed_at,
      'paying', exists (select 1 from athlete3_private.entitlements e where e.user_id = r.user_id and e.source = 'store_subscription'
                        and not e.is_test and not e.is_free and (e.expires_at is null or e.expires_at > now()))) order by r.redeemed_at desc)
    from athlete3_private.referral_redemptions r join auth.users u on u.id = r.user_id where r.code_id = p_code_id), '[]'::jsonb);
end;
$$;
revoke all on function athlete3.platform_code_people(uuid) from public, anon;
grant execute on function athlete3.platform_code_people(uuid) to authenticated;

create or replace function athlete3.platform_save_code(p_code jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_admin uuid := athlete3_private.require_platform_admin();
  v_id uuid := nullif(p_code->>'id', '')::uuid;
  v_code text := upper(regexp_replace(coalesce(p_code->>'code', ''), '\s', '', 'g'));
  v_plan text := nullif(p_code->>'giftPlan', '');
  v_period text := nullif(p_code->>'giftPeriod', '');
  v_row athlete3_private.referral_codes;
begin
  if p_code is null or jsonb_typeof(p_code) <> 'object' then
    raise exception using errcode = '22023', message = 'ATHLETE:VALIDATION_FAILED';
  end if;
  if v_code !~ '^[A-Z0-9]{3,20}$' then
    raise exception using errcode = '22023', message = 'ATHLETE:VALIDATION_FAILED', detail = 'el código lleva de 3 a 20 letras o números, sin espacios';
  end if;
  if (v_plan is null) <> (v_period is null) or coalesce(v_plan, 'pro') not in ('pro', 'olimpico')
     or coalesce(v_period, 'P1M') not in ('P3D', 'P1W', 'P2W', 'P1M', 'P2M', 'P3M', 'P6M', 'P1Y') then
    raise exception using errcode = '22023', message = 'ATHLETE:VALIDATION_FAILED', detail = 'elige el plan y el tiempo del regalo';
  end if;
  if exists (select 1 from athlete3_private.referral_codes c where c.code = v_code and c.id is distinct from v_id) then
    raise exception using errcode = '23505', message = 'ATHLETE:VALIDATION_FAILED', detail = 'ese código ya existe';
  end if;
  if v_id is null then
    insert into athlete3_private.referral_codes (code, owner_name, owner_email, discount_percent, trial_days, commission_mxn, max_uses, expires_on, active, notes, created_by,
      gift_plan, gift_period, gift_ready)
    values (v_code, btrim(p_code->>'ownerName'), nullif(lower(btrim(coalesce(p_code->>'ownerEmail', ''))), ''),
            coalesce((p_code->>'discountPercent')::int, 0), coalesce((p_code->>'trialDays')::int, 0),
            coalesce((p_code->>'commissionMxn')::numeric, 0), nullif(p_code->>'maxUses', '')::int,
            nullif(p_code->>'expiresOn', '')::date, coalesce((p_code->>'active')::boolean, true),
            nullif(btrim(coalesce(p_code->>'notes', '')), ''), v_admin,
            v_plan, v_period, v_plan is not null and coalesce((p_code->>'giftReady')::boolean, false))
    returning * into v_row;
  else
    update athlete3_private.referral_codes c set
      code = v_code, owner_name = btrim(p_code->>'ownerName'),
      owner_email = nullif(lower(btrim(coalesce(p_code->>'ownerEmail', ''))), ''),
      discount_percent = coalesce((p_code->>'discountPercent')::int, 0), trial_days = coalesce((p_code->>'trialDays')::int, 0),
      commission_mxn = coalesce((p_code->>'commissionMxn')::numeric, 0), max_uses = nullif(p_code->>'maxUses', '')::int,
      expires_on = nullif(p_code->>'expiresOn', '')::date, active = coalesce((p_code->>'active')::boolean, true),
      notes = nullif(btrim(coalesce(p_code->>'notes', '')), ''), updated_at = now(),
      -- un panel sin actualizar no manda el regalo: se conserva el que había
      gift_plan = case when p_code ? 'giftPlan' then v_plan else c.gift_plan end,
      gift_period = case when p_code ? 'giftPlan' then v_period else c.gift_period end,
      gift_ready = case when p_code ? 'giftPlan' then v_plan is not null and coalesce((p_code->>'giftReady')::boolean, false) else c.gift_ready end
    where c.id = v_id returning * into v_row;
    if v_row.id is null then raise exception using errcode = 'P0002', message = 'ATHLETE:NOT_FOUND'; end if;
  end if;
  return athlete3_private.referral_json(v_row);
end;
$$;
revoke all on function athlete3.platform_save_code(jsonb) from public, anon;
grant execute on function athlete3.platform_save_code(jsonb) to authenticated;

-- El código sigue sin desbloquear nada por sí solo (Apple 3.1.1): dice quién invitó y qué regalo ofrecer por la tienda.
-- Quien ya guardó este mismo código puede volver a escribirlo, por si no terminó de canjear su regalo.
create or replace function athlete3.redeem_referral_code(p_code text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := athlete3_private.require_user_id();
  v_mine uuid;
  c athlete3_private.referral_codes;
begin
  perform athlete3_private.consume_rate_limit('redeem_referral_code', 10, 3600);
  select r.code_id into v_mine from athlete3_private.referral_redemptions r where r.user_id = v_uid;
  select * into c from athlete3_private.referral_codes x where x.code = upper(btrim(coalesce(p_code, '')));
  if c.id is null or not c.active or (c.expires_on is not null and c.expires_on < (now() at time zone 'America/Mexico_City')::date)
     or (v_mine is distinct from c.id and c.max_uses is not null
         and (select count(*) from athlete3_private.referral_redemptions r where r.code_id = c.id) >= c.max_uses) then
    raise exception using errcode = 'P0002', message = 'ATHLETE:NOT_FOUND', detail = 'código no válido o vencido';
  end if;
  if v_mine is not null and v_mine <> c.id then
    raise exception using errcode = '22023', message = 'ATHLETE:VALIDATION_FAILED', detail = 'ya usaste un código';
  end if;
  insert into athlete3_private.referral_redemptions (user_id, code_id) values (v_uid, c.id) on conflict (user_id) do nothing;
  return jsonb_build_object('code', c.code, 'discountPercent', 0, 'trialDays', 0, 'by', c.owner_name,
    'gift', case when c.gift_ready then jsonb_build_object('plan', c.gift_plan, 'period', c.gift_period) end);
end;
$$;
revoke all on function athlete3.redeem_referral_code(text) from public, anon;
grant execute on function athlete3.redeem_referral_code(text) to authenticated;

-- Igual que antes, más p_is_free. Con valor por defecto: la función ya publicada sigue sirviendo hasta actualizarla.
drop function if exists athlete3.sync_store_subscription(uuid, text, timestamptz, text, boolean);
create or replace function athlete3.sync_store_subscription(p_user_id uuid, p_tier text, p_expires_at timestamptz, p_reference text, p_is_test boolean, p_is_free boolean default false)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from auth.users u where u.id = p_user_id) then return; end if; -- cuenta ya borrada
  if p_tier is null then
    update athlete3_private.entitlements set expires_at = now(), updated_at = now()
    where user_id = p_user_id and source = 'store_subscription' and reference like 'rc:%' and granted_by is null and (expires_at is null or expires_at > now());
    return;
  end if;
  if p_tier not in ('pro', 'olimpico') or p_expires_at is null then
    raise exception using errcode = '22023', message = 'ATHLETE:VALIDATION_FAILED', detail = 'suscripción no válida';
  end if;
  insert into athlete3_private.entitlements as e (user_id, source, tier, reference, expires_at, is_test, is_free)
  values (p_user_id, 'store_subscription', p_tier, left('rc:' || coalesce(p_reference, ''), 120), p_expires_at, coalesce(p_is_test, false), coalesce(p_is_free, false))
  on conflict (user_id, source) do update set tier = excluded.tier, reference = excluded.reference, expires_at = excluded.expires_at,
    is_test = excluded.is_test, is_free = excluded.is_free, granted_by = null, updated_at = now()
  -- un pago a mano todavía vigente (granted_by) solo se reemplaza si la tienda da más
  where (e.reference like 'rc:%' and e.granted_by is null) or e.expires_at <= now()
     or (e.tier = 'pro' and excluded.tier = 'olimpico') or (e.tier = excluded.tier and e.expires_at <= excluded.expires_at);
end;
$$;
revoke all on function athlete3.sync_store_subscription(uuid, text, timestamptz, text, boolean, boolean) from public, anon, authenticated;
grant execute on function athlete3.sync_store_subscription(uuid, text, timestamptz, text, boolean, boolean) to service_role;
