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
// Step 3b: the page at another width, a picture of it over the page.
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const must = (ok, words, seen) => { if (!ok) throw new Error(`${words}: ${JSON.stringify(seen)}`); };
const FIELD = '.nx-ask textarea';
const LINE = '  /* ---------- next: the ground ---------- (docs/NEXT.md) */\n';

export default async (h) => {
  const { T } = h;
  let on = null;
  const step = (label, fn) => h.step(label, async () => { try { await fn(); } catch (e) { await on?.page.screenshot({ path: `${h.OUT}/03b-failed-${label.slice(0, 24).replace(/\W+/g, '-')}.png` }).catch(() => {}); throw e; } });
  const source = await (await fetch(`${h.api}/overlay.js`)).text();
  must(source.split(LINE).length === 2, 'the first piece\'s line, once', null);
  const up = async (where, more = {}) => {
    const x = await h.open(more);
    on = x;
    await x.ctx.addInitScript(() => localStorage.setItem('sl:seen', '1'));
    await x.ctx.route('**/api/variants/data', (r) => r.fulfill({ contentType: 'text/event-stream', body: 'data: {"type":"result"}\n\n' }));
    await x.ctx.route('**/overlay.js', (r) => r.fulfill({ contentType: 'text/javascript; charset=utf-8', body: source.replace(LINE, () => `${LINE}window.t_nx = { save: () => saveToggle(true), saving: () => !!S.save, picture: () => nxSeam('captureScreen'), clean: () => nxSeam('takeBg'), shut: () => nxEach('shut') };\n`) }));
    x.until = (fn, arg) => x.page.waitForFunction(fn, arg, { timeout: T(20) });
    x.bar = () => x.page.evaluate(() => window.__slNext.bar());
    x.ask = () => x.page.evaluate(() => window.__slNext.ask());
    x.press = (n) => x.$(`.nx-bar [data-n=${n}]`).click({ force: true });
    x.choose = async (w) => { await x.press('width'); await x.$(`.menu [data-w="${w}"]`).click(); };
    x.drawn = (w) => x.until((n) => { const s = window.__slNext.width(); return s.w === n && s.drawn && !s.late; }, w);
    x.gone = () => x.until(() => !window.__slNext.width().w && !document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-width'));
    // something asked of the document in the frame
    x.inFrame = (fn, arg) => x.page.evaluate(`((a) => { const f = document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-sheet iframe'); return (${fn})(f.contentDocument, f, a); })(${JSON.stringify(arg ?? null)})`);
    await x.visit(where);
    return x;
  };

  await step('a phone and a tablet from the toolbar: laid out by the site\'s CSS, as tall as the page is there; the page itself not touched', async () => {
    const x = await up('/widths');
    await x.page.evaluate(() => { window.t_mark = {}; });
    const page = () => x.page.evaluate(() => ({ y: scrollY, w: innerWidth, sniffed: window.t_sniffed.filter((n) => n !== 1440).length, cls: document.documentElement.className.replace(/\bsl-\S+/g, '').trim(), errors: window.t_errors, frames: document.querySelectorAll('iframe').length, body: document.body.children.length, mark: !!window.t_mark }));
    const was = await page();
    await x.press('width');
    must(same(await x.$('.menu button').allInnerTexts().then((l) => l.map((t) => t.replace(/\s+/g, ' ').trim())), ['As wide as the window', 'Tablet 768 px wide', 'Phone 390 px wide']) && await x.$('.menu [aria-current]').innerText() === 'As wide as the window', 'the three', await x.$('.menu').innerText());
    await x.page.keyboard.press('Escape');
    await x.choose(390);
    await x.drawn(390);
    const f = await x.inFrame((d, e) => ({ w: e.getBoundingClientRect().width, h: e.getBoundingClientRect().height, tall: d.documentElement.scrollHeight, open: d.querySelector('.open').offsetHeight, cols: getComputedStyle(d.querySelector('.tiles')).gridTemplateColumns.split(' ').length, hidden: getComputedStyle(d.querySelector('.wide-only')).display, h1: d.querySelector('h1').textContent, look: getComputedStyle(d.querySelector('h1')).color }));
    must(f.w === 390 && f.cols === 1 && f.hidden === 'none' && f.h1 === 'Notes at every width' && f.look === 'rgb(20, 60, 90)', 'laid out as on a phone', f);
    must(Math.abs(f.open - 844) < 2 && Math.abs(f.h - f.tall) < 3 && f.h > 1800, 'an opening is one screen of the phone, the frame is as tall as the page', f);
    const b = await x.bar();
    must(b.lit.includes('width') && b.words === 'Phone · 390 wide', 'the toolbar says it', b);
    await x.page.waitForTimeout(250);
    await h.shot('phone', x.page);
    await x.choose(768);
    await x.drawn(768);
    must(await x.inFrame((d) => getComputedStyle(d.querySelector('.tiles')).gridTemplateColumns.split(' ').length) === 2 && (await x.bar()).words === 'Tablet · 768 wide' && await x.$('.nx-width').count() === 1, 'a tablet, in its place', await x.bar());
    const now = await page();
    must(same(now, was), 'the page under it', { was, now });
    await x.choose(0);
    await x.gone();
    must(!(await x.bar()).lit.includes('width') && !/wide/.test((await x.bar()).words), 'as wide as the window', await x.bar());
  });

  await step('a picture: no script runs in it and nothing in it answers a press; what a script drew, filled or would show later is there', async () => {
    const x = await up('/widths');
    await x.until(() => window.t_errors === 1);
    await x.choose(390);
    await x.drawn(390);
    const f = await x.inFrame((d) => ({ scripts: d.querySelectorAll('script, iframe, object, embed').length, filled: getComputedStyle(d.querySelector('.filled')).color, drawn: d.querySelector('#chart').localName, pixel: d.querySelector('#chart').src?.length > 60, late: [...d.querySelectorAll('.late')].map((e) => getComputedStyle(e).opacity).join(''), host: d.querySelectorAll('#stardust-host, [data-sl-chrome]').length, on: d.body.innerHTML.includes('sl-nx') }));
    must(f.scripts === 0 && f.filled === 'rgb(1, 2, 3)' && f.drawn === 'img' && f.pixel && f.late === '111111' && !f.host, 'what is in it', f);
    must(await x.page.evaluate(() => window.t_errors) === 1 && await x.page.locator('.late').last().evaluate((e) => getComputedStyle(e).opacity) === '0', 'a picture\'s onerror ran again, or the page was changed', await x.page.evaluate(() => window.t_errors));
    const r = await x.$('.nx-sheet iframe').boundingBox();
    await x.page.mouse.click(r.x + 150, r.y + 200);
    must((await x.ask()).at === 'bar' && await x.page.evaluate(() => window.t_clicks) === 0 && !(await x.page.evaluate(() => window.__stardustLive.state.threads.length)), 'a press chose something', await x.ask());
    must(/picture of the page/.test((await x.bar()).words), 'a press says what it is', await x.bar());
  });

  await step('it scrolls, the page does not; it opens where one was; the cursor stays out of what it covers', async () => {
    const x = await up('/widths');
    await x.page.evaluate(() => document.querySelectorAll('h3')[1].scrollIntoView({ block: 'start' }));
    const y = await x.page.evaluate(() => scrollY);
    const nth = await x.page.evaluate(() => [...document.querySelectorAll('h1, h3, p, img')].findIndex((e) => e.getBoundingClientRect().height && e.getBoundingClientRect().top >= 0));
    must(y > 300 && nth > 0, 'scrolled', [y, nth]);
    await x.choose(390);
    await x.drawn(390);
    const seen = await x.inFrame((d, e, a) => e.getBoundingClientRect().top + d.querySelectorAll('h1, h3, p, img')[a].getBoundingClientRect().top, nth);
    must(seen >= 0 && seen < 300, 'what was first on the screen', seen);
    const top = () => x.shadow((root) => root.querySelector('.nx-width').scrollTop);
    const before = await top();
    await x.page.mouse.move(700, 400);
    await x.page.mouse.wheel(0, 300);
    await x.page.waitForTimeout(300);
    must(await top() > before && await x.page.evaluate(() => scrollY) === y, 'the wheel', [before, await top()]);
    const mid = await top();
    await x.page.keyboard.press('Home');
    await x.until(() => document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-width').scrollTop === 0);
    must(mid > 0 && await x.page.evaluate(() => scrollY) === y, 'the keyboard', mid);
    await x.page.evaluate(() => document.querySelector('#field').focus({ preventScroll: true }));
    must(await x.page.evaluate(() => document.activeElement.id) === 'stardust-host', 'a field under it took the cursor', null);
    await x.page.keyboard.press('Escape');
    await x.gone();
    must(await x.page.evaluate(() => scrollY) === y, 'the page where it was', await x.page.evaluate(() => scrollY));
  });

  await step('Escape leaves it first, also with a part chosen or a card open; the part and the words typed are kept', async () => {
    const x = await up('/widths');
    await x.press('point');
    await x.page.locator('h1').click();
    await x.until(() => window.__slNext.ask().at === 'part');
    await x.$(FIELD).fill('Larger on a phone');
    await x.choose(390);
    await x.drawn(390);
    const a = await x.ask();
    must(a.at === 'bar' && a.about === 'part' && a.label.length === 1 && await x.$(FIELD).inputValue() === 'Larger on a phone', 'the ask above the toolbar, still about the part', a);
    must(await x.shadow((root) => { const k = root.querySelector('.nx-ask').getBoundingClientRect(); return !!root.elementFromPoint(k.x + 60, k.y + 20)?.closest('.nx-ask'); }), 'the ask is over the picture', null);
    must(await x.shadow((root) => { const s = root.querySelector('.xsel, .xbox')?.getBoundingClientRect(); return !s?.width || !!root.elementFromPoint(s.x + 1, s.y + 1)?.closest('.nx-width, .nx-bar, .nx-ask, .nx-where'); }), 'an outline of the page over the picture', null);
    must(await x.shadow((root) => root.activeElement?.localName) === 'textarea', 'the cursor stays in the ask', null);
    await x.page.keyboard.press('Escape');
    await x.gone();
    must((await x.ask()).at === 'part' && (await x.ask()).about === 'part' && await x.$(FIELD).inputValue() === 'Larger on a phone' && await x.page.evaluate(() => window.__stardustLive.state.visible), 'back at the part', await x.ask());
    await x.$(FIELD).fill('');
    await x.$(FIELD).evaluate((e) => e.blur());
    await x.choose(390);
    await x.drawn(390);
    await x.press('mark');
    await x.page.keyboard.press('Escape');
    must(await x.$('.menu').count() === 0 && (await x.bar()).lit.includes('width'), 'a menu goes first', await x.bar());
    await x.page.keyboard.press('Escape');
    await x.gone();
    // a card open, the cursor in its ask
    await x.page.locator('h1').click();
    await x.until(() => window.__slNext.ask().at === 'part');
    await x.$(FIELD).fill('Make it bolder, zz-bolder');
    await x.page.keyboard.press('Enter');
    await x.until(() => window.__slShown().length === 1 && !Object.keys(window.__stardustLive.state.working).length);
    await x.$(FIELD).fill('And calmer');
    await x.choose(390);
    await x.drawn(390);
    const card = () => x.page.evaluate(() => window.__stardustLive.state.open);
    const open = await card();
    await x.$(FIELD).click();
    must(open && await x.shadow((root) => root.activeElement?.localName) === 'textarea', 'a card open, the cursor in its ask', open);
    await x.page.keyboard.press('Escape');
    await x.gone();
    must(await card() === open && await x.$(FIELD).inputValue() === 'And calmer', 'the card stays open with its words', [await card(), await x.$(FIELD).inputValue()]);
    await x.page.keyboard.press('Escape');
    must(await card() !== open, 'then the card', await card());
  });

  await step('a change that lands while it shows is in it; taken back, too; and what was scrolled to stays', async () => {
    const x = await up('/widths');
    await x.press('point');
    await x.page.locator('h1').click();
    await x.until(() => window.__slNext.ask().at === 'part');
    await x.choose(390);
    await x.drawn(390);
    const weight = () => x.inFrame((d) => getComputedStyle(d.querySelector('h1')).fontWeight);
    const plain = await weight();
    await x.shadow((root) => { root.querySelector('.nx-width').scrollTop = 120; });
    await x.$(FIELD).fill('Make it bolder, zz-bolder');
    await x.page.keyboard.press('Enter');
    await x.until(() => window.__slShown().length === 1 && !Object.keys(window.__stardustLive.state.working).length);
    await x.page.waitForTimeout(300);
    await x.drawn(390);
    await x.until((w) => getComputedStyle(document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-sheet iframe').contentDocument.querySelector('h1')).fontWeight !== w, plain);
    must(await x.$('.nx-sheet iframe').count() === 1 && await x.shadow((root) => root.querySelector('.nx-width').scrollTop) === 120, 'one frame, where it was', await x.$('.nx-sheet iframe').count());
    const [p, r] = [await x.$('.nx-panel').boundingBox(), await x.$('.nx-sheet').boundingBox()];
    must(r.x + r.width <= p.x, 'clear of the panel', { p, r });
    await x.page.waitForTimeout(250);
    await h.shot('with-the-panel', x.page);
    await x.$('.nx-card.open [data-k=undo]').click();
    await x.until((w) => getComputedStyle(document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-sheet iframe').contentDocument.querySelector('h1')).fontWeight === w, plain);
  });

  await step('what counts a visit is not asked for again; a picture of the page is there, and what a small one held open stays as wide', async () => {
    const x = await up('/widths-counted');
    const asked = [];
    x.page.on('request', (r) => { if (/\/pixel/.test(r.url())) asked.push(new URL(r.url()).search); });
    await x.page.evaluate(() => window.t_count());
    await x.until(() => window.t_counted === 3);
    must(asked.length === 3, 'the page itself counts', asked);
    await x.press('point');
    await x.page.locator('h1').click();
    await x.until(() => window.__slNext.ask().at === 'part');
    await x.choose(390);
    await x.drawn(390);
    await x.choose(768);
    await x.drawn(768);
    must(asked.length === 3, 'counted again on a phone and a tablet', asked);
    await x.$(FIELD).fill('Make it bolder, zz-bolder');
    await x.page.keyboard.press('Enter');
    await x.until(() => window.__slShown().length === 1 && !Object.keys(window.__stardustLive.state.working).length);
    await x.page.waitForTimeout(400);
    await x.drawn(768);
    must(asked.length === 3, 'counted again by a change', asked);
    const f = await x.inFrame((d) => ({ photo: d.querySelector('#photo').naturalWidth, held: d.querySelector('#held').getBoundingClientRect().width }));
    must(f.photo === 40 && f.held === 120, 'the page\'s own pictures', f);
  });

  await step('the page under it becomes another without a load: it goes, whether the site or the browser\'s Back did it', async () => {
    const x = await up('/widths');
    await x.page.evaluate(() => { const h1 = document.querySelector('h1'); window.t_go = (to, words) => { history.pushState({}, '', to); h1.textContent = words; }; addEventListener('popstate', () => { h1.textContent = 'The one before'; }); window.t_go('/widths?two', 'The second'); });
    await x.choose(390);
    await x.drawn(390);
    await x.page.evaluate(() => history.back());
    await x.gone();
    must(await x.page.locator('h1').textContent() === 'The one before', 'the page', null);
    await x.choose(390);
    await x.drawn(390);
    await x.page.evaluate(() => window.t_go('/widths?three', 'The third'));
    await x.gone();
  });

  await step('it goes with what it is about: a board, Stardust closed, keeping references; off on a board; twice chosen, one frame', async () => {
    const x = await up('/widths');
    await x.choose(390);
    await x.choose(390);
    await x.drawn(390);
    must(await x.$('.nx-width').count() === 1 && await x.$('.nx-sheet iframe').count() === 1, 'one', null);
    await x.page.keyboard.press('b');
    await x.until(() => window.__slNext.where().view === 'board' && !window.__slNext.moving());
    await x.gone();
    await x.press('width');
    must(await x.$('.menu').count() === 0 && (await x.bar()).off.includes('width'), 'off on a board', await x.bar());
    await x.page.keyboard.press('b');
    await x.until(() => window.__slNext.where().view === 'full' && !window.__slNext.moving());
    await x.choose(768);
    await x.drawn(768);
    await x.page.evaluate(() => window.t_nx.save());
    await x.gone();
    await x.choose(390);
    await x.drawn(390);
    must(!(await x.page.evaluate(() => window.t_nx.saving())), 'keeping references ends as it opens', null);
    const away = await x.page.evaluate(async () => { const el = document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-width'); const p = window.t_nx.picture(); const seen = getComputedStyle(el).visibility; await p; return [seen, getComputedStyle(el).visibility, window.t_nx.clean()]; });
    must(same(away, ['hidden', 'visible', null]), 'out of the way while the tab is pictured, and no clean picture of the page is taken from it', away);
    await x.press('close');
    await x.gone();
    await x.page.evaluate(() => window.__stardustLive.toggle());
    await x.choose(390);
    await x.drawn(390);
    await x.page.evaluate(() => window.t_nx.shut());
    must(await x.$('.nx-width').count() === 0 && !(await x.page.evaluate(() => window.__slNext.width().w)), 'signed out by the host', null);
  });

  await step('in a window narrower than it: it scrolls sideways, the toolbar and the ask stand over it', async () => {
    const x = await up('/widths', { width: 700, height: 800 });
    await x.choose(768);
    await x.drawn(768);
    const s = await x.shadow((root) => { const e = root.querySelector('.nx-width'); e.scrollLeft = 400; return { left: e.scrollLeft, w: root.querySelector('.nx-sheet iframe').getBoundingClientRect().width, page: document.documentElement.scrollLeft }; });
    must(s.left > 60 && s.w === 768 && s.page === 0, 'sideways', s);
    must(await x.shadow((root) => { const b = root.querySelector('.nx-bar').getBoundingClientRect(); return !!root.elementFromPoint(b.x + 20, b.y + 20)?.closest('.nx-bar'); }), 'the toolbar over it', null);
  });
};
