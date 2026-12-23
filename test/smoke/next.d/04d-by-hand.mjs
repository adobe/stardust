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
// By hand (docs/NEXT.md, "by hand"). The sliders of a part are rows in its card; a slider, a handle on the part, words typed in
// place and a dropped picture are each a line of that card, one line for each property from its first value to its last, with one
// grey sentence that says what was by hand; the weight has a handle of its own ("B"); a tuning is kept with `learn`. Read through
// window.__slNext.panel(), .tuners(), .marks() and .line(), on the page itself (computed styles, words, a picture's address) and in
// what is posted. Each step has a page of its own (/line-h … /line-l, /line-v4, /line-w4, /line-x4, /line-y, /line-z: server.mjs; the card's file has /line-m … /line-x), so none starts on another's comments. The last
// step is today's interface, in a context of its own: today's rows, no handle for the weight, a tuning kept without `learn`.
export default async function byHand({ browser, page, $, step, open, tags, before, watch, problems, API, T }) {
  const inHost = (p) => (s) => p.locator(`#stardust-host ${s}`);
  const j = (x) => JSON.stringify(x);
  const line = (p = page) => p.evaluate(() => window.__slNext.line());
  const cards = (p = page) => p.evaluate(() => window.__slNext.panel().cards);
  const rows = (tid, p = page) => p.evaluate((id) => window.__slNext.tuners(id), tid);
  const look = (p = page) => p.evaluate(() => {
    const cs = getComputedStyle(document.querySelector('.hero h1'));
    const img = document.querySelector('.hero img');
    return { size: cs.fontSize, weight: cs.fontWeight, words: document.querySelector('.hero p').textContent, pic: img.currentSrc || img.src };
  });
  const shows = async (want, what, p = page) => {
    await p.waitForFunction((w) => {
      const cs = getComputedStyle(document.querySelector('.hero h1'));
      const img = document.querySelector('.hero img');
      const got = { size: cs.fontSize, weight: cs.fontWeight, words: document.querySelector('.hero p').textContent, pic: img.currentSrc || img.src };
      return Object.keys(w).every((k) => got[k] === w[k]);
    }, want, { timeout: T(10) }).catch(async () => { throw new Error(`${what}: the page shows ${j(await look(p))}, not ${j(want)}`); });
  };
  // the line at n steps
  const at = async (n, what, p = page) => {
    await p.waitForFunction((steps) => window.__slNext.line().steps.length === steps, n, { timeout: T(15) })
      .catch(async () => { throw new Error(`${what}: the line is not at ${n} steps: ${j(await line(p))}`); });
    return line(p);
  };
  // the one card of a comment, once it reads as `ok` says
  const card = async (tid, ok, what, p = page) => {
    const find = async () => (await cards(p)).find((c) => c.id === tid) || null;
    const t0 = Date.now();
    let c = await find();
    while (!(c && ok(c)) && Date.now() - t0 < T(10)) {
      await p.waitForTimeout(100);
      c = await find();
    }
    if (!c || !ok(c)) throw new Error(`${what}: the card reads ${j(c)}`);
    return c;
  };
  // a request on a part, answered by the fake (a change, then its sliders: n of them); the comment's id
  const request = async (sel, text, n, p = page) => {
    const tid = await p.evaluate(([s, tx]) => window.__slAsk(document.querySelector(s), tx).then((t) => t.id), [sel, text]);
    await p.waitForFunction(([id, k]) => !window.__stardustLive.state.working[id] && window.__slTuners(id).tuners?.length === k, [tid, n], { timeout: T(60) })
      .catch(() => { throw new Error(`"${text}" was not answered with a change and ${n} slider(s)`); });
    return tid;
  };
  // one more request on a comment, answered by the fake (one more change, with a set of its own)
  const again = async (tid, text, p = page) => {
    await p.evaluate(([id, tx]) => window.__slReply(id, tx).then(() => true), [tid, text]);
    await p.waitForFunction((id) => !window.__stardustLive.state.working[id], tid, { timeout: T(60) });
  };
  // the sets of a comment as the state holds them: the entry, its change, its sliders
  const sets = (tid, p = page) => p.evaluate((id) => window.__stardustLive.state.threads.find((t) => t.id === id).entries.filter((e) => e.tuners?.length).map((e) => ({ entry: e.id, kind: e.kind || null, change: e.proposal?.id || null, tuners: e.tuners.map((x) => `${x.property}:${x.from}>${x.value}:${x.by || ''}`) })), tid);
  const reload = async (address, tid, p = page) => {
    await open(p, address);
    await inHost(p)('.nx-bar').waitFor({ timeout: T(15) });
    await p.waitForFunction((id) => window.__stardustLive.state.threads.some((t) => t.id === id), tid, { timeout: T(15) });
  };
  const fresh = async (address, p = page) => {
    await open(p, address);
    await inHost(p)('.nx-bar').waitFor({ timeout: T(15) });
    const l = await line(p).catch(() => null);
    if (!l || l.steps.length || l.redo) throw new Error(`${address} does not start with an empty line: ${j(l)}`);
  };
  // every tuning kept, as posted
  const tunes = (p = page) => {
    const seen = [];
    const on = (rq) => { if (rq.method() === 'POST' && new URL(rq.url()).pathname === '/api/proposal/tune') seen.push(rq.postDataJSON()); };
    p.on('request', on);
    return { seen, off: () => p.off('request', on) };
  };
  // every toast drawn from here on
  const toasts = (p = page) => p.evaluate(() => {
    window.__nxToasts = [];
    const w = document.getElementById('stardust-host').shadowRoot.querySelector('.toastwrap');
    new MutationObserver(() => { const tx = w.textContent.trim(); if (tx) window.__nxToasts.push(tx); }).observe(w, { childList: true, subtree: true, characterData: true });
  });
  const toasted = (p = page) => p.evaluate(() => window.__nxToasts || []);
  // words typed in place: a double click on the words, typed over, Enter
  const typeInPlace = async (sel, words, p = page) => {
    if (!(await p.evaluate(() => { const st = window.__stardustLive.state; return st.select || st.comments; }))) {
      await p.mouse.move(720, 40);
      await p.keyboard.press('v');
      await p.waitForFunction(() => window.__stardustLive.state.select, null, { timeout: T(5) });
    }
    await p.locator(sel).dblclick();
    await p.waitForFunction((s) => document.querySelector(s).isContentEditable, sel, { timeout: T(5) }).catch(() => { throw new Error(`a double click on ${sel} did not make its words editable in place`); });
    await p.keyboard.type(words);
    await p.keyboard.press('Enter');
  };
  // a file dropped on a picture: an image (one of two, so that a second drop brings another picture), or a text file
  const GIFS = ['R0lGODlhAQABAIAAAP8AAP///ywAAAAAAQABAAACAUwAOw==', 'R0lGODlhAQABAIAAAAAA/////ywAAAAAAQABAAACAUwAOw=='];
  const drop = (sel, type = 'image/gif', p = page, which = 0) => p.evaluate(([s, ty, b64]) => {
    const img = document.querySelector(s);
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    const dt = new DataTransfer();
    dt.items.add(new File([bytes], ty === 'image/gif' ? 'new.gif' : 'notes.txt', { type: ty }));
    for (const type of ['dragenter', 'dragover', 'drop']) img.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, composed: true, dataTransfer: dt }));
  }, [sel, type, GIFS[which]]);
  const nowhere = (p = page) => p.evaluate(() => {
    document.getElementById('stardust-host').shadowRoot.activeElement?.blur();
    document.activeElement?.blur?.();
  });
  // a handle on the part, by its slider's property
  const handle = async (prop, p = page) => {
    await p.mouse.move(300, 300);
    await p.waitForFunction((pr) => window.__slHandles().some((h) => h.tk.endsWith(`|${pr}`)), prop, { timeout: T(10) })
      .catch(async () => { throw new Error(`no handle for ${prop}: ${j(await p.evaluate(() => window.__slHandles()))}`); });
    return p.evaluate((pr) => window.__slHandles().find((h) => h.tk.endsWith(`|${pr}`)), prop);
  };
  const drag = async (h, dx, p = page) => {
    await p.mouse.move(h.x, h.y);
    await p.mouse.down();
    await p.mouse.move(h.x + dx, h.y, { steps: 5 });
    await p.mouse.up();
  };
  // a row of the open card, by its slider's property
  const row = (prop, p = page) => inHost(p)(`.nx-card.open .nx-tnf[data-tk$="|${prop}"]`);

  await step('the sliders in the card: a label dragged, a value typed, one line for each property, Command-Z in the field', async () => {
    await fresh(`${API}/line-v4`);
    const kept = tunes();
    try {
      const tid = await request('.hero h1', 'Make it bolder, and its weight too', 2);
      let c = await card(tid, (x) => x.open && x.values.length === 2, 'after the request');
      if (j(c.values) !== j(['Weight\u00a0400 → 600', 'Size\u00a040px → 58px']) && j(c.values) !== j(['Weight 400 → 600', 'Size 40px → 58px'])) throw new Error(`the value lines after the request: ${j(c.values)}`);
      // the rows: the new ones, named without the part's name, at the page's values; none of today's
      const drawn = await page.evaluate(() => {
        const c0 = document.getElementById('stardust-host').shadowRoot.querySelector('.nx-card.open');
        const text = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');
        return { rows: [...c0.querySelectorAll('.nx-tnf')].map((r) => ({ label: text(r.querySelector('label')), value: r.querySelector('input.ein').value, unit: text(r.querySelector('.tnu')), from: text(r.querySelector('.nx-tn-from')), track: !!r.querySelector('input.tns'), w: Math.round(r.querySelector('label').getBoundingClientRect().width) })), old: c0.querySelectorAll('.tnr').length, said: /Tuned by you|Edited on the page/.test(c0.textContent) };
      });
      const want = [{ label: 'Size', value: '58', unit: 'px', from: '', track: true, w: 82 }, { label: 'Weight', value: '600', unit: '', from: '', track: true, w: 82 }];
      if (j(drawn.rows) !== j(want) || drawn.old || drawn.said) throw new Error(`the rows of the card: ${j(drawn)}`);
      let r = await rows(tid);
      if (r.length !== 2 || r.some((x) => !x.drawn || x.by || x.value !== x.from) || c.sliders !== 2) throw new Error(`the sliders before any gesture: ${j(r)}, ${c.sliders} drawn`);
      await at(1, 'after the request');
      // the label dragged: one gesture, one step; the page follows; the start value stands in grey before the value
      const lb = await row('font-size').locator('label').boundingBox();
      await page.mouse.move(lb.x + 10, lb.y + lb.height / 2);
      await page.mouse.down();
      await page.mouse.move(lb.x + 13, lb.y + lb.height / 2, { steps: 3 });
      await page.mouse.up();
      await shows({ size: '61px' }, 'the label dragged by 3 px');
      let l = await at(2, 'the label dragged');
      if (l.steps[1].kind !== 'hand' || l.steps[1].tid !== tid) throw new Error(`the drag's step: ${j(l.steps[1])}`);
      c = await card(tid, (x) => x.values.includes('Size\u00a040px → 61px') || x.values.includes('Size 40px → 61px'), 'the label dragged');
      if (c.values.length !== 2 || c.values.some((v) => /font-size/.test(v)) || c.grey !== 'Size: moved by hand' || c.greys !== 1) throw new Error(`after the drag the card says ${j({ values: c.values, grey: c.grey, greys: c.greys })}`);
      const from = await row('font-size').locator('.nx-tn-from').textContent();
      if (from !== '58 →' || !(await row('font-size').evaluate((n) => n.classList.contains('tuned')))) throw new Error(`the moved row's start value reads ${j(from)}`);
      r = await rows(tid);
      if (r[0].by !== 'card' || r[0].value !== 61 || r[0].from !== 58 || r[1].by) throw new Error(`where the hand was: ${j(r)}`);
      // a value typed: one gesture, one step
      const field = row('font-size').locator('input.ein');
      await field.fill('64');
      await field.press('Enter');
      await shows({ size: '64px' }, 'a value typed');
      await at(3, 'a value typed');
      c = await card(tid, (x) => x.values.some((v) => /Size.40px → 64px/.test(v)), 'a value typed');
      if (c.values.length !== 2 || !c.values.some((v) => /Weight.400 → 600/.test(v))) throw new Error(`one line for each property: ${j(c.values)}`);
      // Command-Z with the cursor in the slider's field: the line's, not the field's; the field shows the value that came back
      await field.click();
      await page.keyboard.press('Meta+z');
      await shows({ size: '61px' }, 'Command-Z in the field');
      await at(2, 'Command-Z in the field');
      await page.waitForFunction(() => document.getElementById('stardust-host').shadowRoot.querySelector('.nx-card.open .nx-tnf input.ein').value === '61', null, { timeout: T(5) })
        .catch(async () => { throw new Error(`after Command-Z the field reads ${await field.inputValue()}`); });
      await nowhere();
      // the rules of the card still hold with the sliders in it: one filled button at most, the card's tag is its part's
      c = await card(tid, () => true, 'the rules');
      const marks = await page.evaluate(() => window.__slNext.marks());
      if (c.buttons.filter((b) => b.filled).length > 1 || marks.find((m) => m.id === tid)?.tag !== c.tag) throw new Error(`the card's rules: ${j({ buttons: c.buttons, tag: c.tag, marks })}`);
      // while Compare shows the part as it was: no rows and no handles; back when it ends
      await $('.nx-card.open [data-nx="compare"]').click();
      await page.waitForFunction(() => window.__slNext.panel().cards.some((x) => /as it was/.test(x.tag)), null, { timeout: T(5) });
      await page.mouse.move(300, 300);
      const lit = { rows: await $('.nx-card.open .nx-tnf').count(), handles: (await page.evaluate(() => window.__slHandles())).length };
      if (lit.rows || lit.handles) throw new Error(`while Compare is lit: ${j(lit)}`);
      await $('.nx-card.open [data-nx="compare"]').click();
      await $('.nx-card.open .nx-tnf').first().waitFor({ timeout: T(5) });
      if ((await $('.nx-card.open .nx-tnf').count()) !== 2) throw new Error('the rows did not come back after Compare');
      // every tuning was kept with learn, and its sliders say where the hand was
      await page.waitForFunction(() => true, null, { timeout: T(1) });
      await page.waitForTimeout(1200);
      const moved = kept.seen.filter((b) => (b.tuners || []).some((x) => x.value !== x.from));
      if (!moved.length || kept.seen.some((b) => (b.tuners || []).some((x) => x.value !== x.from) && b.learn !== true) || !moved[moved.length - 1].tuners.some((x) => x.by === 'card')) throw new Error(`the tunings kept: ${j(kept.seen.map((b) => ({ learn: b.learn, tuners: (b.tuners || []).map((x) => `${x.property}:${x.from}>${x.value}:${x.by}`) })))}`);
    } finally {
      kept.off();
    }
  });

  await step('the handles on the part: "Aa", and "B" for the weight; each drag is one step and a line of the card', async () => {
    await fresh(`${API}/line-w4`);
    const tid = await request('.hero h1', 'Make it bolder, and its weight too', 2);
    await card(tid, (x) => x.open && x.values.length === 2, 'after the request');
    const size = await handle('font-size');
    const weight = await handle('font-weight');
    if (!/\bnx-w\b/.test(weight.cls) || Math.abs(weight.y - size.y) > 1 || Math.round(weight.x - size.x) !== 30) throw new Error(`"B" does not stand after "Aa" on the first line: ${j({ size, weight })}`);
    const chip = await $('.tnh .chip.nx-w').evaluate((n) => ({ words: n.firstChild.nodeValue, w: Math.round(n.getBoundingClientRect().width) }));
    if (chip.words !== 'B' || chip.w !== 24) throw new Error(`the weight's handle reads ${j(chip)}`);
    // the pointer on the handle lights its row in the card
    await page.mouse.move(weight.x, weight.y);
    await page.waitForFunction(() => { const hot = [...document.getElementById('stardust-host').shadowRoot.querySelectorAll('.nx-card.open .nx-tnf.hot')]; return hot.length === 1 && hot[0].dataset.tk.endsWith('|font-weight'); }, null, { timeout: T(5) })
      .catch(() => { throw new Error('the pointer on "B" did not light the weight\'s row in the card'); });
    // a drag sideways steps the weight by 100 for every 14 px: 30 px is two steps
    await page.mouse.down();
    await page.mouse.move(weight.x + 30, weight.y, { steps: 5 });
    const pill = await $('.tnh .chip.nx-w.on .pill').textContent().catch(() => null);
    await page.mouse.up();
    if (pill !== '800') throw new Error(`while it is dragged the weight's handle says ${j(pill)}`);
    await shows({ weight: '800' }, '"B" dragged by 30 px');
    let l = await at(2, '"B" dragged');
    if (l.steps[1].kind !== 'hand' || l.steps[1].tid !== tid) throw new Error(`the handle's step: ${j(l.steps[1])}`);
    let c = await card(tid, (x) => x.values.some((v) => /Weight.400 → 800/.test(v)), '"B" dragged');
    if (c.values.length !== 2 || c.grey !== 'Weight: moved by hand, on the page') throw new Error(`after "B" the card says ${j({ values: c.values, grey: c.grey })}`);
    let r = await rows(tid);
    if (r[1].by !== 'page' || r[1].value !== 800 || r[1].from !== 600) throw new Error(`the weight's slider: ${j(r[1])}`);
    // "Aa", then the size from the card: the sentence names both, and says "on the page" only while every gesture was there
    await drag(await handle('font-size'), 2);
    await shows({ size: '60px' }, '"Aa" dragged by 2 px');
    await at(3, '"Aa" dragged');
    c = await card(tid, (x) => x.grey === 'Size and weight: moved by hand, on the page', '"Aa" dragged');
    const track = row('font-size').locator('input.tns');
    await track.focus();
    await page.keyboard.press('ArrowRight');
    await shows({ size: '61px' }, 'the track, one step');
    await at(4, 'the track, one step');
    c = await card(tid, (x) => x.grey === 'Size and weight: moved by hand', 'the track, one step');
    if (c.values.length !== 2 || !c.values.some((v) => /Size.40px → 61px/.test(v))) throw new Error(`the lines after three gestures: ${j(c.values)}`);
    // the cursor stays on the track when the card is built again (its tuning is kept, its key changes)
    await page.waitForTimeout(1300);
    await page.keyboard.press('ArrowRight');
    await shows({ size: '62px' }, 'the track, a second step after the tuning was kept');
    await nowhere();
    // folded, the card's count names the hand
    await page.keyboard.press('Escape');
    c = await card(tid, (x) => !x.open, 'the card folded');
    if (c.count !== '1 request, 2 changes by hand' || !/Weight.400 → 800/.test(c.line)) throw new Error(`folded, the card says ${j({ count: c.count, line: c.line })}`);
    // with no card open the part has no handle
    await page.mouse.move(300, 300);
    r = await page.evaluate(() => window.__slHandles().length);
    if (r) throw new Error(`${r} handle(s) with no card open`);
  });

  await step('words typed in place: a card by hand with its number, a Words line, the sentence, the tag\'s words; kept across a reload', async () => {
    await fresh(`${API}/line-x4`);
    await toasts();
    await typeInPlace('.hero p', 'Other words.');
    await shows({ words: 'Other words.' }, 'words typed in place');
    const l = await at(1, 'words typed in place');
    const tid = l.steps[0].tid;
    let c = await card(tid, (x) => x.values.length === 1, 'words typed in place');
    const want = { n: 1, kind: 'change', did: '', note: '', grey: 'The words: typed on the page, by hand.', requests: [], work: '' };
    const got = Object.fromEntries(Object.keys(want).map((k) => [k, c[k]]));
    if (j(got) !== j(want) || !/^Words.“Its words\.” → “Other words\.”$/.test(c.values[0]) || !/· words changed$/.test(c.tag)) throw new Error(`the card of words typed in place: ${j({ ...got, values: c.values, tag: c.tag })}`);
    const marks = await page.evaluate(() => window.__slNext.marks());
    if (marks.find((m) => m.id === tid)?.tag !== c.tag) throw new Error(`the part's tag is not its card's: ${j(marks)}`);
    if (await page.evaluate(() => /Edited on the page|Tuned by you/.test(document.getElementById('stardust-host').shadowRoot.textContent))) throw new Error('"Edited on the page." is drawn');
    let r = await rows(tid);
    if (r.length !== 1 || r[0].kind !== 'text' || r[0].by !== 'page' || r[0].label !== 'Words') throw new Error(`the words' slider: ${j(r)}`);
    // the holder entry is of kind hand; nothing was said in a toast
    const held = await page.evaluate((id) => window.__stardustLive.state.threads.find((t) => t.id === id).entries.map((e) => ({ author: e.author, kind: e.kind || null, change: (e.proposal?.id || '').slice(0, 2) })), tid);
    if (j(held) !== j([{ author: 'stardust', kind: 'hand', change: 'pt' }])) throw new Error(`the comment made for the words holds ${j(held)}`);
    if ((await toasted()).length) throw new Error(`toasts: ${j(await toasted())}`);
    // kept: after a reload the card says the same (the server kept the entry's kind and where the hand was)
    await page.waitForTimeout(1300);
    await open(page, `${API}/line-x4`);
    await $('.nx-bar').waitFor({ timeout: T(15) });
    await page.waitForFunction((id) => window.__stardustLive.state.threads.some((t) => t.id === id), tid, { timeout: T(15) });
    c = await card(tid, (x) => x.values.length === 1, 'after a reload');
    r = await rows(tid);
    const again = await page.evaluate((id) => window.__stardustLive.state.threads.find((t) => t.id === id).entries.map((e) => e.kind || null), tid);
    if (c.n !== 1 || c.grey !== want.grey || j(again) !== j(['hand']) || r[0]?.by !== 'page' || c.count !== '1 change by hand') throw new Error(`after a reload: ${j({ n: c.n, grey: c.grey, kinds: again, rows: r, count: c.count })}`);
    // taken back (the reload's one step is the change, whole): the words are the page's again, and the tag no longer says they changed
    await nowhere();
    await page.keyboard.press('Meta+z');
    await shows({ words: 'Its words.' }, 'Command-Z after the reload');
    c = await card(tid, (x) => !/words changed/.test(x.tag), 'the words taken back');
  });

  await step('a picture dropped: "Picture replaced" with its two pictures; on its way and not arrived, said on the picture and in its card', async () => {
    await fresh(`${API}/line-y`);
    await toasts();
    const was = (await look()).pic;
    // the upload held for a moment: with no card yet the picture itself wears a working tag
    let hold = 700;
    let fail = false;
    await page.route(`${API}/api/image`, async (rt) => {
      await new Promise((ok) => { setTimeout(ok, hold); });
      if (fail) await rt.fulfill({ status: 200, contentType: 'application/json', body: '{"error":"The picture did not upload."}' });
      else await rt.continue();
    });
    try {
      await drop('.hero img');
      await $('.nx-hand-at .nx-tag').waitFor({ timeout: T(5) }).catch(() => { throw new Error('no working tag on the picture while it is on its way'); });
      const tag = (await $('.nx-hand-at .nx-tag').textContent()).trim();
      if (tag !== 'Placing the picture…') throw new Error(`the working tag reads ${j(tag)}`);
      const l = await at(1, 'a picture dropped');
      const tid = l.steps[0].tid;
      if (await $('.nx-hand-at').count()) throw new Error('the working tag is still on the picture');
      const now = (await look()).pic;
      if (now === was || !now.startsWith(API)) throw new Error(`the dropped picture is not on the page: ${now}`);
      let c = await card(tid, (x) => x.did === 'Picture replaced', 'a picture dropped');
      const want = { n: 1, kind: 'change', bold: true, values: [], note: '', grey: 'Dropped on the page, by hand. Its size and its words are as they were.', requests: [], work: '', sliders: 0 };
      const got = Object.fromEntries(Object.keys(want).map((k) => [k, c[k]]));
      if (j(got) !== j(want) || j(c.buttons.map((b) => b.words)) !== j(['Compare', 'Undo']) || c.buttons.some((b) => b.filled)) throw new Error(`the picture's card: ${j({ ...got, buttons: c.buttons })}`);
      const pics = await page.evaluate(() => [...document.getElementById('stardust-host').shadowRoot.querySelectorAll('.nx-card.open .nx-answer .nx-pics img')].map((im) => ({ src: im.src, w: getComputedStyle(im).width, h: getComputedStyle(im).height })));
      if (j(pics) !== j([{ src: was, w: '84px', h: '52px' }, { src: now, w: '84px', h: '52px' }])) throw new Error(`the two small pictures: ${j(pics)}`);
      const order = await page.evaluate(() => [...document.getElementById('stardust-host').shadowRoot.querySelector('.nx-card.open .nx-answer').children].map((n) => n.className));
      if (j(order) !== j(['nx-did', 'nx-pics', 'nx-grey'])) throw new Error(`the answer's order: ${j(order)}`);
      // a second picture on the same part: its card says so in its work line while it is on its way, and is not left at work
      hold = 900;
      await drop('.hero img', 'image/gif', page, 1);
      c = await card(tid, (x) => x.live.length === 1, 'a second picture on its way');
      if (j(c.live) !== j(['Placing the picture…']) || c.kind !== 'change' || (await $('.nx-hand-at').count())) throw new Error(`while the second picture is on its way the card says ${j({ live: c.live, kind: c.kind })}`);
      await at(2, 'a second picture dropped');
      c = await card(tid, (x) => !x.live.length, 'the second picture placed');
      const pics2 = await page.evaluate(() => [...document.getElementById('stardust-host').shadowRoot.querySelectorAll('.nx-card.open .nx-answer .nx-pics img')].map((im) => im.src));
      if (pics2.length !== 2 || pics2[0] !== was) throw new Error(`after a second picture the first of the two is not the page's own: ${j(pics2)}`);
      if ((await toasted()).length) throw new Error(`toasts: ${j(await toasted())}`);
      // a picture that does not arrive: the card is not left at work, and the page keeps the picture it had
      fail = true;
      const kept = (await look()).pic;
      await drop('.hero img');
      await card(tid, (x) => x.live.length === 1, 'a third picture on its way');
      c = await card(tid, (x) => !x.live.length, 'the third picture did not arrive');
      if ((await look()).pic !== kept || (await line()).steps.length !== 2) throw new Error('a picture that did not arrive changed the page or the line');
      // said in one small line of the card, which keeps its Compare and its Undo; the line goes at the next try
      if (c.kind !== 'change' || c.grey !== 'Not placed: The picture did not upload.' || j(c.buttons.map((b) => b.words)) !== j(['Compare', 'Undo'])) throw new Error(`after a picture that did not arrive the card says ${j({ kind: c.kind, grey: c.grey, buttons: c.buttons })}`);
      fail = false;
      hold = 300;
      await drop('.hero img', 'image/gif', page, 1);
      c = await card(tid, (x) => !x.live.length && x.grey === 'Dropped on the page, by hand. Its size and its words are as they were.', 'the same picture dropped once more');
      // a file that is no image, on a part with no card: said once, the page untouched (a note; a toast until the note's piece lands)
      await drop('.second h2', 'text/plain');
      await page.waitForTimeout(300);
      const said = await toasted();
      if ((await line()).steps.length !== 2 || said.some((s) => /Placing|is on the page/.test(s))) throw new Error(`after a file that is no image: ${j(said)}`);
    } finally {
      await page.unroute(`${API}/api/image`).catch(() => {});
    }
  });

  await step('two requests on one card, then its slider: kept on the set the row is of, taken back and put back, there after a reload', async () => {
    await fresh(`${API}/line-h`);
    const kept = tunes();
    try {
      const tid = await request('.hero h1', 'Make it bolder', 1);
      await again(tid, 'Make it bolder once more');
      await page.waitForFunction((id) => window.__stardustLive.state.threads.find((t) => t.id === id).entries.filter((e) => e.tuners?.length).length === 2, tid, { timeout: T(30) })
        .catch(async () => { throw new Error(`two requests did not leave two sets: ${j(await sets(tid))}`); });
      await at(2, 'two requests');
      // one row for the one property, though two sets hold it: the later set's
      let r = await rows(tid);
      const two = await sets(tid);
      if (r.length !== 1 || !r[0].drawn || (await $('.nx-card.open .nx-tnf').count()) !== 1) throw new Error(`two sets on one property draw ${j(r)}`);
      const track = row('font-size').locator('input.tns');
      await track.focus();
      await page.keyboard.press('ArrowRight');
      await shows({ size: '59px' }, 'the track, one step');
      await at(3, 'the track, one step');
      await nowhere();
      await page.waitForTimeout(1300);
      // kept on the later set, the one whose row was moved; the earlier set is as it was
      let now = await sets(tid);
      if (now[0].tuners.join() !== 'font-size:58>58:' || now[1].tuners.join() !== 'font-size:58>59:card') throw new Error(`after the gesture the sets hold ${j(now)}`);
      const moved = kept.seen.filter((b) => (b.tuners || []).some((x) => x.value !== x.from));
      if (moved.length !== 1 || moved[0].entryId !== two[1].entry || moved[0].learn !== true || kept.seen.some((b) => b.entryId === two[0].entry && (b.ops || b.proposalId))) throw new Error(`the tunings kept: ${j(kept.seen.map((b) => ({ entry: b.entryId, learn: b.learn, tuners: (b.tuners || []).map((x) => `${x.from}>${x.value}`) })))} for the sets ${j(two.map((x) => x.entry))}`);
      // Command-Z takes that gesture back, on the page and in the row; Shift-Command-Z puts it back
      await page.keyboard.press('Meta+z');
      await shows({ size: '58px' }, 'Command-Z');
      r = await rows(tid);
      if (r[0].value !== 58 || (await row('font-size').locator('input.ein').inputValue()) !== '58') throw new Error(`after Command-Z the row says ${j(r)}`);
      await page.keyboard.press('Shift+Meta+z');
      await shows({ size: '59px' }, 'Shift-Command-Z');
      r = await rows(tid);
      if (r[0].value !== 59) throw new Error(`after Shift-Command-Z the row says ${j(r)}`);
      // after a reload the page, the row and the card's lines hold the gesture
      await page.waitForTimeout(1300);
      await reload(`${API}/line-h`, tid);
      await shows({ size: '59px' }, 'after a reload');
      const c = await card(tid, (x) => x.values.some((v) => /Size.40px → 59px/.test(v)), 'after a reload');
      now = await sets(tid);
      if (c.grey !== 'Size: moved by hand' || now[1].tuners.join() !== 'font-size:58>59:card') throw new Error(`after a reload: ${j({ grey: c.grey, sets: now })}`);
    } finally {
      kept.off();
    }
  });

  await step('a change by hand stays in the card when a request follows it: words, a picture, each with its line, its sentence, its count', async () => {
    await fresh(`${API}/line-i`);
    // words typed in place, then a request on that card
    await typeInPlace('.hero p', 'Other words.');
    let l = await at(1, 'words typed in place');
    const words = l.steps[0].tid;
    await again(words, 'Make it bolder');
    await at(2, 'a request after the words');
    const wordsCard = async (what) => {
      const c = await card(words, (x) => x.values.some((v) => /^Words.“Its words\.” → “Other words\.”$/.test(v)), what);
      if ((c.open && !/· words changed$/.test(c.tag)) || !/The words: typed on the page, by hand\.$/.test(c.grey) || c.did !== 'Made the heading bolder' || !c.values.some((v) => /Size.40px → 58px/.test(v))) throw new Error(`${what}: ${j({ tag: c.tag, did: c.did, values: c.values, grey: c.grey })}`);
      return c;
    };
    let c = await wordsCard('words, then a request');
    // its rows: the words, and the request's slider
    let r = await rows(words);
    if (j(r.map((x) => `${x.kind}:${x.drawn}`)) !== j(['text:true', 'number:true'])) throw new Error(`the rows after words and a request: ${j(r)}`);
    // a picture dropped, then a request on its card
    await drop('.hero img');
    l = await at(3, 'a picture dropped');
    const pic = l.steps[2].tid;
    await again(pic, 'Make it bolder');
    await at(4, 'a request after the picture');
    const picCard = async (what) => {
      const x = await card(pic, (y) => y.did === 'Made the heading bolder' && y.values.includes('Picture replaced'), what);
      const pics = await page.evaluate((id) => { const p = window.__slNext.panel().cards.find((y) => y.id === id); return p ? document.getElementById('stardust-host').shadowRoot.querySelectorAll('.nx-card.open .nx-answer .nx-pics img').length : -1; }, pic);
      if (!/Dropped on the page, by hand\. Its size and its words are as they were\.$/.test(x.grey) || (x.open && pics !== 2)) throw new Error(`${what}: ${j({ values: x.values, grey: x.grey, pics })}`);
      return x;
    };
    await picCard('a picture, then a request');
    // folded, each count names the hand
    await page.keyboard.press('Escape');
    c = await card(pic, (x) => !x.open, 'the picture\'s card folded');
    const w = await card(words, (x) => !x.open, 'the words\' card folded');
    if (c.count !== '1 request, 1 change by hand' || w.count !== '1 request, 1 change by hand') throw new Error(`folded, the counts: ${j([w.count, c.count])}`);
    // the same after a reload
    await page.waitForTimeout(1300);
    await reload(`${API}/line-i`, pic);
    await wordsCard('words, then a request, after a reload');
    c = await card(pic, (x) => x.values.includes('Picture replaced'), 'a picture, then a request, after a reload');
    if (!/Dropped on the page, by hand\./.test(c.grey) || c.count !== '1 request, 1 change by hand') throw new Error(`after a reload the picture's card says ${j({ grey: c.grey, count: c.count })}`);
  });

  await step('words typed twice with a request between: one Words line from the page\'s own words, one slider, kept; and a part whose change is off stays off', async () => {
    await fresh(`${API}/line-j`);
    const kept = tunes();
    try {
      await typeInPlace('.hero p', 'Other words.');
      const l = await at(1, 'words typed in place');
      const tid = l.steps[0].tid;
      await again(tid, 'Make it bolder');
      await at(2, 'a request after the words');
      await typeInPlace('.hero p', 'Third words.');
      await shows({ words: 'Third words.' }, 'words typed again');
      await at(3, 'words typed again');
      let c = await card(tid, (x) => x.values.some((v) => /^Words/.test(v) && /Third words/.test(v)), 'words typed again');
      let all = (await sets(tid)).flatMap((x) => x.tuners).filter((x) => /^words:/.test(x));
      if (!c.values.some((v) => /^Words.“Its words\.” → “Third words\.”$/.test(v)) || c.values.filter((v) => /^Words/.test(v)).length !== 1 || j(all) !== j(['words:Its words.>Third words.:page'])) throw new Error(`words typed twice: ${j({ values: c.values, sliders: all })}`);
      // posted: the second words reach the server
      await page.waitForTimeout(1300);
      if (!kept.seen.some((b) => (b.tuners || []).some((x) => x.kind === 'text' && x.value === 'Third words.'))) throw new Error(`the second words were not posted: ${j(kept.seen.map((b) => (b.tuners || []).map((x) => `${x.property}:${x.value}`)))}`);
      // Command-Z: the page and the card are at the first words again
      await nowhere();
      await page.keyboard.press('Meta+z');
      await shows({ words: 'Other words.' }, 'Command-Z');
      c = await card(tid, (x) => x.values.some((v) => /^Words.“Its words\.” → “Other words\.”$/.test(v)), 'Command-Z');
      await page.keyboard.press('Shift+Meta+z');
      await shows({ words: 'Third words.' }, 'Shift-Command-Z');
      // after a reload: the second words
      await page.waitForTimeout(1300);
      await reload(`${API}/line-j`, tid);
      await shows({ words: 'Third words.' }, 'after a reload');
      c = await card(tid, (x) => x.values.some((v) => /^Words.“Its words\.” → “Third words\.”$/.test(v)), 'after a reload');
      // a part whose change is off the page (on a page of its own): words typed on it are a change by hand of their own, and the
      // change stays off
      await fresh(`${API}/line-l`);
      const head = await request('.hero h1', 'Make it bolder, and its weight too', 2);
      await card(head, (x) => x.open && x.values.length >= 2, 'a request on the heading');
      await $('.nx-card.open [data-nx="undo"]').click();
      await shows({ size: '40px', weight: '400' }, 'the card\'s Undo');
      await card(head, (x) => x.grey === 'This change is off the page.', 'the card\'s Undo');
      await typeInPlace('.hero h1', 'A new heading');
      await page.waitForFunction(() => document.querySelector('.hero h1').textContent === 'A new heading', null, { timeout: T(10) }).catch(() => { throw new Error('the words typed on the heading are not on the page'); });
      await page.waitForTimeout(600);
      const after = await look();
      all = await sets(head);
      if (after.size !== '40px' || after.weight !== '400') throw new Error(`words typed on a part whose change is off switched it on: ${j(after)}`);
      if (all.length !== 2 || all[1].kind !== 'hand' || !/^pt/.test(all[1].change || '') || all[0].tuners.some((x) => /^words:/.test(x))) throw new Error(`the sets after words on a part whose change is off: ${j(all)}`);
      c = await card(head, (x) => x.values.some((v) => /^Words.“A heading” → “A new heading”$/.test(v)), 'words on a part whose change is off');
      if (!/· words changed$/.test(c.tag)) throw new Error(`its tag reads ${c.tag}`);
    } finally {
      kept.off();
    }
  });

  await step('two pictures on their way at once: each says so by itself, and one that does not arrive leaves the other alone', async () => {
    await fresh(`${API}/line-k`);
    await toasts();
    await page.evaluate(() => { const im = document.createElement('img'); im.className = 'pic2'; im.src = '/line.gif'; im.alt = 'A second picture'; Object.assign(im.style, { display: 'block', width: '120px', height: '80px', background: '#dcc' }); document.querySelector('.second').appendChild(im); });
    let n = 0;
    await page.route(`${API}/api/image`, async (rt) => {
      n += 1;
      const first = n === 1;
      await new Promise((ok) => { setTimeout(ok, first ? 700 : 2200); });
      if (first) await rt.fulfill({ status: 200, contentType: 'application/json', body: '{"error":"The picture did not upload."}' });
      else await rt.continue();
    });
    try {
      await drop('.hero img');
      await page.waitForFunction(() => document.getElementById('stardust-host').shadowRoot.querySelectorAll('.nx-hand-at').length === 1, null, { timeout: T(5) });
      await drop('.pic2', 'image/gif', page, 1);
      await page.waitForFunction(() => document.getElementById('stardust-host').shadowRoot.querySelectorAll('.nx-hand-at').length === 2, null, { timeout: T(5) })
        .catch(async () => { throw new Error(`two pictures on their way wear ${await $('.nx-hand-at').count()} working tag(s)`); });
      // the first does not arrive: its tag goes, the second's stays until it is placed
      // (said in a note beside the picture, now that the note is built; a toast before it)
      await page.waitForFunction(() => { if (/did not upload/.test(document.getElementById('stardust-host').shadowRoot.querySelector('.nx-note-at')?.textContent || '')) window.__nxNoted = true; return window.__nxNoted || (window.__nxToasts || []).some((x) => /did not upload/.test(x)); }, null, { timeout: T(10) }).catch(() => { throw new Error('the first picture\'s failure was not said'); });
      await page.waitForTimeout(200);
      const mid = { tags: await $('.nx-hand-at').count(), steps: (await line()).steps.length, second: await page.evaluate(() => document.querySelector('.pic2').src) };
      if (mid.tags !== 1 || mid.steps !== 0 || !/line\.gif$/.test(mid.second)) throw new Error(`after the first picture failed, with the second still on its way: ${j(mid)}`);
      await at(1, 'the second picture placed');
      if ((await $('.nx-hand-at').count()) || !(await page.evaluate((api) => document.querySelector('.pic2').src.startsWith(`${api}/api/`), API)) || !/line\.gif$/.test((await look()).pic)) throw new Error('the second picture was not placed by itself');
    } finally {
      await page.unroute(`${API}/api/image`).catch(() => {});
    }
  });

  await step("with the switch off: today's rows, no handle for the weight, a tuning kept without learn, the holder entry as today", async () => {
    const c = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await before(c, { __SL_API: API });
    try {
      const p = await c.newPage();
      watch(p, API, problems);
      await p.goto(`${API}/line-z`);
      await tags(p);
      const $p = inHost(p);
      await $p('.bar').waitFor({ timeout: T(15) });
      if (await p.evaluate(() => window.__stardustLive.ui !== 'now' || !!window.__slNext)) throw new Error("the page is not in today's interface");
      const kept = tunes(p);
      const tid = await request('.hero h1', 'Make it bolder, and its weight too', 2, p);
      // today's rows in today's card, with today's words
      const s = $p('.card:not(.min) .tnr .tnf:not(.words) input.tns').first();
      await s.waitFor({ timeout: T(10) });
      const drawn = await p.evaluate(() => { const r = document.getElementById('stardust-host').shadowRoot; return { rows: r.querySelectorAll('.card .tnr .tnf').length, labels: [...r.querySelectorAll('.card .tnr .tnf label')].map((n) => n.textContent), next: r.querySelectorAll('.nx-tnf, .nx-tn, .nx-card').length }; });
      if (drawn.rows !== 2 || j(drawn.labels) !== j(['Heading size', 'Heading weight']) || drawn.next) throw new Error(`today's rows: ${j(drawn)}`);
      await s.focus();
      await p.keyboard.press('ArrowRight');
      await shows({ size: '59px' }, 'the slider, switch off', p);
      await p.waitForFunction(() => /Tuned by you: font-size 58 → 59px/.test(document.getElementById('stardust-host').shadowRoot.querySelector('.card .tnr .tnd').textContent), null, { timeout: T(5) })
        .catch(() => { throw new Error('today\'s line "Tuned by you: …" is not drawn'); });
      // the handles: "Aa" for the size, none for the weight
      await p.mouse.move(300, 300);
      await p.waitForFunction(() => window.__slHandles().length > 0, null, { timeout: T(10) });
      const hs = await p.evaluate(() => window.__slHandles().map((h) => ({ cls: h.cls, tk: h.tk })));
      if (hs.length !== 1 || !hs[0].tk.endsWith('|font-size') || hs.some((h) => /nx-w/.test(h.cls))) throw new Error(`today's handles: ${j(hs)}`);
      // the tuning is kept without learn, and its sliders carry no "by"
      await p.waitForTimeout(1300);
      const moved = kept.seen.filter((b) => (b.tuners || []).some((x) => x.value !== x.from));
      if (!moved.length || kept.seen.some((b) => 'learn' in b) || kept.seen.some((b) => (b.tuners || []).some((x) => 'by' in x))) throw new Error(`the tunings kept, switch off: ${j(kept.seen.map((b) => ({ learn: b.learn, keys: Object.keys(b), by: (b.tuners || []).map((x) => x.by) })))}`);
      kept.off();
      // words typed in place: the comment made for them holds today's entry (no kind), drawn as an answer, and the result is a toast
      await p.keyboard.press('Escape');
      await typeInPlace('.second p', 'Other words.', p);
      await p.waitForFunction(() => document.querySelector('.second p').textContent === 'Other words.', null, { timeout: T(10) });
      await p.waitForFunction((id) => window.__stardustLive.state.threads.some((t) => t.id !== id && t.entries.some((e) => e.tuners?.length)), tid, { timeout: T(10) });
      const held = await p.evaluate((id) => window.__stardustLive.state.threads.find((t) => t.id !== id).entries.map((e) => ({ author: e.author, kind: e.kind || null, text: e.text })), tid);
      if (j(held) !== j([{ author: 'stardust', kind: null, text: 'Edited on the page.' }])) throw new Error(`switch off, the comment made for the words holds ${j(held)}`);
      if (!(await p.evaluate(() => /Edited on the page\./.test(document.getElementById('stardust-host').shadowRoot.querySelector('.cards').textContent)))) throw new Error('switch off, "Edited on the page." is not drawn as today');
      // a picture dropped: today's two toasts
      await toasts(p);
      await drop('.hero img', 'image/gif', p);
      await p.waitForFunction(() => (window.__nxToasts || []).some((x) => /The image is on the page\./.test(x)), null, { timeout: T(15) })
        .catch(async () => { throw new Error(`switch off, the toasts of a dropped picture: ${j(await toasted(p))}`); });
      const said = await toasted(p);
      if (!said.some((x) => /Placing the image…/.test(x)) || (await $p('.nx-hand-at').count())) throw new Error(`switch off, the toasts of a dropped picture: ${j(said)}`);
    } finally {
      await c.close();
    }
  });
}
