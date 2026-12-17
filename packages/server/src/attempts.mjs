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
// Attempts at something secret, bounded (docs/security.md, "Passcodes and sign-in attempts"): a passcode (SL_CODE), a deployment's own (an
// admin passcode), a sign-in. Per caller address (req.ip: the host says it; a caller with none shares one count): so many failures in a
// window, then every further attempt from that address is refused until the oldest failure is a window old, without being looked at. The
// failures are kept in the store by a hash of the address, for the window; a failure is logged without what was tried.
//   sameSecret(given, secret)   compared in constant time (digests of both, every byte looked at)
//   anySecret(given, [secrets]) one of them (a second value accepted while a secret is being changed), all compared
//   attemptsOf(ctx, req, what)  → { blocked() → null | { status: 429, error, code, retryAt }, failed() }
const enc = new TextEncoder();
const digest = async (s) => new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(String(s))));
export async function sameSecret(given, secret) { if (typeof given !== 'string' || typeof secret !== 'string' || !secret) return false; const [a, b] = await Promise.all([digest(given), digest(secret)]); let d = 0; for (let i = 0; i < a.length; i += 1) d |= a[i] ^ b[i]; return d === 0; }
export async function anySecret(given, secrets) { let ok = false; for (const s of (secrets || []).filter((x) => typeof x === 'string' && x)) if (await sameSecret(given, s)) ok = true; return ok; }
export const ATTEMPTS = 5; export const WINDOW_MS = 10 * 60e3;
const inWords = (ms) => { const m = Math.max(1, Math.ceil(ms / 60e3)); return `${m} minute${m === 1 ? '' : 's'}`; };
export function attemptsOf(ctx, req, what, { limit = ATTEMPTS, windowMs = WINDOW_MS } = {}) { const clock = typeof ctx?.clock === 'function' ? ctx.clock : Date.now; let key = null;
  const keyOf = async () => (key ||= `attempts:${what}:${[...(await digest(`stardust-attempts:${req?.ip || ''}`))].slice(0, 12).map((b) => b.toString(16).padStart(2, '0')).join('')}`);
  const recent = async () => { const now = clock(); const list = await ctx.store.get(await keyOf()).catch(() => null); return (Array.isArray(list) ? list : []).filter((t) => Number(t) > now - windowMs && Number(t) <= now); };
  return {
    // refused already: this address failed `limit` times in the window (the attempt is not looked at)
    async blocked() { const list = await recent(); if (list.length < limit) return null; const free = Math.min(...list) + windowMs; const now = clock();
      return { status: 429, code: 'attempts', retryAt: new Date(free).toISOString(), error: `Too many wrong attempts from this address: try again in ${inWords(free - now)}.` }; },
    // one more failure of this address (said in the log by what it was for, never by what was tried)
    async failed() { try { const list = [...(await recent()), clock()].slice(-limit); await ctx.store.put(await keyOf(), list, { ttl: Math.ceil(windowMs / 1000) + 60 }); console.error(`[attempts] a wrong ${what} (${list.length} of ${limit} in ${Math.round(windowMs / 60e3)} minutes from one address)`); } catch (e) { console.error('[attempts]', e?.message || e); } } }; }
