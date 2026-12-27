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
// The page of 04a-patch-order.mjs: a part with a title, a text and a picture, a dock to move things to, tabs the site's own script drives,
// a list the site draws again (window.__site.redraw), and the changes the requests of its last steps ask for, in turn.
const PIX = (c) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="40" height="20"><rect width="40" height="20" fill="${c}"/></svg>`)}`;
export const pages = { '/order': `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Order</title>
<style>body{margin:0;font:16px system-ui}main>div{padding:24px}.panel{display:none}.panel.active{display:block}.tab.active{font-weight:700}.box{color:rgb(20,20,20)}</style></head><body>
<header><p>Order</p></header>
<main><div class="one"><div class="box"><h2 class="title">A title <em class="soft">kept</em> here</h2><p>Some words.</p><picture><source srcset="${PIX('red')}" media="(min-width: 1px)"><img class="pic" src="${PIX('green')}" alt="A picture"></picture></div><p class="after">After the box.</p></div>
<div class="two"><div class="dock"><span>The dock</span></div></div>
<div class="three"><div class="tabs"><button class="tab active" type="button">One</button><button class="tab second" type="button">Two</button><button class="tab third" type="button">Three</button></div><div class="panel active">First panel</div><div class="panel">Second panel</div><div class="panel">Third panel</div></div>
<div class="four"><ul class="list"><li>One</li><li>Two</li></ul></div></main>
<footer><p>The end.</p></footer>
<script>window.__site = {
  init() { const tabs = [...document.querySelectorAll('.tab')]; const panels = [...document.querySelectorAll('.panel')];
    tabs.forEach((t, i) => { t.onclick = () => { tabs.forEach((x, j) => x.classList.toggle('active', i === j)); panels.forEach((x, j) => x.classList.toggle('active', i === j)); }; }); },
  redraw(n) { document.querySelector('.list').innerHTML = ['One', 'Two'].map((x) => '<li>' + x + ' (' + n + ')</li>').join(''); } }; window.__site.init();</script></body></html>`,
// a site that goes on working after it is loaded: a block decorated at 300 ms, a part that is only drawn at 700 ms
'/late': `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Late</title></head><body><header><p>Late</p></header>
<main><div class="one"><h2 class="title">A title</h2><div class="block">raw one | raw two</div><div class="part"></div></div></main><footer><p>The end.</p></footer>
<script>window.__runs = []; window.__heard = [];
setTimeout(() => { const b = document.querySelector('.block'); b.classList.add('done'); b.innerHTML = '<p>One</p><p>Two</p>'; }, 300);
setTimeout(() => { document.querySelector('.part').innerHTML = '<p class="drawn">Drawn</p>'; }, 700);</script></body></html>` };
export const CHANGES = {
  A: [{ op: 'attr', target: '.title', set: { title: 'A' } }, { op: 'content', target: '.title', index: 0, text: 'A says ' }],
  B: [{ op: 'attr', target: '.title', set: { title: 'B' } }, { op: 'content', target: '.title', html: 'B says <b>so</b>' }],
  C: [{ op: 'attr', target: '.title', set: { title: 'C' } }, { op: 'insert', parent: '.title', position: 'beforeend', html: '<i class="c-mark">C</i>' }, { op: 'style', css: '.title { color: rgb(0, 0, 200); }' }] };
// (a request carries the page's other requests with it, so its own cannot be read off it: they are answered in the order they are made)
// (each script counts its runs and listens to the document, with no way to stop: run twice, it hears twice)
const RUN = (x, sel) => ({ op: 'script', js: `window.__runs.push('${x}'); document.addEventListener('ping', function () { window.__heard.push('${x}'); }); var el = document.querySelector('${sel}'); if (el) { el.dataset.${x} = '1'; el.append(' ${x}'); }` });
export const LATE = [[{ op: 'insert', parent: '.drawn', html: '<i class="mine">ours</i>' }, { op: 'insert', parent: '.title', position: 'afterbegin', html: '<i class="one">1 </i>' }], [{ op: 'insert', parent: '.title', html: '<i class="two">2</i>' }], [RUN('q', '.title')], [RUN('s', '.title'), { op: 'attr', target: '.part', set: { title: 's' } }]];
let late = 0;
let asked = 0;
export const answers = [(req, how) => { if (how !== 'stream' || !/put on late change/.test(JSON.stringify(req.messages || ''))) return undefined; late += 1;
  return `<title>Late ${late}</title>\n<note>Late change ${late} is on.</note>\n<patch>${JSON.stringify({ ops: LATE[(late - 1) % LATE.length] })}</patch>`; }, (req, how) => { if (how !== 'stream' || !/put on change/.test(JSON.stringify(req.messages || ''))) return undefined; const c = ['A', 'B', 'C'][asked % 3]; asked += 1;
  return `<title>Change ${c}</title>\n<note>Change ${c} is on.</note>\n<patch>${JSON.stringify({ ops: CHANGES[c] })}</patch>`; }];
