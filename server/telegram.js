import { env } from './env.js';

export const telegramReady = () => Boolean(env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_CHAT_ID);
let queue = Promise.resolve();

/** Отправляет простой текст владельцу. Пароли и данные карт сюда не передаются. */
export function notify(text) {
  if (!telegramReady()) return Promise.resolve(false);
  queue = queue.then(async () => {
    try {
      const r = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
        method: 'POST', headers: { 'content-type': 'application/json' }, signal: AbortSignal.timeout(8000),
        body: JSON.stringify({ chat_id: env.TELEGRAM_CHAT_ID, text: String(text).slice(0, 3800) }),
      });
      if (!r.ok) console.warn('Telegram: ошибка', r.status);
      return r.ok;
    } catch (e) { console.warn('Telegram недоступен:', e.name); return false; }
  });
  return queue;
}

const searches = new Map();
export const trackSearch = (q) => searches.set(q, (searches.get(q) || 0) + 1);
setInterval(() => {
  if (!searches.size) return;
  const top = [...searches].sort((a, b) => b[1] - a[1]).slice(0, 15);
  searches.clear();
  notify('Что искали за последние 30 минут:\n' + top.map(([q, n]) => `• ${q}: ${n}`).join('\n'));
}, 30 * 60e3).unref();
