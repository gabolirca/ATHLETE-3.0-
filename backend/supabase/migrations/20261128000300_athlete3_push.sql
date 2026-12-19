-- Notificaciones push (Expo Push → APNs / FCM).
--   1. push_tokens: el token de cada teléfono, ligado a la cuenta que tiene sesión en él (si otra cuenta entra en el
--      mismo teléfono, el token pasa a esa cuenta). Se borra en cascada al borrar la cuenta.
--   2. push_outbox: avisos pendientes. Los llenan triggers de la base (mensaje nuevo, rutina asignada, comentario del
--      coach, plan en PDF, cita agendada o cancelada por el profesional) y send_test_push().
--      La función del servidor `enviar-avisos` los toma con claim_push_batch() (solo service_role) y los manda a Expo.
--   Nadie puede escribir avisos arbitrarios a otra persona: solo los triggers, con textos fijos.

create table athlete3_private.push_tokens (
  token text primary key check (token ~ '^Expo(nent)?PushToken\[[A-Za-z0-9_-]{10,100}\]$'),
  user_id uuid not null references auth.users (id) on delete cascade,
  platform text not null check (platform in ('ios', 'android')),
  updated_at timestamptz not null default now()
);
create index push_tokens_user_idx on athlete3_private.push_tokens (user_id);
alter table athlete3_private.push_tokens enable row level security;
alter table athlete3_private.push_tokens force row level security;
grant all on athlete3_private.push_tokens to service_role;

create table athlete3_private.push_outbox (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 80),
  body text not null check (char_length(body) between 1 and 240),
  data jsonb not null default '{}'::jsonb check (jsonb_typeof(data) = 'object'),
  created_at timestamptz not null default now(),
  sent_at timestamptz
);
create index push_outbox_pending_idx on athlete3_private.push_outbox (id) where sent_at is null;
alter table athlete3_private.push_outbox enable row level security;
alter table athlete3_private.push_outbox force row level security;
grant all on athlete3_private.push_outbox to service_role;

create function athlete3_private.push_enqueue(p_user uuid, p_title text, p_body text, p_url text)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into athlete3_private.push_outbox (user_id, title, body, data)
  select p_user, left(btrim(p_title), 80), left(btrim(p_body), 240), jsonb_build_object('kind', 'push', 'url', p_url)
  where p_user is not null and exists (select 1 from athlete3_private.push_tokens t where t.user_id = p_user);
$$;

-- ---------- App: registrar el teléfono ----------
create function athlete3.register_push_token(p_token text, p_platform text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception using errcode = '42501', message = 'ATHLETE:FORBIDDEN'; end if;
  if p_token is null or p_token !~ '^Expo(nent)?PushToken\[[A-Za-z0-9_-]{10,100}\]$' or p_platform not in ('ios', 'android') then
    raise exception using errcode = '22023', message = 'ATHLETE:VALIDATION_FAILED', detail = 'token inválido';
  end if;
  insert into athlete3_private.push_tokens (token, user_id, platform) values (p_token, v_uid, p_platform)
  on conflict (token) do update set user_id = excluded.user_id, platform = excluded.platform, updated_at = now();
  -- Máximo 10 teléfonos por cuenta: se quedan los más recientes.
  delete from athlete3_private.push_tokens where user_id = v_uid and token in (
    select token from athlete3_private.push_tokens where user_id = v_uid order by updated_at desc offset 10);
  return true;
end;
$$;

create function athlete3.unregister_push_token(p_token text)
returns boolean
language sql
security definer
set search_path = ''
as $$
  with d as (delete from athlete3_private.push_tokens where token = p_token and user_id = auth.uid() returning 1)
  select exists (select 1 from d);
$$;

create function athlete3.send_test_push()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_n integer;
begin
  if v_uid is null then raise exception using errcode = '42501', message = 'ATHLETE:FORBIDDEN'; end if;
  perform athlete3_private.consume_rate_limit('test_push', 10, 3600);
  select count(*) into v_n from athlete3_private.push_tokens where user_id = v_uid;
  perform athlete3_private.push_enqueue(v_uid, 'Mundo Fit', 'Así te van a llegar los avisos de tu coach y tu nutriólogo 💪', '/settings');
  return jsonb_build_object('devices', v_n);
end;
$$;

-- ---------- Servidor: tomar y limpiar ----------
create function athlete3.claim_push_batch(p_limit integer default 100)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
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
    returning o.id, o.user_id, o.title, o.body, o.data
  )
  select coalesce(jsonb_agg(jsonb_build_object('to', t.token, 'title', m.title, 'body', m.body, 'data', m.data) order by m.id), '[]'::jsonb)
  into v from marked m join athlete3_private.push_tokens t on t.user_id = m.user_id;
  return v;
end;
$$;

create function athlete3.drop_push_tokens(p_tokens text[])
returns integer
language sql
security definer
set search_path = ''
as $$
  with d as (delete from athlete3_private.push_tokens where token = any (p_tokens) returning 1) select count(*)::int from d;
$$;

-- ---------- Triggers: qué genera un aviso ----------
create function athlete3_private.tg_push_chat()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform athlete3_private.push_enqueue(new.recipient_id, athlete3_private.display_name_of(new.sender_id), new.body, '/chat/' || new.link_id::text);
  return null;
end;
$$;
create trigger chat_messages_push after insert on athlete3.chat_messages for each row execute function athlete3_private.tg_push_chat();

create function athlete3_private.tg_push_plan()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.assigned_by is not null and new.assigned_by <> new.user_id then
    perform athlete3_private.push_enqueue(new.user_id, 'Nueva rutina de tu coach',
      format('%s te asignó «%s». Ya la tienes en Entrenar.', coalesce(new.assigned_by_name, 'Tu coach'), new.name), '/train');
  end if;
  return null;
end;
$$;
create trigger training_plans_push after insert on athlete3.training_plans for each row execute function athlete3_private.tg_push_plan();

create function athlete3_private.tg_push_comment()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.author_id is not null and new.author_id <> new.user_id then
    perform athlete3_private.push_enqueue(new.user_id, new.author_name, new.body, '/');
  end if;
  return null;
end;
$$;
create trigger coach_comments_push after insert on athlete3.coach_comments for each row execute function athlete3_private.tg_push_comment();

create function athlete3_private.tg_push_plan_file()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform athlete3_private.push_enqueue(new.client_id, 'Tu plan de alimentación',
    format('%s subió «%s». Ábrelo en Nutrición.', coalesce(athlete3_private.display_name_of(new.professional_id), 'Tu nutriólogo'), new.title), '/nutrition');
  return null;
end;
$$;
create trigger nutrition_plan_files_push after insert on athlete3_private.nutrition_plan_files for each row execute function athlete3_private.tg_push_plan_file();

create function athlete3_private.tg_push_appointment()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_when text := to_char(new.starts_at at time zone 'America/Mexico_City', 'DD/MM HH24:MI');
begin
  if tg_op = 'INSERT' and new.created_by is distinct from new.client_id then
    perform athlete3_private.push_enqueue(new.client_id, 'Cita agendada', format('Tienes cita el %s. Puedes verla en Citas.', v_when), '/appointments');
  elsif tg_op = 'UPDATE' and new.status = 'cancelled' and old.status <> 'cancelled' and new.cancelled_by is distinct from new.client_id then
    perform athlete3_private.push_enqueue(new.client_id, 'Cita cancelada', format('Tu cita del %s se canceló. Agenda otra cuando quieras.', v_when), '/appointments');
  end if;
  return null;
end;
$$;
create trigger appointments_push after insert or update of status on athlete3_private.appointments for each row execute function athlete3_private.tg_push_appointment();

revoke all on function athlete3_private.push_enqueue(uuid, text, text, text) from public, anon, authenticated;
revoke all on function athlete3.register_push_token(text, text) from public, anon;
revoke all on function athlete3.unregister_push_token(text) from public, anon;
revoke all on function athlete3.send_test_push() from public, anon;
revoke all on function athlete3.claim_push_batch(integer) from public, anon, authenticated;
revoke all on function athlete3.drop_push_tokens(text[]) from public, anon, authenticated;
grant execute on function athlete3.register_push_token(text, text) to authenticated;
grant execute on function athlete3.unregister_push_token(text) to authenticated;
grant execute on function athlete3.send_test_push() to authenticated;
grant execute on function athlete3.claim_push_batch(integer) to service_role;
grant execute on function athlete3.drop_push_tokens(text[]) to service_role;
revoke all on function athlete3_private.tg_push_chat() from public, anon, authenticated;
revoke all on function athlete3_private.tg_push_plan() from public, anon, authenticated;
revoke all on function athlete3_private.tg_push_comment() from public, anon, authenticated;
revoke all on function athlete3_private.tg_push_plan_file() from public, anon, authenticated;
revoke all on function athlete3_private.tg_push_appointment() from public, anon, authenticated;
