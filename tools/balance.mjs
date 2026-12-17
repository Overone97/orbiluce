// Simulation d'équilibrage : un bot "humain" (réaction + imprécision) joue N parties en temps simulé.
import { chromium } from 'playwright';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome' });
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
page.on('pageerror', e => console.log('PAGEERROR', e.message));
await page.goto('http://localhost:8080/index.html'); await page.waitForTimeout(500);
for (const [label, tol, react] of [['débutant', 0.09, 0], ['moyen', 0.055, 0], ['expert', 0.03, 0]]) {
  const r = await page.evaluate(([tol, react]) => {
    const { G } = window.__orbiluce; const res = []; const reasons = {};
    const origDie = G.die.bind(G);
    for (let run = 0; run < 40; run++) {
      G.reset(false); G.state = 'play'; let why = null;
      G.die = (rs) => { const before = G.reviveLeft; origDie(rs); if (G.state === 'dying') why = rs; };
      let t = 0, e = null;
      const gauss = () => { let u = 0, v = 0; while (!u) u = Math.random(); v = Math.random(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(6.2832 * v); };
      while (G.state === 'play' && t < 400) {
        const p = G.p;
        if (p.mode === 'orbit') {
          if (e === null) e = gauss() * tol;
          const w = 190 * G.speedMul() / p.d, a = p.ang - p.dir * w * e;
          const s0 = p.star, px = s0.x + Math.cos(a) * p.d, py = s0.y + Math.sin(a) * p.d;
          const tx = -Math.sin(a) * p.dir, ty = Math.cos(a) * p.dir;
          let target = null;
          for (const s of G.world.stars) { if (!s.lit && !s.dead && s.y < s0.y - 20) { target = s; break; } }
          if (target) {
            const rx = target.x - px, ry = target.y - py, along = rx * tx + ry * ty;
            const cr = rx * ty - ry * tx;
            if (along > 0 && target === G._bt && Math.sign(cr) !== Math.sign(G._bc)) { G.launch(); e = null; }
            G._bt = target; G._bc = cr;
          }
        } else e = null;
        G.update(1 / 120); t += 1 / 120;
      }
      if (G.state === 'dying') { reasons[why || (G.p.star && G.p.star.dead ? 'burn' : '?')] = (reasons[why] || 0) + 1; }
      res.push({ lit: G.lit, score: G.score, zone: G.zone, dust: G.runDust, t: Math.round(t) });
      G.state = 'title';
    }
    G.die = origDie;
    res.sort((a, b) => a.lit - b.lit);
    const med = k => res[res.length >> 1][k], avg = k => Math.round(res.reduce((a, b) => a + b[k], 0) / res.length);
    return { medLit: med('lit'), avgLit: avg('lit'), maxLit: res[res.length - 1].lit, medScore: med('score'), medDust: med('dust'), medTime: med('t'), zones: res.map(x => x.zone).join(''), reasons };
  }, [tol, react]);
  console.log(label.padEnd(9), JSON.stringify(r));
}
await browser.close();
