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
// What a change used: its colours, each tied to its place in a small picture of the result; one that is not seen there at rest is said to be so.
import { OPEN, hand, must } from '../next-hand.mjs';

export default async (h) => {
  const { up, step } = hand(h, '18c');
  await step('a colour that is on the part is tied to its place, one that is not is listed apart; pointed at, its place stands out', async () => {
    const x = await up('/hand', { expose: 'render' });
    await x.at('.hero h1');
    await x.tell('Larger, zz-ulook');
    if (!(await x.panel()).open) await x.$('.nx-bar [data-n=changes]').click();
    const ink = await x.css('.hero h1', 'color');
    await x.do((own, c) => {
      const S = window.__stardustLive.state;
      const t = S.threads.find((k) => k.id === S.open);
      const i = t.entries.findIndex((e) => e.proposal);
      t.entries.splice(i, 0, { id: 'e_used', author: 'ai', text: '', at: Date.now(), plan: { name: 'larger', intent: 'Larger', swatches: [{ name: 'heading-ink', value: c }, { name: 'spare-pink', value: '#ff00d4' }] } });
      own.render();
    }, ink);
    await x.until((q) => !!document.querySelector('#stardust-host').shadowRoot.querySelector(`${q} .nx-use .pic`), 'the picture', OPEN);
    const see = () => x.shadow((root, q) => { const u = root.querySelector(`${q} .nx-use`); return { tied: [...u.querySelectorAll('li')].map((l) => l.textContent.trim()), ties: u.querySelectorAll('.ties path').length, apart: u.querySelector('.few')?.textContent || '', at: u.classList.contains('at'), wide: u.querySelector('.pic').getBoundingClientRect().width <= u.getBoundingClientRect().width + 1 }; }, OPEN);
    let u = await see();
    must(u.tied.length === 1 && /heading-ink/.test(u.tied[0]) && u.ties >= 1 && u.wide, 'tied to its place', u);
    must(/spare-pink/.test(u.apart) && !/heading-ink/.test(u.apart), 'the other apart', u);
    await x.shot('used');
    await x.$(`${OPEN} .nx-use li`).first().hover();
    u = await see();
    must(u.at, 'its place stands out', u);
  });
};
