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
// Who may use a server: the default auth (anonymous) answers its own computer only unless opened on purpose; the Node host says which
// requests are local; a Worker never is (it fails closed); imsAuth signs people in with Adobe IMS through a sign-in website of the deployment's.
import { test, describe, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http'; import os from 'node:os'; import path from 'node:path'; import { mkdtemp } from 'node:fs/promises';
import { createHandler, handle } from '../src/handlers.mjs';
import { imsAuth, allowList, SIGNIN_DENIED } from '../src/auth-ims.mjs';
import { startServer } from '../../node/server.mjs';
import { makeWorker } from '../../worker/src/index.mjs';
import { makeCtx, memStore, URL_ATTEND } from './helpers.mjs';

const call = (h, ctx, route, body = {}, extra = {}) => h({ method: 'POST', route, body: { url: URL_ATTEND, ...body }, query: {}, ...extra }, ctx);

describe('anonymous: this computer only, unless opened on purpose', () => {
  test('a request the host calls local, or does not judge, is answered', async () => {
    assert.equal((await call(handle, makeCtx(), 'threads', { selector: 'h1' }, { local: true })).status, 200);
    assert.equal((await call(handle, makeCtx(), 'threads', { selector: 'h1' })).status, 200);
  });
  test('a request from elsewhere is refused, saying how to open the server', async () => {
    const r = await call(handle, makeCtx(), 'threads', { selector: 'h1' }, { local: false });
    assert.equal(r.status, 401); assert.match(r.body.error, /its own computer only.*SL_CODE.*SL_OPEN=1/);
  });
  test('SL_OPEN=1 or a passcode opens it to everyone; the models list is always open', async () => {
    assert.equal((await call(handle, makeCtx({ env: { SL_OPEN: '1' } }), 'threads', { selector: 'h1' }, { local: false })).status, 200);
    assert.equal((await call(handle, makeCtx({ env: { SL_CODE: 'x' } }), 'threads', { selector: 'h1' }, { local: false })).status, 200);
    assert.equal((await call(handle, makeCtx(), 'models', {}, { local: false })).status, 200);
  });
});

describe('the Node host: which requests are local', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'sd-access-'));
  const server = await startServer({ env: { PORT: '0', SL_STATE: dir }, llm: null, log: false }); const port = server.address().port;
  after(() => server.close());
  const ask = (headers) => new Promise((ok, no) => { const body = JSON.stringify({ url: URL_ATTEND, selector: 'h1' });
    const r = http.request({ host: '127.0.0.1', port, method: 'POST', path: '/api/threads', headers: { 'content-type': 'application/json', ...headers } }, (res) => { res.resume(); res.on('end', () => ok(res.statusCode)); });
    r.on('error', no); r.end(body); });
  test('a process on this machine, a page on localhost, an extension: answered', async () => {
    assert.equal(await ask({}), 200);
    assert.equal(await ask({ origin: 'http://localhost:3000' }), 200);
    assert.equal(await ask({ origin: 'chrome-extension://abcdefghijklmnopabcdefghijklmnop' }), 200);
  });
  test('a website open in the same browser: refused', async () => {
    assert.equal(await ask({ origin: 'https://evil.example' }), 401);
    assert.equal(await ask({ 'sec-fetch-site': 'cross-site' }), 401);
  });
});

describe('the Worker host fails closed', () => {
  const kv = () => { const s = memStore(); return { get: async (k) => s.get(k), put: async (k, v) => s.put(k, JSON.parse(v)) }; };
  const fetchThreads = (env) => makeWorker().fetch(new Request('https://w.example/api/threads', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ url: URL_ATTEND, selector: 'h1' }) }),
    { SL_STATE: kv(), ...env }, { waitUntil: () => {} });
  test('with no sign-in and no passcode it answers nobody', async () => { assert.equal((await fetchThreads({})).status, 401); });
  test('SL_OPEN=1 or a passcode opens it', async () => {
    assert.equal((await fetchThreads({ SL_OPEN: '1' })).status, 200);
    assert.equal((await fetchThreads({ SL_CODE: 'pass' })).status, 200);
  });
});

describe('imsAuth', () => {
  // a fake IMS: a profile for a token, an expired token, a profile with no verified email
  let n = 0; const tok = (ms = 20 * 3600e3) => `h.${Buffer.from(JSON.stringify({ created_at: String(Date.now()), expires_in: String(ms) })).toString('base64url')}.s${n += 1}`; // each token its own
  const realFetch = globalThis.fetch; after(() => { globalThis.fetch = realFetch; });
  const ims = (profiles) => { globalThis.fetch = async (u, init) => { const t = String(init?.headers?.authorization || '').replace(/^Bearer /, ''); const p = profiles[t];
    return p === 401 ? new Response('', { status: 401 }) : new Response(JSON.stringify(p || {}), { status: p ? 200 : 500 }); }; };
  test('needs the sign-in website; says where it is, with its label (SL_SIGNIN overrides)', async () => {
    assert.throws(() => imsAuth(), /needs signIn/);
    const h = createHandler({ auth: imsAuth({ signIn: 'https://signin.example', label: 'Sign in with IMS' }) });
    assert.deepEqual((await call(h, makeCtx(), 'auth/config')).body, { required: true, signIn: 'https://signin.example', label: 'Sign in with IMS' });
    assert.equal((await call(h, makeCtx({ env: { SL_SIGNIN: 'https://other.example' } }), 'auth/config')).body.signIn, 'https://other.example');
  });
  test('a token becomes a session; the session is a person; sign out ends it', async () => {
    const good = tok(); ims({ [good]: { email: 'Ada@Example.com', displayName: 'Ada Lovelace', first_name: 'Ada', userId: 'u1' } });
    const h = createHandler({ auth: imsAuth({ signIn: 'https://signin.example' }) }); const ctx = makeCtx();
    assert.equal((await call(h, ctx, 'threads', { selector: 'h1' })).status, 401);
    const s = await call(h, ctx, 'auth/session', { token: good }); assert.equal(s.status, 200); assert.match(s.body.session, /^as_[a-f0-9]{48}$/); assert.equal(s.body.email, 'ada@example.com');
    assert.equal((await call(h, ctx, 'threads', { selector: 'h1' }, { sessionId: s.body.session })).status, 200);
    assert.equal((await call(h, ctx, 'auth/me', {}, { sessionId: s.body.session })).body.first, 'Ada');
    await call(h, ctx, 'auth/logout', {}, { sessionId: s.body.session });
    assert.equal((await call(h, ctx, 'threads', { selector: 'h1' }, { sessionId: s.body.session })).status, 401);
  });
  test('no verified email: refused; a token IMS refuses: signed out; a forged session: refused', async () => {
    const unv = tok(), dead = tok(); ims({ [unv]: { email: 'x@example.com', emailVerified: false }, [dead]: 401 });
    const h = createHandler({ auth: imsAuth({ signIn: 'https://signin.example' }) }); const ctx = makeCtx();
    assert.equal((await call(h, ctx, 'auth/session', { token: unv })).status, 403);
    assert.equal((await call(h, ctx, 'auth/session', { token: dead })).status, 401);
    assert.equal((await call(h, ctx, 'threads', { selector: 'h1' }, { sessionId: `as_${'0'.repeat(48)}` })).status, 401);
  });
  test('the session in the address only for the streams named at setup', async () => {
    const good = tok(); ims({ [good]: { email: 'a@example.com' } });
    const ctx = makeCtx(); const plain = createHandler({ auth: imsAuth({ signIn: 'https://signin.example' }) });
    const sid = (await call(plain, ctx, 'auth/session', { token: good })).body.session;
    const get = (h, route) => h({ method: 'GET', route, body: {}, query: { url: URL_ATTEND, sls: sid } }, ctx);
    assert.equal((await get(plain, 'threads')).status, 401);
    const streams = createHandler({ auth: imsAuth({ signIn: 'https://signin.example', streams: ['threads'] }) });
    assert.equal((await get(streams, 'threads')).status, 200);
  });
});

describe('imsAuth limited to a list (allow)', () => {
  let n = 0; const tok = () => `h.${Buffer.from(JSON.stringify({ created_at: String(Date.now()), expires_in: String(20 * 3600e3) })).toString('base64url')}.a${n += 1}`;
  const realFetch = globalThis.fetch; after(() => { globalThis.fetch = realFetch; });
  // a fake IMS: a profile per token, and each person's organisations (asked only when the rule needs them); it counts the organisation reads
  const asked = { orgs: 0 };
  const ims = (people) => { asked.orgs = 0; globalThis.fetch = async (u, init) => { const t = String(init?.headers?.authorization || '').replace(/^Bearer /, ''); const p = people[t]; if (!p) return new Response('', { status: 401 });
    if (String(u).includes('/organizations/')) { asked.orgs += 1; if (p.orgs === 'down') return new Response('', { status: 500 }); return Response.json((p.orgs || []).map((id) => ({ orgName: 'An organisation', orgRef: { ident: id.split('@')[0], authSrc: id.split('@')[1] } }))); }
    return Response.json(p.profile); }; };
  const ORG = 'ABCDEF0123456789@AdobeOrg';
  const signIn = (h, ctx, token) => call(h, ctx, 'auth/session', { token });
  const handlerFor = (list, more = {}) => createHandler({ auth: imsAuth({ signIn: 'https://signin.example', allow: allowList(list), ...more }) });

  test('no entry is no rule; entries are addresses, domains and organisations', () => {
    assert.equal(allowList(''), null); assert.equal(allowList([]), null); assert.equal(allowList(' , '), null);
    assert.equal(typeof allowList('ada@example.com, @example.org org:' + ORG), 'function');
  });
  test('by address and by domain: one person in, one out; the one refused gets no session', async () => {
    const ada = tok(), sam = tok(), eve = tok();
    ims({ [ada]: { profile: { email: 'Ada@Example.com', userId: 'u-ada' } }, [sam]: { profile: { email: 'sam@team.example', userId: 'u-sam' } }, [eve]: { profile: { email: 'eve@elsewhere.example', userId: 'u-eve' } } });
    const h = handlerFor('ada@example.com, @team.example'); const ctx = makeCtx();
    const a = await signIn(h, ctx, ada); assert.equal(a.status, 200); assert.equal((await call(h, ctx, 'threads', { selector: 'h1' }, { sessionId: a.body.session })).status, 200);
    assert.equal((await signIn(h, ctx, sam)).status, 200);
    const e = await signIn(h, ctx, eve); assert.equal(e.status, 403); assert.equal(e.body.error, SIGNIN_DENIED); assert.equal(e.body.session, undefined);
    assert.equal([...ctx.store.map.keys()].filter((k) => k.startsWith('authsess:')).length, 2, 'only the two allowed people have a session');
    assert.equal(asked.orgs, 0, 'no organisation on the list: IMS is not asked for any');
  });
  test('by organisation: the account is the organisation\'s own (ownerOrg), or the person belongs to it', async () => {
    const own = tok(), member = tok(), other = tok(), none = tok();
    ims({ [own]: { profile: { email: 'own@corp.example', ownerOrg: ORG }, orgs: [] }, [member]: { profile: { email: 'member@agency.example', ownerOrg: 'FFFF@AdobeOrg' }, orgs: ['FFFF@AdobeOrg', ORG] },
      [other]: { profile: { email: 'other@agency.example', ownerOrg: 'FFFF@AdobeOrg' }, orgs: ['FFFF@AdobeOrg'] }, [none]: { profile: { email: 'none@free.example' }, orgs: [] } });
    const h = handlerFor(`org:${ORG}`, { denied: 'This Stardust is limited to one organisation.' }); const ctx = makeCtx();
    assert.equal((await signIn(h, ctx, own)).status, 200); assert.equal(asked.orgs, 0, 'ownerOrg is enough');
    assert.equal((await signIn(h, ctx, member)).status, 200); assert.equal(asked.orgs, 1);
    const o = await signIn(h, ctx, other); assert.equal(o.status, 403); assert.equal(o.body.error, 'This Stardust is limited to one organisation.');
    assert.equal((await signIn(h, ctx, none)).status, 403);
    assert.equal([...ctx.store.map.keys()].filter((k) => k.startsWith('authsess:')).length, 2);
  });
  test('organisations that cannot be read: try again (503), no session, not a refusal for good', async () => {
    const t = tok(); ims({ [t]: { profile: { email: 'x@agency.example' }, orgs: 'down' } }); const ctx = makeCtx();
    const r = await signIn(handlerFor(`org:${ORG}`), ctx, t); assert.equal(r.status, 503); assert.match(r.body.error, /try again/); assert.equal(ctx.store.map.size, 0);
  });
  test('a rule of the deployment\'s own gets the profile, the token and the request\'s ctx; without a rule anyone verified signs in', async () => {
    const t = tok(); ims({ [t]: { profile: { email: 'x@agency.example' } } }); const seen = [];
    const h = createHandler({ auth: imsAuth({ signIn: 'https://signin.example', allow: (profile, { token, ctx }) => { seen.push([profile.email, token === t, ctx.env.WHO]); return ctx.env.WHO === 'in'; } }) });
    assert.equal((await signIn(h, makeCtx({ env: { WHO: 'out' } }), t)).status, 403); assert.equal((await signIn(h, makeCtx({ env: { WHO: 'in' } }), t)).status, 200);
    assert.deepEqual(seen, [['x@agency.example', true, 'out'], ['x@agency.example', true, 'in']]);
    assert.equal((await signIn(createHandler({ auth: imsAuth({ signIn: 'https://signin.example' }) }), makeCtx(), t)).status, 200);
  });
  test('the developer\'s own token passes the same rule', async () => {
    const dev = tok(), out = tok(); ims({ [dev]: { profile: { email: 'dev@team.example' } }, [out]: { profile: { email: 'dev@elsewhere.example' } } });
    const h = handlerFor('@team.example');
    assert.equal((await call(h, makeCtx(), 'threads', { selector: 'h1' }, { devToken: dev })).status, 200);
    const r = await call(h, makeCtx(), 'threads', { selector: 'h1' }, { devToken: out }); assert.equal(r.status, 403); assert.equal(r.body.error, SIGNIN_DENIED);
  });
});
