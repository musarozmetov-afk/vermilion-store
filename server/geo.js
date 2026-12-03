import net from 'node:net';
import { env } from './env.js';
const cache = new Map();

export function clientIp(req) {
  // Последний адрес в X-Forwarded-For добавлен самим прокси, ему можно доверять.
  const fwd = env.TRUST_PROXY === '1' && req.headers['x-forwarded-for']?.split(',').at(-1).trim();
  return (fwd || req.socket.remoteAddress || '').replace(/^::ffff:/, '');
}
const isPrivate = (ip) => !net.isIP(ip) || /^(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|::1$|fc|fd|fe80)/i.test(ip);

export async function countryOf(req) {
  if (env.TRUST_PROXY === '1') {
    const h = req.headers['cf-ipcountry'] || req.headers['x-vercel-ip-country'];
    if (h && /^[A-Z]{2}$/.test(h)) return h;
  }
  const ip = clientIp(req);
  if (env.GEO_LOOKUP !== 'on' || isPrivate(ip)) return null;
  if (cache.has(ip)) return cache.get(ip);
  try {
    const r = await fetch(`https://ipwho.is/${encodeURIComponent(ip)}?fields=success,country_code`, { signal: AbortSignal.timeout(2500) });
    const j = await r.json();
    const code = j.success ? j.country_code : null;
    if (cache.size > 5000) cache.clear();
    cache.set(ip, code);
    return code;
  } catch { return null; }
}
