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
// The card and the panel (docs/NEXT.md, step 2; the first half of its smoke steps). A comment is a card, the twin of its part; the
// cards live in one panel that opens when a request is sent; the answer is in parts (what was done, the values measured on the
// page, the note); Undo and Compare are on the open card. Every step opens the page it needs and makes its own comment, so it holds
// on a page that already has comments.
export default async function card({ page, $, step, open, tags, shut, API, T, PAGES_SPACE, SEEDED }) {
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
        await $('.nx-card.open [data-nx="compare"]').click();
        await page.waitForFunction(() => window.__slNext.panel().cards.some((x) => x.open && !/as it was$/.test(x.tag)), null, { timeout: T(5) });
        if ((await weight()) !== '600' || shows.seen.length) throw new Error(`Compare pressed again: the weight is ${await weight()}, ${shows.seen.length} calls of show`);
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
}
