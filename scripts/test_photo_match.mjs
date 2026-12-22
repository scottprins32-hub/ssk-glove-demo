import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs';
import { mainColours, propose, starterFrom, nearest, lab } from '../glove_builder/customiser/photo-match.js';
import { PALETTE_OF, COLOUR_ORDER } from '../glove_builder/customiser/glove-catalog.js';
import { catalog } from './export-catalog.mjs';
const { palettes } = JSON.parse(readFileSync(new URL('../glove_builder/customiser/assets/glove-data.json', import.meta.url)));
const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
// A drawn "glove": leather with uneven light, a lace grid and a small logo, on a background (or cut out).
function picture(leather, lace, logo, ground, w = 120, h = 120) {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4, inside = Math.hypot(x - 60, y - 60) < 52; let c = ground && rgb(ground), light = 1;
    if (inside) { c = rgb(x % 14 < 3 ? lace : Math.hypot(x - 60, y - 85) < 11 ? logo : leather); light = .8 + .35 * (x / w); }
    if (!c) continue;
    for (let k = 0; k < 3; k++) data[i + k] = c[k] * light; data[i + 3] = 255;
  }
  return { data, width: w, height: h };
}
const hex = code => palettes.leather.find(c => c[0] === code)[2];

test('every leather colour is recognised as itself', () => { for (const c of palettes.leather) assert.equal(nearest(lab(...rgb(c[2])), palettes.leather).colour[0], c[0]); });
for (const [name, a, b, c, ground] of [['navy and columbia on white', '70', '65', '32', '#FFFFFF'], ['black and yellow tan, cut out', '90', '45', '10', null], ['orange and navy on grey', '35', '70', '10', '#9A9A9A'], ['royal and white on grass', '60', '10', '45', '#4C7A3A']])
  test('leather and laces from a picture: ' + name, () => {
    const p = propose(mainColours(picture(hex(a), hex(b), hex(c), ground)), palettes);
    assert.equal(p.main.code, a); assert.equal(p.trim.code, b);
  });
test('a picture without anything in it proposes nothing', () => assert.equal(propose(mainColours({ data: new Uint8ClampedArray(400), width: 10, height: 10 }), palettes), null));
test('the proposal only uses colours a customer can order', () => {
  const st = starterFrom(propose(mainColours(picture(hex('52'), hex('49'), hex('25'), '#FFFFFF')), palettes), palettes);
  const codes = key => palettes[key].map(c => c[0]);
  for (const f of COLOUR_ORDER.filter(f => f !== 'pad_color')) assert.ok(codes(PALETTE_OF(f)).includes(st.colors[f === 'ring_emb' ? 'embroidery' : f] ?? st.colors._panels), f);
});
test('catalog.json is the catalogue', () => assert.deepEqual(JSON.parse(readFileSync(new URL('../glove_builder/customiser/catalog.json', import.meta.url))), JSON.parse(JSON.stringify(catalog()))));
