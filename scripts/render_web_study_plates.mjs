// The first picture of each study web on the thumb side, the palm and the back, drawn by the page itself.
//
// web-studies shows a stored picture until a colour is chosen, and draws the
// glove live after that. The stored picture has to be what the live drawing
// gives for the default colours, or the glove jumps on the first colour
// change. This asks the page for exactly that drawing and stores it.
//
//   NODE_PATH=<dir holding playwright> node scripts/render_web_study_plates.mjs [thumb|palm|back] [web...]
// Writes <web>-<side>.png beside the stored .webp pictures; convert those to lossless WebP to replace them.
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
import { fileURLToPath } from 'node:url'; import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '../glove_builder/customiser');
const SIDES = ['thumb', 'palm', 'back'];
const named = process.argv.slice(2);
const sides = named.filter(a => SIDES.includes(a)).length ? named.filter(a => SIDES.includes(a)) : SIDES;
const webs = named.filter(a => !SIDES.includes(a)).length ? named.filter(a => !SIDES.includes(a)) : ['basket', 'sms', 'sasaki-1', 'sasaki-2'];
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg' };
const SKIP = /if\(!native\|\|body==='20'[^;]*\)return;/;      // the page's "defaults are already on screen" shortcut
const server = http.createServer((req, res) => {
  const rel = decodeURIComponent(new URL(req.url, 'http://x').pathname), file = path.join(ROOT, rel);
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
  if (rel === '/web-studies/studio.js') {
    const source = fs.readFileSync(file, 'utf8');
    if (!SKIP.test(source)) throw new Error('studio.js no longer has the shortcut this script switches off');
    res.end(source.replace(SKIP, 'if(!native)return;'));
  } else fs.createReadStream(file).pipe(res);
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const browser = await chromium.launch(), page = await browser.newPage();
for (const side of sides) for (const web of webs) {
  await page.goto(`http://127.0.0.1:${server.address().port}/web-studies.html?web=${web}&view=${side}`, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => !document.getElementById('render').hidden, null, { timeout: 60000 });
  const png = await page.evaluate(() => document.getElementById('render').toDataURL('image/png'));
  fs.writeFileSync(path.join(ROOT, 'web-studies', `${web}-${side}.png`), Buffer.from(png.split(',')[1], 'base64'));
  console.log('drew', web, side);
}
await browser.close(); server.close();
