# Agentes · ATHLETE multi-gimnasio

El encargo completo (decisiones, reglas, tareas de Antigravity y Codex, contrato provisional de la base) está en el
proyecto de Claude: `encargo-agentes-multigym-2026-12-18.md`. Resumen de reglas:

- Partir de `feat/multi-gym-esqueleto`. Ramas: `feat/panel-multigym` (Antigravity), `feat/app-modo-gym` (Codex).
- Prohibido tocar `backend/supabase/migrations/`, `backend/supabase/drafts/` y el repo de Mundo Fit (solo leerlo).
- Lo que falte de la base va en `docs/agentes/pendientes-base.md`; la base la hace Claude.
- Trabajar con datos falsos hasta que exista `docs/agentes/contrato-base.md`.
- Sin llaves en el código; español; modo claro y oscuro; pruebas y `tsc` limpios.
- No hacer push ni merge: Gabo revisa, prueba en local y publica.
