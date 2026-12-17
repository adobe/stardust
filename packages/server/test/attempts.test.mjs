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
// Attempts at a passcode or a sign-in, bounded per caller address (attempts.mjs): two callers, one locked out after too many failures and
// one not; the window passing by a clock; a second accepted value while a passcode is changed; nothing of what was tried in the log.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHandler } from '../src/handlers.mjs';
import { sameSecret, anySecret, attemptsOf, ATTEMPTS, WINDOW_MS } from '../src/attempts.mjs';
import { makeCtx, post } from './helpers.mjs';

const T0 = Date.UTC(2026, 11, 17, 10, 0, 0);
const ctxOf = (env = {}) => { const c = { at: T0 }; Object.assign(c, makeCtx({ env, clock: () => c.at })); return c; };
// what the server logs while a function runs
async function logged(fn) { const lines = []; const { error, log } = console; console.error = (...a) => lines.push(a.join(' ')); console.log = (...a) => lines.push(a.join(' ')); try { return { out: await fn(), lines }; } finally { console.error = error; console.log = log; } }
const ask = (ctx, code, ip) => post(ctx, 'suggest', { part: 'Hero', html: '<h1>x</h1>', ...(code === undefined ? {} : { code }) }, { ip });

describe('a secret is compared in constant time', () => {
  test('the same string only; another length, another case, nothing, or not a string is not it', async () => {
    assert.equal(await sameSecret('demo-2026', 'demo-2026'), true); for (const x of ['demo-2027', 'demo-2026 ', 'DEMO-2026', 'demo', '', null, undefined, ['demo-2026'], 12345]) assert.equal(await sameSecret(x, 'demo-2026'), false, String(x));
    assert.equal(await sameSecret('', ''), false, 'no secret set is never matched'); assert.equal(await anySecret('b', ['a', 'b']), true); assert.equal(await anySecret('c', ['a', 'b', '', null]), false); assert.equal(await anySecret('a', []), false); });
  test('the comparison does not stop at the first difference: every byte of both digests is looked at', async () => {
    const src = await readFile(new URL('../src/attempts.mjs', import.meta.url), 'utf8'); assert.match(src, /for \(let i = 0; i < a\.length; i \+= 1\) d \|= a\[i\] \^ b\[i\]/); assert.ok(!/\.every\(/.test(src)); });
});

describe('the server\'s passcode', () => {
  test('one caller locked out after five wrong values, refused unread even with the right one; another caller is not; the window passes', async () => {
    const ctx = ctxOf({ SL_CODE: 'demo-2026' }); const { lines } = await logged(async () => {
      for (let i = 0; i < ATTEMPTS; i += 1) { const r = await ask(ctx, `guess-${i}-secretly`, '203.0.113.7'); assert.equal(r.status, 401); assert.equal(r.body.error, 'passcode'); ctx.at += 1000; }
      const locked = await ask(ctx, 'demo-2026', '203.0.113.7'); assert.equal(locked.status, 429); assert.equal(locked.body.code, 'attempts'); assert.match(locked.body.error, /Too many wrong attempts from this address: try again in 10 minutes/); assert.equal(locked.body.retryAt, new Date(T0 + WINDOW_MS).toISOString());
      assert.equal((await ask(ctx, 'demo-2026', '198.51.100.9')).status, 200, 'another address is not locked out'); assert.equal((await ask(ctx, 'wrong', '198.51.100.9')).status, 401);
      assert.equal((await ask(ctx, undefined, '203.0.113.7')).status, 401, 'no value tried: asked for the passcode, as ever');
      ctx.at = T0 + WINDOW_MS + 1; assert.equal((await ask(ctx, 'demo-2026', '203.0.113.7')).status, 200, 'the oldest failure is a window old'); });
    assert.equal(lines.filter((l) => /\[attempts\] a wrong passcode/.test(l)).length, ATTEMPTS + 1); assert.ok(!lines.some((l) => /guess-|secretly|203\.0\.113|demo-2026/.test(l)), 'neither what was tried, nor the passcode, nor the address is logged'); });
  test('a request that sends no value is not an attempt, however often; a caller with no address shares one count', async () => {
    const ctx = ctxOf({ SL_CODE: 'demo-2026' }); await logged(async () => { for (let i = 0; i < 12; i += 1) assert.equal((await ask(ctx, i % 2 ? '' : undefined, '203.0.113.7')).status, 401); assert.equal((await ask(ctx, 'demo-2026', '203.0.113.7')).status, 200);
      for (let i = 0; i < ATTEMPTS; i += 1) await ask(ctx, 'wrong', undefined); assert.equal((await ask(ctx, 'demo-2026', '')).status, 429); assert.equal((await ask(ctx, 'demo-2026', '203.0.113.7')).status, 200); }); });
  test('while a passcode is changed, the next one is accepted too; then the old one stops', async () => {
    const both = ctxOf({ SL_CODE: 'old-pass', SL_CODE_NEXT: 'new-pass' }); await logged(async () => { assert.equal((await ask(both, 'old-pass', 'a')).status, 200); assert.equal((await ask(both, 'new-pass', 'a')).status, 200); assert.equal((await ask(both, 'other', 'a')).status, 401);
      const after = ctxOf({ SL_CODE: 'new-pass' }); assert.equal((await ask(after, 'old-pass', 'a')).status, 401); assert.equal((await ask(after, 'new-pass', 'a')).status, 200);
      assert.equal((await ask(ctxOf({ SL_CODE_NEXT: 'new-pass' }), undefined, 'a')).status, 200, 'a next value alone asks for no passcode'); }); });
});

describe('a sign-in', () => {
  const calls = []; const auth = { config: { required: true, signIn: 'https://signin.example' }, user: async () => null,
    route: async (req) => { if (req.route !== 'auth/session') return null; calls.push(req.body.token); return req.body.token === 'good' ? { status: 200, body: { session: 'as_1' } } : { status: req.body.token === 'not-allowed' ? 403 : 401, body: { error: 'no' } }; } };
  const handle = createHandler({ auth }); const signIn = (ctx, token, ip) => handle({ method: 'POST', route: 'auth/session', body: { token }, query: {}, ip }, ctx);
  test('ten failed sign-ins from one address in ten minutes, then the next are refused unread; another address signs in; a sign-in that works is not counted', async () => {
    const ctx = ctxOf({}); await logged(async () => { for (let i = 0; i < 5; i += 1) assert.equal((await signIn(ctx, 'good', '203.0.113.7')).status, 200);
      for (let i = 0; i < 10; i += 1) assert.equal((await signIn(ctx, i % 2 ? 'bad' : 'not-allowed', '203.0.113.7')).status, i % 2 ? 401 : 403); const n = calls.length;
      const no = await signIn(ctx, 'good', '203.0.113.7'); assert.equal(no.status, 429); assert.equal(no.body.code, 'attempts'); assert.equal(calls.length, n, 'the token is not looked at');
      assert.equal((await signIn(ctx, 'good', '198.51.100.9')).status, 200); ctx.at += WINDOW_MS + 1; assert.equal((await signIn(ctx, 'good', '203.0.113.7')).status, 200); }); });
  test('the count is kept by a hash of the address, for the window', async () => {
    const ctx = ctxOf({}); const at = attemptsOf(ctx, { ip: '203.0.113.7' }, 'sign-in', { limit: 2 }); await logged(async () => { await at.failed(); assert.equal(await at.blocked(), null); await at.failed(); assert.equal((await at.blocked()).status, 429); });
    const keys = await ctx.store.list('attempts:'); assert.equal(keys.length, 1); assert.match(keys[0], /^attempts:sign-in:[0-9a-f]{24}$/); assert.ok(!keys[0].includes('203')); assert.equal(ctx.store.ends.get(keys[0]), T0 + WINDOW_MS + 60e3); });
});
