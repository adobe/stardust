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
// Step 4c: one line of undo. ⌘Z takes back what was done last on the page, whatever did it; a card's Undo that part's; a version opens as it was
// saved, and opening one is a step.
import { FIELD, OPEN, hand, must, picture, same } from '../next-hand.mjs';

export default async (h) => {
  const { up, step } = hand(h, '04c');
  const size = (x) => x.css('.hero h1', 'font-size');

  await step('four kinds of work, four times ⌘Z and four times ⇧⌘Z: the page is as it was, then as it is; each says the part first', async () => {
    const x = await up();
    const start = await x.see();
    await x.at('.hero h1');
    await x.tell('Larger, zz-usize');
    must(await size(x) === '48px' && same(await x.kinds(), ['change', '']), 'a request', await x.line());
    await x.slide('Heading size', 52);
    must(await size(x) === '52px' && same(await x.kinds(), ['change,hand', '']), 'a slider', await x.line());
    await x.type('.second .under', 'Words of my own.');
    await x.drop('.photo.one', await picture(h, 'red'));
    await x.until(() => /\/api\/img\//.test(document.querySelector('.photo.one').src), 'the picture');
    await x.kept();
    const end = await x.see();
    must(same(await x.kinds(), ['change,hand,hand,hand', '']), 'four steps', await x.line());
    const says = [];
    for (let i = 0; i < 4; i += 1) { await x.undo(); await x.page.waitForTimeout(150); says.push(await x.said()); }
    must(await x.see() === start, 'the page as it was', says);
    must(same(await x.kinds(), ['', 'hand,hand,hand,change']), 'four to put back', await x.line());
    must(says.every((w) => /^↶ Taken back: \S/.test(w) && /⇧⌘Z redoes$/.test(w)) && /Forty|Heading|Title/i.test(says[2]) && /size, to 48 px/.test(says[2]) && /words, to “Words that/.test(says[1]) && /picture/.test(says[0]), 'what was taken back, and where', says);
    await x.shot('taken-back');
    const back = [];
    for (let i = 0; i < 4; i += 1) { await x.redo(); await x.page.waitForTimeout(150); back.push(await x.said()); }
    must(await x.see() === end, 'the page as it is', back);
    must(same(await x.kinds(), ['change,hand,hand,hand', '']) && back.every((w) => /^↷ Put back: /.test(w)) && /size, to 52 px · ⌘Z takes it back$/.test(back[1]), 'said', back);
    // what the server has is what the page shows
    await x.kept();
    await x.again();
    must(await x.see() === end, 'after a reload', await x.line());
  });

  await step('a card\'s Undo is that part\'s last step; the other parts stay; ⇧⌘Z puts it back', async () => {
    const x = await up();
    await x.at('.hero h1');
    await x.tell('Larger, zz-usize');
    await x.slide('Heading size', 60);
    await x.type('.second .under', 'The second part.');
    const under = await x.text('.second .under');
    await x.at('.hero h1');
    await x.$(`${OPEN} [data-k=undo], .nx-rep [data-k=undo]`).first().click();
    await x.until(() => getComputedStyle(document.querySelector('.hero h1')).fontSize === '48px', 'the first part goes back');
    must(await x.text('.second .under') === under, 'the second did not move');
    must(same(await x.kinds(), ['change,hand', 'hand']), 'one step gone', await x.line());
    await x.redo();
    must(await size(x) === '60px' && await x.text('.second .under') === under, 'put back', await size(x));
  });

  await step('a change that took another\'s place, taken back: the first one as it was tuned; then that one whole', async () => {
    const x = await up();
    await x.at('.hero h1');
    await x.tell('Larger, zz-usize');
    await x.slide('Heading size', 52);
    await x.tell('Rather small, zz-uswap');
    must(await size(x) === '30px', 'the second change', await size(x));
    must(same(await x.kinds(), ['change,change', '']), 'what the hand did on the first is in it', await x.line());
    await x.undo();
    await x.page.waitForTimeout(200);
    must(await size(x) === '52px', 'as it was tuned', await size(x));
    must(await x.row('Heading size').locator('input.ein').inputValue() === '52', 'its slider, too', null);
    const t = await x.page.evaluate(() => window.__stardustLive.state.threads[0].entries.map((e) => e.proposal).filter(Boolean).map((p) => [p.shown !== false, !!p.replacedBy]));
    must(same(t, [[true, false], [false, false]]), 'it is not one that was replaced any more', t);
    await x.undo();
    await x.page.waitForTimeout(200);
    must(await size(x) === '40px' && same(await x.kinds(), ['', 'change,change']), 'whole', await x.line());
    await x.redo();
    await x.redo();
    await x.page.waitForTimeout(200);
    must(await size(x) === '30px', 'both put back', await size(x));
    await x.kept();
    await x.again();
    must(await size(x) === '30px' && same(await x.kinds(), ['change', '']), 'as the server has it', await x.line());
  });

  await step('two sets with one property: the slider moved is the one kept and taken back; words typed twice are one line', async () => {
    const x = await up();
    await x.at('.hero h1');
    await x.tell('Larger, zz-usize');
    await x.slide('Heading size', 50);
    await x.tell('Heavier, zz-uagain');
    await x.slide('Heading size', 56);
    must(await size(x) === '56px', 'the newest set moved it', await size(x));
    await x.undo();
    must(await size(x) === '50px', 'its own step', await size(x));
    await x.redo();
    await x.kept();
    await x.again();
    must(await size(x) === '56px', 'after a reload', await size(x));
  });

  await step('a version opens as it was saved; opening it is a step, and ⌘Z puts back work that was not saved', async () => {
    const x = await up('/hand', { expose: 'saveVersion, applyView, edited, S' });
    await x.at('.hero h1');
    await x.tell('Larger, zz-usize');
    await x.slide('Heading size', 52);
    const id = await x.do(async (n) => (await n.saveVersion()).id);
    must(!(await x.do((n) => n.edited())), 'saved', null);
    const kept = x.calls.findLast((c) => c.route === 'views/save').body.patches[0].sliders;
    must(kept?.length === 1 && kept[0].value === 52 && kept[0].key === '.hero h1|font-size', 'where the slider stood is kept', kept);
    await x.undo();
    must(await size(x) === '48px' && await x.do((n) => n.edited()), 'a slider moved is a change since', await size(x));
    await x.do((n) => n.applyView(null));
    must(await size(x) === '40px', 'the original', await size(x));
    await x.do((n, v) => n.applyView(v), id);
    must(await size(x) === '52px' && !(await x.do((n) => n.edited())), 'as it was saved', await size(x));
    must(await x.row('Heading size').locator('input.ein').inputValue() === '52', 'on the slider', null);
    await x.kept();
    await x.again();
    must(await size(x) === '52px', 'after a reload', await size(x));
    // one more change, not saved
    await x.at('.second h2');
    await x.tell('In red, zz-usecond');
    const n = (await x.line()).steps.length;
    await x.do((k) => k.applyView(null));
    must(await size(x) === '40px' && await x.css('.second h2', 'color') !== 'rgb(200, 0, 0)' && (await x.line()).steps.length === n + 1 && (await x.line()).steps.at(-1).kind === 'version', 'one step', await x.line());
    await x.undo();
    await x.until(() => getComputedStyle(document.querySelector('.second h2')).color === 'rgb(200, 0, 0)' && getComputedStyle(document.querySelector('.hero h1')).fontSize === '52px', 'what was not saved is back');
    must(/^↶ Taken back: opening the original/.test(await x.said()), 'said', await x.said());
    must((await x.do((k) => k.S.views.map((v) => v.id))).includes(id), 'the version is still there', null);
    await x.redo();
    await x.until(() => getComputedStyle(document.querySelector('.hero h1')).fontSize === '40px', 'the original again');
  });

  await step('the line is what the data says: Compare changes nothing in it; a change something else switched off is passed over; with none the key is the page\'s', async () => {
    const x = await up('/hand', { expose: 'setShown, render, S' });
    await x.page.evaluate(() => { window.t_z = 0; document.addEventListener('keydown', (e) => { if (e.key === 'z') window.t_z += 1; }); });
    await x.undo();
    must(await x.page.evaluate(() => window.t_z) === 1 && /Nothing to take back on this page/.test(await x.said()), 'nothing yet: the page hears it', await x.said());
    await x.at('.second h2');
    await x.tell('In red, zz-usecond');
    await x.at('.hero h1');
    await x.tell('Larger, zz-usize');
    await x.slide('Heading size', 52);
    if (!(await x.panel()).open) await x.page.keyboard.press('c');
    await x.$(`${OPEN} [data-k=cmp]`).click();
    await x.page.waitForFunction(() => !window.__slNext.travels());
    must(await size(x) === '40px', 'as it was', await size(x));
    await x.do((n) => n.render());
    must(same(await x.kinds(), ['change,change,hand', '']), 'the steps through Compare', await x.line());
    await x.$(`${OPEN} [data-k=cmp]`).click();
    await x.page.waitForFunction(() => !window.__slNext.travels());
    must(same(await x.kinds(), ['change,change,hand', '']), 'and after it', await x.line());
    await x.do((n) => n.setShown({ [n.S.threads.find((t) => t.entries.some((e) => e.proposal?.ops[0].css.includes('hero'))).entries.find((e) => e.proposal).proposal.id]: false }));
    await x.undo();
    await x.page.waitForTimeout(150);
    must(await x.css('.second h2', 'color') === 'rgb(36, 48, 71)' && await size(x) === '40px', 'the last that can run', await x.line());
    must(await x.page.evaluate(() => window.t_z) === 1, 'the page did not hear that one', await x.page.evaluate(() => window.t_z));
    await x.undo();
    must(await x.page.evaluate(() => window.t_z) === 2, 'none that can run: the page hears it', await x.page.evaluate(() => window.t_z));
  });

  await step('where the keys go: a field with words keeps them, an empty ask and a slider\'s own field do not; a script\'s press is nobody\'s', async () => {
    const x = await up();
    await x.at('.hero h1');
    await x.tell('Larger, zz-usize');
    await x.slide('Heading size', 52);
    await x.$(FIELD).fill('Some words');
    await x.undo();
    must(await size(x) === '52px' && (await x.line()).steps.length === 2, 'words in the ask: the field\'s', await x.line());
    await x.$(FIELD).fill('');
    await x.page.evaluate(() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', metaKey: true, bubbles: true })));
    must(await size(x) === '52px', 'a script\'s', await size(x));
    await x.undo();
    must(await size(x) === '48px', 'an empty ask', await size(x));
    const f = x.row('Heading size').locator('input.ein');
    await f.click();
    await f.fill('70');
    must(await size(x) === '70px', 'typed, not left yet', await size(x));
    await x.undo();
    must(await size(x) === '48px' && await f.inputValue() === '48' && await f.evaluate((e) => e.getRootNode().activeElement === e), 'the slider\'s field: what was typed goes back, the cursor stays', [await size(x), await f.inputValue()]);
    await x.redo();
    must(await size(x) === '70px', 'put back', await size(x));
  });

  await step('after a reload: one step for each change, in the order made; a new step ends what could be put back', async () => {
    const x = await up();
    await x.at('.hero h1');
    await x.tell('Larger, zz-usize');
    await x.slide('Heading size', 52);
    await x.at('.second h2');
    await x.tell('In red, zz-usecond');
    await x.kept();
    await x.again();
    const l = await x.line();
    must(same(l.steps.map((s) => [s.kind, s.say]), [['change', 'size'], ['change', 'colour']]), 'two, in order', l);
    await x.undo();
    await x.page.waitForTimeout(150);
    must(await x.css('.second h2', 'color') !== 'rgb(200, 0, 0)' && await size(x) === '52px' && /colour, to/.test(await x.said()), 'the later one whole', await x.said());
    await x.at('.hero h1');
    await x.slide('Heading size', 44);
    must(same(await x.kinds(), ['change,hand', '']), 'nothing to put back', await x.line());
    await x.undo();
    await x.undo();
    await x.page.waitForTimeout(150);
    must(await size(x) === '40px', 'the tuned change goes whole', await size(x));
  });

  await step('a switch or a value the server does not keep: said, the page and the line as they were; what waits goes when the page is left', async () => {
    const x = await up();
    await x.at('.hero h1');
    await x.tell('Larger, zz-usize');
    await x.page.route('**/api/show', (r) => r.fulfill({ json: { error: 'no room' } }));
    await x.undo();
    await x.until(() => /not kept. no room/.test(window.__slNext.bar().words), 'said');
    must(await size(x) === '48px' && same(await x.kinds(), ['change', '']), 'as it was', await x.line());
    await x.page.unroute('**/api/show');
    // a value that is not kept is sent again with the next, and when the page is left
    await x.page.route('**/api/proposal/tune', (r) => r.fulfill({ json: { error: 'no room' } }));
    await x.slide('Heading size', 53);
    await x.page.waitForTimeout(1000);
    must(await size(x) === '53px', 'it stays on the page', await size(x));
    await x.page.unroute('**/api/proposal/tune');
    await x.again();
    must(await size(x) === '53px', 'kept as the page was left', await size(x));
    // moved and left at once
    await x.at('.hero h1');
    await x.slide('Heading size', 54);
    await x.again();
    must(await size(x) === '54px', 'and one that had no time to go', await size(x));
    // a switch the server had not answered when the page was left
    let first = true;
    await x.page.route('**/api/show', async (r) => { if (!first) { await r.continue(); return; } first = false; await new Promise((ok) => { setTimeout(ok, 2000); }); await r.abort().catch(() => {}); });
    for (let i = 0; i < 9 && await size(x) !== '40px'; i += 1) { await x.undo(); await x.page.waitForTimeout(40); }
    await x.again();
    must(await size(x) === '40px', 'told again as the page went', await size(x));
  });

  await step('a request waits for what the hand did; an answer that lands is one more step, and ends what could be put back', async () => {
    const x = await up();
    await x.at('.hero h1');
    await x.tell('Larger, zz-usize');
    await x.page.route('**/api/proposal/tune', async (r) => { await new Promise((ok) => { setTimeout(ok, 700); }); await r.continue(); });
    await x.slide('Heading size', 52);
    const n = x.calls.length;
    await x.at('.lead');
    await x.send('In green, zz-ulate');
    await x.idle();
    await x.page.waitForTimeout(300);
    const after = x.calls.slice(n).map((c) => c.route);
    must(after.indexOf('proposal/tune') >= 0 && after.indexOf('proposal/tune') < after.indexOf('reply'), 'the value first', after);
    must(same(await x.kinds(), ['change,hand,change', '']), 'three', await x.line());
    must(await x.css('.lead', 'color') === 'rgb(0, 120, 0)', 'the answer', null);
  });

  await step('with today\'s interface the keys and the versions are as they were', async () => {
    const x = await h.open({ globals: { __SL_UI: 'now' } });
    await x.visit('/hand');
    must(await x.page.evaluate(() => window.__stardustLive.ui === 'now' && !window.__slNext?.line), 'no line', null);
  });
};
