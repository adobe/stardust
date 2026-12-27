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
import assert from 'node:assert/strict';
import { createHandler } from '../src/handlers.mjs';
import { newDraft, applyChange, changeDraft, restoreDraft, draftCss, draftCounts, EMPTY } from '../src/draft.mjs';
import { makeCtx } from './helpers.mjs';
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
  test('what a token was before is said as CSS writes it, also when the file keeps it as an object', () => {
    const f = { 'tokens/tokens.json': JSON.stringify({ blue: { $type: 'color', $value: { colorSpace: 'srgb', components: [0.05, 0.42, 0.81], hex: '#0c6cce' } }, gap: { $type: 'dimension', $value: { value: 24, unit: 'px' } } }) };
    assert.equal(applyChange(f, {}, { token: 'blue', value: '#0a7d4f' }).value.from, '#0c6cce');
    assert.equal(applyChange(f, {}, { token: 'gap', value: '32px' }).value.from, '24px');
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
