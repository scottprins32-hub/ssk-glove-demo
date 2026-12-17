import {createClientFromRequest} from 'npm:@base44/sdk@0.8.54';
const APP='6acecad7d76f2c87da8db964';
const host='https://ssk-glove-configurator-da8db964.base44.app';
const allowed=new Set([host,'https://scottprins32-hub.github.io','https://sskeurope.com','https://www.sskeurope.com']);
const limit=915000;
Deno.serve(async req=>{
 const origin=req.headers.get('Origin')||'';
 const headers={'Cache-Control':'no-store','Vary':'Origin','Access-Control-Allow-Origin':allowed.has(origin)?origin:host,'Access-Control-Allow-Headers':'Content-Type, X-App-Id','Access-Control-Allow-Methods':'POST, OPTIONS'};
 const reply=(status:number,result:object={})=>Response.json(result,{status,headers});
 if(!allowed.has(origin))return reply(403);
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers});
 if(req.method!=='POST'||!req.headers.get('content-type')?.startsWith('application/json'))return reply(400);
 try{
  if(req.headers.get('Base44-App-Id')!==APP||!['https://base44.app',host].includes((req.headers.get('Base44-Api-Url')||'https://base44.app').replace(/\/$/,'')))return reply(403);
  const reader=req.body?.getReader(); if(!reader)return reply(400);
  const decoder=new TextDecoder();let raw='',size=0;
  while(true){const {done,value}=await reader.read();if(done)break;
    size+=value.length;if(size>limit+256){await reader.cancel();return reply(413)}
    raw+=decoder.decode(value,{stream:true});
  }
  let body;try{body=JSON.parse(raw+decoder.decode())}catch{return reply(400)}
  const lookup=body?.lookup;
  if(typeof lookup!=='string'||!/^[a-f0-9]{64}$/.test(lookup))return reply(400);
  const table=createClientFromRequest(req).asServiceRole.entities.GloveShare;
  const now=Date.now();
  if(body.action==='read'){
    const rows=await table.filter({lookup},'-created_date',70);const row=rows[0];
    if(!row||!(Date.parse(row.expires_at)>now))return reply(404);
    return reply(200,{payload:row.payload.startsWith('v1:')?rows.map(r=>r.payload).sort().map(s=>s.slice(6)).join(''):row.payload,expires:row.expires_at});
  }
  const payload=body.payload;
  if(body.action!=='save'||typeof payload!=='string'||payload.length<60||payload.length>limit||!/^[a-zA-Z0-9+/]+={0,2}$/.test(payload))return reply(400);
  const ip=req.headers.get('cf-connecting-ip')||req.headers.get('x-forwarded-for')?.split(',')[0]||'unknown';
  const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(APP+'|'+ip+'|'+Math.floor(now/3600000)));
  const bucket=Array.from(new Uint8Array(hash)).map(x=>x.toString(16).padStart(2,'0')).join('');
  if((await table.filter({bucket},'-created_date',30,0,['id'])).length>=30)return reply(429);
  if((await table.filter({lookup},'-created_date',1,0,['id'])).length)return reply(409);
  const expires_at=new Date(now+90*86400000).toISOString();
  const records=[];
  for(let offset=0;offset<payload.length;offset+=15000){
    const part=records.length;
    records.push({lookup,payload:'v1:'+String(part).padStart(2,'0')+':'+payload.slice(offset,offset+15000),bucket:part?'part-'+bucket:bucket,expires_at});
  }
  for(let i=0;i<records.length;i+=12)await table.bulkCreate(records.slice(i,i+12));
  try{
    const old=await table.filter({expires_at:{$lt:new Date(now).toISOString()}},'expires_at',70,0,['id','expires_at']);
    await Promise.all(old.filter(r=>Date.parse(r.expires_at)<now).slice(0,6).map(r=>table.delete(r.id)));
  }catch{}
  return reply(200,{expires:expires_at});
 }catch(e){return reply(503,{upstream:e?.status||e?.response?.status||0})}
});