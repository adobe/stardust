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
// Step 5, where you are: one address and one state, in a board's top bar and in the chip at full size.
import { NEWPAGE_SPACE, PAGES_SPACE } from '../harness.mjs';
import { SEEDED, SEEDED_NEWPAGE } from '../seed-pages.mjs';

const must = (ok, words, seen) => { if (!ok) throw new Error(`${words}: ${JSON.stringify(seen)}`); };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const CHIP = '.nx-where';
const BAR = '.sl-cv-bar';
const NO_DATA = { contentType: 'text/event-stream', body: 'data: {"type":"result"}\n\n' };

export default async (h) => {
  const { T, step } = h;
  const up = async (where, { space = '', data = null, ...more } = {}) => {
    const x = await h.open(more);
    await x.ctx.addInitScript((s) => { localStorage.setItem('sl:seen', '1'); if (s) localStorage.setItem('sl:space', s); }, space);
    await x.ctx.route('**/api/variants/data', (r) => r.fulfill(NO_DATA));
    await x.ctx.addInitScript(() => addEventListener('DOMContentLoaded', () => document.querySelector('main')?.firstElementChild?.classList.add('section'))); // (a board waits for the page's own sections)
    if (data) await data(x);
    x.where = () => x.page.evaluate(() => window.__slNext.where());
    x.until = (fn, arg) => x.page.waitForFunction(fn, arg, { timeout: T(20) });
    // the words as a person reads them: the stops, then the state
    x.chip = () => x.shadow((root) => { const el = root.querySelector('.nx-where'); const seen = (e) => !!e && getComputedStyle(e).display !== 'none' && getComputedStyle(e).visibility !== 'hidden' && e.getBoundingClientRect().width > 0;
      return seen(el) ? { stops: seen(el.querySelector('.nx-stops')) ? [...el.querySelectorAll('.nx-stops > :not(svg)')].map((e) => e.textContent) : null, state: el.querySelector('.nx-state')?.textContent } : null; });
    x.bar = () => x.page.evaluate((q) => ({ stops: [...document.querySelectorAll(`${q} .nx-crumbs > :not(.sep)`)].map((e) => e.textContent), state: document.querySelector(`${q} .nx-state`)?.textContent }), BAR);
    x.box = (q) => x.shadow((root, s) => { const r = root.querySelector(s).getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height }; }, q);
    if (where) await x.visit(where);
    return x;
  };

  await step('at full size the chip says the page and its state, the same words as where()', async () => {
    const x = await up('/demo');
    const w = await x.where();
    must(w.view === 'full' && w.crumbs.length === 2 && w.crumbs[1].here && w.crumbs[0].way && w.state === 'Live page' && w.on === 'page:/demo', 'where', w);
    must(same(await x.chip(), { stops: w.crumbs.map((c) => c.name), state: 'Live page' }), 'the chip', await x.chip());
    if (!(await x.$('.nx-bar [data-n=point].on').count())) await x.$('.nx-bar [data-n=point]').click();
    await x.page.locator('.hero h1').click();
    await x.$('.nx-ask textarea').fill('Bolder, please.');
    await x.page.keyboard.press('Enter');
    await x.until(() => window.__slNext.where().state === 'Live page · 1 change');
    must((await x.chip()).state === 'Live page · 1 change', 'the chip follows', await x.chip());
    await h.shot('full', x.page);
  });

  await step('the way from a page to its site is on the screen in every window that has the room: the switch gives way first', async () => {
    const x = await up('/demo');
    for (const width of [1600, 1440, 1280]) {
      await x.page.setViewportSize({ width, height: 900 });
      await x.page.waitForTimeout(150);
      const got = await x.shadow((root) => { const w = (q) => root.querySelector(q)?.offsetWidth || 0; const all = (q) => { const e = root.querySelector(q); return e.offsetWidth >= Math.min(30, e.scrollWidth); }; return { names: all('.nx-stops button') && all('.nx-stops b') && w('.nx-stops') > 0, state: w('.nx-state'), both: w('.nx-wip') }; });
      must(got.names && got.state > 30 && (width < 1600 || got.both > 30), `at ${width}`, got);
      await h.shot(`chip-${width}`, x.page);
    }
  });

  await step('the chip keeps to the toolbar\'s line wherever that is dragged, never over it; in a narrow window the state alone', async () => {
    const x = await up('/demo');
    const clear = async (what) => { const [c, b, a] = [await x.box(CHIP), await x.box('.nx-bar'), await x.box('.nx-ask')]; const over = (p, q) => p.l < q.r && q.l < p.r && p.t < q.b && q.t < p.b;
      must(!over(c, b) && !over(c, a) && c.l >= 0 && c.t >= 0 && c.r <= x.page.viewportSize().width && c.b <= x.page.viewportSize().height, what, { c, b, a }); return { c, b }; };
    const line = ({ c, b }) => Math.abs((c.t + c.b) - (b.t + b.b)) < 3 && Math.abs(c.h - b.h) < 2;
    const first = await clear('as it opens');
    must(line(first) && first.c.l === 14, 'at the bottom left, on the line', first);
    await h.shot('line', x.page);
    const grip = await x.box('.nx-bar [data-n=mark]');
    const drag = async (dx, dy) => { const g = await x.box('.nx-bar [data-n=mark]'); const p = [(g.l + g.r) / 2, (g.t + g.b) / 2]; await x.page.mouse.move(...p); await x.page.mouse.down(); await x.page.mouse.move(p[0] + dx, p[1] + dy, { steps: 6 }); await x.page.mouse.up(); };
    must(grip.w > 0, 'the grip', grip);
    await drag(0, -300);
    const second = await clear('dragged up');
    must(line(second) && second.c.t < first.c.t - 200, 'it went along', [first, second]);
    await drag(-900, 0);
    const third = await clear('dragged to the left');
    must(line(third) && third.c.l > third.b.r, 'at the right of a toolbar that stands left', third);
    await h.shot('dragged', x.page);
    await x.page.setViewportSize({ width: 640, height: 800 });
    await x.until(() => !document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-stops').offsetWidth);
    await clear('narrow');
    must(same(await x.chip(), { stops: null, state: 'Live page' }), 'the state alone', await x.chip());
    await h.shot('narrow', x.page);
  });

  await step('a page\'s board: the address and the state in the top bar; each kind by its name', async () => {
    const x = await up('/blocks?a=1&sl-variants', { space: PAGES_SPACE });
    await x.until(() => (window.__slBoard?.nodes() || []).length === 5);
    const w = await x.where();
    must(w.view === 'board' && w.crumbs.length === 2 && w.crumbs[1].here && w.crumbs[1].way && w.state === 'Live page · 1 change · 4 variants', 'where', w);
    must(same(await x.bar(), { stops: w.crumbs.map((c) => c.name), state: w.state.split(' · ')[0] }) && await x.chip() === null, 'the bar, and no chip', [await x.bar(), await x.chip()]);
    must(await x.page.locator(`${BAR} .sl-cv-back`).getAttribute('href') === '/blocks?a=1', 'the page\'s own address', await x.page.locator(`${BAR} .sl-cv-back`).getAttribute('href'));
    await h.shot('board', x.page);
    await x.visit(`/blocks?sl-variants&sl-root=${SEEDED.quoteFirst}`);
    await x.until(() => (window.__slBoard?.nodes() || []).length === 2);
    const r = await x.where();
    must(same(r.crumbs.slice(1).map((c) => [c.name, c.here, c.way]), [[w.crumbs[1].name, false, true], ['Quote first', true, false]]) && r.state === 'Draft · 1 variant', 'opened on a variant', r);
    await h.shot('variant', x.page);
    await x.page.locator(`${BAR} .nx-crumbs a[data-root]`).click();
    await x.until(() => window.__slNext.where().crumbs.length === 2);
    must((await x.bar()).state === w.state.split(' · ')[0], 'the page again', await x.bar());
  });

  await step('the page\'s name in the address is the way in, also in a tab Stardust opened', async () => {
    const x = await up('/blocks?sl-variants', { space: PAGES_SPACE, data: (y) => y.ctx.addInitScript(() => { sessionStorage.setItem('sl:cv-tab', '1'); sessionStorage.setItem('sl:cv-from', JSON.stringify({ path: '/demo', title: 'Demo' })); }) });
    await x.until(() => (window.__slBoard?.nodes() || []).length === 5);
    await x.page.locator(`${BAR} .sl-cv-back`).click();
    await x.page.waitForURL((u) => u.pathname === '/blocks' && !u.searchParams.has('sl-variants'), { timeout: T(20) });
    must(!x.page.isClosed(), 'the tab is still there', null);
  });

  await step('a block\'s board: today\'s address, what it holds, and the switch\'s place after it', async () => {
    const x = await up('/eds?sl-component=cards', { space: PAGES_SPACE });
    await x.page.locator('.sl-bd-node').first().waitFor({ timeout: T(20) });
    await x.until(() => window.__slNext.where().crumbs.at(-1).name === 'Cards' && !/Reading/.test(window.__slNext.where().state));
    const w = await x.where();
    must(w.view === 'board' && w.crumbs.length >= 2 && w.crumbs[0].way && w.on === null, 'where', w);
    must(same(await x.bar(), { stops: w.crumbs.map((c) => c.name), state: w.state.split(' · ')[0] }), 'the bar says the same', [w, await x.bar()]);
    await h.shot('block', x.page);
  });

  await step('a draft and a new page opened by their address: named in the chip, nothing said in passing; the page is the way to the board', async () => {
    const x = await up(`/blocks?sl-draft=vs_aaaaa1:quote-first`, { space: PAGES_SPACE });
    await x.until(() => window.__slNext.where().crumbs.at(-1).name === 'Quote first');
    const w = await x.where();
    must(w.view === 'full' && same(w.crumbs.map((c) => [c.here, c.way]), [[false, true], [true, false]]) && w.state === 'Draft' && w.on === `variant:${SEEDED.quoteFirst}`, 'where', w);
    must(same(await x.chip(), { stops: ['Back to the board', 'Quote first'], state: 'Draft' }) && !(await x.$('.toastwrap').innerText()).trim(), 'the chip, no toast', [await x.chip(), await x.$('.toastwrap').innerText()]);
    await h.shot('draft', x.page);
    await x.$(`${CHIP} button`).evaluate((b) => b.click());
    must(!/sl-variants/.test(x.page.url()), 'a script presses nothing', x.page.url());
    await x.$(`${CHIP} button`).click();
    await x.page.waitForURL((u) => u.search === '?sl-variants', { timeout: T(20) });
    const y = await up(`/blocks?sl-np=${SEEDED_NEWPAGE.thread}`, { space: NEWPAGE_SPACE });
    await y.until(() => window.__slNext.where().on?.startsWith('newpage:'));
    must(same((await y.chip()), { stops: ['Back to the board', SEEDED_NEWPAGE.path.slice(1)], state: 'Draft · new page' }), 'a new page', await y.chip());
  });

  await step('a draft that is gone says so and stays, with the board one press away; one that could not be read is not called gone', async () => {
    const x = await up('/blocks?sl-draft=vs_aaaaa1:no-such-one', { space: PAGES_SPACE });
    await x.$('.nx-gone').waitFor({ timeout: T(20) });
    must(/^This draft is not there any more\.\s+Step out to the board$/.test((await x.$('.nx-gone').innerText()).trim()) && !(await x.$('.toastwrap').innerText()).trim(), 'its words', await x.$('.nx-gone').innerText());
    await h.shot('gone', x.page);
    await x.$('.nx-gone .nx-go').click();
    await x.until(() => (window.__slBoard?.nodes() || []).length === 5);
    must(/\?sl-variants$/.test(x.page.url()) && !(await x.$('.nx-gone').count()), 'the board, and the address forgets the draft', x.page.url());
    let broken = true;
    const y = await up('/blocks?sl-draft=vs_aaaaa1:quote-first', { space: PAGES_SPACE, data: (z) => z.ctx.route('**/api/variants/doc', (r) => (broken ? r.abort() : r.continue())) });
    await y.$('.nx-gone').waitFor({ timeout: T(20) });
    must(/could not be read/.test(await y.$('.nx-gone').innerText()), 'not called gone', await y.$('.nx-gone').innerText());
    await y.page.keyboard.press('Escape');
    must(!(await y.$('.nx-gone').count()), 'Escape closes it', null);
    broken = false;
  });

  await step('a name with markup in it is only words', async () => {
    const evil = 'A <img src=x onerror="window.t_evil=1"> name';
    const x = await up('/blocks?sl-draft=vs_aaaaa1:quote-first', { space: PAGES_SPACE, data: (z) => z.ctx.route('**/api/variants/doc', async (r) => { const a = await r.fetch(); const j = await a.json(); j.variant.name = evil; await r.fulfill({ response: a, json: j }); }) });
    await x.until(() => window.__slNext.where().view === 'full' && window.__slNext.where().crumbs.length === 2 && window.__slNext.where().on?.startsWith('variant:'));
    must((await x.chip()).stops[1] === evil && !(await x.$(`${CHIP} img`).count()) && !(await x.page.evaluate(() => window.t_evil)), 'words', await x.chip());
  });

  await step('B over the card of a draft that is gone: the card goes with the page, the address stays the board\'s', async () => {
    const x = await up('/blocks?sl-draft=vs_aaaaa1:no-such-one', { space: PAGES_SPACE });
    await x.$('.nx-gone').waitFor({ timeout: T(20) });
    await x.page.keyboard.press('b');
    await x.until(() => window.__slNext.where().view === 'board' && !window.__slNext.moving());
    must(!(await x.$('.nx-gone').count()) && /sl-variants/.test(x.page.url()), 'no card over the board', x.page.url());
  });

  await step('words typed at a draft opened by its address are in the ask on the board after B', async () => {
    const x = await up('/blocks?sl-draft=vs_aaaaa1:quote-first', { space: PAGES_SPACE });
    await x.until(() => window.__slNext.where().crumbs.at(-1).name === 'Quote first');
    await x.$('.nx-ask textarea').fill('Not sent yet');
    await x.$('.nx-ask textarea').evaluate((e) => e.blur());
    await x.page.keyboard.press('b');
    await x.page.waitForURL((u) => u.search === '?sl-variants', { timeout: T(20) });
    await x.visit('/blocks?sl-variants');
    await x.until(() => (window.__slBoard?.nodes() || []).length === 5);
    must(await x.$('.nx-ask textarea').inputValue() === 'Not sent yet', 'the words', await x.$('.nx-ask textarea').inputValue());
  });

  await step('a narrow board gives up the site\'s name first and keeps the page\'s; a list that ends at 30 pages says "or more"', async () => {
    const x = await up('/blocks?sl-variants', { space: PAGES_SPACE, width: 700, height: 800 });
    await x.until(() => (window.__slBoard?.nodes() || []).length === 5);
    const a = await x.page.evaluate((q) => { const at = (s) => document.querySelector(`${q} ${s}`); const p = at('.nx-crumbs [aria-current]'); return { page: p.scrollWidth <= p.clientWidth && p.getBoundingClientRect().width > 0, site: at('.nx-crumbs > :first-child').getBoundingClientRect().width, state: at('.nx-state').getBoundingClientRect().width }; }, BAR);
    must(a.page && !a.site && a.state > 40, 'the page\'s name whole', a);
    await h.shot('narrow-board', x.page);
    // (one button: it goes on and off)
    const one = x.page.locator('.sl-cv-bar [data-prog]:visible');
    for (const on of [true, false]) { await one.click(); must((await one.count()) === 1 && (await x.page.evaluate(() => window.__slNext.progress().on)) === on, 'In progress, by one press', on); }
    const y = await up('/eds?sl-component=cards', { space: PAGES_SPACE });
    await y.page.locator('.sl-bd-node').first().waitFor({ timeout: T(20) });
    // (every page of the site read: then a count is the site's)
    await y.ctx.route('**/api/design/blocks', async (r) => { const a1 = await r.fetch(); return r.fulfill({ response: a1, json: { ...await a1.json(), whole: true, read: 40 } }); });
    await y.visit('/eds?sl-component=cards');
    await y.page.locator('.sl-bd-node').first().waitFor({ timeout: T(20) });
    const say = (n) => y.page.evaluate((k) => { const s = window.__slCanvas.state; s.where = { ...s.where, [s.id]: Array.from({ length: k }, (_, i) => ({ path: `/p${i}` })) }; return window.__slNext.where().state; }, n);
    // (how much of the site was read comes after the board's parts)
    for (const end = Date.now() + T(20); Date.now() < end && !/^Used on 12 pages/.test(await say(12)); ) await y.page.waitForTimeout(50);
    must(/^Used on 12 pages( ·|$)/.test(await say(12)) && /^Used on 30 pages or more( ·|$)/.test(await say(30)), 'the count', await say(30));
  });
};
