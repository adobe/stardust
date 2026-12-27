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
// The table of the three acts (acts.mjs): which route is which act, and what it is about.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { actOf, wordsOf, RUN_ROUTES, REMOVE_ROUTES, SAVE_ROUTES, LOOK_WORDS } from '../src/acts.mjs';
import { readFile } from 'node:fs/promises';
import { MAIN_ROUTES } from '../src/model-usage.mjs';

test('a removal names the draft; the route is read as the server reads it', () => {
  assert.deepEqual(actOf('/api/variants/remove', { setId: 'vs_1', slug: 'bold' }), { act: 'remove', subject: 'vs_1:bold' });
  assert.deepEqual(actOf('thread/delete', { threadId: 't_1' }), { act: 'remove', subject: 't_1' });
  assert.equal(actOf('/api//variants/remove/', { setId: 'a', slug: 'b' }).subject, 'a:b');
  assert.deepEqual(actOf('reset', {}), { act: 'remove', subject: 'reset' }); assert.equal(REMOVE_ROUTES.length, 5); });
test('a run carries its words, whatever the route calls them', () => {
  assert.equal(actOf('reply', { text: ' Bigger ' }).subject, 'Bigger'); assert.equal(actOf('variants/make', { followUp: 'two' }).subject, 'two'); assert.equal(actOf('page/new', { intent: 'a page' }).subject, 'a page');
  assert.equal(actOf('variants/review', { setId: 'x' }).subject, ''); assert.equal(wordsOf(null), '');
  assert.equal(actOf('reply', { text: LOOK_WORDS, review: { round: 1 } }).subject, '', 'Stardust\'s own look at what it made'); assert.equal(actOf('reply', { text: 'my own', review: { round: 1 } }).subject, 'my own'); assert.equal(actOf('reply', { text: LOOK_WORDS }).subject, LOOK_WORDS); });
test('the overlay asks for its look in the same words', async () => { assert.ok((await readFile(new URL('../../overlay/src/overlay.js', import.meta.url), 'utf8')).includes(`'${LOOK_WORDS}'`)); });
test('every main route of the model is a run, but for reading usage data and files given', () => {
  assert.deepEqual([...MAIN_ROUTES].filter((r) => !RUN_ROUTES.includes(r)).sort(), ['findings/attachments', 'optel/issues']); });
test('a save; and what is none of the three', () => { for (const r of SAVE_ROUTES) assert.equal(actOf(r, {}).act, 'save'); for (const r of ['threads', 'analyse', 'variants', 'ask/route', 'constructor', '__proto__']) assert.equal(actOf(r, {}), null); });
