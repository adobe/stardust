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
// Looking at drafts without the person's tab (see.js, see-run.js): what a page may ask to have looked at, the rule that lets a site into
// the extension's own frames and no others, the steps of a look whichever route runs them, and which route is taken when.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { runSee, slicesOf, pick, Blocked, WIDTHS, TALLEST } from '../see-run.js';
import { jobOf, ruleFor, originsOf, createSee, SEE_RULE } from '../see.js';
import { siteKey } from '../../server/src/eds-url.mjs';

const PAGE = 'https://main--web--acme.aem.page/products/'; const ID = 'abcdefghijklmnopabcdefghijklmnop';
const draft = (slug, more = {}) => ({ slug, html: `<main><div><h1>${slug}</h1></div></main>`, from: [0], looks: [{ block: 'hero', class: 'bold' }], blocks: [], ...more });
const made = { looks: [{ block: 'hero', class: 'bold', css: '.hero.bold{font-weight:700}', js: '' }], blocks: [] };

describe('what a page may ask to have looked at', () => {
  test('its own page, drafts as documents, written variants on the same site; the rest is dropped', () => {
    const j = jobOf({ gate: true, review: { pieces: 99, total: 99, each: 9 }, original: {}, made: { looks: [...made.looks, { block: 'Bad Name', class: 'x' }], blocks: [{ name: 'promo', css: 'x', js: 'y', other: 1 }] }, base: null,
      drafts: [draft('one', { extra: 'x' }), { slug: 'two', url: 'https://sl-new--web--acme.aem.live/products/variants/set-1/two#x', looks: [], blocks: ['promo', 'no good'] }] }, `${PAGE}#frag`, siteKey);
    assert.equal(j.url, PAGE); assert.deepEqual(j.review, { pieces: 12, total: 18, each: 4 }); assert.deepEqual(j.original, { pictures: 3 }); assert.equal(j.gate, true);
    assert.deepEqual(j.made, { looks: made.looks, blocks: [{ name: 'promo', css: 'x', js: 'y' }] });
    assert.deepEqual(j.drafts[0], { slug: 'one', draft: true, html: draft('one').html, from: [0], looks: [{ block: 'hero', class: 'bold' }], blocks: [] });
    assert.deepEqual(j.drafts[1], { slug: 'two', draft: false, url: 'https://sl-new--web--acme.aem.live/products/variants/set-1/two', from: null, looks: [], blocks: ['promo'] });
    assert.deepEqual(originsOf(j), ['https://main--web--acme.aem.page', 'https://sl-new--web--acme.aem.live']); });
  test('a variant or a base on another site, a draft with nothing to draw, an address that is not a page: no look at all', () => {
    assert.equal(jobOf({ gate: true, drafts: [{ slug: 'x', url: 'https://main--shop--other.aem.page/' }] }, PAGE, siteKey), null);
    assert.equal(jobOf({ gate: true, drafts: [draft('x')], base: { url: 'https://www.example.com/' } }, PAGE, siteKey), null);
    assert.equal(jobOf({ gate: true, drafts: [{ slug: 'x' }] }, PAGE, siteKey), null); assert.equal(jobOf({ gate: true, drafts: [{ ...draft('x'), slug: '../x' }] }, PAGE, siteKey), null);
    assert.equal(jobOf({ gate: true, drafts: [draft('x')] }, 'chrome://extensions', siteKey), null); assert.equal(jobOf({ gate: true, drafts: [draft('x')] }, 'javascript:alert(1)', siteKey), null);
    // a page off Edge Delivery: only its own address
    assert.equal(jobOf({ gate: true, drafts: [{ slug: 'x', url: 'https://shop.example.com/x' }] }, 'https://www.example.com/', siteKey), null);
    assert.equal(jobOf({ gate: true, drafts: [{ slug: 'x', url: 'https://www.example.com/x' }] }, 'https://www.example.com/', siteKey).drafts[0].url, 'https://www.example.com/x');
    // nothing asked, or a gate with nothing to check
    assert.equal(jobOf({ drafts: [draft('x')] }, PAGE, siteKey), null); assert.equal(jobOf({ gate: true, drafts: [] }, PAGE, siteKey), null); assert.equal(jobOf(null, PAGE, siteKey), null);
    assert.deepEqual(jobOf({ original: { pictures: 9 }, drafts: [] }, PAGE, siteKey).original, { pictures: 4 }); });
  test('a block\'s change checked on its pages: the pages of this site only, three at most, the change cut to shape', () => {
    const b = { name: 'cards', pages: [{ url: `${PAGE}a`, label: 'A' }, { url: 'https://sl-x--web--acme.aem.page/b#y', label: 'B' }, { url: `${PAGE}c` }, { url: `${PAGE}d` }], looks: [{ block: 'cards', class: 'calm', css: '.cards.calm{gap:8px}', js: '', extra: 1 }], revisions: [{ css: '.cards{color:red}', ops: ['x'] }], js: 'run()' };
    const j = jobOf({ block: b, drafts: [] }, PAGE, siteKey); assert.deepEqual(j.block, { name: 'cards', pages: [{ url: `${PAGE}a`, label: 'A' }, { url: 'https://sl-x--web--acme.aem.page/b', label: 'B' }, { url: `${PAGE}c`, label: '' }], looks: [{ block: 'cards', class: 'calm', css: '.cards.calm{gap:8px}', js: '' }], revisions: [{ css: '.cards{color:red}' }], js: 'run()' });
    assert.deepEqual(originsOf(j), ['https://main--web--acme.aem.page', 'https://sl-x--web--acme.aem.page']);
    assert.equal(jobOf({ block: { ...b, pages: [{ url: 'https://www.example.com/' }] }, drafts: [] }, PAGE, siteKey), null, 'a page of another site: no look');
    assert.equal(jobOf({ block: { ...b, name: 'Not A Block' }, drafts: [] }, PAGE, siteKey), null); assert.equal(jobOf({ block: { ...b, pages: [] }, drafts: [] }, PAGE, siteKey), null); });
});

describe('the rule that lets a site into the hidden frames', () => {
  test('only frames this extension\'s own page asks for, outside any tab, of the looked-at hosts; X-Frame-Options is the one header it removes', () => {
    const r = ruleFor(['main--web--acme.aem.page'], ID); assert.equal(r.id, SEE_RULE);
    assert.deepEqual(r.condition, { tabIds: [-1], initiatorDomains: [ID], requestDomains: ['main--web--acme.aem.page'], resourceTypes: ['sub_frame'] });
    assert.deepEqual(r.action, { type: 'modifyHeaders', responseHeaders: [{ header: 'x-frame-options', operation: 'remove' }] });
    // (the site's Content-Security-Policy stays, whatever else the rule is asked with)
    assert.deepEqual(ruleFor(['a.example'], ID, true).action.responseHeaders.map((h) => h.header), ['x-frame-options']); });
});

// a page's side that answers each step from a script: what a frame or a tab would
function fakeEnv(pages, log = []) { return { log, pause: async () => {}, progress: (t) => log.push(`say ${t}`), open: async (url, dev) => { const p = pages(url, dev); if (p.blocked) throw new Blocked(p.blocked); let height = p.height || 2000; log.push(`open ${dev} ${url}`);
  return { call: async (fn, args) => { log.push(`${fn} ${dev}`); if (fn === 'state') return { site: p.site !== false, title: p.title || '' }; if (fn === 'draw') return p.draw || { drawn: true }; if (fn === 'ready') return { height }; if (fn === 'grown') return { height };
      if (fn === 'gateOrig') return [['spill hero .x'], []]; if (fn === 'gateLoads') return ['/media_1.png']; if (fn === 'gateOne') return { looks: [], blocks: [], sections: args.v.slug === 'bad' ? [1] : [], why: args.v.slug === 'bad' ? [`section 2 on a ${dev}: x spills`] : [], shows: [['hero bold', true]], got: { orig: args.orig, loads: args.loads } };
      if (fn === 'pieces') return (p.pieces ?? 1) ? Array.from({ length: p.pieces ?? 1 }, (_, i) => ({ what: `the new look bold of hero ${i}`, findings: [`${args.v.slug}, bold (${dev}): text set below 13px`], rect: { x: 0, y: 100, w: 400, h: 200 } })) : [];
      if (fn === 'measured') return Object.fromEntries(args.labels.map((l) => [l, [`${l}: spills 20px out sideways`, ...(url.includes('variants') || p.own ? [`${l}: only on the draft`] : [])]])); return {}; },
    grow: async (h) => { log.push(`grow ${h}`); }, picture: async (rects) => rects.map((r, i) => (p.noPictures ? null : `pic-${dev}-${r.y}-${i}`)), reload: async () => { log.push('reload'); }, close: async () => { log.push('close'); } }; } }; }

describe('the steps of a look', () => {
  test('a page that came without a block\'s styles: what its side asked for again is counted; still without them, a draft is not checked and says why, and the page itself sends the look elsewhere (FEEDBACK F45)', async () => {
    // the draft's blocks came whole after one more asking: checked as any, and the look says how often it asked again
    const env = fakeEnv(() => ({})); const open = env.open; env.open = async (u, d) => { const f = await open(u, d); const call = f.call; f.call = async (fn, a) => (fn === 'draw' ? { drawn: true, again: 1 } : call(fn, a)); return f; };
    const r = await runSee({ url: PAGE, made, base: null, drafts: [draft('good')], gate: true }, env); assert.equal(r.gate.desktop.good.undrawn, undefined); assert.equal(r.again, 2, 'once at each width'); assert.ok(!env.log.includes('reload'));
    // it keeps coming without them: not checked, and the gate is told which block
    const env2 = fakeEnv(() => ({})); const open2 = env2.open;
    env2.open = async (u, d) => { const f = await open2(u, d); const call = f.call; f.call = async (fn, a) => (fn === 'draw' ? { drawn: false, unstyled: true, again: 2, why: 'the cards block came without its styles' } : call(fn, a)); return f; };
    const r2 = await runSee({ url: PAGE, made, base: null, drafts: [draft('good')], gate: true }, env2);
    assert.deepEqual(r2.gate.desktop.good, { undrawn: true, undrawnWhy: 'the cards block came without its styles' }); assert.equal(r2.again, 4);
    // the page they were made from, without a block's code: nothing can be held against it, so the look is not made here
    const env3 = fakeEnv(() => ({})); const open3 = env3.open;
    env3.open = async (u, d) => { const f = await open3(u, d); const call = f.call; f.call = async (fn, a) => (fn === 'ready' ? { height: 900, unstyled: 'the hero block came without its code', again: 2 } : call(fn, a)); return f; };
    await assert.rejects(runSee({ url: PAGE, made, base: null, drafts: [draft('good')], gate: true }, env3), (e) => e.blocked && /could not be drawn whole in a hidden frame \(the hero block came without its code\)/.test(e.message)); });
  test('a page\'s pictures: whole when short, else windows from its top to its bottom, never past what a frame grows to', () => {
    assert.deepEqual(slicesOf(1500, 'desktop', 4), [{ part: 'the whole page', rect: { x: 0, y: 0, w: 1440, h: 1500 } }]);
    const three = slicesOf(9000, 'desktop', 3); assert.deepEqual(three.map((s) => [s.part, s.rect.y, s.rect.h]), [['the top', 0, 1600], ['further down', 3700, 1600], ['the bottom', 7400, 1600]]);
    assert.deepEqual(slicesOf(9000, 'desktop', 1).map((s) => s.part), ['the top']); assert.equal(slicesOf(99999, 'phone', 2)[1].rect.y + 1700, TALLEST); assert.equal(slicesOf(3000, 'phone', 4)[0].rect.w, WIDTHS.phone);
    assert.deepEqual(pick([1, 2, 3, 4], 2), [1, 4]); assert.deepEqual(pick([1, 2, 3, 4], 3), [1, 3, 4]); assert.deepEqual(pick([1, 2, 3, 4], 1), [1]); assert.deepEqual(pick([1, 2], 4), [1, 2]); });
  test('the gate: the page first at each width, then each draft against what the page shows there', async () => { const env = fakeEnv(() => ({}));
    const r = await runSee({ url: PAGE, made, base: null, drafts: [draft('good'), draft('bad')], gate: true }, env);
    assert.deepEqual(Object.keys(r.gate), ['desktop', 'phone']); assert.deepEqual(r.gate.desktop.bad.sections, [1]); assert.deepEqual(r.gate.phone.good.sections, []);
    assert.deepEqual(r.gate.phone.bad.got, { orig: [['spill hero .x'], []], loads: ['/media_1.png'] }); assert.equal(r.review, undefined);
    assert.deepEqual(env.log.filter((l) => /^(open|gate|say)/.test(l)), ['say Checking the drafts on a desktop…', `open desktop ${PAGE}`, 'gateOrig desktop', 'gateLoads desktop', `open desktop ${PAGE}`, 'gateOne desktop', `open desktop ${PAGE}`, 'gateOne desktop',
      'say Checking the drafts on a phone…', `open phone ${PAGE}`, 'gateOrig phone', 'gateLoads phone', `open phone ${PAGE}`, 'gateOne phone', `open phone ${PAGE}`, 'gateOne phone']);
    assert.equal(env.log.filter((l) => l === 'close').length, 6, 'every page opened is closed'); assert.ok(env.log.includes('draw desktop')); });
  test('a draft that cannot be drawn is said, not judged; the rest are still checked', async () => {
    const env = fakeEnv(() => ({})); const open = env.open; let n = 0; env.open = async (u, d) => { const f = await open(u, d); n += 1; const k = n; const call = f.call; f.call = (fn, a) => (fn === 'draw' && k === 2 ? { drawn: false, why: 'drawing it failed: x' } : call(fn, a)); return f; };
    const r = await runSee({ url: PAGE, made, base: null, drafts: [draft('one'), draft('two')], gate: true }, env);
    assert.deepEqual(r.gate.desktop.one, { undrawn: true, undrawnWhy: 'drawing it failed: x' }); assert.deepEqual(r.gate.desktop.two.sections, []); assert.deepEqual(r.gate.phone.one.sections, []); });
  test('the sizes of the page and of each draft, at both widths; a draft made for phones is pictured on one', async () => {
    const env = fakeEnv(() => ({ height: 3000 })); const open = env.open; let n = 0; env.open = async (u, d) => { const f = await open(u, d); const k = (n += 1); const call = f.call; f.call = async (fn, a) => (fn === 'sizes' ? { w: d === 'phone' ? 390 : 1440, k } : call(fn, a)); return f; };
    const r = await runSee({ url: PAGE, made, base: null, drafts: [draft('a', { on: 'phone' }), draft('b')], review: { pieces: 0, total: 18, each: 2, sizes: true } }, env);
    assert.deepEqual(r.sizes, { desktop: { page: { w: 1440, k: 1 }, drafts: { a: { w: 1440, k: 2 }, b: { w: 1440, k: 3 } } }, phone: { page: { w: 390, k: 4 }, drafts: { a: { w: 390, k: 5 }, b: { w: 390, k: 6 } } } });
    assert.deepEqual(r.review.pages.map((p) => [p.slug, p.on || '', p.pictures[0].data.split('-')[1]]), [['a', 'phone', 'phone'], ['b', '', 'desktop']]);
    const o = await runSee({ url: PAGE, made, base: null, drafts: [], original: { pictures: 1, sizes: true } }, fakeEnv(() => ({}))); assert.deepEqual(Object.keys(o.sizes), ['desktop', 'phone']);
    const j = jobOf({ review: { sizes: true }, original: { sizes: true }, drafts: [draft('a', { on: 'phone' }), draft('b', { on: 'tv' })] }, PAGE, siteKey); assert.deepEqual([j.review.sizes, j.original.sizes, j.drafts[0].on, j.drafts[1].on], [true, true, 'phone', undefined]); });
  test('a page that is not the site\'s (a sign-in, a refusal): asked again once, then the look is blocked', async () => { const env = fakeEnv(() => ({ site: false, title: 'Sign in' }));
    await assert.rejects(runSee({ url: PAGE, made, base: null, drafts: [draft('x')], gate: true }, env), (e) => e.blocked === true && /another page than the site's \("Sign in"\)/.test(e.message));
    assert.deepEqual(env.log.filter((l) => /reload|close/.test(l)), ['reload', 'close']);
    await assert.rejects(runSee({ url: PAGE, made, base: null, drafts: [draft('x')], gate: true }, fakeEnv(() => ({ blocked: 'the page did not open in a hidden frame' }))), (e) => e.blocked === true); });
  test('the review: each new piece measured at both widths and pictured while there is room, each page in pictures, what only the draft shows', async () => { const env = fakeEnv(() => ({ height: 9000, pieces: 4, own: false }));
    const pages = (url) => ({ height: 9000, pieces: 4 }); void pages;
    const r = await runSee({ url: PAGE, made, base: null, drafts: [draft('a'), draft('b')], review: { pieces: 12, total: 18, each: 4 } }, env);
    assert.equal(r.review.pieces.length, 16); assert.equal(r.review.pieces.filter((p) => p.data).length, 12, 'twelve pictures of pieces at most');
    assert.deepEqual(r.review.pieces.slice(0, 9).map((p) => `${p.slug} ${p.dev}`), ['a desktop', 'a desktop', 'a desktop', 'a desktop', 'b desktop', 'b desktop', 'b desktop', 'b desktop', 'a phone']);
    assert.ok(r.review.pieces.every((p) => p.findings.length === 1 && p.what)); assert.equal(r.review.pieces.at(-1).data, undefined);
    // 18 pictures in all: 6 left for 2 pages, 3 each: the top, between, the bottom
    assert.deepEqual(r.review.pages.map((p) => [p.slug, p.pictures.map((x) => x.part)]), [['a', ['the top', 'further down', 'the bottom']], ['b', ['the top', 'further down', 'the bottom']]]);
    // (the same page for both in this fake, so nothing is on the draft alone)
    assert.deepEqual(r.review.measured, { a: [], b: [] }); assert.equal(r.gate, undefined);
    assert.ok(!env.log.some((l) => /^gate/.test(l)) && env.log.filter((l) => l === 'measured phone').length === 0); });
  test('asked for the joins: they reach the frame through the extension\'s own copy of the job, with the new blocks\' names; the phone is measured too, for how its parts end', async () => {
    const job = jobOf({ drafts: [{ ...draft('a'), blocks: ['promo'] }], review: { pieces: 2, total: 4, each: 1, joins: true } }, PAGE, siteKey); assert.equal(job.review.joins, true); assert.ok(!('joins' in jobOf({ drafts: [draft('a')], review: { joins: 'yes' } }, PAGE, siteKey).review));
    const env = fakeEnv(() => ({})); const open = env.open; const asked = []; let n = 0;
    env.open = async (u, d) => { n += 1; const k = n; const f = await open(u, d); const call = f.call; f.call = async (fn, a) => { if (fn === 'edges') { asked.push([d, 'pressed']); return [`${a.label}: ${a.news} is off`]; } if (fn === 'pressed') { asked.push([d, 'pressed']); return ['a: a control does nothing']; } if (fn !== 'measured') return call(fn, a); asked.push([d, a]); return { [a.labels[0]]: [`${a.labels[0]}: the site's own`, ...(k % 2 ? [] : [`${a.labels[0]}: the draft's`])] }; }; return f; };
    const r = await runSee(job, env); assert.deepEqual(r.review.measured, { a: ["a: the draft's", 'a (on a window 1680px wide): promo is off', "a (phone): the draft's"] });
    assert.deepEqual(asked.filter(([, x]) => x !== 'pressed').map(([d, x]) => [d, x.labels[0], !!x.tight, x.news || null]), [['desktop', 'a', false, null], ['desktop', 'a', false, ['promo']], ['phone', 'a (phone)', true, null], ['phone', 'a (phone)', true, ['promo']]]);
    assert.ok(r.review.pieces.some((x) => x.what === 'its controls')); });
  test('what is measured on a draft and not on the page it was made from; pictures that fail leave the measures', async () => {
    const env = fakeEnv((url) => ({ noPictures: true })); const open = env.open; let n = 0; env.open = async (u, d) => { n += 1; const k = n; const f = await open(u, d); const call = f.call; f.call = async (fn, a) => { const r = await call(fn, a); return fn === 'measured' && k > 1 ? { [a.labels[0]]: [...r[a.labels[0]], `${a.labels[0]}: only on the draft`] } : r; }; return f; };
    const r = await runSee({ url: PAGE, made, base: null, drafts: [draft('a')], review: { pieces: 12, total: 18, each: 4 } }, env);
    assert.deepEqual(r.review.measured, { a: ['a: only on the draft'] }); assert.equal(r.review.pieces.filter((p) => p.data).length, 0); assert.deepEqual(r.review.pages, [{ slug: 'a', pictures: [] }]); assert.equal(r.review.pieces[0].findings.length, 1); });
  test('a block\'s change on its pages: each page at both widths, its findings together; a page that is not the site\'s stops the look', async () => { const log = []; const calls = [];
    const env = { pause: async () => {}, open: async (url, dev) => { log.push(`open ${dev} ${url}`); return { call: async (fn, args) => { if (fn === 'state') return { site: !url.includes('gone'), title: 'Sign in' }; calls.push([fn, args.dev, args.block, args.label]); return { instances: 2, replayed: dev === 'desktop' ? 1 : 0, findings: [`${args.label}, the new look calm of cards (${dev}): x`, 'the same on both'] }; }, grow: async (h) => { log.push(`grow ${h}`); }, reload: async () => { log.push('reload'); }, close: async () => { log.push('close'); } }; } };
    const block = { name: 'cards', pages: [{ url: `${PAGE}a`, label: 'A' }, { url: `${PAGE}b`, label: 'B' }], looks: [{ block: 'cards', class: 'calm', css: '' }], revisions: [], js: '' };
    const r = await runSee({ url: PAGE, made, drafts: [], block }, env); assert.deepEqual(Object.keys(r).sort(), ['block', 'ms']);
    assert.deepEqual(r.block[`${PAGE}a`], { instances: 2, replayed: 1, findings: ['A, the new look calm of cards (desktop): x', 'the same on both', 'A, the new look calm of cards (phone): x'] });
    assert.deepEqual(log.filter((l) => /^open/.test(l)), [`open desktop ${PAGE}a`, `open phone ${PAGE}a`, `open desktop ${PAGE}b`, `open phone ${PAGE}b`]); assert.equal(log.filter((l) => l === 'close').length, 4); assert.deepEqual(calls[1], ['blockCheck', 'phone', 'cards', 'A']);
    await assert.rejects(runSee({ url: PAGE, made, drafts: [], block: { ...block, pages: [{ url: `${PAGE}gone`, label: 'G' }] } }, env), (e) => e.blocked === true && /Sign in/.test(e.message)); });
  // the same page through a route that holds two at once (the offscreen document): each step takes a moment, as a page's does
  const twoAtOnce = (pages) => { const env = fakeEnv(pages); const open = env.open; env.parallel = true; env.now = 0; env.most = 0; env.open = async (u, d) => { env.now += 1; env.most = Math.max(env.most, env.now); const f = await open(u, d); const { call, close } = f;
    return { ...f, call: async (fn, a) => { await new Promise((ok) => setImmediate(ok)); return call(fn, a, env); }, close: async () => { env.now -= 1; return close(); } }; }; return env; };
  test('the gate and the review in one pass: each draft opened once at each width, both widths at once, and the answer of one after the other', async () => {
    const job = { url: PAGE, made, base: null, drafts: [draft('good'), draft('bad')], gate: true, review: { pieces: 12, total: 18, each: 4 } }; const pages = () => ({ height: 9000, pieces: 4 });
    const one = fakeEnv(pages), two = twoAtOnce(pages); const a = await runSee(job, one), b = await runSee(job, two); delete a.ms; delete b.ms; assert.deepEqual(b, a, 'the same answer, whichever way');
    assert.equal(two.log.filter((l) => /^open/.test(l)).length, 6, 'the page and two drafts, at two widths'); assert.equal(two.most, 2); assert.equal(two.log.filter((l) => l === 'close').length, 6);
    assert.deepEqual(two.log.filter((l) => /^say/.test(l)), ['say Looking at the drafts on a desktop and a phone…']);
    assert.equal(b.review.pieces.filter((p) => p.data).length, 12, 'no more pictures than there is room for'); assert.ok(b.review.pieces.slice(0, 8).every((p) => p.dev === 'desktop' && p.data), 'the desktop\'s first'); assert.deepEqual(b.gate.phone.bad.sections, [1]); });
  test('a site that answers "too many requests" to two pages at once: what did not come whole is looked at again, one page at a time', async () => {
    // the phone's page is another than the site's while two are open: that width alone again
    let env = null; env = twoAtOnce((u, d) => ({ get site() { return !(d === 'phone' && env.now > 1); }, title: 'Too Many Requests' })); const job = { url: PAGE, made, base: null, drafts: [draft('good'), draft('bad')], gate: true };
    const r = await runSee(job, env); assert.equal(r.alone, 1); assert.deepEqual(r.gate.phone.bad.sections, [1]); assert.deepEqual(r.gate.phone.good.sections, []); assert.deepEqual(r.gate.desktop.bad.sections, [1]); assert.ok(env.log.includes('say Checking the drafts on a phone, one page at a time…'));
    // one draft did not come whole on a phone: that draft alone again
    let env2 = null; let n = 0; env2 = twoAtOnce((u, d) => ({ get draw() { n += d === 'phone' ? 1 : 0; return d === 'phone' && n === 1 ? { drawn: false, why: 'the hero block came without its code' } : { drawn: true }; } }));
    const r2 = await runSee(job, env2); assert.equal(r2.alone, 1); assert.deepEqual(r2.gate.phone.good.sections, []); assert.equal(env2.log.filter((l) => l === 'gateOne phone').length, 2); assert.deepEqual(Object.keys(r2.gate.phone).sort(), ['bad', 'good']);
    // it never comes: said after the second time, not judged; a sign-in stays a sign-in
    const r3 = await runSee(job, twoAtOnce(() => ({ draw: { drawn: false, why: 'x' } }))); assert.equal(r3.alone, 2); assert.equal(r3.gate.phone.bad.undrawn, true);
    await assert.rejects(runSee(job, twoAtOnce(() => ({ site: false, title: 'Sign in' }))), (e) => e.blocked === true && /Sign in/.test(e.message)); });
  test('the page as it is, before a run: its pictures only, on a desktop; a base that is a draft is drawn first', async () => { const env = fakeEnv(() => ({ height: 5000 }));
    const r = await runSee({ url: PAGE, made: { looks: [], blocks: [] }, base: { html: '<main><div></div></main>', made }, drafts: [], original: { pictures: 3 } }, env);
    assert.deepEqual(r.original.map((x) => x.part), ['the top', 'further down', 'the bottom']); assert.deepEqual(env.log.filter((l) => /^(open|draw)/.test(l)), [`open desktop ${PAGE}`, 'draw desktop']); });
});

// the parts of chrome a look touches, recorded
function fakeChrome({ debuggerOn = false, stored = {}, host = null } = {}) { const log = []; const listeners = { connect: [] }; let doc = false; const data = { ...stored };
  const api = { log, data, runtime: { id: ID, getURL: (p) => `chrome-extension://${ID}/${p}`, onConnect: { addListener: (f) => listeners.connect.push(f) } },
    permissions: { contains: async () => debuggerOn }, storage: { local: { get: async (k) => Object.fromEntries([].concat(k).map((x) => [x, data[x]])), set: async (v) => Object.assign(data, v) } },
    declarativeNetRequest: { updateSessionRules: async (r) => { log.push(r.addRules?.length ? `rule on${r.addRules[0].action.responseHeaders.length > 1 ? ' (policy too)' : ''}` : 'rule off'); } },
    scripting: { registerContentScripts: async ([s]) => { log.push(`script on ${s.matches.join(' ')} ${s.world} ${s.allFrames} ${s.runAt}`); }, unregisterContentScripts: async () => { log.push('script off'); } },
    offscreen: { closeDocument: async () => { if (doc) { doc = false; log.push('doc closed'); } }, createDocument: async ({ url, reasons }) => { doc = true; log.push(`doc ${url} ${reasons.join('+')}`);
      // the document connects, takes the job and answers as `host` says
      const port = { name: 'sl-see', sender: { url: api.runtime.getURL('see.html') }, onMessage: { addListener: (f) => { port.toBg = f; } }, onDisconnect: { addListener: () => {} }, disconnect: () => {}, postMessage: (m) => { if (m.job) setTimeout(async () => port.toBg({ done: await host(m.job, log) }), 1); } };
      setTimeout(() => listeners.connect.forEach((f) => f(port)), 1); } } };
  return api; }
const exclusive = (fn) => fn();

describe('which route a look takes', () => {
  const raw = { gate: true, made, drafts: [draft('one')] };
  test('the hidden frames: the site let in and the page\'s side registered only while it runs, then all of it taken back', async () => {
    const api = fakeChrome({ host: async (job) => ({ gate: { desktop: { one: { sections: [] } }, phone: { one: { sections: [] } } }, drafts: job.drafts.length }) }); const see = createSee({ exclusive, siteKey, api });
    const r = await see.see({ url: PAGE, job: raw }, null, { id: 7, url: PAGE }); assert.equal(r.via, 'hidden frames'); assert.equal(r.drafts, 1); assert.ok(r.gate.desktop.one);
    assert.deepEqual(api.log, ['script off', 'rule off', 'rule on', 'script on https://main--web--acme.aem.page/* MAIN true document_start', 'doc see.html IFRAME_SCRIPTING+DOM_SCRAPING', 'doc closed', 'script off', 'rule off']); });
  test('a site that will not be framed even so: the hidden frames are tried once, its policy is kept, and the look goes on as for any page the frames cannot show', async () => { let n = 0;
    const api = fakeChrome({ host: async () => { n += 1; return n === 1 ? { blocked: 'the page did not open in a hidden frame', refused: true } : { gate: { desktop: {}, phone: {} } }; } }); const see = createSee({ exclusive, siteKey, api });
    const r = await see.see({ url: PAGE, job: raw }, null, { id: 7, url: PAGE }); assert.equal(n, 1, 'one try in the hidden frames'); assert.deepEqual(api.log.filter((l) => /^rule on/.test(l)), ['rule on']); assert.equal(api.log.at(-1), 'rule off');
    assert.equal(r.via, undefined); assert.equal(r.error, 'the page did not open in a hidden frame'); assert.match(r.left, /cannot show this page \(the page did not open in a hidden frame\).*looks at the screen instead/); });
  test('a page the frames cannot show, no leave to take screenshots: asked once in the extension\'s own window; a no is kept and said', async () => { const asks = [];
    const api = fakeChrome({ host: async () => ({ blocked: 'it is behind a login' }) }); const see = createSee({ exclusive, siteKey, api, ask: async (tab, why) => { asks.push([tab.id, why]); return 'no'; } });
    const r = await see.see({ url: PAGE, job: raw }, null, { id: 7, url: PAGE }); assert.equal(r.via, undefined); assert.equal(r.error, 'it is behind a login'); assert.equal(r.asked, 'no'); assert.match(r.left, /cannot show this page \(it is behind a login\).*turned off.*looks at the screen instead/);
    assert.deepEqual(asks, [[7, 'it is behind a login']]); assert.equal(api.data.seeAsked, 'no'); assert.deepEqual(api.log.filter((l) => /^rule on/.test(l)), ['rule on'], 'the hidden frames are tried once');
    const again = await see.see({ url: PAGE, job: raw }, null, { id: 7, url: PAGE }); assert.equal(asks.length, 1, 'not asked a second time'); assert.match(again.left, /turned off/); });
  test('Chrome or a policy refuses the permission: said so, and not asked again; no answer in time: asked another time', async () => {
    const api = fakeChrome({ host: async () => ({ blocked: 'it is behind a login' }) }); const see = createSee({ exclusive, siteKey, api, ask: async () => 'refused' });
    const r = await see.see({ url: PAGE, job: raw }, null, { id: 7, url: PAGE }); assert.match(r.left, /Chrome did not give its screenshot permission/); assert.equal(api.data.seeAsked, 'no');
    const api2 = fakeChrome({ host: async () => ({ blocked: 'x' }) }); const later = createSee({ exclusive, siteKey, api: api2, ask: async () => 'later' }); const r2 = await later.see({ url: PAGE, job: raw }, null, { id: 7, url: PAGE });
    assert.equal(r2.asked, 'later'); assert.equal(api2.data.seeAsked, undefined); assert.match(r2.left, /looks at the screen instead/); });
  test('an error in the frames is an error, not a reason to open a tab; nothing to look at is said at once', async () => {
    const api = fakeChrome({ debuggerOn: true, host: async () => ({ error: 'Looking took too long.' }) }); const see = createSee({ exclusive, siteKey, api });
    assert.deepEqual(Object.keys(await see.see({ url: PAGE, job: raw }, null, { id: 7, url: PAGE })).sort(), ['error', 'ms']); assert.ok(api.log.includes('doc closed'));
    assert.deepEqual(await see.see({ url: PAGE, job: { gate: true, drafts: [{ slug: 'x', url: 'https://www.example.com/' }] } }, null, { id: 7, url: PAGE }), { error: 'Nothing to look at.' }); });
});
