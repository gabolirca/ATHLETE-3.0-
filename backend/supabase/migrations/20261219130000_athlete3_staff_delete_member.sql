-- Panel → Socios → «Eliminar socio»: el dueño borra la cuenta de un socio de su gym y todos sus datos (como
-- «Eliminar mi cuenta», en cascada). No se puede con alguien del equipo (dueño, recepción, coach, nutriólogo)
-- ni con uno mismo. Regresa las rutas de sus archivos para que la función `borrar-cuenta` los elimine de Storage.

create function athlete3.staff_delete_member(p_user_id uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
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
  if not exists (select 1 from athlete3_private.gym_members m where m.user_id = p_user_id and m.gym_id = any (athlete3_private.context_gyms()))
     and exists (select 1 from athlete3_private.gym_members m where m.user_id = p_user_id) then
    raise exception using errcode = 'P0002', message = 'ATHLETE:NOT_FOUND', detail = 'no es socio de tu gimnasio';
  end if;
  if not exists (select 1 from auth.users u where u.id = p_user_id) then
    raise exception using errcode = 'P0002', message = 'ATHLETE:NOT_FOUND';
  end if;
  perform athlete3_private.consume_rate_limit('staff_delete_member', 30, 3600);
  v_files := jsonb_build_object(
    'nutrition-plans', coalesce((select jsonb_agg(f.path) from athlete3_private.nutrition_plan_files f where f.client_id = p_user_id), '[]'::jsonb),
    'avatars', coalesce((select jsonb_agg(a.path) from athlete3_private.user_avatars a where a.user_id = p_user_id), '[]'::jsonb));
  delete from auth.users where id = p_user_id;
  return v_files;
end;
$$;

revoke all on function athlete3.staff_delete_member(uuid) from public, anon;
grant execute on function athlete3.staff_delete_member(uuid) to authenticated;
