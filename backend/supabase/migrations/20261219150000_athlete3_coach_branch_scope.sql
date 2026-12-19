-- Sede de cada coach / nutriólogo.
--   - Recepción y dueño ven todas las sedes; el coach solo la suya en el panel (Inicio y socios en riesgo).
--   - La sede del coach es la que le asigne recepción en Equipo; si no tiene, la sede de su propia membresía.
--   - staff_list_team solo lista al equipo de ESTE gimnasio (antes listaba a cualquiera con rol en otro gym).

create function athlete3_private.coach_branch(p_uid uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select s.branch_slug from athlete3_private.gym_staff s
      where s.user_id = p_uid and s.role in ('coach', 'nutritionist') and s.branch_slug is not null
        and s.gym_id = any (athlete3_private.context_gyms()) limit 1),
    (select m.branch_slug from athlete3_private.gym_members m
      where m.user_id = p_uid and m.gym_id = any (athlete3_private.context_gyms()) limit 1))
$$;
revoke all on function athlete3_private.coach_branch(uuid) from public, anon;
grant execute on function athlete3_private.coach_branch(uuid) to athlete3_gym_exec;

create or replace function athlete3.panel_stats(p_days integer default 30, p_branch text default null, p_today date default null, p_gym_id uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v__gym uuid := athlete3_private.use_gym(p_gym_id, 'member');
  v_uid uuid := athlete3_private.require_user_id();
  v_staff boolean := athlete3_private.is_staff(v_uid);
  v_branch text := p_branch;
  v_lock text;
  v_key text;
  v jsonb;
begin
  -- El permiso se revisa siempre, también cuando hay caché.
  if not v_staff and not athlete3_private.has_role(v_uid, 'coach') then
    raise exception using errcode = '42501', message = 'ATHLETE:FORBIDDEN', detail = 'solo recepción y coaches';
  end if;
  -- El coach solo ve su sede, pida la que pida.
  if not v_staff then
    v_lock := athlete3_private.coach_branch(v_uid);
    if v_lock is null then
      raise exception using errcode = '42501', message = 'ATHLETE:FORBIDDEN', detail = 'pide a recepción que te asigne una sede';
    end if;
    v_branch := v_lock;
  end if;
  if p_today is not null then
    return athlete3_private.panel_stats_fresh(p_days, v_branch, p_today) || jsonb_build_object('branchLocked', v_lock);
  end if;
  v_key := format('panel_stats:%s:%s:%s', least(greatest(coalesce(p_days, 30), 7), 90), coalesce(left(v_branch, 40), '*'), case when v_staff then 'staff' else 'coach' end);
  v := athlete3_private.cache_get(v_key, interval '2 minutes');
  if v is null then v := athlete3_private.cache_put(v_key, athlete3_private.panel_stats_fresh(p_days, v_branch, null)); end if;
  return v || jsonb_build_object('branchLocked', v_lock);
end;
$$;

-- Recepción asigna la sede del coach / nutriólogo (null = todas).
create function athlete3.staff_set_staff_branch(p_user_id uuid, p_branch text, p_gym_id uuid default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v__gym uuid := athlete3_private.use_gym(p_gym_id, 'member');
  v_staff uuid := athlete3_private.require_staff();
begin
  if v__gym is null then raise exception using errcode = '22023', message = 'ATHLETE:VALIDATION_FAILED', detail = 'indica el gimnasio'; end if;
  if p_branch is not null and not exists (select 1 from athlete3_private.gym_branches b where b.gym_id = v__gym and b.slug = p_branch) then
    raise exception using errcode = '22023', message = 'ATHLETE:VALIDATION_FAILED', detail = 'sede no válida';
  end if;
  update athlete3_private.gym_staff set branch_slug = p_branch
  where gym_id = v__gym and user_id = p_user_id and role in ('coach', 'nutritionist');
  if not found then
    raise exception using errcode = 'P0002', message = 'ATHLETE:NOT_FOUND', detail = 'no es coach ni nutriólogo de este gimnasio';
  end if;
end;
$$;
revoke all on function athlete3.staff_set_staff_branch(uuid, text, uuid) from public, anon;
grant execute on function athlete3.staff_set_staff_branch(uuid, text, uuid) to authenticated;

create or replace function athlete3.staff_list_team(p_gym_id uuid default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v__gym uuid := athlete3_private.use_gym(p_gym_id, 'member');
  v_staff uuid := athlete3_private.require_staff();
begin
  return coalesce((select jsonb_agg(x order by x->>'owner' desc, x->>'email') from (
    select jsonb_build_object('userId', u.id, 'name', athlete3_private.display_name_of(u.id), 'email', u.email,
      'roles', athlete3_private.roles_of(u.id), 'owner', athlete3_private.has_role(u.id, 'owner'),
      'branch', (select r.branch_slug from athlete3_private.gym_staff r where r.user_id = u.id and r.gym_id = any (athlete3_private.context_gyms())
                 and r.role in ('coach', 'nutritionist') and r.branch_slug is not null limit 1)) as x
    from athlete3_private.auth_users u
    where exists (select 1 from athlete3_private.gym_staff r where r.user_id = u.id and r.gym_id = any (athlete3_private.context_gyms()))
    limit 200) t), '[]'::jsonb);
end;
$$;
