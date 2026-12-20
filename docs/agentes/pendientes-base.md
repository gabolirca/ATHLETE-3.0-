# Pendientes de la base (los atiende Claude)

- **Panel multi-gym (`frontend/panel-gyms`)**:
  - `panel_stats(p_gym_id)`: devolver sesiones de hoy/ayer, horas pico (`peakHours`), socios activos, por vencer, en gracia y vencidos.
  - `staff_set_member(p_gym_id, ...)`: confirmar que al dar de alta a un socio con solicitud pendiente (`staff_pending_requests`) se marque/elimine la solicitud pendiente automáticamente.
  - `staff_set_roles(p_gym_id, ...)`: soportar alcance por sede (`p_all_branches`, `p_branch_slugs`) además de los roles (`staff`, `coach`, `nutritionist`).
  - `pro_save_health(p_gym_id, p_client_id, p_note)`: guardar notas de salud del nutriólogo con aislamiento estricto (ni recepción ni dueño pueden leerlas).
  - `library_list_routines()` / `library_save_routine(p_routine)`: confirmar nombres/firma de RPC para la sección integrada de Biblioteca ATHLETE.
