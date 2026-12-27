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
// The board (elements.mjs): every made element records what it was made from (`from`, a node id) and names itself (`node`); the board's
// arrangement (positions per root, connections, reviews, names) is kept per site, shared, and changed only where a request says.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { nodeId, lineage, save, load } from '../src/elements.mjs';
import { engineHost } from '../src/handlers.mjs';
import { makeCtx, post, stored, THREADS_KEY, PID, URL_ATTEND, SITE_KEY } from './helpers.mjs';

const ARGS = { name: 'compare-table', title: 'Compare table', note: 'Plans side by side.', css: '.compare-table table { width: 100%; }', js: 'export default function decorate(block) { block.dataset.x = "1"; }',
  contract: JSON.stringify({ title: 'Compare table', anatomy: [], properties: [], looks: [{ name: 'default' }] }), sample: '<div class="compare-table"><div><div>Plan</div></div></div>' };
const thread = (id = 't_1') => ({ id, kind: 'designer', selector: '#sl-cv-new', label: 'New block', createdAt: '2026-12-16T10:00:00.000Z', entries: [{ id: `e_${id}`, author: 'designer', text: 'a comparison table, three directions', at: '2026-12-16T10:00:00.000Z' }] });
const DOC = { threadId: 't_1', pageId: PID, url: URL_ATTEND, space: '', newBlock: true, block: '', blocks: ['cards'], made: null, reach: null, packKey: null };

describe('elements.mjs', () => {
  test('a node id names an element: block, look, page or variant, nothing else', () => {
    for (const ok of ['block:teaser', 'look:teaser:dark-band', 'page:/attend', 'variant:/attend/variants/set-1/a']) assert.equal(nodeId(ok), ok);
    for (const bad of ['teaser', 'block:', 'look:Teaser', 'page:/a/../b', 'thread:t_1', 'block:a b', 42, null]) assert.equal(nodeId(bad), null);
  });
  test('lineage: what the board sent, else the block a look is of, else the page', () => {
    assert.equal(lineage('look:teaser:dark', { look: { block: 'teaser' } }), 'look:teaser:dark');
    assert.equal(lineage('nonsense', { look: { block: 'teaser' } }), 'block:teaser');
    assert.equal(lineage(null, { page: 'https://main--demo--example.aem.page/Attend' }), 'page:/attend');
  });
  test('the arrangement: positions per root, connections, reviews and names; only what is sent changes; null takes it away', async () => {
    const ctx = makeCtx(); const k = 'elements:example/demo';
    await save(ctx.store, k, { root: 'block:teaser', at: { 'block:teaser': [0, 120], 'look:teaser:dark': [480.04, 40] }, from: { 'look:teaser:dark': 'block:teaser' } });
    await save(ctx.store, k, { root: 'look:teaser:dark', at: { 'look:teaser:dark': [0, 0] }, review: { 'look:teaser:dark': 'approved', 'look:teaser:x': 'great' }, names: { 'look:teaser:dark': '  Dark   band ' } });
    let b = await load(ctx.store, k);
    assert.deepEqual(b.at['block:teaser'], { 'block:teaser': [0, 120], 'look:teaser:dark': [480, 40] }); assert.deepEqual(b.at['look:teaser:dark'], { 'look:teaser:dark': [0, 0] });
    assert.deepEqual(b.from, { 'look:teaser:dark': 'block:teaser' }); assert.deepEqual(b.review, { 'look:teaser:dark': 'approved' }); assert.deepEqual(b.names, { 'look:teaser:dark': 'Dark band' });
    await save(ctx.store, k, { root: 'block:teaser', at: { 'look:teaser:dark': null, 'bad id': [1, 2] }, review: { 'look:teaser:dark': null }, from: { 'block:teaser': 'block:teaser' } });
    b = await load(ctx.store, k); assert.deepEqual(b.at['block:teaser'], { 'block:teaser': [0, 120] }); assert.deepEqual(b.review, {}); assert.equal(b.from['block:teaser'], undefined, 'a node is not made from itself');
  });
  test('the routes: elements reads the site\'s arrangement, elements/save changes it; one per site, whatever the page', async () => {
    const ctx = makeCtx();
    const r = await post(ctx, 'elements/save', { root: 'block:teaser', at: { 'look:teaser:dark': [300, 0] } }); assert.equal(r.status, 200);
    const other = await post(ctx, 'elements', { url: 'https://main--demo--example.aem.page/other' }); assert.deepEqual(other.body.board.at['block:teaser'], { 'look:teaser:dark': [300, 0] });
    assert.ok(ctx.store.map.has('elements:example/demo'));
  });
});

describe('lineage on what is made', () => {
  test('a new block, a direction of it asked with the block selected, a variant of that direction asked with the direction selected', async () => {
    const ctx = makeCtx({ seed: { [THREADS_KEY]: [thread()] } }); const host = engineHost(ctx.store);
    await host.made(DOC, 'block', ARGS, 'c1');
    let e = (await stored(ctx))[0].entries.at(-1); assert.equal(e.node, 'block:compare-table'); assert.equal(e.from, null, 'a new block made on its own board comes from nothing');
    const made = { ...e.proposal.block, id: e.proposal.id, css: e.proposal.ops[0].css };
    await host.made({ ...DOC, made, from: 'block:compare-table' }, 'look', { class: 'dense', note: 'Dense rows.', css: '.compare-table.dense td { padding: 4px; }' }, 'c2');
    e = (await stored(ctx))[0].entries.at(-1); assert.equal(e.node, 'look:compare-table:dense'); assert.equal(e.from, 'block:compare-table');
    const made2 = { ...e.proposal.block, id: e.proposal.id, css: e.proposal.ops[0].css };
    await host.made({ ...DOC, made: made2, from: 'look:compare-table:dense', lookFrom: ['dense'] }, 'look', { class: 'dense-bold-head', note: 'A bold header.', css: '.compare-table.dense-bold-head th { font-weight: 800; }' }, 'c3');
    e = (await stored(ctx))[0].entries.at(-1); assert.equal(e.node, 'look:compare-table:dense-bold-head'); assert.equal(e.from, 'look:compare-table:dense');
    const looks = e.proposal.block.contract.looks; assert.deepEqual(looks.find((l) => l.class === 'dense-bold-head').from, ['dense'], 'the variant is drawn with its direction\'s classes');
    assert.equal(looks.find((l) => l.class === 'dense').from, undefined);
    // the block keeps its own lineage through the looks added to it; the site's list says which element each change is
    assert.equal(e.proposal.block.from, null); const site = (await ctx.store.get(SITE_KEY)).filter((c) => c.shown !== false); assert.equal(site.length, 1); assert.equal(site[0].node, 'block:compare-table');
    // revised with itself selected, a look keeps where it came from
    await host.made({ ...DOC, made: { ...e.proposal.block, id: e.proposal.id, css: e.proposal.ops[0].css }, from: 'look:compare-table:dense-bold-head', lookFrom: ['dense-bold-head'] }, 'look', { class: 'dense-bold-head', note: 'Bolder.', css: '.compare-table.dense-bold-head th { font-weight: 900; }' }, 'c4');
    e = (await stored(ctx))[0].entries.at(-1); assert.equal(e.from, 'look:compare-table:dense'); assert.deepEqual(e.proposal.block.contract.looks.find((l) => l.class === 'dense-bold-head').from, ['dense']);
  });
  test('a look of a site\'s block: from the node the board sent, else from the block; in the site\'s list too', async () => {
    const t = { ...thread(), selector: '#sl-cv-0 .teaser' }; const ctx = makeCtx({ seed: { [THREADS_KEY]: [t] } }); const host = engineHost(ctx.store);
    const doc = { threadId: 't_1', pageId: PID, url: URL_ATTEND, space: '', block: 'teaser', own: ['dark'], looks: ['dark'], reach: null, packKey: null, kind: 'canvas' };
    await host.made({ ...doc, from: 'look:teaser:dark' }, 'look', { class: 'dark-tight', note: 'Tighter.', css: '.teaser.dark-tight h2 { margin: 0; }' }, 'c1');
    await host.made(doc, 'look', { class: 'airy', note: 'Airy.', css: '.teaser.airy { padding: 64px; }' }, 'c2');
    const [a, b] = (await stored(ctx))[0].entries.filter((x) => x.proposal); assert.deepEqual([a.node, a.from], ['look:teaser:dark-tight', 'look:teaser:dark']); assert.deepEqual([b.node, b.from], ['look:teaser:airy', 'block:teaser']);
    assert.deepEqual((await ctx.store.get(SITE_KEY)).map((c) => [c.node, c.from]), [['look:teaser:dark-tight', 'look:teaser:dark'], ['look:teaser:airy', 'block:teaser']]);
  });
  test('Duplicate: a look copied as a look of its own (its class renamed in its CSS and script), a sibling of the one it copies', async () => {
    const t = { ...thread(), selector: '#sl-cv-0 .teaser' }; const ctx = makeCtx({ seed: { [THREADS_KEY]: [t] } }); const host = engineHost(ctx.store);
    const doc = { threadId: 't_1', pageId: PID, url: URL_ATTEND, space: '', block: 'teaser', own: ['dark'], looks: ['dark'], reach: null, packKey: null, kind: 'canvas' };
    await host.made({ ...doc, from: 'look:teaser:dark' }, 'look', { class: 'airy', note: 'Airy.', css: '.teaser.airy { padding: 64px; } .teaser.airy-ish { color: red; }' }, 'c1');
    const r = await post(ctx, 'elements/duplicate', { node: 'look:teaser:airy' }); assert.equal(r.status, 200); assert.equal(r.body.node, 'look:teaser:airy-copy');
    const c = r.body.change; assert.equal(c.look.class, 'airy-copy'); assert.equal(c.from, 'look:teaser:dark'); assert.equal(c.node, 'look:teaser:airy-copy'); assert.match(c.ops[0].css, /\.teaser\.airy-copy \{ padding: 64px; \} \.teaser\.airy-copy\.airy-ish \{/);
    assert.equal((await post(ctx, 'elements/duplicate', { node: 'look:teaser:airy' })).body.node, 'look:teaser:airy-copy-2', 'a second copy takes the next name');
    assert.equal((await ctx.store.get(SITE_KEY)).length, 3); assert.equal((await post(ctx, 'elements/duplicate', { node: 'look:teaser:none' })).status, 404); assert.equal((await post(ctx, 'elements/duplicate', { node: 'block:teaser' })).status, 400);
  });
  test('a correction of the look the request is about stays that look, also from a card of its own; asked for another one, it is another', async () => {
    const a = { ...thread(), selector: '#sl-cv-0 .teaser' }, b = { ...thread('t_2'), selector: '#sl-cv-look-black .teaser' }; const ctx = makeCtx({ seed: { [THREADS_KEY]: [a, b] } }); const host = engineHost(ctx.store);
    const doc = { threadId: 't_1', pageId: PID, url: URL_ATTEND, space: '', block: 'teaser', own: ['wide'], looks: ['wide'], reach: null, packKey: null, kind: 'canvas' };
    await host.made(doc, 'look', { class: 'black', note: 'Black.', css: '.teaser.black img { filter: invert(1); }' }, 'c1');
    const first = (await stored(ctx))[0].entries.at(-1).proposal; const on = { ...doc, threadId: 't_2', own: ['wide', 'black'], looks: ['wide', 'black'], reach: { level: 'variant', block: 'teaser', classes: ['black'], look: first.reach.look }, from: 'look:teaser:black' };
    await host.made(on, 'look', { class: 'black', note: 'Black, the icons on a disc.', css: '.teaser.black img { background: #fff; }' }, 'c2');
    let [t1, t2] = await stored(ctx); const e = t2.entries.at(-1); assert.equal(e.proposal.reach.look.class, 'black', 'no black-2'); assert.deepEqual(e.proposal.reach.look.from, ['wide']); assert.equal(e.node, 'look:teaser:black'); assert.equal(e.from, 'block:teaser');
    assert.deepEqual(e.proposal.replaces, [first.id]); const was = t1.entries.at(-1).proposal; assert.equal(was.replacedBy, e.proposal.id); assert.equal(was.shown, false);
    assert.deepEqual((await ctx.store.get(SITE_KEY)).filter((c) => c.shown !== false).map((c) => c.proposalId), [e.proposal.id]);
    await host.made(on, 'look', { class: 'black-warm', note: 'Warmer.', css: '.teaser.black-warm { color: tan; }' }, 'c3');
    [t1, t2] = await stored(ctx); const n = t2.entries.at(-1); assert.equal(n.proposal.reach.look.class, 'black-warm'); assert.equal(n.proposal.replaces, undefined); assert.equal(n.from, 'look:teaser:black');
  });
  test('Replace: a look takes the place of the one it was made from, drawn as it was; one change replaces both', async () => {
    const a = { ...thread(), selector: '#sl-cv-0 .teaser' }, b = { ...thread('t_2'), selector: '#sl-cv-look-black .teaser' }; const ctx = makeCtx({ seed: { [THREADS_KEY]: [a, b] } }); const host = engineHost(ctx.store);
    const doc = { threadId: 't_1', pageId: PID, url: URL_ATTEND, space: '', block: 'teaser', own: ['wide'], looks: ['wide'], reach: null, packKey: null, kind: 'canvas' };
    await host.made(doc, 'look', { class: 'black', note: 'Black.', css: '.teaser.black { background: #000; }' }, 'c1'); await host.made(doc, 'look', { class: 'grey', note: 'Grey.', css: '.teaser.grey { background: #eee; }' }, 'c2');
    await host.made({ ...doc, threadId: 't_2', own: ['wide', 'black'], looks: ['wide', 'black'], from: 'look:teaser:black' }, 'look', { class: 'black-2', note: 'On a disc.', css: '.teaser.black-2 img { background: #fff; } .teaser.black-20 { color: red; }', js: "(() => { document.querySelectorAll('.teaser.black-2').forEach((x) => { x.dataset.on = '1'; }); })()" }, 'c3');
    const ids = (await stored(ctx)).flatMap((t) => t.entries).filter((e) => e.proposal).map((e) => e.proposal.id);
    const r = await post(ctx, 'elements/replace', { node: 'look:teaser:black', by: 'look:teaser:black-2', names: { node: 'Black tiles', by: 'Black tiles 2' } }); assert.equal(r.status, 200, JSON.stringify(r.body));
    const e = (await stored(ctx))[0].entries.at(-1); assert.equal(e.text, '"Black tiles 2" took the place of "Black tiles".'); assert.equal(e.node, 'look:teaser:black'); assert.equal(e.from, 'block:teaser');
    assert.deepEqual(e.proposal.reach.look, { class: 'black', note: 'On a disc.', from: ['wide'] }); assert.deepEqual([...e.proposal.replaces].sort(), [ids[0], ids[2]].sort());
    const css = e.proposal.ops.filter((o) => o.op === 'style').map((o) => o.css).join('\n'); assert.match(css, /background: #000/, 'what it was drawn over is in it'); assert.match(css, /\.teaser\.black img/); assert.doesNotMatch(css, /black-2(?!0)/); assert.match(e.proposal.ops.find((o) => o.op === 'script').js, /'\.teaser\.black'/);
    assert.deepEqual((await ctx.store.get(SITE_KEY)).filter((c) => c.shown !== false).map((c) => c.look.class).sort(), ['black', 'grey'], 'the third look stays as it is');
    assert.equal(r.body.threads.length, 2); assert.equal((await post(ctx, 'elements/replace', { node: 'look:teaser:black', by: 'look:teaser:black-2' })).status, 404, 'it is gone');
    // taken back: both are there again
    const back = await post(ctx, 'show', { shown: { [e.proposal.id]: false, [ids[0]]: true, [ids[2]]: true }, back: true }); assert.equal(back.status, 200);
    assert.deepEqual((await ctx.store.get(SITE_KEY)).filter((c) => c.shown !== false).map((c) => c.look.class).sort(), ['black', 'black-2', 'grey']);
    assert.equal((await post(ctx, 'elements/replace', { node: 'look:teaser:black', by: 'look:cards:black' })).status, 400); assert.equal((await post(ctx, 'elements/replace', { node: 'look:teaser:black', by: 'look:teaser:none' })).status, 404);
  });
  test('Replace is refused where another look is made from the one that would go', async () => {
    const a = { ...thread(), selector: '#sl-cv-0 .teaser' }; const ctx = makeCtx({ seed: { [THREADS_KEY]: [a] } }); const host = engineHost(ctx.store);
    const doc = { threadId: 't_1', pageId: PID, url: URL_ATTEND, space: '', block: 'teaser', own: [], looks: [], reach: null, packKey: null, kind: 'canvas' }; const look = (cls, own) => host.made({ ...doc, own, looks: own }, 'look', { class: cls, note: cls, css: `.teaser.${cls} { margin: 0; }` }, `c_${cls}`);
    await look('one', []); await look('two', ['one']); await look('three', ['one', 'two']);
    const r = await post(ctx, 'elements/replace', { node: 'look:teaser:one', by: 'look:teaser:two' }); assert.equal(r.status, 409); assert.match(r.body.error, /Another look is made from it/);
  });
});
