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
// this API (POST auth/session), which reads the profile from IMS and answers with a Stardust session: the only thing the page ever holds
// (x-sl-session). The session record says who (id, email, name) and when it ends, never the token: the server keeps no IMS token. A stolen
// session reaches this Stardust alone, never the person's account elsewhere. Sessions end when the token they were made with would.
// What the server does as the person elsewhere (a write to their site) needs their token with that request: the extension's background,
// which keeps it for the browser session, adds it (x-sl-adobe-token → req.adobeToken) on the calls that name it; the handler takes it for
// that one request only when it is the session's own person's (requestToken), and nothing stores or logs it.
// On a local server the host may also pass the developer's own IMS token (req.devToken).
//   imsAuth({ signIn, label?, message?, profileUrl? })
//     signIn      the sign-in website's address (required: the overlay and the extension send people there; GET /api/auth/config)
//     label       the sign-in button's words (default "Sign in")
//     message     the API's answer to a request without a person (401)
//     profileUrl  the IMS profile endpoint (default: production IMS)
//     streams     routes an EventSource reads (it cannot send headers): they may name the session in the address (?sls=); none by default
//     allow       who may sign in: (profile, { token, ctx }) => true | false | { error, status } (it could not be checked). Checked when a
//                 session is made, after IMS has said who the token is, and for the developer's own token; none: any verified account
//     denied      the answer to someone the rule refuses (403)
//     clients     the IMS clients whose tokens are taken: client ids in an array, or a string split at commas and white space (default:
//                 SL_IMS_CLIENTS in the environment). Held when a session is made, after IMS has answered for the token, for a token handed
//                 with one request, and for the developer's own token; none: a token of any client (clientList)
// allowList(entries) makes such a rule from a list: an email address, a domain (@example.com), or an IMS organisation (org:<id>@AdobeOrg).
export const IMS_PROFILE = 'https://ims-na1.adobelogin.com/ims/profile/v1';
// the person behind a token, read from IMS: { profile } | { error, status }
export async function imsProfile(token, profileUrl = IMS_PROFILE) {
  if (typeof token !== 'string' || !token || token.length > 10000) return { error: 'Sign in to use Stardust.', status: 401 };
  try { const r = await fetch(profileUrl, { headers: { authorization: `Bearer ${token}` } }); if (r.status === 401 || r.status === 403) return { error: 'Your sign-in has expired: sign in again.', status: 401 };
    if (!r.ok) throw new Error(`IMS ${r.status}`); return { profile: await r.json() }; } catch { return { error: 'Could not check your sign-in: try again.', status: 503 }; } }
// A sign-in limited to a list (the rule imsAuth's `allow` takes). An entry is an email address, a domain (@example.com) or an IMS organisation
// (org:<id>@AdobeOrg): the account is that organisation's own (the profile's ownerOrg), or the person belongs to it (IMS's list of their
// organisations, read with their token only when an organisation is on the list and ownerOrg is not it). A string of entries is split at
// commas and white space. No entry: null (no rule, anyone with a verified email).
export const IMS_ORGS = 'https://ims-na1.adobelogin.com/ims/organizations/v6';
export const SIGNIN_DENIED = 'This Stardust is limited to the people on its list, and this account is not on it.';
export function allowList(entries, { orgsUrl = IMS_ORGS } = {}) {
  const list = (Array.isArray(entries) ? entries : String(entries || '').split(/[\s,]+/)).map((x) => String(x || '').trim()).filter(Boolean);
  const emails = new Set(), domains = new Set(), orgs = new Set();
  for (const e of list) { if (/^org:/i.test(e)) orgs.add(e.slice(4).trim().toLowerCase()); else if (e.startsWith('@')) domains.add(e.slice(1).toLowerCase()); else if (e.includes('@')) emails.add(e.toLowerCase()); }
  if (!emails.size && !domains.size && !orgs.size) return null;
  return async (profile, { token } = {}) => { const pr = profile || {}; const email = String(pr.email || '').trim().toLowerCase();
    if (email && (emails.has(email) || domains.has(email.slice(email.lastIndexOf('@') + 1)))) return true;
    if (!orgs.size) return false; if (orgs.has(String(pr.ownerOrg || '').toLowerCase())) return true;
    let r; try { r = await fetch(orgsUrl, { headers: { authorization: `Bearer ${token}` } }); } catch { return { error: 'Could not check your sign-in: try again.', status: 503 }; }
    if (r.status === 401 || r.status === 403) return false; if (!r.ok) return { error: 'Could not check your sign-in: try again.', status: 503 };
    let mine; try { mine = await r.json(); } catch { return { error: 'Could not check your sign-in: try again.', status: 503 }; }
    return (Array.isArray(mine) ? mine : []).some((o) => orgs.has(`${o?.orgRef?.ident || ''}@${o?.orgRef?.authSrc || ''}`.toLowerCase())); };
}
// the rule's answer for a person IMS has named: null when they may sign in, else the refusal
async function allowed(allow, denied, profile, token, ctx) { if (!allow) return null; let a; try { a = await allow(profile, { token, ctx }); } catch { a = { error: 'Could not check your sign-in: try again.', status: 503 }; }
  if (a === true) return null; if (a && typeof a === 'object' && typeof a.error === 'string' && a.error) return { error: a.error, status: Number.isInteger(a.status) ? a.status : 503 };
  return { error: typeof denied === 'function' ? denied(ctx) : denied, status: 403 }; }
const SID = /^as_[a-f0-9]{48}$/;
const key = (sid) => `authsess:${sid}`;
// an IMS access token's end (its payload carries created_at and expires_in, in ms)
export const tokenEnd = (t) => { try { const c = JSON.parse(atob(String(t).split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))); const end = Number(c.created_at) + Number(c.expires_in); return Number.isFinite(end) && end > 0 ? end : null; } catch { return null; } };
// the IMS environment an access token names as its issuer (its payload's `as`, e.g. ims-na1), or null. Read, not verified: it may choose which
// IMS to ask about the token (forwardedAuth's profileUrl), and that IMS still has to accept it; it proves nothing about who issued the token
export const tokenIssuer = (t) => { try { const c = JSON.parse(atob(String(t).split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))); return typeof c.as === 'string' && /^[A-Za-z0-9._-]{1,64}$/.test(c.as) ? c.as : null; } catch { return null; } };
// the IMS client an access token was issued to (its payload's client_id), or null. Read, not verified: it counts for a token IMS has answered
// for (its payload is then IMS's own), or for one that goes on to a service that checks it
export const tokenClient = (t) => { try { const c = JSON.parse(atob(String(t).split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))); return typeof c.client_id === 'string' && c.client_id ? c.client_id : null; } catch { return null; } };
// The IMS clients whose tokens a deployment takes (imsAuth's `clients`, else SL_IMS_CLIENTS in the environment; forwardedAuth has a list of its
// own): client ids in an array, or in a string split at commas and white space. Nothing given (undefined, null, ''): null, no list, and a token
// of any client is taken. Anything else is a list (a Set), and a token is taken only when its payload names a client on it. So a value that
// gives no client id (only separators, a name in quotes, neither a string nor an array) takes no token at all, and the server's log says so,
// once per setting: a slip in the value closes the deployment and says why, it never switches the list off
export const IMS_CLIENTS = 'SL_IMS_CLIENTS';
export const CLIENT_DENIED = 'That Adobe sign-in was made for another application: this Stardust does not take it.';
const CLIENT_ID = /^[A-Za-z0-9._-]{1,128}$/; const told = new Set();
export function clientList(given, name = IMS_CLIENTS) { if (given == null || given === '') return null;
  const all = (Array.isArray(given) ? given : typeof given === 'string' ? given.split(/[\s,]+/) : []).map((x) => (typeof x === 'string' ? x.trim() : '')).filter(Boolean); const ids = all.filter((x) => CLIENT_ID.test(x));
  if ((!ids.length || ids.length < all.length) && !told.has(name)) { told.add(name);
    console.warn(`[auth] ${name}: ${ids.length ? `${all.length - ids.length} of its entries are not IMS client ids and are left out` : 'it is set and names no IMS client, so every Adobe token is refused until it names one or is emptied'}`); }
  return new Set(ids); }
// whether such a list refuses a token: its payload names a client that is not on it, or none
export const clientDenied = (given, token, name) => { const list = clientList(given, name); return !!list && !list.has(tokenClient(token)); };
export async function createSession(ctx, token, { profileUrl = IMS_PROFILE, allow = null, denied = SIGNIN_DENIED, clients = null } = {}) {
  const p = await imsProfile(token, profileUrl); if (p.error) return p; const pr = p.profile || {};
  if (clientDenied(clients ?? ctx?.env?.[IMS_CLIENTS], token)) return { error: CLIENT_DENIED, status: 403 };
  const email = String(pr.email || '').trim().toLowerCase(); if (!email || pr.emailVerified === false || pr.emailVerified === 'false') return { error: 'This account has no verified email.', status: 403 };
  { const no = await allowed(allow, denied, pr, token, ctx); if (no) return no; }
  const exp = Math.min(tokenEnd(token) || Date.now() + 20 * 3600e3, Date.now() + 24 * 3600e3); if (exp - Date.now() < 5 * 60e3) return { error: 'Your sign-in has expired: sign in again.', status: 401 };
  const sid = `as_${Array.from(crypto.getRandomValues(new Uint8Array(24)), (b) => b.toString(16).padStart(2, '0')).join('')}`;
  const name = String(pr.displayName || [pr.first_name, pr.last_name].filter(Boolean).join(' ') || email).slice(0, 120); const first = String(pr.first_name || name.split(/\s+/)[0] || '').slice(0, 60);
  await ctx.store.put(key(sid), { email, name, first, userId: String(pr.userId || '').slice(0, 80), exp, at: new Date().toISOString() }, { ttl: Math.ceil((exp - Date.now()) / 1000) });
  return { session: sid, name, first, email, exp }; }
// a session: who, until when. A record from before sessions stopped holding a token is no session: it is removed when met (its person signs
// in again), so no token stays in the store
export async function sessionOf(ctx, sid) { if (typeof sid !== 'string' || !SID.test(sid)) return null; const s = await ctx.store.get(key(sid)); if (!s) return null;
  if (Object.hasOwn(s, 'token')) { await ctx.store.put(key(sid), null, { ttl: 60 }).catch(() => {}); return null; }
  return s.exp > Date.now() + 60e3 ? s : null; }
// The person's own IMS token, handed with one request (the header x-sl-adobe-token, req.adobeToken) for what that request does as them: taken
// only for a session's person, only when its payload names that person (user_id) and it has not ended; where the deployment lists its IMS
// clients (`clients`: the auth's list, clientList), only when it also names one of them (client_id). The payload is read, not verified: a
// token made up to pass this is refused by the service it is sent to. { token } | { error, status, code } | null (none sent)
export const ADOBE_TOKEN_HEADER = 'x-sl-adobe-token';
// a page never holds that token, so no page may send the header: a preflight that asks for it is answered without it (the extension's
// background is not a page, and a process on the server's own computer sends what it likes)
export const pageHeaders = (asked) => String(asked || '').split(',').map((h) => h.trim()).filter((h) => h && h.toLowerCase() !== ADOBE_TOKEN_HEADER).join(', ');
const TOKEN = /^[A-Za-z0-9\-._~+/=]{20,10000}$/;
export const tokenUser = (t) => { try { const c = JSON.parse(atob(String(t).split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))); return typeof c.user_id === 'string' ? c.user_id : null; } catch { return null; } };
export function requestToken(user, given, clients) { if (given == null || given === '' || user?.via !== 'session') return null;
  const no = { error: 'That Adobe sign-in is not the one this session was made with: sign in again.', status: 403, code: 'not_your_token' };
  if (typeof given !== 'string' || !TOKEN.test(given) || !user.userId || tokenUser(given) !== user.userId || clientDenied(clients, given)) return no;
  const end = tokenEnd(given); if (!end || end < Date.now()) return { error: 'Your Adobe sign-in has expired: sign in again.', status: 403, code: 'no_token' };
  return { token: given }; }
export async function endSession(ctx, sid) { if (typeof sid === 'string' && SID.test(sid)) await ctx.store.put(key(sid), null, { ttl: 60 }); }

// every session of a person, ended (for a person who deletes everything of theirs): the number. Needs a store that lists its keys. A person of
// a named IMS environment (realm, forwardedAuth's) has none, and the store is not read: a session is made only by this auth's own sign-in, whose
// people carry no realm, so the same id or email there is someone else's
export async function endSessionsOf(ctx, user) { const store = ctx.store; if (typeof store?.list !== 'function' || !user || user.realm != null) return 0; let n = 0; const id = String(user.userId || ''); const email = String(user.email || '').toLowerCase();
  for (const k of await store.list('authsess:')) { const s = await store.get(k).catch(() => null); if (!s || typeof s !== 'object') continue; if (!(id ? s.userId === id : email && s.email === email)) continue;
    if (typeof store.delete === 'function') await store.delete(k); else await store.put(k, null, { ttl: 60 }); n += 1; } return n; }

export function imsAuth({ signIn, label = 'Sign in', message = 'Sign in to use Stardust.', profileUrl = IMS_PROFILE, streams = [], allow = null, denied = SIGNIN_DENIED, clients = null } = {}) {
  if (!signIn) throw new Error('imsAuth needs signIn: the address of your sign-in website');
  const devUsers = new Map(); // the developer's token, read from IMS once per server run and token
  const clientsOf = (ctx) => clients ?? ctx?.env?.[IMS_CLIENTS];
  return {
    config: (ctx) => ({ required: true, signIn: ctx?.env?.SL_SIGNIN || signIn, label }),
    message,
    // the list of IMS clients a session's person's token is held to when one request brings it (the handler asks: requestToken)
    clients: clientsOf,
    async route(req, ctx) { const { route, method, body = {}, sessionId } = req;
      if (route === 'auth/session' && method === 'POST') { const r = await createSession(ctx, body.token, { profileUrl, allow, denied, clients }); return r.error ? { status: r.status, body: { error: r.error } } : { status: 200, body: r }; }
      if (route === 'auth/me') { const s = await sessionOf(ctx, sessionId); return s ? { status: 200, body: { name: s.name, first: s.first, email: s.email, exp: s.exp } } : { status: 401, body: { error: 'signed out' } }; }
      if (route === 'auth/logout') { await endSession(ctx, sessionId); return { status: 200, body: { ok: true } }; }
      return null; },
    forget: (ctx, user) => endSessionsOf(ctx, user),
    async user(ctx, req) {
      // an EventSource cannot send headers: the streams named at setup may carry the session in the address instead (?sls=)
      const sid = req.sessionId || (streams.includes(req.route) ? req.query?.sls : null);
      const s = sid ? await sessionOf(ctx, sid) : null; if (s) return { email: s.email, name: s.name, first: s.first, userId: s.userId, via: 'session' };
      if (!req.devToken) return null;
      // the developer's own token is held to the same list of IMS clients
      if (clientDenied(clientsOf(ctx), req.devToken)) return { error: CLIENT_DENIED, status: 403 };
      if (devUsers.has(req.devToken)) return devUsers.get(req.devToken);
      const p = await imsProfile(req.devToken, profileUrl); if (p.error) return null; const pr = p.profile || {};
      // the developer's own account passes the same rule as everyone's; a rule that could not be checked is asked again next time
      { const no = await allowed(allow, denied, pr, req.devToken, ctx); if (no) { if (no.status === 403) devUsers.set(req.devToken, no); return no; } }
      const u = { email: String(pr.email || '').toLowerCase(), name: pr.displayName || pr.email, first: pr.first_name || '', userId: pr.userId || '', token: req.devToken, via: 'dev' }; devUsers.set(req.devToken, u); return u; },
  };
}
