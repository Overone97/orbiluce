// Taux de réussite des niveaux d'Aventure pour 3 profils de bots (20 essais par niveau).
import { chromium } from 'playwright';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome' });
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
page.on('pageerror', e => console.log('PAGEERROR', e.message));
await page.goto('http://localhost:8080/index.html'); await page.waitForTimeout(500);
const res = await page.evaluate(() => {
  const { G } = window.__orbiluce;
  const gauss = () => { let u = 0; while (!u) u = Math.random(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(6.2832 * Math.random()); };
  const out = {};
  for (const [label, sig] of [['débutant', 0.09], ['moyen', 0.055], ['expert', 0.03]]) {
    const row = [];
    for (let w = 0; w < 4; w++) for (let l = 0; l < 8; l += 1) {
      let wins = 0, stars = 0;
      for (let k = 0; k < 20; k++) {
        G.reset('adv', { w, l }); G.state = 'play'; let t = 0, e = null;
        G.finish = () => { G.state = 'over'; };
        while ((G.state === 'play') && t < 120) {
          const p = G.p;
          if (p.mode === 'orbit') {
            if (e === null) e = gauss() * sig;
            const om = 190 * G.speedMul() / p.d, a = p.ang - p.dir * om * e;
            const s0 = p.star, px = s0.x + Math.cos(a) * p.d, py = s0.y + Math.sin(a) * p.d;
            const tx = -Math.sin(a) * p.dir, ty = Math.cos(a) * p.dir;
            const target = G.world.stars.find(s => !s.lit && !s.dead && s.y < s0.y - 20);
            if (target) { const rx = target.x - px, ry = target.y - py, cr = rx * ty - ry * tx;
              if (rx * tx + ry * ty > 0 && target === G._bt && Math.sign(cr) !== Math.sign(G._bc)) { G.launch(); e = null; }
              G._bt = target; G._bc = cr; }
          } else e = null;
          G.update(1 / 120); t += 1 / 120;
        }
        if (G.won) { wins++; const r = G.perfects / G.captures; stars += r >= 0.8 ? 3 : r >= 0.5 ? 2 : 1; }
        delete G.finish;
      }
      row.push(`${w + 1}-${l + 1}:${Math.round(wins / 20 * 100)}%`);
    }
    out[label] = row.join(' ');
  }
  G.state = 'title'; return out;
});
for (const [k, v] of Object.entries(res)) console.log(k.padEnd(9), v);
await browser.close();
