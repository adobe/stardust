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
// A block's board: the white room round the block, inside its frame, is the block. A press there chooses the block, and it is called by its own name
// in the pill, in the ask and on the card, never by the page the board was opened from.
import { boardKit, must } from '../next-board.mjs';

export default async (h) => {
  const { step, up } = boardKit(h);
  const at = new Date().toISOString();
  // a card made before this was right: its part is the frame's room itself
  const OLD = { id: 't_old', kind: 'designer', selector: '#sl-cv-0', offset: { x: 0.5, y: 0 }, label: 'Home', title: 'Home', createdAt: at, entries: [{ id: 'e_q', author: 'designer', text: 'A pale panel', at }, { id: 'e_c', author: 'stardust', text: 'Done.', at, proposal: { id: 'p_old', rationale: 'Pale', ops: [{ op: 'style', css: '#sl-cv-0 .teaser { opacity: .9; }' }] } }] };
  const onBlock = async (data) => {
    const x = await up('/blocks?sl-component=teaser', { data });
    await x.until(() => window.__slBoard?.nodes().some((n) => n.kind === 'block') && document.querySelector('.sl-cv-area .teaser'));
    await x.page.evaluate(() => document.querySelector('.sl-cv-area').style.setProperty('padding-left', '300px', 'important'));
    await x.page.waitForTimeout(600);
    return x;
  };
  const says = (x) => x.page.evaluate(() => { const r = document.querySelector('#stardust-host').shadowRoot; const t = (q) => r.querySelector(q)?.textContent.trim() || ''; return { hover: t('.xhovchip'), sel: t('.xselchip'), grey: r.querySelector('.nx-ask textarea')?.placeholder || '', labs: [...r.querySelectorAll('.nx-ask-lab')].map((e) => e.textContent) }; });

  await step('a press in the white room chooses the block', async () => {
    const x = await onBlock();
    if (!(await x.$('.nx-bar [data-n=point].on').count())) await x.$('.nx-bar [data-n=point]').click();
    const b = await x.page.locator('.sl-cv-area').first().boundingBox();
    const own = await x.page.locator('.sl-cv-area .teaser').first().boundingBox();
    const p = [b.x + Math.min(60, (own.x - b.x) / 2), b.y + b.height / 2];
    must(own.x - p[0] > 10, 'the press is beside the block', { b, own, p });
    await x.page.mouse.move(p[0], p[1], { steps: 4 });
    await x.$('.xhovchip').waitFor();
    must((await says(x)).hover === 'Teaser', 'under the pointer', await says(x));
    await x.page.mouse.click(...p);
    await x.$('.xselchip').waitFor();
    const s = await says(x);
    must(s.sel === 'Teaser' && !/Section|Home|Blocks/.test(JSON.stringify(s)), 'selected', s);
    const o = await x.$('.xsel').boundingBox();
    must(Math.abs(o.x - own.x) < 2 && Math.abs(o.width - own.width) < 2, 'the outline is the block\'s', { o, own });
    await h.shot('chosen', x.page);
  });

  await step('a card made at the room itself is called by the block\'s name, and its part keeps its gold outline', async () => {
    const x = await onBlock(async (y) => { y.world.threads.push(OLD); });
    await x.open();
    await x.until(() => window.__slNext.panel().cards.some((c) => c.id === 't_old'));
    if (!(await x.card('t_old')).open) await x.$('.nx-card').filter({ hasText: 'Done.' }).first().click();
    await x.until(() => window.__slNext.panel().cards.find((c) => c.id === 't_old')?.open);
    const t = await x.$('.nx-card.open').innerText();
    must(/Teaser/.test(t) && !/Home|Blocks/.test(t), 'the card', t);
    must(/Teaser/.test((await says(x)).grey), 'the ask', await says(x));
    await x.$('.nx-tg').first().waitFor();
    const o = await x.page.evaluate(() => { const r = document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-tg').getBoundingClientRect(); return { x: r.x, y: r.y + r.height }; });
    const own = await x.page.locator('.sl-cv-area .teaser').first().boundingBox();
    must(Math.abs(o.x - own.x) < 3 && Math.abs(o.y - own.y) < 5, 'the outline', { o, own });
    await h.shot('card', x.page);
  });
};
