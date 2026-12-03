// Собирает статическую демо-версию в папку dist: node demo/build.js /имя-репозитория
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CATALOG } from '../server/catalog.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist');
const base = (process.argv[2] || '').replace(/\/$/, '');
fs.rmSync(dist, { recursive: true, force: true });
fs.cpSync(path.join(root, 'public'), dist, { recursive: true });

const now = Date.UTC(2026, 0, 1);
const products = CATALOG.map((p, i) => {
  const img = `${base}/img/products/${p.slug}`;
  return { ...p, id: i + 1, stock: 12, active: true, created: now - i * 36e5, img: `${img}.webp`, thumb: `${img}-s.webp`, wide: `${img}-w.webp` };
});
const data = {
  CATALOG: products,
  RATES: { USD: 1, KGS: 87.5, KZT: 520, RUB: 92, UZS: 12800, EUR: 0.92 },
  SHIPPING: { fee: 8, freeFrom: 150, promo: 'VERMILION10', promoRate: 0.1 },
};
fs.writeFileSync(path.join(dist, 'js', 'demo-data.js'), Object.entries(data).map(([k, v]) => `export const ${k} = ${JSON.stringify(v)};`).join('\n'));
fs.copyFileSync(path.join(root, 'demo', 'demo-api.js'), path.join(dist, 'js', 'demo-api.js'));
fs.writeFileSync(path.join(dist, 'js', 'config.js'), "export { demo } from './demo-api.js';\n");

const page = fs.readFileSync(path.join(dist, 'index.html'), 'utf8').replace(/(href|src)="\//g, `$1="${base}/`);
fs.writeFileSync(path.join(dist, 'index.html'), page);
// GitHub Pages отдаёт 404.html на любой незнакомый адрес: так работают прямые ссылки на страницы.
fs.writeFileSync(path.join(dist, '404.html'), page);
fs.writeFileSync(path.join(dist, '.nojekyll'), '');
console.log('Демо собрано в dist для адреса', base || '/');
