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
// The parts of the Figma hand-off that run where no test can drive them (the page's capture client, the plugin inside Figma, its panel),
// taken out of their files by their marks and run here on made-up payloads and layers:
//   SCALE       a part drawn scaled (a board's node) is measured at its true size
//   TEXT-FIT    a text layer takes its lines' height, and the frames that hold it hug it, so another font does not overlap what is below
//   UNLINKED    the layers with no element of the page behind them are listed and marked
//   SERVERS     a part not found on the Stardust the plugin talks to is looked for on the other; the switch says what it is
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const block = async (file, name) => { const code = await readFile(path.join(HERE, '..', file), 'utf8'); const m = new RegExp(`/\\* ${name}-START \\*/([\\s\\S]*?)/\\* ${name}-END \\*/`).exec(code); assert.ok(m, `${file}: ${name}`); return m[1]; };

describe('a part drawn scaled is measured at its true size', async () => {
  const { scaleOf, unscale } = new Function(`${await block('addon/figma.js', 'SCALE')}; return { scaleOf, unscale };`)();
  // an element as the page has it: its own style and its parents'
  const el = (style, parent = null) => ({ nodeType: 1, style, parentElement: parent }); const styleOf = (n) => n.style;
  test('the scale is what the part and what holds it are drawn at, whatever sets it: a transform, the scale property, zoom', () => {
    const stage = el({ transform: 'matrix(0.5625, 0, 0, 0.5625, 120, 40)' }, el({ transform: 'none' })); const part = el({ transform: 'none' }, el({}, stage));
    assert.deepEqual(scaleOf(part, styleOf), { x: 0.5625, y: 0.5625 });
    assert.deepEqual(scaleOf(el({ transform: 'none', scale: '0.5' }, el({ zoom: '0.5' })), styleOf), { x: 0.25, y: 0.25 });
    assert.deepEqual(scaleOf(el({ transform: 'matrix3d(0.8, 0, 0, 0, 0, 0.6, 0, 0, 0, 0, 1, 0, 5, 5, 0, 1)' }), styleOf), { x: 0.8, y: 0.6 });
    // a turn is not a scale; nothing set is 1:1; a board that changes its nodes' size is read as it is now, not from a number kept
    const turned = scaleOf(el({ transform: 'matrix(0, 1, -1, 0, 0, 0)' }), styleOf); assert.deepEqual(turned, { x: 1, y: 1 });
    assert.deepEqual(scaleOf(el({ transform: 'none', scale: 'none', zoom: '1' }, el({})), styleOf), { x: 1, y: 1 });
    stage.style.transform = 'matrix(0.24, 0, 0, 0.24, 0, 0)'; assert.deepEqual(scaleOf(part, styleOf), { x: 0.24, y: 0.24 });
  });
  // the same block as Figma's capture measures it: on the page (1200 px wide), and on a board drawn at 0.5625 (the case it was found on:
  // 675 px wide, its text at full size)
  const payload = (k) => ({ documentRect: { x: 0, y: 0, width: 1440 * k, height: 900 * k }, viewportRect: { x: 0, y: 0, width: 1440 * k, height: 900 * k },
    root: { nodeType: 1, id: 'cards', tag: 'DIV', styles: { fontSize: '16px', paddingTop: '32px', borderRadius: '8px' }, rect: { x: 120 * k, y: 300 * k, width: 1200 * k, height: 420 * k, quad: [0] }, childNodes: [
      { nodeType: 1, id: 'card1', tag: 'LI', styles: { fontSize: '16px' }, rect: { x: 120 * k, y: 332 * k, width: 384 * k, height: 356 * k }, pseudoElementNodes: { before: { rect: { x: 120 * k, y: 332 * k, width: 384 * k, height: 4 * k } } }, childNodes: [
        { nodeType: 1, id: 'h', tag: 'H3', styles: { fontSize: '28px', lineHeight: '34px' }, rect: { x: 144 * k, y: 356 * k, width: 336 * k, height: 68 * k }, childNodes: [{ nodeType: 3, id: 't', text: 'Send it your way', rect: { x: 144 * k, y: 356 * k, width: 300 * k, height: 68 * k } }] }] },
      { nodeType: 1, id: 'card2', tag: 'LI', styles: { fontSize: '16px' }, rect: { x: 528 * k, y: 332 * k, width: 384 * k, height: 356 * k }, childNodes: [] }] } });
  test('opened from a scaled container, the payload is the one opened from the page: sizes, positions and font sizes', () => {
    const page = payload(1); const board = payload(0.5625); assert.equal(board.root.rect.width, 675); assert.equal(board.root.childNodes[0].childNodes[0].styles.fontSize, '28px', 'as drawn: a 675 px part with 28 px text');
    assert.equal(unscale(board, { x: 0.5625, y: 0.5625 }), true);
    const flat = (n, out = []) => { out.push({ id: n.id, rect: n.rect && { x: Math.round(n.rect.x * 100) / 100, y: Math.round(n.rect.y * 100) / 100, width: Math.round(n.rect.width * 100) / 100, height: Math.round(n.rect.height * 100) / 100 }, font: n.styles?.fontSize, before: n.pseudoElementNodes?.before?.rect && Math.round(n.pseudoElementNodes.before.rect.width) }); (n.childNodes || []).forEach((c) => flat(c, out)); return out; };
    const want = flat(page.root).map((x) => ({ ...x, rect: x.rect && { ...x.rect } })); assert.deepEqual(flat(board.root), want);
    assert.equal(board.root.rect.width, 1200); assert.equal(board.root.rect.quad, undefined, 'a quad measured as drawn does not go along'); assert.equal(Math.round(board.documentRect.width), 1440);
    assert.equal(unscale(payload(1), { x: 1, y: 1 }), false, 'a part at 1:1 is left as measured');
  });
});

// ---------- inside Figma ----------
const text = (o) => ({ type: 'TEXT', visible: true, textAutoResize: 'NONE', hasMissingFont: false, fontName: { family: 'Inter', style: 'Regular' }, width: 300, ...o });
// a made-up layer tree: findAll walks it; a text layer set to auto height takes the height its lines need (wraps: what the test says)
const tree = (root) => { const all = []; const walk = (n, p) => { n.parent = p; if (n !== root) all.push(n); (n.children || []).forEach((c) => walk(c, n)); }; walk(root, { type: 'PAGE' }); root.findAll = (f) => all.filter(f); return root; };
describe('a text layer takes its lines\' height, and what holds it hugs it', async () => {
  const { fitText } = new Function(`${await block('plugin/code.js', 'TEXT-FIT')}; return { fitText };`)();
  const auto = (n, lines, then = null) => Object.defineProperty(n, 'textAutoResize', { get() { return this._r || 'NONE'; }, set(v) { this._r = v; if (v === 'HEIGHT') { this.height = lines; if (then) then(); } } });
  test('a heading that wraps onto more lines in another font grows, and its frames hug it; one that fits stays as it was', async () => {
    const p = auto(text({ id: 'p', y: 84, height: 48 }), 48); const h = auto(text({ id: 'h', y: 0, height: 68 }), 102, () => { p.y = 118; }); // (auto layout moves what is below it down)
    const card = { id: 'card', type: 'FRAME', layoutMode: 'VERTICAL', primaryAxisSizingMode: 'FIXED', height: 132, y: 0, children: [h, p] };
    const root = tree({ id: 'root', type: 'FRAME', layoutMode: 'HORIZONTAL', counterAxisSizingMode: 'FIXED', height: 132, children: [card] });
    // (hugging: the frame takes its children's height)
    Object.defineProperty(card, 'primaryAxisSizingMode', { get() { return this._m || 'FIXED'; }, set(v) { this._m = v; if (v === 'AUTO') this.height = 102 + 16 + 48; } });
    const loaded = []; const out = await fitText(root, async (f) => { loaded.push(f.family); });
    assert.deepEqual(out, { fitted: 2, grown: 1, hugged: 2, left: 0 }); assert.equal(h.textAutoResize, 'HEIGHT'); assert.equal(h.height, 102); assert.equal(p.height, 48);
    assert.equal(card.primaryAxisSizingMode, 'AUTO'); assert.equal(card.height, 166); assert.equal(root.counterAxisSizingMode, 'AUTO'); assert.deepEqual(loaded, ['Inter', 'Inter']);
  });
  test('nothing changes on a part whose text fits: no frame is made to hug', async () => {
    const h = auto(text({ id: 'h', y: 0, height: 68 }), 68); const card = { id: 'card', type: 'FRAME', layoutMode: 'VERTICAL', primaryAxisSizingMode: 'FIXED', height: 200, y: 0, children: [h] }; const root = tree({ id: 'root', type: 'FRAME', layoutMode: 'NONE', height: 200, children: [card] });
    assert.deepEqual(await fitText(root, async () => {}), { fitted: 1, grown: 0, hugged: 0, left: 0 }); assert.equal(card.primaryAxisSizingMode, 'FIXED'); assert.equal(card.height, 200);
  });
  test('a font Figma does not have cannot be loaded: the layer takes the height Figma draws it at; where Figma refuses that too, it is counted', async () => {
    const miss = text({ id: 'm', hasMissingFont: true, y: 0, height: 68, absoluteRenderBounds: { x: 0, y: 0, width: 300, height: 101.2 }, resize(w, hh) { this.height = hh; } });
    const stuck = text({ id: 's', hasMissingFont: true, y: 120, height: 40, absoluteRenderBounds: { x: 0, y: 0, width: 300, height: 80 }, resize() { throw new Error('unloaded font'); } });
    const fits = text({ id: 'f', hasMissingFont: true, y: 200, height: 40, absoluteRenderBounds: { x: 0, y: 0, width: 300, height: 39 } });
    const root = tree({ id: 'root', type: 'FRAME', layoutMode: 'NONE', height: 300, children: [miss, stuck, fits] });
    assert.deepEqual(await fitText(root, async () => { throw new Error('must not be asked for a missing font'); }), { fitted: 1, grown: 1, hugged: 0, left: 1 }); assert.equal(miss.height, 102); assert.equal(stuck.height, 40); assert.equal(fits.height, 40);
  });
});

describe('the layers that are not linked to the page', async () => {
  const { unlinkedOf, UNLINKED } = new Function(`${await block('plugin/code.js', 'UNLINKED')}; return { unlinkedOf, UNLINKED };`)();
  test('listed, the largest first, and told apart in the layers panel by their name; linked again, the mark goes', () => {
    const a = { id: 'a', name: 'Heading 2', type: 'TEXT', width: 300, height: 60 }, b = { id: 'b', name: 'Frame', type: 'FRAME', width: 400, height: 300 }, c = { id: 'c', name: 'Vector', type: 'VECTOR', width: 20, height: 20 }, d = { id: 'd', name: 'Link', type: 'FRAME', width: 100, height: 40 };
    const root = tree({ id: 'root', type: 'FRAME', children: [a, b, c, d] });
    assert.deepEqual(unlinkedOf(root, { a: 1, d: 1 }), [{ id: 'b', name: 'Frame', type: 'FRAME' }, { id: 'c', name: 'Vector', type: 'VECTOR' }]);
    assert.deepEqual([a.name, b.name, c.name], ['Heading 2', `Frame${UNLINKED}`, `Vector${UNLINKED}`]); assert.equal(UNLINKED, ' · not linked');
    // read again (the plugin started again): no second mark, the same names listed; a layer linked since loses its mark
    assert.deepEqual(unlinkedOf(root, { a: 1, d: 1, c: 1 }), [{ id: 'b', name: 'Frame', type: 'FRAME' }]); assert.deepEqual([b.name, c.name], [`Frame${UNLINKED}`, 'Vector']);
  });
});

describe('which Stardust the plugin talks to', async () => {
  const { findPart, serverName, serverSays } = new Function(`${await block('plugin/ui.html', 'SERVERS')}; return { findPart, serverName, serverSays };`)();
  const LOCAL = 'http://localhost:4330', HOSTED = 'https://stardust.example.com'; const part = { tree: { id: 'x' }, label: 'Hero' };
  test('a part opened on this Mac, the plugin set to hosted: found on this Mac, switched, said', async () => {
    const asked = []; const f = await findPart('c1234567', HOSTED, LOCAL, HOSTED, async (api) => { asked.push(api); return api === LOCAL ? part : { error: 'no such capture' }; });
    assert.deepEqual(asked, [HOSTED, LOCAL]); assert.deepEqual([f.api, f.switched, f.says], [LOCAL, true, 'This part was opened on this Mac: switched to this Mac.']); assert.equal(f.part, part);
    const g = await findPart('c1234567', LOCAL, LOCAL, HOSTED, async (api) => (api === HOSTED ? part : { error: 'no such capture' })); assert.deepEqual([g.api, g.says], [HOSTED, 'This part was opened from the hosted Stardust: switched to hosted (stardust.example.com).']);
  });
  test('found where the plugin talks: nothing said; found nowhere, or the other not reached: what to do, never only "no such capture"', async () => {
    assert.deepEqual(await findPart('c1', LOCAL, LOCAL, HOSTED, async () => part), { part, api: LOCAL });
    const none = await findPart('c1', HOSTED, LOCAL, HOSTED, async (api) => { if (api === LOCAL) throw new Error('not running'); return { error: 'no such capture' }; });
    assert.equal(none.part, null); assert.equal(none.says, 'Neither Stardust has this part (hosted (stardust.example.com), this Mac): open it again from the page.');
    const only = await findPart('c1', LOCAL, LOCAL, '', async () => ({ error: 'no such capture' })); assert.match(only.says, /^Stardust on this Mac has no such part\. If it was opened from the hosted Stardust, this plugin cannot reach it/);
  });
  test('the switch says what it is', () => {
    assert.equal(serverName(LOCAL, LOCAL), 'this Mac'); assert.equal(serverName(HOSTED, LOCAL), 'hosted (stardust.example.com)');
    assert.match(serverSays(LOCAL, LOCAL), /^Talking to Stardust on this Mac \(localhost:4330\)/); assert.match(serverSays(HOSTED, LOCAL), /^Talking to the hosted Stardust \(stardust\.example\.com\)/);
  });
});
