import assert from 'node:assert/strict';
import test from 'node:test';
import {palmPaths} from '../customiser/mitt-studio/catcher-palm-paths.js';

const row={view:'catcher-palm',cat:'stitch_path',palmRow:1,pts:[[2,1],[9,1],[16,1],[23,1],[30,1]]};
const width=33,height=5;
const photo=new Uint8Array(width*height*4);
for(let x=2;x<=30;x++)photo[4*(width+x)]=1;

test('a moved vertex changes its two segments, including in an older save without row IDs',()=>{
  const edited={view:row.view,cat:row.cat,pts:row.pts.map(([x,y])=>[x,x===16?4:y])};
  const {drawn,erased,present}=palmPaths([row],[edited],photo,width,height);
  assert.equal(present[1],1);
  assert.deepEqual(drawn,[{pts:[[9,1],[16,4],[23,1]]}]);
  for(const x of [3,6,25,28])assert.equal(erased[width+x],0);
  for(const x of [11,15,20])assert.equal(erased[width+x],1);
});

test('renaming preserves the photographed thread and deletion removes its row',()=>{
  const renamed=palmPaths([row],[{...row,name:'Mijn naad'}],photo,width,height);
  assert.equal(renamed.present[1],1);
  assert.deepEqual(renamed.drawn,[]);
  assert.equal(renamed.erased,null);
  assert.equal(palmPaths([row],[],photo,width,height).present[1],0);
});
