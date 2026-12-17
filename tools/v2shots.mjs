// Captures des écrans v0.2 (profil, aventure, défi) sur iPhone 13 émulé.
import { chromium, devices } from 'playwright';
const out = '/tmp/v2'; import { mkdirSync } from 'node:fs'; mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome' });
const errors = [];
const ctx = await browser.newContext({ ...devices['iPhone 13'] });
const page = await ctx.newPage();
page.on('pageerror', e => errors.push(e.message));
await page.goto('http://localhost:8080/index.html'); await page.waitForTimeout(900);
await page.screenshot({ path: `${out}/1-title.png` });
await page.tap('#bAdv'); await page.waitForTimeout(400); if (await page.isVisible('#sStory')) { await page.tap('#bStorySkip'); await page.waitForTimeout(400); } await page.screenshot({ path: `${out}/2-adv.png` });
const bot = n => page.evaluate(async n => {
  const { G } = window.__orbiluce;
  let t = 0;
  while (G.state === 'play' && G.lit < n && t < 60) {
    const p = G.p;
    if (p.mode === 'orbit') {
      const tx = -Math.sin(p.ang) * p.dir, ty = Math.cos(p.ang) * p.dir;
      const target = G.world.stars.find(s => !s.lit && !s.dead && s.y < p.star.y - 20);
      if (target) { const rx = target.x - p.x, ry = target.y - p.y, cr = rx * ty - ry * tx;
        if (rx * tx + ry * ty > 0 && target === G._bt && Math.sign(cr) !== Math.sign(G._bc)) G.launch(); G._bt = target; G._bc = cr; }
    }
    G.update(1 / 120); t += 1 / 120;
  }
}, n);
if (await page.isVisible('[data-l="0"]')) await page.tap('[data-l="0"]'); await page.waitForTimeout(600); await page.screenshot({ path: `${out}/3-adv-start.png` });
await bot(99); await page.waitForTimeout(2500); await page.screenshot({ path: `${out}/4-adv-win.png` });
// Monde 3 (Aurore) : débloque et lance pour voir l'atmosphère + éclats
await page.evaluate(() => { const { Save, UI } = window.__orbiluce; for (let w = 0; w < 3; w++) for (let l = 0; l < 8; l++) Save.d.adv[`${w}-${l}`] = 2; UI.start('adv', { w: 2, l: 4 }); });
await page.waitForTimeout(300); await bot(5); await page.waitForTimeout(300); await page.screenshot({ path: `${out}/5-aurore.png` });
await page.evaluate(() => { const { UI } = window.__orbiluce; UI.start('adv', { w: 3, l: 5 }); });
await page.waitForTimeout(300); await bot(6); await page.waitForTimeout(300); await page.screenshot({ path: `${out}/6-abysse.png` });
await page.evaluate(() => { const { UI } = window.__orbiluce; UI.toTitle(); UI.openAdv(); window.__orbiluce.UI.advW = 2; UI.renderAdv(); });
await page.waitForTimeout(300); await page.screenshot({ path: `${out}/7-adv-map.png` });
await page.evaluate(() => window.__orbiluce.UI.closeOverlays());
await page.tap('#bDaily'); await page.waitForTimeout(600); await page.screenshot({ path: `${out}/8-daily.png` });
await page.tap('#bDailyGo'); await page.waitForTimeout(300); await bot(30);
await page.evaluate(() => { const { G } = window.__orbiluce; if (G.state === 'play') { G.reviveLeft = 0; G.die('test'); } });
await page.waitForTimeout(2200); await page.screenshot({ path: `${out}/9-daily-over.png` });
await page.tap('#bMenu'); await page.waitForTimeout(300);
await page.tap('#bProfile'); await page.waitForTimeout(300);
await page.fill('#pName', 'Alan'); await page.waitForTimeout(200); await page.screenshot({ path: `${out}/10-profile.png` });
await page.evaluate(() => window.__orbiluce.UI.closeOverlays());
await page.tap('#bShop'); await page.waitForTimeout(300); await page.screenshot({ path: `${out}/11-shop.png` });
await page.reload(); await page.waitForTimeout(600);
const s = await page.evaluate(() => { const d = window.__orbiluce.Save.d; return { name: d.name, xp: d.xp, adv: Object.keys(d.adv).length, daily: d.daily.best, tiers: d.dt.tiers }; });
console.log('sauvegarde', JSON.stringify(s));
console.log('ERRORS', errors.length ? errors.join('\n') : 'none');
await browser.close();
