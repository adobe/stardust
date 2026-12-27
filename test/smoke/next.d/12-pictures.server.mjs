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
// The page of 12-pictures.mjs: a block of links between headings, and answers known by a word of the request (zz-pic…) that no other file uses.
const PAGE = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Pictures</title><style>
body{margin:0;font:16px/1.5 system-ui;color:#243047;background:#fff}main>.section{padding:40px 60px}h1{font-size:40px;margin:0 0 16px;width:max-content}h2{font-size:26px;font-weight:300;margin:0 0 8px;width:max-content;color:#61126b}
.quick-links>div{display:grid;grid-template-columns:repeat(4,1fr);gap:20px}.quick-links a{display:block;padding:20px;background:#eef2ff}</style></head><body><header></header><main>
<div class="section"><h1>Pictures of the work</h1><p>A line of words under the heading.</p></div>
<div class="section"><div class="quick-links block" data-block-name="quick-links"><div><div><a href="#a">Book online</a></div><div><a href="#b">Contact us</a></div><div><a href="#c">Schedules</a></div><div><a href="#d">Surcharge</a></div></div></div></div>
<div class="section"><h2 id="one">Explore our range</h2><p>Words between the two.</p><h2 id="two">Book it your way</h2><p>More words.</p></div>
</main><footer></footer></body></html>`;
export const pages = { '/pictures': PAGE };

const last = (req) => { const m = (req.messages || []).filter((x) => x.role === 'user').at(-1)?.content; return typeof m === 'string' ? m : (m || []).map((x) => x.text || '').join('\n'); };
const change = (did, css) => `<title>The part</title>\n<did>${did}</did>\n<note>${did}, nothing else.</note>\n<patch>{"ops":[{"op":"style","css":"${css}"}]}</patch>`;
const COLOUR = { label: 'Colour', selector: '#one', property: 'color', unit: '', min: 0, max: 0, step: 0, why: 'its colour' };
const SIZE = { label: 'Size', selector: '#one', property: 'font-size', unit: 'px', min: 12, max: 96, step: 1, why: 'its size' };
export const answers = [
  (req, how) => {
    const s = last(req);
    const k = (/Designer now says: [^\n]*?(zz-pic[a-z]+)/.exec(s) || /(zz-pic[a-z]+)/.exec(s))?.[1];
    if (!k) return undefined;
    if (how === 'create') return JSON.stringify(req.system || '').includes('hand controls (tuners)') ? JSON.stringify({ tuners: k === 'zz-picone' ? [SIZE, COLOUR] : [] }) : undefined;
    if (k === 'zz-picone') return change('Coloured it', '#one { color: rgb(10, 90, 40); font-size: 30px; }');
    if (k === 'zz-picnext') return change('Darker', '#one { color: rgb(60, 10, 70); }');
    if (k === 'zz-picboth') return change('Both bolder', '#one { font-weight: 700; } #two { font-weight: 500; }');
    return undefined;
  },
];
