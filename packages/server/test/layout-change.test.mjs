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
// A change to a block's layout that leaves the old layout's sizing in place, and a label allowed to break inside a word (FEEDBACK F46).
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { layoutLeftovers, blockFindings } from '../src/site-css.mjs';
import { madeBlock } from '../src/block.mjs';

const WAS = `.offers > ul { display: flex; flex-wrap: wrap; margin: 0; }
.offers > ul > li { width: 32.44%; padding: 0 12px; }
.offers .offers-title { max-width: 80%; }
.offers img { width: 100%; }
@media (width >= 900px) { .offers > ul > li { flex: 0 0 31%; } }
.other > li { width: 20%; }`;

describe('a change to a block\'s layout', () => {
  test('a grid laid over items that keep the old layout\'s width: said, with the rules to reset; reset in the same change, nothing is said', () => {
    const left = layoutLeftovers('.offers > ul { display: grid; grid-template-columns: repeat(3, 1fr); gap: 24px; }', WAS, 'offers');
    assert.match(left, /still sizes its items for the layout it had/); assert.match(left, /\.offers > ul > li \{ width: 32\.44% \}/); assert.match(left, /\.offers > ul > li \{ flex: 0 0 31% \}/); assert.match(left, /Reset them at the same selectors/);
    assert.ok(!/img|\.other/.test(left), 'a picture as wide as its box, and another block\'s rules, are not the layout\'s'); assert.match(left, /offers-title \{ max-width: 80% \}/);
    assert.equal(layoutLeftovers('.offers > ul { display: grid; grid-template-columns: repeat(3, 1fr); }\n.offers > ul > li { width: auto; flex: initial; }\n.offers .offers-title { max-width: none; }', WAS, 'offers'), '');
    // a change that sets no grid says nothing; nor one on a block with nothing sized
    assert.equal(layoutLeftovers('.offers > ul { gap: 32px; }', WAS, 'offers'), ''); assert.equal(layoutLeftovers('.offers > ul { display: grid; }', '.offers > ul { margin: 0; }', 'offers'), ''); assert.equal(layoutLeftovers('', WAS, 'offers'), ''); });
});

describe('a label that may break inside a word', () => {
  const css = (decl, sel = '.plans .plans-cta a') => `.plans { display: grid; }\n${sel} { ${decl} }`;
  test('refused on a button or a link, whatever could be read of the site; elsewhere it is the block\'s own matter', () => {
    for (const decl of ['word-break: break-all;', 'overflow-wrap: anywhere;', 'word-wrap: anywhere;']) { const f = blockFindings({ name: 'plans', css: css(decl) }, null, { defined: null }); assert.equal(f.refuse.length, 1, decl); assert.match(f.refuse[0], /break inside a word/); assert.match(f.refuse[0], /\.plans \.plans-cta a/); }
    assert.equal(blockFindings({ name: 'plans', css: css('overflow-wrap: anywhere;', '.plans .button') }, null, { defined: null }).refuse.length, 1);
    assert.equal(blockFindings({ name: 'plans', css: css('overflow-wrap: anywhere;', '.plans p') }, null, { defined: null }).refuse.length, 0); assert.equal(blockFindings({ name: 'plans', css: css('overflow-wrap: break-word;') }, null, { defined: null }).refuse.length, 0);
    const args = { name: 'plans', title: 'Plans', note: 'Plans side by side.', css: css('word-break: break-all;'), js: 'export default function decorate() {}', contract: '{}', sample: '<div class="plans"><div><div>One</div></div></div>' };
    assert.match(madeBlock(args).error, /cannot be made as it is[\s\S]*break inside a word/); assert.match(madeBlock(args, { site: { vars: {} }, defined: new Set() }).error, /break inside a word/); assert.ok(madeBlock({ ...args, css: '.plans { display: grid; }' }).block); });
});
