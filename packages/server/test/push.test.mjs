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
// A redesign's draft pushed (push.mjs, site-write.mjs writeDesign; decisions 15, 18, 23): what the design branch holds (the draft's design/,
// the CSS it drives added to the site's stylesheets, the approved examples), written with GitHub access only, with its pull request; and the
// prompt for the whole-site run, filled with the project's facts.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { createHandler } from '../src/handlers.mjs';
import { nodeDb } from '../src/db-node.mjs';
import { designFiles, designPrompt, designBody, exampleFile, DEFAULT_SETUP } from '../src/push.mjs';
import { writeDesign, designFilesOk } from '../src/site-write.mjs';
import { makeCtx } from './helpers.mjs';

const TOKENS = { color: { $type: 'color', brand: { $value: '#c00000', $extensions: { 'com.stardust': { cssName: '--brand-red' } } } } };
const DRAFT = { name: 'Warmer', version: 4, files: { 'DESIGN.md': '# Warm\n', 'tokens/tokens.json': JSON.stringify(TOKENS), 'components/cards.json': '{"name":"cards"}', 'images/logo.svg': '<svg/>' },
  css: { 'styles/styles.css': 'body { color: var(--brand-red); }', 'blocks/cards/cards.css': '.cards { gap: 8px; }' } };
const PAGE = '<body><header></header><main><div><h1>Hello</h1></div></main><footer></footer></body>';

describe('what the design branch holds', () => {
  test('a design\'s name never becomes CSS in what a push writes: a name stored dirty is cleaned where it is written, and the tokens are found whatever it is', () => {
    const styles = (name) => designFiles({ draft: { ...DRAFT, name } }).filter((x) => x.append).map((x) => x.content);
    const HIDE = 'x */ body{display:none} /*';
    // the same bytes as with the harmless name that is left of it; nothing of it outside the one comment
    assert.deepEqual(styles(HIDE), styles('x bodydisplay:none'));
    for (const n of [HIDE, '*/@import url(//127.0.0.1:7541/x);/*', '*/*{background:url(//localhost:7541/p)}/*', ':root { x', '<style>', 'a\\b']) {
      for (const c of styles(n)) { const [head, ...rest] = c.split('\n'); assert.match(head, /^\/\* Stardust Live: the design system "[^*/{}@;<>\\]*", version 4 \*\/$/, n); assert.equal(rest.join('\n'), styles('Warmer')[styles(n).indexOf(c)].split('\n').slice(1).join('\n'), n); }
    }
    // (a name that began the tokens' own rule took the place of the tokens: ":root { x" was pushed, the tokens were not)
    assert.match(styles(':root { x')[0], /^\/\* [^\n]*\*\/\n:root \{\n {2}--brand-red: #c00000;\n\}\n\nbody/);
    assert.equal(designFiles({ draft: { ...DRAFT, name: '*/' } }).find((x) => x.path === 'styles/styles.css').content.split('\n')[0], '/* Stardust Live: the design system "A new direction", version 4 */');
  });
  test('the draft\'s design/ (text only), its CSS added to the site\'s stylesheets with its tokens, the approved examples', () => {
    const f = designFiles({ draft: DRAFT, examples: [{ type: 'Home', path: '/', html: PAGE }, { type: 'Product page', path: '/p/x', html: PAGE }, { type: 'Home', path: '/again', html: PAGE }] });
    assert.deepEqual(f.map((x) => [x.path, x.append]), [['design/DESIGN.md', false], ['design/tokens/tokens.json', false], ['design/components/cards.json', false], ['styles/styles.css', true], ['blocks/cards/cards.css', true],
      ['design/examples/home.html', false], ['design/examples/product-page.html', false]]);
    const styles = f.find((x) => x.path === 'styles/styles.css').content;
    assert.match(styles, /^\/\* Stardust Live: the design system "Warmer", version 4 \*\/\n:root \{\n {2}--brand-red: #c00000;\n\}\n\nbody \{ color: var\(--brand-red\); \}\n$/);
    assert.equal(exampleFile('Article / News'), 'design/examples/article-news.html'); assert.ok(designFilesOk(f));
  });
  test('what a push refuses: a path outside design/ and the stylesheets, a picture or a script in design/, an example or CSS that runs', () => {
    const ok = { path: 'design/DESIGN.md', content: '# x' };
    for (const bad of [{ path: 'scripts/scripts.js', content: '' }, { path: 'design/logo.svg', content: '<svg/>' }, { path: 'design/../x.md', content: '' }, { path: 'blocks/cards/other.css', content: '' },
      { path: 'design/examples/home.html', content: '<body><script>x()</script></body>' }, { path: 'design/examples/home.html', content: '<img src=x onerror=y>' }, { path: 'styles/styles.css', content: '@import url(x.css);' }])
      assert.equal(designFilesOk([ok, bad]), false, bad.path + bad.content);
    assert.equal(designFilesOk([]), false); assert.ok(designFilesOk([ok, { path: 'blocks/cards/cards.css', content: '.cards{}' }]));
  });
});

// GitHub as a map of calls, for writeDesign
const fakeGh = ({ branch = null, styles = 'body { margin: 0; }', prTaken = false } = {}) => { const calls = []; const gh = async (m, p, b) => { calls.push([m, p.replace(/\?.*$/, ''), b]);
  if (m === 'GET' && p === '/repos/example/demo/git/ref/heads/sl-design-warmer') { if (!branch) throw Object.assign(new Error('no'), { status: 404 }); return { object: { sha: 'headsha' } }; }
  if (m === 'GET' && p === '/repos/example/demo/git/commits/headsha') return { message: branch };
  if (m === 'GET' && p === '/repos/example/demo/git/ref/heads/main') return { object: { sha: 'mainsha' } };
  if (m === 'GET' && p === '/repos/example/demo/git/commits/mainsha') return { tree: { sha: 'tree0' } };
  if (m === 'GET' && p.startsWith('/repos/example/demo/contents/styles/styles.css')) return { content: Buffer.from(styles).toString('base64') };
  if (m === 'GET' && p.startsWith('/repos/example/demo/contents/')) throw Object.assign(new Error('no'), { status: 404 });
  if (m === 'GET' && p.startsWith('/repos/example/demo/pulls')) return [{ html_url: 'https://github.com/example/demo/pull/3' }];
  if (m === 'POST' && p.endsWith('/git/trees')) return { sha: 'newtree' }; if (m === 'POST' && p.endsWith('/git/commits')) return { sha: 'newcommit' };
  if (m === 'POST' && p.endsWith('/pulls')) { if (prTaken) throw Object.assign(new Error('exists'), { status: 422 }); return { html_url: 'https://github.com/example/demo/pull/9' }; } return {}; }; return { gh, calls }; };
const site = { org: 'example', site: 'demo', ref: 'main' };

describe('pushed to the design branch (writeDesign)', () => {
  test('a new branch from the site\'s ref: one commit, the site\'s stylesheet kept with the draft\'s part after it, a new one alone, its pull request', async () => {
    const files = designFiles({ draft: DRAFT, examples: [{ type: 'Home', path: '/', html: PAGE }] }); const { gh, calls } = fakeGh();
    const r = await writeDesign({ site, name: 'Warmer', files, title: 'Design system: Warmer', body: 'b', gh, day: '2026-12-17' });
    assert.deepEqual([r.branch, r.pr, r.left], ['sl-design-warmer', 'https://github.com/example/demo/pull/9', []]); assert.ok(r.files.includes('design/examples/home.html'));
    const tree = calls.find((c) => c[1].endsWith('/git/trees'))[2]; assert.equal(tree.base_tree, 'tree0'); const by = Object.fromEntries(tree.tree.map((t) => [t.path, t.content]));
    assert.match(by['styles/styles.css'], /^body \{ margin: 0; \}\n\n\/\* Stardust Live: the design system "Warmer", version 4 \*\/\n:root/); assert.match(by['blocks/cards/cards.css'], /^\/\* Stardust Live[^\n]*\n\.cards \{ gap: 8px; \}\n$/);
    const commit = calls.find((c) => c[0] === 'POST' && c[1].endsWith('/git/commits'))[2]; assert.deepEqual(commit.parents, ['mainsha']); assert.match(commit.message, /^Design system: Warmer\n\nSaved from Stardust Live \(2026-12-17\)$/);
    assert.ok(calls.some((c) => c[0] === 'POST' && c[1].endsWith('/git/refs'))); assert.equal(calls.find((c) => c[0] === 'POST' && c[1].endsWith('/pulls'))[2].head, 'sl-design-warmer');
  });
  test('pushed again: its branch written again from the site\'s ref, its open pull request kept; a branch Stardust did not make, or no token, refused', async () => {
    const again = fakeGh({ branch: 'Design system: Warmer\n\nSaved from Stardust Live (2026-12-16)', prTaken: true });
    const r = await writeDesign({ site, name: 'Warmer', files: [{ path: 'design/DESIGN.md', content: '# x' }], gh: again.gh }); assert.equal(r.pr, 'https://github.com/example/demo/pull/3');
    assert.deepEqual(again.calls.find((c) => c[0] === 'PATCH')[2], { sha: 'newcommit', force: true }); assert.deepEqual(again.calls.find((c) => c[0] === 'POST' && c[1].endsWith('/git/commits'))[2].parents, ['mainsha']);
    assert.equal((await writeDesign({ site, name: 'Warmer', files: [{ path: 'design/DESIGN.md', content: '# x' }], gh: fakeGh({ branch: 'someone else\'s work' }).gh })).status, 409);
    assert.equal((await writeDesign({ site, name: 'Warmer', files: [{ path: 'design/DESIGN.md', content: '# x' }], gh: null })).status, 428);
    assert.equal((await writeDesign({ site, name: 'Warmer', files: [{ path: 'scripts/x.js', content: '' }], gh: fakeGh().gh })).status, 400);
  });
});

describe('the prompt for the whole site (decision 18)', () => {
  test('filled with the site, the branch, the page types and their examples; the setup a deployment names', () => {
    const p = designPrompt({ siteUrl: 'https://main--demo--example.aem.page/', org: 'example', site: 'demo', branch: 'sl-design-warmer', types: [{ name: 'Home', example: '/' }, { name: 'Product page', example: '/p/x' }] });
    assert.match(p, /^Apply an approved redesign to a whole website with the stardust skills\.\n\nSetup, once, in Claude Code: \/plugin marketplace add adobe\/skills/);
    for (const want of [/The site: https:\/\/main--demo--example\.aem\.page\/ \(Edge Delivery: example\/demo, content in DA at \/example\/demo\)\./, /branch sl-design-warmer of github\.com\/example\/demo/,
      /each with the page that stands for it: Home: \/, Product page: \/p\/x\./, /1\. Clone the repository at sl-design-warmer/, /example\/demo-redesign/, /Preview only: never publish/]) assert.match(p, want);
    assert.match(designPrompt({ siteUrl: 'u', org: 'o', site: 's', branch: 'b', setup: 'Setup: ours.' }), /\n\nSetup: ours\.\n\n/); assert.ok(DEFAULT_SETUP.includes('stardust@adobe-skills'));
    assert.match(designBody({ draft: DRAFT, examples: [{ type: 'Home', path: '/' }], site }), /"Warmer" \(version 4\)[\s\S]*Home \(\/\)/);
    // (its last sentence names no window or menu: where the prompt is holds in both interfaces)
    assert.match(designBody({ draft: DRAFT, examples: [], site }), /migrated with the stardust skills: the prompt for that is in Stardust Live, with this design\.$/); assert.doesNotMatch(designBody({ draft: DRAFT, examples: [], site }), /menu/);
  });
});

describe('pushed: through the API, with GitHub access only', () => {
  const URL = 'https://main--demo--example.aem.page/attend';
  const PEOPLE = { ana: { email: 'ana@example.com', name: 'Ana', userId: 'U_ANA', via: 'session' }, ben: { email: 'ben@example.com', name: 'Ben', userId: 'U_BEN', via: 'session' } };
  const TOK = { ana: 'ghp_anaTOKEN000000000000000000000', ben: 'ghp_benTOKEN000000000000000000000' };
  const github = async (url, init) => { const tok = String(init?.headers?.authorization || '').replace(/^Bearer /, ''); if (!/\/repos\/example\/demo$/.test(url)) return new Response('{}', { status: 404 });
    return Response.json({ permissions: { push: tok === TOK.ana, pull: true } }); };
  const handlerWith = (modules = []) => createHandler({ modules, auth: { config: { required: true, signIn: null }, user: async (ctx, req) => PEOPLE[req.body?.who] || { email: '', name: '', first: '', via: 'anonymous' } } });
  const as = (h, ctx, who, route, body = {}, gh = null) => h({ method: 'POST', route, body: { url: URL, who, space: `sp_${who}1`, ...body }, query: {}, ...(gh ? { ghToken: gh } : {}) }, ctx);
  const setup = async (modules) => { const h = handlerWith(modules); const ctx = { ...makeCtx({ seed: { 'blockusage2:example/demo': { usage: {}, where: { cards: ['/'] }, content: [{ path: '/' }], at: new Date().toISOString() } } }), db: nodeDb(':memory:'), ghFetch: github };
    await as(h, ctx, 'ana', 'design/upload', { files: { 'DESIGN.md': '# Warm\n', 'tokens/tokens.json': JSON.stringify(TOKENS) } }); const id = (await as(h, ctx, 'ana', 'design/draft/new', { name: 'Warmer' })).body.draft.id;
    // an approved example, as a migration leaves it (the model's part is migrate.test.mjs's)
    const { draftStore } = await import('../src/draft.mjs'); await draftStore(ctx).savePage('example/demo', id, { path: '/', version: 1, at: new Date().toISOString(), by: 'Ana', status: 'approved', type: 'Home', html: PAGE, notes: [], checks: [], drawn: [] });
    for (const w of ['ana', 'ben']) await as(h, ctx, w, 'memory/site/access', {}, TOK[w]); return { h, ctx, id }; };
  test('the plan with access (the files, the examples, the branch); without it, refused in plain words; the push kept, then named by the prompt', async () => {
    const { h, ctx, id } = await setup();
    const no = await as(h, ctx, 'ben', 'design/draft/push/plan', { id }); assert.equal(no.status, 403); assert.match(no.body.error, /needs push access to example\/demo/);
    const plan = (await as(h, ctx, 'ana', 'design/draft/push/plan', { id })).body;
    assert.deepEqual([plan.name, plan.branch, plan.version, plan.title], ['Warmer', 'sl-design-warmer', 1, 'Design system: Warmer']); assert.deepEqual(plan.examples, [{ type: 'Home', path: '/', file: 'design/examples/home.html' }]);
    assert.ok(plan.files.some((f) => f.path === 'design/examples/home.html' && f.content.startsWith('<body>'))); assert.ok(plan.files.some((f) => f.path === 'styles/styles.css' && f.append)); assert.ok(designFilesOk(plan.files));
    let p = (await as(h, ctx, 'ben', 'design/draft/prompt', { id })).body; assert.equal(p.pushed, null); assert.match(p.prompt, /branch sl-design-warmer of github\.com\/example\/demo[\s\S]*Home: \//);
    assert.equal((await as(h, ctx, 'ana', 'design/draft/pushed', { id, branch: 'sl-other', pr: '' })).status, 400);
    assert.equal((await as(h, ctx, 'ana', 'design/draft/pushed', { id, branch: 'sl-design-warmer', pr: 'https://github.com/someone/else/pull/1' })).status, 400);
    assert.equal((await as(h, ctx, 'ben', 'design/draft/pushed', { id, branch: 'sl-design-warmer', pr: 'https://github.com/example/demo/pull/9' })).status, 403);
    const k = (await as(h, ctx, 'ana', 'design/draft/pushed', { id, branch: 'sl-design-warmer', pr: 'https://github.com/example/demo/pull/9', version: 1, via: 'browser' })).body.pushed;
    assert.deepEqual([k.branch, k.pr, k.version, k.via, k.examples], ['sl-design-warmer', 'https://github.com/example/demo/pull/9', 1, 'browser', ['/']]);
    p = (await as(h, ctx, 'ben', 'design/draft/prompt', { id })).body; assert.equal(p.pushed.pr, 'https://github.com/example/demo/pull/9'); assert.ok(p.prompt.includes(DEFAULT_SETUP));
  });
  // design/draft/push/plan takes the version the caller saw (base, optional): a change made elsewhere between the caller's read of the
  // draft and the plan does not go with the save unseen. Given and not the draft's version: 409 with the draft's version, nothing
  // planned, so nothing written (the push writes the plan's files and reads nothing else). Not given: the plan as it was.
  test('the plan on the draft the caller saw: a base that is not the draft\'s version is refused with the draft\'s version, nothing planned or kept', async () => {
    const { h, ctx, id } = await setup(); const { draftStore } = await import('../src/draft.mjs'); const SAID = (n) => ({ error: `The draft has changed since you saw it: it is at version ${n}.`, version: n });
    const none = await as(h, ctx, 'ana', 'design/draft/push/plan', { id }); const right = await as(h, ctx, 'ana', 'design/draft/push/plan', { id, base: 1 }); const nul = await as(h, ctx, 'ana', 'design/draft/push/plan', { id, base: null });
    // with no base the plan is the one of before: its fields, no other; the right base (and none said) plans the same, byte for byte
    assert.deepEqual([none.status, right.status, nul.status], [200, 200, 200]); assert.deepEqual(Object.keys(none.body), ['name', 'branch', 'version', 'title', 'body', 'files', 'examples']);
    assert.equal(JSON.stringify(right.body), JSON.stringify(none.body)); assert.equal(JSON.stringify(nul.body), JSON.stringify(none.body));
    // someone else changes the draft after this tab read it at version 1
    await as(h, ctx, 'ben', 'design/draft/change', { id, changes: [{ token: 'color.brand', value: '#0a7d5a' }] }); const before = (await as(h, ctx, 'ana', 'design/draft', { id })).body; assert.equal(before.draft.version, 2);
    const no = await as(h, ctx, 'ana', 'design/draft/push/plan', { id, base: 1 }); assert.equal(no.status, 409); assert.deepEqual(no.body, SAID(2), 'no file, no branch, no title: nothing a push could write');
    assert.deepEqual((await as(h, ctx, 'ana', 'design/draft', { id })).body, before); assert.deepEqual(await draftStore(ctx).pushes('example/demo', id), []); assert.equal((await as(h, ctx, 'ana', 'design/draft/prompt', { id })).body.pushed, null);
    for (const base of ['abc', '', 0, -1, 1, 2.5, [2], true, {}, '2.0']) { const r = await as(h, ctx, 'ana', 'design/draft/push/plan', { id, base }); assert.equal(r.status, 409, JSON.stringify(base)); assert.deepEqual(r.body, SAID(2), JSON.stringify(base)); }
    // the caller reads the draft, sees version 2, and saves that: the plan is of the version it names
    const yes = (await as(h, ctx, 'ana', 'design/draft/push/plan', { id, base: 2 })).body; assert.equal(yes.version, 2); assert.match(yes.files.find((f) => f.path === 'styles/styles.css').content, /--brand-red: #0a7d5a/); assert.match(yes.body, /\(version 2\)/);
    assert.equal(JSON.stringify((await as(h, ctx, 'ana', 'design/draft/push/plan', { id, base: '2' })).body), JSON.stringify(yes));
    // with no base the plan takes the draft as it is now, as before (nothing is refused that was not)
    assert.equal(JSON.stringify((await as(h, ctx, 'ana', 'design/draft/push/plan', { id })).body), JSON.stringify(yes));
    // the refusals of before keep their place and their words: no access is said before the base is looked at
    const ben = await as(h, ctx, 'ben', 'design/draft/push/plan', { id, base: 1 }); assert.equal(ben.status, 403); assert.match(ben.body.error, /needs push access to example\/demo/); assert.equal('version' in ben.body, false);
    assert.deepEqual([(await as(h, ctx, 'ana', 'design/draft/push/plan', { id: 'ds_nosuchdraft', base: 1 })).status, (await as(h, ctx, 'ana', 'design/draft/push/plan', { id: 'ds_nosuchdraft', base: 1 })).body], [404, { error: 'No such draft.' }]);
    // what was written is kept whatever the draft did since: the record of a push names the version pushed, and takes no base
    const k = await as(h, ctx, 'ana', 'design/draft/pushed', { id, branch: 'sl-design-warmer', pr: '', version: 1, via: 'browser', base: 1 }); assert.equal(k.status, 200); assert.deepEqual([k.body.pushed.version, k.body.pushed.branch], [1, 'sl-design-warmer']);
    assert.deepEqual(Object.keys(k.body.pushed), ['at', 'by', 'branch', 'pr', 'version', 'via', 'examples']);
  });
  test('the setup lines a deployment\'s module names', async () => {
    const { h, ctx, id } = await setup([{ name: 'ours', promptSetup: 'Setup, once: our own lines.' }]);
    assert.match((await as(h, ctx, 'ana', 'design/draft/prompt', { id })).body.prompt, /\n\nSetup, once: our own lines\.\n\n/);
  });
});
