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
// Words that only ask to go somewhere go there at once (I1); a question is answered whatever is open (I3); no usage data is said before a run (D3).
import { hand, must, FIELD } from '../next-hand.mjs';
import { siteKit, HOME } from '../next-site.mjs';
import { boardKit, sse } from '../next-board.mjs';
import { SEEDED } from '../seed-pages.mjs';
import { PAGES_SPACE } from '../harness.mjs';

export default async (h) => {
  const PAGE = '/ask-me';
  const { step, up } = hand(h, '14a');
  const where = (x) => x.page.evaluate(() => window.__slNext.where());
  const there = (x, name) => x.until((n) => new URLSearchParams(location.search).get('sl-component') === n && window.__slNext.where().view === 'board' && !window.__slNext.moving(), `the board of ${name}`, name);
  const none = (x) => x.calls.filter((c) => ['threads', 'reply', 'answer', 'variants/make'].includes(c.route)).map((c) => c.route);

  await step('a block pointed at, "open this block in the canvas": its board, no card made and no model asked', async () => {
    const x = await up(PAGE);
    await x.at('.hero h1');
    await x.send('open this block in the canvas');
    await there(x, 'hero');
    must(!none(x).length && !(await x.page.evaluate(() => window.__stardustLive.state.threads.length)), 'nothing was made', none(x));
    must(await x.$(FIELD).inputValue() === '', 'the ask is empty', await x.$(FIELD).inputValue());
    const blocks = x.$('.nx-crumbs [data-nx-blocks]');
    must(await x.page.locator('.nx-crumbs [data-nx-blocks]').count() === 1 || await blocks.count() === 1, '"Blocks" in the address can be pressed');
    await x.shot('block');
  });

  await step('said with nothing pointed at: the page\'s board, a block by its name; one that is not there is said, the words kept', async () => {
    const x = await up(PAGE);
    await x.ctx.route('**/api/variants/data', (r) => r.fulfill(sse({ type: 'result' })));
    await x.send('open this page in the canvas');
    await x.until(() => window.__slNext.where().view === 'board' && !window.__slNext.moving(), 'the page\'s board');
    must(!/sl-component/.test(x.page.url()), 'the page\'s own', x.page.url());
    await x.send('open the zz weather block');
    await x.until(() => /No block named/.test(document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-ask').innerText), 'it is said');
    must(await x.$(FIELD).inputValue() === 'open the zz weather block', 'the words are kept', await x.$(FIELD).inputValue());
    await x.send('open the cards block');
    await there(x, 'cards');
    must(!none(x).length, 'nothing was made', none(x));
  });

  await step('at a draft at full size, "Back to the board" stands in words and goes there', async () => {
    const b = boardKit(h);
    const x = await b.up('/blocks?sl-variants', { space: PAGES_SPACE });
    await x.board();
    const id = `variant:${SEEDED.quoteFirst}`;
    await x.pick(id);
    await x.page.locator('.sl-bd-tools [data-t=open]').click();
    await x.until(() => window.__slNext.where().view === 'full' && !window.__slNext.moving() && !!window.__slNext.draft());
    const back = x.$('.nx-where .nx-back');
    must(await back.innerText() === 'Back to the board', 'in words', await back.innerText());
    must(await back.evaluate((e) => e.scrollWidth <= e.clientWidth + 1), 'whole');
    await h.shot('back', x.page);
    await back.click();
    await x.board();
  });

  await step('usage data named and none there: one question before the run; "Bring the data first" opens its place, the words wait', async () => {
    const b = boardKit(h);
    const x = await b.up('/ask-me?sl-variants');
    await x.board();
    let made = 0;
    await x.ctx.route('**/api/variants/make', (r) => { made += 1; return r.fulfill(sse({ type: 'done' })); });
    const words = 'build 3 variants of this page for the 3 most important audiences from the usage data';
    await x.ask(words);
    await x.until(() => /Guess three audiences, or bring the data first/.test(document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-q')?.innerText || ''));
    await h.shot('no-data', x.page);
    await x.$('.nx-q button:has-text("Bring the data first")').first().click();
    await x.until(() => document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-ask textarea').value.startsWith('build 3 variants'));
    must(!made && await x.page.evaluate(() => window.__slNext.signals().on), 'the data\'s place is open, nothing was made', made);
    await h.shot('bring-data', x.page);
  });

  await step('a question with a draft of the design system open is answered, with the draft as a fact; nothing is asked of the draft', async () => {
    const s = siteKit(h);
    const x = await s.up(null, { drafts: ['Calmer'] });
    const asked = [];
    await x.ctx.route('**/api/answer', (r) => { asked.push(r.request().postDataJSON()); const at = new Date().toISOString(); const t = { id: 't_q1', kind: 'answer', selector: 'main', label: 'This page', createdAt: at, entries: [{ id: 'e_1', author: 'designer', text: 'which blocks use red the most?', at }] }; const e = { id: 'e_2', author: 'stardust', text: 'Hero, five times.', at, answer: { about: 'site', first: 'Hero, five times.', facts: [], sources: [], show: null } }; return r.fulfill(sse({ type: 'thread', thread: t }, { type: 'result', entry: e, thread: { ...t, about: 'site', entries: [...t.entries, e] } })); });
    await x.visit(`${HOME}?sl-system=ds_made01`);
    await x.read();
    await x.$(FIELD).fill('which blocks use red the most?');
    await x.$(FIELD).press('Enter');
    await x.until(() => /Hero, five times/.test(document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-panel').innerText));
    must(asked.length === 1 && asked[0].project === 'ds_made01' && !x.s.of('design/draft/ask').length, 'answered', [asked, x.s.of('design/draft/ask')]);
    await h.shot('question', x.page);
  });
};
