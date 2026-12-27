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
// An answer that stops on a block's board: what had come stays in its frame, the frame not begun shows the block's squares, still, and the words
// and the ways on stand in them.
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
      const t = window.t_thread ||= { id: body.threadId, kind: 'designer', selector: window.__stardustLive.state.threads.find((y) => y.id === body.threadId)?.selector || '.teaser', createdAt: new Date().toISOString(), entries: [{ id: 'e_ask', author: 'designer', text: body.text, at: new Date().toISOString() }] };
      for (const e of l) { if (e.entry) t.entries.push(e.entry); say(e.entry ? { ...e, thread: { ...t, entries: [...t.entries] } } : e); }
    }, evs);
    x.box = (id) => x.page.evaluate((i) => { const el = document.querySelector(`.sl-bd-node[data-id="${i}"]`); const b = el.querySelector('.sl-cv-box'); const c = el.querySelector('.nx-sq'); return { box: b ? [b.offsetWidth, b.offsetHeight] : null, seen: b ? getComputedStyle(b).opacity === '1' && getComputedStyle(b).visibility === 'visible' && getComputedStyle(b).position !== 'absolute' : false, card: c ? [c.offsetWidth, c.offsetHeight] : null, bars: !!el.querySelector('.sl-bd-skel')?.offsetHeight }; }, id);
    return x;
  };
  const plan = (id, name, title) => ({ type: 'result', entry: { id, author: 'stardust', at: new Date().toISOString(), text: title, plan: { name, title, what: `${title}, for those in a hurry` } } });
  const css = (name, more) => `.teaser.${name} { padding: 60px 20px; background: #123; ${more} }`;

  await step('what had come stays; the words and the ways on stand in the frame; gone on with, what was written goes along and nothing is made again', async () => {
    const x = await start();
    await x.page.evaluate(() => window.__slBoard.select('block:teaser'));
    await x.ask('Make 2 variants of it');
    await x.until(() => !!window.t_reply);
    await x.say(plan('e_p1', 'calm', 'Calm'));
    await x.say({ type: 'draft', tool: 'make_look', class: 'calm', callId: 'c1', css: css('calm', 'color: #fff;') });
    await x.page.waitForTimeout(3500);
    await x.say({ type: 'error', message: 'The connection to the model was lost.' });
    await x.page.evaluate(() => window.t_reply.end());
    await x.until(() => window.__slNext.halted().length === 1);
    const [k] = await x.page.evaluate(() => window.__slNext.halted());
    must(k.looks.join() === 'calm' && k.left === 1, 'one half written, one not begun', k);
    // (its squares open on what had come)
    await x.until(() => !document.querySelector('.sl-bd-node[data-id="look:teaser:calm"] .nx-sq'), null, 15);
    const seen = await x.page.evaluate(() => [...document.querySelectorAll('.sl-bd-node.nx-halted')].map((n) => ({ words: n.querySelector('.nx-halt p').textContent, acts: [...n.querySelectorAll('.nx-halt button')].map((b) => b.textContent), tag: n.querySelector('.sl-bd-lbl').innerText, bg: n.querySelector('.teaser') && getComputedStyle(n.querySelector('.teaser')).backgroundColor, squares: !!n.querySelector('.nx-sq canvas') })));
    await h.shot('18b-stopped', x.page);
    must(seen.length === 2 && seen.every((s) => /stopped/.test(s.tag)), 'two frames, and their labels say so', seen);
    const [half, none] = [seen.find((s) => /came is kept/.test(s.words)), seen.find((s) => /before this one came/.test(s.words))];
    must(half?.bg === 'rgb(17, 34, 51)' && none?.squares, 'what had come is drawn, the other is the block in squares', seen);
    must(seen.flatMap((s) => s.acts).join() === 'Start over,Go on from here', 'the ways on, once', seen);
    const card = await x.$('.nx-card.open .nx-need').innerText();
    must(/The answer stopped\./.test(card) && /Go on from here/.test(card) && !/Send again/.test(card), 'the card says the same', card);
    await x.page.evaluate(() => { window.t_reply = null; window.t_thread = null; });
    await x.page.locator('.nx-halt button.fill').click();
    await x.until(() => !!window.t_reply);
    const sent = await x.page.evaluate(() => window.t_reply.body);
    must(sent.text === 'Go on from here.' && sent.partial.asked === 'Make 2 variants of it' && sent.partial.left === 1 && sent.partial.looks[0].class === 'calm' && /padding: 60px/.test(sent.partial.looks[0].css), 'what was written goes along', sent.partial);
    must(!(sent.reach.looks || []).includes('calm'), 'its name is its own still: not sent as a look the block has', sent.reach);
    must(!(await x.page.evaluate(() => window.__slNext.halted().length)) && !(await x.page.locator('.nx-halt').count()), 'the words are gone', null);
    const nodes = await x.page.evaluate(() => window.__slBoard.nodes().filter((n) => n.id !== 'block:teaser').map((n) => n.state));
    must(nodes.length === 2 && nodes.every((s) => s === 'making'), 'both are being made again', nodes);
  });

  await step('nothing had come: the block\'s squares stand there, still; started over, they go, and it is asked as it was', async () => {
    const x = await start();
    await x.page.evaluate(() => window.__slBoard.select('block:teaser'));
    await x.ask('Make 2 variants of it');
    await x.until(() => !!window.t_reply);
    await x.say({ type: 'error', message: 'The connection to the model was lost.' });
    await x.page.evaluate(() => window.t_reply.end());
    await x.until(() => window.__slNext.halted()[0]?.left === 2 && window.__slNext.squares().length === 2 && window.__slNext.squares().every((s) => s.at === 'block'));
    await x.page.waitForTimeout(300);
    await h.shot('18b-nothing-came', x.page);
    const pic = () => x.page.evaluate(() => document.querySelector('.nx-halted .nx-sq canvas').toDataURL());
    const one = await pic();
    await x.page.waitForTimeout(700);
    must(one === await pic(), 'still', null);
    await x.page.evaluate(() => { window.t_reply = null; window.t_thread = null; });
    await x.$('.nx-card.open [data-k=halt-over]').click();
    await x.until(() => !!window.t_reply);
    const sent = await x.page.evaluate(() => window.t_reply.body);
    must(sent.text === 'Make 2 variants of it' && !sent.partial && !(await x.page.locator('.nx-halt').count()), 'over again, as it was asked', sent.text);
  });

  await step('stopped by the person: nothing half made stays, no words of a failure; asked again and lost, it stops as any other', async () => {
    const x = await start();
    await x.page.route('**/api/engine/stop', (r) => r.fulfill({ contentType: 'application/json', body: '{"ok":true}' }));
    await x.page.evaluate(() => window.__slBoard.select('block:teaser'));
    await x.ask('Make 2 variants of it');
    await x.until(() => !!window.t_reply);
    await x.say(plan('e_p1', 'calm', 'Calm'));
    await x.say({ type: 'draft', tool: 'make_look', class: 'calm', callId: 'c1', css: css('calm', 'color: #fff;') });
    const asked = x.page.waitForRequest('**/api/engine/stop');
    await x.$('.nx-ask [data-k=stop]').click();
    await asked;
    await x.page.evaluate(() => window.t_reply.end());
    await x.until(() => !Object.keys(window.__stardustLive.state.working).length);
    await x.until(() => window.__slBoard.nodes().length === 1);
    await x.page.waitForTimeout(500);
    must(!(await x.page.evaluate(() => window.__slNext.halted().length)) && !(await x.page.locator('.nx-halt, .nx-sq').count()), 'nothing stays', await x.page.evaluate(() => window.__slBoard.nodes().map((n) => [n.id, n.state])));
    await x.page.evaluate(() => { window.t_reply = null; });
    await x.page.evaluate(() => window.__slBoard.select('block:teaser'));
    await x.ask('Make 2 variants of it');
    await x.until(() => !!window.t_reply);
    await x.say({ type: 'error', message: 'The connection to the model was lost.' });
    await x.page.evaluate(() => window.t_reply.end());
    await x.until(() => window.__slNext.halted()[0]?.left === 2);
  });
};
