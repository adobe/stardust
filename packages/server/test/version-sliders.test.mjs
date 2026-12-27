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
// views/save: a version keeps, with each change, where its tuners stood, so it can be opened as it was saved whatever was tuned since.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { makeCtx, post, stored, PID } from './helpers.mjs';

const OPS = [{ op: 'style', css: 'h1 { font-size: 52px; }' }]; const save = (ctx, sliders, more = {}) => post(ctx, 'views/save', { name: 'Bigger title', patches: [{ id: 'p_1', ops: OPS, sliders }], ...more });

describe('views/save: sliders', () => {
  test('kept with their change: numbers, colours with their token, words, pictures', async () => {
    const sliders = [{ entry: 'e_1', key: '.hero h1|font-size', value: 52 }, { entry: 'e_1', key: '.hero h1|color', value: 'var(--ink)', token: '--ink' }, { entry: 'e_2', key: '.hero h1|words', value: 'New <b>words</b>' }, { entry: 'e_2', key: '.hero img|image', value: '/media/a.png' }];
    const ctx = makeCtx({}); const r = await save(ctx, sliders); assert.equal(r.status, 200); assert.deepEqual(r.body.view.patches, [{ id: 'p_1', ops: OPS, sliders }]); assert.deepEqual((await stored(ctx, `views:${PID}`))[0].patches[0].sliders, sliders); });
  test('a keyword chosen by hand too', async () => { const sliders = [{ entry: 'e_1', key: 'h1|text-align', value: 'center' }]; assert.deepEqual((await save(makeCtx({}), [...sliders, { entry: 'e_1', key: 'h1|display', value: 'sideways' }])).body.view.patches[0].sliders, sliders); });
  test('what is no tuner is left out: words that run, a value that ends its declaration, no entry, no property, a property with no tuner; 24 at most', async () => {
    const bad = [{ entry: 'e_1', key: 'h1|words', value: '<img src=x onerror=alert(1)>' }, { entry: 'e_1', key: 'h1|color', value: 'red; } body { display: none' }, { key: 'h1|gap', value: 1 }, { entry: 'e_1', key: 'h1', value: 1 }, { entry: 'e_1', key: 'h1|display', value: 1 }, { entry: 'e_1', key: 'h1|gap', value: null }];
    const r = await save(makeCtx({}), bad); assert.ok(!('sliders' in r.body.view.patches[0])); assert.equal((await save(makeCtx({}), Array.from({ length: 30 }, (_, i) => ({ entry: 'e_1', key: `h${i}|gap`, value: i })))).body.view.patches[0].sliders.length, 24); });
  test('a version saved without them has none; the work in progress keeps them too', async () => { const ctx = makeCtx({}); assert.deepEqual((await save(ctx, undefined)).body.view.patches, [{ id: 'p_1', ops: OPS }]);
    const u = await save(ctx, [{ entry: 'e_1', key: 'h1|gap', value: 3 }], { kind: 'unsaved' }); assert.equal(u.body.view.patches[0].sliders[0].value, 3); });
});
