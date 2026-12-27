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
// Step 4f: more to tune. What the retired Edit panel offered, folded under the card's sliders: a row is a slider of the card from its first touch.
import { OPEN, hand, must, same } from '../next-hand.mjs';

const MORE = `${OPEN} .nx-mtn`;
export default async (h) => {
  const { up, step } = hand(h, '04f');
  const opened = async (x) => { if (!(await x.panel()).open) await x.$('.nx-bar [data-n=changes]').click(); };
  const fold = (x, i) => x.$(`${MORE} [data-i="${i}"]`).click();
  const row = (x, p) => x.$(`${MORE} .tnf[data-p="${p}"]`);
  const labels = (x) => x.page.evaluate(() => window.__slNext.tuners().map((r) => r.label));
  const lines = async (x) => (await x.card()).values;
  const start = async (q = '.hero h1', words = 'Larger, zz-ulook') => { const x = await up(); await x.at(q); await x.tell(words); await opened(x); return x; };
  // a press on a row's track, dragged along it and let go
  const track = async (x, p, from, to) => {
    await row(x, p).locator('.tns').scrollIntoViewIfNeeded();
    const b = await row(x, p).locator('.tns').boundingBox();
    const y = b.y + b.height / 2;
    await x.page.mouse.move(b.x + b.width * from, y);
    await x.page.mouse.down();
    await x.page.mouse.move(b.x + b.width * to, y, { steps: 6 });
    const during = await x.page.evaluate(() => window.__slNext.tuners().length);
    must(await row(x, p).count() === 1, 'the row stays under the hand', during);
    await x.page.mouse.up();
    await x.page.waitForTimeout(100);
  };

  await step('folded; eight groups, each folded; the rows at the page\'s values, not those the card has, only those that apply', async () => {
    const x = await start();
    must(same(await x.$(`${MORE} button`).allInnerTexts(), ['More to tune']), 'one line', await x.$(MORE).innerText());
    await fold(x, 'more');
    must(same(await x.$(`${MORE} button`).allInnerTexts(), ['More to tune', 'Layout', 'Size', 'Typography', 'Fill', 'Stroke', 'Corner radius', 'Effects', 'Visibility']) && await x.$(`${MORE} .tnf`).count() === 0, 'eight', await x.$(MORE).innerText());
    const all = await x.page.evaluate(() => window.__slNext.more());
    const of = (id) => all.find((g) => g.id === id).rows;
    must(same(of('type').map((r) => r.p), ['font-family', 'line-height', 'letter-spacing', 'text-align', 'text-transform', 'text-decoration-line']), 'not size, weight, colour: the card has them', of('type'));
    must(!of('layout').some((r) => /flex|align|gap|justify/.test(r.p)) && of('layout').find((r) => r.p === 'padding')?.n === 4, 'no rows of a flex part; four alike are one', of('layout'));
    must(of('layout').find((r) => r.p === 'margin-bottom')?.value === 16 && !of('layout').some((r) => r.p === 'margin'), 'four that differ are four', of('layout'));
    must(of('type').find((r) => r.p === 'line-height').value === 1.2 && of('size').find((r) => r.p === 'max-width').value === 'none', 'the page\'s values', [of('type'), of('size')]);
    await fold(x, 'more-type');
    must(await row(x, 'text-transform').locator('.nx-pick').inputValue() === 'none', 'as it is', null);
    await x.shot('open');
    must(!x.calls.some((c) => c.route === 'proposal/tune' && c.body.tuners.length > 3), 'looking stores nothing', x.calls.map((c) => c.route));
    await fold(x, 'more');
    must(await x.$(`${MORE} .tnf`).count() === 0, 'folded again', null);
  });

  await step('a track really moved: the page follows, one step, it stands among the sliders, one line on the card, kept', async () => {
    const x = await start();
    await fold(x, 'more');
    await fold(x, 'more-type');
    await track(x, 'letter-spacing', 0.25, 0.6);
    const got = parseFloat(await x.css('.hero h1', 'letter-spacing'));
    must(got > 3 && got < 8, 'the page', got);
    must((await labels(x)).at(-1) === 'Tracking' && await row(x, 'letter-spacing').count() === 0, 'among the sliders', await labels(x));
    must(same(await x.kinds(), ['change,hand', '']), 'one step', await x.line());
    must((await lines(x)).some((l) => l === `Tracking 0 → ${got} px`), 'one line', await lines(x));
    await x.shot('moved');
    await x.kept();
    const sent = x.calls.filter((c) => c.route === 'proposal/tune').at(-1).body;
    must(sent.tuners.length === 4 && sent.tuners.at(-1).by === 'card', 'kept with the card\'s own', sent.tuners);
    await x.again();
    must(parseFloat(await x.css('.hero h1', 'letter-spacing')) === got && (await labels(x)).length === 4, 'after a reload', await labels(x));
    await x.at('.hero h1');
    await x.slide('Tracking', 0);
    await x.undo();
    must(parseFloat(await x.css('.hero h1', 'letter-spacing')) === got, '⌘Z', await x.css('.hero h1', 'letter-spacing'));
  });

  await step('by the keyboard: the first key moves it, and the cursor goes with it', async () => {
    const x = await start();
    await fold(x, 'more');
    await fold(x, 'more-effects');
    await row(x, 'opacity').locator('.tns').focus();
    await x.page.keyboard.press('ArrowLeft');
    await x.page.waitForTimeout(100);
    await x.page.keyboard.press('ArrowLeft');
    await x.page.waitForTimeout(100);
    must(await x.css('.hero h1', 'opacity') === '0.9', 'twice', await x.css('.hero h1', 'opacity'));
    must(await x.shadow((root) => !!root.activeElement?.closest('.nx-tun .tnf[data-tk$="|opacity"]')), 'where the cursor is', null);
  });

  await step('a keyword: chosen in the card, one step, said by its name, measured on the page, kept and put back', async () => {
    const x = await start();
    await fold(x, 'more');
    await fold(x, 'more-type');
    await row(x, 'text-transform').locator('.nx-pick').selectOption('uppercase');
    await x.page.waitForTimeout(100);
    must(await x.css('.hero h1', 'text-transform') === 'uppercase' && (await lines(x)).includes('Case As typed → Capitals'), 'the page and the card', [await x.css('.hero h1', 'text-transform'), await lines(x)]);
    const own = x.$(`${OPEN} .nx-tun .tnf.choice`);
    must(await own.locator('.nx-was').innerText() === 'As typed →' && await own.locator('.nx-pick').inputValue() === 'uppercase', 'its row', await own.innerText());
    must(same(await x.kinds(), ['change,hand', '']), 'one step', await x.line());
    await x.kept();
    const kept = x.calls.filter((c) => c.route === 'proposal/tune').at(-1).body.tuners.at(-1);
    must(kept.kind === 'choice' && kept.from === 'none' && kept.value === 'uppercase', 'kept', kept);
    await x.again();
    must(await x.css('.hero h1', 'text-transform') === 'uppercase' && (await lines(x)).includes('Case As typed → Capitals'), 'after a reload', await lines(x));
    await x.at('.hero h1');
    await x.$(`${OPEN} .nx-tun .tnf.choice .nx-pick`).selectOption('capitalize');
    await x.$(`${OPEN} .nx-tun .tnf.choice .nx-pick`).focus();
    await x.undo();
    must(await x.css('.hero h1', 'text-transform') === 'uppercase' && /case, to Capitals/.test(await x.said()), '⌘Z, by its name', await x.said());
    // one the page does not take is said so, never shown as if it were there
    await x.page.addStyleTag({ content: '.hero h1{text-align:center!important}' });
    await x.page.evaluate(() => document.querySelector('.hero h1').style.setProperty('text-align', 'center', 'important'));
    await fold(x, 'more');
    if (!(await x.$(`${MORE} [data-i="more-type"]`).count())) await fold(x, 'more');
    if (!(await row(x, 'text-align').count())) await fold(x, 'more-type');
    await row(x, 'text-align').locator('.nx-pick').selectOption('right');
    await x.page.waitForTimeout(150);
    must(await x.css('.hero h1', 'text-align') === 'center' && await x.$(`${OPEN} .nx-tun .tnf.choice:has(label:has-text("Alignment")) .nx-was`).innerText() === 'not taking here' && !(await lines(x)).some((l) => /^Alignment/.test(l)), 'not taken', await lines(x));
  });

  await step('four sides as one: one gesture, one line, one step; hidden and shown again', async () => {
    const x = await start();
    await fold(x, 'more');
    await fold(x, 'more-layout');
    await track(x, 'padding', 0.02, 0.15);
    const four = await x.page.evaluate(() => { const c = getComputedStyle(document.querySelector('.hero h1')); return ['Top', 'Right', 'Bottom', 'Left'].map((s) => c[`padding${s}`]); });
    must(new Set(four).size === 1 && parseFloat(four[0]) > 10, 'all four', four);
    must((await lines(x)).includes(`Padding 0 → ${parseFloat(four[0])} px`) && same(await x.kinds(), ['change,hand', '']) && / Padding: by hand\.$/.test(await x.$(`${OPEN} .nx-note`).first().innerText()), 'one line, one step', [await lines(x), await x.line()]);
    await x.undo();
    must(await x.css('.hero h1', 'padding-top') === '0px' && /padding, to 0 px/.test(await x.said()), 'back in one', await x.said());
    await fold(x, 'more-seen');
    await row(x, 'display').last().locator('.nx-pick').selectOption({ label: 'Hidden' });
    await x.page.waitForTimeout(100);
    must(await x.css('.hero h1', 'display') === 'none' && (await lines(x)).includes('Visibility Shown → Hidden'), 'hidden', await lines(x));
    await x.undo();
    must(await x.css('.hero h1', 'display') === 'block', 'shown', await x.css('.hero h1', 'display'));
  });

  await step('a card with no slider: the first touch makes its set, kept as the hand\'s; a full set says so', async () => {
    const x = await start('.lead', 'In green, zz-ulate');
    must((await x.$(`${OPEN} .nx-tun`).isHidden()) && await x.$(MORE).isVisible(), 'no slider yet', null);
    await fold(x, 'more');
    await fold(x, 'more-fill');
    await row(x, 'background-color').locator('.tsw').fill('#ffeeaa');
    await x.page.waitForTimeout(150);
    must(await x.css('.lead', 'background-color') === 'rgb(255, 238, 170)' && (await labels(x)).join() === 'Background', 'a colour', [await x.css('.lead', 'background-color'), await labels(x)]);
    must((await lines(x)).some((l) => /^Background .* → #ffeeaa$/.test(l)), 'its line', await lines(x));
    await x.kept();
    await x.again();
    must(await x.css('.lead', 'background-color') === 'rgb(255, 238, 170)', 'kept', await x.css('.lead', 'background-color'));
    await x.at('.lead');
    await x.page.evaluate(() => { const S = window.__stardustLive.state; const e = S.threads.at(-1).entries.findLast((k) => k.tuners?.length); while (e.tuners.length < 24) e.tuners.push({ ...e.tuners[0], property: `border-${['top', 'right', 'bottom', 'left'][e.tuners.length % 4]}-color`, selector: `.lead:not(.n${e.tuners.length})`, value: e.tuners[0].from }); });
    await fold(x, 'more');
    must(/This card holds 24 sliders: ask in words for more\./.test(await x.$(MORE).innerText()) && !(await x.$(`${MORE} .tnf`).count()), 'full', await x.$(MORE).innerText());
  });

  await step('none while the card is compared, while it chooses, or on two parts', async () => {
    const x = await start();
    await x.$(`${OPEN} [data-k=cmp]`).click();
    await x.page.waitForFunction(() => !window.__slNext.travels());
    await x.page.waitForTimeout(100);
    must(await x.$(MORE).isHidden(), 'compared', null);
    await x.$(`${OPEN} [data-k=cmp]`).click();
    await x.page.waitForFunction(() => !window.__slNext.travels());
    must(await x.$(MORE).isVisible(), 'and back', null);
    await x.at('.lead');
    await x.$('.nx-ask [data-k=quick]').click();
    await x.until(() => window.__slNext.quick() === 'ready', 'ready');
    must(await x.$(MORE).isVisible(), 'under a quick set', null);
    await fold(x, 'more');
    await fold(x, 'more-radius');
    await track(x, 'border-radius', 0.02, 0.2);
    must((await threadsOf(x)).length === 2 && parseFloat(await x.css('.lead', 'border-top-left-radius')) > 10, 'and makes its comment', await threadsOf(x));
    await x.kept();
    must((await threadsOf(x)).every((t) => !t.draft), 'kept', await threadsOf(x));
  });
};
const threadsOf = (x) => x.page.evaluate(() => window.__stardustLive.state.threads.map((t) => ({ draft: !!t.draft, n: t.entries.length })));
