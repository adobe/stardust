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
// The boards' conversation (docs/NEXT.md, "next-06b-board-cards"): the panel on a board, a frame's card with its one action in
// words, a run told once in its card, the switch Everything | In progress. The steps need boards with drafts, a new page and
// things saved, so this file brings a server of its own with the smoke's seeded pages (seed-pages.mjs) and one space more
// where a variant is written and a version is saved, on the port after the ones of next.mjs and of the step 5 files, and
// windows of its own. The fake model makes no page variants: a run under way is stood in for with window.__slNext.runTry,
// which drives the same functions a run's stream does.
import path from 'node:path';
import { readFile, writeFile } from 'node:fs/promises';
import { startApi } from '../harness.mjs';
import { seedPages, seedNewPage, SEEDED, SEEDED_NEWPAGE } from '../seed-pages.mjs';

const PAGES = 'sp_smokepages';
const NEWPAGE = 'sp_smokenewpage';
const PROG = 'sp_smokeprogress';
const ASKS = 'sp_smokeboardask';

export default async function boardCards({ browser, step: step0, before, watch, up, API, OUT, T }) {
  // (NEXT_GO_ON=1: a step that fails does not stop the ones after it, so that one run shows every failure)
  const step = process.env.NEXT_GO_ON ? (label, fn) => step0(label, fn).catch(() => {}) : step0;
  const port = Number(new URL(API).port) + 5;
  const MINE = `http://127.0.0.1:${port}`;
  const j = (x) => JSON.stringify(x);
  // the seeded variant that is written was saved an hour ago: "saved today", but for the hour after midnight, when an hour ago
  // was yesterday and its band says the day ("saved 22 Dec"). The step holds the words that are true when it runs
  const SHORT_SAVED = new Date(Date.now() - 3600e3);
  const shortAge = () => (SHORT_SAVED.toDateString() === new Date().toDateString() ? 'saved today' : `saved ${SHORT_SAVED.getDate()} ${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][SHORT_SAVED.getMonth()]}`);
  const seed = async (state) => {
    await seedPages(state, { port, space: PAGES });
    await seedNewPage(state, { port, space: NEWPAGE });
    // one space more: the same page with a variant written, a new page's draft and a version saved before the comment's change
    await seedPages(state, { port, space: PROG });
    const file = (kind, space) => path.join(state, `${kind}_u_127_0_0_1_${port}_blocks_${space}.json`);
    const threads = JSON.parse(await readFile(file('threads', PROG), 'utf8'));
    const np = JSON.parse(await readFile(file('threads', NEWPAGE), 'utf8'));
    // (and a run that still goes where the engine runs, started before the page is loaded: its mark is fresh, it has no set yet)
    const going = { id: 't_going', kind: 'designer', selector: 'main', label: 'Variants of this page', title: 'Variants of this page', createdAt: new Date().toISOString(), variants: { setId: 'vs_going' }, engine: { conv: 1, sub: 1, done: false, at: new Date().toISOString() }, entries: [{ id: 'e_going0', author: 'designer', text: 'Two calmer ones', at: new Date().toISOString() }] };
    await writeFile(file('threads', PROG), JSON.stringify([...threads, ...np, going]));
    const sets = JSON.parse(await readFile(file('variants', PROG), 'utf8'));
    for (const v of sets[0].variants) {
      if (v.slug !== 'short') continue;
      delete v.draft;
      v.url = `${MINE}${v.path}`;
      v.savedAt = SHORT_SAVED.toISOString();
    }
    await writeFile(file('variants', PROG), JSON.stringify(sets));
    await writeFile(file('views', PROG), JSON.stringify([{ id: 'v_seeded1', kind: 'version', name: 'The first version', at: '2026-12-12T09:00:00.000Z', patches: [], runId: null }]));
  };
  const api = await startApi({ port, env: { SL_ON: 'next' }, seed });
  const made = [];
  // a window of its own: the switch as asked (null: today's interface), a space, a theme
  const tab = async ({ ui = 'next', space = '', theme = 'dark', width = 1440, height = 900 } = {}) => {
    const ctx = await browser.newContext({ viewport: { width, height } });
    made.push(ctx);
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
  // (a page's board on a site with no usage data key says so once; the smoke's server has no engine: neither is this file's matter)
  const clean = (problems, what) => {
    const real = problems.filter((x) => !/no usage data key/.test(x));
    problems.length = 0;
    if (real.length) throw new Error(`${what}: ${real.join('; ')}`);
  };
  const shot = (p, name) => p.screenshot({ path: path.join(OUT, `06b-${name}.png`) }).catch(() => {});
  const nx = (p, what, ...a) => p.evaluate(([w, args]) => window.__slNext[w](...args), [what, a]);
  const until = (p, fn, arg, what) => p.waitForFunction(fn, arg, { timeout: T(20) }).catch(async () => {
    throw new Error(`${what}: ${j(await nx(p, 'panel').catch(() => null)).slice(0, 600)}`);
  });
  const host = (p) => (s) => p.locator(`#stardust-host ${s}`);
  const board = async (p, address, nodes) => {
    await open(p, address);
    await until(p, (n) => (window.__slBoard?.nodes() || []).length === n, nodes, `the board of ${address} does not hold ${nodes} frames`);
    await p.waitForTimeout(1200);
  };
  const panelOn = async (p) => {
    if (!(await nx(p, 'panel')).open) await p.keyboard.press('c');
    await host(p)('.nx-panel.open').waitFor({ timeout: T(5) });
    await p.waitForTimeout(350);
  };
  const select = async (p, id) => {
    await p.evaluate((x) => window.__slBoard.select(x), id);
    await p.waitForTimeout(250);
  };
  // the frames against the panel: which lie under it, which are out of the stage, the zoom as the bar says it
  const seen = (p) => p.evaluate(() => {
    const sb = document.querySelector('.sl-cv-stage').getBoundingClientRect();
    const r = document.getElementById('stardust-host').shadowRoot;
    const pn = r.querySelector('.nx-panel.open')?.getBoundingClientRect() || null;
    const left = document.querySelector('.sl-cv-nav:not(.shut), .nx-nav:not(.shut)')?.getBoundingClientRect() || null;
    const props = document.querySelector('.sl-cv-props:not(.shut)')?.getBoundingClientRect() || null;
    const ns = [...document.querySelectorAll('.sl-bd-node')].map((n) => ({ id: n.dataset.id, b: n.getBoundingClientRect() }));
    const over = (b, c) => !!c && b.right > c.left && b.left < c.right && b.bottom > c.top && b.top < c.bottom;
    return {
      panel: pn ? { left: Math.round(pn.left), right: Math.round(pn.right), top: Math.round(pn.top) } : null,
      props: props ? Math.round(props.left) : null,
      under: ns.filter(({ b }) => over(b, pn) || over(b, left) || over(b, props)).map((x) => x.id),
      out: ns.filter(({ b }) => b.left < sb.left - 1 || b.right > sb.right + 1 || b.top < sb.top - 1).map((x) => x.id),
      tops: ns.filter(({ b }) => b.top < sb.top - 1 || b.top > sb.bottom - 40).map((x) => x.id),
      fit: window.__slBoard.view().fit,
      pct: parseInt(document.querySelector('.sl-cv-bar .zoom .pct')?.textContent || '0', 10),
    };
  });
  const tools = (p) => p.locator('.sl-bd-tools button[data-tip]:not(.chev)').evaluateAll((b) => b.map((x) => x.dataset.tip));
  const qf = `variant:${SEEDED.quoteFirst}`;
  const bold = `variant:${SEEDED.bolder}`;

  try {
    await step('Fit beside the conversation: the frames fit in the room between the open panels, never under 18%', async () => {
      const { p, problems } = await tab({ space: PAGES });
      await board(p, '/eds?sl-variants', 2);
      let g = await seen(p);
      if (g.panel) throw new Error(`the panel was open before anything asked for it: ${j(g)}`);
      await panelOn(p);
      g = await seen(p);
      if (!g.panel || g.panel.top !== 58 || g.under.length || g.out.length || !g.fit || g.pct < 18) throw new Error(`with the conversation open: ${j(g)}`);
      // both panels: the navigator on the left (today's Usage data panel is not built since the signals on boards: the top
      // bar's left button is the navigator's) and the conversation. next.d/07c-signals-boards.mjs holds Fit beside the
      // signals, 640 px wide
      if (await p.locator('.sl-pg-panel.sl-cv-nav, .sl-pg-acts').count()) throw new Error("a page's board built today's Usage data panel");
      const navWas = await p.locator('.nx-nav:not(.shut)').count();
      if (!navWas) await p.locator('.sl-cv-bar .sl-cv-navtg:not(.sl-cv-proptg)').click();
      await p.locator('.nx-nav:not(.shut)').waitFor({ timeout: T(8) });
      await p.waitForTimeout(500);
      g = await seen(p);
      if (g.under.length || g.out.length || !g.fit || g.pct < 18) throw new Error(`with both panels open: ${j(g)}`);
      if (!navWas) await p.locator('.sl-cv-bar .sl-cv-navtg:not(.sl-cv-proptg)').click();
      // a board too wide for the room stops at 18%, its first frames in sight
      await board(p, '/blocks?sl-variants', 5);
      await panelOn(p);
      await p.locator('.sl-cv-bar .zoom [data-zoom="fit"]').click();
      await p.waitForTimeout(400);
      g = await seen(p);
      if (!g.fit || g.pct !== 18 || g.under.includes('page:/blocks')) throw new Error(`a board wider than the room: ${j(g)}`);
      // no run panel, and its button is not drawn; the key L does nothing
      const bar = await p.evaluate(() => ({ run: !!document.querySelector('.sl-cv-props.sl-pg-panel'), log: !!document.querySelector('.sl-pv-log'), button: document.querySelector('.sl-cv-bar .sl-cv-proptg')?.getClientRects().length || 0, sw: [...document.querySelectorAll('.sl-cv-bar .nx-seg button')].map((b) => `${b.textContent}${b.classList.contains('on') ? '*' : ''}`) }));
      if (bar.run || bar.log || bar.button || j(bar.sw) !== j(['Everything*', 'In progress'])) throw new Error(`the top bar of a page's board: ${j(bar)}`);
      await p.keyboard.press('l');
      await p.waitForTimeout(200);
      if (await p.evaluate(() => document.getElementById('stardust-host').hasAttribute('data-props'))) throw new Error('the key L opened something');
      await shot(p, 'fit-beside-the-panel');
      clean(problems, 'problems');
    });

    await step("the page's board: a draft selected shows its run in its card, from its thread; the card carries the frame's one action in words", async () => {
      // today's sentences first, as the run panel says them with the switch off
      const off = await tab({ ui: null, space: PAGES });
      await board(off.p, '/blocks?sl-variants', 5);
      const today = {};
      for (const id of [qf, bold]) {
        await select(off.p, id);
        today[id] = await off.p.evaluate(() => [...document.querySelectorAll('.sl-cv-props.sl-pg-panel .sl-pv-log li')].map((l) => l.textContent.replace(/\s+/g, ' ').trim()));
      }
      if (!today[qf].length || !/3 variants made: drafts, nothing written to DA yet/.test(today[qf].at(-1))) throw new Error(`today's run panel: ${j(today)}`);
      // (a board's saves, next.d/11b-board-saves.mjs: where today's sentence names where a save goes, the card says it in the
      // new interface's words; every other word is today's)
      for (const id of [qf, bold]) today[id] = today[id].map((l) => l.replace('nothing written to DA yet', 'nothing saved yet'));
      clean(off.problems, 'problems with the switch off');
      const { p, problems } = await tab({ space: PAGES });
      await board(p, '/blocks?sl-variants', 5);
      // (what the step 5 file waits for as "the run started": a run told in this tab. Not true here, where none was started)
      const told0 = await p.evaluate(() => ({ told: window.__slNext.run()?.from === 'told', lines: window.__slNext.run()?.lines.length || 0 }));
      if (told0.told || !told0.lines) throw new Error(`on a board where no run was started, "a run told in this tab" reads ${j(told0)}`);
      // with the panel closed a frame selected opens nothing: its ring, its tag, its toolbar; the ask is about it
      await select(p, qf);
      let b = await nx(p, 'board');
      let f = b.frames.find((x) => x.id === qf);
      const a0 = await nx(p, 'ask');
      if ((await nx(p, 'panel')).open || f.tag !== '1Quote first' || f.what !== 'variant' || j(a0.label) !== j(['Quote first']) || a0.words !== 'Ask for a change to the draft…') throw new Error(`a frame selected with the panel closed: ${j({ f, ask: a0 })}`);
      if (j(await tools(p)) !== j(['Ask', 'Desktop view', 'Compare with what it came from', 'Open at full size', 'Review', 'Save to the site', 'Delete', 'More'])) throw new Error(`a variant's tools: ${j(await tools(p))}`);
      // the panel opened with the frame selected: its card is the open one
      await panelOn(p);
      let pn = await nx(p, 'panel');
      let r = await nx(p, 'run', 't_a');
      if (j(pn.cards.map((c) => `${c.n}${c.kind}${c.open ? '*' : ''}`)) !== j(['1run*', '2change', '3run']) || !r.open) throw new Error(`the list with a draft selected: ${j(pn.cards)}`);
      // the run, from its thread: today's sentences, word for word
      if (j(r.lines) !== j(today[qf]) || r.from !== 'thread') throw new Error(`the run's sentences: ${j(r.lines)} against today's ${j(today[qf])}`);
      if (r.first !== '3 variants beside the page' || r.tag !== '1Quote first · draft' || !r.tag.startsWith(f.tag) || r.live) throw new Error(`the run's card: ${j(r)}`);
      if (r.action.words !== 'Save to the site' || j(r.action.quiet) !== j(['Discard']) || r.action.review !== 'To review' || r.drawn.filled !== 1 || !r.drawn.buttons.includes('Save to the site')) throw new Error(`its one action: ${j(r.action)} ${j(r.drawn)}`);
      const card = await host(p)('.nx-card.nx-run.open').evaluate((el) => ({ requests: [...el.querySelectorAll('.nx-req')].map((x) => x.textContent), undo: !!el.querySelector('.nx-undo, .nx-cmp, .nx-show'), lit: [...el.querySelectorAll('.nx-run-frames li.on b')].map((x) => x.textContent), frames: el.querySelectorAll('.nx-run-frames li').length }));
      if (j(card.requests) !== j(['Make 3 variants']) || card.undo || j(card.lit) !== j(['Quote first']) || card.frames !== 3) throw new Error(`the open card: ${j(card)}`);
      // every frame the run made wears its number
      b = await nx(p, 'board');
      if (j(b.frames.map((x) => x.n)) !== j([0, 1, 1, 1, 3])) throw new Error(`the numbers on the frames: ${j(b.frames.map((x) => [x.id, x.n]))}`);
      // the work opened: the sentences, each ticked
      await host(p)('.nx-card.nx-run.open [data-nx-act="work"]').click();
      const said = await host(p)('.nx-card.nx-run.open .nx-run-said:not(.more)').evaluateAll((els) => els.map((x) => x.textContent.replace(/\s+/g, ' ').trim()));
      if (j(said) !== j(today[qf])) throw new Error(`the work opened: ${j(said)}`);
      await shot(p, 'a-draft-selected');
      // a draft of another run: its own card, its own sentences
      await select(p, bold);
      r = await nx(p, 'run', 't_b');
      const ra = await nx(p, 'run', 't_a');
      if (!r.open || ra.open || j(r.lines) !== j(today[bold]) || r.first !== '1 variant beside the page' || r.lines.some((l) => /Variant quote-first:/.test(l)) || r.tag !== '3Quote first, bolder · draft') throw new Error(`a draft of another run: ${j(r)}`);
      // a line of the card selects its frame; the page's frame has no card: the list shows with nothing open
      await select(p, qf);
      await host(p)('.nx-card.nx-run.open .nx-run-frames li:nth-child(2) button').click();
      await p.waitForTimeout(300);
      b = await nx(p, 'board');
      f = b.frames.find((x) => x.id === b.sel);
      r = await nx(p, 'run', 't_a');
      if (b.sel !== `variant:${SEEDED.short}` || f.tag !== '1Short page' || r.tag !== '1Short page · draft' || !r.open) throw new Error(`a line of the card pressed: ${j({ sel: b.sel, tag: f.tag, card: r.tag })}`);
      await select(p, 'page:/blocks');
      pn = await nx(p, 'panel');
      if (pn.cards.some((c) => c.open) || !pn.open) throw new Error(`the page's frame selected: ${j(pn.cards)}`);
      // selecting nothing leaves the panel open, and Escape folds an open run's card
      await select(p, qf);
      await p.keyboard.press('Escape');
      await p.waitForTimeout(250);
      pn = await nx(p, 'panel');
      if (!pn.open || pn.cards.some((c) => c.open)) throw new Error(`Escape with a run's card open: ${j(pn.cards)}`);
      // the More menu holds no "Why this variant"
      await select(p, qf);
      await p.locator('.sl-bd-tools [data-t="more"]').click();
      const rows = await p.locator('.sl-bd-menu button').evaluateAll((bs) => bs.map((x) => x.dataset.m));
      if (rows.includes('why') || !rows.includes('dup')) throw new Error(`the More menu: ${rows}`);
      await p.keyboard.press('Escape');
      if (await p.evaluate(() => !!document.querySelector('.sl-pv-why, .sl-pv-log'))) throw new Error('the run panel or the window "Why this variant" is in the page');
      clean(problems, 'problems');
    });

    await step('a run under way: the panel slides in, the card is live with its plan, the frames come at once; then it is told once, word for word', async () => {
      const { p, problems } = await tab({ space: PAGES });
      await board(p, '/blocks?sl-variants', 5);
      const thread = { id: 't_live', kind: 'designer', selector: 'main', label: 'Variants of this page', createdAt: new Date().toISOString(), variants: { setId: 'vs_live' }, entries: [{ id: 'e_live0', author: 'designer', text: 'Make it easier to scan', at: new Date().toISOString() }] };
      if ((await nx(p, 'panel')).open) throw new Error('the panel was open before the request');
      await nx(p, 'runTry', 'start', 'Make it easier to scan');
      await host(p)('.nx-panel.open').waitFor({ timeout: T(5) });
      await p.waitForTimeout(300);
      let r = await nx(p, 'run');
      let pn = await nx(p, 'panel');
      if (!r.live || !r.open || pn.cards.filter((c) => c.kind === 'run').length !== 3) throw new Error(`a run started: ${j(r)} ${j(pn.cards.map((c) => c.id))}`);
      // the nodes come at once (F37), and the one being made has the run's card
      let b = await nx(p, 'board');
      const pend = b.frames.filter((x) => x.state === 'making');
      if (pend.length !== 1 || pend[0].what !== 'being made' || pend[0].card !== r.id) throw new Error(`the frame being made: ${j(pend)}`);
      await nx(p, 'runTry', 'thread', thread);
      await nx(p, 'runTry', 'say', 'Reading the page, the site and its design system…');
      await nx(p, 'runTry', 'plan', [{ slug: 'scan', title: 'Easier to scan', intent: 'Shorter blocks, in the order people read.', changes: [{ kind: 'structure', what: 'The quote first' }, { kind: 'content', what: 'Fewer words in the teaser' }] }]);
      await nx(p, 'runTry', 'say', 'Planned: Easier to scan');
      await p.waitForTimeout(300);
      await select(p, 'plan:scan');
      r = await nx(p, 'run', 't_live');
      if (!r.live || !r.open || r.id !== 'run:t_live' || r.now !== 'Planned: Easier to scan' || j(r.plan.map((s) => `${s.kind} · ${s.what} (${s.state})`)) !== j(['Structure · The quote first (now)', 'Content · Fewer words in the teaser (now)', 'Check · on a desktop and a phone (next)'])) throw new Error(`the live card: ${j(r)}`);
      const live = await host(p)('.nx-card.nx-run.open').evaluate((el) => ({ spin: !!el.querySelector('.nx-tag .nx-spin'), line: el.querySelector('.nx-live')?.textContent, plan: el.querySelectorAll('.nx-plan li').length, buttons: el.querySelectorAll('.nx-btn').length }));
      if (!live.spin || live.line !== 'Planned: Easier to scan' || live.plan !== 3 || live.buttons) throw new Error(`the live card as drawn: ${j(live)}`);
      await shot(p, 'a-run-live');
      await nx(p, 'runTry', 'say', 'Looking at the variants as written…');
      clean(problems, 'problems while the run went');
      await nx(p, 'runTry', 'check', true);
      await nx(p, 'runTry', 'say', 'Checked on a desktop and a phone: nothing broken.');
      await nx(p, 'runTry', 'say', '<b>A changed page made</b>: a draft, nothing written yet, in 12 s.', 'done');
      await nx(p, 'runTry', 'end');
      await p.waitForTimeout(400);
      r = await nx(p, 'run', 't_live');
      const want = ['Reading the page, the site and its design system…', 'Planned: Easier to scan', 'Looking at the variants as written…', 'Checked on a desktop and a phone: nothing broken.', 'A changed page made: a draft, nothing written yet, in 12 s.'];
      if (r.live || j(r.lines) !== j(want) || r.from !== 'told') throw new Error(`the run told: ${j(r)}`);
      pn = await nx(p, 'panel');
      if (pn.cards.filter((c) => c.id === 'run:t_live').length !== 1 || await p.evaluate(() => !!document.querySelector('.sl-pv-log'))) throw new Error(`the run is not told once: ${j(pn.cards.map((c) => c.id))}`);
      if (await host(p)('.toast').count()) throw new Error(`a toast was raised by the run: ${await host(p)('.toast').first().textContent()}`);
      b = await nx(p, 'board');
      if (b.frames.some((x) => x.state === 'making')) throw new Error(`a frame is still being made: ${j(b.frames)}`);
      clean(problems, 'problems');
    });

    await step('a run that could not do all it planned says so in the first lines of its card, open and folded, never only in the folded work', async () => {
      const { p, problems } = await tab({ space: PAGES });
      await board(p, '/blocks?sl-variants', 5);
      await p.route('**/api/engine/stop', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, done: false }) }));
      await panelOn(p);
      // a run that did all it planned says nothing of the kind
      await select(p, qf);
      const whole = await nx(p, 'run', 't_a');
      if (whole.faults.length || await host(p)('.nx-card.nx-run.open .nx-run-told.failed').count()) throw new Error(`a run that did all it planned: ${j(whole.faults)}`);
      await select(p, null);
      // planned three, the design system not read, one made, stopped, the drafts not looked at
      const thread = { id: 't_short', kind: 'designer', selector: 'main', label: 'Variants of this page', createdAt: new Date().toISOString(), variants: { setId: 'vs_short' }, entries: [{ id: 'e_short0', author: 'designer', text: 'Make 3 variants', at: new Date().toISOString() }] };
      const v = { setId: 'vs_short', path: '/blocks/variants/set-short1/one', slug: 'one', title: 'One', intent: 'The first of three.', audience: 'Everyone' };
      await nx(p, 'runTry', 'start', 'Make 3 variants');
      await nx(p, 'runTry', 'thread', thread);
      await nx(p, 'runTry', 'say', 'Reading the page, the site and its design system…');
      await nx(p, 'runTry', 'say', "<b>The site's design system could not be read</b>: no GitHub token was given. Add one in the extension's options (GitHub), or upload design/. These variants are made without it.");
      await nx(p, 'runTry', 'plan', [{ slug: 'one', title: 'One' }, { slug: 'two', title: 'Two' }, { slug: 'three', title: 'Three' }]);
      await nx(p, 'runTry', 'say', 'Planned: One · Two · Three');
      await p.waitForTimeout(200);
      // (while it goes, what it could not do is on the card too)
      const live = await host(p)('.nx-card.nx-run.open').innerText();
      if (!/design system could not be read/.test(live)) throw new Error(`while the run goes its card does not say what it could not read: ${j(live)}`);
      await p.evaluate(([tid, vv]) => {
        window.__stardustLive.state.runs.find((x) => x.id === tid).entries.push({ id: 'e_short1', author: 'stardust', text: 'One', at: new Date().toISOString(), variant: vv });
      }, ['t_short', v]);
      await nx(p, 'runTry', 'say', 'Variant <b>one</b>: The first of three.');
      await host(p)('.nx-ask .nx-send').click();
      await until(p, () => window.__slNext.run('t_short').lines.at(-1) === 'Stopped: what was made so far stays.', null, 'the run was not told it stopped');
      await nx(p, 'runTry', 'say', 'The tab stayed in the background: the variants were not looked at.');
      await nx(p, 'runTry', 'say', '<b>1 variant made</b>: draft, nothing written to DA yet, in 12 s.', 'done');
      await nx(p, 'runTry', 'end');
      await p.waitForTimeout(500);
      const r = await nx(p, 'run', 't_short');
      const card = await host(p)('.nx-card.nx-run.open').evaluate((el) => ({ text: el.innerText.replace(/\s+/g, ' ').trim(), work: el.querySelector('.nx-reqs > .nx-work')?.getAttribute('aria-expanded'), failed: [...el.querySelectorAll('.nx-answer .nx-run-told.failed')].map((x) => x.textContent.replace(/\s+/g, ' ').trim()), icons: el.querySelectorAll('.nx-answer .nx-run-told.failed svg').length }));
      const want = ['Made 1 of the 3 planned.', 'Stopped: what was made so far stays.', "The site's design system could not be read: no GitHub token was given. Add one in the extension's options (GitHub), or upload design/. These variants are made without it.", 'The tab stayed in the background: the variants were not looked at.'];
      if (!r.open || r.live || r.first !== '1 variant beside the page' || card.work !== 'false') throw new Error(`the card of the run that stopped: ${j({ open: r.open, live: r.live, first: r.first, work: card.work })}`);
      if (j(r.faults) !== j(want) || j(card.failed) !== j(want) || card.icons !== want.length) throw new Error(`what the run could not do, on its card with the work folded: ${j({ faults: r.faults, drawn: card.failed, text: card.text })}`);
      await shot(p, 'a-run-that-stopped');
      // folded: how many of how many, and the first thing it could not do
      await select(p, null);
      await p.keyboard.press('Escape');
      await p.waitForTimeout(300);
      const pn = await nx(p, 'panel');
      const folded = pn.cards.find((c) => c.id === 'run:t_short');
      if (folded.open || folded.count !== '1 of 3 made' || folded.line !== 'Stopped: what was made so far stays.') throw new Error(`the folded card of the run that stopped: ${j(folded)}`);
      // a run that made nothing: its last word is its card's line, once
      await nx(p, 'runTry', 'start', 'Another');
      await nx(p, 'runTry', 'say', 'Reading the page, the site and its design system…');
      await nx(p, 'runTry', 'say', 'It stopped: the model did not answer');
      await nx(p, 'runTry', 'end');
      await p.waitForTimeout(400);
      const none = await host(p)('.nx-card.nx-run.open').innerText();
      if ((none.match(/It stopped: the model did not answer/g) || []).length !== 1) throw new Error(`a run that made nothing: ${j(none)}`);
      clean(problems, 'problems');
    });

    await step('a save that is not confirmed, or fails, ends in the card: no spinner is left, and the card says which', async () => {
      const { p, problems } = await tab({ space: PAGES });
      await board(p, '/blocks?sl-variants', 5);
      let answer = { error: 'not confirmed', code: 'not_confirmed' };
      await p.route('**/api/pages/write', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(answer) }));
      await panelOn(p);
      await select(p, bold);
      const told = () => host(p)('.nx-card.nx-run.open .nx-run-told').evaluateAll((els) => els.map((el) => ({ cls: el.className.replace('nx-run-told', '').trim(), spin: !!el.querySelector('.nx-spin'), text: el.textContent.replace(/\s+/g, ' ').trim() })));
      // the save card answered no (or was closed): the write is not confirmed and the save says no more
      await host(p)('.nx-card.nx-run.open .nx-btn.fill').click();
      await until(p, () => !!window.__slNext.run('t_b').told, null, 'the save did not start');
      await p.waitForFunction(() => { const x = window.__slNext.run('t_b').told; return !!x && x.kind !== 'work'; }, null, { timeout: T(8) }).catch(async () => {
        throw new Error(`a save that was not confirmed left its card working: ${j(await told())}`);
      });
      await p.waitForFunction(() => !document.getElementById('stardust-host').shadowRoot.querySelector('.nx-card.nx-run.open .nx-run-told .nx-spin'), null, { timeout: T(5) }).catch(() => {});
      let r = await nx(p, 'run', 't_b');
      let drawn = await told();
      if (r.told.kind !== 'declined' || r.told.words !== 'The save was not confirmed: nothing was written.' || drawn.length !== 1 || drawn[0].spin || drawn[0].text !== r.told.words || r.action.words !== 'Save to the site' || await host(p)('.toast').count()) throw new Error(`after a save that was not confirmed: ${j({ told: r.told, drawn, action: r.action })}`);
      // the write fails: the card says so, with the alert icon
      answer = { error: 'the site said no' };
      await host(p)('.nx-card.nx-run.open .nx-btn.fill').click();
      await p.waitForFunction(() => window.__slNext.run('t_b').told?.kind === 'failed', null, { timeout: T(8) }).catch(async () => {
        throw new Error(`a save that failed: ${j(await told())}`);
      });
      await p.waitForFunction(() => !document.getElementById('stardust-host').shadowRoot.querySelector('.nx-card.nx-run.open .nx-run-told .nx-spin'), null, { timeout: T(5) }).catch(() => {});
      r = await nx(p, 'run', 't_b');
      drawn = await told();
      if (r.told.words !== 'Not saved to the site. the site said no' || drawn.some((x) => x.spin) || !drawn.some((x) => x.cls === 'failed' && x.text === 'Not saved to the site. the site said no') || await host(p)('.toast').count()) throw new Error(`after a save that failed: ${j({ told: r.told, drawn })}`);
      clean(problems, 'problems');
    });

    await step('requests wait for the run under way; Stop is on the ask and its answer is the last line of the run', async () => {
      const { p, problems } = await tab({ space: PAGES });
      await board(p, '/blocks?sl-variants', 5);
      // (the smoke's server has no engine: Stop's answer is stood in for, once as done, once as refused)
      let stopped = { status: 200, body: { ok: true, done: false } };
      await p.route('**/api/engine/stop', (route) => route.fulfill({ status: stopped.status, contentType: 'application/json', body: JSON.stringify(stopped.body) }));
      const thread = { id: 't_stop', kind: 'designer', selector: 'main', label: 'Variants of this page', createdAt: new Date().toISOString(), variants: { setId: 'vs_stop' }, entries: [{ id: 'e_stop0', author: 'designer', text: 'Three more', at: new Date().toISOString() }] };
      await nx(p, 'runTry', 'start', 'Three more');
      await nx(p, 'runTry', 'thread', thread);
      await nx(p, 'runTry', 'say', 'Reading the page, the site and its design system…');
      await p.waitForTimeout(300);
      // a second request while it goes: it waits, it is not turned away
      const waited = await p.evaluate(async () => {
        const before = window.__slNext.waiting().length;
        // (the page's own entry for a request on its board: pvRun is reached through the act)
        await window.__slActOrAsk.act({ output: 'variants', text: 'And two bolder ones' });
        return { before, after: window.__slNext.waiting() };
      }).catch((e) => ({ error: String(e) }));
      if (waited.error || waited.before !== 0 || j(waited.after) !== j([{ kind: 'variants', text: 'And two bolder ones' }])) throw new Error(`a request while a run goes: ${j(waited)}`);
      const dock = await host(p)('.nx-bd-wait').evaluate((el) => ({ head: el.querySelector('.nx-bd-wait-h').textContent, rows: [...el.querySelectorAll('.nx-req')].map((x) => x.textContent) }));
      if (dock.head !== 'Waiting: 1' || j(dock.rows) !== j(['And two bolder ones']) || await host(p)('.toast').count()) throw new Error(`the waiting request: ${j(dock)}`);
      await shot(p, 'waiting');
      await host(p)('.nx-bd-wait [data-drop="0"]').click();
      if ((await nx(p, 'waiting')).length || await host(p)('.nx-bd-wait').count()) throw new Error('the cross did not drop the waiting request');
      // Stop on the ask; its answer is the card's last line
      const a = await nx(p, 'ask');
      if (a.send !== 'stop') throw new Error(`the ask while a run goes: ${j(a)}`);
      await host(p)('.nx-ask .nx-send').click();
      await until(p, () => window.__slNext.run('t_stop').lines.at(-1) === 'Stopped: what was made so far stays.', null, 'the run was not told it stopped');
      if (await host(p)('.toast').count()) throw new Error('Stop raised a toast');
      // refused: a note beside Stop, no toast, no line
      stopped = { status: 200, body: { error: 'the engine is away' } };
      await host(p)('.nx-ask .nx-send').click();
      await host(p)('.nx-note-at').waitFor({ timeout: T(5) });
      const note = await host(p)('.nx-note-at').textContent();
      if (note !== 'It could not be stopped: the engine is away' || await host(p)('.toast').count()) throw new Error(`Stop refused: ${note}`);
      // two requests wait; the run ends: they start, one after the other, each once, and each keeps its card with what it
      // said (the smoke's server has no engine: each ends at once, in words)
      const made = [];
      p.on('request', (rq) => {
        if (rq.method() === 'POST' && /\/api\/variants\/make$/.test(rq.url())) made.push(JSON.parse(rq.postData() || '{}').followUp);
      });
      await p.evaluate(async () => {
        await window.__slActOrAsk.act({ output: 'variants', text: 'And two bolder ones' });
        await window.__slActOrAsk.act({ output: 'variants', text: 'And a calmer one' });
      });
      if (j((await nx(p, 'waiting')).map((w) => w.text)) !== j(['And two bolder ones', 'And a calmer one']) || made.length) throw new Error(`two requests waiting: ${j(await nx(p, 'waiting'))}, sent ${j(made)}`);
      await nx(p, 'runTry', 'end');
      const runs = () => p.evaluate(() => window.__slNext.panel().cards.filter((c) => c.kind === 'run').map((c) => {
        const r = window.__slNext.run(c.id);
        return { id: c.id, live: r.live, requests: r.requests, last: r.lines.at(-1) || '' };
      }));
      await p.waitForFunction(() => !window.__slNext.waiting().length && !window.__slBoard.pages.state.running && !window.__slNext.panel().cards.some((c) => c.kind === 'run' && window.__slNext.run(c.id).live), null, { timeout: T(30) }).catch(async () => {
        throw new Error(`the waiting requests did not run: ${j({ waiting: await nx(p, 'waiting'), made, cards: await runs() })}`);
      });
      await p.waitForTimeout(600);
      const after = await runs();
      const of = (words) => after.filter((c) => c.requests.includes(words));
      if (j(made) !== j(['And two bolder ones', 'And a calmer one']) || of('And two bolder ones').length !== 1 || of('And a calmer one').length !== 1 || of('And two bolder ones')[0].id === of('And a calmer one')[0].id) throw new Error(`the requests that waited, as cards: ${j({ made, cards: after })}`);
      for (const words of ['And two bolder ones', 'And a calmer one']) {
        if (!/^It stopped: /.test(of(words)[0].last)) throw new Error(`the card of "${words}" does not say how it ended: ${j(of(words)[0])}`);
      }
      // a request that waits when the page is loaded again is not lost and does not start by itself: it is in the list, held,
      // with Send and its cross
      await nx(p, 'runTry', 'start', 'A stand-in');
      await p.evaluate(() => window.__slActOrAsk.act({ output: 'variants', text: 'Later, please' }));
      await board(p, '/blocks?sl-variants', 5);
      await panelOn(p);
      const kept = await host(p)('.nx-bd-wait').evaluate((el) => ({ head: el.querySelector('.nx-bd-wait-h').textContent, rows: [...el.querySelectorAll('.nx-req')].map((x) => x.textContent), why: [...el.querySelectorAll('.nx-bd-wait-why')].map((x) => x.textContent), send: el.querySelectorAll('[data-send]').length })).catch(() => null);
      if (j(kept) !== j({ head: 'Waiting: 1', rows: ['Later, please'], why: ['Asked before the page was loaded again.'], send: 1 }) || made.includes('Later, please')) throw new Error(`a waiting request after a reload: ${j({ kept, made })}`);
      await host(p)('.nx-bd-wait [data-send="0"]').click();
      await p.waitForFunction(() => !window.__slNext.waiting().length && !window.__slBoard.pages.state.running && window.__slNext.panel().cards.some((c) => c.kind === 'run' && window.__slNext.run(c.id).requests.includes('Later, please') && !window.__slNext.run(c.id).live), null, { timeout: T(30) }).catch(async () => {
        throw new Error(`Send did not start the request that waited: ${j({ waiting: await nx(p, 'waiting'), made })}`);
      });
      if (made.filter((x) => x === 'Later, please').length !== 1 || await p.evaluate(() => Object.keys(sessionStorage).some((k) => k.startsWith('sl:nx-wait:')))) throw new Error(`after Send: ${j(made)}`);
      const real = problems.filter((x) => !/Page variants need|no usage data key/.test(x));
      problems.length = 0;
      if (real.length) throw new Error(`problems: ${real.join('; ')}`);
    });

    await step('one run in one place: at full size a run has one card, nothing of it is drawn on the page, and its card opens the drafts', async () => {
      const { p, problems } = await tab({ space: PAGES });
      await open(p, '/blocks');
      await until(p, () => typeof window.__slShown === 'function' && window.__slShown().length > 0, null, 'the page did not draw its changes');
      await p.waitForTimeout(600);
      await panelOn(p);
      await until(p, () => window.__slNext.run('t_a')?.frames.every((f) => f.id), null, 'the runs did not come');
      await p.waitForTimeout(500);
      let pn = await nx(p, 'panel');
      if (j(pn.cards.map((c) => `${c.n}${c.kind}`)) !== j(['1run', '2change', '3run'])) throw new Error(`the list at full size: ${j(pn.cards)}`);
      await host(p)('.nx-card.nx-run').first().click();
      await p.waitForTimeout(300);
      const r = await nx(p, 'run', 't_a');
      const got = await p.evaluate(() => ({ shown: window.__slShown().map((x) => x.id), run: getComputedStyle(document.querySelector('main')).getPropertyValue('--sl-run-look').trim(), comment: getComputedStyle(document.querySelector('main')).getPropertyValue('--sl-comment-change').trim(), marks: window.__slNext.marks().map((m) => m.id), log: !!document.querySelector('.sl-pv-log, .sl-pv-why') }));
      if (!r.open || r.first !== '3 variants beside the page' || r.action.words !== 'Open the drafts' || r.action.review !== '3 to review' || r.drawn.filled !== 1) throw new Error(`the run's card at full size: ${j(r)}`);
      if (got.shown.includes(SEEDED.runLook) || got.run || got.comment !== '1' || got.marks.some((id) => /^run:|^t_a$|^t_b$/.test(id)) || got.log) throw new Error(`a run on the page: ${j(got)}`);
      const sw = await host(p)('.nx-card.nx-run.open').evaluate((el) => !!el.querySelector('.nx-undo, .nx-cmp, .nx-show, .tgl, input'));
      if (sw) throw new Error("a run's card has a switch, Undo or Compare");
      await shot(p, 'a-run-at-full-size');
      // "Open the drafts": the board, in place, the first draft selected and its card still the open one
      await host(p)('.nx-card.nx-run.open .nx-btn.fill').click();
      await until(p, () => (window.__slBoard?.nodes() || []).length === 5 && !!window.__slBoard.state.sel, null, 'the board did not come');
      await p.waitForTimeout(900);
      const b = await nx(p, 'board');
      pn = await nx(p, 'panel');
      if (b.sel !== qf || !pn.open || !pn.cards.find((c) => c.id === 'run:t_a')?.open) throw new Error(`after "Open the drafts": ${j({ sel: b.sel, cards: pn.cards.map((c) => [c.id, c.open]) })}`);
      clean(problems, 'problems');
    });

    await step("a new page: its card says its title, the checks' lists are in it, whole, and its action is Open at full size", async () => {
      const { p, problems } = await tab({ space: NEWPAGE });
      await board(p, '/blocks?sl-variants', 2);
      const id = `newpage:${SEEDED_NEWPAGE.thread}`;
      await panelOn(p);
      const f0 = (await nx(p, 'board')).frames.find((x) => x.id === id);
      if (f0.name !== 'a-seeded-new-page' || f0.what !== 'new page' || f0.n !== 1 || f0.tag) throw new Error(`the new page's frame: ${j(f0)}`);
      await select(p, id);
      const r = await nx(p, 'run', SEEDED_NEWPAGE.thread);
      const f = (await nx(p, 'board')).frames.find((x) => x.id === id);
      if (f.tag !== '1New page · a-seeded-new-page' || r.tag !== f.tag) throw new Error(`the new page's frame and its card's tag: ${j({ f, tag: r.tag })}`);
      if (!r.open || r.kind !== 'newpage' || r.first !== SEEDED_NEWPAGE.title || r.action.words !== 'Open at full size' || j(r.action.quiet) !== j(['Discard']) || r.drawn.filled !== 1) throw new Error(`the new page's card: ${j(r)}`);
      if (j(r.lists) !== j(['Not on the page: 1 part of what you gave (8 of 9 are on it): A part that was left out.', '1 link you gave is not a link on the page (1 of 2 are): Our menu: /menu']) || !r.lines.some((l) => /^A draft: drawn on the page it was started from/.test(l)) || !/^Not on the page: 1 part of what you gave/.test(r.grey)) throw new Error(`its lists: ${j(r)}`);
      await host(p)('.nx-card.nx-run.open [data-nx-act="work"]').click();
      const lists = await host(p)('.nx-card.nx-run.open .nx-run-lists .np-ck').evaluateAll((els) => els.map((d) => `${d.querySelector('.np-ck-t').textContent}: ${[...d.querySelectorAll('li')].map((x) => x.textContent).join('; ')}`));
      if (j(lists) !== j(r.lists)) throw new Error(`the lists as drawn: ${j(lists)}`);
      const t = await tools(p);
      if (j(t) !== j(['Save it first: variants of a new page are asked for on its own board, once it is a page', 'Desktop view', 'Compare with what it came from', 'Open at full size', 'Save to the site', 'Delete', 'More'])) throw new Error(`its tools: ${j(t)}`);
      await shot(p, 'a-new-page');
      // "Open at full size" pressed: the draft is stepped into, in this tab (no new one); its run's card is still in the list,
      // speaks for it, and offers nothing to open there
      const tabs = p.context().pages().length;
      await host(p)('.nx-card.nx-run.open .nx-btn.fill').click();
      await p.waitForFunction(() => { const w = window.__slNext.where(); return w.view === 'full' && /new page/.test(w.state || ''); }, null, { timeout: T(20) }).catch(async () => {
        throw new Error(`"Open at full size" did not step into the draft: ${j(await nx(p, 'where'))}`);
      });
      await p.waitForTimeout(600);
      const at = await nx(p, 'run', SEEDED_NEWPAGE.thread);
      if (p.context().pages().length !== tabs || !at || at.first !== SEEDED_NEWPAGE.title || at.action.words || at.action.quiet.length) throw new Error(`at the draft at full size: ${j({ tabs: p.context().pages().length, was: tabs, card: at && { first: at.first, action: at.action } })}`);
      clean(problems, 'problems');
    });

    await step("a block's board: asked from a frame, the look's frame has the request's card, with its number and Save for the developers; no marks on a node; Fit clear of both panels", async () => {
      const { p, problems } = await tab({ space: ASKS });
      await open(p, '/blocks?sl-component=teaser');
      await p.waitForSelector('.sl-bd-node [data-block-name="teaser"]', { timeout: T(15) });
      await p.waitForTimeout(800);
      await p.evaluate(() => {
        window.__slPendLog = [];
        window.__slPending = (l) => window.__slPendLog.push(l);
      });
      await select(p, 'block:teaser');
      await p.locator('.sl-bd-tools [data-t="ask"]').click();
      await host(p)('.nx-ask textarea').fill('Make a new variant with a bolder title');
      await host(p)('.nx-ask textarea').press('Enter');
      await until(p, () => window.__slBoard.nodes().some((n) => n.kind === 'look') && !Object.keys(window.__stardustLive.state.working).length, null, 'the request made no look');
      await p.waitForTimeout(900);
      // the panel slid in; the nodes came at once
      const pend = await p.evaluate(() => {
        const l = window.__slPendLog;
        delete window.__slPending;
        return l;
      });
      if (!(await nx(p, 'panel')).open || !pend.length || pend[0].length !== 1 || pend[0][0].parent !== 'block:teaser') throw new Error(`while the look was made: ${j(pend).slice(0, 300)}`);
      let b = await nx(p, 'board');
      const look = b.frames.find((x) => x.id.startsWith('look:'));
      const tid = look.card;
      if (!tid || look.n !== 1 || look.what !== 'a look' || b.frames[0].what !== 'as it is') throw new Error(`the look's frame: ${j(b.frames)}`);
      // selected: its card is the request's, open, with the one action in words; the frame keeps its toolbar
      await select(p, 'block:teaser');
      await select(p, look.id);
      let pn = await nx(p, 'panel');
      const c = pn.cards.find((x) => x.id === tid);
      b = await nx(p, 'board');
      const f = b.frames.find((x) => x.id === look.id);
      if (!c?.open || c.n !== f.n || f.tag !== `1${look.name}` || c.tag !== f.tag || f.action?.words !== 'Save for the developers') throw new Error(`the look selected: ${j({ c, f })}`);
      const way = await host(p)('.nx-card.open .nx-way-box').evaluate((el) => ({ word: el.querySelector('.nx-way-word').textContent, buttons: [...el.querySelectorAll('.nx-btn')].map((x) => `${x.textContent}${x.classList.contains('fill') ? '*' : ''}`) }));
      const filled = await host(p)('.nx-card.open .nx-btn.fill').count();
      if (j(way) !== j({ word: 'To review', buttons: ['Discard', 'Save for the developers*'] }) || filled !== 1) throw new Error(`the way forward on the look's card: ${j(way)}, ${filled} filled`);
      const t = await tools(p);
      if (!t.includes('Compare with what it came from') || !t.includes('Review') || !t.includes('Save for the developers') || !t.includes('Delete')) throw new Error(`the look's tools: ${t}`);
      // no marks on a node with the panel open
      const marks = await p.evaluate(() => {
        const r = document.getElementById('stardust-host').shadowRoot;
        const nodes = [...document.querySelectorAll('.sl-bd-node')].map((n) => n.getBoundingClientRect());
        const over = (a) => nodes.some((x) => a.right > x.left && a.left < x.right && a.bottom > x.top && a.top < x.bottom);
        return [...r.querySelectorAll('.nx-mark, .nx-pin, .cpn .cp, .selbox, .ckm i, .nx-prog-mark')].map((x) => x.getBoundingClientRect()).filter((x) => x.width && over(x)).length;
      });
      if (marks) throw new Error(`${marks} marks drawn on the board's nodes`);
      await shot(p, 'a-blocks-board');
      // the block's own frame has no card: nothing is open
      await select(p, 'block:teaser');
      pn = await nx(p, 'panel');
      if (pn.cards.some((x) => x.open)) throw new Error(`the block's frame selected: ${j(pn.cards.map((x) => [x.id, x.open]))}`);
      // (next-09c-navigator-block: Properties is no aside of its own any more: it is "Details", a face of the panel. The board's
      // other panel is the navigator, on the left.) The navigator and the conversation, both open: the frames clear of both,
      // not under 18%
      const navWas = await p.locator('.nx-nav:not(.shut)').count();
      if (!navWas) await p.locator('.sl-cv-bar .sl-cv-navtg:not(.sl-cv-proptg)').click();
      await p.locator('.nx-nav:not(.shut)').waitFor({ timeout: T(8) });
      await p.waitForTimeout(500);
      await p.locator('.sl-cv-bar .zoom [data-zoom="fit"]').click();
      await p.waitForTimeout(500);
      const g = await seen(p);
      if (!g.panel || g.props != null || g.under.length || !g.fit || g.pct < 18) throw new Error(`Fit with the navigator and the conversation open: ${j(g)}`);
      // a frame too tall to fit stops Fit at 18%, the tops in view
      await p.evaluate(() => {
        document.querySelector('.sl-bd-node[data-id="block:teaser"] .teaser').style.minHeight = '9000px';
        window.__slBoard.render();
      });
      await p.waitForTimeout(800);
      const tall = await seen(p);
      if (tall.tops.length || !tall.fit || tall.pct !== 18 || tall.under.length) throw new Error(`a frame too tall to fit: ${j(tall)}`);
      if (!navWas) await p.locator('.sl-cv-bar .sl-cv-navtg:not(.sl-cv-proptg)').click();
      clean(problems, 'problems');
    });

    await step('In progress, kept for the tab, asks the site again after a reload, and never says everything is saved before the site answered', async () => {
      const { p, problems } = await tab({ space: ASKS });
      const blockBoard = async () => {
        await open(p, '/blocks?sl-component=teaser');
        await until(p, () => (window.__slBoard?.nodes() || []).some((n) => n.kind === 'look'), null, 'the look made by the step before is not on the board');
        await p.waitForTimeout(800);
      };
      await blockBoard();
      await panelOn(p);
      await p.locator('.sl-cv-bar .nx-seg [data-nx-prog="1"]').click();
      await until(p, () => { const g = window.__slNext.progress(); return g.asked >= 1 && g.unsaved.length === 1; }, null, 'In progress did not list the look');
      const look = (await nx(p, 'progress')).unsaved[0];
      if (look.kind !== 'look') throw new Error(`not saved yet on the block's board: ${j(look)}`);
      // the page loaded again, the site's answer held back: the switch is still on, and the list waits for the answer
      let release = null;
      const gate = new Promise((ok) => {
        release = ok;
      });
      await p.route('**/api/site/progress', async (route) => {
        await gate;
        await route.continue().catch(() => {});
      });
      await blockBoard();
      await panelOn(p);
      const text = () => host(p)('.nx-prog-list').evaluate((el) => el.innerText.replace(/\s+/g, ' ').trim()).catch(() => '');
      const held = { g: await nx(p, 'progress'), list: await text() };
      if (!held.g.on || /everything here is saved/.test(held.list) || !/Reading what is not saved yet…/.test(held.list)) throw new Error(`before the site answered: ${j({ on: held.g.on, asked: held.g.asked, list: held.list })}`);
      release();
      await p.waitForFunction(() => { const g = window.__slNext.progress(); return g.asked >= 1 && g.unsaved.length === 1; }, null, { timeout: T(10) }).catch(async () => {
        throw new Error(`after a reload In progress did not ask the site: ${j({ g: await nx(p, 'progress'), list: await text() })}`);
      });
      await p.waitForTimeout(400);
      const g = await nx(p, 'progress');
      const marks = (await nx(p, 'board')).frames.filter((f) => f.mark).map((f) => `${f.id} ${f.mark}`);
      const list = await text();
      if (g.unsaved[0].on !== look.on || j(marks) !== j([`${look.on} unsaved`]) || /everything here is saved/.test(list) || !/a look/.test(list)) throw new Error(`after the reload and the answer: ${j({ unsaved: g.unsaved, marks, list })}`);
      await p.unroute('**/api/site/progress');
      clean(problems, 'problems');
    });

    await step('In progress: the list is what is not saved, the marked frames are the list, saving moves a row to the top of Recent, nothing is faded', async () => {
      const { p, problems } = await tab({ space: PROG });
      await open(p, '/blocks');
      await until(p, () => typeof window.__slShown === 'function' && window.__slShown().length > 0, null, 'the page did not draw its changes');
      await p.waitForTimeout(600);
      await panelOn(p);
      // at full size the switch stands in the panel's head, in the subtitle's place; the chip holds no switch (it keeps its
      // room for the address and the state)
      const sw = await host(p)('.nx-panel-head .nx-seg button').evaluateAll((bs) => bs.map((x) => `${x.textContent}${x.classList.contains('on') ? '*' : ''}`));
      const head = await host(p)('.nx-panel-head').evaluate((el) => ({ sub: el.querySelector('.nx-panel-sub').getClientRects().length, chip: el.getRootNode().querySelectorAll('.nx-where .nx-seg').length }));
      if (j(sw) !== j(['Everything*', 'In progress']) || head.sub || head.chip) throw new Error(`the switch at full size: ${j({ sw, head })}`);
      await host(p)('.nx-panel-head .nx-seg [data-nx-prog="1"]').click();
      await until(p, () => { const g = window.__slNext.progress(); return g.on && g.asked === 1 && g.unsaved.length === 5; }, null, 'In progress did not list five things');
      await p.waitForTimeout(700);
      let g = await nx(p, 'progress');
      const kinds = (l) => l.map((r) => `${r.kind} ${r.on}`).sort();
      const wantUnsaved = [`change page:/blocks`, `page newpage:${SEEDED_NEWPAGE.thread}`, `variant ${qf}`, `variant ${bold}`, `variant variant:/blocks/variants/set-aaaaa1/wide-only`].sort();
      if (j(kinds(g.unsaved)) !== j(wantUnsaved)) throw new Error(`not saved yet: ${j(g.unsaved)}`);
      if (g.saved.length !== 2 || g.saved[0].kind !== 'variant' || g.saved[0].on !== `variant:${SEEDED.short}` || g.saved[0].where !== 'the site' || g.saved[1].kind !== 'change' || g.saved[1].title !== 'The first version') throw new Error(`saved lately: ${j(g.saved)}`);
      let pn = await nx(p, 'panel');
      const list = await host(p)('.nx-prog-list').evaluate((el) => ({ heads: [...el.querySelectorAll('.nx-prog-h')].map((x) => x.textContent), rows: el.querySelectorAll('.nx-prog-row').length, cards: getComputedStyle(el.parentNode.querySelector('.nx-panel-list')).display, note: el.querySelector('.nx-prog-note')?.textContent || '' }));
      if (pn.sub !== 'In progress' || j(list.heads) !== j(['Not saved yet', 'Recent']) || list.rows !== 7 || list.cards !== 'none' || (g.partial === 'no memory') !== (list.note === 'This page and this board only.')) throw new Error(`the list in the panel: ${j({ sub: pn.sub, list, partial: g.partial })}`);
      // at full size the part wears it: a soft band and its chip, never an outline
      let marks = await host(p)('.nx-prog-mark').evaluateAll((els) => els.map((el) => ({ cls: el.className.replace('nx-prog-mark', '').trim(), chip: el.textContent, border: getComputedStyle(el).borderTopWidth, outline: getComputedStyle(el).outlineStyle })));
      if (marks.length !== 1 || !/^unsaved/.test(marks[0].cls) || marks[0].chip !== 'Page · not saved yet' || marks[0].border !== '0px' || marks[0].outline !== 'none') throw new Error(`the part's band: ${j(marks)}`);
      await shot(p, 'in-progress-at-full-size');
      // a version saved: the change's row leaves "Not saved yet"; the version is the first of "Recent"
      await host(p)('.nx-bar [data-n="versions"]').click();
      await host(p)('.menu [data-vs="new"]').click();
      await until(p, () => { const x = window.__slNext.progress(); return x.unsaved.length === 4 && x.saved.length === 3; }, null, 'saving a version did not move the row');
      await p.keyboard.press('Escape');
      g = await nx(p, 'progress');
      if (g.unsaved.some((r) => r.kind === 'change') || g.saved[0].kind !== 'change' || g.saved[0].where !== 'a version' || !g.saved[0].version || g.saved[0].title === 'The first version' || !/^saved today$/.test(g.rows.saved[0].count)) throw new Error(`after the save: ${j(g)}`);
      marks = await host(p)('.nx-prog-mark').evaluateAll((els) => els.map((el) => `${el.className.replace('nx-prog-mark', '').trim()}|${el.textContent}`));
      if (marks.length !== 1 || !/^saved\b[^|]*\|Page · saved today$/.test(marks[0])) throw new Error(`the part's band after the save: ${j(marks)}`);
      await until(p, () => window.__slNext.progress().asked >= 2, null, 'the site was not asked again after the save');
      // on the board: the marked frames are the list's rows; nothing is faded; Fit frames what is highlighted
      await p.keyboard.press('b');
      await until(p, () => (window.__slBoard?.nodes() || []).length === 6, null, 'the board did not come');
      await p.waitForTimeout(1500);
      g = await nx(p, 'progress');
      const b = await nx(p, 'board');
      const marked = Object.fromEntries(b.frames.filter((x) => x.mark).map((x) => [x.id, x.mark]));
      const rows = new Map([...g.saved.map((r) => [r.on, 'saved']), ...g.unsaved.map((r) => [r.on, 'unsaved'])]);
      const want = Object.fromEntries(b.frames.filter((x) => rows.has(x.id)).map((x) => [x.id, rows.get(x.id)]));
      if (j(marked) !== j(want) || Object.keys(marked).length !== 6 || marked['page:/blocks'] !== 'saved' || marked[`variant:${SEEDED.short}`] !== 'saved' || marked[qf] !== 'unsaved') throw new Error(`the marked frames against the list: ${j(marked)} against ${j(want)}`);
      const drawn = await p.evaluate(() => [...document.querySelectorAll('.sl-bd-node')].map((n) => ({ id: n.dataset.id, opacity: getComputedStyle(n).opacity, filter: getComputedStyle(n).filter, box: getComputedStyle(n.querySelector('.box')).opacity, band: getComputedStyle(n.querySelector('.sl-bd-lbl')).backgroundColor, ink: getComputedStyle(n.querySelector('.sl-bd-lbl')).color, age: n.querySelector('.sl-nx-age')?.textContent || '', outline: getComputedStyle(n.querySelector('.box')).outlineStyle })));
      const faded = drawn.filter((x) => x.opacity !== '1' || x.filter !== 'none' || x.box !== '1' || x.outline !== 'none');
      const short = drawn.find((x) => x.id === `variant:${SEEDED.short}`);
      const draft = drawn.find((x) => x.id === qf);
      if (faded.length || short.band !== 'rgb(228, 233, 255)' || short.ink !== 'rgb(43, 69, 198)' || short.age !== shortAge() || draft.band !== 'rgb(227, 230, 239)' || draft.ink !== 'rgb(79, 86, 117)') throw new Error(`the bands: ${j({ faded, short, draft })}`);
      const bar = await p.locator('.sl-cv-bar .nx-seg button').evaluateAll((bs) => bs.map((x) => `${x.textContent}${x.classList.contains('on') ? '*' : ''}`));
      if (j(bar) !== j(['Everything', 'In progress*'])) throw new Error(`the switch in the top bar: ${j(bar)}`);
      await shot(p, 'in-progress-on-a-board');
      // a row pressed selects its frame
      await host(p)('.nx-prog-list .nx-prog-row').first().click();
      await p.waitForTimeout(300);
      const sel = (await nx(p, 'board')).sel;
      if (!sel || sel !== g.unsaved[0].on) throw new Error(`a row pressed selected ${sel}, its thing is ${g.unsaved[0].on}`);
      // off: no frame is marked, the cards are back
      await p.locator('.sl-cv-bar .nx-seg [data-nx-prog="0"]').click();
      await p.waitForTimeout(400);
      const off = await nx(p, 'board');
      pn = await nx(p, 'panel');
      const bands = await p.evaluate(() => document.querySelectorAll('.sl-bd-node.sl-nx-unsaved, .sl-bd-node.sl-nx-saved, .sl-bd-node.sl-nx-review').length);
      if (off.frames.some((x) => x.mark) || bands || pn.sub !== 'Changes' || await host(p)('.nx-prog-list').count()) throw new Error(`the switch off: ${j({ marks: off.frames.map((x) => x.mark), bands, sub: pn.sub })}`);
      // a run that still goes where the engine runs, started before this page was loaded: its card says so, and offers nothing
      const far = await nx(p, 'run', 't_going');
      await host(p)('.nx-card.nx-run').last().click();
      await p.waitForTimeout(300);
      const farText = await host(p)('.nx-card.nx-run.open').innerText();
      if (!far?.going || far.live || far.action.words || !/^.*Still being made\. It was started before this page was loaded/s.test(farText) || /Worked/.test(farText) || await host(p)('.nx-card.nx-run.open .nx-btn').count()) throw new Error(`a run still going on the server: ${j({ far, farText })}`);
      // a button of a frame's card pressed: Discard takes the draft off the board, as the frame's Delete does
      const wide = 'variant:/blocks/variants/set-aaaaa1/wide-only';
      await select(p, wide);
      const before = await nx(p, 'run', 't_a');
      if (!before.open || j(before.action.quiet) !== j(['Discard'])) throw new Error(`the draft's card before Discard: ${j(before.action)}`);
      await host(p)('.nx-card.nx-run.open [data-nx-act="del"]').click();
      await until(p, (id) => !window.__slBoard.nodes().some((n) => n.id === id), wide, 'Discard did not take the draft off the board');
      await p.waitForTimeout(300);
      const gone = await nx(p, 'run', 't_a');
      const said = await host(p)('.toast').first().textContent().catch(() => '');
      if (gone.frames.some((x) => x.id === wide) || gone.frames.length !== 2 || !/^Wide only is off the board\./.test(said)) throw new Error(`after Discard: ${j({ frames: gone.frames, said })}`);
      clean(problems, 'problems');
    });

    await step('with the switch off the boards are today\'s: the run panel, the More menu\'s row, the toasts; and a phone keeps today\'s interface', async () => {
      const { p, problems } = await tab({ ui: null, space: PAGES });
      await board(p, '/blocks?sl-variants', 5);
      await select(p, qf);
      const got = await p.evaluate(() => ({ next: 'window.__slNext' in window && !!window.__slNext, run: !!document.querySelector('.sl-cv-props.sl-pg-panel .sl-pv-log li'), button: document.querySelector('.sl-cv-bar .sl-cv-proptg')?.getClientRects().length || 0, label: document.querySelector('.sl-bd-node.sel .sl-bd-lbl').textContent, what: document.querySelectorAll('.sl-nx-what, .sl-nx-n, .sl-nx-tag, .nx-seg').length, panel: !!document.getElementById('stardust-host').shadowRoot.querySelector('.nx-panel, .nx-run') }));
      if (got.next || !got.run || !got.button || got.label !== 'Quote first' || got.what || got.panel) throw new Error(`today's board: ${j(got)}`);
      await p.locator('.sl-bd-tools [data-t="more"]').click();
      const rows = await p.locator('.sl-bd-menu button').evaluateAll((bs) => bs.map((x) => x.dataset.m));
      if (!rows.includes('why')) throw new Error(`today's More menu: ${rows}`);
      await p.locator('.sl-bd-menu [data-m="why"]').click();
      if (!(await p.locator('.sl-pv-why').count())) throw new Error('"Why this variant" did not open its window');
      await p.locator('.sl-pv-why button').first().click();
      const shut = () => p.evaluate(() => document.querySelector('.sl-cv-props.sl-pg-panel').classList.contains('shut'));
      const was = await shut();
      await p.keyboard.press('l');
      await p.waitForTimeout(200);
      if ((await shut()) === was) throw new Error('the key L did not open or close the run panel');
      // a second request while something is made is turned away in a toast, as today
      await p.evaluate(async () => {
        window.__slNpTry('start');
        await window.__slActOrAsk.act({ output: 'variants', text: 'One more' });
      });
      const toast = await p.locator('#stardust-host .toast').first().textContent({ timeout: T(3) }).catch(() => '');
      await p.evaluate(() => window.__slNpTry('end'));
      if (toast !== 'Variants are being made: wait for them, or stop them.') throw new Error(`today's toast for a second request: ${j(toast)}`);
      clean(problems, 'problems with the switch off');
      // a phone, with the switch asked for: today's interface, today's board
      const ph = await tab({ space: PAGES, width: 480, height: 900 });
      await open(ph.p, '/blocks?sl-variants');
      await ph.p.waitForFunction(() => (window.__slBoard?.nodes() || []).length === 5, null, { timeout: T(20) });
      const small = await ph.p.evaluate(() => ({ ui: window.__stardustLive.ui, next: !!window.__slNext, what: document.querySelectorAll('.sl-nx-what, .nx-seg').length, run: !!document.querySelector('.sl-cv-props.sl-pg-panel') }));
      if (small.ui !== 'now' || small.next || small.what || !small.run) throw new Error(`a phone: ${j(small)}`);
      clean(ph.problems, 'problems on a phone');
    });
  } finally {
    for (const ctx of made) await ctx.close().catch(() => {});
    await api.stop();
  }
}
