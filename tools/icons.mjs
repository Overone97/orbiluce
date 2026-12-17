// Génère les icônes PWA (PNG) en dessinant sur un canvas dans Chrome headless.
import { chromium } from 'playwright';
import { writeFileSync } from 'node:fs';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome' });
const page = await browser.newPage();
const draw = (size, maskable) => page.evaluate(([size, maskable]) => {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d'), u = size / 512;
  const bg = g.createLinearGradient(0, 0, 0, size); bg.addColorStop(0, '#1a1240'); bg.addColorStop(1, '#5a2f6e');
  g.fillStyle = bg;
  if (maskable) g.fillRect(0, 0, size, size);
  else { g.beginPath(); g.roundRect(0, 0, size, size, 112 * u); g.fill(); }
  const k = maskable ? 0.78 : 1, cx = size / 2, cy = size / 2;
  for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(255,255,255,${0.2 + Math.random() * 0.5})`; g.beginPath(); g.arc(Math.random() * size, Math.random() * size, (0.6 + Math.random() * 1.6) * u, 0, 7); g.fill(); }
  const glow = g.createRadialGradient(cx, cy, 0, cx, cy, 230 * u * k); glow.addColorStop(0, 'rgba(255,210,122,0.75)'); glow.addColorStop(0.35, 'rgba(255,160,110,0.25)'); glow.addColorStop(1, 'rgba(255,160,110,0)');
  g.fillStyle = glow; g.fillRect(0, 0, size, size);
  const body = g.createRadialGradient(cx, cy, 0, cx, cy, 92 * u * k); body.addColorStop(0, '#fff'); body.addColorStop(0.5, '#ffe7b0'); body.addColorStop(1, '#ffc66a');
  g.fillStyle = body; g.beginPath(); g.arc(cx, cy, 92 * u * k, 0, 7); g.fill();
  g.save(); g.translate(cx, cy); g.rotate(-0.35);
  g.strokeStyle = 'rgba(255,224,170,0.85)'; g.lineWidth = 10 * u * k; g.beginPath(); g.ellipse(0, 0, 190 * u * k, 62 * u * k, 0, Math.PI * 0.05, Math.PI * 0.95 + Math.PI); g.stroke();
  g.restore();
  const lx = cx + 160 * u * k * Math.cos(-0.35 - 0.5), ly = cy + 160 * u * k * Math.sin(-0.35 - 0.5) + 10 * u * k;
  const lg = g.createRadialGradient(lx, ly, 0, lx, ly, 80 * u * k); lg.addColorStop(0, 'rgba(255,140,80,0.9)'); lg.addColorStop(1, 'rgba(255,140,80,0)');
  g.fillStyle = lg; g.beginPath(); g.arc(lx, ly, 80 * u * k, 0, 7); g.fill();
  const lb = g.createRadialGradient(lx - 8 * u * k, ly - 10 * u * k, 2, lx, ly, 34 * u * k); lb.addColorStop(0, '#fff'); lb.addColorStop(0.6, '#ffd27a'); lb.addColorStop(1, '#ff7a3d');
  g.fillStyle = lb; g.beginPath(); g.arc(lx, ly, 34 * u * k, 0, 7); g.fill();
  g.fillStyle = '#1a1030';
  for (const s of [-1, 1]) { g.beginPath(); g.ellipse(lx + s * 11 * u * k + 4 * u * k, ly - 2 * u * k, 5 * u * k, 8 * u * k, 0, 0, 7); g.fill(); }
  return c.toDataURL('image/png').split(',')[1];
}, [size, maskable]);
for (const [name, size, m] of [['icon-192', 192, false], ['icon-180', 180, true], ['icon-512', 512, false], ['icon-maskable-512', 512, true]]) {
  writeFileSync(`public/icons/${name}.png`, Buffer.from(await draw(size, m), 'base64'));
}
await browser.close(); console.log('icônes générées');
