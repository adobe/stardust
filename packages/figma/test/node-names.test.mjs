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
// A node of a part is named by the request (an edit's n, a key of a capture's map). What is kept by that name is the capture's own: a name
// that every object answers to (__proto__, constructor, prototype) is not a node's, on the server, on the page and in the plugin.
// The page's add-on (addon/figma.js), the plugin (plugin/code.js) and its panel (the script of plugin/ui.html) keep what they hold by
// capture, by thread and by node. Each is run here whole, in a realm of its own, with a stand-in for what it runs in: a page, Figma, the
// panel's frame.
import { test } from 'node:test'; import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises'; import vm from 'node:vm';
import { createHandler } from '../../server/src/handlers.mjs';
import { makeCtx, URL_ATTEND } from '../../server/test/helpers.mjs';
import { figmaModule } from '../src/module.mjs';

const h = createHandler({ modules: [figmaModule()] });
const call = (ctx, route, body = {}, extra = {}) => h({ method: 'POST', route, body: { url: URL_ATTEND, ...body }, query: {}, ...extra }, ctx);
const FIELDS = ['text', 'css', 'segments', 'svg', 'attr', 'order', 'img', 'removed', 'kids', 'test', 'n'];
// (an edit's fields, taken off what all objects share: each test ends as it began)
const asBefore = () => { for (const k of FIELDS) delete Object.prototype[k]; };
const NOT_A_NODE = ['__proto__', 'constructor', 'prototype'];

test('an edit for a node named as every object is (__proto__, constructor, prototype) is refused: it changes nothing, for this capture or any other', async () => {
  const ctx = makeCtx(); const one = 'cnodes0001', other = 'cnodes0002'; for (const cap of [one, other]) await ctx.store.put(`figma:${cap}`, { cap, url: URL_ATTEND, space: '', label: cap, tree: { id: '1' }, map: {}, edits: {} });
  try { const answers = [];
    for (const n of NOT_A_NODE) { const r = await call(ctx, 'figma/edit', { cap: one, edits: [{ n, text: 'new words', css: { display: 'none' }, removed: true, img: { src: 'https://w.example/a.png' }, attr: { href: 'https://w.example/' }, order: ['1'] }] }, { local: false });
      assert.equal(r.status, 200, n); answers.push(r.body.applied); }
    // an edit of another capture, after it, is what was sent and nothing more
    assert.equal((await call(ctx, 'figma/edit', { cap: other, edits: [{ n: '2', order: ['1', '2'] }] }, { local: false })).body.saved, true);
    assert.deepEqual((await ctx.store.get(`figma:${other}`)).edits, { 2: { order: ['1', '2'] } });
    for (const k of FIELDS) { assert.equal(k in {}, false, `an object of its own has no ${k}`); assert.equal(Object.hasOwn(Object.prototype, k), false, k); }
    assert.deepEqual(answers, [0, 0, 0]); assert.deepEqual((await ctx.store.get(`figma:${one}`)).edits, {});
    // and a node's own name is taken as before: letters, digits, - _ : .
    assert.equal((await call(ctx, 'figma/edit', { cap: one, edits: [{ n: 'p0:12', text: 'a' }, { n: 'sl-parts', text: 'b' }, { n: 'e_1.2', text: 'c' }, { n: 'a b', text: 'no' }, { n: 'a"]', text: 'no' }] }, { local: false })).body.applied, 3);
    assert.deepEqual(Object.keys((await ctx.store.get(`figma:${one}`)).edits).sort(), ['e_1.2', 'p0:12', 'sl-parts']);
  } finally { asBefore(); } });

test('an edit names the nodes it orders and the ones a frame holds: a name that is not a node\'s is left out', async () => {
  const ctx = makeCtx(); const cap = 'cnodes0003'; await ctx.store.put(`figma:${cap}`, { cap, url: URL_ATTEND, space: '', edits: {} });
  try { await call(ctx, 'figma/edit', { cap, edits: [{ n: '1', order: ['2', '__proto__', '3', 'constructor'], kids: ['prototype', '4'], css: { gap: '4px' } }] }, { local: false });
    assert.deepEqual((await ctx.store.get(`figma:${cap}`)).edits, { 1: { css: { gap: '4px' }, order: ['2', '3'], kids: ['4'] } }); } finally { asBefore(); } });

test("a capture's map is kept by its nodes' names: one with a name that is not a node's is refused", async () => {
  const ctx = makeCtx(); const tree = { id: '1', tag: 'div' };
  try { for (const n of NOT_A_NODE) { const r = await call(ctx, 'figma/capture', { cap: 'cnodes0004', tree, map: JSON.parse(`{ "1": { "sel": "main" }, "${n}": { "sel": "main > p", "tag": "P" } }`) }, { local: true }); assert.equal(r.status, 400, n); }
    assert.equal(await ctx.store.get('figma:cnodes0004'), null);
    assert.equal((await call(ctx, 'figma/capture', { cap: 'cnodes0004', tree, map: { 1: { sel: 'main' }, 'p0:2': { sel: 'main > p', tag: 'P' } } }, { local: true })).status, 200); } finally { asBefore(); } });

test('kept() makes an object that answers only to the names it was given; own() finds under a name only what was put there', async () => {
  const block = async (file, name) => { const m = new RegExp(`/\\* ${name}-START \\*/([\\s\\S]*?)/\\* ${name}-END \\*/`).exec(await readFile(new URL(`../${file}`, import.meta.url), 'utf8')); assert.ok(m, `${file}: ${name}`); return m[1]; };
  try { const { kept } = new Function(`${await block('addon/figma.js', 'KEPT')}; return { kept };`)(); const { own } = new Function(`${await block('plugin/code.js', 'OWN')}; return { own };`)();
    const byNode = kept(); for (const n of [...NOT_A_NODE, 'toString', 'el']) assert.equal(byNode[n], undefined, n);
    byNode.__proto__ = { el: 'another' }; byNode['1'] = { el: 'mine' }; assert.equal(byNode['1'].el, 'mine'); assert.equal(byNode.el, undefined); assert.equal({}.el, undefined); assert.deepEqual(Object.keys(byNode).sort(), ['1', '__proto__']);
    const q = { 1: { n: '1' } }; assert.equal(own(q, '1'), q['1']); for (const n of [...NOT_A_NODE, 'toString', '2']) assert.equal(own(q, n), undefined, n);
  } finally { asBefore(); } });

// ---------- run whole, each in a realm of its own ----------
const src = (file) => readFile(new URL(`../${file}`, import.meta.url), 'utf8');
const idle = async (turns = 12) => { for (let i = 0; i < turns; i += 1) await new Promise((done) => { setImmediate(done); }); };
const plain = (x) => (x === undefined ? x : JSON.parse(JSON.stringify(x))); // (as this realm's own objects, to compare)
// what a realm's objects share beyond what they start with: none, when each thing is kept under its own name
const SHARED = "[...Object.keys(Object.prototype), ...Object.keys(Object).map((k) => 'Object.' + k), ...['toString', 'valueOf', 'hasOwnProperty'].flatMap((f) => Object.keys(Object.prototype[f]).map((k) => f + '.' + k))]";

// the plugin (plugin/code.js) with a stand-in for Figma: a page of layers, each with its own data; what it hands its panel is kept
const layer = (id, name, data = {}) => ({ id, name, type: 'FRAME', removed: false, visible: true, parent: null, width: 100, height: 50, relativeTransform: [[1, 0, 0], [0, 1, 0]], absoluteTransform: [[1, 0, 0], [0, 1, 0]], findAll: () => [], getPluginData: (k) => data[k] || '', setPluginData: (k, v) => { data[k] = v; } });
// (a layer's link, as the plugin writes it in the layer's data)
const linked = (cap, n, f) => ({ sl: JSON.stringify({ cap, n, f, kind: 'el', tag: 'DIV', base: { css: {} }, at: { x: 0, y: 0 }, root: false, area: 100, rootArea: 5000 }) });
async function plugin(layers = []) { const toPanel = []; const heard = {}; const threw = [];
  const figma = { showUI() {}, ui: { postMessage: (m) => toPanel.push(plain(m)), onmessage: null }, currentPage: { on: (name, fn) => { heard[name] = fn; }, off() {}, findAll: (pred) => layers.filter(pred), selection: [] }, on() {}, fileKey: 'k', root: { name: 'File' },
    clientStorage: { getAsync: async () => null, setAsync: async () => {} }, getNodeByIdAsync: async (id) => layers.find((l) => l.id === id) || null, mixed: Symbol('mixed'), viewport: { scrollAndZoomIntoView() {} }, loadFontAsync: async () => {}, closePlugin() {} };
  const ctx = vm.createContext({ figma, __html__: '', setTimeout: () => 1, clearTimeout() {} }); vm.runInContext(await src('plugin/code.js'), ctx); await idle(); toPanel.length = 0;
  const run = (code) => vm.runInContext(code, ctx);
  // (what the plugin does in its own time is waited for; what it throws there is noted)
  const settle = async () => { try { await run('changes'); await run('busy'); } catch (e) { threw.push(String(e.message)); } await idle(2); };
  return { layers, run, threw, read: (code) => plain(run(code)), said: () => toPanel.splice(0), flushed: () => { run('flush()'); return toPanel.splice(0).filter((m) => m.type === 'edits'); },
    attempt: async (code) => { try { await run(code); } catch (e) { threw.push(String(e.message)); } },
    change: async (nodeChanges) => { heard.nodechange({ nodeChanges }); await settle(); },
    hear: async (m) => { try { await figma.ui.onmessage(m); } catch (e) { threw.push(String(e.message)); } await settle(); } }; }

test("in the plugin, an edit is queued under its node's own name: one for a node named toString or constructor goes to the panel as it was made, with what was queued for that node before", async () => {
  const p = await plugin(); p.run("queueEdit('cpart000001', { n: 'toString', css: { color: 'red' } }); queueEdit('cpart000001', { n: 'toString', text: 'a' }); queueEdit('cpart000001', { n: 'constructor', css: { gap: '4px' } }); queueEdit('cpart000001', { n: '3', removed: true })");
  assert.deepEqual(p.flushed(), [{ type: 'edits', cap: 'cpart000001', edits: [{ n: '3', removed: true }, { n: 'toString', css: { color: 'red' }, text: 'a' }, { n: 'constructor', css: { gap: '4px' } }] }]);
  assert.deepEqual(p.read(SHARED), []); });

test('in the plugin, a part whose capture is named constructor (it has the form of an id) is asked for, linked, sent, checked and closed as any other; what is queued for a capture is queued for that one alone', async () => {
  const p = await plugin(); const part = layer('2:1', 'Hero (sl:constructor)'); const other = layer('2:2', 'Card (sl:cpart000001)'); p.layers.push(part, other);
  // both parts are on the page: the panel is asked for each one's tree, and each is linked when its tree comes (the first with its comment's thread)
  await p.attempt('scan()'); assert.deepEqual(p.said(), [{ type: 'tree', cap: 'constructor' }, { type: 'tree', cap: 'cpart000001' }]);
  const tree = { id: '1', tag: 'DIV', rect: { x: 0, y: 0, width: 100, height: 50 }, childNodes: [] };
  await p.hear({ type: 'tree', cap: 'constructor', tree, label: 'Hero', thread: 'constructor' }); await p.hear({ type: 'tree', cap: 'cpart000001', tree, label: 'Card', thread: null });
  assert.deepEqual(p.said().filter((m) => m.type === 'linked').map((m) => [m.cap, m.linked, m.total]), [['constructor', 1, 1], ['cpart000001', 1, 1]]); assert.deepEqual(p.threw, []);
  // the designer changes one, then the other: each change goes to the panel for its own capture, and its check is set
  part.width = 120; await p.change([{ type: 'PROPERTY_CHANGE', id: part.id, node: part, properties: ['width'] }]); other.width = 130; await p.change([{ type: 'PROPERTY_CHANGE', id: other.id, node: other, properties: ['width'] }]);
  assert.deepEqual(p.flushed().map((m) => [m.cap, m.edits.map((e) => [e.n, e.css.width])]), [['constructor', [['1', '120px']]], ['cpart000001', [['1', '130px']]]]); assert.deepEqual(p.threw, []);
  // what was sent is no longer queued
  p.run("queueEdit('constructor', { n: '3', text: 'a' })"); assert.deepEqual(p.flushed(), [{ type: 'edits', cap: 'constructor', edits: [{ n: '3', text: 'a' }] }]);
  p.run("queueEdit('constructor', { n: '4', text: 'b' })"); assert.deepEqual(p.flushed(), [{ type: 'edits', cap: 'constructor', edits: [{ n: '4', text: 'b' }] }]);
  // an edit queued for a capture named __proto__ is that capture's: the edit of another part, queued after it, goes out as it was made
  p.run("queueEdit('__proto__', { n: 'removed', css: { display: 'none' } }); queueEdit('cpart000001', { n: '7', css: { color: 'red' } })");
  assert.deepEqual(p.flushed().filter((m) => m.cap === 'cpart000001'), [{ type: 'edits', cap: 'cpart000001', edits: [{ n: '7', css: { color: 'red' } }] }]);
  // the part deleted in Figma: its link is closed
  part.removed = true; await p.change([{ type: 'DELETE', id: part.id }]); assert.deepEqual(p.said().filter((m) => m.type === 'closed'), [{ type: 'closed', cap: 'constructor' }]);
  assert.deepEqual(p.threw, []); assert.deepEqual(p.read(SHARED), []); });

test("the plugin takes a layer's link from the layer's own data only when the capture it names has the form of an id (the short ones made before, the ones made now, a longer one): any other layer is one that is not linked", async () => {
  const ids = ['cmjq1x2y3ab12', `c${'k3'.repeat(10)}`, `c${'z9'.repeat(16)}`, 'constructor']; const others = ['__proto__', 'prototype', 'toString', 'c12', 'CABCDEF12', `c${'a'.repeat(33)}`, 'cabc def12', '', 5, null, {}, ['cabcdef12']];
  const p = await plugin([...ids.map((cap, i) => layer(`1:${i}`, 'Layer', linked(cap, 'a', `1:${i}`))), ...others.map((cap, i) => layer(`9:${i}`, 'Layer', linked(cap, 'removed', `9:${i}`))), layer('8:1', 'Layer', { sl: 'not a link' }), layer('8:2', 'Layer', { sl: '5' })]);
  assert.deepEqual(p.read('Array.from(LINK.keys())'), ids.map((cap, i) => `1:${i}`));
  // a layer that comes back (a delete undone) is read the same way: with such data it is a new layer, and nothing is queued for it
  const back = layer('7:1', 'Layer', linked('__proto__', 'removed', '7:1')); p.layers.push(back); await p.change([{ type: 'CREATE', id: back.id, node: back }]);
  assert.equal(p.read("LINK.has('7:1')"), false); assert.deepEqual(p.flushed(), []); assert.deepEqual(p.threw, []); assert.deepEqual(p.read(SHARED), []);
  // with a link to a capture, it is linked again and back on the page
  const again = layer('7:2', 'Layer', linked('cmjq1x2y3ab12', 'b', '7:2')); p.layers.push(again); await p.change([{ type: 'CREATE', id: again.id, node: again }]);
  assert.equal(p.read("LINK.has('7:2')"), true); assert.deepEqual(p.flushed().map((m) => [m.cap, m.edits.map((e) => [e.n, e.removed])]), [['cmjq1x2y3ab12', [['b', null]]]]); assert.deepEqual(p.threw, []);
  // a layer Figma makes in the place of a linked one (a component made of it) takes the link over with the link in its data; with other
  // data it is a new layer, and the linked one is gone from the page
  const made = layer('7:3', 'Layer', linked(ids[1], 'a', '1:1')); p.layers.push(made); await p.change([{ type: 'DELETE', id: '1:1' }, { type: 'CREATE', id: made.id, node: made }]);
  assert.deepEqual(p.read("[LINK.has('1:1'), LINK.has('7:3')]"), [false, true]); assert.deepEqual(p.flushed().flatMap((m) => m.edits.filter((e) => 'removed' in e)), []);
  const other = layer('7:4', 'Layer', linked('__proto__', 'removed', '1:0')); p.layers.push(other); await p.change([{ type: 'DELETE', id: '1:0' }, { type: 'CREATE', id: other.id, node: other }]);
  assert.equal(p.read("LINK.has('7:4')"), false); assert.deepEqual(p.flushed(), [{ type: 'edits', cap: ids[0], edits: [{ n: 'a', removed: true }] }]); assert.deepEqual(p.threw, []); assert.deepEqual(p.read(SHARED), []); });

// the plugin's panel (the script of plugin/ui.html) with a stand-in for its frame: what it posts to the server is kept; its timers run when asked
async function panel() { const posts = []; const timers = []; const els = {}; const el = () => ({ style: {}, textContent: '', className: '', innerHTML: '', onclick: null, insertAdjacentHTML() {} });
  const ctx = vm.createContext({ document: { getElementById: (id) => { els[id] = els[id] || el(); return els[id]; }, hasFocus: () => false }, parent: { postMessage() {} },
    fetch: async (url, init) => { const body = init?.body ? JSON.parse(init.body) : null; if (body) posts.push([String(url).replace(/^.*\/api\//, ''), body]); return { json: async () => ({ applied: 1, listening: 1, saved: true }) }; },
    EventSource: class { close() {} }, setInterval: () => 0, setTimeout: (fn) => { timers.push(fn); return timers.length; }, clearTimeout() {}, btoa });
  vm.runInContext(/<script>([\s\S]*?)<\/script>/.exec(await src('plugin/ui.html'))[1], ctx);
  return { hear: async (m) => { await ctx.onmessage({ data: { pluginMessage: m } }); await idle(); }, posted: () => posts.splice(0), later: async () => { for (const fn of timers.splice(0)) fn(); await idle(); }, read: (code) => plain(vm.runInContext(code, ctx)) }; }

test("the plugin's panel saves an edit under its capture's and its node's own name: one for a node named toString or constructor is saved as it was made, with the one before it; a capture named constructor has its own", async () => {
  const p = await panel(); const cap = 'cpart000001';
  await p.hear({ type: 'edits', cap, edits: [{ n: '3', css: { color: 'red' } }, { n: 'toString', text: 'a' }, { n: 'constructor', css: { gap: '4px' } }] });
  await p.hear({ type: 'edits', cap, edits: [{ n: '3', text: 'b' }, { n: 'toString', css: { color: 'blue' } }] }); await p.hear({ type: 'edits', cap: 'constructor', edits: [{ n: '5', text: 'c' }] });
  // each batch goes to the page at once, as it came; about a second later the edits are saved, one for each node
  assert.deepEqual(p.posted().map(([route, body]) => [route, body.cap, body.live, body.edits.length]), [['figma/edit', cap, true, 3], ['figma/edit', cap, true, 2], ['figma/edit', 'constructor', true, 1]]);
  await p.later(); assert.deepEqual(p.posted(), [['figma/edit', { cap, edits: [{ n: '3', css: { color: 'red' }, text: 'b' }, { n: 'toString', text: 'a', css: { color: 'blue' } }, { n: 'constructor', css: { gap: '4px' } }] }], ['figma/edit', { cap: 'constructor', edits: [{ n: '5', text: 'c' }] }]]);
  // a node named __proto__ is a node of its capture (the server leaves it out): the edit of another part, after it, is saved as it was made
  await p.hear({ type: 'edits', cap, edits: [JSON.parse('{ "n": "__proto__", "css": { "display": "none" }, "removed": true }')] }); await p.hear({ type: 'edits', cap: 'cother00001', edits: [{ n: '7', css: { color: 'red' } }] }); p.posted(); await p.later();
  assert.deepEqual(p.posted().filter(([, body]) => body.cap === 'cother00001'), [['figma/edit', { cap: 'cother00001', edits: [{ n: '7', css: { color: 'red' } }] }]]); assert.deepEqual(p.read(SHARED), []); });

// the page's add-on (addon/figma.js) with a made-up page: its elements by their selectors; the parts it restores are the ones the server
// holds for the page (state, as the JSON the server answers); what it says to the page, passes on to the frames around it and posts to
// the server is kept
const element = (tag, words) => { const tn = { nodeType: 3, nodeValue: words }; return { nodeType: 1, tagName: tag, dataset: {}, childNodes: [tn], children: [], classList: [], parentElement: null, get textContent() { return tn.nodeValue; }, querySelector: () => null, querySelectorAll: () => [], getAttribute: () => null, getBoundingClientRect: () => ({ left: 10, top: 20, width: 100, height: 30 }), getClientRects: () => [1] }; };
async function page(els, state) { const said = []; const posts = []; const passed = []; const warned = []; let line = null;
  const json = async (url, init) => { const route = new URL(url).pathname.replace(/^\/api\//, ''); if (route === 'figma/state') return JSON.parse(state); if (route === 'figma/info') return { relay: null }; posts.push([route, init?.body ? JSON.parse(init.body) : null]); return { ok: true }; };
  const window = { __slNet: { json, stream: (url, each) => { line = each; return new Promise(() => {}); } }, __slFigmaCtx: () => ({ space: 'sp_designer1' }), dispatchEvent: (ev) => { said.push([ev.type, plain(ev.detail)]); }, postMessage: (m) => { passed.push(plain(m)); } };
  const ctx = vm.createContext({ window, document: { currentScript: null, querySelector: (sel) => els[sel] || null, querySelectorAll: () => [], adoptedStyleSheets: [], getAnimations: () => [] }, location: { href: 'https://www.example.com/page' }, CSSStyleSheet: class { replaceSync() {} },
    CustomEvent: class { constructor(type, init) { this.type = type; this.detail = init?.detail; } }, getComputedStyle: () => ({ getPropertyValue: () => '', transform: 'none' }), URLSearchParams, URL, setTimeout: () => 1, clearTimeout() {}, console: { warn: (...a) => warned.push(a.map((x) => x?.message || String(x)).join(' ')) } });
  vm.runInContext(await src('addon/figma.js'), ctx); await idle();
  return { figma: window.__slFigma, said, posts, passed, warned, arrive: async (ev) => { line(ev); await idle(4); }, read: (code) => plain(vm.runInContext(code, ctx)) }; }
const PAGE = () => ({ 'main > h2': element('H2', 'A title'), 'main > p': element('P', 'Some words'), 'main > a': element('A', 'Read more') });

test('on the page, a part is loaded and takes its edits under its own capture and its own nodes: a capture named constructor as any other; an edit for a node the part does not have, or for a capture the page does not hold, changes nothing, whatever it is called', async () => {
  const els = { ...PAGE(), valueOf: element('SPAN', 'A word') }; const p = await page(els, '{ "caps": [{ "cap": "cpart000001", "label": "Hero", "threadId": "t1", "session": null, "edits": {}, "map": { "1": { "sel": "main > h2", "tag": "H2" }, "2": { "sel": "main > h2", "text": 0 } } }] }'); const { fromWall, nodeOf } = p.figma;
  // a part that comes with its map from a frame beside the page: loaded, its words and its removal applied; it has no comment, so no stretch begins
  assert.equal(fromWall('constructor', { 1: { sel: 'main > a', tag: 'A' }, 2: { sel: 'main > a', text: 0 }, 3: { sel: 'valueOf', text: 0 } }, [{ n: '2', text: 'Read on' }, { n: '1', removed: true }]), 2); assert.equal(els['main > a'].textContent, 'Read on');
  assert.equal(nodeOf('constructor', '1').el, els['main > a']); assert.deepEqual(p.said, []);
  // (a text whose element is not a node of the part has no element's node, whatever its selector reads)
  assert.equal(nodeOf('constructor', '3').el, els.valueOf); assert.equal(nodeOf('constructor', '3').elN, null);
  const names = ['toString', 'valueOf', 'hasOwnProperty', 'constructor', '__proto__', 'el'];
  assert.equal(fromWall('cpart000001', null, names.map((n) => JSON.parse(`{ "n": "${n}", "text": "other words", "css": { "color": "red" }, "removed": true }`))), 0); for (const n of names) assert.equal(nodeOf('cpart000001', n), null, n);
  assert.deepEqual(p.said, []); assert.equal(els['main > h2'].textContent, 'A title');
  // what arrives for a capture the page does not hold is not applied, said or passed on
  for (const cap of ['toString', 'valueOf', '__proto__', 'cnotloaded01']) { assert.equal(fromWall(cap, null, [{ n: '2', text: 'other words' }]), 0, cap); assert.equal(nodeOf(cap, '2'), null, cap);
    await p.arrive({ type: 'edits', cap, edits: [{ n: '2', text: 'other words' }] }); await p.arrive({ type: 'linked', cap, linked: 1, total: 1 }); await p.arrive({ type: 'closed', cap, label: 'Hero' }); }
  assert.deepEqual(p.said, []); assert.deepEqual(p.passed, []); assert.deepEqual(p.posts, []);
  // and what arrives for the part it holds is: applied, said (a stretch begins for its comment) and passed on
  await p.arrive({ type: 'edits', cap: 'cpart000001', edits: [{ n: '2', text: 'A better title' }] }); assert.equal(els['main > h2'].textContent, 'A better title');
  assert.deepEqual(p.said.map(([type, d]) => [type, d.cap]), [['sl-figma-session', 'cpart000001'], ['sl-figma-edit', 'cpart000001']]); assert.deepEqual(p.passed.map((m) => [m.data.type, m.data.cap]), [['wall-figma', 'cpart000001']]);
  assert.deepEqual(p.warned, []); assert.deepEqual(p.read(SHARED), []); });

test('a stretch of Figma work names each part it changed by what the part is, whatever its node is called: one named toString or valueOf by its words', async () => {
  const els = PAGE(); const p = await page(els, '{ "caps": [{ "cap": "cpart000001", "label": "Hero", "threadId": "t1", "session": null, "edits": {}, "map": { "1": { "sel": "main > h2", "tag": "H2" }, "toString": { "sel": "main > h2", "text": 0 }, "3": { "sel": "main > p", "tag": "P" }, "valueOf": { "sel": "main > p", "text": 0 } } }] }');
  await p.arrive({ type: 'edits', cap: 'cpart000001', edits: [{ n: 'toString', text: 'A better title' }, { n: 'valueOf', text: 'Other words' }] });
  assert.deepEqual(p.said.filter(([type]) => type === 'sl-figma-session').map(([, entry]) => entry.lines), [['“A title”: words → “A better title”', '“Some words”: words → “Other words”']]);
  assert.equal(els['main > h2'].textContent, 'A better title'); assert.deepEqual(p.warned, []); assert.deepEqual(p.read(SHARED), []); });

test("the self-test's answer holds a box for each node it was asked for, under that node's own name", async () => {
  const p = await page(PAGE(), '{ "caps": [{ "cap": "cpart000001", "label": "Hero", "threadId": null, "session": null, "edits": {}, "map": { "1": { "sel": "main > h2", "tag": "H2" }, "toString": { "sel": "main > p", "tag": "P" }, "__proto__": { "sel": "main > a", "tag": "A" } } }] }');
  await p.arrive({ type: 'probe', id: 'q1', cap: 'cpart000001', n: '1', ask: { rects: [{ n: '1', anchor: '1' }, { n: 'toString', anchor: '1' }, JSON.parse('{ "n": "__proto__", "anchor": "1" }'), { n: 'valueOf', anchor: '1' }] } });
  const [[route, body]] = p.posts; assert.equal(route, 'figma/probe-result'); assert.equal(body.id, 'q1'); const box = { x: 0, y: 0, w: 100, h: 30 };
  assert.deepEqual(Object.entries(body.result.rects), [['1', box], ['toString', box], ['__proto__', box]]); assert.deepEqual(p.read(SHARED), []); });
