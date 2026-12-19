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
