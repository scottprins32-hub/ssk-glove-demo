// The entity APIs are injected, so admission tests exercise the deployed adapter.
// New designs per hour: per visitor (a club on one Wi-Fi shares an address), and for the whole shop as the last safeguard.
export const VISITOR_LIMIT=40,SHOP_LIMIT=1000;
// Customers saving at the same moment retry the counter instead of being told to come back later.
const ATTEMPTS=12,pause=n=>new Promise(done=>setTimeout(done,Math.random()*25*n));
export function createStore(entity,buckets,rateId) {
  return {
    get:async id=>{try{return await entity.get(id);}catch(error){if(error.status===404)return null;throw error;}},
    create:async data=>{
      // Base44 limits a single string field. Preserve exact image bytes in
      // bounded chunks inside the same private, capability-gated snapshot.
      const previews=data.previews.map(p=>{
        const clean={view:p.view,available:p.available,notes:p.notes||[]};
        if(!p.available)return clean;
        const chunks=p.chunks?[...p.chunks]:[];if(!p.chunks)for(let i=0;i<p.dataUrl.length;i+=8192)chunks.push(p.dataUrl.slice(i,i+8192));
        return {...clean,chunks};
      });
      return entity.create({...data,previews});
    },
    publicPreviews:async previews=>previews.map(p=>p.available
      ?{view:p.view,available:true,dataUrl:p.chunks.join(''),notes:p.notes}
      :{view:p.view,available:false,notes:p.notes||[]}),update:(id,data)=>entity.update(id,data),list:()=>entity.list('-created_date',100),
    reserveRate:async(fingerprint,hour)=>{
      // One visitor first: without this a single script could use up the whole shop's hour.
      // Counted from their own saved designs, so it needs no counter row of its own.
      if(/^[a-f0-9]{64}$/.test(fingerprint)) {
        // When this count cannot be read, an order still goes through on the shop-wide counter below.
        const own=await entity.filter({client_hash:fingerprint},'-created_date',VISITOR_LIMIT,0,['id','created_date']).catch(()=>[]);
        if(own.filter(d=>String(d.created_date).slice(0,13)===hour).length>=VISITOR_LIMIT)return false;
      }
      // One pre-provisioned row: concurrent Base44 upsert is not unique.
      // Reset only forward; an older in-flight request cannot reopen an hour.
      for(let attempt=0;attempt<ATTEMPTS;attempt++) {
        if(attempt>1)await pause(attempt);
        let row;try{row=await buckets.get(rateId);}catch(error){if(error.status===404)return false;throw error;}
        if(!row||row.key>hour&&row.key!=='initial-global')return false;
        if(row.key!==hour){try{await buckets.updateMany({id:rateId,key:row.key,uses:row.uses},{$set:{key:hour,uses:0}});}catch(error){if(error.status!==500)throw error;}continue;}
        if(!Number.isInteger(row.uses)||row.uses>=SHOP_LIMIT)return false;
        // Equality CAS avoids the platform's anonymous bulk-query operator error.
        try {
          const admitted=await buckets.updateMany({id:rateId,key:hour,uses:row.uses},{$inc:{uses:1}});
          if(admitted.updated===1)return true;
        } catch(error) {if(error.status!==500)throw error;}
        // Anonymous zero-match bulk updates can return HTTP 500 on Base44.
        // A fresh equality CAS is safe here: extra increments only consume quota.
      }
      return false;
    },
    reconcile:(draft,patch)=>entity.updateMany({id:draft.id,status:draft.status,updated_date:draft.updated_date},{$set:patch}),
    releaseRecovery:(id,orderId,status='ready')=>
      entity.updateMany({id,status:'submitting',ccv_order_id:orderId},{$set:{status}}),
    claim:async(id,status='draft',updatedDate,orderId)=>{
      if(!['draft','ready'].includes(status)||status==='ready'&&(!Number.isSafeInteger(orderId)||orderId<1))return false;
      // The mail worker can update timestamps on the very same unpaid basket.
      const expected={id,status,...(status==='ready'?{ccv_order_id:orderId}:updatedDate?{updated_date:updatedDate}:{})};
      try{const result=await entity.updateMany(expected,{$set:{status:'submitting'}});return result.updated===1;}
      catch(error){if(error.status===500){const row=await entity.get(id);if(row&&(Object.entries(expected).some(([key,value])=>row[key]!==value)))return false;}throw error;}
    }
  };
}
