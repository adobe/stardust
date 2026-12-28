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
// Refine in Figma as a module of the open-source server: what it turns on, which routes the plugin reaches without a session, a stretch of
// Figma work kept as a change (on this page, or at the card's block level for every instance), the relay client, a Worker host's image
// route, and the plugin's build for a deployment.
import { test } from 'node:test'; import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process'; import { mkdtemp, readFile } from 'node:fs/promises'; import os from 'node:os'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { createHandler } from '../../server/src/handlers.mjs';
import { makeCtx, URL_ATTEND, SITE_KEY } from '../../server/test/helpers.mjs';
import { figmaModule } from '../src/module.mjs';
import { relayOf } from '../src/relay.mjs';
import { figmaWorkerRoutes } from '../src/worker.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const h = createHandler({ modules: [figmaModule()] });
const call = (ctx, route, body = {}, extra = {}) => h({ method: 'POST', route, body: { url: URL_ATTEND, ...body }, query: {}, ...extra }, ctx);

test('it turns the figma feature on and names its add-on', async () => {
  const r = await call(makeCtx(), 'identify', {}, { local: true });
  assert.equal(r.status, 200); assert.ok(!r.body.off.includes('figma')); assert.ok(r.body.addons.some((a) => /figma-ui\.js$/.test(a)));
  const none = await createHandler({})({ method: 'POST', route: 'identify', body: { url: URL_ATTEND }, query: {}, local: true }, makeCtx());
  assert.ok(none.body.off.includes('figma'));
});

test("the plugin's own routes need no session; the page's do", async () => {
  assert.notEqual((await call(makeCtx(), 'figma/hello', {}, { local: false })).status, 401);
  assert.equal((await call(makeCtx(), 'figma/session', {}, { local: false })).status, 401);
});

test("kept at the card's block level: the styles reach every instance; marked words stay on this page", async () => {
  const ctx = makeCtx(); const th = await call(ctx, 'threads', { selector: '.hero h2', text: 'a greener title' }, { local: true }); const tid = th.body.thread.id;
  await ctx.store.put('figma:cabcdef12', { cap: 'cabcdef12', threadId: tid, edits: {} });
  const ops = [{ op: 'attr', target: '.hero h2', set: { 'data-slp': 'cabcdef12-3' } }, { op: 'style', css: '.hero .hero-title h2 { color: rgb(100, 199, 55) !important; }' }, { op: 'content', target: '[data-slp="cabcdef12-3"]', index: 0, text: 'New words' }];
  const r = await call(ctx, 'figma/keep', { cap: 'cabcdef12', entry: { id: 'fsabcd12', cap: 'cabcdef12', threadId: tid, lines: ['Title: colour → green'], edits: 1 }, ops, reach: { level: 'block', block: 'hero' } }, { local: true });
  assert.equal(r.status, 200, JSON.stringify(r.body)); const pr = r.body.entry.proposal; assert.deepEqual(pr.reach, { level: 'block', block: 'hero' }); assert.equal(pr.ops.length, 3);
  const site = await ctx.store.get(SITE_KEY); assert.equal(site.length, 1); assert.equal(site[0].proposalId, pr.id);
  assert.deepEqual(site[0].ops.map((o) => o.op), ['style']); assert.match(site[0].ops[0].css, /^\.hero .*h2 \{ color: rgb\(100, 199, 55\) !important; \}/);
  // kept on this page (no reach): a proposal only, nothing in the site's list
  await ctx.store.put('figma:cabcdef13', { cap: 'cabcdef13', threadId: tid, edits: {} });
  const r2 = await call(ctx, 'figma/keep', { cap: 'cabcdef13', entry: { id: 'fsabcd13', cap: 'cabcdef13', threadId: tid, lines: ['Title: bolder'], edits: 1 }, ops }, { local: true });
  assert.equal(r2.body.entry.proposal.reach, undefined); assert.equal((await ctx.store.get(SITE_KEY)).length, 1);
});

test('relayOf: none without its settings; with them, calls the relay with the shared secret', async () => {
  assert.equal(relayOf({}), null); assert.equal(relayOf({ SL_RELAY_URL: 'https://relay.example' }), null);
  const seen = []; const RELAY = { fetch: async (req) => { seen.push({ url: req.url, secret: req.headers.get('x-sl-relay'), body: await req.json() }); return Response.json({ listening: 2 }); } };
  const relay = relayOf({ SL_RELAY_URL: 'https://relay.example/', SL_RELAY_SECRET: 's3', RELAY });
  assert.equal(relay.url, 'wss://relay.example'); assert.deepEqual(await relay.send('sp|page', { type: 'edits' }), { listening: 2 });
  assert.deepEqual(seen, [{ url: 'https://relay.example/broadcast?key=sp%7Cpage', secret: 's3', body: { type: 'edits' } }]);
});

test('a Worker host keeps an image swapped in Figma for its capture and serves it; anything else is not its route', async () => {
  const cap = 'cabcdef03'; const kv = new Map([[`figma:${cap}`, JSON.stringify({ cap, url: URL_ATTEND, edits: {} })]]); const env = { SL_STATE: { put: async (k, v) => kv.set(k, v), get: async (k) => (kv.has(k) ? JSON.parse(kv.get(k)) : null) } };
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4, 5, 6, 7, 8]).toString('base64');
  const up = await figmaWorkerRoutes(new Request('https://w.example/api/figma/image', { method: 'POST', body: JSON.stringify({ cap, data: png }) }), env, {});
  const { url } = await up.json(); assert.match(url, /^https:\/\/w\.example\/api\/figma\/img\/[a-f0-9]{64}\.png$/);
  const got = await figmaWorkerRoutes(new Request(url), env, {}); assert.equal(got.headers.get('content-type'), 'image/png'); assert.equal((await got.arrayBuffer()).byteLength, 16);
  const bad = await figmaWorkerRoutes(new Request('https://w.example/api/figma/image', { method: 'POST', body: JSON.stringify({ cap, data: Buffer.from('not an image at all').toString('base64') }) }), env, {}); assert.equal(bad.status, 400);
  assert.equal(await figmaWorkerRoutes(new Request('https://w.example/api/other'), env, {}), null);
});

test("the plugin's build: a deployment's hosted server, name and id; the source reaches the local server only", async () => {
  const src = await readFile(path.join(HERE, '../plugin/ui.html'), 'utf8'); assert.match(src, /HOSTED = ''/);
  assert.deepEqual(JSON.parse(await readFile(path.join(HERE, '../plugin/manifest.json'), 'utf8')).networkAccess.allowedDomains, ['none']);
  const out = await mkdtemp(path.join(os.tmpdir(), 'figma-plugin-'));
  execFileSync(process.execPath, [path.join(HERE, '../plugin/build.mjs'), '--api', 'https://stardust.example.com', '--name', 'Ours', '--id', 'ours-dev', '--out', out], { stdio: 'ignore' });
  const m = JSON.parse(await readFile(path.join(out, 'manifest.json'), 'utf8')); assert.equal(m.name, 'Ours'); assert.equal(m.id, 'ours-dev'); assert.deepEqual(m.networkAccess.allowedDomains, ['https://stardust.example.com']);
  assert.match(await readFile(path.join(out, 'ui.html'), 'utf8'), /HOSTED = "https:\/\/stardust\.example\.com"/);
});

test("a font the page names by its own alias is shown in Figma as the same family, by its plain name", async () => {
  const code = await readFile(path.join(HERE, '../plugin/code.js'), 'utf8');
  const block = /\/\* FONT-MATCH-START \*\/([\s\S]*?)\/\* FONT-MATCH-END \*\//.exec(code)[1];
  const { fontMatch } = new Function(`${block}; return { fontMatch };`)();
  const W = { thin: 100, light: 300, regular: 400, medium: 500, semibold: 600, bold: 700, black: 900 };
  const weight = (st) => W[st.toLowerCase().replace(/[\s_-]/g, '').replace(/italic|oblique/, '') || 'regular'] || 400;
  const figma = [['Inter', 'Regular'], ['Inter', 'Medium'], ['Inter', 'Bold'], ['Inter', 'Italic'], ['Inter Variable', 'Regular'], ['Proxima Nova', 'Regular'], ['Proxima Nova', 'Semibold'], ['Roboto Flex', 'Regular']].map(([family, style]) => ({ family, style }));
  assert.deepEqual(fontMatch({ family: 'interVariable', style: 'Medium' }, figma, weight), { family: 'Inter', style: 'Medium' });
  assert.deepEqual(fontMatch({ family: 'Inter var', style: 'Regular' }, figma, weight), { family: 'Inter', style: 'Regular' });
  assert.deepEqual(fontMatch({ family: 'proxima-nova', style: 'Bold' }, figma, weight), { family: 'Proxima Nova', style: 'Semibold' }); // the nearest weight
  assert.deepEqual(fontMatch({ family: 'interVariable', style: 'Medium Italic' }, figma, weight), { family: 'Inter', style: 'Italic' }); // the slant first
  assert.equal(fontMatch({ family: 'Gotham', style: 'Regular' }, figma, weight), null); // not in Figma: stays missing, named on the page
  assert.equal(fontMatch({ family: 'Roboto', style: 'Regular' }, figma, weight), null); // another family, not a near name
});

test('the parts sent to Figma from a browser\'s space are listed for the person whose space it is; someone else who names it has their own', async () => {
  const people = { ana: { email: 'ana@example.com', name: 'Ana', userId: 'U_ANA', via: 'session' }, ben: { email: 'ben@example.com', name: 'Ben', userId: 'U_BEN', via: 'session' } };
  const signedIn = createHandler({ modules: [figmaModule()], auth: { config: { required: true, signIn: null }, user: async (ctx, req) => people[req.body?.who] || null } });
  const ctx = makeCtx(); const as = async (who, route, body = {}) => { const r = await signedIn({ method: 'POST', route, body: { url: URL_ATTEND, who, space: 'sp_ana001', ...body }, query: {} }, ctx); assert.equal(r.status, 200, `${who} ${route} ${JSON.stringify(r.body)}`); return r.body; };
  await as('ana', 'figma/capture', { cap: 'cana00001', label: 'Ana sent this', tree: { tag: 'div' } });
  assert.deepEqual((await as('ana', 'figma/state')).caps.map((c) => c.label), ['Ana sent this']); assert.deepEqual((await as('ben', 'figma/state')).caps, []);
  await as('ben', 'figma/capture', { cap: 'cben00001', label: 'Ben sent this', tree: { tag: 'div' } });
  assert.deepEqual((await as('ben', 'figma/state')).caps.map((c) => c.label), ['Ben sent this']); assert.deepEqual((await as('ana', 'figma/state')).caps.map((c) => c.label), ['Ana sent this']);
});

// what a stretch of Figma work is kept as: the parts the add-on writes, each checked; anything else and the stretch is not kept
const keepOf = async (ops, seed = null) => { const ctx = makeCtx(); const th = await call(ctx, 'threads', { selector: '.hero h2', text: 'a greener title' }, { local: true }); const tid = th.body.thread.id;
  if (seed) { const list = await ctx.store.get('threads:u_main_demo_example_aem_page_attend'); list.find((t) => t.id === tid).entries.push({ id: 'e_held1', author: 'stardust', text: 'Done.', proposal: { id: 'p_held1', ops: seed } }); await ctx.store.put('threads:u_main_demo_example_aem_page_attend', list); }
  await ctx.store.put('figma:cabcdef14', { cap: 'cabcdef14', threadId: tid, edits: {} });
  const r = await call(ctx, 'figma/keep', { cap: 'cabcdef14', entry: { id: 'fsabcd14', cap: 'cabcdef14', threadId: tid, lines: ['Title: restyled'], edits: 1 }, ops }, { local: true }); return { r, ctx, tid }; };
const T = '[data-slp="cabcdef14-3"]';
test('a stretch of Figma work keeps what the add-on writes: marks, a style, words, styled spans, an icon, a link, a picture, moves', async () => {
  const ops = [{ op: 'attr', target: 'main > div > a.button', set: { 'data-slp': 'cabcdef14-3' } }, { op: 'style', css: `${T} { color: rgb(100, 199, 55) !important; }` },
    { op: 'content', target: T, index: 0, text: 'New words' }, { op: 'content', target: T, index: 2, html: '<span data-sl-seg="" style="color: rgb(1, 2, 3) !important; font-family: &quot;Acme Sans&quot; !important;">New</span><span data-sl-seg=""> words</span>' },
    { op: 'content', target: T, html: '<path d="M1 1L9 9" fill="none" stroke="currentColor" stroke-width="2"></path><circle cx="5" cy="5" r="2"></circle>', viewBox: '0 0 24 24' },
    { op: 'attr', target: T, set: { href: 'https://www.example.com/tickets?a=1&b=2' } }, { op: 'attr', target: `${T} img`, set: { src: 'https://www.example.com/api/image/abc.png', style: 'object-fit: cover !important' }, remove: ['srcset'] },
    { op: 'attr', target: `picture:has(> ${T}) > source`, set: { srcset: 'https://www.example.com/api/image/abc.png' } }, { op: 'move', target: T, parent: '[data-slp="cabcdef14-1"]', position: 'beforeend' }];
  const { r } = await keepOf(ops); assert.equal(r.status, 200, JSON.stringify(r.body)); assert.deepEqual(r.body.entry.proposal.ops, ops);
});
test("a part the page's comments already hold is kept again with a stretch of Figma work", async () => {
  const held = [{ op: 'script', js: 'window.MARKER = 1' }]; const { r } = await keepOf([{ op: 'style', css: `${T} { color: red; }` }, ...held], held); assert.equal(r.status, 200, JSON.stringify(r.body)); assert.equal(r.body.entry.proposal.ops.length, 2);
});
for (const [what, part] of [['a script', { op: 'script', js: 'window.MARKER = 1' }], ['a click', { op: 'click', target: 'button' }], ['markup put in', { op: 'insert', parent: 'main', html: '<p data-marker="1">x</p>' }],
  ['an event attribute', { op: 'attr', target: T, set: { onclick: 'window.MARKER = 1' } }], ['an address that is not a web address', { op: 'attr', target: T, set: { href: 'javascript:window.MARKER = 1' } }],
  ['an icon with a part that runs', { op: 'content', target: T, html: '<path d="M1 1" onclick="window.MARKER = 1"></path>' }], ['a style that loads another', { op: 'style', css: '@import url(https://www.example.com/a.css);' }]]) {
  test(`a stretch of Figma work with ${what} is not kept, and says why`, async () => {
    const { r, ctx, tid } = await keepOf([{ op: 'style', css: `${T} { color: red; }` }, part]); assert.equal(r.status, 400, JSON.stringify(r.body)); assert.match(r.body.error, /^This stretch of Figma work cannot be kept: /);
    const t = (await ctx.store.get('threads:u_main_demo_example_aem_page_attend')).find((x) => x.id === tid); assert.ok(!t.entries.some((e) => e.proposal)); });
}

// an icon redrawn in Figma, on its way to the page as a live edit (figma/edit): the whole <svg> is read tag by tag, with what an icon needs
const ICON = '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"><style>.a { fill: #123; }</style><g clip-path="url(#c)" filter="url(#f)"><path class="a" fill-rule="evenodd" d="M1 1L9 9Z"/><rect width="8" height="8" fill="url(#p)"/></g>'
  + '<defs><filter id="f" x="0" y="0" width="24" height="28" filterUnits="userSpaceOnUse" color-interpolation-filters="sRGB"><feFlood flood-opacity="0" result="b"/><feColorMatrix in="SourceAlpha" type="matrix" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 127 0" result="h"/><feOffset dy="4"/><feGaussianBlur stdDeviation="2"/><feComposite in2="h" operator="out"/><feBlend mode="normal" in2="b" result="e"/></filter>'
  + '<pattern id="p" patternContentUnits="objectBoundingBox" width="1" height="1"><use xlink:href="#i" transform="scale(0.01)"/></pattern><clipPath id="c"><rect width="24" height="24" fill="white"/></clipPath><image id="i" width="100" height="100" xlink:href="data:image/png;base64,iVBORw0KGgo="/></defs></svg>';
const edited = async (svg) => { const ctx = makeCtx(); await ctx.store.put('figma:cabcdef15', { cap: 'cabcdef15', url: URL_ATTEND, space: '', edits: {} }); const r = await call(ctx, 'figma/edit', { cap: 'cabcdef15', edits: [{ n: '3', svg }] }, { local: true }); assert.equal(r.status, 200, JSON.stringify(r.body)); return (await ctx.store.get('figma:cabcdef15')).edits['3']?.svg ?? null; };
test('an icon redrawn in Figma reaches the page as drawn: its shapes, a shadow, a pattern with its own picture, a style sheet of its own', async () => { assert.equal(await edited(ICON), ICON); });
for (const [what, svg] of [['a handler written with a space before the equals sign', '<svg viewBox="0 0 24 24"><g onclick ="window.MARKER = 1"><path d="M1 1"/></g></svg>'], ['a handler after a slash', '<svg viewBox="0 0 24 24"><path d="M1 1"/onclick="window.MARKER = 1"></svg>'],
  ['a script', '<svg viewBox="0 0 24 24"><script>window.MARKER = 1</script></svg>'], ['a link that runs', '<svg viewBox="0 0 24 24"><a xlink:href="jav&#97;script:window.MARKER = 1"><path d="M1 1"/></a></svg>'], ['an animation of an address', '<svg viewBox="0 0 24 24"><a><animate attributeName="href" to="x"/></a></svg>'],
  ['a picture from another address', '<svg viewBox="0 0 24 24"><image href="https://www.example.com/marker.png" width="1" height="1"/></svg>'], ['a paint from another address', '<svg viewBox="0 0 24 24"><path d="M1 1" fill="url(https://www.example.com/a.svg#marker)"/></svg>'],
  ['a style sheet that loads another', '<svg viewBox="0 0 24 24"><style>@import url(https://www.example.com/marker.css);</style></svg>'], ['a style sheet with an address', '<svg viewBox="0 0 24 24"><style>.a { fill: url(https://www.example.com/a.svg#marker); }</style></svg>'], ['HTML inside it', '<svg viewBox="0 0 24 24"><foreignObject><p>marker</p></foreignObject></svg>']]) {
  test(`an icon with ${what} does not reach the page`, async () => { assert.equal(await edited(svg), null); });
}
test('a stretch of Figma work keeps such an icon too, and not one with a picture from another address', async () => {
  const inner = ICON.replace(/^<svg[^>]*>/, '').replace(/<\/svg>$/, ''); const { r } = await keepOf([{ op: 'attr', target: '.hero svg', set: { 'data-slp': 'cabcdef14-3' } }, { op: 'content', target: T, html: inner, viewBox: '0 0 24 24' }]); assert.equal(r.status, 200, JSON.stringify(r.body));
  const no = await keepOf([{ op: 'content', target: T, html: '<image href="https://www.example.com/marker.png" width="1" height="1"></image>' }]); assert.equal(no.r.status, 400); });

// what an add-on's stretch may reach: its own marked parts, and elsewhere only the mark itself
for (const [what, part] of [["another element's address (a style sheet)", { op: 'attr', target: 'link[rel="stylesheet"]', set: { href: 'https://www.example.com/marker.css' } }], ["another element's address (a frame)", { op: 'attr', target: 'iframe', set: { src: 'https://www.example.com/marker' } }],
  ["another element's address (a link)", { op: 'attr', target: 'main a', set: { href: 'https://www.example.com/marker' } }], ['a mark and an address at once on an element that is not marked', { op: 'attr', target: 'main a', set: { 'data-slp': 'cabcdef14-9', href: 'https://www.example.com/marker' } }],
  ['the contents of an element that is not marked', { op: 'content', target: 'main', html: '<p data-marker="1">x</p>' }], ['an attribute the add-on never writes on a marked part', { op: 'attr', target: T, set: { class: 'marker' } }], ['a style attribute that is not the picture\'s fit', { op: 'attr', target: `${T} img`, set: { style: 'position: fixed; inset: 0' } }],
  ['an attribute taken off that is not the picture\'s old sources', { op: 'attr', target: T, remove: ['hidden'] }], ['a move of an element that is not marked', { op: 'move', target: 'main > div', parent: 'footer', position: 'beforeend' }]]) {
  test(`a stretch of Figma work with ${what} is not kept`, async () => { const { r } = await keepOf([{ op: 'style', css: `${T} { color: red; }` }, part]); assert.equal(r.status, 400, JSON.stringify(r.body)); assert.match(r.body.error, /^This stretch of Figma work cannot be kept: /); });
}
