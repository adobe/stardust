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
// A change kept to its reach by construction (lib/scope.mjs): block and variant level rewrite every rule to name the block (and the variant).
import { test } from 'node:test'; import assert from 'node:assert/strict';
import { scopeSelector, scopeCss, scopeOps } from '../src/scope.mjs';

test('variant: the block compound gets the variant classes, once', () => {
  assert.equal(scopeSelector('.cards h3', 'cards', ['tagged']), '.cards.tagged h3');
  assert.equal(scopeSelector('main .cards > li:hover h3::before', 'cards', ['tagged']), 'main .cards.tagged > li:hover h3::before');
  assert.equal(scopeSelector('.cards.tagged h3', 'cards', ['tagged']), '.cards.tagged h3');
  assert.equal(scopeSelector('.cards.wide h3', 'cards', ['tagged', 'wide']), '.cards.tagged.wide h3');
  assert.equal(scopeSelector('.cards-wrapper .cards h3', 'cards', ['four']), '.cards-wrapper .cards.four h3');
});
test('a rule that does not name the block goes under it; what only says "the page" is dropped', () => {
  assert.equal(scopeSelector('h3', 'cards', ['tagged']), '.cards.tagged h3');
  assert.equal(scopeSelector('main .section h2', 'cards', ['tagged']), '.cards.tagged h2');
  assert.equal(scopeSelector('body', 'cards', []), '.cards');
  assert.equal(scopeSelector(':root', 'cards', ['four']), '.cards.four');
  assert.equal(scopeSelector('.cards-card-body p', 'cards', []), '.cards .cards-card-body p');
});
test('lists, :is() and attribute values with commas', () => {
  assert.equal(scopeSelector('.cards h3, .cards p', 'cards', ['x']), '.cards.x h3, .cards.x p');
  assert.equal(scopeSelector('.cards :is(h2, h3)', 'cards', ['x']), '.cards.x :is(h2, h3)');
  assert.equal(scopeSelector('a[title="a, b"]', 'cards', ['x']), '.cards.x a[title="a, b"]');
});
test('block level: the block only', () => { assert.equal(scopeSelector('.section h2', 'cards'), '.cards h2'); assert.equal(scopeSelector('.cards.tagged h3', 'cards'), '.cards.tagged h3'); });
test('stylesheets: rules in @media rewritten, @keyframes and @font-face kept, comments kept', () => {
  const css = '/* x */ .cards h3 { font-size: 2rem; }\n@media (min-width: 900px) { h3 { color: red } .cards p{margin:0} }\n@keyframes up { from { opacity: 0 } to { opacity: 1 } }';
  const out = scopeCss(css, 'cards', ['tagged']);
  assert.match(out, /\/\* x \*\/ \.cards\.tagged h3 \{ font-size: 2rem; \}/); assert.match(out, /@media \(min-width: 900px\) \{.*\.cards\.tagged h3 \{ color: red \}.*\.cards\.tagged p \{margin:0\}/s);
  assert.match(out, /@keyframes up \{ from \{ opacity: 0 \} to \{ opacity: 1 \} \}/);
});
test('ops: styles rewritten at block and variant level, other ops and other levels untouched', () => {
  const ops = [{ op: 'style', css: 'h3 { color: red }' }, { op: 'content', target: 'h3', html: 'Hi' }];
  assert.equal(scopeOps(ops, { level: 'variant', block: 'cards', classes: ['four'] })[0].css, '.cards.four h3 { color: red }');
  assert.deepEqual(scopeOps(ops, { level: 'variant', block: 'cards', classes: ['four'] })[1], ops[1]);
  assert.equal(scopeOps(ops, { level: 'element' }), ops); assert.equal(scopeOps(ops, null), ops);
});
