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
// Out and in (docs/NEXT.md, "next-05b-out-and-in"): a page's board entered and left in place. No document is loaded between a
// page and its board, the page comes back as it was, nothing of the board is left in the document, what was selected is
// selected again, and a request that is made on the board asks before it moves the view. The steps need a page's board with
// drafts on it, so this file brings a server of its own with the smoke's seeded pages (seed-pages.mjs), on the second port
// after the three of next.mjs, and windows of its own. The page is made tall here (the smoke's is one screen), so that its
// scroll has something to keep and its frame something to be measured for.
import path from 'node:path';
import { startApi } from '../harness.mjs';
import { seedPages, seedNewPage } from '../seed-pages.mjs';

const PAGES = 'sp_smokepages';
const NEWPAGE = 'sp_smokenewpage';
const BOARD = ['.sl-cv-bar', '.sl-cv-stage', '.sl-cv-nav', '.sl-cv-props', '.sl-bd-tools', 'body > [data-sl-chrome]', '.sl-pv-frame', '#sl-cv-css', '#sl-nx-css', '#sl-cv-nocmp'];

export default async function outAndIn({ browser, step, before, watch, up, API, OUT, T }) {
  const port = Number(new URL(API).port) + 4;
  const MINE = `http://127.0.0.1:${port}`;
  const seed = async (state) => {
    await seedPages(state, { port, space: PAGES });
    await seedNewPage(state, { port, space: NEWPAGE });
  };
  const api = await startApi({ port, env: { SL_ON: 'next' }, seed });
  const made = [];
  // a window of its own: the switch as asked (null: today's interface), a space, and what the page is given before anything runs
  const tab = async ({ ui = 'next', space = PAGES, width = 1440, height = 900, calm = false, init = null } = {}) => {
    const ctx = await browser.newContext({ viewport: { width, height }, ...(calm ? { reducedMotion: 'reduce' } : {}) });
    made.push(ctx);
    await before(ctx, ui ? { __SL_API: MINE, __SL_UI: ui } : { __SL_API: MINE });
    await ctx.addInitScript((sp) => {
      try {
        localStorage.setItem('sl:space', sp);
        localStorage.setItem('sl:theme', 'dark');
      } catch {}
    }, space);
    // the page made tall (each section a screen), in its frames on the board too, as a site's own style would
    await ctx.addInitScript(() => {
      addEventListener('DOMContentLoaded', () => {
        const st = document.createElement('style');
        st.textContent = 'main > .section{min-height:820px;box-sizing:border-box}';
        document.head.append(st);
      });
    });
    if (init) await ctx.addInitScript(init);
    const p = await ctx.newPage();
    const problems = watch(p, MINE);
    // a load of the page's own document, counted: stepping out and in must add none
    const loads = { n: 0 };
    p.on('domcontentloaded', () => {
      loads.n += 1;
    });
    return { p, problems, loads };
  };
  // the page, then the overlay by its two script tags
  const open = async (p, address) => {
    await p.goto(`${MINE}${address}`);
    await p.addScriptTag({ url: `${MINE}/capture.js` });
    await p.addScriptTag({ url: `${MINE}/overlay.js` });
    await up(p);
  };
  // (a page's board on a site with no usage data key says so once, and a request the smoke's fake model cannot make ends in
  // words: neither is this file's matter)
  const clean = (problems, what, more = null) => {
    const real = problems.filter((x) => !/no usage data key/.test(x) && !(more && more.test(x)));
    problems.length = 0;
    if (real.length) throw new Error(`${what}: ${real.join('; ')}`);
  };
  const shot = (p, name) => p.screenshot({ path: path.join(OUT, `05b-${name}.png`) }).catch(() => {});
  const where = (p) => p.evaluate(() => ({ ...window.__slNext.where(), move: window.__slNext.step() }));
  const settled = (p, view, what) => p.waitForFunction((v) => {
    const m = window.__slNext.step();
    return !m.moving && window.__slNext.where().view === v && (v === 'full' || m.mounted);
  }, view, { timeout: T(20) }).catch(async () => {
    throw new Error(`${what}: ${JSON.stringify(await where(p).catch(() => null))}`);
  });
  // what the document is: the page's layout, its classes, what it holds, what of a board is in it
  const snap = (p) => p.evaluate((board) => {
    const box = (el) => {
      const r = el.getBoundingClientRect();
      return [Math.round(r.top + scrollY), Math.round(r.height), Math.round(r.width)].join('/');
    };
    const host = document.getElementById('stardust-host');
    const r = host.shadowRoot;
    return {
      y: Math.round(scrollY),
      docH: document.documentElement.scrollHeight,
      kids: [...document.querySelector('main').children].map((k) => `${k.localName}.${String(k.className).split(' ')[0]}:${box(k)}`),
      header: box(document.querySelector('header')),
      footer: box(document.querySelector('footer')),
      html: document.documentElement.className,
      body: document.body.className,
      htmlStyle: document.documentElement.getAttribute('style') || '',
      bodyStyle: document.body.getAttribute('style') || '',
      nBody: document.body.children.length,
      nHead: document.head.children.length,
      host: [...host.attributes].map((a) => a.name).filter((n) => n !== 'id' && n !== 'style').sort().join(' '),
      restoration: history.scrollRestoration,
      search: location.search,
      shown: (window.__slShown?.() || []).map((x) => x.id).sort().join(),
      mark: window.__nxSame || null,
      board: board.filter((s) => document.querySelector(s)),
      turns: window.__slTurns.busy,
      hist: history.length,
      ask: window.__slNext.ask().at,
      words: r.querySelector('.nx-ask[data-at="part"] textarea')?.value ?? null,
      part: r.querySelector('.xsel') ? 1 : 0,
    };
  }, BOARD);
  const PAGE_KEYS = ['y', 'docH', 'kids', 'header', 'footer', 'html', 'body', 'htmlStyle', 'bodyStyle', 'nBody', 'nHead', 'host', 'restoration', 'search', 'shown', 'mark', 'board', 'turns'];
  const differs = (a, b, keys = PAGE_KEYS) => keys.filter((k) => JSON.stringify(a[k]) !== JSON.stringify(b[k])).map((k) => `${k}: ${JSON.stringify(a[k])} became ${JSON.stringify(b[k])}`);
  // on the board: how the page under it is hidden, what of Stardust is tied to its parts, the frames
  const onBoard = (p) => p.evaluate(() => {
    const r = document.getElementById('stardust-host').shadowRoot;
    const sec = document.querySelector('main > .section');
    const cs = getComputedStyle(sec);
    const seen = (el) => !!el && el.getClientRects().length > 0;
    return {
      display: cs.display,
      visibility: cs.visibility,
      opacity: cs.opacity,
      height: Math.round(sec.getBoundingClientRect().height),
      pg: document.documentElement.classList.contains('sl-nx-pg'),
      pins: seen(r.querySelector('.pins')),
      askAtPart: r.querySelectorAll('.nx-ask[data-at="part"]').length,
      outline: r.querySelectorAll('.xsel').length,
      frames: [...document.querySelectorAll('.sl-pv-frame')].map((f) => f.dataset.key).sort(),
      selected: window.__slBoard.state.sel,
      search: location.search,
      state: JSON.stringify(history.state),
      mark: window.__nxSame || null,
      sheets: ['sl-cv-css', 'sl-nx-css'].filter((id) => document.getElementById(id)).length,
      cover: r.querySelectorAll('.nx-zoom-cover').length,
      zoom: /sl-nx-zoom/.test(document.documentElement.className),
      stageTop: document.querySelector('.sl-cv-stage')?.style.top || '',
      view: window.__slBoard.view(),
    };
  });
  const blur = (p) => p.evaluate(() => {
    document.getElementById('stardust-host').shadowRoot.activeElement?.blur();
    document.activeElement?.blur();
  });
  // "Step out and show it" has ended. The board stands and its usage panel is open (the two waits before this one); the panel
  // has read what could be better (one answer of the server after it opens), and, nothing standing out there, the overlay's
  // last act is the ask made ready for what the person wants better, with the cursor in it. A key pressed before that last
  // act is the board's; one pressed after it is a letter in the ask. So a step that presses a key after "Step out and show
  // it" waits for that act first, then takes the cursor out. (The step out itself has ended long before: `settled`)
  const ready = (p) => p.waitForFunction(() => {
    const r = document.getElementById('stardust-host').shadowRoot;
    const ta = r.activeElement;
    return !!document.querySelector('.sl-cv-nav:not(.shut) .sl-pg-acts') && window.__slActs.state.read === true && !window.__slNext.step().moving
      && !!ta && ta.matches('.nx-ask textarea') && ta.placeholder === 'What would you like better on this page?';
  }, null, { timeout: T(10) }).catch(async () => {
    const got = await p.evaluate(() => {
      const r = document.getElementById('stardust-host').shadowRoot;
      return { panel: !!document.querySelector('.sl-cv-nav:not(.shut) .sl-pg-acts'), read: window.__slActs.state.read, ask: window.__slNext.ask(), cursor: r.activeElement?.localName || null, move: window.__slNext.step() };
    }).catch(() => null);
    throw new Error(`after "Step out and show it" the ask was not made ready, with the cursor: ${JSON.stringify(got)}`);
  });
  // the page's own frame holds its page
  const rootHeld = (p, ms) => p.waitForFunction(() => {
    const fr = document.querySelector('.sl-pv-frame[data-key="original"] iframe');
    let d = null;
    try {
      d = fr?.contentDocument;
    } catch {}
    return !!fr?.getAttribute('src') && d?.readyState === 'complete' && d.querySelector('main')?.children.length > 0;
  }, null, { timeout: ms });

  try {
    await step('B steps out and B steps in, three rounds: no load, the page as it was, nothing of the board left, the part selected again', async () => {
      const { p, problems, loads } = await tab();
      await open(p, '/blocks');
      await p.waitForFunction(() => window.__slNext?.where?.().state === 'Live page · 1 change', null, { timeout: T(20) });
      // the page at its middle, a part selected with words typed at it, a mark on the window
      await p.evaluate(() => {
        window.__nxSame = 'kept';
        scrollTo(0, 700);
      });
      if (!(await p.locator('#stardust-host .nx-bar [data-n="point"].on').count())) await p.locator('#stardust-host .nx-bar [data-n="point"]').click();
      await p.locator('main .teaser.wide h2').click();
      await p.locator('#stardust-host .nx-ask[data-at="part"] textarea').waitFor({ timeout: T(10) });
      await p.locator('#stardust-host .nx-ask[data-at="part"] textarea').fill('Bolder, please');
      await blur(p);
      const s0 = await snap(p);
      if (s0.y !== 700 || s0.ask !== 'part' || !s0.part || s0.board.length || s0.shown === '') throw new Error(`before the first step out: ${JSON.stringify(s0)}`);
      const n0 = loads.n;
      let frames = null;
      // the motion, read at every frame of it: where the page's frame is drawn in the window, and how wide
      await p.evaluate(() => {
        window.__nxRects = [];
        const see = () => {
          const st = document.querySelector('.sl-cv-stage');
          const box = document.querySelector('.sl-pv-frame[data-key="original"] .box');
          if (!st || !box || !st.style.top) return;
          const r = box.getBoundingClientRect();
          window.__nxRects.push([Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(parseFloat(st.style.top)), Math.round(r.bottom)]);
        };
        new MutationObserver(see).observe(document.body, { attributes: true, attributeFilter: ['style'], subtree: true });
      });
      const rects = () => p.evaluate(() => {
        const r = window.__nxRects;
        window.__nxRects = [];
        return r;
      });
      // (as the page at the window: its corner at the window's, moved up by the page's scroll, as wide as the page, and reaching the window's foot)
      const atWindow = (r) => !!r && Math.abs(r[0]) <= 1 && Math.abs(r[1] + 700) <= 1 && Math.abs(r[2] - 1440) <= 1 && r[3] === 0 && r[4] >= 900;
      for (let round = 1; round <= 3; round += 1) {
        await p.keyboard.press('b');
        if (round === 1) {
          // (mid-way: the page shrinking into its frame)
          await p.waitForFunction(() => /sl-nx-zoom/.test(document.documentElement.className) && !!document.querySelector('.sl-cv-stage')?.style.top, null, { timeout: T(10) }).catch(() => {});
          await p.waitForTimeout(30);
          await shot(p, 'out-mid-way');
        }
        await settled(p, 'board', `round ${round}: B did not step out`);
        const b = await onBoard(p);
        // the motion out: it starts with the page's frame as the page at the window (its corner at the window's, moved up by the
        // page's scroll, as wide as the page) and ends with the frame small, on the board as a board opens
        const mo = await rects();
        if (mo.length < 8 || !atWindow(mo[0]) || mo.at(-1)[2] > 400 || mo.at(-1)[3] !== 46 || mo.some((r, i) => i && r[2] > mo[i - 1][2] + 1)) throw new Error(`round ${round}: the motion out ran ${mo.length} frames, from ${JSON.stringify(mo[0])} to ${JSON.stringify(mo.at(-1))}`);
        // the address has the board's word, as an entry of its own the first time; the page is under the board, drawn and not seen
        if (!/sl-variants/.test(b.search) || b.mark !== 'kept' || loads.n !== n0) throw new Error(`round ${round}, out: ${JSON.stringify({ search: b.search, mark: b.mark, loads: loads.n - n0 })}`);
        if (b.display === 'none' || b.visibility !== 'hidden' || b.opacity !== '0' || b.height < 800 || !b.pg) throw new Error(`round ${round}: the page under the board is hidden as ${JSON.stringify(b)}`);
        if (b.pins || b.askAtPart || b.outline) throw new Error(`round ${round}: something tied to a part of the page is drawn over the board: ${JSON.stringify(b)}`);
        if (b.selected !== 'page:/blocks') throw new Error(`round ${round}: a part was selected, and the board selects ${b.selected}`);
        if (b.cover || b.zoom || b.stageTop || b.sheets !== 2) throw new Error(`round ${round}: the move left something behind: ${JSON.stringify(b)}`);
        if (b.view.fit !== true) throw new Error(`round ${round}: the board is not fitted as a board that opens is: ${JSON.stringify(b.view)}`);
        frames = frames || b.frames;
        if (b.frames.length !== 5 || JSON.stringify(b.frames) !== JSON.stringify(frames)) throw new Error(`round ${round}: the board has ${JSON.stringify(b.frames)}, the first time ${JSON.stringify(frames)}`);
        const w = await where(p);
        if (w.view !== 'board' || !w.move.pushed || !w.move.back?.part || w.move.back.y !== 700) throw new Error(`round ${round}: where() and the move on the board: ${JSON.stringify(w)}`);
        const hist = await p.evaluate(() => history.length);
        if (hist !== s0.hist + 1) throw new Error(`round ${round}: the history holds ${hist} entries on the board, ${s0.hist} before`);
        // the page's own frame holds its page well within a second, every round (no turn is held by a frame that went)
        const t0 = Date.now();
        await rootHeld(p, T(3)).catch(() => {
          throw new Error(`round ${round}: the page's own frame did not hold its page within 3 s`);
        });
        if (round === 1) {
          await p.waitForTimeout(500);
          await shot(p, 'board');
        }
        if (round === 2 && Date.now() - t0 > 2500) throw new Error('round 2: the page\'s frame waited for a turn');
        await p.keyboard.press('b');
        await settled(p, 'full', `round ${round}: B did not step in`);
        // the motion in: it ends with the frame as the page at the window, and the board goes from under it
        const mi = await rects();
        if (mi.length < 8 || !atWindow(mi.at(-1)) || mi[0][2] > 400 || mi.some((r, i) => i && r[2] < mi[i - 1][2] - 1)) throw new Error(`round ${round}: the motion in ran ${mi.length} frames, from ${JSON.stringify(mi[0])} to ${JSON.stringify(mi.at(-1))}`);
        await p.waitForTimeout(250);
        const s = await snap(p);
        const d = differs(s0, s);
        if (d.length) throw new Error(`round ${round}: the page is not as it was: ${d.join(' | ')}`);
        if (s.ask !== 'part' || !s.part || s.words !== 'Bolder, please') throw new Error(`round ${round}: the part is not selected again with its words: ${JSON.stringify({ ask: s.ask, part: s.part, words: s.words })}`);
        if (s.hist !== s0.hist + 1 || loads.n !== n0) throw new Error(`round ${round}, in: the history holds ${s.hist} entries (${s0.hist} before the first out), ${loads.n - n0} loads`);
        // (the cursor is not in the ask: the next B is a key again)
        if (await p.evaluate(() => !!document.getElementById('stardust-host').shadowRoot.activeElement)) throw new Error(`round ${round}: the cursor is in the ask after stepping in by a key`);
        if (round === 1) await shot(p, 'back-in');
      }
      // the chip is back, and says the live page
      const w = await where(p);
      if (w.view !== 'full' || w.state !== 'Live page · 1 change' || w.move.back || w.move.pushed) throw new Error(`after three rounds: ${JSON.stringify(w)}`);
      await p.waitForTimeout(600);
      clean(problems, 'three rounds');
    });

    await step('the ways in: the page\'s name in the top bar, Back and Forward, a press on the frame that wears the selection, Enter, the toolbar\'s board place; a first press only selects', async () => {
      const { p, problems, loads } = await tab();
      await open(p, '/blocks');
      await p.waitForFunction(() => window.__slNext?.where?.().state === 'Live page · 1 change', null, { timeout: T(20) });
      await p.evaluate(() => {
        window.__nxSame = 'kept';
        scrollTo(0, 500);
      });
      await blur(p);
      const s0 = await snap(p);
      const n0 = loads.n;
      const back = async (what) => {
        await settled(p, 'full', what);
        await p.waitForTimeout(200);
        const d = differs(s0, await snap(p));
        if (d.length || loads.n !== n0) throw new Error(`${what}: ${d.join(' | ')}; ${loads.n - n0} loads`);
      };
      const out = async (what) => {
        await p.keyboard.press('b');
        await settled(p, 'board', what);
        await rootHeld(p, T(5));
      };
      // the page's name in the top bar: pressed, and pressed by code (which a person's press must not differ from)
      await out('out, for the page\'s name');
      await p.locator('.sl-cv-bar .crumbs a.nx-here').click();
      await back('the page\'s name in the top bar');
      await out('out, for a press made by code');
      await p.evaluate(() => document.querySelector('.sl-cv-bar .crumbs a.nx-here').click());
      await back('the page\'s name pressed by code');
      // Back, then Forward (the board again, with no new entry), then Back
      await out('out, for Back');
      const h1 = await p.evaluate(() => history.length);
      await p.evaluate(() => history.back());
      await back('Back');
      await p.evaluate(() => history.forward());
      await settled(p, 'board', 'Forward did not bring the board back');
      const f = await onBoard(p);
      if (!/sl-variants/.test(f.search) || f.mark !== 'kept' || f.cover || f.zoom || (await p.evaluate(() => history.length)) !== h1) throw new Error(`after Forward: ${JSON.stringify(f)}`);
      // (B from there goes back over the same entry)
      await p.keyboard.press('b');
      await back('B after Forward');
      if ((await p.evaluate(() => history.length)) !== h1) throw new Error('B after Forward added a history entry');
      // a press on a frame: the first selects (Select is off, so the frame's card takes the press), the second steps in
      await out('out, for a press on the frame');
      if (await p.locator('#stardust-host .nx-bar [data-n="point"].on').count()) await p.locator('#stardust-host .nx-bar [data-n="use"]').click();
      const at = await p.evaluate(() => {
        const r = document.querySelector('.sl-pv-frame[data-key="original"] .box').getBoundingClientRect();
        return { x: r.left + r.width / 2, y: r.top + Math.min(120, r.height / 2) };
      });
      await p.mouse.click(at.x, at.y);
      await p.waitForTimeout(300);
      let w = await where(p);
      const sel = await p.evaluate(() => window.__slBoard.state.sel);
      if (w.view !== 'board' || w.move.moving || sel !== 'page:/blocks') throw new Error(`a first press on the frame: ${JSON.stringify({ view: w.view, moving: w.move.moving, sel })}`);
      // (a press that drags does not step in)
      await p.mouse.move(at.x, at.y);
      await p.mouse.down();
      await p.mouse.move(at.x + 30, at.y + 10, { steps: 4 });
      await p.mouse.up();
      await p.waitForTimeout(300);
      w = await where(p);
      if (w.view !== 'board' || w.move.moving) throw new Error('a drag of the selected frame stepped in');
      const at2 = await p.evaluate(() => {
        const r = document.querySelector('.sl-pv-frame[data-key="original"] .box').getBoundingClientRect();
        return { x: r.left + r.width / 2, y: r.top + Math.min(120, r.height / 2) };
      });
      await p.mouse.click(at2.x, at2.y);
      await back('a press on the frame that wears the selection');
      // Enter with the page's frame selected (with a draft's frame selected it steps in to the draft: 05c-draft-at-full-size.mjs)
      await out('out, for Enter');
      await p.evaluate(() => window.__slBoard.select('page:/blocks'));
      await p.keyboard.press('Enter');
      await back('Enter with the page\'s frame selected');
      // the toolbar's board place: out and in, in place, as the key
      await p.locator('#stardust-host .nx-bar [data-n="board"]').click();
      await settled(p, 'board', 'the toolbar\'s board place did not step out');
      await rootHeld(p, T(5));
      const tb = await p.evaluate(() => ({ mark: window.__nxSame, search: location.search, pushed: window.__slNext.step().pushed }));
      if (tb.mark !== 'kept' || tb.search !== '?sl-variants' || !tb.pushed || loads.n !== n0) throw new Error(`the toolbar's board place, out: ${JSON.stringify({ ...tb, loads: loads.n - n0 })}`);
      await p.locator('#stardust-host .nx-bar [data-n="board"]').click();
      await back('the toolbar\'s board place on the board');
      await p.waitForTimeout(600);
      clean(problems, 'the ways in');
    });

    await step('a frame still loading gives its turn back, and a press during a move is dropped: out, in at once, out again', async () => {
      const { p, problems, loads } = await tab();
      await open(p, '/blocks');
      await p.waitForFunction(() => window.__slNext?.where?.().state === 'Live page · 1 change', null, { timeout: T(20) });
      await p.evaluate(() => {
        window.__nxSame = 'kept';
      });
      await blur(p);
      const n0 = loads.n;
      // B twice in one breath: the second comes while the board is being mounted and is dropped, so the board stands
      await p.keyboard.press('b');
      await p.keyboard.press('b');
      await settled(p, 'board', 'the second B of two was not dropped');
      await p.waitForTimeout(700);
      let w = await where(p);
      if (w.view !== 'board') throw new Error(`after B twice in one breath: ${JSON.stringify(w)}`);
      // in before every frame has loaded (five frames, two at a time), then out: no turn is still held, and the page's frame comes at once
      await p.keyboard.press('b');
      await settled(p, 'full', 'B did not step in');
      const turns = await p.evaluate(() => ({ busy: window.__slTurns.busy, waiting: window.__slTurns.waiting.length, stage: document.querySelectorAll('.sl-cv-stage').length }));
      if (turns.busy !== 0 || turns.waiting !== 0 || turns.stage) throw new Error(`after stepping in: ${JSON.stringify(turns)}`);
      await p.keyboard.press('b');
      await settled(p, 'board', 'B did not step out again');
      await rootHeld(p, T(3)).catch(() => {
        throw new Error('out again: the page\'s frame did not hold its page within 3 s (a turn was still held)');
      });
      // nothing comes into the page late: three seconds after a step in, no stage, no bar, no class
      await p.keyboard.press('b');
      await settled(p, 'full', 'B did not step in the second time');
      await p.waitForTimeout(3000);
      const s = await snap(p);
      w = await where(p);
      if (s.board.length || /sl-cv|sl-nx-pg|sl-nx-zoom/.test(`${s.html} ${s.body}`) || s.turns !== 0 || s.mark !== 'kept' || loads.n !== n0 || w.view !== 'full') throw new Error(`three seconds after stepping in: ${JSON.stringify({ board: s.board, html: s.html, body: s.body, turns: s.turns, mark: s.mark, loads: loads.n - n0, view: w.view })}`);
      clean(problems, 'turns given back');
    });

    await step('the rule: five rounds with the board\'s panel open, and the document holds what it held before any board', async () => {
      const { p, problems } = await tab();
      await open(p, '/blocks');
      await p.waitForFunction(() => window.__slNext?.where?.().state === 'Live page · 1 change', null, { timeout: T(20) });
      await blur(p);
      await p.waitForTimeout(400);
      const s0 = await snap(p);
      for (let round = 1; round <= 5; round += 1) {
        await p.keyboard.press('b');
        await settled(p, 'board', `round ${round}: out`);
        // the board's panel open (the usage data; the run panel is not made since the boards' conversation: a run is told in its
        // card, in Stardust's own host), a frame selected so that its tools are in the body, and its menu
        await p.evaluate(() => {
          for (const q of ['.sl-cv-nav', '.sl-cv-props']) document.querySelector(q)?.classList.remove('shut');
          window.__slBoard.select('variant:/blocks/variants/set-aaaaa1/short');
        });
        await p.locator('.sl-bd-tools').waitFor({ timeout: T(5) });
        await p.locator('.sl-bd-tools button[data-t="more"]').click().catch(() => {});
        await p.waitForTimeout(150);
        const open2 = await p.evaluate(() => ({ nav: !!document.querySelector('.sl-cv-nav:not(.shut)'), props: !!document.querySelector('.sl-cv-props:not(.shut)'), tools: !!document.querySelector('.sl-bd-tools'), body: document.body.children.length }));
        if (!open2.nav || open2.props || !open2.tools || open2.body <= s0.nBody) throw new Error(`round ${round}: the board's panels and tools: ${JSON.stringify(open2)}`);
        await p.keyboard.press('Escape');
        await p.keyboard.press('b');
        await settled(p, 'full', `round ${round}: in`);
        await p.waitForTimeout(150);
        const s = await snap(p);
        if (s.nBody !== s0.nBody || s.nHead !== s0.nHead || s.board.length) throw new Error(`round ${round}: body ${s.nBody} (before any board ${s0.nBody}), head ${s.nHead} (${s0.nHead}), left: ${JSON.stringify(s.board)}`);
        const d = differs(s0, s);
        if (d.length) throw new Error(`round ${round}: ${d.join(' | ')}`);
      }
      await p.waitForTimeout(500);
      clean(problems, 'five rounds with the panels open');
    });

    await step('a request that is made on the board asks first: Not now keeps the words, Step out and make it enters the board in place and starts there (twin of the request handed to the board)', async () => {
      const { p, problems, loads } = await tab();
      await open(p, '/blocks');
      await p.waitForFunction(() => window.__slNext?.where?.().state === 'Live page · 1 change', null, { timeout: T(20) });
      await p.evaluate(() => {
        window.__nxSame = 'kept';
      });
      // (act or ask is stood in for: the request is one for variants of the page)
      await p.route(`${MINE}/api/ask/route`, (r) => {
        const b = r.request().postDataJSON();
        return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ act: { output: 'variants', text: b.text, n: 2 } }) });
      });
      const n0 = loads.n;
      // (what is sent to the server for the run: the request's own words, from the board)
      const sent = [];
      p.on('request', (rq) => {
        if (rq.method() === 'POST' && /\/api\/variants\//.test(rq.url())) sent.push({ route: new URL(rq.url()).pathname.slice(5), body: rq.postData() || '', search: new URL(p.url()).search });
      });
      const ta = p.locator('#stardust-host .nx-ask[data-at="bar"] textarea');
      const q = p.locator('#stardust-host .nx-q');
      await ta.fill('Two variants of this page for people in a hurry');
      await ta.press('Enter');
      await q.waitFor({ timeout: T(10) });
      const asked = await p.evaluate(() => {
        const c = document.getElementById('stardust-host').shadowRoot.querySelector('.nx-q');
        return { says: c.querySelector('.nx-q-says').textContent, options: [...c.querySelectorAll('.nx-q-opt b')].map((o) => o.textContent), likely: c.querySelector('.nx-q-opt.likely b')?.textContent, view: window.__slNext.where().view, search: location.search };
      });
      if (asked.says !== 'This makes a draft of the whole page. Drafts live on the board, beside the page.' || asked.options.join('|') !== 'Step out and make it|Not now' || asked.likely !== 'Step out and make it' || asked.view !== 'full' || asked.search !== '') throw new Error(`the question: ${JSON.stringify(asked)}`);
      await p.waitForTimeout(600);
      if ((await where(p)).view !== 'full' || loads.n !== n0) throw new Error('the view moved before the question was answered');
      // Not now: the words are in the ask again, the view is where it was
      await q.locator('.nx-q-opt', { hasText: 'Not now' }).click();
      await p.waitForFunction(() => document.getElementById('stardust-host').shadowRoot.querySelector('.nx-ask[data-at="bar"] textarea')?.value === 'Two variants of this page for people in a hurry', null, { timeout: T(5) }).catch(() => {
        throw new Error('Not now did not keep the words in the ask');
      });
      if ((await where(p)).view !== 'full' || (await q.count())) throw new Error('after Not now the view moved, or the question stayed');
      // sent again, then yes: the board, in place, no request in the address, the run started there
      await ta.press('Enter');
      await q.waitFor({ timeout: T(10) });
      await q.locator('.nx-q-opt', { hasText: 'Step out and make it' }).click();
      await settled(p, 'board', 'Step out and make it did not enter the board');
      // (the smoke's fake model makes no page variants: the run is asked of the server from the board, and ends in words there)
      // (the run is told in its card since the boards' conversation, which makes no run panel: a run told in this tab, which
      // only a run started here is. The board's seeded runs are told from their threads)
      await p.waitForFunction(() => window.__slNext.run?.()?.from === 'told', null, { timeout: T(15) }).catch(() => {
        throw new Error('the run did not start on the board');
      });
      const run = sent.find((x) => x.body.includes('Two variants of this page for people in a hurry'));
      if (!run || !/sl-variants/.test(run.search) || sent.some((x) => x.search === '')) throw new Error(`the run was not asked for from the board: ${JSON.stringify(sent.map((x) => ({ route: x.route, search: x.search, words: x.body.includes('Two variants') })))}`);
      const b = await onBoard(p);
      if (b.mark !== 'kept' || loads.n !== n0 || /sl-ask|sl-n=|sl-out/.test(b.search) || !/sl-variants/.test(b.search)) throw new Error(`after Step out and make it: ${JSON.stringify({ mark: b.mark, loads: loads.n - n0, search: b.search })}`);
      const left = await p.evaluate(() => document.getElementById('stardust-host').shadowRoot.querySelector('.nx-ask[data-at="bar"] textarea')?.value ?? null);
      if (left && !/^Two variants/.test(left)) throw new Error(`the ask holds ${JSON.stringify(left)}`);
      // while a draft is being made stepping in is not done, by any way, and it says why (a run under way is stood in for, as the
      // new page's step of run.mjs does: the fake model makes none)
      await p.waitForFunction(() => !window.__slNext.ask().run, null, { timeout: T(10) });
      await rootHeld(p, T(5));
      await blur(p);
      await p.evaluate(() => window.__slNpTry('start'));
      // (said in a note beside the control since the boards' conversation built nxNote; before it, in a toast)
      const said = () => p.waitForFunction(() => /A draft is being made\. Stop it, or wait\./.test(document.getElementById('stardust-host').shadowRoot.querySelector('.nx-note-at, .toast')?.textContent || ''), null, { timeout: T(5) });
      const unsay = () => p.evaluate(() => {
        document.getElementById('stardust-host').shadowRoot.querySelector('.toastwrap').innerHTML = '';
        document.getElementById('stardust-host').shadowRoot.querySelector('.nx-note-at')?.remove();
      });
      await p.keyboard.press('b');
      await said().catch(() => {
        throw new Error('B while a draft is being made did not say why it does not step in');
      });
      if ((await where(p)).view !== 'board') throw new Error('B stepped in while a draft was being made');
      await unsay();
      await p.locator('.sl-cv-bar .crumbs a.nx-here').click();
      await said().catch(() => {
        throw new Error('the page\'s name while a draft is being made did not say why it does not step in');
      });
      await unsay();
      // (Back: the board stays, and so does its address)
      await p.evaluate(() => history.back());
      await said().catch(() => {
        throw new Error('Back while a draft is being made did not say why the board stays');
      });
      await p.waitForFunction(() => /sl-variants/.test(location.search), null, { timeout: T(5) }).catch(() => {
        throw new Error('Back while a draft is being made left the address without the board\'s word');
      });
      const still = await where(p);
      if (still.view !== 'board' || loads.n !== n0) throw new Error(`while a draft is being made: ${JSON.stringify({ view: still.view, loads: loads.n - n0 })}`);
      // once it has ended, B steps in
      await p.evaluate(() => window.__slNpTry('end'));
      await p.keyboard.press('b');
      await settled(p, 'full', 'B did not step in once the draft was made');
      await p.unroute(`${MINE}/api/ask/route`);
      problems.length = 0;
    });

    await step('a new page asked for at full size: it asks first, then its node is on the page\'s board at once, with no load (twin of the new page\'s step)', async () => {
      const { p, problems, loads } = await tab({ space: NEWPAGE });
      await open(p, '/blocks');
      await p.waitForFunction(() => /^Live page/.test(window.__slNext?.where?.().state || ''), null, { timeout: T(20) });
      await p.evaluate(() => {
        window.__nxSame = 'kept';
      });
      await p.route(`${MINE}/api/ask/route`, (r) => {
        const b = r.request().postDataJSON();
        return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ act: { output: 'new-page', text: b.text, path: '/blocks/our-opening-hours' } }) });
      });
      const n0 = loads.n;
      const ta = p.locator('#stardust-host .nx-ask[data-at="bar"] textarea');
      const q = p.locator('#stardust-host .nx-q');
      await ta.fill('A new page about our opening hours');
      await ta.press('Enter');
      // (the new page's form first, as step 1 built it; one more Enter starts the page)
      await p.locator('#stardust-host .nx-ask .nx-ask-path').waitFor({ timeout: T(10) });
      await ta.press('Enter');
      await q.waitFor({ timeout: T(10) });
      const says = await q.locator('.nx-q-says').textContent();
      if (says !== 'A new page is made on the board, beside this page.' || (await where(p)).view !== 'full' || await p.evaluate(() => !!sessionStorage.getItem('sl:np-pending'))) throw new Error(`the question for a new page: ${JSON.stringify(says)}`);
      // Not now: the form again, with the words and the path
      await q.locator('.nx-q-opt', { hasText: 'Not now' }).click();
      await p.locator('#stardust-host .nx-ask .nx-ask-path').waitFor({ timeout: T(5) });
      const form = await p.evaluate(() => {
        const r = document.getElementById('stardust-host').shadowRoot;
        return { words: r.querySelector('.nx-ask[data-at="bar"] textarea').value, path: r.querySelector('.nx-ask .nx-ask-path').value };
      });
      if (form.words !== 'A new page about our opening hours' || form.path !== '/blocks/our-opening-hours') throw new Error(`after Not now the form holds ${JSON.stringify(form)}`);
      // (the fake model refuses a new page at once, and its node goes with the refusal: the answer is held a moment, so that
      // what is looked for stays)
      let askedNew = 0;
      await p.route(`${MINE}/api/page/new`, async (r) => {
        askedNew += 1;
        await new Promise((ok) => {
          setTimeout(ok, 2500);
        });
        await r.continue().catch(() => {});
      });
      await ta.press('Enter');
      await q.waitFor({ timeout: T(10) });
      await q.locator('.nx-q-opt', { hasText: 'Step out and make it' }).click();
      await settled(p, 'board', 'Step out and make it did not enter the board');
      // its node at once, beside the page it was asked from (F41)
      await p.waitForFunction(() => window.__slBoard.nodes().some((n) => n.parent === 'page:/blocks' && /new|plan/.test(n.id) && /opening-hours/.test(`${n.id} ${n.name}`)), null, { timeout: T(8) }).catch(async () => {
        throw new Error(`the new page's node is not on the board: ${JSON.stringify(await p.evaluate(() => window.__slBoard.nodes()))}`);
      });
      const b = await onBoard(p);
      if (b.mark !== 'kept' || loads.n !== n0 || !/sl-variants/.test(b.search) || await p.evaluate(() => !!sessionStorage.getItem('sl:np-pending'))) throw new Error(`after Step out and make it: ${JSON.stringify({ mark: b.mark, loads: loads.n - n0, search: b.search })}`);
      if (askedNew !== 1) throw new Error(`the new page was asked of the server ${askedNew} times`);
      await shot(p, 'new-page-on-the-board');
      await p.unroute(`${MINE}/api/ask/route`);
      await p.waitForTimeout(2600);
      await p.unroute(`${MINE}/api/page/new`);
      problems.length = 0;
    });

    await step('B, B, B: out, in, out, in place; never in a field, never with a modifier, never while Stardust is closed (twin of the pill\'s keys)', async () => {
      const { p, problems, loads } = await tab();
      await open(p, '/blocks');
      await p.waitForFunction(() => window.__slNext?.where?.().state === 'Live page · 1 change', null, { timeout: T(20) });
      await p.evaluate(() => {
        window.__nxSame = 'kept';
        window.__pageKeys = [];
        document.addEventListener('keydown', (e) => window.__pageKeys.push(e.key));
        const i = document.createElement('input');
        i.id = 'site-field';
        i.style.cssText = 'position:fixed;left:8px;top:8px;z-index:5';
        document.body.append(i);
      });
      await blur(p);
      const n0 = loads.n;
      const view = async () => (await where(p)).view;
      // in a field of the site: the letter is typed, nothing moves (with no pointing: pointing would take the press on the
      // field for a part of the page, and the cursor would go to the ask)
      if (await p.locator('#stardust-host .nx-bar [data-n="point"].on').count()) await p.locator('#stardust-host .nx-bar [data-n="use"]').click();
      await p.locator('#site-field').click();
      await p.keyboard.press('b');
      await p.waitForTimeout(300);
      if ((await view()) !== 'full' || (await p.locator('#site-field').inputValue()) !== 'b') throw new Error('B in a field of the site moved the view, or was not typed');
      // in the ask: typed there
      await p.locator('#stardust-host .nx-ask[data-at="bar"] textarea').click();
      await p.keyboard.press('b');
      await p.waitForTimeout(300);
      if ((await view()) !== 'full' || (await p.locator('#stardust-host .nx-ask[data-at="bar"] textarea').inputValue()) !== 'b') throw new Error('B in the ask moved the view, or was not typed');
      await p.locator('#stardust-host .nx-ask[data-at="bar"] textarea').fill('');
      await blur(p);
      // with a modifier: the page's own
      await p.keyboard.press('Shift+b');
      await p.keyboard.press('Alt+b');
      await p.waitForTimeout(300);
      if ((await view()) !== 'full') throw new Error('B with a modifier moved the view');
      // closed: the page keeps the key
      await p.evaluate(() => {
        window.__stardustLive.toggle();
        window.__pageKeys = [];
      });
      await p.keyboard.press('b');
      await p.waitForTimeout(300);
      const closed = await p.evaluate(() => ({ keys: window.__pageKeys.join(), view: window.__slNext.where().view }));
      if (closed.view !== 'full' || closed.keys !== 'b') throw new Error(`B while Stardust is closed: ${JSON.stringify(closed)}`);
      await p.evaluate(() => {
        window.__stardustLive.toggle();
        window.__pageKeys = [];
      });
      // open, out of any field: out, in, out, each in place, and the page never sees the key
      for (const to of ['board', 'full', 'board']) {
        await p.keyboard.press('b');
        await settled(p, to, `B did not go to ${to}`);
        if (to === 'board') await rootHeld(p, T(5));
      }
      const end = await p.evaluate(() => ({ keys: window.__pageKeys.join(), mark: window.__nxSame, search: location.search }));
      if (end.keys !== '' || end.mark !== 'kept' || loads.n !== n0 || !/sl-variants/.test(end.search)) throw new Error(`after B, B, B: ${JSON.stringify({ ...end, loads: loads.n - n0 })}`);
      await p.waitForTimeout(600);
      clean(problems, 'the key B');
    });

    await step('under the board the page is hidden and not removed: a consent manager comes back, a scroll lock stays the page\'s own (one it takes off itself under the board is not put back), and what the site runs on the page keeps running', async () => {
      // a consent manager made up for the test (a banner and a class that locks the page's scroll), put on the page before Stardust
      const { p, problems } = await tab({ init: () => {
        if (window.top !== window) return;
        addEventListener('DOMContentLoaded', () => {
          const st = document.createElement('style');
          st.textContent = 'body.didomi-popup-open{overflow:hidden}#didomi-host{position:fixed;left:0;right:0;bottom:0;z-index:99;background:#222;color:#fff;padding:24px}';
          document.head.append(st);
          const d = document.createElement('div');
          d.id = 'didomi-host';
          d.textContent = 'We use cookies.';
          document.body.append(d);
          document.body.classList.add('didomi-popup-open');
        });
      } });
      await open(p, '/blocks');
      await p.waitForFunction(() => window.__slNext?.where?.().state === 'Live page · 1 change', null, { timeout: T(20) });
      // a carousel as sites write them: its timer sets a flag, moves the track, and clears the flag when the transition ends
      await p.evaluate(() => {
        const c = document.createElement('div');
        c.id = 'made-up-carousel';
        c.style.cssText = 'overflow:hidden;width:300px;height:40px';
        c.innerHTML = '<div style="display:flex;width:900px;transition:transform .2s linear"><div style="width:300px">One</div><div style="width:300px">Two</div><div style="width:300px">Three</div></div>';
        document.querySelector('main > .section').append(c);
        const track = c.firstElementChild;
        let i = 0;
        let busy = false;
        window.__turns = 0;
        track.addEventListener('transitionend', () => {
          busy = false;
        });
        setInterval(() => {
          if (busy) return;
          busy = true;
          i = (i + 1) % 3;
          track.style.transform = `translateX(${-300 * i}px)`;
          window.__turns += 1;
        }, 400);
      });
      await blur(p);
      const cmp = () => p.evaluate(() => {
        const d = document.getElementById('didomi-host');
        return { there: !!d, seen: !!d && getComputedStyle(d).display !== 'none', lock: document.body.classList.contains('didomi-popup-open') };
      });
      const turns = () => p.evaluate(() => window.__turns);
      const c0 = await cmp();
      if (!c0.there || !c0.seen || !c0.lock) throw new Error(`the made-up consent manager before the board: ${JSON.stringify(c0)}`);
      for (let round = 1; round <= 2; round += 1) {
        await p.keyboard.press('b');
        await settled(p, 'board', `round ${round}: out`);
        const c1 = await cmp();
        // (it is not seen; its lock is left to the page)
        if (!c1.there || c1.seen || !c1.lock) throw new Error(`round ${round}: on the board the consent manager is ${JSON.stringify(c1)}`);
        // more than two of its ticks under the board
        const t1 = await turns();
        await p.waitForTimeout(1500);
        const t2 = await turns();
        if (t2 - t1 < 2) throw new Error(`round ${round}: the carousel turned ${t2 - t1} times in 1.5 s under the board`);
        await p.keyboard.press('b');
        await settled(p, 'full', `round ${round}: in`);
        const c2 = await cmp();
        if (!c2.there || !c2.seen || !c2.lock) throw new Error(`round ${round}: after stepping in the consent manager is ${JSON.stringify(c2)}`);
        await p.waitForTimeout(1300);
        const t3 = await turns();
        if (t3 - t2 < 2) throw new Error(`round ${round}: back on the page the carousel turned ${t3 - t2} times in 1.3 s`);
      }
      // a page that locks its scroll and unlocks it by itself while the board is up (a preloader, a pop-up that closes
      // itself, a consent manager that finds consent stored): after stepping in it scrolls, with no lock put back
      await p.evaluate(() => {
        document.getElementById('didomi-host').remove();
        document.body.classList.remove('didomi-popup-open');
      });
      await p.keyboard.press('b');
      await settled(p, 'board', 'out, for the lock the page takes off itself');
      await p.evaluate(() => new Promise((ok) => {
        document.body.style.overflow = 'hidden';
        document.body.classList.add('didomi-popup-open');
        setTimeout(() => {
          document.body.style.overflow = '';
          document.body.classList.remove('didomi-popup-open');
          ok();
        }, 100);
      }));
      await p.waitForTimeout(200);
      await p.keyboard.press('b');
      await settled(p, 'full', 'in, after the page unlocked itself');
      const free = await p.evaluate(() => {
        scrollTo(0, 300);
        return { inline: document.body.style.overflow, lock: document.body.classList.contains('didomi-popup-open'), computed: getComputedStyle(document.body).overflowY, y: Math.round(scrollY) };
      });
      if (free.inline || free.lock || free.computed === 'hidden' || free.y !== 300) throw new Error(`a lock the page took off itself under the board was put back: ${JSON.stringify(free)}`);
      // and one the page still holds is still there
      await p.keyboard.press('b');
      await settled(p, 'board', 'out, for the lock the page keeps');
      await p.evaluate(() => {
        document.body.style.overflow = 'hidden';
      });
      await p.waitForTimeout(200);
      await p.keyboard.press('b');
      await settled(p, 'full', 'in, with the page still locked');
      if ((await p.evaluate(() => document.body.style.overflow)) !== 'hidden') throw new Error('a lock the page set under the board and kept was taken off');
      await p.waitForTimeout(400);
      clean(problems, 'the consent manager and the carousel');
    });

    await step('a board opened by its address is left in place too, with nothing to go back over; reduced motion: no motion at all', async () => {
      const { p, problems, loads } = await tab();
      await open(p, '/blocks?sl-variants');
      await settled(p, 'board', 'the board opened by its address');
      await rootHeld(p, T(5));
      const b = await onBoard(p);
      if (b.display === 'none' || b.visibility !== 'hidden' || !b.pg) throw new Error(`a board opened by its address hides the page as ${JSON.stringify(b)}`);
      await p.evaluate(() => {
        window.__nxSame = 'kept';
      });
      const n0 = loads.n;
      const h0 = await p.evaluate(() => history.length);
      await blur(p);
      await p.keyboard.press('b');
      await settled(p, 'full', 'B did not step in from a board opened by its address');
      const s = await snap(p);
      if (s.search !== '' || s.hist !== h0 || s.mark !== 'kept' || loads.n !== n0 || s.board.length || /sl-cv|sl-nx-pg/.test(`${s.html} ${s.body}`)) throw new Error(`stepping in from a board opened by its address: ${JSON.stringify({ search: s.search, hist: s.hist, h0, mark: s.mark, loads: loads.n - n0, board: s.board, html: s.html })}`);
      // a board that starts on a variant: one level up by the page's name, then Back and Forward move the board's start in
      // place (before this piece Back there drew a block's list on a page's board)
      await open(p, '/blocks?sl-variants&sl-root=/blocks/variants/set-aaaaa1/quote-first');
      await settled(p, 'board', 'the board opened on a variant');
      const starts = (n, what) => p.waitForFunction((k) => window.__slNext.where().crumbs.length === k && window.__slBoard.nodes().length > 0, n, { timeout: T(10) }).catch(async () => {
        throw new Error(`${what}: ${JSON.stringify(await p.evaluate(() => ({ where: window.__slNext.where(), nodes: window.__slBoard.nodes().length, search: location.search, stage: document.querySelector('.sl-cv-stage')?.textContent.slice(0, 80) })))}`);
      });
      await starts(3, 'the board that starts on a variant');
      await p.locator('.sl-cv-bar .crumbs a[data-nx-way="root"]').click();
      await starts(2, 'one level up');
      await p.evaluate(() => history.back());
      await starts(3, 'Back after one level up did not start the board on the variant again');
      const rooted = await p.evaluate(() => ({ search: location.search, list: !!document.querySelector('.sl-cv-stage .sl-cv-list, .sl-cv-stage .sl-cv-pick'), root: window.__slBoard.nodes()[0]?.kind }));
      if (!/sl-root=/.test(rooted.search) || rooted.list || rooted.root !== 'variant') throw new Error(`Back on a page's board after one level up: ${JSON.stringify(rooted)}`);
      await p.evaluate(() => history.forward());
      await starts(2, 'Forward did not start the board on the page again');
      await p.evaluate(() => history.back());
      await starts(3, 'Back the second time');
      await blur(p);
      await p.keyboard.press('b');
      await settled(p, 'full', 'B did not step in from a board that starts on a variant');
      const v = await snap(p);
      if (v.search !== '' || v.board.length) throw new Error(`stepping in from a variant's board: ${JSON.stringify({ search: v.search, board: v.board })}`);
      await p.waitForTimeout(400);
      clean(problems, 'a board opened by its address');
      // B beside the card of a draft that is gone: out, the address loses the draft's word, and the card does not stand again
      await open(p, '/blocks?sl-draft=vs_zzzzz9:not-there');
      await p.locator('#stardust-host .nx-gone').waitFor({ timeout: T(15) });
      await blur(p);
      await p.keyboard.press('b');
      await settled(p, 'board', 'B beside the standing card did not step out');
      if (/sl-draft/.test(await p.evaluate(() => location.search))) throw new Error('stepping out beside the standing card left the draft\'s word in the address');
      await rootHeld(p, T(5));
      await p.keyboard.press('b');
      await settled(p, 'full', 'B did not step in again');
      await p.waitForTimeout(300);
      const gone = await p.evaluate(() => ({ card: !!document.getElementById('stardust-host').shadowRoot.querySelector('.nx-gone'), search: location.search }));
      if (gone.card || gone.search !== '') throw new Error(`back from the board the standing card is ${JSON.stringify(gone)}`);
      clean(problems, 'B beside the standing card');

      // reduced motion: the view changes at once, nothing of the motion is ever put on the page
      const calm = await tab({ calm: true });
      await open(calm.p, '/blocks');
      await calm.p.waitForFunction(() => window.__slNext?.where?.().state === 'Live page · 1 change', null, { timeout: T(20) });
      await calm.p.evaluate(() => {
        window.__nxSaw = [];
        const see = () => {
          if (/sl-nx-zoom/.test(document.documentElement.className)) window.__nxSaw.push('class');
          if (document.getElementById('stardust-host').shadowRoot.querySelector('.nx-zoom-cover')) window.__nxSaw.push('cover');
          if (document.querySelector('.sl-cv-stage')?.style.top) window.__nxSaw.push('top');
          if (document.getAnimations().some((a) => /opacity|transform/.test(a.transitionProperty || ''))) window.__nxSaw.push('animation');
        };
        new MutationObserver(see).observe(document.documentElement, { attributes: true, childList: true, subtree: true });
        new MutationObserver(see).observe(document.getElementById('stardust-host').shadowRoot, { childList: true, subtree: true });
        window.__nxTick = setInterval(see, 16);
      });
      await blur(calm.p);
      for (const to of ['board', 'full']) {
        await calm.p.keyboard.press('b');
        await settled(calm.p, to, `reduced motion: B did not go to ${to}`);
        if (to === 'board') await rootHeld(calm.p, T(5));
      }
      const saw = await calm.p.evaluate(() => {
        clearInterval(window.__nxTick);
        return [...new Set(window.__nxSaw)];
      });
      if (saw.length) throw new Error(`under reduced motion the move showed: ${saw.join(', ')}`);
      await calm.p.waitForTimeout(400);
      clean(calm.problems, 'reduced motion');
    });

    await step('after its review: a request handed to a board starts before a step in is taken; a typed "what to improve" asks first and the press does not; a request that waits on the question is not dropped by B', async () => {
      // a board opened with a request in its address, and B pressed as soon as it is mounted: the request starts on the board
      const { p, problems, loads } = await tab();
      const sent = [];
      p.on('request', (rq) => {
        if (rq.method() === 'POST' && /\/api\/variants\//.test(rq.url()) && (rq.postData() || '').includes('Handed to the board')) sent.push({ view: null, search: new URL(p.url()).search });
      });
      const errors = [];
      p.on('pageerror', (e) => errors.push(e.message));
      await open(p, '/blocks?sl-variants&sl-ask=Handed%20to%20the%20board');
      await p.waitForFunction(() => window.__slNext?.step?.().mounted, null, { timeout: T(20) });
      await p.keyboard.press('b');
      await p.waitForTimeout(700);
      let w = await where(p);
      if (w.view !== 'board' || sent.length) throw new Error(`B within a moment of the mount of a board that was handed a request: ${JSON.stringify({ view: w.view, sent })}`);
      // the request starts (the fake model ends it in words), on the board; then the step that waited is taken
      await p.waitForFunction(() => window.__slNext.run?.()?.from === 'told', null, { timeout: T(15) }).catch(() => {
        throw new Error('the handed request did not start on the board');
      });
      if (sent.length !== 1 || !/sl-variants/.test(sent[0].search)) throw new Error(`the handed request was asked ${sent.length} times, from ${JSON.stringify(sent)}`);
      await settled(p, 'full', 'the step in that waited for the handed request was not taken');
      if (errors.length) throw new Error(`errors: ${errors.join('; ')}`);
      // and the board is not closed for good: out and in again
      await p.keyboard.press('b');
      await settled(p, 'board', 'out again');
      await p.keyboard.press('b');
      await settled(p, 'full', 'in again');
      clean(problems, 'a handed request', /Page variants need/);
      // "what to improve", typed: a question first; "Not now" keeps the words; the press (D) steps out with no question
      const d = await tab();
      await open(d.p, '/blocks');
      await d.p.waitForFunction(() => window.__slNext?.where?.().state === 'Live page · 1 change', null, { timeout: T(20) });
      await d.p.route(`${MINE}/api/ask/route`, (r) => {
        const b = r.request().postDataJSON();
        return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ act: { output: 'define', text: b.text } }) });
      });
      const ta = d.p.locator('#stardust-host .nx-ask[data-at="bar"] textarea');
      const q = d.p.locator('#stardust-host .nx-q');
      await ta.fill('Where are we losing visitors?');
      await ta.press('Enter');
      await q.waitFor({ timeout: T(10) });
      const asked = await d.p.evaluate(() => {
        const c = document.getElementById('stardust-host').shadowRoot.querySelector('.nx-q');
        return { says: c.querySelector('.nx-q-says').textContent, options: [...c.querySelectorAll('.nx-q-opt b')].map((o) => o.textContent).join('|'), view: window.__slNext.where().view };
      });
      if (asked.says !== 'What to improve is read from the usage data, which is shown on the board.' || asked.options !== 'Step out and show it|Not now' || asked.view !== 'full') throw new Error(`the question for a typed "what to improve": ${JSON.stringify(asked)}`);
      await d.p.waitForTimeout(600);
      if ((await where(d.p)).view !== 'full') throw new Error('a typed "what to improve" moved the view before the answer');
      await q.locator('.nx-q-opt', { hasText: 'Not now' }).click();
      await d.p.waitForFunction(() => document.getElementById('stardust-host').shadowRoot.querySelector('.nx-ask[data-at="bar"] textarea')?.value === 'Where are we losing visitors?', null, { timeout: T(5) }).catch(() => {
        throw new Error('Not now did not keep the words');
      });
      await ta.press('Enter');
      await q.waitFor({ timeout: T(10) });
      await q.locator('.nx-q-opt', { hasText: 'Step out and show it' }).click();
      await settled(d.p, 'board', 'Step out and show it did not enter the board');
      await d.p.waitForFunction(() => !document.querySelector('.sl-cv-nav')?.classList.contains('shut'), null, { timeout: T(10) }).catch(() => {
        throw new Error('the usage data was not opened on the board');
      });
      // (the hand-off's last act puts the cursor in the ask, one answer of the server after the panel opens: B is pressed once
      // that has happened and the cursor is out again. Pressed in between, it was a letter in the ask and no step in)
      await ready(d.p);
      await blur(d.p);
      await d.p.keyboard.press('b');
      await settled(d.p, 'full', 'in, after the usage data');
      await d.p.unroute(`${MINE}/api/ask/route`);
      await blur(d.p);
      await d.p.keyboard.press('d');
      await settled(d.p, 'board', 'the key D did not step out');
      if (await q.count()) throw new Error('the press (D) asked a question');
      await d.p.waitForFunction(() => !document.querySelector('.sl-cv-nav')?.classList.contains('shut'), null, { timeout: T(10) }).catch(() => {
        throw new Error('the key D did not open the usage data on the board');
      });
      await blur(d.p);
      await d.p.keyboard.press('b');
      await settled(d.p, 'full', 'in, after D');
      d.problems.length = 0;
      // a request that waits for the page's frame after "Step out and make it" is not dropped by a B pressed meanwhile
      const r = await tab();
      await open(r.p, '/blocks');
      await r.p.waitForFunction(() => window.__slNext?.where?.().state === 'Live page · 1 change', null, { timeout: T(20) });
      await r.p.route(`${MINE}/api/ask/route`, (rt) => {
        const b = rt.request().postDataJSON();
        return rt.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ act: { output: 'variants', text: b.text, n: 2 } }) });
      });
      let runs = 0;
      r.p.on('request', (rq) => {
        if (rq.method() === 'POST' && /\/api\/variants\//.test(rq.url()) && (rq.postData() || '').includes('Not to be dropped')) runs += 1;
      });
      const rta = r.p.locator('#stardust-host .nx-ask[data-at="bar"] textarea');
      await rta.fill('Not to be dropped: two variants');
      await rta.press('Enter');
      await r.p.locator('#stardust-host .nx-q').waitFor({ timeout: T(10) });
      await r.p.locator('#stardust-host .nx-q .nx-q-opt', { hasText: 'Step out and make it' }).click();
      await r.p.waitForFunction(() => window.__slNext.step().mounted, null, { timeout: T(20) });
      await blur(r.p);
      await r.p.keyboard.press('b');
      await r.p.waitForFunction(() => window.__slNext.run?.()?.from === 'told' || window.__slNext.where().view === 'full', null, { timeout: T(15) });
      await r.p.waitForTimeout(1500);
      if (runs !== 1) throw new Error(`a B pressed while the request waited: the run was asked ${runs} times`);
      r.problems.length = 0;
      void loads;
    });

    await step('after its review: under the board nothing of the page takes the cursor; stepping in gives the cursor back to what had it, and the site\'s scroll restoration and a body with no class are as they were', async () => {
      const { p, problems } = await tab({ init: () => {
        if (window.top !== window) return;
        try {
          history.scrollRestoration = 'manual';
        } catch {}
        addEventListener('DOMContentLoaded', () => {
          // a control the site itself keeps visible (a menu's open state is often written so)
          const b = document.createElement('button');
          b.id = 'site-menu';
          b.textContent = 'Menu';
          b.style.visibility = 'visible';
          document.querySelector('header').append(b);
        });
      } });
      await open(p, '/blocks');
      await p.waitForFunction(() => window.__slNext?.where?.().state === 'Live page · 1 change', null, { timeout: T(20) });
      const was = await p.evaluate(() => {
        document.getElementById('site-menu').focus();
        return { cls: document.body.hasAttribute('class'), restoration: history.scrollRestoration, focus: document.activeElement?.id, inert: document.querySelectorAll('[inert]').length };
      });
      if (was.cls || was.restoration !== 'manual' || was.focus !== 'site-menu' || was.inert) throw new Error(`before the board: ${JSON.stringify(was)}`);
      // the panel open with the page's comment in its card: its part is marked at full size, and not over the board (the
      // page's parts keep their boxes there)
      const marks = () => p.evaluate(() => [...document.getElementById('stardust-host').shadowRoot.querySelectorAll('.nx-marks .nx-mark')].filter((m) => m.getClientRects().length > 0).length);
      await p.evaluate(() => {
        document.activeElement?.blur();
      });
      await p.keyboard.press('c');
      // (the comment's card: the runs of the page have cards in the list too, which mark nothing on the page)
      await p.locator('#stardust-host .nx-panel .nx-card:not(.nx-run)').first().click();
      await p.waitForFunction(() => document.getElementById('stardust-host').shadowRoot.querySelectorAll('.nx-card.open').length === 1, null, { timeout: T(5) });
      await p.locator('#stardust-host .nx-panel .nx-card.open').hover();
      await p.waitForTimeout(300);
      if (!(await marks())) throw new Error('at full size the open card\'s part is not marked');
      await p.evaluate(() => {
        document.getElementById('stardust-host').shadowRoot.activeElement?.blur();
        document.getElementById('site-menu').focus();
      });
      for (let round = 1; round <= 2; round += 1) {
        await p.keyboard.press('b');
        await settled(p, 'board', `round ${round}: out`);
        if (await marks()) throw new Error(`round ${round}: a part of the page is marked over the board`);
        const on = await p.evaluate(() => ({ header: document.querySelector('header').inert, sections: [...document.querySelectorAll('main > .section')].every((x) => x.inert), stage: document.querySelector('.sl-cv-stage').inert, focus: document.activeElement?.id || document.activeElement?.localName }));
        if (!on.header || !on.sections || on.stage || on.focus === 'site-menu') throw new Error(`round ${round}: on the board: ${JSON.stringify(on)}`);
        // Tab, six times: the site's control is never reached
        for (let i = 0; i < 6; i += 1) {
          await p.keyboard.press('Tab');
          if (await p.evaluate(() => document.activeElement?.id === 'site-menu')) throw new Error(`round ${round}: Tab on the board reached a control of the page that is not seen`);
        }
        await blur(p);
        await p.keyboard.press('b');
        await settled(p, 'full', `round ${round}: in`);
        await p.waitForTimeout(200);
        const after = await p.evaluate(() => ({ cls: document.body.hasAttribute('class'), restoration: history.scrollRestoration, focus: document.activeElement?.id, inert: document.querySelectorAll('[inert]').length }));
        if (JSON.stringify(after) !== JSON.stringify(was)) throw new Error(`round ${round}: after stepping in: ${JSON.stringify(after)}, before: ${JSON.stringify(was)}`);
      }
      clean(problems, 'the cursor, the restoration, the class');
    });

    await step('with the switch off nothing changed: B on a board goes back by a load, the page is hidden as before, a request loads the board; a phone keeps today\'s interface', async () => {
      const { p, problems, loads } = await tab({ ui: null, init: () => {
        if (window.top !== window) return;
        addEventListener('DOMContentLoaded', () => {
          const d = document.createElement('div');
          d.id = 'didomi-host';
          d.textContent = 'We use cookies.';
          document.body.append(d);
          document.body.classList.add('didomi-popup-open');
        });
      } });
      await open(p, '/blocks');
      await p.locator('#stardust-host .bar').waitFor({ timeout: T(15) });
      await p.waitForTimeout(500);
      await p.evaluate(() => {
        window.__nxSame = 'kept';
        // (a rule of the site's own that outweighs today's hiding by one element: it kept its part in sight before this
        // piece, and does still)
        const st = document.createElement('style');
        st.textContent = 'html body.sl-cv > main > [data-kept-by-the-site]{display:block!important}';
        document.head.append(st);
        document.querySelector('main > .section:last-of-type').setAttribute('data-kept-by-the-site', '');
      });
      await blur(p);
      const h0 = await p.evaluate(() => history.length);
      let n0 = loads.n;
      await p.keyboard.press('b');
      await p.waitForSelector('.sl-pv-frame[data-key="original"]', { timeout: T(15) });
      const off = await p.evaluate(() => ({
        next: typeof window.__slNext,
        siteRule: getComputedStyle(document.querySelector('main > [data-kept-by-the-site]')).display,
        display: getComputedStyle(document.querySelector('main > .section')).display,
        pg: document.documentElement.classList.contains('sl-nx-pg'),
        hostPg: document.getElementById('stardust-host').hasAttribute('data-nx-pg'),
        sheets: ['sl-cv-css', 'sl-nx-css'].filter((id) => document.getElementById(id)).join(),
        cmp: !!document.getElementById('didomi-host'),
        lock: document.body.classList.contains('didomi-popup-open'),
        mark: window.__nxSame,
        search: location.search,
        hist: history.length,
        state: JSON.stringify(history.state),
        back: document.querySelector('.sl-cv-back')?.getAttribute('href'),
      }));
      // today: in place, by replaceState (no new entry); the page hidden with display none; the consent manager removed
      if (off.next !== 'undefined' || off.display !== 'none' || off.siteRule !== 'block' || off.pg || off.hostPg || off.sheets !== 'sl-cv-css' || off.cmp || off.lock || off.mark !== 'kept' || !/sl-variants/.test(off.search) || off.hist !== h0 || loads.n !== n0 || /slNx/.test(off.state)) throw new Error(`today's B from a page: ${JSON.stringify({ ...off, loads: loads.n - n0 })}`);
      // B on the board: the link back, a load
      await p.keyboard.press('b');
      await p.waitForFunction(() => !window.__nxSame && !/sl-variants/.test(location.search), null, { timeout: T(15) }).catch(() => {
        throw new Error('with the switch off B on a board did not load the page');
      });
      if (loads.n <= n0) throw new Error('with the switch off B on a board loaded nothing');
      clean(problems, 'the switch off, B');
      // a request made on the page that is made on the board: the board is loaded with the request in its address
      await p.addScriptTag({ url: `${MINE}/capture.js` });
      await p.addScriptTag({ url: `${MINE}/overlay.js` });
      await up(p);
      await p.evaluate(() => {
        window.__nxSame = 'kept';
      });
      n0 = loads.n;
      await p.evaluate(() => {
        window.__slActOrAsk.act({ output: 'variants', text: 'Two variants for people in a hurry', n: 2 });
      });
      await p.waitForURL(/sl-variants&sl-ask=Two\+variants.*sl-n=2/, { timeout: T(15) }).catch(() => {
        throw new Error(`with the switch off a request for variants did not load the board with the request: ${p.url()}`);
      });
      if (loads.n <= n0) throw new Error('with the switch off the request loaded nothing');
      problems.length = 0;

      // a phone: today's interface, today's hiding, whatever the switch says
      const ph = await tab({ width: 480 });
      await open(ph.p, '/blocks?sl-variants');
      await ph.p.waitForSelector('.sl-pv-frame[data-key="original"]', { timeout: T(15) });
      const phone = await ph.p.evaluate(() => ({ ui: window.__stardustLive.ui, next: typeof window.__slNext, display: getComputedStyle(document.querySelector('main > .section')).display, pg: document.documentElement.classList.contains('sl-nx-pg'), sheet: !!document.getElementById('sl-nx-css') }));
      if (phone.ui !== 'now' || phone.next !== 'undefined' || phone.display !== 'none' || phone.pg || phone.sheet) throw new Error(`on a phone: ${JSON.stringify(phone)}`);
      ph.problems.length = 0;
    });
  } finally {
    for (const ctx of made) await ctx.close().catch(() => {});
    await api.stop();
  }
}
