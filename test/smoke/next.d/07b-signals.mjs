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
// Step 7, at full size: the signals. The visits, the suggested actions and what is made of them are the kit's answers, line for line what
// the server's look like; nothing here may reach a model (every route that does is counted, and must stay at none).
import { signalsKit, must, same, sse, FIELD, S5, DATA, ACTS, LEFT, act } from '../next-signals.mjs';

export default async (h) => {
  const { T } = h;
  const { step, up, drop, dropped, adds } = await signalsKit(h);

  await step('D shows how the page is used, where one stands: the page and its address stay, one large number, every share with its whole', async () => {
    const x = await up();
    must(await x.$('.nx-bar [data-n=used]').getAttribute('aria-disabled') === null && !(await x.s()).on && !(await x.marks()), 'off until asked for', await x.s());
    await x.page.evaluate(() => { window.t_mine = 7; scrollTo(0, 120); });
    const at = x.page.url();
    await x.d();
    await x.read();
    const s = await x.s();
    must((await x.nx('where')).view === 'full' && x.page.url() === at && await x.page.evaluate(() => window.t_mine === 7 && scrollY === 120), 'the same page, in place', x.page.url());
    must(s.face === 'signals' && s.reach === 'page' && s.width === 360 && !s.wide, 'its panel', s);
    must(same(s.figure, { value: '8,200', label: 'views in 30 days' }) && await x.$('.nx-sg-one b').count() === 1, 'one large number', s.figure);
    must(same(s.charts.map((c) => c.kind), ['bar', 'bar', 'pie', 'ruler']) && s.charts.slice(0, 3).every((c) => adds(c.parts)) && same(s.charts[0].parts, [71, 29]), 'shares add to their whole', s.charts);
    must(same(s.charts[3].parts, [98, 71, 38, null, 0]) && /38–46%/.test(await x.$('[data-chart=ruler]').innerText()) && /What does it cost|Accordion/.test(await x.$('[data-chart=ruler] li:nth-child(4)').innerText()) && /\?$/.test((await x.$('[data-chart=ruler] li:nth-child(4)').innerText()).trim()), 'not known is no zero, a range is a range', [s.charts[3], await x.$('[data-chart=ruler]').innerText()]);
    must(same(s.sources, ['Usage data', 'survey.csv']) && same(s.rows.map((r) => r.chip), ['A variant of the page', 'Change this page', 'Variant for people on phones']), 'its sources and what it suggests', s);
    must((await x.nx('bar')).lit.includes('used') && !(await x.toasts()).trim() && x.model.length === 0, 'the toolbar’s place is lit; no toast, no model', [await x.nx('bar'), x.model]);
    must(/Ask about how this page is used/.test(await x.$(FIELD).getAttribute('placeholder')), 'the ask is about it', await x.$(FIELD).getAttribute('placeholder'));
    await x.until(() => !document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-panel').getAnimations().length);
    await h.shot('page', x.page);
    await x.page.evaluate(() => { const r = document.querySelector('#stardust-host').shadowRoot; r.querySelector('.nx-body, .nx-list')?.scrollTo(0, 9999); r.querySelector('.nx-face').scrollTop = 9999; });
    await h.shot('page-acts', x.page);
    await x.d();
    await x.until(() => !window.__slNext.signals().on);
    must(!(await x.marks()) && !(await x.nx('panel')).open && !(await x.nx('bar')).lit.includes('used'), 'D again: as it was', await x.nx('panel'));
    must(x.reads === 1, 'read once', x.reads);
  });

  await step('the marks: a bar and a chip for each block that is known, a circle where a click leads somewhere, a ring where it does nothing; none for what is not known', async () => {
    const x = await up();
    await x.d();
    await x.read();
    const s = await x.s();
    must(s.marks.bars === 3 && same(s.marks.chips, ['98% saw this', '64%', '20%', '71% saw this', '40%', '38–46% saw this', '100%']) && s.marks.circles === 3 && s.marks.rings === 1, 'what is marked', s.marks);
    const near = async (say) => {
      const m = await x.marks();
      const [hero, morning, evening] = [await x.box(S5[0]), await x.box(S5[1]), await x.box(S5[2])];
      const bars = m.bars.filter((b) => b[2] > 0);
      must(Math.abs(bars[0][1] - hero[1]) <= 2 && Math.abs(bars[0][3] - hero[3]) <= 2 && Math.abs(bars[1][1] - morning[1]) <= 2 && Math.abs(bars.at(-1)[1] - evening[1]) <= 2 && Math.abs(bars[0][0]) <= 1 && Math.abs(bars[0][2] - 24 * 0.98) <= 0.5, `${say}: bars as tall as their blocks`, [m.bars, hero, morning, evening]);
      const cta = await x.box('a[href^="/plans"]');
      must(Math.abs(m.dots[0][0] + m.dots[0][2] / 2 - (cta[0] + cta[2] / 2)) <= 2 && Math.abs(m.dots[0][1] + m.dots[0][3] / 2 - (cta[1] + cta[3] / 2)) <= 2, `${say}: the circle on its link`, [m.dots[0], cta]);
    };
    await near('at rest');
    await x.page.mouse.move(400, 300);
    await x.page.mouse.wheel(0, 260);
    await x.until(() => scrollY > 200);
    await x.page.evaluate(() => new Promise((ok) => { requestAnimationFrame(() => requestAnimationFrame(ok)); }));
    await near('scrolled');
    // what opens on the page pushes the rest down: its marks go with it
    const teaser = (await x.box('a[href="./contact.html"]'))[1];
    await x.page.evaluate(() => { document.querySelector('details').open = true; });
    await x.until((y) => { const l = document.querySelector('[data-sl-signals]').shadowRoot; const a = document.querySelector('a[href="./contact.html"]').getBoundingClientRect(); const d = [...l.querySelectorAll('.dot')].at(-1).getBoundingClientRect(); return a.y > y + 200 && Math.abs(d.y + d.height / 2 - (a.y + a.height / 2)) <= 2; }, teaser);
    // a page that throws the layer away gets it back
    await x.page.evaluate(() => { document.querySelector('[data-sl-signals]').remove(); dispatchEvent(new Event('scroll')); });
    await x.until(() => !!document.querySelector('[data-sl-signals]'));
    // resting on one says it; a press goes to the page
    await x.page.evaluate(() => { document.querySelector('details').open = false; scrollTo(0, 0); });
    await x.until(() => { const l = document.querySelector('[data-sl-signals]').shadowRoot; return Math.abs(l.querySelector('.bar').getBoundingClientRect().y - document.querySelector('.hero').getBoundingClientRect().y) < 2; });
    const c = await x.box('a[href^="/plans"]');
    await x.page.mouse.move(c[0] + c[2] / 2, c[1] + c[3] / 2, { steps: 3 });
    must((await x.marks()).tip === '64% of the clicks in this block go here', 'its sentence', (await x.marks()).tip);
    must(await x.page.evaluate(([a, b]) => document.elementFromPoint(a, b).closest('[data-sl-signals]') === null, [c[0] + c[2] / 2, c[1] + c[3] / 2]), 'nothing lies over the page', null);
    await h.shot('marks', x.page);
    await x.visit('/used-body');
    await x.d();
    await x.read();
    await near('in a body that is placed');
  });

  await step('the flow is 640 wide and each column adds to its whole; in a window without the room it is a list; how it ends is the panel’s width again', async () => {
    const x = await up();
    await x.d();
    await x.read();
    await x.$('[data-k="sg-flow"]').click();
    await x.until(() => window.__slNext.signals().width === 640);
    const f = (await x.s()).charts.find((c) => c.kind === 'flow');
    must(f.parts.length === 3 && f.parts.every(adds), 'three columns, each its whole', f.parts);
    const words = await x.$('.nx-sg-flow').getAttribute('aria-label');
    must(/Google search 5[01]%/.test(words) && /Nothing 6[12]%/.test(words) && /Leave 6[12]%/.test(words) && /Plans 2[56]%/.test(words) && !/Contact/.test(words), 'its words; under 4% is with the others', words);
    must(await x.$('.nx-sg-flow rect').count() === f.parts.flat().length && await x.shadow((r) => { const [a, b] = [r.querySelector('.nx-sg-flow'), r.querySelector('.nx-face')].map((e) => e.getBoundingClientRect()); return a.left >= b.left - 1 && a.right <= b.right + 1; }), 'drawn inside the panel', null);
    const over = () => x.shadow((r) => { const [p, b] = [r.querySelector('.nx-panel'), r.querySelector('.nx-bar')].map((e) => e.getBoundingClientRect()); return p.left < b.right && p.bottom > b.top; });
    must(!(await over()), 'clear of the toolbar', null);
    await x.shadow((r) => { r.querySelector('[data-chart=flow]').scrollIntoView({ block: 'center' }); });
    await h.shot('flow', x.page);
    await x.page.setViewportSize({ width: 1000, height: 800 });
    await x.until(() => window.__slNext.signals().width === 360);
    must(await x.$('.nx-sg-flow').count() === 0 && (await x.s()).charts.find((c) => c.kind === 'flow').parts.every(adds) && await x.$('[data-chart=flow] li').count() > 5, 'as a list', (await x.s()).charts);
    await h.shot('flow-list', x.page);
    await x.page.setViewportSize({ width: 1280, height: 800 });
    await x.until(() => window.__slNext.signals().width === 640);
    await x.$('[data-k="sg-flow"]').click();
    await x.until(() => window.__slNext.signals().width === 360);
    // a view from before the rows were kept: its second half says nothing of where a visit came from
    const old = await x.page.evaluate((l) => window.t_nx.flow({ links: [{ source: 'from direct', target: l, value: 0.5 }, { source: 'from paid', target: 'clicked in hero', value: 0.5 }, { source: 'clicked in hero', target: 'to /plans', value: 0.5 }] }), LEFT);
    must(/data-parts="50,50\|50,50\|50,50"/.test(old) && (old.match(/stroke="var\(--nx-ink-3\)"/g) || []).length === 2, 'from its links', old.slice(0, 200));
    must(same(await x.page.evaluate(() => [window.t_nx.whole([{ share: 1 / 3 }, { share: 1 / 3 }, { share: 1 / 3 }]).map((p) => p.n), window.t_nx.whole([{ share: 0.5 }, { share: null }]).map((p) => [p.label, p.n]), window.t_nx.whole([{ share: 0.8 }, { share: 0.6 }]), window.t_nx.whole([{ share: 0.999 }, { share: 0.001 }]).map((p) => p.n)]), [[34, 33, 33], [[null, 50], ['Not known', 50]], [], [100]]), 'whole numbers of a whole', null);
  });

  await step('a part that is chosen comes first: how many saw its block, on what, its clicks and what is suggested for it; let go, the page again', async () => {
    const x = await up();
    await x.d();
    await x.read();
    await x.page.locator(`${S5[1]} p`).click();
    await x.until(() => window.__slNext.signals().reach === 'part' && window.__slNext.signals().charts[0].kind === 'dots');
    const s = await x.s();
    must(same(s.charts[0].parts, [62, 90]) && !s.charts.some((c) => c.name === 'Its clicks') && s.rows[0].id === 'a_cols' && /71% saw this\. 5% clicked in it\./.test(await x.$('[data-b=part]').innerText()) && /40% of its clicks land on the picture, which does nothing/.test(await x.$('[data-b=part]').innerText()), 'the block of the part', [s.charts, s.rows, await x.$('[data-b=part]').innerText()]);
    must(/Suggested for this part/.test(await x.$('[data-b=acts]').innerText()) && s.on && s.face === 'signals', 'and what to do there', null);
    await h.shot('part', x.page);
    await x.page.locator(`${S5[3]} summary`).click();
    await x.until(() => /not recorded/.test(document.querySelector('#stardust-host').shadowRoot.querySelector('[data-b=part]').innerText));
    await x.$('[data-k="sg-page"]').click();
    await x.until(() => window.__slNext.signals().reach === 'page');
    must((await x.s()).on && (await x.s()).rows[0].id === 'a_hero', 'the page', await x.s());
  });

  await step('C puts the panel away and the marks stay, C again and it is the signals; D ends them and what was open before is open', async () => {
    const x = await up();
    await x.key('c');
    await x.until(() => window.__slNext.panel().open);
    await x.d();
    await x.read();
    await x.key('c');
    await x.until(() => !window.__slNext.panel().open);
    must((await x.s()).on && (await x.marks()).bars.length > 2 && (await x.nx('bar')).lit.includes('used'), 'the marks stay', await x.s());
    await x.key('c');
    await x.until(() => window.__slNext.signals().face === 'signals');
    await x.d();
    await x.until(() => !window.__slNext.signals().on);
    must((await x.nx('panel')).open && (await x.s()).face === 'changes' && !(await x.marks()), 'the changes, as before the first D', await x.nx('panel'));
    // typed, D is a letter; with a modifier it is the browser's; put away with Stardust, they do not come back with it
    await x.$(FIELD).click();
    await x.page.keyboard.type('dd');
    must(await x.words() === 'dd' && !(await x.s()).on, 'a letter', await x.words());
    await x.$(FIELD).fill('');
    await x.page.evaluate(() => { const r = document.querySelector('#stardust-host').shadowRoot; r.activeElement?.blur(); });
    await x.page.keyboard.press('Shift+D');
    must(!(await x.s()).on, 'with a modifier, nothing', null);
    await x.d();
    await x.read();
    await x.page.evaluate(() => window.__stardustLive.toggle());
    await x.until(() => !document.querySelector('[data-sl-signals]'));
    await x.page.evaluate(() => window.__stardustLive.toggle());
    must(!(await x.s()).on && !(await x.marks()), 'off, as when Stardust opens', await x.s());
  });

  await step('no usage data, no key for it, and a read that failed are three things said; the other sources and their suggestions stay', async () => {
    const x = await up('/used-none', { data: null });
    await x.d();
    await x.read();
    let s = await x.s();
    must(s.figure === null && s.charts.length === 0 && same(s.sources, ['Usage data', 'survey.csv']) && s.rows.length === 3 && s.says.some((w) => w === 'This page has no usage data yet.') && !s.says.some((w) => /could not be read/.test(w)), 'none', s);
    must((await x.marks()).bars.length === 0 && await x.$('[data-k="sg-key"]').count() === 0 && await x.$('[data-k="sg-look"]').count() === 0, 'no marks, and nothing to look closer at', await x.marks());
    x.got.data = { error: 'There is no usage data key for www.example.com yet.', code: 'nokey' };
    await x.visit('/used-none');
    await x.d();
    await x.read();
    await dropped(/^variants\/data:/);
    must((await x.s()).says.some((w) => /^This page has no usage data yet\. Connect usage data$/.test(w)), 'no key: how to connect it', (await x.s()).says);
    await x.$('[data-k="sg-key"]').click();
    await x.until(() => window.__slNext.signals().says.some((w) => /needs its key/.test(w)));
    await h.shot('no-key', x.page);
    x.got.data = { error: 'The service is tired.' };
    await x.visit('/used-none');
    await x.d();
    await x.read();
    await dropped(/^variants\/data:/);
    s = await x.s();
    must(s.says.some((w) => /The usage data could not be read: The service is tired\. Read again/.test(w)) && !s.says.some((w) => /no usage data yet/.test(w)) && s.rows.length === 3, 'a failure is said as one', s.says);
    await h.shot('failed', x.page);
    // files that did not come, and no visit in the others: the same; some of them, with visits: said beside the figure
    const part = (views) => ({ ...DATA, facts: { ...DATA.facts, views, unread: { files: 4, of: 30 } } });
    x.got.data = part(0);
    x.got.acts = [];
    await x.$('[data-k="sg-read"]').click();
    await x.until(() => window.__slNext.signals().says.some((w) => /could not be read: its files did not come/.test(w)) && window.__slNext.signals().says.some((w) => /^What the visitors do is not known, so nothing is suggested from it\. Say what you would like better\.$/.test(w)));
    must(!(await x.s()).says.some((w) => /Nothing stands out/.test(w)), 'not known is not told as nothing', (await x.s()).says);
    x.got.acts = ACTS;
    x.got.data = part(8200);
    await x.$('[data-k="sg-read"]').click();
    await x.until(() => window.__slNext.signals().says.some((w) => /^4 of 30 files of visits could not be read: there may be more than these\. Read again$/.test(w)) && window.__slNext.signals().figure);
    x.got.data = DATA;
    await x.$('[data-k="sg-read"]').click();
    await x.until(() => window.__slNext.signals().figure?.value === '8,200');
    // the suggestions, not read; what was ticked is kept
    await x.row('a_hero').locator('input').check();
    x.got.acts = { error: 'The findings are locked.' };
    await x.d();
    await x.until(() => !window.__slNext.signals().on);
    await x.d();
    await x.until(() => window.__slNext.signals().says.some((w) => /The suggestions could not be read: The findings are locked/.test(w)));
    drop(/define\/actions/);
    must((await x.s()).rows.find((r) => r.id === 'a_hero').tick, 'the tick is kept', (await x.s()).rows);
  });

  await step('the suggestions: what is ticked is split by the server’s words; one selected marks its place; reworded, moved and ticked, they are as they were left, after a load too', async () => {
    const x = await up();
    await x.d();
    await x.read();
    must((await x.marks()).place.length === 0 && await x.$('[data-k="sg-do"]').isDisabled(), 'at rest nothing is marked', await x.marks());
    await x.row('a_cols').locator('p').first().click();
    await x.until(() => window.__slNext.signals().rows.find((r) => r.sel)?.id === 'a_cols');
    const [p, b] = [(await x.marks()).place[0], await x.box(S5[1])];
    must(Math.abs(p[0] - b[0]) <= 3 && Math.abs(p[1] - b[1]) <= 3 && Math.abs(p[2] - b[2]) <= 6, 'its place on the page', [p, b]);
    await h.shot('selected', x.page);
    await x.row('a_who').locator('p').first().click();
    await x.until(() => { const l = document.querySelector('[data-sl-signals]').shadowRoot.querySelectorAll('.place'); return l.length === 1 && l[0].getBoundingClientRect().height > document.querySelector('main').getBoundingClientRect().height - 10; });
    await x.row('a_hero').locator('input').check();
    await x.row('a_cols').locator('input').check();
    await x.until(() => window.__slNext.signals().split === 'The server says 2: one page and one variant.');
    must(/2 ticked/.test(await x.$('.nx-sg-foot').innerText()) && x.model.length === 0, 'counted; nothing is made', x.model);
    await x.row('a_cols').locator('select').selectOption('variant');
    await x.until(() => window.__slNext.signals().rows.find((r) => r.id === 'a_cols').chip === 'A variant of the page');
    await x.row('a_cols').locator('[data-k="sg-reword"]').click();
    await x.page.keyboard.type(' to see');
    // the list read again while one types: the words and the cursor stay
    await x.page.evaluate(() => window.t_nx.sync());
    await x.page.keyboard.type(' more');
    must(await x.row('a_cols').locator('textarea').inputValue() === 'Make the picture lead somewhere to see more', 'typed on', await x.row('a_cols').locator('textarea').inputValue());
    await x.page.keyboard.press('Enter');
    await x.until(() => window.__slNext.signals().rows.find((r) => r.id === 'a_cols').text === 'Make the picture lead somewhere to see more');
    await x.row('a_hero').locator('[data-k="sg-why"]').click();
    must(/62 of 100 find a_hero/.test(await x.row('a_hero').innerText()), 'its findings', await x.row('a_hero').innerText());
    await x.visit('/used');
    must(!(await x.s()).on && !(await x.nx('panel')).open && !(await x.marks()), 'off after a load', await x.nx('panel'));
    await x.d();
    await x.read();
    must(same((await x.s()).rows.map((r) => [r.tick, r.text === 'Make the picture lead somewhere to see more', r.chip]), [[true, false, 'A variant of the page'], [true, true, 'A variant of the page'], [false, false, 'Variant for people on phones']]), 'as they were left', (await x.s()).rows);
    // the same list on the page's board
    await x.key('b');
    await x.board();
    await x.d();
    await x.read();
    must(same((await x.s()).rows.filter((r) => r.tick).map((r) => r.id), ['a_hero', 'a_cols']), 'and on the board', (await x.s()).rows);
  });

  await step('"Do these" goes out to the board and asks for what was ticked there; when it does not open nothing is asked for and the ticks stay; a script’s press does nothing', async () => {
    const x = await up();
    const asked = [];
    await x.ctx.route('**/api/define/do', (r) => { asked.push(r.request().postDataJSON().ticked); return r.fulfill({ json: { runs: [{ output: 'variants', text: 'Say in the first words what the page is for', n: 1, names: ['First words'], intents: ['i_1'], findings: ['f_1'] }] } }); });
    await x.d();
    await x.read();
    await x.row('a_hero').locator('input').check();
    await x.until(() => window.__slNext.signals().split);
    await x.page.evaluate(() => { document.querySelector('#stardust-host').shadowRoot.querySelector('[data-k="sg-do"]').click(); });
    must(asked.length === 0, 'by hand only', asked);
    await x.$('[data-k="sg-do"]').click();
    await x.board();
    await x.live().up();
    must(asked.length === 1 && asked[0][0].id === 'a_hero' && same((await x.live().body()).intents, ['i_1']) && !(await x.s()).on && !(await x.marks()), 'on the board, its run', [asked, await x.s()]);
    await h.shot('do', x.page);
    await x.ctx.close();
    // the board does not come up
    const y = await up();
    await y.ctx.route('**/api/define/do', (r) => { asked.push(1); return r.fulfill({ json: { runs: [{ output: 'variants', text: 'It', n: 1, names: ['It'], intents: [], findings: [] }] } }); });
    await y.d();
    await y.read();
    for (const id of ['a_hero', 'a_who']) await y.row(id).locator('input').check();
    await y.page.evaluate(() => window.t_nx.out(async () => {}));
    await y.$('[data-k="sg-do"]').click();
    await y.until(() => /the board did not open/.test(window.__slNext.signals().note));
    const s = await y.s();
    must(!y.model.includes('variants/make') && s.on && same(s.rows.filter((r) => r.tick).map((r) => r.id), ['a_hero', 'a_who']) && (await y.nx('where')).view === 'full', 'nothing started, both still ticked', [y.model, s.rows]);
  });

  await step('the sources open where they live: the usage data, the site’s skills, the notes and their files; what is typed is there again, on the board and after a load too', async () => {
    const x = await up();
    let skills = null;
    await x.ctx.route('**/api/skills*', (r) => r.fulfill(skills ? { json: { skills, can: true } } : { status: 400, json: { error: 'The repository did not answer.' } }));
    const sent = [];
    await x.ctx.route('**/api/skills/install', (r) => { sent.push(r.request().postDataJSON()); return r.fulfill({ json: { skills: [{ id: 'survey', label: 'Survey', slot: 'evidence', repo: 'acme/evidence', ref: '3f2a9c1' }], installed: 'survey', can: true } }); });
    await x.d();
    await x.read();
    await x.$('.nx-sg-from [data-i=usage]').click();
    must(/8,200 views, told from 82 sampled ones/.test(await x.$('[data-home=usage]').innerText()), 'where the visits are from', await x.$('[data-home=usage]').innerText());
    await x.$('[data-k="sg-back"]').click();
    await x.$('.nx-sg-from [data-i=know]').click();
    await x.$('.nx-sg-know .know').fill('We sell most in the morning.');
    await x.$('.nx-sg-know .keep').fill('Keep the price.');
    await h.shot('know', x.page);
    await x.$('[data-k="sg-back"]').click();
    await x.until(() => window.__slNext.signals().sources.includes('Your notes'));
    await x.$('[data-k="sg-add"]').click();
    await x.$('.nx-sg-add [data-i=skills]').click();
    await x.until(() => /could not be read: The repository did not answer/.test(document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-sg-skills').innerText));
    drop(/skills/);
    skills = [];
    await x.$('.nx-sg-skills .nx-btn').click();
    await x.$('.nx-sg-skills input[name=repo]').waitFor();
    for (const [n, v] of [['repo', 'acme/evidence'], ['ref', '3f2a9c1'], ['file-module', 'skills/survey/run.js']]) await x.$(`.nx-sg-skills input[name="${n}"]`).fill(v);
    await x.page.evaluate(() => { document.querySelector('#stardust-host').shadowRoot.querySelector('.sk-go').click(); });
    must(sent.length === 0 && await x.$('.sk-go').isEnabled(), 'not by a script', sent); // (a press that counts turns it off at once)
    await x.$('.nx-sg-skills input[name=ref]').press('Enter');
    await x.until(() => /Installed Survey/.test(document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-sg-skills').innerText));
    must(sent.length === 1 && sent[0].skill.repo === 'acme/evidence', 'added once', sent);
    await h.shot('skills', x.page);
    const before = x.reads;
    await x.$('[data-k="sg-back"]').click();
    await x.until(() => !window.__slNext.signals().work && window.__slNext.signals().figure);
    must(x.reads === before + 1, 'and what is known is read again', x.reads);
    await x.visit('/used');
    await x.d();
    await x.read();
    must((await x.s()).sources.includes('Your notes'), 'after a load', (await x.s()).sources);
    await x.$('.nx-sg-from [data-i=know]').filter({ hasText: 'Your notes' }).click();
    must(await x.$('.nx-sg-know .know').inputValue() === 'We sell most in the morning.' && await x.$('.nx-sg-know .keep').inputValue() === 'Keep the price.', 'as typed', await x.$('.nx-sg-know .know').inputValue());
    // out to the board: the same words in the same place
    await x.key('b');
    await x.board();
    must(!(await x.s()).on, 'off on the board', null);
    await x.d();
    await x.read();
    await x.$('.nx-sg-from [data-i=know]').filter({ hasText: 'Your notes' }).click();
    must(await x.$('.nx-sg-know .know').inputValue() === 'We sell most in the morning.' && await x.$('.nx-sg-know .keep').inputValue() === 'Keep the price.', 'as typed, on the board', await x.$('.nx-sg-know .know').inputValue());
  });

  await step('a file among what one knows is evidence, content with a click; it is a source, there again after a load, and what it says is read', async () => {
    const x = await up();
    await x.ctx.route('**/api/findings/attachments', (r) => r.fulfill({ json: { findings: [{ id: 'f_1', says: 'Most people come before noon.' }], picked: ['f_1'] } }));
    await x.d();
    await x.read();
    await x.$('[data-k="sg-add"]').click();
    const chooser = x.page.waitForEvent('filechooser');
    await x.$('[data-k="sg-file"]').click();
    await (await chooser).setFiles({ name: 'mornings.txt', mimeType: 'text/plain', buffer: Buffer.from('Most people come before noon.') });
    const file = x.$('.nx-sg-know .sl-pv-files > span').filter({ hasText: 'mornings.txt' });
    await file.locator('.as').waitFor();
    await x.$('.sl-pv-found button').click();
    await x.until(() => /Most people come before noon/.test(document.querySelector('#stardust-host').shadowRoot.querySelector('.sl-pv-found')?.innerText || ''));
    must(/evidence/i.test(await file.locator('.as').innerText()), 'evidence', await file.innerText());
    await h.shot('file', x.page);
    await file.locator('.as').click();
    await x.until(() => /content/i.test(document.querySelector('#stardust-host').shadowRoot.querySelector('.sl-pv-files .as').innerText));
    await x.$('[data-k="sg-back"]').click();
    await x.until(() => window.__slNext.signals().sources.includes('mornings.txt'));
    await x.visit('/used');
    await x.d();
    await x.read();
    must((await x.s()).sources.includes('mornings.txt'), 'after a load', (await x.s()).sources);
  });

  await step('"Look closer": nothing of it before the press; as most visitors see it, without a card or a tint; it can be stopped, fails in words, and what it finds is suggested', async () => {
    const x = await up();
    let bundles = 12;
    let issues = null;
    const sent = [];
    await x.ctx.route('**/api/optel/source', (r) => r.fulfill({ json: { domain: 'www.example.com', hasKey: true } }));
    const views = [{ w: 1, m: [], b: [0], c: [[0, 1, 0]], f: 0 }];
    const one = (device, share) => ({ device, deviceShare: share, estViews: 5000, bundles, channels: [], bounce: 0.5, dict: ['.hero', '/plans'], views });
    await x.ctx.route('**/api/optel/read', (r) => r.fulfill(sse({ type: 'pack', pack: { domain: 'www.example.com', path: '/used', days: 30, total: 1, byDevice: { mobile: one('mobile', 0.71), desktop: one('desktop', 0.29) } } })));
    await x.ctx.route('**/api/optel/issues', async (r) => { sent.push(r.request().postDataJSON().input); await issues; await r.fulfill(sse({ type: 'result', summary: 'Read.', issues: [] })).catch(() => {}); });
    await x.d();
    await x.read();
    const says = (re) => x.until((q) => new RegExp(q).test(document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-sg-look').innerText), re.source);
    must(/About half a minute/.test(await x.$('.nx-sg-look').innerText()) && x.model.length === 0, 'offered, not begun', x.model);
    const look = x.$('[data-k="sg-look"]');
    await look.click();
    await says(/only 12 visits were recorded on phones/);
    must(sent.length === 0, 'too few: no question to a model', sent);
    bundles = 90;
    let go = null;
    issues = new Promise((ok) => { go = ok; });
    await look.click();
    await says(/Reading each section/);
    must(await x.$('.startwrap').evaluate((e) => !e.children.length) && sent.length === 1 && sent[0].facts.device === 'mobile' && sent[0].dims[0] === 390 && await x.page.locator('[data-sl-frame]').count() === 0, 'as a phone, no card', sent[0]?.facts);
    // how far they get is what the panel says for phones, never "nobody" where the visits' own markup is not found on this page
    const far = sent[0].sections.map((q) => [q.reach, q.most ?? null]);
    must(sent[0].sections.length >= 5 && far.every(([r]) => r !== 0) && same(far.slice(0, 3), [[0.97, null], [0.62, null], [0.38, 0.46]]) && sent[0].curve.every(([, r]) => r !== 0), 'a range is a range, not known is not zero', [sent[0].sections.map((q) => [q.sel, q.y, q.reach, q.most]), sent[0].curve]);
    await x.$('[data-k="sg-stop"]').click();
    await says(/Stopped\./);
    go();
    x.got.acts = [act('a_look', 'Bring the price up', 'accordion', S5[3], 'page', ['page'], { issue: true }), ...ACTS];
    await look.click();
    await says(/Read as a phone shows it\. 1 suggestion added/);
    must((await x.s()).rows[0].id === 'a_look' && (await x.nx('panel')).cards.length === 0, 'suggested, no comment', (await x.s()).rows);
  });

  await step('the audiences a skill sized: of all views, and each one’s own figure is said to be its own; in the light theme it reads', async () => {
    const x = await up();
    await x.d();
    await x.read();
    const crowd = (a) => x.page.evaluate((l) => window.t_nx.crowd({ facts: { views: 8200, sampled: 82, days: 30 }, audiences: l }), a);
    await crowd([{ id: 'a', label: 'Regulars', share: 0.6, didNothing: 0.4 }, { id: 'b', label: 'First time', share: 0.3, lowSample: true, didNothing: 0.8 }]);
    await x.until(() => window.__slNext.signals().charts.some((c) => c.name === 'Who visits'));
    must(same((await x.s()).charts.find((c) => c.name === 'Who visits').parts, [60, 30, 10]) && /First time \(few visits\): 80% of these visitors did nothing here/.test(await x.$('.nx-sg-own').innerText()), 'parts of a whole', await x.$('.nx-sg-own').innerText());
    await crowd([{ id: 'a', label: 'Regulars', share: 0.7 }, { id: 'b', label: 'On phones', share: 0.7 }]);
    await x.until(() => window.__slNext.signals().charts.some((c) => c.name === 'Who visits, of all views' && c.kind === 'ruler'));
    await x.page.evaluate(() => window.t_nx.theme('light'));
    await x.shadow((r) => { r.querySelector('.nx-face').scrollTop = 0; });
    await h.shot('light', x.page);
  });

  await step('a request for a change turns them off, a question does not; "what should be better" opens them; no other way in', async () => {
    const x = await up();
    await x.d();
    await x.read();
    await x.page.evaluate(() => window.t_nx.routed({ act: { output: 'answer' } }));
    must((await x.s()).on, 'a question', null);
    await x.$('.nx-card.open [data-k=drop]').click(); // (its card: what is asked next is about the page)
    await x.page.evaluate(() => window.t_nx.routed({ act: { output: 'element' } }));
    await x.until(() => !window.__slNext.signals().on);
    must(!(await x.marks()), 'a change', null);
    await x.act({ output: 'define' });
    const at = x.page.url();
    await x.ask('What should be better here?');
    await x.until(() => window.__slNext.signals().on && window.__slNext.signals().face === 'signals');
    must((await x.nx('where')).view === 'full' && x.page.url() === at, 'where one stands', x.page.url());
    await x.$('.nx-bar [data-n=used]').click();
    await x.until(() => !window.__slNext.signals().on);
    await x.$('.nx-bar [data-n=mark]').click();
    must(await x.$('.menu [data-a=improve]').count() === 0 && await x.$('.menu [data-a=reset]').count() === 1, 'one way in', null);
  });

  await step('a question\'s card taken away while one types under it: the words are in the ask that is there then, and are sent from it', async () => {
    const x = await up();
    await x.page.evaluate(() => window.t_nx.routed({ act: { output: 'answer' } }));
    let go = null;
    await x.ctx.route('**/api/thread/delete', async (r) => { await new Promise((ok) => { go = ok; }); await r.continue().catch(() => {}); });
    await x.$('.nx-card.open [data-k=drop]').click();
    await x.act({ output: 'define' });
    for (let i = 0; i < 100 && !go; i += 1) await x.page.waitForTimeout(50);
    must((await x.nx('ask')).about === 'page', 'closed at the press', await x.nx('ask'));
    // (its row is there till the server has let it go: opened again, it is typed in)
    await x.$('.nx-list > .nx-card .nx-row').first().click();
    await x.until(() => window.__slNext.ask().about === 'card');
    await x.$(FIELD).click();
    await x.page.keyboard.type('What should be');
    go();
    await x.until(() => !window.__slNext.panel().cards.length && window.__slNext.ask().about === 'page');
    await x.page.keyboard.type(' better?');
    must(await x.$(FIELD).inputValue() === 'What should be better?', 'the words, and where one types', await x.$(FIELD).inputValue());
    await x.page.keyboard.press('Enter');
    await x.until(() => window.__slNext.signals().on && window.__slNext.signals().face === 'signals');
  });

  await step('beside Phone, the share of the views that is; nothing where it is not known', async () => {
    const x = await up();
    const width = async (w) => { await x.$('.nx-bar [data-n=width]').click(); await x.$(`.menu [data-w="${w}"]`).click(); await x.until((n) => window.__slNext.width().w === n, w); };
    await width(390);
    must((await x.nx('bar')).words === 'Phone · 390 wide', 'before it is read', (await x.nx('bar')).words);
    await x.d();
    await x.until(() => /· 71% of views$/.test(window.__slNext.bar().words));
    await h.shot('phone', x.page);
    await width(768);
    must(!/views/.test((await x.nx('bar')).words), 'a tablet is not counted', (await x.nx('bar')).words);
  });

  await step('the other pictures: two kinds of visitors on one line, before and after, how sure one is; an address written any way', async () => {
    const x = await up();
    const r = await x.page.evaluate(() => { const t = window.t_nx; return { split: t.split('Clicks', 0.7, 0.3), part: t.split('Clicks', 0.5, 0.2), none: t.split('Clicks', 0, 0), dots: t.dots('Saw it', ['Phones', 'Desktop'], [{ label: 'Hero', one: 0.2, two: 0.6 }]), before: t.before('Clicks', 0.2, 0.3), unknown: t.before('Clicks', null, 0.3), sure: t.sure('Better', { at: 0.9, from: 0.7, to: 0.98 }), links: ['https://www.example.com/a/b.html?x=1', '/a/b/', '/A/index', '/', 'javascript:alert(1)', '/a#Two'].map(t.link) }; });
    must(/data-parts="70,30"/.test(r.split) && /data-parts="50,20,30"/.test(r.part) && r.none === '' && /data-parts="20,60"/.test(r.dots) && /data-parts="20,30"/.test(r.before) && r.unknown === '' && /left:70%;width:28%/.test(r.sure), 'drawn', r);
    must(same(r.links, ['/a/b', '/a/b', '/a', '/', '', '/a#two']), 'the server’s way of writing an address', r.links);
  });
};
