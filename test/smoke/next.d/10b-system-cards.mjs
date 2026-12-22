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
// A request on the design system is a card (docs/NEXT.md, "next-10b-system-cards"). The steps need a draft's board with frames
// that draw the draft, so this file brings a server of its own, on the tenth port after next.mjs's. The draft is made through
// the server's own routes: started from nothing, then given, by hand, one colour to click (color.brand, white), a rule that
// draws the quote's words in that colour on a red ground, and two page types whose examples are the smoke's own pages
// (/blocks, which has the quote, and /demo). The design routes are for an Edge Delivery site: this page is served here, so
// it says its address is one's (window.__SL_PAGE_URL, as the site's steps do). The fake model answers a request on the system with a
// new value for the draft's first colour (server.mjs: the red of the quote's ground, so the quote's words can no longer be
// read: something to look at), and a request to put that right with white again.
import path from 'node:path';
import { startApi } from '../harness.mjs';

const EDS = 'https://main--smoke--owner.aem.page/blocks';
const QUOTE = '.quote p { color: var(--color-brand); background: #c8102e; }';

export default async function systemCards({ browser, step, before, watch, up, API, OUT, T }) {
  const port = Number(new URL(API).port) + 10;
  const MINE = `http://127.0.0.1:${port}`;
  const j = (x) => JSON.stringify(x);
  const api = await startApi({ port, env: { SL_ON: 'next' } });
  const made = [];
  const post = async (route, body) => {
    const r = await fetch(`${MINE}/api/${route}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ url: EDS, ...body }) });
    const got = await r.json().catch(() => null);
    if (!r.ok) throw new Error(`${route} answered ${r.status}: ${j(got)}`);
    return got;
  };
  // a draft with a colour to click, a rule that draws with it, and two page types
  const draft = async (name, first = []) => {
    const d = await post('design/draft/new', { name, empty: true });
    const id = d.draft.id;
    await post('design/draft/change', { id, note: 'what the smoke starts from', changes: [...first, { token: 'color.brand', value: '#ffffff', type: 'color' }, { css: 'styles/styles.css', text: QUOTE }, { pageTypes: [{ name: 'Blocks', example: '/blocks', blocks: ['teaser', 'quote'] }, { name: 'Demo', example: '/demo' }] }] });
    return id;
  };
  // a window of its own: the switch as asked (null: today's interface), a theme; its design routes get the site's address
  const tab = async ({ ui = 'next', theme = 'dark', width = 1440, height = 900 } = {}) => {
    const ctx = await browser.newContext({ viewport: { width, height } });
    made.push(ctx);
    await before(ctx, ui ? { __SL_API: MINE, __SL_UI: ui } : { __SL_API: MINE });
    // (the page is served here: for the server it is a page of the made-up Edge Delivery site, as the site's steps do it)
    await ctx.addInitScript(([th, origin]) => {
      try {
        localStorage.setItem('sl:theme', th);
      } catch {}
      if (window === window.top) window.__SL_PAGE_URL = `${origin}${location.pathname}`;
    }, [theme, new URL(EDS).origin]);
    const p = await ctx.newPage();
    const problems = watch(p, MINE);
    const sent = [];
    await p.route(`${MINE}/api/design/**`, (rt) => {
      const raw = rt.request().postData() || '{}';
      const body = JSON.parse(raw);
      sent.push({ route: new URL(rt.request().url()).pathname.slice(5), body, raw });
      return rt.continue();
    });
    return { p, problems, sent };
  };
  const clean = (problems, what) => {
    const real = problems.filter((x) => !/no usage data key/.test(x));
    problems.length = 0;
    if (real.length) throw new Error(`${what}: ${real.join('; ')}`);
  };
  const shot = (p, name) => p.screenshot({ path: path.join(OUT, `10b-${name}.png`) }).catch(() => {});
  const host = (p) => (s) => p.locator(`#stardust-host ${s}`);
  const sys = (p) => p.evaluate(() => window.__slNext.system());
  const panel = (p) => p.evaluate(() => window.__slNext.panel());
  const until = (p, fn, arg, what) => p.waitForFunction(fn, arg, { timeout: T(30) }).catch(async () => {
    throw new Error(`${what}: ${j(await sys(p).catch(() => null)).slice(0, 900)}`);
  });
  // the draft's board, its two frames drawn and measured, its foundations read
  const board = async (p, id) => {
    await p.goto(`${MINE}/blocks?sl-system=${id}`);
    await p.addScriptTag({ url: `${MINE}/capture.js` });
    await p.addScriptTag({ url: `${MINE}/overlay.js` });
    await up(p);
    await p.waitForFunction(() => {
      const s = window.__slSystem?.state;
      return !!s && s.nodes.filter((n) => n.kind === 'ptype').length === 2 && /^(live|still|-)+$/.test(s.frames) && (s.frames.match(/live|still/g) || []).length === 2 && s.here.includes('Blocks|quote') && !!window.__slSystem.foundation?.colours?.length;
    }, null, { timeout: T(40) }).catch(async () => {
      throw new Error(`the draft's board did not come: ${j(await p.evaluate(() => ({ state: window.__slSystem?.state, fd: !!window.__slSystem?.foundation })).catch(() => null)).slice(0, 700)}`);
    });
    await p.waitForTimeout(600);
  };
  // every toast drawn from now on
  const toasts = async (p) => {
    await p.evaluate(() => {
      window.__smokeToasts = [];
      const w = document.getElementById('stardust-host').shadowRoot.querySelector('.toastwrap');
      new MutationObserver(() => {
        const t = w.textContent.trim();
        if (t) window.__smokeToasts.push(t);
      }).observe(w, { childList: true, subtree: true });
    });
    return () => p.evaluate(() => window.__smokeToasts);
  };
  // the draft's CSS as a frame holds it: the colour's value there
  const brand = (p) => p.evaluate(() => {
    const fr = document.querySelector('.sl-bd-node[data-node^="ptype:"] iframe');
    return (/--color-brand:\s*([^;]+);/.exec(fr?.contentDocument?.getElementById('sl-draft-css')?.textContent || '') || [])[1] || '';
  });
  // a click on the first colour of the foundations: the ask comes to it
  const pick = async (p) => {
    await p.locator('.sl-fd [data-fd="colours:0"]').click();
    await p.waitForFunction(() => window.__slNext.ask().at === 'part' && !!window.__slNext.system().picked, null, { timeout: T(5) });
  };
  // a click on the colour of a token, wherever the foundations list it
  const pickAt = async (p, token) => {
    const i = await p.evaluate((t) => (window.__slSystem.foundation?.colours || []).findIndex((c) => c.path === t), token);
    if (i < 0) throw new Error(`the foundations have no colour ${token}`);
    await p.locator(`.sl-fd [data-fd="colours:${i}"]`).click();
    await p.waitForFunction((t) => window.__slNext.ask().at === 'part' && window.__slNext.system().picked?.path === t, token, { timeout: T(5) });
  };
  // the draft as the server holds it: its version, its versions' notes (newest first), a token's value in its CSS
  const kept = async (id) => {
    const d = await post('design/draft', { id });
    const css = (name) => (new RegExp(`--${name}:\\s*([^;]+);`).exec(d.cssText || '') || [])[1] || '';
    return { version: d.draft.version, notes: d.versions.map((v) => v.note), css };
  };
  const said = (p) => p.evaluate(() => window.__slNext.line().said);
  const openCard = async (p, n) => {
    if (!(await panel(p)).open) await host(p)('.nx-bar [data-n="changes"]').click();
    await host(p)('.nx-panel.open').waitFor({ timeout: T(5) });
    const cid = await p.evaluate((k) => window.__slNext.system().cards.find((c) => c.n === k)?.id, n);
    if (!cid) throw new Error(`no card for version ${n}`);
    if (!(await p.evaluate((x) => window.__slNext.system().cards.find((c) => c.id === x).open, cid))) {
      await p.evaluate((x) => {
        const el = [...document.getElementById('stardust-host').shadowRoot.querySelectorAll('.nx-card.nx-sys')].find((c) => c._tid === x);
        el.click();
      }, cid);
    }
    await p.waitForFunction((x) => window.__slNext.system().cards.find((c) => c.id === x)?.open, cid, { timeout: T(5) });
    return (await panel(p)).cards.find((c) => c.id === cid);
  };
  const say = async (p, words) => {
    await host(p)('.nx-ask[data-at="part"] textarea').fill(words);
    await p.keyboard.press('Enter');
  };
  const done = (p, k, what) => until(p, (n) => {
    const s = window.__slNext.system();
    return !s.busy && s.cards.length === n;
  }, k, what);
  const card = async (p, at = -1) => (await panel(p)).cards.filter((c) => c.kind === 'system').at(at);

  try {
    const id = await draft('A deeper red');
    const t = await tab();
    const { p, problems, sent } = t;

    await step('a request at a colour of the foundations is a card: no toast, the value before and after, how far it reaches, the state', async () => {
      await board(p, id);
      const s0 = await sys(p);
      // (the draft was given its colour by hand: that is a card too, and the one change the state counts)
      if (s0.cards.length !== 1 || s0.cards[0].kind !== 'hand' || s0.state !== 'Draft of the system · 1 change' || (await panel(p)).open) throw new Error(`before the request: ${j({ cards: s0.cards.map((c) => c.kind), state: s0.state })}`);
      if (await p.locator('.sl-fd .last').count()) throw new Error('"The last change" is drawn on the system\'s card');
      const seen = await toasts(p);
      await pick(p);
      // (the ask is put under the item by the loop that follows elements, at the next frame)
      await p.waitForFunction(() => {
        const ask = document.getElementById('stardust-host').shadowRoot.querySelector('.nx-ask[data-at="part"]')?.getBoundingClientRect();
        const it = document.querySelector('.sl-fd [data-fd="colours:0"]')?.getBoundingClientRect();
        return !!ask && !!it && Math.abs(ask.top - it.bottom - 10) <= 2 && !!document.getElementById('stardust-host').shadowRoot.querySelector('.nx-ask[data-at="part"] .nx-sys-far');
      }, null, { timeout: T(5) }).catch(() => {});
      const at = await p.evaluate(() => {
        const r = document.getElementById('stardust-host').shadowRoot;
        const ask = r.querySelector('.nx-ask[data-at="part"]');
        const it = document.querySelector('.sl-fd [data-fd="colours:0"]').getBoundingClientRect();
        const a = ask.getBoundingClientRect();
        const far = ask.querySelector('.nx-sys-far');
        const shown = (el) => !!el && getComputedStyle(el).display !== 'none';
        return { words: window.__slNext.ask().words, n: window.__slNext.ask().n, under: Math.round(a.top - it.bottom), left: Math.round(a.left - it.left), far: far?.dataset.tip, attach: shown(ask.querySelector('.nx-at')), field: !!document.querySelector('.sl-fd .ed'), picked: window.__slNext.system().picked };
      });
      if (at.words !== 'Describe a change…' || at.n !== 1 || at.far !== 'The change reaches the whole site' || at.attach || at.field || at.picked.path !== 'color.brand' || at.picked.group !== 'colours' || Math.abs(at.under - 10) > 2 || Math.abs(at.left) > 2) throw new Error(`the ask at a colour: ${j(at)}`);
      // (the ask above the toolbar has left by then: one ask)
      await p.waitForTimeout(350);
      if (await host(p)('.nx-ask, .nx-ask-gone').count() !== 1) throw new Error('two asks on screen');
      await shot(p, '1-ask-at-a-colour');
      // Escape lets the item go; a click selects it again
      await p.keyboard.press('Escape');
      await p.waitForFunction(() => !window.__slNext.system().picked && window.__slNext.ask().at === 'bar', null, { timeout: T(5) });
      await pick(p);
      await say(p, 'a deeper red');
      await until(p, () => window.__slNext.system().cards.some((c) => c.live), null, 'the card was not made at once, with its work live');
      await done(p, 2, 'the request did not end as a second card');
      await until(p, () => {
        const c = window.__slNext.system().cards.at(-1);
        return !!c.look && !c.look.waiting && c.look.n === 1;
      }, null, 'what the change made worse was not found');
      const s = await sys(p);
      const c = s.cards.at(-1);
      const pn = await panel(p);
      const drawn = await card(p);
      if ((await seen()).length) throw new Error(`a toast was drawn: ${j(await seen())}`);
      if (!pn.open || !pn.shown || pn.title !== 'Design system' || pn.cards.length !== 2 || pn.cards.at(-1).id !== c.id || !drawn.open) throw new Error(`the panel: ${j({ open: pn.open, title: pn.title, cards: pn.cards.map((x) => [x.id, x.open]) })}`);
      if (c.kind !== 'request' || c.n !== 3 || c.num !== 2 || c.tag !== 'brand' || j(c.values) !== j(['brand #ffffff → #c8102e']) || j(drawn.values) !== j(c.values) || drawn.tag !== '2brand') throw new Error(`the card's values: ${j({ c, drawn })}`);
      // how far: the page type whose example has the quote, of the two; pages are never said here (the site's map is not whole)
      if (j(c.reach.types) !== j(['Blocks']) || c.reach.whole || c.line !== 'Reaches 1 of 2 page types · 1 needs a look' || drawn.reach !== c.line || /updated|changed \d+ pages/i.test(c.text)) throw new Error(`how far it reaches: ${j({ reach: c.reach, line: c.line, drawn: drawn.reach })}`);
      if (j(drawn.requests) !== j(['a deeper red']) || !/^A deeper red\. On Blocks, the quote block: "A quote\." reads at 1\.0:1/.test(drawn.grey) || !/^Worked for \d+s · \d steps$/.test(drawn.work)) throw new Error(`the card's words: ${j(drawn)}`);
      if (drawn.buttons.map((b) => `${b.words}${b.filled ? '*' : ''}`).join('|') !== 'Undo|Leave it|Fix it*') throw new Error(`the card's buttons: ${j(drawn.buttons)}`);
      if (!/^Draft of the system · 2 changes( · \d+ to look at)?$/.test(s.state) || s.mark !== '2brand' || (await p.evaluate(() => window.__slNext.ask().words)) !== 'Ask for another change to brand…') throw new Error(`the state, the item's tag, the ask's words: ${j({ state: s.state, mark: s.mark })}`);
      // the measure names its request by its version and says what the ask was at; the reach travels with it
      const asks = sent.filter((x) => x.route === 'design/draft/ask');
      const first = asks.find((x) => !x.body.checked);
      const measures = asks.filter((x) => x.body.checked);
      if (!first || first.body.on?.path !== 'color.brand' || first.body.on.name !== 'brand' || !measures.length || measures.some((x) => x.body.n !== 3 || x.body.on?.path !== 'color.brand' || !x.body.checked.reach || !Array.isArray(x.body.checked.by))) throw new Error(`what was sent: ${j(asks.map((x) => ({ on: x.body.on, n: x.body.n, round: x.body.round, reach: x.body.checked?.reach })))}`);
      if (j(measures.at(-1).body.checked.reach) !== j({ types: ['Blocks'], blocks: [], notDrawn: 0, pages: 1 })) throw new Error(`the reach sent: ${j(measures.at(-1).body.checked.reach)}`);
      // the numbers stay word for word under the folded work; today's hook reads the newest say
      await host(p)('.nx-card.nx-sys.open [data-nx-sys="work"]').click();
      const opened = await card(p);
      const last = await p.evaluate(() => window.__slSystem.last);
      if (!opened.steps.some((x) => /^The site's stylesheets could not be read here/.test(x)) || !opened.steps.some((x) => /^\d+ elements? looks? different on the \d+ pages and blocks drawn here/.test(x)) || !opened.steps.includes('Written: the token color.brand is #c8102e')) throw new Error(`the work, opened: ${j(opened.steps)}`);
      if (last?.text !== 'a deeper red' || !/elements? looks? different/.test(last.drawn) || (await brand(p)) !== '#c8102e') throw new Error(`today's hook, the frames: ${j({ last, brand: await brand(p) })}`);
      await shot(p, '2-card');
      clean(problems, 'problems');
    });

    await step('after a reload the cards are there, built from what is kept; Command-Z brings the value back as one more version, Shift-Command-Z puts it back', async () => {
      await board(p, id);
      await until(p, () => window.__slNext.system().cards.length === 2 && window.__slNext.system().steps === 2, null, 'the cards did not come back');
      let s = await sys(p);
      const c = s.cards.at(-1);
      if (c.kind !== 'request' || j(c.values) !== j(['brand #ffffff → #c8102e']) || c.line.indexOf('Reaches 1 of 2 page types') !== 0 || !c.held || s.version !== 3 || !/^Draft of the system · 2 changes/.test(s.state)) throw new Error(`after the reload: ${j({ c, version: s.version, state: s.state })}`);
      // (the panel is as it was before the reload: open; its cards are listed, the request's last)
      const pn = await panel(p);
      if (!pn.open || pn.cards.map((x) => x.kind).join() !== 'system,system' || pn.cards.at(-1).line !== 'brand #ffffff → #c8102e' || pn.cards[0].count !== 'by hand') throw new Error(`the list after the reload: ${j(pn.cards)}`);
      await p.keyboard.press('Meta+z');
      await until(p, () => window.__slNext.system().version === 4 && !window.__slNext.system().busy, null, 'Command-Z made no version');
      s = await sys(p);
      if (s.cards.at(-1).held || (await brand(p)) !== '#ffffff' || !/^Draft of the system · 1 change( · \d+ to look at)?$/.test(s.state) || s.cards.length !== 2 || !/^Taken back: brand #ffffff → #c8102e/.test((await p.evaluate(() => window.__slNext.line().said)).replace(/^↶ /, ''))) throw new Error(`taken back: ${j({ held: s.cards.at(-1).held, brand: await brand(p), state: s.state, said: await p.evaluate(() => window.__slNext.line().said) })}`);
      const off = await card(p);
      if (!off.open || !/This change is off the draft\./.test(off.grey) || off.buttons.map((b) => b.words).join('|') !== 'Redo') throw new Error(`the card of a change taken back: ${j(off)}`);
      // (what there is to look at follows once the frames are measured again: the quote reads again)
      await until(p, () => window.__slNext.system().state === 'Draft of the system · 1 change', null, 'the state did not follow the measure after the change was taken back');
      await shot(p, '3-taken-back');
      await p.keyboard.press('Shift+Meta+z');
      await until(p, () => window.__slNext.system().version === 5 && !window.__slNext.system().busy, null, 'Shift-Command-Z made no version');
      s = await sys(p);
      if (!s.cards.at(-1).held || (await brand(p)) !== '#c8102e' || !/^Draft of the system · 2 changes/.test(s.state) || s.cards.length !== 2) throw new Error(`put back: ${j({ held: s.cards.at(-1).held, brand: await brand(p), state: s.state })}`);
      // nothing was deleted: the draft's versions are all there, two of them brought back
      const kept = await post('design/draft', { id });
      if (kept.versions.map((v) => v.note).slice(0, 2).join('|') !== 'version 3 brought back|version 2 brought back') throw new Error(`the versions: ${j(kept.versions.map((v) => v.note))}`);
      clean(problems, 'problems');
    });

    await step('a value alone typed at an item is set at once: its card says "By hand."; the card\'s Undo brings the version before back', async () => {
      const seen = await toasts(p);
      await pick(p);
      await say(p, '#d0102f');
      await done(p, 3, 'the value set by hand is no card');
      await until(p, () => !!window.__slNext.system().cards.at(-1).reach, null, 'the hand\'s change was not measured');
      const s = await sys(p);
      const c = s.cards.at(-1);
      const drawn = await card(p);
      if (c.kind !== 'hand' || j(c.values) !== j(['brand #c8102e → #d0102f']) || !/^By hand\./.test(drawn.grey) || drawn.requests.length || (await brand(p)) !== '#d0102f' || (await seen()).length) throw new Error(`by hand: ${j({ c, drawn, toasts: await seen() })}`);
      const change = sent.filter((x) => x.route === 'design/draft/change').at(-1);
      const measure = sent.filter((x) => x.route === 'design/draft/ask' && x.body.checked).at(-1);
      if (change.body.on?.path !== 'color.brand' || measure.body.n !== c.n || measure.body.round !== 2) throw new Error(`what the hand sent: ${j({ on: change.body.on, n: measure.body.n, round: measure.body.round })}`);
      await shot(p, '4-by-hand');
      await host(p)('.nx-card.nx-sys.open [data-nx-sys="undo"]').click();
      await until(p, (n) => window.__slNext.system().version === n && !window.__slNext.system().busy, s.version + 1, 'the card\'s Undo made no version');
      const after = await sys(p);
      if (after.cards.at(-1).held || (await brand(p)) !== '#c8102e' || !after.cards.at(-2).held) throw new Error(`the card's Undo: ${j({ held: after.cards.map((x) => x.held), brand: await brand(p) })}`);
      clean(problems, 'problems');
    });

    await step('what a change made worse: "Fix it" sends it as the card\'s next request; "Leave it" puts the offer away; a question and a failure are cards of the tab', async () => {
      // (white again by hand, so that the next request has something to make worse)
      await pick(p);
      await say(p, '#ffffff');
      await done(p, 4, 'white again');
      await until(p, () => !!window.__slNext.system().cards.at(-1).reach, null, 'white again was not measured');
      await pick(p);
      await say(p, 'a deeper red');
      await done(p, 5, 'the second request is no card');
      await until(p, () => {
        const c = window.__slNext.system().cards.at(-1);
        return !!c.look && !c.look.waiting && c.look.n === 1;
      }, null, 'the second request found nothing to look at');
      // Leave it: the offer goes, the count stays; it stays away after a reload, in this tab
      await host(p)('.nx-card.nx-sys.open [data-nx-sys="leave"]').click();
      let drawn = await card(p);
      if (drawn.buttons.map((b) => b.words).join('|') !== 'Undo' || !/1 needs a look$/.test(drawn.reach)) throw new Error(`after Leave it: ${j(drawn)}`);
      await board(p, id);
      await until(p, () => {
        const c = window.__slNext.system().cards.at(-1);
        return !!c.look && !c.look.waiting && c.look.n === 1;
      }, null, 'what needs a look did not come back with the frames measured again');
      drawn = await openCard(p, (await sys(p)).cards.at(-1).n);
      if (!(await sys(p)).cards.at(-1).look.left || drawn.buttons.map((b) => b.words).join('|') !== 'Undo') throw new Error(`"Leave it" did not stay away after a reload: ${j(drawn.buttons)}`);
      // (the offer brought back by hand, for the next check: what "Leave it" wrote is taken out of what the tab kept)
      await p.evaluate(() => {
        const k = Object.keys(sessionStorage).find((x) => x.startsWith('sl:nx-sys-tab:'));
        const v = JSON.parse(sessionStorage.getItem(k));
        v.look.left = false;
        sessionStorage.setItem(k, JSON.stringify(v));
      });
      await board(p, id);
      await until(p, () => {
        const c = window.__slNext.system().cards.at(-1);
        return !!c.look && !c.look.waiting && c.look.n === 1 && !c.look.left;
      }, null, 'the offer did not come back with the frames measured again');
      const before = await sys(p);
      const mine = before.cards.at(-1);
      await openCard(p, mine.n);
      await host(p)('.nx-card.nx-sys.open [data-nx-sys="fix"]').click();
      await until(p, (n) => {
        const s = window.__slNext.system();
        return !s.busy && s.version > n && s.cards.at(-1).requests === 2 && !!s.cards.at(-1).reach;
      }, before.version, '"Fix it" did not end');
      const s = await sys(p);
      const c = s.cards.at(-1);
      drawn = await card(p);
      if (s.cards.length !== 5 || c.id !== mine.id || j(c.values) !== j(['brand #ffffff, as it was']) || drawn.requests.length !== 2 || !/^Put right what this change made worse: on Blocks, the quote block: "A quote\." reads at 1\.0:1/.test(drawn.requests[1]) || (c.look && c.look.n) || (await brand(p)) !== '#ffffff') throw new Error(`after "Fix it": ${j({ c, drawn })}`);
      const fix = sent.filter((x) => x.route === 'design/draft/ask' && !x.body.checked).at(-1);
      if (fix.body.on?.path !== 'color.brand' || !/^Put right/.test(fix.body.text)) throw new Error(`what "Fix it" sent: ${j(fix.body)}`);
      await shot(p, '5-fixed');
      // a question: Stardust's words and "Nothing is changed.", a card of this tab, there after a reload
      await pick(p);
      await say(p, 'which red do you mean?');
      await done(p, 6, 'the question is no card');
      drawn = await card(p);
      if (drawn.n !== 0 || !/Which colour should change\?/.test((await sys(p)).cards.at(-1).text) || !/Nothing is changed\./.test(drawn.grey) || j(drawn.requests) !== j(['which red do you mean?'])) throw new Error(`a request that changed nothing: ${j(drawn)}`);
      // a request that does not go: the card's failure, with "Send again"; markup in the words stays words
      await p.route(`${MINE}/api/design/draft/ask`, (rt) => rt.fulfill({ status: 400, contentType: 'application/json', body: j({ error: 'The <b>model</b> is away' }) }));
      await pick(p);
      await say(p, 'make the <h1> bigger');
      await done(p, 7, 'the failure is no card');
      await p.unroute(`${MINE}/api/design/draft/ask`);
      drawn = await card(p);
      const html = await host(p)('.nx-card.nx-sys.open').innerHTML();
      if (j(drawn.need) !== j(['Not changed.']) || !/The <b>model<\/b> is away\. The draft is as it was\./.test((await sys(p)).cards.at(-1).text) || /<b>model<\/b>|<h1>/.test(html) || j(drawn.requests) !== j(['make the <h1> bigger']) || drawn.buttons.map((b) => `${b.words}${b.filled ? '*' : ''}`).join('|') !== 'Send again*') throw new Error(`a failure: ${j(drawn)}`);
      await shot(p, '6-failure');
      await host(p)('.nx-card.nx-sys.open [data-nx-sys="drop"]').click();
      await board(p, id);
      await until(p, () => window.__slNext.system().cards.length === 6, null, 'the question\'s card did not last for the tab (a failure\'s does not)');
      const kinds = (await sys(p)).cards.map((x) => x.kind).join();
      if (kinds !== 'hand,request,hand,hand,request,asked') throw new Error(`the cards after the reload: ${kinds}`);
      clean(problems, 'problems');
    });

    await step('another window has the cards that are kept with the versions; in the light theme the card reads and its item wears its tag', async () => {
      const light = await tab({ theme: 'light' });
      await board(light.p, id);
      await until(light.p, () => window.__slNext.system().cards.length === 6, null, 'another window does not have the cards');
      const there = await sys(light.p);
      // (the request "Fix it" sent is a card of its own there: what folds it into its card is this tab's; the question is not there)
      if (there.cards.map((x) => x.kind).join() !== 'hand,request,hand,hand,request,request' || j(there.cards[1].values) !== j(['brand #ffffff → #c8102e']) || there.cards[1].line !== 'Reaches 1 of 2 page types') throw new Error(`another window: ${j(there.cards.map((x) => [x.kind, x.values, x.line]))}`);
      await light.p.locator('#stardust-host .nx-bar [data-n="changes"]').click();
      await light.p.locator('#stardust-host .nx-panel.open').waitFor({ timeout: T(5) });
      await light.p.locator('#stardust-host .nx-card.nx-sys').nth(1).click();
      await light.p.waitForFunction(() => window.__slNext.system().mark === '2brand', null, { timeout: T(10) }).catch(async () => {
        throw new Error(`the open card's item wears no tag: ${j((await sys(light.p)).mark)}`);
      });
      const ink = await light.p.evaluate(() => {
        const r = document.getElementById('stardust-host').shadowRoot;
        const c = r.querySelector('.nx-card.nx-sys.open');
        const cs = (el) => getComputedStyle(el);
        return { card: !!c, val: cs(c.querySelector('.nx-val')).color, ground: cs(r.querySelector('.nx-panel')).backgroundColor, theme: document.getElementById('stardust-host').className };
      });
      if (!ink.card || ink.val === ink.ground || !/t-light/.test(ink.theme)) throw new Error(`the light theme: ${j(ink)}`);
      await shot(light.p, '7-light');
      clean(light.problems, 'problems in the light theme');
    });

    await step('as found there is no draft and no card: two requests before the first is back start one draft, and each is a card of that draft', async () => {
      const f = await tab();
      const before = (await post('design/drafts', {})).drafts.map((d) => d.id);
      await f.p.route(`${MINE}/api/design/draft/new`, async (rt) => {
        await new Promise((ok) => setTimeout(ok, 1200));
        return rt.continue().catch(() => {});
      });
      await f.p.goto(`${MINE}/blocks?sl-system`);
      await f.p.addScriptTag({ url: `${MINE}/capture.js` });
      await f.p.addScriptTag({ url: `${MINE}/overlay.js` });
      await up(f.p);
      await f.p.waitForFunction(() => window.__slNext.where().view === 'site' && /^As found/.test(window.__slNext.where().state || ''), null, { timeout: T(30) });
      const found = await sys(f.p);
      if (found.draft || found.cards.length || found.steps) throw new Error(`as found: ${j({ draft: found.draft, cards: found.cards.length, steps: found.steps })}`);
      await f.p.evaluate(() => {
        window.__slSystem.ask('which red do you mean, first?');
        setTimeout(() => window.__slSystem.ask('which red do you mean, second?'), 300);
      });
      await until(f.p, () => {
        const s = window.__slNext.system();
        return !!s.draft && !s.busy && s.cards.length === 2;
      }, null, 'the two requests are not two cards of one draft');
      const s = await sys(f.p);
      const now = (await post('design/drafts', {})).drafts.map((d) => d.id).filter((x) => !before.includes(x));
      const asks = f.sent.filter((x) => x.route === 'design/draft/ask');
      if (now.length !== 1 || now[0] !== s.draft || asks.length !== 2 || asks.some((x) => x.body.id !== s.draft) || s.cards.map((c) => c.kind).join() !== 'asked,asked' || s.cards.some((c) => !c.id.startsWith(`sys:${s.draft}:`))) throw new Error(`one draft, two cards of it: ${j({ started: now, draft: s.draft, asks: asks.map((x) => [x.body.id, x.body.text]), cards: s.cards.map((c) => [c.id, c.kind]) })}`);
      const pn = await panel(f.p);
      const mine = pn.cards.filter((c) => c.kind === 'system');
      if (!pn.open || mine.length !== 2 || j(mine.map((c) => c.requests[0] || c.line)) === j(['', '']) || !/^Draft of the system · no changes yet/.test(s.state)) throw new Error(`the cards of the draft that was started: ${j({ open: pn.open, mine, state: s.state })}`);
      await f.p.unroute(`${MINE}/api/design/draft/new`);
      clean(f.problems, 'problems');
    });

    await step('Undo and Redo never write over a draft that moved on; a press that takes other changes with it names them before and after', async () => {
      const two = await draft('Two people', [{ token: 'color.other', value: '#123456', type: 'color' }]);
      await board(p, two);
      await pickAt(p, 'color.brand');
      await say(p, '#eeeeee');
      await done(p, 2, 'the change by hand is no card');
      await until(p, () => !!window.__slNext.system().cards.at(-1).reach, null, 'the change by hand was not measured');
      // another person changes the draft meanwhile: this tab still holds version 3
      await post('design/draft/change', { id: two, note: 'color.other: #123456 becomes #abcdef', changes: [{ token: 'color.other', value: '#abcdef' }], on: { group: 'colours', name: 'other', path: 'color.other' } });
      await openCard(p, 3);
      await host(p)('.nx-card.nx-sys.open [data-nx-sys="undo"]').click();
      await until(p, () => window.__slNext.system().version === 4 && !window.__slNext.system().busy && window.__slNext.system().cards.length === 3, null, 'the draft as it is was not drawn after a press on a draft that moved on');
      let k = await kept(two);
      let c = await openCard(p, 3);
      if (k.version !== 4 || k.css('color-other') !== '#abcdef' || !/The draft changed since\. Look, then press again\./.test((await sys(p)).cards[1].text)) throw new Error(`a press on a draft that moved on: ${j({ version: k.version, notes: k.notes, other: k.css('color-other'), card: (await sys(p)).cards[1].text })}`);
      // the press now takes the other person's change with it: the button and a line say so first
      const undo = c.buttons.map((b) => b.words).join('|');
      if (undo !== 'Undo this and 1 after it' || !/Undo also takes off what was made after it: other #123456 → #abcdef/.test((await sys(p)).cards[1].text)) throw new Error(`what goes with the press is not named first: ${j({ undo, text: (await sys(p)).cards[1].text })}`);
      await shot(p, '8-names-what-goes');
      await host(p)('.nx-card.nx-sys.open [data-nx-sys="undo"]').click();
      await until(p, () => window.__slNext.system().version === 5 && !window.__slNext.system().busy, null, 'the second press made no version');
      k = await kept(two);
      if (k.notes[0] !== 'version 2 brought back' || !/Taken back: brand #ffffff → #eeeeee, and 1 made after it: other #123456 → #abcdef/.test(await said(p)) || (await sys(p)).cards.map((x) => x.held).join() !== 'true,false,false') throw new Error(`the second press: ${j({ notes: k.notes, said: await said(p), held: (await sys(p)).cards.map((x) => x.held) })}`);
      // (another change by hand, made after the first was taken back)
      await pickAt(p, 'color.other');
      await say(p, '#abcdef');
      await done(p, 4, 'the next change by hand is no card');
      await until(p, () => !!window.__slNext.system().cards.at(-1).reach, null, 'the next change by hand was not measured');
      // "Redo" on the card that is off would take the change made since off: named first, and said after
      c = await openCard(p, 3);
      if (c.buttons.map((b) => b.words).join('|') !== 'Redo' || !/Redo takes off what was made since: other #123456 → #abcdef/.test((await sys(p)).cards[1].text)) throw new Error(`what "Redo" takes off is not named first: ${j({ buttons: c.buttons, text: (await sys(p)).cards[1].text })}`);
      const was = await said(p);
      await host(p)('.nx-card.nx-sys.open [data-nx-sys="undo"]').click();
      await until(p, () => window.__slNext.system().version === 7 && !window.__slNext.system().busy, null, '"Redo" made no version');
      k = await kept(two);
      if (k.notes[0] !== 'version 3 brought back' || (await said(p)) === was || !/Put back: brand #ffffff → #eeeeee.*taken off: other #123456 → #abcdef/.test(await said(p)) || (await sys(p)).cards.map((x) => x.held).join() !== 'true,true,false,false') throw new Error(`"Redo" by a version brought back: ${j({ notes: k.notes, said: await said(p), held: (await sys(p)).cards.map((x) => x.held) })}`);
      clean(problems, 'problems');
    });

    await step('a read of what was said that fails or is slow says so, with "Try again": never "Made before answers were kept."', async () => {
      const t2 = await tab();
      let calls = 0;
      await t2.p.route(`${MINE}/api/design/draft/says`, (rt) => {
        calls += 1;
        return rt.fulfill({ status: 503, contentType: 'application/json', body: j({ error: 'away' }) });
      });
      await board(t2.p, id);
      await until(t2.p, () => window.__slNext.system().read === 'failed' && window.__slNext.system().cards.length > 0, null, 'the failed read is not known');
      // (it is tried again by itself)
      for (let i = 0; i < 30 && calls < 2; i += 1) await t2.p.waitForTimeout(250);
      let s = await sys(t2.p);
      await openCard(t2.p, 3);
      const texts = (await sys(t2.p)).cards.map((x) => x.text);
      const c3 = (await panel(t2.p)).cards.find((x) => x.open);
      if (texts.some((x) => /Made before answers were kept|Its answer was not kept/.test(x)) || !/What was said could not be read\./.test(texts.join(' ')) || s.steps !== 0 || c3.requests.length || !c3.buttons.some((b) => b.words === 'Try again') || calls < 2) throw new Error(`a read that failed: ${j({ texts, steps: s.steps, c3, calls })}`);
      await shot(t2.p, '9-read-failed');
      await t2.p.unroute(`${MINE}/api/design/draft/says`);
      await host(t2.p)('.nx-card.nx-sys.open [data-nx-sys="read"]').click();
      await until(t2.p, () => window.__slNext.system().read === 'ok' && window.__slNext.system().cards[1].kind === 'request', null, '"Try again" did not read what was said');
      s = await sys(t2.p);
      if (j(s.cards[1].values) !== j(['brand #ffffff → #c8102e']) || s.cards[0].kind !== 'hand' || s.steps < 1) throw new Error(`after "Try again": ${j(s.cards.slice(0, 2))}`);
      // a slow read: the cards say that it is being read, and none is a step of the line yet
      await t2.p.route(`${MINE}/api/design/draft/says`, async (rt) => {
        await new Promise((ok) => setTimeout(ok, 8000));
        return rt.continue().catch(() => {});
      });
      await board(t2.p, id);
      s = await sys(t2.p);
      if (s.read !== 'wait' || s.steps !== 0 || !s.cards.length) throw new Error(`while the read is under way: ${j({ read: s.read, steps: s.steps, cards: s.cards.length })}`);
      await openCard(t2.p, 3);
      const slow = (await sys(t2.p)).cards.map((x) => x.text).join(' ');
      if ((await sys(t2.p)).read === 'wait' && (!/What was said is being read…/.test(slow) || /Made before answers were kept/.test(slow))) throw new Error(`a slow read: ${slow}`);
      await until(t2.p, () => window.__slNext.system().read === 'ok' && window.__slNext.system().cards[1].kind === 'request', null, 'the slow read never came');
      await t2.p.unroute(`${MINE}/api/design/draft/says`);
      t2.problems.splice(0, t2.problems.length, ...t2.problems.filter((x) => !/API 503 on design\/draft\/says/.test(x)));
      clean(t2.problems, 'problems');
    });

    await step('a fix that does not fix keeps what needs a look; a step that did not run is said on the toolbar\'s line; an odd place in a say throws nothing; "Send again" sends the whole request', async () => {
      // the fake's fix changes the draft's first colour, which here draws nothing: the quote still cannot be read
      const d3 = await draft('Not fixed', [{ token: 'color.aaa', value: '#111111', type: 'color' }]);
      await board(p, d3);
      await pickAt(p, 'color.brand');
      await say(p, '#c8102e');
      await done(p, 2, 'the change by hand is no card');
      await until(p, () => {
        const c = window.__slNext.system().cards.at(-1);
        return !!c.look && !c.look.waiting && c.look.n === 1;
      }, null, 'the change by hand found nothing to look at');
      const v0 = (await sys(p)).version;
      await host(p)('.nx-card.nx-sys.open [data-nx-sys="fix"]').click();
      await until(p, (n) => {
        const s = window.__slNext.system();
        const c = s.cards.at(-1);
        return !s.busy && s.version > n && c.requests === 2 && !!c.look && !c.look.waiting;
      }, v0, '"Fix it" did not end');
      let c = (await sys(p)).cards.at(-1);
      let drawn = await card(p);
      if (c.look.n !== 1 || c.line !== 'Reaches 1 of 2 page types · 1 needs a look' || !drawn.buttons.some((b) => b.words === 'Fix it' && b.filled)) throw new Error(`a fix that did not fix: ${j({ line: c.line, look: c.look, buttons: drawn.buttons })}`);
      // a restore that the server refuses, the panel closed: Command-Z says it on the toolbar's line
      await host(p)('.nx-bar [data-n="changes"]').click();
      await p.waitForFunction(() => !window.__slNext.panel().open, null, { timeout: T(5) });
      await p.route(`${MINE}/api/design/draft/restore`, (rt) => rt.fulfill({ status: 400, contentType: 'application/json', body: j({ error: 'No such version.' }) }));
      const v1 = (await sys(p)).version;
      await p.keyboard.press('Meta+z');
      await p.waitForFunction(() => /Not taken back: No such version\./.test(window.__slNext.line().said), null, { timeout: T(10) }).catch(async () => {
        throw new Error(`a step that did not run said nothing: ${j(await said(p))}`);
      });
      await p.unroute(`${MINE}/api/design/draft/restore`);
      if ((await sys(p)).version !== v1 || (await sys(p)).steps < 1) throw new Error('a step that did not run left the line, or made a version');
      // a say kept with a place that is no group of the foundations: its card opens and nothing throws
      for (const group of ['constructor', '__proto__']) await post('design/draft/change', { id: d3, note: `odd ${group}`, changes: [{ token: 'color.brand', value: '#564425' }], on: { group, name: 'brand', path: 'color.brand' } });
      await board(p, d3);
      await until(p, () => window.__slNext.system().read === 'ok' && window.__slNext.system().cards.length >= 4, null, 'the cards with an odd place did not come');
      for (const x of (await sys(p)).cards.slice(-2)) {
        await openCard(p, x.n);
        await p.waitForTimeout(700);
      }
      clean(problems, 'problems with an odd place in a say');
      // "Send again" sends the request whole, not what the card keeps of it
      const long = `${'make the brand red a little deeper and warmer, '.repeat(10)}with more red in it, and warm it`;
      // (sent from an item, the request carries what the site's piece adds about the item, for the model: that is the whole request)
      let first = '';
      await p.route(`${MINE}/api/design/draft/ask`, (rt) => {
        first = JSON.parse(rt.request().postData() || '{}').text || '';
        return rt.fulfill({ status: 400, contentType: 'application/json', body: j({ error: 'The model is away' }) });
      });
      await pickAt(p, 'color.brand');
      const k = (await sys(p)).cards.length;
      await say(p, long);
      await done(p, k + 1, 'the failure is no card');
      await p.unroute(`${MINE}/api/design/draft/ask`);
      const from = sent.length;
      await host(p)('.nx-card.nx-sys.open [data-nx-sys="again"]').click();
      await until(p, (n) => !window.__slNext.system().busy && window.__slNext.system().cards.some((x) => x.kind === 'request') && window.__slNext.system().cards.length === n, k + 1, '"Send again" did not end');
      const again = sent.slice(from).find((x) => x.route === 'design/draft/ask' && !x.body.checked);
      const box = (await sys(p)).cards.find((x) => x.kind === 'request');
      if (!again || again.body.text !== first || !first.startsWith(long) || !/About the colour brand/.test(first) || long.length < 400) throw new Error(`"Send again" sent ${again?.body.text.length} of ${first.length} characters`);
      // the card draws the person's own words, not what was added about the item, and is about that item
      if (/About the colour/.test(box.text) || box.on?.path !== 'color.brand' || again.body.on?.path !== 'color.brand') throw new Error(`the card of a request sent from an item: ${j({ text: box.text, on: box.on, sent: again.body.on })}`);
      clean(problems, 'problems');
    });

    await step('with the switch off the design system\'s board is today\'s: the field under an item, the toast, "The last change"; and a phone keeps today\'s interface', async () => {
      const id2 = await draft('Today');
      const off = await tab({ ui: null });
      await board(off.p, id2);
      const seen = await toasts(off.p);
      await off.p.locator('.sl-fd [data-fd="colours:0"]').click();
      await off.p.locator('.sl-fd .ed input').waitFor({ timeout: T(5) });
      const ed = await off.p.evaluate(() => ({ next: !!window.__slNext, buttons: [...document.querySelectorAll('.sl-fd .ed button')].map((b) => b.textContent), nx: document.getElementById('stardust-host').shadowRoot.querySelectorAll('[class*="nx-"]').length, bar: document.querySelector('.sl-cv-bar')?.textContent || '' }));
      if (ed.next || ed.buttons.join('|') !== 'Set|Cancel' || ed.nx || !/version 2 · 2 page types/.test(ed.bar)) throw new Error(`today's board: ${j(ed)}`);
      await off.p.locator('.sl-fd .ed input').fill('#c8102e');
      await off.p.locator('.sl-fd .ed .go').click();
      await off.p.waitForFunction(() => !!document.querySelector('.sl-fd .last'), null, { timeout: T(20) });
      const last = await off.p.evaluate(() => ({ last: document.querySelector('.sl-fd .last').textContent, hook: window.__slSystem.last }));
      if (!/The last change/.test(last.last) || !/color\.brand: #ffffff becomes #c8102e/.test(last.last) || last.hook?.text !== 'color.brand: #ffffff becomes #c8102e' || !(await seen()).some((x) => /More on the system's card\.|Changed\./.test(x))) throw new Error(`today's change by hand: ${j({ last, toasts: await seen() })}`);
      // a request through today's hook: the toasts, the answer in today's shape, the measure with the count for each frame
      const r = await off.p.evaluate(() => window.__slSystem.ask('a deeper red'));
      if (!r || typeof r.say !== 'string' || !Array.isArray(r.rounds) || !r.rounds.length || !(await seen()).some((x) => /Stardust is changing the draft/.test(x))) throw new Error(`today's request: ${j({ r, toasts: await seen() })}`);
      // every measure is byte for byte today's: the five fields sysCompare answers today, in their order, and no version, place or reach
      const today = (m) => ({ frames: m.frames, changed: m.changed, targets: m.targets, left: m.left, elsewhere: m.elsewhere });
      const measures = off.sent.filter((x) => x.route === 'design/draft/ask' && x.body.checked);
      const odd = measures.filter((x) => x.raw !== JSON.stringify({ ...x.body, checked: today(x.body.checked) }) || 'n' in x.body || 'on' in x.body);
      if (measures.length < 2 || odd.length || r.rounds.some((m) => j(m) !== j(today(m)))) throw new Error(`with the switch off a measure is not today's: ${j({ measures: measures.length, odd: odd.map((x) => Object.keys(x.body.checked)), rounds: r.rounds.map((m) => Object.keys(m)) })}`);
      clean(off.problems, 'problems with the switch off');
      // a phone, with the switch asked for: today's interface
      const ph = await tab({ width: 480, height: 900 });
      await ph.p.goto(`${MINE}/blocks?sl-system=${id2}`);
      await ph.p.addScriptTag({ url: `${MINE}/capture.js` });
      await ph.p.addScriptTag({ url: `${MINE}/overlay.js` });
      await up(ph.p);
      const small = await ph.p.evaluate(() => ({ ui: window.__stardustLive.ui, next: !!window.__slNext }));
      if (small.ui !== 'now' || small.next) throw new Error(`a phone: ${j(small)}`);
      clean(ph.problems, 'problems on a phone');
    });
  } finally {
    for (const ctx of made) await ctx.close().catch(() => {});
    await api.stop();
  }
}
