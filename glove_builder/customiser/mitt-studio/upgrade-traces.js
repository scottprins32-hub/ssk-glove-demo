// The first release shipped these two photographs with silhouette and openings only.
// Preserve hand-drawn work when adding the first material contours to older saves.
const originalWebIISeams = {"catcher-ii-back":[["Webnaad 1",[[468.0,132.8],[476.8,136.6],[520.7,146.2],[562.2,160.0],[596.0,174.2],[656.5,204.5],[684.8,220.9]]],["Webnaad 2",[[470.2,140.5],[478.9,144.7],[535.7,158.0],[566.0,168.7],[605.9,185.7],[675.1,222.8],[721.3,249.4],[742.0,263.5]]],["Webnaad 2",[[795.4,309.2],[817.1,329.5]]],["Webnaad 3",[[466.6,202.6],[502.4,226.6],[512.1,231.6],[529.0,238.3],[660.4,319.6],[689.0,339.4],[697.0,341.7],[731.5,346.6],[727.8,318.2],[755.9,301.8],[761.4,303.1],[792.9,316.3]]],["Webnaad 4",[[406.5,340.6],[439.5,356.1],[456.5,371.9],[498.5,399.8],[529.3,422.9],[559.0,442.3],[580.4,454.5],[603.5,469.7],[626.3,474.7]]]],"catcher-ii-palm":[["Webnaad 1",[[62.6,362.0],[75.6,344.8],[110.8,289.9],[134.9,262.7],[162.4,242.0],[201.5,209.7],[210.4,203.5],[245.5,184.0],[293.8,163.1],[320.9,156.8],[387.6,135.8]]],["Webnaad 2",[[71.7,358.1],[84.3,341.8],[109.4,301.8],[138.2,268.0],[209.0,213.1],[218.0,207.1],[250.7,189.8],[298.3,167.1],[333.4,160.0],[391.1,143.3]]],["Webnaad 3",[[115.8,366.1],[166.3,312.0],[183.7,301.0],[242.7,257.0],[279.5,235.6],[312.2,218.5],[370.5,201.7]]],["Webnaad 4",[[160.7,399.9],[194.5,362.5],[221.7,344.1],[262.2,318.4],[321.2,283.7],[378.8,262.7]]]],"catcher-ii-thumb":[["Webnaad 1",[[831.8,495.0],[809.1,517.5],[785.7,531.2],[769.4,547.7],[731.1,575.8],[720.9,585.7]]],["Webnaad 2",[[821.7,490.4],[792.1,517.6],[780.4,524.4],[775.2,528.8],[756.4,548.5],[727.0,568.4],[695.7,599.5],[683.6,608.3]]],["Webnaad 2",[[649.0,627.8],[634.2,635.0]]],["Webnaad 3",[[737.2,434.0],[693.6,457.2],[653.4,491.2],[640.9,498.3],[611.2,526.9],[593.7,539.8],[593.5,543.8],[599.9,561.7],[624.9,574.1],[649.0,599.2],[648.9,602.7],[642.2,621.9]]],["Webnaad 4",[[652.5,323.2],[629.2,354.5],[613.9,359.9],[584.1,385.5],[572.2,394.2],[559.4,402.1],[533.3,414.9],[515.7,424.7],[501.1,436.7],[488.6,459.8]]]]};

// Replace untouched machine-provided seams only. A rename, a hidden line, an
// added point or a deliberate deletion keeps the saved group exactly as drawn.
function refitUntouchedSeams(shapes, defaults) {
  let result=shapes;
  for (const [view,original] of Object.entries(originalWebIISeams)) {
    const isSeam=shape=>shape.view===view&&shape.cat==='stitch_path';
    const current=result.filter(isSeam);
    if (current.length!==original.length || current.some(shape=>shape.hidden)) continue;
    if (JSON.stringify(current.map(shape=>[shape.name,shape.pts]))!==JSON.stringify(original)) continue;
    const updated=defaults.filter(isSeam);
    result=result.filter(shape=>!isSeam(shape)).concat(updated);
  }
  return result;
}

// Decode historical geometry only when a save from that version needs it.
function originalContours([title,count,packed]){
  const bytes=atob(packed);
  let cursor=0;
  function integer(){
    let result=0,shift=0,value;
    do{
      value=bytes.charCodeAt(cursor++);
      result|=(value&127)<<shift;
      shift+=7;
    }while(value&128);
    return result;
  }
  function delta(){
    const n=integer();
    return n&1?-(n+1)/2:n/2;
  }
  return Array.from({length:count},(_,index)=>{
    let x=0,y=0;
    const pts=Array.from({length:integer()},()=>{
      x+=delta();y+=delta();
      return [x,y];
    });
    return {name:title+' '+(index+1),pts};
  });
}

function matchesOriginalContours(saved,history){
  if(saved.length!==history[1])return false;
  return originalContours(history).every(({name,pts},i)=>{
    const shape=saved[i];
    return !shape.hidden&&shape.name===name&&JSON.stringify(shape.pts)===JSON.stringify(pts);
  });
}

function refitFirstMittGroups(shapes, defaults, history) {
  const key=shape=>shape.view+'|'+shape.cat;
  const replacements=new Map();
  for(const [id,original] of Object.entries(history)){
    const saved=shapes.filter(shape=>key(shape)===id);
    if(matchesOriginalContours(saved,original))
      replacements.set(id,defaults.filter(shape=>key(shape)===id));
  }
  if(!replacements.size)return shapes;
  const updated=shapes.flatMap(shape=>{
    const id=key(shape),group=replacements.get(id);
    if(!group)return [shape];
    replacements.set(id,[]);
    return group;
  });
  for(const [id,rows] of replacements){
    if(rows.length && shapes.some(shape=>shape.view===id.split('|')[0]))updated.push(...rows);
  }
  return updated;
}

function previousMittShapes(snapshot,defaults) {
  if (!Array.isArray(snapshot?.shapes)) return null;
  if (snapshot.mittVersion >= 10) return snapshot.shapes;
  const history=snapshot.mittVersion>=9?originalThumbLaceGroups:{...originalThumbLaceGroups,...originalFirstMittGroups};
  const firstMitt=refitFirstMittGroups(snapshot.shapes,defaults,history);
  if (snapshot.mittVersion >= 8) return firstMitt;
  const shapes=refitUntouchedSeams(firstMitt,defaults);
  if (snapshot.mittVersion >= 7) return shapes;
  const edited = new Set(shapes.map(s=>s.view+'|'+s.cat));
  const introduced = defaults.filter(shape=>{
    if (edited.has(shape.view+'|'+shape.cat)) return false;
    if (/^peof535-(cross|standard)-(thumb|pinky)$/.test(shape.view)) return true;
    if (snapshot.mittVersion >= 6) return false;
    if (/^catcher-(back|thumb|pinky)$/.test(shape.view)&&/^(back[1-5]|welting|adjuster|thumb_loop|pinky_loop|uloop)$/.test(shape.cat)) return true;
    if (snapshot.mittVersion >= 5) return false;
    if (shape.view.startsWith('peof535-')) return true;
    if (snapshot.mittVersion >= 4) return false;
    if (/^(catcher-ii|first-base-standard)-/.test(shape.view)) return true;
    if (snapshot.mittVersion >= 3) return false;
    if (shape.view==='catcher-thumb'||shape.view==='catcher-pinky') return true;
    const firstBaseSide = shape.view==='first-base-thumb'||shape.view==='first-base-pinky';
    return !(snapshot.mittVersion>=2) && firstBaseSide &&
      shape.cat!=='outline' && shape.cat!=='opening';
  });
  return shapes.concat(introduced);
}

const formerPalmGlints = [{"name":"Stiksel 1","pts":[[734,736],[725,745],[721,747],[708,758],[700,770],[701,771],[699,781],[700,774],[705,763],[730,741]]},{"name":"Stiksel 2","pts":[[528,833],[547,837],[555,840],[563,845],[560,842],[556,841],[552,838],[533,833]]}];

function previousPalmShapes(snapshot,defaults){
  const shapes=previousMittShapes(snapshot,defaults);
  if(!shapes||snapshot.mittVersion>=11)return shapes;
  if(!shapes.some(shape=>shape.view==='catcher-palm'))return shapes;
  const originals=new Map(formerPalmGlints.map(shape=>[shape.name,JSON.stringify(shape.pts)]));
  const kept=shapes.filter(shape=>!(shape.view==='catcher-palm'&&shape.cat==='stitching'&&!shape.hidden&&
    originals.get(shape.name)===JSON.stringify(shape.pts)));
  // A pre-existing hand-traced seam layout is authoritative for this palm.
  if(kept.some(shape=>shape.view==='catcher-palm'&&shape.cat==='stitch_path'))return kept;
  return kept.concat(defaults.filter(shape=>shape.view==='catcher-palm'&&shape.palmRow));
}

function previousCrossShapes(snapshot,defaults){
  const shapes=previousPalmShapes(snapshot,defaults);
  if(!shapes||snapshot.mittVersion>=12)return shapes;
  return refitFirstMittGroups(shapes,defaults,originalZproCrossGroups);
}

function previousCatcherLaces(snapshot,defaults){
  const shapes=previousCrossShapes(snapshot,defaults);
  if(!shapes||snapshot.mittVersion>=13)return shapes;
  return refitFirstMittGroups(shapes,defaults,originalCatcherLaces);
}

function previousPinkyShapes(snapshot,defaults){
  const shapes=previousCatcherLaces(snapshot,defaults);
  if(!shapes||snapshot.mittVersion>=14)return shapes;
  return refitFirstMittGroups(shapes,defaults,previousPinkyGroups);
}

function previousZProShapes(snapshot,defaults){
  const shapes=previousPinkyShapes(snapshot,defaults);
  if(!shapes||snapshot.mittVersion>=15)return shapes;
  return refitFirstMittGroups(shapes,defaults,previousCrossThumbGroups);
}

function previousZproCordShapes(snapshot,defaults){
  const previous=previousZProShapes(snapshot,defaults);
  if(!previous||snapshot.mittVersion>=16)return previous;
  const pinky='first-base-pinky';
  const isCord=s=>s.view===pinky&&s.cat==='laces';
  const saved=previous.filter(isCord);
  const untouched=saved.length===zproOriginalPinkyCords.length&&saved.every((s,i)=>
    !s.hidden&&s.name===zproOriginalPinkyCords[i].name&&
    JSON.stringify(s.pts)===JSON.stringify(zproOriginalPinkyCords[i].pts));
  if(!untouched){
    // Retain the old plate even when the last edited cord is deleted later.
    const anchor=previous.find(s=>s.view===pinky&&s.cat==='outline')??
      previous.find(s=>s.view===pinky&&!isCord(s));
    return previous.map(s=>s===anchor||isCord(s)?{...s,legacyZProCord:true}:s);
  }
  // Two bright areas on the stamped cord were previously extracted as holes.
  // Remove only untouched catalogue mistakes on the new photographic plate.
  const shapes=previous.filter(s=>s.view!==pinky||s.cat!=='opening'||s.hidden||
    !zproOriginalPinkyOpenings.some(old=>old.name===s.name&&JSON.stringify(old.pts)===JSON.stringify(s.pts)));
  const updated=shapes.filter(s=>!isCord(s));
  updated.splice(shapes.indexOf(saved[0]),0,...defaults.filter(isCord));
  return updated;
}

function previousPocketShapes(snapshot,defaults){
  const shapes=previousZproCordShapes(snapshot,defaults);
  if(!shapes||snapshot.mittVersion>=17)return shapes;
  return refitFirstMittGroups(shapes,defaults,previousPocketAndWristGroups);
}

function previousFittedWebShapes(snapshot,defaults){
  const shapes=previousPocketShapes(snapshot,defaults);
  if(!shapes||snapshot.mittVersion>=18)return shapes;
  // The study has its own canvas coordinates. Add its defaults only when
  // opening an older save; every original mount keeps its existing artwork.
  const existing=new Set(shapes.map(s=>s.view));
  return shapes.concat(defaults.filter(s=>s.view.startsWith('first-base-fit-')&&!existing.has(s.view)));
}

function replaceMistakenLace(shapes,defaults,former,prefix){
  const found=shapes.find(s=>s.view===former.view&&s.cat===former.cat&&s.name===former.name);
  if(!found||found.hidden||JSON.stringify(found.pts)!==JSON.stringify(former.pts))return shapes;
  const rows=defaults.filter(s=>s.view===former.view&&s.cat==='stitching'&&s.name.startsWith(prefix));
  return shapes.filter(s=>s!==found).concat(rows);
}

function previousCrossWebShapes(snapshot,defaults){
  const shapes=previousFittedWebShapes(snapshot,defaults);
  if(!shapes||snapshot.mittVersion>=19)return shapes;
  const refitted=refitFirstMittGroups(shapes,defaults,originalCrossCrownGroups);
  return replaceMistakenLace(refitted,defaults,originalCrossPalmThread,'Web 2 · Stiksel ');
}

function previousCrossOutlineShapes(snapshot,defaults){
  const shapes=previousCrossWebShapes(snapshot,defaults);
  if(!shapes||snapshot.mittVersion>=20)return shapes;
  const refitted=refitFirstMittGroups(shapes,defaults,previousDorsalCrossOutline);
  return replaceMistakenLace(refitted,defaults,originalCornerLace,'Web 1 · hoeksteek ');
}

function previousCrossStitchShapes(snapshot,defaults){
  const shapes=previousCrossOutlineShapes(snapshot,defaults);
  if(!shapes||snapshot.mittVersion>=21)return shapes;
  const isStitch=shape=>shape.view==='peof535-cross-back'&&shape.cat==='stitching';
  const saved=shapes.filter(isStitch);
  if(!saved.some(shape=>!shape.hidden))return shapes;
  const ids=new Set(saved.map(shape=>shape.dash));
  return shapes.concat(defaults.filter(shape=>isStitch(shape)&&
    shape.name.startsWith('Web 2 · korte steek ')&&!ids.has(shape.dash)));
}

function previousCatcherFrontBindingShapes(snapshot,defaults){
  const shapes=previousCrossStitchShapes(snapshot,defaults);
  if(!shapes||snapshot.mittVersion>=23)return shapes;
  const fromRefit=snapshot.mittVersion===22;
  let refitted=refitFirstMittGroups(shapes,defaults,previousCatcherBindingGroups);
  if(fromRefit)refitted=refitFirstMittGroups(refitted,defaults,firstCatcherBindingRefit);
  const key=shape=>shape.view+'|'+shape.cat;
  const points=shape=>JSON.stringify(shape.pts);
  const matches=(a,b)=>!a.hidden&&a.name===b.name&&points(a)===points(b);
  const score=(saved,reference)=>{
    // Visibility and display names do not affect the shape or colour mask.
    const geometry=new Set(reference.map(points));
    return saved.filter(shape=>geometry.has(points(shape))).length;
  };
  const legacy=new Map();
  for(const id of Object.keys(previousCatcherBindingGroups)){
    const saved=shapes.filter(shape=>key(shape)===id);
    const fresh=defaults.filter(shape=>key(shape)===id);
    if(!saved.length||saved.length===fresh.length&&saved.every((shape,i)=>matches(shape,fresh[i])))continue;
    let baseline=21;
    if(fromRefit&&!saved.some(shape=>shape.legacyCatcherBinding===true||shape.legacyCatcherBinding===21)){
      // The first refit also auto-saved older edited groups as v22. Those
      // still contain their original points and must keep the v21 baseline.
      const first=originalContours(firstCatcherBindingRefit[id]);
      const old=originalContours(previousCatcherBindingGroups[id]);
      if(score(saved,first)>=score(saved,old))baseline=22;
    }
    saved.forEach(shape=>legacy.set(shape,baseline));
  }
  // Apply the authored delta to the new mask using the geometry the author saw.
  return refitted.map(shape=>legacy.has(shape)?{...shape,legacyCatcherBinding:legacy.get(shape)}:shape);
}

function catcherBindingHistory(id,version){
  const archives={22:firstCatcherBindingRefit,23:previousCatcherSideBinding,24:firstCatcherSideRefit};
  const archive=archives[version]??previousCatcherBindingGroups;
  return archive[id+'|binding'];
}

function mittShapesFromSave(snapshot,defaults){
  const shapes=previousCatcherFrontBindingShapes(snapshot,defaults);
  if(!shapes||snapshot.mittVersion>=29)return shapes;
  const addedViews=new Set(snapshot.mittVersion>=28?[]:['catcher-3300-palm']);
  if(!(snapshot.mittVersion>=27)){
    addedViews.add('catcher-3300-back');
    addedViews.add('catcher-3350-back');
  }
  if(!(snapshot.mittVersion>=26))addedViews.add('catcher-ii-thumb-photo');
  for(const shape of shapes)addedViews.delete(shape.view);
  const firstBasePanels=new Set(snapshot.mittVersion>=27?[]:['back1','back2','back3']);
  for(const shape of shapes)if(shape.view==='first-base-back')firstBasePanels.delete(shape.cat);
  const zproSides=new Set(['first-base-thumb|back1','first-base-thumb|back2','first-base-pinky|back3']);
  const group=shape=>shape.view+'|'+shape.cat;
  for(const shape of shapes)zproSides.delete(group(shape));
  const photoRows=defaults.filter(shape=>addedViews.has(shape.view)||
    (shape.view==='first-base-back'&&firstBasePanels.has(shape.cat))||zproSides.has(group(shape)));
  if(snapshot.mittVersion>=25)return photoRows.length?shapes.concat(photoRows):shapes;
  const fromSideRefit=snapshot.mittVersion===24;
  const key=shape=>shape.view+'|'+shape.cat;
  const isSideBinding=shape=>Object.hasOwn(previousCatcherSideBinding,key(shape));
  const modern=defaults.filter(isSideBinding);
  const former=new Set(shapes);
  const points=shape=>JSON.stringify([shape.view,shape.pts]);
  const current=new Set(modern.map(points));
  const history=fromSideRefit?firstCatcherSideRefit:previousCatcherSideBinding;
  const oldTips=new Set(shapes.filter(shape=>isSideBinding(shape)&&shape.legacyCatcherBinding===23)
    .map(shape=>shape.view));
  let rows=refitFirstMittGroups(shapes,defaults,history).map(shape=>{
    if(!former.has(shape)||!isSideBinding(shape)||current.has(points(shape)))return shape;
    const baseline=fromSideRefit&&!oldTips.has(shape.view)?24:23;
    return {...shape,legacyCatcherBinding:baseline};
  });
  for(const view of ['catcher-thumb','catcher-pinky']){
    const bies=rows.filter(shape=>shape.view===view&&isSideBinding(shape));
    const hasCurrent=bies.some(shape=>shape.legacyCatcherBinding!==23);
    const applies=fromSideRefit?bies.some(shape=>shape.legacyCatcherBinding===23):shapes.some(shape=>shape.view===view);
    // Keep authored versions of the old material layer while also exposing
    // the new photographed rim in the tracer.
    if(applies&&!hasCurrent)rows=rows.concat(modern.filter(shape=>shape.view===view));
  }
  const isPinkyWelt=shape=>shape.view==='catcher-pinky'&&shape.cat==='welting';
  const pinkyWelts=shapes.filter(isPinkyWelt);
  const newTips=!fromSideRefit&&pinkyWelts.length&&!pinkyWelts.some(shape=>shape.name.startsWith('Welting · uiteinde '))
    ?defaults.filter(shape=>isPinkyWelt(shape)&&shape.name.startsWith('Welting · uiteinde ')):[];
  return rows.concat(newTips,photoRows);
}
