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
// Select on a page's board: a part inside a frame is chosen as on the page. In the page's own frame it is the page's part, asked about at the part;
// in a variant's frame it is that variant, and the words say the part. At another scale, and as the board moves, the outline stays on the part.
import { PAGES_SPACE } from '../harness.mjs';
import { boardKit, must, sse, FIELD } from '../next-board.mjs';

export default async (h) => {
  const { step, up } = boardKit(h);
  const board = async (data) => {
    const x = await up('/blocks?sl-variants', { space: PAGES_SPACE, data });
    await x.board();
    x.root = (fn, arg) => x.page.evaluate(([f, a]) => (new Function('r', 'a', `return (${f})(r, a)`))(document.querySelector('#stardust-host').shadowRoot, a), [String(fn), arg]);
    // where a part of a frame is, in the window
    x.at = (id, q) => x.page.evaluate(([i, s]) => {
      const fr = document.querySelector(`.sl-bd-node[data-id="${i}"] .box iframe:last-of-type`);
      const b = fr.getBoundingClientRect(); const k = b.width / fr.offsetWidth; const r = fr.contentDocument.querySelector(s)?.getBoundingClientRect();
      return r && { x: b.left + r.left * k, y: b.top + r.top * k, width: r.width * k, height: r.height * k, k };
    }, [id, q]);
    x.ids = await x.page.evaluate(() => window.__slBoard.nodes().map((n) => [n.kind, n.id]));
    if (!(await x.$('.nx-bar [data-n=point].on').count())) await x.$('.nx-bar [data-n=point]').click();
    return x;
  };
  // the board brought closer, with that part under the pointer
  const closer = async (x, id, q) => {
    for (let i = 0; i < 14; i += 1) {
      const r = await x.at(id, q);
      if (r.k > 0.6) break;
      await x.page.mouse.move(r.x + 20, r.y + r.height / 2);
      await x.page.keyboard.down('Control');
      await x.page.mouse.wheel(0, -40);
      await x.page.keyboard.up('Control');
      await x.page.waitForTimeout(60);
    }
    await x.page.waitForTimeout(500);
    return x.at(id, q);
  };
  const ready = (x, id, q) => x.until(([i, s]) => document.querySelector(`.sl-bd-node[data-id="${i}"]:not(.waiting,.building,.unstyled) .box iframe:last-of-type`)?.contentDocument?.querySelector(s), [id, q], 40);
  const near = (a, b, d = 3) => ['x', 'y', 'width', 'height'].every((k) => Math.abs(a[k] - b[k]) <= d);
  const mid = (r) => [r.x + Math.min(30, r.width / 2), r.y + r.height / 2];
  const H = 'main .teaser h2, main h1, main h2';

  await step('the page\'s own frame: the part under the pointer, chosen, asked about; its outline follows the board and stays with its card', async () => {
    const x = await board(async (y) => { y.sent = []; await y.ctx.route('**/api/reply', (r) => { y.sent.push(r.request().postDataJSON()); return r.fulfill(sse({ type: 'done' })); }); });
    const id = x.ids.find(([k]) => k === 'page')[1];
    await ready(x, id, H);
    await x.page.waitForTimeout(1200);
    let r = await x.at(id, H);
    must(await x.page.evaluate((i) => getComputedStyle(document.querySelector(`.sl-bd-node[data-id="${i}"] .box`)).cursor, id) === 'default', 'the pointer is an arrow', null);
    await x.page.mouse.move(...mid(r), { steps: 3 });
    await x.$('.xhovchip').waitFor();
    let o = await x.$('.xhov').boundingBox();
    must(r.k < 0.3 && o.height > r.height * 2 && o.height >= 12, 'seen from far, what is big enough to aim at', { o, r });
    await h.shot('far', x.page);
    r = await closer(x, id, H);
    await x.page.mouse.move(...mid(r), { steps: 3 });
    await x.page.waitForTimeout(150);
    o = await x.$('.xhov').boundingBox();
    must(near(o, r), 'under the pointer', { o, r });
    await x.page.mouse.click(...mid(r));
    await x.until(() => window.__slNext.ask().at === 'part');
    o = await x.$('.xsel').boundingBox();
    must(near(o, r) && !(await x.nx('board')).sel, 'chosen', { o, r });
    await h.shot('chosen', x.page);
    await x.page.mouse.move(700, 200);
    await x.page.mouse.wheel(0, 60);
    await x.page.waitForTimeout(400);
    r = await x.at(id, H);
    o = await x.$('.xsel').boundingBox();
    must(near(o, r), 'it moves with the board', { o, r });
    await x.$(FIELD).fill('Make it bigger');
    await x.$(FIELD).press('Enter');
    for (let i = 0; i < 100 && !x.sent.length; i += 1) await x.page.waitForTimeout(100);
    const t = await x.page.evaluate((i) => { const y = window.__stardustLive.state.threads.find((z) => z.id === i); return y && { selector: y.selector, tag: document.querySelector(y.selector)?.localName }; }, x.sent[0]?.threadId);
    must(/^h[12]$/.test(t?.tag || ''), 'the page\'s own part', [x.sent, t]);
    await x.$('.nx-tg').first().waitFor();
    await x.page.waitForTimeout(500);
    r = await x.at(id, H);
    const g = await x.$('.nx-tg').first().boundingBox();
    must(Math.abs(g.x - r.x) < 3 && Math.abs(g.y + g.height - r.y) < 5, 'gold round it while its card is open', { g, r });
    await h.shot('asked', x.page);
  });

  await step('a variant\'s frame: the ask names the part and the variant, and the request says both', async () => {
    const x = await board();
    const id = x.ids.find(([k]) => k === 'variant')[1];
    await ready(x, id, 'main h1, main h2, main p');
    await x.page.waitForTimeout(1500);
    const Q = 'main h1, main h2, main p';
    let r = await x.at(id, Q);
    if (r.x > 1300 || r.x < 60) { await x.page.mouse.move(640, 560); await x.page.mouse.wheel(r.x - 400, 0); await x.page.waitForTimeout(400); }
    r = await closer(x, id, Q);
    await x.page.mouse.move(...mid(r), { steps: 3 });
    await x.$('.xhovchip').waitFor();
    await x.page.mouse.click(...mid(r));
    await x.$('.nx-ask-lab.sel').waitFor();
    await x.page.waitForTimeout(700);
    must(r.k > 0.6 && Math.abs((await x.at(id, Q)).k - r.k) < 0.01, 'the board stays where it was brought', [r, await x.at(id, Q)]);
    const lab = await x.$('.nx-ask-lab.sel').innerText();
    const name = await x.page.evaluate((i) => window.__slBoard.nodes().find((n) => n.id === i).name, id);
    must((await x.nx('board')).sel === id && lab.includes(name), 'the label', [lab, name]);
    const o = await x.$('.xsel').boundingBox();
    must(near(o, r), 'its outline', { o, r });
    await h.shot('variant', x.page);
    await x.act({ output: 'variants', n: 1 });
    await x.ask('Make it bigger');
    await x.live().up();
    const b = await x.live().body();
    must(/“.+”: Make it bigger/.test(b.followUp || '') && JSON.stringify(b).includes(id.split('/').pop()), 'what is sent', b);
    must(!(await x.$('.xsel').count()), 'let go once sent', null);
  });

  await step('Escape and the label\'s cross let the part go; with Select off a frame is moved as before', async () => {
    const x = await board();
    const id = x.ids.find(([k]) => k === 'variant')[1];
    const Q = 'main h1, main h2, main p';
    await ready(x, id, Q);
    await x.page.waitForTimeout(1500);
    let r = await x.at(id, Q);
    if (r.x > 1300 || r.x < 60) { await x.page.mouse.move(640, 560); await x.page.mouse.wheel(r.x - 400, 0); await x.page.waitForTimeout(400); }
    r = await closer(x, id, Q);
    await x.page.mouse.click(...mid(r));
    await x.$('.nx-ask-lab.sel button[data-k=offpart]').click();
    must(!(await x.$('.xsel').count()) && (await x.nx('board')).sel === id, 'the cross: the variant stays chosen', await x.nx('board'));
    await x.$('.nx-bar [data-n=point].on').click();
    must(await x.page.evaluate((i) => getComputedStyle(document.querySelector(`.sl-bd-node[data-id="${i}"] .box`)).cursor, id) === 'grab', 'a hand again', null);
    await x.page.mouse.move(...mid(r), { steps: 3 });
    must(!(await x.$('.xhov').count()), 'nothing is outlined', null);
  });
};
