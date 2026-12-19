-- =====================================================================================
-- ATHLETE multi-gimnasio · 3/3 Funciones del gym (generado por drafts/multi-gym/gen.py desde Mundo Fit).
-- Cada función recibe p_gym_id (opcional). Lo primero que hace es use_gym(p_gym_id): sin él, la app de
-- Mundo Fit sigue funcionando igual; con él, ATHLETE trabaja con el gym elegido. Pasan al rol athlete3_gym_exec.
-- =====================================================================================

drop function athlete3.appointment_pros();
CREATE FUNCTION athlete3.appointment_pros(p_gym_id uuid DEFAULT NULL)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v__gym uuid := athlete3_private.use_gym(p_gym_id, 'member');
begin
  perform athlete3_private.require_user_id();
  return coalesce((select jsonb_agg(jsonb_build_object('userId', p.professional_id, 'name', athlete3_private.display_name_of(p.professional_id),
      'role', case when athlete3_private.has_role(p.professional_id, 'nutritionist') then 'nutritionist' else 'coach' end,
      'branches', (select jsonb_agg(distinct b.name) from athlete3_private.pro_availability r join athlete3_private.gym_branches b on b.gym_id = r.gym_id and b.slug = r.branch_slug
                   where r.professional_id = p.professional_id)))
    from (select distinct r.professional_id from athlete3_private.pro_availability r) p
    where athlete3_private.has_role(p.professional_id, 'nutritionist') or athlete3_private.has_role(p.professional_id, 'coach')), '[]'::jsonb);
end;
$function$;
alter function athlete3.appointment_pros(p_gym_id uuid) owner to athlete3_gym_exec;
revoke all on function athlete3.appointment_pros(p_gym_id uuid) from public, anon;
grant execute on function athlete3.appointment_pros(p_gym_id uuid) to authenticated;

drop function athlete3.appointment_slots(p_pro uuid, p_from date, p_days integer);
CREATE FUNCTION athlete3.appointment_slots(p_pro uuid, p_from date DEFAULT NULL::date, p_days integer DEFAULT 14, p_gym_id uuid DEFAULT NULL)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v__gym uuid := athlete3_private.use_gym(p_gym_id, 'member');
  v_now timestamptz := now();
  v_today date := (v_now at time zone 'America/Mexico_City')::date;
  v_from date := greatest(coalesce(p_from, v_today), v_today);
  v_days integer := least(greatest(coalesce(p_days, 14), 1), 31 - (v_from - v_today));
begin
  perform athlete3_private.require_user_id();
  if v_days < 1 then return '[]'::jsonb; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('date', day, 'slots', slots) order by day) from (
    select (s.starts_at at time zone 'America/Mexico_City')::date as day,
           jsonb_agg(jsonb_build_object('startsAt', s.starts_at, 'time', to_char(s.starts_at at time zone 'America/Mexico_City', 'HH24:MI'), 'branch', s.branch_slug) order by s.starts_at) as slots
    from athlete3_private.appt_free_slots(p_pro, v_from, v_days, v_now + interval '30 minutes') s
    group by 1) x), '[]'::jsonb);
end;
$function$;
alter function athlete3.appointment_slots(p_pro uuid, p_from date, p_days integer, p_gym_id uuid) owner to athlete3_gym_exec;
revoke all on function athlete3.appointment_slots(p_pro uuid, p_from date, p_days integer, p_gym_id uuid) from public, anon;
grant execute on function athlete3.appointment_slots(p_pro uuid, p_from date, p_days integer, p_gym_id uuid) to authenticated;

drop function athlete3.book_appointment(p_pro uuid, p_starts_at timestamp with time zone, p_note text);
CREATE FUNCTION athlete3.book_appointment(p_pro uuid, p_starts_at timestamp with time zone, p_note text DEFAULT NULL::text, p_gym_id uuid DEFAULT NULL)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v__gym uuid := athlete3_private.use_gym(p_gym_id, 'member');
  v_uid uuid := athlete3_private.require_user_id();
  v_now timestamptz := now();
  v_today date := (v_now at time zone 'America/Mexico_City')::date;
  v_branch text;
  v_row athlete3_private.appointments;
begin
  if p_pro = v_uid then raise exception using errcode = '22023', message = 'ATHLETE:VALIDATION_FAILED', detail = 'no puedes agendarte contigo'; end if;
  if char_length(coalesce(p_note, '')) > 300 then raise exception using errcode = '22023', message = 'ATHLETE:VALIDATION_FAILED', detail = 'nota de máximo 300 letras'; end if;
  perform athlete3_private.consume_rate_limit('book_appointment', 10, 3600);
  perform pg_advisory_xact_lock(hashtext('appt:' || p_pro::text));
  if (select count(*) from athlete3_private.appointments a where a.client_id = v_uid and a.professional_id = p_pro
      and a.status = 'booked' and a.starts_at > v_now) >= 2 then
    raise exception using errcode = '22023', message = 'ATHLETE:VALIDATION_FAILED', detail = 'ya tienes 2 citas próximas con este profesional';
  end if;
  select s.branch_slug into v_branch from athlete3_private.appt_free_slots(p_pro, (p_starts_at at time zone 'America/Mexico_City')::date, 1, v_now + interval '30 minutes') s
    where s.starts_at = p_starts_at and (p_starts_at at time zone 'America/Mexico_City')::date <= v_today + 30;
  if not found then
    raise exception using errcode = 'P0001', message = 'ATHLETE:CONFLICT', detail = 'ese horario ya no está disponible';
  end if;
  insert into athlete3_private.appointments (professional_id, client_id, starts_at, ends_at, branch_slug, note, created_by)
  values (p_pro, v_uid, p_starts_at, p_starts_at + interval '30 minutes', v_branch, nullif(btrim(p_note), ''), v_uid) returning * into v_row;
  return athlete3_private.appt_json(v_row, false);
end;
$function$;
alter function athlete3.book_appointment(p_pro uuid, p_starts_at timestamp with time zone, p_note text, p_gym_id uuid) owner to athlete3_gym_exec;
revoke all on function athlete3.book_appointment(p_pro uuid, p_starts_at timestamp with time zone, p_note text, p_gym_id uuid) from public, anon;
grant execute on function athlete3.book_appointment(p_pro uuid, p_starts_at timestamp with time zone, p_note text, p_gym_id uuid) to authenticated;

drop function athlete3.cancel_appointment(p_id uuid);
CREATE FUNCTION athlete3.cancel_appointment(p_id uuid, p_gym_id uuid DEFAULT NULL)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v__gym uuid := athlete3_private.use_gym(p_gym_id, 'member');
  v_uid uuid := athlete3_private.require_user_id();
  v_now timestamptz := now();
  a athlete3_private.appointments;
begin
  select * into a from athlete3_private.appointments where id = p_id and (client_id = v_uid or professional_id = v_uid) for update;
  if a.id is null then raise exception using errcode = 'P0002', message = 'ATHLETE:NOT_FOUND'; end if;
  if a.status <> 'booked' then raise exception using errcode = 'P0001', message = 'ATHLETE:INVALID_STATE', detail = 'la cita ya no está activa'; end if;
  if a.client_id = v_uid and a.professional_id <> v_uid and a.starts_at - v_now < interval '24 hours' then
    raise exception using errcode = '42501', message = 'ATHLETE:FORBIDDEN', detail = 'faltan menos de 24 horas: avisa directamente a tu profesional';
  end if;
  update athlete3_private.appointments set status = 'cancelled', cancelled_at = v_now, cancelled_by = v_uid where id = p_id returning * into a;
  return athlete3_private.appt_json(a, a.professional_id = v_uid);
end;
$function$;
alter function athlete3.cancel_appointment(p_id uuid, p_gym_id uuid) owner to athlete3_gym_exec;
revoke all on function athlete3.cancel_appointment(p_id uuid, p_gym_id uuid) from public, anon;
grant execute on function athlete3.cancel_appointment(p_id uuid, p_gym_id uuid) to authenticated;

drop function athlete3.challenge_status(p_today date);
CREATE FUNCTION athlete3.challenge_status(p_today date DEFAULT NULL::date, p_gym_id uuid DEFAULT NULL)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v__gym uuid := athlete3_private.use_gym(p_gym_id, 'member');
  v_uid uuid := athlete3_private.require_user_id();
  v_today date := coalesce(p_today, (now() at time zone 'America/Mexico_City')::date);
  v_month date := date_trunc('month', v_today)::date;
  v_end date := (date_trunc('month', v_today) + interval '1 month - 1 day')::date;
  v_ch athlete3_private.gym_challenges;
  v_goal integer;
  v_my_branch text;
  v_my_days integer;
  v_table jsonb;
  v_key text;
  v_completed integer;
begin
  select * into v_ch from athlete3_private.gym_challenges where month = v_month;
  v_goal := coalesce(v_ch.goal_days, 12);
  select branch_slug into v_my_branch from athlete3_private.gym_members where user_id = v_uid;
  v_my_days := athlete3_private.trained_days(v_uid, v_month, v_end);

  -- Meses anteriores en los que cumpliste el reto (máximo 24 hacia atrás).
  select count(*)::int into v_completed from generate_series(v_month - interval '24 months', v_month - interval '1 month', interval '1 month') m
    where athlete3_private.trained_days(v_uid, m::date, (m + interval '1 month - 1 day')::date)
      >= coalesce((select g.goal_days from athlete3_private.gym_challenges g where g.month = m::date), 12);

  if p_today is not null then
    v_table := athlete3_private.challenge_branches(v_month, v_end, v_goal);
  else
    v_key := format('challenge:%s:%s', v_month, v_goal);
    v_table := athlete3_private.cache_get(v_key, interval '5 minutes');
    if v_table is null then v_table := athlete3_private.cache_put(v_key, athlete3_private.challenge_branches(v_month, v_end, v_goal)); end if;
  end if;

  return jsonb_build_object(
    'month', v_month, 'title', coalesce(v_ch.title, 'Entrena ' || v_goal || ' días este mes'), 'goal', v_goal,
    'detail', v_ch.detail, 'daysLeft', v_end - v_today, 'myDays', v_my_days, 'done', v_my_days >= v_goal,
    'myBranch', v_my_branch, 'completedMonths', v_completed,
    'branches', coalesce((select jsonb_agg(b || jsonb_build_object('mine', b->>'slug' = v_my_branch) order by n)
      from jsonb_array_elements(v_table) with ordinality t(b, n)), '[]'::jsonb));
end;
$function$;
alter function athlete3.challenge_status(p_today date, p_gym_id uuid) owner to athlete3_gym_exec;
revoke all on function athlete3.challenge_status(p_today date, p_gym_id uuid) from public, anon;
grant execute on function athlete3.challenge_status(p_today date, p_gym_id uuid) to authenticated;

drop function athlete3.chat_mark_read(p_link_id uuid);
CREATE FUNCTION athlete3.chat_mark_read(p_link_id uuid, p_gym_id uuid DEFAULT NULL)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v__gym uuid := athlete3_private.use_gym(p_gym_id, 'member');
  v_uid uuid := athlete3_private.require_user_id();
  v_peer uuid := athlete3_private.chat_peer(p_link_id, v_uid, false);
  v_n integer;
begin
  update athlete3.chat_messages set read_at = now() where link_id = p_link_id and recipient_id = v_uid and read_at is null;
  get diagnostics v_n = row_count;
  return v_n;
end;
$function$;
alter function athlete3.chat_mark_read(p_link_id uuid, p_gym_id uuid) owner to athlete3_gym_exec;
revoke all on function athlete3.chat_mark_read(p_link_id uuid, p_gym_id uuid) from public, anon;
grant execute on function athlete3.chat_mark_read(p_link_id uuid, p_gym_id uuid) to authenticated;

drop function athlete3.chat_messages_page(p_link_id uuid, p_before timestamp with time zone, p_limit integer);
CREATE FUNCTION athlete3.chat_messages_page(p_link_id uuid, p_before timestamp with time zone DEFAULT NULL::timestamp with time zone, p_limit integer DEFAULT 50, p_gym_id uuid DEFAULT NULL)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v__gym uuid := athlete3_private.use_gym(p_gym_id, 'member');
  v_uid uuid := athlete3_private.require_user_id();
  v_peer uuid := athlete3_private.chat_peer(p_link_id, v_uid, false);
begin
  return coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'body', c.body, 'createdAt', c.created_at,
      'mine', c.sender_id = v_uid, 'readAt', c.read_at) order by c.created_at desc)
    from (select * from athlete3.chat_messages c where c.link_id = p_link_id and (p_before is null or c.created_at < p_before)
          order by c.created_at desc limit least(greatest(coalesce(p_limit, 50), 1), 100)) c), '[]'::jsonb);
end;
$function$;
alter function athlete3.chat_messages_page(p_link_id uuid, p_before timestamp with time zone, p_limit integer, p_gym_id uuid) owner to athlete3_gym_exec;
revoke all on function athlete3.chat_messages_page(p_link_id uuid, p_before timestamp with time zone, p_limit integer, p_gym_id uuid) from public, anon;
grant execute on function athlete3.chat_messages_page(p_link_id uuid, p_before timestamp with time zone, p_limit integer, p_gym_id uuid) to authenticated;

drop function athlete3.chat_send(p_link_id uuid, p_body text);
CREATE FUNCTION athlete3.chat_send(p_link_id uuid, p_body text, p_gym_id uuid DEFAULT NULL)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v__gym uuid := athlete3_private.use_gym(p_gym_id, 'member');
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
$function$;
alter function athlete3.chat_send(p_link_id uuid, p_body text, p_gym_id uuid) owner to athlete3_gym_exec;
revoke all on function athlete3.chat_send(p_link_id uuid, p_body text, p_gym_id uuid) from public, anon;
grant execute on function athlete3.chat_send(p_link_id uuid, p_body text, p_gym_id uuid) to authenticated;

drop function athlete3.chat_threads();
CREATE FUNCTION athlete3.chat_threads(p_gym_id uuid DEFAULT NULL)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v__gym uuid := athlete3_private.use_gym(p_gym_id, 'member');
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
$function$;
alter function athlete3.chat_threads(p_gym_id uuid) owner to athlete3_gym_exec;
revoke all on function athlete3.chat_threads(p_gym_id uuid) from public, anon;
grant execute on function athlete3.chat_threads(p_gym_id uuid) to authenticated;

drop function athlete3.chat_unread_count();
CREATE FUNCTION athlete3.chat_unread_count(p_gym_id uuid DEFAULT NULL)
 RETURNS integer
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v__gym uuid := athlete3_private.use_gym(p_gym_id, 'member');
  v__uid uuid := athlete3_private.require_user_id();
begin
  return (select count(*)::integer from athlete3.chat_messages c
  where c.recipient_id = v__uid and c.read_at is null);
end;
$function$;
alter function athlete3.chat_unread_count(p_gym_id uuid) owner to athlete3_gym_exec;
revoke all on function athlete3.chat_unread_count(p_gym_id uuid) from public, anon;
grant execute on function athlete3.chat_unread_count(p_gym_id uuid) to authenticated;

drop function athlete3.coach_add_comment(p_client_id uuid, p_target_type text, p_target_id uuid, p_body text);
CREATE FUNCTION athlete3.coach_add_comment(p_client_id uuid, p_target_type text, p_target_id uuid, p_body text, p_gym_id uuid DEFAULT NULL)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v__gym uuid := athlete3_private.use_gym(p_gym_id, 'member');
  v_uid uuid := athlete3_private.require_coach();
  v_id uuid := gen_random_uuid();
  v_body text := btrim(coalesce(p_body, ''));
begin
  perform athlete3_private.require_scope_link(v_uid, p_client_id, 'training');
  perform athlete3_private.consume_rate_limit('coach_comment', 120, 3600);
  if p_target_type not in ('general', 'session', 'plan') or length(v_body) not between 1 and 1000
     or (p_target_type = 'general') <> (p_target_id is null)
     or (p_target_type = 'session' and not exists (select 1 from athlete3.workout_sessions w where w.id = p_target_id and w.user_id = p_client_id and w.deleted_at is null))
     or (p_target_type = 'plan' and not exists (select 1 from athlete3.training_plans p where p.id = p_target_id and p.user_id = p_client_id and p.deleted_at is null)) then
    raise exception using errcode = 'P0001', message = 'ATHLETE:VALIDATION_FAILED', detail = 'comentario no válido';
  end if;
  insert into athlete3.coach_comments (id, user_id, author_id, author_name, target_type, target_id, body)
  values (v_id, p_client_id, v_uid, athlete3_private.display_name_of(v_uid), p_target_type, p_target_id, v_body);
  return jsonb_build_object('id', v_id);
end;
$function$;
alter function athlete3.coach_add_comment(p_client_id uuid, p_target_type text, p_target_id uuid, p_body text, p_gym_id uuid) owner to athlete3_gym_exec;
revoke all on function athlete3.coach_add_comment(p_client_id uuid, p_target_type text, p_target_id uuid, p_body text, p_gym_id uuid) from public, anon;
grant execute on function athlete3.coach_add_comment(p_client_id uuid, p_target_type text, p_target_id uuid, p_body text, p_gym_id uuid) to authenticated;

drop function athlete3.coach_assign_plan(p_client_id uuid, p_plan_id uuid);
CREATE FUNCTION athlete3.coach_assign_plan(p_client_id uuid, p_plan_id uuid, p_gym_id uuid DEFAULT NULL)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v__gym uuid := athlete3_private.use_gym(p_gym_id, 'member');
  v_uid uuid := athlete3_private.require_coach();
  v_src athlete3.training_plans;
  v_plan uuid := gen_random_uuid();
  v_day uuid;
  v_block uuid;
  v_blocks jsonb;
  v_name text;
  d athlete3.training_days;
  b athlete3.training_blocks;
begin
  perform athlete3_private.require_scope_link(v_uid, p_client_id, 'training');
  perform athlete3_private.consume_rate_limit('coach_assign', 60, 3600);
  select * into v_src from athlete3.training_plans p where p.id = p_plan_id and p.user_id = v_uid and p.deleted_at is null;
  if v_src.id is null then
    raise exception using errcode = 'P0001', message = 'ATHLETE:NOT_FOUND', detail = 'el programa no existe en tu cuenta (sincroniza primero)';
  end if;
  if exists (
    select 1 from athlete3.training_days dd join athlete3.training_day_exercises te on te.training_day_id = dd.id and te.deleted_at is null
    join athlete3.exercises e on e.id = te.exercise_id
    where dd.plan_id = p_plan_id and dd.deleted_at is null and e.user_id is not null) then
    raise exception using errcode = 'P0001', message = 'ATHLETE:VALIDATION_FAILED', detail = 'usa ejercicios personalizados';
  end if;
  if not exists (select 1 from athlete3.training_days dd where dd.plan_id = p_plan_id and dd.deleted_at is null) then
    raise exception using errcode = 'P0001', message = 'ATHLETE:VALIDATION_FAILED', detail = 'el programa no tiene días';
  end if;
  v_name := athlete3_private.display_name_of(v_uid);

  insert into athlete3.training_plans
  select (jsonb_populate_record(null::athlete3.training_plans, to_jsonb(v_src) || jsonb_build_object(
    'id', v_plan, 'user_id', p_client_id, 'status', 'active', 'deleted_at', null, 'last_mutation_id', null,
    'assigned_by', v_uid, 'assigned_by_name', v_name))).*;

  for d in select * from athlete3.training_days dd where dd.plan_id = p_plan_id and dd.deleted_at is null order by dd.position loop
    v_day := gen_random_uuid();
    insert into athlete3.training_days
    select (jsonb_populate_record(null::athlete3.training_days, to_jsonb(d) || jsonb_build_object(
      'id', v_day, 'user_id', p_client_id, 'plan_id', v_plan, 'last_mutation_id', null))).*;
    v_blocks := '{}'::jsonb;
    for b in select * from athlete3.training_blocks tb where tb.training_day_id = d.id and tb.deleted_at is null order by tb.position loop
      v_block := gen_random_uuid();
      v_blocks := v_blocks || jsonb_build_object(b.id::text, v_block);
      insert into athlete3.training_blocks
      select (jsonb_populate_record(null::athlete3.training_blocks, to_jsonb(b) || jsonb_build_object(
        'id', v_block, 'user_id', p_client_id, 'training_day_id', v_day, 'last_mutation_id', null))).*;
    end loop;
    insert into athlete3.training_day_exercises
    select (jsonb_populate_record(null::athlete3.training_day_exercises, to_jsonb(te) || jsonb_build_object(
      'id', gen_random_uuid(), 'user_id', p_client_id, 'training_day_id', v_day, 'last_mutation_id', null,
      'block_id', v_blocks -> (te.block_id::text)))).*
    from athlete3.training_day_exercises te
    where te.training_day_id = d.id and te.deleted_at is null
    order by te.position;
  end loop;
  return jsonb_build_object('planId', v_plan);
end;
$function$;
alter function athlete3.coach_assign_plan(p_client_id uuid, p_plan_id uuid, p_gym_id uuid) owner to athlete3_gym_exec;
revoke all on function athlete3.coach_assign_plan(p_client_id uuid, p_plan_id uuid, p_gym_id uuid) from public, anon;
grant execute on function athlete3.coach_assign_plan(p_client_id uuid, p_plan_id uuid, p_gym_id uuid) to authenticated;

drop function athlete3.coach_assign_program(p_client_id uuid, p_program jsonb);
CREATE FUNCTION athlete3.coach_assign_program(p_client_id uuid, p_program jsonb, p_gym_id uuid DEFAULT NULL)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v__gym uuid := athlete3_private.use_gym(p_gym_id, 'member');
  v_uid uuid := athlete3_private.require_coach();
  v_p jsonb;
  v_plan uuid := gen_random_uuid();
  v_day uuid; v_block uuid;
  d jsonb; b jsonb; e jsonb;
  di integer := 0; bi integer; ei integer; xi integer; n integer;
  v_range integer[]; v_note text; v_rest integer; v_rounds integer;
begin
  perform athlete3_private.require_scope_link(v_uid, p_client_id, 'training');
  perform athlete3_private.consume_rate_limit('coach_assign', 60, 3600);
  v_p := athlete3_private.clean_program(p_program);

  insert into athlete3.training_plans (id, user_id, name, description, status, kind, assigned_by, assigned_by_name)
  values (v_plan, p_client_id, v_p->>'name', v_p->>'notes', 'active', 'program', v_uid, athlete3_private.display_name_of(v_uid));
  for d in select * from jsonb_array_elements(v_p->'days') loop
    v_day := gen_random_uuid();
    insert into athlete3.training_days (id, user_id, plan_id, position, name, kind, modality, notes)
    values (v_day, p_client_id, v_plan, di, d->>'name', 'training', 'strength', d->>'notes');
    bi := 0; xi := 0;
    for b in select * from jsonb_array_elements(d->'blocks') loop
      v_block := gen_random_uuid();
      n := jsonb_array_length(b->'exercises');
      v_rest := (b->>'restSeconds')::int;
      v_rounds := case when n > 1 then (select max((x->>'sets')::int) from jsonb_array_elements(b->'exercises') x) end;
      insert into athlete3.training_blocks (id, user_id, training_day_id, position, name, kind, format, rounds, rest_seconds)
      values (v_block, p_client_id, v_day, bi, case n when 1 then format('%s', bi + 1) when 2 then format('%s · Biserie', bi + 1) else format('%s · Triserie', bi + 1) end,
        'strength', 'sets', v_rounds, v_rest);
      ei := 0;
      for e in select * from jsonb_array_elements(b->'exercises') loop
        v_range := athlete3_private.reps_range(e->>'reps');
        v_note := nullif(concat_ws(' · ', case when v_range is null then e->>'reps' end, e->>'notes'), '');
        insert into athlete3.training_day_exercises (id, user_id, training_day_id, exercise_id, position, block_id,
          target_sets, target_reps_min, target_reps_max, target_weight_kg, target_rest_seconds, notes)
        values (gen_random_uuid(), p_client_id, v_day,
          (select x.id from athlete3.exercises x where x.slug = e->>'slug' and x.user_id is null and x.deleted_at is null),
          xi, v_block, (e->>'sets')::int, v_range[1], v_range[2], (e->>'weightKg')::numeric,
          -- En la biserie se pasa directo al siguiente ejercicio; el descanso va al cerrar la vuelta.
          case when n > 1 and ei < n - 1 then 0 else v_rest end, v_note);
        ei := ei + 1; xi := xi + 1;
      end loop;
      bi := bi + 1;
    end loop;
    di := di + 1;
  end loop;
  return jsonb_build_object('planId', v_plan);
end;
$function$;
alter function athlete3.coach_assign_program(p_client_id uuid, p_program jsonb, p_gym_id uuid) owner to athlete3_gym_exec;
revoke all on function athlete3.coach_assign_program(p_client_id uuid, p_program jsonb, p_gym_id uuid) from public, anon;
grant execute on function athlete3.coach_assign_program(p_client_id uuid, p_program jsonb, p_gym_id uuid) to authenticated;

drop function athlete3.coach_assign_routine(p_client_id uuid, p_routine jsonb);
CREATE FUNCTION athlete3.coach_assign_routine(p_client_id uuid, p_routine jsonb, p_gym_id uuid DEFAULT NULL)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v__gym uuid := athlete3_private.use_gym(p_gym_id, 'member');
  v_uid uuid := athlete3_private.require_coach();
  v_name text;
  v_ex jsonb;
  v_notes text;
  v_plan uuid := gen_random_uuid();
  v_day uuid := gen_random_uuid();
  e jsonb;
  i integer := 0;
begin
  perform athlete3_private.require_scope_link(v_uid, p_client_id, 'training');
  perform athlete3_private.consume_rate_limit('coach_assign', 60, 3600);
  v_name := athlete3_private.clean_routine_name(p_routine->>'name');
  v_ex := athlete3_private.clean_routine_exercises(p_routine->'exercises');
  v_notes := nullif(btrim(coalesce(p_routine->>'notes', '')), '');
  if char_length(coalesce(v_notes, '')) > 500 then
    raise exception using errcode = '22023', message = 'ATHLETE:VALIDATION_FAILED', detail = 'notas de máximo 500 letras';
  end if;

  insert into athlete3.training_plans (id, user_id, name, description, status, kind, assigned_by, assigned_by_name)
  values (v_plan, p_client_id, v_name, v_notes, 'active', 'routine', v_uid, athlete3_private.display_name_of(v_uid));
  insert into athlete3.training_days (id, user_id, plan_id, position, name, kind)
  values (v_day, p_client_id, v_plan, 0, v_name, 'training');
  for e in select * from jsonb_array_elements(v_ex) loop
    insert into athlete3.training_day_exercises (id, user_id, training_day_id, exercise_id, position, target_sets, target_reps_min, target_reps_max, target_rest_seconds)
    values (gen_random_uuid(), p_client_id, v_day, (select x.id from athlete3.exercises x where x.slug = e->>'slug' and x.user_id is null and x.deleted_at is null),
      i, (e->>'sets')::int, (e->>'reps')::int, (e->>'reps')::int, (e->>'restSeconds')::int);
    i := i + 1;
  end loop;
  return jsonb_build_object('planId', v_plan);
end;
$function$;
alter function athlete3.coach_assign_routine(p_client_id uuid, p_routine jsonb, p_gym_id uuid) owner to athlete3_gym_exec;
revoke all on function athlete3.coach_assign_routine(p_client_id uuid, p_routine jsonb, p_gym_id uuid) from public, anon;
grant execute on function athlete3.coach_assign_routine(p_client_id uuid, p_routine jsonb, p_gym_id uuid) to authenticated;

drop function athlete3.coach_client_summary(p_client_id uuid, p_days integer);
CREATE FUNCTION athlete3.coach_client_summary(p_client_id uuid, p_days integer DEFAULT 28, p_gym_id uuid DEFAULT NULL)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
 SET "TimeZone" TO 'UTC'
AS $function$
declare
  v__gym uuid := athlete3_private.use_gym(p_gym_id, 'member');
  v_uid uuid := athlete3_private.require_coach();
  v_days integer := least(greatest(coalesce(p_days, 28), 7), 120);
  v_from date := current_date - v_days;
  v_planned integer;
begin
  perform athlete3_private.require_scope_link(v_uid, p_client_id, 'training');
  -- Días planeados por semana: los días de entrenamiento con día de la semana del programa activo más reciente.
  select count(*) into v_planned from athlete3.training_days d
  where d.plan_id = (select p.id from athlete3.training_plans p
                     where p.user_id = p_client_id and p.kind = 'program' and p.status = 'active' and p.deleted_at is null
                     order by p.updated_at desc limit 1)
    and d.deleted_at is null and d.kind = 'training' and d.weekday is not null;

  return jsonb_build_object(
    'fromDate', v_from,
    'plannedPerWeek', nullif(v_planned, 0),
    'sessions', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', w.id, 'localDate', w.local_date,
        'title', coalesce(w.title, d.name, 'Entrenamiento'),
        'planName', p.name,
        'minutes', case when w.ended_at is null then null else round(extract(epoch from (w.ended_at - w.started_at)) / 60) end,
        'sessionRpe', w.session_rpe,
        'workingSets', (select count(*) from athlete3.session_exercises se join athlete3.strength_sets s on s.session_exercise_id = se.id
                        where se.session_id = w.id and se.deleted_at is null and s.deleted_at is null and s.set_type = 'working'),
        'volumeKg', (select coalesce(round(sum(s.weight_kg * s.reps)), 0) from athlete3.session_exercises se join athlete3.strength_sets s on s.session_exercise_id = se.id
                     where se.session_id = w.id and se.deleted_at is null and s.deleted_at is null and s.set_type = 'working')
      ) order by w.local_date desc, w.started_at desc), '[]'::jsonb)
      from athlete3.workout_sessions w
      left join athlete3.training_days d on d.id = w.training_day_id
      left join athlete3.training_plans p on p.id = d.plan_id
      where w.user_id = p_client_id and w.status = 'completed' and w.deleted_at is null and w.local_date >= v_from),
    'cardio', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', c.id, 'localDate', c.local_date, 'activity', c.activity, 'minutes', round(c.duration_seconds / 60.0),
        'distanceM', c.distance_m, 'rpe', c.rpe) order by c.local_date desc, c.started_at desc), '[]'::jsonb)
      from athlete3.cardio_sessions c
      where c.user_id = p_client_id and c.deleted_at is null and c.local_date >= v_from),
    'weeks', (
      select coalesce(jsonb_agg(jsonb_build_object('weekStart', wk.week_start, 'done', wk.done) order by wk.week_start desc), '[]'::jsonb)
      from (
        select ws.week_start,
          (select count(*) from athlete3.workout_sessions w where w.user_id = p_client_id and w.status = 'completed' and w.deleted_at is null
             and w.local_date >= ws.week_start and w.local_date < ws.week_start + 7)
          + (select count(*) from athlete3.cardio_sessions c where c.user_id = p_client_id and c.deleted_at is null
             and c.local_date >= ws.week_start and c.local_date < ws.week_start + 7) as done
        from (select (date_trunc('week', current_date)::date - 7 * g) as week_start from generate_series(0, 3) g) ws
      ) wk),
    'topLifts', (
      select coalesce(jsonb_agg(t order by (t ->> 'e1rmKg')::numeric desc), '[]'::jsonb) from (
        select jsonb_build_object('exercise', e.name, 'e1rmKg', round(max(s.weight_kg * (1 + s.reps / 30.0)), 1),
          'bestWeightKg', max(s.weight_kg)) as t
        from athlete3.workout_sessions w
        join athlete3.session_exercises se on se.session_id = w.id and se.deleted_at is null
        join athlete3.strength_sets s on s.session_exercise_id = se.id and s.deleted_at is null and s.set_type = 'working'
        join athlete3.exercises e on e.id = se.exercise_id
        where w.user_id = p_client_id and w.status = 'completed' and w.deleted_at is null and w.local_date >= v_from
          and s.weight_kg > 0 and s.reps between 1 and 30
        group by e.name
        order by max(s.weight_kg * (1 + s.reps / 30.0)) desc
        limit 6) x)
  );
end;
$function$;
alter function athlete3.coach_client_summary(p_client_id uuid, p_days integer, p_gym_id uuid) owner to athlete3_gym_exec;
revoke all on function athlete3.coach_client_summary(p_client_id uuid, p_days integer, p_gym_id uuid) from public, anon;
grant execute on function athlete3.coach_client_summary(p_client_id uuid, p_days integer, p_gym_id uuid) to authenticated;

drop function athlete3.coach_create_invite();
CREATE FUNCTION athlete3.coach_create_invite(p_gym_id uuid DEFAULT NULL)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v__gym uuid := athlete3_private.use_gym(p_gym_id, 'member');
  v_uid uuid := athlete3_private.require_coach();
  v_code text;
  v_expires timestamptz := now() + interval '7 days';
begin
  perform athlete3_private.consume_rate_limit('pro_invite', 30, 3600);
  loop
    select string_agg(substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 1 + floor(random() * 32)::int, 1), '')
      into v_code from generate_series(1, 8);
    exit when not exists (select 1 from athlete3_private.pro_invites i where i.code = v_code);
  end loop;
  insert into athlete3_private.pro_invites (code, professional_id, expires_at, scope) values (v_code, v_uid, v_expires, 'training');
  return jsonb_build_object('code', v_code, 'expiresAt', v_expires);
end;
$function$;
alter function athlete3.coach_create_invite(p_gym_id uuid) owner to athlete3_gym_exec;
revoke all on function athlete3.coach_create_invite(p_gym_id uuid) from public, anon;
grant execute on function athlete3.coach_create_invite(p_gym_id uuid) to authenticated;

drop function athlete3.coach_delete_comment(p_comment_id uuid);
CREATE FUNCTION athlete3.coach_delete_comment(p_comment_id uuid, p_gym_id uuid DEFAULT NULL)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v__gym uuid := athlete3_private.use_gym(p_gym_id, 'member');
  v_uid uuid := athlete3_private.require_coach();
begin
  update athlete3.coach_comments set deleted_at = now()
  where id = p_comment_id and author_id = v_uid and deleted_at is null;
  if not found then
    raise exception using errcode = 'P0001', message = 'ATHLETE:NOT_FOUND', detail = 'comentario no encontrado';
  end if;
end;
$function$;
alter function athlete3.coach_delete_comment(p_comment_id uuid, p_gym_id uuid) owner to athlete3_gym_exec;
revoke all on function athlete3.coach_delete_comment(p_comment_id uuid, p_gym_id uuid) from public, anon;
grant execute on function athlete3.coach_delete_comment(p_comment_id uuid, p_gym_id uuid) to authenticated;

drop function athlete3.coach_delete_template(p_id uuid);
CREATE FUNCTION athlete3.coach_delete_template(p_id uuid, p_gym_id uuid DEFAULT NULL)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v__gym uuid := athlete3_private.use_gym(p_gym_id, 'member');
  v_uid uuid := athlete3_private.require_coach();
begin
  delete from athlete3_private.coach_templates where id = p_id and coach_id = v_uid;
  return found;
end;
$function$;
alter function athlete3.coach_delete_template(p_id uuid, p_gym_id uuid) owner to athlete3_gym_exec;
revoke all on function athlete3.coach_delete_template(p_id uuid, p_gym_id uuid) from public, anon;
grant execute on function athlete3.coach_delete_template(p_id uuid, p_gym_id uuid) to authenticated;

drop function athlete3.coach_list_client_plans(p_client_id uuid);
CREATE FUNCTION athlete3.coach_list_client_plans(p_client_id uuid, p_gym_id uuid DEFAULT NULL)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v__gym uuid := athlete3_private.use_gym(p_gym_id, 'member');
  v_uid uuid := athlete3_private.require_coach();
begin
  perform athlete3_private.require_scope_link(v_uid, p_client_id, 'training');
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', p.id, 'name', p.name, 'kind', p.kind, 'status', p.status, 'updatedAt', p.updated_at,
      'assignedByMe', p.assigned_by = v_uid, 'assignedByName', p.assigned_by_name,
      'days', (select count(*) from athlete3.training_days d where d.plan_id = p.id and d.deleted_at is null and d.kind = 'training')
    ) order by p.updated_at desc), '[]'::jsonb)
    from athlete3.training_plans p where p.user_id = p_client_id and p.deleted_at is null);
end;
$function$;
alter function athlete3.coach_list_client_plans(p_client_id uuid, p_gym_id uuid) owner to athlete3_gym_exec;
revoke all on function athlete3.coach_list_client_plans(p_client_id uuid, p_gym_id uuid) from public, anon;
grant execute on function athlete3.coach_list_client_plans(p_client_id uuid, p_gym_id uuid) to authenticated;

drop function athlete3.coach_list_clients();
CREATE FUNCTION athlete3.coach_list_clients(p_gym_id uuid DEFAULT NULL)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v__gym uuid := athlete3_private.use_gym(p_gym_id, 'member');
  v_uid uuid := athlete3_private.require_coach();
begin
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
      'linkId', l.id, 'clientId', l.client_id, 'name', athlete3_private.display_name_of(l.client_id),
      'email', u.email, 'since', l.created_at,
      'lastSessionDate', greatest(
        (select max(w.local_date) from athlete3.workout_sessions w where w.user_id = l.client_id and w.status = 'completed' and w.deleted_at is null),
        (select max(c.local_date) from athlete3.cardio_sessions c where c.user_id = l.client_id and c.deleted_at is null)),
      'sessionsLast7Days',
        (select count(*) from athlete3.workout_sessions w where w.user_id = l.client_id and w.status = 'completed' and w.deleted_at is null and w.local_date > current_date - 7)
        + (select count(*) from athlete3.cardio_sessions c where c.user_id = l.client_id and c.deleted_at is null and c.local_date > current_date - 7),
      'assignedPlans', (select count(*) from athlete3.training_plans p where p.user_id = l.client_id and p.assigned_by = v_uid and p.deleted_at is null)
    ) order by l.created_at desc), '[]'::jsonb)
    from athlete3_private.pro_links l join athlete3_private.auth_users u on u.id = l.client_id
    where l.professional_id = v_uid and l.scope = 'training' and l.ended_at is null);
end;
$function$;
alter function athlete3.coach_list_clients(p_gym_id uuid) owner to athlete3_gym_exec;
revoke all on function athlete3.coach_list_clients(p_gym_id uuid) from public, anon;
grant execute on function athlete3.coach_list_clients(p_gym_id uuid) to authenticated;

drop function athlete3.coach_list_comments(p_client_id uuid);
CREATE FUNCTION athlete3.coach_list_comments(p_client_id uuid, p_gym_id uuid DEFAULT NULL)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v__gym uuid := athlete3_private.use_gym(p_gym_id, 'member');
  v_uid uuid := athlete3_private.require_coach();
begin
  perform athlete3_private.require_scope_link(v_uid, p_client_id, 'training');
  return (
    select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'targetType', c.target_type, 'targetId', c.target_id,
      'body', c.body, 'createdAt', c.created_at) order by c.created_at desc), '[]'::jsonb)
    from (select * from athlete3.coach_comments c
          where c.user_id = p_client_id and c.author_id = v_uid and c.deleted_at is null
          order by c.created_at desc limit 100) c);
end;
$function$;
alter function athlete3.coach_list_comments(p_client_id uuid, p_gym_id uuid) owner to athlete3_gym_exec;
revoke all on function athlete3.coach_list_comments(p_client_id uuid, p_gym_id uuid) from public, anon;
grant execute on function athlete3.coach_list_comments(p_client_id uuid, p_gym_id uuid) to authenticated;

drop function athlete3.coach_list_templates();
CREATE FUNCTION athlete3.coach_list_templates(p_gym_id uuid DEFAULT NULL)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v__gym uuid := athlete3_private.use_gym(p_gym_id, 'member');
  v_uid uuid := athlete3_private.require_coach();
begin
  return coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name, 'notes', t.notes, 'exercises', t.exercises,
      'program', t.program, 'updatedAt', t.updated_at)
    order by t.name) from athlete3_private.coach_templates t where t.coach_id = v_uid), '[]'::jsonb);
end;
$function$;
alter function athlete3.coach_list_templates(p_gym_id uuid) owner to athlete3_gym_exec;
revoke all on function athlete3.coach_list_templates(p_gym_id uuid) from public, anon;
grant execute on function athlete3.coach_list_templates(p_gym_id uuid) to authenticated;

drop function athlete3.coach_remove_plan(p_client_id uuid, p_plan_id uuid);
CREATE FUNCTION athlete3.coach_remove_plan(p_client_id uuid, p_plan_id uuid, p_gym_id uuid DEFAULT NULL)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v__gym uuid := athlete3_private.use_gym(p_gym_id, 'member');
  v_uid uuid := athlete3_private.require_coach();
begin
  perform athlete3_private.require_scope_link(v_uid, p_client_id, 'training');
  update athlete3.training_plans set deleted_at = now()
  where id = p_plan_id and user_id = p_client_id and assigned_by = v_uid and deleted_at is null;
  if not found then
    raise exception using errcode = 'P0001', message = 'ATHLETE:NOT_FOUND', detail = 'programa no encontrado';
  end if;
end;
$function$;
alter function athlete3.coach_remove_plan(p_client_id uuid, p_plan_id uuid, p_gym_id uuid) owner to athlete3_gym_exec;
revoke all on function athlete3.coach_remove_plan(p_client_id uuid, p_plan_id uuid, p_gym_id uuid) from public, anon;
grant execute on function athlete3.coach_remove_plan(p_client_id uuid, p_plan_id uuid, p_gym_id uuid) to authenticated;

drop function athlete3.coach_save_program(p_id uuid, p_program jsonb);
CREATE FUNCTION athlete3.coach_save_program(p_id uuid, p_program jsonb, p_gym_id uuid DEFAULT NULL)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v__gym uuid := athlete3_private.use_gym(p_gym_id, 'member');
  v_uid uuid := athlete3_private.require_coach();
  v_p jsonb := athlete3_private.clean_program(p_program);
  v_id uuid := p_id;
begin
  if v_id is null then
    if (select count(*) from athlete3_private.coach_templates where coach_id = v_uid) >= 200 then
      raise exception using errcode = '22023', message = 'ATHLETE:VALIDATION_FAILED', detail = 'máximo 200 plantillas';
    end if;
    insert into athlete3_private.coach_templates (coach_id, name, notes, exercises, program)
    values (v_uid, v_p->>'name', v_p->>'notes', '[]'::jsonb, v_p) returning id into v_id;
  else
    update athlete3_private.coach_templates set name = v_p->>'name', notes = v_p->>'notes', exercises = '[]'::jsonb, program = v_p, updated_at = now()
      where id = v_id and coach_id = v_uid;
    if not found then raise exception using errcode = 'P0002', message = 'ATHLETE:NOT_FOUND'; end if;
  end if;
  return jsonb_build_object('id', v_id);
end;
$function$;
alter function athlete3.coach_save_program(p_id uuid, p_program jsonb, p_gym_id uuid) owner to athlete3_gym_exec;
revoke all on function athlete3.coach_save_program(p_id uuid, p_program jsonb, p_gym_id uuid) from public, anon;
grant execute on function athlete3.coach_save_program(p_id uuid, p_program jsonb, p_gym_id uuid) to authenticated;

drop function athlete3.coach_save_template(p_template jsonb);
CREATE FUNCTION athlete3.coach_save_template(p_template jsonb, p_gym_id uuid DEFAULT NULL)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v__gym uuid := athlete3_private.use_gym(p_gym_id, 'member');
  v_uid uuid := athlete3_private.require_coach();
  v_name text := athlete3_private.clean_routine_name(p_template->>'name');
  v_ex jsonb := athlete3_private.clean_routine_exercises(p_template->'exercises');
  v_notes text := nullif(btrim(coalesce(p_template->>'notes', '')), '');
  v_id uuid := nullif(p_template->>'id', '')::uuid;
begin
  if char_length(coalesce(v_notes, '')) > 500 then
    raise exception using errcode = '22023', message = 'ATHLETE:VALIDATION_FAILED', detail = 'notas de máximo 500 letras';
  end if;
  if v_id is null then
    if (select count(*) from athlete3_private.coach_templates where coach_id = v_uid) >= 200 then
      raise exception using errcode = '22023', message = 'ATHLETE:VALIDATION_FAILED', detail = 'máximo 200 plantillas';
    end if;
    insert into athlete3_private.coach_templates (coach_id, name, notes, exercises) values (v_uid, v_name, v_notes, v_ex) returning id into v_id;
  else
    update athlete3_private.coach_templates set name = v_name, notes = v_notes, exercises = v_ex, updated_at = now()
      where id = v_id and coach_id = v_uid;
    if not found then raise exception using errcode = 'P0002', message = 'ATHLETE:NOT_FOUND'; end if;
  end if;
  return jsonb_build_object('id', v_id);
end;
$function$;
alter function athlete3.coach_save_template(p_template jsonb, p_gym_id uuid) owner to athlete3_gym_exec;
revoke all on function athlete3.coach_save_template(p_template jsonb, p_gym_id uuid) from public, anon;
grant execute on function athlete3.coach_save_template(p_template jsonb, p_gym_id uuid) to authenticated;

drop function athlete3.gym_info();
CREATE FUNCTION athlete3.gym_info(p_gym_id uuid DEFAULT NULL)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v__gym uuid := athlete3_private.use_gym(p_gym_id, 'public');
  v_uid uuid := athlete3_private.require_user_id();
begin
  return jsonb_build_object(
    'gym', (select jsonb_build_object('id', g.id, 'slug', g.slug, 'name', g.name, 'brand', g.brand, 'graceDays', g.grace_days, 'privacyUrl', g.privacy_url)
      from athlete3.gyms g where g.id = coalesce(v__gym, athlete3_private.mundo_fit_id())),
    'branches', coalesce((select jsonb_agg(jsonb_build_object('slug', b.slug, 'name', b.name, 'instagramUrl', b.instagram_url,
        'address', b.address, 'hours', b.hours, 'photoUrl', b.photo_url, 'mapsUrl', b.maps_url) order by b.position, b.name)
      from athlete3_private.gym_branches b where b.active), '[]'::jsonb),
    'plans', coalesce((select jsonb_agg(jsonb_build_object('slug', p.slug, 'name', p.name, 'kind', p.kind, 'priceMxn', p.price_mxn,
        'allBranches', p.all_branches, 'note', p.note, 'durationMonths', p.duration_months, 'branches', to_jsonb(p.branches),
        'requiresFee', p.requires_fee, 'family', p.family, 'branchPrices', p.branch_prices, 'includesAppFull', p.includes_app_full) order by p.position, p.name)
      from athlete3_private.gym_plans p where p.active), '[]'::jsonb),
    'nutritionist', (select jsonb_build_object('name', s.nutritionist_name, 'whatsapp', s.whatsapp) from athlete3_private.gym_settings s),
    'terms', (select s.membership_terms from athlete3_private.gym_settings s),
    'me', athlete3_private.member_json(v_uid),
    'isStaff', athlete3_private.is_staff(v_uid),
    'isOwner', athlete3_private.has_role(v_uid, 'owner'),
    'roles', athlete3_private.roles_of(v_uid));
end;
$function$;
alter function athlete3.gym_info(p_gym_id uuid) owner to athlete3_gym_exec;
revoke all on function athlete3.gym_info(p_gym_id uuid) from public, anon;
grant execute on function athlete3.gym_info(p_gym_id uuid) to authenticated;

drop function athlete3.gym_live(p_now timestamp with time zone);
CREATE FUNCTION athlete3.gym_live(p_now timestamp with time zone DEFAULT NULL::timestamp with time zone, p_gym_id uuid DEFAULT NULL)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v__gym uuid := athlete3_private.use_gym(p_gym_id, 'member');
  v jsonb;
begin
  perform athlete3_private.require_user_id();
  if p_now is not null then return athlete3_private.gym_live_fresh(p_now); end if;
  v := athlete3_private.cache_get('gym_live', interval '5 minutes');
  if v is not null then return v; end if;
  return athlete3_private.cache_put('gym_live', athlete3_private.gym_live_fresh(null));
end;
$function$;
alter function athlete3.gym_live(p_now timestamp with time zone, p_gym_id uuid) owner to athlete3_gym_exec;
revoke all on function athlete3.gym_live(p_now timestamp with time zone, p_gym_id uuid) from public, anon;
grant execute on function athlete3.gym_live(p_now timestamp with time zone, p_gym_id uuid) to authenticated;

drop function athlete3.gym_routines();
CREATE FUNCTION athlete3.gym_routines(p_gym_id uuid DEFAULT NULL)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v__gym uuid := athlete3_private.use_gym(p_gym_id, 'member');
begin
  perform athlete3_private.require_user_id();
  return coalesce((select jsonb_agg(athlete3_private.routine_json(r) order by r.position, r.name)
    from athlete3_private.gym_routines r where r.active), '[]'::jsonb);
end;
$function$;
alter function athlete3.gym_routines(p_gym_id uuid) owner to athlete3_gym_exec;
revoke all on function athlete3.gym_routines(p_gym_id uuid) from public, anon;
grant execute on function athlete3.gym_routines(p_gym_id uuid) to authenticated;

drop function athlete3.my_appointments();
CREATE FUNCTION athlete3.my_appointments(p_gym_id uuid DEFAULT NULL)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v__gym uuid := athlete3_private.use_gym(p_gym_id, 'member');
  v_uid uuid := athlete3_private.require_user_id();
begin
  return coalesce((select jsonb_agg(x.j order by x.starts_at) from (
    (select a.starts_at, athlete3_private.appt_json(a, false) j from athlete3_private.appointments a where a.client_id = v_uid and a.ends_at >= now())
    union all
    (select a.starts_at, athlete3_private.appt_json(a, false) from athlete3_private.appointments a where a.client_id = v_uid and a.ends_at < now() order by a.starts_at desc limit 10)
  ) x), '[]'::jsonb);
end;
$function$;
alter function athlete3.my_appointments(p_gym_id uuid) owner to athlete3_gym_exec;
revoke all on function athlete3.my_appointments(p_gym_id uuid) from public, anon;
grant execute on function athlete3.my_appointments(p_gym_id uuid) to authenticated;

drop function athlete3.my_plan_files();
CREATE FUNCTION athlete3.my_plan_files(p_gym_id uuid DEFAULT NULL)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v__gym uuid := athlete3_private.use_gym(p_gym_id, 'member');
  v_uid uuid := athlete3_private.require_user_id();
begin
  return coalesce((select jsonb_agg(athlete3_private.plan_file_json(f) order by f.effective_from desc, f.created_at desc)
    from athlete3_private.nutrition_plan_files f where f.client_id = v_uid), '[]'::jsonb);
end;
$function$;
alter function athlete3.my_plan_files(p_gym_id uuid) owner to athlete3_gym_exec;
revoke all on function athlete3.my_plan_files(p_gym_id uuid) from public, anon;
grant execute on function athlete3.my_plan_files(p_gym_id uuid) to authenticated;

drop function athlete3.panel_stats(p_days integer, p_branch text, p_today date);
CREATE FUNCTION athlete3.panel_stats(p_days integer DEFAULT 30, p_branch text DEFAULT NULL::text, p_today date DEFAULT NULL::date, p_gym_id uuid DEFAULT NULL)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v__gym uuid := athlete3_private.use_gym(p_gym_id, 'member');
  v_uid uuid := athlete3_private.require_user_id();
  v_staff boolean := athlete3_private.is_staff(v_uid);
  v_key text;
  v jsonb;
begin
  -- El permiso se revisa siempre, también cuando hay caché.
  if not v_staff and not athlete3_private.has_role(v_uid, 'coach') then
    raise exception using errcode = '42501', message = 'ATHLETE:FORBIDDEN', detail = 'solo recepción y coaches';
  end if;
  if p_today is not null then return athlete3_private.panel_stats_fresh(p_days, p_branch, p_today); end if;
  v_key := format('panel_stats:%s:%s:%s', least(greatest(coalesce(p_days, 30), 7), 90), coalesce(left(p_branch, 40), '*'), case when v_staff then 'staff' else 'coach' end);
  v := athlete3_private.cache_get(v_key, interval '2 minutes');
  if v is not null then return v; end if;
  return athlete3_private.cache_put(v_key, athlete3_private.panel_stats_fresh(p_days, p_branch, null));
end;
$function$;
alter function athlete3.panel_stats(p_days integer, p_branch text, p_today date, p_gym_id uuid) owner to athlete3_gym_exec;
revoke all on function athlete3.panel_stats(p_days integer, p_branch text, p_today date, p_gym_id uuid) from public, anon;
grant execute on function athlete3.panel_stats(p_days integer, p_branch text, p_today date, p_gym_id uuid) to authenticated;

drop function athlete3.pro_accept_invite(p_code text);
CREATE FUNCTION athlete3.pro_accept_invite(p_code text, p_gym_id uuid DEFAULT NULL)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v__gym uuid := athlete3_private.use_gym(p_gym_id, 'member');
  v_uid uuid := athlete3_private.require_user_id();
  v_code text := upper(btrim(coalesce(p_code, '')));
  v_pro uuid;
  v_scope text;
  v_link uuid;
  v_inv_gym uuid;
begin
  perform athlete3_private.consume_rate_limit('pro_accept', 10, 3600);
  select i.professional_id, i.scope, i.gym_id into v_pro, v_scope, v_inv_gym from athlete3_private.pro_invites i
  where i.code = v_code and i.used_at is null and i.expires_at > now()
  for update;
  if v_pro is null then
    raise exception using errcode = 'P0001', message = 'ATHLETE:NOT_FOUND', detail = 'código no válido, usado o vencido';
  end if;
  if v_pro = v_uid then
    raise exception using errcode = 'P0001', message = 'ATHLETE:VALIDATION_FAILED', detail = 'no puedes ser tu propio cliente';
  end if;
  update athlete3_private.pro_links set ended_at = now() where gym_id = v_inv_gym and client_id = v_uid and scope = v_scope and ended_at is null;
  insert into athlete3_private.pro_links (gym_id, professional_id, client_id, scope) values (v_inv_gym, v_pro, v_uid, v_scope) returning id into v_link;
  update athlete3_private.pro_invites set used_by = v_uid, used_at = now() where code = v_code;
  return jsonb_build_object('linkId', v_link, 'name', athlete3_private.display_name_of(v_pro), 'scope', v_scope);
end;
$function$;
alter function athlete3.pro_accept_invite(p_code text, p_gym_id uuid) owner to athlete3_gym_exec;
revoke all on function athlete3.pro_accept_invite(p_code text, p_gym_id uuid) from public, anon;
grant execute on function athlete3.pro_accept_invite(p_code text, p_gym_id uuid) to authenticated;

drop function athlete3.pro_add_plan_file(p_client_id uuid, p_path text, p_title text, p_effective_from date, p_size integer);
CREATE FUNCTION athlete3.pro_add_plan_file(p_client_id uuid, p_path text, p_title text, p_effective_from date, p_size integer DEFAULT NULL::integer, p_gym_id uuid DEFAULT NULL)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v__gym uuid := athlete3_private.use_gym(p_gym_id, 'member');
  v_uid uuid := athlete3_private.require_nutritionist();
  v_row athlete3_private.nutrition_plan_files;
begin
  perform athlete3_private.require_client_link(v_uid, p_client_id);
  perform athlete3_private.consume_rate_limit('pro_plan_file', 30, 3600);
  if p_path is null or p_path !~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.pdf$' or split_part(p_path, '/', 1) <> p_client_id::text
     or char_length(btrim(coalesce(p_title, ''))) not between 2 and 80 or p_effective_from is null
     or p_effective_from not between current_date - 365 and current_date + 365 then
    raise exception using errcode = '22023', message = 'ATHLETE:VALIDATION_FAILED', detail = 'archivo, título (2 a 80 letras) y fecha';
  end if;
  insert into athlete3_private.nutrition_plan_files (client_id, professional_id, path, title, effective_from, size_bytes)
  values (p_client_id, v_uid, p_path, btrim(p_title), p_effective_from, p_size) returning * into v_row;
  return athlete3_private.plan_file_json(v_row);
end;
$function$;
alter function athlete3.pro_add_plan_file(p_client_id uuid, p_path text, p_title text, p_effective_from date, p_size integer, p_gym_id uuid) owner to athlete3_gym_exec;
revoke all on function athlete3.pro_add_plan_file(p_client_id uuid, p_path text, p_title text, p_effective_from date, p_size integer, p_gym_id uuid) from public, anon;
grant execute on function athlete3.pro_add_plan_file(p_client_id uuid, p_path text, p_title text, p_effective_from date, p_size integer, p_gym_id uuid) to authenticated;

drop function athlete3.pro_agenda(p_from date, p_to date);
CREATE FUNCTION athlete3.pro_agenda(p_from date, p_to date, p_gym_id uuid DEFAULT NULL)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v__gym uuid := athlete3_private.use_gym(p_gym_id, 'member');
  v_uid uuid := athlete3_private.require_pro();
begin
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 62 then
    raise exception using errcode = '22023', message = 'ATHLETE:VALIDATION_FAILED', detail = 'rango de fechas de máximo 2 meses';
  end if;
  return coalesce((select jsonb_agg(athlete3_private.appt_json(a, true) order by a.starts_at) from athlete3_private.appointments a
    where a.professional_id = v_uid and a.starts_at >= (p_from::timestamp at time zone 'America/Mexico_City')
      and a.starts_at < ((p_to + 1)::timestamp at time zone 'America/Mexico_City')), '[]'::jsonb);
end;
$function$;
alter function athlete3.pro_agenda(p_from date, p_to date, p_gym_id uuid) owner to athlete3_gym_exec;
revoke all on function athlete3.pro_agenda(p_from date, p_to date, p_gym_id uuid) from public, anon;
grant execute on function athlete3.pro_agenda(p_from date, p_to date, p_gym_id uuid) to authenticated;

drop function athlete3.pro_assign_plan(p_client_id uuid, p_plan jsonb);
CREATE FUNCTION athlete3.pro_assign_plan(p_client_id uuid, p_plan jsonb, p_gym_id uuid DEFAULT NULL)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v__gym uuid := athlete3_private.use_gym(p_gym_id, 'member');
  v_uid uuid := athlete3_private.require_nutritionist();
  v_from date;
  v_name text;
  v_notes text;
  v_kcal numeric;
  v_p numeric;
  v_c numeric;
  v_f numeric;
  v_pro_name text;
  v_plan_id uuid;
  v_target_id uuid;
begin
  perform athlete3_private.require_client_link(v_uid, p_client_id);
  perform athlete3_private.consume_rate_limit('pro_assign', 60, 3600);
  if p_plan is null or jsonb_typeof(p_plan) <> 'object'
     or coalesce(p_plan ->> 'effectiveFrom', '') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
     or jsonb_typeof(p_plan -> 'energyKcal') is distinct from 'number' then
    raise exception using errcode = 'P0001', message = 'ATHLETE:VALIDATION_FAILED', detail = 'plan incompleto';
  end if;
  v_from := (p_plan ->> 'effectiveFrom')::date;
  v_name := btrim(coalesce(p_plan ->> 'name', ''));
  v_notes := nullif(btrim(coalesce(p_plan ->> 'notes', '')), '');
  v_kcal := round((p_plan ->> 'energyKcal')::numeric, 1);
  v_p := round(nullif(p_plan ->> 'proteinG', '')::numeric, 1);
  v_c := round(nullif(p_plan ->> 'carbsG', '')::numeric, 1);
  v_f := round(nullif(p_plan ->> 'fatG', '')::numeric, 1);
  if v_kcal not between 800 and 10000 or v_p not between 0 and 2000 or v_c not between 0 and 2000 or v_f not between 0 and 2000
     or v_from < current_date - 1 then
    raise exception using errcode = 'P0001', message = 'ATHLETE:VALIDATION_FAILED', detail = 'valores fuera de rango';
  end if;
  v_pro_name := athlete3_private.display_name_of(v_uid);

  select p.id into v_plan_id from athlete3.nutrition_plans p
  where p.user_id = p_client_id and p.effective_from = v_from and p.deleted_at is null;
  if v_plan_id is null then
    v_plan_id := gen_random_uuid();
    insert into athlete3.nutrition_plans (id, user_id, effective_from, name, meals, notes, source, assigned_by, assigned_by_name)
    values (v_plan_id, p_client_id, v_from, v_name, p_plan -> 'meals', v_notes, 'assigned', v_uid, v_pro_name);
  else
    update athlete3.nutrition_plans
    set name = v_name, meals = p_plan -> 'meals', notes = v_notes, source = 'assigned', assigned_by = v_uid, assigned_by_name = v_pro_name
    where id = v_plan_id;
  end if;

  select t.id into v_target_id from athlete3.nutrition_targets t
  where t.user_id = p_client_id and t.effective_from = v_from and t.deleted_at is null;
  if v_target_id is null then
    insert into athlete3.nutrition_targets (id, user_id, effective_from, energy_kcal, protein_g, carbs_g, fat_g, source)
    values (gen_random_uuid(), p_client_id, v_from, v_kcal, v_p, v_c, v_f, 'professional');
  else
    update athlete3.nutrition_targets
    set energy_kcal = v_kcal, protein_g = v_p, carbs_g = v_c, fat_g = v_f, source = 'professional'
    where id = v_target_id;
  end if;
  return jsonb_build_object('planId', v_plan_id);
end;
$function$;
alter function athlete3.pro_assign_plan(p_client_id uuid, p_plan jsonb, p_gym_id uuid) owner to athlete3_gym_exec;
revoke all on function athlete3.pro_assign_plan(p_client_id uuid, p_plan jsonb, p_gym_id uuid) from public, anon;
grant execute on function athlete3.pro_assign_plan(p_client_id uuid, p_plan jsonb, p_gym_id uuid) to authenticated;

drop function athlete3.pro_book_for(p_client_id uuid, p_starts_at timestamp with time zone, p_minutes integer, p_branch text);
CREATE FUNCTION athlete3.pro_book_for(p_client_id uuid, p_starts_at timestamp with time zone, p_minutes integer DEFAULT 30, p_branch text DEFAULT NULL::text, p_gym_id uuid DEFAULT NULL)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v__gym uuid := athlete3_private.use_gym(p_gym_id, 'member');
  v_uid uuid := athlete3_private.require_pro();
  v_row athlete3_private.appointments;
begin
  if not exists (select 1 from athlete3_private.pro_links l where l.professional_id = v_uid and l.client_id = p_client_id and l.ended_at is null) then
    raise exception using errcode = 'P0002', message = 'ATHLETE:NOT_FOUND', detail = 'no es tu paciente';
  end if;
  if p_minutes is null or p_minutes not between 15 and 120 or p_minutes % 15 <> 0 or p_starts_at is null or p_starts_at < now() - interval '1 day' then
    raise exception using errcode = '22023', message = 'ATHLETE:VALIDATION_FAILED', detail = 'fecha y duración de 15 a 120 minutos';
  end if;
  perform pg_advisory_xact_lock(hashtext('appt:' || v_uid::text));
  if athlete3_private.appt_overlaps(v_uid, p_starts_at, p_starts_at + make_interval(mins => p_minutes)) then
    raise exception using errcode = 'P0001', message = 'ATHLETE:CONFLICT', detail = 'se empalma con otra cita';
  end if;
  insert into athlete3_private.appointments (professional_id, client_id, starts_at, ends_at, branch_slug, created_by)
  values (v_uid, p_client_id, p_starts_at, p_starts_at + make_interval(mins => p_minutes),
    coalesce(p_branch, (select r.branch_slug from athlete3_private.pro_availability r where r.professional_id = v_uid and r.branch_slug is not null limit 1)), v_uid)
  returning * into v_row;
  return athlete3_private.appt_json(v_row, true);
end;
$function$;
alter function athlete3.pro_book_for(p_client_id uuid, p_starts_at timestamp with time zone, p_minutes integer, p_branch text, p_gym_id uuid) owner to athlete3_gym_exec;
revoke all on function athlete3.pro_book_for(p_client_id uuid, p_starts_at timestamp with time zone, p_minutes integer, p_branch text, p_gym_id uuid) from public, anon;
grant execute on function athlete3.pro_book_for(p_client_id uuid, p_starts_at timestamp with time zone, p_minutes integer, p_branch text, p_gym_id uuid) to authenticated;

drop function athlete3.pro_client_health(p_client_id uuid);
CREATE FUNCTION athlete3.pro_client_health(p_client_id uuid, p_gym_id uuid DEFAULT NULL)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v__gym uuid := athlete3_private.use_gym(p_gym_id, 'member');
  v_uid uuid := athlete3_private.require_user_id();
  h athlete3_private.health_profiles;
begin
  if not exists (select 1 from athlete3_private.pro_links l where l.professional_id = v_uid and l.client_id = p_client_id and l.ended_at is null) then
    raise exception using errcode = 'P0001', message = 'ATHLETE:NOT_FOUND', detail = 'no es tu atleta ni tu paciente';
  end if;
  if not athlete3_private.has_health_consent(p_client_id) then return null; end if;
  select * into h from athlete3_private.health_profiles where user_id = p_client_id;
  return athlete3_private.health_json(h);
end;
$function$;
alter function athlete3.pro_client_health(p_client_id uuid, p_gym_id uuid) owner to athlete3_gym_exec;
revoke all on function athlete3.pro_client_health(p_client_id uuid, p_gym_id uuid) from public, anon;
grant execute on function athlete3.pro_client_health(p_client_id uuid, p_gym_id uuid) to authenticated;

drop function athlete3.pro_create_invite();
CREATE FUNCTION athlete3.pro_create_invite(p_gym_id uuid DEFAULT NULL)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v__gym uuid := athlete3_private.use_gym(p_gym_id, 'member');
  v_uid uuid := athlete3_private.require_nutritionist();
  v_code text;
  v_expires timestamptz := now() + interval '7 days';
begin
  perform athlete3_private.consume_rate_limit('pro_invite', 30, 3600);
  loop
    select string_agg(substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 1 + floor(random() * 32)::int, 1), '')
      into v_code from generate_series(1, 8);
    exit when not exists (select 1 from athlete3_private.pro_invites i where i.code = v_code);
  end loop;
  insert into athlete3_private.pro_invites (code, professional_id, expires_at) values (v_code, v_uid, v_expires);
  return jsonb_build_object('code', v_code, 'expiresAt', v_expires);
end;
$function$;
alter function athlete3.pro_create_invite(p_gym_id uuid) owner to athlete3_gym_exec;
revoke all on function athlete3.pro_create_invite(p_gym_id uuid) from public, anon;
grant execute on function athlete3.pro_create_invite(p_gym_id uuid) to authenticated;

drop function athlete3.pro_delete_plan_file(p_id uuid);
CREATE FUNCTION athlete3.pro_delete_plan_file(p_id uuid, p_gym_id uuid DEFAULT NULL)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v__gym uuid := athlete3_private.use_gym(p_gym_id, 'member');
  v_uid uuid := athlete3_private.require_nutritionist();
  v_path text;
begin
  delete from athlete3_private.nutrition_plan_files f
  where f.id = p_id and f.professional_id = v_uid and athlete3_private.is_nutri_of(v_uid, f.client_id)
  returning f.path into v_path;
  if v_path is null then raise exception using errcode = 'P0002', message = 'ATHLETE:NOT_FOUND'; end if;
  return v_path;
end;
$function$;
alter function athlete3.pro_delete_plan_file(p_id uuid, p_gym_id uuid) owner to athlete3_gym_exec;
revoke all on function athlete3.pro_delete_plan_file(p_id uuid, p_gym_id uuid) from public, anon;
grant execute on function athlete3.pro_delete_plan_file(p_id uuid, p_gym_id uuid) to authenticated;

drop function athlete3.pro_end_link(p_link_id uuid);
CREATE FUNCTION athlete3.pro_end_link(p_link_id uuid, p_gym_id uuid DEFAULT NULL)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v__gym uuid := athlete3_private.use_gym(p_gym_id, 'member');
  v_uid uuid := athlete3_private.require_user_id();
begin
  update athlete3_private.pro_links set ended_at = now()
  where id = p_link_id and ended_at is null and (client_id = v_uid or professional_id = v_uid);
  if not found then
    raise exception using errcode = 'P0001', message = 'ATHLETE:NOT_FOUND', detail = 'vínculo no encontrado';
  end if;
end;
$function$;
alter function athlete3.pro_end_link(p_link_id uuid, p_gym_id uuid) owner to athlete3_gym_exec;
revoke all on function athlete3.pro_end_link(p_link_id uuid, p_gym_id uuid) from public, anon;
grant execute on function athlete3.pro_end_link(p_link_id uuid, p_gym_id uuid) to authenticated;

drop function athlete3.pro_get_availability();
CREATE FUNCTION athlete3.pro_get_availability(p_gym_id uuid DEFAULT NULL)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v__gym uuid := athlete3_private.use_gym(p_gym_id, 'member');
  v_uid uuid := athlete3_private.require_pro();
begin
  return coalesce((select jsonb_agg(jsonb_build_object('weekday', r.weekday, 'start', to_char(r.start_time, 'HH24:MI'), 'end', to_char(r.end_time, 'HH24:MI'), 'branch', r.branch_slug)
    order by r.weekday, r.start_time) from athlete3_private.pro_availability r where r.professional_id = v_uid), '[]'::jsonb);
end;
$function$;
alter function athlete3.pro_get_availability(p_gym_id uuid) owner to athlete3_gym_exec;
revoke all on function athlete3.pro_get_availability(p_gym_id uuid) from public, anon;
grant execute on function athlete3.pro_get_availability(p_gym_id uuid) to authenticated;

drop function athlete3.pro_get_client_plan(p_client_id uuid);
CREATE FUNCTION athlete3.pro_get_client_plan(p_client_id uuid, p_gym_id uuid DEFAULT NULL)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v__gym uuid := athlete3_private.use_gym(p_gym_id, 'member');
  v_uid uuid := athlete3_private.require_nutritionist();
  v_plan athlete3.nutrition_plans;
begin
  perform athlete3_private.require_client_link(v_uid, p_client_id);
  select * into v_plan from athlete3.nutrition_plans p
  where p.user_id = p_client_id and p.deleted_at is null order by p.effective_from desc limit 1;
  return athlete3_private.plan_json(v_plan);
end;
$function$;
alter function athlete3.pro_get_client_plan(p_client_id uuid, p_gym_id uuid) owner to athlete3_gym_exec;
revoke all on function athlete3.pro_get_client_plan(p_client_id uuid, p_gym_id uuid) from public, anon;
grant execute on function athlete3.pro_get_client_plan(p_client_id uuid, p_gym_id uuid) to authenticated;

drop function athlete3.pro_health_flags();
CREATE FUNCTION athlete3.pro_health_flags(p_gym_id uuid DEFAULT NULL)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v__gym uuid := athlete3_private.use_gym(p_gym_id, 'member');
  v__uid uuid := athlete3_private.require_user_id();
begin
  return (select coalesce(jsonb_object_agg(h.user_id, jsonb_build_object(
    'parq', exists (select 1 from jsonb_each(h.answers->'parq') e where e.value = 'true'::jsonb),
    'clearance', h.answers->>'medicalClearance',
    'pains', jsonb_array_length(coalesce(h.answers->'pains', '[]'::jsonb)),
    'severe', exists (select 1 from jsonb_array_elements(coalesce(h.answers->'pains', '[]'::jsonb)) p where (p->>'level')::int = 3),
    'conditions', jsonb_array_length(coalesce(h.answers->'conditions', '[]'::jsonb)),
    'updatedAt', h.updated_at)), '{}'::jsonb)
  from athlete3_private.health_profiles h
  where h.user_id in (select l.client_id from athlete3_private.pro_links l where l.professional_id = athlete3_private.uid() and l.ended_at is null)
    and athlete3_private.has_health_consent(h.user_id));
end;
$function$;
alter function athlete3.pro_health_flags(p_gym_id uuid) owner to athlete3_gym_exec;
revoke all on function athlete3.pro_health_flags(p_gym_id uuid) from public, anon;
grant execute on function athlete3.pro_health_flags(p_gym_id uuid) to authenticated;

drop function athlete3.pro_list_clients();
CREATE FUNCTION athlete3.pro_list_clients(p_gym_id uuid DEFAULT NULL)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v__gym uuid := athlete3_private.use_gym(p_gym_id, 'member');
  v_uid uuid := athlete3_private.require_nutritionist();
begin
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
      'linkId', l.id, 'clientId', l.client_id, 'name', athlete3_private.display_name_of(l.client_id),
      'email', u.email, 'since', l.created_at,
      'plan', (select jsonb_build_object('name', p.name, 'effectiveFrom', p.effective_from, 'source', p.source)
               from athlete3.nutrition_plans p
               where p.user_id = l.client_id and p.deleted_at is null
               order by p.effective_from desc limit 1)
    ) order by l.created_at desc), '[]'::jsonb)
    from athlete3_private.pro_links l join athlete3_private.auth_users u on u.id = l.client_id
    where l.professional_id = v_uid and l.scope = 'nutrition' and l.ended_at is null);
end;
$function$;
alter function athlete3.pro_list_clients(p_gym_id uuid) owner to athlete3_gym_exec;
revoke all on function athlete3.pro_list_clients(p_gym_id uuid) from public, anon;
grant execute on function athlete3.pro_list_clients(p_gym_id uuid) to authenticated;

drop function athlete3.pro_plan_files(p_client_id uuid);
CREATE FUNCTION athlete3.pro_plan_files(p_client_id uuid, p_gym_id uuid DEFAULT NULL)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v__gym uuid := athlete3_private.use_gym(p_gym_id, 'member');
  v_uid uuid := athlete3_private.require_nutritionist();
begin
  perform athlete3_private.require_client_link(v_uid, p_client_id);
  return coalesce((select jsonb_agg(athlete3_private.plan_file_json(f) order by f.effective_from desc, f.created_at desc)
    from athlete3_private.nutrition_plan_files f where f.client_id = p_client_id), '[]'::jsonb);
end;
$function$;
alter function athlete3.pro_plan_files(p_client_id uuid, p_gym_id uuid) owner to athlete3_gym_exec;
revoke all on function athlete3.pro_plan_files(p_client_id uuid, p_gym_id uuid) from public, anon;
grant execute on function athlete3.pro_plan_files(p_client_id uuid, p_gym_id uuid) to authenticated;

drop function athlete3.pro_set_availability(p_rules jsonb);
CREATE FUNCTION athlete3.pro_set_availability(p_rules jsonb, p_gym_id uuid DEFAULT NULL)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v__gym uuid := athlete3_private.use_gym(p_gym_id, 'member');
  v_uid uuid := athlete3_private.require_pro();
  r jsonb;
begin
  if p_rules is null or jsonb_typeof(p_rules) <> 'array' or jsonb_array_length(p_rules) > 21 then
    raise exception using errcode = '22023', message = 'ATHLETE:VALIDATION_FAILED', detail = 'máximo 21 horarios';
  end if;
  delete from athlete3_private.pro_availability where professional_id = v_uid;
  for r in select * from jsonb_array_elements(p_rules) loop
    if coalesce(r->>'weekday', '') !~ '^[1-7]$' or coalesce(r->>'start', '') !~ '^([01][0-9]|2[0-3]):(00|30)$' or coalesce(r->>'end', '') !~ '^([01][0-9]|2[0-3]):(00|30)$'
       or (r->>'end')::time <= (r->>'start')::time
       or (r->>'branch' is not null and not exists (select 1 from athlete3_private.gym_branches b where b.slug = r->>'branch')) then
      raise exception using errcode = '22023', message = 'ATHLETE:VALIDATION_FAILED', detail = 'horario no válido (en punto o y media, el fin después del inicio)';
    end if;
    insert into athlete3_private.pro_availability (professional_id, weekday, start_time, end_time, branch_slug)
    values (v_uid, (r->>'weekday')::int, (r->>'start')::time, (r->>'end')::time, r->>'branch');
  end loop;
  return athlete3.pro_get_availability();
end;
$function$;
alter function athlete3.pro_set_availability(p_rules jsonb, p_gym_id uuid) owner to athlete3_gym_exec;
revoke all on function athlete3.pro_set_availability(p_rules jsonb, p_gym_id uuid) from public, anon;
grant execute on function athlete3.pro_set_availability(p_rules jsonb, p_gym_id uuid) to authenticated;

drop function athlete3.pro_status();
CREATE FUNCTION athlete3.pro_status(p_gym_id uuid DEFAULT NULL)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v__gym uuid := athlete3_private.use_gym(p_gym_id, 'member');
  v_uid uuid := athlete3_private.require_user_id();
  v_out jsonb := jsonb_build_object(
    'isNutritionist', athlete3_private.has_role(v_uid, 'nutritionist'),
    'isCoach', athlete3_private.has_role(v_uid, 'coach'),
    'isOwner', athlete3_private.has_role(v_uid, 'owner'),
    'isStaff', athlete3_private.is_staff(v_uid),
    'professional', null, 'coach', null);
  r record;
begin
  for r in select l.id, l.professional_id, l.created_at, l.scope from athlete3_private.pro_links l
           where l.client_id = v_uid and l.ended_at is null loop
    v_out := v_out || jsonb_build_object(case r.scope when 'nutrition' then 'professional' else 'coach' end,
      jsonb_build_object('linkId', r.id, 'name', athlete3_private.display_name_of(r.professional_id), 'since', r.created_at));
  end loop;
  return v_out;
end;
$function$;
alter function athlete3.pro_status(p_gym_id uuid) owner to athlete3_gym_exec;
revoke all on function athlete3.pro_status(p_gym_id uuid) from public, anon;
grant execute on function athlete3.pro_status(p_gym_id uuid) to authenticated;

drop function athlete3.pro_update_appointment(p_id uuid, p_status text, p_minutes integer, p_pro_note text);
CREATE FUNCTION athlete3.pro_update_appointment(p_id uuid, p_status text DEFAULT NULL::text, p_minutes integer DEFAULT NULL::integer, p_pro_note text DEFAULT NULL::text, p_gym_id uuid DEFAULT NULL)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v__gym uuid := athlete3_private.use_gym(p_gym_id, 'member');
  v_uid uuid := athlete3_private.require_pro();
  a athlete3_private.appointments;
begin
  perform pg_advisory_xact_lock(hashtext('appt:' || v_uid::text));
  select * into a from athlete3_private.appointments where id = p_id and professional_id = v_uid for update;
  if a.id is null then raise exception using errcode = 'P0002', message = 'ATHLETE:NOT_FOUND'; end if;
  if p_status is not null and p_status not in ('booked', 'done', 'no_show', 'cancelled') then
    raise exception using errcode = '22023', message = 'ATHLETE:VALIDATION_FAILED', detail = 'estado no válido';
  end if;
  if p_minutes is not null and (p_minutes not between 15 and 120 or p_minutes % 15 <> 0) then
    raise exception using errcode = '22023', message = 'ATHLETE:VALIDATION_FAILED', detail = 'duración de 15 a 120 minutos';
  end if;
  if char_length(coalesce(p_pro_note, '')) > 1000 then raise exception using errcode = '22023', message = 'ATHLETE:VALIDATION_FAILED', detail = 'nota de máximo 1000 letras'; end if;
  if p_minutes is not null and coalesce(p_status, a.status) <> 'cancelled'
     and athlete3_private.appt_overlaps(v_uid, a.starts_at, a.starts_at + make_interval(mins => p_minutes), a.id) then
    raise exception using errcode = 'P0001', message = 'ATHLETE:CONFLICT', detail = 'se empalma con otra cita';
  end if;
  update athlete3_private.appointments set
    status = coalesce(p_status, status),
    ends_at = case when p_minutes is null then ends_at else starts_at + make_interval(mins => p_minutes) end,
    pro_note = case when p_pro_note is null then pro_note else nullif(btrim(p_pro_note), '') end,
    cancelled_at = case when p_status = 'cancelled' and status <> 'cancelled' then now() when p_status is not null and p_status <> 'cancelled' then null else cancelled_at end,
    cancelled_by = case when p_status = 'cancelled' and status <> 'cancelled' then v_uid when p_status is not null and p_status <> 'cancelled' then null else cancelled_by end
  where id = p_id returning * into a;
  return athlete3_private.appt_json(a, true);
end;
$function$;
alter function athlete3.pro_update_appointment(p_id uuid, p_status text, p_minutes integer, p_pro_note text, p_gym_id uuid) owner to athlete3_gym_exec;
revoke all on function athlete3.pro_update_appointment(p_id uuid, p_status text, p_minutes integer, p_pro_note text, p_gym_id uuid) from public, anon;
grant execute on function athlete3.pro_update_appointment(p_id uuid, p_status text, p_minutes integer, p_pro_note text, p_gym_id uuid) to authenticated;

drop function athlete3.staff_delete_routine(p_id uuid);
CREATE FUNCTION athlete3.staff_delete_routine(p_id uuid, p_gym_id uuid DEFAULT NULL)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v__gym uuid := athlete3_private.use_gym(p_gym_id, 'member');
begin
  perform athlete3_private.require_staff();
  delete from athlete3_private.gym_routines where id = p_id;
  return found;
end;
$function$;
alter function athlete3.staff_delete_routine(p_id uuid, p_gym_id uuid) owner to athlete3_gym_exec;
revoke all on function athlete3.staff_delete_routine(p_id uuid, p_gym_id uuid) from public, anon;
grant execute on function athlete3.staff_delete_routine(p_id uuid, p_gym_id uuid) to authenticated;

drop function athlete3.staff_find_member(p_email text);
CREATE FUNCTION athlete3.staff_find_member(p_email text, p_gym_id uuid DEFAULT NULL)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v__gym uuid := athlete3_private.use_gym(p_gym_id, 'member');
  v_staff uuid := athlete3_private.require_staff();
  v_id uuid;
begin
  if p_email is null or char_length(btrim(p_email)) not between 5 and 254 then
    raise exception using errcode = '22023', message = 'ATHLETE:VALIDATION_FAILED', detail = 'correo no válido';
  end if;
  select u.id into v_id from athlete3_private.auth_users u where lower(u.email) = lower(btrim(p_email));
  if v_id is null then
    raise exception using errcode = 'P0002', message = 'ATHLETE:NOT_FOUND';
  end if;
  return jsonb_build_object('userId', v_id, 'name', athlete3_private.display_name_of(v_id), 'email', lower(btrim(p_email)),
    'membership', athlete3_private.member_json(v_id), 'roles', athlete3_private.roles_of(v_id));
end;
$function$;
alter function athlete3.staff_find_member(p_email text, p_gym_id uuid) owner to athlete3_gym_exec;
revoke all on function athlete3.staff_find_member(p_email text, p_gym_id uuid) from public, anon;
grant execute on function athlete3.staff_find_member(p_email text, p_gym_id uuid) to authenticated;

drop function athlete3.staff_list_members(p_filter text, p_branch text);
CREATE FUNCTION athlete3.staff_list_members(p_filter text DEFAULT 'all'::text, p_branch text DEFAULT NULL::text, p_gym_id uuid DEFAULT NULL)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v__gym uuid := athlete3_private.use_gym(p_gym_id, 'member');
  v_staff uuid := athlete3_private.require_staff();
  v_today date := (now() at time zone 'America/Mexico_City')::date;
begin
  if p_filter not in ('all', 'active', 'expiring', 'expired') then
    raise exception using errcode = '22023', message = 'ATHLETE:VALIDATION_FAILED', detail = 'filtro no válido';
  end if;
  return coalesce((select jsonb_agg(x order by x->>'validUntil' nulls last) from (
    select jsonb_build_object('userId', m.user_id, 'name', athlete3_private.display_name_of(m.user_id), 'email', u.email,
      'branchSlug', m.branch_slug, 'planSlug', m.plan_slug, 'validUntil', m.valid_until, 'appFull', m.app_full,
      'active', m.valid_until >= v_today, 'updatedAt', m.updated_at, 'roles', athlete3_private.roles_of(m.user_id)) as x
    from athlete3_private.gym_members m join athlete3_private.auth_users u on u.id = m.user_id
    where (p_branch is null or m.branch_slug = p_branch)
      and case p_filter
        when 'active' then m.valid_until >= v_today
        when 'expiring' then m.valid_until between v_today and v_today + 7
        when 'expired' then m.valid_until < v_today
        else true end
    order by m.valid_until nulls last
    limit 500) t), '[]'::jsonb);
end;
$function$;
alter function athlete3.staff_list_members(p_filter text, p_branch text, p_gym_id uuid) owner to athlete3_gym_exec;
revoke all on function athlete3.staff_list_members(p_filter text, p_branch text, p_gym_id uuid) from public, anon;
grant execute on function athlete3.staff_list_members(p_filter text, p_branch text, p_gym_id uuid) to authenticated;

drop function athlete3.staff_list_routines();
CREATE FUNCTION athlete3.staff_list_routines(p_gym_id uuid DEFAULT NULL)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v__gym uuid := athlete3_private.use_gym(p_gym_id, 'member');
begin
  perform athlete3_private.require_staff();
  return coalesce((select jsonb_agg(athlete3_private.routine_json(r) order by r.position, r.name)
    from athlete3_private.gym_routines r), '[]'::jsonb);
end;
$function$;
alter function athlete3.staff_list_routines(p_gym_id uuid) owner to athlete3_gym_exec;
revoke all on function athlete3.staff_list_routines(p_gym_id uuid) from public, anon;
grant execute on function athlete3.staff_list_routines(p_gym_id uuid) to authenticated;

drop function athlete3.staff_list_team();
CREATE FUNCTION athlete3.staff_list_team(p_gym_id uuid DEFAULT NULL)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v__gym uuid := athlete3_private.use_gym(p_gym_id, 'member');
  v_staff uuid := athlete3_private.require_staff();
begin
  return coalesce((select jsonb_agg(x order by x->>'owner' desc, x->>'email') from (
    select jsonb_build_object('userId', u.id, 'name', athlete3_private.display_name_of(u.id), 'email', u.email,
      'roles', athlete3_private.roles_of(u.id), 'owner', athlete3_private.has_role(u.id, 'owner')) as x
    from athlete3_private.auth_users u
    where exists (select 1 from athlete3_private.gym_staff r where r.user_id = u.id)
    limit 200) t), '[]'::jsonb);
end;
$function$;
alter function athlete3.staff_list_team(p_gym_id uuid) owner to athlete3_gym_exec;
revoke all on function athlete3.staff_list_team(p_gym_id uuid) from public, anon;
grant execute on function athlete3.staff_list_team(p_gym_id uuid) to authenticated;

drop function athlete3.staff_order_routines(p_ids uuid[]);
CREATE FUNCTION athlete3.staff_order_routines(p_ids uuid[], p_gym_id uuid DEFAULT NULL)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v__gym uuid := athlete3_private.use_gym(p_gym_id, 'member');
begin
  perform athlete3_private.require_staff();
  update athlete3_private.gym_routines r set position = o.ord
    from unnest(p_ids) with ordinality as o(id, ord) where r.id = o.id;
  return true;
end;
$function$;
alter function athlete3.staff_order_routines(p_ids uuid[], p_gym_id uuid) owner to athlete3_gym_exec;
revoke all on function athlete3.staff_order_routines(p_ids uuid[], p_gym_id uuid) from public, anon;
grant execute on function athlete3.staff_order_routines(p_ids uuid[], p_gym_id uuid) to authenticated;

drop function athlete3.staff_save_routine(p_routine jsonb);
CREATE FUNCTION athlete3.staff_save_routine(p_routine jsonb, p_gym_id uuid DEFAULT NULL)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v__gym uuid := athlete3_private.use_gym(p_gym_id, 'member');
  v_staff uuid := athlete3_private.require_staff();
  v_id uuid;
  v_ex jsonb := '[]'::jsonb;
  v_tags jsonb := '[]'::jsonb;
  e jsonb;
  t jsonb;
  v_row athlete3_private.gym_routines;
  bad text := null;
begin
  if p_routine is null or jsonb_typeof(p_routine) <> 'object' then bad := 'rutina vacía'; end if;
  if bad is null and (jsonb_typeof(p_routine->'exercises') <> 'array' or jsonb_array_length(p_routine->'exercises') not between 1 and 15) then
    bad := 'de 1 a 15 ejercicios';
  end if;
  if bad is null then
    for e in select * from jsonb_array_elements(p_routine->'exercises') loop
      if not exists (select 1 from athlete3.exercises x where x.slug = e->>'slug' and x.user_id is null and x.deleted_at is null) then
        bad := 'ejercicio no encontrado: ' || coalesce(e->>'slug', '?'); exit;
      end if;
      if (e->>'sets') !~ '^\d+$' or (e->>'sets')::int not between 1 and 10
         or (e->>'reps') !~ '^\d+$' or (e->>'reps')::int not between 1 and 50
         or (e->>'restSeconds') !~ '^\d+$' or (e->>'restSeconds')::int not between 15 and 600 then
        bad := 'series 1–10, repeticiones 1–50 y descanso 15–600 s'; exit;
      end if;
      v_ex := v_ex || jsonb_build_array(jsonb_build_object('slug', e->>'slug', 'sets', (e->>'sets')::int, 'reps', (e->>'reps')::int, 'restSeconds', (e->>'restSeconds')::int));
    end loop;
  end if;
  if bad is null and p_routine ? 'tags' then
    if jsonb_typeof(p_routine->'tags') <> 'array' or jsonb_array_length(p_routine->'tags') > 4 then bad := 'máximo 4 etiquetas';
    else
      for t in select * from jsonb_array_elements(p_routine->'tags') loop
        if char_length(btrim(coalesce(t->>'label', ''))) not between 1 and 20 or coalesce(t->>'tone', '') not in ('red', 'green', 'amber') then
          bad := 'etiqueta no válida'; exit;
        end if;
        v_tags := v_tags || jsonb_build_array(jsonb_build_object('label', btrim(t->>'label'), 'tone', t->>'tone'));
      end loop;
    end if;
  end if;
  if bad is null and char_length(btrim(coalesce(p_routine->>'name', ''))) not between 2 and 40 then bad := 'nombre de 2 a 40 letras'; end if;
  if bad is null and coalesce(p_routine->>'zone', 'libre') not in ('pierna', 'pecho', 'espalda', 'hombro', 'brazo', 'abdomen', 'cardio', 'libre') then bad := 'ícono no válido'; end if;
  if bad is null and (coalesce(p_routine->>'minutes', '45') !~ '^\d+$' or coalesce(p_routine->>'minutes', '45')::int not between 10 and 180) then bad := 'duración de 10 a 180 min'; end if;
  if bad is null and char_length(coalesce(p_routine->>'focus', '')) > 60 then bad := 'enfoque de máximo 60 letras'; end if;
  if bad is not null then
    raise exception using errcode = '22023', message = 'ATHLETE:VALIDATION_FAILED', detail = bad;
  end if;

  v_id := nullif(p_routine->>'id', '')::uuid;
  if v_id is null then
    insert into athlete3_private.gym_routines (name, focus, minutes, zone, tags, exercises, position, active, updated_by)
    values (btrim(p_routine->>'name'), nullif(btrim(p_routine->>'focus'), ''), coalesce((p_routine->>'minutes')::int, 45),
      coalesce(p_routine->>'zone', 'libre'), v_tags, v_ex,
      coalesce((p_routine->>'position')::int, (select coalesce(max(position), 0) + 1 from athlete3_private.gym_routines)),
      coalesce((p_routine->>'active')::boolean, true), v_staff)
    returning * into v_row;
  else
    update athlete3_private.gym_routines set name = btrim(p_routine->>'name'), focus = nullif(btrim(p_routine->>'focus'), ''),
      minutes = coalesce((p_routine->>'minutes')::int, minutes), zone = coalesce(p_routine->>'zone', zone), tags = v_tags, exercises = v_ex,
      position = coalesce((p_routine->>'position')::int, position), active = coalesce((p_routine->>'active')::boolean, active),
      updated_at = now(), updated_by = v_staff
    where id = v_id returning * into v_row;
    if v_row.id is null then raise exception using errcode = 'P0002', message = 'ATHLETE:NOT_FOUND'; end if;
  end if;
  return athlete3_private.routine_json(v_row);
end;
$function$;
alter function athlete3.staff_save_routine(p_routine jsonb, p_gym_id uuid) owner to athlete3_gym_exec;
revoke all on function athlete3.staff_save_routine(p_routine jsonb, p_gym_id uuid) from public, anon;
grant execute on function athlete3.staff_save_routine(p_routine jsonb, p_gym_id uuid) to authenticated;

drop function athlete3.staff_search_people(p_query text);
CREATE FUNCTION athlete3.staff_search_people(p_query text, p_gym_id uuid DEFAULT NULL)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v__gym uuid := athlete3_private.use_gym(p_gym_id, 'member');
  v_staff uuid := athlete3_private.require_staff();
  v_q text := lower(btrim(coalesce(p_query, '')));
begin
  if char_length(v_q) < 2 or char_length(v_q) > 80 then return '[]'::jsonb; end if;
  v_q := replace(replace(replace(v_q, '\', '\\'), '%', '\%'), '_', '\_');
  return coalesce((
    select jsonb_agg(jsonb_build_object('userId', x.id, 'name', x.name, 'email', x.email) order by x.name)
    from (
      select u.id, athlete3_private.display_name_of(u.id) as name, lower(u.email) as email
      from athlete3_private.auth_users u left join athlete3.profiles p on p.id = u.id
      where u.email is not null
        and (case when v__gym is null or v__gym = athlete3_private.mundo_fit_id()
          then coalesce(u.raw_user_meta_data->>'app', '') <> 'athlete'
          else exists (select 1 from athlete3_private.gym_members m where m.user_id = u.id)
            or exists (select 1 from athlete3_private.gym_join_requests j where j.user_id = u.id and j.status = 'pending')
            or lower(u.email) = lower(btrim(coalesce(p_query, ''))) end)
        and (lower(u.email) like '%' || v_q || '%' or lower(coalesce(p.display_name, '')) like '%' || v_q || '%')
      order by athlete3_private.display_name_of(u.id)
      limit 8
    ) x), '[]'::jsonb);
end;
$function$;
alter function athlete3.staff_search_people(p_query text, p_gym_id uuid) owner to athlete3_gym_exec;
revoke all on function athlete3.staff_search_people(p_query text, p_gym_id uuid) from public, anon;
grant execute on function athlete3.staff_search_people(p_query text, p_gym_id uuid) to authenticated;

drop function athlete3.staff_set_challenge(p_month date, p_goal integer, p_title text, p_detail text);
CREATE FUNCTION athlete3.staff_set_challenge(p_month date, p_goal integer, p_title text DEFAULT NULL::text, p_detail text DEFAULT NULL::text, p_gym_id uuid DEFAULT NULL)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v__gym uuid := athlete3_private.use_gym(p_gym_id, 'member');
  v_staff uuid := athlete3_private.require_staff();
  v_month date := date_trunc('month', p_month)::date;
begin
  if p_month is null then
    raise exception using errcode = '22023', message = 'ATHLETE:VALIDATION_FAILED', detail = 'falta el mes';
  end if;
  if p_goal is null then
    delete from athlete3_private.gym_challenges where month = v_month;
    return jsonb_build_object('month', v_month, 'goal', 12, 'custom', false);
  end if;
  if p_goal not between 1 and 31 or (p_title is not null and char_length(btrim(p_title)) not between 3 and 80) or char_length(coalesce(p_detail, '')) > 300 then
    raise exception using errcode = '22023', message = 'ATHLETE:VALIDATION_FAILED', detail = 'meta de 1 a 31 días; título de 3 a 80 letras';
  end if;
  insert into athlete3_private.gym_challenges (month, title, goal_days, detail, updated_by)
    values (v_month, nullif(btrim(p_title), ''), p_goal, nullif(btrim(p_detail), ''), v_staff)
    on conflict (gym_id, month) do update set title = excluded.title, goal_days = excluded.goal_days, detail = excluded.detail,
      updated_at = now(), updated_by = excluded.updated_by;
  return jsonb_build_object('month', v_month, 'goal', p_goal, 'custom', true);
end;
$function$;
alter function athlete3.staff_set_challenge(p_month date, p_goal integer, p_title text, p_detail text, p_gym_id uuid) owner to athlete3_gym_exec;
revoke all on function athlete3.staff_set_challenge(p_month date, p_goal integer, p_title text, p_detail text, p_gym_id uuid) from public, anon;
grant execute on function athlete3.staff_set_challenge(p_month date, p_goal integer, p_title text, p_detail text, p_gym_id uuid) to authenticated;

drop function athlete3.staff_set_member(p_user_id uuid, p_branch_slug text, p_plan_slug text, p_valid_until date, p_app_full boolean);
CREATE FUNCTION athlete3.staff_set_member(p_user_id uuid, p_branch_slug text, p_plan_slug text, p_valid_until date, p_app_full boolean, p_gym_id uuid DEFAULT NULL)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v__gym uuid := athlete3_private.use_gym(p_gym_id, 'member');
  v_staff uuid := athlete3_private.require_staff();
  v_branches text[];
  v_includes boolean;
begin
  if not exists (select 1 from athlete3_private.auth_users u where u.id = p_user_id) then
    raise exception using errcode = 'P0002', message = 'ATHLETE:NOT_FOUND';
  end if;
  select p.branches, p.includes_app_full into v_branches, v_includes from athlete3_private.gym_plans p where p.slug = p_plan_slug;
  if not exists (select 1 from athlete3_private.gym_branches b where b.slug = p_branch_slug and b.active)
     or not exists (select 1 from athlete3_private.gym_plans p where p.slug = p_plan_slug and p.active and p.kind = 'membership')
     or (v_branches is not null and not (p_branch_slug = any(v_branches)))
     or p_valid_until is null or p_valid_until > current_date + 800 then
    raise exception using errcode = '22023', message = 'ATHLETE:VALIDATION_FAILED', detail = 'sede, membresía o vigencia no válidas';
  end if;
  insert into athlete3_private.gym_members (user_id, branch_slug, plan_slug, valid_until, app_full, updated_by)
  values (p_user_id, p_branch_slug, p_plan_slug, p_valid_until, coalesce(p_app_full, false) or coalesce(v_includes, false), v_staff)
  on conflict (gym_id, user_id) do update set branch_slug = excluded.branch_slug, plan_slug = excluded.plan_slug,
    valid_until = excluded.valid_until, app_full = excluded.app_full, updated_at = now(), updated_by = excluded.updated_by;
  return athlete3_private.member_json(p_user_id);
end;
$function$;
alter function athlete3.staff_set_member(p_user_id uuid, p_branch_slug text, p_plan_slug text, p_valid_until date, p_app_full boolean, p_gym_id uuid) owner to athlete3_gym_exec;
revoke all on function athlete3.staff_set_member(p_user_id uuid, p_branch_slug text, p_plan_slug text, p_valid_until date, p_app_full boolean, p_gym_id uuid) from public, anon;
grant execute on function athlete3.staff_set_member(p_user_id uuid, p_branch_slug text, p_plan_slug text, p_valid_until date, p_app_full boolean, p_gym_id uuid) to authenticated;

drop function athlete3.staff_set_roles(p_user_id uuid, p_roles text[]);
CREATE FUNCTION athlete3.staff_set_roles(p_user_id uuid, p_roles text[], p_gym_id uuid DEFAULT NULL)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v__gym uuid := athlete3_private.use_gym(p_gym_id, 'member');
  v_staff uuid := athlete3_private.require_staff();
  v_boss boolean := athlete3_private.has_role(v_staff, 'owner') or athlete3_private.has_role(v_staff, 'admin');
  v_roles text[] := coalesce(p_roles, '{}');
begin
  if not exists (select 1 from athlete3_private.auth_users u where u.id = p_user_id) then
    raise exception using errcode = 'P0002', message = 'ATHLETE:NOT_FOUND';
  end if;
  if athlete3_private.has_role(p_user_id, 'owner') or athlete3_private.has_role(p_user_id, 'admin') then
    raise exception using errcode = '42501', message = 'ATHLETE:FORBIDDEN', detail = 'la cuenta del dueño no se puede modificar';
  end if;
  if exists (select 1 from unnest(v_roles) x where x not in ('coach', 'nutritionist', 'staff')) then
    raise exception using errcode = '22023', message = 'ATHLETE:VALIDATION_FAILED', detail = 'rol no válido';
  end if;
  if not v_boss and ('staff' = any(v_roles)) is distinct from athlete3_private.has_role(p_user_id, 'staff') then
    raise exception using errcode = '42501', message = 'ATHLETE:FORBIDDEN', detail = 'solo el dueño da o quita el rol de recepción';
  end if;

  if v__gym is null then raise exception using errcode = '22023', message = 'ATHLETE:VALIDATION_FAILED', detail = 'indica el gimnasio'; end if;
  delete from athlete3_private.gym_staff r
  where r.gym_id = v__gym and r.user_id = p_user_id and r.role in ('coach', 'nutritionist', 'staff') and not (r.role = any(v_roles));
  insert into athlete3_private.gym_staff (gym_id, user_id, role, granted_by)
  select v__gym, p_user_id, x, v_staff from (select distinct unnest(v_roles) as x) t
  on conflict (gym_id, user_id, role) do nothing;

  return athlete3_private.roles_of(p_user_id);
end;
$function$;
alter function athlete3.staff_set_roles(p_user_id uuid, p_roles text[], p_gym_id uuid) owner to athlete3_gym_exec;
revoke all on function athlete3.staff_set_roles(p_user_id uuid, p_roles text[], p_gym_id uuid) from public, anon;
grant execute on function athlete3.staff_set_roles(p_user_id uuid, p_roles text[], p_gym_id uuid) to authenticated;
alter function athlete3_private.gym_live_fresh(p_now timestamp with time zone) owner to athlete3_gym_exec;

CREATE OR REPLACE FUNCTION athlete3_private.panel_stats_fresh(p_days integer DEFAULT 30, p_branch text DEFAULT NULL::text, p_today date DEFAULT NULL::date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid := athlete3_private.require_user_id();
  v_staff boolean := athlete3_private.is_staff(v_uid);
  v_today date := coalesce(p_today, (now() at time zone 'America/Mexico_City')::date);
  v_days integer := least(greatest(coalesce(p_days, 30), 7), 90);
  v_from date := v_today - (v_days - 1);
  v_out jsonb;
begin
  if not v_staff and not athlete3_private.has_role(v_uid, 'coach') then
    raise exception using errcode = '42501', message = 'ATHLETE:FORBIDDEN', detail = 'solo recepción y coaches';
  end if;

  with s as materialized (
    select * from athlete3_private.gym_sessions(least(v_from, v_today - 27), v_today) x
    where p_branch is null or x.branch_slug = p_branch
  )
  select jsonb_build_object(
    'today', v_today, 'days', v_days, 'branch', p_branch,
    'byDay', (select jsonb_agg(jsonb_build_object('date', d::date, 'sessions', (select count(*) from s where s.local_date = d::date)) order by d)
              from generate_series(v_from, v_today, interval '1 day') d),
    'byHour', (select jsonb_agg((select count(*) from s where s.hour = h and s.local_date > v_today - 28) order by h) from generate_series(0, 23) h),
    'sessionsToday', (select count(*) from s where s.local_date = v_today),
    'sessionsYesterday', (select count(*) from s where s.local_date = v_today - 1),
    'sessionsWeek', (select count(*) from s where s.local_date > v_today - 7),
    'sessionsPrevWeek', (select count(*) from s where s.local_date between v_today - 13 and v_today - 7),
    'activeUsersWeek', (select count(distinct s.user_id) from s where s.local_date > v_today - 7),
    'members', (select jsonb_build_object(
        'active', count(*) filter (where m.valid_until >= v_today),
        'expiring', count(*) filter (where m.valid_until between v_today and v_today + 7),
        'expired', count(*) filter (where m.valid_until < v_today),
        'activeMonthAgo', count(*) filter (where m.valid_until >= v_today - 30 and m.updated_at < (v_today - 30)::timestamptz))
      from athlete3_private.gym_members m where p_branch is null or m.branch_slug = p_branch),
    'atRisk', case when v_staff then coalesce((select jsonb_agg(r order by (r->>'days')::int desc nulls first) from (
        select jsonb_build_object('userId', m.user_id, 'name', athlete3_private.display_name_of(m.user_id), 'email', u.email,
          'branch', m.branch_slug, 'lastDate', l.last_date, 'days', case when l.last_date is null then null else v_today - l.last_date end) as r
        from athlete3_private.gym_members m
        join athlete3_private.auth_users u on u.id = m.user_id
        left join lateral (
          select max(d) as last_date from (
            select w.local_date as d from athlete3.workout_sessions w where w.user_id = m.user_id and w.deleted_at is null and w.status = 'completed'
            union all select c.local_date from athlete3.cardio_sessions c where c.user_id = m.user_id and c.deleted_at is null) z
        ) l on true
        where m.valid_until >= v_today and (p_branch is null or m.branch_slug = p_branch)
          and (l.last_date is null or l.last_date <= v_today - 14)
        order by l.last_date nulls first
        limit 50) q), '[]'::jsonb) else null end
  ) into v_out;
  return v_out;
end;
$function$;
alter function athlete3_private.panel_stats_fresh(p_days integer, p_branch text, p_today date) owner to athlete3_gym_exec;

-- Los dueños ya quedaron; el rol del gym no necesita crear nada en los esquemas.
revoke create on schema athlete3, athlete3_private from athlete3_gym_exec;
