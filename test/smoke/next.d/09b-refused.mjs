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
// Step 9, after the drivers of the first join: a site that refuses its pages in the boards' frames (429), what the extension reads of the design
// system before the board says what it follows, and names that do not run into the next frame's.
import { DESIGN, HOME, must, same, siteKit } from '../next-site.mjs';

const SITE = `${HOME}?sl-system`;
const GOODS = '/harbour/goods/rope';

export default async (h) => {
  const { step, up } = siteKit(h);
  // the frames' pages refused `n` times each, and how often each was asked for
  const refuse = async (x, n, only = () => true) => {
    const asked = {};
    await x.ctx.route((u) => u.pathname.startsWith('/harbour'), (r) => {
      const q = r.request();
      const { pathname } = new URL(q.url());
      if (q.resourceType() !== 'document' || q.frame() === x.page.mainFrame() || !only(pathname)) return r.fallback();
      asked[pathname] = (asked[pathname] || 0) + 1;
      return asked[pathname] > n() ? r.fallback() : r.fulfill({ status: 429, contentType: 'text/html', body: '<h1>429 Too Many Requests</h1>' });
    });
    return asked;
  };
  const mended = () => { for (let i = h.problems.length - 1; i >= 0; i -= 1) if (/429/.test(h.problems[i])) h.problems.splice(i, 1); }; // (the refusals the step asked for)

  await step('a page of the site that is refused is loaded again after a pause and said so; the others are not asked for meanwhile', async () => {
    const x = await up();
    const asked = await refuse(x, () => 1, (p) => p === GOODS);
    await x.visit(SITE);
    await x.until(() => /not answering for some of its pages, trying again/.test(window.__slNext.site().standing || ''));
    await x.drawn();
    must(asked[GOODS] >= 2 && !/answer/.test((await x.site()).standing || ''), 'there, and no longer said', [asked, await x.site()]);
    must(await x.page.evaluate((p) => [...document.querySelectorAll('.sl-sys-ptype iframe, .sl-sys-sblock iframe')].every((f) => !/429/.test(f.contentDocument?.body?.innerText || '')), GOODS), 'no frame shows the refusal', null);
    mended();
  });

  await step('the page itself refused on its board: said, a request waits for it with its words, a press loads it again, and only then is it made', async () => {
    const x = await up();
    let no = 99;
    const asked = await refuse(x, () => no, (p) => p === HOME);
    const made = [];
    await x.ctx.route('**/api/ask/route', (r) => r.fulfill({ status: 404, json: { error: 'none' } }));
    await x.ctx.route('**/api/variants/make', (r) => { made.push(r.request().postDataJSON()); return r.fulfill({ contentType: 'text/event-stream', body: 'data: {"type":"result","variants":[]}\n\n' }); });
    await x.visit(`${HOME}?sl-variants`);
    await x.is('board');
    await x.$('.nx-hint').waitFor();
    must(/The site is not answering, trying again…/.test(await x.$('.nx-hint').innerText()), 'said beside its frame', await x.$('.nx-hint').innerText());
    await x.ask('Two warmer variants');
    const wait = () => x.$('.nx-panel').innerText().then((t) => t.replace(/\s+/g, ' '));
    await x.until(() => /Waiting: 1/.test(document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-panel')?.innerText));
    must(/Two warmer variants/.test(await wait()) && /not answering, trying again/.test(await wait()) && !made.length, 'it waits', [await wait(), made]);
    await x.page.waitForFunction(() => /The site does not answer for this page\. *Try again/.test(document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-panel').innerText.replace(/\s+/g, ' ')), null, { timeout: 40000 });
    must(asked[HOME] === 4 && !made.length, 'four times, then no more', [asked, made]);
    no = 0;
    await x.$('[data-k="run-page"]').click();
    for (let i = 0; i < 200 && !made.length; i += 1) await x.page.waitForTimeout(50);
    must(made.length === 1 && made[0].outline?.length > 0, 'made, with the page as it is drawn', made);
    mended();
  });

  await step('what the extension reads with the person\'s token comes first: nothing untrue is said of the token meanwhile', async () => {
    const said = { ...DESIGN, state: 'no-source' };
    const x = await up(null, { globals: { __SL_BRIDGE: true }, as: { site: { design: said } } });
    await x.page.addInitScript(() => addEventListener('message', async (e) => {
      const d = e.data;
      if (d?.__sl !== 'req') return;
      const say = (o) => postMessage({ __sl: 'res', id: d.id, done: true, ...o }, '*');
      if (d.op?.name === 'design') { window.t_read = () => say({ result: { state: 'error', code: 'token' } }); return; }
      if (!d.url || d.binary) { say({ error: 'no extension' }); return; }
      try { const r = await fetch(d.url, d.init); say({ status: r.status, text: await r.text() }); } catch (er) { say({ error: String(er) }); }
    }));
    await x.visit(SITE);
    await x.until(() => window.t_read && document.querySelector('.sl-sys-ptype iframe'));
    const card = () => x.shadow((r) => r.querySelector('.nx-site')?.innerText || '');
    if (!(await card())) await x.page.locator('#stardust-host .nx-bar [data-n=changes]').click();
    must(/Reading the site’s design system/.test(await card()) && !(await x.site()).standing, 'not said yet', [await card(), await x.site()]);
    x.s.as.site = { design: { ...DESIGN, state: 'error', note: 'GitHub does not accept the token.' } };
    await x.page.evaluate(() => window.t_read());
    await x.until(() => window.__slNext.site().standing === 'GitHub does not accept the token.');
    must(/GitHub does not accept the token/.test(await card()) && !/no GitHub token was given/.test(await card()), 'what is true', await card());
  });

  await step('a frame\'s name gives way before what stands after it: names do not run into each other', async () => {
    const long = 'Everything for the boat and the people who sail it';
    const x = await up(SITE);
    await x.drawn();
    const over = await x.page.evaluate((t) => { const l = [...document.querySelectorAll('.sl-sys-ptype .sl-bd-lbl')].find((e) => e.querySelector('.nx-l2')); l.querySelector('.name').textContent = t; const r = (e) => e.getBoundingClientRect(); return [...l.children].filter((e) => r(e).width).map((e) => Math.round(r(e).right - r(l).right)); }, long);
    must(over.every((d) => d <= 1), 'nothing past the label', over);
  });
};
