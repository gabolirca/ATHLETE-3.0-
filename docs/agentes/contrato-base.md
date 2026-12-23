# Contrato de la base · ATHLETE multi-gimnasio

Generado el 19-dic-2026. Lo que se agregó después (duelos, avisos, códigos, cobro a gimnasios) está en `backend/supabase/migrations/`, que manda si hay diferencia.
Se llaman con `supabase.rpc('nombre', { ...params })` (esquema `athlete3`). Para cambiar la base, sigue la sección "Base de datos" de `AGENTS.md`.

## Reglas
- Las funciones del gym reciben **`p_gym_id`** (opcional). La app ATHLETE y el panel multi-gym **siempre lo mandan**. Sin él (app de Mundo Fit) se usa el gym del usuario.
- Si la persona no pertenece a ese gym o no tiene el rol: error con `ATHLETE:FORBIDDEN`. Otros: `ATHLETE:NOT_FOUND`, `ATHLETE:VALIDATION_FAILED`, `ATHLETE:RATE_LIMITED`, `ATHLETE:CONFLICT`, `ATHLETE:INVALID_STATE`.
- Estado de membresía (`my_gym_status`, `my_gyms[].membership`): `state` = `active` | `grace` (con `graceDaysLeft`) | `expired` | `pending` | `none`.
- La marca del gym viene en `gym_info().gym.brand` y `my_gyms()[].brand` (objeto libre: `logoUrl`, `colors`, `phrase`, `instagram`, `ads`…).
- **ATHLETE al registrar una cuenta** debe mandar `options.data.app = 'athlete'` en `signUp` (así Mundo Fit no la ve en sus búsquedas ni le manda avisos).
- Historial: si `history_origin_status().needsChoice` es true, mostrar la pantalla "Traer mi historial / Empezar de cero" y llamar `choose_history('import'|'fresh', '<versión del aviso>')`. Con `fresh`, mostrar solo desde `startDate`.

## App ATHLETE · gimnasios y alta

| Función | Parámetros | Regresa |
|---|---|---|
| `cancel_gym_join` | `p_gym_id uuid` | `jsonb` |
| `my_gym_status` | `p_gym_id uuid` | `jsonb` |
| `my_gyms` | `—` | `jsonb` |
| `public_gyms` | `p_query text` | `jsonb` |
| `request_gym_join` | `p_gym_id uuid` | `jsonb` |

## App ATHLETE · historial de Mundo Fit

| Función | Parámetros | Regresa |
|---|---|---|
| `choose_history` | `p_choice text, p_privacy_version text` | `jsonb` |
| `history_origin_status` | `—` | `jsonb` |

## Gym (socio)

| Función | Parámetros | Regresa |
|---|---|---|
| `appointment_pros` | `p_gym_id uuid` | `jsonb` |
| `appointment_slots` | `p_pro uuid, p_from date, p_days integer, p_gym_id uuid` | `jsonb` |
| `book_appointment` | `p_pro uuid, p_starts_at timestamp with time zone, p_note text, p_gym_id uuid` | `jsonb` |
| `cancel_appointment` | `p_id uuid, p_gym_id uuid` | `jsonb` |
| `challenge_status` | `p_today date, p_gym_id uuid` | `jsonb` |
| `gym_info` | `p_gym_id uuid` | `jsonb` |
| `gym_routines` | `p_gym_id uuid` | `jsonb` |
| `my_appointments` | `p_gym_id uuid` | `jsonb` |
| `my_plan_files` | `p_gym_id uuid` | `jsonb` |
| `pro_accept_invite` | `p_code text, p_gym_id uuid` | `jsonb` |
| `pro_end_link` | `p_link_id uuid, p_gym_id uuid` | `void` |
| `pro_status` | `p_gym_id uuid` | `jsonb` |

## Chat

| Función | Parámetros | Regresa |
|---|---|---|
| `chat_mark_read` | `p_link_id uuid, p_gym_id uuid` | `integer` |
| `chat_messages_page` | `p_link_id uuid, p_before timestamp with time zone, p_limit integer, p_gym_id uuid` | `jsonb` |
| `chat_send` | `p_link_id uuid, p_body text, p_gym_id uuid` | `jsonb` |
| `chat_threads` | `p_gym_id uuid` | `jsonb` |
| `chat_unread_count` | `p_gym_id uuid` | `integer` |

## Recepción (panel)

| Función | Parámetros | Regresa |
|---|---|---|
| `staff_delete_routine` | `p_id uuid, p_gym_id uuid` | `boolean` |
| `staff_end_member` | `p_gym_id uuid, p_user_id uuid` | `boolean` |
| `staff_find_member` | `p_email text, p_gym_id uuid` | `jsonb` |
| `staff_list_members` | `p_filter text, p_branch text, p_gym_id uuid` | `jsonb` |
| `staff_list_routines` | `p_gym_id uuid` | `jsonb` |
| `staff_list_team` | `p_gym_id uuid` | `jsonb` |
| `staff_order_routines` | `p_ids uuid[], p_gym_id uuid` | `boolean` |
| `staff_pending_requests` | `p_gym_id uuid` | `jsonb` |
| `staff_reject_request` | `p_gym_id uuid, p_user_id uuid` | `boolean` |
| `staff_save_routine` | `p_routine jsonb, p_gym_id uuid` | `jsonb` |
| `staff_search_people` | `p_query text, p_gym_id uuid` | `jsonb` |
| `staff_set_challenge` | `p_month date, p_goal integer, p_title text, p_detail text, p_gym_id uuid` | `jsonb` |
| `staff_set_member` | `p_user_id uuid, p_branch_slug text, p_plan_slug text, p_valid_until date, p_app_full boolean, p_gym_id uuid` | `jsonb` |
| `staff_set_roles` | `p_user_id uuid, p_roles text[], p_gym_id uuid` | `jsonb` |

## Dueño (panel)

| Función | Parámetros | Regresa |
|---|---|---|
| `owner_save_branch` | `p_gym_id uuid, p_slug text, p_name text, p_address text, p_hours jsonb, p_instagram_url text, p_active boolean` | `jsonb` |
| `owner_save_brand` | `p_gym_id uuid, p_brand jsonb, p_privacy_url text, p_city text` | `jsonb` |
| `owner_save_plan` | `p_gym_id uuid, p_slug text, p_name text, p_price_mxn numeric, p_all_branches boolean, p_includes_app_full boolean, p_active boolean` | `jsonb` |
| `owner_set_grace_days` | `p_gym_id uuid, p_days integer` | `integer` |

## Coach (panel)

| Función | Parámetros | Regresa |
|---|---|---|
| `coach_add_comment` | `p_client_id uuid, p_target_type text, p_target_id uuid, p_body text, p_gym_id uuid` | `jsonb` |
| `coach_assign_plan` | `p_client_id uuid, p_plan_id uuid, p_gym_id uuid` | `jsonb` |
| `coach_assign_program` | `p_client_id uuid, p_program jsonb, p_gym_id uuid` | `jsonb` |
| `coach_assign_routine` | `p_client_id uuid, p_routine jsonb, p_gym_id uuid` | `jsonb` |
| `coach_client_summary` | `p_client_id uuid, p_days integer, p_gym_id uuid` | `jsonb` |
| `coach_create_invite` | `p_gym_id uuid` | `jsonb` |
| `coach_delete_comment` | `p_comment_id uuid, p_gym_id uuid` | `void` |
| `coach_delete_template` | `p_id uuid, p_gym_id uuid` | `boolean` |
| `coach_list_client_plans` | `p_client_id uuid, p_gym_id uuid` | `jsonb` |
| `coach_list_clients` | `p_gym_id uuid` | `jsonb` |
| `coach_list_comments` | `p_client_id uuid, p_gym_id uuid` | `jsonb` |
| `coach_list_templates` | `p_gym_id uuid` | `jsonb` |
| `coach_remove_plan` | `p_client_id uuid, p_plan_id uuid, p_gym_id uuid` | `void` |
| `coach_save_program` | `p_id uuid, p_program jsonb, p_gym_id uuid` | `jsonb` |
| `coach_save_template` | `p_template jsonb, p_gym_id uuid` | `jsonb` |

## Nutriólogo (panel)

| Función | Parámetros | Regresa |
|---|---|---|
| `pro_add_plan_file` | `p_client_id uuid, p_path text, p_title text, p_effective_from date, p_size integer, p_gym_id uuid` | `jsonb` |
| `pro_agenda` | `p_from date, p_to date, p_gym_id uuid` | `jsonb` |
| `pro_assign_plan` | `p_client_id uuid, p_plan jsonb, p_gym_id uuid` | `jsonb` |
| `pro_book_for` | `p_client_id uuid, p_starts_at timestamp with time zone, p_minutes integer, p_branch text, p_gym_id uuid` | `jsonb` |
| `pro_client_health` | `p_client_id uuid, p_gym_id uuid` | `jsonb` |
| `pro_create_invite` | `p_gym_id uuid` | `jsonb` |
| `pro_delete_plan_file` | `p_id uuid, p_gym_id uuid` | `text` |
| `pro_get_availability` | `p_gym_id uuid` | `jsonb` |
| `pro_get_client_plan` | `p_client_id uuid, p_gym_id uuid` | `jsonb` |
| `pro_health_flags` | `p_gym_id uuid` | `jsonb` |
| `pro_list_clients` | `p_gym_id uuid` | `jsonb` |
| `pro_plan_files` | `p_client_id uuid, p_gym_id uuid` | `jsonb` |
| `pro_set_availability` | `p_rules jsonb, p_gym_id uuid` | `jsonb` |
| `pro_update_appointment` | `p_id uuid, p_status text, p_minutes integer, p_pro_note text, p_gym_id uuid` | `jsonb` |

## Estadísticas (panel)

| Función | Parámetros | Regresa |
|---|---|---|
| `gym_live` | `p_now timestamp with time zone, p_gym_id uuid` | `jsonb` |
| `panel_stats` | `p_days integer, p_branch text, p_today date, p_gym_id uuid` | `jsonb` |

## LIRCA (plataforma)

| Función | Parámetros | Regresa |
|---|---|---|
| `platform_create_gym` | `p_slug text, p_name text, p_owner_email text, p_city text` | `uuid` |
| `platform_list_gyms` | `—` | `jsonb` |

## Resto (cuenta, sincronización, catálogo, nutrición, privacidad, push): sin cambios, no llevan gym

`accept_privacy`, `avatars_of`, `catalog_snapshot`, `clear_my_avatar`, `consume_food_photo_quota`, `current_user_is_admin`, `delete_my_account`, `ensure_profile`, `my_health`, `privacy_status`, `push_kick`, `register_push_token`, `request_account_deletion`, `save_my_health`, `send_test_push`, `set_my_avatar`, `sync_pull`, `sync_push`, `unregister_push_token`
