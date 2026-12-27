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
// Less waiting after a run (T2): one look answers the review and the check, and after a fix only what the fix changed is opened again.
import { boardKit, must, same, sse } from '../next-board.mjs';
import { EXT, extension } from '../next-ext.mjs';

const PIC = 'iVBORw0KGgo=';
// what the extension answers to a look: every draft whole, a picture of each, nothing broken (but: a draft it says is broken)
const seer = (broken = []) => (op) => {
  const { job } = op;
  const one = (d) => ({ looks: [], blocks: [], shows: [], sections: broken.includes(d.slug) ? [0] : [], why: broken.includes(d.slug) ? ['section 1 on a phone: x spills'] : [] });
  const gate = Object.fromEntries(['desktop', 'phone'].map((dev) => [dev, Object.fromEntries(job.drafts.map((d) => [d.slug, one(d)]))]));
  return { via: 'hidden frames', ms: 5, ...(job.gate ? { gate } : {}), ...(job.original ? { original: [] } : {}),
    ...(job.review ? { review: { pieces: [], measured: {}, pages: job.drafts.map((d) => ({ slug: d.slug, pictures: [{ part: 'the top', data: PIC }] })) } } : {}) };
};

export default async function oneLook(h) {
  const { step, up, RUN } = boardKit(h);
  // a run on the page's board, to its end; review: what Stardust says after it has looked
  const run = async (id, { review, broken }) => {
    const x = await up('/blocks?sl-variants', { ...EXT, data: async (y) => {
      await extension(y, { see: seer(broken) });
      y.reviews = 0;
      await y.ctx.route('**/api/variants/review', (r) => { y.reviews += 1; return r.fulfill(review(y)); });
      y.reverts = [];
      await y.ctx.route('**/api/variants/revert', (r) => { y.reverts.push(r.request().postDataJSON()); return r.fulfill({ json: { done: [1], sets: y.sets() } }); });
    } });
    await x.board();
    const R = RUN(id, 'two ways to say it', { names: ['One', 'Two'] });
    x.R = R;
    x.act({ route: 'variants' });
    await x.ask('two ways to say it');
    const live = x.live();
    await live.up();
    await live.say({ type: 'thread', thread: R.thread }, { type: 'result', entry: R.plans }, ...R.made.map((entry) => ({ type: 'result', entry })));
    x.world.threads = [R.done()];
    x.world.sets = [R.set];
    await live.say({ type: 'set', set: R.set });
    await live.end();
    await x.until(() => window.__slGate, null, 30);
    x.looks = () => x.ops.filter((o) => o.name === 'see' && o.job.drafts.length).map((o) => ({ drafts: o.job.drafts.map((d) => d.slug), gate: !!o.job.gate, review: !!o.job.review }));
    return x;
  };

  await step('after a run each draft is opened once: one look answers the review and the check', async () => {
    const x = await run('onelk1', { review: () => sse({ type: 'result', entry: { id: 'e_r', author: 'stardust', text: 'They hold.', at: new Date().toISOString(), review: true } }) });
    must(same(x.looks(), [{ drafts: ['one', 'two'], gate: true, review: true }]), 'one look', x.looks());
    const g = await x.page.evaluate(() => window.__slGate);
    must(!g.undrawn.length && !g.reverts.length && g.via === 'hidden frames', 'checked from that look', g);
  });

  await step('what that look found broken is still taken back', async () => {
    const x = await run('onelk2', { broken: ['two'], review: () => sse({ type: 'result', entry: { id: 'e_r', author: 'stardust', text: 'They hold.', at: new Date().toISOString(), review: true } }) });
    await x.until(() => window.__slGate.reverts.length);
    must(x.looks().length === 1 && x.reverts.length === 1 && same(x.reverts[0].reverts.map((r) => [r.slug, r.sections]), [['two', [0]]]), 'taken back', [x.looks(), x.reverts]);
  });
}
