/* SSK busy indicator: a 2 px red line on the top edge of the part of the page
   that is being worked out, and a small label in its corner (ssk-loading.css).

   It is tied to real work only. A caller marks the start and the end of the
   work; nothing here waits, delays or pretends. Two rules keep it calm:
   it appears only when the work has lasted longer than SHOW_AFTER, so a fast
   action never flashes it, and once it is up it stays at least MIN_SHOWN.

   The part underneath stays visible and usable. The host carries aria-busy
   for as long as the work really lasts; the label is a role="status" region.

   One kind of work needs a different start. A browser draws nothing while the
   page's own thread is held, so for work that holds it for seconds (drawing
   the full-size card) a timer would only fire once the work is over.
   beginBlocking() therefore shows the indicator at once, waits until it is on
   screen, and only then lets the caller start. The line and the fade are
   transform and opacity only, which a browser keeps moving while the page's
   thread is held. */
export const SHOW_AFTER = 250;
export const MIN_SHOWN = 350;

const regions = new WeakMap();

/* Resolves when what was just changed has been drawn: one frame, then the
   next turn of the event loop. A tab in the background draws no frames, so
   it does not wait for one there. */
const painted = () => new Promise(resolve => {
  if (typeof requestAnimationFrame !== 'function' || (typeof document !== 'undefined' && document.hidden)) return resolve();
  requestAnimationFrame(() => setTimeout(resolve, 0));
});

/* One indicator per host element. `label` is called each time it shows, so
   it follows the language the page is in at that moment. */
export function busyRegion(host, label) {
  let region = regions.get(host);
  if (region) { if (label) region.label = label; return region; }

  let line = host.querySelector(':scope > .ssk-busy');
  let text = host.querySelector(':scope > .ssk-busy-txt');
  if (!line) {
    line = document.createElement('i'); line.className = 'ssk-busy';
    line.setAttribute('aria-hidden', 'true'); host.append(line);
  }
  if (!text) {
    text = document.createElement('span'); text.className = 'ssk-busy-txt';
    text.setAttribute('role', 'status'); host.append(text);
  }
  host.classList.add('ssk-busy-host');

  let work = 0, shown = false, shownAt = 0, showTimer = 0, hideTimer = 0, held = null;
  // Already showing when taken over (the page marked it before this script ran): carry on from here.
  if (host.classList.contains('is-busy')) { shown = true; shownAt = Date.now(); }
  const show = () => {
    shown = true; shownAt = Date.now();
    text.textContent = region.label ? region.label() : 'Bijwerken';
    host.classList.add('is-busy');
  };
  const hide = () => {
    shown = false; host.classList.remove('is-busy');
    // After the fade, so a screen reader does not find a stale "busy" here.
    // Its own timer: new work that starts meanwhile must not cancel this.
    setTimeout(() => { if (!shown) text.textContent = ''; }, 200);
  };
  const begin = () => {
    if (++work === 1) {
      host.setAttribute('aria-busy', 'true');
      clearTimeout(hideTimer);
      if (!shown) showTimer = setTimeout(show, SHOW_AFTER);
    }
    let ended = false;
    return () => {
      if (ended) return; ended = true;
      if (--work > 0) return;
      host.removeAttribute('aria-busy');
      clearTimeout(showTimer);
      if (shown) hideTimer = setTimeout(hide, Math.max(0, MIN_SHOWN - (Date.now() - shownAt)));
    };
  };

  region = {
    label,
    /* Mark the start of a piece of work; call the returned function when it ends. */
    begin,
    /* For work that holds the page's own thread and is known to take well
       over SHOW_AFTER on any device: up at once, and the promise resolves,
       with the function that ends it, when the indicator is on screen. */
    async beginBlocking() {
      const end = begin();
      clearTimeout(showTimer);
      if (!shown) show();
      await painted();
      return end;
    },
    /* Busy for as long as this promise is pending. Returns the same promise. */
    during(promise) { const end = begin(); Promise.resolve(promise).then(end, end); return promise; },
    /* For a state that is simply on or off. */
    set(on) {
      if (on && !held) held = begin();
      else if (!on && held) { held(); held = null; }
    }
  };
  regions.set(host, region);
  return region;
}
