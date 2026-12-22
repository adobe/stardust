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
// The first-time card (docs/NEXT.md, "the first-time card"): one card in place of the first-run tour and of the first-use line. An
// automated browser never gets it by itself, so each step starts it as a start would once its wait is over
// (window.__slNext.first.show(): a promise of whether it came). Every step works in a browser context of its own (its own
// localStorage, where the card's mark and the person's name are kept), on the servers the smoke shares.
const WORDS = {
  title: 'Stardust is on this page',
  says: 'It changes the page as you ask and keeps every change as a draft until you save it.',
  rows: [
    'Say what you want in your own words, above the toolbar',
    'Or point at a part and say it there, or move it by hand',
    'Or look first at how the page is used',
  ],
  foot: 'It has read this page and the site’s styles.',
  hi: (n) => `Hi ${n}. Comments and changes on this page will carry your name.`,
};

export default async function firstTime({ browser, step, problems, before, watch, open, API, API_OFF, T }) {
  // a context of its own: the switch on (or `ui: null`, as everyone has it today), the person's name (or none), and an add-on that
  // keeps the kit, for a card that comes to the toolbar by itself
  const made = [];
  const context = async ({ api = API, ui = 'next', name = 'Sam' } = {}) => {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    made.push(ctx);
    await before(ctx, ui ? { __SL_API: api, __SL_UI: ui } : { __SL_API: api }, name);
    await ctx.addInitScript(() => {
      (window.__slAddons = window.__slAddons || []).push({ name: 'smoke-first', setup: (kit) => { window.__firstKit = kit; return {}; } });
    });
    const page = await ctx.newPage();
    watch(page, api, problems);
    return page;
  };
  const $in = (p) => (q) => p.locator(`#stardust-host ${q}`);
  const on = (p) => p.evaluate(() => window.__slNext.first.on);
  const show = (p) => p.evaluate(() => window.__slNext.first.show());
  const mark = (p) => p.evaluate(() => localStorage.getItem('sl:first'));
  const gone = async (p, what) => {
    await $in(p)('.nx-first').waitFor({ state: 'detached', timeout: T(5) }).catch(() => { throw new Error(`${what}: the card stayed`); });
    if (await on(p)) throw new Error(`${what}: the card is gone and first.on is still true`);
  };
  // the page again, as a first start: not seen, nothing open, the cursor nowhere
  const again = async (p, address = `${API}/demo`) => {
    await p.goto(address);
    await p.evaluate(() => localStorage.removeItem('sl:first'));
    await open(p, address);
  };
  const came = async (p, what) => {
    if (!(await show(p))) throw new Error(`${what}: the card did not come`);
    await $in(p)('.nx-first').waitFor({ timeout: T(5) });
    // (it comes with a short rise: read once it stands)
    await p.waitForFunction(() => document.getElementById('stardust-host').shadowRoot.querySelector('.nx-first')?.getAnimations().every((x) => x.playState !== 'running'), null, { timeout: T(5) });
  };
  const rect = (el) => { const r = el.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height, b: r.bottom, c: r.left + r.width / 2 }; };
  const near = (a, b, by = 1.5) => Math.abs(a - b) <= by;
  // the toolbar that is drawn: the new one once its piece has landed, today's until then
  const toolbar = async (p) => {
    const nx = $in(p)('.nx-bar');
    const bar = (await nx.count()) && (await nx.first().isVisible()) ? nx.first() : $in(p)('.bar').first();
    return bar.evaluate(rect);
  };

  try {
    await step('the card: once, above the ask, gone and marked at Start', async () => {
      const p = await context();
      const $ = $in(p);
      await again(p);
      const hook = await p.evaluate(() => { const f = window.__slNext?.first; return f ? [typeof f.on, typeof f.show, typeof f.away].join() : 'none'; });
      if (hook !== 'boolean,function,function') throw new Error(`window.__slNext.first is ${hook}`);
      // an automated browser never gets it by itself: the wait of a start (1.4 s) goes by and nothing comes
      await p.waitForTimeout(1900);
      if ((await on(p)) || (await $('.nx-first').count())) throw new Error('the card came by itself in an automated browser');
      await came(p, 'a first start');
      // its words, in order; an icon before each row; no field for a name that is known
      const read = await $('.nx-first').evaluate((el) => {
        const text = (q) => (el.querySelector(q)?.textContent || '').replace(/\s+/g, ' ').trim();
        return { role: el.getAttribute('role'), title: text('.nx-first-t'), says: text('p'), rows: [...el.querySelectorAll('li')].map((li) => li.textContent.replace(/\s+/g, ' ').trim()),
          icons: el.querySelectorAll('li > .nx-first-ic > svg').length, foot: text('.nx-first-foot span'), button: text('.nx-first-foot button'), fields: el.querySelectorAll('input, textarea, select').length };
      });
      const want = { role: 'dialog', title: WORDS.title, says: WORDS.says, rows: WORDS.rows, icons: 3, foot: WORDS.foot, button: 'Start', fields: 0 };
      if (JSON.stringify(read) !== JSON.stringify(want)) throw new Error(`the card reads ${JSON.stringify(read)}`);
      // 460 px wide, 12 px above the ask that stands above the toolbar, centred on it; the ask is still the one ask
      const a = await p.evaluate(() => window.__slNext.ask());
      const card = await $('.nx-first').evaluate(rect);
      const ask = await $('.nx-ask').first().evaluate(rect);
      const bar = await toolbar(p);
      if (a.at !== 'bar' || a.n !== 1) throw new Error(`under the card the ask is ${JSON.stringify({ at: a.at, n: a.n })}`);
      if (!near(card.w, 460) || !near(card.b + 12, ask.y) || !near(card.c, ask.c) || !near(card.c, bar.c) || card.y < 8) throw new Error(`the card's place: ${JSON.stringify({ card, ask, bar })}`);
      // it is one: asked for again while it shows, nothing comes
      if ((await show(p)) || (await $('.nx-first').count()) !== 1) throw new Error('a second card came while the first was shown');
      // a press on the card keeps it
      await $('.nx-first-t').click();
      await p.waitForTimeout(300);
      if (!(await on(p))) throw new Error('a press on the card took it away');
      // Start: gone, marked seen for the site (no extension here), Stardust still open
      await $('.nx-first-go').click();
      await gone(p, 'Start');
      if ((await mark(p)) !== '1') throw new Error(`after Start localStorage sl:first is ${await mark(p)}`);
      if (!(await p.evaluate(() => window.__stardustLive.state.visible))) throw new Error('Start closed Stardust');
      // not shown again, on the page loaded again
      await open(p, `${API}/demo`);
      if ((await show(p)) || (await $('.nx-first').count())) throw new Error('the card came again after it was seen');
    });

    await step('the tour never starts with the switch on, and its row is not in the menu', async () => {
      const p = await context();
      const $ = $in(p);
      // a first visit on a page with no comment (an address of its own, which no other step comments on): pointing is on as today,
      // and the first-use line is not drawn. Read before anything is pressed: a press takes that line away
      await again(p, `${API}/demo?first-time`);
      const s = await p.evaluate(() => ({ threads: window.__stardustLive.state.threads.length, select: window.__stardustLive.state.select, seen: localStorage.getItem('sl:seen') }));
      if (s.threads || s.seen) throw new Error(`this check needs a first visit on a page with no comment: ${JSON.stringify(s)}`);
      if (!s.select || (await $('.first, .bar.named').count())) throw new Error(`a first visit: pointing is ${s.select ? 'on' : 'off'}, the first-use line is drawn ${await $('.first, .bar.named').count()} times`);
      const tour = await p.evaluate(() => { window.__slTour.start(); return window.__slTour.state.on; });
      await p.waitForTimeout(300);
      if (tour || (await $('.tour').count())) throw new Error('window.__slTour.start() started the tour');
      // today's menu, while it is still the one that opens: no row for the tour is drawn
      if (await $('.bar .more').isVisible()) {
        await $('.bar .more').click();
        await $('.menu [data-a="theme"]').waitFor({ timeout: T(5) });
        if (await $('.menu [data-a="tour"]').filter({ visible: true }).count()) throw new Error('"Take the tour" is drawn in the menu');
        await p.keyboard.press('Escape');
        await $('.menu').waitFor({ state: 'detached', timeout: T(5) });
      }
    });

    await step('it goes at the first thing the person does, and is marked; taken away by a card on the toolbar it is not', async () => {
      const p = await context();
      const $ = $in(p);
      const went = async (what) => {
        await gone(p, what);
        if ((await mark(p)) !== '1') throw new Error(`${what}: the card went and was not marked seen`);
      };
      // Escape closes the card and nothing else
      await again(p);
      await came(p, 'before Escape');
      await p.keyboard.press('Escape');
      await went('Escape');
      if (!(await p.evaluate(() => window.__stardustLive.state.visible))) throw new Error('Escape closed Stardust with the card');
      // a press on the page
      await again(p);
      await came(p, 'before a press on the page');
      await p.mouse.move(14, 450);
      await p.mouse.down();
      await went('a press on the page');
      await p.mouse.up();
      // a press on the toolbar (its first place, the mark)
      await again(p);
      await came(p, 'before a press on the toolbar');
      const bar = await toolbar(p);
      await p.mouse.move(bar.x + 20, bar.y + bar.h / 2);
      await p.mouse.down();
      await went('a press on the toolbar');
      await p.mouse.up();
      // a single key of Stardust's: the card goes, and the key did what it does (V switched pointing)
      await again(p);
      const pointing = () => p.evaluate(() => window.__stardustLive.state.select);
      const was = await pointing();
      await came(p, 'before a single key');
      await p.mouse.move(720, 40);
      await p.keyboard.press('v');
      await went('the key V');
      if ((await pointing()) === was) throw new Error('V took the card away and did not switch pointing');
      // a key in the ask: the cursor going there leaves the card, the first letter takes it away and is typed
      await again(p);
      await came(p, 'before a key in the ask');
      await p.keyboard.press('ControlOrMeta+k');
      await p.waitForFunction(() => !!document.getElementById('stardust-host').shadowRoot.activeElement?.closest('.nx-ask'), null, { timeout: T(5) }).catch(() => { throw new Error('the cursor did not go to the ask'); });
      if (!(await on(p))) throw new Error('the cursor going to the ask took the card away');
      await p.keyboard.type('a');
      await went('a key in the ask');
      const typed = await p.evaluate(() => window.__slNext.ask().text);
      if (typed !== 'a') throw new Error(`the letter that took the card away was not typed in the ask: ${JSON.stringify(typed)}`);

      // taken away by what is not the person's doing: not marked, and it comes at the next start
      await again(p);
      await came(p, 'before a card comes to the toolbar');
      await p.evaluate(() => window.__firstKit.startCard('<p>A card that came by itself.</p>'));
      await gone(p, 'a card coming to the toolbar');
      if (await mark(p)) throw new Error('a card coming to the toolbar marked the first-time card seen');
      // while a card is docked on the toolbar it does not come; once that card is gone it does
      if (await show(p)) throw new Error('the card came while another card was docked on the toolbar');
      await p.evaluate(() => window.__firstKit.startCard(''));
      await came(p, 'once the toolbar is free again');
      await p.evaluate(() => window.__slNext.first.away());
      await gone(p, 'first.away()');
      if (await mark(p)) throw new Error('first.away() marked the card seen');
    });

    await step('the keyboard: Tab reaches Start; Enter on a button of Stardust takes the card away before its menu opens', async () => {
      const p = await context();
      const $ = $in(p);
      const focus = () => p.evaluate(() => { const a = document.getElementById('stardust-host').shadowRoot.activeElement; return a ? `${a.localName}.${a.className}` : ''; });
      // from the ask, Tab goes on through Stardust's controls to Start, and the card stays all the way
      await again(p);
      await came(p, 'before Tab');
      await p.keyboard.press('ControlOrMeta+k');
      await p.waitForFunction(() => !!document.getElementById('stardust-host').shadowRoot.activeElement?.closest('.nx-ask'), null, { timeout: T(5) }).catch(() => { throw new Error('the cursor did not go to the ask'); });
      const stops = [];
      for (let i = 0; i < 40 && !/nx-first-go/.test(stops.at(-1) || ''); i += 1) {
        await p.keyboard.press('Tab');
        stops.push(await focus());
        if (!(await on(p))) throw new Error(`Tab took the card away at stop ${i + 1}: ${JSON.stringify(stops)}`);
      }
      if (!/nx-first-go/.test(stops.at(-1) || '')) throw new Error(`Tab did not reach Start: ${JSON.stringify(stops)}`);
      await p.keyboard.press('Enter');
      await gone(p, 'Enter on Start');
      if ((await mark(p)) !== '1') throw new Error('Enter on Start: the card went and was not marked seen');
      // Enter on a button of the toolbar: the card goes, marked, and what the button opens is not under a card
      await again(p);
      await came(p, 'before Enter on a button of the toolbar');
      const nx = (await $('.nx-bar').count()) && (await $('.nx-bar').first().isVisible());
      await $(nx ? '.nx-bar button' : '.bar .more').first().focus();
      if (!(await on(p))) throw new Error('the focus on a button of the toolbar took the card away');
      await p.keyboard.press('Enter');
      await gone(p, 'Enter on a button of the toolbar');
      if ((await mark(p)) !== '1') throw new Error('Enter on a button of the toolbar: the card went and was not marked seen');
      if (!nx) await $('.menu [data-a="theme"]').waitFor({ timeout: T(5) }).catch(() => { throw new Error("Enter on the menu's button did not open the menu"); });
      // one Escape then closes that menu, and Stardust stays
      if (await $('.menu').count()) {
        await p.keyboard.press('Escape');
        await $('.menu').waitFor({ state: 'detached', timeout: T(5) });
        if (!(await p.evaluate(() => window.__stardustLive.state.visible))) throw new Error('the Escape that closed the menu closed Stardust');
      }
    });

    await step('a single key takes the card away whatever part takes the key: its part stands first', async () => {
      const p = await context();
      await again(p);
      if (!(await p.evaluate(() => window.__slNext.first.keysFirst))) throw new Error("the card's part is not the first of the parts on the single keys");
      // another piece's part that takes V (added from the page, as nxOn adds one): pointing stays as it was, and the card still goes
      await p.evaluate(() => { window.__slNext.seam('slKeys', (k) => (window.__firstTakes && k === 'v' ? null : undefined)); window.__firstTakes = true; });
      const pointing = () => p.evaluate(() => window.__stardustLive.state.select);
      const was = await pointing();
      await came(p, 'before V with a part that takes it');
      await p.mouse.move(720, 40);
      await p.keyboard.press('v');
      await gone(p, 'V taken by another part');
      if ((await mark(p)) !== '1' || (await pointing()) !== was) throw new Error(`V taken by another part: marked ${await mark(p)}, pointing ${await pointing()} (it was ${was})`);
      await p.evaluate(() => { window.__firstTakes = false; });
    });

    await step('a question of Stardust takes the card away, not marked, and the card does not come over one', async () => {
      const p = await context();
      const $ = $in(p);
      // (the server's question about taste, answered here: asked 2.5 s after it is called for, as after a start)
      await p.route(`${API}/api/memory/taste`, (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify({ questions: [{ key: 'smoke-first', says: 'Which of these is more yours?', options: [{ id: 'calm', title: 'Calm' }, { id: 'neither', title: 'Neither' }] }] }) }));
      await p.route(`${API}/api/memory/taste/answer`, (r) => r.fulfill({ contentType: 'application/json', body: '{}' }));
      await again(p);
      // (a question the start itself asked is answered first: this step asks its own)
      await p.waitForTimeout(2800);
      // (the card and the panel: a question of Stardust is a card of the panel. The taste question never opens the panel: it is
      // kept until the panel is open. So the panel is opened first, by its button, and the mark that press left is taken off)
      const asked = () => p.evaluate(() => window.__slNext.panel().cards.filter((c) => c.kind === 'question').length);
      const answer = async () => {
        await $('.nx-card.folded[data-kind="question"]').first().click();
        await $('.nx-card.open .nx-q-opt').last().click();
        await p.waitForFunction(() => !window.__slNext.panel().cards.some((c) => c.kind === 'question'), null, { timeout: T(5) });
      };
      await $('.bar .cmt').click();
      await $('.nx-panel.open').waitFor({ timeout: T(5) });
      await p.waitForTimeout(300);
      if (await asked()) await answer();
      await p.evaluate(() => localStorage.removeItem('sl:first'));
      await p.evaluate(() => { for (const k of Object.keys(sessionStorage)) if (k.startsWith('sl:tq:')) sessionStorage.removeItem(k); });
      await p.evaluate(() => document.getElementById('stardust-host').shadowRoot.activeElement?.blur());
      await came(p, 'before a question');
      await p.evaluate(() => { window.__slMemory.ask(); });
      await p.waitForFunction(() => window.__slNext.panel().cards.some((c) => c.kind === 'question'), null, { timeout: T(10) }).catch(() => { throw new Error('the question did not come'); });
      await gone(p, 'a question coming');
      if (await mark(p)) throw new Error('a question coming marked the first-time card seen');
      // (asked for with the cursor nowhere in Stardust, so that the question alone is what keeps it away)
      await p.evaluate(() => document.getElementById('stardust-host').shadowRoot.activeElement?.blur());
      if (await show(p)) throw new Error('the card came while a question was shown');
      // answered: the card can come again
      await answer();
      await p.evaluate(() => document.getElementById('stardust-host').shadowRoot.activeElement?.blur());
      await came(p, 'once the question is answered');
      await p.evaluate(() => window.__slNext.first.away());
      await gone(p, 'first.away()');
    });

    await step('with a card open it stands above the toolbar, and Escape closes it alone', async () => {
      const p = await context();
      const $ = $in(p);
      await again(p, `${API}/demo?first-time-card`);
      // a request on a part (the fake answers): its card stays open, and the ask is no longer above the toolbar
      if (!(await p.evaluate(() => window.__stardustLive.state.select))) await p.keyboard.press('v');
      const part = p.locator('h1').first();
      await part.hover();
      const r = await part.boundingBox();
      await p.mouse.move(r.x + r.width / 2 + 4, r.y + r.height / 2 + 2, { steps: 3 });
      await $('.xchip.ghost').waitFor({ timeout: T(10) });
      await part.click();
      await $('.nx-ask textarea').first().waitFor({ timeout: T(10) });
      await p.keyboard.type('Make it bolder');
      await p.keyboard.press('Enter');
      await p.waitForFunction(() => { const s = window.__stardustLive.state; const t = s.threads.find((x) => x.id === s.open); return !Object.keys(s.working || {}).length && !!t && t.entries.length >= 2 && window.__slNext.ask().at === 'panel'; }, null, { timeout: T(60) })
        .catch(() => { throw new Error('the request was not answered in an open card'); });
      const open0 = await p.evaluate(() => window.__stardustLive.state.open);
      // (the card does not come while the cursor is in a field of Stardust's: where the cursor stayed in the ask, it leaves first)
      await p.evaluate(() => document.getElementById('stardust-host').shadowRoot.activeElement?.blur());
      await came(p, 'with a card open');
      const card = await $('.nx-first').evaluate(rect);
      const bar = await toolbar(p);
      if (!near(card.b + 12, bar.y) || !near(card.c, bar.c)) throw new Error(`with the ask in a card, the first-time card's place: ${JSON.stringify({ card, bar })}`);
      await p.keyboard.press('Escape');
      await gone(p, 'Escape with a card open');
      const open1 = await p.evaluate(() => window.__stardustLive.state.open);
      if (!open0 || open1 !== open0) throw new Error(`Escape closed more than the first-time card: the open card was ${open0}, it is ${open1}`);
    });

    await step('never while Stardust is hidden, never over a board', async () => {
      const p = await context();
      const $ = $in(p);
      await again(p);
      // hidden: it does not come; shown and then hidden by the person: it goes, marked
      await p.evaluate(() => window.__stardustLive.toggle());
      if (await show(p)) throw new Error('the card came while Stardust was hidden');
      await p.evaluate(() => window.__stardustLive.toggle());
      await came(p, 'Stardust shown again');
      await p.evaluate(() => window.__stardustLive.toggle());
      await gone(p, 'Stardust hidden');
      if ((await mark(p)) !== '1') throw new Error('Stardust hidden by the person: the card was not marked seen');
      await p.evaluate(() => window.__stardustLive.toggle());
      if (await $('.nx-first').count()) throw new Error('the card came back when Stardust was shown again');
      // the toolbar switched off while it shows (a redesign run's split, not the person's doing): gone, not marked
      await again(p);
      await came(p, 'before the toolbar is switched off');
      await p.evaluate(() => { const L = window.__stardustLive; L.state.barOff = true; L.toggle(); L.toggle(); });
      await gone(p, 'the toolbar switched off');
      if (await mark(p)) throw new Error('the toolbar switched off marked the card seen');
      // a block's board: never
      await again(p, `${API}/blocks?sl-component=teaser`);
      await p.locator('.sl-cv-nav').waitFor({ timeout: T(15) });
      if ((await show(p)) || (await $('.nx-first').count())) throw new Error('the card came over a board');
    });

    await step('with no extension and no name the card asks the first name; boot does not wait for it', async () => {
      const p = await context({ name: '' });
      const $ = $in(p);
      const name = () => p.evaluate(() => localStorage.getItem('sl:name'));
      const toast = () => $('.toastwrap .toast').first().textContent({ timeout: T(2) }).catch(() => '');
      // (open waits for the one hook that says boot has drawn: with the switch on it comes with no name given)
      await again(p);
      if (await $('.bar form.who').isVisible()) throw new Error("today's name form is shown on the toolbar");
      await came(p, 'a first start with no name');
      const field = $('.nx-first .nx-first-name input');
      await field.waitFor({ timeout: T(5) });
      const label = (await $('.nx-first .nx-first-name span').textContent()).trim();
      if (label !== 'Your first name') throw new Error(`the field is named ${JSON.stringify(label)}`);
      await p.waitForFunction(() => document.getElementById('stardust-host').shadowRoot.activeElement?.closest('.nx-first-name'), null, { timeout: T(5) }).catch(() => { throw new Error('the cursor is not in the field'); });
      // what is typed there is the field's: the page hears no key, V does not switch pointing, the card stays
      await p.evaluate(() => { window.__firstHeard = []; document.addEventListener('keydown', (e) => window.__firstHeard.push(e.key)); });
      const was = await p.evaluate(() => window.__stardustLive.state.select);
      await p.keyboard.type('vada');
      const after = await p.evaluate(() => ({ heard: window.__firstHeard, select: window.__stardustLive.state.select }));
      if (after.heard.length || after.select !== was || !(await on(p)) || (await field.inputValue()) !== 'vada') throw new Error(`typing the name: ${JSON.stringify({ ...after, was, on: await on(p), value: await field.inputValue() })}`);
      // Enter is Start: the name is kept as today's form keeps it, with its toast
      await p.keyboard.press('Enter');
      await gone(p, 'Enter in the field');
      if ((await name()) !== 'Vada' || (await toast()) !== WORDS.hi('Vada') || (await mark(p)) !== '1') throw new Error(`a name given: ${JSON.stringify({ name: await name(), toast: await toast(), mark: await mark(p) })}`);
      // with the name known the card has no field (asked for on the same page: this context forgets the name at every load)
      await p.evaluate(() => localStorage.removeItem('sl:first'));
      await came(p, 'a start with the name known');
      if (await $('.nx-first input').count()) throw new Error('the card asks a name that is known');
      await p.evaluate(() => window.__slNext.first.away());
      await gone(p, 'first.away()');

      // Escape with a name typed: gone, marked, no name kept
      await again(p);
      await came(p, 'a second start with no name');
      await field.waitFor({ timeout: T(5) });
      await field.fill('bo');
      await p.keyboard.press('Escape');
      await gone(p, 'Escape in the field');
      if ((await name()) || (await mark(p)) !== '1') throw new Error(`Escape in the field: ${JSON.stringify({ name: await name(), mark: await mark(p) })}`);
      // Start with the field left empty: gone, marked, no name, no greeting. (Before it: the cursor is in a field of the page's
      // own when the card comes, and stays there)
      await again(p);
      await p.evaluate(() => { const i = document.createElement('input'); i.id = 'first-own'; document.body.prepend(i); i.focus(); });
      await came(p, 'a third start with no name');
      await p.waitForTimeout(300);
      const cursor = await p.evaluate(() => document.activeElement?.id || document.activeElement?.localName);
      if (cursor !== 'first-own') throw new Error(`the card took the cursor from a field of the page: it is in ${cursor}`);
      await $('.nx-first-go').click();
      await gone(p, 'Start with no name');
      if ((await name()) || (await mark(p)) !== '1' || /^Hi /.test(await toast())) throw new Error(`Start with no name: ${JSON.stringify({ name: await name(), mark: await mark(p), toast: await toast() })}`);
    });

    await step('with the switch off: the first-use line, the tour and the name form as today', async () => {
      // (the server that says nothing of the new interface: its demo page has no comment, which the first-use line needs)
      const p = await context({ api: API_OFF, ui: null });
      const $ = $in(p);
      await open(p, `${API_OFF}/demo`);
      const s = await p.evaluate(() => ({ ui: window.__stardustLive.ui, next: typeof window.__slNext, threads: window.__stardustLive.state.threads.length }));
      if (s.ui !== 'now' || s.next !== 'undefined') throw new Error(`the switch is not off: ${JSON.stringify(s)}`);
      if (s.threads) throw new Error(`this check needs a page with no comment, and ${API_OFF}/demo has ${s.threads}`);
      // the first-use line: Select on, the tools named, its one sentence
      const coach = await $('.first .coach').textContent({ timeout: T(5) }).catch(() => '');
      const names = await $('.first > b').allTextContents();
      if (coach !== 'Click any part of the page, then say what to change' || !names.includes('Select') || !(await $('.bar.named').count()) || !(await $('.bar .sel.on').count())) throw new Error(`the first-use line: ${JSON.stringify({ coach, names })}`);
      if (await $('.nx-first').count()) throw new Error('the first-time card is drawn with the switch off');
      // the tour, from the menu's row: it starts, the first-use line goes, Escape ends it and it is marked seen
      await $('.bar .more').click();
      await $('.menu [data-a="tour"]').click();
      await $('.tour .tip').waitFor({ timeout: T(5) });
      const tour = await p.evaluate(() => ({ on: window.__slTour.state.on, first: window.__slTour.state.steps[0]?.t, n: window.__slTour.state.steps.length }));
      if (!tour.on || tour.first !== 'Select and ask' || tour.n < 3 || (await $('.first').count())) throw new Error(`the tour: ${JSON.stringify(tour)}, the first-use line ${await $('.first').count()}`);
      await p.keyboard.press('Escape');
      await $('.tour').waitFor({ state: 'detached', timeout: T(5) });
      if ((await p.evaluate(() => localStorage.getItem('sl:tour'))) !== '1') throw new Error('the tour ended and was not marked seen');

      // no name: boot waits for the toolbar's form, and goes on with the name given there
      const q = await context({ api: API_OFF, ui: null, name: '' });
      const $q = $in(q);
      await q.goto(`${API_OFF}/demo`);
      await q.addScriptTag({ url: `${API_OFF}/capture.js` });
      await q.addScriptTag({ url: `${API_OFF}/overlay.js` });
      await $q('.bar.ask form.who input').waitFor({ timeout: T(15) });
      await q.waitForTimeout(500);
      if (await q.evaluate(() => window.__stardustLive?.ready === true)) throw new Error('with the switch off boot did not wait for the name');
      await $q('.bar form.who input').fill('ada');
      await q.keyboard.press('Enter');
      await q.waitForFunction(() => window.__stardustLive?.ready === true, null, { timeout: T(15) }).catch(() => { throw new Error('boot did not go on after the name was given'); });
      const given = await q.evaluate(() => localStorage.getItem('sl:name'));
      if (given !== 'Ada') throw new Error(`the name kept is ${JSON.stringify(given)}`);
    });
  } finally {
    for (const ctx of made) await ctx.close().catch(() => {});
  }
}
