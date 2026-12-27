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
// proposal/values: what a change did in values, measured by the page and kept on the change's entry.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { makeCtx, post, seedThread, stored, THREADS_KEY } from './helpers.mjs';

const line = (more = {}) => ({ sel: '.ev-hero h1', prop: 'font-size', label: 'font-size', from: '40 px', to: '52 px', ...more });
const body = (more = {}) => ({ threadId: 't_seed1', entryId: 'e_star1', proposalId: 'p_seed1', values: [line()], ...more });
const seeded = (env = {}) => makeCtx({ seed: { [THREADS_KEY]: [seedThread()] }, env }); const star = async (ctx) => (await stored(ctx))[0].entries.find((e) => e.id === 'e_star1');

describe('proposal/values', () => {
  test('kept on the entry with their part and property, nothing else of the entry changed', async () => { const ctx = seeded(); const before = await star(ctx); const r = await post(ctx, 'proposal/values', body()); assert.equal(r.status, 200);
    assert.deepEqual(await star(ctx), { ...before, values: [line()] }); assert.deepEqual(r.body.entry, await star(ctx)); });
  test('12 lines, the 13th dropped; a line\'s words cut at 120 characters; a field that is not known is not kept', async () => { const ctx = seeded(); await post(ctx, 'proposal/values', body({ values: Array.from({ length: 13 }, (_, i) => line({ prop: `p${i}`, to: 'x'.repeat(200), extra: 1 })) }));
    const v = (await star(ctx)).values; assert.equal(v.length, 12); assert.equal(v[0].to.length, 120); assert.deepEqual(Object.keys(v[0]), ['sel', 'prop', 'label', 'from', 'to']); });
  test('a selector is the line\'s name: a long one is kept whole, one over 600 leaves its line out', async () => { const ctx = seeded(); await post(ctx, 'proposal/values', body({ values: [line({ sel: 'a'.repeat(300) }), line({ sel: 'b'.repeat(601) }), line({ sel: 'main > .hero h1' })] })); assert.deepEqual((await star(ctx)).values.map((v) => v.sel.length), [300, 15]); });
  test('an empty list takes them off', async () => { const ctx = seeded(); await post(ctx, 'proposal/values', body()); await post(ctx, 'proposal/values', body({ values: [] })); assert.ok(!('values' in await star(ctx))); });
  for (const [what, more, status] of [['markup', { values: [line({ to: 'x <img src=x onerror=alert(1)>' })] }, 400], ['no list', { values: 'x' }, 400], ['a line that is a string', { values: ['font-size 40'] }, 400], ['an entry of the designer\'s', { entryId: 'e_des1' }, 404], ['a proposal the entry does not hold', { proposalId: 'p_other' }, 404], ['another comment', { threadId: 't_no' }, 404]])
    test(`refused, nothing written: ${what}`, async () => { const ctx = seeded(); const r = await post(ctx, 'proposal/values', body(more)); assert.equal(r.status, status, JSON.stringify(r.body)); assert.deepEqual(ctx.store.puts, []); });
  test('the passcode is asked for', async () => { const r = await post(seeded({ SL_CODE: 'yes' }), 'proposal/values', body()); assert.equal(r.status, 401); });
});
