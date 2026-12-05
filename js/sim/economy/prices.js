// The price table (data/prices.js) in the registry, and the taxi tariff's arithmetic. Pure module (runs under Node).
//   price(id) -> euros (a row of data/prices.js; its registry id is 'eur_' + id); PRICE_IDS
//   taxiFare(km, waitMin, { holiday, old }) -> euros, to the cent: first charge + km x per km + waiting minutes x per
//     minute, at least the minimum fare, plus the holiday supplement (old: the existing tariff, else the proposed one)
//   taxiCrossover(old) -> m/s: below it the meter counts time, above it distance (a minute costs what 1/5 km does)
import { register, S, C, pv } from '../params.js';
import { PRICES, PRICE_SOURCES } from '../../../data/prices.js';

register(PRICE_SOURCES, Object.fromEntries(PRICES.map(([id, v, unit, kind, src, note, range]) => ['eur_' + id, (kind === 'S' ? S : C)(v, unit, src, note, range || null)])));

export const PRICE_IDS = PRICES.map((r) => r[0]);
export const price = (id) => pv('eur_' + id);

export function taxiFare(km, waitMin, opt = null) {
  const o = opt && opt.old ? '_old' : '';
  const run = pv('eur_taxi_first' + o) + Math.max(0, km) * pv('eur_taxi_km' + o) + Math.max(0, waitMin) * pv('eur_taxi_wait' + o);
  const fare = Math.max(pv('eur_taxi_min' + o), run) + (opt && opt.holiday ? pv('eur_taxi_holiday') : 0);
  return Math.round(fare * 100) / 100;
}
export const taxiCrossover = (old = false) => (pv(old ? 'eur_taxi_wait_old' : 'eur_taxi_wait') / pv(old ? 'eur_taxi_km_old' : 'eur_taxi_km')) * 1000 / 60;
