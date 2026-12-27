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
// A new page is on the board first, then Stardust looks at it once, on a desktop and a phone, and mends what it saw (D1).
import { boardKit, must, sse } from '../next-board.mjs';
import { EXT, extension } from '../next-ext.mjs';
import { PAGES_SPACE } from '../harness.mjs';

const PIC = 'iVBORw0KGgo=';
export default async (h) => {
  const { step, up } = boardKit(h);
  const make = async ({ see, review }) => {
    const x = await up('/blocks?sl-variants', { ...EXT, space: PAGES_SPACE, data: async (y) => {
      await extension(y, see ? { see } : {});
      y.reviews = [];
      await y.ctx.route('**/api/page/review', (r) => { y.reviews.push(r.request().postDataJSON()); return review(y, r); });
      y.drafts = 0;
      await y.ctx.route('**/api/page/draft', (r) => { y.drafts += 1; return r.fulfill({ json: { html: `<body><main><div><h1>${y.title || 'Winter'}</h1></div></main></body>`, title: 'Winter', path: '/blocks/winter', blocks: [{ name: 'snow-strip', css: '.snow-strip{color:red}', js: '' }], images: [] } }); });
    } });
    await x.act({ output: 'new-page' });
    await x.board();
    await x.ask('A new page');
    await x.until(() => window.__slNext.ask().form === 'new-page');
    await x.$('.nx-ask .nx-ask-path input').fill('/blocks/winter');
    await x.ask('A page about winter');
    const live = x.live('page/new');
    await live.up();
    const at = new Date().toISOString();
    const thread = { id: 't_np1', kind: 'designer', selector: 'main', offset: { x: 0.5, y: 0 }, label: 'New page', title: 'New page /blocks/winter', createdAt: at, newPage: { path: '/blocks/winter' }, engine: { conv: 1, sub: 1, at }, entries: [{ id: 'e_np1', author: 'designer', text: 'A page about winter', at }] };
    const entry = { id: 'e_np2', author: 'stardust', text: 'An opening.', at, newPage: { path: '/blocks/winter', title: 'Winter', description: '', html: '<body><main><div><h1>Winter</h1></div></main></body>', blocks: ['snow-strip'], images: [] } };
    await live.say({ type: 'thread', thread }, { type: 'outline', bands: 1 }, { type: 'result', entry });
    x.world.threads.push({ ...thread, engine: { conv: 1, sub: 1, done: true, at }, entries: [...thread.entries, entry] });
    await live.end();
    const t0 = Date.now();
    x.since = (w) => process.env.TIMES && console.log(w, Date.now() - t0);
    return x;
  };
  const title = (x) => x.page.evaluate(() => document.querySelector('.sl-bd-node[data-id="newpage:t_np1"] iframe')?.contentDocument?.querySelector('main h1')?.textContent || '');

  await step('the page is there before the look is over; one look with its new block; what was mended is drawn', async () => {
    let go; const held = new Promise((ok) => { go = ok; });
    const x = await make({
      see: () => ({ via: 'hidden frames', ms: 5, gate: { desktop: { 'new-page': { looks: [], blocks: [], shows: [], sections: [0], why: ['section 1: words over the edge'] } }, phone: {} }, review: { pieces: [], measured: {}, pages: [{ slug: 'new-page', pictures: [{ part: 'the top', data: PIC }] }] } }),
      review: async (y, r) => { await held; y.title = 'Winter, mended'; return r.fulfill(sse({ type: 'revised', page: true, blocks: ['snow-strip'] })).catch(() => {}); } });
    await x.until(() => document.querySelector('.sl-bd-node[data-id="newpage:t_np1"] iframe')?.contentDocument?.querySelector('main h1')?.textContent === 'Winter', null, 40);
    x.since('drawn');
    for (let i = 0; i < 100 && !x.reviews.length; i += 1) await x.page.waitForTimeout(100);
    must(x.reviews.length === 1 && x.reviews[0].threadId === 't_np1' && x.reviews[0].review.images.length >= 1 && x.reviews[0].review.findings.some((f) => /words over the edge/.test(f)), 'what was seen is sent', x.reviews);
    x.since('sent');
    must(await title(x) === 'Winter', 'the page stands while it is looked at', await title(x));
    const looks = x.ops.filter((o) => o.name === 'see' && o.job.drafts.some((d) => d.slug === 'new-page'));
    must(looks.length === 1 && looks[0].job.made.blocks[0].name === 'snow-strip', 'one look, with its new block', looks.length);
    await h.shot('looking', x.page);
    go();
    await x.until(() => document.querySelector('.sl-bd-node[data-id="newpage:t_np1"] iframe')?.contentDocument?.querySelector('main h1')?.textContent === 'Winter, mended', null, 40);
    x.since('mended');
    await h.shot('mended', x.page);
  });

  await step('without what draws it unseen, the page is made as before and nothing is said of a look', async () => {
    const x = await make({ see: null, review: (y, r) => r.fulfill(sse({ type: 'done' })) });
    await x.until(() => window.__slNext.run('t_np1') && !window.__slNext.run('t_np1').live && window.__slNext.board().sel === 'newpage:t_np1', null, 60);
    await x.until(() => document.querySelector('.sl-bd-node[data-id="newpage:t_np1"] iframe')?.contentDocument?.querySelector('main h1')?.textContent === 'Winter', null, 40);
    must(!x.reviews.length, 'as before', x.reviews);
  });
};
