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
// Where you are (docs/NEXT.md, "next-05a-where"): one address and one state, in a chip at the bottom left at full size and in the
// top bar on a board, and window.__slNext.where() answers the words the screen shows. The steps need a page's board with drafts on
// it, so this file brings a server of its own with the smoke's seeded pages (seed-pages.mjs: /blocks with four drafts in two runs
// and a comment's change that is on; a new page's draft in another space), on the port after the three of next.mjs, and a page of
// its own. Stepping out and in is the next piece's: no step here presses a stop that leaves the view, except the standing card's
// one button, which ends on the page's board in the same document whoever does the stepping.
import path from 'node:path';
import { readFile, writeFile } from 'node:fs/promises';
import { startApi } from '../harness.mjs';
import { seedPages, seedNewPage, SEEDED, SEEDED_NEWPAGE } from '../seed-pages.mjs';

const PAGES = 'sp_smokepages';
const NEWPAGE = 'sp_smokenewpage';
const HEADING = 'sp_smokeheading';

export default async function where({ browser, step, before, watch, up, sweep, API, OUT, T }) {
  const port = Number(new URL(API).port) + 3;
  const MINE = `http://127.0.0.1:${port}`;
  const seed = async (state) => {
    await seedPages(state, { port, space: PAGES });
    await seedNewPage(state, { port, space: NEWPAGE });
    // the same page in a space of its own, where the first draft has a heading of its own (the smoke's drafts have none)
    await seedPages(state, { port, space: HEADING });
    const file = path.join(state, `threads_u_127_0_0_1_${port}_blocks_${HEADING}.json`);
    const threads = JSON.parse(await readFile(file, 'utf8'));
    for (const t of threads) {
      for (const e of t.entries) {
        if (e.variant?.slug === 'quote-first') e.variant.html = e.variant.html.replace('<main>', '<main><div><h1>The draft\'s own heading</h1></div>');
      }
    }
    await writeFile(file, JSON.stringify(threads));
  };
  const api = await startApi({ port, env: { SL_ON: 'next' }, seed });
  const made = [];
  // a window of its own: the switch as asked (null: nothing asked, today's interface), a space, a theme
  const tab = async ({ ui = 'next', space = '', theme = 'dark', width = 1440, height = 900, init = null } = {}) => {
    const ctx = await browser.newContext({ viewport: { width, height } });
    made.push(ctx);
    if (init) await ctx.addInitScript(init);
    await before(ctx, ui ? { __SL_API: MINE, __SL_UI: ui } : { __SL_API: MINE });
    await ctx.addInitScript(([sp, th]) => {
      try {
        if (sp) localStorage.setItem('sl:space', sp);
        localStorage.setItem('sl:theme', th);
      } catch {}
    }, [space, theme]);
    const p = await ctx.newPage();
    const problems = watch(p, MINE);
    return { p, problems };
  };
  const open = async (p, address) => {
    await p.goto(`${MINE}${address}`);
    await p.addScriptTag({ url: `${MINE}/capture.js` });
    await p.addScriptTag({ url: `${MINE}/overlay.js` });
    await up(p);
  };
  // (a page's board on a site with no usage data key says so once: not this file's matter, as in run.mjs)
  const clean = (problems, what) => {
    const real = problems.filter((x) => !/no usage data key/.test(x));
    problems.length = 0;
    if (real.length) throw new Error(`${what}: ${real.join('; ')}`);
  };
  const shot = (p, name) => p.screenshot({ path: path.join(OUT, `05a-${name}.png`) }).catch(() => {});
  const said = (p) => p.evaluate(() => window.__slNext.where());
  const until = (p, fn, arg, what) => p.waitForFunction(fn, arg, { timeout: T(20) }).catch(async () => {
    throw new Error(`${what}: ${JSON.stringify(await said(p).catch(() => null))}`);
  });
  // the chip as drawn: its stops, its state, its place beside the toolbar's
  const chip = (p) => p.evaluate(() => {
    const r = document.getElementById('stardust-host').shadowRoot;
    const el = r.querySelector('.nx-where');
    const tb = r.querySelector('.nx-bar') || r.querySelector('.bar');
    const box = (x) => {
      const b = x.getBoundingClientRect();
      return { l: b.left, r: b.right, t: b.top, b: b.bottom, h: b.height };
    };
    const seen = (x) => !!x && x.getClientRects().length > 0;
    if (!el) return null;
    const stops = [...el.querySelectorAll('.nx-where-adr > :not(.nx-where-sep)')];
    return {
      seen: seen(el),
      tight: el.classList.contains('nx-tight'),
      lead: el.classList.contains('nx-lead'),
      address: seen(el.querySelector('.nx-where-adr')),
      stops: stops.map((x) => x.textContent),
      tags: stops.map((x) => x.localName),
      state: el.querySelector('.nx-state')?.textContent ?? null,
      box: box(el),
      bar: box(tb),
      ground: getComputedStyle(el).backgroundColor,
      barGround: getComputedStyle(tb).backgroundColor,
      corner: getComputedStyle(el).borderTopLeftRadius,
      barCorner: getComputedStyle(tb).borderTopLeftRadius,
    };
  });
  // a board's top bar as drawn: its stops, its state, what is left of today's
  const bar = (p) => p.evaluate(() => {
    const b = document.querySelector('.sl-cv-bar');
    const nav = b?.querySelector('.crumbs');
    if (!nav) return null;
    const stops = [...nav.children].filter((x) => !x.classList.contains('sep'));
    return {
      label: nav.getAttribute('aria-label'),
      stops: stops.map((x) => x.textContent),
      tags: stops.map((x) => `${x.localName}${x.classList.contains('sl-cv-back') ? '.back' : ''}${x.dataset.nxWay ? `:${x.dataset.nxWay}` : ''}`),
      hrefs: stops.map((x) => x.getAttribute('href')),
      state: b.querySelector('.nx-state')?.textContent ?? null,
      lead: b.querySelector('.nx-state b')?.textContent ?? null,
      count: b.querySelector('.count')?.textContent ?? null,
      chip: !!document.getElementById('stardust-host').shadowRoot.querySelector('.nx-where:not([hidden])'),
    };
  });
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const names = (w) => w.crumbs.map((c) => c.name);
  const ways = (w) => w.crumbs.map((c) => `${c.here ? 'here' : ''}${c.way ? 'way' : ''}` || 'plain');

  try {
    await step('at full size: the chip holds the address and the state, on the toolbar\'s line', async () => {
      const { p, problems } = await tab({ space: PAGES });
      await open(p, '/blocks');
      await until(p, () => window.__slNext?.where?.().state === 'Live page · 1 change', null, 'the live page with one change on');
      const w = await said(p);
      if (w.view !== 'full' || w.crumbs.length !== 2 || ways(w).join() !== 'plain,here' || w.crumbs[1].name !== '/blocks' || w.on !== 'page:/blocks') throw new Error(`where() on the live page: ${JSON.stringify(w)}`);
      await until(p, () => !!document.getElementById('stardust-host').shadowRoot.querySelector('.nx-where:not([hidden]) .nx-state'), null, 'the chip was not drawn');
      const c = await chip(p);
      if (!c.seen || !same(c.stops, names(w)) || c.tags.join() !== 'span,b' || c.state !== w.state) throw new Error(`the chip says ${JSON.stringify(c)}, where() ${JSON.stringify(w)}`);
      // its place: 14 px from the left, the toolbar's line, height and corners, and clear of the toolbar
      if (Math.abs(c.box.l - 14) > 1 || Math.abs(c.box.b - c.bar.b) > 1 || Math.abs(c.box.h - c.bar.h) > 1 || c.corner !== c.barCorner || c.box.r > c.bar.l - 11) throw new Error(`the chip's place: ${JSON.stringify(c.box)}, the toolbar's ${JSON.stringify(c.bar)}, corners ${c.corner} and ${c.barCorner}`);
      if (c.ground !== c.barGround) throw new Error(`the chip's ground is ${c.ground}, the toolbar's ${c.barGround}`);
      await sweep(p, 'at full size, with the chip');
      await shot(p, 'chip-live-page');
      // closed: nothing of it shows; open again: it is back
      await p.evaluate(() => window.__stardustLive.toggle());
      if ((await chip(p)).seen) throw new Error('the chip shows while Stardust is closed');
      await p.evaluate(() => window.__stardustLive.toggle());
      if (!(await chip(p)).seen) throw new Error('the chip did not come back when Stardust opened again');
      clean(problems, 'the live page');
    });

    await step('a draft and a new page\'s draft opened by their address: the chip says what the tab shows, and no toast does', async () => {
      const { p, problems } = await tab({ space: PAGES });
      await open(p, '/blocks?sl-draft=vs_aaaaa1:quote-first');
      await until(p, () => window.__slNext?.where?.().state === 'Draft', null, 'the draft at full size');
      let w = await said(p);
      if (w.view !== 'full' || !same(names(w).slice(1), ['/blocks', 'Quote first']) || ways(w).join() !== 'plain,way,here' || w.on !== `variant:${SEEDED.quoteFirst}`) throw new Error(`where() on a draft: ${JSON.stringify(w)}`);
      let c = await chip(p);
      // (the last two stops; the page, an ancestor, is the way out: a button)
      if (!same(c.stops, ['/blocks', 'Quote first']) || c.tags.join() !== 'button,b' || c.state !== 'Draft') throw new Error(`the chip on a draft: ${JSON.stringify(c)}`);
      let toast = await p.evaluate(() => document.getElementById('stardust-host').shadowRoot.querySelector('.toast')?.textContent || '');
      if (/Draft|drawn by Stardust/.test(toast)) throw new Error(`a toast still says what the tab shows: ${toast}`);
      await shot(p, 'chip-draft');
      clean(problems, 'a draft at full size');

      const np = await tab({ space: NEWPAGE });
      await open(np.p, `/blocks?sl-np=${SEEDED_NEWPAGE.thread}`);
      await until(np.p, () => window.__slNext?.where?.().state === 'Draft · new page', null, 'a new page\'s draft at full size');
      w = await said(np.p);
      const last = SEEDED_NEWPAGE.path.split('/').pop();
      // (the page the new page was asked from is in the address, before the new page's own name, and is the way out to its board,
      // as for a draft: Site > the page > the new page. Before, the address read Site > the new page, without the page's name)
      if (!same(names(w).slice(1), ['/blocks', last]) || ways(w).join() !== 'plain,way,here' || w.on !== `newpage:${SEEDED_NEWPAGE.thread}`) throw new Error(`where() on a new page's draft: ${JSON.stringify(w)}`);
      c = await chip(np.p);
      if (!same(c.stops, ['/blocks', last]) || c.tags.join() !== 'button,b' || c.state !== 'Draft · new page') throw new Error(`the chip on a new page's draft: ${JSON.stringify(c)}`);
      toast = await np.p.evaluate(() => document.getElementById('stardust-host').shadowRoot.querySelector('.toast')?.textContent || '');
      if (/new page/.test(toast)) throw new Error(`a toast still says what the tab shows: ${toast}`);
      await shot(np.p, 'chip-new-page');
      // the page's name in the chip steps out to the page's board, with the new page's frame selected
      await np.p.locator('#stardust-host .nx-where [data-nx-way="out"]').click();
      await until(np.p, (id) => window.__slNext.where().view === 'board' && window.__slBoard?.state?.sel === id, `newpage:${SEEDED_NEWPAGE.thread}`, 'the page\'s name in the chip of a new page\'s draft did not step out to the board');
      clean(np.problems, 'a new page\'s draft at full size');
    });

    await step('a draft that is not there any more: a card that stands, with one button that steps out to the board', async () => {
      const { p, problems } = await tab({ space: PAGES });
      await open(p, '/blocks?sl-draft=vs_zzzzz9:not-there');
      const card = p.locator('#stardust-host .nx-gone');
      await card.waitFor({ timeout: T(15) });
      const words = await card.locator('p').textContent();
      const buttons = await card.locator('button').allTextContents();
      if (words !== 'This draft is not there any more.' || buttons.join() !== 'Step out to the board') throw new Error(`the card says ${JSON.stringify(words)} with ${JSON.stringify(buttons)}`);
      const toast = await p.evaluate(() => document.getElementById('stardust-host').shadowRoot.querySelector('.toast')?.textContent || '');
      if (/not there/.test(toast)) throw new Error(`a toast says it too: ${toast}`);
      // (the page itself is the live page, and the chip says so)
      const w = await said(p);
      if (w.view !== 'full' || !/^Live page/.test(w.state)) throw new Error(`where() beside the card: ${JSON.stringify(w)}`);
      await shot(p, 'gone');
      // it stands: still there after the time a toast takes
      await p.waitForTimeout(4500);
      if (!(await card.count())) throw new Error('the card went by itself');
      await p.evaluate(() => { window.__nxSame = 1; });
      await card.locator('button').click();
      await until(p, () => window.__slNext.where().view === 'board', null, 'the button did not step out to the board');
      const after = await p.evaluate(() => ({ same: window.__nxSame, search: location.search, card: !!document.getElementById('stardust-host').shadowRoot.querySelector('.nx-gone') }));
      if (after.same !== 1 || !/sl-variants/.test(after.search) || /sl-draft/.test(after.search) || after.card) throw new Error(`after the button: ${JSON.stringify(after)}`);
      await p.waitForTimeout(800);
      clean(problems, 'a draft that is gone');
    });

    await step('a page\'s board: Site, the page, and the state in words; a board that starts on a variant, and one level up from it', async () => {
      const { p, problems } = await tab({ space: PAGES });
      await open(p, '/blocks?sl-variants');
      await until(p, () => window.__slNext?.where?.().state === 'Live page · 1 change · 4 variants', null, 'the page\'s board with its four drafts');
      let w = await said(p);
      // (the site's name is a way from step 9 on: the site as found, next.d/09b-site.mjs)
      if (w.view !== 'board' || w.crumbs.length !== 2 || ways(w).join() !== 'way,hereway' || w.crumbs[1].name !== '/blocks' || w.on !== 'page:/blocks') throw new Error(`where() on a page's board: ${JSON.stringify(w)}`);
      await until(p, () => document.querySelector('.sl-cv-bar .nx-state')?.textContent === 'Live page · 1 change · 4 variants', null, 'the top bar did not follow');
      let b = await bar(p);
      // (the site's name is the way out to the site, from step 9 on; the page's name is the way in)
      if (b.label !== 'Where you are' || !same(b.stops, names(w)) || b.tags.join() !== 'a,a:in' || !/[?&]sl-system(&|$)/.test(b.hrefs[0]) || b.state !== w.state || b.lead !== 'Live page' || b.count !== null || b.chip) throw new Error(`the top bar: ${JSON.stringify(b)}`);
      if (new URL(b.hrefs[1], MINE).search !== '' || new URL(b.hrefs[1], MINE).pathname !== '/blocks') throw new Error(`the page's name leads to ${b.hrefs[1]}`);
      await sweep(p, 'on a page\'s board');
      await shot(p, 'board-page');
      clean(problems, 'a page\'s board');

      // opened on a variant: the page is an ancestor, a way one level up; the variant is where one is, with its own state first
      await open(p, `/blocks?sl-variants&sl-root=${SEEDED.quoteFirst}`);
      await until(p, () => window.__slNext?.where?.().state === 'Draft · 1 variant', null, 'the board opened on a variant');
      w = await said(p);
      if (!same(names(w).slice(1), ['/blocks', 'Quote first']) || ways(w).join() !== 'way,way,here' || w.on !== `variant:${SEEDED.quoteFirst}`) throw new Error(`where() on a variant's board: ${JSON.stringify(w)}`);
      await until(p, () => document.querySelector('.sl-cv-bar .nx-state')?.textContent === 'Draft · 1 variant', null, 'the top bar did not follow');
      b = await bar(p);
      if (!same(b.stops, names(w)) || b.tags.join() !== 'a,a:root,b' || b.lead !== 'Draft') throw new Error(`the top bar on a variant's board: ${JSON.stringify(b)}`);
      await shot(p, 'board-variant');
      await p.evaluate(() => { window.__nxSame = 1; });
      await p.locator('.sl-cv-bar .crumbs a[data-nx-way="root"]').click();
      await until(p, () => window.__slNext.where().crumbs.length === 2 && /^Live page/.test(window.__slNext.where().state), null, 'the page\'s name did not open the board one level up');
      const up1 = await p.evaluate(() => ({ same: window.__nxSame, search: location.search }));
      if (up1.same !== 1 || /sl-root/.test(up1.search)) throw new Error(`one level up: ${JSON.stringify(up1)}`);
      await p.waitForTimeout(800);
      clean(problems, 'a variant\'s board');

      // a new page's draft on its page's board: named in the state
      const np = await tab({ space: NEWPAGE });
      await open(np.p, '/blocks?sl-variants');
      await until(np.p, () => window.__slNext?.where?.().state === 'Live page · 1 new page', null, 'the board with a new page\'s draft');
      await np.p.waitForTimeout(800);
      clean(np.problems, 'a board with a new page');
    });

    await step('a block\'s board opened by its address: the page it came from, the block, and the state (twin of the block board\'s step)', async () => {
      const { p, problems } = await tab();
      await open(p, '/blocks?sl-component=teaser');
      await p.locator('.sl-cv-nav').waitFor({ timeout: T(15) });
      await p.waitForSelector('.sl-bd-node [data-block-name="teaser"]', { timeout: T(15) });
      await until(p, () => window.__slNext?.where?.().crumbs.at(-1)?.name === 'Teaser', null, 'the block\'s board');
      let w = await said(p);
      // (next-09c-navigator-block: on a block's board the address is the site's name, the way out to the site, then Blocks, then
      // the block; today's way back is no stop of it any more)
      if (w.view !== 'board' || !same(names(w).slice(1), ['Blocks', 'Teaser']) || ways(w).join() !== 'way,plain,here' || w.on !== 'block:teaser') throw new Error(`where() on a block's board: ${JSON.stringify(w)}`);
      let b = await bar(p);
      // (the first stop is a link to the site; a board that holds nothing yet has no state to say)
      if (!same(b.stops, names(w)) || b.tags.join() !== 'a,span,b' || !/^\/blocks\?sl-system$/.test(b.hrefs[0]) || b.state !== w.state || b.count !== null || b.chip) throw new Error(`the top bar: ${JSON.stringify(b)}, where() ${JSON.stringify(w)}`);
      // a look asked for: the state says it is being made, then what the board holds, by its name
      await p.locator('#stardust-host .nx-ask textarea').fill('A new variant of Teaser: calmer');
      await p.locator('#stardust-host .nx-ask textarea').press('Enter');
      await until(p, () => window.__slNext.where().state === '1 variant', null, 'the state did not come to say the look');
      await until(p, () => document.querySelector('.sl-cv-bar .nx-state')?.textContent === '1 variant', null, 'the top bar did not follow');
      w = await said(p);
      b = await bar(p);
      if (!same(b.stops, names(w)) || b.state !== w.state || b.count !== null) throw new Error(`the top bar with a look: ${JSON.stringify(b)}, where() ${JSON.stringify(w)}`);
      await sweep(p, 'on a block\'s board');
      await shot(p, 'board-block');
      clean(problems, 'a block\'s board');
    });

    await step('beside a draft the page keeps its own name, and the draft the name the person gave it on the board', async () => {
      // a page with a heading of its own (put there before Stardust comes, as the site would), a draft with another
      const { p, problems } = await tab({ space: HEADING, init: () => {
        if (window.top !== window) return;
        addEventListener('DOMContentLoaded', () => {
          const d = document.createElement('div');
          d.className = 'section';
          d.innerHTML = '<h1>The page\'s heading</h1>';
          document.querySelector('main')?.prepend(d);
        });
      } });
      await open(p, '/blocks');
      await until(p, () => window.__slNext?.where?.().crumbs.at(-1)?.name === 'The page\'s heading', null, 'the live page named by its heading');
      await open(p, '/blocks?sl-draft=vs_aaaaa1:quote-first');
      await until(p, () => window.__slNext?.where?.().state === 'Draft', null, 'the draft at full size');
      // (the draft is drawn over the document by now: its heading is the document's first)
      await until(p, () => document.querySelector('main h1')?.textContent === 'The draft\'s own heading', null, 'the draft with its own heading was not drawn');
      await p.waitForTimeout(300);
      let w = await said(p);
      if (!same(names(w).slice(1), ['The page\'s heading', 'Quote first'])) throw new Error(`beside a draft with a heading of its own the address reads ${JSON.stringify(names(w))}`);
      let c = await chip(p);
      if (!same(c.stops, ['The page\'s heading', 'Quote first'])) throw new Error(`the chip beside a draft with a heading of its own: ${JSON.stringify(c.stops)}`);
      clean(problems, 'a draft with a heading of its own');
      // the name the person gave the draft on the board (what the site keeps of its boards) comes first, as on its frame
      await p.route(`${MINE}/api/elements`, async (r) => {
        const res = await r.fetch();
        const body = await res.json().catch(() => ({}));
        body.board = { at: {}, from: {}, review: {}, ...(body.board || {}), names: { [`variant:${SEEDED.quoteFirst}`]: 'My own name for it' } };
        return r.fulfill({ response: res, json: body });
      });
      await open(p, '/blocks?sl-draft=vs_aaaaa1:quote-first');
      await until(p, () => window.__slNext?.where?.().crumbs.at(-1)?.name === 'My own name for it', null, 'the draft named as the person named it');
      w = await said(p);
      c = await chip(p);
      if (!same(names(w).slice(1), ['The page\'s heading', 'My own name for it']) || !same(c.stops, names(w).slice(1))) throw new Error(`the draft's own name: where() ${JSON.stringify(names(w))}, the chip ${JSON.stringify(c.stops)}`);
      await p.unroute(`${MINE}/api/elements`);
      clean(problems, 'a draft named by the person');

      // names of ordinary length: the address stays in sight, its stops cut to the room beside the toolbar, and nothing folds
      const long = await tab({ space: PAGES, init: () => {
        if (window.top !== window) return;
        addEventListener('DOMContentLoaded', () => {
          const m = document.createElement('meta');
          m.setAttribute('property', 'og:site_name');
          m.content = 'A site with a name of thirty eight chars';
          document.head.append(m);
          const d = document.createElement('div');
          d.className = 'section';
          d.innerHTML = '<h1>A heading that runs to fifty six letters, as headings do</h1>';
          document.querySelector('main')?.prepend(d);
        });
      } });
      await open(long.p, '/blocks');
      await until(long.p, () => window.__slNext?.where?.().state === 'Live page · 1 change', null, 'the live page with long names');
      await long.p.waitForTimeout(300);
      c = await chip(long.p);
      const cut = await long.p.evaluate(() => [...document.getElementById('stardust-host').shadowRoot.querySelectorAll('.nx-where-adr > :not(.nx-where-sep)')].map((x) => x.scrollWidth > x.clientWidth));
      if (!c.seen || c.tight || !c.address || c.state !== 'Live page · 1 change' || c.box.r > c.bar.l - 11 || !cut.some(Boolean)) throw new Error(`with long names the chip is ${JSON.stringify({ ...c, cut })}`);
      await shot(long.p, 'chip-long-names');
      // the toolbar dragged over the chip's place and away again: the chip gives way and comes back with it, with no other draw
      const grip = await long.p.evaluate(() => {
        const r = document.getElementById('stardust-host').shadowRoot.querySelector('.nx-bar [data-n="mark"]').getBoundingClientRect();
        return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      });
      const clear = async (what) => {
        await long.p.waitForTimeout(80);
        const k = await chip(long.p);
        const under = k.seen && k.box.r > k.bar.l - 11 && k.box.l < k.bar.r + 11 && k.box.b > k.bar.t && k.box.t < k.bar.b;
        if (under) throw new Error(`${what}: the toolbar lies over the chip: ${JSON.stringify({ chip: k.box, toolbar: k.bar })}`);
        return k;
      };
      await long.p.mouse.move(grip.x, grip.y);
      await long.p.mouse.down();
      await long.p.mouse.move(grip.x - 300, grip.y, { steps: 6 });
      await clear('while the toolbar is dragged over the chip');
      await long.p.mouse.move(grip.x - 420, grip.y, { steps: 4 });
      await clear('with the toolbar dragged further');
      await long.p.mouse.move(grip.x, grip.y - 300, { steps: 6 });
      const away = await clear('with the toolbar dragged away');
      await long.p.mouse.up();
      if (!away.seen || !away.address) throw new Error(`with the toolbar dragged away the chip did not come back whole: ${JSON.stringify(away)}`);
      clean(long.problems, 'long names, and the toolbar dragged');
    });

    await step('the light theme: the chip is the toolbar\'s white; on a board the address keeps the bar\'s own inks', async () => {
      const { p, problems } = await tab({ space: PAGES, theme: 'light' });
      await open(p, '/blocks?sl-draft=vs_aaaaa1:quote-first');
      await until(p, () => window.__slNext?.where?.().state === 'Draft', null, 'the draft at full size, light');
      const c = await chip(p);
      const ink = await p.evaluate(() => getComputedStyle(document.getElementById('stardust-host').shadowRoot.querySelector('.nx-where-adr b')).color);
      if (c.ground !== c.barGround || !/^rgba?\(255, 255, 255/.test(c.ground) || ink !== 'rgb(29, 29, 31)') throw new Error(`the chip in the light theme: ground ${c.ground}, the toolbar's ${c.barGround}, ink ${ink}`);
      await sweep(p, 'at full size in the light theme');
      await shot(p, 'chip-draft-light');
      await open(p, '/blocks?sl-variants');
      await until(p, () => /4 variants/.test(document.querySelector('.sl-cv-bar .nx-state')?.textContent || ''), null, 'the page\'s board, light');
      await sweep(p, 'on a page\'s board in the light theme');
      await shot(p, 'board-page-light');
      await p.waitForTimeout(800);
      clean(problems, 'the light theme');
    });

    await step('a narrow window: the state alone, never under the toolbar; a phone keeps today\'s interface', async () => {
      // (860 px: the address would run under the toolbar, so the state stands alone; narrower, the state's first words alone, and
      // where nothing has room beside the toolbar the chip gives way; where() answers the same words throughout)
      for (const width of [860, 700, 620]) {
        const { p, problems } = await tab({ space: PAGES, width });
        await open(p, '/blocks');
        await until(p, () => window.__slNext?.where?.().state === 'Live page · 1 change', null, `the live page at ${width} px`);
        await until(p, () => !!document.getElementById('stardust-host').shadowRoot.querySelector('.nx-where .nx-state'), null, `the chip at ${width} px`);
        await p.waitForTimeout(400);
        const c = await chip(p);
        const under = c.seen && c.box.r > c.bar.l - 11 && c.box.l < c.bar.r && c.box.b > c.bar.t && c.box.t < c.bar.b;
        if (c.address || under || (c.seen && !c.tight) || (width === 860 && (!c.seen || c.lead || c.state !== 'Live page · 1 change'))) throw new Error(`at ${width} px: ${JSON.stringify(c)}`);
        if (width !== 620) await shot(p, `chip-${width}`);
        clean(problems, `a window ${width} px wide`);
      }
      const { p, problems } = await tab({ space: PAGES, width: 480 });
      await open(p, '/blocks');
      const phone = await p.evaluate(() => ({ ui: window.__stardustLive.ui, next: typeof window.__slNext, chip: !!document.getElementById('stardust-host').shadowRoot.querySelector('.nx-where') }));
      if (phone.ui !== 'now' || phone.next !== 'undefined' || phone.chip) throw new Error(`on a phone: ${JSON.stringify(phone)}`);
      clean(problems, 'a phone');
    });

    await step('with the switch off nothing changed: today\'s crumbs and count, no chip, the toasts', async () => {
      const { p, problems } = await tab({ ui: null, space: PAGES });
      await open(p, '/blocks');
      await p.waitForTimeout(600);
      const full = await p.evaluate(() => ({ ui: window.__stardustLive.ui, next: typeof window.__slNext, chip: !!document.getElementById('stardust-host').shadowRoot.querySelector('.nx-where, .nx-gone') }));
      if (full.ui !== 'now' || full.next !== 'undefined' || full.chip) throw new Error(`at full size: ${JSON.stringify(full)}`);
      await open(p, '/blocks?sl-variants');
      await p.waitForFunction(() => document.querySelector('.sl-cv-bar .count')?.textContent === '4 variants', null, { timeout: T(20) }).catch(async () => {
        throw new Error(`the page's board's count: ${JSON.stringify(await bar(p))}`);
      });
      let b = await bar(p);
      if (b.label !== 'Where this board starts' || b.tags.join() !== 'a.back,b' || b.stops[1] !== '/blocks' || b.state !== null) throw new Error(`the page's board's top bar: ${JSON.stringify(b)}`);
      await p.waitForTimeout(800);
      clean(problems, 'a page\'s board, the switch off');
      await open(p, '/blocks?sl-component=teaser');
      await p.waitForSelector('.sl-bd-node [data-block-name="teaser"]', { timeout: T(15) });
      b = await bar(p);
      if (b.label !== 'Where this board starts' || !same(b.stops, ['Blocks', 'Teaser']) || b.tags.join() !== 'a.back,b' || b.state !== null) throw new Error(`the block's board's top bar: ${JSON.stringify(b)}`);
      await open(p, '/blocks?sl-draft=vs_zzzzz9:not-there');
      await p.waitForFunction(() => document.getElementById('stardust-host').shadowRoot.querySelector('.toast')?.textContent === 'That draft is not there any more.', null, { timeout: T(15) }).catch(() => {
        throw new Error('the toast of a draft that is gone did not come');
      });
      await open(p, '/blocks?sl-draft=vs_aaaaa1:quote-first');
      await p.waitForFunction(() => /^Draft “Quote first”: drawn by Stardust/.test(document.getElementById('stardust-host').shadowRoot.querySelector('.toast')?.textContent || ''), null, { timeout: T(15) }).catch(() => {
        throw new Error('the toast of a draft opened by its address did not come');
      });
      clean(problems, 'the switch off');
    });
  } finally {
    for (const ctx of made) await ctx.close().catch(() => {});
    await api.stop();
  }
}
