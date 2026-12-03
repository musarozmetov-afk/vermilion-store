// Витрина: главная, каталог, товар, избранное, отзывы.
import { $, $$, html, icon, state, api, money, date, pname, pdesc, product, track, addToCart, toast, modal, field, onSubmit, write, errorText, setAlerts, withBase } from './core.js';
import { t } from './i18n.js';
import { pickSize } from './fit.js';
import { reveal, flyTo, viewer, enter, fabric, scrollFx } from './fx.js';
import { go, rerender } from './main.js';

export const CATS = ['outerwear', 'coats', 'knit', 'dresses', 'tailoring', 'bags', 'shoes', 'accessories'];
const bySlug = (s) => state.products.find(p => p.slug === s) || state.products[0];
const off = (p) => p.old > p.price ? Math.round((1 - p.price / p.old) * 100) : 0;
export const sizeLabel = (s) => s === 'ONE' ? '—' : s;
export const price = (p) => html`<span class="price"><b>${money(p.price)}</b>${off(p) ? html`<s>${money(p.old)}</s>` : ''}</span>`;
const stars = (n) => html`<span class="stars" aria-label="${n}/5">${[1, 2, 3, 4, 5].map(i => html`<i class="${i <= Math.round(n) ? 'on' : ''}">${icon('star')}</i>`)}</span>`;
export const heart = (p) => html`<button class="heart" data-fav="${p.id}" aria-pressed="${String(state.favs.includes(p.id))}" aria-label="${t('favs')}: ${pname(p)}">${icon('heart')}</button>`;

export function card(p) {
  return html`<article class="card reveal">
    <div class="card-media" data-tilt>
      <a href="/product/${p.id}" aria-label="${pname(p)}">
        <img src="${p.thumb}" alt="${pname(p)}" loading="lazy" decoding="async" width="600" height="800">
        <img class="alt" data-src="${p.wide}" alt="" width="600" height="800">
      </a>
      ${off(p) ? html`<span class="badge foil">−${off(p)}%</span>` : ''}
      ${p.stock === 0 ? html`<span class="badge sold">${t('out')}</span>` : ''}
      ${heart(p)}
      ${p.stock ? html`<div class="quick">${p.sizes.slice(0, 7).map(s => html`<button data-quick="${p.id}" data-size="${s}">${s === 'ONE' ? t('add') : s}</button>`)}</div>` : ''}
    </div>
    <a class="card-info" href="/product/${p.id}"><span class="card-name">${pname(p)}</span>${price(p)}</a>
  </article>`;
}
export const grid = (list, cls = '') => html`<div class="grid ${cls}">${list.map(card)}</div>`;
const head = (title, sub, link) => html`<header class="sec-head reveal"><div><h2>${title}</h2>${sub ? html`<p>${sub}</p>` : ''}</div>${link ? html`<a class="link" href="${link[1]}">${link[0]} ${icon('right')}</a>` : ''}</header>`;

const reviewList = (items) => items.length ? html`<ul class="reviews">${items.map(r => html`<li class="review reveal">
  <div class="review-top"><b>${r.name}</b>${stars(r.rating)}<time>${date(r.created)}</time></div>
  ${r.product_id && product(r.product_id) ? html`<a class="link" href="/product/${r.product_id}">${pname(product(r.product_id))}</a>` : ''}
  <p>${r.text}</p>${r.reply ? html`<p class="reply"><b>${t('reply')}:</b> ${r.reply}</p>` : ''}</li>`)}</ul>` : html`<p class="empty-line">${t('noReviews')}</p>`;

const reviewForm = (productId) => state.user ? html`<form class="panel review-form" data-review="${productId}">
  <h3>${t('writeReview')}</h3>
  <fieldset class="rate"><legend>${t('rating')}</legend>${[5, 4, 3, 2, 1].map(n => html`<input type="radio" name="rating" id="r${n}" value="${n}"><label for="r${n}" title="${n}">${icon('star')}</label>`)}</fieldset>
  <label class="field"><span>${t('yourReview')}</span><textarea name="text" rows="3" maxlength="1000" required></textarea></label>
  <p class="form-error" role="alert"></p><button class="btn">${t('send')}</button></form>`
  : html`<a class="btn ghost-btn" href="/account">${t('loginToReview')}</a>`;
const bindReview = (root) => $$('[data-review]', root).forEach(f => onSubmit(f, async (d) => {
  await api('POST', '/api/reviews', { product: Number(f.dataset.review), rating: Number(d.rating), text: d.text });
  toast(t('thanks')); rerender();
}));

export async function home() {
  const [rec, rev] = await Promise.all([api('GET', '/api/recommend'), api('GET', '/api/reviews')]);
  const slides = ['red-shell', 'biker-black', 'knit-red', 'knit-olive'].map(bySlug);
  const story = [['knit-rust', 's1'], ['dress-green', 's2'], ['gown-red', 's3']];
  const fresh = state.products.slice(0, 10);
  const words = t('h1').split('|');
  return {
    title: t('home'),
    body: html`
    <section class="hero">
      <div class="hero-text">
        <h1>${words.map((w, i) => html`<span class="line"><span style="--i:${i}">${w.trim()}</span></span>`)}</h1>
        <p class="lead">${t('lead')}</p>
        <div class="row"><a class="btn big" href="/catalog">${t('shopNow')}</a><a class="btn big ghost-btn" href="/catalog?gender=women">${t('women')}</a><a class="btn big ghost-btn" href="/catalog?gender=men">${t('men')}</a></div>
        <a class="hero-now" href="/product/${slides[0].id}"><span>${pname(slides[0])}</span><b>${money(slides[0].price)}</b>${icon('right')}</a>
        <div class="dots">${slides.map((p, i) => html`<button data-slide="${i}" aria-pressed="${String(i === 0)}" aria-label="${pname(p)}"><img src="${p.thumb}" alt="" width="60" height="80"></button>`)}</div>
      </div>
      <div class="hero-stage">
        <div class="slab slab-a" data-speed="0.12"></div><div class="slab slab-b" data-speed="-0.08"></div>
        <a class="fabric" href="/product/${slides[0].id}" aria-label="${pname(slides[0])}"><img src="${slides[0].img}" alt="${pname(slides[0])}" width="900" height="1200" fetchpriority="high"><canvas></canvas></a>
        <a class="float f1" href="/product/${bySlug('moto-women').id}" data-speed="-0.16"><img src="${bySlug('moto-women').thumb}" alt="${pname(bySlug('moto-women'))}" width="300" height="400"></a>
        <a class="float f2" href="/product/${bySlug('bag-mustard').id}" data-speed="0.2"><img src="${bySlug('bag-mustard').thumb}" alt="${pname(bySlug('bag-mustard'))}" width="300" height="400"></a>
      </div>
    </section>
    <div class="ticker" aria-hidden="true"><div>${[0, 1].map(() => html`<span>${CATS.map(c => html`<em>${t(c)}</em><i></i>`)}<em>${t('promoT')}</em><i></i></span>`)}</div></div>
    <section class="sec">${head(rec.personal ? t('forYou') : t('season'), rec.personal ? t('forYouSub') : t('seasonSub'), [t('showAll'), '/catalog'])}${grid(rec.items)}</section>
    <section class="sec">${head(t('byType'))}<div class="mosaic">${CATS.map((c, i) => { const p = state.products.find(x => x.category === c); return p ? html`<a class="tile reveal t${i}" href="/catalog?cat=${c}"><img src="${p.wide}" alt="" loading="lazy"><span>${t(c)}</span></a>` : ''; })}</div></section>
    <section class="story">${story.map(([slug, k], i) => { const p = bySlug(slug); return html`<div class="chapter c${i}">
      <a class="chapter-img" href="/product/${p.id}" data-grow><img src="${p.img}" alt="${pname(p)}" loading="lazy"></a>
      <div class="chapter-text"><h2 class="reveal">${t(k + 't')}</h2><p class="reveal">${t(k + 'd')}</p><a class="btn light reveal" href="/product/${p.id}">${pname(p)} · ${money(p.price)}</a></div></div>`; })}</section>
    <section class="sec">${head(t('allNew'), '', [t('showAll'), '/catalog?sort=new'])}
      <div class="rail-wrap"><button class="icon-btn rail-btn" data-rail="-1" aria-label="${t('prev')}">${icon('left')}</button><div class="rail">${fresh.map(card)}</div><button class="icon-btn rail-btn r" data-rail="1" aria-label="${t('next')}">${icon('right')}</button></div></section>
    <section class="promo reveal"><div><h2>${t('promoT')}</h2><p>${t('promoD')}</p></div><button class="code foil" data-copy="${state.shipping.promo}"><b>${state.shipping.promo}</b><span>${t('copy')}</span></button></section>
    <section class="sec">${head(t('reviews'), '', [t('writeReview'), '/reviews'])}${reviewList(rev.items.slice(0, 3))}</section>`,
    mount(root, signal) {
      const dots = $$('[data-slide]', root), now = $('.hero-now', root), link = $('.fabric', root);
      const show = fabric(link, slides.map(p => p.img), signal, (i) => {
        const p = slides[i];
        dots.forEach((d, n) => d.setAttribute('aria-pressed', n === i));
        link.href = now.href = `/product/${p.id}`; link.setAttribute('aria-label', pname(p));
        $('span', now).textContent = pname(p); $('b', now).textContent = money(p.price);
        now.animate([{ opacity: 0, transform: 'translateX(-14px)' }, { opacity: 1, transform: 'none' }], 500);
      });
      dots.forEach(d => d.addEventListener('click', () => show.show(Number(d.dataset.slide))));
      const rail = $('.rail', root);
      $$('[data-rail]', root).forEach(b => b.addEventListener('click', () => rail.scrollBy({ left: Number(b.dataset.rail) * rail.clientWidth * 0.8, behavior: 'smooth' })));
      $('[data-copy]', root).addEventListener('click', async (e) => {
        try { await navigator.clipboard.writeText(e.currentTarget.dataset.copy); toast(t('copied')); } catch { toast(state.shipping.promo); }
      });
      scrollFx(root, signal);
    },
  };
}

const norm = (s) => s.toLowerCase().replaceAll('ё', 'е');
export function find(query) {
  const words = norm(query).split(/\s+/).filter(Boolean);
  return state.products.filter(p => {
    const hay = norm([...p.names, ...p.descs, ...p.tags, p.category, p.material, t(p.category), t(p.gender)].join(' '));
    return words.every(w => hay.includes(w.length > 4 ? w.slice(0, -2) : w));
  });
}

export function catalog(_, q) {
  const f = { cat: q.get('cat') || '', gender: q.get('gender') || '', size: q.get('size') || '', max: Number(q.get('max')) || 0, sort: q.get('sort') || 'new', q: q.get('q') || '', sale: q.get('sale') === '1' };
  const top = Math.ceil(Math.max(...state.products.map(p => p.price)));
  const list = () => (f.q ? find(f.q) : [...state.products])
    .filter(p => (!f.cat || p.category === f.cat) && (!f.gender || p.gender === f.gender || p.gender === 'unisex') && (!f.size || p.sizes.includes(f.size)) && (!f.max || p.price <= f.max) && (!f.sale || off(p)))
    .sort((a, b) => f.sort === 'cheap' ? a.price - b.price : f.sort === 'dear' ? b.price - a.price : b.created - a.created);
  const sizes = [...new Set(state.products.flatMap(p => p.sizes))].filter(s => s !== 'ONE').sort((a, b) => (Number(a) || 0) - (Number(b) || 0));
  const title = f.q ? `${t('results')}: ${f.q}` : f.sale ? t('sale') : f.cat ? t(f.cat) : f.gender ? t(f.gender) : t('catalog');
  const opt = (v, label, cur) => html`<option value="${v}" ${v === cur ? 'selected' : ''}>${label}</option>`;
  const result = () => { const l = list(); return html`<p class="count">${t('found')}: ${l.length}</p>${l.length ? grid(l) : html`<div class="empty"><p>${t('nothing')}</p><a class="btn" href="/catalog">${t('reset')}</a></div>`}`; };
  return {
    title,
    body: html`<section class="sec first"><h1 class="page-title">${title}</h1>
      <nav class="chips"><a href="/catalog" class="${!f.cat && !f.sale ? 'on' : ''}">${t('all')}</a>${CATS.map(c => html`<a href="/catalog?cat=${c}" class="${f.cat === c ? 'on' : ''}">${t(c)}</a>`)}<a href="/catalog?sale=1" class="${f.sale ? 'on' : ''}">${t('sale')}</a></nav>
      <form class="filters">
        <select name="gender" aria-label="${t('anyGender')}">${opt('', t('anyGender'), f.gender)}${['women', 'men'].map(g => opt(g, t(g), f.gender))}</select>
        <select name="size" aria-label="${t('size')}">${opt('', t('anySize'), f.size)}${sizes.map(s => opt(s, s, f.size))}</select>
        <label class="range"><span>${t('priceTo')} <b>${money(f.max || top)}</b></span><input type="range" name="max" min="50" max="${top}" step="1" value="${f.max || top}"></label>
        <select name="sort" aria-label="${t('sort')}">${opt('new', t('sNew'), f.sort)}${opt('cheap', t('sCheap'), f.sort)}${opt('dear', t('sDear'), f.sort)}</select>
        <a class="link" href="/catalog">${t('reset')}</a>
      </form>
      <div id="result">${result()}</div></section>`,
    mount(root) {
      const form = $('.filters', root);
      form.addEventListener('submit', e => e.preventDefault());
      form.addEventListener('input', () => {
        const d = Object.fromEntries(new FormData(form));
        Object.assign(f, { gender: d.gender, size: d.size, sort: d.sort, max: Number(d.max) >= top ? 0 : Number(d.max) });
        $('.range b', form).textContent = money(f.max || top);
        const params = new URLSearchParams(Object.entries({ cat: f.cat, gender: f.gender, size: f.size, max: f.max || '', sort: f.sort === 'new' ? '' : f.sort, q: f.q, sale: f.sale ? '1' : '' }).filter(([, v]) => v));
        history.replaceState(null, '', withBase(`/catalog${params.size ? '?' + params : ''}`));
        $('#result', root).innerHTML = result().toString();
        reveal(root);
      });
    },
  };
}

const SIZE_ROWS = [['XS', '80–84', '62–66', '88–92'], ['S', '84–90', '66–72', '92–97'], ['M', '90–96', '72–78', '97–102'], ['L', '96–104', '78–86', '102–108'], ['XL', '104–112', '86–94', '108–114']];
const MATERIALS = { nylon: ['нейлон', 'nylon', 'нейлон'], fauxfur: ['искусственный мех', 'faux fur', 'жасалма тери'], cotton: ['хлопок', 'cotton', 'пахта'], wool: ['шерсть', 'wool', 'жүн'], leather: ['кожа', 'leather', 'булгаары'], woolblend: ['смесовая шерсть', 'wool blend', 'аралаш жүн'], tulle: ['фатин', 'tulle', 'фатин'], viscose: ['вискоза', 'viscose', 'вискоза'], suede: ['замша', 'suede', 'замша'], canvas: ['плотный текстиль', 'canvas', 'калың кездеме'], nubuck: ['нубук', 'nubuck', 'нубук'], metal: ['металл и стекло', 'metal and glass', 'металл жана айнек'] };

export async function productPage({ id }) {
  const p = product(id);
  if (!p) return null;
  const [sim, rev, look] = await Promise.all([api('GET', `/api/similar/${p.id}`), api('GET', `/api/reviews?product=${p.id}`), api('GET', `/api/look/${p.id}`)]);
  const outfit = p.stock && look.items.length ? [p, ...look.items.map(x => product(x.id)).filter(Boolean)] : [];
  const recent = state.recent.filter(x => x !== p.id).map(product).filter(Boolean).slice(0, 4);
  const rating = state.ratings.find(r => r.id === p.id);
  const lang = ['ru', 'en', 'ky'].indexOf(state.prefs.lang);
  const views = [['vFront', p.img, ''], ['vFull', p.wide, 'contain'], ['vDetail', p.img, 'detail']];
  const one = p.sizes.length === 1;
  return {
    title: pname(p),
    body: html`<section class="pdp cat-${p.category}">
      <nav class="crumbs"><a href="/catalog">${t('catalog')}</a>${icon('right')}<a href="/catalog?cat=${p.category}">${t(p.category)}</a></nav>
      <div class="viewer">
        <div class="enter">
          <div class="prism-stage" tabindex="0" aria-label="${t('drag')}">
            <div class="prism">${views.map(([k, src, cls], i) => html`<div class="face ${cls}" style="--n:${i}"><img src="${src}" alt="${pname(p)}: ${t(k)}" draggable="false"></div>`)}</div>
          </div>
        </div>
        <div class="viewer-bar">
          <button class="icon-btn" data-step="-1" aria-label="${t('prev')}">${icon('left')}</button>
          <div class="thumbs">${views.map(([k, src, cls]) => html`<button data-view class="${cls}" aria-label="${t(k)}"><img src="${src === p.img ? p.thumb : src}" alt=""><span>${t(k)}</span></button>`)}</div>
          <button class="icon-btn" data-zoom aria-label="${t('zoom')}">${icon('zoom')}</button>
          <button class="icon-btn" data-step="1" aria-label="${t('next')}">${icon('right')}</button>
        </div>
        <p class="hint">${t('drag')}</p>
      </div>
      <div class="buy">
        <h1>${pname(p)}</h1>
        ${rating ? html`<a class="rating-line" href="#reviews">${stars(rating.avg)}<span>${rating.avg} (${rating.n})</span></a>` : ''}
        <div class="buy-price">${price(p)}${off(p) ? html`<span class="badge foil">−${off(p)}%</span>` : ''}</div>
        <p class="lead">${pdesc(p)}</p>
        <fieldset class="sizes"><legend>${t('size')} ${!one ? html`<button type="button" class="link" data-guide>${t('sizeGuide')}</button>` : ''}</legend>
          ${!one ? html`<button type="button" class="btn ghost-btn fit-btn" data-fit>${icon('ruler')} ${t('fitBtn')}</button><span class="break"></span>` : ''}
          ${p.sizes.map(s => html`<input type="radio" name="size" id="s-${s}" value="${s}" ${one ? 'checked' : ''}><label for="s-${s}">${sizeLabel(s)}</label>`)}</fieldset>
        <p class="stock ${p.stock < 5 ? 'low' : ''}">${p.stock === 0 ? t('out') : p.stock < 5 ? t('few') : t('inStock')}</p>
        <div class="buy-actions"><button class="btn big" data-add ${p.stock ? '' : 'disabled'}>${icon('bag')} ${t('add')}</button>${heart(p)}</div>
        <button class="btn big blue" data-buy ${p.stock ? '' : 'disabled'}>${t('buy1')}</button>
        <button class="btn watch ${p.stock ? 'ghost-btn' : 'big'}" data-watch aria-pressed="${String(state.watches.includes(p.id))}">${watchLabel(p)}</button>
        <details open><summary>${t('descr')}</summary><p>${t('material')}: ${MATERIALS[p.material]?.[lang] || p.material}. ${t(p.category)}, ${t(p.gender).toLowerCase()}.</p></details>
        <details><summary>${t('delivery')}</summary><p>${t('deliveryText', { free: money(state.shipping.freeFrom), fee: money(state.shipping.fee) })}</p></details>
      </div>
    </section>
    ${outfit.length > 1 ? html`<section class="sec look">${head(t('lookTitle'), t('lookSub'))}
      <div class="look-row">${outfit.map((x, i) => html`<div class="look-item reveal" data-look="${x.id}">
        <a href="/product/${x.id}"><img src="${x.thumb}" alt="${pname(x)}" loading="lazy" width="600" height="800"></a>
        <label class="check"><input type="checkbox" checked><span>${pname(x)}</span></label>${price(x)}
        ${x.sizes.length === 1 ? html`<input type="hidden" value="${x.sizes[0]}" data-look-size>` : html`<select data-look-size aria-label="${t('size')}: ${pname(x)}"><option value="">${t('chooseSize')}</option>${x.sizes.map(s => html`<option value="${s}">${s}</option>`)}</select>`}
      </div>${i < outfit.length - 1 ? html`<span class="look-plus" aria-hidden="true">${icon('plus')}</span>` : ''}`)}</div>
      <div class="look-total reveal"><p><span>${t('total')}</span><b data-look-sum></b></p><button class="btn big blue" data-look-add>${icon('bag')} ${t('lookAdd')}</button></div>
    </section>` : ''}
    <section class="sec">${head(t('similar'))}${grid(sim.items)}</section>
    <section class="sec" id="reviews">${head(t('reviews'))}<div class="two">${reviewList(rev.items)}${reviewForm(p.id)}</div></section>
    ${recent.length ? html`<section class="sec">${head(t('recent'))}${grid(recent)}</section>` : ''}`,
    mount(root, signal) {
      state.recent = [p.id, ...state.recent.filter(x => x !== p.id)].slice(0, 12); write('recent', state.recent);
      track('view', { product: p.id });
      viewer($('.viewer', root), signal);
      enter($('.enter', root), p.category);
      const chosen = () => {
        const s = $('.sizes input:checked', root)?.value;
        if (!s) { const box = $('.sizes', root); box.classList.remove('shake'); void box.offsetWidth; box.classList.add('shake'); toast(t('chooseSize')); box.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
        return s;
      };
      $('[data-add]', root).addEventListener('click', () => {
        const s = chosen(); if (!s) return;
        addToCart(p.id, s); flyTo($('.face img', root), 'cart'); toast(t('added'), [t('cart'), '/cart']);
      });
      $('[data-buy]', root).addEventListener('click', async () => {
        const s = chosen(); if (!s) return;
        if (!state.user) { addToCart(p.id, s); toast(t('e_auth')); return go('/account?next=/checkout'); }
        try {
          const cards = (await api('GET', '/api/cards')).items, u = state.user;
          if (!cards.length || !u.address || !u.phone) { addToCart(p.id, s); return go('/checkout'); }
          const items = [{ id: p.id, size: s, qty: 1 }], quote = await api('POST', '/api/quote', { items }), c = cards[0];
          const d = modal(html`<h2>${t('buy1')}</h2><p>${pname(p)}, ${sizeLabel(s)}</p><p>${u.address}</p><p>${c.brand} •• ${c.last4}</p><p class="big-sum">${t('total')}: ${money(quote.total)}</p><p class="note">${t('demo')}</p><form><p class="form-error" role="alert"></p><button class="btn big blue">${t('place')}</button></form>`);
          onSubmit($('form', d), async () => {
            const o = await api('POST', '/api/orders', { items, method: 'card', card: c.id, name: u.name, phone: u.phone, address: u.address });
            p.stock = Math.max(0, p.stock - 1); d.close(); go(`/done/${o.id}`);
          });
        } catch (e) { toast(errorText(e)); }
      });
      $('[data-fit]', root)?.addEventListener('click', () => fitDialog(p, (size) => {
        const input = $$('.sizes input', root).find(i => i.value === size);
        if (input) input.checked = true;
      }));
      const items = $$('[data-look]', root);
      if (items.length) {
        const chosenItems = () => items.filter(el => $('input[type=checkbox]', el).checked);
        const total = () => {
          const list = chosenItems();
          $('[data-look-sum]', root).textContent = money(list.reduce((s, el) => s + product(el.dataset.look).price, 0));
          $('[data-look-add]', root).disabled = !list.length;
          items.forEach(el => el.classList.toggle('off', !list.includes(el)));
        };
        items.forEach(el => el.addEventListener('change', (e) => { e.target.classList.remove('missing'); total(); }));
        // Размер, выбранный выше, подставляется и в образ.
        $('.sizes', root).addEventListener('change', (e) => { const s = $('select[data-look-size]', items[0]); if (s) s.value = e.target.value; });
        $('[data-look-add]', root).addEventListener('click', () => {
          const list = chosenItems(), missing = list.filter(el => !$('[data-look-size]', el).value);
          if (missing.length) {
            missing.forEach(el => { const s = $('[data-look-size]', el); s.classList.add('missing'); el.classList.remove('shake'); void el.offsetWidth; el.classList.add('in', 'shake'); });
            return toast(t('chooseSize'));
          }
          list.forEach((el, i) => {
            addToCart(Number(el.dataset.look), $('[data-look-size]', el).value);
            setTimeout(() => flyTo($('img', el), 'cart'), i * 180);
          });
          toast(t('lookAdded'), [t('cart'), '/cart']);
        });
        total();
      }
      const watch = $('[data-watch]', root);
      const paintWatch = () => { watch.setAttribute('aria-pressed', state.watches.includes(p.id)); watch.innerHTML = watchLabel(p).toString(); };
      document.addEventListener('counts', paintWatch, { signal });
      watch.addEventListener('click', async () => {
        if (!state.user) { toast(t('e_auth')); return go(`/account?next=/product/${p.id}`); }
        const on = state.watches.includes(p.id);
        watch.disabled = true;
        try {
          setAlerts(await api(on ? 'DELETE' : 'POST', on ? `/api/watches/${p.id}` : '/api/watches', { product: p.id }));
          toast(t(on ? 'watchOff' : 'watchOn'), on ? null : [t('alerts'), '/account?tab=alerts']);
        } catch (e) { toast(errorText(e)); }
        watch.disabled = false;
      });
      $('[data-guide]', root)?.addEventListener('click', () => modal(sizeTable(p.category)));
      bindReview(root);
    },
  };
}
function fitDialog(p, apply) {
  const saved = state.fit || {}, shoes = p.category === 'shoes';
  const body = saved.body || (p.gender === 'men' || p.category === 'tailoring' ? 'men' : 'women');
  const option = (v, label, current) => html`<option value="${v}" ${v === current ? 'selected' : ''}>${label}</option>`;
  const d = modal(html`<h2>${t('fitBtn')}</h2><form>
    ${shoes ? field(t('foot'), 'foot', 'type="number" min="21" max="32" step="0.1" required inputmode="decimal"', saved.foot || '') : html`
      <label class="field"><span>${t('figure')}</span><select name="body">${option('women', t('figureW'), body)}${option('men', t('figureM'), body)}</select></label>
      <div class="cols">${field(t('height'), 'height', 'type="number" min="130" max="220" required inputmode="numeric"', saved.height || '')}${field(t('weight'), 'weight', 'type="number" min="35" max="200" required inputmode="numeric"', saved.weight || '')}</div>
      <label class="field"><span>${t('fitStyle')}</span><select name="fit">${option('tight', t('fitTight'), saved.fit)}${option('regular', t('fitRegular'), saved.fit || 'regular')}${option('loose', t('fitLoose'), saved.fit)}</select></label>`}
    <button class="btn big">${t('fitGo')}</button><div class="fit-result" aria-live="polite"></div><p class="note">${t(shoes ? 'footHint' : 'fitHint')}</p></form>`);
  onSubmit($('form', d), async (v) => {
    const input = { ...saved, ...v, height: Number(v.height || saved.height), weight: Number(v.weight || saved.weight), foot: Number(v.foot || saved.foot) };
    state.fit = input; write('fit', input);
    const found = pickSize(p.category, p.sizes, input), box = $('.fit-result', d);
    box.innerHTML = found ? html`<p>${t('fitYours')}</p><b>${found.size}</b>${found.exact ? '' : html`<p>${t('fitNear', { size: found.wanted })}</p>`}<button type="button" class="btn blue" data-use>${t('fitUse')}</button>`.toString() : html`<p>${t('e_size')}</p>`.toString();
    $('[data-use]', box)?.addEventListener('click', () => { apply(found.size); d.close(); });
  });
}
const watchLabel = (p) => html`${icon(state.watches.includes(p.id) ? 'check' : 'bell')} ${t(state.watches.includes(p.id) ? 'watching' : p.stock ? 'watchPrice' : 'watchStock')}`;
export function sizeTable(category) {
  if (category === 'shoes') return html`<h2>${t('sizeGuide')}</h2><table><tr><th>EU</th><th>cm</th></tr>${[36, 37, 38, 39, 40, 41, 42, 43, 44].map(n => html`<tr><td>${n}</td><td>${(n * 0.667 - 1.2).toFixed(1)}</td></tr>`)}</table>`;
  if (category === 'tailoring') return html`<h2>${t('sizeGuide')}</h2><table><tr><th>${t('size')}</th><th>1, cm</th></tr>${[46, 48, 50, 52, 54].map(n => html`<tr><td>${n}</td><td>${n * 2 - 2}–${n * 2 + 2}</td></tr>`)}</table><p>1: ${state.prefs.lang === 'en' ? 'chest' : state.prefs.lang === 'ky' ? 'көкүрөк' : 'обхват груди'}</p>`;
  const cols = { ru: ['Грудь', 'Талия', 'Бёдра'], en: ['Chest', 'Waist', 'Hips'], ky: ['Көкүрөк', 'Бел', 'Жамбаш'] }[state.prefs.lang];
  return html`<h2>${t('sizeGuide')}</h2><table><tr><th>${t('size')}</th>${cols.map(c => html`<th>${c}, cm</th>`)}</tr>${SIZE_ROWS.map(r => html`<tr>${r.map(v => html`<td>${v}</td>`)}</tr>`)}</table>`;
}

export function favorites() {
  const list = state.favs.map(product).filter(Boolean);
  return { title: t('favs'), body: html`<section class="sec first"><h1 class="page-title">${t('favs')}</h1>${list.length ? grid(list) : html`<div class="empty"><span class="empty-icon">${icon('heart')}</span><p>${t('emptyFav')}</p><a class="btn" href="/catalog">${t('shopNow')}</a></div>`}</section>` };
}

export async function reviewsPage() {
  const { items } = await api('GET', '/api/reviews');
  const avg = items.length ? (items.reduce((s, r) => s + r.rating, 0) / items.length).toFixed(1) : null;
  return { title: t('reviews'), body: html`<section class="sec first"><h1 class="page-title">${t('reviews')}</h1>${avg ? html`<p class="avg"><b>${avg}</b>${stars(avg)}<span>${items.length}</span></p>` : ''}<div class="two">${reviewList(items)}<div>${reviewForm(0)}<p class="gap"><a class="link" href="/feedback">${t('feedback')}</a></p></div></div></section>`, mount: bindReview };
}
