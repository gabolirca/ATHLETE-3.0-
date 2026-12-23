-- Gimnasios asociados: versión completa para sus socios y corte mensual de lo que LIRCA le cobra a cada gimnasio.
--  1) my_entitlement(): el socio vigente (o en gracia) cuya membresía incluye ATHLETE tiene la versión completa. Se calcula
--     al momento: al darlo de alta se prende solo y al vencer se apaga solo. Mundo Fit queda fuera (tiene su propia app).
--  2) Corte: se cuenta a cada socio que tuvo membresía vigente algún día del mes, sin importar qué día entró. El día 1 se
--     cierra el mes anterior con el precio del gimnasio y queda fijo; se paga del 1 al 7.
--  No pone triggers en gym_members: el alta y la baja en recepción (también la de Mundo Fit) no cambian en nada.

-- ---------- 1) Versión completa por membresía ----------
create or replace function athlete3_private.gym_full_until(p_uid uuid)
returns timestamptz language sql stable security definer set search_path = '' as $$
  select max((m.valid_until + g.grace_days + 1)::timestamp at time zone 'America/Mexico_City')
  from athlete3_private.gym_members m
  join athlete3.gyms g on g.id = m.gym_id and g.status = 'active' and g.id <> athlete3_private.mundo_fit_id()
  left join athlete3_private.gym_plans p on p.gym_id = m.gym_id and p.slug = m.plan_slug
  where m.user_id = p_uid and (m.app_full or coalesce(p.includes_app_full, false))
    and (m.valid_until + g.grace_days + 1)::timestamp at time zone 'America/Mexico_City' > now()
$$;
revoke all on function athlete3_private.gym_full_until(uuid) from public, anon, authenticated;

create or replace function athlete3.my_entitlement()
returns jsonb language sql stable security definer set search_path = '' as $$
  with mine as (
    select x.source, x.expires_at from (
      select e.source, e.expires_at from athlete3_private.entitlements e
      where e.user_id = auth.uid() and (e.expires_at is null or e.expires_at > now())
      union all
      select 'gym_membership', u.until from (select athlete3_private.gym_full_until(auth.uid()) as until) u where u.until is not null
    ) x
    order by case x.source when 'store_subscription' then 1 when 'gym_membership' then 2 when 'courtesy' then 3 else 4 end, x.expires_at desc nulls first
    limit 1
  )
  select jsonb_build_object(
    'full', exists (select 1 from mine),
    'source', (select source from mine),
    'expiresAt', (select expires_at from mine),
    'trialUsed', exists (select 1 from athlete3_private.entitlements t where t.user_id = auth.uid() and t.source = 'trial'));
$$;

-- ---------- 2) Corte mensual ----------
create table if not exists athlete3_private.gym_billing_terms (
  gym_id uuid primary key references athlete3.gyms (id) on delete cascade,
  price_per_member_mxn numeric(10,2) not null default 0 check (price_per_member_mxn between 0 and 100000),
  minimum_mxn numeric(10,2) not null default 0 check (minimum_mxn between 0 and 1000000),
  notes text check (notes is null or char_length(notes) <= 300),
  updated_at timestamptz not null default now(),
  updated_by uuid
);
-- Quién estuvo vigente en cada mes. Se llena una vez al día, así no se pierde a quien dan de baja antes del corte.
create table if not exists athlete3_private.gym_member_months (
  gym_id uuid not null references athlete3.gyms (id) on delete cascade,
  month date not null check (extract(day from month) = 1),
  user_id uuid not null,  -- sin FK: si borra su cuenta, el mes ya usado sigue contando
  first_day date not null,
  primary key (gym_id, month, user_id)
);
create table if not exists athlete3_private.gym_invoices (
  gym_id uuid not null references athlete3.gyms (id) on delete cascade,
  month date not null check (extract(day from month) = 1),
  members integer not null check (members >= 0),
  price_per_member_mxn numeric(10,2) not null,
  minimum_mxn numeric(10,2) not null,
  amount_mxn numeric(12,2) not null,
  closed_at timestamptz not null default now(),
  paid_on date,
  paid_method text check (paid_method in ('cash', 'transfer', 'other')),
  paid_note text check (paid_note is null or char_length(paid_note) <= 300),
  paid_by uuid,
  primary key (gym_id, month),
  check ((paid_on is null) = (paid_method is null))
);
do $$ declare t text; begin
  foreach t in array array['gym_billing_terms', 'gym_member_months', 'gym_invoices'] loop
    execute format('alter table athlete3_private.%I enable row level security', t);
    execute format('alter table athlete3_private.%I force row level security', t);
    execute format('revoke all on athlete3_private.%I from public, anon, authenticated', t);
  end loop;
end $$;

create or replace function athlete3_private.billing_amount(p_members integer, p_price numeric, p_minimum numeric)
returns numeric language sql immutable set search_path = '' as $$ select round(greatest(p_members * p_price, p_minimum), 2) $$;
revoke all on function athlete3_private.billing_amount(integer, numeric, numeric) from public, anon, authenticated;

-- Se corre dos veces por noche (23:50 y 00:10 de CDMX). Apunta a los vigentes de hoy y cierra los meses que falten.
create or replace function athlete3_private.run_gym_billing(p_today date default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_today date := coalesce(p_today, (now() at time zone 'America/Mexico_City')::date);
  v_month date := date_trunc('month', v_today)::date;
begin
  insert into athlete3_private.gym_member_months (gym_id, month, user_id, first_day)
  select m.gym_id, v_month, m.user_id, v_today from athlete3_private.gym_members m where m.valid_until >= v_today
  on conflict do nothing;
  insert into athlete3_private.gym_invoices (gym_id, month, members, price_per_member_mxn, minimum_mxn, amount_mxn)
  select c.gym_id, c.month, c.n, t.price_per_member_mxn, t.minimum_mxn, athlete3_private.billing_amount(c.n, t.price_per_member_mxn, t.minimum_mxn)
  from (select x.gym_id, x.month, count(*)::int as n from athlete3_private.gym_member_months x where x.month < v_month group by 1, 2) c
  join athlete3_private.gym_billing_terms t on t.gym_id = c.gym_id
  on conflict do nothing;
end;
$$;
revoke all on function athlete3_private.run_gym_billing(date) from public, anon, authenticated;

-- Precio por socio y mínimo mensual de un gimnasio. Cambia el mes en curso y los siguientes; lo ya cerrado no se mueve.
create or replace function athlete3.platform_save_billing_terms(p_gym_id uuid, p_price numeric, p_minimum numeric default 0, p_notes text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_admin uuid := athlete3_private.require_platform_admin();
begin
  if p_price is null or p_price < 0 or p_price > 100000 or coalesce(p_minimum, 0) < 0 or coalesce(p_minimum, 0) > 1000000 or char_length(coalesce(p_notes, '')) > 300 then
    raise exception using errcode = '22023', message = 'ATHLETE:VALIDATION_FAILED', detail = 'precio o mínimo no válido';
  end if;
  if not exists (select 1 from athlete3.gyms g where g.id = p_gym_id) then raise exception using errcode = 'P0002', message = 'ATHLETE:NOT_FOUND'; end if;
  insert into athlete3_private.gym_billing_terms (gym_id, price_per_member_mxn, minimum_mxn, notes, updated_by)
  values (p_gym_id, round(p_price, 2), round(coalesce(p_minimum, 0), 2), nullif(btrim(coalesce(p_notes, '')), ''), v_admin)
  on conflict (gym_id) do update set price_per_member_mxn = excluded.price_per_member_mxn, minimum_mxn = excluded.minimum_mxn, notes = excluded.notes, updated_at = now(), updated_by = v_admin;
  return athlete3.platform_billing_status();
end;
$$;

-- Lo que va del mes (estimado) y los cortes ya cerrados, por gimnasio.
create or replace function athlete3.platform_billing_status()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'America/Mexico_City')::date;
  v_month date := date_trunc('month', v_today)::date;
begin
  perform athlete3_private.require_platform_admin();
  return jsonb_build_object('month', to_char(v_month, 'YYYY-MM'), 'today', v_today,
    'gyms', coalesce((select jsonb_agg(jsonb_build_object(
        'gymId', g.id, 'gymName', g.name, 'price', t.price_per_member_mxn, 'minimum', t.minimum_mxn, 'notes', t.notes,
        'members', c.n, 'amount', case when t.gym_id is null then null else athlete3_private.billing_amount(c.n, t.price_per_member_mxn, t.minimum_mxn) end) order by g.name)
      from athlete3.gyms g
      left join athlete3_private.gym_billing_terms t on t.gym_id = g.id
      cross join lateral (select count(*)::int as n from (
        select x.user_id from athlete3_private.gym_member_months x where x.gym_id = g.id and x.month = v_month
        union select m.user_id from athlete3_private.gym_members m where m.gym_id = g.id and m.valid_until >= v_today) u) c), '[]'::jsonb),
    'invoices', coalesce((select jsonb_agg(jsonb_build_object(
        'gymId', i.gym_id, 'gymName', g.name, 'month', to_char(i.month, 'YYYY-MM'), 'members', i.members, 'price', i.price_per_member_mxn, 'minimum', i.minimum_mxn,
        'amount', i.amount_mxn, 'dueOn', (i.month + interval '1 month 6 days')::date, 'paidOn', i.paid_on, 'method', i.paid_method, 'note', i.paid_note,
        'overdue', i.paid_on is null and i.amount_mxn > 0 and v_today > (i.month + interval '1 month 6 days')::date) order by i.month desc, g.name)
      from athlete3_private.gym_invoices i join athlete3.gyms g on g.id = i.gym_id where i.month >= v_month - interval '24 months'), '[]'::jsonb));
end;
$$;

-- Registrar el pago de un corte (efectivo, transferencia u otro). p_paid_on null lo deja otra vez como pendiente.
create or replace function athlete3.platform_mark_invoice(p_gym_id uuid, p_month text, p_paid_on date, p_method text default null, p_note text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_admin uuid := athlete3_private.require_platform_admin();
  v_today date := (now() at time zone 'America/Mexico_City')::date;
begin
  if coalesce(p_month, '') !~ '^\d{4}-(0[1-9]|1[0-2])$' or char_length(coalesce(p_note, '')) > 300
     or (p_paid_on is not null and (p_paid_on > v_today or coalesce(p_method, '') not in ('cash', 'transfer', 'other'))) then
    raise exception using errcode = '22023', message = 'ATHLETE:VALIDATION_FAILED', detail = 'revisa la fecha y la forma de pago';
  end if;
  update athlete3_private.gym_invoices set paid_on = p_paid_on, paid_method = case when p_paid_on is null then null else p_method end,
    paid_note = case when p_paid_on is null then null else nullif(btrim(coalesce(p_note, '')), '') end, paid_by = case when p_paid_on is null then null else v_admin end
  where gym_id = p_gym_id and month = (p_month || '-01')::date;
  if not found then raise exception using errcode = 'P0002', message = 'ATHLETE:NOT_FOUND'; end if;
  return athlete3.platform_billing_status();
end;
$$;

-- Los socios de un mes, para enseñárselos al gimnasio si pregunta por la cuenta.
create or replace function athlete3.platform_billing_people(p_gym_id uuid, p_month text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform athlete3_private.require_platform_admin();
  if coalesce(p_month, '') !~ '^\d{4}-(0[1-9]|1[0-2])$' then raise exception using errcode = '22023', message = 'ATHLETE:VALIDATION_FAILED'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('userId', x.user_id, 'name', case when u.id is null then 'Cuenta eliminada' else athlete3_private.display_name_of(x.user_id) end,
      'email', u.email, 'firstDay', x.first_day) order by x.first_day, u.email)
    from athlete3_private.gym_member_months x left join auth.users u on u.id = x.user_id
    where x.gym_id = p_gym_id and x.month = (p_month || '-01')::date), '[]'::jsonb);
end;
$$;

do $$ declare f text; begin
  foreach f in array array['my_entitlement()', 'platform_save_billing_terms(uuid, numeric, numeric, text)', 'platform_billing_status()', 'platform_mark_invoice(uuid, text, date, text, text)', 'platform_billing_people(uuid, text)'] loop
    execute 'revoke all on function athlete3.' || f || ' from public, anon';
    execute 'grant execute on function athlete3.' || f || ' to authenticated';
  end loop;
end $$;

-- ---------- 3) Código de atleta: solo registra quién te invitó ----------
-- Las tiendas no permiten desbloquear funciones con códigos propios: el código ya no regala días. El descuento se da con
-- las ofertas de Apple y Google; aquí solo queda quién invitó, para la comisión del atleta.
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
  return jsonb_build_object('code', c.code, 'discountPercent', 0, 'trialDays', 0, 'by', c.owner_name);
end;
$$;

select athlete3_private.run_gym_billing();
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.unschedule(jobid) from cron.job where jobname in ('athlete-corte-noche', 'athlete-corte-dia');
    perform cron.schedule('athlete-corte-noche', '50 5 * * *', 'select athlete3_private.run_gym_billing()');
    perform cron.schedule('athlete-corte-dia', '10 6 * * *', 'select athlete3_private.run_gym_billing()');
  end if;
end $$;
