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
// A run holds only its own place (T3): while drafts of a page are made, looked at and checked, every other place is open, new work starts
// there, and what the run makes is on its own board when one comes back.
import { boardKit, must, same, sse } from '../next-board.mjs';
import { EXT, extension } from '../next-ext.mjs';

const PIC = 'iVBORw0KGgo=';
// what the extension answers to a look: every draft whole, a picture of each, nothing broken
const seen = ({ job }) => {
  const one = () => ({ looks: [], blocks: [], shows: [], sections: [], why: [] });
  const gate = Object.fromEntries(['desktop', 'phone'].map((dev) => [dev, Object.fromEntries(job.drafts.map((d) => [d.slug, one()]))]));
  return { via: 'hidden frames', ms: 5, ...(job.gate ? { gate } : {}), ...(job.original ? { original: [] } : {}),
    ...(job.review ? { review: { pieces: [], measured: {}, pages: job.drafts.map((d) => ({ slug: d.slug, pictures: [{ part: 'the top', data: PIC }] })) } } : {}) };
};
const REVIEW = () => sse({ type: 'result', entry: { id: 'e_r', author: 'stardust', text: 'They hold.', at: new Date().toISOString(), review: true } }, { type: 'revised', pages: [] });

export default async function beside(h) {
  const { step, up: open, RUN } = boardKit(h);
  // the page's board, with an extension whose looks can be held (x.see), the navigator and the ways a person has
  const up = async ({ ext = true, before, ...more } = {}) => {
    const x = await open('/blocks?sl-variants', { ...(ext ? EXT : {}), ...more, data: async (y) => {
      y.hold = null;
      await before?.(y);
      if (ext) await extension(y, { see: async (op) => { if (op.job.drafts.length && y.hold) await y.hold; return seen(op); } });
      y.reviews = 0;
      await y.ctx.route('**/api/variants/review', async (r) => { y.reviews += 1; if (y.wait) await y.wait; await r.fulfill(REVIEW()).catch(() => {}); });
      y.stops = [];
      await y.ctx.route('**/api/engine/stop', (r) => { y.stops.push(r.request().postDataJSON().threadId); return r.fulfill({ json: { ok: true } }); });
      y.replies = [];
      y.page.on('request', (r) => { if (/\/api\/reply$/.test(r.url())) y.replies.push(r.postDataJSON()); });
    } });
    x.nav = async () => {
      if (!(await x.page.evaluate(() => window.__slNext.nav().open))) await x.page.locator('.sl-cv-navtg:not(.sl-cv-proptg)').click();
      await x.until(() => window.__slNext.nav().rows.length);
    };
    x.block = async (name) => {
      await x.nav();
      await x.page.locator(`.nx-nl [data-g="here"] [data-i="${name}"]`).click();
      await x.until((n) => new URLSearchParams(location.search).get('sl-component') === n && !!document.querySelector(`.sl-bd-node[data-id="block:${n}"] [data-block-name="${n}"]`) && !window.__slNext.moving(), name);
    };
    x.home = async () => {
      for (let i = 0; i < 4 && !(await x.page.evaluate(() => /sl-variants/.test(location.search))); i += 1) {
        await x.page.goBack();
        await x.page.waitForTimeout(250);
        await x.until(() => !window.__slNext.moving());
      }
      await x.board();
    };
    x.hint = () => x.page.evaluate(() => document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-hint')?.textContent || '');
    x.ids = async () => (await x.nx('board')).frames.map((f) => f.id);
    x.looks = () => (x.ops || []).filter((o) => o.name === 'see' && o.job.drafts.length).map((o) => o.job.drafts.map((d) => d.slug));
    x.over = () => x.until(() => !window.__slBoard.pages.state.running && !window.__slBoard.pages.state.checking, null, 30);
    // a run sent on the page's board, and its events, one group at a time
    x.run = async (id, text, names = ['One', 'Two']) => {
      const R = RUN(id, text, { names });
      x.act({ route: 'variants' });
      await x.ask(text);
      const live = x.live();
      await live.up();
      return { R, live,
        plan: () => live.say({ type: 'thread', thread: R.thread }, { type: 'result', entry: R.plans }),
        made: (n) => live.say({ type: 'result', entry: { ...R.made[n], variant: { ...R.made[n].variant, plan: PLAN } } }),
        end: async () => { x.world.threads = [...x.world.threads, R.done()]; x.world.sets = [...x.world.sets, R.set]; await live.say({ type: 'set', set: R.set }); await live.end(); } };
    };
    await x.board();
    return x;
  };
  const PLAN = JSON.stringify([{ from: 1 }, { from: 0 }]);

  await step('while drafts are made another block\'s board opens; back on the page\'s, the run stands as it does, its frames with what was written while it was away', async () => {
    const x = await up();
    const r = await x.run('away1', 'two ways to say it');
    await r.plan();
    await x.until(() => window.__slNext.board().frames.some((f) => f.id === 'plan:one'));
    await x.block('quote');
    must(await x.hint() === '', 'no word against it', await x.hint());
    must(same(await x.ids(), ['block:quote']), 'its board, with nothing of the run', await x.ids());
    must((await x.nx('run', 'live'))?.live, 'the run goes on', await x.nx('run', 'live'));
    await r.made(0);
    await x.until(() => window.__slNext.run('live').lines.some((l) => /^Variant one/.test(l)));
    must(same(await x.ids(), ['block:quote']), 'still the block\'s board', await x.ids());
    await h.shot('beside', x.page);
    await x.home();
    must(same((await x.ids()).filter((i) => /^plan:/.test(i)), ['plan:one', 'plan:two']), 'its frames are there again', await x.ids());
    await x.until(() => [...document.querySelectorAll('.sl-pv-frame')].find((e) => e.dataset.key === 'plan:one')?._b?.n === 2);
    const said = (await x.nx('run', 'live')).lines;
    must(new Set(said).size === said.length, 'nothing said twice', said);
    await r.made(1);
    await r.end();
    await x.over();
    must((await x.ids()).filter((i) => /set-away1/.test(i)).length === 2, 'both drafts on the page\'s board', await x.ids());
    must(same(x.looks(), [['one', 'two']]) && x.reviews === 1, 'looked at once', [x.looks(), x.reviews]);
  });

  await step('a run that ends while another board is open is looked at and checked all the same, on nothing of that board; its drafts are on the page\'s when one comes back', async () => {
    const x = await up();
    const r = await x.run('away2', 'two ways to say it');
    await r.plan();
    await x.block('quote');
    await r.made(0);
    await r.made(1);
    await r.end();
    await x.over();
    must(same(await x.ids(), ['block:quote']), 'the block\'s board as it was', await x.ids());
    must(same(x.looks(), [['one', 'two']]) && x.reviews === 1, 'looked at', [x.looks(), x.reviews]);
    const lines = (await x.nx('run', r.R.thread.id)).lines;
    must(lines.some((l) => /Checked on a desktop and a phone: nothing broken/.test(l)) && !lines.some((l) => /did not look|could not be drawn/.test(l)), 'checked', lines);
    await x.home();
    await x.until(() => window.__slNext.board().frames.filter((f) => /set-away2/.test(f.id)).length === 2);
  });

  await step('left while Stardust looks at the drafts, and while it checks what the look says: the same', async () => {
    const x = await up();
    let go;
    x.hold = new Promise((ok) => { go = ok; });
    const r = await x.run('away3', 'two ways to say it');
    await r.plan();
    await r.made(0);
    await r.made(1);
    await r.end();
    await x.until(() => window.__slBoard.pages.state.checking);
    await x.block('teaser');
    let on;
    x.wait = new Promise((ok) => { on = ok; });
    go();
    await x.until(() => window.__slNext.run('live').lines.length);
    await x.home();
    await x.block('quote');
    on();
    await x.over();
    must(same(await x.ids(), ['block:quote']) && x.reviews === 1 && x.looks().length === 1, 'once', [await x.ids(), x.reviews, x.looks()]);
    await x.home();
    must((await x.ids()).filter((i) => /set-away3/.test(i)).length === 2, 'there', await x.ids());
  });

  await step('without the extension the drafts are looked at on their own board only: left, the run says it did not look, and never judges another board', async () => {
    const x = await up({ ext: false });
    const r = await x.run('away4', 'two ways to say it');
    await r.plan();
    await x.block('quote');
    await r.made(0);
    await r.made(1);
    await r.end();
    await x.over();
    const lines = (await x.nx('run', r.R.thread.id)).lines;
    must(lines.some((l) => /did not look at the drafts/.test(l)) && !lines.some((l) => /Nothing to fix|nothing broken|could not be drawn/.test(l)), 'said', lines);
    must(x.reviews === 0 && same(await x.ids(), ['block:quote']), 'nothing judged', [x.reviews, await x.ids()]);
  });

  await step('full size, the design system and a draft at full size open while drafts are made; a part of the page is asked about beside it', async () => {
    const x = await up();
    const old = RUN('old5', 'an older one', { names: ['Older'] });
    x.world.threads.push(old.done());
    x.world.sets.push(old.set);
    await x.visit('/blocks?sl-variants');
    await x.board();
    const r = await x.run('away5', 'two ways to say it');
    await r.plan();
    // the design system
    await x.page.locator('.nx-crumbs [data-nx-site]').click();
    await x.until(() => window.__slNext.where().view === 'site' && !window.__slNext.moving());
    await r.made(0);
    await x.until(() => window.__slNext.run('live').lines.some((l) => /^Variant one/.test(l)));
    await x.home();
    must((await x.ids()).includes('plan:one') && await x.hint() === '', 'and back', [await x.ids(), await x.hint()]);
    // a draft at full size, then the page
    const OLD = 'variant:/drafts/stardust/blocks/variants/set-old5/older';
    await x.pick(OLD);
    await x.page.locator('.sl-bd-tools [data-t=open]').click();
    await x.until((id) => window.__slNext.where().view === 'full' && !window.__slNext.moving() && window.__slNext.draft()?.node === id, OLD);
    await x.page.goBack();
    await x.board();
    await x.key('Escape');
    await x.$('.nx-ask textarea').evaluate((e) => e.blur());
    await x.key('b');
    await x.until(() => window.__slNext.where().view === 'full' && !window.__slNext.moving() && !window.__slNext.draft());
    await r.made(1);
    await x.ctx.unroute('**/api/ask/route');
    if (!(await x.$('.nx-bar [data-n=point].on').count())) await x.$('.nx-bar [data-n=point]').click();
    await x.page.locator('main h2').first().click();
    await x.ask('Make this line larger zz-larger');
    await x.until(() => window.__stardustLive.state.threads.some((t) => t.entries.some((e) => e.author === 'stardust' && e.proposal && /larger/i.test(JSON.stringify(t.entries)))));
    must(x.replies.length === 1 && (await x.nx('run', 'live'))?.live, 'the part\'s change is there, the run goes on', [x.replies.length, await x.nx('run', 'live')]);
    await r.end();
    await x.over();
    await x.$('.nx-ask textarea').evaluate((e) => e.blur()).catch(() => {});
    await x.key('Escape');
    await x.key('b');
    await x.board();
    must((await x.ids()).filter((i) => /set-away5/.test(i)).length === 2 && x.looks().length === 1, 'its drafts', [await x.ids(), x.looks()]);
  });

  await step('a request on a block goes beside a page\'s run, and each ends in its own place; Stop on the block\'s board stops the block\'s, Stop on the run\'s card the run', async () => {
    const x = await up();
    const r = await x.run('both1', 'two ways to say it');
    await r.plan();
    await x.block('quote');
    let go;
    await x.ctx.route('**/api/reply', async (rt) => { await new Promise((ok) => { go = ok; }); await rt.fallback(); }, { times: 1 });
    await x.ctx.unroute('**/api/ask/route');
    await x.ask('Make every quote larger zz-larger');
    for (let i = 0; i < 100 && !go; i += 1) await x.page.waitForTimeout(50);
    must(x.replies.length === 1 && !(await x.nx('waiting')).length, 'it went', [x.replies.length, await x.nx('waiting')]);
    const tid = x.replies[0].threadId;
    // two things are made, each with a card that says so
    await x.open();
    const kinds = (await x.nx('panel')).cards.map((c) => [c.id, c.kind]);
    must(kinds.filter(([, k]) => k === 'working').length === 2, 'both work', kinds);
    await h.shot('both', x.page);
    // the run's own Stop, from here
    await x.$(`.nx-card.nx-run`).filter({ has: x.page.locator('.nx-tag') }).first().click();
    await x.$('.nx-card.nx-run.open [data-k="run-stop"]').first().click();
    await x.until(() => window.__slNext.run('live')?.lines.some((l) => /^Stopped/.test(l)));
    must(same(x.stops, [r.R.thread.id]), 'the run was stopped, not the block', [x.stops, tid]);
    go();
    await x.until((id) => window.__stardustLive.state.threads.find((t) => t.id === id)?.entries.some((e) => e.proposal), tid);
    await r.made(0);
    x.world.threads = [r.R.done()];
    x.world.sets = [{ ...r.R.set, variants: r.R.set.variants.slice(0, 1) }];
    await r.live.say({ type: 'set', set: x.world.sets[0] });
    await r.live.end();
    await x.over();
    must(!(await x.ids()).some((i) => /variants/.test(i)), 'the block\'s board holds the block', await x.ids());
    await x.home();
    must((await x.ids()).filter((i) => /set-both1/.test(i)).length === 1, 'the page\'s its draft', await x.ids());
  });

  await step('a page\'s run goes beside a block\'s; the block\'s is seen at work on its own board alone', async () => {
    const x = await up();
    await x.block('quote');
    let go;
    await x.ctx.route('**/api/reply', async (rt) => { await new Promise((ok) => { go = ok; }); await rt.fallback(); }, { times: 1 });
    await x.ask('Make 2 variants of it zz-larger');
    for (let i = 0; i < 100 && !go; i += 1) await x.page.waitForTimeout(50);
    must(!!go, 'it went', x.replies.length);
    await x.until(() => window.__slNext.board().frames.some((f) => f.state === 'making'));
    await x.block('teaser');
    must(same(await x.ids(), ['block:teaser']) && await x.$('.nx-ask .nx-stop').isHidden(), 'nothing of it on another block\'s board', await x.ids());
    await x.home();
    const r = await x.run('both2', 'two ways to say it');
    await r.plan();
    await x.block('quote');
    await x.until(() => window.__slNext.board().frames.some((f) => f.state === 'making'));
    must(await x.$('.nx-ask .nx-stop').isVisible(), 'its own Stop', null);
    await x.$('.nx-ask .nx-stop').click();
    for (let i = 0; i < 40 && !x.stops.length; i += 1) await x.page.waitForTimeout(50);
    must(same(x.stops, [x.replies[0].threadId]), 'the block\'s', [x.stops, x.replies[0].threadId]);
    go();
    await x.until(() => !Object.keys(window.__stardustLive.state.working).length);
    await r.made(0);
    await r.made(1);
    await r.end();
    await x.over();
    await x.home();
    must((await x.ids()).filter((i) => /set-both2/.test(i)).length === 2, 'the page\'s drafts', await x.ids());
  });

  await step('a second request for the page waits and says what for, also when it is left; it goes when the first has ended', async () => {
    const x = await up();
    const r = await x.run('line1', 'two ways to say it');
    await r.plan();
    await x.ask('and one shorter');
    await x.until(() => window.__slNext.waiting().length === 1);
    const says = () => x.$('.nx-wait').innerText().then((t) => t.replace(/\s+/g, ' '));
    must(/Waiting: 1/.test(await says()) && /two ways to say it/.test(await says()), 'what it waits for', await says());
    await x.block('quote');
    must((await x.nx('waiting')).length === 1 && await x.words() === '', 'kept', [await x.nx('waiting'), await x.words()]);
    await h.shot('in-line', x.page);
    await r.made(0);
    await r.made(1);
    await r.end();
    await x.until(() => window.t_live['variants/make'].n === 2, null, 30);
    const { followUp, blocks } = await x.live().body();
    must(followUp === 'and one shorter' && !(await x.nx('waiting')).length && blocks.includes('quote'), 'it went', [followUp, blocks]);
    must(same(await x.ids(), ['block:quote']), 'the board stays', await x.ids());
    const R2 = RUN('line2', 'and one shorter', { names: ['Three'] });
    await x.live().say({ type: 'thread', thread: R2.thread }, { type: 'result', entry: R2.plans }, { type: 'result', entry: R2.made[0] });
    x.world.threads.push(R2.done());
    x.world.sets.push(R2.set);
    await x.live().say({ type: 'set', set: R2.set });
    await x.live().end();
    await x.over();
    await x.home();
    must((await x.ids()).filter((i) => /set-line[12]/.test(i)).length === 3, 'all of it', await x.ids());
  });

  await step('a request that waits on a block\'s board goes only when that board is there: never as another block\'s, nor as the page\'s', async () => {
    const x = await up();
    await x.block('quote');
    let go;
    await x.ctx.route('**/api/reply', async (rt) => { await new Promise((ok) => { go = ok; }); await rt.fallback(); }, { times: 1 });
    await x.ctx.unroute('**/api/ask/route');
    await x.ask('Make every quote larger zz-larger');
    for (let i = 0; i < 100 && !go; i += 1) await x.page.waitForTimeout(50);
    const tid = x.replies[0].threadId;
    await x.ask('Now a thinner line zz-larger');
    const waits = () => x.nx('panel').then((p) => p.cards.find((c) => c.id === tid)?.waiting || 0);
    for (let i = 0; i < 60 && !(await waits()); i += 1) await x.page.waitForTimeout(50);
    must(await waits() === 1, 'it waits', await x.nx('panel'));
    await x.block('teaser');
    go();
    await x.until((id) => window.__stardustLive.state.threads.find((t) => t.id === id)?.entries.some((e) => e.proposal), tid);
    await x.page.waitForTimeout(600);
    must(x.replies.length === 1 && await waits() === 1, 'not from the teaser\'s board', [x.replies.length, await waits()]);
    await x.home();
    await x.page.waitForTimeout(400);
    must(x.replies.length === 1, 'nor from the page\'s', x.replies.length);
    await x.block('quote');
    for (let i = 0; i < 100 && x.replies.length < 2; i += 1) await x.page.waitForTimeout(50);
    must(x.replies[1]?.threadId === tid && /thinner/.test(x.replies[1].text) && !(await waits()), 'on its own board it goes', x.replies[1]);
  });

  await step('"Do these" goes on through its runs, one by one, also when the page\'s board is left', async () => {
    const act = (id, does, side) => ({ id, does, because: 'Seen in the usage.', findings: [], side, sides: ['page', 'variant'], where: null, who: null });
    const x = await up({ before: async (y) => {
      await y.ctx.route('**/api/define/actions', (q) => q.fulfill({ json: { actions: [act('a1', 'Say the price first', 'page'), act('a2', 'A shorter page', 'variant')] } }));
      await y.ctx.route('**/api/define/split', (q) => q.fulfill({ json: { split: { says: 'One changed page, and one variant.', sides: {} } } }));
      await y.ctx.route('**/api/define/do', (q) => q.fulfill({ json: { runs: [{ output: 'changed-page', text: 'Say the price first', name: 'Price first', names: [], intents: [], findings: [] }, { output: 'variants', n: 1, text: 'A shorter page', name: '', names: ['Shorter'], intents: [], findings: [] }] } }));
    } });
    await x.until(() => window.__slActs.state.list.length === 2);
    await x.page.evaluate(() => window.__slActs.open('test'));
    const box = x.$('.nx-sg-act input').first();
    await box.check();
    await x.until(() => window.__slActs.state.split);
    await x.page.evaluate(() => { window.t_held = []; window.addEventListener('message', (e) => { if (e.data?.__sl === 'req' && e.data.hold) window.t_held.push(e.data.hold); }); });
    await x.$('[data-k="sg-do"]').click();
    const first = x.live();
    await first.up();
    must(same(await x.page.evaluate(() => window.t_held), ['Say the price first', 'A shorter page']), 'the one press is told as the press of both', await x.page.evaluate(() => window.t_held));
    const a = RUN('these1', 'Say the price first', { names: ['Price first'], output: 'changed-page' });
    await first.say({ type: 'thread', thread: a.thread });
    await x.block('quote');
    x.world.threads.push(a.done());
    x.world.sets.push(a.set);
    await first.say({ type: 'set', set: a.set });
    await first.end();
    await x.until(() => window.t_live['variants/make'].n === 2, null, 30);
    const second = x.live();
    must((await second.body()).followUp === 'A shorter page', 'the second went by itself', await second.body());
    const b = RUN('these2', 'A shorter page', { names: ['Shorter'] });
    await second.say({ type: 'thread', thread: b.thread });
    x.world.threads.push(b.done());
    x.world.sets.push(b.set);
    await second.say({ type: 'set', set: b.set });
    await second.end();
    await x.until(() => !window.__slActs.state.busy, null, 30);
    must(same(await x.ids(), ['block:quote']), 'the board stays', await x.ids());
    await x.home();
    must((await x.ids()).filter((i) => /set-these[12]/.test(i)).length === 2, 'both on the page\'s board', await x.ids());
  });

  await step('a new page is made while its board is left: what was written is in its frame when one comes back', async () => {
    const x = await up();
    await x.ctx.route('**/api/ask/route', (rt) => rt.fulfill({ json: { act: { output: 'new-page', path: '/blocks/tides', text: 'A page on the tides' } } }));
    await x.ask('A page on the tides');
    await x.$('.nx-ask-path input').waitFor();
    await x.$('.nx-ask textarea').press('Enter');
    const live = x.live('page/new');
    await live.up();
    const at = new Date().toISOString();
    const thread = { id: 't_np13', kind: 'designer', selector: 'main', label: 'A new page', createdAt: at, newPage: { path: '/blocks/tides' }, entries: [{ id: 'e_np13', author: 'designer', at, text: 'A page on the tides' }] };
    await live.say({ type: 'thread', thread });
    await x.until(() => window.__slNext.board().frames.some((f) => f.id === 'plan:newpage'));
    await x.block('quote');
    const html = '<div><h1>The tides</h1><p>Twice a day.</p></div><div><p>And the moon.</p></div>';
    await live.say({ type: 'draft', tool: 'make_page', html });
    await x.page.waitForTimeout(300);
    must(same(await x.ids(), ['block:quote']), 'the block\'s board', await x.ids());
    await x.home();
    await x.until(() => [...document.querySelectorAll('.sl-pv-frame')].find((e) => e.dataset.key === 'plan:newpage')?._npN === 2);
    await live.end();
    await x.over();
  });
}
