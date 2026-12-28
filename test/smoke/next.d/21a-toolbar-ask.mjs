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
// The toolbar's own Ask and New page, always there: the field lights where it is (above the toolbar, in the panel, at the part), a card about
// something out of sight is let go; the places stand 6 px apart, 10 px beside the lines, closer in a small window; what a click does says so.
import { boardKit, must, same, FIELD } from '../next-board.mjs';

export default async (h) => {
  const { step, up } = boardKit(h);
  const at = new Date().toISOString();
  const press = (x, n) => x.$(`.nx-bar [data-n=${n}]`).click();
  const typing = (x) => x.$(FIELD).evaluate((e) => e.getRootNode().activeElement === e);
  const lit = (x) => x.$('.nx-ask').evaluate((e) => e.classList.contains('nx-lit'));
  const gaps = (x) => x.$('.nx-bar').evaluate((bar) => { const l = [...bar.children].filter((e) => e.getClientRects().length && !e.classList.contains('nx-room')); const r = l.map((e) => e.getBoundingClientRect()); return l.slice(1).map((e, i) => [e.localName === 'i' || l[i].localName === 'i' ? 'line' : 'place', Math.round((r[i + 1].left - r[i].right) * 10) / 10]); });

  await step('its places stand 6 px apart and 10 px beside a line, all of one size, with no frame around two of them; in a small window they come closer and stay in it', async () => {
    const x = await up('/blocks');
    for (const [width, place, line] of [[1440, 6, 10], [1024, 6, 10], [700, 6, 10], [560, 2, 4], [440, 2, 4]]) {
      await x.page.setViewportSize({ width, height: 900 });
      await x.page.waitForTimeout(350);
      const g = await gaps(x);
      const b = await x.$('.nx-bar').boundingBox();
      must(g.every(([k, n]) => n === (k === 'line' ? line : place)) && b.x >= 0 && b.x + b.width <= width, `at ${width}`, [g, b]);
      must(await x.$('.nx-bar [data-n=ask] span').isVisible() === (width > 640), `the word at ${width}`, null);
      await h.shot(`at-${width}`, x.page);
    }
  });

  await step('Select says what a click does and what a press changes, on a page and on a board', async () => {
    const x = await up('/blocks');
    const says = async (n) => { await x.$(`.nx-bar [data-n=${n}]`).hover(); await x.until(() => document.querySelector('#stardust-host').shadowRoot.querySelector('.bartip.on')); await x.page.waitForTimeout(450); return (await x.$('.bartip.on').innerText()).replace(/\s+/g, ' ').trim(); };
    must(await says('point') === 'Select V On: a click selects a part of the page. Press to use links and menus.', 'Select', await says('point'));
    await press(x, 'board');
    await x.board();
    must(/^Select V (On: a click selects a part inside a frame\. Press to move frames\.|Off: drag a frame to move it\. Press to select parts\.)$/.test(await says('point')), 'on a board', await says('point'));
    await h.shot('board', x.page);
  });

  await step('Ask: above the toolbar with the panel closed, in the panel with it open, at the part when one is chosen; lit for a moment, the cursor in it', async () => {
    const x = await up('/blocks');
    must(await x.$('.nx-bar [data-n=ask]').innerText() === 'Ask', 'its word', null);
    await press(x, 'ask');
    must((await x.nx('ask')).at === 'bar' && await typing(x) && await lit(x), 'above the toolbar', await x.nx('ask'));
    await h.shot('ask', x.page);
    // it fades into the field as it is at rest: nothing is different when the light is taken off
    const look = () => x.$('.nx-ask').evaluate((e) => { const c = getComputedStyle(e); return [c.borderTopColor, c.boxShadow, c.outlineStyle === 'none' || /, 0\)$/.test(c.outlineColor) ? 'no outline' : c.outlineColor].join(' | '); });
    const last = await x.$('.nx-ask').evaluate((e) => { const a = e.getAnimations().find((n) => n.animationName === 'nx-lit'); a.pause(); a.currentTime = 200; const one = getComputedStyle(e).outlineColor; a.currentTime = a.effect.getTiming().duration - 0.01; return one; });
    const end = await look();
    await x.$('.nx-ask').evaluate((e) => e.classList.remove('nx-lit'));
    must(!/, 0\)$/.test(last) && await look() === end, 'its last frame is the field at rest', [last, end, await look()]);
    await press(x, 'ask');
    await x.page.waitForTimeout(1600);
    must(!(await lit(x)), 'for a moment', null);
    await x.page.locator('main .teaser h1, main .teaser h2, main .teaser').first().click();
    await x.until(() => window.__slNext.ask().at === 'part');
    await press(x, 'ask');
    must((await x.nx('ask')).at === 'part' && await typing(x) && await lit(x), 'at the part', await x.nx('ask'));
    await x.key('Escape');
    await press(x, 'changes');
    await x.until(() => window.__slNext.panel().open);
    await press(x, 'ask');
    must((await x.nx('ask')).at === 'panel' && await typing(x) && await lit(x), 'in the panel', await x.nx('ask'));
    await h.shot('ask-panel', x.page);
  });

  await step('a card about a part out of sight is let go by Ask; one in sight keeps the words', async () => {
    const x = await up('/tall', { data: async (y) => { y.world.threads.push({ id: 't_far1', kind: 'designer', selector: 'main > :first-child', offset: { x: 0.5, y: 0 }, label: 'Heading', title: 'Heading', createdAt: at, entries: [{ id: 'e_f', author: 'designer', text: 'Bigger', at }, { id: 'e_g', author: 'stardust', text: 'Which size?', at }] }); } });
    await x.open();
    await x.$('.nx-card [data-k=open]').first().click();
    await x.until(() => window.__slNext.ask().about === 'card');
    await press(x, 'ask');
    must((await x.nx('ask')).about === 'card', 'in sight', await x.nx('ask'));
    await x.page.evaluate(() => { document.querySelector('#stardust-host').shadowRoot.activeElement?.blur(); scrollTo(0, document.body.scrollHeight); });
    await x.page.waitForTimeout(500);
    await press(x, 'ask');
    must((await x.nx('ask')).about === 'page' && await typing(x), 'let go', [await x.nx('ask'), await x.page.evaluate(() => [scrollY, document.body.scrollHeight, innerHeight, [...document.querySelectorAll('main h1')].map((e) => e.getBoundingClientRect().top)])]);
  });

  await step('New: a block or a page. Page opens its form in the ask, lit, from a page and from a block\'s board; Block opens a new block\'s board', async () => {
    const x = await up('/blocks');
    for (const where of ['page', 'block']) {
      if (where === 'block') { await x.key('Escape'); await x.visit('/blocks?sl-component=teaser'); await x.board(); }
      await press(x, 'new');
      must(same(await x.$('.menu [data-new] b').allInnerTexts(), ['Block', 'Page']), 'its two rows', null);
      await h.shot(`new-${where}`, x.page);
      await x.$('.menu [data-new=page]').click();
      await x.until(() => window.__slNext.ask().form === 'new-page');
      must(await lit(x) && await typing(x) && (await x.nx('bar')).lit.includes('new'), `from a ${where}`, [await x.nx('ask'), await x.nx('bar')]);
      await press(x, 'new');
      await x.$('.menu [data-new=page]').click();
      must((await x.nx('ask')).form === 'new-page', 'it stays', await x.nx('ask'));
      await h.shot(`new-page-${where}`, x.page);
    }
    must(same([await x.$('.nx-ask .nx-ask-menu').count()], [0]), 'no menu', null);
    await x.key('Escape');
    await press(x, 'new');
    await x.$('.menu [data-new=block]').click();
    await x.until(() => /sl-new-block/.test(location.search) && window.__slNext.where().crumbs.at(-1).name === 'New block');
  });
};
