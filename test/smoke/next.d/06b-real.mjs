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
// Step 6, after the first runs with the real model: words that said something untrue (why nothing was made, what a card is about, whose words
// stand in it), Compare beside the panel, tools that stand behind the toolbar.
import { PAGES_SPACE } from '../harness.mjs';
import { boardKit, must } from '../next-board.mjs';

export default async (h) => {
  const { step, up, RUN } = boardKit(h);

  await step('a run that made nothing says the reason the server gave, not that no variant was made', async () => {
    const x = await up('/blocks?sl-variants', { space: PAGES_SPACE });
    await x.board();
    await x.act({ output: 'variants', n: 1 });
    const r = RUN('ddddd5', 'Calmer', { names: ['Calmer page'] });
    await x.ask('Calmer');
    const live = x.live();
    await live.up();
    const why = { id: 'e_why', author: 'stardust', at: new Date().toISOString(), text: 'The draft was refused: it asks for a block that this site does not have.' };
    const thread = { ...r.thread, entries: [...r.thread.entries, why] };
    x.world.threads.push(thread);
    await live.say({ type: 'thread', thread: r.thread }, { type: 'result', entry: why, thread });
    await live.end();
    await x.until(() => window.__slNext.run('t_ddddd5') && !window.__slNext.run('t_ddddd5').live, null, 60);
    const words = await x.$('.nx-card.open').innerText();
    must(/Nothing was made/.test(words) && /asks for a block that this site does not have/.test(words) && !/No variant was made/.test(words), 'why', words);
    await h.shot('nothing-made', x.page);
    await x.ctx.close();
  });

  await step('a new block’s board: the panel, its card and the ask say a new block, not the page; Stardust’s look at what it made is not a request of the person’s', async () => {
    const line = '  /* ---------- next: the ground ---------- (docs/NEXT.md) */\n';
    const source = await (await fetch(`${h.api}/overlay.js`)).text();
    const x = await up('/blocks?sl-new-block=1', { space: PAGES_SPACE, data: async (y) => { await y.ctx.addInitScript(() => { try { localStorage.setItem('sl:nx-one-way', '1'); } catch {} }); await y.ctx.route('**/overlay.js', (r) => r.fulfill({ contentType: 'text/javascript; charset=utf-8', body: source.replace(line, () => `${line}window.t_review = () => reply(S.threads.at(-1), 'Look at the result as drawn and fix what is off.', [], { review: { images: [], findings: ['A row spills'] } });\n`) })); } });
    await x.act({ output: 'block', named: false, block: 'tides', fresh: true });
    // (made in one way, by the person's own switch: two ways are two requests, and which one is answered first would be chance)
    let go = null;
    let sent = 0;
    await x.ctx.route('**/api/reply', async (r) => {
      const b = r.request().postDataJSON();
      sent += 1;
      await new Promise((ok) => { go = ok; });
      const entry = { id: `e_${b.text.length}`, author: 'stardust', at: new Date().toISOString(), text: 'Which tides do you mean?' };
      await r.fulfill({ contentType: 'text/event-stream', body: `data: ${JSON.stringify({ type: 'result', thread: { id: b.threadId, kind: 'designer', selector: '#sl-cv-new', createdAt: entry.at, entries: [{ id: 'd_1', author: 'designer', at: entry.at, text: 'A block with the tides' }, entry] }, entry })}\n\n` }).catch(() => {});
    });
    await x.until(() => document.getElementById('sl-cv-new'));
    await x.ask('A block with the tides');
    await x.until(() => window.__slNext.panel().open && window.__slNext.panel().cards.some((c) => c.kind === 'working'));
    for (let i = 0; i < 50 && !go; i += 1) await x.page.waitForTimeout(100);
    const says = async () => ({ title: await x.$('.nx-panel .nx-title').innerText(), card: await x.$('.nx-card.open .nx-tag b').innerText(), ask: await x.$('.nx-ask-top').first().innerText() });
    let s = await says();
    must(/^Changes/.test(s.title) && s.card === 'New block' && !/Part|Blocks/.test(s.ask), 'a new block', s);
    must(sent === 1, 'one request', sent);
    go();
    go = null;
    await x.$('.nx-card.open').getByText('Which tides do you mean?').waitFor();
    await x.page.evaluate(() => { window.t_review(); });
    await x.until(() => window.__slNext.panel().cards.some((c) => c.kind === 'working'));
    for (let i = 0; i < 50 && !go; i += 1) await x.page.waitForTimeout(100);
    s = await x.$('.nx-card.open').innerText();
    must(!/Look at the result as drawn/.test(s) && /A block with the tides/.test(s), 'the person’s words only', s);
    go();
    await x.ctx.close();
  });

  await step('a block’s board: a card says what it made; Compare ends at the panel; a frame low on the board has no tools behind the toolbar, and one picked from the panel is brought up', async () => {
    const x = await up('/eds?sl-component=cards', { space: PAGES_SPACE });
    await x.board();
    await x.open();
    const c = (await x.nx('panel')).cards.find((y) => y.id === 't_d');
    must(c.sum === '3 things made', 'what it made', c);
    await x.pick('look:cards-editorial:airy');
    await x.page.locator('.sl-bd-tools [data-t="compare"]').click();
    const at = () => x.page.evaluate(() => { const r = document.querySelector('.sl-bd-cmp').getBoundingClientRect(); const b = document.querySelector('.sl-bd-cmp .x').getBoundingClientRect(); const p = document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-panel').getBoundingClientRect(); return { right: r.right, cross: b.right, panel: p.width ? p.left : innerWidth }; });
    let a = await at();
    must(a.right <= a.panel && a.cross < a.panel, 'beside the panel', a);
    await h.shot('compare', x.page);
    await x.key('c');
    await x.until(() => !window.__slNext.panel().open);
    a = await at();
    must(a.right === a.panel, 'the whole width once it is shut', a);
    await x.page.locator('.sl-bd-cmp .x').click();
    const tools = () => x.page.locator('.sl-bd-tools').evaluate((t) => ({ hidden: t.hidden || getComputedStyle(t).visibility === 'hidden', top: t.getBoundingClientRect().top }));
    must(!(await tools()).hidden, 'its tools', await tools());
    await x.page.evaluate(() => { const b = window.__slBoard.state; b.view.y += innerHeight; window.dispatchEvent(new Event('resize')); window.__slBoard.select(b.sel); });
    must((await tools()).hidden, 'out of sight: none', await tools());
    await x.ctx.close();
  });
};
