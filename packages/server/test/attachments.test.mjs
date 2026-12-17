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
// Attachments as evidence or content (attachments.mjs): a role per file (a default by output, the creator's toggle), said to the agent with
// the file; evidence read by the model into findings that hold, kept for the page, a dozen ticked to pick from; the picked ones in the run.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { rolesOf, evidenceFindings, picksOf, ROLE_TEXT } from '../src/attachments.mjs';
import { pack } from '../src/board.mjs';
import { engineHost } from '../src/handlers.mjs';
import { makeCtx, post, quiet, THREADS_KEY } from './helpers.mjs';

const ANSWER = JSON.stringify([
  { file: 1, kind: 'sentiment', says: 'Members cannot find the rates.', strength: 'reported', quote: '"where are the rates" (4 of 30 answers)', block: 'table', who: { label: 'Members' } },
  { file: 1, kind: 'friction', says: 'Most answers mention the long form.', strength: 'measured', numbers: [{ name: 'answers about the form', value: 0.6, of: 'answers', sampled: 30 }] },
  { file: 1, kind: 'friction', says: 'A figure without its sample.', strength: 'measured', numbers: [{ name: 'x', value: 0.5, of: 'answers' }] },
  { file: 9, kind: 'Bad Kind!', says: 'nope' }]);
const REFS = [{ id: 'r_survey001', label: 'survey.csv' }];

describe('attachments as evidence or content', () => {
  test('a role per file: the creator\'s toggle, else the output\'s default (a new page\'s files content, the variants\' evidence)', () => {
    assert.deepEqual(rolesOf(['a', 'b'], { b: 'content' }, 'variants'), { a: 'evidence', b: 'content' });
    assert.deepEqual(rolesOf(['a', 'b'], { a: 'evidence', b: 'magic' }, 'newpage'), { a: 'evidence', b: 'content' }); });
  test('evidence read into findings that hold: from the file, reported unless counted, the figures rule applied, the rest left out', () => {
    const fs = evidenceFindings(`Here they are: ${ANSWER}`, REFS, { at: '2026-12-16T10:00:00Z', page: '/rates' });
    assert.deepEqual(fs.map((f) => f.says), ['Members cannot find the rates.', 'Most answers mention the long form.']);
    assert.deepEqual(fs[0].source, { kind: 'attachment', id: 'survey.csv', at: '2026-12-16' }); assert.equal(fs[0].where.block, 'table'); assert.equal(fs[0].who.label, 'Members'); assert.equal(fs[1].strength, 'measured');
    assert.deepEqual(evidenceFindings('no JSON here', REFS), []); assert.deepEqual(picksOf(fs), [fs[1].id, fs[0].id], 'the measured one first'); });
  test('the agent is told each file\'s role with it', async () => {
    const ctx = makeCtx(); await ctx.store.put('ref:shared:r_brief0001', { id: 'r_brief0001', kind: 'file', label: 'brief.txt', text: 'Spring sale: 20% off.', source: {} });
    const p = await pack(ctx, '', ['r_brief0001'], 3, { r_brief0001: 'content' }); assert.match(p.content[0].text, new RegExp(ROLE_TEXT.content.slice(0, 30)));
    assert.doesNotMatch((await pack(ctx, '', ['r_brief0001'])).content[0].text, /It is content/); });
  test('findings/attachments: evidence files read by the model, kept for the page, a dozen ticked; content files not read', async () => {
    const calls = []; const llm = { messages: { async create(o) { calls.push(o); return { content: [{ type: 'text', text: ANSWER }] }; } } };
    const ctx = makeCtx({ llm }); await ctx.store.put('ref:shared:r_survey001', { id: 'r_survey001', kind: 'file', label: 'survey.csv', text: 'q,a', source: {} });
    const r = await post(ctx, 'findings/attachments', { refs: ['r_survey001'] }); assert.equal(r.status, 200); assert.equal(r.body.findings.length, 2); assert.deepEqual([...r.body.picked].sort(), r.body.findings.map((f) => f.id).sort());
    assert.equal(r.body.findings[0].file, 'survey.csv'); assert.match(calls[0].system, /JSON array/);
    assert.deepEqual((await post(ctx, 'findings/attachments', { refs: ['r_survey001'], refsAs: { r_survey001: 'content' } })).body, { findings: [], picked: [] }); assert.equal(calls.length, 1);
    assert.equal((await post(ctx, 'findings', {})).body.findings.filter((f) => f.kind === 'sentiment').length, 1);
    assert.equal((await post(makeCtx(), 'findings/attachments', { refs: ['r_survey001'] })).status, 503, 'no model, no reading'); });
  test('a run rests on the findings picked from the files, not on the ones left; its files go with their roles', async () => {
    const llm = { messages: { async create() { return { content: [{ type: 'text', text: ANSWER }] }; } } };
    const ctx = makeCtx({ llm, seed: { [THREADS_KEY]: [] } }); await ctx.store.put('ref:shared:r_survey001', { id: 'r_survey001', kind: 'file', label: 'survey.csv', text: 'q,a', source: {} });
    const read = (await post(ctx, 'findings/attachments', { refs: ['r_survey001'] })).body; const keep = read.findings.find((f) => f.kind === 'sentiment').id;
    const calls = []; const host = engineHost(ctx.store, {}, { fetch: async () => new Response('', { status: 404 }) });
    const engine = { async start(o) { calls.push(o); host.started(o.doc, { conv: 5, sub: 1 }); return { convId: 5, subId: 1 }; }, tools: async () => [], wait: async () => ({ status: 'done', answer: 1 }), answer: async () => 'None.', progress: (k, x) => host.progress(k, x), relay: (id, a) => host.relayAnswer(id, a) };
    host.attach(engine); ctx.engine = engine; ctx.waitUntil = () => {};
    const plain = '<div><div class="hero"><div><div><h1>Rates</h1></div></div></div></div>';
    await quiet(async () => { const r = await post(ctx, 'variants/make', { followUp: 'one', n: 1, refs: ['r_survey001'], findings: [keep], blocks: ['hero'], rendered: [{ block: 'hero', classes: [], html: '<div class="hero block"></div>', css: '' }], plain }); for await (const _ of r.stream); });
    const asked = calls[0].input[0].text; assert.ok(calls[0].doc.findings.includes(keep)); assert.match(asked, new RegExp(`- ${keep} \\(sentiment, [a-z]+[^)]*\\): Members cannot find the rates\\.`)); assert.doesNotMatch(asked, /long form/, 'not picked: not in the run');
    const files = JSON.stringify(calls[0].input); assert.match(files, /It is evidence: it says why/);
    const set = (await ctx.store.get('variants:u_main_demo_example_aem_page_attend'))?.at(-1); assert.ok(set.findings.some((f) => f.id === keep)); });
});
