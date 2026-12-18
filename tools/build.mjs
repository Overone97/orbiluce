// Construit dist/ : un index.html autonome (CSS + JS inlinés) + fichiers PWA.
import { readFileSync, writeFileSync, readdirSync, mkdirSync, copyFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = join(root, 'src'), dist = join(root, 'dist');
const js = readdirSync(join(src, 'js')).filter(f => f.endsWith('.js')).sort()
  .map(f => `// ── ${f}\n` + readFileSync(join(src, 'js', f), 'utf8')).join('\n');
const css = readFileSync(join(src, 'style.css'), 'utf8');
const version = Date.now().toString(36);
// Garde-fou : le bundle doit compiler (attrape les doubles déclarations et autres erreurs précoces)
new vm.Script(`(() => {\n'use strict';\n${js}\n})();`, { filename: 'bundle.js' });
let html = readFileSync(join(src, 'index.html'), 'utf8')
  .replace('/*@@CSS@@*/', () => css)
  .replace('/*@@JS@@*/', () => `(() => {\n'use strict';\n${js}\n})();`);
mkdirSync(join(dist, 'icons'), { recursive: true });
writeFileSync(join(dist, 'index.html'), html);
mkdirSync(join(dist, 'vendor'), { recursive: true });
for (const f of ['manifest.webmanifest', 'thumb.png', 'og.png', 'confidentialite.html', 'vendor/supabase.js', 'vendor/supabase-LICENSE.txt']) copyFileSync(join(root, 'public', f), join(dist, f));
writeFileSync(join(dist, 'sw.js'), readFileSync(join(root, 'public', 'sw.js'), 'utf8').replace('@@VERSION@@', version));
const icons = join(root, 'public', 'icons');
if (existsSync(icons)) for (const f of readdirSync(icons)) copyFileSync(join(icons, f), join(dist, 'icons', f));
console.log(`dist/index.html ${(html.length / 1024).toFixed(1)} Ko · version ${version}`);
