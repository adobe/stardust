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
// A variant of a block that is there waits in squares: the mark, the block as it is, the variant's own structure, then the variant itself, shown as it is.
import { PAGES_SPACE } from '../harness.mjs';
import { boardKit, must } from '../next-board.mjs';

// the answer to a request on a block, said line by line
const replies = () => {
  const real = window.fetch;
  window.fetch = function f(url, o) {
    if (!/\/api\/reply$/.test(String(url?.url || url).split('?')[0])) return real.call(this, url, o);
    let to = null;
    const body = new ReadableStream({ start: (c) => { to = c; } });
    window.t_reply = { body: JSON.parse(o.body), say: (e) => to.enqueue(new TextEncoder().encode(`data: ${JSON.stringify(e)}\n\n`)), end: () => to.close() };
    return Promise.resolve(new Response(body, { headers: { 'content-type': 'text/event-stream' } }));
  };
};

export default async (h) => {
  const { step, up } = boardKit(h);
  const start = async (more = {}) => {
    const x = await up('/blocks?sl-component=teaser', { space: PAGES_SPACE, ...more, data: async (y) => { await y.ctx.addInitScript(replies); } });
    await x.until(() => window.__slBoard?.nodes().some((n) => n.id === 'block:teaser') && !window.__slNext.moving(), null, 8);
    const { until } = x;
    x.until = (fn, arg, s = 8) => until(fn, arg, s);
    x.sq = () => x.page.evaluate(() => window.__slNext.squares());
    x.at = (k, n = 1) => x.until(([w, m]) => window.__slNext.squares().filter((s) => s.at === w).length >= m, [k, n]);
    // (an entry comes with the thread it is in, as the server says it)
    x.say = (...evs) => x.page.evaluate((l) => {
      const { body, say } = window.t_reply;
      const t = window.t_thread ||= { id: body.threadId, kind: 'designer', selector: '.teaser', createdAt: new Date().toISOString(), entries: [{ id: 'e_ask', author: 'designer', text: body.text, at: new Date().toISOString() }] };
      for (const e of l) { if (e.entry) t.entries.push(e.entry); say(e.entry ? { ...e, thread: { ...t, entries: [...t.entries] } } : e); }
    }, evs);
    x.box = (id) => x.page.evaluate((i) => { const el = document.querySelector(`.sl-bd-node[data-id="${i}"]`); const b = el.querySelector('.sl-cv-box'); const c = el.querySelector('.nx-sq'); return { box: b ? [b.offsetWidth, b.offsetHeight] : null, seen: b ? getComputedStyle(b).opacity === '1' && getComputedStyle(b).visibility === 'visible' && getComputedStyle(b).position !== 'absolute' : false, card: c ? [c.offsetWidth, c.offsetHeight] : null, bars: !!el.querySelector('.sl-bd-skel')?.offsetHeight }; }, id);
    return x;
  };
  const plan = (id, name, title) => ({ type: 'result', entry: { id, author: 'stardust', at: new Date().toISOString(), text: title, plan: { name, title, what: `${title}, for those in a hurry` } } });
  const css = (name, more) => `.teaser.${name} { padding: 60px 20px; background: #123; ${more} }`;

  await step('a variant being made: the mark, the block as it is, the variant\'s structure, the variant; then it changes with no effect', async () => {
    const x = await start();
    await x.page.evaluate(() => window.__slBoard.select('block:teaser'));
    await x.ask('Make 2 variants of it');
    await x.until(() => !!window.t_reply);
    await x.at('mark', 2);
    const src = await x.box('block:teaser');
    const [one, two] = (await x.sq()).map((s) => s.id);
    let b = await x.box(one);
    must(b.card && !b.bars && Math.abs(b.card[0] - src.box[0]) < 2 && Math.abs(b.card[1] - src.box[1]) < 3, 'as large as the block it is made from, and no grey bars', [b, src]);
    await h.shot('17a-mark', x.page);
    await x.at('block', 2);
    must((await x.sq()).every((s) => s.from > 8), 'the block\'s parts are read', await x.sq());
    await x.page.waitForTimeout(1700);
    await h.shot('17a-block', x.page);
    // named by the plan: its frame is another element, its squares go on
    await x.say(plan('e_p1', 'teaser-calm', 'Calm'));
    await x.until(() => window.__slBoard.nodes().some((n) => n.id === 'look:teaser:teaser-calm'));
    await x.page.waitForTimeout(200);
    let l = await x.sq();
    must(l.length === 2 && l.find((s) => s.id === 'look:teaser:teaser-calm')?.at === 'block' && l.some((s) => s.id === two) && l.every((s) => s.t > 3000), 'no wait begins again', l);
    b = await x.box('look:teaser:teaser-calm');
    must(b.card && !b.seen && !b.bars, 'the variant is not shown yet', b);
    // its first rules: the squares go to it, then it is there
    await x.say({ type: 'draft', tool: 'make_look', callId: 'c1', class: 'teaser-calm', name: 'Calm', css: css('teaser-calm', '') });
    await x.at('structure');
    await h.shot('17a-structure', x.page);
    await x.at('variant');
    await h.shot('17a-through', x.page);
    await x.until(() => window.__slNext.squares().length === 1);
    b = await x.box('look:teaser:teaser-calm');
    must(b.seen && !b.card, 'the variant itself', b);
    const was = b.box[1];
    await x.say({ type: 'draft', tool: 'make_look', callId: 'c1', class: 'teaser-calm', name: 'Calm', css: css('teaser-calm', 'padding-bottom: 260px;') });
    await x.until(([i, w]) => document.querySelector(`.sl-bd-node[data-id="${i}"] .sl-cv-box`).offsetHeight > w + 10, ['look:teaser:teaser-calm', was]);
    must((await x.sq()).length === 1 && (await x.box('look:teaser:teaser-calm')).seen, 'a change is shown as it is', await x.sq());
    await h.shot('17a-variant', x.page);
    // the request ends without the second: its frame says that it stopped, its squares stand still (18b)
    await x.page.evaluate(() => window.t_reply.end());
    await x.until(() => window.__slNext.halted().length === 1 && !document.querySelector('.sl-bd-node:not(.nx-halted) .nx-sq'), null, 30);
  });

  await step('rules that come before the mark is done wait for it; with reduced motion nothing travels, and it all comes to the same end', async () => {
    const x = await start();
    await x.page.emulateMedia({ reducedMotion: 'reduce' });
    await x.page.evaluate(() => window.__slBoard.select('block:teaser'));
    await x.ask('Make a new variant of it');
    await x.until(() => !!window.t_reply);
    await x.at('mark');
    await x.say(plan('e_p1', 'teaser-calm', 'Calm'), { type: 'draft', tool: 'make_look', callId: 'c1', class: 'teaser-calm', name: 'Calm', css: css('teaser-calm', '') });
    await x.until(() => window.__slBoard.nodes().some((n) => n.id === 'look:teaser:teaser-calm'));
    const l = await x.sq();
    must(l.length === 1 && l[0].at === 'mark' && !(await x.box('look:teaser:teaser-calm')).seen, 'the mark is not cut short', l);
    await x.at('structure');
    await x.until(() => !window.__slNext.squares().length);
    must((await x.box('look:teaser:teaser-calm')).seen, 'the variant', null);
  });
};
