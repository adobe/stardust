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
// "This" is what is selected on a block's board (I2): the look framed there, with its own code, before what the open card made last.
import { boardKit, must, same, sse } from '../next-board.mjs';

export default async (h) => {
  const { step, up } = boardKit(h);
  const at = new Date().toISOString();
  const made = (cls, css) => ({ id: `e_${cls}`, author: 'stardust', text: `${cls}: a look.`, at, node: `look:teaser:${cls}`, from: 'block:teaser', proposal: { id: `p_${cls}`, note: `The ${cls} look`, shown: true, ops: [{ op: 'style', css }], reach: { level: 'variant', block: 'teaser', classes: [cls], look: { class: cls, note: `The ${cls} look`, from: [] } } } });
  const T1 = { id: 't_lk1', kind: 'designer', selector: 'main .teaser', offset: { x: 0.5, y: 0 }, label: 'Teaser', title: 'Teaser', createdAt: at, entries: [{ id: 'e_q', author: 'designer', text: 'Two looks of it', at }, made('night', '.teaser.night { background: rgb(10, 20, 60); }'), made('dawn', '.teaser.dawn { background: rgb(250, 220, 200); }')] };
  const board = async () => {
    const x = await up('/blocks?sl-component=teaser', { data: async (y) => { y.world.threads.push(T1); y.sent = []; await y.ctx.route('**/api/reply', (r) => { y.sent.push(r.request().postDataJSON()); return r.fulfill(sse({ type: 'done' })); }); await y.ctx.route('**/api/route', (r) => r.fulfill({ json: { agent: 'stardust' } })); } });
    await x.until(() => window.__slBoard?.nodes().some((n) => n.id === 'look:teaser:night') && window.__slBoard.nodes().some((n) => n.id === 'look:teaser:dawn'));
    return x;
  };
  const went = async (x, n = 1) => { for (let i = 0; i < 150 && x.sent.length < n; i += 1) await x.page.waitForTimeout(100); must(x.sent.length === n, 'sent', x.sent.length); return x.sent.at(-1); };

  await step('come with the card of another part open: the block\'s frame pressed, the ask is about the block, and the request has a card of its own', async () => {
    const x = await board();
    await x.page.evaluate((when) => {
      document.querySelector('main').insertAdjacentHTML('afterbegin', '<div class="section"><h1>Another part</h1></div>');
      const { state } = window.__stardustLive;
      state.threads.push({ id: 't_far', kind: 'designer', selector: 'main h1', offset: { x: 0.5, y: 0 }, label: 'Heading', createdAt: when, entries: [{ id: 'e_far', author: 'designer', text: 'Smaller', at: when }] });
      state.open = 't_far';
      state.exp.add('t_far');
      window.Stardust.use({ name: 'next-draw', setup: (kit) => { kit.render(); return {}; } });
    }, at);
    await x.page.locator('.sl-bd-node[data-id="block:teaser"]').click();
    await x.until(() => window.__slNext.ask().about === 'page');
    await x.ask('Make a calmer variant of it');
    const sent = await went(x);
    must(sent.threadId !== 't_far' && sent.reach.canvas === 'teaser' && sent.from === 'block:teaser', 'it goes to the block', { thread: sent.threadId, reach: sent.reach?.level, canvas: sent.reach?.canvas, from: sent.from });
  });

  await step('a look selected, its card open, another look made after it: "a copy of this" is of the look selected, with its own code', async () => {
    const x = await board();
    await x.page.evaluate(() => window.__slBoard.select('look:teaser:night'));
    await x.act({ output: 'block' });
    await x.page.waitForTimeout(400);
    const a = await x.nx('ask');
    must(a.label.length === 1 && /night/i.test(a.label[0]), 'the ask says its name', a);
    await h.shot('selected', x.page);
    await x.ask('a copy of this as a new block');
    const b = await went(x);
    must(b.reach.look?.class !== 'dawn' && same(b.reach.own, ['night']) && b.reach.picked?.class === 'night' && /10, 20, 60/.test(b.reach.picked.css) && b.from === 'look:teaser:night', 'that look', [b.reach.level, b.reach.own, b.reach.look, b.reach.picked, b.from]);
    must(/class="[^"]*\bnight\b/.test(b.target.html) && !/\bdawn\b/.test(b.target.html), 'as its frame draws it', b.target.html.slice(0, 200));
  });

  await step('a change asked with a look selected is of that look, in the card that made it, not of the whole block; with nothing selected it is of the block', async () => {
    const x = await board();
    await x.page.evaluate(() => window.__slBoard.select('look:teaser:dawn'));
    await x.act({ output: 'block' });
    await x.ask('make the titles bigger');
    const b = await went(x);
    must(b.reach.level === 'variant' && b.reach.look?.class === 'dawn', 'the look', [b.reach.level, b.reach.look]);
    must(b.threadId === 't_lk1', 'its card', b.threadId);
    const y = await board();
    await y.page.evaluate(() => window.__slBoard.select(null));
    await y.act({ output: 'block' });
    await y.ask('make the titles bigger');
    const c = await went(y);
    must(!c.reach.picked, 'none selected', c.reach.picked);
  });

  // a second look made from the first, in a card of its own; and what a run answers, when it puts the first right
  const T2 = { id: 't_lk2', kind: 'designer', selector: '#sl-cv-look-night .teaser', offset: { x: 0.5, y: 0 }, label: 'Teaser', title: 'Teaser', createdAt: at, entries: [{ id: 'e_q2', author: 'designer', text: 'the icons do not show', at }, { ...made('night-2', '.teaser.night-2 { color: rgb(1, 2, 3); }'), from: 'look:teaser:night' }] };
  T2.entries[1].proposal.reach.look.from = ['night'];
  const two = async () => {
    const x = await up('/blocks?sl-component=teaser', { data: async (y) => { y.world.threads.push(structuredClone(T1), structuredClone(T2)); y.sent = [];
      await y.ctx.route('**/api/elements/replace', (r) => { const b = r.request().postDataJSON(); y.sent.push(b); if (y.no) return r.fulfill({ status: 409, json: { error: y.no } });
        const t = structuredClone(T1), u = structuredClone(T2); const old = t.entries.find((e) => e.id === 'e_night'), by = u.entries[1];
        const pr = { ...old.proposal, id: 'p_over', ops: [...old.proposal.ops, { op: 'style', css: '.teaser.night { color: rgb(1, 2, 3); }' }], replaces: ['p_night', 'p_night-2'] };
        for (const e of [old, by]) Object.assign(e.proposal, { replacedBy: 'p_over', shown: false });
        const entry = { id: 'e_over', author: 'stardust', text: '"Night 2" took the place of "Night".', at: new Date().toISOString(), node: 'look:teaser:night', from: 'block:teaser', proposal: pr }; t.entries.push(entry); y.world.threads.splice(0, 9, t, u);
        return r.fulfill({ json: { change: { proposalId: 'p_over', threadId: t.id, ...pr.reach, ops: pr.ops, node: entry.node, from: entry.from, shown: true, at: entry.at }, entry, threads: [t, u] } }); }); } });
    await x.until(() => window.__slBoard?.nodes().some((n) => n.id === 'look:teaser:night-2'));
    return x;
  };
  const sees = (x) => x.page.evaluate(() => { const r = document.querySelector('#stardust-host').shadowRoot; const ns = window.__slNext.board(); return { sel: ns.sel, frames: ns.frames.map((f) => f.id.split(':').at(-1)), its: ns.frames.find((f) => f.id === ns.sel)?.card, open: r.querySelector('.nx-card.open')?._tid || null, tool: document.querySelector('.sl-bd-tools:not([hidden]) .nx-rpl')?.textContent || '', color: getComputedStyle(document.querySelector('#sl-cv-look-night .teaser') || document.body).color }; });

  await step('a look made from another says which one it would replace; it takes its place, name and number, and Undo brings both back, after a load too', async () => {
    const x = await two();
    await x.page.evaluate(() => window.__slBoard.select('look:teaser:dawn'));
    must((await sees(x)).tool === '', 'nothing to replace: it is made from the block', await sees(x));
    await x.page.evaluate(() => window.__slBoard.select('look:teaser:night-2'));
    must(/^Replace night$/i.test((await sees(x)).tool), 'it names the one that goes', await sees(x));
    await h.shot('replace', x.page);
    await x.page.locator('.sl-bd-tools .nx-rpl').click();
    await x.until(() => !window.__slBoard.nodes().some((n) => n.id === 'look:teaser:night-2'));
    must(x.sent.length === 1 && x.sent[0].node === 'look:teaser:night' && x.sent[0].by === 'look:teaser:night-2', 'asked once', x.sent);
    let s = await sees(x);
    must(s.sel === 'look:teaser:night' && s.color === 'rgb(1, 2, 3)' && s.frames.includes('dawn') && !s.tool, 'in its place', s);
    await x.visit('/blocks?sl-component=teaser');
    await x.until(() => window.__slBoard?.nodes().some((n) => n.id === 'look:teaser:night'));
    await x.page.evaluate(() => window.__slBoard.select('look:teaser:night'));
    await x.open();
    await x.page.locator('#stardust-host .nx-card.open [data-k=undo]').click({ timeout: 6000 });
    await x.until(() => window.__slBoard.nodes().some((n) => n.id === 'look:teaser:night-2'));
    s = await sees(x);
    must(s.color !== 'rgb(1, 2, 3)', 'as it was', s);
  });

  await step('refused, both stay and the reason is said', async () => {
    const x = await two();
    x.no = 'One of them was changed on another page.';
    await x.page.evaluate(() => window.__slBoard.select('look:teaser:night-2'));
    await x.page.locator('.sl-bd-tools .nx-rpl').click();
    await x.until(() => /Not replaced: One of them was changed on another page/.test(`${document.querySelector('#stardust-host').shadowRoot.textContent}`));
    const s = await sees(x);
    must(s.frames.includes('night') && s.frames.includes('night-2'), 'both', s);
  });

  await step('the frame selected and the open card are the same look, whichever of the two is pressed', async () => {
    const x = await two();
    await x.open();
    await x.page.evaluate(() => window.__slBoard.select('look:teaser:night'));
    await x.page.waitForTimeout(400);
    let s = await sees(x);
    must(s.open === 't_lk1' && s.its === 't_lk1', 'its card', s);
    await x.page.locator('#stardust-host .nx-card:not(.open)', { hasText: /night 2/i }).first().click({ position: { x: 60, y: 40 }, timeout: 6000 });
    await x.page.waitForTimeout(500);
    s = await sees(x);
    must(s.open === 't_lk2' && s.sel === 'look:teaser:night-2', 'its frame', s);
  });
};
