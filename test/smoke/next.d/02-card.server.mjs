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
// The model's answers for the card's steps, each known by a word of its request that no other file uses.
const reply = (did, note, css) => `<title>The heading</title>\n<note>${note}</note>\n<did>${did}</did>\n<patch>{"ops":[{"op":"style","css":"${css}"}]}</patch>`;
export const LONG = 'The heading is heavier and larger now, with a little more air under it. The words under it keep their size, so the two no longer compete, and nothing else on the page has moved at all today.';
const last = (req) => { const m = (req.messages || []).filter((x) => x.role === 'user').at(-1)?.content; return typeof m === 'string' ? m : (m || []).map((x) => x.text || '').join('\n'); };
const P = '.hero p:first-of-type';
export const answers = [
  (req, how) => {
    if (how !== 'stream') return undefined;
    const s = last(req);
    const k = /Designer now says: [^\n]*?(zz-[a-z]+)/.exec(s)?.[1];
    const again = s.includes('Your first change for this request');
    if (k === 'zz-bolder') return { thinking: 'The heading should carry more weight. A semibold weight and a larger size will do it here.', text: reply('Made the heading bolder', 'It is heavier and larger, the words are the same.', '.hero h1 { font-weight: 600; font-size: 58px; }'), wait: 700 };
    if (k === 'zz-less') return { text: reply('Took the size down', 'A little smaller, still heavier than it was.', '.hero h1 { font-size: 50px; }'), wait: 300 };
    if (k === 'zz-long') return { text: reply('Gave the heading weight', LONG, '.hero h1 { font-weight: 600; }') };
    if (k === 'zz-many') return { text: reply('Calmed the words', 'Smaller, lighter and wider.', `${P} { font-size: 15px; font-weight: 300; letter-spacing: 1px; line-height: 30px; color: rgb(60, 60, 60); padding: 4px; }`) };
    if (k === 'zz-words') return { text: '<title>A question</title>\n<note>It is the second largest heading on the page.</note>' };
    if (k === 'zz-slow') return { thinking: 'It takes a while to read the whole page.', text: reply('Made the words larger', 'Easier to read.', `${P} { font-size: 22px; }`), wait: 2500 };
    if (k === 'zz-hide') return { text: reply('Hid the heading', 'It is not seen any more.', '.hero h1 { height: 0; overflow: hidden; }') };
    if (k === 'zz-repair') return { text: again ? reply('Made the heading larger', 'It is larger.', '.hero h1 { font-size: 64px; }') : reply('Hid the heading', 'It is not seen any more.', '.hero h1 { font-size: 40px; height: 0; overflow: hidden; }') };
    return undefined;
  },
];
