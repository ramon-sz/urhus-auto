// Essai sur l'ordinateur : npm run essai, puis http://localhost:8150. Données en mémoire, faux Apple, code « essai-urhus ».
import http from 'node:http';
import { readFileSync, existsSync } from 'node:fs';
import { creer } from '../src/app.mjs';
import { memoire } from '../src/store.mjs';
import { fauxApple } from '../test/faux-apple.mjs';
const port = +(process.env.PORT || 8150), base = `http://localhost:${port}`, db = memoire(), A = fauxApple(), e = await A.envois();
const T = { html: 'text/html; charset=utf-8', css: 'text/css', js: 'text/javascript', svg: 'image/svg+xml', png: 'image/png', woff2: 'font/woff2' };
const csp = readFileSync(new URL('../netlify.toml', import.meta.url), 'utf8').match(/Content-Security-Policy = "(.*)"/)[1];
http.createServer(async (q, r) => {
  const u = new URL(q.url, base);
  if (u.pathname.startsWith('/api/')) {
    const c = []; for await (const x of q) c.push(x);
    if (u.pathname === '/api/essai-apple') { r.end(A.delivrer(Buffer.concat(c).toString())); return; }
    const app = await creer({ db, env: { ADMIN_CODE: 'essai-urhus', BASE_URL: base }, push: { hote: e.hote, ca: A.ca }, telecharger: A.telecharger });
    const s = await app.fetch(new Request(u, { method: q.method, headers: q.headers, body: ['GET', 'HEAD'].includes(q.method) ? undefined : Buffer.concat(c) }));
    r.writeHead(s.status, Object.fromEntries(s.headers)); r.end(Buffer.from(await s.arrayBuffer())); return;
  }
  let f = u.pathname === '/' ? '/index.html' : u.pathname; if (!/\.\w+$/.test(f)) f += '.html';
  const p = new URL('../public' + f, import.meta.url);
  if (!existsSync(p)) { r.writeHead(404); r.end(); return; }
  r.writeHead(200, { 'content-type': T[f.split('.').pop()], 'content-security-policy': csp }); r.end(readFileSync(p));
}).listen(port, () => console.log(base));
