-- ATHLETE · Suscripciones de App Store y Google Play (RevenueCat).
--  1) La función `suscripciones` (Edge Function) pregunta a RevenueCat qué tiene activo la persona y lo guarda aquí.
--     Solo la llave de servicio puede escribir; la app nunca decide su propio plan.
--  2) Las compras de prueba (tienda de prueba, TestFlight, revisión de Apple) abren el plan, pero quedan marcadas
--     con is_test y no generan comisión de códigos de referido.
-- Mundo Fit no usa nada de esto.

alter table athlete3_private.entitlements add column if not exists is_test boolean not null default false;

-- Guarda lo que dice la tienda. p_tier null = no tiene suscripción vigente.
-- reference 'rc:…' distingue lo de la tienda de un pago registrado a mano desde el panel (ese no se toca).
create function athlete3.sync_store_subscription(p_user_id uuid, p_tier text, p_expires_at timestamptz, p_reference text, p_is_test boolean)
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
  insert into athlete3_private.entitlements as e (user_id, source, tier, reference, expires_at, is_test)
  values (p_user_id, 'store_subscription', p_tier, left('rc:' || coalesce(p_reference, ''), 120), p_expires_at, coalesce(p_is_test, false))
  on conflict (user_id, source) do update set tier = excluded.tier, reference = excluded.reference, expires_at = excluded.expires_at,
    is_test = excluded.is_test, granted_by = null, updated_at = now()
  -- un pago a mano todavía vigente (granted_by) solo se reemplaza si la tienda da más
  where (e.reference like 'rc:%' and e.granted_by is null) or e.expires_at <= now()
     or (e.tier = 'pro' and excluded.tier = 'olimpico') or (e.tier = excluded.tier and e.expires_at <= excluded.expires_at);
end;
$$;
revoke all on function athlete3.sync_store_subscription(uuid, text, timestamptz, text, boolean) from public, anon, authenticated;
grant execute on function athlete3.sync_store_subscription(uuid, text, timestamptz, text, boolean) to service_role;

-- La app pide revisar su compra: con sesión y con límite.
create function athlete3.subscription_kick()
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform athlete3_private.require_user_id();
  perform athlete3_private.consume_rate_limit('subscription_kick', 20, 600);
end;
$$;
revoke all on function athlete3.subscription_kick() from public, anon;
grant execute on function athlete3.subscription_kick() to authenticated;

-- Las compras de prueba no cuentan como personas que pagan (de ahí sale la comisión).
create or replace function athlete3_private.referral_json(c athlete3_private.referral_codes)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', c.id, 'code', c.code, 'ownerName', c.owner_name, 'ownerEmail', c.owner_email,
    'discountPercent', c.discount_percent, 'trialDays', c.trial_days, 'commissionMxn', c.commission_mxn,
    'maxUses', c.max_uses, 'expiresOn', c.expires_on, 'active', c.active, 'notes', c.notes, 'createdAt', c.created_at,
    'uses', (select count(*) from athlete3_private.referral_redemptions r where r.code_id = c.id),
    'usesMonth', (select count(*) from athlete3_private.referral_redemptions r where r.code_id = c.id
                    and r.redeemed_at >= date_trunc('month', now() at time zone 'America/Mexico_City') at time zone 'America/Mexico_City'),
    'paying', (select count(*) from athlete3_private.referral_redemptions r
                 join athlete3_private.entitlements e on e.user_id = r.user_id and e.source = 'store_subscription' and not e.is_test
                 where r.code_id = c.id and (e.expires_at is null or e.expires_at > now())),
    'commissionDueMxn', c.commission_mxn * (select count(*) from athlete3_private.referral_redemptions r
                 join athlete3_private.entitlements e on e.user_id = r.user_id and e.source = 'store_subscription' and not e.is_test
                 where r.code_id = c.id and (e.expires_at is null or e.expires_at > now())))
$$;
revoke all on function athlete3_private.referral_json(athlete3_private.referral_codes) from public, anon, authenticated;

create or replace function athlete3.platform_code_people(p_code_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform athlete3_private.require_platform_admin();
  return coalesce((select jsonb_agg(jsonb_build_object(
      'userId', r.user_id, 'name', athlete3_private.display_name_of(r.user_id), 'email', u.email, 'redeemedAt', r.redeemed_at,
      'paying', exists (select 1 from athlete3_private.entitlements e where e.user_id = r.user_id and e.source = 'store_subscription'
                        and not e.is_test and (e.expires_at is null or e.expires_at > now()))) order by r.redeemed_at desc)
    from athlete3_private.referral_redemptions r join auth.users u on u.id = r.user_id where r.code_id = p_code_id), '[]'::jsonb);
end;
$$;
revoke all on function athlete3.platform_code_people(uuid) from public, anon;
grant execute on function athlete3.platform_code_people(uuid) to authenticated;
