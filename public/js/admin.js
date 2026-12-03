// Панель управления владельца.
import { $, $$, html, icon, state, api, toast, modal, field, onSubmit, errorText } from './core.js';
import { t } from './i18n.js';
import { CATS } from './shop.js';
import { rerender, reload } from './main.js';

const TABS = { overview: 'Обзор', orders: 'Заказы', products: 'Товары', reviews: 'Отзывы', customers: 'Клиенты', issues: 'Ошибки и жалобы', mail: 'Письма', settings: 'Настройки' };
const usd = (v) => `$${Math.round(v * 100) / 100}`;
const when = (ms) => new Date(ms).toLocaleString('ru-RU', { dateStyle: 'short', timeStyle: 'short' });
const table = (cols, rows) => rows.length ? html`<div class="scroll"><table class="data"><tr>${cols.map(c => html`<th>${c}</th>`)}</tr>${rows.map(r => html`<tr>${r.map(v => html`<td>${v}</td>`)}</tr>`)}</table></div>` : html`<p class="empty-line">Пока пусто.</p>`;

const readImage = (file) => new Promise((resolve, reject) => {
  const url = URL.createObjectURL(file), img = new Image();
  img.onload = () => {
    const k = Math.min(1, 1200 / Math.max(img.width, img.height)), c = document.createElement('canvas');
    c.width = img.width * k; c.height = img.height * k; c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    URL.revokeObjectURL(url); resolve(c.toDataURL('image/webp', 0.85));
  };
  img.onerror = () => reject(Object.assign(new Error(), { code: 'image' }));
  img.src = url;
});

function editor(p) {
  const select = (name, options, value) => html`<select name="${name}">${options.map(([v, l]) => html`<option value="${v}" ${v === value ? 'selected' : ''}>${l}</option>`)}</select>`;
  const d = modal(html`<h2>${p ? 'Изменить товар' : 'Новый товар'}</h2><form class="editor">
    ${field('Название (рус.)', 'n0', 'required maxlength="80"', p?.names[0])}<div class="cols">${field('Название (англ.)', 'n1', 'maxlength="80"', p?.names[1])}${field('Название (кырг.)', 'n2', 'maxlength="80"', p?.names[2])}</div>
    ${['Описание (рус.)', 'Описание (англ.)', 'Описание (кырг.)'].map((l, i) => html`<label class="field"><span>${l}</span><textarea name="d${i}" rows="2" maxlength="600">${p?.descs[i]}</textarea></label>`)}
    <div class="cols"><label class="field"><span>Категория</span>${select('category', CATS.map(c => [c, t(c)]), p?.category)}</label><label class="field"><span>Для кого</span>${select('gender', [['women', t('women')], ['men', t('men')], ['unisex', t('unisex')]], p?.gender)}</label></div>
    <div class="cols">${field('Цена, $', 'price', 'type="number" min="1" step="0.01" required', p?.price)}${field('Старая цена, $', 'old', 'type="number" min="0" step="0.01"', p?.old || '')}${field('Остаток', 'stock', 'type="number" min="0" step="1" required', p?.stock ?? 10)}</div>
    ${field('Размеры через запятую', 'sizes', 'required', p?.sizes.join(', ') ?? 'S, M, L')}${field('Метки для рекомендаций (red, winter)', 'tags', '', p?.tags.join(', '))}${field('Материал', 'material', 'maxlength="30"', p?.material)}
    <label class="field"><span>Фото ${p ? '(оставьте пустым, чтобы не менять)' : ''}</span><input type="file" name="photo" accept="image/jpeg,image/png,image/webp" ${p ? '' : 'required'}></label>
    <label class="check"><input type="checkbox" name="active" ${!p || p.active ? 'checked' : ''}><span>Показывать в магазине</span></label>
    <p class="form-error" role="alert"></p><button class="btn big">Сохранить</button></form>`);
  onSubmit($('form', d), async (f, form) => {
    const file = form.photo.files[0];
    const body = { ...f, photo: undefined, names: [f.n0, f.n1, f.n2], descs: [f.d0, f.d1, f.d2], active: f.active === 'on', image: file ? await readImage(file) : undefined };
    await api(p ? 'PUT' : 'POST', p ? `/api/admin/products/${p.id}` : '/api/admin/products', body);
    d.close(); await reload(); toast('Сохранено'); rerender();
  });
}

export async function admin(_, q) {
  if (!state.user) return { redirect: '/account?mode=login&next=/admin' };
  if (state.user.role !== 'admin') return null;
  const tab = TABS[q.get('tab')] ? q.get('tab') : 'overview';
  const data = await api('GET', `/api/admin/${tab === 'settings' ? 'overview' : tab}`);
  const items = data.items || [];
  const backups = tab === 'settings' ? (await api('GET', '/api/admin/backups')).items : [];
  let body;
  if (tab === 'overview') {
    const max = Math.max(1, ...data.days.map(d => d.n));
    body = html`<div class="stats">${[['Выручка по заказам', usd(data.revenue)], ['Заказы', data.orders], ['Клиенты', data.customers], ['Открытые жалобы', data.issues]].map(([l, v]) => html`<div class="stat reveal"><b>${v}</b><span>${l}</span></div>`)}</div>
      <div class="two"><div class="panel"><h3>Действия клиентов за 7 дней</h3>${data.days.length ? html`<div class="bars">${data.days.map(d => html`<div><i style="height:${d.n / max * 100}%"></i><b>${d.n}</b><span>${d.d.slice(5)}</span></div>`)}</div>` : html`<p class="empty-line">Данные появятся, когда клиенты разрешат персональные подборки.</p>`}</div>
      <div class="panel"><h3>Что ищут</h3>${table(['Запрос', 'Раз'], data.searches.map(s => [s.query, s.n]))}</div></div>
      <div class="panel"><h3>Интересные товары</h3>${table(['Товар', 'Просмотры', 'В избранное', 'В корзину'], data.popular.map(p => [html`<a class="link" href="/product/${p.id}">${p.names[0]}</a>`, p.views, p.favs, p.carts]))}</div>`;
  }
  if (tab === 'orders') body = table(['№', 'Дата', 'Клиент', 'Состав', 'Сумма', 'Оплата', 'Статус'], items.map(o => [o.id, when(o.created), html`${o.contact.name}<small>${o.contact.phone}</small><small>${o.contact.address}</small>`, o.items.map(l => html`<small>${l.names[0]}, ${l.size} × ${l.qty}</small>`), usd(o.total), o.paid === 'demo' ? `тест, ${o.method}` : 'при получении',
    html`<select data-order="${o.id}" ${o.status === 'cancelled' ? 'disabled' : ''}>${['new', 'packing', 'shipped', 'done', 'cancelled'].map(s => html`<option value="${s}" ${s === o.status ? 'selected' : ''}>${t('st_' + s)}</option>`)}</select>`]));
  if (tab === 'products') body = html`<button class="btn" data-new>${icon('plus')} Добавить товар</button>${table(['', 'Товар', 'Цена', 'Остаток', 'Статус', ''], items.map(p => [html`<img src="${p.thumb}" alt="" width="44" height="58" loading="lazy">`, html`${p.names[0]}<small>${t(p.category)}</small>`, usd(p.price), p.stock, p.active ? 'в продаже' : 'скрыт', html`<button class="link" data-edit="${p.id}">Изменить</button>`]))}`;
  if (tab === 'reviews') body = items.length ? html`<div class="stack">${items.map(r => html`<form class="panel" data-rev="${r.id}"><p><b>${r.name}</b>, ${r.rating}/5, ${when(r.created)} ${r.product_id ? html`<a class="link" href="/product/${r.product_id}">к товару</a>` : '(о магазине)'}</p><p>${r.text}</p>${field('Ваш ответ', 'reply', 'maxlength="600"', r.reply)}<label class="check"><input type="checkbox" name="hidden" ${r.hidden ? 'checked' : ''}><span>Скрыть отзыв</span></label><button class="btn">Сохранить</button></form>`)}</div>` : html`<p class="empty-line">Отзывов пока нет.</p>`;
  if (tab === 'customers') body = table(['Имя', 'Почта', 'Телефон', 'Страна', 'Заказы', 'Искал(а)', 'Регистрация'], items.map(u => [u.name, u.email, u.phone || '—', u.country || '—', u.orders, u.interests || '—', when(u.created)]));
  if (tab === 'issues') body = table(['Тип', 'Сообщение', 'Страница', 'Раз', 'Когда', 'Решено'], items.map(i => [i.kind === 'error' ? 'Ошибка' : 'Жалоба', html`${i.message}<small>${i.contact}</small>`, i.page, i.count, when(i.created), html`<input type="checkbox" data-issue="${i.id}" ${i.done ? 'checked' : ''} aria-label="Решено">`]));
  if (tab === 'mail') body = html`<div class="panel narrow"><p>${data.ready ? 'Почта подключена, письма уходят клиентам.' : 'Почта не подключена: письма клиентам не уходят, а сохраняются в папке data/outbox. Как подключить, написано в README.'}</p>
      <form id="mailtest">${field('Отправить проверочное письмо на адрес', 'to', 'type="email" required maxlength="120"', state.user.email)}<p class="form-error" role="alert"></p><button class="btn">Отправить</button></form></div>
    ${table(['Когда', 'Кому', 'Тема', 'Статус'], items.map(m => [when(m.created), m.recipient, m.subject, html`${{ sent: 'отправлено', saved: 'сохранено в папку', pending: 'ожидает', failed: 'не отправлено' }[m.status]}<small>${m.error}</small>`]))}`;
  if (tab === 'settings') body = html`<div class="narrow stack"><div class="panel"><h3>Резервные копии базы</h3><p>Создаются каждый день, пока сайт работает. Хранятся последние 14 в папке data/backups.</p>
    ${table(['Копия', 'Когда', 'Размер'], backups.slice(0, 5).map(b => [b.name, when(b.created), `${Math.round(b.size / 1024)} КБ`]))}<button class="btn" data-backup>Создать копию сейчас</button></div>
    <div class="panel"><h3>Вход через Google</h3><p>${state.google ? 'Включён.' : 'Выключен: впишите GOOGLE_CLIENT_ID и GOOGLE_CLIENT_SECRET в файл .env. Инструкция в README.'}</p></div><div class="panel"><h3>Telegram</h3><p>${data.telegram ? 'Бот подключён.' : 'Не подключён: впишите TELEGRAM_BOT_TOKEN и TELEGRAM_CHAT_ID в файл .env и перезапустите сайт. Инструкция в README.'}</p><button class="btn" data-tg ${data.telegram ? '' : 'disabled'}>Отправить проверочное сообщение</button></div>
    <form class="panel" id="rates"><h3>Курсы валют за 1 доллар</h3>${Object.entries(data.rates).filter(([k]) => k !== 'USD').map(([k, v]) => field(k, k, 'type="number" step="0.0001" min="0.0001" required', v))}<p class="form-error" role="alert"></p><button class="btn">Сохранить</button></form></div>`;
  return {
    title: 'Панель управления',
    body: html`<section class="sec first admin"><h1 class="page-title">Панель управления</h1><nav class="chips">${Object.entries(TABS).map(([k, l]) => html`<a href="/admin?tab=${k}" class="${k === tab ? 'on' : ''}">${l}</a>`)}</nav><div class="stack">${body}</div></section>`,
    mount(root) {
      const safe = async (fn) => { try { await fn(); toast('Готово'); } catch (e) { toast(errorText(e)); } rerender(); };
      $$('[data-order]', root).forEach(s => s.addEventListener('change', () => safe(() => api('PUT', `/api/admin/orders/${s.dataset.order}`, { status: s.value }))));
      $$('[data-issue]', root).forEach(c => c.addEventListener('change', () => safe(() => api('PUT', `/api/admin/issues/${c.dataset.issue}`, { done: c.checked }))));
      $$('[data-rev]', root).forEach(f => onSubmit(f, async (d) => { await api('PUT', `/api/admin/reviews/${f.dataset.rev}`, { reply: d.reply, hidden: d.hidden === 'on' }); toast('Сохранено'); }));
      $('[data-new]', root)?.addEventListener('click', () => editor(null));
      $$('[data-edit]', root).forEach(b => b.addEventListener('click', () => editor(items.find(p => p.id === Number(b.dataset.edit)))));
      $('[data-backup]', root)?.addEventListener('click', () => safe(() => api('POST', '/api/admin/backups', {})));
      $('[data-tg]', root)?.addEventListener('click', async () => { try { await api('POST', '/api/admin/telegram-test', {}); toast('Сообщение отправлено'); } catch { toast('Telegram не ответил. Проверьте токен и CHAT_ID.'); } });
      onSubmit($('#mailtest', root), async (d) => { await api('POST', '/api/admin/mail-test', d); toast('Готово, смотрите статус в списке'); rerender(); });
      onSubmit($('#rates', root), async (d) => { await api('PUT', '/api/admin/rates', d); await reload(); toast('Сохранено'); });
    },
  };
}
