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
// Step 3c: the one card of the first time, and Point on from the start.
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
    if (person) await x.ctx.addInitScript(() => { Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false }); const ua = navigator.userAgent.replace('Headless', ''); Object.defineProperty(Navigator.prototype, 'userAgent', { get: () => ua }); });
    await x.ctx.addInitScript((n) => { if (n) localStorage.setItem('sl:name', n); else if (!sessionStorage.getItem('t:named')) { localStorage.removeItem('sl:name'); sessionStorage.setItem('t:named', '1'); } }, name);
    if (init) await x.ctx.addInitScript(init);
    await x.ctx.route('**/api/variants/data', (r) => r.fulfill({ contentType: 'text/event-stream', body: 'data: {"type":"result"}\n\n' }));
    x.until = (fn, arg) => x.page.waitForFunction(fn, arg, { timeout: T(20) });
    x.first = () => x.page.evaluate(() => window.__slNext.first.on);
    x.show = () => x.page.evaluate(() => window.__slNext.first.show());
    x.seen = () => x.page.evaluate(() => localStorage.getItem('sl:first'));
    x.bar = () => x.page.evaluate(() => window.__slNext.bar());
    x.ask = () => x.page.evaluate(() => window.__slNext.ask());
    x.gone = () => x.until(() => !window.__slNext.first.on && !document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-first'));
    await x.visit(where);
    return x;
  };

  await step('the first time, by itself: above the ask, what it says, "Start"; marked seen, and not there again', async () => {
    const x = await up('/demo', { person: true });
    await x.until(() => window.__slNext.first.on);
    await x.page.waitForTimeout(300);
    const says = await x.$(CARD).innerText();
    must(/^Stardust is on this page/.test(says) && /keeps every change as a draft until you save it\./.test(says) && await x.$(`${CARD} li`).count() === 3 && await x.$(`${CARD} input`).count() === 0, 'its words', says);
    const [c, k, b] = await Promise.all([CARD, '.nx-ask', '.nx-bar'].map((q) => x.$(q).boundingBox()));
    must(Math.abs(c.width - 460) < 1 && c.y + c.height <= k.y - 8 && k.y + k.height <= b.y && Math.abs(c.x + c.width / 2 - k.x - k.width / 2) < 2, 'its place', { c, k, b });
    must(await x.shadow((root) => !root.activeElement) && await x.seen() === null, 'it took the cursor, or was marked before anything was done', await x.seen());
    await h.shot('card', x.page);
    await x.$(`${CARD} button`).click();
    await x.gone();
    must(await x.seen() === '1' && (await x.bar()).lit.includes('point'), 'seen, and Point is on', await x.bar());
    await x.visit('/demo');
    await x.page.waitForTimeout(2200);
    must(!(await x.first()), 'it came again', null);
    await x.page.evaluate(() => window.__slTour.start());
    must(await x.$('.tour').count() === 0 && await x.$('.first').filter({ visible: true }).count() === 0, 'the older tour, or its line', null);
  });

  await step('a browser a program drives never gets it by itself', async () => {
    const x = await up('/demo');
    await x.page.waitForTimeout(2200);
    must(!(await x.first()) && await x.seen() === null && await x.$('.nx-first, .tour').count() === 0, 'it came', await x.seen());
  });

  await step('it goes at the first thing the person does, which happens: a part pressed, a place, a key, words, Escape', async () => {
    const x = await up('/demo');
    const again = async () => { await x.page.evaluate(() => localStorage.removeItem('sl:first')); must(await x.show(), 'shown', await x.first()); };
    await again();
    await x.page.locator('.hero h1').click();
    await x.gone();
    must((await x.ask()).at === 'part' && await x.seen() === '1', 'a part: pressed and chosen', await x.ask());
    await x.page.keyboard.press('Escape');
    await again();
    await x.$('.nx-bar [data-n=changes]').click();
    await x.gone();
    must((await x.bar()).lit.includes('changes'), 'a place on the toolbar', await x.bar());
    await x.$('.nx-bar [data-n=changes]').click();
    await again();
    await x.page.keyboard.press('v');
    await x.gone();
    must(!(await x.bar()).lit.includes('point'), 'V', await x.bar());
    await again();
    await x.$(FIELD).focus();
    await x.page.keyboard.press('Tab');
    await x.page.keyboard.press('Shift+Tab');
    must(await x.first(), 'Tab is no word', null);
    await x.page.keyboard.type('Calmer');
    await x.gone();
    must(await x.$(FIELD).inputValue() === 'Calmer', 'the words', await x.$(FIELD).inputValue());
    await x.$(FIELD).fill('');
    await x.$(FIELD).evaluate((e) => e.blur());
    await again();
    await x.page.keyboard.press('Escape');
    await x.gone();
    must(await x.page.evaluate(() => window.__stardustLive.state.visible) && await x.seen() === '1', 'Escape takes the card only', null);
  });

  await step('the keyboard: its button is reached and shows it; a script\'s press does nothing', async () => {
    const x = await up('/demo');
    await x.show();
    await x.shadow((root) => root.querySelector('.nx-first button').click());
    must(await x.first(), 'a script pressed Start', null);
    await x.page.keyboard.press('v');
    await x.gone();
    await x.show();
    await x.$(`${CARD} button`).focus();
    await x.page.keyboard.press('Shift');
    await x.page.keyboard.press('Enter');
    await x.gone();
    // Enter and Space on a place are its press: what they do is done, and the card goes
    for (const [n, key] of [['point', 'Enter'], ['versions', 'Space'], ['new', 'Enter'], ['mark', 'Space'], ['used', 'Enter']]) {
      await x.page.evaluate(() => localStorage.removeItem('sl:first'));
      must(await x.show(), 'shown again', n);
      await x.$(`.nx-bar [data-n=${n}]`).focus();
      await x.page.keyboard.press('ArrowDown');
      must(await x.first(), 'another key', n);
      await x.$(`.nx-bar [data-n=${n}]`).focus();
      await x.page.keyboard.press(key);
      await x.gone();
      must(await x.seen() === '1', `${n} by ${key}`, await x.seen());
      if (await x.$('.menu').count()) await x.page.keyboard.press('Escape');
    }
  });

  await step('no name yet and no extension: it asks, the start does not wait for it; a name typed is kept whichever way the card goes', async () => {
    const x = await up('/demo', { name: '' });
    must(await x.show() && await x.$(`${CARD} input`).count() === 1, 'the field', null);
    await h.shot('name', x.page);
    await x.$(`${CARD} input`).fill('ada <b>lovelace');
    await x.page.keyboard.press('v');
    must(await x.first(), 'a letter in the field is a letter', null);
    await x.$(`${CARD} input`).fill('ada <b>lovelace');
    await x.page.locator('.hero h1').click();
    await x.gone();
    must(await x.page.evaluate(() => localStorage.getItem('sl:name')) === 'Ada' && /Hi Ada\./.test(await x.$('.toastwrap').innerText()), 'kept', await x.$('.toastwrap').innerText());
    const y = await up('/demo', { name: '' });
    await y.show();
    await y.$(`${CARD} button`).click();
    await y.gone();
    must(await y.page.evaluate(() => localStorage.getItem('sl:name')) === null, 'left empty: no name', null);
  });

  await step('never over what is under way: a board, Save mode, a request, words typed; it comes another time', async () => {
    const x = await up('/demo', { person: true });
    await x.$(FIELD).fill('Half a request');
    await x.page.waitForTimeout(2200);
    must(!(await x.first()) && await x.seen() === null, 'over words typed', await x.seen());
    await x.$(FIELD).fill('');
    await x.visit('/demo');
    await x.until(() => window.__slNext.first.on);
    await x.page.evaluate(() => { window.__stardustLive.state.save = true; window.dispatchEvent(new Event('resize')); });
    await x.page.evaluate(() => window.__stardustLive.toggle());
    await x.gone();
    must(await x.seen() === null, 'taken away by something else: not seen yet', await x.seen());
    const y = await up('/tall?sl-variants', { person: true });
    await y.page.waitForTimeout(2200);
    must(!(await y.first()) && !(await y.show()), 'on a board', null);
  });

  await step('Point is on when Stardust opens, and then as it was left', async () => {
    const x = await up('/demo');
    must((await x.bar()).lit.includes('point'), 'at the start', await x.bar());
    await x.page.keyboard.press('v');
    await x.visit('/demo');
    must(!(await x.bar()).lit.includes('point'), 'after a reload, as left', await x.bar());
  });

  await step('in a small window, in the light theme, and a toolbar moved to the top: all of it on the screen', async () => {
    const x = await up('/demo', { width: 640, height: 420 });
    const inside = async (what) => { const c = await x.$(CARD).boundingBox(); const v = x.page.viewportSize(); must(c.x >= 0 && c.y >= 0 && c.x + c.width <= v.width && c.y + c.height <= v.height, what, { c, v }); return c; };
    await x.show();
    await inside('a small window');
    await x.$(`${CARD} button`).click();
    await x.gone();
    await x.page.setViewportSize({ width: 1280, height: 800 });
    await x.page.waitForTimeout(300);
    const b = await x.$('.nx-bar [data-n=mark]').boundingBox();
    await x.page.mouse.move(b.x + 20, b.y + 20);
    await x.page.mouse.down();
    await x.page.mouse.move(b.x + 20, 60, { steps: 4 });
    await x.page.mouse.up();
    await x.$('.nx-bar [data-n=mark]').click();
    await x.$('.menu [data-a=theme]').click();
    await x.show();
    await x.page.waitForTimeout(300); // (it comes in 240 ms)
    const c = await inside('at the top');
    const a = await x.$('.nx-ask').boundingBox();
    must(c.y >= a.y + a.height, 'under the ask', { c, a });
    await h.shot('light', x.page);
  });
};
