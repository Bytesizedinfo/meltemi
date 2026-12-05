// The phone on the HUD, in the look mockup's style (the chip glass, Barlow, the sun and sea accents of css/app.css):
// a panel on the right with the lead's messages and contacts, a thread's bubbles (the lead's on the right, with "Seen"
// under the last one the other has read; voice notes and dictated messages marked), the replies as keys 1-4, and a
// notification chip under the heat panel. DOM only; systems/phone.js owns the threads.
//   const ui = createPhoneUI(document.getElementById('hud'))
//   ui.render(model) (when open)   model { lead, clock, tab: 'messages' | 'contacts' | 'jobs' | 'wallet', tabs (the tabs
//     shown), head (a line over the list: the wallet's balance), list: [{ name, sub, unread, sel }],
//     thread: { name, note, msgs: [{ mine, text, time, seen, voice, sys }], replies: [text] | null, typing } | null, hint }
//     (sys: a read mark, "Seen 14:02", instead of a bubble)
//   ui.show(on), ui.notify(text | '')
const CSS = `
.ph { position: absolute; right: 16px; top: 50%; transform: translateY(-50%); width: min(300px, 40vw); height: min(520px, 72vh); display: flex; flex-direction: column;
  background: rgba(11, 18, 22, .86); border: 1px solid rgba(241, 236, 225, .22); border-radius: 14px; backdrop-filter: blur(4px); font: 14px/1.35 var(--body); color: var(--paper); text-shadow: none; overflow: hidden; }
.ph-top { display: flex; justify-content: space-between; align-items: baseline; padding: 10px 14px 6px; font: 600 15px var(--display); letter-spacing: .08em; text-transform: uppercase; }
.ph-top small { color: var(--mute); font-size: 13px; letter-spacing: .1em; }
.ph-tabs { display: flex; gap: 11px; padding: 0 14px 6px; border-bottom: 1px solid rgba(241, 236, 225, .14); font: 600 12px var(--display); letter-spacing: .12em; text-transform: uppercase; color: var(--mute); }
.ph-tabs .on { color: var(--sun); }
.ph-body { flex: 1; overflow: hidden; display: flex; flex-direction: column; padding: 8px 10px; gap: 6px; }
.ph-row { padding: 6px 8px; border-radius: 6px; border: 1px solid transparent; }
.ph-row b { display: block; font: 600 14px var(--display); letter-spacing: .05em; }
.ph-row span { display: block; color: var(--mute); font-size: 12px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.ph-row.sel { border-color: var(--sun); background: rgba(255, 196, 90, .08); }
.ph-row.unread b::after { content: ''; display: inline-block; width: 7px; height: 7px; margin-left: 6px; border-radius: 50%; background: var(--sea); vertical-align: middle; }
.ph-name { font: 600 14px var(--display); letter-spacing: .06em; text-transform: uppercase; color: var(--sun); padding: 0 4px; }
.ph-note { color: var(--mute); font-size: 11px; padding: 0 4px; }
.ph-msgs { flex: 1; display: flex; flex-direction: column; justify-content: flex-end; gap: 5px; overflow: hidden; }
.ph-b { max-width: 82%; padding: 6px 9px; border-radius: 10px; background: rgba(241, 236, 225, .1); align-self: flex-start; }
.ph-b.me { align-self: flex-end; background: rgba(60, 196, 185, .22); }
.ph-b i { display: block; font-style: normal; font-size: 10px; color: var(--mute); margin-top: 2px; text-align: right; }
.ph-b em { display: block; font-style: normal; font: 600 10px var(--display); letter-spacing: .12em; text-transform: uppercase; color: var(--sea); }
.ph-sys { align-self: flex-end; font: 600 10px var(--display); letter-spacing: .12em; text-transform: uppercase; color: var(--mute); padding: 0 4px; }
.ph-reps { display: flex; flex-direction: column; gap: 4px; border-top: 1px solid rgba(241, 236, 225, .14); padding-top: 6px; }
.ph-rep { font-size: 13px; padding: 4px 8px; border: 1px solid rgba(241, 236, 225, .22); border-radius: 3px; }
.ph-hint { padding: 6px 12px 9px; font-size: 11px; color: var(--mute); border-top: 1px solid rgba(241, 236, 225, .14); }
.ph-hint b { color: var(--paper); }
.ph-chip { font: 500 13px var(--body); }
.ph-chip .key { margin-right: 6px; }
`;
export function createPhoneUI(hudRoot) {
  const style = document.createElement('style'); style.textContent = CSS; document.head.append(style);
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
  const root = el('div', 'ph'); root.hidden = true; hudRoot.append(root);
  const chip = el('div', 'ph-chip chip'); chip.hidden = true;
  const tr = hudRoot.querySelector('.ui-tr'); (tr || hudRoot).append(chip);
  let lastNote = null;
  return {
    show(on) { root.hidden = !on; },
    notify(text) { if (text === lastNote) return; lastNote = text; chip.hidden = !text; chip.replaceChildren(); if (text) { chip.append(el('span', 'key', 'P'), text); } },
    render(m) {
      const top = el('div', 'ph-top'); top.append(el('span', '', m.lead + "'s phone"), el('small', '', m.clock));
      const tabs = el('div', 'ph-tabs'); for (const t of m.tabs || ['messages', 'contacts']) tabs.append(el('span', m.tab === t ? 'on' : '', t[0].toUpperCase() + t.slice(1)));
      const body = el('div', 'ph-body');
      if (m.thread) {
        const t = m.thread; body.append(el('div', 'ph-name', t.name)); if (t.note) body.append(el('div', 'ph-note', t.note));
        const msgs = el('div', 'ph-msgs');
        for (const x of t.msgs.slice(-9)) {
          if (x.sys) { msgs.append(el('div', 'ph-sys', x.text)); continue; }   // a read mark the sender sees ("Leave it on read")
          const b = el('div', 'ph-b' + (x.mine ? ' me' : '')); if (x.voice) b.append(el('em', '', x.voice)); b.append(document.createTextNode(x.text));
          b.append(el('i', '', x.time + (x.mine && x.seen ? ' · Seen' : ''))); msgs.append(b);
        }
        if (t.typing) msgs.append(el('div', 'ph-b', '…'));
        body.append(msgs);
        if (t.replies) { const r = el('div', 'ph-reps'); t.replies.forEach((txt, i) => { const row = el('div', 'ph-rep'); row.append(el('span', 'key', String(i + 1)), txt); r.append(row); }); body.append(r); }
      } else {
        if (m.head) body.append(el('div', 'ph-name', m.head));
        if (!m.list.length) body.append(el('div', 'ph-note', { messages: 'No messages.', contacts: 'No contacts yet.', jobs: 'No work going.', wallet: 'Nothing spent or earned yet.' }[m.tab]));
        for (const r of m.list) { const row = el('div', 'ph-row' + (r.sel ? ' sel' : '') + (r.unread ? ' unread' : '')); row.append(el('b', '', r.name), el('span', '', r.sub)); body.append(row); }
      }
      const hint = el('div', 'ph-hint'); hint.innerHTML = m.hint;
      root.replaceChildren(top, tabs, body, hint);
    },
  };
}
