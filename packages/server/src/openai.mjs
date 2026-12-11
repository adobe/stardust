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
// OpenAI's Responses API behind the Messages shape every task speaks (system text blocks, user content with text, images and
// documents, max_tokens, output_config.effort, thinking, speed): the same messages.create / messages.stream as the Claude client,
// answering Claude-shaped messages and stream events, so no call site knows which provider it talks to. No tools (OpTel's tool
// loop stays on Claude). speed is the service tier (fast, ultrafast). Plain fetch: the API is small and this also runs on Pages.
const URL = 'https://api.openai.com/v1/responses';
const EFFORT = { low: 'low', medium: 'medium', high: 'high', xhigh: 'xhigh', max: 'xhigh' };

export function openai(apiKey) {
  const call = async (req, stream) => {
    const r = await fetch(URL, { method: 'POST', headers: { authorization: `Bearer ${apiKey}`, 'content-type': 'application/json' }, body: JSON.stringify(body(req, stream)) });
    if (!r.ok) { let msg = `${r.status}`; try { const j = await r.json(); msg = j.error?.message || JSON.stringify(j).slice(0, 300); } catch {} throw new Error(`OpenAI ${r.status}: ${msg}`); }
    return r;
  };
  return {
    create: async (req) => message(await (await call(req, false)).json()),
    stream: (req) => { let final = null; let done = null; const res = call(req, true);
      const iterate = async function* () { let text = false, thinking = false, idx = 0;
        for await (const ev of sse(await res)) {
          if (ev.type === 'response.reasoning_summary_text.delta') { if (!thinking) { thinking = true; yield { type: 'content_block_start', index: idx, content_block: { type: 'thinking', thinking: '' } }; } yield { type: 'content_block_delta', index: idx, delta: { type: 'thinking_delta', thinking: ev.delta } }; }
          else if (ev.type === 'response.reasoning_summary_text.done') { if (thinking) { yield { type: 'content_block_stop', index: idx }; idx += 1; thinking = false; } }
          else if (ev.type === 'response.output_text.delta') { if (!text) { text = true; yield { type: 'content_block_start', index: idx, content_block: { type: 'text', text: '' } }; } yield { type: 'content_block_delta', index: idx, delta: { type: 'text_delta', text: ev.delta } }; }
          else if (ev.type === 'response.output_text.done') { if (text) { yield { type: 'content_block_stop', index: idx }; idx += 1; text = false; } }
          else if (ev.type === 'response.completed' || ev.type === 'response.incomplete') { final = message(ev.response); yield { type: 'message_delta', delta: { stop_reason: final.stop_reason }, usage: final.usage }; yield { type: 'message_stop' }; }
          else if (ev.type === 'response.failed') throw new Error(`OpenAI: ${ev.response?.error?.message || 'the response failed'}`);
          else if (ev.type === 'error') throw new Error(`OpenAI: ${ev.message || ev.error?.message || 'stream error'}`);
        } };
      // finalMessage() without iterating first drains the stream itself
      const it = iterate(); const drain = async () => { for await (const _ of it) {} };
      return { [Symbol.asyncIterator]: () => it, finalMessage: () => (done = done || (final ? Promise.resolve(final) : drain().then(() => { if (!final) throw new Error('OpenAI: the stream ended without a response'); return final; }))) }; },
  };
}

// The request, Messages-shaped → Responses-shaped
function body(req, stream) {
  const sys = typeof req.system === 'string' ? req.system : (req.system || []).map((b) => b.text || '').filter(Boolean).join('\n\n');
  const effort = EFFORT[req.output_config?.effort] || 'medium';
  return { model: req.model, instructions: sys || undefined, input: (req.messages || []).map(item), max_output_tokens: req.max_tokens,
    reasoning: { effort, ...(req.thinking ? { summary: 'auto' } : {}) }, ...(req.speed ? { service_tier: req.speed } : {}), store: false, stream };
}
const item = (m) => ({ role: m.role, content: typeof m.content === 'string' ? [{ type: m.role === 'assistant' ? 'output_text' : 'input_text', text: m.content }] : m.content.map((b) => part(b, m.role)).filter(Boolean) });
function part(b, role) {
  if (b.type === 'text') return { type: role === 'assistant' ? 'output_text' : 'input_text', text: b.text };
  if (b.type === 'image') return { type: 'input_image', detail: 'auto', image_url: b.source.type === 'url' ? b.source.url : `data:${b.source.media_type};base64,${b.source.data}` };
  if (b.type === 'document') { if (b.source.type === 'url') return { type: 'input_file', file_url: b.source.url }; if (b.source.media_type === 'text/plain') return { type: 'input_text', text: b.source.data };
    return { type: 'input_file', filename: b.title || 'document.pdf', file_data: `data:${b.source.media_type};base64,${b.source.data}` }; }
  return null;
}

// The response, Responses-shaped → a Messages-shaped message
function message(r) {
  const content = []; let refused = false;
  for (const o of r.output || []) {
    if (o.type === 'reasoning') { const s = (o.summary || []).map((x) => x.text || '').filter(Boolean).join('\n'); if (s) content.push({ type: 'thinking', thinking: s }); }
    else if (o.type === 'message') for (const c of o.content || []) { if (c.type === 'output_text') content.push({ type: 'text', text: c.text }); else if (c.type === 'refusal') { refused = true; content.push({ type: 'text', text: c.refusal || '' }); } }
  }
  const stop = refused ? 'refusal' : r.status === 'incomplete' ? (r.incomplete_details?.reason === 'max_output_tokens' ? 'max_tokens' : 'end_turn') : r.status === 'completed' ? 'end_turn' : r.status;
  const u = r.usage || {};
  return { id: r.id, type: 'message', role: 'assistant', model: r.model, content, stop_reason: stop, stop_sequence: null,
    usage: { input_tokens: u.input_tokens || 0, output_tokens: u.output_tokens || 0, cache_read_input_tokens: u.input_tokens_details?.cached_tokens || 0, reasoning_tokens: u.output_tokens_details?.reasoning_tokens || 0, speed: r.service_tier || 'default' } };
}

// Server-sent events off a fetch body: one JSON object per `data:` line
async function* sse(r) {
  const reader = r.body.getReader(); const dec = new TextDecoder(); let buf = '';
  for (;;) { const { value, done } = await reader.read(); if (done) break; buf += dec.decode(value, { stream: true });
    let i; while ((i = buf.indexOf('\n\n')) >= 0) { const chunk = buf.slice(0, i); buf = buf.slice(i + 2);
      for (const line of chunk.split('\n')) if (line.startsWith('data:')) { const d = line.slice(5).trim(); if (d && d !== '[DONE]') { try { yield JSON.parse(d); } catch {} } } } }
}
