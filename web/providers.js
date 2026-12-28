// Sign-in providers: their names and logos, what each one asks for, and the dialog that adds one.
import { h, t, icon, copy, toast, dialog, field, text } from './ui.js';
import { state, api, refresh } from './core.js';

const host = v => v.trim().replace(/^https?:\/\//i, '').replace(/\/.*$/, '');
const base = v => (/^https?:\/\//i.test(v.trim()) ? '' : 'https://') + v.trim().replace(/\/+$/, '');
const issuerOf = v => base(v).replace(/\/\.well-known\/.*$/, '');
const address = () => ({ name: 'address', label: t('Its address'), placeholder: 'https://auth.example.com' });

// id is the name a provider is saved under and the file of its logo; the RustDesk app shows its own
// label and logo for the names it knows ("azure" is its name for Microsoft). issuer is a fixed address,
// or makes one from what ask() asks for. anyone: whoever has an account there can sign in, so letting it
// create accounts opens the server to the world. noMail: it does not say whether an address is verified.
const PRESETS = [
  { id: 'google', label: 'Google', anyone: true, issuer: 'https://accounts.google.com', link: () => 'https://console.cloud.google.com/auth/clients',
    how: () => t('Create a client of the type "Web application" and enter this redirect address.') },
  { id: 'azure', label: 'Microsoft', noMail: true, issuer: v => 'https://login.microsoftonline.com/' + v.tenant.trim() + '/v2.0', link: () => 'https://entra.microsoft.com/#view/Microsoft_AAD_RegisteredApps/ApplicationsListBlade',
    how: () => t('Register an app with this redirect address for the platform "Web", then add a client secret.'),
    ask: () => [{ name: 'tenant', label: t('Directory (tenant) ID'), placeholder: '00000000-0000-0000-0000-000000000000', pattern: '(?!(common|organizations|consumers)$).+', title: t('The ID of your own directory, not "common".') }] },
  { id: 'github', label: 'GitHub', anyone: true, issuer: 'https://github.com',
    link: cb => 'https://github.com/settings/applications/new?' + new URLSearchParams({ 'oauth_application[name]': 'RustDesk', 'oauth_application[url]': new URL(cb).origin, 'oauth_application[callback_url]': cb }),
    how: () => t('The page opens filled in with this redirect address. Register the app, then create a client secret.') },
  { id: 'gitlab', label: 'GitLab', anyone: true, issuer: v => base(v.address), link: () => 'https://gitlab.com/-/user_settings/applications',
    how: () => t('Add an application with this redirect address and the scopes openid, profile and email.'),
    ask: () => [{ ...address(), value: 'https://gitlab.com' }] },
  { id: 'okta', label: 'Okta', issuer: v => 'https://' + host(v.domain),
    how: () => t('Create an app integration (OIDC, Web Application) with this redirect address.'),
    ask: () => [{ name: 'domain', label: t('Your domain there'), placeholder: 'example.okta.com' }] },
  { id: 'auth0', label: 'Auth0', issuer: v => 'https://' + host(v.domain), link: () => 'https://manage.auth0.com/#/applications',
    how: () => t('Create a "Regular Web Application" and enter this under Allowed Callback URLs.'),
    ask: () => [{ name: 'domain', label: t('Your domain there'), placeholder: 'example.eu.auth0.com' }] },
  { id: 'keycloak', label: 'Keycloak', issuer: v => base(v.address) + '/realms/' + encodeURIComponent(v.realm.trim()),
    how: () => t('Create an OpenID Connect client with "Client authentication" on and this redirect address.'),
    ask: () => [address(), { name: 'realm', label: t('Realm'), placeholder: 'master' }] },
  { id: 'authentik', label: 'authentik', issuer: v => base(v.address) + '/application/o/' + encodeURIComponent(v.slug.trim()),
    how: () => t('Create an application with an OAuth2/OpenID provider, client type "Confidential", and this redirect address.'),
    ask: () => [address(), { name: 'slug', label: t('Slug of the application'), placeholder: 'rustdesk' }] },
  { id: 'authelia', label: 'Authelia', issuer: v => base(v.address),
    how: () => t('Add a client with this redirect address to identity_providers.oidc in its configuration.'), ask: () => [address()] },
];
const OTHER = { issuer: v => issuerOf(v.address), how: () => t('Register a client with this redirect address. Any service that speaks OpenID Connect works.'),
  ask: () => [{ name: 'name', label: t('Name'), placeholder: 'company', pattern: '[a-z0-9][a-z0-9_\\-]*', hint: t('On the button people press: small letters, digits, - and _.') }, { ...address(), label: t('Issuer') }] };

// "google", but also "google-2" or "azure-berlin" for a second one of the same kind.
function kindOf(name) {
  const n = name.replace(/^microsoft/, 'azure');
  return PRESETS.find(p => p.id === n) || PRESETS.find(p => n.startsWith(p.id + '-'));
}
export function providerLabel(name) {
  const p = kindOf(name);
  return p && (p.id === name || name === 'microsoft') ? p.label : name[0].toUpperCase() + name.slice(1);
}
const logo = p => h('span', { class: 'plogo' }, p ? h('img', { src: '/logos/' + p.id + '.svg', alt: '' }) : icon('key'));
export const providerLogo = name => logo(kindOf(name));

// One button per provider; those already set up are marked and open for editing.
function tiles(cfg, pick) {
  return h('div', { class: 'ptiles' }, [...PRESETS, OTHER].map(p => {
    const has = p.id && cfg.oidc.find(x => x.name === p.id);
    return h('button', { type: 'button', class: 'ptile', onclick: () => pick(p, has) }, logo(p.id && p), h('span', { class: 'grow' }, p.label || t('Another provider')), has && h('span', { class: 'chip' }, t('Added')));
  }));
}
// The list under Settings. cfg = the settings, groups = the user groups.
export function providerList(cfg, groups) {
  const edit = (preset, p) => providerForm(cfg, groups, preset, p);
  const drop = async p => {
    if (!await confirmDrop(p)) return;
    await api('DELETE', '/oidc/' + encodeURIComponent(p.name));
    state.providers = state.providers.filter(n => n !== p.name);
    refresh();
  };
  const add = h('button', { class: 'btn small', type: 'button', onclick: () => choose(cfg, groups) }, t('Add provider'));
  if (!cfg.oidc.length) return { body: h('div', { class: 'pad' }, h('p', { class: 'muted' }, t('People can sign in with an account they already have. Choose where:')), tiles(cfg, edit)) };
  return { add, body: h('div', { class: 'list' }, cfg.oidc.map(p => h('div', null, providerLogo(p.name), h('div', { class: 'grow' }, h('b', null, providerLabel(p.name)), h('div', { class: 'sub trunc' }, p.issuer)),
    p.auto_register && h('span', { class: 'chip wide-only' }, t('Creates accounts')), p.link_by_email && h('span', { class: 'chip wide-only' }, t('Finds accounts by e-mail')),
    h('button', { class: 'btn small', type: 'button', onclick: () => edit(kindOf(p.name) || OTHER, p) }, t('Edit')), h('button', { class: 'btn small danger', type: 'button', onclick: () => drop(p) }, t('Delete'))))) };
}
const confirmDrop = p => dialog(t('Delete the provider {0}? People linked through it lose that sign-in.', providerLabel(p.name)), [], async () => {}, { save: t('Delete'), danger: true });

// drafts keeps what was typed for a provider while someone goes back to look at another.
async function choose(cfg, groups, drafts = {}) {
  let picked;
  await dialog(t('Add provider'), done => tiles(cfg, (...p) => { picked = p; done(true); }), null, { save: null });
  if (picked) await providerForm(cfg, groups, ...picked, drafts);
}

async function providerForm(cfg, groups, preset, p, drafts) {
  const was = p || drafts?.[preset.id] || {};
  const back = drafts && (form => { if (!p) drafts[preset.id] = Object.fromEntries(new FormData(form)); choose(cfg, groups, drafts); });
  const label = p ? providerLabel(p.name) : preset.label, fixed = typeof preset.issuer === 'string' && (!p || p.issuer === preset.issuer);
  const input = a => field(a.label, text(a.name, was[a.name] ?? a.value ?? '', { required: true, placeholder: a.placeholder, pattern: a.pattern, title: a.title, spellcheck: 'false', autocapitalize: 'none' }), a.hint);
  const step = (n, title, ...body) => h('section', { class: 'pstep' }, h('h3', null, h('span', { class: 'num' }, n), title), body);
  const box = (name, on, label, hint) => { const c = h('input', { type: 'checkbox', name, checked: on, onchange: () => paint() }); return [c, h('label', { class: 'check' }, c, h('span', null, label, hint && h('small', null, hint)))]; };

  // Whether a provider without verified addresses still shows the fields that need them: only to clear old values.
  const mail = !preset.noMail || p?.link_by_email || p?.allowed_domains;
  const [byMail, byMailRow] = box('link_by_email', was.link_by_email, t('People whose verified e-mail address has an account'), t('Not administrators: they link it themselves, under Settings.') + (preset.anyone ? '' : ' ' + t('Only for a provider that checks the addresses.')));
  const [auto, autoRow] = box('auto_register', was.auto_register, t('New people, with an account of their own'));
  const domain = text('allowed_domains', was.allowed_domains || '', { placeholder: 'example.com', spellcheck: 'false', autocapitalize: 'none', oninput: () => paint() });
  const domains = field(t('Only with an e-mail address at'), domain, t('Domains, separated by commas. Empty: any address.'));
  const group = groups.length > 0 && field(t('Group for the accounts it creates'), h('select', { name: 'default_group_id' }, h('option', { value: 0 }, t('No group')), groups.map(g => h('option', { value: g.id, selected: g.id === Number(was.default_group_id) }, g.name))));
  const warn = h('p', { class: 'pwarn', role: 'status' });
  const paint = () => {
    domains.classList.toggle('hide', !mail || !(auto.checked || byMail.checked));
    if (group) group.classList.toggle('hide', !auto.checked);
    warn.textContent = auto.checked && preset.anyone && !domain.value.trim() ? t('Without a domain, anyone with a {0} account gets an account here.', label) : '';
  };
  paint();

  const link = preset.link?.(cfg.oidc_callback), { origin } = new URL(cfg.oidc_callback);
  const saved = await dialog(label || t('Another provider'), [
    step(1, label ? t('Create a client at {0}', label) : t('Create a client at the provider'), h('p', { class: 'muted' }, preset.how()),
      h('div', { class: 'copybox' }, h('span', { class: 'mono grow whole' }, origin, h('wbr'), cfg.oidc_callback.slice(origin.length)), h('button', { class: 'btn small', type: 'button', autofocus: true, onclick: () => copy(cfg.oidc_callback) }, t('Copy'))),
      link && h('a', { class: 'btn small', href: link, target: '_blank', rel: 'noreferrer' }, t('Open {0}', label))),
    step(2, t('Enter what you got there'),
      p ? !fixed && field(t('Issuer'), h('input', { type: 'url', name: 'issuer', value: p.issuer, required: true })) : preset.ask?.().map(input),
      field(t('Client ID'), text('client_id', was.client_id || '', { required: true, spellcheck: 'false', autocapitalize: 'none' })),
      field(t('Client secret'), h('input', { type: 'password', name: 'client_secret', value: was.client_secret || '', autocomplete: 'off', required: !p }), p && t('Leave empty to keep the stored secret.'))),
    step(3, t('Who can sign in'), h('p', { class: 'muted' }, t('People with an invite link, and those who linked it under Settings. Let in as well:')),
      mail ? byMailRow : null, autoRow, !mail && h('p', { class: 'muted' }, t('{0} does not say whether an e-mail address is verified, so accounts are not found by address. With this ticked, everyone in the directory above can get an account.', label)), warn, domains, group),
  ], async f => {
    const values = Object.fromEntries(f), name = p ? p.name : preset.id || values.name.trim();
    const issuer = fixed ? preset.issuer : p ? issuerOf(values.issuer) : preset.issuer(values);
    try {
      await api('PUT', '/oidc/' + encodeURIComponent(name), { create: !p, issuer, client_id: values.client_id, client_secret: values.client_secret, scopes: p?.scopes,
        auto_register: auto.checked, link_by_email: byMail.checked, allowed_domains: values.allowed_domains || '', default_group_id: Number(values.default_group_id || 0) });
    } catch (ex) {
      if (ex.data?.unreachable) throw new Error(t('No sign-in service answers at {0}. Check the address.', issuer));
      if (ex.data?.exists) throw new Error(t('There is already a provider named {0}.', name));
      throw ex;
    }
    if (p) return;
    state.providers = [...state.providers, name].sort();
    toast(t('{0} is set up. Link your own account to try it.', providerLabel(name)), { action: t('Link'), run: () => { location.href = '/oidc/login?link=1&provider=' + encodeURIComponent(name); } });
  }, { logo: logo(preset.id && preset), back, wide: true, save: p ? t('Save') : t('Add provider') });
  if (saved) refresh();
}
