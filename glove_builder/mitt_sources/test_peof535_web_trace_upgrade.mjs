import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {createContext,runInContext} from 'node:vm';
const load=name=>readFileSync(new URL('../customiser/mitt-studio/'+name,import.meta.url),'utf8');
const env=createContext({atob});
for(const f of ['first-mitt-traces-v8.js','upgrade-traces.js'])runInContext(load(f),env);
const former=structuredClone(runInContext('originalCrossPalmThread',env));
const defaults=JSON.parse(load('traces.json')).shapes.filter(s=>s.view!=='first-base-1225-back').filter(s=>s.view!=='first-base-1300-back').filter(shape=>shape.view!=='first-base-1250-back').filter(shape=>!['catcher-ii-thumb-photo','catcher-3300-back','catcher-3350-back','catcher-3300-palm'].includes(shape.view) &&
    !(['first-base-back','first-base-thumb','first-base-pinky'].includes(shape.view)&&['back1','back2','back3'].includes(shape.cat)));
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

test('thumb corner recovery replaces only the original false lace and respects an authored contour',()=>{
  const former=structuredClone(runInContext('originalCornerLace',env));
  const real=defaults.find(s=>s.view===former.view&&s.name==='Veters 1');
  const moved=structuredClone(former);
  moved.pts[0][0]+=3;
  const topology={mittVersion:19,shapes:[real,former]};
  const added=defaults.filter(s=>s.view===former.view&&s.name.startsWith('Web 1 · hoeksteek '));
  assert.equal(added.length,3);
  assert.deepEqual(newer(topology),[real,...added]);
  assert.deepEqual(newer({mittVersion:19,shapes:[real,moved]}),[real,moved]);
  assert.deepEqual(newer({mittVersion:19,shapes:[real]}),[real]);
});

test('the dorsal stitch upgrade appends new dashes without changing authored contours',()=>{
  const back='peof535-cross-back';
  const added=defaults.filter(s=>s.view===back&&s.name.startsWith('Web 2 · korte steek '));
  assert.equal(added.length,4);
  const authored=structuredClone(defaults.find(s=>s.view===back&&s.name==='Stiksel 1'));
  authored.pts[0][0]+=3;
  const lace=defaults.find(s=>s.view===back&&s.name==='Veters 1');
  const snapshot={mittVersion:20,shapes:[authored,lace]};
  assert.deepEqual(newer(snapshot),[authored,lace,...added]);
  assert.deepEqual(newer({mittVersion:20,shapes:[lace]}),[lace]);
  assert.deepEqual(newer({mittVersion:21,shapes:[authored,lace]}),snapshot.shapes);
});
