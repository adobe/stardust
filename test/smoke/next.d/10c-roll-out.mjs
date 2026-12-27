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
// Step 10: a design is taken to the page types, two pages at a time, never over what was approved; and it is saved for the developers, which is
// said only when the server keeps it.
import { DESIGN, FIELD, HOME, must, same, siteKit } from '../next-site.mjs';

const SITE = `${HOME}?sl-system`;
const DRAFT = `${SITE}=ds_made01`;
const WITH = { site: { design: { ...DESIGN, state: 'read', name: 'Harbour', tokens: 1 } } };
const GOODS = '/harbour/goods/rope';
const HELP = '/harbour/help/returns';
const CARD = '.nx-site';

export default async (h) => {
  const { step, up: open } = siteKit(h);
  const up = async (where, { as = {}, ...more } = {}) => {
    const x = await open(null, { as: { ...WITH, ...as }, drafts: ['Calmer'], ...more });
    await x.ctx.route('**/api/ask/route', (r) => r.fulfill({ status: 404, json: { error: 'none' } }));
    x.sys = () => x.page.evaluate(() => window.__slNext.system());
    x.roll = async () => (await x.sys()).roll.map((r) => `${r.type || 'other'} ${r.state}`);
    x.rolls = (want) => x.until((w) => JSON.stringify(window.__slNext.system().roll.map((r) => `${r.type || 'other'} ${r.state}`)) === JSON.stringify(w), want);
    x.card = async () => (await x.$(CARD).innerText()).replace(/\s+/g, ' ').trim();
    x.press = (words) => x.page.locator(`#stardust-host ${CARD} button`, { hasText: words }).first().click();
    x.row = (path) => x.page.locator(`#stardust-host .nx-rows [data-path="${path}"]`);
    x.panel = async () => { if (!(await x.page.evaluate(() => window.__slNext.panel().open))) await x.page.locator('#stardust-host .nx-bar [data-n=changes]').click(); await x.$(CARD).waitFor(); };
    x.drew = () => x.s.of('design/draft/migrate').map((b) => b.path);
    x.go = async (at = DRAFT) => { await x.visit(at); await x.read(); await x.until(() => window.__slNext.system().read === 'read'); await x.panel(); };
    if (where) await x.go(where);
    return x;
  };
  // an answer held until it is let go, one gate for each path
  const hold = (x) => { const gates = {}; const at = []; x.s.as['design/draft/migrate'] = async (b, s) => { at.push(b.path); await new Promise((ok) => { gates[b.path] = ok; }); return s.answer('design/draft/migrate', b); }; return { at, let: (path) => gates[path]() }; };
  const come = async (x, l, n) => { for (let i = 0; i < 200 && l.length < n; i += 1) await x.page.waitForTimeout(25); };

  await step('rolled out: only what is not drawn yet is counted, two at a time, each row says how it stands; drawn under its type, nothing loaded', async () => {
    const x = await up(DRAFT);
    await x.page.evaluate(() => { window.t_same = 1; });
    must(same(await x.roll(), ['Home none', 'Goods none', 'Help none']) && /Roll out to 3 page types/.test(await x.card()), 'before', [await x.roll(), await x.card()]);
    await x.page.evaluate(() => { const b = document.querySelector('#stardust-host').shadowRoot.querySelector('[data-s="roll"]'); b.click(); b.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true })); });
    await x.page.waitForTimeout(150);
    must(!x.drew().length, 'not by a script', x.drew());
    const g = hold(x);
    await x.press('Roll out to');
    await come(x, g.at, 2);
    await x.page.waitForTimeout(150);
    must(same(g.at, [HOME, GOODS]) && same(await x.roll(), ['Home drawing', 'Goods drawing', 'Help waiting']), 'two', [g.at, await x.roll()]);
    must(/Redrawing Home and Goods, 0 of 3 done…/.test(await x.card()) && !/Roll out to/.test(await x.card()), 'said', await x.card());
    await h.shot('going', x.page);
    g.let(GOODS);
    await come(x, g.at, 3);
    must(g.at[2] === HELP && /1 of 3 done/.test(await x.card()), 'the next', [g.at, await x.card()]);
    g.let(HOME);
    g.let(HELP);
    await x.rolls(['Home draft', 'Goods draft', 'Help draft']);
    must(/Rolled out to the 3 page types · 3 to review/.test(await x.card()) && (await x.where()).state === 'Draft of the system · no change yet · 3 page types redrawn' && !/Roll out to \d/.test(await x.card()), 'after', [await x.card(), await x.where()]);
    await x.until(() => window.__slSystem.state.nodes.filter((n) => n.kind === 'mpage').length === 3);
    await x.until((p) => [...document.querySelectorAll('.sl-sys-mpage iframe')].some((f) => f.contentDocument?.body?.innerText.includes(`${p} in the design`)), GOODS);
    must(await x.page.evaluate(() => window.t_same) === 1, 'no load', null);
    await h.shot('rolled', x.page);
    await x.go();
    must(same(await x.roll(), ['Home draft', 'Goods draft', 'Help draft']) && x.drew().length === 3, 'after a load', await x.roll());
  });

  await step('approved is left alone, though it was drawn for an earlier version, also when it was approved meanwhile; drawn again only when asked twice', async () => {
    const x = await up();
    x.s.page('ds_made01', GOODS, { status: 'approved' });
    x.s.page('ds_made01', HOME);
    x.s.change('ds_made01', 'Deeper', ':root { --brand: rgb(200, 16, 46); }');
    await x.go();
    must(same(await x.roll(), ['Home old', 'Goods approved', 'Help none']) && /Roll out to 2 page types/.test(await x.card()), 'counted', [await x.roll(), await x.card()]);
    // somebody approves Home before it is drawn
    x.s.pages.ds_made01.find((m) => m.path === HOME).status = 'approved';
    await x.press('Roll out to');
    await x.rolls(['Home approved', 'Goods approved', 'Help draft']);
    must(same(x.drew(), [HELP]) && /Approved · drawn for version 1/.test(await x.row(GOODS).innerText()), 'drawn', [x.drew(), await x.row(GOODS).innerText()]);
    await x.row(GOODS).locator('button', { hasText: 'Draw it again' }).click();
    must(/Drawn again, its approval goes\./.test(await x.row(GOODS).innerText()) && x.drew().length === 1, 'asked', await x.row(GOODS).innerText());
    await h.shot('approval', x.page);
    await x.row(GOODS).locator('button', { hasText: 'Keep it' }).click();
    must(!/approval goes/.test(await x.card()), 'kept', await x.card());
    // its type's frame has the same act, and the same question
    await x.page.evaluate((p) => window.__slBoard.select(`ptype:${p}`), GOODS);
    must(await x.page.locator('.sl-bd-tools [data-t="migrate"]').getAttribute('aria-label') === 'Redraw its page in this design', 'the tool', await x.page.locator('.sl-bd-tools [data-t="migrate"]').evaluate((b) => b.outerHTML));
    await x.page.locator('.sl-bd-tools [data-t="migrate"]').click();
    await x.row(GOODS).locator('button', { hasText: 'Draw it again' }).click();
    await x.rolls(['Home approved', 'Goods draft', 'Help draft']);
    must(same(x.drew(), [HELP, GOODS]), 'once', x.drew());
    // one that did not come is still approved: a roll-out leaves it, and trying again asks again
    x.s.as['design/draft/migrate'] = { status: 502, json: { error: 'Too long.' } };
    await x.row(HOME).locator('button', { hasText: 'Draw it again' }).click();
    await x.row(HOME).locator('button', { hasText: 'Draw it again' }).click();
    await x.rolls(['Home failed', 'Goods draft', 'Help draft']);
    must(!/Roll out to/.test(await x.card()), 'it is not offered', await x.card());
    await x.row(HOME).locator('button', { hasText: 'Try again' }).click();
    must(/Drawn again, its approval goes\./.test(await x.row(HOME).innerText()) && x.drew().length === 3, 'asked again', await x.row(HOME).innerText());
    // no answer came to one that was there already: it is looked for, and what was there is not taken for it
    x.s.as['design/draft/migrate'] = { status: 504, contentType: 'text/html', body: '<h1>Gateway</h1>' };
    await x.row(HOME).locator('button', { hasText: 'Draw it again' }).click();
    await x.until(() => window.__slNext.system().roll[0].state === 'failed');
    await x.row(HOME).locator('button', { hasText: 'Look again' }).click();
    await x.until(() => /It is not there yet\./.test(document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-site').innerText));
  });

  await step('one that failed says why and is tried again by a press; the pages that could not be read are not drawn over; a load in the middle begins nothing again', async () => {
    const x = await up(null, { as: { 'design/draft/pages': { status: 503, json: { error: 'Not now.' } } } });
    await x.go();
    must(/Which pages are drawn in this design could not be read\. Read again/.test(await x.card()) && !/Roll out to/.test(await x.card()), 'not read', await x.card());
    delete x.s.as['design/draft/pages'];
    await x.press('Read again');
    await x.until(() => /Roll out to 3/.test(document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-site').innerText));
    x.s.as['design/draft/migrate'] = (b, s) => (b.path === HOME ? { status: 502, json: { error: 'Stardust could not migrate the page: too long.' } } : s.answer('design/draft/migrate', b));
    await x.press('Roll out to');
    await x.rolls(['Home failed', 'Goods draft', 'Help draft']);
    must(/Not drawn: Stardust could not migrate the page: too long\. Try again/.test((await x.row(HOME).innerText()).replace(/\s+/g, ' ')), 'why', await x.row(HOME).innerText());
    const g = hold(x);
    await x.row(HOME).locator('button').click();
    await come(x, g.at, 1);
    // a load meanwhile: nobody knows what came of it, and it is not begun again
    await x.go();
    must(same(await x.roll(), ['Home failed', 'Goods draft', 'Help draft']) && !/Roll out to/.test(await x.card()), 'not begun again', [await x.roll(), await x.card()]);
    if (!(await x.row(HOME).count())) await x.press('Page types:');
    must(/It may still be drawn\. Look again/.test((await x.row(HOME).innerText()).replace(/\s+/g, ' ')) && x.drew().filter((p) => p === HOME).length === 2, 'what is known', await x.row(HOME).innerText());
    x.s.page('ds_made01', HOME);
    await x.row(HOME).locator('button', { hasText: 'Look again' }).click();
    await x.rolls(['Home draft', 'Goods draft', 'Help draft']);
  });

  await step('the rest of a roll-out is stopped by a press: what is being drawn is finished, nothing else begins', async () => {
    const x = await up(DRAFT);
    const k = hold(x);
    await x.press('Roll out to');
    await come(x, k.at, 2);
    await x.press('Stop after these');
    k.let(HOME);
    k.let(GOODS);
    await x.rolls(['Home draft', 'Goods draft', 'Help none']);
    must(k.at.length === 2, 'the rest is not begun', k.at);
  });

  await step('the page that is open is one more row, and one from the navigator is shown in the design from there; its address, when it is gone, says so', async () => {
    const list = [HOME, GOODS, '/harbour/goods/lamps', HELP].map((path) => ({ path, title: path, read: true }));
    const x = await up(null, { as: { 'site/pages': { json: { pages: list, total: 4, known: 4, read: 4, from: 'index', complete: true, whole: true, mapped: true } } } });
    await x.go('/harbour/goods/lamps?sl-system=ds_made01');
    must(same(await x.roll(), ['Home none', 'Goods none', 'Help none', 'other none']) && /Roll out to 3 page types/.test(await x.card()), 'a row', await x.roll());
    await x.press('Page types:');
    const lamps = x.row('/harbour/goods/lamps');
    must(/Also this page/.test(await lamps.innerText()), 'its name', await lamps.innerText());
    await lamps.locator('button', { hasText: 'Draw it' }).click();
    await x.rolls(['Home none', 'Goods none', 'Help none', 'other draft']);
    await x.nav();
    await x.page.locator('.nx-nav .nx-nf input').fill(HELP.split('/').at(-1)); // (a page is found by typing)
    await x.page.locator(`.nx-nav [data-n="draw"][data-i="${HELP}"]`).click();
    await x.until(() => window.__slNext.system().roll.filter((r) => r.state === 'draft').length === 2 && !window.__slNext.system().roll.some((r) => /drawing|waiting/.test(r.state)));
    await h.shot('navigator', x.page);
    must(same(x.drew(), ['/harbour/goods/lamps', HELP]) && (await x.where()).view === 'site', 'from the navigator, in place', [x.drew(), await x.where()]);
    await x.visit(`${HOME}?sl-mig=ds_made01:/harbour/nowhere`);
    await x.$('.nx-gone').waitFor();
    must(/That migrated page is not there any more\. ?See the site/.test((await x.$('.nx-gone').innerText()).replace(/\s+/g, ' ')), 'gone', await x.$('.nx-gone').innerText());
    // today's row of the menu is this one now
    await x.$('.nx-bar [data-n=mark]').click();
    await x.$('.menu').waitFor();
    must(!/Migrate this page/.test(await x.$('.menu').innerText()), 'the menu', await x.$('.menu').innerText());
  });

  await step('approved on its frame: the row says it, a line beside the frame, no toast; one that was refused says so', async () => {
    const x = await up();
    x.s.page('ds_made01', GOODS);
    await x.go();
    await x.drawn();
    await x.page.evaluate((p) => window.__slBoard.select(`mpage:${p}`), GOODS);
    x.s.as['design/draft/page/approve'] = { status: 403, json: { error: 'You cannot.' } };
    await x.page.locator('.sl-bd-tools [data-t="approve"]').click();
    await x.$('.nx-hint').waitFor();
    must(/Not approved: You cannot\./.test(await x.$('.nx-hint').innerText()) && same(await x.roll(), ['Home none', 'Goods draft', 'Help none']), 'refused', await x.$('.nx-hint').innerText());
    delete x.s.as['design/draft/page/approve'];
    await x.page.locator('.sl-bd-tools [data-t="approve"]').click();
    await x.rolls(['Home none', 'Goods approved', 'Help none']);
    must(/Approved: the developers get it as the example of Goods, once the design is saved for them/.test(await x.$('.nx-hint').innerText()) && !(await x.shadow((r) => r.querySelector('.toastwrap').innerText)).trim(), 'said', await x.$('.nx-hint').innerText());
  });

  await step('saved for the developers: of the version on the board, by a person; saved only when the server keeps it; a change since says so', async () => {
    const x = await up(DRAFT);
    await x.page.evaluate(() => { const b = document.querySelector('#stardust-host').shadowRoot.querySelector('[data-s="push"]'); b.click(); });
    await x.page.waitForTimeout(150);
    must(!x.s.of('design/draft/push/plan').length, 'not by a script', x.s.routes());
    // somebody changed it since: not saved unseen
    x.s.change('ds_made01', 'Bluer', ':root { --brand: rgb(0, 0, 200); }');
    await x.press('Save for the developers');
    await x.until(() => window.__slNext.system().version === 2);
    must(/The draft changed since\. Look, then press again\./.test(await x.card()) && x.s.of('design/draft/push/plan')[0].base === 1 && !x.s.of('pages/design').length, 'nothing is written', [await x.card(), x.s.routes()]);
    // written, and not kept here
    x.s.as['design/draft/pushed'] = { status: 503, json: { error: 'Not now.' } };
    await x.press('Save for the developers');
    await x.until(() => /no record of it/.test(document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-site').innerText));
    must(/It is written for the developers, and Stardust has no record of it: Not now\./.test(await x.card()) && !/^Saved/.test((await x.where()).state), 'not said to be saved', [await x.card(), await x.where()]);
    delete x.s.as['design/draft/pushed'];
    await x.press('Save for the developers');
    await x.until(() => window.__slNext.where().state === 'Saved · for the developers to review');
    // 11a: the branch and the pull request are behind the card's "Details".
    must(!/On sl-design-ds_made01/.test(await x.card()), 'the branch is behind "Details"', await x.card());
    await x.$('[data-det="design"]').click();
    await x.until(() => /On sl-design-ds_made01, with a pull request\./.test(document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-site').innerText));
    must(/Saved for the developers/.test(await x.card()) && /✓ Saved for the developers: Calmer/.test(await x.shadow((r) => r.querySelector('.nx-words')?.innerText || '')), 'said', [await x.card(), await x.shadow((r) => r.querySelector('.nx-words')?.innerText)]);
    await h.shot('saved', x.page);
    await x.ask('Greener, green');
    await x.until(() => window.__slNext.where().state === 'Version 2 saved · changed since');
    await x.go();
    must((await x.where()).state === 'Version 2 saved · changed since' && /Version 2 saved, changed since/.test(await x.card()) && /Save for the developers/.test(await x.card()), 'after a load', [await x.where(), await x.card()]);
  });

  await step('no access: the server\'s words under the button, nothing written; while a change is made it is not saved; the prompt, and a copy that is refused', async () => {
    const x = await up(DRAFT, { as: { 'design/draft/push/plan': { status: 403, json: { error: 'Saving needs push access to made/up.' } } } });
    await x.press('Save for the developers');
    await x.until(() => /Not saved for the developers\. Saving needs push access to made\/up\./.test(document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-site').innerText));
    must(!x.s.of('pages/design').length, 'nothing written', x.s.routes());
    let go;
    x.s.as['design/draft/ask'] = async (b, s) => { if (!b.checked) await new Promise((ok) => { go = ok; }); return s.answer('design/draft/ask', b); };
    await x.ask('Deeper');
    await x.until(() => window.__slNext.system().cards[0]?.live === 'Changing the draft…');
    const n = x.s.of('design/draft/push/plan').length;
    await x.press('Save for the developers');
    must(/A change to this design is still being made/.test(await x.card()) && x.s.of('design/draft/push/plan').length === n, 'not half', await x.card());
    go();
    await x.until(() => !window.__slNext.system().cards[0].live);
    await x.press('The prompt for the whole site');
    await x.$(`${CARD} textarea`).waitFor();
    must(await x.$(`${CARD} textarea`).inputValue() === 'Use the stardust skills. </textarea><b>x</b>', 'as text', await x.$(`${CARD} textarea`).inputValue());
    await x.page.evaluate(() => Object.defineProperty(navigator, 'clipboard', { value: { writeText: () => Promise.reject(new Error('no')) }, configurable: true }));
    await x.press('Copy the prompt');
    await x.$('.nx-hint').waitFor();
    must(/could not be copied/.test(await x.$('.nx-hint').innerText()) && await x.shadow((r) => { const t = r.querySelector('.nx-site textarea'); return t.selectionEnd - t.selectionStart; }) > 20, 'selected', await x.$('.nx-hint').innerText());
  });
};
