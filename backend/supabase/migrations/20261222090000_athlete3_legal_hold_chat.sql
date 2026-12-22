-- Retención legal (periodo de bloqueo) de chats y reportes: 6 meses.
-- Cuando una cuenta se borra (desde la app, desde Socios del panel, o un mensaje por cualquier camino), antes se guarda una copia
-- en una caja privada: contenido, fecha, gym y el correo que tenía cada persona. Nadie la ve en la app ni en los
-- paneles; solo LIRCA (admin de plataforma) puede consultarla y cada consulta queda registrada.
-- Se borra sola a los 6 meses, salvo que haya un reporte abierto de esa conversación: entonces espera a que se resuelva.
-- Recordatorio: el aviso de privacidad debe mencionarlo.

create table athlete3_private.legal_hold_messages (
  message_id uuid primary key,
  gym_id uuid,
  link_id uuid,
  sender_id uuid not null,
  sender_email text,
  recipient_id uuid not null,
  recipient_email text,
  body text not null,
  sent_at timestamptz not null,
  held_at timestamptz not null default now(),
  reason text not null check (reason in ('account_deleted', 'message_deleted')),
  purge_after timestamptz not null default (now() + interval '6 months')
);
create index legal_hold_messages_people_idx on athlete3_private.legal_hold_messages (sender_id, recipient_id);
create index legal_hold_messages_purge_idx on athlete3_private.legal_hold_messages (purge_after);

create table athlete3_private.legal_hold_reports (
  report_id uuid primary key,
  gym_id uuid,
  link_id uuid,
  message_id uuid,
  reporter_id uuid not null,
  reporter_email text,
  reported_id uuid not null,
  reported_email text,
  reason text not null,
  details text,
  blocked boolean not null default false,
  created_at timestamptz not null,
  resolved_at timestamptz,
  held_at timestamptz not null default now(),
  purge_after timestamptz not null default (now() + interval '6 months')
);
create index legal_hold_reports_purge_idx on athlete3_private.legal_hold_reports (purge_after);

-- Quién consultó la caja y cuándo.
create table athlete3_private.legal_hold_access_log (
  id bigint generated always as identity primary key,
  viewer_id uuid not null,
  query text not null,
  results integer not null,
  viewed_at timestamptz not null default now()
);

do $$
declare t text;
begin
  foreach t in array array['legal_hold_messages', 'legal_hold_reports', 'legal_hold_access_log'] loop
    execute format('alter table athlete3_private.%I enable row level security', t);
    execute format('alter table athlete3_private.%I force row level security', t);
    execute format('revoke all on athlete3_private.%I from public, anon, authenticated', t);
  end loop;
end $$;

/** Copia a la caja todo lo de chat en que aparece una persona (antes de borrar su cuenta). */
create or replace function athlete3_private.hold_chat_of_user(p_uid uuid)
returns void
language plpgsql
security definer
set search_path to ''
as $$
begin
  insert into athlete3_private.legal_hold_messages (message_id, gym_id, link_id, sender_id, sender_email, recipient_id, recipient_email, body, sent_at, reason)
  select m.id, m.gym_id, m.link_id, m.sender_id, (select u.email from auth.users u where u.id = m.sender_id),
         m.recipient_id, (select u.email from auth.users u where u.id = m.recipient_id), m.body, m.created_at, 'account_deleted'
  from athlete3.chat_messages m where m.sender_id = p_uid or m.recipient_id = p_uid
  on conflict (message_id) do nothing;
  insert into athlete3_private.legal_hold_reports (report_id, gym_id, link_id, message_id, reporter_id, reporter_email, reported_id, reported_email,
                                                   reason, details, blocked, created_at, resolved_at)
  select r.id, r.gym_id, r.link_id, r.message_id, r.reporter_id, (select u.email from auth.users u where u.id = r.reporter_id),
         r.reported_id, (select u.email from auth.users u where u.id = r.reported_id), r.reason, r.details, r.blocked, r.created_at, r.resolved_at
  from athlete3_private.chat_reports r where r.reporter_id = p_uid or r.reported_id = p_uid
  on conflict (report_id) do nothing;
end;
$$;
revoke all on function athlete3_private.hold_chat_of_user(uuid) from public, anon, authenticated;

-- Cualquier otro borrado de un mensaje (p. ej. si se borra el vínculo coach–atleta) también deja su copia.
create or replace function athlete3_private.tg_hold_before_message_delete()
returns trigger
language plpgsql
security definer
set search_path to ''
as $$
begin
  insert into athlete3_private.legal_hold_messages (message_id, gym_id, link_id, sender_id, sender_email, recipient_id, recipient_email, body, sent_at, reason)
  values (old.id, old.gym_id, old.link_id, old.sender_id, (select u.email from auth.users u where u.id = old.sender_id),
          old.recipient_id, (select u.email from auth.users u where u.id = old.recipient_id), old.body, old.created_at, 'message_deleted')
  on conflict (message_id) do nothing;
  return old;
end;
$$;
revoke all on function athlete3_private.tg_hold_before_message_delete() from public, anon, authenticated;
drop trigger if exists chat_messages_legal_hold on athlete3.chat_messages;
create trigger chat_messages_legal_hold before delete on athlete3.chat_messages
  for each row execute function athlete3_private.tg_hold_before_message_delete();

/** Borra lo vencido (6 meses), salvo lo ligado a un reporte que sigue abierto. Devuelve cuántos mensajes borró. */
create or replace function athlete3_private.purge_legal_hold()
returns integer
language plpgsql
security definer
set search_path to ''
as $$
declare n integer;
begin
  delete from athlete3_private.legal_hold_messages h
  where h.purge_after < now()
    and not exists (select 1 from athlete3_private.legal_hold_reports r where r.link_id = h.link_id and r.resolved_at is null)
    and not exists (select 1 from athlete3_private.chat_reports r where r.link_id = h.link_id and r.resolved_at is null);
  get diagnostics n = row_count;
  delete from athlete3_private.legal_hold_reports r where r.purge_after < now() and r.resolved_at is not null;
  delete from athlete3_private.legal_hold_access_log where viewed_at < now() - interval '2 years';
  return n;
end;
$$;
revoke all on function athlete3_private.purge_legal_hold() from public, anon, authenticated;

/** Solo LIRCA: consulta la caja por correo (de quien envió o recibió). Cada consulta queda registrada. */
create or replace function athlete3.platform_legal_hold(p_email text)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare v_uid uuid := athlete3_private.require_user_id(); v_email text := lower(trim(p_email)); v jsonb; n integer;
begin
  perform athlete3_private.require_platform_admin();
  if coalesce(v_email, '') !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception using errcode = '22023', message = 'ATHLETE:VALIDATION_FAILED', detail = 'escribe un correo completo';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('sentAt', h.sent_at, 'from', h.sender_email, 'to', h.recipient_email, 'body', h.body,
           'gymId', h.gym_id, 'heldAt', h.held_at, 'purgeAfter', h.purge_after) order by h.sent_at), '[]'::jsonb), count(*)
    into v, n
  from athlete3_private.legal_hold_messages h where lower(h.sender_email) = v_email or lower(h.recipient_email) = v_email;
  insert into athlete3_private.legal_hold_access_log (viewer_id, query, results) values (v_uid, v_email, n);
  return jsonb_build_object('messages', v,
    'reports', coalesce((select jsonb_agg(jsonb_build_object('createdAt', r.created_at, 'reporter', r.reporter_email, 'reported', r.reported_email,
        'reason', r.reason, 'details', r.details, 'resolvedAt', r.resolved_at) order by r.created_at)
      from athlete3_private.legal_hold_reports r where lower(r.reporter_email) = v_email or lower(r.reported_email) = v_email), '[]'::jsonb));
end;
$$;
revoke all on function athlete3.platform_legal_hold(text) from public, anon;
grant execute on function athlete3.platform_legal_hold(text) to authenticated;

-- Limpieza diaria a las 4:10 a. m. de CDMX (10:10 UTC), solo donde hay pg_cron.
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.unschedule(jobid) from cron.job where jobname = 'athlete-retencion-legal';
    perform cron.schedule('athlete-retencion-legal', '10 10 * * *', 'select athlete3_private.purge_legal_hold()');
  end if;
end $$;

-- ---------- Las dos formas de borrar una cuenta guardan primero los chats ----------
CREATE OR REPLACE FUNCTION athlete3.delete_my_account()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid := auth.uid();
  v_files jsonb;
begin
  if v_uid is null then raise exception using errcode = '42501', message = 'ATHLETE:FORBIDDEN', detail = 'sin sesión'; end if;
  if athlete3_private.has_role(v_uid, 'owner') then
    raise exception using errcode = '42501', message = 'ATHLETE:FORBIDDEN', detail = 'la cuenta del dueño no se borra desde la app';
  end if;
  perform athlete3_private.consume_rate_limit('delete_account', 5, 3600);
  v_files := jsonb_build_object(
    'nutrition-plans', coalesce((select jsonb_agg(f.path) from athlete3_private.nutrition_plan_files f where f.client_id = v_uid), '[]'::jsonb),
    'avatars', coalesce((select jsonb_agg(a.path) from athlete3_private.user_avatars a where a.user_id = v_uid), '[]'::jsonb));
  perform athlete3_private.hold_chat_of_user(v_uid); -- retención legal de chats (6 meses)
  delete from auth.users where id = v_uid;
  return v_files;
end;
$function$;

CREATE OR REPLACE FUNCTION athlete3.staff_delete_member(p_user_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid := athlete3_private.require_user_id();
  v_files jsonb;
begin
  if not athlete3_private.has_role(v_uid, 'owner') then
    raise exception using errcode = '42501', message = 'ATHLETE:FORBIDDEN', detail = 'solo el dueño puede eliminar socios';
  end if;
  if p_user_id is null or p_user_id = v_uid then
    raise exception using errcode = '42501', message = 'ATHLETE:FORBIDDEN', detail = 'no puedes eliminar tu propia cuenta desde aquí';
  end if;
  if exists (select 1 from athlete3_private.gym_staff s where s.user_id = p_user_id) then
    raise exception using errcode = '42501', message = 'ATHLETE:FORBIDDEN', detail = 'es parte del equipo: primero quítale el rol';
  end if;
  -- Solo socios de un gym donde quien borra es DUEÑO (antes una cuenta sin gym podía borrarla el dueño de cualquier gym).
  if not exists (select 1 from athlete3_private.gym_members m
                 join athlete3_private.gym_staff s on s.gym_id = m.gym_id and s.user_id = v_uid and s.role = 'owner'
                 where m.user_id = p_user_id) then
    raise exception using errcode = 'P0002', message = 'ATHLETE:NOT_FOUND', detail = 'no es socio de tu gimnasio';
  end if;
  if not exists (select 1 from auth.users u where u.id = p_user_id) then
    raise exception using errcode = 'P0002', message = 'ATHLETE:NOT_FOUND';
  end if;
  perform athlete3_private.consume_rate_limit('staff_delete_member', 30, 3600);
  v_files := jsonb_build_object(
    'nutrition-plans', coalesce((select jsonb_agg(f.path) from athlete3_private.nutrition_plan_files f where f.client_id = p_user_id), '[]'::jsonb),
    'avatars', coalesce((select jsonb_agg(a.path) from athlete3_private.user_avatars a where a.user_id = p_user_id), '[]'::jsonb));
  perform athlete3_private.hold_chat_of_user(p_user_id); -- retención legal de chats (6 meses)
  delete from auth.users where id = p_user_id;
  return v_files;
end;
$function$;
