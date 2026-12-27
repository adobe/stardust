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
// Four faults the comparison of the two builds found, each seen again before it was mended (X1): the panel closed leaves nothing selected; the quick
// edit shows its card; a change by hand that was taken back is not counted nor saved; a question that is skipped leaves no empty card.
import { hand, must } from '../next-hand.mjs';

export default async (h) => {
  const { up, step } = hand(h, '14g');
  const ask = (x) => x.page.evaluate(() => window.__slNext.ask());

  await step('the panel closed by the person leaves nothing selected, the ask above the toolbar; words not sent stay at their part', async () => {
    const x = await up();
    await x.at('.hero h1');
    await x.tell('Larger, zz-usize');
    const close = () => x.$('.nx-panel [aria-label*="Close"]').first().click();
    await close();
    await x.page.waitForTimeout(300);
    must((await ask(x)).at === 'bar' && !(await x.panel()).open && !(await x.card()), 'nothing selected', [await ask(x), await x.panel()]);
    await x.at('.hero h1');
    must((await x.panel()).open || (await ask(x)).at !== 'bar', 'selected again by a click', await ask(x));
  });

  await step('the quick edit with the panel closed: its card is there', async () => {
    const x = await up();
    await x.at('.hero h1');
    must(!(await x.panel()).open, 'the panel is closed', await x.panel());
    await x.$('.nx-quick').click();
    await x.until(() => window.__slNext.panel().open && window.__slNext.panel().cards.some((c) => c.open), 'its card');
  });

  await step('words changed by hand and taken back are nothing to save, and not one of the parts changed', async () => {
    const x = await up('/hand', { expose: 'ch: () => ({ parts: nxVersParts(), ids: nxVersPatches().length, dirty: edited() })' });
    await x.type('.hero h1', 'Fifty is where it starts');
    await x.page.keyboard.press('Enter');
    await x.page.waitForTimeout(700);
    let c = await x.do((n) => n.ch());
    must(c.parts === 1 && c.dirty, 'changed', c);
    await x.page.keyboard.press('ControlOrMeta+z');
    await x.page.waitForTimeout(700);
    c = await x.do((n) => n.ch());
    must(!c.parts && !c.ids && !c.dirty, 'taken back', c);
  });

  await step('a comment that never got a request is no card', async () => {
    const x = await up('/hand', { expose: 'empty: () => { const t = S.threads[0]; S.threads.push({ ...t, id: "t_empty", draft: false, entries: [], selector: ".second h2" }); S.open = null; render(); return nxList().map((y) => y.id); }' });
    await x.at('.hero h1');
    await x.tell('Larger, zz-usize');
    const l = await x.do((n) => n.empty());
    must(l.length === 1 && l[0] !== 't_empty', 'no empty card', l);
  });
};
