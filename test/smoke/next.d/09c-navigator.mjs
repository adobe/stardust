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
// Step 9, the navigator and a block in place: the same lists on every board, opened and shut by the person only; a block's board put over
// the page or over the board that is up, with no load; "Details" in the panel; a request for a block or for the design system sent from a page.
import { BLOCKS, FIELD, FOUND, HOME, PAGES, TYPES, must, same, siteKit } from '../next-site.mjs';

const ROPE = '/harbour/goods/rope';
// 120 pages, as the server gives them: fifty at a time, found by their words; those past the hundredth were not read
const LIST = [{ path: HOME, title: 'Harbour Goods', read: true }, { path: ROPE, title: 'Rope', read: true }, ...Array.from({ length: 118 }, (_, i) => ({ path: `/harbour/log/day-${i + 3}`, title: i === 110 ? 'The lantern room' : `Day ${i + 3}`, read: i + 3 <= 100 }))];
const listed = ({ q = '', from = 0 }) => {
  const rows = q ? LIST.filter((p) => `${p.path} ${p.title}`.toLowerCase().includes(q.toLowerCase())) : LIST;
  return { json: { pages: rows.slice(from, from + 50), total: rows.length, complete: true, mapped: true } };
};
const MADE = { unsaved: [{ kind: 'part', page: '/harbour/goods/lamps', what: 'Shorter words', at: '2026-12-20T09:00:00.000Z' }], saved: [], partial: false };
const AS = { 'site/pages': listed, 'site/progress': { json: MADE }, 'design/blocks': { json: { site: 'made/up', blocks: BLOCKS } } };

export default async (h) => {
  const { T } = h;
  const kit = siteKit(h);
  const { step } = kit;
  const up = async (where, { as = {}, ...more } = {}) => {
    const x = await kit.up(null, { as: { ...AS, ...as }, ...more });
    x.act = (act) => x.ctx.route('**/api/ask/route', (r) => { x.routed = (x.routed || 0) + 1; return r.fulfill({ json: { act: { ...act, text: r.request().postDataJSON().text } } }); });
    x.lists = () => x.page.evaluate(() => window.__slNext.nav());
    x.of = async (group) => (await x.lists()).rows.filter((r) => r.group === group && r.label).map((r) => [r.label, r.count].filter(Boolean).join(' · '));
    x.count = async (group) => (await x.lists()).rows.find((r) => r.group === group && !r.label)?.count;
    x.row = (kind, words) => x.page.locator(`.nx-nav [data-n="${kind}"]`, { hasText: words }).first();
    x.whole = () => x.until(() => { const n = window.__slNext.nav(); return n.rows.some((r) => r.group === 'Page types' && r.label) && n.rows.some((r) => r.group === 'Foundations' && r.label) && !n.reading; });
    x.block = (name) => x.until((n) => new URLSearchParams(location.search).get('sl-component') === n && !!document.querySelector(`.sl-bd-node[data-id="block:${n}"] [data-block-name="${n}"]`) && !window.__slNext.moving(), name);
    x.began = () => x.work.filter((w) => !['define/actions', 'ask/route', 'design/draft/board', 'design/draft/coverage', 'design/draft/pages', 'design/draft/says', 'design/draft/removed'].includes(w)); // (what a board reads, and which way a request goes)
    x.sent = async (n) => { for (let i = 0; i < 60 && x.replies() < n; i += 1) await x.page.waitForTimeout(50); return x.replies(); };
    x.replies = () => x.work.filter((w) => w === 'reply').length;
    x.mark = () => x.page.evaluate(() => { window.t_mark = 1; });
    x.marked = () => x.page.evaluate(() => window.t_mark === 1);
    x.text = (q) => x.page.locator(q).innerText().then((t) => t.replace(/\s+/g, ' ').trim());
    if (where) await x.visit(where);
    return x;
  };

  await step('the navigator: the same lists on a page\'s board, a block\'s and the site\'s; counts the server gave; shut and opened by the person only', async () => {
    const x = await up(HOME);
    await x.is('full');
    must((await x.lists()) === null, 'none at full size', await x.lists());
    await x.page.keyboard.press('b');
    await x.is('board');
    must((await x.lists()).open === false && !x.s.of('site/pages').length, 'shut until it is opened, and nothing read for it', [await x.lists(), x.s.routes()]);
    await x.page.locator('.sl-cv-navtg:not(.sl-cv-proptg)').click();
    must(same((await x.of('On this page')).map((w) => w.split(' · ')[0]), ['Cards', 'Hero', 'Quote']), 'the page\'s own blocks at once', await x.lists());
    await x.whole();
    const groups = ['Page types', 'Foundations'];
    const all = async () => Object.fromEntries(await Promise.all(groups.map(async (g) => [g, [await x.count(g), ...(await x.of(g))]])));
    const page = await all();
    must(same(await x.of('On this page'), ['Cards · 1 page', 'Hero · 2 pages', 'Quote · 1 page']), 'on this page', await x.of('On this page'));
    must(same(page.Foundations, ['', 'Colour · 3', 'Type · 5', 'Space · 3', 'Corners · 1', 'Buttons · 1']) || page.Foundations.includes('Colour · 3'), 'colours and type', page);
    must(same([await x.count('Blocks'), ...(await x.of('Blocks'))], ['4', 'Banner · on no page']), 'the blocks: those of the page are said once', await x.lists());
    // the areas, in their order; the page's own blocks and the others are one of them
    const heads = () => x.page.$$eval('.nx-nav .nx-nl :is(.nx-nt,.nx-ns)', (l) => l.map((e) => e.querySelector('span')?.textContent || e.textContent));
    must(same((await heads()).slice(0, 6), ['On this board', 'Blocks', 'On this page', 'Not on this page', 'Page types', 'Foundations']), 'the areas', await heads());
    must(same(page['Page types'], ['3', 'Home · 1 page', 'Goods · 2 pages', 'Help · 1 page']), 'the page types', page['Page types']);
    must(!(await x.lists()).rows.some((r) => r.group === 'Pages') && !x.s.of('site/pages').length, 'a site\'s pages are not listed until one is looked for', await x.lists());
    must(await x.page.locator('.nx-nav [data-n="block"].dim').allInnerTexts().then((l) => l.length === 1 && /Banner/.test(l[0])), 'a block on no page is grey', null);
    await x.page.waitForTimeout(350);
    await h.shot('page', x.page);
    // the site's board: the same, without the page's own blocks
    await x.mark();
    await x.page.locator('.sl-cv-bar [data-nx-site]').click();
    await x.is('site');
    await x.read();
    await x.whole();
    must((await x.lists()).open, 'open as it was left', null);
    const site = await all();
    const plain = (l) => JSON.stringify(l).replace(/ · (this page|you came from here)/g, '');
    must(groups.every((g) => plain(site[g]) === plain(page[g])), 'the same on the site', { site, page });
    must(same([await x.count('Blocks'), ...(await x.of('Blocks'))], ['4', 'Hero · 2 pages', 'Cards · 1 page', 'Quote · 1 page', 'Banner · on no page']) && same((await heads()).slice(0, 3), ['Blocks', 'Page types', 'Foundations']), 'every block in one list there', await x.lists());
    must(!(await x.of('On this page')).length && (await x.page.locator('.nx-nav').count()) === 1, 'no list of the page\'s own there', null);
    await x.page.waitForTimeout(350);
    await h.shot('site', x.page);
    // a block's board
    await x.row('block', 'Quote').click();
    await x.block('quote');
    await x.whole();
    const block = await all();
    must(groups.every((g) => plain(block[g]) === plain(page[g])) && same(await x.of('On this page'), ['Cards · 1 page', 'Hero · 2 pages', 'Quote · 1 page']), 'the same on a block\'s board', { block, page });
    must((await x.lists()).lit === 'Quote' && await x.marked(), 'the block on the board is lit', await x.lists());
    await x.page.waitForTimeout(350);
    await h.shot('block', x.page);
    // shut by its button, opened by the key; as it was left on the next board, and after a load
    await x.page.locator('.sl-cv-navtg:not(.sl-cv-proptg)').click();
    must(!(await x.lists()).open, 'shut by its button', null);
    await x.page.goBack();
    await x.is('site');
    must(!(await x.lists()).open, 'shut on the site too', null);
    await x.page.keyboard.press('ControlOrMeta+\\');
    must((await x.lists()).open, 'opened by the key', null);
    await x.page.goBack();
    await x.is('board');
    await x.visit(`${HOME}?sl-variants`);
    await x.is('board');
    await x.until(() => window.__slNext.nav().open && window.__slNext.nav().rows.length);
    must(!x.began().length, 'nothing started or written', x.began());
  });

  await step('the field: every list narrowed, a page past the first hundred found and marked "not read", a colour; the keyboard', async () => {
    const x = await up(`${HOME}?sl-variants`);
    await x.is('board');
    await x.nav();
    await x.whole();
    const field = x.page.locator('.nx-nf input');
    await field.fill('lantern');
    await x.until(() => window.__slNext.nav().rows.some((r) => r.label === 'The lantern room'));
    must(same(await x.of('Pages'), ['The lantern room · not read']) && !(await x.of('Blocks')).length && x.s.of('site/pages').filter((a) => a.q).length === 1, 'one page', await x.lists());
    await field.fill('day');
    await x.until(() => window.__slNext.nav().rows.some((r) => r.label === 'Day 3'));
    must((await x.of('Pages')).length === 50 && /50 of the 118 found/.test(await x.text('.nx-nav [data-g="pages"]')), 'more than it lists: said', await x.text('.nx-nav [data-g="pages"] p'));
    await field.fill('#B326');
    await x.until(() => window.__slNext.nav().rows.some((r) => r.label === '#b3261e'));
    must(same((await x.lists()).rows.filter((r) => r.label).map((r) => r.label), ['#b3261e']), 'a colour', await x.lists());
    await field.fill('nothing like it');
    await x.until(() => /Nothing of that name/.test(document.querySelector('.nx-nl').innerText));
    await field.press('Escape');
    must(await field.inputValue() === '' && (await x.of('Blocks')).length === 1 && (await x.of('On this page')).length === 3, 'Escape clears it', await field.inputValue());
    // the keys typed here are not the board's; arrows go into the lists, Enter opens
    await x.page.evaluate(() => { window.t_keys = 0; document.addEventListener('keydown', () => { window.t_keys += 1; }); window.__slBoard.select('page:/harbour'); });
    await field.press('b');
    await field.press('Escape');
    must((await x.where()).view === 'board' && await field.inputValue() === '' && await x.page.evaluate(() => window.t_keys === 0 && window.__slBoard.state.sel === 'page:/harbour'), 'neither the board nor the site hears them', await x.page.evaluate(() => [window.t_keys, window.__slBoard.state.sel]));
    await field.fill('quote');
    await field.press('ArrowDown');
    await x.page.keyboard.press('Enter');
    await x.block('quote');
    must(await field.inputValue() === 'quote', 'the words stay', await field.inputValue());
  });

  await step('a page of the list: its board, by a load; this one, in place; an address that is not the site\'s own is never listed', async () => {
    const x = await up(`${HOME}?sl-system`, { as: { 'site/pages': (b) => { const r = listed(b); if (b.q) r.json.pages.splice(1, 0, { path: '//elsewhere.example/a', title: 'Elsewhere', read: true }, { path: 'javascript:alert(1)', title: 'Script', read: true }, { path: '.elsewhere.example', title: 'Hidden', read: true }, { path: '\\\\elsewhere.example', title: 'Hidden too', read: true }); return r; } } });
    await x.is('site');
    await x.nav();
    await x.whole();
    const find = async (words) => { await x.page.locator('.nx-nf input').fill(words); await x.until((w) => window.__slNext.nav().rows.some((r) => r.group === 'Pages' && r.label.startsWith(w)), words); };
    await find('Harbour Goods');
    must(!/Elsewhere|Script|Hidden/.test((await x.of('Pages')).join()), 'only this site\'s', await x.of('Pages'));
    await x.mark();
    await x.row('page', 'Harbour').click();
    await x.is('board');
    must(await x.marked() && /[?&]sl-variants/.test(x.page.url()), 'this one in place', x.page.url());
    await find('Rope');
    await Promise.all([x.page.waitForURL(new RegExp(`${ROPE}\\?sl-variants`)), x.row('page', 'Rope').click()]);
    must(!(await x.marked()), 'another one by a load', null);
  });

  await step('what could not be read says so, in its own list, and is never "none" or a number; read again when asked', async () => {
    let down = true;
    const no = { status: 503, json: { error: 'Not now.' } };
    const x = await up(null, { as: { 'design/site': () => (down ? no : null), 'site/pages': (b) => (down ? no : listed(b)), 'site/progress': () => (down ? no : { json: MADE }), 'design/foundation': () => (down ? no : null) } });
    await x.visit(`${HOME}?sl-component=quote`);
    await x.is('board');
    await x.nav();
    await x.until(() => !window.__slNext.nav().reading && /could not be read/.test(document.querySelector('.nx-nl').innerText));
    const said = (await x.text('.nx-nl'));
    must(/The site’s lists could not be read\. Try again/.test(said) && /Foundations They could not be read/.test(said), 'said', said);
    must(await x.page.locator('.sl-cv-bar .nx-wip').evaluate((b) => /could not be read/.test(b.title) && !b.querySelector('i')), 'in progress: never 0', null);
    must(same(await x.of('On this page'), ['Cards', 'Hero', 'Quote']), 'what is known stands', await x.lists());
    await x.page.waitForTimeout(350);
    await h.shot('failed', x.page);
    down = false;
    await x.page.locator('.nx-nav [data-n="again"]').click();
    await x.whole();
    must(!/could not/.test(await x.text('.nx-nl')), 'read', await x.text('.nx-nl'));
    // the search alone fails
    down = true;
    await x.page.locator('.nx-nf input').fill('lantern');
    await x.until(() => /pages could not be read/.test(document.querySelector('.nx-nl').innerText));
    must(!/Nothing of that name/.test(await x.text('.nx-nl')), 'not "nothing"', await x.text('.nx-nl'));
  });

  await step('a number that is not the whole says of how many pages; "30 or more" at the cap', async () => {
    const many = Array.from({ length: 30 }, (_, i) => `/harbour/log/day-${i}`);
    const x = await up(`${HOME}?sl-variants`, { as: { site: { pages: { ...PAGES, read: 100, known: 300, whole: false, complete: false }, blocks: [{ ...BLOCKS[0], where: many }, ...BLOCKS.slice(1)] }, 'site/pages': (b) => { const r = listed(b); r.json.complete = false; return r; } } });
    await x.is('board');
    await x.nav();
    await x.whole();
    must((await x.of('On this page')).includes('Hero · 30 or more'), 'at the cap', await x.lists());
    must(/Blocks 4 On the 100 pages read/.test(await x.text('.nx-nav [data-g="here"]')) && /Page types 3 On the 100 pages read/.test(await x.text('.nx-nav [data-g="types"]')), 'of how many', await x.text('.nx-nl'));
  });

  await step('a block, in place: from the navigator, another one, Back; ⌘-click puts one under it; a new one; a link\'s other clicks are the browser\'s', async () => {
    const x = await up(`${HOME}?sl-variants`);
    await x.is('board');
    await x.nav();
    await x.whole();
    await x.mark();
    await x.page.locator('.nx-nav [data-g="here"] a', { hasText: 'Cards' }).click();
    await x.block('cards');
    must((await x.lists()).lit === 'Cards' && same((await x.where()).crumbs.map((c) => c.name), ['Harbour Goods', 'Blocks', 'Cards']), 'on its board', await x.where());
    await x.page.locator('.nx-nav [data-g="here"] a', { hasText: 'Quote' }).click();
    await x.block('quote');
    await x.page.goBack();
    await x.block('cards');
    must((await x.lists()).lit === 'Cards', 'lit after Back', await x.lists());
    // under the one shown
    const cells = () => x.page.$$eval('.sl-bd-node[data-id^="block:"] [data-block-name]', (l) => l.map((e) => e.dataset.blockName));
    await x.page.locator('.nx-nav [data-g="here"] a', { hasText: 'Quote' }).click({ modifiers: ['ControlOrMeta'] });
    await x.until(() => document.querySelectorAll('.sl-bd-node[data-id^="block:"] [data-block-name]').length === 2);
    must(same(await cells(), ['cards', 'quote']) && x.ctx.pages().length === 1, 'assembled', await cells());
    await x.page.locator('.nx-nav [data-g="here"] a', { hasText: 'Cards' }).click();
    await x.until(() => document.querySelectorAll('.sl-bd-node[data-id^="block:"] [data-block-name]').length === 1);
    must(same(await cells(), ['cards']), 'one again', await cells());
    // a new one
    await x.page.locator('.nx-nav [data-n="new"]').click();
    await x.until(() => new URLSearchParams(location.search).has('sl-new-block') && document.getElementById('sl-cv-new'));
    await x.page.goBack();
    await x.block('cards');
    while (await x.page.evaluate(() => /sl-component/.test(location.search))) await x.page.goBack();
    await x.is('board');
    must(await x.marked() && /\?sl-variants$/.test(x.page.url()), 'back on the page\'s board', x.page.url());
    // on a page's board a ⌘-click is a new tab
    const [tab] = await Promise.all([x.ctx.waitForEvent('page', { timeout: T(8) }), x.page.locator('.nx-nav [data-g="here"] a', { hasText: 'Quote' }).click({ modifiers: ['ControlOrMeta'] })]);
    await tab.waitForURL(/sl-component=quote/, { waitUntil: 'commit' });
    must(/sl-component=quote/.test(tab.url()) && (await x.where()).view === 'board' && !/sl-component/.test(x.page.url()), 'a new tab', tab.url());
    await tab.close();
    must(!x.began().length, 'nothing started or written', x.began());
  });

  await step('from the site\'s frame: Open, and two presses; the site\'s name steps out again; a place of the first card and a page type from another board', async () => {
    const x = await up(`${HOME}?sl-system`);
    await x.is('site');
    await x.read();
    await x.drawn();
    await x.mark();
    await x.page.locator('.sl-bd-node[data-id^="sblock:quote"]').click();
    await x.page.locator('.sl-bd-tools [data-t="open"]').click();
    await x.block('quote');
    await x.page.goBack();
    await x.is('site');
    await x.drawn();
    await x.page.locator('.sl-bd-node[data-id^="sblock:cards"]').dblclick();
    await x.block('cards');
    await x.nav();
    await x.whole();
    await x.row('group', 'Space').click();
    await x.is('site');
    await x.until(() => document.querySelector('.nx-fd [data-fd^="spacing:"]'));
    must((await x.lists()).lit === 'Space', 'the group', await x.lists());
    // the board goes to it: large, in the middle of the room, and there it stays while the rest is drawn
    const near = (g) => x.page.evaluate((k) => { const e = document.querySelector(`.nx-fd [data-fg="${k}"]`); const r = e.getBoundingClientRect(); let b = r.bottom; for (let n = e.nextElementSibling; n && !n.matches('h5,[data-fold]'); n = n.nextElementSibling) b = Math.max(b, n.getBoundingClientRect().bottom); const nav = document.querySelector('.nx-nav').getBoundingClientRect(); return { top: Math.round(r.top), bottom: Math.round(b), left: Math.round(r.left), right: Math.round(r.right), nav: Math.round(nav.right), s: window.__slBoard.state.view.s }; }, g);
    await x.page.waitForTimeout(700);
    const space = await near('space');
    must(space.s >= 1 && space.top > 54 && space.bottom < 830 && space.left > space.nav && space.right < 1440, 'the foundation, in view and large', space);
    await h.shot('foundation', x.page);
    await x.drawn();
    must(Math.abs((await near('space')).top - space.top) < 3, 'it stays there', [space, await near('space')]);
    await x.row('group', 'Colour').click();
    await x.page.waitForTimeout(700);
    const colour = await near('colour');
    must(colour.top > 54 && colour.top < 830 && colour.s >= 1 && (await x.lists()).lit === 'Colour', 'another one, from there', colour);
    await x.page.locator('.nx-nf input').fill('24px');
    await x.row('item', '24px').click();
    await x.until(() => window.__slNext.site().sel);
    must(/24px/.test((await x.site()).sel) && await x.marked(), 'a value, asked at', await x.site());
  });

  await step('a page type opens its example page on a board of its own, never the site; its row is lit there, and is a link', async () => {
    const x = await up(`${HOME}?sl-system`);
    await x.is('site');
    await x.nav();
    await x.whole();
    must(/\/harbour\/goods\/rope\?sl-variants$/.test(await x.row('type', 'Goods').getAttribute('href')), 'a link', await x.row('type', 'Goods').getAttribute('href'));
    await x.row('type', 'Goods').click();
    await x.page.waitForURL('**/harbour/goods/rope?sl-variants');
    await x.visit('/harbour/goods/rope?sl-variants'); // (the kit brings Stardust to the pages it opens itself)
    await x.is('board');
    await x.until(() => window.__slNext.nav()?.open && window.__slNext.nav().rows.some((r) => r.group === 'Page types' && r.label));
    must(same(await x.page.evaluate(() => window.__slBoard.nodes().map((n) => n.id)), ['page:/harbour/goods/rope']), 'that page alone', await x.page.evaluate(() => window.__slBoard.nodes().map((n) => n.id)));
    must(await x.row('type', 'Goods').getAttribute('aria-current') === 'true', 'where one is', await x.lists());
    await h.shot('page-type', x.page);
    // the page one is on: in place
    await x.mark();
    await x.row('type', 'Goods').click();
    await x.is('board');
    must(await x.marked(), 'no load', null);
  });

  await step('Details: the block\'s properties in the panel; a variant picked in its list; ⌘. and the title of the panel; what stood there is back', async () => {
    const x = await up('/blocks?sl-component=teaser');
    await x.is('board');
    await x.page.waitForSelector('.sl-bd-node [data-block-name="teaser"]');
    must(!(await x.page.locator('.sl-cv-props').count()), 'today\'s panel is not there', null);
    must(!(await x.page.locator('.sl-cv-proptg').count()), 'no button for it in the header', null);
    await x.$('.nx-bar [data-n=changes]').click();
    await x.$('.nx-ph .nx-title').click();
    await x.$('.nx-panel [data-k=det]').click();
    await x.$('.nx-det').waitFor();
    must(await x.$('.nx-ph').innerText().then((t) => /Teaser/.test(t) && /Details/.test(t)), 'its head', await x.$('.nx-ph').innerText());
    const rows = await x.$('.nx-det button.row').allInnerTexts();
    must(rows.length === 2, 'the variants', rows);
    await x.page.waitForTimeout(350);
    await h.shot('details', x.page);
    await x.$('.nx-det button.row').filter({ hasText: 'Wide' }).click();
    await x.until(() => document.querySelector('.sl-bd-node[data-id="block:teaser"] [data-block-name="teaser"]')?.classList.contains('wide'));
    await x.page.keyboard.press('ControlOrMeta+.');
    must(!(await x.$('.nx-det').count()), 'shut', null);
    await x.page.keyboard.press('ControlOrMeta+.');
    await x.$('.nx-det').waitFor();
    // Fit: the board stands between the two panels
    await x.nav();
    await x.page.locator('[data-size=menu]').click(); await x.page.locator('.nx-sizes [data-m=fit]').click();
    await x.until(() => { const b = document.querySelector('.sl-bd-node[data-id^="block:"] .sl-cv-box').getBoundingClientRect(); const p = document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-panel').getBoundingClientRect(); return b.left >= document.querySelector('.nx-nav').getBoundingClientRect().right && b.right <= p.left; });
    // on another block the panel is about that one
    await x.page.locator('.nx-nav [data-g="here"] a', { hasText: 'Quote' }).click();
    await x.block('quote');
    await x.until(() => { const r = document.querySelector('#stardust-host').shadowRoot; return !r.querySelector('.nx-det') || /Quote/.test(r.querySelector('.nx-ph').innerText); });
    must(!x.began().length, 'nothing started or written', x.began());
  });

  await step('from full size: "Reached from here" behind the panel\'s title, and the block of a card; in place, and Back to the page where it was', async () => {
    const x = await up(HOME);
    await x.is('full');
    await x.page.evaluate(() => { window.t_mark = 1; scrollTo({ top: 90, behavior: 'instant' }); window.t_y = scrollY; });
    await x.page.keyboard.press('c');
    await x.$('.nx-title').click();
    const ways = await x.$('.nx-pmenu .nx-pmw').allInnerTexts();
    must(same(ways.map((w) => w.trim()), ['The whole site', 'Hero', 'Cards', 'Quote']), 'the ways', ways);
    await x.page.waitForTimeout(350);
    await h.shot('reached', x.page);
    await x.$('.nx-pmenu .nx-pmw').filter({ hasText: 'Quote' }).click();
    await x.block('quote');
    must(await x.marked() && x.ctx.pages().length === 1, 'in place, no new tab', x.page.url());
    await x.page.goBack();
    await x.is('full');
    must(await x.page.evaluate(() => scrollY === window.t_y), 'the page where it was', await x.page.evaluate(() => [scrollY, window.t_y]));
    // a card on a block of the page
    if (!(await x.$('.bar .sel.on').count())) await x.$('.bar .sel').click();
    await x.page.locator('main .cards h3').first().click();
    await x.ask('Warmer here, zz-warmer');
    await x.until(() => window.__slNext.panel().cards[0] && window.__slNext.panel().cards[0].kind !== 'working');
    await x.$('.nx-card.on [data-k="more"], .nx-card [data-k="more"]').first().click();
    const way = x.$('a.cmpl');
    must(/^Open the Cards block$/.test((await way.innerText()).trim()) && !/new tab/.test(await way.getAttribute('title')), 'the card\'s way', [await way.innerText(), await way.getAttribute('title')]);
    await way.click();
    await x.block('cards');
    must(await x.marked() && x.ctx.pages().length === 1, 'in place', x.page.url());
    await x.page.goBack();
    await x.is('full');
    // the whole site
    if (!(await x.$('.nx-title').isVisible())) await x.page.keyboard.press('c');
    await x.$('.nx-title').click();
    await x.$('.nx-pmenu .nx-pmw').filter({ hasText: 'The whole site' }).click();
    await x.is('site');
    must(await x.marked(), 'the site in place', x.page.url());
  });

  await step('a request for a block, sent on the page: its board in place, sent there once; left on the way, the words are in the ask and nothing went', async () => {
    let hold = null;
    const x = await up(HOME, { as: { 'design/blocks': async () => { if (hold) await hold.p; return AS['design/blocks']; } } });
    await x.is('full');
    await x.mark();
    await x.act({ output: 'block', block: 'quote', named: true });
    await x.ask('Make every quote larger');
    await x.block('quote');
    await x.until(() => window.__stardustLive.state.threads.length === 1 && document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-card'));
    must(await x.sent(1) === 1 && x.routed === 1 && await x.words() === '' && !/sl-ask/.test(x.page.url()) && await x.marked(), 'sent once, there', [x.began(), x.routed, x.page.url()]);
    await x.until(() => window.__slNext.panel().open);
    await x.visit(`${HOME}?sl-component=quote`);
    await x.is('board');
    await x.page.waitForTimeout(500);
    must(await x.sent(1) === 1, 'a load sends nothing again', x.began());
    // a block no page of this document has the code of: held while it is read, and left
    const y = await up(HOME, { as: { 'design/blocks': async () => { if (hold) await hold.p; return AS['design/blocks']; } } });
    await y.is('full');
    await y.act({ output: 'block', named: false, block: 'ticker', fresh: true });
    hold = {};
    hold.p = new Promise((r) => { hold.go = r; });
    await y.ask('A block with the tides of the week');
    await y.until(() => /sl-new-block/.test(location.search));
    await y.page.goBack();
    hold.go();
    hold = null;
    await y.is('full');
    await y.until(() => { const t = document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-ask textarea'); return t.value === 'A block with the tides of the week' && !t.readOnly; });
    await y.page.waitForTimeout(400);
    must(!y.began().length && /Not sent/.test(await y.$('.nx-ask').innerText()), 'not sent, and said', [y.began(), await y.$('.nx-ask').innerText()]);
  });

  await step('a request in an address, a block\'s or a new one\'s: in the ask, never sent, and out of the address', async () => {
    const x = await up(`${HOME}?sl-component=quote&sl-ask=${encodeURIComponent('Larger & <b>warmer</b>')}`);
    await x.is('board');
    await x.page.waitForTimeout(600);
    must(await x.words() === 'Larger & <b>warmer</b>' && !x.began().length && !x.routed && /\?sl-component=quote$/.test(x.page.url()), 'a block\'s', [await x.words(), x.began(), x.page.url()]);
    await x.$(FIELD).fill('');
    await x.visit(`${HOME}?sl-new-block&sl-ask=${encodeURIComponent('A table of tides')}`);
    await x.is('board');
    await x.page.waitForTimeout(600);
    must(await x.words() === 'A table of tides' && !x.began().length && !x.routed && !/sl-ask/.test(x.page.url()), 'a new one\'s', [await x.words(), x.began(), x.page.url()]);
  });

  await step('a request for the design system, sent on the page: asked first; "Open the site" sends it there, "Change this page only" here; a site that does not open gives it back', async () => {
    const x = await up(HOME);
    await x.is('full');
    await x.mark();
    await x.act({ output: 'design-system' });
    await x.ask('Every button green');
    await x.until(() => /This changes the design system, for every page/.test(document.querySelector('#stardust-host').shadowRoot.textContent));
    must((await x.where()).view === 'full' && !x.began().length, 'asked, nothing moved', [await x.where(), x.began()]);
    await x.page.waitForTimeout(350);
    await h.shot('to-site', x.page);
    await x.page.locator('#stardust-host button', { hasText: 'Open the site' }).click();
    await x.is('site');
    await x.until(() => window.__slNext.site().state === 'draft' && !window.__slNext.site().reading);
    must(same(x.s.of('design/draft/ask').filter((a) => !a.checked).map((a) => a.text), ['Every button green']) && await x.marked() && await x.words() === '', 'sent there, once', x.s.of('design/draft/ask'));
    const y = await up(HOME);
    await y.is('full');
    await y.act({ output: 'design-system' });
    await y.ask('Every button green, zz-warmer');
    await y.page.locator('#stardust-host button', { hasText: 'Change this page only' }).click();
    await y.until(() => window.__stardustLive.state.threads.length === 1 && window.__slNext.panel().cards.length === 1);
    must((await y.where()).view === 'full' && !y.s.of('design/draft/ask').length && await y.sent(1) === 1, 'on this page', y.began());
  });

  await step('a block that waits to be made: its board, with its request, at the press; once', async () => {
    const x = await up(`${HOME}?sl-variants`);
    await x.is('board');
    await x.mark();
    await x.page.evaluate((home) => sessionStorage.setItem(`sl:todo:page:${home}`, JSON.stringify([{ key: 'k1', block: 'quote', name: 'Quote', what: 'Shorter quotes', href: `${home}?sl-component=quote&sl-ask=${encodeURIComponent('Shorter quotes')}` }])), HOME);
    await x.visit(`${HOME}?sl-variants`);
    await x.is('board');
    await x.mark();
    await x.page.evaluate(() => window.__slBoard.render()); // (kept from before the load: drawn with the board's next frame)
    await x.until(() => window.__slBoard.nodes().some((n) => n.state === 'making'));
    const n = await x.page.evaluate(() => window.__slBoard.nodes().find((y) => y.state === 'making')?.id);
    must(!!n, 'its frame', await x.page.evaluate(() => window.__slBoard.nodes()));
    await x.page.evaluate((id) => window.__slBoard.select(id), n);
    await x.page.locator('.sl-bd-tools [data-t="open"]').click();
    await x.block('quote');
    await x.until(() => window.__stardustLive.state.threads.length === 1);
    await x.page.waitForTimeout(400);
    must(await x.sent(1) === 1 && await x.marked(), 'sent once', x.began());
    await x.page.goBack();
    await x.is('board');
    must(!(await x.page.evaluate(() => window.__slBoard.nodes().some((y) => y.state === 'making'))), 'it does not wait any more', null);
  });

  await step('a draft that was removed is let go: the lists are read without it, and it is not asked for again', async () => {
    const x = await up(null, { local: { 'sl:project:127.0.0.1': 'ds_removed01' }, as: { 'design/foundation': (b) => (b.id ? { status: 404, json: { error: 'No such draft.' } } : null) } });
    await x.visit('/blocks?sl-component=teaser');
    await x.nav();
    for (let i = 0; i < 100 && x.s.of('design/foundation').length < 2; i += 1) await x.page.waitForTimeout(50);
    must(same(x.s.of('design/foundation').map((b) => b.id || ''), ['ds_removed01', '']), 'asked once, then as found', x.s.of('design/foundation'));
    must(await x.page.evaluate(() => localStorage.getItem('sl:project:127.0.0.1')) === null, 'let go', null);
  });

  await step('ten rounds leave nothing behind; a block being read when its board is left draws nothing', async () => {
    const x = await up(`${HOME}?sl-variants`);
    await x.is('board');
    await x.nav();
    await x.whole();
    const left = () => x.page.evaluate(() => ({ frames: document.querySelectorAll('iframe').length, inert: document.querySelectorAll('[inert]').length, scripts: document.scripts.length, styles: document.querySelectorAll('style, link[rel=stylesheet]').length, html: document.documentElement.className, body: [...document.body.children].map((e) => `${e.localName}.${e.className}`).join('|') }));
    const round = async () => { await x.page.locator('.nx-nav [data-g="here"] a', { hasText: 'Quote' }).click(); await x.block('quote'); await x.page.goBack(); await x.is('board'); };
    await round();
    const once = await left();
    for (let i = 0; i < 9; i += 1) await round();
    must(same(await left(), once), 'after ten', { once, ten: await left() });
    await x.page.locator('.nx-nav [data-g="here"] a', { hasText: 'Cards' }).click();
    await x.page.goBack();
    await x.is('board');
    await x.page.waitForTimeout(500);
    must(same(await left(), once) && !(await x.page.locator('.sl-bd-node[data-id^="block:"]').count()), 'left on the way', { once, now: await left() });
    // the script that asked for a block's own code goes with its board
    await x.page.locator('.nx-nav [data-g="here"] a', { hasText: 'Cards' }).click();
    await x.block('cards');
    await x.page.evaluate(() => { const e = document.createElement('script'); e.type = 'module'; e.textContent = 'window.__slImportmade = 1;'; document.head.append(e); });
    await x.page.goBack();
    await x.is('board');
    must(same(await left(), once), 'no script of it', { once, now: await left() });
    // another page's block, still being read when one goes on to the site: the site's board is left alone
    const y = await up(`${ROPE}?sl-component=cards`);
    await y.block('cards');
    await y.nav();
    await y.whole();
    let go = null;
    const hold = new Promise((r) => { go = r; });
    await y.ctx.route((u) => u.pathname === '/harbour/help/returns', async (r) => { await hold; await r.continue().catch(() => {}); });
    await y.page.locator('.nx-nav [data-g="blocks"] a', { hasText: 'Quote' }).click();
    await y.page.waitForURL(/sl-component=quote/);
    await y.page.locator('.sl-cv-bar [data-nx-site]').click();
    await y.is('site');
    await y.read();
    go();
    await y.drawn();
    await y.page.waitForTimeout(500);
    must((await y.where()).view === 'site' && !(await y.page.locator('.sl-bd-node[data-id^="block:"]').count()) && await y.page.evaluate(() => !!document.querySelector('.nx-fd h5')), 'the site\'s board is left alone', await y.where());
  });

  await step('the site\'s menu from any board: its drafts, the one chosen opens the site with it', async () => {
    const x = await up(`${HOME}?sl-system`, { drafts: ['Warmer', 'Colder'] });
    await x.is('site');
    await x.nav();
    await x.whole();
    await x.mark();
    await x.page.locator('.sl-cv-bar [data-nx-drafts]').click();
    const menu = x.page.locator('.sl-bd-menu, .sl-cv-menu, [role="menu"]').last();
    must(/As found/.test(await menu.innerText()) && /Warmer/.test(await menu.innerText()) && /Colder/.test(await menu.innerText()), 'the menu', await menu.innerText());
    // the head again shuts it, once more opens it; one made elsewhere meanwhile is in it
    x.s.make('Made by somebody');
    await x.page.locator('.sl-cv-bar [data-nx-drafts]').click();
    must(!(await x.page.locator('.sl-bd-menu').count()), 'shut by its own head', null);
    await x.page.locator('.sl-cv-bar [data-nx-drafts]').click();
    await x.until(() => /Made by somebody/.test(document.querySelector('.sl-bd-menu')?.innerText || ''));
    await menu.locator('button, [role^="menuitem"]', { hasText: 'Colder' }).first().click();
    await x.until(() => window.__slNext.site().state === 'draft' && !window.__slNext.site().reading);
    must(await x.marked() && /Colder/.test(await x.text('.sl-cv-bar')), 'the site with it', await x.text('.sl-cv-bar'));
  });

  await step('what a page gives and what a site\'s styles do stay out of it; it reads in both themes', async () => {
    const x = await up(`${HOME}?sl-variants`, { as: { site: { blocks: [{ name: 'quote', title: '<img src=x onerror=window.t_bad=1>', where: [HOME] }], pageTypes: [{ ...TYPES[0], name: '<b>Home</b>' }] } } });
    await x.is('board');
    await x.nav();
    await x.whole();
    await x.page.addStyleTag({ content: 'aside{opacity:.5;padding:40px;margin:30px}h3{font-size:40px;text-transform:uppercase;color:red}h4{font-size:50px;margin:40px;color:red}button,.x a{border:9px solid red;color:lime;text-decoration:underline}section{padding:90px}p{font-size:30px}i{font-style:italic;color:red}input{height:90px}' });
    await x.page.waitForTimeout(300);
    const drawn = () => x.page.evaluate(() => {
      const css = (q) => getComputedStyle(document.querySelector(q));
      const lum = (c) => { const v = c.match(/[\d.]+/g).slice(0, 3).map((n) => { const k = n / 255; return k <= 0.03928 ? k / 12.92 : ((k + 0.055) / 1.055) ** 2.4; }); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
      const ratio = (a, b) => { const [l, d] = [lum(a), lum(b)].sort((p, q) => q - p); return (l + 0.05) / (d + 0.05); };
      const nums = (c) => c.match(/[\d.]+/g).map(Number);
      const [base, area] = [nums(css('.nx-nav').backgroundColor), nums(css('.nx-nl section').backgroundColor)];
      const ground = `rgb(${base.slice(0, 3).map((v, k) => Math.round(v + (area[k] - v) * (area[3] ?? 1))).join(', ')})`; // (an area is a little off the panel's ground: words are read on it)
      const box = document.querySelector('.nx-nav').getBoundingClientRect();
      return { box: [box.left, box.width, css('.nx-nav').paddingLeft, css('.nx-nav').opacity].join(), h3: css('.nx-nav h3 button').fontSize, upper: css('.nx-nav h3').textTransform, h4: [css('.nx-nav h4').fontSize, css('.nx-nav h4').marginTop].join(), small: ratio(css('.nx-nav h4').color, ground), border: css('.nx-nav button.nx-nr').borderTopWidth, plus: css('.nx-nav .nx-nt > a').borderTopWidth, italic: css('.nx-nav .nx-nr i').fontStyle, field: css('.nx-nf input').height, ink: ratio(css('.nx-nav .nx-nr span').color, ground), grey: ratio(css('.nx-nav .nx-nr i').color, ground), ground, tags: document.querySelectorAll('.nx-nl img, .nx-nl b').length, bad: window.t_bad || 0 };
    });
    const dark = await drawn();
    must(dark.box === '12,300,0px,1' && dark.h3 === '13px' && dark.h4 === '11px,0px' && dark.upper === 'none' && dark.border === '0px' && dark.plus === '0px' && dark.italic === 'normal' && dark.field === '32px' && !dark.tags && !dark.bad, 'its own', dark);
    await x.page.evaluate(() => document.documentElement.classList.add('sl-nx-light'));
    const light = await drawn();
    must(dark.ground !== light.ground && [dark.ink, light.ink].every((n) => n >= 7) && [dark.grey, light.grey, dark.small, light.small].every((n) => n >= 4.5), 'it reads', { dark, light });
    await x.page.waitForTimeout(350);
    await h.shot('light', x.page);
  });

  await step('the signals stand in the panel, never in its place: its rows open them, D closes them, and the lists stay as they were', async () => {
    const x = await up(`${HOME}?sl-variants`);
    await x.is('board');
    must(!(await x.lists()).open, 'shut', null);
    const lit = () => x.$('.nx-bar [data-n=used]').evaluate((b) => b.classList.contains('on') && b.getAttribute('aria-pressed') === 'true');
    await x.page.keyboard.press('d');
    await x.until(() => window.__slNext.signals().face === 'signals');
    must(!(await x.lists()).open && await lit(), 'in the panel, their place on the toolbar lit', await x.lists());
    await x.page.keyboard.press('d');
    await x.until(() => !window.__slNext.signals().on && !window.__slNext.panel().open);
    await x.nav();
    await x.whole();
    must(!(await lit()), 'the lists alone are not the signals', null);
    await x.row('signals', 'What is known of the page').click();
    await x.until(() => window.__slNext.signals().face === 'signals');
    must((await x.lists()).open && await lit(), 'from its row', await x.lists());
  });

  await step('In progress: one button in the header, pressed while it is on; no row of its own', async () => {
    const x = await up(`${HOME}?sl-variants`);
    await x.is('board');
    await x.nav();
    await x.whole();
    must(!(await x.lists()).rows.some((r) => r.group === 'In progress'), 'no row', await x.lists());
    const row = x.page.locator('.sl-cv-bar .nx-wip');
    must(await row.getAttribute('aria-pressed') === 'false', 'off', null);
    await row.click();
    await x.until(() => document.querySelector('.sl-cv-bar .nx-wip').getAttribute('aria-pressed') === 'true');
    must((await x.where()).view === 'board' && await x.page.evaluate(() => sessionStorage.getItem('sl:nx-prog') === '1'), 'on', await x.where());
  });

  await step('a picture of a frame shows none of the board\'s own things over it: the navigator, a standing line', async () => {
    const x = await kit.up(null, { as: AS, local: { 'sl:nx-nav': '1' } });
    const lines = ['async function shotOf(el, max = 1200, opts = {}) { if (!BR || !el) return null;', 'const img = await grab().catch(() => null); hide.forEach('];
    const source = await (await fetch(`${x.api}/overlay.js`)).text();
    must(lines.every((l) => source.split(l).length === 2), 'the picture\'s lines', null);
    await x.ctx.route('**/overlay.js', (r) => r.fulfill({ contentType: 'text/javascript; charset=utf-8', body: source.replace(lines[0], 'window.__shotOf = (el) => shotOf(el, 1200, { stay: true }); async function shotOf(el, max = 1200, opts = {}) { if (!el) return null;').replace(lines[1], 'window.__seen = [...document.querySelectorAll(".nx-nav, .nx-stand, .sl-cv-bar")].map((e) => getComputedStyle(e).visibility); const img = null; hide.forEach(') }));
    await x.visit(`${HOME}?sl-system`);
    await x.is('site');
    await x.page.locator('.nx-stand').waitFor();
    await x.page.evaluate(() => { document.documentElement.dataset.t = String(typeof window.__shotOf); });
    await x.page.evaluate(() => window.__shotOf?.(document.querySelector('.sl-bd-node')));
    const [seen, now] = await x.page.evaluate(() => [window.__seen, [...document.querySelectorAll('.nx-nav, .nx-stand')].map((e) => getComputedStyle(e).visibility)]);
    must(same(seen, ['hidden', 'hidden', 'hidden']) && same(now, ['visible', 'visible']), 'hidden for the picture, and back', { seen, now });
  });

  await step('a request handed to a new block: from its card its board in place, sent there once, for the comment it came from', async () => {
    const x = await up(HOME);
    await x.is('full');
    await x.mark();
    if (!(await x.$('.bar .sel.on').count())) await x.$('.bar .sel').click();
    await x.page.locator('main .cards h3').first().click();
    await x.ask('Warmer here, zz-warmer');
    await x.sent(1);
    await x.until(() => window.__slNext.panel().cards[0] && window.__slNext.panel().cards[0].kind !== 'working');
    const id = await x.page.evaluate(() => { const [t] = window.__stardustLive.state.threads; t.entries.push({ id: 'e_hand', author: 'Stardust', at: new Date().toISOString(), text: 'It needs a block of its own.', handoff: { request: 'A table of the tides' } }); return t.id; });
    await x.page.keyboard.press('Escape');
    await x.$('.nx-card').first().click();
    const way = x.$('a[href*="sl-new-block"]');
    must(/Make it on its board/.test(await way.innerText()) && !/new tab/.test(await way.getAttribute('title')), 'its words', await way.getAttribute('title'));
    await way.evaluate((e) => e.click());
    await x.page.waitForTimeout(400);
    must((await x.where()).view === 'full' && x.replies() === 1, 'a script\'s press starts nothing', await x.where());
    await way.click();
    await x.until(() => document.getElementById('sl-cv-new') || window.__stardustLive.state.threads.length === 2);
    must(await x.sent(2) === 2 && x.page.url().includes(`sl-for=${id}`) && !/sl-ask/.test(x.page.url()) && await x.marked() && x.ctx.pages().length === 1, 'sent once, there', [x.replies(), x.page.url()]);
  });
};
