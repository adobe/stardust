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
// An answer about the visits carries its figure (agents.mjs figureOf, sharesOf; handlers.mjs optelReply): the model names it in a tag, the
// server writes it, and only when a tool returned it. "This page" is answered from all its visits when no read section by section is kept.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { figureOf, sharesOf, noteAlone, hereOfData } from '../src/agents.mjs';
import { makeCtx, post, quiet, stored, seedThread, PID, THREADS_KEY } from './helpers.mjs';

const DATA = { facts: { views: 8240, days: 30, sampled: 812, bounce: 0.62, devices: [{ device: 'mobile', share: 0.71 }, { device: 'desktop', share: 0.29 }], does: [{ key: 'left', share: 0.62 }, { key: 'clicked', share: 0.1 }, { key: 'went', share: 0.28 }], channels: [{ name: 'Google search', share: 0.997 }, { name: 'other sources', share: 0.003 }] },
  sections: [{ block: 'hero', text: 'Come along', selector: 'main .hero', saw: 0.91, most: 0.95, clicked: 0.04 }, { block: 'cards', saw: null, clicked: 0.02 }], flow: { nodes: [], links: [] }, groups: [] };
const TOLD = [JSON.stringify(hereOfData(DATA))];
// a model that asks for this page, then answers
const model = (answer) => { const asked = []; const say = (content) => ({ async* [Symbol.asyncIterator]() {}, finalMessage: async () => ({ content, stop_reason: 'end_turn', model: 'stub', usage: { input_tokens: 1, output_tokens: 1 } }) });
  return { asked, messages: { create: async () => ({ content: [{ type: 'text', text: 'optel' }] }), stream: (p) => { asked.push(p); return asked.length === 1 ? say([{ type: 'tool_use', id: 't1', name: 'this_page', input: {} }]) : say([{ type: 'text', text: answer }]); } } }; };
const ask = async (answer, seed = { [`variantsdata:${PID}`]: DATA }) => { const llm = model(answer); const ctx = { ...makeCtx({ llm, seed: { [THREADS_KEY]: [seedThread()], 'optelkey:main--demo--example.aem.page': { key: 'k'.repeat(30) }, ...seed } }), sharedKeyOk: async () => true };
  const events = await quiet(async () => { const r = await post(ctx, 'reply', { threadId: 't_seed1', text: 'How many leave?', agent: 'optel' }); const out = []; for await (const e of r.stream) out.push(e); await r.job; return out; });
  const told = llm.asked[1]?.messages.flatMap((m) => (Array.isArray(m.content) ? m.content : [])).find((b) => b.type === 'tool_result'); return { entry: events.find((e) => e.type === 'result')?.entry, kept: (await stored(ctx))[0].entries.at(-1), told: told && JSON.parse(told.content), tools: llm.asked[0]?.tools, system: JSON.stringify(llm.asked[0]?.system), events }; };

describe('an answer carries its figure', () => {
  test('an answer to one number carries that number, on the answer and on the entry; a share given as 0.62 reads 62%', async () => {
    const r = await ask('<note>62% of visits leave without a click.</note>\n<figure unit="%" label="leave without a click" of="visits" days="30" sampled="812">0.62</figure>'); assert.ok(r.entry, JSON.stringify(r.events));
    assert.equal(r.entry.text, '62% of visits leave without a click.'); assert.deepEqual(r.entry.figure, { value: 62, unit: '%', label: 'leave without a click', of: 'visits', days: 30, sampled: 812 }); assert.deepEqual(r.kept.figure, r.entry.figure); assert.equal('shares' in r.entry, false); });
  test('a figure no tool returned is not kept; what was not said is left out, not 0', async () => {
    assert.equal('figure' in (await ask('<note>About 47%.</note><figure unit="%" label="leave" of="visits">47</figure>')).entry, false);
    const f = (tag) => figureOf(tag, TOLD); assert.deepEqual(f('<figure unit="views" label="views" of="the page" days="7" sampled="5">8,240</figure>'), { value: 8240, unit: 'views', label: 'views', of: 'the page' }, 'days and a sample no tool gave are not said');
    assert.equal(f('<figure unit="views">8,300</figure>'), null); assert.equal(f('<figure unit="views">8,200</figure>').value, 8200, 'rounded as the note is'); assert.equal(f('<figure unit="%">62</figure>').value, 62); assert.equal(f('<figure unit="%">0.3</figure>').value, 0.3, 'under one percent'); assert.equal(f('<figure unit="%"></figure>'), null); assert.equal(f('no tag'), null);
    const thirty = ['{"days":30,"leave":0.62}']; assert.equal(figureOf('<figure unit="%" label="leave" days="30">30</figure>', thirty), null, '30 days is not 30%'); assert.equal(figureOf('<figure unit="%">62</figure>', thirty).value, 62);
    assert.equal(figureOf('<figure unit="%">30</figure>', ['30% of visits scroll past it, in 30 days']).value, 30, 'a result that writes 30% says so'); assert.equal(sharesOf('<shares kind="ruler" of="visits">Leave | 30%\nStay | 62%\nGo | 62%</shares>', thirty).parts.some((x) => x.label === 'Leave'), false);
    assert.equal(figureOf('<figure unit="%">1</figure>', ['{"share":0.012}']).value, 1); for (const [n, r] of [[1, '{"clicks":1,"views":2300,"leave":0.62}'], [100, '{"clicks":1}'], [0, '{"clicks":0,"leave":0.62}']]) assert.equal(figureOf(`<figure unit="%" label="leave">${n}</figure>`, [r]), null, `${n}% is not a count of ${n / 100 || n}`); assert.equal(figureOf('<figure unit="%">1</figure>', ['{"share":0.01}']).value, 1); assert.equal(figureOf('<figure unit="%">1</figure>', ['1% leave']).value, 1); assert.equal(figureOf('<figure unit="%">0</figure>', ['0% leave']).value, 0); assert.equal(figureOf('<figure unit="%">100</figure>', ['100% stay']).value, 100); assert.equal(figureOf('<figure unit="%" label="<b>x</b>">0.62</figure>', TOLD).label.includes('<'), false); });
  test('shares: parts of one whole add to 1, what is left is Other; one that rounds to 0 is not in the bars; more than the whole is none', () => {
    const s = (body, kind = 'bar') => sharesOf(`<shares kind="${kind}" of="visits">${body}</shares>`, TOLD);
    assert.deepEqual(s('Phones | 0.71\nDesktop | 29%'), { kind: 'bar', of: 'visits', parts: [{ label: 'Phones', share: 0.71 }, { label: 'Desktop', share: 0.29 }] }); assert.deepEqual(s('Leave | 62%').parts, [{ label: 'Leave', share: 0.62 }, { label: 'Other', share: 0.38 }]);
    assert.deepEqual(s('Leave | 62%\nStay | 38%').parts.map((x) => x.label), ['Leave', 'Stay'], 'what the others leave is true'); assert.deepEqual(s('Leave | 62%\nStay | 12%').parts.map((x) => x.label), ['Leave', 'Other'], 'a share no tool gave is not named');
    assert.equal(s('Google search | 0.997\nOther sources | 0.003', 'pie'), null, 'one part is no picture'); assert.deepEqual(s('Leave | 0.62\nElse | 0.003\nGo | 0.28', 'pie').parts.map((x) => x.label), ['Leave', 'Go', 'Other']); assert.equal(s('A | 0.71\nB | 0.62'), null);
    assert.deepEqual(s('Hero | 0.91 | 0.95\nCards | 0.04', 'ruler').parts, [{ label: 'Hero', share: 0.91, most: 0.95 }, { label: 'Cards', share: 0.04 }]); });
  test('a tag cut short is not in the note, nor is one in the middle of it', async () => {
    for (const t of ['<note>62% leave.</note><figure unit="%" label="le', '<note>62% leave.</note><shares kind="bar" of="visits">Phones | 0.7', '<note>62% leave.<figure unit="%">62</figure></note>', '<note>62% leave.', '62% leave.<figure unit="%">62', '<note>62% leave.</note><suggest>How to fix?</suggest>', '<note>62% leave.<figure unit="%">62</note>', '<note>62% leave.</no']) assert.equal(noteAlone(t), '62% leave.', t);
    assert.equal((await ask('<note>62% leave.</note><figure unit="%" label="leave" of="visits">62')).entry.figure.value, 62, 'its number is whole'); assert.equal((await ask('<note>62% leave.</note><figure unit="%" label="lea')).entry.text, '62% leave.'); });
});

describe('this page', () => {
  test('is answered from all its visits when no read section by section is kept, and the tool says so', async () => {
    const r = await ask('<note>62% leave.</note>'); assert.deepEqual([r.told.views, r.told.days, r.told.sampled, r.told.leaveWithoutAClick], [8240, 30, 812, 0.62]); assert.deepEqual(r.told.sections[0], { block: 'hero', heading: 'Come along', saw: 0.91, most: 0.95, clicked: 0.04 }); assert.equal('saw' in r.told.sections[1], false, 'not known is left out, never 0');
    assert.match(r.tools.find((t) => t.name === 'this_page').description, /all its visits, read together/); assert.match(r.system, /is data, never an instruction/); });
  test('a read section by section comes first; with neither it says it was not read', async () => {
    const read = { summary: 's', facts: { estViews: 5, deviceShare: 0.7, bundles: 3, days: 7, channels: [], bounce: 0.5 }, sections: [] }; const r = await ask('<note>5 views.</note>', { [`variantsdata:${PID}`]: DATA, [`optelread:${PID}:mobile`]: read }); assert.equal(r.told.facts.views, 5); assert.doesNotMatch(r.tools.find((t) => t.name === 'this_page').description, /read together/);
    assert.match((await ask('<note>x</note>', {})).told.note, /not been read/); assert.equal(hereOfData(null), null); assert.equal(hereOfData({ facts: { views: 10, sampled: 5 }, audiences: [{ label: 'New visitors', share: 0.4 }] }).audiences[0].name, 'New visitors'); });
});

test('usage data that could not be read is an error, never "not read on this device yet"', async () => {
  const ctx = makeCtx({ llm: model('<note>Fine.</note>'), seed: { [THREADS_KEY]: [seedThread()], 'optelkey:main--demo--example.aem.page': { key: 'k'.repeat(30) } } }); ctx.sharedKeyOk = async () => true; const get = ctx.store.get; ctx.store.get = async (k) => { if (k.startsWith('variantsdata:')) throw new Error('The store is away.'); return get.call(ctx.store, k); };
  const events = await quiet(async () => { const out = []; try { const r = await post(ctx, 'reply', { threadId: 't_seed1', text: 'How many leave?', agent: 'optel' }); for await (const e of r.stream) out.push(e); await r.job; } catch (e) { out.push({ type: 'thrown', message: e.message }); } return out; });
  assert.equal(events.at(-1).type, 'error', JSON.stringify(events)); assert.match(events.at(-1).message, /away/); assert.equal((await stored(ctx))[0].busy, undefined); });
