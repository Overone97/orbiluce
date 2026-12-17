// v1.0 : skins de la Fête des Lueurs, nouvelles améliorations (Halo, Moisson, Élan)
import { chromium } from 'playwright';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome' });
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
const errs = []; page.on('pageerror', e => errs.push(e.message));
page.on('console', m => { if (m.type() === 'error' && !/404/.test(m.text())) errs.push(m.text()); });
await page.addInitScript(() => localStorage.setItem('orbiluce.save.v1', JSON.stringify({ name: 'Test', dust: 5000, lore: ['prologue', 'w0'], tut: 1 })));
await page.goto('http://localhost:8080/'); await page.waitForTimeout(700);
await page.evaluate(() => window.__orbiluce.UI.openShop()); await page.waitForTimeout(300);
await page.screenshot({ path: '/tmp/fest-shop.png', fullPage: false });
await page.evaluate(() => document.querySelector('#shUps').scrollIntoView()); await page.waitForTimeout(200);
await page.screenshot({ path: '/tmp/fest-ups.png' });
// Achat de tous les skins de fête et améliorations
const bought = await page.evaluate(() => {
  const { Save } = window.__orbiluce; const out = [];
  for (const id of ['lanterne', 'flocon', 'guirlande', 'confettis', 'artifice']) document.querySelector(`[data-skin="${id}"]`) && out.push(id);
  return out;
});
for (const id of bought) await page.click(`[data-skin="${id}"]`);
for (const id of ['halo', 'halo', 'harvest', 'harvest', 'harvest', 'elan']) await page.click(`[data-up="${id}"]`);
const st = await page.evaluate(() => { const d = window.__orbiluce.Save.d; return { owned: Object.keys(d.owned), up: d.up, dust: d.dust, skin: d.skin }; });
console.log('après achats', JSON.stringify(st));
// Bot "moyen" : comparaison sans / avec améliorations
const sim = (ups) => page.evaluate(([ups]) => {
  const { G, Save } = window.__orbiluce; Object.assign(Save.d.up, ups);
  const res = []; let elanUsed = 0;
  for (let run = 0; run < 40; run++) {
    G.reset(false); G.state = 'play'; let t = 0, e = null;
    const gauss = () => { let u = 0; while (!u) u = Math.random(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(6.2832 * Math.random()); };
    while (G.state === 'play' && t < 400) {
      const p = G.p;
      if (p.mode === 'orbit') {
        if (e === null) e = gauss() * 0.055;
        const w = 190 * G.speedMul() / p.d, a = p.ang - p.dir * w * e, s0 = p.star;
        const px = s0.x + Math.cos(a) * p.d, py = s0.y + Math.sin(a) * p.d, tx = -Math.sin(a) * p.dir, ty = Math.cos(a) * p.dir;
        let target = null; for (const s of G.world.stars) if (!s.lit && !s.dead && s.y < s0.y - 20) { target = s; break; }
        if (target) { const rx = target.x - px, ry = target.y - py, cr = rx * ty - ry * tx; if (rx * tx + ry * ty > 0 && target === G._bt && Math.sign(cr) !== Math.sign(G._bc)) { G.launch(); e = null; } G._bt = target; G._bc = cr; }
      } else e = null;
      G.update(1 / 120); t += 1 / 120;
    }
    if (G.elanLeft === 0 && Save.d.up.elan) elanUsed++;
    res.push({ score: G.score, pr: G.captures ? G.perfects / G.captures : 0 });
    G.state = 'title';
  }
  res.sort((a, b) => a.score - b.score);
  return { medScore: res[20].score, perfectRate: Math.round(100 * res.reduce((a, b) => a + b.pr, 0) / res.length), elanUsed };
}, [ups]);
const before = await sim({ halo: 0, elan: 0 }), after = await sim({ halo: 2, elan: 1 });
console.log('sans améliorations', JSON.stringify(before), '| Halo 2 + Élan', JSON.stringify(after));
// Moisson : +30 % au niveau 3
const hv = await page.evaluate(() => { const { G, Save, UI } = window.__orbiluce; Save.d.up.harvest = 3; G.reset(false); G.state = 'play'; G.runDust = 100; let got; const o = UI.showOver; UI.showOver = r => { got = r; }; G.finish(); UI.showOver = o; return JSON.stringify(got.rewards); });
console.log('Moisson niv. 3 sur 100 poussières ->', hv);
// Traînées : une capture d'écran par skin de fête
await page.evaluate(() => { document.querySelectorAll('.screen').forEach(s => s.hidden = true); });
for (const id of ['lanterne', 'flocon', 'guirlande', 'confettis', 'artifice']) {
  await page.evaluate(id => { const { UI, Save, G } = window.__orbiluce; Save.d.skin = id; document.querySelectorAll('.screen').forEach(s => s.hidden = true); UI.start('endless'); }, id);
  await page.waitForTimeout(1300); await page.keyboard.press('Space'); await page.waitForTimeout(260);
  await page.screenshot({ path: `/tmp/fest-${id}.png`, clip: { x: 60, y: 200, width: 270, height: 520 } });
  await page.evaluate(() => { const { G } = window.__orbiluce; G.state = 'title'; });
}
console.log(errs.length ? 'ERREURS ' + errs.join(' | ') : 'Aucune erreur');
await browser.close();
