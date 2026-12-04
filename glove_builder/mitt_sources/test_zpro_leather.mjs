import assert from 'node:assert/strict';
import test from 'node:test';
import {leatherPalette, shadeLeather} from '../customiser/mitt-studio/zpro-leather.js';

function sample(colour, field, points) {
  const palette = leatherPalette(colour);
  return points.map(([diffuse, grain]) => shadeLeather(palette, [diffuse, grain, field], 0));
}

test('white leather keeps separate shadow, grain and embossed highlight on the black donor palm', () => {
  const [shadow, medium, stamp, glint] = sample([242, 240, 234], 128, [
    [138, 123], [165, 128], [182, 150], [182, 210],
  ]);
  assert.ok(medium[1] - shadow[1] > 45);
  assert.ok(stamp[1] - medium[1] > 4);
  assert.ok(glint[1] > stamp[1] && Math.max(...glint) < 255);
});

test('both donor dyes share the neutral level of the selected dye and keep their grain', () => {
  for (const rgb of [[37,43,63], [163,30,49], [229,215,171], [37,35,35], [242,240,234], [0,0,0]]) {
    const levels = [[160,108], [160,128], [160,148]];
    const camel = sample(rgb, 0, levels);
    const black = sample(rgb, 128, levels);
    assert.deepEqual(camel[1], black[1]);
    for (const dye of [camel, black]) {
      assert.ok(dye.every(pixel => pixel.every(Number.isFinite)));
      assert.ok(dye[2][1] > dye[0][1]);
    }
  }
});
