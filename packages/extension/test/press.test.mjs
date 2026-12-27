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
import { createPress } from '../press.js';

const area = (data = {}) => ({ data, async get(k) { return { [k]: structuredClone(data[k]) }; }, async set(v) { Object.assign(data, structuredClone(v)); }, async remove(k) { delete data[k]; } });
let clock; let store; let P;
const remove = (subject) => ({ act: 'remove', subject }); const run = (subject = '') => ({ act: 'run', subject }); const save = { act: 'save', subject: '' };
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
  await P.done(1, run('bigger')); clock += 100e3; for (let i = 0; i < 8; i += 1) { assert.equal(await P.admit(1, run(i % 2 ? 'bigger' : '')), true, `after it, ${i}`); await P.done(1, run()); }
  assert.equal(await P.admit(1, run()), false, 'the ninth');
  await P.pressed(1); assert.equal(await P.admit(1, run('again')), true); await P.done(1, run()); clock += 121e3; assert.equal(await P.admit(1, run()), false, 'long after'); });
test('a run that is still going keeps what follows it', async () => { await P.pressed(1); await P.admit(1, run('a')); clock += 30 * 60e3; assert.equal(await P.admit(1, run()), true); });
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
