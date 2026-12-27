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
// Step 4, what its review found: what comes back with an undo, what a version opened may bring, words the server does not keep, and the smaller ones.
import { OPEN, hand, must, same } from '../next-hand.mjs';

const MORE = `${OPEN} .nx-mtn`;
export default async (h) => {
  const { up, step } = hand(h, '04g');
  const size = (x) => x.css('.hero h1', 'font-size');
  const undo = async (x, ms = 200) => { await x.undo(); await x.page.waitForTimeout(ms); };
  const redo = async (x, ms = 200) => { await x.redo(); await x.page.waitForTimeout(ms); };
  const fold = (x, i) => x.$(`${MORE} [data-i="${i}"]`).click();
  const row = (x, p) => x.$(`${MORE} .tnf[data-p="${p}"]`);
  const opened = async (x) => { if (!(await x.panel()).open) await x.$('.nx-bar [data-n=changes]').click(); };
  // as many sliders in the card's set as asked, none of them moved
  const fill = (x, n) => x.page.evaluate((k) => { const S = window.__stardustLive.state; const e = S.threads.find((t) => t.id === S.open).entries.findLast((y) => y.tuners?.length); while (e.tuners.length < k) e.tuners.push({ label: `Gap ${e.tuners.length}`, selector: `.card:nth-child(${e.tuners.length})`, property: 'gap', unit: 'px', min: 0, max: 9, step: 1, why: '', value: 0, from: 0 }); }, n);

  await step('a change that took another\'s place, taken back: only what was on comes on', async () => {
    const x = await up();
    await x.at('.hero h1');
    await x.tell('Larger, zz-usize');
    await x.page.route('**/api/reply', async (r) => { await new Promise((ok) => { setTimeout(ok, 900); }); await r.continue(); });
    await x.send('Small, zz-uswap');
    await x.page.waitForTimeout(300);
    await x.page.evaluate(() => document.querySelector('#stardust-host').shadowRoot.activeElement?.blur());
    await undo(x);
    must(await size(x) === '40px', 'the first is off while the second is made', await size(x));
    await x.idle();
    await x.until(() => getComputedStyle(document.querySelector('.hero h1')).fontSize === '30px', 'the answer');
    await undo(x);
    must(await size(x) === '40px', 'the one that was off stays off', await size(x));
    await redo(x);
    must(await size(x) === '30px', 'put back', await size(x));
  });

  await step('the same after a reload: what comes back can be taken back too', async () => {
    const x = await up();
    await x.at('.hero h1');
    await x.tell('Larger, zz-usize');
    await x.tell('Small, zz-uswap');
    await x.kept();
    await x.again();
    must(await size(x) === '30px', 'as it was left', await size(x));
    await undo(x);
    must(await size(x) === '48px', 'the first one again', await size(x));
    await undo(x);
    must(await size(x) === '40px', 'and that one goes too', { size: await size(x), said: await x.said() });
    await redo(x);
    await redo(x);
    must(await size(x) === '30px', 'both put back', await size(x));
  });

  await step('a version opened, then the page reset or the comment deleted: ⌘Z brings back nothing that is gone', async () => {
    const x = await up('/hand', { expose: 'applyView, resetPage, deleteThread' });
    await x.at('.hero h1');
    await x.tell('Larger, zz-usize');
    await x.do((n) => n.applyView(null));
    must(await size(x) === '40px' && (await x.kinds())[0] === 'change,version', 'the original', await x.line());
    await x.do((n) => n.deleteThread(window.__stardustLive.state.threads[0]));
    await x.kept();
    await undo(x, 500);
    must(await size(x) === '40px', 'deleted: it stays gone', await size(x));
    must((await x.line()).steps, 'the line can be read', null);
    await x.at('.hero h1');
    await x.tell('Larger, zz-usize');
    await x.do((n) => n.applyView(null));
    await x.do((n) => n.resetPage());
    await x.kept();
    must(same(await x.kinds(), ['', '']), 'an empty line', await x.line());
    await undo(x, 500);
    must(await size(x) === '40px', 'reset: it stays gone', await size(x));
  });

  await step('words over a text with a comment or a link that runs a script: kept, without that; what cannot be kept is said', async () => {
    const x = await up('/hand-odd');
    await x.type('.noted', 'New words here.');
    await x.kept();
    // only the last word is written over: the link stays, with no script in it
    await x.page.locator('.press').dblclick();
    await x.until(() => document.querySelector('.press').isContentEditable, 'the words can be typed');
    await x.page.keyboard.press('End');
    await x.page.keyboard.type(' Now');
    await x.page.keyboard.press('Enter');
    await x.kept();
    const see = () => x.page.evaluate(() => [document.querySelector('.noted').innerHTML, document.querySelector('.press').textContent, document.querySelector('.press').innerHTML.includes('javascript:')]);
    const now = await see();
    must(now[0] === 'New words here.' && now[1] === 'Press here or there. Now' && !now[2], 'on the page', now);
    await x.again();
    must(same(await see(), now), 'after a reload', await see());
    await x.page.route('**/api/proposal/tune', (r) => { const b = r.request().postDataJSON(); b.tuners.forEach((tn) => { if (tn.kind === 'text') tn.value = '<iframe></iframe>'; }); return r.continue({ postData: JSON.stringify(b) }); });
    await x.type('.noted', 'Not to be kept.');
    await x.until(() => /Not kept/.test(document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-card.open')?.innerText || ''), 'said on the card');
  });

  await step('an opening that is not taken back leaves the version and the page as they were', async () => {
    const x = await up('/hand', { expose: 'applyView, edited, saveVersion' });
    await x.at('.hero h1');
    await x.tell('Larger, zz-usize');
    await x.slide('Heading size', 52);
    await x.kept();
    const id = await x.do(async (n) => (await n.saveVersion()).id);
    await x.do((n) => n.applyView(null));
    await x.page.route('**/api/show', (r) => r.fulfill({ json: { error: 'no room' } }));
    await undo(x, 500);
    const at = await x.do((n, v) => { const S = window.__stardustLive.state; return [S.viewId, localStorage.getItem(Object.keys(localStorage).find((k) => k.startsWith('sl:view:')) || '') || '', n.edited(), v !== S.viewId]; }, id);
    must(await size(x) === '40px' && same(at, [null, '', false, true]), 'the original, not that version', [await size(x), at, id]);
  });

  await step('a gesture that ends where it began takes nothing from ⇧⌘Z', async () => {
    const x = await up();
    await x.at('.hero h1');
    await x.tell('Larger, zz-usize');
    await opened(x);
    await x.slide('Heading size', 60);
    await undo(x);
    const b = await x.row('Heading size').locator('label').boundingBox();
    await x.page.mouse.move(b.x + 10, b.y + b.height / 2);
    await x.page.mouse.down();
    await x.page.mouse.move(b.x + 40, b.y + b.height / 2, { steps: 4 });
    await x.page.mouse.move(b.x + 10, b.y + b.height / 2, { steps: 4 });
    await x.page.mouse.up();
    must(await size(x) === '48px', 'where it began', await size(x));
    await redo(x);
    must(await size(x) === '60px', 'put back', await size(x));
  });

  await step('four sides by the keyboard go together, press after press; a round corner is a share', async () => {
    const x = await up();
    await x.at('.hero h1');
    await x.tell('Larger, zz-ulook');
    await opened(x);
    await fold(x, 'more');
    await fold(x, 'more-layout');
    await row(x, 'padding').locator('.tns').focus();
    for (let i = 0; i < 5; i += 1) { await x.page.keyboard.press('ArrowRight'); await x.page.waitForTimeout(120); }
    must(await x.css('.hero h1', 'padding') === '5px', 'all four', await x.css('.hero h1', 'padding'));
    await x.page.waitForTimeout(1500);
    must((await x.kinds())[0] === 'change,hand', 'one step', await x.line());
    const y = await up('/hand-odd');
    await y.at('.round');
    await y.tell('A change, zz-uthin');
    await opened(y);
    await fold(y, 'more');
    await fold(y, 'more-radius');
    must(await row(y, 'border-radius').locator('.tnc').innerText() === '50%', 'as it is', await row(y, 'border-radius').innerText());
    await row(y, 'border-radius').locator('.tns').focus();
    await y.page.keyboard.press('ArrowLeft');
    must(await y.css('.round', 'border-radius') === '49%' && (await y.card()).values.some((v) => /Corners? .*50 → 49 ?%/i.test(v)), 'one less', [await y.css('.round', 'border-radius'), (await y.card()).values]);
  });

  await step('twenty-four sliders at most: four sides that do not fit are not offered; words get a set of their own', async () => {
    const x = await up();
    await x.at('.hero h1');
    await x.tell('Larger, zz-ulook');
    await opened(x);
    await fill(x, 22);
    await fold(x, 'more');
    await fold(x, 'more-layout');
    must(await row(x, 'padding').count() === 0 && /ask in words for/.test(await x.$(MORE).innerText()), 'said', await x.$(MORE).innerText());
    await fill(x, 24);
    await x.type('.hero h1', 'Words of mine');
    await x.kept();
    must(x.calls.filter((c) => c.route === 'proposal/tune').every((c) => c.body.tuners.length <= 24), 'no set over it', x.calls.filter((c) => c.route === 'proposal/tune').map((c) => c.body.tuners.length));
    await x.again();
    must(await x.text('.hero h1') === 'Words of mine', 'kept', await x.text('.hero h1'));
  });

  await step('a version opened while the hand\'s first keep is under way: it stays as opened after a reload', async () => {
    const x = await up('/hand', { expose: 'applyView' });
    await x.page.route('**/api/{threads,thread/add,proposal/tune,show}', async (r) => { if (r.request().method() === 'POST') await new Promise((ok) => { setTimeout(ok, 700); }); await r.continue(); });
    await x.type('.second .under', 'Words of my own.');
    await x.do((n) => { n.applyView(null); });
    await x.page.waitForTimeout(4500);
    must(/^Words that/.test(await x.text('.second .under')), 'the original', await x.text('.second .under'));
    await x.again();
    must(/^Words that/.test(await x.text('.second .under')), 'after a reload', await x.text('.second .under'));
  });

  await step('the window left in the middle of a drag, then ⌘Z: the drag has ended', async () => {
    const x = await up();
    await x.at('.hero h1');
    await x.tell('Larger, zz-usize');
    await opened(x);
    const b = await x.row('Heading size').locator('label').boundingBox();
    const y = b.y + b.height / 2;
    await x.page.mouse.move(b.x + 10, y);
    await x.page.mouse.down();
    await x.page.mouse.move(b.x + 30, y, { steps: 3 });
    await x.page.evaluate(() => window.dispatchEvent(new Event('blur')));
    await undo(x);
    const at = await size(x);
    await x.page.mouse.move(b.x + 60, y, { steps: 4 });
    await x.page.mouse.up();
    await x.page.waitForTimeout(150);
    must(at === '48px' && await size(x) === at && (await x.kinds())[0] === 'change', 'nothing more moved', [at, await size(x), await x.line()]);
  });
};
