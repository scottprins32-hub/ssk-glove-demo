import {SIZES,WEBS,FLAGS,PALETTE_OF} from '../../glove_builder/customiser/glove-catalog.js';
import {COMMERCE_CATALOG} from '../../glove_builder/customiser/commerce-catalog.js';
import {PRICE_CENTS} from '../../glove_builder/customiser/commerce-pricing.js';
// Reads a customer's remark next to the ordered design and says whether the
// customizer offers what is asked. It only judges what it recognises with
// certainty; everything else is left to the person who reads the mail. It never
// changes the specification. Texts are Dutch: SSK Europe reads them.
export const YES='kan',NO='kan niet',LOOK='zelf controleren';
const TEXT_MAX=18; // the limit validateDesign applies to thumbText and pinkyText
// Same length as the input, so positions in one are positions in the other.
const fold=s=>[...String(s)].map(c=>{const f=c.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();return f.length===c.length?f:c;}).join('');
const nl=s=>String(s).replace('.',',');
const listed=a=>a.length<2?a.join(''):a.slice(0,-1).join(', ')+' en '+a.at(-1);
const INSTEAD=/(?:\bipv|\bi\.p\.v\.?|\bin plaats van|\binstead of|\brather than|\bstatt|\banstelle von|\binvece (?:di|del|della)|\ben (?:lugar|vez) de)\s+(?:de |het |een |the |a |maat |size |taglia |talla |grosse )*$/;
const NEGATED=/(?:\bgeen|\bniet|\bzonder|\bno|\bnot|\bwithout|\bkein|\bkeine|\bohne|\bnon|\bsenza|\bsin)\s+(?:de |het |een |the |a |maat |size )*$/;
const names=(source,re)=>[...source.matchAll(re)].map(m=>{const before=source.slice(0,m.index);return {word:m[0],index:m.index,old:INSTEAD.test(before),negated:NEGATED.test(before)};});
const webName=w=>w.id.replace(/-Web$/,'');
const webPattern=w=>{const n=fold(webName(w));return n==='h'?/\bh[- ]?web\b/g:new RegExp((n==='trapeze'?'(?<!modified )':'')+'\\b'+n.replace(/ /g,'[- ]?')+'\\b','g');};
const COLOURS=[
 [/\bwit(?:te)?\b|\bwhite\b/g,'wit',['White']],[/\bzwarte?\b|\bblack\b/g,'zwart',['Black']],[/\broze\b|\bpink\b(?=\s+(?:leer|leather|veters?|laces?))/g,'roze',['Pink']],
 [/(?<!cherry[- ])\brood\b|\brode\b|\bred\b(?! orange)/g,'rood',['Red']],[/\boranje\b|\borange\b(?! tan)/g,'oranje',['Orange']],[/\bpaarse?\b|\bpurple\b/g,'paars',['Purple']],
 [/\bgrijze?\b|\bgr[ea]y\b/g,'grijs',['Grey']],[/\bbruine?\b|\bbrown\b/g,'bruin',['Brown']],[/\bgoud(?:en)?\b|\bgold\b/g,'goud',['Gold','Gold Foil']],[/\bzilver(?:en)?\b|\bsilver\b/g,'zilver',['Silver']],
 [/\bdark navy\b/g,'dark navy',['Dark Navy']],[/(?<!dark )\bnavy\b/g,'navy',['Navy']],[/\broyal\b/g,'royal',['Royal']],[/\bcolumbia\b/g,'columbia',['Columbia']],[/\bmint\b/g,'mint',['Mint']],
 [/\bturquoise\b|\bturkoois\b/g,'turquoise',['Turquoise']],[/\bcamel\b/g,'camel',['Camel']],[/\bmaroon\b/g,'maroon',['Maroon']],[/\bcardinal\b/g,'cardinal',['Cardinal']],
 [/\bgele?\b|\byellow\b(?! tan)/g,'geel',[]],[/\bblauwe?\b|(?<!electric )\bblue\b/g,'blauw',null],[/\bgroene?\b|(?<!(?:kelly|forest) )\bgreen\b/g,'groen',null]];
const PARTS=[[/\bveters?\b|\blaces?\b|\blacing\b/,'de veters','laces'],[/\bbinding\b|\bbies\b/,'de binding','binding'],[/\bwelting\b/,'de welting','welting'],[/\bvoering\b|\blining\b|\bbinnenkant\b/,'de voering','lining'],
 [/\bpalm\b|\bhandpalm\b/,'de palm','palm'],[/\bweb\b/,'het web','web'],[/\bstiksels?\b|\bstitching\b/,'het stiksel','stitching'],[/\bborduur\w*|\bembroidery\b/,'het borduurwerk','ring_emb'],[/\bbelt\b|\bpolsband\b/,'de belt','belt']];
const colourNames=field=>COMMERCE_CATALOG.palettes[PALETTE_OF(field)].map(c=>c.name);

export function checkRemark(remark,design) {
 const source=fold(remark),out=[],add=(status,text)=>{if(!out.some(o=>o.text===text))out.push({status,text});};
 // Anything between quotes, or after "=" or ":", is text for on the glove, not a wish about it.
 const wanted=[...source.matchAll(/["“”„]([^"“”„\n]{2,60})["“”„]|[=:]\s*([^\n]{2,60})/g)].map(m=>{const inner=m[1]??m[2],start=m.index+m[0].indexOf(inner);return {start,end:start+inner.length};});
 let wish=source;for(const {start,end} of wanted)wish=wish.slice(0,start)+' '.repeat(end-start)+wish.slice(end);
 const currentWeb=WEBS.find(w=>w.id===design.webType),name=w=>webName(w)==='H'?'H-Web':webName(w);

 const sizeWord=/\bmaat\b|\bsize\b|\binch\b|\btaglia\b|\btalla\b|\bgrosse\b/.test(wish);
 const sizes=names(wish,/(?<![\d.,])1[0-4](?:[.,]\d{1,2})?(?![\d]|[.,]\d)/g).filter(m=>!m.old&&!m.negated)
  .filter(m=>!/(?:€|\beuro?)\s*$/.test(wish.slice(0,m.index))&&!/^\s*(?:€|euro?\b|%)/.test(wish.slice(m.index+m.word.length)))
  .filter(m=>SIZES.includes(m.word.replace(',','.')+'"')&&/[.,]/.test(m.word)||sizeWord&&!/(?:nummer|number|\bnr\.?|#)\s*$/.test(wish.slice(0,m.index)))
  .map(m=>String(Number(m.word.replace(',','.')))+'"');
 const otherSizes=[...new Set(sizes)].filter(s=>s!==design.size);
 const webs=WEBS.filter(w=>w!==currentWeb&&names(wish,webPattern(w)).some(m=>!m.old&&!m.negated));
 const inches=s=>nl(s.replace('"',''));
 for(const size of otherSizes) {
  if(!SIZES.includes(size)){add(NO,'Maat '+inches(size)+' bestaat niet in de customizer. Wel: '+listed(SIZES.map(inches))+'.');continue;}
  for(const web of webs.length?webs:[currentWeb]) {
   if(web.sizes.includes(size))add(YES,'Maat '+inches(size)+' met web '+name(web)+' kan. Besteld: '+inches(design.size)+' met '+name(currentWeb)+'.');
   else add(NO,'Maat '+inches(size)+' kan niet met web '+name(web)+'. Dat web is er in '+listed(web.sizes.map(inches))+'. In maat '+inches(size)+' kan wel: '+listed(WEBS.filter(w=>w.sizes.includes(size)).map(name))+'.');
  }
 }
 if(!otherSizes.length)for(const web of webs) {
  if(web.sizes.includes(design.size))add(YES,'Web '+name(web)+' kan in maat '+inches(design.size)+'. Besteld: '+name(currentWeb)+'.');
  else add(NO,'Web '+name(web)+' kan niet in maat '+inches(design.size)+'. Dat web is er in '+listed(web.sizes.map(inches))+'.');
 }

 const hand=/\blinkshandig\w*|\bleft[- ]?handed\b|\blht\b/.test(wish)?'LHT':/\brechtshandig\w*|\bright[- ]?handed\b|\brht\b/.test(wish)?'RHT':null;
 if(hand&&hand!==design.hand)add(YES,(hand==='LHT'?'Linkshandige':'Rechtshandige')+' werper kan. Besteld: '+(design.hand==='LHT'?'linkshandig':'rechtshandig')+'.');
 for(const [re,pad,label] of [[/\bvingerkap\b|\bfinger ?hood\b/g,'Finger Hood','Vingerkap'],[/\bvingerpad\b|\bfinger ?pad\b/g,'Finger Pad','Vingerpad']])
  for(const m of names(wish,re))if(!m.old)m.negated?design.pad===pad&&add(YES,'Zonder '+label.toLowerCase()+' kan. Besteld: met.'):design.pad!==pad&&add(YES,label+' kan.');

 const flagWord=/\bvlag(?:getje|gen)?\b|\bflags?\b|\bfahne\b|\bflagge\b|\bbandiera\b|\bbandera\b/g,flagWords=names(wish,flagWord).filter(m=>!m.old);
 if(flagWords.length) {
  const known=FLAGS.filter(f=>!['None','Other Flag'].includes(f.id)),found=known.filter(f=>[f.nl,f.en,...({Netherlands:['nederlandse','dutch'],Belgium:['belgische','belgian'],Germany:['duitse','german'],Italy:['italiaanse','italian'],'United States':['amerikaanse','american','usa'],Japan:['japanse','japanese'],'Curaçao':['curacaose'],Aruba:['arubaanse']}[f.id]||[])]
   .some(n=>names(wish,new RegExp('\\b'+fold(n)+'\\b','g')).some(m=>!m.old&&!m.negated)));
  const surcharge='€ '+PRICE_CENTS.flag/100;
  if(flagWords.some(m=>m.negated)){if(design.flag!=='None')add(YES,'Zonder vlag kan. Besteld en berekend: met vlag ('+surcharge+').');}
  else if(!found.length)add(LOOK,'De opmerking gaat over een vlag, maar niet over een vlag die ik in de customizer herken.');
  for(const f of flagWords.some(m=>m.negated)?[]:found)if(f.id!==design.flag)add(YES,'Vlag '+f.nl+' kan. Besteld: '+(design.flag==='None'?'geen vlag, dus '+surcharge+' is nog niet betaald':FLAGS.find(x=>x.id===design.flag).nl)+'.');
 }

 for(const {start,end} of wanted) {
  const value=remark.slice(start,end).trim(),length=[...value].length;if(!value)continue;
  if(length>TEXT_MAX)add(NO,'Tekst “'+value+'” heeft '+length+' tekens, met spaties. De customizer staat er '+TEXT_MAX+' toe op duim of pink.');
  else add(YES,'Tekst “'+value+'” past: '+length+' van '+TEXT_MAX+' tekens.');
 }

 const parts=PARTS.filter(([re])=>re.test(wish)&&!(re.source.includes('web')&&webs.length)),seen=COLOURS.filter(([re])=>names(wish,re).some(m=>!m.old&&!m.negated));
 for(const [,label,exact] of seen) {
  if(parts.length!==1||seen.length!==1||!exact){add(LOOK,'De opmerking noemt de kleur '+label+'. Bekijk in de customizer of die kleur kan voor het bedoelde onderdeel.');continue;}
  const [,part,field]=parts[0],match=colourNames(field).filter(n=>exact.includes(n));
  if(match.length)add(YES,'Kleur '+label+' kan voor '+part+' ('+match.join(', ')+').');
  else add(NO,'Kleur '+label+' bestaat niet voor '+part+' in de customizer.');
 }
 if(!out.length)add(LOOK,'Ik herken in deze opmerking geen optie uit de customizer.');
 return out;
}
