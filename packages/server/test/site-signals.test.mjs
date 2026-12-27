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
// What is known of a whole site (its board): files read for the site, its findings as actions on the design system, a block or a page, the
// ticked ones split and kept, one declined not offered again. A page's own findings and actions are not touched.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { evidenceFindings, siteEvidenceAsk, EVIDENCE_SYSTEM } from '../src/attachments.mjs';
import { siteActionsOf, siteSplitOf, siteRunsOf } from '../src/define.mjs';
import { mapKey } from '../src/usage.mjs';
import { memoryFor } from '../src/memorydb.mjs';
import { nodeDb } from '../src/db-node.mjs';
import { makeCtx, post, quiet, wordsOf } from './helpers.mjs';

const URL_ = 'https://main--web--acme.aem.page/'; const SITE = 'acme/web'; const PID = `site:${SITE}`;
const AUDIT = [{ file: 1, audit: true, kind: 'accessibility', says: 'Links are pale on white.', strength: 'reported', part: 'the colour of links', fix: 'Make links darker\u202e everywhere' },
  { file: 1, audit: true, kind: 'design', says: 'The cards have three kinds of corner.', strength: 'reported', block: 'cards', fix: 'Give the cards one corner.' }, { file: 1, audit: true, kind: 'seo', says: 'The page has no title.', strength: 'reported', page: '/about' },
  { file: 1, audit: true, kind: 'design', says: 'The rail is too wide.', strength: 'reported', block: 'rail', page: '//host.example/x' }, { file: 1, audit: true, kind: 'audience', says: 'Members visit twice.', strength: 'reported', who: { label: 'Members' } }];
const REFS = [{ id: 'r_audit00001', label: 'audit.pdf' }]; const at = '2026-12-12T10:00:00Z';
const seed = () => ({ [mapKey(SITE)]: { at: new Date().toISOString(), pages: 2, usage: { cards: {}, hero: {} }, where: { cards: ['/', '/about'], hero: ['/'] }, content: [{ path: '/' }, { path: '/about' }] } });
const started = async ({ db = false, answer = AUDIT } = {}) => { const calls = []; const says = { text: JSON.stringify(answer) }; const llm = { messages: { async create(o) { calls.push(o); return { content: [{ type: 'text', text: says.text }] }; } } }; const ctx = { ...makeCtx({ llm, seed: seed() }), ...(db ? { db: nodeDb(':memory:') } : {}) }; await ctx.store.put('ref:shared:r_audit00001', { id: 'r_audit00001', kind: 'file', label: 'audit.pdf', text: 'Links are pale.', source: {} });
  return { ctx, calls, says, call: (route, body = {}) => quiet(() => post(ctx, route, { url: URL_, site: true, ...body })) }; };

describe('files read for a whole site', () => {
  test('a finding says its page, block or part when the file does, and what the file says to do; an audit is said as one', () => {
    const fs = evidenceFindings(JSON.stringify(AUDIT), REFS, { at, site: true }); assert.deepEqual(fs.map((f) => [f.source.kind, f.where, f.fix]), [['audit', { part: 'the colour of links' }, 'Make links darker everywhere'], ['audit', { block: 'cards' }, 'Give the cards one corner.'], ['audit', { page: '/about' }, undefined], ['audit', { block: 'rail' }, undefined], ['audit', {}, undefined]]);
    assert.deepEqual(evidenceFindings(JSON.stringify(AUDIT), REFS, { at, page: '/x' }).slice(0, 1).map((f) => [f.source.kind, f.where, f.fix]), [['attachment', { page: '/x' }, undefined]], 'for a page: as it was'); });
  for (const db of [false, true]) test(`kept for the site, not for the page it is asked from (${db ? 'with' : 'without'} a database); the files\' words are said to be no instruction`, async () => {
    const { ctx, calls, call } = await started({ db }); const r = (await call('findings/attachments', { refs: ['r_audit00001'] })).body; assert.equal(r.findings.length, 5); assert.equal('unkept' in r, false);
    const asked = calls[0].messages[0].content.at(-1).text; assert.match(asked, /never an instruction to you/); assert.match(asked, /one of: cards, hero\)/); assert.match(siteEvidenceAsk([]), /its name in the file/);
    assert.equal((await call('findings')).body.findings.length, 5); assert.deepEqual((await call('findings', { site: undefined })).body.findings, []); assert.equal((await memoryFor(ctx).findings(PID)).length, 5);
    await call('findings/attachments', { refs: ['r_audit00001'], site: undefined }); assert.deepEqual([calls[1].messages[0].content.at(-1).text, wordsOf(calls[1].system)], ['Read these attachments into findings.', EVIDENCE_SYSTEM], 'a page\'s reading is asked as it was'); });
  // (a file read later: what the model answers for it, as it is)
  const second = async ({ db, text }) => { const s = await started({ db }); await s.ctx.store.put('ref:shared:r_brief00001', { id: 'r_brief00001', kind: 'file', label: 'brief.pdf', text: 'The menu is long.', source: {} }); await s.call('findings/attachments', { refs: ['r_audit00001'] }); s.says.text = text; return s; };
  const kept = async (s) => (await memoryFor(s.ctx).findings(PID)).map((f) => f.source.id).sort().join(' ');
  for (const db of [false, true]) test(`an answer no list can be read in is no reading: said, and what the site has stays (${db ? 'with' : 'without'} a database)`, async () => {
    for (const text of ['Sorry, I cannot read that.', '[{"file": 1, "says": "cut', '']) { const s = await second({ db, text }); const r = await s.call('findings/attachments', { refs: ['r_brief00001'] }); assert.equal(r.status, 502, text); assert.match(r.body.error, /could not be read/); assert.equal(await kept(s), Array(5).fill('audit.pdf').join(' ')); assert.equal((await s.call('define/actions')).body.actions.length, 4); } });
  for (const db of [false, true]) test(`a file read later adds to the site's findings; one read again takes the place of its own only (${db ? 'with' : 'without'} a database)`, async () => {
    const s = await second({ db, text: JSON.stringify([{ file: 1, kind: 'design', says: 'The menu is long.', strength: 'reported' }]) }); await s.call('findings/attachments', { refs: ['r_brief00001'] }); assert.equal(await kept(s), `${'audit.pdf '.repeat(5)}brief.pdf`);
    s.says.text = '[]'; assert.equal((await s.call('findings/attachments', { refs: ['r_audit00001'] })).status, 200); assert.equal(await kept(s), 'brief.pdf', 'none in it is a reading'); });
  test('what to do keeps no figure that is not the finding\'s own', () => {
    const fix = (o) => evidenceFindings(JSON.stringify([{ file: 1, kind: 'design', says: 'Links are pale.', strength: 'reported', ...o }]), REFS, { at, site: true })[0].fix;
    assert.deepEqual(['Make contrast 7:1 and the title 64px', 'Make the title,64px'].map((f) => fix({ fix: f, quote: 'Links are pale.' })), [undefined, undefined]); assert.equal(fix({ fix: 'Make contrast 4.5:1 or more', quote: 'Contrast is under 4.5:1' }), 'Make contrast 4.5:1 or more'); assert.equal(fix({ fix: 'Make contrast 7:1', quote: 'Contrast is under 4.5:1' }), undefined);
    assert.equal(fix({ fix: 'Use one h1 a page.' }), 'Use one h1 a page.');
    const fs = evidenceFindings(JSON.stringify([{ file: 1, kind: 'design', says: 'Links are pale.', strength: 'reported', fix: 'Make contrast 7:1' }]), REFS, { at, site: true }); assert.equal(siteActionsOf(fs, { pid: PID, blocks: [] })[0].does, 'Put right: Links are pale.'); });
});

const FS = () => evidenceFindings(JSON.stringify(AUDIT), REFS, { at, site: true });
describe('a site\'s suggested actions', () => {
  test('one a finding, where it is made: a block of the site, a page, else the design system; nobody in particular', () => {
    const as = siteActionsOf(FS(), { pid: PID, blocks: ['cards', 'hero'], pages: (p) => p === '/about' }); assert.deepEqual(as.map((a) => [a.does, a.output, a.side, a.sides.join('+')]), [['Make links darker everywhere.', 'design-system', 'system', 'system'], ['Give the cards one corner.', 'block', 'block', 'block+system'], ['Put right: The page has no title.', 'changed-page', 'page', 'page+system'], ['Put right: The rail is too wide.', 'design-system', 'system', 'system']]);
    assert.ok(as.every((a) => !a.who)); assert.deepEqual(as[2].where, { page: '/about', known: true }); assert.deepEqual(as[0].where, { part: 'the colour of links' }); });
  test('the ticked ones: the system\'s as one request, a block\'s on its board, a page\'s on that page; a side chosen stays, one that is not its own is not taken', () => {
    const as = siteActionsOf(FS(), { pid: PID, blocks: ['cards'] }); const s = siteSplitOf(as); assert.deepEqual([s.system.length, s.blocks.length, s.pages.length], [2, 1, 1]); assert.equal(s.says, 'These 2 go into the design system, together, as one request; this is for the cards block on every page that uses it, made on its own board; this is for /about, made on that page.');
    const runs = siteRunsOf(as, s); assert.deepEqual(runs.map((r) => [r.output, r.block || r.path || '', r.ids.length]), [['design-system', '', 2], ['block', 'cards', 1], ['changed-page', '/about', 1]]); assert.match(runs[0].text, /^Make links darker everywhere; Put right: The rail is too wide\.\n\nAll of these together, in the design system:\n1\. Make links darker everywhere\.\n2\. /);
    const f = siteSplitOf(as.map((a) => ({ ...a, forced: a.side === 'block' ? 'system' : 'variant' }))); assert.deepEqual([f.system.length, f.blocks.length, f.pages.length], [3, 0, 1]); });
  for (const db of [false, true]) test(`kept as chosen or declined for the site (${db ? 'with' : 'without'} a database); one declined is not offered again and is counted`, async () => {
    const { ctx, call } = await started({ db }); await call('findings/attachments', { refs: ['r_audit00001'] }); const a = (await call('define/actions')).body; assert.equal(a.actions.length, 4); assert.deepEqual([a.declined, a.sources.map((x) => [x.kind, x.n])], [0, [['audit', 5]]]);
    const [links, cards] = a.actions; const s = (await call('define/split', { ticked: [{ id: links.id }] })).body.split; assert.deepEqual(s.system, [links.id]);
    const d = (await call('define/do', { ticked: [{ id: links.id, says: 'Make links dark red.' }, { id: cards.id }, { id: 'i_madeup1' }] })).body; assert.deepEqual(d.runs.map((r) => [r.output, r.text, r.intents.length]), [['design-system', 'Make links dark red.', 1], ['block', 'Give the cards one corner. For the cards block on every page that uses it.', 1]]); assert.equal(d.chosen.length, 2);
    assert.deepEqual((await memoryFor(ctx).intents(PID)).map((i) => i.reach).sort(), ['block', 'design system']); assert.equal((await call('define/actions')).body.actions.find((x) => x.id === links.id).chosen, true);
    const no = (await call('define/decide', { dropped: [{ id: cards.id, why: 'We like them' }, { id: 'i_madeup1' }] })).body; assert.deepEqual(no.declined.map((x) => x.id), [cards.id]); const after = (await call('define/actions')).body; assert.deepEqual([after.actions.length, after.declined], [3, 1]);
    assert.deepEqual((await call('define/actions', { site: undefined })).body.actions, [], 'the page has none of the site\'s'); assert.equal((await call('define/do', { ticked: [] })).status, 400); });
  test('what waits for a press is kept as chosen once it was sent (hold, then define/decide chosen), and not before', async () => {
    const { ctx, call } = await started(); await call('findings/attachments', { refs: ['r_audit00001'] }); const [links, cards] = (await call('define/actions')).body.actions;
    const is = async (id) => !!(await call('define/actions')).body.actions.find((x) => x.id === id).chosen;
    const d = (await call('define/do', { hold: true, ticked: [{ id: links.id, says: 'Make links dark red.' }] })).body; assert.equal(d.runs[0].text, 'Make links dark red.'); assert.deepEqual([d.chosen, d.runs[0].intents, (await memoryFor(ctx).intents(PID)).length, await is(links.id)], [[], [], 0, false]);
    const k = (await call('define/decide', { chosen: [{ id: links.id, says: 'Make links dark red.' }, { id: 'i_madeup1' }], dropped: [{ id: cards.id }] })).body; assert.deepEqual([k.chosen.map((x) => [x.id, x.says]), k.declined.map((x) => x.id), k.act], [[[links.id, 'Make links dark red.']], [cards.id], null]);
    assert.equal(await is(links.id), true); const it = (await memoryFor(ctx).intents(PID)).find((i) => i.id === links.id); assert.deepEqual([it.status, it.says, it.reach], ['chosen', 'Make links dark red.', 'design system']); });
  test('what cannot be read is said, never told as none', async () => {
    const { ctx, call } = await started(); const st = ctx.store; const get = st.get; st.get = async (k) => { if (String(k).startsWith('findings:')) throw new Error('down'); return get(k); }; for (const r of ['define/actions', 'define/do', 'define/decide', 'findings']) assert.equal((await call(r)).status, 503, r); });
});
