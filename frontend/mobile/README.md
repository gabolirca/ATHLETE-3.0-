# App ATHLETE

Expo + React Native + Expo Router. Cómo arrancarla está en el [README principal](../../README.md); las reglas, en
[`AGENTS.md`](../../AGENTS.md).

| Carpeta | Qué hay |
|---|---|
| `app/` | Pantallas. La ruta es el nombre del archivo |
| `src/<tema>/` | Componentes y lógica de cada tema: `greek`, `plan`, `workout`, `nutrition`, `gym`, `chat`… |
| `src/components/`, `src/theme/` | Piezas comunes, colores y letras |
| `src/data/` | Repositorio local; las pantallas leen y guardan por aquí |
| `src/account/` | Sesión, inicio con Apple y Google, y llamadas al servidor (`rpc.ts`) |
| `assets/` | Imágenes, letras y sonidos |
| `plugins/` | Ajustes nativos; cambiarlos obliga a hacer build nuevo |
