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
// A draft at full size (docs/NEXT.md, "next-05c-draft-at-full-size"): a draft's frame on a page's board opened at full size
// and left again, in place. No document is loaded and no tab is opened, the address and the state say the draft, the page
// comes back as it was with its changes on, nothing of the draft is left in the document, and nothing asked at a draft
// becomes a comment of the page. The steps need a page's board with drafts on it, so this file brings a server of its own
// with the smoke's seeded pages (seed-pages.mjs), on the third port after the three of next.mjs, and windows of its own.
import path from 'node:path';
import { readFile, writeFile } from 'node:fs/promises';
import { startApi } from '../harness.mjs';
import { seedPages, seedNewPage, SEEDED_NEWPAGE } from '../seed-pages.mjs';

const PAGES = 'sp_smokepages';
const NEWPAGE = 'sp_smokenewpage';
const WRITTEN = 'sp_smokewritten';
const QUOTE = 'variant:/blocks/variants/set-aaaaa1/quote-first';
const SHORT = 'variant:/blocks/variants/set-aaaaa1/short';
const CARDS = 'variant:/drafts/stardust/eds/variants/set-eeeee5/cards-first';
const LEFT = ['.sl-cv-bar', '.sl-cv-stage', '.sl-cv-nav', '.sl-cv-props', '.sl-bd-tools', 'body > [data-sl-chrome]', '.sl-pv-frame', '#sl-cv-css', '#sl-nx-css', '#sl-cv-nocmp', '#sl-nx-kept', '#sl-pv-made', 'main[data-sl-nx-kept]', 'main + main'];
const ASKS = 'This makes a draft from this one. Drafts live on the board, beside the page.';
const SAYS = 'A draft is changed by asking.';

export default async function draftAtFullSize({ browser, step, before, watch, up, API, OUT, T }) {
  const port = Number(new URL(API).port) + 5;
  const MINE = `http://127.0.0.1:${port}`;
  const seed = async (state) => {
    await seedPages(state, { port, space: PAGES });
    await seedNewPage(state, { port, space: NEWPAGE });
    // a space where one draft of the page is written: it has an address of its own (a page of this server)
    await seedPages(state, { port, space: WRITTEN });
    const file = path.join(state, `variants_u_127_0_0_1_${port}_blocks_${WRITTEN}.json`);
    const sets = JSON.parse(await readFile(file, 'utf8'));
    const v = sets[0].variants.find((x) => x.slug === 'short');
    delete v.draft;
    v.url = `${MINE}/demo?written=short`;
    await writeFile(file, JSON.stringify(sets));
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
    // a load of the page's own document, counted: stepping in and out of a draft must add none
    const loads = { n: 0 };
    p.on('domcontentloaded', () => {
      loads.n += 1;
    });
    return { p, problems, loads, ctx };
  };
  // the page, then the overlay by its two script tags
  const tags = async (p) => {
    await p.addScriptTag({ url: `${MINE}/capture.js` });
    await p.addScriptTag({ url: `${MINE}/overlay.js` });
    await up(p);
  };
  const open = async (p, address) => {
    await p.goto(`${MINE}${address}`);
    await tags(p);
  };
  // (a page's board on a site with no usage data key says so once, and a request the smoke's fake model cannot make ends in
  // words: neither is this file's matter)
  const clean = (problems, what, more = null) => {
    const real = problems.filter((x) => !/no usage data key/.test(x) && !(more && more.test(x)));
    problems.length = 0;
    if (real.length) throw new Error(`${what}: ${real.join('; ')}`);
  };
  const shot = (p, name) => p.screenshot({ path: path.join(OUT, `05c-${name}.png`) }).catch(() => {});
  const where = (p) => p.evaluate(() => ({ ...window.__slNext.where(), move: window.__slNext.step(), draft: window.__slNext.draft() }));
  const said = async (p, what) => {
    throw new Error(`${what}: ${JSON.stringify(await where(p).catch(() => null))}`);
  };
  // at rest on the page or on its board (no draft), or at a draft
  const settled = (p, view, what) => p.waitForFunction((v) => {
    const m = window.__slNext.step();
    return !m.moving && !window.__slNext.draft() && window.__slNext.where().view === v && (v === 'full' || m.mounted);
  }, view, { timeout: T(20) }).catch(() => said(p, what));
  const atDraft = (p, what) => p.waitForFunction(() => !window.__slNext.step().moving && window.__slNext.draft()?.shown === true && window.__slNext.where().view === 'full', null, { timeout: T(20) }).catch(() => said(p, what));
  // what the document is: the page's layout, its classes, what it holds, what of a board or of a draft is in it
  const snap = (p) => p.evaluate((left) => {
    const box = (el) => {
      const r = el.getBoundingClientRect();
      return [Math.round(r.top + scrollY), Math.round(r.height), Math.round(r.width)].join('/');
    };
    const host = document.getElementById('stardust-host');
    const r = host.shadowRoot;
    const main = document.querySelector('main');
    return {
      y: Math.round(scrollY),
      docH: document.documentElement.scrollHeight,
      kids: [...main.children].map((k) => `${k.localName}.${String(k.className).split(' ')[0]}:${box(k)}`),
      words: main.textContent.replace(/\s+/g, ' ').trim().slice(0, 80),
      attrs: [...main.attributes].map((a) => `${a.name}=${a.value}`).sort().join(' '),
      header: box(document.querySelector('header')),
      footer: box(document.querySelector('footer')),
      html: document.documentElement.className,
      body: document.body.className,
      htmlStyle: document.documentElement.getAttribute('style') || '',
      bodyStyle: document.body.getAttribute('style') || '',
      nBody: document.body.children.length,
      nHead: document.head.children.length,
      title: document.title,
      host: [...host.attributes].map((a) => a.name).filter((n) => n !== 'id' && n !== 'style').sort().join(' '),
      restoration: history.scrollRestoration,
      search: location.search,
      shown: (window.__slShown?.() || []).map((x) => x.id).sort().join(),
      change: getComputedStyle(main).getPropertyValue('--sl-comment-change').trim(),
      threads: window.__stardustLive.state.threads.map((t) => t.id).sort().join(),
      mark: window.__nxSame || null,
      left: left.filter((s) => document.querySelector(s)),
      turns: window.__slTurns.busy,
      ask: window.__slNext.ask().at,
      typed: r.querySelector('.nx-ask[data-at="part"] textarea')?.value ?? null,
      part: r.querySelector('.xsel') ? 1 : 0,
    };
  }, LEFT);
  const PAGE_KEYS = ['y', 'docH', 'kids', 'words', 'attrs', 'header', 'footer', 'html', 'body', 'htmlStyle', 'bodyStyle', 'nBody', 'nHead', 'title', 'host', 'restoration', 'search', 'shown', 'change', 'threads', 'mark', 'left', 'turns'];
  const differs = (a, b, keys = PAGE_KEYS) => keys.filter((k) => JSON.stringify(a[k]) !== JSON.stringify(b[k])).map((k) => `${k}: ${JSON.stringify(a[k])} became ${JSON.stringify(b[k])}`);
  // at a draft: the two mains, how the page's is kept, what the draft's holds, what of the page is drawn on it
  const onDraft = (p) => p.evaluate(() => {
    const r = document.getElementById('stardust-host').shadowRoot;
    const mains = [...document.querySelectorAll('main')];
    const kept = document.querySelector('main[data-sl-nx-kept]');
    const cs = kept ? getComputedStyle(kept) : null;
    const sec = kept?.querySelector(':scope > .section');
    const seen = (el) => !!el && el.getClientRects().length > 0;
    return {
      mains: mains.length,
      first: mains[0]?.textContent.replace(/\s+/g, ' ').trim().slice(0, 40),
      keptIsSecond: mains[1] === kept,
      keptDisplay: cs?.display,
      keptVisibility: cs?.visibility,
      keptHeight: kept ? Math.round(kept.getBoundingClientRect().height) : null,
      keptSection: sec ? Math.round(sec.getBoundingClientRect().height) : null,
      change: getComputedStyle(mains[0]).getPropertyValue('--sl-comment-change').trim(),
      shown: (window.__slShown?.() || []).length,
      threads: window.__stardustLive.state.threads.length,
      pins: [...r.querySelectorAll('.pins > *')].filter(seen).length,
      cards: [...r.querySelectorAll('.card')].filter(seen).length,
      board: ['.sl-cv-bar', '.sl-cv-stage', '.sl-bd-tools', '#sl-cv-css', '#sl-nx-css'].filter((s) => document.querySelector(s)),
      html: document.documentElement.className,
      search: location.search,
      state: JSON.stringify(history.state),
      mark: window.__nxSame || null,
      y: Math.round(scrollY),
      chip: (r.querySelector('.nx-where')?.textContent || '').replace(/\s+/g, ' ').trim(),
      cover: r.querySelectorAll('.nx-zoom-cover').length,
      title: document.title,
    };
  });
  const blur = (p) => p.evaluate(() => {
    document.getElementById('stardust-host').shadowRoot.activeElement?.blur();
    document.activeElement?.blur();
  });
  // a frame holds what it is to hold: its page loaded, and for a draft's frame the draft's first words
  const held = (p, id, words, ms) => p.waitForFunction(([node, w]) => {
    const fr = document.querySelector(`.sl-pv-frame[data-node="${node}"] iframe`);
    let d = null;
    try {
      d = fr?.contentDocument;
    } catch {}
    return !!fr?.getAttribute('src') && d?.readyState === 'complete' && (d.querySelector('main')?.textContent || '').replace(/\s+/g, ' ').trim().startsWith(w);
  }, [id, words], { timeout: ms });
  const frameAt = (p, id, part = '.box') => p.evaluate(([node, q]) => {
    const r = document.querySelector(`.sl-pv-frame[data-node="${node}"] ${q}`).getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + Math.min(60, r.height / 2) };
  }, [id, part]);
  const selectOn = async (p, on) => {
    if ((await p.locator('#stardust-host .nx-bar [data-n="point"].on').count() > 0) !== on) await p.locator(`#stardust-host .nx-bar [data-n="${on ? 'point' : 'use'}"]`).click();
  };
  const threadsOf = async (p) => (await p.evaluate(async (a) => (await (await fetch(`${a}/api/threads?space=${encodeURIComponent(localStorage.getItem('sl:space'))}&url=${encodeURIComponent(`${a}/blocks`)}`)).json()).threads?.map((t) => `${t.id}:${t.entries.length}`).sort().join(), MINE));

  try {
    await step('a draft opened at full size and left again, three rounds: no load, the address and the state true at each stop, the page as it was with its change on, nothing of the draft left', async () => {
      const { p, problems, loads } = await tab();
      await open(p, '/blocks');
      await p.waitForFunction(() => window.__slNext?.where?.().state === 'Live page · 1 change', null, { timeout: T(20) });
      // the page at its middle, a part selected with words typed at it, a mark on the window
      await p.evaluate(() => {
        window.__nxSame = 'kept';
        scrollTo(0, 700);
      });
      await selectOn(p, true);
      await p.locator('main .teaser.wide h2').click();
      await p.locator('#stardust-host .nx-ask[data-at="part"] textarea').waitFor({ timeout: T(10) });
      await p.locator('#stardust-host .nx-ask[data-at="part"] textarea').fill('Bolder, please');
      await blur(p);
      const s0 = await snap(p);
      if (s0.y !== 700 || s0.ask !== 'part' || !s0.part || s0.left.length || s0.shown === '' || s0.change !== '1') throw new Error(`before the first step out: ${JSON.stringify(s0)}`);
      const n0 = loads.n;
      // the motion, read at every frame of it: where the draft's frame is drawn in the window, and how wide
      await p.evaluate((node) => {
        window.__nxRects = [];
        const see = () => {
          const st = document.querySelector('.sl-cv-stage');
          const box = document.querySelector(`.sl-pv-frame[data-node="${node}"] .box`);
          if (!st || !box || !st.style.top) return;
          const r = box.getBoundingClientRect();
          window.__nxRects.push([Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(parseFloat(st.style.top))]);
        };
        new MutationObserver(see).observe(document.body, { attributes: true, attributeFilter: ['style'], subtree: true });
      }, QUOTE);
      const rects = () => p.evaluate(() => {
        const r = window.__nxRects;
        window.__nxRects = [];
        return r;
      });
      let hist = null;
      for (let round = 1; round <= 3; round += 1) {
        await p.keyboard.press('b');
        await settled(p, 'board', `round ${round}: B did not step out`);
        await held(p, QUOTE, 'A quote.', T(8)).catch(() => {
          throw new Error(`round ${round}: the draft's frame did not hold the draft`);
        });
        await rects();
        if (round === 1) {
          // a first press on the draft's frame selects it and does not step in (Select is on: its name takes the press)
          const at = await frameAt(p, QUOTE, '.sl-bd-lbl');
          await p.mouse.click(at.x, at.y);
          await p.waitForTimeout(300);
          const w = await where(p);
          const sel = await p.evaluate(() => window.__slBoard.state.sel);
          if (w.view !== 'board' || w.move.moving || w.draft || sel !== QUOTE) throw new Error(`a first press on the draft's frame: ${JSON.stringify({ view: w.view, moving: w.move.moving, draft: w.draft, sel })}`);
          // the Open tool says what it does
          const tip = await p.locator('.sl-bd-tools button[data-t="open"]').getAttribute('data-tip');
          if (tip !== 'Open at full size') throw new Error(`the Open tool's tip reads ${JSON.stringify(tip)}`);
          await shot(p, 'board-draft-selected');
          // a second press on it steps in
          const at2 = await frameAt(p, QUOTE, '.sl-bd-lbl');
          await p.mouse.click(at2.x, at2.y);
          await p.waitForFunction(() => /sl-nx-zoom/.test(document.documentElement.className) && !!document.querySelector('.sl-cv-stage')?.style.top, null, { timeout: T(10) }).catch(() => {});
          await p.waitForTimeout(120);
          await shot(p, 'in-mid-way');
        } else if (round === 2) {
          await p.evaluate((id) => window.__slBoard.select(id), QUOTE);
          await p.locator('.sl-bd-tools button[data-t="open"]').click();
        } else {
          await p.evaluate((id) => window.__slBoard.select(id), QUOTE);
          await blur(p);
          await p.keyboard.press('Enter');
        }
        await atDraft(p, `round ${round}: the draft's frame did not step in`);
        // the motion in: the frame grows, and ends as the draft at the window (its corner at the window's, as wide as the page)
        const mi = await rects();
        if (mi.length < 8 || Math.abs(mi.at(-1)[0]) > 1 || Math.abs(mi.at(-1)[1]) > 1 || Math.abs(mi.at(-1)[2] - 1440) > 1 || mi.at(-1)[3] !== 0 || mi[0][2] > 400 || mi.some((r, i) => i && r[2] < mi[i - 1][2] - 1)) throw new Error(`round ${round}: the motion in ran ${mi.length} frames, from ${JSON.stringify(mi[0])} to ${JSON.stringify(mi.at(-1))}`);
        await p.waitForTimeout(200);
        const d = await onDraft(p);
        const w = await where(p);
        // the address and the state say the draft; the address is written, as an entry of its own
        if (w.view !== 'full' || w.state !== 'Draft' || w.on !== QUOTE || w.crumbs.map((c) => c.name).slice(-2).join(' > ') !== '/blocks > Quote first' || !w.crumbs.at(-2).way) throw new Error(`round ${round}: where() at the draft: ${JSON.stringify(w)}`);
        if (!/Quote first/.test(d.chip) || !/Draft/.test(d.chip)) throw new Error(`round ${round}: the chip reads ${JSON.stringify(d.chip)}`);
        if (d.search !== '?sl-draft=vs_aaaaa1%3Aquote-first' || !/"slNx":"draft"/.test(d.state)) throw new Error(`round ${round}: the address at the draft: ${JSON.stringify({ search: d.search, state: d.state })}`);
        // in place: no load, the mark kept, nothing of the board left
        if (d.mark !== 'kept' || loads.n !== n0 || d.board.length || /sl-cv|sl-nx-pg|sl-nx-zoom/.test(d.html) || d.cover) throw new Error(`round ${round}: stepping in to the draft: ${JSON.stringify({ mark: d.mark, loads: loads.n - n0, board: d.board, html: d.html, cover: d.cover })}`);
        // the draft is drawn in a main of its own, before the page's, which stays in the document, drawn and not seen
        if (d.mains !== 2 || !d.first.startsWith('A quote.The teaser, sharper') || !d.keptIsSecond || d.keptDisplay === 'none' || d.keptVisibility !== 'hidden' || d.keptHeight !== 0 || !(d.keptSection >= 820)) throw new Error(`round ${round}: the draft and the page under it: ${JSON.stringify(d)}`);
        // the page's change is off under the draft, and nothing of the page's comments is drawn on it
        if (d.change !== '' || d.shown || d.threads || d.pins || d.cards) throw new Error(`round ${round}: something of the page is on the draft: ${JSON.stringify({ change: d.change, shown: d.shown, threads: d.threads, pins: d.pins, cards: d.cards })}`);
        if (w.draft.off.join() !== 'p_comment1' || !w.draft.pushed || d.y !== 0) throw new Error(`round ${round}: what is kept at the draft: ${JSON.stringify(w.draft)}, scroll ${d.y}`);
        hist = hist ?? await p.evaluate(() => history.length);
        if ((await p.evaluate(() => history.length)) !== hist) throw new Error(`round ${round}: the history holds ${await p.evaluate(() => history.length)} entries at the draft, ${hist} the first time`);
        if (round === 1) await shot(p, 'draft');
        // the draft scrolled, then out: B, the page's name in the chip, Back
        await p.evaluate(() => scrollTo(0, 400));
        await blur(p);
        await rects();
        if (round === 1) await p.keyboard.press('b');
        else if (round === 2) await p.locator('#stardust-host .nx-where [data-nx-way="out"]').click();
        else await p.goBack();
        if (round === 1) {
          await p.waitForFunction(() => /sl-nx-zoom/.test(document.documentElement.className) && !!document.querySelector('.sl-cv-stage')?.style.top, null, { timeout: T(10) }).catch(() => {});
          await p.waitForTimeout(60);
          await shot(p, 'out-mid-way');
        }
        await settled(p, 'board', `round ${round}: the draft was not left for the board`);
        // the motion out (not for Back): it starts with the draft's frame as the draft at the window, moved up by the draft's
        // scroll, and ends with the frame small
        const mo = await rects();
        if (round < 3 && (mo.length < 8 || Math.abs(mo[0][0]) > 1 || Math.abs(mo[0][1] + 400) > 1 || Math.abs(mo[0][2] - 1440) > 1 || mo[0][3] !== 0 || mo.at(-1)[2] > 400 || mo.at(-1)[3] !== 46)) throw new Error(`round ${round}: the motion out ran ${mo.length} frames, from ${JSON.stringify(mo[0])} to ${JSON.stringify(mo.at(-1))}`);
        if (round === 3 && mo.length) throw new Error(`Back from the draft moved with a motion of ${mo.length} frames`);
        const b = await p.evaluate(() => ({ sel: window.__slBoard.state.sel, search: location.search, state: JSON.stringify(history.state), mains: document.querySelectorAll('main').length, kept: !!document.querySelector('main[data-sl-nx-kept], #sl-nx-kept, #sl-pv-made'), frames: document.querySelectorAll('.sl-pv-frame').length, mark: window.__nxSame, cover: document.getElementById('stardust-host').shadowRoot.querySelectorAll('.nx-zoom-cover').length, zoom: /sl-nx-zoom/.test(document.documentElement.className), top: document.querySelector('.sl-cv-stage').style.top, fit: window.__slBoard.view().fit, hist: history.length }));
        const wb = await where(p);
        if (b.sel !== QUOTE || b.search !== '?sl-variants' || !/"slNx":"board"/.test(b.state) || b.mains !== 1 || b.kept || b.frames !== 5 || b.mark !== 'kept' || loads.n !== n0 || b.cover || b.zoom || b.top || b.hist !== hist) throw new Error(`round ${round}: back on the board: ${JSON.stringify({ ...b, loads: loads.n - n0 })}`);
        if (round < 3 && b.fit !== true) throw new Error(`round ${round}: the board is not fitted as a board that opens is`);
        // what stepping out from the page remembered is the board's again
        if (wb.view !== 'board' || wb.state !== 'Live page · 1 change · 4 variants' || !wb.move.pushed || !wb.move.back?.part || wb.move.back.y !== 700) throw new Error(`round ${round}: where() and the move back on the board: ${JSON.stringify(wb)}`);
        if (round === 1) {
          await p.waitForTimeout(400);
          await shot(p, 'board-after');
        }
        // in to the page: as it was, its change on, the part selected again with its words
        await blur(p);
        await p.keyboard.press('b');
        await settled(p, 'full', `round ${round}: B did not step in to the page`);
        await p.waitForTimeout(250);
        const s = await snap(p);
        const df = differs(s0, s);
        if (df.length) throw new Error(`round ${round}: the page is not as it was: ${df.join(' | ')}`);
        if (s.ask !== 'part' || !s.part || s.typed !== 'Bolder, please') throw new Error(`round ${round}: the part is not selected again with its words: ${JSON.stringify({ ask: s.ask, part: s.part, typed: s.typed })}`);
        if (loads.n !== n0) throw new Error(`round ${round}: ${loads.n - n0} loads`);
        if (round === 1) await shot(p, 'page-after');
        await blur(p);
      }
      const w = await where(p);
      if (w.view !== 'full' || w.state !== 'Live page · 1 change' || w.move.back || w.move.pushed || w.draft) throw new Error(`after three rounds: ${JSON.stringify(w)}`);
      await p.waitForTimeout(600);
      clean(problems, 'three rounds');
    });

    await step('a draft its site decorates: drawn by the site\'s own code, in and out five times, the counts of the document the same after each', async () => {
      const { p, problems, loads } = await tab();
      await open(p, '/eds');
      await p.waitForFunction(() => window.__slNext?.where?.().view === 'full' && document.querySelectorAll('main .cards[data-block-status="loaded"]').length === 1, null, { timeout: T(20) });
      await p.waitForTimeout(600);
      const s0 = await snap(p);
      const n0 = loads.n;
      await p.keyboard.press('b');
      await settled(p, 'board', 'B did not step out');
      for (let round = 1; round <= 5; round += 1) {
        await held(p, CARDS, 'One', T(8)).catch(() => {});
        await p.evaluate((id) => window.__slBoard.select(id), CARDS);
        await p.locator('.sl-bd-tools button[data-t="open"]').click();
        await atDraft(p, `round ${round}: Open did not step in`);
        await p.waitForTimeout(300);
        const d = await p.evaluate(() => {
          const m = document.querySelector('main');
          return { sections: m.querySelectorAll(':scope > .section').length, blocks: [...m.querySelectorAll('.block')].map((b) => `${b.dataset.blockName}:${b.dataset.blockStatus}:${b.dataset.decorated || ''}`), first: m.querySelector('.block')?.dataset.blockName, mains: document.querySelectorAll('main').length, drawn: window.__slNext.draft().drawn, nHead: document.head.children.length, pageCards: document.querySelectorAll('main[data-sl-nx-kept] .cards[data-block-status="loaded"]').length };
        });
        // (the draft has the cards first; the site's code decorated and loaded its blocks, in the page's own realm)
        if (!d.drawn || d.mains !== 2 || d.sections !== 3 || d.first !== 'cards' || d.blocks.join() !== 'cards:loaded:1,hero:loaded:1' || d.pageCards !== 1) throw new Error(`round ${round}: the draft as its site draws it: ${JSON.stringify(d)}`);
        if (round === 1) await shot(p, 'draft-decorated');
        await p.keyboard.press('b');
        await settled(p, 'board', `round ${round}: B did not step out of the draft`);
        const c = await p.evaluate(() => ({ nHead: document.head.children.length, mains: document.querySelectorAll('main').length, turns: window.__slTurns.busy }));
        if (c.mains !== 1) throw new Error(`round ${round}: ${c.mains} mains on the board`);
      }
      await p.keyboard.press('b');
      await settled(p, 'full', 'B did not step in to the page');
      await p.waitForTimeout(300);
      const df = differs(s0, await snap(p));
      if (df.length || loads.n !== n0) throw new Error(`after five rounds the page is not as it was: ${df.join(' | ')}; ${loads.n - n0} loads`);
      clean(problems, 'five rounds on a decorated page');
    });

    await step('nothing asked at a draft becomes a comment of the page: the ask at a part says the one line, a request asks first, Not now keeps the words, Step out and make it starts a draft from this one on the board; changes by hand are off', async () => {
      const { p, problems, loads } = await tab();
      await open(p, '/blocks');
      await p.waitForFunction(() => window.__slNext?.where?.().state === 'Live page · 1 change', null, { timeout: T(20) });
      await p.evaluate(() => {
        window.__nxSame = 'kept';
      });
      const t0 = await threadsOf(p);
      const n0 = loads.n;
      // every call that could make or change a comment of the page, and the run's
      const sent = [];
      p.on('request', (rq) => {
        const route = new URL(rq.url()).pathname.replace(/^\/api\//, '');
        if (rq.method() === 'POST' && /^(threads|reply|thread\/add|ask\/route|variants\/)/.test(route)) sent.push({ route, body: rq.postData() || '', search: new URL(p.url()).search });
      });
      await p.keyboard.press('b');
      await settled(p, 'board', 'B did not step out');
      await held(p, QUOTE, 'A quote.', T(8));
      await p.evaluate((id) => window.__slBoard.select(id), QUOTE);
      await p.locator('.sl-bd-tools button[data-t="open"]').click();
      await atDraft(p, 'Open did not step in');
      // above the toolbar the grey words are the draft's
      const ph = await p.evaluate(() => document.getElementById('stardust-host').shadowRoot.querySelector('.nx-ask[data-at="bar"] textarea')?.placeholder);
      if (ph !== 'Ask for a change to the draft…') throw new Error(`the ask above the toolbar at a draft reads ${JSON.stringify(ph)}`);
      // a part of the draft is pointed at: the ask is at the part, with the one line. (The page has a comment on its main and
      // a change on its headings: neither opens here)
      await selectOn(p, true);
      await p.locator('main:not([data-sl-nx-kept]) .teaser h2').first().click();
      const ta = p.locator('#stardust-host .nx-ask[data-at="part"] textarea');
      await ta.waitFor({ timeout: T(10) });
      await p.waitForFunction((says) => document.getElementById('stardust-host').shadowRoot.querySelector('.nx-ask[data-at="part"] .nx-ask-note')?.textContent === says, SAYS, { timeout: T(5) }).catch(() => {
        throw new Error('the ask at a part of a draft does not say that a draft is changed by asking');
      });
      await shot(p, 'draft-ask-at-a-part');
      // words typed in place and a picture dropped are off (each would make a comment of the page)
      await p.locator('main:not([data-sl-nx-kept]) .teaser p').first().dblclick();
      await p.waitForTimeout(300);
      const hand = await p.evaluate(() => ({ editing: !!document.querySelector('[contenteditable]'), threads: window.__stardustLive.state.threads.length, cards: document.getElementById('stardust-host').shadowRoot.querySelectorAll('.card').length }));
      if (hand.editing || hand.threads || hand.cards) throw new Error(`a double press on words of a draft: ${JSON.stringify(hand)}`);
      // (the double press let the part go, as it does on a page: pointed at again)
      await p.locator('main:not([data-sl-nx-kept]) .teaser h2').first().click();
      await ta.waitFor({ timeout: T(10) });
      await ta.fill('Make this heading say more');
      await ta.press('Enter');
      const q = p.locator('#stardust-host .nx-q');
      await q.waitFor({ timeout: T(10) });
      const asked = await p.evaluate(() => {
        const c = document.getElementById('stardust-host').shadowRoot.querySelector('.nx-q');
        return { says: c.querySelector('.nx-q-says').textContent, options: [...c.querySelectorAll('.nx-q-opt b')].map((o) => o.textContent), likely: c.querySelector('.nx-q-opt.likely b')?.textContent, view: window.__slNext.where().view, draft: !!window.__slNext.draft() };
      });
      if (asked.says !== ASKS || asked.options.join('|') !== 'Step out and make it|Not now' || asked.likely !== 'Step out and make it' || asked.view !== 'full' || !asked.draft) throw new Error(`the question at a draft: ${JSON.stringify(asked)}`);
      await p.waitForTimeout(500);
      const talk = () => sent.filter((x) => /^(threads|reply|thread\/add|ask\/route|variants\/(run|make|page))/.test(x.route) || x.body.includes('Make this heading say more'));
      if (talk().length || (await threadsOf(p)) !== t0) throw new Error(`a request sent at a part of a draft reached the server before the answer: ${JSON.stringify(talk().map((x) => x.route))}`);
      // Not now: the words are still at the part, nothing was sent
      await q.locator('.nx-q-opt', { hasText: 'Not now' }).click();
      await p.waitForTimeout(300);
      if ((await ta.inputValue()) !== 'Make this heading say more' || (await q.count()) || !(await where(p)).draft) throw new Error('Not now did not keep the words at the part of the draft');
      // sent again, then yes: the board, in place, the draft's frame selected, the run asked from the draft with the part named
      await ta.press('Enter');
      await q.waitFor({ timeout: T(10) });
      await q.locator('.nx-q-opt', { hasText: 'Step out and make it' }).click();
      await settled(p, 'board', 'Step out and make it did not enter the board');
      // (the run is told in its card: one told in this tab, which only a run started here is)
      await p.waitForFunction(() => window.__slNext.run?.()?.from === 'told', null, { timeout: T(15) }).catch(() => {
        throw new Error('the run did not start on the board');
      });
      const run = sent.find((x) => /^variants\//.test(x.route) && x.body.includes('Make this heading say more'));
      const body = run ? JSON.parse(run.body) : null;
      if (!run || !/sl-variants/.test(run.search) || !JSON.stringify(body).includes(QUOTE) || !/About this part of the draft: .+main:nth-of-type\(1\)/.test(JSON.stringify(body))) throw new Error(`the run was not asked from the draft, on the board, with its part: ${JSON.stringify(sent.map((x) => ({ route: x.route, search: x.search, body: x.body.slice(0, 300) })))}`);
      // (the fake model makes no page variants: the run ends in words; what it left on the page is the run's own thread)
      const made = sent.filter((x) => /^(threads|reply|thread\/add|ask\/route)$/.test(x.route));
      if (made.length) throw new Error(`a comment of the page was made or answered: ${JSON.stringify(made.map((x) => x.route))}`);
      const b = await p.evaluate(() => ({ sel: window.__slBoard.state.sel, mark: window.__nxSame, search: location.search }));
      if (b.sel !== QUOTE || b.mark !== 'kept' || loads.n !== n0 || !/sl-variants/.test(b.search) || /sl-draft|sl-ask/.test(b.search)) throw new Error(`after Step out and make it: ${JSON.stringify({ ...b, loads: loads.n - n0 })}`);
      await p.waitForTimeout(800);
      clean(problems, 'a request at a draft', /Page variants need|variants\/run|variants\/make/);
    });

    await step('a request above the toolbar at a draft asks the same and keeps its words; with no pointing a press makes no comment; a new page\'s draft says it cannot be changed by asking yet', async () => {
      const { p, problems } = await tab();
      await open(p, '/blocks?sl-draft=vs_aaaaa1:quote-first');
      await atDraft(p, 'the draft named by the address did not come');
      const t0 = await threadsOf(p);
      const sent = [];
      p.on('request', (rq) => {
        const route = new URL(rq.url()).pathname.replace(/^\/api\//, '');
        if (rq.method() === 'POST' && /^(threads|reply|thread\/add|ask\/route|variants\/)/.test(route)) sent.push(route);
      });
      const ta = p.locator('#stardust-host .nx-ask[data-at="bar"] textarea');
      await ta.fill('A calmer version of this draft');
      await ta.press('Enter');
      const q = p.locator('#stardust-host .nx-q');
      await q.waitFor({ timeout: T(10) });
      if ((await q.locator('.nx-q-says').textContent()) !== ASKS) throw new Error(`the question above the toolbar reads ${JSON.stringify(await q.locator('.nx-q-says').textContent())}`);
      await q.locator('.nx-q-opt', { hasText: 'Not now' }).click();
      await p.waitForFunction(() => document.getElementById('stardust-host').shadowRoot.querySelector('.nx-ask[data-at="bar"] textarea')?.value === 'A calmer version of this draft', null, { timeout: T(5) }).catch(() => {
        throw new Error('Not now did not keep the words in the ask above the toolbar');
      });
      // with "use" on (no pointing) a press on a part of the draft is the page's own: no comment, no card
      await selectOn(p, false);
      await p.locator('main:not([data-sl-nx-kept]) .teaser h2').first().click();
      await p.waitForTimeout(400);
      const c = await p.evaluate(() => ({ threads: window.__stardustLive.state.threads.length, cards: document.getElementById('stardust-host').shadowRoot.querySelectorAll('.card').length, draft: !!window.__slNext.draft() }));
      if (c.threads || c.cards || !c.draft) throw new Error(`a press with no pointing at a draft: ${JSON.stringify(c)}`);
      const talk = sent.filter((x) => !/^variants\/(data|doc)$/.test(x));
      if (talk.length || (await threadsOf(p)) !== t0) throw new Error(`the server was asked: ${JSON.stringify(talk)}`);
      clean(problems, 'above the toolbar at a draft');
      // a new page's draft: nothing is made from it yet, and the ask says so with the words kept
      const np = await tab({ space: NEWPAGE });
      await open(np.p, `/blocks?sl-np=${SEEDED_NEWPAGE.thread}`);
      await atDraft(np.p, 'the new page\'s draft named by the address did not come');
      const nta = np.p.locator('#stardust-host .nx-ask[data-at="bar"] textarea');
      await nta.fill('Shorter, please');
      await nta.press('Enter');
      await np.p.waitForFunction(() => /cannot be changed by asking yet/.test(document.getElementById('stardust-host').shadowRoot.querySelector('.nx-ask[data-at="bar"] .nx-ask-note')?.textContent || ''), null, { timeout: T(5) }).catch(() => {
        throw new Error('a request at a new page\'s draft was not refused in words');
      });
      if ((await nta.inputValue()) !== 'Shorter, please' || (await np.p.locator('#stardust-host .nx-q').count())) throw new Error('the refusal did not keep the words');
      clean(np.problems, 'a new page\'s draft asked');
    });

    await step('Back and Forward move between the page, its board and the draft with no load and no motion; a reload stays at the draft, and it is left with no load', async () => {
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
      await p.keyboard.press('b');
      await settled(p, 'board', 'B did not step out');
      await held(p, QUOTE, 'A quote.', T(8));
      await p.evaluate((id) => window.__slBoard.select(id), QUOTE);
      await blur(p);
      await p.keyboard.press('Enter');
      await atDraft(p, 'Enter with the draft\'s frame selected did not step in');
      const h = await p.evaluate(() => history.length);
      // Back: the board, the draft's frame selected. Back again: the page as it was
      await p.goBack();
      await settled(p, 'board', 'Back from the draft');
      if ((await p.evaluate(() => window.__slBoard.state.sel)) !== QUOTE || (await p.evaluate(() => location.search)) !== '?sl-variants') throw new Error('Back from the draft: the board does not select the draft\'s frame, or the address is not the board\'s');
      await p.goBack();
      await settled(p, 'full', 'Back from the board');
      await p.waitForTimeout(250);
      let df = differs(s0, await snap(p));
      if (df.length || loads.n !== n0) throw new Error(`Back, Back: the page is not as it was: ${df.join(' | ')}; ${loads.n - n0} loads`);
      // Forward, Forward: the board, then the draft, by its frame
      await p.goForward();
      await settled(p, 'board', 'Forward to the board');
      await p.goForward();
      await atDraft(p, 'Forward to the draft');
      let d = await onDraft(p);
      if (d.search !== '?sl-draft=vs_aaaaa1%3Aquote-first' || d.mains !== 2 || d.mark !== 'kept' || loads.n !== n0 || (await p.evaluate(() => history.length)) !== h) throw new Error(`Forward to the draft: ${JSON.stringify({ search: d.search, mains: d.mains, mark: d.mark, loads: loads.n - n0 })}`);
      // B from there goes back over the draft's entry, B again over the board's: the history is as it was
      await p.keyboard.press('b');
      await settled(p, 'board', 'B at the draft after Forward');
      await p.keyboard.press('b');
      await settled(p, 'full', 'B on the board after that');
      await p.waitForTimeout(250);
      df = differs(s0, await snap(p));
      if (df.length || loads.n !== n0 || (await p.evaluate(() => history.length)) !== h) throw new Error(`B, B after Forward: ${df.join(' | ')}; ${loads.n - n0} loads; ${await p.evaluate(() => history.length)} entries, ${h} before`);
      clean(problems, 'Back and Forward');
      // a reload at the draft stays at the draft, drawn the same way; stepping out from it loads nothing
      await p.keyboard.press('b');
      await settled(p, 'board', 'B did not step out');
      await held(p, QUOTE, 'A quote.', T(8));
      await p.evaluate((id) => window.__slBoard.select(id), QUOTE);
      await p.locator('.sl-bd-tools button[data-t="open"]').click();
      await atDraft(p, 'Open did not step in');
      await p.reload();
      await tags(p);
      await atDraft(p, 'after a reload the draft did not come');
      d = await onDraft(p);
      let w = await where(p);
      if (d.mains !== 2 || !d.first.startsWith('A quote.The teaser, sharper') || !d.keptIsSecond || d.keptVisibility !== 'hidden' || d.change !== '' || d.threads || w.state !== 'Draft' || w.on !== QUOTE || w.draft.off.join() !== 'p_comment1' || w.draft.pushed) throw new Error(`the draft after a reload: ${JSON.stringify({ ...d, w })}`);
      const n1 = loads.n;
      await p.evaluate(() => {
        window.__nxSame = 'again';
      });
      await p.locator('#stardust-host .nx-where [data-nx-way="out"]').click();
      await settled(p, 'board', 'the page\'s name in the chip did not step out');
      const b = await p.evaluate(() => ({ sel: window.__slBoard.state.sel, search: location.search, mark: window.__nxSame, mains: document.querySelectorAll('main').length }));
      if (b.sel !== QUOTE || b.search !== '?sl-variants' || b.mark !== 'again' || b.mains !== 1 || loads.n !== n1) throw new Error(`out of a draft opened by its address: ${JSON.stringify({ ...b, loads: loads.n - n1 })}`);
      await p.keyboard.press('b');
      await settled(p, 'full', 'B did not step in to the page');
      await p.waitForTimeout(250);
      const s = await snap(p);
      w = await where(p);
      if (s.search !== '' || s.left.length || s.change !== '1' || s.shown !== s0.shown || s.threads !== s0.threads || s.nHead !== s0.nHead || s.nBody !== s0.nBody || s.words !== s0.words || loads.n !== n1 || w.state !== 'Live page · 1 change') throw new Error(`the page after a draft opened by its address: ${JSON.stringify({ search: s.search, left: s.left, change: s.change, shown: s.shown, threads: s.threads, nHead: [s0.nHead, s.nHead], nBody: [s0.nBody, s.nBody], words: s.words, loads: loads.n - n1, state: w.state })}`);
      await p.waitForTimeout(400);
      clean(problems, 'a reload at the draft');
    });

    await step('a new page\'s draft at full size: its address, its state and its title, and the page\'s title back after; under reduced motion nothing moves', async () => {
      const { p, problems, loads } = await tab({ space: NEWPAGE, calm: true });
      await open(p, '/blocks');
      await p.waitForFunction(() => window.__slNext?.where?.().view === 'full', null, { timeout: T(20) });
      await p.waitForTimeout(500);
      const s0 = await snap(p);
      const n0 = loads.n;
      const node = `newpage:${SEEDED_NEWPAGE.thread}`;
      await p.evaluate(() => {
        window.__nxMoved = 0;
        new MutationObserver(() => {
          if (document.querySelector('.sl-cv-stage')?.style.top) window.__nxMoved += 1;
        }).observe(document.body, { attributes: true, attributeFilter: ['style'], subtree: true });
      });
      await p.keyboard.press('b');
      await settled(p, 'board', 'B did not step out');
      await held(p, node, SEEDED_NEWPAGE.title, T(8)).catch(() => {});
      await p.evaluate((id) => window.__slBoard.select(id), node);
      const tip = await p.locator('.sl-bd-tools button[data-t="open"]').getAttribute('data-tip');
      if (tip !== 'Open at full size') throw new Error(`the Open tool's tip on a new page's frame reads ${JSON.stringify(tip)}`);
      await p.locator('.sl-bd-tools button[data-t="open"]').click();
      await atDraft(p, 'Open on the new page\'s frame did not step in');
      await p.waitForTimeout(200);
      const d = await onDraft(p);
      const w = await where(p);
      if (w.state !== 'Draft · new page' || w.on !== node || w.crumbs.at(-1).name !== 'a-seeded-new-page' || d.search !== `?sl-np=${SEEDED_NEWPAGE.thread}` || d.title !== SEEDED_NEWPAGE.title || d.mains !== 2 || !d.first.startsWith(SEEDED_NEWPAGE.title) || loads.n !== n0) throw new Error(`the new page's draft at full size: ${JSON.stringify({ w, d, loads: loads.n - n0 })}`);
      await shot(p, 'new-page-draft');
      await p.keyboard.press('b');
      await settled(p, 'board', 'B did not step out of the new page\'s draft');
      if ((await p.evaluate(() => window.__slBoard.state.sel)) !== node) throw new Error('back on the board the new page\'s frame is not selected');
      await p.keyboard.press('b');
      await settled(p, 'full', 'B did not step in to the page');
      await p.waitForTimeout(250);
      const df = differs(s0, await snap(p));
      const moved = await p.evaluate(() => window.__nxMoved);
      if (df.length || loads.n !== n0) throw new Error(`the page after the new page's draft: ${df.join(' | ')}; ${loads.n - n0} loads`);
      if (moved) throw new Error(`under reduced motion the board's view was moved ${moved} times`);
      clean(problems, 'a new page\'s draft');
    });

    await step('a change of the page that arrives while a draft is the view is kept for the page; a draft that is written goes to its own address in this tab', async () => {
      const { p, problems, loads } = await tab();
      await open(p, '/blocks?sl-draft=vs_aaaaa1:quote-first');
      await atDraft(p, 'the draft named by the address did not come');
      // a change of the page arrives (a reply that lands, another window's change): it is not drawn on the draft
      const at = await p.evaluate(() => {
        window.__stardustLive.applyPatch({ id: 'p_late', ops: [{ op: 'style', css: 'main { --sl-late: 1; }' }, { op: 'attr', target: 'main > div:nth-of-type(1)', set: { 'data-late': '1' } }] });
        window.__stardustLive.removePatch('p_comment1');
        // (one that comes forced goes back forced: a check's own, the wall's)
        window.__stardustLive.applyPatch({ id: 'p_forced', ops: [{ op: 'style', css: 'main { --sl-forced: 1; }' }] }, true);
        // (the page's comments read again meanwhile: the same id, a newer object)
        const S = window.__stardustLive.state;
        window.__nxKept = window.__slNext.draft().kept;
        S.threads = [{ id: 't_c', kind: 'designer', selector: 'main', offset: { x: 0.5, y: 0 }, label: 'Page', createdAt: '2026-12-16T11:00:00.000Z', entries: [], readAgain: true }];
        const m = document.querySelector('main');
        return { late: getComputedStyle(m).getPropertyValue('--sl-late').trim(), forcedOn: getComputedStyle(m).getPropertyValue('--sl-forced').trim(), marked: document.querySelectorAll('[data-late]').length, off: window.__slNext.draft().off, forced: window.__slNext.draft().forced };
      });
      if (at.late || at.forcedOn || at.marked || at.off.join() !== 'p_late,p_forced' || at.forced.join() !== 'p_forced') throw new Error(`a change that arrived at a draft: ${JSON.stringify(at)}`);
      await p.keyboard.press('b');
      await settled(p, 'board', 'B did not step out');
      await p.keyboard.press('b');
      await settled(p, 'full', 'B did not step in to the page');
      await p.waitForTimeout(300);
      const after = await p.evaluate(() => {
        const m = document.querySelector('main');
        const ts = window.__stardustLive.state.threads;
        return { late: getComputedStyle(m).getPropertyValue('--sl-late').trim(), forced: getComputedStyle(m).getPropertyValue('--sl-forced').trim(), marked: [...document.querySelectorAll('[data-late]')].map((x) => x.parentElement.localName).join(), change: getComputedStyle(m).getPropertyValue('--sl-comment-change').trim(), mains: document.querySelectorAll('main').length, ids: ts.map((t) => t.id).sort().join(), twice: ts.length - new Set(ts.map((t) => t.id)).size, newer: !!ts.find((t) => t.id === 't_c')?.readAgain, kept: window.__nxKept };
      });
      if (after.late !== '1' || after.forced !== '1' || after.marked !== 'main' || after.change !== '' || after.mains !== 1) throw new Error(`the page after: the change that arrived is ${JSON.stringify(after)}`);
      if (after.twice || !after.newer || after.ids.split(',').length !== after.kept) throw new Error(`the page's comments after: ${JSON.stringify(after)}`);
      clean(problems, 'a change that arrived at a draft');
      // written: the frame grows, then this tab is at the draft's own address; Back is the board's address
      const wr = await tab({ space: WRITTEN });
      await open(wr.p, '/blocks');
      await wr.p.waitForFunction(() => window.__slNext?.where?.().view === 'full', null, { timeout: T(20) });
      await wr.p.keyboard.press('b');
      await settled(wr.p, 'board', 'B did not step out');
      await wr.p.evaluate((id) => window.__slBoard.select(id), SHORT);
      const saved = await wr.p.evaluate((id) => window.__slBoard.nodes().find((n) => n.id === id)?.state, SHORT);
      if (saved !== 'saved') throw new Error(`the seeded written draft is ${JSON.stringify(saved)} on the board`);
      await wr.p.locator('.sl-bd-tools button[data-t="open"]').click();
      await wr.p.waitForURL(/\/demo\?written=short/, { timeout: T(15) }).catch(() => {
        throw new Error(`a written draft did not take the tab to its address: ${wr.p.url()}`);
      });
      if (!new URL(wr.p.url()).searchParams.get('sl') || wr.ctx.pages().length !== 1) throw new Error(`the written draft's address: ${wr.p.url()}, ${wr.ctx.pages().length} tabs`);
      await wr.p.goBack();
      if (!/\/blocks\?sl-variants$/.test(wr.p.url())) throw new Error(`Back from a written draft is at ${wr.p.url()}`);
      wr.problems.length = 0;
      void loads;
    });

    await step('after its review: at a draft no version of the page is saved or opened and the page\'s line of undo is untouched; an add-on\'s tool keeps the words typed at the part; a second request while the question waits loses neither\'s words', async () => {
      const { p, problems, loads } = await tab();
      await open(p, '/blocks');
      await p.waitForFunction(() => window.__slNext?.where?.().state === 'Live page · 1 change', null, { timeout: T(20) });
      // an add-on with a tool for a part, as the smoke's own
      await p.evaluate(() => {
        window.__nxSame = 'kept';
        window.__nxTool = [];
        window.Stardust.use({ name: 'draft-tool', setup: () => ({
          partTools: () => '<button type="button" class="ic fg" data-tool="drafttool" title="Open it in the tool">T</button>',
          handoff: () => ({ id: 'drafttool', name: 'Drafttool', open: (t) => { window.__nxTool.push(t.id); } }),
        }) });
      });
      // the page on a saved version that holds its one change
      const saves = [];
      p.on('request', (rq) => {
        if (rq.method() === 'POST' && /\/api\/views\/save$/.test(rq.url())) saves.push(JSON.parse(rq.postData() || '{}'));
      });
      await p.locator('#stardust-host .nx-bar [data-n="versions"]').click();
      await p.locator('#stardust-host .menu [data-vs="new"]').click();
      await p.waitForFunction(() => window.__stardustLive.state.views.length === 1 && !!window.__stardustLive.state.viewId, null, { timeout: T(15) }).catch(() => {
        throw new Error('the page\'s version was not saved');
      });
      await p.keyboard.press('Escape');
      await blur(p);
      const version = () => p.evaluate(() => {
        const S = window.__stardustLive.state;
        const v = S.views.find((x) => x.id === S.viewId);
        return { id: v?.id || null, changes: (v?.patches || []).map((x) => x.id).join(), views: S.views.length, dot: document.getElementById('stardust-host').shadowRoot.querySelector('.nx-bar [data-n="versions"]').classList.contains('dirty'), line: JSON.stringify(window.__slNext.line?.() || null) };
      });
      const v0 = await version();
      if (v0.changes !== 'p_comment1' || v0.dot || saves.length !== 1 || saves[0].patches.length !== 1) throw new Error(`the saved version before the draft: ${JSON.stringify({ v0, saves })}`);
      await p.keyboard.press('b');
      await settled(p, 'board', 'B did not step out');
      await held(p, QUOTE, 'A quote.', T(8));
      await p.evaluate((id) => window.__slBoard.select(id), QUOTE);
      await p.locator('.sl-bd-tools button[data-t="open"]').click();
      await atDraft(p, 'Open did not step in');
      await p.waitForTimeout(300);
      // the Versions button wears no dot, its menu does not open, and it says why
      const at = await version();
      if (at.dot) throw new Error('at a draft the Versions button wears the dot of work not saved');
      await p.locator('#stardust-host .nx-bar [data-n="versions"]').click();
      // (the words are on the toolbar's line, and the place is not lit as with its menu open)
      await p.waitForFunction(() => window.__slNext.bar().words === 'Versions are the page\'s. Step out of the draft to open or save one.', null, { timeout: T(5) }).catch(async () => {
        throw new Error(`the Versions place at a draft did not say why on the toolbar's line: ${JSON.stringify(await p.evaluate(() => window.__slNext.bar().words))}`);
      });
      if ((await p.evaluate(() => window.__slNext.bar().lit)).includes('versions')) throw new Error('the Versions place is lit at a draft');
      if (await p.locator('#stardust-host .menu [data-vs], #stardust-host .menu [data-v]').count()) throw new Error('the Versions menu opened at a draft');
      // Command-Z takes nothing of the page back
      await blur(p);
      await p.keyboard.press('ControlOrMeta+z');
      await p.waitForTimeout(300);
      const mid = await version();
      if (mid.line !== v0.line || mid.changes !== v0.changes || (await p.evaluate(() => window.__slNext.draft().off.join())) !== 'p_comment1') throw new Error(`Command-Z at a draft: ${JSON.stringify({ line: [v0.line, mid.line], off: await p.evaluate(() => window.__slNext.draft().off) })}`);
      // an add-on's tool at a part of the draft: the words stay, the line is said, no comment is made
      await selectOn(p, true);
      await p.locator('main:not([data-sl-nx-kept]) .teaser h2').first().click();
      const ta = p.locator('#stardust-host .nx-ask[data-at="part"] textarea');
      await ta.waitFor({ timeout: T(10) });
      await ta.fill('Words that must not be lost');
      await p.locator('#stardust-host .nx-ask[data-at="part"] [data-tool="drafttool"]').click();
      await p.waitForTimeout(400);
      const tool = await p.evaluate(() => ({ words: document.getElementById('stardust-host').shadowRoot.querySelector('.nx-ask[data-at="part"] textarea')?.value ?? null, note: document.getElementById('stardust-host').shadowRoot.querySelector('.nx-ask[data-at="part"] .nx-ask-note')?.textContent || '', opened: window.__nxTool.length, threads: window.__stardustLive.state.threads.length }));
      if (tool.words !== 'Words that must not be lost' || tool.note !== SAYS || tool.opened || tool.threads) throw new Error(`an add-on's tool pressed at a part of a draft: ${JSON.stringify(tool)}`);
      // the request sent: the question. A second request above the toolbar while it waits is not asked: its words stay,
      // and "Not now" then brings the first words back to their part
      await ta.press('Enter');
      const q = p.locator('#stardust-host .nx-q');
      await q.waitFor({ timeout: T(10) });
      const bar = p.locator('#stardust-host .nx-ask textarea').last();
      await bar.fill('A second request');
      await bar.press('Enter');
      await p.waitForTimeout(500);
      const two = await p.evaluate(() => {
        const r = document.getElementById('stardust-host').shadowRoot;
        return { questions: r.querySelectorAll('.nx-q').length, says: r.querySelector('.nx-q .nx-q-says')?.textContent, first: r.querySelector('.nx-q .nx-req')?.textContent || '', typed: [...r.querySelectorAll('.nx-ask textarea')].map((x) => x.value).join('|'), note: [...r.querySelectorAll('.nx-ask .nx-ask-note')].map((x) => x.textContent).join('|') };
      });
      if (two.questions !== 1 || two.says !== ASKS || two.first !== 'Words that must not be lost' || !two.typed.includes('A second request') || !/Answer the question first\./.test(two.note)) throw new Error(`a second request while the question waits: ${JSON.stringify(two)}`);
      await q.locator('.nx-q-opt', { hasText: 'Not now' }).click();
      await p.waitForTimeout(500);
      const back = await p.evaluate(() => [...document.getElementById('stardust-host').shadowRoot.querySelectorAll('.nx-ask textarea')].map((x) => x.value).join('|'));
      if (!back.includes('Words that must not be lost')) throw new Error(`after Not now the first words are gone: the ask holds ${JSON.stringify(back)}`);
      // out and in to the page: the version holds its change, on the server too (read again by a reload), nothing was posted
      await p.keyboard.press('Escape');
      await blur(p);
      await p.keyboard.press('b');
      await settled(p, 'board', 'B did not step out of the draft');
      await blur(p);
      await p.keyboard.press('b');
      await settled(p, 'full', 'B did not step in to the page');
      await p.waitForTimeout(300);
      const v1 = await version();
      if (v1.id !== v0.id || v1.changes !== 'p_comment1' || v1.dot || v1.views !== 1 || saves.length !== 1 || loads.n !== 1) throw new Error(`the page's version after the draft: ${JSON.stringify({ v1, saves: saves.length, loads: loads.n })}`);
      await p.reload();
      await tags(p);
      await p.waitForFunction(() => window.__stardustLive.state.views.length === 1, null, { timeout: T(15) });
      const v2 = await p.evaluate(() => window.__stardustLive.state.views[0].patches.map((x) => x.id).join());
      if (v2 !== 'p_comment1') throw new Error(`the server's version after the draft holds ${JSON.stringify(v2)}`);
      clean(problems, 'versions, a tool and a second request at a draft');
    });

    await step('changes of the page taken off and put back at a draft in another order than they came are on the page after as that order makes them, and come off in any order; the line of undo is as it was after a draft and takes a change back out of order', async () => {
      // three kinds, each as two changes of one part (A, then B): an attribute, an element's markup, a style
      const KINDS = [
        ['an attribute', [{ op: 'attr', target: 'main .teaser.wide h2', set: { title: 'A' } }], [{ op: 'attr', target: 'main .teaser.wide h2', set: { title: 'B' } }]],
        ["an element's markup", [{ op: 'content', target: 'main .quote p', html: '<b>A</b>' }], [{ op: 'content', target: 'main .quote p', html: '<i>B</i>' }]],
        ['a style', [{ op: 'style', css: 'main .teaser.wide h2 { font-weight: 300; }' }], [{ op: 'style', css: 'main .teaser.wide h2 { font-weight: 800; }' }]],
      ];
      const { p, problems, loads } = await tab();
      await open(p, '/blocks');
      await p.waitForFunction(() => window.__slNext?.where?.().state === 'Live page · 1 change', null, { timeout: T(20) });
      // what the page is: its markup, the heading's weight, the sheets adopted, what a change marked
      const sig = () => p.evaluate(() => {
        const m = document.querySelector('main:not([data-sl-nx-kept])');
        const h = document.querySelector('main .teaser.wide h2');
        return JSON.stringify({ mains: document.querySelectorAll('main').length, html: m.innerHTML, weight: getComputedStyle(h).fontWeight, sheets: document.adoptedStyleSheets.length, marked: document.querySelectorAll('[data-sl-patch]').length, change: getComputedStyle(m).getPropertyValue('--sl-comment-change').trim() });
      });
      const call = (fn, arg, force) => p.evaluate(([f, a, fo]) => window.__stardustLive[f](a, fo), [fn, arg, !!force]);
      const toDraft = async () => {
        await blur(p);
        await p.keyboard.press('b');
        await settled(p, 'board', 'B did not step out');
        await held(p, QUOTE, 'A quote.', T(8));
        await p.evaluate((id) => window.__slBoard.select(id), QUOTE);
        await p.locator('.sl-bd-tools button[data-t="open"]').click();
        await atDraft(p, 'Open did not step in');
      };
      const toPage = async () => {
        await blur(p);
        await p.keyboard.press('b');
        await settled(p, 'board', 'B did not step out of the draft');
        await blur(p);
        await p.keyboard.press('b');
        await settled(p, 'full', 'B did not step in to the page');
        await p.waitForTimeout(200);
      };
      const s0 = await sig();
      const found = [];
      for (const [kind, opsA, opsB] of KINDS) {
        const A = { id: `pd_a_${kind.length}`, ops: opsA };
        const B = { id: `pd_b_${kind.length}`, ops: opsB };
        // the references, on the page with no draft: A, B, A off, A on again (A is the later one now); then B off (A's alone)
        // (ab: as they came, B over A. ba: A over B, which is what turning them round must give, and not ab)
        await call('applyPatch', A);
        await call('applyPatch', B);
        const ab = await sig();
        await call('removePatch', A.id);
        await call('applyPatch', A);
        const ba = await sig();
        await call('removePatch', B.id);
        const a = await sig();
        await call('removePatch', A.id);
        if ((await sig()) !== s0 || ba === ab || a === s0 || ab === s0) {
          found.push(`${kind}: the references are not what they should be: ${JSON.stringify({ back: (await sig()) === s0, turned: ba !== ab, a: a !== s0, ab: ab !== s0 })}`);
          continue;
        }
        // 1. both come on at the page, in the order A, B; at the draft A is taken off and put back: it is the later one after
        await call('applyPatch', A);
        await call('applyPatch', B);
        await toDraft();
        const d0 = await sig();
        await call('removePatch', A.id);
        await call('applyPatch', A);
        const at = await p.evaluate(() => window.__slNext.draft().off.join());
        if ((await sig()) !== d0 || at !== `p_comment1,${B.id},${A.id}`) found.push(`${kind}: at the draft something was drawn, or what is kept is ${at}`);
        await toPage();
        if ((await sig()) !== ba) found.push(`${kind}: on at the page, turned round at the draft: the page is not what B then A make`);
        // then off out of order (B, the earlier one now, first): A's alone, then as it was
        await call('removePatch', B.id);
        if ((await sig()) !== a) found.push(`${kind}: after the draft, B taken off first: the page is not A's alone`);
        await call('removePatch', A.id);
        if ((await sig()) !== s0) found.push(`${kind}: after the draft, both taken off: the page is not as it was`);
        // 2. both arrive at the draft (A, B, A off, A on again), one of them forced
        await toDraft();
        await call('applyPatch', A, true);
        await call('applyPatch', B);
        await call('removePatch', A.id);
        await call('applyPatch', A, true);
        if ((await sig()) !== d0) found.push(`${kind}: changes that arrived at the draft were drawn on it`);
        await toPage();
        if ((await sig()) !== ba) found.push(`${kind}: arrived and turned round at the draft: the page is not what B then A make`);
        await call('removePatch', B.id);
        if ((await sig()) !== a) found.push(`${kind}: arrived at the draft, B taken off first: the page is not A's alone`);
        await call('removePatch', A.id);
        if ((await sig()) !== s0) {
          found.push(`${kind}: arrived at the draft, both taken off: the page is not as it was`);
          break;
        }
      }
      if (found.length) throw new Error(found.join(' || '));
      if (loads.n !== 1) throw new Error(`${loads.n - 1} loads`);
      clean(problems, 'changes turned round at a draft');
      // the line of undo: two changes made by asking, a draft and back, and the line is as it was; then the first change is
      // taken back while the second is on (out of order), and put back
      const u = await tab({ space: WRITTEN });
      await open(u.p, '/eds');
      await u.p.waitForFunction(() => window.__slNext?.where?.().view === 'full' && document.querySelectorAll('main .hero[data-block-status="loaded"]').length === 1, null, { timeout: T(20) });
      const line = () => u.p.evaluate(() => window.__slNext.line());
      const steps = async (n, r, what) => {
        await u.p.waitForFunction(([a, b]) => {
          const l = window.__slNext.line();
          return l.steps.length === a && l.redo === b;
        }, [n, r], { timeout: T(60) }).catch(async () => {
          throw new Error(`${what}: the line is not at ${n} steps with ${r} to put back: ${JSON.stringify(await line())}`);
        });
        return line();
      };
      const ask = async (part, words) => {
        await selectOn(u.p, true);
        await u.p.locator(part).first().click();
        const ta = u.p.locator('#stardust-host .nx-ask[data-at="part"] textarea');
        await ta.waitFor({ timeout: T(10) });
        await ta.fill(words);
        await ta.press('Enter');
      };
      await ask('main .hero h1', 'Bolder');
      await steps(1, 0, 'a first change');
      await ask('main .cards h3', 'This one too');
      const l0 = await steps(2, 0, 'a second change');
      const on = () => u.p.evaluate(() => (window.__slShown?.() || []).map((x) => x.id).join());
      const on0 = await on();
      await blur(u.p);
      await u.p.keyboard.press('Escape');
      await u.p.keyboard.press('b');
      await settled(u.p, 'board', 'B did not step out');
      await held(u.p, CARDS, 'One', T(8)).catch(() => {});
      await u.p.evaluate((id) => window.__slBoard.select(id), CARDS);
      await u.p.locator('.sl-bd-tools button[data-t="open"]').click();
      await atDraft(u.p, 'Open did not step in');
      await u.p.waitForTimeout(400);
      const atD = await u.p.evaluate(() => ({ line: JSON.stringify(window.__slNext.line().steps), off: window.__slNext.draft().off.length }));
      if (atD.line !== JSON.stringify(l0.steps) || atD.off < 2) throw new Error(`the line at the draft: ${JSON.stringify(atD)}`);
      await blur(u.p);
      await u.p.keyboard.press('b');
      await settled(u.p, 'board', 'B did not step out of the draft');
      await blur(u.p);
      await u.p.keyboard.press('b');
      await settled(u.p, 'full', 'B did not step in to the page');
      await u.p.waitForTimeout(400);
      const l1 = await line();
      if (JSON.stringify(l1.steps) !== JSON.stringify(l0.steps) || l1.redo !== 0 || (await on()) !== on0) throw new Error(`the line after the draft: ${JSON.stringify(l1)}, on: ${await on()}, before: ${JSON.stringify(l0.steps)}, ${on0}`);
      // the first change's card takes it back while the second is on; the second stays on, and Redo puts the first back
      const first = l0.steps[0];
      const took = await u.p.evaluate((tid) => window.__slNext.undoCard(tid), first.tid);
      const l2 = await steps(1, 1, 'the first change taken back out of order');
      const on2 = await on();
      if (!took || l2.steps[0].id !== l0.steps[1].id || on2.split(',').length !== on0.split(',').length - 1 || on2.split(',').some((id) => !on0.split(',').includes(id))) throw new Error(`after the draft, the first change taken back: ${JSON.stringify({ took, steps: l2.steps.map((x) => x.id), on: on2, before: on0 })}`);
      await blur(u.p);
      await u.p.keyboard.press('ControlOrMeta+Shift+z');
      await steps(2, 0, 'the first change put back');
      if ((await on()).split(',').sort().join() !== on0.split(',').sort().join()) throw new Error(`after Redo the changes on are ${await on()}, before ${on0}`);
      u.problems.length = 0;
    });

    await step('"Leave it" on a check\'s finding is the card\'s, at full size and with the page\'s board up: the finding is left and the board stays (two pieces had a function of one name)', async () => {
      // a finding: the fake model's change that the check after it refuses, asked at the paragraph of /eds
      const finding = async (space) => {
        const t = await tab({ space });
        await open(t.p, '/eds');
        await t.p.waitForFunction(() => window.__slNext?.where?.().view === 'full' && document.querySelectorAll('main .hero[data-block-status="loaded"]').length === 1, null, { timeout: T(20) });
        await selectOn(t.p, true);
        await t.p.locator('main .hero p').click();
        const ta = t.p.locator('#stardust-host .nx-ask[data-at="part"] textarea');
        await ta.waitFor({ timeout: T(10) });
        await ta.fill('Hide it for now');
        await ta.press('Enter');
        await t.p.waitForFunction(() => window.__slNext.panel().cards.some((c) => c.open && c.kind === 'finding'), null, { timeout: T(60) }).catch(async () => {
          throw new Error(`the change the check refuses is not a finding in its card: ${JSON.stringify(await t.p.evaluate(() => window.__slNext.panel().cards.map((c) => c.kind)))}`);
        });
        return t;
      };
      const left = (p) => p.evaluate(() => {
        const S = window.__stardustLive.state;
        const t = S.threads.find((x) => x.id === S.open);
        return { kind: window.__slNext.panel().cards.find((c) => c.open)?.kind || null, last: t?.entries.at(-1)?.kind || '', view: window.__slNext.where().view, stage: !!document.querySelector('.sl-cv-stage'), mounted: window.__slNext.step().mounted, frames: document.querySelectorAll('.sl-pv-frame').length };
      });
      // at full size
      const a = await finding(PAGES);
      await a.p.locator('#stardust-host .nx-card.open [data-nx="leave"]').click();
      await a.p.waitForFunction(() => window.__slNext.panel().cards.some((c) => c.open && c.kind === 'change'), null, { timeout: T(10) }).catch(async () => {
        throw new Error(`at full size Leave it did not take the finding away: ${JSON.stringify(await left(a.p))}`);
      });
      const la = await left(a.p);
      if (la.last !== 'left' || la.view !== 'full' || la.stage) throw new Error(`at full size, after Leave it: ${JSON.stringify(la)}`);
      a.problems.length = 0;
      // with the page's board up: the card is still open in the panel there
      const b = await finding(WRITTEN);
      await blur(b.p);
      await b.p.keyboard.press('b');
      await settled(b.p, 'board', 'B did not step out');
      const before = await left(b.p);
      if (before.kind !== 'finding' || !before.mounted || before.frames < 2) throw new Error(`on the board the finding's card is not open: ${JSON.stringify(before)}`);
      await b.p.locator('#stardust-host .nx-card.open [data-nx="leave"]').click();
      await b.p.waitForFunction(() => window.__slNext.panel().cards.some((c) => c.open && c.kind === 'change'), null, { timeout: T(10) }).catch(async () => {
        throw new Error(`on the board Leave it did not take the finding away: ${JSON.stringify(await left(b.p))}`);
      });
      await b.p.waitForTimeout(300);
      const lb = await left(b.p);
      if (lb.last !== 'left' || lb.view !== 'board' || !lb.stage || !lb.mounted || lb.frames !== before.frames) throw new Error(`on the board, after Leave it: ${JSON.stringify(lb)}`);
      b.problems.length = 0;
    });

    await step('with the switch off, and on a phone, a draft opens as today: Open in a tab, the address draws it over the page and a toast says so', async () => {
      const init = () => {
        window.__opened = [];
        window.open = (u) => {
          window.__opened.push(String(u));
          return null;
        };
      };
      const { p, problems, loads } = await tab({ ui: null, init });
      await open(p, '/blocks');
      await p.evaluate(() => {
        window.__nxSame = 'kept';
      });
      await p.keyboard.press('b');
      await p.waitForFunction(() => window.__slBoard?.nodes?.().length === 5, null, { timeout: T(20) });
      await p.evaluate((id) => window.__slBoard.select(id), QUOTE);
      const tip = await p.locator('.sl-bd-tools button[data-t="open"]').getAttribute('data-tip');
      const n0 = loads.n;
      await p.locator('.sl-bd-tools button[data-t="open"]').click();
      await p.waitForTimeout(500);
      const off = await p.evaluate(() => ({ next: typeof window.__slNext, opened: window.__opened, mains: document.querySelectorAll('main').length, kept: !!document.querySelector('[data-sl-nx-kept], #sl-nx-kept'), search: location.search, board: !!document.querySelector('.sl-cv-stage'), mark: window.__nxSame }));
      if (tip !== 'Open in a tab' || off.next !== 'undefined' || off.opened.length !== 1 || !/[?&]sl-draft=vs_aaaaa1%3Aquote-first/.test(off.opened[0]) || off.mains !== 1 || off.kept || off.search !== '?sl-variants' || !off.board || off.mark !== 'kept' || loads.n !== n0) throw new Error(`today's Open on a draft's frame: ${JSON.stringify({ tip, ...off, loads: loads.n - n0 })}`);
      // the address, as today: the draft drawn over the page's own main, the page's change over it, and the toast
      await open(p, '/blocks?sl-draft=vs_aaaaa1:quote-first');
      await p.waitForFunction(() => /Draft “Quote first”: drawn by Stardust, not written to DA yet\./.test(document.getElementById('stardust-host').shadowRoot.querySelector('.toast')?.textContent || ''), null, { timeout: T(20) }).catch(() => {
        throw new Error('today\'s toast for a draft opened by its address did not come');
      });
      const today = await p.evaluate(() => {
        const m = document.querySelector('main');
        return { mains: document.querySelectorAll('main').length, first: m.textContent.replace(/\s+/g, ' ').trim().slice(0, 27), kept: !!document.querySelector('[data-sl-nx-kept], #sl-nx-kept'), change: getComputedStyle(m).getPropertyValue('--sl-comment-change').trim(), threads: window.__stardustLive.state.threads.length, chip: !!document.getElementById('stardust-host').shadowRoot.querySelector('.nx-where') };
      });
      if (today.mains !== 1 || today.first !== 'A quote.The teaser, sharper' || today.kept || today.change !== '1' || !today.threads || today.chip) throw new Error(`a draft opened by its address with the switch off: ${JSON.stringify(today)}`);
      clean(problems, 'the switch off');
      // a phone keeps today's interface whatever the switch says
      const ph = await tab({ width: 480, height: 800 });
      await open(ph.p, '/blocks?sl-draft=vs_aaaaa1:quote-first');
      await ph.p.waitForFunction(() => /Draft “Quote first”/.test(document.getElementById('stardust-host').shadowRoot.querySelector('.toast')?.textContent || ''), null, { timeout: T(20) }).catch(() => {
        throw new Error('on a phone today\'s toast for a draft did not come');
      });
      const phone = await ph.p.evaluate(() => ({ ui: window.__stardustLive.ui, next: typeof window.__slNext, mains: document.querySelectorAll('main').length, kept: !!document.querySelector('[data-sl-nx-kept], #sl-nx-kept') }));
      if (phone.ui !== 'now' || phone.next !== 'undefined' || phone.mains !== 1 || phone.kept) throw new Error(`on a phone: ${JSON.stringify(phone)}`);
      ph.problems.length = 0;
    });
  } finally {
    for (const ctx of made) await ctx.close().catch(() => {});
    await api.stop();
  }
}
