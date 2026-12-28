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
// The extension as a page meets it, for the files of next.d/ that check what a save does with one: its messages are answered here, the server's
// calls by the server, its own operations by the test (EXT, then extension(x, { confirmWrites: (body) => answer })). Nothing is written.
export const EXT = { globals: { __SL_BRIDGE: true } };

const bridge = () => {
  window.addEventListener('message', async (e) => {
    const m = e.data;
    if (e.source !== window || m?.__sl !== 'req') return;
    const say = (o) => window.postMessage({ __sl: 'res', id: m.id, ...o }, '*');
    // (the extension's options at its GitHub part: a tab of its own there, a count here)
    // (or its window over the page, where the test says what came of it: window.t_connected)
    if (m.github) { window.t_github = (window.t_github || 0) + 1; say({ done: true, ...(m.github === 'here' && window.t_connected !== undefined ? { connected: window.t_connected } : {}) }); return; }
    if (m.op) { say({ done: true, result: await window.t_ext(m.op) }); return; }
    if (!m.url) { say({ done: true, error: 'not here' }); return; }
    try {
      const r = await window.fetch(m.url, m.init);
      if (m.binary) { say({ done: true, error: 'not here' }); return; }
      if (!m.stream || !r.body) { say({ done: true, status: r.status, text: await r.text() }); return; }
      // (a stream is said as it comes, as the extension says it: a test can hold one)
      const from = r.body.pipeThrough(new TextDecoderStream()).getReader();
      let text = '';
      let at = 0;
      for (let c = await from.read(); !c.done; c = await from.read()) {
        text += c.value;
        for (let i = text.indexOf('\n\n', at); i >= 0; i = text.indexOf('\n\n', at)) { const l = text.slice(at, i); at = i + 2; if (l.startsWith('data: ')) say({ ev: l.slice(6) }); }
      }
      say({ done: true, status: r.status, text });
    } catch (x) { say({ done: true, error: String(x.message) }); }
  });
};

// ops: by name, what the extension answers; one it does not know is said as the extension says it. x.ops: what was asked of it, in order
export async function extension(x, ops) {
  x.ops = [];
  await x.ctx.exposeFunction('t_ext', async (op) => {
    x.ops.push(op);
    return ops[op.name] ? ops[op.name](op) : { error: 'No such operation.' };
  });
  await x.ctx.addInitScript(bridge);
}
