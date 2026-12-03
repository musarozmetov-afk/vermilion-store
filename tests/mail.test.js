import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import net from 'node:net';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shop-mail-'));
Object.assign(process.env, { NO_ENV_FILE: '1', DATA_DIR: dir, ADMIN_EMAIL: 'boss@test.local', ADMIN_PASSWORD: 'secret-pass-1', GEO_LOOKUP: 'off', TELEGRAM_BOT_TOKEN: '', TELEGRAM_CHAT_ID: '', SMTP_HOST: '', SITE_URL: 'https://shop.example' });
const { createServer } = await import('../server.js');
const { flush, smtpSend } = await import('../server/mailer.js');
const server = createServer();
await new Promise(r => server.listen(0, r));
const base = `http://127.0.0.1:${server.address().port}`;
test.after(() => server.close());

function client(locale = 'ru-KGS') {
  let cookie = '';
  return async (method, url, body, headers = {}) => {
    const r = await fetch(base + url, { method, headers: { cookie, 'content-type': 'application/json', 'x-locale': locale, ...headers }, body: body && JSON.stringify(body) });
    cookie = r.headers.get('set-cookie')?.split(';')[0] ?? cookie;
    return { status: r.status, data: await r.json() };
  };
}
const buyer = client(), boss = client(), guest = client();
const outbox = async () => {
  await flush();
  const d = path.join(dir, 'outbox');
  if (!fs.existsSync(d)) return [];
  return fs.readdirSync(d).sort((a, b) => Number(a.match(/-(\d+)\./)[1]) - Number(b.match(/-(\d+)\./)[1])).map(f => fs.readFileSync(path.join(d, f), 'utf8'));
};
const edit = async (p, change) => {
  const x = { ...p, ...change };
  const r = await boss('PUT', `/api/admin/products/${p.id}`, { names: x.names, descs: x.descs, category: x.category, gender: x.gender, price: x.price, old: x.old, stock: x.stock, sizes: x.sizes.join(','), tags: x.tags.join(','), material: x.material, active: x.active });
  assert.equal(r.status, 200);
  return x;
};
let item;

test('подготовка', async () => {
  assert.equal((await buyer('POST', '/api/register', { name: 'Айдана', email: 'a@test.local', password: 'password-123', agree: true })).status, 200);
  assert.equal((await boss('POST', '/api/login', { email: 'boss@test.local', password: 'secret-pass-1' })).status, 200);
  item = (await boss('GET', '/api/admin/products')).data.items.find(p => p.slug === 'knit-red');
  const confirm = /\/verify#([\w-]+)/.exec((await outbox())[0])[1];
  assert.equal((await buyer('POST', '/api/verify', { token: confirm })).status, 200);
});

test('восстановление пароля: одна ссылка, один раз, старые входы закрываются', async () => {
  const unknown = await guest('POST', '/api/password/forgot', { email: 'nobody@test.local' });
  const known = await guest('POST', '/api/password/forgot', { email: 'a@test.local' }, { host: 'evil.example' });
  assert.deepEqual(unknown, known);
  const letters = (await outbox()).filter(l => l.includes('/reset#'));
  assert.equal(letters.length, 1);
  const token = /https:\/\/shop\.example\/reset#([\w-]+)/.exec(letters[0])[1];
  assert.equal((await guest('POST', '/api/password/reset', { token, password: 'short' })).data.error, 'password');
  assert.equal((await guest('POST', '/api/password/reset', { token: 'wrong', password: 'new-password-1' })).data.error, 'link');
  assert.equal((await guest('POST', '/api/password/reset', { token, password: 'new-password-1' })).status, 200);
  assert.equal((await guest('POST', '/api/password/reset', { token, password: 'another-pass-1' })).data.error, 'link');
  assert.equal((await buyer('GET', '/api/alerts')).status, 401);
  assert.equal((await buyer('POST', '/api/login', { email: 'a@test.local', password: 'password-123' })).status, 401);
  assert.equal((await buyer('POST', '/api/login', { email: 'a@test.local', password: 'new-password-1' })).status, 200);
});

test('письма о заказе и смене статуса', async () => {
  const before = (await outbox()).length;
  const r = await buyer('POST', '/api/orders', { items: [{ id: item.id, size: 'M', qty: 1 }], name: 'Айдана', phone: '+996700000000', address: 'Бишкек, Чуй 1', method: 'cod' });
  assert.equal(r.status, 200);
  await boss('PUT', `/api/admin/orders/${r.data.id}`, { status: 'shipped' });
  await boss('PUT', `/api/admin/orders/${r.data.id}`, { status: 'shipped' });
  const letters = (await outbox()).slice(before);
  assert.equal(letters.length, 2);
  assert.match(letters[0], /принят/);
  assert.match(letters[0], /KGS/);
  assert.match(letters[1], /в пути/);
});

test('снова в наличии и снижение цены, без повторов', async () => {
  item = await edit({ ...item, stock: 0 }, {});
  assert.deepEqual((await buyer('POST', '/api/watches', { product: item.id })).data.watches, [item.id]);
  const before = (await outbox()).length;
  item = await edit(item, { stock: 5 });
  item = await edit(item, { price: item.price - 10 });
  item = await edit(item, { price: item.price + 10 });
  item = await edit(item, { price: item.price - 10 });
  const letters = (await outbox()).slice(before);
  assert.equal(letters.length, 2);
  assert.match(letters[0], /снова в наличии/);
  assert.match(letters[1], /подешевел/);
  const notices = (await buyer('GET', '/api/notices')).data.items.filter(n => n.kind !== 'order');
  assert.deepEqual(notices.map(n => n.kind), ['price', 'stock']);
  const token = /unsubscribe#([\w-]+)/.exec(letters[1])[1];
  await guest('POST', '/api/unsubscribe', { token });
  assert.deepEqual((await buyer('GET', '/api/alerts')).data.watches, []);
  await edit(item, { price: 10 });
  assert.equal((await outbox()).length, before + 2);
});

test('SMTP-клиент разговаривает с почтовым сервером', async () => {
  const seen = [];
  const smtp = net.createServer(s => {
    let data = false, buf = '';
    s.write('220 test\r\n');
    s.on('data', d => {
      buf += d;
      let i;
      while ((i = buf.indexOf('\r\n')) >= 0) {
        const line = buf.slice(0, i); buf = buf.slice(i + 2); seen.push(line);
        if (data) { if (line === '.') { data = false; s.write('250 ok\r\n'); } }
        else if (line.startsWith('EHLO')) s.write('250-test\r\n250 AUTH PLAIN\r\n');
        else if (line.startsWith('AUTH')) s.write('235 ok\r\n');
        else if (line === 'DATA') { data = true; s.write('354 go\r\n'); }
        else s.write('250 ok\r\n');
      }
    });
  });
  await new Promise(r => smtp.listen(0, '127.0.0.1', r));
  Object.assign(process.env, { SMTP_HOST: '127.0.0.1', SMTP_PORT: String(smtp.address().port), SMTP_USER: 'shop@test.local', SMTP_PASS: 'x' });
  await smtpSend('client@test.local', 'Тема письма на русском языке', 'Привет');
  smtp.close();
  assert.ok(seen.includes('RCPT TO:<client@test.local>'));
  assert.ok(seen.some(l => l.startsWith('Subject: =?UTF-8?B?')));
  assert.ok(seen.includes(Buffer.from('Привет').toString('base64')));
});
