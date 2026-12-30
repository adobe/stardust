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
// Step 2: one card for each part that was asked about, twin of the tag its part wears, in one panel; what a request says back is in its card.
import { PAGES_SPACE } from '../harness.mjs';
import { SEEDED } from '../seed-pages.mjs';

const must = (ok, words, seen) => { if (!ok) throw new Error(`${words}: ${JSON.stringify(seen)}`); };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const FIELD = '.nx-ask textarea';
const OPEN = '.nx-card.open';

export default async (h) => {
  const { T } = h;
  let on = null; // the page the step is on: its picture when it fails
  const step = (label, fn) => h.step(label, async () => { try { await fn(); } catch (e) { await on?.shot(`failed-${label.slice(0, 20).replace(/\W+/g, '-')}`).catch(() => {}); throw e; } });
  // a page of its own for each step: its words, its counts
  const up = async (where = '/demo', { space = null, ...how } = {}) => {
    const x = await h.open(how);
    await x.ctx.addInitScript((sp) => { try { localStorage.setItem('sl:seen', '1'); if (sp) localStorage.setItem('sl:space', sp); } catch {} }, space);
    x.calls = [];
    x.page.on('request', (r) => { if (r.method() === 'POST') { let body = null; try { body = r.postDataJSON(); } catch {} x.calls.push({ route: new URL(r.url()).pathname.slice(5), body }); } });
    x.n = (route) => x.calls.filter((c) => c.route === route).length;
    x.panel = () => x.page.evaluate(() => window.__slNext.panel());
    x.marks = () => x.page.evaluate(() => window.__slNext.marks());
    x.ask = () => x.page.evaluate(() => window.__slNext.ask());
    x.card = async (i = -1) => (await x.panel()).cards.at(i);
    x.open1 = async () => (await x.panel()).cards.find((c) => c.open);
    x.words = () => x.$(FIELD).inputValue();
    x.select = async () => { if (!(await x.$('.nx-bar [data-n=point].on').count())) await x.$('.nx-bar [data-n=point]').click(); };
    x.idle = () => x.page.waitForFunction(() => { const S = window.__stardustLive.state; return !Object.keys(S.working).length && !S.threads.some((t) => t._sent) && !S.following?.size; }, null, { timeout: T(40) });
    x.until = async (fn, words, arg) => { await x.page.waitForFunction(fn, arg, { timeout: T(15) }).catch(async () => must(false, words, { panel: await x.panel(), ask: await x.ask(), marks: await x.marks() })); };
    x.type = async (v) => { await x.$(FIELD).fill(v); };
    x.send = async (v) => { await x.type(v); await x.page.keyboard.press('Enter'); };
    x.tell = async (v) => { await x.send(v); await x.page.waitForTimeout(60); await x.idle(); await x.page.waitForTimeout(450); };
    x.press = async (k, q = OPEN) => { await x.$(`${q} [data-k=${k}]`).click(); if (k === 'cmp') await x.page.waitForFunction(() => !window.__slNext.travels()); };
    x.again = async () => { await x.visit(where); await x.page.waitForTimeout(200); };
    x.shot = async (what) => { await x.page.waitForTimeout(280); await h.shot(what, x.page); };
    x.h1 = x.page.locator('.hero h1');
    x.p1 = x.page.locator('.hero p').first();
    x.css = (q, ...props) => x.page.evaluate(([s, ps]) => { const c = getComputedStyle(document.querySelector(s)); return ps.map((p) => c.getPropertyValue(p)); }, [q, props]);
    on = x;
    await x.visit(where);
    if (where === '/demo') await x.select();
    return x;
  };
  const twins = async (x, words) => { const { c, m } = await x.page.evaluate(() => ({ c: window.__slNext.panel().cards.find((k) => k.open), m: window.__slNext.marks().filter((k) => !k.quiet) })); /* (both at one moment: a card's id changes when the server answers) */ must(m.length && m.every((k) => k.tag === c.tag && k.n === c.n && k.id === c.id), words, { c, m }); };
  const filled = async (x) => { for (const c of (await x.panel()).cards) must(c.buttons.filter((b) => b.filled).length <= 1, 'more than one filled button', c); };
  const asks = (x, q) => x.page.route('**/api/ask/route', (r) => { const b = r.request().postDataJSON(); return r.fulfill({ json: b.answer ? { act: { output: 'element', text: b.text, parts: {}, assumed: [] } } : { ask: q } }); });
  const WHICH = { key: 'which', says: 'Stand out in which way?', options: [{ id: 'a', title: 'Bolder labels', sub: 'The row stays as it is' }, { id: 'b', title: '2 columns', sub: 'One beside the other' }, { id: 'c', title: 'A pale band', sub: 'Edge to edge' }] };

  await step('a change and its card: the panel comes with the request, the card is the twin of its part, its values are the page\'s', async () => {
    const x = await up();
    const before = await x.css('.hero h1', 'font-weight', 'font-size');
    await x.h1.click();
    must(!(await x.panel()).open && (await x.ask()).at === 'part', 'before', await x.panel());
    await x.send('Make it bolder, zz-bolder');
    await x.until(() => window.__slNext.panel().cards[0]?.kind === 'working', 'it works');
    const seen = [];
    let c = await x.card();
    must((await x.panel()).open && c.open && c.n === 1 && same(c.requests, ['Make it bolder, zz-bolder']) && !c.buttons.some((b) => /Undo|Compare/.test(b.words)), 'while it works', c);
    await twins(x, 'the tag while it works');
    must((await x.marks()).every((m) => m.dashed) && (await x.$('.pins .nx-on .nx-spin').count()) === 1 && (await x.ask()).words === 'Type to queue the next request…', 'the part while it works', { m: await x.marks(), a: await x.ask() });
    await h.shot('working', x.page);
    for (;;) { c = await x.card(); if (c.kind !== 'working') break; if (c.live) seen.push(c.live); await x.page.waitForTimeout(40); }
    must(seen.length && seen.every((l) => /(…|\.|%|\d s)$/.test(l)), 'its one line, in whole sentences', seen);
    await x.idle();
    await x.until(() => window.__slNext.panel().cards[0]?.values.length === 2, 'its values');
    c = await x.card();
    const after = await x.css('.hero h1', 'font-weight', 'font-size');
    must((await x.panel()).cards.length === 1 && c.kind === 'change' && c.did === 'Made the heading bolder' && c.note === 'It is heavier and larger, the words are the same.' && !c.grey.includes(' | '), 'the answer', c);
    must(same(c.values, [`Weight ${before[0]} → ${after[0]}`, `Size ${parseFloat(before[1])} → ${parseFloat(after[1])} px`]) && after[0] === '600' && after[1] === '58px', 'the values', { v: c.values, before, after });
    must(same(c.buttons.map((b) => b.words), ['Compare', 'Undo', 'More', 'Save']) && /^Worked for \d+s/.test(c.worked), 'its head and its work', c);
    await twins(x, 'the tag');
    must((await x.marks()).length === 1 && !(await x.marks())[0].dashed, 'one tag', await x.marks());
    // the words first, the values folded under them
    must(!(await x.$(`${OPEN} .nx-val`).count()) && (await x.$(`${OPEN} .nx-vals`).innerText()).trim() === '2 values', 'folded', await x.$(OPEN).innerText());
    await x.$(`${OPEN} .nx-vals`).click();
    must((await x.$(`${OPEN} .nx-val`).count()) === 2, 'opened', await x.$(OPEN).innerText());
    const drawn = await x.shadow((root) => ({ old: root.querySelectorAll('.cards > *, .cpn, .selbox, .toastwrap > *').length, faces: root.querySelectorAll('.nx-panel :is(.av, time, .who)').length, bold: getComputedStyle(root.querySelector('.nx-did')).fontWeight, result: getComputedStyle(root.querySelector('.nx-val b')).fontWeight }));
    must(drawn.old === 0 && drawn.faces === 0 && drawn.bold === '600' && drawn.result === '600', 'what is drawn', drawn);
    await x.shot('done');
    const sent = x.calls.filter((k) => k.route === 'proposal/values').map((k) => k.body);
    must(sent.length === 1 && sent[0].values.length === 2 && sent[0].values[1].from === '52px' && sent[0].values[1].prop === 'font-size', 'the values kept', sent);
    // a second request in the same card: the first value, then the last; the answer is the last one's
    await x.tell('A little less, zz-less');
    c = await x.card();
    must((await x.panel()).cards.length === 1 && same(c.values, ['Weight 400 → 600', 'Size 52 → 50 px']) && c.did === 'Took the size down' && c.requests.length === 2, 'two requests', c);
    // a conversation: the older above, the newer below, each answer under its request
    const said = (await x.$(OPEN).innerText()).replace(/\s+/g, ' ');
    const at = ['Make it bolder, zz-bolder', 'Made the heading bolder', 'A little less, zz-less', 'Took the size down', 'Worked for'].map((w) => said.indexOf(w));
    must(at.every((i, k) => i > (k ? at[k - 1] : -1)), 'in the order it was said', { at, said });
    must((await x.$(`${OPEN} .nx-tun .tnf`).count()) === 1, 'one slider for one value', null);
    await x.again();
    c = await x.open1();
    must((await x.panel()).open && c?.did === 'Took the size down' && same(c.values, ['Weight 400 → 600', 'Size 52 → 50 px']), 'after a reload', await x.panel());
  });

  await step('Undo, Redo and Compare: the patch goes and comes, Compare asks nothing of the server', async () => {
    const x = await up();
    await x.h1.click();
    await x.tell('Make it bolder, zz-bolder');
    const on = async () => (await x.css('.hero h1', 'font-weight'))[0] === '600';
    must((await x.$('.pins .tnh').count()) > 0, 'the handles on the open card\'s part', null);
    let n = x.n('show');
    await x.press('cmp');
    let c = await x.card();
    must(!(await on()) && c.tag === '1Heading · as it was' && c.note === 'The page shows the heading as it was.' && (await x.$('.pins .tnh').count()) === 0, 'compared', c);
    await twins(x, 'the tag while compared');
    must((await x.marks())[0].dashed, 'the outline', await x.marks());
    await x.shot('compare');
    await x.press('cmp');
    must(await on() && x.n('show') === n && (await x.card()).tag === '1Heading', 'and back', await x.card());
    await x.press('cmp');
    await x.press('close', '.nx-panel');
    must(await on(), 'the panel closed ends it', null);
    await x.$('.nx-bar [data-n=changes]').click();
    await x.$('.nx-card').first().click(); // (closed, nothing stayed selected)
    n = x.n('show');
    await x.press('undo');
    await x.until(() => window.__slNext.panel().cards[0].buttons.some((b) => b.words === 'Redo'), 'Undo');
    c = await x.card();
    must(!(await on()) && x.n('show') === n + 1 && c.grey === 'Not on the page.' && !c.buttons.some((b) => /Compare|Undo/.test(b.words)), 'undone', c);
    await x.press('redo');
    await x.until(() => window.__slNext.panel().cards[0].buttons.some((b) => b.words === 'Undo'), 'Redo');
    must(await on() && x.n('show') === n + 2, 'on again', await x.card());
    await x.page.route('**/api/show', (r) => r.fulfill({ json: { error: 'no room' } }));
    await x.press('undo');
    await x.until(() => window.__slNext.panel().cards[0].grey === 'Not kept: no room', 'a switch not kept says so in the card');
  });

  await step('the panel closed: the numbers, the report over the ask at the part, the tag at the edge', async () => {
    const x = await up();
    await x.h1.click();
    await x.tell('Make it bolder, zz-bolder');
    await x.p1.click();
    must((await x.panel()).open && (await x.ask()).at === 'panel' && same((await x.ask()).label, ['Paragraph']), 'a part with no card, the panel open', await x.ask());
    await x.tell('Calmer, zz-many');
    let p = await x.panel();
    must(same(p.cards.map((c) => [c.n, c.open]), [[1, false], [2, true]]) && p.cards[1].values.length === 6 && p.cards[0].sum === 'Made the heading bolder', 'two cards, one open', p.cards);
    must((await x.$(`${OPEN} .nx-vals`).textContent()).trim() === '6 values', 'the count', await x.card());
    must(same((await x.marks()).map((m) => [m.n, m.quiet]), [[1, true], [2, false]]), 'the part of a folded card wears its number', await x.marks());
    await x.shot('two-cards');
    await x.$('.nx-card:not(.open)').click();
    p = await x.panel();
    must(same(p.cards.map((c) => c.open), [true, false]) && !(await x.shadow((r) => !!r.activeElement?.closest('.nx-ask'))), 'a folded card opens and takes no cursor', p);
    await x.press('close', '.nx-panel');
    must((await x.ask()).at === 'bar', 'closed: nothing selected', await x.ask());
    await x.h1.click();
    let a = await x.ask();
    must(!(await x.panel()).open && a.at === 'part' && a.about === 'card' && a.report === 'Weight 400 → 600 and 1 moreCompareUndo' && a.words === 'Ask for another change…', 'the report', a);
    await x.shot('report');
    await x.$('.nx-rep [data-k=cmp]').click();
    await x.page.waitForFunction(() => !window.__slNext.travels());
    must((await x.css('.hero h1', 'font-weight'))[0] === '400' && (await x.ask()).report.startsWith('As it was'), 'Compare from it', await x.ask());
    await x.$('.nx-rep [data-k=cmp]').click();
    await x.page.waitForFunction(() => !window.__slNext.travels());
    await x.page.keyboard.press('Escape');
    await x.$('.nx-pin').filter({ hasText: '2' }).click();
    must((await x.open1())?.n === 2 && !(await x.panel()).open && (await x.ask()).at === 'part', 'a press on a number', await x.marks());
    await x.page.keyboard.press('Escape');
    must((await x.marks()).every((m) => m.quiet) && (await x.ask()).at === 'bar', 'nothing chosen: numbers only', await x.marks());
    // C, wherever nothing is typed; the panel's own wheel leaves the page
    await x.page.keyboard.press('c');
    must((await x.panel()).open, 'C opens', null);
    await x.$('.nx-list').hover();
    const y = await x.page.evaluate(() => scrollY);
    await x.page.mouse.wheel(0, 300);
    await x.page.waitForTimeout(150);
    must((await x.page.evaluate(() => scrollY)) === y, 'the wheel over the panel', null);
    await x.$('.nx-card').first().click();
    await x.page.evaluate(() => { document.body.style.paddingBottom = '2000px'; scrollTo(0, 1400); });
    await x.until(() => window.__slNext.marks().some((m) => m.edge === 'above'), 'the tag at the edge');
    must(await x.$(`${OPEN} .nx-show`).isVisible() && (await x.$('.nx-edge').innerText()).replace(/\s+/g, ' ').includes('Heading'), 'Show, and what it says', null);
    await x.shot('away');
    await x.$('.nx-edge').click();
    await x.until(() => !window.__slNext.marks().some((m) => m.edge), 'a press brings the part back');
    must(!(await x.$(`${OPEN} .nx-show`).isVisible()), 'Show goes', null);
    await x.page.keyboard.press('c');
    must(!(await x.panel()).open, 'C closes', null);
    await x.again();
    must(!(await x.panel()).open && (await x.marks()).length === 2, 'after a reload, as it was', await x.panel());
  });

  await step('a question waits in the card of its part: a press, a key, words or Go on answer it; nothing typed is lost', async () => {
    const x = await up();
    await asks(x, WHICH);
    await x.h1.click();
    await x.send('Make it stand out, zz-bolder');
    await x.until(() => window.__slNext.panel().cards[0]?.kind === 'question', 'the question');
    let c = await x.card();
    must(c.says === WHICH.says && same(c.options, WHICH.options.map((o) => o.title)) && same(c.requests, ['Make it stand out, zz-bolder']) && c.tag === '1Heading · waiting for you' && !c.buttons.some((b) => /Undo|Compare/.test(b.words)), 'the card', c);
    must((await x.$('.xq').count()) === 0 && (await x.ask()).words === 'Say it in your own words…' && (await x.$(FIELD).getAttribute('aria-describedby')) === 'nx-asks' && (await x.words()) === '', 'the ask', await x.ask());
    await twins(x, 'the tag of a question');
    await filled(x);
    await x.shot('question');
    // it stays, whatever else is pressed
    await x.p1.click();
    await x.type('Another part');
    await x.h1.click();
    c = await x.open1();
    must(c.kind === 'question' && (await x.words()) === '', 'back at its card', c);
    await x.page.keyboard.press('Escape');
    await x.$('.nx-bar [data-n=point].on').click();
    await x.$('.nx-bar [data-n=point]').click();
    must((await x.panel()).cards.some((k) => k.kind === 'question' && k.sum === 'A question waits'), 'folded, it waits', await x.panel());
    await x.page.keyboard.press('c');
    must(!(await x.panel()).open, 'no key is stopped', null);
    await x.page.keyboard.press('c');
    // the words of another option typed at another part are a request
    await x.p1.click();
    must((await x.words()) === 'Another part', 'the words typed at the other part', await x.words());
    const n = x.n('ask/route');
    await x.send('2 columns');
    await x.until(() => window.__slNext.panel().cards.length === 2, 'a request at another part');
    must(x.n('ask/route') === n + 1 && !x.calls.filter((k) => k.route === 'ask/route').at(-1).body.answer, 'it was read as a request', x.calls.at(-1));
    await x.until(() => window.__slNext.panel().cards[1].kind === 'question', 'a question of its own');
    c = (await x.panel()).cards[0];
    must(c.kind !== 'question', 'one question at a time', c);
    await x.h1.click();
    must((await x.words()) === 'Make it stand out, zz-bolder', 'the words of the one before are in its ask', await x.words());
    // Skip gives them back; asked again, a key answers
    await x.p1.click();
    await x.press('skip');
    must((await x.words()) === '2 columns' && (await x.shadow((r) => r.activeElement?.localName)) === 'textarea' && x.n('reply') === 0, 'skipped', { w: await x.words() });
    await x.h1.click();
    await x.page.keyboard.press('Enter');
    await x.until(() => window.__slNext.panel().cards[0].kind === 'question', 'asked again');
    await x.$('.nx-title').focus();
    await x.page.keyboard.press('2');
    await x.page.waitForTimeout(60);
    await x.idle();
    must(x.calls.filter((k) => k.route === 'ask/route').at(-1).body.answer?.id === 'b' && x.n('reply') === 1 && (await x.open1()).kind === 'change' && (await x.words()) === '', 'answered by its key', await x.panel());
    // a file goes with its request, through the question and back
    const y = await up();
    await asks(y, WHICH);
    await y.h1.click();
    await y.$('.nx-ask input[type=file]').setInputFiles({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('Our notes') });
    await y.until(() => window.__slNext.ask().files.length === 1 && !document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-ask-spin'), 'the file is read');
    await y.send('As in the notes, zz-bolder');
    await y.until(() => window.__slNext.panel().cards[0]?.kind === 'question', 'the question');
    must((await y.$(`${OPEN} .nx-req .nx-ref`).textContent()) === 'notes.txt' && !(await y.ask()).files.length, 'the file in the request', await y.ask());
    await y.press('skip');
    must((await y.words()) === 'As in the notes, zz-bolder' && same((await y.ask()).files, ['notes.txt']), 'and back', await y.ask());
    await y.page.keyboard.press('Enter');
    await y.until(() => window.__slNext.panel().cards[0]?.kind === 'question', 'asked again');
    await y.again();
    await y.until(() => window.__slNext.ask().files.length === 1, 'a reload with a question: the words and the file');
    must((await y.words()) === 'As in the notes, zz-bolder', 'the words', await y.words());
    await y.$(FIELD).press('Enter');
    await y.until(() => window.__slNext.panel().cards[0]?.kind === 'question', 'asked again');
    await y.press('go');
    await y.page.waitForTimeout(60);
    await y.idle();
    must(y.calls.filter((k) => k.route === 'ask/route').at(-1).body.answer?.id === 'a' && y.calls.filter((k) => k.route === 'reply').at(-1).body.refs.length === 1, 'Go on takes the first, with the file', y.calls.at(-1));
  });

  await step('a question about the page, one on taste, and an answer about no part: cards of their own', async () => {
    const x = await up();
    await asks(x, WHICH);
    await x.send('Make the page warmer, zz-words');
    await x.until(() => window.__slNext.panel().cards[0]?.kind === 'question', 'the page\'s question');
    let c = await x.card();
    must(c.tag === 'Demo · waiting for you' && c.n === null && (await x.panel()).open && same(c.requests, ['Make the page warmer, zz-words']), 'its card', c);
    await x.shot('question-page');
    await x.press('skip', '.nx-card');
    must((await x.words()) === 'Make the page warmer, zz-words' && !(await x.panel()).cards.length, 'skipped', await x.panel());
    await x.page.keyboard.press('Enter');
    await x.until(() => window.__slNext.panel().cards[0]?.kind === 'question', 'asked again');
    await x.send('Bolder labels');
    await x.until(() => window.__slNext.panel().cards.length === 1 && window.__slNext.panel().cards[0].n === 1, 'answered in words: a card of the page');
    await x.idle();
    c = await x.card();
    must(c.tag === '1Demo' && c.note === 'It is the second largest heading on the page.' && !(await x.marks()).length && c.kind === 'plain', 'the answer in words', c);
    await x.$('.nx-ask .nx-ask-lab button').click();
    must((await x.ask()).about === 'page', 'let go by its label', await x.ask());
    await x.page.unroute('**/api/ask/route');
    await x.page.route('**/api/ask/route', (r) => r.fulfill({ json: { act: { output: 'element', text: r.request().postDataJSON().text } } }));
    await x.tell('And now, zz-words');
    must((await x.panel()).cards.length === 1 && (await x.card()).requests.length === 2, 'the page has one card', await x.panel());
    // taste: in the list, with no number; it does not open the panel; seen or not, it is not asked for nothing
    const y = await up();
    let no = true;
    await y.page.route('**/api/memory/taste', (r) => r.fulfill({ json: { questions: [{ key: 'k1', says: 'Which is yours?', options: [{ id: 'a', title: 'Quiet' }, { id: 'neither', title: 'Neither' }] }] } }));
    await y.page.route('**/api/memory/taste/answer', (r) => r.fulfill({ json: no ? { error: 'no room' } : {} }));
    await y.page.evaluate(() => window.__slMemory.ask());
    must(!(await y.panel()).open && await y.page.evaluate(() => !!sessionStorage.getItem('sl:tq:k1')), 'it opens nothing', await y.panel());
    await y.type('Quiet');
    await y.page.keyboard.press('Escape');
    await y.page.keyboard.press('c');
    c = await y.card();
    must(c.tag === 'Your taste' && c.n === null && c.says === 'Which is yours?' && (await y.ask()).words !== 'Say it in your own words…', 'its card', { c, a: await y.ask() });
    await y.$('.nx-opts button').first().click();
    await y.until(() => /Not kept: no room/.test(document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-card .nx-question')?.textContent), 'not kept: said in the card');
    no = false;
    await y.$('.nx-opts button').first().click();
    await y.until(() => !window.__slNext.panel().cards.length, 'kept');
    await y.page.keyboard.press('c');
    await y.page.evaluate(() => sessionStorage.removeItem('sl:tq:k1'));
    await y.page.evaluate(() => window.__slMemory.ask());
    must(await y.page.evaluate(() => !!sessionStorage.getItem('sl:tq:k1')) && !(await y.panel()).open, 'asked with the panel closed', await y.panel());
    await y.again();
    must(await y.page.evaluate(() => !sessionStorage.getItem('sl:tq:k1')), 'never on the screen: it may be asked again', null);
  });

  await step('a check\'s finding stays until it is fixed or left; left, it does not come back', async () => {
    const x = await up();
    await x.h1.click();
    await x.tell('Hide it, zz-hide');
    let c = await x.card();
    must(c.kind === 'finding' && c.tag === '1Heading · 1 found' && c.says && !/Checked on the page/.test(c.says) && same(c.buttons.filter((b) => !/More|Undo|Compare/.test(b.words)), [{ words: 'Leave it', filled: false }, { words: 'Fix it', filled: true }]), 'the finding', c);
    await twins(x, 'the tag of a finding');
    await x.shot('finding');
    await x.again();
    must((await x.open1())?.kind === 'finding', 'after a reload', await x.panel());
    await x.press('leave');
    await x.until(() => window.__slNext.panel().cards[0].kind === 'change', 'left');
    must((await x.card()).tag === '1Heading', 'the tag', await x.card());
    await x.again();
    must((await x.open1())?.kind === 'change', 'it stays away', await x.panel());
    const y = await up();
    await y.h1.click();
    await y.tell('Hide it, zz-hide');
    const found = (await y.card()).says;
    await y.press('fix');
    await y.page.waitForTimeout(60);
    await y.idle();
    must((await y.card()).requests.at(-1) === `Fix what the check found: ${found}`, 'fixed: asked again with what was found', await y.card());
    // what the check repaired: the values are the repair's
    const z = await up();
    await z.h1.click();
    await z.tell('Larger, zz-repair');
    c = await z.card();
    must(c.did === 'Made the heading larger' && c.values.at(-1) === 'Size 52 → 64 px' && (await z.css('.hero h1', 'font-size'))[0] === '64px' && c.kind === 'change', 'a repair', c);
  });

  await step('a request that did not go: said in its card, sent again or changed; no answer after a reload says so too', async () => {
    const x = await up();
    await x.page.route('**/api/reply', (r) => r.fulfill({ json: { error: 'the model is away' } }));
    await x.h1.click();
    await x.send('Make it bolder, zz-bolder');
    await x.until(() => window.__slNext.panel().cards[0]?.kind === 'failure', 'the failure');
    await x.idle();
    let c = await x.card();
    const said = await x.$(`${OPEN} .nx-failure`).innerText();
    must(c.tag === '1Heading · did not go' && /The request did not go\./.test(said) && /the model is away/.test(said) && /Nothing is changed on the page\./.test(said) && same(c.requests, ['Make it bolder, zz-bolder']) && (await x.words()) === '', 'what it says', { c, said });
    must(same(c.buttons.map((b) => b.words), ['More', 'Change the words', 'Send again']) && !(await x.$('.toastwrap > *').count()), 'its buttons', c);
    await twins(x, 'the tag of a failure');
    await filled(x);
    await x.shot('failure');
    await x.again();
    c = await x.open1();
    must(c?.kind === 'failure' && same(c.requests, ['Make it bolder, zz-bolder']), 'after a reload, with its words', await x.panel());
    await x.press('words');
    must((await x.words()) === 'Make it bolder, zz-bolder' && (await x.card()).kind !== 'failure', 'Change the words', await x.card());
    await x.page.keyboard.press('Enter');
    await x.until(() => window.__slNext.panel().cards[0]?.kind === 'failure', 'again');
    await x.idle();
    await x.page.unroute('**/api/reply');
    await x.press('again');
    await x.page.waitForTimeout(60);
    await x.idle();
    c = await x.card();
    must(c.kind === 'change' && c.requests.filter((r) => r === 'Make it bolder, zz-bolder').length === 1, 'Send again', c);
    // a comment the server holds with a request and no answer
    await x.page.evaluate(() => { const t = window.__stardustLive.state.threads[0]; t.entries.push({ id: 'e_late', author: 'designer', text: 'And smaller, zz-less', at: new Date().toISOString() }); window.dispatchEvent(new Event('resize')); window.__slNext.panel(); });
    await x.$('.nx-bar [data-n=changes]').click();
    await x.$('.nx-bar [data-n=changes]').click();
    await x.$('.nx-card').first().click();
    must(/No answer came\./.test(await x.$(`${OPEN} .nx-failure`).innerText()) && (await x.card()).tag.endsWith('did not go'), 'no answer', await x.card());
    await x.press('again');
    await x.page.waitForTimeout(60);
    await x.idle();
    must((await x.card()).did === 'Took the size down' && (await x.card()).requests.length === 2, 'sent again once', await x.card());
    // the comment itself could not be made: its words are there, and across a reload
    const y = await up();
    await y.page.route('**/api/threads', (r) => (r.request().method() === 'POST' ? r.fulfill({ json: { error: 'no room' } }) : r.continue()));
    await y.h1.click();
    await y.send('Shorter, zz-less');
    await y.until(() => window.__slNext.panel().cards[0]?.kind === 'failure', 'a comment that was not kept');
    must(/no room/.test(await y.$(`${OPEN} .nx-failure`).innerText()), 'why', null);
    await y.p1.click();
    await y.h1.click();
    must((await y.open1())?.kind === 'failure', 'it is not taken for an empty one', await y.panel());
    await y.again();
    must((await y.words()) === 'Shorter, zz-less', 'its words after a reload', await y.ask());
  });

  await step('requests typed while a card works wait in line, each with its ×; one from before a reload is sent by a press only', async () => {
    const x = await up();
    await x.p1.click();
    await x.send('Larger, zz-slow');
    await x.until(() => window.__slNext.panel().cards[0]?.kind === 'working', 'it works');
    await x.send('Then calmer, zz-many');
    await x.send('And one more, zz-words');
    let c = await x.card();
    must(c.waiting === 2 && /^Waiting: 2/.test(await x.$('.nx-wait').innerText()) && x.n('reply') <= 1 && (await x.words()) === '', 'two wait', c);
    await x.shot('waiting');
    await x.$('.nx-w1 [data-k=unwait]').last().click();
    must((await x.card()).waiting === 1, 'taken out', await x.card());
    await x.until(() => window.__slNext.panel().cards[0].did === 'Calmed the words' && !Object.keys(window.__stardustLive.state.working).length, 'the next goes when the first ends');
    c = await x.card();
    must(x.n('reply') === 2 && same(c.requests, ['Larger, zz-slow', 'Then calmer, zz-many']) && c.waiting === 0, 'in order, once', c);
    await x.$('.nx-panel [data-k=close]').click();
    await x.p1.click();
    await x.send('Larger, zz-slow');
    await x.until(() => window.__slNext.panel().open, 'the panel comes with a request');
    await x.send('And after, zz-many');
    must((await x.card()).waiting === 1, 'one waits', await x.card());
    await x.page.waitForTimeout(500);
    await x.again();
    await x.until(() => window.__slNext.panel().cards[0]?.waiting === 1, 'it waits still after a reload');
    await x.until(() => !Object.keys(window.__stardustLive.state.working).length, 'the work ends');
    const n = x.n('reply');
    await x.page.waitForTimeout(500);
    must(x.n('reply') === n && await x.$('.nx-wait [data-k=send-waiting]').isVisible(), 'nothing sent by a reload', await x.card());
    if ((await x.card()).kind === 'failure') await x.press('words'); // (the reload may have cut the first one)
    await x.$('.nx-wait [data-k=send-waiting]').click();
    await x.until((k) => window.__slNext.panel().cards[0].waiting === 0, 'sent by the press', n);
    await x.idle();
  });

  await step('what is typed is kept: another part, the panel closed, a comment not sent folded and opened by a click', async () => {
    const x = await up();
    await x.page.keyboard.press('c');
    must((await x.$('.nx-empty').first().innerText()) === 'Nothing is changed on this page yet.', 'the empty panel', null);
    await x.shot('empty');
    await x.p1.click();
    await x.type('At the words');
    await x.h1.click();
    must((await x.words()) === 'At the words', 'a part with no card: the words go along', await x.words());
    await x.tell('Bolder, zz-bolder');
    await x.type('For the heading');
    await x.page.keyboard.press('Escape');
    must((await x.ask()).about === 'page' && (await x.words()) === '', 'folded', await x.ask());
    await x.type('For the page');
    await x.$('.nx-card').click();
    must((await x.words()) === 'For the heading', 'its own words', await x.words());
    await x.$('.nx-panel [data-k=close]').click();
    must((await x.words()) === 'For the heading' && (await x.ask()).at === 'part', 'the panel closed', await x.ask());
    await x.again();
    must((await x.words()) === 'For the heading', 'after a reload', await x.ask());
    await x.page.keyboard.press('Escape');
    must((await x.words()) === 'For the page', 'the page\'s too', await x.words());
    await x.type('');
    await x.page.keyboard.press('Escape');
    // a comment made and not sent (a reference dropped on a part): folded, a click opens it
    await x.page.evaluate(() => { const S = window.__stardustLive.state; S.threads.push({ id: 'tmp_d', selector: '.hero p:first-of-type', offset: { x: 0.5, y: 0.5 }, label: 'Text', kind: 'designer', entries: [], draft: true, _words: 'Not sent yet', createdAt: new Date().toISOString() }); });
    await x.page.keyboard.press('c');
    must((await x.panel()).cards.length === 2, 'in the list', await x.panel());
    await x.$('.nx-card').last().click();
    must((await x.open1())?.id === 'tmp_d' && (await x.words()) === 'Not sent yet', 'opened by a click', await x.panel());
  });

  await step('the clock, the title, Done with this and Delete', async () => {
    const x = await up();
    await x.h1.click();
    await x.tell('Make it bolder, zz-bolder');
    await x.p1.click();
    await x.tell('Calmer, zz-many');
    await x.press('more');
    must(same(await x.$('.nx-moremenu button').allInnerTexts(), ['Done with this', 'Delete']) && (await x.shadow((r) => r.activeElement?.textContent)) === 'Done with this', 'More', null);
    await x.page.keyboard.press('Escape');
    must(!(await x.$('.nx-moremenu').count()) && (await x.open1())?.n === 2, 'Escape closes the menu only', await x.panel());
    await x.press('more');
    await x.$('.nx-moremenu [data-k=resolve]').click();
    await x.until(() => window.__slNext.panel().cards.length === 1, 'Done with this');
    must((await x.css('.hero p', 'font-size'))[0] === '15px' && (await x.marks()).length === 1, 'its change stays, its number goes', await x.marks());
    await x.$('.nx-panel [data-k=day]').click();
    await x.page.waitForTimeout(50);
    const day = await x.$('.nx-face').innerText();
    must((await x.panel()).day && /^Today/.test(day) && /Paragraph/.test(day) && /Heading/.test(day) && /Bring back/.test(day), 'by day, those done with too', day);
    await x.shot('by-day');
    await x.$('.nx-face [data-k=back]').click();
    await x.until(() => /2 card/.test('2 card') && window.__stardustLive.state.threads.every((t) => !t.resolved), 'Bring back');
    await x.$('.nx-face [data-k=card]').last().click();
    must(!(await x.panel()).day && (await x.panel()).cards.length === 2 && (await x.open1())?.n === 1, 'a row opens its card', await x.panel());
    await x.$('.nx-title').click();
    must(/Demo\s*2 cards/.test(await x.$('.nx-pmenu').innerText()) && /Changes stay with their page/.test(await x.$('.nx-pmenu').innerText()), 'behind the title', await x.$('.nx-pmenu').innerText());
    await x.shot('title');
    await x.page.keyboard.press('Escape');
    await x.press('more');
    await x.$('.nx-moremenu [data-k=remove]').click();
    must(/Delete these requests and their changes\?/.test(await x.$(OPEN).innerText()), 'Delete asks first', null);
    await filled(x);
    await x.press('keep');
    must((await x.panel()).cards.length === 2, 'Cancel', null);
    await x.page.route('**/api/thread/delete', (r) => r.fulfill({ json: { error: 'no room' } }));
    await x.press('more');
    await x.$('.nx-moremenu [data-k=remove]').click();
    await x.press('delete');
    await x.until(() => window.__slNext.panel().cards.find((c) => c.open)?.grey === 'Not deleted: no room', 'not deleted: said in the card');
    await x.page.unroute('**/api/thread/delete');
    await x.press('more');
    await x.$('.nx-moremenu [data-k=remove]').click();
    await x.press('delete');
    await x.until(() => window.__slNext.panel().cards.length === 1, 'deleted');
    must((await x.css('.hero h1', 'font-weight'))[0] === '400' && (await x.marks())[0].n === 1, 'with its change', await x.marks());
  });

  await step('two parts are one card with two tags, Undo alone; a second voice; a line of an add-on\'s', async () => {
    const x = await up();
    await x.h1.click();
    await x.page.keyboard.down('Shift');
    await x.p1.click();
    await x.page.keyboard.up('Shift');
    await x.tell('Bolder, both, zz-bolder');
    const c = await x.card();
    must(c.tag === '1Heading, Paragraph' && same((await x.marks()).map((m) => m.tag), ['1Heading', '1Paragraph']) && same(c.buttons.map((b) => b.words), ['Undo', 'More', 'Save']), 'two parts', { c, m: await x.marks() });
    await x.shot('two-parts');
    await x.page.evaluate(() => { const S = window.__stardustLive.state; S.threads.push({ id: 't_voice', kind: 'designer', selector: 'main', offset: { x: 0.5, y: 0 }, label: 'Page', createdAt: new Date().toISOString(), entries: [{ id: 'e_v', author: 'optel', text: '62 of 100 visitors <b>leave</b> here.', at: new Date().toISOString() }] }); S.open = 't_voice'; S.exp = new Set(['t_voice']); });
    await x.$('.nx-bar [data-n=changes]').click();
    await x.$('.nx-bar [data-n=changes]').click();
    await x.$('.nx-card').last().click();
    const v = await x.card();
    must(v.n === null && v.kind === 'plain' && /^Usage data\s*62 of 100 visitors <b>leave<\/b> here\./.test(await x.$(`${OPEN} .nx-voice`).innerText()), 'usage data, its words as words', v);
    const ids = await x.page.evaluate(() => { window.Stardust.use({ name: 'next-say', setup: (kit) => { window.t_kit = kit; return {}; } }); return window.__stardustLive.state.threads.map((t) => t.id); });
    const say = (id, o) => x.page.evaluate(([i, w]) => window.t_kit.say(i, w), [id, o]);
    await say(ids[0], { did: 'Refined in Figma', note: 'Two parts <i>moved</i>.' });
    await x.$('.nx-card').first().click();
    must((await x.open1()).did === 'Refined in Figma' && /Two parts <i>moved<\/i>\./.test(await x.$(OPEN).innerText()), 'an add-on\'s result', await x.open1());
    await say(ids[0], { failed: { what: 'Figma did not open.', why: 'It is not running.' } });
    must(/Figma did not open\.\s*It is not running\./.test(await x.$(`${OPEN} .nx-failure`).innerText()), 'an add-on\'s failure', await x.open1());
    // with the panel shut, on the toolbar's line
    await x.$('.nx-bar [data-n=changes]').click();
    await say(ids[0], { failed: { what: 'Express did not open.', why: 'It is not running.' } });
    await x.$('.nx-bar .nx-words').filter({ hasText: 'Express did not open. It is not running.' }).waitFor({ timeout: h.T(5) });
    await x.$('.nx-bar [data-n=changes]').click();
    // an entry an add-on draws: under the card's own first line, wired each time it is written; folded, its switch; its mark opens the card
    await x.page.evaluate((id) => {
      window.t_did = [];
      window.t_lines = 1;
      window.Stardust.use({ name: 'next-own', setup: (kit) => { window.t_kit = kit; return {
        entry: (t, e) => (e.id === 'e_own' ? `<p class="nx-did">Refined in Figma</p><p>${window.t_lines} lines</p><button type="button" data-restore="1">Restore Button</button>` : null),
        toggle: (t, e) => (e.id === 'e_own' ? '<button type="button" data-live="1">On</button>' : ''),
        card: (c) => { c.querySelectorAll('[data-restore],[data-live]').forEach((b) => { b.onclick = () => window.t_did.push(b.textContent); }); },
      }; } });
      const t = window.__stardustLive.state.threads.find((y) => y.id === id);
      t.entries.push({ id: 'e_own', author: 'designer', at: new Date().toISOString(), text: 'Refined in Figma: not to be seen' });
      window.t_kit.say(id, { note: 'Back.' });
      window.t_kit.openCard(id);
    }, ids[0]);
    must(!/not to be seen/.test(await x.$(OPEN).innerText()) && !(await x.open1()).says, 'an add-on\'s entry draws itself', await x.open1());
    await x.$(`${OPEN} [data-restore]`).click();
    await x.page.evaluate(() => { window.t_lines = 2; window.t_kit.render(); });
    await x.$(`${OPEN} [data-restore]`).click();
    await x.$('.nx-card:not(.open)').first().click();
    await x.$('.nx-card:not(.open) [data-live]').click();
    must(same(await x.page.evaluate(() => window.t_did), ['Restore Button', 'Restore Button', 'On']), 'wired at each writing', await x.page.evaluate(() => window.t_did));
    await x.page.keyboard.press('c');
    await x.page.evaluate((id) => window.t_kit.openCard(id), ids[0]);
    must((await x.panel()).open && (await x.open1())?.id === ids[0], 'an add-on\'s mark opens the card', await x.panel());
    await say('t_none', { failed: { what: 'Figma did not open.' } });
    must(/Figma did not open/.test(await x.$('.toastwrap').innerText()), 'about no card: a toast', null);
  });

  await step('a script\'s click does nothing; the cursor stays in the ask while the panel is drawn; under the card of a run', async () => {
    const x = await up();
    await x.h1.click();
    await x.tell('Heavier, zz-bolder');
    const on1 = () => x.page.evaluate(() => window.__slShown().length);
    must(await on1() === 1, 'the change is on', await on1());
    const n = await x.$(`${OPEN} button[data-k]`).evaluateAll((l) => { l.forEach((b) => b.click()); return l.length; });
    must(n > 1 && await on1() === 1 && !(await x.$('.nx-moremenu').count()), 'a script\'s click', { n, on: await on1() });
    await x.type('and calm');
    await x.$(FIELD).evaluate((f) => { f.focus(); f.setSelectionRange(3, 3); });
    await x.page.evaluate(() => { window.Stardust.use({ name: 'next-draw', setup: (kit) => { kit.render(); kit.render(); return {}; } }); });
    must(same(await x.$(FIELD).evaluate((f) => [f.value, f.selectionStart, f.getRootNode().activeElement === f]), ['and calm', 3, true]), 'the cursor', await x.words());
    const top = () => x.$('.nx-panel').evaluate((e) => Math.round(e.getBoundingClientRect().top));
    const was = await top();
    const draw = (html) => x.$('.runwrap').evaluate((w, m) => { w.innerHTML = m; }, html).then(() => x.page.keyboard.press('Escape')).then(() => x.page.evaluate(() => window.Stardust.use({ name: `next-draw-${Math.random()}`, setup: () => ({}) })));
    await draw('<div class="runcard" style="height:120px"></div>');
    // (the card comes in with a move of a pixel or two: it is measured at rest)
    await x.$('.runcard').evaluate((e) => Promise.all(e.getAnimations().map((m) => m.finished)));
    const low = await x.$('.runcard').evaluate((e) => Math.round(e.getBoundingClientRect().bottom));
    must(await top() === low + 8, 'under the card of a run', { was, low, now: await top() });
    await draw('');
    must(await top() === was, 'back at the top', { was, now: await top() });
  });

  await step('the note is one or two sentences, twenty words at most', async () => {
    const x = await up();
    await x.h1.click();
    await x.tell('Heavier, zz-long');
    const { note } = await x.card();
    const e = await x.page.evaluate(() => window.__stardustLive.state.threads[0].entries.at(-1));
    const most = e.over === undefined ? 30 : 20; // (a server without the reply in parts cuts at 30 and does not say)
    must(note.split(/\s+/).length <= most && /[.…]$/.test(note) && (e.over === undefined || e.over > 20), 'the note', { note, over: e.over });
  });

  await step('a page with a run: its comment is a card, the run is not; a kept Comments mode is the panel open', async () => {
    const x = await up('/blocks', { space: PAGES_SPACE });
    await x.page.waitForFunction(() => window.__slShown().length > 0, null, { timeout: T(20) });
    await x.page.keyboard.press('c');
    const p = await x.panel();
    must(p.cards.some((c) => /More air around the page/.test(`${c.sum} ${c.requests.join()}`)) && !p.cards.some((c) => /Make 3 variants|Make a variant of it|a look made in the run/.test(JSON.stringify(c))), 'the cards', p.cards);
    must((await x.page.evaluate(() => window.__slShown().map((s) => s.id))).includes(SEEDED.commentChange) && !(await x.css('main', '--sl-run-look'))[0], 'the page as it is', null);
    const y = await up();
    await y.page.evaluate(() => { window.dispatchEvent(new Event('pagehide')); });
    await y.page.addInitScript(() => { for (let i = 0; i < sessionStorage.length; i += 1) { const k = sessionStorage.key(i); if (k.startsWith('sl:ui:')) { const u = JSON.parse(sessionStorage.getItem(k)); sessionStorage.setItem(k, JSON.stringify({ ...u, comments: true, nxPanel: undefined })); } } });
    await y.again();
    must((await y.panel()).open && !(await y.page.evaluate(() => window.__stardustLive.state.comments)), 'a kept Comments mode', await y.panel());
    await y.h1.click();
    must((await y.ask()).about === 'part', 'a part can be pointed at', await y.ask());
  });

  await step('a block\'s board: Fit clear of the panel, the open card\'s part marked in its frame, the ask in the panel', async () => {
    const x = await up('/eds?sl-component=cards', { space: PAGES_SPACE });
    await x.page.waitForSelector('.sl-bd-node .cards', { timeout: T(20) });
    await x.page.waitForTimeout(800);
    await x.page.keyboard.press('c');
    const at = await x.$('.nx-panel').boundingBox();
    must(at.y > 50 && at.y + at.height <= 900, 'under the board\'s own bar', at);
    await x.page.locator('[data-size=menu]').click(); await x.page.locator('.nx-sizes [data-m=fit]').click();
    await x.page.waitForTimeout(600);
    const g = await x.page.evaluate((left) => ({ under: [...document.querySelectorAll('.sl-bd-node')].filter((n) => n.getBoundingClientRect().right > left).length, n: document.querySelectorAll('.sl-bd-node').length, pct: parseInt(document.querySelector('.sl-cv-bar .pct')?.textContent.match(/(\d+)\s*%/)?.[1] || '0', 10) }), at.x);
    must(g.n > 0 && !g.under && g.pct >= 18, 'Fit', g);
    await x.page.evaluate(() => { const S = window.__stardustLive.state; const el = document.querySelector('.sl-bd-node .cards h3'); el.id = 'card-one'; S.threads.push({ id: 't_node', kind: 'designer', selector: '#card-one', offset: { x: 0.5, y: 0.5 }, label: 'Heading', createdAt: new Date().toISOString(), entries: [{ id: 'e_n', author: 'designer', text: 'Larger', at: new Date().toISOString() }, { id: 'e_m', author: 'stardust', text: 'Larger now.', at: new Date().toISOString() }] }); S.open = 't_node'; S.exp = new Set(['t_node']); });
    await x.page.keyboard.press('c');
    await x.page.keyboard.press('c');
    must((await x.panel()).cards.some((c) => c.id === 't_node' && c.open) && (await x.marks()).map((m) => m.id).join() === 't_node' && (await x.ask()).at === 'panel', 'a card there, its part marked in its frame and nothing else', { m: await x.marks(), a: await x.ask() });
    await x.shot('board');
  });

  await step('the light theme; a page zoomed out', async () => {
    const x = await up();
    await x.page.evaluate(() => localStorage.setItem('sl:theme', 'light'));
    await x.again();
    await x.h1.click();
    await x.tell('Make it bolder, zz-bolder');
    const s = await x.shadow((root) => { const of = (q, p) => getComputedStyle(root.querySelector(q))[p]; return { panel: of('.nx-panel', 'backgroundColor'), edge: of('.nx-card.open', 'borderTopColor'), tag: of('.nx-card .nx-tag', 'backgroundColor'), on: of('.nx-on .nx-tg', 'backgroundColor') }; });
    must(s.panel === 'rgb(255, 255, 255)' && s.edge === 'rgb(231, 165, 45)' && s.tag === 'rgb(231, 165, 45)' && s.on === s.tag, 'its colours', s);
    await x.shot('light');
    const z = await up('/demo', { globals: { __SL_ZOOM: 0.7 } });
    await z.h1.click();
    await z.tell('Make it bolder, zz-bolder');
    const b = await z.$('.nx-panel').boundingBox();
    const t = await z.$('.nx-on .nx-tg').boundingBox();
    const r = await z.h1.boundingBox();
    must(Math.abs(b.width - 360 / 0.7) < 4 && Math.abs(t.y + t.height - r.y) < 3 && Math.abs(t.x - r.x) < 4, 'zoomed', { b, t, r });
  });

  // what the second reading of this step found
  const lost = '**/api/reply';
  const size = async (x) => (await x.css('.hero h1', 'font-size'))[0];
  const failed = (x, why) => x.until((w) => { const c = window.__slNext.panel().cards.find((k) => k.open); return c?.kind === 'failure' && document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-card.open .nx-failure').textContent.includes(w); }, why, why);

  await step('the same words sent again and not arrived: said so, with the words, and after a reload too', async () => {
    const x = await up();
    const v = 'A little less, zz-less';
    await x.h1.click();
    await x.tell(v);
    await x.page.route(lost, (r) => r.abort());
    await x.send(v);
    await failed(x, 'The connection was lost before it arrived.');
    must((await x.$(`${OPEN} .nx-failure .nx-req`).textContent()) === v, 'its words', await x.card());
    await x.again();
    await failed(x, 'The connection was lost before it arrived.');
    must((await x.$(`${OPEN} .nx-failure .nx-req`).textContent()) === v, 'its words after a reload', await x.card());
    await x.page.unroute(lost);
    await x.press('again');
    await x.page.waitForTimeout(60);
    await x.idle();
    must((await x.card()).kind === 'change', 'sent again', await x.card());
    // the page loaded again while the third is on its way
    let hold = null;
    await x.page.route(lost, (r) => { hold = r; });
    await x.send(v);
    await x.until(() => window.__slNext.panel().cards[0].kind === 'working', 'on its way');
    for (let i = 0; i < 100 && !hold; i += 1) await x.page.waitForTimeout(50);
    await x.again();
    await failed(x, 'The page was loaded again before it arrived.');
  });

  await step('a request whose answer was cut off is looked for, never offered again meanwhile: one press, one request', async () => {
    const x = await up();
    await x.h1.click();
    const threads = '**/api/threads?**';
    await x.page.route(lost, async (r) => { await x.page.route(threads, (q) => q.abort()); await r.fetch(); await r.abort(); });
    await x.send('Make it bolder, zz-bolder');
    await x.until(() => /^Stardust cannot be reached\. Still looking for the answer…$/.test(window.__slNext.panel().cards[0]?.live || ''), 'it says that it looks');
    const c = await x.card();
    must(c.kind === 'working' && !(await x.$(`${OPEN} :is([data-k=again], [data-k=words])`).count()), 'nothing to send twice with', c);
    await x.shot('still-looking');
    await x.page.unroute(threads);
    await x.until(() => window.__slNext.panel().cards[0].did === 'Made the heading bolder' && !window.__stardustLive.state.following.size, 'its answer when the server is back');
    must(x.n('reply') === 1 && (await size(x)) === '58px' && (await x.card()).kind === 'change', 'once', await x.card());
  });

  await step('a compare ends when nothing on the screen could end it, and before a step of undo', async () => {
    const x = await up();
    const on = async (words) => { await x.page.waitForTimeout(80); must((await size(x)) === '58px' && !(await x.marks()).some((m) => /as it was/.test(m.tag)), words, await x.panel()); };
    await x.h1.click();
    await x.tell('Make it bolder, zz-bolder');
    const cmp = async (q) => { await x.press('cmp', q); must((await size(x)) === '52px', 'compared', await x.panel()); };
    await cmp();
    await x.page.keyboard.press('Escape');
    await on('Escape');
    await x.$('.nx-card').click();
    await cmp();
    await x.p1.click();
    await on('a part with no card');
    await x.h1.click();
    await cmp();
    await x.press('day', '.nx-panel');
    await on('the list by day');
    await x.press('day', '.nx-panel');
    await cmp();
    await x.page.evaluate(() => window.__stardustLive.toggle());
    await on('Stardust put away');
    await x.page.evaluate(() => window.__stardustLive.toggle());
    await x.press('close', '.nx-panel');
    await x.h1.click();
    await cmp('.nx-rep');
    await x.p1.click();
    await on('the report, then a part with no card');
    await x.h1.click();
    await cmp('.nx-rep');
    await x.page.keyboard.press('Escape');
    await on('the report, then Escape');
    // a slider moved, compared, ⌘Z: the step is undone on the page as it is
    await x.$('.nx-pin').click();
    await x.page.keyboard.press('c');
    const f = x.$(`${OPEN} .tnf:has-text("size") input.ein`).first();
    await f.fill('51');
    await f.press('Enter');
    must((await size(x)) === '51px', 'tuned', await size(x));
    await x.press('cmp');
    await x.page.keyboard.press('Meta+z');
    await on('⌘Z');
  });

  await step('Undo, Redo and Delete with no server: said, and the page as it was; Redo is there after a reload', async () => {
    const x = await up();
    await x.h1.click();
    await x.tell('Make it bolder, zz-bolder');
    await x.page.route('**/api/show', (r) => r.abort());
    const words = async (q) => (await x.card()).buttons.map((b) => b.words).join().includes(q);
    const grey = (g) => x.until((w) => window.__slNext.panel().cards[0].grey === w, g, g);
    await x.press('undo');
    await grey('Not kept: Stardust cannot be reached');
    must((await size(x)) === '58px' && await words('Compare,Undo'), 'Undo not kept: the change is on', await x.card());
    await x.page.unroute('**/api/show');
    await x.press('undo');
    await grey('Not on the page.');
    await x.again();
    must((await size(x)) === '52px' && await words('Redo') && !(await words('Undo')), 'Redo after a reload', await x.card());
    await x.page.route('**/api/show', (r) => r.fulfill({ json: { error: 'no room' } }));
    await x.press('redo');
    await grey('Not kept: no room');
    must((await size(x)) === '52px' && await words('Redo'), 'Redo not kept: the change is off', await x.card());
    await x.page.unroute('**/api/show');
    await x.press('redo');
    await x.until(() => window.__slNext.panel().cards[0].buttons.some((b) => b.words === 'Undo'), 'on again');
    must((await size(x)) === '58px' && !(await x.card()).grey, 'on the page', await x.card());
    await x.page.route('**/api/thread/delete', (r) => r.abort());
    await x.press('more');
    await x.$('.nx-moremenu [data-k=remove]').click();
    await x.press('delete');
    await grey('Not deleted: Stardust cannot be reached');
    must((await size(x)) === '58px', 'its change stays', await x.card());
    // two changes taken off come back in their order
    await x.tell('A little less, zz-less');
    await x.press('undo');
    await x.until(() => window.__slNext.panel().cards[0].buttons.some((b) => b.words === 'Redo'), 'the last one off');
    await x.again();
    await x.press('redo');
    await x.until(() => window.__slNext.panel().cards[0].buttons.some((b) => b.words === 'Undo') && !window.__slNext.panel().cards[0].buttons.some((b) => b.words === 'Redo'), 'the last one on');
    must((await size(x)) === '50px', 'as it was', await size(x));
  });

  await step('a change of another card made later stays over an earlier one that is compared, or undone and redone', async () => {
    const x = await up();
    if (!(await x.page.evaluate(() => !!window.__slNext.order))) return; // the order of changes (piece 4a2) keeps it: the step runs once it is in
    await x.h1.click();
    await x.tell('Make it bolder, zz-bolder');
    await x.$('.nx-panel [data-k=close]').click();
    await x.page.evaluate(() => { const S = window.__stardustLive.state; S.threads.push({ id: 't_later', kind: 'designer', selector: '.hero p:first-of-type', offset: { x: 0.5, y: 0.5 }, label: 'Text', createdAt: new Date().toISOString(), entries: [{ id: 'e_l1', author: 'designer', text: 'The heading much larger', at: new Date().toISOString() }, { id: 'e_l2', author: 'stardust', text: 'Much larger.', at: new Date().toISOString(), proposal: { id: 'p_later', shown: true, ops: [{ op: 'style', css: '.hero h1 { font-size: 80px; }' }] } }] }); window.__stardustLive.applyPatch({ id: 'p_later', ops: [{ op: 'style', css: '.hero h1 { font-size: 80px; }' }] }); });
    await x.page.keyboard.press('c');
    await x.$('.nx-card').first().click();
    must((await size(x)) === '80px' && (await x.open1())?.n === 1, 'the later one is over it', await x.panel());
    await x.press('cmp');
    await x.press('cmp');
    must((await size(x)) === '80px', 'compared', await size(x));
    await x.press('undo');
    await x.until(() => window.__slNext.panel().cards[0].buttons.some((b) => b.words === 'Redo'), 'undone');
    await x.press('redo');
    await x.until(() => window.__slNext.panel().cards[0].buttons.some((b) => b.words === 'Undo'), 'redone');
    must((await size(x)) === '80px', 'redone', await size(x));
  });

  await step('a value line begins at what the page shows without the card; a finding of a change that is off is not told', async () => {
    const x = await up();
    await x.h1.click();
    await x.tell('Make it bolder, zz-bolder');
    await x.tell('A little less, zz-less');
    // the first change off and the second on, as a version can have them
    await x.page.evaluate(() => { const l = window.__stardustLive.state.threads[0].entries.filter((e) => e.proposal).map((e) => e.proposal); l[0].shown = false; window.__stardustLive.removePatch(l[0].id); });
    await x.$('.nx-bar [data-n=changes]').click();
    await x.$('.nx-bar [data-n=changes]').click();
    await x.$('.nx-card').first().click();
    must((await size(x)) === '50px' && same((await x.card()).values, ['Size 52 → 50 px']), 'the values', await x.card());
    const y = await up();
    await y.h1.click();
    await y.tell('Hide it, zz-hide');
    must((await y.card()).kind === 'finding', 'a finding', await y.card());
    await y.press('undo');
    await y.until(() => window.__slNext.panel().cards[0].buttons.some((b) => b.words === 'Redo'), 'undone');
    must((await y.card()).grey === 'Not on the page.', 'the part shows', await y.card());
  });

  await step('with the keyboard alone the place is never lost', async () => {
    const x = await up();
    await x.h1.click();
    await x.tell('Make it bolder, zz-bolder');
    await x.p1.click();
    await x.tell('Calmer, zz-many');
    const at = async (words, want) => { await x.page.waitForTimeout(120); const k = await x.shadow((r) => { const a = r.activeElement; return a ? a.dataset.k || a.localName : null; }); must(k === want, words, k); };
    const enter = async (q) => { await x.$(q).first().focus(); await x.page.keyboard.press('Enter'); };
    await enter('.nx-card:not(.open) [data-k=open]');
    await at('a folded card opened', 'more');
    await enter(`${OPEN} [data-k=undo]`);
    await at('Undo', 'redo');
    await x.page.keyboard.press('Enter');
    await at('Redo', 'undo');
    await enter(`${OPEN} [data-k=more]`);
    await at('More', 'resolve');
    await x.page.keyboard.press('Escape');
    await at('Escape from More', 'more');
    await x.page.keyboard.press('Enter');
    await x.page.keyboard.press('ArrowDown');
    await at('the arrow in More', 'remove');
    await x.page.keyboard.press('Enter');
    await at('Delete', 'keep');
    await x.page.keyboard.press('Enter');
    await at('Cancel', 'more');
    await x.page.keyboard.press('Escape');
    await at('Escape folds the card', 'open');
    await enter('.nx-panel [data-k=day]');
    await enter('.nx-face [data-k=card]');
    await at('a row of the list by day', 'more');
    await enter('.nx-pin');
    await at('a number on the page', 'more');
    await x.press('close', '.nx-panel');
    await enter('.nx-pin');
    await enter('.nx-rep [data-k=undo]');
    await at('Undo over the ask', 'redo');
    await asks(x, WHICH);
    await x.page.keyboard.press('Escape');
    await x.page.locator('.hero a').first().click();
    await x.send('Make it stand out, zz-words');
    await x.until(() => window.__slNext.panel().cards.some((c) => c.kind === 'question'), 'a question');
    await enter(`${OPEN} [data-k=opt]`);
    await at('an answer', 'more');
    await x.idle();
    // with the mouse nothing is moved
    await x.$('.nx-card').first().click();
    await x.press((await x.open1()).buttons.some((b) => b.words === 'Undo') ? 'undo' : 'redo');
    await at('the mouse', null);
  });

  await step('a narrow window: the panel ends above the toolbar', async () => {
    for (const width of [1024, 700]) {
      const x = await up('/demo', { width });
      await x.page.keyboard.press('c');
      const [p, b] = [await x.$('.nx-panel').boundingBox(), await x.$('.nx-bar').boundingBox()];
      must(p.y + p.height <= b.y - 7 && b.x + b.width > p.x, `at ${width}`, { p, b });
      const f = await x.$(FIELD).boundingBox();
      must(await x.shadow((r, [cx, cy]) => !!r.elementFromPoint(cx, cy)?.closest('.nx-ask'), [f.x + 5, f.y + f.height / 2]), 'the ask can be pressed', f);
      if (width === 1024) await x.shot('narrow');
    }
    const y = await up();
    await y.page.keyboard.press('c');
    const p = await y.$('.nx-panel').boundingBox();
    must(p.y + p.height === 888, 'a wide one: to the foot', p);
  });

  await step('a request in line behind one that failed, or a question that was skipped, has its Send', async () => {
    const x = await up();
    await x.h1.click();
    await x.tell('Make it bolder, zz-bolder');
    let hold = null;
    await x.page.route(lost, async (r) => { await new Promise((ok) => { hold = ok; }); await r.fulfill({ json: { error: 'the model is away' } }); });
    await x.send('First, zz-less');
    await x.until(() => window.__slNext.panel().cards[0].kind === 'working', 'it works');
    await x.send('Second, zz-many');
    for (let i = 0; i < 100 && !hold; i += 1) await x.page.waitForTimeout(50);
    must((await x.card()).waiting === 1 && !(await x.$('.nx-wait [data-k=send-waiting]').count()), 'no Send while it works', await x.card());
    hold();
    await x.until(() => window.__slNext.panel().cards[0].kind === 'failure', 'the first failed');
    await x.idle();
    await x.page.unroute(lost);
    const n = x.n('reply');
    await x.$('.nx-wait [data-k=send-waiting]').click();
    await x.until(() => window.__slNext.panel().cards[0].did === 'Calmed the words', 'sent by a press');
    await x.idle();
    must(x.n('reply') === n + 1 && (await x.words()) === 'First, zz-less' && (await x.card()).waiting === 0, 'that one only, the words of the first are back', await x.card());
    // typed while the first is read; then the first asks its question
    let read = null;
    await x.page.route('**/api/ask/route', async (r) => { await new Promise((ok) => { read = ok; }); await r.fulfill({ json: { ask: WHICH } }); });
    await x.page.locator('.hero a').first().click();
    await x.send('Make it stand out, zz-words');
    await x.until(() => window.__slNext.panel().cards[1]?.kind === 'working', 'it is read');
    await x.send('And after it, zz-words');
    for (let i = 0; i < 100 && !read; i += 1) await x.page.waitForTimeout(50);
    read();
    await x.until(() => window.__slNext.panel().cards[1]?.kind === 'question', 'a question');
    must(!(await x.$('.nx-wait [data-k=send-waiting]').count()), 'no Send while the question is open', await x.open1());
    await x.press('skip');
    must((await x.open1()).waiting === 1 && await x.$('.nx-wait [data-k=send-waiting]').isVisible(), 'it can be sent', await x.open1());
  });

  await step('words of a card that was deleted in another tab are in the page\'s ask after a reload', async () => {
    const x = await up();
    await x.h1.click();
    await x.tell('Make it bolder, zz-bolder');
    await x.p1.click();
    await x.tell('Calmer, zz-many');
    await x.page.route(lost, (r) => r.fulfill({ json: { error: 'unknown thread' } }));
    await x.send('Lighter still, zz-less');
    await x.until(() => window.__slNext.panel().cards[1].kind === 'failure', 'it failed');
    await x.idle();
    await x.$('.nx-card').first().click();
    await x.type('Only typed');
    await x.page.evaluate(async () => { const { api, state: S } = window.__stardustLive; const space = localStorage.getItem('sl:space'); for (const t of S.threads) await fetch(`${api}/api/thread/delete`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ url: location.href, space, threadId: t.id }) }); });
    await x.again();
    must(!(await x.panel()).cards.length && same((await x.words()).split('\n').sort(), ['Lighter still, zz-less', 'Only typed']), 'both', { p: await x.panel(), w: await x.words() });
  });

  await step('the open card keeps its edge under the pointer; at rest the marks are not measured in every frame, and they follow a part that moves', async () => {
    const x = await up();
    await x.h1.click();
    await x.tell('Make it bolder, zz-bolder');
    const edge = () => x.shadow((r) => getComputedStyle(r.querySelector('.nx-card.open')).borderTopColor);
    await x.page.mouse.move(700, 880);
    const was = await edge();
    await x.h1.hover();
    await x.until(() => document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-card.open.lit'), 'its part is lit');
    must((await edge()) === was, 'the edge', { was, now: await edge() });
    await x.page.keyboard.press('Escape');
    await x.page.mouse.move(700, 880);
    await x.page.waitForTimeout(900);
    const n = await x.page.evaluate(() => new Promise((ok) => { const h1 = document.querySelector('.hero h1'); const own = h1.getBoundingClientRect; let k = 0; h1.getBoundingClientRect = function b() { k += 1; return own.call(this); }; setTimeout(() => { delete h1.getBoundingClientRect; ok(k); }, 1000); }));
    must(n < 12, 'measured in a second at rest', n);
    await x.page.evaluate(() => { document.querySelector('.hero h1').style.marginTop = '90px'; });
    const gap = () => x.page.evaluate(() => { const r = document.querySelector('.hero h1').getBoundingClientRect(); const b = document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-pn').getBoundingClientRect(); return Math.abs(r.top - b.top); });
    await x.page.waitForTimeout(600);
    must((await gap()) < 1, 'the number goes with its part', await gap());
  });
};
