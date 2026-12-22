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
// The page at another width (docs/NEXT.md, "The pieces": width). At full size the page is shown at a phone's or a tablet's width as
// a still of the page as it stands, with its changes, in a frame that wide on a ground that covers the page. Nothing in it can be
// pointed at, its scripts do not run, it is made again when a change lands, and Escape leaves it before anything else closes.
// Until the toolbar has its Width place the view is started from window.__slNext.width (show(w) is nxWidth(w); menu() is the
// place pressed). The changes are made-up ones put on the page the way every change is (window.__stardustLive.applyPatch), on
// parts the smoke's fake model never touches, so the steps hold on a page that already has comments.
const STYLE = { id: 'smoke_width_style', ops: [{ op: 'style', css: '.features h2 { letter-spacing: 3px; }' }] };
const LATER = { id: 'smoke_width_later', ops: [{ op: 'style', css: '.pricing h2 { letter-spacing: 5px; }' }] };
const ADDED = { id: 'smoke_width_added', ops: [{ op: 'insert', parent: '.pricing', position: 'beforeend', html: '<p class="smoke-width-added">Added while the view shows</p>' }] };

export default async function width({ page, $, step, open, ask, threads, API, T }) {
  // what the view is, read in one go: the hook, the layer, the frame that shows and the page drawn in it
  const view = () => page.evaluate(() => {
    const r = document.getElementById('stardust-host').shadowRoot;
    const el = r.querySelector('.nx-width');
    const fr = el ? el.querySelector('.nx-width-box iframe:not(.nx-next)') : null;
    let d = null;
    try { d = fr ? fr.contentDocument : null; } catch { d = null; }
    const drawn = !!d && d.readyState === 'complete' && !!d.body && d.body.children.length > 0;
    const cs = (q, k) => { const x = drawn ? d.querySelector(q) : null; return x ? d.defaultView.getComputedStyle(x)[k] : null; };
    const box = fr ? fr.getBoundingClientRect() : null;
    const name = el ? el.querySelector('.nx-width-name') : null;
    return {
      hook: window.__slNext.width(),
      layer: !!el,
      drawn,
      frames: el ? el.querySelectorAll('iframe').length : 0,
      x: box ? Math.round(box.left) : 0,
      y: box ? Math.round(box.top) : 0,
      w: box ? Math.round(box.width) : 0,
      h: box ? Math.round(box.height) : 0,
      name: name ? [...name.children].filter((x) => x.localName !== 'svg').map((x) => x.textContent) : [],
      tip: name ? name.dataset.tip || '' : '',
      label: el ? el.getAttribute('aria-label') : '',
      sandbox: fr ? fr.getAttribute('sandbox') : null,
      inert: fr ? fr.inert : null,
      cols: (cs('.hero', 'gridTemplateColumns') || '').split(' ').filter(Boolean).length,
      nav: cs('header nav', 'display'),
      h2: cs('.features h2', 'letterSpacing'),
      later: cs('.pricing h2', 'letterSpacing'),
      tall: drawn ? Math.round(d.querySelector('.pricing').getBoundingClientRect().height) : 0,
      menuOpen: drawn ? d.querySelector('header nav').getAttribute('aria-expanded') : null,
      mark: drawn ? d.documentElement.getAttribute('data-smoke-theme') : null,
      added: drawn ? d.querySelectorAll('.smoke-width-added').length : -1,
      scripts: drawn ? d.querySelectorAll('script, noscript, iframe').length : -1,
      ours: drawn ? d.querySelectorAll('#stardust-host, [data-sl-chrome]').length + [...d.documentElement.classList, ...d.body.classList].filter((c) => /^sl-/.test(c)).length : -1,
      base: drawn ? d.baseURI : '',
      pageH: drawn ? d.documentElement.scrollHeight : 0,
      room: el ? el.scrollHeight - el.clientHeight : 0,
      scrolled: el ? Math.round(el.scrollTop) : 0,
      ground: el ? getComputedStyle(el).backgroundColor : '',
      visible: window.__stardustLive.state.visible,
      menu: !!r.querySelector('.menu'),
    };
  });
  // the view once it holds: asked for until it does, and what was read last said when it never does
  const until = async (ok, what, ms = T(10)) => {
    const t0 = Date.now();
    let v = await view();
    while (!ok(v)) {
      if (Date.now() - t0 > ms) throw new Error(`${what}: ${JSON.stringify(v)}`);
      await page.waitForTimeout(100);
      v = await view();
    }
    return v;
  };
  const show = (w) => page.evaluate((x) => window.__slNext.width.show(x), w);
  const patch = (p) => page.evaluate((x) => window.__stardustLive.applyPatch(x), p);
  const unpatch = (p) => page.evaluate((id) => window.__stardustLive.removePatch(id), p.id);
  const rest = async () => {
    await open(page, `${API}/demo`);
    await $('.bar').waitFor({ state: 'attached', timeout: T(15) });
    // (a card kept open across the load closes first; Escape with nothing open would close Stardust)
    for (let i = 0; i < 3 && (await ask()).at !== 'bar'; i += 1) {
      await page.keyboard.press('Escape');
      await page.waitForTimeout(300);
    }
    // Point is on, as when Stardust opens (V switches it in both toolbars)
    if (!(await page.evaluate(() => window.__stardustLive.state.select))) {
      await page.mouse.move(720, 40);
      await page.keyboard.press('v');
      await page.waitForFunction(() => window.__stardustLive.state.select === true, null, { timeout: T(5) });
    }
    await page.mouse.move(720, 40);
  };

  await step("a phone's width: a still of the page with its changes, that takes no pointer", async () => {
    await rest();
    const hook = await page.evaluate(() => typeof window.__slNext?.width);
    if (hook !== 'function') throw new Error(`window.__slNext.width is ${hook}`);
    let v = await view();
    if (v.hook.w !== null || v.hook.name !== '' || v.hook.line !== '' || v.hook.why !== '' || v.layer) throw new Error(`at rest: ${JSON.stringify(v)}`);
    // a word that is no width: nothing shows
    if ((await show('wide')) !== false || (await view()).layer) throw new Error('a word that is no width showed something');
    // the page made harder for a still: a part taller than one screen by its own rule, a header's menu as a site's script leaves it
    // open at a desktop's width, words for a browser that runs no script, a mark of the page's own on its html element
    await page.addStyleTag({ content: '.pricing { min-height: 120vh; }' });
    await page.evaluate(() => {
      document.querySelector('header nav').setAttribute('aria-expanded', 'true');
      document.documentElement.setAttribute('data-smoke-theme', 'paper');
      const ns = document.createElement('noscript');
      ns.textContent = '<p>This page needs scripts.</p>';
      document.body.prepend(ns);
    });
    // one change that is on, then the phone's width
    await patch(STYLE);
    const n0 = await threads();
    if ((await show('phone')) !== true) throw new Error("nxWidth('phone') did not say true");
    v = await until((x) => x.drawn && x.w === 390 && x.h > 844, "the page at a phone's width");
    // the hook, the frame's name with what it is, and the toolbar's line
    if (v.hook.w !== 390 || v.hook.name !== 'Phone · 390 px wide' || v.hook.line !== 'Phone · 390 wide') throw new Error(`the hook says ${JSON.stringify(v.hook)}`);
    if (v.name.join(' · ') !== 'Phone · 390 px wide' || v.tip !== 'A picture of the page at this width: scripts do not run in it' || !/^Phone · 390 px wide: /.test(v.label)) throw new Error(`the frame is named ${JSON.stringify([v.name, v.tip, v.label])}`);
    // the page laid out again at that width by its own styles (one column, no menu in the header), with the change that is on
    if (v.cols !== 1 || v.nav !== 'none' || v.h2 !== '3px') throw new Error(`the page in the frame: ${JSON.stringify({ cols: v.cols, nav: v.nav, h2: v.h2 })}`);
    // what the page wrote on its html element is kept; a menu that a script opens at a desktop's width is closed at this one
    if (v.mark !== 'paper' || v.menuOpen !== 'false' || (await page.evaluate(() => document.querySelector('header nav').getAttribute('aria-expanded'))) !== 'true') throw new Error(`the page's own marks: ${JSON.stringify({ mark: v.mark, menuOpen: v.menuOpen })}`);
    // a picture: no script in it and none can run, nothing of Stardust's, its addresses the page's
    if (v.scripts !== 0 || v.ours !== 0 || v.sandbox !== 'allow-same-origin' || v.inert !== true || v.base !== `${API}/demo`) throw new Error(`the still: ${JSON.stringify({ scripts: v.scripts, ours: v.ours, sandbox: v.sandbox, inert: v.inert, base: v.base })}`);
    // one frame, as tall as the page at that width, in the middle of the window; the ground covers the page and scrolls; at the
    // page's top the view starts at its top
    const vw = await page.evaluate(() => innerWidth);
    if (v.frames !== 1 || Math.abs(v.h - v.pageH) > 2 || Math.abs(v.x + v.w / 2 - vw / 2) > 12 || v.room < 200 || v.scrolled !== 0 || v.ground !== 'rgb(229, 231, 238)') throw new Error(`the frame and its ground: ${JSON.stringify({ frames: v.frames, h: v.h, pageH: v.pageH, x: v.x, room: v.room, scrolled: v.scrolled, ground: v.ground })}`);
    // a part 1.2 screens tall is 1.2 of a phone's screen (844 px), and stays so while the frame is measured again: the frame is
    // as tall as the page, and the page does not grow with it
    await page.waitForTimeout(1200);
    const held = await view();
    if (Math.abs(held.tall - 1013) > 2 || held.h !== v.h || Math.abs(held.h - held.pageH) > 2) throw new Error(`a part 1.2 screens tall: ${JSON.stringify({ tall: held.tall, h: held.h, was: v.h, pageH: held.pageH })}`);
    // nothing in it can be pointed at: the pointer over the heading names no part, a click chooses none and follows no link
    await page.mouse.move(v.x + 120, v.y + 140, { steps: 4 });
    await page.waitForTimeout(400);
    const over = await page.evaluate(() => { const r = document.getElementById('stardust-host').shadowRoot; const hl = r.querySelector('.hl'); return { path: r.querySelectorAll('.xchip').length, hl: getComputedStyle(hl).display }; });
    if (over.path || over.hl !== 'none') throw new Error(`the pointer over the frame named a part: ${JSON.stringify(over)}`);
    const link = await page.evaluate(() => { const fr = document.getElementById('stardust-host').shadowRoot.querySelector('.nx-width-box iframe'); const a = fr.contentDocument.querySelector('a.button').getBoundingClientRect(); const f = fr.getBoundingClientRect(); return { x: f.left + a.left + a.width / 2, y: f.top + a.top + a.height / 2 }; });
    await page.mouse.click(v.x + 120, v.y + 140);
    await page.mouse.click(link.x, link.y);
    await page.waitForTimeout(400);
    const after = await page.evaluate(() => { const r = document.getElementById('stardust-host').shadowRoot; return { ask: window.__slNext.ask().at, parts: r.querySelectorAll('.xchip, .xr > .xsel, .xr > .xbox').length, hash: location.hash, inner: r.querySelector('.nx-width-box iframe').contentWindow.location.href }; });
    if (after.ask !== 'bar' || after.parts || after.hash || after.inner !== 'about:srcdoc' || (await threads()) !== n0) throw new Error(`a click in the frame did something: ${JSON.stringify(after)}`);
    // asked again for the width that shows: the same frame stays
    if ((await show(390)) !== true || (await view()).frames !== 1) throw new Error('the width that shows, asked again, drew another frame');
  });

  await step("a change that lands while it shows; a tablet's width", async () => {
    let v = await until((x) => x.drawn && x.w === 390, 'the view of the step before');
    // a change of styles lands: the still is made again and holds it; the one before stays until then, and one frame is left
    await patch(LATER);
    v = await until((x) => x.drawn && x.later === '5px' && x.frames === 1, 'a change of styles landed and the still does not hold it');
    if (v.h2 !== '3px') throw new Error(`the still made again lost the first change: ${JSON.stringify(v.h2)}`);
    // a change of the page's own parts lands
    await patch(ADDED);
    await until((x) => x.drawn && x.added === 1 && x.frames === 1, "a change of the page's parts landed and the still does not hold it");
    // both are taken off again: the still follows
    await unpatch(LATER);
    await unpatch(ADDED);
    v = await until((x) => x.drawn && x.added === 0 && x.later !== '5px' && x.frames === 1, 'two changes were taken off and the still still holds them');
    if (v.h2 !== '3px' || v.hook.w !== 390) throw new Error(`after the changes: ${JSON.stringify(v)}`);
    // a tablet's width, by its word: wider than the page's own turn to one column
    if ((await page.evaluate(() => window.__slNext.width.show('tablet'))) !== true) throw new Error("nxWidth('tablet') did not say true");
    v = await until((x) => x.drawn && x.w === 768 && x.frames === 1, "the page at a tablet's width");
    if (v.hook.w !== 768 || v.hook.name !== 'Tablet · 768 px wide' || v.hook.line !== 'Tablet · 768 wide' || v.name.join(' · ') !== 'Tablet · 768 px wide') throw new Error(`the tablet's names: ${JSON.stringify([v.hook, v.name])}`);
    if (v.cols !== 2 || v.nav === 'none' || v.h2 !== '3px') throw new Error(`the page at a tablet's width: ${JSON.stringify({ cols: v.cols, nav: v.nav, h2: v.h2 })}`);
    // 'desktop' leaves it: the page is as wide as the window again, and Stardust is as it was
    if ((await show('desktop')) !== true) throw new Error("nxWidth('desktop') did not say true");
    v = await view();
    if (v.layer || v.hook.w !== null || v.hook.line !== '' || !v.visible || (await ask()).at !== 'bar') throw new Error(`after 'desktop': ${JSON.stringify(v)}`);
  });

  await step('its menu; Escape leaves it and Stardust stays open; hidden, it is left', async () => {
    const rows = () => page.evaluate(() => [...document.getElementById('stardust-host').shadowRoot.querySelectorAll('.menu [data-w]')].map((b) => ({ w: b.dataset.w, words: [...b.childNodes].map((n) => n.textContent).join(' · '), on: b.classList.contains('on') })));
    const menu = () => page.evaluate(() => window.__slNext.width.menu());
    // the place pressed: three rows, the one that shows ticked
    await menu();
    let r = await rows();
    if (r.map((x) => x.words).join(' | ') !== 'As wide as the window | Tablet · 768 px wide | Phone · 390 px wide' || r.map((x) => x.on).join() !== 'true,false,false') throw new Error(`the menu at rest: ${JSON.stringify(r)}`);
    await $('.menu [data-w="390"]').click();
    let v = await until((x) => x.drawn && x.w === 390 && !x.menu, 'the menu\'s "Phone"');
    // pressed again while a width shows: that row is ticked; Escape closes the menu first, and the view stays
    await menu();
    r = await rows();
    if (r.map((x) => x.on).join() !== 'false,false,true') throw new Error(`the menu while the phone's width shows: ${JSON.stringify(r)}`);
    await page.keyboard.press('Escape');
    v = await until((x) => !x.menu, 'Escape did not close the menu');
    if (v.hook.w !== 390 || !v.layer || !v.visible) throw new Error(`Escape with the menu open: ${JSON.stringify(v.hook)}`);
    // Escape again leaves the view: the frame is gone and Stardust is still open
    await page.keyboard.press('Escape');
    v = await view();
    if (v.layer || v.hook.w !== null || !v.visible || (await ask()).at !== 'bar') throw new Error(`Escape with the view showing: ${JSON.stringify(v)}`);
    // the view opens where the person is on the page: with the page scrolled to its prices, a part that was in the window's
    // upper half is as far from the window's top in the view as it was on the page (at the page's top the view starts at its top)
    const tops = (inView) => page.evaluate((v) => {
      const fr = v ? document.getElementById('stardust-host').shadowRoot.querySelector('.nx-width-box iframe:not(.nx-next)') : null;
      const d = fr ? fr.contentDocument : document;
      const dy = fr ? fr.getBoundingClientRect().top : 0;
      return [...d.querySelectorAll('main h2, main h3, main li, main p, main a')].map((x) => Math.round(x.getBoundingClientRect().top + dy));
    }, inView);
    await page.evaluate(() => window.scrollTo(0, document.querySelector('.pricing h2').getBoundingClientRect().top + scrollY - 260));
    const was = await tops(false);
    await show('phone');
    v = await until((x) => x.drawn && x.w === 390 && x.scrolled > 0, 'the view with the page scrolled to its prices');
    const is = await tops(true);
    const kept = was.map((t, i) => (t > 100 && t < 450 && Math.abs(is[i] - t) <= 2 ? i : -1)).filter((i) => i >= 0);
    if (was.length !== is.length || !kept.length) throw new Error(`no part kept its place: ${JSON.stringify({ was, is, scrolled: v.scrolled })}`);
    await show(null);
    await page.evaluate(() => window.scrollTo(0, 0));
    // "As wide as the window" leaves it too
    await menu();
    await $('.menu [data-w="768"]').click();
    await until((x) => x.drawn && x.w === 768, 'the menu\'s "Tablet"');
    await menu();
    await $('.menu [data-w="0"]').click();
    v = await view();
    if (v.layer || v.hook.w !== null || !v.visible) throw new Error(`"As wide as the window": ${JSON.stringify(v)}`);
    // Stardust hidden while it shows: it is left, and is not there when Stardust comes back
    await show('phone');
    await until((x) => x.drawn && x.w === 390, 'the view before Stardust is hidden');
    await page.evaluate(() => window.__stardustLive.toggle());
    v = await view();
    if (v.layer || v.hook.w !== null || v.visible) throw new Error(`Stardust hidden: ${JSON.stringify(v)}`);
    if ((await show('phone')) !== false || (await view()).layer) throw new Error('the view showed while Stardust is hidden');
    await page.evaluate(() => window.__stardustLive.toggle());
    v = await view();
    if (v.layer || v.hook.w !== null || !v.visible) throw new Error(`Stardust back: ${JSON.stringify(v)}`);
    await unpatch(STYLE);
  });

  await step('not on a board', async () => {
    await open(page, `${API}/blocks?sl-component=teaser`);
    await page.locator('.sl-cv-nav').waitFor({ timeout: T(15) });
    const got = await page.evaluate(() => ({ shown: window.__slNext.width.show('phone'), hook: window.__slNext.width(), layer: !!document.getElementById('stardust-host').shadowRoot.querySelector('.nx-width') }));
    if (got.shown !== false || got.layer || got.hook.w !== null || got.hook.why !== "On a board, a frame's own tool shows it on a phone") throw new Error(`on a board: ${JSON.stringify(got)}`);
    // its menu does not open there either
    await page.evaluate(() => window.__slNext.width.menu());
    if (await $('.menu [data-w]').count()) throw new Error("the width's menu opened on a board");
  });
}
