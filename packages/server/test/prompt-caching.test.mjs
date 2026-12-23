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
// Prompt caching in the single model calls (cache.mjs, docs/MODEL-USAGE.md): each kind of call is asked twice with a stub model that keeps
// the requests it got, the two differing only in what the person asked. What must hold: the request carries its marks where its unchanging
// part ends, four at most; everything up to each such mark is the same bytes in both requests (so the second reads it from cache); what
// changed comes after. And the calls whose unchanging part is under the model's minimum carry no mark.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { makeCtx, post, stored, quiet, THREADS_KEY, wordsOf } from './helpers.mjs';
import { MARK, MARKS, stable, stableEnd, stableSystem, stableTail, marks, systemText } from '../src/cache.mjs';
import { system, userMessage, tunersFor, quickTuners, QUICK_SYSTEM, suggestFor, matchCandidate } from '../src/llm.mjs';
import { optelAgent, route } from '../src/agents.mjs';
import { issuesRun } from '../src/issues.mjs';
import { migrateBrief, migrateContent } from '../src/migrate.mjs';
import { draftBrief, askContent } from '../src/draft.mjs';
import { recordWords } from '../src/records.mjs';
import { nodeDb } from '../src/db-node.mjs';

// a request as the provider reads it, block by block: tools, then the instructions, then the messages
const blocksOf = (req) => [...(req.tools || []).map((t) => ({ ...t })), ...(typeof req.system === 'string' ? [{ type: 'text', text: req.system }] : req.system || []),
  ...(req.messages || []).flatMap((m) => (typeof m.content === 'string' ? [{ type: 'text', text: m.content, role: m.role }] : m.content.map((b) => ({ ...b, role: m.role }))))];
const bare = ({ cache_control, ...b }) => b;
// what the request keeps: for each mark, in order, the bytes of everything up to and including its block (the marks themselves left out)
const kept = (req) => { const all = blocksOf(req); return all.map((b, i) => (b.cache_control ? JSON.stringify(all.slice(0, i + 1).map(bare)) : null)).filter(Boolean); };
const marked = (blocks) => (Array.isArray(blocks) ? blocks : []).filter((b) => b.cache_control);
// a stub model: keeps every request, answers with the text given (a stream, or one message)
const message = (text) => ({ content: [{ type: 'text', text }], model: 'stub', usage: { input_tokens: 1, output_tokens: 1 }, stop_reason: 'end_turn' });
function stub(answer = () => '') { const requests = []; const say = (p) => (typeof answer === 'function' ? answer(p, requests.length) : answer);
  return { requests, providers: { claude: { via: 'stub' } }, messages: {
    stream(p) { requests.push(structuredClone(p)); const out = say(p); const final = typeof out === 'string' ? message(out) : out;
      return { async* [Symbol.asyncIterator]() { for (const b of final.content) if (b.type === 'text') yield { type: 'content_block_delta', delta: { type: 'text_delta', text: b.text } }; }, finalMessage: async () => final }; },
    async create(p) { requests.push(structuredClone(p)); const out = say(p); return typeof out === 'string' ? message(out) : out; } } }; }

describe('the marks (cache.mjs)', () => {
  test('a marked block, marked instructions, the last of a list marked: on copies', () => {
    assert.deepEqual(stable('a'), { type: 'text', text: 'a', cache_control: MARK }); assert.deepEqual(stableSystem('a'), [stable('a')]);
    const blocks = [{ type: 'text', text: 'a' }, { type: 'text', text: 'b' }]; const out = stableEnd(blocks);
    assert.deepEqual(out, [{ type: 'text', text: 'a' }, { type: 'text', text: 'b', cache_control: MARK }]); assert.equal(blocks[1].cache_control, undefined, 'the list given is left as it is'); assert.deepEqual(stableEnd([]), []);
  });
  test('a conversation\'s end marked, the conversation itself left unmarked', () => {
    const conv = [{ role: 'user', content: 'a question' }]; assert.deepEqual(stableTail(conv), [{ role: 'user', content: [stable('a question')] }]); assert.equal(conv[0].content, 'a question');
    const more = [...conv, { role: 'assistant', content: [{ type: 'tool_use', id: 'x', name: 'page', input: {} }] }, { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'x', content: '1' }, { type: 'tool_result', tool_use_id: 'y', content: '2' }] }];
    const t = stableTail(more); assert.equal(marks({ messages: t }), 1); assert.deepEqual(t[2].content[1].cache_control, MARK); assert.equal(marks({ messages: more }), 0); assert.deepEqual(stableTail([]), []);
  });
  test('marks counted over tools, instructions and messages; instructions read as one text either way', () => {
    assert.equal(marks({ tools: [{ name: 'a', cache_control: MARK }], system: stableSystem('s'), messages: [{ role: 'user', content: [stable('u'), { type: 'text', text: 'v' }] }, { role: 'user', content: 'w' }] }), 3);
    assert.equal(marks({ system: 'plain', messages: [{ role: 'user', content: 'x' }] }), 0); assert.equal(systemText('plain'), 'plain'); assert.equal(systemText([stable('a'), { type: 'text', text: 'b' }]), 'a\n\nb'); assert.equal(systemText(undefined), '');
  });
});

// ---------- a comment's reply, the one call (no engine on the server) ----------
const CSS = '.cards { display: grid; gap: 20px; }'; const SCRIPT = 'export default function decorate(block) { block.dataset.ready = 1; }'; const VARS = '--ink: #111; --gap: 20px;';
const MAP = () => ({ outline: '1. main > .section (cards) h2 "Our services" y 640', near: [{ selector: 'main > .section', html: '<div class="section"><ul class="cards"><li>One</li></ul></div>' }], css: CSS, scripts: [{ block: 'cards', js: SCRIPT }], have: { css: [{ section: 'main > .section' }] } });
const thread = () => ({ id: 't_1', sourceId: null, kind: 'designer', selector: '.cards', label: 'Cards', quiet: false, createdAt: '2026-11-10T17:16:39.000Z', resolved: false, entries: [] });
const ANSWER = '<note>Done.</note>\n<patch>{"ops":[{"op":"style","css":".cards { gap: 32px; }"}]}</patch>';
const replyStub = () => stub((p) => (/^You pick the hand controls/.test(systemText(p.system)) ? '{"tuners":[],"none":"nothing to tune"}' : /keep a design tool's memory/.test(systemText(p.system)) ? '{"target":"the cards","changes":[],"ruledOut":[],"prefs":[],"open":""}' : ANSWER));
async function reply(ctx, body) { return quiet(async () => { const r = await post(ctx, 'reply', { threadId: 't_1', target: { html: '<ul class="cards"><li>One</li></ul>', css: '.cards { gap: 20px; }', vars: VARS }, map: MAP(), ...body });
  assert.ok(r.stream, `no stream: ${JSON.stringify(r.body)}`); const events = []; for await (const ev of r.stream) events.push(ev); await r.job; return events; }); }
const replies = (llm) => llm.requests.filter((p) => /^You are Stardust, the design agent/.test(systemText(p.system)));

describe('a comment\'s reply (the one call)', () => {
  test('two requests in a thread: the instructions and the page\'s own code are the same bytes, marked; the request comes after', async () => {
    const llm = replyStub(); const ctx = makeCtx({ seed: { [THREADS_KEY]: [thread()] }, llm });
    await reply(ctx, { text: 'more room between the cards' }); await reply(ctx, { text: 'and round their corners' });
    const [a, b] = replies(llm); assert.ok(a && b, 'two replies reached the model');
    for (const p of [a, b]) assert.ok(marks(p) <= MARKS && marks(p) === 3, `${marks(p)} marks`);
    const [ka, kb] = [kept(a), kept(b)]; assert.equal(ka.length, 3); assert.deepEqual(ka, kb, 'everything up to each mark is the same in the two requests');
    // the first part is the same for every page of every site: no page name in it
    assert.deepEqual(a.system[0].cache_control, MARK); assert.doesNotMatch(a.system[0].text, /Attend|attend/); assert.match(a.system[0].text, /^You are Stardust, the design agent/); assert.match(a.system[0].text, /A patch is JSON/);
    // then the page's own, marked where it ends
    assert.match(a.system[1].text, /^The page you are working on: /); assert.deepEqual(a.system.at(-1).cache_control, MARK); assert.equal(marked(a.system).length, 2);
    // the message: the page's code first, marked; then what changes, with the request
    const [code, rest] = a.messages[0].content; assert.deepEqual(code.cache_control, MARK); assert.match(code.text, /The scripts of the blocks[\s\S]*decorate\(block\)[\s\S]*CSS for those sections[\s\S]*display: grid[\s\S]*custom properties[\s\S]*--ink: #111/);
    assert.match(rest.text, /Thread so far:[\s\S]*Designer now says: more room between the cards[\s\S]*Target element[\s\S]*The whole page, top to bottom[\s\S]*as rendered now[\s\S]*What you were given:/);
    assert.doesNotMatch(rest.text, /decorate\(block\)|display: grid|--ink: #111/, 'the code is said once'); assert.equal(rest.cache_control, undefined);
    assert.match(b.messages[0].content[1].text, /Designer now says: and round their corners/); assert.match(b.messages[0].content[1].text, /Designer: more room between the cards/);
  });
  test('the reply still makes its change', async () => { const llm = replyStub(); const ctx = makeCtx({ seed: { [THREADS_KEY]: [thread()] }, llm }); const events = await reply(ctx, { text: 'more room between the cards' });
    const entry = events.find((e) => e.type === 'result')?.entry; assert.deepEqual(entry?.proposal?.ops, [{ op: 'style', css: '.cards { gap: 32px; }' }]); assert.equal((await stored(ctx))[0].entries.at(-1).proposal.ops.length, 1); });
  test('with the screen attached: the code first, then the picture, then the words', async () => { const llm = replyStub(); const ctx = makeCtx({ seed: { [THREADS_KEY]: [thread()] }, llm });
    await reply(ctx, { text: 'more room', screen: { image: 'aGVsbG8=', viewport: { w: 1440, h: 900, scrollY: 0 } } }); const c = replies(llm)[0].messages[0].content;
    assert.deepEqual(c.map((b) => b.type), ['text', 'image', 'text']); assert.deepEqual(c[0].cache_control, MARK); assert.match(c[2].text, /^The designer's screen right now is attached/); assert.equal(marks(replies(llm)[0]), 3); });
  test('a page that gave none of its code: the message as one text, no mark in it', async () => { const llm = replyStub(); const ctx = makeCtx({ seed: { [THREADS_KEY]: [thread()] }, llm });
    await reply(ctx, { text: 'more room', map: null, target: { html: '<ul class="cards"></ul>' } }); const p = replies(llm)[0]; assert.equal(typeof p.messages[0].content, 'string'); assert.match(p.messages[0].content, /^Thread so far:/); assert.equal(marks(p), 2); });
  test('what a request chose (its reach) comes after the page\'s own, marked too; four marks at most', async () => { const llm = replyStub(); const ctx = makeCtx({ seed: { [THREADS_KEY]: [thread()] }, llm });
    await reply(ctx, { text: 'more room', reach: { level: 'block', block: 'cards', blockCss: CSS } }); await reply(ctx, { text: 'rounder' });
    const [a, b] = replies(llm); assert.equal(marks(a), 4); assert.match(a.system.at(-1).text, /^How far this change reaches: every cards block/); assert.deepEqual(a.system.at(-1).cache_control, MARK);
    assert.deepEqual(kept(a).slice(0, 2), kept(b).slice(0, 2), 'a request that chose otherwise still reads the instructions and the page\'s own'); assert.equal(marks(b), 3); });
  // the moves' paragraph (moves.mjs): only for an overlay that says it runs moves, after everything that does not change
  test('with the moves\' paragraph: the unchanging part first and the same bytes, four marks at most; without moves the request is today\'s, character for character', async () => {
    const run = async (body) => { const llm = replyStub(); const ctx = makeCtx({ seed: { [THREADS_KEY]: [thread()] }, llm }); await reply(ctx, { text: 'more room', ...body }); return replies(llm)[0]; };
    const plain = await run({}), off = await run({ moves: false }), on = await run({ moves: true }), far = await run({ moves: true, reach: { level: 'block', block: 'cards', blockCss: CSS } });
    assert.equal(JSON.stringify(off), JSON.stringify(plain)); assert.doesNotMatch(JSON.stringify(plain), /Showing instead of telling/); assert.equal(marks(plain), 3);
    assert.equal(marks(on), 4); assert.ok(marks(far) <= MARKS && marks(far) === 4, `${marks(far)} marks`); assert.deepEqual(kept(on).slice(0, 2), kept(plain).slice(0, 2), 'the instructions and the page\'s own are read from cache as before');
    assert.match(on.system.at(-1).text, /^Showing instead of telling: /); assert.deepEqual(on.system.at(-1).cache_control, MARK); assert.equal(JSON.stringify(on.system.slice(0, -1).map(bare)), JSON.stringify(plain.system.map(bare)));
    assert.match(far.system.at(-2).text, /^How far this change reaches: every cards block/); assert.equal(far.system.at(-2).cache_control, undefined); assert.match(far.system.at(-1).text, /^Showing instead of telling: /);
    assert.equal(JSON.stringify(on.messages), JSON.stringify(plain.messages), 'the message is the same'); });
  test('the instructions in the order of what changes least', () => {
    const s = system({ pageName: 'Home', audience: 'phone visitors', design: { name: 'Warm', brief: 'BRIEF' }, designSystem: 'THE SYSTEM', reach: { level: 'style' }, canvas: 'cards', infuse: 1, attach: 2, memory: true });
    assert.deepEqual(s.map((b) => b.text.slice(0, 28)), ['You are Stardust, the design', 'The page you are working on:', 'The designer is shaping this', 'THE SYSTEM', 'This page is a redesign you ', 'How far this change reaches:', 'This is the cards block\'s ca', 'The designer attached a refe', 'The designer attached 2 file']);
    assert.equal(s[1].text, 'The page you are working on: Home. The page is being read for: phone visitors.'); assert.deepEqual(s.map((b) => !!b.cache_control), [true, false, false, false, true, false, false, false, true]);
    const other = system({ pageName: 'Pricing', audience: null }); assert.equal(other[0].text, s[0].text, 'the first part does not change with the page'); assert.equal(other.length, 2); assert.equal(marked(other).length, 2);
    assert.notEqual(system({ pageName: 'Home', tools: true })[0].text, s[0].text); // (the engine's: the answer is a tool call)
  });
  test('the engine\'s message is one text, in the order it had', () => { const o = { thread: { entries: [] }, reply: 'x', target: { selector: '.cards', html: '<ul></ul>', css: '.a{}', vars: VARS }, map: MAP() };
    const one = userMessage(o); assert.equal(typeof one, 'string'); assert.match(one, /^Thread so far:[\s\S]*custom properties[\s\S]*The whole page, top to bottom[\s\S]*as rendered now[\s\S]*CSS for those sections[\s\S]*The scripts of the blocks[\s\S]*What you were given:/);
    const two = userMessage({ ...o, code: true }); assert.equal(typeof two.code, 'string'); for (const piece of [CSS, SCRIPT, VARS]) { assert.ok(two.code.includes(piece)); assert.ok(!two.rest.includes(piece)); assert.ok(one.includes(piece)); }
    assert.equal(userMessage({ ...o, map: null, target: { selector: '.cards', html: '<ul></ul>' }, code: true }).code, null); });
});

// ---------- the calls with long instructions ----------
describe('the tuners after an answer', () => {
  test('the instructions are one marked block, the same for every request', async () => { const llm = stub('{"tuners":[]}'); const ctx = makeCtx({ llm });
    for (const text of ['Make the title bigger', 'More room']) await tunersFor(ctx, { text, note: 'Done.', ops: [], target: { selector: 'h1', html: '<h1>x</h1>' } });
    const [a, b] = llm.requests; assert.equal(marks(a), 1); assert.deepEqual(a.system[0].cache_control, MARK); assert.match(a.system[0].text, /^You pick the hand controls \(tuners\)/); assert.deepEqual(kept(a), kept(b)); assert.notEqual(a.messages[0].content, b.messages[0].content); });
  test('the quick edit: its own instructions, one marked block, the same for every part', async () => { const llm = stub('{"tuners":[]}'); const ctx = makeCtx({ llm });
    for (const part of ['Hero · heading', 'Cards']) await quickTuners(ctx, { part, page: 'Attend', target: { selector: 'h1', html: '<h1>x</h1>' } });
    const [a, b] = llm.requests; assert.equal(marks(a), 1); assert.deepEqual(a.system[0].cache_control, MARK); assert.equal(a.system[0].text, QUICK_SYSTEM); assert.deepEqual(kept(a), kept(b)); assert.notEqual(a.messages[0].content, b.messages[0].content); });
});

describe('a question to the usage data (a tool loop)', () => {
  const tool = (id, name) => ({ content: [{ type: 'thinking', thinking: 'let me look', signature: 's' }, { type: 'tool_use', id, name, input: {} }], model: 'stub', usage: { input_tokens: 1, output_tokens: 1 }, stop_reason: 'tool_use' });
  const run = async (text) => { const llm = stub((p, n) => (n <= 2 ? tool(`tu_${n}`, 'this_page') : '<note>About 2,300 views.</note>')); const ctx = makeCtx({ llm }); const events = [];
    for await (const ev of optelAgent(ctx, { url: 'https://main--demo--example.aem.page/', domain: 'example.com', path: '/', text, thread: { entries: [] }, here: { views: 2300 } })) events.push(ev); return { llm, events }; };
  test('the tools and instructions are marked once; each turn marks the conversation\'s end and begins with what the turn before sent', async () => {
    const { llm, events } = await run('how many views?'); assert.equal(events.at(-1).note, 'About 2,300 views.'); assert.equal(llm.requests.length, 3);
    for (const p of llm.requests) { assert.equal(marks(p), 2); assert.deepEqual(p.system[0].cache_control, MARK); assert.equal(p.tools.length, 7); assert.deepEqual(p.messages.at(-1).content.at(-1).cache_control, MARK); }
    const [one, two, three] = llm.requests.map(kept); assert.equal(one[0], two[0]); assert.equal(two[0], three[0]);
    // turn 2's request begins with everything turn 1 sent (so it reads turn 1's end from cache), and so on
    const bytes = (p) => JSON.stringify(blocksOf(p).map(bare)).slice(0, -1); assert.ok(bytes(llm.requests[1]).startsWith(bytes(llm.requests[0]))); assert.ok(bytes(llm.requests[2]).startsWith(bytes(llm.requests[1])));
    assert.equal(llm.requests[2].messages.filter((m) => marked(m.content).length).length, 1, 'one mark in the conversation, at its end');
    assert.equal(llm.requests[2].messages[1].content[0].type, 'thinking', 'the model\'s thinking goes back as it came');
  });
  test('another question on another site reads the same tools and instructions', async () => { const a = await run('how many views?'); const b = await run('which pages convert?'); assert.equal(kept(a.llm.requests[0])[0], kept(b.llm.requests[0])[0]); assert.notEqual(kept(a.llm.requests[0])[1], kept(b.llm.requests[0])[1]); });
});

describe('a page\'s issues from its numbers', () => {
  const input = (more = {}) => ({ facts: { title: 'Home', path: '/', days: 30, domain: 'example.com', estViews: 12000, bundles: 120, deviceShare: 0.8, device: 'mobile', channels: [{ key: 'search', share: 0.6 }], bounce: 0.4, consentShown: 0.2, cwv: {}, ...more },
    sections: [{ n: 1, heading: 'Hello', y: 0, h: 600, reach: 1, text: 'Hello' }], curve: [[0, 1], [600, 0.5]], viewport: 800 });
  const run = async (inp) => { const llm = stub('<issues>{"summary":"s","issues":[{"section":1,"status":"green","title":"t","text":"x","why":"y","fix":"z","probe":{"kind":"keep","locate":{"text":"Hello"}}}]}</issues>'); const ctx = makeCtx({ llm }); for await (const _ of issuesRun(ctx, inp).stream); return llm.requests[0]; };
  test('the instructions marked; a design that replaces a page adds its own part after them, marked too', async () => {
    const plain = await run(input()); const other = await run(input({ path: '/pricing', title: 'Pricing' })); assert.equal(marks(plain), 1); assert.deepEqual(kept(plain), kept(other)); assert.notEqual(plain.messages[0].content, other.messages[0].content);
    const repl = await run(input({ source: { url: 'https://example.com/', height: 4000, dropped: [] } })); assert.equal(marks(repl), 2); assert.equal(repl.system.length, 2); assert.match(repl.system[1].text, /This page is a new design that will replace a live page/);
    assert.equal(kept(repl)[0], kept(plain)[0], 'the shared instructions are read from the same cache either way'); assert.equal(systemText(repl.system).replace(/\n\n\n\n/, '\n\n'), `${plain.system[0].text}${repl.system[1].text}`);
  });
});

// ---------- the redesign: a page's migration, a request in the project ----------
describe('a page migrated to a draft system', () => {
  const URL = 'https://main--web--acme.aem.page/'; const FILES = { 'DESIGN.md': '# Warm\n', 'components/teaser-grid.json': '{"name":"teaser-grid","title":"Teaser grid"}' };
  const page = (h) => `<body><header></header><main><div><h1>${h}</h1><p>We move your goods safely around the world every day.</p></div></main><footer></footer></body>`;
  test('two pages: the draft system is the same bytes, marked, with the instructions before it; the page comes after', async () => {
    const llm = stub((p) => `<page>${/as authored:\n([\s\S]*)$/.exec(wordsOf(p.messages[0].content))[1]}</page>`);
    const ctx = { ...makeCtx({ llm, seed: { 'blockusage2:acme/web': { usage: {}, where: { cards: ['/'] }, content: [{ path: '/' }, { path: '/about' }], at: new Date().toISOString() } } }), db: nodeDb(':memory:') };
    await post(ctx, 'design/upload', { url: URL, files: FILES }); const id = (await post(ctx, 'design/draft/new', { url: URL, name: 'Warmer' })).body.draft.id;
    assert.equal((await post(ctx, 'design/draft/migrate', { url: URL, id, path: '/', html: page('Fly cargo with us') })).status, 200); assert.equal((await post(ctx, 'design/draft/migrate', { url: URL, id, path: '/about', html: page('About our cargo') })).status, 200);
    const [a, b] = llm.requests; assert.equal(marks(a), 1); const [draft, pg] = a.messages[0].content; assert.deepEqual(draft.cache_control, MARK); assert.match(draft.text, /^The draft design system "Warmer", version 1\.[\s\S]*DESIGN\.md:[\s\S]*Its blocks \(contracts\):\nteaser-grid: Teaser grid$/);
    assert.match(pg.text, /^The site's blocks today: cards\n\nThe page \/, as authored:/); assert.equal(pg.cache_control, undefined); assert.deepEqual(kept(a), kept(b)); assert.match(b.messages[0].content[1].text, /The page \/about, as authored:/);
    assert.match(kept(a)[0], /migrating one page of a website/, 'the instructions are kept with the draft');
  });
  test('the brief as one text and as the message say the same', () => { const o = { draft: { name: 'Warmer', version: 3, files: FILES }, html: page('x'), path: '/', siteBlocks: ['cards'] }; assert.equal(migrateContent(o).map((b) => b.text).join('\n\n'), migrateBrief(o)); });
});

describe('a request in a redesign project', () => {
  const URL = 'https://main--web--acme.aem.page/'; const FILES = { 'DESIGN.md': '# Warm\n\n## Colors\nA warm red.\n', 'tokens/tokens.json': JSON.stringify({ color: { brand: { $value: '#c00000', $type: 'color' } } }), 'components/cards.json': '{"name":"cards","title":"Cards"}' };
  test('the draft in three marked parts, its version and the request last: a request that changed a token still reads DESIGN.md', async () => {
    let answer = { say: 'A deeper red.', changes: [{ token: 'color.brand', value: '#a30000' }] }; const llm = stub(() => JSON.stringify(answer)); const ctx = makeCtx({ llm });
    await post(ctx, 'design/upload', { url: URL, files: FILES }); const id = (await post(ctx, 'design/draft/new', { url: URL, name: 'Warmer' })).body.draft.id;
    const first = (await post(ctx, 'design/draft/ask', { url: URL, id, text: 'a deeper red' })).body; assert.deepEqual([first.changed, first.draft.version], [true, 2]);
    answer = { say: 'Which red?', changes: [] }; await post(ctx, 'design/draft/ask', { url: URL, id, text: 'change the red' }); await post(ctx, 'design/draft/ask', { url: URL, id, text: 'the buttons\' red' });
    const [a, b, c] = llm.requests; for (const p of [a, b, c]) { assert.equal(marks(p), MARKS); assert.deepEqual(p.system[0].cache_control, MARK); assert.deepEqual(p.messages[0].content.map((x) => !!x.cache_control), [true, true, true, false]); }
    const [design, tokens, rest, last] = a.messages[0].content; assert.match(design.text, /^DESIGN\.md:\n# Warm/); assert.match(tokens.text, /^Tokens[\s\S]*color\.brand \(color, --color-brand\): #c00000/); assert.match(rest.text, /^Blocks' contracts:\ncards: Cards/);
    assert.equal(last.text, 'The draft "Warmer", version 1.\n\nThe designer asks:\na deeper red'); for (const x of [design, tokens, rest]) assert.doesNotMatch(x.text, /version \d/);
    // after the change (a token): the instructions and DESIGN.md are read again, the tokens are new
    const [ka, kb, kc] = [kept(a), kept(b), kept(c)]; assert.deepEqual(kb.slice(0, 2), ka.slice(0, 2)); assert.notEqual(kb[2], ka[2]); assert.match(b.messages[0].content[1].text, /#a30000/); assert.match(b.messages[0].content[3].text, /^The draft "Warmer", version 2\./);
    // a request that changed nothing: the next one reads the whole draft
    assert.deepEqual(kc, kb); assert.match(c.messages[0].content[3].text, /The designer asks:\nthe buttons' red$/);
  });
  test('what the site\'s CSS writes goes in the first marked part: only the name, the version and the request come after the last mark', () => { const d = { name: 'Warmer', version: 2, files: FILES };
    const index = '12 design declarations in 2 stylesheets (styles/styles.css 8, blocks/cards/cards.css 4).\nshadow:\n  box-shadow (3, 3 literal): 0 2px 4px #0003 ×3';
    const [a, b] = [askContent(d, 'no shadows', index), askContent({ ...d, version: 3 }, 'clear borders', index)];
    assert.deepEqual(a.map((x) => !!x.cache_control), [true, true, true, false]); assert.match(a[0].text, /^What the site's CSS writes[\s\S]*box-shadow \(3, 3 literal\)[\s\S]*\n\nDESIGN\.md:\n# Warm/);
    assert.equal(a[3].text, 'The draft "Warmer", version 2.\n\nThe designer asks:\nno shadows'); assert.doesNotMatch(a[3].text, /box-shadow/);
    // two requests that differ in their words and the draft's version begin with the very same three parts
    assert.deepEqual(b.slice(0, 3), a.slice(0, 3)); assert.notEqual(b[3].text, a[3].text);
    // without the site's CSS the first part is DESIGN.md alone, as before
    assert.match(askContent(d, 'x')[0].text, /^DESIGN\.md:\n# Warm/); });
  test('the draft as one text says the same, its name and version first', () => { const d = { name: 'Warmer', version: 2, files: FILES, css: { 'styles/styles.css': 'a{}' } }; const one = draftBrief(d); const parts = askContent(d, 'x').map((b) => b.text);
    assert.match(one, /^The draft "Warmer", version 2\.\n\nDESIGN\.md:/); assert.equal(one, [parts[3].split('\n\n')[0], parts[0], parts[1], parts[2]].join('\n\n')); assert.match(parts[2], /Stylesheets the draft adds:\nstyles\/styles\.css:\na\{\}$/); });
});

// ---------- the calls left as they are ----------
describe('calls whose unchanging part is under the model\'s minimum carry no mark', () => {
  test('the router, the candidate match, the suggestions, an action\'s record', async () => { const llm = stub((p) => (/"changes"/.test(systemText(p.system)) ? '{"changes":[{"n":1,"what":"x","why":""}],"ruledOut":[],"prefs":[],"open":""}' : /three short requests/.test(systemText(p.system)) ? '{"suggest":["Make the title bigger","Tighten the cards","Warm the button"]}' : 'stardust')); const ctx = makeCtx({ llm });
    await route(ctx, { text: 'make it bigger', thread: { entries: [] } }); await matchCandidate(ctx, 'the mole idea', [{ id: 'c1', name: 'Mole', rationale: 'under the blanket' }]); await suggestFor(ctx, { part: 'Hero', html: '<h1>x</h1>', page: 'Home' });
    await recordWords(ctx, { action: 'comment', asked: 'make it bigger', changes: [{ what: 'bigger title' }] });
    assert.equal(llm.requests.length, 4); for (const p of llm.requests) { assert.equal(marks(p), 0); assert.equal(typeof p.system, 'string'); assert.ok(p.system.length < 1500, 'short instructions: under 512 tokens'); } });
});
