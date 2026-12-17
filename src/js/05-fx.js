// ───────────────────────── Effets : particules, ondes, textes flottants ─────────────────────────

const Glow = {
  cache: new Map(),
  get(color) {
    let c = this.cache.get(color);
    if (!c) {
      c = document.createElement('canvas'); c.width = c.height = 128;
      const g = c.getContext('2d'), gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
      gr.addColorStop(0, rgba(color, 1)); gr.addColorStop(0.22, rgba(color, 0.5));
      gr.addColorStop(0.55, rgba(color, 0.12)); gr.addColorStop(1, rgba(color, 0));
      g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
      this.cache.set(color, c);
    }
    return c;
  },
};

class FX {
  constructor() { this.parts = []; this.rings = []; this.pops = []; }
  burst(x, y, color, n, spd, life, size = 3, dir = null, spread = TAU) {
    for (let i = 0; i < n; i++) {
      const a = dir === null ? Math.random() * TAU : dir + (Math.random() - 0.5) * spread;
      const v = spd * (0.35 + Math.random() * 0.65);
      this.parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: life * (0.6 + Math.random() * 0.4), max: life, size: size * (0.6 + Math.random() * 0.8), color });
    }
    if (this.parts.length > 500) this.parts.splice(0, this.parts.length - 500);
  }
  implode(x, y, color, n, r) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU, d = r * (0.8 + Math.random() * 0.6);
      this.parts.push({ x: x + Math.cos(a) * d, y: y + Math.sin(a) * d, vx: -Math.cos(a) * d * 2.2, vy: -Math.sin(a) * d * 2.2, life: 0.45, max: 0.45, size: 2.5, color });
    }
  }
  ring(x, y, color, r0, r1, life, w = 3) { this.rings.push({ x, y, color, r0, r1, life, max: life, w }); }
  pop(x, y, text, color, size = 22) { this.pops.push({ x, y, text, color, size, life: 1.1, max: 1.1 }); }
  update(dt) {
    for (const p of this.parts) { p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; const k = Math.exp(-2.6 * dt); p.vx *= k; p.vy *= k; }
    this.parts = this.parts.filter(p => p.life > 0);
    for (const r of this.rings) r.life -= dt;
    this.rings = this.rings.filter(r => r.life > 0);
    for (const p of this.pops) { p.life -= dt; p.y -= 38 * dt; }
    this.pops = this.pops.filter(p => p.life > 0);
  }
  draw(c) {
    c.globalCompositeOperation = 'lighter';
    for (const p of this.parts) {
      const k = p.life / p.max, s = p.size * (0.5 + k);
      c.globalAlpha = Math.min(1, k * 1.4);
      c.drawImage(Glow.get(p.color), p.x - s * 2.5, p.y - s * 2.5, s * 5, s * 5);
    }
    for (const r of this.rings) {
      const k = 1 - r.life / r.max, e = 1 - Math.pow(1 - k, 3);
      c.globalAlpha = (1 - k) * 0.9; c.strokeStyle = r.color; c.lineWidth = r.w * (1 - k) + 0.5;
      c.beginPath(); c.arc(r.x, r.y, lerp(r.r0, r.r1, e), 0, TAU); c.stroke();
    }
    c.globalCompositeOperation = 'source-over';
    c.textAlign = 'center'; c.textBaseline = 'middle';
    for (const p of this.pops) {
      const k = p.life / p.max, sc = k > 0.85 ? 1 + (k - 0.85) * 3 : 1;
      c.globalAlpha = Math.min(1, k * 2.5);
      c.font = `700 ${Math.round(p.size * sc)}px Fredoka, "Trebuchet MS", system-ui, sans-serif`;
      c.lineWidth = 5; c.strokeStyle = 'rgba(10,6,30,0.75)'; c.strokeText(p.text, p.x, p.y);
      c.fillStyle = p.color; c.fillText(p.text, p.x, p.y);
    }
    c.globalAlpha = 1;
  }
}
