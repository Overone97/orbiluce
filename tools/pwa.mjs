// Vérifie le manifeste, l'enregistrement du service worker et le fonctionnement hors-ligne.
import { chromium } from 'playwright';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome' });
const ctx = await browser.newContext();
const page = await ctx.newPage();
await page.goto('http://localhost:8080/index.html');
await page.waitForFunction(() => navigator.serviceWorker.controller || navigator.serviceWorker.ready.then(() => true), null, { timeout: 10000 });
await page.waitForTimeout(1500);
const info = await page.evaluate(async () => {
  const reg = await navigator.serviceWorker.getRegistration();
  const m = await (await fetch('manifest.webmanifest')).json();
  return { sw: !!(reg && reg.active), manifest: m.name, icons: m.icons.length, display: m.display };
});
console.log('PWA', JSON.stringify(info));
await ctx.setOffline(true);
await page.reload(); await page.waitForTimeout(800);
const ok = await page.evaluate(() => !!(window.__orbiluce && document.getElementById('bPlay')));
console.log('Hors-ligne, rechargement OK :', ok);
await browser.close();
