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
// The navigator on every board, a block in place, "Details" (docs/NEXT.md, "next-09c-navigator-block"). The steps need a site the
// server reads as an Edge Delivery one: this file brings a server of its own (the smoke's, on a port of its own, fresh state) and
// opens the made-up site of server.mjs (/acme/…: four pages, a query index, a navigation and a footer, so its map is whole) with
// window.__SL_PAGE_URL set to the page's address on that site. Nothing leaves this machine. A request on a draft is answered here
// (design/draft/ask is held with a route), and what act or ask decides is given by a route of this file where a step needs it.
// They are the twins of the first smoke's steps on a block's board: the navigator's lists; another block, in place; Details;
// assemble with Command-click; Open is in place, with no load
import path from 'node:path';
import { startApi } from '../harness.mjs';

const ACME_SITE = 'https://main--shop--acme.aem.page';

export default async function navigator({ browser, step, before, watch, up, OUT, API, T }) {
  const port = Number(new URL(API).port) + 11;
  const MINE = `http://127.0.0.1:${port}`;
  const api = await startApi({ port, env: { SL_ON: 'next' } });
  const made = [];
  // a window of its own. ui: the switch as asked (null: nothing asked, today's interface). eds: the page is one of the made-up
  // Edge Delivery site (else a page of this machine, which no design route reads). nav: the navigator as it was left
  const tab = async ({ ui = 'next', theme = 'dark', eds = true, width = 1440, height = 900, nav = null } = {}) => {
    const ctx = await browser.newContext({ viewport: { width, height } });
    made.push(ctx);
    await before(ctx, ui ? { __SL_API: MINE, __SL_UI: ui } : { __SL_API: MINE });
    await ctx.addInitScript(([th, origin, on, kept]) => {
      try {
        localStorage.setItem('sl:theme', th);
        if (kept !== null && !localStorage.getItem('smoke:nav')) {
          localStorage.setItem('smoke:nav', '1');
          localStorage.setItem('sl:nx-nav', kept);
        }
      } catch {}
      if (on && window === window.top) window.__SL_PAGE_URL = `${origin}${location.pathname}`;
    }, [theme, ACME_SITE, eds, nav]);
    const p = await ctx.newPage();
    const problems = watch(p, MINE);
    const asked = [];
    const sent = {};
    p.on('request', (rq) => {
      const u = rq.url();
      if (!u.startsWith(`${MINE}/api/`)) return;
      const r = new URL(u).pathname.slice(5);
      asked.push(r);
      try {
        (sent[r] ||= []).push(JSON.parse(rq.postData() || '{}'));
      } catch {}
    });
    // a request on a draft: answered here ("nothing changed", in the route's own shape), and what was asked is kept
    const asks = [];
    await p.route('**/api/design/draft/ask', async (route) => {
      asks.push(JSON.parse(route.request().postData() || '{}'));
      await route.fulfill({ contentType: 'application/json', body: JSON.stringify({ changed: false, say: 'Nothing changed: the smoke answers a request on a draft itself.' }) }).catch(() => {});
    });
    return { ctx, p, problems, asked, sent, asks };
  };
  const open = async (p, address) => {
    await p.goto(`${MINE}${address}`);
    await p.addScriptTag({ url: `${MINE}/capture.js` });
    await p.addScriptTag({ url: `${MINE}/overlay.js` });
    await up(p);
  };
  const clean = (problems, what) => {
    const real = problems.filter((x) => !/no usage data key/.test(x));
    problems.length = 0;
    if (real.length) throw new Error(`${what}: ${real.join('; ')}`);
  };
  const SHOTS = process.env.SMOKE_SHOTS || '';
  const shot = async (p, name) => {
    await p.screenshot({ path: path.join(OUT, `09c-${name}.png`) }).catch(() => {});
    if (SHOTS) await p.screenshot({ path: path.join(SHOTS, `09c-${name}.png`) }).catch(() => {});
  };
  const must = (ok, what) => {
    if (!ok) throw new Error(what);
  };
  const j = (x) => JSON.stringify(x).slice(0, 1200);
  const nav = (p) => p.evaluate(() => window.__slNext.nav());
  const block = (p) => p.evaluate(() => window.__slNext.block());
  const site = (p) => p.evaluate(() => window.__slNext.site());
  const where = (p) => p.evaluate(() => window.__slNext.where());
  const until = (p, fn, arg, what) => p.waitForFunction(fn, arg, { timeout: T(30) }).catch(async () => {
    const said = await p.evaluate(() => ({ at: location.search, site: !!window.__slNext?.site?.(), block: window.__slNext?.block?.(), where: window.__slNext?.where?.(), nodes: [...document.querySelectorAll('.sl-bd-node')].map((x) => x.dataset.id).slice(0, 8), line: window.__slNext?.bar?.().words, nav: window.__slNext?.nav?.() })).catch(() => null);
    throw new Error(`${what}: ${j(said)}`);
  });
  // a count kept on this side (requests seen, requests held) has come to what is waited for
  const count = async (fn, what) => {
    const t0 = Date.now();
    while (!fn()) {
      if (Date.now() - t0 > T(25)) throw new Error(what);
      await new Promise((ok) => {
        setTimeout(ok, 50);
      });
    }
  };
  const inHost = (p, sel) => p.locator(`#stardust-host ${sel}`);
  const press = (loc, what, o = {}) => loc.click({ timeout: T(8), ...o }).catch((e) => {
    throw new Error(`${what} could not be pressed: ${String(e.message).split('\n').slice(0, 10).join(' / ').slice(0, 700)}`);
  });
  // the navigator read: open, and its lists there
  const listed = (p) => until(p, () => {
    const n = window.__slNext.nav?.();
    return !!n && n.open && n.loaded && !n.loading;
  }, null, 'the navigator did not list the site');
  const navButton = (p) => p.locator('.sl-cv-bar .sl-cv-navtg:not(.sl-cv-proptg)');
  const rowOf = (p, group, label) => p.locator(`.nx-nav .nx-nav-gr[data-g="${group}"] .nx-nav-it`, { hasText: label }).first();
  const siteUp = (p) => until(p, () => {
    const s = window.__slNext.site?.();
    return !!s && s.up && !s.reading && s.groups.length > 0;
  }, null, 'the site was not drawn');
  const blockUp = (p, id) => until(p, (b) => {
    const x = window.__slNext.block?.();
    return !!x && x.up && x.id === b && !!document.querySelector(`.sl-bd-node .${b}`);
  }, id, `the board of ${id} did not come`);
  const pageBoard = (p) => until(p, () => window.__slNext.step?.().mounted && !window.__slNext.site?.() && !window.__slNext.block?.(), null, 'the page’s board did not come');
  const fullSize = (p) => until(p, () => window.__slNext.where().view === 'full' && !window.__slNext.block() && !window.__slNext.site?.(), null, 'the page at full size did not come');
  const key = async (p, k) => {
    const mac = await p.evaluate(() => /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent));
    await p.keyboard.press(`${mac ? 'Meta' : 'Control'}+${k}`);
  };
  const design = (p) => p.evaluate(async (a) => {
    const r = await fetch(`${a}/api/design/site`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ url: window.__SL_PAGE_URL }) });
    return r.json();
  }, MINE);
  const drafts = (p) => p.evaluate(async (a) => {
    const r = await fetch(`${a}/api/design/drafts`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ url: window.__SL_PAGE_URL }) });
    return (await r.json()).drafts || [];
  }, MINE);
  const mark = (p) => p.evaluate(() => {
    window.__smokeMark = (window.__smokeMark || 0) + 1;
    return window.__smokeMark;
  });
  const marked = (p) => p.evaluate(() => window.__smokeMark || 0);
  const askText = (p) => p.evaluate(() => window.__slNext.ask().text);
  const askReady = async (p) => {
    // (the panel comes back as it was left, by any window of this person: closed, the ask is above the toolbar)
    await p.waitForFunction(() => !!window.__slNext.ask().at, null, { timeout: T(15) }).catch(() => {});
    if ((await p.evaluate(() => window.__slNext.ask().at)) !== 'bar' && await inHost(p, '.nx-panel.open').count()) await inHost(p, '.nx-panel .nx-panel-x').click();
    await askAtBar(p);
  };
  const askAtBar = (p) => p.waitForFunction(() => window.__slNext.ask().at === 'bar', null, { timeout: T(15) }).catch(async () => {
    throw new Error(`the ask is not above the toolbar: ${j(await p.evaluate(() => {
      const r = document.getElementById('stardust-host').shadowRoot;
      return { at: window.__slNext.ask().at, start: r.querySelector('.startwrap')?.textContent.slice(0, 300), panel: !!r.querySelector('.nx-panel.open'), card: r.querySelector('.nx-card.open')?.textContent.slice(0, 200), stopped: window.__stardustLive.stopped };
    }))}`);
  });
  // what act or ask decides, given by this file for one tab: every request typed above the toolbar is read as `output`
  const decide = (p, output, more = {}) => p.route('**/api/ask/route', async (route) => {
    const b = JSON.parse(route.request().postData() || '{}');
    await route.fulfill({ contentType: 'application/json', body: JSON.stringify({ act: { output, text: b.text, ...more } }) }).catch(() => {});
  });
  const send = async (p, words) => {
    const ta = inHost(p, '.nx-ask textarea');
    await ta.fill(words);
    await ta.press('Enter');
  };
  const changes = (p) => inHost(p, '.nx-bar [data-n="changes"]');

  try {
    const A = await tab();

    await step('the navigator on the site: shut until it is opened, by its button and its key only; its lists with design/site’s counts; the site’s menu behind its head', async () => {
      await open(A.p, '/acme/home?sl-system');
      await siteUp(A.p);
      let n = await nav(A.p);
      must(n && n.open === false && n.board === 'site', `the navigator at the start: ${j(n)}`);
      must(!A.asked.includes('site/pages') && !A.asked.includes('site/progress'), `shut, it read its lists: ${A.asked.join()}`);
      must(await A.p.locator('.sl-cv-bar .sl-cv-proptg').isHidden(), 'the top bar offers a right panel on the site');
      // its button: lit when open; its lists
      await press(navButton(A.p), 'the navigator’s button');
      await listed(A.p);
      n = await nav(A.p);
      const d = await design(A.p);
      must(await navButton(A.p).evaluate((b) => b.classList.contains('on') && b.getAttribute('aria-label') === 'The navigator' && /\\$/.test(b.dataset.key)), 'the button is not lit, or is not the navigator’s');
      must(n.head.name && n.head.state === 'As found: read from the site' && n.head.menu, `the head: ${j(n.head)}`);
      const g = Object.fromEntries(n.groups.map((x) => [x.key, x]));
      must(!g.here, 'On this page is listed on the site');
      must(g.colours && n.rows.some((r) => r.group === 'colours' && r.label === 'Colour' && r.count), `Colours and type: ${j(n.rows.filter((r) => r.group === 'colours'))}`);
      must(g.blocks?.count === String(d.blocks.length) && d.blocks.length === 4, `Blocks ${g.blocks?.count}, design/site has ${d.blocks.length}`);
      const hero = n.rows.find((r) => r.group === 'blocks' && r.v === 'hero');
      must(d.pages.whole === true && hero?.count === '3 pages' && /sl-component=hero/.test(hero.href), `the hero's row, on a map that is whole: ${j(hero)}`);
      must(g.types?.count === String(d.pageTypes.length) && n.rows.some((r) => r.group === 'types' && r.label === 'Product' && r.count === '2 pages'), `Page types: ${j(n.rows.filter((r) => r.group === 'types'))}`);
      const pages = n.rows.filter((r) => r.group === 'pages');
      must(g.pages?.title === 'All pages' && g.pages.count === '4' && pages.length === 4 && pages[0].count === 'you came from here' && /^\/acme\/home\?sl-variants$/.test(pages[0].href), `All pages: ${j(g.pages)} ${j(pages)}`);
      must(g.progress && /^\d+$/.test(g.progress.count), `In progress: ${j(g.progress)}`);
      must(!g.signals, 'Signals are listed with no piece that reads them');
      must(!n.groups.some((x) => x.again), `a group failed: ${j(n.groups)}`);
      // the board is fitted beside it: no frame lies under the navigator
      await press(A.p.locator('.sl-cv-bar .zoom [data-zoom="fit"]'), 'Fit').catch(() => {});
      await A.p.waitForFunction(() => {
        const r = document.querySelector('.nx-nav').getBoundingClientRect();
        return ![...document.querySelectorAll('.sl-bd-node')].some((x) => x.getBoundingClientRect().left < r.right);
      }, null, { timeout: T(8) }).catch(() => {
        throw new Error('frames lie under the navigator at Fit');
      });
      await shot(A.p, 'navigator-site-dark');
      // the site's menu behind its head, over the navigator
      await press(A.p.locator('.nx-nav .nx-site-pick'), 'the navigator’s head');
      await A.p.locator('.nx-site-menu').waitFor({ timeout: T(8) });
      const over = await A.p.evaluate(() => {
        const m = document.querySelector('.nx-site-menu').getBoundingClientRect();
        const el = document.elementFromPoint(m.left + 30, m.top + 16);
        return !!el?.closest('.nx-site-menu');
      });
      must(over, 'the site’s menu lies under the navigator');
      must(!(await A.p.locator('.sl-cv-bar .nx-site-pick').count()), 'the site’s menu still has a button in the top bar');
      await shot(A.p, 'navigator-site-menu-dark');
      await A.p.keyboard.press('Escape');
      await A.p.locator('.nx-site-menu').waitFor({ state: 'detached', timeout: T(8) });
      // its key shuts and opens it; nothing else does: a frame selected, the panel opened
      await key(A.p, 'Backslash');
      await until(A.p, () => window.__slNext.nav().open === false, null, 'the key did not shut the navigator');
      await key(A.p, 'Backslash');
      await until(A.p, () => window.__slNext.nav().open === true, null, 'the key did not open the navigator');
      await A.p.evaluate(() => window.__slBoard.select('sblock:hero'));
      await changes(A.p).click();
      await A.p.waitForFunction(() => document.getElementById('stardust-host').shadowRoot.querySelector('.nx-panel.open'), null, { timeout: T(8) });
      await until(A.p, () => window.__slNext.nav().lit.join() === 'Hero', null, 'the row of the frame selected is not lit');
      must((await nav(A.p)).open, 'the navigator shut when the panel opened');
      await changes(A.p).click();
      // it comes back as it was left
      await open(A.p, '/acme/home?sl-system');
      await siteUp(A.p);
      await listed(A.p);
      clean(A.problems, 'the navigator on the site');
    });

    await step('the navigator open on the site before the colours and type are read says "Reading…" in their place and lists them when they come; the row under the pointer stays under it, and the focus on its row', async () => {
      // (a real site's foundation takes seconds to read: the navigator, kept open, has read its lists before it comes. Here the
      // foundation's answer is held until the navigator says its lists are read)
      // (a window low enough for the navigator's list to scroll, as a real site's does)
      const F = await tab({ nav: '1', height: 440 });
      let release = () => {};
      const gate = new Promise((ok) => {
        release = ok;
      });
      await F.p.route('**/api/design/foundation', async (route) => {
        await gate;
        await route.continue().catch(() => {});
      });
      try {
        await open(F.p, '/acme/products/teapot?sl-system');
        await listed(F.p);
        const early = await nav(F.p);
        must(early.board === 'site' && early.groups.some((x) => x.key === 'blocks') && !early.rows.some((r) => r.group === 'colours') && !early.groups.some((x) => x.again), `the navigator before the foundation came: ${j({ groups: early.groups, colours: early.rows.filter((r) => r.group === 'colours') })}`);
        // the group's place is held from the start: its title, first, and "Reading…"
        must(early.groups[0]?.key === 'colours' && j(early.groups[0].said) === j(['Reading…']), `while the colours and type are read their group does not say so, first: ${j(early.groups.slice(0, 2))}`);
        // (and the site's frames are drawn, so that nothing else is on its way that would draw the overlay again)
        await until(F.p, () => {
          const x = window.__slNext.site?.();
          return !!x && x.up && !x.reading && x.frames.length > 1 && !/-|loading/.test(x.frames.replace(/^-/, ''));
        }, null, 'the site’s frames were not drawn while the foundation was on its way');
        await F.p.waitForTimeout(1500);
        // the pointer over a row of Blocks, the keyboard's focus on a row of Page types
        const over = F.p.locator('.nx-nav .nx-nav-gr[data-g="blocks"] .nx-nav-it').first();
        await over.hover();
        const held = () => F.p.evaluate(() => {
          const ls = document.querySelector('.nx-nav .nx-nav-ls');
          const row = ls.querySelector('.nx-nav-it:hover');
          const a = document.activeElement?.closest?.('.nx-nav-it') || null;
          return { over: row ? `${row.dataset.nav}:${row.dataset.v}` : '', top: row ? Math.round(row.getBoundingClientRect().top) : null, focus: a ? `${a.dataset.nav}:${a.dataset.v}` : '', scrolls: ls.scrollHeight > ls.clientHeight, y: Math.round(ls.scrollTop) };
        });
        await F.p.evaluate(() => document.querySelector('.nx-nav .nx-nav-gr[data-g="types"] .nx-nav-it').focus({ preventScroll: true }));
        const was = await held();
        must(!!was.over && !!was.focus && was.scrolls, `before the colours and type come: ${j(was)}`);
        release();
        await siteUp(F.p);
        await F.p.waitForFunction(() => {
          const n = window.__slNext.nav();
          return n.groups.some((x) => x.key === 'colours') && n.rows.some((r) => r.group === 'colours' && r.label === 'Colour' && r.count);
        }, null, { timeout: T(8) }).catch(async () => {
          const n = await nav(F.p);
          throw new Error(`the root’s card has its ${(await F.p.evaluate(() => window.__slNext.site().groups.length))} groups and the navigator lists no "Colours and type": its groups are ${n.groups.map((x) => x.key).join(', ')}`);
        });
        const now = await held();
        must(now.over === was.over && Math.abs(now.top - was.top) <= 2, `the row under the pointer moved when the colours and type came: ${j({ was, now })}`);
        must(now.focus === was.focus, `the row that held the focus lost it when the colours and type came: ${j({ was, now })}`);
        clean(F.problems, 'the navigator before the foundation');
      } finally {
        release();
        await F.ctx?.close().catch(() => {});
      }
    });

    await step('the field narrows every list and finds a page on the server; nothing is drawn as markup; a read that fails says so, with Try again', async () => {
      const q = A.p.locator('.nx-nav .nx-nav-q');
      const before0 = A.asked.filter((r) => r === 'site/pages').length;
      await q.click();
      await q.pressSequentially('teapot', { delay: 20 });
      await until(A.p, () => {
        const n = window.__slNext.nav();
        return !n.finding && n.rows.some((r) => r.group === 'pages');
      }, null, 'the page was not found');
      let n = await nav(A.p);
      must(n.rows.length === 1 && n.rows[0].label === 'The teapot' && n.rows[0].href === '/acme/products/teapot?sl-variants', `"teapot" lists ${j(n.rows)}`);
      must(A.asked.filter((r) => r === 'site/pages').length === before0 + 1 && A.sent['site/pages'].at(-1).q === 'teapot', `the server was asked ${A.asked.filter((r) => r === 'site/pages').length - before0} times for six keys`);
      // the keyboard: Tab from the field reaches the first row, and the focus is shown on it
      await q.fill('');
      await q.press('Tab');
      const ring = await A.p.evaluate(() => {
        const el = document.activeElement;
        return { row: !!el?.closest?.('.nx-nav-ls') && el.matches('.nx-nav-it'), outline: getComputedStyle(el).outlineStyle, width: getComputedStyle(el).outlineWidth };
      });
      must(ring.row && ring.outline === 'solid' && ring.width === '2px', `the focus on a row of the navigator: ${j(ring)}`);
      await q.click();
      // a colour and a block by their names; typing moves nothing
      await q.fill('');
      await q.pressSequentially('brand', { delay: 10 });
      await until(A.p, () => window.__slNext.nav().rows.some((r) => r.group === 'colours' && /brand-red/.test(r.label)), null, 'the colour was not found by its name');
      await q.fill('card');
      await until(A.p, () => {
        const r = window.__slNext.nav().rows;
        return r.some((x) => x.group === 'blocks' && x.v === 'cards') && !r.some((x) => x.group === 'blocks' && x.v === 'hero');
      }, null, 'the blocks were not narrowed');
      must((await site(A.p)) !== null && (await where(A.p)).view === 'site', 'typing in the field moved the view');
      // words that match nothing, and words that would be markup
      await q.fill('<img src=x onerror="window.__nx9=1">');
      await until(A.p, () => !window.__slNext.nav().finding && window.__slNext.nav().said.length === 1, null, 'nothing was said for words that match nothing');
      n = await nav(A.p);
      must(/^Nothing here is named “<img/.test(n.said[0]) && !(await A.p.evaluate(() => window.__nx9 || document.querySelector('.nx-nav img'))), `the words typed were drawn as markup: ${n.said[0]}`);
      await q.press('Escape');
      await until(A.p, () => window.__slNext.nav().rows.length > 8, null, 'Escape did not empty the field');
      // what the server says is text too: a block's title, a page type's name, a page's title; a path is a path of this site
      await A.p.route('**/api/design/site', async (route) => {
        const r = await route.fetch();
        const b = await r.json();
        b.blocks[0].title = '<b onclick="window.__nx9=2">Bold</b>';
        b.pageTypes[0].name = '<i>Type</i>';
        await route.fulfill({ response: r, json: b });
      });
      await A.p.route('**/api/site/pages', async (route) => {
        const r = await route.fetch();
        const b = await r.json();
        if (b.pages?.[1]) Object.assign(b.pages[1], { title: '<u>Title</u>', path: '//elsewhere.example/x' });
        await route.fulfill({ response: r, json: b });
      });
      await open(A.p, '/acme/home?sl-system');
      await siteUp(A.p);
      await listed(A.p);
      n = await nav(A.p);
      const odd = await A.p.evaluate(() => ({ els: document.querySelectorAll('.nx-nav-ls b, .nx-nav-ls i, .nx-nav-ls u, .nx-nav-ls [onclick]').length, out: [...document.querySelectorAll('.nx-nav a[href]')].filter((a) => a.host !== location.host).length, title: [...document.querySelectorAll('.nx-nav-ls .nx-nav-it')].find((x) => x.textContent.startsWith('<u>'))?.localName }));
      must(n.rows.some((r) => r.label === '<b onclick="window.__nx9=2">Bold</b>') && n.rows.some((r) => r.label === '<i>Type</i>') && odd.title === 'div' && !odd.els && !odd.out, `the server's words: ${j(odd)} ${j(n.rows.map((r) => r.label))}`);
      await A.p.unroute('**/api/design/site');
      await A.p.unroute('**/api/site/pages');
      // a read that fails: said in its group, with Try again; never "nothing here"
      let fail = true;
      await A.p.route('**/api/site/pages', async (route) => {
        if (fail) await route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: 'the store is down' }) });
        else await route.continue();
      });
      await open(A.p, '/acme/home?sl-system');
      await siteUp(A.p);
      await listed(A.p);
      n = await nav(A.p);
      const pg = n.groups.find((x) => x.key === 'pages');
      must(pg?.again && /could not be read: .*the store is down/.test(pg.said.join(' ')) && !n.rows.some((r) => r.group === 'pages'), `a failed read of the pages: ${j(pg)}`);
      must(n.groups.find((x) => x.key === 'blocks')?.count === '4', 'the other lists went with the one that failed');
      fail = false;
      await press(A.p.locator('.nx-nav .nx-nav-gr[data-g="pages"] [data-nav="again"]'), 'Try again');
      await until(A.p, () => window.__slNext.nav().rows.filter((r) => r.group === 'pages').length === 4, null, 'Try again did not read the pages');
      await A.p.unroute('**/api/site/pages');
      A.problems.length = 0;
    });

    await step('a block opens in place from the navigator: no load, no new tab, the address follows, the navigator stays; Back, Forward and B', async () => {
      const m = await mark(A.p);
      const tabs = A.ctx.pages().length;
      await press(rowOf(A.p, 'blocks', 'Hero'), 'the Hero row');
      await blockUp(A.p, 'hero');
      let w = await where(A.p);
      let b = await block(A.p);
      let n = await nav(A.p);
      must((await marked(A.p)) === m && A.ctx.pages().length === tabs, `a load or a new tab: mark ${await marked(A.p)}, ${A.ctx.pages().length} tabs`);
      must(/[?&]sl-component=hero/.test(A.p.url()) && !/sl-system/.test(A.p.url()), `the address: ${A.p.url()}`);
      must(w.view === 'board' && w.crumbs.map((c) => c.name).slice(1).join('|') === 'Blocks|Hero' && w.crumbs[0].way && w.crumbs.at(-1).here && w.on === 'block:hero', `the address on a block's board: ${j(w)}`);
      must(b.from === 'site' && b.pushed && n.open && n.board === 'block' && n.lit.includes('Hero'), `the board: ${j(b)}; the navigator: open ${n.open}, lit ${n.lit.join()}`);
      await listed(A.p);
      n = await nav(A.p);
      must(n.rows.filter((r) => r.group === 'here').map((r) => r.v).join() === 'cards,hero', `On this page: ${j(n.rows.filter((r) => r.group === 'here'))}`);
      // Back: the site again, in place; Forward: the block again; B: back to where one came from
      await A.p.goBack();
      await siteUp(A.p);
      must((await marked(A.p)) === m && /sl-system/.test(A.p.url()) && !/sl-component/.test(A.p.url()) && (await block(A.p)) === null, `Back from the block: ${A.p.url()}`);
      must((await nav(A.p)).open, 'the navigator shut by itself on the way back');
      await A.p.goForward();
      await blockUp(A.p, 'hero');
      must((await marked(A.p)) === m, 'Forward loaded the page');
      await A.p.keyboard.press('b');
      await siteUp(A.p);
      must((await marked(A.p)) === m && /sl-system/.test(A.p.url()) && (await block(A.p)) === null, `B on the block's board: ${A.p.url()}`);
      // two quick presses make one board
      await listed(A.p);
      const len0 = await A.p.evaluate(() => history.length);
      await A.p.evaluate(() => {
        const a = document.querySelector('.nx-nav .nx-nav-gr[data-g="blocks"] .nx-nav-it[data-v="hero"]');
        a.click();
        a.click();
      });
      await blockUp(A.p, 'hero');
      must((await A.p.evaluate(() => history.length)) === len0, 'two presses made two entries');
      await A.p.goBack();
      await siteUp(A.p);
      must(/sl-system/.test(A.p.url()), `after two presses, Back: ${A.p.url()}`);
      // the site's name on a block's board steps out to the site, in place, and Back returns to the block
      await listed(A.p);
      await press(rowOf(A.p, 'blocks', 'Quote'), 'the Quote row');
      await blockUp(A.p, 'quote');
      await press(A.p.locator('.sl-cv-bar .crumbs a').first(), 'the site’s name');
      await siteUp(A.p);
      must((await marked(A.p)) === m && (await block(A.p)) === null, 'the site’s name loaded the page');
      await A.p.goBack();
      await blockUp(A.p, 'quote');
      await A.p.goBack();
      await siteUp(A.p);
      w = await where(A.p);
      b = await block(A.p);
      n = await nav(A.p);
      must(w.view === 'site' && b === null && n.open && (await marked(A.p)) === m, `back on the site: ${j(w)}`);
      const left = await A.p.evaluate(() => ({ navs: document.querySelectorAll('.nx-nav').length, stages: document.querySelectorAll('.sl-cv-stage').length, bars: document.querySelectorAll('.sl-cv-bar').length }));
      must(left.navs === 1 && left.stages === 1 && left.bars === 1, `boards left behind: ${j(left)}`);
      clean(A.problems, 'a block in place');
    });

    await step('Open on a block’s frame of the site is its board, in place (twin of "Open navigates"); the tool says so; the state says how far it reaches', async () => {
      const m = await marked(A.p);
      await A.p.evaluate(() => window.__slBoard.select('sblock:columns'));
      const tool = A.p.locator('.sl-bd-tools [data-t="open"]');
      await tool.waitFor({ timeout: T(8) });
      const says = await tool.evaluate((b) => b.dataset.tip || b.getAttribute('aria-label') || b.title);
      must(says === 'Open its board', `the Open tool says ${says}`);
      await press(tool, 'Open');
      await blockUp(A.p, 'columns');
      const b = await block(A.p);
      must((await marked(A.p)) === m && /sl-component=columns/.test(A.p.url()) && b.from === 'site', `Open on a block's frame: ${A.p.url()} ${j(b)}`);
      await until(A.p, () => /^Reaches 2 pages/.test(window.__slNext.where().state), null, 'the state does not say how far the block reaches');
      clean(A.problems, 'Open on the site');
    });

    await step('on a block’s board: another block in place; Command-click assembles; the card and the state say how far it reaches; Details says where it lives', async () => {
      const m = await marked(A.p);
      await listed(A.p);
      // another block, in place (twin): the bar, the navigator and the address follow
      await press(rowOf(A.p, 'blocks', 'Hero'), 'Hero');
      await blockUp(A.p, 'hero');
      await until(A.p, () => /^Reaches 3 pages/.test(window.__slNext.where().state), null, 'the state does not say how far the block reaches');
      let w = await where(A.p);
      must((await marked(A.p)) === m && /sl-component=hero/.test(A.p.url()) && w.crumbs.at(-1).name === 'Hero', `another block in place: ${A.p.url()} ${j(w)}`);
      must(await A.p.locator('.sl-cv-bar .nx-state').evaluate((el) => /^Reaches 3 pages/.test(el.textContent)), 'the top bar does not say how far the block reaches');
      // the card above the panel's list says it before anything is asked
      await changes(A.p).click();
      await until(A.p, () => !!window.__slNext.block()?.card, null, 'the block’s card did not come with the panel');
      let b = await block(A.p);
      must(b.card.reach === 'Reaches 3 pages' && /every page that has it/.test(b.card.says) && /saving asks first/.test(b.card.says) && b.card.buttons.join() === 'Details', `the block's card: ${j(b.card)}`);
      // (the chip of full size is not drawn on a board entered in place, with the panel open or shut)
      await A.p.waitForFunction(() => {
        const c = document.getElementById('stardust-host').shadowRoot.querySelector('.nx-where');
        return !c || getComputedStyle(c).display === 'none';
      }, null, { timeout: T(8) }).catch(() => {
        throw new Error('the chip of full size is drawn on a block’s board');
      });
      await shot(A.p, 'block-in-place-dark');
      // Details: a face of the panel, from the card, the top bar's button and its key
      await press(inHost(A.p, '.nx-blockcard [data-bc="details"]'), 'Details, on the card');
      await until(A.p, () => !!window.__slNext.block()?.details, null, 'Details did not open');
      b = await block(A.p);
      must(b.details.sub === 'Details' && b.details.sections.slice(0, 2).join('|') === 'Where it reaches|Where it lives' && b.details.sections.some((s) => /^Variants/.test(s)), `Details: ${j(b.details)}`);
      must(b.details.reach === 'Reaches 3 pages' && b.details.lives.some((x) => /^Code: .*repository/.test(x)) && b.details.lives.some((x) => /^Content: In the documents of the pages that use it: \/acme\/home, \/acme\/products\/kettle, \/acme\/products\/teapot\.$/.test(x)), `where it lives: ${j(b.details.lives)}`);
      must(b.card === null && await A.p.locator('.sl-cv-bar .sl-cv-proptg').evaluate((x) => x.classList.contains('on') && x.getAttribute('aria-label') === 'Details'), 'the top bar’s Details is not lit');
      must(!(await A.p.locator('.sl-cv-props').count()), 'the Properties aside was made');
      await shot(A.p, 'details-dark');
      await key(A.p, 'Period');
      await until(A.p, () => !window.__slNext.block()?.details && !!window.__slNext.block()?.card, null, 'the key did not shut Details');
      await press(A.p.locator('.sl-cv-bar .sl-cv-proptg'), 'Details, in the top bar');
      await until(A.p, () => !!window.__slNext.block()?.details, null, 'the top bar’s button did not open Details');
      await press(A.p.locator('.sl-cv-bar .sl-cv-proptg'), 'Details, in the top bar');
      await until(A.p, () => !window.__slNext.block()?.details, null, 'the top bar’s button did not shut Details');
      await changes(A.p).click();
      // Command-click (Ctrl off a Mac) on a block: under the one shown, assembled (twin)
      const mac = await A.p.evaluate(() => /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent));
      await press(rowOf(A.p, 'blocks', 'Cards'), 'Cards, with Command', { modifiers: [mac ? 'Meta' : 'Control'] });
      await until(A.p, () => /^Assembled: /.test(window.__slNext.where().crumbs.at(-1)?.name || ''), null, 'the block was not assembled under the one shown');
      w = await where(A.p);
      must(w.crumbs.at(-1).name === 'Assembled: Hero · Cards' && (await marked(A.p)) === m && A.ctx.pages().length === 1, `assembled: ${j(w.crumbs)}, ${A.ctx.pages().length} tabs`);
      // a new block, from the "+" at the title: its board, in place
      await press(A.p.locator('.nx-nav [data-nav="new"]'), 'the new block’s +');
      await until(A.p, () => window.__slNext.block()?.fresh === true && /sl-new-block/.test(location.search), null, 'the new block’s board did not come');
      must((await marked(A.p)) === m, 'a new block’s board loaded the page');
      A.problems.length = 0;
    });

    await step('the light theme: the navigator, the site’s menu, the block’s card and Details read on the light ground', async () => {
      const L = await tab({ theme: 'light', nav: '1' });
      await open(L.p, '/acme/home?sl-system');
      await siteUp(L.p);
      await listed(L.p);
      const c = await L.p.evaluate(() => {
        const cs = (el) => getComputedStyle(el);
        const n = document.querySelector('.nx-nav');
        return { ground: cs(n).backgroundColor, ink: cs(n.querySelector('.nx-nav-it span')).color, grey: cs(n.querySelector('.nx-nav-it small')).color };
      });
      must(c.ground === 'rgb(255, 255, 255)' && c.ink === 'rgb(29, 29, 31)' && c.grey === 'rgb(99, 99, 107)', `the navigator in the light theme: ${j(c)}`);
      await press(L.p.locator('.nx-nav .nx-site-pick'), 'the navigator’s head');
      await L.p.locator('.nx-site-menu').waitFor({ timeout: T(8) });
      await shot(L.p, 'navigator-site-light');
      await L.p.keyboard.press('Escape');
      await press(rowOf(L.p, 'blocks', 'Hero'), 'the Hero row');
      await blockUp(L.p, 'hero');
      await press(L.p.locator('.sl-cv-bar .sl-cv-proptg'), 'Details');
      await until(L.p, () => !!window.__slNext.block()?.details, null, 'Details did not open');
      await shot(L.p, 'details-light');
      await press(L.p.locator('.sl-cv-bar .sl-cv-proptg'), 'Details');
      await until(L.p, () => !window.__slNext.block()?.details, null, 'Details did not shut');
      await changes(L.p).click();
      await until(L.p, () => !!window.__slNext.block()?.card, null, 'the block’s card did not come');
      await shot(L.p, 'block-in-place-light');
      clean(L.problems, 'the light theme');
      await L.ctx.close();
    });

    await step('the navigator on a page’s board: On this page, the page lit; a page type and a group step out to the site; a page goes into it', async () => {
      const B = await tab({ nav: '1' });
      await open(B.p, '/acme/home?sl-variants');
      await pageBoard(B.p);
      await listed(B.p);
      const m = await mark(B.p);
      const n = await nav(B.p);
      must(n.board === 'page' && n.open && !n.head.menu && /sl-system/.test(n.head.way) && n.head.state === '4 pages', `the head on a page's board: ${j(n.head)}`);
      must(n.rows.filter((r) => r.group === 'here').map((r) => r.v).join() === 'cards,hero' && n.lit.join() === 'Acme', `On this page ${j(n.rows.filter((r) => r.group === 'here'))}, lit ${n.lit.join()}`);
      must(n.groups.map((x) => x.key).join() === 'here,colours,blocks,types,pages,progress', `the groups on a page's board: ${n.groups.map((x) => x.key).join()}`);
      // the navigator is the board's one left panel: today's Usage data panel is not built since the signals on boards
      // (next.d/07c-signals-boards.mjs), and the top bar's left button is the navigator's
      const two = await B.p.evaluate(() => ({ mine: document.querySelectorAll('.nx-nav').length, old: document.querySelectorAll('.sl-cv-nav, .sl-pg-panel').length, button: document.querySelector('.sl-cv-bar .sl-cv-navtg:not(.sl-cv-proptg)')?.dataset.tip || '' }));
      must(two.mine === 1 && two.old === 0 && two.button === 'The navigator', `the panels on a page's board: ${j(two)}`);
      await shot(B.p, 'navigator-page-board-dark');
      // a page type: the site, in place, with that type's frame selected
      await press(rowOf(B.p, 'types', 'Product'), 'the Product row');
      await siteUp(B.p);
      await until(B.p, () => window.__slBoard.state.sel === 'ptype:/acme/products/kettle', null, 'the page type’s frame was not selected');
      await until(B.p, () => window.__slNext.nav().lit.join() === 'Product', null, 'the page type’s row is not lit');
      must((await marked(B.p)) === m && /sl-system/.test(B.p.url()), `a page type from a page's board: ${B.p.url()}`);
      // Back: the page's board again; a group of Colours and type: the site with that group open on the root's card
      await B.p.goBack();
      await pageBoard(B.p);
      await listed(B.p);
      await press(rowOf(B.p, 'colours', 'Space'), 'the Space row');
      await siteUp(B.p);
      await until(B.p, () => window.__slNext.site().groups.find((g) => g.key === 'space')?.open === true, null, 'the group was not opened on the root’s card');
      must((await marked(B.p)) === m, 'a group loaded the page');
      // this page, from the site: its board, in place. Another page: a load of its board
      await listed(B.p);
      await press(rowOf(B.p, 'pages', 'Acme'), 'this page’s row');
      await pageBoard(B.p);
      must((await marked(B.p)) === m && /sl-variants/.test(B.p.url()), `this page from the site: ${B.p.url()}`);
      await listed(B.p);
      await Promise.all([B.p.waitForURL(/\/acme\/about\?sl-variants$/, { timeout: T(20) }), press(rowOf(B.p, 'pages', 'About Acme'), 'another page’s row')]);
      B.problems.length = 0;
      await B.ctx.close();
    });

    await step('a design-system request typed on a page asks first; "Open the site" carries the press: the site in place, one draft, the request sent once', async () => {
      const C = await tab();
      await decide(C.p, 'design-system');
      await open(C.p, '/acme/home');
      await askReady(C.p);
      const m = await mark(C.p);
      const words = 'Make every heading a little heavier';
      await send(C.p, words);
      const q = inHost(C.p, '.nx-q');
      await q.waitFor({ timeout: T(15) });
      const said = await q.evaluate((el) => ({ says: el.querySelector('.nx-q-says').textContent, opts: [...el.querySelectorAll('.nx-q-opt')].map((o) => `${o.querySelector('b').textContent} / ${o.querySelector('small')?.textContent || ''}`), req: el.querySelector('.nx-req')?.textContent || '' }));
      must(said.says === 'This changes the design system, for every page. Open the site to make it there?' && said.opts.join('|') === 'Open the site / It starts a draft of the design system, named from your words.|Change this page only / ' && said.req === words, `the question: ${j(said)}`);
      must(!C.asked.some((r) => /^design\/draft\//.test(r)) && !(await drafts(C.p)).length && (await where(C.p)).view === 'full', `asking moved the view or made something: ${C.asked.filter((r) => /design/.test(r)).join()}`);
      // nothing holds the words but this document's memory: not the address, not what the browser keeps for the site
      const kept = await C.p.evaluate((w) => ({ at: location.href.includes('heavier'), local: Object.keys(localStorage).filter((k) => String(localStorage.getItem(k)).includes(w)) }), words);
      must(!kept.at && !kept.local.length, `the words are kept: ${j(kept)}`);
      // another request while it waits is not sent, and says why
      await send(C.p, 'something else');
      await C.p.waitForFunction(() => /Answer the question first/.test(window.__slNext.ask().note || ''), null, { timeout: T(8) });
      await inHost(C.p, '.nx-ask textarea').fill('');
      // the press
      await press(q.locator('.nx-q-opt[data-o="site"]'), 'Open the site');
      await siteUp(C.p);
      await count(() => C.asks.length >= 1, 'the request was not sent on the site');
      const ds = await drafts(C.p);
      must(C.asks.length === 1 && C.asks[0].text === words && ds.length === 1 && ds[0].name === words && C.asks[0].id === ds[0].id, `sent: ${j(C.asks)}; drafts: ${j(ds.map((d) => d.name))}`);
      await until(C.p, () => window.__slNext.site().state === 'draft', null, 'the site is not drawn with the draft');
      must((await marked(C.p)) === m && /sl-system=ds_/.test(C.p.url()) && !/sl-ask|heavier/.test(C.p.url()), `the site for the request: ${C.p.url()}`);
      must((await askText(C.p)) === '', `the words are still in the ask: "${await askText(C.p)}"`);
      // a reload of the site sends nothing more, and neither does Back then Forward
      await C.p.goBack();
      await fullSize(C.p);
      await C.p.goForward();
      await siteUp(C.p);
      await open(C.p, `/acme/home?sl-system=${ds[0].id}`);
      await siteUp(C.p);
      await until(C.p, () => window.__slNext.site().state === 'draft', null, 'the site by its address is not drawn with the draft');
      must(C.asks.length === 1 && (await drafts(C.p)).length === 1, `a reload or the history sent the request again: ${C.asks.length}`);
      clean(C.problems, 'a design-system request, opened on the site');

      // with a draft last open in this browser the answer names it, and the request goes into that draft
      await open(C.p, '/acme/home');
      await askReady(C.p);
      await send(C.p, 'Round the buttons more');
      await q.waitFor({ timeout: T(15) });
      const sub = await q.locator('.nx-q-opt[data-o="site"] small').textContent();
      must(sub === `It goes into the draft “${words}”.`, `the answer with a draft last open: ${sub}`);
      // (answered by its key, as a person presses it: 1, with the cursor in no field)
      await C.p.evaluate(() => document.getElementById('stardust-host').shadowRoot.activeElement?.blur?.());
      await C.p.keyboard.press('1');
      await count(() => C.asks.length >= 2, 'the second request was not sent');
      must(C.asks.length === 2 && C.asks[1].id === ds[0].id && C.asks[1].text === 'Round the buttons more' && (await drafts(C.p)).length === 1, `the second request: ${j(C.asks[1])}, ${(await drafts(C.p)).length} drafts`);

      // "Change this page only": today's way for that output, a comment of the page; the view stays, nothing goes to a draft
      await open(C.p, '/acme/home');
      await askReady(C.p);
      const n0 = C.asked.length;
      await send(C.p, 'Make this heading heavier here');
      await q.waitFor({ timeout: T(15) });
      await press(q.locator('.nx-q-opt[data-o="page"]'), 'Change this page only');
      await count(() => C.asked.slice(n0).some((r) => /^thread/.test(r)), `no comment was made on the page: ${C.asked.slice(n0).join()}`);
      must(C.asks.length === 2 && (await where(C.p)).view === 'full' && !C.asked.slice(n0).some((r) => /^design\/draft\/(new|ask)/.test(r)), `"Change this page only": ${C.asks.length} requests on a draft, view ${(await where(C.p)).view}`);
      C.problems.length = 0;
      await C.ctx.close();
    });

    await step('nothing sends that request but the press: not a late answer after Back, not Back then Forward, not a second press, not a draft that is gone', async () => {
      const D = await tab();
      await decide(D.p, 'design-system');
      await open(D.p, '/acme/home');
      await askReady(D.p);
      const q = inHost(D.p, '.nx-q');
      const site1 = q.locator('.nx-q-opt[data-o="site"]');
      // (the drafts the step before left on this site: none of them is this window's)
      const d0 = (await drafts(D.p)).length;
      // the site is slow to answer, and the person goes back before it has: the answer comes late and sends nothing
      let hold = null;
      let held = new Promise((ok) => {
        hold = ok;
      });
      await D.p.route('**/api/design/site', async (route) => {
        await held;
        await route.continue().catch(() => {});
      });
      await send(D.p, 'Warm the reds');
      await q.waitFor({ timeout: T(15) });
      await press(site1, 'Open the site');
      await until(D.p, () => window.__slNext.site?.()?.up === true, null, 'the site did not come');
      await D.p.goBack();
      await fullSize(D.p);
      hold();
      await until(D.p, () => window.__slNext.ask().text === 'Warm the reds', null, 'the words were not put back in the ask');
      must(!D.asks.length && !D.asked.includes('design/draft/new') && (await drafts(D.p)).length === d0, `a late answer sent the request: ${j(D.asks)}, ${D.asked.filter((r) => /draft/.test(r)).join()}`);
      // Back, then Forward, while the site is still being read: another mount of the site. Nothing is sent, and the words are
      // in the ask of the site, unsent
      held = new Promise((ok) => {
        hold = ok;
      });
      await inHost(D.p, '.nx-ask textarea').fill('');
      await send(D.p, 'Warm the reds again');
      await q.waitFor({ timeout: T(15) });
      await press(site1, 'Open the site');
      await until(D.p, () => window.__slNext.site?.()?.up === true, null, 'the site did not come');
      await D.p.goBack();
      await fullSize(D.p);
      await D.p.goForward();
      await until(D.p, () => window.__slNext.site?.()?.up === true, null, 'Forward did not bring the site');
      hold();
      await until(D.p, () => window.__slNext.ask().text === 'Warm the reds again', null, 'after Back then Forward the words are in no ask');
      must(!D.asks.length && !D.asked.includes('design/draft/new') && (await drafts(D.p)).length === d0 && (await site(D.p)).state === 'found', `Back then Forward sent the request: ${j(D.asks)}`);
      await D.p.unroute('**/api/design/site');
      await inHost(D.p, '.nx-ask textarea').fill('');
      await D.p.goBack();
      await fullSize(D.p);
      // two presses of the person's on "Open the site", one right after the other: one draft, one request
      await inHost(D.p, '.nx-ask textarea').fill('');
      await send(D.p, 'Cool the blues');
      await q.waitFor({ timeout: T(15) });
      const bx = await site1.boundingBox();
      await D.p.mouse.dblclick(bx.x + bx.width / 2, bx.y + bx.height / 2);
      await siteUp(D.p);
      await count(() => D.asks.length >= 1, 'the request was not sent');
      await until(D.p, () => window.__slNext.site().state === 'draft', null, 'the site is not drawn with the draft');
      const ds = (await drafts(D.p)).filter((d) => d.name === 'Cool the blues');
      must(D.asks.length === 1 && ds.length === 1 && (await drafts(D.p)).length === d0 + 1 && D.asks[0].text === 'Cool the blues' && D.asks[0].id === ds[0].id, `two presses: ${D.asks.length} requests, ${ds.length} drafts of ${(await drafts(D.p)).length} (${d0} before), ${j(D.asks)}`);
      // the draft the answer named is gone when the site opens: the site is as found, the request is not sent, the words are in the ask
      await open(D.p, '/acme/home');
      await askReady(D.p);
      const news = D.asked.filter((r) => r === 'design/draft/new').length;
      await send(D.p, 'Thin the lines');
      await q.waitFor({ timeout: T(15) });
      must(/It goes into the draft “Cool the blues”/.test(await q.locator('.nx-q-opt[data-o="site"] small').textContent()), 'the answer does not name the draft last open');
      await D.p.evaluate(async ([a, id]) => {
        await fetch(`${a}/api/design/draft/remove`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ url: window.__SL_PAGE_URL, id }) });
      }, [MINE, ds[0].id]);
      await press(site1, 'Open the site');
      await siteUp(D.p);
      await until(D.p, () => window.__slNext.ask().text === 'Thin the lines', null, 'the words were not put in the ask');
      const s = await site(D.p);
      must(s.state === 'found' && D.asks.length === 1 && (await drafts(D.p)).length === d0 && D.asked.filter((r) => r === 'design/draft/new').length === news, `a draft that is gone: ${s.state}, ${D.asks.length} requests, ${D.asked.filter((r) => r === 'design/draft/new').length - news} drafts asked for`);
      D.problems.length = 0;
      await D.ctx.close();
    });

    await step('a press nobody made sends nothing: a script’s click on the answer, a script’s key, a request nobody typed then a script’s click, thirty times each', async () => {
      const X = await tab();
      await decide(X.p, 'design-system');
      await open(X.p, '/acme/home');
      await askReady(X.p);
      const q = inHost(X.p, '.nx-q');
      const d0 = (await drafts(X.p)).length;
      const made = { click: 0, key: 0, act: 0 };
      const gone = () => X.p.waitForFunction(() => !document.getElementById('stardust-host').shadowRoot.querySelector('.nx-q'), null, { timeout: T(10) }).catch(() => {
        throw new Error('the question did not go after a press nobody made');
      });
      for (const how of ['click', 'key', 'act']) {
        for (let i = 0; i < 30; i += 1) {
          const words = `Paint it all ${how} ${i}`;
          if (how === 'act') await X.p.evaluate((w) => { window.__slActOrAsk.act({ output: 'design-system', text: w }); }, words);
          else await send(X.p, words);
          await q.waitFor({ timeout: T(15) });
          if (how === 'key') {
            await X.p.evaluate(() => {
              document.getElementById('stardust-host').shadowRoot.activeElement?.blur?.();
              window.dispatchEvent(new KeyboardEvent('keydown', { key: '1', bubbles: true, cancelable: true }));
            });
          } else {
            await X.p.evaluate(() => {
              document.getElementById('stardust-host').shadowRoot.querySelector('.nx-q .nx-q-opt[data-o="site"]').click();
            });
          }
          await gone();
          // nothing was made: no site, no draft asked for, no request; the words are in the ask again, and the ask says why
          await X.p.waitForFunction((w) => window.__slNext.ask().text === w && /Nothing was sent/.test(window.__slNext.ask().note || ''), words, { timeout: T(8) }).catch(async () => {
            throw new Error(`${how} ${i}: the words are not back in the ask, with why: ${j(await X.p.evaluate(() => ({ text: window.__slNext.ask().text, note: window.__slNext.ask().note })))}`);
          });
          const st = await X.p.evaluate(() => ({ site: !!window.__slNext.site?.(), view: window.__slNext.where().view, at: location.search }));
          if (st.site || st.view !== 'full' || /sl-system/.test(st.at) || X.asks.length || X.asked.includes('design/draft/new')) made[how] += 1;
          await inHost(X.p, '.nx-ask textarea').fill('');
        }
      }
      must(made.click === 0 && made.key === 0 && made.act === 0 && !X.asks.length && (await drafts(X.p)).length === d0, `sent with no press: a script's click ${made.click} of 30, a script's key ${made.key} of 30, a request nobody typed then a script's click ${made.act} of 30; ${X.asks.length} requests`);
      // typed, the answer that opens the site is no press either: the ask says so and the question waits
      await send(X.p, 'Paint it all, typed');
      await q.waitFor({ timeout: T(15) });
      await send(X.p, '1');
      await X.p.waitForFunction(() => /typed words do not open it/.test(window.__slNext.ask().note || ''), null, { timeout: T(8) });
      must((await q.count()) === 1 && !X.asks.length && (await where(X.p)).view === 'full', 'a typed answer opened the site');
      // and the person's own key does: 1, with the cursor in no field
      await inHost(X.p, '.nx-ask textarea').fill('');
      await X.p.evaluate(() => document.getElementById('stardust-host').shadowRoot.activeElement?.blur?.());
      await X.p.keyboard.press('1');
      await siteUp(X.p);
      await count(() => X.asks.length >= 1, 'the person’s own key did not send the request');
      must(X.asks.length === 1 && X.asks[0].text === 'Paint it all, typed' && (await drafts(X.p)).length === d0 + 1, `the person's key: ${j(X.asks)}`);
      X.problems.length = 0;
      await X.ctx.close();
    });

    await step('the press does not send where the site is not what the answer said: the drafts not read, the site not read, more than thirty seconds; a host that is not Edge Delivery is not offered the site', async () => {
      const Y = await tab();
      await decide(Y.p, 'design-system');
      await open(Y.p, '/acme/home');
      await askReady(Y.p);
      const q = inHost(Y.p, '.nx-q');
      const site1 = q.locator('.nx-q-opt[data-o="site"]');
      const d0 = (await drafts(Y.p)).length;
      const back = async () => {
        await inHost(Y.p, '.nx-ask textarea').fill('');
        await Y.p.goBack();
        await fullSize(Y.p);
      };
      // more than thirty seconds between the press and the site read (the clock of the page is put forward while the site waits)
      let hold = null;
      const held = new Promise((ok) => {
        hold = ok;
      });
      await Y.p.route('**/api/design/site', async (route) => {
        await held;
        await route.continue().catch(() => {});
      });
      await send(Y.p, 'Slow words');
      await q.waitFor({ timeout: T(15) });
      await press(site1, 'Open the site');
      await until(Y.p, () => window.__slNext.site?.()?.up === true, null, 'the site did not come');
      await Y.p.evaluate(() => {
        const now = Date.now;
        Date.now = () => now() + 31000;
      });
      hold();
      await until(Y.p, () => window.__slNext.ask().text === 'Slow words', null, 'after thirty seconds the words are not in the ask');
      must(!Y.asks.length && (await drafts(Y.p)).length === d0, `sent after more than thirty seconds: ${j(Y.asks)}`);
      await Y.p.unroute('**/api/design/site');
      // the site could not be read
      await open(Y.p, '/acme/home');
      await askReady(Y.p);
      await Y.p.route('**/api/design/site', (route) => route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: 'the store is down' }) }));
      await send(Y.p, 'Failed site words');
      await q.waitFor({ timeout: T(15) });
      await press(site1, 'Open the site');
      await until(Y.p, () => window.__slNext.ask().text === 'Failed site words' && !!window.__slNext.site?.(), null, 'with the site not read the words are not in the ask');
      must(!Y.asks.length && (await drafts(Y.p)).length === d0 && /could not be read/.test((await where(Y.p)).state), `sent to a site that was not read: ${j(Y.asks)}, ${(await where(Y.p)).state}`);
      await Y.p.unroute('**/api/design/site');
      await Y.problems.splice(0);
      // the draft last open here could not be read when the question was asked: the answer says so, and the press sends nothing
      await open(Y.p, '/acme/home');
      await askReady(Y.p);
      await Y.p.evaluate(() => {
        localStorage.setItem(`sl:project:${location.hostname}`, 'ds_smoke0unread0');
      });
      await open(Y.p, '/acme/home');
      await askReady(Y.p);
      await Y.p.route('**/api/design/drafts', (route) => route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: 'the store is down' }) }));
      await send(Y.p, 'Unread words');
      await q.waitFor({ timeout: T(15) });
      must(/could not be read\. The request will wait in the ask on the site, unsent\.$/.test(await site1.locator('small').textContent()), `the answer with the drafts not read: ${await site1.locator('small').textContent()}`);
      await Y.p.unroute('**/api/design/drafts');
      await press(site1, 'Open the site');
      await until(Y.p, () => window.__slNext.ask().text === 'Unread words' && !!window.__slNext.site?.(), null, 'with the drafts not read the words are not in the ask of the site');
      must(!Y.asks.length && (await drafts(Y.p)).length === d0, `sent with the drafts not read: ${j(Y.asks)}`);
      await back();
      Y.problems.length = 0;
      await Y.ctx.close();
      // a host no design route reads: the question does not offer the site, and says why
      const Z = await tab({ eds: false });
      await decide(Z.p, 'design-system');
      await open(Z.p, '/acme/home');
      await askReady(Z.p);
      await send(Z.p, 'Paint it all here');
      const qz = inHost(Z.p, '.nx-q');
      await qz.waitFor({ timeout: T(15) });
      const said = await qz.evaluate((el) => ({ says: el.querySelector('.nx-q-says').textContent, opts: [...el.querySelectorAll('.nx-q-opt')].map((o) => o.querySelector('b').textContent) }));
      must(/Edge Delivery sites, and this page is not on one\.$/.test(said.says) && said.opts.join('|') === 'Change this page only', `the question off Edge Delivery: ${j(said)}`);
      Z.problems.length = 0;
      await Z.ctx.close();
    });

    await step('a block named for every page opens its board in place and the request is sent there; a request in a block’s address is put in the ask, unsent', async () => {
      const E = await tab();
      await decide(E.p, 'block', { named: true, block: 'hero' });
      await open(E.p, '/acme/home');
      await askReady(E.p);
      const m = await mark(E.p);
      const posts = (from = 0) => E.asked.slice(from).filter((r) => /^thread/.test(r)).length;
      const n0 = E.asked.length;
      await send(E.p, 'Make every hero calmer');
      await blockUp(E.p, 'hero');
      await count(() => posts(n0) > 0, `the request was not sent on the block's board: ${E.asked.slice(n0).join()}`);
      const b = await block(E.p);
      must((await marked(E.p)) === m && /sl-component=hero/.test(E.p.url()) && !/sl-ask|calmer/.test(E.p.url()) && b.from === 'full', `a block named for every page: ${E.p.url()}, ${j(b)}`);
      // Back: the page at full size again, in place, with nothing of a board left
      await E.p.goBack();
      await fullSize(E.p);
      must((await marked(E.p)) === m && !/sl-component/.test(E.p.url()) && !(await E.p.evaluate(() => !!document.querySelector('.sl-cv-stage, .sl-cv-bar, .nx-nav, #sl-cv-css, #sl-nx-css') || document.documentElement.classList.contains('sl-cv'))), `back at full size: ${E.p.url()}`);
      // Forward and Back again: nothing of the board's in the head, and the page's own scroll restoration
      await E.p.goForward();
      await blockUp(E.p, 'hero');
      await E.p.goBack();
      await fullSize(E.p);
      const after = await E.p.evaluate(() => ({ scripts: [...document.head.querySelectorAll('script[type="module"]')].filter((x) => /__slImport/.test(x.textContent || '')).length, restoration: history.scrollRestoration }));
      must(after.scripts === 0 && after.restoration === 'auto', `after Forward and Back: ${j(after)}`);
      // a block no page has: the toolbar's line says so, and the state does not go on saying it is read
      await open(E.p, '/acme/home?sl-component=nosuch');
      await until(E.p, () => /nosuch/.test(window.__slNext.bar?.().words || ''), null, 'a block no page has is not said on the toolbar’s line');
      must(!/Reading/.test((await where(E.p)).state || ''), `the state beside "no such block": ${(await where(E.p)).state}`);
      await E.p.keyboard.press('b');
      await fullSize(E.p);
      // by its address with a request: the board comes, nothing is sent, the words wait in the ask
      await E.p.unroute('**/api/ask/route');
      await open(E.p, '/acme/home?sl-component=cards&sl-ask=Make%20the%20cards%20bigger');
      const n1 = E.asked.length;
      await blockUp(E.p, 'cards');
      await until(E.p, () => window.__slNext.ask().text === 'Make the cards bigger', null, 'the words of the address are not in the ask');
      must(!/sl-ask/.test(E.p.url()), `the address kept the request: ${E.p.url()}`);
      // B on a board opened by its address: the page at full size, in place
      await inHost(E.p, '.nx-ask textarea').fill('');
      await E.p.evaluate(() => document.getElementById('stardust-host').shadowRoot.activeElement?.blur());
      const m2 = await mark(E.p);
      await E.p.keyboard.press('b');
      await fullSize(E.p);
      must((await marked(E.p)) === m2 && !/sl-component/.test(E.p.url()) && posts(n1) === 0, `B from a board opened by its address: ${E.p.url()}, ${posts(n1)} posts after the address`);
      E.problems.length = 0;
      await E.ctx.close();
    });

    await step('at full size, "Open the … block" under a card’s more opens the block’s board in place, on that instance; Back brings the page', async () => {
      const H = await tab();
      await open(H.p, '/acme/home');
      const m = await mark(H.p);
      const tid = await H.p.evaluate(() => window.__slAsk(document.querySelector('.hero h1'), 'Make it bolder').then((x) => x.id));
      await H.p.waitForFunction((id) => !window.__stardustLive.state.working[id], tid, { timeout: T(60) });
      if (!(await inHost(H.p, '.nx-panel.open').count())) await changes(H.p).click();
      await press(inHost(H.p, '.nx-card.open [data-nx="more"]').first(), 'more, on the card');
      const row = inHost(H.p, '.nx-card.open .nx-menu [data-nx9="block"]');
      await row.waitFor({ timeout: T(8) });
      must((await row.textContent()) === 'Open the Hero block' && (await inHost(H.p, '.nx-card.open .nx-menu > *').count()) === 3, `the rows under more: ${await inHost(H.p, '.nx-card.open .nx-menu').textContent()}`);
      await press(row, 'Open the Hero block');
      await blockUp(H.p, 'hero');
      const b = await block(H.p);
      must((await marked(H.p)) === m && /sl-component=hero&sl-at=0/.test(H.p.url()) && b.from === 'full' && b.pushed && H.ctx.pages().length === 1, `from a card's more: ${H.p.url()}, ${j(b)}, ${H.ctx.pages().length} tabs`);
      await H.p.goBack();
      await fullSize(H.p);
      must((await marked(H.p)) === m && !/sl-component/.test(H.p.url()) && !(await H.p.evaluate(() => !!document.querySelector('.sl-cv-stage, .sl-cv-bar, .nx-nav, #sl-cv-css, #sl-nx-css'))), `back at full size: ${H.p.url()}`);
      // the change made is not saved yet: on the page's board "In progress" counts it, and a press on it turns the switch
      await H.p.evaluate(() => document.getElementById('stardust-host').shadowRoot.activeElement?.blur?.());
      await H.p.keyboard.press('b');
      await pageBoard(H.p);
      await press(navButton(H.p), 'the navigator’s button');
      await listed(H.p);
      const row9 = H.p.locator('.nx-nav .nx-nav-gr[data-g="progress"] .nx-nav-it[data-nav="progress"]');
      await row9.waitFor({ timeout: T(15) }).catch(async () => {
        throw new Error(`In progress is no press: ${j((await nav(H.p)).groups.find((g) => g.key === 'progress'))}`);
      });
      must(/^[1-9]\d* not saved yet$/.test(await row9.locator('span').textContent()), `In progress says ${await row9.textContent()}`);
      await press(row9, 'In progress');
      await H.p.waitForFunction(() => sessionStorage.getItem('sl:nx-prog') === '1', null, { timeout: T(8) }).catch(() => {
        throw new Error('the press on In progress did not turn the switch');
      });
      H.problems.length = 0;
      await H.ctx.close();
    });

    await step('a map that is not whole: no count of pages, in the navigator, the state, the card or Details; a read of the reach that fails says so', async () => {
      const F = await tab({ nav: '1' });
      const notWhole = async (route) => {
        const r = await route.fetch();
        const b = await r.json();
        if (b.pages && !Array.isArray(b.pages)) Object.assign(b.pages, { whole: false, read: 100, known: 1240 });
        else if (Array.isArray(b.pages)) Object.assign(b, { whole: false, read: 100, known: 1240, total: 1240 });
        await route.fulfill({ response: r, json: b });
      };
      await F.p.route('**/api/design/site', notWhole);
      await F.p.route('**/api/site/pages', notWhole);
      await open(F.p, '/acme/home?sl-component=hero');
      await blockUp(F.p, 'hero');
      await listed(F.p);
      const n = await nav(F.p);
      await until(F.p, () => /^Reaches 2 of 2 page types/.test(window.__slNext.where().state), null, 'the state does not say the page types reached');
      must(n.whole === false && n.head.state === '100 pages read' && n.rows.find((r) => r.group === 'blocks' && r.v === 'hero').count === '3 of the pages read' && !n.rows.some((r) => r.group === 'types' && r.count), `the navigator on a map that is not whole: ${j(n.head)} ${j(n.rows.filter((r) => r.group !== 'pages'))}`);
      const pg = n.groups.find((g) => g.key === 'pages');
      must(pg.count === '1,240' && /4 of 1,240 are listed/.test(pg.said.join(' ')), `All pages: ${j(pg)}`);
      await changes(F.p).click();
      await until(F.p, () => !!window.__slNext.block()?.card, null, 'the block’s card did not come');
      must((await block(F.p)).card.reach === 'Reaches 2 of 2 page types', `the card: ${j((await block(F.p)).card)}`);
      await press(inHost(F.p, '.nx-blockcard [data-bc="details"]'), 'Details');
      await until(F.p, () => !!window.__slNext.block()?.details, null, 'Details did not open');
      const b = await block(F.p);
      must(b.details.reach === 'Reaches 2 of 2 page types' && !b.details.lives.some((x) => /\d+ more|\d+ pages/.test(x)), `Details on a map that is not whole: ${j(b.details)}`);
      // how far it reaches could not be read: said, with Try again; never a number
      let fail = true;
      await F.p.unroute('**/api/design/site');
      await F.p.route('**/api/design/site', async (route) => {
        if (fail) await route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: 'the store is down' }) });
        else await route.continue();
      });
      await open(F.p, '/acme/home?sl-component=hero');
      await blockUp(F.p, 'hero');
      await until(F.p, () => window.__slNext.where().state.startsWith('How far it reaches could not be read'), null, 'a failed read of the reach is not said');
      await listed(F.p);
      const n2 = await nav(F.p);
      must(n2.head.state === 'The site could not be read' && n2.groups.find((g) => g.key === 'blocks')?.again, `a site that could not be read, in the navigator: ${j(n2.head)} ${j(n2.groups)}`);
      if (!(await F.p.evaluate(() => !!document.getElementById('stardust-host').shadowRoot.querySelector('.nx-panel.open')))) await changes(F.p).click();
      await until(F.p, () => (window.__slNext.block()?.card?.buttons || []).join() === 'Try again,Details', null, 'the card does not offer to try again');
      fail = false;
      await press(inHost(F.p, '.nx-blockcard [data-bc="again"]'), 'Try again');
      await until(F.p, () => /^Reaches 3 pages/.test(window.__slNext.where().state), null, 'Try again did not read the reach');
      await listed(F.p);
      must((await nav(F.p)).groups.map((g) => g.key).join() === 'here,colours,blocks,types,pages,progress', `after Try again the navigator lists ${(await nav(F.p)).groups.map((g) => g.key).join()}`);
      F.problems.length = 0;
      await F.ctx.close();
    });

    await step('a host that is not Edge Delivery: the navigator says so and lists what the page has; a block still opens in place', async () => {
      const G = await tab({ eds: false, nav: '1' });
      await open(G.p, '/acme/home?sl-variants');
      await pageBoard(G.p);
      await listed(G.p);
      const n = await nav(G.p);
      must(n.head.state === 'Not an Edge Delivery site' && !n.head.way && /Edge Delivery sites/.test(n.said.join(' ')) && n.groups.map((g) => g.key).join() === 'here' && !n.groups.some((g) => g.again), `the navigator off Edge Delivery: ${j(n.head)} ${j(n.groups)} ${j(n.said)}`);
      const m = await mark(G.p);
      await press(rowOf(G.p, 'here', 'Hero'), 'Hero, on this page');
      await blockUp(G.p, 'hero');
      const w = await where(G.p);
      must((await marked(G.p)) === m && !/Reaches|could not/.test(w.state), `a block in place off Edge Delivery: ${w.state}`);
      G.problems.length = 0;
      await G.ctx.close();
    });

    await step('with the switch off, and on a phone: today’s Blocks navigator and Properties, today’s key and its own memory, nothing of the navigator', async () => {
      for (const [what, o] of [['the switch off', { ui: null }], ['a phone', { ui: 'next', width: 480, height: 800 }]]) {
        const Z = await tab(o);
        await open(Z.p, '/acme/home?sl-component=hero');
        await Z.p.locator('.sl-cv-nav').waitFor({ state: 'attached', timeout: T(20) });
        await Z.p.waitForSelector('.sl-bd-node .hero', { state: 'attached', timeout: T(20) });
        const z = await Z.p.evaluate(() => ({
          next: typeof window.__slNext,
          mine: document.querySelectorAll('.nx-nav, .nx-site-menu').length,
          head: document.querySelector('.sl-cv-nav .hd b')?.textContent,
          props: !!document.querySelector('.sl-cv-props'),
          back: document.querySelector('.sl-cv-bar .crumbs a.sl-cv-back')?.getAttribute('href'),
          crumbs: [...document.querySelectorAll('.sl-cv-bar .crumbs > *:not(.sep)')].map((x) => x.textContent),
          tips: [...document.querySelectorAll('.sl-cv-bar .sl-cv-navtg')].map((b) => b.dataset.tip),
          kept: localStorage.getItem('sl:nx-nav'),
          open: document.querySelector('.sl-bd-tools [data-t="open"]')?.dataset.tip || null,
        }));
        must(z.next === 'undefined' && !z.mine && z.head === 'Blocks' && z.props && z.back === '/acme/home' && z.crumbs.at(-1) === 'Hero' && z.crumbs.length === 2 && z.tips.join('|') === 'Blocks panel|Properties panel' && z.kept === null, `${what}: ${j(z)}`);
        // Command-\ is today's: it opens and shuts today's navigator, under today's key
        const was = await Z.p.evaluate(() => document.querySelector('.sl-cv-nav').classList.contains('shut'));
        await key(Z.p, 'Backslash');
        await Z.p.waitForFunction((w) => document.querySelector('.sl-cv-nav').classList.contains('shut') !== w, was, { timeout: T(8) });
        const keys = await Z.p.evaluate(() => ({ old: localStorage.getItem('sl:cv-nav'), mine: localStorage.getItem('sl:nx-nav') }));
        must(keys.old !== null && keys.mine === null, `${what}, the key: ${j(keys)}`);
        // a block's link at full size is today's: its title says a new tab, and its board is not opened in place
        Z.problems.length = 0;
        await Z.ctx.close();
      }
    });
  } finally {
    for (const c of made) await c.close().catch(() => {});
    await api.stop?.();
  }
}
