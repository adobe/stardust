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
// The quick edit (docs/NEXT.md, "the quick edit"). A part is tuned with no request: the ask has an icon while it has a part with no
// sliders; pressed, the part's card says it is choosing, then shows the sliders the server offers at the page's own values, and
// nothing is stored until the first gesture, which makes the comment, an entry of kind hand and a change. Read through
// window.__slNext.quick(), .panel(), .tuners(), .marks(), .line() and .ask(), on the page itself, in what is posted and in what the
// server holds. The page is /quick (server.mjs: a heading, two pictures, a title whose answer is not to be trusted, a rule, a title
// whose answer comes late), at an address of its own for each step. The last step is today's interface, in a context of its own.
export default async function quickEdit({ browser, page, $, step, open, tags, before, watch, problems, shut, API, T }) {
  const inHost = (p) => (s) => p.locator(`#stardust-host ${s}`);
  const j = (x) => JSON.stringify(x);
  const READY = 'Nothing is changed yet. Move a handle on the page or a slider here, or ask.';
  const line = (p = page) => p.evaluate(() => window.__slNext.line());
  const cards = (p = page) => p.evaluate(() => window.__slNext.panel().cards);
  const rows = (tid, p = page) => p.evaluate((id) => window.__slNext.tuners(id), tid);
  const ask = () => page.evaluate(() => window.__slNext.ask());
  const state = () => page.evaluate(() => { const s = window.__stardustLive.state; const t = s.threads.find((x) => x.id === s.open) || null; return { quick: window.__slNext.quick(), n: s.threads.length, open: t ? { id: t.id, draft: !!t.draft, selector: t.selector, entries: t.entries.map((e) => ({ kind: e.kind || null, quick: !!e.quick, tuners: (e.tuners || []).length, change: e.proposal?.id || null })) } : null }; });
  const quickIs = async (want, what) => {
    await page.waitForFunction((w) => window.__slNext.quick() === w, want, { timeout: T(15) })
      .catch(async () => { throw new Error(`${what}: the quick edit is not "${want}": ${j(await state())}`); });
  };
  // the open card, once it reads as `ok` says
  const card = async (ok, what) => {
    const find = async () => (await cards()).find((c) => c.open) || null;
    const t0 = Date.now();
    let c = await find();
    while (!(c && ok(c)) && Date.now() - t0 < T(10)) {
      await page.waitForTimeout(100);
      c = await find();
    }
    if (!c || !ok(c)) throw new Error(`${what}: the open card reads ${j(c)}`);
    return c;
  };
  // every post from here on, by its route (but what is tracked, and the reads of what Stardust remembers: neither stores a comment)
  const posted = () => {
    const posts = [];
    const on = (rq) => {
      if (rq.method() !== 'POST') return;
      let b = null;
      try { b = rq.postDataJSON(); } catch {}
      posts.push({ route: new URL(rq.url()).pathname.replace(/^\/api\//, ''), body: b });
    };
    page.on('request', on);
    return { posts, routes: () => posts.map((x) => x.route).filter((r) => r !== 'track' && !r.startsWith('memory/')), off: () => page.off('request', on) };
  };
  // what the server holds for this page
  const held = (p = page) => p.evaluate(async (api) => (await (await fetch(`${api}/api/threads?url=${encodeURIComponent(location.href.split('#')[0])}&space=${localStorage.getItem('sl:space')}`)).json()).threads || [], API);
  const fresh = async (address) => {
    await open(page, address);
    await $('.nx-bar').waitFor({ timeout: T(15) });
    await shut();
    await page.mouse.move(720, 12);
    if (!(await page.evaluate(() => window.__stardustLive.state.select))) {
      await page.keyboard.press('v');
      await page.waitForFunction(() => window.__stardustLive.state.select === true, null, { timeout: T(5) });
    }
    const kept = await held();
    if (kept.length) throw new Error(`${address} does not start with nothing stored: ${kept.length} comment(s)`);
  };
  // a click on a part, with Select on: the ask comes to the part
  const pick = async (sel) => {
    const part = page.locator(sel);
    await part.scrollIntoViewIfNeeded();
    const r = await part.boundingBox();
    await page.mouse.move(r.x + r.width / 2 + 3, r.y + r.height / 2 + 1, { steps: 3 });
    await $('.xchip.ghost').waitFor({ timeout: T(10) });
    await page.mouse.click(r.x + r.width / 2 + 3, r.y + r.height / 2 + 1);
    await page.waitForFunction(() => window.__slNext.ask().at === 'part', null, { timeout: T(10) }).catch(async () => { throw new Error(`a click on ${sel} did not bring the ask to the part: ${j(await ask())}`); });
  };
  const icon = () => $('.nx-ask .nx-quick:not([hidden])');
  const press = async (what) => {
    if ((await icon().count()) !== 1) throw new Error(`${what}: the ask has no quick edit icon: ${j(await ask())}`);
    await icon().click();
  };
  const handle = async (prop) => {
    await page.mouse.move(700, 500);
    await page.waitForFunction((pr) => window.__slHandles().some((h) => h.tk.endsWith(`|${pr}`)), prop, { timeout: T(10) })
      .catch(async () => { throw new Error(`no handle for ${prop}: ${j(await page.evaluate(() => window.__slHandles()))}`); });
    return page.evaluate((pr) => window.__slHandles().find((h) => h.tk.endsWith(`|${pr}`)), prop);
  };
  const drag = async (h, dx, dy = 0) => {
    await page.mouse.move(h.x, h.y);
    await page.mouse.down();
    await page.mouse.move(h.x + dx, h.y + dy, { steps: 5 });
    await page.mouse.up();
  };
  const size = (sel) => page.evaluate((s) => getComputedStyle(document.querySelector(s)).fontSize, sel);
  const sizeIs = async (sel, want, what) => {
    await page.waitForFunction(([s, w]) => getComputedStyle(document.querySelector(s)).fontSize === w, [sel, want], { timeout: T(10) })
      .catch(async () => { throw new Error(`${what}: ${sel} is at ${await size(sel)}, not ${want}`); });
  };

  await step('the icon, the sliders at the page\'s values, nothing stored; the first gesture makes the comment, an entry of kind hand and a change', async () => {
    await fresh(`${API}/quick`);
    const P = posted();
    try {
      // above the toolbar there is no part, so no icon
      if ((await ask()).at !== 'bar' || (await icon().count())) throw new Error(`above the toolbar: ${j(await ask())}, ${await icon().count()} icon(s)`);
      await pick('.hero h1');
      // the icon: one, after the words and before the reach and send, 30 by 30, named; a tooltip
      const ic = await page.evaluate(() => {
        const r = document.getElementById('stardust-host').shadowRoot;
        const b = r.querySelector('.nx-ask .nx-quick');
        const box = b.getBoundingClientRect();
        return { n: r.querySelectorAll('.nx-ask .nx-quick').length, w: Math.round(box.width), h: Math.round(box.height), radius: getComputedStyle(b).borderRadius, name: b.getAttribute('aria-label'), tip: b.dataset.tip, after: b.previousElementSibling?.classList.contains('nx-ask-in') && b.nextElementSibling?.classList.contains('nx-ask-reach'), svg: !!b.querySelector('svg') };
      });
      if (j(ic) !== j({ n: 1, w: 30, h: 30, radius: '9px', name: 'Quick edit', tip: 'Quick edit', after: true, svg: true })) throw new Error(`the icon: ${j(ic)}`);
      if ((await ask()).words !== 'Describe a change…') throw new Error(`the ask at the part says ${j((await ask()).words)}`);
      await press('at the part');
      await quickIs('ready', 'after the press');
      // ready: the panel is open on a card with no number, no Undo and no Compare; one grey line; the fake's two sliders at the page's values
      const c = await card((x) => x.sliders === 2, 'ready');
      if (c.n || /^\d/.test(c.tag) || c.kind !== 'plain' || c.grey !== READY || c.greys !== 1 || c.values.length || c.buttons.some((b) => /Undo|Compare/.test(b.words)) || c.live.length) throw new Error(`the card when ready: ${j(c)}`);
      let s = await state();
      if (!s.open?.draft || j(s.open.entries) !== j([{ kind: 'hand', quick: true, tuners: 2, change: null }])) throw new Error(`the draft when ready: ${j(s)}`);
      let r = await rows(s.open.id);
      if (j(r.map((x) => [x.label, x.value, x.from, x.by, x.drawn])) !== j([['Size', 40, 40, null, true], ['Weight', 400, 400, null, true]])) throw new Error(`the rows when ready: ${j(r)}`);
      const a = await ask();
      if (a.at !== 'panel' || a.send === 'stop' || (await icon().count())) throw new Error(`the ask when ready: ${j(a)}, ${await icon().count()} icon(s)`);
      if (!/^Ask for a change to /.test(a.words)) throw new Error(`the ask's grey words when ready: ${j(a.words)}`);
      // nothing is stored: one post, the offer; the server holds no comment; the line has no step
      if (j(P.routes()) !== j(['tune/offer']) || (await held()).length || (await line()).steps.length) throw new Error(`before any gesture: posted ${j(P.routes())}, ${(await held()).length} comment(s) held, the line ${j(await line())}`);
      const offer = P.posts.find((x) => x.route === 'tune/offer').body;
      if (offer.selector !== s.open.selector || !/^<h1/.test(offer.html) || !/font-size:\s*40px/.test(offer.css) || 'text' in offer) throw new Error(`what the offer was asked with: ${j({ selector: offer.selector, html: offer.html, css: offer.css })}`);
      // the handles are on the part: "Aa" and "B"
      const hs = await handle('font-size');
      await handle('font-weight');
      // the first gesture: the "Aa" handle dragged
      await drag(hs, 8);
      await page.waitForFunction(() => parseFloat(getComputedStyle(document.querySelector('.hero h1')).fontSize) > 40, null, { timeout: T(10) }).catch(async () => { throw new Error(`the handle did not move the size: ${await size('.hero h1')}`); });
      const big = await size('.hero h1');
      await page.waitForFunction(() => { const st = window.__stardustLive.state; const t = st.threads.find((x) => x.id === st.open); return !!t && !t.draft && t.entries.length === 1 && t.entries[0].kind === 'hand' && !t.entries[0].quick && !!t.entries[0].proposal; }, null, { timeout: T(15) })
        .catch(async () => { throw new Error(`after the first gesture: ${j(await state())}`); });
      s = await state();
      if (s.n !== 1 || s.quick !== 'idle' || j(s.open.entries.map((e) => [e.kind, e.quick, e.tuners, /^pt/.test(e.change)])) !== j([['hand', false, 2, true]])) throw new Error(`after the first gesture: ${j(s)}`);
      const c2 = await card((x) => x.n === 1 && x.grey === 'By hand, on the page.', 'after the first gesture');
      if (j(c2.values) !== j([`Size\u00a040px → ${big}`]) && j(c2.values) !== j([`Size 40px → ${big}`])) throw new Error(`the value line after the handle: ${j(c2.values)}`);
      if (!/^1/.test(c2.tag) || !c2.buttons.some((b) => b.words === 'Undo') || c2.sliders !== 2) throw new Error(`the card after the handle: ${j(c2)}`);
      const marks = await page.evaluate(() => window.__slNext.marks());
      if (marks.find((m) => m.id === s.open.id)?.n !== 1) throw new Error(`the tag's number: ${j(marks)}`);
      // one step on the line, on the comment's real id; kept with learn; the server holds one comment, one entry of kind hand, a change pt…
      const l = await line();
      if (l.steps.length !== 1 || l.steps[0].kind !== 'hand' || l.steps[0].tid !== s.open.id) throw new Error(`the line after the first gesture: ${j(l)}`);
      await page.waitForFunction(() => true, null, { timeout: 100 });
      const t0 = Date.now();
      let kept = [];
      while (Date.now() - t0 < T(10)) {
        kept = await held();
        if (kept[0]?.entries?.[0]?.proposal) break;
        await page.waitForTimeout(200);
      }
      const e0 = kept[0]?.entries?.[0];
      if (kept.length !== 1 || kept[0].entries.length !== 1 || e0.kind !== 'hand' || e0.author !== 'stardust' || !/^pt/.test(e0.proposal?.id || '') || e0.proposal.kind !== 'tuned' || e0.tuners.length !== 2) throw new Error(`what the server holds: ${j(kept)}`);
      if (j(e0.tuners.map((x) => [x.property, x.by || null, x.value !== x.from])) !== j([['font-size', 'page', true], ['font-weight', null, false]])) throw new Error(`the stored sliders: ${j(e0.tuners)}`);
      const want = ['tune/offer', 'threads', 'thread/add', 'proposal/tune'];
      if (j(P.routes()) !== j(want)) throw new Error(`posted, in order: ${j(P.routes())}`);
      const tune = P.posts.find((x) => x.route === 'proposal/tune').body;
      if (tune.learn !== true || tune.proposalId !== e0.proposal.id || tune.threadId !== kept[0].id) throw new Error(`the first keep: ${j({ learn: tune.learn, proposalId: tune.proposalId, threadId: tune.threadId })}`);
      // Command-Z takes the gesture back, on the stack that followed the comment's new id; Shift-Command-Z puts it back
      await page.evaluate(() => document.getElementById('stardust-host').shadowRoot.activeElement?.blur());
      await page.mouse.move(720, 12);
      await page.keyboard.press('Meta+z');
      await sizeIs('.hero h1', '40px', 'Command-Z');
      await page.keyboard.press('Meta+Shift+z');
      await sizeIs('.hero h1', big, 'Shift-Command-Z');
      // a slider of the card, then: "By hand." (the hand was on the page and in the card)
      const lb = await $('.nx-card.open .nx-tnf[data-tk$="|font-weight"] label').boundingBox();
      await page.mouse.move(lb.x + 10, lb.y + lb.height / 2);
      await page.mouse.down();
      await page.mouse.move(lb.x + 12, lb.y + lb.height / 2, { steps: 3 });
      await page.mouse.up();
      const c3 = await card((x) => x.values.length === 2 && x.grey === 'By hand.', 'a slider after the handle');
      if (!c3.values.some((v) => /Weight.400 → 600/.test(v))) throw new Error(`the weight's line: ${j(c3.values)}`);
    } finally {
      P.off();
    }
  });

  await step('while it chooses: one live line, a spinner in the tag, Stop; a part left with nothing moved leaves no card; a request takes the place of sliders nobody moved', async () => {
    await fresh(`${API}/quick-b`);
    const P = posted();
    try {
      await pick('.slow h3');
      await press('at the slow part');
      await quickIs('choosing', 'after the press');
      // choosing: a card with no number and one live line; the tag on the part dashed, with a spinner; the ask's send is Stop
      const c = await card((x) => x.live.length === 1, 'choosing');
      if (c.n || j(c.live) !== j(['Choosing what to tune here…']) || c.sliders || c.grey || c.buttons.some((b) => /Undo|Compare/.test(b.words))) throw new Error(`the card while choosing: ${j(c)}`);
      const tag = await page.evaluate(() => { const r = document.getElementById('stardust-host').shadowRoot; const m = r.querySelector('.nx-marks .nx-mark'); return { dashed: !!m?.classList.contains('dashed'), spin: !!m?.querySelector('.nx-spin'), n: !!m?.querySelector('.nx-n'), twin: !!r.querySelector('.nx-card.open .nx-twin .nx-spin') }; });
      if (j(tag) !== j({ dashed: true, spin: true, n: false, twin: true })) throw new Error(`the tag while choosing: ${j(tag)}`);
      let a = await ask();
      if (a.at !== 'panel' || a.send !== 'stop' || !/^Or ask for a change to /.test(a.words) || (await icon().count())) throw new Error(`the ask while choosing: ${j(a)}`);
      // Stop: the card is the empty draft a click makes; the answer, when it comes, is not looked at
      await $('.nx-ask .nx-send').click();
      await quickIs('idle', 'after Stop');
      let s = await state();
      if (!s.open?.draft || s.open.entries.length) throw new Error(`after Stop: ${j(s)}`);
      await page.waitForTimeout(3000);
      s = await state();
      a = await ask();
      const still = await card(() => true, 'after Stop');
      if (s.open?.entries.length || still.sliders || still.live.length || a.send === 'stop' || /^Or ask/.test(a.words)) throw new Error(`three seconds after Stop: ${j({ s, a, still })}`);
      const tag2 = await page.evaluate(() => { const m = document.getElementById('stardust-host').shadowRoot.querySelector('.nx-marks .nx-mark'); return { dashed: !!m?.classList.contains('dashed'), spin: !!m?.querySelector('.nx-spin') }; });
      if (tag2.dashed || tag2.spin) throw new Error(`the tag after Stop: ${j(tag2)}`);
      // the icon is in the card's ask now; pressed again, the sliders come
      await press('in the card');
      await quickIs('ready', 'the second press');
      await card((x) => x.sliders === 2, 'the second press');
      // the part left (Escape): no card, nothing stored, nothing posted but the two offers
      await page.keyboard.press('Escape');
      await page.waitForFunction(() => window.__stardustLive.state.threads.length === 0, null, { timeout: T(5) }).catch(async () => { throw new Error(`a part left with nothing moved still has its card: ${j(await state())}`); });
      if (j(P.routes()) !== j(['tune/offer', 'tune/offer']) || (await held()).length || (await cards()).length) throw new Error(`after leaving: posted ${j(P.routes())}, ${(await held()).length} held, ${(await cards()).length} card(s)`);
      // ready on the heading, then a request in words: the request's own answer and its one slider; the quick set is gone, no entry of kind hand
      await pick('.hero h1');
      await press('at the heading');
      await quickIs('ready', 'on the heading');
      await card((x) => x.sliders === 2, 'on the heading');
      await $('.nx-ask textarea').fill('Make it bolder');
      await page.keyboard.press('Enter');
      await page.waitForFunction(() => { const st = window.__stardustLive.state; const t = st.threads.find((x) => x.id === st.open); return !!t && !st.working[t.id] && window.__slTuners(t.id).tuners?.length === 1; }, null, { timeout: T(60) })
        .catch(async () => { throw new Error(`the request after the quick edit was not answered with its slider: ${j(await state())}`); });
      s = await state();
      if (s.quick !== 'idle' || s.open.entries.some((e) => e.kind === 'hand' || e.quick)) throw new Error(`after the request: ${j(s)}`);
      const c2 = await card((x) => x.sliders === 1 && x.requests.length === 1, 'after the request');
      if (c2.grey === READY || c2.n !== 1) throw new Error(`the card after the request: ${j(c2)}`);
    } finally {
      P.off();
    }
  });

  await step('what is offered is held to the part: a tuner outside it or on nothing is left out, a label is text, a zoom needs a frame that clips, nothing to tune says why', async () => {
    await fresh(`${API}/quick-c`);
    // an answer not to be trusted: four tuners, one on the page's body, one on this title and on another one too, one on a part that
    // is not there; markup in a label and a why. One row is left, the title's own
    await pick('.odd h2');
    await press('at the marked title');
    await quickIs('ready', 'on the marked title');
    let c = await card((x) => x.sliders === 1, 'the marked title');
    let s = await state();
    let r = await rows(s.open.id);
    if (r.length !== 1 || !r[0].key.endsWith('|font-size') || r[0].value !== 28) throw new Error(`the rows of the marked title: ${j(r)}`);
    const drawn = await page.evaluate(() => {
      const row = document.getElementById('stardust-host').shadowRoot.querySelector('.nx-card.open .nx-tnf');
      return { label: row.querySelector('label').textContent, title: row.querySelector('label').title, kids: row.querySelector('label').childElementCount, imgs: document.getElementById('stardust-host').shadowRoot.querySelectorAll('.nx-card img, .nx-card b:not(.nx-twin b):not(.nx-did b)').length, bad: window.__nxBad || null };
    });
    if (drawn.label !== '<img src=x onerror=window.__nxBad=1>Size' || drawn.kids || drawn.bad || !drawn.title.includes('<b>why</b>')) throw new Error(`the label is not drawn as text: ${j(drawn)}`);
    // moved: the value line and the handle carry the label as text too; the page's body is as it was
    const h = await handle('font-size');
    await drag(h, 6);
    c = await card((x) => x.values.length === 1, 'the marked title, moved');
    const after = await page.evaluate(() => ({ bad: window.__nxBad || null, ground: getComputedStyle(document.body).backgroundColor, line: document.getElementById('stardust-host').shadowRoot.querySelector('.nx-card.open .nx-val')?.childElementCount }));
    if (after.bad || after.ground !== 'rgba(0, 0, 0, 0)' || !/^Size.28px → \d+px$/.test(c.values[0])) throw new Error(`after the gesture: ${j(after)}, ${j(c.values)}`);
    await page.waitForFunction(() => { const st = window.__stardustLive.state; const t = st.threads.find((x) => x.id === st.open); return !!t && !t.draft; }, null, { timeout: T(15) });
    await page.waitForTimeout(1200);
    // taken back: what the toolbar says holds the label, as text
    await page.evaluate(() => document.getElementById('stardust-host').shadowRoot.activeElement?.blur());
    await page.mouse.move(720, 12);
    await page.keyboard.press('Meta+z');
    await sizeIs('.odd h2', '28px', 'Command-Z on the marked title');
    const told = await page.evaluate(() => { const root = document.getElementById('stardust-host').shadowRoot; return { say: window.__slNext.line().redo, imgs: root.querySelectorAll('.toastwrap img, .nx-bar img, .nx-card img, .tnh img, .nx-marks img').length, words: String(window.__slNext.bar().words || ''), bad: window.__nxBad || null }; });
    if (told.bad || told.imgs || !told.words.includes('<img src=x onerror=window.__nxBad=1>Size')) throw new Error(`what the toolbar says after Command-Z: ${j(told)}`);
    // a picture in a frame that clips: its zoom and its corners; in a frame that does not: its corners only
    await page.keyboard.press('Escape');
    await pick('.clip img');
    await press('at the framed picture');
    await quickIs('ready', 'on the framed picture');
    await card((x) => x.sliders === 2, 'the framed picture');
    s = await state();
    r = await rows(s.open.id);
    if (j(r.map((x) => x.key.split('|').pop())) !== j(['scale', 'border-radius']) || r[0].value !== 1) throw new Error(`the framed picture's rows: ${j(r)}`);
    await page.keyboard.press('Escape');
    await pick('.loose img');
    await press('at the loose picture');
    await quickIs('ready', 'on the loose picture');
    await card((x) => x.sliders === 1, 'the loose picture');
    s = await state();
    r = await rows(s.open.id);
    if (j(r.map((x) => x.key.split('|').pop())) !== j(['border-radius'])) throw new Error(`the loose picture's rows: ${j(r)}`);
    await page.keyboard.press('Escape');
    // a rule: nothing to tune, and the card says why in the server's sentence; no sliders, no handles; left, it leaves no card
    const n0 = (await state()).n;
    await pick('.rules hr');
    await press('at the rule');
    c = await card((x) => !!x.grey && !x.live.length, 'the rule');
    s = await state();
    if (c.grey !== 'A rule has nothing to tune by hand.' || c.sliders || c.n || s.quick !== 'idle' || !s.open.draft || (await icon().count())) throw new Error(`the rule's card: ${j(c)}, ${j(s)}`);
    await page.keyboard.press('Escape');
    await page.waitForFunction((n) => window.__stardustLive.state.threads.length === n, n0, { timeout: T(5) }).catch(async () => { throw new Error(`the rule's card stays after it is left: ${j(await state())}`); });
  });

  await step('words typed in place while the sliders wait: the comment is made for the words, and the sliders nobody moved stay in its card', async () => {
    await fresh(`${API}/quick-d`);
    await pick('.hero h1');
    await press('at the heading');
    await quickIs('ready', 'on the heading');
    await card((x) => x.sliders === 2, 'on the heading');
    await page.locator('.hero h1').dblclick();
    await page.waitForFunction(() => document.querySelector('.hero h1').isContentEditable, null, { timeout: T(5) }).catch(() => { throw new Error('a double click on the heading did not make its words editable in place'); });
    await page.keyboard.type('Other words');
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => /Other words/.test(document.querySelector('.hero h1').textContent), null, { timeout: T(10) });
    const c = await card((x) => x.n === 1 && x.sliders === 3, 'after the words');
    if (c.grey !== 'The words: typed on the page, by hand.' || c.values.length !== 1 || !/^Words/.test(c.values[0])) throw new Error(`the card after the words: ${j(c)}`);
    const s = await state();
    if (s.n !== 1 || s.open.draft || j(s.open.entries.map((e) => [e.kind, e.quick, e.tuners])) !== j([['hand', false, 3]])) throw new Error(`after the words: ${j(s)}`);
    await handle('font-size');
    const t0 = Date.now();
    let kept = [];
    while (Date.now() - t0 < T(10)) {
      kept = await held();
      if (kept[0]?.entries?.[0]?.tuners?.length === 3) break;
      await page.waitForTimeout(200);
    }
    const tn = kept[0]?.entries?.[0]?.tuners || [];
    if (kept.length !== 1 || j(tn.map((x) => [x.property, x.value !== x.from])) !== j([['words', true], ['font-size', false], ['font-weight', false]])) throw new Error(`what the server holds after the words: ${j(kept)}`);
  });

  await step('after its review: a refusal says the server\'s sentence; a first keep that is refused is said under the sliders and tried again; a row held across the first keep still follows the hand; a question takes the place of sliders nobody moved', async () => {
    await fresh(`${API}/quick-e`);
    // the server refuses the call (the passcode): its sentence, in today's words, not "did not answer"
    await page.route(`${API}/api/tune/offer`, (rt) => rt.fulfill({ status: 401, contentType: 'application/json', body: JSON.stringify({ error: 'passcode' }) }));
    await pick('.hero h1');
    await press('at the heading');
    let c = await card((x) => !!x.grey && !x.live.length, 'a refused call');
    if (c.grey !== 'Live changes need the passcode.' || c.sliders) throw new Error(`a refused call: ${j({ grey: c.grey, sliders: c.sliders })}`);
    await page.unroute(`${API}/api/tune/offer`);
    // the comment's save refused at the first gesture: no request failed, the page is changed, and the card says so under its sliders
    await press('in the card, again');
    await quickIs('ready', 'the second press');
    let refuse = true;
    await page.route(`${API}/api/threads`, (rt) => {
      if (rt.request().method() !== 'POST' || !refuse) return rt.continue();
      refuse = false;
      return rt.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ error: 'no room' }) });
    });
    let h = await handle('font-size');
    await drag(h, 8);
    c = await card((x) => x.said.length > 0, 'the save refused');
    if (c.kind === 'failure' || j(c.said) !== j(['Not kept: no room.']) || c.buttons.some((b) => /Send again|Change the words/.test(b.words)) || !c.values.some((v) => /^Size.40px → 48px$/.test(v)) || (await size('.hero h1')) !== '48px') throw new Error(`the first keep refused: ${j({ kind: c.kind, said: c.said, buttons: c.buttons, values: c.values })}`);
    if ((await held()).length) throw new Error('a refused save left a comment on the server');
    // the next gesture saves it; the line under the sliders goes. The save is held back, and a row of the card is dragged across its end
    await page.unroute(`${API}/api/threads`);
    await page.route(`${API}/api/threads`, async (rt) => {
      if (rt.request().method() === 'POST') await new Promise((ok) => { setTimeout(ok, 1200); });
      return rt.continue();
    });
    h = await handle('font-size');
    await drag(h, 4);
    await sizeIs('.hero h1', '52px', 'the second gesture');
    const lb = await $('.nx-card.open .nx-tnf[data-tk$="|font-size"] label').boundingBox();
    await page.mouse.move(lb.x + 10, lb.y + lb.height / 2);
    await page.mouse.down();
    await page.mouse.move(lb.x + 13, lb.y + lb.height / 2, { steps: 3 });
    await sizeIs('.hero h1', '55px', 'a row dragged while the save is on its way');
    await page.waitForFunction(() => { const st = window.__stardustLive.state; const t = st.threads.find((x) => x.id === st.open); return !!t && !t.draft; }, null, { timeout: T(15) });
    await page.waitForTimeout(700);
    await page.mouse.move(lb.x + 18, lb.y + lb.height / 2, { steps: 5 });
    await sizeIs('.hero h1', '60px', 'the same drag, after the comment was saved');
    await page.mouse.up();
    await page.unroute(`${API}/api/threads`);
    await page.waitForFunction(() => { const st = window.__stardustLive.state; const t = st.threads.find((x) => x.id === st.open); return !!t && t.entries.length === 1 && t.entries[0].kind === 'hand' && !t.entries[0].quick; }, null, { timeout: T(15) })
      .catch(async () => { throw new Error(`after the drag the set did not move to its stored entry: ${j(await state())}`); });
    c = await card((x) => x.n === 1 && !x.said.length, 'after the keep');
    const t0 = Date.now();
    let stored = null;
    while (Date.now() - t0 < T(10)) {
      stored = (await held())[0]?.entries?.[0]?.tuners?.find((x) => x.property === 'font-size') || null;
      if (stored?.value === 60) break;
      await page.waitForTimeout(200);
    }
    if (stored?.value !== 60 || (await held()).length !== 1) throw new Error(`what the server holds after the drag: ${j(await held())}`);
    // a request that is asked a question first, while sliders wait on another part: the card holds the question, not the sliders
    await page.keyboard.press('Escape');
    await pick('.odd h2');
    await press('at the title');
    await quickIs('ready', 'on the title');
    const QUESTION = { ask: { key: 'which-way', says: 'Stand out in which way?', options: [{ id: 'o1', title: 'Bolder words', sub: 'The size stays' }, { id: 'o2', title: 'A pale band behind it', sub: 'Edge to edge' }] } };
    await page.route(`${API}/api/ask/route`, (rt) => { const b = rt.request().postDataJSON(); if (b.where !== 'comment') return rt.continue(); return rt.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(QUESTION) }); });
    try {
      await $('.nx-ask textarea').fill('Make it stand out');
      await page.keyboard.press('Enter');
      c = await card((x) => x.kind === 'question', 'the question');
      const s = await state();
      if (c.sliders || c.grey === READY || s.quick !== 'idle' || !s.open?.draft || s.open.entries.length) throw new Error(`a question while the sliders waited: ${j({ sliders: c.sliders, grey: c.grey, s })}`);
      if ((await page.evaluate(() => window.__slHandles().length)) !== 0) throw new Error('the handles stay while the question waits');
    } finally {
      await page.unroute(`${API}/api/ask/route`);
    }
  });

  await step("with the switch off: no quick edit anywhere, nothing is offered, a tuning is kept by today's save, a draft goes or stays by today's rule", async () => {
    const c = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await before(c, { __SL_API: API });
    try {
      const p = await c.newPage();
      watch(p, API, problems);
      const routes = [];
      p.on('request', (rq) => { if (rq.method() === 'POST') routes.push(new URL(rq.url()).pathname.replace(/^\/api\//, '')); });
      await p.goto(`${API}/quick-z`);
      await tags(p);
      const $p = inHost(p);
      await $p('.bar').waitFor({ timeout: T(15) });
      if (await p.evaluate(() => window.__stardustLive.ui !== 'now' || !!window.__slNext)) throw new Error("the page is not in today's interface");
      // a request and its slider, moved: kept by today's save (tnSched's line names the switch and must not change this)
      const tid = await p.evaluate(() => window.__slAsk(document.querySelector('.hero h1'), 'Make it bolder').then((t) => t.id));
      await p.waitForFunction((id) => !window.__stardustLive.state.working[id] && window.__slTuners(id).tuners?.length === 1, tid, { timeout: T(60) });
      const sl = $p('.card:not(.min) .tnr .tnf:not(.words) input.tns').first();
      await sl.waitFor({ timeout: T(10) });
      await sl.focus();
      await p.keyboard.press('ArrowRight');
      await p.waitForFunction(() => getComputedStyle(document.querySelector('.hero h1')).fontSize === '59px', null, { timeout: T(10) });
      const t0 = Date.now();
      let moved = [];
      while (!moved.length && Date.now() - t0 < T(10)) {
        await p.waitForTimeout(200);
        moved = (await held(p)).flatMap((t) => t.entries).flatMap((e) => e.tuners || []).filter((x) => x.value !== x.from);
      }
      if (routes.includes('tune/offer') || !routes.includes('proposal/tune') || moved.length !== 1 || moved[0].value !== 59) throw new Error(`switch off: posted ${j(routes.filter((x) => x !== 'track'))}, the stored sliders that moved: ${j(moved)}`);
      // no quick edit is drawn: not in the open card, not on the toolbar; the grey line of a quick set is nowhere
      const seen = await p.evaluate(() => { const root = document.getElementById('stardust-host').shadowRoot; return { quick: root.querySelectorAll('.nx-quick, .nx-ask, .nx-card').length, said: /Nothing is changed yet|Choosing what to tune/.test(root.textContent) }; });
      if (seen.quick || seen.said) throw new Error(`today's interface draws something of the quick edit: ${j(seen)}`);
      // dropDrafts' line names the switch: with it off, an empty draft goes when it is left and a draft that holds an entry stays,
      // whatever the entry is (two drafts put into the overlay's state as a click and an entry would leave them)
      await p.keyboard.press('Escape');
      const left = await p.evaluate(async () => {
        const st = window.__stardustLive.state;
        const mk = (id, entries) => ({ id, selector: '.hero p', offset: { x: 0.5, y: 0.5 }, label: 'Words', kind: 'designer', entries, createdAt: new Date().toISOString(), draft: true });
        st.threads.push(mk('tmp_empty', []));
        st.threads.push(mk('tmp_held', [{ id: 'q1', author: 'stardust', kind: 'hand', quick: true, tuners: [], text: '', at: new Date().toISOString() }]));
        st.open = 'tmp_empty';
        st.exp.add('tmp_empty');
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        await new Promise((ok) => { setTimeout(ok, 200); });
        const ids = st.threads.map((t) => t.id);
        st.threads = st.threads.filter((t) => t.id !== 'tmp_held');
        return ids;
      });
      if (left.includes('tmp_empty') || !left.includes('tmp_held')) throw new Error(`switch off, the drafts left after Escape: ${j(left)}`);
    } finally {
      await c.close();
    }
  });
}
