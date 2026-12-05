// The SSK loading states: the busy indicator's timing rules, the loading
// screen's fallbacks, the 404 page and the logo rule. No browser, no network.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';

const root = new URL('../glove_builder/customiser/', import.meta.url);
const read = name => readFile(new URL(name, root), 'utf8');

function fakeHost() {
  const classes = new Set(), attrs = new Map(), children = [];
  return { children, attrs, classes,
    classList: { add: c => classes.add(c), remove: c => classes.delete(c), contains: c => classes.has(c) },
    setAttribute: (k, v) => attrs.set(k, v), removeAttribute: k => attrs.delete(k),
    querySelector: () => null, append: (...nodes) => children.push(...nodes) };
}
globalThis.document = { createElement: tag => ({ tag, attrs: {}, className: '', textContent: '',
  setAttribute(k, v) { this.attrs[k] = v; } }) };
const { busyRegion, SHOW_AFTER, MIN_SHOWN } = await import(new URL('ssk-loading.js', root));

test('busy markup: a hidden line and a role=status label, made once per host', () => {
  const host = fakeHost(), region = busyRegion(host, () => 'Bijwerken');
  assert.equal(busyRegion(host), region);
  assert.deepEqual(host.children.map(c => c.className), ['ssk-busy', 'ssk-busy-txt']);
  assert.equal(host.children[0].attrs['aria-hidden'], 'true');
  assert.equal(host.children[1].attrs.role, 'status');
  assert.ok(host.classes.has('ssk-busy-host'));
  assert.equal(host.children[1].textContent, '');
});

test('an indicator that is already up is taken over, not restarted', t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const host = fakeHost(); host.classes.add('is-busy');
  const region = busyRegion(host, () => 'Bijwerken'), end = region.begin();
  assert.equal(host.attrs.get('aria-busy'), 'true');
  t.mock.timers.tick(100); end();
  assert.equal(host.classes.has('is-busy'), true, 'its minimum time still holds');
  t.mock.timers.tick(MIN_SHOWN - 100);
  assert.equal(host.classes.has('is-busy'), false);
});

test('fast work never shows the indicator; aria-busy still covers the work itself', t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const host = fakeHost(), end = busyRegion(host, () => 'Bijwerken').begin();
  assert.equal(host.attrs.get('aria-busy'), 'true');
  t.mock.timers.tick(SHOW_AFTER - 1);
  assert.equal(host.classes.has('is-busy'), false);
  end();
  assert.equal(host.attrs.has('aria-busy'), false);
  t.mock.timers.tick(5000);
  assert.equal(host.classes.has('is-busy'), false);
  assert.equal(host.children[1].textContent, '');
});

test('slow work shows after the threshold and then stays its minimum time', t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const host = fakeHost(), end = busyRegion(host, () => 'Updating').begin();
  t.mock.timers.tick(SHOW_AFTER);
  assert.equal(host.classes.has('is-busy'), true);
  assert.equal(host.children[1].textContent, 'Updating');
  t.mock.timers.tick(50); end(); end();           // ends 50 ms after it appeared; ending twice is harmless
  assert.equal(host.attrs.has('aria-busy'), false);
  t.mock.timers.tick(MIN_SHOWN - 51);
  assert.equal(host.classes.has('is-busy'), true, 'still up just before the minimum');
  t.mock.timers.tick(1);
  assert.equal(host.classes.has('is-busy'), false);
  t.mock.timers.tick(200);
  assert.equal(host.children[1].textContent, '', 'no stale label for a screen reader');
});

test('quick work right after a hide does not leave the old label behind', t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const host = fakeHost(), region = busyRegion(host, () => 'Bijwerken');
  const end = region.begin();
  t.mock.timers.tick(SHOW_AFTER); t.mock.timers.tick(MIN_SHOWN);
  end(); t.mock.timers.tick(1);
  assert.equal(host.classes.has('is-busy'), false);
  assert.equal(host.children[1].textContent, 'Bijwerken', 'still there for the fade');
  region.begin()();                                // a fast piece of work during the fade
  t.mock.timers.tick(200);
  assert.equal(host.children[1].textContent, '');
  assert.equal(host.classes.has('is-busy'), false);
});

test('long work hides as soon as it ends', t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const host = fakeHost(), end = busyRegion(host, () => 'Bijwerken').begin();
  t.mock.timers.tick(SHOW_AFTER); t.mock.timers.tick(MIN_SHOWN + 1000);
  assert.equal(host.classes.has('is-busy'), true);
  end(); t.mock.timers.tick(1);
  assert.equal(host.classes.has('is-busy'), false);
});

test('overlapping work keeps one indicator up until the last piece ends', t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const host = fakeHost(), region = busyRegion(host, () => 'Bijwerken');
  const first = region.begin(), second = region.begin();
  t.mock.timers.tick(SHOW_AFTER); t.mock.timers.tick(MIN_SHOWN);
  first();
  assert.equal(host.classes.has('is-busy'), true);
  assert.equal(host.attrs.get('aria-busy'), 'true');
  second(); t.mock.timers.tick(1);
  assert.equal(host.classes.has('is-busy'), false);
  assert.equal(host.attrs.has('aria-busy'), false);
});

test('work that holds the thread: up at once, started only when it is on screen', async t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const frames = [];
  globalThis.requestAnimationFrame = fn => frames.push(fn);
  t.after(() => { delete globalThis.requestAnimationFrame; });
  const host = fakeHost();
  let end = null;
  busyRegion(host, () => 'Bijwerken').beginBlocking().then(fn => { end = fn; });
  assert.equal(host.classes.has('is-busy'), true, 'no threshold: nothing could be drawn once the work runs');
  assert.equal(host.attrs.get('aria-busy'), 'true');
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(end, null, 'the work waits for the frame that draws the indicator');
  frames.shift()(); t.mock.timers.tick(1);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(typeof end, 'function');
  t.mock.timers.tick(SHOW_AFTER);                  // the threshold timer must not fire a second show
  end();
  assert.equal(host.attrs.has('aria-busy'), false);
  assert.equal(host.classes.has('is-busy'), true);
  t.mock.timers.tick(MIN_SHOWN);
  assert.equal(host.classes.has('is-busy'), false);
});

test('set() is a plain on/off switch and during() follows a promise', async t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const host = fakeHost(), region = busyRegion(host, () => 'Bijwerken');
  region.set(true); region.set(true);
  assert.equal(host.attrs.get('aria-busy'), 'true');
  region.set(false);
  assert.equal(host.attrs.has('aria-busy'), false);
  region.set(false);
  let fail;
  const work = new Promise((_, reject) => { fail = reject; });
  assert.equal(region.during(work), work, 'the caller keeps its own promise');
  assert.equal(host.attrs.get('aria-busy'), 'true');
  fail(new Error('offline'));
  await assert.rejects(work);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(host.attrs.has('aria-busy'), false, 'failed work ends the indicator too');
});

test('loading screen is in the HTML before any script, with its fallbacks', async () => {
  const html = await read('index.html'), body = html.slice(html.indexOf('<body>'));
  const boot = body.indexOf('class="ssk-boot"');
  assert.ok(boot > 0 && boot < body.indexOf('<script'), 'the screen comes before the first script in the body');
  assert.match(body, /<div class="ssk-boot" id="ssk-boot" role="status" aria-live="polite">\s*<img class="ssk-boot-logo" src="ssk-logo\.svg" alt="SSK" width="132" height="28">\s*<div class="ssk-line" aria-hidden="true"><\/div>\s*<span class="ssk-boot-txt" id="ssk-boot-txt" data-en="Loading">Laden<\/span>/);
  assert.match(html, /<noscript><style>\.ssk-boot\{display:none\}<\/style><\/noscript>/);
  assert.match(body, /var timer = setTimeout\(function \(\) \{\s*lift\(\);[\s\S]*?\}, 12000\);/);
  assert.ok(html.indexOf('href="ssk-loading.css"') < html.indexOf('</head>'));
  assert.match(body, /<section class="stage ssk-busy-host" id="stage">\s*<i class="ssk-busy" aria-hidden="true"><\/i><span class="ssk-busy-txt" role="status"><\/span>/);
});

test('the app lifts the loading screen on success and on its own load error', async () => {
  const app = await read('app.js');
  const failure = app.slice(app.lastIndexOf("console.error('Glove initialization failed'"));
  assert.match(failure, /t\('loadError'\)[\s\S]*appFailed = true; stageState\(\);/);
  assert.match(app, /draw\(\); paint\(\);\n  appStarted = true; stageState\(\);/);
  assert.match(app, /if \(appFailed \|\| \(appStarted && !loading\)\) window\.__sskBoot\?\.lift\(\);/);
});

test('the SSK logo is the official file and nothing restyles it', async () => {
  // The official combination (dark mark, red letters) for a light ground,
  // byte for byte the brand file; design-assets/README.md has its provenance.
  const logo = await readFile(new URL('ssk-logo.svg', root));
  assert.equal(createHash('sha256').update(logo).digest('hex'), '3266290751ecbbb3ca64856b3842a7dcc6f2cc3f8d6ccba826d6bc377bb28c66');
  const css = await read('ssk-loading.css');
  const rules = [...css.matchAll(/([^{}]*\.ssk-boot-logo[^{}]*)\{([^}]*)\}/g)];
  assert.equal(rules.length, 1);
  assert.equal(rules[0][2].replace(/\s+/g, ' ').trim(), 'width: 132px; height: auto; display: block;');
  assert.doesNotMatch(css, /\.ssk-boot[^{]*\{[^}]*(filter|mix-blend|mask|clip-path)/);
  // the page it sits on is light: the app's page surface
  assert.match(css, /--ld-bg: var\(--surface-page\)/);
  assert.match(await read('ds/tokens/colors.css'), /--surface-page:var\(--chalk\)/);
});

test('reduced motion is respected and survives the 1 ms rule in app.css', async () => {
  const css = await read('ssk-loading.css');
  const block = css.slice(css.indexOf('@media (prefers-reduced-motion: reduce)'));
  assert.match(block, /\.ssk-line::after, \.ssk-busy-host\.is-busy > \.ssk-busy::after \{\s*animation: ssk-pulse 1\.6s ease-in-out infinite; transform: none;\s*animation-duration: 1\.6s !important;/);
});

test('404 page: the shared words, links back into the builder, both languages', async () => {
  const html = await read('404.html');
  assert.match(html, /<span class="ssk-404-code" data-en="404 · Page not found">404 · Pagina niet gevonden<\/span>/);
  assert.match(html, /<h1 data-en="[^"]+">Foutbal\.<\/h1>/);
  assert.match(html, /Deze pagina bestaat niet of is verplaatst\. Geen punt: je staat zo weer op het veld\./);
  assert.match(html, /<a class="btn btn-primary" href="\.\/"/);
  const links = [...html.matchAll(/<a [^>]*href="([^"]+)"/g)].map(m => m[1]);
  assert.deepEqual(links, ['./', 'https://sskeurope.ccvshop.nl/']);
  const contract = await read('commerce-contract.js');
  assert.ok(contract.includes("origin:'https://sskeurope.ccvshop.nl'"), 'the only outside link is the shop the app already sends people to');
  assert.doesNotMatch(html, /<img|ssk-logo/);
  assert.match(html, /<base href="' \+ root \+ '">/);
});
