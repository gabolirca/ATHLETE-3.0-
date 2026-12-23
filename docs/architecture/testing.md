# Cómo ejecutar las pruebas localmente

Requisitos: Node ≥ 22 (usa `node:sqlite`), npm 10, PostgreSQL 16+ (`brew install postgresql@16`).
Opcional: Docker + Supabase CLI para validar contra el stack real.

## 1. Pruebas sin base de datos (contratos, dominio, datos)

```sh
npm install
npm run typecheck
npm test            # contracts + domain + data (unitarias, SQLite real en archivos temporales)
```

## 2. Pruebas de base de datos e integración (Postgres local)

Levantar un Postgres 16 desechable (solo TCP en 127.0.0.1:54329; nunca remoto) y ejecutar:

```sh
backend/supabase/tests/harness/local-postgres.sh start          # crea .pgdata/ si no existe (ignorado por git) y arranca
DATABASE_URL=postgresql://postgres@127.0.0.1:54329/postgres npm run test:db
backend/supabase/tests/harness/local-postgres.sh stop
```

`npm run test:db` hace tres cosas en orden:
1. `db:reset`: recrea la base `athlete3_test`, aplica el stub de `auth` y **todas** las migraciones de
   `backend/supabase/migrations/`.
2. `backend/supabase/tests/db/*`.
3. `shared/data/test/integration/*` (conectadas a `athlete3_test` vía `TEST_DATABASE_URL`, que por
   defecto es `postgresql://postgres@127.0.0.1:54329/athlete3_test`).

Variables opcionales del script: `ATHLETE_PGDATA` (directorio de datos), `ATHLETE_PGPORT`, `PG_BIN`. El script nunca
borra el clúster.

- `backend/supabase/tests/db/*` — seguridad de catálogo, RLS, aislamiento entre dos usuarios, anon, roles, validación,
  idempotencia, conflictos, tombstones, pull incremental, reglas de sesión, historial y límites de frecuencia.
- `shared/data/test/integration/*` — criterio de aceptación offline-first de extremo a extremo (SQLite ↔ Postgres),
  conflictos entre dispositivos, paridad de columnas y de fecha local, y ciclo de entrenamiento completo
  (rutina → sesión → series con RIR → sync → segundo dispositivo) en `training-cycle.test.ts`; y en
  `offline-identity.test.ts`: catálogo incluido = catálogo del servidor, identidad local → adopción de cuenta → sync sin
  rechazos, e importación de la capa anterior → sync sin rechazos.
- `shared/data/test/unit/{encrypted-database,open-athlete-data,active-store}.test.ts` usan un SQLCipher **simulado**
  sobre `node:sqlite` real (`FakeCipherDatabase` en `test/support.ts`): reproduce "clave incorrecta → file is not a
  database" y la adopción de clave en la primera escritura, pero **no** cifra el archivo. El cifrado real se valida en el
  simulador iOS.

`reset-local-db.sh` y las pruebas **se niegan a ejecutarse** si la URL no es local.


## 3. Contra el stack real de Supabase (cuando haya Docker)

```sh
supabase start                       # aplica backend/supabase/migrations al Postgres local del stack
TEST_DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres \
  npm run test -w @athlete/supabase-tests && \
TEST_DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres \
  npm run test:integration -w @athlete/data
```
(No ejecutar `db:reset` contra el stack: el stub de auth es solo para Postgres sin Supabase.)

## 4. Falla conocida

`db/stats.test.ts` ya fallaba con `ATHLETE:FORBIDDEN` el 22-dic-2026 (pendiente de revisar); no lo causó tu cambio.
Cualquier otra falla sí hay que arreglarla.

## 5. Aislamiento entre gimnasios

Sobre una base recién creada: `cd backend/supabase/tests && npm run db:reset && node multi-gym/correr.mjs`.
Córrela siempre que cambies una función que reciba `p_gym_id`.
