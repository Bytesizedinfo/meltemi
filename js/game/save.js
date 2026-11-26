// Saving the game in the browser (localStorage), versioned so later phases can migrate old saves.
//   save(state)  ->  true if stored       load()  ->  state or null (null for a missing, broken or newer save)
// state: { v, savedAt, clock, active, leads: [{ car: index | null, x, y, z, yaw }], cars: [{ x, y, z, q: [x, y, z, w] }] }
export const SAVE_VERSION = 1;
const KEY = 'meltemi.save';

export function save(state) {
  try { localStorage.setItem(KEY, JSON.stringify({ ...state, v: SAVE_VERSION, savedAt: Date.now() })); return true; } catch (e) { return false; }
}

export function load() {
  let raw = null;
  try { raw = localStorage.getItem(KEY); } catch (e) { return null; }
  if (!raw) return null;
  try {
    const s = JSON.parse(raw);
    if (!s || typeof s !== 'object' || typeof s.v !== 'number' || s.v > SAVE_VERSION) return null;
    return migrate(s);
  } catch (e) { return null; }
}

// one place to bring older saves up to date (version 1 is the first)
function migrate(s) { return s; }

export function clearSave() { try { localStorage.removeItem(KEY); } catch (e) { /* storage unavailable */ } }
