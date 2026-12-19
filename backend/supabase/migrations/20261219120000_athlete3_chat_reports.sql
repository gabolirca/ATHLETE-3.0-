-- Chat: reportar y bloquear (Apple 1.2 — contenido de usuarios).
--   - chat_report: el participante reporta la conversación (o un mensaje). Se guarda y se avisa a los dueños del gym
--     por push para que lo revisen en menos de 24 h.
--   - chat_block: el socio (o el profesional) bloquea a la otra persona: el vínculo termina, la conversación queda de
--     solo lectura y queda registrado el bloqueo (recepción ya no debería volver a asignarlo).

create table athlete3_private.chat_reports (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid references athlete3.gyms (id) on delete cascade,
  link_id uuid not null references athlete3_private.pro_links (id) on delete cascade,
  message_id uuid references athlete3.chat_messages (id) on delete set null,
  reporter_id uuid not null references auth.users (id) on delete cascade,
  reported_id uuid not null references auth.users (id) on delete cascade,
  reason text not null check (reason in ('spam', 'abuse', 'inappropriate', 'other')),
  details text check (details is null or char_length(details) <= 500),
  blocked boolean not null default false,
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolved_by uuid references auth.users (id) on delete set null
);
create index chat_reports_open_idx on athlete3_private.chat_reports (gym_id, created_at desc) where resolved_at is null;
alter table athlete3_private.chat_reports enable row level security;
alter table athlete3_private.chat_reports force row level security;
grant all on athlete3_private.chat_reports to service_role;

create function athlete3_private.chat_notify_owners(p_gym uuid, p_title text, p_body text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare r record;
begin
  for r in select distinct s.user_id from athlete3_private.gym_staff s where s.role = 'owner' and (p_gym is null or s.gym_id = p_gym) loop
    perform athlete3_private.push_enqueue(r.user_id, p_title, p_body, '/');
  end loop;
end;
$$;
revoke all on function athlete3_private.chat_notify_owners(uuid, text, text) from public, anon, authenticated;

create function athlete3.chat_report(p_link_id uuid, p_reason text, p_details text default null, p_message_id uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := athlete3_private.require_user_id();
  v_peer uuid := athlete3_private.chat_peer(p_link_id, v_uid, false);
  v_gym uuid := (select l.gym_id from athlete3_private.pro_links l where l.id = p_link_id);
  v_id uuid;
begin
  if p_reason is null or p_reason not in ('spam', 'abuse', 'inappropriate', 'other') then
    raise exception using errcode = '22023', message = 'ATHLETE:VALIDATION_FAILED', detail = 'motivo no válido';
  end if;
  if p_message_id is not null and not exists (select 1 from athlete3.chat_messages m where m.id = p_message_id and m.link_id = p_link_id) then
    raise exception using errcode = 'P0002', message = 'ATHLETE:NOT_FOUND';
  end if;
  if (select count(*) from athlete3_private.chat_reports r where r.reporter_id = v_uid and r.created_at > now() - interval '1 hour') >= 10 then
    raise exception using errcode = '54000', message = 'ATHLETE:RATE_LIMITED';
  end if;
  insert into athlete3_private.chat_reports (gym_id, link_id, message_id, reporter_id, reported_id, reason, details)
  values (v_gym, p_link_id, p_message_id, v_uid, v_peer, p_reason, nullif(left(btrim(coalesce(p_details, '')), 500), ''))
  returning id into v_id;
  perform athlete3_private.chat_notify_owners(v_gym, 'Nuevo reporte en el chat',
    'Un usuario reportó una conversación. Revísala en el panel.');
  return jsonb_build_object('id', v_id);
end;
$$;

create function athlete3.chat_block(p_link_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := athlete3_private.require_user_id();
  v_peer uuid := athlete3_private.chat_peer(p_link_id, v_uid, false);
  v_gym uuid := (select l.gym_id from athlete3_private.pro_links l where l.id = p_link_id);
begin
  update athlete3_private.pro_links set ended_at = now() where id = p_link_id and ended_at is null;
  insert into athlete3_private.chat_reports (gym_id, link_id, reporter_id, reported_id, reason, blocked)
  values (v_gym, p_link_id, v_uid, v_peer, 'other', true);
  perform athlete3_private.chat_notify_owners(v_gym, 'Bloqueo en el chat',
    'Un usuario bloqueó a su coach o nutriólogo. Revísalo en el panel.');
end;
$$;

-- Panel: reportes del gym (dueño y recepción).
create function athlete3.staff_chat_reports(p_include_resolved boolean default false)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare v_uid uuid := athlete3_private.require_user_id();
begin
  if not athlete3_private.is_staff(v_uid) then
    raise exception using errcode = '42501', message = 'ATHLETE:FORBIDDEN';
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object(
      'id', r.id, 'createdAt', r.created_at, 'reason', r.reason, 'details', r.details, 'blocked', r.blocked,
      'reporter', athlete3_private.display_name_of(r.reporter_id), 'reported', athlete3_private.display_name_of(r.reported_id),
      'message', (select m.body from athlete3.chat_messages m where m.id = r.message_id), 'resolvedAt', r.resolved_at)
      order by r.created_at desc)
    from athlete3_private.chat_reports r
    where r.gym_id = any (athlete3_private.context_gyms()) and (p_include_resolved or r.resolved_at is null)), '[]'::jsonb);
end;
$$;

create function athlete3.staff_resolve_chat_report(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_uid uuid := athlete3_private.require_user_id();
begin
  if not athlete3_private.is_staff(v_uid) then
    raise exception using errcode = '42501', message = 'ATHLETE:FORBIDDEN';
  end if;
  update athlete3_private.chat_reports set resolved_at = now(), resolved_by = v_uid
  where id = p_id and resolved_at is null and gym_id = any (athlete3_private.context_gyms());
end;
$$;

revoke all on function athlete3.chat_report(uuid, text, text, uuid) from public, anon;
revoke all on function athlete3.chat_block(uuid) from public, anon;
revoke all on function athlete3.staff_chat_reports(boolean) from public, anon;
revoke all on function athlete3.staff_resolve_chat_report(uuid) from public, anon;
grant execute on function athlete3.chat_report(uuid, text, text, uuid) to authenticated;
grant execute on function athlete3.chat_block(uuid) to authenticated;
grant execute on function athlete3.staff_chat_reports(boolean) to authenticated;
grant execute on function athlete3.staff_resolve_chat_report(uuid) to authenticated;
