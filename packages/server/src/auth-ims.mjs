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
// Sign-in with Adobe IMS, for a deployment that runs a sign-in website of its own (packages/server/src/auth.mjs has the auth interface).
// The sign-in website, on an origin the IMS client allows and that runs nothing else, gets the person's IMS access token and hands it to
// this API (POST auth/session), which reads the profile from IMS, keeps the token server-side and answers with a Stardust session: the only
// thing the page or the extension ever holds (x-sl-session). A stolen session reaches this Stardust alone, never the person's account
// elsewhere. Sessions end with the token. On a local server the host may also pass the developer's own IMS token (req.devToken).
//   imsAuth({ signIn, label?, message?, profileUrl? })
//     signIn      the sign-in website's address (required: the overlay and the extension send people there; GET /api/auth/config)
//     label       the sign-in button's words (default "Sign in")
//     message     the API's answer to a request without a person (401)
//     profileUrl  the IMS profile endpoint (default: production IMS)
//     streams     routes an EventSource reads (it cannot send headers): they may name the session in the address (?sls=); none by default
export const IMS_PROFILE = 'https://ims-na1.adobelogin.com/ims/profile/v1';
// the person behind a token, read from IMS: { profile } | { error, status }
export async function imsProfile(token, profileUrl = IMS_PROFILE) {
  if (typeof token !== 'string' || !token || token.length > 10000) return { error: 'Sign in to use Stardust.', status: 401 };
  try { const r = await fetch(profileUrl, { headers: { authorization: `Bearer ${token}` } }); if (r.status === 401 || r.status === 403) return { error: 'Your sign-in has expired: sign in again.', status: 401 };
    if (!r.ok) throw new Error(`IMS ${r.status}`); return { profile: await r.json() }; } catch { return { error: 'Could not check your sign-in: try again.', status: 503 }; } }
const SID = /^as_[a-f0-9]{48}$/;
const key = (sid) => `authsess:${sid}`;
// an IMS access token's end (its payload carries created_at and expires_in, in ms)
export const tokenEnd = (t) => { try { const c = JSON.parse(atob(String(t).split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))); const end = Number(c.created_at) + Number(c.expires_in); return Number.isFinite(end) && end > 0 ? end : null; } catch { return null; } };
export async function createSession(ctx, token, { profileUrl = IMS_PROFILE } = {}) {
  const p = await imsProfile(token, profileUrl); if (p.error) return p; const pr = p.profile || {};
  const email = String(pr.email || '').trim().toLowerCase(); if (!email || pr.emailVerified === false || pr.emailVerified === 'false') return { error: 'This account has no verified email.', status: 403 };
  const exp = Math.min(tokenEnd(token) || Date.now() + 20 * 3600e3, Date.now() + 24 * 3600e3); if (exp - Date.now() < 5 * 60e3) return { error: 'Your sign-in has expired: sign in again.', status: 401 };
  const sid = `as_${Array.from(crypto.getRandomValues(new Uint8Array(24)), (b) => b.toString(16).padStart(2, '0')).join('')}`;
  const name = String(pr.displayName || [pr.first_name, pr.last_name].filter(Boolean).join(' ') || email).slice(0, 120); const first = String(pr.first_name || name.split(/\s+/)[0] || '').slice(0, 60);
  await ctx.store.put(key(sid), { token, email, name, first, userId: String(pr.userId || '').slice(0, 80), exp, at: new Date().toISOString() }, { ttl: Math.ceil((exp - Date.now()) / 1000) });
  return { session: sid, name, first, email, exp }; }
export async function sessionOf(ctx, sid) { if (typeof sid !== 'string' || !SID.test(sid)) return null; const s = await ctx.store.get(key(sid)); return s?.token && s.exp > Date.now() + 60e3 ? s : null; }
export async function endSession(ctx, sid) { if (typeof sid === 'string' && SID.test(sid)) await ctx.store.put(key(sid), null, { ttl: 60 }); }

// every session of a person, ended (for a person who deletes everything of theirs): the number. Needs a store that lists its keys
export async function endSessionsOf(ctx, user) { const store = ctx.store; if (typeof store?.list !== 'function' || !user) return 0; let n = 0; const id = String(user.userId || ''); const email = String(user.email || '').toLowerCase();
  for (const k of await store.list('authsess:')) { const s = await store.get(k).catch(() => null); if (!s || typeof s !== 'object') continue; if (!(id ? s.userId === id : email && s.email === email)) continue;
    if (typeof store.delete === 'function') await store.delete(k); else await store.put(k, null, { ttl: 60 }); n += 1; } return n; }

export function imsAuth({ signIn, label = 'Sign in', message = 'Sign in to use Stardust.', profileUrl = IMS_PROFILE, streams = [] } = {}) {
  if (!signIn) throw new Error('imsAuth needs signIn: the address of your sign-in website');
  const devUsers = new Map(); // the developer's token, read from IMS once per server run and token
  return {
    config: (ctx) => ({ required: true, signIn: ctx?.env?.SL_SIGNIN || signIn, label }),
    message,
    async route(req, ctx) { const { route, method, body = {}, sessionId } = req;
      if (route === 'auth/session' && method === 'POST') { const r = await createSession(ctx, body.token, { profileUrl }); return r.error ? { status: r.status, body: { error: r.error } } : { status: 200, body: r }; }
      if (route === 'auth/me') { const s = await sessionOf(ctx, sessionId); return s ? { status: 200, body: { name: s.name, first: s.first, email: s.email, exp: s.exp } } : { status: 401, body: { error: 'signed out' } }; }
      if (route === 'auth/logout') { await endSession(ctx, sessionId); return { status: 200, body: { ok: true } }; }
      return null; },
    forget: (ctx, user) => endSessionsOf(ctx, user),
    async user(ctx, req) {
      // an EventSource cannot send headers: the streams named at setup may carry the session in the address instead (?sls=)
      const sid = req.sessionId || (streams.includes(req.route) ? req.query?.sls : null);
      const s = sid ? await sessionOf(ctx, sid) : null; if (s) return { email: s.email, name: s.name, first: s.first, userId: s.userId, token: s.token, via: 'session' };
      if (!req.devToken) return null; if (devUsers.has(req.devToken)) return devUsers.get(req.devToken);
      const p = await imsProfile(req.devToken, profileUrl); if (p.error) return null; const pr = p.profile || {};
      const u = { email: String(pr.email || '').toLowerCase(), name: pr.displayName || pr.email, first: pr.first_name || '', userId: pr.userId || '', token: req.devToken, via: 'dev' }; devUsers.set(req.devToken, u); return u; },
  };
}
