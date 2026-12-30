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
// Step 5, out and in: the page's board put over the page and taken off it again, in place.
import { PAGES_SPACE } from '../harness.mjs';
import { SEEDED } from '../seed-pages.mjs';

const must = (ok, words, seen) => { if (!ok) throw new Error(`${words}: ${JSON.stringify(seen)}`); };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const sse = (...evs) => ({ contentType: 'text/event-stream', body: evs.map((e) => `data: ${JSON.stringify(e)}\n\n`).join('') });
const FIELD = '.nx-ask textarea';
const FRAME = '.sl-bd-node[data-id^="page:"]';
const ASKS = 'Nothing is selected. Make a draft of the whole page?';

// counts what is listened to on the window, the document and its body, and what is left on them
const count = () => {
  const on = (window.t_on = {});
  for (const [name, t] of [['window', window], ['document', document]]) {
    const { addEventListener: add, removeEventListener: del } = EventTarget.prototype;
    const live = new Map();
    const key = (type, fn, o) => `${type} ${!!(o === true || o?.capture)}`;
    t.addEventListener = function a(type, fn, o) { if (!o?.once) { const k = key(type, fn, o); if (!live.has(k)) live.set(k, new Set()); live.get(k).add(fn); } return add.call(t, type, fn, o); };
    t.removeEventListener = function r(type, fn, o) { live.get(key(type, fn, o))?.delete(fn); return del.call(t, type, fn, o); };
    on[name] = () => [...live.values()].reduce((n, s) => n + s.size, 0);
  }
  window.t_long = new Set(); // the timers that go on
  const every = window.setInterval;
  const stop = window.clearInterval;
  window.setInterval = (...a) => { const id = every(...a); window.t_long.add(id); return id; };
  window.clearInterval = (id) => { window.t_long.delete(id); stop(id); };
};

export default async (h) => {
  const { T } = h;
  let on = null;
  const step = (label, fn) => h.step(label, async () => { try { await fn(); } catch (e) { await on?.page.screenshot({ path: `${h.OUT}/05b-failed-${label.slice(0, 24).replace(/\W+/g, '-')}.png` }).catch(() => {}); throw e; } });
  const up = async (where, { space = '', data = null, init = null, ...more } = {}) => {
    const x = await h.open(more);
    on = x;
    await x.ctx.addInitScript((s) => { try { localStorage.setItem('sl:seen', '1'); if (s) localStorage.setItem('sl:space', s); } catch {} }, space);
    if (init) await x.ctx.addInitScript(init);
    await x.ctx.addInitScript(() => addEventListener('DOMContentLoaded', () => { if (!document.querySelector('main > .section')) document.querySelector('main')?.firstElementChild?.classList.add('section'); }));
    await x.ctx.route('**/api/variants/data', (r) => r.fulfill(sse({ type: 'result' })));
    // what starts a model's work: heard, never run
    x.asked = [];
    for (const route of ['variants/make', 'page/new']) await x.ctx.route(`**/api/${route}`, (r) => { x.asked.push({ route, ...r.request().postDataJSON() }); return r.fulfill(sse({ type: 'done' })); });
    x.route = (act) => x.ctx.route('**/api/ask/route', (r) => r.fulfill({ json: { act: { ...act, text: r.request().postDataJSON().text } } }));
    if (data) await data(x);
    x.at = () => x.page.evaluate(() => ({ view: window.__slNext.where().view, out: new URL(location.href).searchParams.has('sl-variants'), mark: !!window.t_mark, stage: document.querySelectorAll('.sl-cv-stage').length }));
    x.until = (fn, arg) => x.page.waitForFunction(fn, arg, { timeout: T(20) });
    // one view, whole, and nothing under way
    x.is = async (view) => { await x.until((v) => window.__slNext.where().view === v && !window.__slNext.moving(), view); const a = await x.at(); must(a.out === (view === 'board') && a.stage === (view === 'board' ? 1 : 0), `whole: ${view}`, a); return a; };
    x.key = (k) => x.page.keyboard.press(k);
    x.ask = async (words) => { await x.$(FIELD).fill(words); await x.$(FIELD).press('Enter'); };
    // what is said in passing: on the toolbar's line, or over the page
    await x.ctx.addInitScript(() => { window.t_said = () => { const r = document.querySelector('#stardust-host').shadowRoot; return `${r.querySelector('.toastwrap').innerText} ${r.querySelector('.nx-words')?.innerText || ''}`; }; });
    x.words = () => x.$(FIELD).inputValue();
    x.point = async () => { if (!(await x.$('.nx-bar [data-n=point].on').count())) await x.$('.nx-bar [data-n=point]').click(); };
    await x.visit(where);
    await x.page.evaluate(() => { window.t_mark = {}; });
    return x;
  };

  await step('B, B, B: out, in, out, in place each time; never in a field, with a modifier or while closed', async () => {
    const x = await up('/tall');
    const first = await x.page.evaluate(() => history.length);
    await x.is('full');
    for (const view of ['board', 'full', 'board', 'full']) { await x.key('b'); const a = await x.is(view); must(a.mark, 'no load', a); }
    await x.$('.nx-bar [data-n=board]').click();
    must((await x.is('board')).mark, 'its place on the toolbar', null);
    await x.key('b');
    await x.is('full');
    must((await x.page.evaluate(() => history.length)) === first + 1, 'one entry in the history, not one a step', await x.page.evaluate(() => history.length));
    await x.$(FIELD).focus();
    await x.key('b');
    must(await x.words() === 'b', 'typed in the field', await x.words());
    await x.$(FIELD).fill('');
    await x.$(FIELD).evaluate((e) => e.blur());
    for (const k of ['Shift+b', 'Alt+b']) await x.key(k);
    must((await x.is('full')).mark, 'a modifier', null);
    await x.$('.nx-bar [data-n=close]').click();
    await x.until(() => !window.__stardustLive.state.visible);
    await x.key('b');
    must(!/sl-variants/.test(x.page.url()), 'closed', x.page.url());
  });

  await step('the page goes on under its board: its script, its sizes and its scroll', async () => {
    const x = await up('/tall');
    await x.page.evaluate(() => { scrollTo({ top: 640, behavior: 'instant' }); window.t_main = document.querySelector('main'); window.t_gone = 0; new MutationObserver((l) => { for (const m of l) for (const n of m.removedNodes) if (!n.dataset?.slChrome && !n.matches?.('.sl-cv-stage')) window.t_gone += 1; }).observe(window.t_main, { childList: true }); });
    const before = await x.page.evaluate(() => ({ m: window.t_measures(), ticks: window.t_ticks, y: scrollY }));
    await x.key('b');
    await x.is('board');
    const out = await x.page.evaluate(() => ({ m: window.t_measures(), y: scrollY, seen: getComputedStyle(document.querySelector('main > .section')).visibility, inert: document.querySelector('main > .section').inert, top: document.elementFromPoint(700, 300)?.closest('.sl-cv-stage') !== null, header: document.elementFromPoint(300, 20)?.closest('.sl-cv-bar') !== null }));
    must(out.m === before.m && out.y === before.y && out.seen === 'hidden' && out.inert && out.top && out.header, 'measured the same, out of sight', { before, out });
    await h.shot('board', x.page);
    await x.page.goBack();
    await x.is('full');
    await x.page.goForward();
    await x.is('board');
    await x.key('b');
    await x.is('full');
    const after = await x.page.evaluate(() => ({ m: window.t_measures(), ticks: window.t_ticks, y: scrollY, kept: window.t_main === document.querySelector('main'), gone: window.t_gone, inert: document.querySelectorAll('[inert]').length, seen: getComputedStyle(document.querySelector('main > .section')).visibility }));
    must(after.m === before.m && after.y === before.y && after.ticks > before.ticks + 10 && after.kept && !after.gone && !after.inert && after.seen === 'visible', 'as it was', { before, after });
    must((await x.at()).mark, 'no load', null);
  });

  await step('ten rounds leave nothing behind: elements, listeners, timers, styles, classes; and the next board draws at once', async () => {
    const x = await up('/tall', { init: count });
    const left = () => x.page.evaluate(() => ({ body: [...document.body.children].map((e) => e.localName + (e.className ? `.${e.className}` : '')).join(), head: document.head.children.length, on: [window.t_on.window(), window.t_on.document()], every: window.t_long.size, html: document.documentElement.className, bodyClass: document.body.className, style: document.documentElement.getAttribute('style'), host: document.querySelector('#stardust-host').getAttributeNames().join(), overflow: getComputedStyle(document.documentElement).overflow, on2: [window.__slBoard.pages.state.on, window.__slTurns.busy, window.__slTurns.waiting.length], frames: document.querySelectorAll('iframe').length }));
    const round = async () => { await x.key('b'); await x.is('board'); await x.key('b'); await x.is('full'); };
    const start = await left();
    await round();
    const once = await left();
    must(once.body === start.body && once.html === start.html && once.bodyClass === start.bodyClass && once.style === start.style && once.host === start.host && once.overflow === start.overflow && same(once.on2, [false, 0, 0]) && !once.frames, 'the page as before', { start, once });
    must(once.on[0] === start.on[0] && once.on[1] === start.on[1], 'listeners', [start.on, once.on]);
    for (let i = 0; i < 9; i += 1) await round();
    const ten = await left();
    must(same(ten, once), 'after ten', { once, ten });
    await x.key('b');
    await x.is('board');
    await x.until(() => document.querySelector('.sl-pv-frame iframe')?.contentDocument?.querySelector('main h2'));
    must((await x.at()).mark, 'the board again', null);
  });

  await step('left while its frames still load: none keeps a turn, none waits for one, and the next board opens its frames', async () => {
    let hold;
    let go;
    const x = await up('/blocks', { space: PAGES_SPACE, data: (y) => y.ctx.route((u) => u.pathname === '/blocks', async (r) => { if (hold && r.request().frame().parentFrame()) await hold; await r.continue().catch(() => {}); }) });
    hold = new Promise((ok) => { go = ok; });
    const turns = () => x.page.evaluate(() => ({ busy: window.__slTurns.busy, waiting: window.__slTurns.waiting.length }));
    await x.page.evaluate(() => { window.__slTurns.most = 2; }); // (more frames than turns)
    await x.key('b');
    await x.is('board');
    await x.until(() => window.__slTurns.busy === 2 && window.__slTurns.waiting.length > 0);
    await x.key('b');
    await x.is('full');
    must(same(await turns(), { busy: 0, waiting: 0 }), 'the turns', await turns());
    go();
    hold = null;
    await x.key('b');
    await x.is('board');
    await x.until(() => { const all = [...document.querySelectorAll('.sl-pv-frame iframe')]; return all.length > 2 && all.every((f) => f.contentDocument?.querySelector('main h2')) && !window.__slTurns.busy; });
  });

  await step('a part, its words, Point and the scroll are there again; so is an open card', async () => {
    const x = await up('/tall');
    await x.point();
    await x.page.evaluate(() => scrollTo({ top: 500, behavior: 'instant' }));
    await x.page.locator('#h3').click();
    await x.until(() => window.__slNext.ask().about === 'part');
    await x.$(FIELD).fill('Shorter, and warmer');
    const was = await x.page.evaluate(() => ({ y: scrollY, label: window.__slNext.ask().label }));
    await x.$(FIELD).evaluate((e) => e.blur());
    await x.key('b');
    await x.is('board');
    must(await x.words() === 'Shorter, and warmer', 'the words on the board', await x.words());
    must(await x.page.evaluate(() => window.__slBoard.state.sel) === 'page:/tall', 'the page\'s frame is the one selected', await x.page.evaluate(() => window.__slBoard.state.sel));
    await x.key('b');
    await x.is('full');
    const now = await x.page.evaluate(() => ({ y: scrollY, label: window.__slNext.ask().label }));
    must(same(now, was) && await x.words() === 'Shorter, and warmer' && await x.$('.nx-bar [data-n=point].on').count() === 1, 'as it was left', { was, now, words: await x.words() });
    // a card open, words typed in it
    await x.$(FIELD).fill('Bolder');
    await x.$(FIELD).press('Enter');
    await x.until(() => { const s = window.__stardustLive.state; return !Object.keys(s.working).length && s.threads.some((t) => t.entries.length > 1 && t.id === s.open); });
    await x.$(FIELD).fill('And a little larger');
    const open = await x.page.evaluate(() => window.__stardustLive.state.open);
    await x.$(FIELD).evaluate((e) => e.blur());
    for (const view of ['board', 'full']) {
      await x.key('b');
      await x.is(view);
      must(await x.page.evaluate(() => window.__stardustLive.state.open) === open && await x.words() === 'And a little larger' && await x.$('.nx-card.open').isVisible(), `the card and its words: ${view}`, [open, await x.words()]);
      // (over the board it is on the same part in the page's own frame)
      await x.until(() => window.__slNext.marks().length > 0);
    }
    // the card's Show, on the board: the page again, with the part in sight
    await x.key('b');
    await x.is('board');
    await x.$('.nx-card.open .nx-show').click();
    await x.is('full');
    await x.until(() => { const r = document.querySelector('#h3').getBoundingClientRect(); return r.top > 0 && r.bottom < innerHeight; });
  });

  await step('a change looked at while the page is under its board is not taken for a fault', async () => {
    const x = await up('/tall');
    const op = [{ op: 'attr', target: '#h2', name: 'data-seen', value: '1' }, { op: 'attr', target: 'main > .section:nth-child(2)', name: 'data-seen', value: '1' }];
    must(!(await x.page.evaluate((o) => window.__slCheck(o), op)).length, 'in sight', null);
    await x.page.evaluate((o) => { window.t_found = window.__slCheck(o); }, op); // (it waits 1.2 s before it looks)
    await x.key('b');
    await x.is('board');
    const found = await x.page.evaluate(() => window.t_found);
    must(!found.length, 'under the board', found);
  });

  await step('each way in: a press on the selected frame, Enter, the page\'s name, Open; a first press only selects, a drag only moves', async () => {
    const x = await up('/tall');
    const out = async () => { await x.key('b'); await x.is('board'); if (await x.page.evaluate(() => window.__slBoard.state.sel)) await x.key('Escape'); await x.until(() => !window.__slBoard.state.sel); };
    const mid = async () => { const b = await x.page.locator(`${FRAME} .box`).boundingBox(); return [b.x + b.width / 2, b.y + 60]; };
    await out();
    await x.page.mouse.click(...await mid());
    must((await x.at()).view === 'board' && await x.page.evaluate(() => window.__slBoard.state.sel) === 'page:/tall', 'the first press', await x.at());
    must(await x.page.locator('.sl-bd-tools [data-t="open"]').getAttribute('data-tip') === 'Open at full size', 'its Open says so', null);
    { const [a, b] = await mid(); await x.page.mouse.move(a, b); await x.page.mouse.down(); await x.page.mouse.move(a + 60, b + 20, { steps: 5 }); await x.page.mouse.up(); }
    await x.page.waitForTimeout(150);
    must((await x.at()).view === 'board', 'a drag', await x.at());
    await x.page.mouse.click(...await mid());
    await x.is('full');
    await out();
    await x.page.evaluate((id) => window.__slBoard.select(id), 'page:/tall');
    await x.key('Enter');
    await x.is('full');
    await out();
    await x.page.locator('.sl-cv-bar .nx-crumbs .sl-cv-back').click();
    await x.is('full');
    await out();
    await x.page.evaluate((id) => window.__slBoard.select(id), 'page:/tall');
    await x.page.locator('.sl-bd-tools [data-t="open"]').click();
    must((await x.is('full')).mark, 'never a load', null);
    must(x.ctx.pages().length === 1, 'never a tab', x.ctx.pages().length);
  });

  await step('a move at a time: what comes meanwhile is dropped with a word; Back during one is followed after it', async () => {
    const x = await up('/tall', { data: (y) => y.ctx.route('**/api/variants', async (r) => { if (y.hold) await y.hold; await r.continue(); }) });
    let go;
    x.hold = new Promise((ok) => { go = ok; });
    await x.key('b');
    await x.until(() => window.__slNext.moving());
    await x.key('b');
    await x.until(() => /One moment/.test(document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-hint')?.textContent || ''));
    await x.key('b');
    go();
    await x.is('board');
    x.hold = new Promise((ok) => { go = ok; });
    await x.key('b');
    await x.is('full');
    await x.key('b');
    await x.until(() => window.__slNext.moving() && /sl-variants/.test(location.search));
    await x.page.evaluate(() => history.back());
    await x.until(() => !/sl-variants/.test(location.search));
    go();
    await x.is('full');
    must((await x.at()).mark, 'no load', null);
  });

  await step('the board opened by its address: in with no load; a reload there and in again finds the page as it was left', async () => {
    const x = await up('/tall?q=1&sl-variants');
    await x.is('board');
    await x.key('b');
    must((await x.is('full')).mark && new URL(x.page.url()).search === '?q=1', 'in', x.page.url());
    await x.page.evaluate(() => scrollTo({ top: 700, behavior: 'instant' }));
    await x.point();
    await x.key('b');
    await x.is('board');
    await x.visit(x.page.url().slice(x.api.length));
    await x.is('board');
    await x.key('b');
    await x.is('full');
    must(Math.abs(await x.page.evaluate(() => scrollY) - 700) < 2 && await x.$('.nx-bar [data-n=point].on').count() === 1, 'the scroll and Point', await x.page.evaluate(() => scrollY));
    // what is kept over a load is kept under the address one is at, not the one the page was loaded with
    await x.$(FIELD).fill('Not sent yet');
    await x.visit('/tall?q=1');
    must((await x.is('full')).view === 'full' && await x.words() === 'Not sent yet', 'the words after a reload', await x.words());
  });

  await step('a variant\'s board, its page\'s, and Back: the variant\'s again, never the list of blocks', async () => {
    const x = await up(`/blocks?sl-variants&sl-root=${SEEDED.quoteFirst}`, { space: PAGES_SPACE });
    await x.is('board');
    const stops = (n) => x.until((k) => window.__slNext.where().crumbs.length === k, n);
    await stops(3);
    await x.page.locator('.sl-cv-bar .nx-crumbs a[data-root]').click();
    await stops(2);
    await x.page.goBack();
    await stops(3);
    must(!(await x.page.locator('.sl-cv-pick').count()) && (await x.at()).mark && await x.page.evaluate(() => window.__slBoard.nodes().length) === 2, 'the variant\'s board', await x.at());
    await x.key('b');
    must((await x.is('full')).mark && !new URL(x.page.url()).search, 'the page', x.page.url());
  });

  await step('a request that needs the board asks first, one question with two answers; the other one gives the words back and selects; a yes makes it there, with its files', async () => {
    const x = await up('/tall', { data: (y) => y.route({ output: 'variants', n: 2, parts: { content: 'For winter' } }) });
    await x.$('.nx-ask input[type=file]').setInputFiles({ name: 'brief.txt', mimeType: 'text/plain', buffer: Buffer.from('Winter comes first.') });
    await x.until(() => window.__slNext.ask().files.length === 1 && !document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-ask-spin'));
    const says = () => x.$('.nx-q > p').innerText();
    await x.ask('Two versions of this page for winter');
    await x.$('.nx-q').waitFor({ timeout: T(15) });
    must(await says() === ASKS && same(await x.$('.nx-q button').allInnerTexts(), ['Select a part', 'Make a draft']) && (await x.at()).view === 'full' && !x.asked.length, 'asked first', [await says(), x.asked]);
    await h.shot('asks', x.page);
    await x.$('.nx-q button.fill').evaluate((b) => b.click());
    must((await x.at()).view === 'full', 'a script answers nothing', null);
    await x.$('.nx-q button').first().click();
    await x.until(() => !document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-q'));
    must(await x.words() === 'Two versions of this page for winter' && (await x.page.evaluate(() => window.__slNext.ask().files.length)) === 1 && !x.asked.length, 'not now', [await x.words(), x.asked]);
    await x.$(FIELD).press('Enter');
    await x.$('.nx-q').waitFor({ timeout: T(15) });
    await x.$('.nx-q button.fill').click();
    const a = await x.is('board');
    await x.until(() => window.__slNext.panel().cards.some((c) => c.kind === 'failure')); // (told in the run's card: step 6)
    must(a.mark && !/sl-ask/.test(x.page.url()) && x.asked.length === 1 && x.asked[0].route === 'variants/make' && x.asked[0].n === 2 && x.asked[0].refs.length === 1 && /For winter/.test(x.asked[0].context), 'made on the board, in place', [a, x.page.url(), x.asked]);
    must(await x.words() === '', 'the ask is empty', await x.words());
  });

  await step('a new page asked for at full size: no question, its form has said it all; its place on the board at once, with no load; the same from the board', async () => {
    const x = await up('/tall');
    await x.ask('A new page');
    await x.until(() => window.__slNext.ask().form === 'new-page');
    await x.$('.nx-ask .nx-ask-path input').fill('/tall/winter');
    await x.$(FIELD).fill('A page about winter');
    await x.$(FIELD).press('Enter');
    must((await x.is('board')).mark && !(await x.$('.nx-q:visible').count()), 'the board at once, nothing asked, no load', null);
    await x.until(() => window.__slNext.panel().cards.some((c) => c.kind === 'failure')); // (told in the run's card: step 6)
    must(x.asked.length === 1 && x.asked[0].route === 'page/new' && x.asked[0].path === '/tall/winter' && x.asked[0].intent === 'A page about winter', 'made', x.asked);
  });

  await step('while something is made on the board one goes to the page and back, by B and by Back; what to improve shows how the page is used, and the page stays', async () => {
    const x = await up('/tall', { data: async (y) => { await y.route({ output: 'define' }); await y.ctx.route('**/api/variants/make', async (r) => { await y.making; await r.fulfill(sse({ type: 'done' })); }); } });
    await x.ask('What should I improve?');
    await x.until(() => window.__slNext.signals().face === 'signals');
    must((await x.at()).view === 'full' && !(await x.at()).out, 'the usage data, on the page (step 7)', await x.at());
    await x.$(FIELD).evaluate((e) => e.blur());
    await x.key('b');
    await x.is('board');
    let done;
    x.making = new Promise((ok) => { done = ok; });
    await x.ctx.unroute('**/api/ask/route');
    await x.route({ output: 'variants' });
    await x.ask('A version of it');
    await x.until(() => window.__slBoard.pages.state.running);
    const goes = () => x.page.evaluate(() => window.__slBoard.pages.state.running && !document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-hint'));
    await x.$(FIELD).evaluate((e) => e.blur());
    await x.key('b');
    await x.is('full');
    must(await goes(), 'B: it goes on, with no word against it', await x.at());
    await x.key('b');
    await x.is('board');
    await x.page.goBack();
    await x.is('full');
    must(await goes(), 'Back', await x.at());
    await x.key('b');
    await x.is('board');
    done();
    await x.until(() => !window.__slBoard.pages.state.running && !window.__slBoard.pages.state.checking);
    await x.key('b');
    await x.is('full');
  });

  await step('words in an address start nothing, nor does a mark in the tab: they wait in the ask. From a block\'s board a request sent for the page is made there at once, with its files: it was sent once', async () => {
    // (today's way starts a run 1.5 s after the board is up: the page's own clock is let past that before "nothing started" is said)
    const later = (p) => p.page.evaluate(() => new Promise((ok) => setTimeout(ok, 2500)));
    const x = await up('/tall?sl-variants&sl-ask=Three%20versions&sl-n=3');
    await x.is('board');
    await x.until(() => document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-ask textarea').value === 'Three versions');
    await later(x);
    must(!x.asked.length && !/sl-ask/.test(x.page.url()), 'nothing started', [x.asked, x.page.url()]);
    // marks a script of the page could have written
    const z = await up('/tall');
    await z.page.evaluate(() => sessionStorage.setItem('sl:nx-hand', JSON.stringify({ text: 'Forty versions', refs: ['x'], at: Date.now() })));
    await z.visit('/tall?sl-variants&sl-ask=Forty%20versions&sl-n=4');
    await z.is('board');
    await z.until(() => document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-ask textarea').value === 'Forty versions');
    await later(z);
    must(!z.asked.length, 'a mark that says the address\'s words starts nothing', z.asked);
    await z.page.evaluate(() => sessionStorage.setItem('sl:np-pending', JSON.stringify({ intent: 'A page nobody asked for', path: '/tall/evil', at: Date.now() })));
    await z.$(FIELD).fill('');
    await z.visit('/tall?sl-variants');
    await z.is('board');
    await z.until(() => window.__slNext.ask().form === 'new-page' && document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-ask textarea').value === 'A page nobody asked for');
    await later(z);
    must(await z.$('.nx-ask .nx-ask-path input').inputValue() === '/tall/evil' && /Not sent yet/.test(await z.$('.nx-ask-note').innerText()) && !z.asked.length, 'marks start nothing', z.asked);
    const y = await up('/blocks?sl-component=teaser', { space: PAGES_SPACE, data: (k) => k.route({ output: 'variants', n: 2 }) });
    await y.page.locator('.sl-bd-node').first().waitFor({ timeout: T(20) });
    await y.$('.nx-ask input[type=file]').setInputFiles({ name: 'brief.txt', mimeType: 'text/plain', buffer: Buffer.from('Winter comes first.') });
    await y.until(() => window.__slNext.ask().files.length === 1 && !document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-ask-spin'));
    await y.ask('Two versions of the page');
    await y.page.waitForURL((u) => u.searchParams.has('sl-variants'), { timeout: T(20) });
    await y.is('board');
    await y.until(() => window.__slNext.panel().cards.some((c) => c.kind === 'failure')); // (told in the run's card: step 6)
    must(y.asked.length === 1 && y.asked[0].followUp === 'Two versions of the page' && y.asked[0].refs.length === 1, 'made as it was sent, with its file', y.asked);
  });

  await step('a page whose own script loads it again on Back: the page comes back, with the words typed', async () => {
    const x = await up('/tall-loads');
    await x.$(FIELD).fill('Warmer words');
    await x.$(FIELD).evaluate((e) => e.blur());
    await x.key('b');
    must((await x.is('board')).mark && await x.words() === 'Warmer words', 'out', await x.words());
    await Promise.all([x.page.waitForEvent('load'), x.key('b')]);
    for (const f of ['capture.js', 'overlay.js']) await x.page.addScriptTag({ url: `${x.api}/${f}` });
    await x.ready();
    await x.is('full');
    must(await x.words() === 'Warmer words', 'the words', await x.words());
    await x.key('b');
    await x.is('board');
  });

  await step('a site that empties its storage, a narrow window, and reduced motion: the same moves', async () => {
    const x = await up('/tall-wiped');
    await x.page.evaluate(() => { window.t_wipe = true; });
    await x.until(() => window.t_wiped > 2);
    for (const view of ['board', 'full', 'board', 'full']) { await x.key('b'); must((await x.is(view)).mark, view, null); }
    const y = await up('/tall', { width: 640, height: 800 });
    for (const view of ['board', 'full']) { await y.key('b'); await y.is(view); await h.shot(`narrow-${view}`, y.page); }
    const z = await up('/tall', { reducedMotion: 'reduce', init: () => { window.t_moved = []; const was = Element.prototype.animate; Element.prototype.animate = function a(...r) { window.t_moved.push(this.className); return was.apply(this, r); }; } });
    for (const view of ['board', 'full']) { await z.key('b'); await z.is(view); }
    must(!(await z.page.evaluate(() => window.t_moved.length)), 'nothing moved', await z.page.evaluate(() => window.t_moved));
  });

  await step('the motion: the frame starts at the size of the window and ends where it stands; nothing of it is left', async () => {
    const x = await up('/tall', { init: () => { window.t_moved = []; const was = Element.prototype.animate; Element.prototype.animate = function a(k, o) { window.t_moved.push({ c: String(this.className?.baseVal ?? this.className), ms: o.duration, k: k.map((f) => f.transform || '') }); return was.call(this, k, o); }; } });
    await x.page.evaluate(() => scrollTo({ top: 300, behavior: 'instant' }));
    // (a board that takes more than 700 ms to come up has no motion: asked again, as a computer at work may need)
    let out = [];
    for (let i = 0; i < 6 && !out.length; i += 1) {
      if (i) { await x.key('b'); await x.is('full'); await x.page.evaluate(() => { window.t_moved = []; }); }
      await x.key('b');
      await x.is('board');
      out = await x.page.evaluate(() => window.t_moved.splice(0));
    }
    const world = out.find((m) => /sl-bd-world/.test(m.c));
    must(world?.ms === 480 && out.some((m) => m.c === 'nx-zoom' && m.ms === 480), 'out', out.slice(0, 3));
    const s = Number(/scale\(([\d.]+)\)/.exec(world.k[0])[1]);
    const w = await x.page.evaluate(() => document.querySelector('.sl-bd-node .box').offsetWidth);
    must(Math.abs(s * w - 1440) < 2, 'from the size of the window', [s, w]);
    // the frame's name stands over it, though it was placed while the frame moved
    const by = await x.page.evaluate(() => { const r = (q) => document.querySelector(q).getBoundingClientRect(); return { name: r('.sl-bd-node .sl-bd-lbl').bottom - r('.sl-bd-node .box').top, stuck: document.querySelectorAll('.sl-bd-lbl.stuck').length }; });
    must(Math.abs(by.name) < 12 && !by.stuck, 'the name over the frame', by);
    await x.key('b');
    await x.is('full');
    const back = (await x.page.evaluate(() => window.t_moved)).find((m) => /sl-bd-world/.test(m.c));
    must(back?.ms === 430 && !(await x.$('.nx-zoom').count()) && await x.page.evaluate(() => scrollY) === 300, 'in', back);
  });

  await step('a new page asked for on a board is made there, with the switch off too', async () => {
    const x = await up('/tall?sl-variants');
    await x.is('board');
    await x.ask('A new page');
    await x.until(() => window.__slNext.ask().form === 'new-page');
    await x.$(FIELD).fill('A page about spring');
    await x.$(FIELD).press('Enter');
    await x.until(() => window.__slNext.panel().cards.some((c) => c.kind === 'failure')); // (told in the run's card: step 6)
    must(x.asked.length === 1 && x.asked[0].intent === 'A page about spring' && !(await x.$('.nx-q').count()), 'at once, nothing asked', x.asked);
    const y = await up('/tall?sl-variants', { globals: { __SL_UI: 'now' }, data: (z) => z.route({ output: 'new-page', path: '/tall/spring' }) });
    must(await y.page.evaluate(() => window.__stardustLive.ui) === 'now', 'today\'s', null);
    await y.page.locator('.sl-bd-node').first().waitFor({ timeout: T(20) });
    await y.$('.bar .ask').click();
    await y.$('.xaskbar textarea').fill('A page about spring');
    await y.$('.xaskbar .send').click();
    await y.until(() => document.querySelector('.sl-pv-log')?.textContent.match(/No (variant|page) was made/));
    must(y.asked.length === 1 && y.asked[0].route === 'page/new' && y.asked[0].intent === 'A page about spring', 'today\'s way', y.asked);
  });


  await step('between two suggestions done together one leaves the board and comes back, by B and by Back', async () => {
    const x = await up('/tall');
    await x.key('b');
    await x.is('board');
    await x.page.evaluate(() => { window.__slNext.acts.busy = true; });
    await x.key('b');
    await x.is('full');
    await x.key('b');
    await x.is('board');
    await x.page.goBack();
    await x.is('full');
    must(await x.page.evaluate(() => window.__slNext.acts.busy), 'they go on', await x.at());
  });

  await step('a run that begins while the board is being left does not hold it: the page is there, and the run goes on', async () => {
    const x = await up('/tall');
    await x.key('b');
    await x.is('board');
    // the answer comes in the middle of the motion
    await x.page.evaluate(() => { const go = Element.prototype.animate; Element.prototype.animate = function a(...r) { window.__slBoard.pages.state.running = true; return go.apply(this, r); }; });
    await x.key('b');
    await x.is('full');
    must(await x.page.evaluate(() => window.__slBoard.pages.state.running), 'it goes on', await x.at());
  });

  await step('a new page\'s words are its own, whatever was asked before', async () => {
    const x = await up('/tall', { data: (y) => y.route({ output: 'variants', n: 2 }) });
    const no = async () => { await x.$('.nx-q button').first().click(); await x.until(() => !document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-q')); };
    await x.ask('Two versions for winter');
    await x.$('.nx-q').waitFor({ timeout: T(15) });
    await no();
    await x.$(FIELD).fill('');
    await x.ctx.unroute('**/api/ask/route');
    await x.ask('A new page');
    await x.until(() => window.__slNext.ask().form === 'new-page');
    await x.ask('A page about autumn');
    await x.is('board');
    await x.until(() => window.__slNext.panel().open);
    const said = await x.$('.nx-panel').innerText();
    must(said.includes('A page about autumn') && !said.includes('Two versions for winter'), 'the card says them', said);
  });

  await step('a page whose main holds fixed things, or is as tall as the window: the board covers the window, and the page is where it was', async () => {
    for (const where of ['/tall-held', '/tall-filter', '/tall-body', '/tall-high', '/tall-own']) {
      const x = await up(where);
      await x.page.evaluate(() => { scrollTo({ top: 600, behavior: 'instant' }); });
      await x.page.evaluate(() => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok))));
      await x.page.evaluate(() => { window.t_scrolls = 0; for (const t of [window, document.body]) t.addEventListener('scroll', () => { window.t_scrolls += 1; }); });
      const seen = () => x.page.evaluate(() => ({ y: scrollY, b: document.body.scrollTop, head: Math.round(document.querySelector('body > header').getBoundingClientRect().top), m: window.t_measures() }));
      const was = await seen();
      await x.key('b');
      await x.is('board');
      const on = await seen();
      const box = await x.page.evaluate(() => { const r = document.querySelector('.sl-cv-stage').getBoundingClientRect(); return [r.left, r.top, r.width, r.height, innerWidth, innerHeight]; });
      must(box[0] === 0 && box[1] === 48 && box[2] === box[4] && box[3] === box[5] - 48, `${where}: the board covers the window`, box);
      must(same(on, was) && !(await x.page.evaluate(() => window.t_scrolls)), `${where}: the page is not scrolled`, { was, on });
      await x.key('b');
      await x.is('full');
      must(same(await seen(), was), `${where}: as it was`, { was, now: await seen() });
      await x.ctx.close();
    }
  });

  await step('the keyboard\'s place on the page is there again; what the page made inert meanwhile stays inert', async () => {
    const x = await up('/tall');
    await x.page.evaluate(() => { const a = document.createElement('a'); a.href = '#h2'; a.id = 't_link'; a.textContent = 'A link'; document.querySelector('#h1').after(a); a.focus({ preventScroll: true }); });
    await x.key('b');
    await x.is('board');
    await x.page.evaluate(() => { document.querySelector('body > footer').inert = true; });
    await x.key('b');
    await x.is('full');
    const now = await x.page.evaluate(() => ({ on: document.activeElement.id, inert: [...document.querySelectorAll('[inert]')].map((e) => e.localName) }));
    must(now.on === 't_link' && same(now.inert, ['footer']), 'as they were', now);
    await x.page.evaluate(() => document.activeElement.blur());
    await x.key('b');
    await x.is('board');
    await x.page.locator('.sl-cv-bar .nx-crumbs .sl-cv-back').focus();
    await x.key('Enter');
    await x.is('full');
    must(await x.shadow((root) => !!root.activeElement?.closest('.nx-bar')), 'from the top bar: the toolbar', null);
  });

  await step('where boards are turned off a request that needs one says so, and keeps its words', async () => {
    const x = await up('/tall', { data: async (y) => { await y.route({ output: 'variants', n: 2 }); await y.ctx.route('**/api/identify', async (r) => { const a = await r.fetch(); await r.fulfill({ response: a, json: { ...await a.json(), off: ['variants'] } }); }); } });
    await x.ask('Two versions of this page');
    await x.until(() => /Boards are turned off here/.test(document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-ask-note')?.innerText || ''));
    must(await x.words() === 'Two versions of this page' && !(await x.$('.nx-q').count()) && !x.asked.length, 'said', await x.words());
  });

  await step('a page with a width of its own keeps it under the board, also with a scroll bar that takes room', async () => {
    const x = await up('/tall-wide');
    // (a browser with no window of its own draws no such bar: the page is told of one)
    const gone = await x.page.evaluate(() => innerWidth - document.documentElement.clientWidth);
    if (!gone) await x.page.evaluate(() => Object.defineProperty(document.documentElement, 'clientWidth', { configurable: true, get() { return innerWidth - 15; } }));
    const was = await x.page.evaluate(() => document.body.offsetWidth);
    await x.key('b');
    await x.is('board');
    const now = await x.page.evaluate(() => [document.body.offsetWidth, document.documentElement.offsetWidth, innerWidth]);
    must(now[0] === (gone ? was : was - 15) && now[1] <= now[2], 'its width', { gone, was, now });
  });
};
