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
// Checks in the browser first, the server's second check where it matters (docs/CHECKS.md): change-checks.mjs on its own, and edit/keep and
// proposal/tune against an in-memory store, as the extension's background, a page and a script outside a browser call them.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { browserChecked, codeFindings, cssRuns, cleanOps } from '../src/change-checks.mjs';
import { writeCode } from '../src/site-write.mjs';
import { makeCtx, post, seedThread, stored, THREADS_KEY, SITE_KEY } from './helpers.mjs';

const EXT = 'chrome-extension://abcdefghijklmnopabcdefghijklmnop';
const RUNS = { op: 'content', target: '.ev-hero h1', html: 'Hi <img src=x onerror="alert(1)">' };
const STYLE = { op: 'style', css: '.ev-hero h1 { letter-spacing: 2px; }' };
const keepBody = (more = {}) => ({ threadId: 't_seed1', entryId: 'edk3x9a2', proposalId: 'pek3x9a2', lines: ['Title: words'], ops: [STYLE], edits: 1, live: true, ...more });
const seeded = () => makeCtx({ seed: { [THREADS_KEY]: [seedThread()] } });

describe('change-checks.mjs', () => {
  test('the server takes a request as checked by the extension only with its header and the extension\'s origin', () => {
    assert.equal(browserChecked({ checked: true, from: EXT }), true);
    assert.equal(browserChecked({ checked: true, from: 'https://www.example.com' }), false, 'a page cannot claim it');
    assert.equal(browserChecked({ checked: true, from: '' }), false); assert.equal(browserChecked({ checked: false, from: EXT }), false); assert.equal(browserChecked(null), false); });
  test('the code a write takes from a client: a module that would not run as one, CSS or a script that runs something, said', () => {
    assert.deepEqual(codeFindings({ blocks: [{ name: 'promo', js: 'export default function decorate(block) { block.dataset.x = 1; }', css: '.promo { display: flex; }' }], looks: [{ block: 'hero', class: 'calm', css: '.hero.calm { color: red; }' }] }), []);
    const bad = codeFindings({ blocks: [{ name: 'promo', js: 'eval("x")', css: '@import url(x.css);' }], looks: [{ block: 'hero', class: 'calm', css: '.a { behavior: url(x.htc) }', js: 'document.cookie' }] });
    assert.ok(bad.some((x) => /promo's module/.test(x)), bad.join(' | ')); assert.ok(bad.some((x) => /promo's CSS/.test(x))); assert.ok(bad.some((x) => /calm of hero look's CSS/.test(x)));
    assert.ok(cssRuns('a{} @import "x"') && cssRuns('<script>') && !cssRuns('.a { color: red }')); });
  test('the write itself refuses such code, whichever path writes', async () => {
    const r = await writeCode({ site: { org: 'acme', site: 'web', ref: 'main' }, path: '/a', blocks: [{ name: 'promo', js: 'eval("x")', contract: { title: 'P' } }], gh: () => { throw new Error('nothing is asked of GitHub'); } });
    assert.equal(r.status, 400); assert.match(r.error, /cannot be written: the block promo's module/); });
  test('cleanOps is the server\'s own, now shared', () => { assert.ok(cleanOps([RUNS]).error); assert.deepEqual(cleanOps([STYLE]).ops, [STYLE]); });
});

describe('the server\'s second check', () => {
  test('without the extension every change is checked: words that run are refused, the check timed', async () => {
    const ctx = seeded(); const r = await post(ctx, 'edit/keep', keepBody({ ops: [RUNS] })); assert.equal(r.status, 400); assert.match(r.body.error, /words of the change/);
    assert.equal(ctx.checks[0].name, 'cleanOps'); assert.ok(ctx.checks[0].ms >= 0); });
  test('a header a page sends, or one from a script outside the extension, changes nothing', async () => {
    for (const from of ['https://www.example.com', '']) { const ctx = seeded(); const r = await post(ctx, 'edit/keep', keepBody({ ops: [RUNS] }), { checked: true, from }); assert.equal(r.status, 400, from); } });
  test('checked by the extension and the person\'s own (no reach): kept without the server\'s second check, only its shape bounded', async () => {
    const ctx = seeded(); const r = await post(ctx, 'edit/keep', keepBody({ ops: [STYLE] }), { checked: true, from: EXT }); assert.equal(r.status, 200);
    assert.deepEqual(r.body.entry.proposal.ops, [STYLE]); assert.equal(ctx.checks[0].name, 'cleanOps:browser');
    const odd = await post(seeded(), 'edit/keep', keepBody({ ops: [{ op: 'script', js: 'alert(1)' }] }), { checked: true, from: EXT }); assert.equal(odd.status, 400, 'a kind the background never vouches for is checked'); });
  test('a change the site\'s list takes (a block reach: others see it) is always checked here, even checked by the extension', async () => {
    const ctx = seeded(); const r = await post(ctx, 'edit/keep', keepBody({ ops: [RUNS], reach: { level: 'block', block: 'ev-hero' } }), { checked: true, from: EXT });
    assert.equal(r.status, 400); assert.equal(ctx.checks[0].name, 'cleanOps'); assert.ok(!String(ctx.store.raw(SITE_KEY) ?? '').includes('onerror'), 'nothing in the site\'s list'); });
  test('a tune of a shared change is checked here too', async () => {
    const ctx = makeCtx({ seed: { [THREADS_KEY]: [seedThread({ reach: { level: 'block', block: 'ev-hero' } })] } }); const r = await post(ctx, 'proposal/tune', { threadId: 't_seed1', entryId: 'e_star1', tuners: [], ops: [RUNS] }, { checked: true, from: EXT });
    assert.ok(r.status === 400 || !(await stored(ctx))[0].entries.some((e) => JSON.stringify(e.proposal?.ops || []).includes('onerror')), 'never kept unchecked'); });
});
