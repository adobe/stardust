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
const built = fetch(chrome.runtime.getURL('config.json')).then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
Promise.all([chrome.storage.sync.get(['api', 'model', 'effort']), built]).then(([{ api, model, effort }, cfg]) => { api = api || cfg.api || ''; $('api').value = api; models(clean(api), model || '', effort || ''); auth(clean(api)); });
for (const pl of plugins) pl.options?.($('plugins'));
$('api').onchange = () => { const api = clean($('api').value); models(api, $('model').value, $('effort').value); auth(api); };
$('save').onclick = async () => { const api = clean($('api').value); const model = $('model').value; const effort = $('effort').value; const board = $('board').value.trim();
  if (!/^https?:\/\/[^\s/]+/.test(api)) { $('ok').style.color = '#d93025'; $('ok').textContent = 'Set the Stardust server first (http… or https…)'; $('api').focus(); return; }
  if (board && !/^[a-z0-9_-]{4,40}$/i.test(board)) { $('ok').style.color = '#d93025'; $('ok').textContent = 'That is not a board id'; return; }
  await chrome.storage.sync.set({ api, model, effort }); await chrome.storage.sync.remove('code'); if (board) await chrome.storage.local.set({ board }); $('ok').style.color = '#34a853'; $('ok').textContent = 'Saved'; auth(api); };
