// The first release shipped these two photographs with silhouette and openings only.
// Preserve hand-drawn work when adding the first material contours to older saves.
function mittShapesFromSave(snapshot,defaults) {
  if (!Array.isArray(snapshot?.shapes)) return null;
  if (snapshot.mittVersion >= 7) return snapshot.shapes;
  const edited = new Set(snapshot.shapes.map(s=>s.view+'|'+s.cat));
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
  return snapshot.shapes.concat(introduced);
}
