import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {createContext, runInContext} from 'node:vm';

const read = name => readFileSync(new URL('../customiser/mitt-studio/' + name, import.meta.url), 'utf8');
const env = createContext({atob});
for (const name of ['first-mitt-traces-v8.js', 'upgrade-traces.js']) runInContext(read(name), env);
const photo = 'catcher-3350-back';
const defaults = JSON.parse(read('traces.json')).shapes.filter(s=>s.view!=='first-base-1225-back').filter(s=>s.view!=='first-base-1300-back');
const group = (shapes, category) => shapes.filter(shape => shape.view === photo && shape.cat === category);
const historical = category => structuredClone(runInContext(
  'originalContours(catcher3350TraceHistory(' + JSON.stringify(category) + '))', env
)).map(shape=>({...shape, view:photo, cat:category}));
const upgrade = (shapes, mittVersion = 29) =>
  structuredClone(env.mittShapesFromSave({shapes,mittVersion}, defaults));

test('untouched photographed lace and stitch groups load the refined shapes', () => {
  const shapes = upgrade([...historical('laces'), ...historical('stitching')]);
  assert.deepEqual(group(shapes,'laces'),group(defaults,'laces'));
  assert.deepEqual(group(shapes,'stitching'),group(defaults,'stitching'));
  assert.deepEqual(group(shapes,'web_recess'),group(defaults,'web_recess'));
});

test('authored points and intentional deletions on the old SE-CM-3350 survive the upgrade', () => {
  const old = historical('laces');
  old[0].pts[0][0] += 4;
  old[0].name = 'Eigen veter';
  old.pop();
  const other = defaults.find(shape => shape.view === 'first-base-pinky' && shape.cat === 'laces');
  const shapes = upgrade([...old, other]);
  assert.deepEqual(group(shapes,'laces'),old.map(shape=>({...shape,legacyCatcher3350:true})));
  assert.equal(group(shapes,'stitching').length,0);
  assert.deepEqual(shapes.find(shape=>shape.view===other.view),other);
  const withoutRecess = shapes.filter(shape=>shape.cat!=='web_recess');
  assert.deepEqual(upgrade(withoutRecess,30),withoutRecess);
});

test('version 30 opens the separated cords while keeping an older authored lace', () => {
  const prior = structuredClone(runInContext(
    'originalContours(catcher3350TraceHistory("laces",30))', env
  )).map(shape=>({...shape, view:photo, cat:'laces'}));
  const split = upgrade(prior,30);
  assert.deepEqual(group(split,'laces'),group(defaults,'laces'));
  assert(group(split,'laces').some(shape=>shape.name==='Losse webveter met knoop'&&shape.piece));

  prior[0].pts[0][1] += 3;
  const authored = upgrade(prior,30);
  assert.deepEqual(group(authored,'laces'),prior.map(shape=>({...shape,legacyCatcher3350:30})));
  assert.deepEqual(upgrade(authored,31),authored);
});
