// The minimap: the island drawn once to an offscreen canvas (sea, land, buildings, streets), then a disc of it around
// the player, turned so the view direction points up, with markers for the leads and the cars.
//   const map = createMinimap(canvasEl, isl, buildings); map.draw(x, z, heading, markers)
//   heading: compass radians of the view (0 north, clockwise); markers: [{ x, z, kind: 'lead' | 'car' | 'police' | 'place' | 'home' }]
//   ('place': a story place of the current mission, a gold diamond kept at the disc's edge when it is further off)
//   map.draw(x, z, heading, markers, search): search { x, z, r } (metres) is the police search area, a translucent blue circle
const PX = 2;   // metres per pixel of the base map

export function createMinimap(canvas, isl, buildings) {
  const X0 = -1800, Z0 = -1200, W = 3600 / PX, H = 2400 / PX;
  // land colour on an 8 m grid (135,000 samples, a fraction of a second), scaled up; streets and buildings drawn sharp
  const CS = 8, CW = 3600 / CS, CH = 2400 / CS, land = document.createElement('canvas'); land.width = CW; land.height = CH; const lg = land.getContext('2d'), img = lg.createImageData(CW, CH);
  for (let j = 0; j < CH; j++) for (let i = 0; i < CW; i++) {
    const x = X0 + (i + 0.5) * CS, z = Z0 + (j + 0.5) * CS, n = isl.natural(x, z), k = (j * CW + i) * 4;
    let c;
    if (n <= 0.2) c = [24, 52, 64];
    else { const t = Math.min(1, n / 100); c = [126 - 30 * t, 132 - 22 * t, 104 - 18 * t]; if (isl.core(x, z)) c = [150, 144, 132]; }
    img.data[k] = c[0]; img.data[k + 1] = c[1]; img.data[k + 2] = c[2]; img.data[k + 3] = 255;
  }
  lg.putImageData(img, 0, 0);
  const base = document.createElement('canvas'); base.width = W; base.height = H; const g = base.getContext('2d'); g.imageSmoothingEnabled = true; g.drawImage(land, 0, 0, W, H);
  const P = (x, z) => [(x - X0) / PX, (z - Z0) / PX];
  g.fillStyle = '#d9cbb2';
  for (const b of buildings) {
    const c = Math.cos(b.yaw), s = Math.sin(b.yaw), hw = b.w / 2, hd = b.d / 2;
    g.beginPath(); [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]].forEach(([u, v], q) => { const [px, pz] = P(b.x + u * c + v * s, b.z - u * s + v * c); q ? g.lineTo(px, pz) : g.moveTo(px, pz); }); g.fill();
  }
  g.lineCap = 'round'; g.lineJoin = 'round';
  for (const pass of [0, 1]) for (const r of isl.roads) {
    g.strokeStyle = pass ? (r.lane ? '#efe9dc' : '#ffd27a') : 'rgba(20,24,26,0.55)'; g.lineWidth = (r.lane ? 3 : 4.5) / PX * 2 + (pass ? 0 : 2);
    g.beginPath(); r.pts.forEach((p, q) => { const [px, pz] = P(p.x, p.z); q ? g.lineTo(px, pz) : g.moveTo(px, pz); }); g.stroke();
  }
  const ctx = canvas.getContext('2d'), R = canvas.width / 2, scale = 0.9, CORNER = 8;   // 0.9 base pixels per screen pixel: about 180 m across
  return {
    draw(x, z, heading, markers, search) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.save(); ctx.beginPath(); ctx.roundRect(1, 1, canvas.width - 2, canvas.height - 2, CORNER); ctx.clip();
      ctx.fillStyle = '#18343f'; ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.translate(R, R); ctx.rotate(-heading); ctx.scale(1 / scale, 1 / scale);
      const [px, pz] = P(x, z); ctx.drawImage(base, -px, -pz);
      if (search) { const [sx, sz] = P(search.x, search.z); ctx.fillStyle = 'rgba(95,155,255,0.18)'; ctx.strokeStyle = 'rgba(95,155,255,0.9)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(sx - px, sz - pz, search.r / PX, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); }
      for (const m of markers) {
        const [mx, mz] = P(m.x, m.z); let dx = mx - px, dz = mz - pz;
        if (m.kind === 'place') { const dl = Math.hypot(dx, dz) / scale, lim = R - 13; if (dl > lim) { dx *= lim / dl; dz *= lim / dl; } }
        ctx.save(); ctx.translate(dx, dz); ctx.rotate(heading);
        if (m.kind === 'car') { ctx.fillStyle = '#3cc4b9'; ctx.fillRect(-4, -6, 8, 12); }
        else if (m.kind === 'police') { ctx.fillStyle = '#5f9bff'; ctx.beginPath(); ctx.arc(0, 0, 4.5, 0, Math.PI * 2); ctx.fill(); }
        else if (m.kind === 'lead') { ctx.fillStyle = '#ffc45a'; ctx.beginPath(); ctx.arc(0, 0, 5, 0, Math.PI * 2); ctx.fill(); }
        else if (m.kind === 'home') { ctx.fillStyle = '#f2cd6e'; ctx.strokeStyle = '#0b1216'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(0, -7); ctx.lineTo(6, -1); ctx.lineTo(6, 6); ctx.lineTo(-6, 6); ctx.lineTo(-6, -1); ctx.closePath(); ctx.fill(); ctx.stroke(); }   // a small house: the lead's home, flats and bar
        else if (m.kind === 'place') { ctx.fillStyle = m.mine === false ? 'rgba(242,205,110,0.55)' : '#f2cd6e'; ctx.strokeStyle = '#0b1216'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(0, -8); ctx.lineTo(7, 0); ctx.lineTo(0, 8); ctx.lineTo(-7, 0); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.fillStyle = '#0b1216'; ctx.beginPath(); ctx.arc(0, 0, 2, 0, Math.PI * 2); ctx.fill(); }
        ctx.restore();
      }
      ctx.restore();
      // the player, always at the centre pointing up
      ctx.fillStyle = '#ffc45a'; ctx.strokeStyle = '#0b1216'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(R, R - 10); ctx.lineTo(R + 7, R + 8); ctx.lineTo(R, R + 4); ctx.lineTo(R - 7, R + 8); ctx.closePath(); ctx.fill(); ctx.stroke();
            // north
      const nx = R - Math.sin(-heading) * (R - 12), ny = R - Math.cos(-heading) * (R - 12);
      ctx.fillStyle = '#f1ece1'; ctx.font = '700 12px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('N', nx, ny);
    },
  };
}
