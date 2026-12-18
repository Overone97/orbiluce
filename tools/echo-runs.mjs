// Génère des parties réelles (graine + fantôme) jouées par un bot à différents niveaux, pour les Échos.
import { chromium } from 'playwright';
import { writeFileSync } from 'fs';
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome' });
const p = await b.newPage({ viewport: { width: 390, height: 844 } });
await p.goto('http://localhost:8080/'); await p.waitForTimeout(600);
const runs = [];
const tols = [0.10, 0.085, 0.07, 0.06, 0.05, 0.042, 0.035, 0.028];
for (let k = 0; k < 64; k++) {
  const tol = tols[k % tols.length];
  const r = await p.evaluate(tol => {
    const { G, Save } = window.__orbiluce;
    Save.d.up = { magnet: 0, breath: 0, revive: 0, halo: 0, harvest: 0, elan: 0 };
    const seed = (Math.random() * 4294967296) >>> 0;
    G.reset('duel', { seed, id: null }); G.state = 'play';
    const gauss = () => { let u = 0; while (!u) u = Math.random(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(6.2832 * Math.random()); };
    let t = 0, e = null;
    while (G.state === 'play' && t < 120) {
      const pl = G.p;
      if (pl.mode === 'orbit') {
        if (e === null) e = gauss() * tol;
        const w = 190 * G.speedMul() / pl.d, a = pl.ang - pl.dir * w * e, s0 = pl.star;
        const px = s0.x + Math.cos(a) * pl.d, py = s0.y + Math.sin(a) * pl.d, tx = -Math.sin(a) * pl.dir, ty = Math.cos(a) * pl.dir;
        let target = null; for (const s of G.world.stars) if (!s.lit && !s.dead && s.y < s0.y - 20) { target = s; break; }
        if (target) { const rx = target.x - px, ry = target.y - py, cr = rx * ty - ry * tx; if (rx * tx + ry * ty > 0 && target === G._bt && Math.sign(cr) !== Math.sign(G._bc)) { G.launch(); e = null; } G._bt = target; G._bc = cr; }
      } else e = null;
      G.update(1 / 120); t += 1 / 120;
    }
    if (G.state === 'play') G.die('quit');
    const out = { seed, score: G.score, ghost: G.rec.slice(), t: Math.round(t) };
    G.state = 'title';
    return out;
  }, tol);
  if (r.score > 0 && r.ghost.length > 5) runs.push(r);
}
runs.sort((a, b) => a.score - b.score);
console.log(runs.length, 'parties, scores', runs.map(r => r.score).join(' '));
writeFileSync('/tmp/echo-runs.json', JSON.stringify(runs));
await b.close();
