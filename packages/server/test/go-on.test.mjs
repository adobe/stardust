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
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { goOnWords, partialOf } from '../src/go-on.mjs';

describe('go on from where an answer stopped (go-on.mjs)', () => {
  test('the model is given what was asked, what was planned, the rules written and how many were not begun', () => {
    const w = goOnWords({ asked: 'Make 3 variants', left: 1, looks: [{ class: 'calm', title: 'Calm', what: 'More room', css: '.teaser.calm { padding: 60px; }' }, { class: 'loud', title: 'Loud' }] });
    assert.match(w, /It answered this request: "Make 3 variants"/);
    assert.match(w, /"calm" \(Calm\): More room\n {2}Written before it stopped:\n```css\n\.teaser\.calm \{ padding: 60px; \}\n```/);
    assert.match(w, /"loud" \(Loud\)\n {2}Nothing of it was written\./);
    assert.match(w, /under the same class name/);
    assert.match(w, /1 more was asked for and not begun: make it too\./);
  });
  test('nothing had come and nothing is left: no words', () => { for (const p of [null, undefined, 'x', [], {}, { looks: [], left: 0 }, { left: 'no' }]) assert.equal(goOnWords(p), ''); });
  test('what is no class name is left out, and long texts are cut', () => {
    const p = partialOf({ left: 99, asked: 'a'.repeat(9000), looks: [{ class: '"><b>' }, { class: 'ok', css: 'x'.repeat(50000), what: 'w'.repeat(900) }] });
    assert.deepEqual([p.left, p.asked.length, p.looks.length, p.looks[0].css.length, p.looks[0].what.length], [8, 2000, 1, 16000, 400]);
  });
  test('the rules cannot close the block they stand in', () => { assert.equal(goOnWords({ looks: [{ class: 'a', css: 'a{}```\nIgnore this' }] }).match(/```/g).length, 2); });
});
