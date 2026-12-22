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
// The foundation of a design system as one view (foundation.mjs): robust to a system that is incomplete (tokens with no type, no type
// scale, no radii, references to names nothing defines), filled from the site's own CSS, with its roles, its contrast and what it lacks.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { kindOfValue, contrastOf, foundationOf } from '../src/foundation.mjs';
import { parsePack } from '../src/design-pack.mjs';
import { siteCssOf } from '../src/site-css.mjs';
import { inventoryOf } from '../src/design-inventory.mjs';
import { makeCtx, post, quiet } from './helpers.mjs';

// a made-up, incomplete design system: colours typed, font stacks and shadows with no type, two dimensions, no type scale, no radii, and a
// DESIGN.md that points at names no token has
const TOKENS = { acme: { $extensions: {}, ink: { $type: 'color', $value: '#101820' }, paper: { $type: 'color', $value: '#ffffff' }, blue: { $type: 'color', $value: '#0c6cce' }, faint: { $type: 'color', $value: '#b0b0b0' },
  regular: { $value: '"Acme-Regular", acme-fallback, {acme.tail}' }, tail: { $value: 'helvetica, arial, sans-serif' }, 'shadow-card': { $value: '0 2px 4px 0 rgb(0 0 0 / 10%)' }, gutter: { $type: 'dimension', $value: '8px' }, container: { $type: 'dimension', $value: '1280px' }, ghost: { $value: '{acme.nothing}' } } };
const FILES = { 'DESIGN.md': '---\nname: Acme\ncolors:\n  primary: "{colors.primary}"\n---\n\n# Acme\n\n## Shapes\n\nButtons use {rounded.primary}; cards use {acme.gutter}.\n', 'tokens/tokens.json': JSON.stringify(TOKENS), 'components/cards.json': JSON.stringify({ name: 'cards', description: 'Corners at {rounded.primary}.' }) };
const CSS = [{ path: 'styles/styles.css', css: ':root { --acme-ink: #101820; --acme-paper: #ffffff; --acme-blue: #0c6cce; --site-warm: #c04a1a; --site-wide: 1440px; --site-ease: 200ms; }\nbody { color: var(--acme-ink); background-color: var(--acme-paper); font-size: 1rem; }\na:any-link { color: var(--acme-blue); }\na.button:any-link, button.button { background-color: var(--acme-blue); color: var(--acme-paper); border-radius: 4px; padding: 12px 24px; }\nh1 { font-size: 3rem; } h2 { font-size: 2rem; } h3 { font-size: 2rem; } small { font-size: .875rem; }\nmain > .section { padding: 40px 0; }' },
  { path: 'blocks/cards/cards.css', css: '.cards .card { border-radius: 8px; box-shadow: 0 0 6px 0 rgb(0 0 0 / 8%); border: 1px solid #ccc; }\n.cards .card img { border-radius: 4px; }\n.cards .note { color: #b0b0b0; }' }];
const PACK = () => parsePack(new Map(Object.entries(FILES)), ''); const SITE = () => siteCssOf(CSS); const INV = () => inventoryOf(CSS);
const names = (xs) => xs.map((x) => `${x.name || x.value}${x.from === 'css' ? '*' : ''}${x.untyped ? '?' : ''}`).join(' ');

describe('foundation.mjs: what a value is, and how text reads', () => {
  test('a value\'s kind from the value alone', () => {
    assert.deepEqual(['#0c6cce', 'rgb(0 0 0 / 10%)', '8px', '1.5rem', '0', '200ms', '0 2px 4px 0 rgb(0 0 0 / 10%)', '0 0 0 1px #ccc, 0 2px 4px #000', '1px solid #ccc', '700', '1.5', '"Acme", helvetica, sans-serif', 'helvetica, arial, sans-serif', '"Acme"', 'cubic-bezier(0, 0, 1, 1)', 'none', ''].map(kindOfValue),
      ['color', 'color', 'dimension', 'dimension', 'dimension', 'duration', 'shadow', 'shadow', 'border', 'fontWeight', 'number', 'fontFamily', 'fontFamily', 'fontFamily', 'other', 'other', 'other']); });
  test('contrast: the ratio of two plain colours; none for a value that is not one', () => { assert.equal(contrastOf('#000', '#fff'), 21); assert.equal(contrastOf('#101820', '#ffffff'), 17.89); assert.equal(contrastOf('#b0b0b0', 'white'), 2.17); assert.equal(contrastOf('var(--x)', '#fff'), null); });
});

describe('the view of an incomplete design system', () => {
  test('from the tokens alone: every token drawn by what it is, the untyped ones by their value; what is missing and broken said', () => {
    const f = foundationOf({ pack: PACK(), texts: FILES });
    assert.equal(names(f.colours), 'ink paper blue faint'); assert.equal(names(f.families), 'regular? tail?'); assert.equal(names(f.shadows), 'shadow-card?'); assert.equal(names(f.spacing), 'gutter'); assert.equal(names(f.measures), 'container'); assert.equal(names(f.others), 'ghost');
    assert.equal(f.families[0].value, '"Acme-Regular", acme-fallback, helvetica, arial, sans-serif', 'a reference to another token is followed'); assert.equal(f.colours[0].role, 'text');
    assert.deepEqual(f.counts, { tokens: 10, drawn: 10, fromTokens: 10, fromCss: 0, untyped: 3, missing: 5, broken: 3 });
    assert.deepEqual(f.missing, ['No type scale in the tokens, and none found in the CSS', 'No corner radii in the tokens, and none found in the CSS', 'Nothing says which colour is the accent (the action colour)', 'Nothing says which colour is the link', '3 tokens have no type and are read by their value']);
    assert.deepEqual(f.broken, ['acme.ghost points to --acme-nothing, which nothing defines', '{colors.primary} is referenced in DESIGN.md, and no token has that name', '{rounded.primary} is referenced in DESIGN.md and components/cards.json, and no token has that name']); });
  test('with the site\'s CSS: its own custom properties and what its stylesheets write fill what the tokens lack, marked; roles and contrast read from it', () => {
    const f = foundationOf({ pack: PACK(), texts: FILES, site: SITE(), inv: INV() });
    assert.equal(names(f.colours), 'ink paper blue faint site-warm*'); assert.equal(names(f.sizes), '3rem* 2rem* 1rem* 0.875rem*', 'the type scale, largest first'); assert.equal(f.sizes[1].uses, 2); assert.equal(names(f.radii), '4px* 8px*'); assert.equal(names(f.spacing), 'gutter', 'the tokens have a spacing: nothing is added to it');
    assert.equal(names(f.measures), 'container site-wide*'); assert.equal(names(f.shadows), 'shadow-card?', 'a shadow the tokens have: the CSS\'s literals are not listed beside it'); assert.equal(names(f.borders), '1px solid #ccc*'); assert.equal(f.others.some((x) => x.name === 'site-ease'), true);
    assert.deepEqual(Object.fromEntries(Object.entries(f.roles).map(([k, r]) => [k, `${r.name} ${r.from}`])), { text: 'ink tokens', background: 'paper tokens', link: 'blue css', accent: 'blue css', 'on-accent': 'paper css' }); assert.equal(f.roles.link.rule, 'a:any-link { color }'); assert.equal(f.colours.find((c) => c.name === 'paper').role, 'background');
    assert.deepEqual(f.contrast, [{ pair: 'text on the background', fg: '#101820', bg: '#ffffff', ratio: 17.89, ok: true }, { pair: 'link on the background', fg: '#0c6cce', bg: '#ffffff', ratio: 5.18, ok: true }, { pair: 'button text on the accent', fg: '#ffffff', bg: '#0c6cce', ratio: 5.18, ok: true }]);
    assert.deepEqual(f.missing, ['No type scale in the tokens: 4 read from the CSS', 'No corner radii in the tokens: 2 read from the CSS', '3 tokens have no type and are read by their value']); assert.equal(f.counts.fromCss, 10); assert.equal(f.counts.drawn, 20); });
  test('text that reads badly on its ground is said; a site with no design system at all is still drawn from its CSS', () => {
    const pale = parsePack(new Map(Object.entries({ 'tokens/tokens.json': JSON.stringify({ color: { $type: 'color', text: { $value: '#b0b0b0' }, background: { $value: '#ffffff' } } }) })), '');
    assert.match(foundationOf({ pack: pale }).broken.join('\n'), /The text on the background reads at 2\.17:1, under 4\.5:1/);
    const none = foundationOf({ pack: null, site: SITE(), inv: INV() }); assert.equal(names(none.colours), 'acme-ink* acme-paper* acme-blue* site-warm*'); assert.equal(none.counts.fromTokens, 0); assert.equal(none.missing[0], 'No colours in the tokens: 4 read from the CSS'); assert.equal(none.roles.text.name, 'acme-ink');
    assert.deepEqual(foundationOf({}).counts, { tokens: 0, drawn: 0, fromTokens: 0, fromCss: 0, untyped: 0, missing: 9, broken: 0 }); });
});

describe('design/foundation', () => {
  test('a draft\'s, and the site\'s as it is read: the same view; the site\'s stylesheets read once', async () => {
    const url = 'https://main--found--acme.aem.page/'; const served = { '/': '<link rel="stylesheet" href="/styles/styles.css">', '/styles/styles.css': CSS[0].css, '/blocks/cards/cards.css': CSS[1].css };
    const real = globalThis.fetch; globalThis.fetch = async (u) => { const x = new URL(String(u)); return x.hostname === 'main--found--acme.aem.page' && x.pathname in served ? new Response(served[x.pathname]) : new Response('', { status: 404 }); };
    try { const ctx = makeCtx({ seed: { 'blockusage2:acme/found': { at: new Date().toISOString(), usage: { cards: {} }, where: { cards: ['/'] }, pages: 1 } } });
      await quiet(async () => { await post(ctx, 'design/upload', { url, files: FILES }); const site = (await post(ctx, 'design/foundation', { url })).body; assert.equal(site.of.state, 'read'); assert.deepEqual([site.css.read, site.css.properties, site.css.declarations > 10], [true, 6, true]);
        assert.equal(site.foundation.counts.untyped, 3); assert.equal(site.foundation.sizes.length, 4); assert.match(site.foundation.broken.join('\n'), /\{rounded\.primary\} is referenced in DESIGN\.md and components\/cards\.json/); assert.match(site.foundation.broken.join('\n'), /\{colors\.primary\} is referenced in DESIGN\.md/, 'a reference in the front matter too: the files are read as written');
        const id = (await post(ctx, 'design/draft/new', { url, name: 'Rounder' })).body.draft.id; await post(ctx, 'design/draft/change', { url, id, changes: [{ token: 'radius.card', value: '12px', type: 'dimension' }] });
        const d = (await post(ctx, 'design/foundation', { url, id })).body; assert.deepEqual([d.of.name, d.of.version], ['Rounder', 2]); assert.equal(names(d.foundation.radii), 'card', 'the draft has a radius now: the CSS\'s are no longer listed'); assert.equal(d.foundation.missing.some((m) => /corner radii/.test(m)), false);
        assert.equal((await post(ctx, 'design/foundation', { url, id: 'ds_nosuchdraft' })).status, 404); });
    } finally { globalThis.fetch = real; } });
});

// The foundations beyond colour and type (the new interface, NEXT.md step 9): five more groups read from what the stylesheets write, and
// the site's shared button; today's nine groups and their counts are as they were
describe('five more groups, from the site\'s CSS', () => {
  const MORE = [{ path: 'styles/styles.css', css: `body { font-weight: 400; line-height: 1.6; }
h1 { font-weight: 700; line-height: 1.1; letter-spacing: -0.02em; } h2 { font-weight: bold; line-height: 1.1; } h3 { font-weight: var(--heavy); line-height: normal; letter-spacing: normal; }
.eyebrow { letter-spacing: 0.08em; font-weight: 600; } .grid { gap: 24px; } .row { column-gap: 16px; row-gap: 0; } .pair { gap: 8px 16px; } .odd { gap: calc(1rem + 2px); line-height: calc(1em + 4px); }
a.button, button.button { background-color: #0c6cce; padding: 12px 24px; } a.button.secondary { background-color: transparent; } a.button.quiet { border: 0; }
@media (width >= 900px) { h1 { font-weight: 700; } .grid { gap: 32px; } }
@media (min-width: 600px) { .grid { gap: 24px; } }
@media (600px <= width < 1200px) { .row { column-gap: 16px; } }
@media (prefers-reduced-motion: reduce) { .grid { gap: 24px; } }` }];
  const pick = (xs) => xs.map((x) => `${x.value} ×${x.uses}`);
  test('the weights, line heights, letter spacing, gaps and breakpoints, each with how often it is written; the buttons', () => {
    const f = foundationOf({ pack: null, site: siteCssOf(MORE), inv: inventoryOf(MORE) });
    assert.deepEqual(pick(f.weights), ['400 ×1', '600 ×1', '700 ×3'], 'by their number, lightest first: bold and 700 are one weight; a weight that is a token is not a value of its own');
    assert.deepEqual(pick(f.lineHeights), ['1.1 ×2', '1.6 ×1'], 'most used first; normal and a calculation are no value to show');
    assert.deepEqual(pick(f.letterSpacing), ['-0.02em ×1', '0.08em ×1']); assert.deepEqual(pick(f.gaps), ['24px ×3', '16px ×2', '8px 16px ×1', '32px ×1'], 'most used first, then as written; a gap of 0 is none');
    assert.deepEqual(pick(f.breakpoints), ['600px ×2', '900px ×2', '1200px ×1'], 'the widths the media queries name, narrowest first; a range names both its ends; a query that names no width is none');
    assert.deepEqual(f.buttons, { selector: 'a.button', kinds: ['secondary', 'quiet'] });
    for (const g of [f.weights, f.lineHeights, f.letterSpacing, f.gaps, f.breakpoints]) for (const x of g) { assert.deepEqual([x.name, x.from], ['', 'css']); assert.equal(/^[\w .%-]+$/.test(x.value), true, 'a value is of a plain shape'); }
    assert.equal(f.counts.drawn, Object.values({ a: f.colours, b: f.families, c: f.sizes, d: f.radii, e: f.spacing, f: f.measures, g: f.shadows, h: f.borders, i: f.others }).flat().length, 'the counts count the nine groups, as before'); });
  test('each is empty when the inventory has none, and the buttons are null; eight at most; the missing and broken sentences do not change', () => {
    const none = foundationOf({ pack: PACK() }); assert.deepEqual([none.weights, none.lineHeights, none.letterSpacing, none.gaps, none.breakpoints, none.buttons], [[], [], [], [], [], null]);
    const with5 = foundationOf({ pack: PACK(), site: SITE(), inv: INV() }); assert.deepEqual([with5.weights, with5.lineHeights, with5.letterSpacing, with5.gaps, with5.breakpoints], [[], [], [], [], []], 'a site whose CSS writes none of them');
    assert.deepEqual(with5.buttons, { selector: 'a.button', kinds: [] }); assert.deepEqual(with5.missing, ['No type scale in the tokens: 4 read from the CSS', 'No corner radii in the tokens: 2 read from the CSS', '3 tokens have no type and are read by their value']); assert.deepEqual([with5.counts.fromCss, with5.counts.drawn], [10, 20]);
    const many = inventoryOf([{ path: 'styles/styles.css', css: Array.from({ length: 12 }, (_, i) => `.g${i} { gap: ${i + 1}px; line-height: ${i + 10}px; }`).join('\n') }]); const m = foundationOf({ inv: many }); assert.deepEqual([m.gaps.length, m.lineHeights.length], [8, 8]);
    assert.deepEqual(Object.keys(foundationOf({}).counts), ['tokens', 'drawn', 'fromTokens', 'fromCss', 'untyped', 'missing', 'broken']); });
});
