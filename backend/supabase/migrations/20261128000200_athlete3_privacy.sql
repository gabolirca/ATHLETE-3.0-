-- Privacidad: borrar mi cuenta y consentimiento del aviso de privacidad.
-- 1. Borrar mi cuenta (Apple 5.1.1(v) y Google Play: el usuario la borra desde la app).
--   athlete3.delete_my_account(): borra al usuario de auth.users; todo lo suyo cae en cascada (entrenamientos, planes,
--   medidas, comidas, citas, vínculos, membresía, roles). Lo que otros escribieron sobre él (comentarios del coach,
--   planes asignados) es suyo y también se borra; en las cuentas de otros solo queda "asignado por" en blanco.
--   Regresa las rutas de sus archivos en Storage para que la función del servidor `borrar-cuenta` los elimine
--   (Storage no se borra con SQL).
--   La cuenta del dueño no se borra desde la app: protege el gimnasio de un toque accidental.

create function athlete3.delete_my_account()
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_files jsonb;
begin
  if v_uid is null then raise exception using errcode = '42501', message = 'ATHLETE:FORBIDDEN', detail = 'sin sesión'; end if;
  if athlete3_private.has_role(v_uid, 'owner') then
    raise exception using errcode = '42501', message = 'ATHLETE:FORBIDDEN', detail = 'la cuenta del dueño no se borra desde la app';
  end if;
  perform athlete3_private.consume_rate_limit('delete_account', 5, 3600);
  v_files := jsonb_build_object(
    'nutrition-plans', coalesce((select jsonb_agg(f.path) from athlete3_private.nutrition_plan_files f where f.client_id = v_uid), '[]'::jsonb),
    'avatars', coalesce((select jsonb_agg(a.path) from athlete3_private.user_avatars a where a.user_id = v_uid), '[]'::jsonb));
  delete from auth.users where id = v_uid;
  return v_files;
end;
$$;

revoke all on function athlete3.delete_my_account() from public, anon;
grant execute on function athlete3.delete_my_account() to authenticated;

-- ---------------------------------------------------------------------------------
-- Consentimiento del aviso de privacidad (LFPDPPP 2025, art. 8: los datos de salud son sensibles y piden
-- consentimiento expreso y por escrito con un mecanismo de autenticación: aquí, la sesión del usuario).
-- Se guarda qué versión aceptó y cuándo. Si cambia el aviso, la app pide aceptar la versión nueva.
-- ---------------------------------------------------------------------------------
create table athlete3_private.privacy_consents (
  user_id uuid not null references auth.users (id) on delete cascade,
  version text not null check (version ~ '^[a-z0-9-]{3,60}$'),
  health_data boolean not null,
  accepted_at timestamptz not null default now(),
  primary key (user_id, version)
);
alter table athlete3_private.privacy_consents enable row level security;
alter table athlete3_private.privacy_consents force row level security;
grant all on athlete3_private.privacy_consents to service_role;

create function athlete3.privacy_status(p_version text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('accepted', c.user_id is not null, 'acceptedAt', c.accepted_at)
  from (select 1) x left join athlete3_private.privacy_consents c on c.user_id = auth.uid() and c.version = p_version;
$$;

create function athlete3.accept_privacy(p_version text, p_health_data boolean)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_at timestamptz;
begin
  if v_uid is null then raise exception using errcode = '42501', message = 'ATHLETE:FORBIDDEN', detail = 'sin sesión'; end if;
  if p_version is null or p_version !~ '^[a-z0-9-]{3,60}$' then raise exception using errcode = '22023', message = 'ATHLETE:VALIDATION_FAILED', detail = 'versión inválida'; end if;
  if p_health_data is not true then raise exception using errcode = '22023', message = 'ATHLETE:VALIDATION_FAILED', detail = 'se necesita el consentimiento de datos de salud'; end if;
  insert into athlete3_private.privacy_consents (user_id, version, health_data) values (v_uid, p_version, true)
  on conflict (user_id, version) do update set health_data = true
  returning accepted_at into v_at;
  return jsonb_build_object('accepted', true, 'acceptedAt', v_at);
end;
$$;

revoke all on function athlete3.privacy_status(text) from public, anon;
revoke all on function athlete3.accept_privacy(text, boolean) from public, anon;
grant execute on function athlete3.privacy_status(text) to authenticated;
grant execute on function athlete3.accept_privacy(text, boolean) to authenticated;
