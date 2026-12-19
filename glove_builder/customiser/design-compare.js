/* Two saved designs, side by side: the colours, the materials, the price and
   the reference of each. A saved design carries the builder's share-link hash,
   so this module decodes that and never touches the builder's live state.
   Rows that differ between the two designs are marked. */

import { COLOUR_ORDER, PALETTE_OF, PADS, fieldLabel, T } from './glove-catalog.js';
import { quoteDesign, crocAll } from './commerce-pricing.js';

const text = (lang, key) => (T[lang] && T[lang][key]) || T.nl[key] || key;

export const money = (cents, lang) => new Intl.NumberFormat(
  lang === 'nl' ? 'nl-NL' : 'en-IE', { style: 'currency', currency: 'EUR' })
  .format(cents / 100);

/* The same base64 the builder writes into a share link, read back with the
   same guard rails: a stored design is input, not trusted data. */
export function decodeDesign(hash) {
  if (typeof hash !== 'string' || !hash || hash.length > 950000) return null;
  try {
    const json = decodeURIComponent(escape(atob(hash.replace(/-/g, '+').replace(/_/g, '/'))));
    const state = JSON.parse(json);
    return state && typeof state === 'object' && !Array.isArray(state) ? state : null;
  } catch (e) { return null; }
}

function colourAt(state, data, field) {
  const palette = ((data && data.palettes) || {})[PALETTE_OF(field)] || [];
  const found = palette.find((c) => c[0] === (state.colors || {})[field]);
  return found ? { code: found[0], name: found[1], hex: found[2] } : null;
}

function fmtDate(iso, lang) {
  const when = new Date(iso);
  if (isNaN(when)) return '—';
  return when.toLocaleString(lang === 'nl' ? 'nl-NL' : 'en-IE',
    { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

const node = (tag, cls, words) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (words !== undefined) n.textContent = words;
  return n;
};

/* One line of the comparison. `differs` marks what is not the same in both. */
function row(label, value, differs, lang) {
  const li = node('li', differs ? 'cmp-row is-diff' : 'cmp-row');
  li.append(node('span', 'cmp-k', label), value);
  if (differs) li.appendChild(node('span', 'cmp-sr', text(lang, 'compareDiff')));
  return li;
}

/* A colour as its number, its name and its own swatch. Without the palette
   data (still loading, or blocked) the code alone is still the truth. */
function colourValue(colour, code, lang) {
  const value = node('span', 'cmp-v');
  if (!colour) {
    value.textContent = code || text(lang, 'notChosen');
    if (!code) value.classList.add('is-none');
    return value;
  }
  const chip = node('i', 'cmp-chip');
  chip.style.background = colour.hex;
  value.append(chip, node('span', null, `${colour.code}. ${colour.name}`));
  return value;
}

function column(design, state, other, { lang, data, fields }) {
  const col = node('article', 'cmp-col');
  const img = node('img', 'cmp-img');
  img.src = design.thumb; img.alt = design.name; img.loading = 'lazy';
  col.append(img, node('h3', 'cmp-name', design.name));

  const ref = node('p', 'cmp-ref');
  ref.textContent = text(lang, 'galleryShareHint');
  col.append(ref, node('p', 'cmp-date', text(lang, 'savedOn').replace('%s', fmtDate(design.savedAt, lang))));

  if (!state) {
    col.appendChild(node('p', 'cmp-note', text(lang, 'compareUnreadable')));
    return col;
  }

  if (fields.length) {
    col.appendChild(node('h4', 'cmp-h', text(lang, 'compareColours')));
    const colours = node('ul', 'cmp-rows');
    for (const f of fields) {
      const code = (state.colors || {})[f] || '';
      const theirCode = other ? ((other.colors || {})[f] || '') : code;
      colours.appendChild(row(fieldLabel(f, lang),
        colourValue(colourAt(state, data, f), code, lang), code !== theirCode, lang));
    }
    col.appendChild(colours);
  }

  col.appendChild(node('h4', 'cmp-h', text(lang, 'compareMaterials')));
  const materials = node('ul', 'cmp-rows');
  const croc = crocAll(state.materials);
  materials.appendChild(row(text(lang, 'leatherFinish'),
    node('span', 'cmp-v', croc ? text(lang, 'crocPattern') : text(lang, 'standardLeather')),
    croc !== (other ? crocAll(other.materials) : croc), lang));
  const pad = PADS.find((p) => p.id === state.pad);
  const theirPad = PADS.find((p) => p.id === (other ? other.pad : state.pad));
  materials.appendChild(row(text(lang, 'pad'),
    node('span', 'cmp-v', (pad && pad[lang]) || text(lang, 'notChosen')),
    (pad && pad.id) !== (theirPad && theirPad.id), lang));
  materials.appendChild(row(text(lang, 'webType'),
    node('span', 'cmp-v', state.webType || text(lang, 'notChosen')),
    state.webType !== (other ? other.webType : state.webType), lang));
  col.appendChild(materials);

  const price = quoteDesign(state), theirPrice = other ? quoteDesign(other) : price;
  col.appendChild(node('h4', 'cmp-h', text(lang, 'comparePrice')));
  const dl = node('dl', 'cmp-price');
  const priceRow = (label, cents, differs, total) => {
    const cls = total ? 'tot' : null;
    dl.appendChild(node('dt', cls, label));
    const value = node('dd', cls, money(cents, lang));
    if (differs) value.classList.add('is-diff');
    dl.appendChild(value);
  };
  priceRow(text(lang, 'baseGlove'), price.base, false);
  if (price.flag || theirPrice.flag) priceRow(text(lang, 'flagExtra'), price.flag, price.flag !== theirPrice.flag);
  priceRow(text(lang, 'totalPrice'), price.total, price.total !== theirPrice.total, true);
  col.appendChild(dl);

  const open = node('button', 'btn btn-ghost cmp-open', text(lang, 'openDesign'));
  open.type = 'button';
  open.onclick = () => location.assign('index.html#' + design.state);
  col.appendChild(open);
  return col;
}

/* Renders both columns into `host`. Only the colour fields either design
   actually fills are listed, so a short comparison stays short. */
export function renderCompare(host, designs, { lang = 'nl', data = null } = {}) {
  const states = designs.map((d) => decodeDesign(d.state));
  const fields = COLOUR_ORDER.filter((f) => states.some((s) => s && s.colors && s.colors[f]));

  host.textContent = '';
  const cols = node('div', 'cmp-cols');
  designs.forEach((design, i) => cols.appendChild(
    column(design, states[i], states[1 - i], { lang, data, fields })));
  host.appendChild(cols);
}