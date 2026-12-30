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
import { plugins } from './plugins.js';
import * as shared from './shared/shared.mjs';
import { siteLabel, deleteLeft, staysSaid } from './gate.js';
import { createAccess, grantOf, EDGE } from './access.js';
import { serverOf, NOT_A_SERVER } from './signin.js';
const $ = (id) => document.getElementById(id);
const clean = (v) => String(v || '').trim().replace(/\/$/, '');
// the server's address as the extension takes it (signin.js): https, or http on this computer; '' for anything else, which is asked nothing
const notServer = (v) => { $('ok').style.color = '#d93025'; $('ok').textContent = clean(v) ? NOT_A_SERVER : 'Set the Stardust server first (https…)'; };
const fill = (sel, keep, chosen) => { sel.value = chosen && [...sel.options].some((o) => o.value === chosen) ? chosen : ''; };
// what the server can serve for Stardust's tasks (GET /api/models): the models the designer may pick, with a key behind them, and the effort levels
async function models(api, chosen, effort) { const sel = $('model'), ef = $('effort'); const keep = sel.querySelector('option'), keepE = ef.querySelector('option'); sel.replaceChildren(keep); ef.replaceChildren(keepE);
  if (!api) { keep.textContent = keepE.textContent = 'Server default (set the server first)'; return; }
  try { const r = await fetch(`${api}/api/models`); const j = await r.json(); const rep = j.tasks?.['stardust.reply']; keep.textContent = `Server default${rep ? ` (${j.models?.[rep.model]?.name || rep.model})` : ''}`; keepE.textContent = `Server default${rep ? ` (${rep.effort})` : ''}`;
    for (const [id, m] of Object.entries(j.models || {})) { if (!m.pick) continue; const o = document.createElement('option'); o.value = id; o.textContent = `${m.name || id}${m.available ? '' : ' (no key on this server)'}`; o.disabled = !m.available; sel.appendChild(o); }
    for (const e of j.efforts || []) { const o = document.createElement('option'); o.value = e; o.textContent = e; ef.appendChild(o); } }
  catch { keep.textContent = keepE.textContent = 'Server default (server not reachable)'; }
  fill(sel, keep, chosen); fill(ef, keepE, effort); }
// whether this server asks for a sign-in (GET /api/auth/config, through the background, which keeps it)
async function auth(api) { const cfg = api ? await chrome.runtime.sendMessage({ type: 'sl-options-authcfg', api }).catch(() => null) : null; $('auth').style.display = cfg?.required && cfg.signIn ? '' : 'none'; who(); }
// who is signed in (the background keeps the session), the board
async function who() { const { auth: a, board } = await chrome.storage.local.get(['auth', 'board']); const on = a?.session && a.exp > Date.now() + 60e3;
  $('who').textContent = on ? `signed in as ${a.name || a.email}${a.email && a.name ? ` (${a.email})` : ''}` : 'signed out'; $('signin').textContent = on ? 'Sign out' : 'Sign in';
  $('signin').onclick = () => chrome.runtime.sendMessage({ type: 'sl-options-auth', signin: !on });
  if (document.activeElement !== $('board')) $('board').value = board || ''; }
chrome.storage.onChanged.addListener(who);
// "What Stardust sends" (consent.js): when the person agreed, the window with its words, and Stop, which takes the yes back: Stardust leaves every tab
async function consent() { const s = await chrome.runtime.sendMessage({ type: 'sl-consent-state' }).catch(() => null) || {}; $('consentStop').hidden = !s.at;
  $('consentSay').textContent = s.at ? `You agreed on ${new Date(s.at).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })}.` : s.given ? 'A test build: agreed from the start.' : 'You have not agreed: nothing is sent.'; }
$('consentRead').onclick = () => chrome.runtime.sendMessage({ type: 'sl-consent-read' }).catch(() => {});
$('consentStop').onclick = async () => { await chrome.runtime.sendMessage({ type: 'sl-consent-stop' }).catch(() => {}); consent(); };
chrome.storage.onChanged.addListener((ch, area) => { if (area === 'local' && ch.consent) consent(); }); consent();
// "Always on these sites" (gate.js): the sites the person turned on, kept in chrome.storage.local where no page can write. A site is an Edge
// Delivery repository (every branch of it) or another page's origin; the same list the icon's menu changes
const siteKey = shared.edsUrl.siteKey;
async function sites() { const { always = {} } = await chrome.storage.local.get('always'); const box = $('sites'); box.replaceChildren();
  const keys = Object.keys(always || {}).sort(); if (!keys.length) { const p = document.createElement('p'); p.style.cssText = 'color:#6e6e73;margin:0'; p.textContent = 'None yet.'; box.appendChild(p); }
  for (const k of keys) { const row = document.createElement('div'); row.style.cssText = 'display:flex;align-items:center;gap:8px;padding:3px 0'; row.dataset.site = k;
    const name = document.createElement('span'); name.style.cssText = 'flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap'; name.textContent = siteLabel(k); name.title = k.startsWith('eds:') ? `${siteLabel(k)}: every branch, on .aem.page and .aem.live` : k;
    const rm = document.createElement('button'); rm.textContent = 'Remove'; rm.style.cssText = 'padding:2px 10px;border-radius:999px;border:1px solid #c7c7cc;background:#fff;font:inherit';
    rm.onclick = async () => { const { always: a = {} } = await chrome.storage.local.get('always'); const next = { ...a }; delete next[k]; await chrome.storage.local.set({ always: next }); };
    row.append(name, rm); box.appendChild(row); } }
$('siteAdd').onclick = async () => { let v = $('site').value.trim(); if (v && !/^https?:\/\//i.test(v)) v = `https://${v}`; const k = v ? siteKey(v) : null; $('siteSay').textContent = '';
  if (!k) { $('siteSay').textContent = 'That is not a site\'s address.'; return; }
  const { always: a = {} } = await chrome.storage.local.get('always'); await chrome.storage.local.set({ always: { ...a, [k]: a[k] || { at: new Date().toISOString() } } }); $('site').value = ''; };
chrome.storage.onChanged.addListener((ch, area) => { if (area === 'local' && ch.always) sites(); }); sites();
// "Drafts' behaviour" (code.js): whether Chrome's switch is on, and the window that explains it
async function codeState() { const on = await (async () => { try { await chrome.userScripts.getScripts(); return true; } catch { return false; } })(); $('codeSay').textContent = on ? 'On: they do what they are made to do.' : 'Off now.'; $('codeHow').hidden = on; }
$('codeHow').onclick = () => chrome.windows.create({ url: chrome.runtime.getURL('behaviour.html'), type: 'popup', width: 480, height: 460, focused: true }); addEventListener('focus', codeState); codeState();
// "Usage data keys" (keys.js): the keys kept in this browser, by production domain, each with Remove (never shown); and where a site's
// pages read their data when it is not their own address, each with Remove
async function usage() { const { optelKeys = {}, optelFrom = {} } = await chrome.storage.local.get(['optelKeys', 'optelFrom']);
  const rows = (box, names, label, title, drop) => { box.replaceChildren(); if (!names.length) { const p = document.createElement('p'); p.style.cssText = 'color:#6e6e73;margin:0'; p.textContent = 'None yet.'; box.appendChild(p); }
    for (const k of names) { const row = document.createElement('div'); row.style.cssText = 'display:flex;align-items:center;gap:8px;padding:3px 0'; row.dataset.k = k;
      const name = document.createElement('span'); name.style.cssText = 'flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap'; name.textContent = label(k); name.title = title(k);
      const rm = document.createElement('button'); rm.textContent = 'Remove'; rm.style.cssText = 'padding:2px 10px;border-radius:999px;border:1px solid #c7c7cc;background:#fff;font:inherit'; rm.onclick = () => drop(k); row.append(name, rm); box.appendChild(row); } };
  rows($('keys'), Object.keys(optelKeys).sort(), (d) => d, (d) => `kept since ${String(optelKeys[d]?.at || '').slice(0, 10)}`, async (d) => { const { optelKeys: k = {} } = await chrome.storage.local.get('optelKeys'); const next = { ...k }; delete next[d]; await chrome.storage.local.set({ optelKeys: next }); });
  rows($('froms'), Object.keys(optelFrom).sort(), (s) => `${siteLabel(s)} reads ${optelFrom[s]?.domain || ''}`, (s) => Object.entries(optelFrom[s]?.paths || {}).map(([a, b]) => `${a} reads ${b}`).join(', ') || 'each page at its own path', async (s) => { const { optelFrom: f = {} } = await chrome.storage.local.get('optelFrom'); const next = { ...f }; delete next[s]; await chrome.storage.local.set({ optelFrom: next }); }); }
chrome.storage.onChanged.addListener((ch, area) => { if (area === 'local' && (ch.optelKeys || ch.optelFrom)) usage(); }); usage();
// "What Stardust keeps of you": everything of the person's across sites, exported and deleted from here only. The background never forwards
// these two calls for a page (gate.js): this page is the extension's own, and asks the server itself with the session
const say = (t, bad) => { $('yoursSay').style.color = bad ? '#d93025' : '#6e6e73'; $('yoursSay').textContent = t; };
async function ask(route, body = {}) { const { auth: a } = await chrome.storage.local.get('auth'); if (!a?.session || !(a.exp > Date.now()) || !serverOf(a.api)) return { error: 'Sign in first.' }; // (the session goes to the server it was made with)
  try { const r = await fetch(`${a.api}/api/${route}`, { method: 'POST', credentials: 'omit', cache: 'no-store', headers: { 'content-type': 'application/json', 'x-sl-session': a.session }, body: JSON.stringify(body) });
    return await r.json().catch(() => ({ error: `HTTP ${r.status}` })); } catch { return { error: 'Stardust could not be reached.' }; } }
async function yours() { const cfg = await chrome.runtime.sendMessage({ type: 'sl-options-authcfg', api: serverOf($('api').value) }).catch(() => null); const { auth: a } = await chrome.storage.local.get('auth');
  $('yours').style.display = cfg?.required || a?.session ? '' : 'none'; if (location.hash === '#yours' && $('yours').style.display !== 'none') $('yours').scrollIntoView(); }
// "Export everything of yours", as one file: the memory's rows (memory/mine, where the server has a memory database), what they prefer
// (memory/taste), and every key the server keeps as theirs with its value, which is what a delete would remove (memory/export, asked again
// while it says there is more). A server from before that route, or without a database, gives the part it has. What the server could
// not look at is said here and kept in the file (note)
async function keptAll() { const { board } = await chrome.storage.local.get('board'); const kept = { keys: {} }; let after = '';
  for (let i = 0; i < 200; i += 1) { const r = await ask('memory/export', { ...(board ? { board } : {}), ...(after ? { after } : {}) }); if (r?.error) return i ? { ...kept, error: r.error } : { error: r.error };
    Object.assign(kept.keys, r.keys || {}); for (const k of ['browsers', 'uploads', 'unseen', 'note']) if (r[k] != null && kept[k] == null) kept[k] = r[k]; if (!r.more || !r.after) break; after = r.after; }
  return kept; }
$('export').onclick = async () => { say('Reading…'); const [mine, taste, kept] = await Promise.all([ask('memory/mine'), ask('memory/taste'), keptAll()]); if (mine?.error && !kept.keys) { say(`Not exported: ${mine.error}`, true); return; }
  const file = { exported: new Date().toISOString(), mine: mine?.error ? null : mine, taste: taste?.error ? null : taste, kept: kept.keys ? kept : null }; const short = kept.keys ? kept.note || kept.error || '' : '';
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(file, null, 2)], { type: 'application/json' })); a.download = `stardust-memory-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); if (short) say(`Exported what Stardust could look at, as one file. ${short}`, true); else say('Exported: everything of yours, as one file.'); };
// Delete asks with a second click (within 4 s), as it does everywhere else. Then, when the person wrote things to sites through Stardust
// (memory/written: drafts and pages in a site's content, branches and pull requests in its code), it shows them and asks once more: remove
// those too (the background does, with the person's own tokens: writes.js removeWritten), delete only what Stardust holds, or cancel.
// Everything Stardust holds goes last (memory/forget { all }, asked again while it says there is more), since the list is read from it.
const el = (tag, text, css) => { const x = document.createElement(tag); if (text != null) x.textContent = text; if (css) x.style.cssText = css; return x; };
const n = (k, one, many = `${one}s`) => `${k} ${k === 1 ? one : many}`;
const KIND = { variant: 'a variant', 'new-page': 'a new page', version: 'a version of a page' };
function showWritten(list) { const box = $('writtenList'); box.replaceChildren();
  for (const s of list.sites) { box.appendChild(el('div', s.site, 'font-weight:600;margin-top:6px')); const lines = [...s.documents.map((d) => `${d.path} (${KIND[d.kind] || 'a page'})`), ...s.branches.map((b) => `the branch ${b.branch}${b.pr ? ', with its pull request' : ''}`)];
    for (const t of lines.slice(0, 40)) box.appendChild(el('div', t, 'overflow:hidden;text-overflow:ellipsis;white-space:nowrap')); if (lines.length > 40) box.appendChild(el('div', `and ${lines.length - 40} more`, 'color:#6e6e73')); }
  $('written').style.display = ''; }
// what was removed on the sites and what was left there, in words
function sitesSaid(r) { const out = []; for (const s of r.sites || []) { const docs = s.documents.filter((d) => d.removed).length; const brs = s.branches.filter((b) => b.removed); const pulls = brs.reduce((a, b) => a + (b.pulls || 0), 0);
    const did = [docs ? n(docs, 'document') : '', brs.length ? n(brs.length, 'branch', 'branches') : '', pulls ? `${n(pulls, 'pull request')} closed` : ''].filter(Boolean);
    out.push({ site: s.site, text: did.length ? `removed ${did.join(', ')}` : 'nothing removed', left: [...s.documents.filter((d) => d.left).map((d) => `${d.path}: ${d.left}`), ...s.branches.filter((b) => b.left).map((b) => `${b.branch}: ${b.left}`)] }); } return out; }
function done(lines, bad) { const box = $('wipeDone'); box.replaceChildren(); for (const [t, css] of lines) box.appendChild(el('div', t, css || '')); box.style.display = lines.length ? '' : 'none'; if (bad != null) say(bad, true); }
// everything Stardust holds, deleted: asked again while the server says there is more; then signed out here too (the server ended the sessions).
// left: what the server said stays and what it could not look at (gate.js deleteLeft), shown under the counts. The first line says that
// everything is deleted only when nothing stays and everything was looked at; else what was deleted and what was not (gate.js staysSaid)
async function forgetAll() { const { board } = await chrome.storage.local.get('board'); let r = null; const sum = {}; const answers = [];
  for (let i = 0; i < 60; i += 1) { r = await ask('memory/forget', { all: true, ...(board ? { board } : {}) }); if (r?.error) return r; answers.push(r); for (const [k, v] of Object.entries(r.removed || {})) sum[k] = (sum[k] || 0) + Number(v || 0); if (!r.more) break; }
  if (r?.more) return { error: 'There was more to delete than one go takes: delete again.' }; chrome.runtime.sendMessage({ type: 'sl-options-auth', signin: false }).catch(() => {}); return { removed: sum, left: deleteLeft(answers) }; }
const heldSaid = (rm = {}) => { const parts = [[rm.threads, 'thread'], [rm.versions, 'list of versions', 'lists of versions'], [rm.sets, 'list of variant sets', 'lists of variant sets'], [rm.memory, 'row of memory', 'rows of memory'], [rm.uploads, 'upload'], [rm.captures, 'capture'], [rm.conversations, 'conversation of a run', 'conversations of runs'], [rm.sessions, 'sign-in'], [rm.browsers, 'browser']]
  .filter(([k]) => k > 0).map(([k, one, many]) => n(k, one, many)); return parts.length ? parts.join(', ') : 'nothing was kept'; };
let listShown = null;
const closeWritten = () => { $('written').style.display = 'none'; listShown = null; };
async function wipe({ sites }) { for (const b of ['wipeSites', 'wipeOnly', 'wipeCancel', 'wipe']) $(b).disabled = true; const lines = [];
  try { if (sites) { say('Removing what you wrote to sites…'); const r = await chrome.runtime.sendMessage({ type: 'sl-options-remove-written', shown: listShown }).catch((e) => ({ error: String(e?.message || e) }));
      if (r?.error) { done([], `Nothing was removed or deleted: ${r.error}`); return; }
      for (const s of sitesSaid(r)) { lines.push([`On ${s.site}: ${s.text}.`, 'font-weight:600;margin-top:6px']); for (const t of s.left) lines.push([`Left there: ${t}`, 'color:#d93025']); }
      // a sign-in or a token that is missing stops here, with nothing of Stardust's own deleted: the list is still there to try again
      if (r.needs?.length) { const why = [r.needs.includes('adobe') ? 'sign in again (Stardust keeps your Adobe sign-in only while the browser is open)' : '', r.needs.includes('github') ? 'give the extension your GitHub token' : ''].filter(Boolean).join(', and ');
        const again = await ask('memory/written'); if (Array.isArray(again?.sites) && again.sites.length) { listShown = again; showWritten(again); }
        done(lines, `Not everything could be removed on the sites: ${why}, then remove again; or delete only what Stardust holds. Nothing Stardust holds was deleted yet.`); return; } }
    say('Deleting what Stardust holds…'); const f = await forgetAll(); if (f.error) { done(lines, `Not deleted: ${f.error}`); return; }
    closeWritten(); lines.push([`In Stardust: ${heldSaid(f.removed)}, deleted. What is agreed for a site stays the site's.`, 'font-weight:600;margin-top:6px']);
    for (const t of f.left.stays) lines.push([t, 'color:#6e6e73']); for (const t of f.left.unseen) lines.push([t, 'color:#d93025']);
    done(lines); if (f.left.unseen.length) say('Not everything of yours could be looked at: what Stardust found is deleted, and what it did not look at is said below. You are signed out.', true);
    else say(f.left.stays.length ? staysSaid(f.left.stays, { sites }) : sites ? 'Everything of yours is deleted, and what you wrote to sites is removed as said below. You are signed out.' : 'Everything Stardust holds of you is deleted. You are signed out.'); }
  finally { for (const b of ['wipeSites', 'wipeOnly', 'wipeCancel', 'wipe']) $(b).disabled = false; } }
let sure = 0; let sureT = 0;
$('wipe').onclick = async () => { if (Date.now() - sure > 4000) { sure = Date.now(); $('wipe').textContent = 'Delete everything of yours: sure?'; clearTimeout(sureT); sureT = setTimeout(() => { sure = 0; $('wipe').textContent = 'Delete everything of yours'; }, 4000); return; }
  sure = 0; clearTimeout(sureT); $('wipe').textContent = 'Delete everything of yours'; done([]); say('Reading what you wrote to sites…'); const list = await ask('memory/written');
  // (a server from before this list existed, or one that cannot tell: what Stardust holds is deleted, as before)
  if (!Array.isArray(list?.sites) || !list.sites.length) { if (list?.error && /sign in/i.test(list.error)) { say(`Not deleted: ${list.error}`, true); return; } await wipe({ sites: false }); return; }
  listShown = list; showWritten(list); say('Nothing is deleted yet: say what goes.'); };
$('wipeSites').onclick = () => wipe({ sites: true }); $('wipeOnly').onclick = () => wipe({ sites: false }); $('wipeCancel').onclick = () => { closeWritten(); done([]); say('Nothing was deleted.'); };
chrome.storage.onChanged.addListener((ch, area) => { if (area === 'local' && ch.auth) yours(); }); yours();
const built = fetch(chrome.runtime.getURL('config.json')).then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
Promise.all([chrome.storage.sync.get(['api', 'model', 'effort']), built]).then(([{ api, model, effort }, cfg]) => { api = api || cfg.api || ''; $('api').value = api; if (api && !serverOf(api)) notServer(api); models(serverOf(api), model || '', effort || ''); auth(serverOf(api)); });
for (const pl of plugins) pl.options?.($('plugins'));
// "The new interface" (docs/NEXT.md): only in a build made with its switch (build.mjs --ui); the choice is kept as soon as it is ticked
built.then(async (cfg) => { if (!cfg.ui) return; $('ui').checked = (await chrome.storage.sync.get('ui')).ui === 'next'; $('uiRow').style.display = 'flex'; });
$('ui').onchange = () => ($('ui').checked ? chrome.storage.sync.set({ ui: 'next' }) : chrome.storage.sync.remove('ui'));
// Site access (access.js): what is granted beyond the hosts the extension holds from the start, each with Remove; Edge Delivery sites given
// with one button when they are not; any other site by its address. Chrome is asked in the click itself
const access = createAccess({ fixed: chrome.runtime.getManifest().host_permissions || [] });
const pill = 'padding:2px 10px;border-radius:999px;border:1px solid #c7c7cc;background:#fff;font:inherit';
async function siteAccess(said = '') { const list = await access.list(); const box = $('granted'); box.replaceChildren(); $('grantSay').textContent = said;
  const row = (name, says, label, act) => { const d = document.createElement('div'); d.style.cssText = 'display:flex;gap:8px;align-items:baseline;margin:3px 0'; const t = document.createElement('span'); t.style.flex = '1'; t.textContent = name;
    if (says) { const s = document.createElement('span'); s.style.color = '#6e6e73'; s.textContent = ` ${says}`; t.append(s); } const b = document.createElement('button'); b.style.cssText = pill; b.textContent = label; b.onclick = act; d.append(t, b); box.append(d); };
  if (!list.some((g) => g.key === 'edge' || g.every)) row('Edge Delivery sites', 'not given', 'Give access', () => { chrome.permissions.request({ origins: EDGE }).then(async (ok) => { if (ok) await access.forget('edge'); siteAccess(ok ? '' : 'Chrome did not give it (it may be forbidden here).'); }, () => siteAccess('Chrome did not give it (it may be forbidden here).')); });
  for (const g of list) row(g.name, g.says, 'Remove', async () => { await access.remove(g.origins); siteAccess(); });
  if (!list.length) { const p = document.createElement('p'); p.style.cssText = 'color:#6e6e73;margin:4px 0'; p.textContent = 'No other site yet.'; box.append(p); } }
$('grantAdd').onclick = () => { const g = grantOf($('grant').value.trim()); if (!g) { $('grantSay').textContent = 'An address, as in https://www.example.com'; return; }
  chrome.permissions.request({ origins: g.origins }).then(async (ok) => { if (ok) { await access.forget(g.key); $('grant').value = ''; } siteAccess(ok ? '' : 'Chrome did not give it (it may be forbidden here).'); }, () => siteAccess('Chrome did not give it (it may be forbidden here).')); };
chrome.permissions.onAdded.addListener(() => siteAccess()); chrome.permissions.onRemoved.addListener(() => siteAccess()); siteAccess();
// looking at pages (see.js): Chrome's screenshot permission, which the extension only may ask for, given or taken back here; and whether
// pictures are always taken with it
async function seeing() { const has = await chrome.permissions.contains({ permissions: ['debugger'] }).catch(() => false); const { seeExact } = await chrome.storage.local.get('seeExact');
  $('seeLeave').textContent = has ? 'Stop using background tabs' : 'Allow background tabs'; $('seeSay').textContent = has ? 'Allowed: a page the hidden frames cannot show is looked at in a background tab.' : 'Not allowed: such a page is looked at on your screen, the tab kept in front.';
  $('seeExact').checked = has && !!seeExact; $('seeExact').disabled = !has; }
$('seeLeave').onclick = async () => { const has = await chrome.permissions.contains({ permissions: ['debugger'] }).catch(() => false);
  if (has) { await chrome.permissions.remove({ permissions: ['debugger'] }).catch(() => {}); await chrome.storage.local.set({ seeAsked: 'no' }); await chrome.storage.local.remove('seeExact'); }
  else { const ok = await chrome.permissions.request({ permissions: ['debugger'] }).catch(() => false); if (ok) await chrome.storage.local.remove('seeAsked'); else { await seeing(); $('seeSay').textContent = 'Chrome did not give the permission (it may be forbidden here).'; return; } }
  seeing(); };
$('seeExact').onchange = async () => { if ($('seeExact').checked) await chrome.storage.local.set({ seeExact: true }); else await chrome.storage.local.remove('seeExact'); };
seeing();
$('api').onchange = () => { const api = serverOf($('api').value); if (!api) notServer($('api').value); else if ($('ok').textContent === NOT_A_SERVER) $('ok').textContent = ''; models(api, $('model').value, $('effort').value); auth(api); yours(); };
$('save').onclick = async () => { const api = serverOf($('api').value); const model = $('model').value; const effort = $('effort').value; const board = $('board').value.trim();
  if (!api) { notServer($('api').value); $('api').focus(); return; }
  // (a server other than the one this build was made for is a host to ask Chrome for, in this click)
  let origin = ''; try { origin = new URL(api).origin; } catch { origin = ''; } const held = (chrome.runtime.getManifest().host_permissions || []).some((p) => p === '<all_urls>' || p === `${origin}/*`);
  if (origin && !held && !(await chrome.permissions.request({ origins: [`${origin}/*`] }).catch(() => false))) { $('ok').style.color = '#d93025'; $('ok').textContent = 'Chrome did not give Stardust this server'; return; }
  if (board && !/^[a-z0-9_-]{4,40}$/i.test(board)) { $('ok').style.color = '#d93025'; $('ok').textContent = 'That is not a board id'; return; }
  await chrome.storage.sync.set({ api, model, effort }); await chrome.storage.sync.remove('code'); if (board) await chrome.storage.local.set({ board }); $('ok').style.color = '#34a853'; $('ok').textContent = 'Saved'; auth(api); };
