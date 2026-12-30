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
// A request goes where the ask said it would: each way to ask, on the board of a block made in Stardust and around it; what it is for is
// settled as it is sent, whatever board comes up while it is on its way.
import { BLOCKS, FIELD, HOME, must, siteKit } from '../next-site.mjs';

const AS = { 'site/progress': { json: { unsaved: [], saved: [], partial: false } }, 'design/blocks': { json: { site: 'made/up', blocks: BLOCKS } } };
const CARD = '.nx-first:not(.gone)';
const at = new Date().toISOString();
const made = (name) => ({ id: `e_${name}`, author: 'stardust', at, text: 'Made.', proposal: { id: `p_${name}`, ops: [], shown: true, reach: { level: 'new-block' }, block: { name, title: name, css: `.${name}{color:rgb(1, 2, 3)}`, js: 'export default function decorate() {}', sample: `<div class="${name}"><div><div>One of the ${name}</div></div></div>`, contract: {} } } });

export default async (h) => {
  const kit = siteKit(h);
  const { step } = kit;
  const up = async (where) => {
    const x = await kit.up(null, { as: AS, local: { 'sl:nx-one-way': '1' } });
    x.got = [];
    x.answers = []; // what the next requests make, by name; with none left a request is taken and not answered
    x.act = { output: 'element' };
    x.hold = null; // the reading of the words, held until the test lets it go
    await x.ctx.route('**/api/ask/route', async (r) => { const { text } = r.request().postDataJSON(); await x.hold; await r.fulfill({ json: { act: { ...x.act, text } } }).catch(() => {}); });
    await x.ctx.route('**/api/reply', async (r) => {
      const b = r.request().postDataJSON();
      x.got.push({ text: b.text, thread: b.threadId, level: b.reach?.level, block: b.reach?.block ?? null, made: b.reach?.newBlock ? b.reach.newBlock.name : undefined, look: b.reach?.look?.class });
      const name = x.answers.shift();
      if (!name) return;
      const entry = name === '-' ? null : made(name);
      const thread = { id: b.threadId, kind: 'designer', selector: '#sl-cv-new', createdAt: at, entries: [{ id: `d_${name}`, author: 'designer', at, text: b.text }, ...(entry ? [entry] : [])] };
      await r.fulfill({ contentType: 'text/event-stream', body: `data: ${JSON.stringify(entry ? { type: 'result', thread, entry } : { type: 'error', message: 'It stopped.' })}\n\n` }).catch(() => {});
    });
    x.sent = async (n) => { for (let i = 0; i < 120 && x.got.length < n; i += 1) await x.page.waitForTimeout(50); return x.got[n - 1]; };
    x.quiet = async (n) => { await x.page.waitForTimeout(700); return x.got.length === n; };
    x.holds = () => x.$(FIELD).getAttribute('placeholder');
    x.note = async () => (await x.$('.nx-ask').innerText()).replace(/\s+/g, ' ');
    x.empty = () => x.until(() => !!document.getElementById('sl-cv-new') && !window.__slNext.moving() && !new URLSearchParams(location.search).get('sl-component'));
    x.board = (name) => x.until((n) => new URLSearchParams(location.search).get('sl-component') === n && window.__slBoard.nodes().some((y) => y.id === `block:${n}`) && !window.__slNext.moving(), name);
    x.to = async (name) => { await x.nav(); await x.page.locator(`.nx-nav [data-n=block][data-i="${name}"]`).first().click(); };
    // a block made here, on its own board
    x.steps = async () => {
      await x.visit(`${HOME}?sl-new-block`);
      await x.empty();
      x.answers.push('steps');
      await x.ask('The steps to begin');
      await x.board('steps');
      await x.page.waitForTimeout(300);
      x.got.length = 0;
    };
    if (where) await x.visit(where);
    return x;
  };

  await step('on the board of a block not made yet, what is typed is read as words about that block', async () => {
    const x = await up();
    const read = [];
    x.page.on('request', (r) => { if (/ask\/route$/.test(r.url())) read.push(r.postDataJSON()); });
    await x.visit(`${HOME}?sl-new-block`);
    await x.empty();
    await x.ask('How to begin: three steps, each with a number');
    await x.sent(1);
    must(read.length === 1 && read[0].where === 'board-block' && read[0].empty === true, 'said to the reading', read);
  });

  await step('on the board of a block made here, the ask changes that block; the guide sends one to a new block\'s board first', async () => {
    const x = await up();
    await x.steps();
    must(/another change to steps/i.test(await x.holds()), 'the ask says so', await x.holds());
    await x.ask('Larger numbers');
    let g = await x.sent(1);
    must(g.made === 'steps', 'a change of it', g);
    await x.page.evaluate(() => window.__slNext.first.start(3, { kind: 'block' }));
    await x.until(() => /Press New, then Block/.test(document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-first:not(.gone)')?.innerText || ''));
    must(!(await x.$(`${CARD} [data-g=use]`).count()), 'no words to use here');
    await x.nav();
    await x.page.locator('.nx-nav [data-n="new"]').click();
    await x.empty();
    await x.$(`${CARD} [data-g=use]`).click();
    must(/new block is for/.test(await x.holds()), 'the new block\'s ask', await x.holds());
    await x.$('.nx-ask .nx-send').click();
    g = await x.sent(2);
    must(g.made === null && g.level === 'new-block', 'a block of its own', g);
  });

  await step('"Make a new block…" on a block\'s board: a new block\'s board, the words in its ask, sent by the next press; words about the block that is there stay there', async () => {
    const x = await up();
    await x.steps();
    await x.ask('Make a new block with the prices');
    await x.empty();
    must(await x.words() === 'Make a new block with the prices' && await x.quiet(0), 'its words, not sent', [await x.words(), x.got]);
    must(/A new block has a board of its own/.test(await x.note()), 'why', await x.note());
    await h.shot('23b-new-block', x.page);
    await x.$('.nx-ask .nx-send').click();
    let g = await x.sent(1);
    must(g.made === null && g.text === 'Make a new block with the prices', 'a block of its own', g);
    const is = (l) => x.page.evaluate((y) => y.map((v) => window.__slNext.asksBlock(v)), l);
    must((await is(['Make a new block with the prices', 'another block for the team', 'Please add a separate pricing block', 'I want a new block'])).every(Boolean), 'asks for one');
    must(!(await is(['Make this new block darker', 'A new variant of the block', 'Spin Steps off into a new block called Path', 'A new headline for the block', 'Add another step to this block', 'Another direction for Steps'])).some(Boolean), 'does not');
    // and on a block of the site
    x.got.length = 0;
    await x.visit(`${HOME}?sl-component=quote`);
    await x.board('quote');
    await x.ask('Make a new block with the prices');
    await x.empty();
    must(await x.quiet(0), 'nothing sent to the quote', x.got);
  });

  await step('sent again: a new block that was not made is asked for again as a new one, never as a change of the block that is open', async () => {
    const x = await up(`${HOME}?sl-new-block`);
    await x.empty();
    x.answers.push('-');
    await x.ask('A block with the tides');
    const { thread } = await x.sent(1);
    await x.until((id) => !window.__stardustLive.state.working[id], thread);
    // (the answer's own words are read after the page has them: waited for, so they are not taken for a problem later)
    for (let i = 0; i < 100 && !h.problems.some((p) => /It stopped/.test(p)); i += 1) await x.page.waitForTimeout(50);
    h.problems.splice(0, h.problems.length, ...h.problems.filter((p) => !/It stopped/.test(p)));
    await x.nav();
    await x.page.locator('.nx-nav [data-n="new"]').click();
    await x.empty();
    x.answers.push('steps');
    await x.ask('The steps to begin');
    await x.board('steps');
    await x.page.evaluate((id) => window.__slNext.again(id), thread);
    const g = await x.sent(3);
    must(g.thread === thread && g.level === 'new-block' && g.made === null, 'a new one', g);
  });

  await step('a comment about a part of the page, answered while a block made here is on the board, stays about that part', async () => {
    const x = await up();
    await x.steps();
    await x.page.evaluate((when) => { const S = window.__stardustLive.state; S.threads.push({ id: 't_head', kind: 'designer', selector: 'main h1', label: 'Heading', offset: { x: 0.5, y: 0.5 }, createdAt: when, entries: [{ id: 'd_h', author: 'designer', at: when, text: 'A shorter heading' }, { id: 'e_h', author: 'stardust', at: when, text: 'Which one?' }] }); }, at);
    await x.page.evaluate(() => window.__slNext.askIn('t_head', 'The first'));
    const g = await x.sent(1);
    must(g.thread === 't_head' && g.level !== 'new-block' && g.made === undefined, 'about the heading', g);
  });

  await step('another board comes up while the words are read: they are given back, and nothing goes to the block that is there now', async () => {
    const x = await up();
    await x.visit(`${HOME}?sl-component=quote`);
    await x.board('quote');
    let go;
    x.hold = new Promise((ok) => { go = ok; });
    await x.ask('Shorter quotes');
    await x.to('cards');
    await x.board('cards');
    go();
    await x.until(() => /another board came up/.test(document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-ask').innerText));
    must(await x.words() === 'Shorter quotes' && await x.quiet(0), 'its words are back', [await x.words(), x.got]);
  });
};
