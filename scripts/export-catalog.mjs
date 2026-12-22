// One catalogue for every page that talks about the glove.
// Writes glove_builder/customiser/catalog.json from the builder's own catalogue, palettes and prices. The SSK website
// and its Base44 copy read that file, so a new web, colour or price is changed here and nowhere else.
//   node scripts/export-catalog.mjs          write it
//   node scripts/export-catalog.mjs --check  fail when the committed file is out of date
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { HANDS, SIZES, POSITIONS, PADS, WEBS, EMB_FONTS, FLAGS, COLOUR_ORDER, UNCONFIRMED_BULLETS } from '../glove_builder/customiser/glove-catalog.js';
import { PRICE_CENTS } from '../glove_builder/customiser/commerce-pricing.js';

const dir = new URL('../glove_builder/customiser/', import.meta.url);
const data = JSON.parse(readFileSync(new URL('assets/glove-data.json', dir), 'utf8'));
const slug = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const names = o => ({ nl: o.nl, en: o.en });
const palette = key => data.palettes[key].map(([code, name, hex]) => ({ code, name, hex }));

export function catalog() {
  return {
    schema: 1,
    price: { currency: 'EUR', base: PRICE_CENTS.base / 100, flag: PRICE_CENTS.flag / 100 },
    parts: COLOUR_ORDER.length - 1,          // the pad colour is only there with a pad
    views: 4,
    hands: HANDS.map(h => ({ id: h.id, ...names(h) })),
    sizes: SIZES,
    positions: POSITIONS.map(p => ({ id: p.id, ...names(p), sizes: p.sizes })),
    pads: PADS.map(p => ({ id: p.id, ...names(p) })),
    webs: WEBS.map(w => ({ id: w.id, name: w.id.replace(/-Web$/, ''), slug: slug(w.id.replace(/-Web$/, '')), sizes: w.sizes })),
    colours: { leather: palette('leather'), lace: palette('lace'), stitching: palette('stitching') },
    logos: data.bullets.filter(b => b.active !== false && !UNCONFIRMED_BULLETS.includes(b.name)).map(b => ({ name: b.name, slug: slug(b.name) })),
    fonts: EMB_FONTS.map(f => f.id),
    flags: FLAGS.filter(f => f.art).map(f => ({ id: f.id, ...names(f), slug: f.art.replace(/^.*\/|\.svg$/g, '').replaceAll('_', '-') }))
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const file = new URL('catalog.json', dir), text = JSON.stringify(catalog(), null, 1) + '\n';
  if (process.argv.includes('--check')) {
    let old = ''; try { old = readFileSync(file, 'utf8'); } catch {}
    if (old !== text) { console.error('catalog.json is out of date: run  node scripts/export-catalog.mjs'); process.exit(1); }
    console.log('catalog.json is up to date');
  } else { writeFileSync(file, text); console.log('wrote catalog.json'); }
}
