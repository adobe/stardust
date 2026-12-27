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
// The model's answers to what is asked of the page while a draft is opened over it: one that takes long, and one that says at which part it was asked.
const text = (req) => { const m = (req.messages || []).filter((x) => x.role === 'user').at(-1)?.content; return typeof m === 'string' ? m : (m || []).map((x) => x.text || '').join('\n'); };
const made = (did, css) => `<title>${did}</title>\n<did>${did}</did>\n<note>${did}.</note>\n<patch>{"ops":[{"op":"style","css":"${css}"}]}</patch>`;
export const answers = [
  (req, how) => {
    if (how === 'create') return undefined;
    const t = text(req);
    if (/zz-dlong/.test(t)) return { text: made('Made it wider apart', 'main h2 { letter-spacing: 3px; }'), wait: 6000 };
    if (/zz-dtwo/.test(t)) return made('Made it wider still', 'main h2 { letter-spacing: 5px; }');
    if (/zz-done/.test(t)) return { text: made('Made it slanted', 'main h2 { font-style: italic; }'), wait: 2500 };
    return undefined;
  },
];
