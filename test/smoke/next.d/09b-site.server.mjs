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
// Step 9's pages: a small made-up site of three page types and a few blocks, its pages as Edge Delivery serves them once decorated.
const block = (name, body) => `<div class="section"><div class="${name}-wrapper"><div class="${name} block" data-block-name="${name}" data-block-status="loaded">${body}</div></div></div>`;
const page = (title, ...sections) => `<!doctype html><html><head><meta charset="utf-8"><title>${title}</title><meta property="og:site_name" content="Harbour Goods"><style>:root{--brand:#b3261e;--ink:#1f2430;--ease:200ms ease-in}body{margin:0;font:16px/1.5 Georgia,serif;color:var(--ink);background:#fffdf8}header{padding:20px 40px;background:var(--brand);color:#fff}main>.section{padding:48px 40px}h1{font:700 44px/1.1 Georgia,serif;margin:0}.cards{display:grid;grid-template-columns:repeat(3,1fr);gap:24px}.cards>div{padding:24px;border-radius:12px;background:#f3ece1}.quote{font-style:italic}footer{padding:40px;background:#1f2430;color:#fff}</style></head><body><header>Harbour Goods</header><main>${sections.join('')}</main><footer>The end</footer></body></html>`;
const hero = (t) => block('hero', `<h1>${t}</h1><p>Made by the water, sent inland.</p>`);
const cards = block('cards', '<div><h3>Rope</h3><p>By the metre.</p></div><div><h3>Lamps</h3><p>Brass and glass.</p></div><div><h3>Oilskin</h3><p>Cut to size.</p></div>');
const quote = block('quote', '<p>The rope outlived the boat.</p>');
export const pages = {
  '/harbour': page('Harbour Goods', hero('Goods from the harbour'), cards, quote),
  '/harbour/goods/rope': page('Rope', hero('Rope'), cards),
  '/harbour/goods/lamps': page('Lamps', hero('Lamps')),
  '/harbour/help/returns': page('Returns', hero('Returns'), quote),
};
