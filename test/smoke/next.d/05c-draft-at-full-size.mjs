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
// Step 5, a draft at full size: opened from its frame, its address or Back, left again in place, the page under it untouched; what is asked there.
import { NEWPAGE_SPACE, PAGES_SPACE } from '../harness.mjs';
import { must, same } from '../next-hand.mjs';
import { SEEDED, SEEDED_NEWPAGE } from '../seed-pages.mjs';

const FIELD = '.nx-ask textarea';
const NODE = `variant:${SEEDED.quoteFirst}`;
const sse = (...evs) => ({ contentType: 'text/event-stream', body: evs.map((e) => `data: ${JSON.stringify(e)}\n\n`).join('') });
export default async (h) => {
  const { T } = h;
  let on = null;
  const step = (label, fn) => h.step(label, async () => { try { await fn(); } catch (e) { await on?.page.screenshot({ path: `${h.OUT}/05c-failed-${label.slice(0, 24).replace(/\W+/g, '-')}.png` }).catch(() => {}); throw e; } });
  const up = async (where, { space = PAGES_SPACE, data = null, ...more } = {}) => {
    const x = await h.open(more);
    on = x;
    await x.ctx.addInitScript((s) => { try { localStorage.setItem('sl:seen', '1'); localStorage.setItem('sl:first', '1'); if (!localStorage.getItem('sl:space')) localStorage.setItem('sl:space', s); } catch {} }, space);
    await x.ctx.route('**/api/variants/data', (r) => r.fulfill(sse({ type: 'result' })));
    x.made = [];
    x.posts = [];
    await x.ctx.route('**/api/variants/make', (r) => { x.made.push(r.request().postDataJSON()); return r.fulfill(sse({ type: 'done' })); });
    x.page.on('request', (r) => { if (r.method() === 'POST') x.posts.push(new URL(r.url()).pathname.slice(5)); });
    if (data) await data(x);
    x.until = (fn, arg) => x.page.waitForFunction(fn, arg, { timeout: T(20) });
    x.where = () => x.page.evaluate(() => window.__slNext.where());
    x.is = async (view, of = '') => { await x.until(([v, n]) => window.__slNext?.where && window.__slNext.where().view === v && !window.__slNext.moving() && (window.__slNext.draft()?.node || '') === n, [view, of]); return x.where(); };
    x.key = (k) => x.page.keyboard.press(k);
    x.said = () => x.page.evaluate(() => { const r = document.querySelector('#stardust-host').shadowRoot; return `${r.querySelector('.toastwrap').innerText} ${r.querySelector('.nx-words')?.innerText || ''} ${r.querySelector('.nx-hint')?.innerText || ''}`; });
    x.point = async () => { if (!(await x.$('.nx-bar [data-n=point].on').count())) await x.$('.nx-bar [data-n=point]').click(); };
    // the page as it is under everything of ours
    x.see = () => x.page.evaluate(() => { const l = [...document.querySelectorAll('main')]; const m = l.at(-1); return JSON.stringify([l.length, m.id, m.className, m.hasAttribute('inert'), m.innerHTML, m.offsetWidth, m.offsetHeight, document.title, scrollY, window.__slShown().map((s) => s.id), window.__stardustLive.state.threads.map((t) => t.id), document.scripts.length, !!document.getElementById('sl-pv-made')]); });
    x.open = async (id = NODE) => { await x.page.evaluate((n) => document.querySelector(`.sl-bd-node[data-id="${n}"]`).scrollIntoView, id); await x.do((n, i) => { n.bdSelect(i); }, id); await x.page.locator('.sl-bd-tools [data-t=open]').click(); };
    x.do = (fn, arg) => x.page.evaluate(`(async (a) => (${fn})(window.t_hand(), a))(${JSON.stringify(arg ?? null)})`);
    const ground = '  /* ---------- next: the ground ---------- (docs/NEXT.md) */\n';
    const source = await (await fetch(`${h.api}/overlay.js`)).text();
    must(source.split(ground).length === 2, 'the first piece\'s line, once');
    await x.ctx.route('**/overlay.js', (r) => r.fulfill({ contentType: 'text/javascript; charset=utf-8', body: source.replace(ground, () => `${ground}window.t_hand = () => ({ bdSelect, bdNode, BD, saveVersion, applyView, deleteThread, nxBlockOpen, nxWords, reply, S, PV, nxOrder });\n`) }));
    await x.visit(where);
    await x.page.evaluate(() => { window.t_mark = true; });
    x.same = () => x.page.evaluate(() => !!window.t_mark);
    return x;
  };
  const board = async (x) => { await x.key('b'); await x.is('board'); await x.until((n) => !!document.querySelector(`.sl-bd-node[data-id="${n}"]`), NODE); };

  await step('from its frame and back, in place: the draft in a main of its own, the page under it as it was, its changes off and its comments away', async () => {
    const x = await up('/blocks');
    await x.point();
    await x.page.evaluate(() => { document.querySelector('main').id = 'site-main'; document.body.style.minHeight = '1600px'; window.t_n = 0; const go = () => { window.t_n += 1; requestAnimationFrame(go); }; go(); scrollTo(0, 120); });
    const before = await x.see();
    const n = JSON.parse(before);
    must(n[9].includes(SEEDED.commentChange) && n[10].length > 0, 'the page has a change and a comment', n.slice(9, 11));
    await board(x);
    await x.open();
    const w = await x.is('full', NODE);
    must(w.crumbs.at(-1).name === 'Quote first' && w.state === 'Draft', 'the address', w);
    must(/sl-draft=vs_aaaaa1(:|%3A)quote-first/.test(x.page.url()) && !/sl-variants/.test(x.page.url()) && await x.same(), 'its address, and no load', x.page.url());
    const at = await x.page.evaluate(() => { const [own, page] = document.querySelectorAll('main'); return { n: document.querySelectorAll('main').length, first: own.querySelector('.section, div').textContent.trim().slice(0, 8), id: own.id, hid: getComputedStyle(page).visibility, high: page.offsetHeight, wide: page.offsetWidth, on: window.__slShown().length, threads: window.__stardustLive.state.threads.length, point: window.__stardustLive.state.select }; });
    must(at.n === 2 && at.first === 'A quote.' && at.id === 'site-main' && at.hid === 'hidden' && at.high === 0 && at.wide === n[5] && !at.on && !at.threads && !at.point, 'the draft, there to be tried', at);
    await x.page.screenshot({ path: `${h.OUT}/05c-draft.png` });
    const count = await x.page.evaluate(() => window.t_n);
    await x.key('b');
    await x.is('board');
    must(await x.do((k) => k.BD.sel) === NODE && await x.page.evaluate((c) => window.t_n > c, count), 'its frame selected, the page goes on', null);
    await x.key('b');
    await x.is('full');
    await x.until(() => scrollY === 120);
    must(await x.see() === before && await x.same(), 'the page as it was', [await x.see(), before].map((s) => JSON.stringify(JSON.parse(s).map((v) => String(v).slice(0, 60)))));
    must(!x.posts.some((p) => /^(show|views\/save|threads|thread\/)/.test(p)), 'nothing written', x.posts);
  });

  await step('a press on the frame that is selected, and Enter, step in; Back and Forward go through the three views', async () => {
    const x = await up('/blocks');
    await board(x);
    const f = x.page.locator(`.sl-bd-node[data-id="${NODE}"]`);
    await x.do((n, i) => { n.bdSelect(i); }, NODE);
    await x.key('Enter');
    await x.is('full', NODE);
    await x.page.goBack();
    await x.is('board');
    await x.page.goBack();
    await x.is('full');
    must(!/sl-/.test(x.page.url()), 'the page', x.page.url());
    await x.page.goForward();
    await x.is('board');
    await x.page.goForward();
    await x.is('full', NODE);
    await x.page.evaluate(() => history.go(-2));
    await x.is('full');
    must(await x.same() && await x.page.locator('main').count() === 1, 'from a draft to the page at once', await x.page.locator('main').count());
    must(await f.count() === 0, 'no board', null);
  });

  await step('opened by its address, and again after a reload; B is the board, in place, then the page', async () => {
    const x = await up('/blocks?sl-draft=vs_aaaaa1:quote-first');
    await x.is('full', NODE);
    must(await x.page.locator('main').count() === 2 && !(await x.page.evaluate(() => window.__slShown().length)), 'drawn over the page', null);
    await x.key('b');
    await x.is('board');
    must(await x.same() && /sl-variants/.test(x.page.url()) && !/sl-draft/.test(x.page.url()), 'the board', x.page.url());
    await x.key('b');
    await x.is('full');
    must(!/sl-/.test(x.page.url()) && await x.page.locator('main').count() === 1 && (await x.page.evaluate(() => window.__slShown().map((s) => s.id))).includes(SEEDED.commentChange), 'the page, its change on', x.page.url());
  });

  await step('at a draft nothing of the page is saved, undone or changed by hand; it says so', async () => {
    const x = await up('/blocks');
    // (answered here: the server keeps no version, so the change of this page is still unsaved for 06b)
    await x.ctx.route('**/api/views/save', (r) => { const view = { id: 'v_05c', name: 'Version 1', createdAt: new Date().toISOString(), patches: r.request().postDataJSON().patches }; return r.fulfill({ json: { view, views: [view] } }); });
    const id = await x.do(async (n) => (await n.saveVersion())?.id);
    const kept = await x.do((n) => JSON.stringify([n.S.viewId, n.S.views.map((v) => [v.id, v.patches?.length])]));
    await x.point();
    await board(x);
    await x.open();
    await x.is('full', NODE);
    const n = x.posts.length;
    must(await x.$('.nx-bar [data-n=new]').getAttribute('aria-disabled') === 'true' && /^Save this draft: /.test(await x.$('.nx-bar [data-n=versions]').getAttribute('data-tip')) && !(await x.$('.nx-bar [data-n=versions].dirty').count()), 'nothing new is made from here, and "Versions" is the draft\'s save (11b)', null);
    await x.do((k) => k.saveVersion());
    must(/You are at a draft\. Step out first\./.test(await x.said()), 'said', await x.said());
    await x.do((k) => k.applyView(null));
    await x.key('Meta+z');
    await x.page.locator('main').first().locator('h2').first().dblclick();
    must(!(await x.page.evaluate(() => document.querySelector('main [contenteditable]'))), 'no words typed in place', null);
    must(await x.$(FIELD).getAttribute('placeholder') === ((await x.$('.nx-ask').getAttribute('data-at')) === 'panel' ? 'Ask for a change to the draft…' : 'Ask Stardust') && !(await x.$('.nx-ask .nx-quick:visible').count()), 'the ask says how', await x.$(FIELD).getAttribute('placeholder'));
    must(!x.posts.slice(n).some((p) => /save|show|thread|reply|tune/.test(p)), 'nothing sent', x.posts.slice(n));
    await x.page.evaluate(() => document.querySelector('#stardust-host').shadowRoot.activeElement?.blur());
    await x.key('b');
    await x.is('board');
    await x.key('b');
    await x.is('full');
    must(await x.do((k) => JSON.stringify([k.S.viewId, k.S.views.map((v) => [v.id, v.patches?.length])])) === kept && id, 'the version still holds its change', kept);
  });

  await step('asked at a part of a draft: a question first, then a draft made from it on the board; the words come back with a no', async () => {
    const x = await up('/blocks');
    await x.point();
    await board(x);
    await x.open();
    await x.is('full', NODE);
    await x.point(); // (a draft opens to be tried: pointing is turned on)
    await x.page.locator('main').first().locator('h2').first().click();
    await x.$(FIELD).fill('Shorter words here');
    await x.key('Enter');
    await x.until(() => /This makes a draft from “Quote first”/.test(document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-panel')?.innerText || ''));
    must(!x.made.length, 'nothing made yet', x.made);
    await x.$('.nx-panel').getByText('Not now').click();
    must(await x.$(FIELD).inputValue() === 'Shorter words here' && (await x.is('full', NODE)), 'the words are back', await x.$(FIELD).inputValue());
    await x.$(FIELD).press('Enter');
    await x.$('.nx-panel').getByText('Make a draft', { exact: true }).click();
    await x.is('board');
    await x.page.waitForTimeout(400);
    const m = x.made[0];
    must(x.made.length === 1 && /^Shorter words here/.test(m.followUp) && /this part of the draft/.test(m.followUp) && JSON.stringify(m.from || '').includes('quote-first'), 'made from it', m && [m.followUp, m.from]);
    must(!x.posts.some((p) => /^(threads|thread\/|reply)/.test(p)), 'no comment on the page', x.posts);
  });

  await step('an answer for the page that comes while a draft is at full size is on the page after, not on the draft', async () => {
    const x = await up('/blocks');
    await x.point();
    await x.page.route('**/api/reply', async (r) => { await new Promise((ok) => { setTimeout(ok, 2500); }); await r.continue(); });
    await x.page.locator('main h2').nth(1).click();
    await x.$(FIELD).fill('Larger, zz-usecond');
    await x.key('Enter');
    await x.page.evaluate(() => document.querySelector('#stardust-host').shadowRoot.activeElement?.blur());
    await x.page.waitForTimeout(500);
    const had = await x.page.evaluate(() => window.__slShown().length);
    await board(x);
    await x.open();
    await x.is('full', NODE);
    await x.page.waitForTimeout(3500);
    must(!(await x.page.evaluate(() => window.__slShown().length)), 'nothing of it on the draft', null);
    await x.key('b');
    await x.is('board');
    await x.key('b');
    await x.is('full');
    await x.until((n) => window.__slShown().length === n + 1, had);
    const t = await x.do((n) => n.S.threads.map((y) => [y.id, y.entries.length]));
    must(new Set(t.map(([k]) => k)).size === t.length, 'each comment once', t);
    await x.do((n) => n.deleteThread(n.S.threads.at(-1))); // (this page's comments are counted by 06b)
  });

  // the page's comments made here are taken off again: 06b counts them
  const tidy = async (x) => { for (;;) { const left = await x.do(async (n) => { const t = n.S.threads.find((y) => y.kind === 'answer' || /zz-d/.test(y.entries[0]?.text || '')); if (t) await n.deleteThread(t); return !!t; }); if (!left) return; } };
  const rest = (x) => x.page.evaluate(() => document.querySelector('#stardust-host').shadowRoot.activeElement?.blur());
  const back = async (x) => { await rest(x); await x.key('b'); await x.is('board'); await x.key('b'); await x.is('full'); };
  const asked = (x, words) => x.do((n, w) => { const t = n.S.threads.find((y) => y.entries.some((e) => e.text === w)); return t ? { said: t.entries.map((e) => e.author), on: window.__slShown().length } : null; }, words);

  await step('words typed in a card of the page are there after a load at a draft', async () => {
    const x = await up('/blocks');
    await x.key('c');
    await x.$('.nx-card [data-k=open]').filter({ hasText: 'Blocks' }).first().click();
    await x.until(() => window.__slNext.ask().about === 'card');
    await x.$(FIELD).fill('Half a thought');
    await rest(x);
    await board(x);
    await x.open();
    await x.is('full', NODE);
    await x.visit('/blocks?sl-draft=vs_aaaaa1:quote-first');
    await x.is('full', NODE);
    await back(x);
    must(same(await x.do((n) => n.S.threads.map((t) => n.nxWords(t)).filter(Boolean)), ['Half a thought']), 'kept', await x.do((n) => [n.S.threads.map((t) => [t.id, n.nxWords(t)]), window.__slNext.ask()]));
  });

  await step('an answer on its way when the page is loaded at a draft comes in: its change is on the page after', async () => {
    const x = await up('/blocks');
    await tidy(x);
    await x.point();
    const words = 'Wider apart, zz-dlong';
    await x.page.locator('main h2').nth(1).click();
    await x.$(FIELD).fill(words);
    await x.key('Enter');
    await x.until(() => Object.keys(window.__stardustLive.state.working).length === 1);
    for (let i = 0; i < 60 && !x.posts.includes('reply'); i += 1) await x.page.waitForTimeout(100);
    await x.page.waitForTimeout(400);
    await x.visit('/blocks?sl-draft=vs_aaaaa1:quote-first');
    await x.is('full', NODE);
    must(!(await x.page.evaluate(() => window.__slShown().length)), 'it was still on its way', null);
    await x.page.waitForTimeout(7500);
    must(!(await x.page.evaluate(() => window.__slShown().length)), 'nothing of it on the draft', null);
    await back(x);
    await x.page.waitForTimeout(500);
    const got = await asked(x, words);
    must(same(got?.said, ['designer', 'stardust']) && got.on === 2, 'it came', got);
    await tidy(x);
  });

  await step('a request that waits behind another is sent once the page is back, and not while the draft stands over it', async () => {
    const x = await up('/blocks');
    await tidy(x);
    await x.point();
    await x.page.locator('main h2').nth(1).click();
    await x.$(FIELD).fill('Slanted, zz-done');
    await x.key('Enter');
    for (let i = 0; i < 60 && !x.posts.includes('reply'); i += 1) await x.page.waitForTimeout(100);
    await x.$(FIELD).fill('Wider still, zz-dtwo');
    await x.key('Enter');
    await rest(x);
    await board(x);
    await x.open();
    await x.is('full', NODE);
    await x.page.waitForTimeout(4000);
    must(x.posts.filter((p) => p === 'reply').length === 1, 'not from the draft', x.posts);
    await back(x);
    for (let i = 0; i < 80 && (await asked(x, 'Wider still, zz-dtwo'))?.said.length !== 4; i += 1) await x.page.waitForTimeout(100);
    must(same((await asked(x, 'Wider still, zz-dtwo'))?.said, ['designer', 'stardust', 'designer', 'stardust']), 'both were sent, and answered', [await asked(x, 'Slanted, zz-done'), x.posts.filter((p) => p === 'reply').length]);
    await tidy(x);
  });

  await step('no draft is opened while a request of the page is being read; it is read from the page', async () => {
    const x = await up('/blocks');
    let go = null;
    const held = new Promise((ok) => { go = ok; });
    await x.page.route('**/api/ask/route', async (r) => { await held; await r.continue(); });
    let target = null;
    x.page.on('request', (r) => { if (/api\/reply$/.test(r.url())) target = r.postDataJSON().target; });
    await x.point();
    const part = x.page.locator('main h2').nth(1);
    const says = (await part.innerText()).trim();
    await part.click();
    await x.$(FIELD).fill('Wider still, zz-dtwo');
    await x.key('Enter');
    await rest(x);
    await board(x);
    await x.open();
    await x.until(() => /still being read/.test(document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-hint')?.innerText || ''));
    await x.is('board');
    go();
    for (let i = 0; i < 80 && !target; i += 1) await x.page.waitForTimeout(100);
    must(target?.html.includes(says), 'read from the page', target);
    await x.open();
    await x.is('full', NODE);
    await back(x);
    await x.page.waitForTimeout(800);
    await tidy(x);
  });

  await step('a request of the page that starts while a draft stands over it waits in its card, and is read from the page after', async () => {
    const x = await up('/blocks');
    await tidy(x);
    await x.do((n) => { window.t_c = n.S.threads.find((t) => t.id === 't_c'); });
    const n = await x.do((k) => k.S.threads.length);
    await board(x);
    await x.open();
    await x.is('full', NODE);
    await x.do((k) => { k.reply(window.t_c, 'Wider still, zz-dtwo', [], { routed: true }); });
    await x.page.waitForTimeout(800);
    must(!x.posts.includes('reply'), 'not from the draft', x.posts);
    let html = '';
    await x.page.route('**/api/reply', (r) => { html = r.request().postDataJSON().target.html; return r.fulfill(sse({ type: 'error', message: 'enough' })); });
    await back(x);
    for (let i = 0; i < 60 && !html; i += 1) await x.page.waitForTimeout(100);
    must(/A wide teaser/.test(html) && await x.do((k) => k.S.threads.length) === n, 'from the page', html.slice(0, 200));
    await x.page.waitForTimeout(300);
    for (let i = h.problems.length - 1; i >= 0; i -= 1) if (/enough/.test(h.problems[i])) h.problems.splice(i, 1); // (the failure the step asked for)
  });

  await step('Reset at a draft does nothing and says so', async () => {
    const x = await up('/blocks');
    await x.ctx.route('**/api/reset', (r) => r.fulfill({ json: {} }));
    const n = await x.do((k) => k.S.threads.length);
    await board(x);
    await x.open();
    await x.is('full', NODE);
    await x.$('.nx-bar [data-n=mark]').click();
    await x.$('.menu [data-a=reset]').click();
    await x.page.waitForTimeout(300);
    must(!x.posts.includes('reset') && /You are at a draft\. Step out first\./.test(await x.said()), 'nothing was reset', [x.posts, await x.said()]);
    await back(x);
    must(n > 0 && await x.do((k) => k.S.threads.length) === n, 'the comments are there', n);
  });

  await step('Forward to a draft that cannot be read: the board stays, under its own address', async () => {
    const x = await up('/blocks');
    await board(x);
    await x.open();
    await x.is('full', NODE);
    await x.key('b');
    await x.is('board');
    await x.ctx.route('**/api/variants/doc', (r) => r.fulfill({ json: { error: 'not now' } }));
    await x.page.goForward();
    await x.until(() => /This draft could not be read/.test(document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-hint')?.innerText || ''));
    await x.is('board');
    must(/sl-variants/.test(x.page.url()) && !/sl-draft/.test(x.page.url()), 'the board\'s address', x.page.url());
    await x.key('b');
    await x.is('full');
    must(!/sl-/.test(x.page.url()), 'the page\'s', x.page.url());
  });

  await step('from a draft to a block\'s board, in place; Back is the draft, and the page after it is as it was', async () => {
    const x = await up('/blocks');
    await x.point();
    await x.page.evaluate(() => { document.body.style.minHeight = '1600px'; scrollTo(0, 120); });
    const before = await x.see();
    await board(x);
    await x.open();
    await x.is('full', NODE);
    await x.do((n) => { n.nxBlockOpen('teaser'); });
    await x.until(() => window.__slNext?.where && window.__slNext.where().crumbs.some((c) => c.name === 'Blocks') && window.__slNext.where().view === 'board' && !window.__slNext.moving());
    must(await x.same() && await x.page.locator('main').count() >= 1 && !(await x.page.evaluate(() => !!window.__slNext.draft())), 'no load', x.page.url());
    await x.page.goBack();
    await x.is('full', NODE);
    must(await x.same(), 'the draft, in place', null);
    await back(x);
    await x.until(() => scrollY === 120);
    must(await x.see() === before, 'the page as it was', [await x.see(), before].map((s) => JSON.stringify(JSON.parse(s).map((v) => String(v).slice(0, 60)))));
  });

  await step('a question asked at a draft is answered there, in a card, and makes no draft; a change asked in that card is asked about first', async () => {
    const x = await up('/blocks');
    const sent = [];
    await x.ctx.route('**/api/answer', (r) => {
      const b = r.request().postDataJSON();
      sent.push(b);
      const at = new Date().toISOString();
      const e = { id: `e_a${sent.length}`, author: 'stardust', text: 'Stay on the board.', at, answer: { about: 'docs', first: 'Stay on the board.', facts: [], sources: [], show: null } };
      const thread = { id: 't_05c', kind: 'answer', selector: 'main', label: 'This page', about: 'docs', createdAt: at, entries: sent.flatMap((s, i) => [{ id: `e_q${i}`, author: 'designer', text: s.text, at }, { ...e, id: `e_a${i + 1}` }]) };
      return r.fulfill(sse({ type: 'result', entry: e, thread }));
    });
    await x.ctx.route('**/api/thread/delete', (r) => r.fulfill({ json: {} }));
    await x.point();
    await board(x);
    await x.open();
    await x.is('full', NODE);
    await x.point(); // (a draft opens to be tried: pointing is turned on)
    await x.page.locator('main').first().locator('h2').first().click();
    await x.$(FIELD).fill('How do I compare two drafts?');
    await x.key('Enter');
    await x.until(() => /Stay on the board/.test(document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-card.open')?.innerText || ''));
    must(sent.length === 1 && sent[0].part?.selector && !x.made.length && !!(await x.is('full', NODE)), 'answered', [sent, x.made]);
    await x.$(FIELD).fill('And how do I keep one?');
    await x.key('Enter');
    await x.until(() => window.__stardustLive.state.threads[0]?.entries.length === 4);
    must(sent[1].threadId === 't_05c', 'in the same card', sent);
    await x.$(FIELD).fill('Shorter words here');
    await x.key('Enter');
    await x.until(() => /This makes a draft from “Quote first”/.test(document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-panel')?.innerText || ''));
    must(sent.length === 2 && !x.made.length, 'a change is asked about', [sent.length, x.made]);
    await x.$('.nx-panel').getByText('Not now').click();
    must(await x.$(FIELD).inputValue() === 'Shorter words here', 'the words are back', await x.$(FIELD).inputValue());
    await back(x);
    must((await x.do((n) => n.S.threads.map((t) => t.id))).includes('t_05c'), 'the answer is on the page\'s list after', null);
  });

  await step('a new page at full size, from its card\'s words; one written goes to its own address; one that is gone says so', async () => {
    const x = await up('/blocks', { space: NEWPAGE_SPACE });
    const np = `newpage:${SEEDED_NEWPAGE.thread}`;
    await x.key('b');
    await x.is('board');
    await x.until((n) => !!document.querySelector(`.sl-bd-node[data-id="${n}"]`), np);
    const title = await x.page.title();
    await x.do((n, i) => { n.bdSelect(i); }, np);
    if (!(await x.page.evaluate(() => window.__slNext.panel().open))) await x.key('c');
    await x.$('.nx-panel').getByText('Open at full size').click();
    const w = await x.is('full', np);
    must(w.state === 'Draft · new page' && await x.page.title() === SEEDED_NEWPAGE.title && /sl-np=t_seednp/.test(x.page.url()), 'the new page', [w, await x.page.title()]);
    await x.key('b');
    await x.is('board');
    must(await x.page.title() === title, 'its title goes with it', await x.page.title());
    await x.page.route('**/api/page/draft', (r) => r.fulfill({ status: 404, json: { error: 'no such draft' } }));
    await x.open(np);
    await x.until(() => /This draft is not there any more\./.test(document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-hint')?.innerText || ''));
    await x.is('board');
    await x.do((n, i) => { n.bdNode(i).np.written = { url: `${location.origin}/tall` }; }, np);
    await x.do((n, i) => { n.bdSelect(i); }, np);
    await x.page.locator('.sl-bd-tools [data-t=open]').click();
    await x.page.waitForURL('**/tall', { timeout: T(10) });
  });

  await step('with the switch off a draft\'s address draws it over the one main, as today', async () => {
    const x = await h.open({ globals: { __SL_UI: 'now' } });
    await x.ctx.addInitScript((s) => { localStorage.setItem('sl:seen', '1'); localStorage.setItem('sl:space', s); }, PAGES_SPACE);
    await x.visit('/blocks?sl-draft=vs_aaaaa1:quote-first');
    await x.page.waitForFunction(() => /drawn by Stardust, not written to DA yet/.test(document.querySelector('#stardust-host').shadowRoot.querySelector('.toastwrap')?.innerText || ''), null, { timeout: T(20) });
    must(await x.page.locator('main').count() === 1, 'one main', null);
  });
};
