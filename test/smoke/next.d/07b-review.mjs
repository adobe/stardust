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
// Step 7, the signals, after its review: what a file may cost, a list that is kept, what is said when something was not read, and the press
// that follows a field.
import { signalsKit, must, same, sse, S5, DATA, ACTS, act } from '../next-signals.mjs';

export default async (h) => {
  const { step, up, drop, dropped } = await signalsKit(h);
  const files = (x) => x.model.filter((m) => m === 'findings/attachments').length;
  const found = (x) => x.$('.nx-sg-know .sl-pv-found');

  await step('a file one attached is read by the model at a press on "Read what the files say", each time, and by nothing else; its ticks are as they were left, after a load too', async () => {
    const x = await up();
    await x.ctx.route('**/api/findings/attachments', (r) => r.fulfill({ json: { findings: [{ id: 'f_1', says: 'Most come before noon.' }, { id: 'f_2', says: 'Few come at night.' }], picked: ['f_1', 'f_2'] } }));
    await x.d();
    await x.read();
    await x.$('[data-k="sg-add"]').click();
    const chooser = x.page.waitForEvent('filechooser');
    await x.$('[data-k="sg-file"]').click();
    await (await chooser).setFiles({ name: 'mornings.txt', mimeType: 'text/plain', buffer: Buffer.from('Most people come before noon.') });
    const read = found(x).getByRole('button', { name: 'Read what the files say' });
    await read.waitFor();
    must(files(x) === 0, 'attached: not read yet', x.model);
    await read.evaluate((b) => b.click());
    must(files(x) === 0, 'a script does not read it', x.model);
    await read.click();
    await found(x).getByText('Few come at night.').waitFor();
    must(files(x) === 1, 'one press, one reading', x.model);
    await found(x).locator('[data-f=f_2]').uncheck();
    const left = async (say) => {
      await x.$('.nx-sg-from [data-i=know]').last().click();
      await found(x).getByText('Few come at night.').waitFor();
      must(files(x) === 1 && await found(x).locator('[data-f=f_1]').isChecked() && !(await found(x).locator('[data-f=f_2]').isChecked()), say, x.model);
      await x.$('[data-k="sg-back"]').click();
    };
    await x.$('[data-k="sg-back"]').click();
    const n = x.reads;
    x.got.data = { error: 'Tired.' };
    await x.page.evaluate(() => { window.t_read = 1; });
    await x.d();
    await x.until(() => !window.__slNext.signals().on);
    await x.visit('/used');
    await x.d();
    await x.read();
    await x.$('[data-k="sg-read"]').click();
    await x.until(() => !window.__slNext.signals().work);
    must(x.reads > n, 'the visits were read again', [n, x.reads]);
    await dropped(/variants\/data/, x.reads - n);
    await left('after a load and a reading of the visits');
  });

  await step('after a load, suggestions that cannot be read are said as that, and "Read again" brings them with what was ticked', async () => {
    const x = await up();
    await x.d();
    await x.read();
    await x.row('a_hero').locator('input').check();
    x.got.acts = { error: 'The findings are locked.' };
    await x.visit('/used');
    await x.d();
    await x.until(() => window.__slNext.signals().says.some((w) => /The suggestions could not be read: The findings are locked/.test(w)));
    await x.visit('/used');
    await x.d();
    await x.until(() => window.__slNext.signals().says.some((w) => /The suggestions could not be read/.test(w)));
    x.got.acts = ACTS;
    await x.$('[data-k="sg-acts"]').click();
    await x.until(() => window.__slNext.signals().rows.length === 3);
    must((await x.s()).rows.find((r) => r.id === 'a_hero').tick, 'the tick, after two loads', (await x.s()).rows);
    drop(/define\/actions/);
  });

  await step('"Look closer": what it found and could not be shown is said as that, and counted once it is; stopped, it says what may still come', async () => {
    const x = await up();
    const one = (device, share) => ({ device, deviceShare: share, estViews: 5000, bundles: 90, channels: [], bounce: 0.5, dict: ['.hero', '/plans'], views: [{ w: 1, m: [], b: [0], c: [[0, 1, 0]], f: 0 }] });
    let hold = null;
    await x.ctx.route('**/api/optel/source', (r) => r.fulfill({ json: { domain: 'www.example.com', hasKey: true } }));
    await x.ctx.route('**/api/optel/read', (r) => r.fulfill(sse({ type: 'pack', pack: { domain: 'www.example.com', path: '/used', days: 30, total: 1, byDevice: { mobile: one('mobile', 0.71), desktop: one('desktop', 0.29) } } })));
    await x.ctx.route('**/api/optel/issues', async (r) => { await hold; await r.fulfill(sse({ type: 'result', summary: 'Read.', issues: [] })).catch(() => {}); });
    await x.d();
    await x.read();
    const says = (re) => x.until((q) => new RegExp(q).test(document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-sg-look').innerText), re.source);
    let go = null;
    hold = new Promise((ok) => { go = ok; });
    await x.$('[data-k="sg-look"]').click();
    await says(/Reading each section/);
    await x.$('[data-k="sg-stop"]').click();
    await says(/Stopped\. What it was reading may still be added\./);
    go();
    x.got.acts = { error: 'The findings are locked.' };
    await x.$('[data-k="sg-look"]').click();
    await says(/The page was read, as a phone shows it\. What it found could not be shown yet\./);
    x.got.acts = [act('a_look', 'Bring the price up', 'accordion', S5[3], 'page', ['page'], { issue: true }), ...ACTS];
    await x.$('[data-b=acts] [data-k="sg-acts"]').first().click();
    await says(/Read as a phone shows it\. 1 suggestion added\./);
    drop(/define\/actions/);
  });

  await step('a part’s clicks: its most clicked links, each with its own share, and never a sum that nobody counted', async () => {
    const ten = structuredClone(DATA);
    ten.sections[0].targets = ['Plans', 'Prices', 'Help', 'News'].map((text, i) => ({ to: `/l${i}`, text, share: 0.1 }));
    const x = await up('/used', { data: ten });
    await x.d();
    await x.read();
    await x.page.locator(`${S5[0]} h1`).click();
    await x.until(() => window.__slNext.signals().reach === 'part');
    const c = (await x.s()).charts.find((k) => k.name === 'Most clicked in it');
    const words = await x.$('[data-b=part]').innerText();
    must(same(c?.parts, [10, 10, 10, 10]) && !/Leads somewhere|Other|40%/.test(words), 'each on its own', [c, words]);
  });

  await step('a list that is read again leaves the field one is rewording, its words and its cursor; the press that follows the field is taken', async () => {
    const x = await up();
    const asked = [];
    await x.ctx.route('**/api/define/do', (r) => { asked.push(r.request().postDataJSON().ticked); return r.fulfill({ status: 400, json: { error: 'Not today.' } }); });
    await x.d();
    await x.read();
    await x.row('a_hero').locator('input').check();
    await x.until(() => window.__slNext.signals().split);
    await x.row('a_hero').locator('[data-k="sg-reword"]').click();
    const field = x.row('a_hero').locator('textarea');
    await field.fill('Say it is');
    await x.page.evaluate(() => window.t_nx.acts());
    await x.page.keyboard.type(' bad');
    must(await field.inputValue() === 'Say it is bad' && (await x.nx('where')).view === 'full', 'typed on', await x.nx('where'));
    await x.$('[data-k="sg-do"]').click();
    await x.until(() => /Not today/.test(window.__slNext.signals().note));
    must(asked.length === 1 && asked[0][0].says === 'Say it is bad', 'one press, with the new words', asked);
    await x.row('a_hero').locator('[data-k="sg-reword"]').click();
    await field.fill('Say it plainly');
    await x.row('a_who').locator('input').click();
    await x.until(() => window.__slNext.signals().rows.filter((r) => r.tick).length === 2);
    drop(/define\/do/);
  });

  await step('"Do these", and out to the board before the server answers: they are made there', async () => {
    const x = await up();
    let go = null;
    const wait = new Promise((ok) => { go = ok; });
    await x.ctx.route('**/api/define/do', async (r) => { await wait; await r.fulfill({ json: { runs: [{ output: 'variants', text: 'Say in the first words what the page is for', n: 1, names: ['First words'], intents: ['i_1'], findings: ['f_1'] }] } }); });
    await x.d();
    await x.read();
    await x.row('a_hero').locator('input').check();
    await x.until(() => window.__slNext.signals().split);
    await x.$('[data-k="sg-do"]').click();
    await x.key('b');
    go();
    await x.board();
    await x.live().up();
    must(same((await x.live().body()).intents, ['i_1']), 'its run', await x.live().body());
  });

  await step('a link in a row that scrolls, out of sight, has no circle, and the page does not get wider', async () => {
    const x = await up();
    await x.page.evaluate((q) => {
      document.querySelector(q).insertAdjacentHTML('beforeend', '<div style="overflow:hidden;width:600px"><div style="position:relative;width:3000px;height:40px"><a href="/far" style="position:absolute;left:2500px">Far away</a></div></div>');
    }, S5[0]);
    x.got.data = structuredClone(DATA);
    x.got.data.sections[0].targets.push({ to: '/far', text: 'Far away', share: 0.1 });
    const wide = await x.page.evaluate(() => document.documentElement.scrollWidth);
    await x.d();
    await x.read();
    const s = await x.s();
    must(await x.page.evaluate(() => document.documentElement.scrollWidth) === wide && s.marks.circles === 3, 'as wide as it was', [wide, s.marks]);
  });

  await step('a skill or the friction that could not be read is said, and nothing is said to be nothing; what is only maybe so is said as maybe', async () => {
    const x = await up('/used', { acts: [] });
    await x.page.evaluate(() => { window.t_nx.skills({ evidence: [{ skill: { id: 'survey', label: 'Survey' }, error: 'no answer' }] }); window.t_nx.friction({ error: 'timed out' }); });
    x.got.data = { ...DATA, facts: { ...DATA.facts, unread: { files: 4, of: 30 } } };
    await x.d();
    await x.until(() => window.__slNext.signals().figure && !window.__slNext.signals().work);
    const { says } = await x.s();
    must(['Survey could not be read: no answer', 'What visitors struggle with could not be read: timed out'].every((w) => says.includes(w)) && !says.some((w) => /Nothing stands out/.test(w)) && says.some((w) => /Not everything known of this page was read/.test(w)), 'said', says);
    must(says.some((w) => /^4 of 30 files of visits could not be read: there may be more than these\./.test(w)), 'maybe more', says);
  });
};
