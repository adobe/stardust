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
// What a card says of several things made: a line each, kept while Stardust looks at them, with what that look changed after it. The steps stand
// folded once the work is over; warnings are gold; a block's board asks for a change of that block; a card's name never runs under its buttons.
import { boardKit, must, same, sse } from '../next-board.mjs';
import { PAGES_SPACE } from '../harness.mjs';

export default async (h) => {
  const { step, up } = boardKit(h);
  const at = new Date().toISOString();
  const plan = (cls, title, what) => ({ id: `e_pl_${cls}`, author: 'stardust', text: `${title}: ${what}`, at, plan: { name: cls, title, what, swatches: [] } });
  const made = (cls, css, more = {}) => ({ id: `e_${cls}${more.n || ''}`, author: 'stardust', text: more.note || `The ${cls} look`, at, node: `look:teaser:${cls}`, from: 'block:teaser', proposal: { id: `p_${cls}${more.n || ''}`, note: more.note || `The ${cls} look`, shown: true, ops: [{ op: 'style', css }], ...(more.replaces ? { replaces: more.replaces } : {}), reach: { level: 'variant', block: 'teaser', classes: [cls], look: { class: cls, note: `The ${cls} look`, from: [] } } }, ...(more.tuners ? { tuners: more.tuners } : {}) });
  const tuner = { selector: '.teaser.dawn', property: 'padding-top', label: 'Room above', value: 24, from: 24, min: 0, max: 96, step: 4, unit: 'px', kind: 'number' };
  const TWO = [{ id: 'e_q', author: 'designer', text: 'Two looks of it', at }, plan('night', 'Night', 'white words on a deep blue ground.'), plan('dawn', 'Dawn', 'a warm ground, the words as they are.'), made('night', '.teaser.night { background: rgb(10, 20, 60); }'), made('dawn', '.teaser.dawn { background: rgb(250, 220, 200); padding-top: 24px; }', { tuners: [tuner] }), { id: 'e_say', author: 'stardust', text: 'Two looks: one dark, one warm.', at }];
  const LOOK = { id: 'e_rv', author: 'designer', text: 'Look at the result as drawn and fix what is off.', at, review: true };
  const MEND = [made('night', '.teaser.night { background: rgb(12, 22, 64); }', { n: 2, note: 'the link is white now, it could not be read.', replaces: ['p_night'] }), { id: 'e_say2', author: 'stardust', text: 'One thing mended.', at }];
  const T = (entries, more = {}) => ({ id: 't_cd1', kind: 'designer', selector: 'main .teaser', offset: { x: 0.5, y: 0 }, label: 'Teaser', title: 'Teaser', createdAt: at, entries, ...more });
  const board = async (entries, both = true, more = {}) => {
    const x = await up('/blocks?sl-component=teaser', { ...more, data: async (y) => { y.world.threads.push(T(entries)); await y.ctx.route('**/api/reply', (r) => r.fulfill(sse({ type: 'done' }))); await y.ctx.route('**/api/route', (r) => r.fulfill({ json: { agent: 'stardust' } })); } });
    await x.until((l) => l.every((c) => window.__slBoard?.nodes().some((n) => n.id === `look:teaser:${c}`)), both ? ['night', 'dawn'] : ['night']);
    await x.open();
    const mine = await x.shadow((root) => [...root.querySelectorAll('.nx-card')].findIndex((n) => n._tid === 't_cd1'));
    if (!(await x.$('.nx-card').nth(mine).evaluate((n) => n.classList.contains('open')))) await x.$('.nx-card').nth(mine).locator('[data-k=open]').click();
    await x.page.waitForTimeout(300);
    return x;
  };
  const text = (x, q) => x.$(`.nx-card.open ${q}`).allInnerTexts().then((l) => l.map((y) => y.replace(/\s+/g, ' ').trim()));

  await step('two looks made by one request: a line each, with its name and what it does; a press shows its frame; the sliders say whose they are', async () => {
    const x = await board(TWO);
    const rows = await text(x, '.nx-fr');
    must(rows.length === 2 && /^Night · white words on a deep blue ground\.$/.test(rows[0]) && /^Dawn · a warm ground/.test(rows[1]), 'a line each', [rows, await x.$('.nx-card.open').innerText()]);
    must(same(await text(x, '.nx-did'), ['2 variants made']) && (await text(x, '.nx-plain')).join() === 'Two looks: one dark, one warm.', 'how many, and its closing words', await x.$('.nx-card.open').innerText());
    if (await x.$('.nx-card.open .nx-tun .tnf').count()) must(same(await text(x, '.nx-of'), ['Dawn']), 'whose sliders', await text(x, '.nx-tun'));
    await h.shot('two', x.page);
    await x.$('.nx-card.open .nx-fr').first().click();
    await x.until(() => window.__slNext.board().sel === 'look:teaser:night');
    must((await x.nx('board')).sel === 'look:teaser:night', 'its frame', (await x.nx('board')).sel);
  });

  await step('"Make page variants with these": the page\'s board, one variant for each look, the looks given as they are', async () => {
    const x = await board(TWO, true, { space: PAGES_SPACE });
    const go = x.$('.nx-card.open [data-k=looks-pages]');
    must(await go.innerText() === 'Make page variants with these', 'the button', await x.$('.nx-card.open').innerText());
    await go.scrollIntoViewIfNeeded();
    await h.shot('20c-page-variants', x.page);
    await go.click();
    const live = x.live();
    await live.up();
    const b = await live.body();
    must(b.followUp === 'Make 2 variants of this page, one with each of these looks of Teaser: Night, Dawn.' && b.n === 2 && same(b.looks, ['look:teaser:night', 'look:teaser:dawn']), 'what the run is given', { followUp: b.followUp, n: b.n, looks: b.looks });
    must(await x.page.evaluate(() => /sl-variants/.test(location.search) && !/sl-component/.test(location.search)), 'on the page\'s board', x.page.url());
    await live.end();
    // (looks are no change of the page, which has one of its own here: the page's board does not count them, nor does the variants' card)
    must(/ 1 change\b/.test((await x.nx('where')).state), 'the page is as it was', (await x.nx('where')).state);
    // (a block that is not on this page: there is no page to put its looks in)
    const y = await board(TWO, true, { space: PAGES_SPACE });
    await y.page.evaluate(() => { [...document.querySelectorAll('main .teaser')].filter((n) => !n.closest('.sl-cv-stage')).forEach((n) => n.remove()); window.Stardust.use({ name: 'next-draw', setup: (kit) => { kit.render(); return {}; } }); });
    await y.page.waitForTimeout(300);
    must(!(await y.$('.nx-card.open [data-k=looks-pages]').count()), 'none for a block that is not on this page', null);
  });

  await step('while Stardust looks at them the card keeps what it says, with one line under it; after, what the look changed is added', async () => {
    const x = await board([...TWO, LOOK]);
    await x.page.evaluate(() => { const { state } = window.__stardustLive; state.working.t_cd1 = { thinking: 'Reading the block…', agent: 'stardust' }; window.Stardust.use({ name: 'next-draw', setup: (kit) => { kit.render(); return {}; } }); });
    await x.page.waitForTimeout(300);
    let c = await x.$('.nx-card.open').innerText();
    must((await text(x, '.nx-fr')).length === 2 && /Two looks: one dark/.test(c) && /Checking how they look…/.test(c) && !/Reading the/.test(c), 'kept', c);
    must((await x.$('.nx-card.open .nx-lv').count()) === 1, 'one line', await text(x, '.nx-lv'));
    await h.shot('checking', x.page);
    await x.ctx.close();
    const y = await board([...TWO, LOOK, ...MEND]);
    c = await y.$('.nx-card.open').innerText();
    must((await text(y, '.nx-fr')).length === 2 && /Two looks: one dark/.test(c) && /After the check: Night: the link is white now/.test(c.replace(/\s+/g, ' ')) && !/One thing mended/.test(c), 'what it changed, added', c);
    await h.shot('checked', y.page);
  });

  await step('one look made and looked at: it is summed up once, and what the look changed is said after it', async () => {
    const x = await board([TWO[0], TWO[1], TWO[3], { id: 'e_say', author: 'stardust', text: 'A dark one. - Words: white. - Ground: deep blue.', at }, LOOK, ...MEND], false);
    const c = (await x.$('.nx-card.open').innerText()).replace(/\s+/g, ' ');
    must(!/The night look/.test(c) && /A dark one\. • Words: white\. • Ground/.test(c) && /After the check: the link is white now/.test(c), 'both', c);
  });

  await step('made again after the look under the same description: the card says what the look changed, not the description twice', async () => {
    const what = 'A dark look for the teaser, with its words in white and room around them.';
    const x = await board([TWO[0], TWO[1], made('night', '.teaser.night { background: rgb(10, 20, 60); }', { note: what }), { id: 'e_say', author: 'stardust', text: 'A dark one.', at }, LOOK, made('night', '.teaser.night { background: rgb(12, 22, 64); }', { n: 2, note: what, replaces: ['p_night'] }), { id: 'e_say2', author: 'stardust', text: `The link was hard to read:\n\n- **the link** is white now. ${'The rest was right and stays as it was, from its heading down to its photo. '.repeat(4)}`, at }], false);
    const c = (await x.$('.nx-card.open').innerText()).replace(/\s+/g, ' ');
    must(/After the check: The link was hard to read: the link is white now\./.test(c) && !/After the check:[^]*…/.test(c.split('Worked')[0]) && c.split('A dark look for the teaser').length <= 2, 'what changed, once', c);
  });

  await step('the steps stand folded when the work is over; a warning is gold; the ask of a block\'s board names the block', async () => {
    const x = await board([...TWO.slice(0, -1), { id: 'e_say', author: 'stardust', text: 'Two looks. Not done: the photo.', at: new Date(Date.parse(at) + 9000).toISOString() }]);
    must((await x.$('.nx-card.open [data-k=fold][data-i=work]').getAttribute('aria-expanded')) === 'false' && !(await x.$('.nx-card.open .nx-work').count()), 'folded', await x.$('.nx-card.open .nx-log').innerText());
    const c = await x.$('.nx-card.open .nx-undone').evaluate((e) => [getComputedStyle(e.querySelector('svg')).color, getComputedStyle(e.querySelector('b')).color]);
    must(c.every((y) => y === 'rgb(231, 165, 45)' || y === 'rgb(148, 97, 0)'), 'gold', c);
    const grey = await x.$('.nx-ask textarea').getAttribute('placeholder');
    must(/Teaser/i.test(grey || ''), 'the block, in the ask', grey);
  });

  await step('both made again under their first descriptions: what the look changed is said once; a long description ends at a comma', async () => {
    const long = 'Steps in four columns joined by a line that runs across the whole of the block, every part of each of them shown at once, with phones keeping the list that goes down';
    const x = await board([TWO[0], plan('night', 'Night', long), TWO[2], TWO[3], TWO[4], TWO[5], LOOK, made('night', '.teaser.night { background: rgb(12, 22, 64); }', { n: 2, replaces: ['p_night'] }), made('dawn', '.teaser.dawn { background: rgb(250, 222, 202); }', { n: 2, replaces: ['p_dawn'] }), { id: 'e_say2', author: 'stardust', text: 'I fixed both looks. - **Edges:** nothing sticks out now.', at }]);
    const c = (await x.$('.nx-card.open').innerText()).replace(/\s+/g, ' ');
    must(c.split('nothing sticks out now').length === 2 && /After the check: I fixed both looks\. Edges: nothing/.test(c), 'once', c);
    must(/shown at once…$/.test((await text(x, '.nx-fr'))[0]), 'ends at a comma', await text(x, '.nx-fr'));
  });

  await step('a look shown on a phone: its sheet is as wide as its frame', async () => {
    const x = await board(TWO);
    await x.page.evaluate(() => window.__slBoard.select('look:teaser:night'));
    await x.page.locator('button[aria-label="Desktop view: choices"]').locator('visible=true').first().click();
    await x.page.locator('button[data-m=phone]').locator('visible=true').first().click();
    await x.page.waitForSelector('[data-id="look:teaser:night"] .sl-bd-phone iframe', { timeout: h.T(8) });
    await x.page.waitForTimeout(600);
    const w = await x.page.evaluate(() => { const n = document.querySelector('[data-id="look:teaser:night"]'); return [n, n.querySelector('.sl-bd-phone'), n.querySelector('.sl-bd-phone iframe')].map((e) => Math.round(e.getBoundingClientRect().width)); });
    must(Math.abs(w[0] - w[1]) < 2 && Math.abs(w[1] - w[2]) < 3, 'one width', w);
  });

  await step('a card\'s name ends before its buttons, in the narrowest panel', async () => {
    const x = await board(TWO);
    await x.page.evaluate(() => { const { state } = window.__stardustLive; state.threads.find((t) => t.id === 't_cd1').label = 'A teaser with a name that is quite long'; window.Stardust.use({ name: 'next-draw2', setup: (kit) => { kit.render(); return {}; } }); });
    for (const w of [1280, 1000]) {
      await x.page.setViewportSize({ width: w, height: 800 });
      await x.page.waitForTimeout(400);
      const r = await x.$('.nx-card.open .nx-ch').evaluate((e) => { const box = (n) => n.getBoundingClientRect(); const tag = e.querySelector('.nx-tag'); const kids = [...tag.querySelectorAll('b, .nx-w')].map((n) => box(n).right); const first = [...e.querySelectorAll('button')].filter((b) => !tag.contains(b)).map((b) => box(b).left); return { tag: Math.max(box(tag).right, ...kids), buttons: Math.min(...first), end: box(e).right, last: Math.max(...[...e.querySelectorAll('button')].map((b) => box(b).right)) }; });
      must(r.tag <= r.buttons + 1 && r.last <= r.end + 8, `clear at ${w}`, r);
    }
  });
};
