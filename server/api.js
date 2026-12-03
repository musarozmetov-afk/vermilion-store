import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DATA } from './env.js';
import { all, get, run, db, productView, rates, DEFAULT_RATES, phoneKey } from './db.js';
import * as auth from './auth.js';
import { notify, trackSearch, telegramReady } from './telegram.js';
import { countryOf, clientIp } from './geo.js';
import { forVisitor, similar, lookFor } from './recommend.js';
import * as google from './google.js';
import { makeBackup, listBackups } from './backup.js';
import * as pay from './payments.js';
import { sendMail, mailReady, flush } from './mailer.js';
import { resetLetter, verifyLetter, orderLetter, statusNotice, productChanged } from './notices.js';

export class Fail extends Error { constructor(status, code) { super(code); this.status = status; this.code = code; } }
const need = (cond, code, status = 400) => { if (!cond) throw new Fail(status, code); };
const str = (v, max = 200) => String(v ?? '').trim().slice(0, max);
const user = (ctx) => { need(ctx.user, 'auth', 401); return ctx.user; };
const admin = (ctx) => { need(ctx.user?.role === 'admin', 'forbidden', 403); return ctx.user; };
const visitor = (ctx) => ctx.user ? `u${ctx.user.id}` : /^[\w-]{10,40}$/.test(ctx.visitor) ? `v${ctx.visitor}` : null;
// История гостя переходит в аккаунт, чтобы рекомендации не начинались с нуля.
const adopt = (ctx, id) => { if (/^[\w-]{10,40}$/.test(ctx.visitor)) run('UPDATE events SET who=? WHERE who=?', `u${id}`, `v${ctx.visitor}`); };
// Язык и валюта клиента нужны, чтобы письма приходили в привычном виде.
function remember(ctx, id) {
  const m = /^(ru|en|ky)-([A-Z]{3})$/.exec(String(ctx.req.headers['x-locale'] || ''));
  if (m) run('UPDATE users SET lang=?, currency=? WHERE id=?', m[1], m[2], id);
}
const alerts = (id) => ({
  watches: all('SELECT product_id id FROM watches WHERE user_id=?', id).map(r => r.id),
  unread: get('SELECT COUNT(*) n FROM notices WHERE user_id=? AND seen=0', id).n,
});
function checkPhone(phone, ownId = 0) {
  if (!phone) return '';
  const key = phoneKey(phone);
  need(key, 'phone');
  need(!get('SELECT 1 FROM users WHERE phone_key=? AND id!=?', key, ownId), 'phone_taken', 409);
  return key;
}
function sendVerification(id) {
  const token = crypto.randomBytes(32).toString('base64url');
  run('DELETE FROM verifications WHERE user_id=? OR expires<?', id, Date.now());
  run('INSERT INTO verifications VALUES(?,?,?)', auth.digest(token), id, Date.now() + 48 * 36e5);
  verifyLetter(get('SELECT * FROM users WHERE id=?', id), token);
}
const productRow = (id) => get('SELECT * FROM products WHERE id=?', id);
const CATEGORIES = ['outerwear', 'coats', 'knit', 'dresses', 'tailoring', 'bags', 'shoes', 'accessories'];
const STATUSES = ['new', 'packing', 'shipped', 'done', 'cancelled'];
export const SHIPPING = { fee: 8, freeFrom: 150, promo: 'VERMILION10', promoRate: 0.1 };

const reviewsQuery = (where, ...a) => all(`SELECT r.id,r.rating,r.text,r.reply,r.hidden,r.created,r.product_id,u.name FROM reviews r JOIN users u ON u.id=r.user_id ${where} ORDER BY r.created DESC LIMIT 100`, ...a);
const orderView = (o) => ({ ...o, items: JSON.parse(o.items), contact: JSON.parse(o.contact) });

export function quote(userId, items, promo) {
  need(Array.isArray(items) && items.length > 0 && items.length <= 50, 'empty_cart');
  const wanted = new Map();
  const lines = items.map(i => {
    const p = get('SELECT * FROM products WHERE id=? AND active=1', Number(i?.id) || 0);
    need(p, 'gone');
    const qty = Math.floor(Number(i.qty));
    need(qty >= 1 && qty <= 10, 'qty');
    need(JSON.parse(p.sizes).includes(i.size), 'size');
    wanted.set(p.id, (wanted.get(p.id) || 0) + qty);
    need(wanted.get(p.id) <= p.stock, 'stock');
    return { id: p.id, slug: p.slug, names: JSON.parse(p.names), img: productView(p).thumb, size: i.size, qty, price: p.price };
  });
  const sum = lines.reduce((s, l) => s + l.price * l.qty, 0);
  const first = !userId || !get("SELECT 1 FROM orders WHERE user_id=? AND status!='cancelled'", userId);
  const promoOk = str(promo, 30).toUpperCase() === SHIPPING.promo && first;
  const discount = promoOk ? Math.round(sum * SHIPPING.promoRate * 100) / 100 : 0;
  const delivery = sum - discount >= SHIPPING.freeFrom ? 0 : SHIPPING.fee;
  return { lines, sum, discount, delivery, total: Math.round((sum - discount + delivery) * 100) / 100 };
}

function saveImage(dataUrl) {
  const m = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl || '');
  need(m, 'image');
  const buf = Buffer.from(m[2], 'base64');
  const sig = { jpeg: buf[0] === 0xff && buf[1] === 0xd8, png: buf.subarray(1, 4).toString() === 'PNG', webp: buf.subarray(8, 12).toString() === 'WEBP' };
  need(sig[m[1]] && buf.length < 4e6, 'image');
  const name = `${crypto.randomBytes(8).toString('hex')}.${m[1] === 'jpeg' ? 'jpg' : m[1]}`;
  fs.writeFileSync(path.join(DATA, 'uploads', name), buf);
  return `/uploads/${name}`;
}

function productInput(b) {
  const names = (Array.isArray(b.names) ? b.names : []).map(v => str(v, 80));
  const descs = (Array.isArray(b.descs) ? b.descs : []).map(v => str(v, 600));
  need(names[0], 'name');
  need(CATEGORIES.includes(b.category), 'category');
  need(['women', 'men', 'unisex'].includes(b.gender), 'gender');
  const price = Number(b.price), old = Number(b.old) || 0, stock = Math.floor(Number(b.stock));
  need(price > 0 && price < 1e6 && old >= 0 && stock >= 0, 'price');
  const list = v => str(v, 200).split(',').map(s => s.trim().slice(0, 12)).filter(Boolean).slice(0, 14);
  const sizes = list(b.sizes), tags = list(b.tags);
  need(sizes.length, 'size');
  return [b.category, b.gender, price, old, JSON.stringify(sizes), JSON.stringify(tags.length ? tags : [b.category]),
    JSON.stringify([names[0], names[1] || names[0], names[2] || names[0]]),
    JSON.stringify([descs[0] || '', descs[1] || descs[0] || '', descs[2] || descs[0] || '']),
    str(b.material, 30), stock, b.active === false ? 0 : 1];
}

export const routes = [
  ['GET', '/api/boot', async (ctx) => ({
    products: all('SELECT * FROM products WHERE active=1 ORDER BY created DESC').map(productView),
    ratings: all('SELECT product_id id, ROUND(AVG(rating),1) avg, COUNT(*) n FROM reviews WHERE hidden=0 AND product_id>0 GROUP BY product_id'),
    user: auth.publicUser(ctx.user), google: google.googleReady(), rates: rates(), shipping: SHIPPING, payment: pay.provider,
  })],
  ['GET', '/api/geo', async (ctx) => ({ country: await countryOf(ctx.req) })],

  ['POST', '/api/register', async (ctx) => {
    need(!auth.limited('reg' + clientIp(ctx.req), 8, 36e5), 'slow', 429);
    const { password } = ctx.body;
    const email = str(ctx.body.email, 120).toLowerCase(), name = str(ctx.body.name, 60), phone = str(ctx.body.phone, 30);
    need(name.length >= 2, 'name');
    need(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email), 'email');
    need(typeof password === 'string' && password.length >= 8 && password.length <= 200, 'password');
    need(ctx.body.agree === true, 'agree');
    need(!get('SELECT 1 FROM users WHERE email=?', email), 'exists', 409);
    const country = (await countryOf(ctx.req)) || str(ctx.body.country, 2);
    need(!get('SELECT 1 FROM users WHERE email=?', email), 'exists', 409);
    const key = checkPhone(phone);
    const id = Number(run('INSERT INTO users(email,name,phone,phone_key,pass,country,created) VALUES(?,?,?,?,?,?,?)', email, name, phone, key, auth.hash(password), country, Date.now()).lastInsertRowid);
    auth.startSession(ctx.res, id);
    adopt(ctx, id);
    remember(ctx, id);
    sendVerification(id);
    notify(`Новая регистрация\nИмя: ${name}\nПочта: ${email}\nТелефон: ${phone || 'не указан'}\nСтрана: ${country || '?'}`);
    return { user: auth.publicUser(get('SELECT * FROM users WHERE id=?', id)) };
  }],
  ['POST', '/api/login', async (ctx) => {
    const login = str(ctx.body.login ?? ctx.body.email, 120).toLowerCase();
    const byEmail = login.includes('@'), key = byEmail ? login : phoneKey(login);
    need(key, 'credentials', 401);
    need(!auth.limited('log' + clientIp(ctx.req) + key, 10, 9e5) && !auth.limited('log-ip' + clientIp(ctx.req), 40, 9e5), 'slow', 429);
    const found = byEmail ? all('SELECT * FROM users WHERE email=?', key) : all('SELECT * FROM users WHERE phone_key=? LIMIT 3', key);
    const password = String(ctx.body.password || '').slice(0, 200);
    const u = found.find(x => auth.verify(password, x.pass));
    need(u, 'credentials', 401);
    auth.startSession(ctx.res, u.id);
    adopt(ctx, u.id);
    remember(ctx, u.id);
    return { user: auth.publicUser(u) };
  }],
  ['POST', '/api/logout', async (ctx) => { auth.endSession(ctx.req, ctx.res); return {}; }],
  ['POST', '/api/password/forgot', async (ctx) => {
    need(!auth.limited('forgot' + clientIp(ctx.req), 6, 36e5), 'slow', 429);
    const email = str(ctx.body.email, 120).toLowerCase();
    need(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email), 'email');
    const u = get('SELECT id FROM users WHERE email=?', email);
    // Ответ всегда одинаковый, чтобы нельзя было узнать, кто зарегистрирован.
    if (u && !auth.limited('forgot-mail' + email, 3, 36e5)) {
      remember(ctx, u.id);
      const token = crypto.randomBytes(32).toString('base64url');
      run('DELETE FROM resets WHERE user_id=? OR expires<?', u.id, Date.now());
      run('INSERT INTO resets VALUES(?,?,?)', auth.digest(token), u.id, Date.now() + 36e5);
      resetLetter(get('SELECT * FROM users WHERE id=?', u.id), token);
    }
    return {};
  }],
  ['POST', '/api/password/reset', async (ctx) => {
    need(!auth.limited('reset' + clientIp(ctx.req), 15, 36e5), 'slow', 429);
    const { password } = ctx.body;
    need(typeof password === 'string' && password.length >= 8 && password.length <= 200, 'password');
    const row = get('SELECT * FROM resets WHERE token=? AND expires>?', auth.digest(str(ctx.body.token, 100)), Date.now());
    need(row, 'link');
    // Переход по ссылке из письма заодно подтверждает почту.
    run('UPDATE users SET pass=?, verified=1 WHERE id=?', auth.hash(password), row.user_id);
    run('DELETE FROM resets WHERE user_id=?', row.user_id);
    run('DELETE FROM sessions WHERE user_id=?', row.user_id);
    auth.startSession(ctx.res, row.user_id);
    return { user: auth.publicUser(get('SELECT * FROM users WHERE id=?', row.user_id)) };
  }],

  ['POST', '/api/verify', async (ctx) => {
    need(!auth.limited('verify' + clientIp(ctx.req), 30, 36e5), 'slow', 429);
    const row = get('SELECT * FROM verifications WHERE token=? AND expires>?', auth.digest(str(ctx.body.token, 100)), Date.now());
    need(row, 'link');
    run('UPDATE users SET verified=1 WHERE id=?', row.user_id);
    run('DELETE FROM verifications WHERE user_id=?', row.user_id);
    return {};
  }],
  ['POST', '/api/verify/send', async (ctx) => {
    const u = user(ctx);
    need(!u.verified, 'verified');
    need(!auth.limited('verify-send' + u.id, 3, 36e5), 'slow', 429);
    remember(ctx, u.id);
    sendVerification(u.id);
    return {};
  }],
  ['GET', '/api/auth/google', async (ctx) => google.start(ctx)],
  ['GET', '/api/auth/google/callback', async (ctx) => google.callback(ctx, (id) => adopt(ctx, id))],
  ['GET', '/api/look/:id', async (ctx) => ({ items: lookFor(Number(ctx.params.id)) })],

  ['GET', '/api/alerts', async (ctx) => alerts(user(ctx).id)],
  ['POST', '/api/watches', async (ctx) => {
    const u = user(ctx), p = get('SELECT * FROM products WHERE id=? AND active=1', Number(ctx.body.product) || 0);
    need(p, 'gone');
    need(get('SELECT COUNT(*) n FROM watches WHERE user_id=?', u.id).n < 100, 'too_many_watches');
    remember(ctx, u.id);
    run('INSERT OR IGNORE INTO watches VALUES(?,?,?,?,?)', u.id, p.id, p.price, crypto.randomBytes(18).toString('base64url'), Date.now());
    return alerts(u.id);
  }],
  ['DELETE', '/api/watches/:id', async (ctx) => { const u = user(ctx); run('DELETE FROM watches WHERE user_id=? AND product_id=?', u.id, Number(ctx.params.id)); return alerts(u.id); }],
  ['POST', '/api/unsubscribe', async (ctx) => {
    need(!auth.limited('unsub' + clientIp(ctx.req), 30, 36e5), 'slow', 429);
    run('DELETE FROM watches WHERE token=?', str(ctx.body.token, 60));
    return {};
  }],
  ['GET', '/api/notices', async (ctx) => ({ items: all('SELECT * FROM notices WHERE user_id=? ORDER BY id DESC LIMIT 50', user(ctx).id) })],
  ['PUT', '/api/notices/read', async (ctx) => { run('UPDATE notices SET seen=1 WHERE user_id=?', user(ctx).id); return {}; }],

  ['PUT', '/api/me', async (ctx) => {
    const u = user(ctx), name = str(ctx.body.name, 60);
    need(name.length >= 2, 'name');
    const phone = str(ctx.body.phone, 30), key = phone === u.phone ? u.phone_key : checkPhone(phone, u.id);
    run('UPDATE users SET name=?,phone=?,phone_key=?,address=? WHERE id=?', name, phone, key, str(ctx.body.address, 300), u.id);
    return { user: auth.publicUser(get('SELECT * FROM users WHERE id=?', u.id)) };
  }],
  ['PUT', '/api/me/password', async (ctx) => {
    const u = user(ctx), next = ctx.body.next;
    need(!auth.limited('pw' + u.id, 8, 9e5), 'slow', 429);
    need(auth.verify(String(ctx.body.current || '').slice(0, 200), u.pass), 'credentials');
    need(typeof next === 'string' && next.length >= 8 && next.length <= 200, 'password');
    run('UPDATE users SET pass=? WHERE id=?', auth.hash(next), u.id);
    run('DELETE FROM sessions WHERE user_id=?', u.id);
    run('DELETE FROM resets WHERE user_id=?', u.id);
    auth.startSession(ctx.res, u.id);
    return {};
  }],
  ['DELETE', '/api/me', async (ctx) => {
    const u = user(ctx);
    need(u.role !== 'admin', 'forbidden', 403);
    run('DELETE FROM events WHERE who=?', `u${u.id}`);
    run("UPDATE orders SET contact='{}' WHERE user_id=?", u.id);
    run('DELETE FROM mail WHERE recipient=?', u.email);
    run('DELETE FROM users WHERE id=?', u.id);
    auth.endSession(ctx.req, ctx.res);
    return {};
  }],
  ['PUT', '/api/state', async (ctx) => {
    const u = user(ctx);
    const favs = (Array.isArray(ctx.body.favs) ? ctx.body.favs : []).filter(Number.isInteger).slice(0, 200);
    const cart = (Array.isArray(ctx.body.cart) ? ctx.body.cart : []).slice(0, 50)
      .map(i => ({ id: Number(i?.id), size: str(i?.size, 12), qty: Math.min(10, Math.max(1, Math.floor(Number(i?.qty)) || 1)) }));
    run('UPDATE users SET state=? WHERE id=?', JSON.stringify({ favs, cart }), u.id);
    return {};
  }],

  ['POST', '/api/events', async (ctx) => {
    const who = visitor(ctx), { type, product } = ctx.body, query = str(ctx.body.query, 60).toLowerCase();
    if (!who || !['view', 'search', 'fav', 'cart'].includes(type) || auth.limited('ev' + clientIp(ctx.req), 150, 6e4)) return {};
    run('INSERT INTO events(who,type,product_id,query,created) VALUES(?,?,?,?,?)', who, type, Number(product) || null, query || null, Date.now());
    if (type === 'search' && query) trackSearch(query);
    return {};
  }],
  ['DELETE', '/api/events', async (ctx) => { const who = visitor(ctx); if (who) run('DELETE FROM events WHERE who=?', who); return {}; }],
  ['GET', '/api/recommend', async (ctx) => forVisitor(visitor(ctx))],
  ['GET', '/api/similar/:id', async (ctx) => ({ items: similar(Number(ctx.params.id)) })],

  ['GET', '/api/reviews', async (ctx) => {
    const id = ctx.url.searchParams.get('product');
    return { items: id ? reviewsQuery('WHERE r.hidden=0 AND r.product_id=?', Number(id) || 0) : reviewsQuery('WHERE r.hidden=0') };
  }],
  ['POST', '/api/reviews', async (ctx) => {
    const u = user(ctx), rating = Number(ctx.body.rating), text = str(ctx.body.text, 1000), product = Number(ctx.body.product) || 0;
    need(Number.isInteger(rating) && rating >= 1 && rating <= 5, 'rating');
    need(text.length >= 5, 'text');
    const item = product ? get('SELECT names FROM products WHERE id=?', product) : null;
    need(!product || item, 'gone');
    need(!auth.limited('rev' + u.id, 5, 36e5), 'slow', 429);
    run('INSERT INTO reviews(user_id,product_id,rating,text,created) VALUES(?,?,?,?,?)', u.id, product, rating, text, Date.now());
    notify(`Новый отзыв (${rating}/5): ${item ? JSON.parse(item.names)[0] : 'о магазине'}\n${u.name}: ${text}`);
    return {};
  }],
  ['POST', '/api/issues', async (ctx) => {
    need(!auth.limited('iss' + clientIp(ctx.req), 12, 36e5), 'slow', 429);
    const kind = ctx.body.kind === 'error' ? 'error' : 'report';
    const message = str(ctx.body.message, 1000), page = str(ctx.body.page, 200), contact = str(ctx.body.contact, 120);
    need(message.length >= 3, 'text');
    const same = kind === 'error' && get("SELECT id FROM issues WHERE kind='error' AND message=? AND done=0", message);
    if (same) run('UPDATE issues SET count=count+1, created=? WHERE id=?', Date.now(), same.id);
    else {
      run('INSERT INTO issues(kind,message,page,contact,created) VALUES(?,?,?,?,?)', kind, message, page, contact, Date.now());
      notify(`${kind === 'error' ? 'Ошибка на сайте' : 'Сообщение от клиента'}\n${message}\nСтраница: ${page}${contact ? `\nКонтакт: ${contact}` : ''}`);
    }
    return {};
  }],

  ['GET', '/api/cards', async (ctx) => ({ items: all('SELECT id,brand,last4,exp FROM cards WHERE user_id=? ORDER BY id DESC', user(ctx).id) })],
  ['POST', '/api/cards', async (ctx) => {
    const u = user(ctx), brand = str(ctx.body.brand, 20), last4 = str(ctx.body.last4, 4), exp = str(ctx.body.exp, 5);
    need(!/\d{12,}/.test(JSON.stringify(ctx.body).replace(/[ -]/g, '')), 'card_leak');
    const m = /^(0[1-9]|1[0-2])\/(\d\d)$/.exec(exp);
    need(m && new Date(2000 + Number(m[2]), Number(m[1]), 1) > new Date(), 'expiry');
    const token = pay.tokenizeDemo({ brand, last4 });
    need(token, 'test_card');
    need(get('SELECT COUNT(*) n FROM cards WHERE user_id=?', u.id).n < 5, 'too_many');
    run('INSERT INTO cards(user_id,brand,last4,exp,token,created) VALUES(?,?,?,?,?,?)', u.id, brand, last4, exp, token, Date.now());
    return {};
  }],
  ['DELETE', '/api/cards/:id', async (ctx) => { run('DELETE FROM cards WHERE id=? AND user_id=?', Number(ctx.params.id), user(ctx).id); return {}; }],

  ['POST', '/api/quote', async (ctx) => quote(ctx.user?.id, ctx.body.items, ctx.body.promo)],
  ['POST', '/api/orders', async (ctx) => {
    const u = user(ctx);
    const contact = { name: str(ctx.body.name, 60), phone: str(ctx.body.phone, 30), address: str(ctx.body.address, 300) };
    need(contact.name.length >= 2, 'name');
    need(contact.phone.replace(/\D/g, '').length >= 7, 'phone');
    need(contact.address.length >= 5, 'address');
    const q = quote(u.id, ctx.body.items, ctx.body.promo);
    let paid = 'on_delivery', method = 'cod';
    if (ctx.body.method === 'card') {
      const card = get('SELECT * FROM cards WHERE id=? AND user_id=?', Number(ctx.body.card) || 0, u.id);
      need(card, 'card');
      const result = pay.charge(card, q.total);
      need(result.ok, 'declined', 402);
      paid = result.status;
      method = `${card.brand} •• ${card.last4}`;
    }
    db.exec('BEGIN');
    let id;
    try {
      for (const l of q.lines) need(run('UPDATE products SET stock=stock-? WHERE id=? AND stock>=?', l.qty, l.id, l.qty).changes, 'stock');
      id = Number(run('INSERT INTO orders(user_id,items,total,delivery,discount,method,paid,contact,created) VALUES(?,?,?,?,?,?,?,?,?)',
        u.id, JSON.stringify(q.lines), q.total, q.delivery, q.discount, method, paid, JSON.stringify(contact), Date.now()).lastInsertRowid);
      db.exec('COMMIT');
    } catch (e) { db.exec('ROLLBACK'); throw e; }
    remember(ctx, u.id);
    orderLetter(u.id, id);
    notify(`Новый заказ №${id} на $${q.total}\n${q.lines.map(l => `• ${l.names[0]}, ${l.size} × ${l.qty}`).join('\n')}\n${contact.name}, ${contact.phone}\n${contact.address}\nОплата: ${paid === 'demo' ? 'тестовая карта (деньги не списаны)' : 'при получении'}`);
    return { id };
  }],
  ['GET', '/api/orders', async (ctx) => ({ items: all('SELECT * FROM orders WHERE user_id=? ORDER BY id DESC', user(ctx).id).map(orderView) })],

  ['GET', '/api/admin/overview', async (ctx) => {
    admin(ctx);
    const week = Date.now() - 7 * 864e5;
    return {
      telegram: telegramReady(),
      revenue: get("SELECT COALESCE(SUM(total),0) v FROM orders WHERE status!='cancelled'").v,
      orders: get('SELECT COUNT(*) v FROM orders').v,
      customers: get("SELECT COUNT(*) v FROM users WHERE role='client'").v,
      issues: get('SELECT COUNT(*) v FROM issues WHERE done=0').v,
      days: all("SELECT date(created/1000,'unixepoch','localtime') d, COUNT(*) n FROM events WHERE created>? GROUP BY d ORDER BY d", week),
      searches: all("SELECT query, COUNT(*) n FROM events WHERE type='search' AND created>? GROUP BY query ORDER BY n DESC LIMIT 20", week),
      popular: all("SELECT p.id,p.names, SUM(e.type='view') views, SUM(e.type='fav') favs, SUM(e.type='cart') carts FROM events e JOIN products p ON p.id=e.product_id WHERE e.created>? GROUP BY p.id ORDER BY views+favs*3+carts*5 DESC LIMIT 10", week).map(r => ({ ...r, names: JSON.parse(r.names) })),
      rates: rates(),
    };
  }],
  ['GET', '/api/admin/orders', async (ctx) => { admin(ctx); return { items: all('SELECT * FROM orders ORDER BY id DESC LIMIT 200').map(orderView) }; }],
  ['PUT', '/api/admin/orders/:id', async (ctx) => {
    admin(ctx);
    need(STATUSES.includes(ctx.body.status), 'status');
    const o = get('SELECT * FROM orders WHERE id=?', Number(ctx.params.id));
    need(o, 'gone', 404);
    need(o.status !== 'cancelled', 'status');
    if (ctx.body.status === o.status) return {};
    run('UPDATE orders SET status=? WHERE id=?', ctx.body.status, o.id);
    if (ctx.body.status === 'cancelled') for (const l of JSON.parse(o.items)) {
      const before = productRow(l.id);
      if (!before) continue;
      run('UPDATE products SET stock=stock+? WHERE id=?', l.qty, l.id);
      productChanged(before, productRow(l.id));
    }
    statusNotice(o.id);
    return {};
  }],
  ['GET', '/api/admin/products', async (ctx) => { admin(ctx); return { items: all('SELECT * FROM products ORDER BY created DESC').map(productView) }; }],
  ['POST', '/api/admin/products', async (ctx) => {
    admin(ctx);
    const values = productInput(ctx.body), image = saveImage(ctx.body.image);
    run('INSERT INTO products(category,gender,price,old,sizes,tags,names,descs,material,stock,active,image,slug,created) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
      ...values, image, `item-${crypto.randomBytes(5).toString('hex')}`, Date.now());
    return {};
  }],
  ['PUT', '/api/admin/products/:id', async (ctx) => {
    admin(ctx);
    const id = Number(ctx.params.id);
    const before = productRow(id);
    need(before, 'gone', 404);
    const values = productInput(ctx.body), image = ctx.body.image ? saveImage(ctx.body.image) : null;
    run('UPDATE products SET category=?,gender=?,price=?,old=?,sizes=?,tags=?,names=?,descs=?,material=?,stock=?,active=? WHERE id=?', ...values, id);
    if (image) run('UPDATE products SET image=? WHERE id=?', image, id);
    productChanged(before, productRow(id));
    return {};
  }],
  ['GET', '/api/admin/reviews', async (ctx) => { admin(ctx); return { items: reviewsQuery('') }; }],
  ['PUT', '/api/admin/reviews/:id', async (ctx) => {
    admin(ctx);
    run('UPDATE reviews SET reply=?, hidden=? WHERE id=?', str(ctx.body.reply, 600), ctx.body.hidden ? 1 : 0, Number(ctx.params.id));
    return {};
  }],
  ['GET', '/api/admin/customers', async (ctx) => {
    admin(ctx);
    return { items: all("SELECT id,name,email,phone,country,created,(SELECT COUNT(*) FROM orders o WHERE o.user_id=users.id) orders FROM users WHERE role='client' ORDER BY id DESC LIMIT 300")
      .map(u => ({ ...u, interests: all("SELECT query FROM events WHERE who=? AND query IS NOT NULL GROUP BY query ORDER BY MAX(created) DESC LIMIT 6", `u${u.id}`).map(r => r.query).join(', ') })) };
  }],
  ['GET', '/api/admin/issues', async (ctx) => { admin(ctx); return { items: all('SELECT * FROM issues ORDER BY done, created DESC LIMIT 200') }; }],
  ['PUT', '/api/admin/issues/:id', async (ctx) => { admin(ctx); run('UPDATE issues SET done=? WHERE id=?', ctx.body.done ? 1 : 0, Number(ctx.params.id)); return {}; }],
  ['GET', '/api/admin/mail', async (ctx) => { admin(ctx); return { ready: mailReady(), items: all('SELECT id,recipient,subject,status,error,created FROM mail ORDER BY id DESC LIMIT 100') }; }],
  ['POST', '/api/admin/mail-test', async (ctx) => {
    const u = admin(ctx), to = str(ctx.body.to, 120);
    need(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to), 'email');
    sendMail(to, 'VERMILION: проверка почты', `Письмо отправил администратор ${u.name}. Почта магазина работает.`);
    await flush();
    return {};
  }],
  ['GET', '/api/admin/backups', async (ctx) => { admin(ctx); return { items: listBackups() }; }],
  ['POST', '/api/admin/backups', async (ctx) => { admin(ctx); return { name: makeBackup(true) }; }],
  ['PUT', '/api/admin/rates', async (ctx) => {
    admin(ctx);
    const next = {};
    for (const k of Object.keys(DEFAULT_RATES)) { const v = k === 'USD' ? 1 : Number(ctx.body[k]); need(v > 0, 'price'); next[k] = v; }
    run("INSERT INTO settings VALUES('rates',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value", JSON.stringify(next));
    return {};
  }],
  ['POST', '/api/admin/telegram-test', async (ctx) => { admin(ctx); need(telegramReady(), 'telegram'); need(await notify('VERMILION: проверка связи прошла успешно.'), 'telegram'); return {}; }],
];
