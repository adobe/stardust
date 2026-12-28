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
// From a block on the page to a new page that uses a block made of it: what a walk through it showed to be off.
import { boardKit, must, sse, FIELD } from '../next-board.mjs';
import { PAGES_SPACE } from '../harness.mjs';

export default async (h) => {
  const { step, up } = boardKit(h);
  const at = new Date().toISOString();
  const title = (x) => x.page.evaluate(() => document.querySelector('.sl-bd-node[data-id="newpage:t_np1"] iframe')?.contentDocument?.querySelector('main h1')?.textContent || '');
  const thread = { id: 't_np1', kind: 'designer', selector: 'main', offset: { x: 0.5, y: 0 }, label: 'New page', title: 'New page /blocks/winter', createdAt: at, newPage: { path: '/blocks/winter' }, engine: { conv: 1, sub: 1, done: true, at }, entries: [{ id: 'e_np1', author: 'designer', text: 'A page about winter', at }] };
  const page = (id, words, text) => ({ id, author: 'stardust', text, at, newPage: { path: '/blocks/winter', title: 'Winter', description: '', html: `<body><main><div><h1>${words}</h1></div></main></body>`, blocks: [], images: [] } });
  // the page's board with a new page on it that is a draft
  const withDraft = async () => {
    const x = await up('/blocks?sl-variants', { space: PAGES_SPACE, data: async (y) => {
      y.title = 'Winter';
      y.world.threads.push({ ...thread, entries: [...thread.entries, page('e_np2', 'Winter', 'An opening about winter.')] });
      await y.ctx.route('**/api/page/draft', (r) => r.fulfill({ json: { html: `<body><main><div><h1>${y.title}</h1></div></main></body>`, title: 'Winter', path: '/blocks/winter', blocks: [], images: [] } }));
    } });
    await x.board();
    await x.until(() => document.querySelector('.sl-bd-node[data-id="newpage:t_np1"] iframe')?.contentDocument?.querySelector('main h1')?.textContent === 'Winter', null, 40);
    await x.page.evaluate(() => window.__slBoard.select('newpage:t_np1'));
    return x;
  };

  await step('a new page that is a draft is changed by asking: drawn again in its frame, its card reads as a conversation', async () => {
    const x = await withDraft();
    await x.act({ output: 'variants' });
    await x.ask('Make 2 variants of it');
    await x.until(() => /Save it first/.test(document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-ask')?.innerText || ''));
    must(await x.words() === 'Make 2 variants of it' && !(await x.page.evaluate(() => window.t_live['page/change'])), 'variants wait for the page to be saved', await x.words());
    const seat = () => x.page.evaluate(() => { const r = document.querySelector('.sl-bd-node[data-id="newpage:t_np1"]').getBoundingClientRect(); return [Math.round(r.x), Math.round(r.y)]; });
    const before = await seat();
    await x.ask('Say it is a cold winter');
    const live = x.live('page/change');
    await live.up();
    const b = await live.body();
    must(b.threadId === 't_np1' && b.text === 'Say it is a cold winter', 'its own page', b);
    await live.say({ type: 'asked', threadId: 't_np1', entry: { id: 'e_np3', author: 'designer', text: 'Say it is a cold winter', at } });
    await x.page.waitForTimeout(300);
    let c = await x.$('.nx-card.nx-run.open').innerText();
    must(c.indexOf('A page about winter') >= 0 && c.indexOf('A page about winter') < c.indexOf('Say it is a cold winter'), 'the older above', c);
    const now = await x.page.evaluate(() => ({ making: window.__slBoard.nodes().filter((n) => n.state === 'making').map((n) => n.id), ask: document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-ask').innerText }));
    must(!now.making.length && /Changing /.test(now.ask) && !/Planning/.test(now.ask), 'no frame for something new; the ask says what goes on', now);
    must(JSON.stringify(await seat()) === JSON.stringify(before), 'the page stays where it is', [before, await seat()]);
    await h.shot('changing', x.page);
    x.title = 'A cold winter';
    await live.say({ type: 'result', entry: page('e_np4', 'A cold winter', 'The heading says how cold it is.') }, { type: 'revised', page: true, blocks: [] });
    x.world.threads[0] = { ...thread, entries: [...thread.entries, page('e_np2', 'Winter', 'An opening about winter.'), { id: 'e_np3', author: 'designer', text: 'Say it is a cold winter', at }, page('e_np4', 'A cold winter', 'The heading says how cold it is.')] };
    await live.end();
    await x.until(() => document.querySelector('.sl-bd-node[data-id="newpage:t_np1"] iframe')?.contentDocument?.querySelector('main h1')?.textContent === 'A cold winter', null, 40);
    await x.until(() => window.__slNext.run('t_np1') && !window.__slNext.run('t_np1').live, null, 40);
    c = await x.$('.nx-card.nx-run.open').innerText();
    const order = ['A page about winter', 'An opening about winter.', 'Say it is a cold winter', 'The heading says how cold it is.'].map((w) => c.indexOf(w));
    must(order.every((n, i) => n >= 0 && (!i || n > order[i - 1])), 'each answer under its request', [order, c]);
    must((await x.page.locator('.sl-bd-node[data-id^="newpage:"]').count()) === 1, 'one page', null);
    await h.shot('changed', x.page);
  });

  await step('a change that makes nothing leaves the page as it is and says so', async () => {
    const x = await withDraft();
    await x.act({ output: 'variants' });
    await x.ask('Say it is a cold winter');
    const live = x.live('page/change');
    await live.up();
    await live.say({ type: 'asked', threadId: 't_np1', entry: { id: 'e_np3', author: 'designer', text: 'Say it is a cold winter', at } }, { type: 'error', message: 'The model is busy.' });
    await live.end();
    await x.until(() => /The page is as it was: The model is busy/.test(document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-card.nx-run.open')?.innerText || ''), null, 40);
    must(await title(x) === 'Winter', 'as it was', await title(x));
  });

  await step('a new page asked for on a block\'s board is made at once: sent once, in place, its frame an empty page from the start', async () => {
    const x = await up('/blocks?sl-component=teaser', { space: PAGES_SPACE });
    await x.until(() => window.__slBoard?.nodes().some((n) => n.kind === 'block'));
    await x.page.evaluate(() => { window.t_same = true; window.t_bare = null; new MutationObserver(() => { const f = document.querySelector('.sl-bd-node[data-key="plan:newpage"] iframe'); if (f && window.t_bare === null) window.t_bare = !f.parentElement.querySelector('.nx-npw'); }).observe(document.documentElement, { childList: true, subtree: true }); });
    await x.act({ output: 'new-page' });
    await x.ask('A new page about winter');
    await x.until(() => window.__slNext.ask().form === 'new-page');
    await x.$('.nx-ask .nx-ask-path input').fill('/blocks/winter');
    await x.$(FIELD).press('Enter');
    const live = x.live('page/new');
    await live.up();
    const b = await live.body();
    must(b.path === '/blocks/winter' && b.intent === 'A new page about winter' && await x.page.evaluate(() => window.t_same === true), 'sent once, no load', b);
    must((await x.nx('where')).view === 'board' && !/Not sent/.test(await x.$('.nx-ask').innerText()), 'on the page\'s board', await x.nx('where'));
    await live.say({ type: 'thread', thread: { ...thread, engine: { conv: 1, sub: 1, at } } });
    await x.until(() => window.t_bare !== null);
    must(await x.page.evaluate(() => window.t_bare) === false, 'the page it starts from is covered', null);
    await h.shot('empty-page', x.page);
    await x.until(() => document.querySelector('.sl-bd-node[data-key="plan:newpage"] iframe')?.contentDocument?.querySelector('.sl-np-band') && !document.querySelector('.nx-npw'), null, 40);
    await live.end();
  });

  const CH = { id: 't_ch1', kind: 'designer', selector: '.sl-cv-area .teaser', offset: { x: 0.5, y: 0 }, label: 'Teaser', title: 'Teaser', createdAt: at, entries: [{ id: 'e_q', author: 'designer', text: 'A pale panel', at }, { id: 'e_c', author: 'stardust', text: 'A pale panel.', at, proposal: { id: 'p_c', note: 'A pale panel', shown: true, ops: [{ op: 'style', css: '.teaser { background: rgb(220, 230, 250); }' }], reach: { level: 'block', block: 'teaser', classes: [] } } }] };
  const onBlock = async () => {
    const x = await up('/blocks?sl-component=teaser', { data: async (y) => { y.world.threads.push(CH); y.sent = []; await y.ctx.route('**/api/reply', (r) => { y.sent.push(r.request().postDataJSON()); return r.fulfill(sse({ type: 'done' })); }); await y.ctx.route('**/api/route', (r) => r.fulfill({ json: { agent: 'stardust' } })); } });
    await x.until(() => window.__slBoard?.nodes().some((n) => n.kind === 'block'));
    await x.act({ output: 'block' });
    await x.open();
    await x.until(() => window.__slNext.panel().cards.some((c) => c.id === 't_ch1'));
    if (!(await x.card('t_ch1')).open) await x.$('.nx-card', { hasText: 'Teaser' }).first().click();
    await x.until(() => window.__slNext.panel().cards.find((c) => c.id === 't_ch1')?.open);
    return x;
  };
  const went = async (x) => { for (let i = 0; i < 150 && !x.sent.length; i += 1) await x.page.waitForTimeout(100); must(x.sent.length === 1, 'sent', x.sent.length); return x.sent[0]; };

  await step('with the card of a change open on a block\'s board, "make 2 variants" is a request of its own, drawn from the block; a change to it goes on in the card', async () => {
    const x = await onBlock();
    await x.ask('Make 2 variants of this block, each with its own intent');
    const b = await went(x);
    must(b.threadId !== 't_ch1' && b.from === 'block:teaser', 'its own comment, from the block', [b.threadId, b.from, b.reach]);
    const y = await onBlock();
    await y.ask('Make the two panels darker');
    must((await went(y)).threadId === 't_ch1', 'the card goes on', y.sent[0].threadId);
  });

  await step('a block\'s words have the colour they have on its page', async () => {
    const color = (y, q) => y.page.evaluate((s) => { const e = document.querySelector(s); return e ? getComputedStyle(e).color : null; }, q);
    const x = await up('/blocks');
    const want = await color(x, 'main .teaser');
    const y = await up('/blocks?sl-component=teaser');
    await y.until(() => document.querySelector('.sl-cv-area .teaser'));
    must(want && await color(y, '.sl-cv-area .teaser') === want, 'the page\'s', [want, await color(y, '.sl-cv-area .teaser')]);
  });

  await step('an earlier answer: its title ends before the words that follow', async () => {
    const two = { id: 't_two', kind: 'designer', selector: 'main .teaser', offset: { x: 0.5, y: 0 }, label: 'Teaser', title: 'Teaser', createdAt: at, entries: [{ id: 'e_a1', author: 'designer', text: 'Put it in a panel', at }, { id: 'e_r1', author: 'stardust', did: 'Set the teaser in a panel', text: 'Its words keep their place.', at }, { id: 'e_a2', author: 'designer', text: 'Now a softer one', at }, { id: 'e_r2', author: 'stardust', did: 'Softened the panel.', text: 'The panel is paler.', at }] };
    const x = await up('/blocks', { data: async (y) => { y.world.threads.push(two); } });
    await x.open();
    await x.until(() => window.__slNext.panel().cards.some((c) => c.id === 't_two'));
    const card = x.$('.nx-card').filter({ hasText: /Teaser/ }).first();
    if (!/Put it in a panel/.test(await card.innerText())) await card.click();
    const c = await card.innerText();
    must(/Set the teaser in a panel\. Its words keep their place\./.test(c), 'a stop between them', c);
  });

  await step('a block made whole is told by what was made, not by the first values of its rules', async () => {
    const block = { id: 't_mk', kind: 'designer', selector: 'main .teaser', offset: { x: 0.5, y: 0 }, label: 'Teaser', title: 'Teaser', createdAt: at, entries: [{ id: 'e_q2', author: 'designer', text: 'Spin it off', at }, { id: 'e_m', author: 'stardust', text: 'A block that asks if your season ends soon.', at, values: [{ sel: '.teaser', prop: 'line-height', label: 'Line height', from: '1.8', to: '0' }], proposal: { id: 'p_m', note: 'Season ending', shown: true, ops: [{ op: 'style', css: '.teaser { line-height: 1.1; }' }], block: { name: 'teaser', title: 'Season ending', js: '', sample: '<div class="teaser"><div><div>x</div></div></div>' }, reach: { level: 'block', block: 'teaser', classes: [] } } }] };
    const x = await up('/blocks', { data: async (y) => { y.world.threads.push(block); } });
    await x.open();
    await x.until(() => window.__slNext.panel().cards.some((c) => c.id === 't_mk'));
    const c = await x.$('.nx-card').filter({ hasText: /Teaser|Season ending/ }).first().innerText();
    must(/asks if your season ends soon/.test(c) && !/line height/i.test(c), 'its words', c);
  });

  await step('what was asked and not done stands in the card, also when more was said after it', async () => {
    const look = { id: 'e_l', author: 'stardust', text: 'calm: A calm look.', at, proposal: { id: 'p_l', note: 'A calm look', shown: true, ops: [{ op: 'style', css: '.teaser.calm { padding: 40px; }' }], reach: { level: 'variant', block: 'teaser', classes: ['calm'], look: { class: 'calm', note: 'A calm look', from: [] } } } };
    const t = { ...CH, id: 't_nd', entries: [{ id: 'e_a', author: 'designer', text: 'A calm variant, the words made plain', at }, look, { id: 'e_b', author: 'stardust', text: 'One look is made. Not done: the plain words. A look keeps the words: ask for a new block.', at }, { id: 'e_r', author: 'designer', review: true, text: 'Look at the result as drawn and fix what is off.', at }, { id: 'e_s', author: 'stardust', text: 'It is right as it is.', at }] };
    const x = await up('/blocks?sl-component=teaser', { data: async (y) => { y.world.threads.push(t); } });
    await x.until(() => window.__slBoard?.nodes().some((n) => n.id === 'look:teaser:calm'));
    await x.open();
    await x.page.evaluate(() => window.__slBoard.select('look:teaser:calm'));
    await x.until(() => window.__slNext.panel().cards.some((c) => c.id === 't_nd'));
    if (!(await x.card('t_nd')).open) await x.$('.nx-card').first().click();
    await x.$('.nx-card.open .nx-undone').waitFor({ timeout: 8000 });
    const c = await x.$('.nx-card.open').innerText();
    must(/Not done: the plain words\. A look keeps the words: ask for a new block\./.test(c) && c.split('Not done:').length === 2 && /One look is made\./.test(c) && !/It is right as it is/.test(c), 'once, whole; the look at the result, which changed nothing, adds nothing', c);
    await h.shot('not-done', x.page);
  });

  await step('the label over a part stands while it is gone to, and a press on a name in it takes that part', async () => {
    const x = await up('/blocks');
    if (!(await x.$('.nx-bar [data-n=point].on').count())) await x.$('.nx-bar [data-n=point]').click();
    const part = x.page.locator('main .teaser :is(h2, h3, p)').first();
    await part.scrollIntoViewIfNeeded();
    await part.hover();
    const lab = x.$('.xchip.ghost');
    await lab.waitFor();
    const r = await lab.boundingBox();
    const p = await part.boundingBox();
    const seg = await lab.locator('.xseg.k-block').last().boundingBox();
    for (let i = 0; i <= 12; i += 1) await x.page.mouse.move(p.x + 6 + ((seg.x + 8 - p.x - 6) * i) / 12, p.y + 4 + ((seg.y + seg.height / 2 - p.y - 4) * i) / 12);
    const r2 = await lab.boundingBox();
    must(Math.abs(r2.x - r.x) < 1 && Math.abs(r2.y - r.y) < 1, 'it stands', [r, r2]);
    await x.page.mouse.click(seg.x + 8, seg.y + seg.height / 2);
    await x.until(() => window.__slNext.ask().at === 'part');
    must(await x.page.evaluate(() => { const c = document.querySelector('#stardust-host').shadowRoot.querySelector('.xselchip'); return /teaser/i.test(c?.querySelector('[aria-current]')?.textContent || ''); }), 'the block is taken', await x.$('.xselchip').innerText());
  });

  await step('the ask under a part at the foot of the window is clear of the address beside the toolbar', async () => {
    const x = await up('/blocks');
    if (!(await x.$('.nx-bar [data-n=point].on').count())) await x.$('.nx-bar [data-n=point]').click();
    await x.page.evaluate(() => { const n = document.createElement('p'); n.id = 't-low'; n.textContent = 'A part at the foot of the window'; n.style.cssText = `position:absolute;left:12px;margin:0;top:${scrollY + innerHeight - 130}px;z-index:9`; document.querySelector('main').append(n); });
    await x.page.locator('#t-low').click();
    await x.until(() => window.__slNext.ask().at === 'part');
    await x.page.waitForTimeout(400);
    const [a, c] = await x.page.evaluate(() => { const r = document.querySelector('#stardust-host').shadowRoot; return ['.nx-ask', '.nx-where'].map((q) => { const b = r.querySelector(q).getBoundingClientRect(); return { l: b.left, r: b.right, t: b.top, b: b.bottom }; }); });
    must(c.r > c.l && (a.b <= c.t || a.t >= c.b || a.l >= c.r || a.r <= c.l), 'clear of it', [a, c]);
    await h.shot('clear-of-the-address', x.page);
  });
};
