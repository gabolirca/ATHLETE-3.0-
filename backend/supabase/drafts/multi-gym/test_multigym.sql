-- Pruebas multi-gym: Mundo Fit (MF), Power Strength (PS), Power Milk (PM). Cada bloque: "-- ##". Lo esperado va en el comentario.
insert into auth.users (id, email) values
 ('10000000-0000-0000-0000-000000000001','dueno@mundofit.mx'),('10000000-0000-0000-0000-000000000002','socio@mundofit.mx'),
 ('20000000-0000-0000-0000-000000000001','dueno@ps.mx'),('20000000-0000-0000-0000-000000000002','recep@ps.mx'),
 ('20000000-0000-0000-0000-000000000003','coach@ps.mx'),('20000000-0000-0000-0000-000000000004','socio@ps.mx'),
 ('30000000-0000-0000-0000-000000000001','dueno@pm.mx'),('30000000-0000-0000-0000-000000000004','socio@pm.mx'),
 ('40000000-0000-0000-0000-000000000001','solo@athlete.mx'),('90000000-0000-0000-0000-000000000001','gabo@lirca.com.mx')
-- ##
insert into athlete3_private.user_roles (user_id, role) values ('90000000-0000-0000-0000-000000000001','admin')
-- ##
insert into athlete3_private.gym_staff (gym_id, user_id, role) values (athlete3_private.mundo_fit_id(), '10000000-0000-0000-0000-000000000001', 'owner')
-- ##
insert into athlete3_private.gym_members (gym_id, user_id, branch_slug, plan_slug, valid_until) values (athlete3_private.mundo_fit_id(), '10000000-0000-0000-0000-000000000002', 'centro', 'individual', current_date + 20)
-- ##
-- LIRCA da de alta PS y PM (espera: true, true)
select set_config('role','authenticated',false), set_config('request.jwt.claim.sub','90000000-0000-0000-0000-000000000001',false)
-- ##
select athlete3.platform_create_gym('power-strength','Power Strength','dueno@ps.mx','Pachuca') is not null ps, athlete3.platform_create_gym('power-milk','Power Milk','dueno@pm.mx','Tulancingo') is not null pm
-- ##
-- Dueño PS arma su gym (espera: centro, norte y plan mensual)
select set_config('request.jwt.claim.sub','20000000-0000-0000-0000-000000000001',false)
-- ##
select athlete3.owner_save_branch((select id from athlete3.gyms where slug='power-strength'),'centro','PS Centro')->>'slug' a, athlete3.owner_save_branch((select id from athlete3.gyms where slug='power-strength'),'norte','PS Norte')->>'slug' b, athlete3.owner_save_plan((select id from athlete3.gyms where slug='power-strength'),'mensual','Mensual',500,true,true)->>'slug' c
-- ##
-- Dueño PS NO puede tocar PM (espera: FORBIDDEN)
select athlete3.owner_save_branch((select id from athlete3.gyms where slug='power-milk'),'pirata','Pirata')
-- ##
select set_config('request.jwt.claim.sub','30000000-0000-0000-0000-000000000001',false)
-- ##
select athlete3.owner_save_branch((select id from athlete3.gyms where slug='power-milk'),'centro','PM Centro')->>'slug' a, athlete3.owner_save_plan((select id from athlete3.gyms where slug='power-milk'),'mensual','Mensual',450)->>'slug' b
-- ##
-- ATHLETE: lista de gyms (espera: Power Milk y Power Strength, SIN Mundo Fit)
select set_config('request.jwt.claim.sub','20000000-0000-0000-0000-000000000004',false)
-- ##
select jsonb_path_query_array(athlete3.public_gyms(), '$[*].slug') lista
-- ##
-- Socio pide entrar a PS (espera: pending)
select athlete3.request_gym_join((select id from athlete3.gyms where slug='power-strength'))->>'state' estado
-- ##
-- Dueño PS ve la solicitud y lo registra (espera: socio@ps.mx; luego active)
select set_config('request.jwt.claim.sub','20000000-0000-0000-0000-000000000001',false)
-- ##
select jsonb_path_query_array(athlete3.staff_pending_requests((select id from athlete3.gyms where slug='power-strength')), '$[*].email') pendientes
-- ##
select athlete3.staff_set_member(p_user_id => '20000000-0000-0000-0000-000000000004', p_branch_slug => 'centro', p_plan_slug => 'mensual', p_valid_until => current_date + 30, p_app_full => false, p_gym_id => (select id from athlete3.gyms where slug='power-strength'))->>'gymId' is not null registrado
-- ##
select jsonb_array_length(athlete3.staff_pending_requests((select id from athlete3.gyms where slug='power-strength'))) pendientes_despues
-- ##
-- Dueño PS lista socios: solo los de PS (espera: ["socio@ps.mx"])
select jsonb_path_query_array(athlete3.staff_list_members(p_gym_id => (select id from athlete3.gyms where slug='power-strength')), '$.**.email') socios_ps
-- ##
-- Dueño PS pide la lista de PM (espera: FORBIDDEN)
select athlete3.staff_list_members(p_gym_id => (select id from athlete3.gyms where slug='power-milk'))
-- ##
-- Dueño PS registra a alguien en PM (espera: FORBIDDEN)
select athlete3.staff_set_member(p_user_id => '30000000-0000-0000-0000-000000000004', p_branch_slug => 'centro', p_plan_slug => 'mensual', p_valid_until => current_date + 30, p_app_full => false, p_gym_id => (select id from athlete3.gyms where slug='power-milk'))
-- ##
-- Dueño PS registra con la sede de otro gym (espera: VALIDATION_FAILED: 'norte' no existe en PM… aquí 'centro' de PS sí; usamos 'sur' que no existe)
select athlete3.staff_set_member(p_user_id => '20000000-0000-0000-0000-000000000002', p_branch_slug => 'sur', p_plan_slug => 'mensual', p_valid_until => current_date + 30, p_app_full => false, p_gym_id => (select id from athlete3.gyms where slug='power-strength'))
-- ##
-- Mundo Fit SIN mandar gym (app actual): el dueño de MF ve solo socios de MF (espera: ["socio@mundofit.mx"])
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',false)
-- ##
select jsonb_path_query_array(athlete3.staff_list_members(), '$.**.email') socios_mf
-- ##
-- Socio de MF sin mandar gym: su gym es Mundo Fit con sus 3 sedes (espera: mundo-fit, 3)
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',false)
-- ##
select athlete3.gym_info()->'gym'->>'slug' gym, jsonb_array_length(athlete3.gym_info()->'branches') sedes
-- ##
-- Equipo PS: el dueño hace coach a coach@ps (espera: ["coach"])
select set_config('request.jwt.claim.sub','20000000-0000-0000-0000-000000000001',false)
-- ##
select athlete3.staff_set_roles(p_user_id => '20000000-0000-0000-0000-000000000003', p_roles => array['coach'], p_gym_id => (select id from athlete3.gyms where slug='power-strength')) roles
-- ##
-- El coach de PS NO es coach en MF: lista de clientes de MF (espera: FORBIDDEN)
select set_config('request.jwt.claim.sub','20000000-0000-0000-0000-000000000003',false)
-- ##
select athlete3.coach_list_clients()
-- ##
-- El coach crea invitación en PS y el socio la acepta (espera: código y vínculo)
select length(athlete3.coach_create_invite(p_gym_id => (select id from athlete3.gyms where slug='power-strength'))->>'code') largo_codigo
-- ##
select set_config('role','postgres',false)
-- ##
create function public.t_code() returns text language sql security definer set search_path = '' as $$ select code from athlete3_private.pro_invites where professional_id = '20000000-0000-0000-0000-000000000003' limit 1 $$
-- ##
create function public.t_link() returns uuid language sql security definer set search_path = '' as $$ select id from athlete3_private.pro_links where client_id = '20000000-0000-0000-0000-000000000004' and ended_at is null limit 1 $$
-- ##
grant execute on function public.t_code(), public.t_link() to authenticated
-- ##
select set_config('role','authenticated',false), set_config('request.jwt.claim.sub','20000000-0000-0000-0000-000000000004',false)
-- ##
select athlete3.pro_accept_invite(p_code => public.t_code(), p_gym_id => (select id from athlete3.gyms where slug='power-strength'))->>'scope' alcance
-- ##
-- El socio escribe al coach (espera: mensaje con gym de PS)
select athlete3.chat_send(p_link_id => public.t_link(), p_body => 'Hola coach', p_gym_id => (select id from athlete3.gyms where slug='power-strength'))->>'body' mensaje
-- ##
select set_config('role','postgres',false)
-- ##
select g.slug from athlete3.chat_messages c join athlete3.gyms g on g.id = c.gym_id
-- ##
-- Coach de PS ve a su cliente (espera: ["socio@ps.mx"])
select set_config('role','authenticated',false), set_config('request.jwt.claim.sub','20000000-0000-0000-0000-000000000003',false)
-- ##
select jsonb_path_query_array(athlete3.coach_list_clients(p_gym_id => (select id from athlete3.gyms where slug='power-strength')), '$[*].email') clientes
-- ##
-- El coach de PS pide sus clientes en PM (espera: FORBIDDEN)
select athlete3.coach_list_clients(p_gym_id => (select id from athlete3.gyms where slug='power-milk'))
-- ##
-- Dueño de PM: no ve el chat de PS (espera: [])
select set_config('request.jwt.claim.sub','30000000-0000-0000-0000-000000000001',false)
-- ##
select athlete3.chat_threads(p_gym_id => (select id from athlete3.gyms where slug='power-milk')) hilos
-- ##
-- Dueño de PM intenta leer el chat de PS pasando el gym de PS (espera: FORBIDDEN)
select athlete3.chat_messages_page(p_link_id => public.t_link(), p_gym_id => (select id from athlete3.gyms where slug='power-strength'))
-- ##
-- …o el vínculo de PS sin decir gym (espera: ERR, el vínculo no es suyo)
select athlete3.chat_messages_page(p_link_id => public.t_link())
-- ##
-- Usuario de ATHLETE sin gym: no es recepción en ningún lado (espera: FORBIDDEN)
select set_config('request.jwt.claim.sub','40000000-0000-0000-0000-000000000001',false)
-- ##
select athlete3.staff_list_members()
-- ##
select athlete3.my_gyms() mis_gyms
-- ##
-- Gracia: PS tiene 5 días. Vencida hace 3 días → grace con 2; hace 6 → expired
select set_config('role','postgres',false)
-- ##
update athlete3_private.gym_members set valid_until = current_date - 3 where user_id = '20000000-0000-0000-0000-000000000004'
-- ##
select athlete3_private.membership_status((select id from athlete3.gyms where slug='power-strength'), '20000000-0000-0000-0000-000000000004') estado
-- ##
update athlete3_private.gym_members set valid_until = current_date - 6 where user_id = '20000000-0000-0000-0000-000000000004'
-- ##
select athlete3_private.membership_status((select id from athlete3.gyms where slug='power-strength'), '20000000-0000-0000-0000-000000000004')->>'state' estado
-- ##
-- Historial: el socio de MF que llega a ATHLETE decide (espera: needsChoice true; luego fresh con fecha)
select set_config('role','authenticated',false), set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',false)
-- ##
select athlete3.history_origin_status()->>'needsChoice' necesita
-- ##
select athlete3.choose_history('fresh','athlete-v1-2026-12-18')->>'startDate' = current_date::text inicio_hoy
-- ##
-- Nadie con sesión lee tablas del gym directo (espera: ERR permiso)
select count(*) from athlete3_private.gym_staff
-- ##
-- Baja del socio de PS: sin membresía y vínculo terminado (espera: none, 0)
select set_config('request.jwt.claim.sub','20000000-0000-0000-0000-000000000001',false)
-- ##
select athlete3.staff_end_member((select id from athlete3.gyms where slug='power-strength'), '20000000-0000-0000-0000-000000000004') baja
-- ##
select set_config('role','postgres',false)
-- ##
select athlete3_private.membership_status((select id from athlete3.gyms where slug='power-strength'), '20000000-0000-0000-0000-000000000004')->>'state' estado, (select count(*) from athlete3_private.pro_links where ended_at is null) vinculos_activos
-- ##
-- Avisos diarios por gym (espera: corre sin error)
select athlete3_private.daily_notices() is not null avisos
