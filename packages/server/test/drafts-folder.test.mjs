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
// Where drafts are kept on a site (site-write.mjs, "Where drafts are kept"): everything Stardust writes that is not yet a page is under
// /drafts/stardust/, mirroring the page's path: its variants in /drafts/stardust/<page path>/variants/<set>/, its versions in
// /drafts/stardust/<page path>/versions/ (the home page's at the top of the drafts). What was written before, beside the page (variants) or
// in a folder of its own (a version), is still read and listed there. A draft carries as metadata what the page's own path decides for it.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { engineHost } from '../src/handlers.mjs';
import { nodeDb } from '../src/db-node.mjs';
import { DRAFTS, pageFolder, variantsFolder, versionsFolder, versionPath, versionPathBefore, versionOf, versionOfBefore, versionPlaceOk, draftOf, variantOfPage, pageOfSet, drawnMetaOf, withDrawnMeta, pathOk, openPullRequest } from '../src/site-write.mjs';
import { makeCtx, post, stored, quiet, THREADS_KEY, PID } from './helpers.mjs';

const site = { org: 'example', site: 'demo', ref: 'main' };

describe('where a page\'s drafts are kept', () => {
  test('a page\'s path as a folder: none for the home page, no .html, /index or trailing slash', () => {
    assert.equal(DRAFTS, '/drafts/stardust');
    for (const [page, folder] of [['/', ''], ['', ''], ['/index', ''], ['/index.html', ''], ['/attend', '/attend'], ['/attend/', '/attend'], ['/attend.html', '/attend'], ['/en/attend/index', '/en/attend'], ['/attend?x=1', '/attend']]) assert.equal(pageFolder(page), folder, page); });
  test('variants and versions mirror the page\'s path under the drafts; the home page\'s are at the top of them', () => {
    assert.equal(variantsFolder('/attend'), '/drafts/stardust/attend/variants'); assert.equal(variantsFolder('/'), '/drafts/stardust/variants'); assert.equal(variantsFolder('/en/attend/'), '/drafts/stardust/en/attend/variants');
    assert.equal(versionsFolder('/attend'), '/drafts/stardust/attend/versions'); assert.equal(versionsFolder('/'), '/drafts/stardust/versions');
    assert.equal(versionPath('calm', '/attend'), '/drafts/stardust/attend/versions/calm'); assert.equal(versionPath('calm', '/index'), '/drafts/stardust/versions/calm');
    assert.ok(pathOk(versionPath('calm', '/en/attend')), 'a path DA and the writes take'); assert.ok(pathOk(`${variantsFolder('/')}/set-a1b2c3/bold`)); });
  test('a version: its branch sl-<slug>, its document among the page\'s versions, opened on its branch; the place from before is still named', () => {
    assert.deepEqual(versionOf(site, 'Calm savings', '/attend'), { slug: 'calm-savings', branch: 'sl-calm-savings', path: '/drafts/stardust/attend/versions/calm-savings', url: 'https://sl-calm-savings--demo--example.aem.page/drafts/stardust/attend/versions/calm-savings' });
    assert.equal(versionOf(site, 'Calm savings', '/').path, '/drafts/stardust/versions/calm-savings');
    assert.deepEqual(versionOfBefore(site, 'Calm savings', '/attend'), { slug: 'calm-savings', branch: 'sl-calm-savings', path: '/calm-savings/attend', url: 'https://sl-calm-savings--demo--example.aem.page/calm-savings/attend' });
    assert.equal(versionPathBefore('calm', '/'), '/calm/index'); assert.equal(versionOfBefore(site, 'Calm', '/').url, 'https://sl-calm--demo--example.aem.page/calm/'); });
  test('what a draft\'s path says: a variant or a version, of which page; both places of a variant are read', () => {
    assert.deepEqual(draftOf('/drafts/stardust/attend/variants/set-a1b2c3/bold'), { kind: 'variant', page: '/attend', set: 'set-a1b2c3', name: 'bold' });
    assert.deepEqual(draftOf('/drafts/stardust/variants/set-a1b2c3/bold'), { kind: 'variant', page: '/', set: 'set-a1b2c3', name: 'bold' });
    assert.deepEqual(draftOf('/attend/variants/set-a1b2c3/bold'), { kind: 'variant', page: '/attend', set: 'set-a1b2c3', name: 'bold', before: true });
    assert.deepEqual(draftOf('/variants/set-a1/bold'), { kind: 'variant', page: '/', set: 'set-a1', name: 'bold', before: true });
    assert.deepEqual(draftOf('/attend/variants/bold'), { kind: 'variant', page: '/attend', set: null, name: 'bold', before: true }, 'a variant from before the sets had folders');
    assert.deepEqual(draftOf('/drafts/stardust/en/attend/versions/calm'), { kind: 'version', page: '/en/attend', name: 'calm' }); assert.deepEqual(draftOf('/drafts/stardust/versions/calm'), { kind: 'version', page: '/', name: 'calm' });
    for (const p of ['/attend', '/calm/attend', '/attend/versions/calm', '/drafts/stardust/attend', '/drafts/other/attend/versions/calm', '']) assert.equal(draftOf(p), null, p); });
  test('a variant of this page, at either place, and of no other; the page a set\'s code is of', () => {
    assert.ok(variantOfPage('/drafts/stardust/attend/variants/set-a1/bold', '/attend')); assert.ok(variantOfPage('/attend/variants/set-a1/bold', '/attend/')); assert.ok(variantOfPage('/drafts/stardust/variants/set-a1/bold', '/')); assert.ok(variantOfPage('/variants/set-a1/bold', ''));
    assert.ok(!variantOfPage('/drafts/stardust/pricing/variants/set-a1/bold', '/attend')); assert.ok(!variantOfPage('/pricing/variants/set-a1/bold', '/attend')); assert.ok(!variantOfPage('/attend/bold', '/attend')); assert.ok(!variantOfPage('/drafts/stardust/attend/versions/bold', '/attend'));
    assert.equal(pageOfSet('/drafts/stardust/attend/variants/set-a1/bold'), '/attend'); assert.equal(pageOfSet('/attend/variants/set-a1/bold'), '/attend'); assert.equal(pageOfSet('/drafts/stardust/variants/set-a1/bold'), '/'); assert.equal(pageOfSet('/attend/variants'), '/attend'); assert.equal(pageOfSet('/variants'), '/'); });
  test('a version\'s record names a place versions are kept at: among its page\'s versions, or its own folder from before', () => {
    assert.ok(versionPlaceOk({ slug: 'calm', path: '/drafts/stardust/attend/versions/calm' })); assert.ok(versionPlaceOk({ slug: 'calm', path: '/calm/attend' })); assert.ok(versionPlaceOk({ slug: 'calm', path: '/calm/index' }));
    for (const v of [{ slug: 'calm', path: '/drafts/stardust/attend/versions/other' }, { slug: 'calm', path: '/attend/calm' }, { slug: 'calm', path: '/drafts/stardust/attend/variants/set-a1/calm' }, { slug: 'Calm', path: '/Calm/attend' }, { path: '/calm/attend' }, null]) assert.ok(!versionPlaceOk(v), JSON.stringify(v)); });
  test('a set\'s pull request names the page, whichever place its variants are at', async () => {
    const pulls = []; const gh = async (method, p, body) => { if (method === 'GET') return []; pulls.push(body); return { html_url: 'https://github.com/example/demo/pull/7' }; };
    for (const path of ['/drafts/stardust/attend/variants/set-a1/bold', '/attend/variants/set-a1/bold']) await openPullRequest({ site, path, branch: 'sl-attend-set-a1', looks: [{ block: 'hero', class: 'bold', css: '.hero.bold { color: red; }' }], pages: [path], gh });
    assert.equal(pulls.length, 2); for (const p of pulls) assert.match(p.body, /a set of variants of \/attend \(previewed, never published\)/); assert.match(pulls[0].body, /aem\.page\/drafts\/stardust\/attend\/variants\/set-a1\/bold/); });
});

describe('what a draft carries of its page', () => {
  test('how the site draws the page is kept (template, theme, nav, footer, locale…), not what is the page\'s own', () => {
    assert.deepEqual(drawnMetaOf({ nav: '/en/nav', footer: '/en/footer', template: 'wide', theme: 'dark', locale: 'en-GB', title: 'Attend', description: 'x', robots: 'index', canonical: 'https://x', viewport: 'width=device-width', 'og:title': 'x', 'twitter:card': 'y', image: '/a.png', bad: '<b>', long: 'x'.repeat(201), 'Not A Name': 'x', n: 3 }),
      { nav: '/en/nav', footer: '/en/footer', template: 'wide', theme: 'dark', locale: 'en-GB' });
    assert.deepEqual(drawnMetaOf(null), {}); assert.equal(Object.keys(drawnMetaOf(Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`k${i}`, 'v'])))).length, 24); });
  const DOC = '<body><header></header><main><div><h1>Hi</h1></div><div><p>x</p><div class="metadata"><div><div><p>Title</p></div><div><p>Home</p></div></div><div><div><p>Template</p></div><div><p>wide</p></div></div></div></div></main><footer></footer></body>';
  test('a document gets the rows its metadata lacks; a row it has is its author\'s and stays', () => {
    const out = withDrawnMeta(DOC, { nav: '/en/nav', template: 'narrow', theme: 'dark', title: 'Other', robots: 'index' });
    assert.match(out, /<div><div><p>Template<\/p><\/div><div><p>wide<\/p><\/div><\/div><div><div>nav<\/div><div>\/en\/nav<\/div><\/div><div><div>theme<\/div><div>dark<\/div><\/div><\/div><\/div><\/main>/); assert.doesNotMatch(out, /narrow|Other|robots/);
    assert.equal(withDrawnMeta(DOC, { template: 'narrow' }), DOC, 'nothing to add: the document as it is'); assert.equal(withDrawnMeta(DOC, {}), DOC); assert.equal(withDrawnMeta(DOC, null), DOC); });
  test('a document without a metadata block gets one, in a section of its own at the end', () => {
    assert.equal(withDrawnMeta('<body><header></header><main><div><h1>Hi</h1></div></main><footer></footer></body>', { nav: '/en/nav', footer: '/en/footer' }),
      '<body><header></header><main><div><h1>Hi</h1></div><div><div class="metadata"><div><div>nav</div><div>/en/nav</div></div><div><div>footer</div><div>/en/footer</div></div></div></div></main><footer></footer></body>'); });
});

// a run through the handler (the engine stubbed, as the changed page's tests do): where its variant is written, and what it carries
const PLAIN = '<div>\n<div class="hero">\n<div>\n<div>\n<h1>Come along</h1>\n<p>Join us.</p>\n</div>\n</div>\n</div>\n</div>';
const DRAWN = [{ block: 'hero', classes: [], html: '<div class="hero block"><div><div><h1>Attend</h1></div></div></div>', css: '' }];
const USAGE = { 'blockusage2:example/demo': { usage: { hero: { total: 4, combos: { '': 4 }, examples: {} } }, content: [], pages: 3, where: {}, at: new Date().toISOString() } };
async function run(body) {
  const ctx = { ...makeCtx({ seed: { [THREADS_KEY]: [], ...USAGE } }), db: nodeDb(':memory:') }; const host = engineHost(ctx.store, {}, { db: ctx.db }); const calls = [];
  const engine = { async start(o) { calls.push(o);
      await host.made(o.doc, 'plans', { variants: JSON.stringify([{ slug: 'clearer', title: 'Clearer call', intent: 'The tickets button stands out.', changes: [{ kind: 'content', block: 'hero', what: 'A clearer heading', section: 0, choice: true }] }]) }, 'c0');
      await host.made(o.doc, 'variant', { slug: 'clearer', title: 'Attend', intent: 'The tickets button stands out.', sections: JSON.stringify([{ from: 0 }]) }, 'c1');
      host.started(o.doc, { conv: 5, sub: 1 }); return { convId: 5, subId: 1 }; },
    tools: async () => [], wait: async () => ({ status: 'done', answer: 1 }), answer: async () => 'One draft.', progress: (k, s) => host.progress(k, s) };
  host.attach(engine); ctx.engine = engine; ctx.waitUntil = () => {};
  const ev = await quiet(async () => { const r = await post(ctx, 'variants/make', { followUp: 'make the tickets button stand out', blocks: ['hero'], rendered: DRAWN, plain: PLAIN, ...body }); const out = []; for await (const x of r.stream) out.push(x); await r.job; return out; });
  return { ctx, calls, set: ev.at(-1).set };
}

describe('a run\'s variants', () => {
  test('are written among the site\'s drafts, under the page\'s own path, in the set\'s folder; the agent is told where', async () => {
    const { ctx, calls, set } = await run({ n: 1 });
    assert.match(set.folder, /^\/drafts\/stardust\/attend\/variants\/set-[a-z0-9]{1,6}$/); assert.equal(set.variants[0].path, `${set.folder}/clearer`); assert.equal(calls[0].doc.variantsBase, set.folder);
    assert.match(calls[0].input, /under \/drafts\/stardust\/attend\/variants\/set-[a-z0-9]+\//); assert.deepEqual(draftOf(set.variants[0].path), { kind: 'variant', page: '/attend', set: set.folder.split('/').at(-1), name: 'clearer' });
    const e = (await stored(ctx)).at(-1).entries.find((x) => x.variant); assert.equal(e.node, `variant:${set.variants[0].path}`); });
  test('carry what the page\'s path decides for it as their metadata (template, nav, footer…), with noindex and the page as canonical; never the page\'s own', async () => {
    const { ctx } = await run({ n: 1, pageMeta: { nav: '/en/nav', footer: '/en/footer', template: 'event', locale: 'en-GB', description: 'The page\'s own', 'og:title': 'x', robots: 'index, follow' } });
    const html = (await stored(ctx)).at(-1).entries.find((x) => x.variant).variant.html; const rows = Object.fromEntries([...html.matchAll(/<div><div>([^<]+)<\/div><div>([^<]*)<\/div><\/div>/g)].map((m) => [m[1], m[2]]));
    assert.equal(rows.nav, '/en/nav'); assert.equal(rows.footer, '/en/footer'); assert.equal(rows.template, 'event'); assert.equal(rows.locale, 'en-GB'); assert.equal(rows.Robots, 'noindex, nofollow'); assert.equal(rows.Canonical, 'https://main--demo--example.aem.page/attend');
    assert.equal(rows.description, undefined); assert.equal(rows.robots, undefined); assert.equal(rows.Title, 'Attend'); });
  test('a set from before, beside its page, is still told as written where it is', async () => {
    const before = [{ id: 'vs_old', at: '2026-12-10T10:00:00.000Z', threadId: 't_v', folder: '/attend/variants/set-old1', variants: [{ slug: 'bold', path: '/attend/variants/set-old1/bold', title: 'Bold', draft: true }] }];
    const ctx = { ...makeCtx({ seed: { [`variants:${PID}`]: before } }), db: nodeDb(':memory:') };
    const r = await quiet(() => post(ctx, 'variants/written', { setId: 'vs_old', urls: { '/attend/variants/set-old1/bold': 'https://main--demo--example.aem.page/attend/variants/set-old1/bold' }, via: 'browser' })); assert.equal(r.status, 200, JSON.stringify(r.body));
    const v = r.body.sets[0].variants[0]; assert.equal(v.url, 'https://main--demo--example.aem.page/attend/variants/set-old1/bold'); assert.equal(v.draft, undefined);
    const wrong = await quiet(() => post(ctx, 'variants/written', { setId: 'vs_old', urls: { '/attend/variants/set-old1/bold': 'https://main--demo--example.aem.page/drafts/stardust/attend/variants/set-old1/bold' }, via: 'browser' })); assert.equal(wrong.status, 400, 'never at another place than its own'); });
});
