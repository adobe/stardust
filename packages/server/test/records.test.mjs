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
// Records for every action and the memory brief (records.mjs): what a variants run, its review, the gate, a save and a discard leave;
// a new page made, saved, discarded; a block's board (a look made, taken off, kept in a version); the brief each action reads, filtered by
// scope and reach, never widening a change; recall; one person's memory never another's.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { createHandler, engineHost } from '../src/handlers.mjs';
import { recordOf, fold, lastStatus, briefText, recallText, BRIEF_RULES } from '../src/records.mjs';
import { memoryFor, kvMemory } from '../src/memorydb.mjs';
import { nodeDb } from '../src/db-node.mjs';
import { makeCtx, post, stored, quiet, THREADS_KEY, PID, URL_ATTEND } from './helpers.mjs';

const SITE = 'main--demo--example.aem.page'; const OTHER = 'https://main--demo--example.aem.page/other'; const OTHER_PID = 'u_main_demo_example_aem_page_other';
const PLAIN = `<div>\n<div class="hero">\n<div>\n<div>\n<h1 id="come">Come along</h1>\n<p>Join us for the day.</p>\n<p><strong><a href="/tickets">Get tickets</a></strong></p>\n</div>\n</div>\n</div>\n</div>\n<div>\n<div class="cards">\n<div><div><p>A talk</p><p><a href="/a">Read</a></p></div></div>\n<div><div><p>B talk</p><p><a href="/b">Read</a></p></div></div>\n</div>\n</div>`;
const DRAWN = [{ block: 'hero', classes: [], html: '<div class="hero block"><div><div><h1>Attend</h1></div></div></div>', css: '.hero { padding: 1rem; }' }, { block: 'cards', classes: [], html: '<div class="cards block"><ul><li><div class="cards-card-body"><p>A</p></div></li></ul></div>', css: '' }];
const USAGE = { 'blockusage2:example/demo': { usage: { hero: { total: 4, combos: { '': 4 }, examples: {} }, cards: { total: 3, combos: { '': 3 }, examples: {} } }, content: [], pages: 3, where: {}, at: new Date().toISOString() } };
// a model for the memory's words: a comment thread's record, or an action's words (the creator's preference only from their own words)
const WORDS = { changes: [{ n: 1, what: 'a members-first page, the hero greeting members', why: 'members find their benefits first' }], ruledOut: ['no carousels: too slow on phones'], prefs: ['on phones, short headings'], open: '' };
const llm = (words = WORDS) => ({ calls: [], messages: { async create(req) { llm.last = req; const sys = String(req.system || '');
  const out = /one comment thread/.test(sys) ? { target: 'the cards', changes: [], ruledOut: [], prefs: [], open: '' } : words; return { content: [{ type: 'text', text: JSON.stringify(out) }], usage: {} }; } } });
// a fake engine: start() runs the tools through the real host, then settles (as engine.test.mjs)
function fakeEngine(host, plan, tag = '') { let n = 0; const subs = new Map();
  return { calls: [], async start(o) { this.calls.push(o); const id = ++n; const done = (async () => { for (const [i, a] of plan.entries()) await host.made(o.doc, a.kind, a.args, `${tag}${id}_${i}`); return { status: 'done', answer: 9 }; })(); subs.set(id, done);
      host.started(o.doc, { conv: 7, sub: id }); return { convId: 7, subId: id }; },
    tools: async () => [], wait: async (id) => subs.get(id) ?? null, answer: async () => 'Done.', progress: (k, s) => host.progress(k, s) }; }
const VARIANTS = [{ kind: 'look', args: { block: 'hero', class: 'member-welcome', note: 'A welcome for members.', css: '.hero.member-welcome { padding: 2rem; }' } },
  { kind: 'variant', args: { slug: 'members', title: 'Members first', intent: 'Leads with member benefits.', signals: 'Given: members', sections: JSON.stringify([{ from: 0, look: { block: 'hero', class: 'member-welcome' } }, { from: 1 }]) } },
  { kind: 'variant', args: { slug: 'plain', title: 'Talks first', intent: 'Puts the talks first.', signals: 'Given: talks', sections: '[{"from": 1}, {"from": 0}]' } }];
const withEngine = (ctx, plan) => { const host = engineHost(ctx.store, {}, { db: ctx.db || null }); const engine = fakeEngine(host, plan); host.attach(engine); ctx.engine = engine; ctx.waitUntil = () => {}; return { host, engine }; };
const drain = async (r) => { const out = []; for await (const x of r.stream) out.push(x); await r.job; return out; };
const variantsRun = (ctx, call = post, extra = {}) => quiet(async () => drain(await call(ctx, 'variants/make', { followUp: 'one for members; no carousels, they are too slow on phones', n: 2, blocks: ['hero', 'cards'], rendered: DRAWN, plain: PLAIN, ...extra })));
const recordsOf = async (ctx, url = URL_ATTEND) => (await memoryFor({ ...ctx, memory: null }).records({ site: SITE, pages: [PID, OTHER_PID] })).filter((r) => r.action !== 'comment');
// a host with a sign-in (memory-db.test.mjs): body.who names who asks
const PEOPLE = { ana: { email: 'ana@example.com', name: 'Ana', userId: 'U_ANA', via: 'session' }, ben: { email: 'ben@example.com', name: 'Ben', userId: 'U_BEN', via: 'session' } };
const signedIn = createHandler({ auth: { config: { required: true, signIn: null }, user: async (ctx, req) => PEOPLE[req.body?.who] || { email: '', name: '', first: '', via: 'anonymous' } } });
const as = (who) => (ctx, route, body = {}) => signedIn({ method: 'POST', route, body: { url: URL_ATTEND, who, ...body }, query: {} }, { ...ctx, memory: null });

describe('records.mjs: a record\'s shape', () => {
  test('a record has an id, its scope, its action and its changes with a status each (a fact); anything else is refused or dropped', () => {
    const r = recordOf({ action: 'variants', step: 'run', scope: { site: SITE, page: PID, path: '/attend' }, intent: 'i_abcd1234', findings: ['f_abcd1234', 'nope'],
      changes: [{ what: 'a members-first page', kind: 'page', status: 'made', why: 'members', on: 'variant:/attend/variants/set-1/members' }, { what: 'x', status: 'liked' }, { what: 'y', kind: 'mood', status: 'saved' }], prefs: ['on phones, short headings'], extra: 1 });
    assert.match(r.id, /^r_[a-z0-9]+$/); assert.equal(r.action, 'variants'); assert.deepEqual(r.findings, ['f_abcd1234']); assert.equal(r.extra, undefined);
    assert.deepEqual(r.changes, [{ what: 'a members-first page', kind: 'page', status: 'made', why: 'members', on: 'variant:/attend/variants/set-1/members' }, { what: 'y', status: 'saved' }]);
    assert.ok(recordOf({ action: 'comment', changes: [{ what: 'x', status: 'made' }] }).error, 'a comment\'s record is the comment memory\'s');
    assert.ok(recordOf({ action: 'variants', changes: [] }).error); assert.ok(!recordOf({ action: 'intent', step: 'chosen', says: 'for members', changes: [] }).error); });
  test('fold: a change stands at its last record\'s status, with the words it was made with and the reason its status changed', () => {
    const on = 'variant:/attend/variants/set-1/members';
    const recs = [recordOf({ action: 'variants', step: 'run', at: '2026-12-01T10:00:00Z', changes: [{ on, what: 'members first', why: 'members', status: 'made', kind: 'page' }] }),
      recordOf({ action: 'variants', step: 'gate', at: '2026-12-01T10:05:00Z', changes: [{ on, status: 'taken-back', why: 'spills on phones' }] }),
      recordOf({ action: 'variants', step: 'save', at: '2026-12-01T10:09:00Z', changes: [{ on, status: 'saved' }] })];
    const [c] = fold(recs.reverse()); assert.equal(c.status, 'saved'); assert.equal(c.what, 'members first'); assert.equal(c.why, 'members'); assert.equal(c.reason, undefined);
    assert.equal(lastStatus(recs, on), 'saved'); assert.equal(lastStatus(recs, 'variant:/x'), null); });
});

describe('records for every action: variants', () => {
  test('a run writes one record: every variant, look and block it made, each made (a draft), its intent and findings; the words from a small model call, preferences only from the creator\'s own words', async () => {
    for (const db of [null, nodeDb(':memory:')]) {
      const ctx = { ...makeCtx({ seed: { [THREADS_KEY]: [], ...USAGE }, llm: llm() }), db }; withEngine(ctx, VARIANTS);
      const ev = await variantsRun(ctx); const set = ev.at(-1).set; assert.deepEqual(set.variants.map((v) => v.slug), ['members', 'plain']);
      const recs = await recordsOf(ctx); const run = recs.find((r) => r.step === 'run'); const intent = recs.find((r) => r.action === 'intent');
      assert.equal(run.action, 'variants'); assert.equal(run.intent, set.intent.id); assert.equal(intent.step, 'chosen'); assert.equal(intent.says, 'one for members; no carousels, they are too slow on phones');
      assert.deepEqual(run.changes.map((c) => [c.on, c.kind, c.status]), [[`variant:${set.variants[0].path}`, 'page', 'made'], [`variant:${set.variants[1].path}`, 'page', 'made'], ['look:hero:member-welcome', 'design', 'made']]);
      assert.equal(run.changes[0].what, 'a members-first page, the hero greeting members', 'the model\'s words'); assert.equal(run.changes[1].what, 'Talks first', 'the facts\' words where the model gave none');
      assert.deepEqual(run.prefs, ['on phones, short headings']); assert.deepEqual(run.ruledOut, ['no carousels: too slow on phones']); assert.equal(run.words, 'model');
      assert.equal(run.scope.site, SITE); assert.equal(run.scope.path, '/attend'); assert.equal(run.ref.set, set.id);
      assert.match(llm.last.messages[0].content, /What the creator asked, in their words:\none for members; no carousels/); assert.match(llm.last.system, /Only the creator's own words make ruledOut and prefs/); }
  });
  test('without a model the facts\' words stand and no preference is made up', async () => {
    const ctx = makeCtx({ seed: { [THREADS_KEY]: [], ...USAGE } }); withEngine(ctx, VARIANTS); await variantsRun(ctx);
    const run = (await recordsOf(ctx)).find((r) => r.step === 'run'); assert.equal(run.changes[0].what, 'Members first'); assert.equal(run.changes[0].why, 'Leads with member benefits.');
    assert.deepEqual(run.prefs, []); assert.deepEqual(run.ruledOut, []); assert.equal(run.words, undefined); });
  test('the gate takes a look back (taken back, with why), the creator discards a draft (discarded, no why of its own), saves one (saved, once), saves its code (the looks saved)', async () => {
    const ctx = { ...makeCtx({ seed: { [THREADS_KEY]: [], ...USAGE } }), db: nodeDb(':memory:') }; withEngine(ctx, VARIANTS); const set = (await variantsRun(ctx)).at(-1).set;
    const [members, plain] = set.variants;
    const g = await quiet(() => post(ctx, 'variants/revert', { setId: set.id, reverts: [{ slug: 'members', looks: [{ block: 'hero', class: 'member-welcome' }], why: ['its heading spills on a phone'] }] }));
    assert.equal(g.body.done.length, 1);
    await post(ctx, 'variants/remove', { setId: set.id, slug: 'plain' });
    const origin = new URL(URL_ATTEND).origin; await post(ctx, 'variants/written', { setId: set.id, urls: { [members.path]: `${origin}${members.path}` } });
    await post(ctx, 'variants/written', { setId: set.id, urls: { [members.path]: `${origin}${members.path}` } }); // again: nothing new to record
    const recs = await recordsOf(ctx); const by = (step) => recs.filter((r) => r.step === step);
    assert.deepEqual(by('gate')[0].changes.map((c) => [c.on, c.status, c.why]), [['look:hero:member-welcome', 'taken-back', 'its heading spills on a phone']]);
    assert.deepEqual(by('discard')[0].changes.map((c) => [c.on, c.status, c.why, c.what]), [[`variant:${plain.path}`, 'discarded', undefined, 'Talks first']]);
    assert.equal(by('save').length, 1); assert.deepEqual(by('save')[0].changes.map((c) => [c.on, c.status]), [[`variant:${members.path}`, 'saved']]);
    const now = new Map(fold(recs).map((c) => [c.on, c.status])); assert.equal(now.get(`variant:${members.path}`), 'saved'); assert.equal(now.get(`variant:${plain.path}`), 'discarded'); assert.equal(now.get('look:hero:member-welcome'), 'taken-back');
    // Save code: the set's branch kept (it was lost before), and its looks and blocks saved
    const set2 = (await (async () => { const ctx2 = { ...makeCtx({ seed: { [THREADS_KEY]: [], ...USAGE } }), db: nodeDb(':memory:') }; withEngine(ctx2, VARIANTS); const s = (await variantsRun(ctx2)).at(-1).set;
      const w = await post(ctx2, 'variants/written', { setId: s.id, urls: {}, code: true, branch: 'sl-attend-set-1', pr: 'https://github.com/example/demo/pull/7' }); return { w, recs: await recordsOf(ctx2) }; })());
    assert.equal(set2.w.body.sets.at(-1).branch, 'sl-attend-set-1'); assert.equal(set2.w.body.sets.at(-1).pr, 'https://github.com/example/demo/pull/7');
    assert.deepEqual(set2.recs.find((r) => r.step === 'save').changes.map((c) => [c.on, c.status, c.why]), [['look:hero:member-welcome', 'saved', 'its code on sl-attend-set-1']]); });
  test('a discard is never a dislike: its why is only the creator\'s words when they give them, and the brief says what a discard means', async () => {
    const ctx = makeCtx({ seed: { [THREADS_KEY]: [], ...USAGE } }); withEngine(ctx, VARIANTS); const set = (await variantsRun(ctx)).at(-1).set;
    await post(ctx, 'variants/remove', { setId: set.id, slug: 'plain', why: 'the talks are not ready yet' });
    const d = (await recordsOf(ctx)).find((r) => r.step === 'discard'); assert.equal(d.changes[0].why, 'the talks are not ready yet'); assert.deepEqual(d.prefs, []);
    const brief = (await post(ctx, 'memory/brief', { action: 'variants', blocks: ['hero', 'cards'] })).body.brief;
    assert.match(brief, /Talks first \(page\): discarded \(the talks are not ready yet\)/); assert.match(brief, /a fact about that one, never a dislike of its kind/); });
  test('the review records the drafts and looks it made again; its brief is what changed since the run', async () => {
    const ctx = makeCtx({ seed: { [THREADS_KEY]: [], ...USAGE } }); const { engine } = withEngine(ctx, VARIANTS); const set = (await variantsRun(ctx)).at(-1).set;
    await post(ctx, 'variants/remove', { setId: set.id, slug: 'plain' });
    // the review: the same conversation looks and makes the members variant again
    const stored0 = await stored(ctx); stored0.find((x) => x.id === set.threadId).engine = { conv: 7, sub: 1, done: true }; await ctx.store.put(THREADS_KEY, stored0);
    const host2 = engineHost(ctx.store); const eng2 = fakeEngine(host2, [{ kind: 'variant', args: { ...VARIANTS[1].args, intent: 'Leads with member benefits, shorter.' } }], 'rv'); host2.attach(eng2); ctx.engine = eng2; void engine;
    const ev = await quiet(async () => drain(await post(ctx, 'variants/review', { setId: set.id, review: { images: [], findings: ['the hero heading wraps'] } })));
    assert.equal(ev.at(-1).type, 'revised'); const input = eng2.calls[0].input[0].text; assert.match(input, /Since this work was made, where each stands now:\n- Talks first \(page\): discarded/);
    const rv = (await recordsOf(ctx)).find((r) => r.step === 'review'); assert.deepEqual(rv.changes.map((c) => [c.on, c.status, c.why]), [[`variant:${set.variants[0].path}`, 'made', 'made again after looking at the drafts']]); });
});

describe('records for every action: a new page', () => {
  const NEWPAGE = [{ kind: 'newpage', args: { title: 'Our team', description: 'Who we are.', html: '<div><h1>Our team</h1><p>[Names]</p></div>', note: 'The team page.' } }];
  test('made (a draft), saved when written, its intent chosen; another one deleted before it was written is discarded', async () => {
    const ctx = { ...makeCtx({ seed: { [THREADS_KEY]: [] }, llm: llm({ changes: [{ n: 1, what: 'a team page with placeholders for names' }], ruledOut: [], prefs: ['no stock photos of people'], open: '' }) }), db: nodeDb(':memory:') }; withEngine(ctx, NEWPAGE);
    await quiet(async () => drain(await post(ctx, 'page/new', { intent: 'a page for our team; never stock photos of people', path: '/about/team', blocks: ['cards'] })));
    const t = (await stored(ctx)).find((x) => x.newPage); await post(ctx, 'page/written', { threadId: t.id, href: 'https://main--demo--example.aem.page/about/team' });
    await quiet(async () => drain(await post(ctx, 'page/new', { intent: 'a careers page', path: '/careers', blocks: ['cards'] })));
    const t2 = (await stored(ctx)).filter((x) => x.newPage).at(-1); await post(ctx, 'thread/delete', { threadId: t2.id });
    const recs = await recordsOf(ctx); const now = new Map(fold(recs).map((c) => [c.on, c.status]));
    assert.equal(now.get('page:/about/team'), 'saved'); assert.equal(now.get('page:/careers'), 'discarded');
    const run = recs.find((r) => r.action === 'new-page' && r.step === 'run' && r.scope.path === '/about/team'); assert.equal(run.changes[0].what, 'a team page with placeholders for names'); assert.deepEqual(run.prefs, ['no stock photos of people']); assert.equal(run.scope.from, '/attend');
    assert.ok(recs.some((r) => r.action === 'intent' && r.says === 'a careers page'));
    // the next new page's brief: the new pages made before on this site and where each stands. What was said for that one page is not
    // carried to the next (it was one request's: prefs.mjs); work on that page itself is told it
    const brief = (await post(ctx, 'memory/brief', { action: 'new-page', path: '/about/history' })).body.brief;
    assert.match(brief, /New pages made before on this site, where each stands now:/); assert.match(brief, /a team page with placeholders for names \(page\), on \/about\/team: saved/); assert.match(brief, /on \/careers: discarded/);
    assert.doesNotMatch(brief, /no stock photos of people/);
    const there = briefText({ scope: { reach: 'page', page: 'u_main_demo_example_aem_page_about_team', path: '/about/team', blocks: [] }, records: recs, rules: false }); assert.match(there, /- no stock photos of people \(said for the page \/about\/team\)/); });
});

describe('records for every action: a block\'s board', () => {
  const thread = () => ({ id: 't_1', kind: 'designer', selector: '#sl-cv-0 .cards', label: 'Cards', createdAt: '2026-12-12T10:00:00.000Z', entries: [] });
  test('a look made on the board is the block action\'s record (made); taken off the board, discarded; put back, made; kept in a version, saved', async () => {
    const ctx = { ...makeCtx({ seed: { [THREADS_KEY]: [thread()] }, llm: llm() }), db: nodeDb(':memory:') };
    withEngine(ctx, [{ kind: 'look', args: { class: 'rows', note: 'Rows instead of a grid.', css: '.cards ul { display: block; }' } }]);
    await quiet(async () => drain(await post(ctx, 'reply', { threadId: 't_1', text: 'a new variant: rows', target: { html: '<div class="cards"></div>' }, reach: { level: 'block', block: 'cards', canvas: 'cards', own: [], looks: [] } })));
    const recs = await recordsOf(ctx); const run = recs.find((r) => r.action === 'block'); assert.equal(run.scope.block, 'cards');
    assert.deepEqual(run.changes.map((c) => [c.on, c.status, c.block]), [['look:cards:rows', 'made', 'cards']]);
    const pr = (await stored(ctx)).find((x) => x.id === 't_1').entries.find((e) => e.proposal).proposal;
    await post(ctx, 'show', { shown: { [pr.id]: false } }); await post(ctx, 'show', { shown: { [pr.id]: false } });
    assert.equal(lastStatus(await recordsOf(ctx), 'look:cards:rows'), 'discarded'); assert.equal((await recordsOf(ctx)).filter((r) => r.step === 'discard').length, 1, 'once');
    await post(ctx, 'show', { shown: { [pr.id]: true } }); assert.equal(lastStatus(await recordsOf(ctx), 'look:cards:rows'), 'made');
    await quiet(() => post(ctx, 'views/save', { name: 'Rows', patches: [{ id: pr.id, ops: pr.ops }] }));
    const all = await recordsOf(ctx); assert.equal(lastStatus(all, 'look:cards:rows'), 'saved'); assert.match(all.find((r) => r.step === 'save').changes[0].why, /kept in the version "Rows"/);
    // the block's next request reads its history across the site
    const brief = (await post(ctx, 'memory/brief', { action: 'block', block: 'cards' })).body.brief; assert.match(brief, /The cards block's history across the site:\n- the rows look of cards: Rows instead of a grid\. \(design\), on \/attend: saved \(kept in the version "Rows"\)/); });
  test('a comment\'s change on an ordinary page is no board record', async () => {
    const ctx = { ...makeCtx({ seed: { [THREADS_KEY]: [{ ...thread(), selector: '.cards' }] } }), db: nodeDb(':memory:') };
    withEngine(ctx, [{ kind: 'page', args: { note: 'Bigger.', patch: '{"ops":[{"op":"style","css":".cards { gap: 2rem; }"}]}' } }]);
    await quiet(async () => drain(await post(ctx, 'reply', { threadId: 't_1', text: 'more space', agent: 'stardust', target: { selector: '.cards', html: '<div class="cards"></div>', css: '' } })).catch(() => null));
    assert.deepEqual(await recordsOf(ctx), []); });
});

describe('the memory brief: filtered by scope and reach, never widening a change', () => {
  const rec = (x) => recordOf({ at: '2026-12-02T10:00:00Z', ...x });
  const RECORDS = () => [
    rec({ action: 'variants', step: 'run', scope: { site: SITE, page: PID, path: '/attend' }, changes: [{ on: 'variant:/attend/variants/set-1/members', what: 'members first', kind: 'page', status: 'made', why: 'members' }], prefs: ['on phones, short headings'] }),
    rec({ action: 'variants', step: 'run', scope: { site: SITE, page: OTHER_PID, path: '/other' }, changes: [{ on: 'variant:/other/variants/set-2/students', what: 'students first', kind: 'page', status: 'made' }, { on: 'look:cards:timeline', what: 'the timeline look of cards', kind: 'design', status: 'made', block: 'cards' }] }),
    rec({ action: 'block', step: 'run', scope: { site: SITE, page: OTHER_PID, path: '/other', block: 'footer' }, changes: [{ on: 'look:footer:slim', what: 'a slim footer', kind: 'design', status: 'made', block: 'footer' }], ruledOut: ['no social icons in the footer'] }),
    { action: 'comment', page: OTHER_PID, data: { threadId: 't_x', at: '2026-12-01T10:00:00Z', target: 'the cards', block: 'cards', changes: [{ proposal: 'p_1', what: 'cards with square corners', intent: 'calmer' }], ruledOut: [], prefs: ['never sticky bars'], open: '' } }];
  test('a page\'s action: this page\'s work and where it stands; other pages only as precedents for the blocks it has; what was made for every page; preferences as stated', () => {
    const b = briefText({ scope: { reach: 'page', page: PID, path: '/attend', blocks: ['hero', 'cards'] }, records: RECORDS(), siteChanges: 'Changes the designer made for every page of this site, from other pages; they are on this page already, so build on them rather than making them again:\n- for every page: the cards block\'s code: rounder cards' });
    assert.ok(b.startsWith(BRIEF_RULES)); assert.match(b, /Earlier work on this page \(variants, new pages, the board\), where each stands now:\n- members first \(page\): made, a draft; why: members/);
    assert.match(b, /The blocks of this page \(hero, cards\) as worked on elsewhere on the site: precedents made for those pages, not rules:\n- the timeline look of cards \(design\), on \/other: made, a draft/);
    assert.match(b, /- cards with square corners \(a comment on the cards, on another page\); why: calmer/);
    assert.match(b, /for every page: the cards block's code: rounder cards/);
    assert.doesNotMatch(b, /students first/, 'another page\'s variant made for that page is not in this page\'s brief (recall has it)');
    assert.doesNotMatch(b, /slim footer|social icons/, 'a block this page does not have stays out');
    assert.match(b, /Preferences they stated that hold here \(each where it was said; none holds wider than that\):\n- on phones, short headings \(said for the page \/attend\)\n- never sticky bars \(said for the cards block\)/);
    assert.match(BRIEF_RULES, /Nothing in memory widens a change/); });
  test('a block\'s board: the block\'s history across the site, its ruled-out, never other blocks\' or other pages\' variants', () => {
    const b = briefText({ scope: { reach: 'block', page: PID, blocks: ['footer'] }, records: RECORDS() });
    assert.match(b, /The footer block's history across the site:\n- a slim footer \(design\), on \/other: made, a draft/); assert.match(b, /What they ruled out \(each where it was said\):\n- no social icons in the footer \(said for the footer block\)/); assert.doesNotMatch(b, /short headings|sticky bars/, 'a page\'s words and another block\'s stay out of this block\'s board');
    assert.doesNotMatch(b, /members first|students first|timeline/); });
  test('nothing remembered, no brief; a comment\'s part has no second set of rules', () => {
    assert.equal(briefText({ scope: { reach: 'page', page: PID }, records: [] }), '');
    const c = briefText({ scope: { reach: 'element', page: PID, blocks: ['cards'] }, records: RECORDS().filter((r) => r.action !== 'comment'), rules: false });
    assert.ok(!c.includes(BRIEF_RULES)); assert.match(c, /Earlier work on this page/); });
  test('outcomes, the site\'s rules and taste have their places', () => {
    const b = briefText({ scope: { reach: 'page', page: PID }, records: [], outcomes: [{ says: 'The members variant lifted sign-ups 4% (n=1,200).' }], siteRules: ['- Buttons are pills.'], taste: ['On cards over photos, removed borders, 5 times on 3 sites.'] });
    assert.match(b, /The site's rules and preferences \(agreed for everyone working on the site[^\n]*\n- Buttons are pills\./); assert.match(b, /Outcomes measured:\n- The members variant lifted/); assert.match(b, /Their confirmed taste, on every site \(defaults, never rules\):\n- On cards over photos/); });
  test('a variants run carries its brief, after the request; with nothing remembered the request is as before', async () => {
    const ctx = makeCtx({ seed: { [THREADS_KEY]: [], ...USAGE } }); const { engine } = withEngine(ctx, VARIANTS); await variantsRun(ctx);
    assert.doesNotMatch(engine.calls[0].input[0]?.text || engine.calls[0].input, /Memory:/);
    await variantsRun(ctx, post, { followUp: 'one for students' }); const text = engine.calls[1].input[0]?.text || engine.calls[1].input;
    assert.match(text, /^The intent \(i_[a-z0-9]+, stated by the creator\):\none for students[\s\S]*Memory:[\s\S]*Earlier work on this page[\s\S]*- Members first \(page\): made, a draft[\s\S]*The output: 2 variants of the page \/attend/);
    assert.equal(engine.calls[1].doc.memory.site, SITE); assert.equal(engine.calls[1].doc.memory.page, PID); });
});

describe('recall: older and wider history, on request', () => {
  test('memory/recall and the engine\'s recall tool: this person\'s records on the site, by words, page or block; precedents, never rules', async () => {
    const ctx = { ...makeCtx({ seed: { [THREADS_KEY]: [], ...USAGE } }), db: nodeDb(':memory:') }; const { host, engine } = withEngine(ctx, VARIANTS); await variantsRun(ctx);
    // another page of the site: a variant there for students
    const o = { ...ctx, memory: null }; await memoryFor(o).saveRecord(OTHER_PID, recordOf({ action: 'variants', step: 'run', scope: { site: SITE, page: OTHER_PID, path: '/other' }, changes: [{ on: 'variant:/other/variants/set-2/students', what: 'students first', kind: 'page', status: 'made' }] }));
    await memoryFor(o).notePage(SITE, { pid: OTHER_PID, url: OTHER, name: 'Other' });
    const r = (await post(ctx, 'memory/recall', { about: 'students' })).body; assert.match(r.text, /^What is remembered/); assert.match(r.text, /variants, \/other\n {2}· students first: made, a draft/); assert.doesNotMatch(r.text, /Members first/);
    assert.match((await post(ctx, 'memory/recall', { block: 'hero' })).body.text, /the member-welcome look of hero/);
    assert.match((await post(ctx, 'memory/recall', { about: 'pricing' })).body.text, /^Nothing remembered about "pricing"/);
    const text = await host.recall(engine.calls[0].doc, { about: 'students other' }); assert.match(text, /students first/);
    assert.equal(await host.recall({}, { about: 'x' }), 'Nothing is remembered here.'); });
  test('recallText ranks by the words asked, newest first among equals', () => {
    const a = recordOf({ action: 'block', step: 'run', at: '2026-12-01T10:00:00Z', scope: { site: SITE, page: PID, block: 'cards' }, changes: [{ on: 'look:cards:rows', what: 'rows of cards', status: 'made', block: 'cards' }] });
    const b = recordOf({ action: 'block', step: 'run', at: '2026-12-03T10:00:00Z', scope: { site: SITE, page: PID, block: 'cards' }, changes: [{ on: 'look:cards:dark', what: 'dark cards', status: 'made', block: 'cards' }] });
    const c = recordOf({ action: 'block', step: 'discard', at: '2026-12-04T10:00:00Z', scope: { site: SITE, page: PID, block: 'cards' }, changes: [{ on: 'look:cards:rows', what: 'rows of cards', status: 'discarded', block: 'cards' }] });
    const t = recallText([a, b, c], { block: 'cards' }).text; assert.ok(t.indexOf('discard') < t.indexOf('dark cards') && t.indexOf('dark cards') < t.indexOf('2026-12-01'));
    assert.match(t, /rows of cards: made, a draft; now discarded/); });
});

describe('one person\'s memory, not another\'s', () => {
  test('signed in, each person\'s records and brief are theirs: Ben never reads Ana\'s preferences or drafts on the same site', async () => {
    const ctx = { ...makeCtx({ seed: { [THREADS_KEY]: [], ...USAGE }, llm: llm() }), db: nodeDb(':memory:') }; withEngine(ctx, VARIANTS);
    await quiet(async () => drain(await as('ana')(ctx, 'variants/make', { followUp: 'one for members', n: 2, blocks: ['hero', 'cards'], rendered: DRAWN, plain: PLAIN })));
    const ana = (await as('ana')(ctx, 'memory/brief', { action: 'variants', blocks: ['hero'] })).body.brief; const ben = (await as('ben')(ctx, 'memory/brief', { action: 'variants', blocks: ['hero'] })).body.brief;
    assert.match(ana, /on phones, short headings/); assert.match(ana, /members-first page/); assert.equal(ben, '');
    assert.match((await as('ben')(ctx, 'memory/recall', { about: 'members' })).body.text, /^Nothing remembered/);
    const row = await ctx.db.prepare("SELECT owner, action FROM records WHERE action = 'variants'").first(); assert.equal(row.owner, 'p:U_ANA');
    // Ana's records are hers to see and delete, with everything else of hers
    const mine = (await as('ana')(ctx, 'memory/mine', {})).body; assert.ok(mine.records.some((r) => r.action === 'variants' && r.data.step === 'run'));
    await as('ana')(ctx, 'memory/forget', { all: true }); assert.equal((await as('ana')(ctx, 'memory/brief', { action: 'variants' })).body.brief, ''); });
  test('without a database, records stay with the browser (its space), as the comments\' do', async () => {
    const ctx = makeCtx({ seed: { [`${THREADS_KEY}:sp_a`]: [], ...USAGE } }); withEngine(ctx, VARIANTS);
    await variantsRun(ctx, (c, route, body) => post(c, route, { ...body, space: 'sp_a' }));
    assert.ok((await ctx.store.get(`records:${SITE}:sp_a`)).some((r) => r.step === 'run'));
    assert.deepEqual(await kvMemory(ctx.store, { space: 'sp_b' }).records({ site: SITE }), []); });
  test('a person of a named IMS environment (realm): the engine\'s recall reads their own records and their run\'s model calls are their own use, never those of the same id and email without one', async () => {
    const cy = { email: 'cy@example.com', name: 'Cy', userId: 'U_CY', via: 'forwarded' }; const twins = { cy, stage: { ...cy, realm: 'stage' } };
    const h = createHandler({ auth: { config: { required: true, signIn: null }, user: async (ctx, req) => twins[req.body?.who] || null } });
    const ctx = { ...makeCtx({ seed: { [`${THREADS_KEY}:sp_cy1`]: [], [`${THREADS_KEY}:sp_stage1`]: [], ...USAGE } }), db: nodeDb(':memory:') }; const { host, engine } = withEngine(ctx, VARIANTS);
    for (const who of ['cy', 'stage']) await memoryFor({ ...ctx, user: twins[who], space: `sp_${who}1`, memory: null }).saveRecord(OTHER_PID, recordOf({ action: 'variants', step: 'run', scope: { site: SITE, page: OTHER_PID, path: '/other' }, changes: [{ on: `variant:/other/variants/set-1/${who}`, what: `${who}'s own variant`, kind: 'page', status: 'made' }] }));
    const runCalls = { stage: [{ id: 1, at: Date.UTC(2026, 11, 17, 10), model: 'test-model', usage: { input: 2, output: 100 } }], cy: [{ id: 2, at: Date.UTC(2026, 11, 17, 11), model: 'test-model', usage: { input: 2, output: 200 } }] };
    for (const who of ['stage', 'cy']) { engine.usage = async () => runCalls[who]; // (each run's calls, read where the engine settles it)
      await variantsRun(ctx, (c, route, body) => h({ method: 'POST', route, body: { url: URL_ATTEND, who, space: `sp_${who}1`, ...body }, query: {} }, { ...c, memory: null })); }
    const [stage, plain] = engine.calls.map((c) => c.doc);
    assert.deepEqual([stage.memory.person, stage.usage.owner, plain.memory.person, plain.usage.owner], ['realm:stage:U_CY', 'p:realm:stage:U_CY', 'U_CY', 'p:U_CY'], 'the run\'s document carries the person');
    const recalled = async (doc) => host.recall(doc, { about: 'own variant' });
    assert.match(await recalled(stage), /stage's own variant/); assert.doesNotMatch(await recalled(stage), /cy's own variant/);
    assert.match(await recalled(plain), /cy's own variant/); assert.doesNotMatch(await recalled(plain), /stage's own variant/);
    const rows = (await ctx.db.prepare('SELECT id, owner, output FROM usage_calls WHERE source = \'engine\' ORDER BY id').all()).results;
    assert.deepEqual(rows.map((r) => [r.id, r.owner, r.output]), [['e_7_1', 'p:realm:stage:U_CY', 100], ['e_7_2', 'p:U_CY', 200]]); });
});
