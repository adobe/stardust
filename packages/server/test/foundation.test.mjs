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
    assert.deepEqual(f.contrast.map(({ fgOf, bgOf, ...c }) => c), [{ pair: 'text on the background', fg: '#101820', bg: '#ffffff', ratio: 17.89, ok: true }, { pair: 'link on the background', fg: '#0c6cce', bg: '#ffffff', ratio: 5.18, ok: true }, { pair: 'button text on the accent', fg: '#ffffff', bg: '#0c6cce', ratio: 5.18, ok: true }]);
    assert.deepEqual(f.missing, ['No type scale in the tokens: 4 read from the CSS', 'No corner radii in the tokens: 2 read from the CSS', '3 tokens have no type and are read by their value']); assert.equal(f.counts.fromCss, 10); assert.equal(f.counts.drawn, 20); });
  test('where a pair\'s colours are written: the rules that give them, and the token when nothing else uses it; the body\'s colour is the body\'s, not that of a property with "text" in its name', () => {
    const inv = inventoryOf([{ path: 'styles/styles.css', css: 'body { color: var(--ink); background-color: var(--paper); } a { color: var(--sea); } .note { color: var(--text-muted); } .band h2 { color: var(--paper); } a.button:any-link, button.button { color: var(--paper); background-color: var(--sea); } a.button.primary { color: var(--paper); } a.button.secondary { color: var(--sea); background-color: transparent; }' }]);
    const f = foundationOf({ pack: null, site: { vars: { '--ink': '#101820', '--paper': '#ffffff', '--sea': '#0c6cce', '--text-muted': '#666666' } }, inv }); const [text, , button] = f.contrast;
    assert.equal(text.fg, '#101820'); assert.deepEqual([text.fgOf.css, text.fgOf.n, text.fgOf.rules[0].selector], ['--ink', 1, 'body']); assert.equal(f.colours.find((c) => c.name === 'text-muted').role, '');
    assert.deepEqual(button.fgOf.rules.map((r) => r.selector), ['a.button:any-link, button.button', 'a.button.primary'], 'every button that has it, not the second kind'); assert.equal(button.fgOf.shared, 2, 'other places share it'); assert.equal(button.fgOf.path, undefined);
    const own = foundationOf({ pack: parsePack(new Map(Object.entries({ 'tokens/tokens.json': JSON.stringify({ color: { $type: 'color', ink: { $value: '#101820' }, paper: { $value: '#ffffff' }, sea: { $value: '#0c6cce' } } }) })), ''), inv: inv.map((e) => ({ ...e, value: e.value.replace('var(--', 'var(--color-') })) });
    const after = foundationOf({ pack: parsePack(new Map(Object.entries({ 'tokens/tokens.json': JSON.stringify({ color: { $type: 'color', 'on-button': { $value: '#ffd9f5' }, 'button-text': { $value: '#ffd9f5' } } }) })), ''), site: { vars: { '--ink': '#101820', '--paper': '#ffffff', '--sea': '#0c6cce' } }, inv }); assert.equal(after.contrast[0].fg, '#101820', 'a token for a button is not the text of the pages');
    assert.equal(own.contrast[0].fgOf.path, 'color.ink', 'used by nothing else: the token itself'); assert.equal(own.contrast[2].fgOf.path, undefined); });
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
