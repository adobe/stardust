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
// A block's evidence read on a site of any size (block-evidence.mjs readHours, hourViews; the routes block/evidence and block/evidence/keep):
// the hourly files are read newest first, each as it comes, within a time that fits a run, and what the read covered is kept and said. A
// production site with heavy traffic writes tens of MB an hour (a copy whose production site is very large): the read ends with the hours
// it had time for and says so; a read that keeps nothing says why. And a block's own findings: what was clicked on the live site is placed
// on the copy's own blocks (place.mjs), so a block gets its own findings where the live site's markup names its parts otherwise.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { hourViews, readHours, windowOf, windowSays, windowDays, blockRead, blockFriction, livePaths, READ } from '../src/block-evidence.mjs';
import { makeCtx, post } from './helpers.mjs';

const T = new Date().toISOString(); const DOMAIN = 'www.example.com'; const HOUR = 3600e3;
const view = (path, clicks = [], ua = 'desktop:windows', more = {}) => ({ id: Math.random().toString(36).slice(2), host: DOMAIN, time: T, timeSlot: T, url: `https://${DOMAIN}${path}`, userAgent: ua, weight: 100,
  events: [{ checkpoint: 'enter', timeDelta: 1 }, ...clicks.map(([source, target]) => ({ checkpoint: 'click', source, ...(target ? { target } : {}) }))], ...more });
// a file as the usage data serves it, in chunks of any size (a chunk can end inside a string, an escape or a character of several bytes)
const streamOf = (text, chunk = 97) => { const bytes = new TextEncoder().encode(text); let at = 0; return new Response(new ReadableStream({ pull(c) { if (at >= bytes.length) { c.close(); return; } c.enqueue(bytes.slice(at, at + chunk)); at += chunk; } }), { status: 200 }); };
const wantedIn = (paths) => (u) => { try { return paths.includes(new URL(u).pathname); } catch { return false; } };

describe('one hourly file, read as it comes', () => {
  const tricky = [view('/a', [['.cards a', `https://${DOMAIN}/x`]]), view('/b', [['a{b}"c\\', 'https://x.test/}{']]), view('/a', [['.título "é" — 日本 {', '']], 'mobile:ios', { note: 'braces } in { strings ] and \\" escapes \\\\' }), view('/c'), view('/a/', [], 'bot')];
  test('only the wanted pages\' views are parsed, whatever the chunks cut through; the rest is counted and let go', async () => {
    const text = JSON.stringify({ rumBundles: tricky }); const want = tricky.filter((b) => new URL(b.url).pathname === '/a');
    for (const chunk of [1, 2, 3, 7, 64, 97, 1024, text.length + 10]) { const r = await hourViews(streamOf(text, chunk), wantedIn(['/a'])); assert.deepEqual(r.views, want, `chunks of ${chunk}`); assert.equal(r.total, tricky.length); assert.equal(r.bytes, new TextEncoder().encode(text).length); }
    assert.deepEqual((await hourViews(streamOf('{"rumBundles":[]}'), () => true)).views, []); assert.deepEqual((await hourViews(streamOf(text), () => { throw new Error('x'); })).views, [], 'a test that throws keeps nothing');
    // (a file with spaces and other keys around the views, as another writer would make it)
    const spaced = `{ "meta": {"a": {"b": 1}}, "rumBundles" : [ ${tricky.map((b) => JSON.stringify(b, null, 1)).join(' ,\n')} ] }`; assert.deepEqual((await hourViews(streamOf(spaced, 11), wantedIn(['/a']))).views, want);
  });
  test('a response with no stream to read (an older host) is read whole, the same answer', async () => { const text = JSON.stringify({ rumBundles: tricky });
    const r = await hourViews({ json: async () => JSON.parse(text) }, wantedIn(['/b'])); assert.deepEqual(r.views.map((b) => b.url), [`https://${DOMAIN}/b`]); assert.equal(r.total, 5); });
  test('an hour of a very large site (some 37 MB, 15,000 views): streamed in 64 KB pieces, never built as one text, its few wanted views kept', async () => {
    const pad = 'x'.repeat(2300); const N = 15000; const enc = new TextEncoder(); let i = 0; let sent = 0;
    const body = new ReadableStream({ pull(c) { if (i > N) { c.close(); return; } let part = i === 0 ? '{"rumBundles":[' : '';
      for (let k = 0; k < 26 && i < N; k += 1, i += 1) part += `${i ? ',' : ''}${JSON.stringify(view(i % 500 === 7 ? '/en/products/a' : `/other/${i}`, [['.teaser a', `https://${DOMAIN}/y`]], 'desktop', { pad }))}`;
      if (i >= N) { part += ']}'; i += 1; } const b = enc.encode(part); sent += b.length; c.enqueue(b); } });
    const t0 = Date.now(); const r = await hourViews(new Response(body), wantedIn(['/en/products/a'])); const ms = Date.now() - t0;
    assert.equal(r.total, N); assert.equal(r.views.length, 30); assert.ok(r.bytes === sent && sent > 36e6, `${Math.round(sent / 1e6)} MB`); assert.ok(ms < 20000, `${ms} ms`); });
});

describe('the hours read: newest first, in stages, within a time that fits a run', () => {
  // a site whose every hourly file takes `secs` of the clock and holds `per` wanted views
  const site = ({ secs = 0, per = 0, status = () => 200, fail = () => false } = {}) => { const clock = { t: Date.UTC(2026, 0, 15, 10, 30) }; const asked = [];
    const fetch = async (u) => { asked.push(u); clock.t += secs * 1000; const k = asked.length - 1; if (fail(k)) throw new Error('fetch failed'); const st = status(k); if (st !== 200) return new Response('', { status: st });
      return streamOf(JSON.stringify({ rumBundles: [...Array.from({ length: per }, () => view('/a')), view('/not-wanted')] }), 4096); };
    return { clock, asked, read: (o = {}) => readHours({ url: (d) => `https://data.test/${d.toISOString().slice(0, 13)}`, wanted: wantedIn(['/a']), fetch, now: clock.t, clock: () => clock.t, lanes: 1, ...o }) }; };
  test('a very large site: the read ends when its time is up, with the hours it read, and says so in plain words', async () => {
    const s = site({ secs: 2, per: 3 }); const w = await s.read({ budgetMs: 40000 });
    assert.deepEqual([w.ended, w.hours, w.of, w.failed, w.views.length], ['time', 20, 24, 0, 60]); assert.equal(w.ms, 40000); assert.equal(s.asked.length, 20);
    assert.equal(windowOf(w).says, 'the usage data was too large to read in time: read 20 of 24 hours'); assert.equal(windowDays(w), 1);
    assert.equal(s.asked[0], 'https://data.test/2026-01-15T10', 'the current hour first'); assert.equal(s.asked[1], 'https://data.test/2026-01-15T09'); assert.equal(s.asked[19], 'https://data.test/2026-01-14T15');
    const none = await site({ secs: 50 }).read({ budgetMs: 40000 }); assert.deepEqual([none.ended, none.hours], ['time', 1]); // (a file already asked for is read to its end here: the alarm ends it on a real clock)
    assert.equal(windowSays({ ended: 'time', hours: 0, of: 24, failed: 0 }), 'the usage data could not be read in time: none of 24 hours');
  });
  test('or when it has read as much as one read should take: the files in hand are finished, no more are asked', async () => { const s = site({ per: 1 }); const w = await s.read({ maxBytes: 2000, lanes: 2 });
    assert.equal(w.ended, 'size'); assert.ok(w.hours >= 2 && w.hours <= 6 && w.bytes >= 2000, `${w.hours} hours, ${w.bytes} bytes`); assert.equal(s.asked.length, w.hours); assert.equal(windowOf(w).says, `the usage data was too large to read whole: read ${w.hours} of 24 hours`); assert.ok(READ.maxBytes <= 2e9); });
  test('enough views in the last day: no further back', async () => { const s = site({ per: 13 }); const w = await s.read();
    assert.deepEqual([w.ended, w.hours, w.of, w.views.length], ['enough', 24, 24, 312]); assert.equal(windowOf(w).says, 'read the last 24 hours of usage data'); assert.equal(s.asked.length, 24); });
  test('a quiet site: the week, then the month, each hour asked once', async () => { const s = site({ per: 1 }); const w = await s.read({ enough: 300 });
    assert.deepEqual([w.ended, w.hours, w.of, w.views.length], ['enough', 720, 720, 720]); assert.equal(new Set(s.asked).size, 720, 'no hour read twice');
    const q = await site({ per: 0 }).read(); assert.deepEqual([q.ended, q.hours, q.of, q.views.length], ['all', 720, 720, 0]); assert.equal(windowOf(q).says, 'read the last 30 days of usage data'); assert.equal(windowDays(q), 30);
    const wk = await site({ per: 2 }).read(); assert.deepEqual([wk.ended, wk.hours, wk.of], ['enough', 168, 168]); assert.equal(windowOf(wk).says, 'read the last 7 days of usage data'); });
  test('hours that fail are counted and said; an hour with no file is no failure; a key that is refused ends the read', async () => {
    const s = site({ per: 13, status: (k) => (k === 2 ? 500 : k === 5 ? 404 : 200), fail: (k) => k === 3 }); const w = await s.read();
    assert.deepEqual([w.ended, w.hours, w.failed], ['enough', 168, 2], 'two of the first 24 failed: the week was read for enough views'); assert.match(windowOf(w).says, /^read the last 7 days of usage data; 2 of those hours could not be read$/);
    const k = await site({ per: 13, status: (i) => (i === 1 ? 403 : 200) }).read(); assert.equal(k.ended, 'key'); assert.equal(windowOf(k).says, 'the usage data key was refused for this site: nothing was read'); assert.ok(k.hours <= 2);
  });
  test('several files at once, each still asked once; a real clock\'s alarm ends files that are still coming', async () => {
    const s = site({ per: 1 }); const w = await s.read({ lanes: 6, stages: [24, 48] }); assert.deepEqual([w.ended, w.hours, new Set(s.asked).size], ['all', 48, 48]);
    const slow = async (u, { signal }) => new Promise((ok, no) => { const t = setTimeout(() => ok(new Response('{"rumBundles":[]}', { status: 200 })), 5000); signal.addEventListener('abort', () => { clearTimeout(t); no(new Error('aborted')); }); });
    const t0 = Date.now(); const cut = await readHours({ url: () => 'https://data.test/x', wanted: () => true, fetch: slow, budgetMs: 150, lanes: 3 });
    assert.equal(cut.ended, 'time'); assert.equal(cut.hours, 0); assert.equal(cut.failed, 0, 'a file the alarm ended is not a failure'); assert.ok(Date.now() - t0 < 2000);
    assert.deepEqual(READ.stages, [24, 168, 720]); assert.ok(READ.budgetMs <= 60000, 'the read fits a run');
  });
  test('a window as kept: checked, its words made here', () => { const w = windowOf({ hours: 14, of: 24, failed: 1, ended: 'time', ms: 40123.4, says: 'whatever a browser sent' });
    assert.deepEqual(w, { hours: 14, of: 24, failed: 1, ended: 'time', ms: 40123, says: 'the usage data was too large to read in time: read 14 of 24 hours; 1 of those hours could not be read' });
    assert.deepEqual(windowOf({ hours: -3, of: 'x', ended: '<b>', ms: NaN }), { hours: 0, of: 0, failed: 0, ended: 'all', ms: 0, says: 'read the last 0 hours of usage data' }); });
});

describe('the server\'s read, through the route', () => {
  const HOST = 'main--demo--example.aem.page'; const seed = (more = {}) => ({ [`optelkey:${HOST}`]: { key: 'k' }, 'blockusage2:example/demo': { usage: { teaser: { total: 2 } }, where: { teaser: ['/a', '/b'] }, at: T }, ...more });
  const dead = (path, src, n) => Array.from({ length: n }, () => ({ id: Math.random().toString(36).slice(2), url: `https://${HOST}${path}`, time: T, timeSlot: T, userAgent: 'desktop:windows', weight: 100, events: [{ checkpoint: 'enter' }, { checkpoint: 'click', source: src }] }));
  const withFetch = async (fetch, run) => { const was = globalThis.fetch; const said = []; const err = console.error; globalThis.fetch = fetch; console.error = (...a) => said.push(a.join(' ')); try { return await run(said); } finally { globalThis.fetch = was; console.error = err; } };
  test('what the read covered is kept and given with the findings', async () => { const ctx = makeCtx({ seed: seed() });
    await withFetch(async () => streamOf(JSON.stringify({ rumBundles: [...dead('/a', '.cmp-teaser .cmp-teaser__image img', 12), ...dead('/b', '#home-signin-panel .option__item', 12)] }), 500), async () => {
      const r = await post(ctx, 'block/evidence', { block: 'teaser', read: true }); assert.equal(r.status, 200, JSON.stringify(r.body)); assert.equal(r.body.by, 'server'); assert.ok(r.body.read);
      assert.deepEqual([r.body.window.ended, r.body.window.hours, r.body.window.of], ['enough', 24, 24]); assert.equal(r.body.note, 'read the last 24 hours of usage data'); assert.ok(r.body.findings.some((f) => f.where.block === 'teaser'));
      assert.equal((await post(ctx, 'block/evidence', { block: 'teaser' })).body.note, 'read the last 24 hours of usage data', 'kept: asked again without a read'); }); });
  test('a site too large to read in the time given: read as far as the time went, kept, said and logged', async () => { let t = Date.UTC(2026, 0, 15, 10); const ctx = makeCtx({ seed: seed(), clock: () => t, env: { SL_BLOCK_READ_MS: '30000' } });
    await withFetch(async () => { t += 4000; return streamOf(JSON.stringify({ rumBundles: dead('/a', '.cmp-teaser .cmp-teaser__image img', 2) }), 500); }, async (said) => {
      const r = await post(ctx, 'block/evidence', { block: 'teaser', read: true }); assert.equal(r.status, 200); assert.equal(r.body.window.ended, 'time'); assert.ok(r.body.window.hours >= 6 && r.body.window.hours < 24, String(r.body.window.hours)); assert.ok(r.body.read, 'what was read is kept');
      assert.match(r.body.note, /^the usage data was too large to read in time: read \d+ of 24 hours$/); assert.ok(said.some((l) => /\[block evidence\] teaser: the usage data was too large to read in time/.test(l)), 'logged'); }); });
  test('nothing read is never silent: no key, a key refused, the browser\'s own failure, a block on no page', async () => {
    const none = makeCtx({ seed: { 'blockusage2:example/demo': { usage: {}, where: { teaser: ['/a'] }, at: T } } });
    await withFetch(async () => { throw new Error('no call expected'); }, async (said) => { const r = await post(none, 'block/evidence', { block: 'teaser', read: true }); assert.equal(r.body.read, null); assert.equal(r.body.window, undefined);
      assert.equal(r.body.note, `there is no usage data key for ${HOST}, in the browser or on the server: nothing was read`); assert.ok(said.some((l) => l.includes('[block evidence] teaser: there is no usage data key')));
      const b = await post(none, 'block/evidence', { block: 'teaser', read: true, browser: 'Lost the connection to Stardust. Try again.' }); assert.equal(b.body.note, `the browser could not read the usage data (Lost the connection to Stardust. Try again.), and there is no usage data key for ${HOST} on the server: nothing was read`);
      assert.equal((await post(none, 'block/evidence', { block: 'teaser' })).body.note, b.body.note, 'kept for whoever asks next'); });
    await withFetch(async () => new Response('', { status: 403 }), async () => { const r = await post(makeCtx({ seed: seed() }), 'block/evidence', { block: 'teaser', read: true }); assert.equal(r.body.read, null); assert.equal(r.body.note, 'the usage data key was refused for this site: nothing was read'); });
    await withFetch(async () => { throw new Error('no call expected'); }, async () => { const r = await post(makeCtx({ seed: { [`optelkey:${HOST}`]: { key: 'k' } } }), 'block/evidence', { block: 'teaser', read: true }); assert.equal(r.body.note, 'the site\'s map has no page with this block yet: nothing was read'); });
  });
  test('a person\'s own "Read again" (again) is a new read; without it, what was kept in the last day is the answer', async () => { const ctx = makeCtx({ seed: seed() }); let calls = 0;
    await withFetch(async () => { calls += 1; return streamOf(JSON.stringify({ rumBundles: dead('/a', '.cmp-teaser .cmp-teaser__image img', 12) }), 500); }, async () => {
      await post(ctx, 'block/evidence', { block: 'teaser', read: true }); const n = calls; assert.ok(n > 0);
      await post(ctx, 'block/evidence', { block: 'teaser', read: true }); assert.equal(calls, n, 'kept'); await post(ctx, 'block/evidence', { block: 'teaser', again: true }); assert.equal(calls, n, 'only with a read');
      await post(ctx, 'block/evidence', { block: 'teaser', read: true, again: true }); assert.ok(calls > n, 'read again'); }); });
  test('the browser\'s read kept with its window: the words are the server\'s, a partial read is logged', async () => { const ctx = makeCtx({ seed: {} });
    await withFetch(async () => { throw new Error('no call expected'); }, async (said) => {
      const k = await post(ctx, 'block/evidence/keep', { block: 'teaser', findings: [], pages: ['/a'], views: { '/a': 900 }, window: { hours: 9, of: 24, failed: 0, ended: 'time', ms: 40000, says: 'all of it' } }); assert.equal(k.status, 200);
      const r = await post(ctx, 'block/evidence', { block: 'teaser' }); assert.equal(r.body.by, 'browser'); assert.equal(r.body.note, 'the usage data was too large to read in time: read 9 of 24 hours'); assert.equal(r.body.window.says, r.body.note);
      assert.ok(said.some((l) => /read 9 of 24 hours \(the browser's read\)/.test(l))); }); });
});

describe('a block\'s own findings on a copy: what was clicked on the live site, placed on the copy\'s own blocks', () => {
  // the live site names its parts otherwise (a component library's classes): its promo's picture is clicked and nothing happens, its links
  // are clicked on desktops and hardly on phones; the copy's page has the same content in a block named hero-home, and another in card-grid
  const live = (path, clicks, ua, n) => Array.from({ length: n }, () => view(path, clicks, ua));
  const VIEWS = [...live('/en/', [['.cmp-promo .cmp-promo__media img']], 'desktop:windows', 14), ...live('/en/', [['.cmp-promo .cmp-promo__action a', `https://${DOMAIN}/en/home-loans.html`]], 'desktop:windows', 16),
    ...live('/en/', [], 'mobile:ios', 40), ...live('/en/', [['.cmp-list a', `https://${DOMAIN}/en/savings.html`]], 'desktop:windows', 12), ...live('/en/about', [['.cmp-promo .cmp-promo__media img']], 'desktop:windows', 10)];
  const INDEX = { blocks: [{ block: 'hero-home', text: 'Home loans', links: [{ to: '/en/home-loans', text: 'Discover more' }], heads: ['Home loans'] }, { block: 'card-grid', text: 'Explore', links: [{ to: 'https://www.example.com/en/savings.html', text: 'Savings account' }], heads: ['Explore'] }] };
  const copyOf = livePaths('/', '/en/', ['/', '/about']);
  test('before (no page\'s blocks known): the block has none of its own, the live site\'s parts are only nearby', () => {
    const r = blockRead(VIEWS, { block: 'hero-home', domain: DOMAIN, copyOf, days: 7, at: T }); assert.equal(r.findings.length, 0); assert.ok(r.nearby.length >= 1); assert.equal(r.placed, 0);
    assert.ok(r.nearby.every((f) => /the live site's markup names it otherwise/.test(f.says))); });
  test('after (the copy\'s pages list their blocks): a link clicked there is the block\'s own finding, said in the block\'s name and the link\'s words', () => {
    const r = blockRead(VIEWS, { block: 'hero-home', domain: DOMAIN, copyOf, days: 7, at: T, indexes: { '/': INDEX } }); assert.equal(r.placed, 1);
    const own = r.findings; assert.ok(own.length >= 1, JSON.stringify(r)); assert.ok(own.every((f) => f.where.block === 'hero-home' && f.where.page === undefined && !f.where.selector));
    const phones = own.find((f) => f.measure?.kind === 'clicks-to'); assert.ok(phones, own.map((f) => f.says).join(' | ')); assert.match(phones.says, /^On phones "Discover more" \(the link in the hero-home block\)/); assert.match(phones.says, /on 2 pages that use it\.$/);
    assert.deepEqual(phones.measure.locate, { block: 'hero-home', part: 'link' }, 'found again by its block and part, not by the live site\'s selector');
    // (the other block's link is not this block's, and not nearby either: it is known to be elsewhere; the page with no list is read as before)
    assert.ok(!JSON.stringify(r).includes('Savings account')); assert.ok(r.nearby.every((f) => /cmp-promo|promo/.test(JSON.stringify(f.where))), JSON.stringify(r.nearby.map((f) => f.where)));
    const grid = blockRead(VIEWS, { block: 'card-grid', domain: DOMAIN, copyOf, days: 7, at: T, indexes: { '/': INDEX } }); assert.ok(grid.findings.some((f) => /"Savings account" \(the link in the card-grid block\)/.test(f.says)), JSON.stringify(grid.findings.map((f) => f.says)));
  });
  test('a part that cannot be placed is left out, never guessed; a block the live site names the same is still found by its name', () => {
    const r = blockRead(VIEWS, { block: 'hero-home', domain: DOMAIN, copyOf, days: 7, at: T, indexes: { '/': INDEX, '/about': { blocks: [{ block: 'text', text: 'About', links: [], heads: ['About'] }] } } });
    assert.ok(!r.findings.some((f) => /picture/.test(f.says)), 'a picture clicked on the live site has no place in the copy\'s list: not the block\'s'); assert.equal(r.nearby.length, 0, 'every page read lists its blocks: nothing is only nearby');
    const named = blockFriction([...live('/a', [['.cards .cards-card-image img']], 'desktop:windows', 12)], { block: 'cards', domain: DOMAIN, paths: ['/a'], days: 7 }); assert.ok(named.findings.some((f) => f.where.block === 'cards' && f.measure?.kind === 'nowhere'));
  });
});
