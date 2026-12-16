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
// Skills plugged into Stardust Live (skills.mjs): the audiences slot, a skill pinned to a commit, what a browser sized kept as the page's data.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { skillOf, audiencesOf, clickOk } from '../src/skills.mjs';
import { signalsText } from '../src/signals.mjs';
import { makeCtx, post, PID } from './helpers.mjs';

const SKILL = { id: 'homepage-cohorts', slot: 'audiences', kind: 'optel-cohorts', repo: 'owner/optel-skills', ref: 'ca9c36c', label: 'Homepage cohorts',
  files: { client: 'optel-client.js', size: 'skills/homepage-cohorts/scripts/size-core.js', rules: 'skills/homepage-cohorts/engine/cohort-rules.js' } };
const SIZED = { skill: { id: 'homepage-cohorts', repo: 'owner/optel-skills', ref: 'ca9c36c' }, source: { domain: 'www.example.com', path: '/loans.html', start: '2026-11-15T00:00:00Z', end: '2026-12-15T00:00:00Z' },
  facts: { views: 163000, sampled: 1630, didNothing: 0.72, days: 30 },
  audiences: [{ id: 'campaign', label: 'Clicked an ad or campaign link', share: 0.78, views: 127100, sampled: 1271, didNothing: 0.84, goalRate: 0.02, goal: 'ask for a quote', experience: 'Prospect: answer & act', topClicks: [{ label: '/loans/refinance.html', share: 0.01 }] },
    { id: 'signed-in-before', label: 'Has signed in before', share: 0.012, sampled: 19, lowSample: true, didNothing: 0, topClicks: [{ label: 'online.example.com/', share: 0.89 }] }],
  flow: { nodes: ['from Mobile', 'Clicked an ad or campaign link', 'to Prospect'], links: [{ source: 'from Mobile', target: 'Clicked an ad or campaign link', value: 0.5 }] } };

describe('skills: an audiences skill plugged into a site', () => {
  test('a skill is checked: a known slot and kind, a GitHub repository pinned to a commit, its files as paths in it', () => {
    assert.deepEqual(skillOf(SKILL).files.size, SKILL.files.size);
    assert.match(skillOf({ ...SKILL, slot: 'magic' }).error, /plugs into one of: audiences/);
    assert.match(skillOf({ ...SKILL, ref: 'main' }).error, /pinned to a commit/);
    assert.match(skillOf({ ...SKILL, files: { ...SKILL.files, client: '../../etc/x.js' } }).error, /client file is a path/);
    assert.match(skillOf({ ...SKILL, files: { ...SKILL.files, client: 'https://evil.example/x.js' } }).error, /client file is a path/); });
  test('installed for the page\'s site, listed, removed', async () => {
    const ctx = makeCtx({}); assert.deepEqual((await post(ctx, 'skills', {})).body.skills, []);
    const r = await post(ctx, 'skills/install', { skill: SKILL }); assert.equal(r.body.skills[0].id, 'homepage-cohorts'); assert.equal(r.body.skills[0].ref, 'ca9c36c');
    assert.equal((await post(ctx, 'skills', {})).body.skills.length, 1); assert.equal((await post(ctx, 'skills/install', { skill: { ...SKILL, ref: 'main' } })).status, 400);
    assert.deepEqual((await post(ctx, 'skills/remove', { id: 'homepage-cohorts' })).body.skills, []); });
  test('the browser gets the page\'s production domain, path and key; without a key it is told so', async () => {
    const ctx = makeCtx({}); const r = await post(ctx, 'optel/access', {}); assert.equal(r.body.error, 'nokey'); assert.equal(r.body.key, undefined);
    await ctx.store.put(`optelkey:${r.body.domain}`, { key: 'k'.repeat(36) }); assert.equal((await post(ctx, 'optel/access', {})).body.key, 'k'.repeat(36)); });
  test('what a browser sized is kept as the page\'s data, trimmed, and is what a run cites', async () => {
    const ctx = makeCtx({}); const r = await post(ctx, 'variants/audiences', { data: { ...SIZED, audiences: [...SIZED.audiences, { id: '', label: 'no id', share: 0.1 }, { id: 'x', label: 'bad share', share: 4 }] } });
    assert.equal(r.body.audiences, 2); const kept = await ctx.store.get(`variantsdata:${PID}`); assert.equal(kept.kind, 'audiences');
    const t = signalsText(kept); assert.match(t, /^Audiences of www\.example\.com\/loans\.html from its real traffic \(homepage-cohorts, 2026-11-15 to 2026-12-15\): 163000 views \(1630 sampled\); 72% did nothing on the page\./);
    assert.match(t, /- Clicked an ad or campaign link: 78% of views \(1271 sampled\); 84% did nothing; 2% reach its goal \(ask for a quote\); top clicks: \/loans\/refinance\.html 1%; the experience it is for: Prospect: answer & act\./);
    assert.match(t, /- Has signed in before: 1% of views \(19 sampled, too few to judge\)/);
    assert.equal(audiencesOf({ audiences: [] }), null); assert.equal((await post(ctx, 'variants/audiences', { data: { audiences: [] } })).status, 400); });
  test('the clicks a brief gets: consent, cookie and dialog clicks, undefined, a picture\'s path and generated classes left out; words, labels and pages kept', () => {
    const top = ['#ensAcceptAll', 'undefined', 'button', 'nav button', '/content/dam/site/icons/close_16px.png', 'button.sc-fbNZEX', '#container-9fae63 a', '/en/sign-in.html', 'header button.arrow', 'Get a quote'];
    assert.deepEqual(top.filter(clickOk), ['/en/sign-in.html', 'header button.arrow', 'Get a quote']);
    const d = audiencesOf({ audiences: [{ id: 'a', label: 'A', share: 0.5, topClicks: top.map((label) => ({ label, share: 0.1 })) }] });
    assert.deepEqual(d.audiences[0].topClicks.map((c) => c.label), ['/en/sign-in.html', 'header button.arrow', 'Get a quote']); });
});
