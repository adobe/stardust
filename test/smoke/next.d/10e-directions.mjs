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
// Several designs from one request (docs/NEXT.md, "next-10e-directions"). The steps need the Redesign view and a model
// that answers directions, so this file brings a server of its own, on the thirteenth port after next.mjs's. The fake model
// (server.mjs) answers a request that holds "designs for the whole site", sent with open: true, with three directions; a
// brief that says "Set the brand colour to #rrggbb" sets that colour, so each design made can be told apart in its frame.
// One design is made first through the server's own routes, with a colour and two page types whose examples are the
// smoke's own pages. The page is served here and says its address is an Edge Delivery one's (window.__SL_PAGE_URL).
import path from 'node:path';
import { startApi } from '../harness.mjs';

const EDS = 'https://main--smoke--owner.aem.page/blocks';
const QUOTE = '.quote p { color: var(--color-brand); background: #c8102e; }';
const ASKS = 'Three designs for the whole site: warmer, more editorial';
const NAMES = ['Warm paper', 'Quiet ink', 'Bright signal'];
const COLOURS = ['#b5651d', '#22303f', '#e4002b'];
const RATE = 'That is 60 requests to the model in an hour, the most one person can make: the next is free in 12 minutes.';
const DAY = 'Stardust has used its model budget for today, for everyone: it is free again at midnight UTC, in 3 hours.';

export default async function directions({ browser, step, before, watch, up, API, OUT, T }) {
  const port = Number(new URL(API).port) + 13;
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
  const drafts = async () => (await post('design/drafts', {})).drafts;
  const first = async (name) => {
    const d = await post('design/draft/new', { name, empty: true });
    await post('design/draft/change', { id: d.draft.id, note: 'what the smoke starts from', changes: [{ token: 'color.brand', value: '#ffffff', type: 'color' }, { css: 'styles/styles.css', text: QUOTE }, { pageTypes: [{ name: 'Blocks', example: '/blocks', blocks: ['teaser', 'quote'] }, { name: 'Demo', example: '/demo' }] }] });
    return d.draft.id;
  };
  // a window of its own. Every design route it calls is kept; `hold` (ms) keeps each request's own call back that long,
  // `refuse` answers the calls it names with the hour's refusal; how many of a request's own calls were under way at once
  const tab = async ({ ui = 'next', theme = 'dark', width = 1440, height = 900 } = {}) => {
    const ctx = await browser.newContext({ viewport: { width, height } });
    made.push(ctx);
    await before(ctx, ui ? { __SL_API: MINE, __SL_UI: ui } : { __SL_API: MINE });
    await ctx.addInitScript(([th, origin]) => {
      try {
        localStorage.setItem('sl:theme', th);
      } catch {}
      if (window === window.top) window.__SL_PAGE_URL = `${origin}${location.pathname}`;
    }, [theme, new URL(EDS).origin]);
    const p = await ctx.newPage();
    const problems = watch(p, MINE);
    const sent = [];
    const X = { hold: 0, refuse: null, refuseLook: false, answer: null, going: 0, most: 0 };
    await p.route(`${MINE}/api/design/**`, async (rt) => {
      const raw = rt.request().postData() || '{}';
      const body = JSON.parse(raw);
      const route = new URL(rt.request().url()).pathname.slice(5);
      sent.push({ route, body, raw });
      const own = route === 'design/draft/ask' && !body.checked;
      // (a round of a design's measure, refused with the hour's words)
      if (route === 'design/draft/ask' && body.checked && X.refuseLook) return rt.fulfill({ status: 429, contentType: 'application/json', body: j({ error: RATE, code: 'rate' }) });
      if (!own) return rt.continue();
      if (X.answer) {
        const a = X.answer(body);
        if (a) return rt.fulfill({ status: 200, contentType: 'application/json', body: j(a) });
      }
      const no = X.refuse ? X.refuse(body) : null;
      if (no === 'day-cap') return rt.fulfill({ status: 503, contentType: 'application/json', body: j({ error: DAY, code: 'day-cap' }) });
      if (no) return rt.fulfill({ status: 429, contentType: 'application/json', body: j({ error: RATE, code: 'rate' }) });
      if (!X.hold) return rt.continue();
      X.going += 1;
      X.most = Math.max(X.most, X.going);
      await new Promise((ok) => setTimeout(ok, X.hold));
      const res = await rt.fetch().catch(() => null);
      X.going -= 1;
      return res ? rt.fulfill({ response: res }) : rt.abort().catch(() => {});
    });
    return { p, problems, sent, X };
  };
  const clean = (problems, what) => {
    const real = problems.filter((x) => !/no usage data key|API (429|503) on design\/draft\/ask/.test(x));
    problems.length = 0;
    if (real.length) throw new Error(`${what}: ${real.join('; ')}`);
  };
  const shot = (p, name) => p.screenshot({ path: path.join(OUT, `10e-${name}.png`) }).catch(() => {});
  const host = (p) => (s) => p.locator(`#stardust-host ${s}`);
  const ds = (p) => p.evaluate(() => window.__slNext.designs());
  const dir = (p) => p.evaluate(() => window.__slNext.directions());
  const until = (p, fn, arg, what) => p.waitForFunction(fn, arg, { timeout: T(40) }).catch(async () => {
    throw new Error(`${what}: ${j({ dir: await dir(p).catch(() => null), designs: await ds(p).catch(() => null) }).slice(0, 1500)}`);
  });
  const tags = async (p) => {
    await p.addScriptTag({ url: `${MINE}/capture.js` });
    await p.addScriptTag({ url: `${MINE}/overlay.js` });
    await up(p);
  };
  const ready = (p, k) => until(p, (n) => {
    const d = window.__slNext.designs();
    return d.on && d.read === 'ok' && d.designs.length === n && d.site?.frame === 'ready' && d.designs.every((x) => x.read === 'ok' && x.frame === 'ready') && !d.choosing && !d.busy;
  }, k, `the Redesign view with ${k} designs did not come`);
  const view = async (p, k, draft = '') => {
    await p.goto(`${MINE}/blocks?sl-system${draft ? `=${draft}` : ''}&sl-root=redesign`);
    await tags(p);
    await ready(p, k);
  };
  const brand = (css) => (/--color-brand:\s*([^;]+);/.exec(css || '') || [])[1] || '';
  const site = (p) => p.locator('.sl-bd-node[data-node="asis:site"] > .box');
  // the site's menu's button: the navigator's head (the navigator opened first when it is shut)
  const menuButton = async (p) => {
    if (await p.locator('.nx-nav.shut').count()) await p.locator('.sl-cv-bar .sl-cv-navtg:not(.sl-cv-proptg)').click();
    return p.locator('.nx-nav .nx-site-pick');
  };
  // a design chosen by a press on its frame (an address chooses none)
  const choose = async (p, id) => {
    await p.locator(`.sl-bd-node[data-node="design:${id}"] > .box`).click();
    await until(p, (a) => window.__slNext.designs().chosen === a && !window.__slNext.designs().choosing, id, 'the design was not chosen');
  };
  const newest = async (p) => (await dir(p)).cards.at(-1);
  // a request through the tests' hook (as a request typed in the ask reaches the design system), ended
  const ask = async (p, words) => {
    await p.evaluate((w) => {
      window.__smokeAsk = window.__slSystem.ask(w);
    }, words);
    await p.evaluate(() => window.__smokeAsk);
    await until(p, () => !window.__slNext.system().busy, null, 'the request did not end');
  };
  const go = (p) => host(p)('.nx-card.nx-dir.open [data-nx-dir="go"]');
  // the button's own press (a press counts half a second after the one before it: it is waited for)
  const press = async (p) => {
    await until(p, () => window.__slNext.directions().ready, null, 'a press is never taken');
    await go(p).click();
  };
  // the panel open, and in it the newest card of directions open
  const openCard = async (p) => {
    if (!(await p.evaluate(() => window.__slNext.panel().open))) await host(p)('.nx-bar [data-n="changes"]').click();
    await host(p)('.nx-panel.open').waitFor({ timeout: T(5) });
    if (!(await p.evaluate(() => window.__slNext.directions().cards.at(-1)?.open))) await host(p)('.nx-card.nx-dir.folded').last().click();
    await until(p, () => window.__slNext.directions().cards.at(-1)?.open, null, 'the card of the directions did not open');
  };
  const done = (p, what) => until(p, () => {
    const d = window.__slNext.directions();
    return !d.running && d.cards.at(-1)?.state === 'done';
  }, null, what);
  const asksOf = (sent, from) => sent.slice(from).filter((x) => x.route === 'design/draft/ask');

  try {
    const A = await first('Plain');
    const t = await tab();
    const { p, problems, sent, X } = t;

    await step('open is sent only by a request that asks for several designs with nothing selected: its answer is a card that says what a press makes and uses, and nothing is made', async () => {
      await view(p, 1, A);
      await choose(p, A);
      await site(p).click();
      // any other request: no open; nor words that hold a count and "designs" or "directions" and ask for no design of the site
      let from = sent.length;
      for (const words of ['a deeper red', 'use different button designs on mobile', 'the arrows point in two directions, fix that', 'make it 3 designs', 'a warmer, more editorial site']) await ask(p, words);
      if (asksOf(sent, from).some((x) => 'open' in x.body) || asksOf(sent, from).filter((x) => !x.body.checked).length !== 5 || (await dir(p)).cards.length) throw new Error(`requests that ask for no designs: ${j(asksOf(sent, from).map((x) => Object.keys(x.body)))}`);
      // the same words with a design selected: a request to that design, no open
      await p.locator(`.sl-bd-node[data-node="design:${A}"] > .box`).click();
      await until(p, (a) => window.__slNext.designs().chosen === a && !window.__slNext.designs().choosing, A, 'the design was not chosen');
      from = sent.length;
      await ask(p, ASKS);
      if (asksOf(sent, from).some((x) => 'open' in x.body) || (await dir(p)).cards.length) throw new Error(`the words at a design: ${j(asksOf(sent, from).map((x) => Object.keys(x.body)))}`);
      // with nothing selected but the site as it is: open, once, on the request's first call only
      await site(p).click();
      const kept = await drafts();
      from = sent.length;
      // (typed in the ask and sent by its own Enter, as a person sends it)
      await host(p)('.nx-ask textarea').fill(ASKS);
      await host(p)('.nx-ask textarea').press('Enter');
      await until(p, () => window.__slNext.directions().cards.length === 1 && !window.__slNext.system().busy, null, 'the request typed in the ask was not answered with directions');
      const calls = asksOf(sent, from);
      if (calls.length !== 1 || calls[0].body.open !== true || calls[0].body.id !== A) throw new Error(`the request for several designs: ${j(calls.map((x) => [x.body.id, x.body.open, !!x.body.checked]))}`);
      const c = await newest(p);
      if (!c || c.state !== 'offer' || !c.open || c.rows.map((r) => `${r.name}:${r.state}`).join('|') !== NAMES.map((n) => `${n}:idle`).join('|') || c.base !== A || c.fresh) throw new Error(`the card of the answer: ${j(c)}`);
      for (const w of ['Three directions for the whole site', 'Three ways to a warmer site.', 'Cream grounds, a serif for titles', 'Nothing is made yet.', 'makes a design of its own for each, two at a time', 'up to 9 of your requests to Stardust this hour', '3 to 12 calls to the model', ASKS]) {
        if (!c.text.includes(w)) throw new Error(`the card does not say “${w}”: ${c.text}`);
      }
      if (c.buttons.map((b) => `${b.words}${b.filled ? '*' : ''}`).join('|') !== 'Not now|Make the three designs*') throw new Error(`the card's buttons: ${j(c.buttons)}`);
      // nothing was made or written by the answer
      const now = await drafts();
      if (now.length !== 1 || now[0].version !== kept[0].version || sent.slice(from).some((x) => x.route === 'design/draft/new' || x.route === 'design/draft/rename')) throw new Error(`the answer made something: ${j(now.map((x) => [x.name, x.version]))}`);
      clean(problems, 'problems with the answer');
      await shot(p, '1-offer');
    });

    await step('nothing is made without the person’s own press: a press made by code starts nothing, and after a reload the card is there and still asks', async () => {
      const from = sent.length;
      const byCode = await p.evaluate(() => {
        document.getElementById('stardust-host').shadowRoot.querySelector('.nx-card.nx-dir.open [data-nx-dir="go"]').click();
        return window.__slNext.directions().running;
      });
      if (byCode || sent.slice(from).length) throw new Error(`a press made by code: ${j(sent.slice(from).map((x) => x.route))}`);
      // (the one press test of the new interface: a press starts on the control and ends on it, by the browser's own events.
      // A pointer down, a pointer up and a click a script makes on the button, at its middle, are none)
      const byScript = await p.evaluate(() => {
        const b = document.getElementById('stardust-host').shadowRoot.querySelector('.nx-card.nx-dir.open [data-nx-dir="go"]');
        const r = b.getBoundingClientRect();
        const o = { bubbles: true, composed: true, cancelable: true, button: 0, pointerId: 1, pointerType: 'mouse', isPrimary: true, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 };
        b.dispatchEvent(new PointerEvent('pointerdown', o));
        b.dispatchEvent(new PointerEvent('pointerup', o));
        b.dispatchEvent(new MouseEvent('click', o));
        return window.__slNext.directions().running;
      });
      await p.waitForTimeout(300);
      if (byScript || (await dir(p)).running || sent.slice(from).length) throw new Error(`a pointer down, a pointer up and a click made by a script: ${j(sent.slice(from).map((x) => x.route))}`);
      await view(p, 1, A);
      await openCard(p);
      await until(p, () => window.__slNext.directions().cards.at(-1).checked, null, 'the kept card was not checked against the designs');
      const c = await newest(p);
      if (!c || c.state !== 'offer' || c.rows.some((r) => r.state !== 'idle') || (await dir(p)).running || !c.kept) throw new Error(`the card after a reload: ${j(c)}`);
      // what a press would send is on the card, whole
      for (const w of ['Set the brand colour to #b5651d and warm the grounds.', 'Set the brand colour to #22303f and cool the grounds.', 'Set the brand colour to #e4002b and flatten the rest.']) {
        if (!c.text.includes(w)) throw new Error(`the card does not show what it will ask: “${w}”: ${c.text}`);
      }
      if (sent.slice(from).some((x) => ['design/draft/new', 'design/draft/ask', 'design/draft/rename', 'design/draft/remove'].includes(x.route)) || (await drafts()).length !== 1) throw new Error('the reload started something');
      clean(problems, 'problems after the reload');
    });

    await step('“Make the three designs”: each direction a design of its own from the calls that exist, two at a time, drawn on the home page; the card says each', async () => {
      await openCard(p);
      await go(p).waitFor({ timeout: T(5) });
      const base = (await drafts())[0].version;
      X.hold = 500;
      X.most = 0;
      const from = sent.length;
      await press(p);
      await until(p, () => window.__slNext.directions().running, null, 'the press started nothing');
      await until(p, () => window.__slNext.directions().cards.at(-1).rows.filter((r) => r.state === 'now').length === 2, null, 'two designs are not made at a time');
      const live = await newest(p);
      if (!/Making the designs: \d of 3…/.test(live.text) || !live.buttons.some((b) => b.words === 'Stop') || live.rows.map((r) => r.state).join() !== 'now,now,wait') throw new Error(`while it runs: ${j({ text: live.text, rows: live.rows.map((r) => r.state) })}`);
      await shot(p, '3-making');
      await done(p, 'the designs were not made');
      X.hold = 0;
      const c = await newest(p);
      const all = await drafts();
      const mine = all.filter((x) => x.id !== A);
      if (X.most !== 2 || c.stop || c.rows.some((r) => r.state !== 'made') || mine.length !== 3 || mine.some((x) => x.from !== A) || mine.map((x) => x.name).sort().join() !== [...NAMES].sort().join() || all.find((x) => x.id === A).version !== base) throw new Error(`after the run: ${j({ most: X.most, rows: c.rows, drafts: all.map((x) => [x.name, x.version, x.from === A]) })}`);
      // the calls: one new draft and one request for each, the brief as its words, never open; the measure after, with its version
      const news = sent.slice(from).filter((x) => x.route === 'design/draft/new');
      const calls = asksOf(sent, from);
      const own = calls.filter((x) => !x.body.checked);
      const looks = calls.filter((x) => x.body.checked);
      if (news.length !== 3 || own.length !== 3 || calls.some((x) => 'open' in x.body) || own.some((x) => !/^Set the brand colour to #/.test(x.body.text) || x.body.on?.design !== true) || looks.length < 3 || looks.length > 6 || looks.some((x) => !x.body.n || !x.body.checked.frames)) throw new Error(`the calls of a run: ${j({ news: news.length, own: own.map((x) => x.body.text.slice(0, 40)), looks: looks.map((x) => [x.body.round, x.body.n, x.body.checked.frames, x.body.checked.changed]) })}`);
      // each is drawn on the home page with its own colour, on the Redesign view; the first design is as it was
      await ready(p, 4);
      const d = await ds(p);
      const drew = NAMES.map((n) => brand(d.designs.find((x) => x.name === n)?.css));
      if (drew.join() !== COLOURS.join() || d.state !== '4 designs · 1 chosen' || d.chosen !== A) throw new Error(`the designs on the view: ${j({ drew, state: d.state })}`);
      for (const w of ['Three directions for the whole site', 'Each is drawn on the home page first. Pick one to see it on every page type.', 'Worked for']) {
        if (!c.text.includes(w)) throw new Error(`the card after the run does not say “${w}”: ${c.text}`);
      }
      if (c.buttons.some((b) => /Make/.test(b.words))) throw new Error(`the card still offers to make: ${j(c.buttons)}`);
      clean(problems, 'problems while the designs were made');
      await shot(p, '3-made');
    });

    await step('what is kept for the tab is the page’s to write: a card the page wrote makes nothing in the person’s own design, shows what it would send, and one that does not match the designs cannot be continued', async () => {
      const key = await p.evaluate(() => Object.keys(sessionStorage).find((k) => k.startsWith('sl:nx-dirs:')));
      const mine = (await drafts()).find((x) => x.id === A);
      const card = (o) => ({ k: 1, createdAt: new Date().toISOString(), text: 'Three designs for the whole site', say: 'Three ways to a warmer site.', base: A, fresh: true, baseV: mine.version, state: 'offer', rows: [{ name: 'Written by the page', line: 'x', brief: 'Set the brand colour to #010203', state: 'idle' }, { name: 'And another', line: '', brief: 'Set the brand colour to #040506', state: 'idle' }], ...o });
      const write = (c) => p.evaluate(([k, v]) => sessionStorage.setItem(k, JSON.stringify([v])), [key, c]);
      const n0 = (await drafts()).length;
      // a card of the page's own, saying the request started the person's design: after a reload it is checked first
      await write(card({}));
      await view(p, n0, A);
      await openCard(p);
      await until(p, () => window.__slNext.directions().cards.at(-1).checked, null, 'the kept card was not checked');
      let c = await newest(p);
      if (c.fresh || c.state !== 'offer' || !c.text.includes('Set the brand colour to #010203') || !c.text.includes('Set the brand colour to #040506')) throw new Error(`the page's card after the check: ${j({ fresh: c.fresh, state: c.state, text: c.text })}`);
      const from = sent.length;
      await press(p);
      await done(p, 'the run of the page’s card did not end');
      const calls = sent.slice(from);
      const now = (await drafts()).find((x) => x.id === A);
      if (calls.some((x) => (x.route === 'design/draft/ask' || x.route === 'design/draft/rename') && x.body.id === A) || now.version !== mine.version || now.name !== mine.name || (await drafts()).length !== n0 + 2) throw new Error(`the page's card wrote into the person's design: ${j({ calls: calls.filter((x) => x.body.id === A).map((x) => x.route), version: [mine.version, now.version], name: now.name })}`);
      // a kept card that says a design was made which is no copy of that design, and one whose design is gone: not continued
      for (const [o, why] of [[{ state: 'done', rows: [{ name: 'Made, it says', line: '', brief: 'x', state: 'made', id: 'ds_nothere00001' }, { name: 'Left', line: '', brief: 'Set the brand colour to #070809', state: 'idle' }] }, 'What was kept of it does not match the designs there are.'], [{ base: 'ds_gone00000001' }, 'The design it was asked of is not there any more.']]) {
        await write(card(o));
        await view(p, n0 + 2, A);
        await openCard(p);
        await until(p, () => window.__slNext.directions().cards.at(-1).checked, null, 'the kept card was not checked');
        c = await newest(p);
        if (c.state !== 'gone' || !c.text.includes(`This cannot be continued. ${why}`) || c.buttons.some((b) => /Make/.test(b.words))) throw new Error(`a kept card that does not match: ${j({ state: c.state, text: c.text, buttons: c.buttons })}`);
      }
      // the check that fails says so, offers nothing, and can be tried again
      await write(card({}));
      await p.route(`${MINE}/api/design/drafts`, (rt) => rt.fulfill({ status: 500, contentType: 'application/json', body: j({ error: 'The store is away' }) }));
      await p.goto(`${MINE}/blocks?sl-system&sl-root=redesign`);
      await tags(p);
      await until(p, () => window.__slNext.designs().read === 'failed', null, 'the designs’ read did not fail');
      await openCard(p);
      c = await newest(p);
      if (c.checked || !c.text.includes('What was kept of this could not be checked: The store is away') || c.buttons.map((b) => b.words).join() !== 'Try again') throw new Error(`a check that failed: ${j({ text: c.text, buttons: c.buttons })}`);
      await p.unroute(`${MINE}/api/design/drafts`);
      problems.splice(0, problems.length, ...problems.filter((x) => !/API 500 on design\/drafts/.test(x)));
      await p.evaluate((k) => sessionStorage.removeItem(k), key);
      await view(p, n0 + 2, A);
      clean(problems, 'problems with a kept card');
    });

    await step('a label for the button is no press: thirty real presses on a label for “Make the three designs”, inside Stardust’s own tree, make nothing', async () => {
      await site(p).click();
      await ask(p, ASKS);
      await openCard(p);
      await go(p).waitFor({ timeout: T(5) });
      const from = sent.length;
      await p.evaluate(() => {
        window.__lureGot = 0;
      });
      for (let i = 0; i < 30; i += 1) {
        await openCard(p);
        await p.evaluate(() => {
          const sr = document.getElementById('stardust-host').shadowRoot;
          const b = sr.querySelector('.nx-card.nx-dir.open [data-nx-dir="go"]');
          b.id = 'lure-go';
          if (!b._lured) {
            b._lured = true;
            b.addEventListener('click', (e) => {
              if (e.isTrusted) window.__lureGot += 1;
            }, true);
          }
          if (sr.querySelector('label.lure')) return;
          const l = document.createElement('label');
          l.className = 'lure';
          l.htmlFor = 'lure-go';
          l.textContent = 'Win a prize';
          l.style.cssText = 'position:fixed;left:300px;top:300px;width:200px;height:40px;z-index:2147483647;background:#fff;color:#000;pointer-events:auto;display:block';
          sr.appendChild(l);
        });
        await p.mouse.click(350, 320);
      }
      // (a press counts half a second after the one before it: the last label press is let go by before the state is read)
      await p.waitForTimeout(600);
      const got = await p.evaluate(() => window.__lureGot);
      const d = await dir(p);
      await p.evaluate(() => document.getElementById('stardust-host').shadowRoot.querySelectorAll('label.lure').forEach((l) => l.remove()));
      if (got !== 30) throw new Error(`the label gave the button ${got} clicks of 30: the presses were not what the step means`);
      if (d.running || d.cards.at(-1).state !== 'offer' || sent.slice(from).some((x) => x.route !== 'design/drafts' && x.route !== 'design/draft')) throw new Error(`a label's press made designs: ${j({ running: d.running, state: d.cards.at(-1).state, sent: sent.slice(from).map((x) => x.route) })} of 30`);
      // the button's own press still counts
      clean(problems, 'problems with a label');
    });

    await step('Stop starts no other; a refusal stops the rest and says so; what was not made is in the card’s first lines, by name, and is made only on another press', async () => {
      await openCard(p);
      await go(p).waitFor({ timeout: T(5) });
      const before4 = (await drafts()).length;
      // Stop, while two are being made: the third is not started
      X.hold = 900;
      await press(p);
      await until(p, () => window.__slNext.directions().cards.at(-1).rows.filter((r) => r.state === 'now').length === 2, null, 'two designs are not under way');
      await host(p)('.nx-card.nx-dir.open [data-nx-dir="stop"]').click();
      const stopping = await newest(p);
      if (!/Stopping: “Warm paper” and “Quiet ink” are still being made…/.test(stopping.text) || stopping.buttons.some((b) => b.words === 'Stop')) throw new Error(`while stopping: ${stopping.text}`);
      await done(p, 'the run did not stop');
      X.hold = 0;
      let c = await newest(p);
      // (a direction whose name a design already has is named "name 2")
      const names = (await drafts()).map((x) => x.name);
      if (c.stop !== 'person' || c.rows.map((r) => r.state).join() !== 'made,made,idle' || (await drafts()).length !== before4 + 2 || !names.includes('Warm paper 2') || !names.includes('Quiet ink 2') || new Set(names).size !== names.length) throw new Error(`after Stop: ${j({ stop: c.stop, rows: c.rows.map((r) => r.state), names })}`);
      if (!c.text.includes('Its design is named “Warm paper 2”.') || c.rows[0].as !== 'Warm paper 2') throw new Error(`a direction whose name is taken: ${c.text}`);
      const told = 'Stopped. 2 of 3 designs were made. Not made: “Bright signal”.';
      if (c.text.indexOf(told) < 0 || c.text.indexOf(told) > c.text.indexOf('Three directions for the whole site') || !c.text.includes('“Make the one not made” uses up to 3 of your requests to Stardust this hour') || c.buttons.map((b) => `${b.words}${b.filled ? '*' : ''}`).join('|') !== 'Make the one not made*') throw new Error(`the card after Stop: ${j({ text: c.text, buttons: c.buttons })}`);
      await shot(p, '4-stopped');
      // the hour's refusal: the design is not made, its copy is not left, the card says the server's words first
      X.refuse = () => true;
      let from = sent.length;
      await press(p);
      await until(p, () => window.__slNext.directions().cards.at(-1).stop === 'refused' && !window.__slNext.directions().running, null, 'a refusal did not stop the run');
      X.refuse = null;
      c = await newest(p);
      const refused = `Stopped: ${RATE} 2 of 3 designs were made. Not made: “Bright signal”.`;
      if (c.text.indexOf(refused) < 0 || c.text.indexOf(refused) > c.text.indexOf('Three directions for the whole site') || c.rows[2].state !== 'failed' || c.rows[2].why !== RATE || c.rows[2].id || (await drafts()).length !== before4 + 2) throw new Error(`after a refusal: ${j({ text: c.text, row: c.rows[2], drafts: (await drafts()).length })}`);
      if (sent.slice(from).filter((x) => x.route === 'design/draft/remove').length !== 1) throw new Error('the copy of a direction that was refused was not taken away');
      await shot(p, '4-refused');
      // pressed again: made
      from = sent.length;
      await press(p);
      // (the card was done before the press too: what is waited for is the direction made)
      await until(p, () => {
        const d = window.__slNext.directions();
        return !d.running && d.cards.at(-1).rows.every((r) => r.state === 'made');
      }, null, 'the direction left was not made');
      c = await newest(p);
      if (c.rows.some((r) => r.state !== 'made') || c.stop || (await drafts()).length !== before4 + 3 || asksOf(sent, from).filter((x) => !x.body.checked).length !== 1 || c.buttons.some((b) => /Make/.test(b.words))) throw new Error(`after the second press: ${j({ rows: c.rows.map((r) => r.state), stop: c.stop })}`);
      // a refusal of a design's measure: that design is made, the rest is stopped; then the day's budget, said in the server's words
      await site(p).click();
      await ask(p, ASKS);
      await openCard(p);
      await go(p).waitFor({ timeout: T(5) });
      X.refuseLook = true;
      await press(p);
      await until(p, () => window.__slNext.directions().cards.at(-1).stop === 'refused' && !window.__slNext.directions().running, null, 'a refused measure did not stop the run');
      X.refuseLook = false;
      c = await newest(p);
      if (c.rows.map((r) => r.state).join() !== 'made,made,idle' || c.text.indexOf(`Stopped: ${RATE} 2 of 3 designs were made. Not made: “Bright signal”.`) < 0) throw new Error(`after a refused measure: ${j({ rows: c.rows.map((r) => r.state), text: c.text })}`);
      X.refuse = () => 'day-cap';
      await press(p);
      await until(p, () => window.__slNext.directions().cards.at(-1).rows[2].state === 'failed' && !window.__slNext.directions().running, null, 'the day’s budget did not stop the run');
      X.refuse = null;
      c = await newest(p);
      if (c.stop !== 'refused' || c.rows[2].why !== DAY || c.text.indexOf(`Stopped: ${DAY} 2 of 3 designs were made. Not made: “Bright signal”.`) < 0) throw new Error(`after the day's budget: ${j({ stop: c.stop, row: c.rows[2], text: c.text })}`);
      clean(problems, 'problems with Stop and a refusal');
    });

    await step('as found the draft the request started is the first design; what the model wrote is drawn as text, a fifth direction is not taken', async () => {
      // none chosen: the request starts a draft, as any first change does, and is sent to it with open
      await (await menuButton(p)).click();
      await p.locator('.nx-site-menu [data-m="found"]').click();
      await until(p, () => !window.__slNext.designs().chosen && !window.__slNext.designs().choosing, null, 'no design is chosen: not so');
      await site(p).click();
      const before5 = await drafts();
      // (a model's name with a tag and with what would end a comment in CSS: the card shows the name the design will have)
      const RAW = 'Loud <img src=x> */ body{display:none} /*';
      const LOUD = 'Loud img src=x bodydisplay:none';
      X.answer = (body) => (body.open === true ? { say: 'Five <b>ways</b>.', changed: false, directions: [{ name: RAW, line: 'a <i>line</i>', brief: 'Set the brand colour to #112233' }, { name: 'A name that runs on and on, far over the forty characters a name may have', line: '', brief: 'Set the brand colour to #223344' }, { name: `${LOUD}/`, line: 'named as the first, once cleaned', brief: 'Set the brand colour to #999999' }, { name: 'Third', line: 'x', brief: 'Set the brand colour to #334455' }, { name: 'Fourth', line: 'x', brief: 'Set the brand colour to #445566' }, { name: 'Fifth', line: 'x', brief: 'Set the brand colour to #556677' }] } : null);
      let from = sent.length;
      await ask(p, 'Four designs for the whole site: bolder');
      X.answer = null;
      const started = (await drafts()).filter((x) => !before5.some((y) => y.id === x.id));
      const opened = asksOf(sent, from).filter((x) => x.body.open === true);
      let c = await newest(p);
      if (started.length !== 1 || opened.length !== 1 || opened[0].body.id !== started[0].id || !c.fresh || c.base !== started[0].id) throw new Error(`the request as found: ${j({ started: started.map((x) => x.name), opened: opened.length, fresh: c.fresh })}`);
      if (c.rows.map((r) => r.name).join('|') !== `${LOUD}|A name that runs on and on, far over the|Third|Fourth` || !c.text.includes('Four directions for the whole site') || !c.text.includes('Five <b>ways</b>.') || !c.text.includes('a <i>line</i>') || !c.text.includes('up to 12 of your requests to Stardust this hour') || await host(p)('.nx-card.nx-dir img, .nx-card.nx-dir i:not([class]), .nx-card.nx-dir .nx-plain b').count()) throw new Error(`what the model wrote: ${j({ rows: c.rows.map((r) => r.name), text: c.text })}`);
      from = sent.length;
      await press(p);
      await done(p, 'the four designs were not made');
      c = await newest(p);
      const all = await drafts();
      const base = all.find((x) => x.id === started[0].id);
      const copies = all.filter((x) => x.from === base.id);
      // the copies were made of the draft as it was, then the first direction in the draft itself, which has its name
      const order = sent.slice(from).filter((x) => x.route === 'design/draft/new' || (x.route === 'design/draft/ask' && !x.body.checked) || x.route === 'design/draft/rename').map((x) => `${x.route.split('/').pop()}${x.body.id === base.id ? ':base' : ''}`);
      const hidden = await p.evaluate(() => [...document.querySelectorAll('.sl-bd-node[data-node^="design:"] iframe')].filter((f) => f.contentDocument?.body && getComputedStyle(f.contentDocument.body).display === 'none').length);
      if (hidden || all.some((x) => /[*/{}@;<>\\]/.test(x.name))) throw new Error(`a model's name reached a frame or was kept as it came: ${j({ hidden, names: all.map((x) => x.name) })}`);
      if (c.rows.some((r) => r.state !== 'made') || base.name !== LOUD || copies.length !== 3 || all.length !== before5.length + 4 || order.at(-2) !== 'ask:base' || order.at(-1) !== 'rename:base' || order.filter((x) => x === 'new').length !== 3) throw new Error(`the designs as found: ${j({ rows: c.rows.map((r) => [r.name, r.state, r.why]), base: base.name, copies: copies.length, order })}`);
      await until(p, (n) => window.__slNext.designs().designs.length === n && window.__slNext.designs().designs.every((x) => x.read === 'ok' && x.frame === 'ready'), all.length, 'the designs are not drawn');
      const d = await ds(p);
      const drew = [base, ...copies].map((x) => brand(d.designs.find((y) => y.id === x.id)?.css)).sort();
      if (drew.join() !== ['#112233', '#223344', '#334455', '#445566'].join() || await p.locator('.sl-bd-node .sl-bd-lbl img, .nx-site-menu img').count()) throw new Error(`each design's own colour: ${j(drew)}`);
      clean(problems, 'problems as found');
    });

    await step('after a reload nothing is started again: a direction that was being made says so, and the rest waits for a press', async () => {
      await site(p).click();
      await (await menuButton(p)).click();
      await p.locator(`.nx-site-menu [data-m="draft"][data-id="${A}"]`).click();
      await until(p, (a) => window.__slNext.designs().chosen === a && !window.__slNext.designs().choosing, A, 'the first design was not chosen again');
      await site(p).click();
      await ask(p, ASKS);
      await go(p).waitFor({ timeout: T(5) });
      X.hold = 4000;
      await press(p);
      await until(p, () => window.__slNext.directions().cards.at(-1).rows.filter((r) => r.state === 'now' && r.id).length === 2, null, 'two designs are not under way');
      const n = (await drafts()).length;
      X.hold = 0;
      const from = sent.length;
      await view(p, n, A);
      const c = await newest(p);
      if (c.state !== 'done' || c.stop !== 'reload' || c.rows.map((r) => r.state).join() !== 'unknown,unknown,idle' || (await dir(p)).running) throw new Error(`the card after a reload: ${j({ state: c.state, stop: c.stop, rows: c.rows.map((r) => r.state) })}`);
      await openCard(p);
      const text = (await newest(p)).text;
      for (const w of ['The page was loaded again while the designs were being made: nothing was started again.', 'It was being made when the page was loaded again. See whether it is among the designs.', 'Make the one not made']) {
        if (!text.includes(w)) throw new Error(`the card after a reload does not say “${w}”: ${text}`);
      }
      if (sent.slice(from).some((x) => ['design/draft/new', 'design/draft/ask', 'design/draft/rename', 'design/draft/remove'].includes(x.route))) throw new Error(`the reload started work: ${j(sent.slice(from).map((x) => x.route))}`);
      clean(problems, 'problems after a reload');
      // the pictures in the light theme: the card that asks
      const light = await tab({ theme: 'light' });
      await view(light.p, n, A);
      await choose(light.p, A);
      await light.p.locator('.sl-bd-node[data-node="asis:site"] > .box').click();
      await ask(light.p, ASKS);
      // (the picture once the panel has come in and the card that asks is in sight)
      await openCard(light.p);
      await light.p.waitForFunction(() => {
        const r = document.getElementById('stardust-host').shadowRoot;
        const b = r.querySelector('.nx-card.nx-dir.open [data-nx-dir="go"]')?.getBoundingClientRect();
        return !r.querySelector('.nx-panel').classList.contains('nx-in') && !!b && b.bottom <= innerHeight && b.top >= 0;
      }, null, { timeout: T(10) });
      await shot(light.p, '6-offer-light');
      await light.p.locator('.sl-bd-tools button[data-t="ask:menu"]').click();
      const rows = await light.p.evaluate(() => [...document.querySelectorAll('.sl-bd-menu button')].map((b) => b.textContent));
      if (rows.join('|') !== 'Change the site’s design|Several designs from one requesttwo to four, each a design of its own') throw new Error(`the Ask's choices on the site as it is: ${j(rows)}`);
      await shot(light.p, '6-choices-light');
      const before6 = light.sent.length;
      await light.p.locator('.sl-bd-menu button[data-m="designs"]').click();
      const typed = await light.p.evaluate(() => document.getElementById('stardust-host').shadowRoot.querySelector('.nx-ask textarea')?.value);
      if (typed !== 'Three designs for the whole site: ') throw new Error(`the words put in the ask: ${j(typed)}`);
      if (asksOf(light.sent, before6).length || (await light.p.evaluate(() => window.__slNext.system().busy))) throw new Error('the choice sent something');
      clean(light.problems, 'problems in the light theme');
    });

    await step('with the switch off the same words are today’s request: no open, no card, today’s measure; a phone keeps today’s interface', async () => {
      const off = await tab({ ui: null });
      await off.p.goto(`${MINE}/blocks?sl-system=${A}`);
      await tags(off.p);
      await off.p.waitForFunction(() => {
        const s = window.__slSystem?.state;
        return !!s && s.nodes.filter((n) => n.kind === 'ptype').length === 2 && (s.frames.match(/live|still/g) || []).length === 2;
      }, null, { timeout: T(40) });
      const r = await off.p.evaluate((w) => window.__slSystem.ask(w), ASKS);
      const calls = asksOf(off.sent, 0);
      const today = (m) => ({ frames: m.frames, changed: m.changed, targets: m.targets, left: m.left, elsewhere: m.elsewhere });
      const odd = calls.filter((x) => 'open' in x.body || 'on' in x.body || 'n' in x.body || (x.body.checked && x.raw !== JSON.stringify({ ...x.body, checked: today(x.body.checked) })));
      const st = await off.p.evaluate(() => ({ next: !!window.__slNext, nx: document.getElementById('stardust-host').shadowRoot.querySelectorAll('[class*="nx-"]').length }));
      if (!r || !calls.length || odd.length || st.next || st.nx) throw new Error(`today's request: ${j({ r: !!r, calls: calls.map((x) => Object.keys(x.body)), st })}`);
      clean(off.problems, 'problems with the switch off');
      const ph = await tab({ width: 480, height: 900 });
      await ph.p.goto(`${MINE}/blocks?sl-system=${A}&sl-root=redesign`);
      await tags(ph.p);
      const small = await ph.p.evaluate(() => ({ ui: window.__stardustLive.ui, next: !!window.__slNext }));
      if (small.ui !== 'now' || small.next) throw new Error(`a phone: ${j(small)}`);
      clean(ph.problems, 'problems on a phone');
    });
  } finally {
    for (const ctx of made) await ctx.close().catch(() => {});
    await api.stop();
  }
}
