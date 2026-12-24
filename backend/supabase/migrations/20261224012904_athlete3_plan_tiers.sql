-- ATHLETE · Planes Gratis, Pro y Olímpico (decididos el 23-dic-2026).
--  1) entitlements.tier: 'pro' u 'olimpico'. Todo lo que ya existe (prueba, cortesía) queda en 'olimpico', que es "todo".
--  2) my_entitlement() dice también el plan. Si hay varias fuentes vigentes, gana el plan más alto.
--  3) La foto de comida con IA cuesta dinero: el servidor exige Olímpico, no solo la app.
-- Mundo Fit no usa estas funciones (su versión completa sale de gym_info y tiene la foto apagada).

alter table athlete3_private.entitlements
  add column if not exists tier text not null default 'olimpico' check (tier in ('pro', 'olimpico'));

create or replace function athlete3.my_entitlement()
returns jsonb language sql stable security definer set search_path = '' as $$
  with mine as (
    select x.source, x.tier, x.expires_at from (
      select e.source, e.tier, e.expires_at from athlete3_private.entitlements e
      where e.user_id = auth.uid() and (e.expires_at is null or e.expires_at > now())
      union all
      select 'gym_membership', 'olimpico', u.until from (select athlete3_private.gym_full_until(auth.uid()) as until) u where u.until is not null
    ) x
    order by case x.tier when 'olimpico' then 1 else 2 end,
      case x.source when 'store_subscription' then 1 when 'gym_membership' then 2 when 'courtesy' then 3 else 4 end, x.expires_at desc nulls first
    limit 1
  )
  select jsonb_build_object(
    'full', exists (select 1 from mine),
    'plan', (select tier from mine),
    'source', (select source from mine),
    'expiresAt', (select expires_at from mine),
    'trialUsed', exists (select 1 from athlete3_private.entitlements t where t.user_id = auth.uid() and t.source = 'trial'));
$$;

create or replace function athlete3.consume_food_photo_quota(p_max integer default 25)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform athlete3_private.require_user_id();
  if (athlete3.my_entitlement() ->> 'plan') is distinct from 'olimpico' then
    raise exception using errcode = '42501', message = 'ATHLETE:FORBIDDEN', detail = 'la foto con IA viene en Olímpico';
  end if;
  perform athlete3_private.consume_rate_limit('food_photo', least(greatest(coalesce(p_max, 25), 1), 100), 86400);
end;
$$;
revoke all on function athlete3.my_entitlement() from public, anon;
revoke all on function athlete3.consume_food_photo_quota(integer) from public, anon;
grant execute on function athlete3.my_entitlement() to authenticated;
grant execute on function athlete3.consume_food_photo_quota(integer) to authenticated;
