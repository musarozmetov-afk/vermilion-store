// Примерный подбор размера по росту и весу (обувь: по длине стопы).
const LETTERS = ['XS', 'S', 'M', 'L', 'XL', 'XXL'];
const under = (value, limits) => { const i = limits.findIndex(l => value < l); return i < 0 ? limits.length : i; };

export function estimate({ body, height, weight }) {
  return body === 'men'
    ? { chest: 0.6 * weight - 0.1 * (height - 178) + 53, waist: 0.75 * weight - 0.2 * (height - 178) + 27 }
    : { chest: 0.7 * weight - 0.15 * (height - 165) + 48, waist: 0.85 * weight - 0.3 * (height - 165) + 22 };
}

function nearest(wanted, sizes, order) {
  if (sizes.includes(wanted)) return { size: wanted, wanted, exact: true };
  const target = order(wanted);
  const known = sizes.filter(s => Number.isFinite(order(s)));
  if (!known.length) return null;
  return { size: known.sort((a, b) => Math.abs(order(a) - target) - Math.abs(order(b) - target))[0], wanted, exact: false };
}

export function pickSize(category, sizes, input) {
  const num = (s) => /^\d+$/.test(s) ? Number(s) : NaN;
  if (category === 'shoes') return nearest(String(Math.round((input.foot + 1.2) / 0.667)), sizes, num);
  const m = estimate(input);
  const ease = { tight: -2, regular: 0, loose: 5 }[input.fit] || 0;
  const chest = m.chest + ease;
  if (sizes.some(s => Number.isFinite(num(s)))) return nearest(String(2 * Math.round(chest / 4)), sizes, num);
  let i = input.body === 'men' ? under(chest, [88, 96, 102, 108, 116]) : under(chest, [84, 90, 96, 104, 112]);
  // Для платьев важна и талия: берём больший из двух размеров.
  if (category === 'dresses' && input.body !== 'men') i = Math.max(i, under(m.waist + ease, [66, 72, 78, 86, 94]));
  return nearest(LETTERS[i], sizes, s => { const n = LETTERS.indexOf(s); return n < 0 ? NaN : n; });
}
