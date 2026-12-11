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
// The requests offered in an empty comment (handlers.mjs `suggest`, llm.mjs suggestFor), with a stub model.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { makeCtx, post, quiet } from './helpers.mjs';

const text = (s) => ({ content: [{ type: 'text', text: s }], model: 'stub', usage: { input_tokens: 1, output_tokens: 1 }, stop_reason: 'end_turn' });
const llm = (answer, seen = []) => ({ messages: { create: async (p) => { seen.push(p); if (answer instanceof Promise) return answer; return text(typeof answer === 'function' ? answer(p) : answer); } } });
const ask = (ctx, body = {}) => quiet(() => post(ctx, 'suggest', { part: 'Tile grid · row 1 of 6', html: '<li><img alt=""><h3>Expand your skills.</h3><p>Learn more.</p></li>', ...body }));
const body = (r) => r.body ?? r;

describe('suggest', () => {
  test('three requests from the model, cleaned: quotes and full stops off, duplicates and markup dropped, at most three', async () => {
    const seen = []; const ctx = makeCtx({ llm: llm('{"suggest":["“Make the title bolder.”","Give the photo more room","give the photo more room","<b>x</b> bad","Let me tune the gaps","A fifth one here"]}', seen) });
    const r = body(await ask(ctx)); assert.deepEqual(r.suggest, ['Make the title bolder', 'Give the photo more room', 'Let me tune the gaps']);
    assert.match(seen[0].messages[0].content, /Expand your skills/); assert.match(seen[0].messages[0].content, /Tile grid · row 1 of 6/); });
  test('prose around the JSON is read; an unreadable answer gives no suggestions, not an error', async () => {
    assert.deepEqual(body(await ask(makeCtx({ llm: llm('Here you go: {"suggest":["Make the cards taller","Soften the corners","Warm up the button"]} hope it helps') }))).suggest.length, 3);
    assert.deepEqual(body(await ask(makeCtx({ llm: llm('no json at all') }))).suggest, []); });
  test('too long, too short or not a string: dropped', async () => {
    assert.deepEqual(body(await ask(makeCtx({ llm: llm(JSON.stringify({ suggest: ['ok', 42, 'x'.repeat(60), 'Make the title bigger'] })) }))).suggest, ['Make the title bigger']); });
  test('a model that does not answer in time gives no suggestions', async () => {
    const ctx = makeCtx({ env: { SL_SUGGEST_MS: '40' }, llm: llm(new Promise(() => {})) }); const t0 = Date.now(); assert.deepEqual(body(await ask(ctx)).suggest, []); assert.ok(Date.now() - t0 < 1500); });
  test('no model: no suggestions; the passcode is asked like for a reply', async () => {
    assert.deepEqual(body(await ask(makeCtx({}))).suggest, []);
    const ctx = makeCtx({ env: { SL_CODE: 'max26' }, llm: llm('{"suggest":["Make the title bigger","b","c"]}') }); const no = await ask(ctx); assert.equal(no.status ?? no.code ?? 401, 401); assert.equal(body(await ask(ctx, { code: 'max26' })).suggest[0], 'Make the title bigger'); });
});
