import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import { pickSize } from '../public/js/fit.js';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shop-acc-'));
Object.assign(process.env, { NO_ENV_FILE: '1', DATA_DIR: dir, BACKUP_DIR: '', ADMIN_EMAIL: 'boss@test.local', ADMIN_PASSWORD: 'secret-pass-1', GEO_LOOKUP: 'off', TELEGRAM_BOT_TOKEN: '', TELEGRAM_CHAT_ID: '', SMTP_HOST: '', SITE_URL: 'https://shop.example', GOOGLE_CLIENT_ID: 'cid', GOOGLE_CLIENT_SECRET: 'sec' });
const { createServer } = await import('../server.js');
const { flush } = await import('../server/mailer.js');
const server = createServer();
await new Promise(r => server.listen(0, r));
const base = `http://127.0.0.1:${server.address().port}`;
const realFetch = globalThis.fetch;
let claims = null;
globalThis.fetch = (url, o) => String(url).startsWith('https://oauth2.googleapis.com/')
  ? Promise.resolve(new Response(JSON.stringify({ id_token: `x.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.y` })))
  : realFetch(url, o);
test.after(() => server.close());

function client() {
  const jar = new Map();
  const call = async (method, url, body) => {
    const r = await realFetch(base + url, { method, redirect: 'manual', headers: { cookie: [...jar].map(p => p.join('=')).join('; '), 'content-type': 'application/json' }, body: body && JSON.stringify(body) });
    for (const c of r.headers.getSetCookie()) { const [k, v] = c.split(';')[0].split('='); jar.set(k, v); }
    return { status: r.status, location: r.headers.get('location'), data: r.status === 302 ? null : await r.json() };
  };
  return call;
}
const letters = async () => { await flush(); const d = path.join(dir, 'outbox'); return fs.existsSync(d) ? fs.readdirSync(d).sort((a, b) => Number(a.match(/-(\d+)\./)[1]) - Number(b.match(/-(\d+)\./)[1])).map(f => fs.readFileSync(path.join(d, f), 'utf8')) : []; };
const form = (email, phone = '') => ({ name: 'Тест', email, phone, password: 'password-123', agree: true });
const buyer = client(), boss = client();

test('почта подтверждается по ссылке, до этого писем о заказе нет', async () => {
  assert.equal((await buyer('POST', '/api/register', form('a@test.local', '+996 700 123 456'))).data.user.verified, false);
  const p = (await buyer('GET', '/api/boot')).data.products.find(x => x.slug === 'knit-red');
  const order = { items: [{ id: p.id, size: 'M', qty: 1 }], name: 'Тест', phone: '+996700123456', address: 'Бишкек, Чуй 1', method: 'cod' };
  await buyer('POST', '/api/orders', order);
  let all = await letters();
  assert.equal(all.length, 1);
  const token = /\/verify#([\w-]+)/.exec(all[0])[1];
  assert.equal((await client()('POST', '/api/verify', { token: 'bad' })).data.error, 'link');
  assert.equal((await client()('POST', '/api/verify', { token })).status, 200);
  assert.equal((await buyer('GET', '/api/boot')).data.user.verified, true);
  await buyer('POST', '/api/orders', order);
  assert.equal((await letters()).length, 2);
});

test('вход по телефону, чужой номер занять нельзя', async () => {
  assert.equal((await client()('POST', '/api/login', { login: '0700123456', password: 'password-123' })).data.user.email, 'a@test.local');
  assert.equal((await client()('POST', '/api/login', { login: '0700123456', password: 'wrong-pass' })).status, 401);
  assert.equal((await client()('POST', '/api/login', { login: 'a@test.local', password: 'password-123' })).status, 200);
  assert.equal((await client()('POST', '/api/register', form('b@test.local', '996700123456'))).data.error, 'phone_taken');
});

async function google(who, info, badState = false) {
  const first = await who('GET', '/api/auth/google?next=//evil.example');
  const url = new URL(first.location);
  assert.equal(url.host, 'accounts.google.com');
  assert.equal(url.searchParams.get('redirect_uri'), 'https://shop.example/api/auth/google/callback');
  claims = { iss: 'https://accounts.google.com', aud: 'cid', exp: Date.now() / 1000 + 60, email_verified: true, ...info };
  return who('GET', `/api/auth/google/callback?code=c&state=${badState ? 'zzz' : url.searchParams.get('state')}`);
}

test('Google: новый клиент, защита от подмены и захвата чужой почты', async () => {
  const g = client();
  const done = await google(g, { sub: '1', email: 'g@test.local', name: 'Гость' });
  assert.equal(done.location, '/account');
  assert.equal((await g('GET', '/api/boot')).data.user.email, 'g@test.local');
  assert.match((await google(client(), { sub: '2', email: 'x@test.local' }, true)).location, /google=fail/);
  assert.match((await google(client(), { sub: '3', email: 'y@test.local', aud: 'other' })).location, /google=fail/);
  const squatter = client(), owner = client();
  await squatter('POST', '/api/register', form('victim@test.local'));
  await google(owner, { sub: '4', email: 'victim@test.local' });
  assert.equal((await squatter('GET', '/api/boot')).data.user, null);
  assert.equal((await client()('POST', '/api/login', { login: 'victim@test.local', password: 'password-123' })).status, 401);
});

test('резервная копия создаётся и восстанавливается', async () => {
  assert.equal((await buyer('GET', '/api/admin/backups')).status, 403);
  await boss('POST', '/api/login', { login: 'boss@test.local', password: 'secret-pass-1' });
  const { name } = (await boss('POST', '/api/admin/backups', {})).data;
  assert.equal((await boss('GET', '/api/admin/backups')).data.items[0].name, name);
  const spare = fs.mkdtempSync(path.join(os.tmpdir(), 'shop-restore-'));
  fs.cpSync(path.join(dir, 'backups'), path.join(spare, 'backups'), { recursive: true });
  execFileSync(process.execPath, ['server/restore.js', name], { env: { ...process.env, DATA_DIR: spare } });
  const copy = new DatabaseSync(path.join(spare, 'store.db'));
  assert.equal(copy.prepare('SELECT COUNT(*) n FROM orders').get().n, 2);
  copy.close();
});

test('«Собери образ» и подбор размера', async () => {
  const products = (await buyer('GET', '/api/boot')).data.products;
  for (const p of products) {
    const { items } = (await buyer('GET', `/api/look/${p.id}`)).data;
    assert.ok(items.length >= 2, p.slug);
    const genders = new Set([p, ...items].map(x => x.gender).filter(g => g !== 'unisex'));
    assert.ok(genders.size <= 1, p.slug);
  }
  const S = ['XS', 'S', 'M', 'L', 'XL'];
  assert.equal(pickSize('knit', S, { body: 'women', height: 165, weight: 55, fit: 'regular' }).size, 'S');
  assert.equal(pickSize('knit', S, { body: 'women', height: 170, weight: 90, fit: 'regular' }).size, 'XL');
  assert.equal(pickSize('tailoring', ['46', '48', '50', '52', '54'], { body: 'men', height: 178, weight: 75, fit: 'regular' }).size, '50');
  assert.equal(pickSize('shoes', ['36', '37', '38', '39', '40'], { foot: 24.8 }).size, '39');
  assert.deepEqual(pickSize('knit', ['S', 'M'], { body: 'men', height: 180, weight: 110, fit: 'regular' }), { size: 'M', wanted: 'XXL', exact: false });
});
