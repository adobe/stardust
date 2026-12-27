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
// What the comparison of the built screens with the prototype's found (all 94 states), one step for each thing a person meets.
import { FIELD, OPEN, hand, must, same } from '../next-hand.mjs';
import { FIELD as ASK, boardKit } from '../next-board.mjs';
import { signalsKit } from '../next-signals.mjs';
import { DESIGN, FOUND, HOME, siteKit } from '../next-site.mjs';
import { PAGES_SPACE } from '../harness.mjs';

export default async (h) => {
  const { step, up } = hand(h, '12');
  const PAGE = '/pictures';
  const EXPOSE = { expose: 'S, NX, XR, reachLabel, setTheme' };
  const inside = (x, q) => x.shadow((root, s) => [...root.querySelectorAll(s)].map((e) => e.innerText.replace(/\s+/g, ' ').trim()), q);
  const over = async (x, q) => { const b = await x.page.locator(q).first().boundingBox(); await x.page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await x.page.waitForTimeout(120); };
  const picked = (x) => x.do((n) => { const p = n.S.pick; const e = p?.chain[p.idx]; return e ? e.id || e.className || e.localName : null; });

  await step('↑ takes the block the link is in, then its section, never the whole page; ↓ goes back; after a click and Escape the part under the pointer is taken again', async () => {
    const x = await up(PAGE, EXPOSE);
    await over(x, '.quick-links a');
    await x.page.keyboard.press('ArrowUp');
    must(/^quick-links/.test(await picked(x)), 'one step: its block', await picked(x));
    await x.page.keyboard.press('ArrowUp');
    await x.page.keyboard.press('ArrowUp');
    must(await picked(x) === 'section', 'then its section, and no further', await picked(x));
    await x.page.keyboard.press('ArrowDown');
    await x.page.keyboard.press('ArrowDown');
    must(await picked(x) === 'a', 'back to the link', await picked(x));
    await over(x, '#one');
    await x.page.keyboard.press('ArrowUp');
    await x.at('#one');
    must((await x.do((n) => n.XR.level?.kind)) === 'section', 'the click takes what is outlined', await x.do((n) => n.XR.level?.label));
    await x.page.keyboard.press('Escape');
    await x.at('#one');
    must((await x.do((n) => n.XR.level?.el?.id)) === 'one', 'then the heading itself', await x.do((n) => n.XR.level?.label));
  });

  await step('the panel opened with Changes while a part is chosen: the part stays, with the words for it', async () => {
    const x = await up(PAGE, EXPOSE);
    await x.at('#one');
    await x.$(FIELD).fill('Quieter');
    await x.$('.nx-bar [data-n=changes]').click();
    await x.page.waitForTimeout(200);
    must((await x.panel()).open && (await x.do((n) => [n.NX.ask.about, n.XR.level?.el?.id])).join() === 'part,one' && await x.$(FIELD).inputValue() === 'Quieter', 'still about it', [await x.do((n) => n.NX.ask.about), await x.$(FIELD).inputValue()]);
  });

  await step('two parts of one name are told apart by their first words: in the ask, on the page and before each value', async () => {
    const x = await up(PAGE, EXPOSE);
    await x.at('#one');
    await x.page.locator('#two').click({ modifiers: ['Shift'] });
    await x.page.waitForTimeout(200);
    const two = ['Heading “Explore our range”', 'Heading “Book it your way”'];
    must(same(await inside(x, '.nx-ask-labs .nx-ask-lab'), two), 'the labels', await inside(x, '.nx-ask-labs .nx-ask-lab'));
    await x.tell('zz-picboth');
    await x.page.waitForTimeout(500);
    must(same(await inside(x, '.pins .nx-tg .nx-tag b'), two), 'the tags', await inside(x, '.pins .nx-tg .nx-tag b'));
    await x.$(`${OPEN} .nx-vals`).click();
    const said = (await inside(x, `${OPEN} .nx-ans`))[0];
    must(said.includes(`${two[0]}: weight 300 → 700`) && said.includes(`${two[1]}: weight 300 → 500`), 'the values', said);
    await x.shot('two');
  });

  await step('no slider says an old value: one whose value a later change set is gone, the others stay', async () => {
    const x = await up(PAGE);
    await x.at('#one');
    await x.tell('zz-picone');
    must(await x.row('Colour').count() === 1 && await x.row('Size').count() === 1, 'its two sliders', await inside(x, `${OPEN} .nx-tun`));
    await x.tell('zz-picnext');
    await x.page.waitForTimeout(600);
    must(await x.css('#one', 'color') === 'rgb(60, 10, 70)' && !(await x.$(`${OPEN} .nx-tun .tnf:has(label:has-text("Colour"))`).count()) && await x.row('Size').count() === 1, 'the colour is the later one’s', await inside(x, `${OPEN} .nx-tun`));
  });

  await step('a colour taken back is said on the toolbar, and its disc stands past the words', async () => {
    const x = await up(PAGE);
    await x.at('#one');
    await x.tell('zz-picone');
    const words = await x.page.evaluate(() => { const r = document.createRange(); r.selectNodeContents(document.querySelector('#one')); return r.getBoundingClientRect().right; });
    const disc = (await x.page.evaluate(() => window.__slHandles())).find((g) => /swatch/.test(g.cls));
    must(disc && disc.x > words + 9, 'past the words', [disc, words]);
    await x.shot('disc');
    await x.tell('zz-picnext');
    await x.page.waitForTimeout(600);
    await x.undo();
    await x.page.waitForTimeout(200);
    const bar = await x.page.evaluate(() => window.__slNext.bar().words);
    must(/^↶ Taken back: .*colour, to #/.test(bar) && !(await x.toasts()).length, 'on the toolbar, no toast', [bar, await x.toasts()]);
    await x.shot('taken-back');
  });

  await step('no code names in what is said, how far with its pages; nothing to tune where nothing was changed; the first card says who finds the place', async () => {
    const x = await up(PAGE, EXPOSE);
    must(await x.do((n) => { n.NX.map = { whole: true }; n.NX.usedOn = { 'quick-links': 7 }; return n.reachLabel({ level: 'block', block: 'quick-links' }); }) === 'All Quick links · 7 pages', 'how far', await x.do((n) => n.reachLabel({ level: 'block', block: 'quick-links' })));
    await x.page.route('**/api/reply', (r) => r.abort());
    await x.at('#one');
    await x.send('zz-picone');
    await x.until(() => /did not go/.test(document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-card.open')?.innerText || ''), 'did not go');
    must(!/More to tune/.test((await inside(x, OPEN))[0]), 'nothing to tune', await inside(x, OPEN));
    await x.page.evaluate(() => { localStorage.removeItem('sl:first'); window.__slNext.first.show(); });
    must(/Say what you want in your own words: Stardust finds the place, shows it, and does it/.test((await inside(x, '.nx-first'))[0]), 'the first card', await inside(x, '.nx-first'));
  });

  await step('in light the number of a changed part can be read', async () => {
    const x = await up(PAGE, EXPOSE);
    await x.at('#one');
    await x.tell('zz-picone');
    await x.do((n) => n.setTheme('light'));
    await x.page.keyboard.press('Escape');
    await x.page.keyboard.press('Escape');
    await x.$('.pins .nx-pin').waitFor();
    const [ink, ground] = await x.shadow((root) => { const c = getComputedStyle(root.querySelector('.pins .nx-pin')); return [c.color, c.backgroundColor]; });
    must(ground === 'rgb(90, 114, 154)' && ink === 'rgb(255, 255, 255)', 'white on morning blue', [ink, ground]);
    await x.shot('light-number');
  });

  /* the page's board */
  const board = boardKit(h);
  await step('a page that is being made comes into view and is chosen, and so is the page it becomes', async () => {
    const x = await board.up('/blocks?sl-variants', { space: PAGES_SPACE });
    await x.act({ output: 'new-page' });
    await x.board();
    await x.open();
    const seen = (id) => x.page.evaluate((i) => { const r = [...document.querySelectorAll('.sl-bd-node')].find((e) => e.dataset.id === i)?.getBoundingClientRect(); const p = document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-panel').getBoundingClientRect(); return r ? [Math.round(r.left), Math.round(r.right), Math.round(p.left)] : null; }, id);
    const inView = (b) => b && b[0] >= 0 && b[1] <= b[2];
    await x.ask('A new page');
    await x.until(() => window.__slNext.ask().form === 'new-page');
    await x.$('.nx-ask .nx-ask-path input').fill('/blocks/winter');
    await x.$(ASK).fill('A page about winter');
    await x.$(ASK).press('Enter');
    const live = x.live('page/new');
    await live.up();
    const at = new Date().toISOString();
    const thread = { id: 't_np1', kind: 'designer', selector: 'main', offset: { x: 0.5, y: 0 }, label: 'New page', title: 'New page /blocks/winter', createdAt: at, newPage: { path: '/blocks/winter' }, engine: { conv: 1, sub: 1, at }, entries: [{ id: 'e_np1', author: 'designer', text: 'A page about winter', at }] };
    await live.say({ type: 'thread', thread }, { type: 'outline', bands: 3 });
    await x.until(() => window.__slNext.run('t_np1')?.live && !!window.__slNext.board().sel);
    await x.page.waitForTimeout(400);
    const { sel } = await x.nx('board');
    must(inView(await seen(sel)), 'while it is made', [sel, await seen(sel)]);
    const name = await x.frame(sel).locator('.name').innerText();
    must(name === 'winter', 'called by the end of its path', name);
    await h.shot('made-going', x.page);
    const entry = { id: 'e_np2', author: 'stardust', text: 'An opening and a second part.', at, newPage: { path: '/blocks/winter', title: 'Winter, at last', description: '', html: '<body><main><div><h1>Winter</h1><p>Its words.</p></div></main></body>', blocks: [], images: [] } };
    await live.say({ type: 'result', entry });
    x.world.threads.push({ ...thread, engine: { conv: 1, sub: 1, done: true, at }, entries: [...thread.entries, entry] });
    await live.end();
    await x.until(() => window.__slNext.run('t_np1') && !window.__slNext.run('t_np1').live && window.__slNext.board().sel === 'newpage:t_np1', null, 60);
    await x.page.waitForTimeout(400);
    must(inView(await seen('newpage:t_np1')), 'once it is there', await seen('newpage:t_np1'));
    await h.shot('made-done', x.page);
  });

  /* as it is used */
  const sig = await signalsKit(h);
  await step('what is suggested stands before the pie and the flow', async () => {
    const x = await sig.up();
    await x.d();
    await x.read();
    const y = await x.shadow((root) => ['.nx-sg-act', '[data-chart=pie]', '[data-chart=ruler]'].map((q) => root.querySelector(q)?.getBoundingClientRect().top ?? null));
    must(y.every((v) => v !== null) && y[0] < y[1] && y[0] < y[2], 'first', y);
    await h.shot('suggested', x.page);
  });

  /* the site */
  const site = siteKit(h);
  const SITE = `${HOME}?sl-system`;
  const RED = { name: 'Red', path: 'color.brand', css: '--brand', value: '#b3261e', role: '', from: 'tokens' };
  const WITH = { site: { design: { ...DESIGN, state: 'read', name: 'Harbour', tokens: 1 } }, foundation: { foundation: { ...FOUND, colours: [RED, FOUND.colours[1]], counts: { ...FOUND.counts, fromTokens: 1, fromCss: 8 } } } };
  const at = async (where, more = {}) => {
    const x = await site.up(null, { as: WITH, ...more });
    await x.ctx.route('**/api/ask/route', (r) => r.fulfill({ status: 404, json: { error: 'none' } }));
    x.nx = (what) => x.page.evaluate((w) => window.__slNext[w](), what);
    await x.visit(where);
    await x.until(() => window.__slNext.site() && !window.__slNext.site().reading);
    return x;
  };
  const grey = (x) => x.$(FIELD).getAttribute('placeholder');

  await step('on the site: at rest the ask says a frame can be picked, on the signals that it is about the site; the answer to a request is in sight', async () => {
    const x = await at(SITE, { height: 700 });
    await x.read();
    await x.drawn();
    must(!(await x.nx('panel')).open && await grey(x) === 'Ask Stardust, or pick a frame', 'at rest', await grey(x));
    await x.$('.nx-bar [data-n=used]').click();
    await x.until(() => window.__slNext.panel().open);
    must(await grey(x) === 'Ask about how this site is used…', 'on the signals', await grey(x));
    await x.$('.nx-bar [data-n=used]').click();
    await x.page.locator('[data-fd="colours:0"]').click();
    await x.$(FIELD).fill('A deeper red');
    await x.$(FIELD).press('Enter');
    await x.until(() => { const s = window.__slNext.system(); return s?.cards.length === 1 && s.cards.every((c) => !c.live && !c.looking); });
    await x.page.waitForTimeout(400);
    const b = await x.shadow((root) => { const c = root.querySelector('.nx-sys.open').getBoundingClientRect(); const l = root.querySelector('.nx-list').getBoundingClientRect(); return [c.top, c.bottom, l.top, l.bottom].map(Math.round); });
    must(b[0] >= b[2] - 1 && b[1] <= b[3] + 1, 'whole, over the ask', b);
    await h.shot('site-answer', x.page);
  });

  await step('a chosen design says it is chosen: its name is a tag, and stands in the address; what is rolled out is called what it is', async () => {
    const x = await at(`${SITE}&sl-root=redesign`, { drafts: ['Calmer', 'Bolder'] });
    await x.until(() => document.querySelectorAll('.sl-sys-design iframe').length === 3);
    await x.page.locator('.sl-sys-design .sl-bd-lbl .name', { hasText: 'Bolder' }).click();
    await x.until(() => document.querySelector('.sl-sys-design.sel .name')?.textContent === 'Bolder');
    const tag = await x.page.evaluate(() => { const t = document.querySelector('.sl-sys-design.sel .sl-nx-tag'); return t && getComputedStyle(t).backgroundColor; });
    must(tag === 'rgb(231, 165, 45)', 'its tag', tag);
    must(/Redesign Bolder$/.test((await x.page.locator('.nx-crumbs').innerText()).replace(/\s+/g, ' ').trim()), 'the address', await x.page.locator('.nx-crumbs').innerText());
    await h.shot('design-chosen', x.page);
    const y = await at(`${SITE}=ds_made01`, { drafts: ['Calmer'] });
    await y.until(() => window.__slNext.system().read === 'read');
    if (!(await y.nx('panel')).open) await y.page.locator('#stardust-host .nx-bar [data-n=changes]').click();
    await y.page.locator('#stardust-host .nx-site button', { hasText: 'Roll out to' }).first().click();
    await y.until(() => window.__slNext.system().roll.every((r) => r.state === 'draft'));
    const areas = (await y.areas()).join(' | ');
    must(/Page types in this design 3/.test(areas) && !/Migrated/.test(areas) && !/, migrated/.test(await y.page.evaluate(() => [...document.querySelectorAll('.sl-bd-lbl .name')].map((e) => e.textContent).join())), 'no word of ours', areas);
  });
};
