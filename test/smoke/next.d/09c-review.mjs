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
// Step 9, the navigator's review: what an address or a page's own script may never start, whose comment a new block's request goes into, words
// that survive a load, lists that say what they know, a run whose board was left.
import { BLOCKS, FIELD, HOME, must, same, siteKit } from '../next-site.mjs';

const LIST = Array.from({ length: 120 }, (_, i) => ({ path: i ? `/harbour/log/day-${i}` : HOME, title: i ? `Day ${i}` : 'Harbour Goods', read: true }));
const listed = ({ from = 0 }) => ({ json: { pages: LIST.slice(from, from + 50), total: LIST.length, complete: true, mapped: true } });
const AS = { 'site/pages': listed, 'site/progress': { json: { unsaved: [], saved: [], partial: false } }, 'design/blocks': { json: { site: 'made/up', blocks: BLOCKS } } };
const NAV = '.nx-nav';

export default async (h) => {
  const { T } = h;
  const kit = siteKit(h);
  const { step } = kit;
  const up = async (where, { as = {}, ...more } = {}) => {
    const x = await kit.up(null, { as: { ...AS, ...as }, ...more });
    x.act = (act) => x.ctx.route('**/api/ask/route', (r) => r.fulfill({ json: { act: { ...act, text: r.request().postDataJSON().text } } }));
    x.began = () => x.work.filter((w) => !['define/actions', 'ask/route', 'design/draft/board', 'design/draft/coverage', 'design/draft/pages', 'design/draft/says', 'design/draft/removed'].includes(w));
    x.replies = [];
    x.page.on('request', (r) => { if (/\/api\/reply$/.test(r.url())) x.replies.push(r.postDataJSON()); });
    x.sent = async (n) => { for (let i = 0; i < 100 && x.replies.length < n; i += 1) await x.page.waitForTimeout(50); return x.replies.length; };
    x.block = (name) => x.until((n) => new URLSearchParams(location.search).get('sl-component') === n && !!document.querySelector(`.sl-bd-node[data-id="block:${n}"] [data-block-name="${n}"]`) && !window.__slNext.moving(), name);
    x.nl = async () => (await x.page.locator('.nx-nl').innerText()).replace(/\s+/g, ' ');
    if (where) await x.visit(where);
    return x;
  };
  const threads = (x) => x.page.evaluate(() => window.__stardustLive.state.threads.map((t) => ({ id: t.id, asks: t.entries.filter((e) => e.author === 'designer').map((e) => e.text) })));

  await step('a request in an address starts nothing, whatever its form: another order, after its #, a count, its name written in another way', async () => {
    const x = await up(HOME);
    const forms = [
      ['?sl-component=quote&sl-n=2&sl-ask=Do+it+now', 'quote'],
      ['?sl-new-block&sl-n=2&sl-ask=Do+it+now', ''],
      ['?sl-ask=Do+it+now#sl-component=quote', 'quote'],
      ['#sl-component=quote&sl-ask=Do+it+now', 'quote'],
      ['#sl-new-block&sl-ask=Do+it+now', ''],
      ['?sl-component=quote&sl%2Dask=Do+it+now&sl-n=1&sl-out=define', 'quote', ''],
      ['?sl-variants&sl-n=2&sl-ask=Do+it+now', null],
      ['?sl-system&sl-n=2&sl-ask=Do+it+now', null],
    ];
    for (const [form, name, words = 'Do it now'] of forms) {
      await x.visit('/blank').catch(() => {});
      await x.visit(`${HOME}${form}`);
      await x.until(() => window.__slNext.where().view !== 'full' && !window.__slNext.moving());
      await x.page.waitForTimeout(700);
      const u = new URL(x.page.url());
      const at = new URLSearchParams(u.search);
      must(!x.began().length, `nothing went: ${form}`, x.began());
      must(await x.words() === words && !/sl(-|%2D)(ask|n|out)=/i.test(u.href) && !/sl-/.test(u.hash), `in the ask, and out of the address: ${form}`, [await x.words(), u.href]);
      if (name !== null) must(name ? at.get('sl-component') === name : at.has('sl-new-block'), `its own address: ${form}`, u.href);
      await x.$(FIELD).fill('');
    }
  });

  await step("a page's own script presses nothing of ours: the tools of a frame, a menu's rows, an option, a key", async () => {
    const x = await up(`${HOME}?sl-variants`);
    await x.is('board');
    await x.page.evaluate((home) => sessionStorage.setItem(`sl:todo:page:${home}`, JSON.stringify([{ key: 'k1', block: 'quote', name: 'Quote', what: 'Shorter quotes', href: `${home}?sl-component=quote&sl-ask=${encodeURIComponent('Shorter quotes')}` }])), HOME);
    await x.visit(`${HOME}?sl-variants`);
    await x.is('board');
    await x.page.evaluate(() => window.__slBoard.render());
    await x.until(() => window.__slBoard.nodes().some((n) => n.state === 'making'));
    await x.page.evaluate(() => window.__slBoard.select(window.__slBoard.nodes().find((y) => y.state === 'making').id));
    await x.page.evaluate(() => {
      const b = document.querySelector('.sl-bd-tools [data-t="open"]');
      b.click();
      b.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }));
      document.querySelector('.sl-bd-tools [data-t="del"]').click();
    });
    await x.page.waitForTimeout(500);
    must((await x.where()).view === 'board' && !x.began().length && await x.page.evaluate(() => window.__slBoard.nodes().some((n) => n.state === 'making')), 'a frame\'s tools', [x.began(), await x.where()]);
    // the page's frame: its menu, opened by a person, its rows pressed by a script
    await x.page.evaluate(() => window.__slBoard.select(window.__slBoard.nodes()[0].id));
    await x.page.locator('.sl-bd-tools [data-t="more"]').click();
    await x.page.locator('.sl-bd-menu').waitFor();
    await x.page.evaluate(() => { for (const b of document.querySelectorAll('.sl-bd-menu button')) b.click(); });
    await x.page.waitForTimeout(200);
    must(await x.page.locator('.sl-bd-menu').count() === 1 && !x.began().length, 'a menu\'s rows', x.began());
    await x.page.keyboard.press('Escape');
    // by a person, the same tool works
    await x.page.evaluate(() => window.__slBoard.select(window.__slBoard.nodes().find((y) => y.state === 'making').id));
    await x.page.locator('.sl-bd-tools [data-t="open"]').click();
    await x.block('quote');
    must(await x.sent(1) === 1, 'by hand: once', x.began());
    // our own presses still work behind the gate: the file of what Stardust remembers comes down
    await x.page.evaluate(() => window.__slMemory.open());
    const [file] = await Promise.all([x.page.waitForEvent('download', { timeout: 5000 }), x.page.locator('#stardust-host .xmem [data-m="export"]').click()]);
    must(/^stardust-memory-.*\.json$/.test(file.suggestedFilename()), 'the export', file.suggestedFilename());
    await x.page.evaluate(() => window.__slMemory.close());
    // a real key still does its work: B, out of a block's board
    await x.$(FIELD).evaluate((e) => e.blur());
    await x.page.keyboard.press('b');
    await x.until(() => !/sl-component/.test(location.search));
  });

  await step('a second new block has a comment of its own; what is said while one is made stays in its own; the first one, done, does not take the board', async () => {
    const x = await up(HOME, { as: {} });
    await x.page.evaluate(() => localStorage.setItem('sl:nx-one-way', '1')); // (two ways at once: 14k)
    await x.is('full');
    await x.act({ output: 'block', named: false, block: 'tides', fresh: true });
    // what the server's model answers: held, one by one, by the words
    const held = [];
    await x.ctx.route('**/api/reply', async (r) => {
      const b = r.request().postDataJSON();
      const name = await new Promise((ok) => { held.push({ b, go: ok }); });
      const at = new Date().toISOString();
      const entry = { id: `e_${name}`, author: 'stardust', at, text: 'Made.', proposal: { id: `p_${name}`, ops: [], shown: true, reach: { level: 'new-block' }, block: { name, title: name, css: `.${name}{color:rgb(1, 2, 3)}`, js: 'export default function decorate() {}', sample: `<div class="${name}"><div><div>The ${name}</div></div></div>`, contract: {} } } };
      const thread = { id: b.threadId, kind: 'designer', selector: '#sl-cv-new', createdAt: at, entries: [{ id: `d_${name}`, author: 'designer', at, text: b.text }, entry] };
      await r.fulfill({ contentType: 'text/event-stream', body: `data: ${JSON.stringify({ type: 'result', thread, entry })}\n\n` }).catch(() => {});
    });
    await x.ask('A block with the tides');
    await x.until(() => document.getElementById('sl-cv-new') && window.__stardustLive.state.threads.length === 1);
    must(await x.sent(1) === 1, 'the first', x.began());
    await x.ask('And with the moon');
    await x.page.waitForTimeout(500);
    must((await threads(x)).length === 1, 'said while it is made: the same comment', await threads(x));
    await x.nav();
    await x.page.locator(`${NAV} [data-n="new"]`).click();
    await x.until(() => !!document.getElementById('sl-cv-new') && !window.__slNext.moving());
    must(await x.words() === '', 'an empty ask', await x.words());
    await x.ask('A block with the ferries');
    must(await x.sent(2) === 2, 'the second', [x.began(), await threads(x), await x.words(), await x.where(), await x.page.evaluate(() => window.__slNext.ask())]);
    const l = await threads(x);
    must(l.length === 2 && x.replies[0].threadId !== x.replies[1].threadId && !x.replies[1].active?.length, 'two comments', [l, x.replies.map((r) => [r.threadId, r.active])]);
    await h.shot('second-new', x.page);
    held[0].go('tides');
    await x.until((id) => window.__stardustLive.state.threads.find((t) => t.id === id)?.entries.some((e) => e.proposal), l[0].id);
    await x.page.waitForTimeout(500);
    must(await x.page.evaluate(() => /sl-new-block/.test(location.search) && !!document.getElementById('sl-cv-new')), 'the first, done, leaves this board as it is', x.page.url());
    // what waited in the first one's comment goes there now, for that block
    must(await x.sent(3) === 3 && x.replies[2].threadId === l[0].id && x.replies[2].reach?.newBlock?.name === 'tides', 'the one that waited', [x.replies[2]?.threadId, x.replies[2]?.reach]);
    held[1].go('ferries');
    await x.until(() => new URLSearchParams(location.search).get('sl-component') === 'ferries' && window.__slBoard.nodes().some((n) => n.id === 'block:ferries'));
    // a direction of it, and later a variant asked of that direction: each frame has the card of the request that made it
    await x.page.evaluate(() => {
      const S = window.__stardustLive.state;
      const at = new Date().toISOString();
      const block = (looks) => ({ name: 'ferries-wide', title: 'Wide', direction: { of: 'ferries', title: 'Wide', slug: 'wide' }, css: '.ferries-wide{color:red}', js: 'export default function decorate() {}', sample: '<div class="ferries-wide"><div><div>Wide</div></div></div>', contract: { looks } });
      const put = (id, looks) => S.threads.push({ id, kind: 'designer', selector: '.ferries', createdAt: at, entries: [{ id: `d_${id}`, author: 'designer', at, text: id }, { id: `e_${id}`, author: 'stardust', at, text: 'Made.', proposal: { id: `p_${id}`, ops: [], shown: true, reach: { level: 'new-block' }, block: block(looks) } }] });
      put('t_wide', []);
      put('t_calm', [{ class: 'calm', name: 'calm' }]);
      window.Stardust.use({ name: 'next-draw-made', setup: (kit) => { kit.render(); return {}; } });
    });
    await x.until(() => window.__slBoard.nodes().some((n) => n.id === 'look:ferries-wide:calm'));
    const cards = await x.page.evaluate(() => Object.fromEntries(window.__slNext.board().frames.map((f) => [f.id, f.card])));
    must(cards['block:ferries-wide'] === 't_wide' && cards['look:ferries-wide:calm'] === 't_calm', 'the request that made each', cards);
  });

  await step('words on their way to a block\'s board survive a load: they are in the ask again, and are not sent', async () => {
    let hold = null;
    const x = await up(HOME, { as: { 'design/blocks': async () => { if (hold) await hold; return AS['design/blocks']; } } });
    await x.is('full');
    await x.act({ output: 'block', named: false, block: 'tides', fresh: true });
    let go;
    hold = new Promise((ok) => { go = ok; });
    await x.ctx.route('**/api/elements', async (r) => { await hold; await r.continue().catch(() => {}); });
    await x.ask('A block with the tides');
    await x.until(() => /sl-new-block/.test(location.search));
    await x.page.waitForTimeout(200);
    must(await x.page.evaluate(() => window.__slNext.ask().words !== undefined), 'the ask is there', null);
    const kept = await x.page.evaluate(() => location.pathname + location.search);
    hold = null;
    go();
    await x.ctx.unroute('**/api/elements');
    must(!x.replies.length, 'not sent yet', x.began());
    await x.visit(kept);
    await x.is('board');
    await x.until(() => document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-ask textarea')?.value === 'A block with the tides');
    await x.page.waitForTimeout(400);
    must(!x.replies.length, 'and not sent by itself', x.began());
  });

  await step('"on no page" is said only when the pages were read; when they could not be, it says so, with Try again, and tries again', async () => {
    let ok = false;
    const site = { mapped: false, pages: { read: 0, known: 0, whole: false, fresh: false }, blocks: BLOCKS.map((b) => ({ ...b, where: [] })), pageTypes: [] };
    const x = await up(HOME, { as: { site, 'site/read': () => (ok ? { json: { have: true, pages: 4 } } : { status: 403, json: { error: 'No.' } }) } });
    await x.is('full');
    await x.page.keyboard.press('b');
    await x.is('board');
    await x.nav();
    must(!/on no page/.test(await x.nl()), 'not while they are read', await x.nl());
    await x.until(() => /pages could not be read/.test(document.querySelector('.nx-nl')?.textContent));
    must(!/on no page/.test(await x.nl()) && await x.page.locator(`${NAV} .nx-nr.dim`).count() === 0, 'nor after', await x.nl());
    ok = true;
    delete x.s.as.site;
    await x.page.locator(`${NAV} [data-g="here"] [data-n="again"]`).click();
    await x.until(() => /2 pages/.test(document.querySelector('.nx-nl [data-g="here"]')?.textContent));
    must(!/could not be read/.test(await x.nl()), 'read again', await x.nl());
  });

  await step('a list that could not be read has its Try again, and so has a search of the pages', async () => {
    let bad = true;
    const pages = (b) => (bad ? { status: 403, json: { error: 'No.' } } : listed(b));
    const x = await up(HOME, { as: { 'site/pages': pages, 'design/foundation': () => (bad ? { status: 403, json: { error: 'No.' } } : null) } });
    await x.is('full');
    await x.page.keyboard.press('b');
    await x.is('board');
    await x.nav();
    await x.until(() => /They could not be read/.test(document.querySelector('.nx-nl')?.textContent));
    await x.page.locator(`${NAV} .nx-nf input`).fill('rope');
    await x.until(() => /The site’s pages could not be read/.test(document.querySelector('.nx-nl')?.textContent));
    bad = false;
    await x.page.locator(`${NAV} [data-g="pages"] [data-n="again"]`).click();
    await x.until(() => !/could not be read/.test(document.querySelector('.nx-nl').textContent) && !!document.querySelector('.nx-nl [data-g="pages"] [data-n="page"]'));
  });

  await step('"As found" is taken also while something is being made; the design one had open is let go only when it is pressed', async () => {
    const x = await up(HOME, { drafts: ['Calmer'], local: { 'sl:project:127.0.0.1': 'ds_made01', 'sl:project:localhost': 'ds_made01' } });
    await x.visit(`${HOME}?sl-system=ds_made01`);
    await x.is('site');
    await x.sites();
    await x.page.evaluate(() => { window.__slNext.acts.busy = true; });
    const kept = () => x.page.evaluate(() => localStorage.getItem(`sl:project:${location.hostname}`));
    must(await kept() === 'ds_made01', 'kept until then', await kept());
    await x.page.locator('.sl-bd-menu [data-m="found"]').click();
    await x.until(() => window.__slNext.site()?.state === 'found');
    must((await x.where()).on === 'system:site' && await kept() === null, 'taken: as found from now on', [await x.where(), await kept()]);
  });

  await step('Details of a block that could not be drawn says so; the cursor stays on the row that was pressed, in its own list, also on another board', async () => {
    const x = await up(`${HOME}?sl-component=ticker`);
    await x.until(() => /ticker/.test(document.querySelector('#stardust-host').shadowRoot.textContent) && !window.__slNext.moving());
    await x.page.keyboard.press('ControlOrMeta+.');
    await x.until(() => document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-det'));
    const det = () => x.$('.nx-det').innerText();
    must(!/Reading the block/.test(await det()) && /could not be drawn/.test(await det()), 'said', await det());
    await x.visit(HOME);
    await x.is('full');
    await x.page.keyboard.press('b');
    await x.is('board');
    await x.nav();
    await x.until(() => document.querySelector('.nx-nl [data-g="here"] [data-i="quote"]'));
    const at = () => x.page.evaluate(() => { const a = document.activeElement; return `${a?.closest('section')?.dataset.g || ''}:${a?.dataset?.i || a?.tagName}`; });
    await x.page.locator('.nx-nl [data-g="here"] [data-i="quote"]').focus();
    await x.page.keyboard.press('Enter');
    await x.block('quote');
    await x.page.waitForTimeout(500);
    must(await at() === 'here:quote', 'from the page\'s board', await at());
    await x.page.locator('.nx-nl [data-g="here"] [data-i="cards"]').focus();
    await x.page.keyboard.press('Enter');
    await x.block('cards');
    await x.page.waitForTimeout(500);
    must(await at() === 'here:cards', 'from a block\'s', await at());
    // from the site, where the same block stands in the one list there is
    await x.visit(`${HOME}?sl-system`);
    await x.is('site');
    await x.until(() => document.querySelector('.nx-nl [data-g="blocks"] [data-i="quote"]'));
    await x.page.locator('.nx-nl [data-g="blocks"] [data-i="quote"]').focus();
    await x.page.keyboard.press('Enter');
    await x.block('quote');
    await x.page.waitForTimeout(500);
    must(await at() === 'here:quote', 'from the site\'s', await at());
  });

  await step('a run that ends when another block is on the board is not looked at there, and says so; it is once its own board is open again', async () => {
    const tweak = (s) => {
      const a = 'async function cvReview(t, made, at, round = 1) {';
      const b = 'if (!BR || forwardedOut) return;\n    NX.later[t.id] = made;';
      if (!s.includes(a) || !s.includes(b)) throw new Error('the lines this step watches are not there');
      return s.replace(a, `${a} (window.t_looks ||= []).push([made, at, CV.sw || 0]);`).replace(b, 'NX.later[t.id] = made;').replace('if (!BR || !CV.on || !CV.b || forwardedOut) return; const I = CV.b.instances;', 'if (!CV.on || !CV.b || forwardedOut) return; (window.t_really ||= []).push(CV.id); const I = CV.b.instances;');
    };
    const x = await up(null);
    await x.ctx.route('**/overlay.js*', async (r) => { const res = await r.fetch(); await r.fulfill({ response: res, body: tweak(await res.text()) }); });
    await x.visit(`${HOME}?sl-component=quote`);
    await x.block('quote');
    await x.ask('Make every quote larger zz-larger');
    await x.sent(1);
    await x.nav();
    await x.page.locator('.nx-nl [data-g="here"] [data-i="cards"]').click();
    await x.block('cards');
    await x.until(() => !Object.keys(window.__stardustLive.state.working).length && window.t_looks);
    await x.page.waitForTimeout(300);
    must(!(await x.page.evaluate(() => window.t_really)), 'not there', await x.page.evaluate(() => [window.t_looks, window.t_really]));
    await x.$('.nx-card').filter({ hasText: 'Quote' }).first().click();
    await x.until(() => /Stardust has not looked at the result yet/.test(document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-card.open')?.textContent));
    await h.shot('not-looked', x.page);
    must(x.replies.length === 1, 'nothing else was asked', x.replies.length);
    await x.nav();
    await x.page.locator('.nx-nl [data-g="here"] [data-i="quote"]').click();
    await x.block('quote');
    await x.until(() => window.t_really);
    must(same(await x.page.evaluate(() => window.t_really), ['quote']), 'on its own board', await x.page.evaluate(() => [window.t_looks, window.t_really]));
    must(!/has not looked at the result/.test(await x.$('.nx-panel').innerText()), 'and no longer said', await x.$('.nx-panel').innerText());
  });

  await step("the page's consent banner and its scroll lock are as they were after the site and after a block, and so are those that come later", async () => {
    const x = await up(HOME);
    await x.is('full');
    const banner = (id) => x.page.evaluate((i) => { const b = document.createElement('div'); b.id = i; b.textContent = 'Cookies?'; b.style.cssText = 'position:fixed;left:0;bottom:0;padding:20px;background:#fff'; document.body.append(b); document.body.classList.add('ot-overflow-hidden'); document.body.style.overflow = 'hidden'; }, id);
    const state = () => x.page.evaluate(() => ({ banners: ['onetrust-banner-sdk', 'didomi-host'].map((i) => document.getElementById(i)?.offsetHeight > 0), lock: document.body.classList.contains('ot-overflow-hidden') && document.body.style.overflow === 'hidden' }));
    await banner('onetrust-banner-sdk');
    await x.page.keyboard.press('b'); await x.page.waitForFunction(() => window.__slNext.where().view === 'board' && !window.__slNext.moving()); await x.page.locator('.nx-crumbs [data-nx-site]').click();
    await x.is('site');
    must(same((await state()).banners, [false, false]), 'not over the board', await state());
    await x.page.goBack();
    await x.is('board');
    await x.page.goBack();
    await x.is('full');
    must(same(await state(), { banners: [true, false], lock: true }), 'after the site', await state());
    await x.page.keyboard.press('b');
    await x.is('board');
    await x.page.locator('.sl-cv-navtg:not(.sl-cv-proptg)').click();
    await x.page.locator(`${NAV} [data-g="here"] a`, { hasText: 'Quote' }).first().click();
    await x.block('quote');
    await x.page.goBack();
    await x.is('board');
    await x.page.goBack();
    await x.is('full');
    must(same(await state(), { banners: [true, false], lock: true }), 'after a block', await state());
    await x.page.evaluate(() => { document.body.style.overflow = ''; document.body.classList.remove('ot-overflow-hidden'); });
    await banner('didomi-host');
    await x.page.waitForTimeout(150);
    must(same(await state(), { banners: [true, true], lock: true }), 'one that comes later', await state());
  });

  await step('a site that is not on Edge Delivery is not offered as the place to change its design system; when nobody knew yet, the words come back', async () => {
    const no = { status: 400, json: { error: 'A design system is read for an Edge Delivery site: this page is not on one.' } };
    const as = { 'design/site': no, 'design/drafts': no, 'design/foundation': no, 'design/draft/new': no, 'site/pages': no };
    const x = await up(HOME, { as });
    await x.is('full');
    await x.act({ output: 'design-system' });
    await x.ask('Every button green');
    await x.page.locator('#stardust-host .nx-opts button', { hasText: 'Open the site' }).click();
    await x.is('site');
    await x.until(() => { const f = document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-ask textarea'); return f.value === 'Every button green' && !f.readOnly; });
    must(/Edge Delivery/.test(await x.$('.nx-ask').innerText()), 'and why', await x.$('.nx-ask').innerText());
    await x.page.goBack();
    await x.is('full');
    await x.ask('Every button green');
    await x.$('.nx-opts').waitFor();
    const q = await x.$('.nx-q').innerText();
    must(!/Open the site/.test(q) && /Edge Delivery/.test(q) && /Change this page only/.test(q), 'known: not offered', q);
    // typed and asked about while the site is still being read; what it is comes before the answer
    let go = null;
    const y = await up(null, { as: { ...as, 'design/site': async () => { await new Promise((ok) => { go = ok; }); return no; } } });
    await y.ctx.route('**/api/ask/route', (r) => r.fulfill({ json: { ask: { key: 'which', says: 'Which one?', options: [{ id: 'a', title: 'This one' }, { id: 'b', title: 'That one' }] } } }));
    await y.visit(`${HOME}?sl-system`);
    await y.$(FIELD).waitFor();
    await y.ask('Every link blue');
    await y.$('.nx-opts').waitFor();
    for (let i = 0; i < 100 && !go; i += 1) await y.page.waitForTimeout(50);
    go();
    await y.until(() => window.__slNext.site().here);
    await y.page.locator('#stardust-host .nx-opts button', { hasText: 'This one' }).click();
    await y.until(() => document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-ask textarea').value === 'Every link blue');
  });

  await step("the first card and the state do not say that the colours were read from the site when its stylesheets did not come", async () => {
    const x = await up(`${HOME}?sl-system`, { as: { foundation: { css: { read: false, properties: 0, declarations: 0 }, foundation: { colours: [], families: [], sizes: [], missing: [], broken: [], counts: { fromTokens: 0, fromCss: 0, missing: 0, broken: 0 } } } } });
    await x.read();
    const label = async () => (await x.page.locator('.sl-sys-system .sl-bd-lbl').innerText()).replace(/\s+/g, ' ').trim();
    must(!/read from/.test(await label()) && /could not be read/.test(await label()), 'the card', await label());
    must((await x.where()).state === 'As found · its styles could not be read', 'the state', await x.where());
    x.s.as.foundation = {};
    await x.page.locator('.nx-stand [data-k="again"]').click();
    await x.until(() => window.__slNext.where().state === 'As found · read from the site');
    must(/read from the site’s styles/.test(await label()), 'and when they came', await label());
  });
};
