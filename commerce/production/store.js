export function productionStore(entity) {
 // Match both revision and previous claim/state. A timestamp collision alone
 // must not let two claimants acquire the same row.
 const cas=async(row,value)=>{
  const previous=row.production_delivery||{};
  const filter={id:row.id,updated_date:row.updated_date,
   'production_delivery.claim':previous.claim===undefined?{$exists:false}:previous.claim,
   'production_delivery.state':previous.state===undefined?{$exists:false}:previous.state};
  return (await entity.updateMany(filter,{$set:{production_delivery:value}})).updated===1;
 };
 return {get:id=>entity.get(id),cas,
  candidates:({at,mailEnabled,limit})=>entity.filter({status:{$in:['ready','ordered']},ccv_order_id:{$gt:0},'production_delivery.state':{$nin:['sent','uncertain','cancelled','synthetic_skipped','bundle_member','retry_exhausted',...(!mailEnabled?['ready']:[])]},$or:[{'production_delivery.next_attempt_at':{$exists:false}},{'production_delivery.next_attempt_at':{$lte:at}}]},'production_delivery.checked_at',limit,0,['id','ccv_order_id','bundle','production_delivery','created_date','updated_date','status']),
  async finish(id,claim,value){const row=await entity.get(id);if(!claim||row.production_delivery?.claim!==claim||!['processing','sending'].includes(row.production_delivery?.state))return false;return cas(row,value);}
 };
}
