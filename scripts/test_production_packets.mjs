import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createProductionWorker} from '../commerce/production/worker.js';
import {createProductionWorker as createDeployedProductionWorker} from '../base44/functions/ssk-production-v1/lib/worker.js';
import {createCcv as createDeployedCcv} from '../base44/functions/ssk-production-v1/lib/ccv.js';
import {productionStore} from '../commerce/production/store.js';
import {createMailer,mailConfiguration} from '../commerce/production/mailer.js';
import {createCcv} from '../commerce/backend/ccv.js';
import {specification} from '../glove_builder/customiser/commerce-contract.js';
import {quoteDesign} from '../glove_builder/customiser/commerce-pricing.js';
import {COLOUR_ORDER} from '../glove_builder/customiser/glove-catalog.js';
const design=()=>({hand:'RHT',size:'11.75"',webType:'H-Web',pad:'None',bullet:7,colors:Object.fromEntries(COLOUR_ORDER.map(k=>[k,'10'])),materials:{},flag:'None',lang:'nl'});
function harness({amount=1,completed=true,enabled=true,ready=true,send,build,finishFail,state,thumbText,verify,onError,workerFactory=createProductionWorker}={}) {
 let seq=0,sends=0,builds=0,time=Date.parse('2026-11-06T17:00:00Z');
 const ids=Array.from({length:amount},(_,i)=>'snapshot_'+i),data=new Map(ids.map((id,i)=>[id,{id,status:'ready',ccv_order_id:77,bundle:ids,updated_date:'0',design:{...design(),...(thumbText?{thumbText}:{})},quote:{total:37495},previews:[],...(i===0&&state?{production_delivery:state}:{})}]));
 const store={get:async id=>structuredClone(data.get(id)),cas:async(row,value)=>{const d=data.get(row.id);if(d.updated_date!==row.updated_date)return false;Object.assign(d,{production_delivery:structuredClone(value),updated_date:String(++seq)});return true;},finish:async(id,claim,value)=>{if(finishFail?.(value)||data.get(id).production_delivery?.claim!==claim)return false;Object.assign(data.get(id),{production_delivery:structuredClone(value),updated_date:String(++seq)});return true;},candidates:async()=>[...data.values()]};
 const order={id:77,is_completed:completed,status:1,ordernumber_full:'28803',verifiedRows:ids.map((_,i)=>({count:i+1}))};
 const packet={subject:'SSK order',html:'<p>Original packet</p>',attachments:[],manifest:{}};
 let savedPacket=packet;
 const worker=workerFactory({store,ccv:{order:async(id,d,opts)=>{assert.equal(opts.production,true);return verify?verify(id,d,opts):structuredClone(order);}},onError,buildPacket:async args=>{builds++;if(build)return build(args);assert.deepEqual(args.drafts.map(d=>d.quantity),ids.map((_,i)=>i+1));return packet;},files:{save:async(name,data)=>{savedPacket=structuredClone(data);return 'mp/private/app/package.json';},read:async()=>structuredClone(savedPacket)},mailer:{enabled,ready,send:async(...args)=>{sends++;return send?send(...args):{messageId:'message_1',provider:'smtp'};}},now:()=>new Date(time),id:()=>String(++seq)});
 return {worker,data,store,order,get sends(){return sends;},get builds(){return builds;},advance:ms=>{time+=ms;}};
}
test('two designs and quantities create one order packet and one message',async()=>{const h=harness({amount:2});assert.equal((await h.worker.process('snapshot_0')).status,'sent');assert.equal(h.sends,1);assert.equal(h.builds,1);assert.equal(h.data.get('snapshot_0').production_delivery.message_id,'message_1');assert.equal((await h.worker.process('snapshot_0')).status,'sent');assert.equal(h.sends,1);});
test('parallel runs acquire one persistent claim and send once',async()=>{const h=harness();const out=await Promise.all([h.worker.process('snapshot_0'),h.worker.process('snapshot_0')]);assert.deepEqual(out.map(x=>x.status).sort(),['busy','sent']);assert.equal(h.sends,1);});
test('no configured mail connection prepares without sending',async()=>{const h=harness({enabled:false,ready:false});const r=await h.worker.process('snapshot_0');assert.equal(r.status,'ready');assert.equal(r.mailConnected,false);assert.equal(h.sends,0);assert.equal(h.data.get('snapshot_0').production_delivery.error,'mail_connection_required');assert.deepEqual(await h.worker.scan(),[]);});
test('prepare only never sends even with an enabled transport',async()=>{const h=harness();assert.equal((await h.worker.process('snapshot_0',{prepareOnly:true})).status,'ready');assert.equal(h.sends,0);});
test('an incomplete cart is postponed without preparing or sending',async()=>{const h=harness({completed:false});assert.equal((await h.worker.process('snapshot_0')).status,'awaiting_checkout');assert.equal(h.sends+h.builds,0);assert.deepEqual(await h.worker.scan(),[]);h.advance(16*60000);h.order.is_completed=true;assert.equal((await h.worker.scan())[0].status,'sent');});
test('cancelled order and labelled QA do not enter mail stream',async()=>{for(const label of ['QA DO NOT FULFIL','ACCEPTANCE TEST','DO NOT FULFIL']){const h=harness({thumbText:label});assert.equal((await h.worker.process('snapshot_0')).status,'synthetic_skipped');assert.equal(h.sends,0);}const h=harness();h.order.status=8;assert.equal((await h.worker.process('snapshot_0')).status,'cancelled');assert.equal(h.sends,0);});
test('ordinary personalization containing QA is allowed',async()=>{const h=harness({thumbText:'IQA'});assert.equal((await h.worker.process('snapshot_0')).status,'sent');});
test('bundle members are persistently excluded rather than starving scans',async()=>{const h=harness({amount:2});assert.equal((await h.worker.process('snapshot_1')).status,'bundle_member');assert.equal(h.data.get('snapshot_1').production_delivery.state,'bundle_member');});
test('empty or missing bundles are scanned as single-glove orders exactly once', async () => {
 for (const bundle of [[], undefined]) {
  const h = harness({completed:false});
  h.data.get('snapshot_0').bundle = bundle;
  assert.equal((await h.worker.scan())[0].status, 'awaiting_checkout');
  assert.equal(h.sends, 0);
  h.advance(16*60000);
  h.order.is_completed = true;
  assert.equal((await h.worker.scan())[0].status, 'sent');
  assert.deepEqual(await h.worker.scan(), []);
  assert.equal(h.sends, 1);
 }
});
test('unknown send outcome never retries automatically',async()=>{const h=harness({send:async()=>{throw Error('mail_outcome_unknown');}});assert.equal((await h.worker.process('snapshot_0')).status,'uncertain');h.advance(86400000);assert.equal((await h.worker.process('snapshot_0')).status,'uncertain');assert.equal(h.sends,1);});
test('explicit non-delivery can retry using the exact saved packet',async()=>{let fail=true;const h=harness({send:async()=>{if(fail)throw Object.assign(Error('mail_provider_rejected'),{safeToRetry:true});return {messageId:'ok',provider:'resend'};}});assert.equal((await h.worker.process('snapshot_0')).status,'failed');fail=false;assert.equal((await h.worker.process('snapshot_0')).status,'sent');assert.equal(h.builds,1);});
test('lost receipt persistence remains uncertain, never retryable',async()=>{const h=harness({finishFail:v=>v.state==='sent'});assert.equal((await h.worker.process('snapshot_0')).status,'uncertain');assert.equal(h.data.get('snapshot_0').production_delivery.state,'uncertain');assert.equal(h.sends,1);});
test('stale send claims require reconciliation, stale generation claims can retry',async()=>{for(const from of ['sending','processing']){const h=harness({state:{state:from,claim:'old',claimed_at:'2026-11-06T16:00:00Z'}});assert.equal((await h.worker.process('snapshot_0')).status,from==='sending'?'uncertain':'failed');assert.equal(h.sends,0);}});
test('failed prepared-state persistence is never reported as ready',async()=>{const h=harness({ready:false,finishFail:v=>v.state==='ready'});assert.equal((await h.worker.process('snapshot_0')).status,'failed');});
test('invalid bundles and generation errors cannot send or expose arbitrary errors',async()=>{const h=harness({build:()=>{throw Error('https://private.example/token');}});const r=await h.worker.process('snapshot_0');assert.equal(r.error,'production_unavailable');assert.equal(h.sends,0);const h2=harness({amount:2});h2.data.get('snapshot_1').ccv_order_id=88;assert.equal((await h2.worker.process('snapshot_0')).error,'production_bundle_invalid');});
test('worker rechecks completion and quantities immediately before transmission',async()=>{const h=harness({build:()=>{h.order.verifiedRows[0].count=2;return {};}});assert.equal((await h.worker.process('snapshot_0')).error,'production_order_changed');assert.equal(h.sends,0);});
test('schema explicitly preserves private delivery state and admin-only access',async()=>{const schema=JSON.parse(await readFile(new URL('../base44/entities/GloveOrderDraft.jsonc',import.meta.url)));assert.equal(schema.properties.production_delivery.type,'object');for(const op of ['read','create','update','delete'])assert.deepEqual(schema.rls[op],{user_condition:{role:'admin'}});});
test('transport is disabled by default and recipient cannot be configured by client',async()=>{assert.equal(mailConfiguration(()=>undefined).ready,false);const m=createMailer({env:()=>undefined});assert.equal(m.recipient,'info@sskeurope.com');await assert.rejects(()=>m.send({},'ssk:1234567890'),/mail_connection_required/);});
const env=values=>name=>values[name];
test('Resend uses fixed recipient, inline images, PDF/ZIP and idempotency',async()=>{let request;const m=createMailer({env:env({SSK_PRODUCTION_MAIL_PROVIDER:'resend',SSK_RESEND_API_KEY:'fixture',SSK_PRODUCTION_FROM:'orders@sskeurope.com',SSK_PRODUCTION_MAIL_ENABLED:'true'}),fetcher:async(url,init)=>{request={url,...init};return Response.json({id:'mail_1'});}});await m.send({subject:'Order 28803',html:'<p>Images</p>',attachments:[{filename:'original.zip',content:'QUJD',content_type:'application/zip'},{filename:'view.png',content:'QUJD',content_type:'image/png',content_id:'view'}]},'ssk:77:abcdef');const body=JSON.parse(request.body);assert.deepEqual(body.to,['info@sskeurope.com']);assert.equal(body.attachments[1].content_id,'view');assert.equal(request.headers['Idempotency-Key'],'ssk:77:abcdef');assert.equal(request.redirect,'manual');});
test('SMTP enforces certificate verification and never sends to Japan or a customer',async()=>{let options,message;const m=createMailer({env:env({SSK_PRODUCTION_MAIL_PROVIDER:'smtp',SSK_SMTP_HOST:'mail.ssktest.invalid',SSK_SMTP_USER:'user',SSK_SMTP_PASSWORD:'fixture',SSK_PRODUCTION_FROM:'orders@sskeurope.com',SSK_PRODUCTION_MAIL_ENABLED:'true',SSK_SMTP_PORT:'587'}),smtpTransport:config=>{options=config;return {sendMail:async msg=>{message=msg;return {accepted:['info@sskeurope.com'],messageId:'m'};},close(){}};}});await m.send({subject:'Order',html:'<p>Original</p>',attachments:[]},'ssk:77:abcdef');assert.equal(options.requireTLS,true);assert.equal(options.tls.rejectUnauthorized,true);assert.equal(message.to,'info@sskeurope.com');assert.equal(message.cc,undefined);assert.equal(message.bcc,undefined);});
test('production verification accepts an exact quantity without weakening checkout verification',async()=>{const d={id:'snapshot_0',design:design(),quote:{total:37495}};const memo=['Snapshot: '+d.id,...specification(d.design).map(([k,v])=>k+': '+v)].join('\n');let count=2;const ccv=createCcv({key:'fixture',secret:'fixture',fetcher:async url=>Response.json(url.endsWith('/orderrows/')?{items:[{order_id:77,product_id:896372573,count,price:374.95,total_price:374.95*count,discount:0,tax:21,memo},{order_id:77,product_id:1,count:1}]}:{id:77,reservationnumber:'SSK-'+d.id,currency:'EUR',order_row_taxes_included:true})});assert.equal((await ccv.order(77,d,{production:true})).verifiedRows[0].count,2);await assert.rejects(()=>ccv.order(77,d),/checkout_verification_failed/);for(const qty of [0,100,1.5]){count=qty;await assert.rejects(()=>ccv.order(77,d,{production:true}),/checkout_verification_failed/);}});
test('partial multi-message delivery retries only the undelivered part',async()=>{let fail=true,attempts=[];const h=harness({build:()=>({subject:'order',html:'original',attachments:[],messages:[{subject:'part0',html:'0',attachments:[]},{subject:'part1',html:'1',attachments:[]}]}),send:async(packet,key)=>{attempts.push(packet.subject);if(packet.subject==='part1'&&fail)throw Object.assign(Error('mail_provider_rejected'),{safeToRetry:true});return {messageId:key,provider:'smtp'};}});assert.equal((await h.worker.process('snapshot_0')).status,'failed');assert.equal(h.data.get('snapshot_0').production_delivery.sent_parts.length,1);fail=false;assert.equal((await h.worker.process('snapshot_0')).status,'sent');assert.deepEqual(attempts,['part0','part1','part1']);});
test('production postpones incomplete carts with removed rows and still verifies completed orders',async()=>{
 const draft={id:'snapshot_0',design:design(),quote:{total:37495}};
 const order={id:77,reservationnumber:'SSK-'+draft.id,currency:'EUR',order_row_taxes_included:true,is_completed:false};
 let rowReads=0;
 const ccv=createCcv({key:'fixture',secret:'fixture',fetcher:async url=>{
  if(url.endsWith('/orderrows/')){rowReads++;return Response.json({items:[]});}
  return Response.json(order);
 }});
 assert.equal((await ccv.order(77,draft,{production:true})).is_completed,false);
 assert.equal(rowReads,0);
 await assert.rejects(()=>ccv.order(77,draft),{message:'checkout_verification_failed',verificationCheck:'row_collection'});
 order.is_completed=true;
 await assert.rejects(()=>ccv.order(77,draft,{production:true}),{message:'checkout_verification_failed',verificationCheck:'row_collection'});
});

test('Base44 native mail uses the SSK recipient and only supported exact attachments',async()=>{
 let input;const mailer=createMailer({env:env({SSK_PRODUCTION_MAIL_PROVIDER:'base44',SSK_PRODUCTION_MAIL_ENABLED:'true'}),nativeSendEmail:async payload=>{input=payload;return {success:true,id:'native_receipt'};}});
 const result=await mailer.send({to:'stranger@example.com',subject:'Order 28803',html:'<p>Specification</p>',attachments:[{filename:'original.webp',content:'QUJD'}]},'ssk:77:abcdef:0');
 assert.equal(input.to,'info@sskeurope.com');assert.equal(input.category,'transactional');assert.deepEqual(input.attachments,[{filename:'original.webp',content:'QUJD'}]);assert.equal(input.from_name,'SSK Europe - Custom Gloves');assert.equal(result.messageId,'native_receipt');
});
test('native archive/attachment count rejects before any delivery attempt',async()=>{
 let sends=0;const mailer=createMailer({env:env({SSK_PRODUCTION_MAIL_PROVIDER:'base44',SSK_PRODUCTION_MAIL_ENABLED:'true'}),nativeSendEmail:async()=>{sends++;return {success:true};}});
 for(const attachments of [[{filename:'source.zip',content:'QUJD'}],Array.from({length:6},()=>({filename:'source.png',content:'QUJD'}))])await assert.rejects(()=>mailer.send({subject:'Order',html:'spec',attachments},'ssk:77:abcdef:0'),/native_attachment_limits/);
 assert.equal(sends,0);
});
test('native transport distinguishes explicit rejection from unknown network outcome',async()=>{
 for(const [status,retry]of [[403,true],[422,true],[500,false]]){const mailer=createMailer({env:env({SSK_PRODUCTION_MAIL_PROVIDER:'base44',SSK_PRODUCTION_MAIL_ENABLED:'true'}),nativeSendEmail:async()=>{throw {status};}});await assert.rejects(()=>mailer.send({subject:'Order',html:'spec',attachments:[]},'ssk:77:abcdef:0'),e=>e.safeToRetry===retry);}
});
test('native ambiguous/error acknowledgements are never classified as sent',async()=>{
 for(const receipt of [{},{status:'error',details:'recipient_not_registered'},'arbitrary text',null,{success:false}]){const mailer=createMailer({env:env({SSK_PRODUCTION_MAIL_PROVIDER:'base44',SSK_PRODUCTION_MAIL_ENABLED:'true'}),nativeSendEmail:async()=>receipt});await assert.rejects(()=>mailer.send({subject:'Order',html:'spec',attachments:[]},'ssk:77:abcdef:0'),e=>e.safeToRetry===false);}
});

test('the customer remark reaches the packet, and a later change is never sent with the old one',async()=>{
 let seen;const h=harness({build:args=>{seen=args.remark;return {subject:'s',html:'h',attachments:[],manifest:{}};}});
 h.order.customer={billingaddress:{full_name:'PRIVATE',comment:' graag een\r\nmaat groter '},deliveryaddress:{comment:'graag een\nmaat groter'}};
 assert.equal((await h.worker.process('snapshot_0')).status,'sent');assert.equal(seen,'graag een\nmaat groter');
 const plain=harness({build:args=>{seen=args.remark;return {};}});plain.order.customer={billingaddress:{comment:null}};
 assert.equal((await plain.worker.process('snapshot_0')).status,'sent');assert.equal(seen,'');
 const late=harness({build:()=>{late.order.customer={billingaddress:{comment:'size 12'}};return {};}});
 assert.equal((await late.worker.process('snapshot_0')).error,'production_order_changed');assert.equal(late.sends,0);
 // a packet prepared before this field existed is built again once a remark is known
 const old=harness({ready:false});await old.worker.process('snapshot_0');const before=old.data.get('snapshot_0').production_delivery.signature;
 old.order.customer={billingaddress:{comment:'size 12'}};await old.worker.process('snapshot_0');
 assert.equal(old.builds,2);assert.notEqual(old.data.get('snapshot_0').production_delivery.signature,before);
});
test('every deployed function only imports files that are deployed with it',async()=>{
 const {readdir}=await import('node:fs/promises');
 for(const name of ['ssk-production-v1','ssk-commerce-v17']) {
  const dir=new URL('../base44/functions/'+name+'/',import.meta.url),lib=new Set(await readdir(new URL('lib/',dir)));
  for(const file of ['index.ts',...[...lib].filter(f=>f.endsWith('.js')&&!f.endsWith('.bundle.js')).map(f=>'lib/'+f)]) {
   const source=await readFile(new URL(file,dir),'utf8');
   for(const [,path] of source.matchAll(/^\s*import\b[^'"\n]*['"](\.[^'"]+)['"]/gm)) {
    const target=new URL(path,new URL(file,dir));
    assert.equal(new URL('.',target).href,new URL('lib/',dir).href,name+'/'+file+' → '+path);
    assert.ok(lib.has(target.pathname.split('/').at(-1)),name+'/'+file+' → '+path);
   }
  }
 }
});

test('candidate query excludes finished/blocked jobs and schedules retry fairly',async()=>{let args;const store=productionStore({filter:async(...a)=>{args=a;return [];}});await store.candidates({at:'2026-11-06T17:00:00Z',mailEnabled:false,limit:50});assert.ok(args[0]['production_delivery.state'].$nin.includes('ready'));assert.ok(args[0]['production_delivery.state'].$nin.includes('bundle_member'));assert.ok(args[0]['production_delivery.state'].$nin.includes('verification_hold'));assert.equal(args[1],'production_delivery.checked_at');assert.equal(args[4].includes('previews'),false);});
function flagCheckout({finalPatch, repriceAtRead=1, initialState, finishFail, deployed=false, flagProductId, extraRows=[]}={}) {
 let reads=0, completed=false, row, details=[];
 const ccv=(deployed?createDeployedCcv:createCcv)({key:'fixture',secret:'fixture',flagProductId,fetcher:async(url,request)=>{
  assert.equal(request.method,'GET','only synthetic read routes are used in this fixture');
  if(url.endsWith('/orderrows/')){
   reads++;
   return Response.json({items:[{...row,...(completed&&reads>=repriceAtRead?finalPatch:{})},...extraRows]});
  }
  return Response.json({id:77,reservationnumber:'SSK-snapshot_0',currency:'EUR',order_row_taxes_included:true,
   is_completed:completed,paid:completed,status:1,ordernumber_full:'28803'});
 }});
 const h=harness({verify:(...args)=>ccv.order(...args),state:initialState,finishFail,onError:d=>details.push(d),workerFactory:deployed?createDeployedProductionWorker:createProductionWorker});
 const d=h.data.get('snapshot_0');
 d.design.flag='Japan';
 d.quote=quoteDesign(d.design);
 assert.equal(d.quote.total,37995);
 const memo=['Snapshot: '+d.id,...specification(d.design).map(([k,v])=>k+': '+v)].join('\n');
 row={order_id:77,product_id:896372573,count:1,price:379.95,total_price:379.95,discount:0,tax:21,memo};
 return {h,d,details,ccv,complete(){completed=true;},get reads(){return reads;}};
}
test('flag at €379.95 survives completed checkout and sends exactly once',async()=>{
 const {h,d,ccv,complete}=flagCheckout();
 assert.equal((await ccv.order(77,d)).verifiedRow.price,379.95);
 complete();
 assert.equal((await h.worker.scan())[0].status,'sent');
 h.advance(24*60*60*1000);
 assert.deepEqual(await h.worker.scan(),[]);
 assert.equal(h.sends,1);
});
test('completed flag with CCV base price, discount or line drift is held, not retried',async()=>{
 for(const [finalPatch,reason] of [
  [{price:374.95,total_price:374.95},['unit_price','line_total']],
  [{discount:5},['discount']],
  [{total_price:374.95},['line_total']],
 ]){
  const f=flagCheckout({finalPatch}); const {d,h,details,ccv,complete}=f;
  assert.equal((await ccv.order(77,d)).verifiedRow.price,379.95);
  complete();
  const [result]=await h.worker.scan();
  assert.equal(result.status,'verification_hold');
  assert.deepEqual(result.verificationPriceFields,reason);
  assert.deepEqual(d.production_delivery.verification_price_fields,reason);
  assert.deepEqual(details[0].verificationPriceFields,reason);
  assert.equal(h.sends+h.builds,0);
  h.advance(3*24*60*60*1000);
  const reads=f.reads;
  assert.equal((await h.worker.process(d.id,{prepareOnly:true})).status,'verification_hold');
  assert.equal((await h.worker.process(d.id)).status,'verification_hold');
  assert.deepEqual(await h.worker.scan(),[]);
  assert.equal(f.reads,reads);
 }
});
test('a late CCV price change blocks mail on the second authoritative read',async()=>{
 const {h,d,complete}=flagCheckout({finalPatch:{price:374.95},repriceAtRead:2});
 complete();
 const [result]=await h.worker.scan();
 assert.equal(result.status,'verification_hold');
 assert.equal(result.phase,'reverify_order');
 assert.equal(d.production_delivery.state,'verification_hold');
 assert.equal(h.builds,1);
 assert.equal(h.sends,0);
});
test('a completed price change after any recorded part remains uncertain',async()=>{
 const {h,complete}=flagCheckout({finalPatch:{price:374.95},initialState:{state:'failed',sent_parts:[{part:0,message_id:'synthetic_receipt'}]}});
 complete();
 assert.equal((await h.worker.scan())[0].status,'uncertain');
 assert.equal(h.sends,0);
});
test('a hold write failure is reported as a failure, never a successful hold',async()=>{
 const {h,complete}=flagCheckout({finalPatch:{price:374.95},finishFail:x=>x.state==='verification_hold'});
 complete();
 assert.equal((await h.worker.scan())[0].status,'failed');
 assert.equal(h.sends,0);
});
test('a held order does not block unrelated work',async()=>{
 const h=harness();
 h.data.set('held_first',{...h.data.get('snapshot_0'),id:'held_first',bundle:['held_first'],production_delivery:{state:'verification_hold'}});
 const good=h.data.get('snapshot_0');
 h.data.delete(good.id);h.data.set(good.id,good);
 const results=await h.worker.scan();
 assert.deepEqual(results.map(x=>[x.id,x.status]),[['snapshot_0','sent']]);
});

test('Base44 deployment files hold the mismatched flag and do not replay',async()=>{
 const {h,ccv,d,complete}=flagCheckout({deployed:true,finalPatch:{price:374.95,total_price:374.95}});
 assert.equal((await ccv.order(77,d)).verifiedRow.price,379.95);
 complete();
 assert.equal((await h.worker.scan())[0].status,'verification_hold');
 h.advance(24*60*60*1000);
 assert.deepEqual(await h.worker.scan(),[]);
 assert.equal(h.sends,0);
});

test('legacy flag with configured flag SKU but missing flag row is held; exact valid flag row sends',async()=>{
 for(const deployed of [false,true]){
  const missing=flagCheckout({flagProductId:999,finalPatch:{price:374.95,total_price:374.95},deployed});missing.complete();
  const result=(await missing.h.worker.scan())[0];
  assert.equal(result.status,'verification_hold');assert.deepEqual(result.verificationPriceFields,['flag_row']);
  const hold=missing.d.production_delivery;assert.equal(hold.order_number,'28803');assert.equal(hold.verification_check,'flag_row');assert.equal(hold.next_attempt_at,null);
  assert.equal(missing.h.sends+missing.h.builds,0);
  const exact=flagCheckout({flagProductId:999,finalPatch:{price:374.95,total_price:374.95},extraRows:[{order_id:77,product_id:999,count:1,price:5,total_price:5,discount:0}],deployed});exact.complete();
  assert.equal((await exact.h.worker.scan())[0].status,'sent');assert.equal(exact.h.sends,1);
 }
});
test('a lost scheduler response after durable hold does not reverify or send',async()=>{
 for(const deployed of [false,true]){
  const f=flagCheckout({finalPatch:{price:374.95,total_price:374.95},deployed});f.complete();
  await f.h.worker.scan(); // Caller loses the response; persistence is the only evidence retained.
  const reads=f.reads, persisted=structuredClone(f.d.production_delivery);
  assert.equal(persisted.state,'verification_hold');assert.equal(persisted.order_number,'28803');
  assert.equal(persisted.message_id,undefined);assert.equal(persisted.sent_parts?.length||0,0);
  f.h.advance(72*60*60*1000);assert.deepEqual(await f.h.worker.scan(),[]);
  assert.equal(f.reads,reads);assert.equal(f.h.sends+f.h.builds,0);assert.deepEqual(f.d.production_delivery,persisted);
 }
});
test('admin Prepare records a durable hold and scheduled scan and manual send remain blocked',async()=>{
 for(const deployed of [false,true]){
  const f=flagCheckout({finalPatch:{price:374.95,total_price:374.95},deployed});f.complete();
  assert.equal((await f.h.worker.process(f.d.id,{prepareOnly:true})).status,'verification_hold');
  const reads=f.reads;f.h.advance(72*60*60*1000);
  assert.deepEqual(await f.h.worker.scan(),[]);
  assert.equal((await f.h.worker.process(f.d.id)).status,'verification_hold');
  assert.equal(f.reads,reads);assert.equal(f.h.sends+f.h.builds,0);
 }
});
test('concurrent admin Prepare and scheduler claims hold one mismatched order only once',async()=>{
 for(const deployed of [false,true]){
  const f=flagCheckout({finalPatch:{price:374.95,total_price:374.95},deployed});f.complete();
  const statuses=await Promise.all([f.h.worker.process(f.d.id,{prepareOnly:true}),f.h.worker.scan()]);
  assert.equal(statuses.flat().filter(x=>x.status==='verification_hold').length,1);
  assert.equal(f.d.production_delivery.state,'verification_hold');assert.equal(f.reads,1);assert.equal(f.h.sends+f.h.builds,0);
  f.h.advance(72*60*60*1000);assert.deepEqual(await f.h.worker.scan(),[]);
 }
});

test('legacy provider receipt alone prevents a completed price mismatch becoming a hold',async()=>{const f=flagCheckout({finalPatch:{price:374.95},initialState:{state:'failed',message_id:'synthetic_receipt'}});f.complete();assert.equal((await f.h.worker.scan())[0].status,'uncertain');assert.equal(f.h.sends,0);});

test('wrong split flag price is held only after checkout is completed; sent/uncertain never reverify',async()=>{
 for(const deployed of [false,true]){
  const wrong=flagCheckout({flagProductId:999,finalPatch:{price:374.95,total_price:374.95},extraRows:[{order_id:77,product_id:999,count:1,price:4,total_price:4,discount:0}],deployed});
  assert.equal((await wrong.h.worker.scan())[0].status,'awaiting_checkout');assert.equal(wrong.reads,0);
  wrong.complete();wrong.h.advance(16*60000);assert.equal((await wrong.h.worker.scan())[0].status,'verification_hold');assert.equal(wrong.h.sends,0);
  for(const state of ['sent','uncertain']){const f=flagCheckout({initialState:{state},deployed});f.complete();assert.equal((await f.h.worker.process(f.d.id,{prepareOnly:true})).status,state);assert.deepEqual(await f.h.worker.scan(),[]);assert.equal(f.reads+f.h.sends+f.h.builds,0);}
 }
});
