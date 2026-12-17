// Vérifie qu'aucun son ne sort quand on coupe musique / effets (mesure réelle du signal en sortie)
import { chromium } from 'playwright';
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--autoplay-policy=no-user-gesture-required'] });
const p = await b.newPage({ viewport: { width: 390, height: 844 } });
const errs = []; p.on('pageerror', e => errs.push(e.message));
p.on('console', m => { if (m.type() === 'error' && !/online-config|404/.test(m.text())) errs.push(m.text()); });
await p.addInitScript(() => {
  localStorage.setItem('orbiluce.save.v1', JSON.stringify({ seen: ['prologue','w0'], jSeen: 99 }));
  const orig = AudioNode.prototype.connect;
  AudioNode.prototype.connect = function (dst, ...r) {
    if (dst instanceof AudioDestinationNode) {
      const an = this.context.createAnalyser(); an.fftSize = 2048; window.__an = an;
      orig.call(this, an); return orig.call(an, dst, ...r);
    }
    return orig.call(this, dst, ...r);
  };
  window.__rms = () => { const a = window.__an; if (!a) return -1; const d = new Float32Array(a.fftSize); a.getFloatTimeDomainData(d); let s = 0; for (const v of d) s += v * v; return Math.sqrt(s / d.length); };
});
await p.goto('http://localhost:8080/');
await p.waitForTimeout(800);
const peak = async ms => { let m = 0; const end = Date.now() + ms; while (Date.now() < end) { m = Math.max(m, await p.evaluate(() => __rms())); await p.waitForTimeout(50); } return m; };
const state = () => p.evaluate(() => __orbiluce.Sfx.ctx && __orbiluce.Sfx.ctx.state);
await p.click('#bSettings'); await p.waitForTimeout(300);
const res = {};
res.both_on = await peak(3000);
// Musique coupée, effets actifs, rien ne se passe : silence attendu après la traîne d'écho
await p.click('label.tg:has(#tgMusic)'); await p.waitForTimeout(3500);
res.music_off_idle = await peak(2000);
// Effets coupés aussi : le moteur doit s'arrêter
await p.click('label.tg:has(#tgSound)'); await p.waitForTimeout(400);
res.all_off_state = await state();
res.all_off = await peak(1500);
// Musique seule, volume général à 0
await p.click('label.tg:has(#tgMusic)'); await p.waitForTimeout(300);
await p.$eval('#rgVol', el => { el.value = 0; el.dispatchEvent(new Event('input')); el.dispatchEvent(new Event('change')); });
await p.waitForTimeout(400); res.vol0_state = await state();
await p.$eval('#rgVol', el => { el.value = 60; el.dispatchEvent(new Event('input')); el.dispatchEvent(new Event('change')); });
await p.waitForTimeout(2500); res.music_only_vol60 = await peak(2000);
res.saved = await p.evaluate(() => { const d = JSON.parse(localStorage.getItem('orbiluce.save.v1')); return [d.music, d.sound, d.vol, d.volM, d.volS]; });
// Pause : boutons rapides synchronisés avec les Réglages
await p.evaluate(() => { document.querySelectorAll('.ov').forEach(o => o.hidden = true); __orbiluce.UI.start('endless'); });
await p.waitForTimeout(800); await p.evaluate(() => __orbiluce.UI.pause()); await p.waitForTimeout(200);
res.pause_labels = await p.evaluate(() => [bQMus.textContent, bQSfx.textContent]);
await p.click('#bQMus'); await p.waitForTimeout(400);
res.after_pause_toggle = await p.evaluate(() => [__orbiluce.Save.d.music, tgMusic.checked, bQMus.textContent, __orbiluce.Sfx.ctx.state]);
await p.screenshot({ path: '/tmp/audio-pause.png' });
await p.evaluate(() => { sPause.hidden = true; __orbiluce.UI.openSettings(); }); await p.waitForTimeout(200);
await p.screenshot({ path: '/tmp/audio-settings.png' });
console.log(JSON.stringify(res, null, 1));
const ok = res.both_on > 0.003 && res.music_off_idle < 1e-4 && res.all_off_state === 'suspended' && res.all_off < 1e-6 && res.vol0_state === 'suspended' && res.music_only_vol60 > 0.002 && res.after_pause_toggle[0] === 0 && res.after_pause_toggle[1] === false && res.after_pause_toggle[3] === 'suspended' && !errs.length;
console.log(ok ? 'AUDIO OK' : 'AUDIO FAIL', errs);
await b.close(); process.exit(ok ? 0 : 1);
