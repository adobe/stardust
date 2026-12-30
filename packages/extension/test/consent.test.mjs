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
// The person's yes to what is sent (consent.js): none at first; kept with the version of the words; other words, the package's or the deployment's,
// ask again; taken back; a test build has its own from the start, unless a test asks. And the window says what it must
import { test } from 'node:test'; import assert from 'node:assert/strict'; import { readFile } from 'node:fs/promises';
import { createConsent, WORDS } from '../consent.js';

const store = () => { let kept = {}; return { get: async (k) => (k in kept ? { [k]: kept[k] } : {}), set: async (o) => { Object.assign(kept, o); }, remove: async (k) => { delete kept[k]; }, all: () => kept }; };
const make = (file, config = {}, st = { local: store(), session: store() }) => { globalThis.fetch = async (u) => { assert.equal(u, 'ext/consent.json'); return file ? { ok: true, json: async () => file } : { ok: false }; };
  return { st, c: createConsent({ api: { storage: st, runtime: { getURL: (f) => `ext/${f}` } }, config: async () => config, now: () => '2026-01-05T10:00:00.000Z' }) }; };

test('no yes at first; given, it is kept with when and to which words; taken back, there is none', async () => { const { c, st } = make({ words: 3 });
  assert.equal(await c.given(), false); assert.equal((await c.state()).at, null); await c.give(); assert.equal(await c.given(), true); assert.deepEqual(st.local.all().consent, { v: `${WORDS}.3`, at: '2026-01-05T10:00:00.000Z' });
  assert.equal((await c.state()).at, '2026-01-05T10:00:00.000Z'); await c.take(); assert.equal(await c.given(), false); });
test('a yes to other words is none: the deployment\'s changed, or the package\'s', async () => { const { c, st } = make({ words: 1 }); await c.give(); const later = make({ words: 2 }, {}, st).c; assert.equal(await later.given(), false); assert.equal((await later.state()).at, null);
  await st.local.set({ consent: { v: '0.1', at: 'x' } }); assert.equal(await make({ words: 1 }, {}, st).c.given(), false); });
test('without the deployment\'s file, or with a broken one, it still asks', async () => { const { c } = make(null); assert.equal(await c.given(), false); const s = await c.state(); assert.deepEqual([s.model, s.sends, s.more, s.privacy], ['', [], '', '']); await c.give(); assert.equal(await c.given(), true); });
test('a test build has it from the start, unless a test asks for the window', async () => { const { c, st } = make({ words: 1 }, { testHosts: 'all' }); assert.equal(await c.given(), true); await st.session.set({ 'consent:ask': true }); assert.equal(await c.given(), false); });
test('what the deployment says is text of a sane length, its privacy policy an https address', async () => { const { c } = make({ words: 1, model: 'M', sends: ['How: x', 5, '', 'y'.repeat(900)], more: 'n', privacy: 'javascript:alert(1)' }); const s = await c.state();
  assert.equal(s.model, 'M'); assert.equal(s.sends.length, 2); assert.equal(s.sends[1].length, 300); assert.equal(s.privacy, ''); assert.equal((await make({ privacy: 'https://example.com/privacy' }).c.state()).privacy, 'https://example.com/privacy'); });
test('the window names what is sent, that a model gets it, and how to stop; a yes and a no', async () => { const html = await readFile(new URL('../consent.html', import.meta.url), 'utf8');
  for (const w of ['its address, its content', 'pictures of it', 'What you ask for', 'what you attach', 'usage data', 'name and email', 'an AI model', 'export or delete', 'id="yes"', 'id="no"', 'id="privacy"']) assert.ok(html.includes(w), w); });
test('nothing goes for a page without it: the overlay is not put in, the bridge\'s question gets a no, a click and a sign-in ask first', async () => { const src = await readFile(new URL('../background.js', import.meta.url), 'utf8');
  assert.match(src, /async function injectNow\(tabId, opts\) \{ if \(!\(await consent\.given\(\)\)\) return;/); assert.match(src, /const mayHave = async[^\n]*!\(await consent\.given\(\)\)\) return false/); assert.match(src, /m\.hello === 'again'[^\n]*\? consent\.given\(\)/);
  assert.match(src, /if \(m\.signin\) consent\.given\(\)/); });
