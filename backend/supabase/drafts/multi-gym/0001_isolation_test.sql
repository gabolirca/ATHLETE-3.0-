-- Pruebas del esqueleto con dos gyms: Power Strength y Power Milk. Cada bloque separado por "-- ##".
-- El resultado esperado va en el comentario de cada bloque.
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1','dueno@powerstrength.mx'), ('00000000-0000-0000-0000-0000000000a2','socio@powerstrength.mx'),
  ('00000000-0000-0000-0000-0000000000b1','dueno@powermilk.mx'),     ('00000000-0000-0000-0000-0000000000b2','socio@powermilk.mx'),
  ('00000000-0000-0000-0000-00000000ad00','gabo@lirca.com.mx')
-- ##
insert into athlete3_private.user_roles (user_id, role) values ('00000000-0000-0000-0000-00000000ad00','admin')
-- ##
-- LIRCA da de alta los dos gyms (espera: 2 ids)
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000ad00',false), set_config('role','authenticated',false)
-- ##
select athlete3.platform_create_gym('power-strength','Power Strength','dueno@powerstrength.mx') is not null as ps, athlete3.platform_create_gym('power-milk','Power Milk','dueno@powermilk.mx') is not null as pm
-- ##
-- Un dueño de gym NO puede dar de alta gyms (espera: FORBIDDEN)
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000a1',false)
-- ##
select athlete3.platform_create_gym('pirata','Pirata','dueno@powerstrength.mx')
-- ##
select set_config('role','postgres',false)
-- ##
-- Mismo slug de sede en los dos gyms: permitido (espera: 2 filas)
insert into athlete3_private.gym_branches (gym_id, slug, name) select id, 'centro', name || ' Centro' from athlete3.gyms where slug in ('power-strength','power-milk') returning gym_id
-- ##
insert into athlete3_private.gym_plans (gym_id, slug, name, price_mxn) select id, 'mensual', 'Mensual', 500 from athlete3.gyms where slug in ('power-strength','power-milk')
-- ##
insert into athlete3_private.gym_members (gym_id, user_id, branch_slug, plan_slug) values
  ((select id from athlete3.gyms where slug='power-strength'), '00000000-0000-0000-0000-0000000000a2', 'centro', 'mensual'),
  ((select id from athlete3.gyms where slug='power-milk'), '00000000-0000-0000-0000-0000000000b2', 'centro', 'mensual')
-- ##
-- Socio de Power Strength con una sede que solo existe en Power Milk (espera: ERR llave foránea)
insert into athlete3_private.gym_branches (gym_id, slug, name) values ((select id from athlete3.gyms where slug='power-milk'), 'norte', 'Power Milk Norte')
-- ##
insert into athlete3_private.gym_members (gym_id, user_id, branch_slug) values ((select id from athlete3.gyms where slug='power-strength'), '00000000-0000-0000-0000-0000000000b2', 'norte')
-- ##
-- Fila sin gym (espera: ERR null en gym_id)
insert into athlete3_private.gym_branches (slug, name) values ('suelta', 'Sin gym')
-- ##
-- Dueño de Power Strength: ve solo su gym (espera: ["power-strength"])
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000a1',false), set_config('role','authenticated',false)
-- ##
select jsonb_path_query_array(athlete3.my_gyms(), '$[*].slug') as mis_gyms
-- ##
-- Socio de Power Milk: ve solo su gym como socio (espera: ["power-milk"])
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000b2',false)
-- ##
select jsonb_path_query_array(athlete3.my_gyms(), '$[*].slug') as mis_gyms
-- ##
-- Nadie con sesión lee las tablas del gym directo (espera: ERR permiso)
select count(*) from athlete3_private.gym_members
-- ##
-- Ayudantes: el dueño de Power Strength no tiene rol en Power Milk (espera: true / FORBIDDEN)
select set_config('role','postgres',false), set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000a1',false)
-- ##
select athlete3_private.require_gym_role((select id from athlete3.gyms where slug='power-strength'), array['owner']) is not null as en_su_gym
-- ##
select athlete3_private.require_gym_role((select id from athlete3.gyms where slug='power-milk'), array['owner'])
-- ##
select athlete3_private.require_gym_member((select id from athlete3.gyms where slug='power-milk'))
-- ##
-- Mundo Fit conserva lo suyo (espera: 3 sedes de Mundo Fit)
select count(*) as sedes_mf from athlete3_private.gym_branches where gym_id = athlete3_private.mundo_fit_id()
