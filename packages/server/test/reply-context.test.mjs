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
// What a reply tells the model about the page's code and about its own earlier changes (handlers.mjs stardustReply, llm.mjs userMessage),
// and what the model's <replaces> does to the thread. Reached through the `reply` route with a stub model that keeps the request it got.
import { systemText } from '../src/cache.mjs';
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { makeCtx, post, stored, quiet, THREADS_KEY } from './helpers.mjs';
import { given, parseParts } from '../src/llm.mjs';

const text = (s) => ({ content: [{ type: 'text', text: s }], model: 'stub', usage: { input_tokens: 1, output_tokens: 1 }, stop_reason: 'end_turn' });
function stubLlm(answer) { const calls = { requests: [] };
  return { calls, providers: { claude: { via: 'stub' } }, messages: {
    stream(p) { calls.requests.push(p); return { async* [Symbol.asyncIterator]() { yield { type: 'content_block_delta', delta: { type: 'text_delta', text: answer } }; }, finalMessage: async () => ({ stop_reason: 'end_turn', model: 'stub', usage: { input_tokens: 1, output_tokens: 1 } }) }; },
    async create(p) { const sys = systemText(p.system); if (/^You pick the hand controls \(tuners\)/.test(sys)) return text('{"tuners":[],"none":"nothing to tune"}'); return text('{"target":"the cards","changes":[],"ruledOut":[],"prefs":[],"open":""}'); } } }; }
const asked = (llm, i = 0) => JSON.stringify(llm.calls.requests[i].messages);
const sys = (llm, i = 0) => JSON.stringify(llm.calls.requests[i].system);

// a thread with two changes of Stardust's on it: a bento layout, then a hover spring
const P1 = { id: 'p_bento', ops: [{ op: 'style', css: '.cards { display: grid; }' }], note: 'Rebuilt the cards as a bento.' };
const P2 = { id: 'p_spring', ops: [{ op: 'style', css: '#main .cards > li { transition: transform 0.7s; }' }], note: 'Each card springs up on hover.' };
const thread = () => ({ id: 't_1', sourceId: null, kind: 'designer', selector: '.cards', label: 'Cards', quiet: false, createdAt: '2026-11-10T17:16:39.000Z', resolved: false, entries: [
  { id: 'e_1', author: 'designer', text: 'make the cards a bento', at: '2026-11-10T17:16:39.000Z' }, { id: 'e_2', author: 'stardust', text: P1.note, at: '2026-11-10T17:16:52.000Z', proposal: structuredClone(P1) },
  { id: 'e_3', author: 'designer', text: 'give the cards a spring', at: '2026-11-10T17:17:34.000Z' }, { id: 'e_4', author: 'stardust', text: P2.note, at: '2026-11-10T17:17:39.000Z', proposal: structuredClone(P2) }] });
const fresh = (llm, t = thread()) => makeCtx({ seed: { [THREADS_KEY]: [t] }, llm });
const PATCH = { ops: [{ op: 'style', css: '.cards > li { transition: flex-grow 0.7s; }' }] };
const answer = (more = '', patch = PATCH) => `<note>Each card now stretches on hover.</note>\n${patch ? `<patch>${JSON.stringify(patch)}</patch>\n` : ''}${more}`;
async function reply(ctx, body = {}) { return quiet(async () => {
  const r = await post(ctx, 'reply', { threadId: 't_1', text: 'expand horizontally instead', target: { html: '<ul class="cards"></ul>', css: '.cards { gap: 20px; }' }, ...body });
  assert.ok(r.stream, `no stream: ${JSON.stringify(r.body)}`); const events = []; for await (const ev of r.stream) events.push(ev); await r.job;
  const t = (await stored(ctx)).find((x) => x.id === 't_1'); return { events, t, last: t.entries[t.entries.length - 1], result: events.find((e) => e.type === 'result') }; }); }
const pr = (t, id) => t.entries.map((e) => e.proposal).find((p) => p?.id === id);

describe('a reply: the thread\'s own changes that are on the page', () => {
  test('the ones the overlay says are on are shown with an id and their patch; the others are not', async () => {
    const llm = stubLlm(answer()); await reply(fresh(llm), { active: ['p_spring'] }); const u = asked(llm);
    assert.match(u, /Your changes from this thread that are on the page now/); assert.match(u, /c1: \\"Each card springs up on hover\.\\"/); assert.match(u, /transition: transform 0\.7s/);
    assert.doesNotMatch(u, /display: grid/, 'a change that is switched off is not listed');
  });
  test('none on the page: no such section', async () => { const llm = stubLlm(answer()); await reply(fresh(llm)); assert.doesNotMatch(asked(llm), /Your changes from this thread/); });
  test('ids that are not this thread\'s changes are ignored', async () => { const llm = stubLlm(answer()); await reply(fresh(llm), { active: ['p_other', 7, null] }); assert.doesNotMatch(asked(llm), /Your changes from this thread/); });
  test('the system prompt says how to take the place of a change and what the model can read', async () => { const llm = stubLlm(answer()); await reply(fresh(llm)); const s = sys(llm);
    assert.match(s, /<replaces>c1 c2<\/replaces>/); assert.match(s, /What you were given/); assert.match(s, /Never say a change matches something you did not read/); });
});

describe('<replaces>: a change that takes the place of earlier ones', () => {
  test('the named changes are kept as history, switched off, and point at the new one', async () => {
    const llm = stubLlm(answer('<replaces>c2</replaces>')); const { t, last, result } = await reply(fresh(llm), { active: ['p_bento', 'p_spring'] });
    assert.deepEqual(last.proposal.replaces, ['p_spring']); assert.deepEqual(result.entry.proposal.replaces, ['p_spring']);
    assert.equal(pr(t, 'p_spring').replacedBy, last.proposal.id); assert.equal(pr(t, 'p_spring').shown, false); assert.deepEqual(pr(t, 'p_spring').ops, P2.ops, 'its patch is kept');
    assert.equal(pr(t, 'p_bento').replacedBy, undefined); assert.equal(pr(t, 'p_bento').shown, undefined, 'a change that was not named stays as it was');
  });
  test('several ids, in any form the model writes them', async () => { const llm = stubLlm(answer('<replaces>c1, c2 and c9</replaces>')); const { last } = await reply(fresh(llm), { active: ['p_bento', 'p_spring'] });
    assert.deepEqual(last.proposal.replaces, ['p_bento', 'p_spring'], 'c9 names nothing and is dropped'); });
  test('labels count only the changes that were shown to the model', async () => { const llm = stubLlm(answer('<replaces>c1</replaces>')); const { t, last } = await reply(fresh(llm), { active: ['p_spring'] });
    assert.deepEqual(last.proposal.replaces, ['p_spring']); assert.equal(pr(t, 'p_bento').replacedBy, undefined); });
  test('no patch in the answer: nothing is switched off', async () => { const llm = stubLlm(answer('<replaces>c1 c2</replaces>', null)); const { t, last } = await reply(fresh(llm), { active: ['p_bento', 'p_spring'] });
    assert.equal(last.proposal, undefined); assert.equal(pr(t, 'p_bento').shown, undefined); assert.equal(pr(t, 'p_spring').replacedBy, undefined); });
  test('no <replaces>: the new change adds to the others', async () => { const llm = stubLlm(answer()); const { t, last } = await reply(fresh(llm), { active: ['p_bento', 'p_spring'] });
    assert.equal(last.proposal.replaces, undefined); assert.equal(pr(t, 'p_spring').shown, undefined); });
  test('parseParts reads the part', () => { assert.equal(parseParts('<note>x</note><patch>{"ops":[]}</patch><replaces>c1 c2</replaces>').replaces, 'c1 c2'); assert.equal(parseParts('<note>x</note>').replaces, null); });
});

describe('a repair of a change that took the place of others', () => {
  const taken = async (llm) => { const ctx = fresh(llm); const first = await reply(ctx, { active: ['p_bento', 'p_spring'] }); return { ctx, first }; };
  test('the repair\'s change carries them over: they stay off and point at it', async () => {
    const llm = stubLlm(answer('<replaces>c2</replaces>')); const { ctx, first } = await taken(llm); const from = first.last.proposal.id;
    const { t } = await reply(ctx, { text: undefined, repair: { entryId: first.last.id, findings: ['the transition is not in effect'] }, active: ['p_bento'] });
    const e = t.entries.find((x) => x.id === first.last.id); assert.notEqual(e.proposal.id, from); assert.deepEqual(e.proposal.replaces, ['p_spring']);
    assert.equal(pr(t, 'p_spring').replacedBy, e.proposal.id); assert.equal(pr(t, 'p_spring').shown, false); assert.equal(e.repaired.from, from);
    assert.match(asked(llm, 1), /the transition is not in effect/); assert.doesNotMatch(asked(llm, 1), /c\d: \\"Each card springs up/, 'the replaced change is off the page: not listed again');
  });
  test('the repair makes no change (it asks instead): what was replaced comes back', async () => {
    const llm = stubLlm(answer('<replaces>c2</replaces>')); const { ctx, first } = await taken(llm);
    llm.messages.stream = (p) => { llm.calls.requests.push(p); const a = '<note>Which cards should stretch?</note>'; return { async* [Symbol.asyncIterator]() { yield { type: 'content_block_delta', delta: { type: 'text_delta', text: a } }; }, finalMessage: async () => ({ stop_reason: 'end_turn', model: 'stub', usage: { input_tokens: 1, output_tokens: 1 } }) }; };
    const { t } = await reply(ctx, { text: undefined, repair: { entryId: first.last.id, findings: ['the transition is not in effect'] }, active: ['p_bento'] });
    assert.equal(t.entries.find((x) => x.id === first.last.id).proposal, undefined); assert.equal(pr(t, 'p_spring').replacedBy, undefined); assert.equal(pr(t, 'p_spring').shown, true);
  });
});

// the reply in parts: what was done in a few words (<did>), beside the title and the note
describe('<did>: what was done, in a few words', () => {
  const did = (e) => e.did; const LONG = `${'Each card now stretches when the pointer is over it.'} ${Array.from({ length: 21 }, (_, i) => `more${i + 1}`).join(' ')}.`; // 10 words, then 21
  test('the one call is asked for it after the title and before the note, to be left out when nothing changed', async () => { const llm = stubLlm(answer()); await reply(fresh(llm));
    assert.match(sys(llm), /<\/title>\\n<did>what you did, 2 to 6 words, a verb first, no full stop \(e\.g\. Made the heading bolder\); omit when you changed nothing<\/did>\\n<note>/); });
  test('it is kept on the entry of the change, its full stop gone; an answer without it has none', async () => {
    const { last, result } = await reply(fresh(stubLlm(answer('<did>Stretched the cards on hover.</did>')))); assert.equal(did(last), 'Stretched the cards on hover'); assert.equal(did(result.entry), 'Stretched the cards on hover');
    assert.equal(last.text, 'Each card now stretches on hover.', 'the note is the note still'); assert.ok(!('did' in (await reply(fresh(stubLlm(answer())))).last)); });
  test('no patch in the answer: nothing was done, nothing is kept of it', async () => { const { last } = await reply(fresh(stubLlm(answer('<did>Stretched the cards</did>', null)))); assert.equal(last.proposal, undefined); assert.ok(!('did' in last)); });
  test('a repair\'s answer takes the first one\'s place whole: its own did, and the values measured on the first change are gone', async () => {
    const llm = stubLlm(`<did>Stretched the cards</did>\n<note>${LONG}</note>\n<patch>${JSON.stringify(PATCH)}</patch>`); const ctx = fresh(llm); const first = await reply(ctx);
    assert.equal(first.last.did, 'Stretched the cards'); assert.equal(first.last.over, 31); assert.equal(first.last.text, 'Each card now stretches when the pointer is over it.');
    const kept = await post(ctx, 'proposal/values', { threadId: 't_1', entryId: first.last.id, proposalId: first.last.proposal.id, lines: ['Grow\u00a00 → 1'] }); assert.equal(kept.status, 200);
    llm.messages.stream = (p) => { llm.calls.requests.push(p); const a = answer('<did>Stretched the cards with a transition</did>'); return { async* [Symbol.asyncIterator]() { yield { type: 'content_block_delta', delta: { type: 'text_delta', text: a } }; }, finalMessage: async () => ({ stop_reason: 'end_turn', model: 'stub', usage: { input_tokens: 1, output_tokens: 1 } }) }; };
    const { t } = await reply(ctx, { text: undefined, repair: { entryId: first.last.id, findings: ['the transition is not in effect'] } }); const e = t.entries.find((x) => x.id === first.last.id);
    assert.equal(e.did, 'Stretched the cards with a transition'); assert.ok(!('values' in e), 'they were measured on the change that is gone'); assert.ok(!('over' in e)); assert.equal(e.text, 'Each card now stretches on hover.');
    const late = await post(ctx, 'proposal/values', { threadId: 't_1', entryId: e.id, proposalId: first.last.proposal.id, lines: ['Grow\u00a00 → 1'] }); assert.equal(late.status, 409, 'lines that come late for the first change are refused'); });
  test('a repair that makes no change leaves no did behind', async () => {
    const llm = stubLlm(answer('<did>Stretched the cards</did>')); const ctx = fresh(llm); const first = await reply(ctx); assert.equal(first.last.did, 'Stretched the cards');
    llm.messages.stream = (p) => { llm.calls.requests.push(p); const a = '<note>Which cards should stretch?</note>'; return { async* [Symbol.asyncIterator]() { yield { type: 'content_block_delta', delta: { type: 'text_delta', text: a } }; }, finalMessage: async () => ({ stop_reason: 'end_turn', model: 'stub', usage: { input_tokens: 1, output_tokens: 1 } }) }; };
    const { t } = await reply(ctx, { text: undefined, repair: { entryId: first.last.id, findings: ['the transition is not in effect'] } }); const e = t.entries.find((x) => x.id === first.last.id);
    assert.equal(e.proposal, undefined); assert.ok(!('did' in e)); assert.equal(e.text, 'Which cards should stretch?'); });
  test('parseParts reads the part', () => { assert.equal(parseParts('<title>Card hover</title><did>Stretched the cards</did><note>x</note>').did, 'Stretched the cards'); assert.equal(parseParts('<note>x</note>').did, null); });
});

describe('a reply: the page\'s code and the inventory', () => {
  const map = (more = {}) => ({ outline: '1. section', near: [{ selector: 'main > div:nth-of-type(2)', html: '<div class="cards"></div>' }], css: '.elastic-router__item { transition: flex-grow 0.3s; }',
    scripts: [{ block: 'elastic-router', js: 'export default function decorate(block) { /* router */ }' }], have: { css: [{ section: 'section 2 (content-grid)' }, { section: 'section 3 (elastic-router)', cut: true }], noScript: ['hero'] }, ...more });
  test('the sections\' CSS, the blocks\' scripts and what was given are in the request', async () => { const llm = stubLlm(answer()); await reply(fresh(llm), { map: map() }); const u = asked(llm);
    assert.match(u, /transition: flex-grow 0\.3s/); assert.match(u, /The scripts of the blocks in those sections/); assert.match(u, /export default function decorate\(block\)/);
    assert.match(u, /What you were given:/); assert.match(u, /section 3 \(elastic-router\) \(cut for length\)/); assert.match(u, /scripts: elastic-router; no script could be read for hero/); });
  test('a long script is cut and said to be; three scripts at most; a name that is no block name is dropped', async () => { const llm = stubLlm(answer());
    await reply(fresh(llm), { map: map({ scripts: [{ block: 'a-block', js: 'x'.repeat(9000) }, { block: '../etc', js: 'bad' }, { block: 'b-block', js: 'b()' }, { block: 'c-block', js: 'c()' }, { block: 'd-block', js: 'd()' }] }) }); const u = asked(llm);
    assert.match(u, /`a-block` \(cut for length\)/); assert.ok(!u.includes('x'.repeat(6001))); assert.doesNotMatch(u, /etc/); assert.match(u, /b\(\)/); assert.doesNotMatch(u, /c\(\)|d\(\)/, 'the list is cut at three before names are checked'); });
  test('the sections\' CSS has room for more than one block (16,000 characters)', async () => { const llm = stubLlm(answer()); const css = `${'.hero{color:red}'.repeat(600)}.elastic-router__item{transition:flex-grow .3s}`;
    assert.ok(css.length > 6000 && css.length < 16000); await reply(fresh(llm), { map: map({ css }) }); assert.match(asked(llm), /\.elastic-router__item\{transition:flex-grow \.3s\}/); });
  test('rules from other comments\' changes are shown apart', async () => { const llm = stubLlm(answer()); await reply(fresh(llm), { target: { html: '<ul></ul>', css: '', other: '#main li { transition: opacity 1s; }' } });
    assert.match(asked(llm), /Rules from changes of other comments that also style it now/); });
  test('no map: no inventory', async () => { const llm = stubLlm(answer()); await reply(fresh(llm)); assert.doesNotMatch(asked(llm), /What you were given/); });
  test('given(): nothing sent is said plainly', () => { const g = given({ target: { css: '' }, map: { near: [{}], scripts: [], have: { css: [], noScript: [] } } });
    assert.match(g, /CSS: none of the sections/); assert.match(g, /scripts: none/); assert.match(g, /the HTML of 1 section /); });
});
