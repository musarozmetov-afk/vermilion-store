import { all, productView } from './db.js';
import { forEvents, similarTo, lookFor as buildLook } from '../public/js/rank.js';

const live = () => all('SELECT * FROM products WHERE active=1').map(productView);
export const forVisitor = (who, limit = 8) => forEvents(live(), who ? all('SELECT * FROM events WHERE who=? ORDER BY created DESC, id DESC LIMIT 200', who) : [], limit);
export const similar = (id, limit = 4) => similarTo(live(), id, limit);
export const lookFor = (id) => buildLook(live(), id);
