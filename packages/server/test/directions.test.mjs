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
// Directions of a block (docs/WRITES.md "A direction of a block"): the block itself rewritten, a block of its own name while it is a draft, the block's
// own code when it is saved; a spin-off is a new block.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { directionArgs, directionAsBlock, directionName, renameBlock, madeBlock } from '../src/block.mjs';
import { madeOf, codeFiles, codeParts, writeCode, openPullRequest, directionBranch, branchOf } from '../src/site-write.mjs';

const ARGS = { slug: 'Editorial grid', title: 'Editorial grid', note: 'A calmer, editorial take.', css: '.teaser { display: grid; }\n.teaser .teaser-title, main .teaser.wide > div { margin: 0; }\n.teaser-title { color: inherit; }',
  js: "export default function decorate(block) { block.querySelector('.teaser-title'); block.closest('.teaser').dataset.on = '1'; }", contract: '{"title":"Teaser","looks":[{"name":"default"}]}', sample: '<div class="teaser wide"><div><div><h2>A teaser</h2></div></div></div>' };

describe('a direction of a block', () => {
  test('made under a name of its own: its rules, its module\'s selectors and its sample\'s root renamed; the block\'s parts keep their names', () => {
    const d = directionArgs(ARGS, { seen: 'teaser' }); assert.equal(d.name, 'teaser-editorial-grid'); assert.equal(d.slug, 'editorial-grid'); assert.equal(d.of, 'teaser');
    assert.equal(d.args.css, '.teaser-editorial-grid { display: grid; }\n.teaser-editorial-grid .teaser-title, main .teaser-editorial-grid.wide > div { margin: 0; }\n.teaser-title { color: inherit; }');
    assert.match(d.args.js, /closest\('\.teaser-editorial-grid'\)/); assert.match(d.args.js, /querySelector\('\.teaser-title'\)/); assert.equal(d.args.sample, '<div class="teaser-editorial-grid wide"><div><div><h2>A teaser</h2></div></div></div>');
    // it is a block the checks accept (every selector at its own name), and nothing of the block it comes from applies to it
    const b = madeBlock({ ...d.args, css: '.teaser-editorial-grid { display: grid; }' }, { taken: ['teaser', 'cards'] }); assert.ok(b.block, b.error); assert.equal(b.block.name, 'teaser-editorial-grid');
    assert.equal(directionName('teaser', 'x'), 'teaser-x'); assert.equal(renameBlock('.a .ab .a-b div.a .x.a{}', 'a', 'z'), '.z .ab .a-b div.z .x.z{}');
    assert.match(directionArgs({ ...ARGS, js: "export default function decorate(block) { const c = config.teaser; block.closest('.section .teaser'); }" }, { seen: 'teaser' }).args.js, /config\.teaser; block\.closest\('\.section \.teaser-editorial-grid'\)/, 'a property of that name is left alone');
    assert.match(directionArgs({ ...ARGS, slug: '' , title: '' }, { seen: 'teaser' }).error, /name of its own/); assert.match(directionArgs(ARGS, { seen: '' }).error, /no block here/);
    // on a direction's own canvas a new direction is still one of the block it descends from, written with the name the canvas shows
    const d2 = directionArgs({ ...ARGS, slug: 'bolder', css: '.teaser-editorial-grid { color: red; }', sample: '<div class="teaser-editorial-grid"></div>' }, { seen: 'teaser-editorial-grid', of: 'teaser' });
    assert.equal(d2.name, 'teaser-bolder'); assert.equal(d2.args.css, '.teaser-bolder { color: red; }'); assert.equal(d2.args.sample, '<div class="teaser-bolder"></div>'); });

  const made = () => { const d = directionArgs(ARGS, { seen: 'teaser' }); const b = madeBlock(d.args, { taken: ['teaser'] }).block; b.direction = { of: 'teaser', slug: d.slug }; return b; };
  test('saved, it is the block\'s own code again: the block\'s name, its files, shown as taking their place', () => {
    const b = directionAsBlock(made()); assert.equal(b.name, 'teaser'); assert.equal(b.replaces, true); assert.match(b.css, /^\.teaser \{ display: grid; \}/); assert.ok(!b.css.includes('teaser-editorial-grid'));
    assert.match(b.js, /closest\('\.teaser'\)/); assert.match(b.sample, /^<div class="teaser wide">/); assert.equal(b.contract.name, 'teaser'); assert.match(b.md, /^---\nid: teaser\n/); assert.match(b.md, /editorial-grid direction/);
    assert.equal(directionAsBlock({ name: 'promo', js: 'x', contract: {} }).name, 'promo', 'a block that is no direction stays as it is');
    const m = madeOf([made()]); assert.equal(m[0].name, 'teaser'); assert.equal(madeOf(m)[0].name, 'teaser', 'once only');
    assert.deepEqual(codeFiles({ blocks: [made()] }).sort(), ['blocks/teaser/teaser.css', 'blocks/teaser/teaser.js', 'design/components/teaser.json', 'design/components/teaser.md']);
    assert.deepEqual([...new Set(codeParts({ blocks: [made()] }).map((x) => x.state))], ['replaced']); assert.deepEqual([...new Set(codeParts({ blocks: [{ name: 'promo', js: 'export default function decorate() {}', css: '.promo{}', contract: {} }] }).map((x) => x.state))], ['new']); });

  test('written on a branch of its own over the block\'s files (a new block may never take a file the site has), its commit and pull request say what choosing it does', async () => {
    const files = { 'blocks/teaser/teaser.css': '.teaser { color: black; }\n', 'blocks/teaser/teaser.js': 'export default function decorate() {}\n', 'design/components/teaser.json': '{"name":"teaser"}' }; const asked = [];
    const gh = async (m, p, body) => { asked.push([m, p, body]); if (p.endsWith('/git/ref/heads/main')) return { object: { sha: 'base1' } }; if (p.endsWith('/git/commits/base1')) return { tree: { sha: 'tree0' } };
      if (p.includes('/contents/')) { const f = decodeURIComponent(p.split('/contents/')[1].split('?')[0]); if (f in files) return { content: Buffer.from(files[f]).toString('base64') }; throw Object.assign(new Error('nf'), { status: 404 }); }
      if (p.endsWith('/git/trees')) return { sha: 'tree1' }; if (p.endsWith('/git/commits')) return { sha: 'c1' }; if (p.endsWith('/pulls')) return { html_url: 'https://github.com/example/demo/pull/9' }; return {}; };
    const site = { org: 'example', site: 'demo', ref: 'main' };
    const r = await writeCode({ site, path: '', branchName: 'teaser editorial-grid', blocks: [made()], block: 'teaser', gh }); assert.equal(r.error, undefined, r.error); assert.equal(r.branch, 'sl-teaser-editorial-grid');
    const tree = asked.find(([m, p]) => m === 'POST' && p.endsWith('/git/trees'))[2].tree; assert.deepEqual(tree.map((f) => f.path).sort(), ['blocks/teaser/teaser.css', 'blocks/teaser/teaser.js', 'design/components/teaser.json', 'design/components/teaser.md']);
    assert.match(tree.find((f) => f.path.endsWith('.css')).content, /\.teaser \{ display: grid; \}/); assert.ok(!tree.some((f) => f.content.includes('teaser-editorial-grid')));
    assert.match(asked.find(([m, p]) => m === 'POST' && p.endsWith('/git/commits'))[2].message, /^The teaser block: the editorial-grid direction of teaser, which replaces the block's code when this branch is chosen/);
    // its branch: the block and the direction, or where a site's names leave no room, the block's name cut and letters of its own
    assert.equal(directionBranch(site, 'teaser', 'editorial-grid'), 'teaser-editorial-grid'); const long = { org: 'an-organisation-name', site: 'a-long-site-name-here', ref: 'main' }; const a = directionBranch(long, 'discover-more', 'editorial-list'), b = directionBranch(long, 'discover-more', 'bold-headings');
    assert.ok(a !== b && a.startsWith('discover-') && branchOf(long, a).slug === a && branchOf(long, b).slug === b, `${a} ${b}`);
    // a new block of a name the site has is still refused
    const no = await writeCode({ site, path: '', branchName: 'x', blocks: [{ name: 'teaser', js: 'export default function decorate() {}', css: '.teaser{}', contract: { title: 'T' } }], gh }); assert.match(no.error, /needs another name/);
    const pr = await openPullRequest({ site, path: '', branch: r.branch, blocks: madeOf([made()]), block: 'teaser', gh }); assert.ok(pr.pr || pr.html_url || pr, JSON.stringify(pr));
    assert.match(asked.find(([m, p]) => m === 'POST' && p.endsWith('/pulls'))[2].title, /editorial-grid direction of teaser/); });
});
