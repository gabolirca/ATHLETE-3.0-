-- =====================================================================================
-- ATHLETE multi-gimnasio · 2/3 Seguridad por gym.
-- Las funciones del gym pasan a ser de un rol propio (athlete3_gym_exec) que NO se salta las reglas (RLS).
-- En las tablas del gym, ese rol solo ve las filas de los gyms de la llamada (context_gyms()). Así, aunque una
-- consulta olvide filtrar por gym, la base no le deja ver otro gym.
-- =====================================================================================

do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'athlete3_gym_exec') then
    create role athlete3_gym_exec nologin noinherit;
  end if;
end $$;
grant athlete3_gym_exec to postgres;

grant usage on schema athlete3, athlete3_private to athlete3_gym_exec;
-- Para pasarle funciones a este rol necesita CREATE en el esquema; se quita al final de la parte 3.
grant create on schema athlete3, athlete3_private to athlete3_gym_exec;
grant select, insert, update, delete on all tables in schema athlete3, athlete3_private to athlete3_gym_exec;
grant usage, select on all sequences in schema athlete3, athlete3_private to athlete3_gym_exec;
grant execute on all functions in schema athlete3, athlete3_private to athlete3_gym_exec;

-- En Supabase, postgres no puede ceder el esquema auth. El rol del gym lee
-- usuarios y el uid de la llamada por estos dos puentes, que son de postgres.
create view athlete3_private.auth_users as
  select u.id, u.email, u.raw_user_meta_data from auth.users u;
revoke all on athlete3_private.auth_users from public, anon, authenticated;
grant select on athlete3_private.auth_users to athlete3_gym_exec, service_role;

create function athlete3_private.uid()
returns uuid language sql stable security definer set search_path = '' as $$
  select auth.uid()
$$;
revoke all on function athlete3_private.uid() from public, anon, authenticated;
grant execute on function athlete3_private.uid() to athlete3_gym_exec, service_role;
do $$ begin
  if exists (select 1 from pg_namespace where nspname = 'storage') then
    execute 'grant usage on schema storage to athlete3_gym_exec';
    execute 'grant select, insert, update, delete on storage.objects to athlete3_gym_exec';
  end if;
end $$;

-- Tablas nuevas: RLS forzado, solo el servidor directo.
do $$
declare t text;
begin
  foreach t in array array['gym_staff', 'gym_join_requests', 'history_choices'] loop
    execute format('alter table athlete3_private.%I enable row level security', t);
    execute format('alter table athlete3_private.%I force row level security', t);
    execute format('grant all on athlete3_private.%I to service_role', t);
  end loop;
end $$;

-- Tablas del gym: solo filas de los gyms de la llamada.
do $$
declare t text;
begin
  foreach t in array array[
    'athlete3_private.gym_branches', 'athlete3_private.gym_plans', 'athlete3_private.gym_settings', 'athlete3_private.gym_members',
    'athlete3_private.gym_challenges', 'athlete3_private.gym_routines', 'athlete3_private.gym_staff', 'athlete3_private.gym_join_requests',
    'athlete3_private.coach_templates', 'athlete3_private.appointments', 'athlete3_private.pro_availability',
    'athlete3_private.nutrition_plan_files', 'athlete3_private.pro_links', 'athlete3_private.pro_invites',
    'athlete3_private.stats_cache', 'athlete3_private.notice_log', 'athlete3.chat_messages'
  ] loop
    execute format('create policy gym_scope on %s for all to athlete3_gym_exec using (gym_id = any (athlete3_private.context_gyms())) with check (gym_id = any (athlete3_private.context_gyms()))', t);
  end loop;
end $$;

-- El resto de las tablas (datos del usuario, catálogo, sincronización…): el rol las usa como antes lo hacían las
-- funciones (las reglas de cada función siguen decidiendo qué se ve).
do $$
declare r record;
begin
  for r in
    select n.nspname, c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname in ('athlete3', 'athlete3_private') and c.relkind in ('r', 'p') and c.relrowsecurity
      and not exists (select 1 from pg_policy p where p.polrelid = c.oid and p.polname = 'gym_scope')
  loop
    execute format('create policy exec_all on %I.%I for all to athlete3_gym_exec using (true) with check (true)', r.nspname, r.relname);
  end loop;
end $$;
