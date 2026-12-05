// The shop counter on the HUD, in the phone's style (js/ui/phone.js: the chip glass, Barlow, the sun and sea accents of
// css/app.css): a panel on the right with the shop's name, its type and hours, the lead's money, the goods with their
// prices (the chosen one marked), a line when a purchase is refused and the keys; the chip under the objective by an
// opening; a short fade to black while the minutes at the counter pass. DOM only; systems/shops.js owns the state.
//   const ui = createShopUI(document.getElementById('hud'))
//   ui.render(model)   model { name, label, status, money, rows: [{ name, price, sel }], line, bad (the line is a
//     refusal), hint }
//   ui.show(on), ui.chip(html | ''), ui.fade(on) (0.5 s each way), ui.shown()
const CSS = `
.sh { position: absolute; right: 16px; top: 50%; transform: translateY(-50%); width: min(300px, 40vw); display: flex; flex-direction: column;
  background: rgba(11, 18, 22, .86); border: 1px solid rgba(241, 236, 225, .22); border-radius: 14px; backdrop-filter: blur(4px); font: 14px/1.35 var(--body); color: var(--paper); text-shadow: none; overflow: hidden; }
.sh-top { padding: 10px 14px 2px; font: 600 15px var(--display); letter-spacing: .08em; text-transform: uppercase; color: var(--sun); }
.sh-sub { display: flex; justify-content: space-between; padding: 0 14px 7px; border-bottom: 1px solid rgba(241, 236, 225, .14); font: 600 12px var(--display); letter-spacing: .1em; text-transform: uppercase; color: var(--mute); }
.sh-body { display: flex; flex-direction: column; padding: 8px 10px; gap: 4px; }
.sh-row { display: flex; justify-content: space-between; align-items: baseline; padding: 6px 8px; border-radius: 6px; border: 1px solid transparent; font: 600 14px var(--display); letter-spacing: .05em; }
.sh-row span { font: 500 13px var(--body); color: var(--paper); }
.sh-row.sel { border-color: var(--sun); background: rgba(255, 196, 90, .08); }
.sh-money { padding: 2px 8px 4px; font-size: 12px; color: var(--mute); }
.sh-money b { color: var(--paper); font-weight: 600; }
.sh-line { margin: 2px 8px 2px; font-size: 13px; color: var(--sea); }
.sh-line.bad { color: #ff9b85; }
.sh-hint { padding: 6px 12px 9px; font-size: 11px; color: var(--mute); border-top: 1px solid rgba(241, 236, 225, .14); }
.sh-hint b { color: var(--paper); }
.sh-fade { position: fixed; inset: 0; background: #05080a; opacity: 0; transition: opacity .5s; pointer-events: none; z-index: 30; }
.sh-fade.on { opacity: 1; }
`;
export function createShopUI(hudRoot) {
  const style = document.createElement('style'); style.textContent = CSS; document.head.append(style);
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
  const root = el('div', 'sh'); root.hidden = true; hudRoot.append(root);
  const veil = el('div', 'sh-fade'); document.body.append(veil);
  const tl = hudRoot.querySelector('.ui-tl'), chip = el('div', 'ui-obj chip'); chip.hidden = true; (tl || hudRoot).append(chip);
  let chipText = '';
  return {
    show(on) { root.hidden = !on; },
    shown: () => !root.hidden,
    chip(html) { if (html === chipText) return; chipText = html; chip.hidden = !html; chip.innerHTML = html; },
    fade(on) { veil.classList.toggle('on', !!on); },
    render(m) {
      const sub = el('div', 'sh-sub'); sub.append(el('span', '', m.label), el('span', '', m.status));
      const body = el('div', 'sh-body');
      const money = el('div', 'sh-money'); money.append('On you: ', el('b', '', m.money)); body.append(money);
      for (const r of m.rows) { const row = el('div', 'sh-row' + (r.sel ? ' sel' : '')); row.append(r.name, el('span', '', r.price)); body.append(row); }
      if (m.line) body.append(el('div', 'sh-line' + (m.bad ? ' bad' : ''), m.line));
      const hint = el('div', 'sh-hint'); hint.innerHTML = m.hint;
      root.replaceChildren(el('div', 'sh-top', m.name), sub, body, hint);
    },
  };
}
