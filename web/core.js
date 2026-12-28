// What the pages of the console share: state, the server's API, addresses, and work on entries and devices.
import { h, t, icon, platformIcon, peerColor, copy, toast, dialog, field, text, splitId, tagDot, matcher, moreButton } from './ui.js';
import { picker, table, actionBar, layout } from './list.js';

const API = '/console/api';
export const state = { user: null, providers: [], version: '', overview: null };
// app.js puts its render() here; pages call refresh() after a change.
export const app = { render: async () => {} };
export const refresh = () => app.render();

export async function api(method, path, body) {
  const res = await fetch(API + path, {
    method, credentials: 'same-origin',
    headers: { 'X-RDL': '1', ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  let data = {};
  try { data = await res.json(); } catch { /* empty body */ }
  if (res.status === 401 && state.user) { state.user = null; refresh(); }
  if (!res.ok) throw Object.assign(new Error(data.error || res.statusText), { data });
  return data;
}

export const route = () => { const [view, arg] = location.hash.replace(/^#\/?/, '').split('/'); return { view: view || 'books', arg: arg && decodeURIComponent(arg) }; };
export const go = (view, arg) => { const to = '#/' + view + (arg ? '/' + encodeURIComponent(arg) : ''); if (location.hash === to) refresh(); else location.hash = to; };
// A choice that stays in this browser.
export const kept = (key, def = '') => localStorage.getItem('rdl-' + key) ?? def;
export const keep = (key, v) => localStorage.setItem('rdl-' + key, v);
// The sort order of a list, kept as "column" or "-column".
export function keptSort(key, def) {
  const v = kept(key, def), s = { by: v.replace(/^-/, ''), dir: v[0] === '-' ? -1 : 1 };
  return Object.assign(s, { save: () => keep(key, (s.dir < 0 ? '-' : '') + s.by) });
}

// ---------- connecting ----------
// The link the RustDesk app opens for an id such as 123, 123@host or 123@host?key=K.
// The app reads the query like a web form, where a bare "+" is a space, and server keys
// are base64 with "+" in them, so the values are percent-encoded.
// mode is one of the app's link commands (file-transfer, view-camera, terminal, port-forward, rdp).
export function connectURL(id, mode = 'connect', relay = false) {
  const q = id.indexOf('?');
  const params = (q < 0 ? [] : id.slice(q + 1).split('&')).map(kv => {
    const i = kv.indexOf('=');
    return i < 0 ? kv : kv.slice(0, i + 1) + encodeURIComponent(kv.slice(i + 1));
  });
  if (relay) params.push('relay=1');
  return 'rustdesk://' + (mode === 'connect' ? '' : mode + '/') + (q < 0 ? id : id.slice(0, q)) + (params.length ? '?' + params.join('&') : '');
}
export const openInApp = (id, mode, relay) => { location.href = connectURL(id, mode, relay); };
const onPhone = /android|iphone|ipad/i.test(navigator.userAgent);
// The page of the web client the administrator chose, for a device this server or its entry names.
function webURL(id) {
  const { client, web_client: page } = state.overview || {}, s = splitId(id);
  if (!page || s.server === 'public' || !(s.server || client.id_server)) return '';
  const v = { id: s.id, server: (s.server || client.id_server).replace(/:21116$/, ''), key: s.server ? s.key : client.key };
  return page.replace(/\{(id|server|key)\}/g, (_, k) => encodeURIComponent(v[k] || '').replace(/%3A/g, ':'));
}
// Menu entries for everything the RustDesk app can open for a device.
export const connectMenu = (id, platform) => [
  { label: t('Connect'), icon: 'go', run: () => openInApp(id) },
  webURL(id) && { label: t('Connect in the browser'), icon: 'globe', run: () => window.open(webURL(id), '_blank', 'noopener,noreferrer') },
  { label: t('File transfer'), icon: 'file', run: () => openInApp(id, 'file-transfer') },
  { label: t('More ways to connect'), icon: 'devices', sub: [
    { label: t('View camera'), icon: 'camera', run: () => openInApp(id, 'view-camera') },
    { label: t('Terminal'), icon: 'linux', run: () => openInApp(id, 'terminal') },
    !onPhone && { label: t('TCP tunnel'), icon: 'tunnel', run: () => openInApp(id, 'port-forward') },
    // The app offers RDP only from Windows to Windows.
    /win/i.test(navigator.userAgent) && /win/i.test(platform || '') && { label: 'RDP', icon: 'windows', run: () => openInApp(id, 'rdp') },
    { label: t('Remote desktop through the relay'), icon: 'relay', run: () => openInApp(id, 'connect', true) }] },
];
export const copyMenu = id => [
  { label: t('Copy ID'), icon: 'copy', run: () => copy(id) },
  { label: t('Copy link'), icon: 'link', run: () => copy(connectURL(id)) },
];

// ---------- address books, entries and devices ----------
export const platformOf = os => { const s = (os || '').toLowerCase(); return s.includes('win') ? 'Windows' : s.includes('mac') ? 'Mac OS' : s.includes('android') ? 'Android' : s.includes('linux') || s.includes('ubuntu') || s.includes('debian') ? 'Linux' : ''; };
export const bookName = b => b.personal ? (b.owner_id === state.user.id ? t('My address book') : b.owner) : b.name;
export const allBooks = () => state.user.is_admin && kept('allbooks') === '1';
const bareHost = s => (s || '').toLowerCase().replace(/:\d+$/, '');
// Whether an entry with this server part (none, or this very server) is a device of this server.
export const isHere = server => !server || bareHost(server) === bareHost(state.overview?.client.id_server);
export const entryOf = d => ({ id: d.id, alias: d.hostname, hostname: d.hostname, username: d.username, platform: platformOf(d.os), tags: [] });

// Adds devices to an address book and leaves those it already holds, also under an id that names this server.
export async function addDevices(book, devices, extra = {}) {
  const { peers } = await api('GET', '/address-books/' + book.guid);
  const have = new Set(peers.map(p => splitId(p.id)).filter(s => isHere(s.server)).map(s => s.id));
  const fresh = devices.filter(d => !have.has(d.id));
  const r = fresh.length ? await api('POST', `/address-books/${book.guid}/peers/add`, { peers: fresh.map(d => ({ ...entryOf(d), ...extra })) }) : { skipped: [] };
  const added = fresh.map(d => d.id).filter(id => !r.skipped.includes(id));
  return { added, skipped: devices.length - added.length };
}
// Call it right after entries were put into a book: it returns the undo, which takes them out again
// but leaves those that somebody changed since. before(ids) runs first; the result is how many stay.
export async function takeBack(guid, ids, before) {
  const read = async () => new Map((await api('GET', '/address-books/' + guid)).peers.map(p => [p.id, JSON.stringify(p)]));
  let put;
  try { put = await read(); } catch { return null; }
  return async () => {
    const now = await read(), same = ids.filter(id => now.has(id) && now.get(id) === put.get(id));
    if (same.length) { await before?.(same); await api('POST', `/address-books/${guid}/peers/delete`, { ids: same }); }
    return ids.length - same.length;
  };
}
// Says what happened and offers to take it back.
export function told(message, skipped, undo) {
  const text = [message, skipped > 0 && t('{0} already there', skipped)].filter(Boolean).join(', ');
  toast(text, undo && { action: t('Undo'), run: async () => { const stay = await undo(); toast(stay > 0 ? t('Changed meanwhile and left as they are: {0}', stay) : t('Undone')); refresh(); } });
}
export async function dropDevices(book, devices) {
  const { added, skipped } = await addDevices(book, devices);
  told(added.length ? t('{0} added to {1}', added.length, bookName(book)) : t('Nothing added'), skipped,
    added.length && await takeBack(book.guid, added));
  refresh();
}
export async function newBook() {
  let made = null;
  const owners = state.user.is_admin ? (await api('GET', '/users')).users.filter(u => !u.disabled) : [];
  await dialog(t('New address book'), [field(t('Name'), text('name', '', { required: true, autofocus: true })), field(t('Note'), text('note')),
    owners.length > 1 && field(t('Owner'), h('select', { name: 'owner' }, owners.map(u => h('option', { value: u.id, selected: u.id === state.user.id }, u.username))))],
  async f => { made = { guid: (await api('POST', '/address-books', { name: f.get('name'), note: f.get('note'), owner_id: Number(f.get('owner') || 0) })).guid, name: f.get('name').trim(), rule: 3 }; }, { save: t('Create') });
  return made;
}
// The address books something can be put into, as a submenu.
export const bookMenu = (books, pick) => [
  books.map(b => ({ label: bookName(b) + (b.owner_id !== state.user.id && !b.personal ? ` (${b.owner})` : ''), icon: 'books', run: () => pick(b) })),
  '-', { label: t('New address book') + '\u2026', icon: 'plus', run: async () => { const b = await newBook(); if (b) await pick(b); } }];

// ---------- details ----------
export const art = (id, platform) => h('div', { class: 'peer-art mini', style: 'background:' + peerColor(id, platformOf(platform) || platform) }, platformIcon(platform));
export const dot = (st, name) => h('span', { class: 'dot ' + st, title: name || (st === 'on' ? t('Online') : st === '' ? t('Offline') : t('State unknown')) });
export const stateText = st => st === 'on' ? t('Online') : st === '' ? t('Offline') : t('Unknown');
export const tagChip = tg => h('span', { class: 'chip' }, tagDot(tg), tg.name);
// d = { art, title, sub, chips, buttons, rows: [[label, value, copyable]], extra }
export function detailBody(d) {
  return [h('div', { class: 'det-head' }, d.art, h('div', { class: 'grow' }, h('h2', null, d.title), d.sub && h('div', { class: 'sub muted' }, d.sub))),
    d.chips && h('div', { class: 'chips det-chips' }, d.chips),
    d.buttons && h('div', { class: 'det-buttons' }, d.buttons),
    h('dl', { class: 'det-rows' }, d.rows.filter(r => r && r[1] !== '' && r[1] != null).map(([label, value, raw]) => h('div', null, h('dt', null, label), h('dd', null, value,
      raw && h('button', { class: 'icon-btn', type: 'button', title: t('Copy'), 'aria-label': t('Copy {0}', label), onclick: () => copy(raw === true ? value : raw) }, icon('copy')))))),
    d.extra];
}
// The details at the right of a list. They follow the selection while the pane is open;
// where there is no room for it, the same details open as a dialog.
export function detailPane(hint) {
  const on = kept('detail', innerWidth >= 1500 ? '1' : '0') === '1';
  const el = on && h('aside', { class: 'ab-detail', 'aria-label': t('Details') });
  const label = on ? t('Hide the details') : t('Show the details');
  const button = h('button', { class: 'icon-btn detail-toggle' + (on ? ' on' : ''), type: 'button', title: label, 'aria-label': label, 'aria-pressed': String(on), onclick: () => { keep('detail', on ? '0' : '1'); refresh(); } }, icon('info'));
  const shown = () => !!el?.offsetWidth;
  return { el, button, shown,
    // The menu entry, needed only while the pane is not on screen.
    item: build => !shown() && { label: t('Details'), icon: 'info', run: () => dialog('', [detailBody(build())], async () => {}, { save: t('Close'), cancel: false }) },
    show(rows, build) {
      if (!el) return;
      el.replaceChildren(...[rows.length === 1 ? detailBody(build(rows[0])) : rows.length ? h('p', { class: 'muted' }, t('{0} selected', rows.length)) : [h('p', { class: 'muted' }, t('Select a row to see its details.')), h('ul', { class: 'tips muted' }, hint.map(x => h('li', null, x)))]].flat(Infinity).filter(Boolean));
    }, };
}
export const tips = drag => [t('Double click connects, right click shows every action.'), t('Ctrl or Cmd and Shift select several rows.'), drag];

// ---------- a page with one table ----------
// The button that folds the pane at the left of a page.
export function sideToggle() {
  const narrow = kept('abside') === '1', label = narrow ? t('Show the lists') : t('Hide the lists');
  return { narrow, button: h('button', { class: 'icon-btn wide-only', type: 'button', title: label, 'aria-label': label, 'aria-expanded': String(!narrow), onclick: () => { keep('abside', narrow ? '0' : '1'); refresh(); } }, icon('side')) };
}
export const listState = (key, sort) => ({ q: '', sel: new Set(), at: {}, sort: keptSort(key, sort) });
export const each = async (list, fn) => { for (const x of list) await fn(x); };
// What devices, users, sessions and logs have in common. o = {
//   title, st: listState(), rows, key(r), name(r), cols, values(r) that the search looks at, passes(r),
//   menu(rows), bar(rows), quick(r) a button in the row, open(r), details(r), drag(rows), remove(rows),
//   side, marks, tools, filters, foot, tips, empty: [title, text], counts(rows), search: { label, server } }
// With search.server(q) the rows are searched on the server instead of in the page.
export function listPage(main, o) {
  const { st } = o, results = h('div', { class: 'results' }), count = h('span', { class: 'muted', role: 'status' });
  const bar = actionBar(), pane = detailPane(o.tips), key = r => String(o.key(r));
  let rows = [], timer = 0;
  const chosen = () => rows.filter(r => st.sel.has(key(r)));
  const drawBar = () => {
    const list = chosen();
    bar.show(list.length, list.length && [...o.bar(list), list.length === 1 && pane.item(() => o.details(list[0]))], pick.clear);
    pane.show(list, o.details);
  };
  const rowMenu = list => [list.length > 1 && { head: t('{0} selected', list.length) }, o.menu(list, list.length === 1 && pane.item(() => o.details(list[0])))];
  const grid = table({ label: o.title, cols: o.cols, pick: true, natural: o.natural, sort: st.sort, sorted: () => { st.sort.save(); paint(); }, key, name: o.name, sig: JSON.stringify,
    actions: r => [o.quick?.(r), moreButton(o.name(r), () => rowMenu([r]))] });
  const pick = picker(results, { sel: st.sel, at: st.at, keys: () => rows.map(key), changed: drawBar, menu: () => rowMenu(chosen()), remove: o.remove && (() => o.remove(chosen())), drag: o.drag && (() => o.drag(chosen())),
    open: k => { const r = rows.find(x => key(x) === k); if (o.open) o.open(r); else if (pane.item(() => o.details(r))) pane.item(() => o.details(r)).run(); } });
  function paint() {
    const hit = matcher(o.search.server ? '' : st.q);
    rows = grid.paint(o.rows.filter(r => (!o.passes || o.passes(r)) && hit(o.values(r))));
    count.textContent = o.counts(rows);
    const blank = !rows.length && h('div', { class: 'empty' }, o.rows.length || st.q ? h('b', null, t('Nothing matches the filter')) : [h('b', null, o.empty[0]), o.empty[1] && h('p', null, o.empty[1])]);
    results.replaceChildren(blank || grid.el);
    pick.sync();
    drawBar();
  }
  const fold = sideToggle();
  const search = h('input', { class: 'search', type: 'search', 'data-keep': 'search', placeholder: o.search.label, 'aria-label': o.search.label, value: st.q,
    oninput: e => { st.q = e.target.value; if (!o.search.server) { paint(); return; } clearTimeout(timer); timer = setTimeout(() => o.search.server(), 300); },
    onkeydown: e => { if (e.key === 'ArrowDown') { e.preventDefault(); results.querySelector('[data-key]')?.focus(); } } });
  main.replaceChildren(layout({ side: o.side, narrow: fold.narrow, detail: pane.el, actions: bar.el, body: results, foot: o.foot, bar: [
    h('div', { class: 'toolbar' }, o.side && fold.button, h('h1', { class: 'trunc' }, o.title), o.marks, search, pane.button, o.tools),
    h('div', { class: 'filters' }, count, o.filters)] }));
  paint();
  return { paint, attached: drawBar };
}
// What a new device needs: the whole configuration in one piece, or value by value.
export function clientSetup(k) {
  const line = (label, value) => value && h('div', { class: 'copyline' }, h('span', { class: 'muted' }, label), h('span', { class: 'mono grow wrap' }, value), h('button', { class: 'btn small', type: 'button', onclick: () => copy(value) }, t('Copy')));
  return [
    k.encoded ? h('p', { class: 'muted' }, t('Paste this into RustDesk under Settings, Network, ID/Relay server, Import.')) : h('p', { class: 'muted' }, t('The administrator has not entered the server addresses yet.')),
    k.encoded && h('div', { class: 'copybox' }, h('span', { class: 'mono trunc grow' }, k.encoded), h('button', { class: 'btn small', type: 'button', onclick: () => copy(k.encoded) }, t('Copy'))),
    h('p', { class: 'muted gap' }, t('Or enter the values one by one:')), line(t('ID server'), k.id_server), line(t('Relay server'), k.relay_server), line(t('API server'), k.api_server), line(t('Key'), k.key),
  ];
}
