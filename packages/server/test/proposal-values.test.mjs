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
// handle(): proposal/values (the values a change set, as the page measured them, kept on the answer's entry), against an in-memory store.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { makeCtx, post, seedThread, stored, THREADS_KEY, SITE_KEY } from './helpers.mjs';

const seeded = (opts = {}, more = {}) => makeCtx({ seed: { [THREADS_KEY]: [seedThread(opts)], ...(more.seed || {}) }, env: more.env || {} });
const star = (threads) => threads[0].entries.find((e) => e.id === 'e_star1');
// a label and its first value are joined by a no-break space (the card joins two lines of one property by it)
const LINES = ['Weight\u00a0300 → 700', 'Size\u00a040 → 58 px'];
const body = (more = {}) => ({ threadId: 't_seed1', entryId: 'e_star1', proposalId: 'p_seed1', lines: LINES, ...more });
// nothing written, and what is stored is byte for byte what it was
// (a wrong passcode that was tried is counted as an attempt of its caller: the one thing a refusal writes)
const untouched = (ctx, before) => { assert.deepEqual(ctx.store.puts.filter((k) => !k.startsWith('attempts:')), []); assert.equal(ctx.store.raw(THREADS_KEY), before); };

describe('proposal/values', () => {
  test('the lines are kept on the entry and answered with it; nothing else of the entry or the thread changes', async () => {
    const ctx = seeded(); const was = (await stored(ctx))[0]; const r = await post(ctx, 'proposal/values', body()); assert.equal(r.status, 200);
    assert.deepEqual(Object.keys(r.body), ['entry']); assert.deepEqual(r.body.entry.values, LINES); assert.equal(r.body.entry.id, 'e_star1');
    const now = (await stored(ctx))[0]; const { values, ...rest } = star([now]); assert.deepEqual(values, LINES); assert.deepEqual(rest, star([was]), 'the text, the change and the tuners are as they were');
    assert.deepEqual(now.entries[0], was.entries[0]); assert.ok(!('updatedAt' in star([now]))); assert.deepEqual(ctx.store.puts.filter((k) => /^(threads|sitechanges):/.test(k)), [THREADS_KEY], 'one write, the thread\'s'); });
  test('the no-break space between a label and its first value is kept', async () => { const ctx = seeded(); await post(ctx, 'proposal/values', body()); assert.equal(star(await stored(ctx)).values[0].charCodeAt(6), 0xa0); });
  test('12 lines are kept, the 13th is dropped', async () => { const ctx = seeded(); const lines = Array.from({ length: 13 }, (_, i) => `Line\u00a0${i + 1} → ${i + 2}`);
    const r = await post(ctx, 'proposal/values', body({ lines })); assert.equal(r.status, 200); assert.deepEqual(star(await stored(ctx)).values, lines.slice(0, 12)); });
  test('a line is cut at 120 characters', async () => { const ctx = seeded(); await post(ctx, 'proposal/values', body({ lines: [`Words\u00a0${'x'.repeat(300)}`, 'Size\u00a040 → 58 px'] }));
    const v = star(await stored(ctx)).values; assert.equal(v[0].length, 120); assert.equal(v[0], `Words\u00a0${'x'.repeat(114)}`); assert.equal(v[1], 'Size\u00a040 → 58 px'); });
  test('what is not a line of text is left out; a line break inside a line is a space', async () => { const ctx = seeded();
    await post(ctx, 'proposal/values', body({ lines: ['Weight\u00a0300\n→ 700', 7, null, { a: 1 }, '', '   ', ['x']] })); assert.deepEqual(star(await stored(ctx)).values, ['Weight\u00a0300 → 700']); });
  test('measured again: the new lines take the place of the old; an empty list takes them away', async () => { const ctx = seeded(); await post(ctx, 'proposal/values', body());
    await post(ctx, 'proposal/values', body({ lines: ['Weight\u00a0300 → 600'] })); assert.deepEqual(star(await stored(ctx)).values, ['Weight\u00a0300 → 600']);
    const r = await post(ctx, 'proposal/values', body({ lines: [] })); assert.equal(r.status, 200); assert.ok(!('values' in star(await stored(ctx)))); assert.ok(!('values' in r.body.entry)); });
  test('a change at a block\'s reach: the site\'s list is not touched', async () => { const ctx = seeded({ reach: { level: 'block', block: 'ev-hero' } }); const r = await post(ctx, 'proposal/values', body()); assert.equal(r.status, 200);
    assert.equal(await ctx.store.get(SITE_KEY), null); });

  describe('refused, nothing written', () => {
    for (const [what, line] of [['a tag', 'Words\u00a0<b>Hello</b> → Hi'], ['a tag left open', 'Weight\u00a0300 → <img src=x onerror=alert(1)'], ['a closing tag', 'Weight\u00a0300 → 700</span>'], ['a comment', 'Weight\u00a0<!-- 300 → 700']])
      test(`markup in a line (${what}): 400, and the good lines beside it are not kept either`, async () => { const ctx = seeded(); const before = ctx.store.raw(THREADS_KEY);
        const r = await post(ctx, 'proposal/values', body({ lines: ['Size\u00a040 → 58 px', line] })); assert.equal(r.status, 400); assert.ok(r.body.error); untouched(ctx, before); });
    test('a sign that is not markup passes', async () => { const ctx = seeded(); const r = await post(ctx, 'proposal/values', body({ lines: ['Width\u00a0< 600 px → 3 columns', 'Words\u00a0“a < b” → “a > b”'] })); assert.equal(r.status, 200);
      assert.equal(star(await stored(ctx)).values.length, 2); });
    test('an entry of the designer\'s: 404', async () => { const ctx = seeded(); const before = ctx.store.raw(THREADS_KEY); const r = await post(ctx, 'proposal/values', body({ entryId: 'e_des1' })); assert.equal(r.status, 404); untouched(ctx, before); });
    test('an entry of usage data\'s, though it has a change of that id: 404', async () => { const t = seedThread(); t.entries[1].author = 'optel'; const ctx = makeCtx({ seed: { [THREADS_KEY]: [t] } }); const before = ctx.store.raw(THREADS_KEY);
      const r = await post(ctx, 'proposal/values', body()); assert.equal(r.status, 404); untouched(ctx, before); });
    test('a proposal id that is not the entry\'s: 409', async () => { const ctx = seeded(); const before = ctx.store.raw(THREADS_KEY);
      for (const proposalId of ['p_other', '', undefined, null, 7, ['p_seed1']]) { const r = await post(ctx, 'proposal/values', body({ proposalId })); assert.equal(r.status, 409, `proposal id ${JSON.stringify(proposalId)}`); } untouched(ctx, before); });
    test('the id of another entry\'s change: 409', async () => { const t = seedThread(); t.entries.push({ id: 'e_star2', author: 'stardust', text: 'Bolder.', at: '2026-11-10T10:01:00.000Z', proposal: { id: 'p_seed2', ops: [{ op: 'style', css: 'h1{font-weight:700}' }], note: 'Bolder.' } });
      const ctx = makeCtx({ seed: { [THREADS_KEY]: [t] } }); const before = ctx.store.raw(THREADS_KEY); const r = await post(ctx, 'proposal/values', body({ proposalId: 'p_seed2' })); assert.equal(r.status, 409); untouched(ctx, before); });
    test('an answer of Stardust\'s with no change: 409', async () => { const ctx = seeded({ proposal: false }); const before = ctx.store.raw(THREADS_KEY); const r = await post(ctx, 'proposal/values', body()); assert.equal(r.status, 409); untouched(ctx, before); });
    test('no lines in the request: 400', async () => { const ctx = seeded(); const before = ctx.store.raw(THREADS_KEY);
      for (const lines of [undefined, null, 'Weight 300 → 700', { 0: 'x' }]) assert.equal((await post(ctx, 'proposal/values', body({ lines }))).status, 400); untouched(ctx, before); });
    test('no such entry, no such thread: 404', async () => { const ctx = seeded(); const before = ctx.store.raw(THREADS_KEY);
      assert.equal((await post(ctx, 'proposal/values', body({ entryId: 'e_none' }))).status, 404); assert.equal((await post(ctx, 'proposal/values', body({ threadId: 't_none' }))).status, 404); untouched(ctx, before); });
    test('no page: 404', async () => { const ctx = seeded(); const r = await post(ctx, 'proposal/values', body({ url: '' })); assert.equal(r.status, 404); assert.deepEqual(ctx.store.puts, []); });
  });

  describe('the passcode (SL_CODE), as proposal/tune asks it', () => { const env = { SL_CODE: 'demo-2026' };
    test('no code, a wrong code: 401, nothing written', async () => { for (const code of [undefined, 'wrong']) { const ctx = seeded({}, { env }); const before = ctx.store.raw(THREADS_KEY);
      const r = await post(ctx, 'proposal/values', body({ code })); assert.equal(r.status, 401); untouched(ctx, before); } });
    test('the right code passes', async () => { const ctx = seeded({}, { env }); const r = await post(ctx, 'proposal/values', body({ code: 'demo-2026' })); assert.equal(r.status, 200); assert.deepEqual(star(await stored(ctx)).values, LINES); });
    test('the passcode is asked before the thread is looked up', async () => { const ctx = seeded({}, { env }); assert.equal((await post(ctx, 'proposal/values', body({ threadId: 't_none' }))).status, 401); });
  });
});
