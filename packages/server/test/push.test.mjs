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
import { writeDesign, designFilesOk, designNames, branchOf } from '../src/site-write.mjs';
import { makeCtx } from './helpers.mjs';

const TOKENS = { color: { $type: 'color', brand: { $value: '#c00000', $extensions: { 'com.stardust': { cssName: '--brand-red' } } } } };
const DRAFT = { name: 'Warmer', version: 4, files: { 'DESIGN.md': '# Warm\n', 'tokens/tokens.json': JSON.stringify(TOKENS), 'components/cards.json': '{"name":"cards"}', 'images/logo.svg': '<svg/>' },
  css: { 'styles/styles.css': 'body { color: var(--brand-red); }', 'blocks/cards/cards.css': '.cards { gap: 8px; }' } };
const PAGE = '<body><header></header><main><div><h1>Hello</h1></div></main><footer></footer></body>';

describe('what the design branch holds', () => {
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
    // (made from the version the person saw: one that slipped in between is not saved unseen)
    const old = await as(h, ctx, 'ana', 'design/draft/push/plan', { id, base: 999 }); assert.equal(old.status, 409); assert.equal(old.body.files, undefined); assert.ok(old.body.version >= 1);
    const seen = await as(h, ctx, 'ana', 'design/draft/push/plan', { id, base: old.body.version }); assert.equal(seen.status, 200); assert.equal(seen.body.version, old.body.version);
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
  test('saved with what the plan held, by a request that names it: a page approved between the two is not in it, and the list says so', async () => {
    const { h, ctx, id } = await setup(); const { draftStore } = await import('../src/draft.mjs'); const plan = (await as(h, ctx, 'ana', 'design/draft/push/plan', { id })).body;
    await draftStore(ctx).savePage('example/demo', id, { path: '/x', version: 1, at: new Date().toISOString(), by: 'Ana', status: 'approved', type: 'Other', html: PAGE, notes: [], checks: [], drawn: [] });
    const told = (more) => as(h, ctx, 'ana', 'design/draft/pushed', { id, branch: plan.branch, version: 1, ...more }).then((r) => r.body.pushed.examples);
    assert.deepEqual(await told({ examples: [...plan.examples.map((x) => x.path), '<b>', 7] }), ['/']); assert.deepEqual((await as(h, ctx, 'ana', 'design/drafts', { pushes: true })).body.drafts.find((d) => d.id === id).pushed.examples, ['/']);
    assert.deepEqual(await told({}), ['/', '/x'], 'a request of before: as it was');
  });
  // (GitHub as the writer sees it: the branches and what each holds)
  const hub = () => { const refs = { main: 'c0' }; const commits = { c0: { message: 'start', tree: { sha: 't0' } } }; let n = 0; const prs = {}; const gh = async (m, p, b) => { const ref = /\/git\/ref\/heads\/([^?]+)$/.exec(p)?.[1]; const no = (status) => { throw Object.assign(new Error('no'), { status }); };
    if (ref) return refs[ref] ? { object: { sha: refs[ref] } } : no(404); if (m === 'GET' && /\/git\/commits\//.test(p)) return commits[p.split('/').pop()]; if (p.includes('/contents/')) return no(404); if (m === 'POST' && p.endsWith('/git/trees')) return { sha: 't1' };
    if (m === 'POST' && p.endsWith('/git/commits')) { n += 1; commits[`c${n}`] = b; return { sha: `c${n}` }; } if (m === 'POST' && p.endsWith('/git/refs')) { refs[b.ref.replace('refs/heads/', '')] = b.sha; return {}; } if (m === 'PATCH') { refs[p.split('/heads/')[1]] = b.sha; return {}; }
    if (m === 'POST' && p.endsWith('/pulls')) { if (prs[b.head]) return no(422); prs[b.head] = `https://github.com/example/demo/pull/${Object.keys(prs).length + 1}`; return { html_url: prs[b.head] }; } if (p.includes('/pulls?')) return [{ html_url: prs[decodeURIComponent(p.split(':')[1].split('&')[0])] }]; return {}; }; return { gh, prs, on: (b) => commits[refs[b]]?.message.split('\n')[0] }; };
  for (const db of [true, false]) test(`two designs with like names are two branches, each its own; said saved only while its branch holds it (${db ? 'with' : 'without'} a database)`, async () => {
    const { h, ctx } = await setup(); const c = db ? ctx : { ...ctx, db: null }; const g = hub(); const make = async (name) => (await as(h, c, 'ana', 'design/draft/new', { name })).body.draft.id; const call = (route, body, gh) => as(h, c, 'ana', route, body, gh); if (!db) await call('memory/site/access', {}, TOK.ana);
    const push = async (x) => { const p = await call('design/draft/push/plan', { id: x }); assert.equal(p.status, 200, JSON.stringify(p.body)); const r = await writeDesign({ site, name: p.body.name, files: p.body.files, title: p.body.title, body: p.body.body, gh: g.gh }); assert.equal(r.branch, p.body.branch, 'the plan and the write make one name'); assert.equal((await call('design/draft/pushed', { id: x, branch: r.branch, pr: r.pr, version: p.body.version })).status, 200); return r; };
    const a = await make('Quiet editorial'); const one = await push(a); assert.equal(one.branch, 'sl-design-quiet-editorial'); const b = await make('Quiet, editorial!'); const two = await push(b); assert.equal(two.branch, `sl-design-quiet-editorial-${b.slice(-4)}`); assert.notEqual(two.pr, one.pr);
    assert.equal(g.on(one.branch), 'Design system: Quiet editorial'); assert.equal(g.on(two.branch), 'Design system: Quiet, editorial!'); assert.equal((await push(a)).branch, one.branch, 'again: its own, though another design has its name now'); assert.equal((await push(b)).pr, two.pr); assert.match((await call('design/draft/prompt', { id: b })).body.prompt, new RegExp(`branch ${two.branch} of`));
    // (the first removed: its branch is still not another's)
    await call('design/draft/remove', { id: a }); const d = await make('quiet editorial'); assert.equal((await push(d)).branch, `sl-design-quiet-editorial-${d.slice(-4)}`); assert.equal(g.on(one.branch), 'Design system: Quiet editorial');
    // (two saved on one branch before this: only the later one is said saved, and the other is given a branch of its own)
    const { draftStore } = await import('../src/draft.mjs'); const st = draftStore(c); await st.savePush('example/demo', d, { at: '2999-01-01T00:00:00Z', branch: two.branch, version: 1 }); const list = (await call('design/drafts', { pushes: true })).body.drafts; assert.deepEqual([b, d].map((x) => !!list.find((y) => y.id === x).pushed), [false, true]); assert.equal((await call('design/draft/push/plan', { id: b })).body.branch, `sl-design-quiet-editorial-${b.slice(-6)}`); });
  test('where the site\'s names are long the letters still fit; where they do not, it is refused and says whose the branch is', async () => {
    const long = { org: 'acme-international', site: 'acme-corporate-website' }; const names = designNames(long, 'Warm paper and serif titles', 'ds_mabcdef1234'); assert.deepEqual(names.slice(0, 2).map((x) => x.branch), ['sl-design-warm', 'sl-design-warm-1234']); for (const x of names) assert.equal(branchOf(long, `design ${x.name}`).branch, x.branch); assert.equal(designNames({ org: 'example', site: 'demo' }, 'Warm paper', 'ds_mabcdef1234')[1].name, 'Warm paper 1234');
    const url = 'https://main--a-really-long-site-name-here--a-really-long-organisation.aem.page/'; const { h, ctx } = await setup(); ctx.ghFetch = async () => Response.json({ permissions: { push: true, pull: true } }); const call = (route, body, gh) => as(h, ctx, 'ana', route, { ...body, url }, gh); await call('memory/site/access', {}, TOK.ana); const [a, b] = [(await call('design/draft/new', { name: 'Calm', empty: true })).body.draft.id, (await call('design/draft/new', { name: 'Loud', empty: true })).body.draft.id];
    const p = (await call('design/draft/push/plan', { id: a })).body; assert.ok(p.branch, JSON.stringify(p)); await call('design/draft/pushed', { id: a, branch: p.branch, version: 1 }); const no = await call('design/draft/push/plan', { id: b }); assert.equal(no.status, 409); assert.match(no.body.error, /holds another design, "Calm"/); assert.equal((await call('design/draft/push/plan', { id: a })).status, 200); });
  test('the setup lines a deployment\'s module names', async () => {
    const { h, ctx, id } = await setup([{ name: 'ours', promptSetup: 'Setup, once: our own lines.' }]);
    assert.match((await as(h, ctx, 'ana', 'design/draft/prompt', { id })).body.prompt, /\n\nSetup, once: our own lines\.\n\n/);
  });
});
