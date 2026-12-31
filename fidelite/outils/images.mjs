// Dessine les images de la carte Wallet et les range dans src/images.mjs. Demande Playwright et Pillow.
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT || 'playwright');
const racine = new URL('..', import.meta.url).pathname, d = mkdtempSync(tmpdir() + '/wallet-');
const logo = readFileSync(racine + 'public/logo.svg', 'utf8'), icone = readFileSync(racine + 'public/icone.svg', 'utf8');
const G = '<path fill="currentColor" d="M12 2.500s7 7.600 7 12.200a7 7 0 0 1-14 0C5 10.100 12 2.500 12 2.500z"/>';
const K = '<g fill="none" stroke="currentColor" stroke-width="2.200" stroke-linejoin="round"><path d="M4 11h16v9.500H4zM3 7h18v4H3zM12 7v13.500M12 7c-5 0-5-4.500-2.500-4.500S12 7 12 7s0-4.500 2.500-4.500S17 7 12 7z"/></g>';
const page = (w, h, c) => `<body style="margin:0;width:${w}px;height:${h}px;overflow:hidden">${c}</body>`;
const strip = n => page(375, 123, `<div style="width:375px;height:123px;background:linear-gradient(104deg,#000 38%,#4d0005 72%,#a8000a);display:flex;align-items:center;justify-content:center;gap:12px">${[0, 1, 2, 3, 4].map(i => `<div style="box-sizing:border-box;width:58px;height:58px;border-radius:50%;display:grid;place-items:center;border:3px solid ${i < n ? '#fff' : 'rgba(255,255,255,.55)'};background:${i < n ? '#eb0410' : 'rgba(0,0,0,.55)'};color:${i < n ? '#fff' : 'rgba(255,255,255,.7)'}"><svg viewBox="0 0 24 24" width="30" height="30">${i === 4 ? K : G}</svg></div>`).join('')}</div>`);
const b = await chromium.launch(), noms = [];
for (const s of [1, 2, 3]) {
  const p = await (await b.newContext({ deviceScaleFactor: s })).newPage(), x = s > 1 ? `@${s}x` : '';
  const f = async (n, w, h, c, clair) => { await p.setViewportSize({ width: w, height: h }); await p.setContent(page(w, h, '') && c); await p.screenshot({ path: `${d}/${n}${x}.png`, omitBackground: clair }); noms.push(n + x); };
  await f('icon', 29, 29, page(29, 29, '<style>body{background:#000}</style>' + icone.replace('<svg', '<svg style="display:block;width:29px;height:29px"')));
  await f('logo', 150, 38, page(150, 38, logo.replace('<svg', '<svg style="display:block;margin:3px 0;width:147px;height:32px"')), true);
  for (let n = 0; n < 6; n++) await f(`strip-${n}`, 375, 123, strip(n));
}
await b.close();
execFileSync('python3', ['-I', '-c', `import sys,glob
from PIL import Image
for f in glob.glob(sys.argv[1]+'/strip*.png'):
    Image.open(f).convert('RGB').quantize(128,dither=Image.Dither.FLOYDSTEINBERG).save(f,optimize=True)`, d]);
writeFileSync(racine + 'src/images.mjs', '// Fait par outils/images.mjs, ne pas modifier à la main.\nexport const IMAGES = {\n' + noms.map(n => `  '${n}': '${readFileSync(`${d}/${n}.png`).toString('base64')}',`).join('\n') + '\n};\n');
console.log(d, noms.length);
