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
// What is said is what is drawn: the page's changes stand in its frame on the board, a change asked of a part stays with it, what is out of line
// or cut off is measured, and what is still so after it was mended is said.
import { boardKit, must, sse, FIELD } from '../next-board.mjs';
import { EXT, extension } from '../next-ext.mjs';
import { PAGES_SPACE } from '../harness.mjs';

const at = new Date().toISOString();
export default async (h) => {
  const { step, up } = boardKit(h);
  // the page's own frame on its board
  const inFrame = (x, fn) => x.page.evaluate((f) => { const d = document.querySelector('.sl-bd-node[data-key="original"] iframe')?.contentDocument; return d ? new Function('d', `return (${f})(d)`)(d) : null; }, String(fn));
  const till = async (x, fn, words) => { let l; for (let i = 0; i < 100; i += 1) { l = await inFrame(x, fn); if (l === true) return; await x.page.waitForTimeout(150); } must(false, words, l); };

  await step('the page\'s frame shows its changes, of every kind; what a run reads is the page as it is saved, and its drafts say so', async () => {
    const ops = [
      { op: 'attr', target: 'main h2', set: { 'data-was': 'set' } },
      { op: 'style', css: 'main h2{letter-spacing:7px}' },
      { op: 'insert', parent: 'main h2', position: 'afterend', html: '<p class="t-new">Put in</p>' },
      { op: 'content', target: 'main h2', html: 'Other <em>words</em>' },
      { op: 'wrap', target: '.quote p', html: '<div class="t-wrap"></div>' },
      { op: 'move', target: '.quote', parent: 'main h2', position: 'beforebegin' }];
    const x = await up('/blocks?sl-variants', { space: PAGES_SPACE, data: async (y) => {
      y.world.threads.push({ id: 't_chg', kind: 'designer', selector: 'main h2', offset: { x: 0.5, y: 0.5 }, label: 'The title', createdAt: at, entries: [{ id: 'e_1', author: 'designer', text: 'Other words', at }, { id: 'e_2', author: 'stardust', text: 'Done.', at, proposal: { id: 'p_chg', ops, shown: true } }] }); } });
    await x.board();
    await till(x, (d) => { const e = d.querySelector('main h2'); return (e.textContent === 'Other words' && e.dataset.was === 'set' && d.defaultView.getComputedStyle(e).letterSpacing === '7px' && e.previousElementSibling?.querySelector('.t-wrap > p')?.textContent === 'A quote.' && e.nextElementSibling.className === 't-new') || e.parentElement.outerHTML; }, 'all of it in the frame');
    await h.shot('19a-changes', x.page);
    // read bare, at once, and drawn again after
    const was = await x.page.evaluate(() => window.__slNext.bare((d) => { const e = d.querySelector('main h2'); return { words: e.textContent, was: e.dataset.was || '', put: !!d.querySelector('.t-new, .t-wrap') || !d.querySelector('.quote-wrapper > .quote > p'), gap: d.defaultView.getComputedStyle(e).letterSpacing }; }));
    must(was.words !== 'Other words' && !was.was && !was.put && was.gap !== '7px', 'as it is saved', was);
    await till(x, (d) => d.querySelector('main h2').textContent === 'Other words' || d.querySelector('main h2').outerHTML, 'and back');
    must(await inFrame(x, (d) => d.querySelectorAll('.t-new').length) === 1, 'once', await inFrame(x, (d) => d.querySelectorAll('.t-new').length));
    // taken off the page, it leaves the frame
    await x.page.evaluate(() => window.__slNext.off('p_chg'));
    await till(x, (d) => (!d.querySelector('.t-new, .t-wrap') && d.querySelector('.quote-wrapper > .quote > p') && !d.querySelector('main h2').dataset.was && d.querySelector('main h2').textContent !== 'Other words') || d.querySelector('main h2').outerHTML, 'taken off');
  });

  await step('words of a new block that touch the side of the screen are said; with room of its own, or a coloured ground that runs across, nothing is', async () => {
    const x = await up('/demo');
    const of = (style) => x.page.evaluate((css) => { const d = document.createElement('div'); d.style.cssText = 'width:1000px;position:relative'; d.innerHTML = `<div style="${css}"><h2>Three loans side by side</h2><p>Words under it.</p></div>`; document.body.append(d); const l = window.__slAtSide(d, 'Loans'); d.remove(); return l; }, style);
    const bare = await of('padding:0');
    must(bare.length === 1 && /^Loans: its words touch the side of the screen \("Three loans side by side", 0px from the left\)/.test(bare[0]), 'said once', bare);
    must(!(await of('padding:0 40px;background:#eee')).length, 'room of its own', null);
  });

  await step('a question about a part keeps the part: "No, just these, here" goes there with both the words; anything else is the page\'s', async () => {
    const x = await up('/demo', { data: async (y) => { y.sent = []; await y.ctx.route('**/api/reply', (r) => { y.sent.push(r.request().postDataJSON()); return r.fulfill(sse({ type: 'done' })); }); } });
    const ask = async () => {
      await x.act({ output: 'variants', n: 3 });
      if (!(await x.$('.nx-bar [data-n=point].on').count())) await x.$('.nx-bar [data-n=point]').click();
      await x.page.locator('.hero h1').click();
      await x.$(FIELD).fill('This title takes too much room');
      await x.page.keyboard.press('Enter');
      await x.until(() => !!document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-q button'));
    };
    await ask();
    await x.act({ output: 'answer' });
    await x.$(FIELD).fill('No, just change this title, here on the page');
    await x.page.keyboard.press('Enter');
    for (let i = 0; i < 60 && !x.sent.length; i += 1) await x.page.waitForTimeout(150);
    const [s] = x.sent;
    must(s && /This title takes too much room\n+No, just change this title, here on the page/.test(s.text), 'both the words, to the part', x.sent.map((y) => y.text));
    const t = await x.page.evaluate((id) => window.__slNext.panel().cards.find((c) => c.id === id) || null, s.threadId);
    must(t && x.sent.length === 1, 'in the part\'s own card, once', [t, x.sent.length]);
  });

  await step('a brief\'s own address names its new page', async () => {
    const x = await up('/blocks');
    await x.$('.nx-ask input[type=file]').setInputFiles([{ name: 'brief.md', mimeType: 'text/markdown', buffer: Buffer.from('# Brief: a page for people who move\n\nPage: `/rooms/move-in`\nOwner: the shop.\n\n## Who it is for\nPeople.') }]);
    await x.until(() => window.__slNext.ask().files.length === 1 && !document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-ask .nx-ask-spin'));
    await x.act({ output: 'new-page' });
    await x.ask('Make a new page from this brief');
    await x.until(() => window.__slNext.ask().form === 'new-page');
    const path = () => x.$('.nx-ask .nx-ask-path input').inputValue();
    must(await path() === '/rooms/move-in', 'the brief\'s', await path());
    await x.$(FIELD).fill('Make a new page from this brief\nURL: https://www.example.com/rooms/moving.html?x=1');
    must(await path() === '/rooms/moving', 'the request\'s own comes first', await path());
    await x.$(FIELD).fill('Make a new page. The page: warm and short');
    must(await path() === '/rooms/move-in', 'a sentence is no address', await path());
  });

  await step('measured: a button past the edge of the screen; boxes that end a little apart; a tag not level with its words; a new block beside the page\'s own line', async () => {
    const x = await up('/blocks');
    const see = (body, W = 1000) => x.page.evaluate(async ([html, w]) => { const f = document.createElement('iframe'); f.style.cssText = `width:${w}px;height:700px`; document.body.append(f); const d = f.contentDocument; d.open(); d.write(`<!doctype html><style>*{box-sizing:border-box}body{margin:0;font:16px/24px Arial}ul{list-style:none;margin:0;padding:0}</style><main>${html}</main>`); d.close(); await new Promise((ok) => { setTimeout(ok, 60); });
      const m = d.querySelector('main'); const p = d.querySelector('.p') || m; const out = { cut: window.__slCut(m).map((c) => c.text), lined: window.__slLined(p, 'here'), edges: window.__slEdges(m, 'here', ['fresh']), tight: window.__slTight(m, 'here') }; f.remove(); return out; }, [body, W]);
    const bar = (css, more = '') => `<div style="position:fixed;bottom:0;left:0;right:0;display:flex;justify-content:center;${css}"><a href="#" style="flex:none;width:205px;height:48px">Book a call</a><a href="#" style="flex:none;width:230px;height:48px">Get an estimate</a>${more}</div>`;
    let r = await see(bar(''), 390);
    must(r.cut.length === 2 && /"Book a call" is cut off at the left edge of the screen, 2\dpx of it outside/.test(r.cut[0]), 'both ends', r.cut);
    r = await see(`${bar('flex-direction:column')}<div style="overflow:hidden">${bar('position:static')}</div><a href="#" style="position:absolute;left:-300px;width:200px;height:30px">Skip</a>`, 390);
    must(!r.cut.length, 'one that fits, one clipped, one kept outside', r.cut);
    const rows = (a, b, tag = '') => `<div class="p" style="width:900px"><ul style="width:${a}px">${'<li style="border-bottom:1px solid #000;height:40px">A thing</li>'.repeat(3)}</ul><div style="width:${b}px">${`<div style="border-bottom:1px solid #000;display:flex;gap:12px;padding:8px 0;${tag}"><span style="background:#ff0;height:28px;padding:2px 8px;line-height:24px">Day 1</span><p style="margin:0">You call</p></div>`.repeat(3)}</div></div>`;
    r = await see(rows(600, 626, 'align-items:center'));
    must(r.lined.length === 1 && /end 26px apart \(600 and 626px wide\)/.test(r.lined[0]), 'the right edges', r.lined);
    r = await see(`<div aria-hidden="true">${rows(600, 626, 'align-items:center').replace('<div style="width:626px', '<div style="display:contents;overflow:hidden"><div style="width:626px').replace(/<\/div>$/, '</div></div>')}</div>`);
    must(r.lined.length === 1, 'in a wrapper with no box, on a board', r.lined);
    r = await see(rows(600, 600, 'align-items:center'));
    must(!r.lined.length, 'in line', r.lined);
    r = await see(rows(600, 500, 'align-items:center'));
    must(!r.lined.length, 'far apart: meant', r.lined);
    r = await see(rows(600, 600).replace(/<p style="margin:0">/g, '<p style="margin:12px 0 0">'));
    must(r.lined.length === 1 && /3 tags stand \d+px above the middle of the words beside them \("You call"\)/.test(r.lined[0]), 'the tags', r.lined);
    r = await see('<div class="p" style="width:900px"><div style="display:flex;gap:12px"><span style="background:#ff0;height:28px;padding:2px 8px;line-height:24px">3</span><div><p style="margin:0">Pay</p><div style="height:0;overflow:hidden"><p style="margin:0">Folded away until its step is opened</p></div></div></div></div>');
    must(!r.lined.length, 'words folded away are not beside it', r.lined);
    const parts = (l) => [150, 150, 150].map((n) => `<div><h2 style="margin:0 0 0 ${n}px">A part</h2></div>`).join('') + `<div><div data-block-name="fresh" style="padding-left:${l}px"><h2 style="margin:0">Fresh</h2></div></div>`;
    r = await see(parts(125));
    must(/25px further right \(the column of the page's other headings: .*; this block's: /.test(r.edges[0]), 'how far, and how each gets its edge', r.edges);
    must(r.edges.length === 1 && /the heading "Fresh" of a new block begins at 125px, where the page's other headings begin at 150px/.test(r.edges[0]), 'beside the line', r.edges);
    must(!(await see(parts(150))).edges.length && !(await see(parts(420))).edges.length, 'on it, or far from it');
    // a bar fixed over the page does not hide that the last button stands against the footer
    r = await see(`<div style="padding-top:440px;height:500px"><a href="#" style="display:inline-block;margin-top:4px;height:48px">Last one</a></div></main><footer style="background:#123;height:200px"></footer><div style="position:fixed;left:0;right:0;top:490px;height:40px;background:#fff">Bar</div>`);
    must(r.tight.length === 1 && /"Last one" stands \d+px from the end of its part, where the footer begins/.test(r.tight[0]), 'against the footer', r.tight);
  });

  const mended = async (found, reviews) => {
    const thread = { id: 't_np1', kind: 'designer', selector: 'main', offset: { x: 0.5, y: 0 }, label: 'New page', title: 'New page /blocks/winter', createdAt: at, newPage: { path: '/blocks/winter' }, engine: { conv: 1, sub: 1, done: true, at }, entries: [{ id: 'e_np1', author: 'designer', text: 'A page about winter', at }, { id: 'e_np2', author: 'stardust', text: 'An opening.', at, newPage: { path: '/blocks/winter', title: 'Winter', description: '', html: '<body><main><div><h1>Winter</h1></div></main></body>', blocks: [], images: [] } }] };
    const x = await up('/blocks?sl-variants', { ...EXT, space: PAGES_SPACE, data: async (y) => {
      y.world.threads.push(thread);
      y.looks = 0;
      y.reviews = [];
      await extension(y, { see: () => { const why = found[Math.min(y.looks, found.length - 1)]; y.looks += 1; return { via: 'hidden frames', ms: 5, gate: { desktop: { 'new-page': { looks: [], blocks: [], shows: [], sections: [], why } }, phone: {} }, review: { pieces: [], measured: {}, pages: [{ slug: 'new-page', pictures: [{ part: 'the top', data: 'iVBORw0KGgo=' }] }] } }; } });
      await y.ctx.route('**/api/page/draft', (r) => r.fulfill({ json: { html: '<body><main><div><h1>Winter</h1></div></main></body>', title: 'Winter', path: '/blocks/winter', blocks: [], images: [] } }));
      await y.ctx.route('**/api/page/review', (r) => { y.reviews.push(r.request().postDataJSON().review.findings); return r.fulfill(sse({ type: 'result', entry: { id: `e_r${y.reviews.length}`, author: 'stardust', text: 'The button fits a phone now.', at } }, ...(reviews ? [{ type: 'revised', page: true }] : []))); });
    } });
    await x.board();
    x.said = [];
    await x.page.evaluate(() => window.__slNext.look('t_np1', (w) => (window.t_said ||= []).push(String(w).replace(/<[^>]+>/g, ''))));
    x.said = await x.page.evaluate(() => window.t_said);
    return x;
  };
  const CUT = 'section 1 on a phone: "Book a call" is cut off at the left edge of the screen, 24px of it outside';
  await step('a new page that was mended is measured again: once more when it is still so, and what stays is said, whatever the answer said', async () => {
    let x = await mended([[CUT], []], true);
    must(x.reviews.length === 1 && x.looks === 2 && !x.said.some((w) => /still not right/.test(w)), 'mended: measured again, no more', [x.reviews, x.looks, x.said]);
    x = await mended([[CUT]], true);
    must(x.reviews.length === 2 && x.looks === 3 && /still not right: (?:"|&quot;)Book a call(?:"|&quot;) is cut off at the left edge/.test(x.said.at(-1)), 'still there', [x.reviews, x.looks, x.said]);
    x = await mended([['section 1: words over the edge']], true);
    must(x.reviews.length === 1 && !x.said.some((w) => /still not right/.test(w)), 'a remark is made once', [x.reviews, x.said]);
  });
};
