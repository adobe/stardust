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
// "Needs changes" asks what should change, on that draft (V2). A version says what it takes before it is saved (V1): work made on another page only
// when it is ticked, and the draft selected on the board with it.
import { PAGES_SPACE } from '../harness.mjs';
import { BOLDER, boardKit, must, same } from '../next-board.mjs';
import { hand } from '../next-hand.mjs';

const FAR = { proposalId: 'p_far1', threadId: 't_far', page: 'pg_another', level: 'block', block: 'cards', note: 'Cards with more air', ops: [{ op: 'style', css: '.cards { letter-spacing: 1px; }' }], shown: true, at: '2026-12-20T10:00:00.000Z' };

export default async (h) => {
  const { step, up } = boardKit(h);
  const { up: byHand } = hand(h, '14f');
  const far = (y) => y.page.context().route('**/api/site/changes', async (r) => { const a = await r.fetch(); const j = await a.json(); return r.fulfill({ response: a, json: { ...j, changes: [...j.changes, { ...FAR, pageUrl: `${h.api}/tall` }] } }); });
  const saves = async (x) => { const l = []; await x.page.context().route('**/api/views/save', (r) => { l.push(r.request().postDataJSON()); return r.continue(); }); return l; };
  const versions = async (x) => { await x.$('.nx-bar [data-n=versions]').click(); await x.page.waitForFunction(() => window.__slNext.versions().open, null, { timeout: h.T(8) }); };
  const takes = (x) => x.page.evaluate(() => [...document.querySelector('#stardust-host').shadowRoot.querySelectorAll('.nx-vt')].map((l) => [l.innerText.replace(/\s+/g, ' ').trim(), l.querySelector('input').checked]));

  await step('"Needs changes" opens the ask on that draft with "What should change?"; the status is kept', async () => {
    const x = await up('/blocks?sl-variants', { space: PAGES_SPACE });
    await x.board();
    await x.pick(BOLDER);
    await x.page.locator('.sl-bd-tools [data-t="review"]').click();
    await x.page.locator('.sl-bd-menu').getByText('Needs changes').click();
    await x.until(() => /What should change\?/.test(document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-ask textarea, .nx-ask [contenteditable]')?.getAttribute('placeholder') || document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-ask')?.innerText || ''));
    must(await x.page.evaluate(() => window.__slBoard.sel?.()) !== null, 'the draft stays selected', null);
    await h.shot('14f-needs-changes', x.page);
  });

  await step('work made on another page is listed and not ticked: a version leaves it out, and takes it when it is ticked', async () => {
    const x = await byHand();
    await far(x);
    await x.again();
    const sent = await saves(x);
    await x.until(() => window.__slNext);
    await x.at('.hero h1');
    await x.tell('Larger, zz-usize');
    await versions(x);
    const list = await takes(x);
    must(list.length === 1 && /Cards with more air/.test(list[0][0]) && list[0][1] === false, 'listed, not ticked', list);
    await h.shot('14f-takes', x.page);
    await x.$('.nx-vers button:text-is("Save as new")').click();
    await x.page.waitForFunction(() => /Saved/.test(window.__slNext.versions().head), null, { timeout: h.T(8) });
    must(sent.at(-1).patches.length && !sent.at(-1).patches.some((p) => p.id === FAR.proposalId), 'left out', sent.at(-1));
    await x.$('.nx-bar [data-n=versions]').click();
    await x.at('.hero h1');
    await x.tell('Larger still, zz-usize');
    await versions(x);
    await x.$('.nx-vt input').check();
    await x.$('.nx-vers button:text-is("Save as new")').click();
    await x.page.waitForFunction(() => /Saved/.test(window.__slNext.versions().head), null, { timeout: h.T(8) });
    must(sent.at(-1).patches.some((p) => p.id === FAR.proposalId) && !(await takes(x)).length, 'ticked: taken', [sent.at(-1), await takes(x)]);
  });

  await step('the draft selected on the board stands in the list, ticked; unticked it is not saved', async () => {
    const x = await up('/blocks?sl-variants', { space: PAGES_SPACE });
    await x.board();
    await x.pick(BOLDER);
    await versions(x);
    const list = await takes(x);
    must(list.length === 1 && /^The draft “/.test(list[0][0]) && list[0][1] === true, 'the draft, ticked', list);
    await h.shot('14f-draft', x.page);
    let asked = 0;
    await x.ctx.route('**/api/variants/save*', (r) => { asked += 1; return r.fulfill({ json: { error: 'made up' } }); });
    await x.$('.nx-vt input').uncheck();
    await x.$('.nx-vers button:text-is("Save as new")').click();
    await x.page.waitForTimeout(500);
    must(!asked, 'unticked: not saved', asked);
    must(same((await takes(x)).map((l) => l[1]), [false]), 'still unticked', await takes(x));
  });
};
