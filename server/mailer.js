// Отправка писем по SMTP без сторонних библиотек. Пока SMTP не настроен, письма сохраняются в data/outbox.
import net from 'node:net';
import tls from 'node:tls';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { env, DATA } from './env.js';
import { all, run } from './db.js';

export const mailReady = () => Boolean(env.SMTP_HOST && (env.MAIL_FROM || env.SMTP_USER));
export const siteUrl = () => (env.SITE_URL || `http://localhost:${env.PORT || 3000}`).replace(/\/+$/, '');
const safeAddress = (a) => /^[^\s@<>(),;:"\\[\]]+@[^\s@<>(),;:"\\[\]]+$/.test(a);

// Тема на русском кодируется кусками, чтобы строки заголовка не были слишком длинными.
const word = (text) => (Array.from(text.replace(/[\r\n]+/g, ' ')).join('').match(/.{1,20}/gu) || [''])
  .map(part => `=?UTF-8?B?${Buffer.from(part).toString('base64')}?=`).join('\r\n ');

export function compose(from, to, subject, text) {
  return [
    `From: VERMILION <${from}>`, `To: <${to}>`, `Subject: ${word(subject)}`, `Date: ${new Date().toUTCString()}`,
    `Message-ID: <${crypto.randomUUID()}@${from.split('@')[1]}>`, 'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=utf-8', 'Content-Transfer-Encoding: base64', '',
    Buffer.from(text).toString('base64').replace(/.{76}/g, '$&\r\n'),
  ].join('\r\n');
}

export async function smtpSend(to, subject, text) {
  const host = env.SMTP_HOST, port = Number(env.SMTP_PORT) || 465, from = env.MAIL_FROM || env.SMTP_USER;
  const local = host === '127.0.0.1' || host === 'localhost';
  const servername = net.isIP(host) ? undefined : host;
  let socket, buffer = '', waiting = null, failure = null;
  const pump = () => {
    if (!waiting) return;
    const m = /(?:^|\n)(\d{3}) [^\n]*\n/.exec(buffer);
    if (m) {
      const reply = buffer.slice(0, m.index + m[0].length);
      buffer = buffer.slice(reply.length);
      const w = waiting; waiting = null; w.resolve({ code: Number(m[1]), reply });
    } else if (failure) { const w = waiting; waiting = null; w.reject(failure); }
  };
  const onData = (d) => { buffer += d; pump(); };
  const fail = (e) => { failure ||= e instanceof Error ? e : new Error('соединение закрыто'); pump(); };
  const attach = (s) => {
    socket = s;
    s.on('data', onData); s.on('error', fail); s.on('close', fail);
    s.setTimeout(15000, () => { fail(new Error('почтовый сервер не отвечает')); s.destroy(); });
  };
  const read = (...codes) => new Promise((resolve, reject) => { waiting = { resolve, reject }; pump(); })
    .then(r => { if (!codes.includes(r.code)) throw new Error(`SMTP ${r.reply.trim().slice(0, 160)}`); return r; });
  const cmd = (line, ...codes) => { socket.write(line + '\r\n'); return read(...codes); };

  try {
    let secure = port === 465;
    attach(secure ? tls.connect({ host, port, servername }) : net.connect({ host, port }));
    await read(220);
    const hello = await cmd('EHLO vermilion', 250);
    if (!secure && /STARTTLS/i.test(hello.reply)) {
      await cmd('STARTTLS', 220);
      socket.removeListener('data', onData); socket.removeListener('close', fail); socket.setTimeout(0);
      buffer = '';
      attach(tls.connect({ socket, host, servername }));
      secure = true;
      await cmd('EHLO vermilion', 250);
    }
    if (!secure && !local) throw new Error('сервер не поддерживает шифрование, пароль не отправлен');
    if (env.SMTP_USER) await cmd(`AUTH PLAIN ${Buffer.from(`\0${env.SMTP_USER}\0${env.SMTP_PASS || ''}`).toString('base64')}`, 235);
    await cmd(`MAIL FROM:<${from}>`, 250);
    await cmd(`RCPT TO:<${to}>`, 250, 251);
    await cmd('DATA', 354);
    await cmd(compose(from, to, subject, text) + '\r\n.', 250);
    socket.write('QUIT\r\n');
  } finally { socket?.end(); }
}

let current = Promise.resolve();
async function work() {
  for (const m of all("SELECT * FROM mail WHERE status='pending' AND next_try<=? ORDER BY id LIMIT 20", Date.now())) {
    try {
      if (mailReady()) await smtpSend(m.recipient, m.subject, m.body);
      else {
        const dir = path.join(DATA, 'outbox');
        fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(path.join(dir, `${m.created}-${m.id}.txt`), `Кому: ${m.recipient}\nТема: ${m.subject}\n\n${m.body}\n`);
      }
      // Текст отправленного письма не храним: в нём может быть ссылка для смены пароля.
      run("UPDATE mail SET status=?, body='', error='' WHERE id=?", mailReady() ? 'sent' : 'saved', m.id);
    } catch (e) {
      const attempts = m.attempts + 1, over = attempts >= 5;
      run('UPDATE mail SET attempts=?, status=?, error=?, next_try=?, body=? WHERE id=?',
        attempts, over ? 'failed' : 'pending', String(e.message).slice(0, 200), Date.now() + attempts * 60000, over ? '' : m.body, m.id);
      console.warn('Письмо не отправлено:', e.message);
    }
  }
}
export const flush = () => (current = current.then(work).catch(e => console.error(e)));

export function sendMail(recipient, subject, body) {
  if (!safeAddress(recipient)) return;
  run('INSERT INTO mail(recipient,subject,body,created) VALUES(?,?,?,?)', recipient, subject, body, Date.now());
  flush();
}
setInterval(flush, 60000).unref();
