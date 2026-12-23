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
// The redesign project's draft design system (draft.mjs): a copy of the site's design/ in Stardust's store, shared by everyone signed in on
// the site; what is agreed written into the system itself (a token, a rule, a section, a contract, a stylesheet), each change a version that
// can be brought back; alternatives as sibling drafts; the CSS it drives.
import { test, describe } from 'node:test';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import { createHandler } from '../src/handlers.mjs';
import { newDraft, applyChange, changeDraft, restoreDraft, draftCss, draftCounts, EMPTY, sweepDrafts, dropDraftsLike, draftStore, SAYS, SYSTEM_ASK, ASK_DIRECTIONS, directionsOf, askContent, designName } from '../src/draft.mjs';
import { inventoryOf } from '../src/design-inventory.mjs';
import { sayOn, sayText } from '../src/handlers.mjs';
import { makeCtx, post, quiet } from './helpers.mjs';
import { nodeDb } from '../src/db-node.mjs';
import { FILE_MAX } from '../src/draft.mjs';

const TOKENS = { color: { $type: 'color', ink: { $value: '#111111' }, brand: { $value: '#c00000', $extensions: { 'com.stardust': { cssName: '--brand-red' } } } }, radius: { $type: 'dimension', card: { $value: '4px' } } };
const FILES = { 'DESIGN.md': "---\nname: \"Acme\"\n---\n# Acme\n\n## Colors\n\nInk and red.\n\n## Do's and Don'ts\n\n- Do keep red for actions.\n", 'tokens/tokens.json': JSON.stringify(TOKENS), 'components/cards.json': JSON.stringify({ name: 'cards', title: 'Cards' }) };

describe('a draft design system', () => {
  test('a copy of the site\'s design/, its first version; an empty one to start from nothing', async () => {
    const d = await newDraft({ site: 'acme/web', name: '  Warmer\n and calmer ', files: FILES, base: { sha: 'abc', from: 'site' }, by: 'Ana' });
    assert.match(d.id, /^ds_/); assert.equal(d.name, 'Warmer and calmer'); assert.equal(d.version, 1); assert.equal(d.versions[0].note, 'started from the site\'s design system'); assert.deepEqual(Object.keys(d.files).sort(), ['DESIGN.md', 'components/cards.json', 'tokens/tokens.json']);
    assert.deepEqual(draftCounts(d), { tokens: 3, contracts: 1, files: 3, css: 0 }); assert.equal((await newDraft({ site: 's', name: '', files: null, base: { from: 'empty' } })).files['DESIGN.md'], EMPTY['DESIGN.md']);
  });
  test('what is agreed, written into the system: a token, a rule, a section, a contract, a stylesheet', () => {
    const f = { ...FILES }; const css = {};
    assert.equal(applyChange(f, css, { token: 'color.brand', value: '#a30000' }).said, 'the token color.brand is #a30000'); assert.equal(JSON.parse(f['tokens/tokens.json']).color.brand.$value, '#a30000');
    assert.match(applyChange(f, css, { token: 'color.accent', value: '#ffcc00' }).error, /no token color\.accent/); assert.ok(!applyChange(f, css, { token: 'color.accent', value: '#ffcc00', type: 'color' }).error);
    assert.match(applyChange(f, css, { token: 'color.ink', value: 'red; background: url(x)' }).error, /one plain value/);
    applyChange(f, css, { rule: 'Cards are flat: no shadows' }); assert.match(f['DESIGN.md'], /### Agreed in Stardust Live\n\n- Cards are flat: no shadows \(\d{4}-\d\d-\d\d\)/);
    applyChange(f, css, { section: 'Colors', text: 'Warm ink, a deeper red.' }); assert.match(f['DESIGN.md'], /## Colors\n\nWarm ink, a deeper red\.\n\n## Do's and Don'ts/); assert.doesNotMatch(f['DESIGN.md'], /Ink and red/);
    applyChange(f, css, { section: 'Elevation & Depth', text: 'Flat.' }); assert.match(f['DESIGN.md'], /## Elevation & Depth\n\nFlat\.\n$/);
    applyChange(f, css, { contract: 'cards', set: { description: 'Flat cards over photos' } }); assert.deepEqual(JSON.parse(f['components/cards.json']), { name: 'cards', title: 'Cards', description: 'Flat cards over photos' });
    assert.match(applyChange(f, css, { contract: 'cards', set: { js: 'x' } }).error, /sets some of/);
    assert.equal(applyChange(f, css, { css: 'blocks/cards/cards.css', text: '.cards > ul > li { box-shadow: none; }' }).said, 'blocks/cards/cards.css');
    assert.match(applyChange(f, css, { css: 'blocks/cards/cards.css', text: '.x { background: url(javascript:alert(1)) }' }).error, /runs or loads/); assert.match(applyChange(f, css, { css: 'scripts/x.js', text: 'a' }).error, /stylesheet/);
    assert.equal(applyChange(f, css, { css: 'blocks/cards/cards.css', text: '' }).said, 'blocks/cards/cards.css taken out'); assert.deepEqual(css, {});
  });
  test('changes together as one version, all or none; a version brought back; the CSS it drives', async () => {
    const d = await newDraft({ site: 'acme/web', name: 'Warmer', files: FILES, by: 'Ana' });
    assert.match((await changeDraft(d, [{ token: 'color.brand', value: '#a30000' }, { token: 'nope.x', value: '1' }], { by: 'Ben' })).error, /no token nope\.x/);
    const r = await changeDraft(d, [{ token: 'color.brand', value: '#a30000' }, { css: 'styles/styles.css', text: 'h1 { letter-spacing: -0.01em; }' }], { by: 'Ben', note: 'a deeper red' });
    assert.deepEqual([r.draft.version, r.draft.by, r.draft.versions.at(-1).note], [2, 'Ben', 'a deeper red']); assert.equal(JSON.parse(d.files['tokens/tokens.json']).color.brand.$value, '#c00000', 'the draft before is untouched');
    const css = draftCss(r.draft); assert.match(css, /:root \{\n {2}--color-ink: #111111;\n {2}--brand-red: #a30000;\n {2}--radius-card: 4px;\n\}/); assert.match(css, /\/\* styles\/styles\.css \*\/\nh1 \{ letter-spacing: -0\.01em; \}/);
    const back = restoreDraft(r.draft, 1, { by: 'Ana' }).draft; assert.deepEqual([back.version, back.versions.at(-1).note], [3, 'version 1 brought back']); assert.equal(JSON.parse(back.files['tokens/tokens.json']).color.brand.$value, '#c00000'); assert.deepEqual(back.css, {});
    assert.match(restoreDraft(r.draft, 9).error, /No such version/);
  });
});

describe('the drafts, through the API: shared by everyone signed in on the site', () => {
  const PEOPLE = { ana: { email: 'ana@example.com', name: 'Ana', userId: 'U_ANA', via: 'session' }, ben: { email: 'ben@example.com', name: 'Ben', userId: 'U_BEN', via: 'session' } };
  const signedIn = createHandler({ auth: { config: { required: true, signIn: null }, user: async (ctx, req) => PEOPLE[req.body?.who] || { via: 'anonymous' } } });
  const URL = 'https://main--web--acme.aem.page/about'; const as = (ctx, who, route, body = {}) => signedIn({ method: 'POST', route, body: { url: URL, who, space: `sp_${who}1`, ...body }, query: {} }, ctx);
  test('started from the site\'s design system, changed by another person, an alternative beside it, versions, removed', async () => {
    const ctx = makeCtx({}); assert.equal((await as(ctx, 'ana', 'design/upload', { files: FILES })).status, 200);
    const a = (await as(ctx, 'ana', 'design/draft/new', { name: 'Warmer' })).body; assert.equal(a.draft.base.from, 'site'); assert.equal(a.draft.by, 'Ana'); assert.match(a.cssText, /--brand-red: #c00000/);
    // Ben, signed in on the same site from another browser, sees it and changes it (anyone signed in may change a draft)
    const ben = (await as(ctx, 'ben', 'design/drafts', { url: 'https://other--web--acme.aem.live/' })).body; assert.deepEqual(ben.drafts.map((x) => x.name), ['Warmer']);
    const c = (await as(ctx, 'ben', 'design/draft/change', { id: a.draft.id, changes: [{ token: 'color.brand', value: '#a30000' }, { rule: 'Cards are flat' }] })).body;
    assert.deepEqual([c.draft.version, c.draft.by, c.said], [2, 'Ben', ['the token color.brand is #a30000', 'a rule: Cards are flat']]); assert.match(c.files['DESIGN.md'], /- Cards are flat/);
    // an alternative: a sibling draft, a copy of this one, changed on its own
    const alt = (await as(ctx, 'ana', 'design/draft/new', { name: 'Cooler', from: a.draft.id })).body; assert.equal(alt.draft.from, a.draft.id); assert.match(alt.cssText, /--brand-red: #a30000/);
    await as(ctx, 'ana', 'design/draft/change', { id: alt.draft.id, changes: [{ token: 'color.brand', value: '#0050a0' }] });
    assert.match((await as(ctx, 'ben', 'design/draft', { id: a.draft.id })).body.cssText, /--brand-red: #a30000/, 'the first stays as it was');
    // versions, newest first; one brought back
    const v = (await as(ctx, 'ana', 'design/draft', { id: a.draft.id })).body.versions; assert.deepEqual(v.map((x) => [x.n, x.by]), [[2, 'Ben'], [1, 'Ana']]);
    assert.match((await as(ctx, 'ana', 'design/draft/restore', { id: a.draft.id, version: 1 })).body.cssText, /--brand-red: #c00000/);
    assert.equal((await as(ctx, 'ana', 'design/draft/rename', { id: a.draft.id, name: 'Warmer, deeper' })).body.draft.name, 'Warmer, deeper');
    assert.equal((await as(ctx, 'ana', 'design/draft/change', { id: a.draft.id, changes: [{ token: 'x', value: 'y' }] })).status, 400);
    assert.deepEqual((await as(ctx, 'ben', 'design/draft/remove', { id: alt.draft.id })).body.drafts.map((x) => x.name), ['Warmer, deeper']);
    assert.equal((await as(ctx, 'ana', 'design/draft', { id: alt.draft.id })).status, 404);
  });
  test('in the memory database: the same, a version a row, files stored once by their content', async () => {
    const ctx = { ...makeCtx({}), db: nodeDb(':memory:') }; await as(ctx, 'ana', 'design/upload', { files: FILES });
    const a = (await as(ctx, 'ana', 'design/draft/new', { name: 'Warmer' })).body; assert.equal(a.draft.version, 1);
    await as(ctx, 'ben', 'design/draft/change', { id: a.draft.id, changes: [{ token: 'color.brand', value: '#a30000' }] });
    const count = async (t) => (await ctx.db.prepare(`SELECT COUNT(*) AS n FROM ${t}`).first()).n;
    assert.equal(await count('draft_versions'), 2); assert.equal(await count('draft_blobs'), 4, 'three files, then only tokens.json again');
    const d = (await as(ctx, 'ben', 'design/draft', { id: a.draft.id })).body; assert.deepEqual([d.draft.version, d.draft.by], [2, 'Ben']); assert.match(d.cssText, /--brand-red: #a30000/);
    assert.match((await as(ctx, 'ana', 'design/draft/restore', { id: a.draft.id, version: 1 })).body.cssText, /--brand-red: #c00000/);
    assert.deepEqual((await as(ctx, 'ana', 'design/drafts')).body.drafts.map((x) => [x.name, x.version]), [['Warmer', 3]]);
    const alt = (await as(ctx, 'ana', 'design/draft/new', { name: 'Cooler', from: a.draft.id })).body; assert.equal(alt.draft.from, a.draft.id);
    await as(ctx, 'ana', 'design/draft/rename', { id: alt.draft.id, name: 'Cooler still' }); assert.deepEqual((await as(ctx, 'ben', 'design/drafts')).body.drafts.map((x) => x.name), ['Warmer', 'Cooler still']);
    await as(ctx, 'ben', 'design/draft/remove', { id: alt.draft.id }); assert.equal((await as(ctx, 'ana', 'design/draft', { id: alt.draft.id })).status, 404);
    assert.equal((await as(ctx, 'ana', 'design/draft/change', { id: a.draft.id, changes: [{ css: 'styles/big.css', text: `.x{color:red}${' '.repeat(FILE_MAX)}` }] })).status, 400, 'a file too large for a row');
  });
  test('two changes at once both kept: the second made again on the first (no lost writes)', async () => {
    const ctx = { ...makeCtx({}), db: nodeDb(':memory:') }; await as(ctx, 'ana', 'design/upload', { files: FILES }); const id = (await as(ctx, 'ana', 'design/draft/new', { name: 'Warmer' })).body.draft.id;
    const [x, y] = await Promise.all([as(ctx, 'ana', 'design/draft/change', { id, changes: [{ token: 'color.brand', value: '#a30000' }] }), as(ctx, 'ben', 'design/draft/change', { id, changes: [{ token: 'radius.card', value: '12px' }] })]);
    assert.deepEqual([x.status, y.status], [200, 200]); assert.deepEqual([x.body.draft.version, y.body.draft.version].sort(), [2, 3]);
    const css = (await as(ctx, 'ana', 'design/draft', { id })).body.cssText; assert.match(css, /--brand-red: #a30000/); assert.match(css, /--radius-card: 12px/);
  });
  test('a site with no design system Stardust can read: asked first, then started from nothing; not on an Edge Delivery site: refused', async () => {
    const ctx = makeCtx({}); const r = (await as(ctx, 'ana', 'design/draft/new', { name: 'First' })).body; assert.equal(r.need, 'empty');
    const e = (await as(ctx, 'ana', 'design/draft/new', { name: 'First', empty: true })).body; assert.equal(e.draft.base.from, 'empty'); assert.match(e.files['DESIGN.md'], /## Do's and Don'ts/);
    assert.equal((await as(ctx, 'ana', 'design/drafts', { url: 'https://www.example.com/' })).status, 400);
  });
});

// What a design-system request did, kept with its version (the new interface's card of a change to the design system: NEXT.md, step 10)
describe('a token\'s value before', () => {
  test('changeDraft answers each token set, with the value it had and the one it has; null before for a new token; said word for word as before', async () => {
    const d = await newDraft({ site: 'acme/web', name: 'Warmer', files: FILES, by: 'Ana' });
    const r = await changeDraft(d, [{ token: 'color.brand', value: '#a30000' }, { rule: 'Cards are flat' }, { token: 'color.deep', value: '#700000', type: 'color' }], { by: 'Ben' });
    assert.deepEqual(r.values, [{ token: 'color.brand', name: 'brand', from: '#c00000', to: '#a30000' }, { token: 'color.deep', name: 'deep', from: null, to: '#700000' }]);
    assert.deepEqual(r.said, ['the token color.brand is #a30000', 'a rule: Cards are flat', 'the token color.deep is #700000']);
    assert.deepEqual(applyChange({ ...FILES }, {}, { token: 'color.brand', value: '#a30000' }), { said: 'the token color.brand is #a30000', value: { token: 'color.brand', name: 'brand', from: '#c00000', to: '#a30000' } });
    assert.equal('value' in applyChange({ ...FILES }, {}, { rule: 'Cards are flat' }), false, 'only a token has a value before and after');
    const twice = await changeDraft(d, [{ token: 'radius.card', value: '8px' }, { token: 'radius.card', value: '12px' }]); assert.deepEqual(twice.values, [{ token: 'radius.card', name: 'card', from: '4px', to: '12px' }], 'a token set twice in one request: once, from where it started to where it ended');
    const odd = { ...FILES, 'tokens/tokens.json': JSON.stringify({ color: { brand: { $value: '<b>red</b>\u202e' }, pair: { $value: { a: 1 } } } }) };
    assert.deepEqual(applyChange(odd, {}, { token: 'color.brand', value: '#a30000' }).value.from, 'b red /b', 'what a card draws is one plain line'); assert.equal(applyChange(odd, {}, { token: 'color.pair', value: '1' }).value.from, '1', 'an object is said by its parts, never as JSON (the test below)');
    const many = await changeDraft(d, Array.from({ length: 14 }, (_, i) => ({ token: `scale.s${i}`, value: `${i}px`, type: 'dimension' }))); assert.equal(many.values.length, 12, '12 at most'); assert.equal(many.said.length, 14); });
  // a token whose value is an object (the newer form of design tokens: a colour with its colour space and its hex, a size with its
  // unit, a shadow or a type style in parts) is said as a value a person reads, the way the tokens' reader gives it: never its record
  test('a token whose value is an object: its hex, its number and unit, its parts in a row; never JSON', async () => {
    const tokens = { color: { $type: 'color', plum: { $value: { colorSpace: 'srgb', components: [0.38, 0.07, 0.42], alpha: 1, hex: '#61126b' } }, bare: { $value: { colorSpace: 'srgb', components: [0.38, 0.07, 0.42] } }, ink: { $value: '{color.plum}' } },
      space: { gap: { $type: 'dimension', $value: { value: 1.5, unit: 'rem' } } }, font: { body: { $type: 'fontFamily', $value: ['Source Sans', 'sans-serif'] } },
      shadow: { card: { $type: 'shadow', $value: { color: { colorSpace: 'srgb', hex: '#00000033' }, offsetX: { value: 0, unit: 'px' }, offsetY: { value: 4, unit: 'px' }, blur: '12px', spread: null } } },
      type: { title: { $type: 'typography', $value: { fontFamily: ['Source Serif', 'serif'], fontSize: '32px', fontWeight: 700, lineHeight: 1.2 } } },
      odd: { hex: { $value: { hex: { a: 1 } } }, deep: { $value: { a: { b: { c: { d: { e: { f: 1 } } } } } } }, none: { $value: {} }, mark: { $value: { note: '<b>x</b>\u202e', list: [{ k: 'v' }] } } } };
    const files = () => ({ ...FILES, 'tokens/tokens.json': JSON.stringify(tokens) }); const from = (token) => applyChange(files(), {}, { token, value: '#0a7d5a' }).value.from;
    assert.equal(from('color.plum'), '#61126b'); assert.equal(from('space.gap'), '1.5rem'); assert.equal(from('font.body'), 'Source Sans, sans-serif');
    assert.equal(from('shadow.card'), '#00000033 0px 4px 12px'); assert.equal(from('type.title'), 'Source Serif, serif 32px 700 1.2'); assert.equal(from('color.bare'), 'srgb 0.38, 0.07, 0.42');
    // (a value that is plain already is said as it was: a reference stays the reference written)
    assert.equal(from('color.ink'), '{color.plum}');
    for (const t of ['color.plum', 'color.bare', 'space.gap', 'font.body', 'shadow.card', 'type.title', 'odd.hex', 'odd.deep', 'odd.none', 'odd.mark']) { const v = from(t); assert.equal(typeof v, 'string', t); assert.doesNotMatch(v, /[{}"<>\u202e]|\[object/, `${t}: ${v}`); assert.ok(v.length <= 120, t); }
    assert.deepEqual(['odd.hex', 'odd.deep', 'odd.none', 'odd.mark'].map(from), ['1', '…', '', 'b x /b v'], 'a value no form fits is still one plain line, cut where it nests too deep');
    // the card's line, whole: what the change says and what the request's say keeps
    const d = await newDraft({ site: 'acme/web', name: 'Greener', files: files(), by: 'Ana' }); const r = await changeDraft(d, [{ token: 'color.plum', value: '#0a7d5a' }], { by: 'Ana' });
    assert.deepEqual(r.values, [{ token: 'color.plum', name: 'plum', from: '#61126b', to: '#0a7d5a' }]);
    // what the CSS is given of such a value is what it was (the reader's own answer, which the line now shares)
    const { cssValueOf, tokensOf } = await import('../src/design-pack.mjs'); assert.equal(cssValueOf({ a: 1 }), '{"a":1}'); assert.equal(cssValueOf([{ a: 1 }, '2px', ['x', { b: 2 }]]), '{"a":1}, 2px, x, {"b":2}');
    assert.equal(tokensOf(tokens).find((t) => t.path === 'shadow.card').value, JSON.stringify(tokens.shadow.card.$value)); assert.equal(tokensOf(tokens).find((t) => t.path === 'color.plum').value, '#61126b'); });
});

describe('the answer kept with its version (design/draft/says)', () => {
  const STYLES = ':root { --shadow-card: 0 2px 4px #0003; }\nbody { color: #111; }'; const CARDS = '.cards .card { box-shadow: 0 2px 4px #0003; border-radius: 4px; }\n.cards .card.lift { box-shadow: 0 4px 8px #0004; }\n.cards .title { font-weight: 700; }';
  const DS = { 'DESIGN.md': '# Flat\n\n## Colors\n\nInk.\n', 'tokens/tokens.json': JSON.stringify({ shadow: { card: { $type: 'shadow', $value: '0 2px 4px #0003' } }, color: { $type: 'color', brand: { $value: '#e1163c' } } }) };
  const url = 'https://main--says--acme.aem.page/'; const files = { '/': '<link rel="stylesheet" href="/styles/styles.css">', '/styles/styles.css': STYLES, '/blocks/cards/cards.css': CARDS };
  const serve = async (u) => { const x = new URL(String(u)); return x.hostname === 'main--says--acme.aem.page' && x.pathname in files ? new Response(files[x.pathname]) : new Response('', { status: 404 }); };
  const inv = inventoryOf([{ path: 'styles/styles.css', css: STYLES }, { path: 'blocks/cards/cards.css', css: CARDS }]); const card = inv.find((e) => e.selector === '.cards .card' && e.prop === 'box-shadow').at; const lift = inv.find((e) => e.selector === '.cards .card.lift').at;
  const MAP = { at: new Date().toISOString(), usage: { cards: { total: 2 } }, where: { cards: ['/', '/a'] }, content: [{ path: '/', title: 'Home' }, { path: '/a', title: 'A' }, { path: '/b', title: 'B' }], pages: 3 };
  // the same flow with the store's keys and with the memory database
  const flow = async (ctx) => { const real = globalThis.fetch; globalThis.fetch = serve;
    try { await quiet(async () => { await post(ctx, 'design/upload', { url, files: DS }); const id = (await post(ctx, 'design/draft/new', { url, name: 'Flat' })).body.draft.id; const says = async () => (await post(ctx, 'design/draft/says', { url, id })).body.says;
      assert.deepEqual(await says(), [], 'a draft as started has none: version 1 gives no card');
      // a request, asked at a colour: one say for the version it made
      const a = (await post(ctx, 'design/draft/ask', { url, id, text: '  a deeper\nred, and flat cards ', on: { group: 'colours', name: 'Red <b>', path: 'color.brand', css: '--color-brand', more: 'x' } })).body;
      assert.deepEqual([a.changed, a.n, a.draft.version], [true, 2, 2]); assert.deepEqual(a.values, [{ token: 'color.brand', name: 'brand', from: '#e1163c', to: '#c8102e' }]);
      let all = await says(); assert.equal(all.length, 1); const s = all[0];
      assert.deepEqual([s.n, s.by, s.text, s.on, s.values, s.hand, s.after], [2, 'someone', 'a deeper red, and flat cards', { group: 'colours', name: 'Red', path: 'color.brand', css: '--color-brand' }, a.values, undefined, undefined]);
      assert.equal(s.say, a.say); assert.equal(s.say, "A deeper red. Of the 2 declarations of the site's CSS it touches: 1 rule overridden in 1 stylesheet, 1 left as written."); assert.deepEqual(s.said, a.said); assert.deepEqual(s.counts, a.counts); assert.equal(typeof s.at, 'string');
      assert.equal('drawn' in s || 'reach' in s, false, 'nothing is measured yet');
      // the measure comes back: a rule drew no change, so round 1 changes the draft again: a say of its own, after the request's
      const m1 = { frames: 3, changed: 4, targets: [{ at: card, matched: 2, changed: 0 }], elsewhere: { n: 4, by: [] }, reach: { types: ['Home'], pages: 1, whole: true, blocks: ['cards'], notDrawn: 0 } };
      const f = (await post(ctx, 'design/draft/ask', { url, id, text: 'a deeper red, and flat cards', checked: m1, round: 1, n: 2 })).body; assert.deepEqual([f.changed, f.n, f.draft.version], [true, 3, 3]);
      all = await says(); assert.deepEqual(all.map((x) => [x.n, x.after]), [[2, undefined], [3, 2]]); assert.deepEqual([all[1].say, all[1].text, all[1].said.length], ['The lifted cards too.', 'a deeper red, and flat cards', 1]); assert.equal('drawn' in all[0], false, 'the numbers wait for the last answer');
      // the last answer: the numbers, their sentence and the reach join the request's say (not the round's)
      const m2 = { frames: 3, changed: 6, targets: [{ at: card, matched: 2, changed: 2 }, { at: lift, matched: 2, changed: 2 }], elsewhere: { n: 2, by: [] },
        reach: { types: ['Home', 'A', '<i>Other</i>', 7], pages: 999, whole: true, blocks: ['cards', 'Not A Block', 'cards'], notDrawn: '2', extra: 'x' } };
      const last = (await post(ctx, 'design/draft/ask', { url, id, text: 'a deeper red, and flat cards', checked: m2, round: 2, n: 2 })).body; assert.deepEqual([last.final, last.changed, last.draft.version], [true, false, 3]);
      all = await says(); assert.equal(all.length, 2); assert.deepEqual(all[0].drawn, { frames: 3, changed: 6, rules: 2, missed: 0, left: 0, elsewhere: 2 }); assert.equal(all[0].drawnSays, last.say); assert.equal('drawn' in all[1], false);
      assert.deepEqual(all[0].reach, { types: ['Home', 'A', 'Other', '7'], blocks: ['cards'], notDrawn: 2, pages: 2, whole: false }, 'the names clipped; the pages counted here from the page types reached; whole is the server\'s word, never the board\'s');
      assert.deepEqual([all[0].text, all[0].values, all[0].say], [s.text, s.values, s.say], 'merged into it: what the answer kept stays');
      // sent with the round's own version, or with none: the request's say all the same
      await post(ctx, 'design/draft/ask', { url, id, text: 'a deeper red, and flat cards', checked: { ...m2, changed: 7 }, round: 2, n: 3 }); assert.equal((await says())[0].drawn.changed, 7);
      await post(ctx, 'design/draft/ask', { url, id, text: 'a deeper red, and flat cards', checked: { ...m2, changed: 8 }, round: 2 }); all = await says(); assert.deepEqual([all[0].drawn.changed, all.length, 'drawn' in all[1]], [8, 2, false]);
      // a value set by hand: hand, no words of Stardust's
      const h = (await post(ctx, 'design/draft/change', { url, id, changes: [{ token: 'color.brand', value: '#b00020' }], note: '#b00020', on: { group: 'colours', name: 'Red' } })).body; assert.deepEqual([h.n, h.values], [4, [{ token: 'color.brand', name: 'brand', from: '#c8102e', to: '#b00020' }]]);
      all = await says(); assert.deepEqual(all.map((x) => x.n), [2, 3, 4]); assert.deepEqual([all[2].hand, all[2].say, all[2].text, all[2].on, all[2].values], [true, '', '#b00020', { group: 'colours', name: 'Red' }, h.values]);
      // a question changes nothing and keeps nothing; a version brought back has no say
      const q = (await post(ctx, 'design/draft/ask', { url, id, text: 'which red?' })).body; assert.deepEqual([q.changed, 'n' in q], [false, false]); await post(ctx, 'design/draft/restore', { url, id, version: 1 }); assert.deepEqual((await says()).map((x) => x.n), [2, 3, 4]);
      // refusals, as the other draft routes; no file of the draft is read for it
      assert.equal((await post(ctx, 'design/draft/says', { url, id: 'ds_nosuchdraft' })).status, 404); assert.equal((await post(ctx, 'design/draft/says', { url, id: 'site' })).status, 404); assert.equal((await post(ctx, 'design/draft/says', { url: 'https://www.example.com/', id })).status, 400);
      // removed: no say is left
      await post(ctx, 'design/draft/remove', { url, id }); assert.equal((await post(ctx, 'design/draft/says', { url, id })).status, 404); assert.deepEqual(await draftStore(ctx).says('acme/says', id), []); });
    } finally { globalThis.fetch = real; } };
  const model = () => { const answers = [{ needs: [{ property: 'shadow', where: 'cards' }] }, { say: 'A deeper red.', changes: [{ token: 'color.brand', value: '#c8102e' }], overrides: [{ at: card, set: { 'box-shadow': 'none' } }] }, { say: 'The lifted cards too.', overrides: [{ at: lift, set: { 'box-shadow': 'none' } }] }, { say: 'The buttons\' red, or the links\'?', changes: [] }];
    return { messages: { async create() { return { content: [{ type: 'text', text: JSON.stringify(answers.shift()) }] }; } } }; };
  test('with the store\'s keys: the request, what it was asked at, the answer, the values, the counts; then the measure, its sentence and the reach merged in; a round after drawing; by hand; removed', async () => {
    const ctx = makeCtx({ llm: model(), seed: { 'blockusage2:acme/says': MAP } }); await flow(ctx); });
  test('in the memory database: the same, one row a version; a draft swept, or a person\'s drafts dropped, leaves no say', async () => {
    const ctx = { ...makeCtx({ llm: model(), seed: { 'blockusage2:acme/says': MAP } }), db: nodeDb(':memory:') }; await flow(ctx); const count = async () => (await ctx.db.prepare('SELECT COUNT(*) AS n FROM draft_says').first()).n; assert.equal(await count(), 0, 'removed with its draft');
    const real = globalThis.fetch; globalThis.fetch = serve; try { await quiet(async () => { const mk = async (name) => { const id = (await post(ctx, 'design/draft/new', { url, name })).body.draft.id; await post(ctx, 'design/draft/change', { url, id, changes: [{ token: 'color.brand', value: '#000000' }] }); return id; };
      await mk('One'); assert.equal(await count(), 1); assert.ok(await sweepDrafts(ctx.db, 'acme/says', new Date(Date.now() + 60e3).toISOString()) > 0); assert.equal(await count(), 0, 'swept with its draft');
      await mk('Two'); assert.equal(await count(), 1); await dropDraftsLike(ctx.db, 'acme/%'); assert.equal(await count(), 0, 'dropped with its draft'); }); } finally { globalThis.fetch = real; } });
  // (the review of 10a. Must fix: where none of the names sent was a page type here, the board's own number of pages was kept, and whole
  // was the map's whatever was sent. Should fix: a type cut at 200 pages was still whole; the measure's sentence was kept with markup)
  const REACH = 'main--reach--acme.aem.page'; const reachUrl = `https://${REACH}/`; const reachPaths = ['/', '/a', '/b', '/news/x', '/news/y'];
  const reachPage = (p) => (p.startsWith('/news') ? '<div><h1>News</h1><div class="quote"><div><div>x</div></div></div></div>' : `<div><h1>Page</h1><div class="cards"><div><div>x</div></div></div>${p === '/' ? '<div class="hero"><div><div>x</div></div></div>' : ''}</div>`);
  const reachSite = async (u) => { const x = new URL(String(u)); if (x.hostname !== REACH) return new Response('', { status: 404 }); if (x.pathname === '/query-index.json') return new Response(JSON.stringify({ data: reachPaths.map((path) => ({ path, title: '' })) }));
    if (/^\/(nav|footer)\.plain\.html$/.test(x.pathname)) return new Response('<div><a href="/">Home</a> <a href="/news/x">News</a></div>');
    const m = /^(\/.*)\.plain\.html$/.exec(x.pathname); const path = m ? (m[1] === '/index' ? '/' : m[1]) : ''; return reachPaths.includes(path) ? new Response(reachPage(path)) : x.pathname in files ? new Response(files[x.pathname]) : new Response('', { status: 404 }); };
  // a draft of a site whose map is whole, written as a route writes it (site/read with keep: the server's own read of the site's index,
  // its pages, its navigation and its footer),
  // and a say to measure (a value set by hand: no model call)
  const reachSetup = async () => { const ctx = makeCtx({ llm: { messages: { async create() { throw new Error('no model call is made for a measure'); } } } });
    assert.deepEqual((await post(ctx, 'site/read', { url: reachUrl, keep: true })).body, { have: true, pages: 5 }); const site = (await post(ctx, 'design/site', { url: reachUrl })).body; assert.deepEqual([site.pages.whole, site.pages.known, site.pages.read], [true, 5, 5], 'the map is whole');
    await post(ctx, 'design/upload', { url: reachUrl, files: DS }); const id = (await post(ctx, 'design/draft/new', { url: reachUrl, name: 'Reach' })).body.draft.id; const n = (await post(ctx, 'design/draft/change', { url: reachUrl, id, changes: [{ token: 'color.brand', value: '#000000' }] })).body.n;
    const measured = async (reach, more = {}) => { const r = await post(ctx, 'design/draft/ask', { url: reachUrl, id, text: 'x', n, round: 2, checked: { frames: 3, changed: 4, targets: [], elsewhere: { n: 0, by: [] }, ...more, reach } }); assert.equal(r.body.final, true); return { answer: r.body, say: (await post(ctx, 'design/draft/says', { url: reachUrl, id })).body.says.find((x) => x.n === n) }; };
    return { ctx, id, types: site.pageTypes, measured }; };
  const withSite = async (run) => { const real = globalThis.fetch; globalThis.fetch = reachSite; try { await quiet(run); } finally { globalThis.fetch = real; } };
  test('the reach kept with a say: the pages are counted from the server\'s own page types, never the board\'s number; whole only when every type sent is one of them and the map is whole', async () => { await withSite(async () => {
    const { types, measured } = await reachSetup(); const names = types.map((t) => t.name); assert.equal(names.length >= 2, true); const all = new Set(types.flatMap((t) => t.pages)).size; assert.equal(all, 5);
    // every type sent is a page type here, the map is whole: the pages, and whole (the board's own number is not read)
    assert.deepEqual((await measured({ types: names, pages: 999, whole: false })).say.reach, { types: names, blocks: [], notDrawn: 0, pages: 5, whole: true });
    assert.deepEqual((await measured({ types: [names[0]], pages: 999 })).say.reach, { types: [names[0]], blocks: [], notDrawn: 0, pages: types[0].pages.length, whole: true });
    // none of the names sent is a page type here: no page is counted, and it is not whole
    assert.deepEqual((await measured({ types: ['No such type'], pages: 999, whole: true })).say.reach, { types: ['No such type'], blocks: [], notDrawn: 0, pages: 0, whole: false });
    assert.deepEqual((await measured({ types: [], pages: 41, whole: true })).say.reach, { types: [], blocks: [], notDrawn: 0, pages: 0, whole: false });
    // one of them is not (a request renamed the page types between the board's load and the measure): the pages of the known ones, not whole
    assert.deepEqual((await measured({ types: [names[0], 'No such type'], pages: 999 })).say.reach, { types: [names[0], 'No such type'], blocks: [], notDrawn: 0, pages: types[0].pages.length, whole: false }); }); });
  test('the reach is not whole when a page type reached holds the cap of 200 pages, or names a page the map does not hold; the same types on a map that is not whole', async () => { await withSite(async () => {
    const { ctx, id, measured } = await reachSetup(); const big = Array.from({ length: 250 }, (_, i) => `/products/p${i}`);
    await post(ctx, 'design/draft/change', { url: reachUrl, id, changes: [{ pageTypes: [{ name: 'Products', example: '/a', pages: big }, { name: 'News', example: '/news/x', pages: ['/news/y'] }, { name: 'Named', example: '/b', pages: ['/not-in-the-map'] }] }] });
    assert.deepEqual((await measured({ types: ['News'] })).say.reach, { types: ['News'], blocks: [], notDrawn: 0, pages: 2, whole: true }, 'a type the draft names whose pages the map holds');
    assert.deepEqual((await measured({ types: ['Products'] })).say.reach, { types: ['Products'], blocks: [], notDrawn: 0, pages: 200, whole: false }, 'cut at 200: the count is not the whole of it');
    assert.deepEqual((await measured({ types: ['Named'] })).say.reach, { types: ['Named'], blocks: [], notDrawn: 0, pages: 2, whole: false }, 'a file names a page the server did not read');
    assert.deepEqual((await measured({ types: ['News', 'Products'] })).say.reach.whole, false);
    // a browser's record takes the map's place: the same type, the same pages, not whole any more
    const rec = await ctx.store.get('blockusage2:acme/reach'); const idx = await ctx.store.get('siteindex:acme/reach'); await post(ctx, 'site/read', { url: reachUrl, record: { ...rec, index: idx.rows, indexFrom: 'index', indexClosed: true } });
    assert.deepEqual((await measured({ types: ['News'], pages: 2, whole: true })).say.reach, { types: ['News'], blocks: [], notDrawn: 0, pages: 2, whole: false }); }); });
  test('the measure\'s sentence is kept as plain words: where the elements changed is the caller\'s own words; the answer to the caller is as it was', async () => { await withSite(async () => {
    const { measured } = await reachSetup(); const by = [{ where: '<img src=x onerror=alert(1)>', n: 4 }, { where: 'cards\u202e <b>bold</b>', n: 2 }]; const { answer, say } = await measured({ types: [] }, { elsewhere: { n: 6, by } });
    assert.equal(answer.say, '4 elements look different on the 3 pages and blocks drawn here; 6 of the elements changed outside those rules, through the tokens (<img src=x onerror=alert(1)> 4, cards\u202e <b>bold</b> 2).');
    assert.equal(/[<>\u202e]/.test(say.drawnSays), false, say.drawnSays); assert.match(say.drawnSays, /^4 elements look different on the 3 pages and blocks drawn here; 6 of the elements changed outside those rules, through the tokens \(/); assert.match(say.drawnSays, /4, cards bold 2\)\.$/); }); });
  test('the last 30 are kept, as versions are; a later call for the same version merges; what the ask was at is four clipped strings, a design, or nothing', async () => {
    for (const ctx of [makeCtx({}), { ...makeCtx({}), db: nodeDb(':memory:') }]) { const st = draftStore(ctx); for (let n = 2; n <= 40; n += 1) await st.saveSay('acme/web', 'ds_abcdef12', n, { at: '2026-12-22T10:00:00.000Z', text: `request ${n}` });
      const all = await st.says('acme/web', 'ds_abcdef12'); assert.deepEqual([all.length, all[0].n, all.at(-1).n], [SAYS, 11, 40]); await st.saveSay('acme/web', 'ds_abcdef12', 40, { drawn: { frames: 2 } });
      assert.deepEqual((await st.says('acme/web', 'ds_abcdef12')).at(-1), { at: '2026-12-22T10:00:00.000Z', text: 'request 40', drawn: { frames: 2 }, n: 40 }); assert.deepEqual(await st.says('acme/web', 'ds_other000'), []); }
    assert.deepEqual(sayOn({ group: 'colours', name: 'Red', path: 'color.brand', css: '--color-brand', html: '<p>' }), { group: 'colours', name: 'Red', path: 'color.brand', css: '--color-brand' }); assert.deepEqual(sayOn({ design: true, name: 'x' }), { design: true });
    assert.deepEqual([sayOn(null), sayOn('Red'), sayOn({}), sayOn({ path: 'color.brand' })], [null, null, null, null]); assert.deepEqual(sayOn({ name: `<script>x</script>${'n'.repeat(200)}` }).name.length, 80); assert.equal(sayText(`a\n\u202eb ${'x'.repeat(400)}`).length, 300); });
});

// Several designs from one request (the new interface, step 10's last task): only for a request made with nothing selected
describe('directions', () => {
  const URL = 'https://main--dirs--acme.aem.page/'; const DIRS = [{ name: 'The Tailfin Cut', line: 'A diagonal cut, the tail as the picture', brief: 'Make the brand red deeper, set headings in a condensed face, cut the hero on a diagonal.' },
    { name: 'Quiet Paper', line: 'Warm paper, ink, a serif', brief: 'Warm the background to paper, set text in a serif, soften every corner.' }];
  const setup = async (answer) => { const calls = []; const llm = { messages: { async create(o) { calls.push(o); return { content: [{ type: 'text', text: JSON.stringify(answer) }] }; } } }; const ctx = makeCtx({ llm });
    const real = globalThis.fetch; globalThis.fetch = async () => new Response('', { status: 404 }); const done = () => { globalThis.fetch = real; };
    await quiet(async () => { await post(ctx, 'design/upload', { url: URL, files: FILES }); }); const id = (await quiet(() => post(ctx, 'design/draft/new', { url: URL, name: 'Warmer' }))).body.draft.id; return { ctx, calls, id, done }; };
  const last = (o) => o.messages[0].content.at(-1).text; const sys = (o) => JSON.stringify(o.system);
  test('with open: true the model is told it may answer directions, in the request\'s own part; the answer is { changed: false, directions }, no version made, nothing kept', async () => {
    const { ctx, calls, id, done } = await setup({ say: 'Two ways to a warmer site.', directions: DIRS });
    try { const r = (await quiet(() => post(ctx, 'design/draft/ask', { url: URL, id, text: 'a warmer, more editorial site', open: true }))).body;
      assert.deepEqual([r.changed, r.say, r.directions, r.draft.version, 'n' in r, 'values' in r], [false, 'Two ways to a warmer site.', DIRS, 1, false, false]); assert.deepEqual((await post(ctx, 'design/draft/says', { url: URL, id })).body.says, []);
      assert.equal(calls.length, 1); assert.equal(last(calls[0]).endsWith(`The designer asks:\na warmer, more editorial site\n\n${ASK_DIRECTIONS}`), true); assert.equal(sys(calls[0]).includes('directions'), false, 'the instructions are the same bytes: the paragraph rides in the message');
    } finally { done(); } });
  // (the review of 10d: directions were read at the first reading only, and the instructions tell the model to ask for declarations
  // first whenever an idea touches the site's CSS, which a new character of the whole design does)
  test('directions are read after the second reading too: a model that asks for declarations first, then answers directions; the paragraph says not to ask first', async () => {
    const host = 'main--dirs2--acme.aem.page'; const url = `https://${host}/`; const served = { '/': '<link rel="stylesheet" href="/styles/styles.css">', '/styles/styles.css': 'body { color: #111111; background: #ffffff; } h1 { font-size: 40px; }' };
    const answers = (list) => { const calls = []; return { calls, llm: { messages: { async create(o) { calls.push(o); return { content: [{ type: 'text', text: JSON.stringify(list[calls.length - 1]) }] }; } } } }; };
    const NEEDS = { needs: [{ property: 'color', where: 'body' }] }; const DIRECTIONS = { say: 'Two ways to a warmer site.', directions: DIRS }; const real = globalThis.fetch;
    globalThis.fetch = async (u) => { const x = new globalThis.URL(String(u)); return x.hostname === host && x.pathname in served ? new Response(served[x.pathname]) : new Response('', { status: 404 }); };
    try { await quiet(async () => { const m = answers([NEEDS, DIRECTIONS]); const ctx = makeCtx({ llm: m.llm, seed: { 'blockusage2:acme/dirs2': { at: new Date().toISOString(), usage: {}, where: {}, content: [{ path: '/', title: 'Home' }], pages: 1 } } });
      await post(ctx, 'design/upload', { url, files: FILES }); const id = (await post(ctx, 'design/draft/new', { url, name: 'Warmer' })).body.draft.id;
      const r = (await post(ctx, 'design/draft/ask', { url, id, text: 'a warmer, more editorial site', open: true })).body; assert.equal(m.calls.length, 2, 'the declarations were asked for, then the directions came');
      assert.deepEqual([r.changed, r.say, r.directions, r.draft.version, 'n' in r], [false, 'Two ways to a warmer site.', DIRS, 1, false]); assert.deepEqual((await post(ctx, 'design/draft/says', { url, id })).body.says, [], 'nothing is written for directions');
      // the same two answers without open: the second reading's directions are not read
      const n = answers([NEEDS, DIRECTIONS]); const plain = { ...ctx, llm: n.llm }; const p = (await post(plain, 'design/draft/ask', { url, id, text: 'a warmer, more editorial site' })).body; assert.deepEqual([n.calls.length, p.changed, 'directions' in p, p.draft.version], [2, false, false, 1]);
      // directions beside a change, at the second reading: the change is made, as at the first
      const b = answers([NEEDS, { say: 'A deeper red.', changes: [{ token: 'color.brand', value: '#a30000' }], directions: DIRS }]); const both = (await post({ ...ctx, llm: b.llm }, 'design/draft/ask', { url, id, text: 'a deeper red', open: true })).body; assert.deepEqual([both.changed, 'directions' in both], [true, false]); });
    } finally { globalThis.fetch = real; }
    assert.match(ASK_DIRECTIONS, /do not answer changes, and do not ask for declarations first \(no "needs"\): directions come before any reading of the site's CSS\./); });
  test('the instructions of a request on a draft are byte for byte as they were, as they are sent', async () => {
    const { ctx, calls, id, done } = await setup({ say: 'Which red?', changes: [] }); try { await quiet(() => post(ctx, 'design/draft/ask', { url: URL, id, text: 'a deeper red' })); } finally { done(); }
    const sent = calls[0].system; const text = typeof sent === 'string' ? sent : sent.map((b) => b.text).join(''); assert.equal(text, SYSTEM_ASK);
    assert.equal(createHash('sha256').update(text).digest('hex'), 'b032c9b6853d2d38dc71beb990d12781f2da6d279060e6440d8106561b9481dc', 'SYSTEM_ASK changed: the directions must not move it (its cached form)'); });
  test('without open the paragraph is not sent and the same answer is a change with nothing in it: no directions, nothing written', async () => {
    for (const open of [undefined, false, 'true', 1]) { const { ctx, calls, id, done } = await setup({ say: 'Two ways to a warmer site.', directions: DIRS });
      try { const r = (await quiet(() => post(ctx, 'design/draft/ask', { url: URL, id, text: 'a warmer, more editorial site', ...(open === undefined ? {} : { open }) }))).body; assert.deepEqual([r.changed, 'directions' in r, r.draft.version], [false, false, 1], JSON.stringify(open));
        assert.equal(last(calls[0]), 'The draft "Warmer", version 1.\n\nThe designer asks:\na warmer, more editorial site'); assert.equal(sys(calls[0]).includes(SYSTEM_ASK.slice(0, 80)), true); } finally { done(); } }
    assert.deepEqual(askContent({ name: 'x', version: 1, files: {} }, 'hello').at(-1), askContent({ name: 'x', version: 1, files: {} }, 'hello', '', '').at(-1)); });
  test('with open a request that is one change is still a change: written as a version, with its say', async () => {
    const { ctx, id, done } = await setup({ say: 'A deeper red.', changes: [{ token: 'color.brand', value: '#a30000' }], directions: DIRS });
    try { const r = (await quiet(() => post(ctx, 'design/draft/ask', { url: URL, id, text: 'a deeper red', open: true }))).body; assert.deepEqual([r.changed, r.n, 'directions' in r], [true, 2, false]); } finally { done(); } });
  test('the directions are checked and clipped: two to four, a name of 40 characters, a line of 80, a brief of 600, plain, named apart; fewer than two are none', () => {
    const long = directionsOf([{ name: `<b>Bold</b> ${'n'.repeat(60)}`, line: 'l'.repeat(100), brief: `b\u202e${'r'.repeat(700)}` }, { name: 'Two', line: '', brief: 'x' }]);
    assert.deepEqual([long.length, long[0].name.length, long[0].line.length, long[0].brief.length, /[<>\u202e]/.test(JSON.stringify(long)), long[1].line], [2, 40, 80, 600, false, '']);
    assert.equal(directionsOf(Array.from({ length: 6 }, (_, i) => ({ name: `D${i}`, brief: 'x' }))).length, 4); assert.deepEqual(directionsOf([DIRS[0]]), [], 'one direction is no choice');
    assert.deepEqual(directionsOf([DIRS[0], { ...DIRS[1], name: 'the tailfin cut' }]), [], 'the same name twice is one'); assert.deepEqual(directionsOf([DIRS[0], { name: 'No brief' }, 'x', null, { brief: 'no name' }]), []); assert.deepEqual([directionsOf(null), directionsOf('x'), directionsOf({})], [[], [], []]); });
  test('a model\'s name is a design\'s name: plain words, with nothing that could be CSS; what is left of two names decides whether they are one', () => {
    const d = directionsOf([{ name: 'x */ body{display:none} /*', brief: 'a' }, { name: '*/@import url(//127.0.0.1:7541/x);/*', brief: 'b' }, { name: '*/ {} @;', brief: 'nothing is left of its name' }, { name: 'Loud <img src=x onerror=alert(1)>', brief: 'c' }]);
    assert.deepEqual(d.map((x) => x.name), ['x bodydisplay:none', 'import url(127.0.0.1:7541x)', 'Loud']); assert.equal(/[*/{}@;<>\\]/.test(d.map((x) => x.name).join('')), false);
    assert.deepEqual(directionsOf([{ name: 'Warm/', brief: 'a' }, { name: 'Warm', brief: 'b' }]), [], 'two names that are one once cleaned'); });
});

// design/draft/restore takes the version the caller saw (base, optional): a change made by someone else between the caller's read of
// the draft and its restore is not undone unseen. Given and not the draft's version: 409 with the draft's version, nothing written.
// Not given (the overlays of before, and today's interface): the route as it was.
describe('a version brought back on the draft the caller saw (design/draft/restore with base)', () => {
  const URL = 'https://main--web--acme.aem.page/about'; const call = (ctx, route, body = {}) => post(ctx, route, { url: URL, ...body });
  // (two drafts made the same way differ by their ids and their times only)
  const less = (b) => JSON.stringify(b).replace(/"(id|at)":"[^"]*"/g, '"$1":""');
  // a draft at version 2, as a tab shows it
  const start = async (db) => { const ctx = db ? { ...makeCtx({}), db: nodeDb(':memory:') } : makeCtx({}); await call(ctx, 'design/upload', { files: FILES }); const id = (await call(ctx, 'design/draft/new', { name: 'Warmer' })).body.draft.id;
    await call(ctx, 'design/draft/change', { id, changes: [{ token: 'color.brand', value: '#a30000' }] }); return { ctx, id }; };
  const SAID = (n) => ({ error: `The draft has changed since you saw it: it is at version ${n}.`, version: n });
  for (const db of [false, true]) test(`${db ? 'in the memory database' : 'in the store'}: a base that is not the draft's version is refused with the draft's version, and nothing is written`, async () => {
    const { ctx, id } = await start(db);
    // someone else changes the draft after this tab read it at version 2
    await call(ctx, 'design/draft/change', { id, changes: [{ token: 'color.ink', value: '#222222' }] }); const before = (await call(ctx, 'design/draft', { id })).body; const says = (await call(ctx, 'design/draft/says', { id })).body.says.length;
    const no = await call(ctx, 'design/draft/restore', { id, version: 1, base: 2 }); assert.equal(no.status, 409); assert.deepEqual(no.body, SAID(3));
    const after = (await call(ctx, 'design/draft', { id })).body; assert.deepEqual(after, before, 'the draft is as it was: the other person\'s change stands'); assert.equal(JSON.parse(after.files['tokens/tokens.json']).color.ink.$value, '#222222');
    assert.deepEqual(after.versions.map((v) => v.n), [3, 2, 1]); assert.equal((await call(ctx, 'design/draft/says', { id })).body.says.length, says);
    // the caller reads the draft, sees version 3, and presses again: made
    const yes = await call(ctx, 'design/draft/restore', { id, version: 1, base: 3 }); assert.equal(yes.status, 200); assert.deepEqual([yes.body.draft.version, yes.body.versions[0].note], [4, 'version 1 brought back']);
    // what is given and is no version of the draft is not its version either: refused the same way (digits are read as their number)
    for (const base of ['abc', '', 0, -1, 3, 4.5, [4], true, {}, '4.0', ' 4', '0x4']) { const r = await call(ctx, 'design/draft/restore', { id, version: 1, base }); assert.equal(r.status, 409, JSON.stringify(base)); assert.deepEqual(r.body, SAID(4), JSON.stringify(base)); }
    assert.equal((await call(ctx, 'design/draft', { id })).body.draft.version, 4); assert.equal((await call(ctx, 'design/draft/restore', { id, version: 2, base: '4' })).body.draft.version, 5);
    // the refusals of before keep their place and their words: the base is asked only of a draft there is, and before the version
    assert.deepEqual([(await call(ctx, 'design/draft/restore', { id: 'ds_nosuchdraft', version: 1, base: 1 })).status, (await call(ctx, 'design/draft/restore', { id: 'ds_nosuchdraft', version: 1, base: 1 })).body], [404, { error: 'No such draft.' }]);
    assert.deepEqual((await call(ctx, 'design/draft/restore', { id, version: 99, base: 5 })).body, { error: 'No such version.' }); assert.deepEqual((await call(ctx, 'design/draft/restore', { id, version: 99, base: 2 })).body, SAID(5));
    // two presses on the same version seen: one is made, the other is told
    const both = await Promise.all([call(ctx, 'design/draft/restore', { id, version: 1, base: 5 }), call(ctx, 'design/draft/restore', { id, version: 2, base: 5 })]);
    if (db) { assert.deepEqual(both.map((r) => r.status).sort(), [200, 409]); assert.deepEqual(both.find((r) => r.status === 409).body, SAID(6)); assert.equal((await call(ctx, 'design/draft', { id })).body.draft.version, 6); } });
  for (const db of [false, true]) test(`${db ? 'in the memory database' : 'in the store'}: with no base the route is the one of before, and the right base answers the same`, async () => {
    const a = await start(db); const b = await start(db); const c = await start(db);
    const none = await call(a.ctx, 'design/draft/restore', { id: a.id, version: 1 }); const right = await call(b.ctx, 'design/draft/restore', { id: b.id, version: 1, base: 2 }); const nul = await call(c.ctx, 'design/draft/restore', { id: c.id, version: 1, base: null });
    assert.deepEqual([none.status, right.status, nul.status], [200, 200, 200]); assert.deepEqual(Object.keys(none.body), ['draft', 'files', 'css', 'cssText', 'versions'], 'the answer\'s fields are the ones of before, no other');
    assert.equal(less(right.body), less(none.body)); assert.equal(less(nul.body), less(none.body)); assert.doesNotMatch(JSON.stringify(none.body), /"base":\d|"version":3,"error"|changed since/);
    // with no base a restore is made on a draft that moved on, as before (nothing is refused that was not)
    await call(a.ctx, 'design/draft/change', { id: a.id, changes: [{ token: 'color.ink', value: '#222222' }] }); const moved = await call(a.ctx, 'design/draft/restore', { id: a.id, version: 2 }); assert.deepEqual([moved.status, moved.body.draft.version], [200, 5]); });
});

// A design's name is a person's or a model's words. It was written into the CSS every frame and page is given, in a comment: a name
// with "*/" ended the comment and what followed was CSS (it hid a page, loaded a sheet from another host round cleanCss, and went to the
// site's stylesheet with a push). Now a name is plain words where it is taken, and the draft's CSS names no design at all
describe('a design\'s name never becomes CSS', () => {
  const HIDE = 'x */ body{display:none} /*'; const IMPORT = '*/@import url(//127.0.0.1:7541/x);/*'; const URL_ = '*/*{background:url(//localhost:7541/p)}/*'; const ROOT = ':root { x';
  const NAMES = [HIDE, IMPORT, URL_, ROOT, 'style comments like /* this */', 'a\u202eb\u0007c', '<img src=x onerror=alert(1)>', 'back\\slash'];
  test('the cleaner: plain words, 40 characters, nothing that ends a comment, starts a rule or a tag, or loads', () => {
    for (const n of NAMES) { const c = designName(n); assert.doesNotMatch(c, /[*/{}@;<>\\\u0000-\u001f\u007f-\u009f\u202a-\u202e]/, `${n} → ${c}`); assert.ok(c.length <= 40); }
    assert.equal(designName(HIDE), 'x bodydisplay:none'); assert.equal(designName('  Warmer\n and calmer '), 'Warmer and calmer'); assert.equal(designName('*/{};@'), '');
    assert.equal(designName('Calm & blue, 2nd (the "quiet" one)'), 'Calm & blue, 2nd (the "quiet" one)'); assert.equal(designName('a'.repeat(60)).length, 40);
  });
  test('a new draft and a rename keep the clean name; a name with nothing left gets today\'s default, or is refused', async () => {
    assert.equal((await newDraft({ site: 's', name: HIDE, files: null, base: { from: 'empty' } })).name, 'x bodydisplay:none');
    assert.equal((await newDraft({ site: 's', name: '*/{}', files: null, base: { from: 'empty' } })).name, 'A new direction');
    const ctx = makeCtx(); const handler = createHandler(); const url = 'https://main--web--acme.aem.page/';
    const call = (route, body) => handler({ method: 'POST', route, query: {}, body: { url, ...body } }, ctx);
    const a = await call('design/draft/new', { name: IMPORT, empty: true }); assert.equal(a.status, 200); assert.equal(a.body.draft.name, 'import url(127.0.0.1:7541x)');
    const r = await call('design/draft/rename', { id: a.body.draft.id, name: HIDE }); assert.equal(r.body.draft.name, 'x bodydisplay:none');
    assert.equal((await call('design/draft/rename', { id: a.body.draft.id, name: '*/ @;' })).status, 400);
    assert.doesNotMatch((await call('design/draft', { id: a.body.draft.id })).body.cssText, /bodydisplay|import/);
  });
  test('the CSS a frame is given is the same bytes whatever the name, also for a name stored dirty before this', async () => {
    const clean = await newDraft({ site: 'acme/web', name: 'A harmless name of the same len', files: null, base: { from: 'empty' } });
    const made = (await changeDraft(clean, [{ token: 'color.brand', value: '#c00000', type: 'color' }, { css: 'styles/styles.css', text: 'h1 { color: var(--color-brand); }' }], { by: 'Ana', note: 'x' })).draft;
    const want = draftCss(made); assert.match(want, /^\/\* version 2 \(Stardust Live, a draft design system\) \*\/\n\n:root \{/);
    for (const n of NAMES) { const css = draftCss({ ...made, name: n }); assert.equal(css, want, n); assert.equal(css.split('*/').length, want.split('*/').length); }
  });
});
