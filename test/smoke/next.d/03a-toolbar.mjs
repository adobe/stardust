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
// Step 3a: the toolbar. The places that never move, what is behind the mark, and the line of words.
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const must = (ok, words, seen) => { if (!ok) throw new Error(`${words}: ${JSON.stringify(seen)}`); };
const LINE = '  /* ---------- next: the ground ---------- (docs/NEXT.md) */\n';
const FIELD = '.nx-ask textarea';
const PLACES = ['mark', 'ask', 'changes', 'point', 'board', 'used', 'new', 'versions', 'close'];
const PUT = 'button.nx-put';

export default async (h) => {
  const { T } = h;
  let on = null;
  const step = (label, fn) => h.step(label, async () => { try { await fn(); } catch (e) { await on?.page.screenshot({ path: `${h.OUT}/03a-failed-${label.slice(0, 24).replace(/\W+/g, '-')}.png` }).catch(() => {}); throw e; } });
  const source = await (await fetch(`${h.api}/overlay.js`)).text();
  must(source.split(LINE).length === 2, 'the first piece\'s line, once', null);
  const EXPOSE = `${LINE}window.t_nx = { say: (...a) => nxBarSay(...a), stand: (k, o) => nxBarStand(k, o), off: (k) => nxBarStandOff(k), changed: () => nxChanged(), nx: () => NX, item: (n) => nxBarItem(n), panel: () => nxPanelToggle(), state: () => S, render: () => render(), theme: (t) => setTheme(t), shut: () => toggle(), who: (o, s, p) => { imsOn = o; imsSigned = s; imsProfile = p; $('.ims').setAttribute('data-t', String(Math.random())); } };\n`;
  const up = async (where, more = {}) => {
    const x = await h.open(more);
    on = x;
    await x.ctx.addInitScript(() => localStorage.setItem('sl:seen', '1'));
    await x.ctx.addInitScript(() => addEventListener('DOMContentLoaded', () => { if (!document.querySelector('main > .section')) document.querySelector('main')?.firstElementChild?.classList.add('section'); }));
    await x.ctx.route('**/api/variants/data', (r) => r.fulfill({ contentType: 'text/event-stream', body: 'data: {"type":"result"}\n\n' }));
    await x.ctx.route('**/overlay.js', (r) => r.fulfill({ contentType: 'text/javascript; charset=utf-8', body: source.replace(LINE, () => EXPOSE) }));
    x.do = (fn, arg) => x.page.evaluate(`(async (a) => (${fn})(window.t_nx, a))(${JSON.stringify(arg ?? null)})`);
    x.bar = () => x.page.evaluate(() => window.__slNext.bar());
    x.place = (n) => x.$(`.nx-bar [data-n=${n}]`);
    x.press = (n) => x.place(n).click({ force: true }); // (a place that is off is pressed too: it says why)
    x.words = async () => (await x.bar()).words;
    x.toasts = () => x.shadow((root) => [...root.querySelectorAll('.toastwrap .toast')].map((e) => e.textContent.trim()));
    x.until = (fn, arg) => x.page.waitForFunction(fn, arg, { timeout: T(20) });
    x.row = (a) => x.$(`.menu [data-a=${a}]`);
    // where each place stands, and the toolbar's own edge: all but its width and the place at its end, which come and go with what it says
    x.at = () => x.shadow((root) => { const b = root.querySelector('.nx-bar').getBoundingClientRect(); return [b.x, b.y, b.height, ...[...root.querySelectorAll('.nx-bar [data-n]:not([data-n=close])')].flatMap((e) => { const r = e.getBoundingClientRect(); return [r.x, r.y, r.width]; })].map((n) => Math.round(n * 2) / 2).join(); });
    // one request on a part, answered: a change
    x.change = async (part, n) => {
      if (!(await x.bar()).lit.includes('point')) await x.press('point');
      await part.click();
      await x.until(() => window.__slNext.ask().at === 'part' || window.__slNext.ask().at === 'panel');
      await x.$(FIELD).fill('Make it bolder, zz-bolder');
      await x.page.keyboard.press('Enter');
      await x.until((k) => window.__slShown().length === k && !Object.keys(window.__stardustLive.state.working).length, n);
      await x.page.keyboard.press('Escape');
      await x.page.keyboard.press('Escape');
    };
    await x.visit(where);
    x.h1 = x.page.locator('.hero h1');
    x.p1 = x.page.locator('.hero p').first();
    return x;
  };

  await step('its places in one order, on the page and on its board; nothing to type in; the older toolbar is not seen', async () => {
    const x = await up('/tall');
    const a = await x.bar();
    must(same(a.items, PLACES) && a.words === '', 'on the page', a);
    must(await x.$('.nx-bar input, .nx-bar textarea').count() === 0 && !(await x.$('.bar').isVisible()), 'to type in, or today\'s', null);
    const where = await x.at();
    await x.press('board');
    await x.until(() => window.__slNext.where().view === 'board' && !window.__slNext.moving());
    const b = await x.bar();
    must(same(b.items, PLACES) && b.lit.includes('board') && !b.off.length && await x.at() === where, 'on the board', [b, where, await x.at()]);
    await x.press('board');
    await x.until(() => window.__slNext.where().view === 'full' && !window.__slNext.moving());
    must(await x.at() === where, 'back on the page', [where, await x.at()]);
    const named = await x.shadow((root) => [...root.querySelectorAll('.nx-bar [data-n]')].map((e) => [e.getAttribute('aria-label'), e.dataset.key || '']));
    must(named.every(([l]) => l) && same(named.map((n) => n[1]), ['', '⌘K', 'C', 'V', 'B', 'D', '', '', 'Esc']), 'each named, with its key', named);
  });

  await step('Select is one button, on or off, and V does the same; off, a click is the page\'s own; its tooltip says what a click does and what a press changes', async () => {
    const x = await up('/demo');
    const lit = async () => (await x.bar()).lit.includes('point');
    const says = () => x.place('point').getAttribute('data-does');
    must(await lit() && /^On: a click selects a part of the page\. Press to use links and menus\.$/.test(await says()), 'on', await says());
    await x.press('point');
    must(!(await lit()) && await x.words() === '' && /^Off: links and menus work as for a visitor\. Press to select parts\.$/.test(await says()), 'off', [await x.bar(), await says()]);
    await x.h1.click();
    must((await x.page.evaluate(() => window.__slNext.ask())).at === 'bar', 'a click chose a part', null);
    await x.page.keyboard.press('v');
    must(await lit(), 'V', await x.bar());
    await x.h1.click();
    await x.until(() => window.__slNext.ask().at === 'part');
    await x.press('point');
    await x.until(() => window.__slNext.ask().at === 'bar');
    must(!(await lit()), 'off lets the part go', await x.bar());
  });

  await step('the number of parts that are changed stands on Changes', async () => {
    const x = await up('/demo');
    const num = () => x.$('.nx-bar .nx-num').evaluate((e) => (e.hidden ? null : e.textContent));
    must(await num() === null, 'none yet', await num());
    await x.change(x.h1, 1);
    must(await num() === '1' && /1 change on this page/.test(await x.place('changes').getAttribute('aria-label')), 'one', await num());
    await h.shot('count', x.page);
  });

  await step('the keys are as they were: B, C, V, D, ⌘K, Escape; a place does what its key does', async () => {
    const x = await up('/demo');
    for (const go of [() => x.page.keyboard.press('c'), () => x.press('changes')]) {
      await go();
      must((await x.bar()).lit.includes('changes') && await x.$('.nx-panel.open').count() === 1, 'the panel', await x.bar());
      await go();
      must(!(await x.bar()).lit.includes('changes') && await x.$('.nx-panel.open').count() === 0, 'closed', await x.bar());
    }
    // how the page is used: never off on a page; one with no visits says so in the panel (step 7)
    must(!(await x.bar()).off.includes('used') && await x.place('used').getAttribute('data-key') === 'D', 'its place is on', await x.bar());
    for (const go of [() => x.page.keyboard.press('d'), () => x.press('used')]) {
      await go();
      await x.until(() => /no usage data yet/.test(document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-panel.open')?.innerText || ''));
      must((await x.bar()).lit.includes('used') && (await x.page.evaluate(() => window.__slNext.where().view)) === 'full', 'how it is used, where one stands', await x.bar());
      await go();
      must(!(await x.bar()).lit.includes('used') && await x.$('.nx-panel.open').count() === 0, 'and off', await x.bar());
    }
    await x.page.keyboard.press('Meta+k');
    must(await x.shadow((root) => !!root.activeElement?.closest('.nx-ask')), '⌘K', null);
    await x.page.keyboard.press('Escape');
    await x.press('close');
    await x.until(() => !window.__stardustLive.state.visible);
    must(!(await x.$('.nx-bar').isVisible()), 'closed', null);
  });

  await step('behind the mark: over the ask, which stays; the theme, what the toolbar says, the memory; no place of its own in it', async () => {
    const x = await up('/demo');
    await x.$(FIELD).fill('Half a thought');
    await x.press('mark');
    const [m, k, b] = await Promise.all(['.menu', '.nx-ask', '.nx-bar'].map((q) => x.$(q).boundingBox()));
    must(m.y + m.height <= k.y && k.y + k.height <= b.y && await x.place('mark').getAttribute('aria-expanded') === 'true', 'the menu, the ask, the toolbar', { m, k, b });
    const rows = await x.shadow((root) => [...root.querySelectorAll('.menu > [data-a]')].map((e) => e.dataset.a));
    must(['key', 'theme', 'memory', 'reset', 'close'].every((r) => rows.includes(r)) && !rows.some((r) => ['improve', 'board', 'split', 'wall', 'ask', 'comments', 'tour'].includes(r)), 'its rows', rows);
    await h.shot('mark', x.page);
    await x.row('theme').click();
    must(await x.page.evaluate(() => document.querySelector('#stardust-host').className === 't-light'), 'the light theme', null);
    await x.press('mark');
    must(await x.row('theme').getAttribute('aria-checked') === 'false', 'said as a switch', null);
    await x.row('theme').click();
    await x.press('mark');
    await x.row('key').click();
    const says = await x.$('.menu.nx-key').innerText();
    must(['Ask', 'New', 'Board', 'Select', 'Usage Data', 'Changes', 'Versions', '(B)', '(V)', '(C)', '(D)'].every((w) => says.includes(w)), 'what the toolbar says', says);
    const [c, k2] = [await x.$('.menu').boundingBox(), await x.$('.nx-ask').boundingBox()];
    must(Math.abs(c.width - 500) < 2 && c.y + c.height <= k2.y && c.y >= 8, 'its card', { c, k2 });
    await h.shot('says', x.page);
    await x.$(FIELD).click();
    must(await x.$('.menu').count() === 0 && await x.$(FIELD).inputValue() === 'Half a thought', 'a press in the ask closes it, its words are there', null);
    await x.press('mark');
    await x.press('mark');
    must(await x.$('.menu').count() === 0 && await x.place('mark').getAttribute('aria-expanded') === 'false', 'pressed again', null);
    await x.press('mark');
    await x.press('versions');
    must(await x.$('.menu').count() === 1 && await x.$('.menu [data-v]').count() === 1 && await x.place('mark').getAttribute('aria-expanded') === 'false', 'one menu at a time', null);
    await x.page.keyboard.press('Escape');
    must(await x.$('.menu').count() === 0 && await x.$('.nx-bar').isVisible(), 'Escape takes the menu only', null);
    // opened while the ask is still coming in above the toolbar: where it will stand counts
    await x.h1.click();
    await x.until(() => window.__slNext.ask().at === 'part');
    await x.shadow((root) => { const s = document.createElement('style'); s.textContent = '.nx-ask.in{animation-duration:9s!important}'; root.append(s); });
    await x.page.keyboard.press('Escape');
    await x.until(() => window.__slNext.ask().at === 'bar');
    await x.press('mark');
    const early = await x.$('.menu').boundingBox();
    await x.shadow((root) => root.querySelector('.nx-ask').getAnimations().forEach((e) => e.finish()));
    const there = await x.$('.nx-ask').boundingBox();
    must(Math.abs(early.y + early.height + 10 - there.y) < 1, 'over the ask as it will stand', { early, there });
  });

  await step('at rest the line says nothing: how much is changed stands in the address, true to what is undone', async () => {
    const x = await up('/demo');
    await x.press('point');
    must(await x.words() === '' && same(await x.do((n) => n.changed()), { n: 0, last: '' }), 'nothing changed', await x.bar());
    await x.change(x.h1, 1);
    await x.change(x.h1, 2);
    await x.change(x.p1, 3);
    must(await x.words() === '' && (await x.do((n) => n.changed())).n === 2, 'two parts, and no words', [await x.bar(), await x.do((n) => n.changed())]);
    if (!(await x.bar()).lit.includes('changes')) await x.press('changes');
    await x.$('.nx-card').first().click();
    await x.$('.nx-card.open [data-k=undo]').click();
    await x.until(() => window.__slShown().length < 3);
    must(await x.words() !== '2 parts changed', 'nor after an undo', await x.words());
  });

  await step('a change that is on is counted whatever became of its comment: resolved, or one of usage data', async () => {
    const x = await up('/demo');
    await x.change(x.h1, 1);
    const kind = (k) => x.do((n, v) => { n.state().threads[0].kind = v; n.render(); }, k);
    await kind('issue');
    must((await x.do((n) => n.changed().n)) === 1, 'a finding asked about and answered', await x.bar());
    await kind('designer');
    const resolved = (v) => x.do((n, r) => { n.state().threads[0].resolved = r; n.render(); }, v);
    await resolved(true);
    must((await x.do((n) => n.changed().n)) === 1, 'resolved, its change on', await x.bar());
    if (!(await x.bar()).lit.includes('changes')) await x.press('changes');
    const empty = () => x.$('.nx-empty').first();
    must(await x.$('.nx-card').count() === 0 && await empty().isVisible() && await empty().innerText() === 'Changes from resolved comments are on.', 'the panel', await empty().innerText());
    await x.do((n) => { const s = n.state(); s.threads = []; n.render(); });
    must(await empty().isVisible() && await empty().innerText() === 'Nothing is changed on this page yet.', 'with no comment', await empty().innerText());
  });

  await step('until the server has answered, the usage data is looked for: neither the place nor D says that there is none', async () => {
    const x = await h.open();
    on = x;
    let go;
    const held = new Promise((r) => { go = r; });
    await x.ctx.addInitScript(() => localStorage.setItem('sl:seen', '1'));
    await x.ctx.route('**/api/identify', async (r) => { await held; await r.continue(); });
    await x.page.goto(`${x.api}/demo`);
    for (const f of ['capture.js', 'overlay.js']) await x.page.addScriptTag({ url: `${x.api}/${f}` });
    const used = x.$('.nx-bar [data-n=used]');
    await used.waitFor();
    must(!(await x.page.evaluate(() => window.__stardustLive.ready)), 'not known yet', null);
    const words = () => x.page.evaluate(() => window.__slNext.bar().words);
    await used.click();
    must(/^Looking for this page's usage data/.test(await words()), 'the place says so', await words());
    await x.page.keyboard.press('d');
    must(/^Looking for this page's usage data/.test(await words()), 'D too', await words());
    go();
    await x.ready();
    await used.click();
    must(await x.page.evaluate(() => !!window.__slNext.signals()), 'and it opens once the page is known', null);
  });

  await step('nothing that comes or goes moves a place under the pointer: words, a small button, the panel, a menu; at 1,440, 1,024 and 700 wide', async () => {
    const x = await up('/demo');
    for (const width of [1440, 1024, 700]) {
      await x.page.setViewportSize({ width, height: 900 });
      await x.page.waitForTimeout(200);
      await x.$('.nx-bar [data-n=mark]').hover(); // (away from it, it may go left to make room for words)
      await x.page.waitForTimeout(400);
      const was = await x.at();
      const stay = async (what) => { const now = await x.at(); must(now === was, `${what}, at ${width}`, { was, now }); };
      await x.do((n) => n.say('Saved as a version'));
      await stay('a passing line');
      await x.do((n) => n.stand('save', { html: 'Three of the pages of this site could not be saved', button: 'Try again' }));
      await stay('a state with its button');
      await x.press('changes');
      await x.page.waitForTimeout(350);
      await stay('the panel open, the pointer on its place');
      await x.page.mouse.move(5, 300);
      await x.page.waitForTimeout(500);
      const [p, b, put] = [await x.$('.nx-panel').boundingBox(), await x.$('.nx-bar').boundingBox(), await x.$(PUT).boundingBox()];
      must(p.x >= b.x + b.width || p.y + p.height <= b.y, `the panel over the toolbar, at ${width}`, { p, b });
      must(put.x > b.x && put.x + put.width < b.x + b.width && b.x >= 0 && b.x + b.width <= width, `the button inside it, at ${width}`, { put, b });
      if (width === 1024) await h.shot('narrow-panel', x.page);
      await x.do((n) => n.off('save'));
      await x.page.waitForTimeout(900);
      await stay('put right');
      await x.press('point');
      await stay('Select off');
      await x.press('point');
      await x.press('versions');
      await stay('a menu');
      await x.page.keyboard.press('Escape');
      await x.press('changes');
      await x.page.waitForTimeout(350);
      await stay('the panel closed');
    }
    await x.page.setViewportSize({ width: 560, height: 800 });
    await x.do((n) => n.stand('save', { html: 'Three of the pages could not be saved', button: 'Try again' }));
    await x.page.waitForTimeout(200);
    const b = await x.$('.nx-bar').boundingBox();
    must(b.x >= 0 && b.x + b.width <= 560 && same((await x.bar()).items, PLACES) && await x.$(PUT).isVisible() && /could not be saved/.test(await x.$(PUT).getAttribute('aria-label')), 'a narrow window: all of them, and the button', [b, await x.bar()]);
  });

  await step('with nothing to say the toolbar ends after its places, in the middle; it opens to the right for words, in one gentle move, and closes again', async () => {
    const x = await up('/demo');
    const size = () => x.shadow((root) => { const b = root.querySelector('.nx-bar').getBoundingClientRect(); return { x: b.x, w: b.width, mid: b.x + b.width / 2, room: root.querySelector('.nx-room').offsetWidth }; });
    if (!(await x.bar()).lit.includes('point')) await x.press('point');
    await x.page.mouse.move(5, 300);
    await x.page.waitForTimeout(900);
    const rest = await size();
    must(rest.room === 0 && rest.w < 640 && Math.abs(rest.mid - 720) <= 1 && !(await x.words()), 'at rest', rest);
    await h.shot('toolbar-rest', x.page);
    await x.do((n) => n.say('Saved as a version'));
    await x.page.waitForTimeout(100);
    const part = await size();
    await x.page.waitForTimeout(500);
    const said = await size();
    must(part.w > rest.w && part.w < said.w && Math.abs(said.w - rest.w - 261) <= 1 && Math.abs(said.x - rest.x) <= 1 && Math.abs(part.x - rest.x) <= 1, 'it opens to the right, on its way first', { rest, part, said });
    await h.shot('toolbar-says', x.page);
    // the pointer on it: it stays as it is until it has left
    await x.do((n) => n.stand('t', { html: 'Something stands' }));
    await x.place('close').hover();
    await x.do((n) => n.off('t'));
    await x.page.waitForTimeout(700);
    must((await size()).w === said.w, 'the pointer on its last place', await size());
    await x.page.mouse.move(5, 300);
    await x.page.waitForTimeout(800);
    must(JSON.stringify(await size()) === JSON.stringify(rest), 'as it was', await size());
    // someone who asked for less motion sees none
    await x.page.emulateMedia({ reducedMotion: 'reduce' });
    await x.do((n) => n.say('Saved as a version'));
    must((await size()).w === said.w, 'at once', await size());
  });

  await step('a passing line stays long enough and is heard; what it covers comes back; the pointer on it holds it', async () => {
    const x = await up('/demo');
    await x.press('point');
    must(await x.shadow((root) => root.querySelector('.nx-words').getAttribute('role')) === 'status' && await x.shadow((root) => root.querySelector('.toastwrap').getAttribute('role')) === 'status', 'heard', null);
    await x.do((n) => n.say('Saved as a version', 100));
    await x.page.waitForTimeout(3500);
    must(await x.words() === 'Saved as a version' && !(await x.toasts()).length, 'after 3.5 s, though less was asked for', await x.words());
    await x.$('.nx-say').hover();
    await x.page.waitForTimeout(1500);
    must(await x.words() === 'Saved as a version', 'held under the pointer', await x.words());
    await x.page.mouse.move(300, 300);
    await x.until(() => window.__slNext.bar().words === '');
    await x.do((n) => n.say(`Words much too long for the line, ${'so they are said where there is the room for all of them '.repeat(2)}`));
    must(await x.words() === '' && (await x.toasts()).length === 1, 'too long for the line: whole, over the page', [await x.words(), await x.toasts()]);
  });

  await step('a state stands until it is put right; nothing said meanwhile is lost, and neither is the state', async () => {
    const x = await up('/demo');
    await x.press('point');
    await x.do((n) => n.say('Saved as a version'));
    await x.do((n) => { window.t_ran = 0; n.stand('signin', { html: 'Sign in to save', button: 'Sign in', run: () => { window.t_ran += 1; } }); });
    must(await x.words() === 'Sign in to save' && (await x.toasts()).includes('Saved as a version'), 'a line cut short is said again', [await x.words(), await x.toasts()]);
    await x.do((n) => n.say('Copied'));
    must(await x.words() === 'Sign in to save' && (await x.toasts()).includes('Copied'), 'said beside it', [await x.words(), await x.toasts()]);
    await x.do((n) => { n.stand('later', { html: 'A second state' }); n.stand('signin', { html: 'Sign in to save', button: 'Sign in', run: () => { window.t_ran += 1; } }); });
    must(await x.words() === 'Sign in to save' && (await x.bar()).button === 'Sign in', 'the first holds the line', await x.bar());
    await h.shot('stands', x.page);
    await x.shadow((root) => root.querySelector('button.nx-put').click());
    must(await x.page.evaluate(() => window.t_ran) === 0, 'a script\'s press ran it', null);
    await x.$(PUT).click();
    must(await x.page.evaluate(() => window.t_ran) === 1, 'a press runs it', null);
    await x.do((n) => n.off('signin'));
    must(await x.words() === 'A second state' && (await x.bar()).button === null, 'then the next', await x.bar());
    await x.do((n) => n.off('later'));
    must(await x.words() === '', 'put right', await x.bar());
    await x.do((n) => n.stand('x', { html: 'Stands' }));
    await x.do((n) => n.shut());
    await x.do((n) => n.shut());
    must(await x.words() === 'Stands', 'closed and opened again', await x.words());
  });

  await step('moved by its mark, from four pixels on; back where it was by a double press; there after a reload', async () => {
    const x = await up('/demo');
    const box = () => x.$('.nx-bar').boundingBox();
    const first = await box();
    const grab = async (dx, dy) => { const b = await x.place('mark').boundingBox(); const [px, py] = [b.x + b.width / 2, b.y + b.height / 2]; await x.page.mouse.move(px, py); await x.page.mouse.down(); await x.page.mouse.move(px + dx, py + dy, { steps: 5 }); await x.page.mouse.up(); };
    await grab(2, 2);
    must(same(await box(), first) && await x.$('.menu').count() === 1, 'a hand that shakes: a press', [first, await box()]);
    await x.page.keyboard.press('Escape');
    await grab(-120, -300);
    const second = await box();
    must(Math.abs(second.x - first.x + 120) < 2 && Math.abs(second.y - first.y + 300) < 2 && await x.$('.menu').count() === 0, 'moved, and no menu', [first, second]);
    await x.visit('/demo');
    must(Math.abs((await box()).x - second.x) < 2 && Math.abs((await box()).y - second.y) < 2, 'after a reload', [second, await box()]);
    await grab(-3000, -3000);
    const corner = await box();
    must(corner.x >= 0 && corner.y >= 0, 'never out of the window', corner);
    await x.place('mark').dblclick();
    must(same(await box(), first) && await x.page.evaluate(() => localStorage.getItem('sl:barpos')) === null, 'back', [first, await box()]);
  });

  await step('with the keyboard: every place in order with its ring, a menu entered, walked and left where one was', async () => {
    const x = await up('/demo');
    await x.page.keyboard.press('v');
    await x.place('mark').focus();
    const seen = [];
    for (let i = 0; i < PLACES.length; i += 1) {
      seen.push(await x.shadow((root) => { const e = root.activeElement; const c = getComputedStyle(e); return [e.dataset.n, e.matches(':focus-visible') && c.outlineStyle === 'solid' && parseFloat(c.outlineWidth) >= 2]; }));
      await x.page.keyboard.press('Tab');
    }
    must(same(seen, PLACES.map((n) => [n, true])), 'the order and the rings', seen);
    await x.place('mark').focus();
    await x.page.keyboard.press('Enter');
    const at = () => x.shadow((root) => root.activeElement?.dataset.a || root.activeElement?.dataset.n || null);
    must(await at() === 'guide', 'into the menu', await at());
    await x.page.keyboard.press('ArrowDown');
    must(await at() === 'key', 'down', await at());
    await x.page.keyboard.press('ArrowUp');
    await x.page.keyboard.press('ArrowUp');
    must(await at() === 'close', 'round from the first to the last', await at());
    await x.page.keyboard.press('Escape');
    must(await at() === 'mark' && await x.$('.menu').count() === 0, 'back on the mark', await at());
    await x.press('board');
    await x.until(() => window.__slNext.where().view === 'board' && !window.__slNext.moving());
    await x.do((n) => { n.nx().draft = { id: 'x', name: 'x', kind: 'draft' }; n.render(); });
    must((await x.bar()).off.includes('new'), 'off at a draft', await x.bar());
    await x.place('new').focus();
    await x.page.keyboard.press('Enter');
    await x.until(() => /go back to the board first/i.test(`${window.__slNext.bar().words} ${document.querySelector('#stardust-host').shadowRoot.querySelector('.toastwrap').innerText}`)); // (a place that is off is reached, and says why)
    await x.do((n) => { n.nx().draft = null; });
  });

  await step('who is signed in, behind the mark; a name is only text', async () => {
    const x = await up('/demo');
    must((await x.bar()).person.state === 'none', 'no sign-in here: no row', await x.bar());
    const open = async () => { await x.press('mark'); const t = await x.$('.menu .nx-who').innerText().catch(() => null); return t; };
    await x.do((n) => n.who(true, false, null));
    must(/^Not signed in/.test(await open()) && await x.$('.menu [data-a=in]').count() === 1, 'signed out', await x.bar());
    await x.do((n) => n.who(true, true, { displayName: '<img src=x onerror="window.t_bad=1">Ada', email: 'ada@example.com' }));
    await x.until(() => /Signed in as/.test(document.querySelector('#stardust-host').shadowRoot.querySelector('.menu .nx-who')?.textContent));
    const says = await x.$('.menu .nx-who').innerText();
    must(/<img src=x/.test(says) && /ada@example\.com/.test(says) && await x.$('.menu .nx-who img').count() === 0 && !(await x.page.evaluate(() => window.t_bad)), 'signed in, while the menu is open', says);
    must(await x.$('.menu [data-a=out]').count() === 1, 'a way out', null);
  });

  await step('reset: the page as it was, nothing left on the line or in the panel', async () => {
    const x = await up('/demo');
    await x.change(x.h1, 1);
    x.page.on('dialog', (d) => d.accept());
    // (a request for a board of ideas that never began has a card too)
    await x.do((n) => { n.nx().runUnsent.push({ id: 'run:t1', createdAt: new Date().toISOString(), lines: [{ html: 'Tall' }], args: { text: 'Three ideas' }, kind: 'ideas', text: 'Three ideas', why: 'It did not begin' }); n.render(); });
    if (!(await x.bar()).lit.includes('changes')) await x.press('changes');
    await x.until(() => document.querySelector('#stardust-host').shadowRoot.querySelectorAll('.nx-card').length === 2);
    await x.press('mark');
    await x.row('reset').click();
    await x.until(() => !window.__slShown().length && !window.__stardustLive.state.threads.length);
    must(!/changed/.test(await x.words()) && await x.$('.nx-card').count() === 0, 'nothing left', await x.bar());
  });

  await step('versions and boards turned off on a site: one place less, and one that says why', async () => {
    const x = await up('/demo');
    await x.do((n) => { n.state().off = new Set(['versions', 'variants']); n.render(); });
    const b = await x.bar();
    must(!b.items.includes('versions') && b.off.includes('board'), 'the places', b);
    must(await x.do((n) => n.item('versions')) === null, 'nothing opens from a place that is not there', null);
    for (const go of [() => x.press('board'), () => x.page.keyboard.press('b')]) {
      await x.do((n) => n.say(''));
      await go();
      must(await x.words() === 'Boards are turned off here' && !/sl-variants/.test(x.page.url()), 'why', [await x.words(), x.page.url()]);
    }
  });

  await step('at rest it asks for nothing and draws nothing again', async () => {
    const x = await up('/demo');
    await x.page.mouse.move(4, 4);
    await x.page.waitForTimeout(600);
    const asked = [];
    x.page.on('request', (r) => asked.push(new URL(r.url()).pathname));
    const n = await x.shadow(async (root) => { let k = 0; const mo = new MutationObserver((l) => { k += l.length; }); mo.observe(root.querySelector('.nx-bar'), { subtree: true, childList: true, attributes: true, characterData: true }); for (let i = 0; i < 5; i += 1) { window.t_nx.render(); await new Promise((ok) => { setTimeout(ok, 150); }); } mo.disconnect(); return k; });
    must(n === 0 && !asked.filter((p) => p !== '/api/t').length, 'five draws with nothing new', [n, asked]);
    await x.do((q) => { q.theme('light'); q.stand('save', { html: 'Two pages are not saved', button: 'Save them' }); });
    await x.page.waitForTimeout(200);
    await h.shot('light', x.page);
  });
};
