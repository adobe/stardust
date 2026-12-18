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
// What Stardust says about access is what was checked. A GitHub token was checked, never the person's account: one who can push to a
// repository may hold a token that cannot (not authorised for the organisation's single sign-on, or limited to other repositories). The
// content store was asked with the person's Adobe sign-in: a store that lists nothing says nothing of their rights. And a token GitHub
// refuses does not stop a run: Stardust follows the design system it has without it, and says where the token is replaced.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { nodeDb } from '../src/db-node.mjs';
import { createHandler, engineHost, preflight } from '../src/handlers.mjs';
import { accessNow, accessFound, accessLine, noAccessText } from '../src/sitememory.mjs';
import { reachWords, readNow } from '../src/site-access.mjs';
import { designOf, designNote, designEvent, sourceFor, lastKey, uploadKey, browserKey, browserFilesKey, keepBrowserRead, uploadOf } from '../src/design.mjs';
import { makeCtx, post, stored, quiet, THREADS_KEY, URL_ATTEND } from './helpers.mjs';

const PEOPLE = { ana: { email: 'ana@example.com', name: 'Ana', userId: 'U_ANA', via: 'session' } };
const signedIn = createHandler({ auth: { config: { required: true, signIn: null }, user: async (ctx, req) => PEOPLE[req.body?.who] || { email: '', name: '', first: '', via: 'anonymous' } } });
// GitHub as the server sees it, for the same person (Ana can push to example/demo herself): a token that can push, one that only reads, one
// the organisation has not authorised (GitHub shows it nothing: 404), one GitHub refuses (401)
const TOKENS = { full: 'ghp_fullTOKEN00000000000000000000', read: 'ghp_readTOKEN00000000000000000000', other: 'ghp_otherTOKEN0000000000000000000', dead: 'ghp_deadTOKEN00000000000000000000' };
const github = (asked = []) => async (url, init) => { asked.push(url); const tok = String(init?.headers?.authorization || '').replace(/^Bearer /, '');
  if (tok === TOKENS.dead) return new Response('{}', { status: 401 }); if (tok === TOKENS.other) return new Response('{}', { status: 404 });
  return Response.json({ permissions: { push: tok === TOKENS.full, pull: true } }); };
const as = (ctx, route, body = {}, gh = null) => signedIn({ method: 'POST', route, body: { url: URL_ATTEND, who: 'ana', space: 'sp_ana01', ...body }, query: {}, ...(gh ? { ghToken: gh } : {}) }, ctx);

for (const db of [false, true]) describe(`access to a site's repository, in words (${db ? 'with a database' : 'without one'})`, () => {
  const world = () => ({ ...makeCtx({}), ...(db ? { db: nodeDb(':memory:') } : {}), ghFetch: github() });
  test('a token that cannot see the repository: said of the token, with the organisation as the likely cause, and the way to another', async () => {
    const ctx = world(); const a = (await as(ctx, 'memory/site/access', {}, TOKENS.other)).body;
    assert.deepEqual([a.has, a.why, a.fix, a.checked], [false, 'not-visible', 'replace', true]);
    assert.match(a.says, /^The GitHub token the extension has cannot see example\/demo: it may not be authorised for the organisation \(single sign-on\), or it is limited to other repositories\./);
    assert.doesNotMatch(a.says, /account/i);
    // the view reads it again later (no token on that call's route): the same words, kept with the answer
    const m = (await as(ctx, 'memory/site')).body; assert.equal(m.access.why, 'not-visible'); assert.equal(m.access.fix, 'replace'); assert.equal(m.access.says, a.says);
    const no = await as(ctx, 'memory/site/remove', { id: 'sm_x' }); assert.equal(no.status, 403);
    assert.match(no.body.error, /^Changing the site's memory needs push access to example\/demo: the GitHub token the extension has cannot see example\/demo: .* Use another token \(the extension's options, GitHub: Replace\)\.$/);
  });
  test('a token that reads and cannot push, one GitHub refuses, and none: each says what GitHub answered', async () => {
    const ctx = world();
    const r = (await as(ctx, 'memory/site/access', {}, TOKENS.read)).body; assert.equal(r.why, 'no-push'); assert.match(r.says, /can read example\/demo but cannot push to it/); assert.equal(r.fix, 'replace');
    const d = (await as(ctx, 'memory/site/access', {}, TOKENS.dead)).body; assert.equal(d.why, 'token-refused'); assert.match(d.says, /^GitHub does not accept the token the extension has: it has expired or was revoked\./); assert.equal(d.fix, 'replace');
    // the token taken away since: what the earlier one could not do says nothing of now
    const n = (await as(ctx, 'memory/site/access')).body; assert.equal(n.why, 'no-token'); assert.match(n.says, /^No GitHub token given\./); assert.equal(n.fix, 'add');
    assert.match((await as(ctx, 'skills/install', { skill: { slot: 'evidence', kind: 'browser-module', repo: 'example/skills', ref: 'abc1234', label: 'x', files: { module: 'x.js' } } })).body.error, /^Installing or removing a skill needs push access to example\/demo: no GitHub token given\. Give the extension a GitHub token/);
    // a token that can push: yes, and a later call without a token keeps the yes (it holds 12 hours)
    const y = (await as(ctx, 'memory/site/access', {}, TOKENS.full)).body; assert.equal(y.has, true); assert.match(y.says, /the GitHub token the extension has can push to example\/demo/); assert.equal(y.fix, null);
    assert.equal((await as(ctx, 'memory/site/access')).body.has, true);
  });
});

describe('access, in words: the shapes', () => {
  test('a no kept before reasons were kept says only that the token could not push; nothing kept is no token given', () => {
    assert.deepEqual(accessNow({ push: false, at: new Date().toISOString() }), { has: false, why: 'token-no' });
    assert.match(accessFound({ repo: 'example/demo', why: 'token-no' }).says, /^the GitHub token the extension has cannot push to example\/demo: it may not be authorised for the organisation/);
    assert.deepEqual(accessNow(null), { has: false, why: 'not-checked' }); assert.equal(accessFound({ repo: 'example/demo', why: 'not-checked' }).says, 'no GitHub token given');
    assert.equal(accessLine({ repo: null, has: false, why: 'no-repo' }).fix, null);
    for (const why of ['no-push', 'not-visible', 'token-refused', 'token-no', 'no-token', 'not-checked', 'expired']) { const t = `${noAccessText({ repo: 'example/demo', why })} ${accessLine({ repo: 'example/demo', has: false, why }).says}`; assert.doesNotMatch(t, /your (GitHub )?account/i, why); }
  });
  test('the content store: a refusal and an empty listing are told apart, and neither is said of the account', () => {
    const at = new Date().toISOString(); const reach = (v) => ({ me: 'me~1', shared: false, repo: 'example/demo', ...readNow(v) });
    assert.match(reachWords(reach({ push: false, at, why: 'forbidden' })), /DA refused your Adobe sign-in for example\/demo \(403\)/);
    assert.match(reachWords(reach({ push: false, at, why: 'empty' })), /DA lists nothing in example\/demo for your Adobe sign-in: the site's content may be kept elsewhere/);
    assert.match(reachWords(reach({ push: false, at })), /DA did not show example\/demo's content to your Adobe sign-in/);
    assert.match(reachWords(reach(null), 'token-refused'), /DA no longer accepts your Adobe sign-in.*sign in again/);
    assert.match(reachWords(reach(null)), /has not been checked: no Adobe sign-in came with the request/);
    for (const v of [{ push: false, at, why: 'forbidden' }, { push: false, at, why: 'empty' }, { push: false, at }, null]) assert.doesNotMatch(reachWords(reach(v)), /account/i);
  });
});

// ---------- the design system when GitHub refuses the token ----------
const FILES = { 'DESIGN.md': '---\nname: "Demo"\n---\n# Demo\n\n## Overview\nPlain and calm.\n', 'components/cards.json': JSON.stringify({ name: 'cards', title: 'Cards', parts: [] }) };
const ENTRIES = [{ name: 'DESIGN.md', type: 'blob', object: { text: FILES['DESIGN.md'] } }, { name: 'components', type: 'tree', object: { entries: [{ name: 'cards.json', type: 'blob', object: { text: FILES['components/cards.json'] } }] } }];
// GitHub for design/: the GraphQL read with a token (good: the tree; dead: 401; other: the repository not shown), and, without a token, the
// public repository's REST trees and raw files when `open`
const designGithub = ({ open = false } = {}) => { const calls = []; const f = async (u, o = {}) => { const tok = String(o.headers?.authorization || '').replace(/^Bearer /, ''); calls.push({ u: String(u), tok });
  if (/\/graphql$/.test(u)) { if (tok === TOKENS.dead) return { ok: false, status: 401, json: async () => ({}) }; if (tok === TOKENS.other) return { ok: true, status: 200, json: async () => ({ errors: [{ message: "Could not resolve to a Repository with the name 'example/demo'." }] }) };
    const q = JSON.parse(o.body); return { ok: true, status: 200, json: async () => ({ data: { repository: { object: { oid: 'tree123', ...(q.query.includes('entries') ? { entries: ENTRIES } : {}) } } } }) }; }
  if (!open) return new Response('{}', { status: 404 });
  if (/\/git\/trees\/main$/.test(u)) return Response.json({ tree: [{ path: 'design', type: 'tree', sha: 'pubtree1' }, { path: 'blocks', type: 'tree', sha: 'x' }] });
  if (/\/git\/trees\/pubtree1\?recursive=1$/.test(u)) return Response.json({ tree: Object.keys(FILES).map((p) => ({ path: p, type: 'blob', size: 10 })) });
  const m = /raw\.githubusercontent\.com\/example\/demo\/main\/design\/(.+)$/.exec(u); if (m && FILES[m[1]]) return new Response(FILES[m[1]], { status: 200 });
  return new Response('', { status: 404 }); }; f.calls = calls; return f; };
const dctx = (o) => ({ ...makeCtx({}), designFetch: designGithub(o) });

describe('a token GitHub refuses: the design system Stardust has without it', () => {
  test('the one last read from the repository is followed, and the run is told what was checked and where the token is replaced', async () => {
    const ctx = dctx(); const good = await designOf(ctx, sourceFor(ctx, URL_ATTEND, TOKENS.full)); assert.deepEqual([good.state, good.from], ['read', 'repo']);
    assert.equal((await ctx.store.get(lastKey('example/demo', 'main'))).sha, 'tree123', 'what was read is remembered as the last read');
    const ds = await designOf(ctx, sourceFor(ctx, URL_ATTEND, TOKENS.dead)); assert.deepEqual([ds.state, ds.from, ds.instead.code, ds.instead.of], ['read', 'kept', 'token', 'kept']); assert.equal(ds.key, good.key); assert.equal(ds.pack.components.cards.contract.name, 'cards');
    const note = designNote(ds); assert.match(note, /^GitHub does not accept the GitHub token the extension has \(it has expired or was revoked\): Stardust follows the design system as it was last read from the repository \(\d{4}-\d\d-\d\d\)\. Replace the token in the extension's options \(GitHub: Replace\)\.$/);
    assert.doesNotMatch(note, /open the page again|your account/i);
    const ev = designEvent(ds); assert.deepEqual([ev.type, ev.state, ev.instead, ev.code, ev.note], ['design', 'read', 'kept', 'token', note]);
    assert.equal(designNote(good), null, 'read as asked: nothing to say');
  });
  test('else what the browser last read, else the one uploaded, else the public repository; a token the repository is not shown to falls back too', async () => {
    const br = dctx(); await keepBrowserRead(br, 'example/demo', 'main', { tree: 'tree123', files: FILES, by: 'ana' });
    assert.equal((await designOf(br, sourceFor(br, URL_ATTEND, TOKENS.dead))).instead.of, 'browser');
    const up = dctx(); const got = await uploadOf(FILES); await up.store.put(uploadKey('example/demo'), { ...got, by: 'ana', at: new Date().toISOString() });
    const u = await designOf(up, sourceFor(up, URL_ATTEND, TOKENS.dead)); assert.deepEqual([u.state, u.instead.of], ['read', 'upload']); assert.match(designNote(u), /Stardust follows the design system uploaded for the site/);
    const pub = dctx({ open: true }); const p = await designOf(pub, sourceFor(pub, URL_ATTEND, TOKENS.dead)); assert.deepEqual([p.state, p.from, p.instead.of], ['read', 'public', 'public']); assert.equal(p.pack.components.cards.contract.name, 'cards');
    assert.ok(pub.designFetch.calls.filter((c) => !/graphql/.test(c.u)).every((c) => !c.tok), 'the public read carries no token');
    const other = dctx(); await keepBrowserRead(other, 'example/demo', 'main', { tree: 'tree123', files: FILES, by: 'ana' });
    const o = await designOf(other, sourceFor(other, URL_ATTEND, TOKENS.other)); assert.deepEqual([o.state, o.instead.code], ['read', 'repo']); assert.match(designNote(o), /^The GitHub token the extension has cannot read this site's repository \(it may not be authorised for the organisation/);
    assert.equal(other.designFetch.calls.some((c) => /api\.github\.com\/repos/.test(c.u)), false, 'the public read is tried only for a refused token');
  });
  test('nothing kept anywhere: no stop, and what is made says it is made without the design system', async () => {
    const ctx = dctx(); const ds = await designOf(ctx, sourceFor(ctx, URL_ATTEND, TOKENS.dead)); assert.deepEqual([ds.state, ds.code], ['error', 'token']);
    assert.match(designNote(ds, { made: 'This' }), /^GitHub does not accept the GitHub token the extension has \(it has expired or was revoked\): This is made without the site's design system\. Replace the token in the extension's options \(GitHub: Replace\)\.$/);
    assert.deepEqual(preflight({ own: ['<p>a</p>'], rendered: [{ block: 'hero' }], blocks: ['hero'], design: ds }), []);
  });
  test('a run with a refused token goes on: the engine starts, the run and its thread say what was checked, nothing says to open the page again', async () => {
    const PLAIN = '<div>\n<div class="hero">\n<div>\n<div>\n<h1>Come along</h1>\n<p>Join us.</p>\n</div>\n</div>\n</div>\n</div>'; const DRAWN = [{ block: 'hero', classes: [], html: '<div class="hero block"><div><div><h1>Attend</h1></div></div></div>', css: '' }];
    const ctx = { ...makeCtx({ seed: { [THREADS_KEY]: [], 'blockusage2:example/demo': { usage: { hero: { total: 4, combos: { '': 4 }, examples: {} } }, content: [], pages: 3, where: {}, at: new Date().toISOString() } } }), designFetch: designGithub() };
    // the design system was read here before, with a token that worked
    await designOf(ctx, sourceFor(ctx, URL_ATTEND, TOKENS.full));
    const host = engineHost(ctx.store, {}, {}); let started = 0; let packKey = null;
    const engine = { async start(o) { started += 1; packKey = o.doc.packKey; host.started(o.doc, { conv: 5, sub: 1 }); return { convId: 5, subId: 1 }; }, tools: async () => [], wait: async () => ({ status: 'done', answer: 1 }), answer: async () => 'Nothing to change.', progress: (k, s) => host.progress(k, s) };
    host.attach(engine); ctx.engine = engine; ctx.waitUntil = () => {};
    const ev = await quiet(async () => { const r = await post(ctx, 'variants/make', { followUp: 'fix this variant', n: 1, blocks: ['hero'], rendered: DRAWN, plain: PLAIN }, { ghToken: TOKENS.dead }); const out = []; for await (const x of r.stream) out.push(x); await r.job; return out; });
    assert.equal(started, 1, 'the run was not stopped'); assert.ok(packKey, 'and it has the design system read before');
    const d = ev.find((x) => x.type === 'design'); assert.deepEqual([d.state, d.instead, d.code], ['read', 'kept', 'token']); assert.match(d.note, /GitHub does not accept the GitHub token the extension has/);
    const said = (await stored(ctx)).at(-1).entries.map((e) => e.text).join('\n'); assert.match(said, /GitHub does not accept the GitHub token the extension has[^\n]*Replace the token in the extension's options \(GitHub: Replace\)/);
    assert.doesNotMatch(`${said}\n${ev.map((x) => x.message || '').join('\n')}`, /open the page again|stopped before/);
  });
});
