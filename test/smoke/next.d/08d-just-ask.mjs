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
// Just ask (docs/NEXT.md, "just ask"). A request typed with nothing selected finds its part: Stardust points at it, the part's
// card says it was chosen from the words and offers the way out. Words that fit two parts ask which, the candidates lettered on
// the page. A thing that is not on the page leaves the words in the ask, for the next click on a part. A question is answered in
// a card of the same list, with what it rests on. And Stardust's moves: the table is the server's list, each is said, a move
// that is no move is refused, none writes. Read through window.__slNext (moves, moveNames, move, ring, just, panel, ask) and on
// the page itself. Each step has a page of its own (/ask, /ask-b …: server.mjs), so none starts on another's comments. The last
// step holds the switch off: no page is sent to act or ask, no move is offered, a question is a comment as today.
import { MOVES } from '../../../packages/server/src/moves.mjs';

// the routes that write somewhere a person did not press for (the unit test on the overlay's table reads the same list)
const WRITES = /^(views\/save|.*\/written|pages\/.*|blocks\/code|design\/draft\/pushed|elements\/save|thread\/delete|reset|memory\/site\/.*)$/;

export default async function justAsk({ browser, page, $, step, open, before, watch, problems, shut, askAt, click, API, T }) {
  const j = (x) => JSON.stringify(x);
  const must = (ok, what, got) => {
    if (!ok) throw new Error(`${what}${got === undefined ? '' : `: ${j(got)}`}`);
  };
  // every POST to the API while a step runs: its route and its body
  const posts = (p = page) => {
    const list = [];
    const onRq = (rq) => {
      if (rq.method() !== 'POST' || !rq.url().includes('/api/')) return;
      let body = null;
      try {
        body = rq.postDataJSON();
      } catch {
        body = null;
      }
      list.push({ route: new URL(rq.url()).pathname.replace(/^\/api\//, ''), body: body || {} });
    };
    p.on('request', onRq);
    return { list, off: () => p.off('request', onRq) };
  };
  // no card open, no part chosen, the panel closed: the ask is above the toolbar (Escape with nothing to close would hide Stardust)
  const away = async () => {
    const at = await page.evaluate(() => window.__slNext.ask().at);
    if (at === 'part' || at === 'panel') await page.keyboard.press('Escape');
    await shut();
  };
  // words sent from the ask above the toolbar, with no card open and the panel closed
  const send = async (words) => {
    await away();
    await askAt('bar').catch(async (e) => { throw new Error(`${e.message}: ${j(await page.evaluate(() => ({ ready: window.__stardustLive?.ready, stopped: window.__stardustLive?.stopped, ui: window.__stardustLive?.ui, visible: window.__stardustLive?.state?.visible, ask: window.__slNext?.ask?.() })))}`); });
    const ta = $('.nx-ask textarea');
    await ta.fill(words);
    await ta.press('Enter');
  };
  const state = (p = page) => p.evaluate(() => {
    const st = window.__stardustLive.state;
    const t = st.threads.find((x) => x.id === st.open) || null;
    const P = window.__slNext.panel();
    const part = t?.selector ? document.querySelector(t.selector) : null;
    return {
      threads: st.threads.length,
      open: t ? { id: t.id, kind: t.kind, selector: t.selector, chosen: t.chosen || null, requests: t.entries.filter((e) => e.author === 'designer').map((e) => e.text), changes: t.entries.filter((e) => e.proposal).map((e) => ({ id: e.proposal.id, on: !!window.__slPatches[e.proposal.id] })) } : null,
      part: part ? `${part.localName}:${part.textContent.trim().slice(0, 40)}` : '',
      card: P.cards.find((c) => c.open) || null,
      cards: P.cards,
      panel: P.open,
      moves: window.__slNext.moves(),
      just: (() => { const J = window.__slNext.just(); return { which: J.which, point: J.point, repoint: J.repoint }; })(),
      ask: window.__slNext.ask(),
      ring: window.__slNext.ring(),
      ringed: document.getElementById('stardust-host').hasAttribute('data-nx-ring'),
      versions: !!document.getElementById('stardust-host').shadowRoot.querySelector('.menu .vm'),
      board: !!document.getElementById('sl-cv-css'),
      address: location.pathname + location.search,
      working: Object.keys(st.working || {}).length,
    };
  });
  // the open card's request was answered: nothing works, and its comment holds an answer
  const done = async (what, p = page) => {
    await p.waitForFunction(() => {
      const st = window.__stardustLive.state;
      const t = st.threads.find((x) => x.id === st.open);
      return !Object.keys(st.working || {}).length && !!t && !t.draft && t.entries.some((e) => e.author !== 'designer');
    }, null, { timeout: T(60) }).catch(async () => { throw new Error(`${what}: no answer came: ${j((await state(p)).open)}`); });
    await p.waitForTimeout(400);
    return state(p);
  };
  // the letters of the candidates' outlines on the page, in the letters' order (the layer holds the newest first)
  const outlines = () => $('.xbox.nx-cand').evaluateAll((els) => els.map((el) => el.querySelector('.xtag')?.textContent || '').sort());

  await step('a part found from words: Stardust points at it, its card says how it was chosen, no board opens', async () => {
    await open(page, `${API}/ask`);
    const before0 = await state();
    const sent = posts();
    await send('make the hero heading stand out');
    // while Stardust works, the part's tag says how it was chosen
    await page.waitForFunction(() => window.__slNext.marks().some((m) => / · chosen from your words$/.test(m.tag)), null, { timeout: T(20) })
      .catch(async () => { throw new Error(`the part's tag never said "chosen from your words": ${j(await page.evaluate(() => window.__slNext.marks()))}`); });
    const s = await done('the request on the part found');
    sent.off();
    const route = sent.list.filter((x) => x.route === 'ask/route');
    must(route.length === 1 && !!route[0].body.page?.outline && route[0].body.page.index?.blocks?.length === 3 && route[0].body.page.index.parts?.some((x) => x.kind === 'heading' && x.text === 'An opening'), 'act or ask was not sent the page once, with its blocks and their named pieces', route.map((x) => ({ blocks: x.body.page?.index?.blocks?.length, parts: x.body.page?.index?.parts })));
    must(s.moves.length === 1 && s.moves[0].move === 'point' && s.moves[0].ok === true && /^Pointed at /.test(s.moves[0].says), 'one move was made, a point', s.moves);
    must(s.part === 'h1:An opening', 'the comment is on the hero heading', s.part);
    must(s.open?.chosen?.by === 'words' && s.open.chosen.words === 'the hero heading', 'the comment keeps how its part was chosen', s.open);
    must(s.panel && s.card && s.card.kind === 'change' && s.card.n === 1, 'the panel is open on the part\'s card, a change with its number', s.card);
    must(s.address === before0.address && !s.board, 'the address changed, or a board opened', s.address);
    must(/^Chosen from your words, “the hero heading”\. Not this part\?$/.test(s.card.grey), 'the card\'s grey line offers the way out', s.card.grey);
    must(await $('.nx-card.open .nx-grey .nx-link').count() === 1, '"Not this part?" is no link in the card');
    must(!/chosen from your words/.test(s.card.tag), 'the tag still says how it was chosen after the answer', s.card.tag);
    await $('.nx-card.open [data-nx="work"]').click();
    const work = await $('.nx-card.open .nx-work-steps li').allTextContents();
    must(work[0] === 'Found · the hero heading: An opening', 'the card\'s work does not start with what was found', work);
    const weight = await page.evaluate(() => getComputedStyle(document.querySelector('.hero h1')).fontWeight);
    must(weight === '600', 'the change is not on the page', weight);
    must(s.ask.text === '' && s.threads === before0.threads + 1, 'the words stayed in the ask, or more than one comment was made', { text: s.ask.text, threads: s.threads });
  });

  await step('"Not this part?": the card is pointed at another part, and the same words run there', async () => {
    const s0 = await state();
    must(s0.open?.changes.length === 1 && s0.open.changes[0].on, 'the step before left no change on', s0.open);
    await $('.nx-card.open .nx-grey .nx-link').click();
    await page.waitForFunction((id) => window.__slNext.just().repoint === id, s0.open.id, { timeout: T(5) }).catch(() => { throw new Error('the card does not wait for another part'); });
    const told = await state();
    must(/^Point at the part on the page/.test(told.card.grey), 'the card does not ask to point', told.card.grey);
    await click(page.locator('.teaser h2'));
    await page.waitForFunction(() => { const st = window.__stardustLive.state; const t = st.threads.find((x) => x.id === st.open); return !!t && t.entries.filter((e) => e.proposal).length === 2 && !Object.keys(st.working || {}).length; }, null, { timeout: T(60) })
      .catch(async () => { throw new Error(`the words did not run on the other part: ${j((await state()).open)}`); });
    await page.waitForTimeout(600);
    const s = await state();
    must(s.open.id === s0.open.id && s.threads === s0.threads, 'another comment was made', { id: s.open.id, threads: s.threads });
    must(s.part === 'h2:A teaser title', 'the comment is not on the part that was clicked', s.part);
    must(s.open.chosen === null, 'the comment still says its part was chosen from words', s.open.chosen);
    must(s.open.changes[0].on === false && s.open.changes[1].on === true, 'the first change is not off with one change on', s.open.changes);
    must(s.open.requests.length === 2 && s.open.requests[1] === s.open.requests[0], 'the same words were not sent again', s.open.requests);
    must(!/Not this part/.test(s.card.grey) && await $('.nx-card.open .nx-link').count() === 0, 'the grey line still offers the way out', s.card.grey);
    must(s.just.repoint === null, 'the card still waits for a part', s.just);
  });

  await step('which part: one question, the candidates lettered on the page; a click on a part answers, and nothing goes back to act or ask', async () => {
    await open(page, `${API}/ask-b`);
    const s0 = await state();
    const sent = posts();
    await send('make the title bigger');
    await page.waitForFunction(() => !!window.__slNext.just().which, null, { timeout: T(15) }).catch(() => { throw new Error('no question came for words that fit two parts'); });
    const s = await state();
    const q = s.cards.filter((c) => c.kind === 'question');
    must(q.length === 1 && q[0].own === 'page' && q[0].question === 'Which titles?', 'one question, in the page\'s card', q.map((c) => ({ own: c.own, question: c.question })));
    must(j(q[0].options.map((o) => o.key)) === '["A","B"]' && q[0].options[0].title === 'The hero title' && q[0].options[1].title === 'The teaser title', 'its options are not keyed A and B', q[0].options);
    must(q[0].requests.join('|') === 'make the title bigger', 'the request is not in its box', q[0].requests);
    must(/Or point at them on the page/.test(await $('.nx-card.open .nx-q-or').innerText()), 'the question does not offer to point');
    must(j(s.just.which.letters) === '["A","B"]' && s.just.which.outlines === 2, 'the candidates are not two, lettered', s.just.which);
    must(j(await outlines()) === '["A","B"]', 'the page does not wear two dashed outlines with the same letters', await outlines());
    const dashed = await $('.xbox.nx-cand').first().evaluate((el) => getComputedStyle(el).borderTopStyle);
    must(dashed === 'dashed', 'a candidate\'s outline is not dashed', dashed);
    must(s.threads === s0.threads, 'a comment was made before the question was answered', s.threads);
    await click(page.locator('.teaser h2'));
    const a = await done('the request on the part that was clicked');
    sent.off();
    must(a.just.which === null && (await outlines()).length === 0, 'the question or its outlines stayed', { which: a.just.which, outlines: await outlines() });
    must(!a.cards.some((c) => c.kind === 'question' || c.own === 'page'), 'the page\'s card stayed', a.cards.map((c) => c.kind));
    must(a.part === 'h2:A teaser title' && a.open.requests.join('|') === 'make the title bigger', 'the request did not run on the part that was clicked', { part: a.part, requests: a.open.requests });
    must(a.open.chosen === null, 'a part the person clicked is said to be chosen from words', a.open.chosen);
    const routes = sent.list.filter((x) => x.route === 'ask/route');
    must(routes.length === 1 && !routes.some((x) => x.body.answer), 'act or ask was asked again, or was sent an answer', routes.map((x) => x.body.answer || null));
    // an option picked in the card runs on that candidate, chosen from the words
    await send('make the title bolder');
    await page.waitForFunction(() => !!window.__slNext.just().which, null, { timeout: T(15) });
    await $('.nx-card.open .nx-q-opt').first().click();
    const b = await done('the request on the option picked');
    must(b.part === 'h1:An opening' && b.open.chosen?.by === 'words' && b.just.which === null && (await outlines()).length === 0, 'the option picked did not run on its part, chosen from the words', { part: b.part, chosen: b.open.chosen });
  });

  await step('a thing that is not on the page: the words stay in the ask, and the next click on a part runs them there', async () => {
    await open(page, `${API}/ask-c`);
    const s0 = await state();
    const words = 'make the price table that is not on this page bigger';
    await send(words);
    await page.waitForFunction(() => window.__slNext.ask().note === 'Point at the part, or say where it is.', null, { timeout: T(20) })
      .catch(async () => { throw new Error(`the ask does not say to point: ${j((await state()).ask)}`); });
    const s = await state();
    must(s.ask.at === 'bar' && s.ask.text === words && s.threads === s0.threads && !s.panel, 'the words left the ask, or something was made', { at: s.ask.at, text: s.ask.text, threads: s.threads, panel: s.panel });
    must(s.just.point === words, 'the words do not wait for a click', s.just);
    await click(page.locator('.hero h1'));
    const a = await done('the words on the part that was clicked');
    must(a.part === 'h1:An opening' && a.open.requests.join('|') === words && a.open.chosen === null, 'the words did not run on the part that was clicked', { part: a.part, open: a.open });
    must(a.just.point === null && a.ask.note === '', 'the ask still waits for a click', { just: a.just, note: a.ask.note });
  });

  await step('an answer\'s card: tagged Docs, with its source and no number; the place opened at once; kept after a reload; its cross removes it', async () => {
    await open(page, `${API}/ask-d`);
    // a change first, so that the count of parts changed can be read before and after
    const tid = await page.evaluate(() => window.__slAsk(document.querySelector('.hero h1'), 'Make it bolder').then((t) => t.id));
    await page.waitForFunction((id) => !window.__stardustLive.state.working[id], tid, { timeout: T(60) });
    const s0 = await state();
    const numbered = (st) => st.cards.filter((c) => c.n > 0).length;
    const sent = posts();
    await send('where do I save this?');
    await page.waitForFunction(() => window.__slNext.panel().cards.some((c) => c.kind === 'answer' && c.first), null, { timeout: T(60) })
      .catch(async () => { throw new Error(`no answer's card came: ${j((await state()).cards.map((c) => c.kind))}`); });
    await page.waitForFunction(() => window.__slNext.moves().length === 1, null, { timeout: T(10) }).catch(() => { throw new Error('the place was not opened at once'); });
    await page.waitForTimeout(300);
    sent.off();
    const s = await state();
    const c = s.card;
    must(!!c && c.kind === 'answer' && c.about === 'docs' && /^Docs/.test(c.tag) && c.n === 0, 'the open card is no answer tagged Docs with no number', c && { kind: c.kind, about: c.about, tag: c.tag, n: c.n });
    must(c.first === 'In Versions, on the toolbar.' && c.sources.length === 1 && c.sources[0].id === 'g:saving' && c.sources[0].kind === 'guide' && !!c.sources[0].title, 'the answer or its one source, a section of the guide', { first: c.first, sources: c.sources });
    must(c.requests.join('|') === 'where do I save this?', 'the question is not in its box', c.requests);
    must(s.versions && c.moved === 'Opened Versions' && s.moves[0].move === 'versions' && s.moves[0].ok && !c.show, 'Versions was not opened at once and said in the card', { versions: s.versions, moved: c.moved, moves: s.moves, show: c.show });
    must(/^Answered in \d+s$/.test(c.work), 'the card does not say how long the answer took', c.work);
    must(s.ring && s.ringed, 'the mark has no ring while the answer\'s card is open', { ring: s.ring, ringed: s.ringed });
    must(numbered(s) === numbered(s0) && s.threads === s0.threads + 1, 'the answer is counted with the changes', { before: numbered(s0), after: numbered(s) });
    must(await $('.nx-card.open [data-nx="undo"], .nx-card.open [data-nx="compare"]').count() === 0 && await $('.nx-card.open [data-nxa="x"]').count() === 1, 'the answer\'s card has Undo or Compare, or no cross');
    must(sent.list.filter((x) => x.route === 'answer').length === 1 && !sent.list.some((x) => x.route === 'reply'), 'the question did not go to the route answer alone', sent.list.map((x) => x.route));
    const words = await $('.nx-card.open .nx-answer').innerText();
    must(/In Versions, on the toolbar\./.test(words) && /Nothing is saved until you press Save to the site\./.test(words), 'the card does not say the answer', words);
    await page.keyboard.press('Escape');
    // after a reload the card is in the list, and nothing is opened again
    await open(page, `${API}/ask-d`);
    await page.waitForTimeout(600);
    const r = await state();
    const kept = r.cards.find((x) => x.kind === 'answer');
    must(!!kept && kept.about === 'docs' && kept.n === 0 && kept.moved === 'Opened Versions', 'the answer is not in the list after a reload', r.cards.map((x) => ({ kind: x.kind, about: x.about })));
    must(r.moves.length === 0 && !r.versions, 'a move ran again after a reload', { moves: r.moves, versions: r.versions });
    if (!r.panel) await $('.cmt').click();
    if (r.card?.kind !== 'answer') await $('.nx-card.folded').filter({ hasText: 'In Versions, on the toolbar.' }).first().click();
    await $('.nx-card.open [data-nxa="x"]').waitFor({ timeout: T(10) });
    const folded = await state();
    must(folded.ring, 'the ring is not back with the card open', folded.ring);
    const gone = posts();
    await $('.nx-card.open [data-nxa="x"]').click();
    await page.waitForFunction(() => !window.__slNext.panel().cards.some((x) => x.kind === 'answer'), null, { timeout: T(10) }).catch(() => { throw new Error('the cross did not remove the answer\'s card'); });
    gone.off();
    const after = await state();
    must(gone.list.some((x) => x.route === 'thread/delete') && after.threads === r.threads - 1 && !after.ring && !after.ringed, 'the card was not removed on the server, or the ring stayed', { routes: gone.list.map((x) => x.route), ring: after.ring });
    await away();
  });

  await step('"how" offers Show me; a follow-up goes on in the same card; a section of the guide unfolds under the answer', async () => {
    await open(page, `${API}/ask-e`);
    await send('how do I save this?');
    await page.waitForFunction(() => window.__slNext.panel().cards.some((c) => c.kind === 'answer' && c.first), null, { timeout: T(60) }).catch(() => { throw new Error('no answer\'s card came'); });
    await page.waitForTimeout(300);
    const s = await state();
    must(s.card?.kind === 'answer' && s.card.show && !s.card.moved && s.moves.length === 0 && !s.versions, 'asked how, a place was opened, or "Show me" is not offered', { card: s.card && { show: s.card.show, moved: s.card.moved }, moves: s.moves });
    const filled = s.card.buttons.filter((b) => b.filled);
    must(filled.length === 1 && filled[0].words === 'Show me', 'the card has not one filled button, "Show me"', s.card.buttons);
    await $('.nx-card.open [data-nxa="show"]').click();
    await page.waitForFunction(() => window.__slNext.moves().length === 1, null, { timeout: T(10) });
    const shown = await state();
    must(shown.versions && shown.moves[0].move === 'versions' && shown.card.moved === 'Opened Versions', '"Show me" did not open Versions', { versions: shown.versions, moves: shown.moves, moved: shown.card.moved });
    await page.keyboard.press('Escape');
    // the ask of the card: its label, its grey words; what is sent goes on in the same card
    await askAt('panel');
    const a = (await state()).ask;
    must(a.words === 'Ask more about this…' && a.label.join('|') === 'Docs', 'the ask in the answer\'s card', { words: a.words, label: a.label });
    const sent = posts();
    const ta = $('.nx-ask textarea');
    await ta.fill('where is that kept?');
    await ta.press('Enter');
    await page.waitForFunction(() => { const c = window.__slNext.panel().cards.find((x) => x.open); const st = window.__stardustLive.state; return !!c && c.requests.length === 2 && !Object.keys(st.working || {}).length; }, null, { timeout: T(60) })
      .catch(async () => { throw new Error(`the follow-up was not answered in the same card: ${j((await state()).card?.requests)}`); });
    sent.off();
    const f = await state();
    const more = sent.list.filter((x) => x.route === 'answer');
    must(f.threads === s.threads && f.open.id === s.open.id && more.length === 1 && more[0].body.threadId === s.open.id && !sent.list.some((x) => x.route === 'reply'), 'the follow-up made another card, or did not go to the route answer with the card\'s comment', { threads: f.threads, more: more.map((x) => x.body.threadId), routes: sent.list.map((x) => x.route) });
    // a section of the guide, unfolded and folded again
    const got = posts();
    await $('.nx-card.open .nx-src[data-nxa="src"]').click();
    await page.waitForFunction(() => /\S/.test(window.__slNext.panel().cards.find((x) => x.open)?.source || '') && !/Reading the guide/.test(window.__slNext.panel().cards.find((x) => x.open).source), null, { timeout: T(10) })
      .catch(async () => { throw new Error(`the guide's section did not unfold: ${j((await state()).card?.source)}`); });
    got.off();
    const g = await state();
    must(g.card.source.startsWith(g.card.sources[0].title) && g.card.source.length > 200 && got.list.filter((x) => x.route === 'guide').length === 1, 'the section\'s text is not under the answer, read once', { source: g.card.source.slice(0, 80), routes: got.list.map((x) => x.route) });
    await $('.nx-card.open .nx-src[data-nxa="src"]').click();
    await page.waitForFunction(() => !window.__slNext.panel().cards.find((x) => x.open)?.source, null, { timeout: T(5) }).catch(() => { throw new Error('the section did not fold again'); });
    // the label taken away: no card is open, and with answers in the list the ask says "Ask Stardust…"
    await $('.nx-ask .nx-ask-lab button').first().click();
    await page.waitForFunction(() => !window.__slNext.panel().cards.some((c) => c.open) && window.__slNext.ask().words === 'Ask Stardust…', null, { timeout: T(10) })
      .catch(async () => { throw new Error(`the ask with answers in the list and no card open: ${j((await state()).ask.words)}`); });
    must((await state()).ask.label.length === 0, 'the ask still carries the card\'s label', (await state()).ask.label);
    await away();
  });

  await step('a move that comes in a card\'s answer is run, and said in the card\'s work: the page at a phone\'s width', async () => {
    await open(page, `${API}/ask-f`);
    const sent = posts();
    const tid = await page.evaluate(() => window.__slAsk(document.querySelector('.hero h1'), 'Make it bolder and show me on a phone').then((t) => t.id));
    await page.waitForFunction((id) => !window.__stardustLive.state.working[id], tid, { timeout: T(60) });
    await page.waitForFunction(() => window.__slNext.moves().length === 1, null, { timeout: T(10) }).catch(() => { throw new Error('the move of the answer was not run'); });
    sent.off();
    const s = await state();
    const reply = sent.list.find((x) => x.route === 'reply');
    must(reply?.body.moves === true, 'the overlay did not say it runs moves', reply?.body.moves);
    must(s.moves[0].move === 'width' && s.moves[0].width === 'phone' && s.moves[0].ok === true && s.moves[0].says === 'Showed the page at phone width', 'the move was not the page at a phone\'s width', s.moves);
    const width = await page.evaluate(() => window.__slNext.width());
    must(j(width).includes('390'), 'the page is not shown at a phone\'s width', width);
    must(s.open.changes.length === 1 && s.open.changes[0].on && s.card.did === 'Made the heading bolder', 'the change of the same answer is not in the card', { changes: s.open.changes, did: s.card.did });
    must(s.card.note !== 'Showed the page at phone width', 'the move\'s words are drawn as the answer', s.card.note);
    const left = await page.evaluate(() => window.__slNext.move({ move: 'width', width: 'desktop' }));
    must(left === true && !j(await page.evaluate(() => window.__slNext.width())).includes('390'), 'the move back to the window\'s width');
    await away();
  });

  await step('the seven moves: the table is the server\'s list, each is said, what is no move is refused, and none writes', async () => {
    await open(page, `${API}/ask-g`);
    const tid = await page.evaluate(() => window.__slAsk(document.querySelector('.hero h1'), 'Make it bolder').then((t) => t.id));
    await page.waitForFunction((id) => !window.__stardustLive.state.working[id], tid, { timeout: T(60) });
    await away();
    const names = await page.evaluate(() => window.__slNext.moveNames());
    must(j(names) === j(MOVES) && names.length === 7, 'the overlay\'s table is not the server\'s list of moves', names);
    const sent = posts();
    const toasts = [];
    const said = async () => (await $('.toastwrap .toast').allTextContents()).map((x) => x.trim()).at(-1) || '';
    const run = async (m, o = null) => {
      const ok = await page.evaluate(([mv, opt]) => window.__slNext.move(mv, opt), [m, o]);
      await page.waitForTimeout(250);
      const last = (await page.evaluate(() => window.__slNext.moves())).at(-1);
      toasts.push({ move: m.move, ok, says: last?.says || '', toast: await said() });
      return ok;
    };
    const path = await page.evaluate(() => location.pathname);
    const made = [];
    made.push(await run({ move: 'point', selector: '.teaser h2' }));
    made.push(await run({ move: 'view', view: 'full' }));
    made.push(await run({ move: 'width', width: 'tablet' }));
    made.push(await run({ move: 'width', width: 'desktop' }));
    made.push(await run({ move: 'card', thread: tid }));
    made.push(await run({ move: 'page', path }));
    made.push(await run({ move: 'versions' }));
    await page.keyboard.press('Escape');
    made.push(await run({ move: 'undo' }, { thread: tid }));
    must(made.every((x) => x === true), 'a move of the list was not made', toasts);
    must(toasts.every((x) => !!x.says) && toasts.filter((x) => x.move !== 'undo').every((x) => x.toast === x.says), 'a move was not said in one line', toasts);
    must(new Set(toasts.map((x) => x.move)).size === 7, 'not each of the seven was run', toasts.map((x) => x.move));
    const undone = await page.evaluate((id) => { const t = window.__stardustLive.state.threads.find((x) => x.id === id); return t.entries.filter((e) => e.proposal).map((e) => !!window.__slPatches[e.proposal.id]); }, tid);
    must(j(undone) === '[false]', 'the move undo did not take back the last step', undone);
    // what a move needs that is not here yet is refused in words
    const before0 = (await page.evaluate(() => window.__slNext.moves())).length;
    for (const view of ['site', 'used']) {
      const ok = await run({ move: 'view', view });
      const t = toasts.at(-1);
      must(ok === false && /cannot show .* by itself yet\.$/.test(t.says) && t.toast === t.says, `the view "${view}" was not refused in words`, t);
    }
    // what is no move, or is not well formed, is refused and nothing runs
    const bad = [{ move: 'save' }, { move: 'publish' }, { move: 'delete' }, { move: 'sign-in' }, 'write', { move: 'page', path: `${path}?sl-variants` }, { move: 'page', path: `${path}#x` }, { move: 'page', path: '//elsewhere.example/a' }, { move: 'page', path: 'https://elsewhere.example/a' },
      { move: 'page', path: 'javascript:alert(1)' }, { move: 'width', width: 'huge' }, { move: 'view', view: 'everything' }, { move: 'point', selector: '<img src=x>' }, { move: 'card', thread: '../x' }, null, {}];
    for (const m of bad) {
      const ok = await page.evaluate((mv) => window.__slNext.move(mv), m);
      must(ok === false, 'what is no move was run', m);
    }
    const kept = await page.evaluate(() => window.__slNext.moves());
    must(kept.length === before0 + 2, 'a refused move joined the moves that ran', kept.slice(before0));
    // a part that is not there, and Stardust's own pieces, are pointed at by no move
    for (const selector of ['.no-such-part', '#stardust-host', 'body', 'html', '*']) {
      const ok = await page.evaluate((sel) => window.__slNext.move({ move: 'point', selector: sel }), selector);
      must(ok === false, 'a point was made at what is no part of the page', selector);
    }
    must(await page.evaluate(() => location.pathname) === path, 'the page was left');
    sent.off();
    const wrote = sent.list.filter((x) => WRITES.test(x.route));
    must(!wrote.length, 'a move called a route that writes', wrote.map((x) => x.route));
    must(!(await page.evaluate(() => !!document.querySelector('#stardust-host').shadowRoot.querySelector('.savecard, .sl-save-frame'))), 'a save card came');
    await away();
  });

  // a request in a card, sent as the card's own (the thread's id), answered
  const again = async (tid, text) => {
    await page.evaluate(([id, tx]) => { window.__slReply(id, tx).catch(() => {}); }, [tid, text]);
    await page.waitForFunction((id) => { const st = window.__stardustLive.state; const t = st.threads.find((x) => x.id === id); return !st.working[id] && t.entries.at(-1).author !== 'designer'; }, tid, { timeout: T(60) })
      .catch(() => { throw new Error(`"${text}" was not answered`); });
    await page.waitForTimeout(500);
  };
  const changesOn = (tid) => page.evaluate((id) => window.__stardustLive.state.threads.find((x) => x.id === id).entries.filter((e) => e.proposal).map((e) => !!window.__slPatches[e.proposal.id]), tid);

  await step('undo in a card\'s answer takes back one step, of that card alone; a second undo is refused in words; the work says what was undone, once', async () => {
    await open(page, `${API}/ask-i`);
    const one = await page.evaluate(() => window.__slAsk(document.querySelector('.hero h1'), 'Make it bolder').then((t) => t.id));
    await page.waitForFunction((id) => !window.__stardustLive.state.working[id], one, { timeout: T(60) });
    const two = await page.evaluate(() => window.__slAsk(document.querySelector('.teaser h2'), 'Make it bolder').then((t) => t.id));
    await page.waitForFunction((id) => !window.__stardustLive.state.working[id], two, { timeout: T(60) });
    await page.waitForTimeout(600);
    must(j(await changesOn(one)) === '[true]' && j(await changesOn(two)) === '[true]', 'the two cards do not each start with a change on', { one: await changesOn(one), two: await changesOn(two) });
    const sent = posts();
    await again(two, 'Good, now take it all back');
    sent.off();
    const s = await state();
    must(j(await changesOn(one)) === '[true]', 'an undo in one card\'s answer took back another card\'s change', await changesOn(one));
    must(j(await changesOn(two)) === '[false]', 'the card\'s own last step was not taken back', await changesOn(two));
    const undos = s.moves.filter((m) => m.move === 'undo');
    must(undos.length === 3 && undos.filter((m) => m.ok).length === 1 && /^Taken back: /.test(undos.find((m) => m.ok).says), 'not one undo made, that says what it took back, and two refused', undos);
    must(undos.filter((m) => !m.ok).every((m) => /one step/i.test(m.says)), 'the second undo was not refused in words', undos.map((m) => m.says));
    must(sent.list.filter((x) => x.route === 'show').length === 1, 'more than one change was switched off on the server', sent.list.map((x) => x.route));
    must(s.open?.id === two, 'another card was opened', s.open?.id);
    if (!(await $('.nx-card.open .nx-work-steps').count())) await $('.nx-card.open [data-nx="work"]').click();
    const work = await $('.nx-card.open .nx-work-steps li').allTextContents();
    must(work.filter((w) => /^Taken back: /.test(w)).length === 1 && work.filter((w) => /one step/i.test(w)).length === 2, 'the card\'s work does not say what was undone once, and each refusal', work);
    await away();
  });

  await step('a card that waits for another part says so, and can be left: Escape, the panel closed, pointing off; it never moves at a later click', async () => {
    await open(page, `${API}/ask-j`);
    await send('make the hero heading stand out');
    const s0 = await done('the request on the part found');
    const tid = s0.open.id;
    const waits = () => page.evaluate(() => ({ repoint: window.__slNext.just().repoint, tip: document.getElementById('stardust-host').shadowRoot.querySelector('.nx-pick-tip')?.textContent || '', grey: window.__slNext.panel().cards.find((c) => c.open)?.grey || '', link: document.getElementById('stardust-host').shadowRoot.querySelectorAll('.nx-card.open .nx-link').length }));
    const press = async () => { await $('.nx-card.open .nx-grey .nx-link').click(); await page.waitForFunction((id) => window.__slNext.just().repoint === id, tid, { timeout: T(5) }).catch(() => { throw new Error('the card does not wait for another part'); }); };
    const left = async (how) => {
      await page.waitForFunction(() => window.__slNext.just().repoint === null, null, { timeout: T(5) }).catch(async () => { throw new Error(`${how}: the card still waits for a part: ${j(await waits())}`); });
      await page.waitForTimeout(300);
      const w = await waits();
      must(!w.tip, `${how}: the pointer still says to click a part`, w);
      return w;
    };
    // the state is on screen: the card says it and how to leave it, the pointer carries it
    await press();
    await page.mouse.move(300, 300, { steps: 2 });
    await page.waitForTimeout(200);
    const w = await waits();
    must(/^Point at the part on the page/.test(w.grey) && /Escape/.test(w.grey), 'the card does not say it waits, and how to leave', w);
    must(/part/i.test(w.tip), 'the pointer does not say what a click will do', w);
    // Escape ends it: the line and the link are back, and the card is still open
    await page.keyboard.press('Escape');
    const a = await left('Escape');
    must(a.link === 1 && /Not this part\?$/.test(a.grey), 'after Escape the way out is not back in the card', a);
    must((await state()).open?.id === tid, 'Escape also closed the card');
    // pointing turned off ends it
    await press();
    await $('.sel, .nx-bar [data-nx-bar="point"]').first().click();
    await left('pointing turned off');
    if (!(await page.evaluate(() => window.__stardustLive.state.select))) await $('.sel, .nx-bar [data-nx-bar="point"]').first().click();
    // the panel closed ends it, and a click on a part afterwards is a click as any other: the card does not move, nothing is sent
    await press();
    await shut();
    await left('the panel closed');
    const sent = posts();
    await click(page.locator('.teaser h2'));
    await page.waitForTimeout(700);
    sent.off();
    const after = await page.evaluate((id) => { const t = window.__stardustLive.state.threads.find((x) => x.id === id); return { on: document.querySelector(t.selector)?.localName, requests: t.entries.filter((e) => e.author === 'designer').length, chosen: !!t.chosen }; }, tid);
    must(after.on === 'h1' && after.requests === 1 && after.chosen, 'the card moved at a click made after its wait was left', after);
    must(!sent.list.some((x) => x.route === 'thread/selectors' || x.route === 'reply'), 'a click after the wait was left pointed the card elsewhere or sent its request again', sent.list.map((x) => x.route));
    await page.keyboard.press('Escape');
    await away();
  });

  await step('with the switch off: no page is sent to act or ask, no move is offered, a question is a comment as today', async () => {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    try {
      await before(ctx, { __SL_API: API });
      const p = await ctx.newPage();
      watch(p, API, problems);
      const $p = (q) => p.locator(`#stardust-host ${q}`);
      await open(p, `${API}/ask-h`);
      await $p('.bar').waitFor({ timeout: T(15) });
      const off = await p.evaluate(() => ({ ui: window.__stardustLive.ui, next: typeof window.__slNext, host: document.getElementById('stardust-host').hasAttribute('data-nx-ring'), nodes: document.getElementById('stardust-host').shadowRoot.querySelectorAll('.nx-panel, .nx-card, .nx-cand, .nx-point, .nx-src, .nx-link').length }));
      must(off.ui === 'now' && off.next === 'undefined' && !off.host && !off.nodes, 'the switch is not off', off);
      const sent = posts(p);
      // act or ask, asked as the Ask bar asks it: the words that find a part with the switch on make a changed page, as today
      const routed = await p.evaluate(() => window.__slActOrAsk.route('make the hero heading stand out', [], 'page', null));
      must(routed?.act?.output === 'changed-page' && !routed.act.part && !routed.act.moves && !routed.point, 'act or ask did not answer a changed page, as today', routed);
      const asked = await p.evaluate(() => window.__slActOrAsk.route('where do I save this?', [], 'page', null));
      must(asked?.act?.output === 'answer', 'a question is not read as today', asked);
      // the Ask bar's own send, for a question: a comment on the page, answered by the reply
      await $p('.bar .ask').click();
      const ta = $p('.xaskbar textarea').first();
      await ta.waitFor({ timeout: T(10) });
      await ta.fill('where do I save this?');
      await ta.press('Enter');
      await p.waitForFunction(() => { const st = window.__stardustLive.state; return st.threads.length === 1 && !Object.keys(st.working || {}).length && st.threads[0].entries.length >= 2; }, null, { timeout: T(60) })
        .catch(async () => { throw new Error(`the question was not answered as a comment: ${j(await p.evaluate(() => window.__stardustLive.state.threads.map((t) => ({ kind: t.kind, entries: t.entries.length }))))}`); });
      sent.off();
      const t = await p.evaluate(() => { const x = window.__stardustLive.state.threads[0]; return { kind: x.kind, selector: x.selector, chosen: x.chosen || null, moves: x.entries.filter((e) => e.move).length, answers: x.entries.filter((e) => e.answer).length }; });
      must(t.kind === 'designer' && t.selector === 'main' && !t.chosen && !t.moves && !t.answers, 'the question did not become a comment on the page, as today', t);
      const routes = sent.list.filter((x) => x.route === 'ask/route');
      must(routes.length === 3 && routes.every((x) => !('page' in x.body)), 'act or ask was sent the page', routes.map((x) => Object.keys(x.body)));
      const replies = sent.list.filter((x) => x.route === 'reply');
      must(replies.length === 1 && replies.every((x) => !('moves' in x.body)), 'the reply was told the overlay runs moves', replies.map((x) => x.body.moves));
      must(!sent.list.some((x) => x.route === 'answer' || x.route === 'guide'), 'the new routes were called', sent.list.map((x) => x.route));
      const after = await p.evaluate(() => ({ next: typeof window.__slNext, nodes: document.getElementById('stardust-host').shadowRoot.querySelectorAll('.nx-panel, .nx-card, .nx-cand, .nx-point, .nx-src, .nx-link').length }));
      must(after.next === 'undefined' && !after.nodes, 'a piece of the new interface was drawn', after);
    } finally {
      await ctx.close();
    }
  });
}
