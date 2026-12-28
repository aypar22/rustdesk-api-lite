// Shared parts of the console: language, DOM helpers, icons, dates, menus and dialogs.
import { TR } from './tr.js';

// English text is the key, other languages map from it.
export let lang = localStorage.getItem('rdl-lang') || ((navigator.language || 'en').toLowerCase().startsWith('tr') ? 'tr' : 'en');
export const setLang = l => { lang = l; localStorage.setItem('rdl-lang', l); };
export function t(s, ...a) {
  const out = (lang === 'tr' && TR[s]) || s;
  return out.replace(/\{(\d)\}/g, (_, i) => a[i] ?? '');
}

// ---------- small DOM helpers ----------
export function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'value') el.value = v;
    else if (k === 'checked' || k === 'disabled' || k === 'selected' || k === 'open') el[k] = !!v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat(Infinity).filter(k => k != null && k !== false));
  return el;
}
const ICONS = {
  books: '<path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3z"/><path d="M5 17a3 3 0 0 1 3-3h11"/><path d="M9 8h6"/>',
  devices: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.6a3.5 3.5 0 0 1 0 6.8M18 14.5a6.5 6.5 0 0 1 3.5 5.5"/>',
  sessions: '<rect x="4" y="10" width="16" height="10" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
  logs: '<path d="M6 3h9l4 4v14H6z"/><path d="M9 12h7M9 16h7M9 8h3"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1"/>',
  more: '<circle cx="12" cy="5" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="12" cy="19" r="1.2"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  out: '<path d="M10 4H5v16h5M15 8l4 4-4 4M19 12H9"/>',
  tiles: '<rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><rect x="13" y="13" width="7" height="7" rx="1.5"/>',
  list: '<path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/>',
  side: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>',
  info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5M12 8h.01"/>',
  edit: '<path d="M4 20l1-4L16 5l3 3L8 19z"/><path d="M14 7l3 3"/>',
  trash: '<path d="M5 7h14M10 7V4.5h4V7M7 7l1 13h8l1-13M10.5 11v5M13.5 11v5"/>',
  copy: '<rect x="8" y="8" width="11" height="12" rx="2"/><path d="M5 16V6a2 2 0 0 1 2-2h8"/>',
  move: '<path d="M4 6h6l2 2h8v11H4z"/><path d="M9 13.5h6M12.5 11l2.5 2.5-2.5 2.5"/>',
  tag: '<path d="M4 4h8l8 8-8 8-8-8z"/><path d="M8.5 8.5h.01"/>',
  link: '<path d="M10 14l4-4M8 12l-2.5 2.5a3.2 3.2 0 0 0 4.5 4.5L12.5 16.5M16 12l2.5-2.5a3.2 3.2 0 0 0-4.5-4.5L11.5 7.5"/>',
  file: '<path d="M6 3h8l4 4v14H6z"/><path d="M12 17v-6M9.5 13.5L12 11l2.5 2.5"/>',
  camera: '<rect x="3" y="7" width="12" height="10" rx="2"/><path d="M15 11l6-3v8l-6-3"/>',
  tunnel: '<path d="M4 18v-5a8 8 0 0 1 16 0v5"/><path d="M8 18v-5a4 4 0 0 1 8 0v5"/>',
  relay: '<circle cx="5" cy="12" r="2"/><circle cx="19" cy="12" r="2"/><rect x="10" y="9" width="4" height="6" rx="1"/><path d="M7 12h3M14 12h3"/>',
  share: '<circle cx="6" cy="12" r="2.5"/><circle cx="17" cy="6" r="2.5"/><circle cx="17" cy="18" r="2.5"/><path d="M8.3 10.9l6.4-3.7M8.3 13.1l6.4 3.7"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4.5 20a7.5 7.5 0 0 1 15 0"/>',
  key: '<circle cx="8" cy="15" r="4"/><path d="M11 12l8-8M16 7l3 3"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M4 7l8 6 8-6"/>',
  down: '<path d="M12 4v11M7.5 11l4.5 4.5 4.5-4.5M5 20h14"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  chevron: '<path d="M9.5 6l6 6-6 6"/>',
  sort: '<path d="M7 14l5 5 5-5"/>',
  stop: '<circle cx="12" cy="12" r="8.5"/><path d="M6 6l12 12"/>',
  globe: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c5 5 5 12 0 17M12 3.5c-5 5-5 12 0 17"/>',
  server: '<rect x="4" y="4" width="16" height="7" rx="1.5"/><rect x="4" y="13" width="16" height="7" rx="1.5"/><path d="M7.5 7.5h.01M7.5 16.5h.01"/>',
  update: '<path d="M19 12a7 7 0 1 1-2.2-5.1M19 4v4h-4"/>',
  go: '<path d="M5 12h13M12.5 6l6 6-6 6"/>',
  // platform glyphs (own drawings, not vendor logos)
  windows: '<path d="M4 5h7v6H4zM13 5h7v6h-7zM4 13h7v6H4zM13 13h7v6h-7z"/>',
  mac: '<rect x="4" y="5" width="16" height="11" rx="1.5"/><path d="M2 19h20"/><path d="M10 19l.5-3M14 19l-.5-3"/>',
  linux: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 9l3 3-3 3M12 15h5"/>',
  android: '<rect x="7" y="2.5" width="10" height="19" rx="2.5"/><path d="M11 18.5h2"/>',
  unknown: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>',
};
export function icon(name) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24');
  s.setAttribute('aria-hidden', 'true');
  s.innerHTML = ICONS[name] || ICONS.unknown;
  return s;
}
export function platformIcon(p) {
  p = (p || '').toLowerCase();
  return icon(p.includes('win') ? 'windows' : p.includes('mac') || p.includes('ios') ? 'mac' : p.includes('linux') ? 'linux' : p.includes('android') ? 'android' : 'unknown');
}
export function hash(s) { let x = 7; for (const c of String(s)) x = (x * 31 + c.codePointAt(0)) >>> 0; return x; }
export const peerColor = (id, platform) => `hsl(${hash(id + '|' + (platform || '')) % 360} 52% 44%)`;
export const PALETTE = [0xFFE5484D, 0xFFF76B15, 0xFFFFB224, 0xFF46A758, 0xFF12A594, 0xFF00A2C7, 0xFF0071FF, 0xFF5B5BD6, 0xFF8E4EC6, 0xFFD6409F, 0xFF8D8D8D, 0xFF5F6D7E];
export const tagColor = tg => '#' + (((tg.color ? tg.color : PALETTE[hash(tg.name) % PALETTE.length]) >>> 0) & 0xFFFFFF).toString(16).padStart(6, '0');

// A short message at the bottom. With { action, run } it carries a button, such as "Undo".
export function toast(msg, { action, run } = {}) {
  document.querySelector('.toast')?.remove();
  const el = h('div', { class: 'toast', role: 'status', popover: 'manual' }, h('span', null, msg),
    action && h('button', { type: 'button', onclick: () => { el.remove(); run(); } }, action));
  document.body.append(el);
  el.showPopover?.(); // the top layer, so that an open dialog does not cover it
  setTimeout(() => el.remove(), action ? 9000 : 3200);
}
export async function copy(text) {
  try { await navigator.clipboard.writeText(text); toast(t('Copied')); } catch { prompt(t('Copy'), text); }
}
export function ago(ts) {
  if (!ts) return t('never');
  const s = Math.max(0, Date.now() / 1000 - ts);
  if (s < 90) return t('just now');
  if (s < 3600) return t('{0} min ago', Math.round(s / 60));
  if (s < 86400) return t('{0} h ago', Math.round(s / 3600));
  return t('{0} d ago', Math.round(s / 86400));
}
// Dates follow the viewer: a format and a time zone chosen in the settings, kept in this browser.
// Without a choice the format follows the language of the console and the zone is the device's.
export let dateFmt = localStorage.getItem('rdl-date') || 'auto', timeZone = localStorage.getItem('rdl-tz') || '';
export const setDateFmt = v => { dateFmt = v; localStorage.setItem('rdl-date', v); };
export const setTimeZone = v => { timeZone = v; if (v) localStorage.setItem('rdl-tz', v); else localStorage.removeItem('rdl-tz'); };
export function when(ts, fmt = dateFmt) {
  if (!ts) return '';
  const d = new Date(ts * 1000), tz = timeZone || undefined;
  try {
    if (fmt === 'auto') return d.toLocaleString(lang === 'tr' ? 'tr-TR' : undefined, { dateStyle: 'short', timeStyle: 'short', timeZone: tz });
    const part = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: tz }).formatToParts(d).map(x => [x.type, x.value]));
    if (fmt === 'iso') return `${part.year}-${part.month}-${part.day} ${part.hour}:${part.minute}`;
    if (fmt === 'mdy') return `${part.month}/${part.day}/${part.year} ${part.hour % 12 || 12}:${part.minute} ${part.hour < 12 ? 'AM' : 'PM'}`;
    return `${part.day}.${part.month}.${part.year} ${part.hour}:${part.minute}`;
  } catch { return d.toLocaleString(); } // a time zone name this browser does not know
}
export function span(sec) {
  if (sec < 60) return sec + ' s';
  if (sec < 3600) return Math.round(sec / 60) + ' min';
  return (sec / 3600).toFixed(1) + ' h';
}

// RustDesk IDs may carry their own server: 123456789@host?key=abc
export function splitId(full) {
  const m = /^([^@]+)@([^?]+)(?:\?key=(.*))?$/.exec(full || '');
  return m ? { id: m[1], server: m[2], key: m[3] || '' } : { id: full || '', server: '', key: '' };
}
export const joinId = p => p.server ? `${p.id}@${p.server}${p.key ? '?key=' + p.key : ''}` : p.id;
export const fmtId = id => /^\d+$/.test(id) ? id.replace(/\B(?=(\d{3})+(?!\d))/g, ' ') : id;

// Text for searching: without case and accents, so that "istanbul" finds "İSTANBUL" and "sube" finds "Şube".
export const fold = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/ı/g, 'i');
// matcher(query) tells whether a row's values contain every word of the query. Ids are
// shown as "123 456 789", so a number typed or pasted with spaces matches too.
export function matcher(q) {
  const words = fold(q).split(/\s+/).filter(Boolean);
  if (!words.length) return () => true;
  const id = words.every(w => /^\d+$/.test(w)) ? words.join('') : '';
  return values => { const hay = values.map(fold).join('\n'); return (id && hay.includes(id)) || words.every(w => hay.includes(w)); };
}
export const collator = () => new Intl.Collator(lang, { numeric: true, sensitivity: 'base' });

// Saves rows as a CSV file. Text that a spreadsheet would run as a formula is made plain.
export function saveCSV(name, head, rows) {
  const cell = v => { const s = String(Array.isArray(v) ? v.join(' ') : v ?? ''); return '"' + (/^[=@\t\r]|^[+-](?![\d\s.,()-]*$)/.test(s) ? "'" + s : s).replace(/"/g, '""') + '"'; };
  const url = URL.createObjectURL(new Blob(['\ufeff' + [head, ...rows].map(r => r.map(cell).join(',')).join('\r\n')], { type: 'text/csv' }));
  const a = h('a', { href: url, download: name.replace(/[^\p{L}\p{N}.-]+/gu, '_') + '.csv' });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

// ---------- menus and dialogs ----------
// menu(at, items) opens a menu under an element or at a point { x, y }. An item is '-', { head },
// { note } or { label, icon, dot, run, danger, checked, disabled, sub: items }.
// Arrow keys, Home, End and the first letters move through it; Escape closes it.
let openMenu = null;
export const closeMenu = () => openMenu?.close();
export function menu(at, items) {
  const anchor = at instanceof Element ? at : null;
  if (anchor && openMenu?.anchor === anchor) { closeMenu(); return; }
  closeMenu();
  const back = document.activeElement, levels = [];
  let typed = '', typedAt = 0, timer = 0;
  const cut = depth => { for (const l of levels.splice(depth)) { l.from?.setAttribute('aria-expanded', 'false'); l.el.remove(); } };
  const close = refocus => {
    if (openMenu !== me) return;
    openMenu = null;
    clearTimeout(timer);
    cut(0);
    anchor?.removeAttribute('aria-expanded');
    for (const [type, fn] of outside) removeEventListener(type, fn, true);
    if (refocus !== false && back?.isConnected) back.focus({ preventScroll: true });
  };
  const inside = n => n instanceof Node && levels.some(l => l.el.contains(n));
  const outside = [
    ['pointerdown', e => { if (!inside(e.target) && !anchor?.contains(e.target)) close(false); }],
    ['scroll', e => { if (!inside(e.target)) close(false); }], ['resize', () => close(false)], ['blur', e => { if (e.target === window) close(false); }]];
  const me = { close, anchor };
  openMenu = me;
  const show = (list, depth, from) => {
    cut(depth);
    const el = h('div', { class: 'menu', role: 'menu', tabindex: '-1', popover: 'manual' }, tidy(list).map(it => {
      if (it === '-') return h('hr');
      if (it.head) return h('div', { class: 'menu-head trunc' }, it.head);
      if (it.note) return h('div', { class: 'menu-note' }, it.note);
      const mark = it.checked != null ? h('span', { class: 'menu-mark' }, it.checked && icon('check')) : null;
      const dot = it.dot && h('i', { class: 'tagdot', style: 'background:' + it.dot });
      const b = h('button', { type: 'button', role: it.checked != null ? 'menuitemcheckbox' : 'menuitem', 'aria-checked': it.checked != null && String(it.checked), tabindex: '-1',
        class: it.danger && 'danger', disabled: it.disabled, 'aria-haspopup': it.sub && 'menu', 'aria-expanded': it.sub && 'false',
        onclick: () => { if (it.sub) { show(it.sub, depth + 1, b); return; } close(); it.run(); },
        // One highlight for mouse and keyboard; a submenu opens when the pointer rests on its item.
        onpointermove: e => { if (e.pointerType === 'touch' || document.activeElement === b) return; b.focus({ preventScroll: true }); clearTimeout(timer);
          timer = setTimeout(() => { if (openMenu !== me) return; if (it.sub) { if (levels[depth + 1]?.from !== b) show(it.sub, depth + 1, b); } else cut(depth + 1); }, 130); } },
      mark, it.icon && icon(it.icon), dot, h('span', { class: 'grow trunc' }, it.label), it.sub && h('span', { class: 'menu-more' }, icon('chevron')));
      b.sub = it.sub;
      return b;
    }));
    el.addEventListener('keydown', e => {
      const all = [...el.querySelectorAll('button:not(:disabled)')], i = all.indexOf(document.activeElement);
      const to = b => { b?.focus(); e.preventDefault(); };
      if (e.key === 'ArrowDown') to(all[(i + 1) % all.length]);
      else if (e.key === 'ArrowUp') to(all[(i <= 0 ? all.length : i) - 1]);
      else if (e.key === 'Home') to(all[0]);
      else if (e.key === 'End') to(all.at(-1));
      else if (e.key === 'ArrowRight' && all[i]?.sub) { show(all[i].sub, depth + 1, all[i]); to(levels[depth + 1].el.querySelector('button:not(:disabled)')); }
      else if ((e.key === 'ArrowLeft' || e.key === 'Escape') && depth > 0) { cut(depth); to(from); }
      else if (e.key === 'Escape') { close(); e.preventDefault(); }
      else if (e.key === 'Tab') close();
      else if (e.key.length === 1 && e.key !== ' ' && !e.ctrlKey && !e.metaKey) {
        typed = e.timeStamp - typedAt < 700 ? typed + e.key : e.key; typedAt = e.timeStamp;
        to([...all.slice(i + (typed.length === 1 ? 1 : 0)), ...all].find(b => fold(b.textContent).startsWith(fold(typed))));
      }
      e.stopPropagation();
    });
    el.addEventListener('contextmenu', e => e.preventDefault());
    levels.push({ el, from });
    from?.setAttribute('aria-expanded', 'true');
    document.body.append(el);
    el.showPopover?.();
    const w = el.offsetWidth, ht = el.offsetHeight, r = from ? from.getBoundingClientRect() : anchor?.getBoundingClientRect();
    let x, y;
    if (from) { x = r.right + w + 6 <= innerWidth ? r.right + 2 : r.left - w - 2; y = r.top - 5; }
    else if (r) { x = r.right - w; y = r.bottom + 4 + ht + 8 <= innerHeight ? r.bottom + 4 : r.top - ht - 4; }
    else { x = at.x + w + 8 <= innerWidth ? at.x + 1 : at.x - w; y = at.y + ht + 8 <= innerHeight ? at.y + 1 : at.y - ht; }
    el.style.left = Math.max(8, Math.min(x, innerWidth - w - 8)) + 'px';
    el.style.top = Math.max(8, Math.min(y, innerHeight - ht - 8)) + 'px';
    if (depth === 0) el.focus({ preventScroll: true });
  };
  anchor?.setAttribute('aria-expanded', 'true');
  show(items, 0, null);
  for (const [type, fn] of outside) addEventListener(type, fn, true);
}
// Drops empty entries, and separators that would stand at an end or next to another one.
function tidy(list) {
  const out = [];
  for (const it of list.flat(Infinity)) if (it && !(it === '-' && (!out.length || out.at(-1) === '-'))) out.push(it);
  while (out.at(-1) === '-') out.pop();
  return out;
}
// The three-dot button that opens the same menu as a right click.
export function moreButton(name, items) {
  const b = h('button', { class: 'icon-btn', type: 'button', title: t('More'), 'aria-label': name ? t('Actions for {0}', name) : t('More'), 'aria-haspopup': 'menu', onclick: () => menu(b, items()) }, icon('more'));
  return b;
}
// dialog(title, body nodes, onSave(formData) -> may throw, options); resolves true when saved.
// body may be a function that gets the way to close: done(true). save: null leaves out the button,
// back(form) adds one that returns to the dialog before.
export function dialog(title, body, onSave, { save = t('Save'), danger = false, cancel = true, logo, back, wide } = {}) {
  closeMenu();
  return new Promise(resolve => {
    let done = false;
    // Resolve directly instead of waiting for the dialog's "close" event, which
    // some embedded browsers deliver late or not at all.
    const finish = ok => { if (done) return; done = true; if (d.open) d.close(); d.remove(); resolve(ok); };
    const err = h('div', { class: 'err', role: 'alert' });
    const submit = save && h('button', { class: 'btn ' + (danger ? 'danger' : 'primary'), type: 'submit' }, save);
    const form = h('form', { method: 'dialog', onsubmit: async e => {
      e.preventDefault();
      if (!submit) return;
      submit.disabled = true;
      try { await onSave(new FormData(form), form); finish(true); } catch (ex) { err.textContent = ex.message; submit.disabled = false; }
    } }, title && h('h2', null, logo, title), h('div', { class: 'body' }, typeof body === 'function' ? body(finish) : body), err,
    h('div', { class: 'actions' }, back && h('button', { class: 'btn back', type: 'button', onclick: () => { finish(false); back(form); } }, t('Back')), cancel && h('button', { class: 'btn', type: 'button', onclick: () => finish(false) }, t('Cancel')), submit));
    const d = h('dialog', { 'aria-label': title || t('Details'), class: wide && 'wide' }, form);
    d.addEventListener('cancel', e => { e.preventDefault(); finish(false); });
    d.addEventListener('close', () => finish(false));
    document.body.append(d);
    d.showModal();
  });
}
export const confirmBox = (text, label) => dialog(text, [], async () => {}, { save: label, danger: true });
export const field = (label, input, hint) => h('label', { class: 'field' }, h('span', null, label), input, hint && h('small', null, hint));
export const text = (name, value = '', extra = {}) => h('input', { type: 'text', name, value, autocomplete: 'off', ...extra });
// A row of buttons of which one is on.
export function seg(cur, opts, onPick) {
  const el = h('div', { class: 'seg', role: 'group' });
  const draw = () => el.replaceChildren(...opts.map(([v, l]) => h('button', { type: 'button', class: cur === v && 'on', 'aria-pressed': String(cur === v), onclick: () => { cur = v; draw(); onPick(v); } }, l)));
  draw();
  return el;
}
export const tagDot = tg => h('i', { class: 'tagdot', style: 'background:' + tagColor(tg) });
// Tells password managers which account a new password belongs to.
export const accountHint = name => h('input', { type: 'text', name: 'username', autocomplete: 'username', value: name, hidden: true });
