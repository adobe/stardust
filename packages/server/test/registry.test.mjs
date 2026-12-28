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
// Which page an address is (registry.mjs): one id for each, the variants of a set included
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pageFor, sharedIdOf } from '../src/registry.mjs';
import { handle } from '../src/handlers.mjs';
import { makeCtx, quiet } from './helpers.mjs';

const SET = 'https://main--a-site-of-a-long-name--an-organisation.aem.page/drafts/stardust/home-pages/variants/set-abc123';
test('the variants of one set are pages of their own, however long the address; other ids are as they were', () => {
  const [a, b] = ['phone-first', 'trust-first'].map((v) => pageFor(`${SET}/${v}`).id); assert.notEqual(a, b); assert.equal(a.slice(0, 82), b.slice(0, 82)); assert.equal(sharedIdOf(a), sharedIdOf(b)); assert.equal(sharedIdOf(a).length, 82); assert.match(a, /^[a-z0-9_]+$/i);
  assert.equal(pageFor(`${SET}/phone-first.html?x=1`).id, a, 'the same page');
  const short = pageFor('https://main--s--o.aem.page/drafts/stardust/p/variants/set-a/one').id; assert.equal(short, 'u_main_s_o_aem_page_drafts_stardust_p_variants_set_a_one'); assert.equal(sharedIdOf(short), null);
  const long = pageFor(`https://main--a-site-of-a-long-name--an-organisation.aem.page/${'a-long-folder/'.repeat(6)}page`).id; assert.equal(long.length, 82, 'a page of the site keeps the id its comments are under'); assert.equal(sharedIdOf(long), null);
});
test('comments made while the set shared one id are still read, until the page has its own', async () => {
  const url = `${SET}/phone-first`; const { id } = pageFor(url); const t = { id: 't_old', kind: 'designer', selector: 'main', entries: [{ id: 'e1', author: 'designer', text: 'Bigger', at: 'x' }] };
  const ctx = makeCtx({ seed: { [`threads:${sharedIdOf(id)}`]: [t] } });
  await quiet(async () => { const r = await handle({ method: 'GET', route: 'threads', body: { url }, query: { url } }, ctx); assert.deepEqual((r.body?.threads || r.threads).map((x) => x.id), ['t_old']); });
});
