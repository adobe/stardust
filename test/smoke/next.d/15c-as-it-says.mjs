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
// A variant shows what it changed and does what it says: its sizes are measured beside the page's, a promise that is not so goes to Stardust to mend
// and, if it stays so, on the card; one made for phones is on a phone, beside the page on a phone; what the person changed and did not save is on
// the drafts too, or named; every frame shows the same slide.
import { boardKit, must, same, sse } from '../next-board.mjs';
import { EXT, extension } from '../next-ext.mjs';
import { PAGES_SPACE } from '../harness.mjs';

const PIC = 'iVBORw0KGgo=';
const at = new Date().toISOString();
const sec = (o) => ({ i: 0, name: 'hero', h: 700, hd: { px: 60, says: 'Welcome' }, tx: { px: 18 }, bt: { w: 180, h: 44, px: 16, says: 'Apply' }, im: { w: 390, h: 300 }, ...o });
const first = (px) => [{ k: 'Welcome', x: 20, y: 300, w: 300, h: 70, px, c: 'a' }, { k: 'Apply', x: 20, y: 420, w: 180, h: 44, px: 16, c: 'a' }, { k: 'hero.jpg', x: 0, y: 0, w: 390, h: 300, px: 16, c: 'a' }];
const page = (o = {}, px = 60) => ({ w: 390, vh: 844, secs: [sec(o)], first: first(px) });

export default async function asItSays(h) {
  const { step, up, RUN } = boardKit(h);
  // a run on the page's board, to its end: what the extension measures (sizes), what the review answered
  const run = async (id, names, { sizes, intents, data, review = () => sse({ type: 'revised', pages: [] }) }) => {
    const x = await up('/blocks?sl-variants', { ...EXT, data: async (y) => {
      await extension(y, { see: ({ job }) => {
        const one = () => ({ looks: [], blocks: [], shows: [], sections: [], why: [] });
        const gate = Object.fromEntries(['desktop', 'phone'].map((dev) => [dev, Object.fromEntries(job.drafts.map((d) => [d.slug, one()]))]));
        return { via: 'hidden frames', ms: 5, ...(job.gate ? { gate } : {}), ...(job.original ? { original: [{ part: 'the top', data: PIC }], ...(job.original.phone ? { originalPhone: [{ part: 'the top', data: PIC }] } : {}) } : {}),
          ...(job.review ? { review: { pieces: [], measured: {}, pages: job.drafts.map((d) => ({ slug: d.slug, ...(d.on ? { on: d.on } : {}), pictures: [{ part: 'the top', data: PIC }] })) } } : {}), ...(job.review?.sizes || job.original?.sizes ? { sizes: sizes(job) } : {}) };
      } });
      y.reviews = [];
      y.told = [];
      await y.ctx.route('**/api/variants/review', (r) => { y.reviews.push(r.request().postDataJSON().review); return r.fulfill(review(y)); });
      await y.ctx.route('**/api/variants/told', (r) => { y.told.push(r.request().postDataJSON().told); return r.fulfill({ json: { set: 'x' } }); });
      await data?.(y);
    } });
    await x.board();
    const R = RUN(id, 'variants for people on a phone', { names });
    for (const [i, w] of intents.entries()) { R.set.variants[i].intent = w; R.made[i].variant.intent = w; R.plans.plans.items[i].intent = w; R.plans.plans.items[i].changes = []; R.set.variants[i].from = [0]; }
    x.act({ route: 'variants' });
    await x.ask('variants for people on a phone');
    const live = x.live();
    await live.up();
    x.body = await live.body();
    if (x.own) R.set.own = x.own(x.body);
    await live.say({ type: 'thread', thread: R.thread }, { type: 'result', entry: R.plans }, ...R.made.map((entry) => ({ type: 'result', entry })));
    x.world.threads = [R.done()];
    x.world.sets = [R.set];
    await live.say({ type: 'set', set: R.set });
    await live.end();
    await x.until(() => window.__slGate, null, 30);
    x.R = R;
    return x;
  };

  await step('what its words promise of sizes is read, and held to what was measured', async () => {
    const x = await up('/blocks?sl-variants');
    await x.board();
    const got = await x.page.evaluate(([is, was, bold]) => {
      const { promises, of } = window.__slNext.told;
      const p = (w) => promises(w).map((y) => `${y.k}${y.up ? '+' : '-'}`).join();
      const tell = (intent, draft, more = {}) => { const r = of({ output: '', made: { looks: [] } }, { slug: 'a', intent, looks: [], from: [0], ...more }, { phone: { page: was, drafts: { a: draft } } }); return { not: r.told.not.map((n) => n.now), near: r.told.near || '', n: r.findings.length, lines: r.lines }; };
      return { words: ['A larger heading and a wider button', 'the button is now full width', 'a smaller picture', 'a picture that is larger', 'Shorter words, a calmer page', 'no larger heading', 'its headline gets much bigger'].map(p),
        less: tell('A larger heading for visitors on a phone.', is), more: tell('A larger heading for visitors on a phone.', bold), nothing: tell('Calmer, on a phone.', was) };
    }, [page({ hd: { px: 56, says: 'Welcome' } }, 56), page(), page({ hd: { px: 80, says: 'Welcome' }, bt: { w: 350, h: 56, px: 18, says: 'Apply' } }, 80)]);
    must(same(got.words, ['hd+,bt+', 'bt+', 'im-', 'im+', '', '', 'hd+']), 'read', got.words);
    must(same(got.less.not, ['the heading is 56px, on the page 60px']) && /heading 60px → 56px/.test(got.less.lines[0]), 'not so', got.less);
    must(!got.more.not.length && !got.more.near, 'so', got.more);
    must(got.nothing.near === 'phone' && got.nothing.n === 1, 'nearly the page', got.nothing);
  });

  await step('a page is measured as it is drawn: heading, button, picture, and its first screen', async () => {
    const x = await up('/blocks');
    const s = await x.page.evaluate(() => window.__slNext.told.sizes(document));
    must(s.w === 1440 && s.secs.filter(Boolean).length && s.secs.some((y) => y?.hd?.px > 10) && s.first.length > 1, 'measured', s);
  });

  await step('made for phones: on a phone, beside the page on a phone; a promise not kept goes to be mended, then stands on its card', async () => {
    const x = await run('phone1', ['For phones', 'Calmer'], {
      intents: ['A larger heading for visitors on a phone.', 'A calmer opening for everyone.'],
      sizes: (job) => ({ desktop: { page: page(), drafts: Object.fromEntries(job.drafts.map((d) => [d.slug, page({ hd: { px: 90, says: 'x' } }, 90)])) }, phone: { page: page(), drafts: Object.fromEntries(job.drafts.map((d) => [d.slug, page({ hd: { px: 56, says: 'Welcome' } }, 56)])) } }) });
    must(x.body.outline.some((l) => /on a phone, section 0 \(hero\): 700px tall, heading 60px/.test(l)) && x.body.pictures.length === 2, 'the sizes of today go with the request, and a picture on a phone', x.body.outline);
    const look = x.ops.find((o) => o.name === 'see' && o.job.review);
    must(same(look.job.drafts.map((d) => d.on || ''), ['phone', '']), 'looked at on a phone', look.job.drafts);
    must(x.reviews[0].sizes.some((l) => /for-phones, on a phone: section 0 \(hero\): heading 60px → 56px/.test(l)) && x.reviews[0].findings.some((f) => /for-phones: its words say “larger heading”.*56px, on the page 60px/.test(f)), 'what Stardust is told', x.reviews[0]);
    await x.until(() => window.__slNext.where().view === 'board' && !window.__slNext.moving());
    must(x.told.length === 1 && x.told[0]['for-phones'].not.length === 1 && x.told[0].calmer === null, 'kept', x.told);
    const fr = await x.page.evaluate(() => window.__slBoard.state.model.filter((n) => n.page).map((n) => ({ id: n.id.split('/').pop(), parent: n.parent?.split('/').pop() || '', w: parseFloat(document.querySelector(`.sl-bd-node[data-id="${CSS.escape(n.id)}"] iframe`)?.style.width || 0) })));
    const by = (e) => fr.find((f) => f.id.endsWith(e));
    must(by('@phone')?.w === 390 && by('for-phones')?.w === 390 && by('for-phones').parent.endsWith('@phone') && by('calmer')?.w > 1000 && by('calmer').parent === 'blocks', 'on the board', fr);
    await x.open();
    await x.until(() => /56px, on the page 60px/.test(document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-told')?.textContent || ''));
    await h.shot('phone', x.page);
  });

  await step('what the person changed and did not save is on the drafts too, or it is named', async () => {
    const x = await run('own1', ['One'], { intents: ['One says it.'], sizes: () => ({}), data: async (y) => {
      y.own = (b) => b.own;
      const put = (id, label, ops) => y.world.threads.push({ id: `t_${id}`, kind: 'designer', selector: 'main h2', offset: { x: 0.5, y: 0.5 }, label, title: label, createdAt: at, entries: [{ id: `e_${id}`, author: 'designer', text: label, at }, { id: `e_${id}2`, author: 'stardust', text: 'Done.', at, proposal: { id: `p_${id}`, title: label, ops, shown: true } }] });
      put('red', 'Red titles', [{ op: 'style', css: 'main h2{color:rgb(214, 0, 28)}' }]);
      put('words', 'New title', [{ op: 'content', target: 'main .teaser.wide h2', html: 'Said <em style="color:red">anew</em>' }]);
      put('attr', 'A label', [{ op: 'attr', target: 'main h2', set: { title: 'x' } }]);
      await y.ctx.route('**/blocks.plain.html', (r) => r.fulfill({ contentType: 'text/html', body: '<div><h2>A teaser</h2><p>Its words.</p></div><div><h2>A wide teaser</h2><p>Its words.</p></div>' }));
    } });
    must(/<h2>A teaser<\/h2>.*<h2>Said <em>anew<\/em><\/h2>/.test(x.body.plain), 'the words, in the content', x.body.plain);
    must(x.body.own.with.length === 2 && x.body.own.without.length === 1 && x.body.outline.some((l) => /not saved it yet.*rgb\(214, 0, 28\)/.test(l)), 'said', [x.body.own, x.body.outline.slice(0, 3)]);
    await x.until(() => { const d = document.querySelector('.sl-bd-node[data-id$="/one"] iframe')?.contentDocument; const t = d?.querySelector('main h2'); return t && d.defaultView.getComputedStyle(t).color === 'rgb(214, 0, 28)'; });
    await x.open();
    const card = await x.page.evaluate(() => [...document.querySelector('#stardust-host').shadowRoot.querySelectorAll('.nx-own-with, .nx-own-not')].map((e) => e.textContent));
    must(card.join(' ') === 'With your change “Red titles”. Without your changes “New title” and “A label”.', 'on the card, once, from what is drawn on it', card);
  });

  await step('a carousel that turns by itself stands on its first slide in every frame', async () => {
    const x = await up('/blocks?sl-variants', { space: PAGES_SPACE, data: (y) => y.ctx.route((u) => u.pathname === '/blocks', async (r) => {
      const a = await r.fetch();
      const t = await a.text();
      await r.fulfill({ response: a, body: t.replace('</main>', `<div class="section"><style>.turn button{all:unset;display:block;width:60px;height:1px}</style><div class="turn" style="overflow:hidden;width:400px"><div class="in" style="display:flex;width:1200px">${[1, 2, 3].map((n) => `<div class="slide" id="s${n}" style="width:400px;height:80px">Slide ${n}<i class="fill" style="display:block;height:2px"></i></div>`).join('')}</div><ul>${[1, 2, 3].map((n) => `<li><button type="button" data-n="${n}">${n}</button></li>`).join('')}</ul></div></div></main>`).replace('</body>', '<script>{const go=(n)=>{document.querySelector(".turn .in").style.transform=`translateX(${-(n-1)*400}px)`;window.t_n=n};document.querySelectorAll(".turn button").forEach((b)=>b.addEventListener("click",()=>go(+b.dataset.n)));setInterval(()=>go((window.t_n||1)%3+1),1300);let w=0;setInterval(()=>{w=(w+1)%100;for(const f of document.querySelectorAll(".fill"))f.style.width=w+"%"},10)}</script></body>') });
    }) });
    await x.board();
    await x.page.waitForTimeout(3500);
    const seen = [];
    for (let i = 0; i < 24; i += 1) { seen.push(await x.page.evaluate(() => document.querySelector('.sl-bd-node[data-id="page:/blocks"] iframe').contentDocument.querySelector('.turn .in').style.transform)); await x.page.waitForTimeout(150); }
    must(seen.every((t) => !t || t === 'translateX(0px)'), 'on the first', seen);
    // its frame hidden for a moment, while a bar in it fills up: it goes on being held
    const frame = (show) => x.page.evaluate((s) => { document.querySelector('.sl-bd-node[data-id="page:/blocks"] iframe').style.display = s; }, show);
    await frame('none');
    await x.page.waitForTimeout(400);
    await frame('');
    await x.page.waitForTimeout(1600);
    seen.length = 0;
    for (let i = 0; i < 24; i += 1) { seen.push(await x.page.evaluate(() => document.querySelector('.sl-bd-node[data-id="page:/blocks"] iframe').contentDocument.querySelector('.turn .in').style.transform)); await x.page.waitForTimeout(150); }
    must(seen.every((t) => !t || t === 'translateX(0px)'), 'on the first, after it was hidden', seen);
  });
}
