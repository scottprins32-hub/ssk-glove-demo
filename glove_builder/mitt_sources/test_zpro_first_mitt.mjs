import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {createContext,runInContext} from 'node:vm';

const load=name=>readFileSync(new URL('../customiser/mitt-studio/'+name,import.meta.url),'utf8');
const env=createContext({atob});
for(const file of ['first-mitt-traces-v8.js','upgrade-traces.js'])runInContext(load(file),env);
const defaults=JSON.parse(load('traces.json')).shapes.filter(s=>s.view!=='first-base-1225-back').filter(s=>s.view!=='first-base-1300-back').filter(shape=>!['catcher-ii-thumb-photo','catcher-3300-back','catcher-3350-back','catcher-3300-palm'].includes(shape.view) &&
    !(['first-base-back','first-base-thumb','first-base-pinky'].includes(shape.view)&&['back1','back2','back3'].includes(shape.cat)));
const fitted=s=>s.view.startsWith('first-base-fit-');
const upgrade=snapshot=>structuredClone(env.mittShapesFromSave(snapshot,defaults));

test('adding the photo study leaves older moved, renamed and deleted cutouts intact',()=>{
  const edited=structuredClone(defaults.filter(s=>!fitted(s)));
  const target=edited.find(s=>s.view==='first-base-standard-thumb');
  target.name='Mijn wijziging';target.pts[0][1]+=4;
  const previous=edited.filter(s=>s.view!=='first-base-standard-back'||s.cat!=='laces');
  const current=upgrade({mittVersion:17,shapes:previous});
  assert.deepEqual(current.filter(s=>!fitted(s)),previous);
  assert.deepEqual(current.filter(fitted),defaults.filter(fitted));
});

test('a saved removal of every experimental thumb trace stays removed after reopening',()=>{
  const edited=defaults.filter(s=>s.view!=='first-base-fit-thumb');
  assert.deepEqual(upgrade({mittVersion:18,shapes:edited}),edited);
});

test('the regular First Mitt Web prefers the photographic fit until its own trace is edited',()=>{
  const standard='first-base-standard-back';
  const fit='first-base-fit-back';
  assert.equal(env.preferredFirstMittMount(standard,null,defaults),fit);
  assert.equal(env.preferredFirstMittMount(standard,defaults,defaults),fit);
  assert.equal(env.preferredFirstMittMount(fit,defaults,defaults),fit);
  const own=structuredClone(defaults);
  own.find(s=>s.view===standard).pts[0][0]+=3;
  assert.equal(env.preferredFirstMittMount(standard,own,defaults),standard);
  assert.equal(env.preferredFirstMittMount(standard,own.filter(s=>s.view!==standard),defaults),standard);
});

test('refitted edges upgrade untouched points and retain the reference for edited geometry',()=>{
  const [view,category]=['first-base-fit-back','body'];
  const old=structuredClone(runInContext(
    'originalContours(firstMittMountHistory("first-base-fit-back","body"))',env
  )).map(shape=>({...shape,view,cat:category}));
  const isReturn=shape=>shape.view===view&&shape.cat===category;
  const fresh=upgrade({mittVersion:31,shapes:old});
  assert.deepEqual(fresh.filter(isReturn),defaults.filter(isReturn));
  old[0].pts[0][1]+=4;
  const saved=upgrade({mittVersion:31,shapes:old});
  assert.deepEqual(saved.filter(isReturn),old.map(shape=>({...shape,legacyFirstMittMount:category})));
  assert.deepEqual(upgrade({mittVersion:32,shapes:saved}),saved);
});
