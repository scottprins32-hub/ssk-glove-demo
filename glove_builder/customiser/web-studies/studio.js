import { GloveRenderer, loadGlove } from '../glove-engine.js';
import { stageBackground } from '../stage-background.js';

const $ = id => document.getElementById(id);
const concepts = {basket:'Basket',sms:'SMS','sasaki-1':'Sasaki I','sasaki-2':'Sasaki II'};
const photographicWebs = {
  sms:'https://item.rakuten.co.jp/fujispo/pe2410x602020c201210/',
  'sasaki-1':'https://item.rakuten.co.jp/fujispo/pe2312x149393c931210/',
  'sasaki-2':'https://item.rakuten.co.jp/fujispo/s2303404057/'
};
let showCatalogue=false;
const offered = {'h-web':'H-Web','spiral-i':'Spiral I','standard-i':'Standard I',smk:'SMK',smlee:'SMLEE','modified-trapeze':'Modified Trapeze','em-rocket':'Em Rocket','closed-diamond-net':'Closed Diamond Net',trapeze:'Trapeze'};
const webs = {...concepts,...offered};
const nativeViews = {back:'Back',palm:'Palm',thumb:'Thumb',pinky:'Pinky'};
const angles = {...nativeViews,inside:'Inner three-quarter',heel:'Heel'};
const palette = {'20':['Cardinal','#a31e31'],'10':['White','#f2f0ea'],'70':['Navy','#2a304a'],'90':['Black','#303132']};
const official = {'h-web':'H_Web.jpg','spiral-i':'Spiral_I_Web.png','standard-i':'Standard_I_Web.jpg',smk:'SMK_Web.jpg',smlee:'SMLEE_Web.jpg','modified-trapeze':'Modified_Trapeze_Web.jpg','em-rocket':'Em_Rocket_Web.jpg','closed-diamond-net':'Closed_Diamond_Net_Web.jpg',trapeze:'Trapeze_Web.jpg'};
const asset = name => 'web-studies/'+name+'?r=photo-09';
const start = new URLSearchParams(location.search);
let web = Object.hasOwn(webs,start.get('web'))?start.get('web'):'basket';
let angle = start.get('view')==='oblique'?'inside':Object.hasOwn(angles,start.get('view'))?start.get('view'):'thumb';
const imageCache = new Map();
const renderedWebColours = new Map();
let model, bounds, tones, fullSizeURL, revision = 0;
for(const [group,entries] of [['Generated studies',concepts],['In the live customiser',offered]]){
  const element=document.createElement('optgroup');element.label=group;
  for(const [id,name] of Object.entries(entries))element.append(new Option(name,id));
  $('web').append(element);
}
$('web').value=web;
for(const id of ['body-colour','web-colour','lace-colour','thread-colour']){
  for(const key of ['20','10','70','90'])$(id).append(new Option(palette[key][0],key));
  if(id==='lace-colour'||id==='thread-colour')$(id).value='10';
  $(id).onchange=refresh;
}
for(const [id,label] of Object.entries(angles)){
  const button=document.createElement('button');button.textContent=label;button.dataset.view=id;
  button.onclick=()=>{angle=id;refresh()};$('angles').append(button);
}
$('web').onchange=()=>{web=$('web').value;refresh()};
$('enlarge').onclick=()=>{$('detail-img').src=$('guide').src;$('detail-img').alt=$('guide').alt;$('detail').showModal()};
$('part').onclick=()=>{$('detail-img').src=asset(web+'-plate.webp');$('detail-img').alt=webs[web]+' isolated exterior';$('detail').showModal()};
$('close').onclick=()=>$('detail').close();

function filename(){
  if(angle==='heel')return asset('h-web-heel.webp');
  if(angle==='pinky')return asset('h-web-pinky.webp');
  return asset(web+'-'+angle+(angle==='inside'?'.jpg':'.webp'));
}
function caption(){
  if(angle==='heel')return 'Cardinal leather and white laces. This fixed-colour heel study uses the Rainbow H-Web wrist photograph.';
  if(angle==='pinky')return 'The web sits behind the fingers. All options share this pinky view.';
  if(angle==='inside')return 'Cardinal leather and white laces. This fixed-colour study looks into the pocket from above the thumb. The inside of the web and the lower attachment are estimates.';
  if(Object.hasOwn(photographicWebs,web))return angle==='palm'?'Photographed palm face fitted to the configurator glove.':'Photographed exterior fitted to the configurator glove.';
  if(Object.hasOwn(concepts,web))return angle==='palm'?'Estimated inside face, matched to the configurator glove.':'Generated web matched to the configurator glove.';
  if(web==='h-web')return 'H-Web rendered by the configurator.';
  return angle==='back'?'Back view from the live configurator.':'Current estimate from the live configurator.';
}
function updateReference(){
  const product=photographicWebs[web];
  const nativeFace=['back','palm','thumb'].includes(angle);
  const showPhoto=Boolean(product&&nativeFace&&!showCatalogue);
  $('source-row').hidden=!(product&&nativeFace);
  $('switch-ref').setAttribute('aria-pressed',String(showCatalogue));
  $('switch-ref').textContent=showCatalogue?'Show product photo':'Show catalogue';
  if(product)$('product-link').href=product;
  const guide=angle==='heel'?'web-studies/heel-source.jpg':showPhoto?asset(web+'-'+angle+'-reference.webp'):Object.hasOwn(concepts,web)?asset(web+'-catalogue.webp'):'assets/form/webs/'+official[web];
  const caption=angle==='heel'?'Original wrist-opening photograph':showPhoto?'Fujispo product photo · '+webs[web]+' · '+angles[angle]:'SSK catalogue reference for '+webs[web];
  $('guide').src=guide;$('guide').alt=caption;$('caption').textContent=caption;
}
$('switch-ref').onclick=()=>{showCatalogue=!showCatalogue;updateReference();};
function refresh(){
  const ticket=++revision;
  if(fullSizeURL){URL.revokeObjectURL(fullSizeURL);fullSizeURL=null;}
  if(angle==='heel'&&web!=='h-web')angle='thumb';
  const native=Object.hasOwn(nativeViews,angle);
  const design=Object.hasOwn(concepts,web);
  $('description').textContent=design?'Catalogue study. The web’s dimensions and attachment points still need confirmation.':'Available in the live customiser.';
  const editableTrim=Boolean(photographicWebs[web])&&native;
  $('trim-colours').hidden=!editableTrim;
  $('thread-colour').disabled=angle==='pinky';
  $('colours').hidden=!native;
  $('part-row').hidden=!design;
  $('part').textContent=Object.hasOwn(photographicWebs,web)?'Inspect the exterior cutout':'Inspect generated web';
  $('web-colour').disabled=angle==='pinky';
  for(const b of $('angles').children){b.hidden=b.dataset.view==='heel'&&web!=='h-web';b.setAttribute('aria-pressed',String(b.dataset.view===angle));}
  const text=webs[web]+' · '+angles[angle];
  $('photo').alt=text;$('render').setAttribute('aria-label',text);
  $('stage').classList.toggle('configurator-stage',native);
  $('photo').className=angle==='inside'?'angled':'';
  $('photo').src=filename();$('photo').hidden=false;$('render').hidden=true;$('full').href=filename();
  $('status').textContent=caption();updateReference();
  history.replaceState(null,'','?'+new URLSearchParams({web,view:angle}));
  const body=$('body-colour').value, colour=$('web-colour').value;
  const lace=editableTrim?$('lace-colour').value:'10';
  const thread=editableTrim&&angle!=='pinky'?$('thread-colour').value:'10';
  const colours=[palette[body][1],palette[lace][1],palette[thread][1]];
  if(angle!=='pinky')colours.push(palette[colour][1]);
  if(body==='20'&&(angle==='back'||angle==='thumb'))colours.push('#c8102e');
  $('stage').style.setProperty('--review-bg',stageBackground(colours));
  $('stage').style.setProperty('--review-glow',palette[body][1]);
  if(!native||body==='20'&&(angle==='pinky'||colour==='20')&&lace==='10'&&thread==='10')return;
  $('status').textContent='Loading selected colours…';
  renderColours(ticket,web,angle,body,colour,lace,thread).catch(()=>{if(ticket===revision)$('status').textContent='Could not load those colours. Showing the Cardinal reference.';});
}
function fetchImage(url){
  if(!imageCache.has(url)){
    const im=new Image();im.src=url;const task=im.decode().then(()=>im).catch(error=>{imageCache.delete(url);throw error});
    imageCache.set(url,task);
  }return imageCache.get(url);
}
async function renderColours(ticket,slug,view,body,colour,lace,thread){
  model??=loadGlove({progressive:true}).then(bundle=>new GloveRenderer(bundle)).catch(error=>{model=null;throw error});
  const renderer=await model;const useInsert=Object.hasOwn(concepts,slug)&&view!=='pinky';
  const nativeWeb=Object.hasOwn(concepts,slug)||slug==='h-web'?null:slug;
  if(useInsert&&!bounds)bounds=fetch(asset('placement.json')).then(r=>r.json()).catch(e=>{bounds=null;throw e;});
  if(useInsert&&!tones)tones=fetch(asset('native-web-tones.json')).then(r=>r.json()).catch(e=>{tones=null;throw e;});
  const photographic=useInsert&&Object.hasOwn(photographicWebs,slug);
  const recolourTrim=lace!=='10'||thread!=='10';
  const loaded=await Promise.all([
    useInsert?Promise.all([fetchImage(asset(view+'-cut.webp')),fetchImage(asset(slug+'-'+view+'-insert.webp'))]):null,
    useInsert?bounds:null,
    useInsert?tones:null,
    (useInsert||photographicWebs[slug]&&view==='pinky')&&body==='20'?fetchImage(asset('h-web-'+view+'.webp')):null,
    photographic?Promise.all(['fields','light'].map(kind=>fetchImage(asset(slug+'-'+view+'-'+kind+'.webp')))):null,
    renderer.views[view].loadSelection(nativeWeb,false,15),
    useInsert&&view==='thumb'?thumbRepair(renderer):null
  ]);
  const [layers,boxes,paletteByView,exactBody,material]=loaded;
  const repair=loaded[6];
  if(ticket!==revision)return;
  renderer.setView(view);renderer.setWeb(nativeWeb);renderer.setWebMarked(Boolean(nativeWeb));
  renderer.setPad('pad',palette[body][1]);renderer.setMaterials({});renderer.syncNativeHContour();
  const data=renderer.DATA, cv=$('render');cv.width=data.w;cv.height=data.h;
  const ctx=cv.getContext('2d');const state={palm:body};
  for(const z of data.zones){
    const f=z.field||z.id;
    state[z.id]=f==='web'?colour:['laces','welting','stitching','thumb_loops','pinky_loops','embroidery','ring_emb'].includes(f)?'10':f==='binding'&&body==='20'?'32':body;
  }
  state.palm=body;
  const sampleKey=view+'-'+colour;
  const needsTint=layers&&colour!=='20';
  if(!exactBody||recolourTrim||(needsTint&&!renderedWebColours.has(sampleKey))) {
    renderer.draw(ctx,state,15,null,false,false);
  }
  if(needsTint&&!renderedWebColours.has(sampleKey)){
    const pixels=ctx.getImageData(0,0,cv.width,cv.height).data;
    const offsets=paletteByView[view].samples;
    const median=[0,1,2].map(channel=>{
      const values=offsets.map(offset=>pixels[offset*4+channel]).sort((a,b)=>a-b);
      return values[Math.floor(values.length/2)];
    });
    renderedWebColours.set(sampleKey,median);
  }
  // Cardinal has a photographed base plate. Apply exactly the native colour
  // difference so pixels outside the edited stitching and lace keep that plate.
  let previous,dyedBody;
  if(recolourTrim){
    if(exactBody)previous=ctx.getImageData(0,0,cv.width,cv.height).data;
    for(const z of data.zones){
      const f=z.field||z.id;
      if(f==='laces')state[z.id]=lace;
      if(f==='stitching')state[z.id]=thread;
    }
    renderer.draw(ctx,state,15,null,false,false);
    if(exactBody)dyedBody=ctx.getImageData(0,0,cv.width,cv.height).data;
  }
  if(exactBody){
    ctx.clearRect(0,0,cv.width,cv.height);
    ctx.drawImage(exactBody,0,0);
    if(dyedBody){
      const plate=ctx.getImageData(0,0,cv.width,cv.height);
      for(let i=0;i<dyedBody.length;i+=4){
        for(let k=i;k<i+3;k++)plate.data[k]+=dyedBody[k]-previous[k];
      }
      ctx.putImageData(plate,0,0);
    }
  }
  if(layers){
    const [mask,insert]=layers;const [x,y]=boxes[view];ctx.globalCompositeOperation='destination-out';ctx.drawImage(mask,x,y);ctx.globalCompositeOperation='source-over';
    const target=renderedWebColours.get(sampleKey);
    const red=paletteByView[view].red;
    let overlay=insert;
    let behind;
    if(material)({front:overlay,behind}=tintPhoto(insert,...material,needsTint?target:null,red,colour==='10',lace,thread));
    else if(needsTint)overlay=tintLeather(insert,target,red,colour==='10');
    ctx.drawImage(overlay,x,y);
    if(behind){
      ctx.globalCompositeOperation='destination-over';ctx.drawImage(behind,x,y);
      ctx.globalCompositeOperation='source-over';
    }
    if(repair)finishThumbSide(ctx,renderer,state,repair);
  }
  const blob=await new Promise(resolve=>cv.toBlob(resolve,'image/png'));
  if(ticket!==revision)return;
  if(!blob)throw new Error('Could not export the rendered glove');
  fullSizeURL=URL.createObjectURL(blob);
  $('full').href=fullSizeURL;$('photo').hidden=true;cv.hidden=false;$('status').textContent=caption();
}
// The thumb side was traced with the H-web on it: its straps lap over the
// side of the index finger and its strap ends are tied through the thumb
// panel. Another web has neither. The engine already carries the repair for
// its own estimated webs (thumbWebEstimates.hWebTies): the whole side of the
// index finger and the thumb panel made whole. They are loaded here and laid
// over a fitted web, so it ends cleanly against the finger instead of
// showing the H-web's strap tabs, and no loose strap ends are left beside it.
async function thumbRepair(renderer){
  await renderer.views.thumb.loadSelection(null,false,15);      // the side's own data arrives with its first load
  const data=renderer.views.thumb.DATA,ties=data.thumbWebEstimates?.hWebTies;
  if(!ties)return null;
  const ids=[ties.mask,...Object.values(ties.heal)];
  const images=await Promise.all(ids.map(id=>fetchImage(data.assets[id])));
  return {ties,images:Object.fromEntries(ids.map((id,i)=>[id,images[i]]))};
}
function finishThumbSide(ctx,renderer,state,repair){
  const {ties,images}=repair;
  for(const [id,image] of Object.entries(images))renderer.imgs[id]=image;
  for(const [zone,id] of Object.entries(ties.heal)){
    const heal=renderer.tinted(id,renderer.hex(zone,state),zone,zone);
    // a few pixels wider, on the glove only: the soft rim of what it replaces,
    // and the seam the engine sealed in the old web's colour, go with it
    ctx.globalCompositeOperation='source-atop';
    for(let d=4;d>=1;d--)for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1],[1,1],[-1,1],[1,-1],[-1,-1]])ctx.drawImage(heal,heal._ox+dx*d,heal._oy+dy*d);
    ctx.globalCompositeOperation='source-over';ctx.drawImage(heal,heal._ox,heal._oy);
  }
  // the glove's own lacing and piping lie over that leather again, without the strap ends
  for(const zone of ['welting','binding','laces']){
    if(!renderer.imgs[zone]||!renderer.DATA.bbox[zone])continue;
    let layer=renderer.tinted(zone,renderer.hex(zone,state),zone);
    if(zone==='laces')layer=renderer.outside(layer,images[ties.mask]);
    ctx.drawImage(layer,layer._ox,layer._oy);
  }
}
function tintPhoto(im,fields,light,selected,red,white,lace,thread){
  const c=document.createElement('canvas');c.width=im.width;c.height=im.height;
  const g=c.getContext('2d',{willReadFrequently:true});
  function read(image){g.clearRect(0,0,c.width,c.height);g.drawImage(image,0,0);return g.getImageData(0,0,c.width,c.height);}
  const roles=read(fields).data,levels=read(light).data,out=read(im);
  const rgb=code=>[1,3,5].map(k=>parseInt(palette[code][1].slice(k,k+2),16));
  const cord=rgb(lace),seam=rgb(thread);
  function fibre(channel,tone,mid){
    const ratio=tone/mid;
    return ratio<1?channel*ratio:channel+(255-channel)*(1-Math.exp(-.60*(ratio-1)));
  }
  const behind=document.createElement('canvas');behind.width=c.width;behind.height=c.height;
  const bg=behind.getContext('2d'),seat=bg.createImageData(c.width,c.height);
  function leather(k,tone){
    const value=selected[k],ratio=tone/red;
    return white?(ratio<1?value*(.20+.80*ratio):value+(255-value)*(1-Math.exp(1-ratio))):fibre(value,tone,red);
  }
  const warmWhite=[1,.99,.96],p=out.data;
  for(let i=0;i<p.length;i+=4){
    if(roles[i+2]){
      const raw=[levels[i],roles[i],roles[i+1]];
      for(let k=0;k<3;k++)seat.data[i+k]=selected?leather(k,raw[0]):raw[k];
      seat.data[i+3]=255;
    }
    if(!p[i+3])continue;
    const cWeight=roles[i]/255,tWeight=roles[i+1]/255,hide=1-cWeight-tWeight;
    for(let k=0;k<3;k++){
      const warm=warmWhite[k];
      const baseC=levels[i+1]*warm,baseT=levels[i+2]*warm;
      let value=p[i+k];
      if(selected&&hide>0){
        value=hide*leather(k,levels[i])+cWeight*baseC+tWeight*baseT;
      }
      if(lace!=='10'&&cWeight)value+=cWeight*(fibre(cord[k],levels[i+1],197)-baseC);
      if(thread!=='10'&&tWeight)value+=tWeight*(fibre(seam[k],levels[i+2],185)-baseT);
      p[i+k]=value;
    }
  }
  g.putImageData(out,0,0);bg.putImageData(seat,0,0);return {front:c,behind};
}
function tintLeather(im,target,nativeRed,white){
  const c=document.createElement('canvas');c.width=im.width;c.height=im.height;
  const g=c.getContext('2d');g.drawImage(im,0,0);const data=g.getImageData(0,0,c.width,c.height),p=data.data;
  for(let i=0;i<p.length;i+=4){
    if(!p[i+3])continue;
    const chroma=(p[i]-Math.max(p[i+1],p[i+2]))/Math.max(1,p[i]);
    const leather=Math.max(0,Math.min(1,(chroma-.18)/.21));
    if(!leather)continue;
    const light=Math.min(1.38,Math.max(.16,p[i]/nativeRed));
    for(let k=0;k<3;k++){
      const dyed=Math.min(255,target[k]*light);
      const soft=light>1?target[k]+(255-target[k])*(1-Math.exp(1-light)):target[k]*(.32+.68*light);
      p[i+k]+=leather*(dyed+white*(soft-dyed)-p[i+k]);
    }
  }g.putImageData(data,0,0);return c;
}
refresh();
