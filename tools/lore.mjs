// Test du lore : prologue au premier lancement, chapitre, fin de chapitre + souvenir, journal, épilogue.
import { chromium, devices } from 'playwright';
const url = process.argv[2] || 'http://localhost:8080/index.html', out = '/tmp/shots';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome' });
const errors = [];
for (const [name, opts] of [['iphone', devices['iPhone 13']], ['small', { viewport: { width: 320, height: 568 }, hasTouch: true }], ['desktop', { viewport: { width: 1280, height: 800 } }]]) {
  const ctx = await browser.newContext(opts), page = await ctx.newPage();
  page.on('pageerror', e => errors.push(`[${name}] ${e.message}`));
  page.on('console', m => { if (m.type() === 'error' && !/404/.test(m.text())) errors.push(`[${name}] ${m.text()}`); });
  await page.goto(url); await page.waitForTimeout(900);
  await page.screenshot({ path: `${out}/lore-${name}-title.png` });
  await page.click('#bAdv'); await page.waitForTimeout(400);
  const vis = await page.isVisible('#sStory');
  await page.waitForTimeout(1800);
  await page.screenshot({ path: `${out}/lore-${name}-story.png` });
  let n = 0; while (await page.isVisible('#sStory') && n++ < 30) { await page.mouse.click(50, 300); await page.waitForTimeout(120); }
  const st = await page.evaluate(() => { const { G } = window.__orbiluce; return { state: G.state, mode: G.mode, lvl: G.lvl, lore: window.__orbiluce.Save.d.lore }; });
  console.log(name, 'story shown:', vis, 'clicks:', n, '->', JSON.stringify(st));
  // Fin du monde 1 : on simule la victoire du niveau 1-8
  const r = await page.evaluate(() => {
    const { G, UI, Save } = window.__orbiluce;
    for (let l = 0; l < 7; l++) Save.d.adv['0-' + l] = 2;
    UI.start('adv', { w: 0, l: 7 }); G.captures = 5; G.perfects = 5; G.lit = 13; G.won = true; G.finish();
    return document.getElementById('sStory').hidden;
  });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${out}/lore-${name}-outro.png` });
  await page.keyboard.press('Escape'); await page.waitForTimeout(800);
  console.log(name, 'outro shown:', !r, '| over visible:', await page.isVisible('#sOver'), '| memory:', (await page.textContent('#oMemory')).slice(0, 60));
  await page.screenshot({ path: `${out}/lore-${name}-over.png` });
  await page.click('#bMenu'); await page.waitForTimeout(300);
  await page.click('#sAdv [data-close]'); await page.waitForTimeout(200);
  await page.click('#bJournal'); await page.waitForTimeout(400);
  await page.screenshot({ path: `${out}/lore-${name}-journal.png`, fullPage: false });
  console.log(name, 'journal:', (await page.textContent('#jMemCount')), (await page.textContent('#jChapters')).replace(/\s+/g, ' ').slice(0, 160));
  // Relire le prologue depuis le journal puis Passer
  await page.click('[data-story="prologue"]'); await page.waitForTimeout(300);
  await page.click('#bStorySkip'); await page.waitForTimeout(300);
  console.log(name, 'after replay: journal visible', await page.isVisible('#sJournal'));
  // Fin de l'Aventure : 4-8 -> outro + épilogue
  await page.evaluate(() => {
    const { G, UI, Save } = window.__orbiluce; UI.closeOverlays();
    for (let w = 0; w < 4; w++) for (let l = 0; l < 8; l++) if (!(w === 3 && l === 7)) Save.d.adv[w + '-' + l] = 1;
    for (const id of ['w1', 'w2', 'w3']) Save.d.lore.push(id);
    UI.start('adv', { w: 3, l: 7 }); G.captures = 5; G.perfects = 3; G.lit = 20; G.won = true; G.finish();
  });
  let pages = 0; while (await page.isVisible('#sStory') && pages++ < 40) { await page.keyboard.press('Space'); await page.waitForTimeout(80); }
  console.log(name, 'final: keypresses', pages, 'lore', JSON.stringify(await page.evaluate(() => window.__orbiluce.Save.d.lore)), 'owned sceau', await page.evaluate(() => !!window.__orbiluce.Save.d.owned.sceau));
  await page.click('#bMenu'); await page.waitForTimeout(300); await page.click('#sAdv [data-close]'); await page.waitForTimeout(300);
  console.log(name, 'tag:', await page.textContent('#tTag'));
  await ctx.close();
}
console.log(errors.length ? 'ERRORS\n' + errors.join('\n') : 'Aucune erreur');
await browser.close();
