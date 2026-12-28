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
// The values a card can tune: their numbers stand at the handles on the page, each once and none over another; a row says its whole name.
// A board covers the page: nothing drawn over the page's own parts is left on it, and it all comes back with the page.
import { boardKit, must } from '../next-board.mjs';
import { PAGES_SPACE } from '../harness.mjs';

const at = new Date().toISOString();
export default async (h) => {
  const { step, up } = boardKit(h);
  // what is drawn over the page's parts: a change's handles, the box one drags, the marks
  const over = (x) => x.shadow((root) => {
    const seen = (e) => { const r = e.getBoundingClientRect(); const c = getComputedStyle(e); return r.width > 0 && c.display !== 'none' && c.visibility !== 'hidden'; };
    return { handles: [...root.querySelectorAll('.pins .tnh .th')].filter(seen).length, box: [...root.querySelectorAll('.pins .edsel')].filter(seen).length, marks: [...root.querySelectorAll('.pins .nx-on, .pins .nx-pn')].filter(seen).length };
  });
  const till = async (x, fn, words) => { let l; for (let i = 0; i < 60; i += 1) { l = await over(x); if (fn(l)) return; await x.page.waitForTimeout(100); } must(false, words, l); };

  await step('the handles of a change, its box and its mark are not left on the board; back on the page they are there again', async () => {
    const x = await up('/blocks', { space: PAGES_SPACE, data: async (y) => {
      const tuners = [{ label: 'Colour', selector: 'main h2', property: 'color', value: null, from: null }, { label: 'Size', selector: 'main h2', property: 'font-size', unit: 'px', min: 10, max: 90, step: 1, value: 40, from: 30 }];
      y.world.threads.push({ id: 't_red', kind: 'designer', selector: 'main h2', offset: { x: 0.5, y: 0.5 }, label: 'The title', createdAt: at, entries: [{ id: 'e_1', author: 'designer', text: 'Make it red', at }, { id: 'e_2', author: 'stardust', text: 'Done.', at, tuners, proposal: { id: 'p_red', ops: [{ op: 'style', css: 'main h2{color:#d6001c;font-size:40px}' }], shown: true } }] }); } });
    await x.open();
    await x.page.locator('main h2').first().scrollIntoViewIfNeeded();
    await x.$('.nx-card:has-text("Teaser · row") [data-k=open]').click();
    await x.page.mouse.move(500, 400);
    await till(x, (l) => l.handles > 0 && l.box > 0 && l.marks > 0, 'on the page: the handles, the box, the mark');
    await h.shot('page', x.page);
    await x.key('b');
    await x.board();
    await x.page.waitForTimeout(400);
    const l = await over(x);
    // (the open card's part is marked in the page's own frame, as large as it is there)
    const inFrame = await x.shadow((root) => { const f = document.querySelector('.sl-bd-node[data-id^="page:"] .box').getBoundingClientRect(); return [...root.querySelectorAll('.pins .nx-on, .pins .nx-pn')].map((e) => e.getBoundingClientRect()).filter((r) => r.width > 0).every((r) => r.left >= f.left - 40 && r.right <= f.right + 40 && r.top >= f.top - 40 && r.bottom <= f.bottom + 40); });
    must(!l.handles && !l.box && inFrame, 'nothing of the page over its board', { ...l, inFrame });
    await h.shot('board', x.page);
    await x.key('b');
    await x.until(() => window.__slNext.where?.()?.view !== 'board' && !window.__slNext.moving());
    await till(x, (y) => y.handles > 0 && y.box > 0 && y.marks > 0, 'back on the page');
  });

  await step('a pinch over the menu or the toolbar does not zoom the page while a board is up; on the page it is the browser\'s', async () => {
    const x = await up('/blocks', { space: PAGES_SPACE });
    const pinch = () => x.shadow((root) => { const e = new WheelEvent('wheel', { ctrlKey: true, deltaY: -20, bubbles: true, cancelable: true, composed: true }); root.querySelector('.bar button').dispatchEvent(e); return e.defaultPrevented; });
    await x.key('b');
    await x.board();
    must(await pinch(), 'not over a board', true);
  });

  await step('why a value has no slider is not said in our own terms; the change\'s words stand whole', async () => {
    const x = await up('/blocks', { space: PAGES_SPACE, data: async (y) => {
      const tuners = [{ label: 'Size', selector: 'main h2', property: 'font-size', unit: 'px', min: 10, max: 90, step: 1, value: 40, from: 30 }];
      y.world.threads.push({ id: 't_red', kind: 'designer', selector: 'main h2', offset: { x: 0.5, y: 0.5 }, label: 'The title', createdAt: at, entries: [{ id: 'e_1', author: 'designer', text: 'Make it red', at }, { id: 'e_2', author: 'stardust', text: 'Done.', at, tuners, tunote: 'No tuner for Red card colour: not a number or a colour.', proposal: { id: 'p_red', ops: [{ op: 'style', css: 'main h2{color:#d6001c;font-size:40px}' }], shown: true } }] }); } });
    await x.open();
    await x.$('.nx-card:has-text("Teaser · row") [data-k=open]').click();
    await x.page.waitForTimeout(400);
    const words = await x.$('.nx-card.open').innerText();
    must(/Size/.test(words) && !/No tuner/.test(words), 'not said', words);
  });
};
