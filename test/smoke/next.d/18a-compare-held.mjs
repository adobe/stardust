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
// Compare: held, the part is as it was for as long as it is held; pressed, until the next press. What changed travels between the two.
const must = (ok, words, seen) => { if (!ok) throw new Error(`${words}: ${JSON.stringify(seen)}`); };

export default async (h) => {
  const { step, T } = h;
  const up = async (how = {}) => {
    const x = await h.open(how);
    await x.ctx.addInitScript(() => { try { localStorage.setItem('sl:seen', '1'); } catch {} });
    await x.visit('/demo');
    if (!(await x.$('.nx-bar [data-n=point].on').count())) await x.$('.nx-bar [data-n=point]').click();
    await x.page.locator('.hero h1').click();
    await x.$('.nx-ask textarea').fill('Make it bolder, zz-bolder');
    await x.page.keyboard.press('Enter');
    await x.page.waitForFunction(() => { const S = window.__stardustLive.state; return getComputedStyle(document.querySelector('.hero h1')).fontWeight === '600' && !Object.keys(S.working).length && !S.threads.some((t) => t._sent); }, null, { timeout: T(40) });
    await x.page.waitForTimeout(500);
    x.look = () => x.page.evaluate(() => { const c = getComputedStyle(document.querySelector('.hero h1')); return { weight: c.fontWeight, size: parseFloat(c.fontSize), tag: window.__slNext.panel().cards.find((k) => k.open)?.tag, travels: window.__slNext.travels() }; });
    x.still = () => x.page.waitForFunction(() => !window.__slNext.travels(), null, { timeout: T(5) });
    x.down = async () => { const b = await x.$('.nx-card.open [data-k=cmp]').boundingBox(); await x.page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await x.page.mouse.down(); };
    return x;
  };

  await step('held, the part is as it was until it is let go; what changed is on its way between the two', async () => {
    const x = await up();
    const now = await x.look();
    await x.down();
    const way = await x.look();
    must(way.travels > 0 && way.weight !== '600' && way.size > 0, 'on its way at once, no second press', way);
    await x.still();
    const was = await x.look();
    must(was.size < now.size && /as it was/.test(was.tag), 'as it was, and its card says so', { was, now });
    must(way.size > was.size && way.size <= now.size, 'its size was between the two', { way, was, now });
    await x.page.mouse.up();
    await x.still();
    const back = await x.look();
    must(back.size === now.size && back.weight === '600' && !/as it was/.test(back.tag), 'let go, it is as it is', back);
    // let go somewhere else on the page: the same
    await x.down();
    await x.page.waitForTimeout(420);
    await x.page.mouse.move(300, 600);
    await x.page.mouse.up();
    await x.still();
    must((await x.look()).weight === '600', 'let go elsewhere', await x.look());
  });

  await step('pressed, it stays until the next press, with the keyboard too; with less motion nothing travels', async () => {
    const x = await up({ reducedMotion: 'reduce' });
    const b = x.$('.nx-card.open [data-k=cmp]');
    await b.click();
    let c = await x.look();
    must(c.weight !== '600' && c.travels === 0, 'as it was, at once', c);
    await x.page.waitForTimeout(400);
    must((await x.look()).weight !== '600', 'it stays', await x.look());
    await b.click();
    c = await x.look();
    must(c.weight === '600' && c.travels === 0, 'and back', c);
    await b.focus();
    await x.page.keyboard.press('Enter');
    must((await x.look()).weight !== '600', 'by the keyboard', await x.look());
    await x.page.keyboard.press('Enter');
    must((await x.look()).weight === '600', 'and back by the keyboard', await x.look());
  });
};
