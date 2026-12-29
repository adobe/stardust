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
// The server a sign-in is for (signin.js): what a server's address may be, what the sign-in website is told and what its answer must say
// before the token is posted, and which server the session, the Adobe token, the GitHub token and the usage data keys are for.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { createSignin, serverOf, local } from '../signin.js';

const A = 'https://stardust.example'; const B = 'https://other.example'; const HERE = 'http://127.0.0.1:4330'; const SITE = 'https://signin.example';
const TOKEN = 'adobe-token-1'; const STATE = 'ab'.repeat(16);
// Chrome's storage and tabs as far as signin.js uses them, and the servers: each asks for a sign-in on SITE unless `open` names it; every
// request is kept with what of the person's it carried
function world({ api = A, open = [] } = {}) { const data = { local: {}, session: {}, sync: { api } }; const tabs = []; const calls = []; const told = []; let at = 1e12;
  const area = (d) => ({ get: async (k) => ({ [k]: d[k] }), set: async (v) => { Object.assign(d, v); }, remove: async (k) => { delete d[k]; } });
  const fetch = async (url, init = {}) => { const u = new URL(url); const body = init.body ? JSON.parse(init.body) : {}; calls.push({ to: u.origin, route: u.pathname, token: body.token || null, session: init.headers?.['x-sl-session'] || null });
    const json = (o) => ({ ok: true, json: async () => o });
    if (u.pathname === '/api/auth/config') return json(open.includes(u.origin) ? { required: false, signIn: null } : { required: true, signIn: `${SITE}/` });
    if (u.pathname === '/api/auth/session') return json({ session: `as_${calls.length}`, name: 'Kim Lee', first: 'Kim', email: 'kim@corp.example', exp: at + 3600e3 });
    return json({}); };
  const chrome = { storage: { local: area(data.local), session: area(data.session), sync: area(data.sync) }, tabs: { create: async (t) => { tabs.push(t); return { id: 7 }; } }, runtime: { id: 'the-extension' } };
  const signin = createSignin({ api: chrome, apiBase: async () => serverOf(data.sync.api), fetch, now: () => at, hex: () => STATE, tell: (a) => told.push(a ? a.email : null) });
  const posted = () => calls.filter((c) => c.route === '/api/auth/session'); const answer = (m) => signin.finish({ type: 'sl-signin', token: TOKEN, state: STATE, ...m }, { origin: SITE, tab: { id: 7 } });
  return { data, tabs, calls, told, signin, posted, answer, later: (ms) => { at += ms; }, options: (v) => { data.sync.api = v; } }; }
const opened = (w) => new URL(w.tabs.at(-1).url);

describe('a server\'s address', () => {
  test('is https, or http on this computer, kept without its last slash', () => {
    for (const [given, kept] of [[A, A], [`${A}/`, A], [` ${A}/ `, A], [`${A}/live`, `${A}/live`], [HERE, HERE], ['http://localhost:4330/', 'http://localhost:4330'], ['http://localhost', 'http://localhost'], ['http://127.0.0.1', 'http://127.0.0.1']]) assert.equal(serverOf(given), kept, given);
    assert.ok(local(HERE)); assert.ok(local('http://localhost:8787')); assert.ok(!local(A)); assert.ok(!local('https://127.0.0.1:4330')); });
  test('anything else is no server: http elsewhere, a name that only starts like this computer\'s, a user in it, a query, no address', () => {
    for (const given of ['http://stardust.example', 'http://stardust.example:4330', 'http://192.168.1.20:4330', 'http://127.0.0.1.stardust.example', 'http://localhost.stardust.example:4330', 'http://localhost@stardust.example', 'http://127.0.0.1:4330@stardust.example',
      'https://kim:word@stardust.example', 'https://stardust.example/?a=1', 'https://stardust.example/#a', 'ftp://127.0.0.1', 'javascript:alert(1)', 'stardust.example', 'https://', '', null, undefined]) assert.equal(serverOf(given), '', String(given)); });
});

describe('a sign-in', () => {
  test('opens the server\'s sign-in website with this extension\'s id, a nonce and the server the sign-in is for', async () => {
    const w = world(); await w.signin.start(3); const u = opened(w);
    assert.equal(u.origin, SITE); assert.deepEqual(Object.fromEntries(u.searchParams), { ext: 'the-extension', state: STATE, api: A }); assert.equal(w.tabs[0].openerTabId, 3);
    assert.deepEqual(w.posted(), [], 'nothing is posted before the website answers'); });
  test('the token is posted to the server the website\'s answer names, when it is the one that was asked for; the session is kept with it', async () => {
    const w = world(); await w.signin.start(null); const r = await w.answer({ api: A });
    assert.deepEqual(r.reply, { name: 'Kim Lee', email: 'kim@corp.example' }); assert.deepEqual(w.posted().map((c) => [c.to, c.token]), [[A, TOKEN]]);
    assert.equal(w.data.local.auth.api, A); assert.equal(w.data.session.adobe.api, A); assert.equal(w.data.session.adobe.token, TOKEN);
    assert.equal((await w.signin.session(A)).session, w.data.local.auth.session); assert.equal(await w.signin.adobe(A), TOKEN); assert.deepEqual(w.told, ['kim@corp.example']); });
  test('an answer that names another server, or none, posts nothing and keeps nothing', async () => {
    for (const m of [{ api: B }, {}, { api: '' }, { api: `${A}/` }, { api: [A] }]) { const w = world(); await w.signin.start(null); const r = await w.answer(m);
      assert.match(r.reply.error, /not .* for the Stardust server/); assert.deepEqual(w.posted(), [], JSON.stringify(m)); assert.equal(w.data.local.auth, undefined); assert.equal(w.data.session.adobe, undefined);
      assert.equal((await w.answer({ api: A })).reply.error, 'This sign-in was not started from the Stardust toolbar.', 'the nonce is used once'); assert.deepEqual(w.posted(), []); } });
  test('the options name another server while the website is open: the token goes to the one that was asked for, and is not for the new one', async () => {
    const w = world(); await w.signin.start(null); w.options(B); await w.answer({ api: A });
    assert.deepEqual(w.posted().map((c) => c.to), [A]); assert.equal(await w.signin.session(B), null); assert.equal(await w.signin.session(), null); assert.equal(await w.signin.adobe(B), null); });
  test('an answer from another origin than the server\'s sign-in website, with another nonce, or after fifteen minutes is refused', async () => {
    const w = world(); await w.signin.start(null);
    assert.equal((await w.signin.finish({ type: 'sl-signin', token: TOKEN, state: STATE, api: A }, { origin: 'https://elsewhere.example' })).reply.error, 'Not the sign-in website of this Stardust server.');
    assert.equal((await w.answer({ api: A, state: 'cd'.repeat(16) })).reply.error, 'This sign-in was not started from the Stardust toolbar.');
    w.later(16 * 60e3); assert.equal((await w.answer({ api: A })).reply.error, 'This sign-in was not started from the Stardust toolbar.'); assert.deepEqual(w.posted(), []); });
  test('an answer that names no server at all is refused in words that say the sign-in website is older than this extension', async () => {
    const w = world(); await w.signin.start(null); const r = await w.answer({});
    assert.match(r.reply.error, /older than this extension/); assert.match(r.reply.error, /Nothing was sent/); assert.deepEqual(w.posted(), []); assert.equal(w.data.local.auth, undefined); });
  test('the token is posted so that it follows no redirect: an answer that sends it on is taken as the server not reached', async () => {
    const seen = []; const data = { local: {}, session: {}, sync: { api: A } }; const area = (d) => ({ get: async (k) => ({ [k]: d[k] }), set: async (v) => { Object.assign(d, v); }, remove: async (k) => { delete d[k]; } });
    const fetch = async (url, init = {}) => { const u = new URL(url); seen.push({ route: u.pathname, redirect: init.redirect || null }); const json = (o) => ({ ok: true, json: async () => o });
      return json(u.pathname === '/api/auth/config' ? { required: true, signIn: `${SITE}/` } : { session: 'as_1', name: 'Kim Lee', first: 'Kim', email: 'kim@corp.example', exp: 1e12 + 3600e3 }); };
    const chrome = { storage: { local: area(data.local), session: area(data.session), sync: area(data.sync) }, tabs: { create: async () => ({ id: 7 }) }, runtime: { id: 'the-extension' } };
    const signin = createSignin({ api: chrome, apiBase: async () => A, fetch, now: () => 1e12, hex: () => STATE });
    await signin.start(null); const r = await signin.finish({ type: 'sl-signin', token: TOKEN, state: STATE, api: A }, { origin: SITE, tab: { id: 7 } });
    assert.equal(r.done, true); assert.deepEqual(seen.filter((c) => c.route === '/api/auth/session'), [{ route: '/api/auth/session', redirect: 'error' }]); });
  test('a server whose address is not one opens no sign-in', async () => { const w = world({ api: 'http://stardust.example' }); await w.signin.start(null); assert.deepEqual(w.tabs, []); assert.deepEqual(w.calls, []); });
});

describe('what the person holds, after a sign-in', () => {
  const signedIn = async (o) => { const w = world(o); await w.signin.start(null); await w.answer({ api: w.data.sync.api }); w.calls.length = 0; return w; };
  test('with another server in the options, nothing is for it: no session, no Adobe token, not the GitHub token or the usage data keys, and nothing is sent', async () => {
    const w = await signedIn(); w.options(B);
    assert.equal(await w.signin.session(B), null); assert.equal(await w.signin.session(), null); assert.equal(await w.signin.adobe(B), null); assert.equal(await w.signin.own(B), false);
    assert.deepEqual(w.calls.filter((c) => c.token || c.session), [], 'no request carried the token or the session');
    assert.ok(w.data.local.auth.session, 'the session is kept for its own server'); assert.equal((await w.signin.session(A)).api, A); });
  test('the options name the first server again: the session and the token are for it as before', async () => {
    const w = await signedIn(); w.options(B); w.options(A); assert.equal((await w.signin.session()).email, 'kim@corp.example'); assert.equal(await w.signin.adobe(A), TOKEN); assert.equal(await w.signin.own(A), true); });
  test('a sign-in for the new server replaces the first, and the first server gets nothing of it', async () => {
    const w = await signedIn(); w.options(B); await w.signin.start(null); await w.answer({ api: B });
    assert.deepEqual(w.posted().map((c) => c.to), [B]); assert.equal(w.data.local.auth.api, B); assert.equal(await w.signin.session(A), null); assert.equal(await w.signin.adobe(A), null); });
  test('the session ends shortly before its time, and with its token: it is ended at its own server and every tab is told', async () => {
    const w = await signedIn(); const sid = w.data.local.auth.session; delete w.data.session.adobe; assert.equal(await w.signin.session(A), null);
    assert.deepEqual(w.calls, [{ to: A, route: '/api/auth/logout', token: null, session: sid }]); assert.equal(w.data.local.auth, undefined); assert.equal(w.told.at(-1), null);
    const v = await signedIn(); v.later(3600e3 - 30e3); assert.equal(await v.signin.session(A), null); assert.equal(await v.signin.adobe(A), null); });
  test('signing out ends the session at the server it was made with, whatever the options name now', async () => {
    const w = await signedIn(); const sid = w.data.local.auth.session; w.options(B); await w.signin.signOut();
    assert.deepEqual(w.calls, [{ to: A, route: '/api/auth/logout', token: null, session: sid }]); assert.equal(w.data.local.auth, undefined); assert.equal(w.data.session.adobe, undefined); });
});

describe('the GitHub token and the usage data keys, with no sign-in', () => {
  test('a server on this computer that asks for no sign-in is the person\'s own', async () => { const w = world({ api: HERE, open: [HERE] }); assert.equal(await w.signin.own(HERE), true); });
  test('a server elsewhere that asks for no sign-in is not, nor one on this computer that asks for one, nor no server', async () => {
    const w = world({ api: B, open: [B] }); assert.equal(await w.signin.own(B), false);
    const v = world({ api: HERE }); assert.equal(await v.signin.own(HERE), false); assert.equal(await v.signin.own(''), false); });
});
