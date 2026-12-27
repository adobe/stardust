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

async function figmaHooks({ touch = false, bridged = true, ...more } = {}) {
  const src = await readFile(new URL('../addon/figma-ui.js', import.meta.url), 'utf8'); const win = { __slAddons: [] };
  const ctx = vm.createContext({ window: win, addEventListener() {}, removeEventListener() {}, location: { hostname: 'example.com' }, document: {}, performance: { getEntriesByType: () => [] }, console });
  vm.runInContext(src, ctx); const a = win.__slAddons.find((x) => x.name === 'figma'); assert.ok(a, 'the add-on registers itself');
  return a.setup({ api: async () => ({}), apiBase: 'https://example.com', bridged, state: { threads: [] }, patches: {}, $: () => null, esc: String, touch: () => touch, load: () => Promise.resolve(), reach: null, bridge: async () => ({}), ...more });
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

test('the new interface\'s ask: given the part, or the part and its comment, the same button; the hand-off lights it there', async () => {
  const asked = []; const h = await figmaHooks({ next: true, $: (q) => { asked.push(q); return null; }, selsOf: () => [], toast() {} }); const el = {};
  assert.equal(h.partTools(el), h.partTools()); assert.equal(h.partTools(el, { id: 't1' }), h.partTools()); await h.handoff().open({ id: 't1', entries: [] }); assert.deepEqual(asked, ['.nx-ask [data-tool="figma"]']);
  const today = []; const h0 = await figmaHooks({ $: (q) => { today.push(q); return null; }, selsOf: () => [], toast() {} }); await h0.handoff().open({ id: 't1', entries: [] }); assert.deepEqual(today, ['.card:not(.min) .reply .fg']);
});

test('the new interface\'s card: a stretch in Figma has no face, name or time, its lines and what can come back; the card\'s hook wires only that', async () => {
  const said = []; const t = { id: 't1', entries: [{ id: 'e1', author: 'designer', at: '2026-01-01', text: 'x', figma: { cap: 'c', live: true, edits: 2, lines: ['Size <48>'], removed: [{ cap: 'c', n: 3, label: 'Button' }] } }] };
  const h = await figmaHooks({ next: true, state: { threads: [t] }, say: (id, o) => said.push([id, o]), esc: (x) => String(x).replace(/</g, '&lt;'), selsOf: () => [], toast() {} });
  const html = h.entry(t, t.entries[0], ''); assert.match(html, /^<p class="nx-did">Refining in Figma<\/p><ul class="fgl"><li>Size &lt;48><\/li><\/ul><button type="button" class="fgr" data-restore="3" data-entry="e1"/); assert.ok(!/<time|class="who"|class="en"/.test(html));
  const asked = []; h.card({ querySelector: (q) => { asked.push(q); return null; }, querySelectorAll: (q) => { asked.push(q); return []; } }, t); assert.deepEqual(asked, ['[data-livefig]', '[data-restore]']);
  const h0 = await figmaHooks({ avatar: () => '<i></i>', nameOf: () => 'You', ago: () => '1m', showTgl: () => '' }); assert.match(h0.entry(t, t.entries[0], ''), /^<div class="en"><i><\/i>/);
});

// a hand-off with everything it needs, as far as its words go: what Figma answers is `answer`
async function handOff({ next, answer = {}, saved = true, there = true, reach = null }) {
  const src = await readFile(new URL('../addon/figma-ui.js', import.meta.url), 'utf8'); const win = { __slAddons: [], __slFigma: { keepThread: async () => {}, openParts: async () => { if (answer instanceof Error) throw answer; return answer; } } };
  const el = { getBoundingClientRect: () => ({ top: 0, left: 0 }), querySelector: () => null }; const heard = {}; const out = { said: [], beside: [], toasts: [], cards: [] };
  const ctx = vm.createContext({ window: win, addEventListener: (n, f) => { heard[n] = f; }, removeEventListener() {}, location: { hostname: 'example.com' }, scrollY: 0, document: { querySelector: (q) => (there && q === '#part' ? el : null) }, performance: { getEntriesByType: () => [] }, console, setTimeout: () => 0, clearTimeout() {} });
  vm.runInContext(src, ctx); const t = { id: 'tmp_1', selector: '#part', entries: [{ id: 'e' }] }; const btn = { classList: { add() {}, remove() {} } };
  const h = win.__slAddons.find((x) => x.name === 'figma').setup({ api: async () => ({}), apiBase: 'https://example.com', bridged: false, next, state: { threads: [t] }, patches: {}, $: () => btn, esc: String, touch: () => false, load: () => Promise.resolve(), root: { querySelector: () => btn }, reach: reach && { of: () => reach, label: () => 'All cards blocks' },
    selsOf: (x) => [x.selector], labelFor: () => 'A part', saveDraft: async () => { if (saved) t.id = 't1'; return saved; }, toast: (w) => out.toasts.push(w), startCard: (w) => out.cards.push(w), render() {}, ...(next ? { say: (id, o) => out.said.push([id, structuredClone(o)]), note: (at, w) => out.beside.push([at === btn, w]) } : {}) });
  return { ...out, t, heard, go: () => h.handoff().open(t) };
}

test('the new interface: a hand-off says its work and its end in the part\'s card, and no passing message; what could not begin, beside the button', async () => {
  const x = await handOff({ next: true, answer: { answered: true, pasted: true, live: true } }); const first = x.go(); await x.go(); await first;
  assert.deepEqual(x.said, [['tmp_1', { work: 'Opening in Figma…' }], ['t1', { work: 'Opening in Figma…' }], ['t1', { note: 'Opened in Figma. Edits there show here.' }]]);
  assert.equal(x.beside.length, 1); assert.ok(x.beside[0][0], 'at its button'); assert.match(x.beside[0][1], /^Opening in Figma… One moment/); assert.deepEqual(x.toasts, []);
  x.heard['sl-figma-linked']({ detail: { threadId: 't1', linked: 4, total: 4 } }); assert.deepEqual(x.said.at(-1), ['t1', { note: 'In Figma: 4 of 4 layers linked to the page.' }]); assert.deepEqual(x.toasts, []);
  const gone = await handOff({ next: true, there: false }); await gone.go(); assert.deepEqual(gone.beside, [[true, 'This part is not on the page now.']]); assert.deepEqual(gone.said, []);
  const steps = await handOff({ next: true, answer: { answered: true, said: { says: 'Press it there.', steps: ['Press ⌘V in Figma'] } } }); await steps.go(); assert.equal(steps.cards.length, 1); assert.deepEqual(steps.said.at(-1), ['t1', {}], 'its line of work ends'); assert.deepEqual(steps.toasts, []);
  const none = await handOff({ next: true, answer: {} }); await none.go(); assert.match(none.cards[0], /did not answer for Figma/); assert.deepEqual(none.said.at(-1), ['t1', {}]); assert.deepEqual(none.toasts, []);
  const no = await handOff({ next: true, saved: false }); await no.go(); assert.deepEqual(no.said, [['tmp_1', { work: 'Opening in Figma…' }], ['tmp_1', {}]], 'the comment was not saved: over');
  const bad = await handOff({ next: true, answer: new Error('no way') }); await bad.go(); assert.deepEqual(bad.said.at(-1), ['t1', { failed: { what: 'This part did not open in Figma.', why: 'no way' } }]);
});

test('today\'s interface: the same hand-off in passing messages, as before', async () => {
  const x = await handOff({ next: false, answer: { answered: true, pasted: true, live: true }, reach: { level: 'block' } }); await x.go();
  assert.deepEqual(x.toasts, ['Opening in Figma… Styles you change there go to all cards blocks.', 'Opened in Figma. Edits there show here. Styles you change there go to all cards blocks.']);
  const steps = await handOff({ next: false, answer: { answered: true, said: { says: 'Press it there.', steps: ['Press ⌘V in Figma'] } } }); await steps.go(); assert.deepEqual(steps.toasts, ['Opening in Figma…', ' ']); assert.equal(steps.cards.length, 1);
  const gone = await handOff({ next: false, there: false }); await gone.go(); assert.deepEqual(gone.toasts, ['This part is not on the page now.']);
});
