import pg from 'pg'; import fs from 'fs';
const [,, ...dirs] = process.argv;
const admin = new pg.Client('postgresql://postgres:postgres@127.0.0.1:54329/postgres'); await admin.connect();
await admin.query('drop database if exists athlete3_test with (force)'); await admin.query('create database athlete3_test'); await admin.end();
const c = new pg.Client('postgresql://postgres:postgres@127.0.0.1:54329/athlete3_test'); await c.connect();
await c.query(fs.readFileSync(process.env.HOME + '/mft/backend/supabase/tests/harness/supabase_auth_stub.sql', 'utf8'));
for (const d of dirs) for (const f of fs.readdirSync(d).filter((f) => f.endsWith('.sql')).sort()) {
  try { await c.query(fs.readFileSync(d + '/' + f, 'utf8')); } catch (e) { console.log('FAIL', f, e.message); process.exit(1); }
}
console.log('OK'); await c.end();
