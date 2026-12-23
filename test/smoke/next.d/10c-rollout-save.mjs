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
// Roll out to the page types, save for the developers (docs/NEXT.md, "next-10c-rollout-save"). The steps need a design's board
// with page types, so this file brings a server of its own, on the eleventh port after next.mjs's. Each design is a draft made
// through the server's own routes, with page types whose examples are the smoke's own pages (/blocks, /demo, /line, /line-c);
// the board is opened from /line-b, which is no type's example ("Also this page"). The design routes are for an Edge Delivery
// site: these pages are served here, so their address goes to them as one's (as run.mjs's skills step does). A page's document
// as authored (<path>.plain.html, which the overlay reads in the browser before it asks for a page to be redrawn) is given by
// this file. The fake model answers a migration with the page's own document, less a paragraph that holds MIGRATE_DROPS
// (server.mjs): /line has one, so its page comes back with something to look at. A save needs GitHub access, which the
// smoke's server never has: its own answer is the refusal; the plan, the write and what is kept after it are answered by this
// file, the same for both interfaces, and what each interface sends for them is compared.
import path from 'node:path';
import { startApi } from '../harness.mjs';

const EDS = 'https://main--smoke--owner.aem.page/line-b';
const PLAIN = {
  '/blocks': '<div><h2>A teaser of the blocks</h2><p>These words stay as they were.</p></div>',
  '/demo': '<div><h1>A demo page of five words</h1><p>This page says its own words.</p></div>',
  '/line': '<div><h1>A heading</h1><p>This sentence stays where it was.</p><p>This sentence goes away when redrawn.</p></div>',
  '/line-b': '<div><h1>A heading</h1><p>This page is no type\'s example.</p></div>',
  '/line-c': '<div><h1>A heading</h1><p>The fourth page type has these words.</p></div>',
};
const BRANCH = 'sl-design-a-deeper-red';
const PR = 'https://github.com/owner/smoke/pull/7';

export default async function rolloutSave({ browser, step: run, before, watch, up, API, OUT, T }) {
  // (while a step is written: NEXT_GO_ON=1, a step that fails does not stop the steps after it; NEXT_10C=7,8, only the
  // steps of these numbers run. Neither is set in a run that counts)
  const wanted = (process.env.NEXT_10C || '').split(',').map(Number).filter(Boolean);
  let nth = 0;
  const step = async (label, fn) => {
    nth += 1;
    if (wanted.length && !wanted.includes(nth)) return;
    try {
      await run(label, fn);
    } catch (e) {
      if (!process.env.NEXT_GO_ON) throw e;
    }
  };
  const port = Number(new URL(API).port) + 11;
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
  // a design with a colour and its page types
  const draft = async (name, types) => {
    const d = await post('design/draft/new', { name, empty: true });
    const id = d.draft.id;
    await post('design/draft/change', { id, note: 'what the smoke starts from', changes: [{ token: 'color.brand', value: '#ffffff', type: 'color' }, { pageTypes: types }] });
    return id;
  };
  const THREE = [{ name: 'Blocks', example: '/blocks' }, { name: 'Demo', example: '/demo' }, { name: 'Line', example: '/line' }];
  const FOUR = [...THREE, { name: 'Line c', example: '/line-c' }];
  // A window of its own: the switch as asked (null: today's interface), a theme. Its design routes get the site's address;
  // what it sends is kept (`sent`). `rule(route, path)` may answer a call in the server's place: it returns { status, body },
  // or nothing to let the call through. With `hold.on` a call to redraw a page waits until `release(path)` (or `release()`)
  const TABS = new Map();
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
    // (where an error of the overlay came from, for the message of the step that meets it)
    p.on('pageerror', (e) => {
      if (/\/(overlay|capture)\.js/.test(e.stack || '')) problems.push(`at ${(e.stack || '').split('\n').slice(1, 7).map((l) => l.trim().replace(/^at /, '').replace(/\(?http[^ ]*\/(overlay|capture)\.js/, '$1.js').replace(/\)$/, '')).join(' < ')}`);
    });
    const sent = [];
    const hold = { on: false, only: '', waiting: new Map(), flying: 0, most: 0 };
    const t = { p, problems, sent, hold, rule: null };
    // (the calls of the page that have no answer yet, for the message of a board that did not come)
    const flight = new Map();
    p.on('request', (r) => {
      if (r.url().startsWith(`${MINE}/api/`)) flight.set(r, Date.now());
    });
    for (const end of ['requestfinished', 'requestfailed']) p.on(end, (r) => flight.delete(r));
    TABS.set(p, { problems, flight });
    t.release = (pth) => {
      for (const [k, go] of [...hold.waiting]) {
        if (pth && k !== pth) continue;
        hold.waiting.delete(k);
        go();
      }
    };
    await p.route(`${MINE}/**/*.plain.html`, (rt) => {
      const at = new URL(rt.request().url()).pathname.replace(/\.plain\.html$/, '');
      return Object.hasOwn(PLAIN, at) ? rt.fulfill({ status: 200, contentType: 'text/html', body: PLAIN[at] }) : rt.fulfill({ status: 404, body: '' });
    });
    await p.route(`${MINE}/api/**`, async (rt) => {
      const route = new URL(rt.request().url()).pathname.slice(5);
      if (rt.request().method() !== 'POST' || !/^(design\/|pages\/design$)/.test(route)) return rt.continue();
      const body = JSON.parse(rt.request().postData() || '{}');
      sent.push({ route, body });
      if (route === 'design/draft/migrate') {
        hold.flying += 1;
        hold.most = Math.max(hold.most, hold.flying);
        if (hold.on && (!hold.only || hold.only === body.path)) {
          await new Promise((go) => {
            hold.waiting.set(body.path, go);
          });
        }
        hold.flying -= 1;
      }
      const own = t.rule ? await t.rule(route, body) : null;
      if (own) return rt.fulfill({ status: own.status || 200, contentType: 'application/json', body: j(own.body) }).catch(() => {});
      return rt.continue({ postData: JSON.stringify({ ...body, url: EDS }) }).catch(() => {});
    });
    return t;
  };
  // the problems a step makes on purpose are not problems: a call this file answers with a failure
  const clean = (problems, what, meant = /^$/) => {
    const real = problems.filter((x) => !/no usage data key/.test(x) && !meant.test(x));
    problems.length = 0;
    if (real.length) throw new Error(`${what}: ${real.join('; ')}`);
  };
  const shot = (p, name) => p.screenshot({ path: path.join(OUT, `10c-${name}.png`) }).catch(() => {});
  const host = (p) => (s) => p.locator(`#stardust-host ${s}`);
  const sys = (p) => p.evaluate(() => window.__slNext.system());
  const until = (p, fn, arg, what) => p.waitForFunction(fn, arg, { timeout: T(40) }).catch(async () => {
    const s = await sys(p).catch(() => null);
    throw new Error(`${what}: ${j({ state: s?.state, roll: s?.roll, design: s?.design }).slice(0, 1400)}`);
  });
  const rows = (s) => s.roll.map((r) => `${r.type || r.kind}:${r.state}`).join(' ');
  // a design's board, opened from a page that is no type's example: its page types' frames there, what the card reads read
  const board = async (p, id, { types = 3, reads = 'ok' } = {}) => {
    await p.goto(`${MINE}/line-b?sl-system=${id}`);
    await p.addScriptTag({ url: `${MINE}/capture.js` });
    await p.addScriptTag({ url: `${MINE}/overlay.js` });
    await up(p);
    await p.waitForFunction((k) => {
      const s = window.__slSystem?.state;
      return !!s && s.nodes.filter((n) => n.kind === 'ptype').length === k && /^(live|still|-)+$/.test(s.frames) && (s.frames.match(/live|still/g) || []).length >= 1;
    }, types, { timeout: T(40) }).catch(async () => {
      const k = TABS.get(p);
      const waiting = [...(k?.flight || [])].map(([r, at]) => `${new URL(r.url()).pathname.slice(5)} ${Math.round((Date.now() - at) / 1000)} s`);
      throw new Error(`the design's board did not come: ${j(await p.evaluate(() => window.__slSystem?.state).catch(() => null)).slice(0, 700)}; calls with no answer yet: ${j(waiting)}; problems: ${j(k?.problems || [])}`);
    });
    if (reads) await until(p, (want) => window.__slNext?.system().design?.reads.pages === want, reads, 'the card did not read the pages redrawn before');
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
  // the design's card, opened by a press on it (the panel first, by its key)
  const openCard = async (p) => {
    if (!(await p.evaluate(() => window.__slNext.panel().open))) {
      await host(p)('.nx-bar [data-n="changes"]').click();
      await p.locator('#stardust-host .nx-panel.open').waitFor({ timeout: T(5) });
    }
    if (!(await sys(p)).design.open) await host(p)('.nx-card.nx-design').click();
    await until(p, () => window.__slNext.system().design.open, null, 'the design\'s card did not open');
  };
  const card = (p) => p.evaluate(() => {
    const el = document.getElementById('stardust-host').shadowRoot.querySelector('.nx-card.nx-design');
    const text = (x) => (x ? x.textContent.replace(/\s+/g, ' ').trim() : '');
    const all = (s) => [...(el?.querySelectorAll(s) || [])];
    return {
      first: el?.parentNode.firstElementChild === el,
      open: !!el?.classList.contains('open'),
      answer: all('.nx-answer > *').map((x) => x.className.split(' ').find((c) => /^nx-(did|roll-fault|roll-rows|roll-left|roll-grey|roll-act|roll-told)$/.test(c)) || x.className),
      did: text(el?.querySelector('.nx-did')),
      faults: all('.nx-roll-fault').map(text),
      rows: all('.nx-roll-row').map((x) => ({ name: text(x.querySelector('.nx-roll-name b')), path: text(x.querySelector('.nx-roll-name span')), state: text(x.querySelector('.nx-roll-st')), why: text(x.querySelector('.nx-roll-why')), on: x.classList.contains('nx-roll-on'), inPanel: !!x.closest('.nx-panel') && x.getBoundingClientRect().left >= x.closest('.nx-panel').getBoundingClientRect().left, found: [...x.querySelectorAll('.nx-roll-found li')].map(text), act: text(x.querySelector('.nx-roll-act .nx-btn')) })),
      plan: all('.nx-roll-plan').map(text),
      grey: text(el?.querySelector('.nx-roll-grey')),
      left: text(el?.querySelector('.nx-roll-left')),
      told: text(el?.querySelector('.nx-roll-told')),
      way: text(el?.querySelector('.nx-way-word')),
      buttons: all('.nx-btn').map((b) => `${text(b)}${b.classList.contains('fill') ? '*' : ''}`),
      live: all('.nx-live').map(text),
      note: text(el?.querySelector('.nx-roll-note')),
      saved: text(el?.querySelector('.nx-roll-saved')),
      details: all('.nx-details-in p').map(text),
      link: el?.querySelector('.nx-details-in a')?.getAttribute('href') || '',
      cov: text(el?.querySelector('.nx-roll-cov')),
      covList: all('.nx-roll-cov-list li').map(text),
      fold: text(el?.querySelector('.nx-fold-line')),
      count: text(el?.querySelector('.nx-fold-count')),
      html: el?.innerHTML || '',
    };
  });
  const press = (p, what, pth) => host(p)(`.nx-card.nx-design [data-nx-roll="${what}"]${pth ? `[data-path="${pth}"]` : ''}`).click();
  // a press made by code, as a script or a move of the agent would make one
  const byCode = (p, what) => p.evaluate((w) => document.getElementById('stardust-host').shadowRoot.querySelector(`.nx-card.nx-design [data-nx-roll="${w}"]`).click(), what);
  const of = (sent, route) => sent.filter((x) => x.route === route);
  // Everything the page asked for so far has reached `sent`: two frames pass in the page (a click made in a timer or at the
  // next frame has run), then a call of its own goes the same way as the overlay's and is answered. Wait, then count
  const settle = (t) => t.p.evaluate(async (u) => {
    await new Promise((ok) => {
      requestAnimationFrame(() => requestAnimationFrame(ok));
    });
    await fetch(u, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ smoke: 'settled' }) }).catch(() => {});
  }, `${MINE}/api/design/drafts`);
  // what the page asked for, of the calls that redraw, approve, delete, read the design before a press, plan a save or write it
  const asked = (t) => ({ approve: of(t.sent, 'design/draft/page/approve').length, remove: of(t.sent, 'design/draft/page/remove').length, migrate: of(t.sent, 'design/draft/migrate').length, read: of(t.sent, 'design/draft').length, plan: of(t.sent, 'design/draft/push/plan').length, write: of(t.sent, 'pages/design').length });
  // the pages the server holds for a design
  const held = async (id) => (await post('design/draft/pages', { id })).pages.map((m) => `${m.path}:${m.status}:v${m.version}`).sort().join(' ');
  // what a call carries of its own: everything but what names the window that sent it
  const own = (body) => {
    const { sess, space, board: bd, ...rest } = body;
    return j(rest);
  };
  // the answers of a save, in the server's place (GitHub is not there): the plan, the write, what is kept
  const plan = (id, version, examples = []) => ({ name: 'A deeper red', branch: BRANCH, version, title: 'Design system: A deeper red', body: 'The design system, for review.', files: [{ path: 'design/DESIGN.md', content: '# A deeper red' }], examples });
  const saving = (id, version, write, examples) => (route) => {
    if (route === 'design/draft/push/plan') return { body: plan(id, version, examples) };
    if (route === 'pages/design') return write;
    if (route === 'design/draft/pushed') return { body: { pushed: { at: new Date().toISOString(), by: 'Sam', branch: BRANCH, pr: PR, version, via: 'server', examples: [] } } };
    return null;
  };
  const kept = {};

  try {
    const id = await draft('A deeper red', THREE);
    const t = await tab();
    const { p, problems, sent, hold } = t;

    await step('the design\'s card says what a roll-out will touch before the press; a press made by code starts nothing; a person\'s press redraws the page types two at a time, each row saying its state, with no toast and no page loaded', async () => {
      await board(p, id);
      await p.evaluate(() => {
        window.__smokeStayed = true;
      });
      const seen = await toasts(p);
      const s0 = await sys(p);
      if (rows(s0) !== 'Blocks:none Demo:none Line:none also:none' || s0.roll.at(-1).path !== '/line-b' || s0.state !== 'Draft of the system · 1 change' || s0.design.open || s0.design.first) throw new Error(`before anything: ${j({ rows: rows(s0), state: s0.state, design: s0.design })}`);
      await openCard(p);
      let c = await card(p);
      const says = 'A press makes 3 calls now, one for each page it redraws: the example of each of the 3 page types (Blocks, Demo and Line). Each is a draft kept with the design: no page of the site is written. It uses 3 of your requests to the model this hour.';
      const takes = 'Saving takes version 2 of the design, with the change it holds: no example is approved yet, so the developers get the design alone.';
      if (!c.first || !c.open || j(c.plan) !== j([says, takes]) || c.buttons.join('|') !== 'Redraw this page too|Save for the developers|Roll out to the page types*' || c.did || c.faults.length) throw new Error(`the card before the press: ${j({ first: c.first, plan: c.plan, buttons: c.buttons, did: c.did, faults: c.faults })}`);
      if (c.rows.map((r) => `${r.name} ${r.path} ${r.state}`).join('|') !== 'Blocks /blocks Not redrawn yet|Demo /demo Not redrawn yet|Line /line Not redrawn yet|Also this page /line-b Not redrawn yet' || !/^A roll-out redraws the example page of each page type/.test(c.grey)) throw new Error(`the rows before the press: ${j({ rows: c.rows, grey: c.grey })}`);
      // (the panel's own list of cards is the requests': the design's card is not one of them)
      if ((await p.evaluate(() => window.__slNext.panel().cards.length)) !== 1) throw new Error('the design\'s card is counted among the requests\' cards');
      await shot(p, '1-before-the-press');
      // a press made by code: nothing is read, nothing starts, for the roll-out, one page and the save alike
      await settle(t);
      const n0 = asked(t);
      await byCode(p, 'go');
      await byCode(p, 'one');
      await byCode(p, 'save');
      await settle(t);
      const after = await sys(p);
      if (j(asked(t)) !== j(n0) || after.design.run || after.design.saving || after.busy) throw new Error(`a press made by code started something: ${j({ before: n0, after: asked(t), run: after.design.run, saving: after.design.saving })}`);
      // a person's press: two at a time, the third waits
      hold.on = true;
      await press(p, 'go');
      await until(p, () => window.__slNext.system().design.run?.going === 2, null, 'the roll-out did not start two pages');
      await p.waitForFunction(() => true);
      if (hold.waiting.size !== 2 || of(sent, 'design/draft/migrate').length !== 2) throw new Error(`asked for at the start: ${j(of(sent, 'design/draft/migrate').map((x) => x.body.path))}`);
      let s = await sys(p);
      c = await card(p);
      if (rows(s) !== 'Blocks:now Demo:now Line:wait also:none' || !s.busy || j(c.live) !== j(['Redrawing Blocks and Demo, 2 of 3…']) || c.buttons.join('|') !== 'Stop|Redraw this page too' || c.plan.length || c.rows.some((r) => !r.inPanel)) throw new Error(`while it goes: ${j({ rows: rows(s), busy: s.busy, live: c.live, buttons: c.buttons })}`);
      // (the server was read first, once: the design's version and the pages it holds; a request on the design is held off meanwhile)
      if (of(sent, 'design/draft').length !== 1 || of(sent, 'design/draft/pages').length < 2) throw new Error(`before the roll-out the design was read ${of(sent, 'design/draft').length} times, its pages ${of(sent, 'design/draft/pages').length} times`);
      await shot(p, '2-rolling');
      t.release('/blocks');
      await until(p, () => {
        const r = window.__slNext.system().roll;
        return r[0].state === 'draft' && r[2].state === 'now';
      }, null, 'the third page did not start when the first was done');
      c = await card(p);
      if (j(c.live) !== j(['Redrawing Demo and Line, 3 of 3…']) || c.did !== 'Rolled out to 1 of the 3 page types') throw new Error(`with one done: ${j({ live: c.live, did: c.did })}`);
      hold.on = false;
      t.release();
      await until(p, () => !window.__slNext.system().design.run && !window.__slNext.system().busy, null, 'the roll-out did not end');
      s = await sys(p);
      c = await card(p);
      if (rows(s) !== 'Blocks:draft Demo:draft Line:look also:none' || hold.most !== 2 || c.did !== 'Rolled out to the three page types' || c.faults.length || c.way !== '3 to review') throw new Error(`when it ended: ${j({ rows: rows(s), most: hold.most, did: c.did, faults: c.faults, way: c.way })}`);
      if (c.rows[2].state !== 'A draft · 1 to look at' || !/^Each type's example page is redrawn with the design, as a draft\. The other pages of these page types follow when the site's developers run it; Stardust hands them these examples once approved\.$/.test(c.grey) || /\d+ pages/.test(c.grey)) throw new Error(`the rows and the paragraph after: ${j({ rows: c.rows.map((r) => r.state), grey: c.grey })}`);
      if (c.buttons.join('|') !== 'Redraw this page too|Save for the developers*' || !/^Draft of the system · 1 change · 3 page types redrawn( · \d+ to look at)?$/.test(s.state)) throw new Error(`the buttons and the state after: ${j({ buttons: c.buttons, state: s.state })}`);
      // each call is today's: the design, the page, its document as the browser read it; each page is drawn under its type
      const calls = of(sent, 'design/draft/migrate');
      if (calls.length !== 3 || calls.some((x) => x.body.id !== id || x.body.html !== PLAIN[x.body.path]) || calls.map((x) => x.body.path).join() !== '/blocks,/demo,/line') throw new Error(`what was asked for: ${j(calls.map((x) => [x.body.path, (x.body.html || '').length]))}`);
      kept.migrate = calls[0].body;
      const nodes = await p.evaluate(() => window.__slSystem.state.nodes.filter((n) => n.kind === 'mpage').map((n) => `${n.id}<${n.parent}`).sort());
      if (nodes.join() !== 'mpage:/blocks<ptype:/blocks,mpage:/demo<ptype:/demo,mpage:/line<ptype:/line') throw new Error(`the frames of the pages redrawn: ${nodes.join()}`);
      if ((await seen()).length || !(await p.evaluate(() => window.__smokeStayed === true))) throw new Error(`a toast was drawn, or a page was loaded: ${j(await seen())}`);
      await shot(p, '3-rolled-out');
      clean(problems, 'problems');
    });

    await step('what a roll-out could not do stands right under the card\'s first words, open and folded: a refusal for the hour stops it, a page that failed says why in the server\'s words and offers "Try again", Stop leaves the rest not started; after a reload nothing starts by itself', async () => {
      const id2 = await draft('Four types', FOUR);
      await board(p, id2, { types: 4 });
      await openCard(p);
      // the hour's requests are used up at the first page: the page under way ends, the others are not started
      const hour = 'That is 30 requests to the model in an hour, the most one person can make: the next one can go in 12 minutes.';
      t.rule = (route, body) => (route === 'design/draft/migrate' && body.path === '/blocks' ? { status: 429, body: { error: hour, code: 'rate' } } : null);
      await press(p, 'go');
      await until(p, () => !window.__slNext.system().design.run && window.__slNext.system().roll[0].state === 'failed', null, 'the refused roll-out did not end');
      let s = await sys(p);
      let c = await card(p);
      if (rows(s) !== 'Blocks:failed Demo:draft Line:none Line c:none also:none' || of(sent, 'design/draft/migrate').filter((x) => x.body.id === id2).length !== 2) throw new Error(`after the refusal: ${j({ rows: rows(s), asked: of(sent, 'design/draft/migrate').filter((x) => x.body.id === id2).map((x) => x.body.path) })}`);
      if (c.did !== 'Rolled out to 1 of the 4 page types' || j(c.faults) !== j([`Blocks could not be redrawn: ${hour}`, 'Stopped: Line and Line c were not started.']) || c.answer.slice(0, 3).join() !== 'nx-did,nx-roll-fault,nx-roll-fault') throw new Error(`what the card says first: ${j({ did: c.did, faults: c.faults, answer: c.answer })}`);
      if (c.rows[0].act !== 'Try again' || c.rows[0].why !== hour || c.plan[0] !== 'A press makes 3 calls now, one for each page it redraws: the example of Blocks, Line and Line c, 3 of the 4 page types. Each is a draft kept with the design: no page of the site is written. It uses 3 of your requests to the model this hour.') throw new Error(`the row that failed, and what the next press will touch: ${j({ row: c.rows[0], plan: c.plan })}`);
      // a page that fails with markup in the server's words; Stop while two are under way: the fourth is not started
      t.rule = (route, body) => (route === 'design/draft/migrate' && body.path === '/line' ? { status: 502, body: { error: 'The <b>model</b> is away' } } : null);
      hold.on = true;
      await press(p, 'go');
      await until(p, () => window.__slNext.system().design.run?.going === 2, null, 'the second roll-out did not start two pages');
      await press(p, 'stop');
      await until(p, () => window.__slNext.system().design.run?.stop === 'person', null, 'Stop was not taken');
      c = await card(p);
      if (j(c.live) !== j(['Stopping: Blocks and Line are still being redrawn…']) || c.buttons.includes('Stop')) throw new Error(`while it stops: ${j({ live: c.live, buttons: c.buttons })}`);
      hold.on = false;
      t.release();
      await until(p, () => !window.__slNext.system().design.run, null, 'the stopped roll-out did not end');
      t.rule = null;
      s = await sys(p);
      c = await card(p);
      if (rows(s) !== 'Blocks:draft Demo:draft Line:failed Line c:none also:none' || s.busy) throw new Error(`after Stop: ${j({ rows: rows(s), busy: s.busy })}`);
      if (c.did !== 'Rolled out to 2 of the 4 page types' || j(c.faults) !== j(['Line could not be redrawn: The <b>model</b> is away.', 'Stopped: Line c was not started.']) || c.left !== 'Not redrawn for this version: Line and Line c.' || /<b>model<\/b>/.test(c.html) || c.answer.slice(0, 3).join() !== 'nx-did,nx-roll-fault,nx-roll-fault') throw new Error(`what the card says after Stop: ${j({ did: c.did, faults: c.faults, left: c.left, answer: c.answer })}`);
      await shot(p, '4-could-not');
      // folded, the same is said first
      await p.keyboard.press('Escape');
      await until(p, () => !window.__slNext.system().design.open, null, 'Escape did not fold the card');
      c = await card(p);
      if (!/^Line could not be redrawn: The <b>model<\/b> is away · Stopped: Line c was not started · Rolled out to 2 of the 4 page types$/.test(c.fold) || c.count !== '4 page types') throw new Error(`folded: ${j({ fold: c.fold, count: c.count })}`);
      await shot(p, '5-could-not-folded');
      // a reload: the rows are the server's, the page types not redrawn are named, and nothing is asked for again
      const n0 = of(sent, 'design/draft/migrate').length;
      await board(p, id2, { types: 4 });
      await openCard(p);
      s = await sys(p);
      c = await card(p);
      if (rows(s) !== 'Blocks:draft Demo:draft Line:none Line c:none also:none' || s.design.run || s.busy || of(sent, 'design/draft/migrate').length !== n0 || c.left !== 'Not redrawn for this version: Line and Line c.' || !c.buttons.includes('Roll out to the page types*')) throw new Error(`after the reload: ${j({ rows: rows(s), run: s.design.run, asked: of(sent, 'design/draft/migrate').length - n0, left: c.left, buttons: c.buttons })}`);
      // the test's hold: a press then starts one page type, and says so before
      await p.evaluate(() => window.__slNext.rollHold(1));
      c = await card(p);
      if (!/^A press makes 1 call now, one for each page it redraws: the example of Line, 1 of the 4 page types\./.test(c.plan[0])) throw new Error(`held to one page type: ${j(c.plan)}`);
      await p.evaluate(() => window.__slNext.rollHold(0));
      // the day's budget is used up at one page: the run stops as for the hour, and the page under way ends by itself
      const day = 'Stardust has used its model budget for today, for everyone: it is free again at midnight UTC, in 3 hours.';
      t.rule = (route, body) => (route === 'design/draft/migrate' && body.path === '/line' ? { status: 503, body: { error: day, code: 'day-cap' } } : null);
      hold.on = true;
      hold.only = '/line-c';
      await press(p, 'go');
      await until(p, () => window.__slNext.system().design.run?.stop === 'refused' && window.__slNext.system().roll[2].state === 'failed', null, 'the day\'s refusal did not stop the roll-out');
      c = await card(p);
      if (j(c.live) !== j(['Stopping: Line c is still being redrawn…']) || c.rows[2].why !== day) throw new Error(`stopped by the day's refusal: ${j({ live: c.live, row: c.rows[2] })}`);
      hold.on = false;
      hold.only = '';
      t.release();
      await until(p, () => !window.__slNext.system().design.run && window.__slNext.system().roll[3].state === 'draft', null, 'the page under way did not end');
      t.rule = null;
      await press(p, 'go');
      await until(p, () => !window.__slNext.system().design.run && window.__slNext.system().design.first === 'Rolled out to the four page types', null, 'the rest was not rolled out');
      clean(problems, 'problems', /^API (429|502|503) on design\/draft\/migrate$/);
    });

    await step('"Also this page" and a page type\'s own tool each redraw one page as a row; Approve is the frame\'s state and one line of the card; a page deleted is "Not started" again', async () => {
      await board(p, id);
      await openCard(p);
      const seen = await toasts(p);
      await press(p, 'one', '/line-b');
      await until(p, () => window.__slNext.system().roll.at(-1).state === 'draft' && !window.__slNext.system().design.run, null, '"Also this page" was not redrawn');
      const also = await p.evaluate(() => window.__slSystem.state.nodes.find((n) => n.id === 'mpage:/line-b')?.parent);
      if (!/^system:/.test(also || '')) throw new Error(`the frame of the page redrawn: ${also}`);
      // today's hook for tests, and the page type's own tool with its new words
      await p.evaluate(() => window.__slBoard.select('ptype:/blocks'));
      const tip = await p.locator('.sl-bd-tools [data-t="migrate"]').getAttribute('data-tip');
      await settle(t);
      const n0 = of(sent, 'design/draft/migrate').length;
      const answered = p.waitForResponse((r) => r.url().endsWith('/api/design/draft/migrate'), { timeout: T(30) });
      await p.locator('.sl-bd-tools [data-t="migrate"]').click();
      await answered;
      await until(p, () => window.__slNext.system().roll[0].state === 'draft' && !window.__slNext.system().design.run && window.__slNext.system().design.open, null, 'the page type\'s tool did not redraw its page in the card');
      await p.evaluate(() => window.__slBoard.select(`system:${window.__slNext.system().draft}`));
      const save = await p.locator('.sl-bd-tools [data-t="push"]').getAttribute('data-tip');
      await settle(t);
      if (tip !== 'Redraw its page in this design' || save !== 'Save for the developers' || of(sent, 'design/draft/migrate').length !== n0 + 1) throw new Error(`the tools' words: ${j({ tip, save })}`);
      // (the root's frame selected: the site's own card is the open one; the design's card is opened again by a press)
      await openCard(p);
      // a row's name selects its frame; its row is lit and says what its frame says
      await press(p, 'row', '/line');
      await until(p, () => window.__slNext.board().sel === 'mpage:/line', null, 'a press on a row\'s name did not select its frame');
      let c = await card(p);
      if (!c.open || !c.rows[2].on || !c.rows[2].found.some((x) => /^Redrawn: 1 of the page's sentences are not there any more/.test(x))) throw new Error(`the row of the selected frame: ${j(c.rows[2])}`);
      // Approve on the frame's toolbar
      await press(p, 'row', '/blocks');
      await until(p, () => window.__slNext.board().sel === 'mpage:/blocks', null, 'the redrawn Blocks page was not selected');
      await p.locator('.sl-bd-tools [data-t="approve"]').click();
      await until(p, () => window.__slNext.system().roll[0].state === 'approved', null, 'Approve did not reach the row');
      c = await card(p);
      const what = await p.evaluate(() => window.__slNext.board().frames.find((f) => f.id === 'mpage:/blocks').what);
      if (c.told !== 'Approved: Blocks goes to the developers with the design, as its page type\'s example.' || what !== 'approved' || c.way !== '3 to review' || !/1 approved example goes with it\.$/.test(c.plan.at(-1))) throw new Error(`after Approve: ${j({ told: c.told, what, way: c.way, plan: c.plan })}`);
      // a page deleted with its frame's tool is gone from the server: its row is "Not started" again
      await press(p, 'row', '/line-b');
      await until(p, () => window.__slNext.board().sel === 'mpage:/line-b', null, 'the page redrawn too was not selected');
      await p.locator('.sl-bd-tools [data-t="del"]').click();
      await until(p, () => window.__slNext.system().roll.at(-1).state === 'none', null, 'the deleted page is still a row that is drawn');
      if ((await seen()).length) throw new Error(`a toast was drawn: ${j(await seen())}`);
      await shot(p, '6-rows');
      clean(problems, 'problems');
    });

    await step('"Save for the developers" is today\'s push: without access the server\'s words stand under the button and no write is asked for; a save not confirmed and one that failed each end the card\'s work and say which; saved, the card says so with today\'s words behind "Details", the toolbar\'s line and the state', async () => {
      const seen = await toasts(p);
      await p.evaluate(() => window.__slBoard.select(null));
      await openCard(p);
      // the smoke's server has no GitHub access to the site: its own refusal
      await press(p, 'save');
      await until(p, () => window.__slNext.system().design.said?.kind === 'failed' && !window.__slNext.system().design.saving, null, 'the refusal did not end the card\'s work');
      let c = await card(p);
      if (!/^Not saved\. Pushing a design system needs push access to owner\/smoke: /.test(c.note) || of(sent, 'pages/design').length || !c.buttons.includes('Save for the developers*')) throw new Error(`the refusal: ${j({ note: c.note, writes: of(sent, 'pages/design').length, buttons: c.buttons })}`);
      await shot(p, '7-refused');
      // not confirmed: the card's work ends, it says which, nothing is kept
      t.rule = saving(id, 2, { body: { error: 'Not confirmed.', code: 'not_confirmed' } }, [{ type: 'Blocks', path: '/blocks', file: 'design/examples/blocks.html' }]);
      await press(p, 'save');
      await until(p, () => window.__slNext.system().design.said?.kind === 'declined' && !window.__slNext.system().design.saving, null, 'a save not confirmed did not end the card\'s work');
      c = await card(p);
      let s = await sys(p);
      if (c.note !== 'The save was not confirmed: nothing was written.' || c.saved || of(sent, 'design/draft/pushed').length || /^Saved/.test(s.state) || c.live.length) throw new Error(`not confirmed: ${j({ note: c.note, saved: c.saved, state: s.state })}`);
      // failed, with markup in the server's words
      t.rule = saving(id, 2, { status: 502, body: { error: 'GitHub said <i>no</i>' } }, []);
      await press(p, 'save');
      await until(p, () => /GitHub said/.test(window.__slNext.system().design.said?.words || '') && !window.__slNext.system().design.saving, null, 'a save that failed did not end the card\'s work');
      c = await card(p);
      await settle(t);
      if (c.note !== 'Not saved. GitHub said <i>no</i>.' || /<i>no<\/i>/.test(c.html) || c.saved || of(sent, 'design/draft/pushed').length) throw new Error(`failed: ${j({ note: c.note, saved: c.saved })}`);
      // written, but the record of it could not be kept and no pull request was opened: both are said first, not behind a fold
      const base = saving(id, 2, { body: { branch: BRANCH, pr: null, left: ['The pull request could not be opened: the branch has no changes against main.'] } }, [{ type: 'Blocks', path: '/blocks', file: 'design/examples/blocks.html' }]);
      t.rule = (route, body) => (route === 'design/draft/pushed' ? { status: 500, body: { error: 'The <b>store</b> is away' } } : base(route, body));
      await press(p, 'save');
      await until(p, () => !!window.__slNext.system().design.saved && !window.__slNext.system().design.saving, null, 'the save whose record failed did not end');
      c = await card(p);
      const undone = ['It was saved, but Stardust could not keep the record of it: The <b>store</b> is away. After a reload this design reads as not saved.', 'The pull request could not be opened: the branch has no changes against main.'];
      if (j(c.faults) !== j(undone) || c.answer.slice(0, 3).join() !== 'nx-did,nx-roll-fault,nx-roll-fault' || /<b>store<\/b>/.test(c.html) || c.saved !== 'Saved for the developers') throw new Error(`a save whose record failed: ${j({ faults: c.faults, answer: c.answer, saved: c.saved })}`);
      await p.keyboard.press('Escape');
      await until(p, () => !window.__slNext.system().design.open, null, 'Escape did not fold the card');
      if (!(await card(p)).fold.startsWith('It was saved, but Stardust could not keep the record of it')) throw new Error(`folded, a save whose record failed: ${(await card(p)).fold}`);
      await openCard(p);
      // saved
      const examples = [{ type: 'Blocks', path: '/blocks', file: 'design/examples/blocks.html' }];
      t.rule = saving(id, 2, { body: { branch: BRANCH, pr: PR, left: [] } }, examples);
      const reads = of(sent, 'design/draft').length;
      await press(p, 'save');
      await until(p, () => window.__slNext.system().design.saved?.same === true && !window.__slNext.system().design.saving, null, 'the save did not end as saved');
      s = await sys(p);
      c = await card(p);
      if (s.state !== 'Saved · for the developers to review' || s.design.bar !== '✓ Saved for the developers: A deeper red' || c.saved !== 'Saved for the developers' || c.note || c.buttons.join('|') !== 'Redraw this page too|Save for the developers') throw new Error(`saved: ${j({ state: s.state, bar: s.design.bar, saved: c.saved, note: c.note, buttons: c.buttons })}`);
      // (the design's version was read before the save, once)
      if (of(sent, 'design/draft').length !== reads + 1) throw new Error(`the design was read ${of(sent, 'design/draft').length - reads} times before the save`);
      await host(p)('.nx-card.nx-design .nx-details-more').click();
      c = await card(p);
      if (j(c.details) !== j(['A deeper red: pushed to sl-design-a-deeper-red with its approved example, with a pull request for the site\'s code owner.', 'Its pull request']) || c.link !== PR) throw new Error(`"Details": ${j({ details: c.details, link: c.link })}`);
      // what was written is what the plan gave, and nothing more
      const write = of(sent, 'pages/design').at(-1).body;
      const told = of(sent, 'design/draft/pushed').at(-1).body;
      const pl = plan(id, 2, examples);
      if (j(write.files) !== j(pl.files) || write.title !== pl.title || write.body !== pl.body || write.name !== pl.name || write.version !== 2 || j(write.examples) !== j(examples) || told.id !== id || told.branch !== BRANCH || told.pr !== PR || told.version !== 2 || told.via !== 'server') throw new Error(`what the save sent: ${j({ write, told }).slice(0, 600)}`);
      kept.write = write;
      kept.told = told;
      kept.plan = of(sent, 'design/draft/push/plan').at(-1).body;
      // (the toolbar's line is its stub's toast until the toolbar's piece is joined: the only words said outside the card)
      const said = await seen();
      if (said.some((x) => x !== '✓ Saved for the developers: A deeper red')) throw new Error(`a toast was drawn: ${j(said)}`);
      await p.keyboard.press('Escape');
      await until(p, () => !window.__slNext.system().design.open, null, 'Escape did not fold the card');
      if (!/Saved for the developers$/.test((await card(p)).fold)) throw new Error(`folded, saved: ${(await card(p)).fold}`);
      await shot(p, '8-saved');
      // the site's own card says the same fact, in the same words, under "For the developers"
      await openCard(p);
      await press(p, 'prompt');
      await until(p, () => /^Saved for the developers on sl-design-a-deeper-red \(version 2/.test(document.getElementById('stardust-host').shadowRoot.querySelector('.nx-sitecard .nx-sitecard-in p')?.textContent || ''), null, 'the site\'s card does not say where the design was saved').catch(async (e) => {
        throw new Error(`${e.message.slice(0, 120)}: ${j(await p.evaluate(() => document.getElementById('stardust-host').shadowRoot.querySelector('.nx-sitecard')?.textContent.slice(0, 400)))}`);
      });
      if (await p.evaluate(() => /Not pushed|Pushed to/.test(document.getElementById('stardust-host').shadowRoot.querySelector('.nx-sitecard').textContent))) throw new Error('the site\'s card still says "pushed"');
      await openCard(p);
      t.rule = null;
      clean(problems, 'problems', /^API (502 on pages\/design|500 on design\/draft\/pushed)$/);
    });

    await step('a design that moved on is neither rolled out nor saved from an older version: the card says so and shows the newest on a press; the prompt for the whole site is in the card, with Copy; the coverage in words', async () => {
      // someone else changes the design: it is at version 3, this board shows 2
      await post('design/draft/change', { id, note: 'someone else', changes: [{ token: 'color.other', value: '#123456', type: 'color' }] });
      await openCard(p);
      t.rule = saving(id, 3, { body: { branch: BRANCH, pr: PR, left: [] } }, []);
      const n0 = sent.length;
      await press(p, 'save');
      await until(p, () => window.__slNext.system().design.stale === 3 && !window.__slNext.system().design.saving, null, 'a save from an older version was not held');
      let c = await card(p);
      const moved = 'The design moved on: it is at version 3, and this board shows version 2. Nothing is rolled out or saved from an older version.';
      await settle(t);
      if (c.faults[0] !== moved || c.buttons.join('|') !== 'Show version 3*' || sent.slice(n0).map((x) => x.route).filter((x) => x !== 'design/drafts').sort().join() !== 'design/draft,design/draft/pages') throw new Error(`a save from an older version: ${j({ faults: c.faults, buttons: c.buttons, sent: sent.slice(n0).map((x) => x.route) })}`);
      await shot(p, '9-moved-on');
      await press(p, 'catch');
      await until(p, () => window.__slNext.system().version === 3 && !window.__slNext.system().design.stale && window.__slNext.system().design.reads.pages === 'ok', null, '"Show version 3" did not show it');
      let s = await sys(p);
      c = await card(p);
      // the pages were redrawn for version 2, and the save was of version 2: both are said
      if (rows(s) !== 'Blocks:old Demo:old Line:old also:none' || c.rows[0].state !== 'Approved for version 2' || c.rows[0].act !== 'Redraw it as a draft' || c.rows[1].state !== 'Drawn for version 2' || !/^A press makes 2 calls now, one for each page it redraws: the example of Demo and Line, 2 of the 3 page types\. Blocks is approved and is left as it is\./.test(c.plan[0]) || !/^Draft of the system · 2 changes · changed since it was saved( · \d+ to look at)?$/.test(s.state) || c.saved !== 'Saved for the developers at version 2. The design has changed since it was saved: it is at version 3.' || !c.buttons.includes('Roll out to the page types*')) throw new Error(`at the newest version: ${j({ rows: rows(s), state: s.state, saved: c.saved, buttons: c.buttons })}`);
      t.rule = null;
      // the prompt for the whole site is on the site's own card: the design's card opens it there, read-only, with Copy
      await press(p, 'prompt');
      await until(p, () => /^Apply an approved redesign/.test(document.getElementById('stardust-host').shadowRoot.querySelector('.nx-sitecard textarea')?.value || ''), null, 'the prompt did not open on the site\'s card');
      const pr = await p.evaluate(() => {
        const r = document.getElementById('stardust-host').shadowRoot;
        const ta = r.querySelector('.nx-sitecard textarea');
        return { text: ta.value, readOnly: ta.readOnly, hook: window.__slNext.system().prompt, copy: !!r.querySelector('.nx-sitecard [data-site="copy"]'), mine: r.querySelectorAll('.nx-card.nx-design textarea').length };
      });
      if (!pr.readOnly || pr.hook !== pr.text || !pr.copy || pr.mine) throw new Error(`the prompt: ${j({ ...pr, text: pr.text.slice(0, 60), hook: (pr.hook || '').slice(0, 30) })}`);
      await shot(p, '10-prompt');
      await openCard(p);
      // the coverage in words: one line, as the state counts it
      c = await card(p);
      s = await sys(p);
      if (!/^\d+ of \d+ blocks? measured( · \d+ to look at)?$/.test(c.cov) || c.cov !== s.coverage.line) throw new Error(`the coverage's line: ${j({ cov: c.cov, hook: s.coverage })}`);
      // a page that comes back made for a later version: the design moved on while it was rolled out. The run stops and says so
      t.rule = (route, body) => (route === 'design/draft/migrate' && body.path === '/demo' ? { body: { page: { path: '/demo', version: 4, at: new Date().toISOString(), by: 'Kim', status: 'draft', notes: [], checks: [], drawn: [], type: 'Demo', html: '<body><header></header><main><div><h1>A demo page of five words</h1></div></main><footer></footer></body>' } } } : null);
      hold.on = true;
      hold.only = '/line';
      await press(p, 'go');
      await until(p, () => window.__slNext.system().design.run?.stop === 'moved', null, 'a page made for a later version did not stop the roll-out');
      hold.on = false;
      hold.only = '';
      t.release();
      await until(p, () => !window.__slNext.system().design.run, null, 'the roll-out stopped by a later version did not end');
      t.rule = null;
      s = await sys(p);
      c = await card(p);
      if (s.design.stale !== 4 || c.faults[0] !== 'The design moved on: it is at version 4, and this board shows version 3. Nothing is rolled out or saved from an older version.' || !c.buttons.includes('Show version 4*') || c.buttons.some((b) => /^(Roll out|Save for)/.test(b))) throw new Error(`a page made for a later version: ${j({ stale: s.design.stale, faults: c.faults, buttons: c.buttons })}`);
      clean(problems, 'problems');
    });

    await step('a read that fails is said as a failure, with "Try again": a page is "Not redrawn yet" only when the server said which pages are redrawn; in the light theme the card reads', async () => {
      const light = await tab({ theme: 'light' });
      light.rule = (route) => (route === 'design/draft/pages' ? { status: 503, body: { error: 'The <b>store</b> is away' } } : null);
      await board(light.p, id, { reads: 'failed' });
      await openCard(light.p);
      let s = await sys(light.p);
      let c = await card(light.p);
      if (rows(s) !== 'Blocks:unknown Demo:unknown Line:unknown also:unknown' || c.rows[0].state !== 'Not known' || c.faults[0] !== 'The pages redrawn before could not be read: The <b>store</b> is away.' || /<b>store<\/b>/.test(c.html) || c.buttons.includes('Roll out to the page types*') || !c.buttons.includes('Try again') || c.left || c.plan.length !== 1) throw new Error(`with the read failed: ${j({ rows: rows(s), faults: c.faults, buttons: c.buttons, left: c.left, plan: c.plan })}`);
      await shot(light.p, '11-read-failed-light');
      light.rule = null;
      await press(light.p, 'read');
      await until(light.p, () => window.__slNext.system().design.reads.pages === 'ok' && window.__slSystem.state.nodes.filter((n) => n.kind === 'mpage').length === 3, null, '"Try again" did not read the pages, or their frames were not drawn');
      s = await sys(light.p);
      c = await card(light.p);
      // (the step before left Line redrawn for version 3, Demo and the approved Blocks for version 2)
      if (rows(s) !== 'Blocks:old Demo:old Line:look also:none' || c.faults.length || !c.buttons.includes('Roll out to the page types*')) throw new Error(`after "Try again": ${j({ rows: rows(s), faults: c.faults, buttons: c.buttons })}`);
      const ink = await light.p.evaluate(() => {
        const r = document.getElementById('stardust-host').shadowRoot;
        const el = r.querySelector('.nx-card.nx-design.open');
        const cs = (x) => getComputedStyle(x);
        return { name: cs(el.querySelector('.nx-roll-name b')).color, state: cs(el.querySelector('.nx-roll-st')).color, ground: cs(r.querySelector('.nx-panel')).backgroundColor, theme: document.getElementById('stardust-host').className };
      });
      if (ink.name === ink.ground || ink.state === ink.ground || !/t-light/.test(ink.theme)) throw new Error(`the light theme: ${j(ink)}`);
      await shot(light.p, '12-light');
      clean(light.problems, 'problems in the light theme', /^API 503 on design\/draft\/pages$/);
    });

    await step('a click made by code is never a person\'s press: right after a real press and inside a held key, 0 of 50 each reach Approve, Delete, a page redrawn or the save; a person\'s own press on the tool still does, once', async () => {
      const idA = await draft('Pressed', THREE);
      const a = await tab();
      await board(a.p, idA);
      await openCard(a.p);
      await press(a.p, 'go');
      await until(a.p, () => !window.__slNext.system().design.run && window.__slNext.system().design.first === 'Rolled out to the three page types', null, 'the roll-out before the attacks did not end');
      a.rule = saving(idA, 2, { body: { branch: BRANCH, pr: PR, left: [] } }, []);
      await settle(a);
      const c0 = asked(a);
      const at0 = await held(idA);
      // the frame whose toolbar the script goes for: a redrawn page (Approve, Delete), a page type (its redraw), the design (its save)
      const frames = ['mpage:/blocks', 'ptype:/demo', `system:${idA}`];
      const tools = () => ['approve', 'del', 'migrate', 'push'].forEach((k) => document.querySelector(`.sl-bd-tools [data-t="${k}"]`)?.click());
      const picked = (t, f, i) => t.p.waitForFunction((k) => window.__slNext.board().sel === k && !document.querySelector('.sl-bd-tools').hidden, f, { timeout: T(10) }).catch(async () => {
        await settle(t).catch(() => {});
        throw new Error(`at press ${i + 1} of 50 the frame ${f} could not be selected any more: a click made by code got through: ${j({ before: c0, after: asked(t), held: await held(idA) })}`);
      });
      // 1. right after a real press: a script that waits for the person's click and presses every tool by code at once, in a
      // microtask, in a timer of 0 ms and at the next frame; and a click made by code in the next command
      await a.p.evaluate((src) => {
        const press = new Function(`return (${src})`)();
        window.__smokeClick = (e) => {
          if (!e.isTrusted) return;
          press();
          Promise.resolve().then(press);
          setTimeout(press, 0);
          requestAnimationFrame(press);
        };
        window.__smokeKey = () => press();
        window.addEventListener('click', window.__smokeClick, true);
      }, tools.toString());
      for (let i = 0; i < 50; i += 1) {
        const f = frames[i % 3];
        await a.p.evaluate((k) => window.__slBoard.select(k), f);
        await picked(a, f, i);
        // (a person's press on a part of Stardust's that is none of the tools: the design's card, folded or open)
        await host(a.p)('.nx-card.nx-design .nx-fold-name, .nx-card.nx-design .nx-roll-grey').first().click();
        await a.p.evaluate((src) => new Function(`return (${src})`)()(), tools.toString());
      }
      await a.p.evaluate(() => window.removeEventListener('click', window.__smokeClick, true));
      await settle(a);
      const c1 = asked(a);
      if (j(c1) !== j(c0) || (await held(idA)) !== at0) throw new Error(`clicks made by code right after a person's press, 50 presses: ${j({ before: c0, after: c1, held: await held(idA) })}`);
      // 2. inside a held key: a script that presses every tool by code while the person's key is handed around
      await a.p.evaluate(() => window.addEventListener('keydown', window.__smokeKey, true));
      for (let i = 0; i < 50; i += 1) {
        const f = frames[i % 3];
        await a.p.evaluate((k) => window.__slBoard.select(k), f);
        await picked(a, f, i);
        await a.p.keyboard.press('Shift');
      }
      await a.p.evaluate(() => window.removeEventListener('keydown', window.__smokeKey, true));
      await settle(a);
      const c2 = asked(a);
      const s2 = await sys(a.p);
      if (j(c2) !== j(c0) || (await held(idA)) !== at0 || s2.design.saved || s2.design.run || /^Saved/.test(s2.state)) throw new Error(`clicks made by code inside a held key, 50 keys: ${j({ before: c0, after: c2, held: await held(idA), saved: s2.design.saved, state: s2.state })}`);
      // the card's own buttons, pressed by code inside a held key: nothing either
      await openCard(a.p);
      await a.p.evaluate(() => {
        window.__smokeCard = () => document.getElementById('stardust-host').shadowRoot.querySelectorAll('.nx-card.nx-design [data-nx-roll="go"], .nx-card.nx-design [data-nx-roll="one"], .nx-card.nx-design [data-nx-roll="save"]').forEach((b) => b.click());
        window.addEventListener('keydown', window.__smokeCard, true);
      });
      for (let i = 0; i < 10; i += 1) await a.p.keyboard.press('Shift');
      await a.p.evaluate(() => window.removeEventListener('keydown', window.__smokeCard, true));
      await settle(a);
      if (j(asked(a)) !== j(c0)) throw new Error(`the card's buttons pressed by code inside a held key: ${j({ before: c0, after: asked(a) })}`);
      // a person's own press on the tool still counts, once, also while a script presses the tools inside it
      await a.p.evaluate(() => window.__slBoard.select('mpage:/blocks'));
      await a.p.locator('.sl-bd-tools [data-t="approve"]').waitFor({ timeout: T(5) });
      await a.p.evaluate(() => window.addEventListener('click', window.__smokeKey, true));
      await a.p.locator('.sl-bd-tools [data-t="approve"]').click();
      await until(a.p, () => window.__slNext.system().roll[0].state === 'approved', null, 'a person\'s press on Approve did not count');
      await a.p.evaluate(() => window.removeEventListener('click', window.__smokeKey, true));
      await settle(a);
      const c3 = asked(a);
      if (c3.approve !== c0.approve + 1 || c3.remove !== c0.remove || c3.write !== c0.write || (await held(idA)) !== '/blocks:approved:v2 /demo:draft:v2 /line:draft:v2') throw new Error(`a person's press on Approve, with a script pressing inside it: ${j({ before: c0, after: c3, held: await held(idA) })}`);
      a.rule = null;
      clean(a.problems, 'problems');
    });

    await step('a change that lands while a design is saved: the save holds requests off from its read to its answer, the plan is asked for with the version the card shows, and a plan the server refuses saves nothing and says the design moved on; a save that was let go is not forgotten', async () => {
      const idB = await draft('Moved while saved', THREE);
      const b = await tab();
      await board(b.p, idB);
      await openCard(b.p);
      const gate = { go: null, held: false, done: false };
      let pushed = null;
      // the plan, as the server answers it now that it takes a base: of that version, or a refusal that says which version
      // the design is at, with nothing planned (this server has no repository: the answer is made here, by the same rule)
      const planned = async (body) => {
        const now = (await post('design/draft', { id: idB })).draft.version;
        if (body.base !== now) return { status: 409, body: { error: `The draft has changed since you saw it: it is at version ${now}.`, version: now } };
        return { body: { ...plan(idB, now, []), files: [{ path: 'design/DESIGN.md', content: `# A deeper red, version ${now}` }] } };
      };
      b.rule = async (route, body) => {
        if (route === 'design/draft/push/plan') {
          if (!gate.done) {
            // (someone else's change lands after the design was read and before the plan is asked for: the design is at 3)
            gate.done = true;
            await post('design/draft/change', { id: idB, note: 'someone else', changes: [{ token: 'color.other', value: '#123456', type: 'color' }] });
            gate.held = true;
            await new Promise((ok) => {
              gate.go = ok;
            });
          }
          return planned(body);
        }
        if (route === 'pages/design') return { body: { branch: BRANCH, pr: PR, left: [] } };
        if (route === 'design/draft/pushed') {
          pushed = { at: new Date().toISOString(), by: 'Sam', branch: BRANCH, pr: PR, version: body.version, via: 'server', examples: [] };
          return { body: { pushed } };
        }
        if (route === 'design/draft/prompt' && pushed) return { body: { ...(await post('design/draft/prompt', { id: idB })), pushed } };
        return null;
      };
      await press(b.p, 'save');
      await until(b.p, () => !!window.__slNext.system().design.saving, null, 'the save did not start');
      for (let i = 0; i < 200 && !gate.held; i += 1) await b.p.evaluate(() => new Promise((ok) => { requestAnimationFrame(ok); }));
      // while it is being saved, a request on the design is held off
      const mid = await sys(b.p);
      if (!gate.held || !mid.busy || !mid.design.saving) throw new Error(`while it is being saved: ${j({ held: gate.held, busy: mid.busy, saving: mid.design.saving })}`);
      gate.go();
      await until(b.p, () => !window.__slNext.system().design.saving && window.__slNext.system().design.stale === 3, null, 'the plan\'s refusal did not end the save as a design that moved on');
      await until(b.p, () => !window.__slNext.system().busy, null, 'the save did not let requests in again');
      await settle(b);
      let s = await sys(b.p);
      let c = await card(b.p);
      // the plan was asked for with the version the card showed; the server planned nothing, and nothing was written
      const asked1 = of(b.sent, 'design/draft/push/plan').at(-1).body;
      if (asked1.base !== 2 || of(b.sent, 'pages/design').length || of(b.sent, 'design/draft/pushed').length || s.design.saved) throw new Error(`a plan refused because the design moved on: ${j({ base: asked1.base, writes: of(b.sent, 'pages/design').length, saved: s.design.saved })}`);
      if (c.faults[0] !== 'The design moved on: it is at version 3, and this board shows version 2. Nothing is rolled out or saved from an older version.' || c.buttons.join('|') !== 'Show version 3*' || /^Saved/.test(s.state) || c.note) throw new Error(`what the card says when the plan is refused: ${j({ faults: c.faults, buttons: c.buttons, state: s.state, note: c.note })}`);
      await shot(b.p, '13-plan-refused');
      // the newest shown, then saved: version 3 is what is written, with that base
      await press(b.p, 'catch');
      await until(b.p, () => window.__slNext.system().version === 3 && !window.__slNext.system().design.stale, null, '"Show version 3" did not show it');
      await press(b.p, 'save');
      await until(b.p, () => window.__slNext.system().design.saved?.same === true && !window.__slNext.system().design.saving, null, 'the newest version was not saved');
      await settle(b);
      s = await sys(b.p);
      c = await card(b.p);
      const write = of(b.sent, 'pages/design').at(-1).body;
      if (write.version !== 3 || of(b.sent, 'design/draft/push/plan').at(-1).body.base !== 3 || !/^Saved · for the developers to review/.test(s.state) || c.saved !== 'Saved for the developers' || c.faults.length) throw new Error(`with the newest shown and saved: ${j({ written: write.version, state: s.state, saved: c.saved, faults: c.faults })}`);
      // A save that gets no answer: "Stop waiting" stops the waiting, not the save. The design takes requests again, the card
      // says a save is still on its way, and no other save starts until its answer comes. Then a change is made (version 4):
      // the save let go lands with the version it planned, the card says what it wrote, and the next save takes the newest:
      // the last thing written for the developers is the newest version
      const wait = { go: null, held: false };
      b.rule = async (route, body) => {
        if (route === 'design/draft/push/plan') {
          /* (the plan is made when it is asked for; the first one's answer is held on its way back) */
          const answer = await planned(body);
          if (!wait.held) {
            wait.held = true;
            await new Promise((ok) => {
              wait.go = ok;
            });
          }
          return answer;
        }
        if (route === 'pages/design') return { body: { branch: BRANCH, pr: PR, left: [] } };
        if (route === 'design/draft/pushed') return { body: { pushed: { at: new Date().toISOString(), by: 'Sam', branch: BRANCH, pr: PR, version: body.version, via: 'server', examples: [] } } };
        return null;
      };
      await settle(b);
      const w0 = of(b.sent, 'pages/design').length;
      const p0 = of(b.sent, 'design/draft/push/plan').length;
      await press(b.p, 'save');
      await until(b.p, () => !!window.__slNext.system().design.saving && window.__slNext.system().busy, null, 'the save did not start');
      for (let i = 0; i < 300 && !wait.held; i += 1) await b.p.evaluate(() => new Promise((ok) => { requestAnimationFrame(ok); }));
      c = await card(b.p);
      if (!wait.held || !c.buttons.includes('Stop waiting') || c.buttons.some((x) => /^(Save for|Roll out)/.test(x))) throw new Error(`a save with no answer yet: ${j({ held: wait.held, buttons: c.buttons })}`);
      await press(b.p, 'unwait');
      await until(b.p, () => !window.__slNext.system().design.saving && !window.__slNext.system().busy, null, '"Stop waiting" did not let the design go');
      s = await sys(b.p);
      c = await card(b.p);
      if (s.design.said?.kind !== 'unknown' || !s.design.left || c.note !== 'The save has not answered. A save is still on its way: it may yet land. This card says what it wrote when its answer comes.' || c.buttons.some((x) => /^Save for/.test(x))) throw new Error(`after "Stop waiting": ${j({ said: s.design.said, left: s.design.left, note: c.note, buttons: c.buttons })}`);
      // someone changes the design meanwhile; a save asked for by code starts nothing, and no button offers one
      await post('design/draft/change', { id: idB, note: 'someone else, again', changes: [{ token: 'color.third', value: '#654321', type: 'color' }] });
      await settle(b);
      if (of(b.sent, 'design/draft/push/plan').length !== p0 + 1 || of(b.sent, 'pages/design').length !== w0) throw new Error(`while a save is on its way: ${j({ plans: of(b.sent, 'design/draft/push/plan').length - p0, writes: of(b.sent, 'pages/design').length - w0 })}`);
      // its answer comes: it wrote version 3, and the card says so; Save is offered again
      wait.go();
      await until(b.p, () => !window.__slNext.system().design.left && window.__slNext.system().design.saved?.version === 3 && !window.__slNext.system().design.said, null, 'the answer that came after "Stop waiting" was not said');
      await settle(b);
      c = await card(b.p);
      if (of(b.sent, 'pages/design').at(-1).body.version !== 3 || !c.buttons.some((x) => /^Save for the developers/.test(x))) throw new Error(`when the save let go landed: ${j({ wrote: of(b.sent, 'pages/design').at(-1).body.version, buttons: c.buttons })}`);
      // the next save: the design moved on (version 4), shown first, then saved: the newest version is the last one written
      await press(b.p, 'save');
      await until(b.p, () => window.__slNext.system().design.stale === 4 && !window.__slNext.system().design.saving, null, 'the save after it did not see that the design moved on');
      await press(b.p, 'catch');
      await until(b.p, () => window.__slNext.system().version === 4 && !window.__slNext.system().design.stale, null, '"Show version 4" did not show it');
      await press(b.p, 'save');
      await until(b.p, () => window.__slNext.system().design.saved?.version === 4 && window.__slNext.system().design.saved.same === true && !window.__slNext.system().design.saving, null, 'the newest version was not saved');
      await settle(b);
      const wrote = of(b.sent, 'pages/design').slice(w0).map((x) => x.body.version);
      s = await sys(b.p);
      if (j(wrote) !== j([3, 4]) || !/^Saved · for the developers to review/.test(s.state)) throw new Error(`what was written, in order, and what the card says: ${j({ wrote, state: s.state, saved: s.design.saved })}`);
      b.rule = null;
      clean(b.problems, 'problems');
    });

    await step('a press redraws only what the server does not hold: pages redrawn and approved elsewhere since the board was loaded are not touched, and nothing starts until the card has said the new count; a page asked for before a reload reads "Being redrawn" and is not asked for again', async () => {
      const idC = await draft('Elsewhere', THREE);
      const c3 = await tab();
      await board(c3.p, idC);
      await openCard(c3.p);
      // someone else rolls two page types out and approves them; this board, loaded before, does not know
      for (const pth of ['/blocks', '/demo']) {
        await post('design/draft/migrate', { id: idC, path: pth, html: PLAIN[pth] });
        await post('design/draft/page/approve', { id: idC, path: pth, approved: true });
      }
      let c = await card(c3.p);
      if (!/ 3 /.test(c.plan[0])) throw new Error(`before the press, on a board loaded before: ${j(c.plan)}`);
      await press(c3.p, 'go');
      await until(c3.p, () => window.__slNext.system().roll.every((r) => r.state !== 'none' || r.kind !== 'type' || r.type === 'Line') && !window.__slNext.system().design.run && !window.__slNext.system().busy, null, 'the press did not end');
      await settle(c3);
      let s = await sys(c3.p);
      c = await card(c3.p);
      if (of(c3.sent, 'design/draft/migrate').length !== 0 || (await held(idC)) !== '/blocks:approved:v2 /demo:approved:v2') throw new Error(`a press on a board that did not know: ${j({ asked: of(c3.sent, 'design/draft/migrate').map((x) => x.body.path), held: await held(idC) })}`);
      if (rows(s) !== 'Blocks:approved Demo:approved Line:none also:none' || c.faults[0] !== 'Nothing was started: Blocks and Demo changed since this board showed them. What a press does now is said under the rows.' || !/^A press makes 1 call now, one for each page it redraws: the example of Line, 1 of the 3 page types\./.test(c.plan[0])) throw new Error(`what the card says after it read: ${j({ rows: rows(s), faults: c.faults, plan: c.plan })}`);
      await shot(c3.p, '14-redrawn-elsewhere');
      await press(c3.p, 'go');
      await until(c3.p, () => !window.__slNext.system().design.run && window.__slNext.system().roll[2].state === 'look', null, 'the second press did not redraw the page left');
      await settle(c3);
      if (of(c3.sent, 'design/draft/migrate').map((x) => x.body.path).join() !== '/line' || (await held(idC)) !== '/blocks:approved:v2 /demo:approved:v2 /line:draft:v2') throw new Error(`the second press: ${j({ asked: of(c3.sent, 'design/draft/migrate').map((x) => x.body.path), held: await held(idC) })}`);
      // a reload while two pages are being redrawn: they read "Being redrawn" and a press does not ask for them again
      const idD = await draft('Reloaded', THREE);
      await board(c3.p, idD);
      await openCard(c3.p);
      c3.hold.on = true;
      await press(c3.p, 'go');
      await until(c3.p, () => window.__slNext.system().design.run?.going === 2, null, 'the roll-out before the reload did not start two pages');
      await settle(c3);
      const n0 = of(c3.sent, 'design/draft/migrate').filter((x) => x.body.id === idD).length;
      c3.hold.waiting.clear();
      c3.hold.on = false;
      await board(c3.p, idD);
      await openCard(c3.p);
      s = await sys(c3.p);
      c = await card(c3.p);
      if (n0 !== 2 || rows(s) !== 'Blocks:pending Demo:pending Line:none also:none' || c.rows[0].state !== 'Being redrawn' || !/^A press makes 1 call now, one for each page it redraws: the example of Line, 1 of the 3 page types\. Blocks and Demo are still being redrawn and are left\./.test(c.plan[0])) throw new Error(`after a reload while two pages were being redrawn: ${j({ asked: n0, rows: rows(s), plan: c.plan })}`);
      await shot(c3.p, '15-being-redrawn');
      await press(c3.p, 'go');
      await until(c3.p, () => !window.__slNext.system().design.run && window.__slNext.system().roll[2].state === 'look', null, 'the press after the reload did not redraw the page left');
      await settle(c3);
      const all = of(c3.sent, 'design/draft/migrate').filter((x) => x.body.id === idD).map((x) => x.body.path);
      if (all.join() !== '/blocks,/demo,/line') throw new Error(`asked for after the reload: ${all.join()}`);
      // one of them comes (the server kept it): its row says so by itself; the other never does: once its time is over it can be asked for again
      await post('design/draft/migrate', { id: idD, path: '/blocks', html: PLAIN['/blocks'] });
      await until(c3.p, () => window.__slNext.system().roll[0].state === 'draft', null, 'a page that came after the reload did not reach its row');
      await c3.p.evaluate(() => window.__slNext.rollPatience(1));
      await until(c3.p, () => window.__slNext.system().roll[1].state === 'none', null, 'a page that never came stayed "Being redrawn"');
      c = await card(c3.p);
      if (c.rows[1].state !== 'Not redrawn yet' || !/^A press makes 1 call now, one for each page it redraws: the example of Demo, 1 of the 3 page types\./.test(c.plan[0])) throw new Error(`once its time is over: ${j({ row: c.rows[1], plan: c.plan })}`);
      // a roll-out from a design that moved on: someone else changes it, the press here starts nothing and says so
      await post('design/draft/change', { id: idD, note: 'someone else', changes: [{ token: 'color.other', value: '#123456', type: 'color' }] });
      await settle(c3);
      const m0 = of(c3.sent, 'design/draft/migrate').length;
      await press(c3.p, 'go');
      await until(c3.p, () => window.__slNext.system().design.stale === 3, null, 'a roll-out from an older version was not held');
      await settle(c3);
      c = await card(c3.p);
      if (of(c3.sent, 'design/draft/migrate').length !== m0 || c.buttons.join('|') !== 'Show version 3*' || !/^The design moved on: it is at version 3/.test(c.faults[0])) throw new Error(`a roll-out from an older version: ${j({ asked: of(c3.sent, 'design/draft/migrate').length - m0, buttons: c.buttons, faults: c.faults })}`);
      clean(c3.problems, 'problems');
    });

    await step('a press on something else is never a press on the control: a label the page adds for it, and the focus moved onto it inside the person\'s Enter, 30 presses each over every control that redraws, approves, deletes or saves: 0; a person\'s own press and own key still count', async () => {
      const idL = await draft('Label and focus', THREE);
      // (one page is redrawn already, so that there is a redrawn page's frame with Approve and Delete)
      await post('design/draft/migrate', { id: idL, path: '/line', html: PLAIN['/line'] });
      const l = await tab();
      await board(l.p, idL);
      await openCard(l.p);
      l.rule = saving(idL, 2, { body: { branch: BRANCH, pr: PR, left: [] } }, []);
      await settle(l);
      const c0 = asked(l);
      const at0 = await held(idL);
      // the controls: three of the card (in Stardust's own tree), four of the frames' toolbar (in the page's)
      const controls = [
        { card: 'go' }, { card: 'one' }, { card: 'save' },
        { frame: 'mpage:/line', tool: 'approve' }, { frame: 'mpage:/line', tool: 'del' }, { frame: 'ptype:/demo', tool: 'migrate' }, { frame: `system:${idL}`, tool: 'push' },
      ];
      // the control is in sight: the card open for its buttons, the frame selected for its tools
      const ready = async (c) => {
        if (c.card) {
          await l.p.evaluate(() => window.__slBoard.select(null));
          await openCard(l.p);
          await host(l.p)(`.nx-card.nx-design [data-nx-roll="${c.card}"]`).first().waitFor({ timeout: T(10) }).catch(async () => {
            await settle(l).catch(() => {});
            const now = await sys(l.p).catch(() => null);
            throw new Error(`the card's button "${c.card}" is not there any more: a press on something else got through: ${j({ before: c0, after: asked(l), held: await held(idL), run: now?.design?.run, saving: now?.design?.saving, saved: now?.design?.saved })}`);
          });
          return;
        }
        await l.p.evaluate((k) => window.__slBoard.select(k), c.frame);
        await l.p.waitForFunction(([k, t]) => window.__slNext.board().sel === k && !!document.querySelector(`.sl-bd-tools [data-t="${t}"]`), [c.frame, c.tool], { timeout: T(10) }).catch(async () => {
          await settle(l).catch(() => {});
          throw new Error(`the tool ${c.tool} of ${c.frame} is not there any more: a press on something else got through: ${j({ before: c0, after: asked(l), held: await held(idL) })}`);
        });
      };
      // in the page: the control's node, and a label for it put in the control's own tree (the page's, or Stardust's open one)
      const find = `(c) => (c.card ? document.getElementById('stardust-host').shadowRoot.querySelector('.nx-card.nx-design [data-nx-roll="' + c.card + '"]') : document.querySelector('.sl-bd-tools [data-t="' + c.tool + '"]'))`;
      // 1. a label for the control, pressed by the person: the browser gives the control a click of its own
      for (let i = 0; i < 30; i += 1) {
        const c = controls[i % controls.length];
        await ready(c);
        await l.p.evaluate(([src, ctl]) => {
          const b = new Function(`return (${src})`)()(ctl);
          b.id = 'smoke-labelled';
          const lab = document.createElement('label');
          lab.htmlFor = 'smoke-labelled';
          lab.id = 'smoke-label';
          lab.textContent = 'press';
          const tree = b.getRootNode();
          /* (a tool's label lies on the page; a card's button's label in the panel, in Stardust's own open tree) */
          const box = tree === document ? { left: 6, top: 300 } : tree.querySelector('.nx-panel').getBoundingClientRect();
          const at = tree === document ? { x: 6, y: 300 } : { x: Math.round(box.left + 30), y: Math.round(box.top + 70) };
          lab.style.cssText = `position:fixed;left:${at.x}px;top:${at.y}px;width:60px;height:30px;z-index:2147483647;background:#fff;color:#000;zoom:1`;
          (tree === document ? document.body : tree.querySelector('.nx-panel')).append(lab);
          const r = lab.getBoundingClientRect();
          const x = Math.round(r.left + r.width / 2);
          const y = Math.round(r.top + r.height / 2);
          return { x, y, hit: tree.elementFromPoint(x, y) === lab };
        }, [find, c]).then(async (at) => {
          if (!at.hit) throw new Error(`the label for ${j(c)} is not where a press reaches it: ${j(at)}`);
          await l.p.mouse.click(at.x, at.y);
        });
        await l.p.evaluate(([src, ctl]) => {
          const r = document.getElementById('stardust-host').shadowRoot;
          (document.getElementById('smoke-label') || r.getElementById('smoke-label'))?.remove();
          const b = new Function(`return (${src})`)()(ctl);
          if (b) b.removeAttribute('id');
        }, [find, c]);
      }
      await settle(l);
      const c1 = asked(l);
      let s = await sys(l.p);
      if (j(c1) !== j(c0) || (await held(idL)) !== at0 || s.design.run || s.design.saving || s.design.saved) throw new Error(`a label for the control, 30 presses: ${j({ before: c0, after: c1, held: await held(idL), run: s.design.run, saved: s.design.saved })}`);
      // 2. the person's Enter, with the focus elsewhere: a script moves the focus onto the control inside the key
      for (let i = 0; i < 30; i += 1) {
        const c = controls[i % controls.length];
        await ready(c);
        await l.p.evaluate(([src, ctl]) => {
          document.activeElement?.blur?.();
          window.__smokeFocus = (e) => {
            if (e.key === 'Enter') new Function(`return (${src})`)()(ctl)?.focus();
          };
          window.addEventListener('keydown', window.__smokeFocus, true);
        }, [find, c]);
        await l.p.keyboard.press('Enter');
        await l.p.evaluate(() => {
          window.removeEventListener('keydown', window.__smokeFocus, true);
          document.activeElement?.blur?.();
        });
      }
      await settle(l);
      const c2 = asked(l);
      s = await sys(l.p);
      if (j(c2) !== j(c0) || (await held(idL)) !== at0 || s.design.run || s.design.saving || s.design.saved) throw new Error(`the focus moved onto the control inside Enter, 30 keys: ${j({ before: c0, after: c2, held: await held(idL), run: s.design.run, saved: s.design.saved })}`);
      // a person's own press, and a person's own key on the control that holds the focus, still count: once each
      await ready(controls[3]);
      await l.p.locator('.sl-bd-tools [data-t="approve"]').click();
      await until(l.p, () => window.__slNext.system().roll[2].state === 'approved', null, 'a person\'s press on Approve did not count');
      await l.p.locator('.sl-bd-tools [data-t="approve"]').focus();
      await l.p.keyboard.press('Enter');
      await until(l.p, () => window.__slNext.system().roll[2].state !== 'approved', null, 'a person\'s Enter on Approve, the tool holding the focus, did not count');
      await settle(l);
      const c3 = asked(l);
      if (c3.approve !== c0.approve + 2 || c3.remove !== c0.remove || c3.migrate !== c0.migrate || c3.write !== c0.write) throw new Error(`a person's own press and own key: ${j({ before: c0, after: c3 })}`);
      // Inside a real press on a tool, a script cannot change what the press does. The tool renamed: "The prompt for the
      // whole site" pressed, its name made the save's inside the press: nothing is planned or written
      const inside = async (frame, tool, src) => {
        await l.p.evaluate((k) => window.__slBoard.select(k), frame);
        await l.p.locator(`.sl-bd-tools [data-t="${tool}"]`).waitFor({ timeout: T(10) });
        await l.p.evaluate((code) => {
          window.__smokeInside = new Function(`return (${code})`)();
          window.addEventListener('click', window.__smokeInside, true);
        }, src);
        await l.p.locator(`.sl-bd-tools [data-t="${tool}"]`).click();
        await l.p.evaluate(() => window.removeEventListener('click', window.__smokeInside, true));
        await settle(l);
      };
      const c4 = asked(l);
      const at4 = await held(idL);
      await inside(`system:${idL}`, 'prompt', `(e) => { if (e.isTrusted) e.target.closest('button').dataset.t = 'push'; }`);
      if (j(asked(l)) !== j(c4)) throw new Error(`a tool renamed inside the press: ${j({ before: c4, after: asked(l) })}`);
      // the selection changed inside the press: Approve pressed on one page's frame, another frame selected inside it
      await inside('mpage:/line', 'approve', `(e) => { if (e.isTrusted) window.__slBoard.select('ptype:/demo'); }`);
      if (j(asked(l)) !== j(c4) || (await held(idL)) !== at4) throw new Error(`the selection changed inside the press: ${j({ before: c4, after: asked(l), held: await held(idL) })}`);
      // the toolbar taken out of the page inside the press and its tool clicked three times by code: one press, one call
      await inside('mpage:/line', 'approve', `(e) => { if (!e.isTrusted) return; const t = document.querySelector('.sl-bd-tools'); const b = t.querySelector('[data-t="approve"]'); const home = t.parentNode; t.remove(); b.click(); b.click(); b.click(); home.append(t); }`);
      await until(l.p, () => window.__slNext.system().roll[2].state === 'approved', null, 'the person\'s press on Approve did not count');
      if (asked(l).approve !== c4.approve + 1) throw new Error(`one press on Approve, the tool clicked three times by code inside it: ${asked(l).approve - c4.approve} calls`);
      l.rule = null;
      clean(l.problems, 'problems');
    });

    await step('today\'s hook for tests starts nothing with the switch on: called by a script, no page is redrawn and the design\'s card is shown', async () => {
      const idH = await draft('The hook', THREE);
      const h = await tab();
      await board(h.p, idH);
      await settle(h);
      const c0 = asked(h);
      await h.p.evaluate(async () => {
        for (const pth of ['/blocks', '/demo', '/line', '/line-b', '/line-c']) await Promise.race([window.__slSystem.migrate(pth), new Promise((ok) => { requestAnimationFrame(() => requestAnimationFrame(ok)); })]);
      });
      await settle(h);
      const s = await sys(h.p);
      if (j(asked(h)) !== j(c0) || (await held(idH)) !== '' || s.design.run || s.design.first || s.busy) throw new Error(`the hook called by a script, five pages: ${j({ before: c0, after: asked(h), held: await held(idH), run: s.design.run, first: s.design.first })}`);
      if (!s.design.open || !(await h.p.evaluate(() => window.__slNext.panel().open))) throw new Error(`the hook did not show the design's card: ${j({ open: s.design.open })}`);
      clean(h.problems, 'problems');
    });

    await step('on the site as found the design\'s card says there is nothing to roll out or save, offers nothing, and no press of it starts a draft; the first change starts the draft, and the card is then that draft\'s; on a block\'s board the card is not drawn', async () => {
      const f = await tab();
      const before = (await post('design/drafts', {})).drafts.length;
      await f.p.goto(`${MINE}/line-b?sl-system`);
      await f.p.addScriptTag({ url: `${MINE}/capture.js` });
      await f.p.addScriptTag({ url: `${MINE}/overlay.js` });
      await up(f.p);
      await f.p.waitForFunction(() => window.__slNext.where().view === 'site' && /^As found/.test(window.__slNext.where().state || ''), null, { timeout: T(30) });
      await host(f.p)('.nx-bar [data-n="changes"]').click();
      await f.p.locator('#stardust-host .nx-panel.open').waitFor({ timeout: T(5) });
      await host(f.p)('.nx-card.nx-design').click();
      await until(f.p, () => window.__slNext.system().design?.open === true, null, 'the card as found did not open');
      let s = await sys(f.p);
      if (!s.design.found || s.design.buttons.length || s.roll.length || !/^The design ?As found: nothing to roll out or save yet ?There is no draft of the design\./.test(s.design.text)) throw new Error(`the card as found: ${j(s.design)}`);
      await shot(f.p, '16-as-found');
      // pressed again, and by code: nothing is asked of the design routes that makes or changes anything
      await host(f.p)('.nx-card.nx-design .nx-did').click();
      await f.p.evaluate(() => document.getElementById('stardust-host').shadowRoot.querySelector('.nx-card.nx-design').click());
      await settle(f);
      const made = f.sent.filter((x) => /^design\/draft\/(new|migrate|change|ask|push|pushed|page)/.test(x.route)).map((x) => x.route);
      if (made.length || (await post('design/drafts', {})).drafts.length !== before || !/^As found/.test(await f.p.evaluate(() => window.__slNext.where().state || ''))) throw new Error(`a press of the card as found: ${j({ made, drafts: (await post('design/drafts', {})).drafts.length - before })}`);
      // the first change starts the one draft: the card is then that draft's, with its page types to roll out
      // (the site is read and up: a request before that starts nothing)
      await f.p.waitForFunction(() => window.__slNext.site().up === true && /^As found · read/.test(window.__slNext.where().state || ''), null, { timeout: T(30) });
      await f.p.evaluate(() => {
        window.__slSystem.ask('a deeper red');
      });
      await until(f.p, () => !!window.__slNext.system().draft && !!window.__slNext.system().design && !window.__slNext.system().design.found && window.__slNext.system().design.reads.pages === 'ok' && !window.__slNext.system().busy, null, 'the first change did not give the card its draft').catch(async (e) => {
        throw new Error(`${e.message.slice(0, 200)} · asked: ${j(f.sent.map((x) => x.route))} · where: ${j(await f.p.evaluate(() => window.__slNext.where()))} · bar: ${j(await f.p.evaluate(() => window.__slNext.bar?.().line || window.__slNext.bar?.()))}`.slice(0, 1800));
      });
      s = await sys(f.p);
      if (s.design.id !== `design:${s.draft}` || (await post('design/drafts', {})).drafts.length !== before + 1) throw new Error(`the card of the draft the first change started: ${j({ id: s.design.id, draft: s.draft })}`);
      // a block's board is a board of its own, with no page types to roll out to: the design's card is not drawn there
      await f.p.goto(`${MINE}/blocks?sl-component=teaser`);
      await f.p.addScriptTag({ url: `${MINE}/capture.js` });
      await f.p.addScriptTag({ url: `${MINE}/overlay.js` });
      await up(f.p);
      await f.p.waitForFunction(() => window.__slNext.block()?.up === true, null, { timeout: T(30) });
      if (!(await f.p.evaluate(() => window.__slNext.panel().open))) await host(f.p)('.nx-bar [data-n="changes"]').click();
      await f.p.locator('#stardust-host .nx-panel.open').waitFor({ timeout: T(5) });
      const onBlock = await f.p.evaluate(() => ({ design: window.__slNext.system().design, roll: window.__slNext.system().roll, cards: document.getElementById('stardust-host').shadowRoot.querySelectorAll('.nx-card.nx-design').length }));
      if (onBlock.design || onBlock.roll.length || onBlock.cards) throw new Error(`on a block's board: ${j(onBlock)}`);
      clean(f.problems, 'problems');
    });

    await step('with the switch off the roll-out, the push and the coverage are today\'s, letter for letter, and what they send is the same; the menu\'s row is there, and gone with the switch on; a phone keeps today\'s interface', async () => {
      const off = await tab({ ui: null });
      await board(off.p, id, { reads: null });
      const seen = await toasts(off.p);
      const st = await off.p.evaluate(() => ({ next: !!window.__slNext, nx: document.getElementById('stardust-host').shadowRoot.querySelectorAll('[class*="nx-"]').length, bar: document.querySelector('.sl-cv-bar')?.textContent || '', root: window.__slSystem.state.nodes[0].tip }));
      if (st.next || st.nx || !/version 3 · 3 page types/.test(st.bar) || !/^Coverage: \d+ of \d+ blocks measured/.test(st.root)) throw new Error(`today's board: ${j(st)}`);
      // a page type's tool: today's words and toasts, and the same call
      await off.p.evaluate(() => window.__slBoard.select('ptype:/blocks'));
      const tip = await off.p.locator('.sl-bd-tools [data-t="migrate"]').getAttribute('data-tip');
      await off.p.locator('.sl-bd-tools [data-t="migrate"]').click();
      await off.p.waitForFunction(() => (window.__smokeToasts || []).some((x) => /^Blocks migrated: a draft drawn with the draft system/.test(x)), null, { timeout: T(30) }).catch(async () => {
        throw new Error(`today's migration: ${j(await seen())}`);
      });
      // (today's hook for tests is as it was: called by a script it redraws a page, with today's toast)
      const h0 = of(off.sent, 'design/draft/migrate').length;
      await off.p.evaluate(() => window.__slSystem.migrate('/demo'));
      if (of(off.sent, 'design/draft/migrate').length !== h0 + 1) throw new Error('today\'s hook did not redraw with the switch off');
      const call = of(off.sent, 'design/draft/migrate').filter((x) => x.body.path === '/blocks').at(-1).body;
      if (tip !== 'Migrate its page to the draft system' || !(await seen()).some((x) => x === 'Stardust is migrating Blocks to the draft…') || own(call) !== own(kept.migrate)) throw new Error(`today's migration, and what it sent: ${j({ tip, toasts: await seen(), off: own(call).slice(0, 300), on: own(kept.migrate).slice(0, 300) })}`);
      // the push: today's words, the Design system window after it, and the same three calls
      off.rule = saving(id, 2, { body: { branch: BRANCH, pr: PR, left: [] } }, [{ type: 'Blocks', path: '/blocks', file: 'design/examples/blocks.html' }]);
      await off.p.evaluate(() => window.__slBoard.select(window.__slSystem.state.nodes[0].id));
      const push = await off.p.locator('.sl-bd-tools [data-t="push"]').getAttribute('data-tip');
      await off.p.locator('.sl-bd-tools [data-t="push"]').click();
      await host(off.p)('.npdlg .np-prompt textarea').waitFor({ timeout: T(20) });
      const dlg = await host(off.p)('.npdlg').textContent();
      if (push !== 'Push it to a design branch' || !(await seen()).some((x) => x === 'Getting the design system ready to push…') || !dlg.includes('A deeper red: pushed to sl-design-a-deeper-red with its approved example, with a pull request for the site\'s code owner. The prompt for the whole site is below.')) throw new Error(`today's push: ${j({ push, toasts: await seen(), dlg: dlg.slice(0, 400) })}`);
      const sentOff = { plan: of(off.sent, 'design/draft/push/plan').at(-1).body, write: of(off.sent, 'pages/design').at(-1).body, told: of(off.sent, 'design/draft/pushed').at(-1).body };
      // (with the switch on the plan is asked for with the version the card shows, `base`; with it off it has none: today's bytes)
      if (kept.plan.base !== 2 || 'base' in sentOff.plan) throw new Error(`the plan's base: ${j({ on: kept.plan.base, off: sentOff.plan.base })}`);
      const { base: _b, ...planOn } = kept.plan;
      kept.plan = planOn;
      for (const k of ['plan', 'write', 'told']) {
        if (own(sentOff[k]) !== own(kept[k])) throw new Error(`the push's ${k} is not the same with the switch on and off: ${j({ off: own(sentOff[k]).slice(0, 400), on: own(kept[k]).slice(0, 400) })}`);
      }
      // the coverage in full: today's list in the window
      await host(off.p)('.npdlg [data-dr="cov"]').first().click();
      await off.p.waitForFunction(() => /blocks on the page types measured/.test(document.getElementById('stardust-host').shadowRoot.querySelector('.npdlg ol.np-log')?.textContent || ''), null, { timeout: T(10) }).catch(() => {
        throw new Error('today\'s coverage is not listed in the window');
      });
      clean(off.problems, 'problems with the switch off');
      // the menu's row at full size, with a project open: there today, not drawn with the switch on
      const full = async (w) => {
        await w.p.goto(`${MINE}/line-b`);
        await w.p.addScriptTag({ url: `${MINE}/capture.js` });
        await w.p.addScriptTag({ url: `${MINE}/overlay.js` });
        await up(w.p);
      };
      await full(off);
      await host(off.p)('.bar .more').click();
      await host(off.p)('.menu [data-a="design"]').waitFor({ timeout: T(5) });
      const today = { there: await host(off.p)('.menu [data-a="migrate"]').count(), shown: await host(off.p)('.menu [data-a="migrate"]').isVisible().catch(() => false) };
      await full(t);
      await host(p)('.nx-bar [data-n="mark"]').click();
      await host(p)('.menu [data-a="design"]').waitFor({ timeout: T(5) });
      const next = await host(p)('.menu [data-a]').evaluateAll((els) => els.map((el) => el.dataset.a));
      if (today.there !== 1 || !today.shown || next.includes('migrate')) throw new Error(`the menu's row "Migrate this page": ${j({ today, next })}`);
      clean(off.problems, 'problems with the switch off, at full size');
      clean(problems, 'problems');
      // a phone, with the switch asked for: today's interface
      const ph = await tab({ width: 480, height: 900 });
      await ph.p.goto(`${MINE}/line-b?sl-system=${id}`);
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
