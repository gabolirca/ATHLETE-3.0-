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
