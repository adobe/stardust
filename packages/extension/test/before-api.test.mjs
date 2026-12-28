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
// Tests the background's beforeApi request copies, returned changes and refusals before fetch.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { runInNewContext } from 'node:vm';
import { applyBeforeApi } from '../before-api.js';

const api = 'https://api.example';
const input = () => ({ api, url: new URL(`${api}/api/start?old=1`), req: { method: 'POST', headers: { 'content-type': 'application/json', 'x-sl-session': 'session' }, body: 'old', credentials: 'omit', cache: 'no-store' }, sender: { tab: { id: 1 } } });
const run = (plugins, values = input()) => applyBeforeApi(plugins, values);
const sent = async (plugins, values = input()) => { const fetches = []; const fetch = async (...args) => { fetches.push(args); }; const c = await run(plugins, values); if (!c.reply) await fetch(c.url.href, c.req); return { c, fetches }; };

test('a plugin that returns nothing changes nothing and receives copies', async () => {
  const values = input(); let seen;
  const c = await run([{ beforeApi(x) { seen = x; } }], values);
  assert.notEqual(seen.url, values.url); assert.notEqual(seen.req, values.req); assert.notEqual(seen.req.headers, values.req.headers);
  assert.equal(c.url.href, values.url.href); assert.deepEqual(c.req, values.req); assert.notEqual(c.req, values.req); assert.notEqual(c.req.headers, values.req.headers);
});

test('returned headers are added and may replace the session header', async () => {
  const c = await run([{ beforeApi() { return { headers: { 'x-extra': 'yes', 'x-sl-session': 'replacement' } }; } }]);
  assert.deepEqual(c.req.headers, { 'content-type': 'application/json', 'x-sl-session': 'replacement', 'x-extra': 'yes' });
});

test('a returned header value with characters up to U+00FF is accepted unchanged', async () => {
  const c = await run([{ beforeApi() { return { headers: { value: 'café ÿ' } }; } }]);
  assert.equal(c.req.headers.value, 'café ÿ');
});

test('returned header entries are read once and keep the first value', async () => {
  let reads = 0;
  const headers = { get changing() { reads += 1; return reads === 1 ? 'first' : 42; } };
  const c = await run([{ beforeApi() { return { headers }; } }]);
  assert.equal(c.req.headers.changing, 'first'); assert.equal(reads, 1);
});

test('a returned header getter may delete itself after its value is read', async () => {
  const headers = {};
  Object.defineProperty(headers, 'deleted', { configurable: true, enumerable: true, get() { delete headers.deleted; return 'kept'; } });
  const c = await run([{ beforeApi() { return { headers }; } }]);
  assert.equal(c.req.headers.deleted, 'kept');
});

test('__proto__ is added as an own header and prevents a later body change', async () => {
  const headers = {};
  Object.defineProperty(headers, '__proto__', { enumerable: true, value: 'header' });
  const c = await run([{ beforeApi() { return { headers }; } }]);
  assert.equal(Object.hasOwn(c.req.headers, '__proto__'), true); assert.equal(c.req.headers.__proto__, 'header');
  await assert.rejects(() => run([
    { beforeApi() { return { headers }; } },
    { beforeApi() { return { body: 'later' }; } },
  ]), /beforeApi body cannot change after.*headers/);
});

test('a plain returned headers object from another realm is accepted', async () => {
  const c = await run([{ beforeApi() { return { headers: runInNewContext('({ a: "b" })') }; } }]);
  assert.equal(c.req.headers.a, 'b');
});

test('empty returned headers do not prevent later body or URL changes', async () => {
  const c = await run([
    { beforeApi() { return { headers: {} }; } },
    { beforeApi() { return { body: 'later', url: '/later' }; } },
  ]);
  assert.equal(c.req.body, 'later'); assert.equal(c.url.href, `${api}/later`);
});

test('a later plugin cannot change the body after headers were added', async () => {
  await assert.rejects(() => run([
    { beforeApi() { return { headers: { confirmed: 'yes' } }; } },
    { beforeApi() { return { body: 'later' }; } },
  ]), /beforeApi body cannot change after.*headers/);
});

test('a later plugin cannot change the URL after headers were added', async () => {
  await assert.rejects(() => run([
    { beforeApi() { return { headers: { confirmed: 'yes' } }; } },
    { beforeApi() { return { url: '/later' }; } },
  ]), /beforeApi URL cannot change after.*headers/);
});

test('a plugin may add headers and change the body and URL in one answer', async () => {
  const c = await run([{ beforeApi() { return { headers: { confirmed: 'yes' }, body: 'confirmed', url: '/confirmed' }; } }]);
  assert.equal(c.req.headers.confirmed, 'yes'); assert.equal(c.req.body, 'confirmed'); assert.equal(c.url.href, `${api}/confirmed`);
});

test('a later plugin may add more headers after headers were added', async () => {
  const c = await run([
    { beforeApi() { return { headers: { confirmed: 'yes' } }; } },
    { beforeApi() { return { headers: { later: 'yes' } }; } },
  ]);
  assert.equal(c.req.headers.confirmed, 'yes'); assert.equal(c.req.headers.later, 'yes');
});

test('a later plugin may reply after headers were added', async () => {
  const reply = { status: 204, text: '' };
  const c = await run([
    { beforeApi() { return { headers: { confirmed: 'yes' } }; } },
    { beforeApi() { return { reply }; } },
  ]);
  assert.deepEqual(c, { reply });
});

test('a body change before headers are added is allowed', async () => {
  const c = await run([
    { beforeApi() { return { body: 'before' }; } },
    { beforeApi() { return { headers: { confirmed: 'yes' } }; } },
  ]);
  assert.equal(c.req.body, 'before'); assert.equal(c.req.headers.confirmed, 'yes');
});

test('a reply ends plugin application without fetching or calling later plugins', async () => {
  let later = false; const reply = { status: 204, text: '' };
  const { c, fetches } = await sent([{ beforeApi() { return { reply }; } }, { beforeApi() { later = true; } }]);
  assert.deepEqual(c, { reply }); assert.equal(later, false); assert.deepEqual(fetches, []);
});

for (const [name, reply] of [['boolean', true], ['string', 'text']]) test(`a truthy ${name} reply ends plugin application without fetching`, async () => {
  let later = false;
  const { c, fetches } = await sent([{ beforeApi() { return { reply }; } }, { beforeApi() { later = true; } }]);
  assert.deepEqual(c, { reply }); assert.equal(later, false); assert.deepEqual(fetches, []);
});

test('a falsy reply is ignored', async () => {
  const order = [];
  const c = await run([
    { beforeApi() { order.push('falsy'); return { reply: 0 }; } },
    { beforeApi() { order.push('last'); return { body: 'kept going' }; } },
  ]);
  assert.deepEqual(order, ['falsy', 'last']); assert.equal(c.req.body, 'kept going');
});

test('an answer that is not an object changes nothing', async () => {
  const values = input(); const c = await run([{ beforeApi() { return 'nothing'; } }], values);
  assert.equal(c.url.href, values.url.href); assert.deepEqual(c.req, values.req);
});

test('a returned string body replaces the request body', async () => {
  const c = await run([{ beforeApi() { return { body: 'new' }; } }]);
  assert.equal(c.req.body, 'new');
});

test('inherited url and body values are applied', async () => {
  const c = await run([{ beforeApi() { return Object.create({ url: '/inherited', body: 'inherited' }); } }]);
  assert.equal(c.url.href, `${api}/inherited`); assert.equal(c.req.body, 'inherited');
});

test('url and body getters are each read once', async () => {
  let urls = 0; let bodies = 0;
  const c = await run([{ beforeApi() { return { get url() { urls += 1; return '/getter'; }, get body() { bodies += 1; return 'getter'; } }; } }]);
  assert.equal(c.url.href, `${api}/getter`); assert.equal(c.req.body, 'getter'); assert.equal(urls, 1); assert.equal(bodies, 1);
});

test('reply and headers getters are each read once', async () => {
  let replies = 0; let headers = 0;
  const c = await run([{ beforeApi() { return { get reply() { replies += 1; return 0; }, get headers() { headers += 1; return { added: 'yes' }; } }; } }]);
  assert.equal(c.req.headers.added, 'yes'); assert.equal(replies, 1); assert.equal(headers, 1);
});

test('undefined url and body values are ignored', async () => {
  const values = input(); const c = await run([{ beforeApi() { return { url: undefined, body: undefined }; } }], values);
  assert.equal(c.url.href, values.url.href); assert.equal(c.req.body, values.req.body);
});

test('a relative same-origin URL resolves against the current address', async () => {
  const c = await run([{ beforeApi() { return { url: 'plain?new=1' }; } }]);
  assert.equal(c.url.href, `${api}/api/plain?new=1`);
});

describe('accepted plugin URLs', () => {
  for (const [name, url, href] of [
    ['an absolute address on the server', 'https://api.example/absolute', `${api}/absolute`],
    ['a URL object', new URL('https://api.example/object'), `${api}/object`],
    ['the default port written out', 'https://api.example:443/default', `${api}/default`],
  ]) test(`accepts ${name}`, async () => {
    const c = await run([{ beforeApi() { return { url }; } }]);
    assert.equal(c.url.href, href);
  });
});

describe('refused plugin URLs', () => {
  for (const [name, url, error] of [
    ['another origin', 'https://other.example/next', /only sends requests to its own server/],
    ['a URL object on another origin', new URL('https://other.example/object'), /only sends requests to its own server/],
    ['another port', 'https://api.example:444/next', /only sends requests to its own server/],
    ['another scheme', 'http://api.example/next', /must use the server's scheme/],
    ['blob with the server origin', 'blob:https://api.example/id', /must use the server's scheme/],
    ['user information', 'https://user:pass@api.example/next', /must not contain user information/],
    ['a fragment', 'https://api.example/next#part', /must not contain #/],
    ['a bare fragment', '#', /must not contain #/],
    ['an empty string', '', /must not be empty/],
    ['only white space', ' \t\n ', /must not be empty/],
    ['only a control character', '\u0001', /must not be empty/],
    ['a protocol-relative other host', '//host/path', /only sends requests to its own server/],
    ['a backslash other host', String.raw`\\host\path`, /only sends requests to its own server/],
    ['a value that is not an address', {}, /Not an address/],
    ['null', null, /Not an address/],
    ['an unparsable string', 'http://[', /Not an address/],
  ]) test(`refuses ${name} before fetch`, async () => {
    await assert.rejects(() => run([{ beforeApi() { return { url }; } }]), error);
  });
});

test('a server at the origin root permits any same-origin path', async () => {
  const c = await run([{ beforeApi() { return { url: '/any/path' }; } }]);
  assert.equal(c.url.href, `${api}/any/path`);
});

describe('plugin URLs under a configured server path', () => {
  const values = () => {
    const result = input(); result.api = `${api}/base`; result.url = new URL(`${api}/base/start`); return result;
  };

  for (const [name, url, href] of [
    ['the configured path itself', '/base', `${api}/base`],
    ['a path below it', '/base/next', `${api}/base/next`],
    ['a dot segment that remains below it', '/base/one/../next', `${api}/base/next`],
  ]) test(`accepts ${name}`, async () => {
    const c = await run([{ beforeApi() { return { url }; } }], values());
    assert.equal(c.url.href, href);
  });

  for (const [name, url] of [
    ['a sibling with the same prefix', '/base-other'],
    ['the origin root', '/'],
    ['a parent dot segment', '/base/../outside'],
    ['an escaped parent dot segment', '/base/%2e%2e/outside'],
    ['a relative path that escapes', '../../outside'],
  ]) test(`refuses ${name}`, async () => {
    await assert.rejects(() => run([{ beforeApi() { return { url }; } }], values()), /only sends requests to its own server/);
  });
});

test('in-place URL, body and header changes are not sent', async () => {
  let called = false; const values = input();
  const c = await run([{ beforeApi({ url, req }) { called = true; url.pathname = '/changed'; req.body = 'changed'; req.headers.changed = 'yes'; } }], values);
  assert.equal(called, true); assert.equal(c.url.href, values.url.href); assert.deepEqual(c.req, values.req);
});

test('an array body changed in place by a plugin is not sent', async () => {
  const values = input(); values.req.body = ['old'];
  const c = await run([{ beforeApi({ req }) { req.body[0] = 'changed'; req.body.push('more'); } }], values);
  assert.deepEqual(c.req.body, ['old']); assert.deepEqual(values.req.body, ['old']); assert.notEqual(c.req.body, values.req.body);
});

test('two plugins see returned body and URL changes in order and the later return wins', async () => {
  const order = [];
  const c = await run([
    { beforeApi() { order.push('first'); return { url: '/first?one=1', body: 'first' }; } },
    { beforeApi({ url, req }) { order.push('second'); assert.equal(url.href, `${api}/first?one=1`); assert.equal(req.body, 'first'); return { url: '/second?two=2', body: 'second' }; } },
  ]);
  assert.deepEqual(order, ['first', 'second']); assert.equal(c.url.href, `${api}/second?two=2`); assert.equal(c.req.body, 'second');
});

test('a plugin exception reaches the caller and nothing is fetched', async () => {
  await assert.rejects(() => run([{ beforeApi() { throw new Error('plugin stopped'); } }]), /plugin stopped/);
});

test('later changes to retained plugin inputs do not change the result', async () => {
  let held; const c = await run([{ beforeApi(x) { held = x; } }]);
  held.url.pathname = '/later'; held.req.body = 'later'; held.req.headers.later = 'yes';
  assert.equal(c.url.href, `${api}/api/start?old=1`); assert.equal(c.req.body, 'old'); assert.equal(c.req.headers.later, undefined);
});

test('plugins cannot change method, credentials or cache', async () => {
  const c = await run([{ beforeApi({ req }) { req.method = 'DELETE'; req.credentials = 'include'; req.cache = 'reload'; return { method: 'DELETE', credentials: 'include', cache: 'reload', body: 'new' }; } }]);
  assert.equal(c.req.method, 'POST'); assert.equal(c.req.credentials, 'omit'); assert.equal(c.req.cache, 'no-store'); assert.equal(c.req.body, 'new');
});

test('a returned body that is not a string is refused before fetch', async () => {
  await assert.rejects(() => run([{ beforeApi() { return { body: 42 }; } }]), /body must be a string/);
});

test('a returned null body is refused before fetch', async () => {
  await assert.rejects(() => run([{ beforeApi() { return { body: null }; } }]), /body must be a string/);
});

for (const [name, method] of [['a request with no method', undefined], ['a GET request', 'GET'], ['a HEAD request', 'HEAD']]) {
  test(`a returned body is refused for ${name}`, async () => {
    const values = input(); delete values.req.body;
    if (method === undefined) delete values.req.method; else values.req.method = method;
    await assert.rejects(() => run([{ beforeApi() { return { body: 'not allowed' }; } }], values), /beforeApi body cannot be used with GET or HEAD requests/);
  });
}

describe('refused returned headers', () => {
  for (const [name, headers] of [
    ['null', null],
    ['a string', 'header'],
    ['an array', []],
    ['a non-plain object', new URL(api)],
    ['an object with a custom prototype', Object.create({ inherited: 'yes' })],
    ['an empty name', { '': 'value' }],
    ['a name with a blank', { 'bad name': 'value' }],
    ['a number value', { bad: 42 }],
    ['a null value', { bad: null }],
    ['a function value', { bad: () => {} }],
    ['a value with a line break', { bad: 'one\ntwo' }],
    ['a value with a carriage return', { bad: 'one\rtwo' }],
    ['a value with a NUL', { bad: 'one\0two' }],
    ['a value with a character above U+00FF', { bad: 'one€two' }],
  ]) test(`refuses ${name} before fetch`, async () => {
    await assert.rejects(() => run([{ beforeApi() { return { headers }; } }]), {
      message: "A plugin's beforeApi headers must be a plain object with HTTP token names and Latin-1 string values without line breaks or NUL.",
    });
  });
});

test('a plugin is told whether the request goes to the person\'s own server; elsewhere a header of its that carries a session or a token is not added', async () => {
  let seen; const plugin = { beforeApi(x) { seen = x.own; return { headers: { 'x-sl-gh-token': 'gh-1', 'x-sl-adobe-token': 'adobe-1', 'x-sl-session': 'as_2', Authorization: 'Bearer gh-1', 'x-sl-confirmed': '1' } }; } };
  const plain = () => { const v = input(); delete v.req.headers['x-sl-session']; return v; };
  const own = await run([plugin], { ...plain(), own: true }); assert.equal(seen, true);
  assert.deepEqual(own.req.headers, { 'content-type': 'application/json', 'x-sl-gh-token': 'gh-1', 'x-sl-adobe-token': 'adobe-1', 'x-sl-session': 'as_2', Authorization: 'Bearer gh-1', 'x-sl-confirmed': '1' });
  const { c, fetches } = await sent([plugin], { ...plain(), own: false }); assert.equal(seen, false);
  assert.deepEqual(c.req.headers, { 'content-type': 'application/json', 'x-sl-confirmed': '1' }); assert.deepEqual(fetches[0][1].headers, { 'content-type': 'application/json', 'x-sl-confirmed': '1' });
});
