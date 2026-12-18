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
// What the page says after a part was handed to Figma (handoff.mjs): what happened, and what to do when Figma did not take it by itself.
// The server knows why (it may not press keys on this Mac, the plugin is not running, Figma did not open, it is not this Mac's server):
// the page says it, in steps that stay; a click that seems to do nothing is never the answer.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHandler } from '../../server/src/handlers.mjs';
import { makeCtx, URL_ATTEND } from '../../server/test/helpers.mjs';
import { handoffSaid, handoffBoth } from '../src/handoff.mjs';
import { figmaModule } from '../src/module.mjs';

const LOCAL = { parts: 1, pluginName: 'Stardust Live', local: true };

test('this Mac may not press keys, and the plugin is not running: paste it yourself, start the plugin first, and how to let it paste by itself', () => {
  const s = handoffSaid({ ready: true, pasted: false, count: 0, plugin: false, why: 'no Accessibility permission for keystrokes' }, LOCAL);
  assert.equal(s.state, 'paste'); assert.equal(s.says, 'Figma did not take the part by itself: Stardust may not press keys or use menus on this Mac yet.');
  assert.deepEqual(s.needs, ['plugin', 'paste', 'accessibility']);
  assert.equal(s.steps[0], 'Start the Stardust Live plugin in Figma (Plugins › Development › Stardust Live), so your edits come back here: it is not running.');
  assert.equal(s.steps[1], 'Then press ⌘V in Figma: the part is on the clipboard.');
  assert.match(s.steps[2], /^To paste by itself next time, give the app that runs Stardust's server \(Node, or the terminal it was started from\) the Accessibility permission: System Settings › Privacy & Security › Accessibility\.$/);
});
test('opened and linked: one line, nothing to do; opened with the plugin not running: how to see the edits', () => {
  assert.deepEqual(handoffSaid({ ready: true, pasted: true, count: 1, plugin: true, live: true }, LOCAL), { state: 'opened', says: 'Opened in Figma. Edits there show here.', steps: [], needs: [] });
  assert.equal(handoffSaid({ ready: true, pasted: true, count: 3, plugin: true, live: true }, { ...LOCAL, parts: 3 }).says, 'Opened 3 parts in Figma. Edits there show here.');
  const s = handoffSaid({ ready: true, pasted: true, count: 1, plugin: false, live: false }, LOCAL); assert.equal(s.state, 'not-live'); assert.equal(s.says, 'Opened in Figma.');
  assert.deepEqual(s.steps, ['Start the Stardust Live plugin in Figma (Plugins › Development › Stardust Live), so your edits there show here: it is not running.']); assert.deepEqual(s.needs, ['plugin']);
});
test('the plugin running, the paste not landing: only the paste is asked for; Figma not opening: open it first', () => {
  const s = handoffSaid({ ready: true, pasted: false, count: 0, plugin: true, why: 'the paste did not land in Figma' }, LOCAL);
  assert.equal(s.says, 'Figma did not take the part by itself: the paste did not land on the canvas.'); assert.deepEqual(s.needs, ['paste']); assert.deepEqual(s.steps, ['Press ⌘V in Figma: the part is on the clipboard.']);
  const o = handoffSaid({ ready: true, pasted: false, count: 0, plugin: false, why: 'Figma Desktop did not open' }, LOCAL);
  assert.deepEqual(o.needs, ['figma', 'plugin', 'paste']); assert.equal(o.steps[0], 'Open Figma Desktop.');
  const part = handoffSaid({ ready: true, pasted: false, count: 1, plugin: true, why: 'you left Figma: the rest waits on the page' }, { ...LOCAL, parts: 3 });
  assert.equal(part.says, 'Opened 1 of 3 parts in Figma: you left Figma before it was done.');
});
test('a server that is not on this Mac: the part waits on the clipboard, the plugin is a thing to check, and why Figma did not open by itself', () => {
  const r = { ready: false, pasted: false, why: 'Figma opens by itself only with the local server', file: { key: 'abc', name: 'Campaign' } };
  const s = handoffSaid(r, { parts: 1, pluginName: 'Stardust', local: false });
  assert.equal(s.says, 'Copied for Figma.'); assert.equal(s.steps[0], 'Start the Stardust plugin in Figma (Plugins › Development › Stardust), if it is not running, so your edits come back here.');
  assert.equal(s.steps[1], 'Then press ⌘V in “Campaign”: the part is on the clipboard.');
  assert.equal(s.steps[2], 'Figma opens and pastes by itself only with Stardust\'s server running on this Mac.');
  // the page's own copy did not go through (the browser refused the clipboard): never "copied"
  const no = handoffSaid(r, { parts: 1, local: false, copied: false }); assert.equal(no.state, 'failed'); assert.equal(no.steps[1], 'The part did not reach the clipboard: press the Figma button again.'); assert.ok(!no.steps.some((x) => /⌘V/.test(x)));
  assert.equal(handoffSaid({ ready: true, pasted: false, count: 0, plugin: true, why: 'could not write the clipboard' }, LOCAL).steps[0], 'The part did not reach the clipboard: press the Figma button again.');
  const both = handoffBoth(r, { local: false }); assert.equal(both.said.state, 'paste'); assert.equal(both.saidNoCopy.state, 'failed');
});
test('every answer has words, and none is silent or only a code', () => {
  for (const r of [{}, null, { error: 'spawn failed' }, { ready: true, pasted: false, why: 'Figma is not in front (Safari)' }, { ready: false }]) for (const local of [true, false]) { const s = handoffSaid(r, { local });
    assert.ok(s.says.length > 10 && /[.!]$/.test(s.says), JSON.stringify(r)); assert.ok(s.steps.length >= 1, 'something to do'); assert.ok(s.steps.every((x) => /\.$/.test(x))); }
});
test('the hosted route answers with the words too', async () => {
  const h = createHandler({ modules: [figmaModule()] });
  const r = await h({ method: 'POST', route: 'figma/open', body: { url: URL_ATTEND, parts: [{ cap: 'c1234567', html: '(figh2d)x(/figh2d)', label: 'Hero' }] }, query: {}, local: true }, makeCtx());
  assert.equal(r.status, 200); assert.equal(r.body.ready, false); assert.equal(r.body.said.says, 'Copied for Figma.'); assert.ok(r.body.said.steps.length === 3 && r.body.saidNoCopy.state === 'failed');
});
