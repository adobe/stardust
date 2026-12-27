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
// Step 8, just ask: a part found from words, asked about when there are several, taken back; a question answered in a card; the moves, in view.
import { FIELD, OPEN, hand, must, picture, same } from '../next-hand.mjs';

export default async (h) => {
  const { up, step } = hand(h, '08d');
  const PAGE = '/ask-me';
  const px = (x, q, p = 'font-size') => x.css(q, p);
  const ONE = '.cards > div:nth-child(1) h3';
  const TWO = '.cards > div:nth-child(2) h3';
  const open = async (x) => (await x.panel()).cards.find((c) => c.open) || null;
  const moves = (x) => x.page.evaluate(() => window.__slNext.moves());
  const blur = (x) => x.page.evaluate(() => document.querySelector('#stardust-host').shadowRoot.activeElement?.blur());
  const answered = (x) => x.page.waitForFunction((q) => { const c = document.querySelector('#stardust-host').shadowRoot.querySelector(q); return c?.dataset.kind === 'answer' && !c.querySelector('.nx-lv') && !!c.querySelector('.nx-did, .nx-failure'); }, OPEN, { timeout: h.T(15) });
  const inside = (x, q) => x.shadow((root, s) => { const el = root.querySelector(s); return el ? el.innerText.replace(/\s+/g, ' ').trim() : null; }, q);

  await step('the page is sent as a list only with nothing pointed at: what is drawn, links by their path, nothing of ours', async () => {
    const x = await up(PAGE);
    const ix = await x.page.evaluate(() => window.__slNext.index());
    const all = JSON.stringify(ix);
    must(ix.blocks.map((b) => b.block).join() === 'hero,links,cards,default-content' && !/zz-hidden|who=me|elsewhere\.example/.test(all) && ix.parts.some((p) => p.kind === 'link' && p.path === '/tall' && p.block === 1), 'the list', ix);
    must(await x.page.evaluate((l) => l.every((p) => document.querySelectorAll(p.selector).length === 1), ix.parts), 'each selector is of one thing', ix.parts);
    const big = await x.page.evaluate(() => { const m = document.querySelector('main'); for (let i = 0; i < 400; i += 1) { const e = document.createElement('h2'); e.textContent = `Title ${i} ${'word '.repeat(30)}`; m.append(e); } const got = window.__slNext.index(); return [got.parts.length, JSON.stringify(got).length, Math.max(...got.parts.map((p) => p.text.length))]; });
    must(big[0] <= 200 && big[1] < 60000 && big[2] <= 80, 'no more than its bounds', big);
    await x.visit(PAGE);
    await x.at('.hero h1');
    await x.tell('zz-shown');
    const sent = x.calls.filter((c) => c.route === 'ask/route');
    must(sent.length && sent.every((c) => !c.body.page), 'not sent for a part that is pointed at', sent.map((c) => Object.keys(c.body)));
  });

  await step('a request that names a part goes to that part, says so while it works and after, and is kept with its card', async () => {
    const x = await up(PAGE);
    await x.tell('make “First range” bigger');
    must(await px(x, ONE) === '30px' && await px(x, TWO) === '18px', 'that part changed', [await px(x, ONE), await px(x, TWO)]);
    const c = await open(x);
    must(c?.n === 1 && /Chosen from your words, “.*”\. Not this part\?/.test(c.says || await inside(x, `${OPEN} .nx-ans`)), 'the card says where it comes from', [c, await inside(x, `${OPEN} .nx-ans`)]);
    must(x.calls.find((k) => k.route === 'threads').body.chosen?.by === 'words' && x.calls.find((k) => k.route === 'reply').body.moves === true && (await moves(x)).map((m) => m.move).join() === 'point', 'and is kept so', x.calls.filter((k) => k.route === 'threads'));
    await x.shot('found');
    await x.kept();
    await x.again();
    const again = await x.page.evaluate(() => window.__stardustLive.state.threads.map((t) => t.chosen || null));
    must(again.length === 1 && again[0]?.by === 'words' && again[0].words === 'First range', 'also after a reload', again);
    must(!(await moves(x)).length, 'no move is made again', await moves(x));
  });

  await step('the words fit several parts: they are lettered on the page, and a letter, a press on a part or Skip answers', async () => {
    const x = await up(PAGE);
    await x.send('make the titles bigger');
    await x.page.waitForTimeout(700);
    const first = await x.panel();
    const say = await inside(x, '.nx-q');
    const boxes = await x.shadow((root) => [...root.querySelectorAll('.xbox.nx-cand.nx-abc .xtag')].map((e) => e.textContent).sort());
    if (!say) must(false, 'a question', [first.cards, x.calls.map((c) => c.route)]);
    const seen = await x.shadow((root) => [...root.querySelectorAll('.xbox.nx-cand')].map((b) => { const q = b.getBoundingClientRect(); return [b.checkVisibility(), Math.round(q.width), Math.round(q.height)]; }));
    must(seen.length === 4 && seen.every((b) => b[0] && b[1] > 20 && b[2] > 10), 'each part has its outline', seen);
    must(boxes.length === 3 && boxes[0] === 'A' && /Or point at them on the page/.test(say), 'lettered', [boxes, say]);
    await x.shot('which');
    await blur(x);
    await x.page.keyboard.press('b');
    await x.idle();
    await x.page.waitForTimeout(500);
    must(await x.page.evaluate(() => window.__slNext.where().view) === 'full' && x.n('reply') === 1 && (await x.page.evaluate(() => window.__stardustLive.state.threads[0].selectors?.length)) === 2 && !(await x.shadow((root) => root.querySelectorAll('.xbox.nx-cand').length)), 'B is the second of them, not the board', x.calls.map((c) => c.route));
    must(x.n('ask/route') === 1, 'nothing asked again', x.n('ask/route'));
    const y = await up(PAGE);
    await y.send('make the titles bigger');
    await y.until(() => !!document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-q'), 'the question');
    await y.page.locator(TWO).click();
    await y.idle();
    await y.page.waitForTimeout(500);
    const t = await y.page.evaluate(() => window.__stardustLive.state.threads.map((k) => [k.selector, k.chosen || null]));
    must(y.n('reply') === 1 && t.length === 1 && !t[0][1] && await y.page.evaluate(([s, q]) => { const el = document.querySelector(s); const h3 = document.querySelector(q); return el === h3 || el.contains(h3); }, [t[0][0], TWO]), 'the part that was pressed, and not "from your words"', t);
  });

  await step('no part has that name: the words stay, and the next press on a part sends them there', async () => {
    const x = await up(PAGE);
    await x.send('make the price table bigger');
    await x.until(() => /Point at the part, or say where it is\./.test(document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-ask').innerText), 'the note');
    must(await x.$(FIELD).inputValue() === 'make the price table bigger' && !x.n('reply'), 'the words are there still', await x.$(FIELD).inputValue());
    await x.page.locator(ONE).click();
    await x.idle();
    await x.page.waitForTimeout(400);
    must(x.n('reply') === 1 && await px(x, ONE) === '30px' && !(await x.$(FIELD).inputValue()), 'sent there', [x.n('reply'), await px(x, ONE)]);
  });

  await step('"Not this part?": left by Escape with nothing changed; a press on another part moves the card and its change', async () => {
    const x = await up(PAGE);
    await x.tell('make “First range” bigger');
    await x.$(`${OPEN} [data-k=not-this]`).click();
    if (await x.$('.nx-q').count()) await x.$('.nx-q [data-k=skip]').click(); else { must(/Point at the part on the page/.test(await inside(x, `${OPEN} .nx-aim`)), 'it asks', null); await blur(x); await x.page.keyboard.press('Escape'); }
    await x.page.waitForTimeout(200);
    must(!(await x.$('.nx-aim').count()) && await px(x, ONE) === '30px' && x.n('reply') === 1, 'left', await px(x, ONE));
    await x.$(`${OPEN} [data-k=not-this]`).click();
    await x.page.locator(TWO).click();
    await x.page.waitForTimeout(200);
    await x.idle();
    await x.page.waitForTimeout(500);
    const sel = x.calls.find((c) => c.route === 'thread/selectors');
    must(sel?.body.chosen === null && await px(x, ONE) === '18px', 'the change on the first part is off', [sel?.body, await px(x, ONE), await px(x, TWO)]);
    must((await x.page.evaluate(() => window.__stardustLive.state.threads.length)) === 1 && !(await x.$(`${OPEN} .nx-chosen`).count()) && x.calls.filter((c) => c.route === 'reply')[1].body.text === 'make “First range” bigger', 'one card, the same words', null);
    await x.undo();
    await x.page.waitForTimeout(300);
    must(await px(x, ONE) === '18px', 'taken back, the first part stays as it was', await px(x, ONE));
  });

  await step('a question is a card with what it rests on, no number and no change; asked on in it; its × removes it; kept over a reload', async () => {
    const x = await up(PAGE);
    await x.send('How do I limit a change to one page?');
    await answered(x);
    let c = await open(x);
    must(c.kind === 'answer' && c.tag === 'Docs' && !c.n && c.did === 'Set how far it reaches first.' && c.about === 'docs' && same(c.sources, ['How far a change reaches']), 'the card', c);
    must(!x.n('reply') && !x.n('threads') && await x.shadow((root) => root.querySelector('.nx-bar [data-n=mark]').classList.contains('ring')) && !(await x.$(`${OPEN} [data-k=undo], ${OPEN} [data-k=more]`).count()), 'no change', x.calls.map((k) => k.route));
    must(await x.$(FIELD).getAttribute('placeholder') === 'Ask more about this…', 'the ask', await x.$(FIELD).getAttribute('placeholder'));
    await x.shot('answer');
    await x.$(`${OPEN} .nx-src`).click();
    await x.until((q) => !!document.querySelector('#stardust-host').shadowRoot.querySelector(`${q} .nx-guide p`)?.textContent.length, 'the section', OPEN);
    await x.send('How many times?');
    await x.page.waitForTimeout(150);
    await answered(x);
    must(x.calls.filter((k) => k.route === 'answer')[1].body.threadId && (await x.page.evaluate(() => window.__stardustLive.state.threads.length)) === 1, 'one card', x.calls.filter((k) => k.route === 'answer').map((k) => k.body.threadId));
    await x.kept();
    await x.again();
    if (!(await x.panel()).open) await x.$('.nx-bar [data-n=changes]').click();
    c = (await x.panel()).cards;
    must(c.length === 1 && c[0].kind === 'answer' && !c[0].n, 'after a reload', c);
    if (c[0].open) await x.$(`${OPEN} [data-k=drop]`).click(); else { await x.$('.nx-answer').hover(); await x.$('.nx-answer [data-k=drop]').click(); }
    await x.until(() => !window.__stardustLive.state.threads.length, 'removed');
  });

  await step('"where is" opens the place at once and says so; another place is a button; a failed question can be asked again; no markup of the model\'s is drawn', async () => {
    const x = await up(PAGE);
    await x.send('Where do I save this?');
    await answered(x);
    await x.until(() => window.__slNext.moves().length === 1, 'the move');
    must((await moves(x))[0].move === 'versions' && await x.$('.menu .vm').count() && await x.$('.nx-bar [data-n=versions].open').count() && /Opened Versions/.test(await inside(x, `${OPEN} .nx-ans`)) && !(await x.$(`${OPEN} [data-k=show-me]`).count()), 'Versions is open', [await moves(x), await inside(x, `${OPEN} .nx-ans`)]);
    await x.shot('where');
    await x.page.keyboard.press('Escape');
    await x.send('And the other page?');
    await x.page.waitForTimeout(150);
    await answered(x);
    must((await moves(x)).length === 1, 'nothing by itself', await moves(x));
    await x.$(`${OPEN} [data-k=show-me]`).click();
    await x.until(() => window.__slNext.width()?.w === 390 || !!document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-width'), 'the width');
    await x.page.evaluate(() => window.__slNext.move({ move: 'width', width: 'desktop' }));
    await x.send('Is it <b>bold</b>?');
    await x.page.waitForTimeout(150);
    await answered(x);
    must(!(await x.page.evaluate(() => window.t_bad)) && !(await x.$(`${OPEN} .nx-ans img`).count()) && !(await x.$(`${OPEN} .nx-src`).count()) && /From what Stardust knows in general/.test(await inside(x, `${OPEN} .nx-ans`)), 'as words, and no source it was not given', await inside(x, `${OPEN} .nx-ans`));
    await x.page.route('**/api/answer', (q) => q.fulfill({ contentType: 'text/event-stream', body: 'data: {"type":"error","message":"The answer took too long."}\n\n' }));
    await x.send('Is it broken?');
    await x.page.waitForTimeout(150);
    await answered(x);
    for (let i = h.problems.length - 1; i >= 0; i -= 1) if (/took too long/.test(h.problems[i])) h.problems.splice(i, 1); // (the failure the step asked for)
    must(/No answer came/.test(await inside(x, `${OPEN} .nx-need`)) && await x.$(`${OPEN} [data-k=again]`).count(), 'it says so', await inside(x, `${OPEN}`));
  });

  await step('asked at a part, a question makes no comment there and is told the part', async () => {
    const x = await up(PAGE);
    await x.at('.hero h1');
    await x.send('How do I limit this change?');
    await answered(x);
    const a = x.calls.find((c) => c.route === 'answer').body;
    must(a.part?.selector && !x.n('reply') && same(await x.page.evaluate(() => window.__stardustLive.state.threads.map((t) => t.kind)), ['answer']), 'one card', [a, x.calls.map((c) => c.route)]);
    await x.page.locator(ONE).click();
    await x.tell('make it bigger');
    must((await open(x))?.n === 1 && await px(x, ONE) === '30px', 'a change after it is the first', (await x.panel()).cards);
  });

  const threads = (x) => x.page.evaluate(() => window.__stardustLive.state.threads.map((t) => ({ kind: t.kind, sel: t.selector, asks: t.entries.filter((e) => e.author === 'designer' && e.text).map((e) => e.text) })));
  const replies = (x) => x.calls.filter((c) => c.route === 'reply').map((c) => c.body);
  const BIGGER = 'make “First range” bigger';
  const settle = async (x) => { await x.page.waitForTimeout(250); await x.idle(); await x.page.waitForTimeout(500); };
  const alone = async (x) => { for (let i = 0; i < 4 && await x.page.evaluate(() => window.__slNext.ask().about !== 'page'); i += 1) { await blur(x); await x.page.keyboard.press('Escape'); await x.page.waitForTimeout(150); } };

  await step('"Not this part?" in a card that held a request before: that request and its change stay, the one from words goes, with its files, to a card of the other part', async () => {
    const x = await up(PAGE);
    await x.at(ONE);
    await x.tell('Quieter, zz-calm');
    must(await px(x, ONE, 'color') === 'rgb(1, 2, 3)', 'changed on purpose', await px(x, ONE, 'color'));
    await alone(x);
    await x.$('.nx-ask input[type=file]').setInputFiles({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('Some notes') });
    await x.until(() => window.__slNext.ask().files.length === 1 && !document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-ask .nx-ask-spin'), 'the file');
    await x.tell(BIGGER);
    must(await px(x, ONE) === '30px' && (await threads(x)).length === 1, 'found, in the same card', [await px(x, ONE), await threads(x)]);
    await x.$(`${OPEN} [data-k=not-this]`).click();
    await x.page.locator(TWO).click();
    await settle(x);
    const last = replies(x).at(-1);
    must(last.text === BIGGER && last.refs.length === 1, 'the same words and file', [last.text, last.refs]);
    must(await px(x, ONE) === '18px' && await px(x, TWO) === '30px' && await px(x, ONE, 'color') === 'rgb(1, 2, 3)', 'only that change moved', [await px(x, ONE), await px(x, TWO), await px(x, ONE, 'color')]);
    must((await threads(x)).length === 2 && !(await x.$('.nx-chosen').count()), 'a card of its own', await threads(x));
    await x.undo();
    await x.page.waitForTimeout(300);
    must(await px(x, ONE) === '18px' && await px(x, TWO) === '18px' && await px(x, ONE, 'color') === 'rgb(1, 2, 3)', 'taken back, the first part as it was', [await px(x, ONE), await px(x, TWO), await px(x, ONE, 'color')]);
  });

  await step('"Not this part?" with other parts to choose from is over with Escape, Point and its card: a press on a part after it moves nothing', async () => {
    const x = await up(PAGE);
    await x.tell(BIGGER);
    const ask = async () => {
      await x.page.evaluate((q) => { window.__stardustLive.state.threads[0].chosen.others = [{ label: 'Second range', selectors: [q] }]; }, TWO);
      await x.$(`${OPEN} [data-k=not-this]`).click();
      await x.$('.nx-q').waitFor();
    };
    const same1 = async (how) => { await x.page.locator('.hero h1').click(); await x.page.waitForTimeout(400); await x.idle(); must(x.n('reply') === 1 && x.n('thread/selectors') === 0 && await px(x, ONE) === '30px' && !(await x.$('.nx-q').count()), how, [x.calls.map((c) => c.route), await px(x, ONE)]); };
    await ask();
    await blur(x);
    await x.page.keyboard.press('Escape');
    await same1('after Escape');
    await alone(x);
    if (!(await x.panel()).open) await x.page.keyboard.press('c');
    await x.$('.nx-card [data-k=open]').first().click();
    await ask();
    // seen as the press ends, before anything else can draw the card again
    const use = async (q) => {
      const b = x.$('.nx-bar [data-n=use]');
      await b.evaluate((e, sel) => { window.t_left = null; e.addEventListener('click', () => { setTimeout(() => { window.t_left = e.getRootNode().querySelectorAll(sel).length; }, 0); }, { once: true }); }, q);
      await b.click();
      await x.until(() => window.t_left !== null, 'seen');
      return x.page.evaluate(() => window.t_left);
    };
    const left = await use('.nx-q');
    must(left === 0, 'over with Point', [left, await x.page.evaluate(() => [window.__stardustLive.state.select, window.__slNext.ask(), window.__stardustLive.state.open]), await inside(x, OPEN)]);
    await x.$('.nx-bar [data-n=point]').click();
    await same1('after Point off');
    // with no other part to choose from: the line that waits for a press
    await alone(x);
    if (!(await x.panel()).open) await x.page.keyboard.press('c');
    await x.$('.nx-card [data-k=open]').first().click();
    await x.page.evaluate(() => { window.__stardustLive.state.threads[0].chosen.others = []; });
    await x.$(`${OPEN} [data-k=not-this]`).click();
    await x.$('.nx-aim').waitFor();
    const line = await use('.nx-aim');
    must(line === 0, 'the line too', [line, await inside(x, OPEN)]);
  });

  await step('the request that failed at the other part, sent again, takes the change off the first', async () => {
    const x = await up(PAGE);
    await x.tell(BIGGER);
    let no = true;
    await x.page.route('**/api/reply', (r) => (no ? r.fulfill({ contentType: 'text/event-stream', body: 'data: {"type":"error","message":"busy now"}\n\n' }) : r.continue()));
    await x.$(`${OPEN} [data-k=not-this]`).click();
    if (await x.$('.nx-q').count()) await x.page.locator(TWO).click(); else await x.page.locator(TWO).click();
    await settle(x);
    for (let i = h.problems.length - 1; i >= 0; i -= 1) if (/busy now/.test(h.problems[i])) h.problems.splice(i, 1); // (the failure the step asked for)
    no = false;
    await x.$(`${OPEN} [data-k=again]`).click();
    await settle(x);
    must(replies(x).at(-1).replaces?.length === 1 && await px(x, ONE) === '18px' && await px(x, TWO) === '30px', 'one change, on the other part', [replies(x).at(-1).replaces, await px(x, ONE), await px(x, TWO)]);
  });

  await step('"Not this part?" and a press on a part that has a card: the request goes on in that card', async () => {
    const x = await up(PAGE);
    await x.at(TWO);
    await x.tell('Quieter, zz-calm');
    await alone(x);
    await x.tell(BIGGER);
    await x.$(`${OPEN} [data-k=not-this]`).click();
    await x.page.locator(TWO).click();
    await settle(x);
    const l = await threads(x);
    must(l.length === 2 && l[0].asks.length === 2 && await px(x, ONE) === '18px' && await px(x, TWO) === '30px', 'one card for one part', [l, await px(x, ONE), await px(x, TWO)]);
  });

  await step('a picture dropped while an answer is open is a change of its own; the answer taken away takes nothing with it', async () => {
    const x = await up(PAGE);
    await x.send('How do I limit this change?');
    await answered(x);
    await x.drop('img.pic', await picture(h, 'red'));
    await x.page.waitForTimeout(1200);
    const l = await x.page.evaluate(() => window.__stardustLive.state.threads.map((t) => [t.kind, t.entries.some((e) => e.tuners?.length)]));
    must(same(l, [['answer', false], ['designer', true]]), 'in a card of the picture', l);
    const now = await x.page.locator('img.pic').getAttribute('src');
    await x.$('.nx-card[data-kind=answer] [data-k=drop]').click();
    await x.page.waitForTimeout(600);
    must((await threads(x)).length === 1 && await x.page.locator('img.pic').getAttribute('src') === now && !/svg/.test(now), 'the picture stays', now.slice(0, 40));
  });

  await step('no words are lost: typed under an answer that is taken away, or sent at a part while its question is read', async () => {
    const x = await up(PAGE);
    await x.send('How do I limit this change?');
    await answered(x);
    await x.$(FIELD).fill('A long follow-up');
    await x.$(`${OPEN} [data-k=drop]`).click();
    await x.page.waitForTimeout(500);
    must(await x.$(FIELD).inputValue() === 'A long follow-up', 'in the ask', await x.$(FIELD).inputValue());
    // typed after the press, while the server takes the answer away
    const w = await up(PAGE);
    let gone = null;
    const taking = new Promise((ok) => { gone = ok; });
    await w.page.route('**/api/thread/delete', async (r) => { await taking; await r.continue(); });
    await w.send('How do I limit this change?');
    await answered(w);
    await w.$(`${OPEN} [data-k=drop]`).click();
    await w.$(FIELD).fill('What comes next');
    gone();
    for (let i = 0; i < 60 && (await threads(w)).length; i += 1) await w.page.waitForTimeout(50);
    must(!(await threads(w)).length && await w.$(FIELD).inputValue() === 'What comes next', 'typed while it goes', [await w.$(FIELD).inputValue(), await threads(w)]);
    const y = await up(PAGE);
    let go = null;
    const held = new Promise((ok) => { go = ok; });
    await y.page.route('**/api/ask/route', async (r) => { await held; await r.continue(); });
    await y.at(ONE);
    await y.send('How do I limit this change?');
    await y.page.waitForTimeout(200);
    await y.send('make this bigger');
    await y.page.waitForTimeout(200);
    go();
    for (let i = 0; i < 60 && y.n('reply') < 1; i += 1) await y.page.waitForTimeout(100);
    await settle(y);
    must(await px(y, ONE) === '30px' && y.n('answer') === 1, 'sent, at its part', [await px(y, ONE), y.calls.map((c) => c.route), await threads(y)]);
  });

  await step('a move that comes when the person is somewhere else is not made: it is a button on the card', async () => {
    const x = await up(PAGE);
    let go = null;
    const held = new Promise((ok) => { go = ok; });
    await x.page.route('**/api/answer', async (r) => { await held; await r.continue(); });
    await x.send('Where do I save this?');
    await x.page.waitForTimeout(200);
    await x.at(ONE);
    await x.$(FIELD).fill('Half a request');
    go();
    await x.until(() => window.__stardustLive.state.threads.some((t) => t.kind === 'answer' && t.entries.some((e) => e.answer)), 'the answer');
    await x.page.waitForTimeout(500);
    must(!(await x.$('.menu').count()) && !(await moves(x)).length && await x.$(FIELD).inputValue() === 'Half a request', 'left as they were', [await moves(x), await x.$(FIELD).inputValue()]);
    await x.page.evaluate(() => { document.querySelector('#stardust-host').shadowRoot.activeElement?.blur(); });
    if (!(await x.panel()).open) await x.page.keyboard.press('c');
    if (await x.$('.nx-card[data-kind=answer] [data-k=open]').count()) await x.$('.nx-card[data-kind=answer] [data-k=open]').click();
    must(await x.$(`${OPEN} [data-k=show-me]`).count() === 1, 'a button', await inside(x, OPEN));
  });

  await step('a title that fades in as it is scrolled to is among the parts', async () => {
    const x = await up(PAGE);
    await x.page.evaluate((q) => { document.querySelector(q).style.opacity = 0; }, TWO);
    const ix = await x.page.evaluate(() => window.__slNext.index());
    must(ix.parts.some((p) => p.text === 'Second range'), 'listed', ix.parts.map((p) => p.text));
  });

  await step('in an answer\'s card a question goes on, a change is a card of its own: at the part named, or at the one the question was asked at', async () => {
    const x = await up(PAGE);
    await x.send('How do I limit this change?');
    await answered(x);
    await x.send('And is it saved?');
    await x.page.waitForTimeout(150);
    await answered(x);
    const [first] = (await x.panel()).cards;
    must((await x.panel()).cards.length === 1 && x.calls.filter((c) => c.route === 'answer').length === 2 && x.calls.filter((c) => c.route === 'answer')[1].body.threadId === first.id, 'one card, two questions', (await x.panel()).cards);
    await x.tell('make “First range” bigger');
    let c = await open(x);
    must(await px(x, ONE) === '30px' && c?.kind !== 'answer' && c.n === 1 && x.n('answer') === 2 && (await x.panel()).cards.length === 2, 'the change has its own', [await px(x, ONE), (await x.panel()).cards]);
    const y = await up(PAGE);
    await y.at(ONE);
    await y.send('How do I limit this change?');
    await answered(y);
    await y.again();
    if (!(await y.panel()).open) await y.page.keyboard.press('c');
    if (await y.$('.nx-card [data-k=open]').count()) await y.$('.nx-card [data-k=open]').first().click();
    await y.tell('make it bigger');
    c = await open(y);
    const at = await y.page.evaluate((q) => { const el = document.querySelector(q); return window.__stardustLive.state.threads.filter((t) => t.kind === 'designer').map((t) => document.querySelector(t.selector) === el); }, ONE);
    must(await px(y, ONE) === '30px' && await px(y, TWO) === '18px' && same(at, [true]) && c?.kind !== 'answer', 'at its part, also after a load', [await px(y, ONE), at, c]);
  });

  await step('words sent in an answer\'s card stand there while they are read, and are never lost: not told which they are, they are a question; the page loaded again, they are there', async () => {
    const x = await up(PAGE);
    await x.send('How do I limit this change?');
    await answered(x);
    let how = 'hold';
    let go = null;
    const held = new Promise((ok) => { go = ok; });
    await x.page.route('**/api/ask/route', async (r) => { if (how === 'hold') await held; await r.fulfill({ json: { error: 'no' } }).catch(() => {}); });
    await x.send('Make all of it calmer');
    await x.page.waitForTimeout(300);
    must(await x.$(FIELD).inputValue() === 'Make all of it calmer' && await x.$(FIELD).evaluate((e) => e.readOnly), 'in sight while they are read', await x.$(FIELD).inputValue());
    how = 'no';
    go();
    await x.page.waitForTimeout(150);
    await answered(x);
    await x.until(() => window.__stardustLive.state.threads[0].entries.length === 4, 'asked');
    must((await x.panel()).cards.length === 1 && x.n('reply') === 0 && await x.$(FIELD).inputValue() === '', 'a question, in the card', (await x.panel()).cards);
    how = 'hold';
    await x.page.unroute('**/api/ask/route');
    await x.page.route('**/api/ask/route', () => {});
    await x.send('Make it warmer');
    await x.page.waitForTimeout(200);
    await x.again();
    must((await open(x))?.kind === 'answer' && await x.$(FIELD).inputValue() === 'Make it warmer', 'in the card\'s ask after a load', await x.$(FIELD).inputValue());
  });

  await step('the moves of an answer: made in order, said in one line, listed in the card; another page is only a button; none is made twice', async () => {
    const x = await up(PAGE);
    await x.at('.hero h1');
    await x.tell('zz-shown');
    await x.until(() => window.__slNext.moves().length === 2, 'two moves');
    must(same((await moves(x)).map((m) => m.move), ['point', 'width']) && new URL(x.page.url()).pathname === PAGE, 'the third waits for a press', [await moves(x), x.page.url()]);
    must((await open(x))?.n === 1, 'the card is the one that was asked in', await open(x));
    await x.page.evaluate(() => window.__slNext.move({ move: 'width', width: 'desktop' }));
    must(!(await x.page.evaluate(() => window.__slNext.move({ move: 'page', path: '/tall' }))) && !(await x.page.evaluate(() => window.__slNext.move({ move: 'save' }))) && !(await x.page.evaluate(() => window.__slNext.move({ move: 'constructor' }))), 'no other move', null);
    must(same(await x.page.evaluate(() => window.__slNext.moveNames()), ['point', 'view', 'width', 'card', 'page', 'versions', 'undo', 'block']), 'the list', null);
    await x.$(`${OPEN} [data-i=work]`).click();
    must(/Pointed at .*phone width/.test(await inside(x, `${OPEN} .nx-work`)), 'listed', await inside(x, `${OPEN} .nx-log`));
    await x.page.evaluate(() => document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-card.open [data-k=go-page]').click());
    await x.page.waitForTimeout(300);
    must(new URL(x.page.url()).pathname === PAGE, 'a script\'s press is none', x.page.url());
    await x.$(`${OPEN} [data-k=go-page]`).click();
    await x.page.waitForURL('**/tall');
  });

  await step('views: the board and back, how it is used, the last step of a card taken back', async () => {
    const x = await up(PAGE);
    await x.ctx.route('**/api/variants/data', (r) => r.fulfill({ contentType: 'text/event-stream', body: 'data: {"type":"result"}\n\n' }));
    const go = (m) => x.page.evaluate((k) => window.__slNext.move(k), m);
    must(await go({ move: 'view', view: 'board' }) && await x.page.evaluate(() => window.__slNext.where().view) === 'board', 'the board', null);
    must(!(await go({ move: 'width', width: 'phone' })) && !(await go({ move: 'point', selector: '.hero' })), 'not from there', null);
    must(await go({ move: 'view', view: 'full' }) && await x.page.evaluate(() => window.__slNext.where().view) === 'full', 'back', null);
    must(await go({ move: 'view', view: 'used' }) && await x.$('.nx-bar [data-n=used].on').count(), 'the signals', null);
    must(!(await go({ move: 'undo' })), 'undo is of a card alone', null);
    must(await go({ move: 'point', selector: '#late' }) && await x.page.evaluate(() => window.__slNext.ask().about) === 'part', 'pointed at', await x.ask());
  });

  await step('with the switch off nothing of it is sent', async () => {
    const x = await h.open({ globals: { __SL_UI: 'now' } });
    const sent = [];
    x.page.on('request', (r) => { if (r.method() === 'POST' && /ask\/route|\/reply|\/threads/.test(r.url())) sent.push([r.url(), r.postDataJSON()]); });
    await x.ctx.addInitScript(() => { try { localStorage.setItem('sl:seen', '1'); } catch {} });
    await x.visit(PAGE);
    await x.page.keyboard.press('Meta+k');
    await x.$('.xaskbar textarea').fill('make “First range” bigger');
    await x.page.keyboard.press('Enter');
    await x.page.waitForTimeout(1500);
    must(sent.length && sent.every(([, b]) => !b.page && !b.moves && !b.chosen), 'as today', sent.map(([u, b]) => [u, Object.keys(b)]));
  });
};
