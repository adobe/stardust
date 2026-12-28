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
// The IMS clients whose tokens a deployment takes. imsAuth's `clients` (SL_IMS_CLIENTS in the environment) holds a sign-in, a token handed
// with one request and the developer's own token; forwardedAuth's own `clients` (SL_FORWARD_CLIENTS) holds a forwarded person's token.
// No client named: a token of any client is taken.
import { test, describe, after } from 'node:test';
import assert from 'node:assert/strict';
import { createHandler } from '../src/handlers.mjs';
import * as ims from '../src/auth-ims.mjs';
import * as fwd from '../src/auth-forwarded.mjs';
import { makeCtx, URL_ATTEND } from './helpers.mjs';

const { imsAuth, requestToken, tokenClient, clientList, CLIENT_DENIED } = ims; const { forwardedAuth } = fwd;
const realFetch = globalThis.fetch; after(() => { globalThis.fetch = realFetch; });
// a made-up token: its payload names the client it was issued to (or none), the person, and its end
let n = 0; const tok = (client, userId = 'u-ada') => `h.${Buffer.from(JSON.stringify({ ...(client == null ? {} : { client_id: client }), user_id: userId, created_at: String(Date.now()), expires_in: String(20 * 3600e3) })).toString('base64url')}.c${n += 1}`;
// a made-up IMS: it answers for every token with the person its payload names, and keeps the tokens it was asked about
const asked = []; globalThis.fetch = async (_u, init) => { const t = String(init?.headers?.authorization || '').replace(/^Bearer /, ''); asked.push(t);
  const id = JSON.parse(Buffer.from(t.split('.')[1], 'base64url')).user_id; return Response.json({ email: `${id.slice(2)}@example.com`, displayName: id, first_name: id, userId: id }); };
const call = (h, ctx, route, body = {}, extra = {}) => h({ method: 'POST', route, body: { url: URL_ATTEND, ...body }, query: {}, ...extra }, ctx);
// a module's route that says what it was handed of the person
const probe = { name: 'probe', route: ({ route, user, ok }) => (route === 'probe' ? ok({ who: user.email, token: user.token || null }) : null) };
const handler = (o = {}) => createHandler({ auth: imsAuth({ signIn: 'https://signin.example', ...o }), modules: [probe] });
const sessions = (ctx) => [...ctx.store.map.keys()].filter((k) => k.startsWith('authsess:')).length;
const LIST = { SL_IMS_CLIENTS: 'app-one, app-two' };
// what the server's log was told while something ran
const logged = async (run) => { const warn = console.warn; const said = []; console.warn = (...a) => { said.push(a.join(' ')); }; try { await run(); } finally { console.warn = warn; } return said.join('\n'); };

describe('the client a token names, and a list of clients', () => {
  test('a token\'s client is read from its payload: its client_id, or none', () => {
    assert.equal(tokenClient(tok('app-one')), 'app-one');
    for (const t of [tok(), tok(''), tok(17), 'opaque-token', '', undefined]) assert.equal(tokenClient(t), null);
  });
  test('a list is split at commas and white space; nothing given is no list', () => {
    for (const none of [undefined, null, '']) assert.equal(clientList(none), null);
    assert.deepEqual([...clientList('app-one, app-two\napp-three')], ['app-one', 'app-two', 'app-three']);
    assert.deepEqual([...clientList(['app-one', ' app-two '])], ['app-one', 'app-two']);
  });
});

describe('imsAuth: the IMS clients a sign-in takes', () => {
  test('with no list a token of any client signs in, and is taken with a request', async () => {
    const h = handler();
    for (const env of [{}, { SL_IMS_CLIENTS: '' }]) { const ctx = makeCtx({ env });
      for (const t of [tok('app-one'), tok('app-nine'), tok()]) { const r = await call(h, ctx, 'auth/session', { token: t }); assert.equal(r.status, 200);
        assert.equal((await call(h, ctx, 'probe', {}, { sessionId: r.body.session, adobeToken: t })).body.token, t); } }
  });
  test('with a list: a token of a listed client signs in; of another client, or naming none, it is refused and no session is kept', async () => {
    const h = handler(); const ctx = makeCtx({ env: LIST });
    for (const t of [tok('app-nine'), tok(), tok('APP-ONE'), tok('app-one,app-two')]) { const r = await call(h, ctx, 'auth/session', { token: t }); assert.equal(r.status, 403); assert.equal(r.body.error, CLIENT_DENIED); assert.equal(r.body.session, undefined); }
    assert.equal(sessions(ctx), 0);
    for (const t of [tok('app-one'), tok('app-two')]) assert.equal((await call(h, ctx, 'auth/session', { token: t })).status, 200);
    assert.equal(sessions(ctx), 2);
  });
  test('the list is asked of IMS first: a token it refuses is refused as signed out, whatever client it names', async () => {
    const real = globalThis.fetch; globalThis.fetch = async () => new Response('', { status: 401 });
    try { const r = await call(handler(), makeCtx({ env: LIST }), 'auth/session', { token: tok('app-nine') }); assert.equal(r.status, 401); assert.notEqual(r.body.error, CLIENT_DENIED); } finally { globalThis.fetch = real; }
    asked.length = 0; const t = tok('app-nine'); assert.equal((await call(handler(), makeCtx({ env: LIST }), 'auth/session', { token: t })).status, 403); assert.deepEqual(asked, [t]);
  });
  test('the list given as an option is the one that holds, whatever the environment names', async () => {
    const h = handler({ clients: ['app-one'] });
    for (const env of [{}, { SL_IMS_CLIENTS: 'app-two' }]) { const ctx = makeCtx({ env });
      assert.equal((await call(h, ctx, 'auth/session', { token: tok('app-one') })).status, 200); assert.equal((await call(h, ctx, 'auth/session', { token: tok('app-two') })).status, 403); assert.equal(sessions(ctx), 1); }
  });
  test('a token handed with one request is taken only when its client is listed', async () => {
    for (const [o, env] of [[{}, LIST], [{ clients: 'app-one app-two' }, {}]]) { const h = handler(o); const ctx = makeCtx({ env });
      const sid = (await call(h, ctx, 'auth/session', { token: tok('app-one') })).body.session; const mine = tok('app-two');
      assert.deepEqual((await call(h, ctx, 'probe', {}, { sessionId: sid, adobeToken: mine })).body, { who: 'ada@example.com', token: mine });
      for (const t of [tok('app-nine'), tok()]) { const r = await call(h, ctx, 'probe', {}, { sessionId: sid, adobeToken: t }); assert.equal(r.status, 403); assert.equal(r.body.code, 'not_your_token'); assert.equal(r.body.token, undefined); }
      assert.equal((await call(h, ctx, 'probe', {}, { sessionId: sid })).body.token, null, 'a call without a token is answered as before'); }
    const user = { via: 'session', userId: 'u-ada' };
    assert.deepEqual(requestToken(user, tok('app-one'), 'app-one').token.length > 0, true); assert.equal(requestToken(user, tok('app-nine'), 'app-one').code, 'not_your_token'); assert.equal(requestToken(user, tok(), 'app-one').code, 'not_your_token');
    assert.equal(requestToken(user, undefined, 'app-one'), null);
  });
  test('the developer\'s own token is held to the same list', async () => {
    const h = handler(); const ask = (env, t) => call(h, makeCtx({ env }), 'threads', { selector: 'h1' }, { devToken: t });
    assert.equal((await ask(LIST, tok('app-two', 'u-dev'))).status, 200);
    for (const t of [tok('app-nine', 'u-dev'), tok(undefined, 'u-dev')]) { const r = await ask(LIST, t); assert.equal(r.status, 403); assert.equal(r.body.error, CLIENT_DENIED); assert.equal((await ask(LIST, t)).status, 403, 'and the next time too'); }
    assert.equal((await ask({}, tok('app-nine', 'u-dev'))).status, 200, 'with no list, as before');
  });
  test('a list that is set and names no client takes no token, and the log says so', async () => {
    for (const set of [' ', ',', ' , ,\n', '"app-one"']) { const h = handler(); const ctx = makeCtx({ env: { SL_IMS_CLIENTS: set } }); let r;
      const said = await logged(async () => { r = await call(h, ctx, 'auth/session', { token: tok('app-one') }); });
      assert.equal(r.status, 403, JSON.stringify(set)); assert.equal(r.body.error, CLIENT_DENIED); assert.equal(sessions(ctx), 0);
      if (set === ' ') assert.match(said, /SL_IMS_CLIENTS.*no IMS client.*every Adobe token is refused/);
      assert.equal((await call(h, ctx, 'threads', { selector: 'h1' }, { devToken: tok('app-one', 'u-dev') })).status, 403);
      assert.equal(requestToken({ via: 'session', userId: 'u-ada' }, tok('app-one'), set).code, 'not_your_token'); }
    for (const odd of [[], [' '], 17, {}, true]) { const h = handler({ clients: odd }); assert.equal((await call(h, makeCtx(), 'auth/session', { token: tok('app-one') })).status, 403, JSON.stringify(odd)); }
  });
});

describe('forwardedAuth: the IMS clients a forwarded person\'s token may be of', () => {
  test('with no list of its own a forwarded token of any client is taken, whatever the sign-in\'s list names', async () => {
    const auth = forwardedAuth();
    for (const env of [{}, { SL_FORWARD_CLIENTS: '' }, LIST]) for (const t of [tok('svc-one'), tok('app-nine'), tok()]) assert.equal((await auth.user(makeCtx({ env }), { bearer: t })).via, 'forwarded');
  });
  test('with its list: a token of a listed client is the person; of another client, or naming none, it is refused once IMS has answered, and is not remembered', async () => {
    const auth = forwardedAuth(); const ctx = makeCtx({ env: { SL_FORWARD_CLIENTS: 'svc-one svc-two' } }); const good = tok('svc-two');
    const u = await auth.user(ctx, { bearer: good }); assert.equal(u.email, 'ada@example.com'); assert.equal(u.token, good); assert.equal(u.via, 'forwarded');
    for (const t of [tok('app-one'), tok()]) { asked.length = 0;
      assert.deepEqual(await auth.user(ctx, { bearer: t }), { error: CLIENT_DENIED, status: 401 }); assert.deepEqual(await auth.user(ctx, { bearer: t }), { error: CLIENT_DENIED, status: 401 }); assert.deepEqual(asked, [t, t]); }
    const own = forwardedAuth({ clients: ['svc-one'] });
    assert.equal((await own.user(makeCtx({ env: { SL_FORWARD_CLIENTS: 'svc-two' } }), { bearer: tok('svc-one') })).via, 'forwarded'); assert.deepEqual(await own.user(makeCtx(), { bearer: tok('svc-two') }), { error: CLIENT_DENIED, status: 401 });
  });
  test('its list that is set and names no client takes no forwarded token, and the log says so', async () => {
    const auth = forwardedAuth(); let r; const said = await logged(async () => { r = await auth.user(makeCtx({ env: { SL_FORWARD_CLIENTS: ' , ' } }), { bearer: tok('svc-one') }); });
    assert.deepEqual(r, { error: CLIENT_DENIED, status: 401 }); assert.match(said, /SL_FORWARD_CLIENTS.*no IMS client.*every Adobe token is refused/);
  });
  test('behind one handler the sign-in and the forwarded path hold each to its own list', async () => {
    const h = createHandler({ auth: forwardedAuth({ clients: 'svc-one', otherwise: imsAuth({ signIn: 'https://signin.example', clients: 'app-one' }) }), modules: [probe] }); const ctx = makeCtx();
    const made = await call(h, ctx, 'auth/session', { token: tok('app-one') }); assert.equal(made.status, 200); const sid = made.body.session;
    assert.equal((await call(h, ctx, 'auth/session', { token: tok('svc-one') })).status, 403);
    const mine = tok('app-one'); assert.equal((await call(h, ctx, 'probe', {}, { sessionId: sid, adobeToken: mine })).body.token, mine);
    assert.equal((await call(h, ctx, 'probe', {}, { sessionId: sid, adobeToken: tok('svc-one') })).body.code, 'not_your_token');
    const sent = tok('svc-one', 'u-sam'); assert.deepEqual((await call(h, ctx, 'probe', {}, { bearer: sent })).body, { who: 'sam@example.com', token: sent });
    const no = await call(h, ctx, 'probe', {}, { bearer: tok('app-one', 'u-sam') }); assert.equal(no.status, 401); assert.equal(no.body.error, CLIENT_DENIED);
  });
});
