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
// The page of 11a-save-plan.mjs, built as a site delivers it (sections, blocks and their wrappers decorated): two blocks of one name in one
// section, another of it further on, pictures in a block and outside one.
const pic = (n) => `<picture><source srcset="/media_${String(n).repeat(40)}.webp" media="(min-width: 1px)"><img src="/media_${String(n).repeat(40)}.png" alt="Picture ${n}"></picture>`;
const card = (n) => `<div class="card"><div class="card-image">${pic(n)}</div><div class="card-body"><h3 class="card-title">Card ${n}</h3><p>Some words ${n}.</p></div></div>`;
export const pages = { '/plan': `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Plan</title>
<style>body{margin:0;font:16px system-ui}.section{padding:24px}.cards{display:grid;gap:8px}.card-title{font-weight:400;font-size:20px}.hero h1{font-size:40px}</style></head><body>
<header><p>Plan</p></header>
<main><div class="section hero-container"><div class="hero-wrapper"><div class="hero block" data-block-name="hero" data-block-status="loaded"><div class="hero-text"><h1 class="hero-title">A title <em>kept</em> here</h1><p class="lead">Lead words.</p><p class="more">More words.</p></div>${pic(1)}</div></div></div>
<div class="section cards-container"><div class="cards-wrapper"><div class="cards block" data-block-name="cards" data-block-status="loaded">${card(2)}${card(3)}</div></div><div class="cards-wrapper"><div class="cards block" data-block-name="cards" data-block-status="loaded">${card(4)}</div></div></div>
<div class="section"><div class="default-content-wrapper"><h2>Outside</h2><p>Words outside a block.</p>${pic(5)}</div><div class="quote-wrapper"><div class="quote block" data-block-name="quote" data-block-status="loaded"><p>A quote.</p><p>Who said it.</p></div></div></div></main>
<footer><p>The end.</p></footer></body></html>` };
