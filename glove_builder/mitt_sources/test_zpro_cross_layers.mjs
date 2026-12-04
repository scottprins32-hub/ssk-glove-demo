import assert from 'node:assert/strict';
import test from 'node:test';
import {editCrossLayers} from '../customiser/mitt-studio/zpro-cross-layers.js';

const rail = {cat:'web', railPiece:1, pts:[[0,0],[4,0],[0,3]]};
const post = {cat:'cross_post', crossPiece:1, pts:[[1,0],[4,2],[4,3]]};
// Four locations: shared crossing, rail over open air, a post, and a foreground cord.
const rgba = pixels => Uint8Array.from(pixels.flatMap(rgb => [...rgb,255]));
function sample(side, after, addition) {
  const fields = rgba([[side==='palm'?2:20,119,side==='palm'?0:255],[2,114,0],[20,110,255],[3,144,0]]);
  const posts = rgba([[2,91,129],[0,0,128],[0,0,129],[0,0,0]]);
  const rails = rgba([[0,109,129],[0,0,129],[0,0,128],[0,0,0]]);
  const owner = Uint8Array.from([fields[0],2,20,3]);
  const edit = editCrossLayers([rail,post],after,side,owner,fields,posts,rails,()=>addition);
  return {owner:Array.from(owner),edit};
}

test('removing the palm rail shows the rear strap or opens the aperture',()=>{
  const {owner,edit}=sample('palm',[post]);
  assert.deepEqual(owner,[20,0,20,3]);
  assert.equal(edit.tone[0],109);
});

test('removing the dorsal post restores the underlying rail and its own light',()=>{
  const {owner,edit}=sample('back',[rail]);
  assert.deepEqual(owner,[2,2,0,3]);
  assert.equal(edit.tone[0],91);
});

test('deleting both layers uncovers air and preserves the front cord',()=>{
  assert.deepEqual(sample('palm',[]).owner,[0,0,0,3]);
  assert.deepEqual(sample('back',[]).owner,[0,0,0,3]);
});

test('moving an imported strap with no saved piece ID still protects the foreground cord',()=>{
  const moved={cat:'cross_post',pts:[[2,1],[4,1],[4,3]]};
  const paint=rgba(Array.from({length:4},()=>[0,0,0]));
  const {owner}=sample('palm',[rail,moved],paint);
  assert.deepEqual(owner,[2,2,20,3]);
});

test('renaming a piece preserves every native material and its lighting',()=>{
  assert.equal(sample('palm',[{...rail,name:'Eigen naam'},post]).edit,null);
});


test('deleting a strip also removes its photographed thread; the rear thread stays on its own strip',()=>{
  const owners=Uint8Array.from([6,6]);
  const fields=rgba([[6,146,0],[6,140,0]]);
  const rails=rgba([[64,115,129],[128,120,128]]);
  const posts=rgba([[0,0,128],[0,0,129]]);
  editCrossLayers([rail,post],[post],'back',owners,fields,posts,rails,()=>null);
  assert.deepEqual(Array.from(owners),[0,6]);
});
