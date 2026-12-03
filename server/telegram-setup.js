import { env } from './env.js';

if (!env.TELEGRAM_BOT_TOKEN) {
  console.log('Сначала впишите TELEGRAM_BOT_TOKEN в файл .env');
} else {
  const r = await (await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/getUpdates`)).json();
  if (!r.ok) console.log('Telegram отклонил токен:', r.description);
  else {
    const chats = new Map(r.result.filter(u => u.message).map(u => [u.message.chat.id, u.message.chat.first_name || u.message.chat.title]));
    if (!chats.size) console.log('Напишите своему боту любое сообщение и запустите команду ещё раз.');
    for (const [id, name] of chats) console.log(`TELEGRAM_CHAT_ID=${id}   (${name})`);
  }
}
