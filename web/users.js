// Accounts and their groups.
import { h, t, lang, when, copy, toast, saveCSV, dialog, confirmBox, field, text } from './ui.js';
import { sidePane } from './list.js';
import { state, api, refresh, told, listState, listPage, each, tips } from './core.js';
import { showLogs } from './logs.js';
import { showDevices } from './devices.js';
import { providerLabel, providerLogo } from './providers.js';

const st = { ...listState('user-sort', 'name'), group: 'all' };
const pad = n => String(n).padStart(2, '0');
const dayOf = ts => { if (!ts) return ''; const d = new Date(ts * 1000); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const endOf = day => day ? Math.floor(new Date(day + 'T23:59:59').getTime() / 1000) : 0;
const avatar = u => h('div', { class: 'avatar' }, u.username[0].toUpperCase());

export async function usersView(main) {
  const [{ users, mail }, { groups }, { address_books: allBooks }] = await Promise.all([api('GET', '/users'), api('GET', '/groups'), api('GET', '/address-books?all=1')]);
  const books = allBooks.filter(b => !b.personal), me = state.user.id;
  const groupName = u => groups.find(g => g.id === u.group_id)?.name || '';
  const stateOf = u => u.disabled ? t('Disabled') : u.expired ? t('Ended') : u.invite_expires_at > 0 ? t('Invited') : t('Active');
  const validity = (adminAccount, none) => h('select', { name: 'invite_hours' }, [[24, '1 day'], [72, '3 days'], [168, '7 days']].map(([v, l]) => h('option', { value: v, selected: v === (adminAccount ? 24 : 72) }, t(l))), none && h('option', { value: 0 }, t('No link')));

  // ---- links and passwords ----
  // showLink shows a fresh link once; it cannot be looked up again later.
  const showLink = (u, res) => dialog(t('Link for {0}', u.username), [
    h('div', { class: 'copybox' }, h('span', { class: 'mono grow wrap' }, res.url), h('button', { class: 'btn small', type: 'button', onclick: () => copy(res.url) }, t('Copy'))), h('br'),
    h('p', { class: 'muted' }, t('Works once, until {0}. Pass it on over a channel you trust: whoever opens it first gets the account.', when(res.expires_at))),
    res.emailed && h('p', null, t('Sent to {0}.', u.email)),
    res.email_error && h('p', { class: 'err' }, t('Could not send the e-mail: {0}', res.email_error))], async () => {}, { save: t('Done'), cancel: false });
  const invite = async u => {
    let res;
    const ok = await dialog(t('Invite or reset link'), [
      h('p', { class: 'muted' }, t('With this link the person chooses their own password, or links their sign-in provider. It works once.')), h('br'),
      field(t('Valid for'), validity(u.is_admin), u.is_admin && t('For an administrator the link is valid for one day at most.')),
      mail && u.email && h('label', { class: 'check' }, h('input', { type: 'checkbox', name: 'email' }), t('Send the link by e-mail'))],
    async f => { res = await api('POST', `/users/${u.id}/invite`, { hours: Number(f.get('invite_hours')), email: f.has('email'), lang }); }, { save: t('Make the link') });
    if (ok) { await showLink(u, res); refresh(); }
  };
  const setPw = async u => await dialog(t('Set password'), [field(t('New password'), h('input', { type: 'password', name: 'password', autocomplete: 'new-password', minlength: 8, required: true }), t('At least 8 characters.'))],
    f => api('POST', `/users/${u.id}/password`, { password: f.get('password') })) && toast(t('Password changed'));

  // ---- accounts ----
  const edit = async u => {
    let made;
    const saved = await dialog(u ? t('Edit {0}', u.username) : t('New user'), [
      !u && field(t('Username'), text('username', '', { required: true, autofocus: true })),
      field(t('E-mail'), h('input', { type: 'email', name: 'email', value: u?.email || '' })),
      field(t('Display name'), text('display_name', u?.display_name || '')),
      !u && field(t('Password'), h('input', { type: 'password', name: 'password', autocomplete: 'new-password', minlength: 8 }), t('Leave empty and let the person choose it through the invite link.')),
      !u && field(t('Invite link'), validity(false, true)),
      !u && mail && h('label', { class: 'check' }, h('input', { type: 'checkbox', name: 'invite_email' }), t('Send the link by e-mail')),
      groups.length > 0 && field(t('Group'), h('select', { name: 'group_id' }, h('option', { value: 0 }, t('No group')), groups.map(g => h('option', { value: g.id, selected: g.id === (u ? u.group_id : Number(st.group)) }, g.name)))),
      !u && books.length > 0 && field(t('Address books'), h('div', null, books.map(b => h('div', { class: 'row', style: 'margin-bottom:6px' }, h('span', { class: 'grow trunc' }, b.name),
        h('select', { name: 'share:' + b.guid, style: 'width:auto' }, h('option', { value: 0 }, t('No access')), h('option', { value: 1 }, t('View')), h('option', { value: 2 }, t('Edit'))))))),
      field(t('Account ends on'), h('input', { type: 'date', name: 'expires', value: dayOf(u?.expires_at) }), t('Empty for an account without an end. From that day on the account cannot sign in. Not for administrators.')),
      h('label', { class: 'check' }, h('input', { type: 'checkbox', name: 'is_admin', checked: u?.is_admin }), t('Administrator')),
      u && h('label', { class: 'check' }, h('input', { type: 'checkbox', name: 'disabled', checked: u.disabled }), t('Disabled')),
      u?.has_totp && h('label', { class: 'check' }, h('input', { type: 'checkbox', name: 'reset_totp' }), t('Reset two-step sign-in')),
    ], async f => {
      const body = { email: f.get('email'), display_name: f.get('display_name'), is_admin: f.has('is_admin'), expires_at: endOf(f.get('expires')), ...(f.has('group_id') ? { group_id: Number(f.get('group_id')) } : {}) };
      if (u) return api('PATCH', '/users/' + u.id, { ...body, disabled: f.has('disabled'), reset_totp: f.has('reset_totp') });
      const shares = books.map(b => ({ guid: b.guid, rule: Number(f.get('share:' + b.guid)) })).filter(x => x.rule > 0);
      const hours = Number(f.get('invite_hours'));
      made = await api('POST', '/users', { ...body, username: f.get('username'), password: f.get('password'), shares, invite: hours > 0, invite_hours: hours, invite_email: f.has('invite_email'), lang });
    });
    if (saved && made?.invite) await showLink(made.user, made.invite);
    if (saved) refresh();
  };
  const setGroup = async (list, id) => {
    const before = list.filter(u => u.group_id !== id).map(u => [u.id, u.group_id]);
    await each(before, ([uid]) => api('PATCH', '/users/' + uid, { group_id: id }));
    const g = groups.find(x => x.id === id);
    told(before.length ? (g ? t('{0} moved to the group {1}', before.length, g.name) : t('{0} taken out of their group', before.length)) : t('Nothing to change'), 0, before.length && (() => each(before, ([uid, old]) => api('PATCH', '/users/' + uid, { group_id: old }))));
    refresh();
  };
  const setDisabled = async (list, disabled) => {
    const those = list.filter(u => u.id !== me && u.disabled !== disabled);
    if (disabled && those.length && !await confirmBox(t('Disable {0}? They are signed out everywhere and cannot sign in until the account is enabled again.', those.map(u => u.username).join(', ')), t('Disable'))) return;
    await each(those, u => api('PATCH', '/users/' + u.id, { disabled }));
    refresh();
  };
  const remove = async list => {
    const those = list.filter(u => u.id !== me);
    if (!those.length) { toast(t('You cannot delete your own account here.')); return; }
    if (!await confirmBox(those.length === 1 ? t('Delete the user {0}? Their address books are deleted too.', those[0].username) : t('Delete the users {0}? Their address books are deleted too.', those.map(u => u.username).join(', ')), t('Delete'))) return;
    try { await each(those, u => api('DELETE', '/users/' + u.id)); } finally { st.sel.clear(); refresh(); }
  };
  const save = list => saveCSV(t('Users'), ['username', 'display_name', 'email', 'group', 'administrator', 'state', 'ends_on'], list.map(u => [u.username, u.display_name, u.email, groupName(u), u.is_admin ? 'yes' : 'no', stateOf(u), dayOf(u.expires_at)]));

  // ---- groups ----
  const editGroup = async g => await dialog(g ? t('Edit group') : t('New group'), [field(t('Name'), text('name', g?.name || '', { required: true, autofocus: !g })),
    h('label', { class: 'check' }, h('input', { type: 'checkbox', name: 'shared', checked: g?.shared }), t('Members see each other\'s devices in the RustDesk app')),
    h('p', { class: 'muted hint' }, t('In a regular group everybody sees only their own devices.'))],
  f => api('PUT', '/groups/' + (g ? g.id : 'new'), { name: f.get('name'), shared: f.has('shared') })) && refresh();
  const deleteGroup = async g => { if (await confirmBox(t('Delete the group {0}? Its members stay, without a group.', g.name), t('Delete'))) { await api('DELETE', '/groups/' + g.id); refresh(); } };
  if (st.group !== 'all' && st.group !== 0 && !groups.some(g => g.id === st.group)) st.group = 'all';
  const pickGroup = v => () => { st.group = v; refresh(); };
  const drop = id => ({ can: load => !!load.users, drop: load => setGroup(load.users, id) });
  const side = sidePane([
    { title: t('Show'), items: [{ label: t('All users'), icon: 'users', count: users.length, on: st.group === 'all', run: pickGroup('all') }] },
    { title: t('Groups'), add: { label: t('New group'), run: () => editGroup() }, items: [
      ...groups.map(g => ({ label: g.name, icon: g.shared ? 'share' : 'users', count: g.members, on: st.group === g.id, run: pickGroup(g.id), drop: drop(g.id),
        menu: () => [g.shared && { note: t('Members see each other\'s devices in the RustDesk app') }, { label: t('Edit'), icon: 'edit', run: () => editGroup(g) }, '-', { label: t('Delete'), icon: 'trash', danger: true, run: () => deleteGroup(g) }] })),
      groups.length > 0 && { label: t('No group'), icon: 'stop', count: users.filter(u => !u.group_id).length, on: st.group === 0, run: pickGroup(0), drop: drop(0) }],
    foot: !groups.length && h('p', { class: 'muted side-note' }, t('No groups yet')) },
  ]);

  const groupMenu = list => ({ label: t('Set group'), icon: 'users', sub: [groups.map(g => ({ label: g.name, checked: list.every(u => u.group_id === g.id), run: () => setGroup(list, g.id) })), { label: t('No group'), checked: list.every(u => !u.group_id), run: () => setGroup(list, 0) }, '-', { label: t('New group') + '\u2026', icon: 'plus', run: () => editGroup() }] });
  const power = list => { const others = list.filter(u => u.id !== me); return others.length > 0 && (others.every(u => u.disabled) ? { label: t('Enable'), icon: 'check', run: () => setDisabled(list, false) } : { label: t('Disable'), icon: 'stop', run: () => setDisabled(list, true) }); };
  const bin = list => list.some(u => u.id !== me) && { label: t('Delete'), icon: 'trash', danger: true, run: () => remove(list) };
  const signIn = u => [u.providers.map(p => h('span', { class: 'chip' }, providerLogo(p), providerLabel(p))), u.has_totp && h('span', { class: 'chip blue' }, t('Two-step')), !u.has_password && h('span', { class: 'chip' }, t('No password'))];
  const chip = u => h('span', { class: 'chip' + (stateOf(u) === t('Invited') ? ' blue' : '') }, stateOf(u));
  const page = listPage(main, {
    title: t('Users'), st, rows: users, key: u => u.id, name: u => u.username, side, tips: tips(t('Drag rows onto a group at the left.')).with(0, t('Double click edits, right click shows every action.')),
    cols: [
      { id: 'name', label: t('User'), value: u => u.username, cell: u => h('div', { class: 'nm' }, avatar(u), h('div', { class: 'grow' }, h('div', { class: 'row' }, h('span', { class: 'trunc name' }, u.username), u.is_admin && h('span', { class: 'chip blue' }, t('Administrator')), u.id === me && h('span', { class: 'chip' }, t('You'))), h('div', { class: 'sub trunc' }, [u.display_name, u.email].filter(Boolean).join(', ')))) },
      { id: 'group', label: t('Group'), width: '150px', prio: 4, value: groupName, cell: u => h('div', { class: 'trunc' }, groupName(u)) },
      { id: 'state', label: t('State'), width: '190px', prio: 4, value: stateOf, cell: u => stateOf(u) === t('Active') ? h('span', { class: 'muted' }, u.expires_at > 0 ? t('Until {0}', dayOf(u.expires_at)) : t('Active')) : chip(u) },
      { id: 'signin', label: t('Sign-in'), width: '220px', prio: 2, value: u => u.providers.join(' ') + (u.has_totp ? ' 2' : ''), cell: u => h('span', { class: 'chips' }, signIn(u)) },
    ],
    values: u => [u.username, u.display_name, u.email, groupName(u), stateOf(u), u.is_admin ? t('Administrator') : ''], passes: u => st.group === 'all' || u.group_id === st.group,
    counts: list => list.length === 1 ? t('1 user') : t('{0} users', list.length), empty: [t('Nothing matches the filter')], search: { label: t('Search users') },
    menu: (list, details) => { const u = list.length === 1 && list[0]; return [u && { label: t('Edit'), icon: 'edit', run: () => edit(u) }, details, groupMenu(list), '-',
      u && { label: t('Invite or reset link'), icon: 'link', run: () => invite(u) }, u && u.invite_expires_at > 0 && { label: t('Withdraw the link'), icon: 'close', run: async () => { await api('DELETE', `/users/${u.id}/invite`); toast(t('Link withdrawn')); refresh(); } },
      u && { label: t('Set password'), icon: 'key', run: () => setPw(u) }, '-', u && { label: t('Devices of this user'), icon: 'devices', run: () => showDevices(u.username) }, u && { label: t('Sign-ins of this user'), icon: 'logs', run: () => showLogs('logins', u.username) },
      !u && { label: t('Export'), icon: 'down', run: () => save(list) }, '-', power(list), bin(list)]; },
    bar: list => { const u = list.length === 1 && list[0]; return [u && { label: t('Edit'), icon: 'edit', run: () => edit(u) }, groupMenu(list), u && { label: t('Invite or reset link'), icon: 'link', run: () => invite(u) }, power(list), !u && { label: t('Export'), icon: 'down', run: () => save(list) }, bin(list)]; },
    open: edit, remove, drag: list => ({ users: list, label: list.length === 1 ? list[0].username : t('{0} users', list.length) }),
    details: u => ({ art: avatar(u), title: u.username, sub: u.display_name, chips: [u.is_admin && h('span', { class: 'chip blue' }, t('Administrator')), chip(u), signIn(u)].flat(2).filter(Boolean),
      buttons: [h('button', { class: 'btn primary', type: 'button', onclick: e => { e.target.closest('dialog')?.close(); edit(u); } }, t('Edit'))],
      rows: [[t('E-mail'), u.email, true], [t('Group'), groupName(u)], [t('Account ends on'), dayOf(u.expires_at)], [t('Link valid until'), u.invite_expires_at > 0 && when(u.invite_expires_at)], [t('Created'), when(u.created_at)], [t('Note'), u.note]] }),
    tools: [h('button', { class: 'btn', type: 'button', onclick: () => save(users) }, t('Export')), h('button', { class: 'btn primary', type: 'button', onclick: () => edit() }, t('New user'))],
  });
  return page.attached;
}
