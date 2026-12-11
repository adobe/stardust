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
// The one model client every task calls (ctx.llm): messages.create / messages.stream in the Messages shape, routed by the model's
// provider (models.mjs). The providers come from the environment, each optional; whoever runs the server brings the keys:
//   claude   Claude, from the first of these that has a key:
//              anthropic  the Claude API (ANTHROPIC_API_KEY). A "-fast" model id (claude-opus-5-5-fast) is that model in fast mode
//                         (speed: "fast" on the request). Refusals fall back server-side (fallbacks: "default"); SL_FALLBACKS=off drops it.
//              foundry    Claude in Microsoft Foundry (ANTHROPIC_FOUNDRY_API_KEY + ANTHROPIC_FOUNDRY_RESOURCE), where fast mode is a
//                         deployment of its own: a "-fast" id is sent as it is
//   openai   the Responses API behind the same shape (openai.mjs), OPENAI_API_KEY
// providers says which are up; a call to a model whose provider has no key fails with that message.
import { providerOf } from './models.mjs';
import { openai } from './openai.mjs';

// the Claude API: fast mode is a request parameter, not a model id
const FAST = /^(claude-(?:opus-5-5|fable-5-2|mythos-5-2))-fast$/;
const FALLBACK_BETA = 'server-side-fallback-2026-07-01';
export function anthropicMessages(c, env) {
  const fallbacks = env.SL_FALLBACKS !== 'off';
  const shape = (req) => { const m = FAST.exec(req.model || ''); const r = m ? { ...req, model: m[1], speed: 'fast' } : req;
    return fallbacks ? { ...r, betas: [...(r.betas || []), FALLBACK_BETA], fallbacks: 'default' } : r; };
  const api = () => (fallbacks ? c.beta.messages : c.messages);
  return { create: (req) => api().create(shape(req)), stream: (req) => api().stream(shape(req)) };
}

export const PROVIDERS = {
  async anthropic(env) { if (!env.ANTHROPIC_API_KEY) return null; const { default: Anthropic } = await import('@anthropic-ai/sdk');
    return { provider: 'claude', messages: anthropicMessages(new Anthropic({ apiKey: env.ANTHROPIC_API_KEY, maxRetries: 6 }), env) }; },
  async foundry(env) { if (!env.ANTHROPIC_FOUNDRY_API_KEY) return null; const { default: AnthropicFoundry } = await import('@anthropic-ai/foundry-sdk');
    return { provider: 'claude', messages: new AnthropicFoundry({ apiKey: env.ANTHROPIC_FOUNDRY_API_KEY, resource: env.ANTHROPIC_FOUNDRY_RESOURCE, maxRetries: 6 }).messages }; },
  async openai(env) { const key = env.OPENAI_API_KEY || env.OPENAI_STARDUST_LIVE_API_KEY; return key ? { provider: 'openai', messages: openai(key) } : null; },
};

export async function client(env, { providers: order = Object.keys(PROVIDERS) } = {}) {
  const providers = {}, clients = {};
  for (const via of order) { if (!PROVIDERS[via]) throw new Error(`no provider ${via}`); const p = await PROVIDERS[via](env); if (!p || clients[p.provider]) continue;
    clients[p.provider] = p.messages; providers[p.provider] = { via }; }
  if (!Object.keys(clients).length) return null;
  const pick = (req) => { const p = providerOf(req.model); const c = clients[p]; if (!c) throw new Error(`No ${p} key on this server (${req.model}).`); return c; };
  return { providers, messages: { create: (req) => pick(req).create(req).catch((e) => { throw lost(e, req); }), stream: (req, opts) => steady((r) => pick(r).stream(r), req, opts) } };
}

// A slow network. A request that cannot connect is retried by the SDK (maxRetries 6: about 30 s of waiting); a stream that drops
// is opened again here, up to DROPS times. Before any text the caller never knows (thinking may repeat); after text only a caller
// that can start over (opts.restart) gets a {type:'restart'} event, so it drops the text it kept. finalMessage() is the last attempt's.
const DROPS = 3; const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
const NET = /ECONNRESET|ETIMEDOUT|EPIPE|EAI_AGAIN|ENOTFOUND|ECONNREFUSED|ENETUNREACH|UND_ERR|terminated|other side closed|socket hang up|fetch failed|network/i;
const kinds = (e) => { const n = []; for (let p = e && Object.getPrototypeOf(e); p && p !== Object.prototype; p = Object.getPrototypeOf(p)) n.push(p.constructor.name); return n; };
export const dropped = (e) => kinds(e).includes('APIConnectionError') || /overloaded/i.test(e?.message || '') || NET.test(`${e?.message} ${e?.code} ${e?.cause?.code} ${e?.cause?.message}`);
function lost(e, req) { if (!dropped(e)) return e; console.error(`[llm] ${req.model}: connection lost (${e?.cause?.code || e?.cause?.message || e?.message})`); return Object.assign(new Error('Lost the connection.'), { cause: e }); }
export function steady(open, req, opts = {}) {
  let cur = null;
  const run = async function* () {
    for (let k = 0; ; k += 1) {
      cur = open(req); let text = false;
      try { for await (const e of cur) { if (e.type === 'content_block_delta' && e.delta.type === 'text_delta') text = true; yield e; } return; } catch (e) {
        if (k >= DROPS || !dropped(e) || (text && !opts.restart)) throw lost(e, req);
        console.error(`[llm] ${req.model}: stream dropped (${e?.cause?.code || e?.message}), opening it again (${k + 1} of ${DROPS})`);
        if (text) yield { type: 'restart' }; await sleep(1000 * 2 ** k);
      }
    }
  };
  const it = run();
  return { [Symbol.asyncIterator]: () => it, finalMessage: async () => { for await (const _ of it); return cur.finalMessage(); } };
}

// One line for the start-up log: "claude via foundry, openai"
export const describe = (llm) => Object.entries(llm?.providers || {}).map(([p, v]) => `${p}${v.via !== p ? ` via ${v.via}` : ''}`).join(', ');
