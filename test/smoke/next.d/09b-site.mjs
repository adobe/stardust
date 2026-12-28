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
// Step 9, the site: the whole site as a board, as found, with no draft; the first request starts one. The server's answers about the site are
// made here (the pages are on this machine, which is no Edge Delivery host); the frames are the smoke server's own pages.
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { BLOCKS, DESIGN, FIELD, FOUND, HOME, PAGES, TYPES, css, must, same, siteKit } from '../next-site.mjs';

export default async (h) => {
  const { T } = h;
  const { step, up } = siteKit(h);

  await step('the site as found: from the page, in place, by its name; its colours, types and blocks; nothing asked of a model, nothing written', async () => {
    const x = await up(HOME);
    await x.is('full');
    await x.page.evaluate(() => { window.t_mark = 1; });
    await x.page.keyboard.press('b'); await x.page.waitForFunction(() => window.__slNext.where().view === 'board' && !window.__slNext.moving());
    const read = x.work.length; // (what the page's board reads for itself)
    const t0 = Date.now();
    await x.page.locator('.nx-crumbs [data-nx-site]').click();
    await x.is('site');
    await x.read();
    const card = Date.now() - t0;
    await x.drawn();
    const all = Date.now() - t0;
    const w = await x.where();
    const s = await x.site();
    must(same(w.crumbs, [{ name: 'Harbour Goods', here: true, way: false }]) && w.state === 'As found · read from the site', 'where', w);
    must(/[?&]sl-system(&|$)/.test(new URL(x.page.url()).search) && await x.page.evaluate(() => window.t_mark === 1), 'in place, under its own address', x.page.url());
    must(s.draft === null && s.state === 'found' && same(s.types, ['Home', 'Goods', 'Help']) && same(s.blocks, ['hero', 'cards', 'quote']) && s.more === 0, 'what is drawn', s);
    must(same(await x.areas(), ['Page types 3 · 4 pages From the pages’ templates', 'Blocks 3']), 'the titles', await x.areas());
    const names = await x.page.$$eval('.sl-bd-node .sl-bd-lbl', (l) => l.map((e) => e.innerText.replace(/\s+/g, ' ').trim()));
    must(same(names, ['Colours and type read from the site’s styles', 'Home 1 page', 'Goods 2 pages', 'Help 1 page', 'Hero', 'Cards', 'Quote']), 'the frames\' names', names);
    const root = await x.root();
    must(/Colour 3 · read from the CSS/.test(root) && /Space · 3/.test(root) && !/48px 40px/.test(root) && /What Stardust could not find 2/.test(root), 'the first card', root);
    must(await x.$('.nx-bar [data-n=new]').getAttribute('aria-disabled') === null, 'a block or a page can be made from here', null);
    must(x.work.length === read && !x.work.some((w) => w !== 'define/actions'), 'nothing started or written', x.work);
    must(!x.s.of('site/read').some((a) => /sl-system/.test(a.url)) && x.s.of('design/foundation').every((a) => a.keep === true && !a.id), 'read from what is kept', x.s.asked);
    must(await x.page.evaluate(() => window.__slSystem.state.id === null), 'no draft', null);
    must(card < 4000 && all < 9000, 'time to draw', { card, all });
    console.log(`     the first card after ${card} ms, every frame after ${all} ms`);
    await h.shot('found', x.page);
  });

  await step('back and forward, B and the name: page, board, site, each in place; ten rounds leave nothing behind', async () => {
    const x = await up(HOME);
    await x.is('full');
    await x.page.evaluate(() => { window.t_mark = 1; scrollTo({ top: 90, behavior: 'instant' }); window.t_y = scrollY; });
    const left = () => x.page.evaluate(() => ({ frames: document.querySelectorAll('iframe').length, mark: window.t_mark, y: scrollY === window.t_y, inert: document.querySelectorAll('[inert]').length, html: document.documentElement.className, body: [...document.body.children].map((e) => e.localName + (e.className ? `.${e.className}` : '')).join(), head: document.head.children.length }));
    const start = await left();
    await x.page.keyboard.press('b');
    await x.is('board');
    await x.page.locator('.sl-cv-bar [data-nx-site]').click();
    await x.is('site');
    await x.page.goBack();
    await x.is('board');
    await x.page.goBack();
    await x.is('full');
    const once = await left();
    must(once.mark === 1 && once.y && !once.frames && !once.inert && once.html === start.html && once.body === start.body, 'the page as it was', { start, once });
    await x.page.goForward();
    await x.is('board');
    await x.page.goForward();
    await x.is('site');
    await x.page.keyboard.press('b');
    await x.is('board');
    await x.page.goBack();
    await x.is('site');
    for (let i = 0; i < 3 && (await x.where()).view !== 'full'; i += 1) { await x.page.goBack(); await x.page.waitForTimeout(300); }
    await x.is('full');
    for (let i = 0; i < 9; i += 1) {
      await x.page.keyboard.press('b'); await x.page.waitForFunction(() => window.__slNext.where().view === 'board' && !window.__slNext.moving()); await x.page.locator('.nx-crumbs [data-nx-site]').click();
      await x.is('site');
      await x.page.goBack();
      await x.is('board');
      await x.page.goBack();
      await x.is('full');
    }
    const ten = await left();
    must(same(ten, once), 'after ten', { once, ten });
    await x.page.keyboard.press('b'); await x.page.waitForFunction(() => window.__slNext.where().view === 'board' && !window.__slNext.moving()); await x.page.locator('.nx-crumbs [data-nx-site]').click();
    await x.read();
    await x.drawn();
    // what was asked at there is let go with the board
    await x.page.locator('[data-fd="colours:1"]').click();
    must((await x.site()).sel === '#1f2430', 'asked at', await x.site());
    await x.page.goBack();
    await x.is('board');
    await x.page.goForward();
    await x.is('site');
    must((await x.site()).sel === null, 'a new board', await x.site());
  });

  await step('words typed on the way are in the ask: page, site, a reload, another page\'s board; Back and Forward too', async () => {
    const x = await up(HOME);
    await x.is('full');
    await x.$(FIELD).fill('Warmer, all of it');
    await x.$(FIELD).evaluate((e) => e.blur());
    await x.page.keyboard.press('b'); await x.page.waitForFunction(() => window.__slNext.where().view === 'board' && !window.__slNext.moving()); await x.page.locator('.nx-crumbs [data-nx-site]').click();
    await x.is('site');
    must(await x.words() === 'Warmer, all of it', 'on the site', await x.words());
    await x.page.goBack();
    await x.is('board');
    await x.page.goBack();
    await x.is('full');
    must(await x.words() === 'Warmer, all of it', 'back on the page', await x.words());
    await x.page.goForward();
    await x.is('board');
    await x.page.goForward();
    await x.is('site');
    await x.$(FIELD).fill('Warmer still');
    await x.visit(`${HOME}?sl-system`);
    await x.is('site');
    must(await x.words() === 'Warmer still' && !x.work.some((w) => w !== 'define/actions'), 'after a load, not sent', [await x.words(), x.work]);
    await x.read();
    await x.page.locator('.sl-bd-node[data-id^="sblock:hero"]').click();
    await x.page.locator('.sl-bd-tools [data-t="open"]').click();
    await x.page.waitForURL(/sl-component=hero/);
    await x.is('board');
    must(await x.words() === 'Warmer still', 'carried to the block\'s board', await x.words());
    // from a block's board the site is one step out, in place
    await x.page.evaluate(() => { window.t_mark = 2; });
    await x.page.locator('.sl-cv-bar [data-nx-site]').click();
    await x.is('site');
    must(await x.page.evaluate(() => window.t_mark === 2) && !/sl-component/.test(x.page.url()) && await x.words() === 'Warmer still', 'from the block\'s board', x.page.url());
  });

  await step('the first request starts one draft, named from its words; the board is drawn with it; as found again, no frame has it', async () => {
    const x = await up(`${HOME}?sl-system`);
    await x.read();
    await x.drawn();
    const brand = async (c) => { await x.drawn(); const l = await x.page.evaluate(() => [...document.querySelectorAll('.sl-bd-node iframe')].map((f) => f.contentDocument?.body && getComputedStyle(f.contentDocument.documentElement).getPropertyValue('--brand').trim()).filter(Boolean)); must(l.length >= 6 && l.every((v) => v === c), `every frame with ${c}`, l); };
    await brand('#b3261e');
    await x.page.evaluate(() => { window.t_root = document.querySelector('.sl-sys-system'); });
    await x.ask('Make the brand red a little deeper, please');
    await x.until(() => window.__slNext.where().state === 'Draft of the system · 1 change');
    await x.until(() => window.__slSystem.last);
    must(x.s.drafts.length === 1 && x.s.drafts[0].name === 'Make the brand red a little' && x.s.of('design/draft/new').length === 2, 'one draft, from nothing', x.s.drafts);
    await brand('rgb(200, 16, 46)');
    const id = x.s.drafts[0].id;
    must(new URL(x.page.url()).searchParams.get('sl-system') === id && await x.page.evaluate(() => window.t_root === document.querySelector('.sl-sys-system') && window.t_root.isConnected), 'the same board, under the draft\'s address', x.page.url());
    must(/holds what you change/.test((await x.site()).standing) && await x.words() === '', 'said, and the words are taken', [await x.site(), await x.words()]);
    must(x.s.of('design/draft/ask').filter((a) => !a.checked).every((a) => 'on' in a && a.id === id), 'said what the ask was at', x.s.of('design/draft/ask'));
    await h.shot('draft', x.page);
    await x.sites();
    await h.shot('menu', x.page);
    must(/Make the brand red a little version 2 · /.test((await x.page.locator('.sl-bd-menu').innerText()).replace(/\s+/g, ' ')), 'the version that is open', await x.page.locator('.sl-bd-menu').innerText());
    await x.page.locator('.sl-bd-menu [data-m="found"]').click();
    await x.until(() => window.__slNext.site()?.state === 'found' && !window.__slNext.site().reading);
    await brand('#b3261e');
    must(await x.page.evaluate(() => !Object.keys(localStorage).some((k) => k.startsWith('sl:project:'))), 'not remembered any more', null);
    await x.page.goBack();
    await x.until((i) => window.__slNext.site()?.draft === i, id);
    await x.until(() => window.__slNext.where().state === 'Draft of the system · 1 change');
    await brand('rgb(200, 16, 46)');
  });

  await step('two requests at once make one draft with both, in their order; one started and refused gives the words back, and starts nothing', async () => {
    const x = await up(`${HOME}?sl-system`);
    await x.read();
    let go;
    let now = 0;
    let most = 0;
    x.s.as['design/draft/ask'] = async () => { now += 1; most = Math.max(most, now); await new Promise((ok) => { setTimeout(ok, 150); }); now -= 1; return null; };
    x.s.as['design/draft/new'] = async (b, s) => { if (!b.empty) { await new Promise((ok) => { go = ok; }); return { json: { need: 'empty', error: 'none' } }; } return null; };
    await x.ask('A deeper red');
    for (let i = 0; i < 50 && !go; i += 1) await x.page.waitForTimeout(50);
    await x.ask('And a green after it');
    await x.page.waitForTimeout(300);
    go();
    await x.until(() => window.__slNext.where().state === 'Draft of the system · 2 changes');
    must(x.s.drafts.length === 1 && same(x.s.of('design/draft/ask').filter((a) => !a.checked).map((a) => a.text), ['A deeper red', 'And a green after it']), 'one draft, two changes', x.s.asked);
    must(most === 1, 'one after the other', most);
    await x.ctx.close();
    const y = await up(`${HOME}?sl-system`, { as: { 'design/draft/new': (b) => (b.empty ? null : { status: 409, json: { error: 'The design system of this site could not be read: GitHub refused the token. Or start from nothing.' } }) } });
    await y.read();
    await y.ask('A deeper red');
    await y.until(() => /GitHub refused/.test(window.__slNext.site().standing || ''));
    must(await y.words() === 'A deeper red' && !y.s.drafts.length && (await y.site()).state === 'found', 'not started, the words are back', await y.words());
    await h.shot('refused', y.page);
    await y.page.evaluate(() => document.querySelector('.nx-stand [data-k="nothing"]').click());
    await y.page.waitForTimeout(200);
    must(y.s.of('design/draft/new').length === 1, 'only a person starts from nothing', y.s.routes());
    await y.page.locator('.nx-stand [data-k="nothing"]').click();
    await y.until(() => window.__slNext.where().state === 'Draft of the system · 1 change');
    must(y.s.drafts.length === 1 && await y.words() === '', 'from nothing, the same request', [y.s.drafts, await y.words()]);
  });

  await step('a request on the site is the site\'s, also when nobody could say what it asks for; left meanwhile, it is given back; a file is not dropped', async () => {
    const x = await up(`${HOME}?sl-system`);
    await x.read();
    const replies = [];
    x.page.on('request', (q) => { if (/\/api\/(reply|route|threads?)$/.test(q.url()) && q.method() === 'POST') replies.push(new URL(q.url()).pathname); });
    let go;
    await x.ctx.route('**/api/ask/route', async (q) => { await new Promise((ok) => { go = ok; }); await q.fulfill({ status: 404, json: { error: 'none' } }).catch(() => {}); });
    const sent = async (words) => { go = null; await x.ask(words); for (let i = 0; i < 100 && !go; i += 1) await x.page.waitForTimeout(20); };
    await sent('A deeper red');
    go();
    await x.until(() => window.__slNext.where().state === 'Draft of the system · 1 change');
    must(!replies.length && x.s.of('design/draft/ask')[0].text === 'A deeper red', 'not a comment on the page', replies);
    await x.until(() => window.__slNext.system().cards.every((c) => !c.live)); // (looked at too: the next one does not wait for it)
    await sent('Warmer');
    await x.$(FIELD).evaluate((e) => e.blur());
    await x.page.keyboard.press('b');
    await x.is('board');
    go();
    await x.until(() => document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-ask textarea').value === 'Warmer');
    must(!replies.length && x.s.of('design/draft/ask').filter((a) => !a.checked).length === 1, 'the words are back, nothing else', [replies, x.s.routes()]);
    await x.page.locator('.sl-cv-bar [data-nx-site]').click();
    await x.is('site');
    await x.$('.nx-ask input[type=file]').setInputFiles([{ name: 'look.txt', mimeType: 'text/plain', buffer: Buffer.from('warm') }]);
    await x.until(() => window.__slNext.ask().files.length === 1);
    await x.page.waitForTimeout(400);
    await x.$(FIELD).press('Enter');
    await x.page.waitForTimeout(200);
    must(await x.words() === 'Warmer' && (await x.page.evaluate(() => window.__slNext.ask().files.length)) === 1 && /does not read files on the site yet/.test(await x.$('.nx-ask').innerText()), 'the file and the words stay', [await x.words(), await x.$('.nx-ask').innerText()]);
  });

  await step('a request in the address is in the ask, not sent; an item of the card is asked at, and a gap fills the ask', async () => {
    const x = await up(`${HOME}?sl-system&sl-ask=${encodeURIComponent('Make it blue')}`);
    await x.read();
    must(await x.words() === 'Make it blue' && !x.work.length && !/sl-ask/.test(x.page.url()), 'unsent', [await x.words(), x.work, x.page.url()]);
    await x.$(FIELD).fill('');
    await x.page.locator('[data-fd="colours:1"]').click();
    must((await x.site()).sel === '#1f2430' && (await x.$('.nx-ask-labs').innerText()).trim() === '#1f2430' && await x.$(FIELD).getAttribute('placeholder') === 'Ask for a change to #1f2430, in a draft…', 'at the colour', await x.site());
    await x.page.keyboard.type('Darker');
    await h.shot('item', x.page);
    await x.page.keyboard.press('Enter');
    await x.until(() => window.__slNext.where().state === 'Draft of the system · 1 change');
    must(same(x.s.of('design/draft/ask')[0].on, { group: 'Colour', name: '#1f2430' }), 'what it was at', x.s.of('design/draft/ask')[0]);
    await x.page.locator('.sl-bd-node[data-id^="ptype:"]').nth(1).click();
    must((await x.site()).sel === null, 'another frame: the item is let go', await x.site());
    await x.ask('Tighter');
    await x.until(() => window.__slNext.where().state === 'Draft of the system · 2 changes');
    must(same(x.s.of('design/draft/ask').filter((a) => !a.checked)[1].on, { group: 'Page types', name: 'Goods' }), 'at a page type', x.s.of('design/draft/ask'));
    await x.$(FIELD).fill('Mine first');
    await x.page.locator('.nx-gap button').last().click();
    must(await x.words() === 'Mine first\nPut this right: Nothing says which colour is the link.', 'after what is typed', await x.words());
    const folded = x.page.locator('[data-fold="space"]');
    await folded.click();
    must(await folded.getAttribute('aria-expanded') === 'true' && /48px 40px/.test(await x.root()), 'a group opens', await x.root());
  });

  await step('tools: as found a page type is asked at and opened, never migrated, also with a draft remembered; it opens its page\'s board', async () => {
    const x = await up(HOME, { drafts: ['A calmer one'], local: { 'sl:project:127.0.0.1': 'ds_made01' } });
    await x.is('full');
    await x.page.keyboard.press('b'); await x.page.waitForFunction(() => window.__slNext.where().view === 'board' && !window.__slNext.moving()); await x.page.locator('.nx-crumbs [data-nx-site]').click();
    await x.until(() => window.__slNext.where().state === 'Draft of the system · no change yet');
    const tools = async (id) => { await x.page.locator(`.sl-bd-node[data-id="${id}"]`).click({ position: { x: 60, y: 8 } }); return x.page.$$eval('.sl-bd-tools [data-t]', (l) => l.map((b) => b.dataset.t)); };
    must((await tools('ptype:/harbour/goods/rope')).includes('migrate'), 'an old draft is found again', await x.site());
    await x.sites();
    await x.page.locator('.sl-bd-menu [data-m="found"]').click();
    await x.until(() => window.__slNext.site()?.state === 'found' && !window.__slNext.site().reading);
    must(same(await tools('ptype:/harbour/goods/rope'), ['ask', 'ask:menu', 'open']), 'a page type', await tools('ptype:/harbour/goods/rope'));
    must(same(await tools('system:site'), ['ask', 'ask:menu']), 'the first card', await tools('system:site'));
    await tools('ptype:/harbour');
    await x.page.evaluate(() => { window.t_mark = 3; });
    await x.page.locator('.sl-bd-tools [data-t="open"]').click();
    await x.is('board');
    must(await x.page.evaluate(() => window.t_mark === 3), 'the page that is open: in place', null);
    await x.page.goBack();
    await x.is('site');
    await x.until(() => !window.__slNext.site().reading);
    await tools('ptype:/harbour/goods/rope');
    await Promise.all([x.page.waitForURL(/\/harbour\/goods\/rope\?sl-variants$/), x.page.locator('.sl-bd-tools [data-t="open"]').click()]);
  });

  await step('a read that failed says so, with a way to try again: the site, its pages, its stylesheets, some of them', async () => {
    const x = await up(`${HOME}?sl-system`, { as: { 'design/site': { status: 503, json: { error: 'What Stardust keeps of this site could not be read just now. Try again.' } } } });
    await x.read().catch(() => {});
    await x.until(() => window.__slNext.site().bad);
    must(/could not be read just now\./.test(await x.root()) && /could not be read/.test((await x.where()).state), 'said', await x.root());
    x.h = await x.page.$$eval('.sl-bd-node', (l) => l.length);
    must(x.h === 2, 'the page that is open needs no server', x.h);
    delete x.s.as['design/site'];
    x.s.as.site = { mapped: false, pageTypes: [], pageTypesFrom: 'none', blocks: [], pages: { read: 0, known: 0, from: 'links', complete: false, whole: false, typed: 0, at: null, fresh: false } };
    await x.page.locator('.nx-fd-do[data-do="read"]').click();
    await x.until(() => window.__slNext.site().standing === 'The site’s pages could not be read.');
    must(x.s.of('site/read').length === 1 && same(await x.areas(), ['Page types The page that is open']), 'the pages', await x.areas());
    x.s.as.site = {};
    x.s.as.foundation = { css: { read: false, properties: 0, declarations: 0 }, foundation: { ...FOUND, colours: [], missing: ['No colours in the tokens, and none found in the CSS'], counts: FOUND.counts } };
    await x.page.locator('.nx-stand [data-k="read"]').click();
    await x.until(() => window.__slNext.site().standing === 'The site’s stylesheets could not be read.');
    must(/stylesheets could not be read/.test(await x.root()) && !/none found in the CSS/.test(await x.root()), 'never "nothing found"', await x.root());
    x.s.as.foundation = { css: { read: true, properties: 3, declarations: 9, part: true } };
    await x.page.locator('.nx-stand [data-k="again"]').click();
    await x.until(() => /^Some of the site’s stylesheets/.test(window.__slNext.site().standing || ''));
    must(x.s.of('design/foundation').at(-1).again === true, 'read again', x.s.of('design/foundation'));
    x.s.as.foundation = {};
    await x.page.locator('.nx-stand [data-k="again"]').click();
    await x.until(() => /^This site has no design folder/.test(window.__slNext.site().standing || ''));
    x.s.as['design/foundation'] = { status: 500, json: { error: 'It broke.' } };
  });

  await step('a site with no list of its pages, with one page, with 300: a number of pages only when the list is whole', async () => {
    const none = { ...PAGES, read: 4, known: 4, from: 'links', complete: false, whole: false };
    const x = await up(`${HOME}?sl-system`, { as: { site: { pages: none, pageTypesFrom: 'blocks' } } });
    await x.read();
    must(same(await x.areas(), ['Page types 3 Grouped by the blocks they use, from the 4 pages read', 'Blocks 3']), 'no list', await x.areas());
    must(/^Goods 2 read$/.test((await x.page.locator('.sl-bd-node[data-id^="ptype:/harbour/goods"] .sl-bd-lbl').innerText()).replace(/\s+/g, ' ').trim()), 'the frame', null);
    x.s.as.site = { pages: { ...PAGES, read: 1, known: 1 }, pageTypes: TYPES.slice(0, 1), blocks: [] };
    await x.visit(`${HOME}?sl-system`);
    await x.read();
    must(same(await x.areas(), ['Page types 1 · 1 page From the pages’ templates', 'Blocks None found on the pages read']), 'one page', await x.areas());
    const many = Array.from({ length: 61 }, (_, i) => ({ name: `part-${i}`, title: `Part ${i}`, design: false, where: [HOME] }));
    const types = Array.from({ length: 12 }, (_, i) => ({ ...TYPES[i % 3], name: `Type ${i}`, example: `${TYPES[i % 3].example}?`.slice(0, -1) + (i > 2 ? `/${i}` : '') }));
    x.s.as.site = { pages: { ...PAGES, read: 100, known: 300, whole: false }, pageTypes: types, blocks: many };
    await x.visit(`${HOME}?sl-system`);
    await x.read();
    const s = await x.site();
    must(s.blocks.length === 24 && s.more === 37 && same(await x.areas(), ['Page types 12 From the pages’ templates, from the 100 pages read', 'Blocks 24 of 61 The others are in the navigator']), 'three hundred pages', [s, await x.areas()]);
    const zoom = Number((await x.page.locator('.sl-cv-bar .pct').innerText()).replace('%', ''));
    must(zoom >= 18, 'Fit stays readable', zoom);
    await x.until(() => document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-ask'));
    const low = await x.page.evaluate(() => ({ last: Math.max(...[...document.querySelectorAll('.sl-bd-node')].map((e) => e.getBoundingClientRect().bottom)), top: Math.min(...[...document.querySelectorAll('.sl-bd-node .sl-bd-lbl')].map((e) => e.getBoundingClientRect().top)), line: document.querySelector('.nx-stand').getBoundingClientRect().bottom, ask: document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-ask').getBoundingClientRect().top }));
    must(low.last <= low.ask + 1 && low.top >= low.line, 'clear of the line and of the ask', low);
    await h.shot('many', x.page);
  });

  await step('text of the site\'s CSS and lists is only text; an address of another place is left out', async () => {
    const evil = '<img src=x onerror="window.t_bad=1">';
    const x = await up(`${HOME}?sl-system`, { as: {
      site: { pageTypes: [{ ...TYPES[0], name: evil }, { ...TYPES[1], example: '//elsewhere.test/a' }, { ...TYPES[2], example: '/\\elsewhere.test' }], blocks: [{ name: 'hero', title: evil, design: false, where: [HOME] }, { name: 'cards', title: 'Cards', design: false, where: ['https://elsewhere.test/'] }], design: { ...DESIGN, state: 'error', note: evil } },
      foundation: { foundation: { ...FOUND, colours: [{ ...css('url(https://elsewhere.test/x.png)', 1), name: evil }, css('red;position:fixed"><b>', 1)], families: [css('"><script>window.t_bad=1</script>', 1)], missing: [evil], buttons: { selector: evil, kinds: [evil] } } },
    } });
    await x.read();
    await x.page.locator('[data-fold="buttons"]').click();
    const s = await x.site();
    must(same(s.types, [evil]) && same(s.blocks, ['hero']), 'only this site\'s addresses', s);
    must(await x.page.evaluate(() => !window.t_bad && !document.querySelector('.sl-bd-world img[src="x"], .nx-stand img, .nx-fd script, .nx-fd b b')), 'only text', null);
    await x.page.keyboard.press('c');
    await x.page.waitForTimeout(150);
    must(await x.shadow((r) => !r.querySelector('.nx-site img')), 'in the panel too', null);
    // (a request to that place would be a problem of this step by itself: harness.mjs)
  });

  await step('not on Edge Delivery: what this page gives, one line that says so, and a request starts nothing', async () => {
    const no = { status: 400, json: { error: 'A design system is read for an Edge Delivery site: this page is not on one.' } };
    const x = await up(`${HOME}?sl-system`, { as: { 'design/site': no, 'design/drafts': no, 'design/foundation': no, 'design/draft/new': no } });
    await x.read();
    const s = await x.site();
    must(s.here && s.standing === 'Stardust reads a design system on Edge Delivery sites. Here it shows what this page gives.' && same(await x.areas(), ['Page types 1 the page that is open']), 'said', [s, await x.areas()]);
    const root = await x.root();
    must(/brand/.test(root) && /#b3261e/.test(root) && /Georgia/.test(root) && /44px/.test(root) && /read from this page/.test(root), 'from the page', root);
    const chips = await x.page.$$eval('[data-fd^="colours:"]', (l) => l.map((b) => b.innerText.toLowerCase().match(/#[0-9a-f]{6}/)?.[0]).filter(Boolean));
    must(same([...chips].sort(), ['#1f2430', '#b3261e', '#f3ece1', '#fffdf8', '#ffffff']) && !/rgb\(/.test(root), 'a colour once, as people write it', [chips, root]);
    must((await x.where()).state === 'As found · read from this page' && !x.s.of('design/foundation').length, 'where', await x.where());
    await h.shot('elsewhere', x.page);
    await x.ask('Deeper');
    await x.until(() => !window.__slNext.ask?.().sent);
    await x.page.waitForTimeout(200);
    must(await x.words() === 'Deeper' && !x.s.of('design/draft/new').length, 'the words stay', [await x.words(), x.s.routes()]);
  });

  await step('a draft that is not there: said, and the site as found; one that could not be read is not called gone', async () => {
    const x = await up(`${HOME}?sl-system=ds_nothere1`, { local: { 'sl:project:127.0.0.1': 'ds_nothere1' } });
    await x.$('.nx-gone').waitFor();
    must(/That redesign is not there any more\./.test(await x.$('.nx-gone').innerText()), 'said', null);
    await x.$('.nx-gone .nx-go').click();
    await x.read();
    must((await x.site()).state === 'found' && /[?&]sl-system$/.test(x.page.url()) && await x.page.evaluate(() => !localStorage.getItem('sl:project:127.0.0.1')), 'as found', x.page.url());
    x.s.make('Mine');
    x.s.as['design/draft/board'] = { status: 503, json: { error: 'It could not be read just now.' } };
    await x.visit(`${HOME}?sl-system=ds_made01`);
    await x.until(() => window.__slNext.site().bad);
    must(!(await x.$('.nx-gone').count()) && /could not be read just now/.test(await x.root()), 'not gone', await x.root());
  });

  await step('the drafts and the versions: an alternative, a removal pressed twice, a version brought back; a newer one is not covered', async () => {
    const x = await up(`${HOME}?sl-system=ds_made01`, { drafts: ['Calmer', 'Louder'] });
    await x.read();
    const menu = async () => { if (!(await x.page.locator('.sl-bd-menu').count())) await x.sites(); return (await x.page.locator('.sl-bd-menu').innerText()).replace(/\s+/g, ' '); };
    await x.until(() => window.__slNext.site().drafts);
    must(/As found.*Louder version 1 · Sam, .*Calmer version 1/.test(await menu()), 'the list', await menu());
    await x.page.locator('.nx-dft [data-m="more"]').first().click();
    await x.page.locator('.sl-bd-menu [data-m="rm"]').click();
    must(!x.s.of('design/draft/remove').length && /Remove it/.test(await menu()), 'one press asks', await menu());
    await x.page.locator('.sl-bd-menu [data-m="rm"]').click();
    await x.until(() => window.__slNext.site().drafts.length === 1);
    await menu();
    await x.page.locator('.nx-dft [data-m="more"]').first().click();
    await x.page.locator('.sl-bd-menu [data-m="alt"]').click();
    await x.until(() => window.__slNext.site().draft === 'ds_made03');
    must(x.s.of('design/draft/new')[0].from === 'ds_made01' && x.s.drafts[1].name === 'Calmer, an alternative', 'a copy, opened', x.s.drafts);
    await x.until(() => window.__slNext.where().state === 'Draft of the system · no change yet');
    await x.ask('Greener, green');
    await x.until(() => window.__slNext.where().state === 'Draft of the system · 1 change' && window.__slSystem.last);
    await x.$('.nx-bar [data-n=versions]').click();
    await x.$('.menu .nx-ver button').click();
    // (the changes the draft holds, not the versions it has: 10b)
    await x.until(() => window.__slNext.where().state === 'Draft of the system · no change yet');
    must(same(x.s.of('design/draft/restore').map((a) => [a.version, a.base]), [[1, 2]]), 'the version it was chosen beside', x.s.of('design/draft/restore'));
    await x.drawn();
    must(await x.page.evaluate(() => [...document.querySelectorAll('.sl-bd-node iframe')].every((f) => !f.contentDocument?.getElementById('sl-draft-css')?.textContent)), 'drawn as it was', null);
    await x.$('.nx-bar [data-n=versions]').click();
    await x.$('.menu .nx-ver button').first().waitFor();
    x.s.change('ds_made03', 'Bluer, by somebody', ':root { --brand: rgb(0, 0, 200); }');
    await x.$('.menu .nx-ver button').first().click();
    await x.until(() => window.__slNext.where().state === 'Draft of the system · 1 change');
    must(x.s.drafts.find((d) => d.id === 'ds_made03').version === 4, 'not covered', x.s.drafts);
  });

  await step('the card of the site in the panel: what Stardust follows, the design folder, the prompt; today\'s window has no way in', async () => {
    const x = await up(HOME, { drafts: ['Calmer'], local: { 'sl:project:127.0.0.1': 'ds_made01' }, as: { site: { state: 'read', design: { site: 'made/up', state: 'read', from: 'repo', sha: 'abc', tokens: 42, contracts: 1, name: 'Harbour', upload: { by: 'Alex', at: '2026-12-12T09:00:00.000Z', files: 6, sha: 'x' } } } } });
    await x.is('full');
    await x.$('.nx-bar [data-n=mark]').click();
    must(!(await x.$('.menu [data-a="design"]').count()), 'no row of the window', null);
    await x.page.keyboard.press('Escape');
    await x.page.keyboard.press('b'); await x.page.waitForFunction(() => window.__slNext.where().view === 'board' && !window.__slNext.moving()); await x.page.locator('.nx-crumbs [data-nx-site]').click();
    await x.is('site');
    await x.read();
    await x.page.locator('#stardust-host .nx-bar [data-n=changes]').click();
    const card = () => x.$('.nx-site').innerText();
    must(/Stardust follows Harbour, from the site’s repository: 42 tokens, 1 block contract\./.test(await card()), 'what it follows', await card());
    await x.$('.nx-site [data-s="devs"]').click();
    await x.$('.nx-site textarea').waitFor();
    must(await x.$('.nx-site textarea').inputValue() === 'Use the stardust skills. </textarea><b>x</b>', 'the prompt, as text', await x.$('.nx-site').innerHTML());
    await x.$('.nx-site [data-s="folder"]').click();
    must(/Uploaded by Alex, .*: 6 files\. Everyone working on this site/.test(await card()), 'the folder', await card());
    await h.shot('card', x.page);
    const [pick] = await Promise.all([x.page.waitForEvent('filechooser'), x.$('.nx-site [data-s="upload"]').click()]);
    must(pick.isMultiple(), 'a folder is asked for', null);
    const dir = await mkdtemp(path.join(os.tmpdir(), 'sl-design-'));
    try {
      await mkdir(path.join(dir, 'design', 'tokens'), { recursive: true });
      await writeFile(path.join(dir, 'design', 'DESIGN.md'), '# Harbour');
      await writeFile(path.join(dir, 'design', 'tokens', 'tokens.json'), '{}');
      await writeFile(path.join(dir, 'design', 'photo.png'), 'x');
      await pick.setFiles(path.join(dir, 'design'));
      await x.until(() => /Uploaded: 2 files, 2 tokens/.test(document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-site')?.innerText || ''));
    } finally { await rm(dir, { recursive: true, force: true }); }
    must(same(Object.keys(x.s.of('design/upload')[0].files).sort(), ['DESIGN.md', 'tokens/tokens.json']), 'its files, by their place in it', Object.keys(x.s.of('design/upload')[0].files));
    await x.$('.nx-site [data-s="remove"]').click();
    await x.until(() => /removed/.test(document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-site')?.innerText || ''));
    must(x.s.of('design/remove').length === 1, 'removed', x.s.routes());
  });

  await step('boards that cannot be drawn say it on a card that stays, with a way on; nothing in passing', async () => {
    const x = await up(`${HOME}?sl-component=nowhere`, { as: { 'site/read': { json: { have: true, pages: 4 } } } });
    await x.$('.nx-gone').waitFor({ timeout: T(20) });
    must(/No “nowhere” on this page\./.test(await x.$('.nx-gone').innerText()) && !(await x.$('.toastwrap').innerText()).trim(), 'the block', await x.$('.nx-gone').innerText());
    await x.$('.nx-gone .nx-go').click();
    await x.is('site');
    await x.read();
  });

  await step('signed out by the host while the site is up: nothing of it goes on', async () => {
    const x = await up(null, { globals: { __SL_MANUAL: true } });
    await x.page.goto(`${x.api}${HOME}?sl-system`);
    for (const f of ['capture.js', 'overlay.js']) await x.page.addScriptTag({ url: `${x.api}/${f}` });
    let go;
    x.s.as['design/foundation'] = async () => { await new Promise((ok) => { go = ok; }); return { status: 401, json: { error: 'Sign in to use Stardust.' } }; };
    await x.page.evaluate((api) => { window.Stardust.mount({ api, mode: 'viewer', auth: 'forwarded', ui: 'next' }); }, x.api);
    await x.page.locator('.nx-stand').waitFor({ timeout: T(20) });
    for (let i = 0; i < 100 && !go; i += 1) await x.page.waitForTimeout(50);
    go();
    await x.page.locator('.nx-stand').waitFor({ state: 'detached', timeout: T(10) });
    const n = x.s.asked.length;
    await x.page.waitForTimeout(300);
    must(x.s.asked.length === n, 'nothing asked after it', x.s.routes());
  });

  await step('the light theme, and a request under way when the board is left', async () => {
    const x = await up(`${HOME}?sl-system`, { local: { 'sl:theme': 'light' } });
    await x.read();
    await x.drawn();
    await h.shot('light', x.page);
    let go;
    x.s.as['design/draft/ask'] = async () => { await new Promise((ok) => { go = ok; }); return null; };
    await x.ask('Deeper');
    for (let i = 0; i < 100 && !go; i += 1) await x.page.waitForTimeout(50);
    await x.page.keyboard.press('Escape');
    await x.$(FIELD).evaluate((e) => e.blur());
    await x.page.keyboard.press('b');
    await x.is('board');
    go();
    await x.page.waitForTimeout(500);
    must((await x.where()).view === 'board' && await x.words() === '' && await x.page.evaluate(() => !document.querySelector('.sl-sys-system, .nx-stand, .nx-area')), 'nothing of it on another board', await x.words());
    await x.page.locator('.sl-cv-bar [data-nx-site]').click();
    await x.until(() => window.__slNext.where().state === 'Draft of the system · 1 change');
  });
};
