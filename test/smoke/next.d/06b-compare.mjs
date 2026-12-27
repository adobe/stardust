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
// Step 6, after the comparison of two builds and the first runs with the real model: words in quotes, what is said of a card nobody sees, what a
// run could not do, a look whose code is saved, and how many pages a block is on.
import { PAGES_SPACE } from '../harness.mjs';
import { boardKit, must, same } from '../next-board.mjs';

export default async (h) => {
  const { step, up, RUN } = boardKit(h);

  await step('a request says that what stands in quotes is content; what a card says while it is out of sight is in the toolbar’s line', async () => {
    const line = '  /* ---------- next: the ground ---------- (docs/NEXT.md) */\n';
    const source = await (await fetch(`${h.api}/overlay.js`)).text();
    const x = await up('/blocks', { space: PAGES_SPACE, data: (y) => y.ctx.route('**/overlay.js', (r) => r.fulfill({ contentType: 'text/javascript; charset=utf-8', body: source.replace(line, () => `${line}window.t_tell = (say) => nxTell(S.threads.find((t) => nxOns(t).length), { note: say });\n`) })) });
    const sent = [];
    await x.ctx.route('**/api/ask/route', (r) => { sent.push(r.request().postDataJSON()); return r.fulfill({ status: 503, json: { error: 'Not now.' } }); });
    const seen = () => x.page.evaluate(() => `${window.__slNext.bar().words} ${document.querySelector('#stardust-host').shadowRoot.querySelector('.toastwrap')?.textContent}`);
    await x.page.evaluate(() => window.t_tell('Not kept: the page is locked.'));
    must(/Not kept: the page is locked\./.test(await seen()), 'the panel shut: said where one looks', await seen());
    await x.ask('Change the heading to "Three versions of calm"');
    for (let i = 0; i < 40 && !sent.length; i += 1) await x.page.waitForTimeout(100);
    must(sent[0]?.outsideQuotes === true, 'said', sent);
    for (let i = h.problems.length - 1; i >= 0; i -= 1) if (/ask\/route/.test(h.problems[i])) h.problems.splice(i, 1);
  });

  await step('what a run could not do stands in its card, while it goes and after; findings are counted only when it cites some; its folds stand under each other, "To review" on one line; no number after a load', async () => {
    const x = await up('/blocks?sl-variants', { space: PAGES_SPACE });
    await x.board();
    await x.act({ output: 'changed-page' });
    const r = RUN('ddddd4', 'Calmer', { names: ['Calmer page'], output: 'changed-page' });
    for (const v of r.set.variants) { delete v.cites; v.signals = '- Many leave early\n- The opening is long'; }
    await x.ask('Calmer');
    const live = x.live();
    await live.up();
    await live.say({ type: 'thread', thread: r.thread }, { type: 'design', note: 'The design system could not be read: GitHub refused the token.' });
    const ans = x.$('.nx-card.open .nx-ans');
    await ans.getByText('GitHub refused the token').waitFor();
    await live.say({ type: 'result', entry: r.plans }, { type: 'result', entry: r.made[0] }, { type: 'set', set: r.set });
    x.world.sets.push(r.set);
    x.world.threads.push(r.done());
    await live.end();
    await x.until(() => window.__slNext.run('t_ddddd4') && !window.__slNext.run('t_ddddd4').live, null, 60);
    await ans.getByText('What it rests on').waitFor();
    must(/GitHub refused the token/.test(await ans.innerText()) && !/finding/.test(await ans.innerText()), 'said, and nothing is counted', await ans.innerText());
    const tops = await ans.locator(':scope > .nx-fold').evaluateAll((l) => l.map((e) => Math.round(e.getBoundingClientRect().top)));
    must(tops.length === 2 && tops[1] - tops[0] >= 18, 'one under the other', tops);
    const stand = x.$('.nx-card.open .nx-way > .nx-stand');
    must(await stand.innerText() === 'To review' && (await stand.boundingBox()).height <= 20 && /Keep as the page/.test(await x.$('.nx-card.open .nx-way').innerText()), 'on one line', await stand.boundingBox());
    must(/Worked for \d+/.test(await x.$('.nx-card.open .nx-log').innerText()), 'its work', await x.$('.nx-card.open .nx-log').innerText());
    await h.shot('run-missed', x.page);
    await x.visit('/blocks?sl-variants');
    await x.board();
    await x.until(() => window.__slNext.panel().open);
    must(/How it was made/.test(await x.$('.nx-card.open .nx-log').innerText()) && !/Worked for|\d+ step/.test(await x.$('.nx-card.open .nx-log').innerText()), 'no other number', await x.$('.nx-card.open .nx-log').innerText());
    await x.ctx.close();
  });

  await step('a block’s board: code that is saved is said to be, with no button to save it again; how many pages it is on is the site’s number only when all were read', async () => {
    const at = new Date().toISOString();
    let made = { unsaved: [{ kind: 'block', on: 'block:offer-cards', page: { path: '/eds' }, title: 'Offer cards', at }], saved: [] };
    let site = { whole: false, read: 100 };
    const x = await up('/eds?sl-component=cards', { space: PAGES_SPACE, data: async (y) => {
      await y.ctx.route('**/api/site/progress', (r) => r.fulfill({ json: made }));
      await y.ctx.route('**/api/design/blocks', async (r) => { const j = await (await r.fetch()).json(); return r.fulfill({ json: { ...j, site: true, blocks: [{ name: 'cards', where: ['/', '/a', '/b'] }], ...site } }); });
    } });
    await x.board();
    await x.open();
    await x.pick('block:offer-cards');
    const way = x.$('.nx-card.open .nx-way');
    must(/To review/.test(await way.innerText()) && /Save for the developers/.test(await way.innerText()), 'not saved yet', await way.innerText());
    await x.until(() => /Used on 3 of the 100 pages read/.test(window.__slNext.where().state));
    made = { unsaved: [], saved: [{ ...made.unsaved[0] }] };
    site = { whole: true, read: 100 };
    await x.visit('/eds?sl-component=cards');
    await x.board();
    await x.open();
    await x.pick('block:offer-cards');
    await x.until(() => /Saved/.test(document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-card.open .nx-way')?.innerText || ''));
    must(!/Save for the|To review/.test(await way.innerText()), 'nothing to save', await way.innerText());
    await x.until(() => /Used on 3 pages/.test(window.__slNext.where().state));
  });

  await step('the chip at full size: the site’s name gives way before the page’s', async () => {
    const x = await up('/blocks', { space: PAGES_SPACE });
    const w = await x.$('.nx-where .nx-stops').evaluate((s) => {
      const b = s.querySelector('b');
      const site = s.firstElementChild;
      site.textContent = 'A site with a rather long name';
      b.textContent = 'Homepage';
      s.style.flex = 'none';
      s.style.width = '150px';
      return { page: b.scrollWidth - b.clientWidth, site: site.scrollWidth - site.clientWidth };
    });
    must(w.page <= 0 && w.site > 0, 'cut', w);
  });
};
