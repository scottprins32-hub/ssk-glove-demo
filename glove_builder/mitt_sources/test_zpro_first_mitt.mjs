import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {createContext,runInContext} from 'node:vm';

const load=name=>readFileSync(new URL('../customiser/mitt-studio/'+name,import.meta.url),'utf8');
const env=createContext({atob});
for(const file of ['first-mitt-traces-v8.js','upgrade-traces.js'])runInContext(load(file),env);
const defaults=JSON.parse(load('traces.json')).shapes.filter(shape=>!['catcher-ii-thumb-photo','catcher-3300-back','catcher-3350-back','catcher-3300-palm'].includes(shape.view) &&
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
