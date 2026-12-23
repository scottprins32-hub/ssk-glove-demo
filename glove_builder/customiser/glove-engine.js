import { fittedWebTint, readWebLayer } from './fitted-web.js';

export const THUMB_EMBROIDERY_BOUNDS = Object.freeze({ x: 521.498939, y: 542.282062, angle: -1.134464, width: 415.103495, height: 70.995806 });
// Shared compositing engine for the SSK glove configurator.
// Assets and palettes come from assets/glove-data.json, extracted verbatim
// from glove_builder/customiser/index.html in scottprins32-hub/ssk-glove-demo.

const gloveLoads = new Map();
const decodedImages = new Map();
const materialSurfaces = new WeakMap();
const materialColours = new Map();
// Starter cards and the main stage use the same immutable source pixels.
// Reuse identical material tints across renderers; bound retained RGBA memory.
const sharedTints = new WeakMap(), tintLRU = new Map();
let tintBytes = 0;
function rememberTint(variants, key, canvas) {
  variants.set(key, canvas);
  const bytes = canvas.width * canvas.height * 4;
  tintLRU.set(canvas, { variants, key, bytes }); tintBytes += bytes;
  while (tintBytes > 32_000_000 && tintLRU.size) {
    const [old, entry] = tintLRU.entries().next().value;
    tintLRU.delete(old); tintBytes -= entry.bytes;
    if (entry.variants.get(entry.key) === old) entry.variants.delete(entry.key);
  }
}
// These photographed side panels carry unusually coarse source grain. Smooth
// their normal leather while keeping full-resolution masks and separate trims.
const SMOOTH_SIDE_LEATHER = Object.freeze({
  blurScale: 3.5, darkDetail: .10, softDetail: .04, grainScale: .025
});
// Keep the pinky clean, with the same fine material grain used on the thumb.
// Two alpha-weighted passes soften photographic mottling while retaining broad
// folds; a small source contribution restores shallow creases. Masks stay sharp.
const CLEAN_PINKY_LEATHER = Object.freeze({
  blurScale: 5, blurPasses: 2, relief: 1.20,
  darkDetail: .10, softDetail: .04, grainScale: .30
});

// Palm inserts came from differently exposed photographs. Keep the relief
// around folds, but use one restrained light range for every web's leather.
const PALM_WEB_LEATHER = Object.freeze({
  midtone: 236, relief: .65, darkDetail: .42, softDetail: .12, grainScale: .20
});

// Scott's traced panels are flat tone plates: they carry the fold light but
// no surface. A fine grain, far below the fold relief, makes them read as
// leather when zoomed in without clouding a pale colour from a distance.
const TRACED_LEATHER_GRAIN = 12;

// Traced parts that are round in the hand, and how much they turn.
// A lace turns over a wider field than the thin piping along a finger. The
// light goes past full colour on purpose: that part is added as sheen, which
// is the only light a navy or black lace can show.
const TRACED_ROUND = Object.freeze({
  laces: { reach: 1, shade: 56, light: 66 }, pinky_loops: { reach: 1, shade: 56, light: 66 },
  thumb_loops: { reach: 1, shade: 56, light: 66 },
  welting: { reach: 0, shade: 34, light: 44 }, binding: { reach: 1, shade: 40, light: 44 }
});

// The rough back webs: the photograph's blotches are smoothed away over a
// wide field, the folds and stitch rows that give the web its shape stay.
const ROUGH_WEB_LEATHER = Object.freeze({
  blurScale: 4, blurPasses: 2, relief: 1.0, darkDetail: .22, softDetail: .06, grainScale: .30
});

const OTHER_PALM_WEB_LEATHER=Object.freeze({
  ...PALM_WEB_LEATHER, midtone:233, relief:.82, edgeRelief:8
});
// The same three webs on the palm: their photographed streaks are spread
// over a wider field, so a pale web is not striped.
const ROUGH_PALM_WEB_LEATHER=Object.freeze({
  ...OTHER_PALM_WEB_LEATHER, blurScale:6, blurPasses:2, relief:.5, darkDetail:.18, softDetail:.03
});
export function shadePalmWebEdges(tone,base,width,height,depth) {
  const radius=Math.max(1,Math.round(height/450));
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const j=y*width+x;if(!base[j*4+3])continue;let coverage=1;
    for(const [dx,dy] of [[-radius,0],[radius,0],[0,-radius],[0,radius]]){
      const xx=x+dx,yy=y+dy;
      coverage=Math.min(coverage,xx<0||xx>=width||yy<0||yy>=height?0:base[(yy*width+xx)*4+3]/255);
    }
    tone[j]=Math.max(0,tone[j]-depth*(1-coverage));
  }
}

// Carry the neighbouring palm's illumination across an inserted palm fold.
// The coarse field changes light only: no alpha, contours or thread pixels.
export function joinedPalmLighting(tone, base, box, reference, refBox, bounds) {
  const step=4, margin=64, [bx,by]=box, width=box[2]-bx;
  const x0=bx+bounds[0]-margin,y0=by+bounds[1]-margin;
  const w=Math.ceil((bounds[2]-bounds[0]+margin*2)/step)+1;
  const h=Math.ceil((bounds[3]-bounds[1]+margin*2)/step)+1;
  const field=new Float32Array(w*h),dist=new Float32Array(w*h).fill(Infinity);
  const rw=refBox[2]-refBox[0],rh=refBox[3]-refBox[1];let seeds=0;
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const rx=x0+x*step-refBox[0],ry=y0+y*step-refBox[1];let sum=0,n=0;
    for(let dy=-2;dy<=2;dy++)for(let dx=-2;dx<=2;dx++){
      const xx=rx+dx,yy=ry+dy;if(xx<0||yy<0||xx>=rw||yy>=rh)continue;
      const j=yy*rw+xx;if(reference.base[j*4+3]<245)continue;
      sum+=reference.tone[j];n++;
    }
    if(n>=20){const j=y*w+x;field[j]=sum/n;dist[j]=0;seeds++;}
  }
  if(!seeds)return false;
  const take=(j,k,cost)=>{if(dist[k]+cost<dist[j]){dist[j]=dist[k]+cost;field[j]=field[k];}};
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const j=y*w+x;if(x)take(j,j-1,1);if(y)take(j,j-w,1);
    if(x&&y)take(j,j-w-1,Math.SQRT2);if(x+1<w&&y)take(j,j-w+1,Math.SQRT2);
  }
  for(let y=h-1;y>=0;y--)for(let x=w-1;x>=0;x--){
    const j=y*w+x;if(x+1<w)take(j,j+1,1);if(y+1<h)take(j,j+w,1);
    if(x+1<w&&y+1<h)take(j,j+w+1,Math.SQRT2);if(x&&y+1<h)take(j,j+w-1,Math.SQRT2);
  }
  // Smooth the projected light, then interpolate at full native resolution.
  const smooth=new Float32Array(field.length);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    let sum=0,n=0;for(let yy=Math.max(0,y-3);yy<=Math.min(h-1,y+3);yy++)
      for(let xx=Math.max(0,x-3);xx<=Math.min(w-1,x+3);xx++){sum+=field[yy*w+xx];n++;}
    smooth[y*w+x]=sum/n;
  }
  const cw=bounds[2]-bounds[0],ch=bounds[3]-bounds[1],own=new Float32Array(cw*ch);
  for(let y=0;y<ch;y++)for(let x=0;x<cw;x++)own[y*cw+x]=tone[(y+bounds[1])*width+x+bounds[0]];
  for(let y=bounds[1];y<bounds[3];y++)for(let x=bounds[0];x<bounds[2];x++){
    const j=y*width+x;if(!base[j*4+3])continue;
    let local=0,weight=0;
    for(let yy=Math.max(bounds[1],y-2);yy<Math.min(bounds[3],y+3);yy++)
      for(let xx=Math.max(bounds[0],x-2);xx<Math.min(bounds[2],x+3);xx++){
        const a=base[(yy*width+xx)*4+3]/255;
        local+=own[(yy-bounds[1])*cw+xx-bounds[0]]*a;weight+=a;
      }
    const detail=tone[j]-local/weight;
    const fx=(bx+x-x0)/step,fy=(by+y-y0)/step,ix=Math.floor(fx),iy=Math.floor(fy),tx=fx-ix,ty=fy-iy;
    const a=smooth[iy*w+ix]*(1-tx)+smooth[iy*w+ix+1]*tx;
    const b=smooth[(iy+1)*w+ix]*(1-tx)+smooth[(iy+1)*w+ix+1]*tx;
    tone[j]=Math.max(0,Math.min(298,a*(1-ty)+b*ty+detail*.65));
  }
  return true;
}

// Raised thread: a clear core and a restrained contact edge, using only
// the existing stitch alpha. Source paths, gaps and ownership stay intact.
export function definePalmThread(rgba, rgb) {
  for(let i=0;i<rgba.length;i+=4){
    const a=rgba[i+3]/255;if(!a)continue;
    const light=.58+.42*Math.pow(a,.4);
    for(let k=0;k<3;k++)rgba[i+k]=Math.round(rgb[k]*light);
    rgba[i+3]=Math.round(255*Math.pow(a,.65));
  }
}

export const palmTopLaceFragment=(x,y)=>x>=0&&x<=605&&y>=0&&y<=365-272*x/605;

// Retain render dependencies, not superseded tracing/review exports. Metadata
// references (including aliases, web inserts and material sources) are followed
// recursively; each diffuse layer brings its highlight partner with it.
const FIRST_ASSETS = ['glove','_idmap','_hdLeather','_hdLace'];
// Traced embroidery carries the photograph's relief, and with it the
// photograph's grain: dark specks through every letter, which on white thread
// read as dirt. A 5x5 median over the letter's own pixels takes the specks
// and keeps the raised edges; the relief that is left is eased a little.
const smoothThread = new WeakMap();
function despeckled(img) {
  if (!img || !img.width) return img;
  const hit = smoothThread.get(img);
  if (hit) return hit;
  const w = img.width, h = img.height;
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(img, 0, 0);
  const px = g.getImageData(0, 0, w, h), d = px.data, src = new Uint8ClampedArray(d);
  const near = new Uint8Array(25);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4;
    if (!src[i + 3]) continue;
    let n = 0;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
      const yy = y + dy, xx = x + dx;
      if (yy < 0 || xx < 0 || yy >= h || xx >= w) continue;
      const j = (yy * w + xx) * 4;
      if (src[j + 3] >= 128) near[n++] = src[j];
    }
    if (!n) continue;
    const sorted = near.subarray(0, n).sort(), tone = 255 - (255 - sorted[n >> 1]) * .7;
    d[i] = d[i + 1] = d[i + 2] = tone;
  }
  g.putImageData(px, 0, 0);
  smoothThread.set(img, c);
  return c;
}
// The wordmark is satin stitch: rows of thread laid side by side across each
// letter, standing a little proud of the leather. The traced letters carry
// only the photograph's blotches, so their surface is laid here instead:
// fine thread rows, an edge that turns away into shade, and light on the
// side facing the lamp. The letter shapes are the tracing's, untouched.
const threadWork = new WeakMap();
function stitched(img) {
  if (!img || !img.width || typeof document === 'undefined') return img;
  const hit = threadWork.get(img);
  if (hit) return hit;
  const w = img.width, h = img.height, N = w * h;
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(img, 0, 0);
  const px = g.getImageData(0, 0, w, h), d = px.data, cover = new Float32Array(N);
  for (let i = 0; i < N; i++) cover[i] = d[i * 4 + 3] / 255;
  softBlur(cover, w, h, 2);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    if (!d[i * 4 + 3]) continue;
    if (cover[i] < .22) { d[i * 4 + 3] = 0; continue; }       // a stray fleck of the tracing, not a letter
    const edge = 1 - Math.min(1, Math.max(0, (cover[i] - .5) * 2.2));
    const lit = x > 0 && y > 0 && x < w - 1 && y < h - 1 ? cover[i + w + 1] - cover[i - w - 1] : 0;
    const row = Math.sin((y + x * .22) * (2 * Math.PI / 3.4));
    const tone = Math.max(150, Math.min(255, 240 + row * 9 - edge * edge * 50 + Math.max(-1, Math.min(1, lit * 3)) * 22));
    d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = tone;
  }
  g.putImageData(px, 0, 0);
  threadWork.set(img, c);
  return c;
}
// An estimated web, topmost part first, and the part whose colour each takes.
const ESTIMATE_PARTS = Object.freeze([['stitching', 'stitching'], ['laces', 'laces'], ['leather', 'web'], ['support', 'palm']]);
// Three webs on the back were cut out of photographs by hand and came out
// rough: a ragged outline, and leather that carries the photograph's blotches.
// Their outline is evened out here (spurs and notches of a pixel or two go,
// the shape stays) and their leather takes one calm light (ROUGH_WEB_LEATHER).
const ROUGH_BACK_WEBS = Object.freeze(['em-rocket', 'modified-trapeze', 'closed-diamond-net']);
const evenEdges = new WeakMap();
function cleanEdges(img, reach = 2, keep = false) {
  if (!img || !img.width || typeof document === 'undefined') return img;
  const hit = evenEdges.get(img)?.[reach + (keep ? 'k' : '')];
  if (hit) return hit;
  const w = img.width, h = img.height, N = w * h;
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(img, 0, 0);
  const px = g.getImageData(0, 0, w, h), d = px.data;
  const a = new Float32Array(N), tone = [new Float32Array(N), new Float32Array(N), new Float32Array(N)];
  for (let i = 0; i < N; i++) {
    const v = d[i * 4 + 3] / 255; a[i] = v;
    for (let k = 0; k < 3; k++) tone[k][i] = d[i * 4 + k] * v;
  }
  const solid = Float32Array.from(a);
  softBlur(a, w, h, reach); for (const t of tone) softBlur(t, w, h, reach);
  for (let i = 0; i < N; i++) {
    const even = Math.min(1, Math.max(0, (a[i] - .34) / .32));
    // a pixel that gains cover takes the colour of the leather around it
    if (solid[i] < .8 && a[i] > .01) for (let k = 0; k < 3; k++) d[i * 4 + k] = tone[k][i] / a[i];
    // keep: only fill the nicks, never take away what was drawn (no new gaps beside it)
    d[i * 4 + 3] = Math.round(255 * (keep ? Math.max(even, solid[i]) : even));
  }
  g.putImageData(px, 0, 0);
  evenEdges.set(img, { ...(evenEdges.get(img) || {}), [reach + (keep ? 'k' : '')]: c });
  return c;
}
// Where a web sits, windows and lacing included: the web leather's own shape
// closed over its openings and grown by a lace's width. A canvas, opaque there.
const webSpaces = new WeakMap();
function webFootprint(img) {
  const hit = webSpaces.get(img);
  if (hit) return hit;
  const w = img.width, h = img.height, N = w * h;
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(img, 0, 0);
  const px = g.getImageData(0, 0, w, h), a = new Float32Array(N);
  for (let i = 0; i < N; i++) a[i] = px.data[i * 4 + 3] >= 128 ? 1 : 0;
  softBlur(a, w, h, 16); for (let i = 0; i < N; i++) a[i] = a[i] > .03 ? 1 : 0;     // grow
  softBlur(a, w, h, 16); for (let i = 0; i < N; i++) a[i] = a[i] > .9 ? 1 : 0;      // and back: openings stay closed
  const reach = Float32Array.from(a);
  softBlur(a, w, h, 2);
  for (let i = 0; i < N; i++) { px.data[i * 4] = px.data[i * 4 + 1] = px.data[i * 4 + 2] = 255; px.data[i * 4 + 3] = Math.round(255 * Math.min(1, Math.max(0, (a[i] - .25) * 2))); }
  g.putImageData(px, 0, 0);
  // the lacing along the web's edge lies just outside its leather
  softBlur(reach, w, h, 9);
  const r = document.createElement('canvas'); r.width = w; r.height = h;
  const gr = r.getContext('2d'), rp = gr.createImageData(w, h);
  for (let i = 0; i < N; i++) rp.data[i * 4 + 3] = reach[i] > .04 ? 255 : 0;
  gr.putImageData(rp, 0, 0);
  c.reach = r;
  // The place itself is drawn as the web's outline with its bays filled: the
  // convex hull of the leather. It sits behind the glove, so where the hull
  // runs under the thumb or a finger it is simply covered.
  const pts = [];
  for (let y = 0; y < h; y += 2) {
    let x0 = -1, x1 = -1;
    for (let x = 0; x < w; x++) if (px.data[(y * w + x) * 4 + 3] >= 128) { if (x0 < 0) x0 = x; x1 = x; }
    if (x0 >= 0) pts.push([x0, y], [x1, y]);
  }
  pts.sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  const cross = (o, p, q) => (p[0] - o[0]) * (q[1] - o[1]) - (p[1] - o[1]) * (q[0] - o[0]);
  const half = list => { const out = []; for (const p of list) { while (out.length > 1 && cross(out[out.length - 2], out[out.length - 1], p) <= 0) out.pop(); out.push(p); } out.pop(); return out; };
  const hull = [...half(pts), ...half([...pts].reverse())];
  const place = document.createElement('canvas'); place.width = w; place.height = h;
  if (hull.length > 2) {
    const gp = place.getContext('2d'); gp.fillStyle = '#fff'; gp.lineJoin = 'round'; gp.lineWidth = 10; gp.strokeStyle = '#fff';
    gp.beginPath(); hull.forEach(([x, y], i) => i ? gp.lineTo(x, y) : gp.moveTo(x, y)); gp.closePath(); gp.fill(); gp.stroke();
  }
  c.place = place;
  webSpaces.set(img, c);
  return c;
}
// A soft blur of one float plane, in place: three box passes each way. Plain
// arithmetic, so it gives the same result in every browser (canvas filters
// do not exist in all of them).
function softBlur(a, w, h, R) {
  const b = new Float32Array(a.length);
  const run = (src, dst, step, len, lines, stride) => {
    for (let l = 0; l < lines; l++) {
      let sum = 0; const o = l * stride;
      for (let k = -R; k <= R; k++) sum += src[o + Math.min(len - 1, Math.max(0, k)) * step];
      for (let k = 0; k < len; k++) {
        dst[o + k * step] = sum / (2 * R + 1);
        sum += src[o + Math.min(len - 1, k + R + 1) * step] - src[o + Math.max(0, k - R) * step];
      }
    }
  };
  for (let pass = 0; pass < 3; pass++) { run(a, b, 1, w, h, w); run(b, a, w, h, w, 1); }
  return a;
}
function assetDependencies(DATA, values, fixed = [], skip = []) {
  const keys = new Set();
  const take = name => {
    if (typeof name !== 'string' || !DATA.assets[name] || keys.has(name)) return;
    keys.add(name); take(name + '_hi');
    walk(DATA.materialSources?.[name]);
    walk(DATA.materialResponse?.[name]);
  };
  const walk = value => {
    if (typeof value === 'string') take(value);
    else if (Array.isArray(value)) value.forEach(walk);
    else if (value && typeof value === 'object') for (const [key, child] of Object.entries(value)) {
      if (key !== 'bbox' && !skip.includes(key)) walk(child);
    }
  };
  values.forEach(walk); fixed.forEach(take);
  return [...FIRST_ASSETS.filter(key => keys.has(key)), ...[...keys].filter(key => !FIRST_ASSETS.includes(key))];
}
export function renderAssets(DATA, baseOnly = false) {
  const values = Object.entries(DATA).filter(([key]) =>
    !['assets','bbox','source','presets','palettes','materialSources','materialResponse'].includes(key) && !key.startsWith('user')
    && !(baseOnly && ['webs','palmWebs','thumbWebEstimates','fittedWebs','_snakeLeather'].includes(key))).map(([, value]) => value);
  const badges = new Set((DATA.bullets || []).map(b => b.asset).filter(Boolean));
  return assetDependencies(DATA, values, [...FIRST_ASSETS, ...(baseOnly ? [] : ['_snakeLeather']),
    'marks','pad','hood','bullet_logo','bullet_logo_tb','edge_gold','edge_silver','edge_gunmetal',
    'laces_web','laces_knot','stitching_web','welt_index','web_cut','knot_cut',
    'approved_h_common_cut','approved_h_cut','approved_h_openings','native_h_openings',
    'standard_remnants','master_pinky_openings','binding_thread_detail','thumb_circle_art'],
    // the traced body without the H-web is only needed once another web is chosen
    baseOnly ? ['swapAssets'] : []).filter(key => !baseOnly || !badges.has(key));   // the chosen badge loads with the selection
}
function selectionAssets(DATA, web, snake, palmManifest) {
  const palm = palmManifest?.entries?.[web];
  return assetDependencies(DATA, [DATA.fittedWebs?.[web], DATA.webs?.[web], DATA.webs?.[web] ? DATA.nativeBackTrace?.swapAssets : null,
    DATA.thumbWebEstimates?.entries?.[web], DATA.thumbWebEstimates?.entries?.[web] ? DATA.thumbWebEstimates.hWebTies : null, ...(palm
    ? [palm, palmManifest.footprint, palmManifest.protected] : [])], snake ? ['_snakeLeather'] : []);
}
// Build-time hashes change cache keys without changing metadata or image bytes.
// Offline data URLs and external catalogue links keep their original source.
export function assetURL(src) {
  if (typeof src !== 'string' || /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(src)) return src;
  const hash = window.__SSK_ASSET_VERSIONS__?.[src];
  let url = hash ? src + (src.includes('?') ? '&' : '?') + 'v=' + encodeURIComponent(hash) : src;
  const nonce = window.__SSK_PERF__?.nonce;
  if (nonce) url += (url.includes('?') ? '&' : '?') + 'bench=' + encodeURIComponent(nonce);
  return url;
}
// The central file store (scripts/host_artwork.py) keeps each file under its
// content hash and its own path. The copy of this site on GitHub Pages serves
// the same path, so it stands in when the store does not answer.
const STORE = /^https:\/\/(?:ssk-assets\.b-cdn\.net|assets\.sskeurope\.com)\/handschoen\/[0-9a-f]{16}\//;
export const backupURL = src => STORE.test(src) ? src.replace(STORE, 'https://scottprins32-hub.github.io/ssk-glove-demo/') : null;
const imagePacks = new Map();
async function packedBytes(source, priority = 'auto') {
  const entry = window.__SSK_IMAGE_PACKS__?.[source];
  if (!entry) return null;
  const url = assetURL(entry.pack);
  let pending = imagePacks.get(url);
  if (!pending) {
    pending = fetch(url, {priority}).then(response => {
      if (!response.ok) throw new Error('Image package could not be loaded');
      return response.arrayBuffer();
    });
    imagePacks.set(url, pending);
    pending.catch(() => imagePacks.delete(url));
  }
  const data = await pending;
  if (!Number.isSafeInteger(entry.offset) || !Number.isSafeInteger(entry.length)
      || entry.offset < 0 || entry.length <= 0 || entry.offset + entry.length > data.byteLength)
    throw new Error('Invalid image package boundary');
  return { bytes: data.slice(entry.offset,entry.offset+entry.length), type: entry.type };
}
async function packedImage(source, priority = 'auto') {
  const part = await packedBytes(source, priority);
  return part && URL.createObjectURL(new Blob([part.bytes],{type:part.type}));
}
// The exact file behind an asset. A host may recompress a picture it serves as
// a picture (Base44's does, once it is in its cache), and a hash of those bytes
// can never match. A package is not a picture, so its bytes arrive untouched.
async function originalBytes(source) {
  const part = await packedBytes(source).catch(() => null);
  if (part) return part.bytes;
  let response = await fetch(assetURL(source)).catch(() => null);
  if (!response?.ok && backupURL(source)) response = await fetch(backupURL(source)).catch(() => null);
  if (!response?.ok) throw new Error('Image could not be loaded');
  return response.arrayBuffer();
}
function decodeImage(source, priority = 'auto') {
  const src = assetURL(source);
  if (!decodedImages.has(src)) decodedImages.set(src, new Promise((resolve, reject) => {
    let backup = backupURL(source);
    const start = packed => {
    const im = new Image(); im.fetchPriority = priority;
    // Hosted artwork must remain exportable from the glove canvas.
    if (/^https?:\/\//i.test(src)) im.crossOrigin = 'anonymous';
    const release = () => { if (packed) URL.revokeObjectURL(packed); };
    im.onload = () => { release(); resolve(im); };
    im.onerror = () => {
      if (packed) { release(); packed = null; im.src = src; }
      else if (backup) { im.src = backup; backup = null; }
      else { decodedImages.delete(src); reject(new Error('Image could not be loaded')); }
    };
    im.src = packed || src;
    };
    if (window.__SSK_IMAGE_PACKS__?.[source]) packedImage(source, priority).then(start, () => start(null));
    else start(null);
  }));
  return decodedImages.get(src);
}

export function preloadImages(sources) { return Promise.all(sources.filter(Boolean).map(src=>decodeImage(src))); }

// Catalogue pictures use the same exact-byte packages as the renderer. Keep
// each DOM image independent; moving a shared Image would remove another card.
export function setImageSource(image,source) {
  const original=assetURL(source);
  if(!window.__SSK_IMAGE_PACKS__?.[source]) { image.src=original; return; }
  image.loading='eager';
  packedImage(source).then(url=>{
    if(!image.isConnected) { URL.revokeObjectURL(url); return; }
    const release=()=>{
      URL.revokeObjectURL(url);
      image.removeEventListener('load',release); image.removeEventListener('error',fallback);
    };
    const fallback=()=>{release();image.src=original;};
    image.addEventListener('load',release,{once:true});
    image.addEventListener('error',fallback,{once:true}); image.src=url;
  },()=>{if(image.isConnected) image.src=original;});
}

// Keep successful metadata and share requests in flight, but let a failed
// request be retried. A temporary outage must not remove an angle forever.
function viewMetadata(name) {
  const key = name === 'back' ? 'glove' : name;
  let pending;
  return () => pending || (pending = (async () => {
    const inlined = window['__' + key.toUpperCase() + '_DATA__'];
    if (inlined) return structuredClone(inlined);
    const response = await fetch(assetURL('assets/' + key + '-data.json'));
    if (!response.ok) throw new Error('Glove data could not be loaded');
    return response.json();
  })().catch(error => { pending = null; throw error; }));
}

export function loadGlove({ progressive = false, initialView = 'back' } = {}) {
  const mode = progressive ? 'progressive|' + initialView : 'complete';
  if (gloveLoads.has(mode)) return gloveLoads.get(mode);
  const pending = (async () => {
    const names = ['back','palm','thumb','pinky'];
    // Start metadata requests together, but never put an optional side's
    // metadata on the critical path of the back view.
    const metadata = names.map(viewMetadata);
    // Optional prefetch failures are handled here; load() exposes a retryable
    // error when that angle is actually requested.
    metadata.forEach(load => { load().catch(() => {}); });
    const backData = await metadata[0](), views = {};
    for (let i = 0; i < names.length; i++) {
      const v = { DATA: i === 0 ? backData : { w:backData.w, h:backData.h,
        zones:[], fieldsShown:[], fieldsNotShown:[], palettes:backData.palettes },
        imgs:{}, idData:null, ready:false, assetErrors:{} };
      let loading;
      let palmManifest;
      const selections = new Map();
      const loadAssets = async (keys, priority = 'auto') => {
        // Explicit selections share in-flight decodes with the base and previews.
        const parallelImages = 96;
        let next = 0;
        await Promise.all(Array.from({length: Math.min(parallelImages, keys.length)}, async () => {
          while (next < keys.length) {
            const key = keys[next++];
            if (v.imgs[key]) continue;
            try {
              v.imgs[key] = await decodeImage(v.DATA.assets[key], priority);
              delete v.assetErrors[key];
            } catch (error) { v.assetErrors[key] = error; }
          }
        }));
      };
      // Pending means the web can be requested, never that it may be drawn.
      // Its compiled contract and every selected asset still have to verify.
      v.hasPendingSelection = web => !!palmManifest?.entries?.[web]
        && !!PALM_P3.webs[web] && !v.DATA.palmWebs?.entries?.[web];
      const selectedKeys = (web, snake, bullet) => [...new Set([...selectionAssets(v.DATA, web, snake, palmManifest), ...assetDependencies(v.DATA, [v.DATA.bullets?.[bullet]?.asset])])];
      v.selectionReady = (web, snake = false, bullet = null) => v.ready
        && !v.hasPendingSelection(web)
        && selectedKeys(web, snake, bullet).every(key => !!v.imgs[key]);
      v.loadSelection = (web, snake = false, bullet = null) => {
        const key = JSON.stringify([web || null, !!snake, bullet]);
        if (selections.has(key)) return selections.get(key);
        const pending = (async () => {
          await v.load();
          const keys = selectedKeys(web, snake, bullet);
          await loadAssets(keys);
          if (keys.some(key => !v.imgs[key])) throw new Error('Selected option could not be loaded');
          if (palmManifest?.entries?.[web]) {
            await verifyPalmWebs(v, { manifest: palmManifest, web });
            if (!v.DATA.palmWebs?.entries?.[web]) throw new Error('Selected palm web could not be verified');
          }
          return v;
        })();
        selections.set(key, pending);
        pending.finally(() => selections.delete(key)).catch(() => {});
        return pending;
      };
      v.load = ({priority = 'auto'} = {}) => loading || (loading = (async () => {
        v.error = null;
        const DATA = await metadata[i]();
        DATA.palettes = backData.palettes; v.DATA = DATA;
        const deferredPalm = progressive && names[i] === 'palm';
        if (deferredPalm) { palmManifest ||= DATA.palmWebs; DATA.palmWebs = null; }
        // Native palm viewing needs no alternate insert or hash-bank download.
        // The complete API still eagerly verifies all available palm inserts.
        await loadAssets(renderAssets(DATA, progressive), priority);
        const core = ['glove','_idmap', ...DATA.zones.map(z => z.id),
          ...assetDependencies(DATA, [DATA.surfaceDetails, DATA.nativeHContour?.materialResponse]),
          ...Object.values(DATA.nativeHContour?.assets || {}),
          ...Object.values(DATA.nativePalmTrace?.assets || {}),
          ...Object.values(DATA.nativeBackTrace?.assets || {}), ...Object.values(DATA.nativePinkyTrace?.assets || {}), DATA.nativePinkyTrace?.idmapLHT, DATA.nativePinkyTrace?.embroideryLHT, DATA.nativeBackTrace?.idmapLHT, DATA.nativeBackTrace?.embroideryLHT, ...Object.values(DATA.nativeBackTrace?.leftyRingHeals||{}), ...Object.values(DATA.nativePinkyTrace?.leftyRingHeals||{})];
        if (core.some(key => DATA.assets[key] && !v.imgs[key])) throw new Error('Glove body could not be loaded: '+core.filter(key=>DATA.assets[key]&&!v.imgs[key]).join(', '));
        const ic = document.createElement('canvas'); ic.width = DATA.w; ic.height = DATA.h;
        const g = ic.getContext('2d', { willReadFrequently: true });
        g.drawImage(v.imgs._idmap, 0, 0);
        v.idData = g.getImageData(0, 0, DATA.w, DATA.h).data;
        if (names[i] === 'palm' && !deferredPalm) await verifyPalmWebs(v);
        v.ready = true; v.error = null;
        return v;
      })().catch(error => { loading = null; v.error = error; throw error; }));
      views[names[i]] = v;
    }
    await Promise.all((progressive ? [...new Set(['back', initialView])] : names)
      .map(name => views[name]?.load().catch(error => {
        if (name === 'back') throw error;
      })));
    return { ...views.back, views };
  })();
  gloveLoads.set(mode, pending);
  pending.catch(() => gloveLoads.delete(mode));
  return pending;
}

// PALM-P2 (outputs/2d-finish-plan/CONTRACT-PALM-P2.json): the six PALM-P1
// estimated web inserts plus the two reviewed I-web estimates, on the
// photographed palm. Nothing in palmWebs is trusted: the
// contract SHA, the mask and layer SHA-256s, each web's manifest/source/review
// pins (the I webs have their own review) and the role→zone map are compiled
// in below from the contract, and the
// JSON only has to agree with them. The bytes actually fetched are hashed
// against these pins, never against the JSON's own sha256. A bad contract,
// mask, role map, view or size takes every web out; a bad entry takes its web
// out. The masks are root's greyscale files, so luminance becomes alpha here
// and nowhere else.
const P1_REVIEW = '93acc944140f730716dccb2f3a27885bd07d68fd51ec7def140c923e35a74489';
const I_REVIEW = '2e8d7c4f524f9af62759e29ce9bc7e376d044cf763a820ea5ba12cf456d0e95e';
const PALM_P3 = {
  contract: '58041d2eb94edd6be7299a4668f08d32178409c6d5446757835af4485e9daeb7',
  footprint: 'ac2530572536613413ed62dfe76193f73970a8c2d466f9ef8cae97d9da78ccfd',
  protected: '8bc0dd8a99bf55fd0040efe12227429f724d97560ec665ac19b0dce71b210004',
  roles: { leather: ['web', 2, 'leather'], laces: ['laces', 7, 'lace'], stitching: ['stitching', 8, 'stitching'] },
  // web: [manifest, source, review evidence, leather, laces, stitching]
  webs: {
    smlee: ['f60af8605645206776fc239169c5eb9330bc84f1b2d6f467a6afa0f7fa9889d9', 'ee1a6cd156921a46c2fc932ab7bee5b4f3508aa34f6a19c796a94d18e2e1d58e', P1_REVIEW,
      'd767b08c4f76925a83c2b019df92ad79e19683b850033df915fe5b8171bf9b13', '3bd7c4628ecf91b83f9e31a335a9dd5ae76cd5c13bb91f2f015e0274a9fe080c', '3489f4a59af150e244cb0613b83c00b6fe5dd248f619fd79381b754d0677a4c4'],
    smk: ['0e1ef566fbd2b824322b2f08a1851b116713113995fc2346c98868c1885a51dc', 'f7414dd5a2138f035b501c2979d4b7a5eac55ae89904424d309c37da7d89ff1d', P1_REVIEW,
      '518f55bab9fe717bb671701b584f518939c1c71726f6db9da9178040645218fe', '3bd7c4628ecf91b83f9e31a335a9dd5ae76cd5c13bb91f2f015e0274a9fe080c', 'df5d24be00087683129dc03a151a595bd74821594da585a62d6a65f542334a65'],
    'em-rocket': ['d4da5aa85c51160c22ddeb5066ff89e0326bd5742c7293cb1368ea08f49060eb', 'ddc2239dc737b7f4593a048d1f7c72432da07e09eab025cbf273f667bd3a5082', P1_REVIEW,
      'feb6af7ff7bd56354dcdfbfa15ebd75b1a8f4265e97a2eb84a51f0ab3009f35b', '1e6979bb1972947bb5f1b85e1ae35aeb9cbbb9ae6f66171fb7ba3f526f523075', '527a7a19bc57eb0497187497670ed6e08df2291dceb15ebe90d2afd06707ce3a'],
    'closed-diamond-net': ['21f16b8ae459a53978353f3e499c67f320f8e91c1e6dfacefdc8b6a2cb37ae21', 'a79ad42540f26e554c7a8a1c0e23e312d872bd31b8d40c19ac70212718272764', P1_REVIEW,
      'e23455b1e110365018bcb61ac583cb2d5e466997d20245879a874a725bc57319', '7002cd343e9620b65ac6aa2f0185fb803a3463db5ee8c9f060e08fcc19166940', 'cbde9fe2f35935d518cb5134bac84c7178439c0f9b0ccdc8fe14a95ca02a393f'],
    'modified-trapeze': ['bb9959f42b72cea8b9a234d4b9a6b89490bb88051a025e8887647e9dc0a9823c', '3a66480b16270f95791d288de6eee981b1123479264392045fba5dcd504b9407', P1_REVIEW,
      '85aa5a1109a7d1683529ec1b828c995668c75f3057c9c0809413abba5e0d5456', '470175ac781e3bf041d505f74f11ba7cf32358f6014dfaf5c59a9609c17dedcb', 'd76c4c42aae0a99097cdfa1669f92a42fed8ceadd4d317b1431cc5562807113c'],
    trapeze: ['e6067a0071dfc15e364f924b36c0b791b98bdcdb4a9ccd0c140e11dfa30f3699', '734e29aa47e6be73341f67d19463ca2362dc11fd9a4a7f6a30adf54ca6398225', P1_REVIEW,
      '5ec509373453d36945e8b99cd68cffc99f14f491aeff60ce2276dc3cc0b5d8b6', '1f8ebb5f8f0cd59079842ae8d4e0b2d15db79743f60f1ed6e9bc5c4d5af8ab39', '48bbaef61ddca0454e8ffe8eb56a9f5dadc7679d369ba1c594a2a8f5aeedc7a5'],
    'standard-i': ["142bb7d7460a185b313ebb828c462e0c7131d19ddc038d94a73dd58bd83d6ab5","d79decf75aab9c215d43a061ef91aa2d66c71e674c08aa6793861da8bdfb5707","d72b82528dc4d3c172c64d5225b6b07cc71ab69e2e024a1c0d63324ae9c812a1","165db51c60f30c2b642bda357d702fe9570f07782f9b64f24fb3ba257d1613bf","c3b02db336374a649340c70141ff68b74eb9bb2dfe2bded9a2205fa16fa8a3d8","29bc5e7f299f6e6fe88bee407afaa36e658a4738dfd6d82e8a063866feef5e7e","9df277dda0e3cbf701ec07148273d2d800fe6a4e695608b6b1a78c92f2bf3381"],
    'spiral-i': ["03d57b94f7003ced4436d01542031df331dfc6a0ed906d7364570a79271a5f02","0392b4fbf14124048e3391debdd91f0b038b1f97a32777e0f09f1c04205f6e7a","d72b82528dc4d3c172c64d5225b6b07cc71ab69e2e024a1c0d63324ae9c812a1","91db7ffa2588c2c87b6a66f0ff736f95f663f23ba9b47fa2a68998ebba5b7a52","cd0a5a63e7f5936b8aa8a453009500a0474c1e5d90b7c62ecc42b65955897d67","805ff52e851e0c57faed9c51399b52c1330c536cfff45e0d4ff37b4e8e35b1e5","0cc1bf3e7de14a3483b3ae5a9ca5d04bf9b7ff60623492fed7f6a442b0b20395"],
  },
};
async function verifyPalmWebs(v, { manifest = v.DATA.palmWebs, web: selectedWeb = null } = {}) {
  const P = manifest;
  if (!P) return;
  if (!selectedWeb) v.DATA.palmWebs = null;
  const { DATA, imgs } = v, W = DATA.w, H = DATA.h, T = PALM_P3;
  const same = (a, b) => JSON.stringify(Object.keys(a || {}).sort()) === JSON.stringify(Object.keys(b).sort());
  if (P.view !== 'palm' || P.contract?.revision !== 'PALM-P3' || P.contract?.sha256 !== T.contract
      || P.dimensions?.[0] !== W || P.dimensions?.[1] !== H || W !== 1534 || H !== 1400 || !crypto?.subtle) return;
  if (!same(P.roles, T.roles)) return;
  for (const [role, [id, n, group]] of Object.entries(T.roles)) {
    if (P.roles[role] !== id) return;
    const z = DATA.zones.filter(z => z.n === n);
    if (z.length !== 1 || z[0].id !== id || z[0].group !== group
        || DATA.zones.filter(z => z.id === id).length !== 1) return;
  }
  // The bytes behind an asset key, hashed once per URL.
  const hashes = v.palmHashes || (v.palmHashes = new Map());
  const ok = async (part, want) => {
    if (!part || typeof part.asset !== 'string' || part.sha256 !== want) return false;
    // tinted() places the layer by its box. Every reviewed PALM-P2 layer is
    // full-frame, so the box must be exactly [0, 0, W, H]: a shifted,
    // cropped or empty box would move or erase a verified layer.
    const box = DATA.bbox?.[part.asset];
    if (!Array.isArray(box) || box.length !== 4
        || ![0, 0, W, H].every((n, i) => Object.is(box[i], n))) return false;
    const im = imgs[part.asset], url = DATA.assets[part.asset];
    if (!im || typeof url !== 'string' || im.naturalWidth !== W || im.naturalHeight !== H) return false;
    if (!hashes.has(url)) hashes.set(url, (async () => {
      try {
        const buf = await originalBytes(url);
        return [...new Uint8Array(await crypto.subtle.digest('SHA-256', buf))]
          .map(b => b.toString(16).padStart(2, '0')).join('');
      } catch { return null; }
    })());
    const valid = (await hashes.get(url)) === want;
    if (!valid) hashes.delete(url); // a transient failure remains retryable
    return valid;
  };
  if (!(await ok(P.footprint, T.footprint)) || !(await ok(P.protected, T.protected))) return;
  for (const m of [P.footprint, P.protected]) {
    if (imgs[m.asset + '#alpha']) continue;
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(imgs[m.asset], 0, 0);
    const d = g.getImageData(0, 0, W, H);
    for (let i = 0; i < d.data.length; i += 4) {
      const a = Math.round(d.data[i] * d.data[i + 3] / 255);
      d.data[i] = d.data[i + 1] = d.data[i + 2] = 255; d.data[i + 3] = a;
    }
    g.putImageData(d, 0, 0);
    imgs[m.asset + '#alpha'] = c;
  }
  const entries = {};
  for (const [web, [manifest, source, evidence, ...layers]] of Object.entries(T.webs)) {
    if (selectedWeb && web !== selectedWeb) continue;
    const e = P.entries?.[web];
    if (!e || e.status !== 'estimated' || e.manifestSHA256 !== manifest || e.sourceSHA256 !== source
        || e.assetReview?.verdict !== 'PASS' || e.assetReview?.evidenceSHA256 !== evidence
        || !same(e.parts, T.roles)) continue;
    const roles = Object.keys(T.roles);
    if (!(await Promise.all(roles.map((k, i) => ok(e.parts[k], layers[i])))).every(Boolean)) continue;
    // Only a compiled, reviewed fourth layer may extend the continuous palm
    // beneath an I-web. Arbitrary metadata cannot introduce a new role.
    const supportHash = layers[3];
    if (supportHash) {
      const palms = DATA.zones.filter(z => z.id === 'palm' || z.n === 1);
      if (palms.length !== 1 || palms[0].id !== 'palm' || palms[0].n !== 1
          || palms[0].group !== 'leather' || !(await ok(e.palmSupport, supportHash))) continue;
    } else if (e.palmSupport) continue;
    entries[web] = { status: 'estimated', manifestSHA256: manifest, sourceSHA256: source,
      assetReview: { verdict: 'PASS', scope: e.assetReview.scope, evidenceSHA256: evidence },
      ...(supportHash ? { palmSupport: { asset: e.palmSupport.asset, sha256: supportHash } } : {}),
      parts: Object.fromEntries(roles.map((k, i) => [k, { asset: e.parts[k].asset, sha256: layers[i] }])) };
  }
  v.DATA.palmWebs = { ...P, contract: { ...P.contract, sha256: T.contract },
    roles: Object.fromEntries(Object.entries(T.roles).map(([k, [id]]) => [k, id])),
    footprint: { asset: P.footprint.asset, sha256: T.footprint },
    protected: { asset: P.protected.asset, sha256: T.protected },
    entries: { ...(selectedWeb ? v.DATA.palmWebs?.entries : {}), ...entries } };
}

export function shade(hx, f) {
  const n = parseInt(hx.slice(1), 16);
  let r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  const t = f > 0 ? 255 : 0, k = Math.abs(f);
  r = Math.round(r + (t - r) * k); g = Math.round(g + (t - g) * k);
  b = Math.round(b + (t - b) * k);
  return `rgb(${r},${g},${b})`;
}

// Per-zone, per-colour tinted layers are cached at the layer's bounding box,
// so changing one colour re-tints one small rectangle instead of the whole
// 929x1100 stack. A redraw is then ~18 drawImage calls.
export class GloveRenderer {
  constructor(bundle) {
    this.views = bundle.views || { back: bundle };
    this.view = 'back';
    this.DATA = bundle.DATA;
    this.imgs = bundle.imgs;
    this.idData = bundle.idData;
    this.cache = new Map();
    this.order = [];
    this.ownerMaps = new Map();
    this.maskedPadLayers = new WeakMap();
    this.fittedPalms = new WeakMap();
    this.formShades = new Map();
    this.outsideLayers = new WeakMap();
    this.webPlaces = new WeakMap();
    this.materialCache = materialSurfaces;
    this.off = document.createElement('canvas');
    this.off.width = this.DATA.w; this.off.height = this.DATA.h;
    this.octx = this.off.getContext('2d');
  }

  drawCached(ctx,state,bullet,highlight,flag,mirror,frames,key) {
    this.syncNativeHContour();
    // Picking depends on the configuration, even when the pixels are reused.
    this._drawn=[bullet,flag];
    const hit=!highlight && frames.get(key);
    if(hit) {
      ctx.setTransform(1,0,0,1,0,0); ctx.clearRect(0,0,this.DATA.w,this.DATA.h);
      ctx.drawImage(hit,0,0); return hit;
    }
    this.draw(ctx,state,bullet,highlight,flag,mirror);
    if(highlight) return null;
    const image=document.createElement('canvas');image.width=this.DATA.w;image.height=this.DATA.h;
    image.getContext('2d').drawImage(ctx.canvas,0,0); frames.put(key,image);
    return image;
  }

  // Which side of the glove is being drawn. The tint cache is keyed by zone
  // id and colour, and four ids — palm, web, binding, laces — exist on both
  // views with different pixels behind them, so it has to go.
  // Material selection is independent from colour and cannot target small
  // trims, web leather or the palm fold. Values are render-zone ids.
  setMaterials(input = {}) {
    const allowed = ['back1','back2','back3','back4','back5','back6','back7','back8','back9','back78','belt'];
    const next = Object.fromEntries(allowed.filter(k=>input[k]==='snakeskin').map(k=>[k,'snakeskin']));
    const key=JSON.stringify(next);
    if(key===this.materialSelectionKey)return;
    this.materialSelectionKey=key;this.materials=next;
    this.cache.clear();this.order=[];
  }

  setView(name) {
    const v = this.views[name];
    if (!v || name === this.view) return !!v;
    this.view = name;
    this.DATA = v.DATA; this.imgs = v.imgs; this.idData = v.idData;
    this.nativeContourKey = null; // setView restored the base assets; reselect aliases on draw/pick.
    this.cache.clear(); this.order = [];
    this.off.width = this.DATA.w; this.off.height = this.DATA.h;
    return true;
  }

  // Palm body ownership always follows the saved traces. Web inserts replace
  // only their registered footprint; the selected web never changes body ownership.
  // Back/thumb retain their native-H-specific contours.
  syncNativeHContour() {
    const base = this.views[this.view];
    const fitted = base.DATA.fittedWebs?.[this.web];
    const def = this.view === 'back' ? base.DATA.nativeBackTrace : this.view === 'palm' ? base.DATA.nativePalmTrace : this.view === 'pinky' ? base.DATA.nativePinkyTrace : base.DATA.nativeHContour;
    // The back keeps its traced body under every web: with another web chosen
    // the body's own lacing and thread stay (swapAssets, the traced layers
    // without the H-web's) and that web's insert goes on as it always did.
    const swapBody = !!def?.swapAssets && this.view==='back' && !!this.web && !!base.DATA.webs?.[this.web]
      && Object.values(def.swapAssets).every(asset => !!base.imgs[asset]);
    // The thumb side has a picture of the H-web only. With another web chosen
    // the traced body is still this glove in its chosen colours, so it is drawn
    // with the web left out — never the H-web standing in for it.
    const webBlank = this.view==='thumb' && def?.revision==='SCOTT-BACK-PALM-R03' && !!def.assets?.web && !fitted && (!!this.web || this.webMarked);
    const active = def && (['pinky','palm'].includes(this.view) || swapBody || webBlank || (['back','thumb'].includes(this.view) && (fitted || !this.web && !this.webMarked)));
    const photoBody=active && this.view==='palm' && !!this.web && !fitted;
    const key = this.view + '|' + (active ? def.revision : 'base')+'|'+photoBody+'|'+swapBody+'|'+webBlank;
    const newTexture = active && this.nativeContourBundle?.imgs._snakeLeather !== base.imgs._snakeLeather;
    // The bundle copies the view's image table. Assets that arrive later (a
    // wrist badge, a flag) must reach the copy too, or the badge is drawn
    // from its stand-in: rebuild whenever the table has grown.
    const loaded = Object.keys(base.imgs).length;
    const grown = active && !!this.nativeContourBundle && this.nativeContourBundle.base === base && this.nativeContourBundle.loaded !== loaded;
    if (this.nativeContourKey === key && !newTexture && !grown) return;
    this.DATA = base.DATA; this.imgs = base.imgs; this.idData = base.idData;
    if (active) {
      if (!this.nativeContourBundle || this.nativeContourBundle.base !== base || newTexture || grown || this.nativeContourBundle.photoBody!==photoBody || this.nativeContourBundle.swapBody!==swapBody || this.nativeContourBundle.webBlank!==webBlank) {
        const imgs = { ...base.imgs };
        for (const [zone, asset] of Object.entries(def.assets)) { imgs[zone] = base.imgs[asset]; if (def.revision === 'SCOTT-BACK-PALM-R03') delete imgs[zone+'_hi']; }
        if (def.revision === 'SCOTT-BACK-PALM-R03') for (const z of base.DATA.zones) if (!def.assets[z.id]) delete imgs[z.id];
        if (def.revision === 'SCOTT-BACK-PALM-R03') for (const key of ['native_h_openings','binding_thread_detail','master_pinky_openings','laces_web','laces_knot','stitching_web']) delete imgs[key];
        if (swapBody) for (const [zone, asset] of Object.entries(def.swapAssets)) imgs[zone] = base.imgs[asset];
        // the traced lacing on the pinky side is ragged round its knots: even its outline
        if (def.revision === 'SCOTT-BACK-PALM-R03' && this.view === 'pinky')
          for (const zone of ['laces', 'pinky_loops']) if (imgs[zone]) imgs[zone] = cleanEdges(imgs[zone], 3, true);
        if (def.revision === 'SCOTT-BACK-PALM-R03' && ['back', 'pinky'].includes(this.view)) {
          if (imgs.embroidery) imgs.embroidery = stitched(imgs.embroidery);
          if (def.embroideryLHT && imgs[def.embroideryLHT]) imgs[def.embroideryLHT] = stitched(imgs[def.embroideryLHT]);
        }
        if (swapBody) for (const slug of [...ROUGH_BACK_WEBS, 'trapeze']) for (const part of ['web', 'laceweb', 'webfinger']) {
          const id = base.DATA.webs[slug]?.[part];
          if (id && imgs[id]) imgs[id] = cleanEdges(imgs[id]);
        }
        const webSpace = webBlank ? webFootprint(imgs.web) : null;
        if (webBlank) delete imgs.web;
        const c = document.createElement('canvas'); c.width=base.DATA.w; c.height=base.DATA.h;
        const g = c.getContext('2d'); g.drawImage(imgs._idmap,0,0);
        this.nativeContourBundle = { base, imgs, loaded, photoBody, swapBody, webBlank, DATA: { ...base.DATA,
          ...(webBlank ? {webBlank:webSpace, thumbWebs:null, webMarker:null} : {}),
          // traced panels are whole under the knot: no photographed patch goes over them
          ...(swapBody ? {knotHeal:null} : {}),
          bbox: { ...base.DATA.bbox, ...def.bbox,
            ...(swapBody ? Object.fromEntries(Object.entries(def.swapAssets).map(([zone, asset]) => [zone, def.bbox[asset]])) : {}) },
          tracedPalmPhotos:photoBody ? base : null,
          materialResponse: { ...base.DATA.materialResponse, ...def.materialResponse },
          zones: def.zones || base.DATA.zones, fieldsShown: def.fieldsShown || base.DATA.fieldsShown,
          fieldsNotShown: def.fieldsNotShown || base.DATA.fieldsNotShown,
          ...(['back','palm','pinky'].includes(this.view) ? {weltEdgeHealing:[], materialSources:{}, standardMaterialSources:{}} : {}),
          ...(def.revision==='SCOTT-BACK-PALM-R03'?{idmapLHT:def.idmapLHT||null}:{}),
          ...(def.revision === 'SCOTT-BACK-PALM-R03' ? {approvedH:null,cleanLeftLace:null,surfaceDetails:[],embroideryLHT:def.embroideryLHT||null,leftyRingHeals:def.leftyRingHeals||{},embParts:def.embParts,sheen:{}, tracedSeams:true,...(this.view === 'thumb' ? {nativeHDetail:null,thumbWingtip:null,thumbLaceCorrection:null,nativeHWhiteWindows:null,nativeHTransparentWindows:null} : {})} : {}) },
          idData: g.getImageData(0,0,c.width,c.height).data };
      }
      Object.assign(this, { DATA:this.nativeContourBundle.DATA,
        imgs:this.nativeContourBundle.imgs, idData:this.nativeContourBundle.idData });
    }
    this.nativeContourKey=key; this.cache.clear(); this.order=[];
  }

  hasView(name) { return !!this.views[name] && !this.views[name].absent; }

  hex(zoneId, state) {
    const z = this.DATA.zones.find(z => z.id === zoneId);
    const pal = this.DATA.palettes[z.group];
    const c = pal.find(c => c[0] === state[zoneId]);
    const colour = c ? c[2] : '#C4C9D0';
    // The lining sits inside the hand opening. A small lighting difference
    // separates it from a matching binding without changing order colours.
    if (zoneId === 'lining' && c && this.imgs?.lining && this.imgs?.binding) {
      const binding = this.DATA.zones.find(z => z.id === 'binding');
      const match = this.DATA.palettes[binding?.group]?.find(c => c[0] === state.binding);
      if (match && match[2].toLowerCase() === colour.toLowerCase())
        return '#' + [1,3,5].map(i => Math.round(parseInt(colour.slice(i,i+2),16)*.84)
          .toString(16).padStart(2,'0')).join('');
    }
    return colour;
  }

  // The photographed hood covers web lacing at the index finger. Mask in
  // layer coordinates so the same construction holds for either hand.
  // keep: a layer-space rect [x0,y0,x1,y1] left unmasked (padUnder: the
  // binding and lining go back over the pad's lower end).
  underPad(c, keep) {
    const pad = this.pad && this.imgs[this.pad];
    if (!pad) return c;
    // A tinted layer is immutable. Reuse its pad mask on hover/redraw without
    // retaining the layer after the bounded tint cache releases it.
    let variants = this.maskedPadLayers.get(c);
    if (!variants || variants.pad !== pad) {
      variants = { pad, masks: new Map() };
      this.maskedPadLayers.set(c, variants);
    }
    const key = keep ? keep.join(',') : '';
    if (variants.masks.has(key)) return variants.masks.get(key);
    const masked = document.createElement('canvas');
    masked.width = c.width; masked.height = c.height;
    const g = masked.getContext('2d');
    g.drawImage(c, 0, 0);
    g.globalCompositeOperation = 'destination-out';
    g.drawImage(pad, -c._ox, -c._oy);
    if (keep) {
      // copy, not source-over: the original replaces what the mask kept
      // there, so antialiased edges outside the pad are not drawn twice.
      g.globalCompositeOperation = 'copy';
      g.save();
      g.beginPath();
      g.rect(keep[0] - c._ox, keep[1] - c._oy, keep[2] - keep[0], keep[3] - keep[1]);
      g.clip();
      g.drawImage(c, 0, 0);
      g.restore();
    }
    masked._ox = c._ox; masked._oy = c._oy;
    variants.masks.set(key, masked);
    return masked;
  }

  // A cut drawn after the pad must not open a seam through it: the pad is
  // leather laid over the finger, so its footprint is taken out of the cut.
  // With no pad the cut image itself is returned, so nothing else changes.
  sparePad(cut) {
    const pad = this.pad && this.imgs[this.pad];
    if (!pad || !cut) return cut;
    const key = 'spare|' + this.pad + '|' + (cut.src || cut._key || '');
    const hit = cut.src || cut._key ? this.cache.get(key) : null;
    if (hit) return hit;
    const masked = document.createElement('canvas');
    masked.width = cut.width; masked.height = cut.height;
    const g = masked.getContext('2d');
    g.drawImage(cut, 0, 0);
    g.globalCompositeOperation = 'destination-out';
    g.drawImage(pad, 0, 0);
    if (cut.src || cut._key) this.cache.set(key, masked);
    return masked;
  }

  webPlace(mask) {
    let c = this.webPlaces.get(mask);
    if (c) return c;
    c = document.createElement('canvas'); c.width = mask.width; c.height = mask.height;
    const g = c.getContext('2d');
    g.fillStyle = 'rgba(255,255,255,.3)'; g.fillRect(0, 0, c.width, c.height);
    g.strokeStyle = 'rgba(255,255,255,.42)'; g.lineWidth = 2;
    for (let x = -c.height; x < c.width; x += 14) { g.beginPath(); g.moveTo(x, c.height); g.lineTo(x + c.height, 0); g.stroke(); }
    g.globalCompositeOperation = 'destination-in'; g.drawImage(mask.place || mask, 0, 0);
    this.webPlaces.set(mask, c);
    return c;
  }

  // The estimated layers of the chosen web on this side, once all of them
  // are here; null while one is missing, so half a web is never drawn.
  webEstimate() {
    const D = this.DATA, entry = D.webBlank && this.web ? D.thumbWebEstimates?.entries?.[this.web] : null;
    if (!entry || !entry.leather) return null;
    const ties = D.thumbWebEstimates.hWebTies;
    return [...Object.values(entry), ties.mask, ...Object.values(ties.heal)].every(id => this.imgs[id] && D.bbox[id]) ? entry : null;
  }

  // A layer without what lies inside a mask. Kept per layer and mask.
  outside(c, mask) {
    let per = this.outsideLayers.get(c);
    if (!per) { per = new WeakMap(); this.outsideLayers.set(c, per); }
    const hit = per.get(mask);
    if (hit) return hit;
    const out = document.createElement('canvas'); out.width = c.width; out.height = c.height;
    const g = out.getContext('2d'); g.drawImage(c, 0, 0);
    g.globalCompositeOperation = 'destination-out'; g.drawImage(mask, -c._ox, -c._oy);
    out._ox = c._ox; out._oy = c._oy; per.set(mask, out);
    return out;
  }

  // Remove the stock web stitching's soft rim only when replacing its web.
  outsideWeb(c) {
    if (!this.imgs.web_cut) return c;
    const masked = document.createElement('canvas');
    masked.width = c.width; masked.height = c.height;
    const g = masked.getContext('2d');
    g.drawImage(c, 0, 0);
    g.globalCompositeOperation = 'destination-out';
    g.drawImage(this.imgs.web_cut, -c._ox, -c._oy);
    masked._ox = c._ox; masked._oy = c._oy;
    return masked;
  }

  // Material response is shared across photographs and estimated inserts.
  // Normalize source light and add material detail; masks and ownership stay unchanged.
  // Embroidery, thread, logos and flags keep their existing render path.
  materialSurface(id, role) {
    // Standard leather can use a registered material plate under its original
    // ownership mask. Crocodile retains its existing source. Shared-source
    // ownership splits likewise keep identical boxes and illumination.
    const source = (this.materials?.[role] !== 'snakeskin'
      && this.DATA.standardMaterialSources?.[id]) || this.DATA.materialSources?.[id];
    if (source && source !== id && this.imgs[source]
        && this.DATA.bbox[source]?.every((v,i) => v === this.DATA.bbox[id][i])) {
      return this.materialSurface(source, role);
    }
    const zone = this.DATA.zones.find(z => z.id === role);
    const leather = ['pad', 'hood'].includes(role)
      || zone && ['leather', 'lace'].includes(zone.group);
    if (!leather) return null;
    const img = this.imgs[id], hi = this.imgs[id + '_hi'];
    let surfaces = this.materialCache.get(img);
    if (!surfaces) { surfaces = new Map(); this.materialCache.set(img, surfaces); }
    const response = this.DATA.materialResponse?.[id];
    const finish = zone?.group === 'leather' && this.materials?.[role] !== 'snakeskin'
      ? this.view === 'palm' && role === 'web' ? (['smk','smlee'].includes(this.web)?PALM_WEB_LEATHER
          :ROUGH_BACK_WEBS.includes(this.web)?ROUGH_PALM_WEB_LEATHER:OTHER_PALM_WEB_LEATHER)
        : this.DATA.view === 'pinky' ? response?.finish || CLEAN_PINKY_LEATHER
        : this.DATA.view === 'thumb' && role === 'back1' ? SMOOTH_SIDE_LEATHER
        : this.view === 'back' && role === 'web' && ROUGH_BACK_WEBS.includes(this.web) ? ROUGH_WEB_LEATHER
        : this.view === 'thumb' && role === 'web' && id.startsWith('thumb_estimate_')
          ? (ROUGH_BACK_WEBS.includes(this.web) ? ROUGH_PALM_WEB_LEATHER : OTHER_PALM_WEB_LEATHER) : null
      : null;
    // The split ring/side masks share one photographed light field when their
    // material recipes match. Their colours and ownership stay independent.
    const cacheRole = ['back78_edge_original','back78_heal_original'].includes(id)
      && ['back78','back8'].includes(role) && zone?.group === 'leather'
      && !response?.edgeBlend && !response?.webBlend ? 'shared-back78-back8' : role;
    const surfaceKey = JSON.stringify([cacheRole, this.materials?.[role] || 'standard',
      this.DATA.h, this.DATA.bbox[id], response, finish,!!this.DATA.tracedPalmPhotos]);
    let surface = surfaces.get(surfaceKey);
    if (surface && surface.hi === hi && surface.texture === this.imgs._hdLeather
        && surface.laceTexture === this.imgs._hdLace && surface.snakeTexture === this.imgs._snakeLeather) return surface;
    const [x0,y0,x1,y1] = this.DATA.bbox[id];
    const width=x1-x0,height=y1-y0;
    const c = document.createElement('canvas'); c.width=width; c.height=height;
    const g = c.getContext('2d', {willReadFrequently:true});
    g.drawImage(img,-x0,-y0);
    const base=g.getImageData(0,0,width,height).data;
    let light=null;
    if(hi){
      g.clearRect(0,0,width,height);
      g.drawImage(hi,-x0,-y0);
      light=g.getImageData(0,0,width,height).data;
    }
    const tone=new Float32Array(width*height), hist=new Uint32Array(766);
    let n=0, rx0=width, ry0=height, rx1=0, ry1=0;
    for(let i=0,j=0;i<base.length;i+=4,j++){
      const ba=base[i+3], la=light ? light[i+3] : 0;
      if (!ba && !la) continue;
      if(ba) {
        const x=j%width,y=(j/width)|0;
        if(x<rx0)rx0=x;if(x>=rx1)rx1=x+1;
        if(y<ry0)ry0=y;if(y>=ry1)ry1=y+1;
      }
      // Source pairs split diffuse and specular at neutral grey. Recombine
      // for calibration so clipped white diffuse retains its highlight detail.
      const v=(base[i]+base[i+1]+base[i+2])/3
        +(la ? 2*(light[i]+light[i+1]+light[i+2])/3*la/255 : 0);
      tone[j]=v;
      if(ba>=245){hist[Math.min(765,Math.round(v))]++;n++;}
    }
    if(n<64)return null; // no invented texture on empty/tiny masks
    const quantile=q=>{let total=0;for(let i=0;i<hist.length;i++){total+=hist[i];if(total>=n*q)return i;}return 255;};
    const lo=response?.calibration?.lo ?? quantile(.1),mid=response?.calibration?.mid ?? quantile(.5),high=response?.calibration?.high ?? quantile(.9);
    // A common midtone and highlight headroom. Only compress contrast:
    // expanding a flat cutout would amplify pores/noise into false relief.
    const palmWeb=this.view==='palm' && role==='web';
    const lower=Math.min(1,(palmWeb?24:response?.shadowRange ?? 40)/Math.max(1,mid-lo));
    const upper=Math.min(1,(palmWeb?14:22)/Math.max(1,high-mid));
    // This accepted palm fold was cut from a differently exposed web layer.
    // Keep its exact ownership/alpha, but calibrate only that mask against its
    // source lighting instead of treating the source shadow as black leather.
    const local = response?.localCalibration;
    let localMask;
    if (local && this.imgs[local.mask]) {
      g.clearRect(0,0,width,height); g.drawImage(this.imgs[local.mask],-x0,-y0);
      localMask=g.getImageData(0,0,width,height).data;
    }
    if (localMask) {
      for(let j=0;j<tone.length;j++){
        const v=tone[j];
        const normal=Math.max(0,Math.min(280,248+(v-mid)*(v<mid?lower:upper)));
        const weight=localMask[j*4]/255*localMask[j*4+3]/255;
        if (weight) {
          const scale=v<local.mid ? Math.min(1,40/Math.max(1,local.mid-local.lo))
            : Math.min(1,22/Math.max(1,local.high-local.mid));
          const corrected=Math.max(0,Math.min(280,248+(v-local.mid)*scale));
          tone[j]=normal*(1-weight)+corrected*weight;
        } else tone[j]=normal;
      }
    } else {
      for(let j=0;j<tone.length;j++){
        const v=tone[j];
        tone[j]=Math.max(0,Math.min(280,248+(v-mid)*(v<mid?lower:upper)));
      }
    }
    // The generated input is material only. Source geometry, masks and all
    // picking remain unchanged. Embroidery/thread never enter this path.
    if (this.imgs._hdLeather) {
      // Keep the complete calibrated tone array for edge blends, but filter
      // only the alpha rectangle. One pass matches the full-frame calculation;
      // repeated passes normalize within these material bounds. Alpha is never
      // filtered, so the original full-resolution outline stays intact.
      const w=rx1-rx0,h=ry1-ry0,
        radius=Math.max(1,Math.round(this.DATA.h/550*(finish?.blurScale ?? 1)));
      const weights=new Float32Array(w*h), weighted=new Float32Array(w*h);
      for(let y=0;y<h;y++)for(let x=0;x<w;x++){
        const j=y*w+x,full=(y+ry0)*width+x+rx0;
        weights[j]=base[full*4+3]/255;weighted[j]=tone[full]*weights[j];
      }
      const box=(src)=>{
        const tmp=new Float32Array(src.length),out=new Float32Array(src.length);
        for(let y=0;y<h;y++){let sum=0;for(let x=0;x<=radius&&x<w;x++)sum+=src[y*w+x];
          for(let x=0;x<w;x++){tmp[y*w+x]=sum;if(x-radius>=0)sum-=src[y*w+x-radius];if(x+radius+1<w)sum+=src[y*w+x+radius+1];}}
        for(let x=0;x<w;x++){let sum=0;for(let y=0;y<=radius&&y<h;y++)sum+=tmp[y*w+x];
          for(let y=0;y<h;y++){out[y*w+x]=sum;if(y-radius>=0)sum-=tmp[(y-radius)*w+x];if(y+radius+1<h)sum+=tmp[(y+radius+1)*w+x];}}
        return out;
      };
      const snake=this.materials?.[role]==='snakeskin' && !!this.imgs._snakeLeather;
      let blur=box(weighted),weight=box(weights);
      for(let pass=1;pass<(finish?.blurPasses ?? 1);pass++) {
        blur=box(blur);weight=box(weight);
      }
      const tex=this.leatherGrain(snake,zone?.group==='lace');
      const lace=zone?.group==='lace';
      const tracedLeather=!!this.DATA.tracedSeams && zone?.group==='leather' && role!=='lining' && (id===role || id.startsWith('thumb_estimate_heal_'));
      const strength=snake?17:(tracedLeather && !response?.grainStrength ? TRACED_LEATHER_GRAIN
        : response?.grainStrength ?? (lace?2.2:8.5));
      // The material coordinates are separable: wrap each row/column once,
      // not twice per pixel. This preserves the exact same texture samples.
      const tx=Int32Array.from({length:w},(_,x)=>tex.wrap(x+x0+rx0));
      const ty=Int32Array.from({length:h},(_,y)=>tex.wrap(y+y0+ry0)*tex.size);
      for(let y=0;y<h;y++)for(let x=0;x<w;x++){
        const j=y*w+x;if(!weights[j])continue;
        const full=(y+ry0)*width+x+rx0;
        const macro=weight[j]>0?blur[j]/weight[j]:tone[full],detail=tone[full]-macro;
        // Keep dark stitch/crease edges that remain in photographed leather;
        // suppress only the noisy high-frequency illumination around them.
        // A quiet microtexture keeps pale leather clean while broad light and
        // shadow still describe the glove. Crocodile relief stays unchanged.
        const retained=detail < -9 ? detail*(snake?1:(finish?.darkDetail ?? .72))
          : detail*(finish?.softDetail ?? (response?.detailRetention ?? .24)*(snake?1:.55));
        const grain=tex.values[ty[y]+tx[x]]*(snake?1:(finish?.grainScale ?? .30));
        tone[full]=Math.max(0,Math.min(298,(finish?.midtone ?? response?.midtone ?? (snake||lace?246:248))+(macro-248)*(finish?.relief ?? response?.relief ?? (snake||lace?1.2:1.35))+retained+grain*strength));
      }
    }
    // Scott's traced laces are flat shapes. A lace is a round thong: it turns
    // away into shade along both edges and catches light on the side facing
    // the lamp (upper left, as on the photographed back). The same rule gives
    // a knot its bulk. Tone only: outline and colour stay as traced.
    const round=this.DATA.tracedSeams && id===role && this.materials?.[role]!=='snakeskin' ? TRACED_ROUND[role] : null;
    if (round) {
      const cover=new Float32Array(width*height);
      for(let j=0;j<cover.length;j++)cover[j]=base[j*4+3]/255;
      softBlur(cover,width,height,Math.max(1,Math.round(this.DATA.h/550)+round.reach-1));
      for(let y=ry0;y<ry1;y++)for(let x=rx0;x<rx1;x++){
        const j=y*width+x;if(!base[j*4+3])continue;
        const edge=1-Math.min(1,Math.max(0,(cover[j]-.5)*2.2));            // 1 on the outline, 0 along the middle
        const lit=(x>0&&y>0&&x<width-1&&y<height-1 ? cover[j+width+1]-cover[j-width-1] : 0);   // rises away from the lamp-side edge
        tone[j]=Math.max(0,Math.min(322,tone[j]-edge*edge*round.shade+Math.max(-1,Math.min(1,lit*3))*round.light));
      }
    }
    const blend=response?.edgeBlend?.role===role ? response.edgeBlend : response?.webBlend;
    if(blend?.role===role && this.imgs[blend.mask]) {
      const original=this.materialSurface(blend.source,role);
      if(original && original.tone.length===tone.length) {
        g.clearRect(0,0,width,height);g.drawImage(this.imgs[blend.mask],-x0,-y0);
        const mask=g.getImageData(0,0,width,height).data;
        for(let j=0;j<tone.length;j++) {const t=mask[j*4]/255;tone[j]=tone[j]*t+original.tone[j]*(1-t);}
      }
    }
    // Trace alpha owns the part; keep the registered photograph's illumination
    // where available instead of replacing the whole body with a flat plate.
    if(this.DATA.tracedPalmPhotos && id===role && role!=='web' && this.materials?.[role]!=='snakeskin') {
      const source=this.DATA.tracedPalmPhotos;
      if(!this.palmPhotoContext || this.palmPhotoContext.source!==source) {
        const context=Object.create(GloveRenderer.prototype);
        Object.assign(context,{DATA:source.DATA,imgs:source.imgs,view:'palm',web:this.web,
          materials:{},materialCache:this.materialCache,cache:new Map(),order:[]});
        this.palmPhotoContext={source,context};
      }
      const context=this.palmPhotoContext.context;
      const candidates=[role,...(zone?.group==='leather'?['palm','back1','back9']:[])];
      const plates=[...new Set(candidates)].filter(k=>source.imgs[k] && source.DATA.bbox[k])
        .map(k=>({surface:context.materialSurface(k,k),box:source.DATA.bbox[k]})).filter(p=>p.surface);
      for(let y=ry0;y<ry1;y++)for(let x=rx0;x<rx1;x++){
        const j=y*width+x;if(!base[j*4+3])continue;
        for(const p of plates){const [px,py,px1,py1]=p.box,xx=x+x0-px,yy=y+y0-py;
          if(xx<0||yy<0||xx>=px1-px||yy>=py1-py)continue;
          const q=yy*(px1-px)+xx,a=p.surface.base[q*4+3]/255;if(a<.98)continue;
          tone[j]=role==='palm' ? Math.max(0,Math.min(298,tone[j]+(p.surface.tone[q]-248)*.20)) : p.surface.tone[q];break;
        }
      }
    }
    if(finish?.edgeRelief)shadePalmWebEdges(tone,base,width,height,finish.edgeRelief);
    const join=response?.joinLighting;
    if(join?.source && join.source!==id && this.imgs[join.source]) {
      const reference=this.materialSurface(join.source,role);
      if(reference)joinedPalmLighting(tone,base,this.DATA.bbox[id],reference,
        this.DATA.bbox[join.source],[rx0,ry0,rx1,ry1]);
    }
    surface={hi,tone,base,lo,mid,high,lower,upper,role,
      texture:this.imgs._hdLeather, laceTexture:this.imgs._hdLace, snakeTexture:this.imgs._snakeLeather};
    surfaces.set(surfaceKey,surface);
    return surface;
  }

  leatherGrain(snake = false, lace = false) {
    const im=this.imgs[snake?'_snakeLeather':lace?'_hdLace':'_hdLeather'], size=Math.max(128,Math.round(this.DATA.h*(snake?.40:.5)));
    const key='hd-leather|'+snake+'|'+lace+'|'+size;
    if(this.cache.has(key))return this.cache.get(key);
    const c=document.createElement('canvas');c.width=c.height=size;
    const g=c.getContext('2d',{willReadFrequently:true});g.drawImage(im,0,0,size,size);
    // Only red carries height data. The lossless lace-height asset preserves
    // every red/alpha sample of the original colour photograph at full size.
    const p=g.getImageData(0,0,size,size).data,values=new Float32Array(size*size);
    let sum=0,sum2=0;
    for(let j=0;j<values.length;j++){const v=p[j*4];values[j]=v;sum+=v;sum2+=v*v;}
    const mean=sum/values.length,sd=Math.max(1,Math.sqrt(sum2/values.length-mean*mean));
    for(let j=0;j<values.length;j++)values[j]=Math.max(-2.6,Math.min(2.6,(values[j]-mean)/sd));
    // Mirrored repeat has no edge discontinuity, even if generated tile edges
    // are not exactly periodic. Coordinates follow the view, never a panel bbox.
    const wrap=v=>{v=((v%(2*size))+2*size)%(2*size);return v<size?v:2*size-1-v;};
    const result={values,size,wrap,sample:(x,y)=>values[wrap(y)*size+wrap(x)]};this.cache.set(key,result);return result;
  }

  tinted(id, hx, sheenOf = id, materialOf = sheenOf) {
    const key = id + '|' + hx + '|' + sheenOf + '|' + materialOf;
    const hit = this.cache.get(key);
    if (hit) return hit;
    const [x0, y0, x1, y1] = this.DATA.bbox[id];
    const surface = this.materialSurface(id, materialOf);
    let variants, sharedKey;
    if (surface) {
      let masks = sharedTints.get(surface);
      if (!masks) { masks = new WeakMap(); sharedTints.set(surface, masks); }
      variants = masks.get(this.imgs[id]);
      if (!variants) { variants = new Map(); masks.set(this.imgs[id], variants); }
      sharedKey = JSON.stringify([hx, x0, y0, x1, y1]);
      const shared = variants.get(sharedKey);
      if (shared) return shared;
    }
    const c = document.createElement('canvas');
    c.width = Math.max(1, x1 - x0); c.height = Math.max(1, y1 - y0);
    const g = c.getContext('2d', {willReadFrequently:true});
    g.drawImage(this.imgs[id], -x0, -y0);
    // Opaque material tint replaces RGB below. Its alpha is the source mask;
    // retain the composite path for translucent colours and non-material art.
    if (!surface || !/^#[0-9a-f]{6}$/i.test(hx)) {
      g.globalCompositeOperation = 'multiply';
      g.fillStyle = hx;
      g.fillRect(0, 0, c.width, c.height);
      // A multiply can only darken, so the leather's sheen has to be added
      // rather than tinted — that is what keeps highlights on a white glove
      // and stops a black one flattening into a silhouette.
      //
      // How MUCH sheen is not the layer's to decide. Every highlight was cut
      // from one photograph and carries that glove's own lighting: unscaled,
      // the belt adds 38 per channel where the middle finger adds 5, so a
      // customer who picks Navy everywhere gets a grey belt. DATA.sheen holds
      // the per-layer scale that evens them out — measured by
      // glove_builder/sheen.py, not tuned by eye.
      const hi = this.imgs[id + '_hi'];
      if (hi) {
        const k = (this.DATA.sheen || {})[sheenOf];
        g.globalCompositeOperation = 'lighter';
        if (k != null) g.globalAlpha = k;
        g.drawImage(hi, -x0, -y0);
        g.globalAlpha = 1;
      }
      g.globalCompositeOperation = 'destination-in';
      g.drawImage(this.imgs[id], -x0, -y0);
    }
    if (surface) {
      // Preserve the original composited alpha, including anti-alias coverage.
      const pixels=g.getImageData(0,0,c.width,c.height), rgba=pixels.data;
      let rgb=materialColours.get(hx);
      if (!rgb) {
        if (/^#[0-9a-f]{6}$/i.test(hx)) {
          const value=parseInt(hx.slice(1),16); rgb=[value>>16,(value>>8)&255,value&255];
        } else {
          const colour=document.createElement('canvas').getContext('2d',{willReadFrequently:true});
          colour.canvas.width=colour.canvas.height=1;colour.fillStyle=hx;colour.fillRect(0,0,1,1);
          rgb=colour.getImageData(0,0,1,1).data;
        }
        materialColours.set(hx,rgb);
      }
      const [red,green,blue]=rgb;
      for(let i=0,j=0;i<rgba.length;i+=4,j++)if(rgba[i+3]){
        const v=surface.tone[j],diffuse=Math.min(255,v)/255,specular=Math.max(0,v-255)/2;
        rgba[i]=Math.min(255,Math.round(red*diffuse+specular));
        rgba[i+1]=Math.min(255,Math.round(green*diffuse+specular));
        rgba[i+2]=Math.min(255,Math.round(blue*diffuse+specular));
      }
      g.putImageData(pixels,0,0);
    }
    // Every web's thread rows on the palm and the estimated thumb side read as
    // thread, not as a soft streak: a clear core, a restrained contact edge.
    const webThread = (this.view==='palm' && /^(p1_\w+_stitching|i_merge_\w+_stitching)$/.test(id))
      || (this.view==='thumb' && /^thumb_estimate_\w+_stitching$/.test(id));
    if(webThread
        && /^#[0-9a-f]{6}$/i.test(hx)) {
      const pixels=g.getImageData(0,0,c.width,c.height);
      definePalmThread(pixels.data,[1,3,5].map(i=>parseInt(hx.slice(i,i+2),16)));
      g.putImageData(pixels,0,0);
    }
    c._ox = x0; c._oy = y0;
    if (variants) rememberTint(variants, sharedKey, c);
    this.cache.set(key, c);
    this.order.push(key);
    if (this.order.length > 240) this.cache.delete(this.order.shift());
    return c;
  }

  /* A left-handed glove is a right-handed one mirrored — that is how they
     are built, and how SSK's own form offers them. So the whole render is
     flipped horizontally. Letters and logos are not symmetric, though: under
     that flip the SSK wordmark, the bullet patch and the flag all come out
     backwards. Flipping a mark about its OWN centre first cancels against the
     global flip, so it lands on the mirrored side of the glove and still
     reads the right way round. */
  unmirror(ctx, x0, x1, on, fn) {
    if (!on) return fn();
    ctx.save();
    ctx.translate(x0 + x1, 0);
    ctx.scale(-1, 1);
    fn();
    ctx.restore();
  }

  // The badge sits on the belt as a sewn-on part: a soft shadow under it and
  // a hairline of light along its edge. A badge the colour of the belt would
  // otherwise sink into it. Its own artwork and colours are drawn untouched.
  drawWristBadge(ctx, bulletSel, mirror) {
    const opt = this.DATA.bullets?.[bulletSel];
    if (!this.DATA.bulletBox || opt && opt.asset && this.imgs && !this.imgs[opt.asset]) return;
    const canvas = ctx.canvas;
    if (!canvas || typeof document === 'undefined') { GloveRenderer.prototype.paintWristBadge.call(this, ctx, bulletSel, mirror); return; }
    const layer = this.badgeLayer ||= document.createElement('canvas');
    if (layer.width !== canvas.width || layer.height !== canvas.height) { layer.width = canvas.width; layer.height = canvas.height; }
    const g = layer.getContext('2d');
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, layer.width, layer.height);
    g.setTransform(ctx.getTransform());
    GloveRenderer.prototype.paintWristBadge.call(this, g, bulletSel, mirror);
    const k = Math.hypot(ctx.getTransform().a, ctx.getTransform().b) * this.DATA.h / 1100;
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.shadowColor = 'rgba(0,0,0,.42)'; ctx.shadowBlur = 5 * k; ctx.shadowOffsetY = 2 * k;
    ctx.drawImage(layer, 0, 0);
    ctx.shadowColor = 'rgba(255,255,255,.6)'; ctx.shadowBlur = 2 * k; ctx.shadowOffsetY = -.6 * k;
    ctx.drawImage(layer, 0, 0);
    ctx.restore();
  }

  paintWristBadge(ctx, bulletSel, mirror) {
    const bb = this.DATA.bulletBox;
    if (!bb) return;
    const [dx,dy] = this.DATA.bullets[bulletSel]?.mountOffset || [0,0];
    const cx = (bb[0]+bb[2])/2+dx, cy = (bb[1]+bb[3])/2+dy;
    this.unmirror(ctx, cx, cx, mirror, () => {
      ctx.save();
      ctx.translate(cx,cy);
      ctx.scale(0.9,0.9);
      const opt = this.DATA.bullets[bulletSel];
      // The angle corrects the photographed artwork only. A badge whose
      // artwork is not here yet is skipped, never drawn as a turned stand-in.
      if (opt && opt.asset && this.imgs && !this.imgs[opt.asset]) { ctx.restore(); return; }
      const angle = opt?.artAngleDegrees || 0;
      // unmirror already cancels the outer reflection: use the same art correction on both hands.
      ctx.rotate(angle*Math.PI/180);
      ctx.translate(-cx,-cy);
      this.drawBullet(ctx,bulletSel);
      ctx.restore();
    });
  }

  drawBullet(ctx, bulletSel) {
    const opt = this.DATA.bullets[bulletSel];
    const imgs = this.imgs;
    if (!imgs.bullet_logo) return;
    // A photographed patch wins over everything: the rainbow one has no tint
    // (it is four threads and a blue border) but does have its own asset.
    if (opt && opt.asset && imgs[opt.asset]) {
      if (opt.sourceBox) {
        // Standalone silicone cutouts retain their native detail and proportions.
        // Centre on the existing wrist-badge area; all older registered plates
        // keep their original full-canvas placement.
        const [sx,sy,sw,sh] = opt.sourceBox, [x0,y0,x1,y1] = this.DATA.bulletBox;
        // Mount size is a limit, never a forced width/height pair. One scale
        // preserves every original contour and the thickness of both ribbons.
        const [mw,mh] = opt.mountSize || [x1-x0,y1-y0];
        const scale = Math.min(mw/sw,mh/sh);
        const w=sw*scale,h=sh*scale;
        const [dx,dy] = opt.mountOffset || [0,0];
        ctx.drawImage(imgs[opt.asset], sx,sy,sw,sh, (x0+x1-w)/2+dx,(y0+y1-h)/2+dy,w,h);
      } else ctx.drawImage(imgs[opt.asset], 0, 0);
      return;
    }
    if (!opt || opt.tint === null) { ctx.drawImage(imgs.bullet_logo, 0, 0); return; }
    const bb = this.DATA.bulletBox;
    const octx = this.octx, off = this.off;
    octx.clearRect(0, 0, off.width, off.height);
    octx.globalCompositeOperation = 'source-over';
    if (opt.material === 'rubber' || opt.material === 'plastic') {
      const g = octx.createLinearGradient(0, bb[1], 0, bb[3]);
      if (opt.material === 'rubber') {
        g.addColorStop(0, shade(opt.tint, 0.62));
        g.addColorStop(0.35, opt.tint);
        g.addColorStop(0.62, shade(opt.tint, -0.28));
        g.addColorStop(0.78, shade(opt.tint, 0.30));
        g.addColorStop(1, shade(opt.tint, -0.45));
      } else {
        g.addColorStop(0, shade(opt.tint, 0.55));
        g.addColorStop(0.5, opt.tint);
        g.addColorStop(1, shade(opt.tint, -0.22));
      }
      octx.fillStyle = g;
      octx.fillRect(bb[0] - 4, bb[1] - 4, bb[2] - bb[0] + 8, bb[3] - bb[1] + 8);
      octx.globalCompositeOperation = 'destination-in';
      octx.drawImage(imgs.bullet_logo_tb, 0, 0);
      ctx.save();
      ctx.globalAlpha = 0.45;
      ctx.filter = 'brightness(0)';
      ctx.drawImage(imgs.bullet_logo_tb, 2, 3);
      ctx.filter = 'none';
      ctx.restore();
      ctx.drawImage(off, 0, 0);
      if (opt.material === 'plastic') {
        ctx.save();
        ctx.beginPath();
        ctx.rect(bb[0], bb[1], bb[2] - bb[0], (bb[3] - bb[1]) * 0.32);
        ctx.clip();
        ctx.globalAlpha = 0.30;
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(bb[0], bb[1], bb[2] - bb[0], (bb[3] - bb[1]) * 0.32);
        ctx.restore();
      }
      return;
    }
    octx.drawImage(imgs.bullet_logo_tb, 0, 0);
    octx.globalCompositeOperation = 'multiply';
    octx.fillStyle = opt.tint;
    octx.fillRect(0, 0, off.width, off.height);
    octx.globalCompositeOperation = 'destination-in';
    octx.drawImage(imgs.bullet_logo_tb, 0, 0);
    ctx.drawImage(off, 0, 0);
  }

  // Eight small SVGs. Decoding them up front keeps setFlag synchronous, which
  // is what the starter thumbnails need — they draw one glove per frame and
  // cannot wait on a load.
  preloadFlags(srcs) {
    this._flags = this._flags || {};
    return Promise.all([...new Set(srcs.filter(Boolean))].map(src =>
      decodeImage(src).then(im => { this._flags[src] = im; }, () => {})));
  }

  // Index or middle-finger embroidery. Share the preload's decode and retain
  // only the latest redraw callback, even if several paints request this flag.
  setFlag(src, onReady, position = 'index') {
    this.flagPosition = position === 'middle' ? 'middle' : 'index';
    this._flags = this._flags || {};
    this.flagSrc = src || null;
    this.flagImg = src ? (this._flags[src] || null) : null;
    this._flagReady = onReady;
    if (!src || this.flagImg) return;
    this._flagLoads = this._flagLoads || new Map();
    if (this._flagLoads.has(src)) return;
    const pending = decodeImage(src).then(im => {
      this._flagLoads.delete(src);
      this._flags[src] = im;
      if (this.flagSrc === src) {
        this.flagImg = im;
        this._flagReady?.();
      }
    }, () => { this._flagLoads.delete(src); });
    this._flagLoads.set(src, pending);
  }

  // Which of the two things can be fitted to the index finger — 'pad',
  // 'hood', or nothing — and in what colour. White until the customer picks
  // one, which is the order the form asks in. Both are one piece of leather
  // laid over the finger, cut from SSK's own photograph of it, and both
  // render the same way.
  setPad(part, hex) {
    this.pad = (part === true) ? 'pad' : (part || null);
    this.padHex = hex || '#F2F0EA';
  }

  // Whether the chosen web is one a side view has no photograph of.
  setWebMarked(on) { this.webMarked = !!on; if (this.views?.[this.view]) this.syncNativeHContour(); }

  // Grey stripes in the shape of a layer's alpha, cached per layer.
  hatch(id) {
    const key = 'hatch|' + id;
    let c = this.cache.get(key);
    if (c) return c;
    const D = this.DATA;
    c = document.createElement('canvas');
    c.width = D.w; c.height = D.h;
    const g = c.getContext('2d');
    g.fillStyle = 'rgba(40,40,40,0.55)';
    g.fillRect(0, 0, D.w, D.h);
    g.strokeStyle = 'rgba(255,255,255,0.75)';
    g.lineWidth = 6;
    for (let x = -D.h; x < D.w; x += 22) {
      g.beginPath(); g.moveTo(x, D.h); g.lineTo(x + D.h, 0); g.stroke();
    }
    g.globalCompositeOperation = 'destination-in';
    g.drawImage(this.imgs[id], 0, 0);
    this.cache.set(key, c);
    return c;
  }

  // Which web to render, by slug, or null for the glove's own.
  setWeb(slug) {
    // Lazy inserts update the base metadata after a native alias was built.
    const data = this.views?.[this.view]?.DATA || this.DATA;
    const previousWeb=this.web;
    this.web = slug && (data.webs?.[slug] || data.thumbWebs?.[slug]
      || data.palmWebs?.entries?.[slug] || data.thumbWebEstimates?.entries?.[slug] || data.fittedWebs?.[slug]) ? slug : null;
    if(this.view==='palm' && ['smk','smlee'].includes(previousWeb)!==['smk','smlee'].includes(this.web)) {
      this.cache.clear();this.order=[];
    }
    if (this.views?.[this.view]) this.syncNativeHContour();
  }

  // Fill only slivers vacated by a refined welt with their adjacent panel.
  drawWeltEdgeHealing(ctx,state){
    for(const[id,role]of this.DATA.weltEdgeHealing||[]){
      const p=this.underPad(this.tinted(id,this.hex(role,state),id,role));
      ctx.drawImage(p,p._ox,p._oy);
    }
  }

  // A web-specific refinement can replace only its visible shared lace portions.
  refinedLaceBase(layer, swap) {
    const mask=swap?.laceBaseErase;
    if(!mask || !this.imgs[mask]) return layer;
    const c=document.createElement('canvas');c.width=layer.width;c.height=layer.height;
    const g=c.getContext('2d');g.drawImage(layer,0,0);g.globalCompositeOperation='destination-out';
    g.drawImage(this.imgs[mask],-layer._ox,-layer._oy);c._ox=layer._ox;c._oy=layer._oy;return c;
  }

  // The hand opening is a hole into the glove. The traced lining is one flat
  // piece of colour, so the depth is put back as shadow over it: darkest under
  // the back of the glove, where the opening is overhung, easing toward the
  // lip nearest the wrist, with a soft dark rim all the way round where the
  // lining turns under the binding. DATA.cavity names how deep.
  cavityShade(id) {
    const D = this.DATA, depth = D.cavity?.[id];
    if (!depth || !D.tracedSeams || !this.imgs[id] || !D.bbox[id]) return null;
    const key = 'cavity|' + id;
    let c = this.cache.get(key);
    if (c) return c;
    const [x0, y0, x1, y1] = D.bbox[id], w = Math.max(1, x1 - x0), h = Math.max(1, y1 - y0), N = w * h;
    c = document.createElement('canvas'); c.width = w; c.height = h; c._ox = x0; c._oy = y0;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(this.imgs[id], -x0, -y0);
    const px = g.getImageData(0, 0, w, h), inside = new Float32Array(N);
    for (let i = 0; i < N; i++) inside[i] = px.data[i * 4 + 3] / 255;
    softBlur(inside, w, h, 9);
    for (let i = 0; i < N; i++) {
      const y = ((i / w) | 0) / Math.max(1, h - 1);
      const rim = Math.min(1, Math.max(0, (1 - inside[i]) * 1.6));         // 0 deep inside, 1 at the edge
      const shade = Math.min(.86, (1 - depth) * (1.2 - .7 * y) + rim * .34);
      px.data[i * 4] = px.data[i * 4 + 1] = px.data[i * 4 + 2] = 0;
      px.data[i * 4 + 3] = Math.round(px.data[i * 4 + 3] * shade);
    }
    g.putImageData(px, 0, 0);
    this.cache.set(key, c);
    return c;
  }

  // A web insert's own palm piece, laid on the traced body. The index finger
  // goes first: the piece stops at the finger's traced edge. Where the piece
  // lies on traced palm leather its border fades over a few pixels, because
  // both are the palm's colour and a hard edge there would only show where
  // one photograph ends. Next to the open web the border stays as cut.
  palmOnTrace(layer) {
    const hit = this.fittedPalms.get(layer);
    if (hit) return hit;
    const w = layer.width, h = layer.height, ox = layer._ox, oy = layer._oy;
    const c = document.createElement('canvas'); c.width = w; c.height = h; c._ox = ox; c._oy = oy;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(layer, 0, 0);
    if (this.imgs.back3) { g.globalCompositeOperation = 'destination-out'; g.drawImage(this.imgs.back3, -ox, -oy); g.globalCompositeOperation = 'source-over'; }
    const m = document.createElement('canvas'); m.width = w; m.height = h;
    const gm = m.getContext('2d', { willReadFrequently: true });
    for (const id of ['palm', 'back2']) if (this.imgs[id]) gm.drawImage(this.imgs[id], -ox, -oy);
    const px = g.getImageData(0, 0, w, h), under = gm.getImageData(0, 0, w, h).data, N = w * h;
    // how far inside the piece each pixel is: its alpha, box-blurred three times
    const a = new Float32Array(N);
    for (let i = 0; i < N; i++) a[i] = px.data[i * 4 + 3] / 255;
    softBlur(a, w, h, 5);
    for (let i = 0; i < N; i++) {
      const inside = Math.min(1, Math.max(0, (a[i] - .5) * 2)), onPalm = under[i * 4 + 3] / 255;
      px.data[i * 4 + 3] = Math.round(px.data[i * 4 + 3] * (1 - onPalm * (1 - inside)));
    }
    g.putImageData(px, 0, 0);
    this.fittedPalms.set(layer, c);
    return c;
  }

  // Reuse a photographed, cleaned lace knot at the attachment point of a
  // replacement web. Source/target rectangles are native view coordinates;
  // the normal draw transform mirrors this together with the glove.
  webAttachment(hx) {
    const p = this.DATA.webs?.[this.web]?.attachment;
    if (!p || !this.imgs[p.asset] || !this.DATA.bbox[p.asset]) return null;
    const key = 'web-attachment|' + this.web + '|' + hx;
    if (this.cache.has(key)) return this.cache.get(key);
    const c = document.createElement('canvas'); c.width = this.DATA.w; c.height = this.DATA.h;
    const g = c.getContext('2d'), t = this.tinted(p.asset, hx, p.asset, 'laces');
    const [sx, sy, sw, sh] = p.source, [dx, dy, dw, dh] = p.target;
    g.drawImage(t, sx - t._ox, sy - t._oy, sw, sh, dx, dy, dw, dh);
    c._ox = c._oy = 0;
    this.cache.set(key, c);
    return c;
  }

  // The insert's own parts, tinted, cut to the footprint: right-handed layer
  // space, like every other layer.
  palmInsertLayer(e, state) {
    const D = this.DATA, P = D.palmWebs;
    const hx = Object.values(P.roles).map(z => this.hex(z, state));
    if (e.palmSupport) hx.push(this.hex('palm', state));
    const key = 'palm-insert|' + this.web + '|' + hx.join();
    let c = this.cache.get(key);
    if (c) return c;
    c = document.createElement('canvas'); c.width = D.w; c.height = D.h;
    const g = c.getContext('2d');
    if (e.palmSupport) {
      const t = this.tinted(e.palmSupport.asset, this.hex('palm', state), e.palmSupport.asset, 'palm');
      g.drawImage(t, t._ox, t._oy);
    }
    for (const [part, zone] of Object.entries(P.roles)) {
      const t = this.tinted(e.parts[part].asset, this.hex(zone, state), e.parts[part].asset, zone);
      if (part === 'laces') {
        // Preserve the photographed top wraps; suppress donor fragments between them.
        g.save();g.beginPath();g.rect(0,0,D.w,D.h);
        g.moveTo(0,0);g.lineTo(605,0);g.lineTo(605,93);g.lineTo(0,365);g.closePath();
        g.clip('evenodd');g.drawImage(t,t._ox,t._oy);g.restore();
      } else g.drawImage(t, t._ox, t._oy);
    }
    g.globalCompositeOperation = 'destination-in';
    g.drawImage(this.imgs[P.footprint.asset + '#alpha'], 0, 0);
    this.cache.set(key, c); this.order.push(key);
    if (this.order.length > 240) this.cache.delete(this.order.shift());
    return c;
  }

  // Alpha of one layer, for picking. Kept out of the eviction list, like hit|.
  palmAlpha(asset) {
    const key = 'palm-alpha|' + asset;
    let a = this.cache.get(key);
    if (a) return a;
    const D = this.DATA, c = document.createElement('canvas'); c.width = D.w; c.height = D.h;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(this.imgs[asset + '#alpha'] || this.imgs[asset], 0, 0);
    const d = g.getImageData(0, 0, D.w, D.h).data;
    a = new Uint8Array(D.w * D.h);
    const definedThread=this.view==='palm' && ['p1_smk_stitching','p1_smlee_stitching'].includes(asset);
    for (let j = 0; j < a.length; j++) a[j] = definedThread ? Math.round(255*Math.pow(d[j*4+3]/255,.65)) : d[j*4+3];
    this.cache.set(key, a);
    return a;
  }

  // Union of a set of layers, kept for masking. Not in the tint cache's
  // eviction list — there is one of these and it never changes.
  panelMask(ids) {
    const key = 'mask|' + ids.join(',');
    let c = this.cache.get(key);
    if (c) return c;
    c = document.createElement('canvas');
    c.width = this.DATA.w; c.height = this.DATA.h;
    const g = c.getContext('2d');
    for (const id of ids) if (this.imgs[id]) g.drawImage(this.imgs[id], 0, 0);
    this.cache.set(key, c);
    return c;
  }

  // A rectangular embroidered patch, laid on the index finger the way SSK
  // sews it: a quarter turn, so the stripes run along the finger, with the
  // leather's own shading multiplied back over it.
  flagMount() {
    if (!this.DATA.flagMount) return null;
    return this.flagPosition === 'middle' ? this.DATA.flagMounts?.middle : this.DATA.flagMount;
  }
  flagPanelMask(ids, mirror) {
    // Cloth bridges the split finger. Keep the exterior antialiasing, but
    // make each interior row opaque so a photographed welt groove cannot
    // turn into transparency inside the embroidered patch.
    const solidKey='flag-solid|'+ids.join(',');
    let mask=this.cache.get(solidKey);
    if(!mask){
      const source=this.panelMask(ids);
      mask=document.createElement('canvas');mask.width=source.width;mask.height=source.height;
      const g=mask.getContext('2d');g.drawImage(source,0,0);
      const width=mask.width,height=mask.height;
      const pixels=g.getImageData(0,0,width,height),a=pixels.data;
      for(let y=0;y<height;y++){
        let first=-1,last=-1;
        for(let x=0;x<width;x++)if(a[(y*width+x)*4+3]>=192){if(first<0)first=x;last=x;}
        for(let x=first+1;first>=0&&x<last;x++)a[(y*width+x)*4+3]=255;
      }
      g.putImageData(pixels,0,0);this.cache.set(solidKey,mask);
    }
    if (!mirror || this.flagPosition !== 'middle') return mask;
    const key = 'flag-mask|' + ids.join(',') + '|' + this.flagMount().cx;
    if (this.cache.has(key)) return this.cache.get(key);
    const c = document.createElement('canvas'); c.width = mask.width; c.height = mask.height;
    const g = c.getContext('2d'); g.setTransform(-1, 0, 0, 1, 2 * this.flagMount().cx, 0);
    g.drawImage(mask, 0, 0); this.cache.set(key, c); return c;
  }
  drawFlag(ctx, mirror) {
    const M = this.flagMount(), im = this.flagImg;
    if (!M || !im) return;
    // The patch is sewn along the finger, and the finger leans the other way
    // on a left-handed glove. The patch is flipped back about its own centre
    // so it stays readable, which leaves its LEAN right-handed — the same
    // fault the SSK wordmark had, and Scott saw it on both: "somehow the flag
    // also goes, which is weird... and the curvature of the SSK logo on the
    // ring finger is still curved as a righty glove." Negating the angle
    // leans it with the finger it is sewn to.
    const ang = mirror ? -M.angle : M.angle;
    // The patch is as wide as the finger allows; its length follows the flag's
    // own proportions, so the Stars and Stripes (19:10) does not get squashed
    // into the 3:2 the mount was measured at.
    const ar = im.naturalWidth && im.naturalHeight
      ? im.naturalWidth / im.naturalHeight : M.h / M.w;
    const L = M.w * ar;
    const octx = this.octx, off = this.off;
    octx.setTransform(1, 0, 0, 1, 0, 0);
    octx.globalCompositeOperation = 'source-over';
    octx.clearRect(0, 0, off.width, off.height);

    octx.save();
    octx.translate(M.cx, M.cy);
    octx.rotate(ang);
    octx.save();
    octx.rotate(Math.PI / 2);              // hoist to the fingertip
    octx.drawImage(im, -L / 2, -M.w / 2, L, M.w);
    octx.restore();
    // thread ridges, running across the stripes
    octx.globalCompositeOperation = 'multiply';
    octx.strokeStyle = 'rgba(0,0,0,0.17)';
    octx.lineWidth = 1;
    octx.beginPath();
    for (let y = -L / 2 + 1.5; y < L / 2; y += 3) {
      octx.moveTo(-M.w / 2, y); octx.lineTo(M.w / 2, y);
    }
    octx.stroke();
    octx.restore();

    // The embroidery covers the seam. Give the patch its own continuous
    // cylindrical shading, so the split finger's welt/groove cannot show
    // through its fabric as a vertical stripe.
    octx.save();
    octx.translate(M.cx, M.cy);
    octx.rotate(ang);
    octx.beginPath();
    octx.rect(-M.w / 2, -L / 2, M.w, L);
    octx.clip();
    octx.globalCompositeOperation = 'multiply';
    const shade = octx.createLinearGradient(-M.w/2,0,M.w/2,0);
    shade.addColorStop(0,'#b9b9b9');shade.addColorStop(.32,'#fff');
    shade.addColorStop(.68,'#f9f9f9');shade.addColorStop(1,'#c8c8c8');
    octx.fillStyle=shade;octx.fillRect(-M.w/2,-L/2,M.w,L);
    octx.globalCompositeOperation='source-atop';
    octx.strokeStyle='rgba(255,255,255,.34)';octx.lineWidth=.55;
    octx.beginPath();
    for(let y=-L/2;y<L/2;y+=2){octx.moveTo(-M.w/2,y);octx.lineTo(M.w/2,y+.8);}
    octx.stroke();
    // A tightly stitched perimeter, kept inside the finger footprint.
    octx.strokeStyle='rgba(20,20,20,.25)';octx.lineWidth=1.4;
    octx.strokeRect(-M.w/2+1.1,-L/2+1.1,M.w-2.2,L-2.2);
    octx.strokeStyle='rgba(255,255,255,.75)';octx.lineWidth=1.05;
    octx.setLineDash([1.2,1.35]);
    octx.strokeRect(-M.w/2+2,-L/2+2,M.w-4,L-4);octx.setLineDash([]);
    octx.restore();

    // Clipping does include the welt, or the closed seam slices the patch.
    octx.globalCompositeOperation = 'destination-in';
    octx.drawImage(this.flagPanelMask(M.clip || ['back3', 'back4', 'welt_index'], mirror), 0, 0);

    const cover = this.flagCover || document.createElement('canvas'); cover.width = off.width; cover.height = off.height;
    const cg = cover.getContext('2d');
    if (mirror) cg.setTransform(-1, 0, 0, 1, 2 * M.cx, 0);
    cg.drawImage(off, 0, 0); this.flagCover = cover;
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.45)';
    ctx.shadowBlur = 6; ctx.shadowOffsetX = 2; ctx.shadowOffsetY = 3;
    ctx.drawImage(off, 0, 0);
    ctx.restore();
  }

  // The official palm artwork is a deboss in the leather, not embroidery.
  // Keep the two marks readable on either hand, without mirroring their glyphs.
  // A dark recess cannot darken black leather: there the stamp is read by the
  // light its edge catches and the burnish of the pressed leather, so both
  // grow as the leather darkens. On pale leather it stays as it was.
  drawPalmStamps(ctx, mirror, colour = '#c8c8c8') {
    const n = parseInt(String(colour).slice(1), 16);
    const lum = Number.isFinite(n) ? (.2126 * (n >> 16 & 255) + .7152 * (n >> 8 & 255) + .0722 * (n & 255)) / 255 : .8;
    const dark = Math.max(0, Math.min(1, (.55 - lum) / .45));
    for (const mark of this.DATA.palmStamps || []) {
      const im = this.imgs[mark.asset];
      if (!im) continue;
      const [x0,y0,x1,y1] = mark.box, w=x1-x0, h=y1-y0;
      this.unmirror(ctx,x0,x1,mirror,()=>{
        ctx.save();ctx.translate((x0+x1)/2,(y0+y1)/2);
        ctx.rotate((mirror?-1:1)*(mark.angle||0));
        // A narrow light lip and dark recess retain the selected leather hue.
        const key='stamp-lip|'+mark.asset;
        let lip=this.cache.get(key);
        if(!lip){lip=document.createElement('canvas');lip.width=im.width;lip.height=im.height;
          const g=lip.getContext('2d');g.drawImage(im,0,0);g.globalCompositeOperation='source-in';
          g.fillStyle='#fff';g.fillRect(0,0,lip.width,lip.height);this.cache.set(key,lip);}
        ctx.globalCompositeOperation='screen';ctx.globalAlpha=.16+.16*dark;
        ctx.drawImage(lip,-w/2+.7,-h/2+1,w,h);
        ctx.globalCompositeOperation='multiply';ctx.globalAlpha=.53;
        ctx.drawImage(im,-w/2,-h/2,w,h);
        if (dark) { ctx.globalCompositeOperation='screen';ctx.globalAlpha=.045*dark;ctx.drawImage(lip,-w/2,-h/2,w,h); }
        ctx.restore();
      });
    }
  }

  // highlight: { id, amount } brightens one zone (hover / selection feedback)
  // mergeIndex: a flag is fitted, so draw the flag overlay. The index welting
  // keeps the welting colour and sheen; only the flag's own footprint covers it.
  draw(ctx, state, bulletSel, highlight, mergeIndex, mirror = false) {
    // Read before anything is painted: reading a shape draws the glove itself.
    if (highlight && this.view === 'back' && this.web && this.DATA.webs?.[this.web]) {
      const shapes = {};
      for (const id of highlight.ids || [highlight.id]) shapes[id] = this.litShape(id, bulletSel, mergeIndex, mirror);
      highlight = { ...highlight, shapes };
    }
    const fit = this.views?.[this.view]?.DATA.fittedWebs?.[this.web];
    if (!fit || !this.views[this.view].imgs[fit.image]) {
      this.drawBody(ctx, state, bulletSel, highlight, mergeIndex, mirror);
      return;
    }
    const web = this.web, marked = this.webMarked;
    this.web = null;
    this.webMarked = false;
    try {
      const insertHighlight = ['web', 'laces', 'stitching'].includes(highlight?.id);
      this.drawBody(ctx, state, bulletSel, highlight?.id === 'web' ? null : highlight, mergeIndex, mirror);
      this.drawFittedWeb(ctx, fit, state, insertHighlight ? highlight : null, mirror);
    } finally {
      this.web = web;
      this.webMarked = marked;
    }
  }

  fittedPixels(fit) {
    const base = this.views[this.view];
    const key = 'fitted-source|' + fit.image;
    if (!this.cache.has(key)) {
      this.cache.set(key, {
        image: base.imgs[fit.image], cutImage: base.imgs[fit.cut],
        pixels: readWebLayer(base.imgs[fit.image]),
        cut: readWebLayer(base.imgs[fit.cut]).data,
        roles: readWebLayer(base.imgs[fit.roles]).data,
        light: fit.light && readWebLayer(base.imgs[fit.light]).data,
      });
    }
    return this.cache.get(key);
  }

  drawFittedWeb(ctx, fit, state, highlight, mirror) {
    const source = this.fittedPixels(fit);
    const colours = ['web', 'laces', 'stitching'].map(id => this.hex(id, state));
    const key = ['fitted-tint', fit.image, ...colours, highlight?.id, highlight?.amount].join('|');
    let tint = this.cache.get(key);
    if (!tint) {
      let target = null;
      if (colours[0].toLowerCase() !== '#a31e31') {
        const { w, h } = this.DATA;
        const backdrop = ctx.getImageData(0, 0, w, h).data;
        target = [0, 1, 2].map(channel => {
          const values = fit.samples.map(index => {
            const offset = mirror ? index + w - 1 - 2 * (index % w) : index;
            return backdrop[offset * 4 + channel];
          }).sort((a, b) => a - b);
          return values[Math.floor(values.length / 2)];
        });
      }
      tint = fittedWebTint(source, fit.nativeRed, target, colours, highlight);
      this.cache.set(key, tint);
      this.order.push(key);
      if (this.order.length > 240) this.cache.delete(this.order.shift());
    }
    const [x,y] = fit.box;
    ctx.save();
    ctx.setTransform(mirror ? -1 : 1, 0, 0, 1, mirror ? this.DATA.w : 0, 0);
    ctx.globalCompositeOperation = 'destination-out';
    ctx.drawImage(source.cutImage, x, y);
    ctx.globalCompositeOperation = 'source-over';
    ctx.drawImage(tint.front, x, y);
    if (tint.behind) {
      ctx.globalCompositeOperation = 'destination-over';
      ctx.drawImage(tint.behind, x, y);
    }
    ctx.restore();
  }

  drawBody(ctx, state, bulletSel, highlight, mergeIndex, mirror = false) {
    this.syncNativeHContour();
    const D = this.DATA;
    // What lies over the glove besides its zones; backOwners needs the same.
    this._drawn = [bulletSel, mergeIndex];
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, D.w, D.h);
    if (mirror) ctx.setTransform(-1, 0, 0, 1, D.w, 0);
    ctx.drawImage(this.imgs.glove, 0, 0);
    const swap = this.web && D.webs && D.webs[this.web];
    // The neutral base has the stock web and its lacing painted into it, so
    // skipping those zones leaves them behind in plain tan. Cut them out.
    //
    // Nothing is put back behind the new web. Backing the opening with solid
    // leather did hide the ragged edges, but it also filled the gaps a web is
    // supposed to have, so the stock web's top bar showed through as a slab.
    // An open web should show background through it, because that is what an
    // open web does.
    if (swap && this.imgs.web) {
      ctx.save();
      ctx.globalCompositeOperation = 'destination-out';
      // A hard stencil, not the layers themselves: punching with their own
      // soft alpha only partly removes every antialiased edge pixel, and the
      // dark web leather that survives reads as a black rim round the opening.
      if (this.imgs.web_cut) {
        ctx.drawImage(this.imgs.web_cut, 0, 0);
      } else {
        ctx.drawImage(this.imgs.web, 0, 0);
        if (this.imgs.laces_web) ctx.drawImage(this.imgs.laces_web, 0, 0);
      }
      ctx.restore();
    }
    // Once the pad is on, every later zone goes under it: the fitted part is
    // its own leather with its own stitched outline (YellowPad1.jpg, hood.jpg
    // show no body lace or stitching through it). Only the binding and lining
    // come back over its lower end, inside padUnder.
    // The hood is different: hood.jpg shows its rounded lower cap lying free
    // over the hand opening, so for the hood nothing comes back over it.
    let padOn = false;
    const padKeep = this.pad === 'pad' ? D.padBindingUnder || D.padUnder : null;
    const onPad = (c, zid) => !padOn ? c : this.underPad(c,
      (zid === 'lining' || zid === 'binding') ? padKeep : null);
    for (const z of D.zones) {
      // A chosen web replaces the glove's own, whole: the stock web and the
      // lacing through it both go, or the new one sits under the old one's
      // laces. What stays is the lacing outside the web — the knotted lace
      // sits on the outside of the glove and passes over any web.
      // A swapped web is drawn after the loop, not in it: the calibration
      // glove's knotted lace has to be punched away first, and a web that
      // carries its own knot would be punched with it.
      if (swap && z.id === 'web') continue;
      if (D.webBlank && z.id === 'web') continue;
      if(z.id==='welting')this.drawWeltEdgeHealing(ctx,state);
      let tinted = this.tinted(z.id, this.hex(z.id, state));
      // H thumb windows show a fixed white backing, independent of palm colour.
      // This is a display backing, not additional web leather or lace ownership.
      if (z.id === 'palm' && this.view === 'thumb' && !this.web && !this.webMarked
          && D.nativeHWhiteWindows && this.imgs[D.nativeHWhiteWindows]) {
        const local = document.createElement('canvas');
        local.width = tinted.width; local.height = tinted.height;
        const g = local.getContext('2d'); g.drawImage(tinted, 0, 0);
        g.globalCompositeOperation = 'source-atop';
        g.drawImage(this.imgs[D.nativeHWhiteWindows], -tinted._ox, -tinted._oy);
        local._ox = tinted._ox; local._oy = tinted._oy; tinted = local;
      }
      if (z.id === 'stitching' && swap?.bodyStitching && swap.bodyPatch) {
        const r = swap.bodyPatch, patch = this.tinted(swap.bodyStitching, this.hex(z.id,state));
        const local = document.createElement('canvas'); local.width=tinted.width; local.height=tinted.height;
        const lg=local.getContext('2d');lg.drawImage(tinted,0,0);
        lg.save();lg.beginPath();lg.rect(r[0]-tinted._ox,r[1]-tinted._oy,r[2]-r[0],r[3]-r[1]);lg.clip();
        lg.clearRect(0,0,local.width,local.height);lg.drawImage(patch,patch._ox-tinted._ox,patch._oy-tinted._oy);lg.restore();
        local._ox=tinted._ox;local._oy=tinted._oy;tinted=local;
      }
      if(z.id === 'laces') tinted=this.refinedLaceBase(tinted,swap);
      // lacing and thread that belong to the web go with it
      // with an estimated web the lacing that ties a web in stays; the H-web's own thread does not
      if (D.webBlank && (z.id === 'stitching' || z.id === 'laces' && !this.webEstimate())) tinted = this.outside(tinted, D.webBlank.reach);
      // the H-web's strap ends through the thumb panel go too, and the panel is whole under them
      else if (D.webBlank && z.id === 'laces') {
        const ties = D.thumbWebEstimates.hWebTies;
        tinted = this.outside(tinted, this.imgs[ties.mask]);
        for (const [zone, id] of Object.entries(ties.heal)) { const heal = this.tinted(id, this.hex(zone, state), zone, zone); ctx.drawImage(heal, heal._ox, heal._oy); }
      }
      let c = onPad(swap && z.id === 'stitching' ? this.outsideWeb(tinted) : tinted, z.id);
      if (z.id === 'stitching' && D.thumbBadgeThread) {
        const original=c;c=document.createElement('canvas');c.width=original.width;c.height=original.height;
        c._ox=original._ox;c._oy=original._oy;const g=c.getContext('2d');g.drawImage(original,0,0);
        const b=D.thumbBadgeThread;
        g.save();g.globalCompositeOperation='destination-out';g.fillStyle='#fff';
        g.beginPath();g.ellipse(b.cx-c._ox,b.cy-c._oy,b.rx+5,b.ry+5,b.angle,0,Math.PI*2);g.fill();g.restore();
      }
      if (z.id === 'embroidery' && mirror && D.embroideryLHT
          && this.imgs[D.embroideryLHT]) {
        const e = this.tinted(D.embroideryLHT, this.hex(z.id, state), z.id);
        ctx.drawImage(e, e._ox, e._oy);
      } else if (z.id === 'embroidery') {
        // Letter by letter, each flipped about its own centre. See embParts
        // in build_assets.py: flipping the wordmark as a whole keeps it
        // readable on a lefty but leaves its arc right-handed, and puts it
        // beside the relief of itself that the neutral base carries.
        const parts = (D.embParts && D.embParts.length)
          ? D.embParts : [D.bbox.embroidery];
        for (const [px0, py0, px1, py1] of parts) {
          const pw = px1 - px0, ph = py1 - py0;
          this.unmirror(ctx, px0, px1, mirror,
                        () => ctx.drawImage(c, px0 - c._ox, py0 - c._oy,
                                            pw, ph, px0, py0, pw, ph));
        }
      } else {
        ctx.drawImage(c, c._ox, c._oy);
        if (z.id === 'lining') { const shade = this.cavityShade(z.id); if (shade) { const o = onPad(shade, z.id); ctx.drawImage(o, o._ox, o._oy); } }
      if(mirror && D.leftyRingHeals?.[z.id]){const q=onPad(this.tinted(D.leftyRingHeals[z.id],this.hex(z.id,state),z.id),z.id);ctx.drawImage(q,q._ox,q._oy);}
        // Under a swapped web the calibration glove's knot is not drawn, and
        // the panels it lay on have to be whole without it. knotHeal names a
        // patch over the knot's footprint on this panel, filled from the
        // panel's own leather (build_assets.py); it takes the panel's colour
        // and the panel's sheen, so it is the same leather. The native H-web
        // never draws it.
        const kh = swap && D.knotHeal?.[z.id];
        if (kh && this.imgs[kh] && D.bbox[kh]) {
          const p = onPad(this.tinted(kh, this.hex(z.id, state), z.id), z.id);
          ctx.drawImage(p, p._ox, p._oy);
          if (swap.knotHeal?.[z.id] && swap.bodyPatch) {
            const r=swap.bodyPatch, q=onPad(this.tinted(swap.knotHeal[z.id],this.hex(z.id,state),z.id),z.id);
            ctx.save();ctx.beginPath();ctx.rect(r[0],r[1],r[2]-r[0],r[3]-r[1]);ctx.clip();ctx.drawImage(q,q._ox,q._oy);ctx.restore();
          }
        }
        // A zone can carry lettering of its own that the global flip turns
        // backwards — on the palm, the embossed "Sasaki PRO Custom Made",
        // the SHOKUNIN stamp and the SSK wordmark are pressed into the palm
        // leather rather than being pieces in their own right. build_palm.py
        // lifts them off it into a multiply mask, so the leather here is
        // smooth and each mark can be flipped about its own centre — landing
        // it on the mirrored side of the glove, still reading forwards, with
        // nothing but the letters having moved.
        const mk = D.marks;
        if (z.id === 'palm' && D.palmStamps) this.drawPalmStamps(ctx, mirror, this.hex('palm', state));
        if (mk && mk.zone === z.id && this.imgs.marks) {
          ctx.save();
          ctx.globalCompositeOperation = 'multiply';
          for (const [bx0, by0, bx1, by1] of mk.boxes) {
            const bw = bx1 - bx0, bh = by1 - by0;
            this.unmirror(ctx, bx0, bx1, mirror,
                          () => ctx.drawImage(this.imgs.marks,
                                              bx0, by0, bw, bh,
                                              bx0, by0, bw, bh));
          }
          ctx.restore();
        }
      }
      // The pad is one piece of leather laid over the finger, so the welt
      // seam that splits the finger runs under it, not across it — Scott,
      // looking at the seam drawn over the top: "it should always overlap
      // the welting, always." It goes on after the welting for that. The
      // lining and the binding then go back over its lower end, because on
      // the photograph the pad disappears under the binding rather than
      // sitting on top of it.
      if (z.id === 'welting' && this.pad && this.imgs[this.pad]
          && D.bbox[this.pad]) {
        const pd = this.tinted(this.pad, this.padHex || '#F2F0EA');
        ctx.drawImage(pd, pd._ox, pd._oy);
        // Hood thread follows the shared stitch colour, independently of leather.
        const threadId = D.fingerThread?.[this.pad];
        if (threadId && this.imgs[threadId]) {
          const thread = this.tinted(threadId, this.hex('stitching', state));
          ctx.drawImage(thread, thread._ox, thread._oy);
        }
        padOn = true;
        // Clipped to where the binding is a solid band. Drawing all of it
        // brought back a spur of welt seam that the segmentation had put on
        // the binding's layer, and on the pad that is a blue dot poking out
        // of the leather with nothing attached to it.
        const u = this.pad === 'pad' ? D.padBindingUnder || D.padUnder : D.padUnder;
        ctx.save();
        if (u) {
          ctx.beginPath();
          ctx.rect(u[0], u[1], u[2] - u[0], u[3] - u[1]);
          ctx.clip();
        }
        for (const over of ['lining', 'binding']) {
          if (!this.imgs[over] || !D.bbox[over]) continue;
          const t = this.tinted(over, this.hex(over, state));
          const o = this.pad === 'pad' ? t : this.underPad(t);
          ctx.drawImage(o, o._ox, o._oy);
          const shade = over === 'lining' && this.cavityShade(over);
          if (shade) { const so = this.pad === 'pad' ? shade : this.underPad(shade); ctx.drawImage(so, so._ox, so._oy); }
        }
        ctx.restore();
      }
      // The lace running through the stock web is split off the laces layer,
      // because it belongs to the web type — a different web is laced
      // differently. It still takes the lace colour.
      // The web's own stitching goes with the web, exactly as its lacing does.
      if (z.id === 'stitching' && !swap
          && this.imgs.stitching_web && D.bbox.stitching_web) {
        const w = onPad(this.tinted('stitching_web', this.hex('stitching', state)), 'stitching');
        ctx.drawImage(w, w._ox, w._oy);
      }
      if (z.id === 'laces') {
        if (!swap && this.imgs.laces_web && D.bbox.laces_web) {
          const w = this.underPad(this.tinted('laces_web', this.hex('laces', state), 'laces_web', 'laces'));
          ctx.drawImage(w, w._ox, w._oy);
        }
        // The calibration knot belongs only to the native web. Replacement
        // webs supply their lace layers; the I-webs additionally position a
        // cleaned shared knot through attachment metadata after the web cut.
        if (this.imgs.laces_knot && D.bbox.laces_knot && !swap) {
          const k = this.underPad(this.tinted('laces_knot', this.hex('laces', state), 'laces_knot', 'laces'));
          ctx.drawImage(k, k._ox, k._oy);
        }
      }
    }
    // Former fixed-colour side details now follow their actual trim/panel
    // fields. Independent boxes keep the accepted surrounding lighting intact.
    if (D.surfaceDetails?.length) {
      ctx.save(); ctx.globalCompositeOperation='source-atop';
      for (const [asset, role] of D.surfaceDetails) {
        const layer=this.tinted(asset,this.hex(role,state),asset,role);
        ctx.drawImage(layer,layer._ox,layer._oy);
      }
      ctx.restore();
    }
    // Glove laces and finger welting remain the same for every selected web.
    if (D.approvedH && this.imgs.approved_h_common_cut) {
      ctx.save();ctx.globalCompositeOperation='destination-out';
      ctx.drawImage(this.sparePad(this.imgs.approved_h_common_cut),0,0);ctx.restore();
      this.drawWeltEdgeHealing(ctx,state);
      for (const [key,zone] of D.approvedH.layers.slice(2)) {
        const raw=this.tinted(key,this.hex(zone,state),key,zone);
        const layer=this.underPad(zone==='laces'?this.refinedLaceBase(raw,swap):raw);
        ctx.drawImage(layer,layer._ox,layer._oy);
      }
    }
    // Scott's approved H-web tracing, in the fixed master coordinates.
    if (!swap && D.approvedH && this.imgs.approved_h_cut) {
      ctx.save();ctx.globalCompositeOperation='destination-out';
      ctx.drawImage(this.sparePad(this.imgs.approved_h_cut),0,0);ctx.restore();
      for (const [key,zone] of D.approvedH.layers.slice(0,2)) {
        const raw=this.tinted(key,this.hex(zone,state),key,zone);
        const layer=this.underPad(raw);
        ctx.drawImage(layer,layer._ox,layer._oy);
      }
      // Approved H thread must survive the late web-leather replacement.
      const thread = D.approvedH.stitching;
      if (thread && this.imgs[thread]) {
        const layer = this.underPad(this.tinted(thread, this.hex('stitching', state), thread, 'stitching'));
        ctx.drawImage(layer, layer._ox, layer._oy);
      }
      ctx.save();ctx.globalCompositeOperation='destination-out';
      ctx.drawImage(this.sparePad(this.imgs.approved_h_openings),0,0);ctx.restore();
    }
    // The original photo shows three small gaps between finger and H-web.
    // Punch after material layers so segmentation cannot paint them closed.
    if (!swap && this.imgs.native_h_openings) {
      ctx.save();
      ctx.globalCompositeOperation = 'destination-out';
      ctx.drawImage(this.sparePad(this.imgs.native_h_openings), 0, 0);
      ctx.restore();
    }
    // The stretch of knotted lace that hangs off the rim has no glove behind
    // it, so a web that declines the knot has to take it away or it stays as
    // a lace-shaped tab floating beside the hand. This comes after the zones,
    // not with the web punch-out: the segmentation cut part of that lace into
    // back 2, which would otherwise paint it straight back in.
    // (The traced body never drew that lace, so there is nothing to take away.)
    if (swap && this.imgs.knot_cut && !D.tracedSeams) {
      ctx.save();
      ctx.globalCompositeOperation = 'destination-out';
      ctx.drawImage(this.sparePad(this.imgs.knot_cut), 0, 0);
      ctx.restore();
    }
    const onTrace = !!swap && !!D.tracedSeams && this.view === 'back';
    if (this.web === 'standard-i' && this.imgs.standard_remnants && !onTrace) {
      ctx.save();ctx.globalCompositeOperation='destination-out';
      ctx.drawImage(this.sparePad(this.imgs.standard_remnants),0,0);ctx.restore();
    }
    // And only now the web itself, on top of a glove with nothing of the
    // calibration glove's web left anywhere on it.
    if (swap) {
      // The traced body has no photographed web left in it to clear away, so
      // neither the insert's own stencil nor the remnant punch applies there.
      if (swap.cut && this.imgs[swap.cut] && !onTrace) {
        ctx.save();ctx.globalCompositeOperation='destination-out';
        ctx.drawImage(this.sparePad(this.imgs[swap.cut]),0,0);ctx.restore();
      }
      // webfinger is the index finger's own edge, carried in the same cutout
      // so the join comes from one photograph. It is finger leather, so it
      // takes back3's colour, not the web's — and it goes on last, over the
      // web: its alpha is feathered to hide the join between two
      // photographs, and under the web that feather had nothing but page to
      // ramp onto, which was a pale hairline down the whole seam.
      for (const [key, zone] of [[swap.palm, 'palm'], [swap.web, 'web'],
                                 [swap.stitching, 'stitching'],
                                 [swap.laceweb, 'laces'],
                                 [swap.webfinger, 'back3'],
                                 [swap.webLoopRoots, 'web'], [swap.loopLaces, 'laces'], [swap.webLoops, 'web']]) {
        if (!key || !this.imgs[key] || !D.bbox[key]) continue;
        // On the traced body the index finger is whole and keeps its own edge:
        // the photographed edge strip that hid the old join is not laid over it.
        if (onTrace && key===swap.webfinger) continue;
        if (key===swap.laceweb && swap.laceSeats && this.imgs[swap.laceSeats]) {
          const cacheKey='lace-seats|'+swap.laceSeats;
          let seats=this.cache.get(cacheKey);
          if(!seats){seats=document.createElement('canvas');seats.width=D.w;seats.height=D.h;
            seats.getContext('2d').drawImage(this.imgs[swap.laceSeats],0,0);seats._ox=0;seats._oy=0;this.cache.set(cacheKey,seats);}
          ctx.drawImage(this.underPad(seats),0,0);
        }
        const tinted = this.tinted(key, this.hex(zone, state), key, zone);
        const c = this.underPad(onTrace && key===swap.palm ? this.palmOnTrace(tinted) : tinted);
        ctx.save();
        if(key===swap.webLoops||key===swap.webLoopRoots)ctx.globalCompositeOperation='source-over';
        ctx.drawImage(c, c._ox, c._oy);ctx.restore();
      }
      const attachment = this.webAttachment(this.hex('laces', state));
      if (attachment) ctx.drawImage(this.underPad(attachment), 0, 0);
    }
    // The left tied lace is one Laces-owned piece, including its shaded returns.
    if(D.cleanLeftLace&&this.imgs[D.cleanLeftLace]){const lace=this.underPad(this.tinted(D.cleanLeftLace,this.hex('laces',state),D.cleanLeftLace,'laces'));ctx.drawImage(lace,lace._ox,lace._oy);}
    // Selected thumb inserts replace only their registered panel footprint.
    // Native finger, thumb, rim and external laces remain the photographed body.
    const thumbInsert = D.thumbWebs?.[this.web];
    if (thumbInsert && this.imgs[thumbInsert.cut]) {
      ctx.save();
      ctx.globalCompositeOperation = 'destination-out';
      ctx.drawImage(this.sparePad(this.imgs[thumbInsert.cut]), 0, 0);
      ctx.globalCompositeOperation = 'source-over';
      for (const [part, zone] of [['palm', 'palm'], ['leather', 'web'], ['laces', 'laces'], ['stitching', 'stitching']]) {
        if (!thumbInsert[part]) continue;
        const c = this.tinted(thumbInsert[part], this.hex(zone, state), thumbInsert[part], zone);
        ctx.drawImage(c, c._ox, c._oy);
      }
      ctx.restore();
    }
    // A selected palm insert replaces the footprint only. The photographed
    // foreground (fingers, thumb, palm edge) is put back exactly as drawn, and
    // an uncovered part of the footprint stays empty — no backing in the holes.
    const palmInsert = D.palmWebs?.entries?.[this.web];
    if (palmInsert) {
      const fp = this.imgs[D.palmWebs.footprint.asset + '#alpha'];
      const pr = this.imgs[D.palmWebs.protected.asset + '#alpha'];
      const nat = document.createElement('canvas'); nat.width = D.w; nat.height = D.h;
      const gn = nat.getContext('2d');
      gn.drawImage(ctx.canvas, 0, 0);
      if (mirror) gn.setTransform(-1, 0, 0, 1, D.w, 0);
      gn.globalCompositeOperation = 'destination-in';
      gn.drawImage(pr, 0, 0);
      ctx.save();
      ctx.globalCompositeOperation = 'destination-out';
      ctx.drawImage(fp, 0, 0);
      ctx.globalCompositeOperation = 'source-over';
      ctx.drawImage(this.palmInsertLayer(palmInsert, state), 0, 0);
      ctx.globalCompositeOperation = 'destination-out';
      ctx.drawImage(pr, 0, 0);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalCompositeOperation = 'lighter';
      ctx.drawImage(nat, 0, 0);
      ctx.restore();
    }
    // A side view photographed with one web only (the thumb side shows the
    // calibration glove's H-Web). Any other web is hatched there, web and
    // the lacing through it, and never drawn as if it were the one ordered.
    if (this.webMarked && !thumbInsert && D.webMarker && this.imgs[D.webMarker]) {
      ctx.drawImage(this.hatch(D.webMarker), 0, 0);
    }
    // The index welt stays welting under a flag: same colour, same sheen, from
    // the welting layer itself. Only the flag patch below covers its footprint.
    if (mergeIndex && this.flagMount()) {
      const M = this.flagMount(), r = Math.max(M.w, M.h);
      this.unmirror(ctx, M.cx - r, M.cx + r, mirror,
                    () => this.drawFlag(ctx, mirror));
    }
    if (!(D.thumbBadge && D.tracedSeams) && mirror && D.thumbCircle && this.imgs.thumb_circle_art) {
      const badge = D.thumbCircle;
      ctx.save();
      // Keep glyphs readable while aligning the badge plane with the
      // mirrored ellipse, rather than leaving its tilt right-handed.
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.translate(D.w - badge.cx, badge.cy);
      ctx.rotate(badge.leftRotation - 2 * (D.thumbBadgeThread?.angle || 0));
      // circle-art is a full source photograph; only its badge is artwork.
      // Without this clip the left-handed thumb was overwritten in tan.
      ctx.beginPath();ctx.ellipse(0,0,64,51,.33,0,Math.PI*2);ctx.clip();
      ctx.drawImage(this.imgs.thumb_circle_art, -badge.cx, -badge.cy);
      ctx.restore();
    }
    if (!(D.thumbBadge && D.tracedSeams) && D.thumbBadgeThread) {
      const b=D.thumbBadgeThread;
      ctx.save();ctx.translate(b.cx,b.cy);ctx.rotate(b.angle);
      ctx.beginPath();ctx.ellipse(0,0,b.rx,b.ry,0,0,Math.PI*2);
      ctx.strokeStyle=this.hex('stitching',state);ctx.lineWidth=1.55;
      ctx.lineCap='round';ctx.setLineDash([2.65,3.5]);ctx.stroke();ctx.restore();
    }
    if (D.tracedSeams && D.thumbBadge && this.imgs[D.thumbBadge.asset]) {
      const b = D.thumbBadge, [sx,sy,sw,sh] = b.sourceBox;
      const mark = state.thumbMark || {}, text = /^[A-Z0-9]{1,2}$/.test(mark.text || '') ? mark.text : '';
      this.unmirror(ctx,b.cx,b.cx,mirror,()=>{
        ctx.save();ctx.beginPath();ctx.arc(b.cx,b.cy,b.radius,0,Math.PI*2);ctx.clip();
        // The source S has an intrinsic tilt; its left-hand target is calibrated separately.
        const angle = text ? (mirror?-1:1)*(b.artAngleDegrees||0) : (mirror ? b.sskLeftAngleDegrees ?? -(b.sskAngleDegrees||0) : b.sskAngleDegrees||0);
        ctx.translate(b.cx,b.cy);ctx.rotate(angle*Math.PI/180);ctx.translate(-b.cx,-b.cy);
        const colour = /^#[0-9a-f]{6}$/i.test(mark.circle || '') ? mark.circle : '#17161A';
        if (!text) {
          if (mark.logo === 'Gold' || colour !== '#17161A') {
            const tile = this.thumbLogoTile(b, colour, mark.logo === 'Gold');
            ctx.drawImage(tile,b.cx-b.radius,b.cy-b.radius,b.radius*2,b.radius*2);
          } else {
            ctx.drawImage(this.imgs[b.asset],sx,sy,sw,sh,b.cx-b.radius,b.cy-b.radius,b.radius*2,b.radius*2);
          }
        } else {
          const thread = /^#[0-9a-f]{6}$/i.test(mark.thread || '') ? mark.thread : '#F2F0EA';
          ctx.fillStyle=colour;ctx.fillRect(b.cx-b.radius,b.cy-b.radius,b.radius*2,b.radius*2);
          const tile=document.createElement('canvas');tile.width=tile.height=256;const t=tile.getContext('2d');
          t.textAlign='center';t.textBaseline='middle';t.font='900 '+(text.length===2?152:186)+'px Arial, sans-serif';
          t.fillStyle=thread;t.fillText(text,128,137,214);
          t.globalCompositeOperation='source-atop';t.strokeStyle='rgba(255,255,255,.22)';t.lineWidth=.8;
          for(let y=0;y<256;y+=3){t.beginPath();t.moveTo(0,y);t.lineTo(256,y-28);t.stroke();}
          ctx.drawImage(tile,b.cx-b.radius*.82,b.cy-b.radius*.82,b.radius*1.64,b.radius*1.64);
        }
        ctx.restore();
      });
      ctx.save();ctx.beginPath();ctx.arc(b.cx,b.cy,b.stitchRadius,0,Math.PI*2);
      ctx.strokeStyle=this.hex('stitching',state);ctx.lineWidth=b.stitchWidth;ctx.lineCap='round';ctx.setLineDash(b.dash);ctx.stroke();ctx.restore();
    }
    if (D.bulletBox) this.drawWristBadge(ctx, bulletSel, mirror);
    // One part, or the panels that are one piece of leather together (a
    // finger under its flag): every one of them lights up.
    const lit = highlight ? (highlight.ids || [highlight.id]).map(id => ({ ...highlight, id })) : [];
    for (const highlight of lit) if (highlight.id && this.imgs[highlight.id] && D.bbox[highlight.id]) {
      const shape = highlight.shapes?.[highlight.id];
      if (shape) {
        ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.globalCompositeOperation = 'source-atop'; ctx.globalAlpha = highlight.amount;
        ctx.drawImage(shape, 0, 0); ctx.restore();
        continue;
      }
      let c = this.tinted(mirror && highlight.id==='embroidery' && D.embroideryLHT ? D.embroideryLHT : highlight.id, '#ffffff',highlight.id);
      // the web's own lacing and thread are not on this side to light up
      if (D.webBlank && (highlight.id === 'stitching' || highlight.id === 'laces' && !this.webEstimate())) c = this.outside(c, D.webBlank.reach);
      else if (D.webBlank && highlight.id === 'laces') c = this.outside(c, this.imgs[D.thumbWebEstimates.hWebTies.mask]);
      // Selection must cover restored leather under the original lettering,
      // while the relocated embroidered artwork keeps its own ownership.
      if(mirror && D.leftyRingHeals?.[highlight.id]){
        const combined=document.createElement('canvas');combined.width=D.w;combined.height=D.h;
        const g=combined.getContext('2d');g.drawImage(c,c._ox,c._oy);
        const fill=this.tinted(D.leftyRingHeals[highlight.id],'#ffffff',highlight.id);g.drawImage(fill,fill._ox,fill._oy);
        if(D.embroideryLHT && this.imgs[D.embroideryLHT]){g.globalCompositeOperation='destination-out';g.drawImage(this.imgs[D.embroideryLHT],0,0);}
        combined._ox=combined._oy=0;c=combined;
      }
      if (D.surfaceDetails?.length) {
        const combined=document.createElement('canvas');combined.width=D.w;combined.height=D.h;
        const g=combined.getContext('2d');g.drawImage(c,c._ox,c._oy);
        g.globalCompositeOperation='destination-out';
        for (const [asset] of D.surfaceDetails) g.drawImage(this.imgs[asset],0,0);
        // Follow the same visible stacking as the coloured details: a panel
        // highlight cannot bleed through its Welting or overlying Stitching.
        for (const [asset,role] of D.surfaceDetails) {
          g.globalCompositeOperation=role===highlight.id?'source-over':'destination-out';
          const part=this.tinted(asset,'#ffffff',asset,role);
          g.drawImage(part,part._ox,part._oy);
        }
        combined._ox=0;combined._oy=0;c=combined;
      }
      if (thumbInsert) {
        const key = 'thumb-highlight|' + this.web + '|' + highlight.id;
        let fitted = this.cache.get(key);
        if (!fitted) {
          fitted = document.createElement('canvas'); fitted.width = D.w; fitted.height = D.h;
          const g = fitted.getContext('2d');
          g.drawImage(c, c._ox, c._oy);
          g.globalCompositeOperation = 'destination-out';
          g.drawImage(this.imgs[thumbInsert.cut], 0, 0);
          g.globalCompositeOperation = 'source-over';
          const part = {web:'leather',laces:'laces',stitching:'stitching',palm:'palm'}[highlight.id];
          if (part && thumbInsert[part]) {
            const layer = this.tinted(thumbInsert[part], '#ffffff');
            g.drawImage(layer, layer._ox, layer._oy);
          }
          fitted._ox = 0; fitted._oy = 0;
          this.cache.set(key, fitted);
        }
        c = fitted;
      }
      if (palmInsert) {
        const P = D.palmWebs, key = 'palm-highlight|' + this.web + '|' + highlight.id;
        let fitted = this.cache.get(key);
        if (!fitted) {
          fitted = document.createElement('canvas'); fitted.width = D.w; fitted.height = D.h;
          const g = fitted.getContext('2d');
          g.drawImage(c, c._ox, c._oy);
          g.globalCompositeOperation = 'destination-out';
          g.drawImage(this.imgs[P.footprint.asset + '#alpha'], 0, 0);
          const part = Object.keys(P.roles).find(k => P.roles[k] === highlight.id);
          const asset = highlight.id === 'palm' && palmInsert.palmSupport
            ? palmInsert.palmSupport.asset : part && palmInsert.parts[part].asset;
          if (asset) {
            const s = document.createElement('canvas'); s.width = D.w; s.height = D.h;
            const gs = s.getContext('2d'), l = this.tinted(asset, '#ffffff');
            if(part==='laces'){gs.save();gs.beginPath();gs.rect(0,0,D.w,D.h);gs.moveTo(0,0);gs.lineTo(605,0);gs.lineTo(605,93);gs.lineTo(0,365);gs.closePath();gs.clip('evenodd');gs.drawImage(l,l._ox,l._oy);gs.restore();}
            else gs.drawImage(l, l._ox, l._oy);
            gs.globalCompositeOperation = 'destination-in';
            gs.drawImage(this.imgs[P.footprint.asset + '#alpha'], 0, 0);
            gs.globalCompositeOperation = 'destination-out';
            gs.drawImage(this.imgs[P.protected.asset + '#alpha'], 0, 0);
            g.globalCompositeOperation = 'source-over';
            g.drawImage(s, 0, 0);
          }
          fitted._ox = 0; fitted._oy = 0;
          this.cache.set(key, fitted);
        }
        c = fitted;
      }
      // A new web attachment hides the underlying leather's selection and
      // participates in the lace selection at its actual rendered position.
      const attachment = this.webAttachment('#ffffff');
      if (attachment) {
        const fitted = document.createElement('canvas'); fitted.width = D.w; fitted.height = D.h;
        const g = fitted.getContext('2d'); g.drawImage(c, c._ox, c._oy);
        g.globalCompositeOperation = 'destination-out'; g.drawImage(attachment, 0, 0);
        if (highlight.id === 'laces') {
          g.globalCompositeOperation = 'source-over'; g.drawImage(attachment, 0, 0);
        }
        fitted._ox = fitted._oy = 0; c = fitted;
      }
      // Broad folded web tabs cover the threaded lace and use web ownership.
      if (swap?.webLoops && this.imgs[swap.webLoops]) {
        const fitted=document.createElement('canvas');fitted.width=D.w;fitted.height=D.h;
        const g=fitted.getContext('2d');g.drawImage(c,c._ox,c._oy);
        g.globalCompositeOperation='destination-out';g.drawImage(this.imgs[swap.webLoopFootprint],0,0);
        if(highlight.id==='web') {g.globalCompositeOperation='source-over';
          for(const key of[swap.webLoops,swap.webLoopRoots])if(key){const loops=this.tinted(key,'#ffffff',key,'web');g.drawImage(loops,loops._ox,loops._oy);}}
        if(highlight.id==='laces') {
          const lace=document.createElement('canvas');lace.width=D.w;lace.height=D.h;
          const l=lace.getContext('2d'),layer=this.tinted(swap.laceweb,'#ffffff',swap.laceweb,'laces');l.drawImage(layer,layer._ox,layer._oy);
          l.globalCompositeOperation='destination-in';l.drawImage(this.imgs[swap.webLoopFootprint],0,0);
          l.globalCompositeOperation='destination-out';if(swap.webfinger)l.drawImage(this.imgs[swap.webfinger],0,0);
          if(swap.loopLaces){l.globalCompositeOperation='source-over';const ends=this.tinted(swap.loopLaces,'#ffffff',swap.loopLaces,'laces');l.drawImage(ends,ends._ox,ends._oy);l.globalCompositeOperation='destination-out';}
          l.drawImage(this.imgs[swap.webLoops],0,0);
          if(swap.webLoopRoots)l.drawImage(this.imgs[swap.webLoopRoots],0,0);
          g.globalCompositeOperation='source-over';g.drawImage(lace,0,0);
        }
        fitted._ox=fitted._oy=0;c=fitted;
      }
      if(highlight.id==='laces'&&D.cleanLeftLace){const fitted=document.createElement('canvas');fitted.width=D.w;fitted.height=D.h;const g=fitted.getContext('2d');g.drawImage(c,c._ox,c._oy);const lace=this.tinted(D.cleanLeftLace,'#ffffff',D.cleanLeftLace,'laces');g.drawImage(lace,lace._ox,lace._oy);fitted._ox=fitted._oy=0;c=fitted;}
      // Selection feedback follows the same visible overlap as the leather.
      // Preserve the pad's binding/lining overlap; the hood covers both.
      c = this.underPad(c, this.pad === 'pad'
        && ['binding', 'lining'].includes(highlight.id) ? D.padBindingUnder || D.padUnder : null);
      const fingerThread = D.fingerThread?.[this.pad];
      if (highlight.id === 'stitching' && fingerThread && this.imgs[fingerThread]) {
        const combined = document.createElement('canvas'); combined.width = D.w; combined.height = D.h;
        const g = combined.getContext('2d'); g.drawImage(c, c._ox, c._oy);
        const thread = this.tinted(fingerThread, '#ffffff');
        g.drawImage(thread, thread._ox, thread._oy);
        combined._ox = combined._oy = 0; c = combined;
      }
      ctx.save();
      if (mergeIndex && this.flagMount() && this.flagImg && this.flagCover) {
        const clipped = document.createElement('canvas'); clipped.width = D.w; clipped.height = D.h;
        const g = clipped.getContext('2d'); g.drawImage(c, c._ox, c._oy);
        g.globalCompositeOperation = 'destination-out'; g.drawImage(this.flagCover, 0, 0);
        clipped._ox = clipped._oy = 0; c = clipped;
      }
      // A highlight may recolour this fitted web, but cannot grow its alpha fringe.
      ctx.globalCompositeOperation = swap?.webLoops || D.surfaceDetails?.length ? 'source-atop' : 'screen';
      ctx.globalAlpha = highlight.amount;
      ctx.drawImage(c, c._ox, c._oy);
      ctx.restore();
    }
    if (this.imgs.lining && this.DATA.assets.lining?.includes('_refined')) {
      const lining=this.underPad(this.tinted('lining',this.hex('lining',state)),this.pad==='pad'?D.padBindingUnder||D.padUnder:null);
      ctx.drawImage(lining,lining._ox,lining._oy);
      const shade=this.cavityShade('lining');
      if(shade){const o=this.underPad(shade,this.pad==='pad'?D.padBindingUnder||D.padUnder:null);ctx.drawImage(o,o._ox,o._oy);}
    }
    if (this.imgs.binding_thread_detail) {
      const thread=this.underPad(this.tinted('binding_thread_detail',this.hex('stitching',state)),this.pad==='pad'?D.padBindingUnder||D.padUnder:null);
      ctx.drawImage(thread,thread._ox,thread._oy);
    }
    if (this.imgs.master_pinky_openings) {
      ctx.save();ctx.globalCompositeOperation='destination-out';
      ctx.drawImage(this.sparePad(this.imgs.master_pinky_openings),0,0);ctx.restore();
    }
    // Source-photographed H web relief: bars, raised rails and thread belong
    // to web/stitching even where the legacy segmentation labelled a sidewall palm.
    if (this.view === 'thumb' && !this.web && !this.webMarked && D.nativeHDetail) {
      const h = D.nativeHDetail;
      ctx.save(); ctx.globalCompositeOperation = 'destination-out';
      ctx.drawImage(this.imgs[h.cut], 0, 0); ctx.restore();
      for (const [asset, zone] of [[h.leather, 'web'], [h.stitching, 'stitching']]) {
        const layer = this.tinted(asset, this.hex(zone, state), zone);
        ctx.drawImage(layer, layer._ox, layer._oy);
      }
      // The native highlight is below this replacement; restore its editing
      // feedback on the repaired owner layers without changing proof renders.
      if (highlight && ['web', 'stitching'].includes(highlight.id)) {
        const asset = highlight.id === 'web' ? h.leather : h.stitching;
        const bright = this.tinted(asset, '#ffffff', highlight.id);
        const local = document.createElement('canvas'); local.width=D.w; local.height=D.h;
        const g=local.getContext('2d'); g.drawImage(bright,bright._ox,bright._oy);
        if(highlight.id==='web') {
          g.globalCompositeOperation='destination-out'; g.drawImage(this.imgs[h.stitching],0,0);
        }
        ctx.save(); ctx.globalCompositeOperation='screen'; ctx.globalAlpha=highlight.amount;
        ctx.drawImage(local,0,0); ctx.restore();
      }
    }
    // User-traced native H thumb openings expose the page background.
    // Apply after material layers so hidden palm/body backing cannot fill them.
    if (this.view === 'thumb' && !this.web && !this.webMarked
        && D.nativeHTransparentWindows && this.imgs[D.nativeHTransparentWindows]) {
      ctx.save(); ctx.globalCompositeOperation = 'destination-out';
      ctx.drawImage(this.imgs[D.nativeHTransparentWindows], 0, 0); ctx.restore();
    }
    // The web's place on a side that has no picture of this web: a plain,
    // lightly hatched shape behind the glove. It keeps the glove's outline
    // whole and says a web goes here, without drawing one.
    // Where this web has been estimated for this side (carried over from its
    // palm side, see derive_thumb_web_estimates.py) it is drawn there instead,
    // still behind the glove: the traced fingers and thumb hide what they cover.
    const estimate = D.webBlank ? this.webEstimate() : null;
    if (D.webBlank) {
      ctx.save(); ctx.globalCompositeOperation = 'destination-over';
      if (estimate) for (const [part, zone] of ESTIMATE_PARTS) {
        if (!estimate[part]) continue;
        const layer = this.tinted(estimate[part], this.hex(zone, state), zone, zone);
        ctx.drawImage(layer, layer._ox, layer._oy);
      } else ctx.drawImage(this.webPlace(D.webBlank), 0, 0);
      ctx.restore();
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.sealSeams?.(ctx, mirror);   // (a bare draw in a test has no renderer around it)
    this.formLight?.(ctx, mirror);
    if (onTrace && this.imgs[swap.web]) this.seamShade?.(ctx, mirror, swap, null);
    if (D.tracedSeams && this.view === 'palm' && this.imgs.palm) this.fingerShade?.(ctx, mirror, shade(this.hex('palm', state), -.58));
  }

  thumbLogoTile(badge, colour, gold) {
    const key = ['thumb-s', badge.asset, colour, gold].join('|');
    const cached = this.cache.get(key);
    if (cached) return cached;
    const [sx, sy, sw, sh] = badge.sourceBox;
    const tile = document.createElement('canvas');
    tile.width = tile.height = 2 * badge.radius;
    const ctx = tile.getContext('2d');
    ctx.drawImage(this.imgs[badge.asset], sx, sy, sw, sh, 0, 0, tile.width, tile.height);
    const image = ctx.getImageData(0, 0, tile.width, tile.height);
    const rgba = image.data;
    const base = colour === '#17161A' ? null : colour.slice(1).match(/../g).map(h => parseInt(h, 16));
    // The bright stitched S and dark leather have separate ranges in the
    // registered photo. Fade over the anti-aliased edge of the stitched face.
    for (let i = 0; i < rgba.length; i += 4) {
      const light = (.2126 * rgba[i] + .7152 * rgba[i+1] + .0722 * rgba[i+2]);
      const coverage = Math.min(1, Math.max(0, (light - 73) / 58));
      if (base && coverage < 1) {
        // Preserve the photographed leather grain around the metallic S.
        // The black leather averages 37; cap highlights at the edge of the S.
        const grain = (Math.min(55, light) - 37) * 0.75;
        for (let channel = 0; channel < 3; channel++) {
          const j = i + channel;
          rgba[j] = coverage * rgba[j] + (1 - coverage) * (base[channel] + grain);
        }
      }
      if (gold) {
        rgba[i] += coverage * (28 + .04 * light);
        rgba[i+1] += coverage * (11 - .015 * light);
        rgba[i+2] -= coverage * (.36 * light);
      }
    }
    ctx.putImageData(image, 0, 0);
    this.cache.set(key, tile);
    return tile;
  }

  drawNameEmbroidery(ctx, name, mirror, thumbBounds = THUMB_EMBROIDERY_BOUNDS) {
    // These lanes sit on Back 2 and Back 9 in the registered side photos.
    const D = this.DATA;
    const thumb = D.view === 'thumb' && D.w === 822 && D.h === 1100;
    const mount = thumb
      ? thumbBounds
      : D.view === 'pinky' && D.w === 737 && D.h === 1100
        ? { x: 151, y: 534, angle: 1.30, width: 364, height: 62 }
        : null;
    if (!mount || !name.text) return;
    const { x, y, angle, width, height } = mount;
    const style = name.style.split(' ')[0];
    const face = style === 'Script' ? '"SSK Script", cursive' : style === 'Brush' ? '"SSK Brush", cursive'
      : style === 'Kanji' ? '"Hiragino Mincho ProN", "Yu Mincho", "Noto Serif CJK JP", serif' : 'Arial, sans-serif';
    const weight = style === 'Block' || style === 'Kanji' ? 700 : 400;
    const font = size => `${weight} ${size}px ${face}`;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.translate(mirror ? D.w - x : x, y);
    ctx.rotate(mirror ? -angle : angle);
    ctx.beginPath();
    ctx.rect(-width / 2, -height / 2, width, height);
    ctx.clip();
    ctx.globalCompositeOperation = 'source-atop';
    const referenceSize = 42;
    ctx.font = font(referenceSize);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    const metrics = ctx.measureText(name.text);
    const inkWidth = metrics.actualBoundingBoxLeft + metrics.actualBoundingBoxRight;
    const inkHeight = metrics.actualBoundingBoxAscent + metrics.actualBoundingBoxDescent;
    const availableWidth = width - 10;
    const availableHeight = height - 6;
    if (inkHeight <= 0 || availableWidth <= 0 || availableHeight <= 0) { ctx.restore(); return; }
    const scale = Math.min(3,
      availableWidth / Math.max(1, inkWidth),
      availableHeight / inkHeight);
    ctx.font = font(referenceSize * scale);
    const measured = ctx.measureText(name.text);
    const baseline = (measured.actualBoundingBoxAscent - measured.actualBoundingBoxDescent) / 2;
    const centre = (measured.actualBoundingBoxLeft - measured.actualBoundingBoxRight) / 2;
    ctx.fillStyle = name.main;
    if (name.style.endsWith('Outline')) {
      ctx.lineWidth = 2.4;
      ctx.lineJoin = 'round';
      ctx.strokeStyle = name.accent;
      ctx.strokeText(name.text, centre, baseline);
    } else if (name.style.endsWith('Shadow')) {
      ctx.fillStyle = name.accent;
      ctx.fillText(name.text, centre + 1.8, baseline + 1.8);
      ctx.fillStyle = name.main;
    }
    ctx.fillText(name.text, centre, baseline);
    ctx.restore();
  }

  // Two traced parts that share an edge are each drawn with a soft edge, and
  // where two soft edges meet the page shows through as a pale hairline.
  // Inside the glove those pixels are filled from behind with the colours
  // right beside them. The outline and real openings are left alone: only
  // pixels with glove all around them count as inside.
  sealSeams(ctx, mirror) {
    const D = this.DATA, canvas = ctx.canvas;
    if (!D.tracedSeams || !canvas || canvas.width !== D.w || canvas.height !== D.h) return;
    const w = D.w, h = D.h, N = w * h;
    const key = ['seal', this.view, this.web || '', this.webMarked ? 1 : 0, this.pad || '', mirror ? 1 : 0].join('|');
    let seal = this.formShades.get(key);
    if (!seal || seal.data !== D) {
      const body = ctx.getImageData(0, 0, w, h).data;
      const a = new Float32Array(N);
      for (let i = 0; i < N; i++) a[i] = body[i * 4 + 3] / 255;
      softBlur(a, w, h, 2);
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      const g = c.getContext('2d'), out = g.createImageData(w, h);
      for (let i = 0; i < N; i++) if (a[i] > .66 && body[i * 4 + 3] < 255) out.data[i * 4 + 3] = 255;
      g.putImageData(out, 0, 0);
      seal = { canvas: c, data: D, layer: document.createElement('canvas') };
      seal.layer.width = w; seal.layer.height = h;
      this.formShades.set(key, seal);
      if (this.formShades.size > 24) this.formShades.delete(this.formShades.keys().next().value);
    }
    const g = seal.layer.getContext('2d');
    g.globalCompositeOperation = 'copy'; g.drawImage(canvas, 1, 0);
    g.globalCompositeOperation = 'source-over';
    g.drawImage(canvas, -1, 0); g.drawImage(canvas, 0, 1); g.drawImage(canvas, 0, -1);
    for (const d of [2, 3]) { g.drawImage(canvas, d, 0); g.drawImage(canvas, -d, 0); g.drawImage(canvas, 0, d); g.drawImage(canvas, 0, -d); }
    g.globalCompositeOperation = 'destination-in'; g.drawImage(seal.canvas, 0, 0);
    ctx.save(); ctx.globalCompositeOperation = 'destination-over';
    ctx.drawImage(seal.layer, 0, 0); ctx.restore();
  }

  // A cut-out web does not meet the fingers pixel for pixel: slivers of the
  // page show through along the seam. Openings narrower than a lace, within
  // the web's own reach, are filled behind the glove from the leather right
  // beside them, so they read as that leather. Real windows stay open.
  seamShade(ctx, mirror, swap, colour) {
    const web = this.imgs[swap.web], w = this.DATA.w;
    this.gapShade(ctx, ['seam', this.web, this.pad || '', mirror ? 1 : 0].join('|'), web, 6, colour, g => {
      g.globalCompositeOperation = 'destination-in';
      if (mirror) g.setTransform(-1, 0, 0, 1, w, 0);
      g.drawImage(webFootprint(web).reach, 0, 0);
    });
  }

  // Between the fingers of the palm the page shows through a slit. On a
  // glove the finger walls are there, in shadow. Slits well inside the glove
  // are filled behind it with the palm's colour in shade; the web's windows
  // and everything along the outline stay as drawn.
  fingerShade(ctx, mirror, colour) {
    const D = this.DATA, w = D.w, h = D.h;
    if (!D.tracedSeams || this.view !== 'palm') return;
    const web = D.bbox.web;
    this.gapShade(ctx, ['slit', this.web || '', this.pad || '', mirror ? 1 : 0].join('|'), this.imgs.palm, Math.round(h / 175), colour, (g, deep) => {
      g.globalCompositeOperation = 'destination-in'; g.drawImage(deep, 0, 0);
      if (web) {
        g.globalCompositeOperation = 'destination-out'; g.fillStyle = '#000';
        const x0 = web[0] - 12, x1 = web[2] + 12;
        g.fillRect(mirror ? w - x1 : x0, 0, x1 - x0, h);
      }
    }, Math.round(h / 58));
  }

  // The shared work: openings up to twice `reach` wide, closed behind the
  // glove in one colour. `limit` cuts the fill down to where it belongs; with
  // `depth` it is handed a mask of the pixels that have glove all around them.
  gapShade(ctx, key, source, reach, colour, limit, depth = 0) {
    const D = this.DATA, w = D.w, h = D.h, N = w * h;
    let seam = this.formShades.get(key);
    if (!seam || seam.data !== D || seam.source !== source) {
      const body = ctx.getImageData(0, 0, w, h).data;
      const a = new Float32Array(N);
      for (let i = 0; i < N; i++) a[i] = body[i * 4 + 3] >= 128 ? 1 : 0;
      let deep = null;
      if (depth) {
        const around = softBlur(Float32Array.from(a), w, h, depth);
        deep = document.createElement('canvas'); deep.width = w; deep.height = h;
        const gd = deep.getContext('2d'), dp = gd.createImageData(w, h);
        for (let i = 0; i < N; i++) if (around[i] > .8) dp.data[i * 4 + 3] = 255;
        gd.putImageData(dp, 0, 0);
      }
      softBlur(a, w, h, reach); for (let i = 0; i < N; i++) a[i] = a[i] > .1 ? 1 : 0;
      softBlur(a, w, h, reach);
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      const g = c.getContext('2d'), out = g.createImageData(w, h);
      for (let i = 0; i < N; i++) if (a[i] > .9 && body[i * 4 + 3] < 255) out.data[i * 4 + 3] = 255;
      g.putImageData(out, 0, 0);
      limit(g, deep);
      seam = { canvas: c, data: D, source, tint: document.createElement('canvas') };
      seam.tint.width = w; seam.tint.height = h;
      this.formShades.set(key, seam);
      if (this.formShades.size > 24) this.formShades.delete(this.formShades.keys().next().value);
    }
    if (colour === null) {
      // filled from the leather right beside it, nearest first, so it is that leather
      const g = seam.tint.getContext('2d'), canvas = ctx.canvas;
      g.globalCompositeOperation = 'copy'; g.drawImage(canvas, 0, 0);
      g.globalCompositeOperation = 'destination-over';
      for (let d = 1; d <= 8; d++) for (const [dx, dy] of [[1,0],[-1,0],[0,1],[0,-1],[1,1],[-1,-1],[1,-1],[-1,1]]) g.drawImage(canvas, dx * d, dy * d);
      g.globalCompositeOperation = 'destination-in'; g.drawImage(seam.canvas, 0, 0);
      seam.colour = null;
    } else if (seam.colour !== colour) {
      const g = seam.tint.getContext('2d');
      g.globalCompositeOperation = 'copy'; g.drawImage(seam.canvas, 0, 0);
      g.globalCompositeOperation = 'source-in'; g.fillStyle = colour; g.fillRect(0, 0, w, h);
      seam.colour = colour;
    }
    ctx.save(); ctx.globalCompositeOperation = 'destination-over';
    ctx.drawImage(seam.tint, 0, 0); ctx.restore();
  }

  // The palm and the two side views are a few large traced panels, each one
  // even colour, and they read as cut paper beside the back. This gives them
  // the light a rounded glove has: the leather falls away into shade toward
  // the outline, and sits a little darker along its seams. The palm also
  // sinks into its pocket, and its outline is taken with the web's windows
  // closed so no shade gathers around them. Shadow only, laid over what is
  // drawn, so no colour, edge or ownership changes. Colours do not move it:
  // it is kept per view, web, pad and hand.
  formLight(ctx, mirror) {
    const D = this.DATA;
    if (!D.tracedSeams || !['palm', 'pinky', 'thumb'].includes(this.view)) return;
    const palm = this.view === 'palm';
    const key = ['form', this.view, this.web || '', this.webMarked ? 1 : 0, this.pad || '', mirror ? 1 : 0].join('|');
    let shade = this.formShades.get(key);
    if (!shade || shade.data !== D) {
      const w = D.w, h = D.h, N = w * h;
      const body = ctx.getImageData(0, 0, w, h).data;
      const inside = new Float32Array(N), seams = new Float32Array(N);
      for (let i = 0; i < N; i++) inside[i] = body[i * 4 + 3] / 255;
      // seams: welting and binding, as drawn (mirrored with the glove)
      const m = document.createElement('canvas'); m.width = w; m.height = h;
      const gm = m.getContext('2d', { willReadFrequently: true });
      if (mirror) gm.setTransform(-1, 0, 0, 1, w, 0);
      for (const id of ['welting', 'binding']) if (this.imgs[id]) gm.drawImage(this.imgs[id], 0, 0);
      const seam = gm.getImageData(0, 0, w, h).data;
      for (let i = 0; i < N; i++) seams[i] = seam[i * 4 + 3] / 255;
      let pocket = null;
      if (palm) {
        const close = Math.round(h / 37);       // wider than half a web window
        for (let i = 0; i < N; i++) inside[i] = inside[i] >= .5 ? 1 : 0;
        softBlur(inside, w, h, close); for (let i = 0; i < N; i++) inside[i] = inside[i] > .03 ? 1 : 0;
        softBlur(inside, w, h, close); for (let i = 0; i < N; i++) inside[i] = inside[i] > .9 ? 1 : 0;
        // the pocket lies in the palm, a third of the way toward the web
        const p = D.bbox.palm, v = D.bbox.web;
        if (p && v) {
          const px = (p[0] + p[2]) / 2, py = (p[1] + p[3]) / 2;
          const x = px + ((v[0] + v[2]) / 2 - px) * .34, y = py + ((v[1] + v[3]) / 2 - py) * .34;
          pocket = { x: mirror ? w - x : x, y, r: (p[2] - p[0]) * .3 };
        }
      }
      softBlur(inside, w, h, palm ? Math.round(h / 42) : 20); softBlur(seams, w, h, 5);
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      const g = c.getContext('2d'), out = g.createImageData(w, h);
      for (let i = 0; i < N; i++) {
        if (!body[i * 4 + 3]) continue;
        const rim = Math.min(1, Math.max(0, (1 - inside[i]) * 2));           // 1 at the outline, 0 well inside
        const fold = Math.max(0, seams[i] - seam[i * 4 + 3] / 255 * .6);     // beside a seam, not on it
        let deep = 0;
        if (pocket) {
          const dx = (i % w - pocket.x) / pocket.r, dy = (((i / w) | 0) - pocket.y) / pocket.r;
          deep = Math.exp(-(dx * dx + dy * dy) * 1.4) * .11;
        }
        out.data[i * 4 + 3] = Math.round(255 * Math.min(.3, rim * rim * .22 + fold * .2 + deep));
      }
      g.putImageData(out, 0, 0);
      shade = { canvas: c, data: D };
      this.formShades.set(key, shade);
      if (this.formShades.size > 24) this.formShades.delete(this.formShades.keys().next().value);
    }
    ctx.save(); ctx.globalCompositeOperation = 'source-atop';
    ctx.drawImage(shade.canvas, 0, 0); ctx.restore();
  }

  // Who owns each pixel of the back view, read off draw() itself. The id map
  // is the calibration glove's segmentation: once another web, the approved
  // H tracing, a pad or a flag is drawn, a click there lands on whatever used
  // to be underneath. Here each role is drawn dark against a light glove, and
  // a pixel belongs to the role that changes it most — so a click selects the
  // colour it will actually change. A pixel no colour reaches (an open
  // window, the pad, the flag, the bullet) picks nothing. Colours do not move
  // ownership, so the map is kept per web, pad, hand, flag and bullet, in
  // canvas space: the mirrored render is read as drawn, nothing is folded.
  // What a part really covers on a glove with another web: the picture is drawn
  // with that part lightest and darkest, and the difference is its shape. The
  // stored plates only know the H-web, so they lit up its openings as well.
  litShape(id, bullet, flag, mirror) {
    const D = this.DATA, zone = D.zones.find(z => z.id === id);
    if (!zone) return null;
    const key = ['lit', id, this.view, this.web, this.pad || '', this.materialSelectionKey || '', mirror ? 1 : 0,
      flag && this.flagImg ? this.flagSrc + ':' + this.flagPosition : '', bullet ?? ''].join('|');
    const kept = this.cache.get(key);
    if (kept) return kept;
    const lum = h => { const n = parseInt(h.slice(1), 16);
      return 0.299 * (n >> 16 & 255) + 0.587 * (n >> 8 & 255) + 0.114 * (n & 255); };
    const ends = group => { const s = [...D.palettes[group]].sort((a, b) => lum(b[2]) - lum(a[2])); return [s[0][0], s[s.length - 1][0]]; };
    const light = Object.fromEntries(D.zones.map(z => [z.id, ends(z.group)[0]]));
    const c = document.createElement('canvas'); c.width = D.w; c.height = D.h;
    const g = c.getContext('2d', { willReadFrequently: true });
    const render = s => { this.draw(g, s, bullet, null, flag, mirror); return g.getImageData(0, 0, D.w, D.h); };
    const a = render(light).data, out = render({ ...light, [id]: ends(zone.group)[1] }), b = out.data;
    for (let i = 0; i < b.length; i += 4) {
      const v = Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2]));
      b[i + 3] = v < 6 ? 0 : Math.min(a[i + 3], v * 3);
      b[i] = b[i + 1] = b[i + 2] = 255;
    }
    g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
    g.clearRect(0, 0, D.w, D.h); g.putImageData(out, 0, 0);
    c._ox = c._oy = 0;
    this.cache.set(key, c);
    return c;
  }
  backOwners(mirror) {
    const D = this.DATA, [bullet, flag] = this._drawn || [null, false];
    // These compact maps survive view/colour changes, unlike full RGBA tint
    // surfaces. Bound to eight maps (~8 MB) and invalidate on source changes.
    if (this.ownerData !== D || this.ownerImages !== this.imgs) {
      this.ownerMaps.clear(); this.ownerData = D; this.ownerImages = this.imgs;
    }
    const key = ['own', this.materialSelectionKey || '{}', this.web || '', this.pad || '', mirror ? 1 : 0,
      flag && this.flagMount() && this.flagImg ? this.flagSrc + ':' + this.flagPosition : '', bullet ?? ''].join('|');
    let own = this.ownerMaps.get(key);
    if (own) { this.ownerMaps.delete(key); this.ownerMaps.set(key, own); return own; }
    const lum = h => { const n = parseInt(h.slice(1), 16);
      return 0.299 * (n >> 16 & 255) + 0.587 * (n >> 8 & 255) + 0.114 * (n & 255); };
    const ends = {};
    for (const [grp, pal] of Object.entries(D.palettes)) {
      const s = [...pal].sort((a, b) => lum(b[2]) - lum(a[2]));
      ends[grp] = [s[0][0], s[s.length - 1][0]];
    }
    const light = Object.fromEntries(D.zones.map(z => [z.id, ends[z.group][0]]));
    const c = document.createElement('canvas'); c.width = D.w; c.height = D.h;
    const g = c.getContext('2d', { willReadFrequently: true });
    const render = s => {
      this.draw(g, s, bullet, null, flag, mirror);
      return g.getImageData(0, 0, D.w, D.h).data;
    };
    const base = render(light), N = D.w * D.h;
    own = new Uint8Array(N);
    const best = new Uint8Array(N);
    for (const z of D.zones) {
      const d = render({ ...light, [z.id]: ends[z.group][1] });
      for (let j = 0, i = 0; j < N; j++, i += 4) {
        if (base[i + 3] < 128) continue;
        const v = Math.max(Math.abs(d[i] - base[i]), Math.abs(d[i + 1] - base[i + 1]),
                           Math.abs(d[i + 2] - base[i + 2]));
        if (v >= 2 && v > best[j]) { best[j] = v; own[j] = z.n; }
      }
    }
    this.ownerMaps.set(key, own);
    if (this.ownerMaps.size > 8) this.ownerMaps.delete(this.ownerMaps.keys().next().value);
    return own;
  }

  // The id map is of the right-handed glove, so a click on a mirrored render
  // has to be folded back before it is looked up, or every panel selects the
  // one opposite it.
  zoneAt(x, y, mirror = false) {
    const fit = this.views?.[this.view]?.DATA.fittedWebs?.[this.web];
    if (!fit || !this.views[this.view].imgs[fit.image]) return this.bodyZoneAt(x, y, mirror);
    const [left, top, right, bottom] = fit.box;
    const px = mirror ? this.DATA.w - 1 - Math.floor(x) : Math.floor(x);
    const py = Math.floor(y);
    if (px >= left && px < right && py >= top && py < bottom) {
      const { pixels, roles, cut, light } = this.fittedPixels(fit);
      const at = ((py - top) * pixels.width + px - left) * 4;
      if (pixels.data[at + 3] >= 128) {
        const lace = roles[at + (light ? 0 : 1)], thread = roles[at + (light ? 1 : 0)];
        if (lace > 127) return 'laces';
        if (thread > 127) return 'stitching';
        return 'web';
      }
      if (cut[at + 3] >= 128) return light && roles[at + 2] ? 'web' : null;
    }
    const web = this.web, marked = this.webMarked;
    this.web = null;
    this.webMarked = false;
    try { return this.bodyZoneAt(x, y, mirror); }
    finally { this.web = web; this.webMarked = marked; }
  }

  bodyZoneAt(x, y, mirror = false) {
    this.syncNativeHContour();
    const D = this.DATA;
    if (this.view === 'back') {
      if (x < 0 || y < 0 || x >= D.w || y >= D.h) return null;
      const n = this.backOwners(mirror)[(y | 0) * D.w + (x | 0)];
      return n ? D.zones.find(z => z.n === n)?.id || null : null;
    }
    if (mirror) x = D.w - 1 - x;
    if (x < 0 || y < 0 || x >= D.w || y >= D.h) return null;
    // The web is not drawn on this side: its place picks nothing, and neither
    // do the web's own lacing and thread that went with it.
    // An estimated web picks its own parts wherever the glove does not cover it.
    if (D.webBlank) {
      const at = (y | 0) * D.w + (x | 0);
      const n = this.idData[at * 4], id = D.zones.find(z => z.n === n)?.id;
      let open = !id || id === 'web';
      if (id === 'stitching' || id === 'laces' && !this.webEstimate()) {
        let reach = this.cache.get('hit|web-reach');
        if (!reach) { reach = D.webBlank.reach.getContext('2d').getImageData(0, 0, D.w, D.h).data; this.cache.set('hit|web-reach', reach); }
        if (reach[at * 4 + 3] >= 128) open = true;
      }
      const covers = id => {
        const key = 'hit|' + id;
        let cover = this.cache.get(key);
        if (!cover) {
          const c = document.createElement('canvas'); c.width = D.w; c.height = D.h;
          const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(this.imgs[id], 0, 0);
          const px = g.getImageData(0, 0, D.w, D.h).data; cover = new Uint8Array(D.w * D.h);
          for (let i = 0; i < cover.length; i++) cover[i] = px[i * 4 + 3];
          this.cache.set(key, cover);
        }
        return cover[at] >= 128;
      };
      if (id === 'laces' && this.webEstimate()) for (const [zone, heal] of Object.entries(D.thumbWebEstimates.hWebTies.heal)) if (covers(heal)) return zone;
      if (open) {
        const estimate = this.webEstimate();
        if (estimate) for (const [part, zone] of ESTIMATE_PARTS) {
          if (estimate[part] && covers(estimate[part])) return zone;
        }
        return null;
      }
    }
    if (this.view === 'thumb' && !this.web && !this.webMarked && !D.nativeHDetail && D.nativeHWhiteWindows
        && this.imgs[D.nativeHWhiteWindows]) {
      const n = this.idData[((y | 0) * D.w + (x | 0)) * 4];
      if (D.zones.find(z => z.n === n)?.id === 'palm') {
        const key = 'hit|' + D.nativeHWhiteWindows;
        let data = this.cache.get(key);
        if (!data) {
          const c = document.createElement('canvas'); c.width = D.w; c.height = D.h;
          const g = c.getContext('2d'); g.drawImage(this.imgs[D.nativeHWhiteWindows], 0, 0);
          data = g.getImageData(0, 0, D.w, D.h).data; this.cache.set(key, data);
        }
        if (data[((y | 0) * D.w + (x | 0)) * 4 + 3] >= 128) return null;
      }
    }
    if (this.view === 'thumb' && !this.web && !this.webMarked && D.nativeHTransparentWindows
        && this.imgs[D.nativeHTransparentWindows]) {
      const n = this.idData[((y | 0) * D.w + (x | 0)) * 4];
      {
        const key = 'hit|' + D.nativeHTransparentWindows;
        let data = this.cache.get(key);
        if (!data) {
          const c = document.createElement('canvas'); c.width = D.w; c.height = D.h;
          const g = c.getContext('2d'); g.drawImage(this.imgs[D.nativeHTransparentWindows], 0, 0);
          data = g.getImageData(0, 0, D.w, D.h).data; this.cache.set(key, data);
        }
        if (data[((y | 0) * D.w + (x | 0)) * 4 + 3] >= 128) return null;
      }
    }
    if (this.view === 'thumb' && !this.web && !this.webMarked && D.nativeHDetail) {
      const key = 'hit|' + D.nativeHDetail.idmap;
      let data = this.cache.get(key);
      if (!data) {
        const c = document.createElement('canvas'); c.width=D.w; c.height=D.h;
        const g = c.getContext('2d'); g.drawImage(this.imgs[D.nativeHDetail.idmap],0,0);
        data=g.getImageData(0,0,D.w,D.h).data; this.cache.set(key,data);
      }
      const i=((y|0)*D.w+(x|0))*4;
      if(data[i+3]>=128) return D.zones.find(z=>z.n===data[i])?.id || null;
    }
    const insert = D.thumbWebs?.[this.web];
    if (insert && this.imgs[insert.idmap]) {
      const key = 'hit|' + insert.idmap;
      let data = this.cache.get(key);
      if (!data) {
        const c = document.createElement('canvas'); c.width = D.w; c.height = D.h;
        const g = c.getContext('2d', {willReadFrequently:true});
        g.drawImage(this.imgs[insert.idmap], 0, 0);
        data = g.getImageData(0, 0, D.w, D.h).data;
        this.cache.set(key, data);
      }
      const i = ((y | 0) * D.w + (x | 0)) * 4;
      if (data[i + 3]) return D.zones.find(z => z.n === data[i])?.id || null;
      // A window: the insert's cut took the body out here and no insert part
      // went back in, so nothing is drawn and nothing may be picked. The cut
      // is the one draw() erases with, pad footprint spared.
      if (this.imgs[insert.cut]) {
        const cutKey = 'hitcut|' + insert.cut + '|' + (this.pad || '');
        let cut = this.cache.get(cutKey);
        if (!cut) {
          const c = document.createElement('canvas'); c.width = D.w; c.height = D.h;
          const g = c.getContext('2d', {willReadFrequently:true});
          g.drawImage(this.sparePad(this.imgs[insert.cut]), 0, 0);
          cut = g.getImageData(0, 0, D.w, D.h).data;
          this.cache.set(cutKey, cut);
        }
        if (cut[i + 3] >= 128) return null;
      }
    }
    // A palm insert: the photographed foreground wins, then whichever of the
    // insert's thread, lace and leather is most visible where it is drawn —
    // stitching over laces over leather, as draw() stacks them. Where the
    // footprint shows nothing, nothing is picked.
    const pe = D.palmWebs?.entries?.[this.web];
    if (pe) {
      const P = D.palmWebs, j = (y | 0) * D.w + (x | 0);
      if (this.palmAlpha(P.protected.asset)[j] < 128) {
        const f = this.palmAlpha(P.footprint.asset)[j] / 255;
        if (f >= 0.5) {
          const a = k => k==='laces' && palmTopLaceFragment(x,y) ? 0 : this.palmAlpha(pe.parts[k].asset)[j] / 255;
          const s = a('stitching'), l = a('laces'), w = a('leather');
          const p = pe.palmSupport ? this.palmAlpha(pe.palmSupport.asset)[j] / 255 : 0;
          const vis = [['stitching', s], ['laces', l * (1 - s)], ['leather', w * (1 - l) * (1 - s)],
            ['palm', p * (1 - w) * (1 - l) * (1 - s)]];
          if (f * (1 - (1 - s) * (1 - l) * (1 - w) * (1 - p)) < 0.5) return null;
          let best = vis[0];
          for (const v of vis) if (v[1] > best[1]) best = v;
          return best[0] === 'palm' ? 'palm' : P.roles[best[0]];
        }
      }
    }
    let idData = this.idData;
    // User-traced pinky lettering stays readable on a left-handed glove;
    // its relocated artwork needs the matching visible-material pick map.
    if (mirror && D.idmapLHT && this.imgs[D.idmapLHT]) {
      const key = 'pinky-lht-picks|' + D.idmapLHT;
      idData = this.cache.get(key);
      if (!idData) {
        const c = document.createElement('canvas'); c.width = D.w; c.height = D.h;
        const g = c.getContext('2d', { willReadFrequently: true });
        g.drawImage(this.imgs[D.idmapLHT], 0, 0);
        idData = g.getImageData(0, 0, D.w, D.h).data;
        this.cache.set(key, idData);
      }
    }
    const j=(y|0)*D.w+(x|0);
    for (const [asset,role] of [...(D.surfaceDetails || [])].reverse()) {
      if(this.palmAlpha(asset)[j]>=128)return role;
    }
    if(D.weltEdgeHealing?.length && this.palmAlpha('welting')[j]<128){
      for(const[id,role]of D.weltEdgeHealing)if(this.palmAlpha(id)[j]>=128)return role;
    }
    const n = idData[j * 4];
    const z = D.zones.find(z => z.n === n);
    return z ? z.id : null;
  }
}

// Reference codes live in refcode.js: they encode the order form's answers,
// not this renderer's zones, so no view or rebuild can change what one means.

export function applyPreset(DATA, name) {
  const pr = DATA.presets[name];
  const state = {};
  for (const z of DATA.zones) {
    const v = pr[z.id] !== undefined ? pr[z.id] : pr['_panels'];
    const pal = DATA.palettes[z.group];
    state[z.id] = pal.some(c => c[0] === v) ? v : pal[0][0];
  }
  return state;
}
