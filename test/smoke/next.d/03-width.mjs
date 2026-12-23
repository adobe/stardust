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
// pointed at, no script of the site runs for it (in the frame or, while the copy is made, in the page), it does not wait for a
// picture that does not come, it is made again when a change lands, and Escape leaves it before anything else closes.
// Until the toolbar has its Width place the view is started from window.__slNext.width (show(w) is nxWidth(w); menu() is the
// place pressed). The changes are made-up ones put on the page the way every change is (window.__stardustLive.applyPatch), on
// parts the smoke's fake model never touches, so the steps hold on a page that already has comments.
const STYLE = { id: 'smoke_width_style', ops: [{ op: 'style', css: '.features h2 { letter-spacing: 3px; }' }] };
const LATER = { id: 'smoke_width_later', ops: [{ op: 'style', css: '.pricing h2 { letter-spacing: 5px; }' }] };
const ADDED = { id: 'smoke_width_added', ops: [{ op: 'insert', parent: '.pricing', position: 'beforeend', html: '<p class="smoke-width-added">Added while the view shows</p>' }] };

// a picture that loads (1 px), for a page that counts its loads
const DOT = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==';

export default async function width({ page, $, step, open, ask, focused, threads, API, T }) {
  // what the view is, read in one go: the hook, the layer, the frame that shows and the page drawn in it
  const view = () => page.evaluate(() => {
    const r = document.getElementById('stardust-host').shadowRoot;
    const el = r.querySelector('.nx-width');
    const fr = el ? el.querySelector('.nx-width-box iframe:not(.nx-next)') : null;
    let d = null;
    try { d = fr ? fr.contentDocument : null; } catch { d = null; }
    const hook = window.__slNext.width();
    // (parsed: the still's own document is there, whole, and the view has brought its frame up to it; drawn: its pictures have
    // come too. Whole: the parser has ended, which is what the view itself waits for before it measures (nxWidthSettle). On a
    // busy machine the parser gives way in the middle of a document, and a body read there has its first parts and not yet
    // the ones after them: a read of .pricing taken in that moment found nothing. Brought up: the hook's height, which is 0
    // from the moment a width comes until the view has measured its first still)
    const whole = !!d && d.URL === 'about:srcdoc' && d.readyState !== 'loading' && !!d.body && d.body.children.length > 0;
    const parsed = whole && hook.h > 0;
    const drawn = parsed && d.readyState === 'complete';
    const cs = (q, k) => { const x = parsed ? d.querySelector(q) : null; return x ? d.defaultView.getComputedStyle(x)[k] : null; };
    const film = parsed ? d.querySelector('video') : null;
    const box = fr ? fr.getBoundingClientRect() : null;
    const name = el ? el.querySelector('.nx-width-name') : null;
    return {
      hook,
      layer: !!el,
      parsed,
      drawn,
      focus: !!el && r.activeElement === el,
      pageY: Math.round(scrollY),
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
      tall: parsed ? Math.round(d.querySelector('.pricing').getBoundingClientRect().height) : 0,
      menuOpen: parsed ? d.querySelector('header nav').getAttribute('aria-expanded') : null,
      mark: parsed ? d.documentElement.getAttribute('data-smoke-theme') : null,
      added: parsed ? d.querySelectorAll('.smoke-width-added').length : -1,
      scripts: parsed ? d.querySelectorAll('script, noscript, iframe').length : -1,
      extras: parsed ? d.querySelectorAll('object, embed, link:not([rel~="stylesheet"])').length : -1,
      film: film ? `${film.getAttribute('preload')}${film.hasAttribute('autoplay') ? ' autoplay' : ''}` : null,
      filled: [cs('.features p', 'letterSpacing'), cs('.plan .price', 'letterSpacing')].join(),
      ours: parsed ? d.querySelectorAll('#stardust-host, [data-sl-chrome]').length + [...d.documentElement.classList, ...d.body.classList].filter((c) => /^sl-/.test(c)).length : -1,
      base: parsed ? d.baseURI : '',
      pageH: parsed ? d.documentElement.scrollHeight : 0,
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
  // a picture that never comes: its requests are held here until let go (then they fail), in the page and in the still alike
  const held = [];
  const hold = (route) => { held.push(route); };
  const never = async (on) => {
    if (on) {
      await page.route('**/smoke-width-never.png', hold);
      await page.evaluate(() => { const i = document.createElement('img'); i.className = 'smoke-width-never'; i.alt = ''; i.src = '/smoke-width-never.png'; document.querySelector('.features').append(i); });
      return;
    }
    await page.evaluate(() => document.querySelectorAll('.smoke-width-never').forEach((x) => x.remove()));
    await page.unroute('**/smoke-width-never.png', hold);
    for (const r of held.splice(0)) await r.abort().catch(() => {});
  };
  // what the page and the still ask the site for, of the made-up things below (by the word after "smoke-width-")
  const asked = [];
  const onAsk = (rq) => { const m = /smoke-width-([a-z]+)\./.exec(rq.url()); if (m) asked.push(m[1]); };
  const count = (...names) => asked.filter((n) => names.includes(n)).length;
  const counted = () => page.evaluate(() => `${window.__smokeWidthLoads || 0} and ${window.__smokeWidthErrors || 0}`);
  let before = 0;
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
    // a word that is no width: nothing shows, and there are words for why
    const why = await page.evaluate(() => [window.__slNext.width.why('wide'), window.__slNext.width.why('phone'), window.__slNext.width.why(null)]);
    if ((await show('wide')) !== false || (await view()).layer || why.join('|') !== 'Stardust shows a page as wide as the window, on a tablet or on a phone||') throw new Error(`a word that is no width: ${JSON.stringify(why)}`);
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
    // two style elements a script fills rule by rule (they have no text), one in the head and one in the body
    await page.evaluate(() => {
      const a = document.createElement('style');
      document.head.append(a);
      a.sheet.insertRule('.features p { letter-spacing: 2px; }');
      const b = document.createElement('style');
      document.querySelector('.pricing').append(b);
      b.sheet.insertRule('.plan .price { letter-spacing: 1px; }');
    });
    // a picture that counts its loads and one that counts its failures, as a site's own script would; and what a still has no use
    // for and would only ask the site for again: an object, an embed, a link that is no stylesheet, a film that starts by itself
    page.on('request', onAsk);
    await page.evaluate((dot) => {
      const box = document.createElement('div');
      box.className = 'smoke-width-extras';
      box.innerHTML = `<img alt="" src="${dot}" onload="window.__smokeWidthLoads = (window.__smokeWidthLoads || 0) + 1"><img alt="" src="/smoke-width-missing.png" onerror="window.__smokeWidthErrors = (window.__smokeWidthErrors || 0) + 1"><object data="/smoke-width-object.png" type="image/png"></object><embed src="/smoke-width-embed.png" type="image/png"><link rel="preload" as="image" href="/smoke-width-preload.png"><video src="/smoke-width-video.mp4" autoplay muted></video>`;
      document.querySelector('.features').append(box);
    }, DOT);
    await page.waitForFunction(() => window.__smokeWidthLoads === 1 && window.__smokeWidthErrors === 1, null, { timeout: T(10) }).catch(() => { throw new Error('the page did not count its two pictures'); });
    await page.waitForTimeout(500);
    before = count('object', 'embed', 'preload', 'video');
    // one change that is on, then the phone's width, while one of the page's pictures does not come
    await patch(STYLE);
    const n0 = await threads();
    await never(true);
    try {
      if ((await show('phone')) !== true) throw new Error("nxWidth('phone') did not say true");
      // the first still does not wait for its pictures: within two seconds it is as tall as its page, with a part 1.2 screens
      // tall held at 1.2 of a phone's screen, while that picture is still on its way
      await until((x) => x.parsed && !x.drawn && x.w === 390 && x.h > 844 && Math.abs(x.h - x.pageH) <= 2 && Math.abs(x.tall - 1013) <= 2, 'the first still, a picture not come yet', T(2));
    } finally {
      await never(false);
    }
    v = await until((x) => x.drawn && x.w === 390 && x.h > 844, "the page at a phone's width");
    // the hook, the frame's name with what it is, and the toolbar's line
    if (v.hook.w !== 390 || v.hook.name !== 'Phone · 390 px wide' || v.hook.line !== 'Phone · 390 wide') throw new Error(`the hook says ${JSON.stringify(v.hook)}`);
    if (v.name.join(' · ') !== 'Phone · 390 px wide · a picture' || v.tip !== 'A picture of the page at this width: scripts do not run in it' || !/^Phone · 390 px wide: /.test(v.label)) throw new Error(`the frame is named ${JSON.stringify([v.name, v.tip, v.label])}`);
    // the page laid out again at that width by its own styles (one column, no menu in the header), with the change that is on
    if (v.cols !== 1 || v.nav !== 'none' || v.h2 !== '3px') throw new Error(`the page in the frame: ${JSON.stringify({ cols: v.cols, nav: v.nav, h2: v.h2 })}`);
    // what the page wrote on its html element is kept; a menu that a script opens at a desktop's width is closed at this one
    if (v.mark !== 'paper' || v.menuOpen !== 'false' || (await page.evaluate(() => document.querySelector('header nav').getAttribute('aria-expanded'))) !== 'true') throw new Error(`the page's own marks: ${JSON.stringify({ mark: v.mark, menuOpen: v.menuOpen })}`);
    // a picture: no script in it and none can run, nothing of Stardust's, its addresses the page's
    if (v.scripts !== 0 || v.ours !== 0 || v.sandbox !== 'allow-same-origin' || v.inert !== true || v.base !== `${API}/demo`) throw new Error(`the still: ${JSON.stringify({ scripts: v.scripts, ours: v.ours, sandbox: v.sandbox, inert: v.inert, base: v.base })}`);
    // no object, no embed, no link that is no stylesheet; the film does not start and is not asked for; the rules a script wrote
    // into its two style elements are in the still
    if (v.extras !== 0 || v.film !== 'none' || v.filled !== '2px,1px') throw new Error(`what the copy leaves out and keeps: ${JSON.stringify({ extras: v.extras, film: v.film, filled: v.filled })}`);
    // one frame, as tall as the page at that width, in the middle of the window; the ground covers the page and scrolls; at the
    // page's top the view starts at its top
    const vw = await page.evaluate(() => innerWidth);
    if (v.frames !== 1 || Math.abs(v.h - v.pageH) > 2 || Math.abs(v.x + v.w / 2 - vw / 2) > 12 || v.room < 200 || v.scrolled !== 0 || v.ground !== 'rgb(229, 231, 238)') throw new Error(`the frame and its ground: ${JSON.stringify({ frames: v.frames, h: v.h, pageH: v.pageH, x: v.x, room: v.room, scrolled: v.scrolled, ground: v.ground })}`);
    // a part 1.2 screens tall is 1.2 of a phone's screen (844 px), and stays so while the frame is measured again: the frame is
    // as tall as the page, and the page does not grow with it
    await page.waitForTimeout(1200);
    const held = await view();
    if (Math.abs(held.tall - 1013) > 2 || held.h !== v.h || Math.abs(held.h - held.pageH) > 2) throw new Error(`a part 1.2 screens tall: ${JSON.stringify({ tall: held.tall, h: held.h, was: v.h, pageH: held.pageH })}`);
    // the view has the focus: Page Down scrolls the view and the covered page stays where it was; Home brings it back
    if (!v.focus) throw new Error('the view did not take the focus when it came');
    await page.keyboard.press('PageDown');
    const down = await until((x) => x.scrolled > 100, 'Page Down did not scroll the view', T(3));
    if (down.pageY !== 0) throw new Error(`Page Down scrolled the covered page to ${down.pageY}`);
    await page.keyboard.press('Home');
    await until((x) => x.scrolled === 0, 'Home did not bring the view back to its top', T(3));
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
    // a slider dragged: thirteen changes, 50 ms apart. The still follows, with far fewer stills than changes
    const s0 = v.hook.stills;
    await page.evaluate(async (p) => {
      for (let i = 0; i < 12; i += 1) {
        if (i % 2) window.__stardustLive.removePatch(p.id);
        else window.__stardustLive.applyPatch(p);
        await new Promise((ok) => { setTimeout(ok, 50); });
      }
      window.__stardustLive.applyPatch(p);
    }, LATER);
    v = await until((x) => x.drawn && x.later === '5px' && x.frames === 1, 'thirteen changes in a row and the still does not hold the last');
    await page.waitForTimeout(400);
    const made = (await view()).hook.stills - s0;
    if (made < 1 || made > 7) throw new Error(`thirteen changes 50 ms apart made ${made} stills`);
    await unpatch(LATER);
    await until((x) => x.drawn && x.later !== '5px' && x.frames === 1, 'the last of the thirteen was taken off and the still still holds it');
    // a still made again whose picture does not come: the one before stays, and after four seconds the new one shows as it is
    await never(true);
    try {
      await patch(ADDED);
      await page.waitForTimeout(1200);
      v = await view();
      if (v.added !== 0 || v.frames !== 2) throw new Error(`a still on its way, its picture not come: ${JSON.stringify({ added: v.added, frames: v.frames })}`);
      await until((x) => x.parsed && x.added === 1 && x.frames === 1, 'a still whose picture does not come was not shown after four seconds', T(7));
    } finally {
      await never(false);
    }
    await unpatch(ADDED);
    await until((x) => x.drawn && x.added === 0 && x.frames === 1, 'the change was taken off and the still still holds it');
    // through all of it the page's own pictures were not loaded again and their handlers did not run again (the copy is made in
    // a document of its own), and nothing was asked for the object, the embed, the link or the film
    page.off('request', onAsk);
    const pics = await counted();
    const more = count('object', 'embed', 'preload', 'video') - before;
    if (pics !== '1 and 1' || more !== 0) throw new Error(`the page's pictures counted ${pics} (1 and 1 before the view); ${more} more requests for what a still leaves out`);
    // a tablet's width, by its word: wider than the page's own turn to one column
    if ((await page.evaluate(() => window.__slNext.width.show('tablet'))) !== true) throw new Error("nxWidth('tablet') did not say true");
    v = await until((x) => x.drawn && x.w === 768 && x.frames === 1, "the page at a tablet's width");
    if (v.hook.w !== 768 || v.hook.name !== 'Tablet · 768 px wide' || v.hook.line !== 'Tablet · 768 wide' || v.name.join(' · ') !== 'Tablet · 768 px wide · a picture') throw new Error(`the tablet's names: ${JSON.stringify([v.hook, v.name])}`);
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
    // the cursor in the ask: the view comes and leaves the cursor there; Escape is the field's first (the cursor leaves it, the
    // words stay, the view stays), and the next one leaves the view
    await page.keyboard.press('Control+k');
    if (!(await focused())) throw new Error('⌘K did not put the cursor in the ask');
    await show('phone');
    v = await until((x) => x.drawn && x.w === 390, 'the view with the cursor in the ask');
    if (v.focus || !(await focused())) throw new Error('the view took the cursor out of the ask');
    await page.keyboard.type('x');
    await page.keyboard.press('Escape');
    v = await view();
    if (!v.layer || v.hook.w !== 390 || (await focused()) || (await ask()).text !== 'x') throw new Error(`Escape in the ask while the view shows: ${JSON.stringify({ layer: v.layer, w: v.hook.w, cursor: await focused(), text: (await ask()).text })}`);
    await page.keyboard.press('Escape');
    v = await view();
    if (v.layer || v.hook.w !== null || !v.visible) throw new Error(`Escape after the field: ${JSON.stringify(v.hook)}`);
    await $('.nx-ask textarea').fill('');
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
    const closed = await page.evaluate(() => window.__slNext.width.why());
    if ((await show('phone')) !== false || (await view()).layer || closed !== 'Stardust is closed') throw new Error(`the view while Stardust is hidden: ${JSON.stringify(closed)}`);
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
