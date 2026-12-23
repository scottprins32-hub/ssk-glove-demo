import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {readFileSync} from 'node:fs';
import {createHmac} from 'node:crypto';
import { validateDesign, quoteDesign, validatePreviews, safeCheckoutUrl, specification, designCode } from '../glove_builder/customiser/commerce-contract.js';
import {COMMERCE_CATALOG} from '../glove_builder/customiser/commerce-catalog.js';
import {decodeV5} from '../glove_builder/customiser/refcode.js';
import {COLOUR_ORDER} from '../glove_builder/customiser/glove-catalog.js';
import {createCcv,signRequest} from '../commerce/backend/ccv.js';
import {createCommerce,tokenHash} from '../commerce/backend/service.js';

export const fixture=()=>({hand:'RHT',size:'11.75"',webType:'H-Web',pad:'None',bullet:7,
  colors:Object.fromEntries(COLOUR_ORDER.map(f=>[f,'10'])),materials:{},flag:'None',lang:'nl'});
export const previews=()=>['back','palm','thumb','pinky'].map(view=>({view,available:false,notes:['Test: no preview supplied.']}));
export function harness(ccvOverrides={},options={}) {
  const data=new Map(),rates=new Map();let seq=0,posts=0,revision=0;const stamp=()=>String(++revision);
  const store={get:async id=>structuredClone(data.get(id)),create:async d=>{
    const row={...structuredClone(d),id:'draft_'+String(++seq).padStart(10,'0'),created_date:new Date().toISOString(),updated_date:stamp()};data.set(row.id,row);return structuredClone(row);},
    update:async(id,patch)=>{Object.assign(data.get(id),structuredClone(patch),{updated_date:stamp()});return structuredClone(data.get(id));},
    list:async()=>[...data.values()],reserveRate:async(hash,hour)=>{const k=hour,n=rates.get(k)||0;if(n>=100)return false;rates.set(k,n+1);return true;},
    releaseRecovery:async(id,orderId,status)=>{const d=data.get(id);if(d.status!=='submitting'||d.ccv_order_id!==orderId)return {updated:0};d.status=status||'ready';return {updated:1};},
    claim:async(id,status='draft',updatedDate)=>{const d=data.get(id);if(d.status!==status||updatedDate&&d.updated_date!==updatedDate)return false;d.status='submitting';d.updated_date=stamp();return true;}};
  const ccv={configured:true,product:async()=>({id:896372573,name:'SSK Custom Glove',price:374.95,discount:0}),
    prepare:async(d)=>{posts++;return {id:777,url:'https://sskeurope.ccvshop.nl/checkout?basket=example',basketUrl:'https://sskeurope.ccvshop.nl/website/index.php?Show=WebShopBasket&OrderId=example'};},
    order:async(id,d)=>{const lead=[].concat(d)[0];return {id,is_completed:false,paid:false,basket_href:'https://sskeurope.ccvshop.nl/website/index.php?Show=WebShopBasket&OrderId=example',checkout_href:'https://sskeurope.ccvshop.nl/checkout?basket=example',reservationnumber:'SSK-'+lead.id,currency:'EUR',total_orderrow_price:[].concat(d).reduce((n,x)=>n+x.quote.total,0)/100,order_row_taxes_included:true,verifiedRows:[].concat(d).map(()=>({tax:21}))};},...ccvOverrides};
  const run=createCommerce({store,ccv,requireAdmin:async u=>{if(u?.role!=='admin')throw Object.assign(Error('admin_required'),{status:403});},appUrl:'https://example.com/',checkoutEnabled:true,...options});
  const save=()=>run({action:'create',confirmed:true,design:fixture(),previews:previews()});
  return {run,save,data,store,ccv,get posts(){return posts;}};
}
test('a missing hand and invalid size/web cannot become a checkout', () => {
  assert.throws(()=>validateDesign({}), /design/);
});
test('quotes are computed in cents and a flag is exactly five euros', () => {
  assert.equal(quoteDesign({flag:'None'}).total,37495);
  assert.equal(quoteDesign({flag:'Japan'}).total,37995);
});
test('snapshot strips contact details, unsupported state and client totals',()=>{
  const d=validateDesign({...fixture(),name:'Private Buyer',phone:'123456789',total:1,price:1});
  assert.equal(d.name,undefined);assert.equal(d.phone,undefined);assert.equal(d.total,undefined);
  assert.equal(quoteDesign(d).total,37495);
});
test('every known catalogue has a valid all-white value and valid badge',()=>{
  assert.equal(validateDesign(fixture()).webType,'H-Web');assert.equal(COMMERCE_CATALOG.bullets[7].active,true);
});
test('reject unavailable web, mismatched size and unknown palette code',()=>{
  for(const patch of [{webType:'Sasaki 1-Web',size:'11.75"'},{size:'12.5"',webType:'Spiral I-Web'},{colors:{...fixture().colors,back8:'0'}}])assert.throws(()=>validateDesign({...fixture(),...patch}));
});
test('Crocodile covers all nine back panels and the belt, without surcharge',()=>{
  const d=validateDesign({...fixture(),materials:{back3:'snakeskin',back5:'snakeskin',back7:'snakeskin'}});
  assert.equal(quoteDesign(d).total,37495);
  for(let i=1;i<=9;i++)assert.equal(d.materials['back'+i],'snakeskin');
  assert.equal(d.materials.belt,'snakeskin');
  assert.equal(validateDesign({...fixture(),materials:{belt:'snakeskin'}}).materials.back1,'snakeskin');
  assert.deepEqual(validateDesign(fixture()).materials,{});
  for(const f of ['web','palm','laces','welting','pad_color','lining','thumb_loops','pinky_loops'])assert.throws(()=>validateDesign({...fixture(),materials:{[f]:'snakeskin'}}));
});
test('flagged finger must have matching colour and material on both halves',()=>{
  const d={...fixture(),flag:'Japan',flagPosition:'middle'};
  assert.equal(validateDesign(d).flagPosition,'middle');
  assert.throws(()=>validateDesign({...d,colors:{...d.colors,back6:'20'}}));
  assert.equal(validateDesign({...d,materials:{back5:'snakeskin'}}).materials.back6,'snakeskin');
});
test('personalization and numbers retain exact validated text outside reference code',()=>{
  const d=validateDesign({...fixture(),thumbText:'Modern Pitching',pinkyText:'SCOTT',thumbFont:'Block',thumbMain:'10',thumbNumber:'32',circle:'White',numberColor:'20'});
  assert.ok(specification(d).some(([k,v])=>k==='thumbText'&&v==='Modern Pitching'));
  assert.throws(()=>validateDesign({...d,thumbText:'A'.repeat(19)}));
  assert.throws(()=>validateDesign({...d,thumbNumber:'<'}));
  assert.throws(()=>validateDesign({...d,personalCheck:true}));
});
test('preview rejects SVG, duplicate views, oversized and fake image signatures',()=>{
  assert.throws(()=>validatePreviews(previews().slice(1)));
  assert.throws(()=>validatePreviews(previews().map(p=>({...p,view:'back'}))));
  for(const dataUrl of ['data:image/svg+xml;base64,PHN2Zz4=','data:image/png;base64,aGVsbG8=','data:image/png;base64,'+'A'.repeat(1100001)])
    assert.throws(()=>validatePreviews(previews().map((p,i)=>i?p:{...p,available:true,dataUrl})));
});
test('only the official shop origin is accepted for checkout redirects',()=>{
  assert.equal(safeCheckoutUrl('https://sskeurope.ccvshop.nl/checkout'),'https://sskeurope.ccvshop.nl/checkout');
 assert.equal(safeCheckoutUrl('https://shop.sskeurope.com/checkout'),'https://shop.sskeurope.com/checkout');
  for(const url of ['javascript:alert(1)','https://evil.test/','https://sskeurope.ccvshop.nl.evil.test','https://user:secret@sskeurope.ccvshop.nl/','http://sskeurope.ccvshop.nl'])assert.throws(()=>safeCheckoutUrl(url));
});
test('CCV HMAC signs the exact request bytes and UTC date',async()=>{
  const args=['public','secret','POST','/api/rest/v1/orders/','{"is_completed":false}','2026-10-15T12:00:00Z'];
  const actual=await signRequest(...args);
  assert.equal(actual,createHmac('sha512','secret').update([args[0],args[2],args[3],args[4],args[5]].join('|')).digest('hex'));
});
test('read and checkout have separate unguessable hashed capabilities',async()=>{
  const h=harness(),d=await h.save();assert.notEqual(d.viewToken,d.checkoutToken);
  assert.equal(h.data.get(d.id).view_hash,await tokenHash(d.viewToken));
  assert.equal((await h.run({action:'read',id:d.id,token:d.viewToken})).viewToken,undefined);
  await assert.rejects(h.run({action:'checkout',id:d.id,token:d.viewToken}),/design_not_found/);
  await assert.rejects(h.run({action:'read',id:d.id,token:d.checkoutToken}),/design_not_found/);
});
test('unconfirmed and expired designs never reach checkout',async()=>{
  const h=harness();await assert.rejects(h.run({action:'create',design:fixture(),previews:previews()}),/design_confirmation_required/);
  const d=await h.save();h.data.get(d.id).expires_at='2000-01-01T00:00:00Z';
  await assert.rejects(h.run({action:'checkout',id:d.id,token:d.checkoutToken}),/design_expired/);assert.equal(h.posts,0);
});
test('missing credentials leaves draft usable and never performs CCV writes',async()=>{
  const h=harness({configured:false}),d=await h.save();
  await assert.rejects(h.run({action:'checkout',id:d.id,token:d.checkoutToken}),/checkout_not_connected/);
  assert.equal(h.data.get(d.id).status,'draft');assert.equal(h.posts,0);
});
test('concurrent checkout and retry issue exactly one CCV POST',async()=>{
  const h=harness(),d=await h.save(),request={action:'checkout',id:d.id,token:d.checkoutToken};
  const results=await Promise.allSettled(Array.from({length:12},()=>h.run(request)));
  assert.equal(h.posts,1);assert.ok(results.some(r=>r.status==='fulfilled'));
  assert.match((await h.run(request)).url,/sskeurope/);assert.equal(h.posts,1);
});
test('an uncertain POST stays locked and cannot silently retry',async()=>{
  let calls=0;const h=harness({prepare:async()=>{calls++;throw Error('timeout after possible write');}}),d=await h.save();
  const request={action:'checkout',id:d.id,token:d.checkoutToken};
  await assert.rejects(h.run(request),/checkout_needs_review/);
  await assert.rejects(h.run(request),/checkout_needs_review/);
  assert.equal(calls,1);assert.equal(h.data.get(d.id).status,'uncertain');
});
test('a product-price change or custom flag blocks automatic checkout',async()=>{
  const h=harness({product:async()=>({price:400})}),d=await h.save();
  await assert.rejects(h.run({action:'checkout',id:d.id,token:d.checkoutToken}),/shop_price_changed/);assert.equal(h.posts,0);
  const h2=harness(),custom=await h2.run({action:'create',confirmed:true,design:{...fixture(),flag:'Other Flag',flagOther:'Team flag'},previews:previews()});
  await assert.rejects(h2.run({action:'checkout',id:custom.id,token:custom.checkoutToken}),/flag_requires_confirmation/);
});
test('admin records and reconciliation reject anonymous callers',async()=>{
  const h=harness();for(const action of ['admin-list','admin-read','admin-check','admin-reconcile','admin-order-check','admin-production-links','admin-deliver-designs'])await assert.rejects(h.run({action}),/admin_required/);
  assert.deepEqual(await h.run({action:'admin-list'},{user:{role:'admin'}}),{drafts:[]});
});
test('payment status is obtained from CCV rather than client-supplied flags',async()=>{
  const h=harness(),d=await h.save();await h.run({action:'checkout',id:d.id,token:d.checkoutToken});
  const status=await h.run({action:'status',id:d.id,token:d.checkoutToken,paid:true});assert.equal(status.paid,false);
});
test('CCV adapter creates only an unpaid incomplete order and checks its amount',async()=>{
  let body;const calls=[];const d={id:'draft_demo',design:fixture(),quote:quoteDesign(fixture())};
  const memo=['Snapshot: '+d.id,...specification(d.design).map(([k,v])=>k+': '+v)].join('\n');
  const ccv=createCcv({key:'public',secret:'secret',fetcher:async(url,options)=>{
    calls.push({url,options});
    if(url.includes('/products/'))return Response.json({id:896372573,name:'SSK Custom Glove',price:374.95});
    if(options.method==='POST'){body=JSON.parse(options.body);return Response.json({id:77});}
    if(url.endsWith('/orderrows/'))return Response.json({items:[{order_id:77,product_id:896372573,count:1,discount:0,price:374.95,total_price:374.95,tax:21,memo}]});
    return Response.json({id:77,reservationnumber:'SSK-'+d.id,currency:'EUR',total_orderrow_price:374.95,order_row_taxes_included:true,is_completed:false,paid:false,checkout_href:'https://sskeurope.ccvshop.nl/checkout'});
  }});
  await ccv.prepare(d,memo);assert.equal(body.is_completed,false);assert.equal(body.paid,false);
  assert.equal(body.orderrows[0].price,374.95);assert.equal(body.orderrows[0].memo,memo);
  assert.equal(body.total_shipping,undefined);assert.equal(body.orderrows[0].tax,undefined);
  assert.equal(calls.length,4);assert.ok(calls.every(c=>c.options.redirect==='manual'));
});
test('CCV post network failures are uncertain and upstream messages are not exposed',async()=>{
  const ccv=createCcv({key:'key',secret:'secret',fetcher:async(url,options)=>{
    if(options.method==='GET')return Response.json({id:896372573,name:'SSK Custom Glove'});throw Error('contains SECRET');}});
  await assert.rejects(ccv.prepare({id:'id',quote:{total:37495},design:fixture()},'memo'),/checkout_outcome_unknown/);
});

test('concurrent design saves respect the storage admission limit',async()=>{const h=harness();const results=await Promise.allSettled(Array.from({length:120},()=>h.save()));assert.equal(results.filter(r=>r.status==='fulfilled').length,100);assert.equal(h.data.size,100);});
test('inactive outline does not reach a manufacturing specification',()=>{const d=validateDesign({...fixture(),thumbText:'SCOTT',thumbFont:'Block',thumbMain:'10',thumbOutline:'untrusted color'});assert.equal(d.thumbOutline,null);assert.equal(specification(d).some(([k])=>k==='thumbOutline'),false);});

// Real repository adapter, with atomic Mongo-query semantics in a deterministic entity fake.
const {createStore,VISITOR_LIMIT,SHOP_LIMIT}=await import('../commerce/backend/store.js');
const match=(row,q)=>Object.entries(q).every(([key,value])=>key==='$or'?value.some(x=>match(row,x)):value&&typeof value==='object'?Object.entries(value).every(([op,v])=>op==='$lt'?row[key]<v:op==='$ne'?row[key]!==v:false):row[key]===value);
function rateAdapter(row){const buckets={get:async()=>structuredClone(row),updateMany:async(q,patch)=>{if(!row||!match(row,q))return {updated:0};Object.assign(row,patch.$set||{});if(patch.$inc)for(const[k,v]of Object.entries(patch.$inc))row[k]+=v;return {updated:1};}};return createStore({},buckets,'singleton');}
test('customers saving at the same moment all get through, up to the shop limit',async()=>{const row={id:'singleton',key:'initial-global',uses:0},store=rateAdapter(row);const all=await Promise.all(Array.from({length:12},(_,i)=>store.reserveRate('visitor'+i,'2026-10-15T13')));assert.ok(all.every(Boolean));assert.equal(row.uses,12);
 row.uses=SHOP_LIMIT-1;assert.equal(await store.reserveRate('a','2026-10-15T13'),true);assert.equal(await store.reserveRate('b','2026-10-15T13'),false);assert.equal(row.uses,SHOP_LIMIT);});
test('one visitor cannot use up the hour of everybody else',async()=>{const saved=[],row={id:'singleton',key:'2026-10-15T13',uses:0},hour='2026-10-15T13';
 const buckets={get:async()=>structuredClone(row),updateMany:async(q,patch)=>{if(!match(row,q))return {updated:0};row.uses+=patch.$inc.uses;return {updated:1};}};
 const entity={filter:async(q,_sort,n)=>saved.filter(d=>d.client_hash===q.client_hash).slice(-n)},store=createStore(entity,buckets,'singleton'),one='a'.repeat(64),two='b'.repeat(64);
 for(let i=0;i<VISITOR_LIMIT;i++){assert.equal(await store.reserveRate(one,hour),true);saved.push({client_hash:one,created_date:hour+':05:00'});}
 assert.equal(await store.reserveRate(one,hour),false);assert.equal(row.uses,VISITOR_LIMIT);assert.equal(await store.reserveRate(two,hour),true);
 row.key='2026-10-15T14';assert.equal(await store.reserveRate(one,'2026-10-15T14'),true);});
test('an order goes through when the count of a visitor cannot be read',async()=>{const row={id:'singleton',key:'2026-10-15T13',uses:0},buckets={get:async()=>structuredClone(row),updateMany:async(_q,patch)=>{row.uses+=patch.$inc.uses;return {updated:1};}};
 const store=createStore({filter:async()=>{throw Error('platform');}},buckets,'singleton');assert.equal(await store.reserveRate('a'.repeat(64),'2026-10-15T13'),true);assert.equal(row.uses,1);});
test('deployed rate adapter rolls forward once and fails closed for stale hours or missing singleton',async()=>{const row={id:'singleton',key:'2026-10-15T13',uses:SHOP_LIMIT},store=rateAdapter(row);assert.equal(await store.reserveRate('x','2026-10-15T14'),true);assert.equal(row.uses,1);assert.equal(await store.reserveRate('x','2026-10-15T13'),false);assert.equal(row.uses,1);assert.equal(await rateAdapter(null).reserveRate('x','2026-10-15T14'),false);});
test('completed cached orders cannot reopen checkout',async()=>{const h=harness({order:async()=>({is_completed:true,paid:true})}),d=await h.save();await h.run({action:'checkout',id:d.id,token:d.checkoutToken});await assert.rejects(()=>h.run({action:'checkout',id:d.id,token:d.checkoutToken}),/already_ordered/);assert.equal(h.posts,1);});
test('private proof adapter preserves large exact images in bounded fields',async()=>{
 const e={create:async data=>({...data,id:'proof_test'})},adapter=createStore(e,{},'unused');
 const dataUrl='data:image/png;base64,'+'A'.repeat(650000);
 const saved=await adapter.create({previews:[{view:'back',available:true,dataUrl,notes:[]},{view:'thumb',available:false,notes:['Unavailable']}]});
 assert.equal(saved.previews[0].dataUrl,undefined);assert.ok(saved.previews[0].chunks.every(s=>s.length<=8192));
 const publicViews=await adapter.publicPreviews(saved.previews);assert.equal(publicViews[0].dataUrl,dataUrl);assert.equal(publicViews[0].chunks,undefined);
 const copied=await adapter.create(saved);assert.deepEqual(copied.previews,saved.previews);
});
test('shared view copy creates separate checkout authority and preserves validated design',async()=>{
 const h=harness(),source=await h.save();const own=await h.run({action:'copy',id:source.id,token:source.viewToken,confirmed:true});
 assert.notEqual(source.id,own.id);assert.notEqual(source.checkoutToken,own.checkoutToken);
 assert.deepEqual(h.data.get(source.id).design,h.data.get(own.id).design);
 await assert.rejects(h.run({action:'copy',id:source.id,token:source.checkoutToken,confirmed:true}),/design_not_found/);
});

test('deployed equality admission reaches the hourly ceiling sequentially',async()=>{const row={id:'singleton',key:'2026-10-15T13',uses:0},store=rateAdapter(row);row.uses=SHOP_LIMIT-100;for(let i=0;i<100;i++)assert.equal(await store.reserveRate('x','2026-10-15T13'),true);assert.equal(await store.reserveRate('x','2026-10-15T13'),false);assert.equal(row.uses,SHOP_LIMIT);});

test('ambiguous admission consumes quota but cannot over-admit',async()=>{let row={id:'single',key:'2026-10-15T13',uses:0},fail=true;const buckets={get:async()=>structuredClone(row),updateMany:async(q,p)=>{if(row.uses===q.uses){row.uses++;if(fail){fail=false;throw Object.assign(Error('zero-match or committed response lost'),{status:500});}return {updated:1};}throw Object.assign(Error('no match'),{status:500});}};const store=createStore({},buckets,'single');assert.equal(await store.reserveRate('x','2026-10-15T13'),true);assert.equal(row.uses,2);});
test('ambiguous checkout claim fails closed rather than submitting again',async()=>{const e={updateMany:async()=>{throw Object.assign(Error('no match'),{status:500});},get:async()=>({status:'submitting'})};assert.equal(await createStore(e,{},'x').claim('draft_test'),false);});

test('installed credentials do not enable public ordering without explicit approval',async()=>{
 for(const value of [undefined,false,'true',1]){
  const h=harness({}, {checkoutEnabled:value}),d=await h.save();
  const config=await h.run({action:'config'});assert.equal(config.connected,true);assert.equal(config.checkoutEnabled,false);
  await assert.rejects(h.run({action:'checkout',id:d.id,token:d.checkoutToken,checkoutEnabled:true,confirmed:true,purpose:'acceptance-test'}),/checkout_approval_pending/);
  assert.equal(h.posts,0);assert.equal(h.data.get(d.id).status,'draft');
  assert.equal((await h.run({action:'read',id:d.id,token:d.viewToken})).id,d.id);
 }
});
test('paused ordering blocks API resumption of ready snapshots and prevents upstream reads',async()=>{
 let reads=0;const h=harness({order:async()=>{reads++;throw Error('must not run');}}, {checkoutEnabled:false});
 const d=await h.save();Object.assign(h.data.get(d.id),{status:'ready',checkout_url:'https://sskeurope.ccvshop.nl/checkout',ccv_order_id:777});
 await assert.rejects(h.run({action:'checkout',id:d.id,token:d.checkoutToken}),/checkout_approval_pending/);assert.equal(reads,0);assert.equal(h.posts,0);
});
test('acceptance checkout requires admin plus separate strict switch and explicit confirmation',async()=>{
 const h=harness({}, {checkoutEnabled:false,acceptanceTestsEnabled:true}),d=await h.save();
 const request={action:'admin-test-checkout',id:d.id,token:d.checkoutToken,confirmed:true,purpose:'acceptance-test'};
 await assert.rejects(h.run(request),/admin_required/);
 for(const patch of [{confirmed:false},{purpose:'order'},{token:d.viewToken}])await assert.rejects(h.run({...request,...patch},{user:{role:'admin'}}));
 assert.equal(h.posts,0);
 for(const value of [undefined,false,'true',1]){
  const disabled=harness({}, {checkoutEnabled:false,acceptanceTestsEnabled:value}),saved=await disabled.save();
  await assert.rejects(disabled.run({...request,id:saved.id,token:saved.checkoutToken},{user:{role:'admin'}}),/acceptance_tests_disabled/);assert.equal(disabled.posts,0);
 }
});
test('admin acceptance baskets use the real quote and specification while public ordering stays off',async()=>{
 for(const flag of ['None','Japan']){
  let memo,quote;const h=harness({prepare:async(d,m)=>{memo=m;quote=d.quote;return {id:777,url:'https://sskeurope.ccvshop.nl/checkout'};}},{checkoutEnabled:false,acceptanceTestsEnabled:true});
  const d=await h.run({action:'create',confirmed:true,design:{...fixture(),flag,thumbText:'QA TEST',thumbFont:'Block',thumbMain:'10'},previews:previews()});
  const request={action:'admin-test-checkout',id:d.id,token:d.checkoutToken,confirmed:true,purpose:'acceptance-test'};
  assert.match((await h.run(request,{user:{role:'admin'}})).url,/sskeurope/);
  assert.equal(quote.total,flag==='None'?37495:37995);assert.match(memo,/ACCEPTANCE TEST — DO NOT FULFIL/);assert.match(memo,/thumbText: QA TEST/);
  assert.equal((await h.run({action:'config'})).checkoutEnabled,false);
  await assert.rejects(h.run({...request,action:'checkout'},{user:{role:'admin'}}),/checkout_approval_pending/);
 }
});
test('concurrent admin test clicks and retry still create only one unpaid basket',async()=>{
 const h=harness({}, {checkoutEnabled:false,acceptanceTestsEnabled:true}),d=await h.save();
 const request={action:'admin-test-checkout',id:d.id,token:d.checkoutToken,confirmed:true,purpose:'acceptance-test'},ctx={user:{role:'admin'}};
 const results=await Promise.allSettled(Array.from({length:8},()=>h.run(request,ctx)));
 assert.equal(h.posts,1);assert.ok(results.some(r=>r.status==='fulfilled'));await h.run(request,ctx);assert.equal(h.posts,1);
});
test('service defaults fail closed with connected keys',async()=>{
 const h=harness(),run=createCommerce({store:h.store,ccv:h.ccv,requireAdmin:async()=>{},appUrl:'https://example.com/'});
 assert.equal((await run({action:'config'})).checkoutEnabled,false);
 await assert.rejects(run({action:'checkout'}),/checkout_approval_pending/);
 await assert.rejects(run({action:'admin-test-checkout',confirmed:true,purpose:'acceptance-test'}),/acceptance_tests_disabled/);
});

test('the order function reads only its own credentials and no replaced version is left to deploy',async()=>{
 const index=await readFile(new URL('../base44/functions/ssk-commerce-v17/index.ts',import.meta.url),'utf8');
 assert.match(index,/Deno\.env\.get\('CCV_SHOP_API_KEY'\)/);assert.match(index,/Deno\.env\.get\('CCV_SHOP_API_SECRET'\)/);
 assert.doesNotMatch(index,/Deno\.env\.get\('CCV_API_(KEY|SECRET)'\)/);
 const deployed=(await readdir(new URL('../base44/functions/',import.meta.url))).filter(name=>name.startsWith('ssk-commerce-'));
 assert.deepEqual(deployed,['ssk-commerce-v17']);
});

test('edge-compatible manual redirects never forward credentials or accept a redirected product',async()=>{
 let calls=0;const ccv=createCcv({key:'key',secret:'secret',fetcher:async(_url,options)=>{
  calls++;assert.equal(options.redirect,'manual');return new Response('',{status:302,headers:{Location:'https://evil.test/'}});
 }});
 await assert.rejects(ccv.product(),/shop_unavailable/);assert.equal(calls,1);
});

test('CCV row verification tolerates shipping totals but rejects altered product rows or lost specification',async()=>{
 const draft={id:'row_test',design:fixture(),quote:quoteDesign(fixture())};
 const memo=['Snapshot: '+draft.id,...specification(draft.design).map(([k,v])=>k+': '+v)].join('\n');
 const good={order_id:77,product_id:896372573,count:1,price:374.95,total_price:374.95,discount:0,tax:21,memo};
 for(const patch of [null,{price:1},{total_price:1},{count:2},{discount:5},{product_id:123},{memo:'Incomplete specification'},{order_id:88}]){
  const ccv=createCcv({key:'key',secret:'secret',fetcher:async url=>Response.json(url.endsWith('/orderrows/')?{items:[{...good,...patch}]}:{id:77,reservationnumber:'SSK-'+draft.id,currency:'EUR',order_row_taxes_included:true,total_orderrow_price:384.65,total_shipping:9.7,total_price:384.65})});
  if(patch)await assert.rejects(ccv.order(77,draft),/checkout_verification_failed/);else assert.equal((await ccv.order(77,draft)).verifiedRow.price,374.95);
 }
});
test('known CCV ID is retained for reconciliation after a post-write verification failure',async()=>{
 const h=harness({prepare:async()=>{const e=Object.assign(Error('checkout_verification_failed'),{ccvOrderId:77});throw e;}}),d=await h.save();
 await assert.rejects(h.run({action:'checkout',id:d.id,token:d.checkoutToken}),/checkout_needs_review/);
 assert.equal(h.data.get(d.id).ccv_order_id,77);assert.equal(h.data.get(d.id).status,'uncertain');
});

/* ---------------------------------------------- several gloves, one order */
test('several gloves check out as one CCV order with one row per glove, each with its own code and specification',async()=>{
  let drafts,memos,posts=0;const h=harness({prepare:async(d,m)=>{posts++;drafts=d;memos=m;return {id:901,url:'https://sskeurope.ccvshop.nl/checkout?basket=team'};}});
  const a=await h.save(),b=await h.run({action:'create',confirmed:true,design:{...fixture(),flag:'Japan',thumbText:'TWO',thumbFont:'Block',thumbMain:'10'},previews:previews()});
  const request={action:'checkout',items:[{id:a.id,token:a.checkoutToken},{id:b.id,token:b.checkoutToken}]};
  assert.match((await h.run(request)).url,/basket=team/);
  assert.equal(posts,1);assert.equal(drafts.length,2);assert.equal(memos.length,2);
  // Basket length can grow later; immutable per-glove memos must not freeze an obsolete total.
  assert.ok(memos.every(m=>!m.includes(' of 2 in this order')));
  assert.ok(memos[0].includes('Snapshot: '+a.id)&&!memos[0].includes('Snapshot: '+b.id));
  assert.ok(memos[1].includes('Snapshot: '+b.id)&&memos[1].includes('thumbText: TWO')&&memos[1].includes('Flag: Japan'));
  assert.ok(memos[0].includes('SSK Custom Glove | '+a.reference)&&memos[1].includes('SSK Custom Glove | '+b.reference));
  for(const id of [a.id,b.id]){const row=h.data.get(id);assert.equal(row.status,'ready');assert.equal(row.ccv_order_id,901);assert.deepEqual(row.bundle,[a.id,b.id]);}
  // the same order again: no second basket
  assert.match((await h.run(request)).url,/basket=team/);assert.equal(posts,1);
  const status=await h.run({action:'status',id:b.id,token:b.checkoutToken});assert.equal(status.gloves,2);assert.equal(status.paid,false);
  const check=await h.run({action:'admin-order-check',id:b.id},{user:{role:'admin'}});assert.equal(check.gloves,2);assert.equal(check.orderGloveTotal,37495+37995);
});
test('a glove already in another checkout blocks the team order and releases the rest',async()=>{
  const h=harness(),a=await h.save(),b=await h.save();
  h.data.get(b.id).status='submitting';
  await assert.rejects(h.run({action:'checkout',items:[{id:a.id,token:a.checkoutToken},{id:b.id,token:b.checkoutToken}]}),/checkout_processing/);
  assert.equal(h.data.get(a.id).status,'draft');assert.equal(h.posts,0);
  const c=await h.save();h.data.get(c.id).expires_at='2000-01-01T00:00:00Z';
  await assert.rejects(h.run({action:'checkout',items:[{id:a.id,token:a.checkoutToken},{id:c.id,token:c.checkoutToken}]}),/design_expired/);
  await assert.rejects(h.run({action:'checkout',items:[{id:a.id,token:a.checkoutToken},{id:a.id,token:a.checkoutToken}]}),/invalid_request/);
  await assert.rejects(h.run({action:'checkout',items:[{id:a.id,token:a.viewToken},{id:b.id,token:b.checkoutToken}]}),/design_not_found/);
  assert.equal(h.posts,0);
});
test('an interrupted team POST marks every glove uncertain with the bundle kept',async()=>{
  const h=harness({prepare:async()=>{throw Object.assign(Error('timeout'),{ccvOrderId:55});}}),a=await h.save(),b=await h.save();
  await assert.rejects(h.run({action:'checkout',items:[{id:a.id,token:a.checkoutToken},{id:b.id,token:b.checkoutToken}]}),/checkout_needs_review/);
  for(const id of [a.id,b.id]){assert.equal(h.data.get(id).status,'uncertain');assert.equal(h.data.get(id).ccv_order_id,55);assert.deepEqual(h.data.get(id).bundle,[a.id,b.id]);}
});
test('CCV adapter posts one row per glove and verifies every row against its own glove',async()=>{
  const one={id:'draft_one',design:fixture(),quote:quoteDesign(fixture())},two={id:'draft_two',design:{...fixture(),flag:'Japan'},quote:quoteDesign({flag:'Japan'})};
  const memoOf=d=>['Snapshot: '+d.id,...specification(d.design).map(([k,v])=>k+': '+v)].join('\n');
  const rowOf=d=>({order_id:78,product_id:896372573,count:1,discount:0,price:d.quote.total/100,total_price:d.quote.total/100,tax:21,memo:memoOf(d)});
  let body,rows=[rowOf(one),rowOf(two)];
  const ccv=createCcv({key:'public',secret:'secret',fetcher:async(url,options)=>{
    if(url.includes('/products/'))return Response.json({id:896372573,name:'SSK Custom Glove',price:374.95});
    if(options.method==='POST'){body=JSON.parse(options.body);return Response.json({id:78});}
    if(url.endsWith('/orderrows/'))return Response.json({items:rows});
    return Response.json({id:78,reservationnumber:'SSK-draft_one',currency:'EUR',total_orderrow_price:7.5,order_row_taxes_included:true,is_completed:false,paid:false,checkout_href:'https://sskeurope.ccvshop.nl/checkout'});
  }});
  const result=await ccv.prepare([one,two],[memoOf(one),memoOf(two)]);
  assert.equal(result.id,78);assert.equal(body.reservationnumber,'SSK-draft_one');assert.equal(body.orderrows.length,2);
  assert.equal(body.orderrows[1].price,379.95);assert.equal(body.orderrows[1].memo,memoOf(two));
  // rows out of order still verify; a missing, doubled or swapped-price row does not
  rows=[rowOf(two),rowOf(one)];assert.equal((await ccv.order(78,[one,two])).verifiedRows[1].memo,memoOf(two));
  for(const bad of [[rowOf(one)],[rowOf(one),rowOf(one)],[rowOf(one),{...rowOf(two),price:374.95,total_price:374.95}],[rowOf(one),rowOf(two),rowOf(two)]]){rows=bad;await assert.rejects(ccv.order(78,[one,two]),/checkout_verification_failed/);}
  rows=[rowOf(one)];assert.equal((await ccv.order(78,one)).verifiedRow.memo,memoOf(one));
  await assert.rejects(ccv.prepare([one,two],[memoOf(one)]),/invalid_request/);
});

test('live v17 uses isolated approval flags and the same reviewed canonical dependencies',async()=>{
 const index=await readFile(new URL('../base44/functions/ssk-commerce-v17/index.ts',import.meta.url),'utf8');
 assert.match(index,/checkoutEnabled:Deno\.env\.get\('CCV_LIVE_ORDERING_V15_ENABLED'\)==='true'/);
 assert.match(index,/acceptanceTestsEnabled:Deno\.env\.get\('CCV_ACCEPTANCE_V15_TESTS_ENABLED'\)==='true'/);
 assert.ok(!index.includes('CCV_API_KEY'));assert.ok(!index.includes('_V14_'));
 const canonical={'service.js':'commerce/backend/service.js','store.js':'commerce/backend/store.js','ccv.js':'commerce/backend/ccv.js',...Object.fromEntries(['commerce-contract.js','commerce-pricing.js','commerce-catalog.js','glove-catalog.js','refcode.js'].map(n=>[n,'glove_builder/customiser/'+n]))};
 for(const [name,path] of Object.entries(canonical))assert.equal(await readFile(new URL('../base44/functions/ssk-commerce-v17/lib/'+name,import.meta.url),'utf8'),'// Generated by scripts/build-commerce-function.mjs. Edit the canonical source.\n'+(await readFile(new URL('../'+path,import.meta.url),'utf8')).replaceAll('../../glove_builder/customiser/','./').trimEnd()+'\n');
 const config=await readFile(new URL('../glove_builder/customiser/commerce-config.js',import.meta.url),'utf8');
 assert.ok(config.includes('/functions/ssk-commerce-v17'));assert.ok(config.includes('ccv-r03-01'));assert.ok(index.includes("apiBuild:'ccv-r04-13'"));
});

test('basket and checkout destinations share one idempotent verified CCV basket',async()=>{
 const h=harness(),saved=await h.save();
 const body={action:'checkout',id:saved.id,token:saved.checkoutToken};
 const basket=await h.run({...body,destination:'basket'});
 assert.equal(basket.url,'https://sskeurope.ccvshop.nl/checkout?basket=example');assert.equal(h.posts,1);
 h.data.get(saved.id).bundle=[]; // Base44 normalizes unset arrays on existing single gloves.
 assert.equal((await h.run({...body,action:'status'})).gloves,1);
 const again=await h.run({...body,destination:'basket'});
 assert.equal(again.url,basket.url);assert.equal(h.posts,1);
 const checkout=await h.run(body);assert.equal(checkout.url,basket.url);assert.equal(h.posts,1);
});

test('invalid destination cannot claim a draft or create a CCV order',async()=>{
 const h=harness(),saved=await h.save();
 await assert.rejects(h.run({action:'checkout',id:saved.id,token:saved.checkoutToken,destination:'https://evil.test'}),/invalid_request/);
 assert.equal(h.posts,0);assert.equal(h.data.get(saved.id).status,'draft');
});

test('old nine-panel snapshots retain their exact material memo while new designs include the belt',()=>{
 const old={...fixture(),materials:Object.fromEntries(Array.from({length:9},(_,i)=>['back'+(i+1),'snakeskin']))};
 assert.equal(specification(old).find(([key])=>key==='Back panels material')[1],'Crocodile pattern (Back 1-9)');
 const current=validateDesign(old);
 assert.equal(specification(current).find(([key])=>key==='Back panels material')[1],'Crocodile pattern (Back 1-9 and belt)');
 assert.equal(old.materials.belt,undefined);
});

test('adding to a handed-off basket never replaces rows and preserves the new design',async()=>{
 let writes=0;const h=harness({prepare:async()=>{writes++;return {id:777,url:'https://sskeurope.ccvshop.nl/checkout',basketUrl:'https://sskeurope.ccvshop.nl/website/index.php?Show=WebShopBasket&OrderId=qa'};}});
 const a=await h.save();await h.run({action:'checkout',id:a.id,token:a.checkoutToken,destination:'basket'});
 const b=await h.save();await assert.rejects(h.run({action:'checkout',items:[a,b].map(d=>({id:d.id,token:d.checkoutToken})),destination:'basket'}),e=>e.code==='cart_already_open'&&e.basketUrl.includes('/checkout'));
 assert.equal(writes,1);assert.equal(h.data.get(a.id).status,'ready');assert.equal(h.data.get(b.id).status,'draft');
});

test('CCV transport has no collection replacement method that can lose simultaneous shop edits',()=>{
 const ccv=createCcv({key:'public',secret:'secret'});assert.equal(ccv.extend,undefined);
});

test('persistent draft schema retains bundle links and private RLS',()=>{
 const schema=JSON.parse(readFileSync(new URL('../base44/entities/GloveOrderDraft.jsonc',import.meta.url),'utf8'));
 assert.deepEqual(schema.properties.bundle,{type:'array',items:{type:'string'},minItems:1,maxItems:6});
 for(const op of ['create','read','update','delete'])assert.deepEqual(schema.rls[op],{user_condition:{role:'admin'}});
});

test('released webs keep their order-form sizes and survive the factory handoff',()=>{
  const sizes=['11.5"','11.75"','12"','12.25"','12.5"','12.75"'];
  const released={
    'SMS-Web':['11.75"'], 'Basket-Web':['12"','12.25"'],
    'Sasaki 1-Web':['12"'], 'Sasaki 2-Web':['12"','12.25"'],
  };
  for(const [webType,eligible] of Object.entries(released))for(const size of sizes){
    const choices={...fixture(),size,webType};
    if(!eligible.includes(size)){
      assert.throws(()=>validateDesign(choices),{code:'invalid_design_web'});
      continue;
    }
    for(const hand of ['RHT','LHT']){
      const saved=validateDesign({...choices,hand});
      assert.equal(decodeV5(designCode(saved)).webType,webType);
      assert.deepEqual(specification(saved).find(([field])=>field==='Web'),['Web',webType]);
    }
  }
});

test('retry an abandoned single glove from the current or already-open builder',async()=>{
 for(const legacy of [false,true]){
  const h=harness(),original=await h.save(),auth={id:original.id,token:original.checkoutToken};
  await h.run({action:'checkout',...auth});
  const duplicate=legacy?await h.save():null;
  const oldOrder=h.ccv.order,prepare=h.ccv.prepare;
  let memo;
  h.ccv.prepare=async(d,m)=>{memo=m;return prepare(d,m);};
  h.ccv.order=async(id,d,opts)=>{
    if(h.posts===1&&opts?.inspectEmpty)return {id,is_completed:false,paid:false,emptyBasket:true};
    return {...await oldOrder(id,d,opts),verifiedRow:{memo}};
  };
  const again=await h.run({action:'create',confirmed:true,design:fixture(),previews:previews(),previousItem:original});
  assert.equal(again.id,original.id);
  const items=duplicate?[auth,{id:duplicate.id,token:duplicate.checkoutToken}]:[auth];
  const result=await h.run({action:'checkout',items,destination:'basket'});
  assert.equal(result.redundantId,duplicate?.id);
  assert.deepEqual(await h.run({action:'checkout',items,destination:'basket'}),result);
  await h.run({action:'checkout',...auth});
  assert.equal(h.posts,2); // one old empty cart, one replacement, none on resume
  assert.equal(h.data.get(original.id).status,'ready');
 }
});

test('missing checkout key never grants control of the previous order; different lettering stays distinct',async()=>{
 const h=harness(),old=await h.save();
 await h.run({action:'checkout',id:old.id,token:old.checkoutToken});
 const previousItem={id:old.id,viewToken:old.viewToken};
 const req={action:'create',confirmed:true,previousItem,design:fixture(),previews:previews()};
 const [first,second]=await Promise.all([h.run(req),h.run(req)]);
 assert.deepEqual(first,{id:old.id,viewToken:old.viewToken,reference:old.reference});
 assert.deepEqual(second,first);assert.equal(h.data.size,1);assert.equal(h.posts,1);
 const changed=await h.run({...req,previousItem:old,design:{...fixture(),thumbText:'Pim',thumbFont:'Block',thumbMain:'10'}});
 assert.notEqual(changed.id,old.id);assert.equal(changed.replaces,undefined);
});

test('a historical nine-panel material order cannot resume as a belt-inclusive order',async()=>{
 const h=harness(),prior=await h.save(),d=h.data.get(prior.id);
 d.design.materials=Object.fromEntries(Array.from({length:9},(_,i)=>['back'+(i+1),'snakeskin']));
 await h.run({action:'checkout',id:prior.id,token:prior.checkoutToken});
 const next=await h.run({action:'create',confirmed:true,previousItem:prior,design:validateDesign(d.design),previews:previews()});
 assert.notEqual(next.id,prior.id);
});

test('only an explicitly empty complete row collection of a matching unpaid open order enables recovery',async()=>{
 const d={id:'draft_empty',design:fixture(),quote:quoteDesign(fixture())};
 const order={id:77,reservationnumber:'SSK-'+d.id,currency:'EUR',order_row_taxes_included:true,is_completed:false,paid:false,status:1};
 let metadata=order,collection={start:0,items:[]};
 const ccv=createCcv({key:'public',secret:'secret',fetcher:async url=>Response.json(url.endsWith('/orderrows/')?collection:metadata)});
 assert.equal((await ccv.order(77,d,{inspectEmpty:true})).emptyBasket,true);
 await assert.rejects(ccv.order(77,d),/verification_failed/);
 for(const patch of [{paid:true},{is_completed:true},{status:8},{reservationnumber:'other'},{id:13}]){
   metadata={...order,...patch};await assert.rejects(ccv.order(77,d,{inspectEmpty:true}),/verification_failed/);
 }
 metadata=order;
 for(collection of [{},{count:0,start:0},{start:1,items:[]},{start:0,next:'more',items:[]},{start:0,items:[{product_id:22}]}]){
   await assert.rejects(ccv.order(77,d,{inspectEmpty:true}),/verification_failed/);
 }
});

test('a concurrent refill after the retry claim preserves the existing checkout',async()=>{
 const h=harness(),d=await h.save(),req={action:'checkout',id:d.id,token:d.checkoutToken};
 const original=await h.run(req),normal=h.ccv.order;let reads=0;
 h.ccv.order=async(...args)=>++reads===1?{emptyBasket:true}:normal(...args);
 assert.equal((await h.run(req)).url,original.url);
 assert.equal(h.posts,1);assert.equal(h.data.get(d.id).status,'ready');
});

test('one confirmed glove from several retry snapshots selects its original CCV order, keeping different lettering separate',async()=>{
 const h=harness(), originals=await Promise.all([h.save(),h.save(),h.save()]);
 const [a,b,c]=originals;
 await h.run({action:'checkout',id:a.id,token:a.checkoutToken});
 const other=await h.run({action:'create',confirmed:true,design:{...fixture(),thumbText:'QA',thumbFont:'Block',thumbMain:'10'},previews:previews()});
 const req={action:'create',confirmed:true,design:fixture(),resumeOnly:true,retryItems:[b,other,c,a]};
 const resumed=await h.run(req);
 assert.equal(resumed.id,a.id);assert.equal(resumed.checkoutToken,a.checkoutToken);
 assert.deepEqual(resumed.duplicateDraftIds,[b.id,c.id]);assert.equal(h.data.size,4);
 h.data.get(a.id).expires_at='2024-01-01';
 assert.equal((await h.run(req)).id,b.id);
 assert.deepEqual(await h.run({...req,retryItems:[a,other]}),{found:false});
});

test('a mail timestamp update cannot block recovery of the same CCV cart or claim its replacement',async()=>{
 const row={id:'draft_retry',status:'ready',updated_date:'new',ccv_order_id:123};
 const entity={updateMany:async where=>({updated:Object.entries(where).every(([k,v])=>row[k]===v)?1:0})};
 const store=createStore(entity,{},'test');
 assert.equal(await store.claim(row.id,'ready','old',123),true);
 assert.equal(await store.claim(row.id,'ready','old',122),false);
});

test('with a flag product in CCV the flag is a row of its own that a price reset cannot remove',async()=>{
  const flag=(id,ref)=>({id,reference:ref,design:{...fixture(),flag:'Japan'},quote:quoteDesign({flag:'Japan'})}),plain={id:'draft_plain',reference:'REF-0',design:fixture(),quote:quoteDesign(fixture())},one=flag('draft_flag1','REF-1'),two=flag('draft_flag2','REF-2');
  const memoOf=d=>['Snapshot: '+d.id,...specification(d.design).map(([k,v])=>k+': '+v)].join('\n');
  const line=(product_id,price,count,memo)=>({order_id:79,product_id,count,discount:0,price,total_price:price*count,tax:21,memo});
  let body,flagPrice=5,rows=[],posts=0;
  const ccv=createCcv({key:'public',secret:'secret',flagProductId:'555',fetcher:async(url,options)=>{
    if(url.endsWith('/products/555/'))return Response.json({id:555,name:'Vlag',price:flagPrice});
    if(url.includes('/products/'))return Response.json({id:896372573,name:'SSK Custom Glove',price:374.95});
    if(options.method==='POST'){posts++;body=JSON.parse(options.body);rows=body.orderrows.map(r=>line(r.product_id,r.price,r.count,r.memo));return Response.json({id:79});}
    if(url.endsWith('/orderrows/'))return Response.json({items:rows});
    return Response.json({id:79,reservationnumber:'SSK-draft_plain',currency:'EUR',order_row_taxes_included:true,is_completed:false,paid:false,checkout_href:'https://sskeurope.ccvshop.nl/checkout'});
  }});
  const all=[plain,one,two];
  await ccv.prepare(all,all.map(memoOf));
  assert.deepEqual(body.orderrows.map(r=>[r.product_id,r.price,r.count]),[[896372573,374.95,1],[896372573,374.95,1],[896372573,374.95,1],[555,5,2]]);
  assert.match(body.orderrows[3].memo,/Japan flag on REF-1\nJapan flag on REF-2/);
  assert.equal(Math.round(body.orderrows.reduce((n,r)=>n+r.price*r.count,0)*100),all.reduce((n,d)=>n+d.quote.total,0));
  const good=rows,bad=async(change,check)=>{rows=change(structuredClone(good));await assert.rejects(ccv.order(79,all),{message:'checkout_verification_failed',verificationCheck:check});rows=good;};
  await bad(r=>r.slice(0,3),'flag_row');                                   // flag taken out of the basket
  await bad(r=>{r[3].count=1;r[3].total_price=5;return r;},'flag_row');    // one flag paid for two
  await bad(r=>{r[3].count=3;r[3].total_price=15;return r;},'flag_row');
  await bad(r=>{r[3].price=0;r[3].total_price=0;return r;},'flag_row');
  await bad(r=>{r[3].discount=1;return r;},'flag_row');
  // a basket made before the flag product existed keeps working, and still fails when CCV dropped the flag
  rows=[good[0],line(896372573,379.95,1,memoOf(one)),line(896372573,379.95,1,memoOf(two))];assert.equal((await ccv.order(79,all)).id,79);
  rows[2]=line(896372573,374.95,1,memoOf(two));await assert.rejects(ccv.order(79,all),{verificationCheck:'flag_row'});
  // a flag product with another price never creates an order
  flagPrice=6;posts=0;await assert.rejects(ccv.prepare(all,all.map(memoOf)),/shop_product_mismatch/);assert.equal(posts,0);
});
test('without a flag product the dropped flag of order 28990 is still refused',async()=>{
  const d={id:'draft_flag',design:{...fixture(),flag:'Japan'},quote:quoteDesign({flag:'Japan'})},memo=['Snapshot: '+d.id,...specification(d.design).map(([k,v])=>k+': '+v)].join('\n');
  for(const flagProductId of [undefined,'','abc','0','896372573']){
    const ccv=createCcv({key:'k',secret:'s',flagProductId,fetcher:async url=>Response.json(url.endsWith('/orderrows/')?{items:[{order_id:77,product_id:896372573,count:1,discount:0,price:374.95,total_price:374.95,tax:21,memo}]}:{id:77,reservationnumber:'SSK-'+d.id,currency:'EUR',order_row_taxes_included:true,is_completed:true})});
    await assert.rejects(ccv.order(77,d,{production:true}),{verificationCheck:'row_price'});
  }
});
