import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import { DATA } from './env.js';
import { CATALOG } from './catalog.js';

export const db = new DatabaseSync(path.join(DATA, 'store.db'));
db.exec(`
PRAGMA journal_mode=WAL;
PRAGMA foreign_keys=ON;
CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY, email TEXT UNIQUE NOT NULL, name TEXT NOT NULL, phone TEXT DEFAULT '',
  pass TEXT NOT NULL, role TEXT DEFAULT 'client', country TEXT DEFAULT '', address TEXT DEFAULT '', state TEXT DEFAULT '{}', created INTEGER);
CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, user_id INTEGER REFERENCES users(id) ON DELETE CASCADE, expires INTEGER);
CREATE TABLE IF NOT EXISTS products(id INTEGER PRIMARY KEY, slug TEXT UNIQUE, category TEXT, gender TEXT, price REAL, old REAL DEFAULT 0,
  sizes TEXT, tags TEXT, names TEXT, descs TEXT, material TEXT, image TEXT DEFAULT '', stock INTEGER DEFAULT 12, active INTEGER DEFAULT 1, created INTEGER);
CREATE TABLE IF NOT EXISTS cards(id INTEGER PRIMARY KEY, user_id INTEGER REFERENCES users(id) ON DELETE CASCADE, brand TEXT, last4 TEXT, exp TEXT, token TEXT, created INTEGER);
CREATE TABLE IF NOT EXISTS orders(id INTEGER PRIMARY KEY, user_id INTEGER REFERENCES users(id) ON DELETE SET NULL, items TEXT, total REAL, delivery REAL, discount REAL,
  method TEXT, paid TEXT, status TEXT DEFAULT 'new', contact TEXT, created INTEGER);
CREATE TABLE IF NOT EXISTS reviews(id INTEGER PRIMARY KEY, user_id INTEGER REFERENCES users(id) ON DELETE CASCADE, product_id INTEGER, rating INTEGER, text TEXT,
  reply TEXT DEFAULT '', hidden INTEGER DEFAULT 0, created INTEGER);
CREATE TABLE IF NOT EXISTS events(id INTEGER PRIMARY KEY, who TEXT, type TEXT, product_id INTEGER, query TEXT, created INTEGER);
CREATE INDEX IF NOT EXISTS events_who ON events(who, created);
CREATE TABLE IF NOT EXISTS issues(id INTEGER PRIMARY KEY, kind TEXT, message TEXT, page TEXT, contact TEXT, count INTEGER DEFAULT 1, done INTEGER DEFAULT 0, created INTEGER);
CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, value TEXT);
CREATE TABLE IF NOT EXISTS resets(token TEXT PRIMARY KEY, user_id INTEGER REFERENCES users(id) ON DELETE CASCADE, expires INTEGER);
CREATE TABLE IF NOT EXISTS watches(user_id INTEGER REFERENCES users(id) ON DELETE CASCADE, product_id INTEGER, price REAL, token TEXT UNIQUE, created INTEGER, PRIMARY KEY(user_id, product_id));
CREATE TABLE IF NOT EXISTS notices(id INTEGER PRIMARY KEY, user_id INTEGER REFERENCES users(id) ON DELETE CASCADE, kind TEXT, product_id INTEGER, order_id INTEGER, status TEXT, price REAL, old REAL, seen INTEGER DEFAULT 0, created INTEGER);
CREATE TABLE IF NOT EXISTS verifications(token TEXT PRIMARY KEY, user_id INTEGER REFERENCES users(id) ON DELETE CASCADE, expires INTEGER);
CREATE TABLE IF NOT EXISTS mail(id INTEGER PRIMARY KEY, recipient TEXT, subject TEXT, body TEXT, status TEXT DEFAULT 'pending', error TEXT DEFAULT '', attempts INTEGER DEFAULT 0, next_try INTEGER DEFAULT 0, created INTEGER);
`);
// Добавляем новые столбцы в базу, созданную прошлой версией.
const columns = db.prepare('PRAGMA table_info(users)').all().map(c => c.name);
if (!columns.includes('lang')) db.exec("ALTER TABLE users ADD COLUMN lang TEXT DEFAULT 'ru'");
if (!columns.includes('currency')) db.exec("ALTER TABLE users ADD COLUMN currency TEXT DEFAULT 'USD'");

export const phoneKey = (v) => { const d = String(v || '').replace(/\D/g, ''); return d.length >= 9 ? d.slice(-9) : ''; };
if (!columns.includes('verified')) db.exec('ALTER TABLE users ADD COLUMN verified INTEGER DEFAULT 0');
if (!columns.includes('google')) db.exec("ALTER TABLE users ADD COLUMN google TEXT DEFAULT ''");
if (!columns.includes('phone_key')) {
  db.exec("ALTER TABLE users ADD COLUMN phone_key TEXT DEFAULT ''");
  for (const u of db.prepare('SELECT id, phone FROM users').all()) db.prepare('UPDATE users SET phone_key=? WHERE id=?').run(phoneKey(u.phone), u.id);
}

export const all = (sql, ...a) => db.prepare(sql).all(...a);
export const get = (sql, ...a) => db.prepare(sql).get(...a);
export const run = (sql, ...a) => db.prepare(sql).run(...a);

if (!get('SELECT 1 FROM products LIMIT 1')) {
  const now = Date.now();
  CATALOG.forEach((p, i) => run(
    'INSERT INTO products(slug,category,gender,price,old,sizes,tags,names,descs,material,created) VALUES(?,?,?,?,?,?,?,?,?,?,?)',
    p.slug, p.category, p.gender, p.price, p.old, JSON.stringify(p.sizes), JSON.stringify(p.tags),
    JSON.stringify(p.names), JSON.stringify(p.descs), p.material, now - i * 36e5));
}

export const DEFAULT_RATES = { USD: 1, KGS: 87.5, KZT: 520, RUB: 92, UZS: 12800, EUR: 0.92 };
export const rates = () => ({ ...DEFAULT_RATES, ...JSON.parse(get("SELECT value FROM settings WHERE key='rates'")?.value || '{}') });

export function productView(r) {
  const own = Boolean(r.image);
  const base = `/img/products/${r.slug}`;
  return {
    id: r.id, slug: r.slug, category: r.category, gender: r.gender, price: r.price, old: r.old,
    sizes: JSON.parse(r.sizes), tags: JSON.parse(r.tags), names: JSON.parse(r.names), descs: JSON.parse(r.descs),
    material: r.material, stock: r.stock, active: !!r.active, created: r.created,
    img: own ? r.image : `${base}.webp`, thumb: own ? r.image : `${base}-s.webp`, wide: own ? r.image : `${base}-w.webp`,
  };
}
