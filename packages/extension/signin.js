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
// Stardust — the server a sign-in is for (the background makes one of these; the options page and the usage data key's page read the
// server's address by the same rule, serverOf).
//  - A server's address is https; http only on this computer (127.0.0.1, localhost). Anything else reads as no server set.
//  - Sign in: the server's sign-in website is opened with this extension's id, a nonce and the server's address (?ext=…&state=…&api=…). The
//    website answers with the token, the nonce and the server it signed the person in for ({ type: 'sl-signin', token, state, api }). The
//    token is posted to that server, and only when it is the one that was asked for; the session it answers is kept with it.
//  - What the person holds goes with a request only to the server the sign-in was for. One question, asked wherever one of them is put on
//    a request, about the address that request goes to: session(api) for the session, adobe(api) for the Adobe token kept with it, and
//    own(api) for what the person gave the extension themselves (the GitHub token, the usage data keys). With another server in the
//    options none of them is for it: the person signs in again for that one. A server on this computer that asks for no sign-in is the
//    person's own.
const HERE = ['127.0.0.1', 'localhost'];
const parsed = (address) => { try { return new URL(String(address)); } catch { return null; } };
// a server on this computer, over http
export const local = (address) => { const u = parsed(address); return !!u && u.protocol === 'http:' && HERE.includes(u.hostname); };
// a server's address as it is kept and used (without its last slash), or '' when it is not one: https, or http on this computer, with no
// user, ? or # in it
export function serverOf(address) { const s = String(address ?? '').trim().replace(/\/$/, ''); const u = parsed(s); if (!u || u.username || u.password || u.search || u.hash) return '';
  return u.protocol === 'https:' || local(s) ? s : ''; }
export const NOT_A_SERVER = 'A Stardust server\'s address starts with https:// (http:// only for one on this computer: 127.0.0.1 or localhost)';
const ADOBE = 'adobe'; // (as writes.js reads it)

// api: Chrome's (storage, tabs, runtime); apiBase(): the server the options name now; tell(a): every tab is told who is signed in
export function createSignin({ api: c = chrome, apiBase, fetch: get = (...a) => fetch(...a), now = () => Date.now(), hex, tell = () => {} }) {
  // what the server asks of the people who use it (kept for the session, per server)
  async function config(api) { api = serverOf(api || (await apiBase())); if (!api) return null; const k = `authcfg:${api}`; const { [k]: had } = await c.storage.session.get(k); if (had) return had;
    const r = await get(`${api}/api/auth/config`, { credentials: 'omit', cache: 'no-store' }).then((x) => (x.ok ? x.json() : null)).catch(() => null);
    const signIn = typeof r?.signIn === 'string' && /^https:\/\//.test(r.signIn) ? r.signIn.replace(/\/$/, '') : null; const cfg = { required: !!r?.required, signIn };
    if (r) await c.storage.session.set({ [k]: cfg }); return cfg; }
  // a session is ended at the server it was made with
  const end = (a) => { if (a?.session && serverOf(a.api)) get(`${a.api}/api/auth/logout`, { method: 'POST', credentials: 'omit', headers: { 'x-sl-session': a.session } }).catch(() => {}); };
  // The session, when `api` is the server the sign-in was for (with none given: the server the options name now), until shortly before it ends
  // (a session whose Adobe token is gone, the browser having been closed since the sign-in, counts as signed out: the token is what proves to the
  // server that the person can read a site, and what their saves are written with; without it their shared work would only seem to be gone.
  // The session is ended at the server, every tab is told, and one click signs in again)
  async function session(api) { if (api === undefined) api = await apiBase(); const { auth: a } = await c.storage.local.get('auth'); if (!a?.session || !api || a.api !== api || !(a.exp > now() + 60e3)) return null;
    const { [ADOBE]: t } = await c.storage.session.get(ADOBE); if (t?.token && t.api === a.api) return a;
    await c.storage.local.remove('auth'); end(a); tell(null); return null; }
  // the Adobe token kept with that session, for a request to the server the sign-in was for
  async function adobe(api) { const a = await session(api); if (!a) return null; const { [ADOBE]: t } = await c.storage.session.get(ADOBE);
    return t?.token && t.api === a.api && Number(t.exp) > now() + 60e3 ? String(t.token) : null; }
  // whether what the person gave the extension themselves (a GitHub token, usage data keys) may be used with `api`: the server the sign-in
  // was for; or one on this computer that asks for no sign-in
  async function own(api) { if (!api) return false; if (await session(api)) return true; return local(api) && !(await config(api))?.required; }
  // Sign in: the server's sign-in website, told which extension asks, its nonce and the server the sign-in is for (kept with the nonce)
  async function start(fromTab) { const api = await apiBase(); const cfg = api ? await config(api) : null; if (!cfg?.signIn) return; const state = hex(16);
    await c.storage.session.set({ signin: { state, api, tab: fromTab ?? null, at: now() } });
    await c.tabs.create({ url: `${cfg.signIn}/?${new URLSearchParams({ ext: c.runtime.id, state, api })}`, ...(fromTab != null ? { openerTabId: fromTab } : {}) }); }
  // The website's answer: taken from the sign-in website of the server that was asked for (only that origin; the manifest's
  // externally_connectable must name it), with the nonce, once, and only when it names that same server. The token is traded there for a
  // session, kept with the server. → { reply (for the website), done, tab (the one the sign-in was started from) }
  async function finish(m, sender) { const { signin } = await c.storage.session.get('signin'); const asked = serverOf(signin?.api);
    const cfg = await config(asked || undefined); if (!cfg?.signIn || sender?.origin !== new URL(cfg.signIn).origin) return { reply: { error: 'Not the sign-in website of this Stardust server.' } };
    if (!signin || m?.state !== signin.state || now() - signin.at > 15 * 60e3) return { reply: { error: 'This sign-in was not started from the Stardust toolbar.' } };
    await c.storage.session.remove('signin');
    // (a website that names no server at all is one from before it was told which: the person reads that, not a riddle)
    if (m?.api == null) return { reply: { error: 'The sign-in website did not sign you in for the Stardust server this extension asked for: it names no server at all, so it is older than this extension. Nothing was sent. The website needs its update first; then sign in again.' } };
    if (!asked || m.api !== asked) return { reply: { error: 'The sign-in website did not sign you in for the Stardust server this extension asked for. Click Sign in on the Stardust toolbar again.' } };
    const token = String(m.token || '');
    const r = await get(`${asked}/api/auth/session`, { method: 'POST', credentials: 'omit', redirect: 'error', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token }) }).then((x) => x.json()).catch(() => ({ error: 'Stardust could not be reached.' }));
    if (!r.session) return { reply: { error: r.error || 'Stardust could not sign you in.' } };
    // (the token first: a session is one only with its token, session above)
    const a = { session: r.session, name: r.name, first: r.first, email: r.email, exp: r.exp, api: asked }; await c.storage.session.set({ [ADOBE]: { token, api: asked, exp: r.exp } });
    await c.storage.local.set({ auth: a }); tell(a); return { reply: { name: r.name, email: r.email }, done: true, tab: signin.tab }; }
  // the Adobe token goes with its session
  const drop = () => Promise.resolve(c.storage.session.remove(ADOBE)).catch(() => {});
  async function signOut() { const { auth: a } = await c.storage.local.get('auth'); await c.storage.local.remove('auth'); await drop(); end(a); tell(null); }
  return { config, session, adobe, own, start, finish, signOut, drop };
}
