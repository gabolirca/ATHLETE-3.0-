// Falla si hay dependencias con vulnerabilidades altas o críticas, salvo las excepciones revisadas de abajo.
// Cada excepción dice por qué se acepta y cuándo vence: al vencer, la revisión vuelve a fallar para revisarla.
// Uso: node scripts/revisar-dependencias.mjs
import { spawnSync } from 'node:child_process';

const EXCEPCIONES = {
  'GHSA-rwwr-mcmf-whxp': { vence: '2027-03-31', motivo: 'plist: solo lo usa Expo al compilar, con archivos nuestros. Se corrige al actualizar Expo.' },
  'GHSA-42h4-gpjh-8xhf': { vence: '2027-03-31', motivo: 'domutils (react-native-svg): procesa SVG con CSS; la app no carga SVG externos.' },
  'GHSA-67qx-9g9r-35qr': { vence: '2027-03-31', motivo: 'domutils (react-native-svg): igual que la anterior.' },
};

const { stdout } = spawnSync('npm', ['audit', '--omit=dev', '--json'], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
let datos;
try { datos = JSON.parse(stdout); } catch { datos = null; }
if (!datos?.vulnerabilities) { console.error('npm audit no respondió bien; no se pudo revisar.'); process.exit(2); }

const hoy = new Date().toISOString().slice(0, 10);
const vistos = new Set();
let graves = 0;
for (const [paquete, v] of Object.entries(datos.vulnerabilities)) {
  for (const a of v.via) {
    if (typeof a !== 'object' || !['high', 'critical'].includes(a.severity)) continue;
    const id = a.url.split('/').pop();
    if (vistos.has(id)) continue;
    vistos.add(id);
    const ex = EXCEPCIONES[id];
    if (ex && hoy <= ex.vence) { console.log(`ACEPTADA hasta ${ex.vence} · ${paquete} · ${id} · ${ex.motivo}`); continue; }
    graves++;
    console.log(`${ex ? 'EXCEPCIÓN VENCIDA' : 'POR ARREGLAR'} · ${a.severity} · ${paquete} ${a.range} · ${a.title} · ${a.url}`);
  }
}
console.log(graves ? `\n${graves} por arreglar.` : '\nSin fallas altas o críticas pendientes.');
process.exit(graves ? 1 : 0);
