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
// The card and the panel (docs/NEXT.md, step 2). A comment is a card, the twin of its part; the cards live in one panel that opens
// when a request is sent; the answer is in parts (what was done, the values measured on the page, the note); Undo and Compare are
// on the open card. Then what a request says back, each inside its card: a question, a failure, a request that waits, a check's
// finding; "more" (Done with this, Delete), the list by day, the menu behind the title, the taste question; what an add-on says;
// no mark over a board's frame; and, with the switch off, the same words as today's toasts. Every step opens the page it needs
// and makes its own comment, so it holds on a page that already has comments.
export default async function card({ page, browser, problems, before, watch, $, step, open, tags, shut, API, T, PAGES_SPACE, SEEDED }) {
  const panel = () => page.evaluate(() => window.__slNext.panel());
  const marks = () => page.evaluate(() => window.__slNext.marks());
  const openCard = async () => (await panel()).cards.find((c) => c.open) || null;
  const idle = (what) => page.waitForFunction(() => !Object.keys(window.__stardustLive.state.working || {}).length, null, { timeout: T(60) }).catch(() => { throw new Error(`${what}: the request was not answered`); });
  // the page at rest: no part chosen, no card open, the panel closed
  const rest = async () => {
    for (let i = 0; i < 3; i += 1) {
      const s = await page.evaluate(() => ({ open: window.__stardustLive.state.open, at: window.__slNext.ask().at, panel: window.__slNext.panel().open }));
      if (!s.open && !s.panel && s.at === 'bar') return;
      if (s.at === 'part' || s.open) await page.keyboard.press('Escape');
      else if (s.panel) await $('.nx-panel .nx-panel-x').click();
      await page.waitForTimeout(250);
    }
    throw new Error('the page did not come to rest (no part chosen, no card open, the panel closed)');
  };
  // a part of the page pointed at and clicked: the ask is at it
  const choose = async (part) => {
    if (!(await $('.nx-bar [data-n="point"].on').count())) await $('.nx-bar [data-n="point"]').click();
    await part.scrollIntoViewIfNeeded();
    await part.hover();
    const r = await part.boundingBox();
    await page.mouse.move(r.x + r.width / 2 + 4, r.y + r.height / 2 + 2, { steps: 3 });
    await $('.xchip.ghost').waitFor({ timeout: T(10) });
    await part.click();
    await $('.nx-ask[data-at="part"] textarea').waitFor({ timeout: T(10) });
  };
  const style = (part, props) => part.evaluate((el, ps) => { const cs = getComputedStyle(el); return Object.fromEntries(ps.map((k) => [k, cs.getPropertyValue(k)])); }, props);
  // the calls of a route the overlay makes from here on
  const calls = (route) => { const seen = []; const on = (rq) => { if (rq.method() === 'POST' && new URL(rq.url()).pathname === `/api/${route}`) seen.push(rq.postDataJSON()); }; page.on('request', on); return { seen, off: () => page.off('request', on) }; };
  // the demo page in a space of its own (comments are kept by space): no comment of an earlier step is on it, so the values measured
  // are the page's own. The space the steps before used is put back when this file's steps are over
  const SPACE = 'sp_smokecard';
  let space0 = null;
  const fresh = async () => {
    await page.goto(`${API}/demo`);
    space0 = await page.evaluate((sp) => { const was = localStorage.getItem('sl:space'); localStorage.setItem('sl:space', sp); return was; }, SPACE);
    await open(page, `${API}/demo`);
    await $('.nx-bar').waitFor({ timeout: T(15) });
    await rest();
  };
  const back = async () => {
    if (space0 === null) return;
    await page.evaluate((sp) => localStorage.setItem('sl:space', sp), space0).catch(() => {});
  };

  try {
    await step('a change, its card', async () => {
      await fresh();
      const heading = page.locator('.hero h1');
      const was = await style(heading, ['font-weight', 'font-size']);
      const before = await panel();
      if (before.open || before.cards.length) throw new Error(`before the request the panel is ${JSON.stringify({ open: before.open, cards: before.cards.length })}`);
      await choose(heading);
      await $('.nx-ask textarea').fill('Make it bolder');
      await $('.nx-ask textarea').press('Enter');
      // while it works: the panel is open, one card, open, working: one live line of whole sentences, no Undo, no Compare; its part
      // wears the tag with a spinner on a dashed outline
      await page.waitForFunction(() => { const p = window.__slNext.panel(); return p.open && p.cards.length === 1 && p.cards[0].kind === 'working' && p.cards[0].requests.length === 1; }, null, { timeout: T(15) }).catch(() => { throw new Error('the panel did not open with the card at work when the request was sent'); });
      const lives = [];
      for (let i = 0; i < 40; i += 1) {
        const p = await panel();
        const c = p.cards[0];
        if (c?.kind !== 'working') break;
        if (c.live.length !== 1) throw new Error(`while it works the card has ${c.live.length} live lines`);
        if (c.buttons.some((b) => /^(Undo|Redo|Compare)$/.test(b.words))) throw new Error(`while it works the card offers ${JSON.stringify(c.buttons)}`);
        lives.push(c.live[0]);
        await page.waitForTimeout(120);
      }
      const odd = lives.filter((l) => !/^(Working…|[A-Z].*[.!?…])$/.test(l));
      if (!lives.length || odd.length) throw new Error(`the live line while it worked: ${JSON.stringify([...new Set(lives)])}`);
      await idle('the first request');
      // the values are measured two frames and then 300 ms after the change went on
      await page.waitForFunction(() => window.__slNext.panel().cards[0]?.values.length >= 2, null, { timeout: T(10) }).catch(() => { throw new Error('the card has no value lines'); });
      const now = await style(heading, ['font-weight', 'font-size']);
      const p = await panel();
      const c = p.cards[0];
      if (!p.open || p.cards.length !== 1 || !c.open || c.kind !== 'change' || c.n !== 1) throw new Error(`after the answer: ${JSON.stringify({ open: p.open, cards: p.cards.map((x) => ({ open: x.open, kind: x.kind, n: x.n })) })}`);
      // twins: the part wears one tag, with the same words as the card's
      const m = await marks();
      const tags = m.filter((x) => !x.quiet);
      if (tags.length !== 1 || tags[0].tag !== c.tag || !/^1\s*Heading$/.test(c.tag) || !tags[0].seen) throw new Error(`the part's tag and the card's: ${JSON.stringify({ marks: m, card: c.tag })}`);
      // what was done, bold; the values, equal to what the page's styles say before and after; the note; one grey line at most
      if (c.did !== 'Made the heading bolder' || !c.bold) throw new Error(`what was done: ${JSON.stringify({ did: c.did, bold: c.bold })}`);
      // (as drawn: the no-break space between a line's label and its first value reads as a space)
      const want = [`Weight ${was['font-weight']} → ${now['font-weight']}`, `Size ${was['font-size']} → ${now['font-size']}`];
      if (now['font-weight'] !== '600' || now['font-size'] !== '58px' || want.some((w) => !c.values.includes(w))) throw new Error(`the value lines are ${JSON.stringify(c.values)}, the page went ${JSON.stringify(want)}`);
      if (c.note !== 'Made the hero heading semibold and a touch larger.' || c.greys > 1) throw new Error(`the note and the grey lines: ${JSON.stringify({ note: c.note, greys: c.greys, grey: c.grey })}`);
      if (c.requests.join('|') !== 'Make it bolder' || !/^Worked for \d+s/.test(c.work)) throw new Error(`the requests and the work: ${JSON.stringify({ requests: c.requests, work: c.work })}`);
      if (!c.buttons.some((b) => b.words === 'Undo') || !c.buttons.some((b) => b.words === 'Compare') || c.buttons.filter((b) => b.filled).length > 1) throw new Error(`the open card's buttons: ${JSON.stringify(c.buttons)}`);
      // no card of today's, no face, no time; and the ask is the panel's foot, about this part
      const old = await page.evaluate(() => { const r = document.getElementById('stardust-host').shadowRoot; return { cards: r.querySelectorAll('.card').length, faces: r.querySelectorAll('.av').length, times: r.querySelectorAll('time').length, asks: r.querySelectorAll('.nx-ask').length, foot: !!r.querySelector('.nx-panel-foot > .nx-ask'), words: window.__slNext.ask().words }; });
      if (old.cards || old.faces || old.times || old.asks !== 1 || !old.foot || old.words !== 'Ask for another change to Heading…') throw new Error(`with the card drawn: ${JSON.stringify(old)}`);
      // the lines are kept with the entry (proposal/values), so a reload shows the same
      await page.waitForFunction(() => { const s = window.__stardustLive.state; return s.threads.some((t) => t.entries.some((e) => (e.values || []).length >= 2)); }, null, { timeout: T(10) }).catch(() => { throw new Error('the value lines were not kept with the entry'); });
      await page.reload();
      await page.addScriptTag({ url: `${API}/capture.js` });
      await page.addScriptTag({ url: `${API}/overlay.js` });
      await page.waitForFunction(() => window.__stardustLive?.ready === true && window.__slNext.panel().cards.length === 1, null, { timeout: T(15) });
      const again = await panel();
      if (!again.open || !again.cards[0].open || want.some((w) => !again.cards[0].values.includes(w))) throw new Error(`after a reload: ${JSON.stringify({ open: again.open, card: again.cards[0].open, values: again.cards[0].values })}`);
    });

    await step('Undo and Compare', async () => {
      const heading = page.locator('.hero h1');
      const c0 = await openCard();
      if (!c0 || c0.kind !== 'change') throw new Error(`the card of the step before is not open: ${JSON.stringify(c0)}`);
      const shows = calls('show');
      try {
        const weight = async () => (await style(heading, ['font-weight']))['font-weight'];
        if ((await weight()) !== '600') throw new Error(`before Compare the heading's weight is ${await weight()}`);
        // Compare: the page shows the part as it was, the tag and its twin say so, nothing is told to the server
        await $('.nx-card.open [data-nx="compare"]').click();
        await page.waitForFunction(() => window.__slNext.panel().cards.some((c) => c.open && /as it was$/.test(c.tag)), null, { timeout: T(5) }).catch(() => { throw new Error('Compare did not say "as it was" in the card\'s tag'); });
        let c = await openCard();
        let m = (await marks()).filter((x) => !x.quiet);
        if ((await weight()) !== '400' || m.length !== 1 || m[0].tag !== c.tag || !/as it was\.$/.test(c.grey) || shows.seen.length) throw new Error(`Compare lit: ${JSON.stringify({ weight: await weight(), mark: m[0]?.tag, card: c.tag, grey: c.grey, show: shows.seen.length })}`);
        // (no slider while the page shows the part as it was: one moved then would change a page that says "as it was")
        if (!c0.sliders || c.sliders) throw new Error(`the card's sliders: ${c0.sliders} before Compare, ${c.sliders} while it is lit`);
        await $('.nx-card.open [data-nx="compare"]').click();
        await page.waitForFunction(() => window.__slNext.panel().cards.some((x) => x.open && !/as it was$/.test(x.tag)), null, { timeout: T(5) });
        if ((await weight()) !== '600' || shows.seen.length) throw new Error(`Compare pressed again: the weight is ${await weight()}, ${shows.seen.length} calls of show`);
        // by the keyboard: the card is built again at each press, and the button keeps the cursor (a second Enter ends it)
        const focus = () => page.evaluate(() => document.getElementById('stardust-host').shadowRoot.activeElement?.dataset?.nx || '');
        await $('.nx-card.open [data-nx="compare"]').focus();
        await page.keyboard.press('Enter');
        await page.waitForFunction(() => window.__slNext.panel().cards.some((x) => x.open && /as it was$/.test(x.tag)), null, { timeout: T(5) }).catch(() => { throw new Error('Enter on Compare did not light it'); });
        if ((await focus()) !== 'compare') throw new Error(`after Enter on Compare the cursor is on "${await focus()}"`);
        await page.keyboard.press('Enter');
        await page.waitForFunction(() => window.__slNext.panel().cards.some((x) => x.open && !/as it was$/.test(x.tag)), null, { timeout: T(5) }).catch(() => { throw new Error('a second Enter on Compare did not end it'); });
        if ((await weight()) !== '600' || (await focus()) !== 'compare' || shows.seen.length) throw new Error(`Compare by the keyboard, twice: weight ${await weight()}, the cursor on "${await focus()}", ${shows.seen.length} calls of show`);
        // Undo: the change is off the page, show was called once, the button reads Redo
        await $('.nx-card.open [data-nx="undo"]').click();
        await page.waitForFunction(() => window.__slNext.panel().cards.some((x) => x.open && x.buttons.some((b) => b.words === 'Redo')), null, { timeout: T(5) }).catch(() => { throw new Error('after Undo the button does not read Redo'); });
        await page.waitForTimeout(300);
        c = await openCard();
        if ((await weight()) !== '400' || shows.seen.length !== 1 || c.buttons.some((b) => b.words === 'Undo' || b.words === 'Compare')) throw new Error(`after Undo: ${JSON.stringify({ weight: await weight(), show: shows.seen, buttons: c.buttons })}`);
        // Redo: on again
        await $('.nx-card.open [data-nx="undo"]').click();
        await page.waitForFunction(() => window.__slNext.panel().cards.some((x) => x.open && x.buttons.some((b) => b.words === 'Undo')), null, { timeout: T(5) }).catch(() => { throw new Error('after Redo the button does not read Undo'); });
        await page.waitForTimeout(300);
        if ((await weight()) !== '600' || shows.seen.length !== 2) throw new Error(`after Redo: the weight is ${await weight()}, ${shows.seen.length} calls of show`);
      } finally {
        shows.off();
      }
    });

    await step("the note's cap", async () => {
      const c0 = await openCard();
      if (!c0 || c0.kind !== 'change') throw new Error(`the card of the steps before is not open: ${JSON.stringify(c0)}`);
      // a second request in the same card, in the panel's foot: the fake's second reply, whose note runs to 31 words
      await $('.nx-panel .nx-ask textarea').fill('Say it in many words');
      await $('.nx-panel .nx-ask textarea').press('Enter');
      await page.waitForFunction(() => window.__slNext.panel().cards.some((c) => c.open && c.requests.length === 2), null, { timeout: T(15) });
      await idle('the second request');
      await page.waitForFunction(() => window.__slNext.panel().cards.some((c) => c.open && c.did === 'Made the heading lighter' && c.values.some((v) => /^Weight /.test(v))), null, { timeout: T(10) }).catch(() => { throw new Error('the second answer did not show its parts'); });
      const p = await panel();
      const c = p.cards.find((x) => x.open);
      const words = c.note.split(/\s+/).filter(Boolean);
      if (p.cards.length !== 1 || c.n !== 1 || !words.length || words.length > 20 || !/([.!?]|…)$/.test(c.note)) throw new Error(`the note of the second answer: ${JSON.stringify({ cards: p.cards.length, note: c.note, words: words.length })}`);
      const over = await page.evaluate(() => { const s = window.__stardustLive.state; const t = s.threads.find((x) => x.id === s.open); return t.entries.filter((e) => e.proposal).map((e) => e.over ?? null); });
      if (over.at(-1) !== 31 || over[0] !== null) throw new Error(`the entries' count of words over the cap: ${JSON.stringify(over)}`);
      // one card for the part: the value runs from the first value to the last, and what the first change set and this one left stays
      if (!c.values.includes('Weight 400 → 300') || !c.values.includes('Size 52px → 58px') || c.greys > 1) throw new Error(`the value lines after the second request: ${JSON.stringify({ values: c.values, greys: c.greys })}`);
      if (c.requests.join('|') !== 'Make it bolder|Say it in many words') throw new Error(`the requests in the card: ${JSON.stringify(c.requests)}`);
    });

    await step('with the panel closed: the number on the part, and the report at the part', async () => {
      const heading = page.locator('.hero h1');
      // closed by its cross: no card is open, the changed part wears its quiet number, and the ask is above the toolbar
      await shut();
      await page.waitForFunction(() => window.__slNext.ask().at === 'bar' && !window.__slNext.ask().fading, null, { timeout: T(5) });
      let p = await panel();
      let m = await marks();
      if (p.open || p.cards.some((c) => c.open) || m.length !== 1 || !m[0].quiet || m[0].n !== 1 || m[0].tag) throw new Error(`with the panel closed: ${JSON.stringify({ open: p.open, cards: p.cards.map((c) => c.open), marks: m })}`);
      const pin = await $('.nx-pin').first().evaluate((el) => { const r = el.getBoundingClientRect(); return { x: r.left, y: r.top, words: el.textContent }; });
      const h = await heading.boundingBox();
      if (pin.words !== '1' || Math.abs(pin.x - (h.x - 9)) > 2 || Math.abs(pin.y - (h.y - 11)) > 2) throw new Error(`the quiet number is at ${JSON.stringify(pin)}, the heading at ${JSON.stringify(h)}`);
      // the part selected: its card is the open one, the part wears the tag, the ask is at the part with the card's report over the
      // words; the panel stays closed, and no second comment is made
      const n0 = await page.evaluate(() => window.__stardustLive.state.threads.length);
      await choose(heading);
      await $('.nx-ask[data-at="part"] .nx-report').waitFor({ timeout: T(5) });
      p = await panel();
      m = (await marks()).filter((x) => !x.quiet);
      const a = await page.evaluate(() => window.__slNext.ask());
      const report = await $('.nx-ask .nx-report').evaluate((el) => ({ value: el.querySelector('.nx-report-v').textContent.replace(/\s+/g, ' '), rest: el.querySelector('.nx-report-r')?.textContent || '', buttons: [...el.querySelectorAll('button')].map((b) => b.textContent.trim()), width: el.parentElement.getBoundingClientRect().width }));
      if (p.open || a.at !== 'part' || a.n !== 1 || a.words !== 'Ask for another change…' || m.length !== 1 || !/^1\s*Heading$/.test(m[0].tag) || (await page.evaluate(() => window.__stardustLive.state.threads.length)) !== n0) throw new Error(`the part selected with the panel closed: ${JSON.stringify({ panel: p.open, ask: { at: a.at, n: a.n, words: a.words }, marks: m })}`);
      if (report.value !== 'Weight 400 → 300' || report.rest !== 'and 1 more' || report.buttons.join('|') !== 'Compare|Undo' || Math.abs(report.width - 404) > 1.5) throw new Error(`the report at the part: ${JSON.stringify(report)}`);
      // Compare from the report: the page shows the part as it was, and its tag says so; again: back
      const weight = async () => heading.evaluate((el) => getComputedStyle(el).fontWeight);
      await $('.nx-ask .nx-report [data-nx="compare"]').click();
      await page.waitForFunction(() => window.__slNext.marks().some((x) => /as it was$/.test(x.tag)), null, { timeout: T(5) }).catch(() => { throw new Error('Compare in the report did not mark the part "as it was"'); });
      if ((await weight()) !== '400') throw new Error(`Compare in the report: the heading's weight is ${await weight()}`);
      await $('.nx-ask .nx-report [data-nx="compare"]').click();
      await page.waitForFunction(() => !window.__slNext.marks().some((x) => /as it was$/.test(x.tag)), null, { timeout: T(5) });
      if ((await weight()) !== '300') throw new Error(`Compare in the report, pressed again: the heading's weight is ${await weight()}`);
      // a request sent from the part goes into the part's card, and the panel opens
      await $('.nx-ask textarea').fill('And again');
      await $('.nx-ask textarea').press('Enter');
      await page.waitForFunction(() => { const q = window.__slNext.panel(); return q.open && q.cards.length === 1 && q.cards[0].open && q.cards[0].requests.length === 3; }, null, { timeout: T(15) }).catch(() => { throw new Error('a request sent from a part that has a card did not go into its card, with the panel open'); });
      await idle('the third request');
      if ((await page.evaluate(() => window.__stardustLive.state.threads.length)) !== n0) throw new Error('a request sent from a part that has a card made another comment');
      // the part out of sight: its tag waits at the window's edge, and the card's head offers Show; a click brings the part back
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      await page.waitForFunction(() => /above$/.test(window.__slNext.marks().find((x) => !x.quiet)?.edge || ''), null, { timeout: T(5) }).catch(() => { throw new Error('with its part scrolled out of sight the tag did not wait at the edge'); });
      const edge = await $('.nx-edge').evaluate((el) => ({ words: el.textContent.replace(/\s+/g, ' ').trim(), top: el.getBoundingClientRect().top, h: el.getBoundingClientRect().height }));
      if (!/^↑\s*1\s*Heading · above$/.test(edge.words) || edge.top > 12 || Math.abs(edge.h - 26) > 1 || !(await $('.nx-card.open .nx-show').isVisible())) throw new Error(`the tag at the edge: ${JSON.stringify(edge)}, Show ${await $('.nx-card.open .nx-show').isVisible()}`);
      await $('.nx-edge').click();
      await page.waitForFunction(() => { const x = window.__slNext.marks().find((k) => !k.quiet); return !!x && x.seen && !x.edge; }, null, { timeout: T(8) }).catch(() => { throw new Error('a click on the tag at the edge did not bring the part into view'); });
      if (await $('.nx-card.open .nx-show').isVisible()) throw new Error('Show stayed in the card with its part in sight');
    });

  } finally {
    await back();
  }

  await step('the page as it is', async () => {
    // (twin of run.mjs's step, FEEDBACK F34) /blocks as seeded: a run of variants with a look, and a comment with a change
    const was = await page.evaluate(() => localStorage.getItem('sl:space'));
    await page.evaluate((sp) => localStorage.setItem('sl:space', sp), PAGES_SPACE);
    try {
      await page.goto(`${API}/blocks`);
      await tags(page);
      await page.waitForFunction(() => typeof window.__slShown === 'function' && window.__slShown().length > 0, null, { timeout: T(20) });
      await page.waitForTimeout(800);
      // the panel opened with C
      if ((await panel()).open) throw new Error('the panel was open before C was pressed');
      await page.keyboard.press('c');
      await $('.nx-panel.open').waitFor({ timeout: T(5) });
      const got = await page.evaluate(() => ({ shown: window.__slShown().map((x) => x.id), run: getComputedStyle(document.querySelector('main')).getPropertyValue('--sl-run-look').trim(), comment: getComputedStyle(document.querySelector('main')).getPropertyValue('--sl-comment-change').trim() }));
      const cards = await $('.nx-panel-list > .nx-card').evaluateAll((els) => els.map((el) => el.textContent.replace(/\s+/g, ' ').trim()));
      if (got.shown.includes(SEEDED.runLook) || got.run) throw new Error(`a run's look is drawn on the page: ${JSON.stringify(got)}`);
      if (!got.shown.includes(SEEDED.commentChange) || got.comment !== '1') throw new Error(`a comment's change is not drawn: ${JSON.stringify(got)}`);
      if (!cards.length || cards.some((c) => /Make 3 variants|Make a variant of it|a look made in the run/.test(c)) || !cards.some((c) => /More air around the page/.test(c))) throw new Error(`the panel's cards: ${JSON.stringify(cards)}`);
      // C again closes it
      await page.keyboard.press('c');
      await $('.nx-panel.open').waitFor({ state: 'detached', timeout: T(5) });
    } finally {
      await page.evaluate((sp) => { if (sp) localStorage.setItem('sl:space', sp); else localStorage.removeItem('sl:space'); }, was);
    }
  });

  await step('Fit clear of the panel', async () => {
    // (twin of run.mjs's step, FEEDBACK F56) a block's board with the panel open: Fit leaves every node clear of it
    await page.goto(`${API}/blocks?sl-component=teaser`);
    await tags(page);
    await page.locator('.sl-cv-nav').waitFor({ timeout: T(15) });
    await page.evaluate(() => window.__slTour?.end());
    await page.waitForSelector('.sl-bd-node [data-block-name="teaser"]', { timeout: T(15) });
    await page.waitForTimeout(800);
    // (the board's own side panels shut for it, as run.mjs does)
    for (const [side, tg] of [['.sl-cv-nav', '.sl-cv-bar .sl-cv-navtg:not(.sl-cv-proptg)'], ['.sl-cv-props', '.sl-cv-bar .sl-cv-proptg']]) {
      if (await page.locator(`${side}:not(.shut)`).count() && await page.locator(tg).count()) {
        await page.locator(tg).click();
        await page.waitForTimeout(300);
      }
    }
    if (!(await panel()).open) await $('.nx-bar [data-n="changes"]').click();
    await $('.nx-panel.open').waitFor({ timeout: T(5) });
    await page.waitForTimeout(400);
    await page.locator('.sl-cv-bar .zoom [data-zoom="fit"]').click();
    await page.waitForTimeout(600);
    const g = await page.evaluate(() => {
      const sb = document.querySelector('.sl-cv-stage').getBoundingClientRect();
      const pn = document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-panel.open').getBoundingClientRect();
      const ns = [...document.querySelectorAll('.sl-bd-node')].map((n) => ({ id: n.dataset.id, b: n.getBoundingClientRect() }));
      return { nodes: ns.length, panel: { left: pn.left, top: pn.top, width: pn.width }, under: ns.filter(({ b }) => b.right > pn.left).map((x) => x.id), out: ns.filter(({ b }) => b.left < sb.left - 1 || b.top < sb.top - 1).map((x) => x.id), fit: window.__slBoard.view().fit, pct: parseInt(document.querySelector('.sl-cv-bar .zoom .pct')?.textContent || '0', 10) };
    });
    if (!g.nodes || g.under.length || g.out.length || !g.fit || g.pct < 18 || Math.abs(g.panel.width - 360) > 1 || Math.abs(g.panel.top - 58) > 1) throw new Error(`Fit with the panel open: ${JSON.stringify(g)}`);
    await shut();
  });

  /* ---- what a request says back, each inside its card (the second half) ---- */
  // Each of these steps has a page of its own (/line-m …: the same page at each address, so each has its own comments)
  const cardOf = async (pick = (c) => c.open) => (await panel()).cards.find(pick) || null;
  const filled = (c) => c.buttons.filter((b) => b.filled).map((b) => b.words);
  const words = (c) => c.buttons.map((b) => b.words);
  const ask = () => page.evaluate(() => window.__slNext.ask());
  const send = async (text) => { const ta = $('.nx-ask textarea'); await ta.fill(text); await ta.press('Enter'); };
  const toasts = () => $('.toastwrap .toast').evaluateAll((els) => els.map((el) => el.textContent.trim()));
  const nowhere = () => page.evaluate(() => { document.getElementById('stardust-host').shadowRoot.activeElement?.blur(); document.activeElement?.blur?.(); });
  const cursor = () => page.evaluate(() => !!document.getElementById('stardust-host').shadowRoot.activeElement?.closest('.nx-ask'));
  const entries = (tid) => page.evaluate((id) => (window.__stardustLive.state.threads.find((t) => t.id === id)?.entries || []).map((e) => ({ author: e.author, text: e.text, kind: e.kind || '', change: !!e.proposal })), tid);
  const openId = () => page.evaluate(() => window.__stardustLive.state.open);
  const reload = async () => { await page.reload(); await tags(page); };
  const line = async (path) => {
    await open(page, `${API}${path}`);
    await $('.nx-bar').waitFor({ timeout: T(15) });
    const p = await panel();
    if (p.open || p.cards.length) throw new Error(`${path} does not start with the panel closed and no card: ${JSON.stringify({ open: p.open, cards: p.cards.length })}`);
  };
  // the rule of every card on screen: at most one filled button
  const oneFilled = async (what) => {
    const many = (await panel()).cards.filter((c) => filled(c).length > 1);
    if (many.length) throw new Error(`${what}: more than one filled button in a card: ${JSON.stringify(many.map((c) => ({ tag: c.tag, filled: filled(c) })))}`);
  };
  // twins: the open card's part wears the card's own tag
  const twins = async (what) => {
    const c = await cardOf();
    const m = (await marks()).filter((x) => !x.quiet);
    if (!c || m.length !== 1 || m[0].tag !== c.tag) throw new Error(`${what}: the part's tag and the card's differ: ${JSON.stringify({ marks: m.map((x) => x.tag), card: c?.tag })}`);
    return c;
  };

  await step('a question in its card: answered by its key; Skip makes nothing', async () => {
    await line('/line-m');
    const QUESTION = { ask: { key: 'which-way', says: 'Stand out in which way?', options: [{ id: 'o1', title: 'Bolder words', sub: 'The size stays' }, { id: 'o2', title: 'A pale band behind it', sub: 'Edge to edge' }, { id: 'o3', title: 'A <b>frame</b>' }] } };
    await page.route(`${API}/api/ask/route`, (r) => { const b = r.request().postDataJSON(); if (b.where !== 'comment') return r.continue(); return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(b.answer ? { act: { output: 'element', text: b.text } } : QUESTION) }); });
    const routed = calls('ask/route');
    try {
      await choose(page.locator('.hero h1'));
      await send('Make it stand out');
      await page.waitForFunction(() => window.__slNext.panel().cards.some((c) => c.open && c.kind === 'question'), null, { timeout: T(15) }).catch(() => { throw new Error('the question did not come in the card of the part it is about'); });
      const p = await panel();
      const c = await twins('a question waiting');
      // inside the card: the request in its box, the sentence, the options with their keys (the likely one first), Skip and the filled Go on
      if (!p.open || p.cards.length !== 1 || c.own || !/Heading · waiting for you$/.test(c.tag) || c.question !== QUESTION.ask.says || c.requests.join('|') !== 'Make it stand out') throw new Error(`the question's card: ${JSON.stringify({ open: p.open, cards: p.cards.length, tag: c.tag, question: c.question, requests: c.requests })}`);
      if (c.options.map((o) => o.key).join('') !== '123' || c.options.map((o) => o.likely).join() !== 'true,false,false' || c.options[1].sub !== 'Edge to edge' || c.options[2].title !== 'A <b>frame</b>') throw new Error(`the question's options: ${JSON.stringify(c.options)}`);
      if (filled(c).join('|') !== 'Go on' || !words(c).includes('Skip') || words(c).some((w) => /^(Undo|Redo|Compare)$/.test(w))) throw new Error(`the question's buttons: ${JSON.stringify(c.buttons)}`);
      // (an option's words are text: markup in them is not drawn; today's question card is not drawn; the ask has the question's grey words)
      const drawn = await page.evaluate(() => { const r = document.getElementById('stardust-host').shadowRoot; return { markup: r.querySelectorAll('.nx-q-opt b b').length, old: r.querySelectorAll('.xq').length }; });
      if (drawn.markup || drawn.old || (await ask()).words !== 'Say it in your own words…') throw new Error(`with the question in its card: ${JSON.stringify({ ...drawn, ask: (await ask()).words })}`);
      // its key, with the cursor nowhere: the second option answers it, and the request goes on in the same card
      await nowhere();
      await page.keyboard.press('2');
      await page.waitForFunction(() => { const x = window.__slNext.panel().cards; return x.length === 1 && x[0].kind === 'change' && x[0].values.length > 0; }, null, { timeout: T(60) }).catch(() => { throw new Error('the key 2 did not answer the question with a change in its card'); });
      const sent = routed.seen.filter((b) => b.answer);
      const done = await cardOf();
      if (sent.length !== 1 || sent[0].answer.key !== 'which-way' || sent[0].answer.id !== 'o2' || done.requests.join('|') !== 'Make it stand out' || done.question) throw new Error(`the answer by its key: ${JSON.stringify({ sent: sent.map((b) => b.answer), requests: done.requests, question: done.question })}`);
      // Skip, on another part: the question goes, nothing is made, and the words are in the ask again with the cursor
      const n0 = await page.evaluate(() => window.__stardustLive.state.threads.filter((t) => !t.draft).length);
      await choose(page.locator('.second p'));
      await send('And this one');
      await page.waitForFunction(() => window.__slNext.panel().cards.some((x) => x.open && x.kind === 'question'), null, { timeout: T(15) }).catch(() => { throw new Error('the second question did not come'); });
      await oneFilled('two cards, one with a question');
      await $('.nx-card.open [data-nx="skip"]').click();
      await page.waitForFunction(() => !window.__slNext.panel().cards.some((x) => x.kind === 'question'), null, { timeout: T(5) }).catch(() => { throw new Error('Skip did not take the question away'); });
      const a = await ask();
      const n1 = await page.evaluate(() => window.__stardustLive.state.threads.filter((t) => !t.draft).length);
      if (a.at !== 'panel' || a.text !== 'And this one' || !(await cursor()) || n1 !== n0 || routed.seen.filter((b) => b.answer).length !== 1) throw new Error(`after Skip: ${JSON.stringify({ ask: { at: a.at, text: a.text }, cursor: await cursor(), comments: [n0, n1], answers: routed.seen.filter((b) => b.answer).length })}`);
      await $('.nx-ask textarea').fill('');
      await page.keyboard.press('Escape');
    } finally {
      routed.off();
      await page.unroute(`${API}/api/ask/route`);
    }
  });

  await step('a failure in its card: Change the words, Send again', async () => {
    // (on the page of the step before: the heading's card, with one change)
    await $('.nx-card.folded').first().click();
    const tid = await openId();
    const c0 = await cardOf();
    if (!c0 || c0.kind !== 'change' || !/Heading$/.test(c0.tag)) throw new Error(`the heading's card is not the open one: ${JSON.stringify(c0 && { kind: c0.kind, tag: c0.tag })}`);
    await page.route(`${API}/api/reply`, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ error: 'The model did not answer <b>now</b>' }) }));
    try {
      await send('A little larger');
      await page.waitForFunction(() => window.__slNext.panel().cards.some((c) => c.open && c.kind === 'failure'), null, { timeout: T(15) }).catch(() => { throw new Error('the request that did not go is not a failure in its card'); });
      const c = await twins('a failure');
      const text = await $('.nx-card.open .nx-fail').evaluate((el) => el.textContent.replace(/\s+/g, ' ').trim());
      if (!/Heading · did not go$/.test(c.tag) || c.need[0] !== 'The request did not go.' || !text.includes('The model did not answer <b>now</b>. Nothing is changed on the page.') || c.requests.at(-1) !== 'A little larger') throw new Error(`the failure: ${JSON.stringify({ tag: c.tag, need: c.need, text, requests: c.requests })}`);
      if (filled(c).join('|') !== 'Send again' || !words(c).includes('Change the words') || words(c).some((w) => /^(Undo|Redo|Compare)$/.test(w)) || (await toasts()).length) throw new Error(`the failure's buttons: ${JSON.stringify({ buttons: c.buttons, toasts: await toasts() })}`);
      // Change the words: they are in the ask, with the cursor; the failure stays
      await $('.nx-card.open [data-nx="words"]').click();
      const a = await ask();
      if (a.text !== 'A little larger' || !(await cursor()) || (await cardOf()).kind !== 'failure') throw new Error(`Change the words: ${JSON.stringify({ text: a.text, cursor: await cursor(), kind: (await cardOf()).kind })}`);
      await $('.nx-ask textarea').fill('');
    } finally {
      await page.unroute(`${API}/api/reply`);
    }
    // Send again: the request goes, and is said once in the card
    await $('.nx-card.open [data-nx="again"]').click();
    await page.waitForFunction((id) => { const s = window.__stardustLive.state; const t = s.threads.find((x) => x.id === id); return !s.working[id] && t.entries.at(-1).author === 'stardust' && window.__slNext.panel().cards.some((c) => c.open && c.kind === 'change'); }, tid, { timeout: T(60) }).catch(() => { throw new Error('Send again did not send the request'); });
    const c = await cardOf();
    if (c.requests.filter((r) => r === 'A little larger').length !== 1 || c.need.length) throw new Error(`after Send again: ${JSON.stringify({ requests: c.requests, need: c.need })}`);
    await oneFilled('after Send again');
  });

  await step('a second request typed while the first works waits, and is sent in order; the panel moves only on a request or C', async () => {
    const tid = await openId();
    const was = (await entries(tid)).length;
    // (a request held back here may be gone by the time it is let on, when the step failed meanwhile: that late answer is caught,
    // so a failure here is one failed step and the run goes on; the route is taken off in the finally below)
    await page.route(`${API}/api/reply`, async (r) => { await new Promise((ok) => { setTimeout(ok, 1500); }); await r.continue().catch(() => {}); });
    const vals = calls('proposal/values');
    try {
      await send('First of two');
      await page.waitForFunction(() => window.__slNext.panel().cards.some((c) => c.open && c.kind === 'working'), null, { timeout: T(10) });
      // while it works the ask takes the next request: it waits over the ask, with a cross
      const a = await ask();
      if (a.words !== 'Type to queue the next request…' || a.at !== 'panel') throw new Error(`while the card works the ask says ${JSON.stringify({ words: a.words, at: a.at })}`);
      await send('Second of two');
      await send('Dropped');
      let p = await panel();
      let c = p.cards.find((x) => x.open);
      if (p.waiting.join('|') !== 'Second of two|Dropped' || c.waiting !== 2 || c.kind !== 'working' || c.requests.includes('Second of two') || (await ask()).text !== '') throw new Error(`two requests waiting: ${JSON.stringify({ waiting: p.waiting, card: c.waiting, kind: c.kind, requests: c.requests, ask: (await ask()).text })}`);
      if (!/^Waiting: 2/.test(await $('.nx-panel-wait').innerText())) throw new Error(`over the ask: "${await $('.nx-panel-wait').innerText()}"`);
      await $('.nx-panel-wait .nx-wait-x').nth(1).click();
      p = await panel();
      if (p.waiting.join('|') !== 'Second of two' || !/^Waiting: 1/.test(await $('.nx-panel-wait').innerText())) throw new Error(`one taken off the list: ${JSON.stringify(p.waiting)}`);
      // the panel closed while it works: the waiting request is sent when the work ends, and nothing opens the panel again
      await shut();
      await page.waitForFunction((id) => { const s = window.__stardustLive.state; const t = s.threads.find((x) => x.id === id); const mine = t.entries.filter((e) => e.author === 'designer').map((e) => e.text); return !s.working[id] && mine.at(-1) === 'Second of two' && t.entries.at(-1).author === 'stardust' && !window.__slNext.panel().cards[0].waiting; }, tid, { timeout: T(60) }).catch(async () => { throw new Error(`the waiting request was not sent when the work ended: ${JSON.stringify(await entries(tid))}`); });
      const sent = (await entries(tid)).slice(was).filter((e) => e.author === 'designer').map((e) => e.text);
      p = await panel();
      if (sent.join('|') !== 'First of two|Second of two' || p.open || p.waiting.length) throw new Error(`sent in order, the panel closed: ${JSON.stringify({ sent, open: p.open, waiting: p.waiting })}`);
      // (the lines of a change are kept once when measured, and once more at most when its request ends)
      await page.waitForTimeout(900);
      if (vals.seen.length > 4) throw new Error(`${vals.seen.length} posts of the value lines for two requests`);
    } finally {
      vals.off();
      await page.unroute(`${API}/api/reply`);
    }
    // after a reload the panel is as it was: closed, the part with its quiet number; C opens it
    await reload();
    await page.waitForFunction(() => window.__slNext.panel().cards.length === 1, null, { timeout: T(15) });
    const m = await marks();
    if ((await panel()).open || m.length !== 1 || !m[0].quiet) throw new Error(`after a reload with the panel closed: ${JSON.stringify({ open: (await panel()).open, marks: m })}`);
    await page.mouse.move(720, 40);
    await page.keyboard.press('c');
    await $('.nx-panel.open').waitFor({ timeout: T(5) });
  });

  await step('a finding in its card: there after a reload; Leave it, and it stays away', async () => {
    await line('/line-n');
    await choose(page.locator('.hero p'));
    await send('Hide it for now');
    await page.waitForFunction(() => window.__slNext.panel().cards.some((c) => c.open && c.kind === 'finding'), null, { timeout: T(60) }).catch(async () => { throw new Error(`a change the check refuses is not a finding in its card: ${JSON.stringify((await panel()).cards.map((c) => ({ kind: c.kind, note: c.note })))}`); });
    const shown = async (what) => {
      const c = await twins(what);
      if (!/ · 1 found$/.test(c.tag) || c.need[0] !== 'A check found something' || filled(c).join('|') !== 'Fix it' || !words(c).includes('Leave it') || !words(c).includes('Undo')) throw new Error(`${what}: ${JSON.stringify({ tag: c.tag, need: c.need, buttons: c.buttons })}`);
      const said = await $('.nx-card.open .nx-find .nx-need-t').innerText();
      if (!/showed before this change/.test(said)) throw new Error(`${what}: the finding says "${said}"`);
    };
    await shown('the finding');
    if (!(await panel()).open) throw new Error('the panel is not open after the request');
    // after a reload the panel is as it was and the finding is there
    await reload();
    await page.waitForFunction(() => window.__slNext.panel().cards.some((c) => c.open && c.kind === 'finding'), null, { timeout: T(15) }).catch(() => { throw new Error('after a reload the finding is not in its card'); });
    if (!(await panel()).open) throw new Error('after a reload the panel is closed');
    await shown('the finding after a reload');
    // Leave it: the change stays, the finding goes; after another reload it has not come back
    const tid = await openId();
    await $('.nx-card.open [data-nx="leave"]').click();
    await page.waitForFunction(() => window.__slNext.panel().cards.some((c) => c.open && c.kind === 'change'), null, { timeout: T(10) }).catch(() => { throw new Error('Leave it did not take the finding away'); });
    const hidden = () => page.locator('.hero p').evaluate((el) => getComputedStyle(el).display);
    if ((await hidden()) !== 'none' || (await entries(tid)).at(-1).kind !== 'left') throw new Error(`after Leave it: the paragraph's display is ${await hidden()}, the last entry ${JSON.stringify((await entries(tid)).at(-1))}`);
    await reload();
    await page.waitForFunction(() => window.__slNext.panel().cards.length === 1, null, { timeout: T(15) });
    await page.waitForTimeout(400);
    const c = await cardOf();
    if (!c || c.kind !== 'change' || c.need.length || / found$/.test(c.tag) || (await hidden()) !== 'none') throw new Error(`after Leave it and a reload: ${JSON.stringify(c && { kind: c.kind, need: c.need, tag: c.tag })}, display ${await hidden()}`);
  });

  await step('more: Delete asks in the card; Done with this; the list by day and Bring back', async () => {
    // (on the page of the step before: the paragraph's card, its change on the page)
    const hidden = () => page.locator('.hero p').evaluate((el) => getComputedStyle(el).display);
    const tid = await openId();
    await $('.nx-card.open [data-nx="more"]').click();
    let c = await cardOf();
    if (c.menu.join('|') !== 'Done with this|Delete') throw new Error(`behind "more": ${JSON.stringify(c.menu)}`);
    // Delete asks first, in the card; Cancel leaves everything
    await $('.nx-card.open .nx-menu [data-nx="delete"]').click();
    c = await cardOf();
    if (c.confirm !== 'Delete these requests and their changes?' || !words(c).includes('Cancel') || !words(c).includes('Delete') || filled(c).length || c.menu.length) throw new Error(`Delete's question: ${JSON.stringify({ confirm: c.confirm, buttons: c.buttons, menu: c.menu })}`);
    await $('.nx-card.open [data-nx="cancel"]').click();
    c = await cardOf();
    if (c.confirm || (await panel()).cards.length !== 1 || (await hidden()) !== 'none') throw new Error(`after Cancel: ${JSON.stringify({ confirm: c.confirm, cards: (await panel()).cards.length })}`);
    // Done with this while the card shows its part as it was: the comparison ends first, the card leaves the list, its change stays
    // on the page, its part wears no number
    await $('.nx-card.open [data-nx="compare"]').click();
    await page.waitForFunction(() => window.__slNext.panel().cards.some((x) => x.open && /as it was$/.test(x.tag)), null, { timeout: T(5) });
    if ((await hidden()) === 'none') throw new Error('Compare did not show the paragraph as it was');
    await $('.nx-card.open [data-nx="more"]').click();
    await $('.nx-card.open .nx-menu [data-nx="done"]').click();
    await page.waitForFunction(() => window.__slNext.panel().cards.length === 0, null, { timeout: T(10) }).catch(() => { throw new Error('Done with this did not take the card out of the list'); });
    const after = await page.evaluate((id) => { const s = window.__stardustLive.state; return { cmp: s.cmp || null, resolved: !!s.threads.find((t) => t.id === id)?.resolved, open: s.open }; }, tid);
    if (after.cmp || !after.resolved || after.open || (await hidden()) !== 'none' || (await marks()).length || !(await panel()).open) throw new Error(`after Done with this: ${JSON.stringify({ ...after, display: await hidden(), marks: await marks(), panel: (await panel()).open })}`);
    // the list by day keeps it, with Bring back
    await $('.nx-panel .nx-panel-day').click();
    let p = await panel();
    if (!p.day || p.days[0]?.day !== 'Today' || p.days.length !== 2 || p.days[1].id !== tid || !p.days[1].done || !/1 request · \d/.test(p.days[1].count) || !p.days[1].line) throw new Error(`the list by day: ${JSON.stringify(p.days)}`);
    await $('.nx-day-row [data-nx="back"]').click();
    await page.waitForFunction(() => window.__slNext.panel().cards.length === 1, null, { timeout: T(10) }).catch(() => { throw new Error('Bring back did not bring the card back'); });
    p = await panel();
    if (p.days[1].done || !p.day) throw new Error(`after Bring back: ${JSON.stringify(p.days)}`);
    // a row of the list opens its card, and the list by day gives way to the cards
    await $('.nx-day-row').first().click();
    await page.waitForFunction(() => { const q = window.__slNext.panel(); return !q.day && q.cards.some((x) => x.open); }, null, { timeout: T(5) }).catch(() => { throw new Error('a row of the list by day did not open its card'); });
    // Delete, said yes to: the card and its change are gone
    await $('.nx-card.open [data-nx="more"]').click();
    await $('.nx-card.open .nx-menu [data-nx="delete"]').click();
    await $('.nx-card.open [data-nx="yes"]').click();
    await page.waitForFunction(() => window.__slNext.panel().cards.length === 0 && window.__stardustLive.state.threads.length === 0, null, { timeout: T(10) }).catch(() => { throw new Error('Delete did not remove the card'); });
    if ((await hidden()) === 'none' || (await toasts()).length) throw new Error(`after Delete: the paragraph's display is ${await hidden()}, toasts ${JSON.stringify(await toasts())}`);
  });

  await step('the menu behind the title; the taste question waits for the panel, at the end of the list', async () => {
    // (on the page of the step before: the panel open, no card)
    const p0 = await panel();
    if (!p0.open || p0.cards.length) throw new Error(`before: ${JSON.stringify({ open: p0.open, cards: p0.cards.length })}`);
    await $('.nx-panel .nx-panel-title').click();
    let p = await panel();
    if (!p.menu || p.menu[0] !== 'This page' || p.menu[1] !== p.title || p.menu.at(-1) !== 'Changes stay with their page until they are saved.') throw new Error(`behind the title: ${JSON.stringify(p.menu)}`);
    await page.mouse.move(720, 40);
    await nowhere();
    await page.keyboard.press('Escape');
    p = await panel();
    if (p.menu || !p.open) throw new Error(`Escape with the menu open: ${JSON.stringify({ menu: p.menu, open: p.open })}`);
    // a request, so that the list has a card of the page's own
    const tid = await page.evaluate(() => window.__slAsk(document.querySelector('.hero h1'), 'Make it bolder').then((t) => t.id));
    await page.waitForFunction((id) => !window.__stardustLive.state.working[id], tid, { timeout: T(60) });
    await shut();
    // the taste question (the server's, stood in for): asked while the panel is closed, it does not open the panel and no ask
    // takes its words
    const answers = [];
    await page.route(`${API}/api/memory/taste`, (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify({ questions: [{ key: 'smoke-card', says: 'Which of these is more yours?', options: [{ id: 'calm', title: 'Calm', sub: 'Few colours' }, { id: 'neither', title: 'Neither' }] }] }) }));
    await page.route(`${API}/api/memory/taste/answer`, (r) => { answers.push(r.request().postDataJSON()); return r.fulfill({ contentType: 'application/json', body: '{}' }); });
    try {
      await page.evaluate(() => { for (const k of Object.keys(sessionStorage)) if (k.startsWith('sl:tq:')) sessionStorage.removeItem(k); window.__slMemory.ask(); });
      await page.waitForTimeout(3300);
      p = await panel();
      if (p.open || p.cards.some((c) => c.kind === 'question') || /own words/.test((await ask()).words)) throw new Error(`the taste question with the panel closed: ${JSON.stringify({ open: p.open, kinds: p.cards.map((c) => c.kind), ask: (await ask()).words })}`);
      // the panel opened by C: the question is the last card, tagged "Your taste", with no number, folded
      await page.mouse.move(720, 40);
      await nowhere();
      await page.keyboard.press('c');
      await page.waitForFunction(() => window.__slNext.panel().cards.some((c) => c.kind === 'question'), null, { timeout: T(5) }).catch(() => { throw new Error('the taste question is not in the list once the panel is open'); });
      p = await panel();
      const q = p.cards.at(-1);
      if (p.cards.length !== 2 || q.own !== 'taste' || q.kind !== 'question' || q.n || q.open || q.tag !== 'Your taste' || q.line !== 'Which of these is more yours?' || (await marks()).some((m) => m.id === 'taste')) throw new Error(`the taste question's card: ${JSON.stringify({ cards: p.cards.length, own: q.own, kind: q.kind, n: q.n, open: q.open, tag: q.tag, line: q.line })}`);
      await $('.nx-card.folded[data-kind="question"]').click();
      const c = await cardOf();
      if (c.tag !== 'Your taste · waiting for you' || c.options.length !== 2 || filled(c).join('|') !== 'Go on' || /own words/.test((await ask()).words)) throw new Error(`the taste question, open: ${JSON.stringify({ tag: c.tag, options: c.options, buttons: c.buttons, ask: (await ask()).words })}`);
      await oneFilled('the taste question open');
      // answered in its card: kept by the server, and the card is gone
      await $('.nx-card.open .nx-q-opt').last().click();
      await page.waitForFunction(() => !window.__slNext.panel().cards.some((x) => x.own), null, { timeout: T(5) }).catch(() => { throw new Error('the taste question stayed after its answer'); });
      if (answers.length !== 1 || answers[0].key !== 'smoke-card' || answers[0].pick !== 'neither') throw new Error(`the taste answer sent: ${JSON.stringify(answers)}`);
    } finally {
      await page.unroute(`${API}/api/memory/taste`);
      await page.unroute(`${API}/api/memory/taste/answer`);
    }
  });

  await step('what an add-on says is said in the card; a card on the toolbar takes the ask away; words typed at a part go to its card', async () => {
    await line('/line-o');
    // an add-on registered here keeps the kit
    await page.evaluate(() => { window.Stardust.use({ name: 'smoke-say', setup: (kit) => { window.__sayKit = kit; return {}; } }); });
    const tid = await page.evaluate(() => window.__slAsk(document.querySelector('.hero h1'), 'Make it bolder').then((t) => t.id));
    await page.waitForFunction((id) => !window.__stardustLive.state.working[id] && window.__slNext.panel().cards.some((c) => c.open && c.kind === 'change'), tid, { timeout: T(60) });
    const say = (o, ms) => page.evaluate(([id, what, t]) => { window.__sayKit.say(id, what, t); }, [tid, o, ms ?? null]);
    // a line of work: the card's live line, a spinner in the tag and in its twin
    await say({ work: 'Opening in the other tool…' }, 60000);
    let c = await twins('a line of work');
    if (c.live.join('|') !== 'Opening in the other tool…' || !(await $('.nx-card.open .nx-twin .nx-spin').count()) || (await toasts()).length) throw new Error(`a line of work: ${JSON.stringify({ live: c.live, spinner: await $('.nx-card.open .nx-twin .nx-spin').count(), toasts: await toasts() })}`);
    // a result: what was done, its lines, a sentence (markup in it is text); the live line ends
    await say({ did: 'Opened there', lines: ['Layers\u00a03 → 5'], note: 'Edits there show <i>here</i>.' });
    c = await cardOf();
    if (c.live.length || c.told.join('|') !== 'Opened there|Layers 3 → 5|Edits there show <i>here</i>.' || (await $('.nx-told i').count())) throw new Error(`a result: ${JSON.stringify({ live: c.live, told: c.told })}`);
    // one small line: the card's grey line
    await say('One small line');
    c = await cardOf();
    if (c.grey !== 'One small line' || c.greys !== 1) throw new Error(`one small line: ${JSON.stringify({ grey: c.grey, greys: c.greys })}`);
    // a failure with a way to try again: one filled button, which calls it
    await page.evaluate((id) => { window.__sayKit.say(id, { failed: { what: 'The other tool did not open.', why: 'It is not running', again: () => { window.__again = (window.__again || 0) + 1; } } }); }, tid);
    c = await twins('an add-on\'s failure');
    if (c.kind !== 'failure' || c.need[0] !== 'The other tool did not open.' || filled(c).join('|') !== 'Try again' || words(c).includes('Change the words')) throw new Error(`an add-on's failure: ${JSON.stringify({ kind: c.kind, need: c.need, buttons: c.buttons })}`);
    await $('.nx-card.open [data-nx="again"]').click();
    await page.waitForFunction(() => window.__again === 1 && window.__slNext.panel().cards.some((x) => x.open && x.kind === 'change'), null, { timeout: T(5) }).catch(() => { throw new Error('Try again did not call the add-on\'s way to try again'); });
    if ((await toasts()).length) throw new Error(`toasts while the card was told: ${JSON.stringify(await toasts())}`);
    // a comment that is not on this page: today's toast
    await page.evaluate(() => { window.__sayKit.say('t_nowhere', { note: 'Said to no card' }, 4000); });
    if ((await toasts()).join('|') !== 'Said to no card') throw new Error(`said to no card: ${JSON.stringify(await toasts())}`);
    // a card that comes to the toolbar (a start card): with the panel open and no card open the ask gives way, and comes back
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !window.__stardustLive.state.open && window.__slNext.ask().at === 'panel', null, { timeout: T(5) });
    await page.evaluate(() => { window.__sayKit.startCard('<p>A card on the toolbar</p>'); });
    await page.waitForFunction(() => window.__slNext.ask().n === 0, null, { timeout: T(5) }).catch(async () => { throw new Error(`with a start card on the toolbar and the panel open the ask is still there: ${JSON.stringify(await ask())}`); });
    await page.evaluate(() => { window.__sayKit.startCard(''); });
    await page.waitForFunction(() => window.__slNext.ask().at === 'panel', null, { timeout: T(5) }).catch(() => { throw new Error('the ask did not come back when the start card went'); });
    // words typed at a part that has a card, then the Comments button with the mouse: they are in the ask of that part's card
    await shut();
    await choose(page.locator('.hero h1'));
    await $('.nx-ask[data-at="part"] .nx-report').waitFor({ timeout: T(5) });
    await $('.nx-ask textarea').fill('Typed at the part');
    await $('.nx-bar [data-n="changes"]').click();
    await $('.nx-panel.open').waitFor({ timeout: T(5) });
    await page.waitForFunction(() => window.__slNext.ask().at === 'panel', null, { timeout: T(5) });
    const a = await ask();
    const o = await page.evaluate(() => window.__stardustLive.state.open);
    if (a.text !== 'Typed at the part' || o !== tid) throw new Error(`words typed at a part that has a card, the panel opened with the mouse: ${JSON.stringify({ ask: a.text, open: o === tid })}`);
    await $('.nx-ask textarea').fill('');
  });

  await step('a tool that is not here answers in a card of the page; a request with no answer says so; a switch the server does not keep', async () => {
    await line('/line-q');
    // a request with no part that names a tool Stardust does not have (act or ask's answer, stood in for): the answer is in a card
    // of the overlay's own, tagged with the page's name, and the panel opens since a request was sent
    await page.route(`${API}/api/ask/route`, (r) => { const b = r.request().postDataJSON(); if (b.where !== 'page') return r.continue(); return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ act: { output: 'tool', tool: 'sketchpad', name: 'Sketchpad', text: b.text } }) }); });
    try {
      await page.mouse.move(720, 40);
      await send('Open the page in Sketchpad');
      await page.waitForFunction(() => window.__slNext.panel().cards.some((c) => c.own === 'page' && c.open), null, { timeout: T(10) }).catch(() => { throw new Error('what the tool said is not in a card of the page'); });
      const p = await panel();
      const c = p.cards[0];
      if (!p.open || p.cards.length !== 1 || c.n || c.tag !== p.title || c.requests.join('|') !== 'Open the page in Sketchpad' || c.told.join('|') !== 'Sketchpad is not part of this Stardust.' || filled(c).length || (await toasts()).length || (await marks()).length) throw new Error(`the page's card: ${JSON.stringify({ open: p.open, cards: p.cards.length, n: c.n, tag: c.tag, title: p.title, requests: c.requests, told: c.told, toasts: await toasts(), marks: await marks() })}`);
      // its cross takes it away
      await $('.nx-card.open [data-nx="drop"]').click();
      await page.waitForFunction(() => window.__slNext.panel().cards.length === 0, null, { timeout: T(5) }).catch(() => { throw new Error('the cross did not close the page\'s card'); });
    } finally {
      await page.unroute(`${API}/api/ask/route`);
    }
    // a request whose answer never comes (the stream ends with nothing): the card says so, and Send again sends it
    await page.route(`${API}/api/reply`, (r) => r.fulfill({ status: 200, contentType: 'text/event-stream', body: '' }));
    let tid = null;
    try {
      await choose(page.locator('.hero h1'));
      await send('Make it bolder');
      await page.waitForFunction(() => window.__slNext.panel().cards.some((c) => c.open && c.kind === 'failure'), null, { timeout: T(15) }).catch(() => { throw new Error('a request with no answer is not said in its card'); });
      tid = await openId();
      const c = await twins('no answer');
      if (c.need[0] !== 'No answer came.' || filled(c).join('|') !== 'Send again' || !/did not go$/.test(c.tag) || c.requests.join('|') !== 'Make it bolder') throw new Error(`no answer: ${JSON.stringify({ need: c.need, buttons: c.buttons, tag: c.tag, requests: c.requests })}`);
    } finally {
      await page.unroute(`${API}/api/reply`);
    }
    await $('.nx-card.open [data-nx="again"]').click();
    await page.waitForFunction((id) => { const s = window.__stardustLive.state; return !s.working[id] && window.__slNext.panel().cards.some((c) => c.open && c.kind === 'change' && c.values.length > 0); }, tid, { timeout: T(60) }).catch(() => { throw new Error('Send again did not send the request that had no answer'); });
    let c = await cardOf();
    if (c.requests.join('|') !== 'Make it bolder') throw new Error(`after Send again the card's requests are ${JSON.stringify(c.requests)}`);
    // Undo while the server does not keep the switch: the page follows, and the card says "Not kept: …" in one small line
    await page.route(`${API}/api/show`, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ error: 'The server said <no>' }) }));
    try {
      await $('.nx-card.open [data-nx="undo"]').click();
      await page.waitForFunction(() => window.__slNext.panel().cards.some((x) => x.open && /^Not kept: /.test(x.grey)), null, { timeout: T(10) }).catch(async () => { throw new Error(`a switch the server did not keep is not said in the card: ${JSON.stringify((await cardOf())?.grey)}`); });
      c = await cardOf();
      if (c.grey !== 'Not kept: The server said <no>' || c.greys !== 1 || (await toasts()).some((w) => /server said/.test(w))) throw new Error(`not kept: ${JSON.stringify({ grey: c.grey, greys: c.greys, toasts: await toasts() })}`);
    } finally {
      await page.unroute(`${API}/api/show`);
    }
  });

  await step('no marks on a node', async () => {
    // (part of run.mjs's step on a block's board; decision 24) a comment on a part inside a frame of a board: its card is in the
    // panel, and no tag and no number lies over a frame
    await page.goto(`${API}/blocks?sl-component=teaser`);
    await tags(page);
    await page.locator('.sl-cv-nav').waitFor({ timeout: T(15) });
    await page.evaluate(() => window.__slTour?.end());
    await page.waitForSelector('.sl-bd-node [data-block-name="teaser"] h2', { timeout: T(15) });
    await page.waitForTimeout(600);
    // (the request's answer is stood in for by one that does not go: the comment keeps its request, so its card has a number)
    await page.route(`${API}/api/reply`, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ error: 'Not now.' }) }));
    let tid = null;
    try {
      tid = await page.evaluate(() => window.__slAsk(document.querySelector('.sl-bd-node [data-block-name="teaser"] h2'), 'Bolder').then((t) => t.id));
      await page.waitForFunction((id) => !window.__stardustLive.state.working[id] && window.__slNext.panel().cards.some((c) => c.id === id && c.kind === 'failure'), tid, { timeout: T(30) }).catch(async () => { throw new Error(`the comment on a part of a frame has no card: ${JSON.stringify((await panel()).cards.map((c) => ({ id: c.id, kind: c.kind })))}`); });
    } finally {
      await page.unroute(`${API}/api/reply`);
    }
    const over = () => page.evaluate(() => {
      const r = document.getElementById('stardust-host').shadowRoot;
      const nodes = [...document.querySelectorAll('.sl-bd-node')].map((n) => n.getBoundingClientRect());
      const hit = (el) => { const b = el.getBoundingClientRect(); return b.width > 0 && b.height > 0 && getComputedStyle(el).display !== 'none' && nodes.some((n) => b.right > n.left && b.left < n.right && b.bottom > n.top && b.top < n.bottom); };
      return { nodes: nodes.length, marks: [...r.querySelectorAll('.nx-mark, .nx-pin, .nx-edge:not([hidden])')].filter(hit).map((el) => el.className), seen: window.__slNext.marks().filter((m) => m.seen || m.edge).length };
    });
    const p = await panel();
    const c = p.cards.find((x) => x.id === tid);
    let g = await over();
    if (!p.open || !c.open || !c.n || !g.nodes || g.marks.length || g.seen) throw new Error(`a card open on a part of a frame: ${JSON.stringify({ panel: p.open, card: c.open, n: c.n, ...g })}`);
    // folded too: no quiet number over the frame
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !window.__stardustLive.state.open, null, { timeout: T(5) });
    g = await over();
    if (g.marks.length || g.seen) throw new Error(`a folded card on a part of a frame: ${JSON.stringify(g)}`);
    // (the comment is deleted, so the board is left as it was found)
    await $('.nx-card.folded').last().click();
    await $('.nx-card.open [data-nx="more"]').click();
    await $('.nx-card.open .nx-menu [data-nx="delete"]').click();
    await $('.nx-card.open [data-nx="yes"]').click();
    await page.waitForFunction((id) => !window.__stardustLive.state.threads.some((t) => t.id === id), tid, { timeout: T(10) }).catch(() => { throw new Error('the comment on the board was not deleted'); });
    await shut();
  });

  await step("with the switch off, what a request says is today's toast, word for word", async () => {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    try {
      await before(ctx, { __SL_API: API });
      const p = await ctx.newPage();
      watch(p, API, problems);
      const $p = (q) => p.locator(`#stardust-host ${q}`);
      await open(p, `${API}/line-p`);
      await $p('.bar').waitFor({ timeout: T(15) });
      const off = await p.evaluate(() => ({ ui: window.__stardustLive.ui, next: typeof window.__slNext, panel: document.getElementById('stardust-host').shadowRoot.querySelectorAll('.nx-panel, .nx-card').length }));
      if (off.ui !== 'now' || off.next !== 'undefined' || off.panel) throw new Error(`the switch is not off: ${JSON.stringify(off)}`);
      await p.evaluate(() => { window.Stardust.use({ name: 'smoke-say', setup: (kit) => { window.__sayKit = kit; return {}; } }); });
      const tid = await p.evaluate(() => window.__slAsk(document.querySelector('.hero h1'), 'Make it bolder').then((t) => t.id));
      await p.waitForFunction((id) => !window.__stardustLive.state.working[id], tid, { timeout: T(60) });
      const pid = await p.evaluate((id) => window.__stardustLive.state.threads.find((t) => t.id === id).entries.find((e) => e.proposal).proposal.id, tid);
      // the last toast, once it shows these words
      const toast = async (want, what) => {
        await p.waitForFunction((w) => [...document.getElementById('stardust-host').shadowRoot.querySelectorAll('.toastwrap .toast')].at(-1)?.textContent.trim() === w, want, { timeout: T(8) })
          .catch(async () => { throw new Error(`${what}: the toast says ${JSON.stringify(await $p('.toastwrap .toast').evaluateAll((els) => els.map((el) => el.textContent.trim())))}, not "${want}"`); });
      };
      // the kit's say, each shape: the words as a toast
      const say = (o, ms) => p.evaluate(([id, what, t]) => { window.__sayKit.say(id, what, t); }, [tid, o, ms ?? null]);
      await say({ work: 'Opening in the other tool…' }, 60000);
      await toast('Opening in the other tool…', 'a line of work');
      await say({ did: 'Opened there', note: 'Edits there show here.' });
      await toast('Edits there show here.', 'a result');
      await say({ failed: 'It did not go' });
      await toast('It did not go', 'a failure in words');
      await say({ failed: { what: 'The other tool did not open.', why: 'It is not running.', now: 'Nothing is changed on the page.' } });
      await toast('The other tool did not open. It is not running. Nothing is changed on the page.', 'a failure in parts');
      await say({ note: 'The server said no', lead: 'Not kept' });
      await toast('The server said no', 'a small line with its lead');
      await say({ held: 'Words the comment holds' });
      await toast('Words the comment holds', 'words the comment holds');
      // the reply's own error (44), the switch that is not kept (49), a comment that cannot be saved (43): the server's words
      await p.route(`${API}/api/reply`, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ error: 'The model did not answer' }) }));
      await p.evaluate((id) => window.__slReply(id, 'Again').then(() => true), tid);
      await toast('The model did not answer', "the reply's error");
      await p.unroute(`${API}/api/reply`);
      await p.route(`${API}/api/show`, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ error: 'Not kept by the server' }) }));
      await p.evaluate((id) => window.__sayKit.setShown({ [id]: false }), pid);
      await toast('Not kept by the server', 'a switch the server did not keep');
      await p.unroute(`${API}/api/show`);
      await p.route(`${API}/api/threads`, (r) => (r.request().method() === 'POST' ? r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ error: 'The comment could not be kept.' }) }) : r.continue()));
      await p.evaluate(() => { window.__slAsk(document.querySelector('.second h2'), 'Larger').catch(() => {}); });
      await toast('The comment could not be kept.', 'a comment that cannot be saved');
      await p.unroute(`${API}/api/threads`);
    } finally {
      await ctx.close();
    }
  });
  /* ---- what a review found (each of these steps failed before its fix) ---- */
  // A question is asked for a comment's first request, so its comment is still a draft with nothing in it: the card is kept all the
  // same while its question waits, and the words of a question that gives way go back to an ask
  await step('a question that waits is kept with its request: Escape, the panel closed, another part, a second question, a comment that is gone', async () => {
    await line('/line-r');
    let asked = 0;
    let taste = 0;
    await page.route(`${API}/api/ask/route`, (r) => {
      const b = r.request().postDataJSON();
      if (b.where !== 'comment') return r.continue();
      if (b.answer) return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ act: { output: 'element', text: b.text } }) });
      asked += 1;
      return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ask: { key: `kept-${asked}`, says: `Question ${asked}?`, options: [{ id: 'o1', title: 'One' }, { id: 'o2', title: 'Two' }] } }) });
    });
    await page.route(`${API}/api/memory/taste`, (r) => { taste += 1; return r.fulfill({ contentType: 'application/json', body: JSON.stringify({ questions: [] }) }); });
    // the first question waits in the one card of the list, open or folded, and its comment is there
    const waits = async (what, open) => {
      const p = await panel();
      const c = p.cards.find((x) => x.kind === 'question');
      const drafts = await page.evaluate(() => window.__stardustLive.state.threads.filter((t) => t.draft).length);
      if (p.cards.length !== 1 || !c || c.open !== open || (open ? c.question : c.line) !== 'Question 1?' || drafts !== 1) throw new Error(`${what}: ${JSON.stringify({ cards: p.cards.map((x) => ({ kind: x.kind, open: x.open, question: x.question, line: x.line })), drafts })}`);
      return c;
    };
    const byC = async () => {
      await page.mouse.move(720, 40);
      await nowhere();
      await page.keyboard.press('c');
      await $('.nx-panel.open').waitFor({ timeout: T(5) });
    };
    try {
      await choose(page.locator('.hero h1'));
      await send('Keep these words');
      await page.waitForFunction(() => window.__slNext.panel().cards.some((c) => c.open && c.kind === 'question'), null, { timeout: T(15) }).catch(() => { throw new Error('the question did not come in the card of its part'); });
      // Escape folds the card: the question waits in it, with the request
      await page.keyboard.press('Escape');
      await page.waitForTimeout(300);
      await waits('after Escape', false);
      await $('.nx-card.folded').click();
      let c = await waits('the card opened again', true);
      if (c.requests.join('|') !== 'Keep these words' || filled(c).join('|') !== 'Go on') throw new Error(`the card opened again: ${JSON.stringify({ requests: c.requests, buttons: c.buttons })}`);
      // the panel closed by its cross, and opened by C
      await shut();
      await waits('with the panel closed', false);
      await byC();
      await waits('the panel opened again', false);
      // another part chosen: the first card stays. A request sent there is answered with a question too: the first question gives
      // way, and the words of its request are in the ask of its card
      await choose(page.locator('.second p'));
      await waits('another part chosen', false);
      await send('A second request');
      await page.waitForFunction(() => window.__slNext.panel().cards.some((x) => x.open && x.question === 'Question 2?'), null, { timeout: T(15) }).catch(() => { throw new Error('the second question did not come'); });
      let p = await panel();
      const first = p.cards.find((x) => !x.open);
      if (p.cards.length !== 2 || !first || first.kind === 'question') throw new Error(`a second question: ${JSON.stringify(p.cards.map((x) => ({ kind: x.kind, open: x.open, question: x.question })))}`);
      await $('.nx-card.folded').click();
      await page.waitForFunction(() => { const a = window.__slNext.ask(); return a.at === 'panel' && a.text === 'Keep these words'; }, null, { timeout: T(5) }).catch(async () => { throw new Error(`the first request's words are not in the ask of its card: ${JSON.stringify({ at: (await ask()).at, text: (await ask()).text })}`); });
      // the second question still waits in its card, and its key answers it
      p = await panel();
      if (p.cards.length !== 2 || p.cards.filter((x) => x.kind === 'question').length !== 1) throw new Error(`with the first card open: ${JSON.stringify(p.cards.map((x) => ({ kind: x.kind, open: x.open })))}`);
      await $('.nx-card.folded').click();
      await nowhere();
      await page.keyboard.press('1');
      await page.waitForFunction(() => window.__slNext.panel().cards.some((x) => x.open && x.kind === 'change'), null, { timeout: T(60) }).catch(() => { throw new Error('the key 1 did not answer the second question'); });
      // a comment that goes from under its question (taken out of the list here): at the next draw the question is closed, the
      // words are in the ask with no card (the panel's foot), and nothing holds the taste question back
      await choose(page.locator('.second h2'));
      await send('Third words');
      await page.waitForFunction(() => window.__slNext.panel().cards.some((x) => x.open && x.question === 'Question 3?'), null, { timeout: T(15) }).catch(() => { throw new Error('the third question did not come'); });
      await page.evaluate(() => { const s = window.__stardustLive.state; s.threads = s.threads.filter((t) => t.id !== s.open); });
      await page.keyboard.press('Escape');
      await page.waitForFunction(() => { const a = window.__slNext.ask(); return !window.__slNext.panel().cards.some((x) => x.open || x.kind === 'question') && a.text === 'Third words' && a.words === 'Ask for a change to this page…'; }, null, { timeout: T(5) }).catch(async () => { throw new Error(`a question whose comment is gone: ${JSON.stringify({ cards: (await panel()).cards.map((x) => `${x.kind}${x.open ? ' (open)' : ''}`), ask: { text: (await ask()).text, words: (await ask()).words } })}`); });
      const t0 = taste;
      await page.evaluate(() => { for (const k of Object.keys(sessionStorage)) if (k.startsWith('sl:tq:')) sessionStorage.removeItem(k); window.__slMemory.ask(); });
      await page.waitForTimeout(3300);
      if (taste === t0) throw new Error('with no question left, the taste question is still held back');
      await $('.nx-ask textarea').fill('');
      await shut();
    } finally {
      await page.unroute(`${API}/api/ask/route`);
      await page.unroute(`${API}/api/memory/taste`);
    }
  });
  // the ask at a part whose card works sends nothing meanwhile: the request waits, as one typed in the panel does
  await step('a request sent from the ask at a part while that part\'s card works waits, and is sent when the work ends', async () => {
    await line('/line-s');
    const heading = page.locator('.hero h1');
    await choose(heading);
    await send('One');
    await idle('the first request');
    await page.waitForFunction(() => window.__slNext.panel().cards.some((c) => c.open && c.kind === 'change'), null, { timeout: T(15) });
    const tid = await openId();
    // how many requests are at work on the server at once
    let live = 0;
    let most = 0;
    const isReply = (rq) => rq.method() === 'POST' && new URL(rq.url()).pathname === '/api/reply';
    const began = (rq) => { if (!isReply(rq)) return; live += 1; most = Math.max(most, live); };
    const ended = (rq) => { if (isReply(rq)) live -= 1; };
    page.on('request', began);
    page.on('requestfinished', ended);
    page.on('requestfailed', ended);
    await page.route(`${API}/api/reply`, async (r) => { await new Promise((ok) => { setTimeout(ok, 2500); }); await r.continue().catch(() => {}); });
    try {
      await send('Two, slow');
      await page.waitForFunction(() => window.__slNext.panel().cards.some((c) => c.open && c.kind === 'working'), null, { timeout: T(10) });
      // the panel closed while the card works, its part chosen again: the ask is at the part
      await shut();
      await choose(heading);
      await send('Three, from the part');
      await page.waitForFunction(() => window.__slNext.panel().waiting.length === 1, null, { timeout: T(5) }).catch(async () => { throw new Error(`the request sent from the part does not wait: ${JSON.stringify({ waiting: (await panel()).waiting, atOnce: most })}`); });
      // the panel is open (a request was sent), the card is the open one and works, the request is over the ask
      const p = await panel();
      const c = p.cards.find((x) => x.open);
      if (!p.open || p.waiting.join('|') !== 'Three, from the part' || c?.id !== tid || c.kind !== 'working' || c.waiting !== 1 || c.requests.includes('Three, from the part') || (await ask()).text !== '') throw new Error(`a request waiting, sent from the part: ${JSON.stringify({ open: p.open, waiting: p.waiting, card: c && { id: c.id === tid, kind: c.kind, waiting: c.waiting, requests: c.requests }, ask: (await ask()).text })}`);
      // sent when the work ends, in order, never two at once
      await page.waitForFunction((id) => { const s = window.__stardustLive.state; const t = s.threads.find((x) => x.id === id); const mine = t.entries.filter((e) => e.author === 'designer').map((e) => e.text); return !s.working[id] && mine.join('|') === 'One|Two, slow|Three, from the part' && t.entries.at(-1).author === 'stardust' && !window.__slNext.panel().waiting.length; }, tid, { timeout: T(60) }).catch(async () => { throw new Error(`the waiting request was not sent in order when the work ended: ${JSON.stringify(await entries(tid))}`); });
      if (most !== 1) throw new Error(`${most} requests were at work on one comment at once`);
    } finally {
      page.off('request', began);
      page.off('requestfinished', ended);
      page.off('requestfailed', ended);
      await page.unroute(`${API}/api/reply`);
    }
    await shut();
  });
  // the list by day is left when a card needs the screen: a request sent, a card opened, the panel closed
  await step('the list by day gives way to the cards: a request sent, the panel closed and opened, a changed part clicked', async () => {
    await line('/line-t');
    const seen = () => page.evaluate(() => {
      const r = document.getElementById('stardust-host').shadowRoot;
      const vis = (q) => { const el = r.querySelector(q); return !!el && getComputedStyle(el).display !== 'none' && el.getBoundingClientRect().height > 0; };
      return { day: window.__slNext.panel().day, days: vis('.nx-panel-days'), card: vis('.nx-card.open'), list: vis('.nx-panel-list') };
    });
    const clock = async (what) => {
      await $('.nx-panel .nx-panel-day').click();
      const s = await seen();
      if (!s.day || !s.days || s.card) throw new Error(`${what}, the clock pressed: ${JSON.stringify(s)}`);
    };
    await choose(page.locator('.hero h1'));
    await send('Make it bolder');
    await idle('the first request');
    await page.waitForFunction(() => window.__slNext.panel().cards.some((c) => c.open && c.kind === 'change'), null, { timeout: T(15) });
    // a request sent from another part while the list by day is shown: the card that works is on screen
    await clock('one card');
    await page.route(`${API}/api/reply`, async (r) => { await new Promise((ok) => { setTimeout(ok, 1200); }); await r.continue().catch(() => {}); });
    try {
      await choose(page.locator('.second p'));
      await send('Make this one larger');
      await page.waitForFunction(() => window.__slNext.panel().cards.some((c) => c.open && c.kind === 'working'), null, { timeout: T(10) });
      const s = await seen();
      if (s.day || s.days || !s.card) throw new Error(`a request sent while the list by day is shown: ${JSON.stringify(s)}`);
      await idle('the second request');
    } finally {
      await page.unroute(`${API}/api/reply`);
    }
    // the panel closed by its cross and opened by C: the cards, not the list by day
    await clock('two cards');
    await shut();
    await page.mouse.move(720, 40);
    await nowhere();
    await page.keyboard.press('c');
    await $('.nx-panel.open').waitFor({ timeout: T(5) });
    let s = await seen();
    if (s.day || s.days || !s.list) throw new Error(`the panel closed and opened again: ${JSON.stringify(s)}`);
    // a changed part clicked on the page: its card is the open one, and on screen
    await clock('the panel opened again');
    await page.locator('.hero h1').click();
    await page.waitForFunction(() => window.__slNext.panel().cards.some((c) => c.open), null, { timeout: T(5) }).catch(() => { throw new Error('a click on a changed part did not open its card'); });
    s = await seen();
    if (s.day || s.days || !s.card) throw new Error(`a changed part clicked while the list by day is shown: ${JSON.stringify(s)}`);
    await page.keyboard.press('Escape');
    await shut();
  });
  // the taste question kept for the panel is not used up before it was seen
  await step('the taste question not seen before the page is loaded again is asked again', async () => {
    await line('/line-u');
    const answers = [];
    let asked = 0;
    await page.route(`${API}/api/memory/taste`, (r) => { asked += 1; return r.fulfill({ contentType: 'application/json', body: JSON.stringify({ questions: [{ key: 'smoke-unseen', says: 'Which of these is more yours?', options: [{ id: 'calm', title: 'Calm' }, { id: 'neither', title: 'Neither' }] }] }) }); });
    await page.route(`${API}/api/memory/taste/answer`, (r) => { answers.push(r.request().postDataJSON()); return r.fulfill({ contentType: 'application/json', body: '{}' }); });
    const mark = () => page.evaluate(() => sessionStorage.getItem('sl:tq:smoke-unseen'));
    try {
      // asked while the panel is closed: kept for the panel, and not marked as asked in this tab
      await page.evaluate(() => { for (const k of Object.keys(sessionStorage)) if (k.startsWith('sl:tq:')) sessionStorage.removeItem(k); window.__slMemory.ask(); });
      await page.waitForTimeout(3300);
      let p = await panel();
      if (!asked || p.open || p.cards.length || (await mark())) throw new Error(`kept for the panel, not seen: ${JSON.stringify({ asked, open: p.open, cards: p.cards.length, mark: await mark() })}`);
      // the page loaded again before the panel was opened: the question comes again, and the panel opened by C shows it
      const n0 = asked;
      await reload();
      await $('.nx-bar').waitFor({ timeout: T(15) });
      await page.waitForFunction(() => window.__stardustLive?.ready === true, null, { timeout: T(15) });
      await page.waitForTimeout(3300);
      await page.mouse.move(720, 40);
      await nowhere();
      await page.keyboard.press('c');
      await page.waitForFunction(() => window.__slNext.panel().cards.some((c) => c.own === 'taste' && c.kind === 'question'), null, { timeout: T(5) }).catch(async () => { throw new Error(`after the page was loaded again the taste question is not in the panel: ${JSON.stringify({ askedAgain: asked - n0, mark: await mark(), cards: (await panel()).cards.map((c) => c.own || c.kind) })}`); });
      // seen now: marked, so it is not asked a second time in this tab; answered in its card
      if ((await mark()) !== '1') throw new Error(`once the taste question is shown its mark is ${JSON.stringify(await mark())}`);
      await $('.nx-card.folded[data-kind="question"]').click();
      await $('.nx-card.open .nx-q-opt').last().click();
      await page.waitForFunction(() => !window.__slNext.panel().cards.some((x) => x.own), null, { timeout: T(5) }).catch(() => { throw new Error('the taste question stayed after its answer'); });
      if (answers.length !== 1 || answers[0].key !== 'smoke-unseen' || answers[0].pick !== 'neither') throw new Error(`the taste answer sent: ${JSON.stringify(answers)}`);
    } finally {
      await page.unroute(`${API}/api/memory/taste`);
      await page.unroute(`${API}/api/memory/taste/answer`);
    }
    await shut();
  });
  // "Done with this" would send what waits to a card nobody sees: it is off until the card has nothing on its way
  await step('"Done with this" is off while the card works or a request waits', async () => {
    await line('/line-v');
    await choose(page.locator('.hero h1'));
    await send('One');
    await idle('the first request');
    await page.waitForFunction(() => window.__slNext.panel().cards.some((c) => c.open && c.kind === 'change'), null, { timeout: T(15) });
    const tid = await openId();
    const posts = [];
    const seen = (rq) => { if (rq.method() === 'POST' && /^\/api\/(reply|thread\/resolve)$/.test(new URL(rq.url()).pathname)) posts.push(new URL(rq.url()).pathname.slice(5)); };
    page.on('request', seen);
    const done = () => $('.nx-card.open .nx-menu [data-nx="done"]');
    const more = async () => { if (!(await done().count())) await $('.nx-card.open .nx-more').click(); await done().waitFor({ timeout: T(5) }); };
    const state = () => page.evaluate((id) => { const s = window.__stardustLive.state; const t = s.threads.find((x) => x.id === id); return { resolved: !!t.resolved, working: !!s.working[id], waiting: window.__slNext.panel().waiting, mine: t.entries.filter((e) => e.author === 'designer').map((e) => e.text) }; }, tid);
    await page.route(`${API}/api/reply`, async (r) => { await new Promise((ok) => { setTimeout(ok, 2000); }); await r.continue().catch(() => {}); });
    try {
      await send('Two, slow');
      await page.waitForFunction(() => window.__slNext.panel().cards.some((c) => c.open && c.kind === 'working'), null, { timeout: T(10) });
      await send('Three, waiting');
      // while it works and a request waits: off, and a press does nothing
      await more();
      if (!(await done().isDisabled())) throw new Error(`"Done with this" is on while the card works and a request waits: ${JSON.stringify(await state())}`);
      await done().click({ force: true });
      await page.waitForTimeout(300);
      let s = await state();
      if (s.resolved || posts.includes('thread/resolve') || s.waiting.join('|') !== 'Three, waiting') throw new Error(`pressed while off: ${JSON.stringify({ ...s, posts })}`);
      // still off while the request that waited is at work; on once nothing is on its way
      await page.waitForFunction((id) => { const st = window.__stardustLive.state; const t = st.threads.find((x) => x.id === id); return !!st.working[id] && t.entries.filter((e) => e.author === 'designer').at(-1).text === 'Three, waiting'; }, tid, { timeout: T(30) });
      await more();
      if (!(await done().isDisabled())) throw new Error(`"Done with this" is on while the request that waited is at work: ${JSON.stringify(await state())}`);
      await page.waitForFunction((id) => { const st = window.__stardustLive.state; const t = st.threads.find((x) => x.id === id); return !st.working[id] && t.entries.at(-1).author === 'stardust'; }, tid, { timeout: T(60) });
      await more();
      if (await done().isDisabled()) throw new Error(`"Done with this" is off with nothing on its way: ${JSON.stringify(await state())}`);
      await done().click();
      await page.waitForFunction((id) => !!window.__stardustLive.state.threads.find((x) => x.id === id).resolved && !window.__slNext.panel().cards.length, tid, { timeout: T(10) }).catch(() => { throw new Error('"Done with this" did not take the card off the list'); });
      s = await state();
      if (s.mine.join('|') !== 'One|Two, slow|Three, waiting' || posts.join('|') !== 'reply|reply|thread/resolve') throw new Error(`in the end: ${JSON.stringify({ ...s, posts })}`);
    } finally {
      page.off('request', seen);
      await page.unroute(`${API}/api/reply`);
    }
    await shut();
  });
  // a press that takes the pressed button away leaves the cursor in the card, not on the page
  await step('the cursor after Delete is on Cancel, after Cancel on "more"; after a row of the list by day, on its card', async () => {
    await line('/line-w');
    await choose(page.locator('.hero h1'));
    await send('Make it bolder');
    await idle('the request');
    await page.waitForFunction(() => window.__slNext.panel().cards.some((c) => c.open && c.kind === 'change'), null, { timeout: T(15) });
    const at = () => page.evaluate(() => {
      const a = document.getElementById('stardust-host').shadowRoot.activeElement;
      return a ? { nx: a.dataset?.nx || '', card: a.classList.contains('nx-card') && a.classList.contains('open'), words: a.textContent.trim().slice(0, 30) } : { nx: '', card: false, words: `(none: ${document.activeElement?.localName})` };
    });
    const toDelete = async () => {
      await $('.nx-card.open .nx-more').focus();
      await page.keyboard.press('Enter');
      await $('.nx-card.open .nx-menu [data-nx="delete"]').focus();
      await page.keyboard.press('Enter');
      const c = await cardOf();
      const f = await at();
      if (!c.confirm || f.nx !== 'cancel') throw new Error(`after Enter on Delete: ${JSON.stringify({ confirm: c.confirm, cursor: f })}`);
    };
    // Delete by the keyboard: the question is in the card and the cursor is on Cancel; Enter there, and it is back on "more"
    await toDelete();
    await page.keyboard.press('Enter');
    let c = await cardOf();
    let f = await at();
    if (c.confirm || f.nx !== 'more') throw new Error(`after Enter on Cancel: ${JSON.stringify({ confirm: c.confirm, cursor: f })}`);
    // the same with Escape
    await toDelete();
    await page.keyboard.press('Escape');
    c = await cardOf();
    f = await at();
    if (!c || c.confirm || f.nx !== 'more') throw new Error(`after Escape on Delete's question: ${JSON.stringify({ open: !!c, confirm: c?.confirm, cursor: f })}`);
    // the list by day by the keyboard: Enter on a row opens its card, and the cursor is on the card
    await $('.nx-panel .nx-panel-day').focus();
    await page.keyboard.press('Enter');
    await $('.nx-day-row').first().focus();
    await page.keyboard.press('Enter');
    const p = await panel();
    f = await at();
    if (p.day || !p.cards.some((x) => x.open) || !f.card) throw new Error(`after Enter on a row of the list by day: ${JSON.stringify({ day: p.day, open: p.cards.map((x) => x.open), cursor: f })}`);
    await nowhere();
    await page.keyboard.press('Escape');
    await shut();
  });
  // two smaller places where the words of a request went with its question
  await step('Skip with other words in the ask keeps both; the cross of the page\'s own card puts its request back in the ask', async () => {
    await line('/line-x');
    await page.route(`${API}/api/ask/route`, (r) => {
      const b = r.request().postDataJSON();
      if (b.answer) return r.continue();
      return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ask: { key: 'kept-words', says: 'Which way?', options: [{ id: 'o1', title: 'One' }, { id: 'o2', title: 'Two' }] } }) });
    });
    try {
      // a question in a part's card, other words typed in the ask and not sent, then Skip: the ask holds both
      await choose(page.locator('.hero h1'));
      await send('The first words');
      await page.waitForFunction(() => window.__slNext.panel().cards.some((c) => c.open && c.kind === 'question'), null, { timeout: T(15) }).catch(() => { throw new Error('the question did not come'); });
      await $('.nx-ask textarea').fill('Other words');
      await $('.nx-card.open [data-nx="skip"]').click();
      await page.waitForFunction(() => !window.__slNext.panel().cards.some((x) => x.kind === 'question'), null, { timeout: T(5) }).catch(() => { throw new Error('Skip did not take the question away'); });
      const a = await ask();
      if (a.text !== 'Other words\nThe first words' || !(await cursor())) throw new Error(`after Skip with other words in the ask: ${JSON.stringify({ text: a.text, cursor: await cursor() })}`);
      await $('.nx-ask textarea').fill('');
      await page.keyboard.press('Escape');
      await shut();
      // a request with no part, a question in the page's own card, its cross: the card goes, the request is in the ask
      await page.mouse.move(720, 40);
      await send('A request with no part');
      await page.waitForFunction(() => window.__slNext.panel().cards.some((c) => c.open && c.own === 'page' && c.kind === 'question'), null, { timeout: T(15) }).catch(() => { throw new Error("the question did not come in the page's own card"); });
      await $('.nx-card.open [data-nx="drop"]').click();
      await page.waitForFunction(() => !window.__slNext.panel().cards.some((x) => x.own), null, { timeout: T(5) }).catch(() => { throw new Error("the cross did not close the page's own card"); });
      await page.waitForFunction(() => window.__slNext.ask().text === 'A request with no part', null, { timeout: T(5) }).catch(async () => { throw new Error(`after the cross of the page's own card the ask holds ${JSON.stringify((await ask()).text)}`); });
      await $('.nx-ask textarea').fill('');
    } finally {
      await page.unroute(`${API}/api/ask/route`);
    }
    await shut();
  });

  await step('what a card is told while nobody sees it is still seen: on its folded row, and on the toolbar\'s line when the panel is closed', async () => {
    await line('/line-s2');
    await page.evaluate(() => { window.Stardust.use({ name: 'smoke-say-unseen', setup: (kit) => { window.__sayKit = kit; return {}; } }); });
    const tid = await page.evaluate(() => window.__slAsk(document.querySelector('.hero h1'), 'Make it bolder').then((t) => t.id));
    await page.waitForFunction((id) => !window.__stardustLive.state.working[id] && window.__slNext.panel().cards.some((c) => c.open && c.kind === 'change'), tid, { timeout: T(60) });
    const say = (o, ms) => page.evaluate(([id, what, t]) => { window.__sayKit.say(id, what, t); }, [tid, o, ms ?? null]);
    const row = () => cardOf((c) => c.id === tid);
    const bar = () => page.evaluate(() => window.__slNext.bar().words);
    const j = (x) => JSON.stringify(x);
    // the card folded, the panel open: its row has its own line (the value that changed)
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !window.__stardustLive.state.open && window.__slNext.panel().open, null, { timeout: T(5) });
    const own = (await row()).line;
    const rest = await bar();
    if (!own || /other tool/.test(own)) throw new Error(`the folded row's own line: ${j(own)}`);
    // a line of work: the row's line while it is live, with a spinner; no toast
    await say({ work: 'Opening in the other tool…' }, 60000);
    let c = await row();
    if (c.open || c.line !== 'Opening in the other tool…' || await $('.nx-card:not(.open) .nx-fold-line .nx-spin').count() !== 1 || (await toasts()).length) throw new Error(`a line of work said to a folded card: ${j({ open: c.open, line: c.line, spinner: await $('.nx-card:not(.open) .nx-fold-line .nx-spin').count(), toasts: await toasts() })}`);
    // the work ends: the row's own line again
    await say({ work: '' });
    c = await row();
    if (c.line !== own) throw new Error(`after the work ended the folded row reads ${j(c.line)}, not ${j(own)}`);
    // one small line: the row says it. A result: what was done, markup in it text
    await say('Edited in the other tool');
    c = await row();
    if (c.line !== 'Edited in the other tool') throw new Error(`one small line said to a folded card: the row reads ${j(c.line)}`);
    await say({ did: 'Opened <i>there</i>', lines: ['Layers\u00a03 → 5'], note: 'Edits there show here.' });
    c = await row();
    if (c.line !== 'Opened <i>there</i>' || await $('.nx-fold-line i:not(.nx-spin)').count() || (await toasts()).length) throw new Error(`a result said to a folded card: ${j({ line: c.line, markup: await $('.nx-fold-line i:not(.nx-spin)').count(), toasts: await toasts() })}`);
    // with the panel open the toolbar's line said none of it: the row did
    if ((await bar()) !== rest) throw new Error(`with the panel open the toolbar's line changed: ${j(await bar())}, was ${j(rest)}`);
    // the card opened: the result is in it; folded again, the row has its own line (what was told was seen)
    await $('.nx-card:not(.open)').first().click();
    await page.waitForFunction((id) => window.__stardustLive.state.open === id, tid, { timeout: T(5) });
    c = await row();
    if (c.told.join('|') !== 'Opened <i>there</i>|Layers 3 → 5|Edits there show here.') throw new Error(`the card opened after it was told: ${j(c.told)}`);
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !window.__stardustLive.state.open, null, { timeout: T(5) });
    c = await row();
    if (c.line !== own) throw new Error(`folded again after it was seen, the row reads ${j(c.line)}, not ${j(own)}`);
    // the panel closed: what the card is told is on the toolbar's line (markup in it text), and is no toast
    await shut();
    await say('Saved in the <b>other</b> tool', 3000);
    await page.waitForFunction(() => window.__slNext.bar().words === 'Saved in the <b>other</b> tool', null, { timeout: T(3) }).catch(async () => { throw new Error(`said with the panel closed, the toolbar's line reads ${j(await bar())}; toasts ${j(await toasts())}`); });
    if (await $('.nx-bar .nx-say-w b').count() || (await toasts()).length) throw new Error(`said with the panel closed: ${j({ bold: await $('.nx-bar .nx-say-w b').count(), toasts: await toasts() })}`);
    // a line of work stands there while it is live, and leaves when the work ends
    await say({ work: 'Opening in the other tool…' }, 60000);
    await page.waitForFunction(() => window.__slNext.bar().words === 'Opening in the other tool…', null, { timeout: T(3) }).catch(async () => { throw new Error(`a line of work with the panel closed: the toolbar's line reads ${j(await bar())}`); });
    await say({ work: '' });
    await page.waitForFunction((w) => window.__slNext.bar().words === w, rest, { timeout: T(3) }).catch(async () => { throw new Error(`after the work ended the toolbar's line reads ${j(await bar())}, not ${j(rest)}`); });
    // the panel opened again: the row says what was said while it was closed
    await $('.nx-bar [data-n="changes"]').click();
    await $('.nx-panel.open').waitFor({ timeout: T(5) });
    c = await row();
    if (c.open || c.line !== 'Saved in the <b>other</b> tool') throw new Error(`the panel opened after the card was told: ${j({ open: c.open, line: c.line })}`);
    // the panel open on something else than the cards ("In progress"): the card's row is not drawn, so the toolbar's line says it
    await page.waitForFunction((w) => window.__slNext.bar().words === w, rest, { timeout: T(8) }).catch(async () => { throw new Error(`the toolbar's line did not come to rest: ${j(await bar())}`); });
    await page.evaluate(() => { window.__slNext.progress(true); });
    await page.waitForFunction(() => window.__slNext.progress().on === true, null, { timeout: T(5) });
    await page.waitForTimeout(300);
    const drawnRow = () => page.evaluate((id) => [...document.getElementById('stardust-host').shadowRoot.querySelectorAll('.nx-panel .nx-card')].some((x) => x._tid === id && x.getClientRects().length > 0), tid);
    if (await drawnRow()) throw new Error('with "In progress" on, the card\'s row is still drawn: this part of the step holds nothing');
    await say('Told while the panel shows what is in progress', 3000);
    await page.waitForFunction(() => window.__slNext.bar().words === 'Told while the panel shows what is in progress', null, { timeout: T(3) }).catch(async () => { throw new Error(`told while the panel shows "In progress": the toolbar's line reads ${j(await bar())}, toasts ${j(await toasts())}`); });
    await page.evaluate(() => { window.__slNext.progress(false); });
    await page.waitForFunction(() => window.__slNext.progress().on === false, null, { timeout: T(5) });
    c = await row();
    if (c.line !== 'Told while the panel shows what is in progress') throw new Error(`back on the cards, the row reads ${j(c.line)}`);
    await shut();
  });
}
