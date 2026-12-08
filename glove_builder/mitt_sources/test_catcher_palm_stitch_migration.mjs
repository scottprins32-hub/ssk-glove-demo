import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {createContext,runInContext} from 'node:vm';

const read = name=>readFileSync(new URL('../customiser/mitt-studio/'+name,import.meta.url),'utf8');
const env=createContext({atob});
for(const name of ['first-mitt-traces-v8.js','upgrade-traces.js'])runInContext(read(name),env);
const defaults=JSON.parse(read('traces.json')).shapes;
const seam=s=>s.view==='catcher-3300-palm'&&s.cat==='stitching';
const photographed=defaults.filter(s=>seam(s)&&s.dash);
const current=defaults.filter(s=>seam(s)&&!s.dash);
const previous=[...current,...structuredClone(runInContext('retired3300PalmThread',env))]
  .sort((a,b)=>Number(a.name.split(' ').pop())-Number(b.name.split(' ').pop()));
function upgrade(shapes,mittVersion=40){
  return structuredClone(env.mittShapesFromSave({shapes,mittVersion},defaults));
}

test('older stock gets its photographed fibres; an authored or deleted group retains its own paths',()=>{
  assert(photographed.length>100);
  assert.deepEqual(upgrade(previous).filter(seam),[...current,...photographed]);
  const edited=structuredClone(previous);
  edited[0].pts[0][0]+=3;
  edited.splice(1,1);
  assert.deepEqual(upgrade(edited).filter(seam),edited);
  assert.deepEqual(upgrade([]).filter(seam),[]);
});

test('a later deletion of a recovered stitch stays deleted',()=>{
  const edited=[...previous,...photographed.slice(1)];
  assert.deepEqual(upgrade(edited,41).filter(seam),edited);
});
