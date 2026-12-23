-- Avisos por app (ATHLETE y Mundo Fit comparten cuentas y base):
--   1. Cada teléfono registrado dice de qué app es, para no mezclar avisos, sonidos ni proyectos de Expo.
--   2. Cumpleaños para quien usa ATHLETE sin gimnasio (los socios de un gym ya lo reciben de su gym).
--   3. Avisos que LIRCA manda desde el Panel ATHLETE a usuarios de ATHLETE (todos o los de un gimnasio), con
--      interruptor en la app para apagarlos.
-- Mundo Fit no cambia: su app sigue llamando register_push_token(token, platform), que queda como 'mundofit'.

alter table athlete3_private.push_tokens add column if not exists app text not null default 'mundofit' check (app in ('mundofit', 'athlete'));
-- null = a todos los teléfonos de la persona, de las dos apps (como hasta ahora).
alter table athlete3_private.push_outbox add column if not exists app text check (app in ('mundofit', 'athlete'));

create table if not exists athlete3_private.push_prefs (
  user_id uuid primary key references auth.users (id) on delete cascade,
  news boolean not null default true,
  updated_at timestamptz not null default now()
);
create table if not exists athlete3_private.athlete_birthday_log (
  user_id uuid not null references auth.users (id) on delete cascade,
  ref_date date not null,
  primary key (user_id, ref_date)
);
create table if not exists athlete3_private.announcements (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 3 and 60),
  body text not null check (char_length(body) between 3 and 200),
  gym_id uuid references athlete3.gyms (id) on delete set null,
  audience text not null,
  recipients integer not null default 0,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists announcements_created_idx on athlete3_private.announcements (created_at desc);
alter table athlete3_private.push_prefs enable row level security;
alter table athlete3_private.push_prefs force row level security;
alter table athlete3_private.athlete_birthday_log enable row level security;
alter table athlete3_private.athlete_birthday_log force row level security;
alter table athlete3_private.announcements enable row level security;
alter table athlete3_private.announcements force row level security;
revoke all on athlete3_private.push_prefs, athlete3_private.athlete_birthday_log, athlete3_private.announcements from public, anon, authenticated;

-- Encola un aviso solo para los teléfonos de una app.
create or replace function athlete3_private.push_enqueue_app(p_user uuid, p_title text, p_body text, p_url text, p_app text)
returns void language sql security definer set search_path = '' as $$
  insert into athlete3_private.push_outbox (user_id, title, body, data, app)
  select p_user, left(btrim(p_title), 80), left(btrim(p_body), 240), jsonb_build_object('kind', 'push', 'url', p_url), p_app
  where p_user is not null and exists (select 1 from athlete3_private.push_tokens t where t.user_id = p_user and t.app = p_app);
$$;
revoke all on function athlete3_private.push_enqueue_app(uuid, text, text, text, text) from public, anon, authenticated;

-- Igual que antes, pero cada aviso va solo a los teléfonos de su app. Los de ATHLETE llevan data.app = 'athlete'
-- (así el envío les pone su sonido y su canal); los de Mundo Fit quedan idénticos.
create or replace function athlete3.claim_push_batch(p_limit integer default 100)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v jsonb;
begin
  delete from athlete3_private.push_outbox where created_at < now() - interval '7 days';
  with batch as (
    select o.id from athlete3_private.push_outbox o
    where o.sent_at is null and o.created_at > now() - interval '1 day'
    order by o.id limit least(greatest(coalesce(p_limit, 100), 1), 500)
    for update skip locked
  ), marked as (
    update athlete3_private.push_outbox o set sent_at = now() from batch where o.id = batch.id
    returning o.id, o.user_id, o.title, o.body, o.data, o.app
  )
  select coalesce(jsonb_agg(jsonb_build_object('to', t.token, 'title', m.title, 'body', m.body,
      'data', case when t.app = 'athlete' then m.data || '{"app":"athlete"}'::jsonb else m.data end) order by m.id), '[]'::jsonb)
  into v from marked m join athlete3_private.push_tokens t on t.user_id = m.user_id and (m.app is null or t.app = m.app);
  return v;
end;
$$;

-- La app ATHLETE registra su teléfono.
create or replace function athlete3.register_athlete_push_token(p_token text, p_platform text)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  perform athlete3.register_push_token(p_token, p_platform); -- valida sesión, formato y límite de teléfonos
  update athlete3_private.push_tokens set app = 'athlete' where token = p_token and user_id = auth.uid();
  return true;
end;
$$;
revoke all on function athlete3.register_athlete_push_token(text, text) from public, anon;
grant execute on function athlete3.register_athlete_push_token(text, text) to authenticated;

-- ATHLETE → Ajustes → Probar notificaciones (solo a los teléfonos de uno mismo con ATHLETE).
create or replace function athlete3.send_athlete_test_push()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := athlete3_private.require_user_id();
  v_n integer;
begin
  perform athlete3_private.consume_rate_limit('test_push', 10, 3600);
  select count(*) into v_n from athlete3_private.push_tokens where user_id = v_uid and app = 'athlete';
  perform athlete3_private.push_enqueue_app(v_uid, '¡Todo listo!', 'Así te van a llegar los avisos de ATHLETE 💪', '/settings', 'athlete');
  return jsonb_build_object('devices', v_n);
end;
$$;
revoke all on function athlete3.send_athlete_test_push() from public, anon;
grant execute on function athlete3.send_athlete_test_push() to authenticated;

-- Interruptor "Avisos y novedades" (avisos del panel y cumpleaños; no afecta entrenamiento, chat ni citas).
create or replace function athlete3.my_push_prefs()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_uid uuid := athlete3_private.require_user_id();
begin
  return jsonb_build_object('news', coalesce((select p.news from athlete3_private.push_prefs p where p.user_id = v_uid), true));
end;
$$;
revoke all on function athlete3.my_push_prefs() from public, anon;
grant execute on function athlete3.my_push_prefs() to authenticated;

create or replace function athlete3.set_push_news(p_on boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := athlete3_private.require_user_id();
begin
  if p_on is null then raise exception using errcode = '22023', message = 'ATHLETE:VALIDATION_FAILED'; end if;
  insert into athlete3_private.push_prefs (user_id, news) values (v_uid, p_on)
  on conflict (user_id) do update set news = excluded.news, updated_at = now();
  return jsonb_build_object('news', p_on);
end;
$$;
revoke all on function athlete3.set_push_news(boolean) from public, anon;
grant execute on function athlete3.set_push_news(boolean) to authenticated;

-- A quién le llega un aviso de ATHLETE: teléfonos con ATHLETE, con avisos encendidos y, si se elige, socios de ese gym.
create or replace function athlete3_private.announcement_audience(p_gym_id uuid)
returns setof uuid language sql stable security definer set search_path = '' as $$
  select distinct t.user_id from athlete3_private.push_tokens t
  where t.app = 'athlete'
    and coalesce((select p.news from athlete3_private.push_prefs p where p.user_id = t.user_id), true)
    and (p_gym_id is null or exists (select 1 from athlete3_private.gym_members m where m.user_id = t.user_id and m.gym_id = p_gym_id));
$$;
revoke all on function athlete3_private.announcement_audience(uuid) from public, anon, authenticated;

create or replace function athlete3_private.check_announcement_gym(p_gym_id uuid)
returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if p_gym_id is null then return; end if;
  if not exists (select 1 from athlete3.gyms g where g.id = p_gym_id) then
    raise exception using errcode = 'P0002', message = 'ATHLETE:NOT_FOUND', detail = 'ese gimnasio no existe';
  end if;
  if p_gym_id = athlete3_private.mundo_fit_id() then
    raise exception using errcode = '22023', message = 'ATHLETE:VALIDATION_FAILED', detail = 'Mundo Fit tiene su propia app; desde aquí solo se avisa a usuarios de ATHLETE';
  end if;
end;
$$;
revoke all on function athlete3_private.check_announcement_gym(uuid) from public, anon, authenticated;

create or replace function athlete3.platform_announcement_reach(p_gym_id uuid default null)
returns integer language plpgsql stable security definer set search_path = '' as $$
begin
  perform athlete3_private.require_platform_admin();
  perform athlete3_private.check_announcement_gym(p_gym_id);
  return (select count(*)::int from athlete3_private.announcement_audience(p_gym_id));
end;
$$;
revoke all on function athlete3.platform_announcement_reach(uuid) from public, anon;
grant execute on function athlete3.platform_announcement_reach(uuid) to authenticated;

create or replace function athlete3.platform_send_announcement(p_title text, p_body text, p_gym_id uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_admin uuid := athlete3_private.require_platform_admin();
  v_title text := btrim(coalesce(p_title, ''));
  v_body text := btrim(coalesce(p_body, ''));
  v_id uuid;
  v_n integer := 0;
  r record;
begin
  perform athlete3_private.check_announcement_gym(p_gym_id);
  if char_length(v_title) not between 3 and 60 then
    raise exception using errcode = '22023', message = 'ATHLETE:VALIDATION_FAILED', detail = 'el título lleva de 3 a 60 letras';
  end if;
  if char_length(v_body) not between 3 and 200 then
    raise exception using errcode = '22023', message = 'ATHLETE:VALIDATION_FAILED', detail = 'el mensaje lleva de 3 a 200 letras';
  end if;
  -- Doble clic: el mismo aviso no se manda dos veces seguidas.
  perform pg_advisory_xact_lock(hashtext('athlete3.announcements'));
  if exists (select 1 from athlete3_private.announcements a where a.title = v_title and a.body = v_body
             and a.gym_id is not distinct from p_gym_id and a.created_at > now() - interval '10 minutes') then
    raise exception using errcode = '22023', message = 'ATHLETE:VALIDATION_FAILED', detail = 'ese mismo aviso ya se mandó hace unos minutos';
  end if;
  perform athlete3_private.consume_rate_limit('platform_announcement', 10, 86400);
  insert into athlete3_private.announcements (title, body, gym_id, audience, created_by)
  values (v_title, v_body, p_gym_id, coalesce((select g.name from athlete3.gyms g where g.id = p_gym_id), 'Todos los usuarios de ATHLETE'), v_admin)
  returning id into v_id;
  for r in select u as user_id from athlete3_private.announcement_audience(p_gym_id) u loop
    perform athlete3_private.push_enqueue_app(r.user_id, v_title, v_body, '/', 'athlete');
    v_n := v_n + 1;
  end loop;
  update athlete3_private.announcements set recipients = v_n where id = v_id;
  return jsonb_build_object('id', v_id, 'recipients', v_n);
end;
$$;
revoke all on function athlete3.platform_send_announcement(text, text, uuid) from public, anon;
grant execute on function athlete3.platform_send_announcement(text, text, uuid) to authenticated;

create or replace function athlete3.platform_list_announcements()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform athlete3_private.require_platform_admin();
  return coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'title', a.title, 'body', a.body, 'audience', a.audience,
      'recipients', a.recipients, 'createdAt', a.created_at) order by a.created_at desc)
    from (select * from athlete3_private.announcements order by created_at desc limit 50) a), '[]'::jsonb);
end;
$$;
revoke all on function athlete3.platform_list_announcements() from public, anon;
grant execute on function athlete3.platform_list_announcements() to authenticated;

-- Cumpleaños de quien usa ATHLETE y no es socio de un gimnasio activo de ATHLETE (a esos los felicita su gym).
-- Solo llega a la app ATHLETE. 29 de febrero se festeja el 28 en años no bisiestos.
create or replace function athlete3_private.athlete_birthdays(p_today date default null)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  v_today date := coalesce(p_today, (now() at time zone 'America/Mexico_City')::date);
  v_first text;
  v_n integer := 0;
  r record;
begin
  delete from athlete3_private.athlete_birthday_log where ref_date < v_today - 30;
  for r in
    select h.user_id from athlete3_private.health_profiles h
    where h.birth_date is not null
      and h.user_id in (select athlete3_private.announcement_audience(null))
      and not exists (select 1 from athlete3_private.gym_members m join athlete3.gyms g on g.id = m.gym_id and g.status = 'active'
                      where m.user_id = h.user_id and m.gym_id <> athlete3_private.mundo_fit_id())
      and (to_char(h.birth_date, 'MM-DD') = to_char(v_today, 'MM-DD')
           or (to_char(h.birth_date, 'MM-DD') = '02-29' and to_char(v_today, 'MM-DD') = '02-28' and to_char(v_today + 1, 'MM-DD') = '03-01'))
  loop
    insert into athlete3_private.athlete_birthday_log (user_id, ref_date) values (r.user_id, v_today) on conflict do nothing;
    if not found then continue; end if;
    v_first := split_part(coalesce(athlete3_private.display_name_of(r.user_id), ''), ' ', 1);
    perform athlete3_private.push_enqueue_app(r.user_id, '¡Feliz cumpleaños' || case when v_first <> '' then ', ' || v_first else '' end || '! 🎂',
      'Que este año levantes más y te duela menos. Hoy te toca festejar. 💪', '/', 'athlete');
    v_n := v_n + 1;
  end loop;
  return v_n;
end;
$$;
revoke all on function athlete3_private.athlete_birthdays(date) from public, anon, authenticated;

-- La tarea diaria de siempre (9:00 a. m.) también revisa los cumpleaños de ATHLETE. Si eso fallara, los avisos de
-- Mundo Fit salen igual.
create or replace function athlete3_private.run_daily_notices()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v jsonb := athlete3_private.daily_notices(null);
  v_url text;
  v_secret text;
begin
  begin
    perform athlete3_private.athlete_birthdays(null);
  exception when others then raise warning 'athlete_birthdays: %', sqlerrm;
  end;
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

-- Los avisos del gimnasio Mundo Fit (mensualidad, cumpleaños) no deben aparecer en ATHLETE, donde Mundo Fit está oculto.
-- daily_notices fija el gimnasio en contexto: si es Mundo Fit, el aviso va solo a su app. Lo demás queda igual.
create or replace function athlete3_private.push_enqueue(p_user uuid, p_title text, p_body text, p_url text)
returns void language sql security definer set search_path = '' as $$
  insert into athlete3_private.push_outbox (user_id, title, body, data, app)
  select p_user, left(btrim(p_title), 80), left(btrim(p_body), 240), jsonb_build_object('kind', 'push', 'url', p_url), a.app
  from (select case when current_setting('athlete3.gyms', true) = athlete3_private.mundo_fit_id()::text then 'mundofit' end as app) a
  where p_user is not null and exists (select 1 from athlete3_private.push_tokens t where t.user_id = p_user and (a.app is null or t.app = a.app));
$$;
