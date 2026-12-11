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
// The thread's title (its card's header, as AWT's request card): the <title> part of Stardust's answer, the latest one kept.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { parseParts, system } from '../src/llm.mjs';
import { makeCtx, post, seedThread, stored, quiet } from './helpers.mjs';

const stream = (answer) => ({ providers: { claude: { via: 'stub' } }, messages: {
  stream() { return { async* [Symbol.asyncIterator]() { yield { type: 'content_block_delta', delta: { type: 'text_delta', text: answer } }; }, finalMessage: async () => ({ stop_reason: 'end_turn', model: 'stub', usage: {} }) }; },
  async create() { return { content: [{ type: 'text', text: '{"tuners":[],"target":"","changes":[],"ruledOut":[],"prefs":[],"open":""}' }], stop_reason: 'end_turn', usage: {} }; } } });
async function reply(ctx) { return quiet(async () => { const r = await post(ctx, 'reply', { threadId: 't_seed1', text: 'More air around the hero', target: { html: '<h1>Hi</h1>' } }); for await (const _ of r.stream); await r.job; }); }

describe('the thread title', () => {
  test('the system prompt asks for it, first; the parser reads it', () => {
    const sys = JSON.stringify(system({ pageName: 'Home' })); assert.match(sys, /<title>a name for this request/);
    assert.equal(parseParts('<title>Hero banner spacing</title><note>More room.</note>').title, 'Hero banner spacing');
    assert.equal(parseParts('<note>No title.</note>').title, null);
  });
  test("a reply keeps the answer's title on the thread; a later one replaces it; a stray ✦ or full stop goes", async () => {
    const ctx = makeCtx({ seed: { 'threads:u_main_demo_example_aem_page_attend': [seedThread({ proposal: false, tuners: false })] }, llm: stream('<title>✦ Hero banner spacing.</title><note>More room.</note><patch>{"ops":[{"op":"style","css":"h1{margin:0}"}]}</patch>') });
    await reply(ctx); assert.equal((await stored(ctx))[0].title, 'Hero banner spacing');
    ctx.llm = stream('<title>Calmer hero</title><note>Less.</note>'); await reply(ctx); assert.equal((await stored(ctx))[0].title, 'Calmer hero');
    ctx.llm = stream('<note>No title this time.</note>'); await reply(ctx); assert.equal((await stored(ctx))[0].title, 'Calmer hero');
  });
});
