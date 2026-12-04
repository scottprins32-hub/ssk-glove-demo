const $ = id => document.getElementById(id);
const ACCESS = 'ssk-mitt-studio-v1';
const TRACE = 'ssk-mitt-tracer-v1';
const colours = {
  '10':['Wit','#f2f0ea'], '12':['Camel','#e5d7ab'], '20':['Cardinal','#a31e31'],
  '35':['Oranje','#cf582e'], '43':['Cork Tan','#9c6d37'], '48':['Roodbruin','#642e2d'],
  '51':['Donkergroen','#244c40'], '60':['Royal','#274178'], '70':['Navy','#252b3f'],
  '90':['Zwart','#252323'], '93':['Grijs','#828181']
};
const models = {
  catcher: [['standard','Catcher Mitt Web'],['ii','Catcher Mitt Web II']],
  'first-base': [['cross','F-Cross Web'],['standard','First Mitt Web']]
};
const zoneNames = {body:'Basisleer',web:'Webleer',laces:'Veters',binding:'Bies',lining:'Voering',stitching:'Stiksel'};
const roles = Object.keys(zoneNames);
const sideNames = {back:'achterkant',palm:'palm',thumb:'duimzijde',pinky:'pinkzijde'};
const photoOnly = side => side==='thumb'||side==='pinky';
const available = (model,side) => Object.hasOwn(sideNames,side)&&(!photoOnly(side)||model==='first-base');
const original = {'body':95,'web':95,'laces':215,'binding':94,'lining':57,'stitching':171};
const initial = {body:'70',web:'20',laces:'12',binding:'51',lining:'90',stitching:'12'};
const canvas = $('mitt'), draw = canvas.getContext('2d');
const viewCache = new Map();
let model='catcher', side='palm', part='web', projects={}, ticket=0;
try {
  const saved=JSON.parse(localStorage.getItem(ACCESS));
  if(Object.hasOwn(models,saved?.model))model=saved.model;
  if(available(model,saved?.side))side=saved.side;
  if(saved?.projects&&typeof saved.projects==='object')projects=saved.projects;
} catch {}
for(const [id,webs] of Object.entries(models)) {
  const project=projects[id]||{};
  projects[id]={web:webs.some(([key])=>key===project.web)?project.web:webs[0][0],colours:{}};
  for(const key of roles) {
    const saved=project.colours?.[key];
    projects[id].colours[key]=Object.hasOwn(colours,saved)?saved:initial[key];
  }
}

function persist(){
  try {localStorage.setItem(ACCESS,JSON.stringify({model,side,projects}));}
  catch {}
}

function previews(){
  const snapshot=new URLSearchParams(location.search);
  const title=$('model').selectedOptions[0].textContent;
  const isAlternate=models[model][0][0]!==projects[model].web;
  const viewLabel=title+' · '+sideNames[side];
  const reference=$('webReference');
  reference.src='assets/'+model+'-'+projects[model].web+'-reference.webp';
  reference.alt=$('web').selectedOptions[0].textContent+' in de SSK-catalogus';
  $('summary').textContent=photoOnly(side)?viewLabel+' · productfoto voor het traceren':
    isAlternate?'Webreferentie geselecteerd. In beeld staat het basisweb van dit model.':viewLabel;
  $('trace').href='tracer.html?view='+model+'-'+side;
  snapshot.set('model',model);snapshot.set('view',side);
  history.replaceState(null,'','?'+snapshot.toString());
  canvas.setAttribute('aria-label',viewLabel);
}

async function decode(url){
  const image=new Image();
  image.src=url;
  await image.decode();
  return image;
}
function view(id){
  if(viewCache.has(id))return viewCache.get(id);
  const pending=Promise.all([decode('assets/'+id+'.webp'),photoOnly(id.slice(id.lastIndexOf('-')+1))?null:decode('assets/'+id+'-id.png')]).then(([source,map])=>{
    const temp=document.createElement('canvas');
    temp.width=source.width;temp.height=source.height;
    const ctx=temp.getContext('2d',{willReadFrequently:true});
    ctx.drawImage(source,0,0);
    const pixels=ctx.getImageData(0,0,temp.width,temp.height);
    if(!map)return {pixels,mapping:null};
    ctx.clearRect(0,0,temp.width,temp.height);ctx.drawImage(map,0,0);
    const mapping=ctx.getImageData(0,0,temp.width,temp.height);
    return {pixels,mapping};
  }).catch(error=>{viewCache.delete(id);throw error});
  viewCache.set(id,pending);
  return pending;
}
const defaultTrace=fetch('traces.json').then(response=>response.json());

function tracePaths(shapes,w,h){
  const mask=document.createElement('canvas');mask.width=w;mask.height=h;
  const g=mask.getContext('2d',{willReadFrequently:true});
  for(const shape of shapes){
    if(!Array.isArray(shape.pts)||shape.pts.length<3)continue;
    g.beginPath();shape.pts.forEach(([x,y],i)=>i?g.lineTo(x,y):g.moveTo(x,y));g.closePath();g.fill();
  }
  return g.getImageData(0,0,w,h).data;
}

function applyTrace(id,defaults,map,w,h){
  let edited;
  try {edited=JSON.parse(localStorage.getItem(TRACE))?.shapes;} catch {}
  if(!Array.isArray(edited)||edited.length>1200)return null;
  const original=defaults.shapes.filter(shape=>shape.view===id);
  const current=edited.filter(shape=>shape.view===id);
  const group=(shapes,cat)=>shapes.filter(shape=>shape.cat===cat);
  const equals=(a,b)=>a.length===b.length&&a.every((shape,i)=>JSON.stringify(shape.pts)===JSON.stringify(b[i].pts));
  const owner=Uint8Array.from({length:w*h},(_,i)=>map?.[i*4]??1);
  let cut=null;
  for(const cat of [...roles,'opening','remove','outline']){
    const before=group(original,cat),after=group(current,cat);
    if(equals(before,after))continue;
    const mask=tracePaths(after,w,h);
    if(cat==='opening'||cat==='remove'||cat==='outline'){
      cut??=new Uint8Array(w*h);
      for(let j=0;j<cut.length;j++){
        if(cat==='outline'?after.length&&mask[j*4+3]<128:mask[j*4+3]>=128)cut[j]=1;
      }
    }else{
      const previous=tracePaths(before,w,h), role=roles.indexOf(cat)+1;
      for(let j=0;j<owner.length;j++){
        const mapped=map?.[j*4];
        if(mapped===7 || (mapped===3 && cat!=='laces'))continue;
        if(mask[j*4+3]>=128)owner[j]=role;
        else if(previous[j*4+3]>=128&&owner[j]===role)owner[j]=1;
      }
    }
  }
  const stitches=current.filter(shape=>shape.cat==='stitch_path'&&Array.isArray(shape.pts)&&shape.pts.length>=2);
  return {owner,cut,stitches};
}

function drawStitches(stitches,colour){
  draw.save();
  draw.globalCompositeOperation='source-atop';
  draw.lineCap='round';
  draw.lineJoin='round';
  draw.setLineDash([3.8,4.4]);
  for(const {pts} of stitches){
    const path=new Path2D();
    path.moveTo(...pts[0]);
    for(const point of pts.slice(1))path.lineTo(...point);
    draw.strokeStyle='#261d1790';
    draw.lineWidth=2.7;
    draw.stroke(path);
    draw.strokeStyle=colour;
    draw.lineWidth=1.6;
    draw.stroke(path);
  }
  draw.restore();
}

async function render(){
  const id=model+'-'+side,revision=++ticket;
  const project=projects[model];
  const chosen=roles.map(key=>colours[project.colours[key]][1]);
  $('loading').hidden=viewCache.has(id);
  try{
    const [{pixels,mapping},defaults]=await Promise.all([view(id),defaultTrace]);
    if(revision!==ticket)return;
    const w=pixels.width,h=pixels.height;
    canvas.width=w;canvas.height=h;
    const corrected=applyTrace(id,defaults,mapping?.data,w,h);
    const output=draw.createImageData(w,h);
    const targets=chosen.map(hex=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)));
    const mids=roles.map(role=>original[role]);
    for(let i=0, j=0;i<output.data.length;i+=4,j++){
      const label=corrected?.owner[j]??mapping?.data[i]??7;
      if(!label||corrected?.cut?.[j])continue;
      const r=pixels.data[i],g=pixels.data[i+1],b=pixels.data[i+2],a=pixels.data[i+3];
      if(!a)continue;
      if(!mapping||label===7){
        output.data[i]=r;output.data[i+1]=g;output.data[i+2]=b;output.data[i+3]=a;
        continue;
      }
      const l=.27*r+.55*g+.18*b;
      const index=label-1, rgb=targets[index], factor=Math.max(.15,Math.min(1.9,l/mids[index]));
      for(let k=0;k<3;k++){
        const white=rgb[k]>192;
        output.data[i+k]=white ? (factor>1?rgb[k]+(255-rgb[k])*(1-Math.exp(1-factor)):rgb[k]*(.19+.81*factor))
                                : rgb[k]*factor+(255-rgb[k])*Math.max(0,factor-1)*.12;
      }
      output.data[i+3]=a;
    }
    draw.putImageData(output,0,0);
    if(mapping&&corrected?.stitches.length)drawStitches(corrected.stitches,colours[project.colours.stitching][1]);
    $('loading').hidden=true;
  }catch{
    if(revision===ticket){$('loading').textContent='Voorbeeld kon niet laden. Herlaad om opnieuw te proberen.';$('loading').hidden=false;}
  }
}
function controls(){
  $('model').value=model;
  document.querySelector('.picker').hidden=photoOnly(side);
  $('web').replaceChildren(...models[model].map(([key,label])=>new Option(label,key)));
  $('web').value=projects[model].web;
  if(side==='palm'&&part==='lining')part='web';
  $('part').replaceChildren(...roles.filter(key=>key!=='lining'||side==='back').map(key=>new Option(zoneNames[key],key)));
  $('part').value=part;
  $('catalogue').src=$('catalogueLink').href='assets/'+model+'-catalogue.webp';
  for(const button of document.querySelectorAll('[data-side]')){
    button.hidden=!available(model,button.dataset.side);
    button.setAttribute('aria-pressed',String(button.dataset.side===side));
  }
  swatches();
  previews();
}
function swatches(){
  const current=projects[model].colours[part];
  for(const button of $('palette').children)button.setAttribute('aria-pressed',String(button.dataset.colour===current));
  $('selection').textContent=zoneNames[part]+' · '+colours[current][0];
}
function update(){if(!available(model,side))side='palm';persist();controls();render();}
for(const [key,[name,hex]] of Object.entries(colours)){
  const button=document.createElement('button');button.type='button';button.title=name;
  button.dataset.colour=key;button.setAttribute('aria-label',name);button.style.setProperty('--swatch',hex);
  button.onclick=()=>{projects[model].colours[part]=key;persist();swatches();render();};
  $('palette').append(button);
}
$('model').onchange=()=>{model=$('model').value;update();};
$('web').onchange=()=>{projects[model].web=$('web').value;persist();previews();};
$('part').onchange=()=>{part=$('part').value;swatches();};
for(const button of document.querySelectorAll('[data-side]'))button.onclick=()=>{side=button.dataset.side;update();};
window.addEventListener('storage',e=>{if(e.key===TRACE)render();});
const query=new URLSearchParams(location.search);
if(Object.hasOwn(models,query.get('model')))model=query.get('model');
if(available(model,query.get('view')))side=query.get('view');
update();
