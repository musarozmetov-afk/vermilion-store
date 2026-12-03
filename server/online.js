// Временная публичная ссылка через Cloudflare Tunnel. Работает, пока открыто это окно и включён компьютер.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const exe = process.env.CLOUDFLARED || path.join(os.homedir(), 'vermilion-tools', 'cloudflared.exe');
const port = Number(process.env.ONLINE_PORT) || 3080;
const linkFile = path.join(root, 'LINK.txt');

if (!fs.existsSync(exe)) {
  console.log(`Не найдена программа ${exe}\nСкачайте cloudflared с https://github.com/cloudflare/cloudflared/releases и положите по этому пути.`);
  process.exit(1);
}

const tunnel = spawn(exe, ['tunnel', '--no-autoupdate', '--url', `http://127.0.0.1:${port}`]);
const stop = () => { tunnel.kill(); fs.rmSync(linkFile, { force: true }); };
process.on('exit', stop);
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, () => process.exit(0));
tunnel.on('exit', (code) => { console.log('Туннель закрылся, код', code); process.exit(1); });

let log = '';
const url = await new Promise((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error('Cloudflare не выдал адрес за 60 секунд:\n' + log.slice(-1500))), 60000);
  const read = (data) => {
    log = (log + data).slice(-6000);
    const found = /https:\/\/(?!api\.)[a-z0-9-]+\.trycloudflare\.com/.exec(log);
    if (found) { clearTimeout(timer); resolve(found[0]); }
  };
  tunnel.stdout.on('data', read);
  tunnel.stderr.on('data', read);
});

// Настройки для работы за прокси задаются до загрузки сервера и важнее значений из .env.
Object.assign(process.env, { SITE_URL: url, TRUST_PROXY: '1', SECURE_COOKIES: '1', HOST: '127.0.0.1' });
const { createServer } = await import('../server.js');
const { scheduleBackups } = await import('./backup.js');
const app = createServer();
app.on('error', (e) => { console.log('Не удалось запустить сайт:', e.message); process.exit(1); });
app.listen(port, '127.0.0.1', () => {
  scheduleBackups();
  fs.writeFileSync(linkFile, `${url}\n`);
  console.log(`\n  Сайт доступен всем по ссылке:\n  ${url}\n\n  Панель управления: ${url}/admin\n  Не закрывайте это окно: с ним закроется и ссылка.\n`);
});
