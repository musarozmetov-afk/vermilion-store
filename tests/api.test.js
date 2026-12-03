import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shop-'));
Object.assign(process.env, { NO_ENV_FILE: '1', DATA_DIR: dir, ADMIN_EMAIL: 'boss@test.local', ADMIN_PASSWORD: 'secret-pass-1', GEO_LOOKUP: 'off', TELEGRAM_BOT_TOKEN: '', TELEGRAM_CHAT_ID: '' });
const { createServer } = await import('../server.js');
const server = createServer();
await new Promise(r => server.listen(0, r));
const base = `http://127.0.0.1:${server.address().port}`;
test.after(() => server.close());

function client() {
  let cookie = '';
  return async (method, url, body, headers = {}) => {
    const r = await fetch(base + url, { method, headers: { cookie, 'content-type': 'application/json', ...headers }, body: body && JSON.stringify(body) });
    cookie = r.headers.get('set-cookie')?.split(';')[0] ?? cookie;
    return { status: r.status, data: await r.json() };
  };
}
const guest = client(), buyer = client(), boss = client();
let products, card, order;

test('каталог отдаётся, фото существуют', async () => {
  const { data } = await guest('GET', '/api/boot');
  products = data.products;
  assert.equal(products.length, 27);
  for (const p of products) for (const k of ['img', 'thumb', 'wide']) assert.equal((await fetch(base + p[k])).status, 200, p[k]);
});

test('регистрация, повтор и неверный пароль', async () => {
  const form = { name: 'Тест', email: 'a@test.local', password: 'password-123', agree: true };
  assert.equal((await buyer('POST', '/api/register', form)).status, 200);
  assert.equal((await guest('POST', '/api/register', form)).data.error, 'exists');
  assert.equal((await guest('POST', '/api/login', { email: form.email, password: 'nope-nope' })).status, 401);
  assert.equal((await buyer('GET', '/api/boot')).data.user.email, form.email);
});

test('карта: настоящие номера не принимаются', async () => {
  assert.equal((await buyer('POST', '/api/cards', { brand: 'Visa', last4: '4242', exp: '12/30', number: '4111 1111 1111 1111' })).data.error, 'card_leak');
  assert.equal((await buyer('POST', '/api/cards', { brand: 'Visa', last4: '1111', exp: '12/30' })).data.error, 'test_card');
  assert.equal((await buyer('POST', '/api/cards', { brand: 'Visa', last4: '4242', exp: '12/30' })).status, 200);
  card = (await buyer('GET', '/api/cards')).data.items[0];
});

test('заказ: цена считается на сервере, остаток списывается', async () => {
  const p = products.find(x => x.slug === 'knit-red');
  const body = { items: [{ id: p.id, size: 'M', qty: 2, price: 1 }], promo: 'vermilion10', name: 'Тест', phone: '+996700000000', address: 'Бишкек, Чуй 1', method: 'card', card: card.id };
  const r = await buyer('POST', '/api/orders', body);
  assert.equal(r.status, 200);
  order = (await buyer('GET', '/api/orders')).data.items[0];
  assert.equal(order.total, 172.8);
  assert.equal((await guest('GET', '/api/boot')).data.products.find(x => x.id === p.id).stock, p.stock - 2);
  assert.equal((await buyer('POST', '/api/orders', { ...body, items: [{ id: p.id, size: 'M', qty: 99 }] })).data.error, 'qty');
  assert.equal((await guest('POST', '/api/orders', body)).status, 401);
});

test('рекомендации следуют за интересом', async () => {
  const bag = products.find(p => p.category === 'bags');
  const h = { 'x-visitor': 'visitor-abcdef123' };
  for (let i = 0; i < 3; i++) await guest('POST', '/api/events', { type: 'cart', product: bag.id }, h);
  const r = (await guest('GET', '/api/recommend', null, h)).data;
  assert.ok(r.personal);
  assert.equal(r.items[0].category, 'bags');
});

test('отзывы и панель управления', async () => {
  assert.equal((await buyer('POST', '/api/reviews', { rating: 5, text: 'Отличный свитер' })).status, 200);
  assert.equal((await buyer('GET', '/api/admin/overview')).status, 403);
  assert.equal((await boss('POST', '/api/login', { email: 'boss@test.local', password: 'secret-pass-1' })).status, 200);
  assert.equal((await boss('GET', '/api/admin/overview')).data.orders, 1);
  for (const x of ['orders', 'products', 'reviews', 'customers', 'issues']) assert.equal((await boss('GET', `/api/admin/${x}`)).status, 200, x);
  assert.equal((await boss('PUT', `/api/admin/orders/${order.id}`, { status: 'cancelled' })).status, 200);
  const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
  assert.equal((await boss('POST', '/api/admin/products', { names: ['Новинка'], category: 'knit', gender: 'unisex', price: 50, stock: 3, sizes: 'S,M', image: png })).status, 200);
});

test('защита: чужой сайт, обход каталогов, битые запросы', async () => {
  assert.equal((await guest('POST', '/api/login', {}, { origin: 'https://evil.example' })).status, 403);
  assert.equal((await fetch(base + '/..%2f..%2fserver.js')).status, 404);
  assert.equal((await fetch(base + '/uploads/..%2f..%2f.env.example')).status, 404);
  assert.equal((await guest('POST', '/api/quote', { items: [null] })).data.error, 'gone');
  assert.match(await (await fetch(base + '/catalog')).text(), /VERMILION/);
});
