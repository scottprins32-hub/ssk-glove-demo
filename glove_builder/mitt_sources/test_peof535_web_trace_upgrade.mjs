import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {createContext,runInContext} from 'node:vm';
const load=name=>readFileSync(new URL('../customiser/mitt-studio/'+name,import.meta.url),'utf8');
const env=createContext({atob});
for(const f of ['first-mitt-traces-v8.js','upgrade-traces.js'])runInContext(load(f),env);
const former=structuredClone(runInContext('originalCrossPalmThread',env));
const defaults=JSON.parse(load('traces.json')).shapes;
const named=s=>s.view===former.view&&s.name.startsWith('Web 2 · Stiksel ');
const newer=snapshot=>structuredClone(env.mittShapesFromSave(snapshot,defaults));

test('the original false lace becomes photographed thread only for an unmodified old trace',()=>{
  const edited=structuredClone(former);
  edited.pts[0][0]+=3;
  const unchanged={mittVersion:18,shapes:[former]};
  assert.deepEqual(newer(unchanged),defaults.filter(named));
  assert.deepEqual(newer({mittVersion:18,shapes:[edited]}),[edited]);
  assert.deepEqual(newer({mittVersion:18,shapes:[]}),[]);
  assert.deepEqual(newer({mittVersion:19,shapes:[former]}),[former]);
});
