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
// Step 10, after its review: what somebody else did meanwhile, an answer that did not come, and what a script of the page may not begin.
import { DESIGN, FIELD, FOUND, HOME, TYPES, must, same, siteKit } from '../next-site.mjs';

const SITE = `${HOME}?sl-system`;
const DRAFT = `${SITE}=ds_made01`;
const WITH = { site: { design: { ...DESIGN, state: 'read', name: 'Harbour', tokens: 1 } } };
const GOODS = '/harbour/goods/rope';
const HELP = '/harbour/help/returns';
const CARD = '.nx-site';
const GATEWAY = { status: 504, contentType: 'text/html', body: '<h1>Gateway</h1>' };

export default async (h) => {
  const { step, up: open } = siteKit(h);
  const up = async (where, { as = {}, ...more } = {}) => {
    const x = await open(null, { as: { ...WITH, ...as }, drafts: ['Calmer'], ...more });
    await x.ctx.route('**/api/ask/route', (r) => r.fulfill({ status: 404, json: { error: 'none' } }));
    x.sys = () => x.page.evaluate(() => window.__slNext.system());
    x.roll = async () => (await x.sys()).roll.map((r) => `${r.type || 'other'} ${r.state}`);
    x.rolls = (want) => x.until((w) => JSON.stringify(window.__slNext.system().roll.map((r) => `${r.type || 'other'} ${r.state}`)) === JSON.stringify(w), want);
    x.card = async () => (await x.$(CARD).innerText()).replace(/\s+/g, ' ').trim();
    x.says = (words) => x.until((w) => document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-site')?.innerText.replace(/\s+/g, ' ').includes(w), words);
    x.press = (words) => x.page.locator(`#stardust-host ${CARD} button`, { hasText: words }).first().click();
    x.row = (path) => x.page.locator(`#stardust-host .nx-rows [data-path="${path}"]`);
    x.rows = async () => { if (!(await x.$('.nx-rows').count())) await x.press(/Page types|Pages in this/); };
    x.panel = async () => { if (!(await x.page.evaluate(() => window.__slNext.panel().open))) await x.page.locator('#stardust-host .nx-bar [data-n=changes]').click(); await x.$(CARD).waitFor(); };
    x.drew = () => x.s.of('design/draft/migrate').map((b) => b.path);
    x.go = async (at = DRAFT) => { await x.visit(at); await x.read(); await x.until(() => window.__slNext.system().read === 'read'); await x.panel(); };
    x.pick = (path) => x.page.evaluate((p) => window.__slBoard.select(`mpage:${p}`), path);
    x.redder = () => x.s.change('ds_made01', 'Deeper', ':root { --brand: rgb(200, 16, 46); }');
    if (where) await x.go(where);
    return x;
  };
  const hold = (x) => { const gates = {}; const at = []; x.s.as['design/draft/migrate'] = async (b, s) => { at.push(b.path); await new Promise((ok) => { gates[b.path] = ok; }); return s.answer('design/draft/migrate', b); }; return { at, let: (path) => gates[path]() }; };
  const come = async (x, l, n) => { for (let i = 0; i < 200 && l.length < n; i += 1) await x.page.waitForTimeout(25); };

  await step('a save nobody answered for is not said to be not saved: where it may be is behind "Details", it can be looked for, and the press stays; one refused in words says them', async () => {
    const x = await up(DRAFT, { as: { 'pages/design': GATEWAY } });
    await x.press('Save for the developers');
    await x.says('No answer came. It is not known if it was saved.');
    must(!/Not saved/.test(await x.card()) && /Save for the developers/.test(await x.card()), 'not known', await x.card());
    must(!/sl-design/.test(await x.card()), 'no branch in view', await x.card());
    await x.press('Details');
    await x.says('On sl-design-ds_made01.');
    await x.press('Look again');
    await x.says('It is not recorded as saved. Save it again.');
    x.s.as['pages/design'] = { status: 409, json: { error: 'The branch was not made by Stardust.' } };
    await x.press('Save for the developers');
    await x.says('Not saved for the developers. The branch was not made by Stardust. Nothing was written.');
  });

  await step('approved while it is drawn again: here it cannot be, and one approved by somebody else meanwhile stays approved', async () => {
    const x = await up();
    x.s.page('ds_made01', GOODS);
    x.redder();
    await x.go();
    await x.drawn();
    await x.pick(GOODS);
    const g = hold(x);
    await x.press('Roll out to');
    await come(x, g.at, 2);
    const approve = x.page.locator('.sl-bd-tools [data-t="approve"]');
    must(await approve.getAttribute('aria-disabled') === 'true' && /being drawn again/.test(await approve.getAttribute('aria-label')), 'off meanwhile', await approve.evaluate((b) => b.outerHTML));
    must(x.s.of('design/draft/migrate').every((b) => b.base === 2 && !b.again), 'what is sent', x.s.of('design/draft/migrate'));
    x.s.pages.ds_made01.find((m) => m.path === GOODS).status = 'approved';
    g.let(GOODS);
    g.let(HOME);
    await come(x, g.at, 3);
    g.let(HELP);
    await x.rolls(['Home draft', 'Goods approved', 'Help draft']);
    must(!/Not drawn/.test(await x.card()) && await approve.getAttribute('aria-disabled') === null, 'it stays', await x.card());
    // asked for in so many words, it goes
    delete x.s.as['design/draft/migrate'];
    await x.rows();
    await x.row(GOODS).locator('button', { hasText: 'Draw it again' }).click();
    await x.row(GOODS).locator('button', { hasText: 'Draw it again' }).click();
    await x.rolls(['Home draft', 'Goods draft', 'Help draft']);
    must(x.s.of('design/draft/migrate').at(-1).again === true, 'said so', x.s.of('design/draft/migrate').at(-1));
  });

  await step('a page drawn in the draft that could not be read has no frame, and the site\'s own is not measured in its place; tried again by a press', async () => {
    const x = await up(null, { as: { 'design/draft/page': GATEWAY } });
    x.s.page('ds_made01', GOODS);
    await x.go();
    await x.until(() => /1 frame could not be drawn\./.test(window.__slNext.site().standing || ''));
    const at = `mpage:${GOODS}`;
    must(!x.s.of('design/draft/page/drawn').length && !(await x.page.locator(`[data-node="${at}"] iframe`).count()), 'not measured, not shown', x.s.of('design/draft/page/drawn'));
    delete x.s.as['design/draft/page'];
    await x.page.locator('.nx-stand button', { hasText: 'Try again' }).click();
    await x.until((id) => document.querySelector(`[data-node="${id}"] iframe:is([data-ready], .still)`)?.contentDocument?.querySelector('h1')?.textContent.includes('in the design'), at);
    must(x.s.of('design/draft/page/drawn').length === 1, 'measured once it is there', x.s.of('design/draft/page/drawn'));
  });

  await step('from the navigator, a page that is drawn for this version is gone to and not drawn again', async () => {
    const list = [HOME, GOODS, HELP].map((path) => ({ path, title: path, read: true }));
    const x = await up(null, { as: { 'site/pages': { json: { pages: list, total: 3, known: 3, read: 3, from: 'index', complete: true, whole: true, mapped: true } } } });
    x.s.page('ds_made01', HELP);
    await x.go();
    await x.drawn();
    await x.nav();
    await x.page.locator('.nx-nav .nx-nf input').fill(HELP.split('/').at(-1)); // (a page is found by typing)
    await x.page.locator(`.nx-nav [data-n="draw"][data-i="${HELP}"]`).click();
    await x.until((p) => window.__slBoard.state.sel === `mpage:${p}`, HELP);
    must(!x.drew().length, 'not drawn again', x.drew());
  });

  await step('a load while one is drawn again: the older draft is not taken for the new one', async () => {
    const x = await up();
    x.s.page('ds_made01', GOODS);
    x.redder();
    await x.go();
    const g = hold(x);
    await x.press('Roll out to');
    await come(x, g.at, 2);
    await x.go();
    await x.rows();
    await x.row(GOODS).locator('button', { hasText: 'Look again' }).click();
    await x.says('It is not there yet.');
    must((await x.roll())[1] === 'Goods failed' && x.drew().filter((p) => p === GOODS).length === 1, 'still on its way', [await x.roll(), x.drew()]);
    x.s.page('ds_made01', GOODS);
    await x.row(GOODS).locator('button', { hasText: 'Look again' }).click();
    await x.until(() => window.__slNext.system().roll[1].state === 'draft');
  });

  await step('the draft changed elsewhere: it is not rolled out unseen; what waits ends, the draft is drawn as it is and says so', async () => {
    const x = await up(DRAFT);
    x.redder();
    await x.press('Roll out to');
    await x.until(() => window.__slNext.system().version === 2 && !window.__slNext.system().roll.some((r) => /drawing|waiting/.test(r.state)));
    must(same(await x.roll(), ['Home none', 'Goods none', 'Help none']) && x.drew().length === 2 && x.s.of('design/draft/migrate').every((b) => b.base === 1), 'none is drawn', [await x.roll(), x.s.of('design/draft/migrate')]);
    must(/The draft changed since\. Look, then press again\./.test(await x.card()) && /Roll out to 3 page types/.test(await x.card()), 'said', await x.card());
    await x.press('Roll out to');
    await x.rolls(['Home draft', 'Goods draft', 'Help draft']);
    must(!/The draft changed since/.test(await x.card()), 'behind', await x.card());
  });

  await step('signed out by the host during a request on the site: its words are there after a load', async () => {
    const x = await up(null, { globals: { __SL_MANUAL: true } });
    const load = async () => {
      await x.page.goto(`${x.api}${DRAFT}`);
      for (const f of ['capture.js', 'overlay.js']) await x.page.addScriptTag({ url: `${x.api}/${f}` });
      await x.page.evaluate((api) => { window.Stardust.mount({ api, mode: 'viewer', auth: 'forwarded', ui: 'next' }); }, x.api);
      await x.read();
    };
    await load();
    x.s.as['design/draft/ask'] = { status: 401, json: { error: 'Sign in to use Stardust.' } };
    await x.ask('A calmer red');
    for (let i = 0; i < 100 && !x.s.of('design/draft/ask').length; i += 1) await x.page.waitForTimeout(50);
    await x.page.waitForTimeout(300);
    delete x.s.as['design/draft/ask'];
    await load();
    await x.until(() => window.__slNext.system().read === 'read');
    const all = [await x.words(), ...(await x.sys()).cards.flatMap((c) => c.requests)];
    must(all.includes('A calmer red') && x.s.of('design/draft/ask').length === 1, 'kept', all);
  });

  await step('a script of the page begins no save and no work through what is kept for the tests', async () => {
    const x = await up();
    await x.ctx.addInitScript(() => Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false }));
    await x.go();
    await x.ctx.route('**/api/{ask,reply,thread,variants}/**', (r) => r.continue());
    const sent = [];
    x.page.on('request', (r) => { if (/\/api\//.test(r.url())) sent.push(new URL(r.url()).pathname); });
    const got = await x.page.evaluate(async () => {
      const s = window;
      const calls = { draw: () => s.__slDrafts.draw(document.body), migrate: () => s.__slSystem.migrate('/harbour'), ask: () => s.__slSystem.ask('Red', null), edit: () => s.__slSystem.edit([], ''), change: () => s.__slSystem.change([{ token: 'color.brand', value: 'red' }]), gate: () => s.__slBoard.pages.gate('x'), undo: () => s.__slNext.undo(), redo: () => s.__slNext.redo() };
      for (const k of ['__slPvSave', '__slPvSaveCode', '__slPvSaveVersion', '__slVariantsWritten', '__slNpSave', '__slSaveDirection', '__slCvSaveCode', '__slAsk', '__slReply', '__slGateRead', '__slTextEdit']) calls[k] = () => s[k](document.body, 'x');
      for (const k of ['route', 'act', 'question']) calls[k] = () => s.__slActOrAsk[k]('x', {});
      const out = {};
      for (const [k, f] of Object.entries(calls)) { try { out[k] = await f(); } catch (e) { out[k] = String(e); } }
      return out;
    });
    await x.page.waitForTimeout(200);
    must(Object.values(got).every((v) => v === null) && !sent.length && await x.page.evaluate(() => document.body.innerText.length > 20 && window.__slSystem.state.version === 1), 'none', [got, sent]);
  });

  await step('a number alone where a size goes is a request, not a size without a unit; a size with one is set', async () => {
    const tokens = { foundation: { ...FOUND, sizes: [{ name: 'Body', path: 'size.body', css: '--size-body', value: '16px', role: '', from: 'tokens' }], lineHeights: [{ name: 'Lines', path: 'line.body', css: '--line-body', value: '1.5', role: '', from: 'tokens' }] } };
    const x = await up(DRAFT, { as: { foundation: tokens } });
    const at = async (key, words) => {
      if (!(await x.page.locator(`[data-fd="${key}:0"]`).count())) await x.page.evaluate(() => document.querySelectorAll('.nx-fd [data-fold][aria-expanded=false]').forEach((b) => b.click()));
      const n = (await x.sys()).cards.length;
      if (await x.page.locator(`[data-fd="${key}:0"]`).getAttribute('aria-pressed') !== 'true') await x.page.locator(`[data-fd="${key}:0"]`).click();
      await x.$(FIELD).fill(words);
      await x.$(FIELD).press('Enter');
      await x.until((k) => { const s = window.__slNext.system(); return s.cards.length > k && s.cards.every((c) => !c.live); }, n);
    };
    for (const v of ['24', '-5px', '3s', '1px 2px 3px']) await at('sizes', v);
    must(!x.s.of('design/draft/change').length && x.s.of('design/draft/ask').filter((a) => !a.checked).length === 4, 'no size', x.s.of('design/draft/change'));
    await at('sizes', '24px');
    await at('lineHeights', '1.6');
    must(same(x.s.of('design/draft/change').map((c) => c.changes[0].value), ['24px', '1.6']), 'set', x.s.of('design/draft/change'));
  });

  await step('a colleague\'s change that this tab had not read has its own words, not "Made before answers were kept."', async () => {
    const x = await up(DRAFT);
    x.s.change('ds_made01', 'Ana asked for this', ':root { --brand: rgb(1, 2, 3); }', { say: 'A bluer black.', by: 'Ana' });
    await x.ask('Greener, green');
    await x.until(() => { const s = window.__slNext.system(); return s.cards.length === 2 && s.cards.every((c) => !c.live); });
    await x.$('.nx-sys').first().click();
    await x.until(() => /A bluer black\./.test(document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-sys.open')?.innerText || ''));
    must(!/Made before/.test(await x.$('.nx-panel').innerText()), 'hers', await x.$('.nx-panel').innerText());
  });

  await step('pages that were not read are not told as not drawn: no count, no roll-out', async () => {
    const x = await up(null, { as: { 'design/draft/pages': { status: 503, json: { error: 'Not now.' } } } });
    x.s.page('ds_made01', GOODS, { status: 'approved' });
    await x.go();
    await x.says('could not be read');
    await x.rows();
    const words = await x.card();
    must(!/Not drawn yet|\d of \d in this design|Roll out/.test(words) && (words.match(/Not read yet/g) || []).length === 3, 'not read', words);
    // the same while they are on their way
    let go;
    x.s.as['design/draft/pages'] = async () => { await new Promise((ok) => { go = ok; }); return null; };
    await x.visit(DRAFT);
    await x.read();
    await x.panel();
    must(!/Not drawn yet|\d of \d in this design|Roll out|could not be read/.test(await x.card()), 'on their way', await x.card());
    for (let i = 0; i < 100 && !go; i += 1) await x.page.waitForTimeout(25);
    go();
    await x.rolls(['Home none', 'Goods approved', 'Help none']);
  });

  await step('approved between the save and its record: said not to be in it, also after a load; with none approved the save says what it holds', async () => {
    const x = await up();
    x.s.page('ds_made01', HOME, { status: 'approved' });
    x.s.page('ds_made01', GOODS);
    await x.go();
    x.s.as['pages/design'] = (b, s) => { s.pages.ds_made01.find((m) => m.path === GOODS).status = 'approved'; return s.answer('pages/design', b); };
    await x.press('Save for the developers');
    await x.until(() => window.__slNext.system().saved === 1);
    must(same(x.s.of('design/draft/pushed')[0].examples, [HOME]), 'named', x.s.of('design/draft/pushed'));
    await x.go();
    must(/1 page approved since is not in it\./.test(await x.card()) && /Save for the developers/.test(await x.card()) && !/No page is approved/.test(await x.card()), 'said', await x.card());
    for (const m of x.s.pages.ds_made01) m.status = 'draft';
    await x.go();
    await x.ask('Deeper');
    await x.until(() => window.__slNext.system().version === 2 && !window.__slNext.system().cards[0].live);
    await x.press('Save for the developers');
    await x.until(() => window.__slNext.system().saved === 2);
    must(/No page is approved yet: the developers get the design system alone\./.test(await x.card()), 'alone', await x.card());
  });

  await step('a page drawn again by somebody since it was seen is not approved unseen', async () => {
    const x = await up();
    x.s.page('ds_made01', GOODS);
    await x.go();
    await x.drawn();
    await x.pick(GOODS);
    x.s.page('ds_made01', GOODS, { html: '<main><div><h1>Another one</h1></div></main>' });
    await x.page.locator('.sl-bd-tools [data-t="approve"]').click();
    await x.$('.nx-hint').waitFor();
    must(/Not approved: The page was drawn again since\. Look, then press again\./.test(await x.$('.nx-hint').innerText()) && (await x.roll())[1] === 'Goods draft', 'not unseen', await x.$('.nx-hint').innerText());
    await x.until(() => [...document.querySelectorAll('.sl-sys-mpage iframe')].some((f) => f.contentDocument?.body?.innerText.includes('Another one')));
    await x.pick(GOODS);
    await x.page.locator('.sl-bd-tools [data-t="approve"]').click();
    await x.rolls(['Home none', 'Goods approved', 'Help none']);
  });

  await step('a page type whose example ends in a slash: its index is read', async () => {
    const x = await up(null, { as: { site: { ...WITH.site, pageTypes: [{ ...TYPES[0], example: '/harbour/en/' }] }, 'design/draft/board': (b, s) => { const a = s.answer('design/draft/board', b); return { json: { ...a.json, pageTypes: [{ ...TYPES[0], example: '/harbour/en/' }] } }; } } });
    const read = [];
    x.page.on('request', (r) => { if (/plain\.html/.test(r.url())) read.push(new URL(r.url()).pathname); });
    await x.ctx.route('**/harbour/en/**', (r) => r.fulfill({ contentType: 'text/html', body: '<div><h1>English</h1></div>' }));
    await x.go();
    await x.press('Roll out to 1 page type');
    await x.until(() => window.__slNext.system().roll[0].state === 'draft');
    must(read.includes('/harbour/en/index.plain.html') && !read.includes('/harbour/en.plain.html'), 'its index', read);
  });

  await step('what waits is not begun once the board is left; back there, it waits for a press', async () => {
    const x = await up(DRAFT);
    const g = hold(x);
    await x.press('Roll out to');
    await come(x, g.at, 2);
    await x.$(FIELD).evaluate((e) => e.blur());
    await x.page.keyboard.press('b');
    await x.is('board');
    g.let(HOME);
    g.let(GOODS);
    await x.page.waitForTimeout(400);
    must(g.at.length === 2, 'not begun', g.at);
    await x.page.evaluate(() => history.back());
    await x.is('site');
    await x.read();
    await x.panel();
    await x.rolls(['Home draft', 'Goods draft', 'Help waiting']);
    must(g.at.length === 2, 'nor by coming back', g.at);
    await x.press('Go on');
    await come(x, g.at, 3);
    g.let(HELP);
    await x.rolls(['Home draft', 'Goods draft', 'Help draft']);
  });
};
