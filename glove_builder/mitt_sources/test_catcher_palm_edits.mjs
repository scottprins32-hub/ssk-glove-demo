import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {createContext,runInContext} from 'node:vm';
import {palmPaths} from '../customiser/mitt-studio/catcher-palm-paths.js';

const row={view:'catcher-palm',cat:'stitch_path',palmRow:1,pts:[[2,1],[9,1],[16,1],[23,1],[30,1]]};
const width=33,height=5;
const photo=new Uint8Array(width*height*4);
for(let x=2;x<=30;x++)photo[4*(width+x)]=1;

test('a moved vertex changes its two segments, including in an older save without row IDs',()=>{
  const edited={view:row.view,cat:row.cat,pts:row.pts.map(([x,y])=>[x,x===16?4:y])};
  const {drawn,erased,present}=palmPaths([row],[edited],photo,width,height);
  assert.equal(present[1],1);
  assert.deepEqual(drawn,[{pts:[[9,1],[16,4],[23,1]]}]);
  for(const x of [3,6,25,28])assert.equal(erased[width+x],0);
  for(const x of [11,15,20])assert.equal(erased[width+x],1);
});

test('renaming preserves the photographed thread and deletion removes its row',()=>{
  const renamed=palmPaths([row],[{...row,name:'Mijn naad'}],photo,width,height);
  assert.equal(renamed.present[1],1);
  assert.deepEqual(renamed.drawn,[]);
  assert.equal(renamed.erased,null);
  assert.equal(palmPaths([row],[],photo,width,height).present[1],0);
});

test('an authored bies keeps its own geometry and its historical baseline',()=>{
  const read=file=>readFileSync(new URL('../customiser/mitt-studio/'+file,import.meta.url),'utf8');
  const defaults=JSON.parse(read('traces.json')).shapes.filter(s=>s.view!=='first-base-1225-back').filter(s=>s.view!=='first-base-1300-back').filter(shape=>shape.view!=='first-base-1250-back').filter(shape=>!['catcher-ii-thumb-photo','catcher-3300-back','catcher-3350-back','catcher-3300-palm'].includes(shape.view) &&
    !(['first-base-back','first-base-thumb','first-base-pinky'].includes(shape.view)&&['back1','back2','back3'].includes(shape.cat)));
  const env=createContext({atob});
  for(const file of ['first-mitt-traces-v8.js','upgrade-traces.js'])runInContext(read(file),env);
  const former=(view,version=21)=>{
    const history=version===22?'firstCatcherBindingRefit':'previousCatcherBindingGroups';
    return structuredClone(runInContext(
      `originalContours(${history}['${view}|binding'])`,env
    )).map(shape=>({...shape,view,cat:'binding'}));
  };
  const back=former('catcher-back'),palm=former('catcher-palm');
  const edited=structuredClone(palm);
  edited[0].pts[0][0]+=3;
  const current=structuredClone(env.mittShapesFromSave({mittVersion:21,shapes:[...back,...edited]},defaults));
  assert.deepEqual(current.filter(shape=>shape.view==='catcher-back'),
    defaults.filter(shape=>shape.view==='catcher-back'&&shape.cat==='binding'));
  const saved=current.filter(shape=>shape.view==='catcher-palm');
  assert(saved.every(shape=>shape.legacyCatcherBinding));
  assert.deepEqual(saved.map(({legacyCatcherBinding,...shape})=>shape),edited);
  const read22=shapes=>structuredClone(env.mittShapesFromSave({mittVersion:22,shapes},defaults));
  assert(read22(edited).every(shape=>shape.legacyCatcherBinding===21));
  const hidden=read22(palm.map(shape=>({...shape,hidden:true})));
  assert(hidden.every(shape=>shape.hidden&&shape.legacyCatcherBinding===21));
  const renamed=read22(palm.map(shape=>({...shape,name:'Mijn bies'})));
  assert(renamed.every(shape=>shape.name==='Mijn bies'&&shape.legacyCatcherBinding===21));
  const firstRefit=former('catcher-palm',22);
  assert.deepEqual(read22(firstRefit),
    defaults.filter(shape=>shape.view==='catcher-palm'&&shape.cat==='binding'));
  firstRefit[0].pts[0][0]+=3;
  const editedRefit=read22(firstRefit);
  assert(editedRefit.every(shape=>shape.legacyCatcherBinding===22));
  assert.deepEqual(editedRefit.map(({legacyCatcherBinding,...shape})=>shape),firstRefit);
});

test('older side saves adopt the new bies and keep authored pinky contours local',()=>{
  const read=file=>readFileSync(new URL('../customiser/mitt-studio/'+file,import.meta.url),'utf8');
  const defaults=JSON.parse(read('traces.json')).shapes.filter(s=>s.view!=='first-base-1225-back').filter(s=>s.view!=='first-base-1300-back').filter(shape=>shape.view!=='first-base-1250-back').filter(shape=>!['catcher-ii-thumb-photo','catcher-3300-back','catcher-3350-back','catcher-3300-palm'].includes(shape.view) &&
    !(['first-base-back','first-base-thumb','first-base-pinky'].includes(shape.view)&&['back1','back2','back3'].includes(shape.cat)));
  const env=createContext({atob});
  for(const file of ['first-mitt-traces-v8.js','upgrade-traces.js'])runInContext(read(file),env);
  const old=structuredClone(runInContext("originalContours(previousCatcherSideBinding['catcher-pinky|binding'])",env))
    .map(shape=>({...shape,view:'catcher-pinky',cat:'binding'}));
  const isSideBinding=shape=>shape.cat==='binding'&&['catcher-pinky','catcher-thumb'].includes(shape.view);
  const isTip=shape=>shape.view==='catcher-pinky'&&shape.name.startsWith('Welting · uiteinde ');
  const prior=defaults.filter(shape=>!isSideBinding(shape)&&!isTip(shape)).concat(old);
  const upgrade=shapes=>structuredClone(env.mittShapesFromSave({mittVersion:23,shapes},defaults));
  const current=upgrade(prior);
  assert.deepEqual(current.filter(s=>isSideBinding(s)&&s.view==='catcher-thumb'),
    defaults.filter(s=>isSideBinding(s)&&s.view==='catcher-thumb'));
  assert.deepEqual(current.filter(isTip),defaults.filter(isTip));
  const withoutOld=prior.filter(s=>!(isSideBinding(s)&&s.view==='catcher-pinky'));
  assert.deepEqual(upgrade(withoutOld).filter(s=>isSideBinding(s)&&s.view==='catcher-pinky'),
    defaults.filter(s=>isSideBinding(s)&&s.view==='catcher-pinky'));
  const edited=structuredClone(prior);
  const authored=edited.find(s=>isSideBinding(s)&&s.view==='catcher-pinky');
  authored.pts[0][0]+=3;
  const upgraded=upgrade(edited).filter(s=>isSideBinding(s)&&s.view==='catcher-pinky');
  const preserved=upgraded.filter(s=>s.legacyCatcherBinding===23);
  const newRoll=defaults.filter(s=>isSideBinding(s)&&s.view==='catcher-pinky');
  assert.deepEqual(preserved.map(({legacyCatcherBinding,...shape})=>shape),
    edited.filter(s=>isSideBinding(s)&&s.view==='catcher-pinky'));
  assert.deepEqual(upgraded.filter(s=>!s.legacyCatcherBinding),newRoll);
  const interim=structuredClone(env.mittShapesFromSave({mittVersion:24,shapes:preserved},defaults));
  assert.deepEqual(interim.filter(s=>!s.legacyCatcherBinding),newRoll);
  const deleted=structuredClone(env.mittShapesFromSave({mittVersion:25,shapes:preserved},defaults));
  assert.deepEqual(deleted,preserved);
});

test('adding the photographed thumb angle preserves existing traces and seeds it only once',()=>{
  const read=file=>readFileSync(new URL('../customiser/mitt-studio/'+file,import.meta.url),'utf8');
  const defaults=JSON.parse(read('traces.json')).shapes.filter(s=>s.view!=='first-base-1225-back').filter(s=>s.view!=='first-base-1300-back').filter(shape=>shape.view!=='first-base-1250-back').filter(shape=>
    !['catcher-3300-back','catcher-3350-back','catcher-3300-palm'].includes(shape.view)&&
    !(['first-base-back','first-base-thumb','first-base-pinky'].includes(shape.view)&&['back1','back2','back3'].includes(shape.cat)));
  const env=createContext({atob});
  for(const file of ['first-mitt-traces-v8.js','upgrade-traces.js'])runInContext(read(file),env);
  const photo=shape=>shape.view==='catcher-ii-thumb-photo';
  const added=defaults.filter(photo);
  assert(added.some(shape=>shape.cat==='laces'));
  const authored={...structuredClone(defaults.find(shape=>shape.view==='catcher-ii-thumb')),
    name:'Mijn aangepaste contour',hidden:true};
  authored.pts[0][0]+=3;
  const upgrade=(shapes,mittVersion)=>structuredClone(env.mittShapesFromSave({shapes,mittVersion},defaults));
  assert.deepEqual(upgrade([authored],25).filter(photo),added);
  assert.deepEqual(upgrade([authored],25).filter(shape=>!photo(shape)),[authored]);
  assert.deepEqual(upgrade([authored,added[0]],25),[authored,added[0]]);
  assert.deepEqual(upgrade([authored],26),[authored]);
});

test('the owner-supplied backs and ZPro panels seed older saves without replacing edits',()=>{
  const read=file=>readFileSync(new URL('../customiser/mitt-studio/'+file,import.meta.url),'utf8');
  const defaults=JSON.parse(read('traces.json')).shapes.filter(s=>s.view!=='first-base-1225-back').filter(s=>s.view!=='first-base-1300-back').filter(shape=>shape.view!=='first-base-1250-back').filter(shape=>shape.view!=='catcher-3300-palm'&&
    !(['first-base-thumb','first-base-pinky'].includes(shape.view)&&['back1','back2','back3'].includes(shape.cat)));
  const env=createContext({atob});
  for(const file of ['first-mitt-traces-v8.js','upgrade-traces.js'])runInContext(read(file),env);
  const refs=['catcher-3300-back','catcher-3350-back'];
  const sourceEdit=structuredClone(defaults.find(shape=>shape.view==='catcher-back'&&shape.cat==='laces'));
  const zproEdit=structuredClone(defaults.find(shape=>shape.view==='first-base-back'&&shape.cat==='back1'));
  for(const shape of [sourceEdit,zproEdit])shape.pts[0][0]+=3;
  const upgrade=(shapes,mittVersion)=>structuredClone(env.mittShapesFromSave({shapes,mittVersion},defaults));
  const upgraded=upgrade([sourceEdit,zproEdit],26);
  assert.deepEqual(upgraded.filter(shape=>refs.includes(shape.view)),defaults.filter(shape=>refs.includes(shape.view)));
  assert.deepEqual(upgraded.filter(shape=>shape.view==='catcher-back'),[sourceEdit]);
  assert.deepEqual(upgraded.filter(shape=>shape.view==='first-base-back'&&shape.cat==='back1'),[zproEdit]);
  assert(upgraded.some(shape=>shape.view==='first-base-back'&&shape.cat==='back3'));
  const strap=defaults.filter(shape=>shape.view===zproEdit.view&&['belt','badge'].includes(shape.cat));
  assert.deepEqual(upgrade([sourceEdit,zproEdit],27),[sourceEdit,zproEdit,...strap]);
});

test('the 3300 palm trace is added to v27 saves without rewriting the existing plates',()=>{
  const read=file=>readFileSync(new URL('../customiser/mitt-studio/'+file,import.meta.url),'utf8');
  const defaults=JSON.parse(read('traces.json')).shapes.filter(s=>s.view!=='first-base-1225-back').filter(s=>s.view!=='first-base-1300-back').filter(shape=>shape.view!=='first-base-1250-back').filter(shape=>!(['first-base-thumb','first-base-pinky'].includes(shape.view)&&['back1','back2','back3'].includes(shape.cat)));
  const env=createContext({atob});
  for(const file of ['first-mitt-traces-v8.js','upgrade-traces.js'])runInContext(read(file),env);
  const isNew=shape=>shape.view==='catcher-3300-palm';
  const palm=defaults.filter(isNew);
  for(const category of ['palm','web','toe','laces','opening'])
    assert(palm.some(shape=>shape.cat===category));
  const saved=structuredClone(defaults.find(shape=>shape.view==='catcher-3300-back'&&shape.cat==='laces'));
  saved.pts[0][0]+=3;
  const upgrade=(shapes,mittVersion)=>structuredClone(env.mittShapesFromSave({shapes,mittVersion},defaults));
  const recess=defaults.filter(shape=>shape.view===saved.view&&shape.cat==='web_recess');
  const backPalm=defaults.filter(shape=>shape.view===saved.view&&shape.cat==='palm');
  assert.deepEqual(upgrade([saved],27).filter(isNew),palm);
  assert.deepEqual(upgrade([saved],27).filter(shape=>!isNew(shape)),[saved,...recess,...backPalm]);
  assert.deepEqual(upgrade([saved,palm[0]],27),[saved,palm[0],...recess,...backPalm]);
  assert.deepEqual(upgrade([saved],28),[saved,...recess,...backPalm]);
});

test('the 3300 back refit only replaces stock contours and retains authored v32 geometry',()=>{
  const read=file=>readFileSync(new URL('../customiser/mitt-studio/'+file,import.meta.url),'utf8');
  const defaults=JSON.parse(read('traces.json')).shapes.filter(s=>s.view!=='first-base-1225-back').filter(s=>s.view!=='first-base-1300-back').filter(shape=>shape.view!=='first-base-1250-back');
  const env=createContext({atob});
  for(const file of ['first-mitt-traces-v8.js','upgrade-traces.js'])runInContext(read(file),env);
  const view='catcher-3300-back';
  const is=(cat)=>shape=>shape.view===view&&shape.cat===cat;
  const archive=(cat,generation=32)=>structuredClone(runInContext(
    'originalContours(catcher3300TraceHistory('+JSON.stringify(cat)+','+generation+'))',env
  )).map(shape=>({...shape,view,cat}));
  const stock=archive('web');
  const back=archive('back1');
  back[0].pts[0][0]+=3;
  const lace=structuredClone(defaults.find(is('laces')));
  const other=structuredClone(defaults.find(shape=>shape.view==='first-base-back'));
  const saved=[...stock,...back,lace,other];
  const upgrade=(shapes,mittVersion)=>structuredClone(env.mittShapesFromSave({shapes,mittVersion},defaults));
  const updated=upgrade(saved,32);
  assert.deepEqual(updated.filter(is('web')),defaults.filter(is('web')));
  assert.deepEqual(updated.filter(is('web_recess')),defaults.filter(is('web_recess')));
  assert.deepEqual(updated.filter(is('back1')),back.map(shape=>({...shape,legacyCatcher3300:32})));
  assert.deepEqual(updated.filter(is('laces')),[lace]);
  const strap=defaults.filter(shape=>shape.view===other.view&&['belt','badge'].includes(shape.cat));
  assert.deepEqual(updated.filter(shape=>shape.view!==view),[other,...strap]);
  assert(!updated.some(is('stitching')));
  const withoutRecess=updated.filter(shape=>!is('web_recess')(shape));
  assert.deepEqual(upgrade(withoutRecess,33),withoutRecess);

  // Both of these stock geometries were written with the same version.
  const olderLaces=archive('laces',27);
  const olderWeb=archive('web',27);
  const oldest=upgrade([...olderLaces,...olderWeb],27);
  assert.deepEqual(oldest.filter(is('web')),defaults.filter(is('web')));
  assert.deepEqual(oldest.filter(is('laces')),defaults.filter(is('laces')));
  olderLaces[0].pts[0][0]+=3;
  const earliestEdit=upgrade([...olderLaces,...olderWeb],27);
  assert.deepEqual(earliestEdit.filter(is('laces')),olderLaces.map(shape=>({...shape,legacyCatcher3300:27})));
  const latest27=upgrade([...defaults.filter(is('laces')),...stock],27);
  assert.deepEqual(latest27.filter(is('web')),defaults.filter(is('web')));
  assert.deepEqual(latest27.filter(is('laces')),defaults.filter(is('laces')));

  const formerLaces=archive('laces',33);
  const registered=upgrade(formerLaces,33).filter(is('laces'));
  assert.deepEqual(registered,defaults.filter(is('laces')));
  assert(registered.every(shape=>shape.piece));
  formerLaces[0].pts[0][0]+=3;
  assert.deepEqual(upgrade(formerLaces,33).filter(is('laces')),
    formerLaces.map(shape=>({...shape,legacyCatcher3300:33})));
  assert.deepEqual(upgrade([other],33),[other,...strap]);
  const kept=registered.slice(1);
  assert.deepEqual(upgrade(kept,34),[...kept,...defaults.filter(is('palm'))]);
});

test('adding side leather preserves older authored ZPro laces and panel traces',()=>{
  const read=file=>readFileSync(new URL('../customiser/mitt-studio/'+file,import.meta.url),'utf8');
  const defaults=JSON.parse(read('traces.json')).shapes.filter(s=>s.view!=='first-base-1225-back').filter(s=>s.view!=='first-base-1300-back').filter(shape=>shape.view!=='first-base-1250-back');
  const env=createContext({atob});
  for(const file of ['first-mitt-traces-v8.js','upgrade-traces.js'])runInContext(read(file),env);
  const group=(view,category)=>shape=>shape.view===view&&shape.cat===category;
  const lace=structuredClone(defaults.find(group('first-base-pinky','laces')));
  const panel=structuredClone(defaults.find(group('first-base-thumb','back1')));
  for(const shape of [lace,panel])shape.pts[0][0]+=3;
  const upgrade=(shapes,mittVersion)=>structuredClone(env.mittShapesFromSave({shapes,mittVersion},defaults));
  const result=upgrade([lace,panel],28);
  assert.deepEqual(result.filter(group('first-base-pinky','laces')),[lace]);
  assert.deepEqual(result.filter(group('first-base-thumb','back1')),[panel]);
  for(const [view,category] of [['first-base-thumb','back2'],['first-base-pinky','back3']]){
    const filter=group(view,category);
    assert(defaults.some(filter));
    assert.deepEqual(result.filter(filter),defaults.filter(filter));
  }
  const strap=defaults.filter(shape=>
    [lace.view,panel.view].includes(shape.view)&&['belt','badge'].includes(shape.cat));
  assert.deepEqual(upgrade([lace,panel],29),[lace,panel,...strap]);
});

test('the ZPro strap adds its own contours and preserves both generations of authored panel points',()=>{
  const read=file=>readFileSync(new URL('../customiser/mitt-studio/'+file,import.meta.url),'utf8');
  const defaults=JSON.parse(read('traces.json')).shapes.filter(s=>s.view!=='first-base-1225-back').filter(s=>s.view!=='first-base-1300-back').filter(shape=>shape.view!=='first-base-1250-back');
  const env=createContext({atob});
  for(const file of ['first-mitt-traces-v8.js','upgrade-traces.js'])runInContext(read(file),env);
  const upgrade=(shapes,mittVersion)=>structuredClone(env.mittShapesFromSave({shapes,mittVersion},defaults));
  const view='first-base-thumb',cat='back2';
  const isPanel=shape=>shape.view===view&&shape.cat===cat;
  const isStrap=shape=>shape.view===view&&['belt','badge'].includes(shape.cat);
  for(const generation of [29,34]){
    const old=structuredClone(runInContext(
      'originalContours(zproBeltPanelHistory("first-base-thumb","back2",'+generation+'))',env
    )).map(shape=>({...shape,view,cat}));
    const fresh=upgrade(old,generation);
    assert.deepEqual(fresh.filter(isPanel),defaults.filter(isPanel));
    assert.deepEqual(fresh.filter(isStrap),defaults.filter(isStrap));
    old[0].pts[0][0]+=3;
    const edited=upgrade(old,generation);
    assert.deepEqual(edited.filter(isPanel),old.map(shape=>({...shape,legacyZproBeltPanel:generation})));
    assert.deepEqual(upgrade(edited.filter(isPanel),35),edited.filter(isPanel));
  }
});

test('all photographed palm revisions adopt the separate cords without rewriting authored points',()=>{
  const read=file=>readFileSync(new URL('../customiser/mitt-studio/'+file,import.meta.url),'utf8');
  const defaults=JSON.parse(read('traces.json')).shapes.filter(s=>s.view!=='first-base-1225-back').filter(s=>s.view!=='first-base-1300-back').filter(shape=>shape.view!=='first-base-1250-back');
  const env=createContext({atob});
  for(const file of ['first-mitt-traces-v8.js','upgrade-traces.js'])runInContext(read(file),env);
  const view='catcher-3300-palm';
  const cats=['laces','palm','web','toe','stitching'];
  const group=cat=>shape=>shape.view===view&&shape.cat===cat;
  const prior=(cat,stage)=>structuredClone(runInContext(
    'originalContours(catcherPalmTraceHistory('+JSON.stringify(cat)+','+stage+'))',env
  )).map(shape=>({...shape,view,cat}));
  const upgrade=(shapes,mittVersion)=>structuredClone(env.mittShapesFromSave({shapes,mittVersion},defaults));
  for(const stage of [1,2,3]){
    const stock=cats.flatMap(cat=>prior(cat,stage));
    const restored=upgrade(stock,28);
    for(const cat of cats)assert.deepEqual(restored.filter(group(cat)),defaults.filter(group(cat)));
    const authored=structuredClone(stock);
    authored.find(group('laces')).pts[0][0]+=3;
    const edited=upgrade(authored,28);
    assert.deepEqual(edited.filter(group('laces')),
      authored.filter(group('laces')).map(shape=>({...shape,legacyCatcherPalm:stage})));
    const removed=edited.filter(shape=>!group('laces')(shape));
    assert.deepEqual(upgrade(removed,36),removed);
  }
});
