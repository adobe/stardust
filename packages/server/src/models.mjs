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
// Which model does which task. Three layers: the models the designer may pick (MODELS: who serves it), one entry per agent task
// (TASKS: agent.task → model, effort, tokens, thinking), and the overrides. Every model call reads its settings here and goes through the
// one client (ctx.llm, client.mjs), which routes by the model's provider.
// Switch without code changes with SL_MODELS (env or Worker variable), JSON merged over the defaults, most specific last:
// "*" (every task) → agent ("optel", "stardust", "router") → exact task. A string is a model id.
//   SL_MODELS='{"*":"claude-opus-5-5-fast","stardust.memory":"claude-opus-5-5"}'   every task the designer waits on, in fast mode
//   SL_MODELS='{"stardust.reply":"claude-sonnet-5-5","optel":{"effort":"medium"}}'
// A request may also name the model for the tasks marked pick (the extension's Model option): body.model → ctx.model.
export const OPUS = 'claude-opus-5-5';
export const OPUS_FAST = 'claude-opus-5-5-fast';

// provider: claude | openai · pick: the designer may choose it
export const MODELS = {
  [OPUS_FAST]: { provider: 'claude', pick: true, name: 'Claude Opus 5.5 Fast' },
  [OPUS]: { provider: 'claude', pick: true, name: 'Claude Opus 5.5' },
};
// a model id not in the catalog (SL_MODELS naming another Claude id on the resource) is Claude's
export const providerOf = (id) => MODELS[id]?.provider || 'claude';
// What a model's tokens cost, in dollars per million: input, output, cache reads, cache writes (kept five minutes) and cache writes kept an
// hour, each at its own price; the provider's list prices (fast mode at its premium), for the estimate model-usage.mjs keeps with every
// call. An estimate, not the bill. A deployment sets its own with SL_PRICES (JSON merged over these: { "<model id>": { input, output,
// cacheRead, cacheWrite, cacheWrite1h } }); a model with no price here counts its tokens and costs 0, said in its row.
export const PRICES = {
  'claude-opus-5-5': { input: 4, output: 20, cacheRead: 0.2, cacheWrite: 5, cacheWrite1h: 8 },
  'claude-opus-5-5-fast': { input: 8, output: 40, cacheRead: 0.4, cacheWrite: 10, cacheWrite1h: 16 },
  'claude-sonnet-5-5': { input: 2, output: 10, cacheRead: 0.1, cacheWrite: 2.5, cacheWrite1h: 4 },
  'claude-haiku-5-5': { input: 0.1, output: 0.5, cacheRead: 0.01, cacheWrite: 0.125, cacheWrite1h: 0.2 },
  'claude-fable-5-2': { input: 8, output: 40, cacheRead: 0.2, cacheWrite: 10, cacheWrite1h: 16 },
};
export function pricesFor(env) { const raw = env?.SL_PRICES; if (!raw) return PRICES;
  try { const o = typeof raw === 'string' ? JSON.parse(raw) : raw; const out = { ...PRICES }; for (const [id, v] of Object.entries(o || {})) if (v && typeof v === 'object') out[id] = { ...(PRICES[id] || {}), ...v }; return out; }
  catch { console.error('[models] SL_PRICES is not valid JSON; using the defaults'); return PRICES; } }
// the task a request's params were made for, carried on the request itself (a symbol: copied by a spread, never sent), so the one client
// can say which task each model call was (model-usage.mjs)
export const TASK = Symbol.for('stardust.task');
export const EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'];

// model · effort (low…max) · maxTokens · thinking: stream a summary of the model's thinking to the overlay · pick: the designer may choose the model
export const TASKS = {
  'router': { model: OPUS, effort: 'low', maxTokens: 1000, thinking: false, does: 'picks who answers a thread reply: OpTel or Stardust' },
  'stardust.reply': { model: OPUS, effort: 'medium', maxTokens: 24000, thinking: true, pick: true, does: 'answers in a thread: a note and a DOM patch (also infuses board references)' },
  // maxTokens leaves room for thinking, which Opus 5.5 always does: at 30 the match could end before the id
  'stardust.match': { model: OPUS, effort: 'low', maxTokens: 1000, thinking: false, pick: true, does: 'matches a request to a prepared candidate (id or NONE)' },
  // after a reply (TUNERS.md): a short JSON answer the designer waits on; no thinking, no pick
  'stardust.suggest': { model: OPUS, effort: 'low', maxTokens: 400, thinking: false, does: 'when a comment opens on a part: three short requests that fit that part, as JSON' },
  // act or ask, when code found no part for the words of a request (part.mjs): the page's parts in, one number out; no thinking, no pick
  'stardust.locate': { model: OPUS, effort: 'low', maxTokens: 1000, thinking: false, does: 'finds the part of the page a request typed with nothing selected is about: its number in the page\'s list of parts, as JSON' },
  // a question asked of Stardust (answer.mjs): the guide and what is known of the site in, a short answer with its sources out
  'stardust.answer': { model: OPUS, effort: 'low', maxTokens: 2000, thinking: false, does: 'answers a question about Stardust or about the site from the guide and what is known of the site, naming what it rests on, as JSON' },
  'stardust.tuners': { model: OPUS, effort: 'low', maxTokens: 3000, thinking: false, does: 'after an answer: the handful of properties worth tuning by hand for that request, as JSON (TUNERS.md)' },
  'stardust.fix': { model: OPUS, effort: 'medium', maxTokens: 32000, thinking: true, pick: true, does: '"Fix the page": redesigns the page in its own design, streamed EDS sections' },
  'stardust.fixes': { model: OPUS, effort: 'low', maxTokens: 4000, thinking: false, does: '"Fix the page" list: the fix each issue\'s comment thread settled on' },
  // after the reply's stream: nobody waits for it, so standard speed
  'stardust.memory': { model: OPUS, effort: 'low', maxTokens: 3000, thinking: false, does: 'records what a comment thread decided, for the other threads (memory.mjs)' },
  'stardust.migrate': { model: OPUS, effort: 'medium', maxTokens: 32000, thinking: false, pick: true, does: 'a page migrated to a redesign\'s draft design system: its document rewritten for the draft (blocks replaced or renamed, looks named, content recomposed), as the site\'s authoring format (migrate.mjs)' },
  'stardust.system': { model: OPUS, effort: 'medium', maxTokens: 16000, thinking: false, pick: true, does: 'a request in a redesign project: the changes to its draft design system (tokens, rules, sections, contracts, stylesheets), as JSON (draft.mjs)' },
  'stardust.evidence': { model: OPUS, effort: 'low', maxTokens: 6000, thinking: false, does: 'reads the evidence files a creator attached into findings (quotes and counts), shown before a run to pick from' },
  'stardust.board.read': { model: OPUS, effort: 'low', maxTokens: 3000, thinking: false, does: 'reads a saved board reference (label and qualities), names a saved version, searches the board' },
  'stardust.board.locate': { model: OPUS, effort: 'low', maxTokens: 3000, thinking: false, does: 'finds which live section a gallery shot shows' },
  'optel.answer': { model: OPUS, effort: 'low', maxTokens: 8000, thinking: true, does: 'answers visitor questions with tools over the site\'s data' },
  'optel.issues': { model: OPUS, effort: 'low', maxTokens: 12000, thinking: true, does: 'decides a page\'s issues from its measured numbers' },
  'optel.impact': { model: OPUS, effort: 'low', maxTokens: 4000, thinking: true, does: 'estimates a change\'s effect on visitors from the lessons' },
};

const overrides = (ctx) => { const raw = ctx?.env?.SL_MODELS; if (!raw) return {};
  try { return typeof raw === 'string' ? JSON.parse(raw) : raw; } catch { console.error('[models] SL_MODELS is not valid JSON; using the defaults'); return {}; } };
const asEntry = (v) => (typeof v === 'string' ? { model: v } : v || {});

// The settings a task runs with: defaults, the overrides that apply to it, then the designer's pick where the task allows it.
export function modelFor(ctx, task) {
  const base = TASKS[task]; if (!base) throw new Error(`no model task ${task}`);
  const o = overrides(ctx); const m = [o['*'], o[task.split('.')[0]], o[task]].reduce((a, v) => ({ ...a, ...asEntry(v) }), base);
  if (m.pick && ctx?.model && MODELS[ctx.model]?.pick) m.model = ctx.model;
  // and their effort pick (the extension's Effort option), for the tasks that think: a short, capped task (match) keeps its own
  if (m.pick && m.thinking && EFFORTS.includes(ctx?.effort)) m.effort = ctx.effort;
  return m;
}

// Request params for messages.create / messages.stream: spread them, then add system, messages, tools.
// Room for thinking: at high effort and above Opus 5.5 thinks far more (at xhigh a reply's thinking alone passed 24k tokens and
// the answer never came), so a thinking task's cap grows with its effort. Every such task streams, so a large cap is safe.
const ROOM = { high: 32000, xhigh: 64000, max: 96000 };
export function params(ctx, task) {
  const m = modelFor(ctx, task);
  return { model: m.model, max_tokens: m.thinking ? Math.max(m.maxTokens, ROOM[m.effort] || 0) : m.maxTokens, output_config: { effort: m.effort }, ...(m.thinking ? { thinking: { type: 'adaptive', display: 'summarized' } } : {}), [TASK]: task };
}

// The whole table as it runs now (GET /api/models): each task with its provider and whether this server can call it, the models
// the designer may pick (with a key behind them), and the providers that are up.
export function table(ctx) {
  const providers = ctx?.llm?.providers || {};
  const tasks = Object.fromEntries(Object.keys(TASKS).map((t) => { const m = modelFor(ctx, t); const p = providerOf(m.model);
    return [t, { ...m, provider: p, available: !!providers[p] }]; }));
  const models = Object.fromEntries(Object.entries(MODELS).map(([id, c]) => [id, { ...c, available: !!providers[c.provider] }]));
  return { providers, models, tasks, efforts: EFFORTS };
}
