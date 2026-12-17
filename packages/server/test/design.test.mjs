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
// The site's design system (design.mjs: sources, the pack, what the model gets) and its rules checked in code (checks.mjs), and both in a
// reply: the pack in the system prompt, raw values that are tokens written as tokens, findings on the entry.
import { systemText } from '../src/cache.mjs';
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises'; import os from 'node:os'; import path from 'node:path';
import { parsePack, sectionsOf, tokensOf, designFor, designOf, githubSource, folderSource, sourceFor } from '../src/design.mjs';
import { tokenizeCss, checkOps } from '../src/checks.mjs';
import { makeCtx, post, stored, quiet, THREADS_KEY, memStore } from './helpers.mjs';

const TOKENS = { color: { navy: { $type: 'color', $value: { colorSpace: 'srgb', hex: '#081e3d' }, $description: 'Night navy.', $extensions: { 'com.stardust': { role: 'background' } } },
  cream: { $type: 'color', $value: { hex: '#f4f2ec' } }, ink: { $type: 'color', $value: '{color.navy}' } },
  spacing: { $type: 'dimension', m: { $value: { value: 16, unit: 'px' } } }, radius: { card: { $type: 'dimension', $value: { value: 6, unit: 'px' }, $extensions: { 'com.stardust': { cssName: '--card-radius' } } } } };
const FILES = new Map([
  ['DESIGN.md', '---\nname: Test\n---\n# Test\n\n## Overview\nCalm and flat.\n\n## Colors\nNavy grounds, cream type.\n\n## Layout\nA 12 column grid.\n\n## Shapes\nOne small radius.\n\n## Do\'s and Don\'ts\nDon\'t add shadows.\n'],
  ['PRODUCT.md', '# Product\n\n## Audience\nDesigners.\n'], ['context.json', '{"schemaVersion":1,"pageTypes":[{"id":"landing"}]}'], ['tokens/tokens.json', JSON.stringify(TOKENS)],
  ['components/cards.json', JSON.stringify({ name: 'cards', title: 'Cards', looks: [{ name: 'default' }, { name: 'four', class: 'four' }] })], ['components/cards.md', '# Cards\n\n## 2. Rules and reasons\nOne row per card.\n']]);

describe('the pack', () => {
  test('Markdown by its sections, front matter apart', () => { const s = sectionsOf(FILES.get('DESIGN.md')); assert.equal(s.frontMatter, 'name: Test'); assert.deepEqual(Object.keys(s.sections), ['', 'Overview', 'Colors', 'Layout', 'Shapes', "Do's and Don'ts"]); });
  test('tokens flattened with their CSS names, values as CSS, role and description', () => { const t = tokensOf(TOKENS);
    assert.deepEqual(t.map((x) => [x.css, x.value]), [['--color-navy', '#081e3d'], ['--color-cream', '#f4f2ec'], ['--color-ink', 'var(--color-navy)'], ['--spacing-m', '16px'], ['--card-radius', '6px']]);
    assert.equal(t[0].role, 'background'); assert.equal(t[0].description, 'Night navy.'); assert.equal(t[3].type, 'dimension'); });
  test('contracts with their reference documents', () => { const p = parsePack(FILES, 'abc1234def'); assert.equal(p.components.cards.contract.title, 'Cards'); assert.match(p.components.cards.doc, /One row per card/); assert.equal(p.context.pageTypes[0].id, 'landing'); });
  test('a reply gets the rules that matter to a change, the tokens and the target block\'s contract; a generation all of DESIGN.md', () => { const p = parsePack(FILES, 'abc1234def');
    const r = designFor(p, { block: 'cards' }); assert.match(r, /### Overview/); assert.match(r, /### Shapes/); assert.match(r, /### Do's and Don'ts/); assert.doesNotMatch(r, /### Layout/);
    assert.match(r, /--color-navy: #081e3d \(background\) — Night navy\./); assert.match(r, /The cards block's contract/); assert.match(r, /abc1234/);
    assert.match(designFor(p, { task: 'generate' }), /### Layout/); assert.match(designFor(p, { task: 'page' }), /PRODUCT\.md/); assert.equal(designFor(null), ''); });
});

describe('sources', () => {
  const gql = (oid, entries) => { const calls = []; const f = async (u, o) => { const q = JSON.parse(o.body); calls.push({ u, q, auth: o.headers.authorization });
    return { ok: true, status: 200, json: async () => ({ data: { repository: { object: oid ? { oid, ...(q.query.includes('entries') ? { entries } : {}) } : null } } }) }; }; f.calls = calls; return f; };
  const ENTRIES = [{ name: 'DESIGN.md', type: 'blob', object: { text: FILES.get('DESIGN.md') } }, { name: 'components', type: 'tree', object: { entries: [{ name: 'cards.json', type: 'blob', object: { text: FILES.get('components/cards.json') } }, { name: 'x.png', type: 'blob', object: { isBinary: true } }] } }];
  test('GitHub: design/ at the page\'s branch, with the designer\'s token; the SHA first, the files only when not cached', async () => {
    const f = gql('tree123', ENTRIES); const src = githubSource({ token: 'ghp_x', repo: 'org/site', ref: 'stardust', fetch: f }); const ctx = makeCtx();
    const a = await designOf(ctx, src); assert.equal(a.state, 'read'); assert.equal(a.pack.components.cards.contract.name, 'cards'); assert.deepEqual(a.pack.files, ['DESIGN.md', 'components/cards.json']);
    assert.equal(f.calls[0].q.variables.e, 'stardust:design'); assert.equal(f.calls[0].auth, 'Bearer ghp_x'); assert.equal(f.calls.length, 2);
    const b = await designOf(ctx, src); assert.equal(b.state, 'read'); assert.equal(f.calls.length, 3, 'cached by SHA: one call to resolve it, none for the files'); });
  test('no design/ is "none"; a token GitHub refuses is an error with its code; no source at all is "no-source"', async () => {
    assert.equal((await designOf(makeCtx(), githubSource({ token: 't', repo: 'o/s', ref: 'main', fetch: gql(null) }))).state, 'none');
    const refused = await designOf(makeCtx(), githubSource({ token: 't', repo: 'o/s', ref: 'main', fetch: async () => ({ ok: false, status: 401, json: async () => ({}) }) })); assert.deepEqual([refused.state, refused.code], ['error', 'token']);
    assert.equal((await designOf(makeCtx(), null)).state, 'no-source'); });
  test('a folder on disk; the page\'s site names it, else its repo with the token (a map may rename the repo)', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'sl-design-')); for (const [p, t] of FILES) { await mkdir(path.dirname(path.join(dir, p)), { recursive: true }); await writeFile(path.join(dir, p), t); }
    const r = await designOf(makeCtx(), folderSource(dir)); assert.equal(r.state, 'read'); assert.equal(r.pack.tokens.length, 5);
    const url = 'https://stardust--site-a--org.aem.page/x'; assert.equal(sourceFor({ env: { SL_DESIGN_DIRS: JSON.stringify({ 'org/site-a': dir }) } }, url, null).id, `dir:${dir}`);
    assert.equal(sourceFor({ env: {} }, url, null), null, 'no token, no folder: no source');
    const gh = sourceFor({ env: { SL_DESIGN_REPOS: JSON.stringify({ 'org/site-a': 'org/site-a-code' }) } }, url, 'ghp_tok'); assert.deepEqual([gh.repo, gh.ref], ['org/site-a-code', 'stardust']); });
});

describe('checks', () => {
  const pack = parsePack(FILES);
  test('raw values that are tokens are written as tokens; colours no token has are reported, not changed', () => {
    const t = tokenizeCss('.cards h3 { color: #081E3D; background: #f4f2ec; border-color: #fff; padding: 16px; } @media (width >= 900px) { .cards { gap: 16px; } }', pack.tokens);
    assert.equal(t.css, '.cards h3 { color: var(--color-navy); background: var(--color-cream); border-color: #fff; padding: var(--spacing-m); } @media (width >= 900px) { .cards { gap: var(--spacing-m); } }');
    assert.deepEqual(t.outside, ['#fff']); assert.equal(t.fixed.length, 4); });
  test('a property is tied only to a token of its own kind, never to one that merely has the same value (seen on the Stardust site)', () => {
    const toks = [{ path: 'heading.xl', css: '--heading-xl', type: 'dimension', value: '48px' }, { path: 'radius.panel', css: '--radius-panel', type: 'dimension', value: '12px' },
      { path: 'spacing.lg', css: '--spacing-lg', type: 'dimension', value: '24px' }, { path: 'spacing.md', css: '--spacing-md', type: 'dimension', value: '12px' }];
    assert.equal(tokenizeCss('.a { column-gap: 48px; row-gap: 12px; line-height: 24px; border-radius: 12px; font-size: 48px; }', toks).css,
      '.a { column-gap: 48px; row-gap: var(--spacing-md); line-height: 24px; border-radius: var(--radius-panel); font-size: var(--heading-xl); }'); });
  test('values already tied, custom properties and shorthands with several values are left alone', () => {
    const css = '.cards { color: var(--color-navy); --x: #081e3d; margin: 16px 8px; width: 16px; }'; assert.equal(tokenizeCss(css, pack.tokens).css, css); });
  test('a change\'s ops: style ops tied to the tokens, the rest untouched; a variant must name a declared look', () => {
    const r = checkOps([{ op: 'style', css: '.cards.wide h3 { color: #081e3d; fill: #123456; }' }, { op: 'content', target: 'h3', html: 'x' }], pack, { level: 'variant', block: 'cards', classes: ['wide'] });
    assert.equal(r.ops[0].css, '.cards.wide h3 { color: var(--color-navy); fill: #123456; }'); assert.equal(r.ops[1].op, 'content');
    assert.deepEqual(r.findings, ['A colour outside the design system\'s tokens: #123456', '.wide is not a look the cards contract declares']);
    assert.deepEqual(checkOps([{ op: 'style', css: '.cards.dark { color: #081e3d; }' }], pack, { level: 'variant', block: 'cards', classes: ['dark'], look: { class: 'dark' } }).findings, [], 'a look made in Stardust is new by construction');
    assert.equal(checkOps([{ op: 'style', css: 'h1 { color: #081e3d; }' }], null).ops[0].css, 'h1 { color: #081e3d; }', 'no pack: nothing changes'); });
});

describe('in a reply', () => {
  const text = (s) => ({ content: [{ type: 'text', text: s }], model: 'stub', usage: { input_tokens: 1, output_tokens: 1 }, stop_reason: 'end_turn' });
  const llm = (answer) => { const calls = []; return { calls, providers: { claude: { via: 'stub' } }, messages: {
    stream(p) { calls.push(p); return { async* [Symbol.asyncIterator]() { yield { type: 'content_block_delta', delta: { type: 'text_delta', text: answer } }; }, finalMessage: async () => ({ stop_reason: 'end_turn', model: 'stub', usage: { input_tokens: 1, output_tokens: 1 } }) }; },
    async create(p) { const sys = systemText(p.system); return text(/hand controls/.test(sys) ? '{"tuners":[],"none":"x"}' : '{"target":"x","changes":[],"ruledOut":[],"prefs":[],"open":""}'); } } }; };
  const URL = 'https://main--demo--example.aem.page/attend';
  test('the design system in the system prompt, the change tied to its tokens, what is left on the entry, the state in the stream', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'sl-design-')); for (const [p, t] of FILES) { await mkdir(path.dirname(path.join(dir, p)), { recursive: true }); await writeFile(path.join(dir, p), t); }
    const m = llm('<note>Navy titles.</note>\n<patch>{"ops":[{"op":"style","css":".cards h3 { color: #081e3d; outline-color: #abcdef; }"}]}</patch>');
    const ctx = makeCtx({ llm: m, env: { SL_DESIGN_DIRS: JSON.stringify({ 'example/demo': dir }) }, seed: { [THREADS_KEY]: [{ id: 't_1', kind: 'designer', selector: '.cards', label: 'Cards', block: 'cards', createdAt: '2026-12-12T10:00:00.000Z', entries: [] }] } });
    const { events, t } = await quiet(async () => { const r = await post(ctx, 'reply', { threadId: 't_1', text: 'navy titles', target: { html: '<div class="cards"></div>' }, block: 'cards' }); const ev = []; for await (const e of r.stream) ev.push(e); await r.job; return { events: ev, t: (await stored(ctx)).find((x) => x.id === 't_1') }; });
    assert.equal(events.find((e) => e.type === 'design')?.state, 'read');
    const sys = JSON.stringify(m.calls[0].system); assert.match(sys, /The site's design system/); assert.match(sys, /--color-navy: #081e3d/); assert.match(sys, /The cards block's contract/);
    const e = t.entries.at(-1); assert.equal(e.proposal.ops[0].css, '.cards h3 { color: var(--color-navy); outline-color: #abcdef; }');
    assert.deepEqual(e.checks, { fixed: ['#081e3d → var(--color-navy)'], findings: ['A colour outside the design system\'s tokens: #abcdef'] }); });
  test('without a token or a folder the reply works as before, and says so once in the stream', async () => {
    const m = llm('<note>Done.</note>\n<patch>{"ops":[{"op":"style","css":".cards h3 { color: #081e3d; }"}]}</patch>');
    const ctx = makeCtx({ llm: m, seed: { [THREADS_KEY]: [{ id: 't_1', kind: 'designer', selector: '.cards', label: 'Cards', createdAt: '2026-12-12T10:00:00.000Z', entries: [] }] } });
    const { events, t } = await quiet(async () => { const r = await post(ctx, 'reply', { threadId: 't_1', text: 'x', target: { html: '<div></div>' } }); const ev = []; for await (const e of r.stream) ev.push(e); await r.job; return { events: ev, t: (await stored(ctx)).find((x) => x.id === 't_1') }; });
    assert.equal(events.find((e) => e.type === 'design')?.state, 'no-source'); assert.doesNotMatch(JSON.stringify(m.calls[0].system), /The site's design system/);
    assert.equal(t.entries.at(-1).proposal.ops[0].css, '.cards h3 { color: #081e3d; }'); assert.equal(t.entries.at(-1).checks, undefined); });
});

// A design/ folder uploaded in Stardust for a site (design/upload): checked, kept for everyone on the site, read where the repo has none
import { uploadOf, storedSource } from '../src/design.mjs';
describe('a design system uploaded for a site', () => {
  const FILES = { 'design/DESIGN.md': '---\nname: "Acme"\n---\n## 1. Overview\nPlain.\n', 'design/tokens/tokens.json': JSON.stringify({ color: { $type: 'color', ink: { $value: '#111111' } } }), 'design/components/cards.json': JSON.stringify({ name: 'cards', title: 'Cards' }), 'design/scripts/x.js': 'alert(1)' };
  test('only a design system\'s files, JSON that parses, a hash of its files', async () => {
    const u = await uploadOf(FILES); assert.deepEqual(Object.keys(u.files).sort(), ['DESIGN.md', 'components/cards.json', 'tokens/tokens.json']); assert.deepEqual(u.left, ['scripts/x.js']);
    assert.deepEqual(u.counts, { files: 3, tokens: 1, contracts: 1 }); assert.match(u.sha, /^[0-9a-f]{40}$/); assert.equal((await uploadOf({ ...FILES })).sha, u.sha);
    assert.match((await uploadOf({ 'tokens/tokens.json': '{' })).error, /not JSON/); assert.match((await uploadOf({ 'components/a.json': '{}' })).error, /DESIGN\.md or tokens/); });
  test('the routes: upload, then every reader of the site gets it, then it is removed', async () => {
    const { makeCtx, post } = await import('./helpers.mjs'); const ctx = makeCtx(); const url = 'https://main--web--acme.aem.page/about';
    const r = await post(ctx, 'design/upload', { url, files: FILES }); assert.equal(r.status, 200); assert.equal(r.body.site, 'acme/web');
    const st = await post(ctx, 'design/state', { url: 'https://other--web--acme.aem.live/' }); assert.equal(st.body.state, 'read'); assert.equal(st.body.from, 'upload'); assert.equal(st.body.tokens, 1); assert.equal(st.body.contracts, 1); assert.equal(st.body.name, 'Acme'); assert.equal(st.body.upload.files, 3);
    const src = storedSource(ctx, 'acme/web'); assert.equal((await src.files()).get('DESIGN.md').startsWith('---'), true);
    await post(ctx, 'design/remove', { url }); const st2 = await post(ctx, 'design/state', { url }); assert.equal(st2.body.state, 'no-source'); assert.equal(st2.body.upload, null);
    assert.equal((await post(ctx, 'design/upload', { url: 'https://example.com/', files: FILES })).status, 400); });
});

// The site's design/ read by the creator's browser from its repository, with the extension's own GitHub token (design/read): where to read
// it, whether its files are needed, then kept; a run without a token on the server reads it from there (BROWSER.md, "The design system")
describe('a design system read by the browser', () => {
  const FILES = { 'DESIGN.md': '---\nname: "Acme"\n---\n## 1. Overview\nPlain.\n', 'tokens/tokens.json': JSON.stringify({ color: { $type: 'color', ink: { $value: '#111111' } } }), 'components/cards.json': JSON.stringify({ name: 'cards', title: 'Cards' }), 'components/broken.json': '{', 'checks/cards.spec.js': 'x' };
  const TREE = 'a1b2c3d4e5f60718293a4b5c6d7e8f9012345678';
  test('asked where, then whether, then given: kept for the site\'s ref; every reader without a token gets it, a token\'s own read comes first', async () => {
    const { makeCtx, post } = await import('./helpers.mjs'); const ctx = makeCtx({ env: { SL_DESIGN_REPOS: JSON.stringify({ 'acme/web': 'acme/web-code' }) } }); const url = 'https://main--web--acme.aem.page/about';
    assert.deepEqual((await post(ctx, 'design/read', { url })).body, { repo: 'acme/web-code', ref: 'main', tree: null });
    assert.deepEqual((await post(ctx, 'design/read', { url, tree: TREE })).body, { need: true });
    const r = await post(ctx, 'design/read', { url, tree: TREE, files: FILES }); assert.equal(r.status, 200); assert.equal(r.body.have, true); assert.deepEqual(r.body.counts, { files: 3, tokens: 1, contracts: 1 }, 'a file that does not parse is left out, not the read');
    assert.equal((await post(ctx, 'design/read', { url })).body.tree, TREE); assert.equal((await post(ctx, 'design/read', { url, tree: TREE })).body.have, true, 'the same tree: nothing to send');
    const st = await post(ctx, 'design/state', { url: 'https://main--web--acme.aem.live/' }); assert.equal(st.body.state, 'read'); assert.equal(st.body.from, 'browser'); assert.equal(st.body.tokens, 1); assert.equal(st.body.name, 'Acme');
    assert.equal((await post(ctx, 'design/state', { url: 'https://other--web--acme.aem.page/' })).body.state, 'no-source', 'another branch reads its own');
    // what the browser read comes before what was uploaded; a token on the server reads the repository itself
    await post(ctx, 'design/upload', { url, files: { 'DESIGN.md': '---\nname: "Uploaded"\n---\n' } }); assert.equal((await post(ctx, 'design/state', { url })).body.name, 'Acme');
    const src = sourceFor(ctx, url, 'ghp_abcdefghijklmnopqrstuvwxyz0123'); assert.equal(src.id, 'gh:acme/web-code');
    assert.equal((await post(ctx, 'design/read', { url: 'https://example.com/' })).status, 400); });
  test('a token\'s read of the tree the browser read: one call for the SHA, the browser\'s files not read again', async () => {
    const { makeCtx, post } = await import('./helpers.mjs'); const ctx = makeCtx(); const url = 'https://main--web--acme.aem.page/';
    await post(ctx, 'design/read', { url, tree: TREE, files: FILES });
    const calls = []; const real = globalThis.fetch; let oid = TREE;
    globalThis.fetch = async (u, init) => { const q = JSON.parse(init.body).query; calls.push(/entries/.test(q) ? 'files' : 'sha');
      if (/entries/.test(q)) return new Response(JSON.stringify({ data: { repository: { object: { oid, entries: [{ name: 'DESIGN.md', type: 'blob', object: { text: '---\nname: "Repo"\n---\n', byteSize: 20, isBinary: false } }] } } } }));
      return new Response(JSON.stringify({ data: { repository: { object: { oid } } } })); };
    try { const same = await designOf(ctx, sourceFor(ctx, url, 'ghp_abcdefghijklmnopqrstuvwxyz0123')); assert.equal(same.state, 'read'); assert.equal(same.via, 'browser'); assert.match(same.pack.design.frontMatter, /Acme/); assert.deepEqual(calls, ['sha']);
      oid = 'b'.repeat(40); calls.length = 0; const moved = await designOf(ctx, sourceFor(ctx, url, 'ghp_abcdefghijklmnopqrstuvwxyz0123')); assert.equal(moved.via, undefined); assert.match(moved.pack.design.frontMatter, /Repo/, 'the repository moved on: read from it'); assert.deepEqual(calls, ['sha', 'files']);
    } finally { globalThis.fetch = real; } });
  test('kept a week: an older read is not used', async () => {
    const { makeCtx } = await import('./helpers.mjs'); const { browserKey } = await import('../src/design.mjs'); const ctx = makeCtx();
    await ctx.store.put(browserKey('acme/web', 'main'), { tree: TREE, sha: 'f'.repeat(40), at: new Date(Date.now() - 8 * 864e5).toISOString() });
    assert.equal((await designOf(ctx, sourceFor(ctx, 'https://main--web--acme.aem.page/', null))).state, 'no-source'); });
});
