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
  shop: svg('<path d="M5 8h14l-1.2 12.5H6.2z"/><path d="M9 8V6.5a3 3 0 0 1 6 0V8"/>'),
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
  noads: svg('<rect x="2.5" y="5" width="19" height="14" rx="3"/><path d="M10 9.2v5.6l4.6-2.8z" fill="currentColor" stroke-width="1"/><path d="M3.5 3.5l17 17" stroke-width="2.6"/>'),
};

export const $ = (s) => document.querySelector(s);

export function show(el) {
  (typeof el === 'string' ? $(el) : el).hidden = false;
}
export function hide(el) {
  (typeof el === 'string' ? $(el) : el).hidden = true;
}

export function injectIcons() {
  for (const el of document.querySelectorAll('[data-icon]')) el.innerHTML = ICONS[el.dataset.icon] + el.innerHTML;
}

// ---------- modals ----------

let modalStack = [];

/**
 * opts: { title, html, buttons: [{label, cls, icon, onClick(close), disabled, id}], dismissible, className, onClose }
 */
export function modal(opts) {
  const root = $('#modal-root');
  const back = document.createElement('div');
  back.className = 'modal-backdrop';
  const box = document.createElement('div');
  box.className = 'modal ' + (opts.className || '');
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-modal', 'true');
  if (opts.title) box.setAttribute('aria-label', opts.title);
  box.innerHTML = `${opts.dismissible !== false ? `<button class="modal-x" aria-label="Close">${ICONS.close}</button>` : ''}
    ${opts.title ? `<h2>${opts.title}</h2>` : ''}
    <div class="modal-body">${opts.html || ''}</div>
    <div class="modal-actions"></div>`;
  back.appendChild(box);
  root.appendChild(back);
  let closed = false;
  const close = (result) => {
    if (closed) return;
    closed = true;
    back.classList.add('closing');
    setTimeout(() => back.remove(), 180);
    modalStack = modalStack.filter((m) => m !== handle);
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
  if (opts.dismissible !== false) back.addEventListener('pointerdown', (e) => e.target === back && close('dismiss'));
  const handle = { close, el: box };
  modalStack.push(handle);
  requestAnimationFrame(() => back.classList.add('open'));
  return handle;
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

export function setCoins(n, bump = false) {
  for (const el of document.querySelectorAll('.coin-pill b')) {
    el.textContent = n.toLocaleString();
    if (bump) {
      el.parentElement.classList.remove('bump');
      void el.offsetWidth;
      el.parentElement.classList.add('bump');
    }
  }
}

/** Coach bubble at the bottom of the screen; `bottom` lifts it above the booster bar. */
export function coach(text, bottom) {
  const c = $('#coach');
  if (c.textContent !== text || c.hidden) {
    c.textContent = text;
    c.style.animation = 'none';
    void c.offsetWidth;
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
