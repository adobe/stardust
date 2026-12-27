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
// D10, a block, new or changed (DESIGNER.md, Outputs; decisions 12, 21, 22): its evidence across the site (block-evidence.mjs: the 30 most
// viewed pages that use it, its friction summed over them, kept at block reach), a request on its board as the block output (D4's brief, the
// plan's kinds and citations, the records with its intent), and its code (site-write.mjs: revisions and new looks on its branch, its pull
// request; block/written records it saved).
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { engineHost } from '../src/handlers.mjs';
import { memoryFor } from '../src/memorydb.mjs';
import { nodeDb } from '../src/db-node.mjs';
import { fold } from '../src/records.mjs';
import { viewsByPath, blockPagesOf, blockFriction, BLOCK_PAGES, sameBlock, livePaths } from '../src/block-evidence.mjs';
import { writeCode, openPullRequest, codeFiles, replaySnippet, withReplay } from '../src/site-write.mjs';
import { usageRecordOf } from '../src/usage.mjs';
import { makeCtx, post, stored, quiet, THREADS_KEY } from './helpers.mjs';

const T = new Date().toISOString(); const DOMAIN = 'www.example.com';
const view = (path, clicks, ua = 'mobile:ios') => ({ id: Math.random().toString(36).slice(2), url: `https://${DOMAIN}${path}`, time: T, timeSlot: T, userAgent: ua, weight: 100,
  events: [{ checkpoint: 'enter' }, ...clicks.map(([source, target]) => ({ checkpoint: 'click', source, ...(target ? { target } : {}) }))] });
// the cards block's pictures clicked and nothing happens, on three pages; another block's clicks, and a page that does not use cards
const BUNDLES = [...['/a', '/b', '/c'].flatMap((p, k) => Array.from({ length: 4 + k * 2 }, () => view(p, [['.cards .cards-card-image img'], ['.cards .cards-card-body a', `https://${DOMAIN}/x`]]))),
  ...Array.from({ length: 12 }, () => view('/d', [['.hero img']])), ...Array.from({ length: 30 }, () => view('/other', [['.cards .cards-card-image img']]))];

describe('a block\'s evidence across the site', () => {
  test('its pages: the ones the site\'s map has it on, the most viewed first, 30 at most; the map keeps 30 a block', () => {
    const v = viewsByPath(BUNDLES); assert.equal(v['/c'], 800); assert.deepEqual(blockPagesOf({ cards: ['/a', '/b', '/c'] }, 'cards', v), ['/c', '/b', '/a']);
    assert.equal(blockPagesOf({ cards: Array.from({ length: 40 }, (_, i) => `/p${i}`) }, 'cards', {}).length, BLOCK_PAGES);
    const rec = usageRecordOf(Array.from({ length: 35 }, (_, i) => ({ path: `/p${i}`, html: '<main><div><div class="cards"></div></div></main>' }))); assert.equal(rec.where.cards.length, 30); });
  test('its friction summed over its pages: only its own block, only its pages, at block reach (no page of its own)', () => {
    const r = blockFriction(BUNDLES, { block: 'cards', domain: DOMAIN, paths: ['/a', '/b', '/c'], days: 7 }); assert.equal(r.sampled, 18, 'the views of its three pages only');
    const f = r.findings.find((x) => x.measure?.kind === 'nowhere'); assert.ok(f, JSON.stringify(r.findings.map((x) => x.says))); assert.equal(f.where.block, 'cards'); assert.equal(f.where.page, undefined);
    assert.match(f.says, /on 3 pages that use it\.$/); assert.ok(r.findings.every((x) => x.where.block === 'cards'));
    assert.deepEqual(blockFriction(BUNDLES, { block: 'cards', domain: DOMAIN, paths: ['/d'] }).findings, [], 'a page without the block\'s clicks gives nothing'); });
});

// a fake engine: start() runs the tools through the real host, then settles (as records.test.mjs)
function fakeEngine(host, plan) { let n = 0; const subs = new Map();
  return { calls: [], async start(o) { this.calls.push(o); const id = ++n; const done = (async () => { for (const [i, a] of plan.entries()) await host.made(o.doc, a.kind, a.args, `b${id}_${i}`); return { status: 'done', answer: 9 }; })(); subs.set(id, done);
      host.started(o.doc, { conv: 7, sub: id }); return { convId: 7, subId: id }; },
    tools: async () => [], wait: async (id) => subs.get(id) ?? null, answer: async () => 'Done.', progress: (k, s) => host.progress(k, s) }; }
const drain = async (r) => { const out = []; for await (const x of r.stream) out.push(x); await r.job; return out; };
const llm = () => ({ messages: { async create() { return { content: [{ type: 'text', text: JSON.stringify({ target: 'the cards', changes: [], ruledOut: [], prefs: [], open: '' }) }], usage: {} }; } } });
const thread = () => ({ id: 't_1', kind: 'designer', selector: '#sl-cv-0 .cards', label: 'Cards', createdAt: T, entries: [] });

describe('the block output on its board', () => {
  test('its evidence kept at block reach; a request there: the intent at block reach, D4\'s brief with its findings, the plan\'s kind and citations in the records', async () => {
    const ctx = { ...makeCtx({ seed: { [THREADS_KEY]: [thread()] }, llm: llm() }), db: nodeDb(':memory:') };
    const ev = blockFriction(BUNDLES, { block: 'cards', domain: DOMAIN, paths: ['/a', '/b', '/c'], days: 7 }); const fid = ev.findings[0].id;
    const bad = await post(ctx, 'block/evidence/keep', { block: 'cards', findings: [{ ...ev.findings[0], where: { block: 'hero' } }] }); assert.equal(bad.status, 400, 'another block\'s findings');
    const kept = await post(ctx, 'block/evidence/keep', { block: 'cards', findings: ev.findings, pages: ['/c', '/b', '/a', 'not a path'], views: { '/c': 800, '/b': 600 } }); assert.equal(kept.status, 200); assert.deepEqual(kept.body.pages, ['/c', '/b', '/a']);
    const got = await post(ctx, 'block/evidence', { block: 'cards' }); assert.equal(got.body.findings.length, ev.findings.length); assert.deepEqual(got.body.pages, ['/c', '/b', '/a']);
    const host = engineHost(ctx.store, {}, { db: ctx.db }); const engine = fakeEngine(host, [
      { kind: 'plan', args: { name: 'tap-cards', title: 'Tappable cards', what: 'The whole card leads to its link', kind: 'behaviour', cites: `${fid}, f_notthisrun` } },
      { kind: 'look', args: { class: 'tap-cards', note: 'The whole card leads to its link.', css: '.cards.tap-cards li { cursor: pointer; }' } }]);
    host.attach(engine); ctx.engine = engine; ctx.waitUntil = () => {};
    await quiet(async () => drain(await post(ctx, 'reply', { threadId: 't_1', text: 'make the cards easier to use: people tap the pictures', output: 'block', target: { html: '<div class="cards"></div>' }, reach: { level: 'block', block: 'cards', canvas: 'cards', own: [], looks: [] } })));
    const input = engine.calls[0].input; assert.match(input, /^The intent \(i_[a-z0-9]+, stated by the creator\):\nmake the cards easier to use/); assert.ok(input.includes(fid), 'its findings by id to cite');
    assert.match(input, /The output:[\s\S]*a revision of the cards block[\s\S]*no page's document changes/); assert.match(input, /Its reach is set: every block of the name\. Make the change now; never ask about the reach/); assert.match(input, /the cards block, on every page of the site that uses it/);
    const t = (await stored(ctx)).find((x) => x.id === 't_1'); assert.equal(t.intent.reach, 'block'); assert.deepEqual(t.intent.rests, ev.findings.map((f) => f.id), 'what it rests on, on the thread'); assert.equal(t.intent.own, ev.findings.length); const plan = t.entries.find((e) => e.plan).plan; assert.equal(plan.kind, 'behaviour'); assert.deepEqual(plan.cites, [fid], 'only the run\'s own findings');
    const recs = await memoryFor({ ...ctx, memory: null }).records({ site: 'main--demo--example.aem.page', pages: ['u_main_demo_example_aem_page_attend'] }).catch(() => []);
    const run = (recs.length ? recs : await memoryFor({ ...ctx, memory: null }).records({ site: 'main--demo--example.aem.page' })).find((r) => r.action === 'block' && r.step === 'run');
    assert.equal(run.intent, t.intent.id); const c = run.changes.find((x) => x.on === 'look:cards:tap-cards'); assert.equal(c.kind, 'behaviour'); assert.deepEqual(c.cites, [fid]); assert.equal(c.intent, t.intent.id);
    // its code saved: recorded saved, where
    const w = await post(ctx, 'block/written', { block: 'cards', branch: 'sl-block-cards', pr: 'https://github.com/example/demo/pull/9', looks: ['tap-cards'], via: 'browser' }); assert.equal(w.status, 200);
    const all = await memoryFor({ ...ctx, memory: null }).records({ site: 'main--demo--example.aem.page' }); assert.equal(fold(all).find((x) => x.on === 'look:cards:tap-cards').status, 'saved');
    assert.equal((await post(ctx, 'block/written', { block: 'cards', branch: 'main' })).status, 400, 'never the site\'s own branch'); });
});

describe('the look selected on a block\'s board', () => {
  const asked = async (picked) => { const ctx = { ...makeCtx({ seed: { [THREADS_KEY]: [thread()] }, llm: llm() }), db: nodeDb(':memory:') }; const host = engineHost(ctx.store, {}, { db: ctx.db }); const engine = fakeEngine(host, []); host.attach(engine); ctx.engine = engine; ctx.waitUntil = () => {};
    await quiet(async () => drain(await post(ctx, 'reply', { threadId: 't_1', text: 'a copy of this as a new block', output: 'block', target: { html: '<div class="cards night"></div>' }, reach: { level: 'block', block: 'cards', canvas: 'cards', own: ['night'], looks: ['night', 'dawn'], ...(picked ? { picked } : {}) } }))); return engine.calls[0].input; };
  test('"this" is that look, with its own code; nothing selected, nothing said', async () => {
    const said = await asked({ class: 'night', name: 'Night', note: 'A dark look', css: '.cards.night { background: navy; }', js: '' }); assert.match(said, /Selected on the board: the look "Night" \(\.cards\.night\)\. "This", "it" and "this one" in the request are this look, never another[\s\S]*\.cards\.night \{ background: navy; \}/); assert.doesNotMatch(said, /Its own script/);
    assert.doesNotMatch(await asked(null), /Selected on the board/); assert.doesNotMatch(await asked({ class: 'a b"' }), /Selected on the board/); });
});

describe('a block\'s behaviour asked on its board', () => {
  const runWith = async (args, level, output = 'block') => { const ctx = { ...makeCtx({ seed: { [THREADS_KEY]: [thread()] }, llm: llm() }), db: nodeDb(':memory:') }; const host = engineHost(ctx.store, {}, { db: ctx.db }); const engine = fakeEngine(host, [{ kind: 'change', args }]);
    host.attach(engine); ctx.engine = engine; ctx.waitUntil = () => {}; const said = [];
    await quiet(async () => drain(await post(ctx, 'reply', { threadId: 't_1', text: 'tapping a card follows its link', ...(output ? { output } : {}), target: { html: '<div class="cards"></div>' }, reach: { level, block: 'cards', canvas: 'cards', own: [], looks: [] } })));
    for (const e of (await stored(ctx)).find((x) => x.id === 't_1').entries) said.push(e); return said; };
  const js = "document.querySelectorAll('.cards li').forEach((li) => { const a = li.querySelector('a'); if (a) li.addEventListener('click', () => a.click()); });";
  // a direction (FEEDBACK F40): the engine's make_direction on the block's board
  const runCalls = async (calls) => { const ctx = { ...makeCtx({ seed: { [THREADS_KEY]: [thread()] }, llm: llm() }), db: nodeDb(':memory:') }; const host = engineHost(ctx.store, {}, { db: ctx.db }); const engine = fakeEngine(host, calls);
    host.attach(engine); ctx.engine = engine; ctx.waitUntil = () => {};
    await quiet(async () => drain(await post(ctx, 'reply', { threadId: 't_1', text: 'two new directions for this block', output: 'block', target: { html: '<div class="cards"></div>' }, reach: { level: 'block', block: 'cards', canvas: 'cards', own: [], looks: [] } })));
    return (await stored(ctx)).find((x) => x.id === 't_1').entries; };
  const dir = (slug, more = {}) => ({ kind: 'direction', args: { slug, title: slug, note: 'Another take on the cards.', css: '.cards { display: grid; }\n.cards .cards-item { margin: 0; }', js: 'export default function decorate(block) { block.dataset.d = "1"; }', contract: '{"title":"Cards"}', sample: '<div class="cards"><div><div>One</div></div></div>', ...more } });
  test('a direction of the block: a block of its own name beside the block, connected to it; two asked at once both stay; spun off, a new block', async () => {
    const es = await runCalls([dir('editorial'), dir('compact')]); const made = es.filter((e) => e.proposal?.block); assert.equal(made.length, 2, JSON.stringify(es.map((e) => e.text)));
    assert.deepEqual(made.map((e) => e.proposal.block.name), ['cards-editorial', 'cards-compact']); assert.deepEqual(made.map((e) => e.node), ['block:cards-editorial', 'block:cards-compact']);
    assert.ok(made.every((e) => e.from === 'block:cards' && e.proposal.block.direction.of === 'cards' && !e.proposal.replacedBy && e.proposal.shown !== false), JSON.stringify(made.map((e) => [e.from, e.proposal.block.direction, e.proposal.replacedBy, e.proposal.shown])));
    assert.match(made[0].proposal.ops[0].css, /^\.cards-editorial \{ display: grid; \}\n\.cards-editorial \.cards-item/); assert.match(made[0].proposal.block.sample, /^<div class="cards-editorial">/); assert.equal(made[0].proposal.reach.block, 'cards-editorial');
    const none = await runCalls([dir('')]); assert.ok(!none.some((e) => e.proposal?.block), 'a direction with no name of its own is not made');
    // revised (the whole block again under the name it is drawn with): still the direction it was, and the version before gives way to it
    const rev = (await runCalls([dir('editorial'), { kind: 'block', args: { name: 'cards-editorial', title: 'Editorial', note: 'Calmer still.', css: '.cards-editorial { display: block; }', js: 'export default function decorate() {}', contract: '{"title":"Cards"}', sample: '<div class="cards-editorial"><div><div>One</div></div></div>' } }])).filter((e) => e.proposal?.block);
    assert.equal(rev.length, 2); assert.ok(rev[0].proposal.replacedBy && rev[0].proposal.shown === false);
    // a look asked from one direction's node, in a thread that made two: added to the one named, not to the last made
    { const ctx = { ...makeCtx({ seed: { [THREADS_KEY]: [thread()] }, llm: llm() }), db: nodeDb(':memory:') }; const host = engineHost(ctx.store, {}, { db: ctx.db }); ctx.waitUntil = () => {};
      const plan = []; const engine = fakeEngine(host, plan); host.attach(engine); ctx.engine = engine;
      const go = async (calls, body) => { plan.splice(0, plan.length, ...calls); await quiet(async () => drain(await post(ctx, 'reply', { threadId: 't_1', target: { html: '<div class="cards"></div>' }, ...body }))); };
      await go([dir('editorial'), dir('compact')], { text: 'two new directions for this block', output: 'block', reach: { level: 'block', block: 'cards', canvas: 'cards', own: [], looks: [] } });
      await go([{ kind: 'look', args: { class: 'airy', note: 'More air.', css: '.cards-editorial.airy { gap: 64px; }' } }], { text: 'a new variant of it, with more air', reach: { level: 'new-block', newBlock: { name: 'cards-editorial', blocks: [] } } });
      const live = (await stored(ctx)).find((x) => x.id === 't_1').entries.filter((e) => e.proposal?.block && !e.proposal.replacedBy).map((e) => [e.proposal.block.name, (e.proposal.block.contract?.looks || []).map((l) => l.class || l.name).join(), !!e.proposal.block.direction]);
      assert.deepEqual(live, [['cards-compact', 'default', true], ['cards-editorial', 'default,airy', true]], JSON.stringify(live)); }
    // and a revision of one direction leaves the other directions of the thread on the board
    { const both = (await runCalls([dir('editorial'), dir('compact'), { kind: 'block', args: { name: 'cards-editorial', title: 'Editorial', note: 'Calmer still.', css: '.cards-editorial { display: block; }', js: 'export default function decorate() {}', contract: '{"title":"Cards"}', sample: '<div class="cards-editorial"><div><div>One</div></div></div>' } }])).filter((e) => e.proposal?.block);
      assert.deepEqual(both.map((e) => [e.proposal.block.name, !!e.proposal.replacedBy]), [['cards-editorial', true], ['cards-compact', false], ['cards-editorial', false]]); } assert.deepEqual(rev[1].proposal.block.direction, rev[0].proposal.block.direction); assert.equal(rev[1].proposal.block.direction.of, 'cards'); assert.equal(rev[1].from, 'block:cards');
    const sp = (await runCalls([dir('x', { spin_off: 'offer-cards', css: '.offer-cards { display: grid; }', sample: '<div class="offer-cards"><div><div>One</div></div></div>' })])).find((e) => e.proposal?.block); assert.ok(sp, 'spun off');
    assert.equal(sp.proposal.block.name, 'offer-cards'); assert.deepEqual(sp.proposal.block.spun, { from: 'cards' }); assert.equal(sp.proposal.block.direction, undefined); assert.equal(sp.node, 'block:offer-cards'); assert.equal(sp.from, 'block:cards'); });

  test('a revision\'s behaviour (change with js) at every block of the name: a script op beside its CSS, checked; at one instance, or not finding its blocks, refused', async () => {
    let es = await runWith({ note: 'The whole card follows its link', css: '', js }, 'block'); const pr = es.find((e) => e.proposal)?.proposal; assert.ok(pr, JSON.stringify(es.map((e) => e.text)));
    assert.deepEqual(pr.ops.map((o) => o.op), ['script']); assert.equal(pr.ops[0].js, js);
    es = await runWith({ note: 'x', css: '', js }, 'element', null); assert.ok(!es.some((e) => e.proposal), 'one instance, asked outside the block output: a behaviour is for every block of the name');
    // the block output has its reach (every block of the name): a request sent at one instance's reach is made for the block, never asked about
    es = await runWith({ note: 'The whole card follows its link', css: '', js }, 'element'); const up = es.find((e) => e.proposal)?.proposal; assert.equal(up?.reach?.level, 'block', JSON.stringify(es.map((e) => e.text)));
    es = await runWith({ note: 'x', css: '', js: "document.querySelectorAll('li').forEach(() => {});" }, 'block'); assert.ok(!es.some((e) => e.proposal), 'it must find its blocks by their class'); });
});

describe('a block\'s code', () => {
  const files = { 'blocks/cards/cards.css': '.cards { display: grid; }\n', 'design/components/cards.json': JSON.stringify({ name: 'cards', looks: [] }), 'design/components/cards.md': '# Cards\n' };
  const gh = (asked) => async (m, p, body) => { asked.push([m, p, body]); if (p.endsWith('/git/ref/heads/main')) return { object: { sha: 'base1' } }; if (p.endsWith('/git/commits/base1')) return { tree: { sha: 'tree0' } };
    if (p.includes('/contents/')) { const f = decodeURIComponent(p.split('/contents/')[1].split('?')[0]); if (f in files) return { content: Buffer.from(files[f]).toString('base64') }; throw Object.assign(new Error('nf'), { status: 404 }); }
    if (p.endsWith('/git/trees')) return { sha: 'tree1' }; if (p.endsWith('/git/commits')) return { sha: 'c1' }; if (p.endsWith('/pulls')) return { html_url: 'https://github.com/example/demo/pull/9' }; return {}; };
  test('a revision and a new look: the block\'s stylesheet written once with both, the look declared, its branch named for the block, its pull request says authors apply a look', async () => {
    const asked = []; const site = { org: 'example', site: 'demo', ref: 'main' }; const looks = [{ block: 'cards', class: 'tap-cards', css: '.cards.tap-cards li { cursor: pointer; }', note: 'Tappable.' }]; const revisions = [{ block: 'cards', css: '.cards img { border-radius: 4px; }', note: 'Rounder pictures.' }];
    assert.deepEqual(codeFiles({ looks, revisions }).sort(), ['blocks/cards/cards.css', 'design/components/cards.json', 'design/components/cards.md']);
    const r = await writeCode({ site, path: '', branchName: 'block cards', looks, revisions, block: 'cards', gh: gh(asked) }); assert.equal(r.branch, 'sl-block-cards');
    const tree = asked.find(([, p]) => p.endsWith('/git/trees'))[2].tree; const css = tree.filter((f) => f.path === 'blocks/cards/cards.css'); assert.equal(css.length, 1, 'one write of the stylesheet');
    assert.match(css[0].content, /^\.cards \{ display: grid; \}\n\n\/\* Stardust Live: a revision of cards, Rounder pictures\. \*\/\n\.cards img[\s\S]*\/\* Stardust Live: the tap-cards look, Tappable\. \*\//);
    assert.match(asked.find(([m, p]) => m === 'POST' && p.endsWith('/git/commits'))[2].message, /^The cards block: new look tap-cards \(cards\); a revision of cards/);
    const pr = await openPullRequest({ site, path: '', branch: r.branch, looks, revisions, block: 'cards', pages: ['/c', '/b'], gh: gh(asked) }); assert.ok(pr.pr);
    const body = asked.find(([m, p]) => m === 'POST' && p.endsWith('/pulls'))[2]; assert.match(body.title, /^The cards block:/); assert.match(body.body, /A new look is for authors to apply: no page's document is changed/); assert.match(body.body, /main--demo--example\.aem\.page\/c/);
    const bad = await writeCode({ site, path: '', branchName: 'block cards', revisions: [{ block: 'cards', css: '@import url(x.css);' }], block: 'cards', gh: gh([]) }); assert.equal(bad.status, 400); });

  test('a revision\'s behaviour: replayed in the block\'s own module after its decorate(), checked; refused with why where it cannot be written; the same replay for the drafts', async () => {
    const site = { org: 'example', site: 'demo', ref: 'main' }; files['blocks/cards/cards.js'] = "export default function decorate(block) {\n  block.classList.add('ready');\n}\n";
    const ops = [{ op: 'script', js: "block.querySelectorAll('li').forEach((li) => { const a = li.querySelector('a'); if (a) li.addEventListener('click', () => a.click()); });" }, { op: 'attr', target: ':scope li', set: { 'data-tap': 'card' } }];
    assert.deepEqual(codeFiles({ revisions: [{ block: 'cards', css: '', ops }] }), ['blocks/cards/cards.js']);
    const asked = []; const r = await writeCode({ site, path: '', branchName: 'block cards', revisions: [{ block: 'cards', css: '', ops, note: 'Whole card taps' }], block: 'cards', gh: gh(asked) }); assert.equal(r.branch, 'sl-block-cards', JSON.stringify(r));
    const js = asked.find(([, p]) => p.endsWith('/git/trees'))[2].tree.find((f) => f.path === 'blocks/cards/cards.js').content;
    assert.match(js, /^function decorate\(block\) \{\n  block\.classList\.add\('ready'\);/); assert.match(js, /const SL_SCRIPTS = \[/); assert.match(js, /export default async function decorateWithChanges\(block\) \{\n  await decorate\(block\);\n  slApply\(block, SL_OPS, "cards"\);/);
    assert.match(asked.find(([m, p]) => m === 'POST' && p.endsWith('/git/commits'))[2].message, /a new behaviour of cards/);
    delete files['blocks/cards/cards.js']; let no = await writeCode({ site, path: '', branchName: 'block cards', revisions: [{ block: 'cards', ops }], block: 'cards', gh: gh([]) }); assert.equal(no.status, 409); assert.match(no.error, /no module \(blocks\/cards\/cards\.js\)/);
    files['blocks/cards/cards.js'] = 'const x = 1;\n'; no = await writeCode({ site, path: '', branchName: 'block cards', revisions: [{ block: 'cards', ops }], block: 'cards', gh: gh([]) }); assert.match(no.error, /no default export function/);
    files['blocks/cards/cards.js'] = 'export default function decorate(b) {}\n'; no = await writeCode({ site, path: '', branchName: 'block cards', revisions: [{ block: 'cards', ops: [{ op: 'script', js: 'eval(location.hash)' }] }], block: 'cards', gh: gh([]) }); assert.equal(no.status, 400);
    no = await writeCode({ site, path: '', branchName: 'block cards', revisions: [{ block: 'cards', ops: [{ op: 'insert', parent: ':scope', html: '<img src=x onerror=alert(1)>' }] }], block: 'cards', gh: gh([]) }); assert.match(no.error, /markup that runs/);
    delete files['blocks/cards/cards.js'];
    const ctx = makeCtx({ seed: {} }); const ok = await post(ctx, 'block/replay', { block: 'cards', ops }); assert.match(ok.body.js, /slApply\(b, SL_OPS, "cards"\); b\.setAttribute\('data-sl-replayed', ''\)/);
    assert.equal((await post(ctx, 'block/replay', { block: 'cards', ops: [{ op: 'script', js: 'document.cookie' }] })).status, 400); });
  test('a behaviour that is for one block of the name keeps that in the saved code and in the replay', () => {
    const ops = [{ op: 'script', js: 'block.title = 1;', only: '.cards.second' }, { op: 'script', js: 'block.title = 2;' }];
    for (const js of [replaySnippet('cards', ops), withReplay('export default function decorate(block) {}\n', ops, 'v', 'cards')]) { const list = JSON.parse(/SL_OPS = (\[[\s\S]*?\]);/.exec(js)[1]); assert.deepEqual(list, [{ only: '.cards.second', op: 'script', script: 0 }, { op: 'script', script: 1 }]); } });
  test('an op on the block itself (`:scope`): the replay finds the block too; for every other op the replay is written as it always was', () => {
    const plain = replaySnippet('cards', [{ op: 'attr', target: ':scope > .a', set: { title: 'x' } }]); assert.ok(!plain.includes('[block]')); assert.match(plain, /\[\.\.\.block\.querySelectorAll\(s\)\]/);
    for (const o of [{ op: 'attr', target: ':scope', set: { title: 'x' } }, { op: 'insert', parent: ':scope', position: 'afterbegin', html: '<p>x</p>' }, { op: 'attr', target: ':scope, :scope > .a', set: { title: 'x' } }]) assert.match(replaySnippet('cards', [o]), /\? \[block\] : \[\]\), \.\.\.block\.querySelectorAll\(s\)\]/, JSON.stringify(o));
    assert.match(withReplay('export default function decorate(block) {}\n', [{ op: 'attr', target: ':scope', set: { title: 'x' } }], 'v', 'cards'), /\? \[block\] : \[\]/); });
});

describe('the block output in real use (the series\' dry run)', () => {
  const HOST = 'main--demo--example.aem.page';
  const live = (path, src, n) => Array.from({ length: n }, () => ({ id: Math.random().toString(36).slice(2), url: `https://${HOST}${path}`, time: T, timeSlot: T, userAgent: 'mobile:ios', weight: 100, events: [{ checkpoint: 'enter' }, { checkpoint: 'click', source: src }] }));
  test('the live site names its blocks otherwise: a block found by its name\'s words (cmp-teaser for teaser), the rest of its pages\' friction as nearby', () => {
    assert.ok(sameBlock('cmp-teaser', 'teaser') && sameBlock('home-hero-section', 'hero') && !sameBlock('herobanner', 'hero') && !sameBlock('cards', 'teaser'));
    const b = [...live('/a', '.cmp-teaser .cmp-teaser__image img', 12), ...live('/a', '#home-signin-panel .option__item', 12)];
    const r = blockFriction(b, { block: 'teaser', domain: HOST, paths: ['/a'] }); assert.equal(r.findings.length, 1, JSON.stringify(r.findings.map((f) => f.says))); assert.equal(r.findings[0].where.block, 'teaser');
    assert.equal(r.nearby.length, 1); assert.notEqual(r.nearby[0].where.block, 'teaser'); assert.match(r.nearby[0].says, /the live site's markup names it otherwise/);
    assert.deepEqual([...livePaths('/', '/en/', ['/', '/x'])], [['/en', '/'], ['/en/x', '/x']], 'the copy\'s pages on the live site, as its page is mapped');
    assert.deepEqual([...livePaths('/', '/en-us', ['/en-us/a/b', '/c'])], [['/en-us/a/b', '/en-us/a/b'], ['/en-us/c', '/c']], 'a page that already carries the production\'s prefix keeps it once'); });
  test('without the extension, the server reads the block\'s evidence with the key it holds; nearby findings kept beside its own', async () => {
    const ctx = makeCtx({ seed: { [`optelkey:${HOST}`]: { key: 'k' }, 'blockusage2:example/demo': { usage: { teaser: { total: 2 } }, where: { teaser: ['/a', '/b'] }, at: T } } }); const was = globalThis.fetch;
    globalThis.fetch = async () => new Response(JSON.stringify({ rumBundles: [...live('/a', '.cmp-teaser .cmp-teaser__image img', 12), ...live('/b', '#home-signin-panel .option__item', 12)] }), { status: 200, headers: { 'content-type': 'application/json' } });
    try { const r = await post(ctx, 'block/evidence', { block: 'teaser', read: true }); assert.equal(r.status, 200, JSON.stringify(r.body)); assert.ok(r.body.findings.some((f) => f.where.block === 'teaser')); assert.ok(r.body.findings.some((f) => f.where.block !== 'teaser'), 'nearby');
      assert.equal(r.body.by, 'server'); assert.deepEqual(r.body.pages.slice().sort(), ['/a', '/b']); } finally { globalThis.fetch = was; }
    const k = await post(makeCtx({ seed: {} }), 'block/evidence/keep', { block: 'teaser', findings: [], nearby: blockFriction(live('/b', '#home-signin-panel .option__item', 12), { block: 'teaser', domain: HOST, paths: ['/b'] }).nearby }); assert.equal(k.body.nearby, 1); });
  test('a named block this page does not have: its board opens on the most viewed page that uses it', async () => {
    const ctx = makeCtx({ seed: { 'blockusage2:example/demo': { usage: { teaser: { total: 2 } }, where: { teaser: ['/x', '/y'] }, at: T }, 'blockpages:main--demo--example.aem.page:teaser': { pages: ['/y', '/x'], at: T } } });
    const r = await post(ctx, 'ask/route', { text: 'Give the teaser block more room on every page', where: 'page' }); assert.equal(r.body.act.output, 'block'); assert.equal(r.body.act.named, true); assert.equal(r.body.act.at, '/y');
    const here = await post(makeCtx({ seed: { 'blockusage2:example/demo': { usage: { teaser: { total: 2 } }, where: { teaser: ['/attend'] }, at: T } } }), 'ask/route', { text: 'Give the teaser block more room on every page', where: 'page' }); assert.equal(here.body.act.at, undefined, 'this page has it: here'); });
  test('a revision of the block (CSS, or a behaviour) is recorded made; Save code records it saved', async () => {
    for (const [args, kind] of [[{ note: 'More room', css: '.cards { padding: 2rem; }' }, 'design'], [{ note: 'Whole card taps', css: '', js: "document.querySelectorAll('.cards li').forEach(() => {});" }, 'behaviour']]) {
      const ctx = { ...makeCtx({ seed: { [THREADS_KEY]: [thread()] }, llm: llm() }), db: nodeDb(':memory:') }; const host = engineHost(ctx.store, {}, { db: ctx.db }); const engine = fakeEngine(host, [{ kind: 'change', args }]); host.attach(engine); ctx.engine = engine; ctx.waitUntil = () => {};
      await quiet(async () => drain(await post(ctx, 'reply', { threadId: 't_1', text: 'the cards', output: 'block', target: { html: '<div class="cards"></div>' }, reach: { level: 'block', block: 'cards', canvas: 'cards', own: [], looks: [] } })));
      const recs = await memoryFor({ ...ctx, memory: null }).records({ site: 'main--demo--example.aem.page' }); const run = recs.find((r) => r.action === 'block' && r.step === 'run'); assert.ok(run, kind);
      const c = run.changes.find((x) => x.on === 'block:cards'); assert.equal(c?.kind, kind, JSON.stringify(run.changes)); assert.equal(c.status, 'made');
      await post(ctx, 'block/written', { block: 'cards', branch: 'sl-block-cards', revisions: ['x'] }); assert.equal(fold(await memoryFor({ ...ctx, memory: null }).records({ site: 'main--demo--example.aem.page' })).find((x) => x.on === 'block:cards').status, 'saved'); } });
});
