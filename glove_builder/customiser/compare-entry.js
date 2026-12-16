/* The saved-designs comparison needs two designs, so every way into it stays
   hidden while this device holds none. The builder's header link and the
   summary drawer both ask here instead of reading storage on every paint. */
import { loadGallery } from './gallery-store.js';

let saved = 0;

export function refreshCompareEntry() {
  saved = loadGallery().length;
  const link = document.querySelector('.hdr-compare');
  if (link) link.hidden = saved === 0;
  return saved;
}

export const hasSavedDesigns = () => saved > 0;

refreshCompareEntry();
// A design deleted in the saved-designs view is gone by the time the visitor
// comes back to this tab, so the way in follows what is there now.
window.addEventListener('focus', refreshCompareEntry);