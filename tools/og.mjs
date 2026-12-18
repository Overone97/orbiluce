// Image d'aperçu du lien (Open Graph 1200x630) : capture de jeu réelle + titre
import { chromium } from 'playwright';
import { writeFileSync } from 'fs';
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome' });
const p = await b.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
await p.addInitScript(() => localStorage.setItem('orbiluce.save.v1', JSON.stringify({ name: 'Luce', lore: ['prologue', 'w0'], tut: 1, skin: 'guirlande', owned: { braise: 1, guirlande: 1 }, calm: 0 })));
await p.goto('http://localhost:8080/'); await p.waitForTimeout(800);
await p.evaluate(() => { document.querySelectorAll('.screen').forEach(s => s.hidden = true); window.__orbiluce.UI.start('endless'); });
await p.waitForTimeout(600);
// Bot précis : joue ~ 25 s de temps simulé, puis on laisse le rendu tourner
const best = await p.evaluate(() => {
  const { G } = window.__orbiluce; let t = 0;
  while (G.state === 'play' && t < 26) {
    const pl = G.p;
    if (pl.mode === 'orbit') {
      const s0 = pl.star, a = pl.ang, px = s0.x + Math.cos(a) * pl.d, py = s0.y + Math.sin(a) * pl.d, tx = -Math.sin(a) * pl.dir, ty = Math.cos(a) * pl.dir;
      let target = null; for (const s of G.world.stars) if (!s.lit && !s.dead && s.y < s0.y - 20) { target = s; break; }
      if (target) { const rx = target.x - px, ry = target.y - py, cr = rx * ty - ry * tx; if (rx * tx + ry * ty > 0 && target === G._bt && Math.sign(cr) !== Math.sign(G._bc)) G.launch(); G._bt = target; G._bc = cr; }
    }
    G.update(1 / 120); t += 1 / 120;
  }
  return { score: G.score, combo: G.combo, state: G.state };
});
// Attendre un moment en vol pour avoir une traînée
await p.waitForFunction(() => { const { G } = window.__orbiluce; if (G.p.mode === 'orbit' && Math.random() < 0.05) G.launch(); return G.p.mode === 'fly' && G.p.flyT > 0.18; }, null, { polling: 16, timeout: 8000 }).catch(() => {});
await p.evaluate(() => { document.querySelectorAll('.toast,#toast').forEach(t => t.remove()); });
await p.screenshot({ path: '/tmp/og-game.png' });
console.log('partie', JSON.stringify(best));
const img = 'data:image/png;base64,' + (await import('fs')).readFileSync('/tmp/og-game.png').toString('base64');
const icon = 'data:image/png;base64,' + (await import('fs')).readFileSync('public/icons/icon-192.png').toString('base64');
const q = await b.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
await q.setContent(`<!doctype html><html><head><link href="https://fonts.googleapis.com/css2?family=Fredoka:wght@500;600;700&display=swap" rel="stylesheet"><style>
body{margin:0;width:1200px;height:630px;overflow:hidden;font-family:Fredoka,sans-serif;color:#fff;
background:radial-gradient(900px 600px at 25% 30%,#4b2a8a 0%,#24154f 45%,#120a2b 100%)}
.st{position:absolute;border-radius:50%;background:#fff}
.l{position:absolute;left:80px;top:120px;width:620px}
.logo{display:flex;align-items:center;gap:22px}.logo img{width:96px;height:96px;border-radius:24px;box-shadow:0 0 40px rgba(255,200,120,.5)}
h1{font-size:104px;margin:0;font-weight:700;letter-spacing:-1px;background:linear-gradient(90deg,#fff3c4,#ffc46b);-webkit-background-clip:text;color:transparent}
p.t{font-size:42px;margin:34px 0 0;font-weight:600;line-height:1.15}
p.s{font-size:28px;margin:26px 0 0;color:#cbbdf5;font-weight:500}
.pill{display:inline-block;margin-top:34px;padding:12px 28px;border-radius:99px;background:linear-gradient(90deg,#ffd27a,#ff9f6b);color:#2a1546;font-size:28px;font-weight:700}
.ph{position:absolute;right:90px;top:34px;width:330px;height:714px;border-radius:44px;overflow:hidden;transform:rotate(6deg);box-shadow:0 30px 80px rgba(0,0,0,.6),0 0 0 8px #0c0720,0 0 0 10px #3a2a6a}
.ph img{width:100%;height:100%;object-fit:cover}
</style></head><body>
${Array.from({ length: 70 }, () => `<i class="st" style="left:${Math.random() * 1200}px;top:${Math.random() * 630}px;width:${1 + Math.random() * 2.5}px;height:${1 + Math.random() * 2.5}px;opacity:${0.2 + Math.random() * 0.7}"></i>`).join('')}
<div class="l"><div class="logo"><img src="${icon}"><h1>Orbiluce</h1></div>
<p class="t">Rallume le ciel,<br>une orbite à la fois.</p>
<p class="s">Une seule touche · Aventure, duels et guildes</p>
<span class="pill">Gratuit · joue dans ton navigateur</span></div>
<div class="ph"><img src="${img}"></div></body></html>`);
await q.waitForTimeout(1500);
await q.screenshot({ path: 'public/og.png' });
await b.close();
