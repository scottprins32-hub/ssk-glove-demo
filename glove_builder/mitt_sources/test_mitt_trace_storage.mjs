import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {createContext,runInContext} from 'node:vm';

const read = name=>readFileSync(new URL('../customiser/mitt-studio/'+name,import.meta.url),'utf8');
const env=createContext({atob});
for(const file of ['first-mitt-traces-v8.js','upgrade-traces.js'])runInContext(read(file),env);
const catalogue=JSON.parse(read('traces.json')).shapes;
const defaults=catalogue.filter(s=>s.view!=='first-base-1225-back');
const photo='first-base-1300-back';
const plain=value=>structuredClone(value);

test('current tracer stores only changed views and preserves an explicitly deleted view',()=>{
  const edited=plain(defaults.find(s=>s.view==='first-base-1250-back'&&s.cat==='laces'));
  const original=defaults.find(s=>s.view===edited.view&&s.name===edited.name);
  edited.pts[0][0]+=3;
  const shapes=defaults.filter(s=>s.view!==photo).map(s=>s===original?{...edited,id:42}:s);
  const packed=plain(env.packMittTrace(shapes,defaults));
  assert.deepEqual(Object.keys(packed.viewOverrides).sort(),[edited.view,photo].sort());
  assert.deepEqual(packed.viewOverrides[photo],[]);
  const loaded=plain(env.mittShapesFromSave(packed,defaults));
  assert.deepEqual(loaded.filter(s=>s.view===photo),[]);
  assert.deepEqual(loaded.find(s=>s.view===edited.view&&s.name===edited.name),edited);
  assert(JSON.stringify(packed).length<JSON.stringify(defaults).length*0.25);
});

test('older complete and authored partial snapshots retain their existing points and receive only the new photo',()=>{
  const outline=defaults.find(s=>s.view==='first-base-1250-back'&&s.cat==='outline');
  const authored={...outline,pts:outline.pts.map(([x,y])=>[x+3,y])};
  const upgraded=plain(env.mittShapesFromSave({mittVersion:38,shapes:[authored]},defaults));
  assert.deepEqual(upgraded.filter(s=>s.view!==photo),[authored]);
  assert.deepEqual(upgraded.filter(s=>s.view===photo),defaults.filter(s=>s.view===photo));
});

test('a v39 packed draft seeds the 1225 and preserves a deleted older view',()=>{
  const existing={mittVersion:39,viewOverrides:{'first-base-1300-back':[]}};
  const loaded=plain(env.mittShapesFromSave(existing,catalogue));
  assert.deepEqual(loaded.filter(row=>row.view==='first-base-1300-back'),[]);
  assert.deepEqual(loaded.filter(row=>row.view==='first-base-1225-back'),
    catalogue.filter(row=>row.view==='first-base-1225-back'));
});
