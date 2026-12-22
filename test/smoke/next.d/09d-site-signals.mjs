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
// The site's signals (docs/NEXT.md, "next-09d-site-signals"): the signals and the work in progress at the site's reach, on the
// site's board. A file attached there is read only on the person's press, by today's route with site: true; what it found is
// drawn as text; a page it names is a way only when it is a path of this site. "Do these" starts on the person's own press
// alone, once; what is for a block or a page is not started and says so first; a declined action stays declined; a late
// answer starts nothing. "In progress": nothing is said to be in progress or saved before the server answered; a failed read
// says that it failed. Like the site's own steps (09b-site.mjs) this file brings a server of its own (fresh state) and opens
// its made-up Edge Delivery site (server.mjs: /acme/…). The files are read by the fake model (server.mjs: SITE_FINDINGS); a
// request on a draft is answered here, not by the fake.
import path from 'node:path';
import { startApi } from '../harness.mjs';

const ACME_SITE = 'https://main--shop--acme.aem.page';

export default async function siteSignals({ browser, step, before, watch, up, OUT, API, T }) {
  const port = Number(new URL(API).port) + 12;
  const MINE = `http://127.0.0.1:${port}`;
  const api = await startApi({ port, env: { SL_ON: 'next' } });
  const made = [];
  const tab = async ({ ui = 'next', theme = 'dark', width = 1440, height = 900 } = {}) => {
    const ctx = await browser.newContext({ viewport: { width, height } });
    made.push(ctx);
    await before(ctx, ui ? { __SL_API: MINE, __SL_UI: ui } : { __SL_API: MINE });
    await ctx.addInitScript(([th, origin]) => {
      try {
        localStorage.setItem('sl:theme', th);
      } catch {}
      if (window === window.top) window.__SL_PAGE_URL = `${origin}${location.pathname}`;
    }, [theme, ACME_SITE]);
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
  const scripts = async (p) => {
    await p.addScriptTag({ url: `${MINE}/capture.js` });
    await p.addScriptTag({ url: `${MINE}/overlay.js` });
    await up(p);
  };
  const open = async (p, address) => {
    await p.goto(`${MINE}${address}`);
    await scripts(p);
  };
  const clean = (problems, what) => {
    const real = problems.filter((x) => !/no usage data key/.test(x));
    problems.length = 0;
    if (real.length) throw new Error(`${what}: ${real.join('; ')}`);
  };
  const shot = (p, name) => p.screenshot({ path: path.join(OUT, `09d-${name}.png`) }).catch(() => {});
  const j = (x) => JSON.stringify(x).slice(0, 1400);
  const ss = (p) => p.evaluate(() => window.__slNext.siteSignals());
  const site = (p) => p.evaluate(() => window.__slNext.site());
  const until = (p, fn, arg, what) => p.waitForFunction(fn, arg, { timeout: T(30) }).catch(async () => {
    throw new Error(`${what}: ${j(await ss(p).catch(() => null))}`);
  });
  const drawn = (p) => until(p, () => {
    const s = window.__slNext.site?.();
    return !!s && s.up && !s.reading && s.groups.length > 0 && s.frames.length > 1 && !/-|loading/.test(s.frames.replace(/^-/, ''));
  }, null, 'the site was not drawn');
  // the drafts the server holds for the site
  const drafts = (p) => p.evaluate(async (a) => {
    const r = await fetch(`${a}/api/design/drafts`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ url: window.__SL_PAGE_URL }) });
    return (await r.json()).drafts || [];
  }, MINE);
  const inHost = (p, sel) => p.locator(`#stardust-host ${sel}`);
  const must = (ok, what) => {
    if (!ok) throw new Error(what);
  };
  const press = (loc, what) => loc.click({ timeout: T(8) }).catch((e) => {
    throw new Error(`${what} could not be pressed: ${String(e.message).split('\n').slice(0, 8).join(' / ').slice(0, 600)}`);
  });
  // a key pressed with the cursor in no field
  const key = async (p, k) => {
    await p.evaluate(() => {
      document.getElementById('stardust-host').shadowRoot.activeElement?.blur?.();
      document.activeElement?.blur?.();
    });
    await p.keyboard.press(k);
  };
  // two frames drawn: what a press started has been asked for by then
  const frames = (p) => p.evaluate(() => new Promise((ok) => {
    requestAnimationFrame(() => requestAnimationFrame(ok));
  }));
  // a click made by a script, on a control of the face
  const scripted = (p, sel) => p.evaluate((s) => {
    const b = document.getElementById('stardust-host').shadowRoot.querySelector(s);
    if (!b) throw new Error(`no ${s}`);
    b.click();
  }, sel);
  const on = async (p) => {
    if (!(await ss(p)).on) await key(p, 'd');
    await until(p, () => {
      const s = window.__slNext.siteSignals();
      return !!s && s.on && s.shown && !s.reading;
    }, null, 'the site’s signals did not come');
  };
  const off = async (p) => {
    if ((await ss(p)).on) await key(p, 'd');
    await until(p, () => !window.__slNext.siteSignals().on, null, 'the site’s signals did not leave');
  };
  // the panel open or closed, as asked (the key C; it comes back as it was left after a load)
  const panel = async (p, want) => {
    if ((await ss(p)).shown !== want) await key(p, 'c');
    await until(p, (w) => window.__slNext.siteSignals().shown === w, want, `the panel is not ${want ? 'open' : 'closed'}`);
  };
  const row = (p, id) => inHost(p, `.nx-ss .nx-sg-act[data-id="${id}"]`);
  const count = (list, r) => list.filter((x) => x === r).length;
  const tick = async (p, id, to) => {
    const box = row(p, id).locator('input[type="checkbox"]');
    if ((await box.isChecked()) !== to) await box.click();
    await until(p, ([i, t]) => {
      const s = window.__slNext.siteSignals();
      const r = s.rows.find((x) => x.id === i);
      return !!r && r.tick === t && (!s.rows.some((x) => x.tick) || (s.go === 'on' && !!s.split));
    }, [id, to], `the tick of ${id} did not settle`);
  };

  try {
    const A = await tab();
    let ids = {};

    await step('the site’s signals: D on the site shows them where one stands, the site’s name over “Signals”; nothing suggested is said so; nothing is marked, nothing read by the model', async () => {
      await open(A.p, '/acme/home?sl-system');
      await drawn(A.p);
      let s = await ss(A.p);
      must(!s.on && s.place.marked === 0, `before D: ${j(s)}`);
      const tip = await A.p.evaluate(() => window.__slNext.bar());
      must(!tip.off.includes('used'), `“as it is used” is drawn off on the site: ${j(tip.tips)}`);
      const url0 = A.p.url();
      await key(A.p, 'd');
      await until(A.p, () => {
        const x = window.__slNext.siteSignals();
        return x.on && x.shown && !x.reading;
      }, null, 'D did not show the site’s signals');
      s = await ss(A.p);
      const name = await A.p.evaluate(() => window.__slNext.where().crumbs[0].name);
      must(s.title === name && s.sub === 'Signals', `the panel's head: ${s.title} · ${s.sub} (the site is ${name})`);
      must(s.none === 'Nothing is suggested for this site yet.' && !s.rows.length && !s.sources.length && s.go === null, `with nothing read: ${j(s)}`);
      must(s.lit && s.place.marked === 0 && A.p.url() === url0, `lit ${s.lit}, marked ${s.place.marked}, ${A.p.url()}`);
      must(A.sent['define/actions']?.length === 1 && A.sent['define/actions'][0].site === true, `define/actions: ${j(A.sent['define/actions'])}`);
      must(!A.asked.includes('findings/attachments') && !A.asked.some((r) => /^(reply|variants\/|optel\/issues|design\/draft\/|findings)/.test(r)), `asked: ${A.asked.join(', ')}`);
      must(await A.p.evaluate(() => window.__slNext.signals().on === false && !document.querySelector('[data-nx-sg]')), 'the page’s own signals are on, on the site');
      await shot(A.p, 'site-signals-empty-dark');
      // D again: off, and the panel it had opened closes; the toolbar's place does the same
      await key(A.p, 'd');
      await until(A.p, () => !window.__slNext.siteSignals().on && !window.__slNext.siteSignals().shown, null, 'D again did not close them');
      await press(inHost(A.p, '.nx-bar button[data-n="used"]'), '“as it is used”');
      await until(A.p, () => window.__slNext.siteSignals().on && window.__slNext.siteSignals().lit, null, 'the toolbar’s place did not show them');
      clean(A.problems, 'the site’s signals');
    });

    await step('a file attached on the site goes where a file goes today and is read only on the person’s press, by today’s route with site: true; what it found is listed, each going where it is about', async () => {
      await on(A.p);
      const [fc] = await Promise.all([A.p.waitForEvent('filechooser', { timeout: T(10) }), press(inHost(A.p, '.nx-ss [data-ss="attach"]'), 'Add a file')]);
      await fc.setFiles({ name: 'audit-december.txt', mimeType: 'text/plain', buffer: Buffer.from('An audit of the site, made up for the smoke.\nLinks in the brand red are hard to read.\n') });
      await until(A.p, () => {
        const f = window.__slNext.siteSignals().files;
        return f.length === 1 && !f[0].pending;
      }, null, 'the file was not attached');
      must(A.asked.includes('board/save') && !A.asked.includes('findings/attachments'), `attached: ${A.asked.filter((r) => /board|findings/.test(r)).join(', ')}`);
      const new0 = A.asked.filter((r) => !/^(board\/save|define\/actions|site\/|design\/|identify|track|threads|views|usage|memory|skills|variants$|elements)/.test(r));
      must(!new0.some((r) => /attach|evidence|upload/.test(r)), `the file went somewhere new: ${new0.join(', ')}`);
      // a click made by a script reads nothing
      await scripted(A.p, '.nx-ss [data-ss="readfiles"]');
      await frames(A.p);
      must(!A.asked.includes('findings/attachments'), 'a click made by a script read the file');
      await press(inHost(A.p, '.nx-ss [data-ss="readfiles"]'), 'Read this file');
      await until(A.p, () => {
        const s = window.__slNext.siteSignals();
        return s.rows.length > 0 && !s.reading && !!s.filesSaid;
      }, null, 'the file was not read into suggestions');
      const body = A.sent['findings/attachments'];
      must(body.length === 1 && body[0].site === true && body[0].refs.length === 1 && Object.values(body[0].refsAs).join() === 'evidence', `findings/attachments: ${j(body)}`);
      const s = await ss(A.p);
      must(s.rows.length === 5, `five findings, five suggestions: ${j(s.rows)}`);
      must(/^Read: 5 findings from the file, kept for this site\.$/.test(s.filesSaid) && !s.files.length, `after the read: ${s.filesSaid}, ${j(s.files)}`);
      must(s.sources.length >= 1 && s.sources.some((x) => /5 findings/.test(x)), `the sources: ${j(s.sources)}`);
      const by = (re) => s.rows.find((r) => re.test(r.says));
      ids = { red: by(/brand red/)?.id, hero: by(/hero/)?.id, about: by(/about page/)?.id, title: by(/title/)?.id, buttons: by(/buttons/)?.id };
      must(Object.values(ids).every(Boolean), `the five, by their words: ${j(s.rows.map((r) => r.says))}`);
      const chip = (id) => s.rows.find((r) => r.id === id).chip;
      must(chip(ids.red) === 'Change the design system' && chip(ids.buttons) === 'Change the design system', `the design system's: ${chip(ids.red)}, ${chip(ids.buttons)}`);
      must(chip(ids.hero) === 'Fix the Hero block on every page', `the block's: ${chip(ids.hero)}`);
      must(chip(ids.about) === 'Change the page /acme/about', `the page's: ${chip(ids.about)}`);
      // (a page on another host is no page: the server keeps none, and the finding is the design system's)
      must(chip(ids.title) === 'Change the design system', `a page on another host: ${chip(ids.title)}`);
      must(s.rows.every((r) => /^Audit · audit-december\.txt$/.test(r.from)), `where each comes from: ${j(s.rows.map((r) => r.from))}`);
      must(s.rows.every((r) => !r.tick) && s.go === 'off' && s.place.marked === 0 && /^Tick the ones to do/.test(s.split), `at rest: ${j({ go: s.go, split: s.split, place: s.place })}`);
      must(await A.p.evaluate(() => window.__ssBad === undefined && !document.getElementById('stardust-host').shadowRoot.querySelector('.nx-ss :is(img, script, b:not(.nx-sg-files b), i:not(.dots i))')), 'a word of a file became markup');
      await shot(A.p, 'site-signals-dark');
      clean(A.problems, 'a file on the site');
    });

    await step('what the server says is drawn as text, and a page that is no path of this site is no way: markup, a script, an address, a path that climbs', async () => {
      await off(A.p);
      await A.p.route('**/api/define/actions', async (route) => {
        const r = await route.fetch();
        const body = await r.json();
        const a = body.actions || [];
        if (a[0]) Object.assign(a[0], { does: '<img src=x onerror="window.__ssBad=2">Do <b>this</b>', because: '<script>window.__ssBad=3</script>why', source: { kind: 'audit', label: '<i>file</i>.pdf' }, output: 'changed-page', where: { page: 'javascript:alert(1)' } });
        if (a[1]) Object.assign(a[1], { output: 'changed-page', where: { page: '//other.example/x' } });
        if (a[2]) Object.assign(a[2], { output: 'changed-page', where: { page: '/acme/../../etc' } });
        if (a[3]) Object.assign(a[3], { output: 'changed-page', where: { page: '/acme/products/teapot' } });
        if (body.sources?.[0]) body.sources[0].label = '<b>bold</b> audit';
        await route.fulfill({ response: r, json: body });
      });
      await on(A.p);
      let s = await ss(A.p);
      for (const r of s.rows.slice(0, 4)) await press(row(A.p, r.id).locator('[data-ss="why"]'), 'Why');
      s = await ss(A.p);
      must(s.rows[0].says === '<img src=x onerror="window.__ssBad=2">Do <b>this</b>' && s.rows[0].whys.includes('<script>window.__ssBad=3</script>why') && s.rows[0].from === 'Audit · <i>file</i>.pdf', `the words as text: ${j(s.rows[0])}`);
      must(s.sources[0].startsWith('<b>bold</b> audit'), `a source's name as text: ${j(s.sources)}`);
      const marked = await A.p.evaluate(() => ({ bad: window.__ssBad, nodes: document.getElementById('stardust-host').shadowRoot.querySelectorAll('.nx-ss :is(img, script, b:not(.nx-sg-files b), i:not(.dots i))').length }));
      must(marked.bad === undefined && marked.nodes === 0, `markup was made: ${j(marked)}`);
      for (const r of s.rows.slice(0, 3)) must(r.page === '' && r.whys.includes('It names a page that is no page of this site.'), `a page that is no path of this site is a way: ${j(r)}`);
      must(s.rows[3].page === '/acme/products/teapot', `a page of this site is no way: ${j(s.rows[3])}`);
      // selecting the one that names a page of the site marks the frame of its page type, and nothing else
      await press(row(A.p, s.rows[3].id).locator('.nx-sg-say'), 'the row');
      await until(A.p, () => window.__slNext.siteSignals().place.id, null, 'the page’s type was not marked');
      s = await ss(A.p);
      must(/^ptype:/.test(s.place.id) && s.place.marked === 1 && s.place.words === 'Product', `the mark of a page: ${j(s.place)}`);
      // one whose page is no page marks nothing
      await press(row(A.p, s.rows[0].id).locator('.nx-sg-say'), 'the row');
      await until(A.p, () => !window.__slNext.siteSignals().place.id, null, 'a page that is none kept a mark');
      must((await ss(A.p)).place.marked === 0, 'a mark for a page that is none');
      await A.p.unroute('**/api/define/actions');
      await off(A.p);
      clean(A.problems, 'the words as text');
    });

    await step('a suggested action: selecting it marks its place and nothing else; ticking says where it goes, how far it reaches (pages: the map is whole) and what the press uses', async () => {
      await on(A.p);
      let s = await ss(A.p);
      must(s.place.marked === 0, `marked at rest: ${j(s.place)}`);
      await press(row(A.p, ids.hero).locator('.nx-sg-say'), 'the hero’s row');
      await until(A.p, () => window.__slNext.siteSignals().place.id === 'sblock:hero', null, 'the block’s frame was not marked');
      must((await ss(A.p)).place.marked === 1, 'more than one mark');
      await shot(A.p, 'site-signals-place-block-dark');
      await press(row(A.p, ids.red).locator('.nx-sg-say'), 'the brand red’s row');
      await until(A.p, () => /^fd:colours:/.test(window.__slNext.siteSignals().place.id || ''), null, 'the item of the root’s card was not marked');
      s = await ss(A.p);
      must(s.place.marked === 1 && /brand/i.test(s.place.words), `the item marked: ${j(s.place)}`);
      await shot(A.p, 'site-signals-place-item-dark');
      // (the about page has no page type drawn: nothing is marked; the buttons name no item: nothing either)
      await press(row(A.p, ids.about).locator('.nx-sg-say'), 'the about page’s row');
      await until(A.p, () => !window.__slNext.siteSignals().place.id, null, 'a page of no type kept a mark');
      await press(row(A.p, ids.buttons).locator('.nx-sg-say'), 'the buttons’ row');
      must((await ss(A.p)).place.marked === 0, 'the buttons marked something');
      // the design system's: every page type, and the pages, since the server says the map is whole
      must((await site(A.p)).pages.whole === true, 'the made-up site’s map is not whole');
      await tick(A.p, ids.red, true);
      s = await ss(A.p);
      must(/design system/.test(s.split) && s.go === 'on', `the split: ${s.split}`);
      must(/^Reaches every page type \(2\): 4 pages, once the design system is saved for the developers\.$/.test(s.reach), `the reach: ${s.reach}`);
      must(/one request on the design system: 1 to 3 of the requests you can make to the model in an hour\. The first change starts a draft\.$/.test(s.cost), `the cost: ${s.cost}`);
      await tick(A.p, ids.red, false);
      await tick(A.p, ids.hero, true);
      s = await ss(A.p);
      must(s.reach === 'Reaches 2 page types: 3 pages.' && /^The press sends nothing to the model\. What is ticked is not started here/.test(s.cost), `a block's reach and cost: ${s.reach} / ${s.cost}`);
      await tick(A.p, ids.hero, false);
      await tick(A.p, ids.about, true);
      s = await ss(A.p);
      must(s.reach === 'Reaches /acme/about.', `a page's reach: ${s.reach}`);
      await tick(A.p, ids.about, false);
      must((await ss(A.p)).go === 'off' && !A.asked.includes('define/do'), 'something started');
      clean(A.problems, 'a suggested action');
    });

    await step('“Do these” starts on the person’s own press alone, once: a script’s click starts nothing; the press keeps the four, starts one draft and one request; the block’s and the page’s are not started and say so first', async () => {
      await on(A.p);
      for (const id of [ids.red, ids.buttons, ids.hero, ids.about]) await tick(A.p, id, true);
      let s = await ss(A.p);
      must(s.go === 'on' && /^Reaches every page type \(2\): 4 pages/.test(s.reach) && /The other 2 are not started here/.test(s.cost), `before the press: ${j({ go: s.go, reach: s.reach, cost: s.cost, split: s.split })}`);
      must((await site(A.p)).state === 'found', 'a draft before the press');
      await scripted(A.p, '.nx-ss [data-ss="go"]');
      await frames(A.p);
      must(!A.asked.includes('define/do') && !(await ss(A.p)).doing, 'a click made by a script started it');
      await inHost(A.p, '.nx-ss [data-ss="go"]').dblclick({ timeout: T(8) });
      await until(A.p, () => {
        const x = window.__slNext.siteSignals();
        return !x.doing && !x.sent && x.said.length > 0;
      }, null, 'the press did not end');
      s = await ss(A.p);
      const did = A.sent['define/do'];
      must(did.length === 1 && did[0].site === true && did[0].ticked.map((t) => t.id).sort().join() === [ids.red, ids.buttons, ids.hero, ids.about].sort().join(), `define/do: ${j(did)}`);
      const dr = await drafts(A.p);
      must(dr.length === 1 && A.asks.length === 1, `one draft, one request: ${dr.length} drafts, ${A.asks.length} requests`);
      must(/brand red/i.test(A.asks[0].text) && /buttons/i.test(A.asks[0].text) && !/hero/i.test(A.asks[0].text), `the one request: ${A.asks[0].text}`);
      must((await site(A.p)).state === 'draft', 'no draft was started');
      // the first lines: what was not started, each with its way, then what was sent
      must(s.ways.length === 2 && /^For the Hero block, on every page that uses it\. Not started/.test(s.ways[0].words) && /^For the page \/acme\/about\. Not started/.test(s.ways[1].words), `the ways: ${j(s.ways)}`);
      must(s.ways[1].button === 'Go to /acme/about' && s.ways[0].text.length > 10, `the ways' buttons: ${j(s.ways)}`);
      must(s.first.startsWith('For the Hero block') && s.said.length === 1 && /design system/.test(s.said[0].words) && /for 2 of these/.test(s.said[0].words), `the first lines: ${s.first.slice(0, 200)} / ${j(s.said)}`);
      must(s.rows.every((r) => !r.tick) && s.rows.filter((r) => r.before).length === 4 && s.go === 'off', `after the press: ${j(s.rows.map((r) => [r.tick, r.before]))}`);
      await shot(A.p, 'site-signals-done-dark');
      // the way to the page: gone into, the request in the ask there, unsent
      const text = s.ways[1].text.replace(/^“|”$/g, '');
      await Promise.all([A.p.waitForURL(/\/acme\/about/, { timeout: T(20) }), press(inHost(A.p, '.nx-ss .nx-ss-way:nth-of-type(2) [data-ss="way"]').or(inHost(A.p, '.nx-ss .nx-ss-way [data-ss="way"]').last()), 'Go to /acme/about')]);
      const n0 = A.asked.length;
      await scripts(A.p);
      await until(A.p, (t) => window.__slNext.ask().text === t, text, 'the request is not in the ask of the page');
      await frames(A.p);
      must(!A.asked.slice(n0).some((r) => /^(reply|variants\/make|page\/new|design\/draft\/ask|define\/do)$/.test(r)), `something was sent on arrival: ${A.asked.slice(n0).join(', ')}`);
      // back on the site, after a load: nothing starts, nothing is left to press, the four are "asked for before"
      const d0 = count(A.asked, 'define/do');
      const a0 = A.asks.length;
      await open(A.p, '/acme/home?sl-system');
      await drawn(A.p);
      await on(A.p);
      s = await ss(A.p);
      must(count(A.asked, 'define/do') === d0 && A.asks.length === a0 && (await drafts(A.p)).length === 1, 'something started after the load');
      must(!s.ways.length && !s.said.length && s.rows.filter((r) => r.before).length === 4 && s.rows.every((r) => !r.tick), `after the load: ${j({ ways: s.ways, said: s.said, rows: s.rows.map((r) => [r.tick, r.before]) })}`);
      clean(A.problems, 'Do these');
    });

    await step('an action declined is declined on the server and stays so after a load; a script’s click declines nothing', async () => {
      await on(A.p);
      await scripted(A.p, `.nx-ss .nx-sg-act[data-id="${ids.title}"] [data-ss="drop"]`);
      await frames(A.p);
      must(!A.asked.includes('define/decide'), 'a click made by a script declined it');
      await press(row(A.p, ids.title).locator('[data-ss="drop"]'), 'Not this');
      await until(A.p, (id) => {
        const s = window.__slNext.siteSignals();
        return !s.reading && s.rows.length === 4 && !s.rows.some((r) => r.id === id);
      }, ids.title, 'the declined one stayed');
      const body = A.sent['define/decide'];
      must(body.length === 1 && body[0].site === true && j(body[0].dropped) === j([{ id: ids.title }]) && body[0].chosen === undefined, `define/decide: ${j(body)}`);
      await open(A.p, '/acme/home?sl-system');
      await drawn(A.p);
      await on(A.p);
      const s = await ss(A.p);
      must(s.rows.length === 4 && !s.rows.some((r) => r.id === ids.title) && /^1 declined before: not suggested again\.$/.test(s.declined), `after the load: ${j({ rows: s.rows.length, declined: s.declined })}`);
      clean(A.problems, 'declined');
    });

    await step('an answer that comes after the signals were left starts nothing, and the face says so first', async () => {
      await on(A.p);
      must((await site(A.p)).state === 'found', 'the site by its address is not as found');
      const n0 = count(A.asked, 'design/draft/new');
      const a0 = A.asks.length;
      let let0 = null;
      const held = new Promise((ok) => {
        let0 = ok;
      });
      await A.p.route('**/api/define/do', async (route) => {
        await held;
        await route.continue().catch(() => {});
      });
      await tick(A.p, ids.buttons, true);
      await press(inHost(A.p, '.nx-ss [data-ss="go"]'), 'Do these');
      await until(A.p, () => window.__slNext.siteSignals().doing, null, 'the press was not taken');
      await key(A.p, 'd');
      await until(A.p, () => !window.__slNext.siteSignals().on, null, 'the signals did not leave');
      let0();
      await until(A.p, () => !window.__slNext.siteSignals().doing, null, 'the late answer never came');
      await frames(A.p);
      await A.p.unroute('**/api/define/do');
      must(count(A.asked, 'design/draft/new') === n0 && A.asks.length === a0 && (await site(A.p)).state === 'found', 'a late answer started a draft or a request');
      await on(A.p);
      const s = await ss(A.p);
      must(s.said[0]?.bad && /^Nothing was started: the site’s signals were left before the site answered/.test(s.said[0].words) && s.first.startsWith('Nothing was started'), `what the face says first: ${j(s.said)}`);
      await off(A.p);
      clean(A.problems, 'a late answer');
    });

    await step('In progress on the site: a read that fails says that it failed, with Try again, and never “nothing”; the frames wear their state’s pair and the panel lists the same rows; “nothing is in progress” only on the server’s word', async () => {
      let mode = 'fail';
      const madeUp = { unsaved: [
        { kind: 'change', on: 'page:/acme/home', page: { path: '/acme/home', name: 'Acme' }, title: 'A bolder heading', part: 'Heading', at: '2026-12-22T10:00:00.000Z', thread: 't_one', id: 'p_one' },
        { kind: 'change', on: 'page:/acme/home', page: { path: '/acme/home', name: 'Acme' }, title: 'Quieter cards', part: 'Cards', at: '2026-12-22T10:01:00.000Z', thread: 't_two', id: 'p_two' },
        { kind: 'variant', on: 'variant:/acme/home-a', page: { path: '/acme/home', name: 'Acme' }, title: 'For regulars', at: '2026-12-22T10:02:00.000Z' },
        { kind: 'look', on: 'look:hero:tall', page: { path: '/acme/home', name: 'Acme' }, title: 'tall <b>look</b>', at: '2026-12-22T10:03:00.000Z' }],
      saved: [{ kind: 'change', on: 'page:/acme/products/kettle', page: { path: '/acme/products/kettle', name: 'The kettle' }, title: 'A version', at: '2026-12-22T09:00:00.000Z', where: 'a version', version: 'v_one', ids: [] }] };
      await A.p.route('**/api/site/progress', async (route) => {
        if (mode === 'fail') await route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: 'The store is away' }) });
        else if (mode === 'made') await route.fulfill({ contentType: 'application/json', body: JSON.stringify(madeUp) });
        else if (mode === 'none') await route.fulfill({ contentType: 'application/json', body: JSON.stringify({ unsaved: [], saved: [] }) });
        else await route.continue();
      });
      await panel(A.p, true);
      await until(A.p, () => window.__slNext.siteSignals().progress.where, null, 'the switch has no place on the site');
      let s = await ss(A.p);
      must(!s.progress.on && !s.progress.listed && Object.keys(s.progress.marks).length === 0, `before the switch: ${j(s.progress)}`);
      await press(inHost(A.p, s.progress.where === 'head' ? '.nx-ss-sw [data-nx-prog="1"]' : 'never'), 'In progress');
      await until(A.p, () => window.__slNext.siteSignals().progress.failed, null, 'the failed read was not said');
      s = await ss(A.p);
      must(s.progress.on && s.progress.listed && /^What is in progress could not be read: /.test(s.progress.text) && s.progress.again === 'Try again', `a failed read: ${j(s.progress)}`);
      must(!/Nothing is in progress|Nothing was saved|everything/i.test(s.progress.text) && s.progress.count === null && Object.keys(s.progress.marks).length === 0, `a failed read says nothing is in progress: ${s.progress.text}`);
      const name = await A.p.evaluate(() => window.__slNext.where().crumbs[0].name);
      must(s.title === name, `the panel's title with In progress on: ${s.title}`);
      mode = 'made';
      await press(inHost(A.p, '.nx-ss-prog [data-ssp="again"]'), 'Try again');
      await until(A.p, () => window.__slNext.siteSignals().progress.answered, null, 'Try again read nothing');
      s = await ss(A.p);
      const un = s.progress.unsaved;
      must(un.length === 2 && un[0].name === 'Acme' && un[0].count === '2 changes, 1 draft' && un[0].line === 'Heading, Cards, For regulars' && un[0].node === 'ptype:/acme/home', `a page's row: ${j(un)}`);
      must(un[1].name === 'Hero' && un[1].count === 'a look' && un[1].node === 'sblock:hero', `a look's row: ${j(un[1])}`);
      must(s.progress.saved.length === 1 && s.progress.saved[0].name === 'The kettle' && /^saved /.test(s.progress.saved[0].count) && s.progress.saved[0].node === 'ptype:/acme/products/kettle', `what was saved: ${j(s.progress.saved)}`);
      must(s.progress.count === 2 && j(s.progress.marks) === j({ 'ptype:/acme/products/kettle': 'saved', 'ptype:/acme/home': 'unsaved', 'sblock:hero': 'unsaved' }), `the frames' marks: ${j(s.progress.marks)}`);
      must(!(await A.p.evaluate(() => document.getElementById('stardust-host').shadowRoot.querySelector('.nx-ss-prog b:not(.x), .nx-ss-prog img'))), 'a title became markup in the list');
      await shot(A.p, 'in-progress-dark');
      // a row pressed selects its frame
      await press(inHost(A.p, '.nx-ss-prog [data-row="u1"]'), 'the look’s row');
      await until(A.p, () => window.__slNext.board().sel === 'sblock:hero', null, 'the row did not select its frame');
      mode = 'none';
      await press(inHost(A.p, '.nx-ss-prog [data-ssp="again"]'), 'Read again');
      await until(A.p, () => /Nothing is in progress/.test(window.__slNext.siteSignals().progress.text), null, 'the server’s “nothing” was not said');
      s = await ss(A.p);
      must(/Nothing is in progress: everything Stardust knows of on this site is saved\./.test(s.progress.text) && s.progress.count === 0 && Object.keys(s.progress.marks).length === 0, `nothing in progress: ${j(s.progress)}`);
      // the server's own answer: the draft the press started is not saved yet
      mode = 'real';
      await press(inHost(A.p, '.nx-ss-prog [data-ssp="again"]'), 'Read again');
      await until(A.p, () => window.__slNext.siteSignals().progress.unsaved.some((x) => /draft of the design system/.test(x.count)), null, 'the draft is not listed as not saved');
      await press(inHost(A.p, '.nx-ss-sw [data-nx-prog="0"]'), 'Everything');
      await until(A.p, () => !window.__slNext.siteSignals().progress.listed, null, 'the list stayed');
      must(Object.keys((await ss(A.p)).progress.marks).length === 0, 'the marks stayed');
      await A.p.unroute('**/api/site/progress');
      await panel(A.p, false);
      // (the read this step made fail is the one problem the page may say)
      for (let i = A.problems.length - 1; i >= 0; i -= 1) {
        if (/API 500 on site\/progress/.test(A.problems[i])) A.problems.splice(i, 1);
      }
      clean(A.problems, 'In progress');
    });

    await step('on the light ground: the signals and the work in progress read', async () => {
      const L = await tab({ theme: 'light' });
      await open(L.p, '/acme/home?sl-system');
      await drawn(L.p);
      await on(L.p);
      // (another window is another browser: what a file said is kept for the person who attached it, so it is read here again)
      let s = await ss(L.p);
      must(!s.rows.length && s.none === 'Nothing is suggested for this site yet.', `another browser has the first one's suggestions: ${j(s.rows)}`);
      const [fc] = await Promise.all([L.p.waitForEvent('filechooser', { timeout: T(10) }), press(inHost(L.p, '.nx-ss [data-ss="attach"]'), 'Add a file')]);
      await fc.setFiles({ name: 'audit-december.txt', mimeType: 'text/plain', buffer: Buffer.from('An audit of the site, made up for the smoke.\n') });
      await until(L.p, () => window.__slNext.siteSignals().files.some((f) => !f.pending), null, 'the file was not attached');
      await shot(L.p, 'site-signals-file-light');
      await press(inHost(L.p, '.nx-ss [data-ss="readfiles"]'), 'Read this file');
      await until(L.p, () => window.__slNext.siteSignals().rows.length === 5 && !window.__slNext.siteSignals().reading, null, 'the file was not read');
      s = await ss(L.p);
      const hero = s.rows.find((r) => /hero/.test(r.says)).id;
      await press(row(L.p, hero).locator('.nx-sg-say'), 'the hero’s row');
      await tick(L.p, hero, true);
      await shot(L.p, 'site-signals-light');
      await tick(L.p, hero, false);
      await off(L.p);
      await panel(L.p, true);
      await until(L.p, () => window.__slNext.siteSignals().progress.where === 'head', null, 'the switch has no place');
      await press(inHost(L.p, '.nx-ss-sw [data-nx-prog="1"]'), 'In progress');
      await until(L.p, () => window.__slNext.siteSignals().progress.answered, null, 'the work in progress was not read');
      s = await ss(L.p);
      must(s.progress.listed && s.sub === 'In progress', `the list on the light ground: ${j(s.progress)}`);
      await shot(L.p, 'in-progress-light');
      await press(inHost(L.p, '.nx-ss-sw [data-nx-prog="0"]'), 'Everything');
      clean(L.problems, 'the light ground');
    });

    await step('with the switch off, and on a phone with the switch on, nothing of this piece: no face, no hook, no request for the site’s signals', async () => {
      for (const o of [{ ui: null }, { ui: 'next', width: 480, height: 800 }]) {
        const B = await tab(o);
        await open(B.p, '/acme/home');
        await B.p.waitForFunction(() => window.__stardustLive?.ready === true, null, { timeout: T(30) });
        await frames(B.p);
        const seen = await B.p.evaluate(() => {
          const r = document.getElementById('stardust-host').shadowRoot;
          return { ui: window.__stardustLive.ui, hook: typeof window.__slNext, face: r.querySelectorAll('.nx-ss, .nx-ss-prog, .nx-ss-sw').length, marks: document.querySelectorAll('.nx-ss-place').length, hand: sessionStorage.getItem('sl:nx-ss-hand') };
        });
        must(seen.ui === 'now' && seen.hook === 'undefined' && seen.face === 0 && seen.marks === 0 && seen.hand === null, `with ${j(o)}: ${j(seen)}`);
        const site1 = Object.entries(B.sent).filter(([, list]) => list.some((b) => b && b.site === true)).map(([r]) => r);
        must(!site1.length && !B.asked.includes('site/progress') && !B.asked.includes('define/decide'), `with ${j(o)} the site's signals were asked for: ${site1.join(', ')} ${B.asked.filter((r) => /progress|decide/.test(r)).join(', ')}`);
        clean(B.problems, 'the switch off');
      }
    });
  } finally {
    for (const c of made) await c.close().catch(() => {});
    await api.stop();
  }
}
