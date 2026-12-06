// The pause panel on the HUD, in the shop counter's style (js/ui/shop.js: the chip glass, Barlow, the sun and sea
// accents of css/app.css): a title, the four pages as tabs, the rows of the page (or the page list), a note, the live
// frame time on the graphics page, and the keys. DOM only; systems/settings.js owns the state.
//   const ui = createSettingsUI(document.getElementById('hud'))
//   ui.render(model)   model { tabs: [{ name, sel, on }], rows: [{ name, value, sel, dim, keys (a controls group) }],
//     note, live, hint }
//   ui.show(on), ui.shown()
const CSS = `
.st { position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%); width: min(460px, 92vw); max-height: 86vh; display: flex; flex-direction: column; z-index: 20;
  background: rgba(11, 18, 22, .9); border: 1px solid rgba(241, 236, 225, .22); border-radius: 14px; backdrop-filter: blur(4px); font: 14px/1.35 var(--body); color: var(--paper); text-shadow: none; overflow: hidden; }
.st-top { padding: 10px 14px 2px; font: 600 15px var(--display); letter-spacing: .08em; text-transform: uppercase; color: var(--sun); }
.st-tabs { display: flex; gap: 14px; padding: 2px 14px 7px; border-bottom: 1px solid rgba(241, 236, 225, .14); font: 600 12px var(--display); letter-spacing: .1em; text-transform: uppercase; color: var(--mute); }
.st-tabs .on { color: var(--paper); box-shadow: 0 2px 0 var(--sun); }
.st-body { display: flex; flex-direction: column; padding: 8px 10px; gap: 4px; overflow-y: auto; }
.st-row { display: flex; justify-content: space-between; align-items: baseline; gap: 12px; padding: 6px 8px; border-radius: 6px; border: 1px solid transparent; font: 600 14px var(--display); letter-spacing: .05em; }
.st-row span { font: 500 13px var(--body); color: var(--paper); white-space: nowrap; }
.st-row.sel { border-color: var(--sun); background: rgba(255, 196, 90, .08); }
.st-row.sel span::before { content: '\\2039  '; color: var(--sun); }
.st-row.sel span::after { content: '  \\203A'; color: var(--sun); }
.st-row.fixed span::before, .st-row.fixed span::after { content: none; }
.st-row.dim { color: var(--mute); }
.st-row.dim span { color: var(--mute); }
.st-keys { flex-direction: column; align-items: stretch; gap: 2px; }
.st-keys div { font: 400 12.5px/1.45 var(--body); color: var(--mute); letter-spacing: 0; }
.st-keys b { color: var(--paper); font-weight: 600; }
.st-note { margin: 2px 8px 2px; font-size: 12.5px; color: var(--sea); }
.st-live { margin: 4px 8px 2px; font: 500 12px var(--body); color: var(--mute); }
.st-live b { color: var(--paper); font-weight: 600; }
.st-hint { padding: 6px 12px 9px; font-size: 11px; color: var(--mute); border-top: 1px solid rgba(241, 236, 225, .14); }
.st-hint b { color: var(--paper); }
`;
export function createSettingsUI(hudRoot) {
  const style = document.createElement('style'); style.textContent = CSS; document.head.append(style);
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
  const root = el('div', 'st'); root.hidden = true; hudRoot.append(root);
  return {
    show(on) { root.hidden = !on; },
    shown: () => !root.hidden,
    render(m) {
      const tabs = el('div', 'st-tabs'); for (const t of m.tabs) tabs.append(el('span', t.on ? 'on' : '', t.name));
      const body = el('div', 'st-body'); let selEl = null;
      for (const r of m.rows) {
        if (r.keys) { const row = el('div', 'st-row st-keys' + (r.sel ? ' sel' : '')); const d = el('div'); d.innerHTML = r.keys; row.append(r.name, d); body.append(row); if (r.sel) selEl = row; continue; }
        const row = el('div', 'st-row' + (r.sel ? ' sel' : '') + (r.dim ? ' dim' : '') + (r.fixed ? ' fixed' : '')); row.append(r.name, el('span', '', r.value)); body.append(row); if (r.sel) selEl = row;
      }
      if (m.note) body.append(el('div', 'st-note', m.note));
      if (m.live) { const l = el('div', 'st-live'); l.innerHTML = m.live; body.append(l); }
      const hint = el('div', 'st-hint'); hint.innerHTML = m.hint;
      root.replaceChildren(el('div', 'st-top', m.title || 'Paused'), tabs, body, hint);
      if (selEl) selEl.scrollIntoView({ block: 'nearest' });
    },
    live(html) { const l = root.querySelector('.st-live'); if (l) l.innerHTML = html; },
  };
}
