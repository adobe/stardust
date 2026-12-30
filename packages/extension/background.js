/*
 * Copyright 2026 Adobe. All rights reserved.
 * This file is licensed to you under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License. You may obtain a copy
 * of the License at http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software distributed under
 * the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
 * OF ANY KIND, either express or implied. See the License for the specific language
 * governing permissions and limitations under the License.
 */
// Stardust — background. Click the icon: inject the bridge (isolated world) and the overlay (main world, so patches see the page's own JS).
// The bridge relays API calls here; fetching from the extension is exempt from the page's CSP and local-network rules.
// The Stardust server is the one set in the options (no default): until there is one, the icon opens the options.
// Identity: everything the overlay asks of Stardust goes through here, and only here does anything to do with the designer's identity live:
// the page (and every script of it, since the overlay runs in the page's own world) never holds a session or a token.
//  - Sign-in, when the server asks for one (GET /api/auth/config: { required, signIn }): the toolbar's Sign in opens the server's sign-in
//    website with this extension's id, a nonce and the server's address; that website (and only its origin) hands back a token and the
//    server it is for, traded at once with that server, when it is the one that was asked for, for a session (signin.js). The session is
//    added here to the requests that go to the server it was made with, and to no other. The token itself is kept in
//    chrome.storage.session (memory only, gone when the browser closes; never in the page) for the writes the person confirms (writes.js),
//    which send it to DA and the admin service only,
//    and for the server's own writes as the person (adobeFirst below: the server keeps none, so it gets it with those requests alone).
//  - The network: the server's own origin only, with the session; anything else only as a plain GET for a stylesheet or an image (the board's
//    captures), without cookies. A page cannot use the extension to reach other sites or to send its tokens elsewhere.
//  - Where the overlay comes, and what a page may ask (gate.js): the overlay runs in the page's own world, so the page's scripts can drive it
//    and the bridge. It therefore comes only on the person's click on the icon, on a site they turned on ("Always on this site": the icon's
//    own menu, or the options), or in a tab this background opened or sent on; nothing a page says or carries in its address starts it. What
//    a page then asks of the server is about its own site only, and what is the person's own across sites is asked from the extension's
//    own pages, never for a page.
//  - Plugins (plugins.js; none in the open-source build) get copies of a request to the server before it goes (beforeApi), e.g. to have the
//    designer confirm it in the extension's own page. A reply ends the request; a URL beyond the configured server address means nothing is
//    sent. They may return plain string headers, a string body for a non-GET/HEAD request or a URL under that address; after headers are added,
//    later plugins may only add headers or reply. They may also offer scripts the overlay loads from the extension (scripts).
import { plugins } from './plugins.js';
import { applyBeforeApi } from './before-api.js';
// The server's plain-JavaScript modules (the checks, the composition, the design pack's parser, the Optel client), copied as they are into
// ./shared by build.mjs from packages/server/src: the same code the server runs, for the work the browser does itself (the named operations
// of the background, a check before something is shown or sent). Also on the worker's global, where a test checks they loaded.
import * as shared from './shared/shared.mjs';
import { createOps } from './ops.js';
import { createAccess, grantOf } from './access.js';
import { createGate } from './gate.js';
import { createPress, pressAsked, refusalOf, NOT_PRESSED } from './press.js';
import { uiFor } from './ui.js';
import { createSignin, serverOf } from './signin.js';
import { pass as paneMessage, wallTo, createDrafts } from './panes.js';
import { createCode } from './code.js';
import { createConsent } from './consent.js';
globalThis.stardustShared = shared;
// where the overlay may be and what a page may ask of the server (gate.js); also on the worker's global, for the extension's tests
const gate = createGate({ storage: chrome.storage, siteKey: shared.edsUrl.siteKey }); globalThis.stardustGate = gate;
// a press of the person's before a page's request takes a draft away, starts a run or saves (press.js). In every build, with the new
// interface's switch or without it. A test build driven by a program needs none, unless a test asks for it (press:strict): its drivers
// call the overlay's own hooks
const press = createPress({ storage: chrome.storage.session, digest: async (w) => shared.siteWrite.sha1(new TextEncoder().encode(w)) });
chrome.tabs.onRemoved.addListener((id) => { press.forget(id).catch(() => {}); }); const automated = new Set();
async function mayAct(tab, a) { if (!a) return true; if (tab == null) return false;
  const asked = pressAsked(await built, { automated: automated.has(tab), strict: !!(await chrome.storage.session.get('press:strict'))['press:strict'], ui: await ui() });
  return asked ? press.admit(tab, a, asked) : true; }
const notPressed = (a) => ({ status: 409, ct: 'application/json', text: JSON.stringify({ error: refusalOf(a), code: 'not_pressed' }) });
// the server: the one set in the options, else the build's default (config.json, from build.mjs --api; the open-source build has none).
// Its address is https, or http on this computer (signin.js, serverOf): any other reads as no server set
const built = fetch(chrome.runtime.getURL('config.json')).then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
// the person's yes to what is sent (consent.js): before it no page has the overlay, no page's bridge is answered and nobody is signed in.
// Asked in a window of the extension (consent.html), one at a time; what was asked for goes on after the yes. Taken back in the options:
// every connection ends, and each tab's overlay goes with it
const consent = createConsent({ config: () => built }); globalThis.stardustConsent = consent; const ports = new Set(); let consentWin = null;
async function askConsent(then) { const url = chrome.runtime.getURL(`consent.html#${then}`); if (consentWin != null) { await chrome.windows.remove(consentWin).catch(() => {}); consentWin = null; }
  const w = await chrome.windows.create({ url, type: 'popup', width: 540, height: 560, focused: true }); consentWin = w.id; }
chrome.windows?.onRemoved?.addListener((id) => { if (id === consentWin) consentWin = null; });
async function goOn(then) { const [what, id] = String(then || '').split(':'); if (what === 'signin') { signIn(null); return; } if (!/^\d+$/.test(id || '')) return; const tab = await chrome.tabs.get(Number(id)).catch(() => null); if (!tab) return;
  if (what === 'tab') await clicked(tab); else if (what === 'always') await alwaysOn(tab, true); }
chrome.runtime.onMessage.addListener((m, sender, reply) => { if (!/^sl-consent-/.test(m?.type || '') || sender.id !== chrome.runtime.id) return; const at = String(sender.url || '').split('#')[0]; const own = at === chrome.runtime.getURL('consent.html'); const opts = at.startsWith(chrome.runtime.getURL('options.html'));
  if (m.type === 'sl-consent-state' && (own || opts)) { consent.state().then(reply, () => reply({})); return true; }
  if (m.type === 'sl-consent-yes' && own) { consent.give().then(() => { reply({ ok: true }); return goOn(m.then); }).catch(() => reply({ ok: false })); return true; }
  if (m.type === 'sl-consent-read' && opts) { askConsent('read').then(() => reply({}), () => reply({})); return true; }
  if (m.type === 'sl-consent-stop' && opts) { consent.take().then(() => reply({ ok: true }), () => reply({ ok: false })); return true; } });
chrome.storage.onChanged.addListener(async (ch, area) => { if (area !== 'local' || !ch.consent || ch.consent.newValue) return; for (const p of ports) { p.postMessage({ hello: false }); p.disconnect(); } ports.clear();
  const marks = Object.keys(await chrome.storage.session.get(null)).filter((k) => /^on:\d+$/.test(k)); if (marks.length) await chrome.storage.session.remove(marks); });
const apiBase = async () => serverOf((await chrome.storage.sync.get('api')).api || (await built).api);
const hex = (n) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => b.toString(16).padStart(2, '0')).join('');
// The sign-in and what the person holds (signin.js): what the server asks of the people who use it (authConfig), the session and the Adobe
// token kept with it (chrome.storage.session, where writes.js reads it; gone with the session), each given only for the server the sign-in
// was for. signedIn(): for the server the options name now; signedIn(api), adobeFor(api), ownServer(api): asked about the address a
// request goes to, wherever a session, a token or a key is put on one
const pub = (a) => (a ? { name: a.name, first: a.first, email: a.email } : null);
async function tellAll(a) { for (const t of await chrome.tabs.query({})) chrome.tabs.sendMessage(t.id, { __slAuth: { me: pub(a) } }).catch(() => {}); }
chrome.storage.session.setAccessLevel?.({ accessLevel: 'TRUSTED_CONTEXTS' })?.catch?.(() => {});
const signin = createSignin({ apiBase, hex, tell: tellAll });
const authConfig = signin.config; const signedIn = signin.session; const adobeFor = signin.adobe; const ownServer = signin.own; const signIn = signin.start; const signOut = signin.signOut; const dropToken = signin.drop;
// the token from the server's sign-in website (only that origin; the manifest's externally_connectable must name it), traded for a session
// with the server the website's answer names, when it is the one the sign-in was started for (signin.js, finish)
chrome.runtime.onMessageExternal.addListener((m, sender, reply) => { if (m?.type !== 'sl-signin') return;
  signin.finish(m, sender).then((r) => { reply(r.reply); if (!r.done) return;
    if (sender.tab?.id) setTimeout(() => chrome.tabs.remove(sender.tab.id).catch(() => {}), 1200); if (r.tab != null) chrome.tabs.update(r.tab, { active: true }).catch(() => {}); },
  () => reply({ error: 'Stardust could not sign you in.' }));
  return true; });
// the named operations (ops.js: skills in the sandbox, friction, the site's map, the design system), their listeners registered now too; also on
// the worker's global, for the extension's tests
// a write's confirmation is a plugin's (confirmWrites: the extension's own card); none in this build means the server's path
const confirmWrites = async ({ plan, sender }) => { const pl = plugins.find((x) => typeof x.confirmWrites === 'function'); return pl ? pl.confirmWrites({ plan, sender, api: await apiBase() }) : null; };
// Looking at a page that the hidden frames cannot show (see.js) needs Chrome's screenshot permission, which this extension only may ask
// for: asked in its own window (pictures.html, for the tab that waits), where a click of the person's can give it. The answer: yes, no
// (not now), refused (Chrome or a policy said no), or none in a minute and a half (taken as not now, asked again another time)
const leaveAsks = new Map();
async function askSee(tab, why) { if (!tab?.id) return 'later'; const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const win = await chrome.windows.create({ url: chrome.runtime.getURL(`pictures.html#${id}`), type: 'popup', width: 480, height: 380, focused: true });
  return new Promise((ok) => { const end = (a) => { if (!leaveAsks.has(id)) return; leaveAsks.delete(id); clearTimeout(t); chrome.windows.onRemoved.removeListener(gone); chrome.windows.remove(win.id).catch(() => {}); ok(a); };
    const gone = (wid) => { if (wid === win.id) end('later'); }; const t = setTimeout(() => end('later'), 90e3); leaveAsks.set(id, { end, why: String(why || '').slice(0, 200), site: gate.siteOf(tab.url) || '' }); chrome.windows.onRemoved.addListener(gone); }); }
chrome.runtime.onMessage.addListener((m, sender, reply) => { if (sender.id !== chrome.runtime.id || String(sender.url || '').split('#')[0] !== chrome.runtime.getURL('pictures.html')) return;
  if (m?.type === 'sl-see-ask') { const a = leaveAsks.get(String(m.id || '')); reply(a ? { why: a.why, site: a.site } : {}); return; }
  if (m?.type === 'sl-see-answer') { leaveAsks.get(String(m.id || ''))?.end(['yes', 'no', 'refused'].includes(m.answer) ? m.answer : 'later'); reply({}); } });
// Which sites the extension may reach (access.js, FEEDBACK F32): at install only the hosts this background reads itself; every site is asked
// for in the extension's own window (access.html) the first time Stardust is used there, Edge Delivery as one grant. One window per grant
// at a time; yes, no (not now) and refused (Chrome or a policy said no) are kept; no answer in two minutes is asked again another time
const access = createAccess({ fixed: chrome.runtime.getManifest?.().host_permissions || [] }); globalThis.stardustAccess = access;
const accessAsks = new Map(); const accessOpen = new Map();
async function askAccess(url, { force = false, why = '' } = {}) { const g = await access.need(url); if (!g) return 'yes'; if (g.refused && !force) return 'no'; if (accessOpen.has(g.key)) return accessOpen.get(g.key);
  const p = (async () => { const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    const win = await chrome.windows.create({ url: chrome.runtime.getURL(`access.html#${id}`), type: 'popup', width: 480, height: 400, focused: true });
    const a = await new Promise((ok) => { const end = (x) => { if (!accessAsks.has(id)) return; accessAsks.delete(id); clearTimeout(t); chrome.windows.onRemoved.removeListener(gone); chrome.windows.remove(win.id).catch(() => {}); ok(x); };
      const gone = (wid) => { if (wid === win.id) end('later'); }; const t = setTimeout(() => end('later'), 120e3); accessAsks.set(id, { end, key: g.key, name: g.name, origins: g.origins, why: String(why || '').slice(0, 200) }); chrome.windows.onRemoved.addListener(gone); });
    if (a === 'yes') await access.forget(g.key); else if (a === 'no' || a === 'refused') await access.refuse(g.key); return a; })().finally(() => accessOpen.delete(g.key));
  accessOpen.set(g.key, p); return p; }
chrome.runtime.onMessage.addListener((m, sender, reply) => { if (sender.id !== chrome.runtime.id || String(sender.url || '').split('#')[0] !== chrome.runtime.getURL('access.html')) return;
  if (m?.type === 'sl-access-ask') { const a = accessAsks.get(String(m.id || '')); reply(a ? { key: a.key, name: a.name, origins: a.origins, why: a.why } : {}); return; }
  if (m?.type === 'sl-access-answer') { accessAsks.get(String(m.id || ''))?.end(['yes', 'no', 'refused'].includes(m.answer) ? m.answer : 'later'); reply({}); } });
// what Stardust cannot do on a site it was not given, said in the page's overlay (a toast), once a browser session for each site
const NO_ACCESS = (g, a) => `${a === 'refused' ? `Chrome did not give Stardust ${g.name} (it may be forbidden here)` : `Stardust was not given ${g.name}`}: it works on this page until you leave it, and cannot come back by itself, open variants or look at drafts in the background. The extension's options give it (Site access).`;
const notice = (tabId, text, ms = 2500) => setTimeout(() => chrome.tabs.sendMessage(tabId, { __slNotice: String(text).slice(0, 400) }, { frameId: 0 }).catch(() => {}), ms);
async function sayNoAccess(tabId, url, a = 'no') { const g = grantOf(url); if (!g || tabId == null) return; const k = `accessSaid:${g.key}`; if ((await chrome.storage.session.get(k))[k]) return; await chrome.storage.session.set({ [k]: true }); notice(tabId, NO_ACCESS(g, a)); }
// the site of a page Stardust is about to work on by itself (a tab it opens, a pane beside the page, a site turned on): there already, or
// asked for now; false when it is not given (the caller goes on without it, and the person is told in the tab they are on)
async function ensure(from, url, opts = {}) { if (await access.has(url)) return true; const a = await askAccess(url, opts); if (a === 'yes') return true; if (from?.id != null) { await chrome.storage.session.remove(`accessSaid:${grantOf(url)?.key}`); await sayNoAccess(from.id, url, a); } return false; }
// an update from a version that held every site at install: Chrome keeps every site granted. Given back once (access.js narrow)
chrome.runtime.onInstalled?.addListener(() => { access.narrow().catch(() => {}); }); chrome.runtime.onStartup?.addListener(() => { access.narrow().catch(() => {}); });
// drafts' behaviour (code.js): learned from the server's answers as they pass, run through Chrome's User Scripts API only
const code = createCode(); globalThis.stardustCode = code; // (on the worker's global for the tests)
const ops = createOps({ apiBase, session: signedIn, own: ownServer, config: () => built, askSee, code, canReach: (origins) => Promise.all(origins.map((o) => access.has(o))).then((all) => all.every(Boolean)), confirm: plugins.some((x) => typeof x.confirmWrites === 'function') ? confirmWrites : null,
  ready: async (pageUrl) => { const api = await apiBase(); const a = api ? await signedIn(api) : null; if (a) await readFirst(api, a, pageUrl); } }); globalThis.stardustOps = ops; // (readFirst: below)
// routes the background (or the extension's own key page) asks itself and never forwards for a page: where a page's usage data is read
// from and with what, and a key shared with a site. A usage data key is entered in the extension's own page and kept here (keys.js)
const OWN_ROUTES = new Set(['/api/optel/access', '/api/optel/key']);
// Where a page's usage data comes from ("Data from", kept per site in this browser: keys.js) goes with what the page asks of the server, so
// the server reads the same place when it reads; a page cannot name another through the bridge (what it sends as `dataFrom` is replaced).
// A field of its own: a request's `from` means other things (the draft an alternative is made from, the variant a run starts from, where
// findings come from) and goes as the page sent it
async function fromFirst(req) { if (req.method !== 'POST' || typeof req.body !== 'string') return; let body; try { body = JSON.parse(req.body); } catch { return; }
  if (!body || typeof body !== 'object' || Array.isArray(body) || typeof body.url !== 'string') return; const from = ops.keys ? await ops.keys.fromOf(body.url.split('#')[0]).catch(() => null) : null;
  if (!from && !('dataFrom' in body)) return; const { dataFrom: _page, ...rest } = body; req.body = JSON.stringify(from ? { ...rest, dataFrom: from } : rest); }
// "Allow User Scripts", explained in a window of the extension (behaviour.html), which opens Chrome's page for it: only the person can turn it
// on. Once it is on, every tab with Stardust is told, and draws what it had without behaviour again. One such window at a time
let behaviourWin = null;
async function behaviourPage(tab) { if (behaviourWin != null && await chrome.windows.update(behaviourWin, { focused: true }).then(() => true, () => false)) return { on: await code.on() };
  const w = await chrome.windows.create({ url: chrome.runtime.getURL(`behaviour.html${tab?.id != null ? `#${tab.id}` : ''}`), type: 'popup', width: 480, height: 460, focused: true }); behaviourWin = w.id; return { on: await code.on() }; }
chrome.windows?.onRemoved?.addListener((id) => { if (id === behaviourWin) behaviourWin = null; });
chrome.runtime.onMessage.addListener((m, sender, reply) => { if (m?.type !== 'sl-code-on' || sender.id !== chrome.runtime.id || String(sender.url || '').split('#')[0] !== chrome.runtime.getURL('behaviour.html')) return;
  code.on().then(async (on) => { if (on) for (const t of await chrome.tabs.query({})) chrome.tabs.sendMessage(t.id, { __slCode: { on: true } }).catch(() => {}); reply({ on }); }, () => reply({ on: false })); return true; });
// the usage data key's own page (key.html), for the tab that asks: a window of the extension, never a card in the page
async function keyPage(tab) { if (!tab?.id) throw new Error('No tab.'); await chrome.windows.create({ url: chrome.runtime.getURL(`key.html#${tab.id}`), type: 'popup', width: 480, height: 620, focused: true }); }
// A change the page posts is checked here first, with the server's own code (change-checks.mjs: words, styles, an image's attributes, nothing
// that runs): what passes goes as it was cleaned, with x-sl-checked: 1, and the server need not check it again while it stays the person's
// own; what does not pass goes as it was, unvouched, for the server to check (it may hold ops of its own that this cannot see)
const CHECKED_ROUTES = new Set(['/api/edit/keep', '/api/proposal/tune']);
function checkFirst(route, req) { if (!CHECKED_ROUTES.has(route) || req.method !== 'POST' || typeof req.body !== 'string') return;
  let body; try { body = JSON.parse(req.body); } catch { return; } if (!body || typeof body !== 'object' || !Array.isArray(body.ops)) return;
  const r = shared.changeChecks.cleanOps(body.ops, []); if (r.error) return; req.body = JSON.stringify({ ...body, ops: r.ops }); req.headers['x-sl-checked'] = '1'; }
// Who may change a site's memory (core sitememory.mjs) is the server's to check with GitHub: on that one call, for the tab's own site only, the
// GitHub token kept here goes along (x-sl-gh-token), so the server asks GitHub whether it can push to the site's repository. The server keeps
// the answer, never the token; nothing else the page asks of the server carries it, and it goes only to the person's own server (the one
// the sign-in was for: signin.js, own)
const ACCESS_ROUTE = '/api/memory/site/access';
async function accessFirst(route, req, tab, api) { if (route !== ACCESS_ROUTE || req.method !== 'POST' || typeof req.body !== 'string' || !(await ownServer(api))) return;
  let body; try { body = JSON.parse(req.body); } catch { return; } const a = shared.edsUrl.edsOf(String(body?.url || '')); const t = shared.edsUrl.edsOf(String(tab?.url || ''));
  if (!a || !t || a.org !== t.org || a.site !== t.site) return; const token = (await chrome.storage.session.get('gh')).gh?.token || (await chrome.storage.local.get('gh')).gh?.token; // (as writes.js keeps it)
  if (typeof token === 'string' && token) req.headers['x-sl-gh-token'] = token; }
// The server keeps no Adobe token (a session says who, nothing more). What it does as the person on their site (a write a plugin's routes
// make there) needs the token with that request: on the routes a plugin names (adobeRoutes; none in the open-source build), for a POST about
// the tab's own site, the one kept here for the session goes along (x-sl-adobe-token). The server uses it for that request only, after
// checking it is this session's person's. No other call carries it, a page's own header of that name never goes, and it goes only to the
// server the sign-in was for (signin.js, adobe)
const READ_ROUTE = '/api/site/access'; // (core's own: the server asks the site's content store whether this person can read the site)
const ADOBE_ROUTES = new Set([READ_ROUTE, ...plugins.flatMap((pl) => pl.adobeRoutes || [])]);
async function adobeFirst(route, req, tab, api) { if (!ADOBE_ROUTES.has(route) || req.method !== 'POST' || typeof req.body !== 'string') return;
  let body; try { body = JSON.parse(req.body); } catch { return; } const site = gate.siteOf(String(body?.url || '')); if (!site || site !== gate.siteOf(String(tab?.url || ''))) return; // (the tab's own site, as the gate names sites)
  const token = await adobeFor(api); if (token) req.headers['x-sl-adobe-token'] = token; }
// Who sees a site's data is the server's to know (site-access.mjs): what a site shares is for the people who can read it. So before a tab's
// first call about an Edge Delivery site goes, the server is asked once whether this person can read that site (site/access, with their
// Adobe token: it asks the site's content store and keeps only the answer), and the overlay's first reads are already in the right reach,
// whatever it asks first. Remembered for the browser session, per sign-in and site: an hour for a yes (asked again then, so a yes never
// runs out while the person works and one taken away is noticed), ten minutes for a no. A page's own call cannot skip or forge it
const proving = new Map();
async function readFirst(api, a, pageUrl) { const site = gate.siteOf(String(pageUrl || '')); if (!a || a.api !== api || !site || !site.startsWith('eds:')) return; const k = `read:${site}`;
  const { [k]: had } = await chrome.storage.session.get(k); if (had && had.session === a.session && Date.now() - had.at < (had.shared ? 3600e3 : 600e3)) return;
  if (proving.has(k)) return proving.get(k);
  const p = (async () => { const token = await adobeFor(api); if (!token) return;
    const r = await fetch(`${api}/api/site/access`, { method: 'POST', credentials: 'omit', cache: 'no-store', redirect: 'error', headers: { 'content-type': 'application/json', 'x-sl-session': a.session, 'x-sl-adobe-token': token }, body: JSON.stringify({ url: String(pageUrl).split('#')[0] }) }).then((x) => (x.ok ? x.json() : null)).catch(() => null);
    if (r && typeof r.shared === 'boolean') await chrome.storage.session.set({ [k]: { session: a.session, at: Date.now(), shared: r.shared } }); })().finally(() => proving.delete(k));
  proving.set(k, p); return p; }
// the plugins' own listeners (registered now: a service worker's listeners must be there on its first turn)
// (ui: which interface this extension opens, ui.js: for a plugin's page of its own, when no overlay told it)
const ui = async () => uiFor(await built, (await chrome.storage.sync.get('ui')).ui);
for (const pl of plugins) pl.setup?.({ apiBase, hex, ui });
// the plugins' site renderers (packages/overlay/README.md, "Site renderers"): loaded with the overlay, before it decorates anything (the
// build put the same files into see-frame.js, for the hidden frames)
const RENDERERS = [...new Set(plugins.flatMap((pl) => pl.renderers || []))];
const LOADABLE = new Set(plugins.flatMap((pl) => [...(pl.scripts || []), ...(pl.renderers || [])]));
// the plugins' own content scripts: registered while every host they match is granted (a site given, taken back, the browser started)
async function pluginScripts() { const want = plugins.flatMap((pl) => pl.contentScripts || []).filter((x) => /^[a-z][a-z0-9-]{0,40}$/.test(x?.id || '') && Array.isArray(x.matches) && Array.isArray(x.js)); if (!want.length) return;
  const have = new Set((await chrome.scripting.getRegisteredContentScripts({ ids: want.map((x) => x.id) }).catch(() => [])).map((x) => x.id));
  for (const x of want) { const ok = await chrome.permissions.contains({ origins: x.matches }).catch(() => false);
    if (ok && !have.has(x.id)) await chrome.scripting.registerContentScripts([{ id: x.id, matches: x.matches, js: x.js, runAt: x.runAt || 'document_idle', persistAcrossSessions: true }]).catch(() => {});
    else if (!ok && have.has(x.id)) await chrome.scripting.unregisterContentScripts({ ids: [x.id] }).catch(() => {}); } }
chrome.permissions?.onAdded?.addListener(() => { pluginScripts().catch(() => {}); }); chrome.permissions?.onRemoved?.addListener(() => { pluginScripts().catch(() => {}); });
chrome.runtime.onStartup?.addListener(() => { pluginScripts().catch(() => {}); }); chrome.runtime.onInstalled?.addListener(() => { pluginScripts().catch(() => {}); });
// the options page's Sign in / Sign out
chrome.runtime.onMessage.addListener((m, sender, reply) => { if (!String(sender.url || '').startsWith(chrome.runtime.getURL('options.html'))) return;
  if (m?.type === 'sl-options-auth') { if (m.signin) consent.given().then((yes) => (yes ? signIn(null) : askConsent('signin'))).catch(() => {}); else signOut(); return; }
  if (m?.type === 'sl-options-authcfg') { chrome.storage.session.remove(`authcfg:${m.api || ''}`).then(() => authConfig(m.api)).then((c) => reply(c)); return true; }
  // "Delete everything of yours", when the person says to remove what they wrote to sites too (writes.js removeWritten): done here, with the
  // tokens only the background holds, for the options page alone (the listener above answers no other sender)
  if (m?.type === 'sl-options-remove-written') { ops.writes.removeWritten({ shown: m.shown }).then(reply, (e) => reply({ error: String(e?.message || e).slice(0, 300) })); return true; } });
// The overlay stays on its tab across reloads and pages of the same site until the designer closes it (its ×, or the icon): the tabs it is on
// are kept for the session, each with the site it is on for (gate.js), and a page of that site loading in one gets it back; a page of another
// site does not, and the tab's mark goes. A site the person turned on gets it on every page. A restore never toggles an overlay already there.
// A start the background makes without a mark (the icon's click, a pane of a split, a reference opened beside the page) names the tab and
// the address it starts on first (gate.starting): the bridge's question is answered by that for the moment the start takes.
const injecting = new Map();
// The bridge's question (gate.js hello): may the document that asks have the overlay? Answered from what the browser says of the sender (its
// tab, its frame, its own address), nothing the page says; never for the tab Stardust looks at a page in (see.js)
const mayHave = async (sender) => { const t = sender?.tab; if (t?.id == null || ops.seeing.owns(t.id) || !(await consent.given())) return false; return gate.hello({ tabId: t.id, tabUrl: t.url || '', url: sender.url || '', frameId: sender.frameId || 0 }).catch(() => false); };
// A frame of the wall (opts.frameId) gets it too: its zoom is the tab's times the frame's scale, and opts.wall says which frame it is
// (one start at a time for a tab or a frame. A restore asked while a start is on its way waits for it and then looks again: the page may have
// been loaded again meanwhile, and the start on its way was for the document before)
function inject(tabId, opts = {}) { const k = `${tabId}:${opts.frameId || 0}`; const cur = injecting.get(k); if (cur) return opts.restore ? cur.catch(() => {}).then(() => inject(tabId, opts)) : cur;
  const p = injectNow(tabId, opts).finally(() => injecting.delete(k)); injecting.set(k, p); return p; }
async function injectNow(tabId, opts) { if (!(await consent.given())) return; const target = opts.frameId ? { tabId, frameIds: [opts.frameId] } : { tabId };
  if (opts.restore) { const [{ result: there } = {}] = await chrome.scripting.executeScript({ target, world: 'MAIN', func: () => !!window.__stardustLive }); if (there) return;
    // a split pane reloaded can come back at normal zoom: it takes its partner's again (a reference pane, its own 50%)
    const pt = !opts.frameId && zoomed.has(tabId) && (await partnerOf(tabId)); if (pt != null && pt !== false) { const [a, b] = await Promise.all([chrome.tabs.getZoom(tabId), ownZoom.has(tabId) ? ownZoom.get(tabId) : chrome.tabs.getZoom(pt)]).catch(() => [1, 1]); if (a !== b) await chrome.tabs.setZoom(tabId, b).catch(() => {}); } }
  const { code = '', model = '', effort = '', ui } = await chrome.storage.sync.get(['code', 'model', 'effort', 'ui']); const api = await apiBase(); if (!api) { chrome.runtime.openOptionsPage(); return; }
  // (the bridge, the overlay's values and the overlay go into one document, the one the bridge went into: a page loaded again meanwhile is
  // another document, where this start ends and the page's own start gives all three)
  // The bridge asks first whether its own document may have the overlay (the hello: mayHave, below). The overlay's values go to the bridge,
  // which keeps them in the extension's world; its reply says whether its document has its yes, and only then is the overlay's file put in.
  // That file starts nothing by itself: it asks its bridge, which gives it the values (overlay.js, its last lines)
  // (so the overlay is there a moment after its file is. A restore says to the bridge that it is one, and the bridge gives a document one
  // such start, and none once another start was given there: a restore that waited for a start on its way and looked before that start's
  // overlay was there ends at the bridge's no. The file is not put in twice: a second file closes the overlay, as a second click does)
  const [{ documentId } = {}] = await chrome.scripting.executeScript({ target, files: ['bridge.js'] }); const doc = documentId ? { tabId, documentIds: [documentId] } : target;
  const zoom = (await chrome.tabs.getZoom(tabId).catch(() => 1)) * (opts.wall?.s || 1);
  // one inspiration board and one name across every site (a page's own storage is per origin)
  let { board, name = '' } = await chrome.storage.local.get(['board', 'name']); if (!board) { board = `bd_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`; await chrome.storage.local.set({ board }); }
  const values = { __SL_UI: uiFor(await built, ui), __SL_WALL: opts.wall || null, __SL_TILE: opts.wall?.role === 'tile', __SL_API: api, __SL_CODE: code, __SL_MODE: 'extension', __SL_BRIDGE: true, __SL_ZOOM: zoom, __SL_BOARD: board, __SL_NAME: name, __SL_START: opts.save ? 'save' : '', __SL_AT: opts.at || '', __SL_MODEL: model, __SL_EFFORT: effort };
  if (await chrome.tabs.sendMessage(tabId, { __slStart: values, restore: !!opts.restore }, documentId ? { documentId } : { frameId: opts.frameId || 0 }).catch(() => false) !== true) return;
  await chrome.scripting.executeScript({ target: doc, world: 'MAIN', files: ['capture.js', 'overlay.js'] });
  if (RENDERERS.length) await chrome.scripting.executeScript({ target: doc, world: 'MAIN', files: RENDERERS }).catch((e) => console.warn('[stardust] site renderers', e?.message || e));
  // a split's new tab can be injected before its zoom settles: tell the overlay again once it has
  if (!opts.frameId && zoomed.has(tabId)) setTimeout(() => chrome.tabs.getZoom(tabId).then((z) => chrome.tabs.sendMessage(tabId, { __slZoom: z })).catch(() => {}), 1200);
}
// The icon's click: the overlay at once (Chrome gives the clicked tab to the extension until the tab leaves the site), then, the first time
// on a site Stardust may not reach yet, its own window asking for it; a site refused before is not asked again, and said once a session
async function clicked(tab) { if (!(await apiBase())) { chrome.runtime.openOptionsPage(); return null; } if (!tab.id || !/^https?:/.test(tab.url || '')) return null;
  if (!(await consent.given())) { await askConsent(`tab:${tab.id}`); return 'consent'; }
  gate.starting(tab.id, tab.url); inject(tab.id).catch(() => {}); const a = await askAccess(tab.url).catch(() => 'later'); if (a !== 'yes' && a !== 'later') sayNoAccess(tab.id, tab.url, a).catch(() => {}); return a; }
chrome.action.onClicked.addListener((tab) => { clicked(tab).catch(() => {}); }); globalThis.stardustClicked = clicked; // (on the worker's global for the tests, which cannot click the icon)
chrome.tabs.onUpdated.addListener(async (tabId, info, tab) => { if (info.status !== 'complete' || !/^https?:/.test(tab.url || '') || ops.seeing.owns(tabId)) return; // (not the tab Stardust looks at a page in: see.js)
  const w = await gate.wants(tabId, tab.url); if (w) inject(tabId, { restore: true, ...w.opts }).catch(() => {}); });
// A content script (a deployment's own, at the page's start) may ask whether the overlay comes to its page, before the page has loaded: a
// draft opened by "Redesign this page" (the run continues there without a click), a site that installs the overlay itself and steps aside
// for the extension. The answer is the gate's, never the page's: yes on a tab marked for that site or a site turned on, else no (and the
// site's own copy mounts). Only a tab's top frame is answered
chrome.runtime.onMessage.addListener((m, sender, reply) => {
  if (m?.type === 'sl-inject') { if (sender.tab?.id == null || sender.frameId || ops.seeing.owns(sender.tab.id)) { reply({ ok: false }); return; }
    gate.wants(sender.tab.id, sender.url || sender.tab.url).then((w) => { if (w) inject(sender.tab.id, { restore: true, ...w.opts }).catch(() => {}); reply({ ok: !!w }); }, () => reply({ ok: false })); return true; }
  // a save made in a child frame goes to the top frame's overlay, which crops the picture and keeps it
  if (m?.type === 'sl-frame-saved' && sender.tab?.id) chrome.tabs.sendMessage(sender.tab.id, { __slFrameSaved: { id: m.id, href: m.href, rect: m.rect, vw: m.vw, ref: m.ref } }, { frameId: 0 }).catch(() => {}); });
// "Always on this site": the person's own switch, in the icon's menu (right-click the icon) and in the options, never in the page (a page's
// script could click anything the overlay draws). The site is the tab's (gate.js: an Edge Delivery repository, else the origin)
const ALWAYS = 'sl-always';
chrome.contextMenus?.create({ id: ALWAYS, type: 'checkbox', title: 'Always on this site', contexts: ['action'] }, () => { void chrome.runtime.lastError; });
// (a tab on a site Stardust was not given shows it no address: the entry stays on, and its click, which gives the tab, asks for the site)
async function menuFor(tab) { const site = tab && /^https?:/.test(tab.url || '') ? gate.siteOf(tab.url) : null; const on = !!site && await gate.isAlways(site);
  chrome.contextMenus?.update(ALWAYS, { enabled: !!site || (!!tab && !tab.url), checked: on }, () => { void chrome.runtime.lastError; }); }
const menuNow = async () => { const [t] = await chrome.tabs.query({ active: true, lastFocusedWindow: true }).catch(() => []); await menuFor(t || null); };
async function alwaysOn(tab, on) { const site = gate.siteOf(tab?.url || ''); if (!site) { await menuFor(tab); return false; }
  if (on && !(await consent.given())) { await menuFor(tab); if (tab?.id != null) await askConsent(`always:${tab.id}`); return false; }
  // (always on means coming without a click: only on a site Stardust was given; asked for here, even when it was refused before)
  if (on && !(await ensure(tab, tab.url, { force: true, why: 'Always on this site needs it.' }))) { await menuFor(tab); return false; }
  await gate.setAlways(site, on); await menuFor(tab);
  if (on && tab.id != null) { await gate.mark(tab.id, site); inject(tab.id, { restore: true }).catch(() => {}); } return true; }
chrome.contextMenus?.onClicked.addListener((info, tab) => { if (info.menuItemId === ALWAYS && tab) alwaysOn(tab, !!info.checked).catch(() => {}); });
chrome.tabs.onActivated.addListener(() => { menuNow().catch(() => {}); }); chrome.windows?.onFocusChanged?.addListener(() => { menuNow().catch(() => {}); });
chrome.tabs.onUpdated.addListener((_id, info, tab) => { if (tab.active && (info.url || info.status === 'complete')) menuFor(tab).catch(() => {}); });
// (a site turned off, here or in the options: the tabs marked for it lose their mark, so the overlay there now is the last without a click)
chrome.storage.onChanged.addListener(async (ch, area) => { if (area !== 'local' || !ch.always) return; menuNow().catch(() => {});
  const off = Object.keys(ch.always.oldValue || {}).filter((k) => !Object.hasOwn(ch.always.newValue || {}, k)); if (!off.length) return;
  const marks = Object.entries(await chrome.storage.session.get(null)).filter(([k, v]) => /^on:\d+$/.test(k) && off.includes(v?.site)).map(([k]) => k); if (marks.length) await chrome.storage.session.remove(marks); });
globalThis.stardustAlways = alwaysOn;
// The wall (the split chevron's Wall, or #sl-wall): the overlay lays five frames over the page, this page down the middle and two pages
// stacked on each side (the overlay's wallOpen). Here: which pages, the overlay in each frame once it loads, and changes between them.
// the four around (0, 1 left; 2, 3 right; top first): the designer's page in each, to be followed to other pages from there
function wallUrls(url) { const u = new URL(url); u.hash = ''; return [u.href, u.href, u.href, u.href]; }
// the wall's frames on a tab, one key each (wall:<tab>:<name> → { id: frame id, url: the page it shows }; kept for the session, the service worker
// forgets between events). The page a frame shows decides which changes reach it (wallcast below, panes.js wallTo)
const wallKey = (tabId) => `wall:${tabId}:`; const wallFrames = async (tabId) => Object.entries(await chrome.storage.session.get(null)).filter(([k]) => k.startsWith(wallKey(tabId))).map(([k, v]) => [k, typeof v === 'number' ? { id: v, url: '' } : v]);
const wallForget = async (tabId) => chrome.storage.session.remove((await wallFrames(tabId)).map(([k]) => k)); chrome.tabs.onRemoved.addListener((tabId) => { wallForget(tabId); });
// a frame of the wall has loaded (also after a link followed in it): found by its name, given the overlay, and sent the page's changes
async function wallFrame(tabId, f) { const all = await chrome.scripting.executeScript({ target: { tabId, allFrames: true }, func: () => ({ name: window.name, url: location.href }) }).catch(() => []);
  const hit = all.find((x) => x.frameId && x.result?.name === f.name); if (!hit) throw new Error('That frame of the wall is not there.');
  // (the overlay only where the frame shows the tab's own site; a frame that went on to another site is no longer held for the wall)
  if (!(await gate.frameOk(tabId, (await chrome.tabs.get(tabId).catch(() => null))?.url || '', hit.result.url))) { await chrome.storage.session.remove(wallKey(tabId) + f.name); throw new Error('That frame shows another site.'); }
  await chrome.storage.session.set({ [wallKey(tabId) + f.name]: { id: hit.frameId, url: hit.result.url } });
  await inject(tabId, { restore: true, frameId: hit.frameId, wall: { role: f.role, s: f.s } });
  chrome.tabs.sendMessage(tabId, { __slRelay: { type: 'wall-sync' } }, { frameId: 0 }).catch(() => {}); }
// Stylesheets from another domain, for a capture running in a frame or a background tab (the page itself cannot read them)
chrome.runtime.onMessage.addListener((m, _s, reply) => { if (m?.type !== 'sl-fetch') return; let u; try { u = new URL(m.url); } catch { reply({ text: '' }); return; } if (!/^https?:$/.test(u.protocol)) { reply({ text: '' }); return; }
  fetch(u.href, { credentials: 'omit' }).then((r) => (r.ok && /^text\/css\b/.test(r.headers.get('content-type') || '') ? r.text() : '')).then((text) => reply({ text: text.slice(0, 3e6) }), () => reply({ text: '' })); return true; });
// Follow a gallery shot to the real site (INFUSE.md): open it in a background tab, outline its sections, let the API say which
// one the shot shows, capture that one with the same capture, and keep it with the reference. The tab closes when done.
async function follow(origin, id, url) { let host = ''; try { host = new URL(url).hostname.replace(/^www\./, ''); } catch { return; }
  const { code = '' } = await chrome.storage.sync.get(['code']); const api = await apiBase(); if (!api) return; const { board } = await chrome.storage.local.get('board');
  const a = await signedIn(api); const post = (route, body) => fetch(`${api}/api/${route}`, { method: 'POST', credentials: 'omit', headers: { 'content-type': 'application/json', ...(a ? { 'x-sl-session': a.session } : {}) }, body: JSON.stringify({ board, code, ...body }) }).then((r) => r.json());
  const tell = (m) => chrome.tabs.sendMessage(origin, { __slFollowed: { id, host, ...m } }, { frameId: 0 }).catch(() => {});
  let tab = null;
  try { if (!(await ensure({ id: origin }, url, { why: 'Stardust opens this page in the background to find the part you saved.' }))) throw new Error(`Stardust was not given ${host}: the extension's options give it (Site access).`);
    tab = await chrome.tabs.create({ url, active: false });
    await new Promise((ok) => { const t = setTimeout(done, 25000); function done() { clearTimeout(t); chrome.tabs.onUpdated.removeListener(on); ok(); } function on(tid, info) { if (tid === tab.id && info.status === 'complete') done(); } chrome.tabs.onUpdated.addListener(on); });
    await new Promise((ok) => setTimeout(ok, 2500));
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['capture.js'] });
    const [{ result: outline }] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: () => window.__slCapture.outline() });
    const loc = await post('board/locate', { id, url, outline }); if (loc.error) throw new Error(loc.error);
    if (loc.index == null) { const r = await post('board/source', { id, url, miss: loc.why || 'not found' }); tell({ miss: true, entry: r.entry }); return; }
    const [{ result: pack }] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: (i) => window.__slCapture.packAt(i), args: [loc.index] });
    const r = await post('board/source', { id, url, pack, section: outline.sections[loc.index] }); if (r.error) throw new Error(r.error); tell({ entry: r.entry });
  } catch (e) { tell({ error: String(e?.message || e).slice(0, 120) }); }
  finally { if (tab) chrome.tabs.remove(tab.id).catch(() => {}); for (const t of await chrome.tabs.query({})) chrome.tabs.sendMessage(t.id, { __slBoard: 1 }, { frameId: 0 }).catch(() => {}); } }
// Save mode in child frames (component previews in iframes): the capture script goes into every frame, then each is told on / off
async function frames(tabId, on) { if (on) await chrome.scripting.executeScript({ target: { tabId, allFrames: true }, files: ['capture.js'] }).catch(() => {}); chrome.tabs.sendMessage(tabId, { __slFrameSave: on }).catch(() => {}); }
// Split view (Chrome 155+): the redesign opens as a tab paired with the page it redesigns, both zoomed to show desktop layouts
// in half a window. The two overlays talk through here (scroll, run steps); a tab's partner is the other tab of its split.
// the page Chrome's split view opens with (chrome/common/webui_url_constants.h, kChromeUISplitViewNewTabPageURL); if it cannot be opened, a new tab
const NATIVE_SPLIT_PAGE = 'chrome://tab-search.top-chrome/split_new_tab_page.html';
const zoomed = new Set(); const ownZoom = new Map(); const splitZoom = new Map(); const partners = new Map(); const zoomFor = (win) => Math.max(0.4, Math.min(1, Math.round(((win.width || 1440) / 2 / 1440) * 100) / 100));
async function partnerOf(tabId) { if (partners.has(tabId)) return partners.get(tabId);
  const t = await chrome.tabs.get(tabId).catch(() => null); if (!t || t.splitViewId == null || t.splitViewId === -1) return null;
  const p = (await chrome.tabs.query({ windowId: t.windowId })).find((x) => x.splitViewId === t.splitViewId && x.id !== tabId); if (p) { partners.set(tabId, p.id); partners.set(p.id, tabId); } return p?.id ?? null; }
// where the reference's part sits on its page (#sl-model&sl-at=…), handed to the overlay as well: a page's own router may rewrite the hash first
const atOf = (url) => { try { return new URLSearchParams(String(url).split('#')[1] || '').get('sl-at') || ''; } catch { return ''; } };
// A page this background opens beside the tab's, or sends the tab on to, at the overlay's asking: does the overlay go with it? A page of the
// tab's own site, or of a site turned on; and two kinds of page that are another site's by nature: a reference opened to pick from
// (#sl-model, in Save mode) and a redesign's draft (#sl-split, #sl-reveal), which must be the draft the server names for the asking page
// (panes.js: the server's word, not the page's). What the overlay reaches there is that site's own only (the gate's scope), never the
// first site's. Any other address opens without it, until the person clicks the icon there
const DRAFT = /#(.*&)?sl-(split|reveal)=/; const MODEL = /#sl-model\b/;
const drafts = createDrafts({ apiBase, session: signedIn });
async function goesWith(fromUrl, url) { const s = gate.siteOf(url); if (!s) return false; if (s === gate.siteOf(fromUrl) || MODEL.test(url) || await gate.isAlways(s)) return true; return DRAFT.test(url) && drafts.isDraftOf(fromUrl, url); }
// The two panes of a split the background made itself across two sites: what it keeps of each (pair:<tab>: the other tab, what the pair is,
// this pane's part in it, and the two sites), so that only what such a pair needs passes between them (panes.js), each way
const pairKey = (tabId) => `pair:${tabId}`;
async function pairUp(a, aUrl, b, bUrl, kind) { const sa = gate.siteOf(aUrl), sb = gate.siteOf(bUrl); if (!sa || !sb || sa === sb) return;
  await chrome.storage.session.set({ [pairKey(a)]: { with: b, kind, role: kind === 'draft' ? 'origin' : 'page', site: sa, other: sb }, [pairKey(b)]: { with: a, kind, role: kind === 'draft' ? 'draft' : 'model', site: sb, other: sa } }); }
// (for the extension's tests: two tabs taken as the panes of a split, as Chrome's split view makes them)
globalThis.stardustPanes = (a, b) => { partners.set(a, b); partners.set(b, a); };
async function unpair(tabId) { const k = pairKey(tabId); const { [k]: p } = await chrome.storage.session.get(k); await chrome.storage.session.remove(p ? [k, pairKey(p.with)] : [k]); }
// a pane the person put beside the tab's in Chrome's own split view: the overlay only on a page of the site its partner is on for, or as any tab
const paneOk = async (id, url, partner) => !!(await gate.wants(id, url)) || (!!gate.siteOf(url) && gate.siteOf(url) === (await gate.markOf(partner))?.site);
async function split(tab, url, zoom) {
  if (typeof chrome.tabs.createSplit !== 'function') throw new Error('Split view needs Chrome 155 or later.');
  // already in a split, a page to open (a reference clicked with another one beside the page): it replaces the other pane
  if (url) { const pt = await partnerOf(tab.id); if (pt != null) return replacePane(pt, url, zoom, tab); }
  // the toolbar's split view, no URL: Chrome's own split frame beside the page (the pick-a-tab page its split view opens with), both panes at 50%;
  // once a site loads in that pane it is zoomed again (if the pick page could not be) and gets the overlay (Save mode for a reference opened with #sl-model)
  if (!url) { const z = 0.5; await chrome.tabs.setZoomSettings(tab.id, { mode: 'automatic', scope: 'per-tab' }); await chrome.tabs.setZoom(tab.id, z); zoomed.add(tab.id); splitZoom.set(tab.id, z);
    const mk = (u) => chrome.tabs.create({ ...(u ? { url: u } : {}), splitWithTabId: tab.id, active: true, openerTabId: tab.id });
    const nt = await mk(NATIVE_SPLIT_PAGE).catch(() => mk()); partners.set(tab.id, nt.id); partners.set(nt.id, tab.id);
    try { await chrome.tabs.setZoomSettings(nt.id, { mode: 'automatic', scope: 'per-tab' }); await chrome.tabs.setZoom(nt.id, z); zoomed.add(nt.id); } catch {}
    const on = async (tid, info) => { if (tid !== nt.id || info.status !== 'complete') return; const t = await chrome.tabs.get(nt.id).catch(() => null); if (!t || !/^https?:/.test(t.url || '')) return;
      chrome.tabs.onUpdated.removeListener(on); zoomed.add(nt.id); try { await chrome.tabs.setZoomSettings(nt.id, { mode: 'automatic', scope: 'per-tab' }); await chrome.tabs.setZoom(nt.id, z); } catch {} if (await paneOk(nt.id, t.url, tab.id)) { gate.starting(nt.id, t.url); inject(nt.id, { restore: true, save: /#sl-model\b/.test(t.url) }).catch(() => {}); } };
    chrome.tabs.onUpdated.addListener(on); const gone = (tid) => { if (tid !== nt.id) return; chrome.tabs.onUpdated.removeListener(on); chrome.tabs.onRemoved.removeListener(gone); }; chrome.tabs.onRemoved.addListener(gone); return { tabId: nt.id, zoom: z }; }
  await ensure(tab, url, { why: 'Stardust opens this page beside yours and works on both.' });
  const z = zoomFor(await chrome.windows.get(tab.windowId));
  for (const id of [tab.id]) { await chrome.tabs.setZoomSettings(id, { mode: 'automatic', scope: 'per-tab' }); await chrome.tabs.setZoom(id, z); zoomed.add(id); splitZoom.set(id, z); }
  const goes = !MODEL.test(url) && await goesWith(tab.url, url);
  const nt = await chrome.tabs.create({ url, splitWithTabId: tab.id, active: true, openerTabId: tab.id });
  // a page of the same site or a redesign's draft: the overlay comes as the page loads (the tab's pass, kept here before anything else)
  if (goes) await gate.pass(nt.id, gate.siteOf(url));
  await unpair(tab.id); if (MODEL.test(url) || (goes && DRAFT.test(url))) await pairUp(tab.id, tab.url, nt.id, url, MODEL.test(url) ? 'model' : 'draft');
  // a new tab can only be zoomed once it has its URL (before that the extension has no access to it)
  // a reference opened beside the page asks for its own zoom (50%): the whole page at a glance, its saved part marked
  const nz = zoom > 0 ? zoom : z; if (zoom > 0) ownZoom.set(nt.id, nz); splitZoom.set(nt.id, nz);
  zoomed.add(nt.id); for (let i = 0; i < 40; i += 1) { try { await chrome.tabs.setZoomSettings(nt.id, { mode: 'automatic', scope: 'per-tab' }); await chrome.tabs.setZoom(nt.id, nz); break; } catch { await new Promise((r) => setTimeout(r, 150)); } }
  partners.set(tab.id, nt.id); partners.set(nt.id, tab.id);
  // a model opened beside the page (Infuse): it gets the overlay once loaded, in Save mode (the overlay reads #sl-model)
  if (MODEL.test(url)) { const on = (tid, info, t) => { if (tid !== nt.id || info.status !== 'complete') return; chrome.tabs.onUpdated.removeListener(on); gate.starting(nt.id, t?.url || url); inject(nt.id, { save: true, at: atOf(url) }).catch(() => {}); }; chrome.tabs.onUpdated.addListener(on); }
  return { tabId: nt.id, zoom: nz }; }
// the other pane of a split loads the page instead, at the zoom asked for (a reference, 50%) or the split's. A navigation resets a per-tab zoom:
// it is set again once the new page is in the pane and once more when loaded, then the page gets its overlay (Save mode, the saved part marked);
// the overlay that was there is not restored. The same page again (another part of it) is reloaded at the new address, so it is marked anew
async function replacePane(pt, url, zoom, from) { const fromUrl = from.url;
  const base = (u) => String(u || '').split('#')[0]; const cur = await chrome.tabs.get(pt); const same = base(cur.url) === base(url);
  const goes = !MODEL.test(url) && await goesWith(fromUrl, url);
  await gate.unmark(pt); if (goes) await gate.pass(pt, gate.siteOf(url));
  await unpair(pt); await unpair(from.id); if (MODEL.test(url) || (goes && DRAFT.test(url))) await pairUp(from.id, fromUrl, pt, url, MODEL.test(url) ? 'model' : 'draft');
  const nz = zoom > 0 ? zoom : (splitZoom.get(pt) ?? (await chrome.tabs.getZoom(pt).catch(() => 0.5)));
  if (zoom > 0) ownZoom.set(pt, nz); else ownZoom.delete(pt); splitZoom.set(pt, nz); zoomed.add(pt);
  const fit = () => chrome.tabs.setZoomSettings(pt, { mode: 'automatic', scope: 'per-tab' }).then(() => chrome.tabs.setZoom(pt, nz)).catch(() => {});
  const stop = () => chrome.tabs.onUpdated.removeListener(on);
  const on = async (tid, info, t) => { if (tid !== pt || !/^https?:/.test(t.url || '')) return; if (info.status === 'loading') { fit(); return; } if (info.status !== 'complete') return;
    stop(); await fit(); if (/#sl-model\b/.test(url)) { gate.starting(pt, t.url); inject(pt, { save: true, at: atOf(url) }).catch(() => {}); } };
  chrome.tabs.onUpdated.addListener(on); setTimeout(stop, 60e3);
  if (same) await chrome.scripting.executeScript({ target: { tabId: pt }, func: (u) => { history.replaceState(null, '', u); location.reload(); }, args: [url] });
  else await chrome.tabs.update(pt, { url });
  return { tabId: pt, zoom: nz }; }
// the overlay scales its own UI back to normal size when its page is zoomed
chrome.tabs.onZoomChange.addListener(({ tabId, newZoomFactor }) => { chrome.tabs.sendMessage(tabId, { __slZoom: newZoomFactor }).catch(() => {}); });
// unsplit (by the designer, in Chrome's own UI): the pages go back to their normal zoom. Read from the tab's zoom settings, not from memory
// (the service worker forgets between events, and an extension reload forgets everything): a tab out of a split still zoomed per tab gets
// Chrome's own zoom back, per site, so ⌘0 and the zoom menu work on it again
const inSplit = (t) => !!t && t.splitViewId != null && t.splitViewId !== -1;
async function unzoom(tabId) { zoomed.delete(tabId); ownZoom.delete(tabId); splitZoom.delete(tabId); const st = await chrome.tabs.getZoomSettings(tabId).catch(() => null); if (st?.scope !== 'per-tab') return;
  await chrome.tabs.setZoom(tabId, 0).catch(() => {}); await chrome.tabs.setZoomSettings(tabId, { mode: 'automatic', scope: 'per-origin' }).catch(() => {}); }
// a page loading outside a split (a tab left zoomed reloaded): the same; not one being split right now (zoomed here, not yet in its split)
chrome.tabs.onUpdated.addListener(async (tabId, info, tab) => { if (info.status === 'complete' && /^https?:/.test(tab.url || '') && !inSplit(tab) && !zoomed.has(tabId)) unzoom(tabId); });
// a tab joins or leaves a split: its overlay lights its split icon, or not (a click on the lit icon unsplits)
chrome.tabs.onUpdated.addListener((tabId, info) => { if (!('splitViewId' in info)) return; chrome.tabs.sendMessage(tabId, { __slSplit: inSplit(info) }).catch(() => {}); const p = partners.get(tabId); partners.delete(tabId); if (p != null) partners.delete(p);
  // out of a split: back to normal zoom, but only once it stays out. A tab picked on Chrome's pick-a-tab pane replaces that pane: the page beside it
  // leaves its split for a moment and is in a new one right after, and must keep its zoom
  if (info.splitViewId === -1) { setTimeout(async () => { const t = await chrome.tabs.get(tabId).catch(() => null); if (t && !inSplit(t)) unzoom(tabId); }, 600); return; }
  joined(tabId).catch(() => {}); });
// a tab in a split we zoomed (picked on the pick-a-tab pane, dragged in, or the page beside it back in a split): both panes at the split's zoom;
// a pane that asked for its own zoom (a reference at 50%) keeps it. A tab new to the split gets the overlay, like a site loaded in the pick pane
async function joined(tabId) { const pt = await partnerOf(tabId); if (pt == null) return;
  // which pane is ours: remembered here, or (the service worker forgot) still zoomed per tab, which only a split of ours does
  const ours = []; for (const id of [tabId, pt]) { if (zoomed.has(id) || splitZoom.has(id)) ours.push(id); else { const [st, zz] = await Promise.all([chrome.tabs.getZoomSettings(id), chrome.tabs.getZoom(id)]).catch(() => []); if (st?.scope === 'per-tab' && zz && zz !== 1) { ours.push(id); splitZoom.set(id, zz); } } }
  if (!ours.length) return;
  const z = splitZoom.get(ours[0]) ?? (await chrome.tabs.getZoom(ours[0]).catch(() => 0.5));
  for (const id of [tabId, pt]) { const want = splitZoom.get(id) ?? z; const fresh = !zoomed.has(id); zoomed.add(id); splitZoom.set(id, want);
    const now = await chrome.tabs.getZoom(id).catch(() => null); if (now !== want) { try { await chrome.tabs.setZoomSettings(id, { mode: 'automatic', scope: 'per-tab' }); await chrome.tabs.setZoom(id, want); } catch {} }
    if (fresh) { const t = await chrome.tabs.get(id).catch(() => null); if (t && /^https?:/.test(t.url || '') && await paneOk(id, t.url, id === tabId ? pt : tabId)) { gate.starting(id, t.url); inject(id, { restore: true, save: /#sl-model\b/.test(t.url), at: atOf(t.url) }).catch(() => {}); } } } }
chrome.tabs.onRemoved.addListener((tabId) => { gate.unmark(tabId); unpair(tabId).catch(() => {}); const p = partners.get(tabId); partners.delete(tabId); if (p != null) { partners.delete(p); chrome.tabs.sendMessage(p, { __slRelay: { type: 'gone' } }).catch(() => {}); } zoomed.delete(tabId); ownZoom.delete(tabId); splitZoom.delete(tabId); });
// A block's canvas, opened from the overlay: in a new tab right after the page's, the overlay put on it when it has loaded (as the on:<tab>
// flag does for a reload), and the site's consent manager kept from loading in it: declarativeNetRequest session rules for that tab alone,
// added before it navigates (it is made blank first) and gone with the tab. Only a canvas of the sender's own site, so a page cannot open
// other addresses through the extension. Back: the page's tab again, the canvas's closed.
const CMP_DOMAINS = ['cookielaw.org', 'onetrust.com', 'cookiepro.com', 'cookiebot.com', 'privacy-center.org', 'didomi.io', 'trustarc.com', 'truste.com', 'usercentrics.eu', 'quantcast.com', 'osano.com',
  'cookieyes.com', 'cdn-cookieyes.com', 'iubenda.com', 'sp-prod.net', 'privacy-mgmt.com', 'ketchcdn.com', 'termly.io', 'axept.io', 'cookie-script.com', 'consensu.org', 'trustcommander.net', 'cookiefirst.com', 'consentmanager.net'];
const CMP_PATHS = ['otSDKStub', 'otBannerSdk', 'optanon'];
const CMP_TYPES = ['script', 'xmlhttprequest', 'sub_frame', 'stylesheet', 'image', 'font'];
// rule ids from a counter kept for the session (tab ids are too large to derive them from), each canvas tab its own run of ids
const cmpIds = (base) => [0, ...CMP_PATHS.map((_, i) => i + 1)].map((k) => base + k);
const cmpRules = (tabId, base) => { const [first, ...rest] = cmpIds(base); return [{ id: first, priority: 1, action: { type: 'block' }, condition: { tabIds: [tabId], requestDomains: CMP_DOMAINS, resourceTypes: CMP_TYPES } },
  ...CMP_PATHS.map((f, i) => ({ id: rest[i], priority: 1, action: { type: 'block' }, condition: { tabIds: [tabId], urlFilter: f, resourceTypes: CMP_TYPES } }))]; };
const canvasKey = (tabId) => `cvopener:${tabId}`;
async function openCanvas(from, url) { let u; try { u = new URL(url); } catch { throw new Error('Not an address.'); } const f = new URL(from?.url || 'about:blank');
  if (!/^https?:$/.test(u.protocol) || u.origin !== f.origin || !(u.searchParams.has('sl-component') || u.pathname.startsWith('/system/components'))) throw new Error('Not a canvas of this site.');
  await ensure(from, u.href, { why: 'Stardust opens this page for you and goes on working there.' });
  const { cvRuleNext: base = 1 } = await chrome.storage.session.get('cvRuleNext'); await chrome.storage.session.set({ cvRuleNext: base + 10 });
  const t = await chrome.tabs.create({ url: 'about:blank', openerTabId: from.id, index: from.index + 1, windowId: from.windowId, active: true }); await press.handOn(from.id, t.id).catch(() => {});
  try { await chrome.declarativeNetRequest.updateSessionRules({ removeRuleIds: cmpIds(base), addRules: cmpRules(t.id, base) });
    await gate.mark(t.id, gate.siteOf(u.href)); await chrome.storage.session.set({ [canvasKey(t.id)]: { opener: from.id, base } });
    await chrome.tabs.update(t.id, { url: u.href }); } catch (e) { chrome.tabs.remove(t.id).catch(() => {}); throw e; }
  return { tabId: t.id }; }
// A variant of a page, opened from the page's variants canvas: in a new tab right after the canvas's, the overlay on it when it has loaded
// (as the on:<tab> flag does for a reload), so its new looks and blocks are drawn there at once. Only a variant page of the sender's own site.
async function openVariant(from, url, hide = false) { let u; try { u = new URL(url); } catch { throw new Error('Not an address.'); } const f = new URL(from?.url || 'about:blank');
  // (a variant's page, or a draft: the site's own page drawing a variant not written yet, ?sl-draft)
  if (!/^https?:$/.test(u.protocol) || u.origin !== f.origin || !(/\/variants\/[a-z0-9-]+(\/[a-z0-9-]+)?\/?$/.test(u.pathname) || u.searchParams.has('sl-draft'))) throw new Error('Not a variant of this site.');
  await ensure(from, u.href, { why: 'Stardust opens this page for you and goes on working there.' });
  const t = await chrome.tabs.create({ url: 'about:blank', openerTabId: from.id, index: from.index + 1, windowId: from.windowId, active: true }); await press.handOn(from.id, t.id).catch(() => {});
  try { await gate.mark(t.id, gate.siteOf(u.href)); if (hide) veil(t.id, u.href); await chrome.tabs.update(t.id, { url: u.href }); } catch (e) { chrome.tabs.remove(t.id).catch(() => {}); throw e; }
  return { tabId: t.id }; }
// Any other page of the sender's own site the overlay opens to go on working there (a block's board, a new page's draft, a saved version on
// its branch): in a new tab right after the page's, the overlay on it when it has loaded. Only the same site (gate.js): a page cannot open
// another site with the overlay this way
// (the new interface's: `veil` with the request) A page that will be drawn as something else (a draft, a new page) is not shown as it is first: its content is hidden from
// the moment the tab gets it until the overlay says it is drawn (veil: 0), nine seconds at most. The overlay's own words show meanwhile
const VEIL = 'body{visibility:hidden!important}#stardust-host{visibility:visible!important}'; const veiled = new Map();
const unveil = (tabId) => { const v = veiled.get(tabId); if (!v) return; veiled.delete(tabId); clearTimeout(v.t); chrome.tabs.onUpdated.removeListener(v.on); chrome.scripting.removeCSS({ target: { tabId }, css: VEIL }).catch(() => {}); };
function veil(tabId, href) { let q; try { q = new URL(href).searchParams; } catch { return; } if (!['sl-mig', 'sl-draft', 'sl-np'].some((k) => q.has(k))) return; const on = (id, info) => { if (id === tabId && info.status === 'loading' && veiled.has(tabId)) chrome.scripting.insertCSS({ target: { tabId }, css: VEIL }).catch(() => {}); };
  veiled.set(tabId, { on, t: setTimeout(() => unveil(tabId), 9000) }); chrome.tabs.onUpdated.addListener(on); }
chrome.tabs.onRemoved.addListener((id) => unveil(id));
async function openSame(from, url, hide = false) { let u; try { u = new URL(url); } catch { throw new Error('Not an address.'); } const site = gate.siteOf(u.href);
  if (!site || site !== gate.siteOf(from?.url || '')) throw new Error('Not a page of this site.');
  await ensure(from, u.href, { why: 'Stardust opens this page for you and goes on working there.' });
  const t = await chrome.tabs.create({ url: 'about:blank', openerTabId: from.id, index: from.index + 1, windowId: from.windowId, active: true }); await press.handOn(from.id, t.id).catch(() => {});
  try { await gate.mark(t.id, site); if (hide) veil(t.id, u.href); await chrome.tabs.update(t.id, { url: u.href }); } catch (e) { chrome.tabs.remove(t.id).catch(() => {}); throw e; }
  return { tabId: t.id }; }
async function canvasBack(me) { const k = canvasKey(me?.id); const { [k]: cv } = await chrome.storage.session.get(k); const opener = cv?.opener; if (opener == null) return { ok: false };
  const o = await chrome.tabs.get(opener).catch(() => null); if (!o) return { ok: false };
  await chrome.tabs.update(o.id, { active: true }); await chrome.windows.update(o.windowId, { focused: true }).catch(() => {}); chrome.tabs.remove(me.id).catch(() => {}); return { ok: true }; }
chrome.tabs.onRemoved.addListener((tabId) => { chrome.storage.session.get(canvasKey(tabId)).then((x) => { const cv = x[canvasKey(tabId)]; if (!cv) return;
  chrome.storage.session.remove(canvasKey(tabId)); chrome.declarativeNetRequest.updateSessionRules({ removeRuleIds: cmpIds(cv.base) }).catch(() => {}); }); });
chrome.runtime.onConnect.addListener((port) => { if (port.name !== 'stardust-live') return;
  // an answer to a page that has gone (navigated, closed, or put in the back/forward cache, which closes its port) goes nowhere, quietly:
  // posting on a closed port throws, and the catch that reports an error would throw again
  { const post = port.postMessage.bind(port); let gone = false; ports.add(port); port.onDisconnect.addListener(() => { gone = true; ports.delete(port); void chrome.runtime.lastError; }); port.postMessage = (msg) => { if (gone) return; try { post(msg); } catch { gone = true; } }; }
  // The bridge's question comes first on a connection, and nothing else it sends is read before a yes: what came meanwhile waits for the
  // answer and is dropped on a no, when the connection is closed too. A bridge that had its yes for its document says so when it connects
  // again (this service worker stopped meanwhile, or the page came back from the back-forward cache): its own world's word, as a press is
  let may = null;
  port.onMessage.addListener(async (m) => { if (m.ping) return;
    if (m.hello) { may = may || (m.hello === 'again' && port.sender?.tab?.id != null ? consent.given() : mayHave(port.sender)); const yes = await may; port.postMessage({ hello: yes }); if (!yes) port.disconnect(); return; }
    if (!may || !(await may)) return;
    const { id, url, init, stream, binary } = m;
    // (a tab on a site Stardust was not given shows no address once the click's leave is gone: the page's own, as its top frame sent it)
    const tab0 = port.sender?.tab; const me = tab0 && !tab0.url && !port.sender.frameId && port.sender.url ? { ...tab0, url: port.sender.url } : tab0;
    // (from the bridge's own world: a page's message cannot carry it)
    if (m.automated && !m.pressed) { if (me) automated.add(me.id); return; }
    if (m.pressed) { if (me) { if (m.automated) automated.add(me.id); press.pressed(me.id, m.pressed).catch(() => {}); } return; }
    // (the words told at a press are kept whole, as a digest: the request that carries them is compared whole too)
    if (m.hold != null) { port.postMessage({ id, done: true, ok: me ? await press.hold(me.id, String(m.hold)).catch(() => false) : false }); return; }
    if (m.boardChanged) { for (const t of await chrome.tabs.query({})) if (t.id !== me?.id) chrome.tabs.sendMessage(t.id, { __slBoard: 1 }, { frameId: 0 }).catch(() => {}); return; }
    // the overlay shown or closed on this tab (its ×, the icon): whether a reload brings it back
    // (for the site the tab shows now: a page of another site loading in it later does not get the overlay)
    if (m.shown != null) { if (me && !port.sender.frameId) { if (m.shown) await gate.mark(me.id, gate.siteOf((await chrome.tabs.get(me.id).catch(() => null))?.url || me.url || '')); else await gate.unmark(me.id); } return; }
    // this tab goes on to another address with the overlay (a redesign's draft opened in the same tab): good once, for that address's site
    if (m.carry) { let ok = false; try { const t = me && !port.sender.frameId ? await chrome.tabs.get(me.id) : null; const to = String(m.carry); if (t && await goesWith(t.url, to)) { await gate.pass(me.id, gate.siteOf(to)); ok = true; } } catch {} port.postMessage({ id, done: true, ok }); return; }
    // everything of the person's (to see, export, delete): on the extension's own page, opened here; a page never gets it through the bridge
    if (m.yours) { try { await chrome.tabs.create({ url: chrome.runtime.getURL('options.html#yours'), ...(me ? { openerTabId: me.id, index: me.index + 1 } : {}) }); port.postMessage({ id, done: true }); } catch (e) { port.postMessage({ id, done: true, error: String(e?.message || e) }); } return; }
    // the GitHub token given or replaced. Asked for on the page ('here', the new interface), a plugin that has a window for it opens it over this
    // page, for the repository this tab shows (its address, never the page's word), and the answer says whether it is connected. Otherwise on the
    // extension's own page, at its GitHub part. Opening either gives a page nothing
    if (m.github) { try { const by = m.github === 'here' && !port.sender.frameId ? plugins.find((p) => p.connectGithub) : null; const at = by && me ? shared.edsUrl.edsOf((await chrome.tabs.get(me.id).catch(() => null))?.url || me.url) : null; const repo = at ? `${at.org}/${at.site}` : null;
      if (repo) { const r = await by.connectGithub({ repo, sender: port.sender }); port.postMessage({ id, done: true, connected: !!r?.ok }); return; }
      await chrome.tabs.create({ url: chrome.runtime.getURL('options.html#github'), ...(me ? { openerTabId: me.id, index: me.index + 1 } : {}) }); port.postMessage({ id, done: true }); } catch (e) { port.postMessage({ id, done: true, error: String(e?.message || e) }); } return; }
    if (m.frameKey) { if (me) chrome.tabs.sendMessage(me.id, { __slFrameKey: m.frameKey }).catch(() => {}); return; }
    if (m.follow) { if (me) follow(me.id, m.follow.id, m.follow.url); return; }
    if (m.frames != null) { if (me) frames(me.id, !!m.frames); return; }
    // a change in one window of the wall, to the others: from the page under the wall or a frame the wall made, to those of them that show the
    // sender's site. One made for this element goes to the frames showing the same page only (the middle frame and the page under the wall),
    // one made for every block of a name or for the site's shared styles to every frame (panes.js wallTo, PROMPT-SCOPE-LEVELS.md)
    if (m.wallcast) { const w = me ? (await wallFrames(me.id)).map(([, f]) => ({ ...f, site: gate.siteOf(f.url) })) : []; if (!w.length) return;
      const all = [{ id: 0, url: me.url, site: await gate.tabSite(me.id, me.url) }, ...w];
      for (const to of wallTo(m.wallcast, { from: port.sender.frameId || 0, frames: all })) chrome.tabs.sendMessage(me.id, { __slRelay: m.wallcast }, { frameId: to }).catch(() => {}); return; }
    // To the other pane of the split: a run's steps, the scroll, a reference's id, each passed on only as what it can be (panes.js: its own
    // fields, read as numbers, short texts and names of the server's own files), and between two sites only what the pair this background
    // made needs, each way. A change to the page never passes between tabs: those go between the frames of one tab's wall only, above
    if (m.relay) { const p = me && !port.sender.frameId ? await partnerOf(me.id) : null; if (p == null) return;
      const [a, b] = await Promise.all([chrome.tabs.get(me.id), chrome.tabs.get(p)]).catch(() => []); if (!a || !b) return;
      const { [pairKey(me.id)]: pair } = await chrome.storage.session.get(pairKey(me.id));
      const msg = paneMessage(m.relay, { from: gate.siteOf(a.url || ''), to: gate.siteOf(b.url || ''), pair: pair?.with === p ? pair : null });
      if (msg) chrome.tabs.sendMessage(p, { __slRelay: msg }).catch(() => {}); return; }
    if (m.splitState) { port.postMessage({ id, done: true, on: inSplit(me && (await chrome.tabs.get(me.id).catch(() => null))) }); return; }
    // `single`: this page goes on alone, the active tab at 100% (the design picked in the gallery of more designs)
    if (m.unsplit) { try { const t = me && (await chrome.tabs.get(me.id)); if (!inSplit(t)) throw new Error('This page is not in a split view.'); await chrome.tabs.unsplit(t.splitViewId);
      if (m.single) { await chrome.tabs.update(me.id, { active: true }); await unzoom(me.id); await chrome.tabs.setZoom(me.id, 1).catch(() => {}); } port.postMessage({ id, done: true }); } catch (e) { port.postMessage({ id, done: true, error: String(e?.message || e) }); } return; }
    // a script of the overlay's from the extension (figma.js), not from the API: a page loading from the local API asks for local network access
    // a picture of one of a board's own cells, drawn by the browser from the element itself (see-frame.js, here only its picture step): put
    // on the overlay's own page when it asks, as its add-ons are
    if (m.seeHere) { try { const target = { tabId: me.id, frameIds: [port.sender.frameId || 0] }; await chrome.scripting.executeScript({ target, world: 'MAIN', func: () => { window.__slSeeHere = true; } }); await chrome.scripting.executeScript({ target, world: 'MAIN', files: ['see-frame.js'] }); port.postMessage({ id, done: true }); } catch (e) { port.postMessage({ id, done: true, error: String(e?.message || e) }); } return; }
    if (m.load) { try { if (!LOADABLE.has(m.load)) throw new Error('Not a script of the overlay.'); await chrome.scripting.executeScript({ target: { tabId: me.id, frameIds: [port.sender.frameId || 0] }, world: 'MAIN', files: [m.load] }); port.postMessage({ id, done: true }); } catch (e) { port.postMessage({ id, done: true, error: String(e?.message || e) }); } return; }
    // the wall: its pages (a new wall forgets the last one's frames), a frame loaded, the wall closed
    if (m.wall) { try { await wallForget(me.id); port.postMessage({ id, done: true, around: wallUrls(me.url) }); } catch (e) { port.postMessage({ id, done: true, error: String(e?.message || e) }); } return; }
    if (m.wallFrame) { try { await wallFrame(me.id, m.wallFrame); port.postMessage({ id, done: true }); } catch (e) { port.postMessage({ id, done: true, error: String(e?.message || e) }); } return; }
    if (m.wallEnd) { if (me) await wallForget(me.id); port.postMessage({ id, done: true }); return; }
    // the page beside Figma (the local API tiled its window and Figma's in a Split View): zoomed out to show its desktop layout, also as a pane
    // of a split (its zoom there, kept while it is beside Figma); `zoom: 0` puts back the zoom it had before (kept for the session: the
    // service worker can stop between the two)
    if (m.zoom != null) { try { const t = me && (await chrome.tabs.get(me.id)); const k = `figzoom:${t?.id}`; const { [k]: was } = t ? await chrome.storage.session.get(k) : {};
      if (t && m.zoom > 0) { if (was == null) await chrome.storage.session.set({ [k]: await chrome.tabs.getZoom(t.id) }); await chrome.tabs.setZoomSettings(t.id, { mode: 'automatic', scope: 'per-tab' }); await chrome.tabs.setZoom(t.id, m.zoom); if (inSplit(t)) { zoomed.add(t.id); splitZoom.set(t.id, m.zoom); } }
      else if (t && was != null) { await chrome.storage.session.remove(k); if (inSplit(t)) { splitZoom.set(t.id, was); await chrome.tabs.setZoom(t.id, was); } else await unzoom(t.id); }
      port.postMessage({ id, done: true }); } catch (e) { port.postMessage({ id, done: true, error: String(e?.message || e) }); } return; }
    if (m.split) { try { port.postMessage({ id, done: true, ...(await split(me, m.split.url, m.split.zoom)) }); } catch (e) { port.postMessage({ id, done: true, error: String(e?.message || e) }); } return; }
    // the designer's screen as they see it now (for Stardust): the visible part of the tab the request came from. Chrome only captures the
    // window's active tab, and in a split view the other pane can be the active one: then no picture rather than the other page's
    if (m.capture) { try { if (!(await chrome.tabs.get(me.id)).active) throw new Error('This pane is not the active one.'); const dataUrl = await chrome.tabs.captureVisibleTab(port.sender.tab.windowId, { format: 'jpeg', quality: 80 }); port.postMessage({ id, done: true, dataUrl }); } catch (e) { port.postMessage({ id, done: true, error: String(e?.message || e) }); } return; }
    // the overlay's signed-in state, sign in, sign out
    // the first-run tour, seen once for every site
    if (m.canvas) { try { port.postMessage({ id, done: true, ...(await openCanvas(me, String(m.canvas))) }); } catch (e) { port.postMessage({ id, done: true, error: String(e?.message || e) }); } return; }
    if (m.canvasBack) { port.postMessage({ id, done: true, ...(await canvasBack(me)) }); return; }
    if (m.openVariant) { try { port.postMessage({ id, done: true, ...(await openVariant(me, String(m.openVariant), m.veil === 1)) }); } catch (e) { port.postMessage({ id, done: true, error: String(e?.message || e) }); } return; }
    if (m.veil === 0) { unveil(me?.id); port.postMessage({ id, done: true }); return; }
    if (m.openSame) { try { port.postMessage({ id, done: true, ...(await openSame(me, String(m.openSame), m.veil === 1)) }); } catch (e) { port.postMessage({ id, done: true, error: String(e?.message || e) }); } return; }
    // a page's usage data key is given in the extension's own window, never in the page
    if (m.optelKey) { try { await keyPage(me); port.postMessage({ id, done: true }); } catch (e) { port.postMessage({ id, done: true, error: String(e?.message || e) }); } return; }
    if (m.tour) { if (m.tour === 'done') await chrome.storage.local.set({ tourSeen: true }); port.postMessage({ id, done: true, seen: !!(await chrome.storage.local.get('tourSeen')).tourSeen }); return; }
    // the new interface's "Get started": seen once for every site, and which of its four things were done (their numbers, nothing else: a page
    // may ask for this, so nothing of a site is kept in it; what was done stays done)
    if (m.first) { const had = await chrome.storage.local.get(['firstSeen', 'firstGuide']); const guide = [1, 2, 3, 4].filter((n) => (had.firstGuide || []).includes(n) || (m.first === 'done' && Array.isArray(m.guide) && m.guide.includes(n)));
      if (m.first === 'done') await chrome.storage.local.set({ firstSeen: true, firstGuide: guide }); port.postMessage({ id, done: true, seen: m.first === 'done' || !!had.firstSeen, guide }); return; }
    // Drafts' behaviour (code.js): is Chrome's switch on (state), pieces installed in this document or in a frame of this tab (need), the site's
    // own modules in a frame (modules), the window that explains the switch (how). A page sends names here, never code
    if (m.code) { try { const c = m.code; const sender = port.sender;
      port.postMessage({ id, done: true, ...(c.need ? await code.need(sender, { names: c.need, into: c.into }) : c.modules ? await code.modules(sender, { urls: c.modules, into: c.into }) : c.how ? await behaviourPage(me) : { on: await code.on() }) }); }
      catch (e) { port.postMessage({ id, done: true, error: String(e?.message || e) }); } return; }
    // a named operation (ops.js), for this tab's own site
    if (m.op) { const a = m.op?.name === 'confirmWrites' ? { act: 'save' } : null;
      if (a && !(await mayAct(me?.id, a))) { port.postMessage({ id, done: true, result: { error: NOT_PRESSED, code: 'not_pressed' } }); return; }
      Promise.resolve(ops.handle(port, m, me)).finally(() => { if (a) press.done(me.id, a).catch(() => {}); }); return; }
    if (m.auth) { if (m.auth === 'signin') await signIn(me?.id); else if (m.auth === 'signout') await signOut(); port.postMessage({ id, done: true, me: pub(await signedIn()) }); return; }
    let acted = null; let out = false; // the request left here: from then on an error is the connection's, not a no of the server's or ours (lost)
    try {
      const api = await apiBase(); let u; try { u = new URL(url); } catch { throw new Error('Not an address.'); }
      const toApi = u.origin === new URL(api).origin; let req;
      if (toApi && OWN_ROUTES.has(u.pathname.slice(new URL(api).pathname.replace(/\/$/, '').length))) throw new Error('That is the extension\'s own to ask.');
      // what a page asks of the server is about its own site, and never what is the person's own across sites (gate.js)
      if (toApi) { const bad = gate.apiScope({ route: u.pathname.slice(new URL(api).pathname.replace(/\/$/, '').length), url: u, body: init?.body, senderUrl: port.sender?.url || me?.url || '', api, own: OWN_ROUTES }); if (bad) throw new Error(bad); }
      if (toApi) { const h = {}; for (const [k, v] of Object.entries(init?.headers || {})) if (/^content-type$/i.test(k)) h[k] = String(v); const a = await signedIn(api); if (a) h['x-sl-session'] = a.session; // (the session of this server, signin.js)
        req = { method: init?.method || 'GET', headers: h, body: init?.body, credentials: 'omit', cache: 'no-store', redirect: 'error' }; /* (what the person holds goes to the server and no further: an answer that sends the request on is an error) */ const rt = u.pathname.slice(new URL(api).pathname.replace(/\/$/, '').length); await fromFirst(req); checkFirst(rt, req); await accessFirst(rt, req, me, api); await adobeFirst(rt, req, me, api);
        let said = {}; try { said = JSON.parse(init?.body || '{}'); } catch {} const a2 = shared.acts.actOf(decodeURIComponent(rt), said);
        if (a2) { if (!(await mayAct(me?.id, a2))) { port.postMessage({ id, done: true, ...notPressed(a2) }); return; } acted = a2; }
        if (rt !== READ_ROUTE && !rt.startsWith('/api/auth/')) await readFirst(api, a, port.sender?.url || me?.url || '').catch(() => {});
        const c = await applyBeforeApi(plugins, { api, url: u, req, sender: port.sender, own: await ownServer(api) }); if (c.reply) { port.postMessage({ id, done: true, ...c.reply }); return; }
        // (an address or a body a plugin made is held to the gate as the page's was: what leaves is what the gate read)
        if (c.url.href !== u.href || c.req.body !== req.body) { const bad = gate.apiScope({ route: c.url.pathname.slice(new URL(api).pathname.replace(/\/$/, '').length), url: c.url, body: c.req.body, senderUrl: port.sender?.url || me?.url || '', api, own: OWN_ROUTES }); if (bad) throw new Error(bad); }
        ({ url: u, req } = c); }
      else { if (stream || (init?.method && init.method !== 'GET') || init?.body || !/^https?:$/.test(u.protocol)) throw new Error('Stardust only sends requests to its own server.'); req = { credentials: 'omit' }; }
      out = true; const r = await fetch(u.href, req); const ct = r.headers.get('content-type') || '';
      // another site: a stylesheet or an image, nothing else
      if (!toApi && !(binary ? /^image\//.test(ct) : /^text\/css\b/.test(ct))) { port.postMessage({ id, done: true, status: 415, ct, text: '' }); return; }
      // the API no longer knows the session (ended, or the sign-in expired): signed out everywhere
      if (toApi && r.status === 401 && (await signedIn(api))) { await chrome.storage.local.remove('auth'); await dropToken(); tellAll(null); }
      if (binary) { const buf = new Uint8Array(await r.arrayBuffer()); let bin = ''; for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000)); port.postMessage({ id, done: true, status: r.status, ct, dataUrl: `data:${ct};base64,${btoa(bin)}` }); return; }
      if (stream && ct.includes('event-stream')) { const rd = r.body.getReader(); const dec = new TextDecoder(); let buf = '';
        for (;;) { const { value, done } = await rd.read(); if (done) break; buf += dec.decode(value, { stream: true }); let i; while ((i = buf.indexOf('\n\n')) >= 0) { const line = buf.slice(0, i).trim(); buf = buf.slice(i + 2); if (line.startsWith('data: ')) { const ev = line.slice(6); if (toApi) await code.arrived(ev, { asked: req.body, sender: port.sender }); port.postMessage({ id, ev }); } } }
        port.postMessage({ id, done: true, status: r.status }); }
      else { const text = await r.text(); if (toApi) await code.arrived(text, { asked: req.body, sender: port.sender }); port.postMessage({ id, done: true, status: r.status, ct, text }); }
    } catch (e) { port.postMessage({ id, done: true, error: String(e?.message || e), ...(out && stream ? { lost: true } : {}) }); } finally { if (acted) press.done(me.id, acted).catch(() => {}); } });
});
