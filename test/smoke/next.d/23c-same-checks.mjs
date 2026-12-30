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
// The same checks wherever something is made: a new block in a page, a new look, and a change of the page itself are held against words at the
// very side of the screen, what spills and what is cut off; what was so before a change is not said of the change.
import { boardKit, must } from '../next-board.mjs';
import { EXT, extension } from '../next-ext.mjs';
import { look, seeSite } from '../next-see.mjs';
import { BLOCKS, HOME, siteKit } from '../next-site.mjs';

const SIDE = /touch the side of the screen/;
const block = (name, css) => ({ name, css, js: 'export default function decorate() {}' });
const page = (name) => `<body><main><div><h1>The harbour</h1><p>Open every day.</p></div><div><div class="${name}"><div><div><p>One of the steps to begin with, in a few words</p></div></div></div></div></main></body>`;
const draft = (name) => ({ slug: 'one', draft: true, html: page(name), from: null, looks: [], blocks: [name] });

export default async (h) => {
  const { step, up } = boardKit(h);

  await step('a new block in a page, in the hidden frames: words at the side of the screen are found on a desktop and on a phone, words with room are not', async () => {
    const x = await up('/demo', { data: async (y) => { await seeSite(y); } });
    const found = async (css) => {
      const { done } = await look(x, { url: '/eds', next: true, made: { looks: [], blocks: [block('steps', css)] }, base: null, drafts: [draft('steps')], gate: true, review: { pieces: 2, total: 3, each: 1, joins: true } });
      must(!done.error && !done.blocked && done.review?.pieces?.length, 'looked at', { error: done.error, blocked: done.blocked, gate: done.gate, review: JSON.stringify(done.review).replace(/[A-Za-z0-9+/=]{200,}/g, '…') });
      return JSON.stringify(done.review);
    };
    const wide = 'main > .section:has(.steps) { padding:0 }'; // (as many a site gives a block none)
    const bad = await found(wide);
    must(SIDE.test(bad) && /\(desktop\)[^"]*its words touch/.test(bad) && /\(phone\)[^"]*its words touch/.test(bad), 'both widths', bad.replace(/[A-Za-z0-9+/=]{200,}/g, '…').slice(0, 1500));
    const good = await found(`${wide} .steps { padding:40px 60px }`);
    must(!SIDE.test(good), 'with room', good.replace(/[A-Za-z0-9+/=]{200,}/g, '…').slice(0, 1500));
  });

  await step('a change of the page that takes the room at its side, or pushes a part out of the screen, is told; one that does not is not', async () => {
    const x = await up('/eds');
    await x.until(() => document.querySelectorAll('main [data-block-status=loaded]').length === 2);
    const check = (t) => x.page.evaluate((o) => window.__slCheckOps(o).found, [{ op: 'style', css: t }]);
    const side = await check('main .hero { padding:48px 0; margin:0 -40px }');
    must(side.filter((f) => SIDE.test(f)).length === 1, 'the side, once', side);
    const out = await check('main .cards { width:140vw }');
    must(out.some((f) => /spills|cut off/.test(f)), 'out of the screen', out);
    const colour = '.hero { background:rgb(40, 40, 60) }';
    must(!(await check(`main ${colour}`)).length, 'a colour', await check(`main ${colour}`));
    // what was so before is not the change's
    await x.page.addStyleTag({ content: 'main .hero { padding:48px 0; margin:0 -40px }' });
    must(!(await check(`main ${colour}`)).length, 'as it was before', await check(`main ${colour}`));
  });

  const kit = siteKit(h);
  await kit.step('a new block made on its own board is also looked at in the page, and what is off there goes to the review', async () => {
    const x = await kit.up(null, { ...EXT, as: { 'site/progress': { json: { unsaved: [], saved: [], partial: false } }, 'design/blocks': { json: { site: 'made/up', blocks: BLOCKS } } } });
    const off = 'one, the new block steps (desktop): its words touch the side of the screen ("One of the steps", 0px from the left)';
    await extension(x, { see: ({ job }) => ({ via: 'hidden frames', ms: 5, gate: Object.fromEntries(['desktop', 'phone'].map((d) => [d, { steps: { looks: [], blocks: [], sections: [], why: [], shows: [] } }])),
      review: { pieces: [{ slug: 'steps', what: 'the new block steps', dev: 'desktop', findings: x.looked ? [] : [off], data: 'iVBORw0KGgo=' }], measured: {}, pages: job.drafts.map((d) => ({ slug: d.slug, pictures: [{ part: 'the top', data: 'iVBORw0KGgo=' }] })) } }) });
    const at = new Date().toISOString();
    x.got = [];
    await x.ctx.route('**/api/reply', async (r) => {
      const b = r.request().postDataJSON();
      x.got.push(b);
      if (b.review) x.looked = true;
      const entry = { id: `e_${x.got.length}`, author: 'stardust', at, text: b.review ? 'It holds.' : 'Made.', ...(b.review ? { review: true } : { proposal: { id: 'p_steps', ops: [{ op: 'style', css: '.steps{color:rgb(1, 2, 3)}' }], shown: true, reach: { level: 'new-block' }, block: { name: 'steps', title: 'Steps', js: 'export default function decorate() {}', sample: '<div class="steps"><div><div>One of the steps</div></div></div>', contract: {} } } }) };
      const thread = { id: b.threadId, kind: 'designer', selector: '#sl-cv-new', createdAt: at, entries: [{ id: 'd_1', author: 'designer', at, text: 'The steps to begin' }, entry] };
      await r.fulfill({ contentType: 'text/event-stream', body: `data: ${JSON.stringify({ type: 'result', thread, entry })}\n\n` });
    });
    await x.visit(`${HOME}?sl-new-block`);
    await x.until(() => !!document.getElementById('sl-cv-new') && !window.__slNext.moving());
    await x.ask('The steps to begin');
    await x.until(() => window.__slCvReviewed);
    for (let i = 0; i < 100 && !x.got.some((b) => b.review); i += 1) await x.page.waitForTimeout(100);
    const see = x.ops.filter((o) => o.name === 'see').map((o) => o.job);
    must(see.length && see[0].drafts[0].blocks[0] === 'steps' && /One of the steps/.test(see[0].drafts[0].html) && see[0].gate && see[0].review.joins && /rgb\(1, 2, 3\)/.test(see[0].made.blocks[0].css), 'looked at in the page, with its styles', see.map((j) => ({ ...j, made: 0 })));
    const sent = x.got.find((b) => b.review)?.review;
    must(sent?.findings.some((f) => /^in the page, .*touch the side of the screen/.test(f)), 'told to the review', sent?.findings || await x.page.evaluate(() => window.__slCvReviewed));
  });
};
