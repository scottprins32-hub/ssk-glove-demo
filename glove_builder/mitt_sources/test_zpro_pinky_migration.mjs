import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {createContext, runInContext} from 'node:vm';

const file = name => readFileSync(new URL('../customiser/mitt-studio/' + name, import.meta.url), 'utf8');
const env = createContext({atob});
for (const name of ['first-mitt-traces-v8.js', 'upgrade-traces.js']) runInContext(file(name), env);
const defaults = JSON.parse(file('traces.json')).shapes.filter(s=>s.view!=='first-base-1225-back').filter(s=>s.view!=='first-base-1300-back').filter(shape=>shape.view!=='first-base-1250-back').filter(shape=>!['catcher-ii-thumb-photo','catcher-3300-back','catcher-3350-back','catcher-3300-palm'].includes(shape.view) &&
    !(['first-base-back','first-base-thumb','first-base-pinky'].includes(shape.view)&&['back1','back2','back3'].includes(shape.cat)));
const oldCords = runInContext('zproOriginalPinkyCords', env);
const oldHoles = runInContext('zproOriginalPinkyOpenings', env);
const outline = defaults.find(s => s.view === 'first-base-pinky' && s.cat === 'outline');
const isCord = s => s.view === outline.view && s.cat === 'laces';
const current = (shapes, version = 15) => structuredClone(env.mittShapesFromSave({shapes, mittVersion:version}, defaults));

test('untouched older cords upgrade while a hand-adjusted opening keeps every point', () => {
  const opening = structuredClone(oldHoles[0]);
  opening.pts[0][0] += 3;
  const shapes = current([outline, ...oldCords, opening, oldHoles[1]]);
  assert.deepEqual(shapes.filter(isCord), defaults.filter(isCord));
  assert.deepEqual(shapes.filter(s => s.cat === 'opening'), [opening]);
});

test('modified legacy groups keep original geometry and remain on the old plate after the last removal', () => {
  const cords = structuredClone(oldCords);
  cords[0].name = 'Eigen veter';
  cords[1].pts[0][0] += 4;
  const saved = current([outline, ...cords, ...oldHoles]);
  assert.deepEqual(saved.filter(isCord).map(({legacyZProCord, ...s}) => s), cords);
  const empty = current([outline, ...oldHoles]);
  assert.equal(empty.filter(isCord).length, 0);
  assert.equal(empty.find(s => s.cat === 'outline').legacyZProCord, true);
  assert.deepEqual(current(saved.filter(s => !isCord(s)), 16), empty);
});
