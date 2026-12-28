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
// Checks in the browser first, the server's second check where it matters (docs/CHECKS.md): change-checks.mjs on its own, and edit/keep and
// proposal/tune against an in-memory store, as the extension's background, a page and a script outside a browser call them.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { browserChecked, codeFindings, cssRuns, cleanOps, cleanCss, cleanHtml, markupFinding, opFinding, addonOps } from '../src/change-checks.mjs';
import { writeCode } from '../src/site-write.mjs';
import { sampleOf } from '../src/block.mjs';
import { makeCtx, post, seedThread, stored, TUNERS, THREADS_KEY, SITE_KEY } from './helpers.mjs';

const EXT = 'chrome-extension://abcdefghijklmnopabcdefghijklmnop';
const RUNS = { op: 'content', target: '.ev-hero h1', html: 'Hi <img src=x onerror="alert(1)">' };
const STYLE = { op: 'style', css: '.ev-hero h1 { letter-spacing: 2px; }' };
const keepBody = (more = {}) => ({ threadId: 't_seed1', entryId: 'edk3x9a2', proposalId: 'pek3x9a2', lines: ['Title: words'], ops: [STYLE], edits: 1, live: true, ...more });
const seeded = () => makeCtx({ seed: { [THREADS_KEY]: [seedThread()] } });

describe('change-checks.mjs', () => {
  test('the server takes a request as checked by the extension only with its header and the extension\'s origin', () => {
    assert.equal(browserChecked({ checked: true, from: EXT }), true);
    assert.equal(browserChecked({ checked: true, from: 'https://www.example.com' }), false, 'a page cannot claim it');
    assert.equal(browserChecked({ checked: true, from: '' }), false); assert.equal(browserChecked({ checked: false, from: EXT }), false); assert.equal(browserChecked(null), false); });
  test('the code a write takes from a client: a module that would not run as one, CSS or a script that runs something, said', () => {
    assert.deepEqual(codeFindings({ blocks: [{ name: 'promo', js: 'export default function decorate(block) { block.dataset.x = 1; }', css: '.promo { display: flex; }' }], looks: [{ block: 'hero', class: 'calm', css: '.hero.calm { color: red; }' }] }), []);
    const bad = codeFindings({ blocks: [{ name: 'promo', js: 'eval("x")', css: '@import url(x.css);' }], looks: [{ block: 'hero', class: 'calm', css: '.a { behavior: url(x.htc) }', js: 'document.cookie' }] });
    assert.ok(bad.some((x) => /promo's module/.test(x)), bad.join(' | ')); assert.ok(bad.some((x) => /promo's CSS/.test(x))); assert.ok(bad.some((x) => /calm of hero look's CSS/.test(x)));
    assert.ok(cssRuns('a{} @import "x"') && cssRuns('<script>') && !cssRuns('.a { color: red }')); });
  test('the write itself refuses such code, whichever path writes', async () => {
    const r = await writeCode({ site: { org: 'acme', site: 'web', ref: 'main' }, path: '/a', blocks: [{ name: 'promo', js: 'eval("x")', contract: { title: 'P' } }], gh: () => { throw new Error('nothing is asked of GitHub'); } });
    assert.equal(r.status, 400); assert.match(r.error, /cannot be written: the block promo's module/); });
  test('cleanOps is the server\'s own, now shared', () => { assert.ok(cleanOps([RUNS]).error); assert.deepEqual(cleanOps([STYLE]).ops, [STYLE]); });
});

describe('the server\'s second check', () => {
  test('without the extension every change is checked: words that run are refused, the check timed', async () => {
    const ctx = seeded(); const r = await post(ctx, 'edit/keep', keepBody({ ops: [RUNS] })); assert.equal(r.status, 400); assert.match(r.body.error, /words of the change/);
    assert.equal(ctx.checks[0].name, 'cleanOps'); assert.ok(ctx.checks[0].ms >= 0); });
  test('a header a page sends, or one from a script outside the extension, changes nothing', async () => {
    for (const from of ['https://www.example.com', '']) { const ctx = seeded(); const r = await post(ctx, 'edit/keep', keepBody({ ops: [RUNS] }), { checked: true, from }); assert.equal(r.status, 400, from); } });
  test('what a request says of a check made in the extension skips nothing: the server checks the person\'s own change itself', async () => {
    const ctx = seeded(); const r = await post(ctx, 'edit/keep', keepBody({ ops: [STYLE] }), { checked: true, from: EXT }); assert.equal(r.status, 200);
    assert.deepEqual(r.body.entry.proposal.ops, [STYLE]); assert.equal(ctx.checks[0].name, 'cleanOps');
    const runs = seeded(); const no = await post(runs, 'edit/keep', keepBody({ ops: [RUNS] }), { checked: true, from: EXT }); assert.equal(no.status, 400); assert.match(no.body.error, /words of the change/); assert.ok(!JSON.stringify(await stored(runs)).includes('onerror'), 'nothing kept');
    const odd = await post(seeded(), 'edit/keep', keepBody({ ops: [{ op: 'script', js: 'alert(1)' }] }), { checked: true, from: EXT }); assert.equal(odd.status, 400); });
  test('a tune of the person\'s own change is checked here too, whatever the request says', async () => {
    const ctx = seeded(); const r = await post(ctx, 'proposal/tune', { threadId: 't_seed1', entryId: 'e_star1', tuners: [{ ...TUNERS()[0], value: 71 }], tuned: ['Title size 64 to 71 px'], ops: [RUNS] }, { checked: true, from: EXT });
    assert.equal(r.status, 400); assert.ok(!JSON.stringify(await stored(ctx)).includes('onerror'), 'nothing kept'); });
  test('a change the site\'s list takes (a block reach: others see it) is always checked here, even checked by the extension', async () => {
    const ctx = seeded(); const r = await post(ctx, 'edit/keep', keepBody({ ops: [RUNS], reach: { level: 'block', block: 'ev-hero' } }), { checked: true, from: EXT });
    assert.equal(r.status, 400); assert.equal(ctx.checks[0].name, 'cleanOps'); assert.ok(!String(ctx.store.raw(SITE_KEY) ?? '').includes('onerror'), 'nothing in the site\'s list'); });
  test('a tune of a shared change is checked here too', async () => {
    const ctx = makeCtx({ seed: { [THREADS_KEY]: [seedThread({ reach: { level: 'block', block: 'ev-hero' } })] } }); const r = await post(ctx, 'proposal/tune', { threadId: 't_seed1', entryId: 'e_star1', tuners: [], ops: [RUNS] }, { checked: true, from: EXT });
    assert.ok(r.status === 400 || !(await stored(ctx))[0].entries.some((e) => JSON.stringify(e.proposal?.ops || []).includes('onerror')), 'never kept unchecked'); });
});

describe('markup a change brings into a page, read tag by tag', () => {
  test("a layout's own tags, a picture with its sources, links, a list, a table, a field and an icon may be kept", () => {
    for (const html of ['<div class="sl-glow"></div>', '<section class="cards"><h2 id="t">Title</h2><p>Words &amp; more, a > b</p><ul><li><a href="/contact" class="button" target="_blank" rel="noopener">Go</a></li><li><a href="mailto:a@example.com">Write</a></li><li><a href=\'#top\'>Up</a></li></ul></section>',
      '<picture><source type="image/webp" srcset="./media_1.png?width=750&format=webply&optimize=medium 750w, ./media_1.png?width=2000&format=webply 2000w" media="(min-width: 600px)"><img src="./media_1.png?width=750" alt="" loading="lazy" width="750" height="400"></picture>',
      '<table><thead><tr><th scope="col">A</th></tr></thead><tbody><tr><td colspan="2">1</td></tr></tbody></table>', '<label for="q">Search</label><input type="search" id="q" name="q" placeholder="Words" disabled><button type="button" aria-label="Go" data-marker="1">Go</button>',
      '<svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><defs><linearGradient id="g"><stop offset="0" stop-color="#fff"/></linearGradient></defs><path d="M1 1L9 9" fill="url(#g)" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><use href="#g"/></svg>',
      '<span style="color: rgb(1, 2, 3) !important; font-family: &quot;Acme Sans&quot;">x</span><br/><img src="data:image/png;base64,AAAA" alt="">', '<video src="/media/a.mp4" poster="/media/a.jpg" controls muted playsinline></video>']) assert.equal(markupFinding(html), '', html); });
  test('what runs or loads by itself is refused whole, however it is spelled', () => {
    for (const html of ['<script>MARKER()</script>', '<scr<script></script>ipt>MARKER()</scr<script></script>ipt>', '<svg/onload=MARKER()></svg>', '<img src=x"onerror=MARKER()>', '<img src="x"/onerror="MARKER()">', '<img src=x onerror=MARKER()>', '<p ONCLICK="MARKER()">x</p>',
      '<a href=javascript:MARKER()>x</a>', '<a href="jav&#97;script:MARKER()">y</a>', '<a href="javascript&colon;MARKER()">y</a>', '<a href=" javascript:MARKER()">y</a>', '<a href="JaVaScRiPt:MARKER()">y</a>', '<a href="data:text/html,x">y</a>', '<a href="//www.example.com/">y</a>',
      '<iframe src="https://www.example.com/">', '<iframe srcdoc="x"></iframe>', '<object data="x"></object>', '<embed src="x">', '<base href="https://www.example.com/">', '<meta http-equiv="refresh" content="0">', '<link rel="stylesheet" href="x.css">', '<style>p{}</style>',
      '<form action="/x"><input name="q"></form>', '<button formaction="/x">b</button>', '<svg><a xlink:href="javascript:MARKER()"><text>t</text></a></svg>', '<svg><use href="https://www.example.com/a.svg#i"/></svg>', '<svg><animate attributeName="href" values="x"/></svg>', '<svg><foreignObject><p>x</p></foreignObject></svg>',
      '<div style="background: url(javascript:MARKER())">x</div>', '<div style="width: expression(MARKER())">x</div>', '<img src="data:image/svg+xml,x">', '<img src="data:text/html,x">', '<img srcset="javascript:MARKER() 1x">', '<!-- a --><p>x</p>', '<p title="a>b">x</p>', '<p>a < b</p>', '<p', 'a\u0000b', 7]) assert.notEqual(markupFinding(html), '', String(html)); });
  test('a refusal names what stands in the way', () => { assert.match(markupFinding('<p><iframe src="/x"></iframe></p>'), /^a <iframe> tag$/); assert.match(markupFinding('<img src="/a.png" onerror="MARKER()">'), /^the attribute onerror on <img>$/); assert.match(markupFinding('<a href="javascript:MARKER()">x</a>'), /^an address that is not a web address, a path or an anchor on <a>$/); });
  test('a picture inside a link takes its attributes by hand; the link itself, or a frame under it, does not', () => { const set = { src: '/media/a.png' };
    for (const target of ['main > div.hero > p > a > img', 'a.button:nth-of-type(2) > picture > img:nth-of-type(1)', 'a img', '#cards a > source', 'article > img']) assert.ok(cleanOps([{ op: 'attr', target, set }]).ops, target);
    for (const target of ['p > a', 'a', 'a, img', 'a > img, a', 'a:hover img', 'div a :is(a)', 'a > iframe', 'a > *']) assert.ok(cleanOps([{ op: 'attr', target, set }]).error, target); });
  test("an add-on's parts: a mark, a link's address, an icon, words by their place and a move are kept; a script, a click or markup put in only when the page already holds it", () => {
    const ok = [{ op: 'attr', target: '.hero h2', set: { 'data-slp': 'c1-3' } }, { op: 'attr', target: '[data-slp="c1-3"]', set: { href: '/tickets' } }, { op: 'content', target: '[data-slp="c1-3"]', index: 0, text: 'New words' }, { op: 'move', target: '[data-slp="c1-3"]', parent: '[data-slp="c1-1"]', position: 'beforeend' }];
    assert.deepEqual(addonOps(ok).ops, ok); const held = [{ op: 'script', js: 'window.MARKER = 1' }]; assert.deepEqual(addonOps([...ok, ...held], held).ops, [...ok, ...held]);
    for (const o of [held[0], { op: 'click', target: 'button' }, { op: 'insert', parent: 'main', html: '<p>x</p>' }, { op: 'wrap', target: 'p' }, { op: 'attr', target: 'p', set: { onclick: 'MARKER()' } }, { op: 'attr', target: 'p', remove: ['sandbox'] }, { op: 'content', target: 'p', html: '<img src="/a.png" onerror="MARKER()">' }, { op: 'move', target: '<p>', parent: 'main' }, 'x']) assert.ok(addonOps([o]).error, JSON.stringify(o));
    assert.equal(opFinding({ op: 'attr', target: 'p', set: { class: 'wide', 'aria-hidden': 'true' }, remove: ['hidden'] }), ''); });
});

// the forms a pattern over the whole text lets through: read tag by tag, each is refused
const FORMS = ['<scr<script></script>ipt>MARKER()</scr<script></script>ipt>', '<svg/onload=MARKER()></svg>', '<img src=x"onerror=MARKER()>', '<img src="x"/onerror="MARKER()">', '<a href=javascript:MARKER()>x</a>', '<a href="jav&#97;script:MARKER()">y</a>', '<iframe src="/x">', '<iframe srcdoc="x"></iframe>', '<object data="x"></object>', '<embed src="x">', '<meta http-equiv="refresh" content="0">'];
describe('checks of markup that went by spellings read tag by tag', () => {
  test("a block's sample content: what its removals leave is read tag by tag, and a sample with anything else is refused", () => {
    assert.deepEqual(sampleOf('<div class="promo"><div><div><h2>Title</h2><p>Words <a href="/tickets">Tickets</a></p><picture><img src="./media_1.png" alt=""></picture></div></div></div>', 'promo'), { html: '<div class="promo"><div><div><h2>Title</h2><p>Words <a href="/tickets">Tickets</a></p><picture><img src="./media_1.png" alt=""></picture></div></div></div>' });
    assert.doesNotMatch(sampleOf('<div class="promo"><div><div><script>MARKER()</script><p onclick="MARKER()">x</p></div></div></div>', 'promo').html, /MARKER/, 'a plain script and a plain handler are still taken out');
    for (const f of FORMS) { const r = sampleOf(`<div class="promo"><div><div>${f}</div></div></div>`, 'promo'); assert.ok(r.error || !/MARKER|iframe|object|embed|meta/.test(r.html), `${f} → ${JSON.stringify(r)}`); assert.ok(!r.html || !/MARKER/.test(r.html), f); } });
  test("a revision's markup put in and attributes set are read the same way before a block's code takes them", () => {
    assert.deepEqual(codeFindings({ revisions: [{ block: 'cards', ops: [{ op: 'insert', parent: '.cards', html: '<div class="track"><a href="/tickets">Tickets</a></div>' }, { op: 'attr', target: '.cards', set: { class: 'wide' } }, { op: 'wrap', target: '.cards li', html: '<div class="row"></div>' }] }] }), []);
    for (const f of FORMS) assert.equal(codeFindings({ revisions: [{ block: 'cards', ops: [{ op: 'insert', parent: '.cards', html: f }] }] }).length, 1, f);
    assert.equal(codeFindings({ revisions: [{ block: 'cards', ops: [{ op: 'attr', target: '.cards a', set: { href: 'javascript&colon;MARKER()' } }] }] }).length, 1); });
});

describe('a style names the behavior property only by that name', () => {
  test('scroll-behavior and overscroll-behavior may be kept, in a style sheet and in a style attribute; the behavior property itself may not', () => {
    for (const css of ['html { scroll-behavior: smooth; }', '.cards ul { overscroll-behavior: contain; scroll-behavior:smooth }', '.a { overscroll-behavior-x : none; }']) { assert.equal(cleanCss(css), true, css); assert.equal(cssRuns(css), false, css); assert.deepEqual(cleanOps([{ op: 'style', css }]).ops, [{ op: 'style', css }]); assert.equal(opFinding({ op: 'style', css }), ''); }
    for (const css of ['.a { behavior: url(x.htc); }', '.a{color:red;behavior:url(x.htc)}', '.a { BEHAVIOR : url(x.htc) }', '.a {\n  behavior: url(x.htc);\n}']) { assert.equal(cleanCss(css), false, css); assert.equal(cssRuns(css), true, css); }
    assert.equal(markupFinding('<div style="scroll-behavior: smooth; overscroll-behavior: contain">x</div>'), ''); assert.notEqual(markupFinding('<div style="behavior: url(x.htc)">x</div>'), '');
    assert.equal(cleanHtml('<span style="overscroll-behavior: contain">x</span>'), true); assert.equal(cleanHtml('<span style="behavior: none">x</span>'), false); });
});
