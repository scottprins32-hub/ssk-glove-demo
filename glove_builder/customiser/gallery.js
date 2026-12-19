import './embed-context.js';
/* Gallery page: lists the designs saved from the configurator, opens one back
   in the builder, and puts two of them side by side. Reads the shared
   localStorage list; nothing here leaves the device. */

import { T } from './glove-catalog.js';
import { loadGallery, removeDesign } from './gallery-store.js';
import { renderCompare } from './design-compare.js';

let lang = (() => {
  try { return JSON.parse(localStorage.getItem('ssk-glove-v1'))?.lang === 'en' ? 'en' : 'nl'; }
  catch (e) { return 'nl'; }
})();
const t = (k) => T[lang][k] || k;
const $ = (s) => document.querySelector(s);
const MAX_PICKED = 2;

let picked = [];        // the designs chosen for the comparison, at most two
let picking = false;    // the grid is asking which two to compare
let comparing = false;  // the two designs are on screen
let data = null;        // glove palettes, for the colour names in the comparison

/* Colour names live in the glove's own data. Until it arrives the comparison
   still shows the codes, so a slow fetch never holds the page. */
fetch('assets/glove-data.json')
  .then((r) => (r.ok ? r.json() : null))
  .then((d) => { data = d; if (comparing) paintCompare(); })
  .catch(() => {});

function fmtDate(iso) {
  try {
    return new Date(iso).toLocaleString(lang === 'nl' ? 'nl-NL' : 'en-IE',
      { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  } catch (e) { return iso; }
}

function status(message) {
  let el = document.querySelector('#gallery-status');
  if (!el) {
    el = document.createElement('p');
    el.id = 'gallery-status'; el.className = 'gstatus'; el.setAttribute('role', 'status');
    $('#gallery-grid').before(el);
  }
  el.textContent = message;
}

function card(d) {
  const el = document.createElement('article');
  el.className = 'gcard';
  el.dataset.id = d.id;

  const img = document.createElement('img');
  img.src = d.thumb; img.alt = d.name; img.loading = 'lazy';

  const body = document.createElement('div');
  body.className = 'gcard-body';

  const name = document.createElement('h3');
  name.textContent = d.name;

  const ref = document.createElement('p');
  ref.className = 'gcard-ref';
  ref.textContent = t('galleryShareHint');

  const date = document.createElement('p');
  date.className = 'gcard-date';
  date.textContent = t('savedOn').replace('%s', fmtDate(d.savedAt));

  const acts = document.createElement('div');
  acts.className = 'gcard-acts';

  const open = document.createElement('button');
  open.className = 'btn btn-primary';
  open.type = 'button';
  open.onclick = () => location.assign('index.html#' + d.state);
  open.textContent = t('openDesign');

  const del = document.createElement('button');
  del.className = 'btn btn-ghost';
  del.type = 'button';
  del.textContent = t('deleteDesign');
  del.onclick = () => {
    if (confirm(t('confirmDelete'))) {
      try { removeDesign(d.id); picked = picked.filter((id) => id !== d.id); render(); }
      catch { status(t('gallerySaveFail')); }
    }
  };

  acts.append(open, del);
  body.append(name, ref, date, acts);
  el.append(img, body);

  if (picking) {
    const pick = document.createElement('button');
    pick.type = 'button';
    pick.className = 'gcard-pick';
    pick.onclick = () => togglePick(d.id);
    el.prepend(pick);
  }
  return el;
}

function togglePick(id) {
  const at = picked.indexOf(id);
  if (at >= 0) picked.splice(at, 1);
  else {
    picked.push(id);
    // A third choice replaces the first one, so two is all it ever holds.
    if (picked.length > MAX_PICKED) picked.shift();
  }
  paintPicks();
}

/* Card states and the bar, without rebuilding the grid: a pick must not make
   the saved pictures reload. */
function paintPicks() {
  for (const el of document.querySelectorAll('.gcard')) {
    const on = picked.includes(el.dataset.id);
    el.classList.toggle('is-picked', on);
    const pick = el.querySelector('.gcard-pick');
    if (pick) {
      pick.setAttribute('aria-pressed', String(on));
      pick.textContent = on ? t('comparePicked') : t('comparePick');
    }
  }
  paintBar();
}

function paintBar() {
  const open = picking && !comparing;
  $('#compare-bar').hidden = !open;
  document.body.classList.toggle('is-picking', open);
  $('#compare-count').textContent = t('compareCount').replace('%s', String(picked.length));
  $('#compare-go').disabled = picked.length !== MAX_PICKED;
  $('#compare-hint').textContent = picked.length === MAX_PICKED ? '' : t('compareNeedTwo');
}

function paintCompare() {
  const view = $('#compare-view');
  if (!comparing) { view.hidden = true; view.textContent = ''; return; }
  view.hidden = false;

  const list = loadGallery();
  const designs = picked.map((id) => list.find((d) => d.id === id)).filter(Boolean);
  view.textContent = '';

  const head = document.createElement('div');
  head.className = 'cmp-head';
  const title = document.createElement('h2');
  title.className = 'cmp-title';
  title.textContent = t('compareTitle');
  const back = document.createElement('button');
  back.type = 'button';
  back.className = 'btn btn-ghost';
  back.textContent = t('compareBack');
  back.onclick = () => { comparing = false; render(); };
  head.append(title, back);

  const lead = document.createElement('p');
  lead.className = 'cmp-lead';
  lead.textContent = t('compareDiffLead');

  view.append(head, lead);
  renderCompare(view, designs, { lang, data });
}

function showCompare() {
  const list = loadGallery();
  if (picked.length !== MAX_PICKED) return;
  if (!picked.every((id) => list.some((d) => d.id === id))) return;
  comparing = true;
  render();
  window.scrollTo({ top: 0 });
}

function render() {
  document.documentElement.lang = lang;
  for (const e of document.querySelectorAll('[data-t]')) e.textContent = t(e.dataset.t);
  $('#lang-nl').classList.toggle('is-on', lang === 'nl');
  $('#lang-en').classList.toggle('is-on', lang === 'en');

  const list = loadGallery();
  // A design deleted elsewhere cannot stay in the comparison.
  picked = picked.filter((id) => list.some((d) => d.id === id));

  const toggle = $('#compare-toggle');
  toggle.hidden = comparing;
  toggle.textContent = picking ? t('compareStop') : t('compareMode');
  toggle.setAttribute('aria-pressed', String(picking));

  const grid = $('#gallery-grid'), empty = $('#gallery-empty');
  grid.textContent = '';
  if (comparing) {
    grid.hidden = true;
    empty.hidden = true;
  } else if (!list.length) {
    grid.hidden = true;
    empty.hidden = false;
    empty.textContent = t('galleryEmpty');
  } else {
    grid.hidden = false;
    empty.hidden = true;
    for (const d of list) grid.appendChild(card(d));
  }

  paintPicks();
  if (comparing) paintCompare();
}

$('#lang-nl').onclick = () => { lang = 'nl'; render(); };
$('#lang-en').onclick = () => { lang = 'en'; render(); };
$('#compare-toggle').onclick = () => { picking = !picking; if (!picking) picked = []; render(); };
$('#compare-stop').onclick = () => { picking = false; picked = []; render(); };
$('#compare-go').onclick = showCompare;

// The builder's "compare saved designs" link opens straight into the picking.
if (new URLSearchParams(location.search).get('compare') === '1') picking = true;
render();