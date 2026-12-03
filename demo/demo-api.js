// Демо-версия для GitHub Pages: сервера нет, всё хранится только в браузере посетителя.
import { CATALOG, RATES, SHIPPING } from './demo-data.js';
import { forEvents, similarTo, lookFor } from './rank.js';

const KEY = 'vermilion-demo';
const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
const db = { account: null, signedIn: false, orders: [], reviews: [], cards: [], watches: [], events: [], ...load() };
const keep = () => { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch { /* хранилище недоступно */ } };
const fail = (code, status = 400) => { throw Object.assign(new Error(code), { code, status }); };
const need = (ok, code, status) => { if (!ok) fail(code, status); };
const user = () => { need(db.signedIn && db.account, 'auth', 401); return db.account; };
const me = () => db.signedIn && db.account ? { ...db.account, role: 'client', verified: true, google: false } : null;
const text = (v, max = 200) => String(v ?? '').trim().slice(0, max);
const alerts = () => ({ watches: db.watches, unread: 0 });
const ratings = () => CATALOG.map(p => { const r = db.reviews.filter(x => x.product_id === p.id); return r.length ? { id: p.id, n: r.length, avg: Math.round(r.reduce((s, x) => s + x.rating, 0) / r.length * 10) / 10 } : null; }).filter(Boolean);

function quote(items, promo) {
  need(Array.isArray(items) && items.length, 'empty_cart');
  const lines = items.map(i => {
    const p = CATALOG.find(x => x.id === Number(i.id));
    need(p, 'gone'); need(p.sizes.includes(i.size), 'size'); need(i.qty >= 1 && i.qty <= 10, 'qty'); need(i.qty <= p.stock, 'stock');
    return { id: p.id, names: p.names, img: p.thumb, size: i.size, qty: i.qty, price: p.price };
  });
  const sum = lines.reduce((s, l) => s + l.price * l.qty, 0);
  const discount = text(promo).toUpperCase() === SHIPPING.promo && !db.orders.length ? Math.round(sum * SHIPPING.promoRate * 100) / 100 : 0;
  const delivery = sum - discount >= SHIPPING.freeFrom ? 0 : SHIPPING.fee;
  return { lines, sum, discount, delivery, total: Math.round((sum - discount + delivery) * 100) / 100 };
}

const routes = {
  'GET /api/boot': () => ({ products: CATALOG, ratings: ratings(), user: me(), google: false, rates: RATES, shipping: SHIPPING, payment: 'demo' }),
  'GET /api/geo': () => ({ country: null }),
  'POST /api/register': (b) => {
    need(text(b.name).length >= 2, 'name'); need(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text(b.email)), 'email'); need(String(b.password).length >= 8, 'password');
    // Пароль в демо намеренно не сохраняется.
    db.account = { id: 1, name: text(b.name, 60), email: text(b.email, 120).toLowerCase(), phone: text(b.phone, 30), address: '', state: {} };
    Object.assign(db, { signedIn: true, orders: [], cards: [] });
    return { user: me() };
  },
  'POST /api/login': (b) => {
    const login = text(b.login).toLowerCase(), digits = (v) => String(v).replace(/\D/g, '').slice(-9);
    need(db.account && (db.account.email === login || (digits(login).length === 9 && digits(db.account.phone) === digits(login))), 'credentials', 401);
    db.signedIn = true;
    return { user: me() };
  },
  'POST /api/logout': () => { db.signedIn = false; return {}; },
  'PUT /api/me': (b) => { const u = user(); need(text(b.name).length >= 2, 'name'); Object.assign(u, { name: text(b.name, 60), phone: text(b.phone, 30), address: text(b.address, 300) }); return { user: me() }; },
  'PUT /api/me/password': () => fail('demo'),
  'DELETE /api/me': () => { Object.assign(db, { account: null, signedIn: false, orders: [], cards: [], reviews: [], watches: [], events: [] }); return {}; },
  'PUT /api/state': (b) => { user().state = { favs: b.favs, cart: b.cart }; return {}; },
  'POST /api/events': (b) => { db.events = [{ type: b.type, product_id: Number(b.product) || null, query: text(b.query, 60) }, ...db.events].slice(0, 200); return {}; },
  'DELETE /api/events': () => { db.events = []; return {}; },
  'GET /api/recommend': () => forEvents(CATALOG, db.events),
  'GET /api/similar': (_, id) => ({ items: similarTo(CATALOG, id) }),
  'GET /api/look': (_, id) => ({ items: lookFor(CATALOG, id) }),
  'GET /api/reviews': (_, id, q) => ({ items: db.reviews.filter(r => !q.has('product') || r.product_id === Number(q.get('product'))) }),
  'POST /api/reviews': (b) => { const u = user(); need(b.rating >= 1 && b.rating <= 5, 'rating'); need(text(b.text).length >= 5, 'text'); db.reviews.unshift({ id: Date.now(), name: u.name, product_id: Number(b.product) || 0, rating: Number(b.rating), text: text(b.text, 1000), reply: '', created: Date.now() }); return {}; },
  'GET /api/cards': () => { user(); return { items: db.cards }; },
  'POST /api/cards': (b) => { user(); need(/^(0[1-9]|1[0-2])\/\d\d$/.test(b.exp), 'expiry'); db.cards.unshift({ id: Date.now(), brand: text(b.brand, 20), last4: text(b.last4, 4), exp: b.exp }); return {}; },
  'DELETE /api/cards': (_, id) => { db.cards = db.cards.filter(c => c.id !== id); return {}; },
  'POST /api/quote': (b) => quote(b.items, b.promo),
  'POST /api/orders': (b) => {
    user(); need(text(b.name).length >= 2, 'name'); need(text(b.phone).replace(/\D/g, '').length >= 7, 'phone'); need(text(b.address).length >= 5, 'address');
    const q = quote(b.items, b.promo);
    if (b.method === 'card') { const card = db.cards.find(c => c.id === Number(b.card)); need(card, 'card'); need(card.last4 !== '0002', 'declined'); }
    const id = db.orders.length + 1;
    db.orders.unshift({ id, items: q.lines, total: q.total, status: 'new', created: Date.now() });
    return { id };
  },
  'GET /api/orders': () => { user(); return { items: db.orders }; },
  'GET /api/alerts': () => alerts(),
  'POST /api/watches': (b) => { user(); db.watches = [...new Set([...db.watches, Number(b.product)])]; return alerts(); },
  'DELETE /api/watches': (_, id) => { db.watches = db.watches.filter(x => x !== id); return alerts(); },
  'GET /api/notices': () => ({ items: [] }),
  'PUT /api/notices/read': () => ({}),
};

export async function demo(method, address, body) {
  const url = new URL(address, location.origin);
  const parts = /^(.*?)(?:\/(\d+))?$/.exec(url.pathname);
  const handler = routes[`${method} ${parts[1]}`];
  // Всё, чему нужен настоящий сервер (письма, жалобы, восстановление пароля), честно сообщает об этом.
  if (!handler) { if (url.pathname === '/api/issues' && body.kind === 'error') return {}; fail('demo'); }
  const result = handler(body, Number(parts[2]), url.searchParams);
  keep();
  return structuredClone(result);
}
