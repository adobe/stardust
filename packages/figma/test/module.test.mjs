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

test('a Worker host keeps an image swapped in Figma by its hash and serves it; anything else is not its route', async () => {
  const kv = new Map(); const env = { SL_STATE: { put: async (k, v) => kv.set(k, v), get: async (k) => (kv.has(k) ? JSON.parse(kv.get(k)) : null) } };
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4, 5, 6, 7, 8]).toString('base64'); const hash = 'a'.repeat(32);
  const up = await figmaWorkerRoutes(new Request('https://w.example/api/figma/image', { method: 'POST', body: JSON.stringify({ hash, data: png }) }), env, {});
  assert.deepEqual(await up.json(), { url: `https://w.example/api/figma/img/${hash}.png` });
  const got = await figmaWorkerRoutes(new Request(`https://w.example/api/figma/img/${hash}.png`), env, {}); assert.equal(got.headers.get('content-type'), 'image/png'); assert.equal((await got.arrayBuffer()).byteLength, 16);
  const bad = await figmaWorkerRoutes(new Request('https://w.example/api/figma/image', { method: 'POST', body: JSON.stringify({ hash, data: Buffer.from('not an image at all').toString('base64') }) }), env, {}); assert.equal(bad.status, 400);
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
