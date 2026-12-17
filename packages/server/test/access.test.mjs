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
import http from 'node:http'; import os from 'node:os'; import path from 'node:path'; import { mkdtemp, writeFile, readdir } from 'node:fs/promises';
import { createHandler, handle } from '../src/handlers.mjs';
import { imsAuth, allowList, SIGNIN_DENIED, sessionOf, requestToken, pageHeaders } from '../src/auth-ims.mjs';
import { startServer, sweepSessions } from '../../node/server.mjs';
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

// A session says who and until when, never the token: the server keeps no IMS token. What a request does as the person elsewhere needs
// their token with that request (req.adobeToken, the header x-sl-adobe-token), taken only when it is that session's own person's.
describe('imsAuth: no token in a session; the person\'s own with a request', () => {
  let n = 0; const tok = (userId, ms = 20 * 3600e3, at = Date.now()) => `h.${Buffer.from(JSON.stringify({ user_id: userId, created_at: String(at), expires_in: String(ms) })).toString('base64url')}.f${n += 1}`;
  const realFetch = globalThis.fetch; after(() => { globalThis.fetch = realFetch; });
  const ADA = tok('u-ada'), SAM = tok('u-sam');
  const ims = () => { globalThis.fetch = async (u, init) => { const t = String(init?.headers?.authorization || '').replace(/^Bearer /, '');
    const p = { [ADA]: { email: 'ada@example.com', displayName: 'Ada', first_name: 'Ada', userId: 'u-ada' }, [SAM]: { email: 'sam@example.com', displayName: 'Sam', first_name: 'Sam', userId: 'u-sam' } }[t]; return p ? Response.json(p) : new Response('', { status: 401 }); }; };
  // a module's route that says what it was handed of the person (as a deployment's write route reads user.token)
  const probe = { name: 'probe', route: ({ route, user, ctx, ok }) => (route === 'probe' ? ok({ who: user.email, token: user.token || null, same: ctx.user === user }) : null) };
  const h = createHandler({ auth: imsAuth({ signIn: 'https://signin.example' }), modules: [probe] });
  const two = async () => { ims(); const ctx = makeCtx(); const ada = (await call(h, ctx, 'auth/session', { token: ADA })).body.session; const sam = (await call(h, ctx, 'auth/session', { token: SAM })).body.session; return { ctx, ada, sam }; };

  test('a session record holds who and its end, nothing else; the store holds no token', async () => {
    const { ctx, ada } = await two(); const rec = await ctx.store.get(`authsess:${ada}`);
    assert.deepEqual(Object.keys(rec).sort(), ['at', 'email', 'exp', 'first', 'name', 'userId']);
    const all = [...ctx.store.map.values()].join(' '); assert.ok(!all.includes(ADA) && !all.includes(SAM), 'no token anywhere in the store');
    assert.equal((await sessionOf(ctx, ada)).token, undefined);
  });
  test('a call with the session alone has no token; with the person\'s own token it has it for that call only', async () => {
    const { ctx, ada, sam } = await two();
    assert.deepEqual((await call(h, ctx, 'probe', {}, { sessionId: ada })).body, { who: 'ada@example.com', token: null, same: true });
    assert.deepEqual((await call(h, ctx, 'probe', {}, { sessionId: ada, adobeToken: ADA })).body, { who: 'ada@example.com', token: ADA, same: true });
    assert.equal((await call(h, ctx, 'probe', {}, { sessionId: ada })).body.token, null, 'the next call has none again');
    assert.equal((await call(h, ctx, 'probe', {}, { sessionId: sam, adobeToken: SAM })).body.token, SAM);
    const all = [...ctx.store.map.values()].join(' '); assert.ok(!all.includes(ADA) && !all.includes(SAM), 'still no token in the store');
  });
  test('another person\'s token with a session is refused, whoever sends it; so is one that is not a token, or has ended', async () => {
    const { ctx, ada, sam } = await two();
    const other = await call(h, ctx, 'probe', {}, { sessionId: ada, adobeToken: SAM }); assert.equal(other.status, 403); assert.equal(other.body.code, 'not_your_token'); assert.equal(other.body.token, undefined);
    assert.equal((await call(h, ctx, 'probe', {}, { sessionId: sam, adobeToken: ADA })).status, 403);
    assert.equal((await call(h, ctx, 'probe', {}, { sessionId: ada, adobeToken: 'not a token' })).body.code, 'not_your_token');
    assert.equal((await call(h, ctx, 'probe', {}, { sessionId: ada, adobeToken: { toString: () => ADA } })).body.code, 'not_your_token');
    const ended = await call(h, ctx, 'probe', {}, { sessionId: ada, adobeToken: tok('u-ada', 3600e3, Date.now() - 2 * 3600e3) }); assert.equal(ended.status, 403); assert.equal(ended.body.code, 'no_token');
    assert.equal(requestToken({ via: 'session', userId: '' }, ADA).code, 'not_your_token', 'a session that names no person takes no token');
    assert.equal(requestToken({ via: 'anonymous' }, ADA), null); assert.equal(requestToken({ via: 'session', userId: 'u-ada' }, undefined), null);
  });
  test('a record from before, still holding a token, is no session, and is removed when met', async () => {
    ims(); const sid = `as_${'c'.repeat(48)}`; const ctx = makeCtx({ seed: { [`authsess:${sid}`]: { token: ADA, email: 'ada@example.com', name: 'Ada', first: 'Ada', userId: 'u-ada', exp: Date.now() + 3600e3 } } });
    assert.equal((await call(h, ctx, 'probe', {}, { sessionId: sid })).status, 401); assert.equal(await ctx.store.get(`authsess:${sid}`), null); assert.ok(![...ctx.store.map.values()].join(' ').includes(ADA));
  });
  test('the hosts hand the header to the handler for that request, never allow it to a page\'s preflight', async () => {
    assert.equal(pageHeaders('content-type, X-SL-Adobe-Token, x-sl-session'), 'content-type, x-sl-session');
    const dir = await mkdtemp(path.join(os.tmpdir(), 'sd-token-')); let handed = null;
    const server = await startServer({ env: { PORT: '0', SL_STATE: dir }, llm: null, log: false, wrap: () => async (req) => { handed = req; return { status: 200, body: {} }; } }); const base = `http://127.0.0.1:${server.address().port}`;
    try { await realFetch(`${base}/api/probe`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-sl-adobe-token': ADA }, body: '{}' }); assert.equal(handed.adobeToken, ADA);
      await realFetch(`${base}/api/probe`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' }); assert.equal(handed.adobeToken, undefined);
      const pre = await realFetch(`${base}/api/probe`, { method: 'OPTIONS', headers: { 'access-control-request-headers': 'content-type, x-sl-adobe-token, x-sl-session' } }); assert.equal(pre.headers.get('access-control-allow-headers'), 'content-type, x-sl-session');
    } finally { server.close(); }
    const worker = makeWorker({ wrap: () => async (req) => { handed = req; return { status: 200, body: {} }; } }); const env = { SL_STATE: { get: async () => null, put: async () => {} } };
    await worker.fetch(new Request('https://w.example/api/probe', { method: 'POST', headers: { 'content-type': 'application/json', 'x-sl-adobe-token': SAM }, body: '{}' }), env, { waitUntil: () => {} }); assert.equal(handed.adobeToken, SAM);
    const pre = await worker.fetch(new Request('https://w.example/api/probe', { method: 'OPTIONS', headers: { 'access-control-request-headers': 'x-sl-adobe-token, content-type' } }), env, { waitUntil: () => {} }); assert.equal(pre.headers.get('access-control-allow-headers'), 'content-type');
  });
  test('the Node host removes ended sessions and records holding a token when it starts', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'sd-sweep-')); const f = (c) => path.join(dir, `authsess_as_${c.repeat(48)}.json`);
    await writeFile(f('a'), JSON.stringify({ email: 'a@example.com', exp: Date.now() + 3600e3 })); await writeFile(f('b'), JSON.stringify({ token: ADA, email: 'b@example.com', exp: Date.now() + 3600e3 }));
    await writeFile(f('c'), JSON.stringify({ email: 'c@example.com', exp: Date.now() - 1000 })); await writeFile(f('d'), 'null'); await writeFile(path.join(dir, 'threads_x.json'), '[]');
    assert.equal(await sweepSessions(dir), 3); assert.deepEqual((await readdir(dir)).sort(), [`authsess_as_${'a'.repeat(48)}.json`, 'threads_x.json']);
  });
});
