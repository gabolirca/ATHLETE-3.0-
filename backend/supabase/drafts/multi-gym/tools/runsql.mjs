import pg from 'pg'; import fs from 'fs';
const c = new pg.Client('postgresql://postgres:postgres@127.0.0.1:54329/athlete3_test'); await c.connect();
let fails = 0;
for (const stmt of fs.readFileSync(process.argv[2], 'utf8').split(/\n-- ##\n/)) {
  const head = stmt.split('\n')[0]; const sql = stmt.split('\n').filter((l) => !l.startsWith('--')).join('\n') || 'select 1';
  const expect = /espera: (.*)\)/.exec(head)?.[1] ?? '';
  try { const r = await c.query(sql); const out = JSON.stringify(r.rows).slice(0, 160);
    if (/FORBIDDEN|ERR|VALIDATION|permiso/.test(expect)) { fails++; console.log('✗', head, '=>', out); } else if (head.startsWith('--')) console.log('✓', head, '=>', out); }
  catch (e) { if (head.startsWith('--') && !/FORBIDDEN|ERR|VALIDATION|permiso/.test(expect)) { fails++; console.log('✗', head, '=> ERR', e.message); } else if (head.startsWith('--')) console.log('✓', head, '=> ERR', e.message.slice(0, 70)); }
}
console.log(fails ? `FALLAS: ${fails}` : 'TODO BIEN'); await c.end();
