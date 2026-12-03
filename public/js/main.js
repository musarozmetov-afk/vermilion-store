// Каркас сайта: боковое меню, верхняя панель, поиск, переходы между страницами.
import { $, $$, html, icon, state, api, money, pname, product, persist, setUser, applyPrefs, detectPrefs, countryName, COUNTRIES, addToCart, track, toast, modal, onSubmit, write, loadAlerts, isDemo, BASE, withBase, appPath } from './core.js';
import { t, LANGS } from './i18n.js';
import { reveal, flyTo, burst, tilt, calm } from './fx.js';
import { CATS, home, catalog, productPage, favorites, reviewsPage, find } from './shop.js';
import { cart, checkout, done, account, help, feedback, privacy, credits, forgot, reset, unsubscribe, verify } from './account.js';
import { admin } from './admin.js';

const ROUTES = [[/^\/$/, home], [/^\/catalog$/, catalog], [/^\/product\/(?<id>\d+)$/, productPage], [/^\/favorites$/, favorites], [/^\/cart$/, cart],
  [/^\/checkout$/, checkout], [/^\/done\/(?<id>\d+)$/, done], [/^\/account$/, account], [/^\/forgot$/, forgot], [/^\/reset$/, reset], [/^\/verify$/, verify], [/^\/unsubscribe$/, unsubscribe], [/^\/reviews$/, reviewsPage], [/^\/help$/, help],
  [/^\/feedback$/, feedback], [/^\/privacy$/, privacy], [/^\/credits$/, credits], [/^\/admin$/, admin]];

let page = null, turn = 0;

export async function render({ animate = true, scroll = true } = {}) {
  const mine = ++turn, url = new URL(location.href);
  const path = appPath();
  const match = ROUTES.find(([re]) => re.test(path));
  document.body.classList.add('busy');
  let view = null;
  try { view = match ? await match[1](path.match(match[0]).groups || {}, url.searchParams) : null; }
  catch (e) {
    if (e.status === 401) { setUser(null); return go('/account?mode=login', true); }
    console.error(e);
    view = { title: 'VERMILION', body: html`<section class="sec first empty"><p>${t('e_server')}</p><button class="btn" data-retry>${t('next')}</button></section>`, mount: r => $('[data-retry]', r).addEventListener('click', () => render()) };
  }
  if (mine !== turn) return;
  document.body.classList.remove('busy');
  if (view?.redirect) return go(view.redirect, true);
  view ||= { title: t('notFound'), body: html`<section class="sec first empty"><h1 class="huge">404</h1><p>${t('notFound')}</p><a class="btn" href="/">${t('home')}</a></section>` };

  const swap = () => {
    page?.abort(); page = new AbortController();
    $$('dialog').forEach(d => d.close());
    const main = $('#main');
    main.innerHTML = view.body.toString();
    document.title = `${view.title} · VERMILION`;
    if (scroll) scrollTo(0, 0);
    if (!animate) $$('.reveal', main).forEach(el => el.classList.add('in', 'now'));
    reveal(main);
    view.mount?.(main, page.signal);
    marks();
  };
  if (animate && document.startViewTransition && !calm()) {
    const vt = document.startViewTransition(swap);
    vt.ready.catch(() => {});
  } else {
    swap();
    if (animate && !calm()) $('#main').animate([{ opacity: 0, transform: 'translateY(18px)' }, { opacity: 1, transform: 'none' }], { duration: 420, easing: 'ease-out' });
  }
}
export function go(path, replace = false) {
  history[replace ? 'replaceState' : 'pushState'](null, '', withBase(path));
  closePanels();
  return render();
}
export const rerender = () => render({ animate: false, scroll: false });

export async function reload() {
  const boot = await api('GET', '/api/boot');
  Object.assign(state, { products: boot.products, rates: boot.rates, shipping: boot.shipping, payment: boot.payment, ratings: boot.ratings, google: boot.google });
  return boot;
}

function shell() {
  const nav = (href, ico, label, extra = '') => html`<a href="${href}" class="nav-link" data-nav="${href}">${icon(ico)}<span>${label}</span>${extra}</a>`;
  const count = (name) => html`<b class="count-badge" data-count="${name}"></b>`;
  $('#app').innerHTML = html`
    <aside class="side" id="side">
      <a class="brand" href="/">VERMILION<i class="foil"></i></a>
      <nav aria-label="${t('menu')}">
        ${nav('/', 'home', t('home'))}
        ${nav('/catalog', 'grid', t('catalog'))}
        <div class="sub">${CATS.map(c => html`<a href="/catalog?cat=${c}" data-nav="/catalog?cat=${c}">${t(c)}</a>`)}</div>
        ${nav('/catalog?sort=new&gender=women', 'user', t('women'))}
        ${nav('/catalog?gender=men', 'user', t('men'))}
        ${nav('/catalog?sale=1', 'tag', t('sale'))}
        <hr>
        ${nav('/favorites', 'heart', t('favs'), count('favs'))}
        ${nav('/cart', 'bag', t('cart'), count('cart'))}
        ${nav('/reviews', 'star', t('reviews'))}
        ${nav('/help', 'help', t('help'))}
        ${nav('/account?tab=settings', 'gear', t('settings'))}
        ${state.user?.role === 'admin' ? nav('/admin', 'grid', t('admin')) : ''}
      </nav>
      <button class="locale" data-open-locale>${icon('globe')}<span>${countryName(state.prefs.country)}<small>${LANGS[state.prefs.lang]}, ${state.prefs.currency}</small></span></button>
    </aside>
    <div class="shade" data-close-panels></div>
    <div class="page">
      ${isDemo ? html`<p class="demo-bar">${t('demoBar')}</p>` : ''}
      <header class="top">
        <button class="icon-btn only-mobile" data-menu aria-label="${t('menu')}">${icon('menu')}</button>
        <a class="brand only-mobile" href="/">VERMILION</a>
        <div class="spacer"></div>
        <form class="search" role="search">${icon('search')}<input name="q" type="search" placeholder="${t('search')}" aria-label="${t('searchBtn')}" autocomplete="off" maxlength="60"><button class="btn">${t('searchBtn')}</button></form>
        <button class="icon-btn hide-mobile" data-open-locale aria-label="${t('locale')}">${icon('globe')}</button>
        <a class="icon-btn hide-mobile" href="/favorites" aria-label="${t('favs')}" data-target="favs">${icon('heart')}${count('favs')}</a>
        <a class="icon-btn hide-mobile" href="/cart" aria-label="${t('cart')}" data-target="cart">${icon('bag')}${count('cart')}</a>
        <a class="who" href="/account" data-account>${state.user ? html`<b class="avatar">${state.user.name.slice(0, 1).toUpperCase()}</b><span>${state.user.name.split(' ')[0]}</span>` : html`${icon('user')}<span>${t('signin')}</span>`}${count('notices')}</a>
        <div class="stripe foil"></div>
      </header>
      <aside class="finder" id="finder" aria-label="${t('searchBtn')}" inert></aside>
      <main id="main" tabindex="-1"></main>
      <footer class="foot"><a class="brand" href="/">VERMILION</a><nav><a href="/catalog">${t('catalog')}</a><a href="/help">${t('delivery')}</a><a href="/reviews">${t('reviews')}</a><a href="/feedback">${t('feedback')}</a><a href="/privacy">${t('privacy')}</a><a href="/credits">${t('credits')}</a></nav><p>© ${new Date().getFullYear()} VERMILION</p></footer>
    </div>
    <nav class="tabbar">
      <a href="/" data-nav="/">${icon('home')}<span>${t('home')}</span></a>
      <a href="/catalog" data-nav="/catalog">${icon('grid')}<span>${t('catalog')}</span></a>
      <a href="/favorites" data-nav="/favorites"><i data-target="favs">${icon('heart')}${count('favs')}</i><span>${t('favs')}</span></a>
      <a href="/cart" data-nav="/cart"><i data-target="cart">${icon('bag')}${count('cart')}</i><span>${t('cart')}</span></a>
      <button data-menu>${icon('menu')}<span>${t('menu')}</span></button>
    </nav>`.toString();
  search();
  counts();
}

function counts() {
  const values = { notices: state.user ? state.unread : 0, favs: state.favs.filter(product).length, cart: state.cart.filter(i => product(i.id)).reduce((s, i) => s + i.qty, 0) };
  $$('[data-count]').forEach(b => { const v = values[b.dataset.count]; b.textContent = v || ''; b.hidden = !v; });
  const who = $('[data-account]');
  if (who) who.setAttribute('href', state.user && state.unread ? '/account?tab=alerts' : '/account');
}
function marks() {
  const here = appPath() + location.search;
  $$('[data-nav]').forEach(a => a.classList.toggle('on', a.dataset.nav === here || (a.dataset.nav === appPath() && !a.closest('.sub'))));
  $$('[data-fav]').forEach(b => b.setAttribute('aria-pressed', state.favs.includes(Number(b.dataset.fav))));
  const input = $('.search input'), q = new URLSearchParams(location.search).get('q');
  if (input && document.activeElement !== input) input.value = q || '';
}

function closePanels() {
  document.body.classList.remove('menu-open', 'finding');
  $('#finder')?.setAttribute('inert', '');
}

// Поиск открывается узкой панелью справа и не закрывает витрину целиком.
function search() {
  const form = $('.search'), input = $('input', form), finder = $('#finder');
  let timer, logged = '';
  const paint = () => {
    const q = input.value.trim(), list = (q ? find(q) : state.products.filter(p => p.old > p.price)).slice(0, 8);
    const hints = ['outerwear', 'knit', 'dresses', 'bags'];
    finder.innerHTML = html`<div class="finder-head"><h2>${q ? `${t('results')}: ${find(q).length}` : t('tryThese')}</h2><button class="icon-btn" data-close-panels aria-label="${t('close')}">${icon('x')}</button></div>
      <div class="chips small">${hints.map(c => html`<a href="/catalog?cat=${c}">${t(c)}</a>`)}</div>
      ${list.length ? html`<ul>${list.map((p, i) => html`<li style="--i:${i}"><a href="/product/${p.id}"><img src="${p.thumb}" alt="" width="60" height="80"><span>${pname(p)}<b>${money(p.price)}</b></span></a></li>`)}</ul>` : html`<p class="empty-line">${t('nothing')}</p>`}
      ${q && list.length ? html`<a class="btn" href="/catalog?q=${encodeURIComponent(q)}">${t('showAll')}</a>` : ''}`.toString();
  };
  const log = (q) => { q = q.trim().toLowerCase(); if (q.length >= 3 && q !== logged) { logged = q; track('search', { query: q }); } };
  const open = () => { paint(); document.body.classList.add('finding'); finder.removeAttribute('inert'); };
  input.addEventListener('focus', open);
  input.addEventListener('input', () => { open(); clearTimeout(timer); timer = setTimeout(() => log(input.value), 1200); });
  form.addEventListener('submit', e => { e.preventDefault(); clearTimeout(timer); log(input.value); const q = input.value.trim(); input.blur(); go(q ? `/catalog?q=${encodeURIComponent(q)}` : '/catalog'); });
}

export function openLocale() {
  const p = state.prefs;
  const select = (name, options, value) => html`<select name="${name}">${options.map(([v, l]) => html`<option value="${v}" ${v === value ? 'selected' : ''}>${l}</option>`)}</select>`;
  const d = modal(html`<h2>${t('locale')}</h2><form>
    <label class="field"><span>${t('country')}</span>${select('country', Object.keys(COUNTRIES).map(c => [c, countryName(c)]), p.country)}</label>
    <label class="field"><span>${t('language')}</span>${select('lang', Object.entries(LANGS), p.lang)}</label>
    <label class="field"><span>${t('currency')}</span>${select('currency', Object.keys(state.rates).map(c => [c, c]), p.currency)}</label>
    <p class="note">${t('approx')}</p><button class="btn big">${t('save')}</button></form>`);
  const form = $('form', d);
  form.country.addEventListener('change', () => { const [c, l] = COUNTRIES[form.country.value]; form.currency.value = c; form.lang.value = l; });
  onSubmit(form, async (v) => { applyPrefs(v); write('prefs', v); d.close(); shell(); await render({ scroll: false }); });
}

export function setConsent(value) {
  if (value === 'no') api('DELETE', '/api/events', {}).catch(() => {});
  state.consent = value; write('consent', value);
  if (value === 'yes' && !state.visitor) { state.visitor = crypto.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2, 12)}`; write('visitor', state.visitor); }
  $('#consent-bar')?.remove();
}
function askConsent() {
  if (state.consent) return;
  const bar = document.createElement('div');
  bar.id = 'consent-bar';
  bar.innerHTML = html`<p>${t('consent')} <a class="link" href="/privacy">${t('privacy')}</a></p><div class="row"><button class="btn" data-consent="yes">${t('yes')}</button><button class="btn ghost-btn" data-consent="no">${t('no')}</button></div>`.toString();
  document.body.append(bar);
}

function events() {
  document.addEventListener('click', (e) => {
    const el = e.target;
    const fav = el.closest('[data-fav]');
    if (fav) {
      e.preventDefault();
      const id = Number(fav.dataset.fav), on = !state.favs.includes(id);
      state.favs = on ? [...state.favs, id] : state.favs.filter(x => x !== id);
      persist(); marks();
      if (on) { track('fav', { product: id }); burst(fav); flyTo((fav.closest('.card-media') || $('.face'))?.querySelector('img'), 'favs'); }
      toast(t(on ? 'saved' : 'unsaved'), on ? [t('favs'), '/favorites'] : null);
      if (!on && appPath() === '/favorites') rerender();
      return;
    }
    const quick = el.closest('[data-quick]');
    if (quick) {
      addToCart(Number(quick.dataset.quick), quick.dataset.size);
      flyTo(quick.closest('.card-media').querySelector('img'), 'cart');
      return toast(t('added'), [t('cart'), '/cart']);
    }
    const consent = el.closest('[data-consent]');
    if (consent) return setConsent(consent.dataset.consent);
    if (el.closest('[data-google]')) sessionStorage.setItem('merge', '1');
    if (el.closest('[data-menu]')) return document.body.classList.toggle('menu-open');
    if (el.closest('[data-open-locale]')) { closePanels(); return openLocale(); }
    if (el.closest('[data-close-panels]')) return closePanels();
    if (document.body.classList.contains('finding') && !el.closest('#finder, .search')) closePanels();

    const a = el.closest('a[href]');
    if (!a || a.target || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey) return;
    const url = new URL(a.href);
    if (url.origin !== location.origin || url.pathname.startsWith('/api/') || (BASE && !url.pathname.startsWith(BASE + '/'))) return;

    if (url.hash && url.pathname === location.pathname) return;
    e.preventDefault();
    go(url.pathname + url.search);
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') { closePanels(); document.activeElement?.blur(); } });
  document.addEventListener('counts', counts);
  addEventListener('popstate', () => { closePanels(); render(); });
  let reported = 0;
  const report = (message) => { if (reported++ < 3 && message) api('POST', '/api/issues', { kind: 'error', message: String(message).slice(0, 500), page: location.pathname }).catch(() => {}); };
  addEventListener('error', e => report(e.message && `${e.message} (${e.filename?.split('/').pop()}:${e.lineno})`));
  addEventListener('unhandledrejection', e => { if (!['AbortError', 'InvalidStateError'].includes(e.reason?.name)) report(e.reason?.stack || e.reason?.message); });
}

// Шапка перерисовывается при входе и выходе.
let shownUser = null;
const userKey = () => state.user ? `${state.user.id}:${state.user.name}` : '';
document.addEventListener('counts', () => { if ($('#main') && userKey() !== shownUser) { shownUser = userKey(); const keep = [...$('#main').childNodes]; shell(); $('#main').append(...keep); } });

(async () => {
  history.scrollRestoration = 'manual';
  try {
    await detectPrefs();
    const boot = await reload();
    // После входа через Google переносим корзину и избранное гостя в аккаунт.
    const merge = sessionStorage.getItem('merge') === '1';
    sessionStorage.removeItem('merge');
    if (boot.user) setUser(boot.user, merge);
    else state.user = null;
    shownUser = userKey();
    shell(); events(); tilt(); askConsent();
    await render({ animate: false });
    await loadAlerts();
    if (state.unread && !location.search.includes('tab=alerts')) toast(t('newNotices'), [t('alerts'), '/account?tab=alerts']);
    setInterval(() => { if (!document.hidden) loadAlerts(); }, 60000);
    $$('.reveal.now').forEach(el => el.classList.remove('now'));
  } catch (e) {
    console.error(e);
    $('#app').textContent = t('offline');
  }
})();
