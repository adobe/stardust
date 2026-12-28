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
// GitHub, connected from where it is missed: what was made without the site's design system says so in one line with one button; the window's yes is
// said on the card, which offers to make it again with it; a no leaves the warning. And of the two ways of a new block none is saved unasked.
import { boardKit, must, same, sse } from '../next-board.mjs';
import { EXT, extension } from '../next-ext.mjs';
import { BLOCKS, HOME, siteKit } from '../next-site.mjs';

const UNREAD = "The site's design system (its design/ folder) could not be read: Stardust has no GitHub token for this site's repository. This block is made on the 12 custom properties the site's own CSS defines. To make it on the design system itself, add your GitHub token in the extension's options, or upload design/ (the menu's Design system), then ask again.";

export default async (h) => {
  const { step, up } = boardKit(h);
  const at = new Date().toISOString();
  const look = (cls, css) => ({ id: `e_${cls}`, author: 'stardust', text: `The ${cls} look`, at, node: `look:teaser:${cls}`, from: 'block:teaser', proposal: { id: `p_${cls}`, note: `The ${cls} look`, ops: [{ op: 'style', css }], shown: true, reach: { level: 'variant', block: 'teaser', look: { class: cls, note: `The ${cls} look` } } } });
  const TWO = (said = UNREAD) => [{ id: 'e_q', author: 'designer', text: 'Two looks of it', at }, { id: 'e_un', author: 'stardust', text: said, at, designUnread: true }, look('night', '.teaser.night { background: rgb(10, 20, 60); }'), look('dawn', '.teaser.dawn { background: rgb(250, 235, 215); }')];
  const board = async (entries, design = { state: 'no-source' }) => {
    const x = await up('/blocks?sl-component=teaser', { ...EXT, data: async (y) => {
      y.world.threads.push({ id: 't_gh', kind: 'designer', selector: 'main .teaser', offset: { x: 0.5, y: 0 }, label: 'Teaser', title: 'Teaser', createdAt: at, entries });
      y.replies = [];
      await extension(y, { design: () => design });
      await y.ctx.route('**/api/reply', (r) => { y.replies.push(r.request().postDataJSON()); return r.fulfill(sse({ type: 'done' })); });
    } });
    await x.until(() => window.__slBoard?.nodes().some((n) => n.id === 'look:teaser:dawn'));
    await x.open();
    if (!(await x.$('.nx-card.open').count())) await x.$('.nx-card [data-k=open]').first().click();
    await x.$('.nx-card.open .nx-github').waitFor({ timeout: h.T(8) }).catch(() => {});
    return x;
  };
  const said = (x) => x.$('.nx-card.open').innerText().then((t) => t.replace(/\s+/g, ' '));
  const warn = (x) => x.$('.nx-card.open .nx-github').innerText().then((t) => t.replace(/\s+/g, ' ').trim());

  await step('made without the design system: one gold line and one button on the card; a no leaves it; a yes is said there, with the way to make them again', async () => {
    const x = await board(TWO());
    must(await warn(x) === 'Made without the site’s design system Stardust needs GitHub to read it. Connect GitHub', 'the warning', await said(x));
    must(!/extension's options|custom properties|upload/.test(await said(x)), 'nothing of options or folders', await said(x));
    must(await x.$('.nx-card.open .nx-github b').evaluate((e) => getComputedStyle(e).color) === 'rgb(231, 165, 45)', 'gold', null);
    await h.shot('without', x.page);
    await x.page.evaluate(() => { window.t_connected = false; });
    await x.$('.nx-card.open [data-k=design-token]').click();
    await x.until(() => window.t_github === 1);
    await x.page.waitForTimeout(200);
    must(/^Made without/.test(await warn(x)), 'a no: as it was', await warn(x));
    await x.page.evaluate(() => { window.t_connected = true; });
    await x.$('.nx-card.open [data-k=design-token]').click();
    await x.$('.nx-card.open .nx-github[data-on]').waitFor({ timeout: h.T(6) });
    must(await warn(x) === 'GitHub connected These 2 were made without the design system. Make them again with it', 'connected', await warn(x));
    must(/GitHub connected/.test(await x.$('.nx-bar .nx-words').innerText()), 'on the toolbar too', await x.$('.nx-bar .nx-words').innerText());
    await h.shot('connected', x.page);
    await x.$('.nx-card.open [data-k=design-again]').click();
    for (let i = 0; i < 240 && !x.replies.length; i += 1) await x.page.waitForTimeout(50);
    must(x.replies[0]?.text === 'Make them again, now with the site’s design system.' && x.replies[0].threadId === 't_gh', 'asked again in the same card', [x.replies, await said(x), x.ops]);
  });

  await step('a token that cannot open the site, or is refused, says which; read again since, or a site with no design system: nothing is said', async () => {
    const x = await board(TWO("The GitHub token the extension has cannot read this site's repository (it may not be authorised for the organisation, or it is limited to other repositories): This block is made without the site's design system. Replace the token in the extension's options (GitHub: Replace). It is made on the page's styles alone."));
    must(await warn(x) === 'Made without the site’s design system The token Stardust has cannot open this site’s repository. Connect GitHub', 'which', await warn(x));
    await x.ctx.close();
    for (const e of [{ designUnread: 'was' }, { text: 'This site has no design system Stardust can read (no design/ folder in its repository). This block is made on the 12 custom properties the site\'s own CSS defines.' }]) {
      const l = TWO();
      Object.assign(l[1], e);
      const y = await board(l);
      must(await y.$('.nx-card.open .nx-github').count() === 0, 'no warning', await said(y));
      await y.ctx.close();
    }
  });

  // the two ways of a new block, both made and none picked
  const kit = siteKit(h);
  await kit.step('two ways and no pick: Versions asks which one is saved, and no save goes before the answer; the one picked goes, the other does not', async () => {
    const x = await kit.up(null, { as: { 'site/progress': { json: { unsaved: [], saved: [], partial: false } }, 'design/blocks': { json: { site: 'made/up', blocks: BLOCKS } } } });
    const saves = [];
    const made = [];
    let n = 0;
    await x.ctx.route('**/api/threads*', async (r) => { if (r.request().method() === 'POST') made.push(r.request().postDataJSON()); await r.fallback(); });
    await x.ctx.route('**/api/ask/route', (r) => r.fulfill({ json: { act: { output: 'element', text: r.request().postDataJSON().text } } }));
    const picks = [];
    await x.ctx.route('**/api/block/pick', (r) => { picks.push(r.request().postDataJSON().name); return r.fulfill({ json: { picked: picks.at(-1) } }); });
    await x.ctx.route('**/api/views/save', async (r) => { const b = r.request().postDataJSON(); if (b.kind !== 'unsaved') saves.push(b.patches.map((p) => p.id)); await r.fallback(); });
    await x.ctx.route('**/api/reply', async (r) => {
      const b = r.request().postDataJSON();
      const name = ['tides', 'moon'][n];
      n += 1;
      const twin = made.find((t) => t.twin?.n === (name === 'tides' ? 1 : 2))?.twin;
      const now = new Date().toISOString();
      const entry = { id: `e_${name}`, author: 'stardust', at: now, text: 'Made.', proposal: { id: `p_${name}`, ops: [{ op: 'style', css: `.${name}{color:red}` }], shown: true, reach: { level: 'block', block: name }, block: { name, title: name[0].toUpperCase() + name.slice(1), twin, js: '', sample: `<div class="${name}"><div><div>The ${name}</div></div></div>` } } };
      const thread = { id: b.threadId, kind: 'designer', selector: '#sl-cv-new', createdAt: now, twin, entries: [{ id: `d_${name}`, author: 'designer', at: now, text: b.text }, entry] };
      await r.fulfill({ contentType: 'text/event-stream', body: `data: ${JSON.stringify({ type: 'result', thread, entry })}\n\n` });
    });
    await x.visit(`${HOME}?sl-new-block`);
    await x.until(() => !!document.getElementById('sl-cv-new') && !window.__slNext.moving());
    await x.ask('A block with the tides');
    await x.until(() => ['block:tides', 'block:moon'].every((id) => window.__slBoard.nodes().some((y) => y.id === id)));
    await x.page.waitForTimeout(800);
    await x.$('.nx-bar [data-n=versions]').click();
    const card = x.$('.nx-vers');
    await card.locator('.nx-vtw').waitFor({ timeout: h.T(8) }).catch(async () => must(false, 'it asks', await card.innerText()));
    const words = (await card.innerText()).replace(/\s+/g, ' ');
    must(/Two ways were made: which one is saved\? Tides Moon Neither, for now/.test(words) || /Two ways were made: which one is saved\? Moon Tides Neither, for now/.test(words), 'the question', words);
    must(await card.locator('[data-vs]').evaluateAll((l) => l.length > 0 && l.every((b) => b.disabled)), 'a save waits', words);
    await h.shot('which', x.page);
    await card.locator('.nx-vtw input[value=moon]').click();
    await x.until(() => !document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-vtw'));
    must(picks.join() === 'moon' && await card.locator('[data-vs=new]').isEnabled(), 'picked', [picks, await card.innerText()]);
    await card.locator('[data-vs=new]').click();
    for (let i = 0; i < 80 && !saves.length; i += 1) await x.page.waitForTimeout(50);
    must(same(saves[0], ['p_moon']), 'the one picked alone', saves);
  });
};
