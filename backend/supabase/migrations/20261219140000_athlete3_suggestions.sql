-- Sugerencias: cualquier usuario con sesión manda una idea o queja; el panel (dueño y recepción) las ve.
create table athlete3_private.suggestions (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid references athlete3.gyms (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('idea', 'problem', 'other')),
  body text not null check (char_length(btrim(body)) between 3 and 1000),
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolved_by uuid references auth.users (id) on delete set null
);
create index suggestions_open_idx on athlete3_private.suggestions (gym_id, created_at desc) where resolved_at is null;
alter table athlete3_private.suggestions enable row level security;
alter table athlete3_private.suggestions force row level security;
grant all on athlete3_private.suggestions to service_role;

create function athlete3.send_suggestion(p_kind text, p_body text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := athlete3_private.require_user_id();
  v_body text := btrim(coalesce(p_body, ''));
  v_id uuid;
begin
  if p_kind is null or p_kind not in ('idea', 'problem', 'other') or char_length(v_body) not between 3 and 1000 then
    raise exception using errcode = '22023', message = 'ATHLETE:VALIDATION_FAILED', detail = 'escribe de 3 a 1000 caracteres';
  end if;
  if (select count(*) from athlete3_private.suggestions s where s.user_id = v_uid and s.created_at > now() - interval '1 day') >= 5 then
    raise exception using errcode = '54000', message = 'ATHLETE:RATE_LIMITED';
  end if;
  insert into athlete3_private.suggestions (gym_id, user_id, kind, body)
  values (athlete3_private.current_gym(), v_uid, p_kind, v_body) returning id into v_id;
  return jsonb_build_object('id', v_id);
end;
$$;

create function athlete3.staff_suggestions(p_include_resolved boolean default false)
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
  return coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'createdAt', s.created_at, 'kind', s.kind, 'body', s.body,
      'name', athlete3_private.display_name_of(s.user_id), 'email', (select u.email from auth.users u where u.id = s.user_id),
      'resolvedAt', s.resolved_at) order by s.created_at desc)
    from athlete3_private.suggestions s
    where (s.gym_id is null or s.gym_id = any (athlete3_private.context_gyms())) and (p_include_resolved or s.resolved_at is null)), '[]'::jsonb);
end;
$$;

create function athlete3.staff_resolve_suggestion(p_id uuid)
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
  update athlete3_private.suggestions set resolved_at = now(), resolved_by = v_uid
  where id = p_id and resolved_at is null and (gym_id is null or gym_id = any (athlete3_private.context_gyms()));
end;
$$;

revoke all on function athlete3.send_suggestion(text, text) from public, anon;
revoke all on function athlete3.staff_suggestions(boolean) from public, anon;
revoke all on function athlete3.staff_resolve_suggestion(uuid) from public, anon;
grant execute on function athlete3.send_suggestion(text, text) to authenticated;
grant execute on function athlete3.staff_suggestions(boolean) to authenticated;
grant execute on function athlete3.staff_resolve_suggestion(uuid) to authenticated;
