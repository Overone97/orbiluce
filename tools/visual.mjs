// Captures visuelles : tutoriel, zones avancées, atelier, missions, réglages, paysage.
import { chromium, devices } from 'playwright';
const out = process.argv[2] || '/tmp/vis';
import { mkdirSync } from 'node:fs'; mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome' });
const errors = [];
const ctx = await browser.newContext({ ...devices['iPhone 13'] });
const page = await ctx.newPage();
page.on('pageerror', e => errors.push(e.message));
await page.goto('http://localhost:8080/index.html'); await page.waitForTimeout(800);
await page.tap('#bPlay'); await page.waitForTimeout(700);
await page.screenshot({ path: `${out}/tuto.png` });
// Avance avec un bot parfait jusqu'à l'étoile N, puis capture
async function advance(n) {
  await page.evaluate(async n => {
    const { G } = window.__orbiluce;
    while (G.lit < n && G.state === 'play') {
      const p = G.p;
      if (p.mode === 'orbit') {
        const tx = -Math.sin(p.ang) * p.dir, ty = Math.cos(p.ang) * p.dir;
        const target = G.world.stars.find(s => !s.lit && !s.dead && s.y < p.star.y - 20);
        if (target) { const rx = target.x - p.x, ry = target.y - p.y, cr = rx * ty - ry * tx;
          if (rx * tx + ry * ty > 0 && target === G._bt && Math.sign(cr) !== Math.sign(G._bc)) G.launch(); G._bt = target; G._bc = cr; }
      }
      G.update(1 / 120);
    }
  }, n);
  await page.waitForTimeout(400);
}
for (const [n, name] of [[20, 'nebuleuse'], [45, 'aurore'], [75, 'abysse'], [105, 'coeur']]) { await advance(n); await page.screenshot({ path: `${out}/${name}.png` }); }
await page.evaluate(() => { const { G } = window.__orbiluce; G.die('test'); });
await page.waitForTimeout(1800);
await page.screenshot({ path: `${out}/over.png` });
await page.tap('#bMenu'); await page.waitForTimeout(300);
await page.evaluate(() => { const { Save } = window.__orbiluce; Save.d.dust += 500; });
await page.tap('#bShop'); await page.waitForTimeout(500);
await page.screenshot({ path: `${out}/shop.png` });
await page.tap('[data-skin="petale"]'); await page.tap('[data-up="magnet"]'); await page.waitForTimeout(300);
await page.screenshot({ path: `${out}/shop2.png` });
await page.tap('#sShop [data-close]'); await page.tap('#bMissions'); await page.waitForTimeout(400);
await page.screenshot({ path: `${out}/missions.png` });
await page.tap('#sMissions [data-close]'); await page.tap('#bSettings'); await page.waitForTimeout(400);
await page.screenshot({ path: `${out}/settings.png` });
// Persistance : recharge et vérifie la sauvegarde
await page.reload(); await page.waitForTimeout(600);
const saved = await page.evaluate(() => { const { Save } = window.__orbiluce; return { skin: Save.d.skin, magnet: Save.d.up.magnet, best: Save.d.best, plays: Save.d.plays }; });
console.log('après rechargement', JSON.stringify(saved));
await ctx.close();
// Paysage mobile + petit écran
for (const [name, vp] of [['landscape', { width: 844, height: 390 }], ['small', { width: 320, height: 568 }], ['tablet', { width: 820, height: 1180 }]]) {
  const c = await browser.newContext({ viewport: vp, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  const pg = await c.newPage(); pg.on('pageerror', e => errors.push(name + ': ' + e.message));
  await pg.goto('http://localhost:8080/index.html'); await pg.waitForTimeout(800);
  await pg.screenshot({ path: `${out}/${name}-title.png` });
  await pg.tap('#bPlay'); await pg.waitForTimeout(600); await pg.tap('canvas', { position: { x: vp.width / 2, y: vp.height / 2 } }); await pg.waitForTimeout(500);
  await pg.screenshot({ path: `${out}/${name}-play.png` });
  await c.close();
}
// Clavier desktop
const d = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const dp = await d.newPage(); dp.on('pageerror', e => errors.push('kbd: ' + e.message));
await dp.goto('http://localhost:8080/index.html'); await dp.waitForTimeout(600);
await dp.keyboard.press('Space'); await dp.waitForTimeout(400);
const st1 = await dp.evaluate(() => window.__orbiluce.G.state);
await dp.keyboard.press('Space'); await dp.waitForTimeout(100);
const mode = await dp.evaluate(() => window.__orbiluce.G.p.mode);
await dp.keyboard.press('Escape'); await dp.waitForTimeout(200);
const st2 = await dp.evaluate(() => window.__orbiluce.G.state);
await dp.screenshot({ path: `${out}/desktop-pause.png` });
console.log('clavier: Espace→', st1, '| Espace→', mode, '| Échap→', st2);
await d.close();
console.log('ERRORS', errors.length ? errors.join('\n') : 'none');
await browser.close();
