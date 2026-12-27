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
// A draft that was taken away can be put back for a week: by the button that comes with the removal, and under "In progress" (safety fix A2).
import { PAGES_SPACE, T } from '../harness.mjs';
import { boardKit, BOLDER } from '../next-board.mjs';
import { HOME, siteKit, must } from '../next-site.mjs';

export default async (h) => {
  const { step, up } = boardKit(h);
  const there = (x, id) => x.page.evaluate((k) => window.__slNext.board().frames.some((f) => f.id === k), id);

  await step('a draft deleted: "Put back" on the toolbar brings it back where it was; left alone it is under "In progress" for a week, also after a load', async () => {
    const x = await up('/blocks?sl-variants', { space: PAGES_SPACE });
    x.world.week = true;
    await x.board();
    const before = (await x.nx('board')).frames.map((f) => f.id);
    await x.pick(BOLDER);
    const del = x.page.locator('.sl-bd-tools [data-t="del"]');
    must((await del.getAttribute('data-sl-rm'))?.includes(':') && !(await x.page.locator('.sl-bd-tools [data-t]:not([data-t="del"])[data-sl-rm]').count()), 'the control names what it takes away', await del.getAttribute('data-sl-rm'));
    await del.click();
    await x.until((id) => !window.__slNext.board().frames.some((f) => f.id === id), BOLDER);
    const put = x.$('.nx-say .nx-put');
    await put.waitFor({ timeout: T(5) });
    must(await put.innerText() === 'Put back', 'offered at once', await x.$('.nx-say').innerText());
    await h.shot('14j-taken-away', x.page);
    await put.click();
    await x.until((id) => window.__slNext.board().frames.some((f) => f.id === id), BOLDER);
    must(JSON.stringify((await x.nx('board')).frames.map((f) => f.id)) === JSON.stringify(before), 'where it was', (await x.nx('board')).frames.map((f) => f.id));
    await x.pick(BOLDER);
    await del.click();
    await x.until((id) => !window.__slNext.board().frames.some((f) => f.id === id), BOLDER);
    await x.visit('/blocks?sl-variants');
    await x.board();
    must(!(await there(x, BOLDER)), 'gone after a load', null);
    await x.open();
    await x.page.locator('[data-prog="1"]').click();
    const row = x.$('.nx-took');
    await row.waitFor({ timeout: T(5) });
    must(/just now|min ago/.test(await row.innerText()) && /Not my taste/.test(await row.innerText()) && /Taken away this week/.test(await x.$('.nx-prog').innerText()), 'the week\'s list', await x.$('.nx-prog').innerText());
    await h.shot('14j-in-progress', x.page);
    await row.locator('[data-k="put-back"]').click();
    await x.until((id) => window.__slNext.board().frames.some((f) => f.id === id), BOLDER);
    must(!(await x.$('.nx-took').count()), 'and off the list', await x.$('.nx-prog').innerText());
  });

  const site = siteKit(h);
  await site.step('a draft of the design system removed: "Put back" on the toolbar brings it back, by its name', async () => {
    const x = await site.up(`${HOME}?sl-system=ds_made01`, { drafts: ['Calmer', 'Louder'] });
    await x.read();
    const held = [...x.s.drafts];
    x.s.as['design/draft/remove'] = (b) => { x.s.drafts = x.s.drafts.filter((d) => d.id !== b.id); return { json: { back: b.id, drafts: x.s.drafts.map(({ id, name, version, at, by }) => ({ id, name, version, at, by })) } }; };
    x.s.as['design/draft/back'] = (b) => { x.s.drafts = [...held]; return { json: { removed: [], drafts: x.s.drafts.map(({ id, name, version, at, by }) => ({ id, name, version, at, by })) } }; };
    await x.until(() => window.__slNext.site().drafts);
    if (!(await x.page.locator('.sl-bd-menu').count())) await x.sites();
    await x.page.locator('.nx-dft [data-m="more"]').first().click();
    const rm = x.page.locator('.sl-bd-menu [data-m="rm"]');
    await rm.click();
    must((await rm.getAttribute('data-sl-rm')) === 'ds_made02', 'the control names what it takes away', await rm.getAttribute('data-sl-rm'));
    await rm.click();
    await x.until(() => window.__slNext.site().drafts.length === 1);
    const put = x.$('.nx-say .nx-put');
    await put.waitFor({ timeout: T(5) });
    must(/Louder/.test(await x.$('.nx-say').innerText()), 'by its name', await x.$('.nx-say').innerText());
    await put.click();
    await x.until(() => window.__slNext.site().drafts.length === 2);
    must(x.s.of('design/draft/back').length === 1 && x.s.of('design/draft/back')[0].id === 'ds_made02', 'the one that was taken away', x.s.of('design/draft/back'));
  });
};
