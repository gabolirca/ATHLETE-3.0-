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
