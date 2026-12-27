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
// A page whose parts are named in words, and the model's answers for them: which part was meant, a question answered, an answer that shows something.
export const pages = {
  '/ask-me': `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Ask me</title><style>body{margin:0;font:16px/1.5 system-ui;color:#243047}main>.section{padding:40px 60px}h1{font-size:40px;margin:0 0 16px}h2{font-size:24px}h3{font-size:18px}.cards{display:grid;grid-template-columns:1fr 1fr;gap:20px}.off{display:none}.links a{display:inline-block;margin-right:20px;color:#66a}</style></head><body><header></header><main>
<div class="section"><div class="hero-wrapper"><div class="hero block" data-block-name="hero" data-block-status="loaded"><h1>Where we go</h1><p>Words of the opening.</p></div></div></div>
<div class="section"><div class="links-wrapper"><div class="links block" data-block-name="links" data-block-status="loaded"><a href="/tall?who=me#x">Prices</a><a href="https://elsewhere.example/a">Elsewhere</a></div></div></div>
<div class="section"><div class="cards-wrapper"><div class="cards block" data-block-name="cards" data-block-status="loaded"><div><h3>First range</h3><p>One.</p></div><div><h3>Second range</h3><p>Two.</p></div></div></div></div>
<div class="section off"><h2>Never seen, zz-hidden</h2></div>
<div class="section"><div class="default-content-wrapper"><h2 id="late">Later on</h2><p><img class="pic" alt="A view" width="120" height="80" style="display:block" src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='120' height='80'%3E%3Crect width='120' height='80' fill='%2399b'/%3E%3C/svg%3E"></p><p style="height:900px">Far down.</p></div></div>
</main><footer></footer></body></html>`,
};
const text = (req) => { const m = (req.messages || []).filter((x) => x.role === 'user').at(-1)?.content; return typeof m === 'string' ? m : (m || []).map((x) => x.text || '').join('\n'); };
const system = (req) => (typeof req.system === 'string' ? req.system : (req.system || []).map((x) => x.text || '').join('\n'));
const reply = (did, css, more = '') => `<title>${did}</title>\n<did>${did}</did>\n<note>${did}.</note>\n${more}<patch>{"ops":[{"op":"style","css":"${css}"}]}</patch>`;
export const answers = [
  (req, how) => {
    const t = text(req);
    if (how !== 'create') {
      const at = /Target element \(([^\n]*)\):\n/.exec(t)?.[1];
      if (at && /First range/.test(t) && /bigger/.test(t)) return reply('Made it bigger', `${at} { font-size: 30px; }`);
      if (at && /zz-calm/.test(t.split('zz-calmed')[0]) && !/bigger/.test(t.split('\n').at(-1))) return reply('Made it calmer', `${at} { color: rgb(1, 2, 3); }`);
      if (/zz-shown/.test(t)) return reply('Made it calmer', '.hero h1 { font-weight: 400; }', '<move>{"move":"point","selector":"#late"}</move>\n<move>{"move":"width","width":"phone"}</move>\n<move>{"move":"page","path":"/tall"}</move>\n');
      return undefined;
    }
    const s = system(req);
    if (s.startsWith('A person typed a request about one part of a web page')) return JSON.stringify({ index: -1, others: [], why: '' });
    if (!s.startsWith('You are Stardust, answering a question')) return undefined;
    const q = /The question: (.*)$/s.exec(t)?.[1] || '';
    if (/^where/i.test(q)) return JSON.stringify({ about: 'docs', first: 'Here: in Versions.', text: 'Opened for you.', facts: [], sources: ['g:saving'], show: { move: 'versions' } });
    if (/<b>/.test(q)) return JSON.stringify({ about: 'docs', first: 'An <img src=x onerror=window.t_bad=1> answer.', text: 'Plain.', facts: [], sources: ['zz:none'], show: null });
    if (/other page/.test(q)) return JSON.stringify({ about: 'docs', first: 'Look at the phone.', text: '', facts: [], sources: ['g:reach'], show: { move: 'width', width: 'phone' } });
    return JSON.stringify({ about: 'docs', first: 'Set how far it reaches first.', text: 'It is beside Send.', facts: [], sources: ['g:reach'], show: null });
  },
];
