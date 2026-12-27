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
// Step 6, the boards' conversation, after its review: what a save, a run gone quiet and a refusal may say, and a card that cannot be drawn.
import { PAGES_SPACE } from '../harness.mjs';
import { BOLDER, QUOTE, SHORT, WIDE, boardKit, must, same } from '../next-board.mjs';

const OPEN = '.nx-card.open .nx-need';

export default async (h) => {
  const { step, up, RUN } = boardKit(h);
  const said = (x, re) => x.until(([q, src]) => new RegExp(src).test(document.querySelector('#stardust-host').shadowRoot.querySelector(q)?.innerText || ''), [OPEN, re.source]);
  const need = (x) => x.$(OPEN).innerText();
  const sets = (x, on = true) => x.ctx.route('**/api/variants/written', (r) => { const b = r.request().postDataJSON(); if (on) for (const [path, url] of Object.entries(b.urls)) x.world.saved[`${b.setId}/${path.split('/').pop()}`] = url; return r.fulfill({ json: { sets: x.sets() } }); });
  const site = (path) => ({ urls: { [path]: `${h.api}/tall?${path.slice(1)}` } });
  const count = (x) => x.page.evaluate(() => window.t_live['variants/make']?.n || 0);

  await step('the code of a run saved is told as saved while its draft is not, and one whose answer was lost is looked for as code, not as a draft', async () => {
    const x = await up('/blocks?sl-variants', { space: PAGES_SPACE });
    let code = { branch: 'sl-bolder', pr: 'https://github.example/made/up/pull/6', left: [] };
    let wrote = 0;
    await x.ctx.route('**/api/pages/code', (r) => { wrote += 1; return code ? r.fulfill({ json: code }) : r.abort(); });
    await sets(x);
    await x.board();
    await x.open();
    const save = async () => { await x.pick(BOLDER); await x.page.locator('.sl-bd-tools [data-t="more"]').click(); await x.page.locator('.sl-bd-menu [data-m="code"]').click(); };
    await save();
    await said(x, /Saved for the developers: its new looks and blocks\./);
    const words = await need(x);
    must(wrote === 1 && !/could not tell|no record/.test(words) && /Save to the site/.test(words) && !/Look again|sl-bolder/.test(words), 'saved, and the draft is still to save', words);
    await h.shot('code', x.page);
    code = null;
    await save();
    await said(x, /We could not tell if it was saved for the developers/);
    must(/Look again/.test(await need(x)) && /Save to the site/.test(await need(x)), 'not known, and its own way to look', await need(x));
    // (the save before it is on record, and the record does not tell the two apart)
    await x.$(`${OPEN} [data-k="said-look"]`).click();
    await said(x, /not recorded as saved|not known if this save went/);
    must(!/Saved/.test(await need(x)) && (await x.$(`${OPEN} [data-k="said-again"]`).count()) === 1, 'never told as saved', await need(x));
    await x.ctx.close();
  });

  await step('"Look again" answers for the draft whose save was lost, never for another one of its run', async () => {
    const x = await up('/blocks?sl-variants', { space: PAGES_SPACE });
    x.world.saved['vs_aaaaa1/short'] = `${h.api}/tall`;
    await x.ctx.route('**/api/pages/write', (r) => r.abort());
    await x.board();
    await x.open();
    await x.pick(QUOTE);
    const act = x.$(`${OPEN} [data-k="run-act"]`);
    await act.click();
    await said(x, /We could not tell if it was saved/);
    await act.click();
    await said(x, /Quote first is not recorded as saved/);
    await x.pick('page:/blocks');
    await x.$('.nx-card.nx-run').filter({ hasText: '3 made' }).locator('[data-k="run-open"]').click();
    must(/Quote first is not recorded as saved/.test(await need(x)) && !/is saved\./.test(await need(x)), 'from the page too, by its name', await need(x));
    await x.ctx.close();
  });

  await step('In progress, the runs set aside: their drafts are counted, and not everything is saved', async () => {
    const x = await up('/blocks?sl-variants', { space: PAGES_SPACE });
    const row = (on) => ({ kind: 'variant', on, page: { path: '/blocks', name: 'Blocks' }, title: 'One', at: new Date().toISOString() });
    let left = [SHORT, WIDE, QUOTE, BOLDER].map(row);
    await x.ctx.route('**/api/site/progress', (r) => r.fulfill({ json: { unsaved: left, saved: [] } }));
    await x.board();
    await x.open();
    await x.page.locator('[data-prog="1"]').click();
    await x.until(() => window.__slNext.progress().state === 'read');
    const list = x.$('.nx-prog');
    must(!/set aside/.test(await list.innerText()), 'those with a frame are listed, not counted', await list.innerText());
    await x.page.locator('[data-prog][aria-pressed=true]').click();
    await x.pick('page:/blocks');
    await x.page.locator('.sl-bd-tools [data-t="more"]').click();
    await x.page.locator('.sl-bd-menu [data-m="aside"]').click();
    await x.until(() => window.__slNext.board().frames.length === 1);
    await x.page.locator('[data-prog="1"]').click();
    await x.until(() => window.__slNext.progress().state === 'read');
    must(/4 drafts set aside\./.test(await list.innerText()) && !/Everything is saved/.test(await list.innerText()), 'four set aside', await list.innerText());
    await h.shot('aside', x.page);
    left = [];
    await x.page.locator('[data-prog][aria-pressed=true]').click();
    await x.page.locator('[data-prog="1"]').click();
    await x.until(() => window.__slNext.progress().state === 'read');
    must(!/set aside/.test(await list.innerText()), 'none left', await list.innerText());
    await x.ctx.close();
    // a page with nothing of its own changed: "Everything is saved." only when none is set aside either
    const y = await up('/tall?sl-variants');
    let far = [{ ...row('variant:/drafts/stardust/tall/variants/set-zz/one'), page: { path: '/tall', name: 'Tall' } }];
    await y.ctx.route('**/api/site/progress', (r) => r.fulfill({ json: { unsaved: far, saved: [] } }));
    await y.board();
    await y.open();
    await y.page.locator('[data-prog="1"]').click();
    await y.until(() => window.__slNext.progress().state === 'read');
    must(/1 draft set aside\./.test(await y.$('.nx-prog').innerText()) && !/Everything is saved/.test(await y.$('.nx-prog').innerText()), 'one set aside', await y.$('.nx-prog').innerText());
    far = [];
    await y.page.locator('[data-prog][aria-pressed=true]').click();
    await y.page.locator('[data-prog="1"]').click();
    await y.until(() => window.__slNext.progress().state === 'read');
    must(/Everything is saved\./.test(await y.$('.nx-prog').innerText()), 'all of it saved', await y.$('.nx-prog').innerText());
    await y.ctx.close();
  });

  await step('a draft taken off is not counted as set aside: what is not saved is read again', async () => {
    const x = await up('/blocks?sl-variants', { space: PAGES_SPACE });
    const row = (on) => ({ kind: 'variant', on, page: { path: '/blocks', name: 'Blocks' }, title: 'One', at: new Date().toISOString() });
    await x.ctx.route('**/api/site/progress', (r) => r.fulfill({ json: { unsaved: [SHORT, WIDE, QUOTE, BOLDER].filter((id) => !x.world.gone.some((g) => id.endsWith(`/${g.split('/')[1]}`))).map(row), saved: [] } }));
    await x.board();
    await x.open();
    await x.page.locator('[data-prog="1"]').click();
    await x.until(() => window.__slNext.progress().state === 'read');
    await x.pick(SHORT);
    // (anything said on the way is kept: it may never say one is set aside)
    await x.page.evaluate(() => { const r = document.querySelector('#stardust-host').shadowRoot; window.t_said = []; new MutationObserver(() => window.t_said.push(r.querySelector('.nx-prog')?.innerText || '')).observe(r.querySelector('.nx-panel'), { subtree: true, childList: true, characterData: true }); });
    await x.$(`${OPEN} [data-k="run-quiet"]`).click();
    await x.until((id) => !window.__slNext.board().frames.some((f) => f.id === id), SHORT);
    await x.until(() => window.__slNext.progress().state === 'read' && window.t_said.length);
    must(!(await x.page.evaluate(() => window.t_said.filter((t) => /set aside/.test(t)))).length && (await x.nx('progress')).unsaved.length === 4, 'never said', await x.page.evaluate(() => window.t_said));
    await x.ctx.close();
  });

  await step('a card that cannot be drawn takes nothing with it: the page starts, the others are there; in a run the next thing said is still heard', async () => {
    const bad = RUN('badba1', 'A broken one').done();
    bad.entries = [bad.entries[0], { ...bad.entries[1], plans: { items: [null] } }];
    const x = await up('/blocks?sl-variants', { space: PAGES_SPACE, data: (y) => { y.world.threads.push(bad); } });
    await x.act({ output: 'variants', n: 2 });
    await x.board();
    await x.open();
    const p = await x.nx('panel');
    must(['run:t_a', 't_c', 'run:t_b'].every((id) => p.cards.some((c) => c.id === id)), 'the other cards', p.cards);
    const live = x.live();
    await x.ask('Two of them');
    await live.up();
    const r = RUN('hhhhh7', 'Two of them', { names: ['One', 'Two'] });
    await live.say({ type: 'thread', thread: r.thread });
    await x.until(() => window.__slNext.run('t_hhhhh7')?.live);
    const whole = JSON.parse(JSON.stringify(r.plans));
    whole.plans.items = [{ ...whole.plans.items[0], changes: [null] }];
    await live.say({ type: 'result', entry: whole }, { type: 'tool', label: 'Looking at the page' });
    await x.until(() => window.__slNext.run('live').lines.some((l) => /Looking at the page/.test(l)));
    x.world.threads.push(r.done());
    x.world.sets.push(r.set);
    await live.say({ type: 'error', message: 'It could not.' });
    await live.end();
    await x.until(() => !window.__slNext.run('live'), null, 60);
    await x.ctx.close();
  });

  await step('a run that has said nothing for ten minutes is told so, with "Look again": not that nothing was made; ended since, what it made is there', async () => {
    const ago = (s) => new Date(Date.now() - s * 1000).toISOString();
    const old = ago(10 * 60 - 8);
    const r = RUN('jjjjj8', 'A slow one', { names: ['One', 'Two'] });
    const going = { ...r.thread, createdAt: ago(1500), engine: { conv: 1, sub: 1, at: ago(1400) }, entries: [...r.thread.entries, r.plans].map((e) => ({ ...e, at: old })) };
    const x = await up('/blocks?sl-variants', { space: PAGES_SPACE, data: (y) => { y.world.threads.push(going); } });
    await x.board();
    await x.until(() => window.__slNext.run('t_jjjjj8'));
    must((await x.nx('run', 't_jjjjj8')).going, 'it said something less than ten minutes ago: it goes on', await x.nx('run', 't_jjjjj8'));
    await x.open();
    await x.until(() => window.__slNext.run('t_jjjjj8').going === false);
    await x.$('.nx-card.nx-run').filter({ hasText: 'ten minutes' }).locator('[data-k="run-open"]').click();
    const words = await x.$('.nx-card.open').innerText();
    must(/It has not said anything for ten minutes/.test(words) && /Look again/.test(words) && !/Nothing was made|Send again|not made|as it was/.test(words), 'what is known', words);
    await h.shot('quiet', x.page);
    await x.$('.nx-card.open [data-k="run-act"]').click();
    await x.until(() => /still has nothing new/.test(document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-card.open')?.innerText || ''));
    x.world.threads[0] = r.done();
    x.world.sets.push(r.set);
    await x.$('.nx-card.open [data-k="run-act"]').click();
    await x.until(() => window.__slNext.run('t_jjjjj8').first === '2 variants beside the page');
    await x.ctx.close();
    // one that ended while the ten minutes passed is read once more by itself
    const z = await up('/blocks?sl-variants', { space: PAGES_SPACE, data: (y) => { y.world.threads.push({ ...going, id: 't_kkkkk9', variants: { setId: 'vs_kkkkk9' }, entries: going.entries.map((e) => ({ ...e, at: ago(601) })) }); } });
    const q = RUN('kkkkk9', 'A slow one', { names: ['One'] });
    await z.board();
    z.world.threads[0] = q.done();
    z.world.sets.push(q.set);
    await z.until(() => window.__slNext.run('t_kkkkk9')?.first === '1 variant beside the page');
    await z.ctx.close();
  });

  await step('"Do these" that starts nothing lets the request behind it go', async () => {
    const act = (id, does) => ({ id, does, because: 'Seen in the usage.', findings: [], side: 'page', sides: ['page', 'variant'], where: null, who: null });
    let go = null;
    const x = await up('/blocks?sl-variants', { space: PAGES_SPACE, data: async (y) => {
      await y.ctx.route('**/api/define/actions', (r) => r.fulfill({ json: { actions: [act('a1', 'Say the price first')] } }));
      await y.ctx.route('**/api/define/split', (r) => r.fulfill({ json: { split: { says: 'One changed page.', sides: {} } } }));
      await y.ctx.route('**/api/define/do', async (r) => { await new Promise((ok) => { go = ok; }); await r.fulfill({ json: { error: 'It could not be planned.' } }); });
    } });
    await x.act({ output: 'variants', n: 1 });
    await x.board();
    await x.until(() => window.__slActs.state.list.length === 1);
    await x.page.evaluate(() => window.__slActs.open('test'));
    await x.$('.nx-sg-act input').first().check();
    await x.until(() => window.__slActs.state.list[0].tick);
    await x.$('[data-k="sg-do"]').click();
    await x.until(() => window.__slActs.state.busy);
    await x.ask('The one behind');
    await x.until(() => window.__slNext.waiting().length === 1);
    must(!(await x.$('.nx-w1 [data-k="run-send"]').count()), 'it waits: no Send while the other goes', await x.$('.nx-wait').innerText());
    go();
    await x.live().up();
    must((await x.live().body()).followUp === 'The one behind' && !(await x.nx('waiting')).length, 'it goes', await x.live().body());
    await x.ctx.close();
  });

  await step('"Send again" sends the request as it was, or is not there: after a load, and for a card of two runs, only its words come back', async () => {
    const x = await up('/blocks?sl-variants', { space: PAGES_SPACE });
    await x.act({ output: 'variants', n: 1 });
    await x.board();
    const live = x.live();
    await x.pick(SHORT);
    await x.ask('Make it bolder');
    await live.up();
    const r = RUN('mmmmm1', 'Make it bolder', { names: ['One'], only: 0 });
    await live.say({ type: 'thread', thread: r.thread }, { type: 'error', message: 'It could not.' });
    await live.end();
    await x.until(() => window.__slNext.panel().cards.some((c) => c.id === 'run:t_mmmmm1' && c.kind === 'failure'));
    const before = await live.body();
    await x.$('.nx-card.open [data-k="run-again"]').click();
    await x.until(() => window.t_live['variants/make'].n === 2);
    must(before.from === SHORT && same([(await live.body()).from, (await live.body()).followUp], [before.from, before.followUp]), 'the same request', [before, await live.body()]);
    await live.end();
    await x.until(() => !window.__slNext.run('live'), null, 60);
    x.world.threads.push({ ...r.done(), entries: [r.thread.entries[0], { id: 'e_no', author: 'stardust', text: 'It could not.', at: new Date().toISOString() }] });
    await x.visit('/blocks?sl-variants');
    await x.board();
    await x.open();
    if (!(await x.card('run:t_mmmmm1')).open) await x.$('.nx-card.nx-run').filter({ hasText: 'Nothing was made' }).first().locator('[data-k="run-open"]').click();
    const card = x.$('.nx-card.open');
    must(/Nothing was made/.test(await card.innerText()) && await card.locator('[data-k="run-words"]').count() === 1 && await card.locator('[data-k="run-again"]').count() === 0, 'only its words', await card.innerText());
    must(await count(x) === 0, 'nothing was sent by the load', await count(x));
    await x.ctx.close();
    // two runs that one "Do these" began, both without anything made, in the tab that sent them
    const act = (id, does, side) => ({ id, does, because: 'Seen in the usage.', findings: [], side, sides: ['page', 'variant'], where: null, who: null });
    const y = await up('/blocks?sl-variants', { space: PAGES_SPACE, data: async (z) => {
      await z.ctx.route('**/api/define/actions', (q) => q.fulfill({ json: { actions: [act('a1', 'Say the price first', 'page'), act('a2', 'A shorter page', 'variant')] } }));
      await z.ctx.route('**/api/define/split', (q) => q.fulfill({ json: { split: { says: 'Two of them.', sides: {} } } }));
      await z.ctx.route('**/api/define/do', (q) => q.fulfill({ json: { runs: [{ output: 'changed-page', text: 'Say the price first', name: 'Price first', names: [], intents: [], findings: [] }, { output: 'variants', n: 1, text: 'A shorter page', name: '', names: ['Shorter'], intents: [], findings: [] }] } }));
    } });
    await y.board();
    await y.until(() => window.__slActs.state.list.length === 2);
    await y.page.evaluate(() => window.__slActs.open('test'));
    for (const i of [0, 1]) { await y.$('.nx-sg-act input').nth(i).check(); await y.until((k) => window.__slActs.state.split && window.__slActs.state.list[k].tick, i); }
    await y.$('[data-k="sg-do"]').click();
    for (const [i, id] of ['ppppp1', 'ppppp2'].entries()) {
      await y.until((n) => window.t_live['variants/make']?.n === n && !window.t_live['variants/make'].ended, i + 1);
      const { group } = await y.live().body();
      await y.live().say({ type: 'thread', thread: RUN(id, 'One of two', { group }).thread }, { type: 'error', message: 'It could not.' });
      await y.live().end();
    }
    await y.until(() => window.__slNext.panel().cards.some((c) => c.open && c.kind === 'failure'), null, 60);
    must(await y.$('.nx-card.open [data-k="run-words"]').count() === 1 && await y.$('.nx-card.open [data-k="run-again"]').count() === 0, 'one press would send only one of the two', await y.$('.nx-card.open').innerText());
    await y.ctx.close();
  });

  await step('a draft written whose preview did not come is not told as unsaved', async () => {
    const x = await up('/blocks?sl-variants', { space: PAGES_SPACE });
    const path = BOLDER.slice(8);
    let a = { urls: {}, unpreviewed: [path], left: ['The preview did not answer.'] };
    await x.ctx.route('**/api/pages/write', (r) => r.fulfill({ json: a }));
    await sets(x);
    await x.board();
    await x.open();
    await x.pick(BOLDER);
    const act = x.$(`${OPEN} [data-k="run-act"]`);
    await act.click();
    await said(x, /It is written, and its preview did not come/);
    must(/The preview did not answer\./.test(await need(x)) && !/not saved|as it was/.test(await need(x)) && await act.innerText() === 'Save again', 'what is so, and one way on', await need(x));
    await h.shot('unpreviewed', x.page);
    a = site(path);
    await act.click();
    await said(x, /in its preview: open it/);
    await x.ctx.close();
  });

  await step('the drafts not read: said, with "Try again"; never that they are off the board', async () => {
    const x = await up('/blocks', { space: PAGES_SPACE });
    let no = true;
    await x.ctx.route(/\/api\/variants\?/, (r) => (no ? r.fulfill({ json: { error: 'It cannot be read.' } }) : r.fallback()));
    await x.visit('/blocks');
    await x.key('c');
    await x.until(() => window.__slNext.panel().open);
    await x.$('.nx-card.nx-run').filter({ hasText: 'Blocks' }).first().locator('[data-k="run-open"]').click();
    await said(x, /Whether it is saved could not be read/);
    must(await x.$(`${OPEN} [data-k="run-act"]`).innerText() === 'Try again' && !/any more/.test(await x.$('.nx-panel').innerText()), 'a way on', await x.$('.nx-panel').innerText());
    no = false;
    await x.$(`${OPEN} [data-k="run-act"]`).click();
    await said(x, /3 to review/);
    await x.ctx.close();
    // on a board: the drafts it has are there; a run ended elsewhere whose set is not read is not told as taken off
    const r = RUN('nnnnn2', 'Going elsewhere', { names: ['One'] });
    const y = await up('/blocks?sl-variants', { space: PAGES_SPACE, data: (z) => { z.world.threads.push({ ...r.thread, entries: [...r.thread.entries, r.plans] }); } });
    await y.board();
    await y.until(() => window.__slNext.run('t_nnnnn2')?.going);
    let bad = true;
    await y.ctx.route(/\/api\/variants\?/, (z) => (bad ? z.abort() : z.fallback()));
    y.world.threads[0] = r.done();
    y.world.sets.push(r.set);
    await y.open();
    await y.until(() => window.__slNext.run('t_nnnnn2') && !window.__slNext.run('t_nnnnn2').going);
    await y.until(() => window.__slNext.run('t_nnnnn2').action?.words === 'Try again');
    must(!/any more/.test((await y.nx('run', 't_nnnnn2')).first), 'not told as taken off', await y.nx('run', 't_nnnnn2'));
    bad = false;
    await y.ctx.close();
  });
};
