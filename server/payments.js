// Платёжный модуль. Сейчас только демо-режим: деньги не списываются.
// Для настоящего сервиса (Mbank, O!Деньги, ЮKassa, Kaspi и т.п.) замените функции ниже вызовами его API.
// Номер карты и CVC должны вводиться на странице провайдера и никогда не попадать на этот сервер.
import crypto from 'node:crypto';
import { env } from './env.js';

export const provider = env.PAYMENT_PROVIDER || 'demo';
const TEST_CARDS = { '4242': 'Visa', '4444': 'Mastercard', '0004': 'Мир', '0002': 'Visa' };

export function tokenizeDemo({ brand, last4 }) {
  if (provider !== 'demo' || TEST_CARDS[last4] !== brand) return null;
  return `demo_${crypto.randomBytes(8).toString('hex')}`;
}
export function charge(card) {
  if (provider !== 'demo') return { ok: false };
  return card.last4 === '0002' ? { ok: false } : { ok: true, status: 'demo' };
}
