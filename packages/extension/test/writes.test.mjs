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
// The background's write operations (writes.js), from the built extension with a stand-in chrome and network: each for the tab's own site only,
// each needing the person's yes in the extension's card, the Adobe token sent to DA and the admin service only and the GitHub token to GitHub
// only, and the codes that send the overlay to the server's path (no card, no token, a page off an Edge Delivery site).
import { test, describe, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process'; import { promisify } from 'node:util';
import { mkdtemp, rm } from 'node:fs/promises'; import os from 'node:os'; import path from 'node:path'; import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const API = 'https://api.stardust.example';
const ADOBE = 'adobe-token-value'; const GH = 'gh-token-value';
const TAB = { id: 5, url: 'https://main--web--acme.aem.page/products/' };
const DOC = '<body><header></header><main><div><h1>Spring</h1><img src="attachment:1" alt=""></div></main><footer></footer></body>';
const BLOCK = { name: 'promo-strip', js: 'export default function decorate() {}', css: '.promo-strip { display: flex; }', contract: { title: 'Promo strip' }, md: '# Promo strip\n' };

const area = (data = {}) => ({ data, async get(k) { if (k == null) return { ...data }; if (typeof k === 'string') return { [k]: data[k] }; return Object.fromEntries(k.map((x) => [x, data[x]])); },
  async set(v) { Object.assign(data, structuredClone(v)); }, async remove(k) { for (const x of [].concat(k)) delete data[x]; } });
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json' } });

// the network: every request kept (its address, method and authorization), DA, the admin service, GitHub and an image answered
function network({ daThere = false, branchTaken = false, sets = null } = {}) { const calls = [];
  const f = async (url, init = {}) => { const u = new URL(url); const m = init.method || 'GET'; calls.push({ url: u.href, host: u.hostname, m, auth: init.headers?.authorization || null, credentials: init.credentials, body: init.body });
    if (u.hostname === 'admin.da.live' && m === 'GET') return new Response('', { status: daThere ? 200 : 404 });
    if (u.hostname === 'admin.da.live' && m === 'PUT') return json({});
    if (u.hostname === 'admin.hlx.page') return json({});
    if (u.href === `${API}/api/variants` && sets) return json({ sets }); // (the server's record of the page's sets, as its variants route answers it)
    if (u.href === `${API}/api/files/1.png`) return new Response(new Uint8Array([1, 2, 3]), { status: 200, headers: { 'content-type': 'image/png' } });
    if (u.hostname === 'api.github.com') { const p = u.pathname;
      if (p.endsWith('/git/ref/heads/main')) return json({ object: { sha: 'base1' } }); if (p.endsWith('/git/commits/base1')) return json({ tree: { sha: 'tree0' } });
      if (p.includes('/contents/blocks/cards/cards.css')) return json({ content: Buffer.from('.cards { display: grid; }\n').toString('base64') }); if (p.includes('/contents/')) return json({ message: 'Not Found' }, 404); if (p.endsWith('/git/trees')) return json({ sha: 'tree1' }); if (p.endsWith('/git/commits')) return json({ sha: 'c1' });
      if (p.endsWith('/git/refs') && m === 'POST') return branchTaken ? json({ message: 'exists' }, 422) : json({}); if (p.includes('/git/ref/heads/sl-')) return json({ object: { sha: 'h1' } }); if (p.endsWith('/git/commits/h1')) return json({ message: 'someone else' });
      if (p.endsWith('/pulls') && m === 'POST') return json({ html_url: 'https://github.com/acme/web/pull/3' }); }
    return json({ message: 'no' }, 404); };
  return { calls, f }; }

describe('the background\'s write operations', () => {
  let out; let tmp; let createWrites;
  before(async () => { tmp = await mkdtemp(path.join(os.tmpdir(), 'sl-ext-writes-')); out = path.join(tmp, 'ext');
    await promisify(execFile)(process.execPath, [path.resolve(HERE, '../build.mjs'), '--out', out]); ({ createWrites } = await import(pathToFileURL(path.join(out, 'writes.js')).href)); });
  after(() => rm(tmp, { recursive: true, force: true }));

  let session; let local; let auth; let said; let net;
  beforeEach(() => { auth = { session: 'as_1', email: 'person@example.com', api: API, exp: Date.now() + 3600e3 };
    session = area({ adobe: { token: ADOBE, api: API, exp: Date.now() + 3600e3 } }); local = area({ gh: { token: GH, login: 'octo' } }); said = [];
    globalThis.chrome = { storage: { session, local } }; net = network(); });
  const writes = (o = {}) => createWrites({ apiBase: async () => API, session: async () => auth, confirm: async (x) => { said.push(x); return { ok: true }; }, fetch: net.f, ...o });
  const run = (w, name, args, tab = TAB) => w.ops[name]({ ...args, url: tab.url }, null, tab, 0);
  const draft = DOC.replace('<img src="attachment:1" alt="">', '');
  const draftsPlan = { kind: 'drafts', docs: ['/drafts/stardust/products/variants/set-a1/bold'], preview: ['/drafts/stardust/products/variants/set-a1/bold'], html: [draft] };

  test('a set\'s drafts: confirmed in the card, written to DA, previewed on the page\'s own address, never published', async () => {
    const w = writes(); const c = await run(w, 'confirmWrites', { plan: draftsPlan });
    assert.ok(c.grant, JSON.stringify(c)); assert.equal(said.length, 1); assert.deepEqual(said[0].plan.docs, draftsPlan.docs); assert.equal(said[0].plan.by, 'person@example.com'); assert.equal(said[0].plan.repo, 'acme/web'); assert.equal(said[0].sender.tab.id, TAB.id);
    const d = await run(w, 'writeDocument', { grant: c.grant, path: draftsPlan.docs[0], html: draft }); assert.deepEqual(d, { path: draftsPlan.docs[0], written: true });
    const put = net.calls.find((x) => x.m === 'PUT'); assert.equal(put.url, 'https://admin.da.live/source/acme/web/drafts/stardust/products/variants/set-a1/bold.html'); assert.equal(await put.body.get('data').text(), draft);
    const p = await run(w, 'preview', { grant: c.grant, paths: draftsPlan.preview }); assert.deepEqual(p.urls, { '/drafts/stardust/products/variants/set-a1/bold': 'https://main--web--acme.aem.page/drafts/stardust/products/variants/set-a1/bold' });
    assert.ok(net.calls.some((x) => x.url === 'https://admin.hlx.page/preview/acme/web/main/drafts/stardust/products/variants/set-a1/bold' && x.m === 'POST')); assert.ok(!net.calls.some((x) => /\/live\//.test(x.url)), 'never published'); });

  // (the new interface's card, docs/NEXT.md: what the page says is in a save)
  test('what the page says is in a save reaches the card clipped, with no character that hides or turns text; nothing written depends on it', async () => {
    const says = [{ name: 'Head\u202eing\u200b', what: `weight 300 \u2192 500\n<b>${'x'.repeat(200)}` }, { name: { a: 1 }, what: 7 }, null, ...Array.from({ length: 9 }, (_, i) => ({ name: `Part ${i}`, what: 'color' }))];
    const w = writes({ hasUi: async () => true }); const c = await run(w, 'confirmWrites', { plan: { ...draftsPlan, says, left: ['a move\u2066: nothing matches', 3] } }); assert.ok(c.grant, JSON.stringify(c)); const { plan } = said[0];
    assert.equal(plan.says.length, 6); assert.equal(plan.more, 4); assert.equal(plan.says[0].name, 'Heading'); assert.ok(plan.says[0].what.startsWith('weight 300 \u2192 500 <b>xx') && plan.says[0].what.length === 140); assert.deepEqual(plan.left, ['a move: nothing matches']); assert.equal(plan.leftN, 1);
    const [id] = Object.keys(session.data).filter((k) => k.startsWith('wgrant:')); assert.ok(!JSON.stringify(session.data[id]).includes('Heading'), 'the grant does not hold it'); });
  test('a plan without those words is as it was; a build without the switch drops them', async () => {
    await run(writes({ hasUi: async () => true }), 'confirmWrites', { plan: draftsPlan }); await run(writes(), 'confirmWrites', { plan: draftsPlan }); await run(writes(), 'confirmWrites', { plan: { ...draftsPlan, says: [{ name: 'a', what: 'b' }], left: ['c'] } });
    assert.deepEqual(said[0].plan, said[1].plan); assert.deepEqual(said[1].plan, said[2].plan); });
  test('rules agreed for the site: the card shows them and the file, GitHub only (no Adobe token needed), the rules pinned', async () => {
    const md = "# Web\n\n## Do's and Don'ts\n\n- Do keep it plain.\n"; const base = net.f;
    net.f = async (url, init = {}) => { const u = new URL(url); if (u.hostname === 'api.github.com' && u.pathname.endsWith('/contents/design/DESIGN.md')) { net.calls.push({ url: u.href, host: u.hostname, m: 'GET', auth: init.headers?.authorization || null }); return json({ content: Buffer.from(md).toString('base64') }); }
      if (u.hostname === 'api.github.com' && u.pathname.includes('/git/ref/heads/sl-design-rules')) { net.calls.push({ url: u.href, host: u.hostname, m: 'GET' }); return json({ message: 'Not Found' }, 404); }
      if (u.hostname === 'api.github.com' && u.pathname.endsWith('/pulls') && (init.method || 'GET') === 'GET') return json([]); return base(url, init); };
    await session.remove('adobe'); const w = writes();
    const c = await run(w, 'confirmWrites', { plan: { kind: 'rules', rules: ['No sticky bars on phones', 'no sticky bars on phones'] } }); assert.ok(c.grant, JSON.stringify(c)); assert.equal(c.branch, 'sl-design-rules');
    assert.deepEqual(said[0].plan.rules, ['No sticky bars on phones']); assert.deepEqual(said[0].plan.code, { branch: 'sl-design-rules', files: ['design/DESIGN.md'], pr: true }); assert.equal(said[0].plan.github, 'octo');
    assert.equal((await run(w, 'writeRules', { grant: c.grant, rules: ['Something else entirely'] })).code, 'not_confirmed', 'only the rules the card showed');
    assert.equal((await run(w, 'writeCode', { grant: c.grant, path: '/products', blocks: [BLOCK] })).code, 'not_confirmed', 'a rules grant writes no code');
    const r = await run(w, 'writeRules', { grant: c.grant, rules: ['No sticky bars on phones'] }); assert.equal(r.pr, 'https://github.com/acme/web/pull/3', JSON.stringify(r)); assert.deepEqual(r.added, ['No sticky bars on phones']);
    const tree = net.calls.find((x) => x.url.endsWith('/git/trees')); assert.match(JSON.parse(tree.body).tree[0].content, /### Agreed in Stardust Live\n\n- No sticky bars on phones \(\d{4}-\d\d-\d\d\)\n$/);
    assert.ok(net.calls.every((x) => x.host === 'api.github.com'), 'GitHub only'); assert.ok(net.calls.filter((x) => x.auth).every((x) => x.auth === `Bearer ${GH}`));
    // a plan of none, and a grant of another kind, write no rules
    assert.equal((await run(w, 'confirmWrites', { plan: { kind: 'rules', rules: ['', '#'] } })).code, 'bad_plan');
    const d = await run(writes(), 'confirmWrites', { plan: draftsPlan }); assert.equal((await run(w, 'writeRules', { grant: d.grant, rules: ['No sticky bars on phones'] })).code, 'not_confirmed'); });

  test('a redesign pushed: the card shows its branch, files and examples, GitHub only, the files pinned; a branch Stardust did not make refused', async () => {
    const files = [{ path: 'design/DESIGN.md', content: '# Warm\n' }, { path: 'styles/styles.css', content: ':root { --x: 1px; }\n', append: true }, { path: 'design/examples/home.html', content: '<body><header></header><main><div>Hi</div></main><footer></footer></body>\n' }];
    const plan = { kind: 'design', name: 'Warmer', version: 3, files, examples: [{ type: 'Home', path: '/' }], title: 'Design system: Warmer', body: 'b' }; const base = net.f; let taken = false;
    net.f = async (url, init = {}) => { const u = new URL(url); if (!taken && u.hostname === 'api.github.com' && u.pathname.includes('/git/ref/heads/sl-design-warmer')) { net.calls.push({ url: u.href, host: u.hostname, m: 'GET', auth: init.headers?.authorization || null }); return json({ message: 'Not Found' }, 404); } return base(url, init); };
    await session.remove('adobe'); const w = writes();
    const c = await run(w, 'confirmWrites', { plan }); assert.ok(c.grant, JSON.stringify(c)); assert.equal(c.branch, 'sl-design-warmer');
    assert.deepEqual(said[0].plan.code, { branch: 'sl-design-warmer', files: ['design/DESIGN.md', 'styles/styles.css (added to)', 'design/examples/home.html'], pr: true }); assert.deepEqual(said[0].plan.examples, [{ type: 'Home', path: '/' }]); assert.equal(said[0].plan.github, 'octo');
    assert.equal((await run(w, 'writeDesign', { grant: c.grant, files: [...files, { path: 'design/x.md', content: 'more' }] })).code, 'not_confirmed', 'only the files the card showed');
    assert.equal((await run(w, 'writeRules', { grant: c.grant, rules: ['x y z'] })).code, 'not_confirmed', 'a design grant writes no rules');
    const r = await run(w, 'writeDesign', { grant: c.grant, files, title: 'Design system: Warmer', body: 'b' }); assert.equal(r.pr, 'https://github.com/acme/web/pull/3', JSON.stringify(r)); assert.equal(r.branch, 'sl-design-warmer');
    const tree = JSON.parse(net.calls.find((x) => x.url.endsWith('/git/trees')).body).tree; assert.deepEqual(tree.map((t) => t.path), files.map((f) => f.path)); assert.equal(tree[1].content, ':root { --x: 1px; }\n');
    assert.ok(net.calls.every((x) => x.host === 'api.github.com'), 'GitHub only'); assert.ok(net.calls.filter((x) => x.auth).every((x) => x.auth === `Bearer ${GH}`));
    taken = true; const again = await run(w, 'confirmWrites', { plan }); assert.match((await run(w, 'writeDesign', { grant: again.grant, files, title: 'Design system: Warmer', body: 'b' })).error, /was not made by Stardust Live/);
    assert.equal((await run(w, 'confirmWrites', { plan: { ...plan, files: [{ path: 'scripts/scripts.js', content: '' }] } })).code, 'bad_plan'); });

  test('a pull request is opened with the words the card was shown: made from the pieces the yes is kept for', async () => {
    const page = '/drafts/stardust/products/variants/set-a1/bold'; const plan = { kind: 'code', path: '/products', set: 'set-a1', blocks: [{ ...BLOCK, note: 'a strip of offers' }], looks: [], pages: [page] }; const args = { path: '/products', set: 'set-a1', blocks: plan.blocks, looks: [] };
    const w = writes(); const c = await run(w, 'confirmWrites', { plan }); assert.ok(c.grant, JSON.stringify(c)); const { pull } = said[0].plan.code;
    assert.equal(pull.title, 'Page variants: new block promo-strip'); assert.ok(pull.body.includes('- the new block `promo-strip`: a strip of offers') && pull.body.includes(`https://main--web--acme.aem.page${page}`), pull.body);
    assert.equal((await run(w, 'writeCode', { grant: c.grant, ...args })).branch, c.branch); net.calls.length = 0;
    for (const blocks of [[{ ...BLOCK, name: 'other-strip', note: 'a strip of offers' }], [{ ...BLOCK, note: 'other words' }], []]) assert.equal((await run(w, 'openPullRequest', { grant: c.grant, ...args, branch: c.branch, blocks })).code, 'not_confirmed');
    assert.equal(net.calls.length, 0, 'GitHub is not asked');
    const r = await run(w, 'openPullRequest', { grant: c.grant, ...args, branch: c.branch }); assert.equal(r.pr, 'https://github.com/acme/web/pull/3', JSON.stringify(r));
    const sent = JSON.parse(net.calls.find((x) => x.url.endsWith('/pulls') && x.m === 'POST').body); assert.equal(sent.title, pull.title); assert.equal(sent.body, pull.body);
    // a block's own code: its words too
    said.length = 0; const look = { block: 'cards', class: 'warm', css: '.cards.warm { color: red; }', note: 'warmer' }; const b = await run(w, 'confirmWrites', { plan: { kind: 'block', block: 'cards', looks: [look], revisions: [], pages: ['/products'] } }); assert.ok(b.grant, JSON.stringify(b));
    assert.equal(said[0].plan.code.pull.title, 'The cards block: new look warm (cards)'); assert.ok(said[0].plan.code.pull.body.includes('- the `warm` look of `cards`: warmer'));
    net.calls.length = 0; assert.equal((await run(w, 'openPullRequest', { grant: b.grant, block: 'cards', branch: b.branch, looks: [{ ...look, note: 'other words' }], revisions: [] })).code, 'not_confirmed'); assert.equal(net.calls.length, 0);
    await run(w, 'openPullRequest', { grant: b.grant, block: 'cards', branch: b.branch, looks: [look], revisions: [] }); assert.equal(JSON.parse(net.calls.find((x) => x.url.endsWith('/pulls') && x.m === 'POST').body).body, said[0].plan.code.pull.body); });
  test('a redesign is pushed with the title and the text the card was shown', async () => {
    const files = [{ path: 'design/DESIGN.md', content: '# Warm\n' }]; const words = { title: 'Design system: Warmer', body: 'What changed, as the card shows it.' }; const base = net.f;
    net.f = async (url, init = {}) => { const u = new URL(url); if (u.hostname === 'api.github.com' && u.pathname.includes('/git/ref/heads/sl-design-warmer')) return json({ message: 'Not Found' }, 404); return base(url, init); };
    const w = writes(); const c = await run(w, 'confirmWrites', { plan: { kind: 'design', name: 'Warmer', files, ...words } }); assert.ok(c.grant, JSON.stringify(c)); assert.deepEqual(said[0].plan.pull, words);
    for (const other of [{ title: 'Another title' }, { body: 'Other words' }, { title: undefined, body: undefined }]) assert.equal((await run(w, 'writeDesign', { grant: c.grant, files, ...words, ...other })).code, 'not_confirmed');
    assert.equal(net.calls.length, 0, 'GitHub is not asked');
    const r = await run(w, 'writeDesign', { grant: c.grant, files, ...words }); assert.equal(r.pr, 'https://github.com/acme/web/pull/3', JSON.stringify(r));
    const sent = JSON.parse(net.calls.find((x) => x.url.endsWith('/pulls') && x.m === 'POST').body); assert.equal(sent.title, words.title); assert.equal(sent.body, words.body);
    // a plan that names no title has the one the push makes from its name, and the card is shown it
    said.length = 0; await run(w, 'confirmWrites', { plan: { kind: 'design', name: 'Warmer', files } }); assert.deepEqual(said[0].plan.pull, { title: 'Design system: Warmer', body: '' }); });
  test('a target that is not the tab\'s site is refused', async () => {
    const w = writes();
    assert.equal((await run(w, 'confirmWrites', { plan: draftsPlan }, { id: 5, url: 'https://www.example.com/products/' })).code, 'no_site', 'a page off an Edge Delivery site');
    assert.equal((await run(w, 'confirmWrites', { plan: { ...draftsPlan, site: { org: 'other', site: 'web' } } })).code, 'not_this_site');
    const c = await run(w, 'confirmWrites', { plan: draftsPlan }); net.calls.length = 0;
    assert.equal((await run(w, 'writeDocument', { grant: c.grant, path: '/drafts/stardust/products/variants/set-a1/other', html: draft })).code, 'not_confirmed', 'a path the card did not show');
    assert.equal((await run(w, 'writeDocument', { grant: c.grant, path: draftsPlan.docs[0], html: draft }, { id: 6, url: TAB.url })).code, 'not_confirmed', 'another tab');
    assert.equal((await run(w, 'writeDocument', { grant: c.grant, path: draftsPlan.docs[0], html: draft }, { id: 5, url: 'https://main--shop--other.aem.page/' })).code, 'not_confirmed', 'the tab now on another site');
    assert.equal((await run(w, 'preview', { grant: c.grant, paths: ['/'] })).code, 'not_confirmed');
    assert.equal(net.calls.length, 0, 'nothing sent');
    assert.equal((await run(w, 'confirmWrites', { plan: { kind: 'drafts', docs: ['/../../other/site/x'] } })).code, 'bad_plan');
    assert.equal((await run(w, 'confirmWrites', { plan: { kind: 'drafts', docs: ['/products/page'] } })).code, 'bad_plan', 'a set writes under variants/ only'); });

  test('a yes is for the content the plan handed over, written once, its images where the background put them', async () => {
    const [path] = draftsPlan.docs; const w = writes();
    const c = await run(w, 'confirmWrites', { plan: draftsPlan }); assert.ok(c.grant, JSON.stringify(c)); assert.ok(!JSON.stringify(said).includes('Spring'), 'the card is not handed the document');
    const other = await run(w, 'writeDocument', { grant: c.grant, path, html: draft.replace('Spring', 'Free money') }); assert.equal(other.code, 'not_confirmed'); assert.ok(!net.calls.some((x) => x.m === 'PUT'));
    const [a, b] = await Promise.all([run(w, 'writeDocument', { grant: c.grant, path, html: draft }), run(w, 'writeDocument', { grant: c.grant, path, html: draft })]); assert.deepEqual([a, b].filter((x) => x.written).length, 1, 'two at once: one');
    assert.match((await run(w, 'writeDocument', { grant: c.grant, path, html: draft })).error, /written already/); assert.equal(net.calls.filter((x) => x.m === 'PUT').length, 1);
    const p = await run(w, 'confirmWrites', { plan: { kind: 'page', docs: ['/products/spring'], preview: ['/products/spring'], images: 1, pictures: [{ n: 1, url: `${API}/api/files/1.png` }], html: [DOC] } }); await run(w, 'writeImages', { grant: p.grant, images: [{ n: 1, url: `${API}/api/files/1.png` }] }); net.calls.length = 0;
    assert.equal((await run(w, 'writeDocument', { grant: p.grant, path: '/products/spring', html: DOC, placed: { 1: 'https://content.da.live/acme/web/elsewhere.png' } })).written, true);
    const put = await net.calls.find((x) => x.m === 'PUT').body.get('data').text(); assert.ok(/content\.da\.live\/acme\/web\//.test(put) && !put.includes('elsewhere'), put); });
  test('a plan hands over what each document holds, in every build: without it there is no card', async () => {
    const [path] = draftsPlan.docs; const bare = { kind: 'drafts', docs: [path], preview: [path] };
    for (const w of [writes(), writes({ hasUi: async () => true })]) { assert.equal((await run(w, 'confirmWrites', { plan: bare })).code, 'bad_plan'); assert.equal((await run(w, 'confirmWrites', { plan: { ...bare, html: [''] } })).code, 'bad_plan'); }
    assert.equal(said.length, 0, 'no card'); assert.equal((await run(writes(), 'confirmWrites', { plan: { kind: 'page', docs: ['/products/spring'], preview: ['/products/spring'], images: 1, html: [DOC] } })).code, 'bad_plan', 'pictures counted and not named'); assert.equal(said.length, 0); });
  test('the card is shown a digest of every document and of the pictures\' addresses, and the yes is kept for those digests', async () => {
    const w = writes(); const pictures = [{ n: 1, url: `${API}/api/files/1.png`, label: 'a hill' }]; const c = await run(w, 'confirmWrites', { plan: { kind: 'page', docs: ['/products/spring'], preview: ['/products/spring'], images: 1, pictures, html: [DOC] } }); assert.ok(c.grant, JSON.stringify(c));
    const { plan } = said[0]; assert.match(plan.sums['/products/spring'], /^[0-9a-f]{40}$/); assert.match(plan.pictures, /^[0-9a-f]{40}$/); assert.equal(plan.images, 1);
    const g = session.data[`wgrant:${c.grant}`]; assert.deepEqual(g.sums, plan.sums); assert.equal(g.pictures, plan.pictures);
    const d = await run(w, 'confirmWrites', { plan: { kind: 'page', docs: ['/products/spring'], preview: ['/products/spring'], images: 1, pictures, html: [DOC.replace('Spring', 'Summer')] } }); assert.notEqual(said[1].plan.sums['/products/spring'], plan.sums['/products/spring'], 'other content, another digest'); assert.ok(d.grant); });
  test('a yes takes the pictures the plan named, once, and each document once', async () => {
    const w = writes(); const pictures = [{ n: 1, url: `${API}/api/files/1.png` }]; const plan = { kind: 'page', docs: ['/products/spring'], preview: ['/products/spring'], images: 1, pictures, html: [DOC] }; const c = await run(w, 'confirmWrites', { plan });
    assert.equal((await run(w, 'writeImages', { grant: c.grant, images: [{ n: 1, url: `${API}/api/files/2.png` }] })).code, 'not_confirmed', 'another address'); assert.equal((await run(w, 'writeImages', { grant: c.grant, images: [] })).code, 'not_confirmed', 'fewer than named');
    assert.ok(!net.calls.some((x) => x.m === 'PUT'), 'nothing written yet');
    const [a, b] = await Promise.all([run(w, 'writeImages', { grant: c.grant, images: pictures }), run(w, 'writeImages', { grant: c.grant, images: pictures })]); assert.equal([a, b].filter((x) => x.placed).length, 1, 'two at once: one'); assert.equal([a, b].filter((x) => x.code === 'not_confirmed').length, 1);
    assert.equal((await run(w, 'writeImages', { grant: c.grant, images: pictures })).code, 'not_confirmed', 'a second time'); assert.equal(net.calls.filter((x) => x.m === 'PUT').length, 1, 'one picture written');
    assert.equal((await run(w, 'writeDocument', { grant: c.grant, path: '/products/spring', html: DOC.replace('Spring', 'Summer') })).code, 'not_confirmed', 'other content at the confirmed path');
    assert.equal((await run(w, 'writeDocument', { grant: c.grant, path: '/products/spring', html: DOC })).written, true); assert.match((await run(w, 'writeDocument', { grant: c.grant, path: '/products/spring', html: DOC })).error, /written already/);
    assert.equal(net.calls.filter((x) => x.m === 'PUT').length, 2, 'the picture and the document, each once');
    // a page of more than twenty pictures: the first twenty are the plan's and the write's, as before
    const many = Array.from({ length: 23 }, (_, i) => ({ n: i + 1, url: `${API}/api/files/1.png` })); said.length = 0; const m = await run(w, 'confirmWrites', { plan: { ...plan, docs: ['/products/summer'], preview: [], images: 23, pictures: many } }); assert.ok(m.grant, JSON.stringify(m)); assert.equal(said[0].plan.images, 20);
    assert.equal(Object.keys((await run(w, 'writeImages', { grant: m.grant, images: many })).placed).length, 20); });
  test('a write DA refused can be tried again with the same yes', async () => {
    const [path] = draftsPlan.docs; let no = true; const f = async (url, init) => (no && init?.method === 'PUT' ? new Response('', { status: 503 }) : net.f(url, init)); const w = writes({ fetch: f }); const c = await run(w, 'confirmWrites', { plan: draftsPlan });
    assert.equal((await run(w, 'writeDocument', { grant: c.grant, path, html: draft })).code, 'da'); no = false; assert.equal((await run(w, 'writeDocument', { grant: c.grant, path, html: draft })).written, true); });
  test('refused without the person\'s yes: no card in this build, a no, no grant, an ended grant', async () => {
    assert.equal((await run(writes({ confirm: null }), 'confirmWrites', { plan: draftsPlan })).code, 'no_confirm');
    assert.equal((await run(writes({ confirm: async () => null }), 'confirmWrites', { plan: draftsPlan })).code, 'no_confirm');
    const no = writes({ confirm: async () => ({ ok: false }) }); assert.equal((await run(no, 'confirmWrites', { plan: draftsPlan })).code, 'not_confirmed');
    const w = writes(); for (const name of ['writeDocument', 'writeImages', 'preview', 'writeCode', 'openPullRequest']) assert.equal((await run(w, name, { grant: 'made-up', path: draftsPlan.docs[0], html: draft, paths: draftsPlan.docs })).code, 'not_confirmed', name);
    let t = Date.now(); const later = writes({ now: () => t }); const c = await run(later, 'confirmWrites', { plan: draftsPlan }); t += 11 * 60e3;
    assert.equal((await run(later, 'writeDocument', { grant: c.grant, path: draftsPlan.docs[0], html: draft })).code, 'not_confirmed', 'ten minutes, then asked again');
    assert.ok(!net.calls.some((x) => x.host === 'admin.da.live' && x.m === 'PUT')); });

  test('the Adobe token goes to DA and the admin service only; the GitHub token to GitHub only; neither with the page\'s cookies', async () => {
    const w = writes(); const c = await run(w, 'confirmWrites', { plan: { kind: 'page', docs: ['/products/spring'], preview: ['/products/spring'], images: 1, pictures: [{ n: 1, url: `${API}/api/files/1.png`, label: 'spring' }], blocks: [BLOCK], html: [DOC] } });
    assert.ok(c.grant); assert.equal(c.branch, 'sl-products-spring');
    const im = await run(w, 'writeImages', { grant: c.grant, images: [{ n: 1, url: `${API}/api/files/1.png`, label: 'spring' }] }); assert.match(im.placed[1], /^https:\/\/content\.da\.live\/acme\/web\/media\/stardust-live\/[0-9a-f]{20}\.png$/);
    assert.equal((await run(w, 'writeDocument', { grant: c.grant, path: '/products/spring', html: DOC, placed: im.placed })).written, true);
    const code = await run(w, 'writeCode', { grant: c.grant, path: '/products/spring', blocks: [BLOCK] }); assert.equal(code.branch, 'sl-products-spring', JSON.stringify(code));
    await run(w, 'preview', { grant: c.grant, paths: ['/products/spring'], branch: code.branch });
    for (const x of net.calls) { if (x.auth === `Bearer ${ADOBE}`) assert.ok(['admin.da.live', 'admin.hlx.page'].includes(x.host), x.url); if (x.auth === `Bearer ${GH}`) assert.equal(x.host, 'api.github.com', x.url); assert.equal(x.credentials, 'omit', x.url); }
    assert.equal(net.calls.find((x) => x.host === 'api.stardust.example').auth, null, 'the image read carries no token');
    assert.ok(net.calls.some((x) => x.host === 'admin.da.live' && x.auth === `Bearer ${ADOBE}`)); assert.ok(net.calls.some((x) => x.host === 'api.github.com' && x.auth === `Bearer ${GH}`));
    await assert.rejects(w.adobe('https://evil.example/x'), /DA and the admin service only/); await assert.rejects(w.adobe('http://admin.da.live/source/x'), /only/); await assert.rejects(w.adobe('https://user@admin.da.live/x'), /only/);
    await assert.rejects(w.github(GH)('GET', '@evil.example/x'), /GitHub only/);
    const doc = await net.calls.find((x) => x.m === 'PUT' && x.url.endsWith('/products/spring.html')).body.get('data').text(); assert.match(doc, /<img src="https:\/\/content\.da\.live\/acme\/web\/media\/stardust-live\/[0-9a-f]{20}\.png" alt="">/);
    // an image from anywhere but Stardust or the page's own site is not read
    const c2 = await run(w, 'confirmWrites', { plan: { kind: 'page', docs: ['/products/autumn'], preview: [], images: 1, pictures: [{ n: 1, url: 'https://elsewhere.example/a.png' }], html: [DOC] } }); net.calls.length = 0;
    const bad = await run(w, 'writeImages', { grant: c2.grant, images: [{ n: 1, url: 'https://elsewhere.example/a.png' }] }); assert.equal(bad.placed[1], null); assert.equal(net.calls.length, 0); });

  test('without the Adobe token here (none kept, another server\'s, ending), the overlay is sent to the server\'s path', async () => {
    for (const t of [undefined, { token: ADOBE, api: 'https://other.example', exp: Date.now() + 3600e3 }, { token: ADOBE, api: API, exp: Date.now() + 30e3 }]) {
      session.data.adobe = t; const r = await run(writes(), 'confirmWrites', { plan: draftsPlan }); assert.equal(r.code, 'no_token'); assert.equal(said.length, 0, 'no card'); }
    session.data.adobe = { token: ADOBE, api: API, exp: Date.now() + 3600e3 }; auth = null; assert.equal((await run(writes(), 'confirmWrites', { plan: draftsPlan })).code, 'no_token', 'signed out');
    assert.equal(net.calls.length, 0); });

  test('a new page goes only where no page is; its code on its own sl- branch, never the site\'s own, and only the code the card showed', async () => {
    net = network({ daThere: true }); let w = writes(); let c = await run(w, 'confirmWrites', { plan: { kind: 'page', docs: ['/products/spring'], preview: ['/products/spring'], html: [draft] } });
    assert.equal((await run(w, 'writeDocument', { grant: c.grant, path: '/products/spring', html: draft })).code, 'taken'); assert.ok(!net.calls.some((x) => x.m === 'PUT'));
    net = network(); w = writes(); c = await run(w, 'confirmWrites', { plan: { kind: 'page', docs: ['/main'], preview: ['/main'], blocks: [BLOCK], html: [draft] } }); assert.equal(c.branch, 'sl-main', 'a page called main still gets an sl- branch');
    assert.equal((await run(w, 'writeCode', { grant: c.grant, path: '/main', blocks: [{ ...BLOCK, js: 'alert(1)' }] })).code, 'not_confirmed', 'other code than the card showed');
    assert.equal((await run(w, 'preview', { grant: c.grant, paths: ['/main'], branch: 'main' })).code, 'not_confirmed');
    net = network({ branchTaken: true }); w = writes(); c = await run(w, 'confirmWrites', { plan: { kind: 'page', docs: ['/products/spring'], blocks: [BLOCK], html: [draft] } });
    assert.match((await run(w, 'writeCode', { grant: c.grant, path: '/products/spring', blocks: [BLOCK] })).error, /not made by Stardust Live/); });

  test('a set\'s code: its branch and pull request, as the server writes them; with no GitHub token nothing is written', async () => {
    const plan = { kind: 'code', path: '/products', set: 'set-a1', blocks: [BLOCK], looks: [], pages: ['/drafts/stardust/products/variants/set-a1/bold'] };
    let w = writes(); const c = await run(w, 'confirmWrites', { plan }); assert.equal(c.branch, 'sl-products-set-a1'); assert.deepEqual(said[0].plan.code.files, ['blocks/promo-strip/promo-strip.js', 'blocks/promo-strip/promo-strip.css', 'design/components/promo-strip.json', 'design/components/promo-strip.md']);
    assert.equal(said[0].plan.github, 'octo');
    // the card is shown what each file gets, and which are scripts (new: a new block's module), made from the very pieces the grant pins
    assert.deepEqual(said[0].plan.code.parts.map((x) => x.path), said[0].plan.code.files); const mod = said[0].plan.code.parts.find((x) => x.path === 'blocks/promo-strip/promo-strip.js');
    assert.deepEqual({ state: mod.state, script: mod.script, text: mod.text }, { state: 'new', script: true, text: BLOCK.js }); assert.deepEqual(said[0].plan.code.parts.filter((x) => x.script).map((x) => x.path), ['blocks/promo-strip/promo-strip.js']);
    const r = await run(w, 'writeCode', { grant: c.grant, path: '/products', set: 'set-a1', blocks: [BLOCK] }); assert.equal(r.branch, 'sl-products-set-a1');
    const commit = JSON.parse(net.calls.find((x) => x.url.endsWith('/git/commits') && x.m === 'POST').body); assert.match(commit.message, /^Page variants \/drafts\/stardust\/products\/variants\/set-a1: new block promo-strip\n\nSaved from Stardust Live \(/);
    assert.equal((await run(w, 'openPullRequest', { grant: c.grant, path: '/products', branch: 'main', blocks: [BLOCK] })).code, 'not_confirmed');
    const pr = await run(w, 'openPullRequest', { grant: c.grant, path: '/products', set: 'set-a1', branch: r.branch, blocks: [BLOCK] }); assert.equal(pr.pr, 'https://github.com/acme/web/pull/3');
    const asked = JSON.parse(net.calls.find((x) => x.url.endsWith('/pulls') && x.m === 'POST').body); assert.equal(asked.head, 'sl-products-set-a1'); assert.equal(asked.base, 'main'); assert.match(asked.body, /a set of variants of \/products \(/); assert.match(asked.body, /https:\/\/main--web--acme\.aem\.page\/drafts\/stardust\/products\/variants\/set-a1\/bold/);
    assert.ok(net.calls.some((x) => x.url === 'https://admin.hlx.page/code/acme/web/sl-products-set-a1/*'), 'its code brought to its preview');
    // code that would run what it should not is refused before the card shows it (the server refuses it the same way)
    said.length = 0; const bad = await run(writes(), 'confirmWrites', { plan: { ...plan, blocks: [{ ...BLOCK, js: 'eval(location.hash)' }] } }); assert.equal(bad.code, 'bad_code', JSON.stringify(bad)); assert.equal(said.length, 0, 'no card');
    delete local.data.gh; net = network(); w = writes(); const c2 = await run(w, 'confirmWrites', { plan }); const r2 = await run(w, 'writeCode', { grant: c2.grant, path: '/products', set: 'set-a1', blocks: [BLOCK] });
    assert.equal(r2.branch, null); assert.match(r2.left[0], /stays in Stardust, drawn live/); assert.ok(!net.calls.some((x) => x.host === 'api.github.com'));
    session.data.gh = { token: 'session-only', login: 'octo' }; net = network(); w = writes(); const c3 = await run(w, 'confirmWrites', { plan }); await run(w, 'writeCode', { grant: c3.grant, path: '/products', set: 'set-a1', blocks: [BLOCK] });
    assert.ok(net.calls.filter((x) => x.host === 'api.github.com').every((x) => x.auth === 'Bearer session-only'), 'a GitHub token kept for this browser session only is used too'); });

  test('a changed page saved as a version: its place named here (among the page\'s versions in the site\'s drafts, branch sl-<slug>), its branch made with no new code, the page untouched', async () => {
    const w = writes(); const c = await run(w, 'confirmWrites', { plan: { kind: 'version', name: 'Clearer call', page: '/products/', blocks: [], looks: [], docs: ['/products/page'], html: [draft] } });
    assert.ok(c.grant, JSON.stringify(c)); assert.deepEqual(c.version, { slug: 'clearer-call', path: '/drafts/stardust/products/versions/clearer-call', url: 'https://sl-clearer-call--web--acme.aem.page/drafts/stardust/products/versions/clearer-call' });
    assert.deepEqual(said[0].plan.docs, ['/drafts/stardust/products/versions/clearer-call'], 'its own document, never the page\'s'); assert.equal(said[0].plan.code.branch, 'sl-clearer-call'); assert.deepEqual(said[0].plan.code.files, []); assert.equal(said[0].plan.fresh, true);
    assert.equal((await run(w, 'writeDocument', { grant: c.grant, path: '/products/index', html: draft })).code, 'not_confirmed', 'the page itself is never written');
    assert.equal((await run(w, 'writeDocument', { grant: c.grant, path: c.version.path, html: draft })).written, true);
    const code = await run(w, 'writeCode', { grant: c.grant, path: '/products/', blocks: [], looks: [] }); assert.equal(code.branch, 'sl-clearer-call', JSON.stringify(code));
    const commit = JSON.parse(net.calls.find((x) => x.url.endsWith('/git/commits') && x.m === 'POST').body); assert.equal(commit.tree, 'tree0'); assert.match(commit.message, /^A version of \/products\/: no new code/);
    const p = await run(w, 'preview', { grant: c.grant, paths: [c.version.path], branch: code.branch }); assert.equal(p.urls[c.version.path], c.version.url);
    assert.ok(!net.calls.some((x) => x.m === 'PUT' && !x.url.includes('/drafts/stardust/')), 'the page untouched: nothing is written outside the site\'s drafts');
    const home = await run(writes(), 'confirmWrites', { plan: { kind: 'version', name: 'Clearer call', page: '/', blocks: [], looks: [], html: [draft] } }, { id: 5, url: 'https://main--web--acme.aem.page/' }); assert.equal(home.version.path, '/drafts/stardust/versions/clearer-call', 'the home page\'s versions: at the top of the drafts'); });
  // FEEDBACK.md F30: drafts are kept under /drafts/stardust/; what was made before, beside its page, is still saved where it is
  test('a set\'s drafts: variants only, among the site\'s drafts or (a set from before) beside their page; a set\'s code lists the pages of its own page only', async () => {
    const w = writes(); const before = '/products/variants/set-a1/bold';
    assert.ok((await run(w, 'confirmWrites', { plan: { kind: 'drafts', docs: [before], preview: [before], html: [draft] } })).grant, 'a variant from before');
    for (const d of ['/products/offers', '/drafts/stardust/products/versions/bold', '/drafts/stardust/products/bold']) assert.equal((await run(w, 'confirmWrites', { plan: { kind: 'drafts', docs: [d], preview: [d], html: [draft] } })).code, 'bad_plan', d);
    said.length = 0; const pages = ['/drafts/stardust/products/variants/set-a1/bold', before, '/drafts/stardust/pricing/variants/set-a1/bold', '/pricing/variants/set-a1/bold', '/products/offers'];
    const c = await run(w, 'confirmWrites', { plan: { kind: 'code', path: '/products', set: 'set-a1', blocks: [BLOCK], looks: [], pages } }); assert.ok(c.grant, JSON.stringify(c));
    const g = Object.entries(session.data).find(([k, v]) => k.startsWith('wgrant:') && v.id === c.grant)[1]; assert.deepEqual(g.pages, pages.slice(0, 2)); });
  test('a set\'s draft beside its page (a set from before) is written only where no document is, and the card is told which those are; among the site\'s drafts a variant is written again', async () => {
    const before = '/products/variants/set-a1/bold'; const [own] = draftsPlan.docs; const plan = { kind: 'drafts', docs: [before, own], preview: [], html: [draft, draft] };
    net = network({ daThere: true }); let w = writes(); let c = await run(w, 'confirmWrites', { plan }); assert.ok(c.grant, JSON.stringify(c)); assert.deepEqual(said[0].plan.beside, [before]);
    const no = await run(w, 'writeDocument', { grant: c.grant, path: before, html: draft }); assert.equal(no.code, 'taken'); assert.match(no.error, /outside the site's drafts/); assert.ok(!net.calls.some((x) => x.m === 'PUT'), 'nothing written');
    assert.equal((await run(w, 'writeDocument', { grant: c.grant, path: own, html: draft })).written, true, 'among the drafts: written again'); assert.equal(net.calls.filter((x) => x.m === 'PUT').length, 1);
    net = network(); w = writes(); c = await run(w, 'confirmWrites', { plan }); assert.equal((await run(w, 'writeDocument', { grant: c.grant, path: before, html: draft })).written, true, 'where no document is');
    said.length = 0; await run(writes(), 'confirmWrites', { plan: draftsPlan }); assert.equal(said[0].plan.beside, undefined, 'a set among the drafts names none'); });
  test('a variant that a set of the page wrote beside the page is written again there: the server\'s record of the page\'s sets says which, and the card is told them apart', async () => {
    const wrote = '/products/variants/set-a1/bold'; const fresh = '/products/variants/set-a1/calm'; const at = (d) => `https://main--web--acme.aem.page${d}`; const plan = { kind: 'drafts', docs: [wrote, fresh], preview: [], html: [draft, draft], space: 'sp_person1' };
    const record = (variants) => [{ id: 'vs1', variants }];
    net = network({ daThere: true, sets: record([{ slug: 'bold', path: wrote, url: at(wrote) }, { slug: 'calm', path: fresh, draft: true }]) }); let w = writes(); let c = await run(w, 'confirmWrites', { plan }); assert.ok(c.grant, JSON.stringify(c));
    assert.deepEqual(said[0].plan.own, [wrote]); assert.deepEqual(said[0].plan.beside, [fresh], 'the one the record does not name as written: only where no document is');
    const asked = net.calls.find((x) => x.url === `${API}/api/variants`); assert.deepEqual(JSON.parse(asked.body), { url: 'https://main--web--acme.aem.page/products/', space: 'sp_person1' }, 'the tab\'s own page, the space the plan names');
    assert.equal((await run(w, 'writeDocument', { grant: c.grant, path: wrote, html: draft })).written, true, 'written again where a document is'); assert.equal(net.calls.filter((x) => x.m === 'PUT').length, 1);
    assert.equal((await run(w, 'writeDocument', { grant: c.grant, path: fresh, html: draft })).code, 'taken'); assert.equal(net.calls.filter((x) => x.m === 'PUT').length, 1);
    // the same path where no set of the page wrote it: the plan's own word for it counts for nothing
    const others = { 'no set': [], 'named as a draft': record([{ slug: 'bold', path: wrote, draft: true }]), 'written at another address': record([{ slug: 'bold', path: wrote, url: at(fresh) }]), 'written on another site': record([{ slug: 'bold', path: wrote, url: `https://main--other--acme.aem.page${wrote}` }]),
      'another person\'s set, shared': [{ id: 'vs2', fromOthers: true, variants: [{ slug: 'bold', path: wrote, url: at(wrote) }] }], 'no answer': null };
    for (const [name, sets] of Object.entries(others)) { said.length = 0; net = network({ daThere: true, sets }); w = writes(); c = await run(w, 'confirmWrites', { plan: { ...plan, docs: [wrote], html: [draft], own: [wrote] } }); assert.ok(c.grant, name);
      assert.equal(said[0].plan.own, undefined, name); assert.deepEqual(said[0].plan.beside, [wrote], name); assert.equal((await run(w, 'writeDocument', { grant: c.grant, path: wrote, html: draft })).code, 'taken', name); assert.ok(!net.calls.some((x) => x.m === 'PUT'), `${name}: nothing written`); }
    said.length = 0; net = network(); await run(writes(), 'confirmWrites', { plan: draftsPlan }); assert.ok(!net.calls.some((x) => x.url === `${API}/api/variants`), 'a set among the drafts: the server is not asked'); });
  test('the page\'s versions among the site\'s drafts, as DA lists them for the person: read only, that folder of the tab\'s site only', async () => {
    const listed = [{ path: '/acme/web/drafts/stardust/products/versions/calm-savings.html', name: 'calm-savings', ext: 'html', lastModified: 1765972800000 }, { path: '/acme/web/drafts/stardust/products/versions/clearer-call.html', name: 'clearer-call', ext: 'html', lastModified: 1765976400000 },
      { path: '/acme/web/drafts/stardust/products/versions/media', name: 'media' }, { path: '/acme/web/drafts/stardust/products/versions/Odd Name.html', name: 'Odd Name', ext: 'html' }, { path: '/acme/web/drafts/stardust/products/versions/notes.json', name: 'notes', ext: 'json' }];
    const calls = []; const f = async (url, init = {}) => { calls.push({ url, m: init.method || 'GET', auth: init.headers?.authorization }); return json(listed); }; const w = writes({ fetch: f });
    const r = await run(w, 'listVersions', {}); assert.deepEqual(calls, [{ url: 'https://admin.da.live/list/acme/web/drafts/stardust/products/versions', m: 'GET', auth: `Bearer ${ADOBE}` }]);
    assert.deepEqual(r.versions, [{ name: 'clearer-call', path: '/drafts/stardust/products/versions/clearer-call', url: 'https://sl-clearer-call--web--acme.aem.page/drafts/stardust/products/versions/clearer-call', at: '2025-12-17T13:00:00.000Z' },
      { name: 'calm-savings', path: '/drafts/stardust/products/versions/calm-savings', url: 'https://sl-calm-savings--web--acme.aem.page/drafts/stardust/products/versions/calm-savings', at: '2025-12-17T12:00:00.000Z' }]);
    calls.length = 0; assert.deepEqual(await run(w, 'listVersions', {}, { id: 5, url: 'https://www.example.com/products/' }), { versions: [] }, 'a page off an Edge Delivery site'); assert.equal(calls.length, 0);
    assert.deepEqual((await run(writes({ fetch: async () => json({ error: 'no' }, 404) }), 'listVersions', {})).versions, [], 'no such folder');
    delete session.data.adobe; const none = await run(writes({ fetch: f }), 'listVersions', {}); assert.deepEqual(none.versions, []); assert.equal(none.code, 'no_token'); assert.equal(calls.length, 0, 'nothing asked without the sign-in'); });

  test('a direction of a block (FEEDBACK F40): written as the block\'s own code on a branch of its own, its files shown as taking the block\'s place; another block\'s direction refused', async () => {
    const w = writes(); const dir = { name: 'cards-editorial', title: 'Editorial', note: 'An editorial take.', css: '.cards-editorial { display: grid; }\n.cards-editorial .cards-item { margin: 0; }', js: 'export default function decorate(block) { block.dataset.d = "1"; }', contract: { title: 'Cards', looks: [{ name: 'default' }] }, sample: '<div class="cards-editorial"><div><div>One</div></div></div>', md: '# x\n', direction: { of: 'cards', slug: 'editorial' } };
    assert.equal((await run(w, 'confirmWrites', { plan: { kind: 'block', block: 'hero', direction: dir } })).code, 'bad_plan', 'a direction of another block is no code of this one');
    const c = await run(w, 'confirmWrites', { plan: { kind: 'block', block: 'cards', direction: dir, looks: [], revisions: [] } }); assert.ok(c.grant, JSON.stringify(c)); assert.equal(c.branch, 'sl-cards-editorial');
    const shown = said.at(-1).plan.code; assert.deepEqual(shown.files.sort(), ['blocks/cards/cards.css', 'blocks/cards/cards.js', 'design/components/cards.json', 'design/components/cards.md']);
    assert.ok(shown.parts.every((x) => x.state === 'replaced')); assert.match(shown.parts.find((x) => x.path.endsWith('.css')).text, /^\.cards \{ display: grid; \}\n\.cards \.cards-item/, 'under the block\'s own name');
    assert.equal((await run(w, 'writeCode', { grant: c.grant, blocks: [{ ...dir, css: '.cards-editorial { color: red; }' }] })).code, 'not_confirmed', 'only the direction the card showed');
    const r = await run(w, 'writeCode', { grant: c.grant, blocks: [dir], looks: [], revisions: [] }); assert.equal(r.branch, 'sl-cards-editorial', JSON.stringify(r)); assert.ok(r.files.includes('blocks/cards/cards.js'));
    const pr = await run(w, 'openPullRequest', { grant: c.grant, branch: r.branch, blocks: [dir], looks: [], revisions: [] }); assert.ok(pr.pr, JSON.stringify(pr));
    assert.match(JSON.parse(net.calls.find((x) => x.url.endsWith('/pulls') && x.m === 'POST').body).title, /editorial direction of cards/); });

  test('a block spun off, saved from its node: a new block\'s folder on a branch named for it, its files new; never as another block\'s code', async () => {
    const w = writes(); const spun = { name: 'offer-cards', title: 'Offer cards', note: 'Cards for offers.', css: '.offer-cards { display: grid; }', js: 'export default function decorate(block) { block.dataset.d = "1"; }', contract: { title: 'Offer cards', looks: [{ name: 'default' }] }, sample: '<div class="offer-cards"><div><div>One</div></div></div>', md: '# Offer cards\n', spun: { from: 'cards' } };
    assert.equal((await run(w, 'confirmWrites', { plan: { kind: 'block', block: 'cards', spun } })).code, 'bad_plan', 'a new block is not the code of the block it came from');
    const c = await run(w, 'confirmWrites', { plan: { kind: 'block', block: 'offer-cards', spun, looks: [], revisions: [] } }); assert.ok(c.grant, JSON.stringify(c)); assert.equal(c.branch, 'sl-block-offer-cards');
    const shown = said.at(-1).plan.code; assert.deepEqual(shown.files.sort(), ['blocks/offer-cards/offer-cards.css', 'blocks/offer-cards/offer-cards.js', 'design/components/offer-cards.json', 'design/components/offer-cards.md']); assert.ok(shown.parts.every((x) => x.state === 'new'));
    const r = await run(w, 'writeCode', { grant: c.grant, blocks: [spun], looks: [], revisions: [] }); assert.equal(r.branch, 'sl-block-offer-cards', JSON.stringify(r)); assert.ok(r.files.includes('blocks/offer-cards/offer-cards.js'));
    const pr = await run(w, 'openPullRequest', { grant: c.grant, branch: r.branch, blocks: [spun], looks: [], revisions: [] }); assert.ok(pr.pr, JSON.stringify(pr)); });

  test('a block\'s own code: its branch named for the block, only its looks and revisions, its pull request; no document written', async () => {
    const w = writes(); const looks = [{ block: 'cards', class: 'tap-cards', css: '.cards.tap-cards li { cursor: pointer; }' }]; const revisions = [{ css: '.cards img { border-radius: 4px; }', note: 'Rounder' }];
    assert.equal((await run(w, 'confirmWrites', { plan: { kind: 'block', block: 'cards', looks: [{ ...looks[0], block: 'hero' }] } })).code, 'bad_plan', 'only the block\'s own looks');
    assert.equal((await run(w, 'confirmWrites', { plan: { kind: 'block', block: 'cards', revisions: [{ css: '@import "x.css";' }] } })).code, 'bad_code');
    const c = await run(w, 'confirmWrites', { plan: { kind: 'block', block: 'cards', looks, revisions, pages: ['/c', '/b'] } }); assert.ok(c.grant, JSON.stringify(c)); assert.equal(c.branch, 'sl-block-cards');
    assert.equal(said.at(-1).plan.block, 'cards'); assert.deepEqual(said.at(-1).plan.docs, []); assert.equal(said.at(-1).plan.code.pr, true);
    assert.equal((await run(w, 'writeCode', { grant: c.grant, looks, revisions: [{ css: '.cards { color: red; }' }] })).code, 'not_confirmed', 'only the code the card showed');
    const r = await run(w, 'writeCode', { grant: c.grant, looks, revisions }); assert.equal(r.branch, 'sl-block-cards', JSON.stringify(r));
    const pr = await run(w, 'openPullRequest', { grant: c.grant, branch: r.branch, looks, revisions }); assert.equal(pr.pr, 'https://github.com/acme/web/pull/3');
    assert.match(JSON.parse(net.calls.find((x) => x.url.endsWith('/pulls') && x.m === 'POST').body).title, /^The cards block:/); assert.ok(!net.calls.some((x) => x.host === 'admin.da.live' && x.m === 'PUT'), 'no document'); });
});
