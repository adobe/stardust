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
// A document kept before the reader was there is mended where it is handed out (a thread's new page, a variant's document, a migrated page,
// a design push's examples), so a draft made earlier still opens and saves; one the reader passes goes out byte for byte. Mending also takes
// a control character out of the words, keeps the links people write to other apps, reads an address with its character references, and
// says what it took out. The run that redesigns a prepared page reads what its model wrote before it is streamed or kept.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import * as CC from '../src/change-checks.mjs';
import { pageDocOf } from '../src/newpage.mjs';
import { docOk, designFilesOk } from '../src/site-write.mjs';
import { migrationOf } from '../src/migrate.mjs';
import * as FX from '../src/fix.mjs';
import { createHandler, handle } from '../src/handlers.mjs';
import { draftStore } from '../src/draft.mjs';
import { nodeDb } from '../src/db-node.mjs';
import { makeCtx, post, quiet, THREADS_KEY, PID, URL_ATTEND } from './helpers.mjs';

const frame = (inner) => `<body><header></header><main>${inner}</main><footer></footer></body>`;
// a document as it was kept before: a comment, a > in a title, align on a cell; and one the reader passes as it is
const KEPT = frame('<div><!-- the opening --><h1>Our team</h1><p title="5 > 3">Who we are.</p><table><tr><td align="right">1</td></tr></table><div class="metadata"><div><div>Title</div><div>Team</div></div></div></div>');
const FINE = frame('<div><h1>Our team</h1><p title="t">Who we are. <a href="tel:+1 800 555 0100">Call</a></p><table><tr><td>1</td></tr></table><div class="metadata"><div><div>Title</div><div>Team</div></div></div></div>');
const mendedOk = (html, what) => { assert.ok(docOk(html), `${what}: ${html}`); assert.match(html, /<h1>Our team<\/h1><p title="5 &gt; 3">Who we are\.<\/p><table><tr><td>1<\/td><\/tr><\/table>/, what); assert.doesNotMatch(html, /<!--|align=/, what); };

describe('a document kept earlier, where it is handed out', () => {
  const thread = (html) => ({ id: 't_n', kind: 'designer', selector: 'main', newPage: { path: '/about/team' }, entries: [{ id: 'e_0', author: 'designer', text: 'a page for our team', at: '2026-01-01T10:00:00Z' }, { id: 'e_1', author: 'stardust', text: 'The page Team.', at: '2026-01-01T10:01:00Z', newPage: { path: '/about/team', title: 'Team', html, blocks: [], images: [], callId: 'c1' } }] });
  test('a thread\'s new page: its draft, and the thread itself as a page reads it, hold the mended document; what is kept stays as it was', async () => {
    const ctx = makeCtx({ seed: { [THREADS_KEY]: [thread(KEPT)] } }); mendedOk((await post(ctx, 'page/draft', { threadId: 't_n' })).body.html, 'page/draft');
    const listed = await handle({ method: 'GET', route: 'threads', body: {}, query: { url: URL_ATTEND } }, ctx); mendedOk(listed.body.threads[0].entries[1].newPage.html, 'threads');
    const first = await post(ctx, 'identify', {}); mendedOk(first.body.threads[0].entries[1].newPage.html, 'identify'); assert.equal((await ctx.store.get(THREADS_KEY))[0].entries[1].newPage.html, KEPT);
  });
  test('a variant\'s document', async () => {
    const v = { setId: 'vs_1', path: '/attend/variants/set-1/members', slug: 'members', title: 'A', html: KEPT, plan: '[]', looks: [], blocks: [] };
    const t = { id: 't_v', kind: 'designer', selector: 'main', label: 'Variants', createdAt: 'x', entries: [{ id: 'e_v1', author: 'designer', text: 'variants', at: 'x' }, { id: 'e_v', author: 'stardust', text: 'v', at: 'x', variant: v }] };
    const set = { id: 'vs_1', threadId: 't_v', doc: { kind: 'variants', threadId: 't_v', pageId: PID, url: URL_ATTEND, space: '', path: '/attend' }, at: 'x', variants: [{ path: v.path, slug: 'members', looks: [], blocks: [], draft: true }], made: { looks: [], blocks: [] } };
    const ctx = makeCtx({ seed: { [THREADS_KEY]: [t], [`variants:${PID}`]: [set] } }); mendedOk((await post(ctx, 'variants/doc', { setId: 'vs_1', slug: 'members' })).body.html, 'variants/doc');
    const listed = await handle({ method: 'GET', route: 'threads', body: {}, query: { url: URL_ATTEND } }, ctx); mendedOk(listed.body.threads[0].entries[1].variant.html, 'threads');
  });
  test('a migrated page, and the examples of a design push\'s plan', async () => {
    const URL = 'https://main--demo--example.aem.page/attend'; const ANA = { email: 'ana@example.com', name: 'Ana', userId: 'U_ANA', via: 'session' };
    const github = async (url) => (/\/repos\/example\/demo$/.test(url) ? Response.json({ permissions: { push: true, pull: true } }) : new Response('{}', { status: 404 }));
    const h = createHandler({ modules: [], auth: { config: { required: true, signIn: null }, user: async () => ANA } }); const as = (route, body = {}, gh = null) => h({ method: 'POST', route, body: { url: URL, space: 'sp_ana1', ...body }, query: {}, ...(gh ? { ghToken: gh } : {}) }, ctx);
    const ctx = { ...makeCtx({ seed: { 'blockusage2:example/demo': { usage: {}, where: { cards: ['/'] }, content: [{ path: '/' }], at: new Date().toISOString() } } }), db: nodeDb(':memory:'), ghFetch: github };
    await as('design/upload', { files: { 'DESIGN.md': '# Warm\n', 'tokens/tokens.json': '{}' } }); const id = (await as('design/draft/new', { name: 'Warmer' })).body.draft.id;
    await draftStore(ctx).savePage('example/demo', id, { path: '/', version: 1, at: new Date().toISOString(), by: 'Ana', status: 'approved', type: 'Home', html: KEPT, notes: [], checks: [], drawn: [] });
    await as('memory/site/access', {}, 'ghp_anaTOKEN000000000000000000000');
    mendedOk((await as('design/draft/page', { id, path: '/' })).body.page.html, 'design/draft/page');
    const plan = (await as('design/draft/push/plan', { id })).body; const example = plan.files.find((f) => f.path === 'design/examples/home.html'); mendedOk(example.content.trim(), 'the push plan'); assert.ok(designFilesOk(plan.files));
  });
  test('a kept document the reader passes is handed out byte for byte', async () => {
    const ctx = makeCtx({ seed: { [THREADS_KEY]: [thread(FINE)] } }); assert.equal((await post(ctx, 'page/draft', { threadId: 't_n' })).body.html, FINE);
    const listed = await handle({ method: 'GET', route: 'threads', body: {}, query: { url: URL_ATTEND } }, ctx); assert.equal(listed.body.threads[0].entries[1].newPage.html, FINE);
  });
  test('one that mending cannot put right (it is too long) goes out as it is, with what the reader found; a tag put together by a removal is written as words', () => {
    assert.deepEqual(CC.docKept(FINE), { html: FINE, out: [] }); assert.equal(CC.docKept(FINE).html, FINE, 'asked again, the same');
    const long = frame(`<div><!-- c --><p>${'x'.repeat(400001)}</p></div>`); const k = CC.docKept(long); assert.equal(k.html, long); assert.match(k.error, /too long/);
    assert.equal(CC.docKept(frame('<div><scr<x-a>ipt>mark()</scr<x-a>ipt></div>')).html, frame('<div>&lt;script>mark()&lt;/script></div>'));
    const m = CC.docKept(KEPT); assert.deepEqual(m.out, ['a comment', 'the attribute align on <td>']); mendedOk(m.html, 'docKept');
  });
});

describe('a control character in the words', () => {
  const VT = '\u000b', FF = '\u000c';
  test('a new page, a migrated page and a variant whose own section holds one are kept, a space in its place, and it is said', () => {
    const d = pageDocOf({ title: 'T', html: `<div><h1>Our${VT}team</h1><p>Who we are.${FF}</p></div>` }); assert.equal(d.error, undefined); assert.match(d.html, /<h1>Our team<\/h1><p>Who we are\. <\/p>/); assert.match(d.left.join(' | '), /a control character/); assert.ok(docOk(d.html));
    const a = migrationOf(`<page>${frame(`<div><p>Hello${VT}there, we move your goods.</p></div>`)}</page>`); assert.equal(a.error, undefined); assert.equal(a.html, frame('<div><p>Hello there, we move your goods.</p></div>')); assert.match(a.notes.join(' | '), /a control character/);
    // a variant is made of the page's own sections, copied whole: one that holds such a character
    const own = `<div class="hero"><div><div>Hi${FF}there</div></div></div>`; const v = pageDocOf({ title: 'T', html: `<div>${own}</div><div><p>New words.</p></div>` }, { known: new Set(['hero']) }); assert.equal(v.error, undefined); assert.match(v.html, /<div>Hi there<\/div>/);
  });
});

describe('mending says what it does, and keeps what it soundly can', () => {
  const kept = (html) => { const m = CC.docMended(html); assert.equal(CC.docFinding(m.html), '', m.html); return m; };
  test('a link to another app keeps its address: the scheme read whole and exactly', () => {
    for (const href of ['whatsapp://send?text=Hello', 'skype:live.name?call', 'webcal://calendar.example/a.ics', 'callto:+18005550100', 'ftp://files.example/a.zip', 'geo:37.78,-122.4', 'facetime:a@example.com', 'maps:?q=Rome', 'sms:+18005550100', 'tel:+1 800 555 0100', 'mailto:a@example.com'])
      assert.deepEqual(kept(`<p><a href="${href}">x</a></p>`), { html: `<p><a href="${href}">x</a></p>`, out: [] }, href);
    for (const href of ['javascript:mark()', 'whatsappx:mark()', 'whatsapp&colon;x', 'data:text/html,x', 'vbscript:x', 'file:///etc/hosts', 'blob:x']) assert.equal(kept(`<p><a href="${href}">x</a></p>`).html, '<p><a>x</a></p>', href);
  });
  test('an address by name with an ampersand, and one written in character references, keep their address; a reference that spells another scheme does not', () => {
    for (const href of ['r&amp;d.html', 'R&#x26;D/overview', 'q&amp;a', '&#109;&#97;&#105;&#108;&#116;&#111;&#58;a&#64;example.com', 'mailto:&#97;&#64;example.com', '&#104;ttps://www.example.com/'])
      assert.deepEqual(kept(`<p><a href="${href}">x</a></p>`).out, [], href);
    for (const href of ['java&#115;cript:mark()', '&#106;avascript&#58;mark()', '&#x6A;avascript&#x3a;mark()', 'javascript&#58mark()', 'javascript&colon;mark()', 'java&#9;script:mark()', 'java&#x0A;script:mark()', '&#0000000000106;avascript:mark()', 'x&#58;y', 'r&d.html', 'a&#;b:c', 'jav&Tab;ascript:mark()'])
      assert.equal(kept(`<p><a href="${href}">x</a></p>`).html, '<p><a>x</a></p>', href);
  });
  test('a reference is read before white space is taken out, as a browser does: one that ends at a space or a tab spells what it spells', () => {
    for (const href of ['javascript&#58 9;mark()', 'javascript&#58\t9;mark()', 'javascript&#x3a b;mark()', 'javascript&#x3A\n0;mark()', 'java&#115 0;cript:mark()', '&#106 1;avascript:mark()', ' javascript&#58 mark()', 'javascript&#0058 1mark()'])
      assert.equal(kept(`<p><a href="${href}">x</a></p>`).html, '<p><a>x</a></p>', JSON.stringify(href));
    for (const src of ['javascript&#58 9;mark()', 'data&#58 9;text/html,x']) assert.equal(kept(`<p><img src="${src}" alt="a"></p>`).html, '<p><img alt="a"></p>', src);
    for (const href of ['mailto&#58;a@example.com', 'tel&#58;+1 800 555 0100', 'https&#58;//www.example.com/a b', 'r&amp;d overview.html']) assert.deepEqual(kept(`<p><a href="${href}">x</a></p>`).out, [], href);
  });
  test('an icon drawn from another file loses that address, and it is said: its links would come into the page unread', () => {
    assert.deepEqual(kept('<svg><use href="/icons.svg#arrow"></use><use href="#arrow"></use></svg>'), { html: '<svg><use></use><use href="#arrow"></use></svg>', out: ['an address that is not a web address, a path or an anchor on <use>'] });
  });
  test('a < inside a quoted value is written &lt; and the tag stays a tag', () => {
    assert.deepEqual(kept('<p><img src="/a.png" alt="a < b"><a href="/x" title=\'1 < 2 > 0\'>x</a></p>'), { html: '<p><img src="/a.png" alt="a &lt; b"><a href="/x" title=\'1 &lt; 2 &gt; 0\'>x</a></p>', out: [] });
    assert.equal(kept('<p title="</p><img src=x onerror=mark()>">x</p>').html, '<p title="&lt;/p&gt;&lt;img src=x onerror=mark()&gt;">x</p>');
  });
  test('what is taken out is said: a comment, and a script, style sheet, frame, object, embed, template, noscript with what it holds', () => {
    assert.deepEqual(kept('<div><!-- a --><script>mark()</script><style>.a{}</style><iframe src="/x"></iframe><object data="/x"></object><template><p>t</p></template><noscript><p>n</p></noscript><p>kept</p><embed src="/x"></div>'),
      { html: '<div><p>kept</p></div>', out: ['a comment', 'a <script> with what it holds', 'a <style> with what it holds', 'a <iframe> with what it holds', 'a <object> with what it holds', 'a <template> with what it holds', 'a <noscript> with what it holds', 'a <embed> tag'] });
    const a = migrationOf(`<page>${frame('<div><p>Hello there, we move your goods.</p><!-- a --><iframe src="https://video.example/1"></iframe></div>')}</page>`); assert.match(a.notes.join(' | '), /a comment, a <iframe> with what it holds/);
  });
  test('mending stays quick on text shaped against its patterns', () => {
    const ms = (fn) => { const t0 = performance.now(); fn(); return performance.now() - t0; };
    for (const [name, text] of [['values left open', '<a x="'.repeat(66000)], ['values with brackets', '<a x="<" y=\'>\' '.repeat(26000)], ['control characters', '\u000b'.repeat(400000)], ['one quote, then tags', `<a x="${'<b y='.repeat(79000)}`], ['references', '<a href="&#58;&amp;'.repeat(21000)]]) assert.ok(ms(() => CC.docMended(text)) < 2000, name);
    for (const [name, unit] of [['<main ', '<main '], ['<body>', '<body>'], ['<note>', '<note>'], ['<page>', '<page>']]) { assert.ok(ms(() => migrationOf(`<page>${unit.repeat(Math.floor(120000 / unit.length))}</page>`)) < 500, `a migrated answer of ${name}`); assert.ok(ms(() => migrationOf(unit.repeat(Math.floor(120000 / unit.length)))) < 500, `an answer of ${name} alone`); }
  });
});

describe('the run that redesigns a prepared page reads what its model wrote', () => {
  const CATALOG = { renderer: 'units', code: false, blocks: [], tokens: {}, tokenUse: [], design: '', rules: [] }; const PAGE = { html: frame('<div><h1>Rates</h1></div><div><p>More.</p></div>') };
  const answer = ['<plan>\n- Move the rates up\n</plan>',
    '<block name="sl-rates"><css>.sl-rates { gap: 8px; }</css><js>export default function decorate(block) { block.classList.add("on"); }</js></block>',
    '<block name="sl-loads"><css>@\\69mport url(https://elsewhere.example/a.css); .sl-loads { gap: 8px; }</css><js>export default function decorate(block) { block.classList.add("on"); }</js></block>',
    '<block name="sl-reads"><css>.sl-reads { gap: 8px; }</css><js>export default function decorate(block) { block.dataset.c = document.cookie; }</js></block>',
    '<section id="a" from="1"><div><h1>Rates</h1><!-- moved up --><p onclick="mark()">Low.</p><svg/onload=mark()></svg><div class="sl-rates"><div><div>1%</div></div></div></div></section>',
    '<section id="b" from="2"><div><scr<x-a>ipt>mark()</scr<x-a>ipt><p>More.</p></div></section>',
    '<section id="c" keep="2"></section>', `<section id="d" from="2"><div><p>${'long '.repeat(41000)}</p></div></section>`, '<note>Rates first.</note>'].join('\n');
  const run = async () => { const puts = new Map(); const ctx = { llm: { messages: { stream() { const it = (async function* () { for (let i = 0; i < answer.length; i += 9973) yield { type: 'content_block_delta', delta: { type: 'text_delta', text: answer.slice(i, i + 9973) } }; })(); it.finalMessage = async () => ({ usage: {}, stop_reason: 'end_turn' }); return it; } } },
    assets: { json: async (p) => (p === 'catalog' ? CATALOG : PAGE) }, store: { put: async (k, v) => { puts.set(k, v); }, get: async () => null }, env: {} };
    const page = { id: 'pg', name: 'Rates', data: { catalog: 'catalog', page: 'page' } }; const read = { issues: [{ id: 'i1', fix: true, status: 'red', section: 1, title: 'Rates are low on the page', text: 'Few get there.' }], facts: { days: 30, device: 'mobile', channels: [] }, sections: [], curve: [] };
    const events = []; for await (const ev of FX.fixRun(ctx, page, { read, id: 'rd_1', threads: [], decisions: {} }).stream) events.push(ev); return { events, kept: puts.get('redesign:pg:rd_1') }; };
  test('a section is mended and read before it is streamed and kept, one the reader does not pass (it is too long) is left out; a new block whose CSS loads something, or whose module the rules refuse, is left out; each is said in the plan', async () => {
    const { events, kept } = await quiet(run); const out = [...events.filter((e) => e.type === 'section' || e.type === 'block'), ...kept.sections, ...kept.blocks];
    for (const x of out) assert.doesNotMatch(`${x.html || ''}${x.da || ''}${x.css || ''}${x.js || ''}`, /onclick|onload|<!--|<script|\\69mport|cookie/i, JSON.stringify(x).slice(0, 200));
    assert.deepEqual(kept.blocks.map((b) => b.name), ['sl-rates']); assert.deepEqual(events.filter((e) => e.type === 'block').map((b) => b.name), ['sl-rates']);
    assert.deepEqual(kept.sections.map((s) => s.id), ['a', 'b', 'c']); assert.equal(kept.sections[0].da, '<div><h1>Rates</h1><p>Low.</p></svg><div class="sl-rates"><div><div>1%</div></div></div></div>'); assert.equal(kept.sections[1].da, '<div>&lt;script>mark()&lt;/script><p>More.</p></div>'); assert.equal(events.find((e) => e.type === 'section' && e.id === 'a').html, kept.sections[0].html);
    const said = kept.plan.filter((l) => /^Left out, not kept: /.test(l)); assert.equal(said.length, 3, kept.plan.join(' | ')); assert.match(said.join(' | '), /the new block sl-loads: its CSS runs or loads something.*the new block sl-reads: its module.*a section: markup that is too long to keep/);
    assert.equal(kept.note, 'Rates first.'); assert.equal(kept.plan[0], 'Move the rates up');
  });
});
