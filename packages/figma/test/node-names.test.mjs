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
import { test } from 'node:test'; import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHandler } from '../../server/src/handlers.mjs';
import { makeCtx, URL_ATTEND } from '../../server/test/helpers.mjs';
import { figmaModule } from '../src/module.mjs';

const h = createHandler({ modules: [figmaModule()] });
const call = (ctx, route, body = {}, extra = {}) => h({ method: 'POST', route, body: { url: URL_ATTEND, ...body }, query: {}, ...extra }, ctx);
const FIELDS = ['text', 'css', 'segments', 'svg', 'attr', 'order', 'img', 'removed', 'kids', 'test', 'n'];
// (the fields of an edit, taken off the object every object comes from: the tests after this one start as they should)
const asBefore = () => { for (const k of FIELDS) delete Object.prototype[k]; };
const NOT_A_NODE = ['__proto__', 'constructor', 'prototype'];

test('an edit for a node named as every object is (__proto__, constructor, prototype) is refused: it changes nothing, for this capture or any other', async () => {
  const ctx = makeCtx(); const one = 'cnodes0001', other = 'cnodes0002'; for (const cap of [one, other]) await ctx.store.put(`figma:${cap}`, { cap, url: URL_ATTEND, space: '', label: cap, tree: { id: '1' }, map: {}, edits: {} });
  try { const answers = [];
    for (const n of NOT_A_NODE) { const r = await call(ctx, 'figma/edit', { cap: one, edits: [{ n, text: 'some words', css: { display: 'none' }, removed: true, img: { src: 'https://w.example/a.png' }, attr: { href: 'https://w.example/' }, order: ['1'] }] }, { local: false });
      assert.equal(r.status, 200, n); answers.push(r.body.applied); }
    // an edit of another capture, after it, is what was sent and nothing more
    assert.equal((await call(ctx, 'figma/edit', { cap: other, edits: [{ n: '2', order: ['1', '2'] }] }, { local: false })).body.saved, true);
    assert.deepEqual((await ctx.store.get(`figma:${other}`)).edits, { 2: { order: ['1', '2'] } });
    for (const k of FIELDS) { assert.equal(k in {}, false, `an object of its own has no ${k}`); assert.equal(Object.hasOwn(Object.prototype, k), false, k); }
    assert.deepEqual(answers, [0, 0, 0]); assert.deepEqual((await ctx.store.get(`figma:${one}`)).edits, {});
    // and a node's own name is taken as before, whatever it is made of
    assert.equal((await call(ctx, 'figma/edit', { cap: one, edits: [{ n: 'p0:12', text: 'a' }, { n: 'sl-parts', text: 'b' }, { n: 'e_1.2', text: 'c' }, { n: 'I12:3;4:5', text: 'd' }, { n: 'toString', text: 'e' }, { n: '', text: 'no' }] }, { local: false })).body.applied, 5);
    assert.deepEqual(Object.keys((await ctx.store.get(`figma:${one}`)).edits).sort(), ['I12:3;4:5', 'e_1.2', 'p0:12', 'sl-parts', 'toString']);
    assert.deepEqual((await ctx.store.get(`figma:${one}`)).edits.toString, { text: 'e' });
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

test('what the page keeps things in, and what the plugin looks its queue up with, answer only to the names they were given', async () => {
  const block = async (file, name) => { const m = new RegExp(`/\\* ${name}-START \\*/([\\s\\S]*?)/\\* ${name}-END \\*/`).exec(await readFile(new URL(`../${file}`, import.meta.url), 'utf8')); assert.ok(m, `${file}: ${name}`); return m[1]; };
  try { const { kept } = new Function(`${await block('addon/figma.js', 'KEPT')}; return { kept };`)(); const { own } = new Function(`${await block('plugin/code.js', 'OWN')}; return { own };`)();
    const byNode = kept(); for (const n of [...NOT_A_NODE, 'toString', 'el']) assert.equal(byNode[n], undefined, n);
    byNode.__proto__ = { el: 'another' }; byNode['1'] = { el: 'mine' }; assert.equal(byNode['1'].el, 'mine'); assert.equal(byNode.el, undefined); assert.equal({}.el, undefined); assert.deepEqual(Object.keys(byNode).sort(), ['1', '__proto__']);
    const q = { 1: { n: '1' } }; assert.equal(own(q, '1'), q['1']); for (const n of [...NOT_A_NODE, 'toString', '2']) assert.equal(own(q, n), undefined, n);
  } finally { asBefore(); } });
