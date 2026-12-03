import { GloveRenderer, loadGlove } from '../glove-engine.js';

const $ = id => document.getElementById(id);
const concepts = {basket:'Basket',sms:'SMS','sasaki-1':'Sasaki I','sasaki-2':'Sasaki II'};
const offered = {'h-web':'H-Web','spiral-i':'Spiral I','standard-i':'Standard I',smk:'SMK',smlee:'SMLEE','modified-trapeze':'Modified Trapeze','em-rocket':'Em Rocket','closed-diamond-net':'Closed Diamond Net',trapeze:'Trapeze'};
const webs = {...concepts,...offered};
const nativeViews = {back:'Back',palm:'Palm',thumb:'Thumb',pinky:'Pinky'};
const angles = {...nativeViews,inside:'Inner three-quarter',heel:'Heel'};
const palette = {'20':['Cardinal','#a31e31'],'10':['White','#f2f0ea'],'70':['Navy','#2a304a'],'90':['Black','#303132']};
const official = {'h-web':'H_Web.jpg','spiral-i':'Spiral_I_Web.png','standard-i':'Standard_I_Web.jpg',smk:'SMK_Web.jpg',smlee:'SMLEE_Web.jpg','modified-trapeze':'Modified_Trapeze_Web.jpg','em-rocket':'Em_Rocket_Web.jpg','closed-diamond-net':'Closed_Diamond_Net_Web.jpg',trapeze:'Trapeze_Web.jpg'};
const asset = name => 'web-studies/'+name+'?r=leather-02';
const start = new URLSearchParams(location.search);
let web = Object.hasOwn(webs,start.get('web'))?start.get('web'):'basket';
let angle = start.get('view')==='oblique'?'inside':Object.hasOwn(angles,start.get('view'))?start.get('view'):'thumb';
const imageCache = new Map();
let model, bounds, fullSizeURL, revision = 0;
for(const [group,entries] of [['Generated studies',concepts],['In the live customiser',offered]]){
  const element=document.createElement('optgroup');element.label=group;
  for(const [id,name] of Object.entries(entries))element.append(new Option(name,id));
  $('web').append(element);
}
$('web').value=web;
for(const id of ['body-colour','web-colour']){
  for(const key of ['20','10','70','90'])$(id).append(new Option(palette[key][0],key));
  $(id).onchange=refresh;
}
for(const [id,label] of Object.entries(angles)){
  const button=document.createElement('button');button.textContent=label;button.dataset.view=id;
  button.onclick=()=>{angle=id;refresh()};$('angles').append(button);
}
$('web').onchange=()=>{web=$('web').value;refresh()};
$('enlarge').onclick=()=>{$('detail-img').src=$('guide').src;$('detail-img').alt=$('guide').alt;$('detail').showModal()};
$('part').onclick=()=>{$('detail-img').src=asset(web+'-plate.webp');$('detail-img').alt=webs[web]+' generated web on its own';$('detail').showModal()};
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
  if(Object.hasOwn(concepts,web))return angle==='palm'?'Estimated inside face. The catalogue shows the outside only.':'Generated web fitted inside the existing traced glove.';
  if(web==='h-web')return 'Photographed H-Web geometry with studio lighting on the palm and back.';
  return angle==='back'?'Existing web on the traced glove, shown with the studio leather finish.':angle==='palm'?'Estimated inside face with the studio leather finish.':'Current estimate from the live customiser.';
}
function refresh(){
  const ticket=++revision;
  if(fullSizeURL){URL.revokeObjectURL(fullSizeURL);fullSizeURL=null;}
  if(angle==='heel'&&web!=='h-web')angle='thumb';
  const native=Object.hasOwn(nativeViews,angle);
  const design=Object.hasOwn(concepts,web);
  $('description').textContent=design?'Catalogue study. The web’s dimensions and attachment points still need confirmation.':'Available in the live customiser.';
  $('colours').hidden=!native;
  $('part-row').hidden=!design;
  $('web-colour').disabled=angle==='pinky';
  for(const b of $('angles').children){b.hidden=b.dataset.view==='heel'&&web!=='h-web';b.setAttribute('aria-pressed',String(b.dataset.view===angle));}
  const text=webs[web]+' · '+angles[angle];
  $('photo').alt=text;$('render').setAttribute('aria-label',text);
  $('stage').classList.toggle('studio-light',angle==='palm'||angle==='back');
  $('photo').className=angle==='inside'?'angled':'';
  $('photo').src=filename();$('photo').hidden=false;$('render').hidden=true;$('full').href=filename();
  $('status').textContent=caption();const guide=angle==='heel'?'web-studies/heel-source.jpg':design?asset(web+'-catalogue.webp'):'assets/form/webs/'+official[web];
  $('guide').src=guide;$('guide').alt=angle==='heel'?'Original wrist-opening photograph':'SSK catalogue reference for '+webs[web];
  $('caption').textContent=$('guide').alt;
  history.replaceState(null,'','?'+new URLSearchParams({web,view:angle}));
  const body=$('body-colour').value, colour=$('web-colour').value;
  if(!native||body==='20'&&(angle==='pinky'||colour==='20'))return;
  $('status').textContent='Loading selected colours…';
  renderColours(ticket,web,angle,body,colour).catch(()=>{if(ticket===revision)$('status').textContent='Could not load those colours. Showing the Cardinal reference.';});
}
function fetchImage(url){
  if(!imageCache.has(url)){
    const im=new Image();im.src=url;const task=im.decode().then(()=>im).catch(error=>{imageCache.delete(url);throw error});
    imageCache.set(url,task);
  }return imageCache.get(url);
}
async function renderColours(ticket,slug,view,body,colour){
  model??=loadGlove({progressive:true}).then(bundle=>new GloveRenderer(bundle)).catch(error=>{model=null;throw error});
  const renderer=await model;const useInsert=Object.hasOwn(concepts,slug)&&view!=='pinky';
  const nativeWeb=Object.hasOwn(concepts,slug)||slug==='h-web'?null:slug;
  const inserts=useInsert?Promise.all([fetchImage(asset(view+'-cut.webp')),fetchImage(asset(slug+'-'+view+'-insert.webp'))]):null;
  if(!bounds)bounds=fetch(asset('placement.json')).then(r=>r.json()).catch(e=>{bounds=null;throw e;});
  const source=renderer.views[view];await source.loadSelection(nativeWeb,false,15);
  const layers=await inserts,boxes=await bounds;
  const exactBody=useInsert && body==='20'?await fetchImage(asset('h-web-'+view+'.webp')):null;
  const litView=view==='palm'||view==='back';
  const baseLight=litView&&!exactBody?await readLightMap(asset(view+'-illumination.webp')):null;
  const webLight=litView&&!useInsert?await readLightMap(asset(slug+'-'+view+'-web-light.webp')):null;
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
  if(exactBody)ctx.drawImage(exactBody,0,0);
  else renderer.draw(ctx,state,15,null,false,false);
  if(layers){
    const [mask,insert]=layers;const [x,y]=boxes[view];ctx.globalCompositeOperation='destination-out';ctx.drawImage(mask,x,y);ctx.globalCompositeOperation='source-over';
    ctx.drawImage(colour==='20'?insert:tintLeather(insert,palette[colour][1]),x,y);
  }
  if(baseLight)applyLightMap(ctx,baseLight,0,0);
  if(webLight)applyLightMap(ctx,webLight,boxes[view][0],boxes[view][1]);
  const blob=await new Promise(resolve=>cv.toBlob(resolve,'image/png'));
  if(ticket!==revision)return;
  if(!blob)throw new Error('Could not export the rendered glove');
  fullSizeURL=URL.createObjectURL(blob);
  $('full').href=fullSizeURL;$('photo').hidden=true;cv.hidden=false;$('status').textContent=caption();
}
const lightMaps=new Map();
async function readLightMap(url){
  if(!lightMaps.has(url)){
    const encoded=fetchImage(url).then(im=>{
      const c=document.createElement('canvas');c.width=im.width;c.height=im.height;
      const ctx=c.getContext('2d',{willReadFrequently:true});ctx.drawImage(im,0,0);
      return ctx.getImageData(0,0,c.width,c.height);
    }).catch(error=>{lightMaps.delete(url);throw error});
    lightMaps.set(url,encoded);
  }
  return lightMaps.get(url);
}
function applyLightMap(ctx,map,x,y){
  const pixels=ctx.getImageData(x,y,map.width,map.height);
  const target=pixels.data,light=map.data;
  for(let i=0;i<target.length;i+=4){
    if(!target[i+3]||(light[i]===128&&!light[i+1]))continue;
    const gain=light[i]/128;
    const white=Math.max(0,Math.min(1,(Math.min(target[i],target[i+1],target[i+2])-150)/65));
    const reflection=light[i+1]/255*(1-.55*white);
    for(let k=0;k<3;k++){
      const base=target[i+k];
      let diffuse=Math.min(255,base*gain);
      if(white){
        const soft=gain>1?base+(255-base)*(1-Math.exp(-1.6*(gain-1))):base*(1+.58*(gain-1));
        diffuse+=(soft-diffuse)*white;
      }
      target[i+k]=diffuse+(255-diffuse)*reflection;
    }
  }
  ctx.putImageData(pixels,x,y);
}
function tintLeather(im,hex){
  const c=document.createElement('canvas');c.width=im.width;c.height=im.height;
  const g=c.getContext('2d');g.drawImage(im,0,0);const data=g.getImageData(0,0,c.width,c.height),p=data.data;
  const target=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));
  const white=Math.max(0,Math.min(1,(Math.min(...target)-160)/68));
  for(let i=0;i<p.length;i+=4){
    if(!p[i+3])continue;
    const chroma=(p[i]-Math.max(p[i+1],p[i+2]))/Math.max(1,p[i]);
    const leather=Math.max(0,Math.min(1,(chroma-.18)/.21));
    if(!leather)continue;
    const light=Math.min(1.38,Math.max(.16,p[i]/160));
    for(let k=0;k<3;k++){
      const dyed=Math.min(255,target[k]*light);
      const soft=light>1?target[k]+(255-target[k])*(1-Math.exp(1-light)):target[k]*(.32+.68*light);
      p[i+k]+=leather*(dyed+white*(soft-dyed)-p[i+k]);
    }
  }g.putImageData(data,0,0);return c;
}
refresh();
