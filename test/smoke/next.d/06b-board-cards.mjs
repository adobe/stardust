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
// Step 6, the boards' conversation: the panel of the page on its board, a frame's card, a run told once, what is not saved yet.
import { NEWPAGE_SPACE, PAGES_SPACE } from '../harness.mjs';
import { SEEDED_NEWPAGE } from '../seed-pages.mjs';
import { BOLDER, FIELD, QUOTE, SHORT, WIDE, must, same, sse, boardKit } from '../next-board.mjs';

export default async (h) => {
  const { T } = h;
  const { step, up, RUN } = boardKit(h);

  await step('the page\'s board has the page\'s cards, those of what was made too, in one order with one sequence of numbers', async () => {
    const x = await up('/blocks?sl-variants', { space: PAGES_SPACE });
    await x.board();
    must(!(await x.nx('panel')).open, 'the panel does not open by itself', null);
    must(!(await x.page.locator('.sl-pv-log, .sl-cv-props, .sl-cv-proptg').count()), 'no panel of the run, no button for it', null);
    await x.pick(WIDE);
    must(!(await x.nx('panel')).open, 'a frame picked does not open it', null);
    must(/^Wide only$/.test(await x.$('.nx-ask-lab b').innerText()), 'the ask carries the frame', await x.$('.nx-ask-lab b').innerText());
    await x.key('c');
    await x.until(() => window.__slNext.panel().open);
    const p = await x.nx('panel');
    must(same(p.cards.map((c) => [c.id, c.n, c.open]), [['run:t_a', 1, true], ['t_c', 2, false], ['run:t_b', 3, false]]), 'the cards, and the picked frame\'s open', p.cards);
    const b = await x.nx('board');
    must(same(b.frames.map((f) => f.n), [null, 1, 1, 1, 3]), 'each frame wears its card\'s number', b.frames);
    for (const [id, name] of [[SHORT, 'Short page'], [QUOTE, 'Quote first'], [BOLDER, 'Quote first, bolder']]) {
      await x.pick(id);
      const c = (await x.nx('panel')).cards.filter((y) => y.open);
      const f = (await x.nx('board')).frames.find((y) => y.id === id);
      must(c.length === 1 && c[0].id === f.card && c[0].n === f.n && c[0].tag === `${f.n}${f.name} · draft` && f.name === name, 'the card of the frame, its tag the frame\'s', [c, f]);
      must(c[0].buttons.filter((y) => y.filled).length === 1 && same((await x.nx('run', f.card.slice(4))).action, { words: 'Save to the site', quiet: ['Discard'] }), 'one filled button, the frame\'s own', c[0].buttons);
      const tools = await x.page.locator('.sl-bd-tools button[data-t]:not([data-t$=":menu"])').evaluateAll((l) => l.map((e) => e.dataset.t));
      must(same(tools, ['ask', 'view', 'compare', 'open', 'review', 'da', 'del', 'more']), 'the frame keeps its icon toolbar', tools);
    }
    must((await x.$('.nx-fr.on').count()) === 0, 'a card of one frame has no rows', null);
    await x.pick(SHORT);
    must(/Short page/.test(await x.$('.nx-fr.on').innerText()) && (await x.$('.nx-fr').count()) === 3, 'the frame\'s line is lit', null);
    await h.shot('frame', x.page);
    await x.$('.nx-fr').nth(2).click();
    await x.until((i) => window.__slNext.board().sel === i, WIDE);
    must((await x.card('run:t_a')).tag === '1Wide only · draft', 'a line picks its frame', await x.card('run:t_a'));
    await x.pick('page:/blocks');
    must((await x.nx('panel')).open && !(await x.nx('panel')).cards.some((c) => c.open), 'the page has no card of its own', null);
    // Fit frames the board in the room beside it, never under 18%; the top bar works without the button of the run
    const pct = () => x.page.locator('.sl-cv-bar .pct').innerText();
    const was = Number.parseInt(await pct(), 10);
    must(was >= 18, 'never under 18%', await pct());
    await x.page.locator('[data-size=menu]').click(); await x.page.locator('.nx-sizes [data-m=in]').click(); await x.page.keyboard.press('Escape');
    await x.until((n) => Number.parseInt(document.querySelector('.sl-cv-bar .pct').textContent, 10) > n, was);
    await x.page.locator('[data-size=menu]').click(); await x.page.locator('.nx-sizes [data-m=fit]').click();
    await x.until((n) => Number.parseInt(document.querySelector('.sl-cv-bar .pct').textContent, 10) === n, was);
    const [left, room] = await x.page.evaluate(() => [document.querySelector('.sl-bd-node[data-id^="page:"]').getBoundingClientRect().right, document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-panel').getBoundingClientRect().left]);
    must(left < room, 'clear of the panel', [left, room]);
    await x.key('l');
    must((await x.nx('panel')).open && !(await x.page.locator('.sl-cv-props').count()), 'L does nothing', null);
  });

  await step('a run\'s card says after a load what today\'s panel of the run said, word for word but for where a save goes; so does a new page\'s, with what its checks left out', async () => {
    for (const [space, frame, tid, said] of [[PAGES_SPACE, BOLDER, 't_b', 'Save to the site'], [NEWPAGE_SPACE, `newpage:${SEEDED_NEWPAGE.thread}`, SEEDED_NEWPAGE.thread, 'Open at full size']]) {
      const old = await h.open({ globals: { __SL_UI: undefined } });
      await old.ctx.addInitScript((s) => { localStorage.setItem('sl:seen', '1'); localStorage.setItem('sl:space', s); }, space);
      await old.ctx.route('**/api/variants/data', (r) => r.fulfill(sse({ type: 'result' })));
      await old.visit('/blocks?sl-variants');
      await old.page.locator(`.sl-bd-node[data-id="${frame}"] .sl-bd-lbl .name`).click({ timeout: T(20) });
      await old.page.waitForFunction(() => document.querySelectorAll('.sl-pv-log > li').length, null, { timeout: T(20) });
      const was = await old.page.locator('.sl-pv-log > li:not(.np-lists)').evaluateAll((l) => l.map((e) => e.textContent.replace(/\s+/g, ' ').trim()));
      const lists = await old.page.locator('.sl-pv-log .np-ck').count();
      await old.ctx.close();
      const x = await up('/blocks?sl-variants', { space });
      await x.board();
      await x.pick(frame);
      await x.open();
      const run = await x.nx('run', tid);
      must(was.length > 1 && same(run.lines, was.map((l) => l.replace('nothing written to DA yet', 'nothing saved yet'))) && run.lists.length === lists, 'the same lines', { was, now: run });
      must(run.action.words === said, 'its one action', run.action);
      await x.$('.nx-card.open [data-k="run-fold"][data-i="work"]').click();
      const shown = await x.$('.nx-card.open .nx-steps > li').allInnerTexts();
      must(shown.length === run.lines.length, 'the lines are in the card', shown);
      if (lists) await x.$('.nx-card.open [data-k="run-fold"][data-i^="ck-"]').first().click(); // (what was left out is in the card itself, behind its title)
      if (lists) must(/A part that was left out\./.test(await x.$('.nx-card.open').innerText()) && (await x.card(`run:${tid}`)).tag.includes('a-seeded-new-page · new page') && (await x.nx('board')).frames.at(-1).name === 'a-seeded-new-page', 'the new page\'s card', [shown, await x.card(`run:${tid}`)]);
      await h.shot(lists ? 'new-page' : 'lines', x.page);
      await x.ctx.close();
    }
  });

  await step('a run is told once, in its card: as it plans, makes and checks, with what is typed meanwhile kept; then what it made, what is missing and why; the same after a load', async () => {
    const x = await up('/blocks?sl-variants', { space: PAGES_SPACE });
    await x.board();
    await x.act({ output: 'variants', n: 3, assumed: ['for everyone'] });
    const r = RUN('ccccc3', 'Three takes on the opening', { only: 2 });
    await x.ask('Three takes on the opening');
    const live = x.live();
    await live.up();
    await x.until(() => window.__slNext.panel().open);
    let c = await x.card('run:live');
    must(c?.open && c.kind === 'working' && c.live && same(c.requests, ['Three takes on the opening']) && c.guess === 'Assumed: for everyone.' && !c.grey && !(await x.$('.toastwrap').innerText()).trim(), 'its card at once, with what was assumed', [c, await x.$('.toastwrap').innerText()]);
    must((await x.nx('board')).frames.filter((f) => f.state === 'making').every((f) => f.card === 'run:live' && f.n === c.n && f.what === 'being made'), 'the frames to come wear its number', await x.nx('board'));
    await live.say({ type: 'thread', thread: r.thread });
    await x.until(() => window.__slNext.run('t_ccccc3')?.live);
    must((await x.card('run:t_ccccc3')).open && !(await x.card('run:live')), 'the card takes the thread\'s name', await x.nx('panel'));
    await live.say({ type: 'tool', label: 'Reading the blocks of the page' });
    await x.until(() => window.__slNext.panel().cards.find((y) => y.id === 'run:t_ccccc3')?.live === 'Reading the blocks of the page');
    await live.say({ type: 'result', entry: r.plans });
    await x.until(() => document.querySelector('#stardust-host').shadowRoot.querySelectorAll('.nx-card.open .nx-pl').length === 4);
    await x.$(FIELD).fill('the next one');
    must((await x.card('run:t_ccccc3')).live === 'Making the variants: 0 of 3…', 'counted', await x.card('run:t_ccccc3'));
    await live.say({ type: 'result', entry: r.made[0] });
    await x.until(() => window.__slNext.panel().cards.find((y) => y.id === 'run:t_ccccc3')?.live === 'Making the variants: 1 of 3…');
    const states = await x.$('.nx-card.open .nx-pl').evaluateAll((l) => l.map((e) => e.dataset.s));
    must(same(states, ['done', 'now', 'next', 'next']), 'done, now, to come', states);
    await h.shot('run-live', x.page);
    const stop = x.$('.nx-ask [data-k=stop]');
    must(await stop.isVisible() && await stop.isEnabled() && await x.words() === 'the next one' && !(await x.$(FIELD).evaluate((e) => e.readOnly)), 'Stop beside a field that takes words', await x.words());
    await live.say({ type: 'result', entry: r.made[1] }, { type: 'set', set: r.set }, { type: 'error', message: 'The third one asked for a block that is not there.' });
    x.world.sets.push(r.set);
    x.world.threads.push(r.done());
    await live.end();
    await x.until(() => window.__slNext.panel().cards.find((y) => y.id === 'run:t_ccccc3')?.live === 'Checking what was made…');
    must(await stop.isDisabled(), 'no Stop while it is checked', null);
    must(same(await x.$('.nx-card.open .nx-pl').evaluateAll((l) => l.map((e) => e.dataset.s)), ['done', 'done', 'no', 'now']), 'what is not there is not ticked', null);
    // (the check draws each draft at both widths and rests between: some 25 seconds of its own)
    await x.until(() => !window.__slNext.run('t_ccccc3').live, null, 60);
    c = await x.card('run:t_ccccc3');
    must(c.did === '2 of 3 made' && c.note.endsWith('With your change “More air around the page”.') && c.grey.startsWith('Measured by') && c.guess === 'Assumed: for everyone.', 'what came of it', c);
    const rows = await x.$('.nx-card.open .nx-fr').allInnerTexts();
    must(rows.length === 3 && /Three · not made: The third one asked for a block that is not there\./.test(rows[2]) && /^One\s· One says what it is for\.$/.test(rows[0].replace(/\s+/g, ' ').replace('One ·', 'One\u00a0·').replace(/\u00a0/g, ' ')), 'a line each, and why', rows);
    must(same((await x.nx('board')).frames.filter((f) => f.card === 'run:t_ccccc3').map((f) => [f.n, f.state]), [[c.n, 'draft'], [c.n, 'draft']]) && await x.words() === 'the next one', 'its frames, and the words', await x.nx('board'));
    await h.shot('run-done', x.page);
    const before = await x.nx('run', 't_ccccc3');
    must(/^2 variants made: drafts, nothing saved yet, in \d+ s; .+\.$/.test(before.lines.at(-1)), 'the words a run ends on', before.lines);
    // one of them picked: what it rests on
    await x.$('.nx-card.open .nx-fr').first().click();
    await x.$('.nx-card.open [data-i="rests"]').click();
    const rests = await x.$('.nx-rests p').allInnerTexts();
    must(rests.length === 3 && /62%/.test(rests[0]) && rests[2].trim() === 'Usage data, the last 30 days.' && (await x.$('.nx-rests p b').allInnerTexts()).join() === '1,000,140', 'the findings it cites, and their source', [rests, await x.$('.nx-rests p b').allInnerTexts()]);
    await x.$('.nx-card.open [data-i="changes"]').click();
    const chs = (await x.$('.nx-chs').innerText()).replace(/\s+/g, ' ');
    must(/Its intent Fewer leave early\. For Everyone Structure the opening first .*shorter words · a design choice Measured the clicks that go nowhere: 25% today/.test(chs), 'what it changes, for whom, and its measure', chs);
    await h.shot('rests', x.page);
    await x.visit('/blocks?sl-variants');
    await x.board();
    await x.until(() => window.__slNext.panel().open);
    const after = await x.nx('run', 't_ccccc3');
    const kept = before.lines.filter((l) => after.lines.includes(l));
    must(after.first === '2 of 3 made' && after.lines.some((l) => /^Planned: One · Two · Three$/.test(l)) && kept.length >= after.lines.length - 1 && await x.words() === 'the next one', 'after a load', { before, after, words: await x.words() });
    await x.pick(`variant:${r.set.variants[0].path}`);
    must((await x.card('run:t_ccccc3')).grey === 'Measured by the clicks that go nowhere: 25% today', 'what it is measured by', await x.card('run:t_ccccc3'));
  });

  await step('two requests in line: the second waits for the first, keeps its frame, and says when that is gone; one that failed keeps its card; left waiting, the words come back', async () => {
    const x = await up('/blocks?sl-variants', { space: PAGES_SPACE });
    await x.act({ output: 'variants', n: 2 });
    await x.board();
    const live = x.live();
    const n = () => x.page.evaluate(() => window.t_live['variants/make']?.n || 0);
    await x.ask('First one');
    await live.up();
    await live.say({ type: 'thread', thread: RUN('ddddd4', 'First one').thread });
    await x.until(() => window.__slNext.run('t_ddddd4')?.live);
    await x.pick(SHORT);
    await x.ask('Second one');
    await x.until(() => window.__slNext.waiting().length === 1);
    await x.ask('Third one');
    await x.until(() => window.__slNext.waiting().length === 2);
    must(await n() === 1 && await x.words() === '' && /Waiting: 2\s*Second one\s*Third one/.test(await x.$('.nx-panel').innerText()), 'they wait, in order', [await n(), await x.$('.nx-panel').innerText()]);
    await h.shot('in-line', x.page);
    await x.$('.nx-w1').nth(1).locator('[data-k="run-drop"]').click();
    must(same((await x.nx('waiting')).map((w) => w.text), ['Second one']), 'one taken out', await x.nx('waiting'));
    // (it is selected still: a press on it now would open it, a run going or not)
    must((await x.nx('board')).sel === SHORT, 'its frame is selected', await x.nx('board'));
    if (!(await x.$('.nx-card.open .nx-way').count())) await x.$('.nx-card.nx-run').filter({ hasText: 'Short page' }).locator('[data-k="run-open"]').click();
    await x.$('.nx-card.open .nx-way button').filter({ hasText: 'Discard' }).click();
    await x.until((id) => !window.__slNext.board().frames.some((f) => f.id === id), SHORT);
    await live.say({ type: 'error', message: 'The page could not be read.' });
    await live.end();
    await x.until(() => window.__slNext.waiting()[0]?.gone);
    const failed = await x.card('run:t_ddddd4');
    must(await n() === 1 && failed.kind === 'failure' && /The frame it was for is gone\./.test(await x.$('.nx-w1').innerText()), 'the first did not go; the second says why it does not start', [await n(), failed]);
    await x.page.evaluate(() => { document.querySelector('#stardust-host').shadowRoot.querySelector('[data-k="run-root"]').click(); });
    await new Promise((ok) => { setTimeout(ok, 300); });
    must(await n() === 1, 'a press of a script starts nothing', await n());
    await x.$('[data-k="run-root"]').click();
    await x.until(() => window.t_live['variants/make'].n === 2);
    must(!(await live.body()).from && (await live.body()).followUp === 'Second one' && !(await x.nx('waiting')).length, 'made from the page', await live.body());
    await live.say({ type: 'thread', thread: RUN('eeeee5', 'Second one').thread });
    await x.until(() => window.__slNext.run('t_eeeee5')?.live);
    must((await x.card('run:t_ddddd4'))?.kind === 'failure', 'the first one\'s card stays', await x.nx('panel'));
    // a failed run opened: why, its words again, or again as it was
    await x.$('.nx-card.nx-run').filter({ hasText: 'Nothing was made' }).locator('[data-k="run-open"]').click();
    must(/Nothing was made\s*The page could not be read\.\s*The page is as it was\.\s*Change the words\s*Send again/.test(await x.$('.nx-card.open').innerText()), 'what did not go, and why', await x.$('.nx-card.open').innerText());
    await h.shot('failed', x.page);
    await x.ask('Fourth one');
    await x.until(() => window.__slNext.waiting().length === 1);
    await live.end();
    await x.until(() => window.t_live['variants/make'].n === 3);
    must((await live.body()).followUp === 'Fourth one', 'the next one starts when the other ends', await live.body());
    const kinds = (await x.nx('panel')).cards.filter((c) => c.kind === 'failure' || c.kind === 'working').map((c) => c.kind);
    must(same(kinds, ['failure', 'failure', 'working']), 'each its own card', kinds);
    // a load: the ones in line are held, and one press sends it
    await x.ask('Fifth one');
    await x.until(() => window.__slNext.waiting().length === 1);
    await x.$(FIELD).fill('half a');
    await x.visit('/blocks?sl-variants');
    await x.board();
    await x.until(() => window.__slNext.waiting()[0]?.hold);
    await x.open();
    await new Promise((ok) => { setTimeout(ok, 500); });
    must(await n() === 0 && await x.words() === 'half a' && /Fifth one\s*Not sent yet\.\s*Send/.test(await x.$('.nx-w1').innerText()), 'held after a load, nothing sent', [await n(), await x.words(), await x.$('.nx-w1').innerText()]);
    await x.$('[data-k="run-send"]').click();
    await x.until(() => window.t_live['variants/make']?.n === 1);
    must((await live.body()).followUp === 'Fifth one', 'sent by the press', await live.body());
    // the board left with one in line: its words are in the ask, with what was typed
    await x.$(FIELD).fill('Sixth one');
    await x.$(FIELD).press('Enter');
    await x.until(() => window.__slNext.waiting().length === 1);
    await x.$(FIELD).fill('half b');
    await x.visit('/blocks?sl-variants');
    await x.board();
    await x.until(() => window.__slNext.waiting()[0]?.hold);
    await x.key('b');
    await x.until(() => window.__slNext.where().view === 'full' && !window.__slNext.moving());
    await x.until(() => /Sixth one/.test(document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-ask textarea')?.value || ''));
    must(/half b/.test(await x.words()) && !(await x.nx('waiting')).length && await n() === 0, 'the words are back, and nothing was sent', await x.words());
  });

  await step('a run stopped keeps what it made; a Stop that does not reach the server says so beside it; a run whose stream broke is followed on the server until it has ended', async () => {
    const x = await up('/blocks?sl-variants', { space: PAGES_SPACE });
    await x.act({ output: 'variants', n: 3 });
    let answer = null;
    await x.ctx.route('**/api/engine/stop', (r) => (answer ? r.fulfill({ json: answer }) : r.fulfill({ json: { error: 'the engine is not there' } })));
    await x.board();
    const live = x.live();
    await x.ask('Three of them');
    await live.up();
    const r = RUN('fffff6', 'Three of them', { only: 1 });
    await live.say({ type: 'thread', thread: r.thread }, { type: 'result', entry: r.plans }, { type: 'result', entry: r.made[0] });
    await x.until(() => window.__slNext.run('t_fffff6')?.live);
    const stop = x.$('.nx-ask [data-k=stop]');
    await stop.click();
    await x.until(() => /It could not be stopped: the engine is not there/.test(document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-hint')?.textContent || ''));
    must((await x.nx('run', 't_fffff6')).live && !(await x.$('.toastwrap').innerText()).trim(), 'it goes on, and says so once', null);
    await h.shot('stop-failed', x.page);
    // the stream breaks: the server goes on with it, and is asked until it has ended
    await live.lose();
    await x.until(() => window.__slNext.run('t_fffff6')?.going);
    must(/It is still being made/.test(await x.$('.nx-card.open').innerText()), 'still going', await x.$('.nx-card.open').innerText());
    x.world.threads.push(r.done());
    x.world.sets.push(r.set);
    await x.until(() => window.__slNext.run('t_fffff6').first === '1 of 3 made');
    must(!(await x.nx('run', 't_fffff6')).going && (await x.nx('board')).frames.some((f) => f.card === 'run:t_fffff6') && !/stopped/.test(await x.$('.nx-card.open').innerText()), 'what it made is there', await x.nx('board'));
    // stopped, then the same
    answer = { ok: true };
    await x.ask('Three more');
    await x.until(() => window.t_live['variants/make'].n === 2);
    const q = RUN('fffff8', 'Three more', { only: 1 });
    await live.say({ type: 'thread', thread: q.thread }, { type: 'result', entry: q.plans }, { type: 'result', entry: q.made[0] });
    await x.until(() => window.__slNext.run('t_fffff8')?.live);
    await stop.click();
    await x.until(() => window.__slNext.run('t_fffff8').lines.at(-1) === 'Stopped: what was made so far stays.');
    must((await x.card('run:t_fffff8')).live === 'Stopping…', 'stopping', await x.card('run:t_fffff8'));
    await live.lose();
    await x.until(() => !window.__slNext.run('t_fffff8').live);
    x.world.threads.push(q.done());
    x.world.sets.push(q.set);
    await x.until(() => window.__slNext.run('t_fffff8').first === '1 of 3 made');
    must((await x.$('.nx-card.open .nx-fr.no').allInnerTexts()).every((l) => /not made: it was stopped$/.test(l)), 'the ones not made were stopped', await x.$('.nx-card.open').innerText());
    await h.shot('stopped', x.page);
    // one that never reached the server: said, with its words
    await x.ask('Never sent');
    await x.until(() => window.t_live['variants/make'].n === 3);
    await live.lose();
    await x.until(() => window.__slNext.panel().cards.some((c) => c.kind === 'failure'));
    const no = x.$('.nx-card.open.nx-run');
    must(/Nothing was made/.test(await no.innerText()) && /Never sent/.test(await no.innerText()), 'it did not go', await no.innerText());
    await x.visit('/blocks?sl-variants');
    await x.board();
    must(await no.isVisible() && /The connection was lost before it began\./.test(await no.innerText()), 'the same after a load', await x.nx('panel'));
    await no.locator('[data-k="run-words"]').click();
    must(await x.words() === 'Never sent' && !(await x.nx('panel')).cards.some((c) => c.kind === 'failure'), 'its words again', await x.words());
  });

  await step('a run going on the server is shown as going: after a load, and on the page at full size; ended, what it made is there', async () => {
    const at = new Date().toISOString();
    const r = RUN('abcde7', 'Going elsewhere', { names: ['One', 'Two'] });
    const x = await up('/blocks', { space: PAGES_SPACE, data: (y) => { y.world.threads.push({ ...r.thread, engine: { conv: 1, sub: 1, at }, busy: { at }, entries: [...r.thread.entries, r.plans, r.made[0]] }); } });
    await x.until(() => window.__slNext.run?.('t_abcde7')?.going);
    must(!(await x.nx('panel')).open, 'a run elsewhere does not open the panel', null);
    await x.key('c');
    await x.until(() => window.__slNext.panel().open);
    await x.$('.nx-card.nx-run').filter({ hasText: '“One” is written. Now “Two”.' }).locator('[data-k="run-open"]').click();
    must(same(await x.$('.nx-card.open .nx-pl').evaluateAll((l) => l.map((e) => e.dataset.s)), ['done', 'next']) && await x.$('.nx-card.open [data-k="run-stop"]').isVisible(), 'its plan, and Stop', await x.card('run:t_abcde7'));
    x.world.threads[0] = r.done();
    x.world.sets.push(r.set);
    await x.until(() => window.__slNext.run('t_abcde7') && !window.__slNext.run('t_abcde7').going);
    await x.until(() => window.__slNext.run('t_abcde7').action);
    must((await x.nx('run', 't_abcde7')).first === '2 variants beside the page' && (await x.nx('run', 't_abcde7')).action.words === 'Open the drafts', 'ended', await x.nx('run', 't_abcde7'));
    // (marked going, and nothing heard of it for ten minutes: whether it goes is not known)
    const old = new Date(Date.now() - 11 * 60e3).toISOString();
    x.world.threads[0] = { ...r.thread, createdAt: old, engine: { conv: 1, sub: 1, at: old }, busy: { at: old }, entries: r.thread.entries.map((e) => ({ ...e, at: old })) };
    x.world.sets.length = 0;
    await x.visit('/blocks');
    await x.until(() => window.__slNext.run?.('t_abcde7'));
    must(!(await x.nx('run', 't_abcde7')).going, 'not going after ten minutes', await x.nx('run', 't_abcde7'));
  });

  await step('a save is told on the card of what is saved: that it did not go and why, that the answer did not come, that it is saved; a draft that is not taken off says so', async () => {
    const x = await up('/blocks?sl-variants', { space: PAGES_SPACE });
    let write = () => ({ error: 'The folder is locked.' });
    let wrote = 0;
    await x.ctx.route('**/api/pages/write', async (r) => { wrote += 1; const a = await write(); return a ? r.fulfill({ json: a }) : r.abort(); });
    let kept = false;
    await x.ctx.route('**/api/variants/written', (r) => { const b = r.request().postDataJSON(); if (kept) for (const [path, url] of Object.entries(b.urls)) x.world.saved[`${b.setId}/${path.split('/').pop()}`] = url; return r.fulfill({ json: kept ? { sets: x.sets() } : {} }); });
    await x.board();
    await x.open();
    await x.pick(BOLDER);
    const need = x.$('.nx-card.open .nx-need');
    const save = need.locator('[data-k="run-act"]');
    let go = null;
    write = () => new Promise((ok) => { go = () => ok({ error: 'The folder is locked.' }); });
    await save.click();
    await x.until(() => /Saving /.test(document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-card.open .nx-need .nx-live')?.textContent || ''));
    must(await save.isDisabled() && await need.locator('[data-k="run-quiet"]').isDisabled(), 'one at a time', null);
    while (!go) await new Promise((ok) => { setTimeout(ok, 20); });
    go();
    await need.locator('.nx-failure').waitFor({ timeout: T(20) });
    must(/Not saved to the site\s*The folder is locked\.\s*The draft is as it was\./.test(await need.innerText()) && await save.innerText() === 'Save again' && wrote === 1, 'it did not go', await need.innerText());
    await h.shot('not-saved', x.page);
    // no answer: neither saved nor not
    write = () => null;
    await save.click();
    await x.until(() => /We could not tell if it was saved/.test(document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-card.open .nx-need').textContent));
    must(await save.innerText() === 'Look again', 'its one button looks', await need.innerText());
    await save.click();
    await x.until(() => /It is not recorded as saved/.test(document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-card.open .nx-need').textContent));
    // written, and not recorded
    const path = BOLDER.slice(8);
    write = () => ({ urls: { [path]: `${h.api}/tall?${path.slice(1)}` } });
    await save.click();
    await x.until(() => /Stardust has no record of it/.test(document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-card.open .nx-need').textContent));
    must(!/Saved/.test(await x.$('.nx-card.open').innerText()), 'not told as saved', await need.innerText());
    kept = true;
    await save.click();
    await x.until(() => /It is not recorded/.test(document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-card.open .nx-need').textContent));
    await save.click();
    await x.until(() => window.__slNext.panel().cards.find((c) => c.open)?.tag === '3Quote first, bolder · saved');
    must(/Saved to the site, in its preview: open it\./.test(await need.innerText()) && (await save.count()) === 0 && (await x.nx('board')).frames.find((f) => f.id === BOLDER).state === 'saved' && !(await x.$('.toastwrap').innerText()).trim(), 'saved', [await need.innerText(), await x.nx('board')]);
    await h.shot('saved', x.page);
    // its frame now shows the page that was saved: the browser asks for that address by itself, when the frame's turn comes
    await x.until((id) => [...document.querySelectorAll('.sl-pv-frame')].some((el) => el.dataset.node === id && el.querySelector('iframe')?.contentWindow?.location.pathname === '/tall'), BOLDER);
    // changed again on the server: no more told as saved
    x.world.saved = {};
    await x.visit('/blocks?sl-variants');
    await x.board();
    await x.open();
    await x.pick(BOLDER);
    must(await save.innerText() === 'Save to the site' && !/Saved/.test(await need.innerText()), 'a draft again', await need.innerText());
    // a draft that is not taken off, then one that is, its card open
    let no = true;
    await x.ctx.route('**/api/variants/remove', (r) => (no ? r.fulfill({ json: { error: 'It is being shown to someone.' } }) : r.fallback()));
    await need.locator('[data-k="run-quiet"]').click();
    await need.locator('.nx-sorry').waitFor({ timeout: T(20) });
    must(/It is being shown to someone/.test(await need.innerText()) && (await x.nx('board')).frames.some((f) => f.id === BOLDER), 'it stays, and why', await need.innerText());
    no = false;
    await need.locator('[data-k="run-quiet"]').click();
    await x.until((id) => !window.__slNext.board().frames.some((f) => f.id === id), BOLDER);
    must((await x.nx('run', 't_b')).first === 'A draft, not on the board any more' && !(await x.nx('run', 't_b')).action, 'gone from the board, its request stays', await x.nx('run', 't_b'));
  });

  await step('at full size the same cards are there, and "Open the draft" goes to its frame on the board', async () => {
    const x = await up('/blocks', { space: PAGES_SPACE });
    await x.until(() => window.__slNext.run?.('t_b')?.action);
    await x.key('c');
    await x.until(() => window.__slNext.panel().open);
    const p = await x.nx('panel');
    must(same(p.cards.map((c) => [c.id, c.n]), [['run:t_a', 1], ['t_c', 2], ['run:t_b', 3]]), 'the same cards and numbers', p.cards);
    await x.$('.nx-card.nx-run', { }).filter({ hasText: 'Quote first, bolder' }).locator('[data-k="run-open"]').click();
    must((await x.card('run:t_b')).did === '1 variant of Quote first', 'the same words as on the board', await x.card('run:t_b'));
    await h.shot('full', x.page);
    await x.$('.nx-card.open [data-k="run-act"]').click();
    await x.board();
    await x.until((id) => window.__slNext.board().sel === id, BOLDER);
    must((await x.card('run:t_b')).open, 'its card open', await x.nx('panel'));
  });

  await step('a new page told in its card while it is made, and opened from it; its name first; a change asked of it says it is not written yet', async () => {
    const x = await up('/blocks?sl-variants', { space: PAGES_SPACE });
    await x.act({ output: 'new-page' });
    await x.board();
    await x.ask('A new page');
    await x.until(() => window.__slNext.ask().form === 'new-page');
    await x.$('.nx-ask .nx-ask-path input').fill('/blocks/winter');
    await x.$(FIELD).fill('A page about winter');
    await x.$(FIELD).press('Enter');
    const live = x.live('page/new');
    await live.up();
    const at = new Date().toISOString();
    const thread = { id: 't_np1', kind: 'designer', selector: 'main', offset: { x: 0.5, y: 0 }, label: 'New page', title: 'New page /blocks/winter', createdAt: at, newPage: { path: '/blocks/winter' }, engine: { conv: 1, sub: 1, at }, entries: [{ id: 'e_np1', author: 'designer', text: 'A page about winter', at }] };
    await live.say({ type: 'thread', thread }, { type: 'outline', bands: 3 });
    await x.until(() => window.__slNext.run('t_np1')?.live);
    await live.say({ type: 'draft', tool: 'make_page', html: '<div><h1>Winter</h1><p>Its words.</p></div><div><p>The second part of it.</p></div>' });
    await x.until(() => /^Making the page: \d sections? so far…$/.test(window.__slNext.panel().cards.find((c) => c.id === 'run:t_np1')?.live || ''));
    const c = await x.card('run:t_np1');
    must(/winter/.test(c.tag) && same(c.requests, ['A page about winter']) && (await x.nx('board')).frames.some((f) => f.card === 'run:t_np1' && f.n === c.n), 'its card, its name, its number', [c, await x.nx('board')]);
    await h.shot('page-live', x.page);
    const entry = { id: 'e_np2', author: 'stardust', text: 'An opening and a second part.', at, newPage: { path: '/blocks/winter', title: 'Winter, at last', description: '', html: '<body><main><div><h1>Winter</h1><p>Its words.</p></div></main></body>', blocks: [], images: [] } };
    await live.say({ type: 'result', entry });
    x.world.threads.push({ ...thread, engine: { conv: 1, sub: 1, done: true, at }, entries: [...thread.entries, entry] });
    await live.end();
    await x.until(() => window.__slNext.run('t_np1') && !window.__slNext.run('t_np1').live, null, 60);
    const run = await x.nx('run', 't_np1');
    must(run.first === 'Winter, at last' && run.action?.words === 'Open at full size' && /winter · new page/.test((await x.card('run:t_np1')).tag), 'what came of it', [run, await x.card('run:t_np1')]);
    await h.shot('page-done', x.page);
    // variants cannot be asked of a page that is not written: said in the ask, its words kept (a change can: 15a)
    await x.pick('newpage:t_np1');
    await x.ask('Make 2 variants of it');
    await x.until(() => /Save it first/.test(document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-ask')?.innerText || ''));
    must(await x.words() === 'Make 2 variants of it' && (await x.page.evaluate(() => window.t_live['variants/make'])) === undefined, 'kept, and nothing sent', await x.$('.nx-ask').innerText());
  });

  await step('"Do these" is one card, whatever it started: its runs go to the server under one name, and stand as one after a load', async () => {
    const act = (id, does, side) => ({ id, does, because: 'Seen in the usage.', findings: [], side, sides: ['page', 'variant'], where: null, who: null });
    const x = await up('/blocks?sl-variants', { space: PAGES_SPACE, data: async (y) => {
      await y.ctx.route('**/api/define/actions', (r) => r.fulfill({ json: { actions: [act('a1', 'Say the price first', 'page'), act('a2', 'A shorter page for phones', 'variant')] } }));
      await y.ctx.route('**/api/define/split', (r) => r.fulfill({ json: { split: { says: 'One changed page, and one variant for phones.', sides: {} } } }));
      await y.ctx.route('**/api/define/do', (r) => r.fulfill({ json: { runs: [{ output: 'changed-page', text: 'Say the price first', name: 'Price first', names: [], intents: [], findings: [] }, { output: 'variants', n: 1, text: 'A shorter page for phones', name: '', names: ['Shorter'], intents: [], findings: [] }] } }));
    } });
    await x.board();
    await x.until(() => window.__slActs.state.list.length === 2);
    await x.page.evaluate(() => window.__slActs.open('test'));
    await x.$('.nx-sg-act').first().waitFor({ timeout: T(15) });
    const boxes = x.$('.nx-sg-act input');
    for (const i of [0, 1]) { await boxes.nth(i).check({ timeout: T(15) }); await x.until((k) => window.__slActs.state.split && window.__slActs.state.list[k].tick, i); }
    await x.$('[data-k="sg-do"]').click();
    const live = x.live();
    await live.up();
    const first = await live.body();
    must(/^g_/.test(first.group?.id) && first.group.n === 2 && first.group.says === 'One changed page, and one variant for phones.', 'one name for its runs', first);
    const g = first.group;
    const a = RUN('aaa111', 'Say the price first', { names: ['Price first'], output: 'changed-page', group: g, setMore: { probes: {} } });
    const b = RUN('bbb222', 'A shorter page for phones', { names: ['Shorter'], group: g, setMore: { probes: {} } });
    await live.say({ type: 'thread', thread: a.thread });
    await x.until((id) => window.__slNext.panel().cards.some((c) => c.id === `run:${id}` && c.open), g.id);
    x.world.threads.push(a.done(), b.done());
    x.world.sets.push(a.set, b.set);
    await live.say({ type: 'error', message: 'It could not.' });
    await live.end();
    await x.until(() => window.t_live['variants/make'].n === 2);
    must((await live.body()).group?.id === g.id, 'the second under the same name', await live.body());
    await live.say({ type: 'thread', thread: b.thread });
    await x.until(() => window.__slNext.run('t_bbb222')?.live);
    must((await x.nx('panel')).cards.filter((c) => c.id === `run:${g.id}`).length === 1 && !(await x.card('run:t_bbb222')), 'one card', await x.nx('panel'));
    await live.end();
    await x.visit('/blocks?sl-variants');
    await x.board();
    await x.open();
    await x.until((id) => /“More air around the page”/.test(window.__slNext.panel().cards.find((y) => y.id === id)?.note || ''), `run:${g.id}`); // (said once its frames are drawn)
    const c = await x.card(`run:${g.id}`);
    const run = await x.nx('run', 't_aaa111');
    must(run.id === `run:${g.id}` && run.first === 'Two things made from what you ticked' && c.note.endsWith('With your change “More air around the page”.') && c.grey === 'One changed page, and one variant for phones.', 'one card after a load', [run, c]);
    must(/2 suggested actions, from the signals/.test(await x.$('.nx-card.open').innerText()) && (await x.nx('board')).frames.filter((f) => f.card === `run:${g.id}`).length === 2, 'where it came from, and its frames', await x.$('.nx-card.open').innerText());
    await h.shot('do-these', x.page);
  });

  await step('a draft shared by someone, whose request is not here: the board comes, its card has its words and no number, and no Discard', async () => {
    const x = await up('/blocks', { space: PAGES_SPACE });
    const r = RUN('ggggg1', 'A calmer page', { names: ['Calmer'], setMore: { fromOthers: true, sharedBy: 'Ana' } });
    x.world.sets.push({ ...r.set, threadId: 't_elsewhere' });
    await x.key('b');
    await x.board();
    await x.open();
    const id = `variant:${r.set.variants[0].path}`;
    const c = (await x.nx('panel')).cards.find((y) => y.id === `run:${r.set.id}`);
    must(c && !c.n && (await x.nx('board')).frames.find((f) => f.id === id)?.n === null, 'a card with no number', (await x.nx('panel')).cards);
    await x.pick(id);
    const o = await x.card(`run:${r.set.id}`);
    const said = await x.$('.nx-card.open').innerText();
    must(o.open && /Shared by Ana/.test(said) && /A calmer page/.test(said) && !/Discard/.test(said) && !/not made/.test(said), 'its card, open', said);
    await h.shot('shared', x.page);
    await x.ctx.close();
  });

  await step('In progress: what is not saved yet is listed and lit, the same things in both; what was saved lately after it; nothing is faded; kept for the tab', async () => {
    const x = await up('/blocks?sl-variants', { space: PAGES_SPACE });
    const at = new Date().toISOString();
    let says = () => ({ unsaved: [], saved: [], partial: true });
    let asked = 0;
    await x.ctx.route('**/api/site/progress', (r) => { asked += 1; const a = says(); return a ? r.fulfill({ json: a }) : r.abort(); });
    await x.ctx.route('**/api/pages/write', (r) => r.fulfill({ json: { urls: { [BOLDER.slice(8)]: `${h.api}/tall?bolder` } } }));
    await x.ctx.route('**/api/variants/written', (r) => { const b = r.request().postDataJSON(); for (const [path, url] of Object.entries(b.urls)) x.world.saved[`${b.setId}/${path.split('/').pop()}`] = url; return r.fulfill({ json: { sets: x.sets() } }); });
    await x.board();
    must(!(await x.nx('progress')).on, 'off until it is asked for', null);
    await x.until(() => document.querySelector('.sl-cv-bar [data-prog] i')?.textContent === '5'); // (how many, before it is on)
    const sw = (v) => x.page.locator(v ? '[data-prog]' : '[data-prog][aria-pressed=true]');
    await x.page.evaluate(() => { document.querySelector('[data-prog="1"]').click(); });
    must(!(await x.nx('progress')).on, 'a press of a script does not turn it', null);
    await sw(1).click();
    await x.until(() => window.__slNext.progress().state === 'read');
    must(!(await x.nx('panel')).open && await sw(1).getAttribute('aria-pressed') === 'true', 'the panel stays closed', null);
    const lit = async () => (await x.nx('board')).frames.filter((f) => f.mark).map((f) => `${f.id} ${f.mark}`).sort();
    const rows = async () => { const p = await x.nx('progress'); return [...p.unsaved.map((y) => `${y.on} unsaved`), ...p.saved.map((y) => `${y.on} saved`)].sort(); };
    const four = ['page:/blocks', SHORT, WIDE, QUOTE, BOLDER].map((id) => `${id} unsaved`).sort();
    must(same(await lit(), four) && same(await rows(), four), 'lit and listed: the same', [await lit(), await rows()]);
    await x.open();
    const list = x.$('.nx-prog');
    must(/^Not saved yet/.test(await list.innerText()) && /This page and this board only\./.test(await list.innerText()) && !/Everything is saved/.test(await list.innerText()), 'the list, and what it leaves out', await list.innerText());
    must((await x.page.locator('.sl-bd-node').evaluateAll((l) => l.map((e) => getComputedStyle(e).opacity))).every((o) => o === '1'), 'nothing is faded', null);
    await h.shot('in-progress', x.page);
    await list.locator('.nx-row', { hasText: 'Wide only' }).click();
    await x.until((id) => window.__slNext.board().sel === id, WIDE);
    must(/Wide only/.test(await list.locator('.nx-row.on').innerText()), 'a row picks its frame', null);
    // it cannot be read: what this page knows stays, and the rest is not said
    says = () => null;
    await sw(0).click();
    must(!(await lit()).length && !(await list.count()), 'Everything: as before', await lit());
    await sw(1).click();
    await x.until(() => window.__slNext.progress().state === 'failed');
    must(/What is saved could not be read[\s\S]*Try again/.test(await list.innerText()) && !/Everything is saved/.test(await list.innerText()) && same(await lit(), four), 'not read, said so', await list.innerText());
    await h.shot('in-progress-failed', x.page);
    says = () => ({ unsaved: [], saved: Object.keys(x.world.saved).length ? [{ kind: 'variant', on: BOLDER, page: { path: '/blocks', name: 'Blocks' }, title: 'Quote first, bolder', at }] : [] });
    await list.locator('[data-k="prog-again"]').click();
    await x.until(() => window.__slNext.progress().state === 'read');
    // a save: its row goes to Recent, after a new reading
    const was = asked;
    await x.pick(BOLDER);
    await x.page.locator('.sl-bd-tools [data-t="da"]').click();
    await x.until((id) => window.__slNext.progress().saved.some((y) => y.on === id), BOLDER);
    must(asked === was + 1 && same(await lit(), await rows()) && (await lit()).includes(`${BOLDER} saved`) && (await rows()).length === 5 && /Recent[\s\S]*saved today/.test(await list.innerText()), 'saved, and read once more', [asked - was, await lit(), await rows(), await list.innerText()]);
    await h.shot('in-progress-saved', x.page);
    await x.visit('/blocks?sl-variants');
    await x.board();
    await x.until(() => window.__slNext.progress().on && window.__slNext.progress().state === 'read');
    must(await sw(1).getAttribute('aria-pressed') === 'true', 'kept for the tab', null);
    // the same at full size: the parts of the page
    await x.key('b');
    await x.until(() => window.__slNext.where().view === 'full' && !window.__slNext.moving());
    await x.until(() => window.__slNext.progress().unsaved.length === 1 && window.__slNext.progress().state === 'read');
    must((await x.nx('progress')).unsaved[0].on === 'card:t_c', 'the page\'s own change', await x.nx('progress'));
    await x.ctx.close();
    // nothing left here: "Everything is saved" only when the whole site was read and has nothing left
    const y = await up('/tall');
    let left = { unsaved: [], saved: [], partial: true };
    await y.ctx.route('**/api/site/progress', (r) => r.fulfill({ json: left }));
    await y.key('c');
    const readAgain = async () => {
      if ((await y.nx('progress')).on) await y.page.locator('[data-prog][aria-pressed=true]').click();
      await y.page.locator('[data-prog="1"]').click();
      await y.until(() => window.__slNext.progress().state === 'read');
      return y.$('.nx-prog').innerText();
    };
    let words = await readAgain();
    must(/Nothing here\./.test(words) && /This page and this board only\./.test(words) && !/Everything is saved/.test(words), 'read in part: not everything', words);
    left = { unsaved: [{ kind: 'variant', on: 'variant:s_far~a', page: { path: '/blocks', name: 'Blocks' }, title: 'One', at }], saved: [] };
    words = await readAgain();
    must(/And 1 more elsewhere on this site\./.test(words) && !/Everything is saved/.test(words), 'one left elsewhere: not everything', words);
    left = { unsaved: [], saved: [] };
    words = await readAgain();
    must(/Everything is saved\./.test(words), 'all of it saved', words);
  });

  await step('a block\'s board: its frames wear their card\'s number, a card has the one action of its frame, one made from another page says where; the same list of what is not saved', async () => {
    const far = { proposalId: 'p_far1', threadId: 't_far', pageUrl: '', level: 'variant', block: 'cards', classes: ['night'], look: { class: 'night', note: 'A dark look' }, node: 'look:cards:night', from: 'block:cards', ops: [{ op: 'style', css: '.cards.night { background: rgb(20, 20, 40); }' }], note: 'A dark look', shown: true, at: '2026-12-16T11:00:00.000Z' };
    const x = await up('/eds?sl-component=cards', { space: PAGES_SPACE, data: (y) => y.ctx.route('**/api/site/changes', async (r) => { const a = await r.fetch(); const j = await a.json(); return r.fulfill({ response: a, json: { ...j, changes: [...j.changes, { ...far, pageUrl: `${new URL(r.request().headers().referer || 'http://127.0.0.1/').origin}/tall` }] } }); }) });
    await x.board();
    must(!(await x.nx('panel')).open && !(await x.$('.nx-on, .nx-pn, .nx-edge').count()), 'nothing by itself, and no mark of the page under it', null);
    await x.open();
    const b = await x.nx('board');
    must(same(b.frames.filter((f) => f.card).map((f) => [f.id, f.n, f.card, f.what]), [['look:cards:night', null, 'far:p_far1', 'a look'], ['block:cards-editorial', 2, 't_d', 'a direction'], ['look:cards-editorial:airy', 2, 't_d', 'a look'], ['block:offer-cards', 2, 't_d', 'a new block']]), 'the frames and their cards', b.frames);
    await x.pick('block:offer-cards');
    let c = await x.card('t_d');
    must(c.open && c.tag === '2Offer cards' && same(c.buttons.filter((y) => y.filled).map((y) => y.words), ['Save for the developers']) && await x.$('.nx-card.open .nx-frame [data-k="run-quiet"]').innerText() === 'Discard', 'the frame\'s own action', c);
    await h.shot('block', x.page);
    await x.pick('look:cards-editorial:airy');
    c = await x.card('t_d');
    must(c.tag === '2Airy' && same(c.buttons.filter((y) => y.filled).map((y) => y.words), ['Open its board']), 'another frame of the same card', c);
    await x.pick('look:cards:night');
    const card = x.$('.nx-card.open');
    must(/A dark look/.test(await card.innerText()) && /Asked for on Tall\./.test(await card.innerText()) && (await card.locator('a.nx-btn').getAttribute('href')).endsWith('/tall') && !(await card.locator('.nx-n').count()), 'made from another page', await card.innerText());
    await h.shot('far', x.page);
    let asked = 0;
    x.page.on('request', (r) => { if (/site\/progress/.test(r.url())) asked += 1; });
    const told = x.page.waitForResponse('**/api/site/progress');
    await x.page.locator('[data-prog="1"]').click();
    const all = (await (await told).json()).unsaved.length; // (how many the site has depends on the parts run before)
    await x.until(() => window.__slNext.progress().state === 'read');
    const p = await x.nx('progress');
    const lit = (await x.nx('board')).frames.filter((f) => f.mark).map((f) => f.id).sort();
    must(asked === 1 && same(p.unsaved.map((y) => y.on).sort(), lit) && lit.includes('block:offer-cards') && lit.includes('block:cards-editorial') && all > 2 && p.other === all - p.unsaved.length, 'what the server says of this block, lit and listed', [asked, p, lit, all]);
    await h.shot('block-in-progress', x.page);
  });

  await step('a frame taken off elsewhere leaves a card that says so; sixty frames are drawn, picked and lit in time', async () => {
    const x = await up('/blocks?sl-variants', { space: PAGES_SPACE });
    await x.board();
    await x.open();
    await x.pick(BOLDER);
    // (taken off elsewhere: the board reads the sets again and it is not among them)
    x.world.gone.push('vs_bbbbb2/quote-first-bold');
    await x.pick(SHORT);
    await x.$('.nx-card.open [data-k="run-quiet"]').click();
    await x.until((id) => !window.__slNext.board().frames.some((f) => f.id === id), BOLDER);
    must((await x.nx('board')).sel === null && (await x.nx('panel')).open && (await x.nx('panel')).cards.find((c) => c.id === 'run:t_b').sum === 'A draft, not on the board any more', 'said, and nothing breaks', await x.nx('panel'));
    must(!(await x.nx('run', 't_b')).action, 'nothing to press for it', null);
    await x.ctx.close();
    const y = await up('/blocks?sl-variants', { space: PAGES_SPACE, data: (z) => {
      for (let i = 0; i < 6; i += 1) {
        const r = RUN(`many0${i}`, `Ten more, ${i}`, { names: Array.from({ length: 10 }, (_, k) => `Take ${i} ${k}`) });
        z.world.threads.push(r.done());
        z.world.sets.push(r.set);
      }
    } });
    await y.board();
    await y.until(() => window.__slNext.board().frames.length === 65);
    await y.open();
    // (what one press holds the page for, the overlay's work and the drawing: a few milliseconds here, never near what a hand feels)
    await y.page.evaluate(() => { window.t_long = []; new PerformanceObserver((l) => window.t_long.push(...l.getEntries().map((e) => Math.round(e.duration)))).observe({ type: 'event', durationThreshold: 16 }); });
    const ids = (await y.nx('board')).frames.map((f) => f.id);
    for (const id of [ids[10], ids[40], ids[64]]) await y.pick(id);
    must((await y.nx('panel')).cards.length === 9 && (await y.nx('panel')).cards.find((c) => c.open).tag === '9Take 5 9 · draft', 'the last one picked, its card open', await y.nx('panel'));
    await y.page.locator('[data-prog="1"]').click();
    await y.until(() => window.__slNext.progress().state === 'read' && window.__slNext.board().frames.filter((f) => f.mark).length === 65);
    const long = await y.page.evaluate(() => window.t_long);
    must(Math.max(0, ...long) < 500, 'no press holds the page', long);
    await h.shot('sixty', y.page);
  });
};
