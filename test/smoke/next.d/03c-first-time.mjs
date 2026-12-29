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
// Step 3c: "Get started": when it comes and goes, its four things by the keyboard and the mouse, what it remembers, and Point on from the start.
const must = (ok, words, seen) => { if (!ok) throw new Error(`${words}: ${JSON.stringify(seen)}`); };
const FIELD = '.nx-ask textarea';
const CARD = '.nx-first:not(.gone)';

export default async (h) => {
  const { T } = h;
  let on = null;
  const step = (label, fn) => h.step(label, async () => { try { await fn(); } catch (e) { await on?.page.screenshot({ path: `${h.OUT}/03c-failed-${label.slice(0, 24).replace(/\W+/g, '-')}.png` }).catch(() => {}); throw e; } });
  // person: the browser does not say that a program drives it; name: the one this site knows ('' none)
  const up = async (where, { person = false, name = 'Sam', init = null, ...more } = {}) => {
    const x = await h.open(more);
    on = x;
    x.page.setDefaultTimeout(T(8));
    if (person) await x.ctx.addInitScript(() => { Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false }); const ua = navigator.userAgent.replace('Headless', ''); Object.defineProperty(Navigator.prototype, 'userAgent', { get: () => ua }); });
    await x.ctx.addInitScript((n) => { if (n) localStorage.setItem('sl:name', n); else if (!sessionStorage.getItem('t:named')) { localStorage.removeItem('sl:name'); sessionStorage.setItem('t:named', '1'); } }, name);
    if (init) await x.ctx.addInitScript(init);
    await x.ctx.route('**/api/variants/data', (r) => r.fulfill({ contentType: 'text/event-stream', body: 'data: {"type":"result"}\n\n' }));
    x.until = (fn, arg) => x.page.waitForFunction(fn, arg, { timeout: T(20) });
    x.mode = () => x.page.evaluate(() => window.__slNext.first.mode);
    x.is = (m) => x.until((want) => window.__slNext.first.mode === want, m);
    x.says = (re) => x.until(([src]) => new RegExp(src).test(document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-first:not(.gone)')?.innerText || ''), [re.source]);
    x.show = () => x.page.evaluate(() => window.__slNext.first.show());
    x.away = () => x.page.evaluate(() => window.__slNext.first.away());
    x.start = (n, got) => x.page.evaluate(([a, b]) => window.__slNext.first.start(a, b), [n, got]);
    x.step = () => x.page.evaluate(() => window.__slNext.first.step);
    x.seen = () => x.page.evaluate(() => localStorage.getItem('sl:first'));
    x.bar = () => x.page.evaluate(() => window.__slNext.bar());
    x.ask = () => x.page.evaluate(() => window.__slNext.ask());
    x.do = (g) => x.$(`${CARD} [data-g=${g}]`).first().click();
    await x.visit(where);
    return x;
  };

  await step('the first time, by itself: the list at the bottom left, over nothing; "Not now" marks it seen, and it does not come again', async () => {
    const x = await up('/demo', { person: true });
    await x.is('list');
    await x.page.waitForTimeout(400);
    const says = await x.$(CARD).innerText();
    must(/^Get started/.test(says) && /Four things to try\. Stop when you like\./.test(says) && /All of it stays a draft\./.test(says) && await x.$(`${CARD} li`).count() === 4 && await x.$(`${CARD} input`).count() === 0, 'its words', says);
    const [c, k, b] = await Promise.all([CARD, '.nx-ask', '.nx-bar'].map((q) => x.$(q).boundingBox()));
    must(Math.abs(c.x - 12) < 1 && Math.abs(c.y + c.height - 888) < 2 && c.x + c.width < Math.min(k.x, b.x), 'its place', { c, k, b });
    must(await x.shadow((root) => !root.activeElement) && await x.seen() === null, 'it took the cursor, or was marked before anything was done', await x.seen());
    await h.shot('list', x.page);
    await x.do('leave');
    await x.is('');
    must(await x.seen() === '1' && (await x.bar()).lit.includes('point'), 'seen, and Point is on', await x.bar());
    must(/Get started is behind this button/.test(await x.$('.nx-hint').innerText()), 'where it went', null);
    await x.visit('/demo');
    await x.page.waitForTimeout(2200);
    must(await x.mode() === '', 'it came again', null);
  });

  await step('a browser a program drives never gets it by itself', async () => {
    const x = await up('/demo');
    await x.page.waitForTimeout(2200);
    must(await x.mode() === '' && await x.seen() === null && await x.$('.nx-first, .tour').count() === 0, 'it came', await x.seen());
  });

  await step('it folds at the first other thing the person does, which happens: a part, a place, a key, words, Escape', async () => {
    const x = await up('/demo');
    const again = async () => { await x.away(); await x.is(''); must(await x.show(), 'shown', await x.mode()); };
    await again();
    await x.page.locator('.hero h1').click();
    await x.is('pill');
    must((await x.ask()).at === 'part' && await x.seen() === '1' && /Get started\s*4 things/.test(await x.$(CARD).innerText()), 'a part: pressed and chosen', await x.ask());
    await x.page.keyboard.press('Escape');
    await again();
    await x.$('.nx-bar [data-n=changes]').click();
    await x.is('pill');
    must((await x.bar()).lit.includes('changes'), 'a place on the toolbar', await x.bar());
    await x.$('.nx-bar [data-n=changes]').click();
    await again();
    await x.page.keyboard.press('v');
    await x.is('pill');
    must(!(await x.bar()).lit.includes('point'), 'V', await x.bar());
    await again();
    await x.$(FIELD).focus();
    await x.page.keyboard.press('Tab');
    await x.page.keyboard.press('Shift+Tab');
    must(await x.mode() === 'list', 'Tab is no word', null);
    await x.page.keyboard.type('Calmer');
    await x.is('pill');
    must(await x.$(FIELD).inputValue() === 'Calmer', 'the words', await x.$(FIELD).inputValue());
    await x.$(FIELD).fill('');
    await x.$(FIELD).evaluate((e) => e.blur());
    await again();
    await x.page.keyboard.press('Escape');
    await x.is('pill');
    must(await x.page.evaluate(() => window.__stardustLive.state.visible), 'Escape folds the list only', null);
    await x.$(`${CARD} button`).click();
    await x.is('list');
  });

  await step('a script\'s press on it does nothing; the keyboard reaches it', async () => {
    const x = await up('/demo');
    await x.show();
    await x.shadow((root) => root.querySelector('.nx-first footer button').click());
    must(await x.mode() === 'list', 'a script pressed Start', null);
    await x.$(`${CARD} footer button`).first().focus();
    await x.page.keyboard.press('Enter');
    await x.is('step');
    must((await x.step()).at === 1, 'the first thing', await x.step());
  });

  await step('change something: type over the heading, ask with its words, undo, bring back, save; the star lights and it says how long', async () => {
    const x = await up('/demo');
    await x.show();
    await x.do('next');
    await x.says(/Double-click the heading/);
    await x.page.waitForTimeout(300);
    const [m, t] = [await x.$('.nx-g-mark').boundingBox(), await x.page.locator('.hero h1').boundingBox()];
    must(Math.abs(m.x - t.x) < 8 && Math.abs(m.y - t.y) < 8, 'the mark is around the heading', { m, t });
    await h.shot('one-a', x.page);
    await x.page.locator('.hero h1').dblclick();
    await x.says(/press Enter to keep it/);
    await x.page.keyboard.type('A new heading');
    await x.page.keyboard.press('Enter');
    await x.says(/That is your first change/);
    must((await x.page.locator('.hero h1').innerText()).trim() === 'A new heading', 'typed', null);
    await h.shot('one-b', x.page);
    const at = await x.$('.nx-g-mark').boundingBox();
    await x.page.mouse.move(at.x + at.width / 2, at.y + 20, { steps: 3 });
    await x.page.mouse.click(at.x + at.width / 2, at.y + at.height * 0.3);
    await x.says(/Say what to change/);
    must(!(await x.$(FIELD).inputValue()), 'nothing is typed by itself', null);
    await x.do('use');
    await x.says(/Press the arrow to send it/);
    must((await x.$(FIELD).inputValue()).length > 20 && !(await x.step()).got.sent, 'the words are in the ask and not sent', await x.step());
    await h.shot('one-c', x.page);
    await x.$('.nx-ask [data-k=send]').click();
    await x.says(/Press Undo|asks something first/);
    await h.shot('one-d', x.page);
    await x.do('undo');
    await x.says(/It is gone/);
    await x.do('redo');
    await x.says(/open Versions/);
    await x.$('.nx-bar [data-n=versions]').click();
    await x.says(/Save as new/);
    await x.$('.nx-vers [data-vs=new]').click();
    await x.says(/Your first change: \d+ seconds?, no model\./);
    must(await x.$('.nx-star .fresh').count() === 1 && (await x.page.evaluate(() => window.__slNext.first.done)).join() === '1', 'one arm', null);
    await x.page.waitForTimeout(900);
    await h.shot('one-e', x.page);
    const made = await x.page.evaluate(() => window.__slNext.first.made);
    must(made.length === 1 && made[0].kind === 'version' && made[0].path === '/demo', 'what was made', made);
    await x.visit('/demo');
    await x.is('step');
    must((await x.page.evaluate(() => window.__slNext.first.done)).join() === '1', 'kept over a load', null);
  });

  await step('open it on a board: the page, the list, a block; and back', async () => {
    const x = await up('/tall');
    await x.start(2);
    await x.says(/Press Board/);
    await x.$('.nx-bar [data-n=board]').click();
    await x.says(/list of the site|Pick a block|No block was found/);
    await x.page.waitForTimeout(500);
    await h.shot('two-a', x.page);
    if (/list of the site/.test(await x.$(CARD).innerText())) await x.$('.sl-cv-navtg').or(x.page.locator('.sl-cv-navtg')).first().click();
    await x.says(/Pick a block|No block was found/);
    await x.page.waitForTimeout(500);
    await h.shot('two-b', x.page);
  });

  await step('make something: which one, New, the words, not sent; a page the same', async () => {
    const x = await up('/demo');
    await x.start(3);
    await x.says(/What would you like to make/);
    await x.$(`${CARD} [data-g=kind][data-i=page]`).click();
    await x.says(/Press New, then Page/);
    await x.$('.nx-bar [data-n=new]').click();
    await x.$('.menu [data-new=page]').click();
    await x.says(/Say who the page is for/);
    await x.do('use');
    await x.says(/Check the address/);
    await x.page.waitForTimeout(300);
    await h.shot('three', x.page);
    must((await x.ask()).form && !(await x.step()).got.sent, 'the form, not sent', await x.ask());
  });

  await step('the usage data: none, said plainly; from numbers, one sentence', async () => {
    const x = await up('/demo');
    await x.start(4);
    await x.says(/Press Usage Data|turned off/);
    await h.shot('four', x.page);
    const f = { views: 14400, sampled: 144, days: 3, devices: [{ device: 'mobile', share: 0.8 }, { device: 'desktop', share: 0.2 }], channels: [{ name: 'paid:social:facebook', share: 0.7 }], bounce: 0.6 };
    const saw = (v) => x.page.evaluate((a) => window.__slNext.first.saw(a), v);
    const one = await saw(f);
    must(/^Most visitors are on phones, come from .*facebook.*, and leave without a click\.$/i.test(one.says) && /14,400 views: an estimate from 144 sampled visits, over 3 days\./.test(one.sub) && !one.few, 'the sentence', one);
    const straight = await saw({ ...f, channels: [{ name: 'direct', share: 0.7 }] });
    must(/are on phones, come directly, and leave/.test(straight.says), 'from no other site', straight);
    must((await saw({ ...f, sampled: 12 })).few === true && await saw({ views: 0 }) === null, 'few, and none', null);
    must(/^Visitors differ here/.test((await saw({ views: 900, days: 7, devices: [{ device: 'mobile', share: 0.5 }], channels: [], bounce: 0.3 })).says), 'no half', null);
  });

  await step('no name yet and no extension: it asks; a name typed is kept whichever way the list goes', async () => {
    const x = await up('/demo', { name: '' });
    must(await x.show() && await x.$(`${CARD} input`).count() === 1, 'the field', null);
    await x.$(`${CARD} input`).fill('ada <b>lovelace');
    await x.page.keyboard.press('v');
    must(await x.mode() === 'list', 'a letter in the field is a letter', null);
    await x.$(`${CARD} input`).fill('ada <b>lovelace');
    await x.page.locator('.hero h1').click();
    await x.is('pill');
    must(await x.page.evaluate(() => localStorage.getItem('sl:name')) === 'Ada' && /Hi Ada\./.test(await x.$('.toastwrap').innerText()), 'kept', await x.$('.toastwrap').innerText());
  });

  await step('never over what is under way: a board, words typed; it comes another time. From the menu it comes anywhere', async () => {
    const x = await up('/demo', { person: true });
    await x.$(FIELD).fill('Half a request');
    await x.page.waitForTimeout(2200);
    must(await x.mode() === '' && await x.seen() === null, 'over words typed', await x.seen());
    const y = await up('/tall?sl-variants', { person: true });
    await y.page.waitForTimeout(2200);
    must(await y.mode() === '' && !(await y.show()), 'on a board', null);
    await y.$('.nx-bar [data-n=mark]').click();
    await y.page.waitForTimeout(200);
    await h.shot('menu', y.page);
    await y.$('.menu [data-a=guide]').click();
    await y.is('list');
  });

  await step('Point is on when Stardust opens, and then as it was left', async () => {
    const x = await up('/demo');
    must((await x.bar()).lit.includes('point'), 'at the start', await x.bar());
    await x.page.keyboard.press('v');
    await x.visit('/demo');
    must(!(await x.bar()).lit.includes('point'), 'after a reload, as left', await x.bar());
  });

  await step('typed at a person\'s speed, and kept a moment later: it is still the first change, and says how long it took', async () => {
    const x = await up('/demo');
    await x.ctx.route('**/api/threads*', async (r) => { if (r.request().method() === 'POST') await new Promise((ok) => { setTimeout(ok, 1200); }); await r.fallback(); });
    await x.start(1);
    await x.says(/Double-click the heading/);
    await x.page.locator('.hero h1').dblclick();
    await x.says(/press Enter/);
    await x.page.keyboard.type('Typed with care', { delay: 150 });
    await x.page.keyboard.press('Enter');
    await x.says(/That is your first change/);
    must((await x.step()).got.took > 2000, 'how long', await x.step());
  });

  await step('what it points at is never under itself, the ask or the toolbar, nor in a carousel', async () => {
    const x = await up('/demo');
    // (the page's own words go; three lines are left: one that turns with others, one under the guide, one free)
    await x.page.evaluate(() => {
      const m = document.querySelector('main');
      m.innerHTML = '<div><div class="slide"><h2>One that turns</h2></div><div class="slide" style="display:none"><h2>Not shown now</h2></div></div><p id="t-under" style="position:fixed;margin:0;left:40px;bottom:120px;width:120px">Under the guide</p><p id="t-free" style="position:absolute;margin:0;left:500px;top:300px;width:300px">Free to change</p>';
    });
    await x.start(1);
    await x.is('step');
    await x.page.waitForTimeout(1800);
    const w = await x.page.evaluate(() => window.__slNext.first.words().head);
    must(w === 'Free to change', 'the words it chose', w);
    // a heading whose corner alone is covered is still the one to take
    await x.page.evaluate(() => { const c = document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-first').getBoundingClientRect(); const e = document.createElement('h1'); e.textContent = 'Wide'; e.style.cssText = `position:fixed;margin:0;left:60px;width:900px;height:200px;top:${c.top - 185}px`; document.querySelector('main').append(e); });
    await x.page.waitForTimeout(1800);
    const near = await x.page.evaluate(() => window.__slNext.first.words().head);
    must(near === 'Wide', 'a corner covered', near);
  });

  await step('in a small window and in the light theme: all of it on the screen, over neither the ask nor the toolbar', async () => {
    const x = await up('/demo', { width: 760, height: 600 });
    await x.show();
    await x.page.waitForTimeout(700);
    const c = await x.$(CARD).boundingBox();
    const a = await x.$('.nx-ask').boundingBox();
    must(c.x >= 0 && c.y >= 0 && c.y + c.height <= a.y, 'a small window', { c, a });
    await h.shot('small', x.page);
    await x.page.setViewportSize({ width: 1280, height: 800 });
    await x.$('.nx-bar [data-n=mark]').click();
    await x.$('.menu [data-a=theme]').click();
    await x.$(`${CARD} button`).first().click();
    await x.is('list');
    await x.page.waitForTimeout(400);
    await h.shot('light', x.page);
  });
};
