import crypto from 'node:crypto';
import { get, run } from './db.js';
import { env } from './env.js';

export function hash(password) {
  const salt = crypto.randomBytes(16);
  return `${salt.toString('hex')}:${crypto.scryptSync(password, salt, 64).toString('hex')}`;
}
export function verify(password, stored) {
  const [salt, key] = stored.split(':');
  return crypto.timingSafeEqual(Buffer.from(key, 'hex'), crypto.scryptSync(password, Buffer.from(salt, 'hex'), 64));
}
export const digest = (t) => crypto.createHash('sha256').update(t).digest('hex');
export const cookies = (req) => Object.fromEntries((req.headers.cookie || '').split(';').map(c => c.trim().split('=')).filter(c => c[1]));
const cookie = (v, age) => `sid=${v}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}${env.SECURE_COOKIES === '1' ? '; Secure' : ''}`;

export function startSession(res, userId) {
  const token = crypto.randomBytes(32).toString('base64url');
  run('DELETE FROM sessions WHERE expires < ?', Date.now());
  run('INSERT INTO sessions VALUES(?,?,?)', digest(token), userId, Date.now() + 30 * 864e5);
  res.setHeader('set-cookie', cookie(token, 30 * 86400));
}
export function endSession(req, res) {
  const t = cookies(req).sid;
  if (t) run('DELETE FROM sessions WHERE token=?', digest(t));
  res.setHeader('set-cookie', cookie('', 0));
}
export function currentUser(req) {
  const t = cookies(req).sid;
  return t ? get('SELECT u.* FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token=? AND s.expires>?', digest(t), Date.now()) : undefined;
}
export const publicUser = (u) => u ? { id: u.id, email: u.email, name: u.name, phone: u.phone, role: u.role, address: u.address, verified: !!u.verified, google: !!u.google, state: JSON.parse(u.state || '{}') } : null;

export function ensureAdmin() {
  const email = (env.ADMIN_EMAIL || '').toLowerCase();
  run("UPDATE users SET verified=1 WHERE role='admin'");
  if (!email || !env.ADMIN_PASSWORD || get('SELECT 1 FROM users WHERE email=?', email)) return;
  run('INSERT INTO users(email,name,pass,role,created,verified) VALUES(?,?,?,?,?,1)', email, 'Администратор', hash(env.ADMIN_PASSWORD), 'admin', Date.now());
}

const hits = new Map();
export function limited(key, max, windowMs) {
  const now = Date.now();
  if (hits.size > 10000) hits.clear();
  const list = (hits.get(key) || []).filter(t => now - t < windowMs);
  list.push(now);
  hits.set(key, list);
  return list.length > max;
}
