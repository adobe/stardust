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
// The entry points as shortcuts (DESIGNER.md step 11): "Improve this page" goes through the one routing (act or ask) to the define stage;
// Fix the page's prepared run keeps what it rests on as findings and an intent; Redesign from a direction keeps the direction as an intent.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readInput, decide } from '../src/intake.mjs';
import { issuesAsFindings, fixIntent, FIX_SOURCE } from '../src/fix.mjs';
import { checkFindings, checkIntent } from '../src/findings.mjs';
import { nodeDb } from '../src/db-node.mjs';
import { makeCtx, post } from './helpers.mjs';

describe('the entry points', () => {
  test('Improve this page: the define stage, from the page or its board; never on a block\'s board', () => {
    const route = (where) => decide(readInput({ text: 'Improve this page', refs: [] }), { where }, { base: '/attend' })?.act?.output || 'none';
    assert.equal(route('page'), 'define'); assert.equal(route('board-page'), 'define'); assert.notEqual(route('board-block'), 'define');
  });
  test('Fix the page: the issues kept to fix as the page\'s findings (red and yellow only, the same ids on a read again), its intent resting on them', () => {
    const issues = [{ id: 'i1', section: 3, status: 'red', title: 'The form is out of reach', text: '14% of phone visits reach it', fix: true }, { id: 'i2', section: 4, status: 'green', title: 'Fine', fix: true },
      { id: 'i3', section: 5, status: 'yellow', title: 'Clicks on the card pictures go nowhere', fix: false }, { id: 'i4', section: 6, status: 'yellow', title: 'The table is cut on phones', fix: true }];
    const fs = issuesAsFindings(issues, { path: '/attend', site: 's.example' }); assert.deepEqual(fs.map((f) => f.says), ['The form is out of reach: 14% of phone visits reach it', 'The table is cut on phones']);
    assert.deepEqual(checkFindings(fs), []); assert.equal(fs[0].source.id, FIX_SOURCE); assert.equal(fs[0].where.part, 'section 3'); assert.equal(fs[0].kind, 'friction');
    assert.deepEqual(issuesAsFindings(issues, { path: '/attend', site: 's.example' }).map((f) => f.id), fs.map((f) => f.id), 'read again, the same ids');
    const it = fixIntent(fs, { pid: 'u_x', path: '/attend', site: 's.example' }); assert.deepEqual(checkIntent(it, fs), []); assert.equal(it.status, 'chosen'); assert.deepEqual(it.rests, fs.map((f) => f.id));
    assert.match(it.says, /^Fix the page for 2 issues its visitors show: The form is out of reach; The table is cut on phones$/);
  });
  test('Redesign from a direction: the direction kept as the page\'s stated intent, with its record', async () => {
    const ctx = { ...makeCtx({}), db: nodeDb(':memory:') };
    const r = await post(ctx, 'direct/intent', { says: 'Leverage the brand red, a signature across the page' }); assert.equal(r.status, 200);
    assert.deepEqual([r.body.intent.source, r.body.intent.status, r.body.intent.reach], ['stated', 'chosen', 'page']);
    assert.match((await post(ctx, 'memory/recall', { about: 'brand red' })).body.text, /an intent chosen: "Leverage the brand red, a signature across the page"/);
    assert.equal((await post(ctx, 'direct/intent', { says: 'x' })).status, 400);
  });
});
