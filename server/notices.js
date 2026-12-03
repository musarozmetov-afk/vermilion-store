// Тексты писем и уведомления клиентам: заказы, смена пароля, наличие и снижение цены.
import { all, get, run, rates } from './db.js';
import { sendMail, siteUrl } from './mailer.js';

const IDX = { ru: 0, en: 1, ky: 2 };
const L = (u, values) => values[IDX[u.lang] ?? 0];
export function money(u, usd) {
  const c = rates()[u.currency] ? u.currency : 'USD', v = usd * rates()[c];
  const n = ['USD', 'EUR'].includes(c) ? Math.round(v * 100) / 100 : Math.round(v / 10) * 10;
  return `${new Intl.NumberFormat(u.lang === 'en' ? 'en-US' : 'ru-RU', { maximumFractionDigits: 2 }).format(n)} ${c}`;
}
const hello = (u) => L(u, ['Здравствуйте', 'Hello', 'Саламатсызбы']) + `, ${u.name}!`;
const letter = (u, subject, lines) => sendMail(u.email, `VERMILION: ${subject}`, [hello(u), '', ...lines, '', 'VERMILION', siteUrl()].join('\n'));

export function resetLetter(u, token) {
  letter(u, L(u, ['восстановление пароля', 'password reset', 'сырсөздү калыбына келтирүү']), [
    L(u, ['Чтобы задать новый пароль, откройте ссылку. Она действует 1 час и срабатывает один раз.', 'Open this link to set a new password. It works once and expires in 1 hour.', 'Жаңы сырсөз коюу үчүн шилтемени ачыңыз. Ал 1 саат жарактуу жана бир жолу иштейт.']),
    `${siteUrl()}/reset#${token}`, '',
    L(u, ['Если вы этого не просили, ничего делать не нужно.', 'If you did not ask for this, ignore this email.', 'Эгер сиз сураган эмес болсоңуз, эч нерсе кылбаңыз.']),
  ]);
}

export function verifyLetter(u, token) {
  letter(u, L(u, ['подтвердите почту', 'confirm your email', 'почтаңызды ырастаңыз']), [
    L(u, ['Чтобы получать письма о заказах и вещах, подтвердите почту по ссылке. Она действует 48 часов.', 'Confirm your email to receive order and item updates. The link lasts 48 hours.', 'Буйрутма жана буюмдар тууралуу кат алуу үчүн почтаңызды ырастаңыз. Шилтеме 48 саат жарактуу.']),
    `${siteUrl()}/verify#${token}`, '',
    L(u, ['Если вы не регистрировались в VERMILION, не открывайте ссылку.', 'If you did not sign up for VERMILION, do not open the link.', 'Эгер VERMILION сайтына катталбасаңыз, шилтемени ачпаңыз.']),
  ]);
}

const STATUS = {
  new: ['принят', 'received', 'кабыл алынды'], packing: ['собирается', 'being packed', 'чогултулууда'], shipped: ['в пути', 'on its way', 'жолдо'],
  done: ['доставлен', 'delivered', 'жеткирилди'], cancelled: ['отменён', 'cancelled', 'жокко чыгарылды'],
};
export function orderLetter(userId, orderId) {
  const u = get('SELECT * FROM users WHERE id=?', userId), o = get('SELECT * FROM orders WHERE id=?', orderId);
  // Пока почта не подтверждена, письма не шлём: адрес может быть чужим.
  if (!u?.verified || !o) return;
  const title = `${L(u, ['заказ', 'order', 'буйрутма'])} №${o.id} ${L(u, STATUS[o.status])}`;
  const lines = JSON.parse(o.items).map(l => `- ${l.names[IDX[u.lang] ?? 0] || l.names[0]}, ${l.size === 'ONE' ? '' : l.size + ', '}${l.qty} × ${money(u, l.price)}`);
  letter(u, title, [
    title.charAt(0).toUpperCase() + title.slice(1) + '.', '', ...lines, '',
    `${L(u, ['Доставка', 'Delivery', 'Жеткирүү'])}: ${money(u, o.delivery)}`,
    ...(o.discount ? [`${L(u, ['Скидка', 'Discount', 'Арзандатуу'])}: ${money(u, o.discount)}`] : []),
    `${L(u, ['Итого', 'Total', 'Жалпы'])}: ${money(u, o.total)}`,
    o.paid === 'demo' ? L(u, ['Тестовая оплата: деньги не списаны.', 'Test payment: no money was charged.', 'Сыноо төлөмү: акча алынган жок.']) : L(u, ['Оплата при получении.', 'Pay on delivery.', 'Алганда төлөнөт.']),
    '', `${siteUrl()}/account?tab=orders`,
  ]);
}
export function statusNotice(orderId) {
  const o = get('SELECT * FROM orders WHERE id=?', orderId);
  if (!o?.user_id) return;
  run('INSERT INTO notices(user_id,kind,order_id,status,created) VALUES(?,?,?,?,?)', o.user_id, 'order', o.id, o.status, Date.now());
  orderLetter(o.user_id, o.id);
}

/** Вызывается после любого изменения товара. before и after: строки таблицы products. */
export function productChanged(before, after) {
  if (!after.active || after.stock < 1) return;
  const back = before.stock < 1;
  for (const w of all('SELECT w.price seen, w.token, u.* FROM watches w JOIN users u ON u.id=w.user_id WHERE w.product_id=?', after.id)) {
    const cheaper = after.price < w.seen;
    if (!back && !cheaper) continue;
    if (cheaper) run('UPDATE watches SET price=? WHERE user_id=? AND product_id=?', after.price, w.id, after.id);
    const kind = back ? 'stock' : 'price';
    run('INSERT INTO notices(user_id,kind,product_id,price,old,created) VALUES(?,?,?,?,?,?)', w.id, kind, after.id, after.price, cheaper ? w.seen : 0, Date.now());
    const names = JSON.parse(after.names), name = names[IDX[w.lang] ?? 0] || names[0];
    if (!w.verified) continue;
    const subject = back ? L(w, [`${name} снова в наличии`, `${name} is back in stock`, `${name} кайра сатыкта`]) : L(w, [`${name} подешевел(а)`, `${name} is now cheaper`, `${name} арзандады`]);
    letter(w, subject, [
      subject + '.',
      cheaper ? `${L(w, ['Было', 'Was', 'Мурда'])} ${money(w, w.seen)}, ${L(w, ['стало', 'now', 'азыр'])} ${money(w, after.price)}.` : `${L(w, ['Цена', 'Price', 'Баасы'])}: ${money(w, after.price)}.`,
      `${siteUrl()}/product/${after.id}`, '',
      L(w, ['Больше не следить за этой вещью:', 'Stop watching this item:', 'Бул буюмду көзөмөлдөөнү токтотуу:']), `${siteUrl()}/unsubscribe#${w.token}`,
    ]);
  }
}
