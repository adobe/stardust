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
// Step 3d: "Get started" while something is made: a new block, two ways, from its own words to "ready"; and one that ends while the person looks elsewhere.
import { BLOCKS, HOME, must, siteKit } from '../next-site.mjs';

const AS = { 'site/progress': { json: { unsaved: [], saved: [], partial: false } }, 'design/blocks': { json: { site: 'made/up', blocks: BLOCKS } } };
const CARD = '.nx-first:not(.gone)';

export default async (h) => {
  const kit = siteKit(h);
  const { step } = kit;
  // a new block's board with the guide at its second step; the two replies are held until the test lets them go
  const up = async () => {
    const x = await kit.up(null, { as: AS });
    x.made = [];
    x.held = [];
    await x.ctx.route('**/api/threads*', async (r) => { if (r.request().method() === 'POST') x.made.push(r.request().postDataJSON()); await r.fallback(); });
    await x.ctx.route('**/api/ask/route', (r) => r.fulfill({ json: { act: { output: 'element', text: r.request().postDataJSON().text } } }));
    await x.ctx.route('**/api/block/pick', (r) => r.fulfill({ json: { picked: r.request().postDataJSON().name } }));
    await x.ctx.route('**/api/reply', async (r) => {
      const b = r.request().postDataJSON();
      const i = x.held.length;
      const name = await new Promise((ok) => { x.held[i] = ok; });
      const at = new Date().toISOString();
      const twin = x.made.find((t) => t.twin?.n === i + 1)?.twin;
      const entry = { id: `e_${name}`, author: 'stardust', at, text: 'Made.', proposal: { id: `p_${name}`, ops: [], shown: true, reach: { level: 'block', block: name }, block: { name, title: name, ...(twin ? { twin } : {}), js: 'export default function decorate() {}', sample: `<div class="${name}"><div><div>The ${name}</div></div></div>`, contract: {} } } };
      const thread = { id: b.threadId, kind: 'designer', selector: '#sl-cv-new', createdAt: at, ...(twin ? { twin } : {}), entries: [{ id: `d_${name}`, author: 'designer', at, text: b.text }, entry] };
      await r.fulfill({ contentType: 'text/event-stream', body: `data: ${JSON.stringify({ type: 'result', thread, entry })}\n\n` }).catch(() => {});
    });
    x.sent = async (n) => { for (let i = 0; i < 100 && x.held.filter(Boolean).length < n; i += 1) await x.page.waitForTimeout(50); return x.held.length; };
    x.says = (re) => x.until(([s]) => new RegExp(s).test(document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-first:not(.gone)')?.innerText || ''), [re.source]);
    x.first = () => x.page.evaluate(() => ({ step: window.__slNext.first.step, done: window.__slNext.first.done, made: window.__slNext.first.made }));
    await x.visit(`${HOME}?sl-new-block`);
    await x.until(() => !!document.getElementById('sl-cv-new') && !window.__slNext.moving());
    await x.page.evaluate(() => window.__slNext.first.start(3, { kind: 'block' }));
    await x.says(/Say what the block is for/);
    return x;
  };

  await step('a new block: its words put in the ask and not sent; made two ways, one picked, that is enough: done, and kept under what was made', async () => {
    const x = await up();
    await x.$(`${CARD} [data-g=use]`).click();
    await x.says(/Press the arrow/);
    must(x.held.length === 0, 'sent by itself', x.held.length);
    await x.$('.nx-ask .nx-send').click();
    must(await x.sent(2) === 2, 'two ways', x.held.length);
    await x.says(/Your block is being made/);
    await h.shot('guide-block-making', x.page);
    x.held[0]('tides');
    x.held[1]('moon');
    await x.says(/Both are ready/);
    await h.shot('guide-block-ready', x.page);
    await x.$(`${CARD} [data-g=enough]`).click();
    await x.says(/Your block is on its board/);
    const f = await x.first();
    must(f.done.includes(3) && f.made.length === 1, 'done, and one thing made', f);
  });

  await step('a block that ends while the usage data is looked at: said in one line, the third thing done, and the fourth stays where it is', async () => {
    const x = await up();
    await x.$(`${CARD} [data-g=use]`).click();
    await x.says(/Press the arrow/);
    await x.$('.nx-ask .nx-send').click();
    await x.sent(2);
    await x.says(/Look at the usage data meanwhile/);
    await x.$(`${CARD} [data-g=data]`).click();
    await x.until(() => window.__slNext.first.step.at === 4 && window.__slNext.first.step.behind);
    x.held[0]('tides');
    x.held[1]('moon');
    await x.until(() => window.__slNext.first.done.includes(3));
    await x.until(() => /Your new block is ready/.test(document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-hint')?.innerText || ''));
    await h.shot('guide-block-ready-meanwhile', x.page);
    const f = await x.first();
    must(f.step.at === 4 && !f.step.behind && f.made.length === 1, 'still at the fourth', f);
  });
};
