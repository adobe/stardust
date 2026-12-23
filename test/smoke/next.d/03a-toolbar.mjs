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
// The toolbar of the new interface (docs/NEXT.md, "the toolbar"): its nine places in order, with nothing to type in and one
// width; Point or Use, always one; the keys of F22; what is behind the mark, and the key to the toolbar; the mark dragged; the
// line of words; keyboard focus; a menu docked over the ask; the light theme and a narrow window; a board; and, with the switch
// off, today's toolbar, menu and keys as they are. window.__slNext.bar() says what the toolbar shows.
const NINE = ['mark', 'board', 'point', 'use', 'used', 'width', 'changes', 'versions', 'close'];
const USE = 'Using the page · V to point at parts again';

export default async function toolbar({ browser, page, $, step, problems, before, watch, open, tags, shut, ask, settled, box, near, API, API_OFF, PAGES_SPACE, OUT, T }) {
  const j = (x) => JSON.stringify(x);
  const bar = (p = page) => p.evaluate(() => window.__slNext.bar());
  const place = (n) => $(`.nx-bar [data-n="${n}"]`);
  const shown = (p = page) => p.evaluate(() => getComputedStyle(document.getElementById('stardust-host')).display !== 'none');
  const until = (fn, arg, what) => page.waitForFunction(fn, arg, { timeout: T(5) }).catch(async () => { throw new Error(`${what}: ${j(await bar())}`); });
  const lit = (name, on, what) => until(([n, o]) => window.__slNext.bar().lit.includes(n) === o, [name, on], what);
  const says = (words, what) => until((w) => window.__slNext.bar().words === w, words, what);
  const one = async (what) => {
    const b = await bar();
    if (b.lit.includes('point') === b.lit.includes('use')) throw new Error(`${what}: Point and Use are ${j(b.lit)}`);
    return b;
  };
  // nothing chosen, no card open, the panel closed, no menu: the ask is above the toolbar
  const rest = async () => {
    for (let i = 0; i < 6; i += 1) {
      const s = await page.evaluate(() => ({ at: window.__slNext.ask().at, panel: window.__slNext.panel().open, menu: !!window.__stardustLive.state.menu }));
      if (s.at === 'bar' && !s.panel && !s.menu) return;
      if (s.panel && s.at !== 'part') await shut();
      else await page.keyboard.press('Escape');
      await page.waitForTimeout(250);
    }
    throw new Error('the page did not come to rest (no part chosen, the panel closed, no menu)');
  };
  const choose = async (part) => {
    if (!(await place('point').evaluate((b) => b.classList.contains('on')))) await place('point').click();
    await part.scrollIntoViewIfNeeded();
    await part.hover();
    const r = await part.boundingBox();
    await page.mouse.move(r.x + r.width / 2 + 4, r.y + r.height / 2 + 2, { steps: 3 });
    await $('.xchip.ghost').waitFor({ timeout: T(10) });
    await part.click();
    await $('.nx-ask[data-at="part"] textarea').waitFor({ timeout: T(10) });
  };
  const idle = () => page.waitForFunction(() => !Object.keys(window.__stardustLive.state.working || {}).length, null, { timeout: T(60) });
  // the demo page in a space of its own (comments are kept by space), at an address of its own (what the overlay keeps for a
  // tab across a reload is kept by address: this one starts as a first open). The space the steps before used is put back
  const SPACE = 'sp_smoketoolbar';
  let space0 = null;
  const fresh = async (address = `${API}/demo?toolbar`, space = SPACE) => {
    await page.goto(`${API}/demo`);
    const was = await page.evaluate((sp) => { const w = localStorage.getItem('sl:space'); localStorage.setItem('sl:space', sp); localStorage.removeItem('sl:barpos'); localStorage.setItem('sl:theme', 'dark'); return w; }, space);
    if (space0 === null) space0 = was || '';
    await open(page, address);
    await $('.nx-bar').waitFor({ timeout: T(15) });
  };
  const back = async () => {
    if (space0 === null) return;
    await page.evaluate((sp) => { if (sp) localStorage.setItem('sl:space', sp); else localStorage.removeItem('sl:space'); }, space0).catch(() => {});
  };
  const made = [];
  const context = async ({ api = API, ui = 'next', width = 1440, height = 900, theme = '' } = {}) => {
    const ctx = await browser.newContext({ viewport: { width, height } });
    made.push(ctx);
    await before(ctx, ui ? { __SL_API: api, __SL_UI: ui } : { __SL_API: api });
    if (theme) await ctx.addInitScript((t) => { try { localStorage.setItem('sl:theme', t); } catch {} }, theme);
    const p = await ctx.newPage();
    watch(p, api, problems);
    return p;
  };
  const $in = (p) => (q) => p.locator(`#stardust-host ${q}`);

  try {
    await step('the toolbar: nine places in order, nothing to type in, one width', async () => {
      await fresh();
      // the new toolbar has a box, today's has none; the pill: 54 px high, centred, 14 px above the bottom, 40 px places
      const g = await page.evaluate(() => {
        const r = document.getElementById('stardust-host').shadowRoot;
        const nx = r.querySelector('.nx-bar');
        const b = nx.getBoundingClientRect();
        const cs = getComputedStyle(nx);
        const places = [...nx.querySelectorAll('button[data-n]')].map((x) => x.getBoundingClientRect()).map((x) => `${Math.round(x.width)}x${Math.round(x.height)}`);
        return { old: r.querySelector('.bar').getClientRects().length, h: b.height, c: b.left + b.width / 2, under: innerHeight - b.bottom, radius: cs.borderTopLeftRadius, ground: cs.backgroundColor, places: [...new Set(places)], typed: nx.querySelectorAll('input, textarea, select, [contenteditable]').length, role: nx.getAttribute('role') };
      });
      if (g.old || g.h !== 54 || !near(g.c, 720) || !near(g.under, 14) || g.radius !== '16px' || g.ground !== 'rgb(21, 30, 66)' || g.places.join() !== '40x40' || g.typed || g.role !== 'toolbar') throw new Error(`the toolbar is drawn ${j(g)}`);
      // at the open: the nine, Point lit (pointing is on when Stardust opens), nothing changed so the line says nothing
      const b0 = await one('at the open');
      if (b0.items.join() !== NINE.join() || !b0.lit.includes('point') || b0.lit.includes('changes') || b0.words !== '' || b0.button !== null || b0.folded) throw new Error(`at the open the toolbar says ${j(b0)}`);
      // the ask stands 12 px above it
      const a = await box('.nx-ask');
      const t = await box('.nx-bar');
      if (!near(t.y - a.b, 12) || !near(a.x + a.w / 2, t.x + t.w / 2)) throw new Error(`the ask is at ${j(a)}, the toolbar at ${j(t)}`);
      // a part selected: the same nine, the same width
      await choose(page.locator('.hero h1'));
      const b1 = await one('with a part selected');
      if (b1.items.join() !== NINE.join() || b1.width !== b0.width) throw new Error(`with a part selected: ${j(b1)} (the width was ${b0.width})`);
      await page.keyboard.press('Escape');
      // the panel open: the same nine, the same width, Changes lit; the toolbar centres in the room that is left, clear of the panel
      await rest();
      await place('changes').click();
      await $('.nx-panel.open').waitFor({ timeout: T(5) });
      await lit('changes', true, 'the panel open: Changes is not lit');
      const b2 = await one('with the panel open');
      await page.waitForTimeout(400);
      const t2 = await box('.nx-bar');
      const p2 = await box('.nx-panel');
      if (b2.items.join() !== NINE.join() || b2.width !== b0.width || b2.room !== 372 || !near(t2.x + t2.w / 2, (1440 - 372) / 2, 2) || t2.x + t2.w > p2.x) throw new Error(`with the panel open: ${j(b2)}, the toolbar at ${j(t2)}, the panel at ${j(p2)}`);
      await place('changes').click();
      await $('.nx-panel.open').waitFor({ state: 'detached', timeout: T(5) });
      await lit('changes', false, 'the panel closed: Changes is still lit');
      await page.waitForTimeout(300);
      const t3 = await box('.nx-bar');
      if (!near(t3.x + t3.w / 2, 720)) throw new Error(`the panel closed: the toolbar is at ${j(t3)}`);
      // "as it is used" where the page collects no usage data: drawn off, the reason in its tooltip, and said on the line at a press
      const u = await bar();
      if (u.off.includes('used')) {
        if (!/^As it is used · .+ D$/.test(u.tips.used)) throw new Error(`"as it is used" is off and its tooltip says ${j(u.tips.used)}`);
        // (a place drawn off says so to assistive tools, and a test's press waits for a control that does not: pressed all the same)
        await place('used').click({ force: true });
        await until(() => /usage data/i.test(window.__slNext.bar().words), null, 'a press on a place drawn off did not say why');
        if (page.url() !== `${API}/demo?toolbar`) throw new Error(`a press on a place drawn off went to ${page.url()}`);
      }
      // the board where the page's board is switched off: drawn off, the reason in its tooltip and on the line; back on, it is not
      const again = () => page.evaluate(() => { window.__stardustLive.toggle(); window.__stardustLive.toggle(); });
      await page.evaluate(() => { const st = window.__stardustLive.state; window.__off0 = st.off; st.off = new Set([...(st.off || []), 'variants']); });
      await again();
      await until(() => window.__slNext.bar().off.includes('board'), null, 'with the page\'s board switched off the board is not drawn off');
      const off = await bar();
      if (!/^The board · .+ B$/.test(off.tips.board)) throw new Error(`the board is off and its tooltip says ${j(off.tips.board)}`);
      await page.waitForFunction(() => !/usage data/i.test(window.__slNext.bar().words), null, { timeout: T(8) });
      await place('board').click({ force: true });
      await until(() => /board/i.test(window.__slNext.bar().words), null, 'a press on the board drawn off did not say why');
      if (page.url() !== `${API}/demo?toolbar` || await page.locator('.sl-cv-bar').count()) throw new Error('the board drawn off opened a board');
      await page.evaluate(() => { window.__stardustLive.state.off = window.__off0; });
      await again();
      await until(() => !window.__slNext.bar().off.includes('board'), null, 'with the page\'s board on again the board is still drawn off');
    });

    await step('Point or Use: always one; Use gives the page back to the visitor', async () => {
      await fresh();
      await rest();
      const heading = page.locator('.hero h1');
      const link = page.locator('nav a[href="#features"]').first();
      // V: Use. The line says so, no outline follows the pointer, a link of the page is followed
      await page.mouse.move(720, 40);
      await page.keyboard.press('v');
      await lit('use', true, 'V did not turn Use on');
      await one('after V');
      await says(USE, 'in Use the line does not say so');
      await heading.hover();
      await page.waitForTimeout(400);
      const followed = await page.evaluate(() => { const r = document.getElementById('stardust-host').shadowRoot; return { outline: getComputedStyle(r.querySelector('.hl')).display !== 'none', path: r.querySelectorAll('.xchip.ghost').length }; });
      if (followed.outline || followed.path) throw new Error(`in Use the pointer is followed: ${j(followed)}`);
      await link.click();
      await page.waitForTimeout(300);
      if (!/#features$/.test(page.url()) || (await ask()).at !== 'bar') throw new Error(`in Use a click on a link: the address is ${page.url()}, the ask at ${(await ask()).at}`);
      await page.evaluate(() => { history.replaceState(null, '', location.pathname + location.search); window.scrollTo(0, 0); });
      // V again: Point. The line says nothing, a click on the link chooses it and the address stays
      await page.mouse.move(720, 40);
      await page.keyboard.press('v');
      await lit('point', true, 'V did not turn Point on again');
      await one('after V again');
      await says('', 'in Point the line still speaks');
      await link.hover();
      await $('.xchip.ghost').waitFor({ timeout: T(10) });
      await link.click();
      await $('.nx-ask[data-at="part"] textarea').waitFor({ timeout: T(10) });
      if (/#features$/.test(page.url())) throw new Error('in Point a click on a link followed it');
      await page.keyboard.press('Escape');
      await rest();
      // the two places set, they do not switch
      for (const [n, other] of [['use', 'point'], ['use', 'point'], ['point', 'use'], ['point', 'use']]) {
        await place(n).click();
        await lit(n, true, `a press on ${n} did not light it`);
        const b = await one(`after a press on ${n}`);
        if (b.lit.includes(other)) throw new Error(`after a press on ${n}: ${j(b.lit)}`);
      }
      // the tab keeps the choice across a reload
      await place('use').click();
      await lit('use', true, 'Use before the reload');
      await open(page, `${API}/demo?toolbar`);
      await $('.nx-bar').waitFor({ timeout: T(15) });
      const kept = await one('after a reload');
      if (!kept.lit.includes('use') || kept.words !== USE) throw new Error(`after a reload in the same tab: ${j(kept)}`);
      await place('point').click();
      await lit('point', true, 'Point again');
    });

    await step('the keys: V, C, ⌘K, Escape; none with a modifier, in a field or while closed; the page hears none that Stardust took', async () => {
      await fresh();
      await rest();
      await page.evaluate(() => {
        window.__pageKeys = [];
        for (const t of ['keydown', 'keypress', 'keyup']) document.addEventListener(t, (e) => window.__pageKeys.push(`${t}:${e.key}`));
        const i = document.createElement('input');
        i.id = 'site-field';
        i.style.cssText = 'position:fixed;left:8px;top:8px;z-index:5';
        document.body.append(i);
        const d = document.createElement('div');
        d.id = 'site-edit';
        d.contentEditable = 'true';
        d.style.cssText = 'position:fixed;left:8px;top:40px;width:80px;height:20px;z-index:5';
        document.body.append(d);
      });
      const heard = () => page.evaluate(() => { const k = window.__pageKeys.join(' '); window.__pageKeys = []; return k; });
      const blur = () => page.evaluate(() => { document.activeElement?.blur(); document.getElementById('stardust-host').shadowRoot.activeElement?.blur(); });
      const state = () => page.evaluate(() => { const b = window.__slNext.bar(); return `${b.lit.includes('point') ? 'point' : 'use'} ${window.__slNext.panel().open ? 'panel' : 'no panel'}`; });
      // the tooltips carry the keys: a name and its key, an em space apart, above the place
      const b = await bar();
      const tips = { point: b.tips.point, use: b.tips.use, changes: b.tips.changes, board: b.tips.board, close: b.tips.close, mark: b.tips.mark, width: b.tips.width };
      if (j(tips) !== j({ point: 'Point V', use: 'Use V', changes: 'Changes C', board: 'The board B', close: 'Close Stardust Esc', mark: 'Stardust', width: 'Width' }) || !/^As it is used( · .+)? D$/.test(b.tips.used) || !/^Versions · /.test(b.tips.versions)) throw new Error(`the tooltips: ${j(b.tips)}`);
      await place('point').hover();
      await page.waitForTimeout(500);
      const tip = await $('.bartip.on').textContent().catch(() => '');
      const tb = await $('.bartip.on').boundingBox().catch(() => null);
      const pb = await place('point').boundingBox();
      await page.mouse.move(5, 300);
      await page.waitForTimeout(150);
      if (tip !== 'Point\u2003V' || !tb || tb.y + tb.height > pb.y + 1 || Math.abs(tb.x + tb.width / 2 - (pb.x + pb.width / 2)) > 3 || await $('.bartip.on').count()) throw new Error(`the tooltip of Point: ${j({ tip, tb, pb })}`);
      await blur();
      await heard();
      // V and C: what their places do, on and off; the page hears nothing of them
      const s0 = await state();
      await page.keyboard.press('v');
      await lit('use', true, 'V did not switch to Use');
      await page.keyboard.press('v');
      await lit('point', true, 'V did not switch back to Point');
      await page.keyboard.press('c');
      await $('.nx-panel.open').waitFor({ timeout: T(5) });
      await lit('changes', true, 'C opened the panel and Changes is not lit');
      await page.keyboard.press('c');
      await $('.nx-panel.open').waitFor({ state: 'detached', timeout: T(5) });
      let h = await heard();
      if (h || (await state()) !== s0) throw new Error(`V and C: the page heard ${j(h)}, the state is ${await state()} (it was ${s0})`);
      // a modifier held: not Stardust's; the page hears it
      for (const combo of ['Shift+v', 'Alt+c', 'Control+d']) await page.keyboard.press(combo);
      h = await heard();
      if ((await state()) !== s0 || !/keydown:v .*keydown:c .*keydown:d/i.test(h) || page.url() !== `${API}/demo?toolbar`) throw new Error(`a key with a modifier was taken: ${j(h)}, ${await state()}`);
      // a field of the site's, something editable of the site's, Stardust's own ask: the keys are typed there
      await page.focus('#site-field');
      await page.keyboard.type('vcbd');
      await page.focus('#site-edit');
      await page.keyboard.type('vd');
      const typed = await page.evaluate(() => [document.getElementById('site-field').value, document.getElementById('site-edit').textContent]);
      if (typed.join('|') !== 'vcbd|vd' || (await state()) !== s0 || page.url() !== `${API}/demo?toolbar`) throw new Error(`typing in the site's fields: ${typed.join('|')}, ${await state()}`);
      await blur();
      // ⌘K puts the cursor in the ask; the keys are words there
      await page.keyboard.press('Control+k');
      await page.waitForFunction(() => !!document.getElementById('stardust-host').shadowRoot.activeElement?.closest('.nx-ask'), null, { timeout: T(5) }).catch(() => { throw new Error('⌘K did not put the cursor in the ask'); });
      await page.keyboard.type('vcd');
      const words = await $('.nx-ask textarea').inputValue();
      if (words !== 'vcd' || (await state()) !== s0) throw new Error(`typing in the ask: ${j(words)}, ${await state()}`);
      await $('.nx-ask textarea').fill('');
      await page.keyboard.press('Escape');
      await blur();
      if (!(await shown())) throw new Error('Escape in the ask closed Stardust');
      // Escape three times with a menu open: the menu, then Stardust, then nothing; a key behind an open menu does nothing
      await place('mark').click();
      await $('.menu [data-a="theme"]').waitFor({ timeout: T(5) });
      await lit('mark', true, 'its menu open: the mark is not lit');
      await page.keyboard.press('v');
      if ((await state()) !== s0) throw new Error('a key acted behind an open menu');
      await page.keyboard.press('Escape');
      if (await $('.menu').count() || !(await shown())) throw new Error('Escape with the menu open did not close just the menu');
      await heard();
      await page.keyboard.press('Escape');
      if (await shown()) throw new Error('Escape with nothing open did not close Stardust');
      await page.keyboard.press('Escape');
      if (await shown()) throw new Error('a third Escape opened Stardust');
      // closed: Stardust takes no key, the page has them all
      await heard();
      await page.keyboard.press('v');
      await page.keyboard.press('c');
      h = await heard();
      if (!/keydown:v keypress:v keyup:v keydown:c keypress:c keyup:c/.test(h)) throw new Error(`closed, the page did not get its keys: ${j(h)}`);
      await page.evaluate(() => window.__stardustLive.toggle());
      if (!(await shown()) || (await state()) !== s0) throw new Error(`open again: ${await state()}`);
      // Close, the last place
      await place('close').click();
      if (await shown()) throw new Error('Close did not hide Stardust');
      await page.evaluate(() => window.__stardustLive.toggle());
    });

    await step('behind the mark: the rows that stay, Dark mode, the key to the toolbar; Versions from its place; a menu sits over the ask', async () => {
      await fresh();
      await rest();
      await place('mark').click();
      await $('.menu [data-a="theme"]').waitFor({ timeout: T(5) });
      const rows = await $('.menu [data-a]').evaluateAll((els) => els.map((el) => el.dataset.a));
      for (const a of ['key', 'theme', 'memory', 'design', 'reset', 'close']) if (!rows.includes(a)) throw new Error(`the menu has no row ${a}: ${j(rows)}`);
      for (const a of ['tour', 'board', 'newpage', 'rdz']) if (rows.includes(a)) throw new Error(`the menu still has the row ${a}: ${j(rows)}`);
      // it sits over the ask, as wide as the ask, and the ask is still the one ask
      await settled('bar', 'the menu open');
      const m = await box('.menu');
      const a = await box('.nx-ask');
      const t = await box('.nx-bar');
      const notch = await $('.menu').evaluate((el) => getComputedStyle(el, '::after').display);
      if (m.b > a.y || a.y - m.b > 14 || !near(m.w, 460) || !near(m.x + m.w / 2, t.x + t.w / 2) || notch !== 'none') throw new Error(`the menu is at ${j(m)}, the ask at ${j(a)}, the toolbar at ${j(t)}, its notch ${notch}`);
      // a press in the ask closes it
      await $('.nx-ask textarea').click();
      await $('.menu').waitFor({ state: 'detached', timeout: T(5) });
      await page.keyboard.press('Escape');
      // Dark mode switches the theme, and back
      const theme = () => page.evaluate(() => document.getElementById('stardust-host').className);
      await place('mark').click();
      await $('.menu [data-a="theme"]').click();
      if ((await theme()) !== 't-light') throw new Error(`Dark mode switched the theme to ${await theme()}`);
      const light = await page.evaluate(() => { const r = document.getElementById('stardust-host').shadowRoot; const cs = (q) => getComputedStyle(r.querySelector(q)); return { ground: cs('.nx-bar').backgroundColor, lit: cs('.nx-bar [data-n="point"]').backgroundColor, ink: cs('.nx-bar [data-n="point"]').color, tile: cs('.nx-bar [data-n="mark"]').backgroundColor, mark: cs('.nx-bar [data-n="mark"]').color }; });
      if (light.ground !== 'rgba(255, 255, 255, 0.8)' || light.lit !== 'rgb(29, 29, 31)' || light.ink !== 'rgb(255, 255, 255)' || light.tile !== 'rgb(13, 19, 48)' || light.mark !== 'rgb(255, 255, 255)') throw new Error(`the light theme: ${j(light)}`);
      await place('mark').click();
      await $('.menu [data-a="theme"]').click();
      if ((await theme()) !== 't-dark') throw new Error(`Dark mode switched the theme back to ${await theme()}`);
      const dark = await page.evaluate(() => { const r = document.getElementById('stardust-host').shadowRoot; const cs = (q) => getComputedStyle(r.querySelector(q)); return { lit: cs('.nx-bar [data-n="point"]').backgroundColor, ink: cs('.nx-bar [data-n="point"]').color, rest: cs('.nx-bar [data-n="board"]').color, tile: cs('.nx-bar [data-n="mark"]').backgroundColor }; });
      if (dark.lit !== 'rgb(255, 255, 255)' || dark.ink !== 'rgb(29, 42, 99)' || dark.rest !== 'rgb(169, 179, 224)' || dark.tile !== 'rgb(13, 19, 48)') throw new Error(`the navy theme: ${j(dark)}`);
      // the key to the toolbar: five questions, every place named, drawn where the menu was; Escape closes it and Stardust stays
      await place('mark').click();
      await $('.menu [data-a="key"]').click();
      await $('.menu .nx-key').waitFor({ timeout: T(5) });
      const key = await page.evaluate(() => { const k = document.getElementById('stardust-host').shadowRoot.querySelector('.menu .nx-key'); return { q: [...k.querySelectorAll('.nx-key-q')].map((x) => x.textContent), names: [...k.querySelectorAll('li b')].map((x) => x.textContent) }; });
      if (j(key.q) !== j(['What do I want?', 'Where am I?', 'What does a click do?', 'How is the page shown?', 'What have I done, and kept?']) || j(key.names) !== j(['Ask', 'Stardust', 'The board', 'Point', 'Use', 'As it is used', 'Width', 'Changes', 'Versions'])) throw new Error(`the key to the toolbar: ${j(key)}`);
      await lit('mark', true, 'the key card open: the mark is not lit');
      await page.keyboard.press('Escape');
      await $('.menu').waitFor({ state: 'detached', timeout: T(5) });
      if (!(await shown())) throw new Error('Escape on the key card closed Stardust');
      await lit('mark', false, 'the key card closed: the mark is still lit');
      // Versions, from its place; lit while its menu is open; a second press closes it; Escape closes it too
      await place('versions').click();
      await $('.menu [data-v=""]').waitFor({ timeout: T(5) });
      await lit('versions', true, 'its menu open: Versions is not lit');
      await place('versions').click();
      await $('.menu').waitFor({ state: 'detached', timeout: T(5) });
      await place('versions').click();
      await $('.menu [data-v=""]').waitFor({ timeout: T(5) });
      await page.keyboard.press('Escape');
      await $('.menu').waitFor({ state: 'detached', timeout: T(5) });
      await lit('versions', false, 'its menu closed: Versions is still lit');
      // What Stardust remembers, behind the mark
      await place('mark').click();
      await $('.menu [data-a="memory"]').click();
      await $('.xmem .sec').first().waitFor({ timeout: T(10) });
      await $('.xmem [data-m=close]').click();
      await $('.xmem').waitFor({ state: 'detached', timeout: T(5) });
    });

    await step('the line: nothing, 1 part changed, 2 parts changed; a passing line; a standing line with its one button; the width kept', async () => {
      await fresh();
      await rest();
      const w0 = (await bar()).width;
      if ((await bar()).words !== '') throw new Error(`with nothing changed the line says ${j((await bar()).words)}`);
      // a change on one part, then on a second
      await choose(page.locator('.hero h1'));
      await $('.nx-ask textarea').fill('Make it bolder');
      await $('.nx-ask textarea').press('Enter');
      await page.waitForFunction(() => window.__slNext.bar().busy, null, { timeout: T(15) }).catch(() => { throw new Error('while Stardust works the mark wears no ring'); });
      await idle();
      await says('1 part changed', 'after one change');
      await until(() => !window.__slNext.bar().busy, null, 'the work over: the mark still wears its ring');
      await shut();
      await choose(page.locator('.hero p').first());
      await $('.nx-ask textarea').fill('And this one');
      await $('.nx-ask textarea').press('Enter');
      await page.waitForFunction(() => window.__slNext.panel().cards.length === 2, null, { timeout: T(15) });
      await idle();
      await says('2 parts changed', 'after a second part');
      const fig = await $('.nx-say-w .nx-fig').evaluate((el) => ({ n: el.textContent, ground: getComputedStyle(el).backgroundColor }));
      if (fig.n !== '2' || fig.ground !== 'rgb(41, 55, 120)') throw new Error(`the figure's box: ${j(fig)}`);
      await shut();
      await rest();
      // Use says so in place of the count; pointing again brings the count back
      await place('use').click();
      await says(USE, 'Use with two parts changed');
      await place('point').click();
      await says('2 parts changed', 'Point again');
      // a passing line: its words for its time, then the line below it; markup is taken as markup, and what it escaped reads as written
      await page.evaluate(() => window.__slNext.bar.say('↶ <b>Taken back:</b> Black &amp; white &lt;b&gt;', 900));
      await says('↶ Taken back: Black & white <b>', 'the passing line');
      if ((await $('.nx-say-w b').first().textContent()) !== 'Taken back:' || await $('.toastwrap .toast').count()) throw new Error('the passing line is not drawn as markup on the toolbar, or raised a toast');
      await says('2 parts changed', 'after the passing line');
      // a standing line with one small button, over what passes and what is on; the toolbar keeps its width; the button acts
      await page.evaluate(() => { window.__stood = 0; window.__slNext.bar.stand('made-up', { html: '⚠ <b>To save, sign in again</b>', button: 'Sign in', run: () => { window.__stood += 1; } }); });
      await says('⚠ To save, sign in again', 'the standing line');
      let b = await bar();
      if (b.button !== 'Sign in' || b.width !== w0) throw new Error(`the standing line: ${j(b)} (the width was ${w0})`);
      await page.evaluate(() => window.__slNext.bar.say('Something <b>passing</b>', 900));
      // (what passes while a state stands is not lost: it is a toast, and the state keeps the line)
      const passed = await $('.toastwrap .toast').textContent({ timeout: T(2) }).catch(() => '');
      if (passed !== 'Something passing' || (await bar()).words !== '⚠ To save, sign in again') throw new Error(`a passing line while a state stands: the toast ${j(passed)}, the line ${j((await bar()).words)}`);
      await $('.toastwrap .toast').waitFor({ state: 'detached', timeout: T(5) });
      await $('.nx-bar .nx-say-b').click();
      if ((await page.evaluate(() => window.__stood)) !== 1) throw new Error('the standing line\'s button did not act');
      // a second state waits its turn; the first put right, it shows; both gone, the line is the count again, with no button
      await page.evaluate(() => window.__slNext.bar.stand('second', { html: 'A second state that stands, with words too long for the slot they are given' }));
      if ((await bar()).words !== '⚠ To save, sign in again') throw new Error('a second standing state took the first one\'s place');
      await page.evaluate(() => window.__slNext.bar.standOff('made-up'));
      await says('A second state that stands, with words too long for the slot they are given', 'the second standing state');
      b = await bar();
      const cut = await $('.nx-say-w').evaluate((el) => el.scrollWidth > el.clientWidth);
      if (b.button !== null || b.width !== w0 || !cut) throw new Error(`long words: ${j(b)}, cut ${cut} (the width was ${w0})`);
      // (words that are cut stand whole in the tooltip)
      await $('.nx-say-w').hover();
      await page.waitForTimeout(500);
      const whole = await $('.bartip.on').textContent().catch(() => '');
      await page.mouse.move(5, 300);
      if (whole !== 'A second state that stands, with words too long for the slot they are given') throw new Error(`the tooltip of cut words: ${j(whole)}`);
      await page.evaluate(() => window.__slNext.bar.standOff('second'));
      await says('2 parts changed', 'with no standing state');
      // Save mode: the line says what a click does while it is on, and no toast is raised. (Its way in is the ask's attach row,
      // which is offered with the extension only: here the mode is started from today's chevron, unseen, which calls the same
      // function.) Use is lit meanwhile; Escape ends the mode
      await page.evaluate(() => {
        const r = document.getElementById('stardust-host').shadowRoot;
        window.__svmode = localStorage.getItem('sl:svmode');
        window.__stardustLive.state.board.splice(0);
        r.querySelector('.bar .svm').click();
        r.querySelector('.menu [data-m="select"]').click();
      });
      await says('Keeping references · click a part · Esc ends', 'Save mode');
      b = await one('in Save mode');
      if (!b.lit.includes('use') || await $('.toastwrap .toast').count() || !(await page.evaluate(() => window.__stardustLive.state.save))) throw new Error(`Save mode: ${j(b)}, toasts ${await $('.toastwrap .toast').count()}`);
      // Escape closes the nearest thing first: with the mode on and a menu open, the menu goes and the mode stays; then the mode
      await place('mark').click();
      await $('.menu [data-a="theme"]').waitFor({ timeout: T(5) });
      await page.keyboard.press('Escape');
      await page.waitForTimeout(200);
      if (await $('.menu').count() || !(await page.evaluate(() => window.__stardustLive.state.save))) throw new Error(`Escape in Save mode with a menu open: menus ${await $('.menu').count()}, the mode ${await page.evaluate(() => window.__stardustLive.state.save)}`);
      await page.mouse.move(720, 40);
      await page.keyboard.press('Escape');
      await until(() => !window.__stardustLive.state.save, null, 'Escape did not end Save mode');
      await until(() => window.__slNext.bar().words !== 'Keeping references · click a part · Esc ends', null, 'Save mode over: the line still says so');
      if (!(await shown())) throw new Error('the Escape that ended Save mode closed Stardust');
      await page.evaluate(() => { if (window.__svmode) localStorage.setItem('sl:svmode', window.__svmode); else localStorage.removeItem('sl:svmode'); });
      await place('point').click();
      await says('2 parts changed', 'Point after Save mode');
    });

    await step('Versions wears a dot when the page was edited and names the version shown; a version opened from a link is said on the line', async () => {
      // (a page with no change yet: a space of its own)
      await fresh(`${API}/demo?toolbar`, `${SPACE}v`);
      await rest();
      const vs = () => page.evaluate(() => { const b = document.getElementById('stardust-host').shadowRoot.querySelector('.nx-bar [data-n="versions"]'); return { tip: b.dataset.tip, dot: b.classList.contains('dirty') && getComputedStyle(b, '::after').content !== 'none' }; });
      const is = (tip, dot, what) => page.waitForFunction(([t, d]) => { const b = document.getElementById('stardust-host').shadowRoot.querySelector('.nx-bar [data-n="versions"]'); return b.dataset.tip === t && b.classList.contains('dirty') === d; }, [tip, dot], { timeout: T(8) }).catch(async () => { throw new Error(`${what}: Versions is ${j(await vs())}`); });
      await is('Versions · Original', false, 'with nothing changed');
      await choose(page.locator('.hero h1'));
      await $('.nx-ask textarea').fill('Make it bolder');
      await $('.nx-ask textarea').press('Enter');
      await idle();
      await is('Versions · Original, edited', true, 'after a change');
      if (!(await vs()).dot) throw new Error('edited since Original: no dot on Versions');
      await shut();
      await rest();
      // saved as a version: no dot, and the tooltip names it
      await place('versions').click();
      await $('.menu [data-vs="new"]').click();
      await page.waitForFunction(() => window.__stardustLive.state.views.some((v) => v.kind !== 'unsaved'), null, { timeout: T(15) }).catch(() => { throw new Error('Save as new kept no version'); });
      const v = await page.evaluate(() => { const x = window.__stardustLive.state.views.find((k) => k.kind !== 'unsaved'); return { id: x.id, name: x.name }; });
      await is(`Versions · ${v.name}`, false, 'after the save');
      if (await $('.menu').count()) await page.keyboard.press('Escape');
      // Original opened from the menu: the tooltip follows
      await place('versions').click();
      await $('.menu [data-v=""]').click();
      await is('Versions · Original', false, 'Original opened');
      if (await $('.menu').count()) await page.keyboard.press('Escape');
      // the version opened from a link: the line says so for its time, no toast, and the address is cleaned
      // (through another address: with only the words after # new, the page would not load again)
      await page.goto(`${API}/demo`);
      await page.goto(`${API}/demo?toolbar#sl-version=${v.id}`);
      await tags(page);
      await says(`Showing “${v.name}”`, 'a version opened from a link');
      if (await $('.toastwrap .toast').count() || /sl-version/.test(page.url())) throw new Error(`a version opened from a link: toasts ${await $('.toastwrap .toast').count()}, the address ${page.url()}`);
      await is(`Versions · ${v.name}`, false, 'the linked version shown');
      await page.waitForFunction(() => window.__slNext.bar().words === '1 part changed', null, { timeout: T(12) }).catch(async () => { throw new Error(`once the passing line is over: ${j(await bar())}`); });
    });

    await step('Width, from its place: its menu over the ask, the view lit and said on the line, the width kept; Escape leaves it and Stardust stays', async () => {
      await fresh();
      await rest();
      const w0 = (await bar()).width;
      const words0 = (await bar()).words;
      const view = () => page.evaluate(() => window.__slNext.width().w);
      // its menu: three rows, over the ask; the place is lit while it is open; a second press closes it
      await place('width').click();
      await $('.menu [data-w="390"]').waitFor({ timeout: T(5) });
      const rows = await $('.menu [data-w]').evaluateAll((els) => els.map((el) => el.textContent.replace(/\s+/g, ' ').trim()));
      if (rows.length !== 3 || !/^As wide as the window/.test(rows[0]) || !rows.some((r) => /^Tablet/.test(r)) || !rows.some((r) => /^Phone/.test(r))) throw new Error(`Width's menu: ${j(rows)}`);
      await lit('width', true, 'its menu open: Width is not lit');
      const m = await box('.menu');
      const a = await box('.nx-ask');
      if (m.b > a.y || a.y - m.b > 14) throw new Error(`Width's menu is at ${j(m)}, the ask at ${j(a)}`);
      await place('width').click();
      await $('.menu').waitFor({ state: 'detached', timeout: T(5) });
      await lit('width', false, 'its menu closed and no width shown: Width is still lit');
      // with the mark's menu open, one press on Width opens Width's
      await place('mark').click();
      await $('.menu [data-a="theme"]').waitFor({ timeout: T(5) });
      await place('width').click();
      await $('.menu [data-w="390"]').waitFor({ timeout: T(5) }).catch(() => { throw new Error("with the mark's menu open a press on Width did not open Width's menu"); });
      // a phone's width: the view shows, Width is lit, the line says so, and the toolbar is as wide as it was
      await $('.menu [data-w="390"]').click();
      await page.waitForFunction(() => window.__slNext.width().w === 390, null, { timeout: T(10) }).catch(() => { throw new Error('"Phone" did not show the page at 390 px'); });
      await lit('width', true, 'a phone\'s width shown: Width is not lit');
      await says('Phone · 390 wide', 'the line at a phone\'s width');
      let b = await one('at a phone\'s width');
      if (b.width !== w0 || b.items.join() !== NINE.join()) throw new Error(`at a phone's width the toolbar is ${j(b)} (its width was ${w0})`);
      if (!(await $('.nx-width').count())) throw new Error('no view of the page at another width is drawn');
      // the panel beside it: the toolbar centres in the room that is left, the view still shows
      await page.keyboard.press('c');
      await $('.nx-panel.open').waitFor({ timeout: T(5) });
      await page.waitForTimeout(400);
      const t = await box('.nx-bar');
      if ((await view()) !== 390 || !near(t.x + t.w / 2, (1440 - 372) / 2, 2)) throw new Error(`with the panel beside the view: the width ${await view()}, the toolbar at ${j(t)}`);
      await page.keyboard.press('c');
      await $('.nx-panel.open').waitFor({ state: 'detached', timeout: T(5) });
      // Escape leaves the view and nothing else: Stardust stays, Width is no longer lit, the line is what it was
      await page.mouse.move(720, 40);
      await page.keyboard.press('Escape');
      await page.waitForFunction(() => window.__slNext.width().w === null, null, { timeout: T(5) }).catch(() => { throw new Error('Escape did not leave the width view'); });
      if (!(await shown())) throw new Error('the Escape that left the width view closed Stardust');
      await lit('width', false, 'the view left: Width is still lit');
      await says(words0, 'the view left: the line');
      // "As wide as the window" leaves it too
      await place('width').click();
      await $('.menu [data-w="768"]').click();
      await page.waitForFunction(() => window.__slNext.width().w === 768, null, { timeout: T(10) });
      await says('Tablet · 768 wide', 'the line at a tablet\'s width');
      await place('width').click();
      await $('.menu [data-w="0"]').click();
      await page.waitForFunction(() => window.__slNext.width().w === null, null, { timeout: T(5) }).catch(() => { throw new Error('"As wide as the window" did not leave the view'); });
      await lit('width', false, 'as wide as the window: Width is still lit');
    });

    await step('the mark dragged moves the toolbar and opens no menu; a double press puts it back; Tab shows a ring on each place and each row', async () => {
      await fresh();
      await rest();
      const m = await place('mark').boundingBox();
      const t0 = await box('.nx-bar');
      await page.mouse.move(m.x + m.width / 2, m.y + m.height / 2);
      await page.mouse.down();
      await page.mouse.move(m.x + m.width / 2 + 30, m.y + m.height / 2 - 30, { steps: 4 });
      await page.mouse.move(m.x + m.width / 2 + 60, m.y + m.height / 2 - 60, { steps: 4 });
      await page.mouse.up();
      await page.waitForTimeout(300);
      const t1 = await box('.nx-bar');
      const kept = await page.evaluate(() => localStorage.getItem('sl:barpos'));
      if (!near(t1.x - t0.x, 60, 3) || !near(t0.y - t1.y, 60, 3) || await $('.menu').count() || !kept) throw new Error(`the toolbar dragged: from ${j(t0)} to ${j(t1)}, menus ${await $('.menu').count()}, kept ${kept}`);
      // the ask went with it
      const a1 = await box('.nx-ask');
      if (!near(t1.y - a1.b, 12) || !near(a1.x + a1.w / 2, t1.x + t1.w / 2)) throw new Error(`the ask did not follow: ${j(a1)}, the toolbar at ${j(t1)}`);
      const m1 = await place('mark').boundingBox();
      await page.mouse.dblclick(m1.x + m1.width / 2, m1.y + m1.height / 2);
      await page.waitForTimeout(400);
      const t2 = await box('.nx-bar');
      if (!near(t2.x + t2.w / 2, 720) || !near(900 - t2.b, 14) || await $('.menu').count() || (await page.evaluate(() => localStorage.getItem('sl:barpos')))) throw new Error(`after a double press the toolbar is at ${j(t2)}, menus ${await $('.menu').count()}`);
      // a press that does not move opens the menu
      await page.mouse.click(m.x + m.width / 2, m.y + m.height / 2);
      await $('.menu [data-a="theme"]').waitFor({ timeout: T(5) });
      await page.keyboard.press('Escape');
      await page.mouse.move(5, 300);
      // the keyboard: each place reached by Tab shows the ring, 2 px wide and 2 px away; so does each row of the menu
      const focus = () => page.evaluate(() => { const el = document.getElementById('stardust-host').shadowRoot.activeElement; const cs = el && getComputedStyle(el); return el && { n: el.dataset.n || el.dataset.a || el.className, seen: el.matches(':focus-visible'), ring: `${cs.outlineStyle} ${cs.outlineWidth} ${cs.outlineOffset} ${cs.outlineColor}` }; });
      await place('mark').focus();
      const seen = [];
      for (let i = 0; i < 8; i += 1) {
        await page.keyboard.press('Tab');
        const f = await focus();
        seen.push(f?.n);
        if (!f || !f.seen || f.ring !== 'solid 2px 2px rgb(107, 140, 255)') throw new Error(`a place reached by Tab: ${j(f)}`);
      }
      if (seen.join() !== NINE.slice(1).join()) throw new Error(`Tab went through ${j(seen)}`);
      // a menu opened from the keyboard: the focus is on its first row, Tab goes on to the next row, each shows the ring;
      // Escape closes the menu and gives the focus back to the place
      const inMenu = () => page.evaluate(() => { const el = document.getElementById('stardust-host').shadowRoot.activeElement; return !!el && !!el.closest('.menu'); });
      await place('mark').focus();
      await page.keyboard.press('Enter');
      await $('.menu [data-a="theme"]').waitFor({ timeout: T(5) });
      const rows = await $('.menu button').evaluateAll((els) => els.map((el) => el.dataset.a));
      let row = await focus();
      if (!row || row.n !== rows[0] || !(await inMenu()) || !row.seen || !/^solid 2px/.test(row.ring) || !/107, 140, 255/.test(row.ring)) throw new Error(`the menu opened from the keyboard: the focus is on ${j(row)}, its first row is ${rows[0]}`);
      await page.keyboard.press('Tab');
      row = await focus();
      if (!row || row.n !== rows[1] || !row.seen || !/^solid 2px/.test(row.ring) || !/107, 140, 255/.test(row.ring)) throw new Error(`Tab in the menu: the focus is on ${j(row)}, its second row is ${rows[1]}`);
      await page.keyboard.press('Escape');
      await $('.menu').waitFor({ state: 'detached', timeout: T(5) });
      row = await focus();
      if (!row || row.n !== 'mark' || !(await shown())) throw new Error(`Escape in the menu: the focus is on ${j(row)}`);
      // a row pressed from the keyboard: the key card takes the focus; Escape gives it back to the mark
      await page.keyboard.press('Enter');
      await $('.menu [data-a="key"]').focus();
      await page.keyboard.press('Enter');
      await $('.menu .nx-key').waitFor({ timeout: T(5) });
      row = await focus();
      if (!row || !/nx-key/.test(row.n)) throw new Error(`the key card opened from the keyboard: the focus is on ${j(row)}`);
      await page.keyboard.press('Escape');
      await $('.menu').waitFor({ state: 'detached', timeout: T(5) });
      row = await focus();
      if (!row || row.n !== 'mark') throw new Error(`Escape on the key card: the focus is on ${j(row)}`);
      // a row that opens nothing (Dark mode, twice): the focus is back on the mark each time
      for (let i = 0; i < 2; i += 1) {
        await page.keyboard.press('Enter');
        await $('.menu [data-a="theme"]').focus();
        await page.keyboard.press('Enter');
        row = await focus();
        if (await $('.menu').count() || !row || row.n !== 'mark') throw new Error(`Dark mode from the keyboard: menus ${await $('.menu').count()}, the focus on ${j(row)}`);
      }
      // Versions and Width from the keyboard, the same
      for (const n of ['versions', 'width']) {
        await place(n).focus();
        await page.keyboard.press('Enter');
        await $('.menu').waitFor({ timeout: T(5) });
        if (!(await inMenu())) throw new Error(`${n} opened from the keyboard: the focus is not in its menu (${j(await focus())})`);
        await page.keyboard.press('Escape');
        await $('.menu').waitFor({ state: 'detached', timeout: T(5) });
        row = await focus();
        if (!row || row.n !== n) throw new Error(`Escape in the menu of ${n}: the focus is on ${j(row)}`);
      }
      // opened with the pointer, a menu takes no focus, and Escape leaves the focus where it was
      await place('mark').click();
      await $('.menu [data-a="theme"]').waitFor({ timeout: T(5) });
      if (await focus()) throw new Error(`the menu opened with the pointer: the focus is on ${j(await focus())}`);
      await page.keyboard.press('Escape');
      if (await focus()) throw new Error(`Escape after the pointer: the focus is on ${j(await focus())}`);
      // no place promises a popup of a kind the menu is not
      const popup = await $('.nx-bar [aria-haspopup]').count();
      if (popup) throw new Error(`${popup} places say aria-haspopup`);
      await page.evaluate(() => document.getElementById('stardust-host').shadowRoot.activeElement?.blur());
    });

    await step('Reset this page, behind the mark', async () => {
      await fresh();
      await rest();
      if (!(await page.evaluate(() => window.__stardustLive.state.threads.length))) {
        await choose(page.locator('.hero h1'));
        await $('.nx-ask textarea').fill('Make it bolder');
        await $('.nx-ask textarea').press('Enter');
        await idle();
        await says('1 part changed', 'a change before the reset');
        await shut();
        await rest();
      }
      const posted = page.waitForRequest((rq) => rq.method() === 'POST' && new URL(rq.url()).pathname === '/api/reset', { timeout: T(10) });
      await place('mark').click();
      await $('.menu [data-a="reset"]').click();
      await posted;
      await page.waitForFunction(() => window.__stardustLive.ready === true && window.__stardustLive.state.threads.length === 0, null, { timeout: T(15) }).catch(() => { throw new Error('after Reset this page the comments are still there'); });
      await says('', 'after the reset');
      const weight = await page.locator('.hero h1').evaluate((el) => getComputedStyle(el).fontWeight);
      if (weight === '600') throw new Error('after Reset this page the change is still on the page');
    });
  } finally {
    await back();
  }

  await step('on a board: the board lit, Width drawn off, D is the block\'s signals where one stands, C opens the panel, B is the way back', async () => {
    const was = await page.evaluate(() => localStorage.getItem('sl:space'));
    await page.evaluate((sp) => localStorage.setItem('sl:space', sp), PAGES_SPACE);
    try {
      await page.goto(`${API}/blocks?sl-component=teaser`);
      await tags(page);
      await page.locator('.sl-cv-nav').waitFor({ timeout: T(15) });
      await page.waitForSelector('.sl-bd-node [data-block-name="teaser"]', { timeout: T(15) });
      await lit('board', true, 'on a board the board is not lit');
      const b = await bar();
      if (b.items.join() !== NINE.join() || !b.off.includes('width') || b.off.includes('used') || !/^Width · /.test(b.tips.width) || b.lit.includes('point') === b.lit.includes('use')) throw new Error(`on a block's board the toolbar says ${j(b)}`);
      // Width drawn off does nothing but say why
      await place('width').click({ force: true });
      await until(() => /board/i.test(window.__slNext.bar().words), null, 'a press on Width on a board did not say why');
      if (await $('.menu').count()) throw new Error('Width opened a menu on a board');
      // D: the block's signals, where one stands (next.d/07c-signals-boards.mjs holds them whole); D again puts them out
      await page.keyboard.press('d');
      await lit('used', true, 'D on a block\'s board did not turn on "as it is used"');
      if (!/sl-component=teaser/.test(page.url())) throw new Error(`D on a block's board went to ${page.url()}`);
      await page.keyboard.press('d');
      await lit('used', false, 'D again on a block\'s board did not turn "as it is used" off');
      await $('.nx-panel.open').waitFor({ state: 'detached', timeout: T(5) });
      // C opens the panel here too
      await page.keyboard.press('c');
      await $('.nx-panel.open').waitFor({ timeout: T(5) });
      await lit('changes', true, 'the panel open on a board: Changes is not lit');
      await page.keyboard.press('c');
      await $('.nx-panel.open').waitFor({ state: 'detached', timeout: T(5) });
      // the board's place: the way back to the page (a load, until a board is left in place)
      await Promise.all([page.waitForURL((u) => !/sl-component/.test(u.href), { timeout: T(15) }), place('board').click()]);
    } finally {
      await page.evaluate((sp) => { if (sp) localStorage.setItem('sl:space', sp); else localStorage.removeItem('sl:space'); }, was).catch(() => {});
    }
  });

  await step("D on a page is the signals'; B to its board: D is the signals' there too, in the panel, with no Usage data panel; B is the way back and the way out again", async () => {
    // (twin of the end of run.mjs's step on the keys, FEEDBACK F22: on the board both keys do what they do today)
    const was = await page.evaluate(() => localStorage.getItem('sl:space'));
    await page.evaluate((sp) => localStorage.setItem('sl:space', sp), PAGES_SPACE);
    const blur = () => page.evaluate(() => { document.activeElement?.blur(); document.getElementById('stardust-host')?.shadowRoot.activeElement?.blur(); });
    // the view arrived: by a load, as today (the overlay is added again), or in place, once out and in is there (the document
    // is the same one: the mark set after the last arrival is still on its window, and a move under way has ended)
    const loaded = async () => {
      await page.waitForLoadState('load');
      const same = await page.evaluate(() => window.__nxBarSame === 1).catch(() => false);
      if (!same) await tags(page);
      await $('.nx-bar').waitFor({ timeout: T(15) });
      await page.waitForFunction(() => !window.__slNext.step || !window.__slNext.step().moving, null, { timeout: T(15) });
      await page.evaluate(() => { window.__nxBarSame = 1; });
      await blur();
    };
    try {
      await page.goto(`${API}/blocks`);
      await loaded();
      // D from the page no longer goes to the board: at full size D is the signals', where one stands (next.d/07b-signals.mjs
      // holds them whole). Here: the address stays, "as it is used" is lit, and D again puts it out
      await page.keyboard.press('d');
      await lit('used', true, 'D on the page did not turn on "as it is used"');
      if (/sl-variants/.test(page.url())) throw new Error(`D on the page went to ${page.url()}`);
      await page.keyboard.press('d');
      await lit('used', false, 'D again on the page did not turn "as it is used" off');
      // B from the page: the page's board (a load, as today; in place once out and in is there). Today's Usage data panel
      // is not built there since the signals on boards (next.d/07c-signals-boards.mjs holds them whole)
      await page.keyboard.press('b');
      await page.waitForURL(/sl-variants/, { timeout: T(15) });
      await loaded();
      await page.locator('.sl-cv-bar').waitFor({ timeout: T(20) });
      await lit('board', true, "on the page's board the board is not lit");
      const b = await bar();
      if (!b.off.includes('width') || b.off.includes('used')) throw new Error(`on the page's board the toolbar says ${j(b)}`);
      if (await page.locator('.sl-cv-nav').count()) throw new Error("the page's board built today's Usage data panel");
      // D there turns the signals on and off, where one stands, and "as it is used" is lit while they show
      await lit('used', false, 'on the page\'s board "as it is used" is lit before anything turned it on');
      await page.keyboard.press('d');
      await lit('used', true, 'D on the page\'s board did not turn "as it is used" on');
      if (!/sl-variants/.test(page.url())) throw new Error(`D on the page's board went to ${page.url()}`);
      await page.keyboard.press('d');
      await lit('used', false, 'D again on the page\'s board did not turn "as it is used" off');
      // its place does the same as the key
      await place('used').click();
      await lit('used', true, 'a press on "as it is used" did not turn the signals on');
      await place('used').click();
      await lit('used', false, 'a second press on "as it is used" did not turn them off');
      // B: back to the page (a load, or in place), and from the page to its board again, in place
      await page.keyboard.press('b');
      await page.waitForURL((u) => !/sl-variants/.test(u.href), { timeout: T(15) });
      await loaded();
      await lit('board', false, 'back on the page the board is still lit');
      await page.keyboard.press('b');
      await page.waitForURL(/sl-variants/, { timeout: T(15) });
      await page.locator('.sl-cv-bar').waitFor({ timeout: T(20) });
      await lit('board', true, "B from the page: the board is not lit on the page's board");
      // (the board reads the page's usage data, and this page has no key: said by the board, not a failure here)
      await page.waitForTimeout(1500);
      for (let i = problems.length - 1; i >= 0; i -= 1) if (/^variants\/data: There is no usage data key/.test(problems[i])) problems.splice(i, 1);
    } finally {
      await page.evaluate((sp) => { if (sp) localStorage.setItem('sl:space', sp); else localStorage.removeItem('sl:space'); }, was).catch(() => {});
    }
  });

  try {
    await step('a narrow window: the line folds away and the nine places fit; a wide one with the panel open keeps the line', async () => {
      const p = await context({ width: 700, height: 800 });
      const $p = $in(p);
      await open(p, `${API}/demo?narrow`);
      await $p('.nx-bar').waitFor({ timeout: T(15) });
      const b = await p.evaluate(() => window.__slNext.bar());
      const g = await $p('.nx-bar').evaluate((el) => { const r = el.getBoundingClientRect(); return { x: r.left, right: r.right, say: el.querySelector('.nx-say').getClientRects().length }; });
      if (b.items.join() !== NINE.join() || !b.folded || g.say || g.x < 8 || g.right > 692) throw new Error(`at 700 px: ${j(b)}, the toolbar ${j(g)}`);
      // what the line would say is not lost: it is a toast there
      await p.evaluate(() => window.__slNext.bar.say('Said where the line is folded', 2000));
      const toast = await $p('.toastwrap .toast').textContent({ timeout: T(3) }).catch(() => '');
      if (toast !== 'Said where the line is folded') throw new Error(`with the line folded a passing line is ${j(toast)}`);
      // a state that stands, said where the line is folded: a toast that carries its button, and the button acts
      await p.evaluate(() => { window.__stood = 0; window.__slNext.bar.stand('folded', { html: '⚠ <b>To save, sign in again</b>', button: 'Sign in', run: () => { window.__stood += 1; } }); });
      const act = $p('.toastwrap .toast.act button');
      const label = await act.textContent({ timeout: T(3) }).catch(() => '');
      const words = await $p('.toastwrap .toast').evaluate((el) => el.firstChild.textContent).catch(() => '');
      if (label !== 'Sign in' || words !== '⚠ To save, sign in again') throw new Error(`a standing state with the line folded: ${j({ words, label })}`);
      await act.click();
      if ((await p.evaluate(() => window.__stood)) !== 1) throw new Error("the toast's button did not do what the standing line's button does");
      await p.evaluate(() => window.__slNext.bar.standOff('folded'));
      await p.setViewportSize({ width: 1280, height: 800 });
      await p.waitForFunction(() => !window.__slNext.bar().folded, null, { timeout: T(5) }).catch(() => { throw new Error('at 1280 px the line stayed folded'); });
      await p.keyboard.press('c');
      await $p('.nx-panel.open').waitFor({ timeout: T(5) });
      await p.waitForTimeout(500);
      const w = await p.evaluate(() => { const r = document.getElementById('stardust-host').shadowRoot; const t = r.querySelector('.nx-bar').getBoundingClientRect(); const q = r.querySelector('.nx-panel').getBoundingClientRect(); return { folded: window.__slNext.bar().folded, c: t.left + t.width / 2, right: t.right, panel: q.left }; });
      if (w.folded || !near(w.c, (1280 - 372) / 2, 2) || w.right > w.panel) throw new Error(`at 1280 px with the panel open: ${j(w)}`);
    });

    await step('every place of the toolbar can be reached at 860, 820, 720 and 640 px: the panel open and closed, on a page and on a board, the navigator shut and open', async () => {
      const p = await context({ width: 1440, height: 800 });
      const $p = $in(p);
      const n0 = problems.length;
      // (the seeded pages' space: its page's board is up at once)
      await p.goto(`${API}/demo`);
      await p.evaluate((sp) => localStorage.setItem('sl:space', sp), PAGES_SPACE);
      await open(p, `${API}/blocks?small`);
      await $p('.nx-bar').waitFor({ timeout: T(15) });
      // each place that is drawn, where its middle is: in the window, and the thing a pointer meets there is that place
      const read = () => p.evaluate(() => {
        const host = document.getElementById('stardust-host');
        const r = host.shadowRoot;
        const tb = r.querySelector('.nx-bar');
        const b = tb.getBoundingClientRect();
        const q = r.querySelector('.nx-panel.open');
        const pr = q ? q.getBoundingClientRect() : null;
        const lost = [];
        const names = [];
        for (const x of tb.querySelectorAll('button[data-n]')) {
          if (!x.getClientRects().length) continue;
          names.push(x.dataset.n);
          const c = x.getBoundingClientRect();
          const mx = c.left + c.width / 2;
          const my = c.top + c.height / 2;
          const inside = c.left >= 0 && c.right <= innerWidth && c.top >= 0 && c.bottom <= innerHeight;
          const top = document.elementFromPoint(mx, my);
          const mine = r.elementFromPoint(mx, my);
          if (!inside || top !== host || !(mine === x || x.contains(mine))) lost.push(`${x.dataset.n} at ${Math.round(c.left)}${inside ? '' : ', outside the window'}${top === host ? '' : `, under ${top?.className || top?.localName}`}${mine === x || x.contains(mine) ? '' : `, under ${mine?.className || mine?.localName}`}`);
        }
        const over = !!pr && pr.left < b.right && pr.right > b.left && pr.top < b.bottom && pr.bottom > b.top;
        return { names: names.join(), lost, bar: [Math.round(b.left), Math.round(b.right)], panel: pr ? [Math.round(pr.left), Math.round(pr.top), Math.round(pr.bottom)] : null, over, top: Math.round(b.top), set: host.hasAttribute('data-nx-over'), folded: window.__slNext.bar().folded };
      });
      const panel = async (open) => {
        if ((await p.evaluate(() => window.__slNext.panel().open)) !== open) await p.keyboard.press('c');
        await p.waitForFunction((o) => window.__slNext.panel().open === o, open, { timeout: T(5) });
        await p.waitForTimeout(450);
      };
      const walk = async (where) => {
        for (const w of [860, 820, 720, 640]) {
          await p.setViewportSize({ width: w, height: 800 });
          await p.waitForTimeout(350);
          for (const open of [false, true]) {
            await panel(open);
            const g = await read();
            const what = `${where}, ${w} px, the panel ${open ? 'open' : 'closed'}`;
            if (g.names !== NINE.join()) throw new Error(`${what}: the places drawn are ${g.names}`);
            if (g.lost.length) throw new Error(`${what}: ${g.lost.join('; ')} cannot be reached (the toolbar from ${g.bar[0]} to ${g.bar[1]}, the panel ${j(g.panel)})`);
            if (g.over) throw new Error(`${what}: the panel lies over the toolbar (the toolbar from ${g.bar[0]} to ${g.bar[1]} at ${g.top}, the panel ${j(g.panel)})`);
            // (where the folded toolbar fits beside the panel, 820 px and wider, nothing changed: the panel has its whole height)
            if (open && w >= 820 && (g.set || g.panel[2] !== 788)) throw new Error(`${what}: the panel was moved though the toolbar fits beside it: ${j(g)}`);
            if (open && w < 820 && (!g.set || g.panel[2] > g.top - 4)) throw new Error(`${what}: the panel does not end above the toolbar: ${j(g)}`);
            if (!open && g.set) throw new Error(`${what}: the host still says the panel is over the page`);
            if (w === 720) await p.screenshot({ path: `${OUT}/03a-small-720-${where.replace(/[^a-z]+/g, '-')}-${open ? 'open' : 'closed'}.png` }).catch(() => {});
          }
          await panel(false);
        }
        await p.setViewportSize({ width: 1440, height: 800 });
        await p.waitForTimeout(300);
      };
      await walk('a page');
      // the page's board (in place), its navigator shut, then open
      await p.keyboard.press('b');
      await p.locator('.sl-cv-bar').waitFor({ timeout: T(20) });
      await p.waitForFunction(() => window.__slNext.step().mounted && !window.__slNext.step().moving && !!document.querySelector('.sl-bd-node'), null, { timeout: T(40) }).catch(() => { throw new Error('the page’s board did not come'); });
      await p.waitForTimeout(400);
      const nav = () => p.evaluate(() => { const n = document.querySelector('.nx-nav'); return n ? !n.classList.contains('shut') : null; });
      if ((await nav()) === null) throw new Error('the page’s board has no navigator');
      if (await nav()) await p.locator('.sl-cv-bar .sl-cv-navtg:not(.sl-cv-proptg)').click();
      await p.waitForFunction(() => document.querySelector('.nx-nav').classList.contains('shut'), null, { timeout: T(5) });
      await walk('a board the navigator shut');
      await p.locator('.sl-cv-bar .sl-cv-navtg:not(.sl-cv-proptg)').click();
      await p.waitForFunction(() => !document.querySelector('.nx-nav').classList.contains('shut'), null, { timeout: T(5) });
      await walk('a board the navigator open');
      for (let i = problems.length - 1; i >= n0; i -= 1) if (/no usage data key/.test(problems[i])) problems.splice(i, 1);
    });

    await step("with the switch off: today's toolbar, its menu and its keys, as they are", async () => {
      const p = await context({ api: API_OFF, ui: null });
      const $p = $in(p);
      await open(p, `${API_OFF}/demo`);
      await $p('.bar').waitFor({ timeout: T(15) });
      const s = await p.evaluate(() => {
        const r = document.getElementById('stardust-host').shadowRoot;
        const b = r.querySelector('.bar').getBoundingClientRect();
        return { ui: window.__stardustLive.ui, next: typeof window.__slNext, nx: r.querySelectorAll('.nx-bar').length, h: b.height, under: innerHeight - b.bottom, buttons: [...r.querySelectorAll('.bar button')].filter((x) => x.getClientRects().length).map((x) => x.className.split(' ')[0]) };
      });
      if (s.ui !== 'now' || s.next !== 'undefined' || s.nx || s.h !== 56 || s.under !== 55 || !['ask', 'sel', 'cmt', 'views', 'more', 'x'].every((c) => s.buttons.includes(c))) throw new Error(`today's toolbar: ${j(s)}`);
      const on = (q) => $p(q).evaluate((b) => b.classList.contains('on'));
      const blur = () => p.evaluate(() => { document.activeElement?.blur(); document.getElementById('stardust-host').shadowRoot.activeElement?.blur(); });
      await p.mouse.move(720, 40);
      await blur();
      // V and C switch Select and Comments, on and off
      for (const [key, q, name] of [['v', '.bar .sel', 'Select'], ['c', '.bar .cmt', 'Comments']]) {
        const was = await on(q);
        await p.keyboard.press(key);
        if ((await on(q)) === was) throw new Error(`${key.toUpperCase()} did not switch ${name}`);
        await p.keyboard.press(key);
        if ((await on(q)) !== was) throw new Error(`${key.toUpperCase()} did not switch ${name} back`);
      }
      // the menu, from its button: today's rows, the board with its key, the tour; Escape closes the menu, then Stardust
      await $p('.bar .more').click();
      await $p('.menu [data-a="theme"]').waitFor({ timeout: T(5) });
      const rows = await $p('.menu [data-a]').evaluateAll((els) => els.map((el) => el.dataset.a));
      const words = await $p('.menu').textContent();
      if (!['theme', 'design', 'memory', 'board', 'tour', 'reset'].every((a) => rows.includes(a)) || rows.includes('key') || !/The page's board.*· B/.test(words)) throw new Error(`today's menu: ${j(rows)}`);
      const m = await $p('.menu').evaluate((el) => el.getBoundingClientRect().width);
      const t = await $p('.bar').evaluate((el) => el.getBoundingClientRect().width);
      if (Math.abs(m - t) > 1.5) throw new Error(`today's menu is ${m} px wide, the toolbar ${t}`);
      await p.keyboard.press('Escape');
      const open1 = await p.evaluate(() => getComputedStyle(document.getElementById('stardust-host')).display !== 'none');
      if (await $p('.menu').count() || !open1) throw new Error('Escape with the menu open did not close just the menu');
      // the versions menu, from its button; the person's toast for Save mode is as today (the toast, not a line)
      await $p('.bar .views').click();
      await $p('.menu [data-v=""]').waitFor({ timeout: T(5) });
      await p.keyboard.press('Escape');
      // Reset this page, from the menu: the call is made and the page starts over
      const posted = p.waitForRequest((rq) => rq.method() === 'POST' && new URL(rq.url()).pathname === '/api/reset', { timeout: T(10) });
      await $p('.bar .more').click();
      await $p('.menu [data-a="reset"]').click();
      await posted;
      await p.waitForFunction(() => window.__stardustLive.ready === true, null, { timeout: T(15) });
      await p.keyboard.press('Escape');
      if (await p.evaluate(() => getComputedStyle(document.getElementById('stardust-host')).display !== 'none')) throw new Error('Escape with nothing open did not close Stardust');
    });
  } finally {
    for (const ctx of made) await ctx.close().catch(() => {});
  }
}
