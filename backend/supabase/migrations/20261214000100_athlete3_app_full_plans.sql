-- =====================================================================================
-- Mundo Fit · Versión completa como beneficio de la membresía (14-dic-2026)
--   - La app no vende nada: la versión completa viene incluida en ciertas membresías (Golden Pass y Multipass).
--     Al registrar o renovar una de esas, se prende sola. Recepción puede darla también como cortesía.
--   - gym_info expone `includesAppFull` por plan para que la app diga "Incluido en membresías …".
--   - Panel: búsqueda de personas por nombre o correo (sugerencias al registrar o al armar el equipo).
-- Aditiva.
-- =====================================================================================

alter table athlete3_private.gym_plans add column includes_app_full boolean not null default false;
update athlete3_private.gym_plans set includes_app_full = true, updated_at = now() where family in ('golden', 'multipass');

-- Socios que ya tienen Golden o Multipass: se les prende hoy.
update athlete3_private.gym_members m set app_full = true, updated_at = now()
from athlete3_private.gym_plans p
where p.slug = m.plan_slug and p.includes_app_full and not m.app_full;

create or replace function athlete3.gym_info()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := athlete3_private.require_user_id();
begin
  return jsonb_build_object(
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
$$;

create or replace function athlete3.staff_set_member(p_user_id uuid, p_branch_slug text, p_plan_slug text, p_valid_until date, p_app_full boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_staff uuid := athlete3_private.require_staff();
  v_branches text[];
  v_includes boolean;
begin
  if not exists (select 1 from auth.users u where u.id = p_user_id) then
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
  on conflict (user_id) do update set branch_slug = excluded.branch_slug, plan_slug = excluded.plan_slug,
    valid_until = excluded.valid_until, app_full = excluded.app_full, updated_at = now(), updated_by = excluded.updated_by;
  return athlete3_private.member_json(p_user_id);
end;
$$;

-- Búsqueda para el panel: hasta 8 personas cuyo nombre o correo contenga el texto (mínimo 2 letras).
create function athlete3.staff_search_people(p_query text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_staff uuid := athlete3_private.require_staff();
  v_q text := lower(btrim(coalesce(p_query, '')));
begin
  if char_length(v_q) < 2 or char_length(v_q) > 80 then return '[]'::jsonb; end if;
  v_q := replace(replace(replace(v_q, '\', '\\'), '%', '\%'), '_', '\_');
  return coalesce((
    select jsonb_agg(jsonb_build_object('userId', x.id, 'name', x.name, 'email', x.email) order by x.name)
    from (
      select u.id, athlete3_private.display_name_of(u.id) as name, lower(u.email) as email
      from auth.users u left join athlete3.profiles p on p.id = u.id
      where u.email is not null
        and (lower(u.email) like '%' || v_q || '%' or lower(coalesce(p.display_name, '')) like '%' || v_q || '%')
      order by athlete3_private.display_name_of(u.id)
      limit 8
    ) x), '[]'::jsonb);
end;
$$;

revoke all on function athlete3.staff_search_people(text) from public, anon;
grant execute on function athlete3.staff_search_people(text) to authenticated;
