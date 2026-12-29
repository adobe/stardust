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
// A document of sections (a new page, a variant, a page migrated, a design's example page) and a style sheet are read as a browser reads
// them before they are kept, handed to a page, saved or pushed: the document tag by tag and attribute by attribute against the list for a
// document (change-checks.mjs docMended, docFinding), the style sheet with its escapes decoded (cssRuns). Ordinary documents pass as written.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import * as CC from '../src/change-checks.mjs';
import { cleanMarkup, pageDocOf } from '../src/newpage.mjs';
import { docOk, designFilesOk, placeImages } from '../src/site-write.mjs';
import { migrationOf, migrationChecks } from '../src/migrate.mjs';
import { designFiles } from '../src/push.mjs';
import { applyChange } from '../src/draft.mjs';
import { inventoryOf, overridesOf } from '../src/design-inventory.mjs';
import { madeBlock } from '../src/block.mjs';
import { partLeftOut } from '../src/fix.mjs';
import { engineHost } from '../src/handlers.mjs';
import { nodeDb } from '../src/db-node.mjs';
import { makeCtx, post, stored, quiet, THREADS_KEY, PID, URL_ATTEND } from './helpers.mjs';

const frame = (inner) => `<body><header></header><main>${inner}</main><footer></footer></body>`;
// forms of markup that a browser runs or loads by itself, each with what must never be left of it as a tag
const FORMS = [
  ['<div><p><scr<script></script>ipt>mark()</scr<script></script>ipt></p></div>', /<script/i],
  ['<div><p><svg/onload=mark()></svg></p></div>', /<svg[^<>]*onload/i],
  ['<div><p><img src=x"onerror=mark()></p></div>', /<img[^<>]*onerror/i],
  ['<div><p><a href=javascript:mark()>x</a></p></div>', /<a[^<>]*javascript:/i],
  ['<div><p><a href="jav&#97;script:mark()">y</a></p></div>', /<a[^<>]*script:/i],
  ['<div><p>a</p><iframe src="https://elsewhere.example/"><p>b</p></div>', /<iframe/i],
  ['<div><p><iframe srcdoc="&lt;script&gt;mark()&lt;/script&gt;"></p></div>', /<iframe/i],
  ['<div><p><object data="https://elsewhere.example/x"><embed src="https://elsewhere.example/y"></p></div>', /<object|<embed/i],
  ['<div><p><math><a xlink:href="javascript:mark()">z</a></math></p></div>', /<math|xlink:href="javascript/i],
  ['<div><p><meta http-equiv="refresh" content="0;url=https://elsewhere.example/">a</p></div>', /<meta/i],
];
// an ordinary page as an author writes it: default content, a block of rows and cells, a table, a section's metadata
const PICTURE = '<picture><source type="image/webp" srcset="./media_1a2b3c4d5e.jpeg?width=2000&#x26;format=webply&#x26;optimize=medium" media="(min-width: 600px)"><source type="image/webp" srcset="./media_1a2b3c4d5e.jpeg?width=750&#x26;format=webply&#x26;optimize=medium"><img loading="lazy" alt="A hold being loaded" src="./media_1a2b3c4d5e.jpeg?width=750&#x26;format=jpeg&#x26;optimize=medium" width="1600" height="886"></picture>';
const WORDS = '<h1 id="fly-cargo-with-us">Fly cargo with us</h1><p>We move your goods <strong>safely</strong> and <em>on time</em>, <u>every</u> day<sup>1</sup>.<br>Rates &#x3C; 5% &amp; falling.</p><p><a href="/products" title="All products">See our products</a> · <a href="https://partner.example/track?id=7&#x26;lang=en">Track</a> · <a href="mailto:cargo@example.com?subject=A question">Write to us</a> · <a href="tel:+1 800 555 0100">Call</a> · <a href="#rates">Rates</a></p><ul><li>One</li><li>Two <code>x</code></li></ul><ol><li>First</li></ol><blockquote><p>Good.</p></blockquote><h2 id="rates">Rates</h2><p><span class="icon icon-plane"></span> By air</p>';
const BLOCK = '<div class="cards wide"><div><div><p>Ana</p></div><div><p><a href="/team/ana">More</a></p></div></div><div><div>Ben</div><div><del>Old</del> <s>gone</s></div></div></div>';
const TABLE = '<table><thead><tr><th scope="col">Weight</th><th colspan="2">Rate</th></tr></thead><tbody><tr><td>1 kg</td><td data-align="right">2</td><td>3</td></tr></tbody></table>';
const SECTION_META = '<div class="section-metadata"><div><div>Style</div><div>calm, wide</div></div></div>';
const PAGE_AS_AUTHORED = `<div>${WORDS}${PICTURE}</div><div>${BLOCK}${TABLE}${SECTION_META}</div>`;

describe('a new page\'s markup, cleaned', () => {
  test('nothing that runs or loads by itself is answered as a tag: not a script a removal put together, a handler, a frame, an object, an embed, an address that runs', () => {
    for (const [html, never] of FORMS) { assert.doesNotMatch(cleanMarkup(html), never, html); const d = pageDocOf({ title: 'T', html }); assert.ok(d.error || !never.test(d.html), `${html} → ${d.html}`); }
  });
  test('an ordinary page passes as written: its words, links, lists, pictures, blocks, tables and section metadata', () => {
    assert.equal(cleanMarkup(PAGE_AS_AUTHORED), PAGE_AS_AUTHORED);
    const html = `<div><h1>Our team</h1><p>Who we are. <a href="/about">About</a></p><img src="attachment:2" alt="The team"></div><div>${BLOCK}${TABLE}${SECTION_META}</div>`;
    const d = pageDocOf({ title: 'Our team', description: 'Who we are.', html }, { known: new Set(['cards']), images: [{ n: 2, label: 'team.jpg', url: 'https://x.example/team.jpg' }] });
    assert.equal(d.error, undefined); assert.deepEqual([d.sections, d.blocks, d.images, d.left], [2, ['cards'], [2], []]);
    assert.equal(d.html, frame(`${html.replace(/<\/div>$/, '')}<div class="metadata"><div><div>Title</div><div>Our team</div></div><div><div>Description</div><div>Who we are.</div></div></div></div>`));
    assert.ok(docOk(d.html)); assert.ok(docOk(placeImages(d.html, { 2: 'https://content.da.live/org/site/about/.team/team.jpg' })));
  });
  test('a page made of the site\'s own sections keeps them as the site delivers them', () => {
    const d = pageDocOf({ title: 'T', html: PAGE_AS_AUTHORED }, { known: new Set(['cards']), site: 'https://main--site--org.aem.page/cargo' });
    assert.equal(d.error, undefined); assert.deepEqual(d.left, []); for (const piece of [WORDS, BLOCK, TABLE, SECTION_META, '<source type="image/webp" srcset="./media_1a2b3c4d5e.jpeg?width=2000&#x26;format=webply&#x26;optimize=medium" media="(min-width: 600px)">']) assert.ok(d.html.includes(piece), piece);
    assert.match(d.html, /<img src="https:\/\/main--site--org\.aem\.page\/media_1a2b3c4d5e\.jpeg\?width=750[^"<>]*" alt="A hold being loaded">/); assert.ok(docOk(d.html));
  });
  test('it is read in a time that grows with its length: a long run of white space, many tags left open', () => {
    const timed = (fn) => { const t0 = performance.now(); fn(); return performance.now() - t0; };
    for (const [name, html] of [['white space', ' '.repeat(200000)], ['divs left open', '<div'.repeat(50000)], ['links left open', '<link'.repeat(40000)], ['forms left open', '<form>'.repeat(33000)], ['images left open', `<div>${'<img'.repeat(49000)}</div>`]])
      assert.ok(timed(() => pageDocOf({ title: 'T', html })) < 3000, `${name}: a document of 200,000 characters is read in under three seconds`);
  });
});

describe('a document Stardust made (docOk)', () => {
  test('a document with a tag or an attribute that runs or loads by itself, however it is spelled, is not one', () => {
    for (const x of ['<script>mark()</script>', '<img src=x onerror=mark()>', '<svg/onload=mark()></svg>', '<img src=x"onerror=mark()>', '<a href=javascript:mark()>x</a>', '<a href="jav&#97;script:mark()">y</a>', '<a href=" JavaScript:mark()">y</a>',
      '<iframe src="javascript:mark()"></iframe>', '<iframe srcdoc="&lt;script&gt;mark()&lt;/script&gt;"></iframe>', '<object data="https://elsewhere.example/x"></object>', '<embed src="https://elsewhere.example/y">',
      '<meta http-equiv="refresh" content="0;url=https://elsewhere.example/">', '<link rel="stylesheet" href="https://elsewhere.example/a.css">', '<base href="https://elsewhere.example/">', '<form action="https://elsewhere.example/"><button>Go</button></form>',
      '<math><a xlink:href="javascript:mark()">z</a></math>', '<p style="background:url(https://elsewhere.example/p.png)">x</p>', '<style>@import "https://elsewhere.example/a.css";</style>', '<img src="data:text/html;base64,PHA+eDwvcD4=">'])
      assert.equal(docOk(frame(`<div>${x}</div>`)), false, x);
  });
  test('an ordinary document is one: sections, blocks as divs with classes, pictures, links, tables, headings, lists, section metadata, its attached pictures', () => {
    assert.ok(docOk(frame(PAGE_AS_AUTHORED))); assert.ok(docOk(frame('<div><h1>Hello</h1><img src="attachment:2" alt="The team"><img src="https://content.da.live/org/site/.page/a.png" alt=""></div>'))); assert.ok(docOk(frame('')));
    assert.equal(docOk(`<body>${PAGE_AS_AUTHORED}</body>`), false, 'its shape still holds'); assert.equal(docOk(frame('x'.repeat(400001))), false);
  });
});

describe('the files a design system pushes (designFilesOk)', () => {
  const ok = { path: 'design/DESIGN.md', content: '# x' };
  test('an example page with a tag or an attribute that runs or loads by itself, or a style sheet that loads another under another spelling, is refused', () => {
    for (const x of ['<script>mark()</script>', '<img src=x onerror=mark()>', '<svg/onload=mark()></svg>', '<img src=x"onerror=mark()>', '<a href="jav&#97;script:mark()">y</a>', '<iframe srcdoc="&lt;script&gt;mark()&lt;/script&gt;"></iframe>', '<meta http-equiv="refresh" content="0;url=https://elsewhere.example/">'])
      assert.equal(designFilesOk([ok, { path: 'design/examples/home.html', content: `${frame(`<div>${x}</div>`)}\n` }]), false, x);
    for (const css of ['@import url(https://elsewhere.example/a.css);', '@\\69mport url(https://elsewhere.example/a.css);', '@\\000069 mport "https://elsewhere.example/a.css";', '@IMPORT "https://elsewhere.example/a.css";'])
      for (const path of ['styles/styles.css', 'blocks/cards/cards.css', 'design/tokens.css']) assert.equal(designFilesOk([ok, { path, content: css }]), false, `${path}: ${css}`);
  });
  test('a design system\'s files pass: its text, its tokens and contracts, style sheets with a site\'s own at-rules, its example pages', () => {
    const css = '@charset "utf-8";\n@namespace svg url(http://www.w3.org/2000/svg);\n/* the site\'s own */\n:root { --brand-red: #c00000; }\n@font-face { font-family: "Site Sans"; src: url(/fonts/site-sans.woff2) format("woff2"); }\n@page { margin: 2cm; }\n@counter-style ticks { system: cyclic; symbols: "\\2713"; suffix: " "; }\n@media (min-width: 900px) { .cards { gap: 8px; } }\n@supports (display: grid) { .cards { display: grid; } }\n.md\\:wide { scroll-behavior: smooth; }\n.cards a::after { content: "\\201C"; background: url("/icons/arrow.svg"); }\n';
    const draft = { name: 'Warmer', version: 4, files: { 'DESIGN.md': '# Warm\n', 'tokens/tokens.json': '{"color":{"$type":"color","brand":{"$value":"#c00000"}}}', 'components/cards.json': '{"name":"cards"}' }, css: { 'styles/styles.css': css, 'blocks/cards/cards.css': '.cards { gap: 8px; }' } };
    const files = designFiles({ draft, examples: [{ type: 'Home', path: '/', html: frame(PAGE_AS_AUTHORED) }, { type: 'Product page', path: '/p/x', html: frame('<div><h1>Hello</h1></div>') }] });
    assert.deepEqual(files.map((f) => f.path), ['design/DESIGN.md', 'design/tokens/tokens.json', 'design/components/cards.json', 'styles/styles.css', 'blocks/cards/cards.css', 'design/examples/home.html', 'design/examples/product-page.html']); assert.ok(designFilesOk(files));
  });
  test('the largest files are read in a time that grows with their length', () => {
    const timed = (fn) => { const t0 = performance.now(); fn(); return performance.now() - t0; }; const page = (n) => `${frame(PAGE_AS_AUTHORED.repeat(Math.floor(n / PAGE_AS_AUTHORED.length)))}\n`;
    const big = [{ path: 'design/examples/a.html', content: page(1_400_000) }, { path: 'design/examples/b.html', content: page(1_400_000) }, { path: 'styles/styles.css', content: '.cards a { color: var(--brand-red); } /* a note */\n'.repeat(29000) }, { path: 'styles/fonts.css', content: '/*'.repeat(700000) }];
    let fine = null; const ms = timed(() => { fine = designFilesOk(big); }); assert.equal(fine, true); assert.ok(ms < 3000, `${Math.round(ms)} ms for ${big.reduce((n, f) => n + f.content.length, 0)} characters`);
    for (const [name, content] of [['tags left open', '<a'.repeat(700000)], ['a tag with many attributes', `<a${' x'.repeat(700000)}`], ['white space', `<a${' '.repeat(1_400_000)}`], ['values left open', '<a x="'.repeat(230000)], ['comments left open', '<!--'.repeat(350000)]])
      assert.ok(timed(() => assert.equal(designFilesOk([{ path: 'design/examples/a.html', content }]), false)) < 3000, name);
  });
});

describe('a page migrated', () => {
  const MIGRATED = frame('<div><h1>Fly cargo with us</h1><p>We move your goods safely around the world every day.</p><div class="teaser-grid flat"><div><div><picture><img src="./media_1.jpg"></picture></div><div><p><a href="/products">See our products and services</a></p></div></div></div><div class="section-metadata"><div><div>Style</div><div>calm</div></div></div></div>');
  test('the answer is read tag by tag before it is kept: what runs or loads by itself is not in the page that is answered', () => {
    for (const [x, never] of [['<img src="x" onerror="mark()">', /onerror/i], ['<svg/onload=mark()></svg>', /<svg[^<>]*onload/i], ['<a href="jav&#97;script:mark()">y</a>', /<a[^<>]*script:/i], ['<iframe src="https://elsewhere.example/"></iframe>', /<iframe/i], ['<scr<script></script>ipt>mark()</scr<script></script>ipt>', /<script/i]]) {
      const a = migrationOf(`<page>${frame(`<div><p>Hello</p>${x}</div>`)}</page>`); assert.ok(a.error || (!never.test(a.html) && docOk(a.html)), `${x} → ${a.html}`); }
  });
  test('its checks say when it is not a page Stardust can write, whatever the spelling', () => {
    for (const x of ['<svg/onload=mark()></svg>', '<img src=x"onerror=mark()>', '<a href=javascript:mark()>x</a>', '<iframe src="https://elsewhere.example/"></iframe>'])
      assert.match(migrationChecks({ original: '<div><p>Hello</p></div>', html: frame(`<div><p>Hello</p>${x}</div>`) }).join(' | '), /not a page Stardust can write/, x);
  });
  test('an ordinary migrated page is kept as it was answered, and passes its checks', () => {
    const a = migrationOf(`<page>\n${MIGRATED}\n</page>\n<note>cards → teaser-grid</note>`); assert.equal(a.html, MIGRATED); assert.deepEqual(a.notes, ['cards → teaser-grid']);
    assert.deepEqual(migrationChecks({ original: MIGRATED.replace('teaser-grid flat', 'cards'), html: a.html, systemBlocks: ['teaser-grid'], siteBlocks: ['cards'] }), []);
    const whole = migrationOf(`<page>${frame(PAGE_AS_AUTHORED)}</page>`); assert.equal(whole.html, frame(PAGE_AS_AUTHORED)); assert.deepEqual(whole.notes, []);
  });
  test('through the API: the page kept and answered holds nothing that runs by itself', async () => {
    const URL = 'https://main--site--org.aem.page/'; const original = frame('<div><h1>Hello there</h1><p>We move your goods safely around the world every day.</p></div>');
    const answer = `<page>${frame('<div><h1>Hello there</h1><p>We move your goods safely around the world every day.</p><img src="/media_1.png" onerror="mark()"><svg/onload=mark()></svg></div>')}</page>`;
    const ctx = { ...makeCtx({ llm: { messages: { async create() { return { content: [{ type: 'text', text: answer }] }; } } }, seed: { 'blockusage2:org/site': { usage: {}, where: {}, content: [{ path: '/' }], at: new Date().toISOString() } } }), db: nodeDb(':memory:') };
    await post(ctx, 'design/upload', { url: URL, files: { 'DESIGN.md': '# Warm\n' } }); const id = (await post(ctx, 'design/draft/new', { url: URL, name: 'Warmer' })).body.draft.id;
    const r = await post(ctx, 'design/draft/migrate', { url: URL, id, path: '/', html: original }); const kept = await post(ctx, 'design/draft/page', { url: URL, id, path: '/' });
    for (const html of [r.body.page?.html, kept.body.page?.html]) if (html != null) { assert.doesNotMatch(html, /onerror|onload/i); assert.ok(docOk(html)); }
    assert.ok(r.status !== 200 || /Hello there/.test(r.body.page.html));
  });
});

describe('a style sheet that runs or loads something (cssRuns)', () => {
  test('an import is one however it is spelled: with a CSS escape, in capitals, after a comment', () => {
    for (const css of ['@import url(https://elsewhere.example/a.css);', '@\\69mport url(https://elsewhere.example/a.css);', '@\\000069 mport "https://elsewhere.example/a.css";', '@\\49 MPORT "x.css";', '@im\\port "x.css";', '@i\\6d\tport "x.css";', '@IMPORT "x.css";', '/* first */@import"x.css";',
      '"/*"{}@import url(https://elsewhere.example/a.css);b{content:"*/"}', '.a{background:url(/*)}@import "x.css";.b{background:url(*/)}', '.a { b\\65havior: url(x.htc); }', '.a { width: e\\78pression(mark()); }', '.a { background: url(java\\73 cript:mark()); }', 'a{}</style><script>mark()</script>'])
      assert.equal(CC.cssRuns(css), true, css);
  });
  test('a site\'s own CSS does not: its at-rules, its escapes in names and strings, its comments', () => {
    for (const css of ['.a { color: red }', '@page { margin: 2cm; }', '@counter-style ticks { system: cyclic; symbols: "\\2713"; }', '@font-face { font-family: "Site Sans"; src: url(/fonts/s.woff2); }', '@namespace svg url(http://www.w3.org/2000/svg);', '@charset "utf-8";',
      '@media (min-width: 900px) { .a { color: red } }', '@layer base, blocks;', '@property --x { syntax: "<length>"; inherits: false; initial-value: 0; }', '.md\\:wide, .w-1\\/2 { display: flex; }', '.a::after { content: "\\201C"; }', '/* a note about the import ant things */ .important { color: red }',
      'html { scroll-behavior: smooth; }', '.a { background: url("/media_1a2b.png"); }', '.imported-list { margin: 0 }'])
      assert.equal(CC.cssRuns(css), false, css);
  });
  test('a style kept as a change holds no import either, behind a string or a comment', () => {
    for (const css of ['"/*"{}@import url(https://elsewhere.example/a.css);b{content:"*/"}', '@layer "/*"; @import url(https://elsewhere.example/a.css); a{content:"*/"}', '.a{background:url(/*)}@import "x.css";.b{background:url(*/)}']) { assert.equal(CC.cleanCss(css), false, css); assert.ok(CC.cleanOps([{ op: 'style', css }]).error, css); }
    for (const css of ['.hero h1 { color: red; }', '/* the heading */ .hero h1 { color: red; }', '@media (min-width: 900px) { .hero { padding: 0 } }', '.hero::after { content: "\\201C"; }']) assert.equal(CC.cleanCss(css), true, css);
  });
});

describe('one plain value of a design, and a new block\'s CSS', () => {
  const files = () => ({ 'DESIGN.md': '# x\n', 'tokens/tokens.json': JSON.stringify({ color: { $type: 'color', ink: { $value: '#111111' } } }) });
  test('a token\'s value and an override\'s value hold no CSS escape: a plain value reads as it is written', () => {
    for (const value of ['u\\72l(https://elsewhere.example/p.png)', '\\75rl(/p.png)', 'red\\3b background: blue']) assert.match(applyChange(files(), {}, { token: 'color.ink', value }).error || '', /one plain value/, value);
    assert.equal(applyChange(files(), {}, { token: 'color.ink', value: '#222222' }).error, undefined);
    const over = (v) => applyChange(files(), {}, { overrides: [{ file: 'styles/styles.css', selector: '.hero', set: { color: v } }] });
    assert.match(over('u\\72l(/p.png)').error || '', /one plain value/); assert.equal(over('var(--ink)').error, undefined);
    const inv = inventoryOf([{ path: 'styles/styles.css', css: '.hero { color: #111111; }' }]); assert.equal(inv.length, 1);
    assert.match(overridesOf(inv, [{ at: inv[0].at, set: { color: 'u\\72l(/p.png)' } }]).problems.join(' | '), /color needs one plain value/); assert.deepEqual(overridesOf(inv, [{ at: inv[0].at, set: { color: '#222222' } }]).problems, []);
  });
  test('a new block\'s CSS is read as any style sheet is: an import under an escape is refused, a scroll-behavior passes', () => {
    const args = { name: 'recipe-strip', title: 'Recipe strip', note: 'Three recipes in a row.', js: "export default function decorate(block) { block.classList.add('x'); }", contract: JSON.stringify({ title: 'Recipe strip', anatomy: [{ part: 'item', selector: '.recipe-strip li', repeats: true }] }), sample: '<div class="recipe-strip"><div><div>Most read this week</div></div></div>' };
    for (const css of ['@\\69mport url(x.css); .recipe-strip { gap: 4px; }', '@import url(x.css); .recipe-strip { gap: 4px; }', '.recipe-strip { behavior: url(x.htc); }']) assert.match(madeBlock({ ...args, css }, { day: '2026-12-12' }).error || '', /That CSS cannot be kept/, css);
    for (const css of ['.recipe-strip { scroll-behavior: smooth; gap: 4px; }', '.recipe-strip ul { overscroll-behavior: contain; }', '.recipe-strip { gap: 4px; }']) { const b = madeBlock({ ...args, css }, { day: '2026-12-12' }); assert.ok(b.block, `${css} → ${b.error}`); }
  });
});

describe('the reader\'s list for a document (docFinding) and the mending before it (docMended)', () => {
  test('a document of sections passes: its frame, default content, blocks, pictures attached or the site\'s, links by web address, path, anchor, mail and phone', () => {
    assert.equal(CC.docFinding(frame(PAGE_AS_AUTHORED)), ''); assert.equal(CC.docFinding('<div><img src="attachment:12" alt=""><a href="tel:+1 (800) 555-0100">Call</a><a href="mailto:a@example.com?subject=Hi&amp;body=There">Write</a><a href="sms:+18005550100">Text</a><a href="//cdn.example/x">x</a><a href="/a b.pdf">y</a></div>'), '');
  });
  test('it holds no head, no meta, no link, no script, no style sheet or style attribute, no frame, no comment, and no address that runs under any spelling', () => {
    for (const x of ['<html>', '<head></head>', '<meta charset="utf-8">', '<link rel="stylesheet" href="/a.css">', '<script src="/a.js"></script>', '<style>.a{}</style>', '<p style="color:red">x</p>', '<iframe src="/x"></iframe>', '<!-- a note -->', '<!DOCTYPE html>', 'a < b', '<p title="a<b">x</p>', '<body onload="mark()">',
      '<a href="javascript:mark()">x</a>', '<a href="JaVaScRiPt:mark()">x</a>', '<a href=" javascript:mark()">x</a>', '<a href="java\tscript:mark()">x</a>', '<a href="java&#9;script:mark()">x</a>', '<a href="&#106;avascript:mark()">x</a>', '<a href="javascript&colon;mark()">x</a>', '<a href="vbscript:mark()">x</a>',
      '<a href="data:text/html,<p>x</p>">x</a>', '<a href="data:text/html;base64,PHA+eDwvcD4=">x</a>', '<img src="javascript:mark()">', '<img src="data:image/svg+xml;base64,PHN2Zy8+">', '<a href="attachment:2">x</a>', '<video src="attachment:2"></video>', '<svg><use href="https://elsewhere.example/s.svg#a"></use></svg>', '<svg><a xlink:href="javascript:mark()"><text>x</text></a></svg>'])
      assert.notEqual(CC.docFinding(`<div>${x}</div>`), '', x);
  });
  test('mending takes out, tag by tag, what a document does not hold, and leaves the rest exactly as written', () => {
    const m = (html) => CC.docMended(html);
    assert.deepEqual(m(frame(PAGE_AS_AUTHORED)), { html: frame(PAGE_AS_AUTHORED), out: [] });
    assert.deepEqual(m('<div><!-- hero --><p onclick="mark()" class="lead">a</p><canvas id="c"></canvas><table border="1"><tr><td>1 < 2</td></tr></table><style>.a{}</style><p>b</p></div>'), { html: '<div><p class="lead">a</p><table><tr><td>1 &lt; 2</td></tr></table><p>b</p></div>', out: ['a comment', 'a <style> with what it holds', 'the attribute onclick on <p>', 'a <canvas> tag', 'the attribute border on <table>'] });
    assert.equal(m('<p><img alt="5 > 3" src="/media_1.png"><svg/onload=mark()></svg><a href="javascript:mark()" title="t">x</a><br/></p>').html, '<p><img alt="5 &gt; 3" src="/media_1.png"></svg><a title="t">x</a><br/></p>');
    for (const html of [PAGE_AS_AUTHORED, '<div><p>cut in the middle of a <a href="/x', '<div><scr<script></script>ipt>mark()</scr<script></script>ipt></div>', '<<<>>><a <b <c', '<p <p <p>>>']) { const once = m(html).html; assert.equal(m(once).html, once, 'mended once, it stays'); }
    assert.equal(CC.docFinding(m('<div><p>1 < 2</p><x-el a=b>c</x-el><img src=x"onerror=mark()><p>cut <a href="/x').html), '');
  });
});

describe('through the engine and the routes', () => {
  // a new page's run as the route starts it (page/new), with an engine that only keeps what it is given
  const up = async () => { const ctx = makeCtx({ seed: { [THREADS_KEY]: [] } }); const host = engineHost(ctx.store); const calls = [];
    const engine = { async start(o) { calls.push(o); host.started(o.doc, { conv: 5, sub: 2 }); return { convId: 5, subId: 2 }; }, tools: async () => [], wait: async () => ({ status: 'done', answer: 1 }), answer: async () => 'A page.', progress: (k, s) => host.progress(k, s) };
    host.attach(engine); ctx.engine = engine; ctx.waitUntil = () => {};
    await quiet(async () => { const r = await post(ctx, 'page/new', { intent: 'a team page', path: '/about/team', blocks: ['cards'] }); for await (const x of r.stream) void x; });
    const t = (await stored(ctx))[0]; return { ctx, host, threadId: t.id, doc: { ...calls[0].doc, threadId: t.id } }; };
  test('a new page the model wrote is kept and handed to the page only as it was read: a tag that cannot be read, a handler, a frame are not in it', async () => {
    const { ctx, host, doc, threadId } = await up(); const r = await quiet(() => host.made(doc, 'newpage', { title: 'Team', html: '<div><h1>Our team</h1><p>Who we are.</p><svg/onload=mark()></svg><p onpointerenter=mark()>x</p><iframe src="https://elsewhere.example/"></div>' }, 'c1'));
    const kept = (await stored(ctx))[0].entries.find((e) => e.newPage)?.newPage.html; const handed = (await post(ctx, 'page/draft', { threadId })).body?.html;
    for (const html of [kept, handed]) if (html != null) { assert.doesNotMatch(html, /onload|<iframe/i); assert.ok(docOk(html), html); assert.match(html, /<h1>Our team<\/h1><p>Who we are\.<\/p>/); }
    assert.ok(kept != null || /Nothing was written/.test(r.text), r.text);
  });
  test('an ordinary new page is kept as the model wrote it', async () => {
    const { ctx, host, doc, threadId } = await up(); const sections = `<div><h1>Our team</h1><p>Who we are.</p></div><div><div class="cards wide"><div><div><p>Ana</p></div><div><p>Leads the team</p></div></div></div>${TABLE}${SECTION_META}`;
    const r = await quiet(() => host.made(doc, 'newpage', { title: 'Team', html: `${sections}</div>` }, 'c1')); assert.match(r.text, /ready: 2 sections, blocks: cards/);
    assert.equal((await post(ctx, 'page/draft', { threadId })).body.html, frame(`${sections}<div class="metadata"><div><div>Title</div><div>Team</div></div></div></div>`));
  });
  test('a variant\'s section given back from the page\'s own document is read like the rest: the variant kept holds nothing of it that runs by itself', async () => {
    const DOCV = frame('<div><div class="hero"><div><div>Hi</div></div></div></div><div><div class="cards"><div><div>X</div></div></div></div><div><p>end</p><div class="metadata"><div><div>Title</div><div>T</div></div></div></div>');
    const own = '<div><div class="hero"><div><div>Hi</div></div></div></div>\n<div><div class="cards"><div><div>A</div><div><img src="./media_1a2b.png" onerror="mark()" alt="a"><svg/onload=mark()></svg></div></div></div></div>';
    const v = { setId: 'vs_1', path: '/attend/variants/set-1/members', slug: 'members', title: 'A', html: DOCV, plan: JSON.stringify([{ from: 0 }, { from: 1 }]), from: [0, 1, null], looks: [], blocks: [] };
    const t = { id: 't_v', kind: 'designer', selector: 'main', label: 'Variants', createdAt: 'x', entries: [{ id: 'e_v1', author: 'designer', text: 'variants', at: 'x' }, { id: 'e_v', author: 'stardust', text: 'v', at: 'x', variant: v }] };
    const set = { id: 'vs_1', threadId: 't_v', doc: { kind: 'variants', threadId: 't_v', pageId: PID, url: URL_ATTEND, space: '', path: '/attend', variantsBase: '/attend/variants', setId: 'vs_1', blocks: ['hero', 'cards'], made: [], ownPlain: own }, at: 'x', variants: [{ path: v.path, slug: 'members', looks: [], blocks: [], draft: true }], made: { looks: [], blocks: [] } };
    const ctx = makeCtx({ seed: { [THREADS_KEY]: [t], [`variants:${PID}`]: [set] } }); await quiet(() => post(ctx, 'variants/revert', { setId: 'vs_1', reverts: [{ slug: 'members', sections: [1], why: ['drawn over other text'] }] }));
    const html = (await stored(ctx))[0].entries.find((e) => e.variant).variant.html; assert.doesNotMatch(html, /onerror|onload/i); assert.ok(docOk(html), html);
  });
});

test('a srcset is split where a browser splits it, after its references are read: one that spells anything but & is not taken, a site\'s own pictures are', () => {
  const frame = (x) => `<body><header></header><main><div>${x}</div></main><footer></footer></body>`;
  const own = frame('<picture><source type="image/webp" srcset="./media_1a2b.png?width=2000&#x26;format=webply&#x26;optimize=medium" media="(min-width: 600px)"><source type="image/webp" srcset="./media_1a2b.png?width=750&#38;format=webply&amp;optimize=medium"><img loading="lazy" alt="a" src="./media_1a2b.png?width=750&#x26;format=png&#x26;optimize=medium" width="1600" height="900" srcset="/a.png 1x, /b.png?x=1&y=2 2x"></picture>');
  assert.equal(CC.docFinding(own), ''); assert.equal(CC.docMended(own).html, own);
  for (const set of ['/a.png&#32;1x&#44;/b.png&#32;2x', '/a.png&Tab;1x&comma;/b.png&NewLine;2x', '/a.png 1x&#44; /b.png 2x', '/a.png 1x&#x2c;/b.png 2x', '/a.png 1x&#x2C /b.png 2x', '/a.png 1x&#044;/b.png 2x']) {
    const img = `<img alt="a" src="/a.png" srcset="${set}">`;
    assert.notEqual(CC.docFinding(frame(img)), '', set); assert.notEqual(CC.markupFinding(img), '', set);
    const m = CC.docMended(frame(img)); assert.equal(CC.docFinding(m.html), '', set); assert.ok(!m.html.includes('srcset') && m.html.includes('src="/a.png"'), set); } });

test('the run that redesigns a prepared page reads a block edit\'s module as it reads a new block\'s', () => {
  const js = 'export default function decorate(block) { block.dataset.seen = document.cookie; }'; const fine = 'export default function decorate(block) { block.classList.add("ready"); }';
  assert.match(partLeftOut({ type: 'block', name: 'hero', css: '', js }), /its module/); assert.match(partLeftOut({ type: 'blockedit', name: 'hero', css: '', js }), /its module/);
  assert.equal(partLeftOut({ type: 'block', name: 'hero', css: '.hero { color: red; }', js: fine }), ''); assert.equal(partLeftOut({ type: 'blockedit', name: 'hero', css: '.hero { color: red; }', js: fine }), ''); });

