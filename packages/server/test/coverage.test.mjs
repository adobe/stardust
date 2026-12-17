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
// A draft design system on its coverage (coverage.mjs): the system's own checks in code (its components' text on their ground, the colours it
// names and does not define, its stylesheets against its own shapes), every page type's blocks as cells measured on the board for a version,
// the site's blocks on no page type.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { contrast, rgbOf, systemFindings, coverageOf, cellOf } from '../src/coverage.mjs';
import { nodeDb } from '../src/db-node.mjs';
import { makeCtx, post } from './helpers.mjs';

const MD = `---
name: "Acme"
colors:
  ink: "#222222"
  paper: "#ffffff"
  pale: "#cccccc"
rounded:
  card: "8px"
components:
  button-primary:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.paper}"
  button-ghost:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.pale}"
  badge:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.ink}"
---

# Acme

## Shapes

Cards have 8px corners.
`;

describe('coverage: the checks in code', () => {
  test('contrast as WCAG counts it', () => {
    assert.deepEqual(rgbOf('#fff'), [255, 255, 255]); assert.deepEqual(rgbOf('rgb(1, 2, 3)'), [1, 2, 3]); assert.equal(rgbOf('red'), null);
    assert.equal(contrast('#000000', '#ffffff').toFixed(0), '21'); assert.equal(contrast('#cccccc', '#ffffff').toFixed(1), '1.6'); assert.equal(contrast('x', '#fff'), null);
  });
  test('the system\'s own: its components\' text on their ground, the colours it names and does not define, its stylesheets against its shapes', () => {
    const f = systemFindings({ 'DESIGN.md': MD, __css: { 'blocks/cards/cards.css': '.cards .card { border-radius: 13px; }' } });
    assert.deepEqual(f.map((x) => [x.what, x.where]), [['contrast', 'button-ghost'], ['reference', 'badge'], ['shapes', 'blocks/cards/cards.css']]);
    assert.match(f[0].says, /button-ghost's text reads at 1\.6:1 on its ground \(4\.5:1 needed\)/); assert.match(f[1].says, /badge's ground is \{colors\.primary\}, which the system does not define/); assert.match(f[2].says, /13px corners, which the design system does not use/);
    assert.deepEqual(systemFindings({ 'DESIGN.md': '# x\n' }), []);
  });
});

describe('coverage: every block on every page type', () => {
  const types = [{ name: 'Home', example: '/', blocks: ['hero', 'cards'] }, { name: 'Article', example: '/news/a', blocks: ['hero', 'quote'] }];
  test('cells from the page types, measured on this version or not yet; the site\'s blocks on no page type', () => {
    const draft = { version: 3, files: { 'DESIGN.md': '# x\n' }, css: {} };
    const measured = { version: 3, cells: [cellOf({ type: 'Home', block: 'hero', w: 1440, h: 600, pictured: true, findings: [] }), cellOf({ type: 'Home', block: 'cards', w: 1440, h: 300, decorated: false, findings: ['"Read" reads at 2.1:1 on its ground (4.5:1 needed)'] }), cellOf({ type: null, block: 'quote', findings: [] })] };
    const c = coverageOf({ draft, types, siteBlocks: ['hero', 'cards', 'quote', 'footer-map'], measured });
    assert.deepEqual(c.rows.map((r) => r.cells.map((x) => [x.block, x.measured])), [[['hero', true], ['cards', true]], [['hero', false], ['quote', false]]]);
    assert.deepEqual(c.counts, { cells: 4, measured: 2, findings: 2, system: 0, uncovered: 1 }); assert.deepEqual(c.uncovered, ['footer-map']); assert.equal(c.blocks[0].block, 'quote');
    // measured on an older version: nothing counts as measured now
    assert.equal(coverageOf({ draft: { ...draft, version: 4 }, types, measured }).counts.measured, 0);
    assert.equal(cellOf({ block: 'BAD' }), null); assert.deepEqual(cellOf({ block: 'x', w: -3, findings: ['a', 3, ''] }).findings, ['a', '3']);
  });
  test('the route: measured cells kept for their version (a newer measure never replaced by an older one), the coverage answered', async () => {
    const URL = 'https://main--web--acme.aem.page/'; const ctx = { ...makeCtx({ seed: { 'blockusage2:acme/web': { usage: {}, where: { hero: ['/', '/news/a'], cards: ['/'], quote: ['/news/a'], map: ['/contact'] }, content: [{ path: '/' }, { path: '/news/a' }, { path: '/contact' }], at: new Date().toISOString() } } }), db: nodeDb(':memory:') };
    await post(ctx, 'design/upload', { url: URL, files: { 'DESIGN.md': MD } }); const id = (await post(ctx, 'design/draft/new', { url: URL, name: 'Warmer' })).body.draft.id;
    let c = (await post(ctx, 'design/draft/coverage', { url: URL, id })).body.coverage; assert.deepEqual([c.counts.cells, c.counts.measured, c.counts.system], [5, 0, 2]); assert.deepEqual(c.rows.map((r) => r.type), ['Home', 'A', 'Contact']); assert.deepEqual(c.uncovered, []);
    c = (await post(ctx, 'design/draft/coverage', { url: URL, id, version: 1, cells: [{ type: 'Home', block: 'hero', w: 1440, h: 500, pictured: true }] })).body.coverage; assert.equal(c.counts.measured, 1);
    await post(ctx, 'design/draft/change', { url: URL, id, changes: [{ rule: 'Cards are flat' }] });
    assert.equal((await post(ctx, 'design/draft/coverage', { url: URL, id })).body.coverage.counts.measured, 0, 'a new version: to be measured again');
    await post(ctx, 'design/draft/coverage', { url: URL, id, version: 2, cells: [{ type: 'Home', block: 'cards' }] }); await post(ctx, 'design/draft/coverage', { url: URL, id, version: 1, cells: [] });
    c = (await post(ctx, 'design/draft/coverage', { url: URL, id })).body.coverage; assert.deepEqual([c.measuredOn, c.counts.measured], [2, 1]);
    assert.equal((await post(ctx, 'design/draft/coverage', { url: URL, id, version: 9, cells: [] })).status, 400);
  });
});
