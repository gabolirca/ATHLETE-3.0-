# ATHLETE multi-gimnasio · migraciones (NO aplicar a producción todavía)

Una sola base (proyecto de Supabase de Mundo Fit). Mundo Fit queda como un gym más (oculto en ATHLETE); ATHLETE es
la app para los demás gyms y para usuarios individuales. Contrato para las apps: `docs/agentes/contrato-base.md`.

## Migraciones (se aplican DESPUÉS de las 42 de Mundo Fit, en este orden)
1. `20261219000100_athlete3_gyms_schema.sql` — `gyms`, `gym_staff` (por sede), solicitudes de alta, decisión de historial,
   `gym_id` en las 14 tablas del gym y en el chat, llaves compuestas, contexto del gym (`use_gym`, `context_gyms`).
2. `20261219000200_athlete3_gyms_security.sql` — rol `athlete3_gym_exec` y reglas: las funciones del gym solo ven filas
   de los gyms de la llamada aunque una consulta olvide filtrar.
3. `20261219000300_athlete3_gyms_functions.sql` — **generado** con `tools/gen.py`: las 59 funciones del gym de Mundo
   Fit con `p_gym_id` opcional (sin él, la app de Mundo Fit funciona igual).
4. `20261219000400_athlete3_gyms_helpers.sql` — roles por gym, membresía con gracia por gym, estadísticas y caché por
   gym, avisos diarios por gym (los de Mundo Fit con el mismo texto que hoy).
5. `20261219000500_athlete3_gyms_api.sql` — nuevas: unirme a un gym, estado de membresía, historial de Mundo Fit,
   solicitudes y bajas (recepción), sedes/membresías/marca/gracia (dueño), alta de gyms (LIRCA).

## Pruebas (Postgres 17 local, igual al de Supabase)
- **Las 137 pruebas de base de Mundo Fit pasan** con estas migraciones encima (sin ellas también: 137).
- `test_multigym.sql` con Mundo Fit, Power Strength y Power Milk: cada gym solo ve lo suyo, el dueño de uno no toca otro,
  coach y chat por gym, recepción no lee tablas directo, gracia de 5 días (PS) y 7 (Mundo Fit), baja, historial.
- Cómo correrlas: `tools/withpg.sh` arranca un Postgres local; `tools/reset.mjs <migraciones MF> <estas>` crea la base;
  `tools/runsql.mjs test_multigym.sql` corre las pruebas; las de Mundo Fit con `npx vitest run` en su carpeta de tests.

## Al aplicar en producción (cuando Apple apruebe)
1. Respaldo completo de la base.
2. Aplicar las 5 en orden. Revisar con la app de Mundo Fit: entrar, entrenar, chat, citas, panel de recepción.
3. Las migraciones de ATHLETE (`backend/supabase/migrations`: biblioteca, versión completa, etc.) se renumeran después
   de estas; privacidad, salud y push ya existen en Mundo Fit y no se duplican.

## Pendientes conocidos
- Recepción por sede (`gym_staff.branch_slug`): ya existe el dato; falta que las listas de recepción filtren por sede.
- `coach_comments.gym_id`: se dejó fuera para no cambiar lo que sincroniza la app de Mundo Fit.
- La app ATHLETE debe registrar cuentas con `app = 'athlete'` (ver contrato).

## Aplicado a producción (2026-12-18)
Proyecto `hdmtawljiwqsccxfungr`, con respaldo previo en `~/Proyectos/GYM/respaldos/base-de-datos/` (migraciones originales en `respaldos/migraciones/`). Diagramas: `docs/architecture/athlete-multigym*.dbml`.
En el historial de Supabase quedó así: `athlete3_gyms_schema`, `athlete3_gyms_security`, `athlete3_gyms_exec_create_grant`,
`athlete3_gyms_functions_1..4` (la parte 3 partida en 4), `athlete3_gyms_helpers`, `athlete3_gyms_api`.
Ajustes que pidió Supabase (ya están en estos archivos):
- `postgres` no puede ceder el esquema `auth`: el rol del gym usa `athlete3_private.uid()` y la vista `athlete3_private.auth_users`.
- Para cambiar el dueño de una función, el rol necesita CREATE en el esquema; se da en la parte 2 y se quita al final de la parte 3.
Verificado: 177 funciones idénticas a local (cuerpo y dueño), MF 137/137 en local con auth cerrado como en Supabase,
pruebas en producción como dueño, coach y socio (con rollback) y conteos de filas iguales al respaldo.
