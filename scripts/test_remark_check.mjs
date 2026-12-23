import test from 'node:test';
import assert from 'node:assert/strict';
import {checkRemark,YES,NO,LOOK} from '../commerce/production/remark-check.js';
import {SIZES,WEBS} from '../glove_builder/customiser/glove-catalog.js';
const glove=(patch={})=>({hand:'RHT',size:'11.75"',webType:'Spiral I-Web',pad:'Finger Pad',flag:'Curaçao',...patch});
const run=(remark,patch)=>checkRemark(remark,glove(patch)),brief=(remark,patch)=>run(remark,patch).map(r=>r.status);
test('a size the web does not come in is refused with the webs that do',()=>{
 for(const remark of ['doe size 12 IPV 11,75','graag maat 12 in plaats van 11.75','Please make it size 12 instead of 11.75"','maat 12']){
  const r=run(remark);assert.equal(r.length,1,remark);assert.equal(r[0].status,NO);assert.match(r[0].text,/Maat 12 kan niet met web Spiral I.*11,5 en 11,75.*H-Web, Modified Trapeze/);}
 assert.match(run('maat 12',{webType:'H-Web'})[0].text,/Maat 12 met web H-Web kan/);
 assert.deepEqual(brief('maat 13'),[NO]);
});
test('a size and web together are judged as a pair, for every pair in the catalogue',()=>{
 for(const web of WEBS)for(const size of SIZES){
  if(web.id==='Spiral I-Web'||size==='11.75"')continue;
  const label=web.id.replace(/(?<!^H)-Web$/,''),r=run('graag maat '+size.replace('"','').replace('.',',')+' met '+label+' web');
  assert.equal(r[0].status,web.sizes.includes(size)?YES:NO,label+' '+size);assert.equal(r.length,1,label+' '+size+JSON.stringify(r));
 }
});
test('another web is judged against the ordered size',()=>{
 assert.deepEqual(brief('liever een H-Web'),[YES]);assert.deepEqual(brief('liever een trapeze'),[NO]);
 const r=run('modified trapeze graag');assert.equal(r.length,1);assert.match(r[0].text,/Modified Trapeze/);
 assert.deepEqual(brief('Standard I ipv Spiral I'),[YES]);
});
test('text for on the glove is counted with spaces and never read as a wish',()=>{
 const r=run('pinky zet spaties ertussen= Een Lange Tekst ABC');assert.deepEqual(r.map(x=>x.status),[NO]);assert.match(r[0].text,/“Een Lange Tekst ABC” heeft 19 tekens/);
 assert.deepEqual(brief('duim: "Zwart 12"'),[YES]);
 assert.deepEqual(brief('tekst = 123456789012345678'),[YES]);
});
test('flags, hand and finger protection',()=>{
 assert.match(run('Nederlandse vlag graag',{flag:'None'})[0].text,/€ 5 is nog niet betaald/);
 assert.deepEqual(brief('graag geen vlag'),[YES]);assert.deepEqual(brief('vlag van Spanje aub'),[LOOK]);
 assert.deepEqual(brief('Ik kom uit Nederland, bedankt'),[LOOK]);
 assert.match(run('ik ben linkshandig')[0].text,/Linkshandige werper kan/);assert.match(run('met finger hood')[0].text,/Vingerkap kan/);
});
test('a colour is only judged when one part and one colour are named',()=>{
 assert.deepEqual(brief('witte veters graag'),[YES]);assert.deepEqual(brief('rood stiksel'),[NO]);assert.deepEqual(brief('gouden veters'),[YES]);assert.deepEqual(brief('gele palm'),[NO]);
 assert.deepEqual(brief('blauwe veters'),[LOOK]);assert.deepEqual(brief('liever rood'),[LOOK]);
 assert.ok(brief('witte veters en zwarte palm').every(s=>s===LOOK));
});
test('unknown wishes are left to a person instead of guessed',()=>{
 for(const remark of ['Graag voor 12 januari leveren','bel me op 0612345678','het is een cadeau, niet mailen','rugnummer 12','levering in week 12, 11 stuks','levering 12.12 graag','graag 12,5 euro korting','€ 12,50 terug'])assert.deepEqual(brief(remark),[LOOK],remark);
});
