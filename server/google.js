// Вход через Google (OpenID Connect). Включается, когда в .env заданы GOOGLE_CLIENT_ID и GOOGLE_CLIENT_SECRET.
import crypto from 'node:crypto';
import { env } from './env.js';
import { get, run } from './db.js';
import * as auth from './auth.js';
import { siteUrl } from './mailer.js';

export const googleReady = () => Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);
const redirectUri = () => `${siteUrl()}/api/auth/google/callback`;
const safeNext = (n) => /^\/(?![\/\\])[\w\-/?=&]*$/.test(n || '') ? n : '/account';
const flowCookie = (value, age) => `gflow=${value}; Path=/api/auth/google; HttpOnly; SameSite=Lax; Max-Age=${age}${env.SECURE_COOKIES === '1' ? '; Secure' : ''}`;
const redirect = (res, location) => { res.writeHead(302, { location, 'cache-control': 'no-store' }); res.end(); };

export function start(ctx) {
  if (!googleReady()) return redirect(ctx.res, '/account?mode=login');
  const state = crypto.randomBytes(24).toString('base64url');
  ctx.res.setHeader('set-cookie', flowCookie(`${state}|${encodeURIComponent(safeNext(ctx.url.searchParams.get('next')))}`, 600));
  const params = new URLSearchParams({ client_id: env.GOOGLE_CLIENT_ID, redirect_uri: redirectUri(), response_type: 'code', scope: 'openid email profile', state, prompt: 'select_account' });
  redirect(ctx.res, `https://accounts.google.com/o/oauth2/v2/auth?${params}`);
}

function signIn(info) {
  const email = String(info.email).toLowerCase();
  let u = get('SELECT * FROM users WHERE google=?', info.sub);
  if (u) return u.id;
  u = get('SELECT * FROM users WHERE email=?', email);
  if (u) {
    // Неподтверждённый аккаунт мог создать посторонний с чужой почтой: закрываем ему доступ.
    if (!u.verified) {
      run("UPDATE users SET pass=?, phone='', phone_key='', address='' WHERE id=?", auth.hash(crypto.randomUUID()), u.id);
      run('DELETE FROM sessions WHERE user_id=?', u.id);
      run('DELETE FROM cards WHERE user_id=?', u.id);
    }
    run('UPDATE users SET google=?, verified=1 WHERE id=?', info.sub, u.id);
    return u.id;
  }
  const name = String(info.name || email.split('@')[0]).slice(0, 60);
  return Number(run('INSERT INTO users(email,name,pass,google,verified,created) VALUES(?,?,?,?,1,?)', email, name, auth.hash(crypto.randomUUID()), info.sub, Date.now()).lastInsertRowid);
}

export async function callback(ctx, onUser) {
  const fail = () => redirect(ctx.res, '/account?mode=login&google=fail');
  const [state, next] = (auth.cookies(ctx.req).gflow || '').split('|');
  const code = ctx.url.searchParams.get('code');
  if (!googleReady() || !code || !state || state !== ctx.url.searchParams.get('state')) return fail();
  let info;
  try {
    // id_token получен напрямую от Google по HTTPS в обмен на наш секрет.
    const r = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST', signal: AbortSignal.timeout(8000),
      body: new URLSearchParams({ code, client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET, redirect_uri: redirectUri(), grant_type: 'authorization_code' }),
    });
    const token = await r.json();
    info = JSON.parse(Buffer.from(token.id_token.split('.')[1], 'base64url').toString());
  } catch { return fail(); }
  const issuer = ['https://accounts.google.com', 'accounts.google.com'].includes(info.iss);
  if (!issuer || info.aud !== env.GOOGLE_CLIENT_ID || info.exp * 1000 < Date.now() || info.email_verified !== true || !info.sub) return fail();
  const id = signIn(info);
  auth.startSession(ctx.res, id);
  ctx.res.setHeader('set-cookie', [ctx.res.getHeader('set-cookie'), flowCookie('', 0)]);
  onUser(id);
  redirect(ctx.res, safeNext(decodeURIComponent(next || '')));
}
