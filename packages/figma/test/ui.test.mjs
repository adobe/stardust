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
// The Figma add-on's buttons (addon/figma-ui.js): the card of a part with no comment yet has the same button as a comment's card, right
// after attach (the overlay puts an add-on's partTools there, FEEDBACK F57), named the same, hidden the same on a touch screen without
// the extension; pressed, the overlay makes the part a comment and opens the add-on's hand-off on it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

async function figmaHooks({ touch = false, bridged = true, next = false, asked = null } = {}) {
  const src = await readFile(new URL('../addon/figma-ui.js', import.meta.url), 'utf8'); const win = { __slAddons: [] };
  const ctx = vm.createContext({ window: win, addEventListener() {}, removeEventListener() {}, location: { hostname: 'example.com' }, document: {}, performance: { getEntriesByType: () => [] }, console });
  vm.runInContext(src, ctx); const a = win.__slAddons.find((x) => x.name === 'figma'); assert.ok(a, 'the add-on registers itself');
  return a.setup({ api: async () => ({}), apiBase: 'https://example.com', bridged, next, state: { threads: [] }, patches: {}, $: (q) => { asked?.push(q); return null; }, esc: String, touch: () => touch, load: () => Promise.resolve(), reach: null, bridge: async () => ({}),
    selsOf: () => [], toast: () => {} });
}

test('a part\'s card has the comment card\'s Figma button, as a tool the overlay opens on the part', async () => {
  const h = await figmaHooks(); const comment = h.tools(); const part = h.partTools();
  const title = (x) => /title="([^"]*)"/.exec(x)?.[1]; const svg = (x) => /<svg[\s\S]*<\/svg>/.exec(x)?.[0];
  assert.equal(title(part), 'Refine in Figma: opens this part there, edits come back live'); assert.equal(title(part), title(comment)); assert.equal(svg(part), svg(comment));
  assert.match(part, /class="ic fg"/); assert.match(part, /data-tool="figma"/);
  const ho = h.handoff(); assert.equal(ho.id, 'figma'); assert.equal(typeof ho.open, 'function'); assert.equal(ho.can(), true);
});

test('on a touch screen without the extension, hidden in both cards', async () => {
  const h = await figmaHooks({ touch: true, bridged: false });
  assert.match(h.tools(), /class="fg hidden"/); assert.match(h.partTools(), /class="ic fg hidden"/); assert.equal(h.handoff().can(), false);
});

// The new interface (docs/NEXT.md): the one ask calls partTools with the part, and with the part's comment when it has one. The button
// is the same in both, and the same as with no argument; the hand-off then lights the button on the ask, not the one in a card's composer
test('given a part, and a part with its comment, partTools answers the same button; the hand-off lights the one on the ask', async () => {
  const h = await figmaHooks(); const part = { localName: 'h1' }; const comment = { id: 't_1', selector: 'h1', entries: [] };
  assert.equal(h.partTools(part), h.partTools()); assert.equal(h.partTools(part, comment), h.partTools()); assert.match(h.partTools(part), /class="ic fg"[^>]*data-tool="figma"/);
  const now = []; await (await figmaHooks({ asked: now })).handoff().open(comment, { from: 'comment' }); assert.deepEqual(now, ['.card:not(.min) .reply .fg']);
  const next = []; await (await figmaHooks({ next: true, asked: next })).handoff().open(comment, { from: 'comment' }); assert.deepEqual(next, ['.nx-ask [data-tool="figma"]']);
  // (its rules for the button, lit and under the pointer, name the ask too)
  const src = await readFile(new URL('../addon/figma-ui.js', import.meta.url), 'utf8'); assert.match(src, /:is\(\.reply,\.xchip,\.nx-ask\) \.fg\.on\{background/);
});
