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
// Stardust — the usage data key's own page (key.html#<tab>): a window of the extension, opened by the background when the overlay asks for
// a page's usage data key. The site's page cannot read it, type in it or click it. Here the person says where the page's data comes from
// ("Data from": the production domain and path a copy stands for) and gives the site's key, which is checked with Optel and kept in this
// browser (keys.js); ticking "Share with everyone on this site" sends the server a copy (optel/key, with the session), which it reads with
// itself. The tab is told when it is done, so its overlay reads again.
import * as shared from './shared/shared.mjs';
import { createKeys, DOMAIN, KEY, PATH, liveOf, notLive } from './keys.js';
import { createSignin, serverOf } from './signin.js';

const O = shared.optel; const $ = (id) => document.getElementById(id);
const keys = createKeys({ storage: chrome.storage, siteKey: shared.edsUrl.siteKey, normalizePath: O.normalizePath });
const tabId = Number(location.hash.slice(1)); const built = await fetch(chrome.runtime.getURL('config.json')).then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
const api = serverOf((await chrome.storage.sync.get('api')).api || built.api);
// the server, asked from here with its session (the background never forwards these two for a page). The session, and a copy of a key, go
// only to the server the sign-in was for (signin.js: session, own)
const signin = createSignin({ apiBase: async () => api });
async function ask(route, body) { const on = !!api && (await signin.session(api));
  try { const r = await fetch(`${api}/api/${route}`, { method: 'POST', credentials: 'omit', cache: 'no-store', headers: { 'content-type': 'application/json', ...(on ? { 'x-sl-session': on.session } : {}) }, body: JSON.stringify(body) });
    return await r.json().catch(() => ({ error: `HTTP ${r.status}` })); } catch { return { error: 'Stardust could not be reached.' }; } }
// a key is that domain's when Optel answers one hourly file with it (403: not)
async function keyWorks(domain, key) { const ep = String(built.optelEndpoint || O.BUNDLER).replace(/\/$/, ''); const d = new Date(Date.now() - 2 * 3600e3);
  const r = await fetch(O.bundleUrl({ domain, domainKey: key, date: d, granularity: 'hour', endpoint: ep }), { credentials: 'omit' }).catch(() => null); if (!r) throw new Error('The usage data service could not be reached.'); return r.status !== 403 && r.status !== 401; }
const say = (t) => { $('err').textContent = t || ''; };
const shut = async () => { const t = await chrome.tabs.getCurrent().catch(() => null); if (t?.id != null) await chrome.tabs.remove(t.id).catch(() => window.close()); else window.close(); };
const done = async (what) => { await chrome.tabs.sendMessage(tabId, { __slKey: what }).catch(() => {}); await shut(); };
// (Cancel and Escape tell the tab too, so its overlay stops waiting; a window closed by its own button says nothing)
$('no').onclick = () => done({ cancelled: true }); addEventListener('keydown', (e) => { if (e.key === 'Escape') done({ cancelled: true }); });

const tab = Number.isInteger(tabId) ? await chrome.tabs.get(tabId).catch(() => null) : null; const url = /^https?:/.test(tab?.url || '') ? tab.url.split('#')[0] : null;
if (!url || !api) { $('lead').textContent = url ? 'Set the Stardust server in the extension\'s options first.' : 'The page this was opened for is gone: close this window and ask again from the page.'; }
else {
  const site = shared.edsUrl.siteKey(url); $('site').textContent = site?.startsWith('eds:') ? site.slice(4) : new URL(url).host;
  // where the page's data comes from, as the server says it (its own profiles first, else what is kept here), and whether it holds a copy
  const kept = await keys.fromOf(url).catch(() => null); const a = await ask('optel/access', { url, ...(kept ? { from: kept } : {}) });
  if (a?.error || !a?.domain) { $('lead').textContent = a?.error || 'Stardust did not say where this page\'s data comes from.'; }
  else {
    // (a page the server's own profiles map elsewhere: that is where it reads, whatever is typed here)
    const fixed = !!a.mapped && !(kept && kept.domain === a.domain && kept.path === a.path); const here = new URL(url).hostname.toLowerCase();
    // (a preview or a copy has no visitors of its own: the live site is asked for, never filled in with an address no key opens)
    const copy = !fixed && !a.shared && a.domain === here && notLive(here); $('domain').value = copy ? '' : a.domain; $('path').value = a.path; $('domain').disabled = $('path').disabled = fixed;
    if (copy) { $('fromName').textContent = 'Which live site is this page from?'; $('fromHint').textContent = ''; }
    $('fromSay').textContent = fixed ? 'Set by this Stardust server for this page.' : copy ? 'Visitors do not come to this address, so its data is under the live site\'s domain.' : 'Leave them as they are for a site that reads its own data.';
    const state = async () => { const d = liveOf($('domain').value).domain; const has = DOMAIN.test(d) ? await keys.keyOf(d) : null;
      $('keySay').textContent = has ? `A key for ${d} is kept in this browser: leave this empty to keep it.` : a.shared && d === a.domain ? 'The Stardust server holds a copy shared for this site, and reads with it. A key given here is kept in this browser and read with here.' : '';
      $('drop').style.display = has ? '' : 'none'; $('share').checked = !!a.shared && d === a.domain; };
    // an address pasted whole: its domain here, its path below
    const whole = () => { const l = liveOf($('domain').value); if (!DOMAIN.test(l.domain)) return; $('domain').value = l.domain; if (l.path) $('path').value = O.normalizePath(l.path).replace(/\.html$/, ''); };
    $('domain').onchange = async () => { whole(); await state(); };
    $('domain').oninput = () => { say(''); state(); }; $('path').oninput = $('key').oninput = () => say(''); await state(); $('form').style.display = '';
    $('drop').onclick = async () => { const d = $('domain').value.trim().toLowerCase(); await keys.dropKey(d); if (a.shared && d === a.domain && !$('share').checked) await ask('optel/key', { url, domain: d, off: true }); done({ domain: d, removed: true }); };
    let busy = false;
    $('yes').onclick = async () => { if (busy) return; say(''); whole(); const domain = $('domain').value.trim().toLowerCase(); const path = O.normalizePath($('path').value.trim() || '/').replace(/\.html$/, ''); const key = $('key').value.trim();
      if (!DOMAIN.test(domain)) return say('Say the live site\'s domain, like www.example.com.'); if (!PATH.test(path)) return say('Say this page\'s path on that domain, like /pricing.');
      const had = await keys.keyOf(domain); if (!key && !had && !(a.shared && domain === a.domain)) return say('Paste the site\'s usage data key.'); if (key && !KEY.test(key)) return say('That does not look like a usage data key.');
      busy = true; $('yes').disabled = true;
      try { if (key && !(await keyWorks(domain, key))) throw new Error(notLive(domain) ? `This key does not open ${domain}. Give the live site\'s domain, like www.example.com.` : `This key does not open ${domain}. Check the domain: a key opens one site only, and www.example.com and example.com can differ.`);
        if (key) await keys.setKey(domain, key); const from = fixed ? null : await keys.setFrom(url, { domain, path });
        // shared: the server gets a copy (checked there again); no longer shared: it lets this site's go
        const use = key || had;
        if ($('share').checked && use) { if (!(await signin.own(api))) throw new Error('Kept in this browser, not shared: sign in to this Stardust server first.'); const r = await ask('optel/key', { url, domain, key: use, ...(from ? { from } : {}) }); if (r?.error) throw new Error(`Kept in this browser, not shared: ${r.error}`); }
        else if (!$('share').checked && a.shared && domain === a.domain) { const r = await ask('optel/key', { url, domain, off: true }); if (r?.error) throw new Error(`Kept in this browser; the server's copy stays: ${r.error}`); }
        done({ domain }); }
      catch (e) { say(String(e?.message || e)); busy = false; $('yes').disabled = false; } };
    setTimeout(() => $(copy ? 'domain' : 'key').focus(), 50);
  }
}
