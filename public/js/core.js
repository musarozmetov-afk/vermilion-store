import { t, has, setLang, langIndex } from './i18n.js';
import { demo } from './config.js';

export const isDemo = Boolean(demo);
// Папка, в которой лежит сайт: пусто на своём сервере, «/имя-репозитория» на GitHub Pages.
export const BASE = new URL('..', import.meta.url).pathname.replace(/\/$/, '');
export const withBase = (path) => !BASE || path === BASE || path.startsWith(BASE + '/') ? path : BASE + path;
export const appPath = () => location.pathname.slice(BASE.length) || '/';
const localize = (s) => BASE ? s.replace(/(\s(?:href|src|data-src)=")(\/(?!\/)[^"]*)/g, (_, attr, url) => attr + withBase(url)) : s;

export const $ = (s, root = document) => root.querySelector(s);
export const $$ = (s, root = document) => [...root.querySelectorAll(s)];

// Шаблоны с автоматическим экранированием: всё, что не html``, выводится как текст.
class Raw { constructor(s) { this.s = s; } toString() { return this.s; } }
const esc = (v) => String(v).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const out = (v) => v instanceof Raw ? v.s : Array.isArray(v) ? v.map(out).join('') : v === false || v == null ? '' : esc(v);
export const html = (parts, ...vals) => new Raw(localize(parts.reduce((a, p, i) => a + p + (i < vals.length ? out(vals[i]) : ''), '')));
export const raw = (s) => new Raw(s);

const ICONS = {
  home: 'M3 11l9-7 9 7M5 10v10h5v-6h4v6h5V10', grid: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  heart: 'M12 20s-8-4.8-8-11a4.5 4.5 0 018-2.8A4.500 4.500 0 0120 9c0 6.2-8 11-8 11z', bag: 'M5 8h14l-1 12H6zM9 8a3 3 0 016 0',
  user: 'M12 12a4 4 0 100-8 4 4 0 000 8zM4 21c1-5 15-5 16 0', search: 'M11 18a7 7 0 100-14 7 7 0 000 14zM16.500 16.500L21 21',
  spark: 'M12 3v18M3 12h18M6 6l12 12M18 6L6 18', tag: 'M3 12V4h8l10 10-8 8zM7.500 8.500h.01', star: 'M12 3l2.7 5.8 6.3.8-4.6 4.4 1.2 6.3L12 17.200 6.400 20.300l1.200-6.300L3 9.600l6.300-.8z',
  help: 'M12 21a9 9 0 100-18 9 9 0 000 18zM9.500 9.500a2.500 2.500 0 115 0c0 1.700-2.500 1.800-2.500 3.500M12 17h.01', gear: 'M4 7h10M18 7h2M4 17h4M12 17h8M16 5v4M10 15v4',
  globe: 'M12 21a9 9 0 100-18 9 9 0 000 18zM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18', x: 'M6 6l12 12M18 6L6 18', left: 'M15 5l-7 7 7 7', right: 'M9 5l7 7-7 7',
  ruler: 'M3 16L16 3l5 5L8 21zM7 12l2 2M10 9l2 2M13 6l2 2',
  bell: 'M6 16V11a6 6 0 0112 0v5l2 2H4zM10 21h4',
  plus: 'M12 5v14M5 12h14', minus: 'M5 12h14', zoom: 'M11 18a7 7 0 100-14 7 7 0 000 14zM16.500 16.500L21 21M8 11h6M11 8v6', menu: 'M4 7h16M4 12h16M4 17h16', check: 'M4 12l5 5L20 6',
};
export const icon = (n) => raw(`<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[n]}"/></svg>`);

const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
export const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* хранилище недоступно */ } };

export const COUNTRIES = {
  KG: ['KGS', 'ru'], KZ: ['KZT', 'ru'], UZ: ['UZS', 'ru'], RU: ['RUB', 'ru'], TJ: ['USD', 'ru'],
  US: ['USD', 'en'], GB: ['USD', 'en'], DE: ['EUR', 'en'], FR: ['EUR', 'en'], TR: ['USD', 'en'], AE: ['USD', 'en'],
};
const ZONES = { 'Asia/Bishkek': 'KG', 'Asia/Almaty': 'KZ', 'Asia/Aqtobe': 'KZ', 'Asia/Tashkent': 'UZ', 'Asia/Samarkand': 'UZ', 'Asia/Dushanbe': 'TJ', 'Europe/Moscow': 'RU', 'Asia/Yekaterinburg': 'RU', 'Asia/Novosibirsk': 'RU', 'Europe/Berlin': 'DE', 'Europe/Paris': 'FR', 'Europe/London': 'GB', 'Europe/Istanbul': 'TR', 'Asia/Dubai': 'AE' };

export const state = {
  products: [], user: null, google: false, rates: {}, shipping: {}, payment: 'demo', ratings: [],
  cart: read('cart', []), favs: read('favs', []), recent: read('recent', []), fit: read('fit', null), watches: [], unread: 0, consent: read('consent', null),
  prefs: read('prefs', null), visitor: read('visitor', null),
};

export async function api(method, url, body) {
  if (demo) return demo(method, url, body || {}, state);
  const headers = { 'content-type': 'application/json' };
  if (state.consent === 'yes' && state.visitor) headers['x-visitor'] = state.visitor;
  if (state.prefs) headers['x-locale'] = `${state.prefs.lang}-${state.prefs.currency}`;
  let res;
  try { res = await fetch(url, { method, headers, body: body ? JSON.stringify(body) : undefined }); }
  catch { throw Object.assign(new Error('server'), { code: 'server' }); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error), { code: data.error, status: res.status });
  return data;
}
export const errorText = (e) => t(has(`e_${e.code}`) ? `e_${e.code}` : 'e_server');
export const track = (type, data) => { if (state.consent === 'yes') api('POST', '/api/events', { type, ...data }).catch(() => {}); };

export function applyPrefs(p) {
  state.prefs = p;
  setLang(p.lang);
  document.documentElement.lang = p.lang;
}
export async function detectPrefs() {
  if (state.prefs) return applyPrefs(state.prefs);
  let country = (await api('GET', '/api/geo').catch(() => ({}))).country;
  country ||= ZONES[Intl.DateTimeFormat().resolvedOptions().timeZone] || navigator.language.split('-')[1]?.toUpperCase();
  if (!COUNTRIES[country]) country = navigator.language.startsWith('ru') ? 'KG' : 'US';
  const [currency, lang] = COUNTRIES[country];
  applyPrefs({ country, currency, lang: navigator.language.startsWith('ky') ? 'ky' : lang });
}
export const countryName = (code) => { try { return new Intl.DisplayNames([state.prefs.lang === 'en' ? 'en' : 'ru'], { type: 'region' }).of(code); } catch { return code; } };

export function money(usd) {
  const c = state.prefs.currency, v = usd * (state.rates[c] || 1);
  const rounded = ['USD', 'EUR'].includes(c) ? Math.round(v * 100) / 100 : Math.round(v / 10) * 10;
  if (c === 'KGS') return `${new Intl.NumberFormat('ru-RU').format(rounded)} ${state.prefs.lang === 'en' ? 'KGS' : 'сом'}`;
  return new Intl.NumberFormat(state.prefs.lang === 'en' ? 'en-US' : 'ru-RU', { style: 'currency', currency: c, currencyDisplay: 'narrowSymbol', minimumFractionDigits: 0, maximumFractionDigits: 2 }).format(rounded);
}
export const date = (ms) => new Date(ms).toLocaleDateString(state.prefs.lang === 'en' ? 'en-GB' : 'ru-RU', { day: 'numeric', month: 'long', year: 'numeric' });
export const pname = (p) => p.names[langIndex()] || p.names[0];
export const pdesc = (p) => p.descs[langIndex()] || p.descs[0];
export const product = (id) => state.products.find(p => p.id === Number(id));

let syncTimer;
export function persist() {
  write('cart', state.cart); write('favs', state.favs);
  clearTimeout(syncTimer);
  if (state.user) syncTimer = setTimeout(() => api('PUT', '/api/state', { cart: state.cart, favs: state.favs }).catch(() => {}), 400);
  document.dispatchEvent(new CustomEvent('counts'));
}
export function setAlerts(a) {
  state.watches = a.watches; state.unread = a.unread;
  document.dispatchEvent(new CustomEvent('counts'));
}
export const loadAlerts = () => state.user ? api('GET', '/api/alerts').then(setAlerts).catch(() => {}) : Promise.resolve();
export function setUser(user, merge = false) {
  state.user = user;
  state.watches = []; state.unread = 0;
  if (user) loadAlerts();
  if (!user) { state.cart = []; state.favs = []; }
  else {
    const s = user.state || {};
    if (merge) {
      state.favs = [...new Set([...state.favs, ...(s.favs || [])])];
      const key = (i) => `${i.id}:${i.size}`, mine = new Set(state.cart.map(key));
      state.cart = [...state.cart, ...(s.cart || []).filter(i => !mine.has(key(i)))];
    } else { state.favs = s.favs || []; state.cart = s.cart || []; }
  }
  persist();
}
export function addToCart(id, size, qty = 1) {
  const line = state.cart.find(i => i.id === id && i.size === size);
  if (line) line.qty = Math.min(10, line.qty + qty); else state.cart.push({ id, size, qty });
  track('cart', { product: id });
  persist();
}

export function toast(text, link) {
  const box = $('#toasts'), el = document.createElement('div');
  el.className = 'toast';
  el.innerHTML = out(html`<span>${text}</span>${link ? html`<a href="${link[1]}">${link[0]}</a>` : ''}`);
  box.append(el);
  while (box.children.length > 3) box.firstChild.remove();
  setTimeout(() => { el.classList.add('bye'); setTimeout(() => el.remove(), 300); }, 3200);
}

export function modal(content) {
  const d = document.createElement('dialog');
  d.className = 'modal';
  d.innerHTML = out(html`<button class="icon-btn modal-x" data-close aria-label="${t('close')}">${icon('x')}</button><div class="modal-body">${content}</div>`);
  document.body.append(d);
  d.addEventListener('click', e => { if (e.target === d || e.target.closest('[data-close]')) d.close(); });
  d.addEventListener('close', () => d.remove());
  d.showModal();
  return d;
}

export const field = (label, name, attrs = '', value = '') => html`<label class="field"><span>${label}</span><input name="${name}" value="${value}" ${raw(attrs)}></label>`;

/** Обработка форм: блокирует кнопку на время запроса и показывает понятную ошибку. */
export function onSubmit(form, handler) {
  form?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = e.submitter || form.querySelector('[type=submit],button:not([type])'), err = form.querySelector('.form-error');
    if (btn?.disabled) return;
    if (btn) btn.disabled = true;
    if (err) err.textContent = '';
    try { await handler(Object.fromEntries(new FormData(form)), form); }
    catch (ex) {
      if (!ex.code) console.error(ex);
      if (err) { err.textContent = errorText(ex); form.classList.remove('shake'); void form.offsetWidth; form.classList.add('shake'); } else toast(errorText(ex));
    } finally { if (btn) btn.disabled = false; }
  });
}
