// Правила подбора товаров. Общие для сервера и демо-версии в браузере.
const WEIGHT = { view: 1, search: 2, fav: 4, cart: 5 };
const norm = (s) => s.toLowerCase().replaceAll('ё', 'е');
export function matches(p, q) {
  const hay = norm([...p.names, ...p.descs, ...p.tags, p.category, p.material].join(' '));
  return norm(q).split(/\s+/).filter(Boolean).every(w => hay.includes(w.length > 4 ? w.slice(0, -2) : w));
}

/** events: от новых к старым. */
export function forEvents(products, events, limit = 8) {
  const score = new Map(), seen = new Map();
  const add = (k, v) => score.set(k, (score.get(k) || 0) + v);
  events.forEach((e, i) => {
    const w = WEIGHT[e.type] * (1 - i / 260);
    const hit = e.product_id ? products.filter(p => p.id === e.product_id) : e.query ? products.filter(p => matches(p, e.query)).slice(0, 6) : [];
    for (const p of hit) {
      add('c:' + p.category, w);
      add('g:' + p.gender, w * 0.5);
      p.tags.forEach(t => add('t:' + t, w * 0.6));
      if (e.type === 'view') seen.set(p.id, (seen.get(p.id) || 0) + 1);
    }
  });
  const rank = p => (score.get('c:' + p.category) || 0) + (score.get('g:' + p.gender) || 0)
    + p.tags.reduce((s, t) => s + (score.get('t:' + t) || 0), 0) / p.tags.length - (seen.get(p.id) || 0) * 2;
  const list = [...products].sort(events.length ? (a, b) => rank(b) - rank(a) : (a, b) => (b.old > 0) - (a.old > 0) || b.created - a.created);
  return { personal: events.length > 0, items: list.slice(0, limit) };
}

export function similarTo(products, id, limit = 4) {
  const base = products.find(p => p.id === id);
  if (!base) return [];
  const rank = p => (p.category === base.category ? 5 : 0) + p.tags.filter(t => base.tags.includes(t)).length * 2
    + (p.gender === base.gender ? 2 : 0) - Math.abs(p.price - base.price) / 100;
  return products.filter(p => p.id !== id).sort((a, b) => rank(b) - rank(a)).slice(0, limit);
}

const CLOTHES = ['outerwear', 'coats', 'knit', 'dresses', 'tailoring'];
/** «Собери образ»: к вещи подбираются другие части комплекта того же пола и настроения. */
export function lookFor(products, id) {
  const base = products.find(p => p.id === id);
  if (!base) return [];
  const slots = CLOTHES.includes(base.category) ? [['bags'], ['shoes'], ['accessories']]
    : [['outerwear', 'coats', 'knit', 'dresses', 'tailoring'], ...['bags', 'shoes', 'accessories'].filter(c => c !== base.category).map(c => [c])];
  const picked = [];
  let gender = base.gender;
  for (const cats of slots) {
    const rank = p => p.tags.filter(t => base.tags.includes(t)).length * 3 + (p.gender === gender ? 2 : p.gender === 'unisex' ? 1 : 0) - Math.abs(p.price - base.price) / 500;
    const best = products.filter(p => cats.includes(p.category) && p.id !== id && p.stock > 0 && (gender === 'unisex' || p.gender === 'unisex' || p.gender === gender))
      .sort((a, b) => rank(b) - rank(a))[0];
    if (best) { picked.push(best); if (gender === 'unisex') gender = best.gender; }
  }
  return picked.slice(0, 3);
}
