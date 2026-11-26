// Shared test helpers. Rapier is injected (Node imports the vendored file; the page uses the import map).
let RAPIER = null;
export function useRapier(r) { RAPIER = r; }
export async function rapier() { if (!RAPIER) throw new Error('Rapier not injected'); return RAPIER; }
export const near = (a, b, tol) => Math.abs(a - b) <= tol;
export const within = (a, lo, hi) => a >= lo && a <= hi;
