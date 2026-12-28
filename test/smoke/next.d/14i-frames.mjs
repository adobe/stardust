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
// The site's frames say they are being drawn, and show their last picture at once the next time; a block's board lists the cards of what is on it (F3).
import { PAGES_SPACE } from '../harness.mjs';
import { boardKit } from '../next-board.mjs';
import { HOME, must, siteKit } from '../next-site.mjs';

export default async (h) => {
  const { step, up } = siteKit(h);
  const SYS = `${HOME}?sl-system`;
  // each frame of the board: is it drawn, what does it say, has it an older picture
  const frames = (x) => x.page.evaluate(() => [...document.querySelectorAll('.sl-sys-ptype > .box, .sl-sys-sblock > .box')].map((b) => ({ drawn: !!b.querySelector(':scope > .still, :scope > [data-ready]'), says: getComputedStyle(b, '::after').content.replace(/"/g, ''), old: !!b.querySelector(':scope > .nx-old') && getComputedStyle(b.querySelector(':scope > .nx-old')).display !== 'none' })));

  await step('a frame not drawn yet has the mark in squares; drawn, it has none; on the next visit its last picture is there while it is drawn again', async () => {
    const x = await up(null);
    let hold = true;
    await x.ctx.route((u) => u.pathname.startsWith('/harbour'), async (r) => { if (r.request().isNavigationRequest() && r.request().frame().parentFrame()) { for (let i = 0; hold && i < 200; i += 1) await new Promise((ok) => { setTimeout(ok, 50); }); } return r.continue().catch(() => {}); });
    await x.visit(SYS);
    await x.is('site');
    await x.read();
    await x.until(() => document.querySelectorAll('.sl-sys-ptype > .box').length > 1);
    let l = await frames(x);
    await x.until(() => [...document.querySelectorAll('.sl-sys-ptype > .box, .sl-sys-sblock > .box')].every((b) => b.querySelector(':scope > .nx-dsq > canvas')));
    l = await frames(x);
    must(l.length > 2 && l.every((f) => !f.drawn && f.says === 'none' && !f.old), 'being drawn', l);
    await h.shot('14i-drawing', x.page);
    hold = false;
    await x.drawn();
    l = await frames(x);
    must(l.every((f) => f.drawn && f.says === 'none'), 'drawn', l);
    await x.page.waitForTimeout(500);
    hold = true;
    await x.visit(SYS);
    await x.is('site');
    await x.until(() => document.querySelectorAll('.nx-old').length > 1);
    l = await frames(x);
    must(l.filter((f) => f.old && !f.drawn && f.says === 'Drawing…').length > 1, 'the last picture, and that it is being drawn', l);
    await h.shot('14i-last-picture', x.page);
    // drawn with the site's own styles, as the page was, and no script of it runs
    const styled = () => x.page.evaluate(() => [...document.querySelectorAll('.nx-old')].map((o) => o.shadowRoot.querySelector('iframe')).map((f) => ({ styles: (() => { try { return f.contentDocument.styleSheets.length > 0 && [...f.contentDocument.styleSheets].every((c) => c.cssRules); } catch { return false; } })(), scripts: f.sandbox.contains('allow-scripts') || !f.hasAttribute('sandbox') })));
    await x.page.waitForTimeout(1500);
    l = await styled();
    must(l.length > 1 && l.every((f) => f.styles && !f.scripts), 'the last picture has the site\'s styles and runs nothing', l);
    hold = false;
    await x.drawn();
    l = await frames(x);
    must(l.every((f) => f.drawn && !f.old), 'drawn again: the older one is gone', l);
    must(!(await x.page.evaluate(() => document.querySelectorAll('.nx-old').length)), 'and not kept hidden');
    await x.page.waitForTimeout(500);
    must(!(await x.page.evaluate(() => document.querySelectorAll('.nx-dsq').length)), 'and no squares over it');
    // no picture was kept (a page too large for it, or one of many): the block's own squares, as tall as it is
    const tall = () => x.page.evaluate(() => [...document.querySelectorAll('.sl-sys-sblock')].map((e) => [e.dataset.node, Math.round(e.querySelector('.box').offsetHeight)]));
    const was = Object.fromEntries(await tall());
    await x.page.evaluate(() => new Promise((ok) => { const q = indexedDB.open('stardust-pictures', 1); q.onsuccess = () => { const t = q.result.transaction('p', 'readwrite'); t.objectStore('p').clear(); t.oncomplete = () => { q.result.close(); ok(); }; }; }));
    hold = true;
    await x.visit(SYS);
    await x.is('site');
    await x.until(() => document.querySelectorAll('.sl-sys-sblock > .box > .nx-dsq > canvas').length > 0);
    await x.page.waitForTimeout(400);
    const now = await tall();
    must(now.length && now.every(([id, h]) => Math.abs(h - was[id]) <= 1), 'at their true height', { was, now });
    const ink = await x.page.evaluate(() => [...document.querySelectorAll('.sl-sys-sblock > .box > .nx-dsq > canvas')].map((c) => { const { width: w, height: h } = c; const d = c.getContext('2d').getImageData(0, 0, w, h).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i]) n += 1; return { part: n / (w * h), mark: !!c._sq.mark }; }));
    must(ink.every((i) => !i.mark && i.part > 0.004), 'its own squares, not the mark', ink);
    await h.shot('14i-squares', x.page);
    hold = false;
    await x.drawn();
  });

  const board = boardKit(h);
  await board.step('a block\'s board lists the cards of what is on it, the page\'s others behind one row', async () => {
    const x = await board.up('/eds?sl-component=cards', { space: PAGES_SPACE });
    await x.board();
    await x.open();
    const ids = async () => (await x.nx('panel')).cards.map((c) => c.id);
    const row = x.$('.nx-rest');
    must(!(await row.count()), 'no other card: no row', await ids());
    await x.page.evaluate(() => { const S = window.__stardustLive.state; const t = S.threads[0]; const part = [...document.querySelectorAll('main > .section, main > div')].find((e) => !e.closest('.sl-cv-stage') && !e.querySelector('.cards') && !e.querySelector('.sl-cv-stage')); part.id = 't_elsewhere'; S.threads.push({ ...t, id: 't_away', selector: '#t_elsewhere', selectors: undefined, entries: [{ id: 'e_a', author: 'designer', text: 'Bigger', at: new Date().toISOString() }, { id: 'e_b', author: 'stardust', text: 'Bigger.', at: new Date().toISOString() }] }); });
    await x.pick('block:offer-cards');
    await row.waitFor({ timeout: h.T(5) }).catch(() => {});
    const few = await ids();
    must(few.includes('t_d') && /^\d+ changes? on the page itself$/.test(await row.innerText()), 'its own, and how many more', [few, await row.innerText()]);
    await h.shot('14i-panel', x.page);
    await row.click();
    const all = await ids();
    must(all.length === few.length + Number(/^\d+/.exec(await row.innerText())[0]), 'the others too', all);
    await row.click();
    must((await ids()).length === few.length, 'and away again', await ids());
  });
};
