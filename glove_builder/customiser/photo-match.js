// "Make it like this photo": finds the main colours in a picture and names the nearest SSK colour for each.
// Everything happens in the visitor's browser; the picture is never sent or stored.

const lin = v => { v /= 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; };
export function lab(r, g, b) {
  r = lin(r); g = lin(g); b = lin(b);
  const f = t => t > .008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116;
  const x = f((.4124 * r + .3576 * g + .1805 * b) / .95047), y = f(.2126 * r + .7152 * g + .0722 * b), z = f((.0193 * r + .1192 * g + .9505 * b) / 1.08883);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}
const hexLab = hex => lab(...[1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)));
// Light falls unevenly on leather, so brightness counts for less than hue. Between greys brightness is all there is.
export function distance(p, q) {
  const cp = Math.hypot(p[1], p[2]), cq = Math.hypot(q[1], q[2]), grey = Math.max(cp, cq) < 14;
  const dh = Math.hypot(p[1] - q[1], p[2] - q[2]);
  return Math.hypot((p[0] - q[0]) * (grey ? .8 : .45), dh, (cp - cq) * .3);
}
export function nearest(colour, palette) {
  let best = null, low = Infinity;
  for (const c of palette) { const d = distance(colour, c.lab || hexLab(c[2])); if (d < low) { low = d; best = c; } }
  return { colour: best, distance: low };
}

// The main colours of a picture, biggest first: [{ lab, rgb, share }]. What touches the edge all round is background.
export function mainColours({ data, width: w, height: h }, want = 5) {
  const px = [], edge = []; let rimSize = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const rim = x < w * .04 || y < h * .04 || x > w * .96 || y > h * .96; if (rim) rimSize++;
    const i = (y * w + x) * 4; if (data[i + 3] < 200) continue;
    const v = lab(data[i], data[i + 1], data[i + 2]);
    if (rim) edge.push(v);
    const dx = (x / w - .5) * 2, dy = (y / h - .5) * 2;
    px.push({ v, rgb: [data[i], data[i + 1], data[i + 2]], weight: Math.max(.05, 1 - .75 * Math.min(1, Math.hypot(dx, dy))) });
  }
  // The background is only taken out when the rim really is one colour; a glove that fills the picture keeps its own.
  let back = null;
  if (edge.length > rimSize * .5) {   // a cut-out that only touches the rim here and there has no background
    const mid = [0, 1, 2].map(k => edge.map(v => v[k]).sort((a, b) => a - b)[edge.length >> 1]);
    if (edge.filter(v => distance(v, mid) < 12).length > edge.length * .6) back = mid;
  }
  const left = back ? px.filter(p => distance(p.v, back) > 13) : px;
  const use = left.length > px.length * .06 ? left : px;
  // Grow clusters greedily, then let every pixel settle for a few rounds.
  const seeds = [];
  for (let n = 0; n < want + 3 && use.length; n++) {
    let best = null, score = -1;
    for (let i = (n * 7) % 13; i < use.length; i += 13) {
      const p = use[i]; let near = 0;
      if (seeds.some(s => distance(s, p.v) < 16)) continue;
      for (let j = 0; j < use.length; j += 29) if (distance(use[j].v, p.v) < 11) near += use[j].weight;
      if (near > score) { score = near; best = p.v; }
    }
    if (!best) break; seeds.push(best);
  }
  let groups = [];
  for (let round = 0; round < 5; round++) {
    groups = seeds.map(() => ({ s: [0, 0, 0], c: [0, 0, 0], n: 0 }));
    for (const p of use) {
      let k = 0, low = Infinity; seeds.forEach((s, i) => { const d = distance(p.v, s); if (d < low) { low = d; k = i; } });
      if (low > 30) continue;
      const g = groups[k]; g.n += p.weight; for (let i = 0; i < 3; i++) { g.s[i] += p.v[i] * p.weight; g.c[i] += p.rgb[i] * p.weight; }
    }
    groups.forEach((g, i) => { if (g.n) seeds[i] = g.s.map(v => v / g.n); });
  }
  const total = groups.reduce((a, g) => a + g.n, 0) || 1;
  return groups.map((g, i) => ({ lab: seeds[i], rgb: g.c.map(v => Math.round(v / (g.n || 1))), share: g.n / total }))
    .filter(g => g.share > .015).sort((a, b) => b.share - a.share).slice(0, want);
}

// Three choices from a picture: the leather, the laces and trim, and the accent of the embroidery.
export function propose(colours, palettes) {
  const named = [];
  for (const c of colours) {
    const m = nearest(c.lab, palettes.leather);
    const same = named.find(n => n.code === m.colour[0]);
    if (same) same.share += c.share; else named.push({ code: m.colour[0], name: m.colour[1], hex: m.colour[2], share: c.share });
  }
  named.sort((a, b) => b.share - a.share);
  const main = named[0]; if (!main) return null;
  return { main, trim: named[1] || main, accent: named[2] || named[1] || main, all: named };
}

// The same shape a starter glove has, so the builder applies it the way it applies any starter.
export function starterFrom({ main, trim, accent }, palettes) {
  const to = (c, key) => nearest(hexLab(c.hex), palettes[key]).colour[0];
  return { id: 'photo', colors: { _panels: main.code, palm: main.code, web: main.code, lining: main.code, welting: to(trim, 'lace'), laces: to(trim, 'lace'),
    binding: to(trim, 'lace'), thumb_loops: trim.code, pinky_loops: trim.code, stitching: to(trim, 'stitching'), embroidery: to(accent, 'embroidery') } };
}

export async function readPhoto(file, size = 180) {
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const k = Math.min(1, size / Math.max(bmp.width, bmp.height)), c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(bmp.width * k)); c.height = Math.max(1, Math.round(bmp.height * k));
  const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(bmp, 0, 0, c.width, c.height); bmp.close();
  return x.getImageData(0, 0, c.width, c.height);
}

const WORDS = {
  nl: { title: 'Maak hem zoals deze foto', lead: 'Kies een foto van een handschoen, shirt of clublogo. We zoeken er de dichtstbijzijnde SSK-kleuren bij. De foto blijft op je eigen toestel.',
    pick: 'Kies een foto', other: 'Andere foto', busy: 'Kleuren zoeken…', bad: 'Deze foto kan je browser niet openen. Probeer een JPG of PNG.', none: 'In deze foto vonden we geen duidelijke kleur.',
    main: 'Leer', trim: 'Veters en bies', accent: 'Borduring', tap: 'Klopt een kleur niet? Kies een onderdeel en tik op de juiste plek in de foto.', go: 'Zet op mijn handschoen', done: 'De kleuren staan op je handschoen. Elk onderdeel pas je nog aan.', alt: 'Jouw foto' },
  en: { title: 'Make it like this photo', lead: 'Pick a photo of a glove, jersey or club logo. We find the nearest SSK colours. The photo stays on your own device.',
    pick: 'Choose a photo', other: 'Another photo', busy: 'Finding colours…', bad: 'Your browser cannot open this photo. Try a JPG or PNG.', none: 'We found no clear colour in this photo.',
    main: 'Leather', trim: 'Laces and trim', accent: 'Embroidery', tap: 'Is a colour wrong? Choose a part and tap the right spot in the photo.', go: 'Put it on my glove', done: 'The colours are on your glove. You can still change every part.', alt: 'Your photo' }
};
export const photoTitle = lang => WORDS[lang].title;
export const photoLead = lang => WORDS[lang].lead;

let kept = null;   // the picture in hand survives a repaint of the page, and nothing more
export function mountPhotoMatch(host, { lang, palettes, onApply }) {
  const w = WORDS[lang], node = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
  const root = node('div', 'photo-match'), input = node('input'), pick = node('button', 'btn btn-ghost', kept ? w.other : w.pick), status = node('p', 'note'), out = node('div', 'photo-out');
  input.type = 'file'; input.accept = 'image/*'; input.hidden = true; input.id = 'photo-file'; pick.type = 'button'; pick.dataset.key = 'photo|pick'; pick.onclick = () => input.click();
  status.setAttribute('role', 'status'); root.append(pick, input, status, out); host.appendChild(root);
  let role = 'main';
  const draw = () => {
    out.replaceChildren(); if (!kept) return;
    const img = node('img', 'photo-img'); img.src = kept.url; img.alt = w.alt;
    img.onclick = ev => {
      const r = img.getBoundingClientRect(), { data, width, height } = kept.pixels;
      const x = Math.min(width - 1, Math.floor((ev.clientX - r.left) / r.width * width)), y = Math.min(height - 1, Math.floor((ev.clientY - r.top) / r.height * height));
      const s = [0, 0, 0]; let n = 0;
      for (let j = Math.max(0, y - 2); j <= Math.min(height - 1, y + 2); j++) for (let i = Math.max(0, x - 2); i <= Math.min(width - 1, x + 2); i++) { const k = (j * width + i) * 4; for (let c = 0; c < 3; c++) s[c] += data[k + c]; n++; }
      const c = nearest(lab(...s.map(v => v / n)), palettes.leather).colour;
      kept.choice = { ...kept.choice, [role]: { code: c[0], name: c[1], hex: c[2] } }; draw();
    };
    const side = node('div', 'photo-side'), roles = node('div', 'photo-roles'); roles.setAttribute('role', 'group');
    for (const key of ['main', 'trim', 'accent']) {
      const c = kept.choice[key], b = node('button', 'photo-role' + (role === key ? ' is-on' : '')), dot = node('span', 'photo-dot'), txt = node('span');
      b.type = 'button'; b.dataset.key = 'photo|' + key; b.setAttribute('aria-pressed', String(role === key)); dot.style.background = c.hex;
      txt.append(node('b', '', w[key]), node('small', '', c.name)); b.append(dot, txt); b.onclick = () => { role = key; draw(); root.querySelector(`[data-key="photo|${key}"]`).focus(); }; roles.appendChild(b);
    }
    const go = node('button', 'btn btn-primary', w.go); go.type = 'button'; go.dataset.key = 'photo|apply';
    go.onclick = () => { const done = w.done; onApply(starterFrom(kept.choice, palettes)); const s = document.querySelector('.photo-match [role=status]'); if (s) s.textContent = done; };
    side.append(roles, node('p', 'note', w.tap), go); out.append(img, side);
  };
  input.onchange = async () => {
    const file = input.files[0]; input.value = ''; if (!file) return;
    status.textContent = w.busy; pick.disabled = true;
    try {
      const pixels = await readPhoto(file), choice = propose(mainColours(pixels), palettes);
      if (!choice) { status.textContent = w.none; return; }
      if (kept) URL.revokeObjectURL(kept.url);
      kept = { url: URL.createObjectURL(file), pixels, choice }; status.textContent = ''; pick.textContent = w.other; draw();
    } catch { status.textContent = w.bad; } finally { pick.disabled = false; }
  };
  draw(); return root;
}
