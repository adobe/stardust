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
// A page migrated to the draft design system (migrate.mjs; decision 19): its document rewritten by one model call (stubbed here), checked in
// code (its shape, the blocks it names, the page's words, pictures and links kept), kept with the draft, the site's documents never written;
// drawn and measured on the board, approved as its page type's example.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { migrationOf, migrationChecks, blocksOf, migrateBrief } from '../src/migrate.mjs';
import { nodeDb } from '../src/db-node.mjs';
import { makeCtx, post, wordsOf } from './helpers.mjs';

const ORIGINAL = '<body><header></header><main><div><h1>Fly cargo with us</h1><p>We move your goods safely around the world every day.</p><div class="cards"><div><div><picture><img src="./media_1.jpg"></picture></div><div><p><a href="/products">See our products and services</a></p></div></div></div></div></main><footer></footer></body>';
const MIGRATED = '<body><header></header><main><div><h1>Fly cargo with us</h1><p>We move your goods safely around the world every day.</p><div class="teaser-grid flat"><div><div><picture><img src="./media_1.jpg"></picture></div><div><p><a href="/products">See our products and services</a></p></div></div></div><div class="section-metadata"><div><div>Style</div><div>calm</div></div></div></div></main><footer></footer></body>';

describe('a page migrated: the answer and its checks', () => {
  test('the answer read: the document in the shape a page is written in, the notes', () => {
    const a = migrationOf(`<page>\n${MIGRATED}\n</page>\n<note>- cards → teaser-grid: the system's grid for linked cards\nthe section's style named: calm</note>`);
    assert.equal(a.html, MIGRATED); assert.deepEqual(a.notes, ['cards → teaser-grid: the system\'s grid for linked cards', 'the section\'s style named: calm']);
    assert.match(migrationOf('<page><main><div><p>x</p></div></main></page>').html, /^<body><header><\/header><main><div><p>x<\/p><\/div><\/main><footer><\/footer><\/body>$/);
    assert.match(migrationOf('<page><body><header><nav>x</nav></header><main><div>y</div></main><footer>z</footer></body></page>').html, /^<body><header><\/header><main><div>y<\/div><\/main><footer><\/footer><\/body>$/);
    assert.ok(migrationOf('no page here').error); assert.deepEqual(blocksOf(MIGRATED), ['teaser-grid']);
  });
  test('checked in code: its shape, the blocks it names, the page\'s words, pictures and links kept', () => {
    assert.deepEqual(migrationChecks({ original: ORIGINAL, html: MIGRATED, systemBlocks: ['teaser-grid'], siteBlocks: ['cards'] }), []);
    const bad = MIGRATED.replace('teaser-grid flat', 'mystery').replace('We move your goods safely around the world every day.', 'Lorem ipsum dolor sit amet consectetur adipiscing elit sed do.').replace('<picture><img src="./media_1.jpg"></picture>', '').replace('href="/products"', 'href="/other"').replace('</main>', '<script>x()</script></main>');
    const f = migrationChecks({ original: ORIGINAL, html: bad, systemBlocks: ['teaser-grid'], siteBlocks: ['cards'] }).join(' | ');
    for (const want of [/not a page Stardust can write/, /names blocks neither the system nor the site has: mystery/, /1 of the page's sentences are not there any more, e\.g\. "we move your goods/, /% of its words are new/, /1 of the page's pictures/, /1 of the page's links/]) assert.match(f, want);
  });
  test('its brief: the draft\'s DESIGN.md and contracts, the site\'s blocks, the page as authored', () => {
    const b = migrateBrief({ draft: { name: 'Warmer', version: 3, files: { 'DESIGN.md': '# Warm\n', 'components/teaser-grid.json': '{"name":"teaser-grid","title":"Teaser grid","looks":[{"class":"flat"}]}' } }, html: ORIGINAL, path: '/', siteBlocks: ['cards'] });
    assert.match(b, /"Warmer", version 3[\s\S]*teaser-grid: Teaser grid · looks: flat[\s\S]*The site's blocks today: cards[\s\S]*The page \/, as authored:\n<body>/);
  });
});

describe('a page migrated: through the API', () => {
  const URL = 'https://main--web--acme.aem.page/'; const FILES = { 'DESIGN.md': '# Warm\n', 'components/teaser-grid.json': '{"name":"teaser-grid"}' };
  const setup = async (answer) => { const calls = []; const llm = { messages: { async create(o) { calls.push(o); return { content: [{ type: 'text', text: answer }] }; } } };
    const ctx = { ...makeCtx({ llm, seed: { 'blockusage2:acme/web': { usage: {}, where: { cards: ['/'] }, content: [{ path: '/' }], at: new Date().toISOString() } } }), db: nodeDb(':memory:') };
    await post(ctx, 'design/upload', { url: URL, files: FILES }); const id = (await post(ctx, 'design/draft/new', { url: URL, name: 'Warmer' })).body.draft.id; return { ctx, id, calls }; };
  test('migrated as a draft (the site untouched), checked, drawn and measured, approved as its page type\'s example, removed', async () => {
    const { ctx, id, calls } = await setup(`<page>${MIGRATED}</page><note>cards → teaser-grid</note>`);
    const m = (await post(ctx, 'design/draft/migrate', { url: URL, id, path: '/', html: ORIGINAL })).body.page;
    assert.deepEqual([m.path, m.version, m.status, m.type, m.checks, m.notes], ['/', 1, 'draft', 'Home', [], ['cards → teaser-grid']]); assert.equal(m.html, MIGRATED);
    assert.match(wordsOf(calls[0].messages[0].content), /The page \/, as authored:/); assert.equal(ctx.store.puts.filter((k) => /^(threads|decisions):/.test(k)).length, 0);
    assert.deepEqual((await post(ctx, 'design/draft/pages', { url: URL, id })).body.pages.map((x) => [x.path, x.status]), [['/', 'draft']]); assert.equal((await post(ctx, 'design/draft/pages', { url: URL, id })).body.pages[0].html, undefined);
    assert.equal((await post(ctx, 'design/draft/page/drawn', { url: URL, id, path: '/', version: 9, findings: ['x'] })).body.stale, true);
    assert.deepEqual((await post(ctx, 'design/draft/page/drawn', { url: URL, id, path: '/', version: 1, findings: ['"Read" reads at 2.1:1 on its ground'] })).body.page.drawn, ['"Read" reads at 2.1:1 on its ground']);
    assert.equal((await post(ctx, 'design/draft/page/approve', { url: URL, id, path: '/' })).body.page.status, 'approved'); assert.equal((await post(ctx, 'design/draft/page', { url: URL, id, path: '/' })).body.page.html, MIGRATED);
    assert.equal((await post(ctx, 'design/draft/page/approve', { url: URL, id, path: '/', approved: false })).body.page.status, 'draft');
    assert.equal((await post(ctx, 'design/draft/page/remove', { url: URL, id, path: '/' })).body.removed, '/'); assert.equal((await post(ctx, 'design/draft/page', { url: URL, id, path: '/' })).status, 404);
  });
  test('the answer streamed (a page is a long answer)', async () => {
    const { ctx, id } = await setup('unused'); ctx.llm = { messages: { stream() { return (async function* () { for (const part of [`<page>${MIGRATED.slice(0, 40)}`, `${MIGRATED.slice(40)}</page>`]) yield { type: 'content_block_delta', delta: { type: 'text_delta', text: part } }; })(); } } };
    assert.equal((await post(ctx, 'design/draft/migrate', { url: URL, id, path: '/', html: ORIGINAL })).body.page.html, MIGRATED);
  });
  test('refused: no model, a page that cannot be read, a path that is none, an answer with no page', async () => {
    const { ctx, id } = await setup('nothing'); assert.equal((await post(ctx, 'design/draft/migrate', { url: URL, id, path: '/', html: ORIGINAL })).status, 502);
    assert.equal((await post(ctx, 'design/draft/migrate', { url: URL, id, path: '../x', html: ORIGINAL })).status, 400);
    const noModel = { ...ctx, llm: null }; assert.equal((await post(noModel, 'design/draft/migrate', { url: URL, id, path: '/', html: ORIGINAL })).status, 503);
    const was = globalThis.fetch; globalThis.fetch = async () => new Response('', { status: 404 }); try { assert.equal((await post(ctx, 'design/draft/migrate', { url: URL, id, path: '/gone' })).status, 409); } finally { globalThis.fetch = was; }
  });
});
