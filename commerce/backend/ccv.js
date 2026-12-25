import {SHOP,CommerceError,safeCheckoutUrl,specification} from '../../glove_builder/customiser/commerce-contract.js';
import {PRICE_CENTS} from '../../glove_builder/customiser/commerce-pricing.js';
const specificationLines=draft=>specification(draft.design).map(([key,value])=>`${key}: ${value}`);
const cents=value=>Math.round(Number(value)*100);
const verificationError=check=>Object.assign(new CommerceError('checkout_verification_failed',502),{verificationCheck:check});
const encoder=new TextEncoder();
export async function signRequest(key,secret,method,path,body,date) {
  const signingKey=await crypto.subtle.importKey('raw',encoder.encode(secret),{name:'HMAC',hash:'SHA-512'},false,['sign']);
  const bytes=await crypto.subtle.sign('HMAC',signingKey,encoder.encode([key,method,path,body,date].join('|')));
  return [...new Uint8Array(bytes)].map(x=>x.toString(16).padStart(2,'0')).join('');
}
// What the customer typed under "Opmerkingen" in the CCV checkout. It can change
// the order (another size, a different text), so it travels with the packet.
export function customerRemark(order) {
  const texts=[order?.customer?.billingaddress?.comment,order?.customer?.deliveryaddress?.comment]
    .filter(s=>typeof s==='string').map(s=>s.replace(/\r\n?/g,'\n').trim()).filter(Boolean);
  return [...new Set(texts)].join('\n');
}
// flagProductId: a CCV product of exactly the flag price. CCV can put a row back
// to the price of its own product during checkout, which dropped the flag from
// order 28990. With this product the flag is a row of its own at its own price.
// Without it the surcharge stays inside the glove row, as before.
export function createCcv({key,secret,flagProductId,fetcher=fetch,now=()=>new Date()}) {
  const flagId=/^[1-9][0-9]{0,14}$/.test(String(flagProductId??''))&&Number(flagProductId)!==SHOP.productId?Number(flagProductId):null;
  const configured=!!key&&!!secret;
  async function request(method,path,data,signal) {
    if(!configured) throw new CommerceError('checkout_not_connected',503);
    if(!/^\/api\/rest\/v1\/(?:products\/[0-9]+\/|orders\/(?:[0-9]+\/(?:(?:orderrows|ordernotes)\/)?)?)$/.test(path)) throw new CommerceError('invalid_upstream_path',500);
    const body=data===undefined?'':JSON.stringify(data),date=now().toISOString().replace(/\.\d{3}Z$/,'Z');
    const signature=await signRequest(key,secret,method,path,body,date);
    let response;
    try {signal?.throwIfAborted();response=await fetcher(SHOP.origin+path,{method,redirect:'manual',signal:signal||AbortSignal.timeout(15000),
      headers:{'x-public':key,'x-date':date,'x-hash':signature,'Content-Type':'application/json','Accept':'application/json'},
      ...(data===undefined?{}:{body})});}
    catch(cause) {
      const error=new CommerceError(method!=='GET'?'checkout_outcome_unknown':'shop_unavailable',502);
      error.upstreamDetail=String(cause?.message||cause?.name||'Network request failed').slice(0,500).replaceAll(key,'[redacted]').replaceAll(secret,'[redacted]');
      throw error;
    }
    if(!response.ok) {
      const error=new CommerceError(method!=='GET'?'checkout_outcome_unknown':response.status===401||response.status===403?'shop_access_denied':'shop_unavailable',502);
      error.upstreamStatus=response.status;
      // Only returned to an authenticated administrator requesting diagnostics.
      error.upstreamDetail=(await response.text()).slice(0,1200).replaceAll(key,'[redacted]').replaceAll(secret,'[redacted]');
      throw error;
    }
    if(response.status===204&&method!=='GET')return {};
    try{return await response.json();}catch{throw new CommerceError(method!=='GET'?'checkout_outcome_unknown':'invalid_checkout_response',502);}
  }
  async function product() {
    const p=await request('GET',`/api/rest/v1/products/${SHOP.productId}/`);
    if(p.id!==SHOP.productId||p.name!==SHOP.productName||p.active===false) throw new CommerceError('shop_product_mismatch',409);
    return p;
  }
  async function flagProduct() {
    const p=await request('GET',`/api/rest/v1/products/${flagId}/`);
    if(p.id!==flagId||p.active===false||cents(Number(p.price)-Number(p.discount||0))!==PRICE_CENTS.flag)throw new CommerceError('shop_product_mismatch',409);
  }
  // One order carries one glove or several: one orderrow per glove, each
  // with its own snapshot id, code and specification in the memo. The
  // reservation number names the first glove's snapshot.
  const bundle=drafts=>{const list=[].concat(drafts);if(!list.length||list.length>6)throw new CommerceError('invalid_request');return list;};
  function verifyOrder(order,drafts) {
    if(!Number.isSafeInteger(order.id)||order.id<1)throw verificationError('order_id');
    if(order.reservationnumber!==`SSK-${drafts[0].id}`)throw verificationError('reservation');
    if(order.currency!=='EUR'||order.order_row_taxes_included!==true)throw verificationError('currency_or_tax_mode');
    return order;
  }
  // True when this glove's row leaves the flag to the separate flag row.
  const flagApart=(row,draft)=>flagId!==null&&draft.quote.flag===PRICE_CENTS.flag&&cents(row?.price)===draft.quote.total-PRICE_CENTS.flag;
  function flagRowsMatch(items,rows,drafts,id) {
    const flags=items.filter(row=>row.product_id===flagId),expected=rows.reduce((n,row,i)=>n+(flagApart(row,drafts[i])?Number(row.count):0),0);
    return flags.reduce((n,row)=>n+Number(row.count),0)===expected&&flags.every(row=>row.order_id===id&&Number(row.discount)===0&&
      cents(row.price)===PRICE_CENTS.flag&&cents(row.total_price)===PRICE_CENTS.flag*Number(row.count));
  }
  function rowMismatch(row,draft,id,{production=false}={}) {
    const count=Number(row?.count);
    if(!row||row.order_id!==id||row.product_id!==SHOP.productId)return 'row_identity';
    if(production?(!Number.isSafeInteger(count)||count<1||count>99):count!==1)return 'row_quantity';
    const price=flagApart(row,draft)?draft.quote.total-PRICE_CENTS.flag:draft.quote.total;
    const priceFields=[];
    if(Number(row.discount)!==0)priceFields.push('discount');
    if(cents(row.price)!==price)priceFields.push('unit_price');
    if(cents(row.total_price)!==price*count)priceFields.push('line_total');
    if(priceFields.length)return {check:'row_price',priceFields};
    if(!Number.isFinite(Number(row.tax))||Number(row.tax)<0||Number(row.tax)>100)return 'row_tax';
    if(typeof row.memo!=='string'||!row.memo.includes(`Snapshot: ${draft.id}`))return 'row_snapshot';
    const lines=row.memo.split('\n');
    if(!specificationLines(draft).every(line=>lines.includes(line)))return 'row_specification';
    return null;
  }
  async function order(id,draftOrDrafts,{production=false,inspectEmpty=false}={}) {
    if(!Number.isSafeInteger(id)||id<1) throw new CommerceError('invalid_order_id');
    const drafts=bundle(draftOrDrafts);
    const verified=verifyOrder(await request('GET',`/api/rest/v1/orders/${id}/`),drafts);
    if(verified.id!==id)throw verificationError('order_id');
    // Abandoned carts may have had their custom rows removed. Postpone an
    // incomplete checkout and verify every row once CCV has a final order.
    if(production&&(verified.is_completed===false||Number(verified.status)===8))return verified;
    // CCV's aggregate total_orderrow_price includes shop shipping. Verify the
    // actual product rows, leaving delivery costs to the shop's checkout.
    const rows=await request('GET',`/api/rest/v1/orders/${id}/orderrows/`);
    // Only the explicit retry path can accept an empty, unpaid, identified cart.
    if(inspectEmpty && verified.is_completed===false && verified.paid===false && Number(verified.status)!==8 &&
       rows.start===0 && !rows.next && Array.isArray(rows.items) && rows.items.length===0)
      return {...verified,emptyBasket:true};
    if(!Array.isArray(rows.items)||rows.items.length<drafts.length||rows.next)throw verificationError('row_collection');
    // every glove has exactly its own row, and every row belongs to a glove
    const verifiedRows=drafts.map(d=>rows.items.filter(row=>typeof row?.memo==='string'&&row.memo.includes(`Snapshot: ${d.id}`)));
    // Ordinary shop products may share this basket. Never accept an extra
    // custom glove without one of the authenticated design snapshots.
    if(rows.items.some(row=>row.product_id===SHOP.productId&&!drafts.some(d=>typeof row.memo==='string'&&row.memo.includes(`Snapshot: ${d.id}`))))throw verificationError('unlinked_custom_row');
    if(verifiedRows.some(list=>list.length!==1))throw verificationError('snapshot_row_count');
    const mismatch=verifiedRows.map((list,i)=>rowMismatch(list[0],drafts[i],id,{production})).find(Boolean);
    const priceFailure=(check,priceFields)=>Object.assign(verificationError(check),{
      verificationPriceFields:priceFields,
      finalOrder:production&&verified.is_completed===true,
      verifiedOrderNumber:String(verified.ordernumber_full||verified.ordernumber||verified.order_number||verified.id),
    });
    if(mismatch){
      if(typeof mismatch==='string')throw verificationError(mismatch);
      throw priceFailure(mismatch.check,mismatch.priceFields);
    }
    // A legacy flagged glove may have its price reduced by €5 without the
    // separate flag row. Treat the completed flag mismatch as a hold too.
    if(flagId!==null&&!flagRowsMatch(rows.items,verifiedRows.map(list=>list[0]),drafts,id))
      throw priceFailure('flag_row',['flag_row']);
    return {...verified,verifiedRow:verifiedRows[0][0],verifiedRows:verifiedRows.map(list=>list[0]),allRows:rows.items};
  }
  const prepared=verified=>({id:verified.id,url:safeCheckoutUrl(verified.checkout_href),
    ...(verified.basket_href?{basketUrl:safeCheckoutUrl(verified.basket_href)}:{})});
  // Never replace an existing CCV row collection: CCV has no compare-and-swap
  // for simultaneous shop-cart edits. Initial bundles use a single POST.
  return {configured,product,order,async attachProductionLinks(id,links,{signal=AbortSignal.timeout(2000)}={}) {
    if(!Number.isSafeInteger(id)||id<1||!Array.isArray(links)||!links.length||links.length>6)throw new CommerceError('invalid_request');
    for(const link of links){
      let url;try{url=new URL(link.url);}catch{throw new CommerceError('invalid_request');}
      if(!/^[a-zA-Z0-9_-]{8,80}$/.test(link.id)||url.origin!=='https://ssk-glove-configurator-da8db964.base44.app'||url.pathname!=='/production.html'||url.search||url.username||url.password||
        !new RegExp('^#'+link.id+'\\.[a-f0-9]{64}$').test(url.hash))throw new CommerceError('invalid_request');
    }
    const marker='[SSK-ONTWERP:'+links.map(l=>l.id).join(',')+']';
    const note=[marker,'SSK ONTWERPEN — 4 afbeeldingen en volledige specificatie',
      ...links.flatMap((l,i)=>['',`Handschoen ${i+1}: ${l.reference}`,l.url]),'',
      'Open de ontwerpkaart. Daar kun je de specificatie en originele afbeeldingen opslaan of afdrukken.',
      'Alleen-lezen ontwerplink: deel deze uitsluitend met de betrokken SSK-medewerker of fabrikant.'].join('\n');
    const path=`/api/rest/v1/orders/${id}/ordernotes/`;
    const exists=notes=>{
      if(notes.next||notes.items!==undefined&&!Array.isArray(notes.items))throw new CommerceError('design_delivery_verification_failed',502);
      // CCV rewrites note formatting. Verify the private snapshot marker and
      // every exact capability URL, rather than the transport's whitespace.
      return (notes.items||[]).some(n=>n.type==='internal'&&typeof n.note==='string'&&n.note.includes(marker)&&links.every(l=>n.note.includes(l.url)));
    };
    if(exists(await request('GET',path,undefined,signal)))return {verified:true,alreadyPresent:true};
    // This endpoint creates an INTERNAL note. Never use ordermessages or
    // ordernotifications here: those can email the customer.
    await request('POST',path,{note},signal);
    const saved=await request('GET',path,undefined,signal);
    if(!exists(saved)){
      const error=new CommerceError('design_delivery_verification_failed',502);
      error.upstreamDetail=JSON.stringify({keys:Object.keys(saved),notes:(saved.items||[]).map(n=>({type:n.type,exact:n.note===note,marker:typeof n.note==='string'&&n.note.includes(marker),links:links.map(l=>typeof n.note==='string'&&n.note.includes(l.url))}))});
      throw error;
    }
    return {verified:true,alreadyPresent:false};
  },async prepare(draftOrDrafts,memoOrMemos) {
    const drafts=bundle(draftOrDrafts),memos=[].concat(memoOrMemos);
    if(memos.length!==drafts.length)throw new CommerceError('invalid_request');
    await product();
    const flagged=flagId===null?[]:drafts.filter(d=>d.quote.flag===PRICE_CENTS.flag);
    if(flagged.length)await flagProduct();
    const created=await request('POST','/api/rest/v1/orders/',{is_completed:false,paid:false,currency:'EUR',
      taxes_included:true,order_row_taxes_included:true,orderedinlng:drafts[0].design.lang,
      reservationnumber:`SSK-${drafts[0].id}`,customer:{},
      orderrows:drafts.map((draft,i)=>({product_id:SHOP.productId,count:1,price:(draft.quote.total-(flagged.includes(draft)?PRICE_CENTS.flag:0))/100,discount:0,memo:memos[i]}))
        .concat(flagged.length?[{product_id:flagId,count:flagged.length,price:PRICE_CENTS.flag/100,discount:0,memo:flagged.map(d=>`${d.design.flag} flag on ${d.reference}`).join('\n')}]:[])});
    if(!Number.isSafeInteger(created.id)||created.id<1) throw new CommerceError('checkout_outcome_unknown',502);
    try {
      const verified=await order(created.id,drafts);
      if(verified.is_completed!==false||verified.paid!==false) throw new CommerceError('checkout_verification_failed',502);
      return prepared(verified);
    }catch(error){error.ccvOrderId=created.id;throw error;}
  }};
}
