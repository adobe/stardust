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
// The press (press.js): what a page may take away, start or save only after a real press of the person's, with a clock of the test's own.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createPress, pressAsked, refusalOf, NOT_PRESSED, LOOK_SKIPPED } from '../press.js';
import { actOf, LOOK_WORDS } from '../../server/src/acts.mjs';

const area = (data = {}) => ({ data, async get(k) { return { [k]: structuredClone(data[k]) }; }, async set(v) { Object.assign(data, structuredClone(v)); }, async remove(k) { delete data[k]; } });
let clock; let store; let P;
const remove = (subject) => ({ act: 'remove', subject }); const run = (subject = '') => ({ act: 'run', subject }); const save = { act: 'save', subject: '' };
const look = { act: 'run', subject: '', follows: true }; // (what follows a run by itself: its look at what was made, a review, a repair)
beforeEach(() => { clock = 1e12; store = area(); P = createPress({ storage: store, now: () => clock, digest: async (w) => createHash('sha1').update(w).digest('hex') }); });

test('no press: none of the three', async () => { for (const a of [remove('s:a'), run('x'), run(), save]) assert.equal(await P.admit(1, a), false); });
test('a removal: the draft its control named, once, within ten seconds, in that tab', async () => {
  await P.pressed(1, { rm: 's:a' });
  assert.equal(await P.admit(1, remove('s:b')), false, 'another draft'); assert.equal(await P.admit(2, remove('s:a')), false, 'another tab');
  assert.equal(await P.admit(1, remove('s:a')), true); assert.equal(await P.admit(1, remove('s:a')), false, 'twice');
  await P.pressed(1, { rm: 's:a' }); clock += 11e3; assert.equal(await P.admit(1, remove('s:a')), false, 'too late');
  await P.pressed(1, {}); assert.equal(await P.admit(1, remove('s:a')), false, 'a press on something else'); });
test('one control that takes several away: each of them once', async () => { await P.pressed(1, { rm: 's:a\ns:b' }); assert.equal(await P.admit(1, remove('s:b')), true); assert.equal(await P.admit(1, remove('s:a')), true); assert.equal(await P.admit(1, remove('s:a')), false); });
test('where the controls name no draft (today\'s interface): any press, once', async () => { await P.pressed(1, {}); assert.equal(await P.admit(1, remove('s:a'), { named: false }), true); assert.equal(await P.admit(1, remove('s:a'), { named: false }), false); });
test('a run: one press, one run; what follows by itself carries its words or none, a few times, and ends', async () => {
  await P.pressed(1); assert.equal(await P.admit(1, run('bigger')), true); assert.equal(await P.admit(1, run('something else')), false, 'other words need a press of their own');
  await P.done(1, run('bigger')); clock += 100e3; for (let i = 0; i < 8; i += 1) { assert.equal(await P.admit(1, i % 2 ? run('bigger') : look), true, `after it, ${i}`); await P.done(1, run()); }
  assert.equal(await P.admit(1, look), false, 'the ninth');
  await P.pressed(1); assert.equal(await P.admit(1, run('again')), true); await P.done(1, run()); clock += 121e3; assert.equal(await P.admit(1, run('again')), false, 'the same words, long after'); });
test('a run that is still going keeps what follows it', async () => { await P.pressed(1); await P.admit(1, run('a')); clock += 30 * 60e3; assert.equal(await P.admit(1, look), true); });
test('two runs beside each other, each by its press', async () => { await P.pressed(1); await P.pressed(1); assert.equal(await P.admit(1, run('a')), true); assert.equal(await P.admit(1, run('b')), true); assert.equal(await P.admit(1, run('c')), false); assert.equal(await P.admit(1, run('a')), true); });
test('a request that waits its turn: told at its press, it goes once within the hour; without a press it cannot be told', async () => {
  assert.equal(await P.hold(1, 'later'), false); await P.pressed(1); assert.equal(await P.hold(1, 'later'), true); assert.ok(!JSON.stringify(store.data).includes('later'), 'no words are kept');
  assert.equal(await P.admit(1, run('now')), false, 'its press is spent'); clock += 50 * 60e3; assert.equal(await P.admit(1, run('later')), true);
  await P.pressed(1); await P.hold(1, 'much later'); clock += 61 * 60e3; assert.equal(await P.admit(1, run('much later')), false); });
test('one press that asks for several things: six wait, no more', async () => { await P.pressed(1); const got = []; for (let i = 0; i < 7; i += 1) got.push(await P.hold(1, `thing ${i}`)); assert.deepEqual(got, [true, true, true, true, true, true, false]); });
test('a roll-out: many pages from one press', async () => { await P.pressed(1); const m = { act: 'run', subject: '', many: true }; for (let i = 0; i < 40; i += 1) { assert.equal(await P.admit(1, m), true); await P.done(1, m); } });
test('a save: a press in the last two minutes, and a few cards from it', async () => { await P.pressed(1); clock += 119e3; assert.equal(await P.admit(1, save), true); assert.equal(await P.admit(1, save), true); await P.done(1, save); await P.done(1, save); clock += 61e3; assert.equal(await P.admit(1, save), false); });
test('a tab opened by a press has it too; a closed one forgets', async () => { await P.pressed(1); await P.handOn(1, 2); assert.equal(await P.admit(1, run('x')), false, 'not in the tab it came from'); assert.equal(await P.admit(2, run('x')), true); await P.forget(2); assert.deepEqual(Object.keys(store.data), ['press:1']); });
test('a press and a request that come at once are taken in their order', async () => { const p = P.pressed(1, { rm: 's:a' }); const a = P.admit(1, remove('s:a')); await p; assert.equal(await a, true); });
test('every build asks for the press: one made without the switch refuses a removal, a run and a save that no press came before, and lets each through after one', async () => {
  for (const built of [{ api: 'https://stardust.example' }, {}, { api: 'https://stardust.example', ui: 'switch' }, { ui: 'next' }]) { const asked = pressAsked(built, { ui: built.ui === 'next' ? 'next' : 'off' }); assert.ok(asked, JSON.stringify(built)); }
  const asked = pressAsked({ api: 'https://stardust.example' }, { ui: 'off' }); assert.deepEqual(asked, { named: false });
  for (const a of [remove('t_1'), run('bigger'), save]) assert.equal(await P.admit(1, a, asked), false, `${a.act} with no press`);
  for (const a of [remove('t_1'), run('bigger'), save]) { await P.pressed(1, {}); assert.equal(await P.admit(1, a, asked), true, `${a.act} after a press`); } });
test('only a test build that a program drives goes without a press, and not when a test asks for it', () => {
  assert.equal(pressAsked({ testHosts: 'all' }, { automated: true }), null); assert.ok(pressAsked({ testHosts: 'all' }, { automated: true, strict: true })); assert.ok(pressAsked({ testHosts: 'all' }, {}));
  assert.ok(pressAsked({ api: 'https://stardust.example' }, { automated: true }), 'a build people get, in a browser that says a program drives it'); assert.deepEqual(pressAsked({ ui: 'switch' }, { ui: 'next' }), { named: true }); });
test('a press is for the request it was pressed for: it does not let another through, nor the same twice', async () => {
  const ask = (route, body) => P.admit(1, actOf(route, body)); const W = 'Make the hero calmer';
  await P.pressed(1, {}); assert.equal(await ask('reply', { text: W }), true, 'the request pressed for');
  // (while that run is open: other words, wherever the request puts them, and words that are not text)
  for (const [route, body] of [['reply', { text: 'Other words' }], ['reply', { text: ['Other words'] }], ['variants/make', { text: W, followUp: 'Other words' }], ['variants/make', { text: 0, followUp: 'Other words' }], ['page/new', { text: W, intent: 'Other words', path: '/x' }], ['page/change', { text: { a: 'Other words' } }], ['design/draft/ask', { text: ['Other words'] }]]) assert.equal(await ask(route, body), false, `${route} ${JSON.stringify(body)}`);
  for (let i = 0; i < 12; i += 1) assert.equal(await ask('reply', { text: ['more'] }), false, 'again and again');
  // (the press is spent: once the run and its while are over, the same words wait for a press of their own)
  await P.done(1, actOf('reply', { text: W })); clock += 121e3; assert.equal(await ask('reply', { text: W }), false, 'the same, later');
  await P.pressed(1, { rm: 't_1' }); assert.equal(await P.admit(1, actOf('thread/delete', { threadId: 't_2' })), false, 'another draft than the one pressed'); assert.equal(await P.admit(1, actOf('thread/delete', { threadId: 't_1' })), true); assert.equal(await P.admit(1, actOf('thread/delete', { threadId: 't_1' })), false, 'twice'); });
test('words that are not text are refused with a press too', async () => { await P.pressed(1, {}); assert.equal(await P.admit(1, actOf('reply', { text: ['a list'] })), false); assert.equal(await P.admit(1, actOf('reply', { text: 'as text' })), true); });
test('what follows a run by itself with no words has ten minutes after it, within the same count of eight; the same words again have two', async () => {
  await P.pressed(1); assert.equal(await P.admit(1, run('bigger')), true); await P.done(1, run('bigger'));
  clock += 9 * 60e3; assert.equal(await P.admit(1, run('bigger')), false, 'the same words, nine minutes on'); assert.equal(await P.admit(1, look), true, 'a look, nine minutes on'); await P.done(1, look);
  for (let i = 0; i < 7; i += 1) { clock += 60e3; assert.equal(await P.admit(1, look), true, `the look after it, ${i}`); await P.done(1, look); }
  assert.equal(await P.admit(1, look), false, 'the ninth');
  await P.pressed(1); assert.equal(await P.admit(1, run('again')), true); await P.done(1, run('again')); clock += 10 * 60e3 + 1e3; assert.equal(await P.admit(1, look), false, 'eleven minutes on'); });
test('a look that comes too late is said to be skipped: nothing of the person\'s to press again', () => {
  for (const a of [actOf('reply', { threadId: 't_1', text: LOOK_WORDS, review: { round: 1 } }), actOf('reply', { threadId: 't_1', repair: { entryId: 'e_1' } }), actOf('variants/review', { setId: 'vs_1', review: {} }), actOf('page/review', { threadId: 't_1', review: {} })]) { assert.equal(refusalOf(a), LOOK_SKIPPED); assert.doesNotMatch(refusalOf(a), /press/i); }
  for (const a of [actOf('reply', { threadId: 't_1', text: 'bigger' }), actOf('variants/make', { followUp: 'two' }), actOf('thread/delete', { threadId: 't_1' }), actOf('pages/write', {}), { act: 'save' }]) assert.equal(refusalOf(a), NOT_PRESSED); });
test('words told twice at one press are kept once: the request goes once; told at two presses, twice', async () => {
  await P.pressed(1); assert.equal(await P.hold(1, 'later'), true); assert.equal(await P.hold(1, ' later '), true, 'told again');
  clock += 5 * 60e3; assert.equal(await P.admit(1, run('later')), true); await P.done(1, run('later')); clock += 3 * 60e3; assert.equal(await P.admit(1, run('later')), false, 'a second time');
  await P.pressed(1); await P.hold(1, 'again'); await P.pressed(1); await P.hold(1, 'again'); clock += 5 * 60e3;
  assert.equal(await P.admit(1, run('again')), true); await P.done(1, run('again')); clock += 3 * 60e3; assert.equal(await P.admit(1, run('again')), true, 'the second press\'s'); await P.done(1, run('again')); clock += 3 * 60e3; assert.equal(await P.admit(1, run('again')), false); });
test('the same words again go only with the same beside them; with no words, only a look, a review, a repair and files alone go', async () => {
  const ask = (route, body) => P.admit(1, actOf(route, body)); const W = 'Three of this'; const beside = { context: 'What the person gave', constraints: 'Keep the logo' };
  await P.pressed(1); assert.equal(await ask('variants/make', { followUp: W, ...beside }), true, 'the request pressed for');
  for (const body of [{ followUp: W, ...beside, context: 'Something else' }, { followUp: W, ...beside, constraints: 'Something else' }, { followUp: W }, { followUp: W, ...beside, context: ['a list'] }, { followUp: W, ...beside, constraints: 7 }]) assert.equal(await ask('variants/make', body), false, JSON.stringify(body));
  assert.equal(await ask('variants/make', { followUp: W, ...beside }), true, 'the same again, with the same beside it');
  for (const [route, body] of [['fix', { read: { issues: [] } }], ['design/draft/migrate', { id: 'd_1', path: '/x' }], ['reply', { threadId: 't_1' }], ['reply', { threadId: 't_1', refs: [] }], ['variants/make', {}], ['variants/make', { refs: ['f_1'] }], ['design/draft/ask', { id: 'd_1' }]]) assert.equal(await ask(route, body), false, `${route} with no words`);
  for (const [route, body] of [['reply', { threadId: 't_1', text: LOOK_WORDS, review: { round: 1 } }], ['reply', { threadId: 't_1', repair: { entryId: 'e_1' } }], ['variants/review', { setId: 'vs_1', review: {} }], ['page/review', { threadId: 't_1', review: {} }], ['reply', { threadId: 't_1', refs: ['f_1'] }]]) assert.equal(await ask(route, body), true, route); });
test('a migration pressed for takes its next pages with it, and nothing else that has no words', async () => {
  const ask = (route, body) => P.admit(1, actOf(route, body));
  await P.pressed(1); for (let i = 0; i < 12; i += 1) { assert.equal(await ask('design/draft/migrate', { id: 'd_1', path: `/p${i}` }), true, `page ${i}`); await P.done(1, { act: 'run' }); }
  assert.equal(await ask('fix', { read: {} }), false); assert.equal(await ask('reply', { threadId: 't_1' }), false); });
