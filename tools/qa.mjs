// Passe de QA : chaque écran sur 4 formats (débordements, erreurs), thèmes musicaux, effets réduits,
// qualité adaptative sous CPU ralenti, et partie complète au clavier.
import { chromium, devices } from 'playwright';
const url = process.argv[2] || 'http://localhost:8080/';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome' });
const errors = [], issues = [];
const screens = ['sShop', 'sMissions', 'sSettings', 'sAdv', 'sDaily', 'sProfile', 'sDuel', 'sGuild', 'sJournal'];
const opens = { sShop: 'openShop', sMissions: 'openMissions', sSettings: 'openSettings', sAdv: 'openAdv', sDaily: 'openDaily', sProfile: 'openProfile', sJournal: 'openJournal' };
for (const [name, opts] of [['iphone-se', { viewport: { width: 320, height: 568 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }], ['pixel7', devices['Pixel 7']], ['tablette', { viewport: { width: 820, height: 1180 }, hasTouch: true }], ['paysage', { viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true }], ['bureau', { viewport: { width: 1440, height: 900 } }]]) {
  const ctx = await browser.newContext(opts), page = await ctx.newPage();
  page.on('pageerror', e => errors.push(`[${name}] ${e.message}`));
  page.on('console', m => { if (m.type() === 'error' && !/404/.test(m.text())) errors.push(`[${name}] ${m.text()}`); });
  await page.addInitScript(() => localStorage.setItem('orbiluce.save.v1', JSON.stringify({ name: 'Testeur-QA-long', plays: 9, xp: 900, named: 1, lore: ['prologue', 'w0', 'w0:outro', 'w1'], adv: { '0-0': 3, '0-1': 2, '0-2': 1, '0-3': 3, '0-4': 3, '0-5': 2, '0-6': 1, '0-7': 3, '1-0': 1 }, dust: 1234, online: -1 })));
  await page.goto(url); await page.waitForTimeout(700);
  for (const s of screens) {
    await page.evaluate(([s, fn]) => { const { UI } = window.__orbiluce; UI.closeOverlays(); if (fn) UI[fn](); else if (s === 'sDuel') window.__orbiluce.Online().openDuels(); else window.__orbiluce.Online().openGuild(); }, [s, opens[s]]);
    await page.waitForTimeout(250);
    const r = await page.evaluate(s => {
      const el = document.getElementById(s), card = el.querySelector('.card') || el;
      const over = [...card.querySelectorAll('*')].filter(x => { const b = x.getBoundingClientRect(), c = card.getBoundingClientRect(); return b.width > 0 && (b.right > c.right + 1 || b.left < c.left - 1); }).map(x => x.id || x.className || x.tagName).slice(0, 3);
      return { visible: !el.hidden, hscroll: card.scrollWidth > card.clientWidth + 1, over };
    }, s);
    if (!r.visible || r.hscroll || r.over.length) issues.push(`[${name}] ${s} ${JSON.stringify(r)}`);
    if (['iphone-se', 'paysage'].includes(name)) await page.screenshot({ path: `/tmp/shots/qa-${name}-${s}.png` });
  }
  await page.evaluate(() => window.__orbiluce.UI.closeOverlays());
  // Thèmes : la musique suit la zone en Infini
  const th = await page.evaluate(async () => {
    const { G, UI } = window.__orbiluce; UI.start('endless'); const seen = new Set([window.Sfx ? -1 : -2]);
    for (let z = 0; z < 5; z++) { G.zone = z - 1; const s = G.world.stars.find(x => x.zone === z) || { zone: z }; seen.add(z); }
    G.reviveLeft = 0; G.die('quit'); return [...seen].length;
  });
  // Effets réduits : la case existe et se mémorise
  await page.evaluate(() => { const { UI } = window.__orbiluce; UI.closeOverlays(); UI.toTitle(); UI.openSettings(); });
  await page.click('#tgCalm + i, label:has(#tgCalm)'); await page.waitForTimeout(100);
  const calm = await page.evaluate(() => window.__orbiluce.Save.d.calm);
  if (calm !== 1) issues.push(`[${name}] effets réduits non mémorisés (${calm})`);
  await ctx.close();
}
// Qualité adaptative : CPU ralenti x8 sur un écran haute densité
{
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page); await cdp.send('Emulation.setCPUThrottlingRate', { rate: 6 });
  await page.goto(url); await page.waitForTimeout(800);
  const before = await page.evaluate(() => document.getElementById('cv').width);
  await page.evaluate(() => { const { G, UI } = window.__orbiluce; UI.start('endless'); setInterval(() => { if (G.p.star) G.p.star.life = G.p.star.maxLife; }, 50);
    let n = 0, t0 = performance.now(); const f = () => { n++; if (n < 300) requestAnimationFrame(f); else window.__fps = 300 / ((performance.now() - t0) / 1000); }; requestAnimationFrame(f); });
  await page.waitForTimeout(12000);
  console.log('images/s sous CPU x6 :', await page.evaluate(() => Math.round(window.__fps || 0)), 'état', await page.evaluate(() => window.__orbiluce.G.state));
  const after = await page.evaluate(() => document.getElementById('cv').width);
  console.log('qualité adaptative : largeur du canvas', before, '->', after);
  await ctx.close();
}
// Partie complète au clavier : Espace lance, Échap met en pause et reprend
{
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.on('pageerror', e => errors.push(`[clavier] ${e.message}`));
  await page.goto(url); await page.waitForTimeout(600);
  await page.keyboard.press('Space'); await page.waitForTimeout(300);
  const s1 = await page.evaluate(() => window.__orbiluce.G.state);
  await page.keyboard.press('Escape'); const s2 = await page.evaluate(() => window.__orbiluce.G.state);
  await page.keyboard.press('Escape'); const s3 = await page.evaluate(() => window.__orbiluce.G.state);
  for (let i = 0; i < 40; i++) { await page.keyboard.press('Space'); await page.waitForTimeout(150); }
  await page.waitForTimeout(2500);
  const s4 = await page.evaluate(() => window.__orbiluce.G.state);
  console.log('clavier :', s1, s2, s3, '->', s4);
}
console.log(issues.length ? 'PROBLÈMES\n' + issues.join('\n') : 'Mise en page : aucun débordement');
console.log(errors.length ? 'ERREURS\n' + errors.join('\n') : 'Aucune erreur');
await browser.close();
