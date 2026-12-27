# ATHLETE

App de entrenamiento para iOS y Android, con o sin gimnasio, hecha por **LIRCA**. Un gimnasio también puede entrar a
ATHLETE con su marca, sus socios, su coach y su nutriólogo, sin ver nada de los demás.

> **¿Vas a cambiar algo?** Lee [`AGENTS.md`](AGENTS.md). Son las reglas para personas y para agentes (Claude, Codex,
> Antigravity, Cursor). Lo más importante: la base de datos es la misma que usa Mundo Fit, así que un error ahí
> afecta a los dos.

## Qué hay aquí

| Carpeta | Qué es | Quién lo usa |
|---|---|---|
| `frontend/mobile` | La app (Expo + React Native) | Usuarios y socios |
| `frontend/panel-gyms` | Panel de LIRCA: usuarios, gimnasios, cobro mensual, códigos y avisos | Nosotros |
| `frontend/panel-gimnasio` | Panel de cada gimnasio: socios, rutinas, agenda, nutrición y su marca | Dueño, recepción, coach y nutriólogo |
| `shared/domain` | Cálculos y reglas sin pantalla: niveles, racha, récords, forma griega | App y paneles |
| `shared/data` | Guardado en el teléfono y sincronización | App |
| `shared/contracts` | Tipos y validaciones | App y `shared/data` |
| `backend/supabase` | Migraciones, funciones del servidor, correos y pruebas de la base | Todos |
| `docs` | Decisiones, arquitectura y contrato de la base | Equipo |

## Empezar

Necesitas **Node 22 o más**. Para la app en iPhone, también una Mac con Xcode.

```bash
git clone https://github.com/gabolirca/ATHLETE-3.0-.git
cd ATHLETE-3.0-
git switch dev
npm install
npm test
```

**App.** Copia `frontend/mobile/.env.example` como `.env` y pide los valores a Gabo. Sin `.env` funciona en modo local,
sin cuentas. No sirve Expo Go: usa módulos nativos.
```bash
cd frontend/mobile
npx expo run:ios        # o: npx expo run:android
```

**Panel de LIRCA.** Sin `.env` abre con datos de ejemplo.
```bash
cd frontend/panel-gyms && npm install && npm run dev
```

**Panel del gimnasio.** Con `VITE_DEMO=true` abre con un gimnasio inventado.
```bash
cd frontend/panel-gimnasio && npm install && VITE_DEMO=true npm run dev
```

## ¿Dónde cambio…?

| Quiero cambiar | Ve a |
|---|---|
| Una pantalla de la app | `frontend/mobile/app/` (cada archivo es una ruta) |
| Las 4 pestañas | `frontend/mobile/app/(tabs)/` |
| Colores y letras | `frontend/mobile/src/theme/` |
| Qué trae el plan gratuito y la prueba de 7 días | `frontend/mobile/src/plan/` |
| Niveles (Mortal, Espartano, Héroe…) | `shared/domain/src/athleteLevels.ts` |
| Forma griega y duelo | `shared/domain/src/greekForm.ts` y `frontend/mobile/src/greek/` |
| Ejercicios del catálogo | `shared/data/src/catalog/catalog-data.ts` (lleva migración, ver `AGENTS.md`) |
| Programas híbridos | `shared/domain/src/templates/` |
| Notificaciones | `frontend/mobile/src/notifications/` y `backend/supabase/functions/enviar-avisos` |
| Compras y planes | `frontend/mobile/src/purchases/`, `frontend/mobile/app/plan.tsx` y `backend/supabase/functions/suscripciones` |
| Comida por foto | `backend/supabase/functions/analizar-comida` |
| Cobro a gimnasios | `frontend/panel-gyms/src/pages/BillingCut.tsx` |

## Cómo se sube un cambio

1. Sal de `dev` con una rama corta: `git switch dev && git pull && git switch -c feat/mi-cambio`.
2. Haz el cambio con su prueba y corre `npm test`.
3. `git push -u origin feat/mi-cambio` y abre un PR **hacia `dev`**.
4. GitHub corre las pruebas y la revisión de seguridad. Tiene que quedar en verde.
5. Gabo revisa, une a `dev` y luego a `main`. La rama se borra.

Solo Gabo publica: `main`, base de datos, tiendas y paneles. Los pasos están en [`AGENTS.md`](AGENTS.md#publicar-solo-gabo).

## Más información

- [`AGENTS.md`](AGENTS.md): reglas, comandos y publicación.
- [`docs/agentes/contrato-base.md`](docs/agentes/contrato-base.md): funciones de la base que usan la app y los paneles.
- [`docs/architecture/testing.md`](docs/architecture/testing.md): pruebas de la base en tu computadora.
- [`docs/decisions`](docs/decisions): por qué está hecho así.
