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
// D8, a changed page (DESIGNER.md, Outputs): one draft answering the request, made by the variants agent with its plan and brief, kept as a set
// whose output is changed-page; saved as a version of the page (an sl-* branch and its DA folder, site-write.mjs versionOf), listed with the
// page's versions, recorded as a changed page.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { engineHost } from '../src/handlers.mjs';
import { memoryFor } from '../src/memorydb.mjs';
import { nodeDb } from '../src/db-node.mjs';
import { fold } from '../src/records.mjs';
import { versionOf, writeCode } from '../src/site-write.mjs';
import { makeCtx, post, stored, quiet, THREADS_KEY, PID } from './helpers.mjs';

const PLAIN = '<div>\n<div class="hero">\n<div>\n<div>\n<h1>Come along</h1>\n<p>Join us.</p>\n</div>\n</div>\n</div>\n</div>';
const DRAWN = [{ block: 'hero', classes: [], html: '<div class="hero block"><div><div><h1>Attend</h1></div></div></div>', css: '' }];
const USAGE = { 'blockusage2:example/demo': { usage: { hero: { total: 4, combos: { '': 4 }, examples: {} } }, content: [], pages: 3, where: {}, at: new Date().toISOString() } };
async function run(body) {
  const ctx = { ...makeCtx({ seed: { [THREADS_KEY]: [], ...USAGE } }), db: nodeDb(':memory:') }; const host = engineHost(ctx.store, {}, { db: ctx.db }); const calls = [];
  const engine = { async start(o) { calls.push(o);
      await host.made(o.doc, 'plans', { variants: JSON.stringify([{ slug: 'clearer', title: 'Clearer call', intent: 'The tickets button stands out.', changes: [{ kind: 'design', block: 'hero', name: 'bold-cta', what: 'A bolder button', section: 0, choice: true }] }]) }, 'c0');
      await host.made(o.doc, 'look', { block: 'hero', class: 'bold-cta', note: 'A bolder button.', css: '.hero.bold-cta a { font-weight: 700; }' }, 'c1');
      await host.made(o.doc, 'variant', { slug: 'clearer', title: 'Attend', intent: 'The tickets button stands out.', sections: JSON.stringify([{ from: 0, look: { block: 'hero', class: 'bold-cta' } }]) }, 'c2');
      host.started(o.doc, { conv: 5, sub: 1 }); return { convId: 5, subId: 1 }; },
    tools: async () => [], wait: async () => ({ status: 'done', answer: 1 }), answer: async () => 'One draft.', progress: (k, s) => host.progress(k, s) };
  host.attach(engine); ctx.engine = engine; ctx.waitUntil = () => {};
  const ev = await quiet(async () => { const r = await post(ctx, 'variants/make', { followUp: 'make the tickets button stand out', blocks: ['hero'], rendered: DRAWN, plain: PLAIN, ...body }); const out = []; for await (const x of r.stream) out.push(x); await r.job; return out; });
  return { ctx, calls, set: ev.at(-1).set };
}
const records = (ctx) => memoryFor({ ...ctx, memory: null }).records({ site: 'main--demo--example.aem.page', pages: [PID] });

describe('a run that ends with nobody there (the tab was closed)', () => {
  const begin = async (body = {}, script = true) => { const ctx = { ...makeCtx({ seed: { [THREADS_KEY]: [], ...USAGE } }), db: nodeDb(':memory:') }; const host = engineHost(ctx.store, {}, { db: ctx.db }); let over; const ended = new Promise((r) => { over = r; });
    const engine = { async start(o) { engine.doc = o.doc; host.started(o.doc, { conv: 5, sub: 1 }); return { convId: 5, subId: 1 }; }, tools: async () => [], wait: async () => { await ended; return { status: 'done', answer: 1 }; }, answer: async () => 'One draft.', progress: (k, s) => host.progress(k, s) };
    host.attach(engine); ctx.engine = engine; const jobs = []; ctx.waitUntil = (p) => jobs.push(p);
    const r = await post(ctx, 'variants/make', { followUp: 'make the tickets button stand out', blocks: ['hero'], rendered: DRAWN, plain: PLAIN, own: { with: ['Bolder'], without: [] }, ...body });
    for await (const x of r.stream) if (x.type === 'engine') break; // (the tab goes: the stream ends here, the run does not)
    const finish = async () => { if (script) { await host.made(engine.doc, 'plans', { variants: JSON.stringify([{ slug: 'clearer', title: 'Clearer call', intent: 'The tickets button stands out.', changes: [{ kind: 'design', block: 'hero', what: 'A bolder button', section: 0, choice: true }] }]) }, 'c0'); await host.made(engine.doc, 'variant', { slug: 'clearer', title: 'Attend', intent: 'The tickets button stands out.', sections: JSON.stringify([{ from: 0 }]) }, 'c2'); } over(); for (let i = 0; i < 80 && !(await stored(ctx)).at(-1).engine?.done; i += 1) await new Promise((x) => setTimeout(x, 25)); await Promise.all(jobs); };
    return { ctx, finish }; };
  const due = async (ctx) => (await ctx.store.get(`variantsdue:${PID}`)) || [];
  test('its drafts are on the board the next time the page is read: the same set, once, recorded as any run', async () => { await quiet(async () => {
    const { ctx, finish } = await begin(); assert.deepEqual((await post(ctx, 'variants', {})).body.sets, [], 'while it goes there is no set'); assert.equal((await due(ctx)).length, 1);
    await finish(); const [set, more] = (await post(ctx, 'variants', {})).body.sets; assert.equal(more, undefined); assert.deepEqual(set.variants.map((v) => [v.slug, v.draft]), [['clearer', true]]); assert.equal(set.followUp, 'make the tickets button stand out'); assert.deepEqual(set.own, { with: ['Bolder'], without: [] }); assert.equal(set.doc, undefined);
    assert.equal(set.threadId, (await stored(ctx)).at(-1).id); assert.equal((await post(ctx, 'variants', {})).body.sets.length, 1, 'read again: once'); assert.deepEqual(await due(ctx), []);
    assert.equal((await records(ctx)).filter((r) => r.step === 'run').length, 1);
    // taken off the board, it stays off
    await post(ctx, 'variants/remove', { setId: set.id, slug: 'clearer' }); assert.deepEqual((await post(ctx, 'variants', {})).body.sets[0].variants, []); }); });
  test('a run that made nothing leaves no set, and is not looked for again', async () => { await quiet(async () => { const { ctx, finish } = await begin({}, false); await finish(); assert.deepEqual((await post(ctx, 'variants', {})).body.sets, []); assert.deepEqual(await due(ctx), []); }); });
  test('a run that was watched to its end leaves nothing due', async () => { const { ctx, set } = await run({}); assert.deepEqual(await due(ctx), []); assert.equal((await post(ctx, 'variants', {})).body.sets[0].id, set.id); });
});
describe('a changed page', () => {
  test('made as one draft (whatever number came), its brief says a changed page, its set and thread say so, its run recorded as a changed page', async () => {
    const { ctx, calls, set } = await run({ output: 'changed-page', n: 3 });
    assert.equal(calls[0].doc.n, 1, 'one draft'); assert.match(calls[0].input, /The output:[\s\S]*a changed page: one draft of the page/); assert.equal(set.output, 'changed-page'); assert.equal(set.variants.length, 1);
    const t = (await stored(ctx)).at(-1); assert.equal(t.label, 'A changed page'); assert.equal(t.variants.output, 'changed-page');
    const recs = (await records(ctx)).filter((r) => r.step === 'run'); assert.equal(recs[0].action, 'changed-page'); assert.ok(recs[0].changes.some((c) => c.on === 'look:hero:bold-cta' && c.kind === 'design'));
    const plainRun = await run({}); assert.equal(plainRun.set.output, undefined, 'variants stay the default'); assert.equal((await records(plainRun.ctx)).find((r) => r.step === 'run').action, 'variants'); });
  test('a run keeps how it was asked for, so that it can be asked for again: whole only when nothing else went with it', async () => {
    const asked = async (body) => (await stored((await run(body)).ctx)).find((t) => t.variants).variants.asked;
    assert.deepEqual(await asked({ n: 2 }), { n: 2, whole: true });
    assert.deepEqual(await asked({ n: 3, context: 'Notes of today', intents: [] }), { n: 3 }, 'notes that are not in the comment');
  });
  test('runs started together keep their group on the thread: an id, how many, what is said of them; anything else is left out', async () => {
    const of = async (group) => { const { ctx } = await run({ output: 'changed-page', group }); return (await stored(ctx)).at(-1).variants; };
    const v = await of({ id: 'g_a1', n: 2, says: 'x'.repeat(400), more: 1 }); assert.deepEqual(v.group, { id: 'g_a1', n: 2, says: 'x'.repeat(300) }); assert.equal(v.output, 'changed-page');
    for (const no of [undefined, 'g_a1', { n: 2 }, { id: '<b>', n: 2 }, { id: 'g'.repeat(41) }]) assert.equal('group' in (await of(no)), false, JSON.stringify(no)); });
  test('saved as a version of the page: the set keeps where, the page\'s versions list it, its records say saved, saving over it makes another', async () => {
    const { ctx, set } = await run({ output: 'changed-page' }); const site = { org: 'example', site: 'demo', ref: 'main' };
    const ver = versionOf(site, 'Clearer call', '/attend'); assert.deepEqual(ver, { slug: 'clearer-call', branch: 'sl-clearer-call', path: '/drafts/stardust/attend/versions/clearer-call', url: 'https://sl-clearer-call--demo--example.aem.page/drafts/stardust/attend/versions/clearer-call' });
    assert.equal(versionOf(site, 'Clearer call', '/').url, 'https://sl-clearer-call--demo--example.aem.page/drafts/stardust/versions/clearer-call', 'the home page\'s versions are at the top of the drafts');
    const bad = await post(ctx, 'variants/written', { setId: set.id, urls: {}, version: { ...ver, name: 'Clearer call', branch: 'main' } }); assert.equal(bad.status, 400, 'never the site\'s own branch'); assert.match(bad.body.error, /not where a version of this page is kept/);
    assert.equal((await post(ctx, 'variants/written', { setId: set.id, urls: {}, version: { ...ver, name: 'Another name' } })).status, 400, 'nor a folder its name does not give');
    const r = await post(ctx, 'variants/written', { setId: set.id, urls: {}, version: { ...ver, name: 'Clearer call' }, branch: ver.branch, code: true, via: 'browser' }); assert.equal(r.status, 200);
    const st = r.body.sets.find((x) => x.id === set.id); assert.equal(st.version.branch, 'sl-clearer-call'); assert.equal(st.version.via, 'browser'); assert.equal(st.variants[0].url, ver.url); assert.equal(st.variants[0].draft, undefined);
    const view = r.body.views.find((x) => x.kind === 'changed'); assert.equal(view.setId, set.id); assert.equal(view.name, 'Clearer call'); assert.deepEqual(view.patches, []); assert.equal(view.eds.status, 'done'); assert.equal(view.eds.url, ver.url);
    const again = await post(ctx, 'variants/written', { setId: set.id, urls: {}, version: { ...ver, name: 'Clearer call' } }); assert.equal(again.body.views.filter((x) => x.kind === 'changed').length, 1, 'saved again: the same version');
    const states = fold(await records(ctx)); assert.equal(states.find((c) => c.on === 'look:hero:bold-cta').status, 'saved'); assert.ok((await records(ctx)).some((x) => x.action === 'changed-page' && x.step === 'save'));
    const vs = await post(ctx, 'views/save', { viewId: view.id, patches: [{ id: 'p1', ops: [] }] }); assert.notEqual(vs.body.view.id, view.id, 'a version saved over a changed page is a new one'); assert.deepEqual(vs.body.views.find((x) => x.id === view.id).patches, []); });
  test('a version gets its branch even with no new code: one commit with the page\'s code as it is, marked as Stardust\'s', async () => {
    const asked = []; const gh = async (m, p, body) => { asked.push([m, p, body]); if (p.endsWith('/git/ref/heads/main')) return { object: { sha: 'base1' } }; if (p.endsWith('/git/commits/base1')) return { tree: { sha: 'tree0' } }; if (p.endsWith('/git/commits')) return { sha: 'c1' }; return {}; };
    const r = await writeCode({ site: { org: 'example', site: 'demo', ref: 'main' }, path: '/attend', branchName: 'Clearer call', gh, always: true, sync: async () => true });
    assert.equal(r.branch, 'sl-clearer-call'); assert.ok(!asked.some(([, p]) => p.endsWith('/git/trees')), 'no tree to write'); const c = asked.find(([m, p]) => m === 'POST' && p.endsWith('/git/commits'))[2];
    assert.equal(c.tree, 'tree0'); assert.match(c.message, /^A version of \/attend: no new code\n\nSaved from Stardust Live \(/);
    const none = await writeCode({ site: { org: 'example', site: 'demo', ref: 'main' }, path: '/attend', branchName: 'x', always: true }); assert.equal(none.branch, null); assert.match(none.left[0], /not made without your GitHub token/); });
});
