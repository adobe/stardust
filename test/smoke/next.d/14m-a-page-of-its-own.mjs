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
// A new page is no variant of the page it was asked from; saved on a branch (another origin, which a board cannot read), it and a variant stay whole.
import { NEWPAGE_SPACE, PAGES_SPACE } from '../harness.mjs';
import { SEEDED_NEWPAGE } from '../seed-pages.mjs';
import { QUOTE, boardKit, must } from '../next-board.mjs';
import { EXT, extension } from '../next-ext.mjs';

export default async (h) => {
  const { step, up } = boardKit(h);
  const NP = `newpage:${SEEDED_NEWPAGE.thread}`;
  // the same server under its other name: another origin, as a branch is
  const FAR = h.api.replace('127.0.0.1', 'localhost');
  const see = (x, id) => x.page.evaluate((i) => {
    const el = document.querySelector(`.sl-bd-node[data-id="${i}"]`);
    const fr = el.querySelector('.box iframe:last-of-type');
    let doc = null;
    try { doc = fr.contentDocument; } catch {}
    const port = (k) => { const p = el.querySelector(`.sl-bd-port.${k}`); return !!p && !p.hidden; };
    return { text: doc?.querySelector('main')?.innerText || null, top: el.dataset.top === '1', h: el.querySelector('.box').offsetHeight, ports: [port('in'), port('out')], icon: el.querySelector('.sl-bd-lbl svg').innerHTML, x: el.offsetLeft, right: el.offsetLeft + el.offsetWidth };
  }, id);
  const wires = (x) => x.page.evaluate(() => document.querySelectorAll('.sl-bd-wires path').length);

  await step('a new page stands on its own: no line to the page it was asked from, a page\'s icon, nothing to compare it with', async () => {
    const x = await up('/blocks?sl-variants', { space: NEWPAGE_SPACE });
    await x.until((n) => !!document.querySelector(`.sl-bd-node[data-id="${n}"]`), NP);
    await x.until((n) => /A seeded new page/.test(document.querySelector(`.sl-bd-node[data-id="${n}"] iframe`)?.contentDocument?.querySelector('main')?.innerText || ''), NP);
    const [root, np] = [await see(x, 'page:/blocks'), await see(x, NP)];
    must(await wires(x) === 0 && !np.ports.includes(true) && !root.ports.includes(true), 'no line, no dots', [await wires(x), np.ports, root.ports]);
    must(np.icon === root.icon, 'a page\'s icon', np.icon);
    await x.pick(NP);
    const tools = await x.page.evaluate(() => [...document.querySelectorAll('.sl-bd-tools [data-t]')].map((b) => b.dataset.t));
    must(tools.includes('open') && !tools.includes('compare'), 'its tools', tools);
    await h.shot('14m-own', x.page);
  });

  await step('saved on a branch, a new page is drawn whole on the board, now and after a load', async () => {
    const written = { url: `${FAR}/tall`, branch: 'sl-that', at: new Date().toISOString() };
    const whole = (n) => { try { return /A seeded new page/.test(document.querySelector(`.sl-bd-node[data-id="${n}"] .box iframe:last-of-type`).contentDocument.querySelector('main').innerText); } catch { return false; } };
    const goes = { confirmWrites: () => ({ grant: 'g1' }), writeCode: () => ({ branch: 'sl-that', left: [] }), writeDocument: () => ({ written: true }), preview: (o) => ({ urls: { [o.paths[0]]: written.url }, left: [] }) };
    const x = await up('/blocks?sl-variants', { space: NEWPAGE_SPACE, ...EXT, data: async (z) => { await extension(z, goes); await z.ctx.route('**/api/page/written', (q) => q.fulfill({ json: { written } })); } });
    await x.board();
    await x.until(whole, NP);
    await x.page.waitForTimeout(1500);
    const was = await see(x, NP);
    await x.page.evaluate(() => { document.querySelector('.sl-bd-node[data-id^="newpage:"] iframe').contentWindow.t_same = true; });
    await x.open();
    await x.pick(NP);
    await x.$('.nx-card.open').locator('.nx-need, .nx-frame').last().getByRole('button', { name: 'Save to the site', exact: true }).click();
    await x.until((n) => window.__slBoard.nodes().find((y) => y.id === n)?.state === 'saved', NP);
    await x.page.waitForTimeout(1500);
    const now = await see(x, NP);
    must(now.text === was.text && !now.top && Math.abs(now.h - was.h) < 3, 'as it was before the save', [was, now]);
    must(await x.page.evaluate(() => document.querySelector('.sl-bd-node[data-id^="newpage:"] .box iframe:last-of-type').contentWindow.t_same === true), 'its frame was not loaded again', null);
    const icon = await x.$('.nx-card.open .nx-ti svg').first().innerHTML();
    must(icon === (await see(x, 'page:/blocks')).icon, 'its card has a page\'s icon too', icon);
    await h.shot('14m-saved', x.page);
    const y = await up('/blocks?sl-variants', { space: NEWPAGE_SPACE, data: (z) => z.ctx.route('**/api/identify*', async (r) => { const a = await r.fetch(); const j = await a.json(); for (const t of j.threads || []) for (const e of t.entries) if (e.newPage) e.newPage.written = written; return r.fulfill({ response: a, json: j }); }) });
    await y.until(whole, NP);
    await y.page.waitForTimeout(1500);
    const then = await see(y, NP);
    must(!then.top && Math.abs(then.h - was.h) < 3 && (await y.nx('board')).frames.some((f) => f.name), 'the same after a load', [was, then]);
  });

  await step('a variant saved on a branch is drawn whole too; one whose draft is gone shows its own address', async () => {
    const save = (y) => { y.world.saved['vs_aaaaa1/quote-first'] = `${FAR}/tall`; };
    const x = await up('/blocks?sl-variants', { space: PAGES_SPACE, data: save });
    await x.until((n) => { try { return document.querySelector(`.sl-bd-node[data-id="${n}"] .box iframe:last-of-type`).contentDocument.querySelector('main').innerText.length > 20; } catch { return false; } }, QUOTE);
    must(!(await see(x, QUOTE)).top, 'read and measured', await see(x, QUOTE));
    const y = await up('/blocks?sl-variants', { space: PAGES_SPACE, data: async (z) => { save(z); await z.ctx.route('**/api/variants/doc*', (r) => r.fulfill({ status: 404, json: { error: 'gone' } })); } });
    await y.until(([n, far]) => document.querySelector(`.sl-bd-node[data-id="${n}"] .box iframe:last-of-type`)?.src.startsWith(far), [QUOTE, FAR]);
  });
};
