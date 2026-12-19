import test from 'node:test';
import assert from 'node:assert/strict';
import {sheetRow} from '../glove_builder/customiser/order-sheet.js';
import {validateDesign as production} from '../base44/functions/ssk-production-v1/lib/commerce-contract.js';
import {readFile} from 'node:fs/promises';
import {CIRCLE_COLORS,COLOUR_ORDER,THUMB_LOGOS} from '../glove_builder/customiser/glove-catalog.js';
import {encodeV4,decodeV4,encodeDesignCode,decodeV5} from '../glove_builder/customiser/refcode.js';
import {validateDesign,specification} from '../glove_builder/customiser/commerce-contract.js';
import {validateDesign as hosted} from '../base44/functions/ssk-commerce-v17/lib/commerce-contract.js';
const data=JSON.parse(await readFile(new URL('../glove_builder/customiser/assets/thumb-data.json',import.meta.url)));
const {palettes:{embroidery}}=JSON.parse(await readFile(new URL('../glove_builder/customiser/assets/glove-data.json',import.meta.url)));
const fixture={hand:'RHT',size:'11.75"',webType:'H-Web',pad:'None',flag:'None',bullet:0,colors:Object.fromEntries(COLOUR_ORDER.map(k=>[k,'10'])),materials:{},thumbNumber:'14',circle:'Navy',numberColor:'20'};
test('one/two digits or initials and independent circle/thread colours survive validation',()=>{
 for(const text of ['1','14','S','SP','A7'])for(const [circle]of CIRCLE_COLORS){
  const raw={...fixture,thumbNumber:text,circle};const a=validateDesign(raw);assert.deepEqual(a,hosted(raw));assert.equal(a.thumbNumber,text);assert.equal(a.circle,circle);assert.equal(a.numberColor,'20');
  assert.equal(decodeV4(encodeV4(a,'Edge Gold')).circle,circle);
 }
 for(const text of ['ABC','123','a','<'])assert.throws(()=>validateDesign({...fixture,thumbNumber:text}));
});
test('new designs accept six circle colours and legacy codes keep their original slots',()=>{
 assert.deepEqual(CIRCLE_COLORS.map(c=>c[0]),['Black','Navy','Yellow','Red','Blue','White']);
 for (const circle of ['Gold','Silver','Green','Purple','Orange','Pink','Grey','Maroon']) {
  const old={...fixture,circle};
  assert.equal(decodeV4(encodeV4(old,'Edge Gold')).circle,circle);
  assert.throws(()=>validateDesign(old),{message:'invalid_design_number'});
  assert.throws(()=>hosted(old),{message:'invalid_design_number'});
 }
});
test('round thumb S only offers gold and silver and its finish survives a new design code',()=>{
 assert.deepEqual(THUMB_LOGOS.map(option=>option.id),['Gold','Silver']);
 const defaultLogo=validateDesign({...fixture,thumbNumber:''});
 assert.equal(defaultLogo.thumbLogo,'Silver');
 assert(specification(defaultLogo).some(row=>row[0]==='thumbLogo'&&row[1]==='Silver'));
 assert(!specification({...fixture,thumbNumber:''}).some(row=>row[0]==='thumbLogo'));
 for(const thumbLogo of ['Gold','Silver']){
  const raw={...fixture,thumbNumber:'',thumbLogo};
  const design=validateDesign(raw);assert.deepEqual(design,hosted(raw));
  assert.equal(design.thumbLogo,thumbLogo);
  assert.equal(decodeV5(encodeDesignCode(design,'Edge Gold')).thumbLogo,thumbLogo);
  assert(specification(design).some(row=>row[0]==='thumbLogo'&&row[1]===thumbLogo));
  assert(!specification(validateDesign({...fixture,thumbLogo})).some(row=>row[0]==='thumbLogo'));
 }
 const legacy=encodeV4(fixture,'Edge Gold');
 assert.equal(encodeDesignCode(fixture,'Edge Gold'),legacy);
 assert.equal(decodeV4(legacy).circle,'Navy');
 assert.throws(()=>validateDesign({...fixture,thumbLogo:'Red'}),{message:'invalid_design_thumb_logo'});
 assert.throws(()=>hosted({...fixture,thumbLogo:'Red'}),{message:'invalid_design_thumb_logo'});
});
test('number and name accept the same complete embroidery palette',()=>{
 for(const [thread] of embroidery)
  assert.equal(validateDesign({...fixture,thumbText:'Pim',thumbFont:'Block',thumbMain:thread,numberColor:thread}).numberColor,thread);
});
test('thumb badge source crop excludes transparent outlier pixels and uses one centre',()=>{
 const b=data.thumbBadge;assert.deepEqual(b.sourceBox,[143,118,982,982]);assert.equal(b.artAngleDegrees,-60);assert.equal(b.sskAngleDegrees,40);assert.equal(b.sskLeftAngleDegrees,-16);assert.equal(b.cx,390);assert.equal(b.cy,844);assert.ok(b.stitchRadius>b.radius);assert.equal(b.stitchRadius-b.radius,5);
 assert.equal(data.nativeHContour.traceSha256.length,64);
});

test('emptying initials keeps the S background through ordering and drops only the number thread',()=>{
  for (const thumbLogo of ['Gold','Silver']) for (const [circle] of CIRCLE_COLORS) {
    const raw={...fixture,thumbNumber:'',thumbLogo,circle};
    const design=validateDesign(raw);
    assert.deepEqual(design,hosted(raw));
    assert.deepEqual(design,production(raw));
    assert.equal(design.circle,circle);
    assert.equal(design.numberColor,null);
    assert.equal(decodeV5(encodeDesignCode(design,'Edge Gold')).circle,circle);
    const rows=Object.fromEntries(specification(design));
    assert.equal(rows.circle,circle);
    assert.equal(rows.thumbLogo,thumbLogo);
    assert.equal(rows.numberColor,undefined);
    assert.equal(sheetRow(design,{},1).circle,circle);
  }
  for(const validate of [validateDesign,hosted,production]){
    assert.equal(validate({...fixture,thumbNumber:'',circle:null}).circle,null);
    assert.throws(()=>validate({...fixture,thumbNumber:'',circle:'Purple'}),/invalid_design_circle/);
  }
});
