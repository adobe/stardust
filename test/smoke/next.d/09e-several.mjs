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
// Several from the navigator at once: ⌘-click takes one more, or takes one off; with shift every row up to it. Each stands in a frame of its own, side by
// side, whichever board they were chosen from; which ones is in the address. A plain click goes back to one.
import { HOME, PAGES, must, same, siteKit } from '../next-site.mjs';
import { PAGES_SPACE } from '../harness.mjs';

export default async (h) => {
  const { step, up } = siteKit(h);
  const MOD = process.platform === 'darwin' ? 'Meta' : 'Control';
  const kit = (x) => {
    x.row = (kind, words) => x.page.locator(`.nx-nav [data-n="${kind}"]`, { hasText: words }).first();
    x.more = (kind, words, keys = [MOD]) => x.row(kind, words).click({ modifiers: keys });
    x.lit = () => x.page.evaluate(() => [...document.querySelectorAll('.nx-nl [aria-current="true"]')].map((b) => b.dataset.i));
    // the frames that can be seen, from left to right
    x.shown = () => x.page.evaluate(() => [...document.querySelectorAll('.sl-bd-node')].filter((e) => e.checkVisibility({ visibilityProperty: true })).map((e) => ({ id: e.dataset.id, r: e.getBoundingClientRect() })).filter((e) => e.r.right > 0 && e.r.left < innerWidth).sort((a, b) => a.r.left - b.r.left).map((e) => ({ id: e.id, x: Math.round(e.r.left), y: Math.round(e.r.top), w: Math.round(e.r.width), right: Math.round(e.r.right) })));
    x.nav = async () => { if (!(await x.page.evaluate(() => window.__slNext.nav()?.open))) await x.page.locator('.sl-cv-navtg:not(.sl-cv-proptg)').click(); await x.until(() => window.__slNext.nav().rows.some((r) => r.group === 'Page types' && r.label)); };
    return x;
  };

  await step('from the page: one, two, one less; side by side at one size, all in sight; the row, the bar and the address say which', async () => {
    const x = kit(await up(HOME));
    await x.page.keyboard.press('b');
    await x.is('board');
    await x.nav();
    must(/click to see several/.test(await x.row('block', 'Cards').getAttribute('title')), 'said on the row', await x.row('block', 'Cards').getAttribute('title'));
    await x.more('block', 'Cards');
    await x.is('site');
    await x.until(() => document.querySelector('.sl-bd-node[data-id="sblock:cards"]'));
    await x.nav();
    await x.more('block', 'Hero');
    await x.more('type', 'Goods');
    await x.page.waitForTimeout(500);
    let s = await x.shown();
    must(s.length === 3 && same(s.map((n) => n.id.split(':')[0]), ['sblock', 'sblock', 'ptype']) && s[0].id === 'sblock:cards' && s[1].id === 'sblock:hero', 'three, in the order chosen', s);
    must(new Set(s.map((n) => n.y)).size === 1 && new Set(s.map((n) => n.w)).size === 1 && s[0].x > 0 && s[2].right < 1440, 'in a row, at one size, whole', s);
    must((await x.lit()).length === 3 && /3 chosen/.test(await x.page.locator('.nx-crumbs').innerText()) && /sl-some=/.test(x.page.url()), 'said in all three places', [await x.lit(), x.page.url()]);
    await h.shot('three', x.page);
    await x.more('block', 'Hero');
    await x.page.waitForTimeout(400);
    s = await x.shown();
    must(s.length === 2 && !s.some((n) => n.id === 'sblock:hero') && (await x.lit()).length === 2, 'one less', s);
    await x.page.goBack();
    await x.until(() => document.querySelectorAll('.nx-nl [aria-current="true"]').length === 3);
    await x.page.locator('[data-nx-some]').click();
    await x.page.waitForTimeout(400);
    must(!/sl-some/.test(x.page.url()) && (await x.page.locator('.nx-area').count()) >= 2, 'the whole site again', x.page.url());
  });

  await step('from a block\'s board: that block and the one more; a load finds them again; shift takes the rows between; a plain click is one', async () => {
    const x = kit(await up(`${HOME}?sl-component=cards`));
    await x.until(() => window.__slNext.where().view === 'block' || window.__slBoard?.nodes().some((n) => n.kind === 'block'));
    await x.nav();
    await x.more('block', 'Hero');
    await x.until(() => /sl-some=/.test(location.href) && window.__slNext.where().view === 'site');
    await x.page.waitForTimeout(500);
    must(same((await x.shown()).map((n) => n.id), ['sblock:cards', 'sblock:hero']), 'both', await x.shown());
    await x.visit(new URL(x.page.url()).pathname + new URL(x.page.url()).search);
    await x.until(() => window.__slNext?.where?.()?.view === 'site' && document.querySelector('.sl-bd-node[data-id="sblock:hero"]'));
    await x.page.waitForTimeout(800);
    must(same((await x.shown()).map((n) => n.id), ['sblock:cards', 'sblock:hero']), 'after a load', await x.shown());
    await x.nav();
    await x.row('block', 'Quote').click({ modifiers: ['Shift'] });
    await x.page.waitForTimeout(400);
    must((await x.shown()).length >= 3 && (await x.shown()).some((n) => n.id === 'sblock:quote'), 'with shift', await x.shown());
    await x.row('block', 'Quote').click();
    await x.until(() => new URLSearchParams(location.search).get('sl-component') === 'quote' && !/sl-some/.test(location.href));
  });

  await step('the blocks chosen, put together: one under the other in one frame', async () => {
    const x = kit(await up(`${HOME}?sl-system&sl-some=block:cards,block:hero`));
    await x.page.locator('[data-nx-together]').click();
    await x.until(() => document.querySelectorAll('.sl-bd-asm .sl-cv-box').length === 2);
    await h.shot('together', x.page);
  });
};
