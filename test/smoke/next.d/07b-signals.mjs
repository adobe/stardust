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
// The signals at full size (docs/NEXT.md, "the signals"): "as it is used" on the toolbar and D show the page as it is used, where
// one stands: the panel's second face and the marks on the page, no card over the page, no page load. Every figure drawn is the
// server's: the steps read what is on screen and set it against the data view the server checked and kept. Never a zero for what
// is not known; too few visits, or none, are said in words. A part selected; the flow at 640 px; a suggested action ticked and
// nothing made; a file among the sources; evidence skills; the keys; and, with the switch off, today's usage tool as it is.
// window.__slNext.signals() says what the signals show.
//
// The smoke's server has no usage data key, so the page's data view is given here: a made-up view is sent to the server's own
// variants/data/keep (which checks it, trims it and keeps it with its findings, as it does for a view the extension read), and
// what the server answers is what the page's read of variants/data is given. With no view set the read answers as the server
// does with no key.
const VIEW = {
  facts: {
    views: 8200, days: 30, sampled: 412, bounce: 0.46, unplaced: 0.05,
    devices: [{ device: 'mobile', share: 0.71 }, { device: 'desktop', share: 0.29 }],
    does: [{ key: 'left', share: 0.46 }, { key: 'clicked', share: 0.0854 }, { key: 'went', share: 0.4546 }],
    channels: [{ name: 'Google search', share: 0.5 }, { name: 'direct visits', share: 0.3334 }, { name: '<b>news</b>letter', share: 0.1586 }, { name: 'other sources', share: 0.008 }],
  },
  flow: {
    links: [{ source: 'from Google search', target: 'left without a click', value: 0.26 }, { source: 'from Google search', target: 'clicked in hero', value: 0.2 }, { source: 'clicked in hero', target: 'to /apply', value: 0.32 }],
    paths: [
      { from: 'from Google search', did: 'left without a click', to: null, by: 'Google search', value: 0.26 },
      { from: 'from Google search', did: 'clicked in hero', to: 'to /apply', by: 'Google search', value: 0.2 },
      { from: 'from Google search', did: 'clicked in cards', to: 'to /one', by: 'Google search', value: 0.04 },
      { from: 'from direct visits', did: 'left without a click', to: null, by: 'direct visits', value: 0.15 },
      { from: 'from direct visits', did: 'clicked in hero', to: 'to /apply', by: 'direct visits', value: 0.12 },
      { from: 'from direct visits', did: 'clicked in hero', to: 'to this page', by: 'direct visits', value: 0.0634 },
      { from: 'from <b>news</b>letter', did: 'left without a click', to: null, by: '<b>news</b>letter', value: 0.05 },
      { from: 'from <b>news</b>letter', did: 'clicked in hero', to: 'to /learn', by: '<b>news</b>letter', value: 0.0866 },
      { from: 'from <b>news</b>letter', did: 'clicked in quote', to: 'to this page', by: '<b>news</b>letter', value: 0.022 },
      { from: 'from other sources', did: 'clicked in cards', to: 'to other pages', by: 'other sources', value: 0.008 },
    ],
  },
  sections: [
    { block: 'hero', at: 0, text: 'A place to start', saw: 1, clicked: 0.47, devices: { mobile: { saw: 1, clicked: 0.41, sampled: 290 }, desktop: { saw: 1, clicked: 0.62, sampled: 122 } },
      targets: [{ to: '/apply', text: 'Apply now', share: 0.32 }, { to: '/learn', text: 'Learn <i>more</i>', share: 0.08 }],
      dead: [{ part: 'picture', selector: 'img" onerror="window.__pwned=1', share: 0.23, views: 0.06 }] },
    { block: 'cards', at: 1, text: 'Three ways', saw: 0.38, most: 0.46, clicked: 0.05, devices: { mobile: { saw: 0.36, clicked: 0.05, sampled: 290 }, desktop: { saw: 0.43, clicked: 0.05, sampled: 122 } }, targets: [{ to: '/one', text: 'One', share: 0.05 }] },
    { block: 'quote', at: 2, text: 'A quote.', saw: null, clicked: 0.02, devices: {} },
    { block: 'faq', at: 3, text: 'Questions', saw: 0.12, clicked: 0, devices: {} },
  ],
  groups: [],
};

export default async function signals({ browser, page, $, step, problems, before, watch, open, tags, shut, API, API_OFF, OUT, T, PAGES_SPACE }) {
  const j = (x) => JSON.stringify(x);
  const sig = (p = page) => p.evaluate(() => window.__slNext.signals());
  const until = (fn, arg, what, p = page) => p.waitForFunction(fn, arg, { timeout: T(10) }).catch(async () => { throw new Error(`${what}: ${j(await sig(p))}`); });
  const place = (n) => $(`.nx-bar [data-n="${n}"]`);
  const forget = (n0) => { for (let i = problems.length - 1; i >= n0; i -= 1) if (/no usage data key/.test(problems[i])) problems.splice(i, 1); };
  // the page's read of its data view: what the server kept of `view`, or the server's own "no key"
  // (fail: the read fails instead: 'http' an answer of 502, 'event' an error said in the stream, 'abort' no answer at all)
  const state = { view: null, kept: null, reads: 0, fail: null };
  const serve = (p) => p.route(`${new URL(p.url() === 'about:blank' ? API : p.url()).origin}/api/variants/data`, async (rt) => {
    state.reads += 1;
    const body = JSON.parse(rt.request().postData() || '{}');
    const sse = (ev) => rt.fulfill({ status: 200, contentType: 'text/event-stream', body: `data: ${JSON.stringify(ev)}\n\n` });
    if (state.fail === 'http') return rt.fulfill({ status: 502, contentType: 'application/json', body: JSON.stringify({ error: 'The usage data could not be reached (HTTP 502).' }) });
    if (state.fail === 'event') return sse({ type: 'error', message: 'The usage data service timed out.' });
    if (state.fail === 'abort') return rt.abort('failed');
    if (!state.view) return sse({ type: 'error', code: 'nokey', domain: '127.0.0.1', message: 'There is no usage data key for 127.0.0.1 yet.' });
    const r = await p.request.post(`${API}/api/variants/data/keep`, { data: { url: body.url, space: body.space, sess: body.sess, data: state.view } });
    const kept = await r.json();
    if (!kept.data) throw new Error(`the server did not keep the view: ${j(kept)}`);
    state.kept = kept.data;
    return sse({ type: 'data', data: kept.data });
  });
  const SPACE = 'sp_smokesignals';
  let space0 = null;
  const fresh = async (address, view = VIEW) => {
    state.view = view;
    state.kept = null;
    await page.goto(`${API}/demo`);
    const was = await page.evaluate((sp) => { const w = localStorage.getItem('sl:space'); localStorage.setItem('sl:space', sp); localStorage.setItem('sl:theme', 'dark'); return w; }, SPACE);
    if (space0 === null) space0 = was || '';
    await open(page, address);
    await $('.nx-bar').waitFor({ timeout: T(15) });
  };
  const back = async () => {
    if (space0 === null) return;
    await page.evaluate((sp) => { if (sp) localStorage.setItem('sl:space', sp); else localStorage.removeItem('sl:space'); }, space0).catch(() => {});
  };
  const read = (what) => until(() => { const s = window.__slNext.signals(); return s.on && !s.reading && !s.work; }, null, what);

  const blur = (p = page) => p.evaluate(() => { document.activeElement?.blur(); document.getElementById('stardust-host')?.shadowRoot.activeElement?.blur(); });
  const toasts = () => $('.toastwrap .toast').evaluateAll((els) => els.map((el) => el.textContent.trim()));
  const lit = (name, on, what) => until(([n, o]) => window.__slNext.bar().lit.includes(n) === o, [name, on], what);
  const off = (what) => until(() => !window.__slNext.signals().on && !document.querySelector('[data-nx-sg]'), null, what);
  const sum = (a) => a.reduce((x, y) => x + y, 0);
  const whole = (c, what) => { if (Math.abs(sum(c) - 100) > 0.051) throw new Error(`${what} adds to ${sum(c)}: ${j(c)}`); };
  // what is drawn against the server's share: the same number, at the precision drawn (never further off than half a point)
  const same = (drawn, share, what) => { if (Math.abs(drawn - share * 100) > 0.5) throw new Error(`${what}: ${drawn}% is drawn, the server gave ${share}`); };
  const zero = (text, what) => { if (/(^|[^\d.,])0(\.0+)?%/.test(text)) throw new Error(`${what} says a zero: ${text}`); };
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
  const made = [];
  const context = async ({ api = API, ui = 'next', theme = '' } = {}) => {
    const c = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    made.push(c);
    await before(c, ui ? { __SL_API: api, __SL_UI: ui } : { __SL_API: api });
    if (theme) await c.addInitScript((t) => { try { localStorage.setItem('sl:theme', t); } catch {} }, theme);
    const p = await c.newPage();
    watch(p, api, problems);
    return p;
  };
  const shot = (name, p = page) => p.screenshot({ path: `${OUT}/${name}.png` }).catch(() => {});

  await serve(page);
  try {
    await step('D and the toolbar show the page as it is used, where one stands: the second face of the panel, the marks, no card over the page, no load; D again puts back what was there', async () => {
      await fresh(`${API}/used`);
      await page.evaluate(() => { window.__kept = 7; });
      const s0 = await sig();
      if (s0.on || s0.face !== null || await page.locator('[data-nx-sg]').count()) throw new Error(`at the open the signals are on: ${j(s0)}`);
      const tip = await place('used').evaluate((b) => `${b.dataset.tip} ${b.dataset.key} ${b.getAttribute('aria-disabled') === 'true' ? 'off' : 'on'}`);
      if (tip !== 'As it is used D on') throw new Error(`"as it is used" at full size says ${tip}`);
      await page.mouse.move(700, 450);
      await blur();
      await page.keyboard.press('d');
      await read('D did not show the signals');
      await page.waitForTimeout(400);
      const s = await sig();
      const at = await page.evaluate(() => {
        const r = document.getElementById('stardust-host').shadowRoot;
        const layer = document.querySelector('[data-nx-sg]');
        return { kept: window.__kept, url: location.pathname + location.search, over: r.querySelectorAll('.startwrap > *, .card, .optel-read').length, layers: document.querySelectorAll('[data-nx-sg]').length, ours: !!layer?.hasAttribute('data-sl-chrome'), through: layer ? getComputedStyle(layer).pointerEvents : '', ph: r.querySelector('.nx-panel .nx-ask textarea')?.placeholder, asks: r.querySelectorAll('.nx-ask').length, list: r.querySelector('.nx-panel-list').getClientRects().length, lit: window.__slNext.bar().lit, big: [...r.querySelectorAll('.nx-sg-big')].map((x) => getComputedStyle(x).fontSize + '/' + getComputedStyle(x).lineHeight) };
      });
      if (!s.on || s.face !== 'signals' || s.reach !== 'page' || s.width !== 360 || s.wide || s.sub !== 'As it is used' || s.screen) throw new Error(`the signals are ${j(s)}`);
      if (at.kept !== 7 || at.url !== '/used' || at.over || at.layers !== 1 || !at.ours || at.through !== 'none' || at.list) throw new Error(`where one stands: ${j(at)}`);
      // the panel's head: its subtitle on screen, and no switch of the changes' (Everything, In progress) beside it
      const head = () => page.evaluate(() => { const r = document.getElementById('stardust-host').shadowRoot; const seen = (q) => [...r.querySelectorAll(q)].some((x) => x.getClientRects().length > 0); return { sub: seen('.nx-panel-sub') ? r.querySelector('.nx-panel-sub').textContent : '', sw: seen('.nx-prog-head'), list: seen('.nx-prog-list') }; });
      const h1 = await head();
      if (h1.sub !== 'As it is used' || h1.sw || h1.list) throw new Error(`the panel's head while the signals show: ${j(h1)}`);
      if (at.ph !== 'Ask about how this page is used…' || !at.lit.includes('used') || !at.lit.includes('changes')) throw new Error(`the ask and the toolbar: ${j(at)}`);
      // the figures are the server's: the one large figure, its days, how many were sampled
      const k = state.kept;
      const f = k.facts;
      if (at.big.join() !== '22px/28px' || s.figure.large !== 1 || s.figure.value !== `${f.views.toLocaleString('en-US')} views in ${f.days} days` || s.figure.label !== `from ${f.sampled} sampled`) throw new Error(`the one large figure: ${j({ figure: s.figure, big: at.big, facts: f })}`);
      // every share is drawn with the other parts of its whole, as the server gave it
      const [on, does, from, ruler] = s.charts;
      if (s.charts.map((c) => c.kind).join() !== 'bar,bar,pie,ruler' || s.heads.join('|') !== 'On what|What they do|Where they come from|How far they get|What they click|Suggested, from what the visitors do') throw new Error(`the pictures, in order: ${j({ charts: s.charts, heads: s.heads })}`);
      whole(on.parts, '"On what"');
      whole(does.parts, '"What they do"');
      whole(from.parts, '"Where they come from"');
      on.parts.forEach((p, i) => same(p, f.devices[i].share, `"On what", ${f.devices[i].device}`));
      does.parts.forEach((p, i) => same(p, f.does[i].share, `"What they do", ${f.does[i].key}`));
      from.parts.forEach((p, i) => same(p, f.channels[i].share, `"Where they come from", ${f.channels[i].name}`));
      // (0.8% of visits is "0.8%": not 1%, not 80%, not 0%)
      if (from.parts[3] !== 0.8) throw new Error(`a source of 0.8% of visits is drawn as ${from.parts[3]}%`);
      // how far they get: a number, a range, and "?" where it is not known; never a zero
      const want = k.sections.map((x) => (x.saw == null ? '?' : x.most != null ? `${Math.round(x.saw * 100)}–${Math.round(x.most * 100)}%` : `${Math.round(x.saw * 100)}%`));
      if (ruler.parts.join() !== want.join()) throw new Error(`"How far they get" says ${j(ruler.parts)}, the server ${j(want)}`);
      // what they click: the five most clicked things of the server's sections, with the server's shares
      const top = k.sections.flatMap((x) => x.targets || []).sort((a, b) => b.share - a.share).slice(0, 5).map((x) => `${x.text}|${Math.round(x.share * 100)}%`);
      const rowsNow = await $('.nx-sg-main .nx-sg-key + .nx-sg-row, .nx-sg-main .nx-sg-row + .nx-sg-row').evaluateAll((els) => els.filter((el) => !el.closest('.nx-sg-chart')).map((el) => `${el.querySelector('.nx-sg-rn').firstChild.textContent.trim()}|${el.querySelector('b').textContent}`));
      if (rowsNow.join('\n') !== top.join('\n')) throw new Error(`"What they click" says ${j(rowsNow)}, the server ${j(top)}`);
      const words = await $('.nx-sg-main').innerText();
      zero(words, 'the panel');
      zero(s.marks.text, 'the page');
      // the marks: a bar and a chip for each block whose reach is known, none for the one that is not; a circle on each thing
      // clicked with its share; a ring where a click does nothing
      const known = k.sections.filter((x) => x.saw != null);
      const clicked = k.sections.flatMap((x) => x.targets || []);
      if (s.marks.bars !== known.length || s.marks.circles !== clicked.length || s.marks.rings !== 1 || s.marks.place !== 0) throw new Error(`the marks: ${j(s.marks)}`);
      const chips = [...known.map((x) => `${x.most != null ? `${Math.round(x.saw * 100)}–${Math.round(x.most * 100)}%` : `${Math.round(x.saw * 100)}%`} saw this`), ...clicked.map((x) => `${Math.round(x.share * 100)}%`), '23% do nothing'];
      if ([...s.marks.chips].sort().join('|') !== [...chips].sort().join('|')) throw new Error(`the chips on the page say ${j(s.marks.chips)}, the server gave ${j(chips)}`);
      const marks = await page.evaluate(() => {
        const l = document.querySelector('[data-nx-sg]').shadowRoot;
        const box = (el) => { const r = el.getBoundingClientRect(); return { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) }; };
        const link = box(document.querySelector('.hero a[href="/apply"]'));
        const circle = box(l.querySelector('.circle'));
        const chip = l.querySelector('.chip');
        const cs = getComputedStyle(chip);
        return { strip: box(l.querySelector('.strip')).w, bars: [...l.querySelectorAll('.bar:not(.most)')].map((b) => box(b).w), most: [...l.querySelectorAll('.bar.most')].map((b) => box(b).w), link, circle, chip: `${cs.backgroundColor} ${cs.color}`, ring: getComputedStyle(l.querySelector('.ring')).borderTopStyle };
      });
      const mid = (b) => [b.x + b.w / 2, b.y + b.h / 2];
      if (marks.strip !== 24 || marks.bars.join() !== '24,9,3' || marks.most.join() !== '11' || marks.chip !== 'rgb(29, 42, 99) rgb(255, 255, 255)' || marks.ring !== 'dashed' || Math.abs(mid(marks.circle)[0] - mid(marks.link)[0]) > 2 || Math.abs(mid(marks.circle)[1] - mid(marks.link)[1]) > 2) throw new Error(`the marks are drawn ${j(marks)}`);
      // what the server, a file or the page calls a thing is text, never markup; an address is no link; a selector the visits
      // recorded finds nothing
      const text = await page.evaluate(() => {
        const r = document.getElementById('stardust-host').shadowRoot.querySelector('.nx-sg-main');
        return { b: [...r.querySelectorAll('b')].some((x) => x.textContent === 'news'), i: r.querySelectorAll('.nx-sg-rn i').length, a: r.querySelectorAll('a').length, name: /<b>news<\/b>letter/.test(r.textContent), pwned: window.__pwned };
      });
      if (text.b || text.i || text.a || !text.name || text.pwned !== undefined) throw new Error(`a name from the data was drawn as markup: ${j(text)}`);
      // resting the pointer on a mark shows its sentence; the page under it is pointed at as ever
      await page.mouse.move(60, 56);
      await page.waitForFunction(() => !!document.querySelector('[data-nx-sg]').shadowRoot.querySelector('.tip'), null, { timeout: T(5) });
      const said = await page.evaluate(() => document.querySelector('[data-nx-sg]').shadowRoot.querySelector('.tip').textContent);
      if (said !== '100% of views saw the Hero block.') throw new Error(`a mark's sentence: ${said}`);
      await shot('07b-signals-dark');
      if ((await toasts()).length) throw new Error(`a toast was shown: ${j(await toasts())}`);
      // D again: the marks leave; the panel closes, since D had opened it
      await page.mouse.move(700, 450);
      await page.keyboard.press('d');
      await off('D again did not turn the signals off');
      let s1 = await sig();
      if (s1.face !== null || (await page.evaluate(() => window.__slNext.bar().lit)).some((n) => n === 'used' || n === 'changes')) throw new Error(`after D again: ${j(s1)}`);
      // the panel open on "Changes" first: D shows the signals in it, D again shows "Changes" again
      await page.keyboard.press('c');
      await until(() => window.__slNext.signals().face === 'changes', null, 'C did not open the panel');
      await place('used').click();
      await read('a press on "as it is used" did not show the signals');
      await lit('used', true, '"as it is used" is not lit while the signals show');
      // C closes the panel and the marks stay; C again: the signals again
      await page.mouse.move(700, 450);
      await blur();
      await page.keyboard.press('c');
      await until(() => window.__slNext.signals().face === null, null, 'C did not close the panel');
      s1 = await sig();
      if (!s1.on || s1.marks.bars !== known.length || !(await page.locator('[data-nx-sg]').count())) throw new Error(`with the panel closed the marks left: ${j(s1.marks)}`);
      await page.keyboard.press('c');
      await until(() => window.__slNext.signals().face === 'signals', null, 'C did not bring the signals back');
      await place('used').click();
      await off('a second press did not turn the signals off');
      s1 = await sig();
      const h2 = await page.evaluate(() => { const r = document.getElementById('stardust-host').shadowRoot; const sw = r.querySelector('.nx-prog-head'); return { sw: !!sw && sw.getClientRects().length > 0, has: !!sw }; });
      if (s1.face !== 'changes' || s1.sub !== 'Changes' || state.reads !== 1 || (h2.has && !h2.sw)) throw new Error(`after the second press: ${j({ face: s1.face, sub: s1.sub, reads: state.reads, head: h2 })}`);
      if (await page.evaluate(() => document.getElementById('stardust-host').shadowRoot.querySelector('.nx-panel .nx-ask textarea')?.placeholder === 'Ask about how this page is used…')) throw new Error('the ask still asks about how the page is used');
      await shut();
      if (page.url() !== `${API}/used` || (await page.evaluate(() => window.__kept)) !== 7) throw new Error(`the page was loaded again: ${page.url()}`);
    });

    await step('never a zero: too few visits are said in words and nothing is drawn; a page with no usage data says so, with "Connect usage data"', async () => {
      const n0 = problems.length;
      // too few sampled visits: no figure, no picture, no mark
      await fresh(`${API}/used-b`, { ...VIEW, facts: { ...VIEW.facts, sampled: 12 } });
      await blur();
      await page.keyboard.press('d');
      await read('the signals did not come');
      let s = await sig();
      if (s.figure || s.charts.length || s.marks.bars || s.marks.circles || s.marks.rings || s.none !== 'Only 12 views of this page were sampled in 30 days. That is too few to draw from, so nothing is drawn.' || s.look) throw new Error(`with 12 visits sampled: ${j(s)}`);
      zero(await $('.nx-sg-main').innerText(), 'the panel, with too few visits');
      if (await page.locator('[data-nx-sg]').count()) throw new Error('with too few visits something is marked on the page');
      // awkward shares: 0.4% beside 99.6%, 0.04% beside 99.96%, a block nearly all saw, one under half a percent saw: none
      // is "0%", none is "100%", and each whole still adds to 100
      await fresh(`${API}/used-p`, { ...VIEW, facts: { ...VIEW.facts, devices: [{ device: 'mobile', share: 0.996 }, { device: 'desktop', share: 0.004 }], does: [{ key: 'left', share: 0.9996 }, { key: 'went', share: 0.0004 }], channels: [{ name: 'direct visits', share: 1 }] },
        sections: [{ block: 'hero', at: 0, text: 'A place to start', saw: 0.996, clicked: 0.004, devices: {} }, { block: 'cards', at: 1, text: 'Three ways', saw: 0, clicked: 0.01, devices: {} }, { block: 'quote', at: 2, text: 'A quote.', saw: null, clicked: 0.02, devices: {} }] });
      await blur();
      await page.keyboard.press('d');
      await read('the signals did not come');
      s = await sig();
      const kf = state.kept.facts;
      const ks = state.kept.sections;
      const [onW, doesW, fromW, far] = s.charts;
      if (onW.parts.join() !== `${kf.devices[0].share * 100},${Math.round(kf.devices[1].share * 1000) / 10}` || doesW.parts.join() !== '99.96,0.04' || fromW.parts.join() !== '100') throw new Error(`awkward shares are drawn ${j(s.charts)}, the server kept ${j(kf)}`);
      [onW, doesW, fromW].forEach((c, i) => whole(c.parts, `awkward whole ${i + 1}`));
      const wantFar = ks.map((x) => (x.saw == null ? '?' : x.saw === 0 ? 'under 1%' : x.saw === 0.996 ? '99.6%' : `${Math.round(x.saw * 100)}%`));
      if (far.parts.join() !== wantFar.join() || far.parts.includes('100%') || far.parts.includes('0%')) throw new Error(`"How far they get" with awkward shares says ${j(far.parts)}, the server kept ${j(ks.map((x) => x.saw))}`);
      zero(await $('.nx-sg-main').innerText(), 'the panel, with awkward shares');
      zero(s.marks.text, 'the page, with awkward shares');
      if (/100%/.test(s.marks.text)) throw new Error(`a block 99.6% saw is marked ${s.marks.text}`);
      await page.keyboard.press('d');
      await off('D did not turn the signals off');
      // no usage data (no key): the line, the way to connect, the other sources and "Add a source" still there
      await fresh(`${API}/used-c`, null);
      await blur();
      await page.keyboard.press('d');
      await read('the signals did not come');
      s = await sig();
      if (s.figure || s.charts.length || s.none !== 'This page has no usage data yet.' || s.marks.bars || s.rows.length || !(await $('.nx-sg-main [data-sg="connect"]').count()) || !(await $('.nx-sg-main [data-sg="add"]').count())) throw new Error(`with no usage data: ${j(s)}`);
      const words = await $('.nx-sg-main').innerText();
      zero(words, 'the panel, with no usage data');
      if (!/Nothing stands out in what the visitors do yet\. Say what you would like better\./.test(words)) throw new Error(`with nothing to suggest the panel says: ${words}`);
      if (await page.locator('[data-nx-sg]').count()) throw new Error('with no usage data something is marked on the page');
      // without the extension a page cannot add a key: said in the panel
      await $('.nx-sg-main [data-sg="connect"]').click();
      await until(() => /needs its key, which is added with the Stardust extension/.test(document.getElementById('stardust-host').shadowRoot.querySelector('.nx-sg-main').textContent), null, '"Connect usage data" said nothing');
      if ((await toasts()).length) throw new Error(`a toast was shown: ${j(await toasts())}`);
      await page.mouse.move(700, 450);
      await blur();
      await page.keyboard.press('d');
      await off('D did not turn the signals off');
      // the same page, the signals turned on by a move of just ask's ("show how this page is used"): the move is made and
      // says so, the face says there is no usage data yet, and nothing is thrown on the page (the read's own answer, "no
      // key", is an answer, not an error of the page)
      await fresh(`${API}/used-q`, null);
      const thrown = [];
      const onThrown = (e) => thrown.push(e.message);
      page.on('pageerror', onThrown);
      const made = await page.evaluate(() => window.__slNext.move({ move: 'view', view: 'used' }));
      await read('the move did not turn the signals on');
      await page.waitForTimeout(300);
      page.off('pageerror', onThrown);
      s = await sig();
      const last = await page.evaluate(() => ({ move: window.__slNext.moves().at(-1), line: window.__slNext.bar().words }));
      if (made !== true || last.move?.says !== 'Turned on: the page as it is used' || !last.line.endsWith('Turned on: the page as it is used') || s.none !== 'This page has no usage data yet.' || s.failed || s.figure || !(await $('.nx-sg-main [data-sg="connect"]').count()) || thrown.length) throw new Error(`the move on a page with no usage data key: ${j({ made, last, none: s.none, failed: s.failed, thrown })}`);
      await page.mouse.move(700, 450);
      await blur();
      await page.keyboard.press('d');
      await off('D did not turn the signals off');
      await page.waitForTimeout(300);
      forget(n0);
    });

    await step('a part selected: its block first; "How visits flow" widens the panel to 640 px and each column adds to its whole', async () => {
      await fresh(`${API}/used-d`);
      await blur();
      await page.keyboard.press('d');
      await read('the signals did not come');
      // a part of the cards block is chosen: the panel says that block first, then the page's under a rule
      await choose(page.locator('.cards h2'));
      await until(() => window.__slNext.signals().reach === 'part', null, 'a part chosen: the panel did not follow');
      let s = await sig();
      const facts = await $('.nx-sg-main .nx-sg-fact').allInnerTexts();
      const sec = state.kept.sections.find((x) => x.block === 'cards');
      const wantFacts = `${Math.round(sec.saw * 100)}–${Math.round(sec.most * 100)}% saw this|${Math.round(sec.clicked * 100)}% of views clicked in it`;
      if (s.part !== 'Cards Three ways' || facts.join('|') !== wantFacts || s.heads.slice(0, 3).join('|') !== 'Phones against desktop|Suggested for this block|On what' || !(await $('.nx-sg-main .nx-sg-rule').count()) || s.figure?.large !== 1) throw new Error(`with a part chosen: ${j({ part: s.part, facts, heads: s.heads, figure: s.figure })}`);
      // the hero: phones against desktop where they differ, and its clicks that do nothing as a bar in two
      await page.keyboard.press('Escape');
      await choose(page.locator('.hero h1'));
      await until(() => window.__slNext.signals().part.startsWith('Hero'), null, 'another part chosen: the panel did not follow');
      s = await sig();
      const split = s.charts.find((c) => c.kind === 'split');
      const dots = await $('.nx-sg-main [data-kind="dots"] .nx-sg-row').allInnerTexts();
      if (!split || split.parts.join() !== '23,77' || dots.length !== 1 || !/^Clicked in it\s+41% · 62%$/.test(dots[0].replace(/\n/g, ' '))) throw new Error(`the hero's own: ${j({ split, dots })}`);
      await shot('07b-part-dark');
      // the cross goes back to the page
      await $('.nx-sg-main [data-sg="unpart"]').click();
      await until(() => window.__slNext.signals().reach === 'page', null, 'the cross did not go back to the page');
      // the flow: one line, which widens the panel; three columns, each adding to its whole; what is under 4% is "Other"
      await $('.nx-sg-main [data-sg="flow"]').click();
      await until(() => { const x = window.__slNext.signals(); return x.wide && x.width === 640; }, null, '"How visits flow" did not widen the panel');
      s = await sig();
      const flow = s.charts.find((c) => c.kind === 'flow');
      if (!flow || flow.parts.length !== 3) throw new Error(`the flow: ${j(flow)}`);
      flow.parts.forEach((c, i) => whole(c, `the flow's column ${i + 1}`));
      // each column is the server's paths, summed by where they came from, what they did and where they went, what is under
      // 4% folded into one "Other"
      const col = (key) => {
        const m = new Map();
        for (const x of state.kept.flow.paths) m.set(key(x), (m.get(key(x)) || 0) + x.value);
        let other = 0;
        const out = [];
        for (const [name, v] of m) {
          if (v < 0.04 && name !== 'left' && name !== 'left without a click') other += v;
          else out.push(v);
        }
        if (other) out.push(other);
        return out.map((v) => Math.round(v * 1000) / 10).sort((a, b) => a - b);
      };
      const wantCols = [col((x) => x.from), col((x) => x.did), col((x) => (x.to == null ? 'left' : x.to))];
      flow.parts.forEach((c, i) => {
        const got = [...c].sort((a, b) => a - b);
        if (got.length !== wantCols[i].length || got.some((v, n) => Math.abs(v - wantCols[i][n]) > 0.5)) throw new Error(`the flow's column ${i + 1} is ${j(got)}, the server's paths give ${j(wantCols[i])}`);
      });
      const drawn = await page.evaluate(() => {
        const r = document.getElementById('stardust-host').shadowRoot;
        const svg = r.querySelector('.nx-sg-flow svg');
        const bar = r.querySelector('.nx-bar').getBoundingClientRect();
        const panel = r.querySelector('.nx-panel').getBoundingClientRect();
        return { w: Math.round(svg.getBoundingClientRect().width), box: svg.getAttribute('viewBox'), names: [...svg.querySelectorAll('text')].map((t) => [...t.childNodes].filter((n) => n.nodeName !== 'title').map((n) => n.textContent).join('').replace(/\s+/g, ' ').trim()), heads: [...r.querySelectorAll('.nx-sg-cols span')].map((x) => x.textContent), key: [...r.querySelectorAll('.nx-sg-flow .nx-sg-key span')].map((x) => x.textContent), b: r.querySelectorAll('.nx-sg-flow b, .nx-sg-flow svg b').length, clear: bar.right <= panel.left, mid: Math.round(bar.left + bar.width / 2), room: Math.round(panel.left / 2) };
      });
      if (drawn.w !== 608 || drawn.box !== '0 -4 608 226' || drawn.heads.join('|') !== 'Where they come from|What they do here|Where they go' || drawn.key.join('|') !== 'Google search|Direct visits|<b>news</b>letter' || drawn.b) throw new Error(`the flow is drawn ${j(drawn)}`);
      // (the first column: the three sources and "Other" for the one under 4%; leaving is the last of the second and the third)
      if (flow.parts[0].join() !== '50,33.3,15.9,0.8' || !drawn.names.includes('Other 0.8%') || !drawn.names.includes('Left without a click 46%') || !drawn.names.includes('Left 46%')) throw new Error(`the flow's names: ${j({ flow, names: drawn.names })}`);
      if (!drawn.clear || Math.abs(drawn.mid - drawn.room) > 8) throw new Error(`with the wide panel the toolbar is at ${j(drawn)}`);
      await page.waitForTimeout(350);
      await shot('07b-flow-dark');
      // the line again: 360 px
      await $('.nx-sg-main [data-sg="flow"]').click();
      await until(() => { const x = window.__slNext.signals(); return !x.wide && x.width === 360; }, null, 'the panel did not go back to 360 px');
      if ((await toasts()).length) throw new Error(`a toast was shown: ${j(await toasts())}`);
    });

    await step('a suggested action: selected, its place on the page; ticked, the split in the server\'s words; reworded; nothing is made until "Do these", which steps out to the board', async () => {
      const s0 = await sig();
      if (!s0.on || s0.rows.length < 2 || s0.split !== 'Tick the ones to do. Nothing is made until you say so.' || s0.go) throw new Error(`before a tick: ${j({ rows: s0.rows, split: s0.split, go: s0.go })}`);
      const posts = [];
      const onPost = (rq) => { if (rq.method() === 'POST' && /\/api\/(variants\/make|define\/do|reply|threads)$/.test(new URL(rq.url()).pathname)) posts.push(new URL(rq.url()).pathname.slice(5)); };
      page.on('request', onPost);
      // a press on a row selects it: the row on the box ground, "Reword", and its place marked on the page (the block it is about)
      const row = (i) => $(`.nx-sg-main .nx-sg-act >> nth=${i}`);
      await row(1).locator('p.nx-sg-say').click();
      await until(() => window.__slNext.signals().rows[1].sel && window.__slNext.signals().marks.place === 1, null, 'a row pressed: not selected, or its place is not marked');
      const where = await page.evaluate(() => {
        const l = document.querySelector('[data-nx-sg]').shadowRoot.querySelector('.place');
        const b = document.querySelector('.cards.block').getBoundingClientRect();
        const r = l.getBoundingClientRect();
        const cs = getComputedStyle(l);
        return { line: `${cs.borderTopStyle} ${cs.borderTopColor} ${cs.borderTopWidth}`, top: Math.round(r.top - b.top), h: Math.round(r.height - b.height), hook: window.__slActs.mark(), reword: document.getElementById('stardust-host').shadowRoot.querySelectorAll('.nx-sg-act.sel [data-sg="reword"]').length };
      });
      if (where.line !== 'dashed rgb(242, 169, 59) 2px' || where.top !== -4 || where.h !== 8 || !where.hook?.height || where.reword !== 1) throw new Error(`the selected action's place: ${j(where)}`);
      // ticked: the split is said in the server's own words, before anything is made
      const said = page.waitForResponse((r) => new URL(r.url()).pathname === '/api/define/split', { timeout: T(10) });
      await row(1).locator('input[type="checkbox"]').check();
      const split = (await (await said).json()).split;
      await until((w) => window.__slNext.signals().split === w, split.says, 'the split is not the server\'s sentence');
      let s = await sig();
      if (!split.says || !s.rows[1].tick || !s.go || (await $('.nx-sg-foot .nx-sg-count').innerText()) !== '1 ticked' || (await $('.nx-sg-foot .nx-btn.fill').count()) !== 1) throw new Error(`one ticked: ${j({ rows: s.rows, split: s.split, go: s.go })}`);
      // reworded: the words are the person's
      await $('.nx-sg-main .nx-sg-act.sel [data-sg="reword"]').click();
      await $('.nx-sg-main textarea.nx-sg-say').fill('Bring the three ways up, above the fold');
      await page.keyboard.press('d');
      await page.keyboard.press('Enter');
      await until(() => window.__slNext.signals().rows[1].says === 'Bring the three ways up, above the foldd', null, 'the reworded action (D typed in its field is a letter)');
      s = await sig();
      if (!s.on || posts.length) throw new Error(`before "Do these" something was sent: ${j(posts)}`);
      await shot('07b-actions-dark');
      // "Do these": the toolbar's line says it, the page's board comes, and the board is asked for what was ticked here, in
      // the person's words (the smoke holds the run there: what the board then makes is the board's own)
      let asked = null;
      await page.route(`${API}/api/define/do`, async (rt) => {
        asked = JSON.parse(rt.request().postData() || '{}');
        await rt.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ error: 'held by the smoke' }) });
      });
      try {
        await $('.nx-sg-foot [data-sg="go"]').click();
        await until(() => /^Making 1 draft on the board$/.test(window.__slNext.bar().words), null, '"Do these" did not say what it does on the toolbar\'s line');
        await page.locator('.sl-cv-bar').waitFor({ timeout: T(30) });
        for (let i = 0; i < 160 && !asked; i += 1) await page.waitForTimeout(250);
        if (!asked || asked.ticked?.length !== 1 || asked.ticked[0].id !== s.rows[1].id || asked.ticked[0].says !== 'Bring the three ways up, above the foldd') throw new Error(`the board was asked for ${j(asked?.ticked)}`);
        const after = await sig();
        if (after.on || await page.locator('[data-nx-sg]').count() || !/sl-variants/.test(page.url())) throw new Error(`on the board the signals are ${j({ on: after.on, url: page.url() })}`);
      } finally {
        page.off('request', onPost);
        await page.unroute(`${API}/api/define/do`).catch(() => {});
      }
    });

    await step('a file among the sources, evidence by default, content with a click; evidence skills added, listed and removed, in the signals', async () => {
      const EDS = 'https://main--smoke--owner.aem.page/blocks';
      await fresh(`${API}/used-e`);
      await blur();
      await page.keyboard.press('d');
      await read('the signals did not come');
      // "Add a source", a file: the fold "Your notes" with today's two fields, the file with its switch
      await $('.nx-sg-main [data-sg="add"]').click();
      const picker = page.waitForEvent('filechooser', { timeout: T(10) });
      await $('.nx-sg-main .nx-sg-add [data-file="1"]').click();
      await (await picker).setFiles({ name: 'brief <b>one</b>.txt', mimeType: 'text/plain', buffer: Buffer.from('Visitors on phones leave before the three ways.') });
      await until(() => window.__slNext.signals().screen === 'know', null, 'a file added: "Your notes" did not open');
      const chip = $('.nx-sg-know .nx-sg-files span[data-id]');
      await chip.waitFor({ timeout: T(15) });
      await page.waitForFunction(() => !document.getElementById('stardust-host').shadowRoot.querySelector('.nx-sg-files span.pending'), null, { timeout: T(20) });
      const k = await page.evaluate(() => {
        const r = document.getElementById('stardust-host').shadowRoot.querySelector('.nx-sg-know');
        return { fields: [...r.querySelectorAll('textarea')].map((t) => t.getAttribute('aria-label')), name: r.querySelector('.nx-sg-files b').textContent, markup: r.querySelectorAll('.nx-sg-files b b').length, as: r.querySelector('.nx-sg-files button.as').textContent, foot: document.getElementById('stardust-host').shadowRoot.querySelector('.nx-sg-foot').textContent };
      });
      if (k.fields.join('|') !== 'What you know|Anything to keep or avoid' || k.name !== 'brief <b>one</b>.txt' || k.markup || k.as !== 'evidence' || k.foot) throw new Error(`"Your notes": ${j(k)}`);
      await $('.nx-sg-know .nx-sg-files button.as').click();
      await until(() => document.getElementById('stardust-host').shadowRoot.querySelector('.nx-sg-know .nx-sg-files button.as')?.textContent === 'content', null, 'a click on the switch did not make the file content');
      // what is typed in a field is the field's: D is a letter there
      await $('.nx-sg-know textarea.know').click();
      await page.keyboard.type('dad');
      if ((await $('.nx-sg-know textarea.know').inputValue()) !== 'dad' || !(await sig()).on) throw new Error('D typed in "What you know" was taken as the key');
      await shot('07b-notes-dark');
      await $('.nx-sg-know .nx-sg-files button.rm').click();
      await until(() => !document.getElementById('stardust-host').shadowRoot.querySelector('.nx-sg-know .nx-sg-files span[data-id]'), null, 'the file was not removed');
      await $('.nx-sg-scr [data-sg="back"]').click();
      await until(() => window.__slNext.signals().screen === null, null, 'no way back from "Your notes"');
      // "Add a source", a skill: the skills' screen in the panel, an address pasted fills in the rest, listed, removed in two presses
      await page.route(`${API}/api/skills**`, (rt) => rt.continue({ postData: JSON.stringify({ ...JSON.parse(rt.request().postData() || '{}'), url: EDS }) }));
      try {
        await $('.nx-sg-main [data-sg="add"]').click();
        await $('.nx-sg-main .nx-sg-add [data-k="skills"]').click();
        const scr = (q) => $(`.nx-sg-scr ${q}`);
        await scr('.nx-sg-skadd').waitFor({ timeout: T(10) });
        await page.waitForFunction(() => /None yet/.test(document.getElementById('stardust-host').shadowRoot.querySelector('.nx-sg-scr').textContent), null, { timeout: T(10) });
        const go = scr('.nx-sg-skgo');
        if (!(await go.isDisabled()) || (await go.getAttribute('title')) !== 'Fill in the repository, its commit and its module first' || (await scr('.nx-sg-back b').innerText()) !== 'Evidence skills') throw new Error(`the skills' screen, empty: ${await go.getAttribute('title')}`);
        await scr('input[name="repo"]').fill('https://github.com/owner/smoke-skills/blob/abcdef1/skills/survey/run.js');
        await scr('input[name="repo"]').press('Tab');
        const vals = await scr('.nx-sg-skadd input').evaluateAll((l) => Object.fromEntries(l.map((i) => [i.name, i.value])));
        if (vals.repo !== 'owner/smoke-skills' || vals.ref !== 'abcdef1' || vals['file-module'] !== 'skills/survey/run.js') throw new Error(`the pasted address filled in ${j(vals)}`);
        await scr('input[name="label"]').fill('Survey reader');
        if (await go.isDisabled()) throw new Error('Install stays off');
        await go.click();
        await scr('.nx-sg-sk li').filter({ hasText: 'Survey reader' }).waitFor({ timeout: T(10) });
        const listed = (await scr('.nx-sg-sk li').first().innerText()).replace(/\n/g, ' ');
        if (!/Evidence · owner\/smoke-skills at abcdef1/.test(listed) || !/Installed Survey reader/.test(await scr('.nx-sg-msg').innerText()) || await scr('input[name="repo"]').inputValue()) throw new Error(`installed: ${listed}`);
        await shot('07b-skills-dark');
        await scr('.nx-sg-seg [data-as="audiences"]').click();
        const files = await scr('.nx-sg-skadd input[name^="file-"]').evaluateAll((l) => l.map((i) => i.name));
        if (files.join() !== 'file-client,file-size,file-rules') throw new Error(`an audiences skill asks for ${files}`);
        await scr('.nx-sg-seg [data-as="evidence"]').click();
        await scr('[data-rm="survey-reader"]').click();
        await page.waitForTimeout(300);
        if (!(await scr('.nx-sg-sk li').filter({ hasText: 'Survey reader' }).count()) || (await scr('[data-rm="survey-reader"]').innerText()) !== 'Remove') throw new Error('removed on the first press');
        await scr('[data-rm="survey-reader"]').click();
        await page.waitForFunction(() => /None yet/.test(document.getElementById('stardust-host').shadowRoot.querySelector('.nx-sg-scr').textContent), null, { timeout: T(10) });
        // back: the signals again, and the usage data is read again since a skill came and went
        const reads = state.reads;
        await scr('[data-sg="back"]').click();
        await until(() => window.__slNext.signals().screen === null, null, 'no way back from the skills');
        for (let i = 0; i < 40 && state.reads === reads; i += 1) await page.waitForTimeout(250);
        if (state.reads !== reads + 1) throw new Error(`back from the skills the usage data was read ${state.reads - reads} times`);
        await read('the read after the skills did not end');
        if ((await toasts()).length) throw new Error(`a toast was shown: ${j(await toasts())}`);
      } finally {
        await page.unroute(`${API}/api/skills**`).catch(() => {});
      }
    });

    await step('D where one stands: not in a field, not with a modifier, not when closed; a request for a change turns the signals off; the light theme', async () => {
      // (the signals are on, from the step before) D typed in the ask is a letter
      await $('.nx-panel .nx-ask textarea').click();
      await page.keyboard.type('d');
      let s = await sig();
      if (!s.on || (await $('.nx-panel .nx-ask textarea').inputValue()) !== 'd') throw new Error('D typed in the ask was taken as the key');
      await $('.nx-panel .nx-ask textarea').fill('');
      await blur();
      // with a modifier it is the page's
      await page.evaluate(() => { window.__d = 0; document.addEventListener('keydown', (e) => { if (e.key.toLowerCase() === 'd') window.__d += 1; }); });
      await page.keyboard.press('Control+d');
      await page.keyboard.press('Shift+d');
      s = await sig();
      if (!s.on || (await page.evaluate(() => window.__d)) !== 2) throw new Error(`D with a modifier: the signals are ${s.on ? 'on' : 'off'}, the page heard ${await page.evaluate(() => window.__d)}`);
      // alone, Stardust takes it and the page hears nothing
      await page.keyboard.press('d');
      await off('D did not turn the signals off');
      if ((await page.evaluate(() => window.__d)) !== 2) throw new Error('the page heard D');
      // with Stardust closed D is the page's, and nothing turns on
      await page.keyboard.press('Escape');
      await page.waitForFunction(() => getComputedStyle(document.getElementById('stardust-host')).display === 'none', null, { timeout: T(5) });
      await page.keyboard.press('d');
      await page.waitForTimeout(300);
      s = await sig();
      if (s.on || (await page.evaluate(() => window.__d)) !== 3 || await page.locator('[data-nx-sg]').count()) throw new Error(`with Stardust closed: ${j({ on: s.on, heard: await page.evaluate(() => window.__d) })}`);
      await page.evaluate(() => window.__stardustLive.toggle());
      await $('.nx-bar').waitFor({ timeout: T(5) });
      // Stardust hidden while the signals are on: nothing stays on the page
      await page.keyboard.press('d');
      await read('the signals did not come back');
      await page.evaluate(() => window.__stardustLive.toggle());
      await page.waitForFunction(() => !document.querySelector('[data-nx-sg]'), null, { timeout: T(5) }).catch(() => { throw new Error('with Stardust hidden the marks stay on the page'); });
      await page.evaluate(() => window.__stardustLive.toggle());
      await page.waitForFunction(() => !!document.querySelector('[data-nx-sg]'), null, { timeout: T(5) }).catch(() => { throw new Error('shown again, the marks did not come back'); });
      // a request for a change, sent at a part: the signals turn off and the conversation shows, with the request's card
      await choose(page.locator('.hero h1'));
      await $('.nx-ask[data-at="part"] textarea').fill('Make the heading bolder');
      await page.keyboard.press('Enter');
      await off('a request for a change did not turn the signals off');
      await until(() => window.__slNext.signals().face === 'changes' && window.__slNext.panel().cards.length === 1, null, 'the request\'s card does not show');
      await page.waitForFunction(() => !Object.keys(window.__stardustLive.state.working || {}).length, null, { timeout: T(60) });
      if ((await page.evaluate(() => window.__slNext.bar().lit)).includes('used')) throw new Error('"as it is used" is still lit');
      // an answer of the usage data in that card (as the server keeps one: its figure, its shares): the number as given,
      // large, once (0.8 with "%" is 0.8%); the shares as a bar that adds to its whole; "Show me" is a move of just ask's,
      // awaited: the signals turn on and the toolbar's line says so
      await page.evaluate(() => {
        const st = window.__stardustLive.state;
        const t = st.threads.find((x) => x.id === st.open) || st.threads[st.threads.length - 1];
        t.entries.push({ id: 'e_smokeusage', author: 'optel', at: new Date().toISOString(), text: 'Few who see this heading click on from it.', figure: { value: 0.8, unit: '%', label: 'of views click on from <b>here</b>', of: 'views', days: 30, sampled: 412 }, shares: { kind: 'bar', of: 'visits', parts: [{ label: 'Leave', share: 0.62 }, { label: 'Stay', share: 0.3 }] } });
        window.__stardustLive.toggle();
        window.__stardustLive.toggle();
      });
      await $('.nx-card.open .nx-sg-voice').waitFor({ timeout: T(5) });
      const voice = await page.evaluate(() => {
        const v = document.getElementById('stardust-host').shadowRoot.querySelector('.nx-card.open .nx-sg-voice');
        return { big: [...v.querySelectorAll('.nx-sg-big')].map((x) => x.textContent), label: v.querySelector('.nx-sg-figl').textContent, bold: v.querySelectorAll('.nx-sg-figl b').length, grey: v.querySelector('.nx-sg-fig .nx-sg-grey').textContent, parts: v.querySelector('[data-kind="bar"]').dataset.parts, key: v.querySelector('.nx-sg-key').textContent.replace(/\s+/g, ' ').trim(), show: v.querySelectorAll('[data-nxsg="show"]').length };
      });
      if (voice.big.join() !== '0.8%' || voice.label !== 'of views click on from <b>here</b>' || voice.bold || voice.grey !== 'of views · in 30 days · from 412 sampled' || voice.parts !== '62,30,8' || voice.key !== 'Leave 62%Stay 30%Other 8%' || voice.show !== 1) throw new Error(`an answer of the usage data in a card: ${j(voice)}`);
      const moves0 = await page.evaluate(() => window.__slNext.moves().length);
      await $('.nx-card.open .nx-sg-voice [data-nxsg="show"]').click();
      await read('"Show me" did not turn the signals on');
      const shown = await page.evaluate(() => ({ moves: window.__slNext.moves().length, last: window.__slNext.moves().at(-1), line: window.__slNext.bar().words, lit: window.__slNext.bar().lit.includes('used') }));
      if (shown.moves !== moves0 + 1 || shown.last?.says !== 'Turned on: the page as it is used' || !shown.line.endsWith('Turned on: the page as it is used') || !shown.lit || (await toasts()).length) throw new Error(`"Show me": ${j(shown)}`);
      await page.mouse.move(700, 450);
      await blur();
      await page.keyboard.press('d');
      await off('D did not turn the signals off after "Show me"');
      // (D puts back the panel on its changes, with the card that was open)
      await until(() => window.__slNext.signals().face === 'changes' && window.__slNext.panel().cards.some((c) => c.open), null, 'after "Show me" and D the card is not open again');
      await shut();
      // the light theme: the same face; the chips on the page stay navy with white words
      const p = await context({ theme: 'light' });
      await serve(p);
      const $p = (q) => p.locator(`#stardust-host ${q}`);
      state.view = VIEW;
      await p.goto(`${API}/demo`);
      await p.evaluate((sp) => localStorage.setItem('sl:space', sp), SPACE);
      await open(p, `${API}/used-f`);
      await $p('.nx-bar').waitFor({ timeout: T(15) });
      await blur(p);
      await p.keyboard.press('d');
      await until(() => { const x = window.__slNext.signals(); return x.on && !x.reading && !x.work; }, null, 'the signals did not come in the light theme', p);
      await p.waitForTimeout(400);
      const light = await p.evaluate(() => {
        const r = document.getElementById('stardust-host').shadowRoot;
        const cs = (q) => getComputedStyle(r.querySelector(q));
        const chip = getComputedStyle(document.querySelector('[data-nx-sg]').shadowRoot.querySelector('.chip'));
        return { ground: cs('.nx-panel').backgroundColor, big: cs('.nx-sg-big').color, grey: cs('.nx-sg-grey').color, bar: getComputedStyle(r.querySelector('.nx-sg-bar i')).backgroundColor, chip: `${chip.backgroundColor} ${chip.color}` };
      });
      if (light.ground !== 'rgb(255, 255, 255)' || light.big !== 'rgb(29, 29, 31)' || light.grey !== 'rgb(99, 99, 107)' || light.bar !== 'rgb(0, 168, 136)' || light.chip !== 'rgb(29, 42, 99) rgb(255, 255, 255)') throw new Error(`the light theme: ${j(light)}`);
      await shot('07b-signals-light', p);
      await $p('.nx-sg-main [data-sg="flow"]').click();
      await until(() => window.__slNext.signals().width === 640, null, 'the flow in the light theme', p);
      await p.waitForTimeout(350);
      await shot('07b-flow-light', p);
    });

    await step('the wide panel beside the toolbar and the chip that says where one is, at 1,440, 860, 820 and 720 px', async () => {
      for (const width of [1440, 860, 820, 720]) {
        const c = await browser.newContext({ viewport: { width, height: 900 } });
        made.push(c);
        await before(c, { __SL_API: API, __SL_UI: 'next' });
        const p = await c.newPage();
        watch(p, API, problems);
        await serve(p);
        state.view = VIEW;
        await p.goto(`${API}/demo`);
        await p.evaluate((sp) => { localStorage.setItem('sl:space', sp); localStorage.setItem('sl:theme', 'dark'); }, SPACE);
        await open(p, `${API}/used-g`);
        const $p = (q) => p.locator(`#stardust-host ${q}`);
        await $p('.nx-bar').waitFor({ timeout: T(15) });
        await blur(p);
        await p.keyboard.press('d');
        await until(() => { const x = window.__slNext.signals(); return x.on && !x.reading && !x.work; }, null, `the signals did not come at ${width} px`, p);
        await p.waitForTimeout(400);
        const bar0 = await p.evaluate(() => { const b = document.getElementById('stardust-host').shadowRoot.querySelector('.nx-bar').getBoundingClientRect(); return [Math.round(b.left), Math.round(b.right)].join(); });
        await $p('.nx-sg-main [data-sg="flow"]').click();
        await until(() => window.__slNext.signals().charts.some((x) => x.kind === 'flow'), null, `the flow did not open at ${width} px`, p);
        await p.waitForTimeout(500);
        const g = await p.evaluate(() => {
          const r = document.getElementById('stardust-host').shadowRoot;
          const box = (q) => { const el = r.querySelector(q); if (!el || !el.getClientRects().length) return null; const b = el.getBoundingClientRect(); return { l: Math.round(b.left), r: Math.round(b.right), t: Math.round(b.top), b: Math.round(b.bottom), w: Math.round(b.width) }; };
          const flow = r.querySelector('.nx-sg-flow');
          const s = window.__slNext.signals();
          return { panel: box('.nx-panel'), bar: box('.nx-bar'), chip: box('.nx-where'), svg: box('.nx-sg-flow svg'), wide: s.wide, scrolls: flow.scrollWidth > flow.clientWidth + 1, says: /too narrow to show this whole/.test(r.querySelector('.nx-sg-main').textContent), cols: s.charts.find((x) => x.kind === 'flow')?.parts.map((x) => Math.round(x.reduce((a, b) => a + b, 0) * 10) / 10) };
        });
        await shot(`07b-with-bar-${width}`, p);
        if (width === 1440 || width === 860) await shot(`07b-with-6b-${width}`, p);
        const hd = await p.evaluate(() => { const r = document.getElementById('stardust-host').shadowRoot; const seen = (q) => [...r.querySelectorAll(q)].some((x) => x.getClientRects().length > 0); return { sub: seen('.nx-panel-sub') ? r.querySelector('.nx-panel-sub').textContent : '', sw: seen('.nx-prog-head') }; });
        if (hd.sub !== 'As it is used' || hd.sw) throw new Error(`at ${width} px the panel's head is ${j(hd)}`);
        const over = (a, b) => !!a && !!b && a.l < b.r && a.r > b.l && a.t < b.b && a.b > b.t;
        // the flow is drawn at its own size, each column adding to its whole; the toolbar is whole in the window and clear of
        // the panel; the chip that says where one is lies on neither
        if (g.svg?.w !== 608 || g.cols.join() !== '100,100,100' || !g.bar || over(g.chip, g.bar) || over(g.chip, g.panel)) throw new Error(`at ${width} px, with the flow: ${j(g)}`);
        // 1,440 px: the panel is 640 px wide, the toolbar whole in the window and clear of it. Under 1,120 px the window cannot
        // hold the wide panel and the toolbar: the panel stays 360 px, the flow is scrolled sideways in it, the panel says so,
        // and the toolbar is where it was before the flow opened (at 860 and 820 px whole in the window and clear of the panel;
        // at 720 px the 360 px panel alone leaves it less than its places, which is the panel's and the toolbar's own matter)
        if (width === 1440 && (!g.wide || g.panel.w !== 640 || g.scrolls || g.says || g.bar.l < 0 || g.bar.r > g.panel.l)) throw new Error(`at 1,440 px the panel is ${j(g)}`);
        if (width < 1120 && (g.wide || g.panel.w !== 360 || !g.scrolls || !g.says || [g.bar.l, g.bar.r].join() !== bar0)) throw new Error(`at ${width} px the panel is ${j(g)}, the toolbar was at ${bar0}`);
        if (width >= 820 && (g.bar.l < 0 || g.bar.r > g.panel.l)) throw new Error(`at ${width} px the toolbar is out of reach: ${j(g)}`);
      }
    });

    await step('at a draft shown at full size the signals are the page\'s own and say so: what was read on the page, nothing marked on the draft, nothing read there, nothing made from there', async () => {
      const n0 = problems.length;
      const QUOTE = 'variant:/blocks/variants/set-aaaaa1/quote-first';
      const LIVE = 'These are the signals of the page as it is live. The draft on screen has no visits yet, so nothing is marked on it.';
      const NONE = 'A draft has no visits yet. The page’s own signals are read on the page: step out of the draft, and turn them on there.';
      // a view of the page the smoke seeds with drafts (/blocks: two teasers and a quote)
      const BLOCKS = { facts: { views: 3100, days: 30, sampled: 150, bounce: 0.6, devices: [{ device: 'mobile', share: 0.6 }, { device: 'desktop', share: 0.4 }], does: [{ key: 'left', share: 0.6 }, { key: 'went', share: 0.4 }], channels: [{ name: 'direct visits', share: 1 }] },
        flow: { links: [], paths: [{ from: 'from direct visits', did: 'left without a click', to: null, by: 'direct visits', value: 0.6 }, { from: 'from direct visits', did: 'clicked in teaser', to: 'to other pages', by: 'direct visits', value: 0.4 }] },
        sections: [{ block: 'teaser', at: 0, text: 'A teaser', saw: 1, clicked: 0.3, devices: {} }, { block: 'teaser', at: 1, text: 'A wide teaser', saw: 0.7, clicked: 0.1, devices: {} }, { block: 'quote', at: 2, text: 'A quote.', saw: 0.4, clicked: 0, devices: {} }], groups: [] };
      const c = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      made.push(c);
      await before(c, { __SL_API: API, __SL_UI: 'next' });
      await c.addInitScript((sp) => { try { localStorage.setItem('sl:space', sp); localStorage.setItem('sl:theme', 'dark'); } catch {} }, PAGES_SPACE);
      const p = await c.newPage();
      watch(p, API, problems);
      await serve(p);
      state.view = BLOCKS;
      const $p = (q) => p.locator(`#stardust-host ${q}`);
      const on = (what) => until(() => { const x = window.__slNext.signals(); return x.on && !x.reading && !x.work; }, null, what, p);
      const atDraft = (what) => p.waitForFunction(() => !window.__slNext.step().moving && window.__slNext.draft()?.shown === true && window.__slNext.where().view === 'full', null, { timeout: T(20) }).catch(async () => { throw new Error(`${what}: ${j(await p.evaluate(() => ({ where: window.__slNext.where(), step: window.__slNext.step(), draft: window.__slNext.draft() })))}`); });
      // on the page: the signals are read, with their marks
      await open(p, `${API}/blocks`);
      await $p('.nx-bar').waitFor({ timeout: T(15) });
      await blur(p);
      await p.keyboard.press('d');
      await on('on the page the signals did not come');
      let s = await sig(p);
      if (s.figure?.value !== '3,100 views in 30 days' || s.marks.bars !== 3 || s.draft) throw new Error(`on the page: ${j({ figure: s.figure, marks: s.marks, draft: s.draft })}`);
      await p.keyboard.press('d');
      await until(() => !window.__slNext.signals().on && !document.querySelector('[data-nx-sg]'), null, 'D did not turn the signals off', p);
      // out to the board, in place, and a draft opened at full size from its frame
      await p.keyboard.press('b');
      await p.waitForFunction(() => { const m = window.__slNext.step(); return !m.moving && m.mounted && window.__slNext.where().view === 'board'; }, null, { timeout: T(20) });
      await p.waitForFunction((id) => !!window.__slBoard?.state && [...document.querySelectorAll('.sl-pv-frame')].length > 0, QUOTE, { timeout: T(20) });
      await p.waitForTimeout(1200);
      await p.evaluate((id) => window.__slBoard.select(id), QUOTE);
      await p.locator('.sl-bd-tools button[data-t="open"]').click();
      await atDraft('the draft did not open at full size');
      await p.waitForTimeout(300);
      const reads = state.reads;
      // D at the draft: the page's own signals, said as the page's first; no mark on the draft; nothing read
      await blur(p);
      await p.keyboard.press('d');
      await on('at the draft the signals did not come');
      await p.waitForTimeout(400);
      s = await sig(p);
      const first = await $p('.nx-sg-main > :first-child').innerText();
      if (s.face !== 'signals' || s.draft !== LIVE || first !== LIVE || s.figure?.value !== '3,100 views in 30 days' || s.figure.large !== 1 || s.look || s.reach !== 'page') throw new Error(`at the draft: ${j({ face: s.face, draft: s.draft, first, figure: s.figure, look: s.look, reach: s.reach })}`);
      if (await p.locator('[data-nx-sg]').count() || s.marks.bars || s.marks.circles || s.marks.rings || s.marks.place || state.reads !== reads) throw new Error(`at the draft something is marked or read: ${j({ marks: s.marks, reads: state.reads - reads })}`);
      await shot('07b-draft-dark', p);
      // a suggested action ticked there: "Do these" is off, and the panel says why beside it
      if (s.rows.length) {
        await $p('.nx-sg-main .nx-sg-act >> nth=0').locator('input[type="checkbox"]').check();
        await until(() => window.__slNext.signals().note === 'These are about the page. Step out of the draft to make them.' && !window.__slNext.signals().go, null, 'at a draft "Do these" is not off with its reason', p);
        await $p('.nx-sg-main .nx-sg-act >> nth=0').locator('input[type="checkbox"]').uncheck();
      }
      // D again: off, and the draft is still the view
      await p.keyboard.press('d');
      await until(() => !window.__slNext.signals().on, null, 'D did not turn the signals off at the draft', p);
      if (!(await p.evaluate(() => window.__slNext.draft()?.shown === true))) throw new Error('the draft is no longer the view');
      // a draft opened by its address (a load: nothing was read on the page): one line, no figure, no "no usage data", no read
      await open(p, `${API}/blocks?sl-draft=vs_aaaaa1:quote-first`);
      await atDraft('the draft named by the address did not come');
      const reads2 = state.reads;
      await blur(p);
      await p.keyboard.press('d');
      await until(() => window.__slNext.signals().on && window.__slNext.signals().face === 'signals', null, 'at the draft by its address the signals did not come', p);
      await p.waitForTimeout(600);
      s = await sig(p);
      if (s.draft !== NONE || s.figure || s.charts.length || s.none || await p.locator('[data-nx-sg]').count() || state.reads !== reads2 || await $p('.nx-sg-main [data-sg="connect"]').count()) throw new Error(`at a draft with nothing read: ${j({ draft: s.draft, figure: s.figure, charts: s.charts, none: s.none, reads: state.reads - reads2 })}`);
      await p.keyboard.press('d');
      await until(() => !window.__slNext.signals().on, null, 'D did not turn the signals off', p);
      await p.waitForTimeout(300);
      forget(n0);
    });

    await step('a read that fails says that it failed and why, with "Read again"; never "no usage data yet"; the work line ends and the suggested actions are still read', async () => {
      const n0 = problems.length;
      const errors = [];
      const onError = (e) => errors.push(e.message);
      page.on('pageerror', onError);
      const WANT = { http: 'The usage data could not be read: The usage data could not be reached (HTTP 502).', event: 'The usage data could not be read: The usage data service timed out.', abort: /^The usage data could not be read: .*[Ff]etch.*\.$/ };
      try {
        for (const [i, mode] of ['http', 'event', 'abort'].entries()) {
          await fresh(`${API}/used-${'hij'[i]}`);
          state.fail = mode;
          await blur();
          await page.keyboard.press('d');
          await read(`the signals did not come to rest after a read that fails (${mode})`);
          await page.waitForTimeout(300);
          const s = await sig();
          const words = await $('.nx-sg-main').innerText();
          const ok = typeof WANT[mode] === 'string' ? s.failed === WANT[mode] : WANT[mode].test(s.failed);
          if (!ok || s.none || /no usage data yet/.test(words) || s.figure || s.charts.length || s.marks.bars || !(await $('.nx-sg-main [data-sg="again"]').count()) || await $('.nx-sg-main [data-sg="connect"]').count()) throw new Error(`a read that fails (${mode}): ${j({ failed: s.failed, none: s.none, figure: s.figure, words: words.slice(0, 200) })}`);
          // the work line ended, and the suggested actions were read all the same
          if (s.work || s.reading || /Reading what could be better/.test(words) || !/Suggested, from what the visitors do/.test(words)) throw new Error(`after a read that fails (${mode}) the panel still reads: ${j({ work: s.work, reading: s.reading, words: words.slice(-200) })}`);
          // the same under "Usage data"
          await $('.nx-sg-main [data-sg="add"]').click();
          await $('.nx-sg-main .nx-sg-add [data-k="usage"]').click();
          await until(() => window.__slNext.signals().screen === 'usage', null, '"Usage data" did not open');
          const home = await $('.nx-sg-scr .nx-sg-scrb').innerText();
          if (!/could not be read/.test(home) || /no usage data yet|NaN/.test(home) || !(await $('.nx-sg-scr [data-sg="again"]').count())) throw new Error(`"Usage data" after a read that fails (${mode}): ${home}`);
          await $('.nx-sg-scr [data-sg="back"]').click();
          // "Read again", once the data can be read: the figure
          state.fail = null;
          await $('.nx-sg-main [data-sg="again"]').click();
          await until(() => window.__slNext.signals().figure?.value === '8,200 views in 30 days' && !window.__slNext.signals().failed, null, `"Read again" after a read that fails (${mode})`);
          await page.mouse.move(700, 450);
          await blur();
          await page.keyboard.press('d');
          await off('D did not turn the signals off');
        }
        if (errors.length) throw new Error(`a read that fails left an error on the page: ${errors.join('; ')}`);
        if ((await toasts()).length) throw new Error(`a toast was shown: ${j(await toasts())}`);
      } finally {
        state.fail = null;
        page.off('pageerror', onError);
        for (let i = problems.length - 1; i >= n0; i -= 1) if (/variants\/data|usage data|Failed to fetch|fetch/i.test(problems[i])) problems.splice(i, 1);
      }
    });

    await step('the marks follow their parts when the page\'s layout moves with no scroll: a banner that comes late, a block that grows', async () => {
      await fresh(`${API}/used-k`);
      await blur();
      await page.keyboard.press('d');
      await read('the signals did not come');
      await page.waitForTimeout(300);
      // where each mark is against the part it is about: a circle on its link, a bar beside its block, the ring on the picture
      const gaps = () => page.evaluate(() => {
        const l = document.querySelector('[data-nx-sg]').shadowRoot;
        const mid = (el) => { const r = el.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
        const top = (el) => el.getBoundingClientRect().top;
        const link = mid(document.querySelector('.hero a[href="/apply"]'));
        const circle = mid(l.querySelector('.circle'));
        const blocks = ['hero', 'cards', 'faq'].map((b) => top(document.querySelector(`.${b}.block`)));
        const bars = [...l.querySelectorAll('.bar:not(.most)')].map(top);
        const chips = [...l.querySelectorAll('.chip')].filter((c) => /saw this/.test(c.textContent)).map(top);
        return { circle: [Math.round(circle[0] - link[0]), Math.round(circle[1] - link[1])], bars: bars.map((y, i) => Math.round(y - blocks[i])), chips: chips.map((y, i) => Math.round(y - blocks[i])), strip: Math.round(l.querySelector('.strip').getBoundingClientRect().left), y: scrollY };
      });
      const at = (g) => g.circle.join() === '0,0' && g.bars.join() === '2,2,2' && g.chips.join() === '6,6,6' && g.strip === 0;
      const g0 = await gaps();
      if (!at(g0)) throw new Error(`at rest the marks are ${j(g0)}`);
      // 300 px come at the top of the page, with no scroll and no press
      await page.evaluate(() => { const b = document.createElement('div'); b.id = 'late'; b.style.height = '300px'; document.querySelector('main').prepend(b); });
      await page.waitForFunction(() => { const l = document.querySelector('[data-nx-sg]').shadowRoot; const a = document.querySelector('.hero a[href="/apply"]').getBoundingClientRect(); const c = l.querySelector('.circle').getBoundingClientRect(); return Math.abs((c.top + c.height / 2) - (a.top + a.height / 2)) < 1.5; }, null, { timeout: T(2) }).catch(async () => { throw new Error(`300 px came at the top of the page and the marks stayed: ${j(await gaps())}`); });
      const g1 = await gaps();
      if (!at(g1) || g1.y !== 0) throw new Error(`after 300 px came at the top: ${j(g1)}`);
      // a block grows (what an accordion or a picture that comes late does): the blocks under it move, and their marks
      await page.evaluate(() => { document.querySelector('.hero.block').style.paddingBottom = '180px'; });
      await page.waitForFunction(() => { const l = document.querySelector('[data-nx-sg]').shadowRoot; const b = document.querySelector('.cards.block').getBoundingClientRect(); const bars = [...l.querySelectorAll('.bar:not(.most)')]; return Math.abs(bars[1].getBoundingClientRect().top - b.top - 2) < 1.5; }, null, { timeout: T(2) }).catch(async () => { throw new Error(`a block grew and the marks under it stayed: ${j(await gaps())}`); });
      const g2 = await gaps();
      if (!at(g2)) throw new Error(`after a block grew: ${j(g2)}`);
      await page.keyboard.press('d');
      await off('D did not turn the signals off');
    });

    await step('the marks are on their parts on a page whose body is positioned and set off, and on a page that scrolls inside a container', async () => {
      const gaps = () => page.evaluate(() => {
        const l = document.querySelector('[data-nx-sg]').shadowRoot;
        const mid = (el) => { const r = el.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
        const link = mid(document.querySelector('.hero a[href="/apply"]'));
        const circle = mid(l.querySelector('.circle'));
        const block = document.querySelector('.cards.block').getBoundingClientRect();
        const bar = [...l.querySelectorAll('.bar:not(.most)')][1].getBoundingClientRect();
        const img = mid(document.querySelector('.hero img'));
        const ring = mid(l.querySelector('.ring'));
        return { circle: [Math.round(circle[0] - link[0]), Math.round(circle[1] - link[1])], bar: Math.round(bar.top - block.top), strip: Math.round(l.querySelector('.strip').getBoundingClientRect().left), barLeft: Math.round(bar.left), ring: [Math.round(ring[0] - img[0]) <= 0, Math.round(ring[1] - img[1]) <= 0] };
      });
      const want = '{"circle":[0,0],"bar":2,"strip":0,"barLeft":0,"ring":[true,true]}';
      const pages = [
        ['a body 1,000 px wide, centred and positioned', 'body{position:relative;width:1000px;margin:0 auto}'],
        ['a positioned body that starts 60 px down', 'body{position:relative;margin-top:60px}'],
        ['a body moved by a transform', 'body{transform:translate(40px,30px)}'],
      ];
      for (const [i, [name, css]] of pages.entries()) {
        await fresh(`${API}/used-${'lmn'[i]}`);
        await page.evaluate((c) => { const st = document.createElement('style'); st.textContent = c; document.head.append(st); }, css);
        await page.waitForTimeout(200);
        await blur();
        await page.keyboard.press('d');
        await read('the signals did not come');
        await page.waitForTimeout(400);
        const g = await gaps();
        if (j(g) !== want) throw new Error(`on ${name} the marks are off their parts: ${j(g)}`);
        if (i === 0) await shot('07b-body-set-off');
        await page.keyboard.press('d');
        await off('D did not turn the signals off');
      }
      // the page scrolls inside a container: the marks follow as it is scrolled
      await fresh(`${API}/used-o`);
      await page.evaluate(() => { const st = document.createElement('style'); st.textContent = 'html,body{height:100%;margin:0;overflow:hidden}main{height:100vh;overflow:auto}'; document.head.append(st); });
      await page.waitForTimeout(200);
      await blur();
      await page.keyboard.press('d');
      await read('the signals did not come');
      await page.waitForTimeout(400);
      let g = await gaps();
      if (j(g) !== want) throw new Error(`on a page that scrolls inside a container the marks are off their parts: ${j(g)}`);
      await page.evaluate(() => { document.querySelector('main').scrollTop = 140; });
      await page.waitForFunction(() => { const l = document.querySelector('[data-nx-sg]').shadowRoot; const a = document.querySelector('.hero a[href="/apply"]').getBoundingClientRect(); const c = l.querySelector('.circle').getBoundingClientRect(); return Math.abs((c.top + c.height / 2) - (a.top + a.height / 2)) < 1.5; }, null, { timeout: T(2) }).catch(async () => { throw new Error(`the container was scrolled and the marks stayed: ${j(await gaps())}`); });
      g = await gaps();
      if (j(g) !== want) throw new Error(`after the container was scrolled: ${j(g)}`);
      await page.keyboard.press('d');
      await off('D did not turn the signals off');
    });

    await step('a question asked while the signals show is answered in its card, on screen: the signals give way to it', async () => {
      await fresh(`${API}/used-s`);
      await blur();
      await page.keyboard.press('d');
      await read('the signals did not come');
      // a question about Stardust itself, typed in the panel's ask (just ask answers it in a card of its own, with no part)
      await $('.nx-panel .nx-ask textarea').fill('Where are my changes saved?');
      await page.keyboard.press('Enter');
      await page.waitForFunction(() => window.__stardustLive.state.threads.some((x) => x.kind === 'answer'), null, { timeout: T(15) }).catch(async () => { throw new Error(`the question made no answer's card: ${j(await page.evaluate(() => window.__stardustLive.state.threads.map((x) => x.kind || 'comment')))}`); });
      await page.waitForFunction(() => !Object.keys(window.__stardustLive.state.working || {}).length, null, { timeout: T(60) });
      await page.waitForTimeout(400);
      const seen = await page.evaluate(() => {
        const r = document.getElementById('stardust-host').shadowRoot;
        const c = r.querySelector('.nx-card.open');
        const s = window.__slNext.signals();
        return { on: s.on, face: s.face, card: !!c && c.getClientRects().length > 0, words: c ? c.textContent.replace(/\s+/g, ' ').trim().slice(0, 80) : '', marks: document.querySelectorAll('[data-nx-sg]').length };
      });
      if (seen.on || seen.face !== 'changes' || !seen.card || seen.marks) throw new Error(`the answer to a question asked while the signals show: ${j(seen)}`);
      await shut();
    });

    // (the site's own signals are the piece after this one's, next-09d-site-signals: there D and the place show them, in the
    // panel. What this step holds is this piece's part: the page's signals stay off, nothing is marked on the page, no load)
    await step('on the design system\'s board (the site as found) D and "as it is used" are the site\'s signals: the page\'s own stay off and nothing is marked on the page', async () => {
      const n0 = problems.length;
      await fresh(`${API}/used-r?sl-system`);
      await page.locator('.sl-cv-bar').waitFor({ timeout: T(30) });
      await until(() => window.__slNext.siteSignals?.() != null, null, 'the site is not up');
      const url0 = page.url();
      const b = await page.evaluate(() => window.__slNext.bar());
      if (b.off.includes('used') || !/^As it is used( D)?$/.test(b.tips.used)) throw new Error(`on the design system's board the place says ${j({ off: b.off, tip: b.tips.used })}`);
      await page.mouse.move(700, 300);
      await blur();
      await page.keyboard.press('d');
      await until(() => window.__slNext.siteSignals().on, null, 'D on the design system\'s board did not show the site\'s signals');
      let s = await sig();
      if (s.on || await page.locator('[data-nx-sg]').count() || page.url() !== url0) throw new Error(`D on the design system's board: ${j({ on: s.on, url: page.url() })}`);
      await page.keyboard.press('d');
      await until(() => !window.__slNext.siteSignals().on, null, 'D again did not turn the site\'s signals off');
      await place('used').click({ force: true });
      await until(() => window.__slNext.siteSignals().on, null, 'a press on the place did not show the site\'s signals');
      s = await sig();
      if (s.on || await page.locator('[data-nx-sg]').count() || page.url() !== url0) throw new Error(`a press on "as it is used" on the design system's board: ${j({ on: s.on, url: page.url() })}`);
      await place('used').click({ force: true });
      await until(() => !window.__slNext.siteSignals().on, null, 'a second press did not turn them off');
      // just ask's move there is refused in words
      const made = await page.evaluate(() => window.__slNext.move({ move: 'view', view: 'used' }));
      const last = await page.evaluate(() => window.__slNext.moves().at(-1));
      if (made !== false || (await sig()).on || !/board/i.test(String(last?.says || ''))) throw new Error(`the move "used" on the design system's board: ${j({ made, last })}`);
      await page.waitForTimeout(500);
      forget(n0);
    });

    await step('act or ask and the suggested actions are sent the mark "outsideQuotes" by the new interface; with the switch off their bodies are today\'s, byte for byte', async () => {
      // (the server reads quoted words as content only for a request that carries the mark: every request the new interface
      // makes to these four routes carries it, and today's interface sends what it always sent)
      const ROUTES = ['ask/route', 'define/actions', 'define/split', 'define/do'];
      const WORDS = 'Make “A place to start” bolder';
      const grab = (store, origin) => (rq) => {
        if (rq.method() !== 'POST') return;
        const u = new URL(rq.url());
        const r = u.pathname.replace(/^\/api\//, '');
        if (u.origin === origin && ROUTES.includes(r) && !(r in store)) store[r] = rq.postData() || '';
      };
      const have = async (store, route, what) => {
        for (let i = 0; i < 160 && !(route in store); i += 1) await new Promise((ok) => { setTimeout(ok, 250); });
        if (!(route in store)) throw new Error(`${what}: nothing was sent to ${route}`);
      };
      // act or ask is answered here, the same both ways (the request is made at the part, as asked); "Do these" is held
      const held = async (p, api) => {
        await p.route(`${api}/api/ask/route`, (rt) => rt.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ act: { output: 'element', text: JSON.parse(rt.request().postData() || '{}').text } }) }));
        await p.route(`${api}/api/define/do`, (rt) => rt.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ error: 'held by the smoke' }) }));
      };
      const ask = async (p, store, what) => {
        await p.evaluate((tx) => { window.__slAsk(document.querySelector('.hero h1'), tx).catch(() => {}); }, WORDS);
        await have(store, 'ask/route', what);
        await p.waitForFunction(() => window.__stardustLive.state.threads.length > 0 && !Object.keys(window.__stardustLive.state.working || {}).length, null, { timeout: T(60) });
      };
      const n0 = problems.length;
      // ---- the switch on: the ask at a part, then the signals' actions ----
      const on = {};
      const gOn = grab(on, API);
      await fresh(`${API}/used-m`);
      page.on('request', gOn);
      await held(page, API);
      try {
        await ask(page, on, 'the switch on');
        await page.keyboard.press('Escape');
        await shut();
        await page.mouse.move(700, 450);
        await blur();
        await page.keyboard.press('d');
        await read('D did not show the signals');
        await have(on, 'define/actions', 'the switch on');
        await until(() => window.__slNext.signals().rows.length > 0, null, 'the signals list no suggested action');
        await $('.nx-sg-main .nx-sg-act >> nth=0').locator('input[type="checkbox"]').check({ timeout: T(8) }).catch(async (e) => { throw new Error(`the first suggested action could not be ticked: ${String(e.message).split('\n').slice(0, 8).join(' / ').slice(0, 600)}; ${j((await sig()).rows)}`); });
        await have(on, 'define/split', 'the switch on');
        await until(() => !!window.__slNext.signals().go, null, 'one ticked: no "Do these"');
        await $('.nx-sg-foot [data-sg="go"]').click();
        await have(on, 'define/do', 'the switch on');
      } finally {
        page.off('request', gOn);
        await page.unroute(`${API}/api/ask/route`).catch(() => {});
        await page.unroute(`${API}/api/define/do`).catch(() => {});
      }
      // ---- the switch off: the same, in today's interface (the page's board has the suggested actions) ----
      const off = {};
      const p = await context({ api: API_OFF, ui: null });
      p.on('request', grab(off, API_OFF));
      await p.route(`${API_OFF}/api/variants/data`, async (rt) => {
        const body = JSON.parse(rt.request().postData() || '{}');
        const r = await p.request.post(`${API_OFF}/api/variants/data/keep`, { data: { url: body.url, space: body.space, sess: body.sess, data: VIEW } });
        const kept = await r.json();
        if (!kept.data) throw new Error(`the server that keeps the new interface off did not keep the view: ${j(kept)}`);
        return rt.fulfill({ status: 200, contentType: 'text/event-stream', body: `data: ${JSON.stringify({ type: 'data', data: kept.data })}\n\n` });
      });
      await held(p, API_OFF);
      await open(p, `${API_OFF}/used-m`);
      await p.locator('#stardust-host .bar').waitFor({ timeout: T(15) });
      await ask(p, off, 'the switch off');
      await open(p, `${API_OFF}/used-m?sl-variants`);
      await p.locator('.sl-cv-nav .sl-pg-acts').waitFor({ timeout: T(20) });
      await p.waitForFunction(() => /Tick the ones to do/.test(document.querySelector('.sl-cv-nav .sl-pg-acts').textContent), null, { timeout: T(40) }).catch(async () => { throw new Error(`today's board lists no suggested action: ${j(await p.evaluate(() => document.querySelector('.sl-cv-nav .sl-pg-acts')?.textContent.replace(/\s+/g, ' ').slice(0, 300)))}`); });
      await have(off, 'define/actions', 'the switch off');
      // (the board's own bars lie over the panel's rows for a pointer here: the tick and the press are made on the elements)
      await p.evaluate(() => document.querySelector('.sl-pg-acts .act input[type="checkbox"]').click());
      await have(off, 'define/split', 'the switch off');
      await p.waitForFunction(() => { const g = document.querySelector('.sl-pg-acts .go'); return !!g && !g.hidden && !g.disabled; }, null, { timeout: T(10) });
      await p.evaluate(() => document.querySelector('.sl-pg-acts .go').click());
      await have(off, 'define/do', 'the switch off');
      // ---- each body both ways ----
      // (what differs between the two windows by itself: the page's address and what names the window, set to the other's)
      const OWN = ['url', 'title', 'code', 'space', 'sess', 'board'];
      for (const route of ROUTES) {
        const a = JSON.parse(on[route]);
        const b = JSON.parse(off[route]);
        if (a.outsideQuotes !== true) throw new Error(`with the switch on, ${route} is sent no mark: ${on[route].slice(0, 600)}`);
        if (/outsideQuotes/.test(off[route])) throw new Error(`with the switch off, ${route} is sent the mark: ${off[route].slice(0, 600)}`);
        const want = { ...a };
        delete want.outsideQuotes;
        for (const k of OWN) {
          if (k in b) want[k] = b[k];
        }
        // (an action's id is given by the server that suggested it: each window has its own server)
        if (Array.isArray(want.ticked) && want.ticked.length === 1 && b.ticked?.length === 1) want.ticked = [{ ...want.ticked[0], id: b.ticked[0].id }];
        if (JSON.stringify(want) !== off[route]) throw new Error(`${route}, the switch off: its body is not the new interface's without the mark, byte for byte: ${j({ off: off[route].slice(0, 500), on: on[route].slice(0, 500) })}`);
      }
      if (JSON.parse(on['ask/route']).text !== WORDS || JSON.parse(on['ask/route']).where !== 'comment') throw new Error(`the request at the part, as sent to act or ask: ${on['ask/route'].slice(0, 400)}`);
      // every caller: no line of the overlay asks one of the four routes without the mark (a board's and the site's suggested
      // actions ask them too: a piece that adds a caller and forgets the mark is named here)
      const src = await (await fetch(`${API}/overlay.js`)).text();
      const calls = src.split('\n').filter((l) => /api\('(ask\/route|define\/(actions|split|do))'/.test(l));
      const bare = calls.filter((l) => !/outsideQuotes/.test(l)).map((l) => l.trim().slice(0, 140));
      if (calls.length < 5 || bare.length) throw new Error(`of the ${calls.length} lines of the overlay that ask act or ask or the suggested actions, ${bare.length} send no mark: ${j(bare)}`);
      forget(n0);
    });

    await step("with the switch off: D is today's usage tool, the page's board with its Usage data panel, as it is; no signals, no marks", async () => {
      const n0 = problems.length;
      const p = await context({ api: API_OFF, ui: null });
      const $p = (q) => p.locator(`#stardust-host ${q}`);
      await open(p, `${API_OFF}/used`);
      await $p('.bar').waitFor({ timeout: T(15) });
      const s = await p.evaluate(() => {
        const r = document.getElementById('stardust-host').shadowRoot;
        return { ui: window.__stardustLive.ui, next: typeof window.__slNext, face: r.querySelectorAll('.nx-sg, .nx-panel').length, op: r.querySelector('.bar .op')?.dataset.tip || r.querySelector('.bar .op')?.title || '', acts: Object.keys(window.__slActs).join() };
      });
      if (s.ui !== 'now' || s.next !== 'undefined' || s.face || s.acts !== 'open,read,mark,state') throw new Error(`with the switch off: ${j(s)}`);
      await p.mouse.move(700, 450);
      await blur(p);
      // D from the page: the page's board (a load), with today's Usage data panel
      await p.keyboard.press('d');
      await p.waitForURL(/sl-variants/, { timeout: T(15) });
      await p.waitForLoadState('load');
      await tags(p, API_OFF);
      await p.locator('.sl-cv-nav').waitFor({ timeout: T(20) });
      await p.locator('.sl-cv-nav .sl-pg-acts').waitFor({ timeout: T(20) });
      await p.waitForFunction(() => /Nothing stands out|Tick the ones to do|could not be read/.test(document.querySelector('.sl-cv-nav .sl-pg-acts').textContent), null, { timeout: T(40) });
      await p.waitForFunction(() => !document.querySelector('.sl-cv-nav').classList.contains('shut'), null, { timeout: T(20) }).catch(() => { throw new Error('D from the page did not open the Usage data panel on the board'); });
      const old = await p.evaluate(() => {
        const nav = document.querySelector('.sl-cv-nav');
        return { head: nav.querySelector('.hd b').textContent, w: Math.round(nav.getBoundingClientRect().width), acts: nav.querySelector('.sl-pg-acts h4, .sl-pg-acts .t, .sl-pg-acts')?.textContent.replace(/\s+/g, ' ').trim().slice(0, 80), h4: [...nav.querySelectorAll('h4')].map((x) => x.textContent), marks: document.querySelectorAll('[data-nx-sg]').length, nx: document.getElementById('stardust-host').shadowRoot.querySelectorAll('.nx-sg, .nx-panel, .nx-bar button').length, shut: nav.classList.contains('shut') };
      });
      if (old.head !== 'Usage data' || old.w !== 290 || !/^Suggested, from what the visitors do/.test(old.acts) || !['What you know', 'Anything to keep or avoid', 'Evidence skills'].every((h) => old.h4.includes(h)) || old.marks || old.nx || old.shut) throw new Error(`today's Usage data panel: ${j(old)}`);
      // (with nothing to suggest today's board then opens the Ask bar with the cursor in it, ready for what to improve: it is
      // waited for, so that the key pressed next is not a letter typed there)
      await $p('.xaskbar textarea').waitFor({ timeout: T(15) });
      await p.waitForFunction(() => !!document.getElementById('stardust-host').shadowRoot.activeElement?.closest('.xaskbar'), null, { timeout: T(10) }).catch(() => {});
      await p.waitForTimeout(300);
      // D there closes it and opens it, as today
      await blur(p);
      await p.keyboard.press('d');
      await p.waitForFunction(() => document.querySelector('.sl-cv-nav').classList.contains('shut'), null, { timeout: T(5) });
      await p.keyboard.press('d');
      await p.waitForFunction(() => !document.querySelector('.sl-cv-nav').classList.contains('shut'), null, { timeout: T(5) });
      await p.waitForTimeout(500);
      forget(n0);
    });
  } finally {
    await page.unroute(`${API}/api/variants/data`).catch(() => {});
    for (const c of made) await c.close().catch(() => {});
    await back();
  }
}
