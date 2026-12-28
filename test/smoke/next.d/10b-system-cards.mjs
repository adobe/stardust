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
// Step 10: a request on the design system is a card. What it says is what the server kept and what the frames drew; it is there after a load;
// it is taken back as one more version; what it made worse is offered to be put right; a value alone is set by hand.
import { DESIGN, FIELD, FOUND, HOME, PAGES, must, same, siteKit } from '../next-site.mjs';

const SITE = `${HOME}?sl-system`;
const RED = { name: 'Red', path: 'color.brand', css: '--brand', value: '#b3261e', role: '', from: 'tokens' };
const TOKENS = { foundation: { ...FOUND, colours: [RED, FOUND.colours[1]], counts: { ...FOUND.counts, fromTokens: 1, fromCss: 8 } } };
const WITH = { site: { design: { ...DESIGN, state: 'read', name: 'Harbour', tokens: 1 } }, foundation: TOKENS };
const OPEN = '.nx-sys.open';

export default async (h) => {
  const { step, up: open } = siteKit(h);
  const up = async (where, { as = {}, ...more } = {}) => {
    const x = await open(null, { as: { ...WITH, ...as }, ...more });
    x.routed = 0;
    await x.ctx.route('**/api/ask/route', (r) => { x.routed += 1; return r.fulfill({ status: 404, json: { error: 'none' } }); });
    x.sys = () => x.page.evaluate(() => window.__slNext.system());
    x.done = (n) => x.until((k) => { const s = window.__slNext.system(); return s?.read === 'read' && s.cards.length === k && s.cards.every((c) => !c.live && !c.looking); }, n);
    x.card = async () => (await x.$(OPEN).innerText()).replace(/\s+/g, ' ').trim();
    x.press = (words) => x.page.locator(`#stardust-host ${OPEN} button`, { hasText: words }).first().click();
    x.asked = () => x.s.of('design/draft/ask').filter((a) => !a.checked);
    x.brand = async () => { await x.until(() => !document.querySelector('.nx-src') && ![...document.querySelectorAll('.sl-bd-node')].some((e) => e._coming)); return x.page.evaluate(() => [...new Set([...document.querySelectorAll('.sl-bd-node iframe')].map((f) => f.contentDocument?.body && getComputedStyle(f.contentDocument.documentElement).getPropertyValue('--brand').trim()).filter(Boolean))].join()); };
    x.toasts = () => x.shadow((r) => r.querySelector('.toastwrap').innerText);
    x.reload = async (at = `${SITE}=ds_made01`) => { await x.visit(at); await x.read(); };
    if (where) { await x.visit(where); if (where !== HOME) { await x.read(); await x.drawn(); } }
    return x;
  };
  const red = (x) => x.page.locator('[data-fd="colours:0"]');
  const keys = async (x, k) => { await x.$(FIELD).evaluate((e) => e.blur()); await x.page.keyboard.press(k); };

  await step('a request at a colour is a card: the words, the value before and after, how far it reaches, no toast; there after a load', async () => {
    const x = await up(SITE);
    await red(x).click();
    must(await x.$('.nx-ask [data-k=reach]').getAttribute('data-tip') === 'The change reaches the whole site', 'the reach, fixed', null);
    must(await x.$(FIELD).getAttribute('placeholder') === 'Ask for a change to Red, in a draft…', 'the grey words', null);
    await x.page.keyboard.type('A deeper red');
    let said = '';
    x.page.on('request', async (r) => { if (/design\/draft\/ask/.test(r.url())) said += await x.toasts().catch(() => ''); });
    await x.page.keyboard.press('Enter');
    await x.done(1);
    const s = await x.sys();
    must(s.state === 'Draft of the system · 1 change' && s.cards[0].tag === 'Red' && same(s.cards[0].values, ['Red #b3261e → rgb(200, 16, 46)']), 'the values', s);
    must(s.cards[0].reach === 'Reaches 4 pages', 'the reach', s.cards[0]);
    const words = await x.card();
    must(/^1 Red Undo A deeper red A deeper red\. .*→.* Reaches 4 pages Worked for \d+s$/.test(words) && !/updated|changed \d+ page/.test(words), 'the card', words);
    must(!/draft|chang/i.test(said + await x.toasts()), 'no toast', [said, await x.toasts()]);
    const measure = x.s.of('design/draft/ask').find((a) => a.checked);
    must(measure.checked.n === 2 && same(measure.checked.reach, { types: ['Home', 'Goods', 'Help'], blocks: [], notDrawn: 0 }) && measure.checked.by.length >= 6 && same(measure.on, x.asked()[0].on), 'what was sent', measure);
    must(await red(x).locator('.nx-n').innerText() === '1' && await x.$(FIELD).getAttribute('placeholder') === 'Ask for another change to Red…', 'its number at the colour', await red(x).innerText());
    await x.press('Worked for');
    must(/1 rule overridden in 1 stylesheet\. 2 of 2 rules look different\. Version 2, by Sam/.test(await x.card()), 'the work', await x.card());
    await h.shot('colour', x.page);
    await x.reload();
    await x.done(1);
    const t = await x.sys();
    must(same([t.cards[0].id, t.cards[0].values, t.cards[0].reach, t.state], [s.cards[0].id, s.cards[0].values, s.cards[0].reach, s.state]) && x.asked().length === 1, 'the same after a load, nothing sent', t);
    if (!(await x.$(OPEN).count())) await x.$('.nx-sys').first().click();
    must(/What was done$/.test(await x.card()) && await x.page.evaluate(() => window.__slNext.site().sel === 'Red'), 'opened: at the colour again', await x.card());
  });

  await step('page types, not pages, where the site is not known whole; a page type not drawn yet is said and not counted', async () => {
    const x = await up(null, { as: { site: { ...WITH.site, pages: { ...PAGES, whole: false } } } });
    let go = null;
    const held = new Promise((ok) => { go = ok; });
    await x.ctx.route('**/harbour/help/returns*', async (r) => { await held; await r.continue().catch(() => {}); });
    await x.visit(SITE);
    await x.read();
    await x.until(() => (window.__slSystem.state.frames.match(/live|still/g) || []).length >= 4);
    await x.ask('Deeper');
    await x.done(1);
    must((await x.sys()).cards[0].reach === 'Reaches 2 of 3 page types' && /1 page type was not drawn yet and is not counted\./.test(await x.card()), 'the reach', await x.card());
    go();
  });

  await step('taken back and put back: one more version each time, by the card and by the keys, also after a load; an older card says what goes with it', async () => {
    const x = await up(`${SITE}=ds_made01`, { drafts: ['Calmer'] });
    await x.ask('One red');
    await x.done(1);
    await x.ask('Two green');
    await x.done(2);
    must(await x.brand() === 'rgb(0, 128, 0)' && (await x.sys()).state === 'Draft of the system · 2 changes', 'two', await x.sys());
    await keys(x, 'ControlOrMeta+z');
    await x.until(() => window.__slNext.system().version === 4);
    must(same(x.s.of('design/draft/restore').map(({ version, base }) => [version, base]), [[2, 3]]) && await x.brand() === 'rgb(200, 16, 46)', 'the last one', x.s.of('design/draft/restore'));
    await x.reload();
    await x.done(2);
    let s = await x.sys();
    must(s.state === 'Draft of the system · 1 change' && same(s.cards.map((c) => [c.on, c.undo, c.redo]), [[true, 1, null], [false, null, 3]]), 'told from what is kept', s);
    await x.$('.nx-sys').nth(1).click();
    must(/taken back/.test(await x.card()) && /not in the draft any more/.test(await x.card()), 'its card', await x.card());
    await x.press('Redo');
    await x.until(() => window.__slNext.system().version === 5);
    s = await x.sys();
    must(await x.brand() === 'rgb(0, 128, 0)' && same(s.cards.map((c) => [c.on, c.undo]), [[true, null], [true, 2]]), 'put back', s);
    await x.$('.nx-sys').nth(0).click();
    must(/1 later change goes with it Bring back the version before this/.test(await x.card()) && !/Undo/.test(await x.card()), 'an older one', await x.card());
    await h.shot('older', x.page);
    await x.press('Bring back');
    await x.until(() => window.__slNext.system().version === 6);
    must((await x.sys()).state === 'Draft of the system · no change yet' && await x.brand() === '#b3261e', 'both', await x.sys());
  });

  await step('somebody changed the draft meanwhile: nothing is taken back, the draft is drawn as it is and says so; the next press does', async () => {
    const x = await up(`${SITE}=ds_made01`, { drafts: ['Calmer'] });
    await x.ask('One red');
    await x.done(1);
    x.s.change('ds_made01', 'Two, by somebody', ':root { --brand: rgb(1, 2, 3); }');
    await x.press('Undo');
    await x.until(() => window.__slNext.system().cards.length === 2);
    must(/The draft changed since\. Look, then press again\./.test(await x.card()) && await x.brand() === 'rgb(1, 2, 3)' && x.s.drafts[0].version === 3, 'said, and drawn', [await x.card(), await x.brand()]);
    // with the panel closed its card is not in sight: the toolbar's line says it, or the one at the top where it does not fit
    x.s.change('ds_made01', 'Three, by somebody', ':root { --brand: rgb(4, 5, 6); }');
    await x.page.locator('#stardust-host .nx-bar [data-n=changes]').click();
    await x.until(() => !window.__slNext.panel().open);
    await keys(x, 'ControlOrMeta+z');
    await x.until(() => /The draft changed since\. Look, then press again\./.test(['.nx-bar', '.toastwrap'].map((c) => document.querySelector('#stardust-host').shadowRoot.querySelector(c)?.innerText).join(' ')));
  });

  await step('answers that could not be read are said so, once, with a way to read them; "made before" is said only when they were read', async () => {
    const x = await up(null, { drafts: ['Calmer'], as: { 'design/draft/says': { status: 503, json: { error: 'Not now.' } } } });
    const d = x.s.drafts[0];
    Object.assign(d, { version: 2 });
    d.versions.push({ n: 2, by: 'Kim', at: '2026-12-19T09:00:00.000Z', note: 'An older request', css: '' });
    await x.visit(`${SITE}=ds_made01`);
    await x.read();
    await x.until(() => window.__slNext.system().read === 'failed');
    if (!(await x.page.evaluate(() => window.__slNext.panel().open))) await x.page.locator('#stardust-host .nx-bar [data-n=changes]').click();
    const panel = async () => (await x.$('.nx-panel').innerText()).replace(/\s+/g, ' ');
    await x.$('.nx-sys').first().click();
    must(/The answers could not be read\. Read again/.test(await panel()) && /An older request/.test(await panel()) && !/Made before/.test(await panel()), 'not read', await panel());
    delete x.s.as['design/draft/says'];
    await x.$('[data-k=sys-read]').click();
    await x.until(() => window.__slNext.system().read === 'read');
    must(/Made before answers were kept\./.test(await panel()) && !/could not be read/.test(await panel()), 'read: there is none', await panel());
  });

  await step('a value alone, typed at a colour, is set at once and by hand; at one read from the CSS it is a request; no model reads what it is', async () => {
    const x = await up(`${SITE}=ds_made01`, { drafts: ['Calmer'] });
    await red(x).click();
    await x.page.keyboard.type('#c8102e');
    await x.page.keyboard.press('Enter');
    await x.done(1);
    const [c] = x.s.of('design/draft/change');
    must(same(c.changes, [{ token: 'color.brand', value: '#c8102e' }]) && c.on.path === 'color.brand' && !x.asked().length && !x.routed, 'set', [c, x.asked(), x.routed]);
    must(/Red #b3261e → #c8102e Reaches 4 pages By hand\./.test(await x.card()) && !/becomes/.test(await x.card()) && await x.brand() === '#c8102e', 'its card', await x.card());
    await x.page.locator('[data-fd="colours:1"]').click();
    await x.page.keyboard.type('#000');
    await x.page.keyboard.press('Enter');
    await x.done(2);
    must(/^Change the colour #1f2430 to #000 everywhere/.test(x.asked()[0].text) && !x.routed, 'a request', x.asked());
    await red(x).click();
    must(await x.$(FIELD).inputValue() === '' && (await x.page.evaluate(() => window.__slNext.panel().cards.find((y) => y.open).id)).endsWith(':2'), 'a colour picked opens its card', await x.sys());
    await x.page.keyboard.type('darker');
    await x.page.keyboard.press('Enter');
    await x.done(3);
    must(x.routed === 1 && x.asked()[1].text === 'darker', 'words are a request', x.asked());
  });

  await step('one that was refused, and one that changed nothing, keep their words on their card, also over a load; nothing is sent again by itself', async () => {
    const x = await up(`${SITE}=ds_made01`, { drafts: ['Calmer'], as: { 'design/draft/ask': { status: 502, json: { error: 'Stardust could not answer: busy.' } } } });
    await x.ask('Deeper');
    await x.until(() => window.__slNext.system().cards[0]?.failed);
    must(/Deeper Not changed\. Stardust could not answer: busy\. The draft is as it was\. Change the words Send again/.test(await x.card()) && await x.words() === '', 'refused', [await x.card(), await x.words()]);
    await h.shot('refused', x.page);
    await x.reload();
    await x.until(() => window.__slNext.system().cards[0]?.failed);
    must(x.asked().length === 1, 'kept, not sent', x.asked());
    x.s.as['design/draft/ask'] = { json: { changed: false, say: 'The brand <b>is</b> the red.' } };
    if (!(await x.$(OPEN).count())) await x.$('.nx-sys').first().click();
    await x.press('Send again');
    await x.until(() => window.__slNext.system().cards.length === 1 && !window.__slNext.system().cards[0].live && !window.__slNext.system().cards[0].failed);
    must(/Nothing is changed\. The brand <b>is<\/b> the red\. Deeper Change the words/.test(await x.card()) && (await x.sys()).state === 'Draft of the system · no change yet', 'nothing changed', await x.card());
    await x.press('Change the words');
    must(await x.words() === 'Deeper' && !(await x.sys()).cards.length, 'the words, to change them', [await x.words(), await x.sys()]);
  });

  await step('a load in the middle: a request the server has is its card; one it has not says no answer came, and is sent by a press alone', async () => {
    const x = await up(`${SITE}=ds_made01`, { drafts: ['Calmer'] });
    let got = 0;
    x.s.as['design/draft/ask'] = async (b, s) => { got += 1; if (/kept/.test(b.text)) s.change(b.id, b.text, ':root { --brand: rgb(9, 9, 9); }', { on: b.on, say: 'Done.' }); await new Promise(() => {}); };
    for (const [words, there] of [['One, kept', true], ['Two, lost', false]]) {
      const n = got;
      await x.ask(words);
      for (let i = 0; i < 100 && got === n; i += 1) await x.page.waitForTimeout(50);
      await x.reload();
      await x.until(() => window.__slNext.system().read === 'read');
      const s = await x.sys();
      must(got === n + 1 && await x.words() === '' && (there ? s.cards.length === 1 && !s.cards[0].failed && s.cards[0].on : s.cards.length === 2 && s.cards[1].failed === 'No answer came.'), words, [s, got, await x.words()]);
    }
    await x.$('.nx-sys').last().click();
    must(/not known if the draft will change/.test(await x.card()) && /Look again/.test(await x.card()), 'what is known', await x.card());
    delete x.s.as['design/draft/ask'];
    // the answer of the first was lost, and it had arrived after all
    x.s.change('ds_made01', 'Two, lost', ':root { --brand: rgb(8, 8, 8); }', { say: 'It was done.' });
    await x.press('Look again');
    await x.until(() => { const s = window.__slNext.system(); return s.cards.length === 2 && !s.cards[1].failed && !s.cards[1].live; });
    must(/It was done\./.test(await x.card()) && await x.brand() === 'rgb(8, 8, 8)', 'found', await x.card());
  });

  await step('words that had not gone yet, one behind the other, are in the ask after a load', async () => {
    const x = await up(SITE, { as: { 'design/draft/new': async (b) => (b.empty ? new Promise(() => {}) : { json: { need: 'empty', error: 'none' } }) } });
    await x.ask('First');
    await x.until(() => window.__slNext.system().cards[0]?.live === 'Starting a draft of the design system…');
    await x.ask('Second');
    await x.until(() => window.__slNext.system().cards.length === 2);
    must(/Waiting for the request before it/.test(await x.card()), 'it waits', await x.card());
    await x.visit(SITE);
    await x.read();
    must(await x.words() === 'First\nSecond' && !x.asked().length && !(await x.sys()).cards.length, 'in their order, not sent', [await x.words(), await x.sys()]);
  });

  await step('what a change made worse is counted by place and offered to be put right, by a person\'s press; what is still true stays; it can be left', async () => {
    const x = await up(`${SITE}=ds_made01`, { drafts: ['Calmer'] });
    await x.until(() => window.__slSystem.state.here.length >= 7);
    // the words of two blocks fade into their ground; put right, one of them does
    x.s.rule = (t) => (/^Put right/.test(t) ? '.hero p { color: #fffdf8; }' : '.hero p, .quote p { color: #fffdf8; }');
    await red(x).click();
    await x.page.keyboard.type('Quieter');
    await x.page.keyboard.press('Enter');
    await x.done(1);
    let [c] = (await x.sys()).cards;
    const n = new Set(c.look.map((f) => f.split(':')[0])).size;
    must(n > 2 && c.look.some((f) => /^Home, Quote: .*reads at/.test(f)) && new RegExp(`· ${n} need a look`).test(await x.card()) && new RegExp(`Leave them Fix the ${n}`).test(await x.card()), 'counted', [c.look, await x.card()]);
    await h.shot('look', x.page);
    await x.page.evaluate(() => { const b = document.querySelector('#stardust-host').shadowRoot.querySelector('[data-k="sys-fix"]'); b.click(); b.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true })); });
    await x.page.waitForTimeout(200);
    must(x.asked().length === 1, 'not by a script', x.asked());
    await x.press('Fix the');
    await x.until(() => window.__slNext.system().version === 3 && !window.__slNext.system().cards[0].live && !window.__slNext.system().cards[0].looking);
    [c] = (await x.sys()).cards;
    must((await x.sys()).cards.length === 1 && c.requests.length === 2 && /^Put right what this change made worse: /.test(x.asked()[1].text) && /Home, Quote: /.test(x.asked()[1].text), 'the card\'s next request', [c, x.asked()]);
    must(c.look.length && c.look.every((f) => /Hero:/.test(f)), 'what is still true', c.look);
    await x.reload();
    await x.done(1);
    must((await x.sys()).cards[0].requests.length === 2, 'one card after a load', await x.sys());
    await x.until(() => window.__slNext.system().cards[0].look.length > 0);
    if (!(await x.$(OPEN).count())) await x.$('.nx-sys').first().click();
    await x.press('Leave');
    must(!/Fix/.test(await x.card()) && /need/.test(await x.card()), 'left: the offer goes, the count stays', await x.card());
    // what was there before a request is not that request's
    x.s.rule = () => '.hero p { color: #fffdf8; } .quote p { font-weight: 700; }';
    await x.ask('Bolder quotes');
    await x.done(2);
    const two = (await x.sys()).cards;
    must(two[0].look.length && !two[1].look.length, 'the first one\'s still', two.map((y) => y.look));
  });

  await step('one typed on a page says into which draft it would go, or that it starts one, before the site is opened', async () => {
    const x = await up(HOME, { drafts: ['Calmer <b>and</b> quieter'] });
    await x.ctx.route('**/api/ask/route', (r) => r.fulfill({ json: { act: { output: 'design-system', text: r.request().postDataJSON().text, parts: {}, assumed: [] } } }));
    const first = () => x.page.locator('#stardust-host .nx-q button').first().innerText().then((t) => t.replace(/\s+/g, ' '));
    await x.ask('A deeper red');
    await x.page.locator('#stardust-host .nx-q').waitFor();
    must(/Open the site It starts a draft of the design system/.test(await first()), 'none is open', await first());
    await x.visit(`${SITE}=ds_made01`);
    await x.read();
    await x.visit(HOME);
    await x.ask('A deeper red');
    await x.until(() => /Goes into the draft Calmer <b>and<\/b> quieter/.test(document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-q')?.innerText));
    await h.shot('which-draft', x.page);
    must(!x.asked().length, 'nothing sent', x.asked());
  });

  await step('text of a say, a name or a value is only text', async () => {
    const evil = '<img src=x onerror="window.t_bad=1">';
    const x = await up(null, { drafts: [evil] });
    x.s.change('ds_made01', evil, '', { on: { group: evil, name: evil, path: evil }, say: evil, wrote: evil, by: evil, values: [{ token: evil, name: evil, from: evil, to: evil }], reach: { types: [evil], blocks: [], notDrawn: 0, of: 3, pages: 0, whole: false }, drawnSays: evil });
    await x.visit(`${SITE}=ds_made01`);
    await x.read();
    await x.done(1);
    if (!(await x.page.evaluate(() => window.__slNext.panel().open))) await x.page.locator('#stardust-host .nx-bar [data-n=changes]').click();
    await x.$('.nx-sys').first().click();
    await x.press('What was done');
    must(!(await x.page.evaluate(() => window.t_bad)) && !(await x.shadow((r) => !!r.querySelector('.nx-panel img'))), 'as text', await x.$(OPEN).innerHTML());
  });
};
