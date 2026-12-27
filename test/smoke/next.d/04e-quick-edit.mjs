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
// Step 4e: the quick edit. The sliders of a part with no request: chosen by the server, at the page's own values, and nothing is stored until
// the hand moves one.
import { FIELD, OPEN, hand, must, same } from '../next-hand.mjs';

const ICON = '.nx-ask [data-k=quick]';
export default async (h) => {
  const { up, step } = hand(h, '04e');
  const quick = (x) => x.page.evaluate(() => window.__slNext.quick());
  const is = (x, what) => x.until((w) => window.__slNext.quick() === w, `it is ${what}`, what);
  const opened = async (x) => { if (!(await x.panel()).open) await x.$('.nx-bar [data-n=changes]').click(); };
  const wrote = (x) => x.calls.filter((c) => /^(\/)?(threads|thread\/add|proposal\/tune)$/.test(c.route)).map((c) => c.route);
  const words = (x) => x.$(OPEN).innerText();
  const threads = (x) => x.page.evaluate(() => window.__stardustLive.state.threads.map((t) => ({ draft: !!t.draft, entries: t.entries })));

  await step('the icon: at a part with no slider, at the start of the ask; nowhere else; a script\'s press is nobody\'s', async () => {
    const x = await up();
    must(await x.$(ICON).isHidden(), 'none above the toolbar', null);
    await x.at('.hero h1');
    must(await x.$(ICON).isVisible(), 'at a part', null);
    const at = await x.$(ICON).boundingBox();
    const plus = await x.$('.nx-ask [data-k=attach]').boundingBox();
    must(at.width === 30 && at.height === 30 && at.x < plus.x && await x.$(ICON).getAttribute('data-tip') === 'Quick edit', 'first, 30 by 30', [at, plus]);
    await x.$(ICON).hover();
    must(await x.$(ICON).evaluate((b) => /inset/.test(getComputedStyle(b).boxShadow)), 'lit under the pointer', null);
    await x.shot('icon');
    await x.$(ICON).evaluate((b) => b.click());
    await x.page.waitForTimeout(150);
    must(!x.n('tune/offer') && !(await threads(x)).length, 'a script\'s press', x.calls.map((c) => c.route));
    await x.page.locator('.second h2').click({ modifiers: ['Shift'] });
    must((await x.ask()).parts?.length !== 1 && await x.$(ICON).isHidden(), 'not for two', await x.ask());
    await x.page.keyboard.press('Escape');
    await x.at('.second h2');
    await x.tell('Coloured, zz-usecond');
    must(await x.$(ICON).isHidden(), 'nor where there are sliders', null);
  });

  await step('chosen: said while it is, nothing changed yet, nothing stored; the first gesture makes one comment with one entry of the hand', async () => {
    const x = await up();
    await opened(x);
    await x.at('.hero h1');
    await x.$(ICON).click();
    await is(x, 'choosing');
    let t = await words(x);
    must(/Choosing what to tune here…/.test(t) && !/Undo|Compare|Nothing is changed/.test(t), 'said', t);
    must(await x.$(`${OPEN} .nx-n`).count() === 0 && await x.$(`${OPEN} .nx-tag .nx-spin`).count() === 1 && await x.$('.nx-on.dash').count() === 1, 'no number, it turns, a dashed part', null);
    must(/^Or ask for a change to /.test(await x.$(FIELD).getAttribute('placeholder')) && await x.$('.nx-ask .nx-stop').isVisible() && await x.$(ICON).getAttribute('aria-pressed') === 'true', 'the ask', await x.ask());
    await x.shot('choosing');
    await is(x, 'ready');
    t = await words(x);
    must(/Nothing is changed yet\. Move a handle on the page or a slider here, or ask\./.test(t) && !/Undo|Compare|Redo|Choosing/.test(t) && await x.$(`${OPEN} .nx-n`).count() === 0, 'ready', t);
    must(same((await x.page.evaluate(() => window.__slNext.tuners())).map((r) => [r.label, r.value, r.from]), [['Size', 40, 40], ['Weight', 400, 400], ['Colour', '#243047', '#243047']]), 'at the page\'s values, one of them out of the range it came with', await x.page.evaluate(() => window.__slNext.tuners()));
    must((await x.page.evaluate(() => window.__slHandles().length)) >= 2, 'its handles', await x.page.evaluate(() => window.__slHandles().map((k) => k.tk)));
    must(await x.$(ICON).isHidden() && await x.$('.nx-ask .nx-stop').isHidden() && await x.css('.hero h1', 'font-size') === '40px', 'the ask again', null);
    const sent = x.calls.filter((c) => c.route === 'tune/offer');
    must(sent.length === 1 && /Forty is where/.test(sent[0].body.html) && /font-size/.test(sent[0].body.css) && sent[0].body.selector && sent[0].body.part && sent[0].body.reach.level === 'element', 'asked once, with the part', sent);
    must(!wrote(x).length, 'nothing stored', wrote(x));
    await x.page.mouse.move(700, 420);
    await x.shot('ready');
    await x.grab('font-size', -4, 0);
    must(await x.css('.hero h1', 'font-size') === '36px', 'the handle', await x.css('.hero h1', 'font-size'));
    t = await words(x);
    must(/^1/.test((await x.card()).tag) && same((await x.card()).values, ['Size 40 → 36 px']) && /By hand, on the page\./.test(t) && !/Nothing is changed/.test(t), 'its card', [await x.card(), t]);
    await x.kept();
    must(same(wrote(x), ['threads', 'thread/add', 'proposal/tune']), 'one comment, one entry, its set', wrote(x));
    await x.shot('handle');
    await x.slide('Weight', 500);
    await x.kept();
    must(/By hand\./.test(await words(x)) && !/on the page\./.test(await words(x)), 'in the card too', await words(x));
    const [one, ...more] = await threads(x);
    must(!more.length && !one.draft && one.entries.length === 1 && one.entries[0].kind === 'hand' && /^pt/.test(one.entries[0].proposal.id) && !one.entries[0].local && one.entries[0].tuners.length === 3, 'what is kept', one);
    must(same(await x.kinds(), ['hand,hand', '']), 'a step each', await x.line());
    await x.again();
    must(await x.css('.hero h1', 'font-size') === '36px' && await x.css('.hero h1', 'font-weight') === '500', 'after a reload', null);
    await x.tell('Larger, zz-ulook');
    t = await words(x);
    must(/Larger, zz-ulook/.test(t) && (await x.card()).requests.length === 1, 'then asked', t);
  });

  await step('left with nothing moved: no card, nothing stored; moved and taken back at once: the same', async () => {
    const x = await up();
    await opened(x);
    await x.at('.lead');
    await x.$(ICON).click();
    await is(x, 'ready');
    await x.at('.second h2');
    must(!(await threads(x)).length && !(await x.panel()).cards.length, 'another part', await threads(x));
    await x.$(ICON).click();
    await is(x, 'ready');
    await x.page.keyboard.press('Escape');
    await x.page.waitForTimeout(200);
    await x.page.keyboard.press('Escape');
    await x.page.waitForTimeout(200);
    must(!(await threads(x)).length, 'let go', await threads(x));
    // left while it chooses: the answer is nobody's
    await x.point();
    await x.at('.hero h1');
    await x.$(ICON).click();
    await is(x, 'choosing');
    await x.at('.lead');
    await x.page.waitForTimeout(1200);
    must(!(await threads(x)).length && await quick(x) === 'idle' && !wrote(x).length, 'nothing came', [await threads(x), wrote(x)]);
    // stopped and pressed again: the first one's answer is not the second's
    await x.at('.hero h1');
    await x.$(ICON).click();
    await is(x, 'choosing');
    await x.page.waitForTimeout(500);
    await x.$('.nx-ask .nx-stop').click();
    await x.$(ICON).click();
    await x.page.waitForTimeout(550);
    must(await quick(x) === 'choosing', 'still choosing', await quick(x));
    await is(x, 'ready');
  });

  await step('stopped: the part\'s ask again, the late answer is nobody\'s, what was typed stays; a request takes its place', async () => {
    const x = await up();
    await opened(x);
    await x.at('.hero h1');
    await x.$(FIELD).fill('Half a th');
    await x.$(ICON).click();
    await is(x, 'choosing');
    must(await x.$(FIELD).inputValue() === 'Half a th', 'typed before it', await x.$(FIELD).inputValue());
    await x.$('.nx-ask .nx-stop').click();
    await x.page.waitForTimeout(1200);
    must(await quick(x) === 'idle' && !(await x.$(`${OPEN} .tnf`).count()) && await x.$(FIELD).inputValue() === 'Half a th' && await x.$(ICON).isVisible(), 'stopped', [await quick(x), await x.$(FIELD).inputValue()]);
    await x.$(ICON).click();
    await is(x, 'choosing');
    await x.tell('Larger, zz-uagain');
    await x.page.waitForTimeout(900);
    const [one] = await threads(x);
    must(one.entries.every((e) => !e.quick && !e.local) && (await x.page.evaluate(() => window.__slNext.tuners())).length === 2, 'the request\'s own sliders', one);
    must(same(await x.kinds(), ['change', '']), 'one step', await x.line());
  });

  await step('nothing to tune, or an answer that did not come: the server\'s own sentence, and the ask stays', async () => {
    const x = await up();
    await opened(x);
    await x.at('.second .under');
    await x.$(ICON).click();
    await x.until(() => window.__slNext.quick() === 'idle', 'answered');
    must(/These words follow the page’s own\./.test(await words(x)) && !/Nothing is changed yet/.test(await words(x)) && await x.$(ICON).isVisible(), 'its sentence', await words(x));
    await x.page.route('**/api/tune/offer', (r) => r.fulfill({ json: { error: 'Which part of the page?' } }));
    await x.$(ICON).click();
    await x.page.waitForTimeout(400);
    must(/Which part of the page\?/.test(await words(x)) && !/follow the page/.test(await words(x)), 'refused', await words(x));
    await x.page.unroute('**/api/tune/offer');
    await x.page.route('**/api/tune/offer', (r) => r.fulfill({ json: { ok: true, tuners: [{ label: 'Size', selector: '.not-there', property: 'font-size', unit: 'px', min: 1, max: 9, step: 1, value: null, from: null }], tunote: '', from: 'code' } }));
    await x.$(ICON).click();
    await x.page.waitForTimeout(400);
    must(/Nothing here can be tuned by hand: ask for a change in words\./.test(await words(x)), 'none on the page', await words(x));
    must(!wrote(x).length, 'nothing stored', wrote(x));
  });

  await step('the first keep refused: said, the slider goes back, and ⇧⌘Z tries again', async () => {
    const x = await up();
    await opened(x);
    await x.at('.lead');
    await x.$(ICON).click();
    await is(x, 'ready');
    await x.page.route('**/api/threads**', (r) => (r.request().method() === 'POST' ? r.fulfill({ json: { error: 'no room' } }) : r.continue()));
    await x.slide('Size', 22);
    await x.until(() => getComputedStyle(document.querySelector('.lead')).fontSize === '16px', 'it goes back');
    must(/Not kept: no room/.test(await words(x)) && same(await x.kinds(), ['', 'hand']), 'said', [await words(x), await x.line()]);
    await x.page.waitForTimeout(400);
    must(x.n('threads') === 1, 'tried once', x.calls.map((c) => c.route));
    await x.page.unroute('**/api/threads**');
    await x.redo();
    await x.kept();
    must(await x.css('.lead', 'font-size') === '22px' && !/Not kept/.test(await words(x)) && !(await threads(x))[0].draft, 'kept now', [await words(x), await threads(x)]);
    await x.again();
    must(await x.css('.lead', 'font-size') === '22px', 'after a reload', await x.css('.lead', 'font-size'));
  });

  await step('the switch off: today\'s interface has no quick edit', async () => {
    const x = await h.open({ globals: { __SL_UI: 'now' } });
    await x.visit('/hand');
    must(await x.$(ICON).count() === 0 && await x.page.evaluate(() => !window.__slNext), 'none', null);
  });
};
