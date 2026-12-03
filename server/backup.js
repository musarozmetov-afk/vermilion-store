// Ежедневные резервные копии базы и загруженных фото. Хранятся последние 14.
import fs from 'node:fs';
import path from 'node:path';
import { env, DATA } from './env.js';
import { db } from './db.js';

export const BACKUPS = env.BACKUP_DIR || path.join(DATA, 'backups');
const KEEP = 14;
const NAME = /^store-\d{4}-\d\d-\d\d(-\d{6})?\.db$/;
const pad = (n) => String(n).padStart(2, '0');
const day = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export function listBackups() {
  if (!fs.existsSync(BACKUPS)) return [];
  return fs.readdirSync(BACKUPS).filter(f => NAME.test(f))
    .map(name => { const s = fs.statSync(path.join(BACKUPS, name)); return { name, size: s.size, created: s.mtimeMs }; })
    .sort((a, b) => b.created - a.created);
}

export function makeBackup(manual = false) {
  fs.mkdirSync(BACKUPS, { recursive: true });
  const now = new Date();
  const name = `store-${day(now)}${manual ? `-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}` : ''}.db`;
  const target = path.join(BACKUPS, name), temp = `${target}.tmp`;
  fs.rmSync(temp, { force: true });
  // VACUUM INTO делает целостную копию даже во время работы сайта.
  db.prepare('VACUUM INTO ?').run(temp);
  fs.renameSync(temp, target);
  fs.cpSync(path.join(DATA, 'uploads'), path.join(BACKUPS, 'uploads'), { recursive: true });
  for (const old of listBackups().slice(KEEP)) fs.rmSync(path.join(BACKUPS, old.name), { force: true });
  return name;
}

export function scheduleBackups() {
  const check = () => {
    try { if (!fs.existsSync(path.join(BACKUPS, `store-${day(new Date())}.db`))) makeBackup(); }
    catch (e) { console.error('Резервная копия не создана:', e.message); }
  };
  check();
  setInterval(check, 36e5).unref();
}
