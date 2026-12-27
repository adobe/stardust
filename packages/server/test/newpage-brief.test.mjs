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
// What a creator's brief asks beyond its words, and what the page takes from where it was started: the rules the agent went through, the
// links it chose, a list of pictures that is a note, a description with an apostrophe, the look of the page it was drawn on.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import * as NP from '../src/newpage.mjs';
import * as CK from '../src/newpage-checks.mjs';
import { madeBlock } from '../src/block.mjs';
import { engineHost } from '../src/handlers.mjs';
import { makeCtx, stored, quiet, post, THREADS_KEY, PID, URL_ATTEND } from './helpers.mjs';

const IMAGES = [{ n: 1, label: 'door.jpg', url: 'https://x/a.jpg' }];
const thread = () => ({ id: 't_n', kind: 'designer', selector: 'main', label: 'New page', createdAt: 'x', newPage: { path: '/visit' }, entries: [{ id: 'e_n1', author: 'designer', text: 'a page', at: 'x' }] });
const DOC = { kind: 'newpage', threadId: 't_n', pageId: PID, url: URL_ATTEND, space: '', path: '/visit', blocks: ['cards'], made: [], images: IMAGES, packKey: null };

describe('a picture\'s description', () => {
  const alts = (html, o = {}) => [...(NP.pageDocOf({ title: 'T', html }, { images: IMAGES, ...o }).html || '').matchAll(/alt="([^"]*)"/g)].map((m) => m[1]);
  test('it is kept to its own closing quote', () => {
    assert.deepEqual(alts('<div><img src="attachment:1" alt="A hand holding the bank\'s app"></div>'), ["A hand holding the bank's app"]);
    assert.deepEqual(alts('<div><img src=\'attachment:1\' alt=\'The "open" sign\'></div>'), ['The &quot;open&quot; sign']);
    assert.deepEqual(alts('<div><img src="attachment:1" alt="Salt &amp; pepper"></div>'), ['Salt &amp; pepper'], 'an entity is not written twice');
    assert.deepEqual(alts('<div><img src="attachment:1"></div>'), ['']); });
  test('one of the site\'s own pictures too', () => {
    assert.deepEqual(alts('<div><img src="/media_1abc.jpg" alt="The shop\'s door"></div>', { site: 'https://main--demo--example.aem.page/attend' }), ["The shop's door"]); });
});

describe('a file that lists the pictures', () => {
  const CSV = 'file,where,description\ndoor.jpg,top of the page,A family at the door\nkeys 2.png,the steps,Keys on a table\nchart.webp,the rates,A chart going down';
  test('is a note: none of its lines is a part the page must carry', () => {
    const m = CK.materialOf({ intent: 'a page', files: [{ label: 'text.md', text: '# Your home\n\nWe help you buy it.', role: 'content' }, { label: 'pictures.csv', text: CSV, role: 'content' }] });
    assert.deepEqual(CK.sentencesOf(m.text), ['Your home', 'We help you buy it.']); });
  test('a line naming a picture inside a text file is a note too; words beside a picture are not', () => {
    assert.deepEqual(CK.sentencesOf('Put door.jpg here\n\nWe help you.\n\n![The door](door.jpg) Come in.'), ['We help you.', 'Come in.']); });
  test('a brief beside the words is a note too: what it says of the page is no part of it; alone, it is what there is', () => {
    const brief = { label: 'winter-brief.docx', text: 'Who it is for\n\nPeople who drive in snow.\n\nThe words are in page-copy.md: use them as they are.', role: 'content' }; const copy = { label: 'page-copy.md', text: '# Winter tyres\n\nWe fit them.', role: 'content' };
    assert.deepEqual(CK.sentencesOf(CK.materialOf({ intent: 'a page', files: [brief, copy] }).text), ['Winter tyres', 'We fit them.']);
    // (known by what it says too: it names the other files, or calls itself a brief)
    assert.deepEqual(CK.sentencesOf(CK.materialOf({ intent: 'a page', files: [{ ...brief, label: 'one.docx' }, copy] }).text), ['Winter tyres', 'We fit them.']);
    assert.deepEqual(CK.sentencesOf(CK.materialOf({ intent: 'a page', files: [{ ...brief, label: 'one.docx', text: '# Brief: a page for drivers\n\nCalm and clear.' }, copy] }).text), ['Winter tyres', 'We fit them.']);
    assert.ok(CK.sentencesOf(CK.materialOf({ intent: 'a page', files: [brief] }).text).includes('People who drive in snow.'));
    assert.ok(CK.sentencesOf(CK.materialOf({ intent: 'a page', files: [{ ...copy, label: 'one.md' }, { label: 'two.md', text: 'A brief stop is enough.', role: 'content' }] }).text).includes('A brief stop is enough.')); });
  test('a table of words stays content', () => {
    const m = CK.materialOf({ intent: 'a page', files: [{ label: 'fees.csv', text: 'fee,cost\nSet up,$0\nMonthly,$10', role: 'content' }] }); assert.ok(CK.sentencesOf(m.text).length >= 2); });
});

describe('the rules of the brief', () => {
  const RULES = [{ rule: 'No request to YouTube before play', kept: false, why: 'the site\'s video block loads it at once' }, { rule: 'One slide a press', kept: true, why: '' }];
  test('the ones not kept come first among what the creator reads, each with why', () => {
    const l = CK.resultLines(CK.resultsOf({ html: '<div><p>Hi</p></div>', rules: CK.rulesOf(JSON.stringify(RULES)) }));
    assert.deepEqual(l[0], { kind: 'rules', title: '1 thing you asked for is not done', items: ['No request to YouTube before play: the site\'s video block loads it at once'] }); });
  test('text that is no list is no rule, and stops nothing', () => { assert.deepEqual(CK.rulesOf('all kept'), []); assert.deepEqual(CK.rulesOf(undefined), []); });
  test('the host keeps them with the page', async () => {
    const ctx = makeCtx({ seed: { [THREADS_KEY]: [thread()] } }); const host = engineHost(ctx.store);
    await quiet(() => host.made(DOC, 'newpage', { title: 'Visit', html: '<div><h1>Visit</h1></div>', rules: JSON.stringify(RULES) }, 'c1'));
    assert.deepEqual((await stored(ctx))[0].entries.at(-1).newPage.checks.lines.map((x) => x.kind), ['rules', 'images']); });
});

describe('a link the creator gave no target for', () => {
  const m = { text: '', links: [{ href: '/rates', label: 'Our rates' }], cut: [] }; const html = '<div><p><a href="/rates">Our rates</a> <a href="/contact">Book a call</a> <a href="#steps">Steps</a> <a href="tel:131">Call</a></p></div>';
  test('is said with where Stardust pointed it', () => {
    assert.deepEqual(CK.resultLines(CK.resultsOf({ html, material: m })).filter((l) => l.kind === 'chosen'), [{ kind: 'chosen', title: 'Stardust chose where 1 link leads', items: ['Book a call: /contact'] }]); });
  test('and still is after a change to the page: the page\'s own links are not ones the creator gave', () => {
    const r = CK.resultsOf({ html, material: CK.withMaterial(m, { links: [{ href: '/contact', label: 'Book a call', had: true }, { href: '/old', label: 'Old', had: true }] }) });
    assert.deepEqual(r.chosen.map((l) => l.href), ['/contact']); assert.equal(r.links.given, 1); });
});

describe('the look of the page it was started from', () => {
  test('its theme and template, and nothing that is not a plain word', () => {
    assert.deepEqual(NP.pageLookOf({ theme: 'page-white', template: 'landing' }), { Theme: 'page-white', Template: 'landing' });
    assert.deepEqual(NP.pageLookOf({ theme: '<b>', template: '' }), {}); assert.deepEqual(NP.pageLookOf(undefined), {}); });
  test('is written in the new page\'s metadata, and kept with it', async () => {
    const ctx = makeCtx({ seed: { [THREADS_KEY]: [thread()] } }); const host = engineHost(ctx.store);
    await quiet(() => host.made({ ...DOC, look: { Theme: 'page-white' } }, 'newpage', { title: 'Visit', html: '<div><h1>Visit</h1></div>', rules: '[]' }, 'c1'));
    const np = (await stored(ctx))[0].entries.at(-1).newPage; assert.match(np.html, /<div class="metadata">[\s\S]*<div>Theme<\/div><div>page-white<\/div>/); assert.deepEqual(np.look, { Theme: 'page-white' }); });
  test('goes with the request, for a new page and for a change to a draft of before', async () => {
    const old = { ...thread(), id: 't_old', engine: { conv: 4, sub: 1, done: true }, entries: [...thread().entries, { id: 'e_1', author: 'stardust', text: 'x', at: 'x', newPage: { path: '/visit', title: 'V', html: '<body><main><div><h1>V</h1></div></main></body>', blocks: [], images: [] } }] };
    const ctx = makeCtx({ seed: { [THREADS_KEY]: [old] } }); const host = engineHost(ctx.store); const calls = [];
    const engine = { async start(o) { calls.push(o.doc); host.started(o.doc, { conv: 4, sub: 2 }); return { convId: 4, subId: 2 }; }, tools: async () => [], wait: async () => ({ status: 'done', answer: 1 }), answer: async () => 'Done.', progress: (k, s) => host.progress(k, s) };
    host.attach(engine); ctx.engine = engine; ctx.waitUntil = () => {}; const go = (route, b) => quiet(async () => { const r = await post(ctx, route, b); assert.ok(r.stream, JSON.stringify(r.body)); for await (const x of r.stream) void x; });
    await go('page/new', { intent: 'a page', path: '/new-one', look: { theme: 'page-white' } }); await go('page/change', { threadId: 't_old', text: 'shorter', look: { theme: 'page-white' } });
    assert.deepEqual(calls.map((d) => d.look), [{ Theme: 'page-white' }, { Theme: 'page-white' }]); });
});

describe('a new block\'s buttons', () => {
  const ARGS = { name: 'step-row', title: 'Step row', note: 'Steps in a row.', css: '.step-row { display: grid; }', contract: '{}', sample: '<div class="step-row"><div><div>[Step]</div></div></div>' };
  const js = (body) => `export default function decorate(block) { ${body} }`;
  test('a module that chooses their look by the author\'s <strong> is refused: the site has taken it away by then', () => {
    assert.match(madeBlock({ ...ARGS, js: js("block.querySelectorAll('a').forEach((a) => { a.className = a.closest('strong') ? 'button primary' : 'button secondary'; });") }).error, /look by <strong> or <em>/);
    assert.match(madeBlock({ ...ARGS, js: js("const main = block.querySelector('strong a'); if (main) main.classList.add('primary');") }).error, /look by <strong> or <em>/); });
  test('one that moves them as they are is made; so is one that reads <strong> for something else, or has a button of its own', () => {
    for (const b of ["const row = document.createElement('div'); block.querySelectorAll('a').forEach((a) => row.append(a)); block.append(row);", "const t = block.querySelector('strong'); if (t) t.id = 'x';", "const b = document.createElement('button'); b.className = 'step-row-next'; block.append(b);"]) assert.equal(madeBlock({ ...ARGS, js: js(b) }).error, undefined, b); });
});
