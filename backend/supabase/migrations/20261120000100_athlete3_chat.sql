-- =====================================================================================
-- Mundo Fit · Mini chat socio ↔ coach / nutriólogo (en tiempo real)
--   - Una conversación por vínculo (pro_links): el socio habla con su coach y con su nutriólogo por separado.
--   - Escritura SOLO por RPC (valida vínculo vigente, largo y límite de envíos). Lectura directa de la tabla
--     únicamente de tus propios mensajes (RLS), para que Supabase Realtime entregue cada mensaje al instante.
--   - Al terminar el vínculo la conversación queda de solo lectura.
-- Aditiva: tabla y funciones nuevas.
-- =====================================================================================

create table athlete3.chat_messages (
  id uuid primary key default gen_random_uuid(),
  link_id uuid not null references athlete3_private.pro_links (id) on delete cascade,
  sender_id uuid not null references auth.users (id) on delete cascade,
  recipient_id uuid not null references auth.users (id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 1000),
  created_at timestamptz not null default now(),
  read_at timestamptz,
  constraint chat_not_self check (sender_id <> recipient_id)
);
create index chat_messages_link_idx on athlete3.chat_messages (link_id, created_at desc);
create index chat_messages_unread_idx on athlete3.chat_messages (recipient_id) where read_at is null;
alter table athlete3.chat_messages enable row level security;
alter table athlete3.chat_messages force row level security;
create policy chat_messages_own on athlete3.chat_messages for select to authenticated
  using (sender_id = (select auth.uid()) or recipient_id = (select auth.uid()));
grant select on athlete3.chat_messages to authenticated;
grant all on athlete3.chat_messages to service_role;

-- Tiempo real (en Supabase existe la publicación; en la base de pruebas local puede no existir).
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table athlete3.chat_messages;
  end if;
end $$;

-- Participante del vínculo: devuelve la otra persona; error si no participas.
create function athlete3_private.chat_peer(p_link_id uuid, p_uid uuid, p_for_write boolean)
returns uuid
language plpgsql
stable
set search_path = ''
as $$
declare
  l record;
begin
  select * into l from athlete3_private.pro_links where id = p_link_id;
  if l.id is null or (l.client_id <> p_uid and l.professional_id <> p_uid) then
    raise exception using errcode = 'P0002', message = 'ATHLETE:NOT_FOUND';
  end if;
  if p_for_write and l.ended_at is not null then
    raise exception using errcode = '42501', message = 'ATHLETE:FORBIDDEN', detail = 'el vínculo terminó';
  end if;
  return case when l.client_id = p_uid then l.professional_id else l.client_id end;
end;
$$;

-- Mis conversaciones: una por vínculo (vigentes primero), con el último mensaje y cuántos no he leído.
create function athlete3.chat_threads()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := athlete3_private.require_user_id();
begin
  return coalesce((select jsonb_agg(t order by (t->>'ended')::boolean, t->>'lastAt' desc nulls last) from (
    select jsonb_build_object(
      'linkId', l.id, 'scope', l.scope,
      'peerId', case when l.client_id = v_uid then l.professional_id else l.client_id end,
      'peerName', athlete3_private.display_name_of(case when l.client_id = v_uid then l.professional_id else l.client_id end),
      'peerRole', case when l.client_id = v_uid then (case l.scope when 'training' then 'coach' else 'nutritionist' end) else 'client' end,
      'ended', l.ended_at is not null,
      'lastBody', m.body, 'lastAt', m.created_at, 'lastMine', m.sender_id = v_uid,
      'unread', (select count(*) from athlete3.chat_messages u where u.link_id = l.id and u.recipient_id = v_uid and u.read_at is null)) as t
    from athlete3_private.pro_links l
    left join lateral (select c.body, c.created_at, c.sender_id from athlete3.chat_messages c where c.link_id = l.id order by c.created_at desc limit 1) m on true
    where (l.client_id = v_uid or l.professional_id = v_uid)
      and (l.ended_at is null or m.created_at is not null)
    limit 300) x), '[]'::jsonb);
end;
$$;

-- Mensajes de una conversación (los más recientes primero; `p_before` para cargar más viejos).
create function athlete3.chat_messages_page(p_link_id uuid, p_before timestamptz default null, p_limit integer default 50)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := athlete3_private.require_user_id();
  v_peer uuid := athlete3_private.chat_peer(p_link_id, v_uid, false);
begin
  return coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'body', c.body, 'createdAt', c.created_at,
      'mine', c.sender_id = v_uid, 'readAt', c.read_at) order by c.created_at desc)
    from (select * from athlete3.chat_messages c where c.link_id = p_link_id and (p_before is null or c.created_at < p_before)
          order by c.created_at desc limit least(greatest(coalesce(p_limit, 50), 1), 100)) c), '[]'::jsonb);
end;
$$;

-- Enviar: vínculo vigente, 1–1000 caracteres, máximo 20 mensajes por minuto.
create function athlete3.chat_send(p_link_id uuid, p_body text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := athlete3_private.require_user_id();
  v_peer uuid := athlete3_private.chat_peer(p_link_id, v_uid, true);
  v_body text := btrim(coalesce(p_body, ''));
  v_row athlete3.chat_messages;
begin
  if char_length(v_body) not between 1 and 1000 then
    raise exception using errcode = '22023', message = 'ATHLETE:VALIDATION_FAILED', detail = 'el mensaje debe tener de 1 a 1000 caracteres';
  end if;
  if (select count(*) from athlete3.chat_messages c where c.sender_id = v_uid and c.created_at > now() - interval '1 minute') >= 20 then
    raise exception using errcode = '54000', message = 'ATHLETE:RATE_LIMITED';
  end if;
  insert into athlete3.chat_messages (link_id, sender_id, recipient_id, body) values (p_link_id, v_uid, v_peer, v_body)
  returning * into v_row;
  return jsonb_build_object('id', v_row.id, 'body', v_row.body, 'createdAt', v_row.created_at, 'mine', true, 'readAt', null);
end;
$$;

-- Marcar como leídos los mensajes que recibí en esa conversación.
create function athlete3.chat_mark_read(p_link_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := athlete3_private.require_user_id();
  v_peer uuid := athlete3_private.chat_peer(p_link_id, v_uid, false);
  v_n integer;
begin
  update athlete3.chat_messages set read_at = now() where link_id = p_link_id and recipient_id = v_uid and read_at is null;
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;

create function athlete3.chat_unread_count()
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select count(*)::integer from athlete3.chat_messages c
  where c.recipient_id = athlete3_private.require_user_id() and c.read_at is null
$$;

grant execute on function athlete3_private.chat_peer(uuid, uuid, boolean) to service_role;
grant execute on function athlete3.chat_threads() to authenticated;
grant execute on function athlete3.chat_messages_page(uuid, timestamptz, integer) to authenticated;
grant execute on function athlete3.chat_send(uuid, text) to authenticated;
grant execute on function athlete3.chat_mark_read(uuid) to authenticated;
grant execute on function athlete3.chat_unread_count() to authenticated;

-- ---------------------------------------------------------------------------------
revoke execute on all functions in schema athlete3 from public, anon;
revoke execute on all functions in schema athlete3_private from public, anon;
revoke all on all tables in schema athlete3 from public, anon;
revoke all on all tables in schema athlete3_private from public, anon;
revoke all on all sequences in schema athlete3 from public, anon;
revoke all on all sequences in schema athlete3_private from public, anon;

do $$
declare
  r record;
begin
  -- 1) Toda tabla con RLS habilitado y forzado.
  for r in
    select n.nspname, c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname in ('athlete3', 'athlete3_private') and c.relkind in ('r', 'p')
      and not (c.relrowsecurity and c.relforcerowsecurity)
  loop
    raise exception 'Tabla sin RLS forzado: %.%', r.nspname, r.relname;
  end loop;

  -- 2) Ninguna tabla accesible por anon.
  for r in
    select n.nspname, c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname in ('athlete3', 'athlete3_private') and c.relkind in ('r', 'p', 'v', 'm')
      and (has_table_privilege('anon', c.oid, 'select, insert, update, delete, truncate, references, trigger'))
  loop
    raise exception 'Tabla accesible por anon: %.%', r.nspname, r.relname;
  end loop;

  -- 3) Ninguna función ejecutable por anon (cubre también PUBLIC).
  for r in
    select n.nspname, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('athlete3', 'athlete3_private') and has_function_privilege('anon', p.oid, 'execute')
  loop
    raise exception 'Función ejecutable por anon: %.%', r.nspname, r.proname;
  end loop;

  -- 4) Ningún privilegio DELETE/TRUNCATE para authenticated (el borrado es lógico).
  for r in
    select n.nspname, c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname in ('athlete3', 'athlete3_private') and c.relkind in ('r', 'p')
      and (has_table_privilege('authenticated', c.oid, 'delete') or has_table_privilege('authenticated', c.oid, 'truncate'))
  loop
    raise exception 'authenticated puede borrar físicamente: %.%', r.nspname, r.relname;
  end loop;

  -- 5) Toda función SECURITY DEFINER con search_path fijado.
  for r in
    select n.nspname, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('athlete3', 'athlete3_private') and p.prosecdef
      and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) cfg where cfg like 'search_path=%')
  loop
    raise exception 'SECURITY DEFINER sin search_path: %.%', r.nspname, r.proname;
  end loop;

  -- 6) Nada nuevo en public creado por estas migraciones (heurística: objetos con prefijo athlete).
  for r in
    select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relname ilike 'athlete%'
  loop
    raise exception 'Objeto ATHLETE en public: %', r.relname;
  end loop;
end $$;
