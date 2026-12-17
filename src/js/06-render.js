// ───────────────────────── Rendu Canvas 2D ─────────────────────────

function makeStarTile(size, n, rMin, rMax, seed) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d'), R = mulberry32(seed);
  for (let i = 0; i < n; i++) {
    const x = R() * size, y = R() * size, r = rMin + R() * (rMax - rMin);
    g.globalAlpha = 0.25 + R() * 0.6;
    g.fillStyle = R() < 0.15 ? '#ffe3b0' : R() < 0.3 ? '#b9d6ff' : '#ffffff';
    g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
  }
  return c;
}

class Renderer {
  constructor(cv) {
    this.cv = cv; this.c = cv.getContext('2d', { alpha: false });
    this.tiles = [
      { img: makeStarTile(512, 110, 0.5, 1.2, 11), par: 0.08, a: 0.8 },
      { img: makeStarTile(512, 34, 1.0, 2.0, 23), par: 0.22, a: 0.9 },
    ];
    this.resize();
    addEventListener('resize', () => this.resize());
  }
  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, this.maxDpr || 2);
    const w = Math.max(1, innerWidth), h = Math.max(1, innerHeight);
    this.cv.width = Math.round(w * dpr); this.cv.height = Math.round(h * dpr);
    this.W = this.cv.width; this.H = this.cv.height; this.dpr = dpr;
    const s = Math.min(this.W / COL_W, this.H / MIN_VIEW_H);
    VIEW.scale = s; VIEW.h = this.H / s; VIEW.w = this.W / s; VIEW.ox = (this.W - COL_W * s) / 2;
  }

  draw(g) {
    const c = this.c, W = this.W, H = this.H, s = VIEW.scale, pal = g.palette(), t = g.t;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
    const bg = c.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, pal.top); bg.addColorStop(1, pal.bot);
    c.fillStyle = bg; c.fillRect(0, 0, W, H);

    // Nébuleuses (parallaxe lente)
    c.globalCompositeOperation = 'lighter';
    const py = g.camY * 0.3, band = 420;
    const k0 = Math.floor(py / band) - 1, k1 = Math.ceil((py + VIEW.h) / band) + 1;
    for (let k = k0; k <= k1; k++) {
      for (let j = 0; j < 2; j++) {
        const hx = hash2(k, j * 7 + 1), hr = hash2(k, j * 7 + 2), hc = hash2(k, j * 7 + 3);
        const x = VIEW.ox + (hx * 1.4 - 0.2) * COL_W * s, y = ((k + hc) * band - py) * s, r = (150 + hr * 200) * s;
        c.globalAlpha = 0.16 + hc * 0.1;
        c.drawImage(Glow.get(j ? pal.neb : pal.acc), x - r, y - r, r * 2, r * 2);
      }
    }
    // Champs d'étoiles en tuiles
    c.globalCompositeOperation = 'source-over';
    for (const L of this.tiles) {
      const T = L.img.width, off = ((-g.camY * L.par * s) % T + T) % T;
      c.globalAlpha = L.a * (0.75 + 0.25 * Math.sin(t * 0.7 + L.par * 40));
      for (let y = off - T; y < H; y += T) for (let x = 0; x < W; x += T) c.drawImage(L.img, x, y);
    }
    c.globalAlpha = 1;
    this.drawAtmosphere(c, g, pal);

    // Bords de colonne (écrans larges) + alerte de sortie
    const p = g.p, ox = VIEW.ox, cw = COL_W * s;
    if (ox > 2) {
      c.fillStyle = 'rgba(5,3,18,0.35)';
      c.fillRect(0, 0, ox, H); c.fillRect(ox + cw, 0, W - ox - cw, H);
      c.fillStyle = rgba(pal.acc, 0.12);
      c.fillRect(ox - 1, 0, 2, H); c.fillRect(ox + cw - 1, 0, 2, H);
    }
    if (p.mode === 'fly') {
      const dl = clamp(1 - p.x / 70, 0, 1), dr = clamp(1 - (COL_W - p.x) / 70, 0, 1);
      for (const [d, x0] of [[dl, ox], [dr, ox + cw]]) {
        if (d <= 0) continue;
        const gr = c.createLinearGradient(x0, 0, x0 + (x0 === ox ? 60 : -60) * s, 0);
        gr.addColorStop(0, `rgba(255,70,110,${0.45 * d})`); gr.addColorStop(1, 'rgba(255,70,110,0)');
        c.fillStyle = gr; c.fillRect(x0 === ox ? x0 : x0 - 60 * s, 0, 60 * s, H);
      }
    }

    // ── Monde
    const sh = Save.d.calm ? 0 : g.shake * 10 * s;
    c.setTransform(s, 0, 0, s, ox + (Math.random() - 0.5) * sh, -g.camY * s + (Math.random() - 0.5) * sh);
    const top = g.camY - 120, bot = g.camY + VIEW.h + 120;
    const vis = o => o.y > top && o.y < bot;

    // Constellation
    c.globalCompositeOperation = 'lighter';
    c.lineCap = 'round';
    for (const [a, b] of g.world.links) {
      if (!(vis(a) || vis(b))) continue;
      c.strokeStyle = rgba(pal.acc, 0.28); c.lineWidth = 2.2;
      c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); c.stroke();
    }
    c.globalCompositeOperation = 'source-over';

    for (const v of g.world.voids) if (vis(v)) this.drawVoid(c, v, t);
    for (const r of g.world.rocks) if (vis(r)) this.drawRock(c, r, pal);
    for (const m of g.world.motes) if (!m.got && vis(m)) this.drawMote(c, m, t);
    for (const st of g.world.stars) if (st.y > top - 80 && st.y < bot + 80) this.drawStar(c, st, g, pal);

    if (g.state !== 'over' && p.mode === 'orbit' && (g.state === 'play' || g.state === 'title')) this.drawAim(c, g);
    if (g.ghost) this.drawGhost(c, g);
    if (p.mode !== 'dead') this.drawLuce(c, g);
    g.fx.draw(c);
    c.setTransform(1, 0, 0, 1, 0, 0);

    // Vignette
    const vg = c.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.max(W, H) * 0.75);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(4,2,14,0.55)');
    c.fillStyle = vg; c.fillRect(0, 0, W, H);
    if (g.flash > 0) { c.fillStyle = `rgba(255,240,210,${g.flash * (Save.d.calm ? 0.12 : 0.5)})`; c.fillRect(0, 0, W, H); }
  }

  drawStar(c, s, g, pal) {
    const t = g.t;
    if (s.dead) {
      const k = Math.max(0, 1 - s.deadT * 1.8);
      c.fillStyle = '#1d1530'; c.beginPath(); c.arc(s.x, s.y, s.r * (0.35 + 0.65 * k), 0, TAU); c.fill();
      c.strokeStyle = 'rgba(255,120,80,0.35)'; c.lineWidth = 1.5; c.stroke();
      return;
    }
    const goal = s.type === 'goal', gold = s.type === 'gold' || goal, acc = gold ? '#ffd45c' : pal.acc;
    if (goal && !s.lit) {
      c.globalCompositeOperation = 'lighter';
      c.globalAlpha = 0.5 + 0.2 * Math.sin(t * 2);
      const gr = s.r * 6; c.drawImage(Glow.get('#ffe7a0'), s.x - gr, s.y - gr, gr * 2, gr * 2);
      c.globalAlpha = 0.5; c.strokeStyle = '#ffe7a0'; c.lineWidth = 2; c.beginPath();
      for (let i = 0; i < 8; i++) { const a = t * 0.3 + i * Math.PI / 4, L = s.r * (2.4 + 0.4 * Math.sin(t * 2 + i)); c.moveTo(s.x + Math.cos(a) * s.r * 1.2, s.y + Math.sin(a) * s.r * 1.2); c.lineTo(s.x + Math.cos(a) * L, s.y + Math.sin(a) * L); }
      c.stroke(); c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
      c.fillStyle = 'rgba(255,240,200,0.9)'; c.font = '700 15px Fredoka, sans-serif'; c.textAlign = 'center';
      c.fillText(g.mode === 'adv' && g.lvl ? goalName(g.lvl.w, g.lvl.l) : 'Gardienne', s.x, s.y + s.g + 20);
    }
    if (!s.lit) {
      // Zone de capture
      const pulse = s.type === 'pulse';
      c.fillStyle = rgba(acc, pulse ? 0.07 : 0.045);
      c.beginPath(); c.arc(s.x, s.y, s.g, 0, TAU); c.fill();
      c.setLineDash([5, 9]); c.lineDashOffset = -t * 14;
      c.strokeStyle = rgba(acc, pulse ? 0.6 : 0.4); c.lineWidth = 2;
      c.beginPath(); c.arc(s.x, s.y, s.g, 0, TAU); c.stroke(); c.setLineDash([]);
      // Cible du Parfait : viser à l'intérieur de ce petit cercle
      c.strokeStyle = rgba(acc, 0.22); c.lineWidth = 1.2;
      c.beginPath(); c.arc(s.x, s.y, s.r + perfectPad(), 0, TAU); c.stroke();
      // Corps éteint
      c.globalCompositeOperation = 'lighter';
      c.globalAlpha = gold ? 0.55 + 0.25 * Math.sin(t * 4 + s.ph) : 0.22;
      const gr = s.r * (gold ? 4 : 3);
      c.drawImage(Glow.get(gold ? '#ffcc4d' : '#8a8fd8'), s.x - gr, s.y - gr, gr * 2, gr * 2);
      c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
      const b = c.createRadialGradient(s.x - s.r * 0.35, s.y - s.r * 0.4, s.r * 0.1, s.x, s.y, s.r);
      b.addColorStop(0, gold ? '#fff1b8' : '#8186c4'); b.addColorStop(1, gold ? '#b37a14' : '#2c2d5c');
      c.fillStyle = b; c.beginPath(); c.arc(s.x, s.y, s.r, 0, TAU); c.fill();
      // Fissures lumineuses : l'étoile n'attend que vous
      c.strokeStyle = rgba(acc, 0.35); c.lineWidth = 1.2; c.beginPath();
      for (let i = 0; i < 3; i++) {
        const a = s.spin + i * 2.1;
        c.moveTo(s.x + Math.cos(a) * s.r * 0.2, s.y + Math.sin(a) * s.r * 0.2);
        c.lineTo(s.x + Math.cos(a + 0.4) * s.r * 0.85, s.y + Math.sin(a + 0.4) * s.r * 0.85);
      }
      c.stroke();
      if (s.type === 'tiny') {
        c.fillStyle = rgba(acc, 0.8); c.font = '700 11px Fredoka, sans-serif'; c.textAlign = 'center';
        c.fillText('×2', s.x, s.y - s.g - 8);
      }
      return;
    }
    // Étoile allumée
    const cur = g.p.star === s && g.p.mode === 'orbit';
    const lifeK = s.life === Infinity ? 1 : clamp(s.life / s.maxLife, 0, 1);
    const flick = cur && lifeK < 0.3 ? 0.55 + 0.45 * Math.abs(Math.sin(t * 22)) : 1;
    c.globalCompositeOperation = 'lighter';
    c.globalAlpha = (0.55 + s.pop * 0.6) * flick * (0.55 + 0.45 * lifeK);
    const gr = s.r * (4.2 + s.pop * 2);
    c.drawImage(Glow.get(acc), s.x - gr, s.y - gr, gr * 2, gr * 2);
    c.globalAlpha = 0.45 * flick; c.strokeStyle = acc; c.lineWidth = 1.5;
    c.beginPath();
    for (let i = 0; i < 4; i++) {
      const a = s.spin + t * 0.4 + i * Math.PI / 2, L = s.r * (2.1 + 0.3 * Math.sin(t * 3 + i));
      c.moveTo(s.x + Math.cos(a) * s.r * 1.1, s.y + Math.sin(a) * s.r * 1.1);
      c.lineTo(s.x + Math.cos(a) * L, s.y + Math.sin(a) * L);
    }
    c.stroke();
    c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
    const b = c.createRadialGradient(s.x, s.y, 0, s.x, s.y, s.r * (1 + s.pop * 0.25));
    b.addColorStop(0, '#ffffff'); b.addColorStop(0.45, mix('#ffffff', acc, 0.4)); b.addColorStop(1, acc);
    c.fillStyle = b; c.beginPath(); c.arc(s.x, s.y, s.r * (1 + s.pop * 0.25), 0, TAU); c.fill();
    // Jauge de combustion
    if (cur && s.life !== Infinity) {
      const col = lifeK < 0.3 ? '#ff5a6e' : lifeK < 0.6 ? '#ffb35a' : '#ffffff';
      c.strokeStyle = 'rgba(0,0,0,0.25)'; c.lineWidth = 4;
      c.beginPath(); c.arc(s.x, s.y, s.r + 7, 0, TAU); c.stroke();
      c.strokeStyle = col; c.lineWidth = 3.2;
      c.beginPath(); c.arc(s.x, s.y, s.r + 7, -Math.PI / 2, -Math.PI / 2 + TAU * lifeK); c.stroke();
    }
  }

  drawVoid(c, v, t) {
    const gr = c.createRadialGradient(v.x, v.y, v.core, v.x, v.y, v.pull);
    gr.addColorStop(0, 'rgba(0,0,0,0.6)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = gr; c.beginPath(); c.arc(v.x, v.y, v.pull, 0, TAU); c.fill();
    c.strokeStyle = 'rgba(180,140,255,0.18)'; c.lineWidth = 1;
    for (let i = 0; i < 3; i++) {
      const k = (t * 0.45 + i / 3) % 1;
      c.globalAlpha = k; c.beginPath(); c.arc(v.x, v.y, v.core + (v.pull - v.core) * (1 - k), 0, TAU); c.stroke();
    }
    c.globalAlpha = 1;
    c.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 3; i++) {
      c.strokeStyle = i === 1 ? 'rgba(255,150,220,0.55)' : 'rgba(150,110,255,0.6)'; c.lineWidth = 2.5 - i * 0.5;
      const a = v.spin + t * (2.2 + i * 0.7);
      c.beginPath(); c.arc(v.x, v.y, v.core + 4 + i * 4, a, a + 2.2 + i * 0.4); c.stroke();
    }
    c.globalCompositeOperation = 'source-over';
    c.fillStyle = '#000'; c.beginPath(); c.arc(v.x, v.y, v.core, 0, TAU); c.fill();
  }

  drawRock(c, r, pal) {
    c.save(); c.translate(r.x, r.y); c.rotate(r.rot);
    c.globalCompositeOperation = 'lighter'; c.globalAlpha = 0.35;
    c.drawImage(Glow.get('#ff7a6a'), -r.r * 2.2, -r.r * 2.2, r.r * 4.4, r.r * 4.4);
    c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
    c.beginPath();
    r.pts.forEach((k, i) => { const a = i / r.pts.length * TAU; c[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r.r * k, Math.sin(a) * r.r * k); });
    c.closePath();
    const b = c.createLinearGradient(-r.r, -r.r, r.r, r.r); b.addColorStop(0, '#6b5a7a'); b.addColorStop(1, '#221a30');
    c.fillStyle = b; c.fill();
    c.strokeStyle = 'rgba(255,150,120,0.75)'; c.lineWidth = 1.6; c.stroke();
    c.restore();
  }

  // Atmosphère propre à chaque zone, dessinée en espace écran (sans état).
  drawAtmosphere(c, g, pal) {
    const W = this.W, H = this.H, t = g.t, s = VIEW.scale, w = pal.w || [1];
    c.globalCompositeOperation = 'lighter';
    // Étoiles filantes (toutes zones, rares)
    const cyc = 6, k = Math.floor(t / cyc), ph = (t % cyc) / cyc;
    if (ph < 0.18) {
      const x0 = hash2(k, 5) * W, y0 = hash2(k, 6) * H * 0.5, len = 220 * s, a = 0.5 + hash2(k, 7) * 0.4, q = ph / 0.18;
      const x = x0 + Math.cos(a) * len * 2 * q, y = y0 + Math.sin(a) * len * 2 * q;
      const gr = c.createLinearGradient(x, y, x - Math.cos(a) * len, y - Math.sin(a) * len);
      gr.addColorStop(0, `rgba(255,255,255,${0.8 * (1 - q)})`); gr.addColorStop(1, 'rgba(255,255,255,0)');
      c.strokeStyle = gr; c.lineWidth = 2 * s; c.beginPath(); c.moveTo(x, y); c.lineTo(x - Math.cos(a) * len, y - Math.sin(a) * len); c.stroke();
    }
    // Nébuleuse : scintillements flottants
    if (w[1] > 0.02) {
      for (let i = 0; i < 26; i++) {
        const x = hash2(i, 11) * W + Math.sin(t * 0.3 + i) * 30 * s, y = ((hash2(i, 12) * H - t * 12 * s * (0.5 + hash2(i, 13))) % H + H) % H;
        c.globalAlpha = w[1] * (0.35 + 0.35 * Math.sin(t * 2 + i)); const r = (8 + hash2(i, 14) * 10) * s;
        c.drawImage(Glow.get('#d9a6ff'), x - r, y - r, r * 2, r * 2);
      }
    }
    // Aurore : voiles ondulants
    if (w[2] > 0.02) {
      for (let j = 0; j < 3; j++) {
        c.globalAlpha = w[2] * 0.16; c.fillStyle = j === 1 ? '#7dffcf' : '#4dd2ff';
        c.beginPath();
        const base = H * (0.18 + j * 0.13);
        for (let x = 0; x <= W; x += 24 * s) c.lineTo(x, base + Math.sin(x / (160 * s) + t * 0.5 + j * 2) * 40 * s);
        for (let x = W; x >= 0; x -= 24 * s) c.lineTo(x, base + 120 * s + Math.sin(x / (120 * s) + t * 0.4 + j) * 50 * s);
        c.closePath(); c.fill();
      }
    }
    // Abysse : cendres qui dérivent
    if (w[3] > 0.02) {
      c.fillStyle = '#b9b2ff';
      for (let i = 0; i < 40; i++) {
        const x = (hash2(i, 21) * W + t * 8 * s * hash2(i, 22)) % W, y = ((hash2(i, 23) * H + t * 18 * s * (0.4 + hash2(i, 24))) % H);
        c.globalAlpha = w[3] * 0.5; c.fillRect(x, y, 2 * s, 2 * s);
      }
    }
    // Cœur stellaire : braises qui montent
    if (w[4] > 0.02) {
      for (let i = 0; i < 34; i++) {
        const x = hash2(i, 31) * W + Math.sin(t + i) * 20 * s, y = ((hash2(i, 32) * H - t * 40 * s * (0.5 + hash2(i, 33))) % H + H) % H;
        c.globalAlpha = w[4] * 0.7; const r = (4 + hash2(i, 34) * 6) * s;
        c.drawImage(Glow.get('#ffb347'), x - r, y - r, r * 2, r * 2);
      }
    }
    c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
  }

  drawMote(c, m, t) {
    const s = 3.2 + Math.sin(t * 5 + m.ph) * 0.8;
    c.globalCompositeOperation = 'lighter'; c.globalAlpha = 0.7;
    c.drawImage(Glow.get('#ffe9a8'), m.x - 12, m.y - 12, 24, 24);
    c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
    c.fillStyle = '#fff6d6';
    c.beginPath(); c.moveTo(m.x, m.y - s * 1.6); c.lineTo(m.x + s, m.y); c.lineTo(m.x, m.y + s * 1.6); c.lineTo(m.x - s, m.y); c.closePath(); c.fill();
  }

  drawAim(c, g) {
    const p = g.p, tx = -Math.sin(p.ang) * p.dir, ty = Math.cos(p.ang) * p.dir;
    const len = g.state === 'play' && Save.d.tut < 1 ? 300 : 120;
    c.fillStyle = '#ffffff';
    for (let d = 16; d < len; d += 13) {
      c.globalAlpha = 0.55 * (1 - d / len);
      c.beginPath(); c.arc(p.x + tx * d, p.y + ty * d, 1.8, 0, TAU); c.fill();
    }
    c.globalAlpha = 1;
  }

  // Fantôme du duel : l'adversaire rejoue sa partie, translucide
  drawGhost(c, g) {
    const gh = g.ghost, k = g.recT / 0.1, i = Math.floor(k);
    if (i >= gh.length - 1) {
      const a = gh[gh.length - 1], e = (k - gh.length + 1) * 0.1;
      if (e > 1.2) return;
      c.globalCompositeOperation = 'lighter'; c.globalAlpha = Math.max(0, 0.5 - e * 0.4);
      const r = 20 + e * 60; c.drawImage(Glow.get('#9fd8ff'), a[0] - r, a[1] - r, r * 2, r * 2);
      c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
      return;
    }
    const a = gh[i], b = gh[i + 1], f = k - i, x = a[0] + (b[0] - a[0]) * f, y = a[1] + (b[1] - a[1]) * f;
    c.globalCompositeOperation = 'lighter'; c.globalAlpha = 0.45;
    c.drawImage(Glow.get('#9fd8ff'), x - 26, y - 26, 52, 52);
    c.globalCompositeOperation = 'source-over'; c.globalAlpha = 0.55;
    c.fillStyle = '#d8f0ff'; c.beginPath(); c.arc(x, y, 7.5, 0, TAU); c.fill();
    c.globalAlpha = 0.7; c.fillStyle = '#cfe9ff'; c.font = '600 11px Fredoka, sans-serif'; c.textAlign = 'center';
    c.fillText(g.lvl && g.lvl.oppName ? g.lvl.oppName : '', x, y - 16);
    c.globalAlpha = 1;
  }

  // Traînées des skins de la Fête des Lueurs (dessin léger, sans particules en plus)
  skinTrail(c, sk, tr, t) {
    c.globalCompositeOperation = 'source-over';
    for (let i = 3; i < tr.length; i += 3) {
      const k = i / tr.length, q = tr[i], o = tr[i - 3], ph = i * 1.7 + t * 3;
      // Décalage de part et d'autre de la traînée : les ornements s'en détachent
      const dx = q.x - o.x, dy = q.y - o.y, L = Math.hypot(dx, dy) || 1, nx = -dy / L, ny = dx / L;
      const off = Math.sin(ph) * (4 + (1 - k) * 9), x = q.x + nx * off, y = q.y + ny * off;
      c.globalAlpha = 0.25 + k * 0.75;
      if (sk.fx === 'snow') {
        const r = 2.5 + k * 3, a = ph * 0.4; c.strokeStyle = '#f2fbff'; c.lineWidth = 1.3;
        c.beginPath();
        for (let j = 0; j < 3; j++) { const an = a + j * Math.PI / 3; c.moveTo(x - Math.cos(an) * r, y - Math.sin(an) * r); c.lineTo(x + Math.cos(an) * r, y + Math.sin(an) * r); }
        c.stroke();
      } else if (sk.fx === 'confetti') {
        c.fillStyle = sk.pal[(i / 3) % sk.pal.length]; c.save(); c.translate(x, y); c.rotate(ph); c.fillRect(-3, -1.6, 6, 3.2); c.restore();
      } else if (sk.fx === 'ember') {
        c.fillStyle = (i / 3) % 2 ? '#ffc46b' : '#ff5a3d'; c.beginPath(); c.arc(x, y - (1 - k) * 14, 1.6 + k * 1.8, 0, TAU); c.fill();
      } else if (sk.fx === 'spark') {
        const r = 1.6 + k * 2.6; c.fillStyle = ['#fffbe0', '#ffd84d', '#ff8a5e'][(i / 3) % 3];
        c.beginPath(); c.moveTo(x, y - r * 2); c.lineTo(x + r * 0.55, y); c.lineTo(x, y + r * 2); c.lineTo(x - r * 0.55, y); c.closePath();
        c.moveTo(x - r * 2, y); c.lineTo(x, y + r * 0.55); c.lineTo(x + r * 2, y); c.lineTo(x, y - r * 0.55); c.fill();
      }
    }
    c.globalCompositeOperation = 'lighter';
  }

  drawLuce(c, g) {
    const p = g.p, sk = skinOf(Save.d.skin), t = g.t;
    const col = i => sk.rainbow ? `hsl(${(t * 120 + i * 14) % 360},100%,72%)` : sk.pal ? sk.pal[Math.floor(i / 3 + t * 5) % sk.pal.length] : sk.c2;
    // Traînée
    c.globalCompositeOperation = 'lighter'; c.lineCap = 'round';
    const tr = p.trail;
    for (let i = 1; i < tr.length; i++) {
      const k = i / tr.length;
      c.globalAlpha = k * 0.8; c.strokeStyle = col(i); c.lineWidth = 1 + k * 8;
      c.beginPath(); c.moveTo(tr[i - 1].x, tr[i - 1].y); c.lineTo(tr[i].x, tr[i].y); c.stroke();
    }
    if (sk.fx) this.skinTrail(c, sk, tr, t);
    c.globalAlpha = 0.9;
    const gr = 34;
    c.drawImage(Glow.get(sk.rainbow ? '#ffb0ff' : sk.c), p.x - gr, p.y - gr, gr * 2, gr * 2);
    c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
    // Corps
    const r = 8.5;
    const b = c.createRadialGradient(p.x - 2, p.y - 3, 1, p.x, p.y, r);
    b.addColorStop(0, '#ffffff'); b.addColorStop(0.6, sk.c); b.addColorStop(1, sk.rainbow ? col(0) : sk.c2);
    c.fillStyle = b; c.beginPath(); c.arc(p.x, p.y, r, 0, TAU); c.fill();
    if (sk.id === 'eclipse') { c.fillStyle = '#140c2a'; c.beginPath(); c.arc(p.x, p.y, r * 0.62, 0, TAU); c.fill(); }
    // Yeux : Luce regarde où elle va
    const sp = Math.hypot(p.vx, p.vy) || 1, lx = p.vx / sp, ly = p.vy / sp;
    const blink = (t % 3.7) < 0.12 ? 0.2 : 1;
    const ex = p.x + lx * 2.6, ey = p.y + ly * 2.6;
    c.fillStyle = sk.id === 'eclipse' ? '#ffffff' : '#1a1030';
    for (const sd of [-1, 1]) {
      c.beginPath(); c.ellipse(ex - ly * 3.2 * sd, ey + lx * 3.2 * sd, 1.5, 2.1 * blink, Math.atan2(ly, lx), 0, TAU); c.fill();
    }
  }
}
