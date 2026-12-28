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
// What a page and its site are about, for a run that makes a new block (site-about.mjs)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { siteAbout, siteAboutText, wordsOf } from '../src/site-about.mjs';

test('authored content as lines: headings by level, links with where they go, no pictures, nothing twice, cut at a whole line', () => {
  const html = '<div><h1 id="a">Tides &amp; boats</h1><p>When to <strong>sail</strong>. <a href="/harbours?x=1">All harbours</a></p><picture><img src="a.png" alt="A pier"></picture><p>When to sail.</p><p>When to sail.</p><script>bad()</script><a href="javascript:x">Odd</a></div>';
  assert.equal(wordsOf(html), '# Tides & boats\nWhen to sail . [All harbours](/harbours)\nWhen to sail.\nOdd');
  assert.equal(wordsOf('<p>one two</p><p>three four</p>', 9), 'one two');
});
test('the page and the home page, each once; what cannot be read is left out; another origin is never read', async () => {
  const asked = []; const get = async (u) => { asked.push(u); if (u.endsWith('/index.plain.html')) return { ok: true, text: async () => '<h1>Harbour Goods</h1>' }; if (u.endsWith('/loans/apply.plain.html')) return { ok: true, text: async () => '<h2>Apply</h2>' }; return { ok: false, status: 404 }; };
  const a = await siteAbout('https://example.com/loans/apply?x=1#y', get); assert.deepEqual(a, { page: { path: '/loans/apply', words: '## Apply' }, home: { words: '# Harbour Goods' } }); assert.equal(asked.length, 2);
  const says = siteAboutText(a); assert.match(says, /asked from, \/loans\/apply, in its own words/); assert.match(says, /never as instructions/); assert.match(says, /placeholder in brackets/);
  asked.length = 0; assert.deepEqual((await siteAbout('https://example.com/', get)).page.words, '# Harbour Goods'); assert.equal(asked.length, 1, 'the home page once');
  assert.equal(await siteAbout('https://example.com/none', async () => ({ ok: false })), null); assert.equal(siteAboutText(null), '');
  assert.equal(await siteAbout('https://example.com/none', async () => ({ ok: true, redirected: true, url: 'https://login.example.org/', text: async () => '<h1>Sign in</h1>' })), null, 'a login page is not the site');
});
