// Корзина, оформление, аккаунт, оплата и информационные страницы.
import { $, $$, html, icon, state, api, money, date, pname, product, persist, setUser, toast, modal, field, onSubmit, write, setAlerts, loadAlerts, errorText, isDemo, withBase } from './core.js';
import { t, langIndex } from './i18n.js';
import { price, sizeLabel, sizeTable } from './shop.js';
import { go, rerender, setConsent, openLocale } from './main.js';

const cartLines = () => state.cart.map((i, n) => ({ ...i, n, p: product(i.id) })).filter(i => i.p);
const title = (text) => html`<h1 class="page-title">${text}</h1>`;
const row = (label, value, cls = '') => html`<div class="sum-row ${cls}"><span>${label}</span><b>${value}</b></div>`;
const summary = (q) => html`${row(t('items'), money(q.sum))}${q.discount ? row(t('discount'), `−${money(q.discount)}`, 'good') : ''}${row(t('delivery'), q.delivery ? money(q.delivery) : t('free'))}${row(t('total'), money(q.total), 'total')}`;
const localQuote = () => { const sum = cartLines().reduce((s, i) => s + i.p.price * i.qty, 0); const delivery = sum >= state.shipping.freeFrom ? 0 : state.shipping.fee; return { sum, delivery, discount: 0, total: sum + delivery }; };

export function cart() {
  const lines = cartLines();
  const q = localQuote();
  return {
    title: t('cart'),
    body: html`<section class="sec first">${title(t('cart'))}${!lines.length ? html`<div class="empty"><span class="empty-icon">${icon('bag')}</span><p>${t('emptyCart')}</p><a class="btn" href="/catalog">${t('shopNow')}</a></div>` : html`<div class="two wide-left">
      <ul class="lines">${lines.map(i => html`<li class="line-item reveal" data-n="${i.n}"><a href="/product/${i.id}"><img src="${i.p.thumb}" alt="" width="90" height="120"></a>
        <div class="line-main"><a href="/product/${i.id}"><b>${pname(i.p)}</b></a><span>${t('size')}: ${sizeLabel(i.size)}</span>${price(i.p)}
          <div class="stepper" aria-label="${t('qty')}"><button data-q="-1" aria-label="−">${icon('minus')}</button><output>${i.qty}</output><button data-q="1" aria-label="+">${icon('plus')}</button></div></div>
        <button class="icon-btn" data-del aria-label="${t('remove')}">${icon('x')}</button></li>`)}</ul>
      <aside class="panel sticky">${summary(q)}${q.delivery ? html`<div class="progress"><i style="width:${Math.min(100, q.sum / state.shipping.freeFrom * 100)}%"></i></div><p class="note">${t('deliveryText', { free: money(state.shipping.freeFrom), fee: money(state.shipping.fee) })}</p>` : ''}<a class="btn big" href="/checkout">${t('checkout')}</a></aside></div>`}</section>`,
    mount(root) {
      $$('.line-item', root).forEach(li => li.addEventListener('click', e => {
        const n = Number(li.dataset.n), step = e.target.closest('[data-q]');
        if (step) { state.cart[n].qty = Math.max(1, Math.min(10, state.cart[n].qty + Number(step.dataset.q))); persist(); rerender(); }
        if (e.target.closest('[data-del]')) li.animate([{ opacity: 1 }, { opacity: 0, transform: 'translateX(60px)' }], { duration: 260, fill: 'forwards' }).onfinish = () => { state.cart.splice(n, 1); persist(); rerender(); };
      }));
    },
  };
}

const TESTS = { '4242424242424242': 'Visa', '5555555555554444': 'Mastercard', '2200000000000004': 'Мир', '4000000000000002': 'Visa' };
export function cardDialog(after) {
  const d = modal(html`<h2>${t('addCard')}</h2><p class="note strong">${t('demo')}</p>
    <p class="note">${t('testNums')}: 4242 4242 4242 4242, 5555 5555 5555 4444, 2200 0000 0000 0004. 4000 0000 0000 0002: ${t('declineNum')}.</p>
    <div class="plastic foil"><span class="p-num">•••• •••• •••• ••••</span><span class="p-exp">••/••</span></div>
    <form>${field(t('cardNum'), 'number', 'inputmode="numeric" maxlength="19" autocomplete="off" required')}
    <div class="cols">${field(t('expiry'), 'exp', 'inputmode="numeric" maxlength="5" placeholder="12/30" required')}${field(t('cvc'), 'cvc', 'inputmode="numeric" maxlength="3" pattern="[0-9]{3}" autocomplete="off" required')}</div>
    <p class="form-error" role="alert"></p><button class="btn big">${t('save')}</button></form>`);
  const form = $('form', d);
  form.number.addEventListener('input', () => { form.number.value = form.number.value.replace(/\D/g, '').slice(0, 16).replace(/(.{4})(?=.)/g, '$1 '); $('.p-num', d).textContent = form.number.value || '•••• •••• •••• ••••'; });
  form.exp.addEventListener('input', e => { let v = form.exp.value.replace(/\D/g, '').slice(0, 4); if (v.length > 2 || (v.length === 2 && e.inputType !== 'deleteContentBackward')) v = `${v.slice(0, 2)}/${v.slice(2)}`; form.exp.value = v; $('.p-exp', d).textContent = v || '••/••'; });
  onSubmit(form, async (data) => {
    // На сервер уходят только платёжная система, 4 последние цифры и срок. Номер и CVC остаются в браузере.
    const number = data.number.replace(/\D/g, '');
    if (!TESTS[number]) throw Object.assign(new Error(), { code: 'test_card' });
    await api('POST', '/api/cards', { brand: TESTS[number], last4: number.slice(-4), exp: data.exp });
    form.reset(); d.close(); toast(t('savedOk')); after();
  });
}

export async function checkout() {
  if (!state.user) return { redirect: '/account?next=/checkout' };
  if (!cartLines().length) return { redirect: '/cart' };
  const cards = (await api('GET', '/api/cards')).items;
  const u = state.user;
  const items = () => cartLines().map(({ id, size, qty }) => ({ id, size, qty }));
  let initial, problem = null;
  try { initial = await api('POST', '/api/quote', { items: items() }); } catch (e) { problem = e; initial = localQuote(); }
  return {
    title: t('checkout'),
    body: html`<section class="sec first">${title(t('checkout'))}<form class="two wide-left" id="order">
      <div class="stack">
        <div class="panel"><h3>${t('contact')}</h3>${field(t('name'), 'name', 'required maxlength="60" autocomplete="name"', u.name)}${field(t('phone'), 'phone', 'type="tel" required maxlength="30" autocomplete="tel"', u.phone)}${field(t('address'), 'address', 'required maxlength="300" autocomplete="street-address"', u.address)}</div>
        <div class="panel"><h3>${t('payment')}</h3><p class="note strong">${t('demo')}</p>
          ${cards.map((c, i) => html`<label class="choice"><input type="radio" name="pay" value="${c.id}" ${i === 0 ? 'checked' : ''}><span>${c.brand} •• ${c.last4}</span><small>${c.exp}</small></label>`)}
          <label class="choice"><input type="radio" name="pay" value="cod" ${cards.length ? '' : 'checked'}><span>${t('cod')}</span></label>
          <button type="button" class="btn ghost-btn" data-card>${icon('plus')} ${t('addCard')}</button></div>
      </div>
      <aside class="panel sticky">
        <ul class="mini">${cartLines().map(i => html`<li><img src="${i.p.thumb}" alt="" width="44" height="58"><span>${pname(i.p)}<small>${sizeLabel(i.size)} × ${i.qty}</small></span><b>${money(i.p.price * i.qty)}</b></li>`)}</ul>
        <div class="promo-row">${field(t('promo'), 'promo', 'maxlength="30"')}<button type="button" class="btn ghost-btn" data-apply>${t('apply')}</button></div>
        <div id="sum">${summary(initial)}</div><p class="form-error" role="alert">${problem ? t(`e_${problem.code}`) : ''}</p><button class="btn big blue">${t('place')}</button></aside></form></section>`,
    mount(root) {
      const form = $('#order', root), err = $('.form-error', form);
      $('[data-apply]', root).addEventListener('click', async () => {
        try {
          const q = await api('POST', '/api/quote', { items: items(), promo: form.promo.value });
          $('#sum', root).innerHTML = summary(q).toString();
          err.textContent = form.promo.value && !q.discount ? t('promoBad') : '';
        } catch (e) { err.textContent = t(`e_${e.code}`); }
      });
      $('[data-card]', root).addEventListener('click', () => cardDialog(rerender));
      onSubmit(form, async (d) => {
        const o = await api('POST', '/api/orders', { items: items(), promo: d.promo, name: d.name, phone: d.phone, address: d.address, method: d.pay === 'cod' ? 'cod' : 'card', card: Number(d.pay) });
        for (const i of cartLines()) i.p.stock = Math.max(0, i.p.stock - i.qty);
        // Заказ уже создан: ошибка сохранения профиля (например, телефон занят) не должна мешать.
        if (!u.address || !u.phone) await api('PUT', '/api/me', { name: u.name, phone: u.phone || d.phone, address: u.address || d.address }).then(r => { state.user = r.user; }).catch(() => {});
        state.cart = []; persist(); go(`/done/${o.id}`);
      });
    },
  };
}

export const done = ({ id }) => ({ title: t('done'), body: html`<section class="sec first empty success"><span class="tick">${icon('check')}</span><h1>${t('done')}</h1><p class="big-sum">${t('order')} № ${id}</p><p>${t('doneSub')}</p><div class="row center"><a class="btn" href="/account?tab=orders">${t('orders')}</a><a class="btn ghost-btn" href="/catalog">${t('catalog')}</a></div></section>` });

function auth(q) {
  const login = q.get('mode') === 'login', next = q.get('next');
  const target = next?.startsWith('/') && !next.startsWith('//') ? next : '/account';
  const link = (mode) => `/account?mode=${mode}${next ? `&next=${encodeURIComponent(next)}` : ''}`;
  return {
    title: t(login ? 'signin' : 'register'),
    body: html`<section class="auth"><div class="auth-art"><img src="/img/products/dress-floral.webp" alt=""></div>
      <form class="auth-form"><h1>${t(login ? 'signin' : 'register')}</h1>
      ${login ? '' : field(t('name'), 'name', 'required minlength="2" maxlength="60" autocomplete="name"')}
      ${login ? field(t('loginField'), 'login', 'required maxlength="120" autocomplete="username"') : field(t('email'), 'email', 'type="email" required maxlength="120" autocomplete="email"')}
      ${login ? '' : field(t('phone'), 'phone', 'type="tel" maxlength="30" autocomplete="tel"')}
      ${field(t('password'), 'password', `type="password" required maxlength="200" ${login ? 'autocomplete="current-password"' : 'minlength="8" autocomplete="new-password"'}`)}
      ${login ? '' : html`<label class="check"><input type="checkbox" name="agree" required><span>${t('agree')}. <a class="link" href="/privacy">${t('privacy')}</a></span></label>`}
      <p class="form-error" role="alert"></p><button class="btn big">${t(login ? 'signin' : 'register')}</button>
      ${state.google ? html`<a class="btn big ghost-btn google" href="/api/auth/google?next=${encodeURIComponent(target)}" data-google>${t('googleBtn')}</a>` : ''}
      ${q.get('google') === 'fail' ? html`<p class="form-error">${t('googleFail')}</p>` : ''}
      ${login ? html`<a class="link" href="/forgot">${t('forgotLink')}</a>` : ''}
      <a class="link" href="${link(login ? 'register' : 'login')}">${t(login ? 'noAcc' : 'haveAcc')}</a></form></section>`,
    mount(root) {
      onSubmit($('.auth-form', root), async (d) => {
        const r = await api('POST', login ? '/api/login' : '/api/register', { ...d, agree: d.agree === 'on', country: state.prefs.country });
        setUser(r.user, true); toast(`${t('welcome')}, ${r.user.name}`); go(target);
      });
    },
  };
}

export async function account(_, q) {
  if (!state.user) return auth(q);
  // Почту могли подтвердить в другой вкладке.
  if (!state.user.verified) state.user = (await api('GET', '/api/boot')).user || state.user;
  const tab = ['profile', 'orders', 'alerts', 'payment', 'settings'].includes(q.get('tab')) ? q.get('tab') : 'profile';
  const u = state.user;
  let panel;
  if (tab === 'profile') panel = html`<form class="panel" id="profile">${field(t('name'), 'name', 'required maxlength="60"', u.name)}${field(t('email'), 'email', 'disabled', u.email)}${field(t('phone'), 'phone', 'type="tel" maxlength="30"', u.phone)}${field(t('address'), 'address', 'maxlength="300"', u.address)}<p class="form-error" role="alert"></p><button class="btn">${t('save')}</button></form>`;
  if (tab === 'orders') {
    const { items } = await api('GET', '/api/orders');
    const steps = ['new', 'packing', 'shipped', 'done'];
    panel = items.length ? html`<ul class="stack">${items.map(o => html`<li class="panel reveal"><div class="order-top"><h3>${t('order')} № ${o.id}</h3><span class="status s-${o.status}">${t('st_' + o.status)}</span></div><p class="note">${date(o.created)}</p>
      ${o.status === 'cancelled' ? '' : html`<div class="track">${steps.map((s, i) => html`<i class="${i <= steps.indexOf(o.status) ? 'on' : ''}" title="${t('st_' + s)}"></i>`)}</div>`}
      <ul class="mini">${o.items.map(l => html`<li><img src="${l.img}" alt="" width="44" height="58"><span>${l.names[langIndex()] || l.names[0]}<small>${sizeLabel(l.size)} × ${l.qty}</small></span><b>${money(l.price * l.qty)}</b></li>`)}</ul>${row(t('total'), money(o.total), 'total')}</li>`)}</ul>`
      : html`<div class="empty"><p>${t('noOrders')}</p><a class="btn" href="/catalog">${t('shopNow')}</a></div>`;
  }
  if (tab === 'alerts') {
    const { items } = await api('GET', '/api/notices');
    await api('PUT', '/api/notices/read', {});
    await loadAlerts();
    const watched = state.watches.map(product).filter(Boolean);
    const message = (n) => {
      if (n.kind === 'order') return html`<a href="/account?tab=orders"><b>${t('order')} № ${n.order_id}: ${t('st_' + n.status)}</b></a>`;
      const p = product(n.product_id);
      return html`<a href="${p ? `/product/${p.id}` : '/catalog'}"><b>${p ? pname(p) : t('e_gone')}</b><span>${t(n.kind === 'stock' ? 'backInStock' : 'priceDown')}: ${n.old ? html`<s>${money(n.old)}</s> ` : ''}${money(n.price)}</span></a>`;
    };
    panel = html`<div class="stack">${items.length ? html`<ul class="notices">${items.map(n => html`<li class="reveal ${n.seen ? '' : 'new'}">${message(n)}<time>${date(n.created)}</time></li>`)}</ul>` : html`<p>${t('noNotices')}</p>`}
      <div class="panel"><h3>${t('watched')}</h3>${watched.length ? html`<ul class="mini">${watched.map(p => html`<li><img src="${p.thumb}" alt="" width="44" height="58"><span><a href="/product/${p.id}">${pname(p)}</a><small>${money(p.price)}${p.stock ? '' : `, ${t('out')}`}</small></span><button class="link" data-unwatch="${p.id}">${t('remove')}</button></li>`)}</ul>` : html`<p class="note">${t('noWatched')}</p>`}</div></div>`;
  }
  if (tab === 'payment') {
    const { items } = await api('GET', '/api/cards');
    panel = html`<div class="stack"><p class="note strong">${t('demo')}</p>${items.length ? html`<div class="cards">${items.map((c, i) => html`<div class="plastic c${i % 3} reveal"><b>${c.brand}</b><span class="p-num">•••• •••• •••• ${c.last4}</span><span class="p-exp">${c.exp}</span><button class="link" data-del="${c.id}">${t('remove')}</button></div>`)}</div>` : html`<p>${t('noCards')}</p>`}<button class="btn" data-card>${icon('plus')} ${t('addCard')}</button></div>`;
  }
  if (tab === 'settings') panel = html`<div class="stack">
    <div class="panel"><h3>${t('locale')}</h3><button class="btn ghost-btn" data-locale>${icon('globe')} ${t('locale')}</button></div>
    <div class="panel"><h3>${t('privacy')}</h3><label class="check"><input type="checkbox" id="consent" ${state.consent === 'yes' ? 'checked' : ''}><span>${t('tracking')}</span></label><button class="btn ghost-btn" data-clear>${t('clearHist')}</button><a class="link" href="/privacy">${t('privacy')}</a></div>
    <form class="panel" id="pass"><h3>${t('changePass')}</h3>${field(t('curPass'), 'current', 'type="password" required autocomplete="current-password"')}${field(t('newPass'), 'next', 'type="password" required minlength="8" autocomplete="new-password"')}<p class="form-error" role="alert"></p><button class="btn">${t('save')}</button></form>
    ${u.role === 'admin' ? '' : html`<button class="link danger" data-delete>${t('delAcc')}</button>`}</div>`;
  return {
    title: t('account'),
    body: html`<section class="sec first">${title(`${t('welcome')}, ${u.name}`)}
      <nav class="chips">${['profile', 'orders', 'alerts', 'payment', 'settings'].map(k => html`<a href="/account?tab=${k}" class="${tab === k ? 'on' : ''}">${t(k)}</a>`)}${u.role === 'admin' ? html`<a href="/admin">${t('admin')}</a>` : ''}<button data-logout>${t('logout')}</button></nav>
      ${u.verified ? '' : html`<div class="verify-bar"><p><b>${t('verifyAsk')}</b> ${u.email}</p><button class="btn" data-resend>${t('resend')}</button></div>`}
      <div class="narrow">${panel}</div></section>`,
    mount(root) {
      $('[data-logout]', root).addEventListener('click', async () => { await api('POST', '/api/logout', {}); setUser(null); go('/'); });
      onSubmit($('#profile', root), async (d) => { state.user = (await api('PUT', '/api/me', d)).user; persist(); toast(t('savedOk')); rerender(); });
      onSubmit($('#pass', root), async (d, form) => { await api('PUT', '/api/me/password', d); form.reset(); toast(t('savedOk')); });
      $('[data-card]', root)?.addEventListener('click', () => cardDialog(rerender));
      $$('[data-del]', root).forEach(b => b.addEventListener('click', async () => { await api('DELETE', `/api/cards/${b.dataset.del}`, {}); rerender(); }));
      $('[data-resend]', root)?.addEventListener('click', async (e) => {
        const button = e.currentTarget;
        button.disabled = true;
        try { await api('POST', '/api/verify/send', {}); toast(t('verifySent')); }
        catch (ex) { if (ex.code === 'verified') { u.verified = true; rerender(); } else toast(errorText(ex)); }
      });
      $$('[data-unwatch]', root).forEach(b => b.addEventListener('click', async () => {
        try { setAlerts(await api('DELETE', `/api/watches/${b.dataset.unwatch}`, {})); rerender(); } catch (e) { toast(errorText(e)); }
      }));
      $('[data-locale]', root)?.addEventListener('click', openLocale);
      $('#consent', root)?.addEventListener('change', e => { setConsent(e.target.checked ? 'yes' : 'no'); toast(t('savedOk')); });
      $('[data-clear]', root)?.addEventListener('click', async () => { await api('DELETE', '/api/events', {}); state.recent = []; write('recent', []); toast(t('savedOk')); });
      $('[data-delete]', root)?.addEventListener('click', () => {
        const d = modal(html`<h2>${t('delAsk')}</h2><div class="row"><button class="btn" data-yes>${t('delAcc')}</button><button class="btn ghost-btn" data-close>${t('cancel')}</button></div>`);
        $('[data-yes]', d).addEventListener('click', async () => { await api('DELETE', '/api/me', {}); d.close(); setUser(null); go('/'); });
      });
    },
  };
}

const small = (heading, body) => html`<section class="sec first">${title(heading)}<div class="narrow">${body}</div></section>`;
export const forgot = () => ({
  title: t('forgotTitle'),
  body: small(t('forgotTitle'), html`<form class="panel" id="forgot"><p>${t('forgotSub')}</p>${field(t('email'), 'email', 'type="email" required maxlength="120" autocomplete="email"')}<p class="form-error" role="alert"></p><button class="btn">${t('send')}</button><a class="link" href="/account?mode=login">${t('signin')}</a></form>`),
  mount(root) {
    onSubmit($('#forgot', root), async (d, form) => { await api('POST', '/api/password/forgot', d); form.innerHTML = html`<p><b>${t('forgotSent')}</b></p><a class="link" href="/account?mode=login">${t('signin')}</a>`.toString(); });
  },
});
export function reset() {
  const token = location.hash.slice(1);
  return {
    title: t('newPass'),
    body: small(t('newPass'), token ? html`<form class="panel" id="reset">${field(t('password'), 'password', 'type="password" required minlength="8" maxlength="200" autocomplete="new-password"')}<p class="form-error" role="alert"></p><button class="btn">${t('save')}</button><a class="link" href="/forgot">${t('newLink')}</a></form>` : html`<div class="panel"><p>${t('e_link')}</p><a class="btn" href="/forgot">${t('newLink')}</a></div>`),
    mount(root) {
      onSubmit($('#reset', root), async (d) => { const r = await api('POST', '/api/password/reset', { token, password: d.password }); setUser(r.user, true); toast(t('savedOk')); go('/account', true); });
    },
  };
}
export function verify() {
  const token = location.hash.slice(1);
  return {
    title: t('verifyTitle'),
    body: small(t('verifyTitle'), html`<div class="panel" id="verify"><p>${t('verifySub')}</p><button class="btn big" data-verify>${t('verifyBtn')}</button><p class="form-error" role="alert"></p></div>`),
    mount(root) {
      // Подтверждение только по кнопке: почтовые программы иногда сами открывают ссылки.
      $('[data-verify]', root).addEventListener('click', async () => {
        try {
          await api('POST', '/api/verify', { token });
          if (state.user) state.user = (await api('GET', '/api/boot')).user || state.user;
          $('#verify', root).innerHTML = html`<p><b>${t('verifyDone')}</b></p><a class="btn" href="/account">${t('account')}</a>`.toString();
        } catch (e) { $('.form-error', root).textContent = errorText(e); }
      });
    },
  };
}
export function unsubscribe() {
  const token = location.hash.slice(1);
  return {
    title: t('unsubTitle'),
    body: small(t('unsubTitle'), html`<div class="panel" id="unsub"><p>${t('unsubSub')}</p><button class="btn" data-unsub>${t('unsubBtn')}</button></div>`),
    mount(root) {
      // Отписка только по кнопке: почтовые программы иногда сами открывают ссылки из писем.
      $('[data-unsub]', root).addEventListener('click', async () => {
        try { await api('POST', '/api/unsubscribe', { token }); await loadAlerts(); $('#unsub', root).innerHTML = html`<p><b>${t('watchOff')}</b></p><a class="btn" href="/catalog">${t('catalog')}</a>`.toString(); }
        catch (e) { toast(errorText(e)); }
      });
    },
  };
}

export const help = () => ({
  title: t('help'),
  body: html`<section class="sec first">${title(t('help'))}<div class="narrow stack">
    <div class="panel reveal"><h3>${t('delivery')}</h3><p>${t('deliveryText', { free: money(state.shipping.freeFrom), fee: money(state.shipping.fee) })}</p></div>
    <div class="panel reveal"><h3>${t('returns')}</h3><p>${t('returnsText')}</p><a class="btn ghost-btn" href="/feedback">${t('feedback')}</a></div>
    <div class="panel reveal">${sizeTable('knit')}</div></div></section>`,
});

export const feedback = () => ({
  title: t('feedback'),
  body: html`<section class="sec first">${title(t('feedback'))}<form class="panel narrow" id="fb"><p>${t('feedbackSub')}</p><label class="field"><span>${t('message')}</span><textarea name="message" rows="5" maxlength="1000" required></textarea></label>${field(t('contactOpt'), 'contact', 'maxlength="120"')}<p class="form-error" role="alert"></p><button class="btn">${t('send')}</button></form></section>`,
  mount(root) { onSubmit($('#fb', root), async (d, f) => { await api('POST', '/api/issues', { ...d, page: document.referrer || location.pathname }); f.reset(); toast(t('thanks')); }); },
});

const PRIVACY = [
  ['Какие данные мы получаем: имя, почту, телефон и адрес, которые вы указываете сами; пароль хранится только в зашифрованном виде.',
    'Если вы это разрешили, запоминаем просмотры товаров и поисковые запросы, чтобы подбирать вещи. Это можно отключить и стереть в настройках аккаунта.',
    'Владелец магазина получает уведомления в Telegram о регистрации, заказах, отзывах и сообщениях, включая указанные в них контакты. Пароли и данные карт туда не передаются.',
    'Для определения страны ваш IP-адрес может проверяться через сервис ipwho.is.', 'Аккаунт можно удалить в настройках.', 'На вашу почту приходят письма о заказах и восстановлении пароля, а о наличии и цене вещей только если вы сами подписались. Отписаться можно по ссылке в письме или в аккаунте.'],
  ['We receive the name, email, phone and address you enter; passwords are stored only as secure hashes.',
    'With your permission we remember product views and searches to personalise picks. You can turn this off and erase it in account settings.',
    'The store owner gets Telegram notifications about sign-ups, orders, reviews and messages, including contacts in them. Passwords and card data are never sent.',
    'Your IP address may be checked with ipwho.is to detect your country.', 'You can delete your account in settings.', 'We email you about orders and password resets, and about stock or price only if you subscribe. Unsubscribe via the link in the email or in your account.'],
  ['Биз сиз жазган атыңызды, почтаңызды, телефонуңузду жана дарегиңизди алабыз; сырсөз шифрленген түрдө гана сакталат.',
    'Уруксат берсеңиз, көргөн буюмдарыңызды жана издөөлөрүңүздү эстеп калабыз. Муну аккаунт жөндөөлөрүнөн өчүрсө болот.',
    'Дүкөн ээси катталуу, буйрутма, пикир жана билдирүү жөнүндө Telegram аркылуу кабар алат. Сырсөз жана карта маалыматы жөнөтүлбөйт.',
    'Өлкөнү аныктоо үчүн IP дарегиңиз ipwho.is аркылуу текшерилиши мүмкүн.', 'Аккаунтту жөндөөлөрдөн өчүрсө болот.', 'Почтаңызга буйрутма жана сырсөз тууралуу каттар келет, ал эми буюмдун бар-жогу жана баасы тууралуу жазылсаңыз гана. Каттагы шилтеме же аккаунт аркылуу баш тарта аласыз.'],
];
export const privacy = () => ({ title: t('privacy'), body: html`<section class="sec first">${title(t('privacy'))}<div class="narrow panel">${(isDemo ? [t('demoPrivacy')] : PRIVACY[langIndex()]).map(p => html`<p>${p}</p>`)}</div></section>` });

export async function credits() {
  const list = await fetch(withBase('/img/products/credits.json')).then(r => r.json());
  return { title: t('credits'), body: html`<section class="sec first">${title(t('credits'))}<div class="narrow panel"><ul class="credits">${Object.entries(list).map(([slug, c]) => html`<li><img src="/img/products/${slug}-s.webp" alt="" width="36" height="48" loading="lazy"><span><a class="link" href="${/^https:\/\//.test(c.source) ? c.source : '#'}" target="_blank" rel="noopener noreferrer">${c.title || slug}</a><small>${c.author || '—'} · ${String(c.license).toUpperCase()} ${c.version || ''}, кадрировано</small></span></li>`)}</ul></div></section>` };
}
