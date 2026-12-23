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
// The site as found (docs/NEXT.md, "next-09b-site"): the site's board with no draft, its root the design system as read, one page
// for each page type, the blocks; the first change starting a draft by itself; the site's menu; the root's card in the panel; the
// site entered and left in place. The steps need a site the server reads as an Edge Delivery one, so this file brings a server
// of its own (the smoke's, on a port of its own, fresh state) and opens its made-up site (server.mjs: /acme/…, four pages, a query
// index with two templates, one stylesheet) with window.__SL_PAGE_URL set to the page's address on that site. What the server
// asks of the site is answered by the same server: nothing leaves this machine. A request on a draft is answered here, not by
// the fake model (design/draft/ask is held with a route), so the steps do not rest on what the fake says of a design system.
import path from 'node:path';
import os from 'node:os';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { startApi } from '../harness.mjs';

// the made-up site's address (server.mjs: ACME_SITE; that file starts a server when it is loaded, so the address is said again here)
const ACME_SITE = 'https://main--shop--acme.aem.page';

export default async function site({ browser, step, before, watch, up, OUT, API, T }) {
  const port = Number(new URL(API).port) + 8;
  const MINE = `http://127.0.0.1:${port}`;
  const api = await startApi({ port, env: { SL_ON: 'next' } });
  const made = [];
  let folder = null;
  // a window of its own. ui: the switch as asked (null: nothing asked, today's interface). eds: the page is one of the made-up
  // Edge Delivery site (else it is a page of this machine, which no design route reads)
  const tab = async ({ ui = 'next', theme = 'dark', eds = true, width = 1440, height = 900 } = {}) => {
    const ctx = await browser.newContext({ viewport: { width, height } });
    made.push(ctx);
    await before(ctx, ui ? { __SL_API: MINE, __SL_UI: ui } : { __SL_API: MINE });
    await ctx.addInitScript(([th, origin, on]) => {
      try {
        localStorage.setItem('sl:theme', th);
      } catch {}
      if (on && window === window.top) window.__SL_PAGE_URL = `${origin}${location.pathname}`;
    }, [theme, ACME_SITE, eds]);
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
  const shot = (p, name) => p.screenshot({ path: path.join(OUT, `09b-${name}.png`) }).catch(() => {});
  const said = (p) => p.evaluate(() => window.__slNext.site());
  const where = (p) => p.evaluate(() => window.__slNext.where());
  const until = (p, fn, arg, what) => p.waitForFunction(fn, arg, { timeout: T(30) }).catch(async () => {
    throw new Error(`${what}: ${JSON.stringify(await said(p).catch(() => null)).slice(0, 900)}`);
  });
  // the site as found, drawn: the root's card has its groups and every frame is a picture or live
  const drawn = (p) => until(p, () => {
    const s = window.__slNext.site?.();
    return !!s && s.up && !s.reading && s.groups.length > 0 && s.frames.length > 1 && !/-|loading/.test(s.frames.replace(/^-/, ''));
  }, null, 'the site was not drawn');
  const toast = (p) => p.evaluate(() => document.getElementById('stardust-host').shadowRoot.querySelector('.toastwrap')?.textContent || '');
  const inHost = (p, sel) => p.locator(`#stardust-host ${sel}`);
  // the toolbar's line (window.__slNext.bar: its words, its one button's label) and its button
  const line = (p) => p.evaluate(() => {
    const b = window.__slNext.bar();
    return { words: b.words, button: b.button, tip: document.getElementById('stardust-host').shadowRoot.querySelector('.nx-bar .nx-say-w').title };
  });
  const lineButton = (p) => inHost(p, '.nx-bar .nx-say-b');
  // the site's menu is behind the navigator's head (next-09c-navigator-block): the navigator is opened by its button where it is
  // shut, then its head is the menu's button
  const menuButton = async (p) => {
    if (await p.locator('.nx-nav.shut').count()) await p.locator('.sl-cv-bar .sl-cv-navtg:not(.sl-cv-proptg)').click();
    return p.locator('.nx-nav .nx-site-pick');
  };
  // a press that says what could not be pressed (a step's line is the error's first line)
  const press = (loc, what) => loc.click({ timeout: T(8) }).catch((e) => {
    throw new Error(`${what} could not be pressed: ${String(e.message).split('\n').slice(0, 12).join(' / ').slice(0, 700)}`);
  });
  // what the server's view of the foundation holds, asked as the overlay asks it
  const foundation = (p, id = null) => p.evaluate(async ([api, draft]) => {
    const r = await fetch(`${api}/api/design/foundation`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ url: window.__SL_PAGE_URL, keep: true, ...(draft ? { id: draft } : {}) }) });
    return r.json();
  }, [MINE, id]);
  const drafts = (p) => p.evaluate(async (api) => {
    const r = await fetch(`${api}/api/design/drafts`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ url: window.__SL_PAGE_URL }) });
    return (await r.json()).drafts || [];
  }, MINE);
  const cssIn = (p) => p.evaluate(() => [...document.querySelectorAll('.sl-cv-stage .sl-bd-node iframe')].map((f) => {
    try {
      return (f.contentDocument.getElementById('sl-draft-css')?.textContent || '').length;
    } catch {
      return -1;
    }
  }));
  const must = (ok, what) => {
    if (!ok) throw new Error(what);
  };

  try {
    const A = await tab();

    await step('the site as found: drawn with no draft, the map asked for before the foundation, no draft route called', async () => {
      const t0 = Date.now();
      await open(A.p, '/acme/home?sl-system');
      await drawn(A.p);
      const s = await said(A.p);
      const w = await where(A.p);
      must(s.state === 'found' && s.draft === null, `the site is not as found: ${s.state}, ${s.draft}`);
      must(w.view === 'site' && w.state === 'As found · read from the site', `the address and the state: ${JSON.stringify(w)}`);
      must(w.crumbs.length === 1 && w.crumbs[0].here, `the address has more than the site's name: ${JSON.stringify(w.crumbs)}`);
      // one frame for each page type, with how they were found, and no other page; the blocks that are on a page
      must(s.typesFrom === 'template' && s.types.join('|') === 'Product · 2 pages|Home · 1 page', `the page types: ${s.typesFrom}, ${s.types.join('|')}`);
      must(s.blocks.join('|') === 'cards|columns|hero|quote', `the blocks: ${s.blocks.join('|')}`);
      must(s.areas.join('|') === 'Page types · 2 · 3 of 4 pagesFrom the pages’ templates|Blocks · 4', `the areas' titles: ${s.areas.join('|')}`);
      const frames = await A.p.evaluate(() => window.__slSystem.state.nodes.map((n) => `${n.kind}:${n.state}`));
      must(frames.join(',') === 'system:live,ptype:live,ptype:live,sblock:live,sblock:live,sblock:live,sblock:live', `the nodes as found: ${frames.join(',')}`);
      must(await A.p.evaluate(() => window.__slSystem.state.id) === null, 'the test hook names a draft where there is none');
      // the root's card: what the server's view holds, group by group, and each gap one grey sentence
      const F = (await foundation(A.p)).foundation;
      const count = ['colours', 'families', 'sizes', 'radii', 'spacing', 'measures', 'shadows', 'borders', 'weights', 'lineHeights', 'letterSpacing', 'gaps', 'breakpoints'].reduce((n, k) => n + (F[k] || []).length, 0) + (F.others || []).filter((x) => x.kind === 'duration').length;
      must(s.drawn === count && count > 0, `the card draws ${s.drawn} items, the server's view holds ${count}`);
      const open0 = s.groups.filter((g) => g.open).map((g) => g.key).join(',');
      must(open0 === 'colours,type', `open at first: ${open0}`);
      must(s.groups.map((g) => g.key).join(',') === 'colours,reads,type,space,shape,elevation,lines,breakpoints,buttons,find', `the groups, in order: ${s.groups.map((g) => g.key).join(',')}`);
      const gaps = F.missing.filter((x) => /^No .+ in the tokens/.test(x) || /^Nothing says which colour/.test(x));
      must(s.gaps.length === gaps.length && gaps.every((x) => s.gaps.includes(x)), `the grey sentences: ${JSON.stringify(s.gaps)} against ${JSON.stringify(gaps)}`);
      must(s.find.length === F.missing.length + F.broken.length, `what could not be found: ${s.find.length} rows for ${F.missing.length + F.broken.length}`);
      // the design system itself was not read: the standing line, with the one action; and nothing is said in a toast
      must(s.standing?.key === 'no-source' && s.standing.words === 'Stardust cannot read this site’s repository.' && s.standing.buttons.join() === 'Add a design folder', `the standing line: ${JSON.stringify(s.standing)}`);
      // (it stands on the toolbar's line: the short words, the whole sentence in its tooltip, the one action as its button)
      const L = await line(A.p);
      must(s.standing.short === 'Repository not read' && L.words === 'Repository not read' && L.button === 'Add a design folder' && L.tip === s.standing.words, `the toolbar's line: ${JSON.stringify(L)}`);
      must(!(await toast(A.p)), `a toast: ${await toast(A.p)}`);
      // the map first, by the read that looks at the navigation and the footer (keep), then the site, then the foundation, kept
      // for a day (keep); the map is whole by the server's own word; no route of a draft
      const order = A.asked.filter((r) => /^(design|site\/read)/.test(r));
      must(order.indexOf('site/read') >= 0 && order.indexOf('site/read') < order.indexOf('design/site') && order.indexOf('design/site') < order.indexOf('design/foundation'), `the map, the site, the foundation, in that order: ${order.join(', ')}`);
      must(A.sent['site/read'][0].keep === true && A.sent['design/foundation'].every((b) => b.keep === true), 'the map or the foundation was asked for without keep');
      must(s.pages.from === 'index' && s.pages.read === 4 && s.pages.known === 4 && s.pages.whole === true, `what is known of the pages: ${JSON.stringify(s.pages)}`);
      must(!A.asked.some((r) => r.startsWith('design/draft/')), `a draft's route was called as found: ${A.asked.filter((r) => r.startsWith('design/draft/')).join(', ')}`);
      must(Date.now() - t0 < T(25), 'the site took too long to draw');
      await shot(A.p, 'site-as-found');
      clean(A.problems, 'the site as found');
    });

    await step('the foundations: a group folded and open in place; what could not be found, each row with Ask where a change could put it right', async () => {
      const body = (key) => A.p.evaluate((k) => {
        const s = document.querySelector(`.nx-fd-sec[data-g="${k}"]`);
        return { seen: !!s.querySelector('.nx-fd-b').getClientRects().length, said: s.querySelector('.nx-fd-g').getAttribute('aria-expanded') };
      }, key);
      must(!(await body('space')).seen && (await body('space')).said === 'false', 'Space is open before it was pressed');
      await A.p.locator('.nx-fd-sec[data-g="space"] .nx-fd-g').click();
      must((await body('space')).seen && (await body('space')).said === 'true', 'Space did not open');
      await shot(A.p, 'group-open');
      await A.p.locator('.nx-fd-sec[data-g="space"] .nx-fd-g').click();
      must(!(await body('space')).seen, 'Space did not fold again');
      await A.p.locator('.nx-fd-sec[data-g="find"] .nx-fd-g').click();
      const s = await said(A.p);
      const link = s.find.find((x) => /^The link on the background reads at/.test(x.words));
      must(!!link && link.ask, `the link's contrast has no Ask: ${JSON.stringify(s.find)}`);
      must(s.find.filter((x) => /read from the CSS$/.test(x.words)).every((x) => x.ask), 'a row a change could put right has no Ask');
      await shot(A.p, 'could-not-find');
      // Ask: the sentence, as a request, in the ask above the toolbar; nothing is sent, no draft is made
      const before0 = A.asked.length;
      await A.p.locator('.nx-fd-find li', { hasText: 'The link on the background' }).locator('[data-ask]').click();
      await until(A.p, () => /^Make the link on the background readable/.test(window.__slNext.ask().text), null, 'Ask did not fill the ask');
      const a = await A.p.evaluate(() => window.__slNext.ask());
      must(a.at === 'bar', `the ask is ${a.at}`);
      must(!A.asked.slice(before0).some((r) => r.startsWith('design/draft')), 'Ask sent something');
      must((await said(A.p)).state === 'found', 'Ask started a draft');
      await A.p.evaluate(() => {
        const ta = document.getElementById('stardust-host').shadowRoot.querySelector('.nx-ask textarea');
        ta.value = '';
        ta.dispatchEvent(new Event('input'));
      });
      clean(A.problems, 'the foundations');
    });

    let first = null;
    await step('an item chosen: the ask at it; the first change starts a draft by itself, named from the request, and every frame is drawn with it', async () => {
      await A.p.locator('.nx-fd [data-fd="colours:0"]').click();
      await until(A.p, () => window.__slNext.ask().at === 'part' && !!window.__slNext.site().sel, null, 'the ask did not come to the colour');
      const s0 = await said(A.p);
      const tag = await A.p.evaluate(() => document.getElementById('stardust-host').shadowRoot.querySelector('.xselchip')?.textContent || '');
      must(s0.sel.group === 'colours' && tag.includes(s0.sel.name), `the tag at the colour reads ${tag}, the item is ${s0.sel.name}`);
      must(s0.state === 'found' && (await where(A.p)).state === 'As found · read from the site', 'choosing an item changed the state');
      await shot(A.p, 'item-ask');
      await A.p.keyboard.type('make the brand red deeper for every page of the site');
      await A.p.keyboard.press('Enter');
      await until(A.p, () => !!window.__slNext.site().draft && window.__slNext.where().state.startsWith('Draft of the system'), null, 'no draft was started');
      const s = await said(A.p);
      first = s.draft;
      const list = await drafts(A.p);
      must(list.length === 1 && list[0].id === first && list[0].name === 'make the brand red deeper for', `the drafts: ${JSON.stringify(list.map((d) => d.name))}`);
      must((await where(A.p)).state === 'Draft of the system · no changes yet', `the state: ${(await where(A.p)).state}`);
      must(await A.p.evaluate(() => location.search) === `?sl-system=${first}`, `the address: ${await A.p.evaluate(() => location.search)}`);
      must(await A.p.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('sl:project:')).map((k) => localStorage.getItem(k)).join()) === first, 'the draft is not remembered as the one open');
      await until(A.p, () => window.__slSystem.state.id === window.__slNext.site().draft && window.__slSystem.state.version === 1, null, 'the board is not drawn with the draft');
      // the request went to the draft, once, with the item named; the page has no comment of it
      must(A.asks.length === 1 && A.asks[0].id === first && /^make the brand red deeper for every page of the site\n\nAbout the colour brand-red \(#e1163c\)/.test(A.asks[0].text), `the request: ${JSON.stringify(A.asks.map((x) => x.text))}`);
      // (with a request on the design system a card, the panel holds that request's card, the draft's, and no comment of the page)
      const cards = await A.p.evaluate(() => window.__slNext.panel().cards.map((c) => ({ kind: c.kind, id: c.id })));
      must(cards.filter((c) => c.kind !== 'system').length === 0, 'the request became a comment of the page');
      must(cards.length === 1 && cards[0].id.startsWith(`sys:${first}:`), `the request's card is not the card of the draft it started: ${JSON.stringify(cards)}`);
      // (the request's card opens the panel, so the ask's home is the panel's foot; it has left the item)
      must(['bar', 'panel'].includes(await A.p.evaluate(() => window.__slNext.ask().at)) && !(await said(A.p)).sel, 'the ask did not go home');
      // every frame carries the draft's CSS (a draft from nothing has none yet: the style element is there)
      const frames = await A.p.evaluate(() => [...document.querySelectorAll('.sl-cv-stage .sl-bd-node iframe')].map((f) => !!f.contentDocument.getElementById('sl-draft-css')));
      must(frames.length >= 6 && frames.every(Boolean), `frames without the draft's CSS: ${frames.join()}`);
      // the site had no design system to start from: said on the standing line
      must(s.standing?.key === 'nothing' && s.standing.words === 'This site has no design system Stardust can read. The draft starts from nothing: it holds what you change.', `the standing line: ${JSON.stringify(s.standing)}`);
      // the root keeps its place and its element: the same card, under the draft's id
      must((await A.p.evaluate(() => window.__slSystem.state.nodes[0].id)) === `system:${first}`, 'the root is not the draft');
      await shot(A.p, 'first-change');
      // (a request was sent: the panel is in, with the request's card. It is closed from the toolbar for the steps that
      // follow, which hold that nothing else opens it)
      must(await A.p.evaluate(() => window.__slNext.panel().open), 'the request did not bring the panel in');
      await inHost(A.p, '.nx-bar [data-n="changes"]').click();
      await A.p.waitForFunction(() => !window.__slNext.panel().open, null, { timeout: T(5) });
      clean(A.problems, 'the first change');
    });

    await step('the site’s menu: As found takes the draft out of every frame and the draft stays listed; an alternative; Remove asks twice', async () => {
      await (await menuButton(A.p)).click();
      await until(A.p, () => (window.__slNext.site().menu || []).length === 2, null, 'the menu does not list As found and the draft');
      must((await said(A.p)).menu.map((m) => `${m.name}${m.on ? '*' : ''}`).join('|') === 'As found|make the brand red deeper for*', `the menu: ${JSON.stringify((await said(A.p)).menu)}`);
      await shot(A.p, 'menu');
      await A.p.locator('.nx-site-menu [data-m="found"]').click();
      await until(A.p, () => window.__slNext.site().state === 'found' && window.__slNext.site().groups.length > 0, null, 'As found did not come');
      must((await cssIn(A.p)).every((n) => n === 0), `the draft's CSS is still in a frame: ${(await cssIn(A.p)).join()}`);
      must(await A.p.evaluate(() => location.search) === '?sl-system' && (await where(A.p)).state === 'As found · read from the site', 'the address or the state did not follow');
      must((await drafts(A.p)).length === 1, 'the draft is gone from the list');
      must(await A.p.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('sl:project:')).length) === 0, 'As found did not forget the draft that was open');
      must(await A.p.evaluate(() => window.__mark0 === undefined && performance.getEntriesByType('navigation').length === 1), 'the page was loaded again');
      // the draft again
      await (await menuButton(A.p)).click();
      await A.p.locator('.nx-site-menu [data-m="draft"]').click();
      await until(A.p, (id) => window.__slNext.site().draft === id && window.__slSystem.state.version === 1, first, 'the draft did not come back');
      must(await A.p.evaluate(() => location.search) === `?sl-system=${first}`, 'the address does not name the draft again');
      // another from it (a copy, named "name 2": the designs' piece's one act, in the menu and on a design's card), then
      // Remove: one press asks, the second removes, and counts once half a second has passed since the first
      await (await menuButton(A.p)).click();
      await A.p.locator('.nx-site-menu [data-m="more"]').click();
      await A.p.locator('.nx-site-menu [data-m="alt"]').click();
      await until(A.p, () => window.__slNext.site().drafts.length === 2 && (window.__slNext.site().menu || []).length === 3, null, 'no alternative was made');
      must((await drafts(A.p)).some((d) => d.name === 'make the brand red deeper for 2' && d.from === first), 'the alternative is not a copy of the draft');
      await A.p.locator('.nx-site-row', { hasText: 'make the brand red deeper for 2' }).locator('[data-m="more"]').click();
      await A.p.locator('.nx-site-menu [data-m="rm"]').click();
      must((await A.p.locator('.nx-site-menu [data-m="rm"]').textContent()) === 'Remove it' && (await drafts(A.p)).length === 2, 'Remove did not ask for a second press');
      await until(A.p, () => window.__slNext.designs().sure?.ready === true, null, 'the second press of Remove is never taken');
      await A.p.locator('.nx-site-menu [data-m="rm"]').click();
      await until(A.p, () => window.__slNext.site().drafts.length === 1, null, 'the alternative was not removed');
      must((await said(A.p)).draft === first, 'removing another draft changed the one that is open');
      await A.p.keyboard.press('Escape');
      must((await said(A.p)).menu === null, 'Escape did not close the menu');
      clean(A.problems, 'the site’s menu');
    });

    await step('the root’s card in the panel: what Stardust follows; a design folder added, the standing line leaves; removed, it is back', async () => {
      await (await menuButton(A.p)).click();
      await A.p.locator('.nx-site-menu [data-m="found"]').click();
      await until(A.p, () => window.__slNext.site().state === 'found' && window.__slNext.site().groups.length > 0, null, 'As found did not come');
      must((await A.p.evaluate(() => window.__slNext.panel().open)) === false, 'the panel opened by itself');
      await A.p.keyboard.press('c');
      await until(A.p, () => window.__slNext.panel().open && !!window.__slNext.site().card, null, 'the panel has no card of the site');
      must((await said(A.p)).card.open === false, 'the root’s card is open with nothing selected');
      await inHost(A.p, '.nx-sitecard').click();
      await until(A.p, () => window.__slNext.site().card.open, null, 'the root’s card did not open');
      const c = (await said(A.p)).card;
      must(/^None yet: /.test(c.says) && c.folds.map((f) => f.key).join() === 'folder', `the card as found: ${JSON.stringify(c)}`);
      must(await A.p.evaluate(() => document.querySelector('.sl-bd-node.sel')?.dataset.id) === 'system:site', 'the root is not selected');
      await inHost(A.p, '.nx-sitecard [data-fold="folder"]').click();
      await shot(A.p, 'card-design-folder');
      // a design/ folder of three files, picked as a person picks it
      folder = await mkdtemp(path.join(os.tmpdir(), 'sl-smoke-design-'));
      await mkdir(path.join(folder, 'design', 'tokens'), { recursive: true });
      await mkdir(path.join(folder, 'design', 'components'), { recursive: true });
      await writeFile(path.join(folder, 'design', 'DESIGN.md'), '---\nname: "Acme"\n---\n## 1. Overview\nPlain and red.\n');
      await writeFile(path.join(folder, 'design', 'tokens', 'tokens.json'), JSON.stringify({ color: { $type: 'color', brand: { $value: '#e1163c' }, ink: { $value: '#141a33' } } }));
      await writeFile(path.join(folder, 'design', 'components', 'hero.json'), JSON.stringify({ name: 'hero', title: 'Hero' }));
      const [chooser] = await Promise.all([A.p.waitForEvent('filechooser'), inHost(A.p, '.nx-sitecard [data-site="upload"]').click()]);
      await chooser.setFiles(path.join(folder, 'design'));
      await until(A.p, () => window.__slNext.site().standing === null && /^Uploaded: 3 files/.test(window.__slNext.site().card?.said || ''), null, 'the folder was not taken, or the standing line stayed');
      const s = await said(A.p);
      must(s.card.says === 'Stardust follows Acme, uploaded for this site: 2 tokens, 1 block contracts.', `what Stardust follows: ${s.card.says}`);
      await until(A.p, () => /from the tokens/.test(window.__slNext.site().groups.find((g) => g.key === 'colours')?.count || ''), null, 'the card does not say what came from the tokens');
      must(await A.p.evaluate(() => /from the design folder$/.test(window.__slSystem.state.nodes[0].name)), 'the root’s label does not name the design folder');
      must((await line(A.p)).button === null && !/Repository|design/i.test((await line(A.p)).words), `the standing line is still on the toolbar: ${JSON.stringify(await line(A.p))}`);
      await shot(A.p, 'card-uploaded');
      // removed: the line is back
      await inHost(A.p, '.nx-sitecard [data-site="remove"]').click();
      await until(A.p, () => window.__slNext.site().standing?.key === 'no-source' && /removed/.test(window.__slNext.site().card?.said || ''), null, 'the upload was not removed');
      // (uploaded again, for the steps after: a draft then starts as a copy of it, with tokens to change)
      const [again] = await Promise.all([A.p.waitForEvent('filechooser'), lineButton(A.p).click()]);
      await again.setFiles(path.join(folder, 'design'));
      await until(A.p, () => window.__slNext.site().standing === null, null, 'the standing line’s button did not upload the folder');
      // (what the upload answered is on the card, which is in sight: it is said in no toast)
      must(!/pload/.test(await toast(A.p)), `a toast: ${await toast(A.p)}`);
      clean(A.problems, 'the root’s card');
    });

    await step('with a draft: a change is a version, "versions" brings one back, what needs a look and the prompt are on the root’s card', async () => {
      await A.p.keyboard.press('Escape');
      must(await A.p.evaluate(() => [...document.getElementById('stardust-host').shadowRoot.querySelectorAll('.menu .nx-vnone')].length) === 0, 'a menu is open');
      // versions as found: one sentence
      await press(inHost(A.p, '.nx-bar button[data-n="versions"]'), 'versions, as found');
      await until(A.p, () => document.getElementById('stardust-host').shadowRoot.querySelector('.menu .nx-vnone')?.textContent === 'As found: nothing to go back to yet', null, '"versions" as found');
      await A.p.keyboard.press('Escape');
      // a second draft, started by a request above the toolbar: a copy of the folder that was uploaded
      await A.p.evaluate(() => window.__slSystem.ask('warmer reds across the site'));
      await until(A.p, (id) => !!window.__slNext.site().draft && window.__slNext.site().draft !== id && window.__slSystem.state.version === 1, first, 'the second draft was not started');
      must((await said(A.p)).standing === null, `a standing line with a design folder read: ${JSON.stringify((await said(A.p)).standing)}`);
      must((await A.p.evaluate(async () => (await window.__slSystem.change([{ token: 'color.brand', value: '#c8102e' }], 'a deeper red'))?.draft?.version)) === 2, 'the change by hand did not make version 2');
      await until(A.p, () => window.__slNext.where().state === 'Draft of the system · 1 change', null, 'the state does not count the change');
      must((await cssIn(A.p)).every((n) => n > 0), `a frame without the draft's CSS: ${(await cssIn(A.p)).join()}`);
      // versions: newest first, the open one with no button
      await press(inHost(A.p, '.nx-bar button[data-n="versions"]'), 'versions, with a draft');
      await until(A.p, () => document.getElementById('stardust-host').shadowRoot.querySelectorAll('.menu .nx-vrow').length === 2, null, 'the versions are not listed');
      const rows = await A.p.evaluate(() => [...document.getElementById('stardust-host').shadowRoot.querySelectorAll('.menu .nx-vrow')].map((r) => `${r.querySelector('.vn').textContent}${r.querySelector('.nx-vback') ? ' +' : ''}`));
      must(rows.join('|') === 'Version 2 · open|Version 1 +', `the versions: ${rows.join('|')}`);
      await shot(A.p, 'versions');
      await press(inHost(A.p, '.menu .nx-vback'), 'Bring back');
      // (the state's words on a draft are the next piece's, nxSysState: the changes the draft holds. Version 1 brought back
      // holds none, though it is the draft's third version)
      await until(A.p, () => window.__slSystem.state.version === 3 && window.__slNext.where().state === 'Draft of the system · no changes yet', null, 'the version was not brought back');
      // the root's card: selected, it says the draft; what needs a look, and the prompt read only with Copy
      if (!(await said(A.p)).card?.open) await press(inHost(A.p, '.nx-sitecard'), 'the root’s card');
      await until(A.p, () => window.__slNext.site().card?.open && window.__slNext.site().card.folds.length === 3, null, 'the card has no place for what needs a look and the prompt');
      await press(inHost(A.p, '.nx-sitecard [data-fold="look"]'), 'What needs a look');
      await press(inHost(A.p, '.nx-sitecard [data-fold="dev"]'), 'For the developers');
      await until(A.p, () => !!document.getElementById('stardust-host').shadowRoot.querySelector('.nx-sitecard textarea[readonly]')?.value, null, 'the prompt is not on the card');
      must(await inHost(A.p, '.nx-sitecard .nx-sitecard-log li').count() >= 1, 'what needs a look has no words');
      must(await inHost(A.p, '.nx-sitecard [data-site="copy"]').isVisible(), 'the prompt has no Copy');
      // the root's tools: Ask, the push and the prompt with a draft (the prompt opens the card's part); Ask alone as found
      const tools = () => A.p.evaluate(() => [...document.querySelectorAll('.sl-bd-tools button[data-t]')].map((b) => b.dataset.t).join());
      must(/^ask(,ask:menu)?,push,prompt$/.test(await tools()), `the root's tools with a draft: ${await tools()}`);
      await shot(A.p, 'card-draft');
      await press(await menuButton(A.p), 'the site’s menu');
      await press(A.p.locator('.nx-site-menu [data-m="found"]'), 'As found');
      await until(A.p, () => window.__slNext.site().state === 'found', null, 'As found did not come');
      await A.p.evaluate(() => window.__slBoard.select('system:site'));
      await until(A.p, () => !!document.querySelector('.sl-bd-tools button[data-t]'), null, 'the root has no tools as found');
      must(/^ask(,ask:menu)?$/.test(await tools()), `the root's tools as found: ${await tools()}`);
      clean(A.problems, 'a draft’s versions');
    });

    await step('a draft that is gone: said on the toolbar’s line, not in a toast, and the site as found is drawn', async () => {
      const B = await tab();
      await open(B.p, '/acme/home?sl-system=ds_gonegone1');
      await until(B.p, () => !!window.__slNext.site()?.stand && window.__slNext.site().groups.length > 0, null, 'a draft that is gone is not said');
      const s = await said(B.p);
      must(s.stand.words === 'That redesign is not there any more.' && s.stand.button === 'See the site as found', `what is said of the draft: ${JSON.stringify(s.stand)}`);
      must(s.state === 'found' && s.types.length === 2, 'the site is not drawn as found');
      must(!(await toast(B.p)), `a toast: ${await toast(B.p)}`);
      await shot(B.p, 'draft-gone');
      const G = await line(B.p);
      must(G.words === 'That redesign is gone' && G.button === 'See the site as found' && G.tip === 'That redesign is not there any more.', `the toolbar's line: ${JSON.stringify(G)}`);
      await lineButton(B.p).click();
      await until(B.p, () => window.__slNext.site().stand === null, null, 'the line’s button did not let the gone draft go');
      must((await line(B.p)).words !== 'That redesign is gone' && await B.p.evaluate(() => location.search) === '?sl-system', 'the line’s button did not leave the site as found');
      clean(B.problems, 'a draft that is gone');
      await B.ctx.close();
    });

    await step('a design system that could not be read: nothing starts at the first change, the standing line offers to start from nothing; stylesheets that could not be read are said on the card', async () => {
      const B = await tab();
      // (the server's two answers are stood in for: a token GitHub refuses cannot be made here, nor a site behind a login)
      let refuse = true;
      await B.p.route('**/api/design/draft/new', async (route) => {
        const body = JSON.parse(route.request().postData() || '{}');
        if (!refuse || body.empty) return route.continue().catch(() => {});
        return route.fulfill({ status: 409, contentType: 'application/json', body: JSON.stringify({ error: 'The site\'s design system could not be read to start from: GitHub does not accept the GitHub token the extension has (it has expired or was revoked): A draft started now is made without the site\'s design system. Or start from nothing.' }) });
      });
      // (a call still under way when its window closes is let go: its error is not this step's)
      await B.p.route('**/api/design/foundation', async (route) => {
        try {
          const r = await route.fetch();
          const j = await r.json();
          await route.fulfill({ response: r, json: { ...j, css: { read: false, properties: 0, declarations: 0 }, foundation: { ...j.foundation, missing: [...j.foundation.missing, 'No corner radii in the tokens, and none found in the CSS'] } } });
        } catch {}
      });
      await open(B.p, '/acme/about?sl-system');
      await until(B.p, () => window.__slNext.site()?.groups.length > 0, null, 'the card was not drawn');
      must((await B.p.locator('.nx-fd .nx-fd-said').textContent()) === 'Stardust could not read this site’s stylesheets.', 'the card does not say the stylesheets could not be read');
      const rows = (await said(B.p)).find.map((x) => x.words);
      must(rows.includes('No corner radii in the tokens: the site’s stylesheets could not be read') && !rows.some((x) => /none found in the CSS/.test(x)), `"none found in the CSS" where the CSS was not read: ${JSON.stringify(rows)}`);
      const n0 = (await drafts(B.p)).length;
      const r = await B.p.evaluate(() => window.__slSystem.ask('a calmer blue for links'));
      must(!!r?.error && (await drafts(B.p)).length === n0 && (await said(B.p)).state === 'found', 'a draft started though the design system could not be read');
      const L = (await said(B.p)).standing;
      must(L?.key === 'refused' && /^The site's design system could not be read to start from: GitHub does not accept/.test(L.words) && !/Or start from nothing/.test(L.words) && L.buttons.join() === 'Start from nothing', `the standing line: ${JSON.stringify(L)}`);
      must(!(await toast(B.p)), `a toast: ${await toast(B.p)}`);
      await shot(B.p, 'refused');
      const R = await line(B.p);
      must(R.words === 'Design system not read' && R.button === 'Start from nothing' && R.tip === L.words, `the toolbar's line: ${JSON.stringify(R)}`);
      await press(lineButton(B.p), 'Start from nothing');
      await until(B.p, () => !!window.__slNext.site().draft, null, 'Start from nothing started no draft');
      await B.p.waitForFunction(() => /^Nothing changed/.test(document.getElementById('stardust-host').shadowRoot.querySelector('.toastwrap')?.textContent || ''), null, { timeout: T(20) }).catch(() => {});
      must((await drafts(B.p)).length === n0 + 1 && B.asks.length === 1 && B.asks[0].text === 'a calmer blue for links', `the request did not go on: ${JSON.stringify(B.asks)}`);
      refuse = false;
      clean(B.problems, 'a design system that could not be read');
      await B.p.unrouteAll({ behavior: 'ignoreErrors' });
      await B.ctx.close();
    });

    await step('out to the site from a page’s board and back, in place, ten times: no load, nothing left behind, three frames at a time', async () => {
      const B = await tab();
      // (listeners put on the window and the document, less those taken off, counted from before any script ran)
      await B.ctx.addInitScript(() => {
        if (window !== window.top) return;
        window.__listeners = 0;
        for (const t of [window, document]) {
          const add = t.addEventListener.bind(t);
          const off = t.removeEventListener.bind(t);
          t.addEventListener = (...a) => {
            window.__listeners += 1;
            return add(...a);
          };
          t.removeEventListener = (...a) => {
            window.__listeners -= 1;
            return off(...a);
          };
        }
      });
      await open(B.p, '/acme/home');
      await B.p.evaluate(() => {
        window.__mark = 'kept';
        document.querySelector('main').style.minHeight = '2400px';
        scrollTo(0, 300);
      });
      const board = (what = '') => B.p.waitForFunction(() => window.__slNext.where().view === 'board' && !window.__slNext.step().moving && window.__slNext.step().mounted, null, { timeout: T(30) }).catch(async () => {
        throw new Error(`the page’s board did not come${what}: ${JSON.stringify(await B.p.evaluate(() => ({ where: window.__slNext.where().view, move: window.__slNext.step(), search: location.search, state: history.state, site: !!window.__slNext.site() })).catch(() => null))}`);
      });
      const held = () => B.p.evaluate(() => ({ frames: document.querySelectorAll('iframe').length, nodes: document.querySelectorAll('.sl-bd-node').length, body: document.body.children.length, head: document.head.children.length, mark: window.__mark, site: document.querySelectorAll('.nx-site-area, .nx-site-menu, .sl-sys').length }));
      await B.p.keyboard.press('b');
      await board();
      const w0 = await where(B.p);
      must(w0.crumbs[0].way === true, `the site’s name is not a way on a page’s board: ${JSON.stringify(w0.crumbs)}`);
      const before0 = await held();
      let listeners = null;
      for (let i = 0; i < 10; i += 1) {
        await B.p.locator('.sl-cv-bar .crumbs a').first().click();
        await until(B.p, () => window.__slNext.where().view === 'site' && window.__slNext.site()?.up, null, `the site did not come (round ${i + 1})`);
        if (i % 2 === 0) await drawn(B.p);
        else await B.p.waitForTimeout(350);
        const s = await said(B.p);
        must(s.loading >= 0 && s.loading <= 3, `the count of frames loading is ${s.loading} (round ${i + 1})`);
        must(s.from === 'board' && s.pushed, `the site does not know where it came from (round ${i + 1})`);
        await B.p.keyboard.press('b');
        await board(` (round ${i + 1})`);
        const now = await held();
        must(JSON.stringify(now) === JSON.stringify(before0), `after round ${i + 1} the page’s board holds ${JSON.stringify(now)}, before ${JSON.stringify(before0)}`);
        const ls = await B.p.evaluate(() => window.__listeners);
        if (i === 1) listeners = ls;
        must(i < 2 || ls === listeners, `after round ${i + 1} the window and the document hold ${ls} listeners, ${listeners} after round 2`);
      }
      // an eleventh entry draws every frame, three at a time at most
      await B.p.locator('.sl-cv-bar .crumbs a').first().click();
      await drawn(B.p);
      const last = await said(B.p);
      must(last.loading === 0 && !/failed/.test(last.frames), `after eleven entries: loading ${last.loading}, frames ${last.frames}`);
      await B.p.goBack();
      await board(' (Back)');
      await B.p.goForward();
      await until(B.p, () => window.__slNext.where().view === 'site' && window.__slNext.site()?.up, null, 'Forward did not bring the site back');
      // (B at once, while the site is still being read: back over the site's entry, to the page's board)
      await B.p.keyboard.press('b');
      await board(' (after Forward)');
      await B.p.keyboard.press('b');
      await until(B.p, () => window.__slNext.where().view === 'full', null, 'the page did not come back');
      const end = await B.p.evaluate(() => ({ mark: window.__mark, y: scrollY, left: document.querySelectorAll('iframe, .sl-bd-node, .sl-cv-stage, .sl-cv-bar, .nx-site-area, .nx-site-menu, #sl-cv-css, #sl-nx-css').length, loads: performance.getEntriesByType('navigation').length }));
      must(end.mark === 'kept' && end.loads === 1, 'the page was loaded on the way');
      must(end.y === 300, `the page is at ${end.y}, it was at 300`);
      must(end.left === 0, `${end.left} things of a board are left in the page`);
      clean(B.problems, 'out and in');
      await B.ctx.close();
    });

    await step('from full size by the mark’s menu’s Design system row; Open on a page type’s frame goes into its page: this page in place, another by a load', async () => {
      const B = await tab();
      await open(B.p, '/acme/home');
      await B.p.evaluate(() => {
        window.__mark = 'kept';
      });
      await inHost(B.p, '.nx-bar button[data-n="mark"]').click();
      await inHost(B.p, '.menu [data-a="design"]').click();
      await drawn(B.p);
      must(!(await inHost(B.p, '.npdlg').count()), 'the Design system window opened');
      must(await B.p.evaluate(() => window.__mark) === 'kept' && (await said(B.p)).from === 'full', 'the site did not come in place from full size');
      const open1 = async (name) => {
        const id = await B.p.evaluate((n) => window.__slSystem.state.nodes.find((x) => x.kind === 'ptype' && x.name.startsWith(n)).id, name);
        await B.p.evaluate((nid) => window.__slBoard.select(nid), id);
        await until(B.p, (nid) => document.querySelector('.sl-bd-node.sel')?.dataset.id === nid && !!document.querySelector('.sl-bd-tools button[data-t="open"]'), id, `the ${name} frame was not selected`);
        await B.p.locator('.sl-bd-tools button[data-t="open"]').click();
      };
      await open1('Home');
      await until(B.p, () => window.__slNext.where().view === 'board' && window.__slNext.step().mounted && !window.__slNext.site(), null, 'the page’s board did not come in place');
      must(await B.p.evaluate(() => window.__mark === 'kept' && location.search === '?sl-variants'), 'this page’s board came by a load, or the address did not follow');
      // back out to the site, then into another page: a load of its board's address
      await B.p.locator('.sl-cv-bar .crumbs a').first().click();
      await drawn(B.p);
      await Promise.all([B.p.waitForURL(`${MINE}/acme/products/kettle?sl-variants`, { timeout: T(20) }), open1('Product')]);
      clean(B.problems, 'into a page');
      await B.ctx.close();
    });

    await step('a host that is not Edge Delivery: what the browser reads from the open page, the one standing line, that page as the one example, no blocks', async () => {
      const B = await tab({ eds: false });
      await open(B.p, '/acme/home?sl-system');
      await until(B.p, () => window.__slNext.site()?.groups.length > 0 && /still|live/.test(window.__slNext.site().frames), null, 'the card was not drawn from the page');
      const s = await said(B.p);
      must(s.eds === false && s.standing?.key === 'page' && s.standing.words === 'Stardust reads a design system on Edge Delivery sites. Here it shows what this page gives.' && !s.standing.buttons.length, `the standing line: ${JSON.stringify(s.standing)}`);
      must(s.types.length === 1 && !s.blocks.length && s.areas.join('|') === 'Page types · 1The page that is open', `the frames: ${JSON.stringify([s.types, s.blocks, s.areas])}`);
      const colour = s.groups.find((g) => g.key === 'colours');
      must(!!colour && /read from this page$/.test(colour.count), `the colours: ${JSON.stringify(colour)}`);
      // computed values too: the link's colour is no custom property of this page
      const vals = await B.p.evaluate(() => [...document.querySelectorAll('.nx-fd .sw .it')].map((x) => `${x.querySelector('b').textContent}:${x.querySelector('em').textContent}:${x.querySelector('u')?.textContent || ''}`));
      must(vals.some((v) => v === 'link:#9aa0b8:link') && vals.some((v) => v === 'brand-red:#e1163c:accent'), `the colours read: ${vals.join(' ')}`);
      must(s.drawn === 0 && !(await B.p.locator('.nx-fd button[data-fd]').count()), 'an item can be chosen where nothing can be changed');
      must((await where(B.p)).state === 'As found · read from this page', `the state: ${(await where(B.p)).state}`);
      must(!(await B.p.locator('.nx-site-pick').count()), 'the drafts’ menu is offered where no draft can be');
      must(!B.asked.some((r) => r.startsWith('design/')), `asked of a host no design route reads: ${B.asked.filter((r) => r.startsWith('design/')).join(', ')}`);
      await shot(B.p, 'not-edge-delivery');
      clean(B.problems, 'not Edge Delivery');
      await B.ctx.close();
    });

    await step('what a board cannot draw is said on the toolbar’s line, with its one button: a block this page does not have, a page with nothing to draw a board from', async () => {
      const B = await tab();
      await open(B.p, '/acme/home?sl-component=no-such-block');
      await until(B.p, () => window.__slNext.bar().words === 'No “no-such-block” on this page.', null, 'a block this page does not have is not said on the toolbar’s line');
      must((await line(B.p)).button === 'Back to the site', `the line's button: ${JSON.stringify(await line(B.p))}`);
      must(!(await toast(B.p)), `a toast: ${await toast(B.p)}`);
      await shot(B.p, 'stand-block');
      await Promise.all([B.p.waitForURL(`${MINE}/acme/home?sl-system`, { timeout: T(20) }), lineButton(B.p).click()]);
      await B.ctx.route('**/acme/empty*', (route) => route.fulfill({ contentType: 'text/html', body: '<!doctype html><html><head><meta charset="utf-8"><title>Empty</title></head><body><p>Nothing here.</p></body></html>' }));
      await open(B.p, '/acme/empty?sl-component=hero');
      await until(B.p, () => window.__slNext.bar().words === 'Nothing to draw a board from', null, 'a page with nothing to draw a board from is not said on the toolbar’s line');
      const N = await line(B.p);
      must(/^This page has no content to draw a canvas from/.test(N.tip) && N.button === 'Try again', `the toolbar's line: ${JSON.stringify(N)}`);
      must(!(await toast(B.p)), `a toast: ${await toast(B.p)}`);
      clean(B.problems, 'what a board cannot draw');
      await B.ctx.close();
    });

    await step('as found no tool acts on a draft: a page type has no Migrate, and nothing is sent to the draft the browser remembers', async () => {
      const B = await tab();
      // (a draft is remembered in this browser, as after an earlier visit; the address says as found)
      await B.ctx.addInitScript((id) => {
        try {
          localStorage.setItem(`sl:project:${location.hostname}`, id);
        } catch {}
      }, first);
      await open(B.p, '/acme/home?sl-system');
      await drawn(B.p);
      must((await said(B.p)).state === 'found' && (await where(B.p)).state === 'As found · read from the site', 'the site is not as found');
      const tools = () => B.p.evaluate(() => [...document.querySelectorAll('.sl-bd-tools button[data-t]')].map((b) => b.dataset.t).join());
      const pick = async (kind) => {
        const id = await B.p.evaluate((k) => window.__slSystem.state.nodes.find((x) => x.kind === k).id, kind);
        await B.p.evaluate((nid) => window.__slBoard.select(nid), id);
        await until(B.p, (nid) => document.querySelector('.sl-bd-node.sel')?.dataset.id === nid && !!document.querySelector('.sl-bd-tools button[data-t]'), id, `a ${kind} frame was not selected`);
      };
      await pick('ptype');
      must(/^ask(,ask:menu)?,open$/.test(await tools()), `a page type's tools as found: ${await tools()}`);
      await pick('sblock');
      must(/^ask(,ask:menu)?,open$/.test(await tools()), `a block's tools as found: ${await tools()}`);
      // what the tool called, called from code: nothing is asked of the server where no draft is on screen
      await B.p.evaluate(() => window.__slSystem.migrate('/acme/home'));
      await B.p.waitForTimeout(800);
      must(!B.asked.some((r) => r.startsWith('design/draft/')), `a draft's route was called as found: ${B.asked.filter((r) => r.startsWith('design/draft/')).join(', ')}`);
      must(!(await toast(B.p)), `a toast: ${await toast(B.p)}`);
      must(await B.p.evaluate((id) => localStorage.getItem(`sl:project:${location.hostname}`) === id, first), 'looking at the site as found forgot the draft that was open');
      clean(B.problems, 'tools as found');
      await B.ctx.close();
    }).catch(() => {});

    await step('an address never starts work: a request in the site’s address is put in the ask, unsent; Send starts the draft', async () => {
      const B = await tab();
      const n0 = (await drafts(A.p)).length;
      await open(B.p, '/acme/about?sl-system&sl-ask=make%20every%20heading%20purple');
      await drawn(B.p);
      await until(B.p, () => window.__slNext.ask().text === 'make every heading purple', null, 'the words of the address are not in the ask');
      await B.p.waitForTimeout(1500);
      const s = await said(B.p);
      must(s.state === 'found' && s.draft === null && (await drafts(B.p)).length === n0, `the address started a draft: ${s.draft}, ${(await drafts(B.p)).length} drafts for ${n0}`);
      must(!B.asked.some((r) => r.startsWith('design/draft/')) && !B.asks.length, `the address sent something: ${B.asked.filter((r) => r.startsWith('design/draft/')).join(', ')}`);
      must(await B.p.evaluate(() => location.search) === '?sl-system' && (await B.p.evaluate(() => window.__slNext.ask().at)) === 'bar', 'the address kept the request, or the ask is not above the toolbar');
      // the person sends it: the ask's own send, as found
      await inHost(B.p, '.nx-ask textarea').press('Enter');
      await until(B.p, () => !!window.__slNext.site().draft && window.__slNext.where().state.startsWith('Draft of the system'), null, 'Send started no draft');
      await B.p.waitForFunction(() => /^Nothing changed/.test(document.getElementById('stardust-host').shadowRoot.querySelector('.toastwrap')?.textContent || ''), null, { timeout: T(20) }).catch(() => {});
      must((await drafts(B.p)).length === n0 + 1 && B.asks.length === 1 && B.asks[0].text === 'make every heading purple', `the request sent: ${JSON.stringify(B.asks.map((x) => x.text))}`);
      clean(B.problems, 'a request in the address');
      await B.ctx.close();
    }).catch(() => {});

    await step('two requests before the first draft is back: one draft, and both go to it, in the order sent', async () => {
      const B = await tab();
      await B.p.route('**/api/design/draft/new', async (route) => {
        await new Promise((ok) => {
          setTimeout(ok, 1500);
        });
        await route.continue().catch(() => {});
      });
      await open(B.p, '/acme/home?sl-system');
      await drawn(B.p);
      const n0 = (await drafts(B.p)).length;
      await B.p.evaluate(() => {
        window.__slSystem.ask('first, warmer reds');
        setTimeout(() => window.__slSystem.ask('second, cooler blues'), 300);
      });
      await B.p.waitForFunction(() => !!window.__slNext.site().draft, null, { timeout: T(20) });
      for (let i = 0; i < 100 && B.asks.length < 2; i += 1) await B.p.waitForTimeout(100);
      const now = await drafts(B.p);
      const id = (await said(B.p)).draft;
      must(now.length === n0 + 1, `${now.length - n0} drafts were started by two requests`);
      must(B.asks.length === 2 && B.asks.every((x) => x.id === id) && B.asks.map((x) => x.text).join('|') === 'first, warmer reds|second, cooler blues', `the two requests: ${JSON.stringify(B.asks.map((x) => [x.id === id, x.text]))}`);
      must(B.asked.filter((r) => r === 'design/draft/new').length === 1, 'the draft was asked for more than once');
      await B.p.unrouteAll({ behavior: 'ignoreErrors' });
      clean(B.problems, 'two requests');
      await B.ctx.close();
    }).catch(() => {});

    await step('a map that is not whole: no count of pages is said, in the area’s title, a frame’s word or its tooltip', async () => {
      const B = await tab();
      await B.p.route('**/api/design/site', async (route) => {
        try {
          const r = await route.fetch();
          const j = await r.json();
          await route.fulfill({ response: r, json: { ...j, pages: { ...j.pages, read: 100, known: 1240, whole: false, typed: 22 } } });
        } catch {}
      });
      await open(B.p, '/acme/home?sl-system');
      await drawn(B.p);
      const s = await said(B.p);
      const tips = await B.p.evaluate(() => window.__slSystem.state.nodes.filter((n) => n.kind === 'ptype').map((n) => n.tip));
      const pages = /\d[\d,]*\s+(of\s+[\w\s,]*)?pages?\b/;
      must(s.pages.whole === false && s.areas[0] === 'Page types · 2From the pages’ templates, among the pages read', `the area's title: ${s.areas[0]}`);
      must(s.types.join('|') === 'Product|Home' && !tips.some((t) => pages.test(t)) && !s.areas.some((a) => pages.test(a)), `a count of pages is said: ${JSON.stringify([s.types, tips, s.areas])}`);
      await B.p.unrouteAll({ behavior: 'ignoreErrors' });
      clean(B.problems, 'a map that is not whole');
      await B.ctx.close();
    }).catch(() => {});

    await step('the site could not be read: said as a failure, in the state, under the area’s title and on the toolbar’s line, with Try again', async () => {
      const B = await tab();
      let down = true;
      await B.p.route('**/api/design/site', async (route) => {
        if (!down) return route.continue().catch(() => {});
        return route.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ error: 'the store is down' }) }).catch(() => {});
      });
      await open(B.p, '/acme/home?sl-system');
      await until(B.p, () => window.__slNext.site()?.standing?.key === 'failed', null, 'a failure of the site’s read is not said');
      const s = await said(B.p);
      const L = await line(B.p);
      must((await where(B.p)).state === 'As found · the site could not be read', `the state: ${(await where(B.p)).state}`);
      must(s.standing.words === 'The site could not be read: the store is down' && L.words === 'The site could not be read' && L.button === 'Try again', `the toolbar's line: ${JSON.stringify(L)}`);
      must(!s.areas.some((a) => /Reading/.test(a)) && !(await B.p.locator('.nx-site-pick').count()), `it still reads, or offers the drafts: ${JSON.stringify(s.areas)}`);
      down = false;
      await press(lineButton(B.p), 'Try again');
      await drawn(B.p);
      must((await said(B.p)).standing?.key !== 'failed' && (await where(B.p)).state === 'As found · read from the site', 'Try again did not read the site');
      await B.p.unrouteAll({ behavior: 'ignoreErrors' });
      clean(B.problems, 'the site could not be read');
      await B.ctx.close();
    }).catch(() => {});

    await step('a draft started by a value typed at a token: version 1 brought back holds the site’s own value, and nothing of the draft’s CSS says the value typed', async () => {
      const H = await tab();
      try {
        await open(H.p, '/acme/products/kettle?sl-system');
        await drawn(H.p);
        const draftOf = (id) => H.p.evaluate(async ([api, draft]) => {
          const r = await fetch(`${api}/api/design/draft`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ url: window.__SL_PAGE_URL, id: draft }) });
          return r.json();
        }, [MINE, id]);
        // a colour that is a token of the design folder uploaded for this site, with a plain value
        await until(H.p, () => /from the tokens/.test(window.__slNext.site().groups.find((g) => g.key === 'colours')?.count || ''), null, 'the site as found has no colour from the tokens');
        const fd = (await foundation(H.p)).foundation || {};
        const at = (fd.colours || []).findIndex((x) => x && x.from === 'tokens' && x.path && /^#[0-9a-f]{3,8}$/i.test(String(x.value || '')));
        must(at >= 0, `no colour of the site as found is a token with a plain value: ${JSON.stringify(fd.colours || []).slice(0, 400)}`);
        const token = fd.colours[at].path;
        const was = String(fd.colours[at].value).toLowerCase();
        const before = (await drafts(H.p)).map((d) => d.id);
        // the first change by hand: a value alone, typed at the token. It starts the draft (version 1, the site's design
        // system) and is its version 2
        await H.p.locator(`.nx-fd [data-fd="colours:${at}"]`).click();
        await until(H.p, () => window.__slNext.ask().at === 'part' && !!window.__slNext.site().sel, null, 'the ask did not come to the colour');
        await H.p.keyboard.type('#0a7d5a');
        await H.p.keyboard.press('Enter');
        await until(H.p, () => !!window.__slNext.site().draft && /^Draft of the system · 1 change/.test(window.__slNext.where().state || '') && !window.__slNext.system().busy, null, 'the value typed started no draft');
        const id = (await said(H.p)).draft;
        must(!before.includes(id), 'the value typed went to a draft that was there before');
        const two = await draftOf(id);
        must(two.draft.version === 2 && two.versions.length === 2 && /started from/.test(two.versions.find((v) => v.n === 1)?.note || '') && two.cssText.includes('#0a7d5a'), `the draft after the first change: ${JSON.stringify({ version: two.draft.version, versions: two.versions.map((v) => [v.n, v.note]) })}`);
        // a second change of the same token, then "Bring back" on version 1, under "versions" on the toolbar
        must((await H.p.evaluate(async (t) => (await window.__slSystem.change([{ token: t, value: '#7a1f3d' }], 'a deeper red'))?.draft?.version, token)) === 3, 'the second change did not make version 3');
        await until(H.p, () => window.__slSystem.state.version === 3, null, 'the board does not hold version 3');
        await press(inHost(H.p, '.nx-bar button[data-n="versions"]'), 'versions');
        await until(H.p, () => document.getElementById('stardust-host').shadowRoot.querySelectorAll('.menu .nx-vrow').length === 3, null, 'the three versions are not listed');
        const one = inHost(H.p, '.menu .nx-vrow').last();
        must(/^Version 1\b/.test(await one.locator('.vn').textContent()), `the last row is not version 1: ${await one.textContent()}`);
        await press(one.locator('.nx-vback'), 'Bring back, on version 1');
        await until(H.p, () => window.__slSystem.state.version === 4, null, 'version 1 was not brought back as version 4');
        const back = await draftOf(id);
        // the draft as the server holds it: the token has the site's own value again, in its tokens and in every declaration
        const tokens = JSON.stringify(JSON.parse(back.files['tokens/tokens.json'])).toLowerCase();
        const css = String(back.cssText || '');
        const held = css.split('\n').filter((l) => /#0a7d5a|#7a1f3d/i.test(l));
        must(back.draft.version === 4 && tokens.includes(was) && !/#0a7d5a|#7a1f3d/.test(tokens), `version 1 brought back, the tokens: ${tokens.slice(0, 300)}`);
        must(!held.length, `version 1 brought back as version 4, and its CSS still says a value that was taken back: ${JSON.stringify(held)} (the draft is named ${JSON.stringify(back.draft.name)})`);
        // and the frames are drawn with it
        const drawnWith = await H.p.evaluate(() => [...document.querySelectorAll('.sl-cv-stage .sl-bd-node iframe')].map((f) => {
          try {
            return f.contentDocument.getElementById('sl-draft-css')?.textContent || '';
          } catch {
            return '';
          }
        }).filter(Boolean));
        must(drawnWith.length > 0 && drawnWith.every((t) => !/#0a7d5a|#7a1f3d/i.test(t)), 'a frame is still drawn with a value that was taken back');
        clean(H.problems, 'a draft started by a value typed');
      } finally {
        await H.ctx.close().catch(() => {});
      }
    });

    await step('with the switch off, and on a phone: today’s window from the menu’s row, today’s board rooted on a draft by its address, nothing as found', async () => {
      for (const o of [{ ui: null }, { ui: 'next', width: 480 }]) {
        const B = await tab(o);
        const what = o.ui ? 'a phone' : 'the switch off';
        await open(B.p, '/acme/home?sl-system');
        must(await B.p.evaluate(() => !document.documentElement.classList.contains('sl-cv') && !window.__slNext), `${what}: the site as found was mounted`);
        if (!o.width) {
          await inHost(B.p, '.bar .more').click();
          await inHost(B.p, '.menu [data-a="design"]').click();
          await until(B.p, () => !!document.getElementById('stardust-host').shadowRoot.querySelector('.npdlg[aria-label="Design system"] .np-redesign'), null, `${what}: today’s window did not open`).catch(async (e) => {
            throw new Error(`${e.message} (${what})`);
          });
          must(await B.p.evaluate(() => !document.documentElement.classList.contains('sl-cv')), `${what}: the row opened a board`);
          await inHost(B.p, '.npdlg [data-ds="close"]').click();
        }
        await open(B.p, `/acme/home?sl-system=${first}`);
        await B.p.waitForFunction((id) => window.__slSystem?.state?.id === id && window.__slSystem.state.version >= 1 && /make the brand red/.test(document.querySelector('.sl-cv-bar .crumbs')?.textContent || '') && /^version/.test(document.querySelector('.sl-cv-bar .count')?.textContent || ''), first, { timeout: T(30) });
        const t = await B.p.evaluate(() => ({
          crumbs: [...document.querySelectorAll('.sl-cv-bar .crumbs > *')].map((x) => x.textContent).join('|'),
          back: !!document.querySelector('.sl-cv-bar .crumbs a.sl-cv-back'),
          count: document.querySelector('.sl-cv-bar .count')?.textContent || '',
          root: window.__slSystem.state.nodes[0],
          names: window.__slSystem.state.nodes.filter((n) => n.kind === 'ptype').map((n) => n.name).join('|'),
          mine: document.querySelectorAll('.nx-fd, .nx-site-area, .nx-site-pick, .nx-state').length,
          next: !!window.__slNext,
        }));
        must(t.back && /Redesign/.test(t.crumbs) && /make the brand red deeper for/.test(t.crumbs), `${what}: today’s crumbs: ${t.crumbs}`);
        must(/^version \d+ · 2 page types · 4 blocks/.test(t.count), `${what}: today’s count: ${t.count}`);
        must(t.root.name === 'make the brand red deeper for' && t.names === 'Product|Home' && !/page/.test(t.names), `${what}: today’s nodes: ${t.root.name}, ${t.names}`);
        must(!t.mine && !t.next, `${what}: something of the new interface is drawn`);
        clean(B.problems, what);
        await B.ctx.close();
      }
    });
  } finally {
    for (const c of made) await c.close().catch(() => {});
    await api.stop();
    if (folder) await rm(folder, { recursive: true, force: true }).catch(() => {});
  }
}
