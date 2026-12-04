// The native cross has two leather layers. An edit reveals the next layer
// visible from this side, or daylight. Cream laces and the mitt shell are in front.
const WEB = 2, POST = 20;
const geometry = shape => JSON.stringify(shape.pts);

function changes(before, after, category, pieceKey, rasterize) {
  const initial = before.filter(shape => shape.cat === category);
  const updated = after.filter(shape => shape.cat === category);
  const originalKeys = new Set(initial.map(geometry));
  const kept = new Set(updated.map(geometry));
  const retained = new Set(initial.filter(shape => kept.has(geometry(shape))).map(shape => shape[pieceKey]));
  const removed = new Set(initial.map(shape => shape[pieceKey]).filter(id => id && !retained.has(id)));
  const added = updated.filter(shape => !originalKeys.has(geometry(shape)));
  if (!removed.size && !added.length) return null;
  return {removed, paint: added.length ? rasterize(added) : null};
}

export function editCrossLayers(before, after, side, owner, fields, posts, rails, rasterize) {
  const postEdit = changes(before, after, 'cross_post', 'crossPiece', rasterize);
  const railEdit = changes(before, after, 'web', 'railPiece', rasterize);
  if (!postEdit && !railEdit) return null;
  // 0 is an untouched pixel, 1 an edited pixel. tone is absolute only for the latter.
  const changed = new Uint8Array(owner.length), tone = new Uint8Array(owner.length);
  for (let j = 0; j < owner.length; j++) {
    const i = j * 4, original = fields[i];
    if (owner[j] !== original) continue;
    const post = posts[i + 2] & 127, rail = rails[i + 2] & 127;
    const removePost = postEdit?.removed.has(post), removeRail = railEdit?.removed.has(rail);
    const addPost = (posts[i + 2] & 128) && postEdit?.paint?.[i + 3] >= 128;
    const addRail = (rails[i + 2] & 128) && railEdit?.paint?.[i + 3] >= 128;
    if (!removePost && !removeRail && !addPost && !addRail) continue;
    const hasPost = addPost || (post && !removePost);
    const hasRail = addRail || (rail && !removeRail);
    let visible;
    if (hasPost && hasRail) visible = side === 'palm' ? WEB : POST;
    else if (hasPost) visible = POST;
    else if (hasRail) visible = WEB;
    else visible = rails[i] & 63; // Pocket or air below both layers.
    const softPostEdge = fields[i + 2] > 0 && fields[i + 2] < 255;
    const attachedTo = rails[i] & 192;
    const host = attachedTo === 64 ? WEB : attachedTo === 128 ? POST : original;
    if (visible === host && !(softPostEdge && (addPost || removePost))) continue;
    owner[j] = visible;
    changed[j] = 1;
    if (visible === POST) tone[j] = addPost ? (original === POST ? fields[i + 1] : 128) : rails[i + 1];
    else if (visible === WEB) tone[j] = addRail ? (original === WEB ? fields[i + 1] : 128) : (posts[i + 1] || fields[i + 1]);
    else tone[j] = rails[i + 1];
  }
  return {changed, tone};
}
