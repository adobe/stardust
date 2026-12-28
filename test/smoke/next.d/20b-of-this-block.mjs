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
// What was pointed at goes with the request: variants "of this block" are made on that block's board; of the page, with the block told to the
// run. What was guessed stands first in the card, during the work and after it, and after a load.
import { boardKit, must, sse, FIELD } from '../next-board.mjs';
import { PAGES_SPACE } from '../harness.mjs';

export default async (h) => {
  const { step, up, RUN } = boardKit(h);
  const point = async (x, q) => { if (!(await x.$('.nx-bar [data-n=point].on').count())) await x.$('.nx-bar [data-n=point]').click(); await x.page.locator(q).first().click(); await x.page.waitForTimeout(300); };

  await step('"2 variants of this block", with the block pointed at: its own board opens and the request is sent there', async () => {
    const x = await up('/blocks', { space: PAGES_SPACE, data: async (y) => { y.sent = []; await y.ctx.route('**/api/reply', (r) => { y.sent.push(r.request().postDataJSON()); return r.fulfill(sse({ type: 'done' })); }); await y.ctx.route('**/api/ask/route', (r) => { y.asked = r.request().postDataJSON(); return r.fallback(); }); } });
    await point(x, 'main .teaser');
    await x.ask('make 2 variants of this block');
    await x.until(() => /sl-component=teaser/.test(location.href));
    for (let i = 0; i < 120 && !x.sent.length; i += 1) await x.page.waitForTimeout(100);
    must(x.asked?.selected?.block === 'teaser' && x.asked.selected.whole === true && /A teaser/.test(x.asked.selected.label), 'the block, told to who reads the request', x.asked?.selected);
    must(x.sent.length === 1 && x.sent[0].text === 'make 2 variants of this block' && x.sent[0].block === 'teaser' && x.sent[0].reach?.canvas === 'teaser', 'sent once, on its board', x.sent.map((b) => [b.text, b.block, b.reach && Object.keys(b.reach)]));
    await h.shot('block', x.page);
  });

  await step('"3 variants" with a part of a block pointed at: of that block, with the part told; never of the page unless the words say so', async () => {
    const x = await up('/blocks', { space: PAGES_SPACE, data: async (y) => { y.sent = []; await y.ctx.route('**/api/reply', (r) => { y.sent.push(r.request().postDataJSON()); return r.fulfill(sse({ type: 'done' })); }); } });
    await point(x, 'main .teaser h2');
    await x.ask('make 3 variants');
    await x.until(() => /sl-component=teaser/.test(location.href));
    for (let i = 0; i < 120 && !x.sent.length; i += 1) await x.page.waitForTimeout(100);
    must(x.sent.length === 1 && x.sent[0].text === 'make 3 variants' && x.sent[0].reach?.canvas === 'teaser' && x.sent[0].about?.block === 'teaser' && /h2/.test(x.sent[0].about.selector), 'on its board, with the part', x.sent.map((b) => [b.text, b.about, b.reach && Object.keys(b.reach)]));
  });

  await step('the same asked later, in the comment of a change that block has: its board and a comment of its own; the change stays, with nothing added', async () => {
    const at = new Date().toISOString();
    let go = null;
    const held = new Promise((ok) => { go = ok; });
    const T = { id: 't_red1', kind: 'designer', selector: 'main .teaser', offset: { x: 0.5, y: 0 }, label: 'Teaser', title: 'Teaser', createdAt: at, entries: [{ id: 'e_r1', author: 'designer', text: 'make it red', at }, { id: 'e_r2', author: 'stardust', text: 'Made it red.', at, proposal: { id: 'p_r1', note: 'Made it red.', shown: true, ops: [{ op: 'style', css: 'main .teaser { color: rgb(214, 0, 28); }' }] } }] };
    const x = await up('/blocks', { space: PAGES_SPACE, data: async (y) => { y.world.threads.push(T); y.sent = []; await y.ctx.route('**/api/reply', async (r) => { y.sent.push(r.request().postDataJSON()); await held; return r.fulfill(sse({ type: 'done' })); }); } });
    await point(x, 'main .teaser');
    await x.ask('make two variants of this block: one with its parts side by side, one calmer');
    await x.until(() => /sl-component=teaser/.test(location.href));
    for (let i = 0; i < 120 && !x.sent.length; i += 1) await x.page.waitForTimeout(100);
    await x.page.waitForTimeout(500);
    const works = await x.page.evaluate(() => window.__slNext.panel().cards.filter((c) => c.kind === 'working').map((c) => c.id));
    must(works.length === 1 && works[0] !== 't_red1', 'only the new one is at work', works);
    go();
    must(x.sent.length === 1 && x.sent[0].reach?.canvas === 'teaser' && x.sent[0].threadId !== 't_red1', 'sent once, on its board, in a comment of its own', x.sent.map((b) => [b.text, b.threadId, b.reach]));
    must(await x.page.evaluate(() => window.__stardustLive.state.threads.find((t) => t.id === 't_red1')?.entries.length) === 2, 'the change stays as it was', null);
  });

  await step('both the block and the page asked for: the page\'s run knows the block, and the card says first what was guessed', async () => {
    const x = await up('/blocks', { space: PAGES_SPACE });
    await point(x, 'main .teaser h2');
    await x.ask('make 2 variants of this block and then build 2 new variants of this page with them');
    await x.until(() => !!document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-opts b'));
    await x.$('.nx-opts [data-k=opt]').first().click();
    const live = x.live();
    await live.up();
    const b = await live.body();
    must(b.about?.block === 'teaser' && b.about.selector && b.n === 2 && /both were asked for, new looks of the Teaser block/.test(b.assumed?.[0]), 'told to the run', { about: b.about, assumed: b.assumed, n: b.n });
    const r = RUN('fffff6', 'two', { names: ['One', 'Two'] });
    r.thread.variants.assumed = b.assumed;
    r.plans.plans.assumed = 'the two looks go one in each page';
    await live.say({ type: 'thread', thread: r.thread }, { type: 'result', entry: r.plans });
    await x.until(() => /both were asked for/.test(window.__slNext.panel().cards.find((c) => c.id === 'run:t_fffff6')?.guess));
    const c = await x.card('run:t_fffff6');
    must(c.guess.startsWith('Assumed: both were asked for'), 'first, while it works', c.guess);
    await h.shot('guess', x.page);
    await live.say({ type: 'result', entry: r.made[0] }, { type: 'result', entry: r.made[1] }, { type: 'set', set: r.set });
    x.world.sets.push(r.set);
    x.world.threads.push(r.done());
    await live.end();
    await x.until(() => !window.__slNext.run('t_fffff6').live, null, 70);
    const y = await up('/blocks?sl-variants', { space: PAGES_SPACE, data: async (z) => { z.world.sets.push(r.set); z.world.threads.push(r.done()); } });
    await y.board();
    await y.open();
    const at = await y.shadow((root) => [...root.querySelectorAll('.nx-card')].findIndex((n) => n._tid === 'run:t_fffff6'));
    await y.$('.nx-card').nth(at).locator('[data-k=run-open]').click();
    await y.until(() => window.__slNext.panel().cards.find((n) => n.id === 'run:t_fffff6')?.open);
    const z = await y.card('run:t_fffff6');
    must(/both were asked for.*; the two looks go one in each page\.$/.test(z.guess), 'after a load, with what its maker guessed', z.guess);
  });
};
