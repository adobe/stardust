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
// A page read section by section (issues.mjs) when the visits were recorded on another markup, a copy of a live page: what they saw there may
// not be found here. How far they get is then a range, or not known; the question says so, and an answer that reads it as zero is not shown.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { issuesRun, surer } from '../src/issues.mjs';
import { makeCtx } from './helpers.mjs';

const FACTS = { title: 'Home', path: '/', days: 2, domain: 'example.com', estViews: 11200, bundles: 112, deviceShare: 0.64, device: 'desktop', channels: [], bounce: 0.17, consentShown: 0, cwv: {} };
const HERO = { n: 1, heading: 'Home loans', y: 152, h: 768, reach: 0.06, most: 0.91, clicks: null, text: 'Home loans' }; const HELP = { n: 2, heading: 'Help', y: 2190, h: 642, reach: null, clicks: null, text: 'Help' }; const SURE = { n: 3, heading: 'News', y: 3000, h: 300, reach: 0.4, clicks: null, text: 'News' };
const issue = (section, x) => ({ section, status: 'yellow', title: 'Hero', text: 'x', why: 'y', fix: 'z', probe: { kind: 'keep', locate: { text: 'Home' } }, ...x });
const run = async (input, issues = []) => { const asked = []; const llm = { messages: { stream: (p) => { asked.push(p); return (async function* () { yield { type: 'content_block_delta', delta: { type: 'text_delta', text: `<issues>${JSON.stringify({ summary: 's', issues })}</issues>` } }; })(); } } };
  let got = null; for await (const ev of issuesRun(makeCtx({ llm }), input).stream) if (ev.type === 'issues') got = ev; const c = asked[0].messages[0].content; return { got, says: typeof c === 'string' ? c : c.map((b) => b.text).join('\n'), system: asked[0].system.map((b) => b.text).join('\n') }; };

describe('a closer look at a page the visits do not fully fit', () => {
  test('the question gives a range as a range and says what is not known; never 0', async () => {
    const { says, system } = await run({ facts: { ...FACTS, unplaced: 0.14 }, sections: [HERO, HELP], curve: [[0, 1], [152, 0.06, 0.91]], viewport: 900 });
    assert.match(says, /152px between 6% and 91%/); assert.match(says, /reach between 6% and 91%/); assert.match(says, /reach not known \(what the visits saw could not be found on this page\)/);
    assert.match(says, /clicks: none found here \(14% of the clicks on the page could not be placed on a section\)/); assert.doesNotMatch(says, /reach 0%|today's page goes/); assert.match(system, /Not known is not zero/); });
  test('nothing found at all: said', async () => { const { says } = await run({ facts: FACTS, sections: [HELP], curve: [[0, 1]], viewport: 900 }); assert.match(says, /How far down they get is not known/); });
  test('a page whose visits all fit is asked as before', async () => { const { says, system } = await run({ facts: FACTS, sections: [SURE], curve: [[0, 1], [3000, 0.4]], viewport: 900 });
    assert.match(says, /3000px 40%/); assert.match(says, /reach 40%/); assert.match(says, /clicks: none\n/); assert.doesNotMatch(system, /Not known is not zero/); });
  test('an answer that says more than is known is not shown; the others are', async () => {
    const list = [issue(1, { text: '0% of visitors reach the hero.' }), issue(1, { text: 'Only 6% of visitors see the hero.' }), issue(2, { text: 'Nobody gets to the help links.' }), issue(2, { probe: { kind: 'reach', locate: { text: 'Help' }, red: 0.2, yellow: 0.4 } }),
      issue(1, { title: 'Four slides', text: 'Four slides share one place; the first product is hard to find.' }), issue(1, { title: 'Hero', text: 'Between 6% and 91% of visitors see the hero.' }), issue(3, { title: 'News', text: '40% of visitors reach the news.', probe: { kind: 'reach', locate: { text: 'News' }, red: 0.2, yellow: 0.5 } })];
    const { got } = await run({ facts: FACTS, sections: [HERO, HELP, SURE], curve: [[0, 1]], viewport: 900 }, list); assert.deepEqual(got.issues.map((i) => i.text), list.slice(4).map((i) => i.text)); });
  test('a number that is not about how far they get stays', () => { assert.ok(surer({ status: 'yellow', title: 'Quick links', text: '16% of visits leave without a click.', why: 'The rate is 5.50% and 60% is on phones.' }, HERO)); });
});
