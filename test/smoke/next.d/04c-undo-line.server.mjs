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
// The page of the steps on what the hand does (04c to 04f): words of several kinds, two pictures, a box that holds others. Its answers are known by
// a word of the request (zz-u…) that no other file uses; the sliders of each come with its answer.
const pic = (c, w = 320, h = 200) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="100%" height="100%" fill="${c}"/></svg>`)}`;
export const HAND = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>By hand</title><style>
:root{--space-l:48px;--ink:#243047}body{margin:0;font:16px/1.5 system-ui;color:#243047;background:#fffdf8}main>.section{padding:40px 60px}
h1{font-size:40px;font-weight:400;line-height:1.2;margin:0 0 16px}h2{font-size:26px;font-weight:500;margin:0 0 8px}p{margin:0 0 12px;max-width:60ch}
.go{display:inline-block;padding:12px 20px;border-radius:6px;background:#1d4ed8;color:#fff;text-decoration:none}.cards{display:grid;grid-template-columns:1fr 1fr;gap:20px}.card{padding:24px;background:#eef2ff}
.photo{width:320px;height:200px;display:block}</style></head><body><header></header><main>
<div class="section hero"><h1>Forty is where it starts</h1><p class="lead">A line of words under the heading.</p><a class="go" href="#there">Go there</a></div>
<div class="section second"><h2>A second heading</h2><p class="under">Words that are not touched by the first part.</p><img class="photo one" alt="One" src="${pic('#c7d2fe')}"><img class="photo two" alt="Two" src="${pic('#fecaca')}"></div>
<div class="section third"><div class="cards"><div class="card"><h3>Left</h3><p>First of two.</p></div><div class="card"><h3>Right</h3><p>Second of two.</p></div></div></div>
</main><footer></footer></body></html>`;
export const pages = { '/hand': HAND };

const change = (did, css, more = '') => `<title>The part</title>\n<did>${did}</did>\n<note>${did}, nothing else.</note>\n${more}<patch>{"ops":[{"op":"style","css":"${css}"}]}</patch>`;
const last = (req) => { const m = (req.messages || []).filter((x) => x.role === 'user').at(-1)?.content; return typeof m === 'string' ? m : (m || []).map((x) => x.text || '').join('\n'); };
const size = (label, selector) => ({ label, selector, property: 'font-size', unit: 'px', min: 12, max: 96, step: 1, why: 'its size' });
const TUNERS = {
  'zz-usize': [size('Heading size', '.hero h1')],
  'zz-uagain': [size('Heading size', '.hero h1'), { label: 'Weight', selector: '.hero h1', property: 'font-weight', unit: '', min: 100, max: 900, step: 100, why: 'its weight' }],
  'zz-uswap': [size('Heading size', '.hero h1')],
  'zz-usecond': [size('Second size', '.second h2')],
  'zz-uquiet': [size('Second size', '.second h2')],
  'zz-ulook': [size('Heading size', '.hero h1'), { label: 'Weight', selector: '.hero h1', property: 'font-weight', unit: '', min: 100, max: 900, step: 100, why: 'its weight' }, { label: 'Heading colour', selector: '.hero h1', property: 'color', unit: '', min: 0, max: 0, step: 0, why: 'its colour' }],
  'zz-uround': [{ label: 'Corners', selector: '.photo.two', property: 'border-radius', unit: 'px', min: 0, max: 60, step: 1, why: 'its corners' }],
};
export const answers = [
  (req, how) => {
    const s = last(req);
    const k = (/Designer now says: [^\n]*?(zz-u[a-z]+)/.exec(s) || /(zz-u[a-z]+)/.exec(s))?.[1];
    if (!k) return undefined;
    if (how === 'create') return JSON.stringify(req.system || '').includes('hand controls (tuners)') ? JSON.stringify({ tuners: TUNERS[k] || [] }) : undefined;
    if (k === 'zz-usize' || k === 'zz-ulook') return change('Made the heading larger', '.hero h1 { font-size: 48px; }');
    if (k === 'zz-uagain') return change('Made the heading heavier', '.hero h1 { font-weight: 600; }');
    if (k === 'zz-uswap') return change('Made the heading small', '.hero h1 { font-size: 30px; }', '<replaces>c1</replaces>\n');
    if (k === 'zz-usecond') return change('Coloured the second heading', '.second h2 { color: rgb(200, 0, 0); }');
    if (k === 'zz-uquiet') return change('Coloured it', '.second h2 { color: rgb(200, 0, 0); }');
    if (k === 'zz-uround') return change('Rounded the picture', '.photo.two { border-radius: 20px; }');
    if (k === 'zz-ulate') return { text: change('Coloured the words', '.lead { color: rgb(0, 120, 0); }'), wait: 1200 };
    return undefined;
  },
];
