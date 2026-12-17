// ───────────────────────── Génération procédurale du ciel ─────────────────────────
// Déterministe à partir d'une graine : la Constellation du jour et les niveaux d'Aventure
// sont identiques pour tous.
//
// cfg (optionnel, mode Aventure) :
//   { zone, len, diff }  zone = monde (palette + types d'étoiles), len = nombre d'étoiles
//   avant l'Étoile mère, diff = 0..1 difficulté du niveau dans son monde.

function zoneOf(i) { let z = 0; for (let k = 0; k < ZONES.length; k++) if (i >= ZONES[k].at) z = k; return z; }
function burnTime(z, type) {
  let t = 4.3 - Math.min(z, 4) * 0.42;
  if (type === 'tiny') t *= 0.8;
  if (type === 'gold') t *= 1.15;
  return Math.max(2.2, t);
}

class World {
  constructor(seed, cfg = null) {
    this.seed = seed; this.cfg = cfg;
    this.rng = mulberry32(seed);
    this.stars = []; this.voids = []; this.motes = []; this.links = []; this.rocks = [];
    this.zoneY = [Infinity];
    if (cfg) for (let k = 1; k <= cfg.zone; k++) this.zoneY[k] = 2000; // palette du monde dès le départ
    const home = this.makeStar(COL_W / 2, 0, 28, 82, 'home', cfg ? cfg.zone : 0, 0);
    home.lit = true; home.life = home.maxLife = Infinity;
    this.home = home; this.stars.push(home); this.idx = 0; this.done = false;
    this.ensure(-1600);
  }
  makeStar(x, y, r, g0, type, z, i) {
    const R = this.rng;
    return { x, bx: x, y, r, g: g0, g0, type, zone: z, idx: i, lit: false, dead: false, deadT: 0,
      life: 0, maxLife: 0, amp: 0, w: 0.6 + R() * 0.6, ph: R() * TAU, spin: R() * TAU, pop: 0, warnT: 0 };
  }
  ensure(topY) { while (!this.done && this.stars[this.stars.length - 1].y > topY - 500) this.next(); }

  // Paramètres de génération selon le mode
  params(i) {
    const c = this.cfg;
    if (!c) {
      const z = zoneOf(i);
      return { z, zc: Math.min(z, 4), ease: Math.max(0, 1 - i / 50), voidP: z >= 3 ? 0.5 : z === 2 ? 0.15 : 0,
        rockP: z >= 4 ? 0.35 : z >= 2 ? 0.18 : 0, typeZ: z };
    }
    const z = c.zone, d = c.diff;
    return { z, zc: Math.min(z, 4) * 0.4 + d * 0.8, ease: Math.max(0.3, 1.25 - d * 0.5 - Math.min(z, 2) * 0.12 - Math.max(0, z - 2) * 0.05),
      voidP: z >= 3 ? 0.15 + d * 0.2 : z === 2 ? d * 0.15 : 0,
      rockP: z >= 2 ? 0.1 + d * 0.25 : z === 1 ? d * 0.15 : 0, typeZ: z };
  }

  next() {
    const R = this.rng, prev = this.stars[this.stars.length - 1], i = ++this.idx;
    const P = this.params(i), z = P.z, zc = P.zc;
    const goal = this.cfg && i === this.cfg.len;
    let type = 'normal';
    const roll = R(), tz = P.typeZ;
    if (goal) type = 'goal';
    else if (i > 4 && i % 11 === 0) type = 'gold';
    else if (tz >= 1 && roll < 0.3) type = 'drift';
    else if (tz >= 2 && roll < 0.55) type = 'pulse';
    else if (tz >= 1 && roll < 0.7) type = 'tiny';
    else if (tz >= 4 && roll < 0.85) type = 'drift';
    const tiny = type === 'tiny';
    const r = goal ? 34 : tiny ? 11 : 15 + R() * 9 - zc * 0.5;
    const g0 = goal ? r + 80 : r + (tiny ? 36 + 14 * P.ease : 50 + R() * 8 - zc * 2 + 38 * P.ease);
    const amp = type === 'drift' ? 40 + R() * 40 : 0;
    let y = prev.y - (i <= 3 ? 155 + R() * 20 : 160 + R() * 50 + zc * 14) - (goal ? 40 : 0);
    let x = COL_W / 2, tries = 0;
    for (;;) {
      x = goal ? COL_W / 2 + (R() - 0.5) * 120 : 60 + amp + R() * (COL_W - 120 - 2 * amp);
      const ok = this.stars.slice(-3).every(s => Math.hypot(s.bx - x, s.y - y) > s.g0 + g0 + 22 + amp + s.amp);
      if (ok) break;
      if (++tries > 8) { y -= 30; tries = 0; }
    }
    const s = this.makeStar(x, y, r, g0, type, z, i);
    s.amp = amp;
    const burnMul = this.cfg ? 1.3 - this.cfg.diff * 0.25 : 1;
    s.life = s.maxLife = goal ? Infinity : burnTime(z, type) * burnMul * (1 + 0.12 * (Save.d.up.breath || 0));
    this.stars.push(s);
    if (!this.cfg) for (let k = 1; k <= z; k++) if (this.zoneY[k] === undefined) this.zoneY[k] = y;
    if (goal) this.done = true;

    // Poussière d'étoile : petites traînées entre deux étoiles (risque/récompense).
    if (i > 1 && R() < 0.75) {
      const n = 3 + ((R() * 3) | 0), bend = (R() - 0.5) * 100;
      const dx = x - prev.bx, dy = y - prev.y, L = Math.hypot(dx, dy) || 1, nx = -dy / L, ny = dx / L;
      for (let k = 1; k <= n; k++) {
        const t = 0.2 + 0.6 * (k - 1) / Math.max(1, n - 1);
        const mx = clamp(prev.bx + dx * t + nx * bend * Math.sin(t * Math.PI), 24, COL_W - 24);
        const my = prev.y + dy * t + ny * bend * Math.sin(t * Math.PI);
        this.motes.push({ x: mx, y: my, got: false, ph: R() * TAU });
      }
    }
    if (i <= 2 || goal) return;
    // Trous noirs : ils courbent la trajectoire.
    if (R() < P.voidP) {
      const mx = (prev.bx + x) / 2, my = (prev.y + y) / 2;
      for (let a = 0; a < 5; a++) {
        const side = R() < 0.5 ? -1 : 1, vx = clamp(mx + side * (80 + R() * 70), 40, COL_W - 40), vy = my + (R() - 0.5) * 60;
        if (Math.hypot(vx - prev.bx, vy - prev.y) > prev.g0 + prev.amp + 60 && Math.hypot(vx - x, vy - y) > g0 + amp + 60) {
          this.voids.push({ x: vx, y: vy, core: 15, pull: 120, spin: R() * TAU });
          break;
        }
      }
    }
    // Éclats : rochers qui traversent le ciel horizontalement entre deux étoiles.
    if (R() < P.rockP) {
      const ry = (prev.y + y) / 2 + (R() - 0.5) * 40, rr = 10 + R() * 6;
      const speed = (50 + R() * 50 + zc * 10) * (R() < 0.5 ? -1 : 1);
      const pts = []; for (let k = 0; k < 7; k++) pts.push(0.75 + R() * 0.35);
      this.rocks.push({ x: R() * COL_W, y: ry, r: rr, vx: speed, rot: R() * TAU, vr: (R() - 0.5) * 3, pts });
    }
  }
  prune(bottomY) {
    if (this.motes.length > 200) this.motes = this.motes.filter(m => m.y < bottomY + 200 && !m.got);
    if (this.voids.length > 40) this.voids = this.voids.filter(v => v.y < bottomY + 300);
    if (this.rocks.length > 40) this.rocks = this.rocks.filter(r => r.y < bottomY + 300);
  }
}
