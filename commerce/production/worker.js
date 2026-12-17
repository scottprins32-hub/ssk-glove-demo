import {tokenHash} from '../backend/service.js';
import {specification} from '../../glove_builder/customiser/commerce-contract.js';
const VERSION='factory-packet-v2'; // Keep existing delivery signatures/idempotency keys valid.
const TERMINAL=['sent','uncertain','cancelled','synthetic_skipped','retry_exhausted'];
const ACTIVE=['processing','sending'];
const RETRY_MINUTES=[5,15,60,180]; // Initial attempt + at most four scheduled retries.
const ERROR_CODES=new Set([
 'production_unavailable','production_bundle_invalid','production_claim_lost','production_order_changed',
 'production_partially_sent_order_changed','production_packet_invalid','production_packet_changed',
 'previous_run_interrupted','checkout_verification_failed','checkout_not_connected','invalid_checkout_response',
 'invalid_order_id','shop_unavailable','shop_access_denied','packet_storage_timeout','packet_storage_failed',
 'packet_storage_invalid','packet_storage_too_large','packet_attachment_missing','native_attachment_limits',
 'native_mail_rejected','mail_connection_required','mail_outcome_unknown','mail_provider_rejected',
 'mail_sender_invalid','smtp_configuration_invalid','invalid_delivery_key',
]);
const PHASES=new Set(['claim','bundle','verify_order','signature','read_packet','build_packet','store_packet',
 'validate_packet','persist_ready','recheck_order','persist_sending','send_part','persist_receipt','persist_sent']);
const CHECKS=new Set(['order_id','reservation','currency_or_tax_mode','row_collection','unlinked_custom_row',
 'snapshot_row_count','row_identity','row_quantity','row_price','row_tax','row_snapshot','row_specification']);
const safeError=e=>ERROR_CODES.has(e?.message)?e.message:'production_unavailable';
const httpStatus=value=>Number.isInteger(value)&&value>=100&&value<=599?value:undefined;
const attempts=value=>Number.isSafeInteger(value)&&value>=0?Math.min(value,RETRY_MINUTES.length+1):0;
const synthetic=d=>/^(?:QA(?:\s|$)|ACCEPTANCE(?:\s|$)|DO NOT FULFIL(?:\s|$))/i.test(d.design?.thumbText||'');
// Never emit exception strings, provider response bodies, stack frames, recipients,
// order/snapshot IDs, links, or order contents to scheduled/public diagnostics.
export function productionDiagnostic(phase,error) {
 const verificationCheck=CHECKS.has(error?.verificationCheck)?error.verificationCheck:undefined;
 const providerStatus=httpStatus(error?.providerStatus),upstreamStatus=httpStatus(error?.upstreamStatus);
 return {phase:PHASES.has(phase)?phase:'claim',error:safeError(error),
  ...(verificationCheck?{verificationCheck}:{}),...(providerStatus?{providerStatus}:{}),
  ...(upstreamStatus?{upstreamStatus}:{})};
}
// Base44 can return [] for an unset bundle on a single-glove order.
export const productionBundle = row =>
 Array.isArray(row.bundle) && row.bundle.length > 0 ? row.bundle : [row.id];
function packetMessages(packet,order,drafts) {
 if(!packet||!Array.isArray(packet.attachments))throw Error('production_packet_invalid');
 const manifest=packet.manifest;
 if(manifest?.orderId!==order.id||!Array.isArray(manifest.designs)||manifest.designs.length!==drafts.length||
  manifest.designs.some((entry,i)=>entry?.id!==drafts[i].id||entry.quantity!==Number(order.verifiedRows[i].count)||
   JSON.stringify(entry.specification)!==JSON.stringify(specification(drafts[i].design))))throw Error('production_packet_changed');
 if(packet.messages!==undefined&&(!Array.isArray(packet.messages)||!packet.messages.length))throw Error('production_packet_invalid');
 const messages=packet.messages||[packet];
 return messages.map(message=>{
  if(!message||typeof message.subject!=='string'||!message.subject||typeof message.html!=='string')throw Error('production_packet_invalid');
  if(message.attachmentNames!==undefined){
   if(!Array.isArray(message.attachmentNames))throw Error('production_packet_invalid');
   const attachments=message.attachmentNames.map(name=>packet.attachments.find(a=>a.filename===name));
   if(attachments.some(a=>!a))throw Error('packet_attachment_missing');
   return {...message,attachments};
  }
  if(!Array.isArray(message.attachments))throw Error('production_packet_invalid');
  return message;
 });
}
export function createProductionWorker({store,ccv,buildPacket,files,mailer,onError=()=>{},now=()=>new Date(),id=()=>crypto.randomUUID()}) {
 const stamp=()=>now().toISOString(),later=minutes=>new Date(now().getTime()+minutes*60000).toISOString();
 const report=detail=>{try{onError(detail);}catch{/* Diagnostics must not change delivery state. */}};
 function failure(previous,phase,error,{uncertain=false}={}) {
  const diagnostic=productionDiagnostic(phase,error),retry_count=attempts(previous.retry_count)+1;
  const state=uncertain?'uncertain':retry_count>RETRY_MINUTES.length?'retry_exhausted':'failed';
  return {state,error:diagnostic.error,diagnostic,retry_count,next_attempt_at:state==='failed'?later(RETRY_MINUTES[retry_count-1]):null};
 }
 const outcome=value=>({status:value.state,...value.diagnostic,retryCount:value.retry_count,
  ...(value.next_attempt_at?{nextAttemptAt:value.next_attempt_at}:{})});
 async function process(leadId,{prepareOnly=false}={}) {
  const lead=await store.get(leadId);
  if(!lead?.ccv_order_id||!['ready','ordered'].includes(lead.status))return {status:'not_transferred'};
  const previous=lead.production_delivery||{};
  if(TERMINAL.includes(previous.state))return {status:previous.state};
  if(ACTIVE.includes(previous.state)) {
   if(!Number.isFinite(Date.parse(previous.claimed_at))||now().getTime()-Date.parse(previous.claimed_at)>600000) {
    // Revoke the claim atomically. An old invocation must never resurrect
    // this state or send another part after a timeout/reconciliation.
    const value=failure(previous,previous.state==='sending'?'send_part':'claim',Error('previous_run_interrupted'),{uncertain:previous.state==='sending'});
    if(!await store.cas(lead,{...previous,...value,claim:null,checked_at:stamp()}))return {status:'busy'};
    report(value.diagnostic);
    return outcome(value);
   }
   return {status:previous.state};
  }
  if(previous.state==='failed'&&Date.parse(previous.next_attempt_at)>now().getTime())return {status:'retry_wait'};
  const ids=productionBundle(lead);
  const claim=id(),state={...previous,state:'processing',claim,claimed_at:stamp(),checked_at:stamp(),next_attempt_at:later(5),version:VERSION,error:null,diagnostic:null,provider_error:null,provider_status:null};
  if(!await store.cas(lead,state))return {status:'busy'};
  let sending=false,phase='bundle';
  const finish=async(value)=>{
   const next={...state,...value,checked_at:stamp(),claimed_at:stamp()};
   if(!await store.finish(lead.id,claim,next))throw Error('production_claim_lost');
   Object.assign(state,next);
  };
  try {
   if(previous.sent_parts!==undefined&&!Array.isArray(previous.sent_parts))throw Error('production_partially_sent_order_changed');
   if(!ids.length||ids.length>6||new Set(ids).size!==ids.length)throw Error('production_bundle_invalid');
   if(ids[0]!==lead.id){
    if(previous.sent_parts?.length)throw Error('production_partially_sent_order_changed');
    await finish({state:'bundle_member'});return {status:'bundle_member'};
   }
   const drafts=await Promise.all(ids.map(x=>x===lead.id?lead:store.get(x)));
   if(drafts.some(d=>!d||d.ccv_order_id!==lead.ccv_order_id||!['ready','ordered'].includes(d.status)||JSON.stringify(productionBundle(d))!==JSON.stringify(ids)))throw Error('production_bundle_invalid');
   if(drafts.some(synthetic)){
    if(previous.sent_parts?.length)throw Error('production_partially_sent_order_changed');
    await finish({state:'synthetic_skipped'});return {status:'synthetic_skipped'};
   }
   phase='verify_order';const order=await ccv.order(lead.ccv_order_id,drafts,{production:true});
   if(Number(order.status)===8||order.is_completed!==true){
    if(previous.sent_parts?.length)throw Error('production_partially_sent_order_changed');
    if(Number(order.status)===8){await finish({state:'cancelled'});return {status:'cancelled'};}
    await finish({state:'awaiting_checkout',retry_count:0,next_attempt_at:later(15)});return {status:'awaiting_checkout'};
   }
   phase='signature';const signature=await tokenHash(JSON.stringify({version:VERSION,format:mailer.format||null,order:order.id,designs:drafts.map(d=>[d.id,d.design,d.quote]),quantities:order.verifiedRows.map(r=>Number(r.count))}));
   if(previous.sent_parts?.length&&(previous.signature!==signature||!previous.file_uri))throw Error('production_partially_sent_order_changed');
   const samePacket=previous.signature===signature;
   // Clear stale packet metadata BEFORE recording a new signature. Otherwise
   // a failed upload can associate old attachments with a new order signature.
   Object.assign(state,{signature,sent_parts:samePacket?(previous.sent_parts||[]):[],
    file_uri:samePacket?(previous.file_uri||null):null,packet_hash:samePacket?(previous.packet_hash||null):null,
    order_number:String(order.ordernumber_full||order.ordernumber||order.order_number||order.id)});
   let packet;phase='read_packet';
   if(state.file_uri){
    packet=await files.read(state.file_uri);
    if(state.packet_hash&&await tokenHash(JSON.stringify(packet))!==state.packet_hash)throw Error('production_packet_changed');
   }else{
    const normalized=drafts.map((d,i)=>({...d,quantity:Number(order.verifiedRows[i].count),previews:d.previews.map(p=>p.available?{...p,dataUrl:p.dataUrl||p.chunks?.join('')}:p)}));
    phase='build_packet';const built=await buildPacket({order,drafts:normalized});
    packet={messages:built.messages,subject:built.subject,html:built.html,attachments:built.attachments,manifest:built.manifest};
   }
   phase='validate_packet';const messages=packetMessages(packet,order,drafts);
   if(!Array.isArray(state.sent_parts)||new Set(state.sent_parts.map(p=>p?.part)).size!==state.sent_parts.length||
    state.sent_parts.some(p=>!Number.isInteger(p?.part)||p.part<0||p.part>=messages.length||typeof p.message_id!=='string'||!p.message_id))throw Error('production_packet_changed');
   state.packet_hash=await tokenHash(JSON.stringify(packet));
   if(!state.file_uri){phase='store_packet';const uri=await files.save('SSK-'+state.order_number+'-production.json',packet);if(typeof uri!=='string'||!uri)throw Error('packet_storage_failed');state.file_uri=uri;}
   if(prepareOnly||!mailer.enabled||!mailer.ready) {
    phase='persist_ready';await finish({state:'ready',prepared_at:stamp(),error:mailer.ready?null:'mail_connection_required'});
    return {status:'ready',orderId:order.id,orderNumber:state.order_number,designs:drafts.length,mailConnected:mailer.ready};
   }
   // Recheck the authoritative order and persist the exact packet and sending
   // state before trying any transport. There is no network send in a retry loop.
   phase='recheck_order';const latest=await ccv.order(order.id,drafts,{production:true});
   if(latest.is_completed!==true||Number(latest.status)===8||JSON.stringify(latest.verifiedRows.map(r=>Number(r.count)))!==JSON.stringify(order.verifiedRows.map(r=>Number(r.count))))throw Error('production_order_changed');
   phase='persist_sending';await finish({state:'sending'});sending=true;
   for(let part=0;part<messages.length;part++) {
    if(state.sent_parts.some(p=>p.part===part))continue;
    phase='send_part';
    let receipt;
    try{receipt=await mailer.send(messages[part],'ssk:'+order.id+':'+signature+':'+part);}
    catch(error) {
     const value=failure(state,phase,error,{uncertain:error?.safeToRetry!==true});
     await finish(value);report(value.diagnostic);return outcome(value);
    }
    if(typeof receipt?.messageId!=='string'||!receipt.messageId)throw Error('mail_outcome_unknown');
    state.sent_parts.push({part,message_id:receipt.messageId,provider:receipt.provider});
    phase='persist_receipt';await finish({state:'sending'});
   }
   phase='persist_sent';await finish({state:'sent',sent_at:stamp(),message_id:state.sent_parts.map(p=>p.message_id).join(','),provider:state.sent_parts[0]?.provider,error:null,diagnostic:null,next_attempt_at:null});
   return {status:'sent',orderId:order.id,messageId:state.sent_parts.map(p=>p.message_id).join(',')};
  } catch(error) {
   // A storage error after an accepted mail, missing/changed partial packet,
   // or any unclassified send outcome requires reconciliation, not resending.
   const uncertain=sending||error?.message==='production_partially_sent_order_changed'||
    (previous.sent_parts?.length&&['production_packet_changed','production_packet_invalid','packet_attachment_missing'].includes(error?.message));
   const value=failure(state,phase,error,{uncertain:!!uncertain});
   report(value.diagnostic);
   try{await finish(value);}catch{
    // Do not claim a safe failure if the durable transition was not confirmed.
    // The existing active claim will block other sends until stale recovery.
    const lost=productionDiagnostic(phase,Error('production_claim_lost'));report(lost);
    return {...outcome(value),...lost,status:uncertain?'uncertain':'failed'};
   }
   return outcome(value);
  }
 }
 async function scan() {
  const rows=await store.candidates({at:stamp(),mailEnabled:mailer.enabled&&mailer.ready,limit:50});
  const results=[];
  for(const row of rows) {
   if([...TERMINAL,'bundle_member'].includes(row.production_delivery?.state))continue;
   if(row.production_delivery?.state==='ready'&&(!mailer.enabled||!mailer.ready))continue;
   if(row.production_delivery?.next_attempt_at>stamp())continue;
   try{results.push({id:row.id,...await process(row.id)});}
   catch(error){const diagnostic=productionDiagnostic('claim',error);report(diagnostic);results.push({id:row.id,status:'failed',...diagnostic});}
   if(results.length===3)break;
  }
  return results;
 }
 return {process,scan};
}
