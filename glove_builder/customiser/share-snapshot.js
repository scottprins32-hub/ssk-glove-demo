const shareOrigin='https://ssk-glove-configurator-da8db964.base44.app/';
const shareAPI='https://base44.app/api/apps/6acecad7d76f2c87da8db964/functions/glove-share';
const glyphs='0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const presentKey=x=>'SSKD-'+x.match(/.{4}/g).join('-');
function parseShare(input){
 const raw=input.trim().split('#').pop().replace(/[\s-]/g,'').toUpperCase();
 if(!raw.startsWith('SSKD'))return null;
 const x=raw.slice(4).replace(/O/g,'0').replace(/[IL]/g,'1');
 return x.length===16&&[...x].every(c=>glyphs.includes(c))?presentKey(x):null;
}
const shareHash=async s=>new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)));
const shareHex=async s=>Array.from(await shareHash(s),b=>b.toString(16).padStart(2,'0')).join('');
const shareKey=async id=>crypto.subtle.importKey('raw',await shareHash('glove-key-1:'+id),'AES-GCM',false,['encrypt','decrypt']);
const to64=bytes=>{let s='';for(let i=0;i<bytes.length;i+=8192)s+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(s)};
async function exchange(id,body){
 const lookup=await shareHex('glove-index-1:'+id);
 const r=await fetch(shareAPI,{method:'POST',credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(18000),
 headers:{'Content-Type':'application/json'},body:JSON.stringify({lookup,...body})});
 if(!r.ok)throw Object.assign(Error('share'),{status:r.status});
 return r.json();
}

// Only the design goes into the snapshot. Never pass checkout or contact details.
async function saveSnapshot(content){
 const id=presentKey(Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>glyphs[b&31]).join(''));
 const iv=crypto.getRandomValues(new Uint8Array(12));
 const sealed=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv},await shareKey(id),new TextEncoder().encode(content)));
 const bytes=new Uint8Array(12+sealed.length);bytes.set(iv);bytes.set(sealed,12);
 const result=await exchange(id,{action:'save',payload:to64(bytes)});
 const expires=Date.parse(result.expires);
 if(!(expires>Date.now()))throw Error('expired');
 return {id,content,expires};
}
async function readSnapshot(id){
 const result=await exchange(id,{action:'read'});
 const bytes=Uint8Array.from(atob(result.payload),c=>c.charCodeAt(0));
 const clear=await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes.slice(0,12)},await shareKey(id),bytes.slice(12));
 const raw=JSON.parse(new TextDecoder().decode(clear));
 return {raw,expires:Date.parse(result.expires)};
}
export {shareOrigin,parseShare,to64,saveSnapshot,readSnapshot};
