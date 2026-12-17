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
// The code a save writes, for the person to read before they say yes (site-write.mjs codeParts: each file with what it gets, its scripts
// said, new ones told from changed ones), and what a write to a site's repository may ask of GitHub: a commit on a branch of Stardust's
// own and a pull request for the site's code owner, never a merge, never the site's own branch.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { codeParts, codeScripts, codeFiles, writeCode, openPullRequest, writeRules, writeDesign, PART_MAX } from '../src/site-write.mjs';

const BLOCK = { name: 'promo-strip', js: 'export default function decorate(block) {\n  block.classList.add("on");\n}\n', css: '.promo-strip { display: flex; }', contract: { title: 'Promo strip' }, md: '# Promo strip\n' };
const LOOK = { block: 'cards', class: 'quiet', css: '.cards.quiet { border: 0; }', note: 'no borders' };
const REVISION = { block: 'hero', css: '.hero h1 { color: red; }', ops: [{ op: 'script', js: 'block.dataset.spring = "1";' }, { op: 'attr', target: 'a', name: 'title', value: 'Spring' }] };

describe('what a save of new code writes, part by part', () => {
  test('each file with what it gets: a new file whole, a file the site has with what is added; scripts said', () => {
    const parts = codeParts({ blocks: [BLOCK], looks: [LOOK], revisions: [REVISION] }); const by = Object.fromEntries(parts.map((x) => [x.path, x]));
    assert.deepEqual(by['blocks/promo-strip/promo-strip.js'], { path: 'blocks/promo-strip/promo-strip.js', state: 'new', script: true, text: BLOCK.js.trimEnd() });
    assert.deepEqual(by['blocks/promo-strip/promo-strip.css'], { path: 'blocks/promo-strip/promo-strip.css', state: 'new', script: false, text: BLOCK.css });
    assert.equal(by['design/components/promo-strip.json'].state, 'new'); assert.match(by['design/components/promo-strip.json'].text, /"title": "Promo strip"/);
    assert.deepEqual(by['blocks/cards/cards.css'], { path: 'blocks/cards/cards.css', state: 'changed', script: false, text: LOOK.css });
    assert.equal(by['blocks/hero/hero.css'].text, REVISION.css); assert.equal(by['blocks/hero/hero.js'].state, 'changed'); assert.equal(by['blocks/hero/hero.js'].script, true);
    assert.ok(by['blocks/hero/hero.js'].text.startsWith('block.dataset.spring = "1";')); assert.match(by['blocks/hero/hero.js'].text, /"op": "attr"/); });
  test('every file the write names has its part, and no other', () => {
    const what = { blocks: [BLOCK], looks: [LOOK], revisions: [REVISION] }; assert.deepEqual(codeParts(what).map((x) => x.path).sort(), codeFiles(what).sort()); assert.deepEqual(codeParts(), []); assert.deepEqual(codeParts({ blocks: 'x', looks: null }), []); });
  test('the scripts among them, new told from changed', () => {
    assert.deepEqual(codeScripts(codeParts({ blocks: [BLOCK], looks: [LOOK], revisions: [REVISION] })), [{ path: 'blocks/hero/hero.js', state: 'changed' }, { path: 'blocks/promo-strip/promo-strip.js', state: 'new' }]);
    assert.deepEqual(codeScripts(codeParts({ looks: [LOOK], revisions: [{ block: 'hero', css: REVISION.css }] })), [], 'styles alone: no script'); assert.deepEqual(codeScripts(null), []); });
  test('a long text is cut, and said so', () => { const [x] = codeParts({ blocks: [{ ...BLOCK, css: '', md: '', js: `export default function decorate() {}\n// ${'x'.repeat(PART_MAX * 2)}` }] });
    assert.ok(x.text.length < PART_MAX + 60); assert.match(x.text, /… \(\d+ more characters\)$/); });
});

// GitHub as a recorder: every call kept; reads answered so each write goes through
function github({ branchThere = false } = {}) { const calls = [];
  const gh = async (method, path, body) => { calls.push({ method, path, body }); const p = path.split('?')[0];
    if (method === 'GET') { if (/\/git\/ref\/heads\/main$/.test(p)) return { object: { sha: 'base1' } }; if (/\/git\/ref\/heads\/sl-/.test(p)) { if (branchThere) return { object: { sha: 'h1' } }; throw Object.assign(new Error('no'), { status: 404 }); }
      if (/\/git\/commits\/h1$/.test(p)) return { tree: { sha: 't0' }, message: 'x\n\nSaved from Stardust Live (2026-12-01)' }; if (/\/git\/commits\//.test(p)) return { tree: { sha: 't0' }, message: '' };
      if (/\/contents\/design\/DESIGN\.md$/.test(p)) return { content: Buffer.from('# Design\n\n## Do\'s and Don\'ts\n\n- Be plain\n').toString('base64') };
      if (/\/contents\/blocks\/(cards|hero)\//.test(p)) return { content: Buffer.from(/\.js$/.test(p) ? 'export default function decorate(block) {}\n' : '.x { color: red; }\n').toString('base64') };
      if (/\/contents\/design\/components\/cards\.json$/.test(p)) return { content: Buffer.from('{ "name": "cards" }').toString('base64') };
      if (/\/pulls$/.test(p)) return []; throw Object.assign(new Error('no'), { status: 404 }); }
    if (/\/git\/refs$/.test(p) && branchThere) throw Object.assign(new Error('exists'), { status: 422 });
    if (/\/git\/trees$/.test(p)) return { sha: 't1' }; if (/\/git\/commits$/.test(p)) return { sha: 'c1' }; if (/\/pulls$/.test(p)) return { html_url: 'https://github.example/pr/1' }; return {}; };
  return { calls, gh }; }
const site = { org: 'acme', site: 'web', ref: 'main' };
// what a write may ask of GitHub: reads; a tree, a commit, a branch of Stardust's own (made, or moved when Stardust made it), a pull request
const ALLOWED = [['POST', /^\/repos\/acme\/web\/git\/trees$/], ['POST', /^\/repos\/acme\/web\/git\/commits$/], ['POST', /^\/repos\/acme\/web\/git\/refs$/], ['PATCH', /^\/repos\/acme\/web\/git\/refs\/heads\/sl-[a-z0-9-]+$/], ['POST', /^\/repos\/acme\/web\/pulls$/]];
function held(calls, name) { const writes = calls.filter((c) => c.method !== 'GET'); assert.ok(writes.length > 0, `${name}: it wrote`);
  for (const c of writes) { assert.ok(ALLOWED.some(([m, re]) => m === c.method && re.test(c.path)), `${name}: ${c.method} ${c.path} is not a write Stardust makes`);
    assert.doesNotMatch(c.path, /merge/i, `${name}: ${c.path}`); const body = JSON.stringify(c.body || {}); assert.doesNotMatch(body, /"(auto_merge|merge_method|merge_commit_sha|automerge)"/i, `${name}: ${body.slice(0, 200)}`);
    if (/\/git\/refs$/.test(c.path)) assert.match(c.body.ref, /^refs\/heads\/sl-[a-z0-9-]+$/, `${name}: a branch of Stardust's own`); }
  for (const c of writes.filter((x) => /\/pulls$/.test(x.path))) { assert.equal(c.body.base, 'main'); assert.match(c.body.head, /^sl-/); assert.deepEqual(Object.keys(c.body).sort(), ['base', 'body', 'head', 'title'], `${name}: a pull request is its title, its words, its branch and the site's: nothing that merges it`); } }

describe('nothing Stardust writes to a site\'s repository merges itself', () => {
  test('new code: a commit on its own branch and a pull request, whether the branch is new or written again', async () => {
    for (const branchThere of [false, true]) { const g = github({ branchThere });
      const r = await writeCode({ site, path: '/products/variants/set-a1/bold', branchName: 'products-set-a1', blocks: [BLOCK], looks: [LOOK], revisions: [REVISION], gh: g.gh, set: true }); assert.equal(r.error, undefined, r.error); assert.match(r.branch, /^sl-/);
      await openPullRequest({ site, path: '/products/variants/set-a1/bold', branch: r.branch, blocks: [BLOCK], looks: [LOOK], pages: ['/products/variants/set-a1/bold'], gh: g.gh }); held(g.calls, `code (${branchThere ? 'written again' : 'new'})`); assert.equal(g.calls.some((c) => c.method === 'PATCH'), branchThere, 'a branch Stardust made is moved, a new one made'); } });
  test('a block\'s own code, a version\'s branch, rules for the design system, a design system pushed', async () => {
    let g = github(); let r = await writeCode({ site, path: '', branchName: 'block hero', revisions: [REVISION], block: 'hero', gh: g.gh }); assert.equal(r.error, undefined, r.error); await openPullRequest({ site, path: '', branch: r.branch, revisions: [REVISION], block: 'hero', gh: g.gh }); held(g.calls, 'a block');
    g = github(); r = await writeCode({ site, path: '/products', branchName: 'warmer hero', gh: g.gh, always: true }); assert.equal(r.error, undefined, r.error); held(g.calls, 'a version');
    g = github(); r = await writeRules({ site, rules: ['No sticky things on phones'], gh: g.gh }); assert.equal(r.error, undefined, r.error); held(g.calls, 'rules');
    g = github(); r = await writeDesign({ site, name: 'Warmer', files: [{ path: 'design/DESIGN.md', content: '# Design\n' }, { path: 'styles/styles.css', content: ':root { --x: 1; }', append: true }], title: 'Design system: Warmer', body: 'b', gh: g.gh }); assert.equal(r.error, undefined, r.error); held(g.calls, 'a design system'); });
  test('the code that writes holds no call that merges', async () => {
    for (const f of ['../src/site-write.mjs', '../src/push.mjs', '../src/design-github.mjs', '../../extension/writes.js']) { const src = (await readFile(new URL(f, import.meta.url), 'utf8')).split('\n').filter((l) => !/^\s*\/\//.test(l)).join('\n');
      assert.doesNotMatch(src, /\/merges?\b|auto_merge|automerge|merge_method|enablePullRequestAutoMerge|mergePullRequest/i, f); } });
});
