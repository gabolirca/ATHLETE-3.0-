# Borrador · ATHLETE multi-gimnasio (NO aplicar todavía)

Base única en el proyecto de Supabase que se va a pagar. ATHLETE es la app principal; cada gimnasio asociado
(Mundo Fit, Power Strength, Power Milk…) es un registro en `athlete3.gyms` y todo lo suyo lleva `gym_id`.
Se aplica **después** de que Mundo Fit esté aprobada en Apple y Google, primero en una copia de pruebas.

## Archivos
- `0001_tenancy_skeleton.sql` — Fase 1: `gyms`, equipo por gym (`gym_staff`), `gym_id` obligatorio en las 14 tablas
  del gym, llaves compuestas (una sede/membresía de otro gym no se puede referenciar) y ayudantes
  `require_gym_role` / `require_gym_member` / `my_gyms` / `platform_create_gym`.
- `0001_isolation_test.sql` — pruebas con dos gyms. Se corrió sobre las 42 migraciones de Mundo Fit en un Postgres
  local (PGlite): pasan todas (cada gym solo ve lo suyo, nadie lee las tablas directo, llaves compuestas, Mundo Fit
  conserva sus 3 sedes).

## Reglas de aislamiento
1. Tablas del gym en `athlete3_private`, RLS forzado y **sin políticas**: solo se tocan por RPC.
2. Toda RPC del gym recibe `p_gym_id` y lo primero que hace es `require_gym_role(p_gym_id, …)` o
   `require_gym_member(p_gym_id)`.
3. Llaves foráneas compuestas `(gym_id, …)` entre tablas del gym.
4. Datos personales (entrenos, nutrición, cuerpo, salud) son del usuario, sin `gym_id`. El gym solo ve lo que el socio
   comparte con su coach/nutriólogo de ese gym (vínculo `pro_links` con `gym_id`).
5. Prueba automática obligatoria por cada RPC: con el `gym_id` de otro gym debe responder FORBIDDEN.

## Fase 2: RPC de Mundo Fit que deben recibir `p_gym_id` (45)
appointment_pros, book_appointment, cancel_appointment, challenge_status, chat_mark_read, chat_messages_page,
chat_send, chat_threads, chat_unread_count, coach_create_invite, coach_delete_template, coach_list_clients,
coach_list_templates, coach_save_program, coach_save_template, current_user_is_admin, delete_my_account, gym_info,
gym_routines, my_appointments, my_plan_files, pro_accept_invite, pro_add_plan_file, pro_agenda, pro_book_for,
pro_client_health, pro_create_invite, pro_delete_plan_file, pro_end_link, pro_get_availability, pro_health_flags,
pro_list_clients, pro_plan_files, pro_set_availability, pro_status, pro_update_appointment, staff_delete_routine,
staff_list_members, staff_list_routines, staff_list_team, staff_order_routines, staff_save_routine,
staff_set_challenge, staff_set_member, staff_set_roles.
Después de la Fase 2, los roles del gym se borran de `user_roles` (quedan solo `admin` de LIRCA y `editor` de la
biblioteca ATHLETE).

## Al juntar ATHLETE con Mundo Fit (cuidado)
- **Fechas repetidas**: `20261120000100_athlete3_library` (ATHLETE) y `20261120000100_athlete3_chat` (Mundo Fit)
  tienen el mismo número. Las de ATHLETE se renumeran después de las de Mundo Fit.
- **Roles**: varias migraciones reescriben el `check` de `user_roles` con su propia lista. La lista final debe ser
  `admin, editor, nutritionist, coach, staff, owner` (o solo `admin, editor` tras la Fase 2).
- **Duplicados**: privacidad, ficha de salud y push ya existen en Mundo Fit; de ATHLETE solo entran biblioteca,
  versión completa (`entitlements`, con `source = 'gym_membership'` + `gym_id`) y lo híbrido que falte.

## Fase 3
- App: selector de "gym activo" (`my_gyms`), marca del gym desde `gyms.brand`, ATHLETE solo si no hay gym.
- Panel: cada gym entra a su panel con su `gym_id`; LIRCA ve la lista de gyms.
