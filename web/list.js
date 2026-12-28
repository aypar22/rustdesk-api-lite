// Lists of the console: selecting rows, dragging them, sortable tables and the page layout around them.
import { h, t, icon, menu, collator } from './ui.js';

const onMac = /mac|iphone|ipad/i.test(navigator.userAgent);
const CONTROL = 'button, a, input, select, textarea, label';

// ---------- dragging ----------
// Any element can take a drop: droppable(el, { can(load), label, drop(load, at) }).
// `load` is what picker's drag() returned; `at` is { x, y, copy, move }, where copy and
// move say that Alt or Shift was held.
const targets = new WeakMap();
export function droppable(el, target) { el.dataset.drop = ''; targets.set(el, target); return el; }

function startDrag(load, start) {
  const root = document.documentElement;
  const hint = h('small', null), ghost = h('div', { class: 'ghost', 'aria-hidden': 'true' }, h('b', { class: 'trunc' }, load.label), hint);
  document.body.append(ghost);
  root.classList.add('dragging');
  for (const el of document.querySelectorAll('[data-drop]')) el.classList.add(targets.get(el)?.can(load) ? 'drop-yes' : 'drop-no');
  let x = start.clientX, y = start.clientY, over = null, frame = 0;
  const aim = () => {
    ghost.style.transform = `translate(${Math.min(x + 14, innerWidth - ghost.offsetWidth - 8)}px, ${Math.min(y + 14, innerHeight - ghost.offsetHeight - 8)}px)`;
    const el = document.elementFromPoint(x, y)?.closest('.drop-yes') || null;
    if (el === over) return;
    over?.classList.remove('drop-over');
    over = el;
    over?.classList.add('drop-over');
    hint.textContent = over ? '\u2192 ' + targets.get(over).label : '';
  };
  // Near its upper or lower edge the list of targets scrolls by itself.
  const roll = () => {
    const box = document.elementFromPoint(x, y)?.closest('.ab-side');
    if (box) {
      const r = box.getBoundingClientRect(), edge = 40;
      const d = y < r.top + edge ? y - r.top - edge : y > r.bottom - edge ? y - r.bottom + edge : 0;
      if (d) { box.scrollTop += d / 4; aim(); }
    }
    frame = requestAnimationFrame(roll);
  };
  const end = () => {
    cancelAnimationFrame(frame);
    for (const [type, fn] of on) removeEventListener(type, fn, true);
    root.classList.remove('dragging');
    ghost.remove();
    for (const el of document.querySelectorAll('[data-drop]')) el.classList.remove('drop-yes', 'drop-no', 'drop-over');
  };
  const on = [
    ['pointermove', e => { if (e.pointerId === start.pointerId) { x = e.clientX; y = e.clientY; aim(); } }],
    ['pointerup', e => {
      if (e.pointerId !== start.pointerId) return;
      const target = over && targets.get(over);
      // The click that follows belongs to the drag, not to the row under the pointer.
      const swallow = c => { c.stopPropagation(); c.preventDefault(); };
      addEventListener('click', swallow, { capture: true, once: true });
      setTimeout(() => removeEventListener('click', swallow, true));
      end();
      target?.drop(load, { x: e.clientX, y: e.clientY, copy: e.altKey, move: e.shiftKey });
    }],
    ['pointercancel', e => { if (e.pointerId === start.pointerId) end(); }],
    ['blur', e => { if (e.target === window) end(); }],
    ['keydown', e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); end(); } }],
  ];
  for (const [type, fn] of on) addEventListener(type, fn, true);
  aim();
  roll();
}

// ---------- selecting ----------
// picker(root, o) makes the elements with data-key inside root selectable, like files in a folder:
//   click selects, Ctrl/Cmd+click adds, Shift+click takes a range, double click or Enter opens,
//   right click or the three dots open the menu, arrows move, Space toggles, Ctrl/Cmd+A takes all,
//   Escape clears, Delete removes, and dragging takes the selection along.
// o = { sel: Set, at: { cur, from }, keys(), changed(), open(key), menu(keys), remove(keys), drag(keys) }
// The caller keeps `sel` and `at`, so both survive when the page is drawn again.
export function picker(root, o) {
  const { sel, at } = o;
  const node = key => root.querySelector(`[data-key="${CSS.escape(key)}"]`);
  const picked = () => o.keys().filter(k => sel.has(k));
  const sync = () => {
    const keys = o.keys();
    if (!keys.includes(at.cur)) at.cur = keys[0];
    for (const el of root.querySelectorAll('[data-key]')) {
      const on = sel.has(el.dataset.key);
      el.classList.toggle('sel', on);
      el.tabIndex = el.dataset.key === at.cur ? 0 : -1;
      const box = el.querySelector('.pick-box');
      if (box) box.checked = on;
    }
    const all = root.querySelector('.pick-all');
    if (all) { const n = keys.filter(k => sel.has(k)).length; all.checked = n > 0 && n === keys.length; all.indeterminate = n > 0 && n < keys.length; }
  };
  const done = () => { sync(); o.changed(); };
  const only = key => { sel.clear(); sel.add(key); at.cur = at.from = key; done(); };
  const toggle = key => { if (!sel.delete(key)) sel.add(key); at.cur = at.from = key; done(); };
  const range = (key, keep) => {
    const keys = o.keys(), a = Math.max(0, keys.indexOf(at.from)), b = keys.indexOf(key);
    if (!keep) sel.clear();
    for (const k of keys.slice(Math.min(a, b), Math.max(a, b) + 1)) sel.add(k);
    at.cur = key;
    done();
  };
  const clear = () => { if (sel.size) { sel.clear(); done(); } };
  const openMenu = (key, where) => { if (!sel.has(key)) only(key); menu(where, o.menu(picked())); };
  let touch = false;

  root.addEventListener('click', e => {
    if (e.target.closest('.pick-all')) { const all = e.target.checked; sel.clear(); if (all) for (const k of o.keys()) sel.add(k); done(); return; }
    const item = e.target.closest('[data-key]');
    if (!item) { if (!e.target.closest(CONTROL + ', th')) clear(); return; }
    const key = item.dataset.key;
    if (e.target.closest('.pick-box')) { e.shiftKey && at.from ? range(key, true) : toggle(key); return; }
    if (e.target.closest(CONTROL)) return;
    if (e.shiftKey && at.from) range(key, e.ctrlKey || e.metaKey);
    else if (e.ctrlKey || e.metaKey || touch) toggle(key);
    else only(key);
    node(key)?.focus({ preventScroll: true });
  });
  root.addEventListener('dblclick', e => {
    const item = e.target.closest('[data-key]');
    if (item && !touch && !e.target.closest(CONTROL)) o.open(item.dataset.key);
  });
  // Shift+right click leaves the browser's own menu within reach.
  root.addEventListener('contextmenu', e => {
    const item = e.target.closest('[data-key]');
    if (!item || e.shiftKey) return;
    e.preventDefault();
    const r = item.getBoundingClientRect(), byKey = e.clientX === 0 && e.clientY === 0;
    openMenu(item.dataset.key, byKey ? { x: r.left + 40, y: r.top + r.height / 2 } : { x: e.clientX, y: e.clientY });
  });
  root.addEventListener('keydown', e => {
    const item = e.target.closest('[data-key]');
    if (!item || (e.target !== item && !e.target.matches('.pick-box'))) return;
    const keys = o.keys(), i = keys.indexOf(item.dataset.key), ctrl = e.ctrlKey || e.metaKey;
    // Tiles flow in rows: up and down move by as many as fit side by side.
    const top = item.offsetTop, row = [...item.parentElement.children].filter(c => c.offsetTop === top).length;
    const step = { ArrowDown: row, ArrowUp: -row, Home: -keys.length, End: keys.length, ...(row > 1 ? { ArrowRight: 1, ArrowLeft: -1 } : {}) }[e.key];
    if (step) {
      const key = keys[Math.max(0, Math.min(keys.length - 1, i + step))];
      if (e.shiftKey) range(key); else if (ctrl) { at.cur = key; sync(); } else only(key);
      const el = node(key);
      el?.focus({ preventScroll: true });
      el?.scrollIntoView({ block: 'nearest' });
    } else if (e.key === ' ' && e.target === item) toggle(item.dataset.key);
    else if (e.key === 'Enter' && e.target === item) o.open(item.dataset.key);
    else if (ctrl && e.key.toLowerCase() === 'a') { for (const k of keys) sel.add(k); done(); }
    else if (e.key === 'Escape' && sel.size) clear();
    else if (o.remove && (e.key === 'Delete' || (onMac && e.key === 'Backspace')) && sel.size) o.remove(picked());
    else return;
    e.preventDefault();
  });
  root.addEventListener('dragstart', e => e.preventDefault());
  root.addEventListener('pointerdown', e => {
    touch = e.pointerType === 'touch';
    const item = e.target.closest('[data-key]');
    if (!o.drag || !item || touch || e.button !== 0 || (onMac && e.ctrlKey) || e.target.closest(CONTROL)) return;
    const stop = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', stop); removeEventListener('pointercancel', stop); };
    const move = m => {
      if (m.pointerId !== e.pointerId || Math.hypot(m.clientX - e.clientX, m.clientY - e.clientY) < 6) return;
      stop();
      if (!sel.has(item.dataset.key)) only(item.dataset.key);
      const load = o.drag(picked());
      if (load) startDrag(load, m);
    };
    addEventListener('pointermove', move); addEventListener('pointerup', stop); addEventListener('pointercancel', stop);
  });
  // After the rows changed: what is no longer on screen is no longer selected either, so
  // that nothing hidden by a filter is changed by mistake.
  return { sync: () => { const keys = new Set(o.keys()); let n = sel.size; for (const k of sel) if (!keys.has(k)) sel.delete(k); sync(); if (n !== sel.size) o.changed(); }, picked, clear };
}
export const pickBox = name => h('input', { type: 'checkbox', class: 'pick-box', tabindex: '-1', 'aria-label': t('Select {0}', name) });

// ---------- tables ----------
// table(o) draws rows under column headings that sort them. A column is
//   { id, label, width, prio, value(row), cell(row) }
// Without value() it does not sort. prio 0 to 4 says which columns leave first when the
// table gets narrow; the column without a width takes the rest. o = { label, cols, key(row), sort: { by, dir }, sorted(), natural, pick }.
// With `natural` a third click on a heading returns to the order the rows came in. `also` holds
// orders that have no column.
export function table(o) {
  const cols = o.cols.filter(Boolean), cache = new Map();
  const head = h('tr', null, o.pick && h('th', { class: 'c-pick', scope: 'col' }, h('input', { type: 'checkbox', class: 'pick-all', 'aria-label': t('Select all') })),
    cols.map(c => h('th', { scope: 'col', class: c.prio != null && 'p' + c.prio, style: c.width && 'width:' + c.width }, c.value
      ? h('button', { type: 'button', class: 'sort-btn', onclick: () => {
        const s = o.sort;
        if (s.by !== c.id) { s.by = c.id; s.dir = c.first || 1; } else if (o.natural && s.dir !== (c.first || 1)) { s.by = ''; s.dir = 1; } else s.dir = -s.dir;
        o.sorted();
      } }, h('span', { class: 'trunc' }, c.label), icon('sort')) : c.label)),
    o.actions && h('th', { class: 'c-act' }, h('span', { class: 'sr' }, t('Actions'))));
  const body = h('tbody', null);
  const el = h('table', { 'aria-label': o.label }, h('thead', null, head), body);
  const paint = rows => {
    const by = cols.find(c => c.id === o.sort.by && c.value);
    [...head.children].slice(o.pick ? 1 : 0).forEach((th, i) => { if (by && cols[i] === by) th.setAttribute('aria-sort', o.sort.dir > 0 ? 'ascending' : 'descending'); else th.removeAttribute('aria-sort'); });
    const sorted = sortRows(rows, (by || o.also?.find(c => c.id === o.sort.by))?.value, o.sort.dir);
    // A row is built again only when something in it changed, which keeps the focus and an
    // open menu in place while states come in.
    const seen = new Set();
    const nodes = sorted.map(r => {
      const key = o.key(r), sig = o.sig(r), old = cache.get(key);
      seen.add(key);
      if (old?.sig === sig) return old.tr;
      const tr = h('tr', { 'data-key': key }, o.pick && h('td', { class: 'c-pick' }, pickBox(o.name(r))),
        cols.map((c, i) => h(i ? 'td' : 'th', { class: c.prio != null && 'p' + c.prio, scope: i ? null : 'row' }, c.cell(r))),
        o.actions && h('td', { class: 'c-act' }, h('div', { class: 'acts' }, o.actions(r))));
      cache.set(key, { tr, sig });
      return tr;
    });
    for (const k of cache.keys()) if (!seen.has(k)) cache.delete(k);
    const focus = body.contains(document.activeElement) && document.activeElement;
    nodes.forEach((n, i) => { if (body.children[i] !== n) body.insertBefore(n, body.children[i] || null); });
    while (body.children.length > nodes.length) body.lastElementChild.remove();
    if (focus && focus.isConnected && document.activeElement !== focus) focus.focus({ preventScroll: true }); // a moved row loses it
    return sorted;
  };
  return { el, paint };
}
// Sorts by a value; numbers as numbers, text the way the language does it, and rows without a value last.
export function sortRows(rows, value, dir = 1) {
  if (!value) return rows;
  const text = collator(), none = v => v === '' || v == null;
  return rows.map(r => [value(r), r]).sort(([a], [b]) => none(a) || none(b) ? none(a) - none(b) : dir * (typeof a === 'number' && typeof b === 'number' ? a - b : text.compare(a, b))).map(x => x[1]);
}

// ---------- page layout ----------
// The buttons for the selected rows. They float over the list, so that selecting a row
// moves nothing under the pointer.
export function actionBar() {
  const el = h('div', { class: 'actbar hide', role: 'toolbar', 'aria-label': t('Actions for the selection') });
  return { el, show(n, items, clear) {
    el.classList.toggle('hide', !n);
    el.replaceChildren(...(n ? [h('b', null, t('{0} selected', n)), h('div', { class: 'actbar-items' }, items.filter(Boolean).map(it => {
      const b = h('button', { type: 'button', class: it.danger && 'danger', 'aria-haspopup': it.sub && 'menu', title: it.label, onclick: () => it.sub ? menu(b, it.sub) : it.run() }, icon(it.icon), h('span', null, it.label));
      return b;
    })), h('button', { type: 'button', class: 'icon-btn', title: t('Clear'), 'aria-label': t('Clear'), onclick: clear }, icon('close'))] : []));
  } };
}
// The pane at the left of a page. A group is { title, add: { label, run }, items, foot }, an item
// { label, count, icon, dot, on, toggle, run, menu(), drop }. Phones get the same choices as a select.
export function sidePane(groups) {
  groups = groups.filter(Boolean);
  const pane = h('div', { class: 'ab-side' }, groups.map(g => h('div', { class: 'group' },
    g.title && h('h2', null, h('span', { class: 'trunc' }, g.title), g.add && h('button', { class: 'icon-btn', type: 'button', title: g.add.label, 'aria-label': g.add.label, onclick: g.add.run }, icon('plus'))),
    g.items.filter(Boolean).map(it => {
      const b = h('button', { type: 'button', class: 'pick' + (it.on ? ' on' : ''), 'aria-pressed': it.toggle ? String(!!it.on) : null, 'aria-current': !it.toggle && it.on ? 'true' : null,
        onclick: () => { if (it.toggle) { it.on = !it.on; b.classList.toggle('on', it.on); b.setAttribute('aria-pressed', String(it.on)); } it.run(); },
        oncontextmenu: e => { if (it.menu && !e.shiftKey) { e.preventDefault(); menu({ x: e.clientX, y: e.clientY }, it.menu()); } } },
      it.dot ? h('i', { class: 'tagdot', style: 'background:' + it.dot }) : it.icon && icon(it.icon), h('span', { class: 'trunc' }, it.label), it.count != null && h('small', null, it.count));
      if (it.drop) droppable(b, { label: it.label, ...it.drop });
      if (!it.menu) return b;
      // The same menu without a right click, for keyboards and touch screens.
      const more = h('button', { class: 'icon-btn pick-more', type: 'button', 'aria-label': t('Actions for {0}', it.label), 'aria-haspopup': 'menu', onclick: () => menu(more, it.menu()) }, icon('more'));
      return h('div', { class: 'pick-row' }, b, more);
    }), g.foot)));
  const flat = groups.flatMap(g => g.items.filter(it => it && !it.toggle));
  const sel = flat.length > 1 && h('select', { 'aria-label': groups[0].title || t('Show'), onchange: e => flat[e.target.value].run() },
    groups.map(g => { const own = g.items.filter(it => it && !it.toggle); const opts = own.map(it => h('option', { value: flat.indexOf(it), selected: it.on }, it.label + (it.count != null ? ` (${it.count})` : ''))); return g.title && opts.length ? h('optgroup', { label: g.title }, opts) : opts; }));
  return { pane, select: sel };
}
// One page: the pane, a toolbar that stays, the rows that scroll, and the details at the right.
export function layout({ side, narrow, bar, body, foot, actions, detail }) {
  const { pane, select } = side || {};
  return h('div', { class: 'ab' + (narrow ? ' narrow' : '') + (side ? '' : ' plain') }, pane,
    h('div', { class: 'ab-main' }, h('div', { class: 'ab-top' }, select && h('div', { class: 'ab-select' }, select), bar), h('div', { class: 'ab-scroll' }, body, foot), actions), detail);
}
