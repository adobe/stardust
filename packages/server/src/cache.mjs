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
// Prompt caching in the single model calls (docs/MODEL-USAGE.md, "What is read from cache"). The provider keeps a request's beginning, up
// to a mark, for five minutes (each read starts the five minutes again), and a later request that begins with the very same bytes reads
// that part at a fraction of the input price instead of paying for it again. So each call is built with what does not change first (the
// instructions, the tools, the design system, the page's own code), a mark where that ends, and what changes after it (the request, the
// thread, the page as it is now). The rules the marks follow:
//   - a request is read in this order: tools, system, messages. A mark on a block keeps everything before it and the block itself;
//   - four marks at most in a request (the provider refuses a fifth): MARKS;
//   - below the model's minimum (512 tokens on the models in models.mjs) nothing is kept, silently: a call whose unchanging part is
//     shorter than that carries no mark (the router, the candidate match, the suggestions, the record of a thread or of an action, the
//     fixes list, the evidence read, the board's reads: their instructions are 100 to 450 tokens and everything after is the request's);
//   - one byte of difference before a mark and nothing after it is read: no date, id or per-request word goes in a marked part.
// The other provider (openai.mjs) reads text and pictures only and ignores the marks; it caches a request's beginning by itself.
export const MARK = { type: 'ephemeral' };
export const MARKS = 4;
// a text block that ends an unchanging part of the request
export const stable = (text) => ({ type: 'text', text: String(text), cache_control: MARK });
// instructions that never change, as the request's system: one block, marked (the tools, read before it, are kept with it)
export const stableSystem = (text) => [stable(text)];
// blocks whose last one ends an unchanging part: the same blocks, the last marked (the list given is left as it is)
export const stableEnd = (blocks) => (blocks.length ? [...blocks.slice(0, -1), { ...blocks.at(-1), cache_control: MARK }] : blocks);
// A conversation that grows (a tool loop): the same messages with the last block of the last one marked, so each turn reads what the turn
// before sent and pays only for what was added. On a copy: the messages kept for the next turn carry no mark, so there is one such mark
// in a request however long the loop.
export function stableTail(messages) {
  if (!messages.length) return messages; const last = messages.at(-1);
  const content = typeof last.content === 'string' ? [stable(last.content)] : stableEnd(last.content);
  return [...messages.slice(0, -1), { ...last, content }];
}
// how many marks a request carries (tools, system, messages): the tests hold every call to MARKS
export function marks(req) { let n = 0; const count = (blocks) => { for (const b of Array.isArray(blocks) ? blocks : []) if (b?.cache_control) n += 1; };
  count(req.tools); count(req.system); for (const m of req.messages || []) count(m.content); return n; }
// a request's instructions as one text, whether they were given as a text or as blocks (what a stub model in a test reads them by)
export const systemText = (system) => (typeof system === 'string' ? system : (Array.isArray(system) ? system : []).map((b) => b?.text || '').join('\n\n'));
