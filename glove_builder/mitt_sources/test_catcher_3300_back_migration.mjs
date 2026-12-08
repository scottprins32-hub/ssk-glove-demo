import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {createContext,runInContext} from 'node:vm';

const read=name=>readFileSync(new URL('../customiser/mitt-studio/'+name,import.meta.url),'utf8');
const env=createContext({atob});
for(const name of ['first-mitt-traces-v8.js','upgrade-traces.js'])runInContext(read(name),env);
const defaults=JSON.parse(read('traces.json')).shapes;
const view='catcher-3300-back';
const rows=defaults.filter(row=>row.view===view);
const seam=row=>row.cat==='stitching';
const previous=rows.filter(row=>!row.dash&&row.cat!=='palm');
const palm=rows.filter(row=>row.cat==='palm');

function upgrade(shapes,mittVersion=41) {
  return structuredClone(env.mittShapesFromSave({mittVersion,viewOverrides:{[view]:shapes}},defaults))
    .filter(row=>row.view===view);
}

test('back stock inherits repaired stitching and the strip shares the palm field',()=>{
  assert.equal(palm.length,1);
  assert.deepEqual(upgrade(previous),rows);
});

test('older edited stitches and current deleted palm geometry survive reload',()=>{
  const edited=structuredClone(previous);
  const old=edited.find(seam);
  old.pts[0][0]+=3;
  edited.splice(edited.findLastIndex(seam),1);
  assert.deepEqual(upgrade(edited),[...edited,...palm]);
  const deleted=rows.filter(row=>row.cat!=='palm');
  assert.deepEqual(upgrade(deleted,42),deleted);
  assert.deepEqual(upgrade([]),[]);
});
