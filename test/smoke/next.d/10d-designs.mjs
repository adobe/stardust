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
// Step 10: designs have names and stand side by side, each the home page drawn in it; a click chooses one, in this browser alone.
import { DESIGN, HOME, must, same, siteKit } from '../next-site.mjs';

const SITE = `${HOME}?sl-system`;
const SIDE = `${SITE}&sl-root=redesign`;
const WITH = { site: { design: { ...DESIGN, state: 'read', name: 'Harbour', tokens: 1 } } };
const CARD = '.nx-site';
const GREEN = ':root { --brand: rgb(0, 128, 0); }';

export default async (h) => {
  const { step, up: open } = siteKit(h);
  const up = async (where, { as = {}, ...more } = {}) => {
    const x = await open(null, { as: { ...WITH, ...as }, drafts: ['Calmer', 'Bolder'], ...more });
    await x.ctx.route('**/api/ask/route', (r) => r.fulfill({ status: 404, json: { error: 'none' } }));
    Object.assign(x.s.drafts[1], { css: GREEN });
    x.sys = () => x.page.evaluate(() => window.__slNext.system());
    x.card = async () => (await x.$(CARD).innerText()).replace(/\s+/g, ' ').trim();
    x.press = (words) => x.page.locator(`#stardust-host ${CARD} button`, { hasText: words }).first().click();
    x.panel = async () => { if (!(await x.page.evaluate(() => window.__slNext.panel().open))) await x.page.locator('#stardust-host .nx-bar [data-n=changes]').click(); await x.$(CARD).waitFor(); };
    x.frames = () => x.page.evaluate(() => Object.fromEntries([...document.querySelectorAll('.sl-sys-design')].map((el) => { const d = el.querySelector('iframe')?.contentDocument; return [el.dataset.node, d?.body?.innerText && d.getElementById('sl-draft-css') ? getComputedStyle(d.documentElement).getPropertyValue('--brand').trim() : null]; })));
    x.side = (n) => x.until((k) => { const l = [...document.querySelectorAll('.sl-sys-design')]; return l.length === k && l.every((el) => el.querySelector('iframe[data-ready], iframe.still')); }, n);
    x.kept = () => x.page.evaluate(() => Object.entries(localStorage).find(([k]) => k.startsWith('sl:project:'))?.[1] || null);
    x.names = () => x.page.$$eval('.sl-sys-design .sl-bd-lbl', (l) => l.map((e) => e.innerText.replace(/\s+/g, ' ').trim()));
    x.tool = (t) => x.page.locator(`.sl-bd-tools [data-t="${t}"]`);
    if (where) { await x.visit(where); if (where !== HOME) await x.until(() => window.__slNext.site() && !window.__slNext.site().reading); }
    return x;
  };

  await step('side by side: the site as it is and each design, the home page drawn in its own CSS; a click chooses one, and nothing is asked of a model', async () => {
    const x = await up(SIDE);
    await x.side(3);
    let w = await x.where();
    must(w.state === '2 designs · none chosen' && same(w.crumbs.map((c) => c.name).slice(1), ['Redesign']) && w.view === 'site', 'where', w);
    must(same(await x.frames(), { 'design:site': '#b3261e', 'design:ds_made01': '#b3261e', 'design:ds_made02': 'rgb(0, 128, 0)' }), 'each its own', await x.frames());
    must(same(await x.names(), ['The site, as it is', 'Calmer version 1', 'Bolder version 1']), 'their names', await x.names());
    await h.shot('side', x.page);
    await x.page.evaluate(() => { window.t_same = 1; for (const f of document.querySelectorAll('.sl-sys-design iframe')) f._was = 1; });
    await x.page.locator('.sl-sys-design[data-node="design:ds_made02"]').click({ position: { x: 60, y: 60 } });
    await x.until(() => window.__slNext.system().draft === 'ds_made02' && window.__slNext.system().version === 1);
    w = await x.where();
    must(w.state === '2 designs · 1 chosen' && await x.kept() === 'ds_made02' && /Bolder Chosen · version 1/.test((await x.names()).join()), 'chosen', [w, await x.kept(), await x.names()]);
    must(await x.page.evaluate(() => window.t_same === 1 && [...document.querySelectorAll('.sl-sys-design iframe')].every((f) => f._was)) && (await x.frames())['design:ds_made01'] !== 'rgb(0, 128, 0)', 'nothing is loaded again', await x.frames());
    must(/sl-system=ds_made02&sl-root=redesign/.test(x.page.url()) && same((await x.sys()).designs, [{ id: 'ds_made01', name: 'Calmer', chosen: false, saved: false }, { id: 'ds_made02', name: 'Bolder', chosen: true, saved: false }]), 'the address', [x.page.url(), (await x.sys()).designs]);
    await x.until(() => document.querySelector('.sl-bd-tools [data-t="push"]')?.getAttribute('aria-disabled') === null);
    await h.shot('chosen', x.page);
    await x.page.locator('.sl-sys-design[data-node="design:site"]').click({ position: { x: 60, y: 60 } });
    await x.until(() => window.__slNext.system().draft === null);
    must((await x.where()).state === '2 designs · none chosen' && await x.kept() === null, 'the site as it is: none', [await x.where(), await x.kept()]);
    must(!x.work.some((r) => /ask|migrate|change|new|push/.test(r)), 'no work', x.work);
  });

  await step('a request there goes into the one that is chosen, and is drawn in its frame alone; it says how far it was seen', async () => {
    const x = await up(`${SITE}=ds_made01&sl-root=redesign`);
    await x.side(3);
    const before = await x.frames();
    await x.ask('A deeper red');
    await x.until(() => { const s = window.__slNext.system(); return s.version === 2 && s.cards.length === 1 && !s.cards[0].live; });
    const now = await x.frames();
    must(now['design:ds_made01'] === 'rgb(200, 16, 46)' && now['design:site'] === before['design:site'] && now['design:ds_made02'] === before['design:ds_made02'], 'its own alone', [before, now]);
    const checked = x.s.of('design/draft/ask').find((a) => a.checked);
    must(checked.checked.frames === 1 && same(checked.checked.reach, { types: ['Home'], blocks: [], notDrawn: 2 }) && (await x.sys()).cards[0].reach === 'Reaches 1 of 3 page types', 'the reach', [checked.checked.reach, await x.sys()]);
  });

  await step('come from a page with a card open and Point on: the ask there is about the site, and a click on a frame chooses its design', async () => {
    const x = await up(HOME);
    await x.page.evaluate(() => {
      const { state } = window.__stardustLive;
      state.threads.push({ id: 't_open', selector: 'h1', label: 'Heading', entries: [{ id: 'e1', author: 'you', text: 'Larger', at: new Date().toISOString() }] });
      state.open = 't_open';
      state.exp.add('t_open');
      window.Stardust.use({ name: 'next-draw', setup: (kit) => { kit.render(); return {}; } });
    });
    await x.page.keyboard.press('b');
    await x.is('board');
    if (!(await x.$('.nx-bar [data-n=point].on').count())) await x.$('.nx-bar [data-n=point]').click();
    await x.nav();
    await x.page.locator('.nx-nav [data-n="redesign"]').click();
    await x.is('site');
    await x.side(3);
    must(await x.page.evaluate(() => window.__stardustLive.state.open) === null, 'the page\'s card stays behind', await x.page.evaluate(() => window.__stardustLive.state.open));
    must(await x.page.evaluate(() => window.__stardustLive.state.select === true), 'Point is on', null);
    await x.page.locator('.sl-sys-design[data-node="design:ds_made02"]').click({ position: { x: 60, y: 60 } });
    await x.until(() => window.__slNext.system().draft === 'ds_made02');
  });

  await step('a press on a card of the chosen design opens the card, and the design stays chosen', async () => {
    const x = await up(`${SITE}=ds_made01&sl-root=redesign`);
    await x.side(3);
    for (const [i, words] of ['A deeper red', 'A deeper red again'].entries()) {
      await x.ask(words);
      await x.until((n) => { const s = window.__slNext.system(); return s.cards.length === n && s.cards.every((c) => !c.live); }, i + 1);
    }
    await x.$('[data-k="sys-open"]').first().click();
    await x.until(() => document.querySelector('#stardust-host').shadowRoot.querySelectorAll('.nx-card.nx-sys.open').length === 1);
    const s = await x.sys();
    must(s.draft === 'ds_made01' && s.cards.length === 2 && await x.kept() === 'ds_made01' && /sl-system=ds_made01&sl-root=redesign/.test(x.page.url()), 'still chosen', [s, await x.kept(), x.page.url()]);
  });

  await step('the first request with none chosen is looked at on the new design\'s own page; with that page not drawn nothing is said of it', async () => {
    const x = await up(SIDE);
    await x.side(3);
    await x.ask('A deeper red');
    await x.until(() => { const s = window.__slNext.system(); return s.draft === 'ds_made03' && s.version === 2 && s.cards.length === 1 && !s.cards[0].live; });
    let d = x.s.of('design/draft/ask').find((a) => a.checked).checked;
    must(d.frames === 1 && d.changed > 0 && same(d.reach.types, ['Home']), 'its own page', d);
    // its page does not come: no other design's page is taken for it
    await x.page.locator('.sl-sys-design[data-node="design:site"]').click({ position: { x: 60, y: 60 } });
    await x.until(() => window.__slNext.system().draft === null);
    await x.ctx.route(`**${HOME}`, (r) => (r.request().frame() === x.page.mainFrame() ? r.continue() : new Promise(() => {})));
    await x.ask('A deeper red still');
    await x.until(() => { const s = window.__slNext.system(); return s.draft === 'ds_made04' && s.version === 2 && s.cards.length === 1 && !s.cards[0].live; });
    d = x.s.of('design/draft/ask').filter((a) => a.checked).at(-1).checked;
    must(d.frames === 0 && d.changed === 0 && !d.reach.types.length, 'none drawn', d);
  });

  // the page as a frame gets it, with this in it, right after a tag
  const framed = (x, tag, what) => x.ctx.route(`**${HOME}`, async (r) => {
    if (r.request().frame() === x.page.mainFrame()) { await r.continue(); return; }
    const a = await r.fetch();
    await r.fulfill({ response: a, body: (await a.text()).replace(new RegExp(`<${tag}[^>]*>`), (m) => m + what) });
  });
  const looked = async (x, want) => {
    await x.until((n) => { const s = window.__slNext.system(); return s.version === n && s.cards.length && !s.cards.at(-1).live; }, want);
    return x.s.of('design/draft/ask').filter((a) => a.checked).at(-1).checked;
  };

  await step('a frame whose picture is only coming in is not taken for the page: half of it read, or its stylesheet still to come', async () => {
    // (a stylesheet in the body holds the reading of the page there: the frame has its first elements only)
    for (const [tag, ms] of [['body', 200], ['head', 400]]) {
      const x = await up(SIDE);
      await x.side(3);
      await x.ctx.route('**/late.css', async (r) => {
        if (!r.request().frame().url().startsWith('http')) await new Promise((ok) => { setTimeout(ok, ms); });
        await r.fulfill({ contentType: 'text/css', headers: { 'cache-control': 'no-store' }, body: 'main { color: rgb(1, 2, 3); }' }).catch(() => {});
      });
      await framed(x, tag, '<link rel="stylesheet" href="/late.css">');
      await x.ask('A deeper red');
      const d = await looked(x, 2);
      must(d.frames === 1 && d.changed > 0 && same(d.reach, { types: ['Home'], blocks: [], notDrawn: 2 }), `late in the ${tag}`, d);
      await x.ctx.close();
    }
  });

  await step('a value that comes in over a moment is read at its end', async () => {
    const x = await up(SIDE);
    await framed(x, 'head', '<style>* { transition: all 0s 3s; }</style>');
    await x.side(3);
    await x.ask('A deeper red');
    const d = await looked(x, 2);
    must(d.frames === 1 && d.changed > 0, 'at its end', d);
  });

  await step('not looked at, and said so: the page waits for a stylesheet, or by then its frame has another page, not the design\'s CSS, or a later version', async () => {
    const own = '.sl-sys-design[data-node="design:ds_made03"] iframe';
    const cases = {
      stylesheet: null,
      page: (at) => { document.querySelector(at).srcdoc = '<p>Another</p>'; },
      css: (at) => { document.querySelector(at).contentDocument.getElementById('sl-draft-css').textContent = ''; },
      version: () => { window.__slSystem.change([{ token: 'color.brand', value: 'rgb(1, 1, 1)' }], 'By another way'); },
    };
    for (const [name, meanwhile] of Object.entries(cases)) {
      const x = await up(SIDE);
      await x.side(3);
      if (!meanwhile) {
        await x.ctx.route('**/never.css', () => new Promise(() => {}));
        await framed(x, 'head', '<script>addEventListener("load", () => { const l = document.createElement("link"); l.rel = "stylesheet"; l.href = "/never.css"; document.head.append(l); });</script>');
      }
      await x.ask('A deeper red');
      if (meanwhile) {
        await x.until(() => window.__slNext.system().version === 2);
        await x.page.evaluate(meanwhile, own);
      }
      await x.until((n) => { const s = window.__slNext.system(); return s.version === n && s.cards.length && !s.cards[0].live; }, name === 'version' ? 3 : 2);
      const d = x.s.of('design/draft/ask').find((a) => a.checked).checked;
      must(d.n === 2 && d.frames === 0 && d.changed === 0 && d.reach.notDrawn === 3, name, d);
      await x.ctx.close();
    }
  });

  await step('one design with every page type: a page that is not in its frame yet is said not to have been looked at', async () => {
    const x = await up(HOME);
    await x.ctx.route('**/harbour/help/returns', () => new Promise(() => {}));
    await x.visit(`${SITE}=ds_made01`);
    await x.until(() => { const in_ = (id) => document.querySelector(`[data-node="${id}"] iframe:is([data-ready], .still)`); return in_('ptype:/harbour') && in_('ptype:/harbour/goods/rope') && [...document.querySelectorAll('.nx-src')].some((f) => /help\/returns/.test(f.src)); });
    await x.ask('A deeper red');
    const d = await looked(x, 2);
    must(d.by.length === d.frames && !d.by.some((b) => b.node === 'ptype:/harbour/help/returns') && d.by.some((b) => b.node === 'ptype:/harbour') && d.reach.notDrawn === 1, 'the one that is not in', d);
  });

  await step('in from the navigator, in place, and out by the address: one design opened with every page type, Back to the others', async () => {
    const x = await up(HOME);
    await x.page.keyboard.press('b');
    await x.is('board');
    await x.nav();
    await x.until(() => window.__slNext.nav().rows.some((r) => /Bolder/.test(JSON.stringify(r))));
    await x.page.evaluate(() => { window.t_same = 1; });
    await x.page.locator('.nx-nav [data-n="redesign"]').click();
    await x.is('site');
    await x.side(3);
    must(/sl-root=redesign/.test(x.page.url()), 'the address', x.page.url());
    await x.page.locator('.nx-nav [data-n="design"][data-i="ds_made02"]').click();
    await x.until(() => window.__slNext.system().draft === 'ds_made02' && window.__slBoard.state.sel === 'design:ds_made02');
    await x.until(() => document.querySelector('.sl-bd-tools [data-t="push"]')?.getAttribute('aria-disabled') === null);
    await x.tool('open').click();
    await x.drawn();
    const w = await x.where();
    must(same(w.crumbs.map((c) => c.name).slice(1), ['Redesign', 'Bolder']) && !/sl-root/.test(x.page.url()) && /sl-system=ds_made02/.test(x.page.url()), 'its board', [w, x.page.url()]);
    await x.page.goBack();
    await x.side(3);
    must((await x.where()).state === '2 designs · 1 chosen' && await x.page.evaluate(() => window.t_same) === 1, 'Back', await x.where());
    await x.page.locator('[data-nx-way="site"]').click();
    await x.until(() => window.__slNext.site().state === 'found' && !window.__slNext.site().reading);
    must(await x.kept() === 'ds_made02' && !/sl-root/.test(x.page.url()), 'the site as found; the choice stays', [await x.kept(), x.page.url()]);
  });

  await step('a name is changed on the card: the field keeps what is typed over a load and a refusal; the name is only text', async () => {
    const x = await up(`${SITE}=ds_made01`, { as: { 'design/draft/rename': { status: 400, json: { error: 'Name it in a few words.' } } } });
    await x.panel();
    await x.press('Rename');
    await x.page.keyboard.type('Harbour */ body{display:none} <b>red</b>');
    await x.page.keyboard.press('Enter');
    await x.until(() => /Not named: Name it in a few words\./.test(document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-site').innerText));
    const field = x.page.locator(`#stardust-host ${CARD} [data-nm]`);
    must(await field.inputValue() === 'Harbour */ body{display:none} <b>red</b>', 'kept', await field.inputValue());
    await h.shot('name', x.page);
    await x.visit(`${SITE}=ds_made01`);
    await x.read();
    await x.panel();
    must(await field.inputValue() === 'Harbour */ body{display:none} <b>red</b>', 'over a load', await field.inputValue());
    delete x.s.as['design/draft/rename'];
    await field.press('Enter');
    await x.until(() => window.__slNext.system().designs[0].name.startsWith('Harbour'));
    must((await x.where()).crumbs.at(-1).name === (await x.sys()).designs[0].name && await x.page.evaluate(() => getComputedStyle(document.body).display !== 'none' && !document.querySelector('.sl-bd-lbl b, .nx-crumbs b b')) && !(await field.count()), 'only text', await x.where());
  });

  await step('another made from this one: a copy with the next number, chosen, beside it; one that did not come says so; removed by a second press', async () => {
    const x = await up(`${SITE}=ds_made02`);
    await x.panel();
    x.s.as['design/draft/new'] = { status: 503, json: { error: 'Not now.' } };
    await x.press('Make another from this');
    await x.until(() => /No other was made: Not now\./.test(document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-site').innerText));
    delete x.s.as['design/draft/new'];
    await x.page.evaluate(() => document.querySelector('#stardust-host').shadowRoot.querySelector('[data-s="another"]').click());
    await x.page.waitForTimeout(150);
    must(x.s.of('design/draft/new').length === 1, 'not by a script', x.s.of('design/draft/new'));
    await x.press('Make another from this');
    await x.side(4);
    await x.until(() => window.__slNext.system().draft === 'ds_made03' && window.__slBoard.state.sel === 'design:ds_made03');
    must(same(x.s.of('design/draft/new').at(-1).from, 'ds_made02') && x.s.drafts[2].name === 'Bolder 2' && (await x.where()).state === '3 designs · 1 chosen', 'beside it', [x.s.drafts.map((d) => d.name), await x.where()]);
    await x.tool('del').click();
    await x.page.waitForTimeout(150);
    must(!x.s.of('design/draft/remove').length && /Press again/.test(await x.tool('del').getAttribute('aria-label')), 'asked', await x.tool('del').getAttribute('aria-label'));
    await x.tool('del').click();
    await x.side(3);
    must(same(x.s.drafts.map((d) => d.id), ['ds_made01', 'ds_made02']) && (await x.where()).state === '2 designs · none chosen' && await x.kept() === null, 'gone', [x.s.drafts.map((d) => d.id), await x.where(), await x.kept()]);
  });

  await step('one that could not be read is not drawn as the site with its name; it is read again when it is chosen', async () => {
    const x = await up(null, { as: { 'design/draft': (b, s) => (b.id === 'ds_made02' ? { status: 503, json: { error: 'Not now.' } } : s.answer('design/draft', b)) } });
    await x.visit(SIDE);
    await x.until(() => [...document.querySelectorAll('.sl-sys-design .sl-bd-lbl')].some((e) => /Bolder\s*could not be read/.test(e.innerText)) && document.querySelectorAll('.sl-sys-design iframe').length === 2);
    must(!(await x.page.locator('[data-node="design:ds_made02"] iframe').count()), 'not drawn', await x.names());
    let go;
    const held = new Promise((ok) => { go = ok; });
    x.s.as['design/draft/board'] = async (b, s) => { await held; return s.answer('design/draft/board', b); };
    await x.page.evaluate(() => window.__slBoard.select('design:ds_made02'));
    await x.tool('push').waitFor();
    must(await x.tool('push').getAttribute('aria-disabled') === 'true' && /being read/.test(await x.tool('push').getAttribute('aria-label')), 'its tools wait for it', await x.tool('push').evaluate((e) => e.outerHTML));
    go();
    await x.side(3);
    must((await x.frames())['design:ds_made02'] === 'rgb(0, 128, 0)', 'read again', await x.frames());
  });
};
