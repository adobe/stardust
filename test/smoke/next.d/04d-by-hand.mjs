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
// Step 4d: by hand. A slider of the card, a handle on the part, words typed in place, a picture dropped: each is a value of the part's card, said
// once from its first value to its last, with one sentence on what was by hand; nothing of it is lost by a refusal or a reload.
import { OPEN, hand, must, picture, same } from '../next-hand.mjs';

export default async (h) => {
  const { up, step } = hand(h, '04d');
  const size = (x) => x.css('.hero h1', 'font-size');
  const note = (x) => x.$(`${OPEN} .nx-note`).first().innerText();
  const lines = async (x) => (await x.card()).values;
  const opened = async (x) => { if (!(await x.panel()).open) await x.$('.nx-bar [data-n=changes]').click(); };

  await step('the rows: a label, a track, a value with where it started; the label dragged, a value typed, a step, a token: each one step', async () => {
    const x = await up();
    await x.at('.hero h1');
    await x.tell('Larger, zz-ulook');
    await opened(x);
    const row = x.row('Heading size');
    const see = () => row.evaluate((r) => ({ was: r.querySelector('.nx-was').textContent, value: r.querySelector('.ein').value, unit: r.querySelector('.tnu').textContent, token: r.querySelector('.nx-tkn').textContent, at: r.querySelector('.tns').value }));
    must(same(await see(), { was: '', value: '48', unit: 'px', token: '', at: '48' }), 'as it is', await see());
    const label = await row.locator('label').boundingBox();
    await x.pull({ x: label.x + 10, y: label.y + 8 }, 12, 0);
    must(await size(x) === '60px' && same(await see(), { was: '48 →', value: '60', unit: 'px', token: '', at: '60' }), 'the label dragged', [await size(x), await see()]);
    const b = await row.locator('.tns').boundingBox();
    await x.page.mouse.click(b.x + b.width * 0.8, b.y + b.height / 2);
    const slid = parseFloat(await size(x));
    must(slid > 70 && slid < 90, 'the track pressed', slid);
    await x.slide('Heading size', 52);
    await row.locator('.ein').press('ArrowUp');
    await x.page.keyboard.press('Enter');
    must(await size(x) === '53px', 'one up', await size(x));
    await row.hover();
    await row.locator('.etok').click();
    await x.$('.epop .row.more').click();
    await x.$('.epop .row:has-text("space-l")').click();
    must(await size(x) === '48px' && (await see()).token === 'space-l' && await row.locator('.ein').isHidden(), 'a token, by its name', await see());
    await row.locator('.nx-tkn').click();
    must(await row.locator('.ein').isVisible(), 'its name pressed: a field', null);
    await x.page.keyboard.press('Escape');
    must(same(await x.kinds(), ['change,hand,hand,hand,hand,hand', '']), 'a step each', await x.line());
    const colour = x.row('Heading colour');
    must(same(await colour.locator('.tsw').evaluate((e) => [getComputedStyle(e).width, getComputedStyle(e).backgroundColor]), ['12px', 'rgb(36, 48, 71)']) && await colour.locator('.ein').inputValue() === '#243047', 'a colour: a disc and its value', null);
    const t = await x.$(`${OPEN}`).innerText();
    must(!/Tuned by you|Edited on the page/.test(t), 'nothing of today\'s line', t);
    await x.shot('rows');
    must(same((await x.page.evaluate(() => window.__slNext.tuners())).map((r) => [r.label, r.kind, r.from, r.by]), [['Heading size', 'number', 48, 'card'], ['Weight', 'number', 400, null], ['Heading colour', 'color', '#243047', null]]), 'for a test', await x.page.evaluate(() => window.__slNext.tuners()));
  });

  await step('one line for a value, from its first to its last, however it moved; the sentence says what was by hand, and where', async () => {
    const x = await up();
    await x.at('.hero h1');
    await x.tell('Larger, zz-ulook');
    await opened(x);
    must(same(await lines(x), ['Size 40 → 48 px']) && await note(x) === 'Made the heading larger, nothing else.', 'the answer', [await lines(x), await note(x)]);
    await x.grab('font-size', 8, 0);
    must(same(await lines(x), ['Size 40 → 56 px']) && await note(x) === 'Made the heading larger, nothing else. Size: by hand.', 'one line', [await lines(x), await note(x)]);
    await x.grab('font-weight', 29, 0);
    must(await x.css('.hero h1', 'font-weight') === '600' && same(await lines(x), ['Size 40 → 56 px', 'Weight 400 → 600']) && /Size and weight: by hand\.$/.test(await note(x)), 'the weight by hundreds', [await x.css('.hero h1', 'font-weight'), await lines(x), await note(x)]);
    must(same(await x.page.evaluate(() => window.__slNext.tuners().map((r) => r.by)), ['page', 'page', null]), 'where the hand was', null);
    await x.kept();
    const sent = x.calls.filter((c) => c.route === 'proposal/tune').at(-1).body;
    must(sent.learn === true && sent.tuners.filter((r) => r.by === 'page').length === 2, 'told, with what it says of taste', sent.tuners);
    await x.at('.second h2');
    must((await x.panel()).cards[0].count === '1 request, 2 changes by hand', 'folded', (await x.panel()).cards);
    // an answer that says nothing of itself
    await x.tell('In red, zz-uquiet');
    await x.page.evaluate(() => { const e = window.__stardustLive.state.threads.at(-1).entries.at(-1); e.text = ''; e.proposal.note = ''; });
    await x.slide('Second size', 30);
    must(await note(x) === 'Size: moved by hand', 'in the card', await note(x));
    await x.grab('font-size', 4, 0);
    must(await note(x) === 'Size: moved by hand, on the page', 'on the page', await note(x));
    await x.kept();
    await x.again();
    must(/ Size: by hand\.$/.test(await note(x)) && same(await lines(x), ['Colour #243047 → #c80000', 'Size 26 → 34 px']), 'after a reload', [await note(x), await lines(x)]);
  });

  await step('the handles: one for the weight beside the size; in use it is amber with its value; it lights its row, and a row lights it; none while compared', async () => {
    const x = await up('/hand', { expose: 'tnhKind' });
    await x.at('.hero h1');
    await x.tell('Larger, zz-ulook');
    await opened(x);
    const at = await x.grip('font-weight');
    const big = await x.grip('font-size');
    must(at && big && Math.abs(at.y - big.y) < 1 && at.x - big.x === 48, 'side by side', [at, big]);
    await x.page.mouse.move(at.x, at.y);
    await x.page.mouse.down();
    await x.page.mouse.move(at.x + 14, at.y, { steps: 3 });
    const look = await x.shadow((root) => { const n = root.querySelector('.tnh .chip.wt'); const c = getComputedStyle(n); const p = n.querySelector('.pill'); return [c.backgroundColor, c.color, p.textContent, getComputedStyle(p).opacity]; });
    must(same(look.slice(0, 3), ['rgb(231, 165, 45)', 'rgb(18, 27, 46)', '500']), 'in use', look);
    await x.shot('handle');
    must(await x.row('Weight').evaluate((r) => r.classList.contains('hot')), 'its row is lit', null);
    await x.page.mouse.up();
    await x.row('Heading size').hover();
    must(await x.shadow((root) => [...root.querySelectorAll('.tnh .th.hot')].map((n) => n.dataset.tk).join()) === '.hero h1|font-size', 'a row lights its handle', null);
    await x.$(`${OPEN} [data-k=cmp]`).click();
    await x.page.waitForFunction(() => !window.__slNext.travels());
    await x.page.waitForTimeout(100);
    must(!(await x.page.evaluate(() => window.__slHandles().length)) && await x.$(`${OPEN} .nx-tun`).isHidden(), 'compared: neither', null);
    await x.$(`${OPEN} [data-k=cmp]`).click();
    await x.page.waitForFunction(() => !window.__slNext.travels());
    must(await x.$(`${OPEN} .nx-tun`).isVisible(), 'and back', null);
    const now = await h.open({ globals: { __SL_UI: 'now' } });
    await now.visit('/hand');
    must(await now.page.evaluate(() => window.__stardustLive.ui) === 'now', 'today\'s', null);
  });

  await step('words typed in place, no comment there: its card at once, one line from the first words to the last, kept as by hand', async () => {
    const x = await up();
    const was = 'A line of words under the heading.';
    await x.type('.lead', 'Words of mine.');
    await opened(x);
    let c = await x.card();
    must(/changed$/.test(c.tag) && /^1/.test(c.tag) && same(c.values, [`Words “${was}” → “Words of mine.”`]) && await note(x) === 'The words: typed on the page, by hand.', 'its card', [c, await note(x)]);
    must(await x.$(`${OPEN} .nx-tun`).isHidden() && !c.requests.length, 'no row for words, no request', c);
    await x.kept();
    const kept = await x.page.evaluate(async () => (await (await fetch(`${window.__stardustLive.api}/api/threads${location.search}`.replace(/\/api\/api/, '/api'))).json()).threads).catch(() => null);
    const e = (kept || await x.page.evaluate(() => window.__stardustLive.state.threads.map((t) => ({ entries: t.entries, draft: t.draft })))).flatMap((t) => t.entries);
    must(e.length === 1 && e[0].kind === 'hand' && /^pt/.test(e[0].proposal?.id) && e[0].tuners[0].by === 'page' && !e[0].local, 'one entry, of the hand', e);
    must(x.n('threads') === 1 && x.n('thread/add') === 1, 'one comment', x.calls.map((k) => k.route));
    await x.type('.lead', 'Words of mine, again.');
    must(same(await lines(x), [`Words “${was}” → “Words of mine, again.”`]), 'one line', await lines(x));
    await x.at('.lead');
    await x.tell('In green, zz-ulate');
    await x.type('.lead', 'The third.');
    c = await x.card();
    must(c.values.includes(`Words “${was}” → “The third.”`) && c.values.length === 2 && /The words: typed on the page, by hand\.$/.test(await note(x)), 'after a request too', c);
    await x.shot('words');
    await x.kept();
    await x.again();
    must(await x.text('.lead') === 'The third.' && (await x.card())?.values.length === 2, 'after a reload', await x.card());
    for (let i = 0; i < 2; i += 1) { await x.undo(); await x.page.waitForTimeout(150); }
    must(await x.text('.lead') === was && /words, to “A line of words/.test(await x.said()), 'the line names it as before', await x.said());
  });

  await step('words where the card\'s change is off: it stays off; the hand\'s own card, taken back whole, can be put back from the card', async () => {
    const x = await up();
    await x.at('.lead');
    await x.tell('In green, zz-ulate');
    await x.undo();
    await x.page.waitForTimeout(150);
    await x.type('.lead', 'Mine.');
    must(await x.css('.lead', 'color') === 'rgb(36, 48, 71)' && await x.text('.lead') === 'Mine.', 'still off', await x.css('.lead', 'color'));
    await x.kept();
    await x.again();
    must(await x.css('.lead', 'color') === 'rgb(36, 48, 71)' && await x.text('.lead') === 'Mine.', 'after a reload', await x.css('.lead', 'color'));
    await x.type('.second .under', 'Under, mine.');
    await opened(x);
    await x.$(`${OPEN} [data-k=undo]`).click();
    await x.page.waitForTimeout(150);
    must(/^Words that are not/.test(await x.text('.second .under')) && /Not on the page/.test(await x.$(OPEN).innerText()), 'taken back', await x.card());
    await x.$(`${OPEN} [data-k=redo]`).click();
    await x.page.waitForTimeout(150);
    must(await x.text('.second .under') === 'Under, mine.', 'put back', await x.text('.second .under'));
  });

  await step('two pictures dropped quickly: each has its own; the card shows how it was and how it is', async () => {
    const x = await up();
    await x.page.route('**/api/image', async (r) => { if (r.request().postDataJSON().data.length % 2 >= 0) await new Promise((ok) => { setTimeout(ok, x.n('image') === 1 ? 900 : 100); }); await r.continue(); });
    const [red, blue] = [await picture(h, 'red'), await picture(h, 'blue')];
    await x.drop('.photo.one', red);
    await x.page.waitForTimeout(60);
    must(await x.shadow((root) => /Placing the picture/.test(root.querySelector('.nx-panel').textContent) || !!root.querySelector('.nx-on .nx-spin')), 'said while it is placed', null);
    await x.drop('.photo.two', blue);
    await x.until(() => ['one', 'two'].every((c) => /\/api\/img\//.test(document.querySelector(`.photo.${c}`).src)), 'both pictures');
    const src = await x.page.evaluate(() => ['one', 'two'].map((c) => document.querySelector(`.photo.${c}`).src));
    must(src[0] !== src[1], 'its own each', src);
    const sent = x.calls.filter((c) => c.route === 'image').map((c) => c.body.hash);
    must(src[0].includes(sent[0]) && src[1].includes(sent[1]), 'the one dropped on it', [src, sent]);
    await x.at('.photo.two');
    await opened(x);
    const c = await x.card();
    await x.page.waitForTimeout(250);
    must(same(c.values, ['Picture replaced']) && await note(x) === 'Dropped on the page, by hand. Its size and its words are as they were.' && (await x.$(`${OPEN} .nx-pics img`).count()) === 2, 'its card', [c, await note(x)]);
    must((await x.panel()).cards.length === 2 && !(await x.toasts()).length, 'two cards, nothing in passing', [await x.panel(), await x.toasts()]);
    await x.shot('picture');
    await x.kept();
    await x.again();
    must(same(await x.page.evaluate(() => ['one', 'two'].map((k) => document.querySelector(`.photo.${k}`).src)), src), 'after a reload', null);
    must(await note(x) === 'Dropped on the page, by hand. Its words are as they were.', 'its size was not looked at in this load', await note(x));
    await x.undo();
    must(/^↶ Taken back: .*picture/.test(await x.said()), 'one step', await x.said());
    // (the first is as it was) one of other proportions, where the page gives the height to the picture: nothing is said of the size
    await x.page.evaluate(() => { document.querySelector('.photo.one').style.height = 'auto'; });
    await x.drop('.photo.one', red);
    await x.until(() => document.querySelector('.photo.one').naturalWidth === 1, 'another picture');
    await x.page.waitForTimeout(250);
    must(await note(x) === 'Dropped on the page, by hand. Its words are as they were.', 'another size', await note(x));
  });

  await step('a drop that cannot be taken says so where it fell; a script\'s drop is nobody\'s; an upload refused: a note there, or in its card with another try', async () => {
    const x = await up();
    const red = await picture(h, 'red');
    const said = () => x.$('.nx-hint').innerText();
    const b = await x.page.locator('.hero h1').boundingBox();
    await x.drag({ x: b.x + 40, y: b.y + 20 }, red);
    must(/Drop the image on a picture\./.test(await said()), 'not on a picture', await said());
    const at = await x.$('.nx-hint').boundingBox();
    must(Math.abs(at.x + at.width / 2 - (b.x + 40)) < 200 && Math.abs(at.y - b.y) < 140, 'at the place', [at, b]);
    await x.drop('.photo.one', `${process.cwd()}/package.json`).catch(() => {});
    const old = await x.page.evaluate(() => { const i = document.querySelector('.photo.one'); const d = new DataTransfer(); d.items.add(new File([new Uint8Array([137, 80, 78, 71])], 'a.png', { type: 'image/png' })); i.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: d })); return i.src; });
    await x.page.waitForTimeout(300);
    must(x.n('image') === 0 && await x.page.evaluate(() => document.querySelector('.photo.one').src) === old, 'a script\'s', x.calls.map((c) => c.route));
    await x.page.route('**/api/image', (r) => r.fulfill({ json: { error: 'no room for it' } }));
    await x.drop('.photo.one', red);
    await x.page.waitForTimeout(300);
    must(/no room for it/.test(await said()) && !(await x.panel()).cards.length && !(await x.line()).steps.length, 'a note, no card', [await said(), await x.panel()]);
    await x.at('.photo.two');
    await x.tell('Rounder, zz-uround');
    await opened(x);
    await x.drop('.photo.two', red);
    await x.page.waitForTimeout(300);
    must(/The picture was not placed\.[\s\S]*no room for it[\s\S]*as it was/.test(await x.$(OPEN).innerText()), 'in its card', await x.$(OPEN).innerText());
    await x.page.unroute('**/api/image');
    await x.$(`${OPEN} [data-k=again]`).click();
    await x.until(() => /\/api\/img\//.test(document.querySelector('.photo.two').src), 'another try');
    must(!/not placed/.test(await x.$(OPEN).innerText()), 'and no word of it left', await x.$(OPEN).innerText());
  });

  await step('refused, or left before the server had it: what the hand did stays, and is kept with the next press', async () => {
    const x = await up();
    await x.page.route('**/api/threads**', (r) => (r.request().method() === 'POST' ? r.fulfill({ json: { error: 'no room' } }) : r.continue()));
    await x.type('.lead', 'Not lost.');
    await opened(x);
    await x.until(() => /Not kept: no room/.test(document.querySelector('#sl-live-host, [data-sl-chrome]')?.shadowRoot?.textContent || window.__slNext.panel().cards.map((c) => c.grey || '').join()), 'said').catch(() => {});
    must(/Not kept: no room/.test(await x.$(OPEN).innerText()) && await x.text('.lead') === 'Not lost.', 'it stays', await x.$(OPEN).innerText());
    await x.page.unroute('**/api/threads**');
    await x.type('.lead', 'Not lost at all.');
    await x.kept();
    must(!/Not kept/.test(await x.$(OPEN).innerText()) && await x.page.evaluate(() => window.__stardustLive.state.threads.every((t) => !t.draft && t.entries.every((e) => !e.local))), 'kept with the next', await x.$(OPEN).innerText());
    // the page left while the server had not answered
    await x.page.route('**/api/threads**', async (r) => { if (r.request().method() !== 'POST') { await r.continue(); return; } await new Promise((ok) => { setTimeout(ok, 1500); }); await r.abort().catch(() => {}); });
    await x.type('.second .under', 'Typed and left.');
    await x.page.unroute('**/api/threads**');
    const n = x.calls.length;
    await x.again();
    await x.page.waitForTimeout(400);
    must(await x.text('.second .under') === 'Typed and left.', 'back on the page', await x.text('.second .under'));
    // (the page that is left may still send what it had: the new page's calls begin with who one is)
    const since = x.calls.slice(n);
    const first = since.findIndex((c) => /^(t|identify)$/.test(c.route));
    must(first >= 0 && !since.slice(first).some((c) => /thread|tune/.test(c.route)), 'a load alone writes nothing', since.map((c) => c.route));
    await x.page.mouse.click(700, 500);
    await x.kept();
    await x.again();
    must(await x.text('.second .under') === 'Typed and left.' && await x.page.evaluate(() => window.__stardustLive.state.threads.every((t) => !t.draft)), 'kept', await x.text('.second .under'));
    // in the middle of typing
    await x.page.locator('.second h2').dblclick();
    await x.page.keyboard.press('Meta+a');
    await x.page.keyboard.type('Half a thou');
    await x.again();
    must(await x.text('.second h2') === 'Half a thou', 'words not finished yet', await x.text('.second h2'));
  });
};
