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
// The seams a host plugs into: the auth (who is asking), the modules (features outside the core) and the model providers.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { createHandler, handle } from '../src/handlers.mjs';
import { anthropicMessages, client } from '../src/client.mjs';
import { makeCtx, URL_ATTEND, PID } from './helpers.mjs';

const call = (h, ctx, route, body = {}, extra = {}) => h({ method: 'POST', route, body: { url: URL_ATTEND, ...body }, query: {}, ...extra }, ctx);

describe('auth', () => {
  test('anonymous by default: no sign-in asked for, every route answers', async () => {
    const ctx = makeCtx(); assert.deepEqual((await call(handle, ctx, 'auth/config')).body, { required: false, signIn: null });
    assert.equal((await call(handle, ctx, 'threads', { selector: 'h1', text: 'hi' })).status, 200);
  });
  test('an auth that asks for a person: 401 without one, its own message; models and auth/config stay open', async () => {
    const h = createHandler({ auth: { config: { required: true, signIn: 'https://signin.example' }, message: 'Sign in first.', user: async (ctx, req) => (req.sessionId === 's1' ? { email: 'a@b.c' } : null) } });
    const ctx = makeCtx(); const r = await call(h, ctx, 'threads', { selector: 'h1' });
    assert.equal(r.status, 401); assert.equal(r.body.error, 'Sign in first.');
    assert.equal((await call(h, ctx, 'threads', { selector: 'h1' }, { sessionId: 's1' })).status, 200);
    assert.equal((await call(h, ctx, 'models')).status, 200);
    assert.deepEqual((await call(h, ctx, 'auth/config')).body, { required: true, signIn: 'https://signin.example' });
  });
  test("the auth's own routes answer first", async () => {
    const h = createHandler({ auth: { config: { required: true }, user: async () => null, route: async (req) => (req.route === 'auth/me' ? { status: 200, body: { me: 1 } } : null) } });
    assert.deepEqual((await call(h, makeCtx(), 'auth/me')).body, { me: 1 });
  });
});

describe('modules', () => {
  test('without modules, identify tells the overlay to hide eds, figma and express (and what SL_OFF names)', async () => {
    const r = await call(handle, makeCtx({ env: { SL_OFF: 'versions' } }), 'identify');
    assert.deepEqual([...r.body.off].sort(), ['eds', 'express', 'figma', 'gallery', 'next', 'split', 'versions']);
  });
  test("a module's routes run, its features are no longer off, its open routes need no person, and reset reaches it", async () => {
    const seen = [];
    const mod = { name: 'demo', features: ['figma'], open: (route) => route === 'demo/open',
      route: async ({ route, ok, pid }) => (route.startsWith('demo/') ? ok({ route, pid }) : null), reset: async (ctx, where) => { seen.push(where.pid); } };
    const h = createHandler({ modules: [mod], auth: { config: { required: true }, user: async () => null } });
    const ctx = makeCtx();
    assert.deepEqual((await call(h, ctx, 'demo/open')).body, { route: 'demo/open', pid: PID });
    assert.equal((await call(h, ctx, 'demo/closed')).status, 401);
    const open = createHandler({ modules: [mod] });
    assert.deepEqual([...(await call(open, ctx, 'identify')).body.off].sort(), ['eds', 'express', 'gallery', 'next', 'split']);
    await call(open, ctx, 'reset'); assert.deepEqual(seen, [PID]);
  });
});

describe('overlay add-ons', () => {
  test("identify names the add-on scripts of the modules whose features are on", async () => {
    const mods = [{ name: 'a', features: ['figma'], overlay: ['figma.js', 'figma-ui.js'] }, { name: 'b', features: ['eds'], overlay: ['eds-save.js'] }, { name: 'c', features: [] }];
    assert.deepEqual((await call(createHandler({ modules: mods }), makeCtx(), 'identify')).body.addons, ['figma.js', 'figma-ui.js', 'eds-save.js']);
    assert.deepEqual((await call(createHandler({ modules: mods }), makeCtx({ env: { SL_OFF: 'eds' } }), 'identify')).body.addons, ['figma.js', 'figma-ui.js']);
    assert.deepEqual((await call(handle, makeCtx(), 'identify')).body.addons, []);
  });
});

describe('the image store', () => {
  const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c489', 'hex').toString('base64');
  test('an image goes in by its hash and comes back by its address, with no session', async () => {
    const ctx = { ...makeCtx(), origin: 'http://127.0.0.1:4330' }; const hash = 'ab'.repeat(16);
    const up = await call(handle, ctx, 'image', { hash, data: PNG }); assert.equal(up.status, 200); assert.equal(up.body.url, `http://127.0.0.1:4330/api/img/${hash}.png`);
    const signedIn = createHandler({ auth: { config: { required: true }, user: async () => null } });
    const got = await signedIn({ method: 'GET', route: `img/${hash}.png`, body: {}, query: {} }, ctx); assert.equal(got.status, 200); assert.equal(got.raw.type, 'image/png'); assert.equal(got.raw.data, PNG);
  });
  test('not an image, or no hash: refused', async () => {
    assert.equal((await call(handle, makeCtx(), 'image', { hash: 'ab'.repeat(16), data: Buffer.from('hello world, not a picture').toString('base64') })).status, 400);
    assert.equal((await call(handle, makeCtx(), 'image', { hash: 'x', data: PNG })).status, 400);
    assert.equal((await handle({ method: 'GET', route: `img/${'cd'.repeat(16)}.png`, body: {}, query: {} }, makeCtx())).status, 404);
  });
});

test('tools not ready yet (gallery, split) are off unless SL_ON turns them on', async () => {
  assert.deepEqual([...(await call(handle, makeCtx(), 'identify')).body.off].sort(), ['eds', 'express', 'figma', 'gallery', 'next', 'split']);
  assert.deepEqual([...(await call(handle, makeCtx({ env: { SL_ON: 'gallery,split' } }), 'identify')).body.off].sort(), ['eds', 'express', 'figma', 'next']);
});

test('the new interface is off unless SL_ON names it', async () => {
  assert.ok((await call(handle, makeCtx(), 'identify')).body.off.includes('next'));
  assert.deepEqual([...(await call(handle, makeCtx({ env: { SL_ON: 'next' } }), 'identify')).body.off].sort(), ['eds', 'express', 'figma', 'gallery', 'split']);
  assert.deepEqual([...(await call(handle, makeCtx({ env: { SL_ON: 'gallery, next ,split' } }), 'identify')).body.off].sort(), ['eds', 'express', 'figma']);
});

test("identify's refusal of someone signed out also says what the server keeps off; no other route's does", async () => {
  const h = createHandler({ auth: { config: { required: true }, user: async () => null } });
  const r = await call(h, makeCtx(), 'identify'); assert.equal(r.status, 401); assert.equal(r.body.error, 'Sign in to use Stardust.');
  assert.deepEqual([...r.body.off].sort(), ['eds', 'express', 'figma', 'gallery', 'next', 'split']);
  assert.deepEqual([...(await call(h, makeCtx({ env: { SL_ON: 'next', SL_OFF: 'versions' } }), 'identify')).body.off].sort(), ['eds', 'express', 'figma', 'gallery', 'split', 'versions']);
  const t = await call(h, makeCtx(), 'threads', { selector: 'h1' }); assert.equal(t.status, 401); assert.deepEqual(Object.keys(t.body), ['error']);
  // an auth that answers with a refusal of its own (an ended session): the same list beside its words and its status
  const ended = createHandler({ auth: { config: { required: true }, user: async () => ({ error: 'Sign in again.', status: 403 }) } });
  const e = await call(ended, makeCtx(), 'identify'); assert.equal(e.status, 403); assert.equal(e.body.error, 'Sign in again.'); assert.ok(e.body.off.includes('next'));
  assert.deepEqual(Object.keys((await call(ended, makeCtx(), 'reset')).body), ['error']);
});

describe('providers', () => {
  const fake = () => { const sent = []; const api = { create: async (r) => { sent.push(r); return r; }, stream: (r) => { sent.push(r); return r; } }; return { sent, c: { messages: api, beta: { messages: api } } }; };
  test('the Claude API: a -fast id is the model in fast mode; refusals fall back server-side', async () => {
    const { sent, c } = fake(); const m = anthropicMessages(c, {});
    await m.create({ model: 'claude-opus-5-5-fast', max_tokens: 10 });
    assert.deepEqual(sent[0], { model: 'claude-opus-5-5', speed: 'fast', max_tokens: 10, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' });
    m.stream({ model: 'claude-opus-5-5', max_tokens: 10 }); assert.equal(sent[1].speed, undefined); assert.equal(sent[1].model, 'claude-opus-5-5');
  });
  test('SL_FALLBACKS=off: the plain endpoint, no fallbacks', async () => {
    const sent = []; const c = { messages: { create: async (r) => { sent.push(['plain', r]); } }, beta: { messages: { create: async (r) => { sent.push(['beta', r]); } } } };
    await anthropicMessages(c, { SL_FALLBACKS: 'off' }).create({ model: 'claude-opus-5-5' });
    assert.deepEqual(sent, [['plain', { model: 'claude-opus-5-5' }]]);
  });
  test('no key: no client; the first Claude provider with a key serves Claude', async () => {
    assert.equal(await client({}), null);
    assert.deepEqual((await client({ ANTHROPIC_API_KEY: 'k', ANTHROPIC_FOUNDRY_API_KEY: 'f', ANTHROPIC_FOUNDRY_RESOURCE: 'r' })).providers, { claude: { via: 'anthropic' } });
    assert.deepEqual((await client({ ANTHROPIC_FOUNDRY_API_KEY: 'f', ANTHROPIC_FOUNDRY_RESOURCE: 'r', OPENAI_API_KEY: 'o' })).providers, { claude: { via: 'foundry' }, openai: { via: 'openai' } });
  });
});
