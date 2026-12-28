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
// A new block (GENERATION.md C5 make_block): block.mjs's checks, the host writing it into a thread, the site's content for a dynamic block, and
// a request on a new block's canvas going to the engine.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { madeBlock, moduleFindings, sampleOf, referenceOf, looksKept, twinOf, apart } from '../src/block.mjs';
import { engineHost } from '../src/handlers.mjs';
import { makeCtx, post, stored, quiet, THREADS_KEY, PID, URL_ATTEND, SITE_KEY } from './helpers.mjs';

const JS = "import { createOptimizedPicture } from '../../scripts/aem.js';\nexport default function decorate(block) { block.querySelectorAll('img').forEach((img) => img.closest('picture').replaceWith(createOptimizedPicture(img.src, img.alt))); }";
const ARGS = { name: 'recipe-strip', title: 'Recipe strip', note: 'The three most read recipes, in a row.', css: '.recipe-strip ul { display: grid; gap: 24px; } li { list-style: none; }', js: JS,
  contract: JSON.stringify({ title: 'Recipe strip', anatomy: [{ part: 'item', selector: '.recipe-strip li', repeats: true }], properties: [{ name: 'heading', type: 'text', required: true, part: 'item' }, { name: 'mood', type: 'colour' }], looks: [{ name: 'default' }], extra: 1 }),
  sample: '<div class="recipe-strip"><div><div>Most read this week</div></div><div><div><a href="/recipes/x" onclick="steal()">X</a></div></div></div>' };

describe('block.mjs: a new block checked in code', () => {
  test('a block: its CSS kept to its class, its module, a contract the schema accepts (unknown fields said), its sample, its reference document', () => {
    const { block, findings } = madeBlock(ARGS, { day: '2026-12-12' });
    assert.equal(block.name, 'recipe-strip'); assert.match(block.css, /^\.recipe-strip ul/); assert.match(block.css, /\.recipe-strip li/);
    assert.deepEqual(Object.keys(block.contract), ['$schema', 'name', 'title', 'anatomy', 'properties', 'looks']); assert.equal(block.contract.name, 'recipe-strip');
    assert.deepEqual(block.contract.properties, [{ name: 'heading', type: 'text', required: true, part: 'item' }]); assert.match(findings[0], /field "mood" without a name or a known type/);
    assert.doesNotMatch(block.sample, /onclick/); assert.match(block.sample, /^<div class="recipe-strip">/);
    assert.match(block.md, /^---\nid: recipe-strip\nversion: 0\.1\.0\nlifecycle: interim\nlast_updated: 2026-12-12\n---/); assert.match(block.md, /Made in Stardust \(2026-12-12\)/);
    assert.match(block.md, /\n## 1\. Requirements\n\n- \[review\] F1: The three most read recipes, in a row\.\n/); });
  test('the name: by purpose, never a block the site has (unless it is the block being revised) nor a name the page uses', () => {
    assert.match(madeBlock({ ...ARGS, name: 'cards' }, { taken: ['cards'] }).error, /already has a block named "cards"/);
    assert.equal(madeBlock({ ...ARGS, name: 'cards' }, { taken: ['cards'], same: 'cards' }).block.name, 'cards');
    assert.match(madeBlock({ ...ARGS, name: 'section-metadata' }).error, /already uses/); assert.equal(madeBlock({ ...ARGS, name: 'Recipe Strip!' }).block.name, 'recipe-strip'); });
  test('the module: a default export, the site\'s own scripts only, the rules for generated scripts', () => {
    assert.deepEqual(moduleFindings(JS), []);
    assert.match(moduleFindings('export function x() {}').join(), /no default export/);
    assert.match(moduleFindings("import x from 'https://cdn.example/x.js'; export default x;").join(), /not one of the site's own scripts/);
    assert.match(moduleFindings("export default function d(b) { localStorage.x = 1; }").join(), /storage/);
    assert.match(madeBlock({ ...ARGS, js: 'export default function d() { eval("1"); }' }).error, /module cannot run/); });
  test('the sample: the block as an author writes it, no script, its root named after the block', () => {
    assert.match(sampleOf('<p>x</p>', 'a').error, /as an author writes it/);
    assert.equal(sampleOf('<div class="other x"><div><div>a<script>x()</script></div></div></div>', 'teaser').html, '<div class="teaser other x"><div><div>a</div></div></div>');
    assert.match(referenceOf({ name: 'a', title: 'A', note: 'n', contract: { properties: [] }, sample: '<div class="a"></div>' }, '2026-12-12'), /## 3\. Sample content/); });
});

const thread = () => ({ id: 't_1', kind: 'designer', selector: '#sl-cv-new', label: 'New block', createdAt: '2026-12-12T10:00:00.000Z', entries: [{ id: 'e_d1', author: 'designer', text: 'a strip of the most read recipes', at: '2026-12-12T10:00:00.000Z' }] });
const DOC = { threadId: 't_1', pageId: PID, url: URL_ATTEND, space: '', newBlock: true, block: '', blocks: ['cards', 'hero'], made: null, reach: null, packKey: null };

describe('the host: make_block in a thread', () => {
  test('a block is a change at its own reach, carrying its files; the site\'s list gets it; a second call revises it', async () => {
    const ctx = makeCtx({ seed: { [THREADS_KEY]: [thread()] } }); const host = engineHost(ctx.store);
    const r = await host.made(DOC, 'block', ARGS, 'c1'); assert.match(r.text, /Block "recipe-strip" made/); assert.match(r.text, /left out of the contract/);
    const e = (await stored(ctx))[0].entries.at(-1); assert.deepEqual(e.proposal.reach, { level: 'block', block: 'recipe-strip' }); assert.equal(e.proposal.ops[0].op, 'style'); assert.match(e.proposal.ops[0].css, /\.recipe-strip ul/);
    assert.equal(e.proposal.block.name, 'recipe-strip'); assert.equal(e.proposal.block.css, undefined); assert.match(e.proposal.block.js, /export default/); assert.equal(e.text, 'recipe-strip: The three most read recipes, in a row.');
    const site = await ctx.store.get(SITE_KEY); assert.equal(site[0].block.name, 'recipe-strip'); assert.equal(site[0].level, 'block');
    const r2 = await host.made(DOC, 'block', { ...ARGS, note: 'Four now.', css: ARGS.css.replace('24px', '16px') }, 'c2'); assert.match(r2.text, /revised/);
    const ps = (await stored(ctx))[0].entries.filter((x) => x.proposal).map((x) => x.proposal); assert.equal(ps[0].replacedBy, ps[1].id); assert.equal(ps[0].shown, false);
    assert.equal((await ctx.store.get(SITE_KEY)).find((c) => c.proposalId === ps[0].id).shown, false); });
  test('revised from another thread of the page: the block made there is replaced there and in the site\'s list', async () => {
    const other = { ...thread(), id: 't_2', entries: [{ id: 'e_d2', author: 'designer', text: 'outlined numbers', at: 'x' }] }; const ctx = makeCtx({ seed: { [THREADS_KEY]: [thread(), other] } }); const host = engineHost(ctx.store);
    await host.made(DOC, 'block', ARGS, 'c1'); const first = (await stored(ctx))[0].entries.at(-1).proposal;
    const r = await host.made({ ...DOC, threadId: 't_2', made: { id: first.id, name: 'recipe-strip' } }, 'block', { ...ARGS, note: 'Outlined.' }, 'c2'); assert.match(r.text, /revised/);
    const [t1, t2] = await stored(ctx); const p1 = t1.entries.at(-1).proposal, p2 = t2.entries.at(-1).proposal; assert.equal(p1.replacedBy, p2.id); assert.equal(p1.shown, false); assert.deepEqual(p2.replaces, [p1.id]);
    assert.deepEqual((await ctx.store.get(SITE_KEY)).map((c) => [c.proposalId === p1.id ? 'first' : 'second', c.shown]), [['first', false], ['second', true]]); });
  test('what the card says of it: the placeholders its sample leaves to fill in, and how to see a part that opens; kept through a revision that says nothing of it', async () => {
    const ctx = makeCtx({ seed: { [THREADS_KEY]: [thread()] } }); const host = engineHost(ctx.store); const last = async () => (await stored(ctx))[0].entries.at(-1).proposal;
    const sample = '<div class="recipe-strip"><div><div>[the name of the cook]</div><div>[the address the form is sent to]</div></div></div>';
    await host.made(DOC, 'block', { ...ARGS, sample, opens: 'Pick a recipe to see its steps.', opens_at: '.recipe-strip-item' }, 'c1');
    assert.deepEqual((await last()).fill, ['the name of the cook', 'the address the form is sent to']); assert.deepEqual((await last()).opens, { says: 'Pick a recipe to see its steps.', at: '.recipe-strip-item' });
    await host.made(DOC, 'block', { ...ARGS, css: ARGS.css.replace('24px', '16px') }, 'c2'); assert.equal((await last()).fill, undefined); assert.equal((await last()).opens.says, 'Pick a recipe to see its steps.');
    await host.made(DOC, 'block', { ...ARGS, opens: 'none' }, 'c3'); assert.equal((await last()).opens, undefined); });
  test('the same block sent again to the letter: answered at once, no second version; a refusal keeps its reason on the thread', async () => {
    const ctx = makeCtx({ seed: { [THREADS_KEY]: [thread()] } }); const host = engineHost(ctx.store); const lines = []; const log = console.log; console.log = (...a) => lines.push(a.join(' '));
    try { await host.made(DOC, 'block', ARGS, 'c1'); const n = (await stored(ctx))[0].entries.length; const again = await host.made(DOC, 'block', { ...ARGS, note: 'The same, said another way.' }, 'c2');
      assert.match(again.text, /as it already is on the canvas: nothing changed/); const t = (await stored(ctx))[0]; assert.equal(t.entries.length, n, 'no second version'); assert.equal(t.entries.at(-1).proposal.replacedBy, undefined);
      const no = await host.made(DOC, 'block', { ...ARGS, js: 'nothing exported' }, 'c3'); const last = (await stored(ctx))[0].refused; assert.equal(last.length, 2); assert.equal(last[1].kind, 'block'); assert.equal(last[1].what, 'recipe-strip'); assert.equal(last[1].why, no.text); assert.match(no.text, /Nothing was made/);
      assert.ok(lines.some((l) => /^\[engine\] block recipe-strip: nothing made\. .*cannot run/.test(l)), lines.join('\n'));
      assert.match((await host.made(DOC, 'block', { ...ARGS, css: ARGS.css.replace('24px', '16px') }, 'c4')).text, /revised/, 'something changed: a version'); assert.equal((await stored(ctx))[0].refused.length, 2, 'what is made is no refusal'); } finally { console.log = log; } });
  test('a name the site has is refused, nothing written', async () => {
    const ctx = makeCtx({ seed: { [THREADS_KEY]: [thread()] } }); const host = engineHost(ctx.store);
    assert.match((await host.made(DOC, 'block', { ...ARGS, name: 'hero' }, 'c1')).text, /already has a block named "hero"/); assert.equal((await stored(ctx))[0].entries.length, 1); });
  test('the site\'s content: an index as columns and first rows, a page\'s authored content, the site\'s own paths only', async () => {
    const asked = []; const fetch = async (u) => { asked.push(u); if (u.includes('query-index')) return { ok: true, json: async () => ({ total: 2, columns: ['path', 'title'], data: [{ path: '/a', title: 'A' }, { path: '/b', title: 'B' }] }) };
      if (u.endsWith('/recipes.plain.html')) return { ok: true, text: async () => '<div><h1>Recipes</h1></div>' }; return { ok: false, status: 404 }; };
    const host = engineHost(makeCtx().store, {}, { fetch });
    const ix = await host.site(DOC, '/query-index.json'); assert.match(ix, /^2 rows; columns: path, title\./); assert.match(ix, /"title":"B"/); assert.match(asked[0], /query-index\.json\?limit=500$/); assert.equal(new URL(asked[0]).origin, new URL(URL_ATTEND).origin);
    assert.match(await host.site(DOC, '/recipes/'), /<h1>Recipes<\/h1>/); assert.match(await host.site(DOC, '/nothing'), /HTTP 404/);
    assert.match(await host.site(DOC, '//evil.example/x.json'), /starting with \//); assert.match(await host.site(DOC, 'https://evil.example/'), /starting with \//); assert.equal(asked.length, 3); });
});

describe('a request on a new block\'s canvas', () => {
  test('goes to the engine with the site\'s blocks and the block made so far; with no engine it is refused', async () => {
    const ctx = makeCtx({ seed: { [THREADS_KEY]: [{ ...thread(), entries: [] }] } }); const host = engineHost(ctx.store); const calls = [];
    const engine = { async start(o) { calls.push(o); await host.made(o.doc, 'block', ARGS, 'c1'); host.started(o.doc, { conv: 3, sub: 1 }); return { convId: 3, subId: 1 }; }, tools: async () => [{ callId: 'c1', name: 'make_block' }], wait: async () => ({ status: 'done', answer: 1 }), answer: async () => 'A strip of three recipes.', progress: (k, s) => host.progress(k, s) };
    host.attach(engine); ctx.engine = engine; ctx.waitUntil = () => {};
    const events = await quiet(async () => { const r = await post(ctx, 'reply', { threadId: 't_1', text: 'a strip of the most read recipes', target: { html: '' }, reach: { level: 'new-block', newBlock: { blocks: ['cards', 'hero', 'Bad Name'] } } }); const ev = []; for await (const x of r.stream) ev.push(x); return ev; });
    assert.equal(calls[0].doc.newBlock, true); assert.deepEqual(calls[0].doc.blocks, ['cards', 'hero']); assert.equal(calls[0].doc.made, null); assert.match(calls[0].input, /canvas of a new block: make it with make_block/);
    assert.deepEqual(events.filter((x) => x.type === 'tool').map((x) => x.label), ['Making the block']); assert.deepEqual(events.filter((x) => x.type === 'result').map((x) => x.entry.text), ['recipe-strip: The three most read recipes, in a row.', 'A strip of three recipes.']);
    const off = makeCtx({ seed: { [THREADS_KEY]: [thread()] } }); const r = await quiet(() => post(off, 'reply', { threadId: 't_1', text: 'x', target: { html: '' }, reach: { level: 'new-block', newBlock: {} } })); assert.equal(r.status, 409); });
});

const pthread = () => ({ id: 't_p', kind: 'designer', selector: 'main > div:nth-of-type(2) h2', label: 'Heading', createdAt: 'x', entries: [{ id: 'e_p1', author: 'designer', text: 'add a quote here', at: 'x' }] });
const PDOC = { threadId: 't_p', pageId: PID, url: URL_ATTEND, space: '', kind: 'page', target: { selector: 'main > div:nth-of-type(2) h2' }, blocks: ['quote', 'cards'], made: [{ name: 'recipe-strip', title: 'Recipe strip', sample: '<div class="recipe-strip"></div>' }], packKey: null };
describe('a block added here, on a page', () => {
  test('one of the site\'s blocks is placed by the selection, as authored rows, in a section of its own', async () => {
    const ctx = makeCtx({ seed: { [THREADS_KEY]: [pthread()] } }); const host = engineHost(ctx.store);
    const r = await host.made(PDOC, 'place', { block: 'quote', html: '<div class="quote"><div><div>[The quote]</div></div><div><div>[Who said it]</div></div></div>', note: 'A quote after the heading.', title: 'Quote here' }, 'c1'); assert.match(r.text, /^Change made/);
    const t = (await stored(ctx))[0]; const p = t.entries.at(-1).proposal; assert.equal(t.title, 'Quote here'); assert.equal(p.reach, undefined);
    assert.deepEqual(p.ops, [{ op: 'block', target: 'main > div:nth-of-type(2) h2', position: 'afterend', block: 'quote', html: '<div class="quote"><div><div>[The quote]</div></div><div><div>[Who said it]</div></div></div>' }]);
    assert.equal(await ctx.store.get(SITE_KEY), null, 'a page change, not the site\'s');
    await host.made(PDOC, 'place', { block: 'recipe-strip', html: '<div class="recipe-strip"></div>', where: 'before', note: 'x' }, 'c2'); assert.equal((await stored(ctx))[0].entries.at(-1).proposal.ops[0].position, 'beforebegin'); });
  test('a block the site does not have is refused, pointing at new_block; a script in the rows never reaches the page', async () => {
    const ctx = makeCtx({ seed: { [THREADS_KEY]: [pthread()] } }); const host = engineHost(ctx.store);
    assert.match((await host.made(PDOC, 'place', { block: 'carousel', html: '<div class="carousel"></div>', note: 'x' }, 'c1')).text, /not one of the site's blocks.*new_block/);
    await host.made(PDOC, 'place', { block: 'cards', html: '<div class="cards"><div><div><img src="x" onerror="steal()">a<script>x()</script></div></div></div>', note: 'x' }, 'c2');
    assert.doesNotMatch((await stored(ctx))[0].entries.at(-1).proposal.ops[0].html, /onerror|script/); });
  test('none fits: the request is handed to a new block\'s canvas, an entry with no change', async () => {
    const ctx = makeCtx({ seed: { [THREADS_KEY]: [pthread()] } }); const host = engineHost(ctx.store);
    const r = await host.made(PDOC, 'handoff', { request: 'a strip of the most read recipes', note: 'None of the blocks lists recipes: make it on its canvas.' }, 'c1'); assert.match(r.text, /^Handed over/);
    const e = (await stored(ctx))[0].entries.at(-1); assert.deepEqual(e.handoff, { request: 'a strip of the most read recipes', callId: 'c1' }); assert.equal(e.proposal, undefined); });
  test('a block made for a page\'s request remembers that thread, so the page can place it', async () => {
    const ctx = makeCtx({ seed: { [THREADS_KEY]: [thread()] } }); const host = engineHost(ctx.store);
    await host.made({ ...DOC, for: 't_p' }, 'block', ARGS, 'c1'); assert.equal((await ctx.store.get(SITE_KEY))[0].block.for, 't_p'); });
});

test('a look of a made block has a class: its name when it gave none; the default has none', () => {
  const { block } = madeBlock({ ...ARGS, contract: JSON.stringify({ title: 'T', looks: [{ name: 'default' }, { name: 'gold-ramp' }, { name: 'quiet', class: 'calm' }] }) });
  assert.deepEqual(block.contract.looks, [{ name: 'default' }, { name: 'gold-ramp', class: 'gold-ramp' }, { name: 'quiet', class: 'calm' }]); });

describe('while a look is being made', () => {
  test('plan: what is about to be made, at once, its colours with their values from the tokens', async () => {
    const pack = { tokens: [{ css: '--color-gold', path: 'color.gold', value: '#f2b632' }, { css: '--color-ink', path: 'color.ink', value: 'var(--color-navy)' }, { css: '--color-navy', path: 'color.navy', value: '#081e3d' }] };
    const ctx = makeCtx({ seed: { [THREADS_KEY]: [thread()], packK: pack } }); const host = engineHost(ctx.store);
    const r = await host.made({ ...DOC, packKey: 'packK' }, 'plan', { name: 'Ember Ramp', title: 'Ember ramp', what: 'Cells step from coral to ember.', colors: '--color-gold, color.ink, #ff0000, --nothing', bends: 'One accent.' }, 'p1');
    assert.match(r.text, /^Shown/); const e = (await stored(ctx))[0].entries.at(-1); assert.equal(e.plan.name, 'ember-ramp'); assert.equal(e.proposal, undefined);
    assert.deepEqual(e.plan.swatches, [{ name: 'gold', value: '#f2b632' }, { name: 'color.ink', value: '#081e3d' }, { name: '#ff0000', value: '#ff0000' }]); });
  test('a look of a made block: only its CSS is written; the block keeps the rest, declares the look, and a later layer takes the earlier one\'s place', async () => {
    const ctx = makeCtx({ seed: { [THREADS_KEY]: [thread()] } }); const host = engineHost(ctx.store);
    await host.made(DOC, 'block', ARGS, 'c1'); const doc = { ...DOC, made: null };
    const r1 = await host.made(doc, 'look', { class: 'ember', note: 'Coral cells.', css: '.recipe-strip.ember li { background: coral; }' }, 'c2'); assert.match(r1.text, /Look "ember" added to recipe-strip/);
    let p = (await stored(ctx))[0].entries.at(-1).proposal; assert.equal(p.block.name, 'recipe-strip'); assert.match(p.block.js, /createOptimizedPicture/); assert.deepEqual(p.block.contract.looks.map((l) => l.class || l.name), ['default', 'ember']);
    assert.match(p.ops[0].css, /\.recipe-strip ul[\s\S]*\/\* look: ember \*\/\n\.recipe-strip\.ember li/); assert.equal((await stored(ctx))[0].entries.at(-1).text, 'ember: Coral cells.');
    const r2 = await host.made(doc, 'look', { class: 'ember', note: 'Coral cells, brick on hover.', css: '.recipe-strip.ember li { background: tomato; } .recipe-strip.ember li:hover { background: brown; }' }, 'c3'); assert.match(r2.text, /revised/);
    p = (await stored(ctx))[0].entries.at(-1).proposal; assert.equal((p.ops[0].css.match(/look: ember/g) || []).length, 1); assert.doesNotMatch(p.ops[0].css, /coral/); assert.match(p.ops[0].css, /brown/);
    assert.match((await host.made(doc, 'look', { class: 'recipe-strip', note: 'x', css: '' }, 'c4')).text, /class of its own/); });
  test('the request streams what a make tool is writing (its CSS so far)', async () => {
    const ctx = makeCtx({ seed: { [THREADS_KEY]: [{ ...thread(), entries: [] }] } }); const host = engineHost(ctx.store); let n = 0;
    const engine = { async start(o) { host.started(o.doc, { conv: 3, sub: 1 }); return { convId: 3, subId: 1 }; }, tools: async () => [], answer: async () => 'Done.', progress: (k, s) => host.progress(k, s),
      partial: async () => { n += 1; return n < 4 ? [{ callId: 'k1', name: 'make_look', args: { class: 'ember', css: '.x.ember { color: red; }'.repeat(n * 5) } }] : []; },
      wait: () => new Promise((ok) => setTimeout(() => ok({ status: 'done', answer: 1 }), 2600)) };
    host.attach(engine); ctx.engine = engine; ctx.waitUntil = () => {};
    const ev = await quiet(async () => { const r = await post(ctx, 'reply', { threadId: 't_1', text: 'a red look', target: { html: '' }, reach: { level: 'new-block', newBlock: { blocks: [] } } }); const out = []; for await (const x of r.stream) out.push(x); return out; });
    const drafts = ev.filter((x) => x.type === 'draft'); assert.ok(drafts.length >= 2); assert.equal(drafts[0].class, 'ember'); assert.ok(drafts.at(-1).css.length > drafts[0].css.length); });
});

// A revision keeps the block's looks: one that sends only part of the CSS (the default's, after a fix) is refused
describe('a block keeps its looks through a revision', () => {
  const LOOKS = JSON.stringify({ title: 'Recipe strip', looks: [{ name: 'default' }, { name: 'plum' }, { name: 'cards' }] });
  const ALL = { ...ARGS, contract: LOOKS, css: '.recipe-strip ul { display: grid; } .recipe-strip.plum li { color: purple; } .recipe-strip.cards li { border: 1px solid; }' };
  test('looksKept names the looks a revision drops and the ones declared with no rule', () => {
    const prev = { name: 'recipe-strip', css: ALL.css, contract: { looks: ['default', 'plum', 'cards'] } };
    assert.deepEqual(looksKept(prev, { css: '.recipe-strip ul { gap: 8px; }', contract: { looks: ['default', 'plum', 'cards'] } }), { dropped: ['plum', 'cards'], unstyled: [] });
    assert.deepEqual(looksKept(prev, { css: '.recipe-strip ul {} .recipe-strip.cards li {}', contract: { looks: [{ name: 'default' }, { name: 'cards' }] } }), { dropped: [], unstyled: [] }, 'a look taken out of the contract is removed on purpose');
    assert.deepEqual(looksKept(null, { css: '.recipe-strip ul {}', contract: { looks: ['default', 'plum'] } }), { dropped: [], unstyled: ['plum'] }); });
  test('make_block refuses a revision that drops a look\'s rules, and makes one that keeps them', async () => {
    const ctx = makeCtx({ seed: { [THREADS_KEY]: [thread()] } }); const host = engineHost(ctx.store);
    assert.match((await host.made(DOC, 'block', ALL, 'c1')).text, /Block "recipe-strip" made/);
    const r = await host.made(DOC, 'block', { ...ALL, css: '.recipe-strip ul { display: grid; gap: 8px; }', note: 'Fixed the default.' }, 'c2');
    assert.match(r.text, /no rules for the plum look and the cards look[\s\S]*send the block's whole CSS[\s\S]*Nothing was made/); assert.equal((await stored(ctx))[0].entries.filter((e) => e.proposal).length, 1);
    assert.match((await host.made(DOC, 'block', { ...ALL, css: `${ALL.css} .recipe-strip ul { gap: 8px; }`, note: 'Fixed the default.' }, 'c3')).text, /revised/); });
});

// two ways of a new block: the same words to two runs at once, each in a comment of its own (the new interface)
describe('two ways of a new block', () => {
  const TW = (n) => ({ set: 'w_abc12345', n }); const two = () => [{ ...thread(), twin: TW(1) }, { ...thread(), id: 't_2', twin: TW(2) }]; const D = (id, n) => ({ ...DOC, threadId: id, twin: TW(n) });
  test('the pair is a key of its own, and nothing else of the request\'s', () => {
    assert.deepEqual(twinOf({ ...TW(2), x: 1 }), TW(2)); for (const bad of [null, 'w_abc12345', { set: 'abc', n: 1 }, { set: 'w_abc12345', n: 3 }, { set: 'w_<b>12345', n: 1 }]) assert.equal(twinOf(bad), null); });
  test('a name both think of: the later one is written under its own, all of it', () => {
    const a = apart({ ...ARGS, contract: '{"name": "recipe-strip", "title": "Recipe strip"}', js: "export default function d(b) { b.closest('.recipe-strip'); }" }, ['recipe-strip', 'recipe-strip-2']);
    assert.equal(a.name, 'recipe-strip-3'); assert.match(a.css, /^\.recipe-strip-3 ul/); assert.match(a.js, /closest\('\.recipe-strip-3'\)/); assert.match(a.sample, /^<div class="recipe-strip-3">/); assert.equal(JSON.parse(a.contract).name, 'recipe-strip-3');
    assert.equal(apart(ARGS, ['cards']), ARGS); assert.equal(apart({ ...ARGS, name: 'Recipe Strip' }, ['recipe-strip']).name, 'recipe-strip-2'); });
  test('a comment keeps its pair; both are made, neither takes the other\'s place, and a later version stays the block it is', async () => {
    const ctx = makeCtx({ seed: { [THREADS_KEY]: two() } }); const host = engineHost(ctx.store);
    const made = await quiet(() => post(ctx, 'threads', { selector: '#sl-cv-new', twin: TW(1) })); assert.deepEqual(made.body?.thread?.twin || made.thread?.twin || (await stored(ctx)).at(-1).twin, TW(1));
    await host.made(D('t_1', 1), 'block', ARGS, 'c1'); await host.made(D('t_2', 2), 'block', ARGS, 'c2');
    const blocks = async () => (await stored(ctx)).flatMap((t) => t.entries).filter((e) => e.proposal?.block && !e.proposal.replacedBy).map((e) => e.proposal);
    assert.deepEqual((await blocks()).map((p) => [p.block.name, p.shown, p.block.twin.n]), [['recipe-strip', true, 1], ['recipe-strip-2', true, 2]]); assert.match((await blocks())[1].ops[0].css, /\.recipe-strip-2 ul/);
    // the second says the name it thought of again: its own block, revised, never the first one's
    const r = await host.made(D('t_2', 2), 'block', { ...ARGS, note: 'Four now.', css: ARGS.css.replace('24px', '16px') }, 'c3'); assert.match(r.text, /Block "recipe-strip-2" revised/); assert.deepEqual((await blocks()).map((p) => p.block.name), ['recipe-strip', 'recipe-strip-2']); });
  test('one is picked: said on both, here and in the site\'s list, both still there; the other can be picked later, and a version keeps it', async () => {
    const ctx = makeCtx({ seed: { [THREADS_KEY]: two() } }); const host = engineHost(ctx.store); await host.made(D('t_1', 1), 'block', ARGS, 'c1'); await host.made(D('t_2', 2), 'block', { ...ARGS, name: 'top-recipes', css: '.top-recipes { color: red; }' }, 'c2');
    const picks = async () => [...(await stored(ctx)).flatMap((t) => t.entries).filter((e) => e.proposal?.block && !e.proposal.replacedBy).map((e) => e.proposal), ...(await ctx.store.get(SITE_KEY)).filter((c) => c.shown)].map((x) => [x.shown, x.block.twin.pick]);
    for (const name of ['top-recipes', 'recipe-strip']) { await quiet(() => post(ctx, 'block/pick', { url: URL_ATTEND, name })); assert.deepEqual(await picks(), Array(4).fill([true, name])); }
    await host.made(D('t_1', 1), 'block', { ...ARGS, note: 'Four now.', css: ARGS.css.replace('24px', '16px') }, 'c3'); assert.ok((await picks()).every(([, p]) => p === 'recipe-strip'));
    const no = await quiet(() => post(ctx, 'block/pick', { url: URL_ATTEND, name: 'hero' })); assert.equal(no.status, 404); });
  test('each run is told there is another, the second to go another way; a later request in it is not', async () => {
    const ctx = makeCtx({ seed: { [THREADS_KEY]: two().map((t) => ({ ...t, entries: [] })) } }); const host = engineHost(ctx.store); const calls = [];
    const engine = { async start(o) { calls.push(o); await host.made(o.doc, 'block', ARGS, `c${calls.length}`); host.started(o.doc, { conv: 3, sub: calls.length }); return { convId: 3, subId: calls.length }; }, tools: async () => [], wait: async () => ({ status: 'done', answer: 1 }), answer: async () => 'Done.', progress: (k, s) => host.progress(k, s) };
    host.attach(engine); ctx.engine = engine; ctx.waitUntil = () => {};
    const ask = (threadId, name = null) => quiet(async () => { const r = await post(ctx, 'reply', { threadId, text: 'a strip', target: { html: '' }, reach: { level: 'new-block', newBlock: { blocks: ['cards'], ...(name ? { name } : {}) } } }); for await (const x of r.stream) void x; });
    await ask('t_1'); await ask('t_2'); await ask('t_2', 'recipe-strip-2');
    assert.match(calls[0].input, /make the way you find best/); assert.match(calls[1].input, /make a truly different way/); assert.doesNotMatch(calls[2].input, /Another run/); assert.deepEqual(calls.map((c) => c.doc.twin?.n), [1, 2, undefined]); });
});
