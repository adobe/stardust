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
// The skills' Worker (skill-runner.js), run here in Node as it runs in the sandbox: the cohorts adapter (the audiences skill, unchanged for
// its author) and a browser module, their Optel reads through the fetch they are given (the background's, in the extension), the domain key
// a placeholder they never see the value of.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises'; import path from 'node:path'; import vm from 'node:vm'; import { fileURLToPath, pathToFileURL } from 'node:url';
import { audiencesOf } from '../../server/src/skills.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const runner = async () => vm.runInNewContext(`${await readFile(path.join(HERE, '../skill-runner.js'), 'utf8')}\n;slSkillRunner()`, { URL, Response, Blob, console });
// (what comes out of the other context, as plain data)
const j = (x) => JSON.parse(JSON.stringify(x));
const optel = await import(pathToFileURL(path.join(HERE, '../../server/src/vendor/optel-client.js')).href);
const T = new Date().toISOString();
const view = (url, ua = 'mobile:ios') => ({ id: Math.random().toString(36).slice(2), url, time: T, timeSlot: T, userAgent: ua, weight: 100, events: [{ checkpoint: 'enter' }, { checkpoint: 'click', source: '.cards a', target: 'https://www.example.com/x' }] });
const BUNDLES = [...Array(4)].map(() => view('https://www.example.com/')).concat([view('https://www.example.com/other')]);
// the background's fetch, as the Worker gets it: every URL it asked for kept, answered for this hour's file only
const fetcher = () => { const asked = []; const hour = T.slice(11, 13); return { asked, fetch: async (u) => { asked.push(u); return new Response(JSON.stringify({ rumBundles: new URL(u).pathname.endsWith(`/${hour}`) ? BUNDLES : [] }), { status: 200 }); } }; };

describe('the skills\' Worker', () => {
  test('the cohorts skill through the adapter: its own client, sizing and rules; the audiences shape a run reads', async () => {
    const R = await runner(); const { asked, fetch } = fetcher();
    // the skill's three files, as its repository has them (a sizing that puts every view in one cohort)
    const size = { sizeCohorts: (o, rules, views, { path }) => ({ meta: { views: o.weightOf(views), bundles: views.length, path, start: '2026-12-01', end: '2026-12-15', weeks: 2 }, today: { didNothing: 0.5 },
      rules: [{ id: 'phone', label: 'On a phone', share: 1, views: o.weightOf(views), bundles: views.length, experience: 'quick', today: { didNothing: 0.5, goalRate: 0.1, topClicks: [{ click: 'Get a quote', share: 0.4 }, { click: 'undefined', share: 0.1 }] } }],
      columns: [{ nodes: [{ id: 'd-m', label: 'Mobile' }] }, { nodes: [{ id: 'r-phone', label: 'On a phone' }] }, { nodes: [{ id: 'x-quick', label: 'Quick answers' }] }],
      links: [{ s: 'd-m', t: 'r-phone', views: o.weightOf(views) }, { s: 'r-phone', t: 'x-quick', views: o.weightOf(views) }] }) };
    const rules = { default: { rules: [{ id: 'phone', goal: { label: 'ask for a quote' } }], experiences: { quick: { label: 'Quick answers' } } } };
    const base = 'https://cdn.example/gh/owner/skills@abc1234/'; const loaded = [];
    const load = async (u) => { loaded.push(u); return u.endsWith('client.js') ? optel : u.endsWith('size.js') ? size : rules; };
    const skill = { id: 'cohorts', kind: 'optel-cohorts', repo: 'owner/skills', ref: 'abc1234', files: { client: 'client.js', size: 'size.js', rules: 'rules.js' } };
    const r = j(await R.run({ skill, base, page: { domain: 'www.example.com', path: '/' } }, { fetch, load }));
    assert.deepEqual(loaded, [`${base}client.js`, `${base}size.js`, `${base}rules.js`]);
    assert.ok(asked.length >= 24, 'a day of hourly files at least'); assert.ok(asked.every((u) => new URL(u).searchParams.get('domainkey') === R.HELD), 'the key is the background\'s to add');
    assert.ok(asked.every((u) => u.startsWith('https://bundles.aem.page/bundles/www.example.com/')));
    const d = audiencesOf(r.data); assert.ok(d, 'the shape a run reads'); assert.equal(d.audiences[0].label, 'On a phone'); assert.equal(d.audiences[0].sampled, r.data.facts.sampled); assert.equal(d.audiences[0].goal, 'ask for a quote');
    assert.deepEqual(d.audiences[0].topClicks.map((c) => c.label), ['Get a quote'], 'named for people'); assert.deepEqual(d.flow.links.map((l) => [l.source, l.target]), [['from Mobile', 'On a phone'], ['On a phone', 'to Quick answers']]);
    assert.equal(d.source.domain, 'www.example.com'); assert.equal(d.facts.days, 30, 'too few views in a day or a week: the month'); });
  test('no views of the page: said, not sized', async () => {
    const R = await runner(); const fetch = async () => new Response(JSON.stringify({ rumBundles: [] }));
    const r = await R.run({ skill: { kind: 'optel-cohorts', files: { client: 'c', size: 's', rules: 'r' } }, base: 'b/', page: { domain: 'www.example.com', path: '/' } }, { fetch, load: async (u) => (u.endsWith('c') ? optel : {}) });
    assert.match(r.error, /no views of www\.example\.com\/ in the last 30 days/); });
  test('a browser module: run with Stardust\'s Optel client, its reads on the page\'s domain through the background; its findings returned as they are', async () => {
    const R = await runner(); const { asked, fetch } = fetcher(); const progress = [];
    const mod = { async run({ page, optel: o, progress: say }) { const { bundles } = await o.loadBundles({ domain: 'www.other.com', domainKey: 'stolen?', last: '1d', granularity: 'hour' }); say('read');
      return { findings: [{ id: 'f_mod00001', kind: 'friction', says: `${o.weightOf(bundles)} views of ${page.path}`, strength: 'measured' }], extra: 'dropped' }; } };
    const r = j(await R.run({ skill: { kind: 'browser-module', files: { module: 'run.js' } }, base: 'b/', page: { domain: 'www.example.com', path: '/' } }, { client: 'CLIENT', fetch, progress: (t) => progress.push(t), load: async (u) => (u === 'CLIENT' ? optel : mod) }));
    assert.deepEqual(r, { result: { findings: [{ id: 'f_mod00001', kind: 'friction', says: '500 views of /', strength: 'measured' }] } });
    assert.ok(asked.every((u) => u.includes('/bundles/www.example.com/') && new URL(u).searchParams.get('domainkey') === R.HELD), 'its own domain and key are not its to choose'); assert.deepEqual(progress, ['read']);
    assert.match((await R.run({ skill: { kind: 'browser-module', files: { module: 'x' } }, base: '', page: {} }, { client: 'C', fetch, load: async () => ({}) })).error, /exports no run/);
    assert.match((await R.run({ skill: { kind: 'magic' }, page: {} }, { fetch })).error, /does not run skills of the kind magic/); });
});

// a skill's files run from their checked text: each a module at an address of its own, its imports of the others pointing at theirs
// (in the Worker the addresses are blobs; here data: addresses, which Node imports)
const address = (text) => `data:text/javascript;base64,${Buffer.from(text).toString('base64')}`; const load = (u) => import(u);
describe('the skills\' Worker runs files from their checked text', () => {
  const SOURCES = { 'skills/a/run.js': "import { label } from '../lib/label.js';\nimport { twice } from \"./twice.js\";\nexport async function run({ page }) { return { findings: [{ id: 'f_file0001', kind: 'traffic', says: label(twice(21), page.path), strength: 'reported' }] }; }\n",
    'skills/lib/label.js': "import { twice } from '../a/twice.js';\nexport const label = (n, p) => `${n} on ${p} (${twice(1)})`;\n", 'skills/a/twice.js': 'export const twice = (n) => n * 2;\n' };
  const IMPORTS = { 'skills/a/run.js': { '../lib/label.js': 'skills/lib/label.js', './twice.js': 'skills/a/twice.js' }, 'skills/lib/label.js': { '../a/twice.js': 'skills/a/twice.js' }, 'skills/a/twice.js': {} };
  test('a file and what it imports, across folders, one module each however often it is imported', async () => {
    const R = await runner(); const made = []; const file = R.moduleLoader(SOURCES, IMPORTS, { address: (t) => { made.push(t); return address(t); }, load });
    const m = await file('skills/a/run.js'); assert.equal((await m.run({ page: { path: '/x' } })).findings[0].says, '42 on /x (2)'); assert.equal(made.length, 3, 'twice.js is made once');
    assert.ok(made.every((t) => !/from ['"]\.{1,2}\//.test(t)), 'no import is left pointing at the network or a relative place'); });
  test('a file that was not checked does not run; files that import each other in a circle do not hang', async () => {
    const R = await runner(); const file = R.moduleLoader(SOURCES, IMPORTS, { address, load }); await assert.rejects(file('skills/a/other.js'), /not among the files that were checked/);
    const loop = R.moduleLoader({ 'a.js': "import './b.js';\nexport const a = 1;\n", 'b.js': "// see './a.js'\nexport const b = 2;\n" }, { 'a.js': { './b.js': 'b.js' }, 'b.js': { './a.js': 'a.js' } }, { address, load }); assert.equal((await loop('a.js')).a, 1); });
  test('a job with its files\' text runs from it, nothing loaded by address', async () => {
    const R = await runner(); const { fetch } = fetcher(); const loaded = [];
    const r = j(await R.run({ skill: { kind: 'browser-module', files: { module: 'skills/a/run.js' } }, base: 'https://cdn.example/gh/o/r@abc/', sources: SOURCES, imports: IMPORTS, page: { domain: 'www.example.com', path: '/' } },
      { client: 'CLIENT', fetch, address, load: async (u) => { loaded.push(u.slice(0, 5)); return u === 'CLIENT' ? optel : import(u); } }));
    assert.equal(r.result.findings[0].says, '42 on / (2)'); assert.deepEqual(loaded, ['CLIEN', 'data:'], 'the client, then the skill\'s module from its text'); });
});
