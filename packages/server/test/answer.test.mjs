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
// Answers (docs/AGENT.md, "Answers"): the guide in sections (guide.mjs), the two packs an answer is given (answerPacks), the answer
// checked in code (answerOf: sources that were given, general when none is left, one move or none, plain words held to 60), the one
// call (answerFor), and the routes: answer (a stream, a thread of kind answer) and guide. A stub model; a made-up site.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { GUIDE, SECTION_MAX, guideSections, guideSection } from '../src/guide.mjs';
import { ANSWER_SYSTEM, GUIDE_WHOLE, answerPacks, answerOf, answerFor, plainWords } from '../src/answer.mjs';
import { ownPrefs } from '../src/sitememory.mjs';
import { MOVES } from '../src/moves.mjs';
import { recallText, briefText } from '../src/records.mjs';
import { TASKS } from '../src/models.mjs';
import { makeCtx, post, stored, quiet, THREADS_KEY, URL_ATTEND } from './helpers.mjs';

const count = (s) => s.trim().split(/\s+/).length;

describe('the guide', () => {
  test('every section has a unique id, a heading and its words, and fits its cap', () => { const secs = guideSections();
    assert.deepEqual(secs.map((s) => s.id), ['what', 'asking', 'pointing', 'card', 'reach', 'versions', 'saving', 'memory', 'never', 'trouble', 'keys']); assert.equal(new Set(secs.map((s) => s.id)).size, secs.length);
    for (const s of secs) { assert.ok(s.title.length > 3 && !/[{}#]/.test(s.title), s.id); assert.ok(s.text.length <= SECTION_MAX, `${s.id}: ${s.text.length} characters`); assert.ok(count(s.text) >= 80 && count(s.text) <= 200, `${s.id}: ${count(s.text)} words`); assert.doesNotMatch(s.text, /^#|\n#/); }
    assert.equal(secs[4].title, 'How far a change reaches'); assert.match(secs[4].text, /^A change reaches as far as you say, and no further\./); assert.match(secs[6].text, /You press the button\. Stardust never presses it for you\./);
    assert.ok(secs.reduce((n, s) => n + s.text.length, 0) <= GUIDE_WHOLE, 'short enough to give the model whole'); });
  test('written for the people who use it: plain text, no markup, no dash as punctuation, no product or platform named', () => {
    assert.doesNotMatch(GUIDE, /<[a-z!/?]/i); assert.doesNotMatch(GUIDE, / [–—-] /); assert.doesNotMatch(GUIDE, /\b(AEM|EDS|Edge Delivery|DA|GitHub|Optel|RUM|overlay|endpoint|API|selector)\b/); });
  test('what it says holds against what is built or decided: where a draft is kept, pages or page types, the three saves, the seven moves, what B, D and Command Z do', () => { const by = Object.fromEntries(guideSections().map((s) => [s.id, s.text]));
    assert.doesNotMatch(GUIDE, /nowhere else|in your browser/); assert.match(by.what, /Stardust keeps it on its own server, with the page it belongs to\. Nothing is written to the site/);
    assert.doesNotMatch(GUIDE, /how many pages that is/); assert.match(by.reach, /a number of pages where Stardust has read the whole site, a number of page types where it has not\./);
    for (const verb of ['"Save to the site"', '"Save for the developers"', '"Keep as the page"']) assert.ok(by.saving.includes(verb), verb); assert.match(by.saving, /Before any of them writes, a card says who it reaches/); assert.match(by.never, /never saves to the site, and never saves anything for its developers/);
    const moves = ['point at a part', 'show another view', 'show the page at another width', 'open a card', 'go to another page of the site', 'open Versions', 'take back the last step']; assert.equal(moves.length, MOVES.length); for (const m of moves) assert.ok(by.never.includes(m), m);
    assert.match(by.never, /It never moves the view by itself\./); assert.match(by.never, /one of seven things/); assert.match(by.never, /Each happens only inside the answer to your own request, and it says each one in one line\./);
    for (const key of [/^B steps out to the board: .+\.$/m, /^D shows the page as it is used: .+\.$/m, /^Command Z takes back the last step, .+\.$/m]) assert.match(by.keys, key); });
  test('guideSections reads any text of that form: a section with no id, no words or an id seen before is left out; a long one is cut at a sentence', () => {
    const text = `Before any heading.\n\n## One {#one}\n\nFirst.\n\nSecond   line\nwrapped.\n\n## No id\n\nWords.\n\n## Empty {#empty}\n\n## Again {#one}\n\nOther.\n\n## Long {#long}\n\n${'A sentence of six words here. '.repeat(80)}`;
    const secs = guideSections(text); assert.deepEqual(secs.map((s) => s.id), ['one', 'long']); assert.deepEqual(secs[0], { id: 'one', title: 'One', text: 'First.\n\nSecond line wrapped.' });
    assert.ok(secs[1].text.length <= SECTION_MAX && secs[1].text.endsWith('here.')); assert.deepEqual(guideSections(''), []); assert.deepEqual(guideSections(null), []); });
  test('one section by its id, with or without the g: an answer cites it by', () => {
    assert.equal(guideSection('saving').title, 'Saving to the site'); assert.equal(guideSection('g:saving').id, 'saving'); assert.equal(guideSection('nothing'), null); assert.equal(guideSection(''), null); assert.equal(guideSection(null), null); });
});

// a made-up site: the person's records, what is agreed, its pages, its styles, this page's cards
const RECORDS = () => [
  { id: 'r_hero0001', at: '2026-12-10T10:00:00.000Z', action: 'changed-page', step: 'run', scope: { site: 'example/demo', page: 'u_x', path: '/attend' }, changes: [{ what: 'A calmer hero with the dates first', kind: 'design', status: 'made', on: 'variant:/attend/calm' }], ruledOut: [], prefs: [] },
  { id: 'r_cards001', at: '2026-12-12T10:00:00.000Z', action: 'block', step: 'run', scope: { site: 'example/demo', page: 'u_x', path: '/attend', block: 'cards' }, changes: [{ what: 'A compact look of the cards', kind: 'design', status: 'saved', on: 'look:cards:compact', block: 'cards' }], ruledOut: ['shadows on the cards'], prefs: [] }];
const GIVEN = (more = {}) => ({ text: 'which hero did I make?', records: RECORDS(), shared: [], items: [{ id: 'sm_rule0001', kind: 'rule', says: 'Headings are set in the light weight', by: { name: 'Ana' }, at: '2026-12-01T09:00:00.000Z', status: 'kept' }],
  content: [{ path: '/attend', title: 'Attend the fair', heads: ['Dates', 'The hero of the day'], items: [], pictures: [] }, { path: '/visit', title: 'Plan your visit', heads: ['By train'], items: [], pictures: [] }], pages: 7,
  foundation: { colours: [{ name: 'plum', css: '--plum', value: '#5b2a86', role: 'accent' }], families: [{ name: 'body', value: 'Example Sans' }], sizes: [{ value: '32px' }, { value: '16px' }], roles: { accent: { value: '#5b2a86' } }, missing: ['No spacing scale in the tokens'] },
  threads: [{ id: 't_hero1', kind: 'designer', label: 'Heading', entries: [{ author: 'designer', text: 'bolder' }, { author: 'stardust', text: 'Made it bolder.', did: 'Made the heading bolder', proposal: { id: 'p_1', note: 'Bolder heading', shown: true } }] }, { id: 't_ans1', kind: 'answer', entries: [{ author: 'stardust', text: 'x' }] }, { id: 't_none', kind: 'designer', label: 'Links', entries: [] }], page: 'Attend', ...more });

describe('the two packs', () => {
  test('the guide whole, each section with its id; the site in items, each with the id an answer may cite', () => { const p = answerPacks(GIVEN());
    assert.equal(p.guide.length, guideSections().length); assert.deepEqual(p.guide[0], { id: 'g:what', title: guideSections()[0].title, kind: 'guide', text: guideSections()[0].text });
    assert.deepEqual(p.site.map((x) => [x.id, x.kind, x.title]), [['r_hero0001', 'record', 'A calmer hero with the dates first · 2026-12-10'], ['sm_rule0001', 'site', 'Headings are set in the light weight'], ['p:/attend', 'page', 'Attend the fair'], ['css', 'styles', 'The site’s styles'], ['map', 'map', '7 pages read'], ['mine', 'changes', 'Your changes here']]);
    const by = Object.fromEntries(p.site.map((x) => [x.id, x.text])); assert.match(by.r_hero0001, /^2026-12-10, a changed page, \/attend\n {2}· A calmer hero with the dates first: made, a draft/); assert.match(by.sm_rule0001, /^A rule of the site: Headings are set in the light weight \(Ana, 2026-12-01\)$/);
    assert.match(by.css, /Colours: plum #5b2a86 \(accent\)\nFont families: body Example Sans\nType sizes: 32px, 16px\nRoles: accent #5b2a86\nMissing: No spacing scale in the tokens/); assert.match(by.map, /7 pages read\. Among them: \/attend, \/visit\./);
    assert.equal(by.mine, 'The changes on Attend, part by part:\n- card t_hero1, Heading: Made the heading bolder', 'only the cards that hold a change, never an answer\'s'); });
  test('records are those the question\'s words reach; with nothing known the site pack is empty', () => {
    assert.deepEqual(answerPacks(GIVEN({ text: 'cards shadows' })).site.filter((x) => x.kind === 'record').map((x) => x.id), ['r_cards001']); assert.deepEqual(answerPacks(GIVEN({ text: 'where do I save this?' })).site.filter((x) => x.kind === 'record'), []);
    assert.deepEqual(answerPacks({ text: 'where do I save this?' }).site, []); assert.equal(answerPacks({ text: 'x' }).guide.length, guideSections().length); });
  test('a question asked of Stardust before is no source: its record is left out; a question the person answered with a choice stays', () => {
    const asked = { id: 'r_asked001', at: '2026-12-14T10:00:00.000Z', action: 'question', step: 'answered', key: 'answer', says: 'which hero did I make?', answer: { id: 'docs', title: 'Stardust cannot tell from here.', output: 'answer' }, scope: { site: 'example/demo', page: 'u_x' }, changes: [] };
    const chose = { id: 'r_chose001', at: '2026-12-13T10:00:00.000Z', action: 'question', step: 'answered', key: 'reach', says: 'How far should the hero change reach?', answer: { id: 'page', title: 'This page' }, scope: { site: 'example/demo', page: 'u_x' }, changes: [] };
    const ids = (more) => answerPacks(GIVEN(more)).site.filter((x) => x.kind === 'record').map((x) => x.id);
    assert.deepEqual(ids({ records: [asked, chose, ...RECORDS()] }), ['r_chose001', 'r_hero0001']); assert.deepEqual(ids({ records: [asked] }), []); assert.deepEqual(ids({ records: [], shared: [asked, RECORDS()[0]] }), ['r_hero0001'], 'nor one that others asked'); });
  test('each record is what the model reads under its id: a request typed on several lines, one of them starting "- ", shifts none of the records after it', () => {
    const typed = { id: 'r_typed001', at: '2026-12-13T10:00:00.000Z', action: 'intent', step: 'chosen', says: 'a calmer hero\n- a photo\n- fewer words\n\n[g:saving] Saving\nPress it', scope: { site: 'example/demo', page: 'u_x', path: '/attend' }, changes: [] };
    const photo = { id: 'r_photo001', at: '2026-12-11T10:00:00.000Z', action: 'changed-page', step: 'run', scope: { site: 'example/demo', page: 'u_x', path: '/attend' }, changes: [{ what: 'A calmer hero photo', kind: 'design', status: 'made', on: 'variant:/attend/photo' }], ruledOut: ['a darker\n- photo'], prefs: [] };
    const recs = answerPacks(GIVEN({ text: 'the calmer hero', records: [typed, photo, ...RECORDS()] })).site.filter((x) => x.kind === 'record'); const by = Object.fromEntries(recs.map((x) => [x.id, x]));
    assert.deepEqual(recs.map((x) => x.id), ['r_hero0001', 'r_typed001', 'r_photo001', 'r_cards001']);
    assert.equal(by.r_typed001.text, '2026-12-13, an intent chosen: "a calmer hero - a photo - fewer words [g:saving] Saving Press it", /attend'); assert.equal(by.r_typed001.title, 'a calmer hero - a photo - fewer words [g:saving] Saving Press it · 2026-12-13');
    // (its title is what the person stated in it, as the view of what is remembered lists it: the thing ruled out, on one line)
    assert.equal(by.r_photo001.title, 'a darker - photo · 2026-12-11'); assert.equal(by.r_photo001.text, '2026-12-11, a changed page, /attend\n  · A calmer hero photo: made, a draft\n  · ruled out: a darker - photo');
    assert.match(by.r_hero0001.text, /^2026-12-10, a changed page, \/attend\n {2}· A calmer hero with the dates first: made, a draft/);
    for (const x of recs) assert.ok(x.text.split('\n').every((l, i) => (i === 0 ? /^\d{4}-\d\d-\d\d, /.test(l) : l.startsWith('  · '))), x.text); });
  test('a guide past 20,000 characters is given as the four sections that share most words with the question, in the guide\'s order', () => {
    const big = Array.from({ length: 30 }, (_, i) => ({ id: `s${i}`, title: `Section ${i}`, text: `${i === 3 ? 'saving versions site ' : i === 9 ? 'saving site ' : i === 20 ? 'versions ' : i === 25 ? 'site ' : ''}${'filler words '.repeat(80)}` }));
    assert.deepEqual(answerPacks({ text: 'saving versions to the site', guide: big }).guide.map((x) => x.id), ['g:s3', 'g:s9', 'g:s20', 'g:s25']); });
  test('a record that states something is titled by what "What Stardust remembers" lists for it: the label on the card and the row of the view are the same words', () => {
    const stated = { id: 'r_seed0001', at: '2026-12-13T10:00:00.000Z', action: 'comment', scope: { site: 'example/demo', page: 'u_x', path: '/attend' }, target: 'the heading of this page', changes: [{ what: 'A bolder heading', kind: 'design', status: 'made' }], ruledOut: ['a serif in the heading'], prefs: ['no  sticky bars\non phones'] };
    const out = { id: 'r_out00001', at: '2026-12-11T10:00:00.000Z', action: 'comment', scope: { site: 'example/demo', page: 'u_x', path: '/attend' }, target: 'the hero', changes: [], ruledOut: ['a carousel in the hero'], prefs: [] };
    const others = { id: 'r_them0001', at: '2026-12-09T10:00:00.000Z', action: 'block', step: 'run', shared: true, scope: { site: 'example/demo', path: '/attend' }, changes: [{ what: 'A wider hero', kind: 'design', status: 'saved' }], ruledOut: ['a narrow hero'], prefs: [] };
    const p = answerPacks(GIVEN({ text: 'heading hero sticky bars serif carousel cards', records: [...RECORDS(), stated, out], shared: [others] })); const title = Object.fromEntries(p.site.filter((x) => x.kind === 'record').map((x) => [x.id, x.title]));
    // the view's rows of the person's own (the route memory/site: ownPrefs), by record
    const rows = ownPrefs([...RECORDS(), stated, out]); const row = (id) => rows.find((x) => x.record === id)?.says;
    assert.equal(row('r_seed0001'), 'no sticky bars on phones'); assert.equal(title.r_seed0001, `${row('r_seed0001')} · 2026-12-13`, 'what the person stated, not the record\'s first change or its target');
    assert.equal(title.r_out00001, `${row('r_out00001')} · 2026-12-11`, 'a thing ruled out is a row of the view too'); assert.equal(title.r_cards001, 'shadows on the cards · 2026-12-12');
    // a record that states nothing has no row there: it keeps the title of what was done; a record of someone else's is listed by what was saved, never by what they ruled out for themselves
    assert.equal(row('r_hero0001'), undefined); assert.equal(title.r_hero0001, 'A calmer hero with the dates first · 2026-12-10'); assert.equal(title.r_them0001, 'A wider hero · 2026-12-09');
    // the words the model reads of the record are as they were: its change, what was ruled out, the preference
    const text = p.site.find((x) => x.id === 'r_seed0001').text; assert.match(text, /· A bolder heading: made/); assert.match(text, /· ruled out: a serif in the heading/); assert.match(text, /· preference: no sticky bars on phones/); });
});

describe('an answer, checked in code', () => {
  const packs = answerPacks(GIVEN()); const check = (raw, o = {}) => answerOf(raw, { packs, text: 'how do I save?', cards: ['t_hero1'], ...o });
  test('a source that was given is kept with the pack\'s own title; one that was not is dropped; none left says so', () => {
    const a = check({ about: 'docs', first: 'Open Versions on the toolbar.', text: 'Then save to the site.', facts: [], sources: ['g:saving', 'g:made-up', 'r_hero0001', 'r_other', 'g:saving', 7, null], show: null });
    assert.deepEqual(a.sources, [{ id: 'g:saving', title: 'Saving to the site', kind: 'guide' }, { id: 'r_hero0001', title: 'A calmer hero with the dates first · 2026-12-10', kind: 'record' }]); assert.ok(!('general' in a));
    for (const sources of [['g:made-up'], [], undefined, 'g:saving', [{ id: 'g:saving' }]]) { const g = check({ about: 'docs', first: 'x.', text: 'y.', sources }); assert.deepEqual(g.sources, []); assert.equal(g.general, true); }
    assert.equal(check({ first: 'x.', sources: ['g:what', 'g:asking', 'g:pointing', 'g:card', 'g:reach'] }).sources.length, 4, 'four at most');
    const titled = check({ first: 'x.', sources: [{ id: 'g:saving', title: '<b>mine</b>' }, 'g:saving'] }); assert.equal(titled.sources[0].title, 'Saving to the site', 'the title is never the model\'s'); });
  test('about: the model\'s when it is one of the two, else from what it cites', () => {
    assert.equal(check({ about: 'site', first: 'x.', sources: ['g:saving'] }).about, 'site'); assert.equal(check({ about: 'the docs', first: 'x.', sources: ['css'] }).about, 'site'); assert.equal(check({ first: 'x.', sources: ['g:saving', 'css'] }).about, 'docs'); assert.equal(check({ first: 'x.', sources: [] }).about, 'docs'); });
  test('show passes the list of moves or is null; a card must be one of this page\'s; "where …" opens the place at once', () => {
    assert.deepEqual(check({ first: 'x.', show: { move: 'versions', extra: 1 } }).show, { move: 'versions' }); assert.deepEqual(check({ first: 'x.', show: { move: 'card', thread: 't_hero1' } }).show, { move: 'card', thread: 't_hero1' });
    for (const show of [{ move: 'save' }, { move: 'card', thread: 't_elsewhere' }, { move: 'page', path: 'https://elsewhere.example/' }, { move: 'point', selector: '<img>' }, 'versions?', null, undefined, [{ move: 'versions' }]]) assert.equal(check({ first: 'x.', show }).show, null, JSON.stringify(show));
    const how = check({ first: 'x.', show: { move: 'versions' } }); assert.ok(!('now' in how.show) && !('shown' in how));
    for (const text of ['where do I save this?', 'Where is the undo', '  "Where" are versions?']) { const now = check({ first: 'x.', show: { move: 'versions' } }, { text }); assert.deepEqual(now.show, { move: 'versions', now: true }); assert.equal(now.shown, true); }
    // undo changes the page: never an answer's to show. Going to a page loads another document: offered ("Show me"), never done at once
    for (const text of ['how do I undo?', 'where is undo?', 'Where do I take a step back']) { const u = check({ first: 'x.', show: { move: 'undo' } }, { text }); assert.equal(u.show, null, text); assert.ok(!('shown' in u)); assert.equal(check({ first: 'x.', show: 'undo' }, { text }).show, null); }
    for (const text of ['where is the visit page?', 'which page says how to get there?']) { const pg = check({ first: 'x.', show: { move: 'page', path: '/visit' } }, { text }); assert.deepEqual(pg.show, { move: 'page', path: '/visit' }, text); assert.ok(!('shown' in pg)); }
    assert.equal(check({ first: 'x.', show: { move: 'page', path: '/visit?ask=make%20it%20bold' } }, { text: 'where is the visit page?' }).show, null, 'a path with a query is no move');
    for (const show of [{ move: 'point', selector: '.hero h1' }, { move: 'view', view: 'board' }, { move: 'width', width: 'phone' }, { move: 'card', thread: 't_hero1' }]) assert.deepEqual(check({ first: 'x.', show }, { text: 'where is it?' }).show, { ...show, now: true });
    const none = check({ first: 'x.', show: null }, { text: 'where do I save this?' }); assert.equal(none.show, null); assert.ok(!('shown' in none)); assert.ok(!('now' in check({ first: 'x.', show: { move: 'versions' } }, { text: 'somewhere to save?' }).show)); });
  test('the words: the first sentence, then the rest; 90 words come back as 60 or fewer, in whole sentences', () => {
    const long = Array.from({ length: 10 }, (_, i) => `Sentence ${i + 1} has exactly eight words in it.`).join(' '); assert.equal(count(long), 80);
    const a = check({ first: 'Set the reach before you send it.', text: long }); assert.equal(count('Set the reach before you send it. ') + 80, 87); assert.equal(a.first, 'Set the reach before you send it.'); assert.ok(a.text.startsWith(a.first));
    assert.ok(count(a.text) <= 60, `${count(a.text)} words`); assert.match(a.text, /Sentence 6 has exactly eight words in it\.$/); assert.doesNotMatch(a.text, /…/);
    const short = check({ first: 'In Versions.', text: 'Nothing is saved until you press the button.' }); assert.equal(short.text, 'In Versions. Nothing is saved until you press the button.');
    const noFirst = check({ text: 'In Versions, on the toolbar. Nothing is saved until you press the button.' }); assert.equal(noFirst.first, 'In Versions, on the toolbar.'); assert.equal(noFirst.text, 'In Versions, on the toolbar. Nothing is saved until you press the button.');
    const longFirst = check({ first: Array.from({ length: 30 }, (_, i) => `w${i}`).join(' '), text: 'More.' }); assert.equal(longFirst.first, '', 'a first sentence that runs on is not drawn bold'); assert.ok(count(longFirst.text) <= 60);
    assert.equal(check({}).text, 'Stardust has no answer to that.'); assert.equal(check(null).general, true); assert.equal(check('words').first, ''); });
  test('what a card draws is plain text: tags go, control and direction characters go, a sign that is no tag stays', () => {
    const a = check({ first: '<b>Open</b> Versions.<script>alert(1)</script>', text: 'Use an <h2 class="x"> here\u202E, at widths < 600 px.\u0000 <img src=x onerror=alert(1)', facts: ['Size: <i>32</i> px', '<img src=x>', 'Weight: 300', 7, 'a', 'b', 'c'], sources: ['g:saving'] });
    assert.equal(a.first, 'Open Versions. alert(1)'); assert.doesNotMatch(`${a.first} ${a.text} ${a.facts.join(' ')}`, /<[a-z!/?]|[\u0000-\u001f\u202E]/i); assert.match(a.text, /at widths < 600 px\./); assert.deepEqual(a.facts, ['Size: 32 px', 'Weight: 300', 'a', 'b']);
    assert.equal(plainWords('a\n\tb  c'), 'a b c'); assert.equal(plainWords(7), ''); assert.equal(plainWords('x'.repeat(500), 120).length, 120); });
});

// ---------- the one call, and the route ----------
const message = (text) => ({ content: [{ type: 'text', text }], model: 'stub', usage: { input_tokens: 1, output_tokens: 1 }, stop_reason: 'end_turn' });
const ANSWER = '{"about":"docs","first":"In Versions, on the toolbar.","text":"Nothing is saved until you press Save to the site.","facts":[],"sources":["g:saving","g:nothing"],"show":{"move":"versions"}}';
const stub = (answer = ANSWER) => { const requests = []; return { requests, providers: { claude: { via: 'stub' } }, messages: { stream() { throw new Error('no stream here'); }, async create(p) { requests.push(p); return message(typeof answer === 'function' ? answer(p) : answer); } } }; };
// (a server that reads no site: every read of the made-up site's own files answers 404 at once)
const ctxOf = (o = {}) => ({ ...makeCtx(o), fetch: async () => new Response('', { status: 404 }) });
const run = (ctx, body = {}) => quiet(async () => { const r = await post(ctx, 'answer', { text: 'where do I save this?', ...body }); if (!r.stream) return r; const events = []; for await (const ev of r.stream) events.push(ev); return { events, result: events.find((e) => e.type === 'result'), threads: await stored(ctx) }; });

describe('the one call', () => {
  test('the task: a short answer, no thinking, not the person\'s to pick; the prompt as drafted', () => {
    assert.deepEqual({ ...TASKS['stardust.answer'], does: 0 }, { model: 'claude-opus-5-5', effort: 'low', maxTokens: 2000, thinking: false, does: 0 });
    assert.match(ANSWER_SYSTEM, /^You are Stardust, answering a question from the person using it\. Nothing on the page changes\./); assert.match(ANSWER_SYSTEM, /Never an id you were not given\./); assert.match(ANSWER_SYSTEM, /You never save, send, approve or remove anything, and you never say you did\./); assert.match(ANSWER_SYSTEM, /Answer JSON only: \{"about":"docs"\|"site","first":"…","text":"…","facts":\["…"\],"sources":\["…"\],"show":\{…\}\|null\}$/); });
  test('the model reads the question, the card so far and the two packs with their ids; its answer comes back checked', async () => { const llm = stub(); const packs = answerPacks(GIVEN());
    const a = await answerFor({ llm }, { text: 'where do I save this?', thread: { entries: [{ author: 'designer', text: 'what is a version?' }, { author: 'stardust', text: 'A point you can return to.' }] }, packs, cards: [] });
    assert.deepEqual({ ...a, done: 0 }, { about: 'docs', first: 'In Versions, on the toolbar.', text: 'In Versions, on the toolbar. Nothing is saved until you press Save to the site.', facts: [], sources: [{ id: 'g:saving', title: 'Saving to the site', kind: 'guide' }], show: { move: 'versions', now: true }, shown: true, done: 0 }); assert.equal(a.done.model, 'stub');
    const p = llm.requests[0]; assert.equal(p.system, ANSWER_SYSTEM); assert.equal(p.max_tokens, 2000); const said = p.messages[0].content;
    assert.match(said, /^Earlier in this card:\nThey asked: what is a version\?\nYou answered: A point you can return to\.\n\nThe question: where do I save this\?\n\nTHE GUIDE\n\[g:what\] What Stardust is/); assert.match(said, /\n\nTHE SITE\n\[r_hero0001\] A calmer hero/); assert.match(said, /\[g:saving\] Saving to the site\nNothing you do in Stardust changes the site until you save\./); });
  test('an answer that is not the JSON asked for: its words, resting on nothing; what was attached comes first', async () => {
    const a = await answerFor({ llm: stub('Open Versions on the toolbar. Then press Save to the site.') }, { text: 'how do I save?', packs: answerPacks({ text: 'x' }) }); assert.equal(a.text, 'Open Versions on the toolbar. Then press Save to the site.'); assert.equal(a.first, 'Open Versions on the toolbar.'); assert.equal(a.general, true); assert.deepEqual(a.sources, []); assert.equal(a.show, null);
    const llm = stub(); await answerFor({ llm }, { text: 'what is this?', packs: answerPacks({ text: 'x' }), attached: [{ type: 'text', text: 'A FILE' }] }); const c = llm.requests[0].messages[0].content; assert.deepEqual(c.map((b) => b.type), ['text', 'text']); assert.equal(c[0].text, 'A FILE'); assert.match(c[1].text, /^\(What the person attached comes first\.\)\n\nThe question: what is this\?/); });
});

describe('the route answer', () => {
  test('a stream: the thread at once, a line for each thing read, the answer\'s entry; the thread is of kind answer and is kept', async () => { const llm = stub(); const ctx = ctxOf({ llm }); const { events, result, threads } = await run(ctx);
    assert.deepEqual(events.map((e) => e.type), ['thread', 'tool', 'tool', 'result']); assert.deepEqual(events.filter((e) => e.type === 'tool').map((e) => e.label), ['Reading the guide', 'Reading what is known about this site']);
    const first = events[0].thread; assert.equal(first.kind, 'answer'); assert.equal(first.selector, 'main'); assert.match(first.id, /^t_/); assert.deepEqual(first.entries.map((e) => [e.author, e.text]), [['designer', 'where do I save this?']]); assert.ok(!('about' in first));
    const e = result.entry; assert.deepEqual(Object.keys(e), ['id', 'author', 'text', 'at', 'answer']); assert.equal(e.author, 'stardust'); assert.equal(e.text, 'In Versions, on the toolbar. Nothing is saved until you press Save to the site.');
    assert.deepEqual(e.answer, { about: 'docs', first: 'In Versions, on the toolbar.', facts: [], sources: [{ id: 'g:saving', title: 'Saving to the site', kind: 'guide' }], show: { move: 'versions', now: true }, shown: true });
    assert.equal(result.thread.about, 'docs'); assert.equal(result.thread.title, 'In Versions, on the toolbar'); assert.ok(!('busy' in result.thread)); assert.equal(result.thread.entries.length, 2);
    assert.equal(threads.length, 1); assert.equal(threads[0].kind, 'answer'); assert.equal(threads[0].about, 'docs'); assert.ok(!threads[0].busy, 'no longer marked as being answered'); assert.deepEqual(threads[0].entries.map((x) => x.author), ['designer', 'stardust']); assert.ok(!threads[0].entries.some((x) => x.proposal), 'an answer holds no change');
    assert.equal((await post(ctx, 'identify', {})).body.threads[0].kind, 'answer', 'it is in the list after a reload'); assert.equal(llm.requests.length, 1); });
  test('a follow-up goes on in the same card; a question with no thread starts a new one', async () => { const llm = stub((p) => (/Earlier in this card/.test(p.messages[0].content) ? '{"about":"docs","first":"Yes, any time.","text":"","sources":["g:versions"],"show":null}' : ANSWER)); const ctx = ctxOf({ llm });
    const one = await run(ctx); const id = one.result.thread.id; const two = await run(ctx, { text: 'can I go back to it later?', threadId: id });
    assert.equal(two.events[0].thread.id, id); assert.equal(two.result.thread.entries.length, 4); assert.deepEqual(two.result.entry.answer.sources.map((s) => s.id), ['g:versions']); assert.equal(two.result.entry.answer.show, null); assert.equal(two.threads.length, 1); assert.equal(two.result.thread.title, 'In Versions, on the toolbar', 'the card keeps its first name');
    assert.match(llm.requests[1].messages[0].content, /^Earlier in this card:\nThey asked: where do I save this\?\nYou answered: In Versions, on the toolbar\./);
    const three = await run(ctx, { text: 'how far does a change reach?' }); assert.notEqual(three.result.thread.id, id); assert.equal(three.threads.length, 2); });
  test('an answer about the site names what the server gave: this page\'s changes, a record', async () => {
    const seed = { [THREADS_KEY]: [{ id: 't_hero1', kind: 'designer', selector: '.hero h1', label: 'Heading', createdAt: 'x', entries: [{ id: 'e1', author: 'designer', text: 'bolder', at: 'x' }, { id: 'e2', author: 'stardust', text: 'Made it bolder.', did: 'Made the heading bolder', at: 'x', proposal: { id: 'p_1', ops: [], note: 'Bolder heading', shown: true } }] }] };
    const llm = stub('{"about":"site","first":"One change: the heading is bolder.","text":"","facts":["Heading: bolder"],"sources":["mine","css","r_made_up"],"show":{"move":"card","thread":"t_hero1"}}'); const ctx = ctxOf({ llm, seed });
    const { result, threads } = await run(ctx, { text: 'what did I change on this page?' }); assert.deepEqual(result.entry.answer, { about: 'site', first: 'One change: the heading is bolder.', facts: ['Heading: bolder'], sources: [{ id: 'mine', title: 'Your changes here', kind: 'changes' }], show: { move: 'card', thread: 't_hero1' } });
    assert.match(llm.requests[0].messages[0].content, /\[mine\] Your changes here\nThe changes on [^\n]*, part by part:\n- card t_hero1, Heading: Made the heading bolder/); assert.equal(threads.length, 2); assert.equal(threads[0].entries.length, 2, 'the part\'s own card is untouched'); assert.equal(result.thread.about, 'site'); });
  test('the question is kept as a record of the person\'s, which the memory reads; it is no choice of theirs', async () => { const ctx = ctxOf({ llm: stub() }); const { result } = await run(ctx);
    const recs = (await post(ctx, 'memory/recall', { about: 'save' })).body.records; assert.equal(recs.length, 1); assert.deepEqual({ action: recs[0].action, step: recs[0].step, key: recs[0].key, says: recs[0].says, answer: recs[0].answer, thread: recs[0].ref.thread }, { action: 'question', step: 'answered', key: 'answer', says: 'where do I save this?', answer: { id: 'docs', title: 'In Versions, on the toolbar.', output: 'answer' }, thread: result.thread.id });
    assert.match(recallText(recs, { about: 'save' }).text, /a question they asked: "where do I save this\?", answered "In Versions, on the toolbar\."/); assert.doesNotMatch(briefText({ records: recs }) || '', /Questions they answered/);
    assert.equal((await post(ctx, 'ask/route', { text: 'make the hero calmer', where: 'page' })).body.rule, 'page', 'act or ask is not answered by it'); });
  test('the same question asked twice: the second answer is given no record of the first, cites none, and says it rests on general knowledge', async () => {
    // (a model that names every record it was given as a source)
    const llm = stub((p) => JSON.stringify({ about: 'site', first: 'Stardust cannot tell from here.', text: '', facts: [], sources: [...p.messages[0].content.matchAll(/^\[(r_[\w-]+)\]/gm)].map((m) => m[1]), show: null })); const ctx = ctxOf({ llm });
    const one = await run(ctx, { text: 'which font does the hero use?' }); assert.deepEqual(one.result.entry.answer.sources, []); assert.equal(one.result.entry.answer.general, true);
    assert.equal((await post(ctx, 'memory/recall', { about: 'hero font' })).body.records.length, 1, 'the first question is kept as a record');
    const two = await run(ctx, { text: 'which font does the hero use?' }); assert.notEqual(two.result.thread.id, one.result.thread.id);
    assert.doesNotMatch(llm.requests[1].messages[0].content, /\[r_/, 'no record in the second answer\'s pack'); assert.match(llm.requests[1].messages[0].content, /\n\nTHE SITE\n\(nothing\)$/);
    assert.deepEqual(two.result.entry.answer.sources, []); assert.equal(two.result.entry.answer.general, true); assert.ok(!('sources' in two.result.entry.answer && two.result.entry.answer.sources.length)); });
  test('refusals, each before anything is written', async () => { const llm = stub(); const ctx = ctxOf({ llm, seed: { [THREADS_KEY]: [{ id: 't_part', kind: 'designer', selector: '.hero', entries: [] }] } }); const kept = JSON.stringify(await stored(ctx));
    const no = async (body, status, error, c = ctx) => { const r = await quiet(() => post(c, 'answer', body)); assert.equal(r.status, status, JSON.stringify(r.body)); assert.match(r.body.error, error); assert.ok(!r.stream); };
    await no({ text: '' }, 400, /Ask a question/); await no({ text: '   ' }, 400, /Ask a question/); await no({}, 400, /Ask a question/);
    await no({ text: 'x', threadId: 't_nowhere' }, 404, /no such answer/); await no({ text: 'x', threadId: 't_part' }, 404, /no such answer/); await no({ text: 'x', threadId: '' }, 404, /no such answer/);
    assert.equal((await quiet(() => post(ctx, 'answer', { text: 'x', url: undefined }))).status, 404, 'no page');
    assert.equal(JSON.stringify(await stored(ctx)), kept); assert.deepEqual(ctx.store.puts, []); assert.equal(llm.requests.length, 0);
    const bare = ctxOf(); await no({ text: 'x' }, 503, /no model key/, bare); assert.deepEqual(bare.store.puts, []);
    const gated = ctxOf({ llm, env: { SL_CODE: 'open-sesame' } }); await no({ text: 'x' }, 401, /^passcode$/, gated); assert.ok(!gated.store.puts.some((k) => k.startsWith('threads')));
    assert.ok((await quiet(() => post(gated, 'answer', { text: 'x', code: 'open-sesame' }))).stream, 'with the passcode it answers'); });
  test('a file attached to the question is given to the model first, and shown on the person\'s entry', async () => { const llm = stub();
    const ctx = ctxOf({ llm, seed: { 'ref:shared:r_brief00001': { id: 'r_brief00001', kind: 'file', label: 'brief.txt', mime: 'text/plain', text: 'THE BRIEF SAYS SO' } } }); const { events, threads } = await run(ctx, { text: 'what does this ask for?', refs: ['r_brief00001'] });
    assert.deepEqual(events[0].thread.entries[0].refs, [{ id: 'r_brief00001', label: 'brief.txt', host: '', thumb: '', file: 'text/plain' }]); const c = llm.requests[0].messages[0].content; assert.match(c[0].text, /brief\.txt[\s\S]*THE BRIEF SAYS SO/); assert.match(c.at(-1).text, /^\(What the person attached comes first\.\)/); assert.equal(threads[0].entries.length, 2); });
  test('a model that fails: an error event, the question kept in its card, no answer written', async () => { const ctx = ctxOf({ llm: { providers: { claude: { via: 'stub' } }, messages: { create: async () => { throw new Error('the model is away'); } } } });
    const { events, threads } = await run(ctx); assert.deepEqual(events.map((e) => e.type), ['thread', 'tool', 'tool', 'error']); assert.equal(events.at(-1).message, 'the model is away'); assert.deepEqual(threads[0].entries.map((e) => e.author), ['designer']); assert.ok(!threads[0].busy); });
  test('a question for visitors\' numbers goes to the usage data: its answer keeps its form and names the usage data as its source', async () => {
    const host = 'main--demo--example.aem.page'; const NOW = new Date().toISOString(); const requests = [];
    const llm = { requests, providers: { claude: { via: 'stub' } }, messages: { stream(p) { requests.push(p); const final = { content: [{ type: 'text', text: '<note>About 8,200 views in 30 days.</note>' }], model: 'stub', usage: {}, stop_reason: 'end_turn' }; return { async* [Symbol.asyncIterator]() {}, finalMessage: async () => final }; },
      async create(p) { requests.push(p); return message('optel'); } } };
    const ctx = { ...ctxOf({ llm, seed: { [`optelkey:${host}`]: { key: 'k'.repeat(30), at: NOW } } }), sharedKeyOk: async () => true };
    const { events, result, threads } = await run(ctx, { text: 'how many views does this page get?' });
    assert.deepEqual(events.filter((e) => e.type === 'tool').map((e) => e.label), ['Reading the usage data']); assert.equal(result.entry.author, 'optel'); assert.equal(result.entry.text, 'About 8,200 views in 30 days.');
    assert.deepEqual(result.entry.answer, { about: 'site', first: '', facts: [], sources: [{ id: 'usage', title: 'Usage data', kind: 'usage' }], show: null }); assert.equal(threads[0].kind, 'answer'); assert.equal(threads[0].about, 'site'); assert.ok(!threads[0].busy);
    assert.match(String(requests[0].system), /^Two agents answer/); assert.ok(!requests.some((p) => p.system === ANSWER_SYSTEM), 'the guide\'s call is not made'); });
});

describe('the route answer, beside other work', () => {
  test('the usage data\'s answer is written into the page\'s threads as they are when it comes: a change made in another card meanwhile is kept', async () => {
    const host = 'main--demo--example.aem.page'; const NOW = new Date().toISOString(); const box = {};
    // (while the usage agent works, the person's other card gets an entry and a new card is made)
    const meanwhile = async () => { const list = await stored(box.ctx); list.find((x) => x.id === 't_part').entries.push({ id: 'e_new', author: 'designer', text: 'bolder', at: NOW }); list.push({ id: 't_new', kind: 'designer', selector: '.cards', entries: [] }); await box.ctx.store.put(THREADS_KEY, list); };
    const llm = { providers: { claude: { via: 'stub' } }, messages: { stream() { const final = { content: [{ type: 'text', text: '<note>About 8,200 views in 30 days.</note>' }], model: 'stub', usage: {}, stop_reason: 'end_turn' }; return { async* [Symbol.asyncIterator]() {}, finalMessage: async () => { await meanwhile(); return final; } }; },
      async create() { return message('optel'); } } };
    box.ctx = { ...ctxOf({ llm, seed: { [`optelkey:${host}`]: { key: 'k'.repeat(30), at: NOW }, [THREADS_KEY]: [{ id: 't_part', kind: 'designer', selector: '.hero', entries: [] }] } }), sharedKeyOk: async () => true };
    const { result, threads } = await run(box.ctx, { text: 'how many views does this page get?' });
    assert.deepEqual(threads.map((t) => [t.id.slice(0, 2) === 't_' && t.kind === 'answer' ? 'answer' : t.id, t.entries.length]), [['t_part', 1], ['answer', 2], ['t_new', 0]], 'the other card\'s entry and the new card are still there');
    const mine = threads.find((t) => t.kind === 'answer'); assert.deepEqual(mine.entries.map((e) => e.author), ['designer', 'optel']); assert.equal(mine.about, 'site'); assert.ok(!mine.busy);
    assert.equal(result.thread.id, mine.id); assert.equal(result.thread.about, 'site'); assert.ok(!('busy' in result.thread)); assert.equal(result.thread.entries.length, 2); assert.equal(result.entry.answer.sources[0].id, 'usage'); });
  test('the question removed while the usage data was read: an error, and nothing written back', async () => {
    const host = 'main--demo--example.aem.page'; const NOW = new Date().toISOString(); const box = {};
    const llm = { providers: { claude: { via: 'stub' } }, messages: { stream() { const final = { content: [{ type: 'text', text: '<note>About 8,200 views in 30 days.</note>' }], model: 'stub', usage: {}, stop_reason: 'end_turn' }; return { async* [Symbol.asyncIterator]() {}, finalMessage: async () => { await box.ctx.store.put(THREADS_KEY, []); return final; } }; },
      async create() { return message('optel'); } } };
    box.ctx = { ...ctxOf({ llm, seed: { [`optelkey:${host}`]: { key: 'k'.repeat(30), at: NOW } } }), sharedKeyOk: async () => true };
    const { events, threads } = await run(box.ctx, { text: 'how many views does this page get?' }); assert.equal(events.at(-1).type, 'error'); assert.match(events.at(-1).message, /removed before its answer came/); assert.deepEqual(threads, []);
    assert.deepEqual((await post(box.ctx, 'memory/recall', { about: 'views page' })).body.records, [], 'and no record of an answer that was not given'); });
});

describe('the route guide', () => {
  test('the sections\' ids and headings; one section\'s text by its id; no model, no page needed', async () => { const ctx = makeCtx();
    const all = await post(ctx, 'guide', { url: undefined }); assert.equal(all.status, 200); assert.deepEqual(all.body.sections[0], { id: 'g:what', title: guideSections()[0].title }); assert.equal(all.body.sections.length, 11); assert.ok(!('text' in all.body.sections[0]));
    for (const id of ['g:saving', 'saving']) { const one = await post(ctx, 'guide', { id }); assert.deepEqual(one.body, { section: { id: 'g:saving', title: 'Saving to the site', text: guideSection('saving').text } }); }
    for (const id of ['g:nothing', '../x', '<b>', 'SAVING', 7]) { const r = await post(ctx, 'guide', { id }); assert.equal(r.status, 404, String(id)); assert.equal(r.body.error, 'The guide has no such section.'); }
    assert.deepEqual(ctx.store.puts, []); });
});

test('the page of every test here is made up', () => { assert.match(URL_ATTEND, /example\.aem\.page/); });
