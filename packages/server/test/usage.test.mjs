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
// How a site writes its blocks (usage.mjs): read from its pages, given to the agent, and checked when a page or variant is written.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { blocksIn, usageOf, offPattern, examplesText, readUsage } from '../src/usage.mjs';
import { pageDocOf } from '../src/newpage.mjs';

const card = (look) => `<div class="cards${look ? ` ${look}` : ''}"><div><div><picture><img src="./media_1.jpg"></picture></div><div><p><strong>Title</strong></p></div></div></div>`;
const PAGES = [`<div>${card('product')}${card('product')}</div><div><div class="hero landing"><div><div><h1>Hi</h1></div></div></div><div class="section-metadata"><div><div>style</div><div>grey</div></div></div></div>`, `<div>${card('topic')}${card('product')}</div>`];
test('blocks and their looks, from a page\'s markup; the metadata blocks are none', () => {
  assert.deepEqual(blocksIn(PAGES[0]).map((b) => [b.name, b.looks.join(' ')]), [['cards', 'product'], ['cards', 'product'], ['hero', 'landing']]); });
test('usage: per block, how often each set of looks is used, with examples; a way the site never writes a block is said', () => {
  const u = usageOf(PAGES); assert.equal(u.cards.total, 4); assert.deepEqual(u.cards.combos, { product: 3, topic: 1 }); assert.equal(u.cards.examples.product.length, 2);
  assert.match(offPattern(u, 'cards', []), /cards without a look: this site never writes it so; it uses product 3, topic 1/); assert.match(offPattern(u, 'cards', ['wide']), /\(wide is no look of it\)/);
  assert.equal(offPattern(u, 'cards', ['product']), null); assert.equal(offPattern(u, 'hero', []), null, 'used under 3 times: no rule'); assert.equal(offPattern(u, 'new-block', []), null);
  assert.match(examplesText(u, 'cards'), /used 4 times: product 3, topic 1\. It is never written without a look\.[\s\S]*- product:\n<div class="cards product">/); });
test('a page or variant writing a block the way the site never does is refused, with how the site does', () => {
  const u = usageOf(PAGES); const known = new Set(['cards', 'hero']);
  assert.match(pageDocOf({ title: 'x', html: `<div>${card('')}</div>` }, { known, usage: u }).error, /never writes them: cards without a look/);
  assert.equal(pageDocOf({ title: 'x', html: `<div>${card('topic')}</div>` }, { known, usage: u }).error, undefined); });
test('the pages: the index, else following the links from the page, its navigation and footer', async () => {
  const site = { '/index.plain.html': `<div><a href="/a">a</a><a href="/doc.pdf">pdf</a></div>${PAGES[0]}`, '/nav.plain.html': '<div><a href="/b">b</a></div>', '/a.plain.html': PAGES[1], '/b.plain.html': PAGES[1] };
  const fetch = async (u) => { const p = new URL(u).pathname; return site[p] ? { ok: true, text: async () => site[p] } : { ok: false, status: 404 }; };
  const r = await readUsage({ origin: 'https://x.example', path: '/', fetch }); assert.equal(r.pages, 4); assert.equal(r.usage.cards.total, 6); });
