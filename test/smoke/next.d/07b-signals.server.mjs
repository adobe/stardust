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
// Step 7's page: five blocks, two of them with the same name, one that opens and pushes the others down, a picture people click for nothing, and
// links written as sites write them. /used-body: the same with a body that holds what is placed in it; /used-none: no visit is known of it
const block = (name, inner, css = '') => `<div class="section"><div class="${name} block" data-block-name="${name}" data-block-status="loaded" style="${css}">${inner}</div></div>`;
const page = (head = '') => `<!doctype html><html><head><meta charset="utf-8"><title>Used</title><style>body{margin:0;font:16px/1.5 system-ui;background:#fffdf5}main{max-width:1000px;margin:0 auto}.section{padding:20px 40px}.block{padding:30px;background:#eef}img{display:block;width:200px;height:90px;background:#9ac}a.cta{display:inline-block;padding:10px 24px;background:#1d1d1f;color:#fff}footer{padding:200px 40px}</style>${head}</head><body><header><nav><a href="/other">Other</a></nav></header><main>
${block('hero', '<h1>A page that is used</h1><p>Its first words.</p><p><a class="cta" href="/plans?from=hero">See the plans</a> <a class="cta" href="/used#ask">Questions</a></p>', 'min-height:300px')}
${block('columns', '<div><img alt="A picture of nothing"><h2>Morning</h2><p>Words of the morning.</p></div>')}
${block('columns', '<div><h2>Evening</h2><p>Words of the evening.</p></div>')}
${block('accordion', '<details><summary>What does it cost?</summary><p style="height:240px">It costs what it says.</p></details>')}
${block('teaser', '<h2 id="ask">Ask us</h2><p><a href="./contact.html">Write to us</a></p>')}
</main><footer><p>The end of it.</p></footer></body></html>`;
export const pages = {
  '/used': page(),
  '/used-body': page('<style>body{position:relative;margin:40px 0 0 30px}</style>'),
  '/used-none': page(),
};
