import {CommerceError,validateDesign,validatePreviews,quoteDesign,designCode,specification,SHOP,safeCheckoutUrl} from '../../glove_builder/customiser/commerce-contract.js';
const encoder=new TextEncoder();
// Optional shop annotations must not hold a completed basket transfer open.
export async function withDeliveryBudget(work,timeoutMs=2000){
  const controller=new AbortController();let timer;
  try{return await Promise.race([Promise.resolve().then(()=>work(controller.signal)),new Promise((_,reject)=>{
    timer=setTimeout(()=>{controller.abort();reject(new CommerceError('design_delivery_unavailable',503));},timeoutMs);
  })]);}finally{clearTimeout(timer);}
}
export async function tokenHash(token) {
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256',encoder.encode(token)))].map(x=>x.toString(16).padStart(2,'0')).join('');
}
const token=()=>[...crypto.getRandomValues(new Uint8Array(32))].map(x=>x.toString(16).padStart(2,'0')).join('');
async function matches(value,expected) {
  if(typeof value!=='string'||!/^[a-f0-9]{64}$/.test(value)||!expected) return false;
  const hashed=await tokenHash(value);let difference=0;
  for(let i=0;i<64;i++) difference|=hashed.charCodeAt(i)^expected.charCodeAt(i);
  return difference===0;
}
export function createCommerce({store,ccv,requireAdmin,now=()=>new Date(),appUrl,checkoutEnabled=false,acceptanceTestsEnabled=false}) {
  const publicDraft=async d=>({id:d.id,reference:d.reference,design:d.design,quote:d.quote,previews:store.publicPreviews?await store.publicPreviews(d.previews):d.previews,
    expiresAt:d.expires_at,specification:specification(d.design)});
  // A domain-separated read-only capability. It cannot be used as either the
  // customer's view token or checkout token, and needs no new persisted field.
  const productionToken=d=>{
    if(!/^[a-f0-9]{64}$/.test(d.checkout_hash||''))throw new CommerceError('design_not_found',404);
    return tokenHash('SSK-PRODUCTION-v1|'+d.checkout_hash);
  };
  const productionExpiry=d=>new Date(Date.parse(d.created_date)+365*86400000);
  async function productionLink(d) {
    const url=new URL('production.html',appUrl);url.hash=d.id+'.'+await productionToken(d);return url.href;
  }
  const productionLinks=async drafts=>Promise.all(drafts.map(async d=>({id:d.id,reference:d.reference,url:await productionLink(d)})));
  async function deliver(drafts,orderId){
    const links=await productionLinks(drafts);
    if(!ccv.attachProductionLinks)throw new CommerceError('design_delivery_unavailable',503);
    const result=await withDeliveryBudget(signal=>ccv.attachProductionLinks(orderId,links,{signal}));
    return {orderId,links,delivery:result};
  }
  async function save(design,previews,clientFingerprint) {
    const hour=now().toISOString().slice(0,13);
    if(!await store.reserveRate(clientFingerprint,hour))throw new CommerceError('too_many_designs',429);
    const viewToken=token(),checkoutToken=token();
    const draft=await store.create({reference:designCode(design),design,previews,quote:quoteDesign(design),
      view_hash:await tokenHash(viewToken),checkout_hash:await tokenHash(checkoutToken),status:'draft',
      client_hash:clientFingerprint,expires_at:new Date(now().getTime()+30*86400000).toISOString()});
    return {id:draft.id,reference:draft.reference,viewToken,checkoutToken};
  }
  async function load(body,kind) {
    if(typeof body.id!=='string'||!/^[a-zA-Z0-9_-]{8,80}$/.test(body.id)) throw new CommerceError('design_not_found',404);
    const d=await store.get(body.id);
    if(!d||!await matches(body.token,d[kind+'_hash'])) throw new CommerceError('design_not_found',404);
    if(new Date(d.expires_at)<=now()) throw new CommerceError('design_expired',410);
    return d;
  }
  // The gloves of one checkout: {id, token} for one, {items: [...]} for more.
  const MAX_ITEMS=6;
  async function loadItems(body,kind) {
    const items=Array.isArray(body.items)?body.items:[{id:body.id,token:body.token}];
    if(!items.length||items.length>MAX_ITEMS||items.some(i=>!i||typeof i!=='object')) throw new CommerceError('invalid_request');
    if(new Set(items.map(i=>i.id)).size!==items.length) throw new CommerceError('invalid_request');
    const drafts=[];for(const item of items)drafts.push(await load(item,kind));
    return drafts;
  }
  // The adapter sees one draft for a single glove, a list for a team order.
  const one=list=>list.length===1?list[0]:list;
  const sameBundle=(d,ids)=>ids.length===1?!Array.isArray(d.bundle)||d.bundle.length===0||(d.bundle.length===1&&d.bundle[0]===d.id):Array.isArray(d.bundle)&&d.bundle.length===ids.length&&d.bundle.every((id,i)=>id===ids[i]);
  // The whole order a draft belongs to, lead glove first; a lone draft is its own.
  async function bundleOf(d) {
    if(!Array.isArray(d.bundle)||d.bundle.length<2) return [d];
    const drafts=await Promise.all(d.bundle.map(id=>id===d.id?d:store.get(id)));
    if(drafts.some(x=>!x)) throw new CommerceError('design_not_found',404);
    return drafts;
  }
  function identicalDesign(a,b) {
    // Older accepted snapshots can have a different factory specification
    // even when normalizing them today would yield the same choices.
    const factoryRows=d=>specification(d).sort(([x],[y])=>x.localeCompare(y));
    return JSON.stringify(validateDesign(a))===JSON.stringify(validateDesign(b)) &&
      JSON.stringify(factoryRows(a))===JSON.stringify(factoryRows(b));
  }
  const singleGlove=d=>sameBundle(d,[d.id]);
  async function checkPrice() {
    const product=await ccv.product();
    if(Math.round((Number(product.price)-Number(product.discount||0))*100)!==37495) throw new CommerceError('shop_price_changed',409);
    return product;
  }
  return async function run(body,{clientFingerprint='unknown',user}={}) {
    if(!body||typeof body!=='object') throw new CommerceError('invalid_request');
    switch(body.action) {
      case 'config':return {connected:ccv.configured,checkoutEnabled:ccv.configured&&checkoutEnabled===true,shop:SHOP,pricing:quoteDesign({flag:'None'}),mode:checkoutEnabled===true?'live':'approval_pending'};
      case 'create': {
        if(body.confirmed!==true) throw new CommerceError('design_confirmation_required');
        const design=validateDesign(body.design);
        // A reloaded builder has its saved cart but no in-memory snapshot cache.
        // Match the complete design, including lettering, before reusing a handoff.
        if(body.retryItems!==undefined){
          if(!Array.isArray(body.retryItems)||body.retryItems.length>MAX_ITEMS+1)throw new CommerceError('invalid_request');
          const matchesDesign=[];
          for(const item of body.retryItems){
            let d;
            try { d=await load({id:item?.id,token:item?.viewToken},'view'); }
            catch(error){if(['design_expired','design_not_found'].includes(error.code))continue;throw error;}
            if(!singleGlove(d)||!identicalDesign(d.design,design))continue;
            if(d.status==='ordered')throw new CommerceError('already_ordered',409);
            if(!['ready','draft'].includes(d.status))throw new CommerceError('checkout_needs_review',409);
            matchesDesign.push({id:d.id,reference:d.reference,status:d.status,viewToken:item.viewToken,
              ...(await matches(item.checkoutToken,d.checkout_hash)?{checkoutToken:item.checkoutToken}:{})});
          }
          const saved=matchesDesign.find(i=>i.status==='ready')||matchesDesign.find(i=>i.checkoutToken)||matchesDesign[0];
          if(saved){
            const {status,...result}=saved;
            return {...result,duplicateDraftIds:matchesDesign.filter(i=>i.id!==saved.id&&i.status==='draft').map(i=>i.id)};
          }
          if(body.resumeOnly===true)return {found:false};
        }
        const prev=body.previousItem;
        if(prev){
          const d=await load({id:prev.id,token:prev.viewToken},'view');
          if(d.status!=='draft'&&singleGlove(d)&&identicalDesign(d.design,design)){
            if(d.status==='ordered')throw new CommerceError('already_ordered',409);
            if(d.status!=='ready')throw new CommerceError('checkout_needs_review',409);
            if(await matches(prev.checkoutToken,d.checkout_hash))
              return {id:d.id,reference:d.reference,viewToken:prev.viewToken,checkoutToken:prev.checkoutToken};
            // A view-only tab can review this one design. Ordering an independent
            // copy still uses the explicit confirmation on the order page.
            return {id:d.id,reference:d.reference,viewToken:prev.viewToken};
          }
        }
        return save(design,validatePreviews(body.previews),clientFingerprint);
      }
      case 'copy': {
        if(body.confirmed!==true)throw new CommerceError('design_confirmation_required');
        const source=await load(body,'view');
        return save(validateDesign(source.design),source.previews,clientFingerprint);
      }
      case 'read':return publicDraft(await load(body,'view'));
      case 'production-read': {
        if(typeof body.id!=='string'||!/^[a-zA-Z0-9_-]{8,80}$/.test(body.id))throw new CommerceError('design_not_found',404);
        const d=await store.get(body.id);
        if(!d||!['ready','ordered'].includes(d.status)||!Number.isSafeInteger(d.ccv_order_id)||d.ccv_order_id<1||
          !await matches(body.token,await tokenHash(await productionToken(d))))throw new CommerceError('design_not_found',404);
        const expires=productionExpiry(d);
        if(!Number.isFinite(expires.getTime())||expires<=now())throw new CommerceError('design_expired',410);
        const result=await publicDraft(d),design={...result.design};delete design.name;delete design.phone;
        return {...result,design,expiresAt:expires.toISOString(),production:{ccvOrderId:d.ccv_order_id}};
      }
      case 'admin-test-checkout':
      case 'checkout': {
        const destination=body.destination??'checkout';
        if(!['checkout','basket'].includes(destination))throw new CommerceError('invalid_request');
        // The CCV basket page discards API-created glove rows on this shop.
        // Old and current clients must enter via the verified CCV checkout.
        const checkoutUrl=(order,stored)=>{
          for(const candidate of [stored,order.checkout_href]){
            if(!candidate)continue;
            const url=new URL(safeCheckoutUrl(candidate));
            if(url.searchParams.get('Show')!=='WebShopBasket')return url.href;
          }
          throw new CommerceError('invalid_checkout_response',502);
        };
        const acceptanceTest=body.action==='admin-test-checkout';
        if(acceptanceTest){
          await requireAdmin(user);
          if(acceptanceTestsEnabled!==true||body.confirmed!==true||body.purpose!=='acceptance-test')throw new CommerceError('acceptance_tests_disabled',403);
        }else if(checkoutEnabled!==true)throw new CommerceError('checkout_approval_pending',503);
        // One glove ({id, token}) or several ({items: [{id, token}, …]}):
        // one shop order either way, one row per glove.
        let drafts=await loadItems(body,'checkout');
        const ready=drafts.filter(d=>d.status==='ready');
        const fresh=drafts.filter(d=>d.status==='draft');
        let recoverEmpty=false;
        let redundantId;
        if(drafts.some(d=>d.design.flag==='Other Flag')) throw new CommerceError('flag_requires_confirmation',409);
        // Older, already-open clients append a new snapshot when retrying the same
        // glove. Only collapse those attempts for a proven empty single-glove cart.
        if(ready.length===1 && singleGlove(ready[0]) && drafts.length===2 && fresh.length===1 && drafts[1]===fresh[0] &&
           identicalDesign(fresh[0].design,ready[0].design)){
          const old=await ccv.order(ready[0].ccv_order_id,ready[0],{inspectEmpty:true});
          if(old.is_completed||old.paid)throw new CommerceError('already_ordered',409);
          if(old.emptyBasket===true){ drafts=ready; redundantId=fresh[0].id; recoverEmpty=true; }
          else if(old.verifiedRow?.memo?.split('\n').includes('Retry snapshot: '+fresh[0].id)){
            return {url:checkoutUrl(old,ready[0].checkout_url),redundantId:fresh[0].id};
          }
        }
        const ids=drafts.map(d=>d.id),lead=drafts[0];
        if(!recoverEmpty && drafts.every(d=>d.status==='ready'&&d.ccv_order_id===lead.ccv_order_id&&sameBundle(d,ids))) {
          const order=await ccv.order(lead.ccv_order_id,one(drafts),{inspectEmpty:singleGlove(lead)&&drafts.length===1});
          if(order.is_completed||order.paid){for(const d of drafts)await store.update(d.id,{status:'ordered'});throw new CommerceError('already_ordered',409);}
          if(!order.emptyBasket)return {url:checkoutUrl(order,lead.checkout_url)};
          recoverEmpty=true;
        }
        if(!recoverEmpty&&ready.length&&fresh.length){
          const readyIds=ready.map(d=>d.id);
          const error=new CommerceError('cart_already_open',409);
          if(ready.every(d=>d.ccv_order_id===ready[0].ccv_order_id&&sameBundle(d,readyIds))){
            const existing=await ccv.order(ready[0].ccv_order_id,one(ready));
            if(existing.is_completed||existing.paid)throw new CommerceError('already_ordered',409);
            error.basketUrl=checkoutUrl(existing,ready[0].checkout_url);
          }
          throw error;
        }
        if(recoverEmpty && ['sending','sent','uncertain','cancelled'].includes(lead.production_delivery?.state))
          throw new CommerceError('checkout_needs_review',409);
        const busy=drafts.find(d=>d.status!=='draft');
        if(busy&&!recoverEmpty)throw new CommerceError(busy.status==='submitting'?'checkout_processing':'checkout_needs_review',409);
        if(!ccv.configured) throw new CommerceError('checkout_not_connected',503);
        await checkPrice();
        const claimed=[];
        for(const d of drafts){if(await store.claim(d.id,d.status,d.updated_date,d.ccv_order_id))claimed.push(d.id);else break;}
        if(claimed.length!==drafts.length) {
          // Another request holds one of them: give back ours and report.
          for(const id of claimed)await store.update(id,{status:drafts.find(d=>d.id===id).status}).catch(()=>{});
          drafts=await Promise.all(ids.map(id=>store.get(id)));
          if(drafts.every(d=>d.status==='ready'&&d.ccv_order_id===drafts[0].ccv_order_id&&sameBundle(d,ids))) {
            const order=await ccv.order(drafts[0].ccv_order_id,one(drafts),{inspectEmpty:recoverEmpty});
            if(order.emptyBasket)throw new CommerceError('checkout_processing',409);
            if(order.is_completed||order.paid)throw new CommerceError('already_ordered',409);
            return {url:checkoutUrl(order,drafts[0].checkout_url)};
          }
          throw new CommerceError('checkout_processing',409);
        }
        if(recoverEmpty){
          // Recheck after the exclusive claim, before any new CCV write.
          let current;
          try {
            const claimedDraft=await store.get(lead.id);
            if(claimedDraft.status!=='submitting'||claimedDraft.ccv_order_id!==lead.ccv_order_id||
              ['sending','sent','uncertain','cancelled'].includes(claimedDraft.production_delivery?.state))throw new CommerceError('checkout_needs_review',409);
            current=await ccv.order(lead.ccv_order_id,lead,{inspectEmpty:true});
          }
          catch(error){await store.releaseRecovery(lead.id,lead.ccv_order_id);throw error;}
          if(!current.emptyBasket){
            const ordered=current.is_completed||current.paid;
            const released=await store.releaseRecovery(lead.id,lead.ccv_order_id,ordered?'ordered':'ready');
            if(released.updated!==1)throw new CommerceError('checkout_needs_review',409);
            if(ordered)throw new CommerceError('already_ordered',409);
            return {url:checkoutUrl(current,lead.checkout_url)};
          }
        }
        try {
          const toWrite=drafts;
          const links=await productionLinks(toWrite);
          const memos=toWrite.map((d,i)=>[...(acceptanceTest?['ACCEPTANCE TEST — DO NOT FULFIL. Unpaid, incomplete test basket.']:[]),`SSK Custom Glove | ${d.reference}`,
            `Snapshot: ${d.id}`,...(redundantId?[`Retry snapshot: ${redundantId}`]:[]),
            `SSK ontwerpkaart (4 beelden + specificatie): ${links[i].url}`,
            ...specification(d.design).map(([k,v])=>`${k}: ${v}`),
            `Glove incl. flag: EUR ${(d.quote.total/100).toFixed(2)}; shipping is calculated by CCV.`,
            'Specifications are authoritative; previews may be estimated or unavailable.'].join('\n'));
          const result=await ccv.prepare(one(drafts),one(memos));
          for(const d of drafts)await store.update(d.id,{status:'ready',ccv_order_id:result.id,checkout_url:result.url,...(drafts.length>1?{bundle:ids}:{})});
          // The immutable row memo is the guaranteed delivery. A separate
          // internal note makes the same links easy to find in CCV beheer.
          // Failure here must never trigger another order or block checkout.
          if(ccv.attachProductionLinks)await withDeliveryBudget(signal=>ccv.attachProductionLinks(result.id,links,{signal})).catch(()=>{});
          return {url:checkoutUrl(result,result.url),...(redundantId?{redundantId}:{})};
        } catch(error) {
          // After claim, any interruption could conceal a successful CCV write. Never retry the POST automatically.
          for(const d of drafts)await store.update(d.id,{status:'uncertain',last_error:error.code||'checkout_outcome_unknown',...(drafts.length>1?{bundle:ids}:{}),
            ...(Number.isSafeInteger(error.ccvOrderId)&&error.ccvOrderId>0?{ccv_order_id:error.ccvOrderId}:{})}).catch(()=>{});
          const failure=new CommerceError('checkout_needs_review',409);
          failure.upstreamStatus=error.upstreamStatus;failure.upstreamDetail=error.upstreamDetail;
          throw failure;
        }
      }
      case 'status': {
        const d=await load(body,'checkout');
        if(!d.ccv_order_id) return {status:d.status,paid:false};
        const order=await ccv.order(d.ccv_order_id,one(await bundleOf(d)));
        return {status:order.is_completed?'ordered':d.status,paid:order.paid===true,gloves:Array.isArray(d.bundle)&&d.bundle.length?d.bundle.length:1};
      }
      case 'admin-list': {
        await requireAdmin(user);
        return {drafts:(await store.list()).map(d=>({id:d.id,reference:d.reference,status:d.status,created:d.created_date,
          expires:d.expires_at,total:d.quote.total,ccvOrderId:d.ccv_order_id||null,lastError:d.last_error||null,gloves:Array.isArray(d.bundle)&&d.bundle.length?d.bundle.length:1}))};
      }
      case 'admin-read': {
        await requireAdmin(user);const d=await store.get(body.id);
        if(!d)throw new CommerceError('design_not_found',404);return publicDraft(d);
      }
      case 'admin-production-links': {
        await requireAdmin(user);const d=await store.get(body.id);
        if(!d?.ccv_order_id||!['ready','ordered'].includes(d.status))throw new CommerceError('design_not_found',404);
        return {orderId:d.ccv_order_id,links:await productionLinks(await bundleOf(d))};
      }
      case 'admin-deliver-designs': {
        await requireAdmin(user);
        if(body.confirmed!==true)throw new CommerceError('design_confirmation_required');
        const d=await store.get(body.id);
        if(!d?.ccv_order_id||!['ready','ordered'].includes(d.status))throw new CommerceError('design_not_found',404);
        const drafts=await bundleOf(d);
        await ccv.order(d.ccv_order_id,one(drafts));
        return deliver(drafts,d.ccv_order_id);
      }
      case 'admin-check':await requireAdmin(user);return {connected:ccv.configured,checkoutEnabled:ccv.configured&&checkoutEnabled===true,acceptanceTestsEnabled:acceptanceTestsEnabled===true,product:ccv.configured?{id:(await checkPrice()).id}:null,shop:SHOP};
      case 'admin-order-check': {
        await requireAdmin(user);const d=await store.get(body.id);
        if(!d?.ccv_order_id)throw new CommerceError('design_not_found',404);
        const drafts=await bundleOf(d),order=await ccv.order(d.ccv_order_id,one(drafts),{inspectEmpty:body.inspectEmpty===true&&drafts.length===1});
        if(order.emptyBasket)return {emptyBasket:true,paid:false,completed:false};
        const row=drafts.length===1?order.verifiedRow:order.verifiedRows[drafts.findIndex(x=>x.id===d.id)];
        return {orderId:order.id,paid:order.paid===true,completed:order.is_completed===true,currency:order.currency,
          gloveTotal:d.quote.total,gloves:drafts.length,orderGloveTotal:drafts.reduce((n,x)=>n+x.quote.total,0),shipping:Number(order.total_shipping),total:Number(order.total_price),
          taxPercent:Number(row.tax),specificationVerified:true};
      }
      case 'admin-reconcile': {
        await requireAdmin(user);
        const d=await store.get(body.id);
        if(!d||!['submitting','uncertain','ready'].includes(d.status)) throw new CommerceError('reconciliation_not_allowed',409);
        const drafts=await bundleOf(d),order=await ccv.order(Number(body.orderId),one(drafts));
        // A live claimant owns the handoff. A stranded claim may be reconciled
        // once its bounded upstream calls have had time to finish.
        const eligible=x=>['uncertain','ready'].includes(x.status)||
          (x.status==='submitting'&&Date.parse(x.updated_date)<now().getTime()-10*60*1000);
        if(!drafts.every(eligible))throw new CommerceError('reconciliation_not_allowed',409);
        const status=order.is_completed||order.paid?'ordered':'ready';
        const patch={status,ccv_order_id:order.id,...(status==='ready'?{checkout_url:safeCheckoutUrl(order.checkout_href)}:{})};
        for(const x of drafts){
          const result=await store.reconcile(x,patch);
          if(result.updated!==1)throw new CommerceError('reconciliation_not_allowed',409);
        }
        return {status,paid:order.paid===true};
      }
      default:throw new CommerceError('unknown_action');
    }
  };
}
