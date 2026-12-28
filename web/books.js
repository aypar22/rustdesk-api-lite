// Address books: the entries of one book as tiles or a table, and a search through all of them.
import { h, t, icon, platformIcon, peerColor, tagColor, tagDot, PALETTE, hash, toast, copy, ago, splitId, joinId, fmtId, matcher, saveCSV, menu as dropMenu, moreButton, dialog, confirmBox, field, text, seg } from './ui.js';
import { picker, pickBox, table, actionBar, sidePane, layout, sortRows } from './list.js';
import { state, api, route, go, refresh, kept, keep, keptSort, openInApp, connectMenu, copyMenu, bookName, allBooks, isHere, entryOf, addDevices, takeBack, told, newBook, bookMenu, art, dot, stateText, tagChip, detailPane, sideToggle, tips } from './core.js';

const ab = { guid: null, tags: new Set(), q: '', sel: new Set(), at: {}, mode: kept('view', 'tiles'), status: 'all', sort: keptSort('sort', ''), focus: false };
if (ab.sort.by === 'added') ab.sort.by = '';

// Search covers every address book and the devices; "/" or Ctrl/Cmd+K jumps to it from anywhere.
export function focusSearch() {
  const box = document.querySelector('.ab-top .search');
  if (route().view === 'books' && box) { box.focus(); box.select(); return; }
  ab.focus = true;
  go('books');
}

export async function booksView(main) {
  const all = allBooks();
  const [{ address_books: books }, { devices }] = await Promise.all([api('GET', '/address-books' + (all ? '?all=1' : '')), api('GET', '/devices')]);
  const { arg } = route();
  const cur = books.find(b => b.guid === arg) || books.find(b => b.guid === ab.guid) || books[0];
  if (cur.guid !== ab.guid) { ab.guid = cur.guid; ab.tags.clear(); ab.q = ''; ab.sel.clear(); }
  const data = await api('GET', '/address-books/' + cur.guid);
  const book = data.book, canEdit = book.rule >= 2;
  const device = new Map(devices.map(d => [d.id, d]));

  // ---- online state ----
  // What the entry's own ID server says wins; without an answer, a device on this server
  // still has the state it reports here itself, and anything else is unknown.
  const live = new Map(), asked = new Set();
  const stateOf = p => {
    if (live.has(p.id)) return live.get(p.id) ? 'on' : '';
    const s = splitId(p.id), d = isHere(s.server) && device.get(s.id);
    return !d ? 'unknown' : d.online ? 'on' : '';
  };
  const askOnline = peers => {
    const ids = [...new Set(peers.map(p => p.id).filter(id => !asked.has(id)))];
    if (!ids.length) return;
    for (const id of ids) asked.add(id);
    api('POST', '/online', { ids }).then(r => {
      let changed = false;
      for (const [id, on] of Object.entries(r.online || {})) if (live.get(id) !== on) { live.set(id, on); changed = true; }
      if (changed && results.isConnected) paint();
    }).catch(() => {});
  };

  // ---- rows ----
  // Tags used on entries but never given a colour still need to be shown and filterable.
  const withUsedTags = d => {
    const known = new Set(d.tags.map(x => x.name));
    for (const p of d.peers) for (const n of p.tags || []) if (!known.has(n)) { known.add(n); d.tags.push({ name: n, color: 0 }); }
    return d;
  };
  withUsedTags(data);
  // The other books are fetched once, on the first search.
  let index = null, indexing = null;
  const loadIndex = () => indexing ||= api('GET', '/search-index' + (all ? '?all=1' : '')).then(r => { index = r.books.map(withUsedTags); }, ex => { indexing = null; index = []; toast(ex.message); });
  // r is one row: an entry p of the book d, or a device that is in none of the books (d is null).
  const row = (p, d) => { const s = splitId(p.id); return { key: (d ? d.book.guid : 'device') + '/' + p.id, p, d, s, name: p.alias || fmtId(s.id), host: [p.username, p.hostname].filter(Boolean).join('@'), dev: isHere(s.server) ? device.get(s.id) : null }; };
  const editable = r => r.d && r.d.book.rule >= 2;
  const tagsOf = r => r.d ? (r.p.tags || []).map(n => r.d.tags.find(x => x.name === n) || { name: n, color: 0 }) : [];
  const rank = r => ['on', '', 'unknown'].indexOf(stateOf(r.p));
  let rows = [];

  // ---- work on entries ----
  const inBooks = rows => { const m = new Map(); for (const r of rows) if (r.d) m.set(r.d, [...(m.get(r.d) || []), r]); return m; };
  async function sendTo(target, rows, move) {
    let done = 0, skipped = 0;
    const back = [], out = [];
    for (const [d, list] of inBooks(rows)) {
      const r = await api('POST', `/address-books/${d.book.guid}/peers/transfer`, { ids: list.map(x => x.p.id), to: target.guid, move });
      const went = list.filter(x => !r.skipped.includes(x.p.id));
      done += went.length; skipped += r.skipped.length;
      out.push(...went.map(x => x.p.id));
      if (move) back.push([d.book.guid, went.map(x => x.p)]);
    }
    const loose = rows.filter(r => !r.d).map(r => r.dev);
    if (loose.length) { const r = await addDevices(target, loose); done += r.added.length; skipped += r.skipped; out.push(...r.added); }
    ab.sel.clear();
    told(done ? t(move ? '{0} moved to {1}' : '{0} copied to {1}', done, bookName(target)) : t('Nothing added'), skipped, done && await takeBack(target.guid, out, async ids => {
      for (const [guid, peers] of back) await api('POST', `/address-books/${guid}/peers/add`, { peers: peers.filter(p => ids.includes(p.id)) });
    }));
    refresh();
  }
  async function remove(rows) {
    if (!rows.length || !rows.every(editable)) return;
    if (rows.length > 1 && !await confirmBox(t('Remove {0} entries from the address book?', rows.length), t('Remove'))) return;
    const gone = [...inBooks(rows)].map(([d, list]) => [d.book.guid, list.map(r => r.p)]);
    for (const [guid, peers] of gone) await api('POST', `/address-books/${guid}/peers/delete`, { ids: peers.map(p => p.id) });
    ab.sel.clear();
    told(rows.length === 1 ? t('{0} removed', rows[0].name) : t('{0} entries removed', rows.length), 0, async () => { for (const [guid, peers] of gone) await api('POST', `/address-books/${guid}/peers/add`, { peers }); });
    refresh();
  }
  async function setTag(rows, name, on) {
    const list = rows.filter(r => (r.p.tags || []).includes(name) !== on);
    const put = async on => { for (const r of list) { const rest = (r.p.tags || []).filter(x => x !== name); await api('PUT', `/address-books/${r.d.book.guid}/peers`, { id: r.p.id, tags: on ? [...rest, name] : rest }); } };
    await put(on);
    told(list.length ? t(on ? '{0} tagged {1}' : '{1} taken off {0}', list.length, name) : t('Nothing to change'), 0, list.length && (() => put(!on)));
    refresh();
  }
  const oneBook = rows => rows.every(r => r.d && r.d === rows[0].d) && rows[0].d;
  const tagMenu = rows => {
    const d = oneBook(rows), used = tg => rows.filter(r => (r.p.tags || []).includes(tg.name)).length;
    return [d.tags.map(tg => ({ label: tg.name, dot: tagColor(tg), checked: used(tg) === rows.length, run: () => setTag(rows, tg.name, used(tg) !== rows.length) })),
      '-', { label: t('New tag') + '\u2026', icon: 'plus', run: async () => { const name = await editTag(null, d); if (name) await setTag(rows, name, true); } }];
  };
  const targets = rows => { const from = [...inBooks(rows).keys()]; return books.filter(b => b.rule >= 2 && !(from.length === 1 && from[0].book.guid === b.guid)); };
  // The same actions stand in the right-click menu, behind the three dots and in the bar.
  const actions = rows => {
    const one = rows.length === 1 && rows[0], mine = rows.every(editable), d = oneBook(rows);
    return {
      connect: one ? connectMenu(one.p.id, one.p.platform) : [],
      details: one && pane.item(() => details(one)),
      edit: one && mine && { label: t('Edit'), icon: 'edit', run: () => editPeer(one.p, one.d) },
      tags: mine && d && { label: t('Tags'), icon: 'tag', sub: tagMenu(rows) },
      move: mine && { label: t('Move to'), icon: 'move', sub: bookMenu(targets(rows), b => sendTo(b, rows, true)) },
      copy: { label: rows.every(r => r.d) ? t('Copy to') : t('Add to address book'), icon: 'books', sub: bookMenu(targets(rows), b => sendTo(b, rows, false)) },
      copyId: one ? copyMenu(one.p.id) : [{ label: t('Copy IDs'), icon: 'copy', run: () => copy(rows.map(r => r.p.id).join('\n')) }],
      save: { label: t('Export'), icon: 'down', run: () => exportRows(rows) },
      remove: mine && { label: t('Remove'), icon: 'trash', danger: true, run: () => remove(rows) },
    };
  };
  const rowMenu = rows => { const a = actions(rows); return [rows.length > 1 && { head: t('{0} selected', rows.length) }, a.connect, '-', a.details, a.edit, a.tags, '-', a.move, a.copy, '-', a.copyId, rows.length > 1 && a.save, '-', a.remove]; };
  const exportRows = (list, name = bookName(book)) => saveCSV(name, ['id', 'alias', 'username', 'hostname', 'platform', 'tags', 'note'], list.map(({ p }) => [p.id, p.alias, p.username, p.hostname, p.platform, p.tags, p.note]));

  // ---- details ----
  const pane = detailPane(tips(t('Drag rows onto an address book or a tag at the left.')));
  const details = r => ({
    art: art(r.s.id, r.p.platform), title: r.name, sub: [dot(stateOf(r.p)), ' ', stateText(stateOf(r.p))], chips: tagsOf(r).map(tagChip),
    buttons: [h('button', { class: 'btn primary', type: 'button', onclick: () => openInApp(r.p.id) }, t('Connect')), h('button', { class: 'btn', type: 'button', onclick: () => openInApp(r.p.id, 'file-transfer') }, t('File transfer')),
      editable(r) && h('button', { class: 'btn', type: 'button', onclick: e => { e.target.closest('dialog')?.close(); editPeer(r.p, r.d); } }, t('Edit'))],
    rows: [[t('ID'), fmtId(r.s.id), r.s.id], [t('Server'), r.s.server === 'public' ? t('RustDesk public server') : r.s.server, true], [t('User'), r.p.username], [t('Computer name'), r.p.hostname], [t('Platform'), r.p.platform],
      [t('Address book'), r.d && bookName(r.d.book)], [t('Saved password'), r.d && (r.p.hash || r.p.password ? t('Yes') : t('No'))], [t('Note'), r.p.note],
      r.dev && [t('Operating system'), r.dev.os], r.dev && [t('RustDesk version'), r.dev.version], r.dev && [t('Last seen'), r.dev.online ? t('Online') : ago(r.dev.last_seen)], r.dev && [t('Owner'), r.dev.user]],
  });

  // ---- drawing ----
  const results = h('div', { class: 'results' }), count = h('span', { class: 'muted' }), chips = h('span', { class: 'chips' });
  const bar = actionBar();
  const chosen = () => rows.filter(r => ab.sel.has(r.key));
  const drawBar = () => {
    const list = chosen(), a = list.length && actions(list);
    bar.show(list.length, a && [...a.connect.slice(0, 1), a.edit, a.tags, a.move, a.copy, list.length > 1 && a.save, a.remove, a.details], pick.clear);
    pane.show(list, details);
  };
  const pick = picker(results, {
    sel: ab.sel, at: ab.at, keys: () => rows.map(r => r.key), changed: drawBar, open: key => openInApp(rows.find(r => r.key === key).p.id),
    menu: () => rowMenu(chosen()), remove: () => remove(chosen()),
    drag: () => { const list = chosen(); return { rows: list, label: list.length === 1 ? list[0].name : t('{0} entries', list.length) }; },
  });
  const goBtn = r => h('button', { class: 'icon-btn go', type: 'button', title: t('Connect'), 'aria-label': t('Connect to {0}', r.name), onclick: () => openInApp(r.p.id) }, icon('go'));
  const more = r => moreButton(r.name, () => rowMenu([r]));
  const inOther = r => r.d !== data;
  const cols = searching => [
    { id: 'name', label: t('Name'), value: r => r.p.alias || r.s.id, cell: r => h('div', { class: 'nm' }, art(r.s.id, r.p.platform), dot(stateOf(r.p)), h('div', { class: 'grow' }, h('div', { class: 'trunc name' }, r.name), h('div', { class: 'sub trunc narrow-only' }, [fmtId(r.s.id), r.s.server || r.host, searching && (r.d ? bookName(r.d.book) : t('Devices'))].filter(Boolean).join(', ')))) },
    { id: 'status', label: t('State'), width: '104px', prio: 0, value: r => rank(r), cell: r => h('span', { class: 'st' }, dot(stateOf(r.p)), stateText(stateOf(r.p))) },
    { id: 'id', label: t('ID'), width: '170px', prio: 4, value: r => r.s.id, cell: r => [h('div', { class: 'trunc' }, fmtId(r.s.id)), r.s.server && h('div', { class: 'sub trunc', title: r.s.server }, r.s.server)] },
    { id: 'host', label: t('Computer'), width: '170px', prio: searching ? 1 : 2, value: r => r.host, cell: r => h('div', { class: 'trunc', title: r.host }, r.host) },
    searching && { id: 'book', label: t('Address book'), width: '150px', prio: 4, value: r => r.d ? bookName(r.d.book) : '', cell: r => h('span', { class: 'chip' + (inOther(r) ? '' : ' blue') }, r.d ? bookName(r.d.book) : t('Devices')) },
    { id: 'tags', label: t('Tags'), width: '180px', prio: searching ? 2 : 3, value: r => (r.p.tags || []).join(' '), cell: r => { const tg = tagsOf(r); return h('span', { class: 'chips', title: tg.map(x => x.name).join(', ') }, tg.slice(0, 3).map(tagChip), tg.length > 3 && h('span', { class: 'chip' }, '+' + (tg.length - 3))); } },
    { id: 'note', label: t('Note'), width: '170px', prio: searching ? 0 : 1, value: r => r.p.note || '', cell: r => h('div', { class: 'trunc muted', title: r.p.note }, r.p.note || '') },
  ];
  const tile = r => {
    const tags = tagsOf(r), st = stateOf(r.p);
    const top = h('div', { class: 'peer-art', style: 'background:' + peerColor(r.s.id, r.p.platform) }, pickBox(r.name), platformIcon(r.p.platform), h('div', { class: 'host trunc' }, r.host || r.s.server || ''),
      h('div', { class: 'tags' }, tags.slice(0, 6).map(tg => h('i', { title: tg.name, style: 'background:' + tagColor(tg) }))));
    return h('article', { class: 'peer', 'data-key': r.key }, top, h('div', { class: 'peer-foot' }, dot(st),
      h('div', { class: 'grow' }, h('div', { class: 'name trunc' }, r.name), h('div', { class: 'sub trunc' }, r.p.alias ? fmtId(r.s.id) + (r.s.server ? ' @ ' + r.s.server : '') : (r.s.server || r.p.note || ''))), goBtn(r), more(r)));
  };
  let grid = null, gridFor = null;
  const sortSel = h('select', { class: 'sort-sel', 'aria-label': t('Sort'), onchange: e => { ab.sort.by = e.target.value; ab.sort.dir = 1; ab.sort.save(); paint(); } },
    [['', t('As added')], ['name', t('Name')], ['id', t('ID')], ['status', t('Online first')], ['host', t('Computer')], ['tags', t('Tags')], ['platform', t('Platform')]].map(([v, l]) => h('option', { value: v, selected: ab.sort.by === v }, l)));
  const ORDERS = [...cols(false), { id: 'platform', value: r => r.p.platform || '' }]; // what the tiles and the select sort by
  function paint() {
    const q = ab.q.trim(), hit = matcher(q);
    const passes = r => {
      const tags = r.p.tags || [], st = stateOf(r.p);
      return [...ab.tags].every(x => tags.includes(x)) && (ab.status === 'all' || st === (ab.status === 'on' ? 'on' : '')) && hit([r.p.id, r.p.alias, r.p.username, r.p.hostname, r.p.note, ...tags]);
    };
    let list = data.peers.map(p => row(p, data));
    if (q) {
      if (!index) loadIndex().then(() => results.isConnected && paint());
      for (const d of index || []) if (d.book.guid !== book.guid) list.push(...d.peers.map(p => row(p, d)));
    }
    askOnline(list.map(r => r.p));
    list = list.filter(passes);
    if (q && index && !ab.tags.size) {
      // Devices that report to this server but are in none of the books found.
      const listed = new Set(list.map(r => r.s.id));
      list.push(...devices.filter(d => !listed.has(d.id) && (ab.status === 'all' || d.online === (ab.status === 'on')) && hit([d.id, d.hostname, d.username, d.os, d.user, d.group, d.note])).map(d => row({ ...entryOf(d), note: d.note }, null)));
    }
    const up = list.filter(r => stateOf(r.p) === 'on').length;
    count.textContent = (q ? t('{0} found in all address books', list.length) : list.length === 1 ? t('1 entry') : t('{0} entries', list.length)) + (up ? ', ' + t('{0} online', up) : '');
    const waiting = q && !index && h('p', { class: 'muted searching' }, t('Searching the other address books\u2026'));
    if (!list.length) {
      rows = [];
      results.replaceChildren(...[waiting || h('div', { class: 'empty' }, data.peers.length || q ? h('b', null, t('Nothing matches the filter'))
        : [h('b', null, t('No devices here yet')), h('p', null, t('Add one with its RustDesk ID, or add it from the RustDesk app.')), canEdit && h('button', { class: 'btn primary', type: 'button', onclick: () => editPeer() }, t('Add device'))])].filter(Boolean));
      grid = null;
    } else if (ab.mode === 'list') {
      if (!grid || gridFor !== !!q) {
        gridFor = !!q;
        grid = table({ label: bookName(book), cols: cols(!!q), pick: true, natural: true, also: ORDERS, sort: ab.sort, sorted: () => { ab.sort.save(); sortSel.value = ab.sort.by; paint(); },
          key: r => r.key, name: r => r.name, sig: r => stateOf(r.p) + JSON.stringify(r.p), actions: r => [goBtn(r), more(r)] });
        results.replaceChildren(grid.el);
      }
      rows = grid.paint(list);
      results.querySelector('.searching')?.remove();
      if (waiting) results.append(waiting);
    } else {
      const by = ORDERS.find(c => c.id === ab.sort.by)?.value;
      if (by) list = sortRows(sortRows(list, r => r.name), by, ab.sort.dir);
      const groups = [...new Set(list.map(r => r.d))];
      rows = groups.flatMap(d => list.filter(r => r.d === d));
      const focus = results.contains(document.activeElement) && document.activeElement.dataset.key;
      results.replaceChildren(...groups.flatMap(d => { const own = rows.filter(r => r.d === d);
        return [q && h('h2', { class: 'grp' }, h('span', { class: 'trunc' }, d ? bookName(d.book) : t('Devices')), h('small', null, own.length), d && d !== data && h('button', { class: 'btn small', type: 'button', onclick: () => { ab.q = ''; go('books', d.book.guid); } }, t('Open'))),
          h('div', { class: 'tiles' }, own.map(tile))]; }).filter(Boolean), ...(waiting ? [waiting] : []));
      if (focus) results.querySelector(`[data-key="${CSS.escape(focus)}"]`)?.focus({ preventScroll: true });
      grid = null;
    }
    chips.replaceChildren(...[...ab.tags].map(n => h('button', { class: 'chip blue', type: 'button', title: t('Remove the filter'), onclick: () => { ab.tags.delete(n); refresh(); } }, n, ' \u00d7')));
    pick.sync();
    drawBar();
  }

  // ---- dialogs ----
  // The servers entries already name, so that another device there needs no typing.
  async function knownServers() {
    await loadIndex();
    const seen = new Map();
    for (const d of index) for (const p of d.peers) { const s = splitId(p.id); if (s.server && s.server !== 'public' && !isHere(s.server) && (s.key || !seen.has(s.server))) seen.set(s.server, s.key || seen.get(s.server) || ''); }
    return [...seen].map(([server, key]) => ({ server, key })).sort((a, b) => a.server.localeCompare(b.server));
  }
  async function editPeer(p, d = data) {
    const s = splitId(p?.id), known = await knownServers();
    const match = known.findIndex(k => k.server === s.server && k.key === s.key);
    const where = h('select', { name: 'where', onchange: () => show() }, h('option', { value: 'here' }, t('This server')), known.map((k, i) => h('option', { value: i }, k.server)),
      h('option', { value: 'public' }, t('RustDesk public server')), h('option', { value: 'other' }, t('Another server') + '\u2026'));
    where.value = !s.server ? 'here' : s.server === 'public' ? 'public' : match >= 0 ? String(match) : 'other';
    const other = h('div', null, field(t('Server address'), text('server', s.server === 'public' ? '' : s.server, { placeholder: 'rustdesk.example.com' })), field(t('Server key'), text('key', s.key)));
    const open = h('p', { class: 'muted hint-box' }, t('RustDesk\u2019s public servers only accept an app that is signed in to a RustDesk account there. While the app is signed in to this server, the connection is refused.'));
    const show = () => { other.classList.toggle('hide', where.value !== 'other'); open.classList.toggle('hide', where.value !== 'public'); };
    show();
    await dialog(p ? t('Edit') : t('Add device'), [
      field(t('ID'), text('id', p ? s.id : '', { required: true, autofocus: !p, autocapitalize: 'off', spellcheck: 'false' }), !p && t('An ID with its server, such as 123456789@rustdesk.example.com?key=\u2026, can be pasted whole.')),
      field(t('Server'), where), other, open,
      field(t('Alias'), text('alias', p?.alias || '')),
      d.tags.length > 0 && field(t('Tags'), h('div', { class: 'tagpick' }, d.tags.map(tg => h('label', null, h('input', { type: 'checkbox', name: 'tag', value: tg.name, checked: (p?.tags || []).includes(tg.name) }), tagDot(tg), tg.name)))),
      field(t('Platform'), h('select', { name: 'platform' }, [...new Set(['', 'Windows', 'Mac OS', 'Linux', 'Android', p?.platform || ''])].map(v => h('option', { value: v, selected: (p?.platform || '') === v }, v || t('Unknown'))))),
      field(t('Note'), h('textarea', { name: 'note' }, p?.note || '')),
    ], async f => {
      const typed = splitId(f.get('id').replace(/\s+/g, '').replace(/\/r$/, ''));
      const chose = f.get('where'), k = known[chose];
      const server = typed.server ? typed : chose === 'here' ? { server: '', key: '' } : chose === 'public' ? { server: 'public', key: '' } : k || { server: f.get('server').trim(), key: f.get('key').trim() };
      if (chose === 'other' && !server.server) throw new Error(t('Enter the address of the server.'));
      const id = joinId({ id: typed.id, server: server.server, key: server.key });
      const next = { alias: f.get('alias').trim(), platform: f.get('platform'), note: f.get('note').trim(), ...(d.tags.length ? { tags: f.getAll('tag') } : p ? {} : { tags: [] }) };
      // Only what was changed here is sent, so that what others and the apps saved meanwhile stays.
      const same = (a, b) => Array.isArray(a) ? a.length === (b || []).length && a.every(x => b.includes(x)) : a === (b || '').trim();
      if (p) for (const k of Object.keys(next)) if (same(next[k], p[k])) delete next[k];
      if (p && p.id === id) { if (Object.keys(next).length) await api('PUT', `/address-books/${d.book.guid}/peers`, { id, ...next }); return; }
      const cur = p && (await api('GET', '/address-books/' + d.book.guid)).peers.find(x => x.id === p.id);
      const whole = { ...(cur || p || {}), ...next, id };
      // The saved password belongs to the old device; the same number on another server is another device.
      const at = x => isHere(x) ? '' : x.toLowerCase();
      if (p && (s.id !== typed.id || at(s.server) !== at(server.server))) delete whole.hash;
      const r = await api('POST', `/address-books/${d.book.guid}/peers/add`, { peers: [whole] });
      if (r.skipped.length) throw new Error(t('This ID is already in this address book.'));
      if (p) await api('POST', `/address-books/${d.book.guid}/peers/delete`, { ids: [p.id] });
    }) && refresh();
  }
  // Resolves to the tag's name once it is saved.
  async function editTag(tg, d = data) {
    let name = '';
    const cur = tg ? (tg.color || PALETTE[hash(tg.name) % PALETTE.length]) : PALETTE[d.tags.length % PALETTE.length];
    const saved = await dialog(tg ? t('Edit tag') : t('New tag'), [field(t('Name'), text('name', tg?.name || '', { required: true, autofocus: true })),
      field(t('Color'), h('div', { class: 'swatches' }, PALETTE.map((c, i) => h('label', null, h('input', { type: 'radio', name: 'color', value: c, 'aria-label': t('Color {0}', i + 1), checked: (c >>> 0) === (cur >>> 0) }), h('i', { style: 'background:' + tagColor({ color: c }) })))))],
    async f => {
      name = f.get('name').trim();
      if (name !== tg?.name && d.tags.some(x => x.name === name)) throw new Error(t('There already is a tag with this name.'));
      await api('PUT', `/address-books/${d.book.guid}/tags`, { name: tg ? tg.name : name, rename: tg ? name : '', color: Number(f.get('color') || cur) });
      if (tg && ab.tags.delete(tg.name)) ab.tags.add(name);
    });
    return saved ? name : '';
  }
  const deleteTag = async tg => {
    const n = data.peers.filter(p => (p.tags || []).includes(tg.name)).length;
    if (!await confirmBox(n ? t('Delete the tag {0}? It is taken off {1} entries.', tg.name, n) : t('Delete the tag {0}?', tg.name), t('Delete'))) return;
    await api('POST', `/address-books/${book.guid}/tags/delete`, { names: [tg.name] });
    ab.tags.delete(tg.name); refresh();
  };
  const whole = async b => b.guid === book.guid ? data : withUsedTags(await api('GET', '/address-books/' + b.guid));
  async function shareBook(b) {
    const [d, { users }, { groups }] = await Promise.all([whole(b), api('GET', '/users'), api('GET', '/groups')]);
    const others = users.filter(u => u.id !== b.owner_id && !u.disabled);
    const rules = [[0, 'No access'], [1, 'Can view'], [2, 'Can edit'], [3, 'Full control']];
    const choose = (name, cur) => h('select', { name }, rules.map(([v, l]) => h('option', { value: v, selected: (cur || 0) === v }, t(l))));
    // Shares of accounts that are not offered here, such as disabled ones, stay as they are.
    const hidden = d.shares.filter(x => x.user_id && !others.some(u => u.id === x.user_id)).map(x => ({ user_id: x.user_id, rule: x.rule }));
    await dialog(t('Share {0}', bookName(b)), others.length || groups.length ? [
      groups.map(g => field(t('Everyone in {0}', g.name), choose('g' + g.id, d.shares.find(x => x.group_id === g.id)?.rule))),
      others.map(u => field(u.username, choose('u' + u.id, d.shares.find(x => x.user_id === u.id)?.rule)))]
      : h('p', { class: 'muted' }, t('There is nobody else to share with yet.')),
    async f => api('PUT', `/address-books/${b.guid}/shares`, { shares: [...hidden,
      ...groups.map(g => ({ group_id: g.id, rule: Number(f.get('g' + g.id)) })), ...others.map(u => ({ user_id: u.id, rule: Number(f.get('u' + u.id)) }))].filter(x => x.rule) })) && refresh();
  }
  async function pinServer(b) {
    const d = await whole(b), bare = d.peers.filter(p => !splitId(p.id).server), c = state.overview?.client || {};
    await dialog(t('Pin a server on the entries'), [
      h('p', { class: 'muted' }, t('Entries that are a bare ID get the server address and key added, so the RustDesk app connects through that server even while you are signed in.')), h('br'),
      field(t('Server address'), text('server', (c.id_server || '').replace(/:21116$/, ''), { required: true })),
      field(t('Server key'), text('key', c.key || '')),
      !bare.length && h('p', { class: 'muted' }, t('All entries already carry a server.')),
    ], async f => {
      const server = f.get('server').trim(), key = f.get('key').trim();
      if (!bare.length) return;
      const r = await api('POST', `/address-books/${b.guid}/peers/add`, { peers: bare.map(p => ({ ...p, id: joinId({ id: p.id, server, key }) })) });
      await api('POST', `/address-books/${b.guid}/peers/delete`, { ids: bare.filter(p => !r.skipped.includes(joinId({ id: p.id, server, key }))).map(p => p.id) });
    }, { save: t('Pin on {0} entries', bare.length) }) && refresh();
  }
  const rename = async b => await dialog(t('Rename'), [field(t('Name'), text('name', b.name, { required: true })), field(t('Note'), text('note', b.note)),
    field(t('Default password'), text('default_password', b.default_password), t('Offered by the app for entries of this book that have no password of their own. Stored as plain text.'))],
  f => api('PATCH', '/address-books/' + b.guid, { name: f.get('name'), note: f.get('note'), default_password: f.get('default_password') })) && refresh();
  const deleteBook = async b => {
    if (!await confirmBox(t('Delete the address book {0} and its {1} entries?', b.name, b.peer_count), t('Delete'))) return;
    await api('DELETE', '/address-books/' + b.guid);
    if (ab.guid === b.guid) { ab.guid = null; go('books'); } else refresh();
  };
  const addBook = async () => { const b = await newBook(); if (b) go('books', b.guid); };
  const bookActions = b => { const full = b.rule === 3 && !b.personal; return [
    b.guid !== book.guid && { label: t('Open'), icon: 'go', run: () => go('books', b.guid) }, '-',
    full && { label: t('Rename'), icon: 'edit', run: () => rename(b) },
    full && { label: t('Share'), icon: 'share', run: () => shareBook(b) },
    b.guid === book.guid && canEdit && { label: t('New tag'), icon: 'tag', run: async () => { if (await editTag()) refresh(); } },
    b.rule >= 2 && { label: t('Pin a server on the entries'), icon: 'server', run: () => pinServer(b) },
    { label: t('Export'), icon: 'down', run: async () => { const d = await whole(b); exportRows(d.peers.map(p => row(p, d)), bookName(b)); } },
    '-', full && { label: t('Delete'), icon: 'trash', danger: true, run: () => deleteBook(b) }]; };

  // ---- page ----
  const canTake = b => load => b.rule >= 2 && load.rows.some(r => !r.d || r.d.book.guid !== b.guid);
  const dropOn = b => (load, at) => {
    const list = load.rows.filter(r => !r.d || r.d.book.guid !== b.guid);
    if (at.copy || !list.every(editable)) return sendTo(b, list, false);
    if (at.move) return sendTo(b, list, true);
    const lost = list.filter(r => (r.p.hash || r.p.password) && !(r.d.book.owner_id === b.owner_id && r.d.book.personal === b.personal)).length;
    dropMenu(at, [{ head: t('{0} to {1}', load.label, bookName(b)) }, { label: t('Move here'), icon: 'move', run: () => sendTo(b, list, true) }, { label: t('Copy here'), icon: 'copy', run: () => sendTo(b, list, false) },
      lost > 0 && { note: t('Saved passwords do not go along.') }]);
  };
  const fold = sideToggle();
  const side = sidePane([
    { title: t('Address books'), add: { label: t('New address book'), run: addBook }, items: books.map(b => ({ label: bookName(b), count: b.peer_count, icon: b.owner_id !== state.user.id ? 'users' : 'books', on: b.guid === book.guid, run: () => go('books', b.guid), menu: () => bookActions(b), drop: { can: canTake(b), drop: dropOn(b) } })),
      foot: state.user.is_admin && h('label', { class: 'check muted side-check' }, h('input', { type: 'checkbox', checked: all, onchange: e => { keep('allbooks', e.target.checked ? '1' : '0'); refresh(); } }), t('All address books')) },
    (data.tags.length > 0 || canEdit) && { title: t('Tags'), add: canEdit && { label: t('New tag'), run: async () => { if (await editTag()) refresh(); } }, items: data.tags.map(tg => ({ label: tg.name, dot: tagColor(tg), toggle: true, on: ab.tags.has(tg.name), count: data.peers.filter(p => (p.tags || []).includes(tg.name)).length,
      run: () => { if (!ab.tags.delete(tg.name)) ab.tags.add(tg.name); paint(); },
      menu: () => [{ label: t('Select the entries'), icon: 'check', run: () => { ab.tags.clear(); ab.q = ''; ab.sel.clear(); for (const p of data.peers) if ((p.tags || []).includes(tg.name)) ab.sel.add(book.guid + '/' + p.id); refresh(); } },
        canEdit && { label: t('Edit'), icon: 'edit', run: async () => { if (await editTag(tg)) refresh(); } }, '-', canEdit && { label: t('Delete'), icon: 'trash', danger: true, run: () => deleteTag(tg) }],
      drop: { can: load => canEdit && load.rows.every(r => r.d === data), drop: load => setTag(load.rows, tg.name, true) } })) },
  ]);
  const modeLabel = ab.mode === 'list' ? t('Tiles') : t('List');
  const search = h('input', { class: 'search', type: 'search', 'data-keep': 'search', placeholder: t('Search all address books'), 'aria-label': t('Search all address books'), value: ab.q, oninput: e => { ab.q = e.target.value; paint(); },
    onkeydown: e => { if (e.key === 'ArrowDown') { e.preventDefault(); results.querySelector('[data-key]')?.focus(); } } });
  main.replaceChildren(layout({ side, narrow: fold.narrow, detail: pane.el, actions: bar.el, body: results, bar: [
    h('div', { class: 'toolbar' },
      fold.button, h('h1', { class: 'trunc' }, bookName(book)), book.owner_id !== state.user.id && h('span', { class: 'chip blue' }, t('Shared by {0}', book.owner)), !canEdit && h('span', { class: 'chip' }, t('Read only')),
      search, h('button', { class: 'icon-btn', type: 'button', title: modeLabel, 'aria-label': modeLabel, onclick: () => { ab.mode = ab.mode === 'list' ? 'tiles' : 'list'; keep('view', ab.mode); refresh(); } }, icon(ab.mode === 'list' ? 'tiles' : 'list')),
      pane.button, moreButton(bookName(book), () => bookActions(book)), canEdit && h('button', { class: 'btn primary', type: 'button', onclick: () => editPeer() }, t('Add device'))),
    h('div', { class: 'filters' }, count, chips, seg(ab.status, [['all', t('All')], ['on', t('Online')], ['off', t('Offline')]], v => { ab.status = v; paint(); }), sortSel)] }));
  paint();
  return () => {
    drawBar();
    if (ab.focus) { ab.focus = false; search.focus(); }
    // Ask the ID servers again every half minute while this view is on screen.
    const again = () => { if (!results.isConnected) return; if (!document.hidden) { asked.clear(); paint(); } setTimeout(again, 30000); };
    setTimeout(again, 30000);
  };
}
