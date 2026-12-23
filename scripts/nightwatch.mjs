// Night watch: does everything a customer meets still work? Reads only; it saves no design and places no order.
//   node scripts/nightwatch.mjs            all checks, one after a retry, report to nightwatch-report.md, exit 1 on a failure
// The shop ties a visit to one internet address, so run this from a machine that keeps its address (GitHub Actions does).
import { writeFileSync, appendFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { catalog } from './export-catalog.mjs';
import { SHOP } from '../glove_builder/customiser/commerce-contract.js';
import { API_ENDPOINT, APP_ID } from '../glove_builder/customiser/commerce-config.js';
const { chromium } = createRequire(import.meta.url)('playwright');

const SITE = 'https://sskeurope.com', BUILDER = process.env.NIGHTWATCH_BUILDER || 'https://ssk-glove-configurator-da8db964.base44.app', PAGES = 'https://scottprins32-hub.github.io/ssk-glove-demo';
const need = (ok, why) => { if (!ok) throw Error(why); };
const get = async (url, opt = {}) => { const r = await fetch(url, { signal: AbortSignal.timeout(25000), ...opt }); need(r.ok, `${url} geeft ${r.status}`); return r; };
const json = async url => { const r = await get(url); need(/json/.test(r.headers.get('content-type') || ''), `${url} is geen gegevensbestand maar ${r.headers.get('content-type')}`); return r.json(); };
const browser = await chromium.launch();
async function page(run, opt = {}) {
  const c = await browser.newContext({ viewport: { width: 1360, height: 900 }, locale: 'nl-NL', reducedMotion: 'reduce', ...opt }), p = await c.newPage(), errors = [];
  p.on('pageerror', e => errors.push(e.message)); p.setDefaultTimeout(30000);
  try { return await run(p, errors); } finally { await c.close(); }
}
const site = (path, ok) => () => page(async (p, errors) => {
  const r = await p.goto(SITE + path, { waitUntil: 'load', timeout: 45000 }); need(r.ok(), `antwoord ${r.status()}`);
  await p.waitForFunction(ok, null, { timeout: 30000 }).catch(() => { throw Error('de inhoud verschijnt niet'); });
  need(!errors.length, 'scriptfout: ' + errors[0]);
});
const builder = (url, opt) => () => page(async (p, errors) => {
  await p.goto(url + '/?lang=nl', { waitUntil: 'load', timeout: 45000 });
  await p.waitForFunction(() => document.getElementById('glove')?.classList.contains('is-ready')).catch(() => { throw Error('de handschoen verschijnt niet'); });
  await p.evaluate(() => { localStorage.setItem('ssk-coached', '1'); document.querySelector('.coach')?.remove(); });
  for (const view of ['back', 'palm', 'thumb', 'pinky']) {
    await p.evaluate(v => document.querySelector(`#stageview button[data-view="${v}"]`).click(), view);
    await p.waitForFunction(() => { const c = document.getElementById('glove'); if (!c || c.hasAttribute('aria-busy')) return false;
      const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 400) if (d[i]) n++; return n > d.length / 400 * .15; }).catch(() => { throw Error(`de ${view}-kant blijft leeg`); });
  }
  need(!errors.length, 'scriptfout: ' + errors[0]);
}, opt);

// Every web on the palm, straight from a link. Asked for twice: the host may hand out other bytes once a file is in its cache.
const palms = async () => {
  const webs = catalog().webs, todo = [...webs, ...webs], bad = new Set();
  await Promise.all([1, 2, 3, 4].map(async () => { for (let w; (w = todo.shift());) await page(async (p, errors) => {
    const design = Buffer.from(JSON.stringify({ schemaVersion: 1, colors: {}, bullet: 7, webType: w.id, size: w.sizes[0], view: 'palm', lang: 'nl' })).toString('base64');
    await p.goto(`${BUILDER}/?lang=nl&step=4#${design}`, { waitUntil: 'load', timeout: 45000 });
    const ok = await p.waitForFunction(() => { const c = document.getElementById('glove'), b = document.querySelector('#stageview button[data-view="palm"]');
      if (!c?.classList.contains('is-ready') || c.hasAttribute('aria-busy') || !b?.classList.contains('is-on')) return false;
      if (document.querySelector('#option-retry:not([hidden])')) return true;
      const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 400) if (d[i]) n++; return n > d.length / 400 * .15; }, null, { timeout: 20000 }).then(() => true, () => false);
    if (!ok || errors.length || await p.locator('#option-retry:not([hidden])').count()) bad.add(w.id);
  }); }));
  need(!bad.size, 'laadt niet voor ' + [...bad].join(', '));
};

const checks = {
  'Website: homepage': site('/', () => document.querySelectorAll('main a[href]').length > 20),
  'Website: handschoenen': site('/handschoenen/', () => document.querySelectorAll('#pgrid a').length > 7),
  'Website: productpagina': site('/product/?p=SSK-Custom-Glove', () => /374,95/.test(document.body.innerText)),
  'Website: Glove Customizer-pagina': site('/customizer/', () => document.querySelectorAll('.czp-pos').length === 4),
  'Website: link naar de configurator': async () => { const r = await get(SITE + '/ontwerp/handschoen/'); need(r.url.startsWith(BUILDER), 'komt uit op ' + r.url); },
  'Configurator: vier kanten (desktop)': builder(BUILDER),
  'Configurator: vier kanten (telefoon)': builder(BUILDER, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }),
  'Configurator: reservekopie op GitHub': builder(PAGES),
  'Configurator: palm van elke web': palms,
  'Configurator: gegevensbestanden': async () => { for (const v of ['glove', 'palm', 'thumb', 'pinky']) need((await json(`${BUILDER}/assets/${v}-data.json`)).assets, v + ' is onvolledig'); },
  // Every address in the central file store starts with the hash of its file. Forty others every night.
  'Configurator: afbeeldingen in de centrale opslag': async () => {
    const urls = new Set(); for (const v of ['glove', 'palm', 'thumb', 'pinky']) for (const u of Object.values((await json(`${BUILDER}/assets/${v}-data.json`)).assets)) if (/^https:.*\/handschoen\//.test(u)) urls.add(u);
    need(urls.size, 'de configurator verwijst niet naar de centrale opslag');
    const all = [...urls].sort(), day = Math.floor(Date.now() / 864e5), some = all.length > 40 ? Array.from({ length: 40 }, (_, i) => all[(day * 40 + i) % all.length]) : all;
    const bad = (await Promise.all(some.map(async u => { try { const r = await get(u, { headers: { Origin: BUILDER } }), hash = createHash('sha256').update(Buffer.from(await r.arrayBuffer())).digest('hex'); return u.includes('/' + hash.slice(0, 16) + '/') && r.headers.get('access-control-allow-origin') === '*' ? null : u; } catch { return u; } }))).filter(Boolean);
    need(!bad.length, `${bad.length} van ${some.length} laden niet of zijn veranderd; kijk bij Bunny of er tegoed is, daarna scripts/host_artwork.py --check. Bijvoorbeeld ${bad[0]}`);
  },
  'Catalogus: live gelijk aan de code': async () => { const mine = JSON.stringify(catalog()); for (const u of [BUILDER, PAGES]) need(JSON.stringify(await json(u + '/catalog.json')) === mine, `${u} toont een andere versie; publiceer de configurator opnieuw`); },
  'Kassa: bestelfunctie staat aan': async () => {
    const r = await (await get(API_ENDPOINT, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-App-Id': APP_ID, Origin: BUILDER }, body: '{"action":"config"}' })).json();
    need(r.connected, 'geen verbinding met CCV'); need(r.checkoutEnabled, 'afrekenen staat uit'); need(r.pricing.base === catalog().price.base * 100, `prijs ${r.pricing.base / 100} wijkt af`);
  },
  // The shop's own button, in a basket of this visit alone. A product that cannot be ordered leaves the basket empty.
  'Kassa: handschoen blijft in de winkelwagen': () => page(async p => {
    await p.goto(`${SHOP.productUrl}#nachtwacht`, { waitUntil: 'load', timeout: 45000 });   // the # keeps the shop from forwarding to the website
    const button = p.locator('.page__product__button .hook__product-order'); need(await button.count(), 'het product heeft geen bestelknop: zet het in CCV op bestelbaar');
    await button.first().evaluate(b => b.click()); await p.waitForTimeout(3500);
    await p.goto(`${SHOP.origin}/website/index.php?Show=WebShopBasket`, { waitUntil: 'load' });
    const text = await p.evaluate(() => document.body.innerText); need(text.includes(SHOP.productName), 'de winkelwagen is leeg'); need(text.includes('374,95') || !(catalog().price.base === 374.95), 'de prijs in de winkelwagen wijkt af');
    await p.goto(`${SHOP.origin}/website/index.php?Show=WebShopOneStepCheckout`, { waitUntil: 'load' }); await p.waitForTimeout(1500);
    need(/Betaalmethode/.test(await p.evaluate(() => document.body.innerText)), 'de afrekenpagina toont geen betaalmethodes');
  })
};

const only = process.argv[2], rows = [], todo = Object.entries(checks).filter(([n]) => !only || n.toLowerCase().includes(only.toLowerCase()));
async function work() {
  for (let job; (job = todo.shift());) {
    const [name, run] = job, start = Date.now(); let why = '';
    for (let go = 0; go < 2; go++) { try { await run(); why = ''; break; } catch (e) { why = String(e.message || e).split('\n')[0].slice(0, 220); if (!go) await new Promise(r => setTimeout(r, 4000)); } }   // a hiccup is not a fault
    rows.push({ name, why, s: ((Date.now() - start) / 1000).toFixed(0) }); console.log(`${why ? 'FOUT' : 'ok  '} ${name}${why ? ': ' + why : ''}`);
  }
}
await Promise.all([work(), work(), work(), work()]); await browser.close();
const bad = rows.filter(r => r.why);
const report = `${bad.length ? `**${bad.length} van de ${rows.length} controles mislukt**` : `Alle ${rows.length} controles geslaagd`} (${new Date().toLocaleString('nl-NL', { timeZone: 'Europe/Amsterdam' })})\n\n`
  + rows.sort((a, b) => !!b.why - !!a.why || a.name.localeCompare(b.name)).map(r => `- ${r.why ? '❌' : '✅'} ${r.name}${r.why ? ` — ${r.why}` : ''}`).join('\n') + '\n';
writeFileSync('nightwatch-report.md', report); if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, report);
process.exit(bad.length ? 1 : 0);
