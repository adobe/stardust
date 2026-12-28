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
import { actOf, wordsOf, WORDS_IN, RUN_ROUTES, REMOVE_ROUTES, SAVE_ROUTES, LOOK_WORDS } from '../src/acts.mjs';
import { makeCtx, post } from './helpers.mjs';
import { readFile } from 'node:fs/promises';
import { MAIN_ROUTES } from '../src/model-usage.mjs';

test('a removal names the draft; the route is read as the server reads it', () => {
  assert.deepEqual(actOf('/api/variants/remove', { setId: 'vs_1', slug: 'bold' }), { act: 'remove', subject: 'vs_1:bold' });
  assert.deepEqual(actOf('thread/delete', { threadId: 't_1' }), { act: 'remove', subject: 't_1' });
  assert.equal(actOf('/api//variants/remove/', { setId: 'a', slug: 'b' }).subject, 'a:b');
  assert.deepEqual(actOf('reset', {}), { act: 'remove', subject: 'reset' }); assert.equal(REMOVE_ROUTES.length, 5); });
test('a run carries its words, in the one field its route reads them from', () => {
  assert.equal(actOf('reply', { text: ' Bigger ' }).subject, 'Bigger'); assert.equal(actOf('variants/make', { followUp: 'two' }).subject, 'two'); assert.equal(actOf('page/new', { intent: 'a page' }).subject, 'a page');
  assert.equal(actOf('page/change', { text: 'shorter' }).subject, 'shorter'); assert.equal(actOf('design/draft/ask', { text: 'warmer' }).subject, 'warmer');
  assert.equal(actOf('variants/review', { setId: 'x' }).subject, ''); assert.equal(wordsOf('reply', null), '');
  assert.equal(actOf('reply', { text: LOOK_WORDS, review: { round: 1 } }).subject, '', 'Stardust\'s own look at what it made'); assert.equal(actOf('reply', { text: 'my own', review: { round: 1 } }).subject, 'my own'); assert.equal(actOf('reply', { text: LOOK_WORDS }).subject, LOOK_WORDS); });
test('words in a field the route does not read are not its words: the field it reads says what was asked', () => {
  assert.equal(actOf('variants/make', { text: 'as pressed', followUp: 'something else' }).subject, 'something else'); assert.equal(actOf('page/new', { text: 'as pressed', intent: 'something else', path: '/x' }).subject, 'something else');
  assert.equal(actOf('reply', { followUp: 'elsewhere', intent: 'elsewhere' }).subject, ''); assert.equal(actOf('variants/review', { text: 'elsewhere', followUp: 'elsewhere' }).subject, '');
  assert.deepEqual(Object.keys(WORDS_IN).sort(), ['design/draft/ask', 'page/change', 'page/new', 'reply', 'variants/make']); for (const r of Object.keys(WORDS_IN)) assert.ok(RUN_ROUTES.includes(r), r); });
test('words that are not text are never read as no words', () => {
  for (const [route, body] of [['reply', { text: ['a list'] }], ['reply', { text: 0 }], ['reply', { text: { a: 1 } }], ['variants/make', { text: 'as pressed', followUp: ['a list'] }], ['variants/make', { followUp: 0 }], ['page/new', { intent: ['a list'], path: '/x' }], ['page/change', { text: { a: 1 } }], ['design/draft/ask', { text: ['a list'] }], ['reply', { text: [LOOK_WORDS], review: { round: 1 } }]]) assert.equal(actOf(route, body).subject, null, `${route} ${JSON.stringify(body)}`);
  assert.equal(actOf('reply', { text: null }).subject, '', 'nothing there'); assert.equal(actOf('reply', {}).subject, ''); });
test('the server takes a run\'s words from that field alone, and refuses words that are not text', async () => {
  const ctx = makeCtx({ env: { SL_ENGINE: 'on' } }); ctx.engine = {};
  for (const [route, body] of [['reply', { threadId: 't_1', text: ['a list'] }], ['reply', { threadId: 't_1', text: 7 }], ['variants/make', { followUp: ['a list'] }], ['variants/make', { followUp: { a: 1 } }], ['page/new', { intent: ['a list'], path: '/x' }], ['page/change', { threadId: 't_1', text: ['a list'] }], ['design/draft/ask', { id: 'd_1', text: ['a list'] }]]) {
    const r = await post(ctx, route, body); assert.equal(r.status, 400, `${route} ${JSON.stringify(body)}`); assert.equal(r.body.error, 'What is asked for is text.', route); }
  // (words under another name are no words to the route)
  assert.equal((await post(ctx, 'variants/make', { text: 'under another name', intent: 'under another name' })).body.error, 'Say what the variants are for.');
  assert.equal((await post(ctx, 'page/new', { text: 'under another name', followUp: 'under another name', path: '/x' })).body.error, 'Say what the page is for.'); });
test('what else of the person\'s goes beside the words of variants, and which requests follow a run by themselves', () => {
  assert.equal(actOf('variants/make', { followUp: 'two', context: ' From the data ', constraints: 'Keep the logo' }).more, '\ncontext: From the data\nconstraints: Keep the logo');
  assert.equal(actOf('variants/make', { followUp: 'two', context: '', constraints: null }).more, undefined); assert.equal(actOf('reply', { text: 'x', context: 'not read there' }).more, undefined);
  assert.notEqual(actOf('variants/make', { followUp: 'two', context: 'a' }).more, actOf('variants/make', { followUp: 'two', constraints: 'a' }).more);
  for (const body of [{ followUp: 'two', context: ['a list'] }, { followUp: 'two', constraints: 3 }, { followUp: 'two', context: { a: 1 } }]) assert.equal(actOf('variants/make', body).subject, null, JSON.stringify(body));
  for (const [route, body] of [['reply', { text: LOOK_WORDS, review: { round: 1 } }], ['reply', { repair: { entryId: 'e_1' } }], ['variants/review', { setId: 'x' }], ['page/review', { threadId: 't_1' }]]) assert.equal(actOf(route, body).follows, true, route);
  for (const [route, body] of [['reply', { text: 'my own', review: { round: 1 } }], ['reply', { text: 'my own', repair: { entryId: 'e_1' } }], ['reply', { refs: ['f_1'] }], ['reply', {}], ['fix', {}], ['design/draft/migrate', { path: '/x' }], ['variants/make', {}], ['variants/make', { followUp: 'two' }]]) assert.equal(actOf(route, body).follows, undefined, `${route} ${JSON.stringify(body)}`);
  assert.equal(actOf('reply', { refs: ['f_1'] }).files, true, 'files alone'); for (const [route, body] of [['reply', { refs: [] }], ['reply', { text: 'x', refs: ['f_1'] }], ['reply', { refs: 'f_1' }], ['variants/make', { refs: ['f_1'] }], ['reply', { refs: ['f_1'], repair: { entryId: 'e_1' } }]]) assert.equal(actOf(route, body).files, undefined, `${route} ${JSON.stringify(body)}`); });
test('the overlay asks for its look in the same words', async () => { assert.ok((await readFile(new URL('../../overlay/src/overlay.js', import.meta.url), 'utf8')).includes(`'${LOOK_WORDS}'`)); });
test('every main route of the model is a run, but for reading usage data and files given', () => {
  assert.deepEqual([...MAIN_ROUTES].filter((r) => !RUN_ROUTES.includes(r)).sort(), ['findings/attachments', 'optel/issues']); });
test('a save; and what is none of the three', () => { for (const r of SAVE_ROUTES) assert.equal(actOf(r, {}).act, 'save'); for (const r of ['threads', 'analyse', 'variants', 'ask/route', 'constructor', '__proto__']) assert.equal(actOf(r, {}), null); });
