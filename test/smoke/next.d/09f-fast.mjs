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
// The site's board draws each page once and takes every picture of it from that load; what was drawn stays when the board is left, and is there at
// once on the way back; an old one is drawn again behind what is shown; a section's own style is drawn as that section.
import { HOME, must, siteKit } from '../next-site.mjs';

const SITE = `${HOME}?sl-system`;

export default async (h) => {
  const { step, up } = siteKit(h);
  const watch = (x) => {
    x.loads = [];
    x.page.on('request', (r) => { if (r.isNavigationRequest() && r.frame() !== x.page.mainFrame() && /^http/.test(r.url())) x.loads.push(new URL(r.url()).pathname); });
    x.drawn = () => x.until(() => { const n = (window.__slBoard?.state.model || []).filter((m) => ['ptype', 'sblock'].includes(m.kind)); return n.length > 2 && n.every((m) => { const e = document.querySelector(`.sl-bd-node[data-id="${CSS.escape(m.id)}"]`); return e && (e._still || e._live || e.classList.contains('failed')); }) && !document.querySelector('.nx-src'); });
    x.urls = () => x.page.evaluate(() => [...new Set(window.__slBoard.state.model.filter((m) => ['ptype', 'sblock'].includes(m.kind)).map((m) => new URL(m.url).pathname))]);
    return x;
  };

  await step('one load for each page, however many of its parts are on the board', async () => {
    const x = watch(await up(HOME));
    await x.page.keyboard.press('b');
    await x.is('board');
    await x.page.waitForTimeout(500);
    x.loads.length = 0;
    await x.page.locator('.nx-crumbs [data-nx-site]').click();
    await x.is('site');
    await x.drawn();
    const urls = await x.urls();
    const many = await x.page.evaluate(() => window.__slBoard.state.model.filter((m) => ['ptype', 'sblock'].includes(m.kind)).length);
    const twice = x.loads.filter((u, i) => x.loads.indexOf(u) !== i);
    must(many > urls.length && !twice.length, 'each page once', { many, urls, loads: x.loads });

    // left and come back to: the same frames, nothing loaded
    await x.page.evaluate(() => { for (const e of document.querySelectorAll('.sl-bd-node[data-id]')) e.__was = true; });
    const n = x.loads.length;
    await x.page.goBack();
    await x.until(() => window.__slNext.where().view !== 'site' && !window.__slNext.moving());
    must(!(await x.page.evaluate(() => document.querySelector('.sl-bd-node[data-id^="ptype:"]'))), 'not on the other board');
    await x.page.goForward();
    await x.until(() => document.querySelectorAll('.sl-bd-node[data-id^="sblock:"]').length > 1);
    const back = await x.page.evaluate(() => [...document.querySelectorAll('.sl-bd-node[data-id^="ptype:"], .sl-bd-node[data-id^="sblock:"]')].map((e) => ({ id: e.dataset.id, was: !!e.__was, words: e._still?.contentDocument?.body?.innerText.trim().length || 0 })));
    must(back.length === many && back.every((b) => b.was && b.words), 'the same frames, drawn', back);
    await x.page.waitForTimeout(1500);
    must(x.loads.length === n, 'and nothing loaded for them', x.loads.slice(n));

    // older than a minute: shown as it was, drawn again behind it
    await x.page.evaluate(() => { for (const e of document.querySelectorAll('.sl-bd-node[data-id^="ptype:"]')) e._at -= 120000; });
    await x.page.goBack();
    await x.until(() => window.__slNext.where().view !== 'site' && !window.__slNext.moving());
    await x.page.goForward();
    await x.until(() => document.querySelector('.sl-bd-node[data-id^="ptype:"]')?._still);
    await x.until(() => [...document.querySelectorAll('.sl-bd-node[data-id^="ptype:"]')].every((e) => Date.now() - e._at < 60000));
    must(x.loads.length > n && (await x.page.evaluate(() => [...document.querySelectorAll('.sl-bd-node[data-id^="ptype:"]')].every((e) => e._still && !e.classList.contains('failed')))), 'drawn again', x.loads.slice(n));
  });

  await step('a section\'s own style is drawn as that section; one that is nowhere is said soon', async () => {
    const x = watch(await up(SITE, { as: { site: { pageTypes: [], pageTypesFrom: 'none', blocks: [{ name: 'section', title: 'Section', design: false, where: [HOME] }, { name: 'cards', title: 'Cards', design: false, where: [HOME] }, { name: 'nowhere', title: 'Nowhere', design: false, where: [HOME] }] } } }));
    await x.until(() => document.querySelector('.sl-bd-node[data-id="sblock:nowhere"].failed'), 12000);
    await x.until(() => document.querySelector('.sl-bd-node[data-id="sblock:section"]')?._still);
    const words = await x.page.evaluate(() => document.querySelector('.sl-bd-node[data-id="sblock:section"]')._still.contentDocument.querySelector('main').innerText.trim());
    must(words.length > 3, 'its words', words);
    await h.shot('section', x.page);
  });
};
