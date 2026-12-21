export function productionStore(entity) {
 const cas=async(row,value)=>{try{return (await entity.updateMany({id:row.id,updated_date:row.updated_date},{$set:{production_delivery:value}})).updated===1;}catch(e){if(e.status===500)return false;throw e;}};
 return {get:id=>entity.get(id),cas,
  candidates:({at,mailEnabled,limit})=>entity.filter({status:{$in:['ready','ordered']},ccv_order_id:{$gt:0},'production_delivery.state':{$nin:['sent','uncertain','cancelled','synthetic_skipped','bundle_member','verification_hold',...(!mailEnabled?['ready']:[])]},$or:[{'production_delivery.next_attempt_at':{$exists:false}},{'production_delivery.next_attempt_at':{$lte:at}}]},'production_delivery.checked_at',limit,0,['id','ccv_order_id','bundle','production_delivery','created_date','updated_date','status']),
  async finish(id,claim,value){const row=await entity.get(id);if(row.production_delivery?.claim!==claim)return false;return cas(row,value);}
 };
}
