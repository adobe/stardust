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
import { siteLabel } from './gate.js';
const $ = (id) => document.getElementById(id);
const clean = (v) => String(v || '').trim().replace(/\/$/, '');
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
async function ask(route, body = {}) { const { auth: a } = await chrome.storage.local.get('auth'); if (!a?.session || !(a.exp > Date.now())) return { error: 'Sign in first.' };
  try { const r = await fetch(`${a.api}/api/${route}`, { method: 'POST', credentials: 'omit', cache: 'no-store', headers: { 'content-type': 'application/json', 'x-sl-session': a.session }, body: JSON.stringify(body) });
    return await r.json().catch(() => ({ error: `HTTP ${r.status}` })); } catch { return { error: 'Stardust could not be reached.' }; } }
async function yours() { const cfg = await chrome.runtime.sendMessage({ type: 'sl-options-authcfg', api: clean($('api').value) }).catch(() => null); const { auth: a } = await chrome.storage.local.get('auth');
  $('yours').style.display = cfg?.required || a?.session ? '' : 'none'; if (location.hash === '#yours' && $('yours').style.display !== 'none') $('yours').scrollIntoView(); }
$('export').onclick = async () => { say('Reading…'); const [mine, taste] = await Promise.all([ask('memory/mine'), ask('memory/taste')]); if (mine?.error) { say(`Not exported: ${mine.error}`, true); return; }
  const file = { exported: new Date().toISOString(), mine, taste: taste?.error ? null : taste };
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(file, null, 2)], { type: 'application/json' })); a.download = `stardust-memory-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); say('Exported: everything of yours, as one file.'); };
// Delete asks with a second click (within 4 s), as it does everywhere else
let sure = 0; let sureT = 0;
$('wipe').onclick = async () => { if (Date.now() - sure > 4000) { sure = Date.now(); $('wipe').textContent = 'Delete everything of yours: sure?'; clearTimeout(sureT); sureT = setTimeout(() => { sure = 0; $('wipe').textContent = 'Delete everything of yours'; }, 4000); return; }
  sure = 0; clearTimeout(sureT); $('wipe').textContent = 'Delete everything of yours'; say('Deleting…'); const r = await ask('memory/forget', { all: true });
  say(r?.error ? `Not deleted: ${r.error}` : 'Everything of yours is deleted. What is agreed for a site stays the site\'s.', !!r?.error); };
chrome.storage.onChanged.addListener((ch, area) => { if (area === 'local' && ch.auth) yours(); }); yours();
const built = fetch(chrome.runtime.getURL('config.json')).then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
Promise.all([chrome.storage.sync.get(['api', 'model', 'effort']), built]).then(([{ api, model, effort }, cfg]) => { api = api || cfg.api || ''; $('api').value = api; models(clean(api), model || '', effort || ''); auth(clean(api)); });
for (const pl of plugins) pl.options?.($('plugins'));
$('api').onchange = () => { const api = clean($('api').value); models(api, $('model').value, $('effort').value); auth(api); yours(); };
$('save').onclick = async () => { const api = clean($('api').value); const model = $('model').value; const effort = $('effort').value; const board = $('board').value.trim();
  if (!/^https?:\/\/[^\s/]+/.test(api)) { $('ok').style.color = '#d93025'; $('ok').textContent = 'Set the Stardust server first (http… or https…)'; $('api').focus(); return; }
  if (board && !/^[a-z0-9_-]{4,40}$/i.test(board)) { $('ok').style.color = '#d93025'; $('ok').textContent = 'That is not a board id'; return; }
  await chrome.storage.sync.set({ api, model, effort }); await chrome.storage.sync.remove('code'); if (board) await chrome.storage.local.set({ board }); $('ok').style.color = '#34a853'; $('ok').textContent = 'Saved'; auth(api); };
