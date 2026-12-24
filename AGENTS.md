# Reglas para trabajar en ATHLETE

Para personas y agentes. Si algo de `docs/` contradice este archivo, manda este archivo.

## Lo que nunca se hace

1. **No tocar la base de producción.** Nada de `supabase db push`, `db reset`, `migration repair` ni SQL directo sin la
   autorización de Gabo para ese cambio. **Mundo Fit usa la misma base**: lo que rompas aquí también lo rompe allá.
2. **No tocar el repo de Mundo Fit** ni cambiar funciones que su app ya usa de forma que dejen de responder igual.
3. **No subir llaves.** `.env`, `google-services.json`, `service_role`, `sb_secret_` y tokens no van en el código, en
   commits, en PR ni en el chat. En la app y los paneles solo va la llave publicable (`sb_publishable_`).
4. **No mostrar datos inventados como reales.** Lo de ejemplo lleva la etiqueta "Demostración" o "Ejemplo".
5. **No borrar datos de usuarios de verdad.** El borrado es lógico y los chats se conservan 6 meses (retención legal).
6. **No hacer push a `main` ni a `dev`**, ni `--force`, `reset --hard` o reescribir historial. Todo entra por PR.
7. **No vender por fuera dentro de la app.** Apple y Google rechazan textos como "paga en recepción", enlaces a otro
   método de pago o códigos que desbloquean funciones. Texto permitido: "Incluida con tu membresía".

Un agente **no** hace push, merge, publicación ni migraciones remotas salvo que su persona se lo pida en ese momento.

## Antes de entregar

```bash
npm test                                         # contratos, dominio, datos y app
npx tsc --noEmit -p frontend/mobile              # tipos de la app
cd frontend/panel-gyms && npm test && npm run build        # si tocaste ese panel
cd frontend/panel-gimnasio && npm test && npm run build    # si tocaste ese panel
```

GitHub revisa la app y la seguridad, pero **no** los paneles ni la base: esas pruebas córrelas tú.

- Cada función nueva lleva su prueba. No se quita ni se salta una prueba para que pase.
- Prueba en modo claro y oscuro, sin sesión, sin internet y con un socio de gimnasio.
- En el PR di qué cambió, cómo probarlo y si necesita base de datos o build nuevo.

## Estilo

- Textos en español de México, cortos y claros. Nada de tecnicismos en pantalla.
- Commits en español: `feat(app): …`, `fix(panel): …`, `chore(db): …`.
- Colores desde `@/theme/colors` y estilos con `themed(...)`; no escribas colores a mano.
- Las reglas y los cálculos van en `shared/domain`, no dentro de una pantalla.
- La app guarda primero en el teléfono y sincroniza después. No la hagas depender de internet para entrenar.
- Pide permiso antes de agregar una dependencia. Si es nativa, obliga a hacer build nuevo.
- Marcas y figuras: solo material propio de LIRCA o con licencia.

## Base de datos

Todo vive en el esquema `athlete3` (lo privado, en `athlete3_private`) y se usa por funciones RPC.

1. Crea `backend/supabase/migrations/AAAAMMDDHHMMSS_athlete3_<tema>.sql`. **Nunca edites una migración ya aplicada**;
   haz otra.
2. Toda función nueva lleva `security definer`, `set search_path = ''`, valida quién llama con `auth.uid()` y quita el
   permiso a `public` y `anon`. Toda tabla nueva lleva RLS activado y forzado.
3. Las funciones de un gimnasio reciben `p_gym_id` y comprueban que la persona pertenezca a **ese** gimnasio.
4. Escribe su prueba en `backend/supabase/tests/db/`, incluido el caso de otro gimnasio que intenta entrar.
5. Pruébala en tu computadora ([guía](docs/architecture/testing.md)) y corre la prueba de aislamiento.
6. En el PR incluye el SQL para revertirla. Gabo decide cuándo se aplica.

Si cambias el catálogo de ejercicios: edita `catalog-data.ts`, sube `CATALOG_VERSION` y genera la migración con
`node --experimental-strip-types scripts/catalog-sql.ts`.

## Planes y acceso

- La versión completa la decide el servidor (`my_entitlement`): suscripción, membresía de gimnasio, cortesía o prueba.
  La app solo la muestra; no la calcules en el teléfono.
- A un socio de gimnasio no se le ofrece la prueba ni se le cobra.
- Planes: Gratis, Pro ($84 al mes o $1,000 al año) y Olímpico ($179 o $1,800). Nombres, precios y límites viven en
  `frontend/mobile/src/plan/fullVersion.ts`; no los repitas en las pantallas.
- Prueba, cortesía y membresía de gimnasio dan Olímpico.

## Publicar (solo Gabo)

**1. Unir `dev` a `main`**
```bash
gh pr create --base main --head dev --title "…" --body "…"
gh pr checks --watch
gh pr merge --merge && git fetch origin && git push origin refs/remotes/origin/main:refs/heads/dev && git pull
```

**2. App.** ¿Cambió solo código, textos o imágenes? Basta una actualización; se abre y cierra la app dos veces:
```bash
cd frontend/mobile
npx eas-cli@latest update --channel production --environment production --message "Qué cambió"
```
¿Se agregó un módulo nativo o cambió `app.json`, `app.config.js` o `plugins/`? Hace falta build nuevo:
```bash
npx eas-cli@latest build --platform all --profile production
npx eas-cli@latest submit --platform ios --latest
```

**3. Base de datos.** Con respaldo y SQL para revertir. Se aplica **antes** que la app que la necesita, y el nombre del
archivo debe llevar la misma versión que quedó en Supabase.

**4. Panel de LIRCA.** Se compila `frontend/panel-gyms` con `VITE_USE_MOCK_API=false` y sus llaves publicables, y el
contenido de `dist/` se copia a `athlete/` en el repo `Panel_LIRCA`. Al unir ahí a `main`, Hostinger lo publica solo.

**5. Panel del gimnasio.** Todavía no está publicado.

## Pendientes conocidos

- `backend/supabase/tests/db/stats.test.ts` ya fallaba el 22-dic-2026. No lo causó tu cambio.
- `src/challenge/ChallengeCard.tsx` (reto en Inicio) está hecho pero ninguna pantalla lo muestra. No lo borres: falta
  decidir dónde va.
- Pagos dentro de la app (RevenueCat): sin empezar; dependen de los contratos de Apple y Google.
- Relojes inteligentes y videos de ejercicios: después del lanzamiento.
