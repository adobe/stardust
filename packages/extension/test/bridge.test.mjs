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
// The bridge (bridge.js), run here as the browser runs it in a document, with a window and an extension made for the test: it asks the
// background first whether its document may have the overlay, passes nothing either way before a yes, gives the overlay its values when
// the overlay's file asks, takes itself out on a no, and connects again when the page comes back from the back-forward cache.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';

const SOURCE = await readFile(new URL('../bridge.js', import.meta.url), 'utf8');
const tick = () => new Promise((ok) => { setTimeout(ok, 0); });

// a document as the bridge meets it: `said` what it told the page, `ports` its connections (each: `sent` what it posted, `say` an answer
// of the background's, `closed`), `page(data)` a message of the page's own, `told(m)` a message of the background's (→ its reply, or
// undefined while none came), `fire(type, event)` an event on the window, `listening()` how many listeners it holds
function documentWith() { const win = new Map(); const said = []; const ports = []; const runtime = new Set(); const stored = [];
  const window = { addEventListener(type, fn) { if (!win.has(type)) win.set(type, new Set()); win.get(type).add(fn); }, removeEventListener(type, fn) { win.get(type)?.delete(fn); }, postMessage(m) { said.push(m); } };
  const chrome = { runtime: { id: 'made-for-the-test',
    connect() { const heard = new Set(); const gone = new Set(); const port = { sent: [], closed: false, postMessage(m) { if (port.closed) throw new Error('Attempting to use a disconnected port object'); port.sent.push(m); }, onMessage: { addListener: (fn) => heard.add(fn) }, onDisconnect: { addListener: (fn) => gone.add(fn) }, disconnect() { port.closed = true; },
      say(m) { for (const fn of heard) fn(m); }, drop() { port.closed = true; for (const fn of gone) fn(); } }; ports.push(port); return port; },
    onMessage: { addListener: (fn) => runtime.add(fn), removeListener: (fn) => runtime.delete(fn) }, get lastError() { return undefined; } },
    storage: { local: { set: (v) => { stored.push(v); } } } };
  runInNewContext(SOURCE, { window, chrome, navigator: { webdriver: false }, document: {}, Element: class {}, setInterval: (fn, ms) => { const t = setInterval(fn, ms); t.unref(); return t; }, clearInterval, setTimeout, clearTimeout, Promise, console });
  return { window, said, ports, stored, page: (data) => { for (const fn of [...(win.get('message') || [])]) fn({ source: window, data }); }, fire: (type, e = {}) => { for (const fn of [...(win.get(type) || [])]) fn(e); },
    told: (m) => { let reply; for (const fn of [...runtime]) fn(m, {}, (r) => { reply = { said: r }; }); return () => reply; },
    listening: () => [...win.values()].reduce((n, s) => n + s.size, 0) + runtime.size }; }
const plain = (x) => JSON.parse(JSON.stringify(x));

test('the bridge asks the background first, and passes nothing either way before a yes', async () => {
  const d = documentWith(); assert.equal(d.ports.length, 1); assert.deepEqual(plain(d.ports[0].sent), [{ hello: true }]);
  d.page({ __sl: 'req', id: 'r1', url: 'https://api.example/api/identify' }); d.page({ __sl: 'shown', on: true }); d.page({ __sl: 'wall-out', data: { type: 'wall-apply' } }); d.page({ __sl: 'name', name: 'Sam' });
  d.told({ __slRelay: { type: 'wall-apply' } }); d.told({ __slZoom: 2 }); d.told({ __slAuth: { me: { name: 'Sam' } } }); await tick();
  assert.deepEqual(plain(d.ports[0].sent), [{ hello: true }]); assert.deepEqual(d.said, []); assert.deepEqual(d.stored, []);
  d.ports[0].say({ hello: true }); await tick();
  // (what the page asked meanwhile goes on now, in its order; what the background said meanwhile is not said later)
  assert.deepEqual(plain(d.ports[0].sent), [{ hello: true }, { id: 'r1', url: 'https://api.example/api/identify' }, { shown: true }, { wallcast: { type: 'wall-apply' } }]); assert.deepEqual(d.said, []);
  d.told({ __slZoom: 2 }); d.ports[0].say({ id: 'r1', done: true, text: '{}' }); d.page({ __sl: 'name', name: 'Sam' });
  assert.deepEqual(plain(d.said), [{ __sl: 'zoom', z: 2 }, { __sl: 'res', id: 'r1', done: true, text: '{}' }]); assert.deepEqual(plain(d.stored), [{ name: 'Sam' }]); });

test('the overlay\'s values go to the overlay when its file asks, once the background has said yes', async () => {
  const d = documentWith(); const values = { __SL_API: 'https://api.example', __SL_BRIDGE: true };
  const reply = d.told({ __slStart: values }); d.page({ __sl: 'start?', ask: 's1' }); await tick();
  assert.equal(reply(), undefined); assert.deepEqual(d.said, []);
  d.ports[0].say({ hello: true }); await tick();
  assert.deepEqual(reply(), { said: true }); assert.deepEqual(plain(d.said), [{ __sl: 'start', ask: 's1', values }]);
  // (asked again, as a second press of the icon makes the file ask: the values again, for that question)
  d.page({ __sl: 'start?', ask: 's2' }); assert.deepEqual(plain(d.said[1]), { __sl: 'start', ask: 's2', values });
  // (a question from another window is not this document's)
  const n = d.said.length; d.fire('message', { source: {}, data: { __sl: 'start?', ask: 's3' } }); assert.equal(d.said.length, n); });

test('a start that only brings the overlay back is given to a document once: asked again there it gets a no and the first values stay; the icon\'s start is given again', async () => {
  const d = documentWith(); const values = { __SL_API: 'https://api.example', __SL_BRIDGE: true }; d.ports[0].say({ hello: true }); await tick();
  const first = d.told({ __slStart: values, restore: true }); await tick(); assert.deepEqual(first(), { said: true });
  // (the overlay's file is in and has not asked yet: the same start again is refused, so the file is not put in a second time)
  const again = d.told({ __slStart: { ...values, __SL_START: 'save' }, restore: true }); await tick(); assert.deepEqual(again(), { said: false });
  d.page({ __sl: 'start?', ask: 's1' }); assert.deepEqual(plain(d.said), [{ __sl: 'start', ask: 's1', values }]);
  // (after the icon's start too; and the icon's own start is given each time, with its values)
  const press = d.told({ __slStart: { ...values, __SL_NAME: 'Sam' } }); await tick(); assert.deepEqual(press(), { said: true });
  d.page({ __sl: 'start?', ask: 's2' }); assert.deepEqual(plain(d.said[1]), { __sl: 'start', ask: 's2', values: { ...values, __SL_NAME: 'Sam' } });
  assert.deepEqual(d.told({ __slStart: values, restore: true })(), { said: false }); });

test('a start that only brings the overlay back and got a no leaves nothing behind: a document that never had a yes is given none', async () => {
  const d = documentWith(); const reply = d.told({ __slStart: { __SL_API: 'https://api.example' }, restore: true }); d.ports[0].say({ hello: false }); await tick();
  assert.deepEqual(reply(), { said: false }); assert.deepEqual(d.said, []); assert.equal(d.listening(), 0); });

test('on a no the bridge takes itself out: nothing is passed, nothing is said, no listener is left', async () => {
  const d = documentWith(); const reply = d.told({ __slStart: { __SL_API: 'https://api.example' } }); d.page({ __sl: 'start?', ask: 's1' }); d.page({ __sl: 'req', id: 'r1', url: 'https://api.example/api/identify' });
  d.ports[0].say({ hello: false }); await tick();
  assert.deepEqual(reply(), { said: false }); assert.deepEqual(d.said, []); assert.deepEqual(plain(d.ports[0].sent), [{ hello: true }]); assert.equal(d.ports[0].closed, true);
  assert.equal(d.listening(), 0); assert.ok(!d.window.__slBridge);
  d.page({ __sl: 'req', id: 'r2', url: 'https://api.example/api/identify' }); await tick(); assert.equal(d.ports.length, 1); assert.deepEqual(d.said, []); });

test('a page that comes back from the back-forward cache: the port is forgotten and the bridge connects again, saying it had its yes', async () => {
  const d = documentWith(); d.ports[0].say({ hello: true }); await tick();
  d.page({ __sl: 'req', id: 'r1', url: 'https://api.example/api/run' });
  d.fire('pageshow', { persisted: false }); assert.equal(d.ports.length, 1);
  d.fire('pageshow', { persisted: true }); await tick();
  assert.equal(d.ports.length, 2); assert.deepEqual(plain(d.ports[1].sent), [{ hello: 'again' }]);
  // (a request that was open is answered as lost, as when the connection drops)
  assert.deepEqual(plain(d.said.filter((m) => m.id === 'r1').map((m) => [m.done, m.lost])), [[true, true]]);
  d.page({ __sl: 'req', id: 'r2', url: 'https://api.example/api/identify' }); await tick(); assert.deepEqual(plain(d.ports[1].sent), [{ hello: 'again' }]);
  d.ports[1].say({ hello: true }); await tick(); assert.deepEqual(plain(d.ports[1].sent), [{ hello: 'again' }, { id: 'r2', url: 'https://api.example/api/identify' }]); });

test('a connection that drops is made again at the next thing to pass, with the question asked again', async () => {
  const d = documentWith(); d.ports[0].say({ hello: true }); await tick(); d.ports[0].drop();
  d.page({ __sl: 'shown', on: true }); await tick(); assert.equal(d.ports.length, 2); assert.deepEqual(plain(d.ports[1].sent), [{ hello: 'again' }]);
  d.ports[1].say({ hello: true }); await tick(); assert.deepEqual(plain(d.ports[1].sent), [{ hello: 'again' }, { shown: true }]); });
