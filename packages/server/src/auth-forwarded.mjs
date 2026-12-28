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
// Sign-in forwarded by a trusted service. The service sends its secret (x-sl-forwarded) and the signed-in person's IMS token
// (authorization); the host checks the secret and passes only the token here (req.bearer).
// The token is checked with IMS and remembered only in this auth instance. A page call may use another auth, for example a session.
// A forwarding service signs people in with an IMS client of its own, so the clients whose forwarded tokens are taken are a list of their own
// (`clients`, else SL_FORWARD_CLIENTS in the environment; clientList, auth-ims.mjs), never the sign-in's: held after IMS has answered for the
// token. None: a forwarded token of any client is taken.
import { IMS_PROFILE, tokenEnd, clientDenied, CLIENT_DENIED } from './auth-ims.mjs';
import { REALM } from './memorydb.mjs';

export const FORWARDED_HEADER = 'x-sl-forwarded';
export const FORWARDED_DENIED = 'This request was not forwarded by the trusted service.';
export const FORWARDED_UNCONFIGURED = 'Forwarded sign-in is not configured.';
export const FORWARDED_SECRET = 'SL_FORWARD_SECRET';
export const FORWARDED_SECRET_NEXT = 'SL_FORWARD_SECRET_NEXT';
export const FORWARDED_CLIENTS = 'SL_FORWARD_CLIENTS';
const unavailable = () => ({ error: 'Could not check your sign-in: try again.', status: 503 });
const refused = (message) => ({ error: message, status: 401 });
const enc = new TextEncoder();
const digest = async (value) => new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(value)));
const secretError = (name, value) => {
  if (typeof value !== 'string') return `${name} is missing`;
  if (value.length < 32) return `${name} is shorter than 32 characters`;
  if (value.length > 256) return `${name} is longer than 256 characters`;
  if (!/^[A-Za-z0-9._~+\/=-]+$/.test(value)) return `${name} has a character a forwarding secret cannot have`;
  return null;
};
export function forwardingOf(option, env) {
  const on = option !== false && option != null; const names = [FORWARDED_SECRET, FORWARDED_SECRET_NEXT];
  if (!on) return { on: false, valid: true, names: [], secrets: [], error: null };
  if (option !== true) return { on: true, valid: false, names, secrets: [], error: 'forwarded must be true' };
  const first = env?.[FORWARDED_SECRET], next = env?.[FORWARDED_SECRET_NEXT]; let error = secretError(FORWARDED_SECRET, first);
  if (!error && next != null) error = secretError(FORWARDED_SECRET_NEXT, next);
  return { on: true, valid: !error, names, secrets: error ? [] : [first, ...(next == null ? [] : [next])], error };
}
export function withoutForwarding(env, names) { if (!names.length) return env; const shown = { ...env }; for (const name of names) delete shown[name]; return shown; }
export const forwardingDigests = async (secrets) => Promise.all(secrets.map(digest));
export async function forwardingMatches(value, digests) {
  const given = await digest(String(value ?? '')); let found = 0;
  for (const expected of digests) { let different = 0; for (let i = 0; i < given.length; i += 1) different |= given[i] ^ expected[i]; found |= (different - 1) >>> 31; }
  return found === 1;
}
async function profileOf(token, profileUrl, message, timeout) {
  let r; try { r = await fetch(profileUrl, { headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(timeout) }); } catch { return unavailable(); }
  if ([400, 401, 403].includes(r.status)) return refused(message); if (!r.ok) return unavailable();
  let profile; try { profile = await r.json(); } catch { return unavailable(); }
  return { profile };
}
// Where a token is checked: profileUrl, or what profileUrl(token) answers when it is a function (one deployment, several IMS environments;
// tokenIssuer reads the one a token names, unverified): an address, or { url, realm } (realm names that environment and the person carries
// it), or null/undefined (the token is not taken: 401, no request). A throw or any other answer: unavailable, and nothing is remembered; an
// answer with a then (a promise) is one too, its rejection caught first, so a promise that rejects takes no host down. A realm has the shape
// personOf takes (REALM, memorydb.mjs), and no other
function placeOf(token, profileUrl, message) {
  if (typeof profileUrl !== 'function') return { url: profileUrl };
  try { const a = profileUrl(token); if (a == null) return refused(message); if (typeof a.then === 'function') { Promise.resolve(a).catch(() => {}); return unavailable(); }
    const url = typeof a === 'string' ? a : typeof a === 'object' ? a.url : undefined, realm = typeof a === 'object' ? a.realm : undefined;
    if (typeof url !== 'string' || !url || (realm !== undefined && (typeof realm !== 'string' || !REALM.test(realm)))) return unavailable(); return realm === undefined ? { url } : { url, realm }; } catch { return unavailable(); }
}

// The host supplies bearer only after it trusts the forwarding service. Only this grammar supplies a usable token.
export const bearerOf = (header) => (header == null ? undefined : /^Bearer +([A-Za-z0-9\-._~+/]+=*) *$/i.exec(String(header))?.[1] || '');

export function forwardedAuth({ profileUrl = IMS_PROFILE, message = 'Sign in to use Stardust.', otherwise = null, clock = Date.now, timeout = 10000, clients = null } = {}) {
  const memory = new Map(), pending = new Map();
  const isForwarded = (req) => typeof req?.bearer === 'string';
  const forwardedUser = async (ctx, token) => {
    const now = clock(); if (typeof token !== 'string' || !token || token.length > 10000) return refused(message);
    const held = memory.get(token); if (held?.until > now) return { ...held.user }; if (held) memory.delete(token);
    if (pending.has(token)) { const found = await pending.get(token); return found.error ? found : { ...found }; }
    const lookup = (async () => { const at = placeOf(token, profileUrl, message); if (at.error) return at; const p = await profileOf(token, at.url, message, timeout); if (p.error) return p; if (clientDenied(clients ?? ctx?.env?.[FORWARDED_CLIENTS], token, FORWARDED_CLIENTS)) return refused(CLIENT_DENIED); const checked = clock();
      const end = tokenEnd(token); const exp = Math.min(end || checked + 20 * 3600e3, checked + 24 * 3600e3); if (exp - checked < 60e3) return refused(message); const pr = p.profile || {};
      const email = String(pr.email || '').trim().toLowerCase(); if (!email || pr.emailVerified === false || pr.emailVerified === 'false') return refused(message);
      const name = String(pr.displayName || [pr.first_name, pr.last_name].filter(Boolean).join(' ') || email).slice(0, 120);
      const user = { email, name, first: String(pr.first_name || name.split(/\s+/)[0] || '').slice(0, 60), userId: String(pr.userId || '').slice(0, 80), token, via: 'forwarded', exp, ...(at.realm ? { realm: at.realm } : {}) };
      while (memory.size >= 300) memory.delete(memory.keys().next().value); memory.set(token, { user: { ...user }, until: Math.min(checked + 5 * 60e3, exp - 60e3) }); return user;
    })().finally(() => pending.delete(token));
    pending.set(token, lookup); if (ctx?.waitUntil) ctx.waitUntil(lookup); const found = await lookup; return found.error ? found : { ...found };
  };
  const user = (ctx, req) => (isForwarded(req) ? forwardedUser(ctx, req.bearer) : otherwise?.user ? otherwise.user(ctx, req) : null);
  return {
    forwarded: true,
    config: otherwise ? otherwise.config : { required: true, signIn: null },
    message: otherwise?.message ?? message,
    open: (route) => otherwise?.open?.(route),
    forget: (ctx, user) => otherwise?.forget?.(ctx, user) ?? 0,
    // (the sign-in's list, for a session's person's token with one request; the forwarded path's own is held above)
    clients: (ctx) => otherwise?.clients?.(ctx),
    async route(req, ctx) {
      if (!isForwarded(req)) return otherwise?.route ? otherwise.route(req, ctx) : null;
      if (req.route === 'auth/logout') return { status: 200, body: { ok: true } };
      if (req.route === 'auth/me') { const u = await user(ctx, req); ctx.user = u?.error ? null : u;
        return u?.error ? { status: u.status, body: { error: u.error } } : { status: 200, body: { name: u.name, first: u.first, email: u.email, exp: u.exp, ...(u.realm ? { realm: u.realm } : {}) } }; }
      return null;
    },
    user,
  };
}
