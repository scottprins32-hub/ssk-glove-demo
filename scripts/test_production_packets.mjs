import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createProductionWorker,productionDiagnostic} from '../commerce/production/worker.js';
import {productionStore} from '../commerce/production/store.js';
import {createMailer,mailConfiguration} from '../commerce/production/mailer.js';
import {createCcv} from '../commerce/backend/ccv.js';
import {specification} from '../glove_builder/customiser/commerce-contract.js';
import {COLOUR_ORDER} from '../glove_builder/customiser/glove-catalog.js';
// This suite uses injected transport/CCV/storage fixtures exclusively.
// An accidental default HTTP call must fail locally.
globalThis.fetch=()=>{throw Error('fixture_network_disabled');};
const design=()=>({hand:'RHT',size:'11.75"',webType:'H-Web',pad:'None',bullet:7,colors:Object.fromEntries(COLOUR_ORDER.map(k=>[k,'10'])),materials:{},flag:'None',lang:'nl'});
function harness({amount=1,completed=true,enabled=true,ready=true,send,build,finishFail,state,thumbText,verify,save,read,onError}={}) {
 let seq=0,sends=0,builds=0,time=Date.parse('2026-11-06T17:00:00Z');
 const ids=Array.from({length:amount},(_,i)=>'snapshot_'+i),data=new Map(ids.map((id,i)=>[id,{id,status:'ready',ccv_order_id:77,bundle:ids,updated_date:'0',design:{...design(),...(thumbText?{thumbText}:{})},quote:{total:37495},previews:[],...(i===0&&state?{production_delivery:state}:{})}]));
 const store={get:async id=>structuredClone(data.get(id)),cas:async(row,value)=>{const d=data.get(row.id);if(d.updated_date!==row.updated_date)return false;Object.assign(d,{production_delivery:structuredClone(value),updated_date:String(++seq)});return true;},finish:async(id,claim,value)=>{if(finishFail?.(value)||data.get(id).production_delivery?.claim!==claim||!['processing','sending'].includes(data.get(id).production_delivery?.state))return false;Object.assign(data.get(id),{production_delivery:structuredClone(value),updated_date:String(++seq)});return true;},candidates:async()=>[...data.values()]};
 const order={id:77,is_completed:completed,status:1,ordernumber_full:'28803',verifiedRows:ids.map((_,i)=>({count:i+1}))};
 const packet={subject:'SSK order',html:'<p>Original packet</p>',attachments:[],manifest:{}};
 let savedPacket=packet;
 const worker=createProductionWorker({store,ccv:{order:async(id,d,opts)=>{assert.equal(opts.production,true);if(verify)await verify();return structuredClone(order);}},buildPacket:async args=>{builds++;const built=build?await build(args):packet;
 return {...built,manifest:{orderId:args.order.id,designs:args.drafts.map(d=>({id:d.id,quantity:d.quantity,specification:specification(d.design)}))}};},files:{save:async(name,data)=>{if(save)await save(name,data);savedPacket=structuredClone(data);return 'mp/private/app/package.json';},read:async()=>read?read(structuredClone(savedPacket)):structuredClone(savedPacket)},mailer:{enabled,ready,send:async(...args)=>{sends++;return send?send(...args):{messageId:'message_1',provider:'smtp'};}},onError,now:()=>new Date(time),id:()=>String(++seq)});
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
test('explicit non-delivery can retry using the exact saved packet',async()=>{let fail=true;const h=harness({send:async()=>{if(fail)throw Object.assign(Error('mail_provider_rejected'),{safeToRetry:true});return {messageId:'ok',provider:'resend'};}});assert.equal((await h.worker.process('snapshot_0')).status,'failed');fail=false;assert.equal((await h.worker.process('snapshot_0')).status,'retry_wait');h.advance(5*60000);assert.equal((await h.worker.process('snapshot_0')).status,'sent');assert.equal(h.builds,1);});
test('lost receipt persistence remains uncertain, never retryable',async()=>{const h=harness({finishFail:v=>v.state==='sent'});assert.equal((await h.worker.process('snapshot_0')).status,'uncertain');assert.equal(h.data.get('snapshot_0').production_delivery.state,'uncertain');assert.equal(h.sends,1);});
test('stale send claims require reconciliation, stale generation claims can retry',async()=>{for(const from of ['sending','processing']){const h=harness({state:{state:from,claim:'old',claimed_at:'2026-11-06T16:00:00Z'}});assert.equal((await h.worker.process('snapshot_0')).status,from==='sending'?'uncertain':'failed');assert.equal(h.sends,0);}});
test('failed prepared-state persistence is never reported as ready',async()=>{const h=harness({ready:false,finishFail:v=>v.state==='ready'});assert.equal((await h.worker.process('snapshot_0')).status,'failed');});
test('invalid bundles and generation errors cannot send or expose arbitrary errors',async()=>{const h=harness({build:()=>{throw Error('https://private.example/token');}});const r=await h.worker.process('snapshot_0');assert.equal(r.error,'production_unavailable');assert.equal(h.sends,0);const h2=harness({amount:2});h2.data.get('snapshot_1').ccv_order_id=88;assert.equal((await h2.worker.process('snapshot_0')).error,'production_bundle_invalid');});
test('worker rechecks completion and quantities immediately before transmission',async()=>{const h=harness({build:()=>{h.order.verifiedRows[0].count=2;return {subject:'Order',html:'fixture',attachments:[]};}});assert.equal((await h.worker.process('snapshot_0')).error,'production_order_changed');assert.equal(h.sends,0);});
test('candidate query excludes finished/blocked jobs and schedules retry fairly',async()=>{let args;const store=productionStore({filter:async(...a)=>{args=a;return [];}});await store.candidates({at:'2026-11-06T17:00:00Z',mailEnabled:false,limit:50});assert.ok(args[0]['production_delivery.state'].$nin.includes('ready'));assert.ok(args[0]['production_delivery.state'].$nin.includes('bundle_member'));assert.ok(args[0]['production_delivery.state'].$nin.includes('retry_exhausted'));assert.equal(args[1],'production_delivery.checked_at');assert.equal(args[4].includes('previews'),false);});
test('schema explicitly preserves private delivery state and admin-only access',async()=>{const schema=JSON.parse(await readFile(new URL('../base44/entities/GloveOrderDraft.jsonc',import.meta.url)));assert.equal(schema.properties.production_delivery.type,'object');for(const op of ['read','create','update','delete'])assert.deepEqual(schema.rls[op],{user_condition:{role:'admin'}});});
test('transport is disabled by default and recipient cannot be configured by client',async()=>{assert.equal(mailConfiguration(()=>undefined).ready,false);const m=createMailer({env:()=>undefined});assert.equal(m.recipient,'info@sskeurope.com');await assert.rejects(()=>m.send({},'ssk:1234567890'),/mail_connection_required/);});
const env=values=>name=>values[name];
test('Resend uses fixed recipient, inline images, PDF/ZIP and idempotency',async()=>{let request;const m=createMailer({env:env({SSK_PRODUCTION_MAIL_PROVIDER:'resend',SSK_RESEND_API_KEY:'fixture',SSK_PRODUCTION_FROM:'orders@sskeurope.com',SSK_PRODUCTION_MAIL_ENABLED:'true'}),fetcher:async(url,init)=>{request={url,...init};return Response.json({id:'mail_1'});}});await m.send({subject:'Order 28803',html:'<p>Images</p>',attachments:[{filename:'original.zip',content:'QUJD',content_type:'application/zip'},{filename:'view.png',content:'QUJD',content_type:'image/png',content_id:'view'}]},'ssk:77:abcdef');const body=JSON.parse(request.body);assert.deepEqual(body.to,['info@sskeurope.com']);assert.equal(body.attachments[1].content_id,'view');assert.equal(request.headers['Idempotency-Key'],'ssk:77:abcdef');assert.equal(request.redirect,'manual');});
test('SMTP enforces certificate verification and never sends to Japan or a customer',async()=>{let options,message;const m=createMailer({env:env({SSK_PRODUCTION_MAIL_PROVIDER:'smtp',SSK_SMTP_HOST:'mail.ssktest.invalid',SSK_SMTP_USER:'user',SSK_SMTP_PASSWORD:'fixture',SSK_PRODUCTION_FROM:'orders@sskeurope.com',SSK_PRODUCTION_MAIL_ENABLED:'true',SSK_SMTP_PORT:'587'}),smtpTransport:config=>{options=config;return {sendMail:async msg=>{message=msg;return {accepted:['info@sskeurope.com'],messageId:'m'};},close(){}};}});await m.send({subject:'Order',html:'<p>Original</p>',attachments:[]},'ssk:77:abcdef');assert.equal(options.requireTLS,true);assert.equal(options.tls.rejectUnauthorized,true);assert.equal(message.to,'info@sskeurope.com');assert.equal(message.cc,undefined);assert.equal(message.bcc,undefined);});
test('production verification accepts an exact quantity without weakening checkout verification',async()=>{const d={id:'snapshot_0',design:design(),quote:{total:37495}};const memo=['Snapshot: '+d.id,...specification(d.design).map(([k,v])=>k+': '+v)].join('\n');let count=2;const ccv=createCcv({key:'fixture',secret:'fixture',fetcher:async url=>Response.json(url.endsWith('/orderrows/')?{items:[{order_id:77,product_id:896372573,count,price:374.95,total_price:374.95*count,discount:0,tax:21,memo},{order_id:77,product_id:1,count:1}]}:{id:77,reservationnumber:'SSK-'+d.id,currency:'EUR',order_row_taxes_included:true})});assert.equal((await ccv.order(77,d,{production:true})).verifiedRows[0].count,2);await assert.rejects(()=>ccv.order(77,d),/checkout_verification_failed/);for(const qty of [0,100,1.5]){count=qty;await assert.rejects(()=>ccv.order(77,d,{production:true}),/checkout_verification_failed/);}});
test('partial multi-message delivery retries only the undelivered part',async()=>{let fail=true,attempts=[];const h=harness({build:()=>({subject:'order',html:'original',attachments:[],messages:[{subject:'part0',html:'0',attachments:[]},{subject:'part1',html:'1',attachments:[]}]}),send:async(packet,key)=>{attempts.push(packet.subject);if(packet.subject==='part1'&&fail)throw Object.assign(Error('mail_provider_rejected'),{safeToRetry:true});return {messageId:key,provider:'smtp'};}});assert.equal((await h.worker.process('snapshot_0')).status,'failed');assert.equal(h.data.get('snapshot_0').production_delivery.sent_parts.length,1);fail=false;assert.equal((await h.worker.process('snapshot_0')).status,'retry_wait');h.advance(5*60000);assert.equal((await h.worker.process('snapshot_0')).status,'sent');assert.deepEqual(attempts,['part0','part1','part1']);});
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

test('bounded retry backoff is persistent; neither scan nor manual prepare bypasses it',async()=>{
 const h=harness({verify:()=>{throw Object.assign(Error('shop_unavailable'),{upstreamStatus:503});}});
 for(const [index,minutes] of [5,15,60,180].entries()){
  const result=await h.worker.process('snapshot_0');
  assert.equal(result.status,'failed');assert.equal(result.phase,'verify_order');assert.equal(result.error,'shop_unavailable');assert.equal(result.upstreamStatus,503);
  assert.equal(result.retryCount,index+1);
  assert.deepEqual(await h.worker.scan(),[]);
  assert.equal((await h.worker.process('snapshot_0',{prepareOnly:true})).status,'retry_wait');
  h.advance(minutes*60000);
 }
 assert.equal((await h.worker.process('snapshot_0')).status,'retry_exhausted');
 h.advance(24*60*60000);assert.deepEqual(await h.worker.scan(),[]);
 assert.equal((await h.worker.process('snapshot_0')).status,'retry_exhausted');assert.equal(h.sends,0);
});
test('stale processing claim cannot resume and send after being revoked',async()=>{
 let resume,started;const paused=new Promise(r=>resume=r),entered=new Promise(r=>started=r);
 const h=harness({build:async()=>{started();await paused;return {subject:'fixture',html:'fixture',attachments:[]};}});
 const old=h.worker.process('snapshot_0');await entered;h.advance(11*60000);
 assert.equal((await h.worker.process('snapshot_0')).status,'failed');
 assert.equal(h.data.get('snapshot_0').production_delivery.claim,null);
 resume();await old;assert.equal(h.sends,0);assert.equal(h.data.get('snapshot_0').production_delivery.state,'failed');
});
test('stale sending claim cannot send an additional part or overwrite quarantine',async()=>{
 let resume,started;const paused=new Promise(r=>resume=r),entered=new Promise(r=>started=r);
 const h=harness({build:()=>({subject:'order',html:'fixture',attachments:[],messages:[{subject:'a',html:'a',attachments:[]},{subject:'b',html:'b',attachments:[]}]}),
  send:async()=>{started();await paused;return {messageId:'accepted',provider:'smtp'};}});
 const old=h.worker.process('snapshot_0');await entered;h.advance(11*60000);
 assert.equal((await h.worker.process('snapshot_0')).status,'uncertain');
 resume();await old;assert.equal(h.sends,1);assert.equal(h.data.get('snapshot_0').production_delivery.state,'uncertain');
});
test('failed replacement upload clears old packet pointer before retry',async()=>{
 let fail=false;
 const h=harness({save:()=>{if(fail)throw Error('packet_storage_timeout');}});
 assert.equal((await h.worker.process('snapshot_0',{prepareOnly:true})).status,'ready');
 const old=h.data.get('snapshot_0').production_delivery.signature;
 h.order.verifiedRows[0].count=2;fail=true;
 assert.equal((await h.worker.process('snapshot_0')).error,'packet_storage_timeout');
 const state=h.data.get('snapshot_0').production_delivery;
 assert.notEqual(state.signature,old);assert.equal(state.file_uri,null);assert.equal(h.sends,0);
 fail=false;h.advance(5*60000);
 assert.equal((await h.worker.process('snapshot_0')).status,'sent');assert.equal(h.builds,3);assert.equal(h.sends,1);
});
test('changed saved packet after partial delivery is quarantined, never rebuilt or resent',async()=>{
 let fail=true,corrupt=false;
 const h=harness({build:()=>({subject:'order',html:'fixture',attachments:[],messages:[{subject:'a',html:'a',attachments:[]},{subject:'b',html:'b',attachments:[]}]}),
  send:async message=>{if(fail&&message.subject==='b')throw Object.assign(Error('mail_provider_rejected'),{safeToRetry:true});return {messageId:'id-a',provider:'smtp'};},
  read:packet=>{if(corrupt)packet.messages.reverse();return packet;}});
 assert.equal((await h.worker.process('snapshot_0')).status,'failed');
 fail=false;corrupt=true;h.advance(5*60000);
 assert.equal((await h.worker.process('snapshot_0')).status,'uncertain');
 assert.equal(h.sends,2);assert.equal(h.builds,1);
});
test('legacy saved packet without matching manifest cannot be sent',async()=>{
 let corrupt=false;
 const h=harness({read:packet=>{if(corrupt)packet.manifest.designs[0].quantity=99;return packet;}});
 assert.equal((await h.worker.process('snapshot_0',{prepareOnly:true})).status,'ready');
 delete h.data.get('snapshot_0').production_delivery.packet_hash;corrupt=true;
 assert.equal((await h.worker.process('snapshot_0')).error,'production_packet_changed');assert.equal(h.sends,0);
});
test('preflight checks ALL messages before first send',async()=>{
 const h=harness({build:()=>({subject:'order',html:'a',attachments:[],messages:[{subject:'a',html:'a',attachments:[]},{subject:'b',html:'b',attachmentNames:['missing.pdf']}]})});
 assert.equal((await h.worker.process('snapshot_0')).error,'packet_attachment_missing');assert.equal(h.sends,0);
});
test('explicit rejection preserves provider status without provider contents; unknown outcomes do not retry',async()=>{
 const secret='customer@example.invalid Bearer fictional-token';
 const native=createMailer({env:env({SSK_PRODUCTION_MAIL_PROVIDER:'base44',SSK_PRODUCTION_MAIL_ENABLED:'true'}),
  nativeSendEmail:async()=>{throw {status:422,response:{data:{message:secret}},message:secret};}});
 const d=await native.send({subject:'fixture',html:'fixture',attachments:[]},'ssk:77:abcdef:0').catch(e=>e);
 assert.equal(d.safeToRetry,true);assert.equal(d.providerStatus,422);assert.equal(d.providerReason,undefined);
 const logs=[];const h=harness({send:async()=>{throw d;},onError:e=>logs.push(e)});
 const r=await h.worker.process('snapshot_0');assert.equal(r.status,'failed');assert.equal(r.providerStatus,422);
 assert.ok(!JSON.stringify({r,logs,state:h.data.get('snapshot_0').production_delivery}).includes(secret));
 assert.deepEqual(productionDiagnostic(secret,{message:secret,verificationCheck:secret,providerStatus:secret}),{phase:'claim',error:'production_unavailable'});
});
test('store compares claim and state even if updated_date has insufficient resolution',async()=>{
 let row={id:'fixture',updated_date:'same',production_delivery:{}};
 const entity={get:async()=>structuredClone(row),updateMany:async(filter,update)=>{
  const read=k=>k.split('.').reduce((v,key)=>v?.[key],row);
  if(!Object.entries(filter).every(([k,v])=>v?.$exists===false?read(k)===undefined:read(k)===v))return {updated:0};
  row={...row,...structuredClone(update.$set)};return {updated:1};
 }};
 const store=productionStore(entity),old=await entity.get();
 assert.equal(await store.cas(old,{claim:'a',state:'processing'}),true);
 assert.equal(await store.cas(old,{claim:'b',state:'processing'}),false);
 const active=await entity.get();
 assert.equal(await store.cas(active,{claim:null,state:'failed'}),true);
 assert.equal(await store.finish('fixture','a',{claim:'a',state:'sending'}),false);
});
test('deployed worker, mailer and store exactly mirror canonical sources',async()=>{
 for(const [canonical,generated] of [['worker.js','worker.js'],['mailer.js','mailer.js'],['store.js','production-store.js']]){
  const src=await readFile(new URL('../commerce/production/'+canonical,import.meta.url),'utf8');
  const actual=await readFile(new URL('../base44/functions/ssk-production-v1/lib/'+generated,import.meta.url),'utf8');
  assert.equal(actual,'// Generated by scripts/build-order-packet.mjs. Edit canonical source.\n'+src.replaceAll('../../glove_builder/customiser/','./').replaceAll('../backend/service.js','./service.js'));
 }
});
test('Resend rejection vs ambiguous response retains only numeric HTTP status',async()=>{
 for(const [status,safe] of [[429,true],[503,false]]){
  const m=createMailer({env:env({SSK_PRODUCTION_MAIL_PROVIDER:'resend',SSK_RESEND_API_KEY:'fictional',SSK_PRODUCTION_FROM:'sender@example.invalid',SSK_PRODUCTION_MAIL_ENABLED:'true'}),
   fetcher:async()=>Response.json({message:'fictional private data'},{status})});
  await assert.rejects(()=>m.send({subject:'fixture',html:'fixture',attachments:[]},'ssk:77:abcdef:0'),e=>e.safeToRetry===safe&&e.providerStatus===status&&!e.providerReason);
 }
});
test('SMTP connection errors during DATA are ambiguous, not automatically retryable',async()=>{
 for(const [command,safe] of [['CONN',true],['DATA',false],['',false]]){
  const m=createMailer({env:env({SSK_PRODUCTION_MAIL_PROVIDER:'smtp',SSK_SMTP_HOST:'mail.example.invalid',SSK_SMTP_USER:'fixture',SSK_SMTP_PASSWORD:'fixture',SSK_PRODUCTION_FROM:'sender@example.invalid',SSK_PRODUCTION_MAIL_ENABLED:'true'}),
   smtpTransport:()=>({sendMail:async()=>{throw {code:'ECONNECTION',command};},close(){}})});
  await assert.rejects(()=>m.send({subject:'fixture',html:'fixture',attachments:[]},'ssk:77:abcdef:0'),e=>e.safeToRetry===safe);
 }
});
