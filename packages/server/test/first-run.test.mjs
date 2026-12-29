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
// The first run of someone new: a Node without node:sqlite is named before the server starts, and with no model key the answer is in the thread.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tooOld } from '../../node/server.mjs';
import { makeCtx, post, THREADS_KEY } from './helpers.mjs';

test('a Node without node:sqlite is refused with the version to install; one with it, or a server that keeps nothing in it, is not', () => {
  assert.equal(tooOld({}), null, 'the Node the tests run on');
  for (const builtin of [undefined, () => undefined]) { assert.match(tooOld({}, builtin ?? null), /needs Node 22\.13 or later \(this is v\d+/); assert.match(tooOld({ SL_MEMORY: 'off' }, builtin ?? null), /22\.13/); }
  assert.equal(tooOld({ SL_MEMORY: 'off', SL_ENGINE: 'off' }, () => undefined), null);
});

test('a request with no model key: the reason is kept in the thread under the request, with no change', async () => {
  const ctx = makeCtx({ seed: { [THREADS_KEY]: [{ id: 't_1', selector: 'h1', entries: [{ id: 'e_1', author: 'designer', text: 'Make this title bigger', at: '2026-12-28T10:00:00Z' }] }] } });
  const r = await post(ctx, 'reply', { threadId: 't_1', text: 'Make this title bigger', target: { html: '<h1>Notes</h1>' } });
  const events = []; for await (const ev of r.stream) events.push(ev);
  assert.deepEqual(events.map((e) => e.type), ['result']); assert.equal(events[0].entry.proposal, undefined);
  const [t] = await ctx.store.get(THREADS_KEY); const last = t.entries.at(-1);
  assert.equal(last.author, 'stardust'); assert.equal(last.text, 'This server has no model key, so I can\'t answer. Set ANTHROPIC_API_KEY where it runs, restart it and ask again.');
});
