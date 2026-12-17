// Vignette 1200×630 de l'écran titre (galerie et aperçus de lien).
import { chromium } from 'playwright';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome' });
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
await page.goto('http://localhost:8080/index.html'); await page.waitForTimeout(1500);
await page.evaluate(() => { document.getElementById('bProfile').style.visibility = 'hidden'; });
await page.screenshot({ path: 'public/thumb.png' });
await browser.close();
