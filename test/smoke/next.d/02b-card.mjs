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
export default async function card({ page, $, step, open, API, T }) {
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
    if (!(await $('.bar .sel.on').count())) await $('.bar .sel').click();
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
  // the demo page under an address of its own (the server keeps a page's comments by its whole address): no comment of an earlier
  // step is on it, so the values measured are the page's own
  const PAGE = `${API}/demo?card=1`;
  const fresh = async () => {
    await open(page, PAGE);
    await $('.bar').waitFor({ timeout: T(15) });
    await rest();
  };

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
}
