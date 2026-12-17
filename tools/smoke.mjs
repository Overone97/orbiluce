import { chromium, devices } from 'playwright';
const url = process.argv[2] || 'http://localhost:8080/index.html';
const out = process.argv[3] || '/tmp/shots';
import { mkdirSync } from 'node:fs'; mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--autoplay-policy=no-user-gesture-required'] });
const errors = [];
async function run(name, ctxOpts, touch) {
  const ctx = await browser.newContext(ctxOpts);
  const page = await ctx.newPage();
  page.on('pageerror', e => errors.push(`[${name}] ${e.message}`));
  page.on('console', m => { if (m.type() === 'error') errors.push(`[${name}] console: ${m.text()}`); });
  await page.goto(url); await page.waitForTimeout(1200);
  await page.screenshot({ path: `${out}/${name}-title.png` });
  await page.click('#bPlay'); await page.waitForTimeout(500);
  await page.screenshot({ path: `${out}/${name}-start.png` });
  // Bot : se lance quand la tangente vise une étoile non allumée
  const res = await page.evaluate(async () => {
    const { G } = window.__orbiluce;
    const aimOK = () => {
      const p = G.p; if (p.mode !== 'orbit') return false;
      const tx = -Math.sin(p.ang) * p.dir, ty = Math.cos(p.ang) * p.dir;
      for (const s of G.world.stars) {
        if (s.lit || s.dead) continue;
        const rx = s.x - p.x, ry = s.y - p.y, along = rx * tx + ry * ty;
        if (along <= 0 || along > 600) continue;
        if (Math.abs(rx * ty - ry * tx) < s.r * 0.6) return true;
      }
      return false;
    };
    return await new Promise(r => {
      const t0 = performance.now();
      const iv = setInterval(() => {
        if (G.state === 'play' && aimOK()) G.launch();
        if (G.state !== 'play' && G.state !== 'dying' || performance.now() - t0 > 9000) { clearInterval(iv); r({ state: G.state, lit: G.lit, score: G.score, combo: G.maxCombo, zone: G.zone }); }
      }, 8);
    });
  });
  await page.screenshot({ path: `${out}/${name}-play.png` });
  console.log(name, JSON.stringify(res));
  if (await page.evaluate(() => window.__orbiluce.G.state) === 'play') { if (touch) { await page.tap('canvas'); } else { await page.mouse.click(200, 300); } }
  await page.waitForTimeout(2500);
  await page.screenshot({ path: `${out}/${name}-over.png` });
  await ctx.close();
}
await run('desktop', { viewport: { width: 1280, height: 800 } }, false);
await run('iphone', { ...devices['iPhone 13'], defaultBrowserType: undefined }, true);
await run('pixel', { ...devices['Pixel 7'] }, true);
console.log('ERRORS', errors.length ? errors.join('\n') : 'none');
await browser.close();
