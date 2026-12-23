# Ambientes

| Ambiente | Qué es | Para qué |
|---|---|---|
| local | Postgres en tu computadora ([guía](testing.md)) o `supabase start` con Docker | Migraciones y pruebas |
| producción | Proyecto de Supabase de ATHLETE, **compartido con Mundo Fit** | Usuarios reales |

No hay ambiente intermedio: lo que se conecta con el `.env` real toca datos reales. Para probar pantallas usa el modo
local de la app o los modos de demostración de los paneles (ver `README.md`).

`backend/supabase/config.toml` solo afecta al Postgres local. Los ajustes de Auth y de esquemas expuestos de producción
se cambian en el panel de Supabase, y solo Gabo.

Prohibido sin su autorización: `supabase db push`, `migration repair` y `db reset` en el proyecto remoto.
