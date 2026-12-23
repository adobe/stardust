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

async function figmaHooks({ touch = false, bridged = true, next = false, asked = null, said = null, toasted = null, patches = {}, heard = null, lined = null, noted = null, threads = [], button = null } = {}) {
  const src = await readFile(new URL('../addon/figma-ui.js', import.meta.url), 'utf8'); const win = { __slAddons: [] };
  const ctx = vm.createContext({ window: win, addEventListener(name, fn) { if (heard) heard[name] = fn; }, removeEventListener() {}, location: { hostname: 'example.com' }, document: {}, performance: { getEntriesByType: () => [] }, console });
  vm.runInContext(src, ctx); const a = win.__slAddons.find((x) => x.name === 'figma'); assert.ok(a, 'the add-on registers itself');
  return a.setup({ api: async () => ({}), apiBase: 'https://example.com', bridged, next, state: { threads }, patches, $: (q) => { asked?.push(q); return button; }, esc: String, touch: () => touch, load: () => Promise.resolve(), reach: null, bridge: async () => ({}),
    selsOf: () => [], toast: (words, ms) => { toasted?.push([words, ms]); }, ...(said ? { say: (id, o, ms) => { said.push([id, o, ms]); } } : {}), ...(lined ? { line: (html, ms) => { lined.push([html, ms]); } } : {}), ...(noted ? { note: (at, words) => { noted.push([at, words]); } } : {}),
    avatar: () => '<span class="av"></span>', nameOf: () => 'You', ago: () => 'now', showTgl: (attrs, on, label = 'Show') => `<button class="sh" ${attrs}>${label}</button>` });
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

// The new interface, the card and the panel (docs/NEXT.md): an entry is its body only, and what is said about a comment is said in
// its card through the kit's say; with the new interface off both are as they were
const SESSION = { id: 'e_1', author: 'designer', at: '2026-01-01T10:00:00Z', text: 'Refined in Figma', figma: { cap: 'c1', live: false, edits: 3, minutes: 2, lines: ['font-size 40 → 52px', 'color #111 → #222'], removed: [{ n: '4', label: 'Badge <b>', cap: 'c1' }] }, proposal: { id: 'p_1' } };

test('in the new interface the entry is its body: no face, no name, no time; its lines, and Restore as a quiet link', async () => {
  const t = { id: 't_1', entries: [SESSION] };
  const h = await figmaHooks({ next: true, patches: { p_1: {} } }); const html = h.entry(t, SESSION, '');
  assert.match(html, /^<div class="nx-entry"><p class="nx-entry-h">Refined in Figma<\/p>/); assert.doesNotMatch(html, /class="av"|<time|class="who"|<ul/);
  assert.match(html, /<p class="nx-val">font-size 40 → 52px<\/p><p class="nx-val">color #111 → #222<\/p>/); assert.match(html, /<p class="nx-note">3 edits · 2 min<\/p>/);
  assert.match(html, /<div class="nx-links"><button type="button" class="nx-btn sm" data-restore="4" data-entry="e_1"[^>]*>Restore Badge <b><\/button><\/div><\/div>$/);
  assert.equal(h.entry(t, { id: 'e_2', author: 'designer', text: 'hello' }, ''), null);
  // a session still live: said so, with its way off the page; folded, one muted line and no switch
  const live = { ...SESSION, id: 'e_3', proposal: undefined, figma: { ...SESSION.figma, live: true, removed: [] } };
  assert.match(h.entry(t, live, ''), /Refining in Figma[\s\S]*data-livefig="e_3"[^>]*>Take it off the page<\/button>/); assert.equal(h.toggle(t, live), '<p class="nx-note">Refining in Figma</p>');
  // with the new interface off: the entry and the folded card's switch as they were
  const old = await figmaHooks(); const was = old.entry(t, live, '');
  assert.match(was, /^<div class="en"><span class="av"><\/span><div class="b"><div class="who"><b>You<\/b><span class="src">Refining in Figma<\/span><time>now<\/time>/); assert.match(old.toggle(t, live), /^<button class="sh" data-livefig="e_3">Refining in Figma<\/button>$/);
});

test('what the hand-off says about a comment goes to its card in the new interface, and is the same toast with it off', async () => {
  const comment = { id: 't_1', selector: 'h1', entries: [] };
  const said = []; const quiet = []; await (await figmaHooks({ next: true, said, toasted: quiet })).handoff().open(comment, { from: 'comment' });
  assert.deepEqual(said, [['t_1', 'This part is not on the page now.', 3000]]); assert.deepEqual(quiet, []);
  const toasted = []; await (await figmaHooks({ toasted })).handoff().open(comment, { from: 'comment' }); assert.deepEqual(toasted, [['This part is not on the page now.', 3000]]);
  // a kit that says it is the new interface and has no say (an older overlay): the toast
  const older = []; await (await figmaHooks({ next: true, toasted: older })).handoff().open(comment, { from: 'comment' }); assert.deepEqual(older, [['This part is not on the page now.', 3000]]);
});

test('in the new interface the add-on raises no toast: a part that is gone is a note beside the button, what Figma reports is in the comment\'s card or on the toolbar\'s line', async () => {
  const comment = { id: 't_1', selector: 'h1', entries: [{ id: 'e_1', author: 'designer', figma: { cap: 'cap_1', live: false } }] }; const button = { classList: { add() {}, remove() {} } };
  // the part is not on the page: beside the Figma button, when the kit has a note and there is a button; no toast, nothing in the card
  { const said = []; const noted = []; const toasted = []; await (await figmaHooks({ next: true, said, noted, toasted, button })).handoff().open(comment, { from: 'comment' });
    assert.deepEqual(noted, [[button, 'This part is not on the page now.']]); assert.deepEqual(said, []); assert.deepEqual(toasted, []); }
  // closed in Figma, and the layers linked: in the card of the comment whose session holds that capture
  { const said = []; const lined = []; const toasted = []; const heard = {}; await figmaHooks({ next: true, said, lined, toasted, heard, threads: [comment] });
    heard['sl-figma-closed']({ detail: { cap: 'cap_1', label: 'A heading · example.com' } }); heard['sl-figma-linked']({ detail: { cap: 'cap_1', linked: 3, total: 4, unlinked: 1 } });
    assert.deepEqual(said.map((x) => [x[0], Object.keys(x[1]).join()]), [['t_1', 'note'], ['t_1', 'note']]); assert.equal(said[0][1].note, 'Closed in Figma: A heading. The page is unchanged.'); assert.match(said[1][1].note, /^In Figma: 3 of 4 layers linked to the page\. 1 is not: /);
    assert.deepEqual(lined, []); assert.deepEqual(toasted, []);
    // a capture no comment of this page holds: the toolbar's line, its words as text
    heard['sl-figma-closed']({ detail: { cap: 'cap_other', label: 'A <b>part</b>' } }); assert.deepEqual(lined, [['Closed in Figma: A <b>part</b>. The page is unchanged.', 5000]]); assert.deepEqual(toasted, []); }
  // with the new interface off: the two toasts, word for word, whatever the kit has
  { const said = []; const lined = []; const toasted = []; const heard = {}; await figmaHooks({ said, lined, toasted, heard, threads: [comment] });
    heard['sl-figma-closed']({ detail: { cap: 'cap_1', label: 'A heading · example.com' } }); heard['sl-figma-linked']({ detail: { cap: 'cap_1', linked: 4, total: 4 } });
    assert.deepEqual(toasted, [['Closed in Figma: A heading. The page is unchanged.', 5000], ['In Figma: 4 of 4 layers linked to the page.', 5000]]); assert.deepEqual(said, []); assert.deepEqual(lined, []); }
});
