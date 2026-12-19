-- Avisos diarios (9:00 a. m. de CDMX): mensualidad por vencer / vencida y cumpleaños.
--   - daily_notices(p_today): encola los avisos del día; no repite si corre dos veces (notice_log).
--   - run_daily_notices(): la llama pg_cron; encola y despierta la función `enviar-avisos` con pg_net.
--     Necesita en Vault: project_url y cron_secret (y el mismo CRON_SECRET como secreto de la función).
--   En la base local de pruebas no hay pg_cron ni pg_net: la programación se salta y lo demás se prueba igual.

create table athlete3_private.notice_log (
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('membership_3d', 'membership_today', 'membership_expired', 'birthday')),
  ref_date date not null,
  created_at timestamptz not null default now(),
  primary key (user_id, kind, ref_date)
);
alter table athlete3_private.notice_log enable row level security;
alter table athlete3_private.notice_log force row level security;
grant all on athlete3_private.notice_log to service_role;

create function athlete3_private.daily_notices(p_today date default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today date := coalesce(p_today, (now() at time zone 'America/Mexico_City')::date);
  r record;
  v_n integer := 0;
  v_first text;
begin
  -- Mensualidad: 3 días antes, el día y el día siguiente de vencer. Recepción la renueva.
  for r in
    select m.user_id, m.valid_until,
      case m.valid_until - v_today when 3 then 'membership_3d' when 0 then 'membership_today' when -1 then 'membership_expired' end as kind
    from athlete3_private.gym_members m
    where m.valid_until in (v_today + 3, v_today, v_today - 1)
  loop
    insert into athlete3_private.notice_log (user_id, kind, ref_date) values (r.user_id, r.kind, r.valid_until) on conflict do nothing;
    if not found then continue; end if;
    perform athlete3_private.push_enqueue(r.user_id,
      case r.kind when 'membership_3d' then 'Tu mensualidad vence en 3 días' when 'membership_today' then 'Tu mensualidad vence hoy' else 'Tu mensualidad venció' end,
      case r.kind when 'membership_expired' then 'Renuévala en recepción para seguir entrenando con todo en la app.' else 'Renuévala en recepción y no pierdas tu racha. 💪' end,
      '/gym');
    v_n := v_n + 1;
  end loop;

  -- Cumpleaños (el 29 de febrero se festeja el 28 en años no bisiestos).
  for r in
    select h.user_id from athlete3_private.health_profiles h
    where h.birth_date is not null and (
      (extract(month from h.birth_date) = extract(month from v_today) and extract(day from h.birth_date) = extract(day from v_today))
      or (extract(month from h.birth_date) = 2 and extract(day from h.birth_date) = 29 and extract(month from v_today) = 2 and extract(day from v_today) = 28
          and not (extract(year from v_today)::int % 4 = 0 and (extract(year from v_today)::int % 100 <> 0 or extract(year from v_today)::int % 400 = 0))))
  loop
    insert into athlete3_private.notice_log (user_id, kind, ref_date) values (r.user_id, 'birthday', v_today) on conflict do nothing;
    if not found then continue; end if;
    v_first := split_part(coalesce(athlete3_private.display_name_of(r.user_id), ''), ' ', 1);
    perform athlete3_private.push_enqueue(r.user_id, '¡Feliz cumpleaños' || case when v_first <> '' then ', ' || v_first else '' end || '! 🎂',
      'Todo el equipo de Mundo Fit te desea un gran día. Hoy el mejor regalo es tu entrenamiento. 💪', '/');
    v_n := v_n + 1;
  end loop;

  delete from athlete3_private.notice_log where ref_date < v_today - 30;
  return jsonb_build_object('today', v_today, 'notices', v_n);
end;
$$;

create function athlete3_private.run_daily_notices()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v jsonb := athlete3_private.daily_notices(null);
  v_url text;
  v_secret text;
begin
  if exists (select 1 from pg_extension where extname = 'pg_net') and exists (select 1 from pg_namespace where nspname = 'vault') then
    execute $q$select (select decrypted_secret from vault.decrypted_secrets where name = 'project_url'),
                      (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')$q$ into v_url, v_secret;
    if v_url is not null and v_secret is not null then
      execute 'select net.http_post(url := $1, headers := $2, body := $3)'
        using v_url || '/functions/v1/enviar-avisos', jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', v_secret), '{}'::jsonb;
    end if;
  end if;
  return v;
end;
$$;

revoke all on function athlete3_private.daily_notices(date) from public, anon, authenticated;
revoke all on function athlete3_private.run_daily_notices() from public, anon, authenticated;
grant execute on function athlete3_private.daily_notices(date) to service_role;
grant execute on function athlete3_private.run_daily_notices() to service_role;

-- 9:00 a. m. de CDMX (UTC-6, sin horario de verano) = 15:00 UTC.
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    if exists (select 1 from pg_available_extensions where name = 'pg_net') then create extension if not exists pg_net with schema extensions; end if;
    perform cron.unschedule(jobid) from cron.job where jobname = 'mundofit-avisos-diarios';
    perform cron.schedule('mundofit-avisos-diarios', '0 15 * * *', 'select athlete3_private.run_daily_notices()');
  end if;
end $$;
