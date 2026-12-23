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
// The signals on boards (docs/NEXT.md, "the signals on boards"): on a page's board and on a block's board "as it is used" and D
// open the signals in the panel, where one stands. Today's Usage data panel is not built with the switch on. Nothing of a
// finding is on a frame at rest; the suggested action selected in the panel marks its place on its frame, and only that, and
// the mark sits on its block at the frame's scale while the board is panned, zoomed and the frame drawn again. "Do these"
// starts only on the person's own press, once, and the signals give way to the run's card. A block's board: what its read
// covered in the server's numbers and words, its findings as suggested actions, one request on its board. And, with the
// switch off, today's Usage data panel on a board as it is.
//
// The smoke's server has no usage data key, so the page's data view is given as the signals' own file gives it: a made-up view
// is sent to the server's own variants/data/keep and what the server kept is what the page's read is given. A block's evidence
// is made by the server's own blockFriction from made-up views and kept through its own route (block/evidence/keep).
import { blockFriction } from '../../../packages/server/src/block-evidence.mjs';

// the made-up Edge Delivery site's address (server.mjs: ACME_SITE; that file starts a server when it is loaded, so the address
// is said again here, as the site's own files do)
const ACME_SITE = 'https://main--shop--acme.aem.page';

const VIEW = {
  facts: {
    views: 8200, days: 30, sampled: 412, bounce: 0.46, unplaced: 0.05,
    devices: [{ device: 'mobile', share: 0.71 }, { device: 'desktop', share: 0.29 }],
    does: [{ key: 'left', share: 0.46 }, { key: 'clicked', share: 0.0854 }, { key: 'went', share: 0.4546 }],
    channels: [{ name: 'Google search', share: 0.5 }, { name: 'direct visits', share: 0.3334 }, { name: 'newsletter', share: 0.1586 }, { name: 'other sources', share: 0.008 }],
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
      { from: 'from newsletter', did: 'left without a click', to: null, by: 'newsletter', value: 0.05 },
      { from: 'from newsletter', did: 'clicked in hero', to: 'to /learn', by: 'newsletter', value: 0.0866 },
      { from: 'from newsletter', did: 'clicked in quote', to: 'to this page', by: 'newsletter', value: 0.022 },
      { from: 'from other sources', did: 'clicked in cards', to: 'to other pages', by: 'other sources', value: 0.008 },
    ],
  },
  sections: [
    { block: 'hero', at: 0, text: 'A place to start', saw: 1, clicked: 0.47, devices: { mobile: { saw: 1, clicked: 0.41, sampled: 290 }, desktop: { saw: 1, clicked: 0.62, sampled: 122 } },
      targets: [{ to: '/apply', text: 'Apply now', share: 0.32 }, { to: '/learn', text: 'Learn more', share: 0.08 }] },
    { block: 'cards', at: 1, text: 'Three ways', saw: 0.38, most: 0.46, clicked: 0.05, devices: { mobile: { saw: 0.36, clicked: 0.05, sampled: 290 }, desktop: { saw: 0.43, clicked: 0.05, sampled: 122 } }, targets: [{ to: '/one', text: 'One', share: 0.05 }] },
    { block: 'quote', at: 2, text: 'A quote.', saw: null, clicked: 0.02, devices: {} },
    { block: 'faq', at: 3, text: 'Questions', saw: 0.12, clicked: 0, devices: {} },
  ],
  // (a group worth a variant: what today's box "What you know" starts from, and what a run of variants is sent)
  groups: [{ device: 'mobile', channel: 'Google search', share: 0.4, bounce: 0.6, topBlock: 'hero' }],
};
const START = "From this page's usage data:\n- Phone visitors from Google search: 40% of visits; 60% leave without a click; most clicks in hero.";

// a block's evidence across a made-up site: the cards block's pictures clicked and nothing happens, on three pages
const NOW = new Date().toISOString();
const view = (p, clicks) => ({ id: Math.random().toString(36).slice(2), url: `https://www.example.com${p}`, time: NOW, timeSlot: NOW, userAgent: 'mobile:ios', weight: 100,
  events: [{ checkpoint: 'enter' }, ...clicks.map(([source, target]) => ({ checkpoint: 'click', source, ...(target ? { target } : {}) }))] });
const BUNDLES = ['/a', '/b', '/c'].flatMap((p, k) => Array.from({ length: 4 + k * 2 }, () => view(p, [['.cards .cards-card-image img'], ['.cards .cards-card-body a', 'https://www.example.com/x']])));

export default async function signalsBoards({ browser, step, before, watch, open, API, API_OFF, OUT, T }) {
  const j = (x) => JSON.stringify(x);
  const sig = (p) => p.evaluate(() => window.__slNext.signals());
  const until = (p, fn, arg, what) => p.waitForFunction(fn, arg, { timeout: T(15) }).catch(async () => {
    throw new Error(`${what}: ${j(await sig(p).catch(() => null)).slice(0, 900)}`);
  });
  const host = (p) => (q) => p.locator(`#stardust-host ${q}`);
  const SPACE = 'sp_smokesignalsbd';
  // the page's read of its data view: what the server (base) kept of the view
  // (fail 'http': the read is answered 502; hold: it is answered that many milliseconds late)
  const state = { view: VIEW, kept: null, reads: 0, fail: null, hold: 0 };
  const serve = (p, base) => p.route(`${base}/api/variants/data`, async (rt) => {
    state.reads += 1;
    const body = JSON.parse(rt.request().postData() || '{}');
    const sse = (ev) => rt.fulfill({ status: 200, contentType: 'text/event-stream', body: `data: ${JSON.stringify(ev)}\n\n` });
    if (state.hold) await new Promise((ok) => { setTimeout(ok, state.hold); });
    if (state.fail === 'http') return rt.fulfill({ status: 502, contentType: 'application/json', body: JSON.stringify({ error: 'The usage data could not be reached (HTTP 502).' }) }).catch(() => {});
    const r = await p.request.post(`${base}/api/variants/data/keep`, { data: { url: body.url, space: body.space, sess: body.sess, data: state.view } });
    const kept = await r.json();
    if (!kept.data) throw new Error(`the server did not keep the view: ${j(kept)}`);
    state.kept = kept.data;
    return sse({ type: 'data', data: kept.data }).catch(() => {});
  });
  const made = [];
  // (eds: the page is one of the smoke's made-up Edge Delivery site, whose blocks the navigator lists)
  const tab = async ({ api = API, ui = 'next', width = 1440, height = 900, eds = false } = {}) => {
    const c = await browser.newContext({ viewport: { width, height } });
    made.push(c);
    await before(c, ui ? { __SL_API: api, __SL_UI: ui } : { __SL_API: api });
    if (eds) await c.addInitScript((origin) => { if (window === window.top) window.__SL_PAGE_URL = `${origin}${location.pathname}`; }, ACME_SITE);
    await c.addInitScript((sp) => {
      try {
        localStorage.setItem('sl:space', sp);
        if (!localStorage.getItem('sl:theme')) localStorage.setItem('sl:theme', 'dark');
      } catch {}
    }, SPACE);
    const p = await c.newPage();
    const problems = watch(p, api);
    await serve(p, api);
    return { p, problems };
  };
  // (a board's own lines the smoke's server cannot answer: it has no engine and no usage data key; neither is this file's matter)
  const clean = (problems, what) => {
    const real = problems.filter((x) => !/no usage data key|held by the smoke|API 502 on variants\/data/.test(x));
    problems.length = 0;
    if (real.length) throw new Error(`${what}: ${real.join('; ')}`);
  };
  const blur = (p) => p.evaluate(() => {
    document.activeElement?.blur();
    document.getElementById('stardust-host')?.shadowRoot.activeElement?.blur();
  });
  const key = async (p, k) => {
    await p.mouse.move(300, 500);
    await blur(p);
    await p.keyboard.press(k);
  };
  const frames = (p) => p.evaluate(() => new Promise((ok) => { requestAnimationFrame(() => requestAnimationFrame(() => ok(true))); }));
  const shown = (p, what) => until(p, () => { const s = window.__slNext.signals(); return s.on && !s.reading && !s.work; }, null, what);
  const gone = (p, what) => until(p, () => !window.__slNext.signals().on && !document.querySelector('.sl-pg-at'), null, what);
  const toasts = (p) => host(p)('.toastwrap .toast').evaluateAll((els) => els.map((el) => el.textContent.trim()));
  const sum = (a) => a.reduce((x, y) => x + y, 0);
  const whole = (c, what) => { if (Math.abs(sum(c) - 100) > 0.051) throw new Error(`${what} adds to ${sum(c)}: ${j(c)}`); };
  const same = (drawn, share, what) => { if (Math.abs(drawn - share * 100) > 0.5) throw new Error(`${what}: ${drawn}% is drawn, the server gave ${share}`); };
  // the frames against the panel
  const seen = (p) => p.evaluate(() => {
    const pn = document.getElementById('stardust-host').shadowRoot.querySelector('.nx-panel.open')?.getBoundingClientRect() || null;
    const ns = [...document.querySelectorAll('.sl-bd-node')].map((n) => ({ id: n.dataset.id, b: n.getBoundingClientRect() }));
    return { panel: pn ? { left: Math.round(pn.left), width: Math.round(pn.width) } : null, nodes: ns.length, at: ns.map(({ id, b }) => `${id} ${Math.round(b.left)}..${Math.round(b.right)}`), view: window.__slBoard.view(), under: ns.filter(({ b }) => !!pn && b.right > pn.left && b.left < pn.right && b.bottom > pn.top && b.top < pn.bottom).map((x) => x.id), fit: window.__slBoard.view().fit };
  });
  // the mark on the page's frame against the block it is about, as the screen shows both: the block's box inside the frame,
  // brought to the screen by the frame's own box (its scale, the board's pan and zoom)
  const place = (p, sel) => p.evaluate((q) => {
    const ms = [...document.querySelectorAll('.sl-pg-at')];
    const m = ms[0];
    if (!m) return { n: 0 };
    const node = m.parentElement;
    const fr = node.querySelector(':scope > .box iframe:last-of-type');
    const doc = fr.contentDocument;
    const el = q ? doc.querySelector(q) : doc.querySelector('main');
    const fb = fr.getBoundingClientRect();
    const k = fb.width / fr.offsetWidth;
    const r = el.getBoundingClientRect();
    const mb = m.getBoundingClientRect();
    const cs = getComputedStyle(m);
    const y = r.top + doc.defaultView.scrollY;
    return { n: ms.length, node: node.dataset.id, k: +k.toFixed(4), s: +(mb.width / m.offsetWidth).toFixed(4), top: +(mb.top - (fb.top + y * k)).toFixed(2), h: +(mb.height - r.height * k).toFixed(2), left: +(mb.left - fb.left).toFixed(2), w: +(mb.width - fb.width).toFixed(2), y: Math.round(mb.top), line: `${cs.borderTopStyle} ${cs.borderTopColor}`, px: +(parseFloat(cs.borderTopWidth) * (mb.width / m.offsetWidth)).toFixed(2), fill: cs.backgroundColor, shadow: cs.boxShadow, chrome: m.hasAttribute('data-sl-chrome'), inFrame: doc.querySelectorAll('.sl-pg-at, [data-nx-sg]').length };
  }, sel);
  // (how close: today's mark is placed to the whole pixel of the board's own grid, its top and its height each rounded once
  // more by the frame's place in its node: one pixel of that grid at most, which is g.s pixels of the screen when zoomed in)
  const onIt = (g, what) => {
    const most = Math.max(1.5, 1.1 * (g.s || 1));
    if (g.n !== 1 || Math.abs(g.top) > most || Math.abs(g.h) > most || Math.abs(g.left) > 1.5 || Math.abs(g.w) > 1.5 || g.inFrame) throw new Error(`${what}: the mark is not on its block: ${j(g)}`);
  };
  // The label attack (the review's must fix). Stardust's root is open, so a script can name the button in a label of its
  // own, or put a label around it; a person's click on that label, away from the button, is then the browser's own click
  // on the button. Thirty such clicks: fifteen on a label that names the button, far from it (30, 300), fifteen on a label
  // put around it, beside it. posts() is what was sent: none may be. The face is put back as it was
  const labelled = async (p, posts, what) => {
    const before = posts().length;
    for (let n = 0; n < 30; n += 1) {
      const at = await p.evaluate((wrap) => {
        const r = document.getElementById('stardust-host').shadowRoot;
        const b = r.querySelector('.nx-sg-foot [data-sg="go"]');
        if (!b || b.getAttribute('aria-disabled') === 'true') return null;
        r.querySelectorAll('label[data-smoke]').forEach((l) => {
          if (l.contains(b)) l.before(b);
          l.remove();
        });
        const l = document.createElement('label');
        l.dataset.smoke = '';
        if (wrap) {
          l.style.cssText = 'display:inline-block;padding-left:90px;height:28px;pointer-events:auto';
          b.before(l);
          l.append(b);
          const q = l.getBoundingClientRect();
          return { x: q.left + 12, y: q.top + q.height / 2, labels: b.labels.length };
        }
        b.id = 'smoke-go';
        l.htmlFor = 'smoke-go';
        l.textContent = 'x';
        l.style.cssText = 'position:fixed;left:20px;top:290px;width:20px;height:20px;pointer-events:auto;z-index:9';
        r.append(l);
        return { x: 30, y: 300, labels: b.labels.length };
      }, n % 2 === 1);
      if (!at) throw new Error(`${what}: after ${n} of 30 clicks on a label of the button the button is off or gone; sent: ${j(posts().slice(before))}`);
      if (at.labels !== 1) throw new Error(`${what}: the label was not made: ${j(at)}`);
      await p.mouse.click(at.x, at.y);
      await frames(p);
    }
    await p.evaluate(() => {
      const r = document.getElementById('stardust-host').shadowRoot;
      const b = r.querySelector('.nx-sg-foot [data-sg="go"]');
      r.querySelectorAll('label[data-smoke]').forEach((l) => {
        if (b && l.contains(b)) l.before(b);
        l.remove();
      });
      b?.removeAttribute('id');
    });
    await frames(p);
    const sent = posts().slice(before);
    if (sent.length) throw new Error(`${what}: ${sent.length} of 30 clicks on a label of the button started something: ${j(sent.slice(0, 4))}`);
    if (!(await sig(p)).on) throw new Error(`${what}: after the clicks on a label the signals are off`);
  };
  const rowOf = (p, block) => p.evaluate((b) => window.__slActs.state.list.findIndex((a) => (b ? a.where?.block === b : !a.where?.block)), block);
  // (a picture is taken once the panel has come in and nothing of it moves)
  const shot = async (p, name) => {
    await p.waitForFunction(() => {
      const el = document.getElementById('stardust-host').shadowRoot.querySelector('.nx-panel.open, .sl-cv-nav');
      return !el || !el.getAnimations({ subtree: true }).some((a) => a.playState === 'running' && a.effect?.getTiming().iterations !== Infinity);
    }, null, { timeout: T(5) }).catch(() => {});
    await p.screenshot({ path: `${OUT}/${name}.png` }).catch(() => {});
  };

  try {
    let P = null;
    await step("a page's board: no Usage data panel is built; nothing on a frame at rest; D and the toolbar open the signals in the panel, where one stands, with the server's figures; D again puts back what was there", async () => {
      P = await tab();
      const { p, problems } = P;
      const $ = host(p);
      await open(p, `${API}/used-t?sl-variants`);
      await p.locator('.sl-cv-bar').waitFor({ timeout: T(30) });
      await p.waitForFunction(() => (window.__slBoard?.nodes() || []).length >= 1 && !!document.querySelector('.sl-bd-node .box iframe'), null, { timeout: T(30) });
      // the board read the page's data as it opened, as today's board does, with nothing on screen
      await p.waitForFunction(() => window.__slActs.state.read && !window.__slNext.signals().reading, null, { timeout: T(30) });
      if (state.reads < 1 || !state.kept) throw new Error(`the board did not read the page's data as it opened: ${j({ reads: state.reads })}`);
      await p.evaluate(() => { window.__kept = 7; });
      const url0 = p.url();
      const rest = await p.evaluate(() => ({ nav: !!document.querySelector('.sl-cv-nav'), run: !!document.querySelector('.sl-cv-props'), old: document.querySelectorAll('.sl-pg-acts, .sl-pv-data, .sl-pg-know, .sl-pg-skills').length, button: document.querySelector('.sl-cv-bar .sl-cv-navtg:not(.sl-cv-proptg)')?.dataset.tip || '', at: document.querySelectorAll('.sl-pg-at').length, bar: window.__slNext.bar(), sig: window.__slNext.signals() }));
      // (the top bar's left button is the navigator's on a page's board, as on every board: never today's "Usage data")
      if (rest.nav || rest.run || rest.old || rest.button !== 'The navigator' || rest.at || rest.sig.on || rest.sig.face !== null || rest.bar.off.includes('used') || rest.bar.lit.includes('used') || !rest.bar.lit.includes('board') || !/^As it is used( D)?$/.test(rest.bar.tips.used)) throw new Error(`a page's board at rest: ${j({ ...rest, sig: { on: rest.sig.on, face: rest.sig.face }, bar: { off: rest.bar.off, lit: rest.bar.lit, tip: rest.bar.tips.used } })}`);
      const reads0 = state.reads;
      // D: the signals, in the panel; nothing moved, nothing loaded, nothing read again
      await key(p, 'd');
      await shown(p, "D on a page's board did not show the signals");
      await until(p, () => window.__slNext.signals().wide && window.__slNext.signals().width === 640, null, 'at 1,440 px the panel is not 640 px wide from the start');
      let s = await sig(p);
      const k = state.kept;
      if (s.reach !== 'board' || s.face !== 'signals' || s.sub !== 'Signals' || !s.board || s.board.nav || s.board.run || s.figure?.value !== '8,200 views in 30 days' || s.figure.large !== 1 || !s.sources.includes('Usage data') || s.none || s.failed || s.look) throw new Error(`the signals on a page's board: ${j({ reach: s.reach, face: s.face, sub: s.sub, board: s.board, figure: s.figure, sources: s.sources, none: s.none, failed: s.failed, look: s.look })}`);
      if (p.url() !== url0 || (await p.evaluate(() => window.__kept)) !== 7 || state.reads !== reads0) throw new Error(`D moved something: ${j({ url: p.url(), reads: state.reads - reads0 })}`);
      // the flow from the start, each column adding to its whole; the shares and the ruler behind a line each
      if (j(s.charts.map((c) => c.kind)) !== j(['flow']) || j(s.board.lines) !== j(['On what · What they do · Where they come from', 'How far they get · What they click']) || s.heads.includes('On what')) throw new Error(`at rest the face draws ${j({ charts: s.charts.map((c) => c.kind), lines: s.board.lines, heads: s.heads })}`);
      s.charts[0].parts.forEach((col, i) => whole(col, `column ${i + 1} of the flow`));
      if (s.charts[0].parts.length !== 3 || Math.abs(sum(k.flow.paths.map((x) => x.value)) - 1) > 0.0005) throw new Error(`the flow's columns: ${j(s.charts[0].parts)}`);
      // nothing is on a frame, and Fit keeps every frame clear of the wide panel
      let g = await seen(p);
      if (!g.panel || g.panel.width !== 640 || !g.nodes || g.under.length || !g.fit || s.marks.place || await p.locator('.sl-pg-at, [data-nx-sg]').count()) throw new Error(`beside the wide panel: ${j({ g, place: s.marks.place })}`);
      await shot(p, '07c-board-dark');
      // the three shares, opened by a press: each as the server gave it, adding to its whole
      await $('.nx-sgb-fold[data-k="shares"]').click();
      await until(p, () => window.__slNext.signals().charts.length === 4, null, 'the line of the shares did not open');
      s = await sig(p);
      const [, on, does, from] = s.charts;
      if (j([on.kind, does.kind, from.kind]) !== j(['bar', 'bar', 'pie'])) throw new Error(`behind the line: ${j(s.charts.map((c) => c.kind))}`);
      [on, does, from].forEach((c, i) => whole(c.parts, ['On what', 'What they do', 'Where they come from'][i]));
      same(on.parts[0], k.facts.devices.find((x) => x.device === 'mobile').share, 'Phones');
      same(does.parts[0], k.facts.does.find((x) => x.key === 'left').share, 'Leave without a click');
      same(from.parts[0], k.facts.channels[0].share, k.facts.channels[0].name);
      await $('.nx-sgb-fold[data-k="far"]').click();
      await until(p, () => window.__slNext.signals().charts.some((c) => c.kind === 'ruler'), null, 'the line of the ruler did not open');
      s = await sig(p);
      const ruler = s.charts.find((c) => c.kind === 'ruler').parts;
      if (j(ruler) !== j(['100%', '38–46%', '?', '12%']) || !s.heads.includes('How far they get') || !s.heads.includes('What they click')) throw new Error(`how far they get, on a board: ${j({ ruler, heads: s.heads })}`);
      await shot(p, '07c-board-open-dark');
      // D again: what was there. The panel was closed, so it closes; nothing stays on a frame
      await key(p, 'd');
      await gone(p, 'D again did not turn the signals off');
      s = await sig(p);
      if (s.face !== null || (await p.evaluate(() => window.__slNext.bar().lit.includes('used')))) throw new Error(`after D again: ${j({ face: s.face })}`);
      // the toolbar's place does the same; and with the conversation open before, it is the conversation again after
      await key(p, 'c');
      await $('.nx-panel.open').waitFor({ timeout: T(5) });
      await $('.nx-bar [data-n="used"]').click();
      await shown(p, 'a press on "as it is used" did not show the signals');
      await $('.nx-bar [data-n="used"]').click();
      await gone(p, 'a second press on "as it is used" did not turn them off');
      s = await sig(p);
      if (s.face !== 'changes' || s.sub === 'Signals') throw new Error(`the conversation after the signals: ${j({ face: s.face, sub: s.sub })}`);
      await key(p, 'c');
      await $('.nx-panel.open').waitFor({ state: 'detached', timeout: T(5) });
      // just ask's move is made here too, and says so
      const moved = await p.evaluate(() => window.__slNext.move({ move: 'view', view: 'used' }));
      const last = await p.evaluate(() => window.__slNext.moves().at(-1));
      await shown(p, 'the move "as it is used" did not show the signals on the board');
      if (moved !== true || !/^Turned on: the page as it is used$/.test(String(last?.says || ''))) throw new Error(`the move "used" on a page's board: ${j({ moved, last })}`);
      await key(p, 'd');
      await gone(p, 'D did not turn the signals off after the move');
      if ((await toasts(p)).length) throw new Error(`a toast was raised: ${j(await toasts(p))}`);
      g = await seen(p);
      if (g.panel || !g.fit) throw new Error(`after the signals the board is ${j(g)}`);
      clean(problems, 'problems');
    });

    await step('a window with less room: the panel starts at 360 px with the line "How visits flow"; in the light theme the face reads', async () => {
      const { p, problems } = P;
      const $ = host(p);
      await p.setViewportSize({ width: 1200, height: 900 });
      await key(p, 'd');
      await shown(p, 'D at 1,200 px did not show the signals');
      let s = await sig(p);
      const line = await $('.nx-sg-fold[data-sg="flow"]').getAttribute('aria-expanded');
      if (s.wide || s.width !== 360 || line !== 'false' || s.charts.some((c) => c.kind === 'flow')) throw new Error(`at 1,200 px the face starts ${j({ wide: s.wide, width: s.width, line, charts: s.charts.map((c) => c.kind) })}`);
      await $('.nx-sg-fold[data-sg="flow"]').click();
      await until(p, () => window.__slNext.signals().width === 640 && window.__slNext.signals().charts.some((c) => c.kind === 'flow'), null, 'the line "How visits flow" did not widen the panel');
      const g = await seen(p);
      if (g.under.length || !g.fit) throw new Error(`at 1,200 px beside the wide panel: ${j(g)}`);
      await key(p, 'd');
      await gone(p, 'D did not turn the signals off');
      await p.setViewportSize({ width: 1440, height: 900 });
      // the light theme: the same face, its words dark on its light ground
      // (the board is opened with a request handed on that asks what to improve, as act or ask hands it from the page: it
      // opens the signals there, once the board is up, and the address loses the request)
      await p.evaluate(() => { localStorage.setItem('sl:theme', 'light'); });
      await open(p, `${API}/used-t?sl-variants&sl-ask=${encodeURIComponent('Improve this page')}&sl-out=define`);
      await p.locator('.sl-cv-bar').waitFor({ timeout: T(30) });
      await shown(p, 'a request handed to the board that asks what to improve did not show the signals');
      s = await sig(p);
      if (s.reach !== 'board' || /sl-ask|sl-out/.test(p.url()) || !/sl-variants/.test(p.url()) || !s.rows.length || await p.locator('.sl-cv-nav').count()) throw new Error(`handed to the board: ${j({ reach: s.reach, url: p.url(), rows: s.rows.length })}`);
      const ink = await p.evaluate(() => {
        const r = document.getElementById('stardust-host').shadowRoot;
        const lum = (c) => { const m = c.match(/[\d.]+/g).map(Number); return (0.2126 * m[0] + 0.7152 * m[1] + 0.0722 * m[2]) / 255; };
        return { big: lum(getComputedStyle(r.querySelector('.nx-sg-big')).color), ground: lum(getComputedStyle(r.querySelector('.nx-panel')).backgroundColor), fold: lum(getComputedStyle(r.querySelector('.nx-sgb-fold')).color) };
      });
      if (ink.ground < 0.9 || ink.big > 0.25 || ink.fold > 0.25) throw new Error(`in the light theme: ${j(ink)}`);
      await shot(p, '07c-board-light');
      await key(p, 'd');
      await gone(p, 'D did not turn the signals off');
      await p.evaluate(() => { localStorage.setItem('sl:theme', 'dark'); });
      clean(problems, 'problems');
    });

    await step('the selected action marks its place on its frame, and only that: a dashed amber outline on its block at the frame\'s scale, while the board is panned and zoomed, when the page in the frame moves, when the frame is drawn again; gone with the signals', async () => {
      const { p, problems } = P;
      const $ = host(p);
      await open(p, `${API}/used-t?sl-variants`);
      await p.locator('.sl-cv-bar').waitFor({ timeout: T(30) });
      await p.waitForFunction(() => window.__slActs?.state.read && !window.__slNext.signals().reading && !!document.querySelector('.sl-bd-node .box iframe')?.contentDocument?.querySelector('.cards.block'), null, { timeout: T(30) });
      await key(p, 'd');
      await shown(p, 'D did not show the signals');
      const i = await rowOf(p, 'cards');
      let s = await sig(p);
      if (i < 0 || s.rows.length < 2 || s.marks.place || await p.locator('.sl-pg-at').count()) throw new Error(`before a row is selected: ${j({ i, rows: s.rows.length, place: s.marks.place })}`);
      const row = (n) => $(`.nx-sg-main .nx-sg-act >> nth=${n}`);
      await row(i).locator('p.nx-sg-say').click();
      await until(p, (n) => window.__slNext.signals().rows[n].sel && window.__slNext.signals().marks.place === 1, i, 'a row pressed: not selected, or its place is not on the frame');
      let g = await place(p, '.cards.block');
      onIt(g, 'selected');
      if (g.node !== 'page:/used-t' || g.line !== 'dashed rgb(242, 169, 59)' || Math.abs(g.px - 2) > 0.35 || g.fill !== 'rgba(0, 0, 0, 0)' || g.shadow !== 'none' || !g.chrome) throw new Error(`the mark on the frame: ${j(g)}`);
      if (j((await sig(p)).charts.map((c) => c.kind)) !== j(['flow'])) throw new Error('selecting a row changed the pictures');
      await shot(p, '07c-place-dark');
      // the board panned
      const v0 = await p.evaluate(() => window.__slBoard.view());
      await p.mouse.move(300, 500);
      await p.mouse.wheel(0, 90);
      await p.waitForFunction((y) => window.__slBoard.view().y !== y, v0.y, { timeout: T(5) });
      await frames(p);
      const panned = await place(p, '.cards.block');
      onIt(panned, 'panned');
      if (panned.y === g.y) throw new Error(`the pan moved nothing on screen: ${j({ before: g.y, after: panned.y })}`);
      // zoomed
      await p.locator('.sl-cv-bar .zoom [data-zoom="in"]').click();
      await p.waitForFunction((z) => window.__slBoard.view().s > z, v0.s, { timeout: T(5) });
      await frames(p);
      g = await place(p, '.cards.block');
      onIt(g, 'zoomed');
      // (its line keeps its 2 px on screen at any zoom: the browser draws a border on whole pixels of the board's grid, so
      // zoomed in it is between 2 and 3)
      if (!(g.k > panned.k) || g.px < 1.6 || g.px > 3.1) throw new Error(`zoomed in: ${j({ k: g.k, was: panned.k, px: g.px })}`);
      // the page inside the frame moves with nothing sized on the board: a banner comes late at its top and a section under
      // the block leaves, as tall as the banner, so the page is as tall as it was and the board has no reason to size the frame
      const moved = await p.evaluate(() => {
        const doc = document.querySelector('.sl-bd-node[data-id="page:/used-t"] .box iframe:last-of-type').contentDocument;
        const h0 = doc.documentElement.scrollHeight;
        const sec = doc.querySelector('.quote.block').closest('.section');
        const h = sec.offsetHeight;
        sec.style.display = 'none';
        const b = doc.createElement('div');
        b.id = 'late';
        b.style.cssText = `height:${h}px;background:#fde`;
        doc.querySelector('main').prepend(b);
        return { by: h, taller: doc.documentElement.scrollHeight - h0 };
      });
      if (!(moved.by > 40) || moved.taller !== 0) throw new Error(`the page in the frame was to move with its height kept: ${j(moved)}`);
      await p.waitForFunction(() => {
        const m = document.querySelector('.sl-pg-at');
        const fr = m?.parentElement.querySelector(':scope > .box iframe:last-of-type');
        if (!m || !fr) return false;
        const fb = fr.getBoundingClientRect();
        const k = fb.width / fr.offsetWidth;
        const r = fr.contentDocument.querySelector('.cards.block').getBoundingClientRect();
        const mb = m.getBoundingClientRect();
        return Math.abs(mb.top - (fb.top + r.top * k)) <= Math.max(1.5, 1.1 * (mb.width / m.offsetWidth));
      }, null, { timeout: T(5) }).catch(async () => { throw new Error(`${moved.by} px came at the top of the page in the frame and the mark stayed: ${j(await place(p, '.cards.block'))}`); });
      onIt(await place(p, '.cards.block'), 'after the page in the frame moved');
      // the frames drawn again, and sized again
      await p.evaluate(() => window.__slBoard.render());
      await frames(p);
      onIt(await place(p, '.cards.block'), 'after the board drew its frames again');
      await p.setViewportSize({ width: 1500, height: 860 });
      await p.locator('.sl-cv-bar .zoom [data-zoom="fit"]').click();
      await p.waitForFunction(() => window.__slBoard.view().fit, null, { timeout: T(5) });
      await frames(p);
      await p.waitForFunction(() => document.querySelectorAll('.sl-pg-at').length === 1, null, { timeout: T(5) });
      onIt(await place(p, '.cards.block'), 'after the window changed and Fit');
      // another action: still one mark, on its own place
      const h = await rowOf(p, 'hero');
      if (h >= 0) {
        await row(h).locator('p.nx-sg-say').click();
        await until(p, (n) => window.__slNext.signals().rows[n].sel, h, 'the second row was not selected');
        await frames(p);
        onIt(await place(p, '.hero.block'), 'another action selected');
      }
      await row(i).locator('p.nx-sg-say').click();
      await until(p, (n) => window.__slNext.signals().rows[n].sel, i, 'the first row was not selected again');
      // the signals off: nothing on a frame, and nothing comes back when the board is drawn, zoomed or sized
      await key(p, 'd');
      await gone(p, 'D did not take the mark away');
      await p.evaluate(() => window.__slBoard.render());
      await p.locator('.sl-cv-bar .zoom [data-zoom="out"]').click();
      await p.setViewportSize({ width: 1440, height: 900 });
      await frames(p);
      await p.waitForFunction(() => window.__slBoard.view().s > 0, null, { timeout: T(5) });
      await frames(p);
      if (await p.locator('.sl-pg-at').count() || (await p.evaluate(() => window.__slActs.state.sel)) !== null) throw new Error('with the signals off a mark came back on the frame');
      // on again: the row that was selected is selected, its place marked
      await key(p, 'd');
      await shown(p, 'D did not show the signals again');
      await until(p, (n) => window.__slNext.signals().rows[n]?.sel && window.__slNext.signals().marks.place === 1, i, 'the action that was selected is not selected again');
      onIt(await place(p, '.cards.block'), 'on again');
      if ((await toasts(p)).length) throw new Error(`a toast was raised: ${j(await toasts(p))}`);
      clean(problems, 'problems');
    });

    await step('"Do these" on a page\'s board: said before in the server\'s words; a script\'s click, a click on a label of the button (0 of 30), a script\'s tick and a script\'s words start and change nothing; the person\'s press starts it once; what stops it stands beside the button; what the run is sent that nobody typed is in sight before the press; the signals give way to the run\'s card', async () => {
      const { p, problems } = P;
      const $ = host(p);
      const i = await rowOf(p, 'cards');
      const row = (n) => $(`.nx-sg-main .nx-sg-act >> nth=${n}`);
      const posts = [];
      const onPost = (rq) => { if (rq.method() === 'POST' && /\/api\/(variants\/make|define\/do|reply)$/.test(new URL(rq.url()).pathname)) posts.push(new URL(rq.url()).pathname.slice(5)); };
      p.on('request', onPost);
      let asked = null;
      let sent = null;
      try {
        // a variant of the page, ticked: the split is the server's sentence
        // (the side is chosen as a person chooses it: the menu's own key. A value set by a script is not the person's)
        await row(i).locator('select.nx-sg-chip').focus();
        await p.keyboard.press('a');
        await until(p, (n) => window.__slNext.signals().rows[n].chip === 'A variant of the page', i, 'the side was not changed by the menu\'s key');
        const said = p.waitForResponse((r) => new URL(r.url()).pathname === '/api/define/split', { timeout: T(10) });
        await row(i).locator('input[type="checkbox"]').check();
        const split = (await (await said).json()).split;
        await until(p, (w) => window.__slNext.signals().split === w, split.says, "the split is not the server's sentence");
        let s = await sig(p);
        if (!split.says || !/variant/.test(split.says) || !s.go || posts.length) throw new Error(`one ticked: ${j({ split: split.says, go: s.go, posts })}`);
        // a press that is not the person's own (a script's click on the button) starts nothing
        await p.evaluate(() => document.getElementById('stardust-host').shadowRoot.querySelector('.nx-sg-foot [data-sg="go"]').click());
        await frames(p);
        await p.evaluate(() => document.getElementById('stardust-host').shadowRoot.querySelector('.nx-sg-foot [data-sg="go"]').dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true })));
        await frames(p);
        if (posts.length || !(await sig(p)).on) throw new Error(`a script's click on "Do these" started ${j(posts)}`);
        // a person's click on a label a script made for the button, away from the button, starts nothing either: 0 of 30
        await labelled(p, () => posts, "a page's board");
        // a tick a script makes is not the person's: it is not taken, and it leaves the screen
        const h = await rowOf(p, 'hero');
        await p.evaluate((n) => document.getElementById('stardust-host').shadowRoot.querySelectorAll('.nx-sg-main .nx-sg-act')[n].querySelector('input[type="checkbox"]').click(), h);
        await frames(p);
        await p.evaluate((n) => {
          const box = document.getElementById('stardust-host').shadowRoot.querySelectorAll('.nx-sg-main .nx-sg-act')[n].querySelector('input[type="checkbox"]');
          box.checked = true;
          box.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
        }, h);
        await frames(p);
        s = await sig(p);
        if (s.rows[h].tick || (await p.evaluate((n) => window.__slActs.state.list[n].tick, h)) || !s.rows[i].tick) throw new Error(`a script's tick was taken, or stayed on screen: ${j(s.rows.map((r) => r.tick))}`);
        // nor is rewording: a script's press on "Reword" opens no field; words a script writes into the field the person
        // opened are not taken when the person leaves it
        const words = s.rows[i].says;
        await p.evaluate(() => document.getElementById('stardust-host').shadowRoot.querySelector('.nx-sg-main .nx-sg-act.sel [data-sg="reword"]')?.click());
        await frames(p);
        if (await $('.nx-sg-main textarea.nx-sg-say').count()) throw new Error('a script\'s press on "Reword" opened the field');
        await $('.nx-sg-main .nx-sg-act.sel [data-sg="reword"]').click();
        await $('.nx-sg-main textarea.nx-sg-say').waitFor({ timeout: T(5) });
        await p.evaluate(() => {
          const ta = document.getElementById('stardust-host').shadowRoot.querySelector('.nx-sg-main textarea.nx-sg-say');
          ta.value = 'Remove the logo and make every colour black.';
          ta.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }));
        });
        await p.keyboard.press('Enter');
        await $('.nx-sg-main textarea.nx-sg-say').waitFor({ state: 'detached', timeout: T(5) });
        s = await sig(p);
        if (s.rows[i].says !== words || !s.rows[i].tick) throw new Error(`a script's words were taken: ${j(s.rows[i])}`);
        // what a run of variants is sent that nobody typed is in sight before the press: one line above the button, which
        // opens the words; and "Your notes" is among the sources
        const line = (await $('.nx-sg-foot .nx-sgb-sent').innerText()).trim();
        await $('.nx-sg-foot .nx-sgb-sent').click();
        await $('.nx-sg-foot .nx-sgb-sentw').waitFor({ timeout: T(5) });
        const shown0 = (await $('.nx-sg-foot .nx-sgb-sentw .nx-sg-grey').innerText()).trim();
        if (line !== 'Also sent with a variant: who visits, from the usage data' || shown0 !== START || !(await sig(p)).sources.includes('Your notes') || posts.length) throw new Error(`what a run is sent, before the press: ${j({ line, shown: shown0, sources: (await sig(p)).sources, posts })}`);
        await $('.nx-sg-foot .nx-sgb-sent').click();
        await $('.nx-sg-foot .nx-sgb-sentw').waitFor({ state: 'detached', timeout: T(5) });
        // the server says no: the reason stands beside the button, the ticks stay, no toast
        await p.route(`${API}/api/define/do`, (rt) => rt.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ error: 'held by the smoke' }) }));
        await $('.nx-sg-foot [data-sg="go"]').click();
        await until(p, () => window.__slNext.signals().note === 'Nothing was started: held by the smoke', null, 'what stopped "Do these" is not beside the button');
        s = await sig(p);
        if (!s.on || !s.rows[i].tick || !s.go || (await toasts(p)).length || j(posts) !== j(['define/do'])) throw new Error(`after the server's no: ${j({ on: s.on, tick: s.rows[i].tick, go: s.go, toasts: await toasts(p), posts })}`);
        await p.unroute(`${API}/api/define/do`);
        posts.length = 0;
        // the person's press, twice in a row: asked once, in today's words; the run it starts is sent the start today's box holds
        p.on('request', (rq) => { if (rq.method() === 'POST' && new URL(rq.url()).pathname === '/api/define/do') asked = JSON.parse(rq.postData() || '{}'); });
        await p.route(`${API}/api/variants/make`, async (rt) => {
          sent = JSON.parse(rt.request().postData() || '{}');
          await rt.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ error: 'held by the smoke' }) });
        });
        const id = s.rows[i].id;
        await $('.nx-sg-foot [data-sg="go"]').dblclick();
        await until(p, () => !window.__slNext.signals().on && window.__slNext.signals().face === 'changes', null, 'the signals did not give way once the runs came back');
        await p.waitForFunction(() => (window.__slNext.panel().cards || []).some((c) => c.kind === 'run'), null, { timeout: T(30) }).catch(async () => { throw new Error(`no card tells the run: ${j((await p.evaluate(() => window.__slNext.panel().cards)).map((c) => [c.id, c.kind]))}`); });
        for (let n = 0; n < 240 && !sent; n += 1) await frames(p);
        if (!sent) await p.waitForRequest((rq) => new URL(rq.url()).pathname === '/api/variants/make', { timeout: T(40) }).catch(() => {});
        for (let n = 0; n < 60 && !sent; n += 1) await frames(p);
        if (posts.filter((x) => x === 'define/do').length !== 1 || asked?.ticked?.length !== 1 || asked.ticked[0].id !== id || asked.ticked[0].says !== words || asked.ticked[0].forced !== 'variant' || asked.block !== undefined) throw new Error(`"Do these" asked ${j({ posts, asked, words })}`);
        if (!sent || sent.context !== START || sent.output === 'changed-page') throw new Error(`the run was sent ${j({ context: sent?.context, output: sent?.output, followUp: String(sent?.followUp || '').slice(0, 80) })}`);
        s = await sig(p);
        if (s.board.nav || s.board.run || s.marks.place || await p.locator('.sl-pg-at, .sl-cv-nav, .sl-cv-props').count()) throw new Error(`after "Do these": ${j({ board: s.board, place: s.marks.place })}`);
        if ((await toasts(p)).some((x) => /Nothing was started|Something is being made/.test(x))) throw new Error(`a toast said it: ${j(await toasts(p))}`);
        await shot(p, '07c-do-these-dark');
        await p.waitForFunction(() => !window.__slActs.state.busy, null, { timeout: T(40) }).catch(() => {});
      } finally {
        p.off('request', onPost);
        await p.unroute(`${API}/api/define/do`).catch(() => {});
        await p.unroute(`${API}/api/variants/make`).catch(() => {});
      }
      clean(problems, 'problems');
    });

    await step("a block's board: D opens \"<block> · Signals\"; a read that kept nothing says why, with \"Read again\"; then the views of its pages, what was read in the server's sentence, its findings as actions, each a fix on every page; one request on its board, on the person's press", async () => {
      const { p, problems } = P;
      const $ = host(p);
      const first = p.waitForRequest((rq) => rq.method() === 'POST' && new URL(rq.url()).pathname === '/api/block/evidence', { timeout: T(40) });
      await open(p, `${API}/used-v?sl-component=cards`);
      await p.locator('.sl-cv-bar').waitFor({ timeout: T(30) });
      await p.waitForSelector('.sl-bd-node [data-block-name="cards"]', { timeout: T(30) });
      const who = JSON.parse((await first).postData() || '{}');
      const rest = await p.evaluate(() => ({ bar: window.__slNext.bar(), sig: window.__slNext.signals(), nav: !!document.querySelector('.sl-cv-nav') }));
      if (rest.bar.off.includes('used') || rest.sig.on || !rest.nav || !/^As it is used( D)?$/.test(rest.bar.tips.used)) throw new Error(`a block's board at rest: ${j({ off: rest.bar.off, tip: rest.bar.tips.used, on: rest.sig.on, nav: rest.nav })}`);
      const url0 = p.url();
      await key(p, 'd');
      await shown(p, "D on a block's board did not show the signals");
      let s = await sig(p);
      if (s.reach !== 'block' || s.sub !== 'Signals' || s.wide || s.width !== 360 || s.figure || s.charts.length || s.none || !/^This block’s usage data was not read: .+: nothing was read\.$/.test(s.failed) || s.rows.length || p.url() !== url0) throw new Error(`a block with nothing read: ${j({ reach: s.reach, sub: s.sub, width: s.width, figure: s.figure, charts: s.charts.length, none: s.none, failed: s.failed, rows: s.rows.length })}`);
      const title = (await $('.nx-panel-title').innerText()).trim();
      if (!/^Cards$/.test(title) || !(await $('.nx-sg-main [data-sg="bd"][data-k="again"]').count())) throw new Error(`the head of a block's signals: ${j({ title })}`);
      // its evidence, kept by the server through its own route; "Read again" shows it
      const ev = blockFriction(BUNDLES, { block: 'cards', domain: 'www.example.com', paths: ['/a', '/b', '/c'], days: 30 });
      if (!ev.findings.length) throw new Error('the made-up views gave the block no finding');
      const kept = await p.request.post(`${API}/api/block/evidence/keep`, { data: { url: who.url, space: who.space, sess: who.sess, block: 'cards', findings: ev.findings, nearby: ev.nearby, pages: ['/used-v', '/b', '/c'], views: { '/used-v': 1600, '/b': 800, '/c': 600 }, window: { hours: 720, of: 720, failed: 0, ended: 'all', ms: 900 } } });
      if (kept.status() !== 200) throw new Error(`the server did not keep the block's evidence: ${kept.status()} ${await kept.text()}`);
      const got = p.waitForResponse((r) => new URL(r.url()).pathname === '/api/define/actions' && /"block":"cards"/.test(r.request().postData() || ''), { timeout: T(20) });
      await $('.nx-sg-main [data-sg="bd"][data-k="again"]').click();
      const answer = await (await got).json();
      await until(p, () => !!window.__slNext.signals().figure && !window.__slNext.signals().work, null, 'the block\'s evidence did not show after "Read again"');
      s = await sig(p);
      if (s.figure.value !== `${answer.evidence.views.toLocaleString('en-US')} views in ${answer.evidence.days} days` || s.figure.value !== '3,000 views in 30 days' || s.figure.large !== 1 || s.board.on !== 'on 3 pages that use it' || s.board.says !== 'Read the last 30 days of usage data.' || s.failed || s.none || s.charts.length || j(s.sources) !== j(['Usage data'])) throw new Error(`the block's face: ${j({ figure: s.figure, on: s.board.on, says: s.board.says, failed: s.failed, charts: s.charts.length, sources: s.sources, evidence: answer.evidence })}`);
      if (s.rows.length !== answer.actions.length || !s.rows.length || s.rows.some((r, n) => r.chip !== 'Fix the cards block on every page' || r.says !== answer.actions[n].does) || s.look || s.marks.place || await p.locator('.sl-pg-at').count()) throw new Error(`the block's actions: ${j({ rows: s.rows, does: answer.actions.map((a) => a.does), look: s.look })}`);
      if (s.split !== 'Tick the ones to do. Nothing is made until you say so.' || s.go) throw new Error(`before a tick: ${j({ split: s.split, go: s.go })}`);
      await shot(p, '07c-block-dark');
      // ticked: the server's sentence; a script's click starts nothing; the person's press asks once and sends one request here
      const posts = [];
      let asked = null;
      let sent = null;
      const onPost = (rq) => {
        const path = new URL(rq.url()).pathname;
        if (rq.method() !== 'POST' || !/\/api\/(define\/do|reply|variants\/make)$/.test(path)) return;
        posts.push(path.slice(5));
        if (path === '/api/define/do') asked = JSON.parse(rq.postData() || '{}');
      };
      p.on('request', onPost);
      await p.route(`${API}/api/reply`, async (rt) => {
        sent = JSON.parse(rt.request().postData() || '{}');
        await rt.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ error: 'held by the smoke' }) });
      });
      try {
        const said = p.waitForResponse((r) => new URL(r.url()).pathname === '/api/define/split', { timeout: T(10) });
        await $('.nx-sg-main .nx-sg-act >> nth=0').locator('input[type="checkbox"]').check();
        const split = (await (await said).json()).split;
        await until(p, (w) => window.__slNext.signals().split === w, split.says, "the block's split is not the server's sentence");
        if (split.says !== 'This changes the cards block on every page that uses it.') throw new Error(`the block's split: ${split.says}`);
        await p.evaluate(() => document.getElementById('stardust-host').shadowRoot.querySelector('.nx-sg-foot [data-sg="go"]').click());
        await frames(p);
        if (posts.length || !(await sig(p)).on) throw new Error(`a script's click on "Do these" started ${j(posts)}`);
        await labelled(p, () => posts, "a block's board");
        if (await $('.nx-sg-foot .nx-sgb-sent').count()) throw new Error("a block's board says a run is sent the page's usage text: its request carries none");
        await $('.nx-sg-foot [data-sg="go"]').dblclick();
        await until(p, () => !window.__slNext.signals().on && window.__slNext.signals().face === 'changes', null, "the signals did not give way to the block's request");
        for (let n = 0; n < 300 && !sent; n += 1) await frames(p);
        const text = `${answer.actions[0].does} For the cards block on every page that uses it.`;
        if (posts.filter((x) => x === 'define/do').length !== 1 || asked?.block !== 'cards' || asked.ticked?.length !== 1 || asked.ticked[0].id !== s.rows[0].id || posts.filter((x) => x === 'reply').length !== 1 || !j(sent).includes(j(text).slice(1, -1)) || posts.includes('variants/make')) throw new Error(`the block's "Do these": ${j({ posts, asked, text, sent: j(sent).slice(0, 300) })}`);
        if ((await toasts(p)).some((x) => /Nothing was started/.test(x)) || p.url() !== url0) throw new Error(`after the block's "Do these": ${j({ toasts: await toasts(p), url: p.url() })}`);
        await p.waitForFunction(() => !Object.keys(window.__stardustLive.state.working || {}).length, null, { timeout: T(30) }).catch(() => {});
      } finally {
        p.off('request', onPost);
        await p.unroute(`${API}/api/reply`).catch(() => {});
      }
      // just ask's move is made here too; D turns the signals off, and the list is not kept for another view
      const moved = await p.evaluate(() => window.__slNext.move({ move: 'view', view: 'used' }));
      const last = await p.evaluate(() => window.__slNext.moves().at(-1));
      await shown(p, "the move did not show the block's signals");
      if (moved !== true || !/^Turned on: the block as it is used$/.test(String(last?.says || ''))) throw new Error(`the move "used" on a block's board: ${j({ moved, last })}`);
      s = await sig(p);
      if (s.reach !== 'block' || !s.rows.length || s.rows[0].tick) throw new Error(`the block's signals again: ${j({ reach: s.reach, rows: s.rows })}`);
      await key(p, 'd');
      await gone(p, "D did not turn the block's signals off");
      if ((await p.evaluate(() => window.__slActs.state.list.length)) !== 0) throw new Error("the block's actions stayed after its signals left");
      // a server that does not know the block in the request (older code, for some minutes after a deploy) answers for the
      // page: nothing of that answer is the block's. The face says the block's signals could not be read, lists nothing and
      // offers no "Do these"; read again once the server knows the block, it lists the block's own
      await p.route(`${API}/api/define/actions`, async (rt) => {
        const body = JSON.parse(rt.request().postData() || '{}');
        delete body.block;
        await rt.continue({ postData: JSON.stringify(body) });
      });
      await key(p, 'd');
      await until(p, () => window.__slNext.signals().on && /could not be read/.test(window.__slNext.signals().failed), null, "the page's answer on a block's board was not refused");
      s = await sig(p);
      if (s.failed !== 'This block’s signals could not be read: the server did not answer for this block (it may be running older code for a few minutes).' || s.rows.length || s.figure || await $('.nx-sg-foot [data-sg="go"]').count() || !(await $('.nx-sg-main [data-sg="bd"][data-k="again"]').count()) || (await p.evaluate(() => window.__slActs.state.list.length))) throw new Error(`an answer for the page on a block's board: ${j({ failed: s.failed, rows: s.rows, figure: s.figure })}`);
      await p.unroute(`${API}/api/define/actions`);
      await $('.nx-sg-main [data-sg="bd"][data-k="again"]').click();
      await until(p, () => window.__slNext.signals().rows.length > 0 && !window.__slNext.signals().failed, null, 'read again, the block\'s own list did not come');
      s = await sig(p);
      if (s.rows.some((r) => r.chip !== 'Fix the cards block on every page')) throw new Error(`the block's list after "Read again": ${j(s.rows)}`);
      await key(p, 'd');
      await gone(p, "D did not turn the block's signals off");
      clean(problems, 'problems');
    });

    await step("a block's board entered in place from the page's board: the signals and the mark leave with the view; D there is the block's face; back on the page's board D is the page's own", async () => {
      // (a page of the made-up Edge Delivery site, so that the navigator lists its blocks)
      const { p, problems } = await tab({ eds: true });
      const $ = host(p);
      await open(p, `${API}/acme/home?sl-variants`);
      await p.locator('.sl-cv-bar').waitFor({ timeout: T(30) });
      await p.waitForFunction(() => window.__slActs?.state.read && !window.__slNext.signals().reading && !!document.querySelector('.sl-bd-node .box iframe')?.contentDocument?.querySelector('.cards.block'), null, { timeout: T(30) });
      await key(p, 'd');
      await shown(p, 'D did not show the signals');
      const i = await rowOf(p, 'cards');
      if (i < 0) throw new Error(`no action about the cards block: ${j((await sig(p)).rows)}`);
      await $(`.nx-sg-main .nx-sg-act >> nth=${i}`).locator('p.nx-sg-say').click();
      await until(p, () => window.__slNext.signals().marks.place === 1, null, 'the place was not marked');
      // into the cards block's board, in place, by the navigator's row
      if (!(await p.locator('.nx-nav:not(.shut)').count())) await p.locator('.sl-cv-bar .sl-cv-navtg:not(.sl-cv-proptg)').click();
      const rowB = p.locator('.nx-nav .nx-nav-gr[data-g="blocks"] .nx-nav-it[data-v="cards"]');
      await rowB.waitFor({ timeout: T(30) }).catch(() => { throw new Error('the navigator does not list the cards block'); });
      await p.evaluate(() => { window.__same = 1; });
      await rowB.click();
      await p.waitForFunction(() => { const b = window.__slNext.block?.(); return !!b && b.up && b.id === 'cards'; }, null, { timeout: T(30) }).catch(() => { throw new Error("the cards block's board did not come in place"); });
      await frames(p);
      let s = await sig(p);
      if ((await p.evaluate(() => window.__same)) !== 1 || s.on || await p.locator('.sl-pg-at').count() || (await p.evaluate(() => window.__slActs.state.sel)) !== null) throw new Error(`in the block's board, entered in place: ${j({ same: await p.evaluate(() => window.__same), on: s.on, sel: await p.evaluate(() => window.__slActs.state.sel) })}`);
      await key(p, 'd');
      await shown(p, "D on the block's board entered in place did not show the signals");
      s = await sig(p);
      const title = (await $('.nx-panel-title').innerText()).trim();
      // (nothing was read for this block on this site: the face says so; what matters here is that it is the block's face,
      // and that nothing of the page's is on it)
      if (s.reach !== 'block' || s.sub !== 'Signals' || !/^Cards$/.test(title) || s.figure || !/^This block’s usage data was not read: /.test(s.failed) || s.rows.length || s.charts.length || s.wide || s.marks.place || (await p.evaluate(() => window.__slActs.state.list.length))) throw new Error(`the block's face, entered in place: ${j({ reach: s.reach, sub: s.sub, title, figure: s.figure, failed: s.failed, rows: s.rows, wide: s.wide })}`);
      // back to the page's board (B): the block's signals leave; D there is the page's own again
      await key(p, 'b');
      await p.waitForFunction(() => !window.__slNext.block?.() && !!window.__slNext.step?.().mounted && !!document.querySelector('.sl-bd-node[data-id="page:/acme/home"]'), null, { timeout: T(30) }).catch(() => { throw new Error("B on the block's board did not bring the page's board back"); });
      await frames(p);
      s = await sig(p);
      if (s.on || await p.locator('.sl-pg-at').count() || (await p.evaluate(() => window.__slActs.state.list.some((a) => a.output === 'block' && a.sides.length === 1)))) throw new Error(`back on the page's board: ${j({ on: s.on, marks: await p.locator('.sl-pg-at').count() })}`);
      await p.waitForFunction(() => !window.__slNext.signals().reading, null, { timeout: T(30) });
      await key(p, 'd');
      await shown(p, "D back on the page's board did not show the signals");
      await until(p, () => window.__slNext.signals().rows.length >= 2, null, "the page's own actions did not come back");
      s = await sig(p);
      if (s.reach !== 'board' || s.figure?.value !== '8,200 views in 30 days' || s.rows.some((r) => r.chip === 'Fix the cards block on every page' && s.rows.length === 1) || !s.rows.some((r) => r.chip === 'Change this page')) throw new Error(`the page's face after a block's: ${j({ reach: s.reach, figure: s.figure, rows: s.rows.map((r) => r.chip) })}`);
      await key(p, 'd');
      await gone(p, 'D did not turn the signals off');
      clean(problems, 'problems');
    });

    await step('at full size: a click on a label of "Do these" starts nothing and the view stays; what a run is sent that nobody typed is in sight there too', async () => {
      const { p, problems } = P;
      const $ = host(p);
      await open(p, `${API}/used-u`);
      await $('.nx-bar').waitFor({ timeout: T(15) });
      await key(p, 'd');
      await shown(p, 'D at full size did not show the signals');
      const i = await rowOf(p, 'cards');
      const said = p.waitForResponse((r) => new URL(r.url()).pathname === '/api/define/split', { timeout: T(10) });
      await $(`.nx-sg-main .nx-sg-act >> nth=${i}`).locator('input[type="checkbox"]').check();
      await said;
      await until(p, () => window.__slNext.signals().go, null, 'ticked at full size, "Do these" is not on');
      const posts = [];
      const onPost = (rq) => { if (rq.method() === 'POST' && /\/api\/(variants\/make|define\/do|reply)$/.test(new URL(rq.url()).pathname)) posts.push(new URL(rq.url()).pathname.slice(5)); };
      p.on('request', onPost);
      try {
        const url0 = p.url();
        await labelled(p, () => posts, 'full size');
        const s = await sig(p);
        if (p.url() !== url0 || await p.locator('.sl-cv-bar').count() || s.reach !== 'page' || !s.rows[i].tick) throw new Error(`after the clicks on a label at full size: ${j({ url: p.url(), reach: s.reach, tick: s.rows[i].tick })}`);
        const line = (await $('.nx-sg-foot .nx-sgb-sent').innerText()).trim();
        await $('.nx-sg-foot .nx-sgb-sent').click();
        const words = (await $('.nx-sg-foot .nx-sgb-sentw .nx-sg-grey').innerText()).trim();
        if (line !== 'Also sent with a variant: who visits, from the usage data' || words !== START || !s.sources.includes('Your notes') || posts.length) throw new Error(`what a run is sent, at full size: ${j({ line, words, sources: s.sources, posts })}`);
      } finally {
        p.off('request', onPost);
      }
      await key(p, 'd');
      await gone(p, 'D did not turn the signals off');
      clean(problems, 'problems');
    });

    await step('a board says what it cannot draw: too few views in a panel 360 px wide with no flow; a read that fails, with "Read again"; data that answers after the board stopped waiting ends the work line', async () => {
      const { p, problems } = P;
      const $ = host(p);
      const board = async (address) => {
        await open(p, `${API}${address}?sl-variants`);
        await p.locator('.sl-cv-bar').waitFor({ timeout: T(30) });
      };
      try {
        // too few views, at 1,440 px: said in words, nothing drawn, and the panel is not wide for a flow that is not there
        state.view = { ...VIEW, facts: { ...VIEW.facts, sampled: 12 } };
        await board('/used-x');
        await p.waitForFunction(() => window.__slActs?.state.read && !window.__slNext.signals().reading, null, { timeout: T(30) });
        await key(p, 'd');
        await shown(p, 'D did not show the signals of a page with too few views');
        let s = await sig(p);
        if (!/^Only 12 views of this page were sampled/.test(s.none) || s.wide || s.width !== 360 || s.charts.length || s.figure || await $('.nx-sg-fold[data-sg="flow"]').count()) throw new Error(`too few views on a board: ${j({ none: s.none, wide: s.wide, width: s.width, charts: s.charts.length, figure: s.figure })}`);
        await key(p, 'd');
        await gone(p, 'D did not turn the signals off');
        // a read that fails: it says that it failed and why, never "no usage data yet"; "Read again" reads it
        state.view = VIEW;
        state.fail = 'http';
        await board('/used-y');
        await p.waitForFunction(() => window.__slActs?.state.read && !window.__slNext.signals().reading, null, { timeout: T(30) });
        await key(p, 'd');
        await until(p, () => { const x = window.__slNext.signals(); return x.on && !x.reading && !x.work && !!x.failed; }, null, 'a read that failed on a board did not say so');
        s = await sig(p);
        if (!/^The usage data could not be read: .*502/.test(s.failed) || s.none || s.figure || s.wide || !(await $('.nx-sg-main [data-sg="again"]').count())) throw new Error(`a failed read on a board: ${j({ failed: s.failed, none: s.none, figure: s.figure, wide: s.wide })}`);
        state.fail = null;
        await $('.nx-sg-main [data-sg="again"]').click();
        await until(p, () => window.__slNext.signals().figure?.value === '8,200 views in 30 days' && !window.__slNext.signals().work, null, '"Read again" on a board did not read the data');
        await until(p, () => window.__slNext.signals().wide && window.__slNext.signals().width === 640, null, 'with the data in, the flow did not show from the start');
        // read again, the data comes back with too few views: the panel is 360 px again (no flow, so no line to close it)
        state.view = { ...VIEW, facts: { ...VIEW.facts, sampled: 12 } };
        const reads1 = state.reads;
        await $('.nx-sg-main button.nx-sg-src[data-k="usage"]').click();
        await $('.nx-sg-scr [data-sg="again"]').click();
        for (let n = 0; n < 600 && state.reads === reads1; n += 1) await frames(p);
        await until(p, () => !window.__slNext.signals().reading && !window.__slNext.signals().work, null, 'the read asked for under "Usage data" did not end');
        await $('.nx-sg-scr [data-sg="back"]').click();
        await until(p, () => { const x = window.__slNext.signals(); return /^Only 12 views/.test(x.none) && !x.wide && x.width === 360; }, null, 'the wide panel stayed with no flow in it');
        state.view = VIEW;
        await key(p, 'd');
        await gone(p, 'D did not turn the signals off');
        // the data answers after the board stopped waiting for it (today's 30 s): the face says that the data is slow, shows
        // what is suggested without it, and when the data comes the work line ends
        state.hold = 31500;
        await board('/used-z');
        await key(p, 'd');
        await p.waitForFunction(() => window.__slNext.signals().on && window.__slNext.signals().work === 'The usage data is slow to answer. Still reading it…', null, { timeout: T(50) }).catch(async () => { throw new Error(`after 30 s without the data the face says: ${j({ work: (await sig(p)).work, reading: (await sig(p)).reading })}`); });
        s = await sig(p);
        if (s.figure || !s.reading) throw new Error(`while the data is late: ${j({ figure: s.figure, reading: s.reading })}`);
        await p.waitForFunction(() => { const x = window.__slNext.signals(); return x.figure?.value === '8,200 views in 30 days' && !x.work && !x.reading && x.rows.length >= 2; }, null, { timeout: T(30) }).catch(async () => { throw new Error(`the data came late and the work line stayed: ${j({ work: (await sig(p)).work, reading: (await sig(p)).reading, figure: (await sig(p)).figure })}`); });
        await key(p, 'd');
        await gone(p, 'D did not turn the signals off');
        await key(p, 'd');
        await shown(p, 'D, D after a late read: the work line is back');
        await key(p, 'd');
        await gone(p, 'D did not turn the signals off');
      } finally {
        state.view = VIEW;
        state.fail = null;
        state.hold = 0;
      }
      clean(problems, 'problems');
    });

    await step("with the switch off a board is today's: the Usage data panel with its headings, its button in the top bar, the run panel, the place of a selected action as today's ring, D closes and opens it; no signals", async () => {
      const { p, problems } = await tab({ api: API_OFF, ui: null });
      const $ = host(p);
      await open(p, `${API_OFF}/used-w?sl-variants`);
      await p.locator('.sl-cv-bar').waitFor({ timeout: T(30) });
      await p.locator('.sl-cv-nav').waitFor({ state: 'attached', timeout: T(20) });
      await p.waitForFunction(() => document.querySelectorAll('.sl-cv-nav .sl-pg-acts .act').length >= 2, null, { timeout: T(40) }).catch(async () => { throw new Error(`today's panel did not list the suggested actions: ${await p.evaluate(() => document.querySelector('.sl-cv-nav .sl-pg-acts')?.textContent.slice(0, 200))}`); });
      const tg = p.locator('.sl-cv-bar .sl-cv-navtg:not(.sl-cv-proptg)');
      if (await p.evaluate(() => document.querySelector('.sl-cv-nav').classList.contains('shut'))) await tg.click();
      await p.waitForFunction(() => !document.querySelector('.sl-cv-nav').classList.contains('shut'), null, { timeout: T(5) });
      const old = await p.evaluate(() => {
        const nav = document.querySelector('.sl-cv-nav');
        const r = document.getElementById('stardust-host').shadowRoot;
        const b = document.querySelector('.sl-cv-bar .sl-cv-navtg:not(.sl-cv-proptg)');
        return { ui: window.__stardustLive.ui, next: typeof window.__slNext, css: !!document.getElementById('sl-nx-css'), cls: document.documentElement.className, head: nav.querySelector('.hd b').textContent, w: Math.round(nav.getBoundingClientRect().width), h4: [...nav.querySelectorAll('h4')].map((x) => x.textContent), data: /What visitors do here/.test(nav.querySelector('.sl-pv-data').textContent), know: nav.querySelector('.sl-pg-know textarea.know').value, go: nav.querySelector('.sl-pg-acts .go').textContent, button: `${b.getClientRects().length} ${b.dataset.tip} ${b.dataset.key}`, run: !!document.querySelector('.sl-cv-props.sl-pg-panel'), runButton: document.querySelector('.sl-cv-bar .sl-cv-proptg').getClientRects().length, nx: r.querySelectorAll('.nx-sg, .nx-panel, .nx-bar').length, at: document.querySelectorAll('.sl-pg-at').length };
      });
      if (old.ui !== 'now' || old.next !== 'undefined' || old.css || /sl-nx/.test(old.cls) || old.head !== 'Usage data' || old.w !== 290 || !['Suggested, from what the visitors do', 'What you know', 'Anything to keep or avoid', 'Evidence skills'].every((h) => old.h4.includes(h)) || !old.data || old.know !== START || old.go !== 'Do these' || old.button !== '1 Usage data D' || !old.run || old.runButton !== 1 || old.nx || old.at) throw new Error(`today's board: ${j(old)}`);
      // an action selected: today's ring on the page's frame, in today's colours
      const i = await rowOf(p, 'cards');
      await p.locator(`.sl-cv-nav .sl-pg-acts .act >> nth=${i}`).locator('p.say').click();
      await p.waitForFunction(() => document.querySelectorAll('.sl-pg-at').length === 1, null, { timeout: T(5) });
      const g = await place(p, '.cards.block');
      if (g.n !== 1 || Math.abs(g.top) > 1.5 || Math.abs(g.h) > 1.5 || g.line.startsWith('dashed') || !/rgb\(79, 105, 242\)/.test(g.shadow) || g.fill !== 'rgba(79, 105, 242, 0.1)' || !(await p.evaluate(() => window.__slActs.mark()))?.height) throw new Error(`today's mark: ${j(g)}`);
      // D closes the panel and opens it, as today
      await key(p, 'd');
      await p.waitForFunction(() => document.querySelector('.sl-cv-nav').classList.contains('shut'), null, { timeout: T(5) });
      await key(p, 'd');
      await p.waitForFunction(() => !document.querySelector('.sl-cv-nav').classList.contains('shut'), null, { timeout: T(5) });
      if (await $('.nx-sg, .nx-panel').count() || await p.locator('.sl-pg-at').count() !== 1) throw new Error('with the switch off D drew something of the new interface, or took the mark');
      clean(problems, 'problems');
    });
  } finally {
    for (const c of made) await c.close().catch(() => {});
  }
}
