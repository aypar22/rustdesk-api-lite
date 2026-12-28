// Devices that report to this server.
import { h, t, icon, copy, toast, ago, when, fmtId, saveCSV, dialog, confirmBox, field, text, seg, splitId } from './ui.js';
import { sidePane } from './list.js';
import { state, api, go, refresh, openInApp, connectMenu, copyMenu, bookName, allBooks, isHere, dropDevices, told, newBook, bookMenu, art, dot, tips, listState, listPage, each } from './core.js';
import { showLogs } from './logs.js';

const dev = { ...listState('dev-sort', 'state'), status: 'all', in: 'all' };
if (dev.sort.by === 'status') dev.sort.by = 'state'; // the name an older version saved
export const showDevices = q => { dev.q = q; dev.in = 'all'; dev.status = 'all'; dev.sel.clear(); go('devices'); };

export async function devicesView(main) {
  const admin = state.user.is_admin, all = allBooks() ? '?all=1' : '';
  const [{ devices }, { books: index }, { address_books: books }] = await Promise.all([api('GET', '/devices'), api('GET', '/search-index' + all), api('GET', '/address-books' + all)]);
  const holds = new Map(); // device id -> the address books it is in
  for (const { book, peers } of index) for (const p of peers) { const s = splitId(p.id); if (isHere(s.server)) holds.set(s.id, [...(holds.get(s.id) || []), book.guid]); }
  const inBooks = d => books.filter(b => holds.get(d.id)?.includes(b.guid));
  const groups = [...new Set(devices.map(d => d.group).filter(Boolean))].sort((a, b) => a.localeCompare(b));
  const name = d => d.hostname || fmtId(d.id);
  const url = d => '/devices/' + encodeURIComponent(d.id);

  // ---- work on devices ----
  const setGroup = async (list, group) => {
    const before = list.filter(d => d.group !== group).map(d => [d, d.group]);
    await each(before, ([d]) => api('PATCH', url(d), { group }));
    told(before.length ? (group ? t('{0} moved to the group {1}', before.length, group) : t('{0} taken out of their group', before.length)) : t('Nothing to change'), 0, before.length && (() => each(before, ([d, g]) => api('PATCH', url(d), { group: g }))));
    refresh();
  };
  const askGroup = async list => { let group = ''; if (await dialog(t('New group'), [field(t('Group'), text('group', '', { required: true, autofocus: true }), t('Devices with the same group name are listed together in the RustDesk app.'))], async f => { group = f.get('group').trim(); }, { save: t('Set') })) await setGroup(list, group); };
  const setOwner = async list => {
    const { users } = await api('GET', '/users'), same = list.every(d => d.user_id === list[0].user_id) ? list[0].user_id : 0;
    await dialog(t('Set owner'), [field(t('Owner'), h('select', { name: 'owner' }, h('option', { value: 0 }, t('Nobody')), users.map(u => h('option', { value: u.id, selected: u.id === same }, u.username))))],
      f => each(list, d => api('PATCH', url(d), { owner_id: Number(f.get('owner')) }))) && refresh();
  };
  const setNote = async d => await dialog(t('Note'), [field(t('Note'), h('textarea', { name: 'note' }, d.note))], f => api('PATCH', url(d), { note: f.get('note') })) && refresh();
  const forget = async list => {
    if (!admin || !list.length) return;
    if (!await confirmBox(list.length === 1 ? t('Forget {0}? It comes back when it reports again.', name(list[0])) : t('Forget {0} devices? They come back when they report again.', list.length), t('Forget'))) return;
    await each(list, d => api('DELETE', url(d)));
    dev.sel.clear(); refresh();
  };
  const save = list => saveCSV(t('Devices'), ['id', 'hostname', 'username', 'owner', 'group', 'os', 'version', 'address_books', 'ip', 'last_seen', 'note'],
    list.map(d => [d.id, d.hostname, d.username, d.user, d.group, d.os, d.version, inBooks(d).map(bookName).join('; '), d.last_ip, d.last_seen ? new Date(d.last_seen * 1000).toISOString() : '', d.note]));
  const actions = {
    add: list => ({ label: t('Add to address book'), icon: 'books', sub: bookMenu(books.filter(b => b.rule >= 2), b => dropDevices(b, list)) }),
    owner: list => admin && { label: t('Set owner'), icon: 'user', run: () => setOwner(list) },
    group: list => admin && { label: t('Set group'), icon: 'users', sub: [groups.map(g => ({ label: g, checked: list.every(d => d.group === g), run: () => setGroup(list, g) })), { label: t('No group'), checked: list.every(d => !d.group), run: () => setGroup(list, '') }, '-', { label: t('New group') + '\u2026', icon: 'plus', run: () => askGroup(list) }] },
    save: list => ({ label: t('Export'), icon: 'down', run: () => save(list) }),
    forget: list => admin && { label: t('Forget'), icon: 'trash', danger: true, run: () => forget(list) },
  };
  const menuOf = (list, details) => {
    const one = list.length === 1 && list[0];
    return [one && connectMenu(one.id, one.os), '-', details, actions.add(list), actions.group(list), actions.owner(list), one && admin && { label: t('Note'), icon: 'edit', run: () => setNote(one) },
      one && admin && { label: t('Show in the logs'), icon: 'logs', run: () => showLogs('connections', one.id) }, '-',
      one ? copyMenu(one.id) : { label: t('Copy IDs'), icon: 'copy', run: () => copy(list.map(d => d.id).join('\n')) }, !one && actions.save(list), '-',
      one && admin && one.conns.map(cid => ({ label: t('End session {0}', cid), icon: 'stop', danger: true, run: async () => { await api('POST', url(one) + '/disconnect', { conn_id: cid }); toast(t('The device closes the session within a few seconds.')); } })),
      actions.forget(list)];
  };

  // ---- the lists at the left ----
  const show = where => () => { dev.in = where; refresh(); };
  const passes = where => d => where === 'all' || (where === 'none' ? !inBooks(d).length : where === 'nogroup' ? !d.group : where.startsWith('book:') ? !!holds.get(d.id)?.includes(where.slice(5)) : d.group === where.slice(6));
  if (dev.in !== 'all' && !devices.some(passes(dev.in)) && !(dev.in === 'none') && !books.some(b => 'book:' + b.guid === dev.in)) dev.in = 'all';
  const n = where => devices.filter(passes(where)).length;
  const item = (where, label, ico, more) => ({ label, icon: ico, on: dev.in === where, count: n(where), run: show(where), ...more });
  const toGroup = g => ({ can: () => admin, drop: load => setGroup(load.devices, g) });
  const side = sidePane([
    { title: t('Show'), items: [item('all', t('All devices'), 'devices'), item('none', t('In no address book'), 'stop')] },
    { title: t('Address books'), add: { label: t('New address book'), run: async () => { if (await newBook()) refresh(); } }, items: books.map(b => item('book:' + b.guid, bookName(b), b.owner_id !== state.user.id ? 'users' : 'books', {
      menu: () => [{ label: t('Open the address book'), icon: 'go', run: () => go('books', b.guid) }], drop: { can: () => b.rule >= 2, drop: load => dropDevices(b, load.devices) } })) },
    (groups.length > 0 || admin) && { title: t('Groups'), items: [groups.map(g => item('group:' + g, g, 'users', { drop: toGroup(g) })), groups.length > 0 && item('nogroup', t('No group'), 'stop', { drop: toGroup('') })].flat() },
  ]);

  const cols = [
    { id: 'name', label: t('Name'), value: d => d.hostname || d.id, cell: d => h('div', { class: 'nm' }, art(d.id, d.os), dot(d.online ? 'on' : ''), h('div', { class: 'grow' }, h('div', { class: 'row' }, h('span', { class: 'trunc name' }, name(d)), d.conns.length > 0 && h('span', { class: 'chip blue' }, t('{0} active', d.conns.length))),
      h('div', { class: 'sub trunc narrow-only' }, [fmtId(d.id), d.user, d.group].filter(Boolean).join(', ')), d.note && h('div', { class: 'sub trunc', title: d.note }, d.note))) },
    { id: 'id', label: t('ID'), width: '118px', prio: 4, value: d => d.id, cell: d => fmtId(d.id) },
    { id: 'user', label: t('Owner'), width: '110px', prio: 2, value: d => d.user, cell: d => h('div', { class: 'trunc' }, d.user) },
    { id: 'group', label: t('Group'), width: '120px', prio: 3, value: d => d.group, cell: d => h('div', { class: 'trunc', title: d.group }, d.group) },
    { id: 'os', label: t('Operating system'), width: '180px', prio: 0, value: d => d.os, cell: d => h('div', { class: 'trunc', title: d.os }, d.os) },
    { id: 'version', label: t('Version'), width: '84px', prio: 1, value: d => d.version, cell: d => d.version },
    { id: 'books', label: t('Address books'), width: '170px', prio: 1, value: d => inBooks(d).map(bookName).join(' '), cell: d => { const names = inBooks(d).map(bookName).join(', '); return h('div', { class: 'trunc', title: names }, names); } },
    { id: 'state', label: t('Last seen'), width: '124px', prio: 4, value: d => d.online ? -1 : Date.now() / 1000 - d.last_seen, cell: d => h('span', { title: d.last_seen ? when(d.last_seen) : '' }, d.online ? t('Online') : ago(d.last_seen)) },
  ];
  const page = listPage(main, {
    title: t('Devices'), st: dev, rows: devices, key: d => d.id, name, cols, side, tips: tips(t('Drag rows onto an address book or a group at the left.')),
    values: d => [d.id, d.hostname, d.username, d.os, d.user, d.group, d.note, d.last_ip, d.version], passes: d => passes(dev.in)(d) && (dev.status === 'all' || d.online === (dev.status === 'on')),
    counts: list => { const on = list.filter(d => d.online).length; return (list.length === 1 ? t('1 device') : t('{0} devices', list.length)) + (on ? ', ' + t('{0} online', on) : ''); },
    empty: [t('No device has reported to this server yet'), t('Devices appear here once RustDesk on them uses this server as API server.')], search: { label: t('Search devices') },
    menu: menuOf, bar: list => [list.length === 1 && connectMenu(list[0].id, list[0].os)[0], actions.add(list), actions.group(list), actions.owner(list), list.length > 1 && actions.save(list), actions.forget(list)],
    quick: d => h('button', { class: 'icon-btn go', type: 'button', title: t('Connect'), 'aria-label': t('Connect to {0}', name(d)), onclick: () => openInApp(d.id) }, icon('go')), open: d => openInApp(d.id), remove: admin && forget,
    drag: list => ({ devices: list, label: list.length === 1 ? name(list[0]) : t('{0} devices', list.length) }),
    details: d => ({ art: art(d.id, d.os), title: name(d), sub: [dot(d.online ? 'on' : ''), ' ', d.online ? t('Online') : t('Last seen {0}', ago(d.last_seen))], chips: inBooks(d).map(b => h('button', { class: 'chip blue', type: 'button', onclick: e => { e.target.closest('dialog')?.close(); go('books', b.guid); } }, bookName(b))),
      buttons: [h('button', { class: 'btn primary', type: 'button', onclick: () => openInApp(d.id) }, t('Connect')), h('button', { class: 'btn', type: 'button', onclick: () => openInApp(d.id, 'file-transfer') }, t('File transfer'))],
      rows: [[t('ID'), fmtId(d.id), d.id], [t('Owner'), d.user], [t('Group'), d.group], [t('User'), d.username], [t('Operating system'), d.os], [t('RustDesk version'), d.version], [t('Processor'), d.cpu], [t('Memory'), d.memory], [t('IP address'), d.last_ip, true], [t('First seen'), d.first_seen && when(d.first_seen)], [t('Last seen'), d.last_seen && when(d.last_seen)], [t('Note'), d.note]] }),
    tools: h('button', { class: 'btn', type: 'button', onclick: () => save(devices.filter(passes(dev.in))) }, t('Export')),
    filters: seg(dev.status, [['all', t('All')], ['on', t('Online')], ['off', t('Offline')]], v => { dev.status = v; page.paint(); }),
  });
  return page.attached;
}
