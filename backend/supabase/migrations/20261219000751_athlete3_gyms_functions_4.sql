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

