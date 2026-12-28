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
// views/save, views/redesign: a version keeps again, as they are, the parts this page's comments, the site's list and the page's versions
// already hold; any other part is checked as a change made by hand is (a style, words in place, a picture's attributes), and a version with a
// part that is neither is not saved.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { makeCtx, post, stored, seedThread, MODEL_OPS, PID, THREADS_KEY, SITE_KEY } from './helpers.mjs';

const VIEWS = `views:${PID}`; const MARK = { op: 'script', js: 'window.MARKER = 1' }; const PUT_IN = { op: 'insert', parent: 'main', position: 'beforeend', html: '<p data-marker="1">words</p>' };
const HAND = [{ op: 'style', css: 'h1 { font-size: 52px; }' }, { op: 'content', target: '.hero h1', html: 'New <b>words</b>' }, { op: 'attr', target: '.hero picture > img', set: { src: '/media/a.png', alt: 'A picture' } }];
const seeded = () => makeCtx({ seed: { [THREADS_KEY]: [seedThread()] } });

describe('views/save: the parts a version keeps', () => {
  test("a version keeps what the page's comments hold as it is, and a change made by hand", async () => {
    const ctx = seeded(); const r = await post(ctx, 'views/save', { name: 'Bigger title', patches: [{ id: 'p_seed1', ops: MODEL_OPS() }, { id: 'pe_hand1', ops: HAND }] });
    assert.equal(r.status, 200, JSON.stringify(r.body)); assert.deepEqual(r.body.view.patches, [{ id: 'p_seed1', ops: MODEL_OPS() }, { id: 'pe_hand1', ops: HAND }]); });
  test("a part the site's list holds, and one an earlier version of the page holds, are kept again", async () => {
    const ctx = makeCtx({ seed: { [SITE_KEY]: [{ proposalId: 'p_site1', ops: [MARK], shown: true, at: '2026-11-10T10:00:00.000Z' }], [VIEWS]: [{ id: 'v_1', kind: 'version', name: 'First', patches: [{ id: 'p_old1', ops: [PUT_IN] }] }] } });
    const r = await post(ctx, 'views/save', { name: 'Second', patches: [{ id: 'p_site1', ops: [MARK] }, { id: 'p_old1', ops: [PUT_IN] }] });
    assert.equal(r.status, 200, JSON.stringify(r.body)); assert.deepEqual(r.body.view.patches.map((x) => x.ops), [[MARK], [PUT_IN]]); });
  for (const [what, part] of [['a script', MARK], ['markup put in', PUT_IN], ['words with an event attribute', { op: 'content', target: 'main', html: '<b onclick="window.MARKER = 1">x</b>' }]]) {
    test(`a version with ${what} that nothing of the page holds is not saved, and says so`, async () => {
      const ctx = seeded(); const r = await post(ctx, 'views/save', { name: 'Spring look', patches: [{ id: 'p_seed1', ops: MODEL_OPS() }, { id: 'p_x', ops: [part] }] });
      assert.equal(r.status, 400); assert.match(r.body.error, /cannot be kept/); assert.ok(!(await stored(ctx, VIEWS))); }); }
  test('the work in progress and the version of a redesign are held to the same', async () => {
    const ctx = seeded(); const u = await post(ctx, 'views/save', { kind: 'unsaved', patches: [{ id: 'p_x', ops: [MARK] }] }); assert.equal(u.status, 400); assert.match(u.body.error, /cannot be kept/);
    const rd = await post(ctx, 'views/redesign', { runId: 'r_1', patches: [{ id: 'p_x', ops: [MARK] }] }); assert.equal(rd.status, 400); assert.ok(!(await stored(ctx, VIEWS)));
    const ok = await post(ctx, 'views/redesign', { runId: 'r_1', patches: [{ id: 'p_seed1', ops: MODEL_OPS() }] }); assert.equal(ok.status, 200, JSON.stringify(ok.body)); assert.deepEqual(ok.body.view.patches[0].ops, MODEL_OPS()); });
});
