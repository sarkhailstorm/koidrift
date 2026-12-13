// DOM helpers: menus and overlays are HTML (crisp text, accessible); the board is canvas.

const svg = (body, extra = '') =>
  `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" ${extra}>${body}</svg>`;

export const ICONS = {
  menu: svg('<path d="M4 7h16M4 12h16M4 17h16"/>'),
  gear: svg('<path stroke-width="2" d="M10.08 4.85L10.44 2.12L13.56 2.12L13.92 4.85A7.4 7.4 0 0 1 15.7 5.59L17.88 3.91L20.09 6.12L18.41 8.3A7.4 7.4 0 0 1 19.15 10.08L21.88 10.44L21.88 13.56L19.15 13.92A7.4 7.4 0 0 1 18.41 15.7L20.09 17.88L17.88 20.09L15.7 18.41A7.4 7.4 0 0 1 13.92 19.15L13.56 21.88L10.44 21.88L10.08 19.15A7.4 7.4 0 0 1 8.3 18.41L6.12 20.09L3.91 17.88L5.59 15.7A7.4 7.4 0 0 1 4.85 13.92L2.12 13.56L2.12 10.44L4.85 10.08A7.4 7.4 0 0 1 5.59 8.3L3.91 6.12L6.12 3.91L8.3 5.59A7.4 7.4 0 0 1 10.08 4.85Z"/><circle cx="12" cy="12" r="3"/>'),
  undo: svg('<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>'),
  scoop: svg('<circle cx="9.5" cy="9.5" r="6"/><path d="m14 14 6.5 6.5"/><path d="M5.5 7.5h8M5.5 11.5h8M7.5 4.5v10M11.5 4.5v10" stroke-width="1.2"/>'),
  slot: svg('<circle cx="12" cy="12" r="8.5"/><path d="M12 8v8M8 12h8"/>'),
  gift: svg('<rect x="3.5" y="9" width="17" height="11.5" rx="1.5"/><path d="M2.5 9h19v-3.5h-19zM12 5.5v15"/><path d="M12 5.5C10 2 6.5 2.5 7.5 5.5M12 5.5c2-3.5 5.5-3 4.5 0"/>'),
  shop: svg('<path d="M3.5 9.5 5 4h14l1.5 5.5"/><path d="M3.5 9.5a2.8 2.8 0 0 0 5.67 0 2.8 2.8 0 0 0 5.66 0 2.8 2.8 0 0 0 5.67 0"/><path d="M5 12.2V20h14v-7.8"/><path d="M10 20v-4.5h4V20"/><path d="M9.2 4 8.6 9.5M14.8 4l.6 5.5" stroke-width="1.6"/>'),
  plus: svg('<path d="M12 6v12M6 12h12"/>', 'stroke-width="3.4"'),
  pond: svg('<path d="M3 15c2.5-2 4.5-2 7 0s4.5 2 7 0 3.5-1 4-1"/><path d="M3 19.5c2.5-2 4.5-2 7 0s4.5 2 7 0"/><path d="M12 3.5c-3 3.5-4 5.4-4 7a4 4 0 0 0 8 0c0-1.6-1-3.5-4-7z"/>'),
  play: svg('<path d="M8 5.5v13l10.5-6.5z" fill="currentColor"/>'),
  ad: svg('<rect x="2.5" y="5" width="19" height="14" rx="3"/><path d="M10 9.2v5.6l4.6-2.8z" fill="currentColor"/>'),
  close: svg('<path d="M6 6l12 12M18 6 6 18"/>'),
  home: svg('<path d="M3.5 11 12 4l8.5 7"/><path d="M6 9.5V20h12V9.5"/>'),
  restart: svg('<path d="M20 12a8 8 0 1 1-2.4-5.7"/><path d="M20 4v5h-5"/>'),
  check: svg('<path d="m5 12.5 4.5 4.5L19 7.5"/>'),
  clock: svg('<circle cx="12" cy="13.5" r="7.5"/><path d="M12 9.5v4.2l2.6 1.8M9.5 3h5M18.5 6.5l1.5-1.5"/>'),
  star: svg('<path stroke-width="1.6" d="M12 2.8l2.8 5.8 6.3.9-4.6 4.4 1.1 6.3L12 17.2l-5.6 3 1.1-6.3-4.6-4.4 6.3-.9z"/>'),
  lock: svg('<rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/>'),
  map: svg('<path d="M3.5 6.5 9 4l6 2.5 5.5-2.5v13.5L15 20l-6-2.5-5.5 2.5z"/><path d="M9 4v13.5M15 6.5V20"/>'),
  brush: svg('<path d="M14.5 4.5l5 5-7.8 7.8-5-5z"/><path d="M6.7 12.3c-2.2.4-3.2 2.2-3.2 4.2 0 1.5-.6 2.4-1 3 2.8.4 6.3-.4 7.6-2.4"/><path d="M17 2l5 5"/>'),
  back: svg('<path d="M15 5l-7 7 7 7"/>'),
  noads: svg('<rect x="2.5" y="5" width="19" height="14" rx="3"/><path d="M10 9.2v5.6l4.6-2.8z" fill="currentColor" stroke-width="1"/><path d="M3.5 3.5l17 17" stroke-width="2.6"/>'),
  heart: svg('<path d="M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.2a4.3 4.3 0 0 1 7.5 2.6C19.5 15.4 12 20 12 20z" fill="currentColor"/>'),
  copy: svg('<rect x="8.5" y="8.5" width="12" height="12" rx="2.5"/><path d="M15.5 8.5V6a2.5 2.5 0 0 0-2.5-2.5H6A2.5 2.5 0 0 0 3.5 6v7A2.5 2.5 0 0 0 6 15.5h2.5"/>'),
  share: svg('<circle cx="18" cy="5.5" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="18.5" r="2.5"/><path d="m8.2 10.8 7.6-4M8.2 13.2l7.6 4"/>'),
  food: svg('<path d="M5 11h14l-1.6 7.2a2.5 2.5 0 0 1-2.4 1.8H9a2.5 2.5 0 0 1-2.4-1.8z"/><circle cx="9" cy="7" r="1.4" fill="currentColor"/><circle cx="13.5" cy="5.5" r="1.4" fill="currentColor"/><circle cx="15" cy="8.6" r="1.4" fill="currentColor"/>'),
  book: svg('<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5z"/><path d="M4 20.5A2.5 2.5 0 0 0 6.5 23H20v-5"/><path d="M9 8h7M9 11.5h5"/>'),
  lantern: svg('<path d="M12 2.5v2.5M7 7h10l-1.5 2.5h-7z"/><rect x="8.5" y="9.5" width="7" height="7" rx="1"/><path d="M10 16.5v3h4v-3M7.5 21.5h9"/>'),
  koi: svg('<path d="M4 12c3-4 9-5.5 13.5-3.4L21 7v10l-3.5-1.6C13 17.5 7 16 4 12z"/><circle cx="7.6" cy="11" r=".9" fill="currentColor"/>'),
  bulb: svg('<path d="M9 18h6M10 21h4"/><path d="M12 3a6 6 0 0 0-3.6 10.8c.7.6 1.1 1.3 1.1 2.2h5c0-.9.4-1.6 1.1-2.2A6 6 0 0 0 12 3z"/><path d="M12 6.5a3 3 0 0 0-3 3" stroke-width="1.6"/>'),
  calendar: svg('<rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/>'),
};

export const $ = (s) => document.querySelector(s);

export function show(el) {
  const e = typeof el === 'string' ? $(el) : el;
  e.classList.remove('prewarm', 'away');
  e.inert = false;
  e.hidden = false;
}
/**
 * Puts a screen out of sight and reach but keeps it painted (.away), so it comes back at once: a
 * hidden screen is painted all over again as it shows (the home: 40 ms of the graphics chip, a
 * stutter each time the map or the Sanctuary closed). For screens under another one only.
 */
export function away(el) {
  const e = typeof el === 'string' ? $(el) : el;
  if (e.hidden) return;
  e.classList.add('away');
  e.inert = true;
}
export function hide(el) {
  const e = typeof el === 'string' ? $(el) : el;
  e.classList.remove('prewarm', 'away');
  e.inert = false;
  e.hidden = true;
}

/**
 * Paints hidden parts of the page once, unseen (.prewarm), while the title is up. The first time
 * a phone draws a kind of shape, shadow or text it builds a graphics program for it: 40 ms for
 * the level screen's bars, 0.4 s for the map, which froze their first showing. Returns what puts
 * them away again (unless the game has shown them since).
 */
/**
 * A pop-up's look, painted unseen while the title is up (see prewarm), so its first opening finds
 * the graphics programs it needs made (0.16 s of them for the Shop's). On the page itself, as the
 * pop-ups' own layer lies under the title. Returns what takes it away.
 */
export function prewarmModal(className, html, actions = '') {
  const back = document.createElement('div');
  back.className = 'modal-backdrop open prewarm';
  back.inert = true;
  back.setAttribute('aria-hidden', 'true');
  back.innerHTML = `<i class="modal-scrim"></i><div class="modal ${className} swipeable"><i class="modal-grip"></i><button class="modal-x">${ICONS.close}</button><h2>&nbsp;</h2><div class="modal-body">${html}</div><div class="modal-actions">${actions}</div></div>`;
  document.body.append(back);
  return () => back.remove();
}

export function prewarm(...sel) {
  const els = sel.map((s) => (typeof s === 'string' ? $(s) : s)).filter((el) => el?.hidden);
  for (const el of els) {
    el.classList.add('prewarm');
    el.hidden = false;
  }
  return () => {
    for (const el of els) {
      if (!el.classList.contains('prewarm')) continue;
      el.classList.remove('prewarm');
      el.hidden = true;
    }
  };
}

export function injectIcons() {
  for (const el of document.querySelectorAll('[data-icon]')) el.innerHTML = ICONS[el.dataset.icon] + el.innerHTML;
}

// ---------- modals ----------

let modalStack = [];
let modalSound = null;
let modalsChanged = null;
/** fn() runs whenever a pop-up opens or starts to close. */
export function onModalsChange(fn) {
  modalsChanged = fn;
}
/** Is a full-height sheet (a phone held upright) covering the screen? */
export function sheetOpen() {
  return modalStack.some((m) => m.sheet);
}
/** Lets the game play open/close/swipe sounds and haptics for pop-ups. */
export function setModalFeedback(fn) {
  modalSound = fn;
}
const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

// Pop-ups move on the compositor only (transform and opacity, through the Web Animations API), so
// they glide even while the game works underneath. Every move starts from exactly where the pop-up
// is at that moment: an open interrupted by a close, a drag let go halfway, a snap back.
const SHEET_MQ = window.matchMedia?.('(max-width: 600px) and (orientation: portrait)');
// a bottom sheet glides up and settles; a card springs in a little
const EASE_SHEET_IN = 'cubic-bezier(.16, 1, .3, 1)';
const EASE_CARD_IN = 'cubic-bezier(.2, 1.28, .38, 1)';
const EASE_OUT = 'cubic-bezier(.4, 0, .9, .55)';
const EASE_SNAP = 'cubic-bezier(.22, 1.18, .4, 1)';

// each pop-up part's glide under way (kept here, so finding it never makes the browser work out styles)
const moving = new WeakMap();

/** Stops el's glide, leaving it at its final look. */
function halt(el) {
  moving.get(el)?.cancel();
  moving.delete(el);
}

/** Runs keyframes on el from its current look; the final look stays as its inline style. */
function glide(el, frames, opts) {
  halt(el);
  const last = frames[frames.length - 1];
  for (const k in last) if (k !== 'offset' && k !== 'easing') el.style[k] = last[k];
  const a = el.animate(frames, { ...opts, fill: 'none' });
  moving.set(el, a);
  return a;
}

/**
 * How el looks right now (transform and opacity). Only a glide under way needs the browser to
 * work it out; at rest it is the look the last glide (or a drag) left inline.
 */
function lookOf(el) {
  if (moving.get(el)?.playState === 'running') {
    const cs = getComputedStyle(el);
    return { transform: cs.transform === 'none' ? 'translate(0px, 0px)' : cs.transform, opacity: cs.opacity };
  }
  return { transform: el.style.transform || 'translate(0px, 0px)', opacity: el.style.opacity || '1' };
}

/**
 * opts: { title, html, buttons: [{label, cls, icon, onClick(close), disabled, id}], dismissible, className, onClose }
 * A dismissible pop-up closes with the X, a tap outside it, Escape, or by swiping it down.
 */
export function modal(opts) {
  const root = $('#modal-root');
  const back = document.createElement('div');
  back.className = 'modal-backdrop open';
  const scrim = document.createElement('i');
  scrim.className = 'modal-scrim';
  const box = document.createElement('div');
  const dismissible = opts.dismissible !== false;
  box.className = 'modal ' + (opts.className || '') + (dismissible ? ' swipeable' : '');
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-modal', 'true');
  if (opts.title) box.setAttribute('aria-label', opts.title);
  box.innerHTML = `${dismissible ? `<i class="modal-grip" aria-hidden="true"></i><button class="modal-x" aria-label="Close">${ICONS.close}</button>` : ''}
    ${opts.title ? `<h2>${opts.title}</h2>` : ''}
    <div class="modal-body">${opts.html || ''}</div>
    <div class="modal-actions"></div>`;
  back.append(scrim, box);
  root.appendChild(back);
  const sheet = box.classList.contains('sheet') && !!SHEET_MQ?.matches;
  const calm = reducedMotion();
  let closed = false;
  let resolveOpened;
  const opened = new Promise((r) => (resolveOpened = r));
  const close = (result, how) => {
    if (closed) return;
    closed = true;
    // the game underneath answers taps again at once, while the pop-up is still leaving
    back.style.pointerEvents = 'none';
    back.classList.remove('open');
    modalSound?.(how === 'swipe' ? 'swipe' : 'close');
    modalStack = modalStack.filter((m) => m !== handle);
    modalsChanged?.();
    let done;
    if (how === 'swipe') done = swipeAway();
    else {
      const from = lookOf(box);
      const fromScrim = lookOf(scrim).opacity;
      const d = calm ? 120 : sheet ? 230 : 170;
      glide(scrim, [{ opacity: fromScrim }, { opacity: 0 }], { duration: d + 40, easing: 'ease-out' });
      done = calm
        ? glide(box, [{ opacity: from.opacity }, { opacity: 0 }], { duration: d })
        : sheet
          ? glide(box, [{ transform: from.transform }, { transform: 'translateY(100%)' }], { duration: d, easing: EASE_OUT })
          : glide(box, [{ transform: from.transform, opacity: from.opacity }, { transform: 'scale(.94) translateY(10px)', opacity: 0 }], { duration: d, easing: EASE_OUT });
    }
    let gone = false;
    const remove = () => {
      if (gone) return;
      gone = true;
      back.remove();
    };
    done.finished.then(remove, remove);
    setTimeout(remove, 600);
    opts.onClose?.(result);
  };
  const actions = box.querySelector('.modal-actions');
  for (const b of opts.buttons || []) {
    const btn = document.createElement('button');
    btn.className = 'btn ' + (b.cls || '');
    if (b.id) btn.id = b.id;
    btn.innerHTML = (b.icon ? ICONS[b.icon] : '') + `<span>${b.label}</span>`;
    btn.disabled = !!b.disabled;
    btn.onclick = () => {
      b.onClick ? b.onClick(close, btn) : close();
    };
    actions.appendChild(btn);
  }
  if (!actions.children.length) actions.remove();
  const x = box.querySelector('.modal-x');
  if (x) x.onclick = () => close('dismiss');
  // a swipe that ends the pop-up: it carries on down at the speed the finger let go
  let swipeAway = null;
  if (dismissible) {
    back.addEventListener('pointerdown', (e) => (e.target === back || e.target === scrim) && close('dismiss'));
    swipeAway = attachSwipe(box, scrim, sheet, () => close('dismiss', 'swipe'));
  }
  const handle = {
    close,
    el: box,
    dismissible,
    sheet,
    /** Resolves once the pop-up has finished arriving (heavy extras can wait for it). */
    opened,
    /** Swap the pop-up's content in place (no close and reopen). */
    setBody(html) {
      box.querySelector('.modal-body').innerHTML = html;
    },
  };
  modalStack.push(handle);
  modalsChanged?.();
  modalSound?.('open');
  // in: the dim fades up, the pop-up glides (a sheet) or springs (a card) into place
  glide(scrim, [{ opacity: 0 }, { opacity: 1 }], { duration: calm ? 120 : 260, easing: 'ease-out' });
  const arrive = calm
    ? glide(box, [{ opacity: 0 }, { opacity: 1 }], { duration: 140 })
    : sheet
      ? glide(box, [{ transform: 'translateY(100%)' }, { transform: 'translateY(0px)' }], { duration: 440, easing: EASE_SHEET_IN })
      : box.animate(
          [
            { transform: 'scale(.86) translateY(16px)', opacity: 0 },
            { transform: 'scale(1) translateY(0px)', opacity: 1, offset: 0.45, easing: EASE_CARD_IN },
            { transform: 'none', opacity: 1 },
          ],
          { duration: 400, easing: 'cubic-bezier(.3, .7, .4, 1)' },
        );
  arrive.finished.then(resolveOpened, resolveOpened);
  return handle;
}

/**
 * Drag a pop-up down to dismiss it. It follows the finger from the first move (a little
 * resistance upward), and the dim lightens as it goes. Let go past a quarter of its height, or
 * flick it down, and it carries on off the screen at the finger's speed; otherwise it springs back
 * into place. A drag inside a list scrolled down, on a slider or a text field scrolls instead.
 * Touch uses touch events (so the page can claim the drag before the browser starts a scroll and
 * cancels it); a mouse or pen uses pointer events. Returns the "carry on off the screen" move.
 */
function attachSwipe(box, scrim, sheet, onDismiss) {
  let start = null; // { x, y, id }
  let dragging = false;
  let dy0 = 0; // where the finger was when the drag began: the pop-up moves from there on
  let off = 0; // how far down the pop-up is
  let samples = []; // recent [time, y] for the speed at release
  let vel = 0;
  const height = () => (sheet ? box.offsetHeight : Math.min(window.innerHeight, box.offsetHeight + 120));
  const place = (y) => {
    off = y;
    box.style.transform = sheet ? `translateY(${y}px)` : `translateY(${y}px) rotate(${y * 0.012}deg)`;
    scrim.style.opacity = String(Math.max(0, 1 - Math.max(0, y) / (height() * 1.1)));
  };
  const scrolledDown = (el) => {
    for (let n = el; n && n !== box.parentElement; n = n.parentElement) {
      if (n.scrollTop > 0 && n.scrollHeight > n.clientHeight + 2) return true;
    }
    return false;
  };
  const begin = (x, y, id, target) => {
    if (target.closest('input, textarea, select, .no-swipe')) return;
    start = { x, y, id, scrolled: scrolledDown(target) };
    dragging = false;
    samples = [[performance.now(), y]];
  };
  // returns true when the move belongs to the drag (the page must not scroll for it)
  const move = (x, y) => {
    if (!start) return false;
    const dx = x - start.x;
    const dy = y - start.y;
    if (!dragging) {
      // a sideways move, an upward one, or one in a list that is scrolled down: not a dismiss drag
      if (start.scrolled || dy <= 0 || Math.abs(dx) > dy) {
        if (Math.abs(dx) > 6 || dy < -6 || start.scrolled) start = null;
        return false;
      }
      if (dy < 3) return true;
      dragging = true;
      dy0 = Math.min(dy, 10);
      // an arrival still under way gives way to the finger
      halt(box);
      halt(scrim);
      box.classList.add('dragging');
    }
    const now = performance.now();
    samples.push([now, y]);
    while (samples.length > 2 && now - samples[0][0] > 90) samples.shift();
    const d = dy - dy0;
    // follows the finger down; upward it gives a little, like pulling against a spring
    place(d >= 0 ? d : -Math.sqrt(-d) * 2.2);
    return true;
  };
  const end = () => {
    if (!start) return;
    start = null;
    if (!dragging) return;
    dragging = false;
    box.classList.remove('dragging');
    const [t0, y0] = samples[0];
    const [t1, y1] = samples[samples.length - 1];
    vel = t1 > t0 ? (y1 - y0) / (t1 - t0) : 0; // px per ms, down is positive
    // a drag must not also click the button under the finger
    const swallow = (ev) => {
      ev.stopPropagation();
      ev.preventDefault();
    };
    box.addEventListener('click', swallow, { capture: true, once: true });
    setTimeout(() => box.removeEventListener('click', swallow, { capture: true }), 80);
    if (off > height() * 0.25 || (vel > 0.45 && off > 12)) onDismiss();
    else {
      // spring back into place, from wherever it was let go
      const from = box.style.transform;
      glide(box, [{ transform: from }, { transform: sheet ? 'translateY(0px)' : 'translateY(0px) rotate(0deg)' }], { duration: 380, easing: EASE_SNAP });
      glide(scrim, [{ opacity: scrim.style.opacity || 1 }, { opacity: 1 }], { duration: 300, easing: 'ease-out' });
    }
  };
  box.addEventListener('touchstart', (e) => {
    if (e.touches.length !== 1) return (start = null);
    const t = e.touches[0];
    begin(t.clientX, t.clientY, t.identifier, e.target);
  }, { passive: true });
  box.addEventListener('touchmove', (e) => {
    if (!start) return;
    const t = [...e.changedTouches].find((c) => c.identifier === start.id);
    if (!t) return;
    // a move we may hold back from the browser, we do (no scroll, no bounce). One we may not
    // (the browser took the gesture) we follow all the same: a dismiss drag only starts with
    // the list at its top and the finger going down, where there is nothing left to scroll.
    if (move(t.clientX, t.clientY) && e.cancelable) e.preventDefault();
  }, { passive: false });
  box.addEventListener('touchend', end);
  box.addEventListener('touchcancel', end);
  box.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'touch' || e.button > 0) return;
    begin(e.clientX, e.clientY, e.pointerId, e.target);
  });
  box.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch' || !start || e.pointerId !== start.id) return;
    if (move(e.clientX, e.clientY) && dragging && !box.hasPointerCapture(e.pointerId)) box.setPointerCapture(e.pointerId);
  });
  box.addEventListener('pointerup', (e) => e.pointerType !== 'touch' && end());
  box.addEventListener('pointercancel', (e) => e.pointerType !== 'touch' && end());
  // off the screen, keeping the speed it was let go at (a slow drag still leaves briskly)
  return () => {
    const H = height();
    const to = sheet ? H + 24 : off + H * 0.8;
    const speed = Math.max(1.4, vel); // px per ms
    const d = Math.max(150, Math.min(320, (to - off) / speed));
    const from = box.style.transform;
    glide(scrim, [{ opacity: scrim.style.opacity || 1 }, { opacity: 0 }], { duration: d, easing: 'linear' });
    return glide(box, [{ transform: from, opacity: 1 }, { transform: sheet ? `translateY(${to}px)` : `translateY(${to}px) rotate(${Math.min(14, to * 0.02)}deg)`, opacity: sheet ? 1 : 0.4 }], { duration: d, easing: 'cubic-bezier(.3, .5, .6, 1)' });
  };
}

/** The top pop-up, if it can be dismissed (Escape and the Android back button). */
export function topDismissible() {
  const m = modalStack[modalStack.length - 1];
  return m && m.dismissible ? m : null;
}

export function anyModalOpen() {
  return modalStack.length > 0;
}

export function closeAllModals() {
  for (const m of [...modalStack]) m.close('dismiss');
}

// ---------- small widgets ----------

let toastTimer;
export function toast(msg, ms = 1800) {
  const t = $('#toast');
  t.textContent = msg;
  t.hidden = false;
  t.classList.remove('out');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    t.classList.add('out');
    setTimeout(() => (t.hidden = true), 250);
  }, ms);
}

/** Takes the toast away now. */
export function hideToast() {
  const t = $('#toast');
  if (t.hidden) return;
  clearTimeout(toastTimer);
  t.classList.add('out');
  toastTimer = setTimeout(() => (t.hidden = true), 250);
}

function addPlusBadges() {
  for (const el of document.querySelectorAll('.coin-pill')) {
    if (!el.querySelector('.cp-plus')) el.insertAdjacentHTML('beforeend', `<i class="cp-plus">${ICONS.plus}</i>`);
  }
}

/**
 * Plays the CSS animation that class `cls` gives el (and its children) from the start, even when
 * the class is on already. Reading a style (not a size, as the usual offsetWidth does) is enough
 * for the browser to see the class go and come back: styles update, no layout is forced.
 */
export function replay(el, cls) {
  el.classList.remove(cls);
  void getComputedStyle(el).animationName;
  el.classList.add(cls);
}

export function setCoins(n, bump = false) {
  addPlusBadges();
  for (const el of document.querySelectorAll('.coin-pill b')) {
    el.textContent = n.toLocaleString();
    if (bump) replay(el.parentElement, 'bump');
  }
}

/** Coach bubble at the bottom of the screen; `bottom` lifts it above the booster bar. */
export function coach(text, bottom) {
  const c = $('#coach');
  if (c.textContent !== text || c.hidden) {
    c.textContent = text;
    // a new line pops in again (a style read, not a size: no layout is forced)
    c.style.animation = 'none';
    void getComputedStyle(c).animationName;
    c.style.animation = '';
  }
  c.style.bottom = bottom != null ? `${Math.round(bottom)}px` : '';
  c.hidden = false;
}
export function hideCoach() {
  hide('#coach');
}

export function hand(x, y) {
  const h = $('#hand');
  h.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
  h.hidden = false;
}
export function hideHand() {
  hide('#hand');
}

export function confirm(title, text, yes = 'Yes', no = 'Cancel') {
  return new Promise((resolve) => {
    modal({
      title,
      html: `<p>${text}</p>`,
      buttons: [
        { label: no, cls: 'ghost', onClick: (c) => { c(); resolve(false); } },
        { label: yes, cls: 'danger', onClick: (c) => { c(); resolve(true); } },
      ],
      onClose: (r) => r === 'dismiss' && resolve(false),
    });
  });
}

// ---------- juice: banners, callouts, flying coins ----------

let bannerTimer;
let bannerAnim = null;
/** "Level 47" banner that sweeps in over the pond while it fills (never blocks taps). */
export function levelBanner(text, sub, tier) {
  const b = $('#level-banner');
  $('#lb-level').textContent = text;
  $('#lb-pond').textContent = sub || '';
  const t = $('#lb-tier');
  t.hidden = !tier || tier === 'normal';
  t.className = 'tier ' + (tier || '');
  t.textContent = tier === 'superhard' ? 'SUPER HARD' : 'HARD';
  b.classList.remove('prewarm');
  b.hidden = false;
  // played with the Web Animations API: it restarts without forcing a layout of the whole page
  // (this runs just as a level appears, when the page has the most to lay out)
  bannerAnim?.cancel();
  bannerAnim = b.animate(
    reducedMotion()
      ? [{ opacity: 0 }, { opacity: 1, offset: 0.15 }, { opacity: 1, offset: 0.8 }, { opacity: 0 }]
      : [
          { transform: 'translateX(-100%)', opacity: 0 },
          { transform: 'translateX(0)', opacity: 1, offset: 0.18 },
          { transform: 'translateX(0)', opacity: 1, offset: 0.75 },
          { transform: 'translateX(100%)', opacity: 0 },
        ],
    { duration: 1600, easing: 'cubic-bezier(.2,.9,.3,1)', fill: 'forwards' },
  );
  clearTimeout(bannerTimer);
  bannerTimer = setTimeout(() => (b.hidden = true), 1700);
}

// animated on the compositor (transform and opacity only), so a word never costs a smooth frame
const POP = 'cubic-bezier(.2,1.6,.4,1)';
const CALLOUT = [
  { transform: 'translate(-50%, -50%) scale(.3) rotate(-10deg)', opacity: 0, easing: POP },
  { transform: 'translate(-50%, -50%) scale(1.15) rotate(3deg)', opacity: 1, offset: 0.25, easing: POP },
  { transform: 'translate(-50%, -50%) scale(1) rotate(0deg)', offset: 0.4, easing: POP },
  { opacity: 1, offset: 0.8, easing: POP },
  { transform: 'translate(-50%, -80%) scale(.9) rotate(0deg)', opacity: 0 },
];

let calloutTimer;
let calloutAnim;
/** The big word in the middle of the screen for every few quick moves in a row. */
export function callout(text, cls = '') {
  const c = $('#callout');
  c.textContent = text;
  c.className = 'callout ' + cls;
  c.hidden = false;
  calloutAnim?.cancel();
  calloutAnim = c.animate(CALLOUT, { duration: 1000, fill: 'forwards' });
  clearTimeout(calloutTimer);
  calloutTimer = setTimeout(() => (c.hidden = true), 1100);
}

const praisePool = [];
let praiseNext = 0;
/**
 * A word of praise for a quick move: it pops up at (x, y) on screen, where the koi was, and floats
 * away. A few elements are reused, and only transform and opacity change.
 */
export function praise(text, x, y, tier = 0) {
  const layer = $('#fx-layer');
  if (!layer) return;
  const el = (praisePool[praiseNext] ||= document.createElement('div'));
  praiseNext = (praiseNext + 1) % 4;
  if (!el.isConnected) layer.appendChild(el);
  el.className = `praise c${tier}`;
  el.textContent = text;
  // kept on screen: about half the word's width from either edge, and below the top bar
  const half = text.length * 8 + 14;
  const px = Math.round(Math.max(half, Math.min(window.innerWidth - half, x)));
  const py = Math.round(Math.max(120, y - 24));
  const at = `translate(${px}px, ${py}px) translate(-50%, -50%)`;
  el.praiseAnim?.cancel();
  el.praiseAnim = el.animate(
    reducedMotion()
      ? [{ transform: `${at} translateY(0px) scale(1)`, opacity: 0 }, { opacity: 1, offset: 0.15 }, { opacity: 1, offset: 0.7 }, { transform: `${at} translateY(0px) scale(1)`, opacity: 0 }]
      : [
          { transform: `${at} translateY(0px) scale(.4)`, opacity: 0, easing: POP },
          { transform: `${at} translateY(-12px) scale(1.1)`, opacity: 1, offset: 0.2, easing: 'ease-out' },
          { transform: `${at} translateY(-18px) scale(1)`, offset: 0.35, easing: 'ease-in' },
          { opacity: 1, offset: 0.7, easing: 'ease-in' },
          { transform: `${at} translateY(-64px) scale(.95)`, opacity: 0 },
        ],
    { duration: 900, fill: 'forwards' },
  );
}

let twistTimer;
/**
 * The card that names a Hard or Super Hard level's twist ("Turtle Crossing") and what it does.
 * It slides down from the top, never blocks the board, and can be swiped away or tapped.
 */
export function twistCard(tier, name, desc, reward) {
  const old = $('#twist-card');
  old?.remove();
  if (!name) return;
  const el = document.createElement('div');
  el.id = 'twist-card';
  el.className = 'twist-card ' + tier;
  el.setAttribute('role', 'status');
  el.innerHTML = `<div class="tc-badge">${tier === 'superhard' ? 'SUPER HARD' : 'HARD'}</div>
    <div class="tc-text"><b>${name}</b><span>${desc}</span></div>
    ${reward ? `<div class="tc-reward"><i class="coin"></i>${reward}</div>` : ''}`;
  document.body.appendChild(el);
  requestAnimationFrame(() => el.classList.add('in'));
  const out = () => {
    clearTimeout(twistTimer);
    el.classList.remove('in');
    el.classList.add('out');
    setTimeout(() => el.remove(), 400);
  };
  el.addEventListener('pointerdown', out);
  twistTimer = setTimeout(out, 4200);
}

function visibleCoinPill() {
  return [...document.querySelectorAll('.coin-pill')].find((el) => el.offsetParent !== null);
}

/**
 * Coins that burst out of `fromEl`, hang for a moment, then arc into the coin counter, spinning
 * as they go. onLand(i) runs as each one arrives (sound and haptics), and the counter glows.
 */
export function flyCoins(fromEl, count = 8, onLand) {
  const to = visibleCoinPill();
  if (!fromEl || !to) {
    for (let i = 0; i < count; i++) onLand?.(i);
    return;
  }
  const a = fromEl.getBoundingClientRect();
  const bRect = to.querySelector('.coin')?.getBoundingClientRect() || to.getBoundingClientRect();
  const layer = $('#fx-layer');
  const reduced = reducedMotion();
  const sx = a.left + a.width / 2 - 13;
  const sy = a.top + a.height / 2 - 13;
  const coins = [];
  for (let i = 0; i < count; i++) {
    const c = document.createElement('span');
    c.className = 'coin fly-coin';
    layer.appendChild(c);
    const ang = Math.random() * Math.PI * 2;
    const burst = reduced ? 0 : 30 + Math.random() * 50;
    coins.push({
      el: c,
      bx: sx + Math.cos(ang) * burst,
      by: sy + Math.sin(ang) * burst * 0.7 - 10,
      delay: reduced ? 0 : 260 + i * 60,
      spin: 1.5 + Math.random() * 2,
      side: Math.random() < 0.5 ? -1 : 1,
      landed: false,
    });
  }
  const tx = bRect.left;
  const ty = bRect.top;
  const t0 = performance.now();
  const BURST = reduced ? 1 : 240;
  const FLY = reduced ? 300 : 560;
  const step = (now) => {
    const el = now - t0;
    let alive = false;
    coins.forEach((k, i) => {
      if (k.landed) return;
      alive = true;
      let x;
      let y;
      let sc;
      if (el < BURST) {
        const u = el / BURST;
        const e = 1 - Math.pow(1 - u, 3);
        x = sx + (k.bx - sx) * e;
        y = sy + (k.by - sy) * e;
        sc = 0.4 + 0.75 * e;
      } else if (el < k.delay) {
        // hover: a gentle bob while the others are still bursting out
        x = k.bx;
        y = k.by + Math.sin((el - BURST) / 90 + i) * 2;
        sc = 1.15;
      } else {
        const u = Math.min(1, (el - k.delay) / FLY);
        const e = u * u * (3 - 2 * u) * 0.35 + u * u * 0.65;
        // a curved path: the control point pulls each coin out to one side
        const cx = (k.bx + tx) / 2 + k.side * 90;
        const cy = Math.min(k.by, ty) - 40;
        const om = 1 - e;
        x = om * om * k.bx + 2 * om * e * cx + e * e * tx;
        y = om * om * k.by + 2 * om * e * cy + e * e * ty;
        sc = 1.15 - 0.25 * e;
        if (u >= 1) {
          k.landed = true;
          k.el.remove();
          onLand?.(i);
          replay(to, 'bump');
          return;
        }
      }
      // the coin turns over as it flies: squash its width, and darken its face as it turns away
      const turn = Math.cos((el / 1000) * k.spin * Math.PI * 2);
      k.el.style.transform = `translate(${x}px, ${y}px) scale(${(sc * Math.max(0.18, Math.abs(turn))).toFixed(3)}, ${sc.toFixed(3)})`;
      k.el.style.filter = turn < 0 ? 'brightness(.82)' : '';
      k.el.style.opacity = '1';
    });
    if (alive) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

/** Counts a number up inside `el`, e.g. "+0" to "+40". */
export function countUp(el, to, ms = 600, prefix = '+') {
  if (!el) return;
  const t0 = performance.now();
  const step = (now) => {
    const k = Math.min(1, (now - t0) / ms);
    el.textContent = prefix + Math.round(to * (1 - Math.pow(1 - k, 3))).toLocaleString();
    if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

/** A burst of paper confetti over everything (also above the map and pop-ups). */
export function confetti(count = 70) {
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  const layer = $('#fx-layer');
  const colors = ['#ff6b5b', '#ffd34d', '#3fbf8f', '#4e9bf5', '#c58cf0', '#ff9fc6'];
  const w = window.innerWidth;
  for (let i = 0; i < count; i++) {
    const p = document.createElement('i');
    p.className = 'confetti';
    p.style.background = colors[i % colors.length];
    p.style.left = `${Math.random() * w}px`;
    p.style.setProperty('--dx', `${(Math.random() - 0.5) * 160}px`);
    p.style.setProperty('--rot', `${(Math.random() - 0.5) * 1080}deg`);
    p.style.animationDuration = `${1.6 + Math.random() * 1.4}s`;
    p.style.animationDelay = `${Math.random() * 0.35}s`;
    if (i % 3 === 0) p.style.borderRadius = '50%';
    layer.appendChild(p);
    setTimeout(() => p.remove(), 3600);
  }
}
