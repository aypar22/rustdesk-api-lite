// A terminal for the administration commands of hbbs and hbbr. It is not a shell: a line
// goes to one of the two servers as it is, and what the server answers is printed.
import { h, t, copy, seg } from './ui.js';
import { api } from './core.js';

// What each command does, by its short name. Which commands there are, the server says itself.
const about = {
  hbbs: {
    rs: () => t('The relay servers devices are sent to. With addresses, separated by commas, it replaces them.'),
    rg: () => t('Listed by hbbs, but it does nothing.'),
    ib: () => t('Addresses that register devices: requests in a row and different IDs in a day. Past 30 and 300 hbbs turns them away; an address and - starts its count again.'),
    ic: () => t('Devices whose IP address keeps changing, with the addresses. An ID and - forgets that one.'),
    pr: () => t('Connection requests: when, from where, to which device. Give the first line and how many to show; - empties the list.'),
    aur: () => t('Whether every connection has to use the relay. Y or N changes it, and hbbs then forgets its relay servers: enter them again with rs.'),
    tg: () => t('The relay server that two IP addresses would get.'),
  },
  hbbr: {
    ba: () => t('Slows IP addresses down to the speed of ls. Separate several with |.'),
    br: () => t('Takes IP addresses off the slow list; all empties it.'),
    b: () => t('The slowed IP addresses, or whether one is among them.'),
    Ba: () => t('Refuses IP addresses and ends their connections. Separate several with |.'),
    Br: () => t('Lets IP addresses in again; all empties the list.'),
    B: () => t('The refused IP addresses, or whether one is among them.'),
    dt: () => t('A connection that needs more than this share of sb on average is slowed to the speed of ls.'),
    t: () => t('How long a connection runs before dt applies to it, in seconds.'),
    ls: () => t('The speed of slowed connections, in Mb/s.'),
    tb: () => t('The speed of all connections together, in Mb/s.'),
    sb: () => t('The speed of one connection, in Mb/s.'),
    u: () => t('Connections through the relay right now: time, data, highest, average and present speed.'),
  },
};
const KEEP = 300; // lines and answers kept per server

// What was typed and answered stays while the console is open, also when another page is shown.
const shells = {};
const shell = target => shells[target] ||= { log: [], past: [], commands: null };
let target = 'hbbs';

// "ip-blocker(ib) [<ip>|<number>] [-]" becomes its name, short name and arguments.
const parse = help => help.split('\n').map(l => l.trim().match(/^([\w-]+)\(([\w-]+)\)\s*(.*)$/)).filter(Boolean).map(([, name, short, args]) => ({ name, short, args }));
const send = async (to, cmd) => (await api('POST', '/server-cmd', { target: to, cmd })).output || '';

export function terminal() {
  const log = h('div', { role: 'log', 'aria-label': t('Answers of the server') });
  const sign = h('span', { class: 'term-sign', 'aria-hidden': 'true' });
  const input = h('input', { type: 'text', name: 'cmd', class: 'mono', 'aria-label': t('Command'), 'aria-describedby': 'term-keys', autocomplete: 'off', autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false', enterkeyhint: 'send', maxlength: 1000 });
  const form = h('form', { class: 'term-line', onsubmit: e => { e.preventDefault(); run(input.value); } }, sign, input);
  const screen = h('div', { class: 'term mono', onclick: () => { if (String(getSelection()) === '') input.focus(); } }, log, form);
  const list = h('div', { class: 'term-cmds' });
  let busy = false, at = 0, draft = '';

  const line = x => x.cmd !== undefined ? h('div', { class: 'term-cmd' }, h('span', { class: 'term-sign' }, x.to + '>'), ' ', x.cmd)
    : h('div', { class: 'term-' + x.kind }, x.text);
  const print = (to, ...lines) => {
    const { log: all } = shell(to);
    all.push(...lines); all.splice(0, all.length - KEEP);
    if (to !== target) return;
    log.append(...lines.map(line));
    while (log.childElementCount > KEEP) log.firstChild.remove();
    screen.scrollTop = screen.scrollHeight;
  };
  const drawList = () => {
    const { commands } = shell(target);
    list.replaceChildren(...(commands || []).map(c => h('button', { type: 'button', onclick: () => put(c.short + (c.args ? ' ' : '')) },
      h('span', { class: 'mono' }, h('b', null, c.short), ' ', h('span', { class: 'muted' }, c.name + (c.args ? ' ' + c.args : ''))),
      about[target][c.short] && h('span', { class: 'muted' }, about[target][c.short]()))));
    list.parentElement?.classList.toggle('hide', !commands?.length);
  };
  const put = text => { input.value = text; at = shell(target).past.length; input.focus(); input.setSelectionRange(text.length, text.length); };
  // Asks the server for its commands; an answer also shows that it can be reached.
  const greet = async to => {
    const sh = shell(to);
    if (sh.commands?.length) return;
    try { sh.commands = parse(await send(to, 'h')); } catch (ex) { print(to, { kind: 'err', text: ex.message }); }
    if (to === target) drawList();
  };
  const open = to => {
    target = to; at = shell(to).past.length; draft = '';
    sign.textContent = to + '>'; input.value = '';
    log.replaceChildren(...shell(to).log.map(line));
    drawList(); greet(to);
    screen.scrollTop = screen.scrollHeight;
  };
  const clear = () => { shell(target).log = []; log.replaceChildren(); input.focus(); };

  async function run(typed) {
    const cmd = typed.trim(), to = target, sh = shell(to);
    if (busy || !cmd) return;
    input.value = ''; draft = '';
    if (sh.past.at(-1) !== cmd) sh.past.push(cmd);
    at = sh.past.length;
    if (cmd === 'clear') { clear(); return; }
    print(to, { to, cmd });
    busy = true;
    try {
      const word = cmd.split(' ')[0], out = (await send(to, word === 'help' || word === '?' ? 'h' : cmd)).replace(/\s+$/, '');
      if (out) print(to, { kind: 'out', text: out });
      else if (sh.commands?.length && !sh.commands.some(c => c.name === word || c.short === word)) print(to, { kind: 'err', text: t('{0} does not know {1}. Type h for the commands; capital and small letters differ.', to, word) });
      else print(to, { kind: 'none', text: t('(no output)') });
      if (!sh.commands?.length) greet(to);
    } catch (ex) { print(to, { kind: 'err', text: ex.message }); } finally { busy = false; }
  }

  input.addEventListener('keydown', e => {
    const { past, commands } = shell(target);
    if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && !e.altKey && !e.metaKey && !e.ctrlKey && !e.shiftKey) {
      e.preventDefault();
      if (at === past.length) draft = input.value;
      at = Math.min(past.length, Math.max(0, at + (e.key === 'ArrowUp' ? -1 : 1)));
      const v = at === past.length ? draft : past[at];
      input.value = v; input.setSelectionRange(v.length, v.length);
    } else if (e.key === 'Tab' && !e.shiftKey && input.value && !input.value.includes(' ')) {
      // Tab completes a command. With nothing to complete it moves on, as everywhere else.
      const found = (commands || []).filter(c => c.name.startsWith(input.value));
      let to = found[0]?.name || '';
      for (const c of found) while (!c.name.startsWith(to)) to = to.slice(0, -1);
      if (found.length === 1 && found[0].args) to += ' ';
      if (to.length > input.value.length) { e.preventDefault(); input.value = to; }
    } else if (e.key === 'PageUp' || e.key === 'PageDown') {
      e.preventDefault(); screen.scrollBy(0, (e.key === 'PageUp' ? -1 : 1) * screen.clientHeight * .9);
    } else if (e.key === 'l' && e.ctrlKey) { e.preventDefault(); clear(); }
  });

  const text = () => shell(target).log.map(x => x.cmd !== undefined ? x.to + '> ' + x.cmd : x.text).join('\n');
  const page = [
    h('section', { class: 'panel' },
      h('header', null, h('h2', null, t('Terminal')), seg(target, [['hbbs', t('ID server (hbbs)')], ['hbbr', t('Relay server (hbbr)')]], v => { open(v); input.focus(); })),
      screen,
      h('div', { class: 'term-foot' }, h('span', { class: 'muted', id: 'term-keys' }, t('Up and down bring back earlier commands, Tab completes one.')),
        h('button', { class: 'btn small', type: 'button', onclick: () => copy(text()) }, t('Copy')), h('button', { class: 'btn small', type: 'button', onclick: clear }, t('Clear')))),
    h('section', { class: 'panel hide' }, h('header', null, h('h2', null, t('Commands'))),
      h('p', { class: 'muted term-note' }, t('Click one to put it in the terminal. What you change here is in force until hbbs or hbbr restarts.')), list),
  ];
  open(target);
  return page;
}
