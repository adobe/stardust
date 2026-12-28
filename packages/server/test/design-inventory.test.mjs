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
// A design-system request reaches everywhere its idea applies: the inventory of what a site's CSS writes (design-inventory.mjs), exact
// overrides by number, names that keep their meaning, the request's readings (design-ask.mjs) and what the drawn pages say of it.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { walkCss, inventoryOf, inventoryIndex, inventoryFor, overridesOf, mergeOverrides, tiedAfter, inDraft, nameProblem, renameOf, straysOf, familyOf, readSiteSheets } from '../src/design-inventory.mjs';
import { askDraft, blockRules, fixDraft, drawnRead, drawnSays, reachSays } from '../src/design-ask.mjs';
import { applyChange, newDraft, changeDraft, draftCss } from '../src/draft.mjs';
import { makeCtx, post, wordsOf, quiet } from './helpers.mjs';

// a made-up site: its shared styles and two blocks, shadows and corners written partly through tokens, partly as literals
const STYLES = `/* shared */\n:root { --acme-shadow: 0 2px 4px 0 rgb(0 0 0 / 10%); }\n@font-face { font-family: Acme; src: url(a.woff2); }\nmain > .section { padding: 40px 0; }\na.button { background: var(--acme-blue); border-radius: 4px; }\n@media (width >= 900px) {\n  main > .section { padding: 64px 0; }\n}\n@keyframes spin { from { color: red; } to { color: blue; } }`;
const CARDS = `.cards .card { box-shadow: var(--acme-shadow); border-radius: 4px; background: #fff; }\n.cards .card:hover { box-shadow: 0 4px 8px rgb(0 0 0 / 20%) !important; }\n@media (width < 600px) { @supports (gap: 1px) { .cards .card { box-shadow: none; gap: 8px; } } }\n.cards .card img { background: url("x;y.png") no-repeat; }`;
const NAV = `.nav .nav-bar { box-shadow: 0 0 6px 0 rgb(0 0 0 / 8%); background: #000; color: #fff; }\n.nav .nav-bar a { color: inherit; }`;
const FILES = [{ path: 'styles/styles.css', css: STYLES }, { path: 'blocks/cards/cards.css', css: CARDS }, { path: 'blocks/nav/nav.css', css: NAV }];
const INV = () => inventoryOf(FILES); const at = (inv, sel, prop) => inv.find((e) => e.selector === sel && e.prop === prop && !e.media)?.at;

describe('design-inventory.mjs: what a site\'s CSS writes', () => {
  test('rules are walked with the media queries around them; @font-face and @keyframes are passed over', () => {
    const r = walkCss(`${STYLES}\n${CARDS}`); assert.deepEqual(r.map((x) => `${x.media}|${x.selector}`), ['|:root', '|main > .section', '|a.button', '@media (width >= 900px)|main > .section', '|.cards .card', '|.cards .card:hover', '@media (width < 600px) | @supports (gap: 1px)|.cards .card', '|.cards .card img']);
    assert.deepEqual(r[5].decls, [{ prop: 'box-shadow', value: '0 4px 8px rgb(0 0 0 / 20%)', important: true }]); });
  test('the inventory: every design declaration, numbered, with its file, media query, selector, state, and whether it is a token', () => {
    const inv = INV(); assert.equal(inv.length, 13); assert.deepEqual(inv.map((e) => e.at), inv.map((_, i) => i + 1));
    const hover = inv.find((e) => e.selector === '.cards .card:hover'); assert.deepEqual([hover.file, hover.state, hover.group, hover.token, hover.important], ['blocks/cards/cards.css', 'hover', 'shadow', false, true]);
    assert.equal(inv.find((e) => e.selector === '.cards .card' && e.prop === 'box-shadow' && !e.media).token, true); assert.equal(inv.some((e) => e.selector === '.cards .card img'), false, 'a picture is no colour'); assert.equal(inv.some((e) => e.value === 'inherit'), false);
    assert.equal(inv.find((e) => e.prop === 'gap').media, '@media (width < 600px) | @supports (gap: 1px)'); });
  test('in short, for the request\'s first reading: per property, its values and how many are literals', () => {
    const idx = inventoryIndex(INV()); assert.match(idx, /^13 design declarations in 3 stylesheets \(/); assert.match(idx, /shadow:\n  box-shadow \(4, 3 literal\): /); assert.match(idx, /radius:\n  border-radius \(2, 2 literal\): 4px ×2/); assert.equal(inventoryIndex([]), ''); });
  test('the declarations a request asks to see: by property or group, by words of the value, by where; the literals first; cut at a size', () => {
    const inv = INV(); const sh = inventoryFor(inv, [{ property: 'shadow' }]); assert.equal(sh.total, 4); assert.equal(sh.entries.at(-1).token, true, 'the token\'s user last');
    assert.match(sh.text, /^#\d+ blocks\/cards\/cards\.css \| \.cards \.card:hover \| box-shadow: 0 4px 8px rgb\(0 0 0 \/ 20%\) !important$/m); assert.match(sh.text, /\| @media \(width < 600px\) \| @supports \(gap: 1px\) \| \.cards \.card \| box-shadow: none/);
    assert.deepEqual(inventoryFor(inv, [{ property: 'colour', value: '#000 | #fff' }]).entries.map((e) => e.value), ['#fff', '#000', '#fff']);
    assert.deepEqual(inventoryFor(inv, [{ property: 'padding', where: 'section' }]).entries.map((e) => e.media), ['', '@media (width >= 900px)']);
    const cut = inventoryFor(inv, [{ property: 'shadow' }, { property: 'radius' }], { max: 3 }); assert.deepEqual([cut.entries.length, cut.cut, cut.total], [3, 3, 6]); });
  test('overrides by number: an exact rule of the site each; a number not shown, a property that is no design, a stylesheet\'s own !important', () => {
    const inv = INV(); const a = at(inv, '.cards .card', 'box-shadow'); const h = inv.find((e) => e.selector === '.cards .card:hover').at; const shown = new Set([a, h]);
    const r = overridesOf(inv, [{ at: a, set: { 'box-shadow': 'none', border: '1px solid var(--acme-line) !important' } }, { at: h, set: { 'box-shadow': 'none' } }, { at: 999, set: { color: 'red' } }, { at: at(inv, 'a.button', 'border-radius'), set: { 'border-radius': '12px' } }, { at: a, set: { display: 'none', 'border-radius': 'url(x)' } }], { shown });
    assert.deepEqual(r.overrides, [{ at: a, file: 'blocks/cards/cards.css', media: '', selector: '.cards .card', set: { 'box-shadow': 'none', border: '1px solid var(--acme-line)' } }, { at: h, file: 'blocks/cards/cards.css', media: '', selector: '.cards .card:hover', set: { 'box-shadow': 'none !important' } }]);
    assert.equal(r.problems.length, 4); assert.match(r.problems.join('\n'), /#999 is not a declaration you were shown/); assert.match(r.problems.join('\n'), /display is not a property of the design/); assert.match(r.problems.join('\n'), /border-radius needs one plain value/); });
  test('a draft\'s stylesheet with the rules put in: media queries as the site\'s, a rule it has changed in place', () => {
    const inv = INV(); const narrow = inv.find((e) => e.media && e.prop === 'box-shadow'); const one = mergeOverrides('', overridesOf(inv, [{ at: at(inv, '.cards .card', 'box-shadow'), set: { 'box-shadow': 'none' } }, { at: narrow.at, set: { border: '0' } }]).overrides);
    assert.equal(one, '.cards .card {\n  box-shadow: none;\n}\n\n@media (width < 600px) {\n  @supports (gap: 1px) {\n    .cards .card {\n      border: 0;\n    }\n  }\n}\n');
    const two = mergeOverrides(one, [{ media: '', selector: '.cards .card', set: { border: '2px solid var(--acme-line)' } }, { media: '', selector: '.nav .nav-bar', set: { 'box-shadow': 'none' } }]);
    assert.match(two, /^\.cards \.card \{\n  box-shadow: none;\n  border: 2px solid var\(--acme-line\);\n\}\n\n\.nav \.nav-bar \{\n  box-shadow: none;\n\}\n\n@media/); assert.equal((two.match(/\.cards \.card \{/g) || []).length, 2); });
  test('an override changes its rule where it stands: the site\'s later rules of the same weight, on what may be the same element, are put after it as they were', () => {
    const css = 'a { color: black; } a.button:any-link, button.button { color: white; background-color: blue; } a.button.primary { color: white; } a.button.secondary { color: blue; } .band a.button.secondary { color: white; } a.button:hover { color: navy; } p.note.small { color: grey; } @media (width >= 900px) { a.button.secondary { color: green; } } a.button.loud { color: red !important; }';
    const inv = inventoryOf([{ path: 'styles/styles.css', css }]); const on = [{ file: 'styles/styles.css', media: '', selector: 'a.button:any-link, button.button', set: { color: 'purple' } }];
    const t = tiedAfter(inv, on); assert.deepEqual(t.map((r) => [r.selector, r.media, r.set.color]), [['a.button.primary', '', 'white'], ['a.button.secondary', '', 'blue'], ['a.button:hover', '', 'navy'], ['a.button.secondary', '@media (width >= 900px)', 'green']], 'not the heavier one, another element\'s, nor one that wins anyway');
    assert.deepEqual(tiedAfter(inv, [...on, { ...on[0], selector: 'a.button.primary' }]).map((r) => r.selector).filter((x) => /primary/.test(x)), [], 'one that is changed too is not put back'); assert.deepEqual(tiedAfter(inv, [{ ...on[0], selector: 'a' }]), []);
    const once = mergeOverrides('', [...on, ...t]); assert.ok(once.indexOf('purple') < once.indexOf('color: blue') && once.indexOf('color: blue') < once.indexOf('@media'));
    // a kind changed before keeps its change, after the one that comes later
    const two = mergeOverrides(mergeOverrides('', [{ ...on[0], selector: 'a.button.secondary', set: { color: 'teal' } }]), [...on, ...t]); assert.ok(two.indexOf('purple') < two.indexOf('teal') && !/color: blue/.test(two), two);
    assert.equal(inDraft(inv, { 'styles/styles.css': two }).find((e) => e.selector === 'a.button.secondary' && !e.media).value, 'teal'); assert.equal(inDraft(inv, {}), inv);
    const said = applyChange({}, {}, { overrides: [...on, ...t] }); assert.equal(said.said, '1 rule of styles/styles.css overridden', 'what is put back is not counted'); });
  test('a token keeps its name\'s meaning: a colour named for another, a shadow holding a line', () => {
    assert.deepEqual(['#000', '#fff', '#888888', '#0c6cce', '#008080', '#5b2a86', '#c00000', 'rgb(240, 240, 240)', 'var(--x)'].map(familyOf), ['black', 'white', 'grey', 'blue', 'teal', 'purple', 'red', 'white', null]);
    assert.match(nameProblem({ path: 'color.black', css: '--acme-black' }, '#3b1e6e'), /color\.black is named black and would hold a purple: keep it, make a token named for the new colour \(e\.g\. color\.purple/);
    assert.equal(nameProblem({ path: 'color.blue', css: '--acme-blue' }, '#0458ad'), null); assert.equal(nameProblem({ path: 'color.primary', css: '--acme-primary' }, '#008080'), null, 'a role may change its colour');
    assert.match(nameProblem({ path: 'shadow.card', css: '--acme-shadow' }, '0 0 0 1px #ccc'), /is a shadow and would hold a line/); assert.equal(nameProblem({ path: 'shadow.card' }, 'none'), null); assert.equal(nameProblem({ path: 'shadow.card' }, '0 1px 3px rgb(0 0 0 / 20%)'), null); });
  test('the site\'s stylesheets, read: the page\'s own, the conventional ones, each block\'s; the site\'s own origin only', async () => {
    const asked = []; const files = { '/': '<link rel="stylesheet" href="/styles/tokens.css"><link rel="stylesheet" href="https://cdn.example/x.css">', '/styles/tokens.css': ':root{--a:1}', '/styles/styles.css': STYLES, '/blocks/cards/cards.css': CARDS };
    const get = async (u) => { const x = new URL(u); asked.push(x.origin === 'https://main--web--acme.aem.page' ? x.pathname : u); return x.pathname in files ? new Response(files[x.pathname]) : new Response('<!doctype html>', { status: 404 }); };
    const got = await readSiteSheets(get, 'https://main--web--acme.aem.page/', ['cards', 'nav', 'Bad Name']); assert.deepEqual(got.map((f) => f.path), ['styles/tokens.css', 'styles/styles.css', 'blocks/cards/cards.css']); assert.equal(asked.some((a) => a.includes('cdn.example')), false); assert.ok(asked.includes('/blocks/nav/nav.css')); });
});

const DS = { 'DESIGN.md': '# Acme\n\n## Colors\n\nInk and blue.\n', 'tokens/tokens.json': JSON.stringify({ color: { $type: 'color', black: { $value: '#000000' }, blue: { $value: '#0c6cce' } }, shadow: { card: { $type: 'shadow', $value: '0 2px 4px 0 rgb(0 0 0 / 10%)' } } }) };
const llmOf = (answers, seen = []) => async (messages) => { seen.push(messages); const a = answers.shift(); return typeof a === 'string' ? a : JSON.stringify(a); };
describe('a draft takes exact overrides', () => {
  test('applyChange: rules put into the file\'s stylesheet; a file that is not the site\'s, a rule for every element, a value that runs are refused', async () => {
    const css = {}; const r = applyChange({}, css, { overrides: [{ file: 'blocks/cards/cards.css', media: '', selector: '.cards .card', set: { 'box-shadow': 'none' } }, { file: 'blocks/cards/cards.css', media: '@media (width < 600px)', selector: '.cards .card', set: { border: '0' } }] });
    assert.equal(r.said, '2 rules of blocks/cards/cards.css overridden'); assert.match(css['blocks/cards/cards.css'], /^\.cards \.card \{\n  box-shadow: none;\n\}\n\n@media \(width < 600px\) \{/);
    assert.match(applyChange({}, {}, { overrides: [{ file: 'scripts/x.css', selector: '.a', set: { color: 'red' } }] }).error, /one of the site's stylesheets/); assert.match(applyChange({}, {}, { overrides: [{ file: 'styles/styles.css', selector: '*', set: { color: 'red' } }] }).error, /names one rule/);
    assert.match(applyChange({}, {}, { overrides: [{ file: 'styles/styles.css', selector: '.a', set: { background: 'url(x)' } }] }).error, /one plain value/); assert.match(applyChange({}, {}, { overrides: [{ file: 'styles/styles.css', selector: '.a', set: { position: 'fixed' } }] }).error, /design property/);
    const d = await newDraft({ site: 'acme/web', name: 'Flat', files: DS }); const v = await changeDraft(d, [{ token: 'shadow.card', value: 'none' }, { overrides: [{ file: 'blocks/nav/nav.css', media: '', selector: '.nav .nav-bar', set: { 'box-shadow': 'none' } }] }], { by: 'Ana' });
    assert.match(draftCss(v.draft), /--shadow-card: none;[\s\S]*\/\* blocks\/nav\/nav\.css \*\/\n\.nav \.nav-bar \{\n  box-shadow: none;\n\}/); });
});

describe('design-ask.mjs: a request\'s readings', () => {
  test('a change the tokens carry is answered at once: one call, the site\'s CSS in short in the message', async () => {
    const d = await newDraft({ site: 'acme/web', name: 'Deeper', files: DS }); const seen = [];
    const r = await askDraft({ llm: llmOf([{ say: 'A deeper blue.', changes: [{ token: 'color.blue', value: '#0458ad' }] }], seen), d, text: 'a deeper blue', inv: INV() });
    assert.deepEqual([r.calls, r.changes.length, r.counts.shown, r.check.tokens], [1, 1, 0, ['--color-blue']]); assert.match(wordsOf(seen[0][0].content), /What the site's CSS writes[\s\S]*13 design declarations in 3 stylesheets[\s\S]*The designer asks:\na deeper blue/); assert.equal(reachSays(r.counts), ''); });
  test('an idea the site writes in its CSS: the declarations asked for, then the whole change with overrides by number, counted', async () => {
    const inv = INV(); const d = await newDraft({ site: 'acme/web', name: 'Flat', files: DS }); const seen = []; const a = at(inv, '.nav .nav-bar', 'box-shadow'), h = inv.find((e) => e.selector === '.cards .card:hover').at, c = at(inv, '.cards .card', 'box-shadow');
    const r = await askDraft({ llm: llmOf([{ needs: [{ property: 'box-shadow' }] }, { say: 'No shadows: hairlines instead.', changes: [{ token: 'shadow.card', value: 'none' }, { token: 'border.line', value: '1px solid #cccccc', type: 'border' }], overrides: [{ at: a, set: { 'box-shadow': 'none', border: 'var(--border-line)' } }, { at: h, set: { 'box-shadow': 'none' } }, { at: c, set: { border: 'var(--border-line)' } }], left: [] }], seen), d, text: 'no shadows, clear borders', inv });
    assert.equal(r.calls, 2); assert.match(seen[1][2].content, /^The declarations you asked for \(4\), as file \| media query \| selector \| property: value:\n#/);
    assert.deepEqual(r.counts, { shown: 4, cut: 0, overridden: 3, byToken: 0, left: 1, files: 2 }); assert.equal(reachSays(r.counts), "Of the 4 declarations of the site's CSS it touches: 3 rules overridden in 2 stylesheets, 1 left as written.");
    assert.deepEqual(r.changes.at(-1).overrides.map((o) => `${o.file} ${o.selector}`), ['blocks/nav/nav.css .nav .nav-bar', 'blocks/cards/cards.css .cards .card:hover', 'blocks/cards/cards.css .cards .card']); assert.deepEqual(r.check.targets[0], { at: a, selector: '.nav .nav-bar', media: '', props: ['box-shadow', 'border'] }); assert.deepEqual(r.check.left, [], 'what is left writes no shadow (none)');
    const v = await changeDraft(d, r.changes, { by: 'Ana' }); assert.equal(v.error, undefined); assert.match(draftCss(v.draft), /--border-line: 1px solid #cccccc;/); });
  test('what cannot be taken goes back once: a name that would lie, a number never shown, a stylesheet of its own', async () => {
    const inv = INV(); const d = await newDraft({ site: 'acme/web', name: 'Purple', files: DS }); const seen = []; const nav = at(inv, '.nav .nav-bar', 'background');
    const r = await askDraft({ llm: llmOf([{ needs: [{ property: 'background', value: '#000' }] }, { say: 'Purple bands.', changes: [{ token: 'color.black', value: '#3b1e6e' }, { css: 'styles/styles.css', text: '* { box-shadow: none !important }' }], overrides: [{ at: 1, set: { color: 'red' } }] },
      { say: 'Purple bands, on a token of their own.', changes: [{ token: 'color.purple', value: '#3b1e6e', type: 'color' }], overrides: [{ at: nav, set: { background: 'var(--color-purple)' } }] }], seen), d, text: 'black bands to purple', inv });
    assert.equal(r.calls, 3); assert.match(seen[2][4].content, /These could not be taken:\n- color\.black is named black and would hold a purple[\s\S]*- a stylesheet of your own \(styles\/styles\.css\) is not taken[\s\S]*- #1 is not a declaration you were shown/);
    assert.deepEqual(r.changes, [{ token: 'color.purple', value: '#3b1e6e', type: 'color' }, { overrides: [{ file: 'blocks/nav/nav.css', media: '', selector: '.nav .nav-bar', set: { background: 'var(--color-purple)' } }] }]); assert.equal(r.dropped.length, 0, 'put right the second time'); });
  test('what the drawn pages say: in numbers; nothing visible changed is said as that; the rules that drew no change go back once', async () => {
    const inv = INV(); const a = at(inv, '.nav .nav-bar', 'box-shadow'), c = at(inv, '.cards .card', 'box-shadow'), h = inv.find((e) => e.selector === '.cards .card:hover').at;
    const dr = drawnRead({ frames: 6, changed: 14, targets: [{ at: a, matched: 2, changed: 2 }, { at: c, matched: 9, changed: 0 }, { at: h, matched: 0, changed: 0, state: true }], elsewhere: { n: 3, by: [{ where: 'hero', n: 3 }] } });
    assert.deepEqual([dr.seen.length, dr.missed.map((x) => x.at)], [2, [c]]); assert.equal(drawnSays(dr, { inv }), '14 elements look different on the 6 pages and blocks drawn here; 1 of the 2 overridden rules found there changed what they draw (no change from: .cards .card); 3 of the elements changed outside those rules, through the tokens (hero 3).');
    assert.match(drawnSays(drawnRead({ frames: 4, changed: 0, targets: [{ at: a, matched: 2, changed: 0 }] }), { inv }), /^Nothing visible changed on the 4 pages and blocks drawn here: the draft is changed, but no element looks different\./); assert.match(drawnSays(drawnRead({})), /not checked on drawn pages/);
    const d = await newDraft({ site: 'acme/web', name: 'Flat', files: DS }); const seen = []; const narrow = inv.find((e) => e.media && e.prop === 'box-shadow').at;
    const fx = await fixDraft({ llm: llmOf([{ say: 'The narrow rule too.', overrides: [{ at: narrow, set: { border: '0' } }, { at: a, set: { color: 'red' } }] }], seen), d, text: 'no shadows', inv, dr, did: [a, c, h] });
    assert.match(wordsOf(seen[0][0].content), /These overrides drew no visible change[\s\S]*\.cards \.card \| box-shadow: var\(--acme-shadow\)[\s\S]*not overridden yet:\n#\d+ blocks\/cards\/cards\.css \| @media \(width < 600px\)/);
    assert.deepEqual(fx.changes, [{ overrides: [{ file: 'blocks/cards/cards.css', media: '@media (width < 600px) | @supports (gap: 1px)', selector: '.cards .card', set: { border: '0' } }] }], 'a number it was not shown this time is not taken');
    assert.deepEqual((await fixDraft({ llm: llmOf([]), d, text: 'x', inv, dr: drawnRead({ frames: 1, changed: 1, targets: [] }) })).changes, []);
    // what it was shown and left as written, where the frames draw it: said, and sent back with the rest
    const lf = drawnRead({ frames: 3, changed: 4, targets: [{ at: c, matched: 2, changed: 2 }], left: [{ at: a, matched: 3 }, { at: h, matched: 0 }] }); assert.deepEqual(lf.left, [{ at: a, matched: 3 }]);
    assert.match(drawnSays(lf, { inv }), /1 declaration it touches is left as written and drawn there \(\.nav \.nav-bar\)\.$/); const seen2 = [];
    const fx2 = await fixDraft({ llm: llmOf([{ say: 'The nav bar too.', overrides: [{ at: a, set: { 'box-shadow': 'none' } }] }], seen2), d, text: 'no shadows', inv, dr: lf, did: [c] });
    assert.match(wordsOf(seen2[0][0].content), /left as written are drawn on the pages[\s\S]*\.nav \.nav-bar \| box-shadow: 0 0 6px 0 rgb\(0 0 0 \/ 8%\)   \(3 elements\)/); assert.equal(fx2.changes[0].overrides[0].selector, '.nav .nav-bar'); });
});

describe('a colour changed where it stands (the new interface)', () => {
  const VARS = { '--acme-plum': '#61126b', '--acme-red': '#e1163c' };
  const SHEET = [{ path: 'styles/styles.css', css: 'a { color: var(--acme-plum); } a.button { background: linear-gradient(150deg, #e1163c, #a11453); } a.button:hover { background: linear-gradient(150deg, var(--acme-red), var(--acme-plum)); } .skip { background: #61126b; }' }];
  test('another colour in the same declaration stays: the red end of a red-to-plum button', () => {
    const inv = inventoryOf(SHEET); const b = inv.find((e) => e.selector === 'a.button'), h = inv.find((e) => e.selector === 'a.button:hover'), s = inv.find((e) => e.selector === '.skip'); const o = { from: ['#61126b'], text: 'change the general plum into green', vars: VARS };
    assert.deepEqual(straysOf(b, { background: 'linear-gradient(150deg, var(--acme-plum), #12512f)' }, o), ['#e1163c']); assert.deepEqual(straysOf(b, { background: 'linear-gradient(150deg, #e1163c, #12512f)' }, o), []);
    assert.deepEqual(straysOf(h, { background: 'linear-gradient(150deg, #e1163c, #12512f)' }, o), [], 'the same red, written another way'); assert.deepEqual(straysOf(h, { background: '#12512f' }, o), ['var(--acme-red)']); assert.deepEqual(straysOf(s, { background: '#12512f' }, o), [], 'the plum itself');
    assert.deepEqual(straysOf(b, { background: '#12512f' }, { ...o, text: 'plum and red into green' }), [], 'named in the request'); assert.deepEqual(straysOf(b, { background: '#12512f' }, { ...o, text: 'plum into green, buttons flat' }), []); assert.deepEqual(straysOf(b, { background: '#12512f' }, { ...o, from: ['#ffffff'] }), [], 'no colour was changed');
    const one = (v, t = 'change the plum into green') => straysOf({ value: `linear-gradient(90deg, ${v}, #61126b)` }, { background: '#12512f' }, { ...o, text: t });
    assert.deepEqual(one('hsl(349 81% 48%)'), ['hsl(349 81% 48%)']); assert.deepEqual(one('crimson'), ['crimson']); assert.deepEqual(one('teal', 'change the plum to teal'), ['teal'], 'what it becomes is no leave to lose a teal that was there'); assert.deepEqual(straysOf({ value: 'var(--red-line) solid' }, { border: '0' }, o), [], 'a word inside a name is no colour'); });
  test('the name a token would have; none where the name still holds, says a role, or no colour', () => {
    assert.equal(renameOf('acme.plum', '#1f7a4d'), 'acme.green'); assert.equal(renameOf('acme.plum-deep', '#12512f', ['acme.green-deep']), 'acme.green-deep-2'); assert.equal(renameOf('acme.plum', '#7a2a86'), null); assert.equal(renameOf('acme.primary', '#1f7a4d'), null); assert.equal(renameOf('acme.plumbing', '#1f7a4d'), null); assert.equal(renameOf('acme.plum', 'var(--x)'), null); });
  test('asked from the new interface: the token itself changes; a lost red goes back once, then is left as the site has it; today\'s request is as it was', async () => {
    const inv = inventoryOf(SHEET); const n = inv.find((e) => e.selector === 'a.button').at; const d = await newDraft({ site: 'acme/web', name: 'Green', files: { 'DESIGN.md': '# Acme\n', 'tokens/tokens.json': '{}' } }); const seen = [];
    const all = (bg) => ({ say: 'Green.', changes: [{ token: 'acme.plum', value: '#1f7a4d', type: 'color' }], overrides: [{ at: n, set: { background: bg } }] }); const lost = all('linear-gradient(150deg, #1f7a4d, #12512f)');
    const r = await askDraft({ llm: llmOf([{ needs: [{ property: 'background' }] }, lost, all('linear-gradient(150deg, #e1163c, #12512f)')], seen), d, text: 'change the general plum into green', inv, at: '', vars: VARS });
    assert.match(wordsOf(seen[0][0].content), /The custom properties the site's CSS defines:\n--acme-plum: #61126b/); assert.match(seen[2].at(-2).content, /also has #e1163c, which nobody asked to change: keep it exactly as written/); assert.equal(r.changes.at(-1).overrides[0].set.background, 'linear-gradient(150deg, #e1163c, #12512f)');
    const again = await askDraft({ llm: llmOf([{ needs: [{ property: 'background' }] }, lost, lost]), d, text: 'change the general plum into green', inv, at: '', vars: VARS }); assert.deepEqual(again.changes, [{ token: 'acme.plum', value: '#1f7a4d', type: 'color' }], 'the button is left as it is'); assert.equal(again.dropped.length, 1);
    const v = await changeDraft(d, r.changes, {}); const dr = drawnRead({ frames: 1, changed: 1, targets: [{ at: n, matched: 2, changed: 0 }] }); const fx = await fixDraft({ llm: llmOf([{ say: 'All green.', overrides: [{ at: n, set: { background: 'linear-gradient(150deg, #1f7a4d, #12512f)' } }] }]), d: v.draft, text: 'change the general plum into green', inv, dr, at: '', vars: VARS }); assert.deepEqual(fx.changes, [], 'nor in the second look');
    const old = await askDraft({ llm: llmOf([{ needs: [{ property: 'background' }] }, lost], []), d, text: 'change the general plum into green', inv }); assert.equal(old.changes.at(-1).overrides.length, 1); });
  test('a token renamed: its custom property, what refers to it and the words follow; one that is there already is refused', async () => {
    const d = await newDraft({ site: 'acme/web', name: 'Green', files: { 'DESIGN.md': '# Acme\n\n## Colors\n\nLinks use acme.plum, never acme.plum-deep.\n', 'tokens/tokens.json': JSON.stringify({ acme: { $type: 'color', plum: { $value: '#1f7a4d' }, 'plum-deep': { $value: '#12512f' }, link: { $value: '{acme.plum}' } } }) } });
    const v = await changeDraft(d, [{ rename: 'acme.plum', to: 'acme.green' }]); assert.deepEqual(v.said, ['the token acme.plum is called acme.green']); const css = draftCss(v.draft); assert.match(css, /--acme-plum: #1f7a4d;/); assert.match(css, /--acme-link: var\(--acme-plum\);/); assert.doesNotMatch(css, /--acme-green/); assert.match(v.draft.files['DESIGN.md'], /Links use acme\.green, never acme\.plum-deep\./);
    assert.match((await changeDraft(d, [{ rename: 'acme.plum', to: 'acme.link' }])).error, /already/); assert.match((await changeDraft(d, [{ rename: 'acme.none', to: 'acme.x' }])).error, /no token/); assert.match((await changeDraft(d, [{ rename: 'acme.plum', to: 'a b' }])).error, /named by its path/);
    for (const p of ['__proto__.x', 'constructor.y', 'acme.prototype']) assert.match((await changeDraft(d, [{ rename: 'acme.plum', to: p }])).error, /named by its path/); assert.match((await changeDraft(d, [{ token: '__proto__.polluted', value: '#fff', type: 'color' }])).error, /named by its path/); assert.equal({}.polluted, undefined); });
  test('a rule added to a block\'s own stylesheet: what the draft has there already stays', async () => {
    const css = 'blocks/cards/cards.css'; const d = await newDraft({ site: 'acme/web', name: 'Round', files: { 'DESIGN.md': '# Acme\n', 'tokens/tokens.json': '{}' } }); d.css[css] = 'main .cards-container .cards a {\n  color: #12512f;\n}\n\n.cards img {\n  opacity: 1;\n}\n';
    const r = await askDraft({ llm: llmOf([{ say: 'Rounder.', changes: [{ css, text: '.cards img { border-radius: 8px; } @media (width >= 900px) { .cards img { border-radius: 12px; } }' }] }]), d, text: 'rounder pictures', inv: inventoryOf(SHEET), at: 'Blocks: cards', vars: VARS, block: 'cards' });
    const t = r.changes[0].text; assert.match(t, /main \.cards-container \.cards a \{\n  color: #12512f;/); assert.match(t, /\.cards img \{\n  opacity: 1;\n  border-radius: 8px;/); assert.match(t, /@media \(width >= 900px\) \{\n  \.cards img \{\n    border-radius: 12px;/); assert.equal((await changeDraft(d, r.changes)).error, undefined); });
});

describe('design/draft/ask: the request, then what the overlay measured', () => {
  test('the first answer carries what to measure; a rule that drew no change goes back once (round 1); the last answer says the numbers', async () => {
    const url = 'https://main--flat--acme.aem.page/'; const files = { '/': '<link rel="stylesheet" href="/styles/styles.css">', '/styles/styles.css': STYLES, '/blocks/cards/cards.css': CARDS, '/blocks/nav/nav.css': NAV };
    const real = globalThis.fetch; globalThis.fetch = async (u) => { const x = new URL(String(u)); return x.hostname === 'main--flat--acme.aem.page' && x.pathname in files ? new Response(files[x.pathname]) : new Response('', { status: 404 }); };
    try { const inv = INV(); const a = at(inv, '.nav .nav-bar', 'box-shadow'), c = at(inv, '.cards .card', 'box-shadow'); const narrow = inv.find((e) => e.media && e.prop === 'box-shadow').at; const calls = [];
      const answers = [{ needs: [{ property: 'shadow' }] }, { say: 'No shadows.', changes: [{ token: 'shadow.card', value: 'none' }], overrides: [{ at: a, set: { 'box-shadow': 'none' } }, { at: c, set: { 'box-shadow': 'none' } }] }, { say: 'The narrow cards too.', overrides: [{ at: narrow, set: { border: '0' } }] }];
      const llm = { messages: { async create(o) { calls.push(o); return { content: [{ type: 'text', text: JSON.stringify(answers.shift()) }] }; } } }; const ctx = makeCtx({ llm, seed: { 'blockusage2:acme/flat': { at: new Date().toISOString(), usage: { cards: {}, nav: {} }, where: { cards: ['/'], nav: ['/'] }, pages: 1 } } });
      await quiet(async () => { await post(ctx, 'design/upload', { url, files: DS }); const id = (await post(ctx, 'design/draft/new', { url, name: 'Flat' })).body.draft.id;
        const r = (await post(ctx, 'design/draft/ask', { url, id, text: 'no shadows' })).body; assert.deepEqual([r.changed, r.draft.version, calls.length], [true, 2, 2]);
        assert.equal(r.say, "No shadows. Of the 4 declarations of the site's CSS it touches: 2 rules overridden in 2 stylesheets, 2 left as written."); assert.deepEqual(r.check.targets.map((t) => t.selector), ['.nav .nav-bar', '.cards .card']); assert.match(r.cssText, /\/\* blocks\/cards\/cards\.css \*\/\n\.cards \.card \{\n  box-shadow: none;/);
        const m1 = { frames: 5, changed: 2, targets: [{ at: a, matched: 2, changed: 2 }, { at: c, matched: 6, changed: 0 }], elsewhere: { n: 0, by: [] } };
        const f = (await post(ctx, 'design/draft/ask', { url, id, text: 'no shadows', checked: m1, round: 1 })).body; assert.deepEqual([f.changed, f.draft.version, f.say, calls.length], [true, 3, 'The narrow cards too.', 3]); assert.deepEqual(f.drawn, { frames: 5, changed: 2, rules: 2, missed: 1, left: 0, elsewhere: 0 });
        const m2 = { frames: 5, changed: 8, targets: [{ at: a, matched: 2, changed: 2 }, { at: c, matched: 6, changed: 6 }, { at: narrow, matched: 0, changed: 0, off: true }], elsewhere: { n: 0, by: [] } };
        const last = (await post(ctx, 'design/draft/ask', { url, id, text: 'no shadows', checked: m2, round: 2 })).body; assert.deepEqual([last.changed, last.final, last.draft.version, calls.length], [false, true, 3, 3]); assert.equal(last.say, '8 elements look different on the 5 pages and blocks drawn here; 2 of the 2 overridden rules found there changed what they draw.');
        const none = (await post(ctx, 'design/draft/ask', { url, id, text: 'no shadows', checked: { frames: 5, changed: 0, targets: [] }, round: 1 })).body; assert.match(none.say, /^Nothing visible changed on the 5 pages and blocks drawn here/); assert.equal(calls.length, 3, 'no model call for it'); });
    } finally { globalThis.fetch = real; } });
  test('at a block of a draft: what needs the block\'s own code changes nothing and says so; today\'s interface is not told', async () => {
    const url = 'https://main--flat--acme.aem.page/'; const files = { '/': '<link rel="stylesheet" href="/styles/styles.css">', '/styles/styles.css': STYLES }; const real = globalThis.fetch;
    globalThis.fetch = async (u) => { const x = new URL(String(u)); return x.hostname === 'main--flat--acme.aem.page' && x.pathname in files ? new Response(files[x.pathname]) : new Response('', { status: 404 }); };
    try { const calls = []; const llm = { messages: { async create(o) { calls.push(o); return { content: [{ type: 'text', text: '{"say":"A badge is an element of its own.","changes":[],"code":true}' }] }; } } }; const ctx = makeCtx({ llm });
      await quiet(async () => { await post(ctx, 'design/upload', { url, files: DS }); const id = (await post(ctx, 'design/draft/new', { url, name: 'Badges' })).body.draft.id; const on = { group: 'Blocks', name: 'cards' };
        const r = (await post(ctx, 'design/draft/ask', { url, id, text: 'add a badge to each card', on })).body; assert.deepEqual([r.changed, r.code, r.say, r.draft.version], [false, true, 'A badge is an element of its own.', 1]); assert.match(JSON.stringify(calls[0]), /Asked at Blocks: cards\./); assert.match(JSON.stringify(calls[0].system), /What needs other markup/);
        const old = (await post(ctx, 'design/draft/ask', { url, id, text: 'add a badge to each card' })).body; assert.equal('code' in old, false); assert.doesNotMatch(JSON.stringify(calls.at(-1).system), /What needs other markup/); });
    } finally { globalThis.fetch = real; } });
  test('rules of the block\'s own: only those that begin at the block, nothing that loads or shouts', () => {
    assert.ok(blockRules('/* x */ .cards img { border-radius: 8px; } @media (width >= 900px) { main .cards .card, .cards p { gap: 1px; } }', 'cards'));
    for (const bad of ['img { border-radius: 8px; }', '.cards-wide img { gap: 0; }', '.cards img, .hero { gap: 0; }', '.cards img { gap: 0 !important; }', '@import url(x.css); .cards {}', '']) assert.equal(blockRules(bad, 'cards'), false, bad); });
  test('from the new interface: a colour that was only in the site\'s CSS says what it was there, and the name it would have; asked once', async () => {
    const url = 'https://main--plums--acme.aem.page/'; const files = { '/': '<link rel="stylesheet" href="/styles/styles.css">', '/styles/styles.css': ':root { --acme-plum: #61126b; --acme-red: #e1163c; } a { color: var(--acme-plum); } a.button { color: var(--acme-red); }' };
    const real = globalThis.fetch; globalThis.fetch = async (u) => { const x = new URL(String(u)); return x.hostname === 'main--plums--acme.aem.page' && x.pathname in files ? new Response(files[x.pathname]) : new Response('', { status: 404 }); };
    try { const calls = []; const llm = { messages: { async create(o) { calls.push(o); return { content: [{ type: 'text', text: JSON.stringify({ say: 'Plum is green.', title: 'Green instead of plum', changes: [{ token: 'acme.plum', value: '#1f7a4d', type: 'color' }] }) }] }; } } }; const ctx = makeCtx({ llm });
      await quiet(async () => { await post(ctx, 'design/upload', { url, files: DS }); const id = (await post(ctx, 'design/draft/new', { url, name: 'change the general plum into green' })).body.draft.id;
        const r = (await post(ctx, 'design/draft/ask', { url, id, text: 'change the general plum into green', on: null })).body; assert.deepEqual(r.values, [{ token: 'acme.plum', name: 'plum', from: '#61126b', to: '#1f7a4d', rename: 'acme.green' }]); assert.equal(r.draft.name, 'Green instead of plum', 'named by Stardust, not by the request\'s first words'); assert.match(JSON.stringify(calls[0].system), /change that token's value where it stands/); assert.doesNotMatch(JSON.stringify(calls[0].system), /never holds another colour/);
        await post(ctx, 'design/draft/named', { url, id, n: [2] }); await post(ctx, 'design/draft/ask', { url, id, text: 'x', on: null, checked: { n: 2, frames: 1, changed: 1, targets: [] }, round: 2 }); const says = (await post(ctx, 'design/draft/says', { url, id })).body.says; assert.equal(says[0].named, true, 'kept, also with the measure that comes after it'); assert.ok(says[0].drawn);
        const n = (await post(ctx, 'design/draft/change', { url, id, on: null, note: 'Call it green', changes: [{ rename: 'acme.plum', to: 'acme.green' }] })).body; assert.match(n.cssText, /--acme-plum: #1f7a4d/); assert.deepEqual(n.values, []);
        await post(ctx, 'design/draft/ask', { url, id, text: 'change the general plum into green' }); assert.match(JSON.stringify(calls.at(-1).system), /never holds another colour/, 'today\'s interface as it was'); });
    } finally { globalThis.fetch = real; } });
});
