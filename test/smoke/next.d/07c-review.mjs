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
// Step 7, the signals on boards, after their review: what a block's figure is made of, what is said when it could not be read, "Do these" while
// something is made, a saved block that is changed after, and what a run could not do, told after a load too.
import { PAGES_SPACE } from '../harness.mjs';
import { signalsKit, S5, act, must, same, sse, FIELD } from '../next-signals.mjs';

const FIX = [act('b_one', 'Make the whole card a link', 'cards', '', 'block', ['block']), act('b_two', 'Say the price on the card', 'cards', '', 'block', ['block'])];
const MAKING = 'Something is being made: wait for it, or stop it.';
const MONTH = { hours: 720, of: 720, failed: 0, ended: 'all', ms: 900 };

export default async (h) => {
  const { step, up, drop, dropped, RUN } = await signalsKit(h);
  const doText = (x) => x.$('.nx-sg [data-b=acts]').innerText();

  await step('a block\'s figure is the sum over the pages it was read on, as the server keeps them; no visit is no figure; one that could not be read says so, and "Read again" reads it again', async () => {
    let kept = { pages: ['/a', '/b', '/c'], views: { '/a': 800, '/b': 600 }, window: MONTH };
    const bodies = [];
    const x = await up('/eds?sl-component=cards', { acts: [], more: { space: PAGES_SPACE } });
    // (what the extension reads is kept through the server's own route, then the server is asked, as it always is)
    await x.ctx.route('**/api/block/evidence', async (r) => {
      const q = r.request();
      const b = q.postDataJSON();
      bodies.push(b);
      const k = await r.fetch({ url: `${q.url().split('?')[0]}/keep`, postData: JSON.stringify({ ...b, read: undefined, again: undefined, findings: [], nearby: [], ...kept }) });
      must(k.ok(), 'kept', await k.text());
      return r.continue();
    });
    const seen = async () => {
      await x.visit('/eds?sl-component=cards');
      await x.board();
      await x.d();
      await x.until(() => window.__slNext.signals().says.length && !document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-sg .nx-lv'));
      return x.s();
    };
    let s = await seen();
    must(s.figure?.value === '1,400' && s.figure.label === 'views in 30 days, on 3 pages that use it', 'the sum', s);
    const many = Array.from({ length: 30 }, (_, i) => `/p${i}`);
    kept = { pages: many, views: Object.fromEntries(many.map((p) => [p, 10])), window: MONTH };
    s = await seen();
    must(s.figure?.value === '300' && s.figure.label === 'views in 30 days, on 30 of the pages that use it', 'thirty are what is read, not all there are', s);
    kept = { pages: ['/a', '/b'], views: { '/a': 0 }, window: MONTH };
    s = await seen();
    must(!s.figure && /No visit to the pages that use it is in what was read\./.test(s.says.join(' ')) && !/\b0\b|could not be read|no usage data yet|stands out/i.test(`${s.says.join(' ')} ${await doText(x)}`), 'no visit: no figure', s);
    kept = { pages: ['/a', '/b'], views: {}, window: { ...MONTH, failed: 700 } };
    s = await seen();
    must(!s.figure && /How this block is used could not be read\. .*700 of those hours could not be read\. Read again/.test(s.says.join(' ')) && !/No visit|no usage data yet/.test(s.says.join(' ')), 'its files did not come: a failed read', s);
    must(bodies.every((b) => !b.again), 'no more asked of the server than before', bodies);
    kept = { pages: ['/a', '/b'], views: { '/a': 90 }, window: { ...MONTH, failed: 3 } };
    await x.$('[data-k="sg-read"]').click();
    await x.until(() => window.__slNext.signals().figure?.value === '90');
    must(bodies.at(-1).again === true && bodies.at(-1).read === true, 'a person\'s own press asks for a new read', bodies.at(-1));
    await x.ctx.close();
  });

  await step('why nothing is known of a block: no key and no page with it are "no usage data yet"; any other reason is a failed read', async () => {
    let note = '';
    const x = await up('/eds?sl-component=cards', { acts: [], more: { space: PAGES_SPACE } });
    await x.ctx.route('**/api/block/evidence', (r) => r.fulfill({ json: { findings: [], pages: ['/a'], views: null, read: null, note } }));
    for (const [words, none] of [['there is no usage data key for www.example.com, in the browser or on the server: nothing was read', true], ['the site\'s map has no page with this block yet: nothing was read', true], ['the usage data could not be read (fetch failed)', false], ['the usage data key was refused for this site: nothing was read', false], ['the browser could not read the usage data (Lost the connection), and there is no usage data key for www.example.com on the server: nothing was read', false]]) {
      note = words;
      await x.visit('/eds?sl-component=cards');
      await x.board();
      await x.d();
      await x.until(() => window.__slNext.signals().says.length && !document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-sg .nx-lv'));
      const said = (await x.s()).says.join(' ');
      must(/This block has no usage data yet\./.test(said) === none && /How this block is used could not be read\./.test(said) === !none && said.includes(words.slice(1)) && (await x.$('.nx-sg [data-k="sg-read"]').count()) === (none ? 0 : 1), words, said);
    }
    await x.ctx.close();
  });

  await step('a block that is saved and then changed is not told as saved: it is asked again, and its action is there', async () => {
    let left = { unsaved: [], saved: [{ kind: 'block', on: 'block:offer-cards', page: { path: '/eds', name: 'Eds' }, title: 'Offer cards', at: new Date().toISOString(), where: 'a branch' }] };
    let asked = 0;
    const x = await up('/eds?sl-component=cards', { more: { space: PAGES_SPACE } });
    await x.ctx.route('**/api/site/progress', (r) => { asked += 1; return r.fulfill({ json: left }); });
    await x.board();
    await x.open();
    await x.pick('block:offer-cards');
    const card = x.$('.nx-card.open');
    await card.getByText('Saved · for the developers to review', { exact: true }).waitFor();
    must(!/Save for the developers/.test(await card.innerText()), 'saved', await card.innerText());
    const was = asked;
    left = { unsaved: [{ ...left.saved[0], where: undefined }], saved: [] };
    // (as an answer comes into its comment: a new proposal of the same block)
    await x.page.evaluate(() => {
      const S = window.__stardustLive.state;
      const t = S.threads.find((y) => y.id === 't_d');
      const e = t.entries.findLast((y) => y.proposal?.block?.name === 'offer-cards');
      t.entries.push({ ...e, id: 'e_wider', at: new Date().toISOString(), text: 'Wider.', proposal: { ...e.proposal, id: 'p_wider' } });
      window.t_nx.render();
    });
    await card.getByText('Save for the developers').waitFor();
    must(asked === was + 1 && !/(^|\n)Saved( ·|\n|$)/.test(await card.innerText()), 'asked once more, and no more saved', [asked - was, await card.innerText()]);
    await x.page.evaluate(() => { window.t_nx.render(); window.t_nx.render(); });
    must(asked === was + 1, 'and once only', asked - was);
    await x.ctx.close();
  });

  await step('on a page\'s board: an action on one of two blocks that nothing tells apart has no place; while something is made "Do these" is off and says why', async () => {
    const x = await up('/used?sl-variants', { acts: [act('a_two', 'Say it shorter', 'columns', null, 'page', ['page']), act('a_evening', 'Open in the evening', 'columns', S5[2], 'page', ['page'])] });
    x.got.acts[0].where.text = 'Words that are in neither';
    await x.ctx.route('**/api/define/do', (r) => r.fulfill({ json: { runs: [{ output: 'changed-page', text: 'Open in the evening', name: 'Evening', intents: ['i_1'], findings: [] }] } }));
    await x.ctx.route('**/api/define/split', (r) => r.fulfill({ json: { split: { says: 'One changed page.', sides: {} } } }));
    await x.board();
    await x.d();
    await x.read();
    const ats = () => x.page.locator('.sl-pg-at').count();
    await x.row('a_evening').locator('p').first().click();
    must(await ats() === 1, 'one that is known', await ats());
    await x.row('a_two').locator('p').first().click();
    must(await ats() === 0, 'either of two: none is marked', await ats());
    must(!(await doText(x)).includes(MAKING), 'nothing is made', await doText(x));
    await x.row('a_evening').locator('input').check();
    await x.$('[data-k="sg-do"]').click();
    await x.live().up();
    await x.d();
    await x.read();
    await x.row('a_two').locator('input').check();
    must((await doText(x)).includes(MAKING) && await x.$('[data-k="sg-do"]').isDisabled(), 'off, and why', await doText(x));
    await h.shot('making', x.page);
    await x.live().say({ type: 'error', message: 'Not now.' });
    await x.live().end();
    await x.until((w) => !document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-sg').innerText.includes(w), MAKING, 40);
    must(await x.$('[data-k="sg-do"]').isEnabled(), 'on again when it ended', await doText(x));
    // (asked for in words, not from the list: the same)
    await x.act({ output: 'variants', n: 1 });
    await x.ask('A calmer one');
    await x.live().up();
    await x.$('.nx-bar [data-n="used"]').click();
    await x.read();
    must((await doText(x)).includes(MAKING) && await x.$('[data-k="sg-do"]').isDisabled(), 'any run', await doText(x));
    await x.live().end();
    drop(/No variant/);
    await x.ctx.close();
  });

  await step('on a block\'s board a second "Do these" does not wait behind the first: it says that something is made, and the tick stays', async () => {
    const asked = [];
    const x = await up('/eds?sl-component=cards', { acts: FIX, more: { space: PAGES_SPACE } });
    await x.ctx.route('**/api/block/evidence', (r) => r.fulfill({ json: { findings: [], pages: ['/a'], views: { '/a': 5 }, read: new Date().toISOString(), note: '' } }));
    await x.ctx.route('**/api/define/do', (r) => { const b = r.request().postDataJSON(); asked.push(b.ticked.map((t) => t.id).join()); return r.fulfill({ json: { runs: [{ output: 'block', block: b.block, ids: b.ticked.map((t) => t.id), name: 'One', text: 'This, for the cards block.', findings: [] }] } }); });
    let go = null;
    await x.ctx.route('**/api/reply', async (r) => { await new Promise((ok) => { go = ok; }); await r.fulfill(sse({ type: 'error', message: 'Not now.' })).catch(() => {}); });
    await x.board();
    await x.d();
    await x.read();
    await x.row('b_one').locator('input').check();
    await x.$('[data-k="sg-do"]').click();
    for (let i = 0; i < 100 && !go; i += 1) await x.page.waitForTimeout(100);
    await x.$('.nx-bar [data-n="used"]').click();
    await x.read();
    await x.row('b_two').locator('input').check();
    must((await doText(x)).includes(MAKING) && await x.$('[data-k="sg-do"]').isDisabled() && same(asked, ['b_one']) && !(await x.nx('waiting')).length, 'off, and why', [asked, await doText(x)]);
    go();
    await x.until((w) => !document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-sg').innerText.includes(w), MAKING, 40);
    must(await x.row('b_two').locator('input').isChecked() && await x.$('[data-k="sg-do"]').isEnabled(), 'the tick is there, and it can go', await doText(x));
    await dropped(/Not now/);
    await x.ctx.close();
  });

  await step('what a run could not do is in its card after a load too', async () => {
    const x = await up('/blocks?sl-variants', { acts: [], more: { space: PAGES_SPACE } });
    await x.board();
    await x.act({ output: 'variants', n: 1 });
    const r = RUN('miss01', 'One without its tokens', { names: ['One'] });
    await x.$(FIELD).fill('One without its tokens');
    await x.$(FIELD).press('Enter');
    await x.live().up();
    await x.live().say({ type: 'design', state: 'no-source' }, { type: 'thread', thread: r.thread }, { type: 'result', entry: r.plans }, { type: 'result', entry: r.made[0] }, { type: 'set', set: r.set });
    x.world.sets.push(r.set);
    x.world.threads.push(r.done());
    const miss = x.$('.nx-card.open .nx-sorry').filter({ hasText: 'design system could not be read' });
    await x.until(() => window.__slNext.run('t_miss01'));
    await x.visit('/blocks?sl-variants');
    await x.board();
    await x.open();
    await x.pick('variant:/drafts/stardust/blocks/variants/set-miss01/one');
    await miss.waitFor();
    must(await miss.count() === 1 && /These variants are made without it\./.test(await miss.innerText()) && !(await miss.locator('b').count()), 'once, as plain words', await x.$('.nx-card.open').innerText());
    await x.ctx.close();
  });
};
