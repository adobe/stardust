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
// Step 9, the site, after its review: what crosses on the way (another design opened, a slow reading, a lost answer), a question of the router
// answered on the site, what a failed reading may say, the keyboard's place.
import { DESIGN, FIELD, FOUND, HOME, PAGES, TYPES, css, must, same, siteKit } from '../next-site.mjs';

const SITE = `${HOME}?sl-system`;
const RED = 'rgb(200, 16, 46)';

export default async (h) => {
  const { T } = h;
  const { step, up } = siteKit(h);
  // an answer held until it is let go; what it says is said as it was when it was asked
  const hold = (x, route, when = () => true) => {
    const held = { n: 0, go: null };
    const was = x.s.as[route];
    x.s.as[route] = async (b, s) => {
      const a = typeof was === 'function' ? await was(b, s) : was || (await s.answer(route, b));
      if (!when(b)) return a;
      held.n += 1;
      await new Promise((ok) => { held.go = () => { held.go = null; ok(); }; });
      return a;
    };
    held.come = async (n = 1) => { for (let i = 0; i < 200 && (held.n < n || !held.go); i += 1) await x.page.waitForTimeout(25); must(held.go, `${route} was asked`, held.n); };
    return held;
  };
  // what the router says of a request: fn(body) → its answer, null for one that failed
  const router = (x, fn) => x.ctx.route('**/api/ask/route', async (r) => { const a = await fn(r.request().postDataJSON()); await r.fulfill(a ? { json: a } : { status: 404, json: { error: 'none' } }).catch(() => {}); });
  const note = (x) => x.$('.nx-ask').innerText();
  const toast = (x) => x.shadow((r) => `${r.querySelector('.toastwrap').innerText} ${r.querySelector('.nx-words')?.innerText || ''}`.trim());
  const pick = async (x, name) => { await x.sites(); await x.page.locator('.sl-bd-menu button', { hasText: name }).first().click(); };
  const state = (x, words) => x.until((w) => window.__slNext.where().state === w, words);
  const backIn = (x, words) => x.until((w) => { const f = document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-ask textarea'); return f.value === w && !f.readOnly; }, words); // (while it is being sent it stands there too)
  const brands = (x) => x.page.evaluate(() => [...new Set([...document.querySelectorAll('.sl-bd-node iframe')].map((f) => f.contentDocument?.body && getComputedStyle(f.contentDocument.documentElement).getPropertyValue('--brand').trim()).filter(Boolean))]);
  const asks = (x) => x.s.of('design/draft/ask').filter((a) => !a.checked).map((a) => [a.id, a.text]);
  const focused = (x) => x.page.evaluate(() => { let a = document.activeElement; while (a?.shadowRoot?.activeElement) a = a.shadowRoot.activeElement; return a ? `${a.localName}.${a.className} ${JSON.stringify(a.dataset)}` : ''; });

  await step('a request stays with the design it was sent on: another one opened before it goes gives it back, and starts nothing', async () => {
    const x = await up(`${SITE}=ds_made01`, { drafts: ['Calmer', 'Louder'] });
    await x.read();
    const first = hold(x, 'design/draft/ask', (b) => !b.checked);
    await x.ask('One red');
    await first.come();
    await x.ask('Two green');
    await x.page.waitForTimeout(300);
    await pick(x, 'As found');
    first.go();
    await backIn(x, 'Two green');
    must(x.s.drafts.length === 2 && same(asks(x), [['ds_made01', 'One red']]) && /another design was opened/.test(await note(x)), 'the second is given back', [asks(x), await note(x)]);
    must(!/changing the draft/.test(await toast(x)), 'the line of the first has ended', await toast(x));
    // the same while nobody has said yet what it asks for
    let say;
    await router(x, () => new Promise((ok) => { say = () => ok(null); }));
    await x.$(FIELD).fill('');
    await x.ask('Three blue');
    for (let i = 0; i < 100 && !say; i += 1) await x.page.waitForTimeout(20);
    await pick(x, 'Louder');
    say();
    await backIn(x, 'Three blue');
    must(x.s.drafts.length === 2 && asks(x).length === 1, 'nothing went', asks(x));
  });

  await step('another draft opened while one is started: the one on the board is the one that was opened, whole', async () => {
    for (const order of ['start', 'read']) {
      const x = await up(SITE, { drafts: ['Calmer'] });
      x.s.drafts[0].css = ':root { --brand: rgb(1, 2, 3); }';
      await x.read();
      const start = hold(x, 'design/draft/new', (b) => b.empty);
      await x.ask('A deeper red');
      await start.come();
      const read = hold(x, 'design/draft/board');
      await pick(x, 'Calmer');
      await read.come();
      if (order === 'start') { start.go(); await x.page.waitForTimeout(300); read.go(); } else { read.go(); await x.page.waitForTimeout(300); start.go(); }
      await backIn(x, 'A deeper red');
      await state(x, 'Draft of the system · no change yet');
      await x.drawn();
      must((await x.site()).draft === 'ds_made01' && same(await brands(x), ['rgb(1, 2, 3)']) && !asks(x).length, `${order} first: Calmer`, [await x.site(), await brands(x), asks(x)]);
      must(await x.page.evaluate(() => localStorage.getItem('sl:project:127.0.0.1')) === 'ds_made01' && x.page.url().endsWith('=ds_made01'), 'under its address', x.page.url());
      must(/holds no change/.test(await note(x)) && !/is starting/.test(await toast(x)), 'and it is said', [await note(x), await toast(x)]);
      if (order === 'start') await x.ctx.close();
    }
  });

  await step('a slow reading of the draft does not cover a newer version', async () => {
    const x = await up(HOME, { drafts: ['Calmer'] });
    await x.is('full');
    const read = hold(x, 'design/draft/board');
    await x.visit(`${SITE}=ds_made01`);
    await read.come();
    await x.ask('One red');
    await state(x, 'Draft of the system · 1 change');
    read.go();
    await x.read();
    await x.drawn();
    must((await x.where()).state === 'Draft of the system · 1 change' && same(await brands(x), [RED]), 'the change is there', [await x.where(), await brands(x)]);
  });

  await step('a question of the router: seen on the site, answered there; no comment on the page, no words lost', async () => {
    const x = await up(SITE);
    await x.read();
    const others = [];
    x.page.on('request', (q) => { if (/\/api\/(reply|threads?|variants\/make)$/.test(q.url()) && q.method() === 'POST') others.push(new URL(q.url()).pathname); });
    const Q = { ask: { key: 'unread', says: 'I cannot read /harbour/nowhere on this site. Which page did you mean?', options: [{ id: 'o1', title: '/harbour', sub: 'Use this page' }, { id: 'without', title: 'Go on without it' }] } };
    const heard = [];
    await router(x, (b) => { heard.push(b.answer || null); return b.answer ? null : Q; });
    await x.page.locator('[data-fd="colours:1"]').click();
    await x.ask('Use the colours of /harbour/nowhere');
    await x.$('.nx-q').waitFor();
    must(/I cannot read \/harbour\/nowhere/.test(await x.$('.nx-q').innerText()) && await x.$('.nx-site').isHidden().catch(() => true), 'the question is in the panel', await x.$('.nx-q').innerText());
    await h.shot('question', x.page);
    // skipped: the words are back
    await x.$('.nx-q [data-k="skip"]').click();
    await backIn(x, 'Use the colours of /harbour/nowhere');
    // answered, and nobody could say more: it is the site's request, at what it was asked at
    await x.$(FIELD).press('Enter');
    await x.$('.nx-q').waitFor();
    await x.$('.nx-q [data-k="opt"]').nth(1).click();
    await state(x, 'Draft of the system · 1 change');
    must(same(heard, [null, null, { key: 'unread', id: 'without' }]) && !others.length && same(x.s.of('design/draft/ask')[0].on, { group: 'Colour', name: '#1f2430' }), 'the answer went on', [heard, others, x.s.of('design/draft/ask')[0]]);
    must(!(await x.$('.nx-q').count()) && await x.words() === '', 'and the question is over', await x.words());
    // answered, and the start refused
    await pick(x, 'As found');
    await x.read();
    x.s.as['design/draft/new'] = { status: 409, json: { error: 'Too many drafts.' } };
    await x.ask('Use the type of /harbour/nowhere');
    await x.$('.nx-q').waitFor();
    await x.$(FIELD).fill('1');
    await x.$(FIELD).press('Enter');
    await backIn(x, 'Use the type of /harbour/nowhere');
    must(/Too many drafts/.test(await note(x)) && !others.length, 'the words are back, with the reason', [await note(x), others]);
    // left with a question open: its words go along
    delete x.s.as['design/draft/new'];
    await x.$(FIELD).press('Enter');
    await x.$('.nx-q').waitFor();
    await x.page.goBack();
    await x.until(() => window.__slNext.site()?.draft);
    await backIn(x, 'Use the type of /harbour/nowhere');
    must(!(await x.$('.nx-q').count()), 'no question of a design that is not shown', null);
  });

  await step('in an answer\'s card on the site a question goes on in it, a change is the design\'s own request', async () => {
    const x = await up(SITE);
    await x.read();
    await router(x, (b) => ({ act: { output: /\?$/.test(b.text) ? 'answer' : 'design-system', text: b.text } }));
    const sent = [];
    await x.ctx.route('**/api/answer', (r) => {
      sent.push(r.request().postDataJSON());
      const at = new Date().toISOString();
      const entries = sent.flatMap((q, i) => [{ id: `e_q${i}`, author: 'designer', text: q.text, at }, { id: `e_a${i}`, author: 'stardust', text: `Answer ${i + 1}.`, at, answer: { about: 'site', first: `Answer ${i + 1}.`, facts: [], sources: [], show: null } }]);
      const thread = { id: 't_site', kind: 'answer', selector: 'main', label: 'This page', about: 'site', createdAt: at, entries };
      return r.fulfill({ contentType: 'text/event-stream', body: `data: ${JSON.stringify({ type: 'result', entry: entries.at(-1), thread })}\n\n` });
    });
    const said = (n) => x.until((w) => document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-card.open .nx-did')?.textContent === w, `Answer ${n}.`);
    await x.ask('What is agreed here?');
    await said(1);
    await x.ask('And for the type?');
    await said(2);
    must(sent.length === 2 && sent[1].threadId === 't_site' && !x.s.of('design/draft/ask').length, 'one card', sent);
    await x.ask('Warmer reds');
    for (let i = 0; i < 100 && !x.s.of('design/draft/ask').length; i += 1) await x.page.waitForTimeout(50);
    must(x.s.of('design/draft/ask')[0]?.text === 'Warmer reds' && sent.length === 2, 'asked of the design', [x.s.of('design/draft/ask'), sent.length]);
  });

  await step('a reading that failed is never told as nothing found: the site, and the map of its pages', async () => {
    const x = await up(SITE, { as: { 'design/site': { status: 503, json: { error: 'It could not be read just now.' } } } });
    await x.until(() => window.__slNext.site().bad);
    must(same(await x.areas(), ['Page types The page that is open']), 'the site', await x.areas());
    delete x.s.as['design/site'];
    x.s.as.site = { mapped: false, pageTypes: [], pageTypesFrom: 'none', blocks: [], pages: { read: 0, known: 0, from: 'links', complete: false, whole: false, typed: 0, at: null, fresh: false } };
    await x.visit(SITE);
    await x.until(() => window.__slNext.site().standing === 'The site’s pages could not be read.');
    must(same(await x.areas(), ['Page types The page that is open']) && (await x.where()).state === 'As found · its pages could not be read', 'its pages', [await x.areas(), await x.where()]);
    // the pages migrated to a draft
    x.s.as = {};
    x.s.make('Calmer');
    x.s.as['design/draft/pages'] = { status: 503, json: { error: 'Not now.' } };
    await x.visit(`${SITE}=ds_made01`);
    await x.until(() => window.__slNext.site().standing === 'The pages migrated to this draft could not be read.');
    x.s.as = {};
    await x.page.locator('.nx-stand [data-k="read"]').click();
    await x.until(() => !/migrated/.test(window.__slNext.site().standing || ''));
  });

  await step('page types the design system names are not counted; twelve shown of more is said', async () => {
    const x = await up(SITE, { as: { site: { pageTypes: [{ name: 'Product', example: HOME, pages: [HOME], blocks: [], from: 'context' }], pageTypesFrom: 'context', pages: { ...PAGES, read: 37, known: 37, typed: 1 } } } });
    await x.read();
    const label = async () => (await x.page.locator('.sl-bd-node[data-id^="ptype:"] .sl-bd-lbl').first().innerText()).replace(/\s+/g, ' ').trim();
    must((await x.areas())[0] === 'Page types 1 As the design system names them' && await label() === 'Product', 'whole', [await x.areas(), await label()]);
    x.s.as.site.pages = { ...PAGES, read: 100, known: 300, whole: false };
    await x.visit(SITE);
    await x.read();
    must((await x.areas())[0] === 'Page types 1 As the design system names them' && await label() === 'Product', 'not whole', [await x.areas(), await label()]);
    x.s.as.site = { pages: { ...PAGES, read: 90, known: 90, typed: 60 }, pageTypes: Array.from({ length: 12 }, (_, i) => ({ ...TYPES[1], name: `Type ${i}`, example: `/harbour/goods/${i}` })) };
    await x.visit(SITE);
    await x.read();
    must((await x.areas())[0] === 'Page types 12 shown · 90 pages From the pages’ templates', 'the most used', await x.areas());
  });

  await step('the prompt for the developers is the draft\'s that is shown', async () => {
    const x = await up(`${SITE}=ds_made01`, { drafts: ['Calmer', 'Louder'], as: { 'design/draft/prompt': (b) => ({ json: { prompt: `Prompt for ${b.id}`, pushed: null } }) } });
    await x.read();
    await x.page.locator('#stardust-host .nx-bar [data-n=changes]').click();
    await x.$('.nx-site [data-s="devs"]').click();
    await x.until(() => document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-site textarea')?.value === 'Prompt for ds_made01');
    await x.$(FIELD).evaluate((e) => e.blur());
    await x.page.keyboard.press('b');
    await x.is('board');
    await x.page.evaluate(() => localStorage.setItem('sl:project:127.0.0.1', 'ds_made02'));
    await x.page.locator('.sl-cv-bar [data-nx-site]').click();
    await x.is('site');
    await x.until(() => window.__slNext.site().draft === 'ds_made02');
    await x.$('.nx-site').waitFor();
    must(!/ds_made01/.test(await x.$('.nx-site').innerHTML()), 'not another draft\'s, not for a moment', await x.$('.nx-site').innerHTML());
    await x.until(() => document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-site textarea')?.value === 'Prompt for ds_made02');
  });

  await step('a question about the site starts no draft; an answer in words of a draft gives its reason', async () => {
    const x = await up(SITE);
    await x.read();
    await router(x, (b) => (/\?$/.test(b.text) ? { act: { output: 'answer', text: b.text, parts: {}, assumed: [] } } : null));
    await x.ctx.route('**/api/answer', (r) => { const at = new Date().toISOString(); const e = { id: 'e_said', author: 'stardust', at, text: 'The brand is red.', answer: { about: 'site', first: 'The brand is <i>red</i>.', facts: ['Red: <i>#f00</i>'], sources: [{ id: 'css', title: 'The <i>site’s</i> styles', kind: 'css' }], show: null } }; return r.fulfill({ contentType: 'text/event-stream', body: `data: ${JSON.stringify({ type: 'result', entry: e, thread: { id: 't_said', kind: 'answer', selector: 'main', label: 'This page', about: 'site', createdAt: at, entries: [{ id: 'e_q', author: 'designer', at, text: r.request().postDataJSON().text }, e] } })}\n\n` }); });
    await x.ask('Which colour is the brand?');
    await x.until(() => /The brand is <i>red<\/i>\./.test(document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-card.nx-answer.open .nx-did')?.textContent || ''));
    must(!x.s.drafts.length && !x.s.of('design/draft/new').length && await x.$('.nx-site').count() && !(await x.$('.nx-answer i').count()), 'an answer in a card (step 8), beside the site\'s own, and no draft', x.s.routes());
    x.s.make('Calmer');
    await x.visit(`${SITE}=ds_made01`);
    await x.read();
    x.s.as['design/draft/ask'] = { json: { changed: false, say: 'The brand is the red.' } };
    await x.$(FIELD).fill('');
    await x.ask('Make it as it is');
    // (its words are on its card, with the reason, and not in the ask: 10b)
    await x.until(() => /Nothing is changed\. The brand is the red\. Make it as it is/.test((document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-sys.open')?.innerText || '').replace(/\s+/g, ' ')));
    must(await x.words() === '', 'not twice', await x.words());
  });

  await step('a line that says work goes on ends with it, also on another board', async () => {
    const x = await up(SITE);
    await x.read();
    const start = hold(x, 'design/draft/new', (b) => b.empty);
    await x.ask('Deeper');
    await start.come();
    must(/^Starting a draft/.test((await x.page.evaluate(() => window.__slNext.system())).cards[0].live), 'said', await x.page.evaluate(() => window.__slNext.system()));
    await x.$(FIELD).evaluate((e) => e.blur());
    await x.page.keyboard.press('b');
    await x.is('board');
    start.go();
    await backIn(x, 'Deeper');
    must(!/is starting/.test(await toast(x)) && /holds no change/.test(await note(x)), 'over, and why', [await toast(x), await note(x)]);
    await x.page.locator('.sl-cv-bar [data-nx-site]').click();
    await x.until(() => window.__slNext.site()?.draft === 'ds_made01'); // (the same press again goes into the draft it started)
    await x.read();
    const work = hold(x, 'design/draft/ask', (b) => !b.checked);
    await x.$(FIELD).press('Enter');
    await work.come();
    await x.$(FIELD).evaluate((e) => e.blur());
    await x.page.keyboard.press('b');
    await x.is('board');
    work.go();
    await x.until(() => { const r = document.querySelector('#stardust-host').shadowRoot; return /The change is in “Deeper”/.test(`${r.querySelector('.toastwrap').textContent} ${r.querySelector('.nx-words')?.textContent}`); });
    must(await x.words() === '' && x.s.drafts.length === 1, 'it went', [await x.words(), x.s.drafts]);
  });

  await step('an item asked at is itself, not its place in the list; gone, it is let go', async () => {
    const x = await up(`${SITE}=ds_made01`, { drafts: ['Calmer'] });
    await x.read();
    await x.page.locator('[data-fd="colours:1"]').click();
    x.s.as.foundation = { foundation: { ...FOUND, colours: [css('#b3261e', 9), css('#abcdef', 8), css('#1f2430', 7)] } };
    await x.ask('One red');
    await x.until(() => document.querySelector('[data-fd="colours:2"]') && window.__slSystem.last);
    await x.page.waitForFunction(() => document.querySelector('.nx-fd [data-fd="colours:2"]')?.getAttribute('aria-pressed') === 'true' && !document.querySelector('.nx-fd [data-fd="colours:1"][aria-pressed="true"]'), null, { timeout: 5000 }).catch(() => {}); // (the list is drawn again once more)
    const at = () => x.page.$$eval('.nx-fd [data-fd]', (l) => l.filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.dataset.fd));
    must((await x.site()).sel === '#1f2430' && same(await at(), ['colours:2']), 'the outline goes with it', [await x.site(), await at()]);
    x.s.as.foundation = { foundation: { ...FOUND, colours: [css('#b3261e', 9), css('#abcdef', 8)] } };
    await x.ask('Two green');
    await x.until(() => document.querySelectorAll('[data-fd^="colours:"]').length === 2 && window.__slNext.where().state.includes('2 changes'));
    must((await x.site()).sel === null && !(await x.$('.nx-ask-labs').innerText().catch(() => '')).includes('#1f2430'), 'let go', await x.site());
  });

  await step('the keyboard keeps its place: a group of the first card, a fold of the panel, a draft\'s more, Escape and the arrows in the menu', async () => {
    const x = await up(SITE, { drafts: ['Calmer', 'Louder'] });
    await x.read();
    await x.drawn();
    await x.until(() => window.__slNext.site().drafts);
    await x.page.locator('[data-fold="space"]').focus();
    await x.page.keyboard.press('Enter');
    must(/"fold":"space"/.test(await focused(x)) && await x.page.locator('[data-fold="space"]').getAttribute('aria-expanded') === 'true', 'the group', await focused(x));
    await x.page.locator('#stardust-host .nx-bar [data-n=changes]').click();
    await x.$('.nx-site [data-s="folder"]').focus();
    await x.page.keyboard.press('Enter');
    must(/"s":"folder"/.test(await focused(x)), 'the fold', await focused(x));
    await x.page.locator('.sl-cv-bar [data-nx-drafts]').focus();
    await x.page.keyboard.press('Enter');
    must(/"m":"found"/.test(await focused(x)), 'in the menu', await focused(x));
    await x.page.keyboard.press('ArrowDown');
    must(/"m":"open","i":"ds_made02"/.test(await focused(x)), 'down', await focused(x));
    await x.page.keyboard.press('ArrowDown');
    await x.page.keyboard.press('Enter');
    must(/"m":"more","i":"ds_made02"/.test(await focused(x)) && await x.page.locator('[data-m="rm"]').count() === 1, 'its more', await focused(x));
    await x.page.keyboard.press('Escape');
    must(/nxDrafts/.test(await focused(x)) && !(await x.page.locator('.sl-bd-menu').count()), 'back where it came from', await focused(x));
  });

  await step('a line that was closed is closed for its own reason only', async () => {
    const x = await up(SITE, { as: { foundation: { css: { read: true, properties: 3, declarations: 9, part: true } } } });
    await x.until(() => /^Some of the site’s stylesheets/.test(window.__slNext.site().standing || ''));
    // the draft starts from nothing: said before the stylesheets
    await x.ask('Deeper');
    await x.until(() => /starts from nothing/.test(window.__slNext.site().standing || ''));
    await x.page.locator('.nx-stand [data-k="close"]').click();
    await x.until(() => /^Some of the site’s stylesheets/.test(window.__slNext.site().standing || ''));
    await x.page.locator('.nx-stand [data-k="close"]').click();
    await x.until(() => window.__slSystem.last);
    x.s.as['design/foundation'] = { status: 500, json: { error: 'It broke.' } };
    await x.ask('Greener, green');
    await x.until(() => /^The colours and type could not be read again/.test(window.__slNext.site().standing || ''));
    // a second draft from nothing says it again
    x.s.as = {};
    await pick(x, 'As found');
    await x.read();
    await x.ask('Louder');
    await x.until(() => /starts from nothing/.test(window.__slNext.site().standing || ''));
  });

  await step('a token given in the extension: the site is read again as the tab comes back', async () => {
    const x = await up(null, { globals: { __SL_BRIDGE: true }, as: { site: { design: { ...DESIGN, state: 'no-source' } } } });
    // the extension's part, as far as this step needs it
    await x.page.addInitScript(() => addEventListener('message', async (e) => {
      const d = e.data;
      if (d?.__sl !== 'req') return;
      const say = (o) => postMessage({ __sl: 'res', id: d.id, done: true, ...o }, '*');
      if (d.github) { window.t_opened = true; say({}); return; }
      if (!d.url || d.binary) { say({ error: 'no extension' }); return; }
      try { const r = await fetch(d.url, d.init); say({ status: r.status, text: await r.text() }); } catch (er) { say({ error: String(er) }); }
    }));
    await x.visit(SITE);
    await x.read();
    await x.until(() => /cannot read this site’s repository/.test(window.__slNext.site().standing || ''));
    x.s.as.site = {};
    const n = x.s.of('design/site').length;
    await x.page.locator('.nx-stand [data-k="token"]').click();
    await x.until(() => window.t_opened);
    await x.page.waitForTimeout(100);
    await x.page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await x.until(() => /^This site has no design folder/.test(window.__slNext.site().standing || ''));
    must(x.s.of('design/site').length > n, 'read again', x.s.routes());
  });

  await step('from nothing, the words as they are now; two that were given back stand in their order', async () => {
    const no = { status: 409, json: { error: 'The design system of this site could not be read: GitHub refused the token. Or start from nothing.' } };
    const x = await up(SITE, { as: { 'design/draft/new': (b) => (b.empty ? null : no) } });
    await x.read();
    const start = hold(x, 'design/draft/new', (b) => !b.empty);
    await x.ask('First');
    await start.come();
    await x.ask('Second');
    await x.page.waitForTimeout(300);
    start.go();
    await backIn(x, 'First\nSecond');
    await x.$(FIELD).fill('First, but only a little');
    await x.page.locator('.nx-stand [data-k="nothing"]').click();
    await state(x, 'Draft of the system · 1 change');
    must(same(asks(x), [['ds_made01', 'First, but only a little']]) && await x.words() === '', 'what is in the ask', [asks(x), await x.words()]);
  });

  await step('only a person removes a draft or makes another of it', async () => {
    const x = await up(SITE, { drafts: ['Calmer', 'Louder'] });
    await x.read();
    await x.until(() => window.__slNext.site().drafts);
    await x.sites();
    await x.page.locator('.nx-dft [data-m="more"]').first().click();
    await x.page.evaluate(() => { const b = (m) => document.querySelector(`.sl-bd-menu [data-m="${m}"]`); b('rm').click(); b('rm').click(); b('alt').click(); });
    await x.page.waitForTimeout(200);
    must(x.s.drafts.length === 2 && !x.s.of('design/draft/remove').length && !x.s.of('design/draft/new').length, 'a script presses nothing', x.s.routes());
    await x.page.locator('.sl-bd-menu [data-m="alt"]').click();
    await x.until(() => window.__slNext.site().draft === 'ds_made03');
  });

  await step('an old address of a draft that is gone does not make this browser forget the one it had open', async () => {
    const x = await up(`${SITE}=ds_nothere1`, { drafts: ['Calmer'], local: { 'sl:project:127.0.0.1': 'ds_made01' } });
    await x.$('.nx-gone').waitFor();
    await x.read();
    must(await x.page.evaluate(() => localStorage.getItem('sl:project:127.0.0.1')) === 'ds_made01', 'still remembered', null);
  });

  await step('an answer that never came: the draft it may have started is looked for, and gone into; not found, it is not known', async () => {
    let lose = true;
    const lost = async (b, s) => { if (!b.empty) return { json: { need: 'empty' } }; if (!lose) return null; s.make(b.name, { by: 'Sam' }); return { status: 504, contentType: 'text/html', body: '<h1>Gateway</h1>' }; };
    const x = await up(SITE, { local: { 'sl:name': 'Sam' }, as: { 'design/draft/new': lost } });
    await x.read();
    await x.ask('A deeper red');
    await state(x, 'Draft of the system · 1 change');
    must(x.s.drafts.length === 1 && same(asks(x), [['ds_made01', 'A deeper red']]), 'one draft', x.s.drafts);
    // somebody else's of that name is not it
    await pick(x, 'As found');
    await x.read();
    x.s.as['design/draft/new'] = async (b, s) => { if (b.empty) s.make(b.name, { by: 'Alex' }); return b.empty ? { status: 504, contentType: 'text/html', body: '<h1>Gateway</h1>' } : { json: { need: 'empty' } }; };
    await x.ask('Louder type');
    await backIn(x, 'Louder type');
    must(/it is not known if a draft was started/.test(await note(x)) && asks(x).length === 1, 'not known', await note(x));
    x.s.make('Louder type', { by: 'Sam' });
    await x.page.locator('.nx-stand [data-k="look"]').click();
    await x.until(() => window.__slNext.site().draft === 'ds_made03');
    must(await x.words() === 'Louder type' && asks(x).length === 1, 'found, the words not sent by themselves', [await x.words(), asks(x)]);
  });

  await step('the first card says where its values are from: the draft, when a draft holds them', async () => {
    const x = await up(`${SITE}=ds_made01`, { drafts: ['Calmer'], as: { foundation: { foundation: { ...FOUND, counts: { ...FOUND.counts, fromTokens: 4 } } } } });
    await x.read();
    const label = async () => (await x.page.locator('.sl-sys-system .sl-bd-lbl').innerText()).replace(/\s+/g, ' ').trim();
    must(await label() === 'Colours and type from the draft and the site’s styles', 'both', await label());
  });

  await step('not on Edge Delivery: a request asks nobody anything, and the menu holds what there is', async () => {
    const no = { status: 400, json: { error: 'A design system is read for an Edge Delivery site: this page is not on one.' } };
    const x = await up(SITE, { as: { 'design/site': no, 'design/drafts': no, 'design/foundation': no } });
    await x.read();
    let asked = 0;
    await router(x, () => { asked += 1; return null; });
    await x.ask('Deeper');
    await x.page.waitForTimeout(300);
    must(!asked && await x.words() === 'Deeper' && /Edge Delivery/.test(await note(x)), 'asked nobody', [asked, await note(x)]);
    await x.sites();
    const menu = await x.page.locator('.sl-bd-menu').innerText();
    must(/As found/.test(menu) && !/could not be read/.test(menu), 'the menu', menu);
  });
};
