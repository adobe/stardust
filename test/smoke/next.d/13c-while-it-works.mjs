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
// While it works the chat says what it is doing (T4): a line when something relevant happened, one at least every 30 seconds, 30 words at most,
// never the same twice in a row, never a count of steps; at the end what the look found and mended. A question asked meanwhile is given the
// state of what is made as facts, and the run's card stays in sight. The clock runs 20 times faster here (window.__slNext.pace).
import { boardKit, must, same, sse } from '../next-board.mjs';
import { EXT, extension } from '../next-ext.mjs';
import { siteKit, HOME, DESIGN, FOUND } from '../next-site.mjs';

const PIC = 'iVBORw0KGgo=';
const one = () => ({ looks: [], blocks: [], shows: [], sections: [], why: [] });
const seen = ({ job }) => ({ via: 'hidden frames', ms: 5, ...(job.gate ? { gate: Object.fromEntries(['desktop', 'phone'].map((dev) => [dev, Object.fromEntries(job.drafts.map((d) => [d.slug, one()]))])) } : {}), ...(job.original ? { original: [] } : {}),
  ...(job.review ? { review: { pieces: [], measured: { 'quote-first': ['The heading runs over the picture'] }, pages: job.drafts.map((d) => ({ slug: d.slug, pictures: [{ part: 'the top', data: PIC }] })) } } : {}) });
const PACE = 20;
const ID = /\b[a-z]{1,5}_[a-z0-9]*\d[a-z0-9]*\b/;
const quiet = (x, s) => x.page.waitForTimeout((s * 1000) / PACE); // so many seconds of the fast clock

// a tale, held to what was decided
const holds = (k, what) => {
  must(k && k.lines.length, `${what}: it tells`, k);
  const at = [k.t0, ...k.lines.map((l) => l.at), ...(k.on ? [k.now] : [])];
  const gaps = at.slice(1).map((a, i) => Math.round((a - at[i]) / 1000));
  must(Math.max(...gaps) <= 30, `${what}: never more than 30 seconds without a word`, [gaps, k.lines]);
  must(k.lines.every((l) => l.text.split(/\s+/).length <= 30), `${what}: 30 words at most`, k.lines);
  must(k.lines.every((l, i) => !i || l.text !== k.lines[i - 1].text), `${what}: never the same twice`, k.lines);
  must(k.lines.every((l) => !/\bsteps?\b|undefined|null|<|_/.test(l.text) && !ID.test(l.text)), `${what}: words of a person`, k.lines);
};

export default async function works(h) {
  const { step, up: open, RUN } = boardKit(h);
  const tale = (x, id = 'live') => x.page.evaluate((i) => window.__slNext.tale?.(i) || null, id);
  const lines = async (x, id) => (await tale(x, id))?.lines.map((l) => l.text) || [];
  const up = async (where = '/blocks?sl-variants', { before, ...more } = {}) => {
    const x = await open(where, { ...EXT, ...more, data: async (y) => {
      await extension(y, { see: async (op) => { if (op.job.drafts.length && y.hold) await y.hold; return seen(op); } });
      y.review = () => sse({ type: 'result', entry: { id: 'e_r', author: 'stardust', text: 'They hold.', at: new Date().toISOString() } }, { type: 'revised', pages: [] });
      await y.ctx.route('**/api/variants/review', async (r) => { if (y.wait) await y.wait; await r.fulfill(y.review()).catch(() => {}); });
      y.answers = [];
      await y.ctx.route('**/api/answer', async (r) => {
        const b = r.request().postDataJSON();
        y.answers.push(b);
        const at = new Date().toISOString();
        const t = { id: 't_ans13', kind: 'answer', selector: 'main', label: 'This page', createdAt: at, entries: [{ id: 'e_q', author: 'designer', text: b.text, at }] };
        const entry = { id: 'e_a13', author: 'stardust', at, text: 'The second draft is being written. The first is there.', answer: { about: 'site', first: 'The second draft is being written.', facts: [], sources: [{ id: 'now', title: 'Being made now', kind: 'now' }], show: null } };
        await r.fulfill(sse({ type: 'thread', thread: t }, { type: 'result', entry, thread: { ...t, about: 'site', entries: [...t.entries, entry] } }));
      });
      await before?.(y);
    } });
    await x.page.evaluate((n) => window.__slNext.pace?.(n), PACE);
    x.over = () => x.until(() => !window.__slBoard.pages.state.running && !window.__slBoard.pages.state.checking, null, 30);
    return x;
  };
  const run = async (x, id, text, more = {}) => {
    const R = RUN(id, text, { names: ['Quote first', 'Short and plain'], ...more });
    x.act({ route: 'variants', output: 'variants' });
    await x.ask(text);
    const live = x.live();
    await live.up();
    return { R, live };
  };

  await step('variants: a line for what is planned, each draft written, the look, the check; one at least every 30 seconds; what the look mended at the end', async () => {
    const x = await up();
    await x.board();
    const { R, live } = await run(x, 'tale1', 'two ways to say it');
    await quiet(x, 40);
    await live.say({ type: 'thread', thread: R.thread }, { type: 'tool', label: 'Reading the design system' });
    await quiet(x, 70);
    await live.say({ type: 'tool', label: 'Planning it' }, { type: 'result', entry: { ...R.plans, plans: { items: R.plans.plans.items.map((v, i) => ({ ...v, ...(i ? { for: 'New visitors' } : {}) })) } } });
    await x.until(() => window.__slNext.tale('live')?.lines.some((l) => l.text === 'Planned: “Quote first” and “Short and plain”, for new visitors.'));
    await quiet(x, 60);
    // (the model gives a draft a title of its own: it is called what its frame is called)
    const first = { ...R.made[0], variant: { ...R.made[0].variant, title: 'Harbour Goods, a quote' } };
    await live.say({ type: 'result', entry: first });
    await x.until(() => window.__slNext.tale('live').lines.some((l) => l.text === '“Quote first” is written. Now “Short and plain”, for new visitors.'));
    await quiet(x, 100);
    // on the screen: its request, under it the lines, older above, and no count of steps
    const card = x.$('.nx-card.nx-run.open');
    const shown = await card.locator('.nx-tale p').allInnerTexts();
    must(shown.length > 1 && shown.length < 5 && same(shown, (await tale(x)).last), 'on the card, older above', [shown, await lines(x)]);
    must(shown.filter((l) => /so far\.$/.test(l)).length === 1 && /so far\.$/.test(shown.at(-1)), 'one line about what is still under way, the last', shown);
    must(await card.evaluate((c) => c.querySelector('.nx-req').getBoundingClientRect().bottom <= c.querySelector('.nx-tale').getBoundingClientRect().top), 'under its request', null);
    must(!/\d+ steps?/.test(await card.innerText()), 'no count of steps', await card.innerText());
    await h.shot('variants', x.page);
    await live.say({ type: 'result', entry: R.made[1] });
    x.world.threads.push(R.done());
    x.world.sets.push(R.set);
    let go;
    x.wait = new Promise((ok) => { go = ok; });
    x.review = () => sse({ type: 'tool', label: 'Making a look' }, { type: 'result', entry: { ...first, id: 'e_fixed' } }, { type: 'result', entry: { id: 'e_r', author: 'stardust', text: 'The heading ran over the picture, so it now stands above it.', at: new Date().toISOString() } }, { type: 'revised', pages: [{ slug: 'quote-first', path: R.made[0].variant.path, draft: true, html: '' }] });
    await live.say({ type: 'set', set: R.set });
    await live.end();
    await x.until(() => window.__slNext.tale('live')?.lines.some((l) => /^Looked at them as drawn: /.test(l.text)));
    await quiet(x, 60);
    holds(await tale(x), 'while it looks');
    go();
    await x.over();
    const k = await tale(x, R.thread.id);
    holds(k, 'variants');
    const all = k.lines.map((l) => l.text);
    for (const re of [/^Reading the page, the site and its design system\.$/, /^Both are written\. Now a look at how they are drawn/, /^Looked at them as drawn: one thing may be off\./, /^“Quote first” is mended\.$/, /^Checked on a desktop and a phone: nothing broken\.$/, /so far\.$/]) must(all.some((l) => re.test(l)), `it says ${re}`, all);
    must(!all.some((l) => /^(Planning|Making|Mending)\b/.test(l)), 'a step that something follows at once has no line', all);
    const end = await x.$('.nx-card.open .nx-looked').innerText();
    must(end === 'Stardust looked at the result, and mended “Quote first”. The heading ran over the picture, so it now stands above it. Checked on a desktop and a phone: nothing broken.', 'what the look found and mended', end);
    await h.shot('variants-end', x.page);
  });

  await step('a changed page and a new page tell theirs', async () => {
    const x = await up();
    await x.board();
    const R = RUN('tale2', 'say the price first', { names: ['Price first'], output: 'changed-page' });
    x.act({ route: 'variants', output: 'changed-page' });
    await x.ask('say the price first');
    const live = x.live();
    await live.up();
    await live.say({ type: 'thread', thread: R.thread }, { type: 'result', entry: R.plans });
    await quiet(x, 70);
    await live.say({ type: 'result', entry: R.made[0] });
    x.world.threads.push(R.done());
    x.world.sets.push(R.set);
    await live.say({ type: 'set', set: R.set });
    await live.end();
    await x.over();
    const k = await tale(x, R.thread.id);
    holds(k, 'a changed page');
    must(k.lines.some((l) => /^Planned: “Price first”\./.test(l.text)) && k.lines.some((l) => /^It is written\./.test(l.text)), 'its own lines', k.lines);
    must(/Stardust looked at the result: nothing to put right\./.test(await x.$('.nx-card.open .nx-looked').innerText()), 'the look', null);

    await x.key('Escape');
    await x.ctx.unroute('**/api/ask/route');
    await x.ctx.route('**/api/ask/route', (rt) => rt.fulfill({ json: { act: { output: 'new-page', path: '/blocks/tides', text: 'A page on the tides' } } }));
    await x.ask('A page on the tides');
    await x.$('.nx-ask-path input').waitFor();
    await x.$('.nx-ask textarea').press('Enter');
    const np = x.live('page/new');
    await np.up();
    const at = new Date().toISOString();
    await np.say({ type: 'thread', thread: { id: 't_np13c', kind: 'designer', selector: 'main', label: 'A new page', createdAt: at, newPage: { path: '/blocks/tides' }, entries: [{ id: 'e_np', author: 'designer', at, text: 'A page on the tides' }] } });
    await quiet(x, 40);
    await np.say({ type: 'draft', tool: 'make_page', html: '<div><h1>The tides</h1><p>Twice a day.</p></div>' });
    await quiet(x, 40);
    const n = await tale(x);
    holds(n, 'a new page');
    must(n.lines.some((l) => l.text === 'Written so far: down to “The tides”.'), 'down to its last heading', n.lines);
    await np.end();
    await x.over();
  });

  await step('a change of a part, and variants of a block: the same', async () => {
    const x = await up('/blocks');
    if (!(await x.$('.nx-bar [data-n=point].on').count())) await x.$('.nx-bar [data-n=point]').click();
    await x.page.locator('main h2').first().click();
    let go;
    await x.ctx.route('**/api/reply', async (rt) => { await new Promise((ok) => { go = ok; }); await rt.fallback(); }, { times: 1 });
    await x.ask('Make this line larger zz-larger');
    for (let i = 0; i < 100 && !go; i += 1) await x.page.waitForTimeout(50);
    await quiet(x, 80);
    const id = await x.page.evaluate(() => Object.keys(window.__stardustLive.state.working)[0]);
    const k = await tale(x, id);
    holds(k, 'a part');
    must(same(await x.$('.nx-card.open .nx-tale p').allInnerTexts(), k.last), 'on its card', k.lines);
    go();
    await x.until((i) => !window.__stardustLive.state.working[i], id);
    must(!(await x.$('.nx-card.open .nx-tale').count()), 'gone with the answer', null);
    // the next request on the same part tells its own, from its own start
    go = null;
    await x.ctx.route('**/api/reply', async (rt) => { await new Promise((ok) => { go = ok; }); await rt.fallback(); }, { times: 1 });
    await x.ask('And bolder zz-larger');
    for (let i = 0; i < 100 && !go; i += 1) await x.page.waitForTimeout(50);
    await quiet(x, 60);
    const k2 = await tale(x, id);
    holds(k2, 'the next request');
    must(k2.t0 > k.now && k2.lines.length < 5, 'its own', [k, k2]);
    go();
    await x.until((i) => !window.__stardustLive.state.working[i], id);
  });

  await step('a question asked while a run goes is given its state as facts, in names; it has a card of its own under the run\'s, which stays open and goes on', async () => {
    const x = await up();
    await x.board();
    const { R, live } = await run(x, 'tale4', 'two ways to say it');
    await live.say({ type: 'thread', thread: R.thread }, { type: 'result', entry: R.plans }, { type: 'result', entry: R.made[0] });
    await x.until(() => window.__slNext.tale('live')?.lines.some((l) => /is written/.test(l.text)));
    await x.ctx.unroute('**/api/ask/route');
    x.act({ output: 'answer' });
    await x.ask('How far is it?');
    await x.until(() => window.__slNext.panel().cards.some((c) => c.kind === 'answer' && /second draft/.test(c.did)));
    const [b] = x.answers;
    must(b.now?.length === 1 && b.now[0].asked === 'two ways to say it' && b.now[0].what === 'variants of the page' && same(b.now[0].planned, ['Quote first', 'Short and plain']) && same(b.now[0].made, ['Quote first']) && b.now[0].doing === 'Writing “Short and plain”', 'its state', b.now);
    must(!ID.test(JSON.stringify(b.now)), 'no id in it', b.now);
    const cards = (await x.nx('panel')).cards;
    const [i, j] = [cards.findIndex((c) => c.id === `run:${R.thread.id}`), cards.findIndex((c) => c.kind === 'answer')];
    must(i >= 0 && j > i && cards[j].open, 'older above, newer below', cards);
    const inSight = () => x.page.evaluate(() => { const r = document.querySelector('#stardust-host').shadowRoot; const list = r.querySelector('.nx-list').getBoundingClientRect(); return [r.querySelector('.nx-run .nx-tale p:last-child'), r.querySelector('.nx-answer .nx-did')].map((e) => { const b2 = e?.getBoundingClientRect(); return !!b2 && b2.height > 0 && b2.top >= list.top - 1 && b2.bottom <= list.bottom + 1; }); });
    must(same(await inSight(), [true, true]), 'both in sight', await inSight());
    must(!(await x.$('.nx-run .nx-pl').count()) && (await x.$('.nx-run .nx-tale p').count()) <= 2, 'the run\'s card is short beside it', null);
    const n = (await lines(x)).length;
    await quiet(x, 60);
    must((await lines(x)).length > n, 'the run goes on telling', await lines(x));
    must(!ID.test(await x.$('.nx-panel').innerText()), 'no id on the screen', await x.$('.nx-panel').innerText());
    await h.shot('question', x.page);
    await live.end();
    await x.over();
  });

  await step('the end: a long list of what Stardust says it did is left out, what was mended is named; the pieces of a run by their names', async () => {
    const x = await up();
    await x.board();
    const { R, live } = await run(x, 'tale5', 'two ways to say it');
    await live.say({ type: 'thread', thread: R.thread }, { type: 'result', entry: R.plans }, { type: 'result', entry: R.made[0] }, { type: 'result', entry: R.made[1] });
    x.world.threads.push(R.done());
    x.world.sets.push(R.set);
    const at = new Date().toISOString();
    x.review = () => sse({ type: 'result', entry: { id: 'e_lk', author: 'stardust', at, text: 'A calmer band', proposal: { id: 'p_lk', reach: { level: 'variant', block: 'teaser', look: { class: 'calm-band' } } } } }, { type: 'result', entry: { id: 'e_r', author: 'stardust', at, text: 'Both had problems, and I changed each once. They are not confirmed yet.\n\n- **Quote first** ("calm-band"): on a desktop the cards were cut.\n- **Short and plain**: the numbers were missing.' } }, { type: 'revised', pages: [] });
    await live.say({ type: 'set', set: R.set });
    await live.end();
    await x.over();
    const end = await x.$('.nx-card.open .nx-looked').innerText();
    must(end === 'Stardust looked at the result, and mended the new look “Calm band” of Teaser. Checked on a desktop and a phone: nothing broken.', 'its end', end);
  });

  await step('a change of the design system: the same', async () => {
    const kit = siteKit(h);
    const RED = { name: 'Red', path: 'color.brand', css: '--brand', value: '#b3261e', role: '', from: 'tokens' };
    const x = await kit.up(null, { as: { site: { design: { ...DESIGN, state: 'read', name: 'Harbour', tokens: 1 } }, foundation: { foundation: { ...FOUND, colours: [RED, FOUND.colours[1]], counts: { ...FOUND.counts, fromTokens: 1, fromCss: 8 } } } } });
    await x.ctx.route('**/api/ask/route', (r) => r.fulfill({ status: 404, json: { error: 'none' } }));
    await x.visit(`${HOME}?sl-system`);
    await x.read();
    await x.drawn();
    await x.page.evaluate((n) => window.__slNext.pace?.(n), PACE);
    await x.page.route('**/api/design/draft/ask', async (r) => { await new Promise((ok) => { setTimeout(ok, 3000); }); await r.fallback().catch(() => {}); });
    await x.page.locator('[data-fd="colours:0"]').click();
    await x.page.keyboard.type('A deeper red');
    await x.page.keyboard.press('Enter');
    await x.until(() => window.__slNext.tale?.('system')?.lines.length > 1);
    holds(await tale(x, 'system'), 'under way');
    must(same(await x.page.locator('#stardust-host .nx-sys.open .nx-tale p').allInnerTexts(), (await tale(x, 'system')).last), 'on its card', [await tale(x, 'system'), await x.page.locator('#stardust-host .nx-sys').allInnerTexts()]);
    await x.until(() => { const s = window.__slNext.system(); return s?.read === 'read' && s.cards.length === 1 && s.cards.every((c) => !c.live && !c.looking); });
    holds(await tale(x, 'system'), 'the design system');
  });
}
