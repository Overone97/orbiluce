// Séquences vidéo pour la présentation : capture CDP (JPEG haute qualité) puis encodage H.264 avec ffmpeg
import { chromium, devices } from 'playwright';
import { writeFileSync, mkdirSync, rmSync } from 'fs';
import { execFileSync } from 'child_process';
const OUT = process.argv[2] || '/tmp/rec';
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--autoplay-policy=no-user-gesture-required'] });
async function clip(name, save, script) {
  const ctx = await b.newContext({ ...devices['iPhone 13'], deviceScaleFactor: 3 });
  const p = await ctx.newPage();
  await p.addInitScript(s => localStorage.setItem('orbiluce.save.v1', JSON.stringify(s)), save);
  await p.goto('http://localhost:8080/'); await p.waitForTimeout(1200);
  const cdp = await ctx.newCDPSession(p), frames = [];
  cdp.on('Page.screencastFrame', f => { frames.push({ t: f.metadata.timestamp, d: f.data }); cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {}); });
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 92, maxWidth: 1170, maxHeight: 2532, everyNthFrame: 1 });
  await script(p);
  await cdp.send('Page.stopScreencast'); await ctx.close();
  const dir = `/tmp/rec/${name}`; rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true });
  let list = '';
  frames.forEach((f, i) => { const fn = `${dir}/${String(i).padStart(5, '0')}.jpg`; writeFileSync(fn, Buffer.from(f.d, 'base64')); const dur = i + 1 < frames.length ? frames[i + 1].t - f.t : 0.033; list += `file '${fn}'\nduration ${Math.max(0.001, dur).toFixed(4)}\n`; });
  writeFileSync(`${dir}/list.txt`, list);
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', `${dir}/list.txt`, '-vf', 'fps=30,scale=1080:-2:flags=lanczos,format=yuv420p', '-c:v', 'libx264', '-preset', 'slow', '-crf', '18', '-movflags', '+faststart', `${OUT}/${name}.mp4`]);
  console.log(name, frames.length, 'images', ((frames.at(-1).t - frames[0].t)).toFixed(1) + ' s');
}
// Bot précis en temps réel : lance quand la visée passe sur une étoile éteinte (cœur visé)
const bot = () => {
  const { G } = window.__orbiluce;
  window.__bot = setInterval(() => {
    const p = G.p; if (G.state !== 'play' || p.mode !== 'orbit') return;
    const tx = -Math.sin(p.ang) * p.dir, ty = Math.cos(p.ang) * p.dir;
    const ok = G.world.stars.some(s => { if (s.lit || s.dead) return false; const rx = s.x - p.x, ry = s.y - p.y, al = rx * tx + ry * ty; return al > 0 && al < 650 && Math.abs(rx * ty - ry * tx) < s.r * 0.35; });
    if (ok) G.launch();
  }, 4);
};
const base = { name: 'Alan', lore: ['prologue', 'w0', 'w1'], tut: 1, plays: 12, xp: 900, dust: 1240, named: 1, calm: 0, sound: 1, music: 1 };
await clip('1-partie-infinie', { ...base, skin: 'artifice', owned: { braise: 1, artifice: 1, guirlande: 1, flocon: 1 } }, async p => {
  await p.waitForTimeout(2200);
  await p.tap('#bPlay'); await p.evaluate(bot);
  await p.waitForTimeout(32000);
  await p.evaluate(() => { clearInterval(window.__bot); });
  await p.waitForFunction(() => window.__orbiluce.G.state === 'over', null, { timeout: 20000 }).catch(() => {});
  await p.waitForTimeout(4500);
});
await clip('2-skins-de-fete', { ...base, skin: 'guirlande', owned: { braise: 1, artifice: 1, guirlande: 1, flocon: 1, confettis: 1, lanterne: 1 } }, async p => {
  for (const sk of ['guirlande', 'flocon', 'confettis', 'lanterne']) {
    await p.evaluate(sk => { const { Save, UI } = window.__orbiluce; Save.d.skin = sk; document.querySelectorAll('.screen').forEach(s => s.hidden = true); UI.start('endless'); }, sk);
    await p.evaluate(bot); await p.waitForTimeout(5500); await p.evaluate(() => clearInterval(window.__bot));
  }
});
await clip('3-atelier', { ...base, dust: 2400, owned: { braise: 1, givre: 1, aurore: 1 } }, async p => {
  await p.waitForTimeout(800); await p.tap('#bShop'); await p.waitForTimeout(1500);
  for (let i = 0; i < 12; i++) { await p.mouse.wheel(0, 140); await p.evaluate(() => document.querySelector('#sShop .card').scrollBy({ top: 140, behavior: 'smooth' })); await p.waitForTimeout(260); }
  await p.waitForTimeout(800); await p.tap('[data-skin="confettis"]').catch(() => {}); await p.waitForTimeout(1500);
});
await b.close();
