// The leads' wallets: integer cents per lead, what is owed (a fine the lead could not pay at once), and a ledger of the
// last 50 entries each. Plain JSON-able objects, so a save is a copy. Pure module (runs under Node).
//   const W = createWallet({ lena: 300, nico: 150 })     euros at the start (story's purse_lena, purse_nico)
//   money(W, lead) / owed(W, lead) -> euros
//   pay(W, lead, eur, what) -> true, or false (and nothing changes) when the lead is short
//   earn(W, lead, eur, what) -> euros of debt it paid off (what is owed goes first; no interest, no penalty)
//   owe(W, lead, eur, what) -> { paid, owed }: takes what there is and owes the rest (a fine at release)
//   ledger(W, lead) -> [{ what, c (signed cents), day, owed (cents left owing, if any) }], oldest first
//   W.day: the day number new entries are dated with (the game sets it from the calendar)
//   carryOver(purse) -> a wallet from an old save's purse { lena: eur, nico: eur }
//   restoreWallet(o, purse) -> the saved wallet o, or carryOver(purse) when o is not one
// The story's purse goes through the wallet (js/sim/social/relations.js): bindWallet(S, W) makes the story state S use W
// for its scenes' money effects and tests, and keeps S.purse (the story's own euros, its fallback without the economy
// system) equal to W. purseMoney(S, lead), purseAdd(S, lead, eur, what) -> bool are what relations.js calls.
export const LEADS = ['lena', 'nico'];
export const LEDGER_MAX = 50;
export const cents = (eur) => Math.round((+eur || 0) * 100);

const account = (W, lead) => W.leads[lead] || (W.leads[lead] = { c: 0, owed: 0, log: [] });
function entry(A, what, c, day, owed) {
  const e = { what: String(what || ''), c, day: day | 0 }; if (owed) e.owed = owed;
  A.log.push(e); if (A.log.length > LEDGER_MAX) A.log.splice(0, A.log.length - LEDGER_MAX);
}

export function createWallet(start = {}) {
  const W = { v: 1, day: 0, leads: {} };
  for (const l of LEADS) account(W, l).c = Math.max(0, cents(start[l]));
  return W;
}
export const money = (W, lead) => (W.leads[lead] ? W.leads[lead].c / 100 : 0);
export const owed = (W, lead) => (W.leads[lead] ? W.leads[lead].owed / 100 : 0);
export const ledger = (W, lead) => (W.leads[lead] ? W.leads[lead].log : []);

// a line on the ledger with no amount (a let that lapsed: nothing paid, nothing owed)
export function note(W, lead, what) { entry(account(W, lead), what, 0, W.day); }
export function pay(W, lead, eur, what) {
  const c = cents(eur); if (c <= 0) return c === 0;
  const A = account(W, lead); if (A.c < c) return false;
  A.c -= c; entry(A, what, -c, W.day); mirror(W, lead); return true;
}
export function earn(W, lead, eur, what) {
  const c = cents(eur); if (c <= 0) return 0;
  const A = account(W, lead); A.c += c; entry(A, what, c, W.day);
  let back = 0;
  if (A.owed > 0) { back = Math.min(A.owed, A.c); A.owed -= back; A.c -= back; entry(A, 'Paid off what was owed', -back, W.day, A.owed); }
  mirror(W, lead); return back / 100;
}
export function owe(W, lead, eur, what) {
  const c = cents(eur), A = account(W, lead); if (c <= 0) return { paid: 0, owed: 0 };
  const p = Math.min(c, A.c), rest = c - p;
  A.c -= p; A.owed += rest; entry(A, what, -p, W.day, rest ? A.owed : 0);
  mirror(W, lead); return { paid: p / 100, owed: rest / 100 };
}

export function carryOver(purse) {
  const W = createWallet(purse || {});
  for (const l of LEADS) entry(account(W, l), 'Carried over', W.leads[l].c, 0);
  return W;
}
export function restoreWallet(o, purse) {
  if (!o || typeof o !== 'object' || !o.leads) return carryOver(purse);
  const W = createWallet({}); W.day = o.day | 0;
  for (const [l, a] of Object.entries(o.leads)) {
    const A = account(W, l); A.c = Math.max(0, Math.round(+a.c || 0)); A.owed = Math.max(0, Math.round(+a.owed || 0));
    A.log = Array.isArray(a.log) ? a.log.slice(-LEDGER_MAX).map((e) => ({ what: String(e.what || ''), c: Math.round(+e.c || 0), day: e.day | 0, ...(e.owed ? { owed: Math.round(+e.owed) } : {}) })) : [];
  }
  return W;
}

// ---- the story's purse through the wallet ----
const BOUND = new WeakMap(), MIRROR = new WeakMap();   // story state -> wallet; wallet -> story state (not saved)
export function bindWallet(S, W) {
  BOUND.set(S, W); MIRROR.set(W, S);
  if (S.purse) for (const l of Object.keys(W.leads)) S.purse[l] = money(W, l);
}
export const walletOf = (S) => BOUND.get(S) || null;
function mirror(W, lead) { const S = MIRROR.get(W); if (S && S.purse && BOUND.get(S) === W) S.purse[lead] = W.leads[lead].c / 100; }
export function purseMoney(S, lead) { const W = BOUND.get(S); return W ? money(W, lead) : (S.purse && S.purse[lead]) || 0; }
// a scene's money effect: a gain is earned, a cost paid; refused (false, nothing changes) when the lead is short
export function purseAdd(S, lead, eur, what) {
  const W = BOUND.get(S);
  if (W) return eur >= 0 ? (earn(W, lead, eur, what), true) : pay(W, lead, -eur, what);
  const have = cents(S.purse[lead] || 0), d = cents(eur);   // no economy system: the story's own euros, never below zero
  if (have + d < 0) return false;
  S.purse[lead] = (have + d) / 100; return true;
}
