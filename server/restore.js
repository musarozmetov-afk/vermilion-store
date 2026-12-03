// Восстановление базы из копии: npm run restore -- store-2026-01-31.db  (сайт должен быть выключен)
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { env, DATA } from './env.js';

const dir = env.BACKUP_DIR || path.join(DATA, 'backups');
const name = process.argv[2];
const source = name && path.join(dir, path.basename(name));

if (!source || !fs.existsSync(source)) {
  console.log('Укажите имя копии. Доступные:\n' + (fs.existsSync(dir) ? fs.readdirSync(dir).filter(f => f.endsWith('.db')).join('\n') : 'копий пока нет'));
} else {
  const check = new DatabaseSync(source, { readOnly: true });
  const ok = check.prepare('PRAGMA integrity_check').get().integrity_check === 'ok';
  check.close();
  if (!ok) console.log('Копия повреждена, восстановление отменено.');
  else {
    const current = path.join(DATA, 'store.db');
    if (fs.existsSync(current)) {
      const live = new DatabaseSync(current);
      live.exec(`VACUUM INTO '${path.join(dir, `before-restore-${Date.now()}.db`).replaceAll("'", "''")}'`);
      live.close();
    }
    for (const f of [current, `${current}-wal`, `${current}-shm`]) fs.rmSync(f, { force: true });
    fs.copyFileSync(source, current);
    if (fs.existsSync(path.join(dir, 'uploads'))) fs.cpSync(path.join(dir, 'uploads'), path.join(DATA, 'uploads'), { recursive: true });
    console.log('База восстановлена из', path.basename(source));
  }
}
