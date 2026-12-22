-- "Mi gym" en la app con lo que cada gimnasio configure en su panel:
--  · brand.social: { instagram, facebook, tiktok, web } (enlaces https) y whatsapp (solo dígitos, con lada).
--  · brand.contacts: botones de WhatsApp de su equipo, p. ej. [{ "role": "nutritionist", "name": "Nutrición", "whatsapp": "527711234567" }].
--    Sin fotos ni datos personales: el gym decide el nombre del botón y el número.
-- owner_save_brand ahora valida esas dos partes (además de logo, color y frase).

create or replace function athlete3_private.valid_brand_extras(p_brand jsonb)
returns text
language plpgsql
immutable
set search_path to ''
as $$
declare k text; v text; c jsonb; hosts jsonb := '{"instagram":"instagram.com","facebook":"facebook.com","tiktok":"tiktok.com"}';
begin
  if p_brand ? 'social' and p_brand->'social' <> 'null'::jsonb then
    if jsonb_typeof(p_brand->'social') <> 'object' then return 'redes sociales inválidas'; end if;
    for k, v in select key, value #>> '{}' from jsonb_each(p_brand->'social') loop
      continue when v is null or v = '';
      if k = 'whatsapp' then
        if v !~ '^[0-9]{10,15}$' then return 'el WhatsApp del gym debe ser solo números con lada (10 a 15)'; end if;
      elsif k in ('instagram', 'facebook', 'tiktok') then
        if v !~* ('^https://(www\.|m\.)?' || replace(hosts->>k, '.', '\.') || '/[A-Za-z0-9._@/?=&%-]{1,120}$') then return 'el enlace de ' || k || ' no es válido'; end if;
      elsif k = 'web' then
        if v !~* '^https://[a-z0-9.-]+\.[a-z]{2,}(/[A-Za-z0-9._~/?=&%#-]*)?$' or length(v) > 200 then return 'el sitio web debe empezar con https://'; end if;
      else
        return 'red social desconocida: ' || left(k, 20);
      end if;
    end loop;
  end if;
  if p_brand ? 'contacts' and p_brand->'contacts' <> 'null'::jsonb then
    if jsonb_typeof(p_brand->'contacts') <> 'array' or jsonb_array_length(p_brand->'contacts') > 12 then return 'máximo 12 contactos'; end if;
    for c in select value from jsonb_array_elements(p_brand->'contacts') loop
      if jsonb_typeof(c) <> 'object' then return 'contacto inválido'; end if;
      if coalesce(c->>'role', '') not in ('nutritionist', 'coach', 'reception', 'other') then return 'tipo de contacto inválido'; end if;
      if char_length(coalesce(c->>'name', '')) not between 1 and 40 then return 'cada contacto necesita un nombre corto (máximo 40 letras)'; end if;
      if coalesce(c->>'whatsapp', '') !~ '^[0-9]{10,15}$' then return 'el WhatsApp de ' || left(c->>'name', 40) || ' debe ser solo números con lada'; end if;
    end loop;
  end if;
  return null;
end;
$$;
revoke all on function athlete3_private.valid_brand_extras(jsonb) from public, anon;

create or replace function athlete3.owner_save_brand(p_gym_id uuid, p_brand jsonb, p_privacy_url text default null, p_city text default null)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare v_logo text; v_color text; v_accent text; v_extra text;
begin
  perform athlete3_private.require_gym_role(p_gym_id, array['owner']);
  if p_brand is null or jsonb_typeof(p_brand) <> 'object' or octet_length(p_brand::text) > 8000 then
    raise exception using errcode = '22023', message = 'ATHLETE:VALIDATION_FAILED', detail = 'marca inválida';
  end if;
  v_logo := nullif(p_brand->>'logoUrl', '');
  v_color := nullif(p_brand->>'primaryColor', '');
  v_accent := nullif(p_brand->>'accentColor', '');
  if v_logo is not null and v_logo !~ ('^https://[a-z0-9]+\.supabase\.co/storage/v1/object/public/gym-logos/' || p_gym_id::text || '/[A-Za-z0-9._-]+$') then
    raise exception using errcode = '22023', message = 'ATHLETE:VALIDATION_FAILED', detail = 'el logo debe subirse desde el panel';
  end if;
  if (v_color is not null and v_color !~* '^#[0-9a-f]{6}$') or (v_accent is not null and v_accent !~* '^#[0-9a-f]{6}$') then
    raise exception using errcode = '22023', message = 'ATHLETE:VALIDATION_FAILED', detail = 'color inválido (usa #RRGGBB)';
  end if;
  if char_length(coalesce(p_brand->>'tagline', '')) > 120 then
    raise exception using errcode = '22023', message = 'ATHLETE:VALIDATION_FAILED', detail = 'la frase es muy larga (máximo 120 letras)';
  end if;
  v_extra := athlete3_private.valid_brand_extras(p_brand);
  if v_extra is not null then
    raise exception using errcode = '22023', message = 'ATHLETE:VALIDATION_FAILED', detail = v_extra;
  end if;
  if p_privacy_url is not null and p_privacy_url !~ '^https://' then
    raise exception using errcode = '22023', message = 'ATHLETE:VALIDATION_FAILED', detail = 'el aviso de privacidad debe ser una dirección https';
  end if;
  update athlete3.gyms set brand = p_brand, privacy_url = coalesce(p_privacy_url, privacy_url), city = coalesce(left(p_city, 80), city) where id = p_gym_id;
  return (select jsonb_build_object('brand', g.brand, 'privacyUrl', g.privacy_url, 'city', g.city) from athlete3.gyms g where g.id = p_gym_id);
end;
$$;

-- ---------- Sedes y membresías: ahora con validación (el panel del gym las edita) ----------
create or replace function athlete3_private.valid_hours(p_hours jsonb)
returns boolean
language sql
immutable
set search_path to ''
as $$
  select p_hours is null or (jsonb_typeof(p_hours) = 'object'
    and not exists (select 1 from jsonb_each(p_hours) e where e.key not in ('weekdays', 'saturday', 'sunday')
      or (e.value <> 'null'::jsonb and (jsonb_typeof(e.value) <> 'object'
        or coalesce(e.value->>'open', '') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
        or coalesce(e.value->>'close', '') !~ '^([01][0-9]|2[0-4]):[0-5][0-9]$'))));
$$;
revoke all on function athlete3_private.valid_hours(jsonb) from public, anon;

create or replace function athlete3.owner_save_branch(p_gym_id uuid, p_slug text, p_name text, p_address text default null, p_hours jsonb default '{}'::jsonb, p_instagram_url text default null, p_active boolean default true)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
begin
  perform athlete3_private.require_gym_role(p_gym_id, array['owner']);
  if coalesce(p_slug, '') !~ '^[a-z0-9][a-z0-9-]{0,39}$' then
    raise exception using errcode = '22023', message = 'ATHLETE:VALIDATION_FAILED', detail = 'clave de sede inválida (minúsculas, números y guiones)';
  end if;
  if char_length(coalesce(trim(p_name), '')) not between 1 and 80 or char_length(coalesce(p_address, '')) > 200 then
    raise exception using errcode = '22023', message = 'ATHLETE:VALIDATION_FAILED', detail = 'revisa el nombre (máximo 80) y la dirección (máximo 200) de la sede';
  end if;
  if nullif(p_instagram_url, '') is not null and p_instagram_url !~* '^https://(www\.)?instagram\.com/[A-Za-z0-9._/?=&%-]{1,120}$' then
    raise exception using errcode = '22023', message = 'ATHLETE:VALIDATION_FAILED', detail = 'el Instagram de la sede debe ser un enlace https://instagram.com/…';
  end if;
  if not athlete3_private.valid_hours(p_hours) then
    raise exception using errcode = '22023', message = 'ATHLETE:VALIDATION_FAILED', detail = 'horario inválido (usa HH:MM)';
  end if;
  insert into athlete3_private.gym_branches (gym_id, slug, name, address, hours, instagram_url, active)
  values (p_gym_id, p_slug, trim(p_name), nullif(trim(p_address), ''), coalesce(p_hours, '{}'::jsonb), nullif(p_instagram_url, ''), coalesce(p_active, true))
  on conflict (gym_id, slug) do update set name = excluded.name, address = excluded.address, hours = excluded.hours,
    instagram_url = excluded.instagram_url, active = excluded.active, updated_at = now();
  return (select to_jsonb(b) - 'gym_id' from athlete3_private.gym_branches b where b.gym_id = p_gym_id and b.slug = p_slug);
end;
$$;

create or replace function athlete3.owner_save_plan(p_gym_id uuid, p_slug text, p_name text, p_price_mxn numeric, p_all_branches boolean default false, p_includes_app_full boolean default false, p_active boolean default true)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
begin
  perform athlete3_private.require_gym_role(p_gym_id, array['owner']);
  if coalesce(p_slug, '') !~ '^[a-z0-9][a-z0-9-]{0,39}$' or char_length(coalesce(trim(p_name), '')) not between 1 and 60 then
    raise exception using errcode = '22023', message = 'ATHLETE:VALIDATION_FAILED', detail = 'revisa el nombre de la membresía (máximo 60 letras)';
  end if;
  if p_price_mxn is null or p_price_mxn < 0 or p_price_mxn > 100000 then
    raise exception using errcode = '22023', message = 'ATHLETE:VALIDATION_FAILED', detail = 'el precio debe estar entre $0 y $100,000';
  end if;
  insert into athlete3_private.gym_plans (gym_id, slug, name, price_mxn, all_branches, includes_app_full, active)
  values (p_gym_id, p_slug, trim(p_name), round(p_price_mxn, 2), coalesce(p_all_branches, false), coalesce(p_includes_app_full, false), coalesce(p_active, true))
  on conflict (gym_id, slug) do update set name = excluded.name, price_mxn = excluded.price_mxn, all_branches = excluded.all_branches,
    includes_app_full = excluded.includes_app_full, active = excluded.active, updated_at = now();
  return (select to_jsonb(p) - 'gym_id' from athlete3_private.gym_plans p where p.gym_id = p_gym_id and p.slug = p_slug);
end;
$$;
