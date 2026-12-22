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
// site/progress (handlers.mjs siteProgress): what a person made on a site and has not saved yet, and what was saved lately, read from what
// is stored (threads, versions, variant sets, the site's list of changes, the records, the design system's drafts). It stores nothing.
// Two people on one made-up site; one of them in two browsers (two spaces).
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { createHandler } from '../src/handlers.mjs';
import { memoryWith } from '../src/memorydb.mjs';
import { nodeDb } from '../src/db-node.mjs';
import { draftStore } from '../src/draft.mjs';
import { recordOf } from '../src/records.mjs';
import { makeCtx, URL_ATTEND, PID } from './helpers.mjs';

const SITE = 'main--demo--example.aem.page'; const REPO = 'example/demo';
const PEOPLE = { ana: { email: 'ana@example.com', name: 'Ana', userId: 'U_ANA', via: 'session' }, ben: { email: 'ben@example.com', name: 'Ben', userId: 'U_BEN', via: 'session' } };
const signedIn = createHandler({ auth: { config: { required: true, signIn: null }, user: async (ctx, req) => PEOPLE[req.body?.who] || { via: 'anonymous' } } });
const pageUrl = (p) => `https://${SITE}${p}`; const pidOf = (p) => `u_main_demo_example_aem_page_${p.replace(/\//g, '')}`;
const as = (ctx, who, route, body = {}) => signedIn({ method: 'POST', route, body: { url: URL_ATTEND, who, space: `sp_${who}1`, ...body }, query: {} }, ctx);
const withDb = () => ({ ...makeCtx({}), db: nodeDb(':memory:') });
const NOW = () => new Date().toISOString(); const AGO = (min) => new Date(Date.now() - min * 60e3).toISOString();
const day = (d, h = 10) => `2026-11-${String(d).padStart(2, '0')}T${String(h).padStart(2, '0')}:00:00.000Z`;

// a comment's thread with Stardust's answers, each a change: [id, more of the proposal, more of the entry]
const thread = (id, label, title, changes, more = {}) => ({ id, kind: 'designer', selector: `.${label.toLowerCase()}`, label, title, createdAt: day(1), resolved: false, ...more,
  entries: [{ id: `${id}_q`, author: 'designer', text: 'Ask', at: day(1) }, ...changes.map(([pid, pr = {}, en = {}], i) => ({ id: `${id}_e${i}`, author: 'stardust', text: 'Done.', at: day(2, 10 + i), proposal: { id: pid, ops: [{ op: 'style', css: 'h1 { color: red; }' }], note: 'Done.', shown: true, ...pr }, ...en }))] });
// a run's thread: variants or a changed page (its set), or a new page (its entry holds the page)
const run = (id, setId, more = {}) => ({ id, kind: 'designer', selector: 'main', label: 'Variants of this page', title: 'Variants of this page', createdAt: day(3), variants: { setId }, entries: [{ id: `${id}_q`, author: 'designer', text: 'Try three', at: day(3) }], ...more });
const newPage = (id, path, title, more = {}, written = null) => ({ id, kind: 'designer', selector: 'main', label: 'New page', title: `New page ${path}`, createdAt: day(4), newPage: { path }, ...more,
  entries: [{ id: `${id}_q`, author: 'designer', text: 'A page for it', at: day(4) }, { id: `${id}_e`, author: 'stardust', text: `The page ${title}.`, at: day(4, 11), newPage: { path, title, html: '<main></main>', ...(written ? { written } : {}) }, node: `page:${path}` }] });
const variant = (slug, more = {}) => ({ setId: 'x', path: `/attend/variants/set-1/${slug}`, slug, title: slug[0].toUpperCase() + slug.slice(1), intent: 'x', ...more });
const record = (changes, at, more = {}) => recordOf({ action: 'block', step: 'run', by: 'p:U_ANA', scope: { site: SITE, page: PID, path: '/attend' }, changes, at, ...more });

// Ana's work on the site: the open page in this browser's space, a second page made in her other browser; Ben's on a third page
async function seed(ctx) {
  const memA = memoryWith({ db: ctx.db, store: ctx.store, person: 'U_ANA', space: 'sp_ana1' }); const memA2 = memoryWith({ db: ctx.db, store: ctx.store, person: 'U_ANA', space: 'sp_ana2' }); const memB = memoryWith({ db: ctx.db, store: ctx.store, person: 'U_BEN', space: 'sp_ben1' });
  await memA.notePage(SITE, { pid: PID, url: URL_ATTEND, name: 'Attend' }); await memA2.notePage(SITE, { pid: pidOf('/sponsors'), url: pageUrl('/sponsors'), name: 'Sponsors' }); await memB.notePage(SITE, { pid: pidOf('/agenda'), url: pageUrl('/agenda'), name: 'Agenda' });
  await ctx.store.put(`threads:${PID}:sp_ana1`, [
    thread('t_title', 'Title', 'Hero heading weight', [['p_on'], ['p_tuned', { kind: 'tuned' }, { updatedAt: day(9) }]]),
    thread('t_cards', 'Cards', 'Calmer cards', [['p_kept'], ['p_off', { shown: false }], ['p_old', { replacedBy: 'p_kept', shown: false }]]),
    // made on a board: a look, a new block, a block's revision (told from the site's list, never as a page's change)
    thread('t_board', 'Cards', 'A warm look', [['p_look', { reach: { level: 'variant', block: 'cards', classes: ['warm'], look: { class: 'warm' } } }, { node: 'look:cards:warm' }], ['p_block', { block: { name: 'quote-wall', title: 'Quote wall' } }, { node: 'block:quote-wall' }], ['p_rev', { reach: { level: 'block', block: 'hero' } }]]),
    // at a wider reach from a comment: every page's shared styles (a change, as any)
    thread('t_style', 'Page', 'Warmer page', [['p_style', { reach: { level: 'style', block: null } }]]),
    run('t_run', 'vs_1'), run('t_going', 'vs_2', { engine: { conv: 4, sub: 2, at: NOW() } }), run('t_changed', 'vs_3', { label: 'A changed page', variants: { setId: 'vs_3', output: 'changed-page' } }),
    newPage('t_np', '/pharma', 'A page for pharma shippers'), newPage('t_npw', '/cold-chain', 'Cold chain', {}, { url: pageUrl('/cold-chain'), site: REPO, via: 'browser', at: day(12) }),
    newPage('t_npb', '/branch-page', 'On a branch', {}, { url: 'https://sl-x--demo--example.aem.page/branch-page', branch: 'sl-x', site: REPO, via: 'browser', at: day(6) }), newPage('t_npgoing', '/later', 'Later', { busy: { at: AGO(9), agent: 'stardust' } })]);
  await ctx.store.put(`views:${PID}:sp_ana1`, [{ id: 'v_un', kind: 'unsaved', name: 'Unsaved', at: day(8), patches: [{ id: 'p_on', ops: [] }] }, { id: 'v_1', kind: 'version', name: 'Calmer cards', at: day(7), patches: [{ id: 'p_kept', ops: [] }, { id: 'p_gone', ops: [] }], runId: null },
    { id: 'v_ch', kind: 'changed', setId: 'vs_3', name: 'A changed page', patches: [], at: day(11) }, { id: 'v_old', name: 'View 1', at: day(1), patches: [{ id: 'p_on', ops: [] }] }]);
  await ctx.store.put(`variants:${PID}:sp_ana1`, [
    { id: 'vs_1', at: day(3, 12), threadId: 't_run', variants: [variant('bolder', { draft: true, name: 'Bolder for regulars' }), variant('calmer', { url: pageUrl('/attend/variants/set-1/calmer'), via: 'browser', savedAt: day(10) })] },
    { id: 'vs_2', at: day(5), threadId: 't_going', variants: [variant('louder', { draft: true })] },
    { id: 'vs_3', at: day(6), threadId: 't_changed', output: 'changed-page', variants: [variant('quick-links-first', { url: 'https://sl-quick--demo--example.aem.page/attend', savedAt: day(11) })], version: { slug: 'quick', branch: 'sl-quick', path: '/attend', url: 'https://sl-quick--demo--example.aem.page/attend', via: 'browser', at: day(11) } }]);
  const item = (proposalId, more, at) => ({ proposalId, threadId: 't_board', page: PID, pageUrl: URL_ATTEND, ops: [], note: 'x', shown: true, at, ...more });
  await ctx.store.put(`sitechanges:${REPO}:sp_ana1`, [item('p_look0', { level: 'variant', block: 'cards', classes: ['warm'], node: 'look:cards:warm', shown: false }, day(2)), item('p_look', { level: 'variant', block: 'cards', classes: ['warm'], look: { class: 'warm' }, node: 'look:cards:warm' }, day(5)),
    item('p_block', { level: 'block', block: { name: 'quote-wall', title: 'Quote wall' }, node: 'block:quote-wall' }, day(5)), item('p_rev', { level: 'block', block: 'hero' }, day(5)), item('p_cool', { level: 'variant', block: 'cards', look: { class: 'cool' } }, day(5)),
    item('p_dropped', { level: 'variant', block: 'cards', look: { class: 'loud' }, node: 'look:cards:loud' }, day(5)), item('p_style', { level: 'style', block: null }, day(2))]);
  for (const r of [record([{ on: 'look:cards:warm', what: 'the warm look of cards', status: 'made' }, { on: 'block:quote-wall', what: 'the new block quote-wall', status: 'made' }, { on: 'look:cards:loud', what: 'the loud look of cards', status: 'made' }, { on: 'look:cards:cool', what: 'the cool look of cards', status: 'made' }], day(5)),
    record([{ on: 'block:quote-wall', what: 'the new block quote-wall', status: 'saved', why: 'its code on sl-quote-wall' }], day(13), { step: 'save', ref: { branch: 'sl-quote-wall' } }),
    // (saved before it was made again: the look as it is now is not saved)
    record([{ on: 'look:cards:cool', what: 'the cool look of cards', status: 'saved', why: 'its code on sl-cards' }], day(4), { step: 'save' }),
    record([{ on: 'look:cards:loud', what: 'the loud look of cards', status: 'discarded' }], day(6), { step: 'discard' })]) { assert.ok(!r.error, r.error); await memA.saveRecord(PID, r); }
  // her other browser's page, and Ben's page
  await ctx.store.put(`threads:${pidOf('/sponsors')}:sp_ana2`, [thread('t_far', 'Logos', 'Bigger logos', [['p_far']])]);
  await ctx.store.put(`threads:${pidOf('/agenda')}:sp_ben1`, [thread('t_ben', 'Table', 'Ben\'s table', [['p_ben']])]);
  await ctx.store.put(`threads:${pidOf('/sponsors')}:sp_ana1`, [thread('t_not_noted', 'Logos', 'In a space the memory has not seen for this page', [['p_not_noted']])]);
}
const ATTEND = { path: '/attend', name: 'Attend' };
const brief = (rows) => rows.map((r) => [r.kind, r.on, r.title, r.where || ''].filter(Boolean).join(' | '));

describe('site/progress', () => {
  test('what is not saved yet, kind by kind, newest first; a run still going, a change that is off or replaced, another person\'s page: in neither list', async () => {
    const ctx = withDb(); await seed(ctx); const r = await as(ctx, 'ana', 'site/progress'); assert.equal(r.status, 200); assert.ok(!('partial' in r.body));
    assert.deepEqual(brief(r.body.unsaved), [
      'change | page:/attend | Hero heading weight', // p_tuned, kept again on the 9th
      'look | look:cards:warm | warm', 'block | block:hero | hero', 'look | look:cards:cool | cool', // on the 5th (the hero's revision, asked in a comment: in no version yet)
      'page | page:/pharma | A page for pharma shippers', // the 4th
      'variant | variant:/attend/variants/set-1/bolder | Bolder for regulars', // its set, the 3rd
      'change | page:/attend | Hero heading weight', 'change | page:/attend | Warmer page', 'change | page:/sponsors | Bigger logos']); // the 2nd, in the order read
    const ids = r.body.unsaved.filter((x) => x.kind === 'change').map((x) => x.id); assert.deepEqual(ids, ['p_tuned', 'p_on', 'p_style', 'p_far']);
    for (const gone of ['p_kept', 'p_off', 'p_old', 'p_look', 'p_block', 'p_rev', 'p_ben', 'p_not_noted']) assert.ok(!ids.includes(gone), gone);
    assert.deepEqual(r.body.unsaved.filter((x) => x.kind === 'look' || x.kind === 'block').map((x) => x.id), ['p_look', 'p_rev', 'p_cool'], 'a look\'s and a block\'s row name their change too');
    assert.ok(!JSON.stringify(r.body).includes('louder'), 'a run still going (its engine not done)'); assert.ok(!JSON.stringify(r.body).includes('/later'), 'a new page still being made (busy)');
    assert.ok(!JSON.stringify(r.body).includes('loud"'), 'a look discarded'); assert.ok(!JSON.stringify(r.body).includes('Ben'), 'another person\'s page is not read'); });
  test('a row, whole: a change, a draft variant, a new page, a look; a page made in her other browser says so', async () => {
    const ctx = withDb(); await seed(ctx); const { unsaved } = (await as(ctx, 'ana', 'site/progress')).body; const of = (f) => unsaved.find(f);
    assert.deepEqual(of((x) => x.id === 'p_on'), { kind: 'change', on: 'page:/attend', page: ATTEND, title: 'Hero heading weight', part: 'Title', at: day(2, 10), thread: 't_title', id: 'p_on' });
    assert.equal(of((x) => x.id === 'p_tuned').at, day(9), 'a change kept again says when');
    assert.deepEqual(of((x) => x.kind === 'variant'), { kind: 'variant', on: 'variant:/attend/variants/set-1/bolder', page: ATTEND, title: 'Bolder for regulars', thread: 't_run', at: day(3, 12) });
    assert.deepEqual(of((x) => x.kind === 'page'), { kind: 'page', on: 'page:/pharma', page: ATTEND, title: 'A page for pharma shippers', thread: 't_np', at: day(4, 11) });
    assert.deepEqual(of((x) => x.on === 'look:cards:warm'), { kind: 'look', on: 'look:cards:warm', page: ATTEND, title: 'warm', thread: 't_board', id: 'p_look', at: day(5) });
    assert.deepEqual(of((x) => x.on === 'block:hero'), { kind: 'block', on: 'block:hero', page: ATTEND, title: 'hero', thread: 't_board', id: 'p_rev', at: day(5) });
    assert.deepEqual(of((x) => x.id === 'p_far'), { kind: 'change', on: 'page:/sponsors', page: { path: '/sponsors', name: 'Sponsors' }, title: 'Bigger logos', part: 'Logos', at: day(2, 10), thread: 't_far', id: 'p_far', elsewhere: true }); });
  test('what was saved lately, newest first, each with where', async () => {
    const ctx = withDb(); await seed(ctx); const { saved } = (await as(ctx, 'ana', 'site/progress')).body;
    assert.deepEqual(brief(saved), ['block | block:quote-wall | Quote wall | a branch', 'page | page:/cold-chain | Cold chain | the site', 'variant | variant:/attend/variants/set-1/quick-links-first | Quick-links-first | a version',
      'variant | variant:/attend/variants/set-1/calmer | Calmer | the site', 'change | page:/attend | Calmer cards | a version', 'page | page:/branch-page | On a branch | a branch']);
    assert.deepEqual(saved.map((x) => x.at), [day(13), day(12), day(11), day(10), day(7), day(6)]);
    assert.deepEqual(saved.find((x) => x.kind === 'change'), { kind: 'change', on: 'page:/attend', page: ATTEND, title: 'Calmer cards', at: day(7), where: 'a version', version: 'v_1', ids: ['p_kept', 'p_gone'] });
    assert.equal(saved.find((x) => x.on.endsWith('quick-links-first')).changed, true); assert.ok(!saved.some((x) => x.title === 'View 1' || x.title === 'Unsaved' || x.version === 'v_ch'), 'only versions; a changed page is its variant\'s row'); });
  test('saving takes a thing from unsaved to the top of saved: a version, a variant written, a block\'s code', async () => {
    const ctx = withDb(); await seed(ctx);
    const v = await as(ctx, 'ana', 'views/save', { name: 'Bolder title', patches: [{ id: 'p_on', ops: [] }, { id: 'p_tuned', ops: [] }] }); assert.equal(v.status, 200);
    let p = (await as(ctx, 'ana', 'site/progress')).body; assert.ok(!p.unsaved.some((x) => x.id === 'p_on' || x.id === 'p_tuned')); assert.deepEqual([p.saved[0].kind, p.saved[0].title, p.saved[0].where, p.saved[0].ids], ['change', 'Bolder title', 'a version', ['p_on', 'p_tuned']]);
    const w = await as(ctx, 'ana', 'variants/written', { setId: 'vs_1', urls: { '/attend/variants/set-1/bolder': pageUrl('/attend/variants/set-1/bolder') }, via: 'browser' }); assert.equal(w.status, 200, JSON.stringify(w.body));
    p = (await as(ctx, 'ana', 'site/progress')).body; assert.ok(!p.unsaved.some((x) => x.kind === 'variant')); assert.deepEqual([p.saved[0].kind, p.saved[0].on, p.saved[0].where], ['variant', 'variant:/attend/variants/set-1/bolder', 'the site']);
    const b = await as(ctx, 'ana', 'block/written', { block: 'cards', branch: 'sl-cards', looks: ['warm'] }); assert.equal(b.status, 200, JSON.stringify(b.body));
    p = (await as(ctx, 'ana', 'site/progress')).body; assert.ok(!p.unsaved.some((x) => x.on === 'look:cards:warm')); assert.deepEqual([p.saved[0].kind, p.saved[0].on, p.saved[0].where], ['look', 'look:cards:warm', 'a branch']); assert.ok(p.unsaved.some((x) => x.on === 'look:cards:cool'), 'the other look is as it was'); });
  test('a block\'s revision asked in a comment on a page is saved once a version holds it; a look made on a board too', async () => {
    const ctx = withDb(); await seed(ctx); let p = (await as(ctx, 'ana', 'site/progress')).body; assert.ok(p.unsaved.some((x) => x.on === 'block:hero' && x.id === 'p_rev')); assert.ok(!p.saved.some((x) => x.on === 'block:hero'));
    const v = await as(ctx, 'ana', 'views/save', { name: 'Hero revised', patches: [{ id: 'p_rev', ops: [] }] }); assert.equal(v.status, 200); const at = v.body.view.at;
    p = (await as(ctx, 'ana', 'site/progress')).body; assert.ok(!p.unsaved.some((x) => x.on === 'block:hero' || x.id === 'p_rev'), 'no longer in unsaved');
    assert.deepEqual(p.saved.slice(0, 2), [{ kind: 'change', on: 'page:/attend', page: ATTEND, title: 'Hero revised', at, where: 'a version', version: v.body.view.id, ids: ['p_rev'] }, { kind: 'block', on: 'block:hero', page: ATTEND, title: 'hero', thread: 't_board', id: 'p_rev', at, where: 'a version' }]);
    // (a look made on a board: views/save writes its record, "kept in the version …")
    const l = await as(ctx, 'ana', 'views/save', { name: 'Warm cards', patches: [{ id: 'p_rev', ops: [] }, { id: 'p_look', ops: [] }] }); assert.equal(l.status, 200);
    p = (await as(ctx, 'ana', 'site/progress')).body; assert.ok(!p.unsaved.some((x) => x.on === 'look:cards:warm' || x.on === 'block:hero')); const look = p.saved.find((x) => x.on === 'look:cards:warm'); assert.deepEqual([look.kind, look.id, look.where], ['look', 'p_look', 'a version']);
    assert.equal(p.saved.find((x) => x.on === 'block:hero').at, l.body.view.at, 'the newest version that holds it'); assert.ok(p.unsaved.some((x) => x.on === 'look:cards:cool'), 'the other look is as it was'); });
  test('a mark left by a run that died hides nothing after ten minutes: its drafts and its new page are listed', async () => {
    const ctx = withDb(); await seed(ctx); const key = `threads:${PID}:sp_ana1`; const list = await ctx.store.get(key);
    list.find((t) => t.id === 't_going').engine.at = AGO(11); list.find((t) => t.id === 't_npgoing').busy.at = AGO(11); await ctx.store.put(key, list);
    const { unsaved } = (await as(ctx, 'ana', 'site/progress')).body; assert.ok(unsaved.some((x) => x.kind === 'variant' && x.on.endsWith('/louder'))); assert.ok(unsaved.some((x) => x.kind === 'page' && x.on === 'page:/later'));
    // (a run that ended is listed whenever it ended; a mark with no time is no run going)
    list.find((t) => t.id === 't_going').engine = { conv: 4, sub: 2 }; delete list.find((t) => t.id === 't_npgoing').busy; await ctx.store.put(key, list);
    assert.ok((await as(ctx, 'ana', 'site/progress')).body.unsaved.some((x) => x.on.endsWith('/louder'))); });
  test('saved holds 12 at most, the newest', async () => {
    const ctx = withDb(); await seed(ctx); await ctx.store.put(`views:${PID}:sp_ana1`, Array.from({ length: 20 }, (_, i) => ({ id: `v_${i}`, kind: 'version', name: `Version ${i + 1}`, at: day(1 + i), patches: [] })));
    const { saved } = (await as(ctx, 'ana', 'site/progress')).body; assert.equal(saved.length, 12); assert.equal(saved[0].title, 'Version 20'); assert.ok(saved.every((x, i) => i === 0 || String(saved[i - 1].at) >= String(x.at))); });
  test('it stores nothing', async () => { const ctx = withDb(); await seed(ctx); ctx.store.puts.length = 0; const before = JSON.stringify([...ctx.store.map]); await as(ctx, 'ana', 'site/progress');
    assert.deepEqual(ctx.store.puts.filter((k) => !k.startsWith('siteguard:')), []); assert.equal(JSON.stringify([...ctx.store.map].filter(([k]) => !k.startsWith('siteguard:'))), JSON.stringify(JSON.parse(before).filter(([k]) => !k.startsWith('siteguard:')))); });
  test('each person their own: Ben sees his page and none of Ana\'s', async () => {
    const ctx = withDb(); await seed(ctx); const r = (await as(ctx, 'ben', 'site/progress', { url: pageUrl('/agenda') })).body;
    assert.deepEqual(r.unsaved.map((x) => [x.kind, x.id, x.page.path]), [['change', 'p_ben', '/agenda']]); assert.deepEqual(r.saved, []); });

  describe('the design system\'s drafts', () => {
    test('a draft with no push is not saved; pushed, it is saved; changed after, it is both; a migrated page is a draft until approved; another person\'s draft is not listed', async () => {
      const ctx = withDb(); const d = (await as(ctx, 'ana', 'design/draft/new', { name: 'Warmer', empty: true })).body.draft; const on = `system:${d.id}`; await as(ctx, 'ben', 'design/draft/new', { name: 'Ben\'s colder', empty: true });
      let p = (await as(ctx, 'ana', 'site/progress')).body; assert.deepEqual(p.unsaved, [{ kind: 'system', on, title: 'Warmer', at: d.at }]); assert.deepEqual(p.saved, []);
      const drafts = draftStore({ db: ctx.db, store: ctx.store }); await drafts.savePush(REPO, d.id, { at: day(20), by: 'Ana', branch: 'sl-design-warmer', pr: null, version: d.version, via: 'browser', examples: [] });
      p = (await as(ctx, 'ana', 'site/progress')).body; assert.deepEqual(p.unsaved, []); assert.deepEqual(p.saved, [{ kind: 'system', on, title: 'Warmer', at: day(20), where: 'a branch' }]);
      const c = await as(ctx, 'ana', 'design/draft/change', { id: d.id, changes: [{ rule: 'No sticky bars on phones' }], note: 'a rule' }); assert.equal(c.status, 200, JSON.stringify(c.body));
      await drafts.savePage(REPO, d.id, { path: '/About', version: 2, status: 'draft', at: day(21), by: 'Ana', html: '<main>about</main>'.repeat(2000) }); await drafts.savePage(REPO, d.id, { path: '/contact', version: 2, status: 'approved', approvedBy: 'Ana', at: day(22), by: 'Ana', html: '<main>contact</main>' }); await drafts.savePage(REPO, d.id, { path: '/bens', version: 2, status: 'draft', at: day(23), by: 'Ben', html: '<main>his</main>' });
      // (a migrated page is read for its path, status, time and who: never whole, with its HTML)
      const db = ctx.db; const sqls = []; ctx.db = { ...db, prepare: (sql) => { sqls.push(sql); return db.prepare(sql); } };
      p = (await as(ctx, 'ana', 'site/progress')).body; ctx.db = db; assert.ok(sqls.some((x) => /FROM draft_pages/.test(x))); assert.ok(!sqls.some((x) => /SELECT data FROM draft_pages/.test(x)), 'the pages are not read whole'); assert.ok(!JSON.stringify(p).includes('/bens'), 'another person\'s migrated page');
      assert.deepEqual(await drafts.pagesMeta(REPO, d.id), [{ path: '/About', status: 'draft', at: day(21), by: 'Ana' }, { path: '/contact', status: 'approved', at: day(22), by: 'Ana' }, { path: '/bens', status: 'draft', at: day(23), by: 'Ben' }]); assert.deepEqual(p.unsaved.map((x) => [x.kind, x.on]), [['system', on], ['migrated', 'mpage:/about']]);
      assert.deepEqual(p.unsaved[1], { kind: 'migrated', on: 'mpage:/about', page: { path: '/About', name: '' }, title: '/About', draft: d.id, at: day(21) });
      assert.deepEqual(p.saved.map((x) => [x.kind, x.on, x.where]), [['migrated', 'mpage:/contact', 'the draft'], ['system', on, 'a branch']]);
      assert.ok(!JSON.stringify(p).includes('colder')); assert.deepEqual((await as(ctx, 'ben', 'site/progress')).body.unsaved.map((x) => x.title), ['Ben\'s colder']); });
    test('without a database the store gives the same four fields', async () => {
      const drafts = draftStore({ store: makeCtx({}).store }); await drafts.savePage(REPO, 'd_1', { path: '/about', version: 1, status: 'draft', at: day(21), by: 'Ana', html: '<main></main>', notes: ['x'] });
      assert.deepEqual(await drafts.pagesMeta(REPO, 'd_1'), [{ path: '/about', status: 'draft', at: day(21), by: 'Ana' }]); assert.deepEqual(await drafts.pagesMeta(REPO, 'd_none'), []); });
    test('a page that is not on an Edge Delivery site has no design system to list, and still answers', async () => {
      const ctx = withDb(); const r = await as(ctx, 'ana', 'site/progress', { url: 'https://www.example.org/about' }); assert.equal(r.status, 200); assert.deepEqual(r.body, { unsaved: [], saved: [] }); });
  });

  describe('without the memory\'s database', () => {
    test('the answer is for the open page only, and says partial', async () => {
      const ctx = makeCtx({}); await ctx.store.put(`threads:${PID}:sp_ana1`, [thread('t_title', 'Title', 'Hero heading weight', [['p_on']])]); await ctx.store.put(`threads:${pidOf('/sponsors')}:sp_ana1`, [thread('t_far', 'Logos', 'Bigger logos', [['p_far']])]);
      await ctx.store.put(`sitepages:${SITE}:sp_ana1`, [{ pid: PID, url: URL_ATTEND, name: 'Attend' }, { pid: pidOf('/sponsors'), url: pageUrl('/sponsors'), name: 'Sponsors' }]);
      const r = await as(ctx, 'ana', 'site/progress'); assert.equal(r.status, 200); assert.equal(r.body.partial, 'no memory'); assert.deepEqual(r.body.unsaved.map((x) => x.id), ['p_on']); assert.deepEqual(r.body.saved, []);
      const other = await as(ctx, 'ana', 'site/progress', { url: pageUrl('/sponsors') }); assert.deepEqual(other.body.unsaved.map((x) => x.id), ['p_far']); });
    test('no space, nobody signed in: the open page\'s own list', async () => {
      const ctx = makeCtx({ seed: { [`threads:${PID}`]: [thread('t_title', 'Title', '', [['p_on']])], [`views:${PID}`]: [{ id: 'v_1', kind: 'version', name: 'First', at: day(7), patches: [{ id: 'p_x', ops: [] }] }] } });
      const r = await signedIn({ method: 'GET', route: 'site/progress', body: {}, query: { url: URL_ATTEND } }, ctx); assert.equal(r.status, 200);
      assert.deepEqual(r.body, { unsaved: [{ kind: 'change', on: 'page:/attend', page: { path: '/attend', name: r.body.unsaved[0].page.name }, title: 'Title', part: 'Title', at: day(2, 10), thread: 't_title', id: 'p_on' }],
        saved: [{ kind: 'change', on: 'page:/attend', page: r.body.saved[0].page, title: 'First', at: day(7), where: 'a version', version: 'v_1', ids: ['p_x'] }], partial: 'no memory' }); });
  });

  test('no page: 404', async () => { const r = await as(withDb(), 'ana', 'site/progress', { url: '' }); assert.equal(r.status, 404); });
});
