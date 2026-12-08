import {leatherPalette, shadeLeather, shadeLeatherLevels} from './zpro-leather.js';
import {editCrossLayers} from './zpro-cross-layers.js';
import {palmPaths} from './catcher-palm-paths.js';

const $ = id => document.getElementById(id);
const ACCESS = 'ssk-mitt-studio-v1';
const TRACE = 'ssk-mitt-tracer-v1';
const query=new URLSearchParams(location.search);
const previewMode=query.get('preview')==='1';
const english=previewMode&&query.get('lang')==='en';
const localText=(nl,en)=>english?en:nl;
if(previewMode){
  document.body.classList.add('preview-mode');
  document.documentElement.lang=localText('nl','en');
  document.title=localText('SSK · Mitt ontwerpen','SSK · Design your mitt');
  $('mitt-heading').textContent=localText('Mitt-preview','Mitt preview');
  $('back-to-builder').href='../?mitt-preview=1&lang='+document.documentElement.lang;
  $('back-to-builder').textContent=localText('Naar de customiser','Glove customiser');
  $('back-to-builder').setAttribute('aria-label',localText('Terug naar de customiser','Back to the customiser'));
  $('back-to-builder').hidden=false;
  $('pick-on-mitt').hidden=false;
  if(english){
    for(const node of document.querySelectorAll('[data-en]'))node.textContent=node.dataset.en;
    document.querySelector('.stage-actions nav').setAttribute('aria-label','View');
    $('palette').setAttribute('aria-label','Preview colours');
    document.querySelector('.canvas-card').setAttribute('aria-label','Mitt preview');
  }
}
const colours = {
  '10':[localText('Wit','White'),'#f2f0ea'], '12':['Camel','#e5d7ab'], '20':['Cardinal','#a31e31'],
  '35':[localText('Oranje','Orange'),'#cf582e'], '43':['Cork Tan','#9c6d37'], '48':[localText('Roodbruin','Red-brown'),'#642e2d'],
  '51':[localText('Donkergroen','Dark green'),'#244c40'], '60':['Royal','#274178'], '70':['Navy','#252b3f'],
  '90':[localText('Zwart','Black'),'#252323'], '93':[localText('Grijs','Grey'),'#828181']
};
const models = {
  catcher: [['standard','Catcher Mitt Web'],['ii','Catcher Mitt Web II']],
  'first-base': [['cross',localText('ZPro-kruisweb','ZPro cross web')],['standard','First Mitt Web'],['fit',localText('First Mitt Web · fotostudie','First Mitt Web photo study')]],
  peof535: [['cross','F-Cross Web'],['standard','First Mitt Web']]
};
const zoneNames = {body:'Basisleer',web:'Webleer',laces:'Veters',binding:'Bies',lining:'Voering',stitching:'Stiksel'};
zoneNames.side_panel='Zijpaneel';
zoneNames.web2='Web 2 · middenstrook';
const originalRoles = Object.keys(zoneNames);
Object.assign(zoneNames,{back1:'Back 1 · rand rond het web',back2:'Back 2 · tussen web en polsband',back3:'Back 3 · grote rugplaat',back4:'Rug 4 · pinkkant',thumb_loop:'Duimlus',pinky_loop:'Pinklus',welting:'Welting'});
const roles=Object.keys(zoneNames);
const photoRoles=roles.filter(key=>key!=='side_panel');
const catcherPanels={back1:'Rug 1 · buitenschaal',back2:'Rug 2 · duimplaat',back3:'Rug 3 · bij het web',back4:'Rug 4 · tussen de biezen',back5:'Rug 5 · pinkrand',thumb_loop:'Duimlus',pinky_loop:'Pinklus',adjuster:'Verstelband',uloop:'Houder van de verstelband',welting:'Lengtebies tussen de vingerpanelen',belt:'Belt · polsband',toe:'Toe',palm:'Palm'};
const catcherRoles=originalRoles.concat(Object.keys(catcherPanels));
zoneNames.cross_post='Web 2 · middenband';
const zproBackFields=['back1','back2','back3'];
const zproPanelFields=[...zproBackFields,'belt'];
const zproFieldsByView={back:zproPanelFields,thumb:['back1','back2','belt'],pinky:['back3','belt'],palm:[]};
const zproRoles=originalRoles.concat('cross_post',zproPanelFields);
const modelRoles=id=>id==='peof535'?photoRoles:id==='catcher'?catcherRoles:zproRoles;
const panelViews={back:['back1','back2','back3','back4','back5','welting','thumb_loop','pinky_loop','adjuster','uloop'],thumb:['back2','thumb_loop'],pinky:['back1','back3','back4','back5','welting','pinky_loop','adjuster','uloop'],palm:[]};
const materialIds={body:1,web:2,laces:3,binding:4,lining:5,stitching:6,side_panel:8,web2:9,back1:10,back2:11,back3:12,back4:13,thumb_loop:14,pinky_loop:15,welting:16,back5:17,adjuster:18,uloop:19,cross_post:20,cut_edge:21,belt:22,toe:23,palm:24,web_recess:25};
const materialFields=Object.fromEntries(Object.entries(materialIds).map(([field,id])=>[id,field]));
const englishFields={
  body:'Base leather',web:'Web leather',web2:'Web 2 · centre strip',laces:'Laces',binding:'Binding',
  lining:'Lining',stitching:'Stitching',side_panel:'Side panel',back1:'Back 1 · panel around the web',
  back2:'Back 2 · between web and wrist strap',back3:'Back 3 · main back panel',back4:'Back 4 · pinky panel',
  back5:'Back 5 · pinky edge',thumb_loop:'Thumb loop',pinky_loop:'Pinky loop',welting:'Welting',
  adjuster:'Adjuster strap',uloop:'Adjuster strap keeper',cross_post:'Web 2 · centre post',belt:'Belt · wrist strap',toe:'Toe',palm:'Palm'
};
const englishCatcherPanels={
  back1:'Back 1 · outer shell',back2:'Back 2 · thumb panel',back3:'Back 3 · near the web',
  back4:'Back 4 · between the welts',welting:'Welting between the fingers'
};
const leatherFields={
  catcher:['body','web','side_panel','back1','back2','back3','back4','back5','thumb_loop','pinky_loop','adjuster','uloop','belt','toe','palm'],
  peof535:['body','web','web2','back1','back2','back3','back4'],
  'first-base':['body','side_panel',...zproPanelFields]
};
const catcherPanelId=Object.fromEntries(Object.keys(catcherPanels).map(key=>[materialIds[key],key]));
const sideNames = {back:localText('achterkant','back'),palm:'palm',thumb:localText('duimzijde','thumb'),pinky:localText('pinkzijde','pinky')};
const sidePhoto = side => side==='thumb'||side==='pinky';
const selectableModels=['catcher','first-base'];
const available = (model,side) => selectableModels.includes(model)&&Object.hasOwn(sideNames,side);
const restoredModel = model => model==='peof535'?'first-base':selectableModels.includes(model)?model:null;
// Reference exposure measured on the intact leather in each source plate.
const exposures = {
  'catcher-back':[0,78,82,217,88,44,171],
  'catcher-palm':[0,73,71,216,88,63,171],
  'first-base-back':[0,78,77,222,96,44,171],
  'first-base-palm':[0,60,67,221,108,58,171]
};
const initial = {web2:'20',side_panel:'70',body:'70',web:'20',laces:'12',binding:'51',lining:'90',stitching:'12'};
const photoURLs={cross:'https://www.fujispo.com/view/item/000000033574',standard:'https://www.fujispo.com/view/item/000000026125'};
const catcherThumbPhotoURL='https://www.kyujisensei-shopping.com/shopdetail/000000002660/';
const canvas = $('mitt'), draw = canvas.getContext('2d');
const viewCache = new Map();
const leatherPaletteByDye = new Map();
const catcherBackPhotos=['3300','3350'];
const firstBaseBackPhotos=['zpro','1225','1250','1300'];
const isFirstBasePhotoView=id=>/^first-base-(1225|1250|1300)-back$/.test(id);
const firstBaseProductView=()=>`first-base-${firstBaseBackPhoto}-back`;
const firstBaseProductName=()=>`SE-FB-${firstBaseBackPhoto}`;
let firstBaseBackPhoto='zpro';
const isCatcherBack=()=>model==='catcher'&&side==='back';
const isCatcher3300Palm=()=>model==='catcher'&&side==='palm'&&catcherBackPhoto==='3300';
const isCatcherProductPhoto=()=>isCatcherBack()||isCatcher3300Palm();
const isFirstBaseBack=()=>model==='first-base'&&side==='back';
const isFirstBaseProductPhoto=()=>isFirstBaseBack()&&firstBaseBackPhoto!=='zpro';
const isProductPhoto=()=>isCatcherProductPhoto()||isFirstBaseProductPhoto();
const catcherProductAsset=id=>/^catcher-(3300-(back|palm)|3350-back)$/.test(id);
const catcherBackCords=id=>/^catcher-(3300|3350)-back$/.test(id);
const registeredCatcherCords=id=>catcherBackCords(id)||id==='catcher-3300-palm';
const zproCrossView=id=>/^first-base-(back|palm|thumb)$/.test(id);
let catcherBackPhoto=catcherBackPhotos[0];
let sourceMode=null;
let renderedMount=null;
let pickLayer=null;
let thumbPhotoSelected=query.get('thumb-photo')==='1';
const hasThumbChoice=()=>model==='catcher'&&projects.catcher.web==='ii'&&side==='thumb';
const isThumbPhoto=()=>thumbPhotoSelected&&hasThumbChoice();
const webSourcePhoto=()=>isFirstBaseProductPhoto()?null:model==='catcher'&&projects.catcher.web==='ii'&&side!=='pinky'&&!isThumbPhoto()&&!isCatcherProductPhoto()
  ? 'catcher-ii-reference-'+(side==='palm'?'palm':'oblique') :
  model==='first-base'&&projects[model].web!=='cross'&&side!=='pinky'?'peof535-standard-'+side:null;
let model='catcher', side='palm', part='web', projects={}, ticket=0;
try {
  const saved=JSON.parse(localStorage.getItem(ACCESS));
  model=restoredModel(saved?.model)??model;
  if(available(model,saved?.side))side=saved.side;
  if(catcherBackPhotos.includes(saved?.catcherBackPhoto))catcherBackPhoto=saved.catcherBackPhoto;
  if(firstBaseBackPhotos.includes(saved?.firstBaseBackPhoto))firstBaseBackPhoto=saved.firstBaseBackPhoto;
  if(saved?.projects&&typeof saved.projects==='object')projects=saved.projects;
} catch {}
for(const id of selectableModels) {
  const webs=models[id];
  const project=projects[id]||{};
  projects[id]={web:webs.some(([key])=>key===project.web)?project.web:webs[0][0],colours:{}};
  for(const key of modelRoles(id)) {
    const saved=project.colours?.[key]??(key==='web2'?project.colours?.web:undefined);
    const inherits=key==='cross_post'||(id==='catcher'?Object.hasOwn(catcherPanels,key):zproPanelFields.includes(key));
    projects[id].colours[key]=Object.hasOwn(colours,saved)?saved:inherits?null:initial[key];
  }
}

function persist(){
  try {localStorage.setItem(ACCESS,JSON.stringify({model,side,projects,catcherBackPhoto,firstBaseBackPhoto}));}
  catch {}
}

function mountedWeb(){
  if(isThumbPhoto()||isProductPhoto())return null;
  const web=projects[model].web;
  return model!=='peof535' && side!=='pinky' && web!==models[model][0][0] ? model+'-'+web+'-'+side : null;
}

function nativeView(){
  if(isFirstBaseProductPhoto())return firstBaseProductView();
  if(isThumbPhoto())return 'catcher-ii-thumb-photo';
  if(isCatcherBack())return 'catcher-'+catcherBackPhoto+'-back';
  if(isCatcher3300Palm())return 'catcher-3300-palm';
  return (model==='peof535'?model+'-'+projects[model].web:model)+'-'+side;
}
function traceHref(mount){
  const sharedPanel=model==='catcher'&&Object.hasOwn(catcherPanels,part);
  const sharedPalm=model==='catcher'&&side==='palm'&&part==='body';
  const sharedBinding=model==='catcher'&&part==='binding';
  const firstBasePanel=model==='first-base'&&zproPanelFields.includes(part);
  const traceBody=sourceMode==='base'||(!sourceMode&&(sharedPanel||sharedPalm||sharedBinding||firstBasePanel));
  const tracePart=!sourceMode&&(isProductPhoto()||firstBasePanel||sharedBinding)?part:null;
  return 'tracer.html?view='+((traceBody?null:mount)||nativeView())+(tracePart?'&part='+tracePart:'');
}
function previews(){
  const snapshot=new URLSearchParams(location.search);
  const title=model==='catcher'?'Catcher 044 SBN':$('model').selectedOptions[0].textContent;
  const isAlternate=model!=='peof535'&&!isProductPhoto()&&models[model][0][0]!==projects[model].web;
  const viewLabel=title+' · '+sideNames[side];
  const reference=$('webReference');
  const referenceModel=model==='catcher'?'catcher':'first-base';
  reference.src=isFirstBaseProductPhoto()?'assets/'+firstBaseProductView()+'.webp':model==='first-base'&&!isAlternate?'assets/zpro-cross-reference.webp':'assets/'+referenceModel+'-'+(projects[model].web==='fit'?'standard':projects[model].web)+'-reference.webp';
  reference.alt=isFirstBaseProductPhoto()?firstBaseProductName():$('web').selectedOptions[0].textContent;
  const webLabel=$('web').selectedOptions[0].textContent;
  $('summary').textContent=isFirstBaseProductPhoto()?firstBaseProductName()+
    (sourceMode==='base'?localText(' · originele rugfoto',' · original back photo'):
      localText(' · inkleurbare rugfoto',' · recolourable back photo')):
    isCatcherBack()?'SE-CM-'+catcherBackPhoto+
    (sourceMode==='base'?localText(' · originele rugfoto',' · original back photo'):
      localText(' · inkleurbare rug met het afgebeelde web',' · recolourable back with pictured web')):
    isCatcher3300Palm()?'SE-CM-3300'+
    (sourceMode==='base'?localText(' · originele palmfoto',' · original palm photo'):
      localText(' · inkleurbare palm met het afgebeelde web',' · recolourable palm with pictured web')):
    isThumbPhoto()?'PEKMY044 · '+webLabel+
    (sourceMode==='base'?localText(' · originele productfoto',' · original product photo'):
      localText(' · inkleurbare duimzijde',' · recolourable thumb angle')):
    previewMode?viewLabel+' · '+webLabel+
    (model==='catcher'&&isAlternate&&side!=='pinky'?localText(' · fotomontage',' · photo composite'):''):
    sourceMode==='web'?
    (model==='catcher'?'Catcher Mitt Web II · PEKMY044 · '+(side==='palm'?'originele palmfoto':'originele schuine productfoto van het web'):'First Mitt Web · PEOF535 · productfoto · '+sideNames[side]):
    sourceMode?viewLabel+(model==='catcher'?' · productfoto met basisweb':
      model==='first-base'&&isAlternate?' · productfoto met ZPro-kruisweb':' · originele productfoto'):
    model==='peof535'?viewLabel+' · '+webLabel+' · rechtshandige werper':
    isAlternate && side==='pinky'?viewLabel+' · '+webLabel+' ligt achter de handschoen':
    viewLabel+' · '+webLabel+(isAlternate?' · fotomontage':'');
  const sharedLaces=model==='catcher'&&isAlternate&&side!=='pinky'&&part==='laces'&&!sourceMode&&!isThumbPhoto();
  $('palmTrace').hidden=!(sharedLaces||(model==='catcher'&&side==='palm'&&isAlternate&&part==='stitching'&&!sourceMode));
  $('palmTrace').href='tracer.html?view='+nativeView();
  $('palmTrace').textContent=sharedLaces?'Veters van de mitt bewerken ↗':'Palmnaden bewerken ↗';
  $('trace').textContent=sharedLaces?'Webveters bewerken ↗':'Open tracer ↗';
  const requested=mountedWeb();
  const displayed=renderedMount?.requested===requested?renderedMount.actual:requested;
  $('trace').href=traceHref(displayed);
  $('webSource').hidden=!isAlternate;
  $('webSource').href=isThumbPhoto()?catcherThumbPhotoURL:model==='catcher'?
    'https://item.rakuten.co.jp/bbtown/pekmy044-9047-l/':'https://www.fujispo.com/view/item/000000026125';
  snapshot.set('model',model);snapshot.set('view',side);snapshot.set('web',projects[model].web);
  if(model==='catcher')snapshot.set('back-photo',catcherBackPhoto);else snapshot.delete('back-photo');
  if(model==='first-base')snapshot.set('first-base-back',firstBaseBackPhoto);
  else snapshot.delete('first-base-back');
  if(thumbPhotoSelected)snapshot.set('thumb-photo','1');else snapshot.delete('thumb-photo');
  history.replaceState(null,'','?'+snapshot.toString());
  canvas.setAttribute('aria-label',$('summary').textContent);
}

async function decode(url){
  const image=new Image();
  image.src=url;
  await image.decode();
  return image;
}
function view(id,legacyCords=false){
  const key=legacyCords?id+"-legacy":id;
  if(viewCache.has(key))return viewCache.get(key);
  const nativeCatcher=/^catcher-(back|palm|thumb|pinky)$/.test(id);
  const laceFields=nativeCatcher?decode('assets/'+id+'-lace-fields.png'):null;
  const laceSeat=nativeCatcher?decode('assets/'+id+'-lace-seat.png'):null;
  const panels=nativeCatcher?decode('assets/'+id+'-catalogue-id.png'):null;
  const fitted=/^first-base-fit-(back|palm|thumb)$/.test(id);
  const firstBaseProduct=isFirstBasePhotoView(id);
  const refitPalm=id==='catcher-3300-palm';
  const refitBack=id==='catcher-3300-back';
  const refitStitches=refitPalm||refitBack;
  const thread=refitStitches?decode('assets/'+id+'-stitch-refit-thread.png'):
    (firstBaseProduct||registeredCatcherCords(id)||fitted||/^peof535-standard-(back|palm|thumb)$/.test(id)||/^peof535-cross-(back|palm|thumb)$/.test(id))?decode('assets/'+id+'-thread.png'):null;
  const registeredCord=fitted?decode('assets/'+id+'-cord.webp'):null;
  const laceJoins=/^catcher-ii-(back|thumb)$/.test(id)?decode('assets/'+id+'-lace-joins.webp'):null;
  const cordShadow=fitted&&!id.endsWith('-palm')?decode('assets/'+id+'-cord-shadow.webp'):null;
  const stitchPieces=refitStitches?decode('assets/'+id+'-stitch-refit-pieces.png'):/^peof535-cross-(back|thumb)$/.test(id)?decode('assets/'+id+'-stitch-pieces.png'):null;
  const zproPinky=id==='first-base-pinky'&&!legacyCords;
  const photographedCords=registeredCatcherCords(id);
  const layeredLaces=/^peof535-(standard|cross)-pinky$/.test(id)||zproPinky||photographedCords;
  const ribbonFormat=zproPinky?'.webp':'.png';
  const fCrossWeb=/^peof535-cross-(back|palm|thumb)$/.test(id);
  const paleWeb=fCrossWeb?decode('assets/'+id+'-pale-web-light.webp'):null;
  const webJoins=fCrossWeb?decode('assets/'+id+'-web-joins.webp'):null;
  const fCrossPalm=id==='peof535-cross-palm';
  const pocketSeat=fCrossPalm?decode('assets/'+id+'-pocket-seat.webp'):null;
  const pocketRim=fCrossPalm?Promise.all(['pocket-rim','pocket-rim-light','pale-light','crown-laces'].map(part=>
    decode('assets/'+id+'-'+part+'.webp'))):null;
  const pinkyMaps=zproPinky?Promise.all(['cord-fields','cord-seat-light','cord-deep','cord-shadow'].map(name=>
    decode('assets/'+id+'-'+name+'.webp'))):null;
  const ribbonEdge=firstBaseProduct?decode('assets/'+id+'-lace-edge.png'):
    layeredLaces?decode('assets/'+id+'-ribbon-edge'+ribbonFormat):null;
  const cordSeatLight=firstBaseProduct?decode('assets/'+id+'-seat-light.webp'):
    photographedCords?decode('assets/'+id+'-lace-seat-light.webp'):null;
  const backing=refitBack?decode('assets/'+id+'-stitch-refit-seat.png'):
    firstBaseProduct?decode('assets/'+id+'-lace-seat.png'):
    layeredLaces||id==='peof535-standard-thumb'
    ?decode('assets/'+id+(photographedCords?'-lace-seat':'-lace-base')+ribbonFormat):null;
  const stack=backing||(nativeCatcher&&id!=='catcher-palm')?decode('assets/'+id+'-lace-stack'+ribbonFormat):null;
  const seams=id==='catcher-palm'?decode('assets/catcher-palm-seams.png'):null;
  const zpro=zproCrossView(id);
  const firstBasePanels=/^first-base-(back|thumb|pinky)$/.test(id)?decode('assets/'+id+'-parts.png'):null;
  const uncoveredLeather=nativeCatcher?decode('assets/'+id+'-uncovered-light.webp'):null;
  const hasLeather=firstBaseProduct||fitted||nativeCatcher||catcherProductAsset(id)||id==='catcher-ii-thumb-photo'||/^catcher-ii-(back|palm|thumb)$/.test(id)||
    /^(first-base|peof535-(standard|cross))-(back|palm|thumb|pinky)$/.test(id);
  const leather=hasLeather?decode('assets/'+id+(refitPalm?'-stitch-refit-light.webp':'-leather-light.webp')):null;
  const cross=zpro?decode('assets/'+id+'-cross-fields.png'):null;
  const crossBacking=zpro?decode('assets/'+id+'-cross-backing.png'):null;
  const railBacking=zpro?decode('assets/'+id+'-rail-backing.png'):null;
  const crossLaces=zpro?Promise.all(['edge.png','seat.png','stack.png','seat-light.webp'].map(file=>
    decode('assets/'+id+'-cross-lace-'+file))):null;
  const pending=Promise.all([decode('assets/'+id+(zproPinky?'-trace-photo.webp':'.webp')),decode('assets/'+id+(refitStitches?'-stitch-refit-id.png':'-id.png')),panels,thread,backing,stack,seams,cross,crossBacking,railBacking,laceFields,laceSeat,ribbonEdge,stitchPieces,leather,pinkyMaps,pocketSeat,uncoveredLeather,registeredCord,cordShadow,pocketRim,paleWeb,webJoins,laceJoins,firstBasePanels,cordSeatLight,crossLaces]).then(([source,map,extra,threadImage,laceBase,laceStack,seamImage,crossImage,crossBackingImage,railBackingImage,laceFieldImage,laceSeatImage,ribbonEdgeImage,stitchPieceImage,leatherImage,zproMaps,pocketImage,uncoveredImage,registeredCordImage,cordShadowImage,pocketRimImages,paleWebImage,webJoinImage,laceJoinImage,firstBaseImage,cordSeatLightImage,crossLaceImages])=>{
    const temp=document.createElement('canvas');
    temp.width=source.width;temp.height=source.height;
    const ctx=temp.getContext('2d',{willReadFrequently:true});
    ctx.drawImage(source,0,0);
    const pixels=ctx.getImageData(0,0,temp.width,temp.height);
    if(!map)return {pixels,mapping:null};
    ctx.clearRect(0,0,temp.width,temp.height);ctx.drawImage(map,0,0);
    const mapping=ctx.getImageData(0,0,temp.width,temp.height);
    function readLayer(image){
      if(!image)return null;
      ctx.drawImage(image,0,0);
      return ctx.getImageData(0,0,temp.width,temp.height).data;
    }
    const zproCords=zproMaps&&{fields:readLayer(zproMaps[0]),seatLight:readLayer(zproMaps[1]),deep:readLayer(zproMaps[2]),shadow:readLayer(zproMaps[3])};
    const crossCords=crossLaceImages&&{edge:readLayer(crossLaceImages[0]),seat:readLayer(crossLaceImages[1]),stack:readLayer(crossLaceImages[2]),light:readLayer(crossLaceImages[3])};
    return {pixels,mapping,registeredCord:readLayer(registeredCordImage),cordShadow:readLayer(cordShadowImage),zproCords,crossCords,pocketSeat:readLayer(pocketImage),pocketRim:pocketRimImages?.map(readLayer),paleWeb:readLayer(paleWebImage),webJoins:readLayer(webJoinImage),laceJoins:readLayer(laceJoinImage),leatherLight:readLayer(leatherImage),uncoveredLeather:readLayer(uncoveredImage),catalogue:readLayer(extra),threads:readLayer(threadImage),stitchPieces:readLayer(stitchPieceImage),backing:readLayer(laceBase),stack:readLayer(laceStack),palmSeams:readLayer(seamImage),cross:readLayer(crossImage),crossBacking:readLayer(crossBackingImage),railBacking:readLayer(railBackingImage),laceFields:readLayer(laceFieldImage),laceSeat:readLayer(laceSeatImage),ribbonEdge:readLayer(ribbonEdgeImage),firstBasePanels:readLayer(firstBaseImage),cordSeatLight:readLayer(cordSeatLightImage)};
  }).catch(error=>{viewCache.delete(key);throw error});
  viewCache.set(key,pending);
  return pending;
}
const defaultTrace=fetch('traces.json').then(response=>response.json());

function tracePaths(shapes,w,h,margin=0){
  const mask=document.createElement('canvas');mask.width=w;mask.height=h;
  const g=mask.getContext('2d',{willReadFrequently:true});
  for(const shape of shapes){
    if(!Array.isArray(shape.pts)||shape.pts.length<3)continue;
    g.beginPath();shape.pts.forEach(([x,y],i)=>i?g.lineTo(x,y):g.moveTo(x,y));g.closePath();g.fill();
    if(margin){g.lineJoin='round';g.lineWidth=margin*2;g.stroke();}
  }
  return g.getImageData(0,0,w,h).data;
}

// Source order is heel ties, rear loop (130), front loop (129).
const ribbonDepth=piece=>piece>128?260-piece:piece||0;

function stationaryPieces(original,current,w,h){
  const paths=new Set(current.filter(s=>s.piece).map(s=>JSON.stringify(s.pts)));
  const byPiece=new Map();
  for(const shape of original.filter(s=>s.piece)){
    if(!byPiece.has(shape.piece))byPiece.set(shape.piece,[]);
    byPiece.get(shape.piece).push(shape);
  }
  const retained=new Map();
  for(const [piece,rows] of byPiece){
    const same=rows.filter(s=>paths.has(JSON.stringify(s.pts)));
    if(same.length)retained.set(piece,same.length===rows.length?true:tracePaths(same,w,h,1));
  }
  return (piece,i)=>{
    const part=retained.get(piece);
    return part===true||Boolean(part&&part[i+3]);
  };
}

function movedLaceTones(before,added,w,h,paint,softEdge,depth,sampleTone){
  const tone=new Uint8Array(w*h);
  const bounds=pts=>pts.reduce(([l,t,r,b],[x,y])=>[Math.min(l,x),Math.min(t,y),Math.max(r,x),Math.max(b,y)],
    [Infinity,Infinity,-Infinity,-Infinity]);
  const layers=depth?[...added].sort((a,b)=>ribbonDepth(a.piece)-ribbonDepth(b.piece)):added;
  for(const shape of layers){
    const original=before.find(old=>old.name===shape.name&&(!shape.piece||shape.piece===old.piece))
      ??(shape.piece?before.find(old=>old.piece===shape.piece):null);
    const path=added.length===1?paint:tracePaths([shape],w,h);
    const [left,top,right,bottom]=bounds(shape.pts);
    const [sx,sy,ex,ey]=original?bounds(original.pts):[0,0,0,0];
    const scaleX=(ex-sx)/Math.max(1,right-left),scaleY=(ey-sy)/Math.max(1,bottom-top);
    for(let y=Math.max(0,Math.floor(top));y<=Math.min(h-1,Math.ceil(bottom));y++){
      for(let x=Math.max(0,Math.floor(left));x<=Math.min(w-1,Math.ceil(right));x++){
        const j=y*w+x;
        if(path[4*j+3]<(softEdge?1:128))continue;
        if(depth)depth[j]=ribbonDepth(shape.piece??original?.piece);
        tone[j]=128;
        if(!original)continue;
        const u=Math.round(sx+(x-left)*scaleX),v=Math.round(sy+(y-top)*scaleY);
        if(u<0||u>=w||v<0||v>=h)continue;
        const k=4*(u+v*w);
        tone[j]=sampleTone(k,original)||128;
      }
    }
  }
  return tone;
}

function applyTrace(id,defaults,edited,map,w,h,{
  legacy=map,threads,backing,stack,crossLayers,replaceNativeWeb,laceFinish,
  stitchPieces,deep,pocketSeat,mountCord,sidePanelBase,sidePanels
}={}){
  if(!Array.isArray(edited))return null;
  const original=defaults.shapes.filter(shape=>shape.view===id);
  const current=edited.filter(shape=>shape.view===id);
  const group=(shapes,cat)=>shapes.filter(shape=>shape.cat===cat);
  const equals=(a,b)=>a.length===b.length&&a.every((shape,i)=>JSON.stringify(shape.pts)===JSON.stringify(b[i].pts));
  const owner=Uint8Array.from({length:w*h},(_,i)=>map?.[i*4]??1);
  const layeredLaces=Boolean(backing)&&(/^peof535-(cross|standard)-pinky$/.test(id)||
    id==='first-base-pinky'||isFirstBasePhotoView(id)||registeredCatcherCords(id)||zproCrossView(id));
  const loopRole=layeredLaces?materialIds.pinky_loop:materialIds.thumb_loop;
  const removedPieces=new Set();
  let isStationary=null;
  let cut=null, revealed=null, erasedThread=null, placedStitches=null;
  let uncovered=null, addedLace=null, ribbonPaint=null, mountedPaint=null;
  let pinkyBacking=null;
  const photographedDetails=catcherBackCords(id)?['web_recess']:[];
  for(const cat of [...photographedDetails,...modelRoles(model),...(laceFinish?['cut_edge']:[]),'opening','remove','outline']){
    if((replaceNativeWeb||crossLayers)&&(cat==='web'||cat==='cross_post'))continue;
    const after=group(current,cat);
    const bindingBaseline=cat==='binding'&&after.find(shape=>shape.legacyCatcherBinding)?.legacyCatcherBinding;
    const bindingHistory=bindingBaseline?catcherBindingHistory(id,bindingBaseline):null;
    const defaultsInView=group(original,cat);
    const old3350=id==='catcher-3350-back'&&after.find(shape=>shape.legacyCatcher3350)?.legacyCatcher3350;
    const catcher3350History=old3350?catcher3350TraceHistory(cat,old3350):null;
    const old3300=id==='catcher-3300-back'&&after.find(shape=>shape.legacyCatcher3300)?.legacyCatcher3300;
    const catcher3300History=old3300?catcher3300TraceHistory(cat,old3300):null;
    const oldPalm=id==='catcher-3300-palm'&&after.find(shape=>shape.legacyCatcherPalm)?.legacyCatcherPalm;
    const catcherPalmHistory=oldPalm?catcherPalmTraceHistory(cat,oldPalm):null;
    const oldZpro=after.find(shape=>shape.legacyZproBeltPanel)?.legacyZproBeltPanel;
    const zproBeltHistory=oldZpro?zproBeltPanelHistory(id,cat,oldZpro):null;
    const oldCross=cat==='laces'&&current.find(shape=>shape.legacyZproCrossCords)?.legacyZproCrossCords;
    const zproCrossHistory=oldCross?zproCrossLaceHistory(id,oldCross):null;
    const firstMittHistory=after.some(shape=>shape.legacyFirstMittMount===cat)?firstMittMountHistory(id,cat):null;
    const history=zproBeltHistory||catcher3300History||catcher3350History||catcherPalmHistory||firstMittHistory;
    let before=zproCrossHistory??(history?originalContours(history):defaultsInView);
    if(id==='catcher-3300-palm'&&cat==='stitching'&&!history&&
       after.some(shape=>retired3300PalmThread.some(row=>row.name===shape.name))){
      before=[...before,...retired3300PalmThread];
    }
    if(bindingHistory){
      before=originalContours(bindingHistory);
      if(bindingBaseline===23)before=before.concat(defaultsInView);
    }
    if(equals(before,after)||cat==='cross_post')continue;
    let mask=tracePaths(after,w,h);
    if(cat==='opening'||cat==='remove'||cat==='outline'){
      cut??=new Uint8Array(w*h);
      const oldOpening=cat==='opening'&&original.length?tracePaths(before,w,h):null;
      if(oldOpening)revealed??=new Uint8Array(w*h);
      for(let j=0;j<cut.length;j++){
        if(oldOpening&&oldOpening[j*4+3]>=128&&mask[j*4+3]<128&&map[j*4+2]>=128&&!map[j*4]){
          revealed[j]=1;owner[j]=materialIds.web;
        }
        if(cat==='outline'?after.length&&mask[j*4+3]<128:mask[j*4+3]>=128)cut[j]=1;
      }
    }else{
      if(mountCord&&cat==='laces'){
        // Remove the complete photographed edge of a lifted cord. Adjacent
        // subpixel fibres reveal the same panel as the centre of that cord.
        const keys=new Set(after.map(s=>JSON.stringify(s.pts)));
        const oldKeys=new Set(before.map(s=>JSON.stringify(s.pts)));
        const removed=before.filter(s=>!keys.has(JSON.stringify(s.pts)));
        const retained=before.filter(s=>keys.has(JSON.stringify(s.pts)));
        const moved=after.filter(s=>!oldKeys.has(JSON.stringify(s.pts)));
        const erased=removed.length?tracePaths(removed,w,h,3):null;
        const kept=retained.length?tracePaths(retained,w,h,2):null;
        mountedPaint=moved.length?tracePaths(moved,w,h):null;
        if(mountedPaint)addedLace=movedLaceTones(before,moved,w,h,mountedPaint,true,null,
          offset=>mountCord[offset+1]?mountCord[offset+2]:0);
        uncovered??=new Uint8Array(w*h);
        for(let j=0;j<w*h;j++){
          const i=j*4;
          if(mountCord[i]&&erased?.[i+3]&&!kept?.[i+3]){
            owner[j]=mountCord[i];uncovered[j]=1;
          }
        }
        continue;
      }
      const previous=tracePaths(before,w,h), role=materialIds[cat];
      const sidePanel=sidePanelBase&&before.length&&zproPanelFields.includes(cat);
      // The photo map includes edge pixels outside the simplified outline.
      const currentPanelPaths=sidePanel&&after.length?new Set(after.map(s=>JSON.stringify(s.pts))):null;
      const panelEdge=currentPanelPaths?tracePaths(before.filter(s=>!currentPanelPaths.has(JSON.stringify(s.pts))),w,h,2):null;
      if(sidePanel&&cat==='back3'&&id==='first-base-pinky'){
        pinkyBacking={
          before:after.length?tracePaths(before,w,h,3):null,
          after:after.length?tracePaths(after,w,h,3):null
        };
      }
      if(backing&&!catcher3350History&&!catcher3300History&&!catcherPalmHistory&&!zproCrossHistory&&
        (cat==='laces'||(laceFinish&&cat==='cut_edge')||(!laceFinish&&role===loopRole))){
        const key=shape=>JSON.stringify(shape.pts);
        const saved=new Set(after.map(key)),old=new Set(before.map(key));
        const retainedIds=new Set(before.filter(shape=>saved.has(key(shape))).map(shape=>shape.piece));
        const removed=before.filter(shape=>!saved.has(key(shape)));
        const whole=new Set(removed.filter(shape=>shape.piece&&!retainedIds.has(shape.piece)).map(shape=>shape.piece));
        for(const piece of whole)removedPieces.add(piece);
        const partial=removed.filter(shape=>!whole.has(shape.piece));
        const partialIds=new Set(partial.map(shape=>shape.piece||0));
        const eraser=partial.length?tracePaths(partial,w,h,layeredLaces?3:1):null;
        const added=after.filter(shape=>!old.has(key(shape)));
        const paint=added.length?tracePaths(added,w,h):null;
        uncovered??=new Uint8Array(w*h);
        const depth=layeredLaces&&added.length?new Uint8Array(w*h):null;
        if(depth)isStationary??=stationaryPieces(original,current,w,h);
        const moved=(layeredLaces||laceFinish&&cat==='laces')&&added.length?
          movedLaceTones(before,added,w,h,paint,layeredLaces,depth,(k,original)=>
            backing[k]===original.piece&&(map[k+2]||layeredLaces&&
              (map[k]===materialIds.laces||map[k]===materialIds.pinky_loop))?map[k+1]:0):null;
        if(moved)addedLace??=new Uint8Array(w*h);
        if(moved&&layeredLaces)ribbonPaint??=new Uint8Array(w*h*4);
        for(let j=0;j<owner.length;j++){
          const i=j*4;
          if((owner[j]===role||((laceFinish||layeredLaces)&&backing[i]&&owner[j]===map[i]))&&(whole.has(backing[i])||(eraser&&eraser[i+3]>=128&&mask[i+3]<128&&(!layeredLaces||partialIds.has(backing[i]))))){
            uncovered[j]=backing[i]?1:0;
            owner[j]=backing[i]?backing[i+1]:materialIds.body;
          }
          if(paint&&paint[i+3]>=(layeredLaces?1:128)&&(laceFinish||map[i]!==7)&&(cat==='laces'||layeredLaces||owner[j]!==materialIds.laces)){
            if(ribbonPaint){
              // The destination may be only partly opaque at the glove edge.
              // Record its original substrate before laying down the moved trace.
              const k=4*j,lower=uncovered[j]&&stack[i];
              const showLower=lower&&!removedPieces.has(lower);
              ribbonPaint[k]=paint[i+3];
              ribbonPaint[k+3]=ribbonDepth(backing[i])>depth[j]&&isStationary(backing[i],i)?1:0;
              ribbonPaint[k+1]=showLower?(lower>128?loopRole:materialIds.laces):owner[j];
              ribbonPaint[k+2]=showLower?stack[i+1]:uncovered[j]?backing[i+2]:(addedLace[j]||map[i+1]);
            }
            uncovered[j]=0;owner[j]=role;
            if(moved)addedLace[j]=moved[j]||128;
          }
        }
        continue;
      }
      let newThreadFace=null;
      if(threads&&cat==='stitching'){
        // Remove the soft edge as well as the centre of a moved or deleted stitch.
        const retained=new Set(after.map(shape=>JSON.stringify(shape.pts)));
        const removed=before.filter(shape=>!retained.has(JSON.stringify(shape.pts)));
        const edge=after.length?tracePaths(removed,w,h,2):null;
        const removedDashes=new Set(defaultsInView.filter(shape=>shape.dash&&!retained.has(JSON.stringify(shape.pts)))
          .map(shape=>shape.dash));
        if(stitchPieces){
          const originalPaths=new Set(before.map(shape=>JSON.stringify(shape.pts)));
          const added=after.filter(shape=>!originalPaths.has(JSON.stringify(shape.pts)));
          const moved=new Set(added.filter(shape=>shape.dash));
          if(moved.size){
            // A tiny translated dash can land across several pixels without
            // covering half of any one. Keep the rasterized fibre coverage.
            placedStitches=tracePaths([...moved],w,h);
            mask=tracePaths(after.filter(shape=>!moved.has(shape)),w,h);
          }
          const other=added.filter(shape=>!moved.has(shape));
          if(other.length)newThreadFace=tracePaths(other,w,h);
        }
        erasedThread=new Uint8Array(w*h);
        for(let j=0;j<owner.length;j++){
          const i=j*4;
          if(!threads[i+2])continue;
          const dash=stitchPieces&&(stitchPieces[i]+256*stitchPieces[i+1]);
          if(dash?after.length&&!removedDashes.has(dash):edge&&(edge[i+3]<32||mask[i+3]>=128))continue;
          erasedThread[j]=1;
          if(owner[j]===role)owner[j]=threads[i];
        }
      }
      for(let j=0;j<owner.length;j++){
        const mapped=map?.[j*4];
        if(mapped===7 || (owner[j]===materialIds.web_recess&&cat!=='web_recess') || (mapped===3 && cat!=='laces'))continue;
        if(stitchPieces&&cat==='stitching'&&threads[j*4+2]){
          // Only a new or moved face can paint over another photographed fibre.
          if(newThreadFace?.[j*4+3]>=128)owner[j]=role;
          continue;
        }
        const wasInside=previous[j*4+3]>=128, isInside=mask[j*4+3]>=128;
        if(sidePanel&&sidePanelBase[j*4]!==materialIds.body&&sidePanelBase[j*4]!==materialIds.side_panel)continue;
        if(sidePanel&&cat!=='belt'&&owner[j]===materialIds.belt)continue;
        if(sidePanel&&owner[j]===role&&!isInside&&(!after.length||panelEdge[j*4+3]>=128)){
          owner[j]=cat==='belt'&&sidePanels?.[j*4]===materialIds.belt?sidePanels[j*4+1]:sidePanelBase[j*4];
          continue;
        }
        if(wasInside===isInside)continue;
        if(isInside)owner[j]=role;
        else if(owner[j]===role)owner[j]=cat==='web_recess'?materialIds.web:
          catcherPanelId[role]&&legacy!==map?legacy[j*4]:1;
        else if(legacy!==map&&legacy[j*4]===role&&catcherPanelId[owner[j]])owner[j]=1;
      }
      if(pocketSeat&&cat==='laces'){
        const points=s=>JSON.stringify(s.pts);
        const currentPaths=new Set(after.map(points)),originalPaths=new Set(before.map(points));
        const removed=new Set(before.filter(s=>s.piece&&!currentPaths.has(points(s))).map(s=>s.piece));
        for(const piece of removed)removedPieces.add(piece);
        const added=after.filter(s=>!originalPaths.has(points(s)));
        // A trace can be fractionally inside the last pixel of a lace. Lift
        // the complete measured face, unless another edited shape covers it.
        const newMask=added.length?tracePaths(added,w,h):null;
        for(let j=0;j<w*h;j++){
          if(removed.has(pocketSeat[4*j])&&!(newMask?.[4*j+3]>=128))owner[j]=materialIds.body;
        }
        const moved=added.filter(s=>s.piece&&removed.has(s.piece));
        if(moved.length){
          const paint=tracePaths(moved,w,h);
          addedLace=movedLaceTones(before,moved,w,h,paint,true,null,(k,original)=>
            pocketSeat[k]===original.piece?map[k+1]:0);
        }
      }
    }
  }
  const crossEdit=crossLayers&&editCrossLayers(original,current,side,owner,map,
    crossLayers.crossBacking,crossLayers.railBacking,shapes=>tracePaths(shapes,w,h));
  if(uncovered&&stack){
    for(let j=0;j<owner.length;j++){
      if(!uncovered[j])continue;
      const i=j*4,lower=stack[i];
      if(owner[j]!==backing[i+1])continue;
      if(lower&&!removedPieces.has(lower)){
        owner[j]=lower>128?loopRole:materialIds.laces;
        uncovered[j]=2;
      }else if(deep?.[i]&&!removedPieces.has(deep[i])){
        owner[j]=materialIds.laces;
        uncovered[j]=3;
      }
    }
  }
  const stitches=current.filter(shape=>shape.cat==='stitch_path'&&Array.isArray(shape.pts)&&shape.pts.length>=2);
  return {owner,cut,revealed,erasedThread,placedStitches,uncovered,addedLace,ribbonPaint,mountedPaint,removedPieces,crossEdit,pinkyBacking,stitches,stitchChanged:!equals(group(original,'stitch_path'),stitches)};
}

function applyMountedCordFinish(output,w,h,footprint,shadow,edits,tones){
  const paint=edits?.mountedPaint;
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const j=y*w+x,i=4*j;
    if(!output[i+3]||(!shadow?.[i+2]&&!footprint?.[j]))continue;
    let weight=0;
    if(shadow?.[i+2]){
      const caster=j+shadow[i]-128+(shadow[i+1]-128)*w;
      if(!edits?.uncovered?.[caster]&&!edits?.cut?.[caster])weight=shadow[i+2]/255;
    }
    const alpha=footprint?.[j]?paint[i+3]/255:0;
    if(footprint?.[j]&&alpha<1&&x>=3&&y>=4){
      // A moved lace casts its own shadow at the new location. Its old
      // lighting disappears with the original trace.
      const near=j-2-3*w;
      const core=(dx,dy)=>{
        const offset=near+dx+dy*w;
        return footprint[offset]?paint[4*offset+3]:0;
      };
      const shade=(2*core(0,0)+core(-1,0)+core(1,0)+core(0,-1)+core(0,1))/6;
      weight=Math.max(weight,.36*shade/255*(1-alpha));
    }
    if(weight)for(let c=0;c<3;c++)output[i+c]*=1-weight;
    if(alpha){
      const cord=tones[edits.addedLace[j]||128];
      for(let c=0;c<3;c++)output[i+c]+=(cord[c]-output[i+c])*alpha;
    }
  }
}

function drawStitches(stitches,colour,layer=draw){
  layer.save();
  layer.globalCompositeOperation=layer===draw?'source-atop':'source-over';
  layer.lineCap='round';
  layer.lineJoin='round';
  layer.setLineDash([3.8,4.4]);
  for(const {pts} of stitches){
    const path=new Path2D();
    path.moveTo(...pts[0]);
    for(const point of pts.slice(1))path.lineTo(...point);
    layer.strokeStyle='#261d1790';
    layer.lineWidth=2.7;
    layer.stroke(path);
    layer.strokeStyle=colour;
    layer.lineWidth=1.6;
    layer.stroke(path);
  }
  layer.restore();
}

function drawClippedSeams(paths, colour, mask, w, h){
  if(!mask)return;
  const layer=document.createElement('canvas');
  layer.width=w;layer.height=h;
  const ctx=layer.getContext('2d');
  ctx.putImageData(mask,0,0);
  const thread=document.createElement('canvas');
  thread.width=w;thread.height=h;
  drawStitches(paths,colour,thread.getContext('2d'));
  ctx.globalCompositeOperation='source-in';ctx.drawImage(thread,0,0);
  draw.drawImage(layer,0,0);
}

// Pale palm leather needs room above its diffuse colour for photographed
// highlights. Match the shadow and highlight slopes at the exposure midpoint.
function paleLeatherTone(channel, light){
  const diffuse=channel*.91;
  if(light<=1)return diffuse*(.14+.86*Math.sqrt(light));
  const headroom=255-diffuse;
  return diffuse+headroom*(1-Math.exp(-.43*diffuse*(light-1)/headroom));
}

function paleDyeWeight([r,g,b]){
  const luma=.2126*r+.7152*g+.0722*b;
  return Math.max(0,Math.min(1,(luma-146)/91));
}

function shadePaleWeb(rgb,role,offset,map,mix,palettes){
  if(map?.[offset+2]!==role||!mix[role])return rgb;
  const finish=shadeLeatherLevels(palettes[role],map[offset],map[offset+1],88);
  return rgb.map((c,i)=>c+(finish[i]-c)*mix[role]);
}

function joinSample(pixel,offset,width){
  return pixel+(offset&15)-8+((offset>>4)-8)*width;
}

const productPhotos=new Map();
async function render(){
  const id=nativeView(), requestedMount=sourceMode?null:mountedWeb(), revision=++ticket;
  const project=projects[model];
  if(previewMode){
    pickLayer=null;
    canvas.classList.remove('can-pick');
  }
  const fields=modelRoles(model);
  const chosen=fields.map(key=>colours[project.colours[key]??(key==='cross_post'?project.colours.web:project.colours.body)][1]);
  $('loading').hidden=viewCache.has(requestedMount||id);
  try{
    let snapshot;
    try{snapshot=JSON.parse(localStorage.getItem(TRACE));}catch{}
    const [source,defaults]=await Promise.all([view(id),defaultTrace]);
    let saved;
    try{saved=mittShapesFromSave(snapshot,defaults.shapes);}catch{}
    const mounted=preferredFirstMittMount(requestedMount,saved,defaults.shapes);
    const fitted=Boolean(mounted?.startsWith('first-base-fit-'));
    const plate=mounted?await view(mounted):source;
    let {pixels,mapping}=plate;
    if(revision!==ticket)return;
    if(!sourceMode){
      renderedMount={requested:requestedMount,actual:mounted};
      $('trace').href=traceHref(mounted);
    }
    const w=pixels.width,h=pixels.height;
    canvas.width=w;canvas.height=h;
    if(sourceMode){
      const photoKey=sourceMode==='web'?webSourcePhoto():
        (!isProductPhoto()&&(model==='catcher'||model==='first-base')&&!sidePhoto(side)||id==='first-base-pinky')?id+'-product':null;
      if(photoKey){
        let photo=productPhotos.get(photoKey);
        if(!photo){photo=await decode('assets/'+photoKey+(photoKey.startsWith('peof535-')?'.webp':'.jpg'));productPhotos.set(photoKey,photo);}
        if(revision!==ticket)return;
        canvas.width=photo.naturalWidth;canvas.height=photo.naturalHeight;draw.drawImage(photo,0,0);
      }else draw.putImageData(pixels,0,0);
      $('loading').hidden=true;return;
    }
    // An individually modified old trace still uses its own original geometry
    // and material map. Untouched groups upgrade to the photographed pieces.
    const legacy=source.zproCords&&saved?.some(s=>s.view===id&&s.legacyZProCord);
    const native=legacy?await view(id,true):source;
    if(legacy){if(revision!==ticket)return;pixels=native.pixels;mapping=native.mapping;}
    const traceDefaults=legacy?{shapes:defaults.shapes.filter(s=>s.view!==id||s.cat!=='laces').concat(zproOriginalPinkyCords,zproOriginalPinkyOpenings)}:defaults;
    const baseMaterials=native.zproCords?.fields||native.laceFields||(!mounted&&native.cross)||native.catalogue||native.mapping.data;
    const oldCrossCords=saved?.some(shape=>shape.view===id&&shape.legacyZproCrossCords);
    const crossCords=mounted||oldCrossCords?null:native.crossCords;
    const ribbonEdge=crossCords?.edge??native.ribbonEdge;
    const cordBacking=crossCords?.seat??native.backing;
    const cordStack=crossCords?.stack??native.stack;
    const cordSeatLight=crossCords?.light??native.cordSeatLight;
    const nativeMaterials=native.firstBasePanels||crossCords?baseMaterials.slice():baseMaterials;
    if(native.firstBasePanels)for(let i=0;i<nativeMaterials.length;i+=4){
      const zone=native.firstBasePanels[i];
      if((zone===materialIds.belt||zone===7||zone>=materialIds.back1&&zone<=materialIds.back3)&&
        (baseMaterials[i]===materialIds.body||baseMaterials[i]===materialIds.side_panel))
        nativeMaterials[i]=zone;
    }
    if(crossCords)for(let i=0;i<nativeMaterials.length;i+=4){
      if(ribbonEdge[i]!==materialIds.laces||nativeMaterials[i]===7)continue;
      nativeMaterials[i]=materialIds.laces;
      nativeMaterials[i+1]=ribbonEdge[i+2];
    }
    const corrected=applyTrace(id,traceDefaults,saved,nativeMaterials,w,h,{
      legacy:native.mapping.data, threads:native.threads, backing:native.laceSeat??cordBacking,
      stack:cordStack, crossLayers:native.cross&&!mounted?native:null,
      replaceNativeWeb:Boolean(mounted&&native.cross), laceFinish:Boolean(native.laceSeat),
      stitchPieces:native.stitchPieces, deep:native.zproCords?.deep, pocketSeat:native.pocketSeat,
      sidePanelBase:native.firstBasePanels?baseMaterials:null,sidePanels:native.firstBasePanels
    });
    // The soft edge of a lace blends with the backing beneath it. Use the
    // edited footprint at changed contours and the photo map everywhere else.
    const pinkyBackDye=id==='first-base-pinky'&&project.colours.back3;
    const pinkyBacking=corrected?.pinkyBacking;
    const pinkySeatRole=(role,i)=>{
      if(!pinkyBackDye||role!==materialIds.body||baseMaterials[i]===7)return role;
      const photoPanel=native.firstBasePanels?.[i+1]===materialIds.back3;
      const hasBacking=pinkyBacking
        ?pinkyBacking.after&&(pinkyBacking.after[i+3]>=128||(photoPanel&&pinkyBacking.before[i+3]<128))
        :photoPanel;
      return hasBacking?materialIds.back3:role;
    };
    const webEdits=mounted?applyTrace(mounted,defaults,saved,mapping.data,w,h,{
      threads:plate.threads,mountCord:plate.registeredCord
    }):null;
    const output=draw.createImageData(w,h);
    const selectable=previewMode?new Uint8Array(w*h):null;
    const cordFootprint=webEdits?.mountedPaint?new Uint8Array(w*h):null;
    const targets=Object.fromEntries(fields.map((role,i)=>[materialIds[role],[1,3,5].map(k=>parseInt(chosen[i].slice(k,k+2),16))]));
    const mids=exposures[id];
    const leatherTones=native.leatherLight?Object.fromEntries((fitted||isFirstBaseProductPhoto()?[...leatherFields[model],'web','web2']:leatherFields[model]).map(key=>{
      const id=materialIds[key];
      const dye=targets[id].join(',');
      if(!leatherPaletteByDye.has(dye))leatherPaletteByDye.set(dye,leatherPalette(targets[id]));
      return [id,leatherPaletteByDye.get(dye)];
    })):null;
    const firstMittFinish=model==='peof535'&&project.web==='standard';
    const paleFinishRoles=model==='catcher'||firstMittFinish||isFirstBaseProductPhoto()?Object.keys(leatherTones??{}):
      native.webJoins?[materialIds.body,materialIds.back1,materialIds.back3]:
      model==='first-base'?[materialIds.belt]:[];
    const leatherMatte=Object.fromEntries(paleFinishRoles.map(role=>[role,paleDyeWeight(targets[role])]));
    // The pinky camera sees the strongest reflected light along the backs
    // of the fingers. Keep the ridge, but compress its dark-to-light jump.
    // The white/pink stock plate of the First Mitt Web has a concentrated
    // flash reflection on the side panels. Retain the rounded folds and
    // compressed contact shadows when those panels are recoloured.
    const matteStrength=firstMittFinish
      ?{shadow:side==='palm'?.26:.39,highlight:.68,crease:.38,grain:.72}
      :native.webJoins
      ?{shadow:.35,highlight:.65,crease:.30,grain:.72}
      :side==='pinky'
      ?{shadow:.49,highlight:.66,crease:.38,grain:.71}
      :{shadow:.29,highlight:.56,crease:.27,grain:.62};
    function shadeConfiguredLeather(role, light, offset){
      const palette=leatherTones[role];
      // The ZPro strap photo has a strong highlight even in dark leather.
      // A portion of that reflection persists independently of the dye.
      const zproBelt=model==='first-base'&&role===materialIds.belt;
      const matte=zproBelt?Math.max(.38,leatherMatte[role]||0):leatherMatte[role];
      if(!matte)return shadeLeather(palette,light,offset);
      // The reference is dark hide. Its bright reflected edges turn metallic
      // when carried at full strength onto pale dye. Keep the broad pocket
      // shadows and recessed grain stronger than the reflected highlights.
      const diffuse=light[offset]-160,detail=light[offset+1]-128;
      const diffuseGain=1-matte*(diffuse<0?matteStrength.shadow:matteStrength.highlight);
      const detailGain=1-matte*(detail<0?matteStrength.crease:matteStrength.grain);
      return shadeLeatherLevels(palette,Math.round(160+diffuse*diffuseGain),
        128+detail*detailGain,light[offset+2]);
    }
    const tones=Object.fromEntries(Object.entries(targets).map(([role,base])=>[role,
      Array.from({length:256},(_,tone)=>{
        const light=tone/128;
        const peak=(.3+.58*Math.max(...base)/255);
        const highlight=model==='peof535'?Math.min(.92,Math.max(0,light-1)*peak):1-Math.exp(-.4*Math.max(0,light-1));
        if(model==='catcher'&&+role===materialIds.laces){
          // A rounded leather lace has a narrow reflected highlight. Keep white
          // below clipping and preserve the photographed light on dark cord.
          const shine=1-Math.exp(-.60*Math.max(0,light-1));
          return base.map(channel=>light<1?channel*.96*(.08+.92*light):
            channel*.96+(255-channel*.96)*shine);
        }
        if(native.ribbonEdge&&project.web==='cross'&&+role===materialIds.pinky_loop&&light>1){
          // The pale cut edge of the black F-Cross strap reflects even on dark dye.
          const fibre=Math.min(.94,(tone-128)/128);
          return base.map(channel=>channel+(248-channel)*fibre);
        }
        const palmLeather=model==='catcher'&&side==='palm'&&
          (+role===materialIds.body||+role===materialIds.web);
        const pale=palmLeather?Math.max(0,Math.min(1,(Math.min(...base)-140)/75)):0;
        return base.map(channel=>{
          const dye=light<1?channel*(.08+.92*light):channel+(255-channel)*highlight;
          return pale?dye+(paleLeatherTone(channel,light)-dye)*pale:dye;
        });
      })
    ]));
    const photographedWebII=model==='catcher'&&Boolean(mounted);
    const seamPaths=photographedWebII
      ? webEdits?.stitches??defaults.shapes.filter(shape=>shape.view===mounted&&shape.cat==='stitch_path')
      : webEdits?.stitchChanged?webEdits.stitches:[];
    const [rim,rimLight,paleField,crownLaces]=native.pocketRim??[];
    const pocketDye=leatherTones?.[materialIds.body];
    const paleMix=paleField?paleDyeWeight(targets[materialIds.body]):0;
    const {paleWeb,webJoins}=native;
    const webMix=paleWeb?{
      [materialIds.web]:paleDyeWeight(targets[materialIds.web]),
      [materialIds.web2]:paleDyeWeight(targets[materialIds.web2])
    }:null;
    function shadeWebJoin(sample){
      const offset=4*sample,role=nativeMaterials[offset];
      const light=shadeConfiguredLeather(role,native.leatherLight,offset);
      return shadePaleWeb(light,role,offset,paleWeb,webMix,leatherTones);
    }
    function paintPhotoJoin(join,edit,pixel,label,alpha,wrap=false,insert=false){
      const offset=4*pixel;
      const fields=insert?mapping.data:nativeMaterials;
      if(!join?.[offset+1]||label!==fields[offset])return false;
      const exposedCap=wrap&&!insert&&join[offset+1]===255;
      const face=exposedCap?pixel:joinSample(pixel,join[offset+1],w);
      const ground=joinSample(pixel,join[offset+2],w);
      if(edit&&[face,ground].some(sample=>
        edit.owner[sample]!==fields[4*sample]||edit.cut?.[sample]))return false;
      const opacity=join[offset]/255;
      let lower, upper;
      if(insert){
        const hideSample=label===materialIds.web?offset:4*ground;
        const cordSample=label===materialIds.laces?offset:4*face;
        lower=shadeConfiguredLeather(materialIds.web,plate.leatherLight,hideSample);
        upper=tones[materialIds.laces][fields[cordSample+1]];
      }else{
        lower=exposedCap?shadeLeatherLevels(leatherTones[materialIds.web],join[offset],128,42):shadeWebJoin(ground);
        upper=exposedCap?lower:wrap?tones[materialIds.laces][fields[4*face+1]]:shadeWebJoin(face);
      }
      for(let c=0;c<3;c++)output.data[offset+c]=lower[c]+(upper[c]-lower[c])*opacity;
      output.data[offset+3]=alpha;
      return true;
    }
    const seamMask=seamPaths.length?draw.createImageData(w,h):null;
    const palm=native.palmSeams?palmPaths(defaults.shapes,corrected?.stitches,native.palmSeams,w,h):null;
    const palmMask=palm?.drawn.length?draw.createImageData(w,h):null;
    for(let i=0, j=0;i<output.data.length;i+=4,j++){
      const surface=mapping.data[i+2];
      // An old overlay included misclassified leather beyond the web (notably the wrist).
      const oldNative=native.mapping.data[i];
      const outsideWeb=mounted&&native.cross&&oldNative===materialIds.web&&
        (side==='back'||side==='palm')&&native.cross[i]!==oldNative&&
        native.cross[i]!==materialIds.cross_post&&!native.cross[i+1];
      const insert=mounted&&!outsideWeb&&surface>=128;
      const edits=insert?webEdits:corrected;
      let label=edits?.owner[j]??(insert?mapping.data[i]:nativeMaterials[i]);
      if(outsideWeb&&(!corrected||corrected.owner[j]===oldNative))label=native.cross[i];
      const shared=corrected?.owner[j];
      const nativeLaceEdit=native.laceSeat&&(corrected?.uncovered?.[j]||corrected?.addedLace?.[j]);
      if(insert && !native.cross && !nativeLaceEdit && shared && shared!==nativeMaterials[i] && shared!==materialIds.web)label=shared;
      if(insert && label===materialIds.stitching && webEdits?.stitchChanged && surface<255)label=surface-128;
      if(!label||edits?.cut?.[j]||(insert&&!native.cross&&corrected?.cut?.[j]))continue;
      const pickRole=label;
      if(native.firstBasePanels&&zproPanelFields.includes(materialFields[label])&&!project.colours[materialFields[label]]){
        const panel=native.firstBasePanels[i];
        const previous=panel===materialIds.belt?native.firstBasePanels[i+1]:panel;
        label=label===materialIds.belt&&zproBackFields.includes(materialFields[previous])&&project.colours[materialFields[previous]]
          ?previous:baseMaterials[i]||materialIds.body;
      }
      if(model==='catcher'&&catcherPanelId[label]&&!project.colours[catcherPanelId[label]]){
        let previous=native.mapping.data[i];
        if(native.laceFields&&native.catalogue[i]!==native.laceFields[i]&&(previous===3||previous===7))
          previous=label===materialIds.welting?materialIds.binding:materialIds.body;
        if(label===materialIds.thumb_loop||label===materialIds.pinky_loop||label===materialIds.adjuster||label===materialIds.uloop)label=materialIds.body;
        else if(label===materialIds.back2&&previous===materialIds.web)label=materialIds.side_panel;
        else label=previous&&tones[previous]?previous:materialIds.body;
      }
      const platePixels=outsideWeb?native.pixels.data:pixels.data;
      const r=platePixels[i],g=platePixels[i+1],b=platePixels[i+2];
      const crossEdit=edits?.crossEdit?.changed[j];
      const a=edits?.revealed?.[j]||((crossEdit||!insert&&edits?.addedLace?.[j])&&!platePixels[i+3])?255:platePixels[i+3];
      if(!a)continue;
      if(selectable&&a>=128)selectable[j]=pickRole;
      if(insert&&cordFootprint)cordFootprint[j]=1;
      if(insert&&plate.laceJoins?.[i+1]&&paintPhotoJoin(plate.laceJoins,edits,j,label,a,true,true)){
        if(seamMask&&label===materialIds.web)seamMask.data[i+3]=a;
        continue;
      }
      if(crownLaces?.[i+1]&&paintPhotoJoin(crownLaces,edits,j,label,a,true))continue;
      if(rim?.[i]&&(label===materialIds.body||label===materialIds.laces||label===materialIds.binding)&&
         label===nativeMaterials[i]&&!edits?.addedLace?.[j]){
        const piece=rim[i]>16?rim[i]-16:0;
        const trim=piece?materialIds.laces:rim[i];
        const from=rimLight[i+2];
        const sample=j+(from&15)-8+((from>>4)-8)*w;
        if(!edits?.removedPieces.has(piece)&&!edits?.cut?.[sample]&&
           (!edits||edits.owner[sample]===trim&&!edits.addedLace?.[sample])){
          const hide=shadeLeatherLevels(pocketDye,rimLight[i],rimLight[i+1],15);
          const pale=paleMix&&paleField[i]?shadeLeather(pocketDye,paleField,i):hide;
          const fibre=tones[trim][rim[i+2]];
          const alpha=rim[i+1]/255;
          for(let c=0;c<3;c++){
            const ground=hide[c]+(pale[c]-hide[c])*paleMix;
            output.data[i+c]=ground+(fibre[c]-ground)*alpha;
          }
          output.data[i+3]=a;
          continue;
        }
      }
      if(insert&&plate.registeredCord?.[i]){
        const face=plate.registeredCord,under=face[i],opacity=edits?.uncovered?.[j]?0:face[i+1]/255;
        if(label===under||label===materialIds.laces){
          const hide=shadeConfiguredLeather(under,plate.leatherLight,i);
          const cord=tones[materialIds.laces][face[i+2]];
          for(let c=0;c<3;c++)output.data[i+c]=hide[c]+(cord[c]-hide[c])*opacity;
          output.data[i+3]=a;
          continue;
        }
      }
      if(ribbonEdge){
        const paint=edits?.ribbonPaint,k=4*j;
        if(paint?.[k]&&edits.addedLace[j]&&!edits.uncovered[j]){
          const opacity=paint[k]/255;
          const under=pinkySeatRole(paint[k+1],i),baseAlpha=under?platePixels[i+3]/255:0;
          const total=opacity+(1-opacity)*baseAlpha;
          const face=tones[label][edits.addedLace[j]];
          const base=under===materialIds.web_recess?Array(3).fill(paint[k+2]):
            tones[under]?.[paint[k+2]]??platePixels.subarray(i,i+3);
          const weight=opacity/total;
          for(let c=0;c<3;c++)output.data[i+c]=face[c]*weight+base[c]*(1-weight);
          if(paint[k+3]){
            // Preserve a stationary foreground cord above a moved one.
            const edge=ribbonEdge,top=tones[edge[i]]?.[edge[i+2]];
            if(top){
              const cover=edge[i+1]/255*platePixels[i+3]/255;
              const combined=cover+(1-cover)*total;
              for(let c=0;c<3;c++)output.data[i+c]+=(top[c]-output.data[i+c])*cover/combined;
              output.data[i+3]=255*combined;
              continue;
            }
          }
          output.data[i+3]=255*total;
          continue;
        }
        const edge=ribbonEdge,seat=cordBacking,stack=cordStack;
        const lifted=edits?.uncovered?.[j];
        const sameSurface=(edits?.owner[j]??nativeMaterials[i])===nativeMaterials[i];
        const existingCrossLace=crossCords&&baseMaterials[i]===materialIds.laces;
        if(lifted||(edge[i+1]&&sameSurface&&!existingCrossLace)){
          const deep=native.zproCords?.deep;
          const underlying=(lifted===3||stack[i]&&edits?.removedPieces.has(stack[i]))?deep:stack;
          const lower=underlying?.[i]&&!edits?.removedPieces.has(underlying[i])?underlying[i]:0;
          const lowerRole=lower>128?materialIds.pinky_loop:materialIds.laces;
          const seatLight=native.zproCords?.seatLight;
          const seatRole=pinkySeatRole(seat[i+1],i);
          let substrate=tones[seatRole]?.[seat[i+2]];
          if(seatRole===materialIds.web_recess)substrate=Array(3).fill(seat[i+2]);
          else if(seatLight?.[i]&&leatherTones[seatRole])
            substrate=shadeLeather(leatherTones[seatRole],seatLight,i);
          else if(cordSeatLight?.[i]&&leatherTones[seatRole])
            substrate=shadeConfiguredLeather(seatRole,cordSeatLight,i);
          const base=lower&&!lifted?tones[lowerRole][underlying[i+1]]:substrate;
          let surface=null,coverage=0;
          if(lifted>=2){surface=tones[lowerRole][underlying[i+1]];coverage=1;}
          else if(!lifted){surface=tones[edge[i]][edge[i+2]];coverage=edge[i+1]/255;}
          if(surface||base){
            for(let c=0;c<3;c++)output.data[i+c]=surface&&base?
              base[c]+(surface[c]-base[c])*coverage:(surface||base)[c];
            output.data[i+3]=a;
          }
          continue;
        }
      }
      if(!insert&&native.laceFields){
        const layer=native.laceFields,seat=native.laceSeat;
        const lifted=edits?.uncovered?.[j],added=edits?.addedLace?.[j];
        const fibre=layer[i+2];
        if(lifted||added||fibre&&(edits?.owner[j]??layer[i])===layer[i]){
          const opacity=lifted===2?1:lifted?0:added?1:fibre/255;
          let under=seat[i+1];
          if(catcherPanelId[under]&&!project.colours[catcherPanelId[under]])
            under=under===materialIds.welting?materialIds.binding:materialIds.body;
          let base=under===7||under===21?Array(3).fill(seat[i+2]):tones[under]?.[seat[i+2]];
          const photo=lifted?native.uncoveredLeather:native.leatherLight;
          if(leatherTones[under]&&photo[i])base=shadeConfiguredLeather(under,photo,i);
          const restore=lifted===1&&native.stack?.[i+2];
          if(restore&&restore<255&&base){
            let face=native.catalogue[i];
            if(catcherPanelId[face]&&!project.colours[catcherPanelId[face]])face=native.mapping.data[i];
            const lum=.27*r+.55*g+.18*b;
            const sourceTone=mids?Math.round(128*lum/(mids[native.mapping.data[i]]||75)):native.mapping.data[i+1];
            const tone=Math.max(10,Math.min(255,sourceTone+native.catalogue[i+1]-128));
            const skin=leatherTones[face]&&native.leatherLight[i]?shadeConfiguredLeather(face,native.leatherLight,i):tones[face]?.[tone];
            if(skin)base=skin.map((v,k)=>v+(base[k]-v)*restore/255);
          }
          const cord=tones[materialIds.laces][lifted===2?native.stack[i+1]:added||layer[i+1]||128];
          if(opacity||base){
            for(let c=0;c<3;c++)output.data[i+c]=base?base[c]+(cord[c]-base[c])*opacity:cord[c];
            output.data[i+3]=a;
            if(palmMask&&!insert&&(under===materialIds.body||under===materialIds.web))palmMask.data[i+3]=a*(1-opacity);
          }
          continue;
        }
      }
      if(label===21){
        const grey=.27*r+.55*g+.18*b;
        output.data[i]=output.data[i+1]=output.data[i+2]=grey;output.data[i+3]=a;
        continue;
      }
      if(label===materialIds.web_recess){
        const luminance=.27*r+.55*g+.18*b;
        const depth=luminance>75?75+(luminance-75)*.26:luminance;
        output.data[i]=output.data[i+1]=output.data[i+2]=depth;
        output.data[i+3]=a;
        continue;
      }
      if(!mapping||label===7){
        if(label===7&&native.firstBasePanels?.[i+1]===7){
          // The photographed badge has a black backing. Remove the navy
          // cast baked into the old builder plate and retain the metal.
          const light=.27*r+.55*g+.18*b;
          const amount=Math.max(0,Math.min(1,(b-r-10)/14))*Math.max(0,Math.min(1,(115-light)/30));
          output.data[i]=r+(light-r)*amount;
          output.data[i+1]=g+(light-g)*amount;
          output.data[i+2]=b+(light-b)*amount;
        }else{
          output.data[i]=r;output.data[i+1]=g;output.data[i+2]=b;
        }
        output.data[i+3]=a;
        continue;
      }
      const l=.27*r+.55*g+.18*b;
      const palmPixel=palm&&!insert;
      const sourceRole=palmPixel&&mapping.data[i]===materialIds.stitching?nativeMaterials[i]:mapping.data[i];
      const row=palmPixel?native.palmSeams[i]:0;
      let tone=mapping.data[i+1];
      if(native.pocketSeat&&edits?.addedLace?.[j])tone=edits.addedLace[j];
      if(mids&&!insert)tone=Math.max(10,Math.min(255,Math.round(128*(row?native.palmSeams[i+1]:l)/(mids[sourceRole]||75))));
      if(!insert&&native.catalogue){
        if(mids&&label===materialIds.lining&&sourceRole===materialIds.web)
          tone=Math.round(128*l/mids[materialIds.lining]);
        tone=Math.max(0,Math.min(255,tone+native.catalogue[i+1]-128));
      }
      if(native.cross&&(!mounted||outsideWeb)){
        if(crossEdit)tone=edits.crossEdit.tone[j];
        else if(native.cross[i+1])tone=native.cross[i+1];
        else if(mids&&native.cross[i]!==oldNative&&mids[native.cross[i]])
          tone=Math.max(10,Math.min(255,Math.round(128*l/mids[native.cross[i]])));
      }
      if(!insert&&native.laceFields&&native.laceFields[i]!==native.catalogue[i]&&native.laceFields[i+1])
        tone=native.laceFields[i+1];
      if(edits?.uncovered?.[j]===2)tone=native.stack[i+1];
      else if(edits?.uncovered?.[j]&&native.backing?.[i+1]===label)tone=native.backing[i+2];
      if(edits?.revealed?.[j])tone=113;
      const threads=insert?plate.threads:native.threads;
      const coverage=threads?.[i+2];
      if(webJoins?.[i+1]&&paintPhotoJoin(webJoins,edits,j,label,a))continue;
      if(coverage&&edits?.erasedThread?.[j]&&label===threads[i])tone=threads[i+1];
      if(coverage&&label===sourceRole&&!edits?.erasedThread?.[j]){
        const skin=leatherTones?.[threads[i]];
        const lighting=insert?plate.leatherLight:native.leatherLight;
        const underlying=skin&&lighting?.[i]?shadeConfiguredLeather(threads[i],lighting,i):tones[threads[i]][threads[i+1]];
        const hide=paleWeb?shadePaleWeb(underlying,threads[i],i,paleWeb,webMix,leatherTones):underlying;
        const fibre=tones[materialIds.stitching][sourceRole===materialIds.stitching?tone:128];
        for(let c=0;c<3;c++)output.data[i+c]=hide[c]+(fibre[c]-hide[c])*coverage/255;
      }else if(row&&palm.present[row]&&!palm.erased?.[j]&&native.palmSeams[i+2]&&
               (label===materialIds.body||label===materialIds.web)){
        const hide=leatherTones[label]&&native.leatherLight[i]?shadeConfiguredLeather(label,native.leatherLight,i):tones[label][tone];
        const fibre=tones[materialIds.stitching][Math.round(128+(tone-128)*.42)];
        const opacity=native.palmSeams[i+2]/255;
        for(let c=0;c<3;c++)output.data[i+c]=hide[c]+(fibre[c]-hide[c])*opacity;
      }else{
        const edge=!mounted&&!crossEdit&&native.cross&&native.cross[i+2];
        if(edge>0&&edge<255&&label===nativeMaterials[i]){
          const rail=tones[materialIds.web][tone],post=tones[materialIds.cross_post][tone];
          for(let c=0;c<3;c++)output.data[i+c]=rail[c]+(post[c]-rail[c])*edge/255;
          output.data[i+3]=a;
          continue;
        }
        const liftedZproLace=native.zproCords&&native.mapping.data[i]===materialIds.laces&&label!==materialIds.laces;
        const light=insert?plate.leatherLight:liftedZproLace?native.zproCords.seatLight:native.leatherLight;
        const surfaceLight=!crossEdit&&!edits?.uncovered?.[j]&&!edits?.revealed?.[j]
          &&leatherTones?.[label]&&light?.[i];
        let rgb=surfaceLight?shadeConfiguredLeather(label,light,i):tones[label][tone];
        if(paleWeb&&surfaceLight)rgb=shadePaleWeb(rgb,label,i,paleWeb,webMix,leatherTones);
        const pocketPiece=native.pocketSeat?.[i];
        const liftedPocket=pocketPiece&&label===materialIds.body&&(pocketPiece<128||edits?.removedPieces.has(pocketPiece-128));
        if(liftedPocket){
          const seat=native.pocketSeat;
          rgb=shadeLeatherLevels(leatherTones[label],seat[i+1],seat[i+2],15);
        }
        if(paleMix&&label===materialIds.body&&paleField[i]&&!edits?.revealed?.[j]){
          const grain=liftedPocket?128+(native.pocketSeat[i+2]-128)*.46:paleField[i+1];
          const pale=shadeLeatherLevels(pocketDye,paleField[i],grain,paleField[i+2]);
          rgb=rgb.map((v,c)=>v+(pale[c]-v)*paleMix);
        }
        output.data[i]=rgb[0];output.data[i+1]=rgb[1];output.data[i+2]=rgb[2];
      }
      output.data[i+3]=a;
      if(palmMask&&!insert&&(label===materialIds.body||label===materialIds.web))palmMask.data[i+3]=a;
      if(seamMask&&insert&&[materialIds.body,materialIds.web,materialIds.web2].includes(label))seamMask.data[i+3]=a;
    }
    if(native.zproCords&&corrected?.uncovered){
      const {shadow,seatLight}=native.zproCords;
      const seat=native.backing;
      for(let j=0,i=0;j<w*h;j++,i+=4){
        if(!shadow[i+1]||corrected.addedLace?.[j]||corrected.cut?.[j]||corrected.uncovered[j]>=2)continue;
        if(!corrected.uncovered[j]&&!corrected.removedPieces.has(shadow[i]))continue;
        const zone=pinkySeatRole(seat[i+1],i),opacity=shadow[i+1]/255;
        const colour=seatLight[i]&&leatherTones[zone]?shadeLeather(leatherTones[zone],seatLight,i):tones[zone]?.[seat[i+2]];
        const underAlpha=colour?shadow[i+2]:0,oldAlpha=output.data[i+3];
        const alpha=underAlpha*opacity+oldAlpha*(1-opacity);
        if(alpha&&colour){
          const ratio=underAlpha*opacity/alpha;
          for(let c=0;c<3;c++)output.data[i+c]+=(colour[c]-output.data[i+c])*ratio;
        }
        output.data[i+3]=alpha;
      }
    }
    if(corrected?.placedStitches){
      const thread=tones[materialIds.stitching][128];
      for(let j=0,i=0;j<w*h;j++,i+=4){
        const opacity=corrected.placedStitches[i+3]/255;
        const role=corrected.owner[j];
        if(!opacity||!output.data[i+3]||role===materialIds.laces||role===7)continue;
        for(let c=0;c<3;c++)output.data[i+c]+=(thread[c]-output.data[i+c])*opacity;
      }
    }
    if(plate.cordShadow||webEdits?.mountedPaint){
      applyMountedCordFinish(output.data,w,h,cordFootprint,plate.cordShadow,webEdits,tones[materialIds.laces]);
    }
    draw.putImageData(output,0,0);
    const colour=colours[project.colours.stitching][1];
    if(!palm&&corrected?.stitches.length)drawStitches(corrected.stitches,colour);
    if(palmMask){
      draw.save();
      draw.globalCompositeOperation='source-atop';
      drawClippedSeams(palm.drawn,colour,palmMask,w,h);
      draw.restore();
    }
    if(seamMask)drawClippedSeams(seamPaths,colour,seamMask,w,h);
    if(selectable){
      pickLayer=selectable;
      canvas.classList.add('can-pick');
    }
    $('loading').hidden=true;
  }catch{
    if(revision===ticket){
      $('loading').textContent=localText('Voorbeeld kon niet laden. Herlaad om opnieuw te proberen.','Preview could not load. Reload to try again.');
      $('loading').hidden=false;
    }
  }
}
function fieldLabel(key,photoModel,splitWeb){
  if(model==='first-base'&&zproBackFields.includes(key))return localText(zoneNames[key],englishFields[key]);
  if(model==='first-base'&&key==='belt')return localText('Belt · polsband',englishFields[key]);
  if(isCatcherBack()&&(key==='back1'||key==='back2'))return key==='back1'?'Back 1':'Back 2';
  if(key==='web'&&model==='first-base'&&!splitWeb)return localText('Web 1 · dwarsstroken','Web 1 · crossbars');
  if(key==='web'&&splitWeb)return localText('Web 1 · bovenstrook','Web 1 · top strip');
  if(photoModel&&key==='web2'&&projects[model].web==='cross')return localText('Web 2 · kruisdelen','Web 2 · cross pieces');
  if(photoModel&&key==='body')return localText('Palmleer','Palm leather');
  if(english)return model==='catcher'&&englishCatcherPanels[key]||englishFields[key];
  return model==='catcher'&&Object.hasOwn(catcherPanels,key)?catcherPanels[key]:zoneNames[key];
}
function controls(){
  $('model').value=model;
  $('model').querySelector('[value="first-base"]').textContent=isFirstBaseProductPhoto()?
    localText('Eerste honk · ','First base · ')+firstBaseProductName():
    localText('Eerste honk · ZPro','First base · ZPro');
  $('backChoice').hidden=!(isCatcherBack()||isFirstBaseBack());
  $('webChoice').hidden=isProductPhoto();
  $('backPlate').replaceChildren(...(model==='catcher'?catcherBackPhotos.map(key=>new Option('SE-CM-'+key,key)):
    firstBaseBackPhotos.map(key=>new Option(key==='zpro'?'ZPro':'SE-FB-'+key,key))));
  $('backPlate').value=model==='catcher'?catcherBackPhoto:firstBaseBackPhoto;
  document.querySelector('.picker').hidden=Boolean(sourceMode);
  $('thumbPhotoStudy').hidden=!hasThumbChoice();
  $('thumbPhotoStudy').setAttribute('aria-pressed',String(isThumbPhoto()));
  $('thumbPhotoStudy').textContent=isThumbPhoto()?localText('Terug naar montage','Back to composite'):
    localText('PEKMY044-foto','PEKMY044 photo');
  $('sourcePhoto').hidden=false;
  $('sourcePhoto').setAttribute('aria-pressed',String(sourceMode==='base'));
  $('sourcePhoto').textContent=isFirstBaseProductPhoto()?
    (sourceMode==='base'?localText('Terug naar ontwerp','Back to design'):localText('Productfoto','Product photo')):
    sourceMode==='base'?'Terug naar ontwerp':(webSourcePhoto()||model==='first-base'&&projects[model].web!=='cross')?'Foto basismitt':'Productfoto';
  $('webPhoto').hidden=!webSourcePhoto();
  $('webPhoto').setAttribute('aria-pressed',String(sourceMode==='web'));
  $('webPhoto').textContent=sourceMode==='web'?'Terug naar ontwerp':model==='catcher'?'Foto Web II':'Foto van het web';
  $('web').replaceChildren(...models[model].map(([key,label])=>new Option(label,key)));
  $('web').value=projects[model].web;
  const photoModel=model==='peof535';
  const splitWeb=photoModel||model==='first-base'&&projects[model].web!=='cross'&&side!=='pinky';
  const visibleRoles=modelRoles(model).filter(key=>{
    if(isFirstBaseProductPhoto())return ['web','laces','binding','lining','stitching',...zproPanelFields].includes(key);
    if(model==='first-base'&&zproPanelFields.includes(key))return zproFieldsByView[side].includes(key);
    if(isCatcherBack())return (catcherBackPhoto==='3300'&&key==='palm')||['web','laces','binding','lining','stitching','back1','back2','welting','belt'].includes(key);
    if(isCatcher3300Palm())return ['palm','web','toe','binding','laces','stitching'].includes(key);
    if(isThumbPhoto())return ['body','web','laces','binding','lining','stitching','back1','back2','back3','thumb_loop'].includes(key);
    if(model==='catcher'&&Object.hasOwn(catcherPanels,key))return panelViews[side].includes(key);
    if(photoModel){
      if(side==='back')return true;
      if(side==='thumb')return ['body','web','web2','back1','back2','back3','laces','binding','stitching','welting','thumb_loop'].includes(key) || (key==='pinky_loop'&&projects[model].web==='cross');
      if(side==='pinky')return ['back1','back3','back4','laces','binding','lining','stitching','welting','pinky_loop'].includes(key);
      return ['body','web','web2','laces','binding','stitching','back2','thumb_loop','pinky_loop'].includes(key);
    }
    if(key==='cross_post')return projects[model].web==='cross'&&side!=='pinky';
    if(key==='web2')return splitWeb;
    if(key==='side_panel')return sidePhoto(side);
    if(key==='web')return side!=='pinky';
    if(key==='lining')return side==='back'||(model==='first-base'&&side==='pinky')||(model==='catcher'&&side==='thumb');
    return true;
  });
  if(!visibleRoles.includes(part))part=visibleRoles[0];
  $('part').replaceChildren(...visibleRoles.map(key=>new Option(fieldLabel(key,photoModel,splitWeb),key)));
  $('part').value=part;
  $('modelSource').hidden=isProductPhoto();
  $('modelSource').href=isThumbPhoto()?catcherThumbPhotoURL:photoModel?photoURLs[projects[model].web]:model==='catcher'?(sidePhoto(side)?'https://item.rakuten.co.jp/bbtown/pnsm04426f-4812s-l/':'https://www.sskbaseball.com/item/detail/6686'):
    'https://sskbaseballshop.com/gloves/ssk-limited-edition-andrew-vaughn-zpro-13-baseball-first-base-mitt-zpvaughn-1300cmlblk/';
  if(!previewMode)$('catalogue').src=$('catalogueLink').href='assets/'+(model==='catcher'?'catcher':'first-base')+'-parts-reference.webp';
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
  const inheritable=part==='cross_post'||(model==='catcher'?Object.hasOwn(catcherPanels,part):zproPanelFields.includes(part));
  const follows=part==='cross_post'?localText('volgt de kleur van web 1','matches Web 1'):
    localText('volgt de bestaande leerkleur','matches the existing leather');
  $('inheritColour').textContent=part==='cross_post'?localText('Volg de kleur van web 1','Match Web 1'):
    localText('Volg de bestaande leerkleur','Match the existing leather');
  $('inheritColour').hidden=!inheritable||!current;
  $('selection').textContent=$('part').selectedOptions[0].textContent+' · '+(current?colours[current][0]:follows);
}
function update(){sourceMode=null;if(!available(model,side))side='palm';persist();controls();render();}
for(const [key,[name,hex]] of Object.entries(colours)){
  const button=document.createElement('button');button.type='button';button.title=name;
  button.dataset.colour=key;button.setAttribute('aria-label',name);button.style.setProperty('--swatch',hex);
  button.onclick=()=>{projects[model].colours[part]=key;persist();swatches();render();};
  $('palette').append(button);
}
$('inheritColour').onclick=()=>{projects[model].colours[part]=null;persist();swatches();render();};
$('sourcePhoto').onclick=()=>{sourceMode=sourceMode==='base'?null:'base';controls();render();};
$('webPhoto').onclick=()=>{sourceMode=sourceMode==='web'?null:'web';controls();render();};
$('thumbPhotoStudy').onclick=()=>{thumbPhotoSelected=!thumbPhotoSelected;update();};
$('model').onchange=()=>{model=$('model').value;update();};
$('web').onchange=()=>{projects[model].web=$('web').value;update();};
$('backPlate').onchange=()=>{
  if(model==='catcher')catcherBackPhoto=$('backPlate').value;
  else firstBaseBackPhoto=$('backPlate').value;
  update();
};
$('part').onchange=()=>{part=$('part').value;swatches();previews();};
if(previewMode){
  const picture=document.querySelector('.canvas-card');
  document.querySelector('main > aside').addEventListener('focusin',event=>{
    if(getComputedStyle(picture).position!=='sticky')return;
    requestAnimationFrame(()=>{
      if(document.activeElement!==event.target)return;
      const pictureBottom=picture.getBoundingClientRect().bottom;
      const controlTop=event.target.getBoundingClientRect().top;
      if(controlTop<pictureBottom+8)window.scrollBy(0,controlTop-pictureBottom-8);
    });
  });
}
if(previewMode)canvas.addEventListener('click',event=>{
  if(!pickLayer)return;
  const rect=canvas.getBoundingClientRect();
  const style=getComputedStyle(canvas);
  const padX=parseFloat(style.paddingLeft),padY=parseFloat(style.paddingTop);
  const width=rect.width-padX-parseFloat(style.paddingRight);
  const height=rect.height-padY-parseFloat(style.paddingBottom);
  const scale=Math.min(width/canvas.width,height/canvas.height);
  const x=Math.floor((event.clientX-rect.left-padX-(width-scale*canvas.width)/2)/scale);
  const y=Math.floor((event.clientY-rect.top-padY-(height-scale*canvas.height)/2)/scale);
  if(x<0||y<0||x>=canvas.width||y>=canvas.height)return;
  const field=materialFields[pickLayer[y*canvas.width+x]];
  if(!field||!$('part').querySelector(`option[value="${field}"]`))return;
  $('part').value=field;
  $('part').onchange();
});
for(const button of document.querySelectorAll('[data-side]'))button.onclick=()=>{side=button.dataset.side;update();};
window.addEventListener('storage',e=>{if(e.key===TRACE)render();});
const requestedModel=query.get('model');
model=restoredModel(requestedModel)??model;
if(catcherBackPhotos.includes(query.get('back-photo')))catcherBackPhoto=query.get('back-photo');
if(firstBaseBackPhotos.includes(query.get('first-base-back')))firstBaseBackPhoto=query.get('first-base-back');
if(available(model,query.get('view')))side=query.get('view');
if(requestedModel!=='peof535'&&models[model].some(([key])=>key===query.get('web')))projects[model].web=query.get('web');
update();
