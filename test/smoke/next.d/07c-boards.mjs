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
// Step 7, part B: the signals on a page's board and on a block's, in the panel; what a run on a board rests on without anyone opening them.
import { PAGES_SPACE } from '../harness.mjs';
import { signalsKit, DATA, ACTS, act, must, same, sse } from '../next-signals.mjs';

const GROUPED = { ...DATA, groups: [{ label: 'People on phones', share: 0.71, bounce: 0.66, topBlock: 'hero' }] };
const BLOCK = [act('b_one', 'Make the whole card a link', 'cards', '', 'block', ['block']), act('b_two', 'Say the price on the card', 'cards', '', 'block', ['block'])];

export default async (h) => {
  const { step, up, dropped, FIELD } = { ...(await signalsKit(h)), FIELD: '#stardust-host .nx-ask textarea' };
  const ats = (x) => x.page.locator('.sl-pg-at').count();

  await step('a run on a board rests on the usage data and on what was typed, though nobody opened the signals: what it sends is what today\'s interface sends', async () => {
    const sent = {};
    const act1 = { output: 'variants', n: 1 };
    const old = await h.open({ globals: { __SL_UI: undefined } });
    await old.ctx.addInitScript(() => { localStorage.setItem('sl:seen', '1'); });
    await old.ctx.route('**/api/variants/data', (r) => r.fulfill(sse({ type: 'data', data: GROUPED })));
    await old.ctx.route('**/api/ask/route', (r) => r.fulfill({ json: { act: act1 } }));
    await old.ctx.route('**/api/variants/make', (r) => { sent.old = r.request().postDataJSON(); return r.fulfill(sse({ type: 'error', message: 'Not now.' })); });
    await old.visit('/used?sl-variants');
    await old.page.waitForFunction(() => /People on phones/.test(document.querySelector('.sl-pg-know .know')?.value || ''), null, { timeout: h.T(20) });
    await old.$('.bar .ask').click();
    await old.$('.xaskbar textarea').fill('One calmer variant');
    await old.$('.xaskbar textarea').press('Enter');
    for (let i = 0; i < 200 && !sent.old; i += 1) await old.page.waitForTimeout(100);
    await dropped(/variants\/make: Not now/); // (today's interface says the refusal of the run in the console; its page open till that is read)
    await old.ctx.close();
    const x = await up('/used?sl-variants', { data: GROUPED });
    await x.board();
    await x.act(act1);
    must(!(await x.s()).on && !(await x.nx('panel')).open && !(await ats(x)), 'nothing opens by itself, nothing is drawn on the page\'s frame', await x.s());
    await x.ask('One calmer variant');
    await x.live().up();
    sent.now = await x.live().body();
    const of = (b) => b && { context: b.context, constraints: b.constraints, findings: b.findings, refs: b.refs };
    must(/People on phones: 71%/.test(sent.old?.context || '') && same(of(sent.old), of(sent.now)), 'the same', [of(sent.old), of(sent.now)]);
    must(x.reads === 1 && (await x.toasts()).trim() === '', 'read once, with nothing said', [x.reads, await x.toasts()]);
    await x.ctx.close();
  });

  await step('a page\'s board: D opens the signals wide, with the flow; the bars and the pie are one line; the frames stand clear of the panel; one dashed place, for the action that is selected', async () => {
    const x = await up('/used?sl-variants');
    await x.board();
    await x.until(() => window.__slActs.state.read);
    await x.d();
    await x.read();
    let s = await x.s();
    must(s.width === 640 && s.figure.value === '8,200' && same(s.charts.map((c) => c.kind), ['flow']) && await x.$('.nx-panel .nx-sub').innerText() === 'Usage Data', 'wide, the flow', s);
    must(!(await x.marks()) && !(await ats(x)), 'no mark on a frame', null);
    const clear = () => x.page.evaluate(() => { const p = document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-panel').getBoundingClientRect(); return [...document.querySelectorAll('.sl-bd-node')].every((n) => n.getBoundingClientRect().right <= p.left); });
    must(await clear(), 'clear of it', null);
    await h.shot('board', x.page);
    for (const k of ['real', 'out', 'in', 'fit']) { await x.page.locator('[data-size=menu]').click(); await x.page.locator(`.nx-sizes [data-m=${k}]`).click(); if (/in|out/.test(k)) await x.page.keyboard.press('Escape'); }
    must(await clear() && !(await x.page.locator('.sl-cv-bar', { hasText: 'Usage data' }).count()), 'the top bar, and Fit again', null);
    const fold = x.$('[data-k="sg-bars"]');
    must(await fold.innerText() === 'On what · What they do · Where they come from · How far they get', 'one line', await fold.innerText());
    await fold.click();
    must((await x.s()).charts.length >= 5, 'opened', (await x.s()).charts);
    for (const id of ['a_cols', 'a_who']) {
      await x.row(id).locator('p').first().click();
      must(await ats(x) === 1 && await x.page.locator('.sl-pg-at').evaluate((e) => getComputedStyle(e).outlineStyle) === 'dashed', `one place: ${id}`, await ats(x));
    }
    await h.shot('board-place', x.page);
    await x.d();
    must(!(await ats(x)) && !(await x.s()).on && !(await x.nx('panel')).open, 'gone with them', await x.s());
    // too narrow for the wide one: the line of the flow
    await x.page.setViewportSize({ width: 1200, height: 900 });
    await x.d();
    await x.read();
    s = await x.s();
    must(s.width === 360 && !s.charts.length && /How visits flow/.test(await x.$('[data-k="sg-flow"]').innerText()), 'in a narrow window', s);
    await x.ctx.close();
  });

  await step('"Do these" on a page\'s board runs where it stands, by a person\'s press only', async () => {
    const x = await up('/used?sl-variants');
    const asked = [];
    await x.ctx.route('**/api/define/do', (r) => { asked.push(r.request().postDataJSON()); return r.fulfill({ json: { runs: [{ output: 'variants', text: ACTS[0].does, n: 1, names: ['First words'], intents: ['i_1'], findings: ['f_1'] }] } }); });
    await x.board();
    await x.d();
    await x.read();
    await x.row('a_hero').locator('input').check();
    await x.until(() => window.__slNext.signals().split);
    const stage = await x.page.evaluateHandle(() => document.querySelector('.sl-cv-stage'));
    await x.page.evaluate(() => { document.querySelector('#stardust-host').shadowRoot.querySelector('[data-k="sg-do"]').click(); });
    must(!asked.length, 'not by a script', asked);
    await x.$('[data-k="sg-do"]').click();
    await x.live().up();
    must(asked.length === 1 && same((await x.live().body()).intents, ['i_1']) && await stage.evaluate((e) => e.isConnected) && !(await x.s()).on, 'its run, on the same board', asked);
    await x.ctx.close();
  });

  await step('a block\'s board: what the server knows of it on every page that uses it, its own actions, one request for those ticked; the page\'s ticks are not its', async () => {
    const got = { evidence: { findings: [], pages: ['/a', '/b', '/c', '/d', '/e', '/f', '/g'], views: { '/a': 9000, '/b': 3000, '/c': 400 }, read: new Date().toISOString(), window: { hours: 720, of: 720, says: 'Read over 30 days.' }, note: 'Read over 30 days.' } };
    const asked = [];
    const x = await up('/eds?sl-component=cards', { more: { space: PAGES_SPACE } });
    await x.ctx.route('**/api/block/evidence', (r) => (got.evidence ? r.fulfill({ json: got.evidence }) : r.fulfill({ status: 503, json: { error: 'Not now.' } })));
    await x.ctx.route('**/api/define/actions', (r) => { const b = r.request().postDataJSON(); asked.push(['actions', b.block || '']); return r.fulfill({ json: { actions: b.block ? (got.evidence?.read ? BLOCK : []) : ACTS, sources: b.block ? [{ kind: 'optel', label: 'Usage data', n: 2 }] : [] } }); });
    await x.ctx.route('**/api/define/do', (r) => { const b = r.request().postDataJSON(); asked.push(['do', b.block, b.ticked]); return r.fulfill({ json: { runs: [{ output: 'block', block: b.block, ids: b.ticked.map((t) => t.id), name: 'Two', text: 'Both of these. For the cards block on every page that uses it.', findings: [] }] } }); });
    await x.board();
    await x.d();
    await x.read();
    let s = await x.s();
    for (let i = 0; i < 50 && !s.figure; i += 1) { await x.page.waitForTimeout(100); s = await x.s(); }
    must(s.reach === 'block' && s.width === 360 && s.figure.value === '12,400' && s.figure.label === 'views in 30 days, on 7 pages that use it' && !s.charts.length, 'its figure', s);
    must(await x.$('.nx-panel .nx-title').innerText() === 'Cards' && s.rows.every((r) => r.chip === 'Fix the cards block on every page') && same(asked, [['actions', 'cards']]), 'its actions, the server\'s', [s.rows, asked]);
    must(s.says.includes('Read over 30 days.') && !(await ats(x)), 'what was read, in the server\'s words', s.says);
    await h.shot('block', x.page);
    for (const id of ['b_one', 'b_two']) await x.row(id).locator('input').check();
    must(/One request for all of them, on this board/.test((await x.s()).split), 'said before', await x.s());
    let reply = null;
    await x.ctx.route('**/api/reply', (r) => { reply = r.request().postDataJSON(); return r.fulfill(sse({ type: 'error', message: 'Not now.' })); });
    await x.page.evaluate(() => { document.querySelector('#stardust-host').shadowRoot.querySelector('[data-k="sg-do"]').click(); });
    must(asked.length === 1, 'not by a script', asked);
    await x.$('[data-k="sg-do"]').click();
    for (let i = 0; i < 100 && !reply; i += 1) await x.page.waitForTimeout(100);
    must(same(asked[1], ['do', 'cards', [{ id: 'b_one', says: BLOCK[0].does }, { id: 'b_two', says: BLOCK[1].does }]]) && /^Both of these\./.test(reply?.text || '') && (await x.nx('where')).crumbs.at(-1).name === 'Cards', 'one request, here', [asked, reply?.text]);
    await x.ctx.close();
    await dropped(/reply: Not now/);
    // no data, then a read that fails: never a zero, never "none" for a failure
    got.evidence = { findings: [], pages: ['/a'], views: null, read: null, note: 'there is no usage data key for www.example.com, in the browser or on the server: nothing was read' };
    for (const [set, re] of [[(o) => o, /This block has no usage data yet\..*Add Optel key/], [() => null, /How this block is used could not be read\..*Read again/]]) {
      got.evidence = set(got.evidence);
      const y = await up('/eds?sl-component=cards', { acts: [], more: { space: PAGES_SPACE } });
      await y.ctx.route('**/api/block/evidence', (r) => (got.evidence ? r.fulfill({ json: got.evidence }) : r.fulfill({ status: 503, json: { error: 'Not now.' } })));
      await y.board();
      await y.d();
      await y.until(() => window.__slNext.signals().says.length && !document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-sg .nx-lv'));
      s = await y.s();
      must(re.test(s.says.join(' ')) && !s.figure && !/\b0\b/.test(s.says.join(' ')), 'said as it is', s);
      await y.ctx.close();
    }
    for (let i = h.problems.length - 1; i >= 0; i -= 1) if (/block\/evidence|block evidence/.test(h.problems[i])) h.problems.splice(i, 1);
  });

  await step('the navigator lists what is known of the page: a press on a source opens its home in the panel', async () => {
    const x = await up('/used?sl-variants');
    await x.board();
    await x.until(() => window.__slActs.state.read);
    await x.page.locator('.sl-cv-navtg').first().click();
    const row = (words) => x.page.locator('.nx-nav [data-g="signals"] [data-n="signals"]', { hasText: words });
    await row('survey.csv').waitFor();
    must(/2 findings/.test(await row('survey.csv').innerText()), 'with what it gave', await row('survey.csv').innerText());
    await row('survey.csv').click();
    await x.until(() => window.__slNext.signals().screen === 'know');
    await row('What is known of the page').click();
    must((await x.s()).face === 'signals', 'the face', await x.s());
    must(await x.$(FIELD.replace('#stardust-host ', '')).isVisible(), 'the ask is there', null);
    await x.ctx.close();
  });
};
