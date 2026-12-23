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
// Named designs (docs/NEXT.md, "next-10d-designs"): the Redesign view, the site's board re-rooted, with the home page as
// found and one frame for each design. The steps need drafts whose CSS can be told apart in a frame, so this file brings a
// server of its own, on the twelfth port after next.mjs's. Two designs are made through the server's own routes: the first
// started from nothing and given one colour (color.brand, white), a rule that draws with it and two page types whose
// examples are the smoke's own pages; the second a copy of it with another value. A name is plain words where it is taken
// and is drawn as text: a step of its own holds both, with a name as an older server kept it. The design routes are for an Edge Delivery site: the page is served here and says its address is one's
// (window.__SL_PAGE_URL, as the site's steps do). No page type lists "/", so the view draws the first type's example.
import path from 'node:path';
import { startApi } from '../harness.mjs';

const EDS = 'https://main--smoke--owner.aem.page/blocks';
const QUOTE = '.quote p { color: var(--color-brand); background: #c8102e; }';
const WRITES = ['design/draft/new', 'design/draft/ask', 'design/draft/change', 'design/draft/rename', 'design/draft/remove', 'design/draft/restore', 'design/draft/migrate', 'design/draft/pushed', 'design/draft/push/plan'];

export default async function designs({ browser, step, before, watch, up, API, OUT, T }) {
  const port = Number(new URL(API).port) + 12;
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
  const copy = async (name, from, value) => {
    const d = await post('design/draft/new', { name, from });
    await post('design/draft/change', { id: d.draft.id, note: 'another value', changes: [{ token: 'color.brand', value }] });
    return d.draft.id;
  };
  // a window of its own: the switch as asked (null: today's interface), a theme; every design route it calls is kept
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
    await p.route(`${MINE}/api/design/**`, (rt) => {
      const raw = rt.request().postData() || '{}';
      sent.push({ route: new URL(rt.request().url()).pathname.slice(5), body: JSON.parse(raw), raw });
      return rt.continue();
    });
    return { p, problems, sent };
  };
  const clean = (problems, what) => {
    const real = problems.filter((x) => !/no usage data key/.test(x));
    problems.length = 0;
    if (real.length) throw new Error(`${what}: ${real.join('; ')}`);
  };
  const shot = (p, name) => p.screenshot({ path: path.join(OUT, `10d-${name}.png`) }).catch(() => {});
  const host = (p) => (s) => p.locator(`#stardust-host ${s}`);
  const ds = (p) => p.evaluate(() => window.__slNext.designs());
  const until = (p, fn, arg, what) => p.waitForFunction(fn, arg, { timeout: T(40) }).catch(async () => {
    throw new Error(`${what}: ${j(await ds(p).catch(() => null)).slice(0, 1200)}`);
  });
  const tags = async (p) => {
    await p.addScriptTag({ url: `${MINE}/capture.js` });
    await p.addScriptTag({ url: `${MINE}/overlay.js` });
    await up(p);
  };
  // the Redesign view by its address, its k designs read and every frame drawn
  const ready = (p, k) => until(p, (n) => {
    const d = window.__slNext.designs();
    return d.on && d.read === 'ok' && d.designs.length === n && d.site?.frame === 'ready' && d.designs.every((x) => x.read === 'ok' && x.frame === 'ready') && !d.choosing && !d.busy;
  }, k, `the Redesign view with ${k} designs did not come`);
  const view = async (p, k, draft = '') => {
    await p.goto(`${MINE}/blocks?sl-system${draft ? `=${draft}` : ''}&sl-root=redesign`);
    await tags(p);
    await ready(p, k);
  };
  // the site's menu's button: the navigator's head (the navigator opened first when it is shut)
  const menuButton = async (p) => {
    if (await p.locator('.nx-nav.shut').count()) await p.locator('.sl-cv-bar .sl-cv-navtg:not(.sl-cv-proptg)').click();
    return p.locator('.nx-nav .nx-site-pick');
  };
  const node = (p, id) => p.locator(`.sl-bd-node[data-node="design:${id}"] > .box`);
  const tool = (p, k) => p.locator(`.sl-bd-tools button[data-t="${k}"]`);
  const brand = (css) => (/--color-brand:\s*([^;]+);/.exec(css || '') || [])[1] || '';
  const of = (d, id) => d.designs.find((x) => x.id === id);
  const chosen = (p, id) => until(p, (x) => {
    const d = window.__slNext.designs();
    return d.chosen === x && !d.choosing;
  }, id, `the design ${id} was not chosen`);
  const openPanel = async (p) => {
    if (!(await p.evaluate(() => window.__slNext.panel().open))) await host(p)('.nx-bar [data-n="changes"]').click();
    await host(p)('.nx-panel.open').waitFor({ timeout: T(5) });
  };
  const card = async (p, id) => (await ds(p)).cards.find((c) => c.design === id);
  const noWrite = (sent, from, what) => {
    const w = sent.slice(from).filter((x) => WRITES.includes(x.route) || (x.route === 'design/draft/coverage' && x.body.cells));
    if (w.length) throw new Error(`${what}: ${w.map((x) => x.route).join(', ')}`);
  };

  try {
    const NAME_B = 'Cool & calm';
    const A = await first('Warm paper');
    const B = await copy(NAME_B, A, '#0a84ff');
    const t = await tab();
    const { p, problems, sent } = t;

    await step('the Redesign view by its address: the site as it is and each design under its name, drawn with its own CSS; the address starts nothing', async () => {
      await view(p, 2);
      const d = await ds(p);
      if (d.address.split(' › ').pop() !== 'Redesign' || d.state !== '2 designs · none chosen' || d.chosen) throw new Error(`the address and the state: ${j({ address: d.address, state: d.state, chosen: d.chosen })}`);
      if (d.site.name !== 'The site, as it is' || d.site.css !== '' || d.site.badge !== '2 designs' || d.home !== '/blocks') throw new Error(`the site as it is: ${j(d.site)} at ${d.home}`);
      if (brand(of(d, A).css) !== '#ffffff' || brand(of(d, B).css) !== '#0a84ff') throw new Error(`each design's own CSS: ${j(d.designs.map((x) => brand(x.css)))}`);
      // a name is drawn as text, on the frame and in the site's menu
      const names = await p.evaluate(([a, b]) => {
        const lbl = (id) => document.querySelector(`.sl-bd-node[data-node="design:${id}"] .sl-bd-lbl`);
        return { a: lbl(a).querySelector('.name').textContent, b: lbl(b).querySelector('.name').textContent, markup: lbl(b).querySelectorAll('i:not([class])').length, kinds: window.__slBoard.nodes().map((n) => n.kind).join(',') };
      }, [A, B]);
      if (names.a !== 'Warm paper' || names.b !== NAME_B || names.markup || names.kinds !== 'asis,design,design') throw new Error(`the names on the frames: ${j(names)}`);
      // nothing was started, written or measured by arriving
      noWrite(sent, 0, 'the address started work');
      const kept = await drafts();
      if (kept.length !== 2 || kept.some((x) => x.version !== 2)) throw new Error(`the drafts after arriving: ${j(kept.map((x) => [x.name, x.version]))}`);
      if (new URL(p.url()).searchParams.get('sl-root') !== 'redesign') throw new Error(`the address lost the view: ${p.url()}`);
      clean(problems, 'problems on the Redesign view');
      await shot(p, '1-redesign');
    });

    await step('a press on a design selects it and chooses it; of two quick presses the last one is the chosen; the site’s menu ticks the same design', async () => {
      const words = () => p.evaluate(() => window.__slNext.ask().words);
      if ((await words()) !== 'Describe a design for the site…') throw new Error(`the ask's grey words with no design chosen: "${await words()}"`);
      // the first design's read is held: the second press comes while it is on its way
      let held = 0;
      await p.route(`${MINE}/api/design/draft/board`, async (rt) => {
        if (JSON.parse(rt.request().postData() || '{}').id === A && !held) {
          held += 1;
          await new Promise((ok) => setTimeout(ok, 900));
        }
        return rt.fallback();
      });
      await node(p, A).click();
      await node(p, B).click();
      await chosen(p, B);
      await p.unroute(`${MINE}/api/design/draft/board`);
      const d = await ds(p);
      const stored = await p.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('sl:project:')).map((k) => localStorage.getItem(k)));
      const u = new URL(p.url());
      if (d.state !== '2 designs · 1 chosen' || d.sel !== `design:${B}` || stored.join() !== B || u.searchParams.get('sl-system') !== B || u.searchParams.get('sl-root') !== 'redesign') throw new Error(`after two presses: ${j({ state: d.state, sel: d.sel, stored, url: p.url() })}`);
      // choosing draws no design with another's CSS
      if (brand(of(d, A).css) !== '#ffffff' || brand(of(d, B).css) !== '#0a84ff' || d.site.css !== '') throw new Error(`the frames after choosing: ${j({ a: brand(of(d, A).css), b: brand(of(d, B).css), site: d.site.css })}`);
      const what = await p.evaluate((b) => document.querySelector(`.sl-bd-node[data-node="design:${b}"] .sl-nx-what`)?.textContent || '', B);
      if (what !== 'chosen') throw new Error(`the chosen design's grey word: "${what}"`);
      // the ask's grey words: at a design; at the site as it is, where a request goes to the chosen design
      if ((await words()) !== 'Ask for a change to this design…') throw new Error(`the ask's grey words at a design: "${await words()}"`);
      await p.locator('.sl-bd-node[data-node="asis:site"] > .box').click();
      if ((await words()) !== 'Ask for a change to the chosen design…' || (await ds(p)).chosen !== B) throw new Error(`the ask's grey words at the site as it is: "${await words()}"`);
      await node(p, B).click();
      // a selection made by code chooses nothing
      await p.evaluate((a) => window.__slBoard.select(`design:${a}`), A);
      const after = await ds(p);
      if (after.sel !== `design:${A}` || after.chosen !== B || after.choosing) throw new Error(`a selection made by code chose: ${j({ sel: after.sel, chosen: after.chosen })}`);
      // the site's menu is the same list: As found, the designs with one tick, the way back to the site
      await (await menuButton(p)).click();
      const menu = await p.evaluate(() => [...document.querySelectorAll('.nx-site-menu [data-m="found"], .nx-site-menu [data-m="draft"], .nx-site-menu [data-m="redesign"]')].map((b) => `${b.querySelector('b').textContent}${b.getAttribute('aria-checked') === 'true' ? '*' : ''}`));
      if (menu.join('|') !== `As found|${NAME_B}*|Warm paper|Back to the site` || await p.locator('.nx-site-menu i:not([class])').count()) throw new Error(`the site's menu: ${j(menu)}`);
      // "As found" there: no design is chosen
      await p.locator('.nx-site-menu [data-m="found"]').click();
      await chosen(p, null);
      if ((await ds(p)).state !== '2 designs · none chosen' || new URL(p.url()).searchParams.get('sl-root') !== 'redesign') throw new Error(`none chosen: ${j((await ds(p)).state)} ${p.url()}`);
      noWrite(sent, 0, 'choosing wrote');
      clean(problems, 'problems while choosing');
    });

    // Point (the key V) is on when a person comes to the view from a page where they picked a part. The board then selects a
    // frame by the row above it only: a press in a frame is the page's there. On this view a frame is a design, and the card
    // says "A press on its frame chooses it": so it does, with Point on as with Point off, on its picture and on its name
    await step('with Point on a press on a design’s frame selects it, chooses it and opens its card, on its picture and on its name, as with Point off; a click made by code chooses nothing', async () => {
      await openPanel(p);
      const point = (on) => p.evaluate(() => { const st = window.__stardustLive.state; return !!(st.select || st.comments); }).then(async (is) => {
        if (is === on) return;
        await p.mouse.move(720, 40);
        await p.keyboard.press('v');
        await p.waitForFunction((want) => { const st = window.__stardustLive.state; return !!(st.select || st.comments) === want; }, on, { timeout: T(5) }).catch(() => { throw new Error(`the key V did not turn Point ${on ? 'on' : 'off'}`); });
      });
      const name = (id) => p.locator(`.sl-bd-node[data-node="design:${id}"] .sl-bd-lbl .name`);
      const told = async (id) => {
        const d = await ds(p);
        const c = d.cards.find((x) => x.design === id);
        return { sel: d.sel, chosen: d.chosen, card: c?.open ? (/Not chosen/.test(c.text) ? 'open, not chosen' : /Chosen\./.test(c.text) ? 'open, chosen' : 'open') : 'not open' };
      };
      // (a press settles: the design is read and drawn, or nothing is on its way)
      const settle = async () => {
        await p.waitForTimeout(400);
        await until(p, () => { const d = window.__slNext.designs(); return !d.choosing && !d.busy; }, null, 'a press did not settle');
        await p.waitForTimeout(300);
      };
      const WANT = (id) => j({ sel: `design:${id}`, chosen: id, card: 'open, chosen' });
      const bad = [];
      try {
        // with Point off, as the steps before: the picture, then the other design's name
        await point(false);
        await node(p, A).click();
        await settle();
        const offPicture = j(await told(A));
        await name(B).click();
        await settle();
        const offName = j(await told(B));
        if (offPicture !== WANT(A)) bad.push(`with Point off a press on the picture: ${offPicture}`);
        if (offName !== WANT(B)) bad.push(`with Point off a press on the name: ${offName}`);
        // with Point on, the same two presses
        await point(true);
        await node(p, A).click();
        await settle();
        const onPicture = j(await told(A));
        if (onPicture !== WANT(A)) bad.push(`with Point on a press on the picture: ${onPicture}`);
        await name(B).click();
        await settle();
        const onName = j(await told(B));
        if (onName !== WANT(B)) bad.push(`with Point on a press on the name: ${onName}`);
        // a click made by code on the other design's picture and on its name chooses nothing
        await p.evaluate((a) => {
          document.querySelector(`.sl-bd-node[data-node="design:${a}"] > .box`).click();
          document.querySelector(`.sl-bd-node[data-node="design:${a}"] .sl-bd-lbl .name`).click();
        }, A);
        await settle();
        const byCode = await told(B);
        if (byCode.chosen !== B) bad.push(`a click made by code chose: ${j(byCode)}`);
      } finally {
        // as the step before left the view: Point off, no design chosen
        await point(false);
        await (await menuButton(p)).click();
        await p.locator('.nx-site-menu [data-m="found"]').click();
        await chosen(p, null);
      }
      if (bad.length) throw new Error(bad.join(' || '));
      noWrite(sent, 0, 'choosing with Point on wrote');
      clean(problems, 'problems while choosing with Point on');
    });

    // (a board's saves, after its review: the board's own listener took a pointer down a script made as a person's, selected
    // the frame and started a drag of it that no pointer up ended, so the frame came under the person's mouse at their next
    // move and took their press)
    await step('a pointer down a script makes on a design’s frame selects nothing and starts no drag: the person’s press on another design then chooses the design that was pressed, and no frame moved', async () => {
      const places = () => p.evaluate(() => Object.fromEntries([...document.querySelectorAll('.sl-bd-node[data-node^="design:"]')].map((n) => {
        const b = n.getBoundingClientRect();
        return [n.dataset.node, [Math.round(b.left), Math.round(b.top)]];
      })));
      const settle = async () => {
        await p.waitForTimeout(400);
        await until(p, () => { const d = window.__slNext.designs(); return !d.choosing && !d.busy; }, null, 'a press did not settle');
        await p.waitForTimeout(300);
      };
      const bad = [];
      try {
        await p.mouse.move(720, 40);
        const before = { at: await places(), sel: (await ds(p)).sel, chosen: (await ds(p)).chosen };
        // a script's pointer down, pointer up and click on the first design's name (the row a frame is dragged by), as the
        // page's own code could make them, with the mouse's own pointer id. (The row is drawn again when its frame is
        // selected, so the pointer up, made on the part the script held, never reached the board: the drag stayed on)
        await p.evaluate((a) => {
          const el = document.querySelector(`.sl-bd-node[data-node="design:${a}"] .sl-bd-lbl .name`);
          const b = el.getBoundingClientRect();
          const o = { bubbles: true, composed: true, cancelable: true, button: 0, pointerId: 1, pointerType: 'mouse', isPrimary: true, clientX: b.left + b.width / 2, clientY: b.top + b.height / 2 };
          el.dispatchEvent(new PointerEvent('pointerdown', o));
          el.dispatchEvent(new PointerEvent('pointerup', o));
          el.dispatchEvent(new MouseEvent('click', o));
        }, A);
        await settle();
        const made = await ds(p);
        if (made.sel !== before.sel || made.chosen !== before.chosen) bad.push(`a script's press selected or chose: ${j({ before: [before.sel, before.chosen], now: [made.sel, made.chosen] })}`);
        // the person's own press, by the mouse, on the other design's picture
        const box = await node(p, B).boundingBox();
        await p.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 6 });
        const under = await places();
        await p.mouse.down();
        await p.mouse.up();
        await settle();
        const d = await ds(p);
        if (d.chosen !== B || d.sel !== `design:${B}`) bad.push(`the person pressed ${NAME_B} and the view chose: ${j({ sel: d.sel, chosen: d.chosen })}`);
        if (j(under) !== j(before.at) || j(await places()) !== j(before.at)) bad.push(`a frame moved: ${j({ before: before.at, under, after: await places() })}`);
      } finally {
        // as the step before left the view: no design chosen
        await p.mouse.move(720, 40);
        await (await menuButton(p)).click();
        await p.locator('.nx-site-menu [data-m="found"]').click();
        await chosen(p, null);
      }
      if (bad.length) throw new Error(bad.join(' || '));
      clean(problems, 'problems after a press made by a script');
    });

    await step('an address never chooses a design: the view opens on what this browser chose, whatever draft the address names', async () => {
      const x = await tab();
      // cold, with a design named in the address: none is chosen, none is remembered, the address names none, its board is not read
      await x.p.goto(`${MINE}/blocks?sl-system=${B}&sl-root=redesign`);
      await tags(x.p);
      await ready(x.p, 2);
      const stored = () => x.p.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('sl:project:')).map((k) => localStorage.getItem(k)).join());
      let d = await ds(x.p);
      let u = new URL(x.p.url());
      if (d.chosen || d.state !== '2 designs · none chosen' || (await stored()) || u.searchParams.get('sl-system') || u.searchParams.get('sl-root') !== 'redesign' || x.sent.some((s) => s.route === 'design/draft/board')) throw new Error(`an address chose: ${j({ chosen: d.chosen, state: d.state, stored: await stored(), url: x.p.url() })}`);
      // chosen by a press; then an address that names none, and one that names another: the chosen one stays, and is what the address says
      await x.p.locator(`.sl-bd-node[data-node="design:${B}"] > .box`).click();
      await chosen(x.p, B);
      for (const named of ['', `=${A}`]) {
        await x.p.goto(`${MINE}/blocks?sl-system${named}&sl-root=redesign`);
        await tags(x.p);
        await ready(x.p, 2);
        d = await ds(x.p);
        u = new URL(x.p.url());
        if (d.chosen !== B || d.state !== '2 designs · 1 chosen' || (await stored()) !== B || u.searchParams.get('sl-system') !== B) throw new Error(`the address “sl-system${named}” with a design chosen: ${j({ chosen: d.chosen, state: d.state, stored: await stored(), url: x.p.url() })}`);
      }
      noWrite(x.sent, 0, 'an address wrote');
      clean(x.problems, 'problems opening the view by its address');
    });

    await step('a design’s card: its name is changed there and drawn as text; “Make another from this” is named “name 2”, and two quick presses make one', async () => {
      await openPanel(p);
      await node(p, B).click();
      await chosen(p, B);
      await until(p, (b) => window.__slNext.designs().cards.find((c) => c.design === b)?.open, B, 'the card of the selected design did not open');
      const c0 = await card(p, B);
      if (!/^Cool & calm/.test(c0.text) || !/Chosen\. A request about the design system goes to this design/.test(c0.text) || !/Made from “Warm paper”\. Version 2/.test(c0.text) || !/no page of the site is changed/.test(c0.text) || c0.buttons.map((b) => `${b.words}${b.filled ? '*' : ''}`).join('|') !== 'Rename|Make another from this|See it on the page types*') throw new Error(`the card: ${j(c0)}`);
      if (await host(p)('.nx-card.nx-rd i:not([class])').count() || await host(p)('.nx-sitecard:visible').count()) throw new Error('a name drew markup in its card, or the site’s own card is drawn on the view');
      await shot(p, '3-card');
      // the name
      const NAME = 'Calm blue';
      await host(p)('.nx-card.nx-rd.open [data-nx-rd="rename"]').click();
      // (a name is 40 characters: a longer one is cut where it is written)
      const LONG = `${NAME} and a name that runs far over the forty characters a name has`;
      await host(p)('.nx-card.nx-rd.open .nx-rd-in').fill(LONG);
      await p.keyboard.press('Enter');
      await until(p, ([b, n]) => window.__slNext.designs().designs.find((x) => x.id === b)?.name === n && !window.__slNext.designs().busy && !window.__slNext.designs().edit, [B, LONG.slice(0, 40).trim()], 'a long name was not cut at 40 characters');
      await host(p)('.nx-card.nx-rd.open [data-nx-rd="rename"]').click();
      await host(p)('.nx-card.nx-rd.open .nx-rd-in').fill(NAME);
      await p.keyboard.press('Enter');
      await until(p, ([b, n]) => {
        const d = window.__slNext.designs();
        return d.designs.find((x) => x.id === b)?.name === n && !d.busy && !d.edit;
      }, [B, NAME], 'the design was not renamed');
      const kept = await drafts();
      const lbl = await p.evaluate((b) => ({ name: document.querySelector(`.sl-bd-node[data-node="design:${b}"] .sl-bd-lbl .name`).textContent, markup: document.querySelectorAll(`.sl-bd-node[data-node="design:${b}"] .sl-bd-lbl b`).length }), B);
      if (kept.find((x) => x.id === B).name !== NAME || lbl.name !== NAME || lbl.markup || await host(p)('.nx-card.nx-rd b b').count()) throw new Error(`after the rename: ${j({ kept: kept.map((x) => x.name), lbl })}`);
      // a press made by code makes nothing
      const byCode = await p.evaluate(() => {
        document.getElementById('stardust-host').shadowRoot.querySelector('.nx-card.nx-rd.open [data-nx-rd="another"]').click();
        return window.__slNext.designs().busy;
      });
      if (byCode) throw new Error('a press made by code started a design');
      // two quick presses of the person's: one design
      const from = sent.length;
      await host(p)('.nx-card.nx-rd.open [data-nx-rd="another"]').dblclick();
      await until(p, () => {
        const d = window.__slNext.designs();
        return d.designs.length === 3 && !d.busy;
      }, null, 'no design was made from it');
      await ready(p, 3);
      const all = await drafts();
      const news = sent.slice(from).filter((x) => x.route === 'design/draft/new');
      const nu = all.find((x) => x.id !== A && x.id !== B);
      if (all.length !== 3 || news.length !== 1 || nu.name !== `${NAME} 2` || nu.from !== B || news[0].body.from !== B) throw new Error(`“Make another from this”: ${j({ names: all.map((x) => x.name), calls: news.length, from: nu?.from })}`);
      const d = await ds(p);
      if (d.state !== '3 designs · 1 chosen' || d.chosen !== B || brand(of(d, nu.id).css) !== '#0a84ff' || d.site.badge !== '3 designs') throw new Error(`the new design on the view: ${j({ state: d.state, chosen: d.chosen, css: brand(of(d, nu.id).css), badge: d.site.badge })}`);
      if (!/“Calm blue 2” is made from it/.test((await card(p, B)).text)) throw new Error(`the card does not say what was made: ${(await card(p, B)).text}`);
      // and once more: the next number that no design has
      await host(p)('.nx-card.nx-rd.open [data-nx-rd="another"]').click();
      await until(p, () => window.__slNext.designs().designs.length === 4 && !window.__slNext.designs().busy, null, 'no second copy');
      const names = (await drafts()).map((x) => x.name);
      if (!names.includes(`${NAME} 3`)) throw new Error(`the second copy’s name: ${j(names)}`);
      await ready(p, 4);
      clean(problems, 'problems on a design’s card');
    });

    await step('a design that moved on is not written over: a rename and Delete stop and say so; a read that fails says it failed; Delete asks twice, and not on a double press', async () => {
      const NAME = 'Calm blue';
      // someone else changes the design
      await post('design/draft/change', { id: B, note: 'someone else', changes: [{ token: 'color.brand', value: '#123456' }] });
      await host(p)('.nx-card.nx-rd.open [data-nx-rd="rename"]').click();
      await host(p)('.nx-card.nx-rd.open .nx-rd-in').fill('Mine now');
      let from = sent.length;
      await host(p)('.nx-card.nx-rd.open [data-nx-rd="name"]').click();
      await until(p, (b) => /It changed since: it is at version 3\. Look, then press again\./.test(window.__slNext.designs().cards.find((c) => c.design === b)?.text || '') && !window.__slNext.designs().busy, B, 'a rename of a design that moved on did not stop');
      if (sent.slice(from).some((x) => x.route === 'design/draft/rename') || (await drafts()).find((x) => x.id === B).name !== NAME) throw new Error('the name was written over a design that moved on');
      // what the screen shows is now the design as it is: its frame draws the other person's change
      await until(p, (b) => /--color-brand:\s*#123456/.test(window.__slNext.designs().designs.find((x) => x.id === b)?.css || ''), B, 'the design that moved on was not drawn as it is');
      // pressed again, with the design in sight: it is renamed
      await host(p)('.nx-card.nx-rd.open [data-nx-rd="name"]').click();
      await until(p, (b) => window.__slNext.designs().designs.find((x) => x.id === b)?.name === 'Mine now' && !window.__slNext.designs().busy, B, 'the second press did not rename');
      // a read that fails is said, and nothing is made
      await p.route(`${MINE}/api/design/drafts`, (rt) => rt.fulfill({ status: 500, contentType: 'application/json', body: j({ error: 'The store is away' }) }));
      from = sent.length;
      await host(p)('.nx-card.nx-rd.open [data-nx-rd="another"]').click();
      await until(p, (b) => /The designs could not be read: The store is away\. Nothing was done\./.test(window.__slNext.designs().cards.find((c) => c.design === b)?.text || '') && !window.__slNext.designs().busy, B, 'a failed read was not said');
      await p.unroute(`${MINE}/api/design/drafts`);
      // (the failure was this step's own: it is no problem of the page)
      problems.splice(0, problems.length, ...problems.filter((x) => !/API 500 on design\/drafts/.test(x)));
      if (sent.slice(from).some((x) => x.route === 'design/draft/new') || (await drafts()).length !== 4) throw new Error('a design was made after a read that failed');
      // Delete, on the newest copy: selected (and so chosen)
      const all = await drafts();
      const last = all.find((x) => x.name === `${NAME} 3`).id;
      await node(p, last).click();
      await chosen(p, last);
      await tool(p, 'del').waitFor({ timeout: T(5) });
      const tools = await p.evaluate(() => [...document.querySelectorAll('.sl-bd-tools button[data-t]')].map((b) => `${b.dataset.t}:${b.dataset.tip}`));
      if (tools.join('|') !== 'ask:Ask|ask:menu:Ask: choices|open:Open its board|push:Save for the developers|prompt:The prompt for the whole site|del:Delete') throw new Error(`a design's tools: ${j(tools)}`);
      // a press made by code asks nothing
      await p.evaluate(() => document.querySelector('.sl-bd-tools button[data-t="del"]').click());
      if ((await ds(p)).sure) throw new Error('a press made by code on Delete was taken');
      // a double press: asked once, nothing removed
      const r = await tool(p, 'del').boundingBox();
      await p.mouse.dblclick(r.x + r.width / 2, r.y + r.height / 2);
      await until(p, (x) => window.__slNext.designs().sure?.id === x, last, 'Delete did not ask');
      const note = await host(p)('.nx-note-at').textContent();
      if (!/Press Delete again to remove “Calm blue 3” for everyone, with its versions\./.test(note) || (await drafts()).length !== 4 || (await ds(p)).busy) throw new Error(`a double press on Delete: ${j({ note, drafts: (await drafts()).length })}`);
      // another frame selected: what was asked once is asked again
      await p.locator('.sl-bd-node[data-node="asis:site"] > .box').click();
      if ((await ds(p)).sure) throw new Error('Delete stays asked after another frame is selected');
      // the design moves on before the second press: that press removes nothing
      await post('design/draft/change', { id: last, note: 'someone else', changes: [{ token: 'color.brand', value: '#654321' }] });
      await node(p, last).click();
      await tool(p, 'del').click();
      await until(p, (x) => window.__slNext.designs().sure?.id === x && window.__slNext.designs().sure.ready, last, 'Delete did not ask');
      await tool(p, 'del').click();
      const moved = (await drafts()).find((x) => x.id === last).version;
      await until(p, (v) => (document.getElementById('stardust-host').shadowRoot.querySelector('.nx-note-at')?.textContent || '') === `It changed since: it is at version ${v}. Look, then press again.` && !window.__slNext.designs().busy, moved, 'Delete on a design that moved on did not stop');
      if ((await drafts()).length !== 4) throw new Error('a design that moved on was removed');
      // asked again, with the design as it is: removed, and none is chosen
      await tool(p, 'del').click();
      await until(p, (x) => window.__slNext.designs().sure?.id === x && window.__slNext.designs().sure.ready, last, 'Delete did not ask again');
      await tool(p, 'del').click();
      await until(p, () => {
        const d = window.__slNext.designs();
        return d.designs.length === 3 && !d.busy && !d.choosing;
      }, null, 'the design was not removed');
      const d = await ds(p);
      if ((await drafts()).some((x) => x.id === last) || d.state !== '3 designs · none chosen' || d.sel || await p.locator(`.sl-bd-node[data-node="design:${last}"]`).count()) throw new Error(`after Delete: ${j({ state: d.state, sel: d.sel })}`);
      clean(problems, 'problems while a design moved on');
    });

    await step('a name never becomes CSS: what a name cannot hold is left out as it is typed and the field shows the name kept; a name and a head as an older server kept them are drawn as text and given to no frame', async () => {
      const HIDE = 'x */ body{display:none} /*';
      const asked = [];
      p.on('request', (r) => {
        if (/127\.0\.0\.1:5279|localhost:5279/.test(r.url())) asked.push(r.url());
      });
      const body = (id) => p.evaluate((x) => [...document.querySelectorAll(`.sl-bd-node[data-node="design:${x}"] iframe`)].map((f) => (f.contentDocument?.body ? getComputedStyle(f.contentDocument.body).display : '')).join(), id);
      // typed in Rename
      await node(p, B).click();
      await chosen(p, B);
      await openPanel(p);
      await host(p)('.nx-card.nx-rd.open [data-nx-rd="rename"]').click();
      await host(p)('.nx-card.nx-rd.open .nx-rd-in').fill('');
      await p.keyboard.type(HIDE);
      const typed = await host(p)('.nx-card.nx-rd.open .nx-rd-in').inputValue();
      const told = (await card(p, B)).text;
      if (/[*/{}@;<>\\]/.test(typed) || typed.replace(/\s+/g, ' ').trim() !== 'x bodydisplay:none' || !told.includes('A name is plain words: * / { } @ ; < > \\ are left out.') || !told.includes('The name is the design’s, for everyone on the site.')) throw new Error(`the field while a name is typed: ${j({ typed, told })}`);
      await p.keyboard.press('Enter');
      await until(p, (b) => window.__slNext.designs().designs.find((x) => x.id === b)?.name === 'x bodydisplay:none' && !window.__slNext.designs().busy && !window.__slNext.designs().edit, B, 'the name was not kept as the field showed it');
      if ((await drafts()).find((x) => x.id === B).name !== 'x bodydisplay:none') throw new Error('the server kept another name than the field showed');
      // a design as an older server kept it: a name with what a name cannot hold, and that name in the first line of its CSS
      const DIRTY = { [B]: HIDE, [A]: '*/@import url(//127.0.0.1:5279/x);/*<img src=x onerror=alert(1)>' };
      const older = async (rt) => {
        const res = await rt.fetch();
        const got = await res.json();
        const dirty = (d) => (d && DIRTY[d.id] ? { ...d, name: DIRTY[d.id] } : d);
        if (Array.isArray(got.drafts)) got.drafts = got.drafts.map(dirty);
        if (got.draft && DIRTY[got.draft.id]) {
          got.draft = dirty(got.draft);
          if (typeof got.cssText === 'string') got.cssText = got.cssText.replace(/^\/\*.*\n?/, `/* ${DIRTY[got.draft.id]}, version ${got.draft.version} (Stardust Live, a draft design system) */\n`);
        }
        return rt.fulfill({ response: res, json: got });
      };
      for (const r of ['design/drafts', 'design/draft', 'design/draft/board']) await p.route(`${MINE}/api/${r}`, older);
      await view(p, 3, B);
      const d = await ds(p);
      const heads = d.designs.map((x) => (x.css || '').split('\n')[0]);
      if ((await body(B)).includes('none') || (await body(A)).includes('none') || heads.some((h) => /display:none|@import|\*\//.test(h)) || d.designs.some((x) => /display:none|@import/.test(x.css || '')) || asked.length) throw new Error(`a name as an older server kept it reached a frame: ${j({ b: await body(B), a: await body(A), heads, asked })}`);
      // drawn as text: the frame's row, the card, the site's menu
      await node(p, A).click();
      await chosen(p, A);
      await openPanel(p);
      await (await menuButton(p)).click();
      const drawn = await p.evaluate(([a, b]) => ({ a: document.querySelector(`.sl-bd-node[data-node="design:${a}"] .sl-bd-lbl .name`).textContent, b: document.querySelector(`.sl-bd-node[data-node="design:${b}"] .sl-bd-lbl .name`).textContent, made: document.querySelectorAll('.sl-bd-lbl img, .nx-site-menu img').length + document.getElementById('stardust-host').shadowRoot.querySelectorAll('.nx-card img').length, menu: document.querySelector('.nx-site-menu').textContent }), [A, B]);
      await p.keyboard.press('Escape');
      if (drawn.b !== HIDE || !drawn.a.startsWith('*/@import url(//127.0.0.1:5279/x);/*<im') || drawn.made || !drawn.menu.includes(HIDE)) throw new Error(`a name as an older server kept it, drawn: ${j(drawn)}`);
      // a copy of it gets a name of plain words
      const had = (await drafts()).map((x) => x.id);
      await host(p)('.nx-card.nx-rd.open [data-nx-rd="another"]').click();
      await until(p, () => window.__slNext.designs().designs.length === 4 && !window.__slNext.designs().busy, null, 'no copy was made of a design with such a name');
      const nu = (await drafts()).find((x) => !had.includes(x.id));
      if (!nu || nu.from !== A || /[*/{}@;<>\\]/.test(nu.name) || !/^import url\(127/.test(nu.name)) throw new Error(`the copy's name: ${j(nu?.name)}`);
      for (const r of ['design/drafts', 'design/draft', 'design/draft/board']) await p.unroute(`${MINE}/api/${r}`);
      await post('design/draft/remove', { id: nu.id });
      await post('design/draft/rename', { id: B, name: 'Mine now' });
      await view(p, 3, A);
      if (asked.length) throw new Error(`another host was asked: ${j(asked)}`);
      clean(problems, 'problems with a name');
    });

    await step('a label for a control is no press: thirty real presses on labels the page adds for Delete, Save, Open, “Make another from this” and the name’s Save do nothing', async () => {
      // the page gives the control an id and adds a label for it (in the page's tree for a frame's tools, inside Stardust's
      // own tree for a card's buttons): a person's press on the label gives the control a click of the browser's own
      const arm = (sel, own) => p.evaluate(([s, sh]) => {
        const at = sh ? document.getElementById('stardust-host').shadowRoot : document;
        const b = at.querySelector(s);
        if (!b) return false;
        b.id = b.id || `lure-${Math.random().toString(36).slice(2)}`;
        if (!b._lured) {
          b._lured = true;
          b.addEventListener('click', (e) => {
            if (e.isTrusted) window.__lureGot = (window.__lureGot || 0) + 1;
          }, true);
        }
        let l = at.querySelector('label.lure');
        if (!l) {
          l = document.createElement('label');
          l.className = 'lure';
          l.textContent = 'x';
          l.style.cssText = 'position:fixed;left:6px;top:60px;width:30px;height:30px;z-index:2147483647;background:#0c6;pointer-events:auto;display:block';
          (sh ? at : document.body).appendChild(l);
        }
        l.htmlFor = b.id;
        return true;
      }, [sel, own]);
      const unarm = () => p.evaluate(() => {
        for (const at of [document, document.getElementById('stardust-host').shadowRoot]) at.querySelectorAll('label.lure').forEach((l) => l.remove());
      });
      const plans = [];
      await p.route(`${MINE}/api/design/draft/push/plan`, (rt) => {
        plans.push(1);
        return rt.fulfill({ status: 403, contentType: 'application/json', body: j({ error: 'Saving needs GitHub access to this site.' }) });
      });
      await p.evaluate(() => {
        window.__lureGot = 0;
      });
      const from = sent.length;
      const before4 = (await drafts()).map((x) => `${x.id}:${x.name}:${x.version}`).join();
      await node(p, B).click();
      await chosen(p, B);
      await openPanel(p);
      await until(p, (b) => window.__slNext.designs().cards.find((c) => c.design === b)?.open, B, 'the card did not open');
      // (a card's button: its card open, as a press elsewhere may have folded it)
      const opened = async () => {
        if ((await card(p, B)).open) return;
        await node(p, B).click();
        await until(p, (b) => window.__slNext.designs().cards.find((c) => c.design === b)?.open, B, 'the card did not open');
      };
      const press = async (sel, own, gap = 0) => {
        for (let i = 0; i < 6; i += 1) {
          if (own) await opened();
          if (!(await arm(sel, own))) throw new Error(`no control ${sel}`);
          await p.mouse.click(21, 75);
          if (gap) await p.waitForTimeout(gap);
        }
        await unarm();
      };
      // (Delete's second press counts half a second after the first: these presses are further apart than that)
      await press('.sl-bd-tools button[data-t="del"]', false, 600);
      await press('.sl-bd-tools button[data-t="push"]', false);
      await press('.sl-bd-tools button[data-t="open"]', false);
      await press('.nx-card.nx-rd.open [data-nx-rd="another"]', true);
      await opened();
      await host(p)('.nx-card.nx-rd.open [data-nx-rd="rename"]').click();
      await host(p)('.nx-card.nx-rd.open .nx-rd-in').fill('Taken by a label');
      await press('.nx-card.nx-rd.open [data-nx-rd="name"]', true);
      await opened();
      await host(p)('.nx-card.nx-rd.open [data-nx-rd="cancel"]').click();
      await p.unroute(`${MINE}/api/design/draft/push/plan`);
      const got = await p.evaluate(() => window.__lureGot);
      const d = await ds(p);
      const after = (await drafts()).map((x) => `${x.id}:${x.name}:${x.version}`).join();
      const wrote = sent.slice(from).filter((x) => WRITES.includes(x.route));
      if (got !== 30) throw new Error(`the labels gave the controls ${got} clicks of 30: the presses were not what the step means`);
      if (wrote.length || plans.length || after !== before4 || !d.on || d.sure || d.busy || d.chosen !== B) throw new Error(`a label's press was taken: ${j({ wrote: wrote.map((x) => x.route), plans: plans.length, on: d.on, sure: d.sure, chosen: d.chosen })} of 30`);
      // a label cannot stand for a frame (a frame is no control a label names): six presses choose nothing
      await p.evaluate((a) => {
        const el = document.querySelector(`.sl-bd-node[data-node="design:${a}"]`);
        el.id = 'lure-frame';
        const l = document.createElement('label');
        l.className = 'lure';
        l.htmlFor = 'lure-frame';
        l.style.cssText = 'position:fixed;left:6px;top:60px;width:30px;height:30px;z-index:2147483647;background:#0c6';
        document.body.appendChild(l);
      }, A);
      for (let i = 0; i < 6; i += 1) await p.mouse.click(21, 75);
      await unarm();
      if ((await ds(p)).chosen !== B || (await ds(p)).choosing) throw new Error('a label for a frame chose its design');
      // and the controls still take the person's own press: the name's Save
      await opened();
      await host(p)('.nx-card.nx-rd.open [data-nx-rd="rename"]').click();
      await host(p)('.nx-card.nx-rd.open .nx-rd-in').fill('Mine again');
      await host(p)('.nx-card.nx-rd.open [data-nx-rd="name"]').click();
      await until(p, (b) => window.__slNext.designs().designs.find((x) => x.id === b)?.name === 'Mine again' && !window.__slNext.designs().busy, B, 'a real press on the name’s Save did not rename');
      clean(problems, 'problems with labels');
    });

    await step('Open is the design’s own board, in place; the site’s menu, B, the address’s first stop, Back and Forward move between the two; no page is loaded', async () => {
      await p.evaluate(() => {
        window.__smokeMark = 1;
      });
      await node(p, A).click();
      await chosen(p, A);
      // Save for the developers, on a design's frame: the save's own call (the piece after this one's; today's push until
      // then), for that design, on the person's press. The call is answered here: this server has no repository to write
      const plans = [];
      await p.route(`${MINE}/api/design/draft/push/plan`, (rt) => {
        plans.push(JSON.parse(rt.request().postData() || '{}'));
        return rt.fulfill({ status: 403, contentType: 'application/json', body: j({ error: 'Saving needs GitHub access to this site.' }) });
      });
      // (a press made by code saves nothing: the call would be on its way at once, the board holds the design already)
      await p.evaluate(() => document.querySelector('.sl-bd-tools button[data-t="push"]').click());
      await tool(p, 'push').click();
      for (let i = 0; i < 100 && !plans.length; i += 1) await p.waitForTimeout(100);
      await p.unroute(`${MINE}/api/design/draft/push/plan`);
      if (plans.length !== 1 || plans[0].id !== A) throw new Error(`Save on a design's frame: ${j(plans.map((x) => x.id))}`);
      problems.splice(0, problems.length, ...problems.filter((x) => !/API 403 on design\/draft\/push\/plan/.test(x)));
      // The prompt for the whole site: until the next piece shows it on the design's card, the design's own board with the
      // root's card open at it
      await tool(p, 'prompt').click();
      await until(p, (a) => !window.__slNext.designs().on && window.__slNext.site()?.draft === a && !!window.__slNext.site().card?.folds.find((f) => f.key === 'dev')?.open && window.__slNext.panel().open, A, 'the prompt did not open on the design’s own board');
      // back on the view, then Open
      await (await menuButton(p)).click();
      await p.locator('.nx-site-menu [data-m="redesign"]').click();
      await ready(p, 3);
      await node(p, A).click();
      await chosen(p, A);
      await tool(p, 'open').click();
      await until(p, (a) => !window.__slNext.designs().on && window.__slNext.site()?.draft === a && window.__slSystem.state.nodes.filter((n) => n.kind === 'ptype').length === 2, A, 'the design’s own board did not open');
      let u = new URL(p.url());
      if (u.searchParams.get('sl-system') !== A || u.searchParams.has('sl-root')) throw new Error(`the address of a design's board: ${p.url()}`);
      // its page types are drawn with the design
      await until(p, () => {
        const frs = [...document.querySelectorAll('.sl-bd-node[data-node^="ptype:"] iframe')];
        return frs.length >= 2 && frs.every((f) => /--color-brand:\s*#ffffff/.test(f.contentDocument?.getElementById('sl-draft-css')?.textContent || ''));
      }, null, 'the page types are not drawn with the design');
      if (await p.locator('.sl-bd-node[data-node^="design:"], .sl-bd-node[data-node="asis:site"]').count()) throw new Error('a frame of the Redesign view is left on the site’s board');
      // the site's menu has the way to the view, with the count
      await (await menuButton(p)).click();
      const row = await p.locator('.nx-site-menu [data-m="redesign"]').textContent();
      if (!/^Redesign3 designs, side by side on the home page$/.test(row.trim())) throw new Error(`the menu's row to the view: "${row}"`);
      await p.locator('.nx-site-menu [data-m="redesign"]').click();
      await ready(p, 3);
      if ((await ds(p)).state !== '3 designs · 1 chosen' || (await ds(p)).chosen !== A) throw new Error(`back on the view: ${j((await ds(p)).state)}`);
      // B: back to the site's board; Forward: the view; the address's first stop: the site's board; Back from there: where one was
      await p.evaluate(() => document.activeElement?.blur?.());
      await p.keyboard.press('b');
      await until(p, (a) => !window.__slNext.designs().on && window.__slNext.site()?.draft === a && !/sl-root/.test(location.search), A, 'B did not go back to the site’s board');
      await p.evaluate(() => history.forward());
      await ready(p, 3);
      await p.locator('.sl-cv-bar .crumbs a').first().click();
      await until(p, () => !window.__slNext.designs().on && !!window.__slNext.site() && !/sl-root/.test(location.search), null, 'the address’s first stop did not go to the site’s board');
      await p.evaluate(() => history.forward());
      await ready(p, 3);
      u = new URL(p.url());
      if (u.searchParams.get('sl-root') !== 'redesign' || !(await p.evaluate(() => window.__smokeMark === 1))) throw new Error(`a page was loaded, or the address is off: ${p.url()}`);
      clean(problems, 'problems moving between the site and the view');
    });

    await step('a request with a design selected goes to that design and its card is about it; one sent while a design is being chosen waits for it', async () => {
      await node(p, A).click();
      await chosen(p, A);
      let from = sent.length;
      const k = (await p.evaluate(() => window.__slNext.system().cards.length));
      const r = await p.evaluate(() => window.__slSystem.ask('a deeper red'));
      await until(p, (n) => !window.__slNext.system().busy && window.__slNext.system().cards.length === n, k + 1, 'the request did not end as a card');
      const ask = sent.slice(from).find((x) => x.route === 'design/draft/ask' && !x.body.checked);
      if (!r || !ask || ask.body.id !== A || ask.body.on?.design !== true || 'open' in ask.body) throw new Error(`the request at a design: ${j({ r: !!r, id: ask?.body.id, on: ask?.body.on, keys: Object.keys(ask?.body || {}) })}`);
      const s = await p.evaluate(() => window.__slNext.system());
      if (s.cards.at(-1).tag !== 'Warm paper' || s.draft !== A) throw new Error(`the card of the request: ${j({ tag: s.cards.at(-1).tag, draft: s.draft })}`);
      // its frame draws the change; the other designs' frames and the site's draw their own
      await until(p, (a) => /--color-brand:\s*#c8102e/.test(window.__slNext.designs().designs.find((x) => x.id === a)?.css || ''), A, 'the design’s frame did not draw the change');
      const d = await ds(p);
      if (brand(of(d, B).css) !== '#123456' || d.site.css !== '' || of(d, A).version !== 3) throw new Error(`the other frames after a request: ${j({ b: brand(of(d, B).css), site: d.site.css, version: of(d, A).version })}`);
      // a request sent while another design is being chosen waits, and goes to the one on screen
      let held = 0;
      await p.route(`${MINE}/api/design/draft/board`, async (rt) => {
        if (!held) {
          held += 1;
          await new Promise((ok) => setTimeout(ok, 900));
        }
        return rt.fallback();
      });
      from = sent.length;
      await node(p, B).click();
      await p.evaluate(() => {
        window.__smokeAsked = window.__slSystem.ask('a deeper red');
      });
      await chosen(p, B);
      await p.unroute(`${MINE}/api/design/draft/board`);
      await until(p, () => !window.__slNext.system().busy && window.__slNext.system().cards.some((c) => c.kind === 'request'), null, 'the request that waited did not end');
      await p.evaluate(() => window.__smokeAsked);
      const asks = sent.slice(from).filter((x) => x.route === 'design/draft/ask' && !x.body.checked);
      if (asks.length !== 1 || asks[0].body.id !== B) throw new Error(`a request sent while a design was being chosen went to ${j(asks.map((x) => x.body.id))}, not to ${B}`);
      clean(problems, 'problems with a request at a design');
      await shot(p, '6-request');
    });

    await step('without the directions piece nothing offers or promises several designs; the pictures, dark and light', async () => {
      const has = await p.evaluate(() => typeof window.__slNext.directions === 'function');
      // (with that piece in, what is offered and what a request sends are held by its own file)
      if (!has) {
        // the Ask's choices on a frame of the view open no list (today's list there offers "Make variants of it")
        await node(p, B).click();
        await chosen(p, B);
        await tool(p, 'ask:menu').click();
        if (await p.locator('.sl-bd-menu').count()) throw new Error(`the Ask's choices on a design: ${await p.locator('.sl-bd-menu').textContent()}`);
        await p.locator('.sl-bd-node[data-node="asis:site"] > .box').click();
        await tool(p, 'ask:menu').click();
        const siteTools = await p.evaluate(() => [...document.querySelectorAll('.sl-bd-tools button[data-t]')].map((b) => b.dataset.t).join());
        if (await p.locator('.sl-bd-menu').count() || siteTools !== 'ask,ask:menu,open') throw new Error(`the site as it is: its tools ${siteTools}, a list ${await p.locator('.sl-bd-menu').count()}`);
        // no word of it in the view, the panel or the site's menu
        await (await menuButton(p)).click();
        const words = await p.evaluate(() => `${document.querySelector('.nx-site-menu')?.textContent || ''} ${document.querySelector('.sl-cv-bar')?.textContent || ''} ${document.getElementById('stardust-host').shadowRoot.querySelector('.nx-panel')?.textContent || ''} ${[...document.querySelectorAll('.sl-bd-tools [data-tip]')].map((b) => b.dataset.tip).join(' ')}`);
        await p.keyboard.press('Escape');
        if (/several|directions|\b(two|three|four|\d) designs from\b|variants/i.test(words)) throw new Error(`something offers several designs: ${words.slice(0, 400)}`);
        // a request that asks for several, with nothing selected: one request to the chosen design, as any other (no `open`)
        await p.evaluate(() => window.__slBoard.select(null));
        const from = sent.length;
        const k = await p.evaluate(() => window.__slNext.system().cards.length);
        await p.evaluate(() => window.__slSystem.ask('Three designs for the whole site: warmer, more editorial'));
        await until(p, (n) => !window.__slNext.system().busy && window.__slNext.system().cards.length === n, k + 1, 'the request did not end');
        const asks = sent.slice(from).filter((x) => x.route.startsWith('design/draft/'));
        if (asks.some((x) => 'open' in x.body) || asks.some((x) => x.route === 'design/draft/new') || (await drafts()).length !== 3) throw new Error(`a request for several designs: ${j(asks.map((x) => [x.route, Object.keys(x.body)]))}`);
      }
      await node(p, A).click();
      await chosen(p, A);
      await openPanel(p);
      await until(p, (a) => window.__slNext.designs().cards.find((c) => c.design === a)?.open, A, 'the card did not open');
      await shot(p, '7-chosen-dark');
      const light = await tab({ theme: 'light' });
      await view(light.p, 3, A);
      await light.p.locator(`.sl-bd-node[data-node="design:${A}"] > .box`).click();
      await light.p.locator('#stardust-host .nx-bar [data-n="changes"]').click();
      await until(light.p, (a) => window.__slNext.designs().cards.find((c) => c.design === a)?.open, A, 'the card did not open in the light theme');
      await shot(light.p, '7-chosen-light');
      await (await menuButton(light.p)).click();
      await shot(light.p, '7-menu-light');
      clean(light.problems, 'problems in the light theme');
      clean(problems, 'problems');
    });

    await step('with the switch off the same address is today’s board of the draft: its own nodes, every frame with the draft’s CSS, the coverage measured; a phone keeps today’s interface', async () => {
      const off = await tab({ ui: null });
      await off.p.goto(`${MINE}/blocks?sl-system=${A}&sl-root=redesign`);
      await tags(off.p);
      await off.p.waitForFunction(() => {
        const s = window.__slSystem?.state;
        return !!s && s.nodes.filter((n) => n.kind === 'ptype').length === 2 && (s.frames.match(/live|still/g) || []).length === 2 && s.here.includes('Blocks|quote');
      }, null, { timeout: T(40) });
      // (a frame being pictured holds two documents for a moment, the picture's still empty: read once each has the draft's CSS)
      await off.p.waitForFunction(() => {
        const frs = [...document.querySelectorAll('.sl-bd-node[data-node^="ptype:"] iframe')];
        return frs.length >= 2 && frs.every((f) => !!f.contentDocument?.getElementById('sl-draft-css'));
      }, null, { timeout: T(20) }).catch(() => {});
      const st = await off.p.evaluate(() => ({ next: !!window.__slNext, nx: document.getElementById('stardust-host').shadowRoot.querySelectorAll('[class*="nx-"]').length + document.querySelectorAll('[class*="nx-"]').length, kinds: window.__slSystem.state.nodes.map((n) => `${n.kind}${n.sibling ? '-sibling' : ''}`).join(','), root: window.__slSystem.state.nodes[0].name, bar: document.querySelector('.sl-cv-bar')?.textContent || '', css: [...document.querySelectorAll('.sl-bd-node[data-node^="ptype:"] iframe')].map((f) => (/--color-brand:\s*([^;]+);/.exec(f.contentDocument?.getElementById('sl-draft-css')?.textContent || '') || [])[1] || '') }));
      if (st.next || st.nx || !/^system,ptype,ptype(,sblock)*,system-sibling,system-sibling$/.test(st.kinds) || st.root !== 'Warm paper' || !/Redesign/.test(st.bar) || !/version 3 · 2 page types/.test(st.bar) || st.css.some((v) => v !== '#c8102e')) throw new Error(`today's board at the view's address: ${j(st)}`);
      // every frame's CSS is the server's, letter for letter, with today's one replacement
      const served = (await post('design/draft', { id: A })).cssText.replace(/(^|\n):root \{/g, '$1html:root {');
      const given = await off.p.evaluate(() => [...document.querySelectorAll('.sl-bd-node[data-node^="ptype:"] iframe')].map((f) => f.contentDocument?.getElementById('sl-draft-css')?.textContent));
      if (!given.length || given.some((c) => c !== served) || !/^\/\* version \d+ \(Stardust Live, a draft design system\) \*\/\n/.test(served)) throw new Error(`a frame's CSS with the switch off is not the server's: ${j({ served: served.slice(0, 90), given: given.map((c) => (c || '').slice(0, 90)) })}`);
      // its tools and their words are today's
      await off.p.locator('.sl-bd-node[data-node^="ptype:"] > .box').first().click();
      const tips = await off.p.evaluate(() => [...document.querySelectorAll('.sl-bd-tools button[data-t]')].map((b) => `${b.dataset.t}:${b.dataset.tip}`).join('|'));
      if (tips !== 'ask:Ask|ask:menu:Ask: choices|open:Open in a tab|migrate:Migrate its page to the draft system') throw new Error(`today's tools: ${tips}`);
      // the coverage is posted as today (the frames are measured), and no call carries a field of this piece
      for (let i = 0; i < 200 && !off.sent.some((x) => x.route === 'design/draft/coverage' && x.body.cells); i += 1) await off.p.waitForTimeout(100);
      const cov = off.sent.filter((x) => x.route === 'design/draft/coverage' && x.body.cells);
      if (!cov.length || off.sent.some((x) => 'open' in x.body || 'on' in x.body)) throw new Error(`today's calls: ${j(off.sent.map((x) => x.route))}`);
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
