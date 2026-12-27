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
import { OPEN, hand, must } from '../next-hand.mjs';

export default async (h) => {
  const { up, step } = hand(h, '18d');
  await step('the numbers stand at the handles without a pointer on them, each value once, none over another; a long name is whole in its row', async () => {
    const x = await up('/hand');
    await x.at('.hero h1');
    await x.tell('Larger, zz-ulook');
    if (!(await x.panel()).open) await x.$('.nx-bar [data-n=changes]').click();
    await x.page.mouse.move(700, 420);
    await x.page.waitForTimeout(400);
    const said = await x.shadow((root) => [...root.querySelectorAll('.tnh .th')].map((n) => { const p = n.querySelector('.pill'); const r = p.getBoundingClientRect(); return { tk: n.dataset.tk, says: n.classList.contains('says'), swatch: n.classList.contains('swatch'), seen: Number(getComputedStyle(p).opacity), words: p.textContent, l: r.left, r: r.right, t: r.top, b: r.bottom, size: parseFloat(getComputedStyle(p).fontSize) }; }));
    const on = said.filter((n) => n.says);
    must(on.length > 1 && on.every((n) => n.seen > 0.9 && /\d/.test(n.words) && n.size >= 12), 'the numbers, seen', said);
    must(new Set(on.map((n) => n.tk)).size === on.length && !on.some((n) => n.swatch), 'each once, no colour', on);
    must(!on.some((a, i) => on.some((b, j) => j > i && a.l < b.r && a.r > b.l && a.t < b.b && a.b > b.t)), 'none over another', on);
    await x.shot('hands');
    const names = await x.shadow((root, q) => { const l = root.querySelector(`${q} .tnf > label`); l.textContent = 'Panel padding sides'; const all = [...root.querySelectorAll(`${q} .tnf > label`)]; return all.map((e) => [e.textContent, e.scrollWidth <= e.clientWidth + 1, getComputedStyle(e).textOverflow, getComputedStyle(e).whiteSpace]); }, OPEN);
    must(names.length && names.every((n) => n[1] && n[3] === 'normal'), 'whole names', names);
  });
};
