import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { pathToFileURL } from 'node:url';
import { env, ROOT, DATA } from './server/env.js';
import { routes, Fail } from './server/api.js';
import { currentUser, ensureAdmin } from './server/auth.js';
import { scheduleBackups } from './server/backup.js';

const PUBLIC = path.join(ROOT, 'public');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
const compiled = routes.map(([method, pattern, fn]) => ({ method, fn, re: new RegExp('^' + pattern.replace(/:(\w+)/g, '(?<$1>\\d+)') + '$') }));
const gz = new Map();

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', c => { size += c.length; if (size > 6e6) { reject(new Fail(413, 'big')); req.pause(); } else chunks.push(c); });
    req.on('end', () => {
      try { const b = JSON.parse(Buffer.concat(chunks).toString() || '{}'); resolve(b && typeof b === 'object' ? b : {}); }
      catch { reject(new Fail(400, 'json')); }
    });
    req.on('error', reject);
  });
}

function json(res, status, data) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(data));
}

async function api(req, res, url) {
  const route = compiled.find(r => r.method === req.method && r.re.test(url.pathname));
  if (!route) return json(res, 404, { error: 'not_found' });
  try {
    let body = {};
    if (req.method !== 'GET') {
      const origin = req.headers.origin;
      if (origin && URL.parse(origin)?.host !== req.headers.host) throw new Fail(403, 'forbidden');
      if (!String(req.headers['content-type']).startsWith('application/json')) throw new Fail(415, 'json');
      body = await readBody(req);
    }
    const ctx = { req, res, url, body, params: url.pathname.match(route.re).groups || {}, user: currentUser(req), visitor: String(req.headers['x-visitor'] || '') };
    const result = await route.fn(ctx);
    if (!res.headersSent) json(res, 200, result);
  } catch (e) {
    if (e instanceof Fail) return json(res, e.status, { error: e.code });
    console.error(e);
    json(res, 500, { error: 'server' });
  }
}

function file(req, res, url) {
  let rel;
  try { rel = decodeURIComponent(url.pathname); } catch { res.writeHead(400); return res.end(); }
  if (rel.includes('\0')) { res.writeHead(400); return res.end(); }
  const uploads = rel.startsWith('/uploads/');
  const base = uploads ? path.join(DATA, 'uploads') : PUBLIC;
  let target = path.join(base, uploads ? rel.slice(9) : rel);
  if (!target.startsWith(base + path.sep) || !fs.statSync(target, { throwIfNoEntry: false })?.isFile()) {
    if (path.extname(rel)) { res.writeHead(404); return res.end('Not found'); }
    target = path.join(PUBLIC, 'index.html');
  }
  const ext = path.extname(target), stat = fs.statSync(target), tag = `"${stat.size}-${Math.floor(stat.mtimeMs)}"`;
  const headers = { 'content-type': TYPES[ext] || 'application/octet-stream', etag: tag, 'cache-control': /\.(webp|jpg|png|woff2)$/.test(ext) ? 'public, max-age=604800' : 'no-cache' };
  if (req.headers['if-none-match'] === tag) { res.writeHead(304, headers); return res.end(); }
  if (/\.(html|js|css|json|svg)$/.test(ext) && /\bgzip\b/.test(req.headers['accept-encoding'] || '')) {
    const key = target + tag;
    if (!gz.has(key)) gz.set(key, zlib.gzipSync(fs.readFileSync(target)));
    res.writeHead(200, { ...headers, 'content-encoding': 'gzip', vary: 'accept-encoding' });
    return res.end(gz.get(key));
  }
  res.writeHead(200, headers);
  fs.createReadStream(target).pipe(res);
}

export function createServer() {
  ensureAdmin();
  return http.createServer((req, res) => {
    res.setHeader('x-content-type-options', 'nosniff');
    res.setHeader('referrer-policy', 'same-origin');
    res.setHeader('x-frame-options', 'DENY');
    res.setHeader('content-security-policy', "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'");
    const url = URL.parse(req.url, 'http://local');
    if (!url) { res.writeHead(400); return res.end(); }
    if (url.pathname.startsWith('/api/')) return api(req, res, url);
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); return res.end(); }
    file(req, res, url);
  });
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const port = Number(env.PORT) || 3000;
  const app = createServer();
  scheduleBackups();
  app.listen(port, env.HOST || undefined, () => console.log(`\n  VERMILION работает: http://localhost:${port}\n  Панель управления: http://localhost:${port}/admin\n  Логин и пароль администратора записаны в файле .env\n`));
}
