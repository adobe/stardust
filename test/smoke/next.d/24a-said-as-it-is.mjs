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
// What is said is what is so: a change not saved, a request not done, a run that was stopped, a design system not followed; one Stop for every kind
// of work; Escape closes one thing at a time; names in place of code.
import { boardKit, FIELD, must, same } from '../next-board.mjs';

// the answer to a change, said line by line by the test
const replies = () => {
  const real = window.fetch;
  window.fetch = function f(url, o) {
    if (!/\/api\/reply$/.test(String(url?.url || url).split('?')[0]) || !window.t_hold) return real.call(this, url, o);
    let to = null;
    const body = new ReadableStream({ start: (c) => { to = c; } });
    window.t_reply = { body: JSON.parse(o.body), say: (e) => { try { to.enqueue(new TextEncoder().encode(`data: ${JSON.stringify(e)}\n\n`)); } catch {} }, end: () => { try { to.close(); } catch {} } };
    return Promise.resolve(new Response(body, { headers: { 'content-type': 'text/event-stream' } }));
  };
};
const lum = (c) => { const [r, g, b] = c.match(/[\d.]+/g).map((x) => { const v = Number(x) / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

export default async (h) => {
  const { step, up, RUN } = boardKit(h);
  const start = async (where = '/demo', more = {}) => {
    const x = await up(where, { ...more, data: async (y) => { await y.ctx.addInitScript(replies); await more.data?.(y); } });
    x.cards = async () => (await x.nx('panel')).cards;
    x.one = async () => (await x.cards()).find((c) => c.open);
    x.part = async (q) => { if (!(await x.$('.nx-bar [data-n=point].on').count())) await x.$('.nx-bar [data-n=point]').click(); await x.page.locator(q).first().click(); };
    x.idle = () => x.until(() => { const S = window.__stardustLive.state; return !Object.keys(S.working).length && !S.threads.some((t) => t._sent); });
    x.stop = () => x.$('.nx-ask [data-k=stop]');
    return x;
  };

  await step('a finished change says it is not saved, at the end of its card, with the button that saves; saved, it says so no more', async () => {
    const x = await start();
    await x.part('.hero h1');
    await x.ask('Make it bolder, zz-bolder');
    await x.idle();
    await x.until(() => /Not saved yet/.test(document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-card.open .nx-need')?.innerText || ''));
    const line = await x.$('.nx-card.open').evaluate((c) => { const n = c.querySelector('.nx-need .nx-way').getBoundingClientRect(); const l = c.closest('.nx-list').getBoundingClientRect(); return { inside: n.bottom <= l.bottom + 1 && n.top >= l.top, filled: !!c.querySelector('.nx-way .fill') }; });
    must(line.inside && !line.filled, 'in view, a quiet button', line);
    await h.shot('24a-not-saved', x.page);
    await x.$('.nx-card.open [data-k=card-save]').click();
    await x.until(() => !/Not saved yet/.test(document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-card .nx-need')?.innerText || ''));
  });

  await step('the switch says how many are not saved, and "All saved" when nothing is; one word, once', async () => {
    const x = await start();
    await x.open();
    const head = () => x.$('.nx-panel .nx-ph').innerText();
    await x.until(() => /All saved/.test(document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-panel .nx-ph').innerText));
    await x.part('.hero h1');
    await x.ask('Make it bolder, zz-bolder');
    await x.idle();
    await x.until(() => /1\s*not saved/.test(document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-panel .nx-ph').innerText));
    const gap = await x.$('.nx-panel .nx-wip').evaluate((b) => b.querySelector('span').getBoundingClientRect().left - b.querySelector('i').getBoundingClientRect().right);
    must(gap >= 3, 'the number and its words apart', gap);
    const words = await head();
    must((words.match(/saved/g) || []).length === 1 && !/In progress/.test(words), 'said once', words);
  });

  await step('a change being made can be stopped by the same button as a run: nothing of it comes after, and the comment says it was stopped', async () => {
    const x = await start();
    const sent = [];
    await x.ctx.route('**/api/engine/stop', (r) => { sent.push(r.request().postDataJSON()); return r.fulfill({ json: { stopped: true } }); });
    await x.page.evaluate(() => { window.t_hold = true; });
    await x.part('.hero h1');
    await x.ask('Make it bolder');
    await x.until(() => !!window.t_reply);
    await x.stop().waitFor();
    must(await x.stop().isEnabled(), 'it can be pressed', null);
    await x.stop().click();
    await x.until(() => !Object.keys(window.__stardustLive.state.working).length);
    must(sent.length === 1 && sent[0].answer === true, 'the server is told', sent);
    await x.page.evaluate(() => { window.t_reply.say({ type: 'result', entry: { id: 'e_late', author: 'stardust', text: 'Late.', at: new Date().toISOString() } }); window.t_reply.end(); });
    await x.page.waitForTimeout(300);
    must(!(await x.page.evaluate(() => window.__stardustLive.state.threads.some((t) => t.entries.some((e) => e.id === 'e_late')))), 'nothing comes after it', null);
    must(!(await x.stop().isVisible()), 'the button is gone', null);
  });

  await step('a connection that is lost is said in words, on the card, and the request is still there', async () => {
    const x = await start();
    await x.ctx.route('**/api/**', (r) => r.abort());
    await x.part('.hero h1');
    await x.ask('Make it bolder');
    await x.until(() => /No connection to Stardust\. Try again\./.test(document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-panel')?.innerText || ''));
    const words = await x.$('.nx-panel').innerText();
    must(!/Failed to fetch|NetworkError|TypeError/.test(words) && /Make it bolder/.test(words), 'no code in it', words);
  });

  await step('Escape closes one thing at a time and never Stardust: what is selected, the panel, then nothing; the × closes it', async () => {
    const x = await start();
    await x.open();
    await x.key('Escape');
    await x.until(() => !window.__slNext.panel().open);
    for (let i = 0; i < 3; i += 1) { await x.key('Escape'); await x.page.waitForTimeout(80); }
    must(await x.$('.nx-bar').isVisible(), 'it stays', null);
    await x.$('.nx-bar [data-n=close]').click();
    await x.until(() => { const b = document.querySelector('#stardust-host')?.shadowRoot.querySelector('.nx-bar'); return !b || !b.getClientRects().length || getComputedStyle(b).visibility === 'hidden'; });
  });

  await step('a design system not followed is not said on the toolbar, whose width and place stay', async () => {
    const x = await start();
    const box = () => x.$('.nx-bar').boundingBox();
    const was = await box();
    await x.page.evaluate(() => { window.__stardustLive.state.evidence = [{ kind: 'design-system', state: 'none', note: '' }]; });
    await x.part('.hero h1');
    await x.ask('Make it bolder, zz-bolder');
    await x.idle();
    await x.page.waitForTimeout(400);
    const now = await box();
    must(!/Design not followed/.test(await x.$('.nx-bar').innerText()) && Math.abs(now.x - was.x) < 1 && Math.abs(now.width - was.width) < 1, 'as it was', [was, now]);
  });

  await step('a run that stopped before its drafts were finished says that, with the two ways on', async () => {
    const x = await start('/blocks?sl-variants', { data: (y) => { const r = RUN('lost01', 'Two takes on the opening', { names: ['One', 'Two'] }); y.world.threads.push({ ...r.done(), variants: { ...r.thread.variants, asked: { n: 2, whole: true } }, createdAt: new Date(Date.now() - 6e6).toISOString() }); } });
    await x.board();
    await x.open();
    await x.until(() => window.__slNext.panel().cards.some((c) => c.id === 'run:t_lost01'));
    const card = x.$('.nx-card', { hasText: 'Stopped before they were finished' }).first();
    await card.waitFor();
    await card.click();
    const c = await x.card('run:t_lost01');
    must(same(c.buttons.map((b) => b.words), ['Remove', 'Make them again']) && !/not on the board/.test(JSON.stringify(c)), 'the ways on', c);
    await h.shot('24a-stopped-run', x.page);
  });

  await step('a long card of a run keeps its buttons in view; what the look said at length stands with how it was made', async () => {
    const LONG = `The opening was too tall. ${'It now ends above the fold on every width. '.repeat(6)}`.trim();
    const x = await start('/blocks?sl-variants', { data: (y) => {
      const r = RUN('long01', 'Two takes on the opening, each said at length', { names: ['One', 'Two'] });
      const at = (i) => new Date(Date.now() - 6e5 + i * 1000).toISOString();
      const t = r.done();
      for (const e of t.entries) if (e.variant) e.variant.intent = 'What it is for, said in many words. '.repeat(9);
      for (const v of r.set.variants) v.intent = 'What it is for, said in many words. '.repeat(9);
      t.entries.push({ id: 'e_lk', author: 'designer', at: at(1), text: 'A look', review: { n: 1 } }, { ...t.entries.find((e) => e.variant), id: 'e_again', at: at(2) }, { id: 'e_end', author: 'stardust', at: at(3), text: LONG });
      y.world.threads.push(t);
      y.world.sets.push(r.set);
    } });
    await x.board();
    await x.open();
    await x.until(() => window.__slNext.panel().cards.some((c) => c.id === 'run:t_long01'));
    if (!(await x.card('run:t_long01')).open) await x.$('.nx-card.nx-run', { hasText: 'said at length' }).first().locator('[data-k="run-open"]').click();
    await x.page.setViewportSize({ width: 1280, height: 560 });
    await x.page.waitForTimeout(400);
    const v = await x.$('.nx-card.open').evaluate((c) => { const l = c.closest('.nx-list'); l.scrollTop = 0; const [w, b] = [c.querySelector('.nx-need .nx-way'), l].map((e) => e.getBoundingClientRect()); return { tall: c.offsetHeight > l.clientHeight, inside: w.bottom <= b.bottom + 1, looked: c.querySelector('.nx-looked')?.textContent || '' }; });
    must(v.tall && v.inside, 'in view on a tall card', v);
    const under = await x.$('.nx-card.open').evaluate((c) => Math.round(c.closest('.nx-list').getBoundingClientRect().bottom - c.querySelector('.nx-need').getBoundingClientRect().bottom));
    must(under <= 0, 'nothing shows under them', under);
    must(/^Stardust looked at the result, and mended/.test(v.looked) && !/too tall/.test(v.looked), 'one sentence of the look', v);
  });

  await step('the faint words and the warnings can be read: 4.5 to 1 or more, on white and on the boxes', async () => {
    const x = await start('/demo', { colorScheme: 'light' });
    const v = await x.$('.nx-bar').evaluate((el) => {
      const get = (n) => { const i = document.createElement('i'); i.style.color = `var(${n})`; el.append(i); const c = getComputedStyle(i).color; i.remove(); return c; };
      return Object.fromEntries(['--nx-ink-3', '--nx-check', '--nx-ground', '--nx-box'].map((n) => [n, get(n)]));
    });
    for (const ink of ['--nx-ink-3', '--nx-check']) for (const on of ['--nx-ground', '--nx-box']) must(ratio(v[ink], v[on]) >= 4.5, `${ink} on ${on}`, v);
  });

  await step('a request not done says so in its head, open and closed; names stand in place of variables and computed colours', async () => {
    const at = new Date().toISOString();
    const t = (id, i, text, more = {}) => ({ id, kind: 'designer', selector: `main p:nth-of-type(${i})`, label: `Part ${i}`, createdAt: at, entries: [{ id: `${id}a`, author: 'designer', at, text: 'Please' }, { id: `${id}b`, author: 'stardust', at, text, ...more }] });
    const x = await start('/demo', { data: (y) => { y.world.threads.push(t('t_no', 1, 'Not done: the photo stays as it is.'), t('t_var', 2, 'It uses --ab-pale-blue from the site.')); } });
    await x.open();
    const c = (await x.cards()).find((y) => y.id === 't_no');
    must(/not done/i.test(c.tag), 'in its head', c);
    await x.$('.nx-list .nx-card').last().click();
    await x.until(() => window.__slNext.panel().cards.some((y) => y.id === 't_var' && y.open));
    const said = await x.$('.nx-card.open').innerText();
    must(/pale blue/.test(said) && !/--ab/.test(said), 'the name', said);
  });

  await step('an answer that offers one new text has a button that puts it in; the text the page has is not offered, nor a choice of several', async () => {
    const at = new Date().toISOString();
    const said = (text) => start('/demo', { data: async (y) => {
      const has = 'the words it has now…';
      await y.ctx.addInitScript((w) => addEventListener('DOMContentLoaded', () => { document.querySelector('main p').textContent = w; }), has);
      y.world.threads.push({ id: 't_say', kind: 'designer', selector: 'main p', label: 'Paragraph', createdAt: at, entries: [{ id: 'e_1', author: 'designer', at, text: 'Shorter words' }, { id: 'e_2', author: 'stardust', at, text }] });
    } }).then(async (x) => { await x.open(); if (!(await x.one())) await x.$('.nx-list .nx-card').first().click(); await x.until(() => window.__slNext.panel().cards.some((c) => c.open)); return (await x.one()).buttons.map((b) => b.words).includes('Use these words'); });
    must(await said('It says "The words it has now..." today. It could say "Words made much shorter".'), 'offered', null);
    must(!(await said('It could say "Words made much shorter" or "Another way to say".')), 'a choice has no button', null);
  });

  await step('with a card open on the page\'s board, a request about the whole page is the page\'s: a run of its own', async () => {
    const x = await start('/blocks?sl-variants');
    await x.act({ output: 'variants', n: 2 });
    await x.board();
    await x.pick('page:/blocks').catch(() => {});
    await x.ask('Make 2 variants of this page: one that leads with the prices, one that is much shorter');
    const live = x.live();
    await live.up();
    must((await live.body()).n === 2, 'made', await live.body());
    await live.end();
  });

  await step('the panel opens on the newest card', async () => {
    const x = await start('/demo', { data: (y) => {
      const at = (i) => new Date(Date.now() - (20 - i) * 6e4).toISOString();
      for (let i = 0; i < 14; i += 1) y.world.threads.push({ id: `t_old${i}`, kind: 'designer', selector: `main p:nth-of-type(${i + 1})`, label: `Part ${i}`, createdAt: at(i), entries: [{ id: `e_a${i}`, author: 'designer', at: at(i), text: `Request number ${i}, in words long enough to take a line` }, { id: `e_b${i}`, author: 'stardust', at: at(i), text: `Answer number ${i}.` }] });
    } });
    await x.open();
    await x.page.waitForTimeout(400);
    const s = await x.$('.nx-list').evaluate((l) => ({ top: l.scrollTop, max: l.scrollHeight - l.clientHeight }));
    must(s.max > 40 && s.top >= s.max - 2, 'at its end', s);
  });

  await step('a yes-or-no question has two answers, and nothing else to press', async () => {
    const x = await start('/tall', { data: (y) => y.act({ output: 'variants', n: 2 }) });
    await x.ask('Two versions of this page for winter');
    await x.$('.nx-q').waitFor();
    must(same(await x.$('.nx-q button').allInnerTexts(), ['Select a part', 'Make a draft']) && !(await x.$('.nx-q kbd').count()), 'two', await x.$('.nx-q').innerText());
    await x.$('.nx-q button').first().click();
    await x.until(() => !!document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-bar [data-n=point].on'));
    must(await x.words() === 'Two versions of this page for winter' && /Click the part you mean/.test(await x.$('.nx-ask').innerText()), 'the words are kept, and what to do is said', await x.words());
  });

  await step('"One way" stands in line with the send button', async () => {
    const x = await start('/blocks?sl-variants');
    await x.board();
    const d = await x.$('.nx-ask').first().evaluate((a) => { const t = a.querySelector('.nx-ask-twin'); if (!t) return null; t.hidden = false; const [p, q] = [t, a.querySelector('.nx-send')].map((e) => { const r = e.getBoundingClientRect(); return r.top + r.height / 2; }); return Math.abs(p - q); });
    must(d === null || d < 1, 'one line', d);
  });
};
