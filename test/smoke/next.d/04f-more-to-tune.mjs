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
// More to tune (docs/NEXT.md, "more to tune"). What the Edit panel offered is folded at the foot of a card's sliders: one line, eight
// groups, the rows that apply to the part. A row touched becomes a slider of the card's set and is set, in one gesture; a keyword is
// a slider of kind choice, measured on the page and kept by proposal/tune. Read through window.__slNext.more(), .tuners(), .panel()
// and .line(), on the page itself, in what is posted and in what the server holds. The page is /more (server.mjs: a heading, a flex
// row with the same padding on its four sides, a title whose quick edit comes late), at an address of its own for each step. The
// last step is today's interface, in a context of its own.
export default async function moreToTune({ browser, page, $, step, open, tags, before, watch, problems, shut, API, T }) {
  const inHost = (p) => (s) => p.locator(`#stardust-host ${s}`);
  const j = (x) => JSON.stringify(x);
  const GROUPS = ['Layout', 'Size', 'Typography', 'Fill', 'Stroke', 'Corner radius', 'Effects', 'Visibility'];
  const FULL = 'This card holds 24 sliders: ask in words for more.';
  const line = () => page.evaluate(() => window.__slNext.line());
  const more = (tid) => page.evaluate((id) => window.__slNext.more(id), tid || null);
  const rows = (tid) => page.evaluate((id) => window.__slNext.tuners(id), tid || null);
  const openId = () => page.evaluate(() => window.__stardustLive.state.open);
  const held = (p = page) => p.evaluate(async (api) => (await (await fetch(`${api}/api/threads?url=${encodeURIComponent(location.href.split('#')[0])}&space=${localStorage.getItem('sl:space')}`)).json()).threads || [], API);
  const css = (sel, prop) => page.evaluate(([s, p]) => getComputedStyle(document.querySelector(s)).getPropertyValue(p), [sel, prop]);
  const shows = async (sel, prop, want, what) => {
    await page.waitForFunction(([s, p, w]) => getComputedStyle(document.querySelector(s)).getPropertyValue(p) === w, [sel, prop, want], { timeout: T(10) })
      .catch(async () => { throw new Error(`${what}: ${sel} has ${prop}: ${await css(sel, prop)}, not ${want}`); });
  };
  const at = async (n, what) => {
    await page.waitForFunction((k) => window.__slNext.line().steps.length === k, n, { timeout: T(15) })
      .catch(async () => { throw new Error(`${what}: the line is not at ${n} steps: ${j(await line())}`); });
  };
  const card = async (ok, what) => {
    const find = async () => (await page.evaluate(() => window.__slNext.panel().cards)).find((c) => c.open) || null;
    const t0 = Date.now();
    let c = await find();
    while (!(c && ok(c)) && Date.now() - t0 < T(10)) {
      await page.waitForTimeout(100);
      c = await find();
    }
    if (!c || !ok(c)) throw new Error(`${what}: the open card reads ${j(c)}`);
    return c;
  };
  const tunes = (p = page) => {
    const seen = [];
    const on = (rq) => { if (rq.method() === 'POST' && new URL(rq.url()).pathname === '/api/proposal/tune') seen.push(rq.postDataJSON()); };
    p.on('request', on);
    return { seen, off: () => p.off('request', on) };
  };
  const fresh = async (address) => {
    await open(page, address);
    await $('.nx-bar').waitFor({ timeout: T(15) });
    await shut();
    await page.mouse.move(720, 12);
    if (!(await page.evaluate(() => window.__stardustLive.state.select))) {
      await page.keyboard.press('v');
      await page.waitForFunction(() => window.__stardustLive.state.select === true, null, { timeout: T(5) });
    }
  };
  const request = async (sel, text, n) => {
    const tid = await page.evaluate(([s, tx]) => window.__slAsk(document.querySelector(s), tx).then((t) => t.id), [sel, text]);
    await page.waitForFunction(([id, k]) => !window.__stardustLive.state.working[id] && window.__slTuners(id).tuners?.length === k, [tid, n], { timeout: T(60) })
      .catch(() => { throw new Error(`"${text}" was not answered with a change and ${n} slider(s)`); });
    return tid;
  };
  const pick = async (sel, dx = 3) => {
    const part = page.locator(sel);
    await part.scrollIntoViewIfNeeded();
    const r = await part.boundingBox();
    await page.mouse.move(r.x + dx, r.y + r.height / 2, { steps: 3 });
    await $('.xchip.ghost').waitFor({ timeout: T(10) });
    await page.mouse.click(r.x + dx, r.y + r.height / 2);
    await page.waitForFunction(() => window.__slNext.ask().at === 'part', null, { timeout: T(10) }).catch(() => { throw new Error(`a click on ${sel} did not bring the ask to the part`); });
  };
  const quick = (w) => page.waitForFunction((x) => window.__slNext.quick() === x, w, { timeout: T(15) }).catch(() => { throw new Error(`the quick edit is not "${w}"`); });
  const nowhere = async () => {
    await page.evaluate(() => document.getElementById('stardust-host').shadowRoot.activeElement?.blur());
    await page.mouse.move(720, 12);
  };
  // the fold of the open card: its line pressed, a group opened, a row by its key
  const fold = () => $('.nx-card.open .nx-mt-h');
  const group = (name) => $(`.nx-card.open .nx-mt-gh[data-g="${name}"]`);
  const row = (key) => $(`.nx-card.open .nx-mt-row[data-k="${key}"]`);
  const openGroup = async (name) => {
    if ((await fold().getAttribute('aria-expanded')) !== 'true') await fold().click();
    if ((await group(name).getAttribute('aria-expanded')) !== 'true') await group(name).click();
    await $(`.nx-card.open .nx-mt-gh[data-g="${name}"][aria-expanded="true"]`).waitFor({ timeout: T(5) });
  };
  const drawn = () => page.evaluate(() => {
    const c = document.getElementById('stardust-host').shadowRoot.querySelector('.nx-card.open');
    const text = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');
    return { folds: c.querySelectorAll('.nx-mt').length, line: text(c.querySelector('.nx-mt-h')), open: c.querySelector('.nx-mt-h')?.getAttribute('aria-expanded'), groups: [...c.querySelectorAll('.nx-mt-gh')].map(text), rows: [...c.querySelectorAll('.nx-mt-row')].map((r) => text(r.querySelector('label'))), after: !!c.querySelector('.nx-tn + .nx-mt-box') };
  });

  await step('the fold under the sliders: one line, eight groups, the rows that apply; a row touched is one step and stands among the sliders; a keyword is a choice, measured and kept', async () => {
    await fresh(`${API}/more`);
    const kept = tunes();
    try {
      const tid = await request('.hero h1', 'Make it bolder', 1);
      await card((x) => x.sliders === 1, 'after the request');
      // one line at the foot of the sliders, folded; its groups in the panel's order; a property that is a slider already has no row
      let d = await drawn();
      if (d.folds !== 1 || d.line !== 'More to tune' || d.open !== 'false' || d.groups.length || !d.after) throw new Error(`the fold at rest: ${j(d)}`);
      let m = await more(tid);
      if (m.open || !m.drawn || j(m.groups.map((g) => g.name)) !== j(GROUPS) || m.groups.some((g) => g.open)) throw new Error(`the fold as the page says it: ${j(m)}`);
      const typo = m.groups.find((g) => g.name === 'Typography').rows.map((r) => r.key);
      const lay = m.groups.find((g) => g.name === 'Layout').rows.map((r) => r.key);
      if (j(typo) !== j(['font-weight', 'line-height', 'letter-spacing', 'color', 'font-family', 'text-align', 'text-transform', 'text-decoration-line'])) throw new Error(`the rows of Typography on a heading whose size is a slider: ${j(typo)}`);
      if (lay.some((k) => /flex|gap|justify|align-items/.test(k)) || !lay.includes('padding-top+padding-right+padding-bottom+padding-left') || !lay.includes('display')) throw new Error(`the rows of Layout on a heading: ${j(lay)}`);
      await fold().click();
      d = await drawn();
      if (d.open !== 'true' || j(d.groups) !== j(GROUPS) || d.rows.length) throw new Error(`the fold opened: ${j(d)}`);
      await openGroup('Typography');
      d = await drawn();
      if (j(d.rows) !== j(['Weight', 'Line height', 'Tracking', 'Colour', 'Font', 'Align', 'Case', 'Line'])) throw new Error(`the rows drawn in Typography: ${j(d.rows)}`);
      await at(1, 'after the request');
      // Weight touched (one step up in its field): one step; it stands among the sliders and has left the fold
      const wf = row('font-weight').locator('input.ein');
      if ((await wf.inputValue()) !== '600') throw new Error(`the Weight row reads ${await wf.inputValue()}, not the page's 600`);
      await wf.click();
      await page.keyboard.press('ArrowUp');
      await shows('.hero h1', 'font-weight', '700', 'Weight touched');
      await nowhere();
      await at(2, 'Weight touched');
      let c = await card((x) => x.sliders === 2, 'Weight touched');
      if (!c.values.some((v) => /Weight.400 → 700/.test(v))) throw new Error(`the weight's line: ${j(c.values)}`);
      let r = await rows(tid);
      if (j(r.map((x) => [x.key.split('|').pop(), x.kind, x.by, x.drawn])) !== j([['font-size', 'number', null, true], ['font-weight', 'number', 'card', true]])) throw new Error(`the sliders after Weight: ${j(r)}`);
      d = await drawn();
      if (d.open !== 'true' || d.rows.includes('Weight') || d.rows.length !== 7) throw new Error(`the fold after Weight: ${j(d)}`);
      // Case set to uppercase: a choice, one step, measured on the page; among the sliders it is a list with its start value in grey
      await row('text-transform').locator('select').selectOption('uppercase');
      await shows('.hero h1', 'text-transform', 'uppercase', 'Case set to uppercase');
      await at(3, 'Case set to uppercase');
      c = await card((x) => x.sliders === 3, 'Case set to uppercase');
      if (!c.values.some((v) => /^Case.none → uppercase$/.test(v))) throw new Error(`the case's line: ${j(c.values)}`);
      r = await rows(tid);
      const ch = r.find((x) => x.key.endsWith('|text-transform'));
      if (!ch || ch.kind !== 'choice' || ch.value !== 'uppercase' || ch.from !== 'none' || ch.off || ch.by !== 'card' || !ch.drawn || ch.label !== 'Case') throw new Error(`the choice among the sliders: ${j(ch)}`);
      const crow = await page.evaluate(() => { const x = document.getElementById('stardust-host').shadowRoot.querySelector('.nx-card.open .nx-tnf.choice'); return x ? { value: x.querySelector('select').value, options: [...x.querySelectorAll('option')].map((o) => o.textContent), from: x.querySelector('.nx-tn-from').textContent, number: !!x.querySelector('input.tns') } : null; });
      if (j(crow) !== j({ value: 'uppercase', options: ['As typed', 'Uppercase', 'Lowercase', 'Capitalised'], from: 'As typed →', number: false })) throw new Error(`the choice's row: ${j(crow)}`);
      // Command-Z and back; then another value chosen in the row among the sliders: one more step
      await nowhere();
      await page.keyboard.press('Meta+z');
      await shows('.hero h1', 'text-transform', 'none', 'Command-Z');
      await page.keyboard.press('Meta+Shift+z');
      await shows('.hero h1', 'text-transform', 'uppercase', 'Shift-Command-Z');
      await $('.nx-card.open .nx-tnf.choice select').selectOption('lowercase');
      await shows('.hero h1', 'text-transform', 'lowercase', 'Lowercase chosen among the sliders');
      await at(4, 'Lowercase chosen');
      // kept: posted with its kind, where the hand was and learn; the server holds it; after a reload it is a slider of the card
      const t0 = Date.now();
      let stored = null;
      while (Date.now() - t0 < T(10)) {
        stored = (await held()).flatMap((t) => t.entries).flatMap((e) => e.tuners || []).find((x) => x.property === 'text-transform') || null;
        if (stored?.value === 'lowercase') break;
        await page.waitForTimeout(200);
      }
      if (!stored || stored.kind !== 'choice' || stored.value !== 'lowercase' || stored.from !== 'none' || stored.by !== 'card') throw new Error(`the choice the server holds: ${j(stored)}`);
      const sent = kept.seen.flatMap((b) => (b.tuners || []).filter((x) => x.kind === 'choice').map((x) => ({ p: x.property, v: x.value, f: x.from, learn: b.learn })));
      if (!sent.length || sent.some((x) => x.p !== 'text-transform' || x.f !== 'none' || x.learn !== true) || sent.at(-1).v !== 'lowercase') throw new Error(`the choice as posted: ${j(sent)}`);
      await open(page, `${API}/more`);
      await $('.nx-bar').waitFor({ timeout: T(15) });
      await page.waitForFunction((id) => window.__stardustLive.state.threads.some((t) => t.id === id), tid, { timeout: T(15) });
      await shows('.hero h1', 'text-transform', 'lowercase', 'after a reload');
      r = await rows(tid);
      const again = r.find((x) => x.key.endsWith('|text-transform'));
      if (r.length !== 3 || again?.kind !== 'choice' || again.value !== 'lowercase' || again.from !== 'none') throw new Error(`the sliders after a reload: ${j(r)}`);
    } finally {
      kept.off();
    }
  });

  await step('a flex row has the flex rows; four equal sides are one row and one step; hidden and back; a card with no sliders takes its set from the fold; 24 is the most', async () => {
    await fresh(`${API}/more-b`);
    // the quick edit on the row, then the fold: Gap, Direction, Wrap, Distribute and Align are there, the padding is one row
    await pick('.band .row', 200);
    await $('.nx-ask .nx-quick:not([hidden])').click();
    await quick('ready');
    await card((x) => x.sliders > 0, 'the row, ready');
    let m = await more();
    const lay = m.groups.find((g) => g.name === 'Layout').rows.map((x) => x.label);
    if (j(lay) !== j(['Gap', 'Padding', 'Margin', 'Display', 'Direction', 'Wrap', 'Distribute', 'Align'])) throw new Error(`the rows of Layout on a flex row: ${j(lay)}`);
    const n0 = (await rows()).length;
    await openGroup('Layout');
    // Padding dragged by its name: its four sides are four sliders, moved together, one step; the comment is made by this first gesture
    const lb = await row('padding-top+padding-right+padding-bottom+padding-left').locator('label').boundingBox();
    await page.mouse.move(lb.x + 10, lb.y + lb.height / 2);
    await page.mouse.down();
    await page.mouse.move(lb.x + 14, lb.y + lb.height / 2, { steps: 4 });
    await page.mouse.up();
    await shows('.band .row', 'padding-left', '12px', 'Padding dragged');
    await shows('.band .row', 'padding-top', '12px', 'Padding dragged');
    await at(1, 'Padding dragged');
    await page.waitForFunction(() => { const st = window.__stardustLive.state; const t = st.threads.find((x) => x.id === st.open); return !!t && !t.draft && t.entries.length === 1 && t.entries[0].kind === 'hand' && !!t.entries[0].proposal; }, null, { timeout: T(15) })
      .catch(() => { throw new Error('the first gesture in the fold did not make the comment and its entry of kind hand'); });
    let r = await rows();
    const pads = r.filter((x) => /\|padding-/.test(x.key));
    if (r.length !== n0 + 4 || pads.length !== 4 || pads.some((x) => x.value !== 12 || x.from !== 8 || x.by !== 'card') || j(pads.map((x) => x.label)) !== j(['Padding top', 'Padding right', 'Padding bottom', 'Padding left'])) throw new Error(`the padding's sliders: ${j(r)}`);
    // Direction: down
    await openGroup('Layout');
    await row('flex-direction').locator('select').selectOption('column');
    await shows('.band .row', 'flex-direction', 'column', 'Direction set');
    await at(2, 'Direction set');
    // hidden, and back with Command-Z
    await openGroup('Visibility');
    await row('shown').locator('select').selectOption('none');
    await shows('.band .row', 'display', 'none', 'Hidden chosen');
    await at(3, 'Hidden chosen');
    await nowhere();
    await page.keyboard.press('Meta+z');
    await shows('.band .row', 'display', 'flex', 'Command-Z after Hidden');
    await page.waitForTimeout(1200);
    // a card with no sliders (a quick edit stopped): the fold stands alone; a row touched makes the comment, its entry and its change
    await page.keyboard.press('Escape');
    await pick('.slow h3');
    await $('.nx-ask .nx-quick:not([hidden])').click();
    await quick('choosing');
    await $('.nx-ask .nx-send').click();
    await quick('idle');
    const alone = await page.evaluate(() => { const c = document.getElementById('stardust-host').shadowRoot.querySelector('.nx-card.open'); return { sliders: c.querySelectorAll('.tnf').length, fold: c.querySelectorAll('.nx-mt').length, own: !!c.querySelector('.nx-mt-box.nx-tn') }; });
    if (j(alone) !== j({ sliders: 0, fold: 1, own: true })) throw new Error(`a card with no sliders: ${j(alone)}`);
    await openGroup('Typography');
    const tf = row('letter-spacing').locator('input.ein');
    await tf.click();
    await tf.fill('2');
    await page.keyboard.press('Enter');
    await shows('.slow h3', 'letter-spacing', '2px', 'Tracking typed');
    await page.waitForFunction(() => { const st = window.__stardustLive.state; const t = st.threads.find((x) => x.id === st.open); return !!t && !t.draft && t.entries.length === 1 && t.entries[0].kind === 'hand' && /^pt/.test(t.entries[0].proposal?.id || ''); }, null, { timeout: T(15) })
      .catch(() => { throw new Error('a row touched on a card with no sliders did not make the comment'); });
    const c = await card((x) => x.sliders === 1 && x.n > 0, 'Tracking typed');
    if (c.grey !== 'By hand.' || !c.values.some((v) => /0px → 2px/.test(v))) throw new Error(`the card after Tracking: ${j({ grey: c.grey, values: c.values })}`);
    await page.waitForTimeout(1200);
    // 24 is the most a set holds: a full one takes no more, and the card says so under its sliders
    await page.evaluate(() => {
      const st = window.__stardustLive.state;
      const e = st.threads.find((x) => x.id === st.open).entries.find((x) => x.tuners?.length);
      const one = e.tuners[0];
      for (let i = 0; e.tuners.length < 24; i += 1) e.tuners.push({ ...one, label: `Filler ${i}`, selector: `${one.selector}:not(.filler-${i})`, off: true, value: one.from });
    });
    await openGroup('Typography');
    await row('text-transform').locator('select').selectOption('uppercase');
    const full = await card((x) => x.said.length > 0, 'a full set');
    r = await rows();
    if (j(full.said) !== j([FULL]) || r.length !== 24 || r.some((x) => x.kind === 'choice') || (await css('.slow h3', 'text-transform')) !== 'none') throw new Error(`a full set: ${j({ said: full.said, n: r.length })}`);
  });

  await step('after its review: a track of the fold dragged, and one stepped with an arrow key: the value moves, the row stands among the sliders, and nothing throws on the page', async () => {
    await fresh(`${API}/more-d`);
    const tid = await request('.hero h1', 'Make it bolder', 1);
    await card((x) => x.sliders === 1, 'after the request');
    await openGroup('Typography');
    const wrong = problems.length;
    // Tracking's track dragged to the right: one gesture, one step
    const tb = await row('letter-spacing').locator('input.tns').boundingBox();
    await page.mouse.move(tb.x + tb.width * 0.25, tb.y + tb.height / 2);
    await page.mouse.down();
    await page.mouse.move(tb.x + tb.width * 0.6, tb.y + tb.height / 2, { steps: 6 });
    await page.mouse.up();
    await page.waitForFunction(() => parseFloat(getComputedStyle(document.querySelector('.hero h1')).letterSpacing) > 2, null, { timeout: T(10) }).catch(async () => { throw new Error(`the track dragged: letter-spacing is ${await css('.hero h1', 'letter-spacing')}`); });
    await at(2, 'a track dragged');
    await card((x) => x.sliders === 2 && x.values.some((v) => /^Letter spacing.0px → /.test(v)), 'a track dragged');
    let r = await rows(tid);
    if (!r.some((x) => x.key.endsWith('|letter-spacing') && x.drawn && x.by === 'card' && x.value > 2)) throw new Error(`the sliders after the track: ${j(r)}`);
    if (problems.length > wrong) throw new Error(`a track dragged in the fold: ${j(problems.slice(wrong))}`);
    // Line height's track stepped with the arrow key: one gesture, one step
    await row('line-height').locator('input.tns').focus();
    await page.keyboard.press('ArrowRight');
    await page.waitForFunction(() => { const cs = getComputedStyle(document.querySelector('.hero h1')); return Math.abs(parseFloat(cs.lineHeight) / parseFloat(cs.fontSize) - 1.25) < 0.01; }, null, { timeout: T(10) }).catch(async () => { throw new Error(`the track stepped: line-height is ${await css('.hero h1', 'line-height')}`); });
    await at(3, 'a track stepped');
    await card((x) => x.sliders === 3, 'a track stepped');
    r = await rows(tid);
    if (!r.some((x) => x.key.endsWith('|line-height') && x.drawn && x.value === 1.25 && x.from === 1.2)) throw new Error(`the sliders after the key: ${j(r)}`);
    const d = await drawn();
    if (d.rows.includes('Tracking') || d.rows.includes('Line height')) throw new Error(`the fold after the two tracks: ${j(d.rows)}`);
    await page.waitForTimeout(900);
    if (problems.length > wrong) throw new Error(`a track stepped in the fold: ${j(problems.slice(wrong))}`);
  });

  await step('after its review: a part hidden by its only slider and shown again, by the list and by Command-Z, where its own display is not one the server keeps: nothing is refused, and it is shown after a reload', async () => {
    const answers = [];
    const onAnswer = (rs) => { if (new URL(rs.url()).pathname === '/api/proposal/tune') answers.push(rs.status()); };
    page.on('response', onAnswer);
    const stored = async () => { const e = (await held()).flatMap((t) => t.entries).find((x) => x.kind === 'hand') || null; return e ? { tuners: (e.tuners || []).map((x) => `${x.property}:${x.from}>${x.value}`), css: (e.proposal?.ops || []).map((o) => o.css || '').join(' ') } : null; };
    const until = async (ok, what) => {
      const t0 = Date.now();
      let got = await stored();
      while (!ok(got) && Date.now() - t0 < T(10)) {
        await page.waitForTimeout(200);
        got = await stored();
      }
      if (!ok(got)) throw new Error(`${what}: the server holds ${j(got)}`);
      return got;
    };
    // a list item, on a card with no sliders (a quick edit that the server refused): hidden from the fold, and kept so
    const hide = async (address) => {
      await fresh(address);
      await page.route(`${API}/api/tune/offer`, (rt) => rt.fulfill({ status: 401, contentType: 'application/json', body: JSON.stringify({ error: 'passcode' }) }));
      await pick('.nav li.one', 40);
      await $('.nx-ask .nx-quick:not([hidden])').click();
      await card((x) => !!x.grey && !x.live.length && x.sliders === 0, 'the item\'s card');
      await page.unroute(`${API}/api/tune/offer`);
      if ((await css('.nav li.one', 'display')) !== 'list-item') throw new Error('the item is not a list item');
      await openGroup('Visibility');
      await row('shown').locator('select').selectOption('none');
      await shows('.nav li.one', 'display', 'none', 'Hidden chosen');
      await until((x) => !!x && x.tuners.join() === 'display:list-item>none' && /display:\s*none/.test(x.css), 'hidden, kept');
    };
    const shownAgain = async (address, how) => {
      await shows('.nav li.one', 'display', 'list-item', how);
      const c = await card((x) => x.sliders === 0, how);
      if (c.said.some((x) => /Not kept/.test(x))) throw new Error(`${how}: the card says ${j(c.said)}`);
      // what is kept: no slider, and a change that no longer hides the part; nothing was refused
      await until((x) => !!x && !x.tuners.length && !/display/.test(x.css), how);
      if (answers.some((st) => st >= 400)) throw new Error(`${how}: the server refused a keep: ${j(answers)}`);
      await open(page, address);
      await $('.nx-bar').waitFor({ timeout: T(15) });
      await page.waitForFunction(() => window.__stardustLive.state.threads.length > 0, null, { timeout: T(15) });
      await page.waitForTimeout(500);
      if ((await css('.nav li.one', 'display')) !== 'list-item') throw new Error(`${how}: after a reload the item's display is ${await css('.nav li.one', 'display')}`);
    };
    try {
      await hide(`${API}/more-e`);
      await $('.nx-card.open .nx-tnf.choice select').selectOption('list-item');
      await shownAgain(`${API}/more-e`, 'shown again by the list');
      await hide(`${API}/more-f`);
      await nowhere();
      await page.keyboard.press('Meta+z');
      await shownAgain(`${API}/more-f`, 'shown again by Command-Z');
    } finally {
      page.off('response', onAnswer);
    }
  });

  await step('no fold while the card shows its part as it was', async () => {
    await fresh(`${API}/more-c`);
    await request('.hero h1', 'Make it bolder', 1);
    await card((x) => x.sliders === 1, 'after the request');
    if ((await drawn()).folds !== 1) throw new Error('the card has no fold');
    await $('.nx-card.open [data-nx="compare"]').click();
    await page.waitForFunction(() => !document.getElementById('stardust-host').shadowRoot.querySelector('.nx-card.open .nx-mt'), null, { timeout: T(5) }).catch(() => { throw new Error('the fold stays while Compare is lit'); });
    if ((await more()) !== null) throw new Error(`while Compare is lit the fold says ${j(await more())}`);
    await $('.nx-card.open [data-nx="compare"]').click();
    await $('.nx-card.open .nx-mt').waitFor({ timeout: T(5) });
  });

  await step("with the switch off: no fold and no choice is made; a choice already kept has no row in today's card, is built as a keyword and stays kept", async () => {
    const c = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await before(c, { __SL_API: API });
    try {
      const p = await c.newPage();
      watch(p, API, problems);
      await p.goto(`${API}/more-z`);
      await tags(p);
      const $p = inHost(p);
      await $p('.bar').waitFor({ timeout: T(15) });
      if (await p.evaluate(() => window.__stardustLive.ui !== 'now' || !!window.__slNext)) throw new Error("the page is not in today's interface");
      const kept = tunes(p);
      const tid = await p.evaluate(() => window.__slAsk(document.querySelector('.hero h1'), 'Make it bolder').then((t) => t.id));
      await p.waitForFunction((id) => !window.__stardustLive.state.working[id] && window.__slTuners(id).tuners?.length === 1, tid, { timeout: T(60) });
      const sl = $p('.card:not(.min) .tnr .tnf:not(.words) input.tns').first();
      await sl.waitFor({ timeout: T(10) });
      const seen = await p.evaluate(() => { const r = document.getElementById('stardust-host').shadowRoot; return { next: r.querySelectorAll('.nx-mt, .nx-mt-box, .nx-ch, .nx-tnf').length, said: /More to tune/.test(r.textContent) }; });
      if (seen.next || seen.said) throw new Error(`today's interface draws something of the fold: ${j(seen)}`);
      if (kept.seen.some((b) => (b.tuners || []).some((x) => x.kind === 'choice'))) throw new Error('a choice was posted with the switch off');
      // today's shared code reads and measures a keyword as a keyword (a choice kept while the switch was on must not break a card)
      const built = await p.evaluate(() => {
        const tn = { label: 'Case', selector: '.hero h1', property: 'text-transform', kind: 'choice', unit: '', min: 0, max: 0, step: 0, value: 'uppercase', from: 'none' };
        const filled = window.__slTuneFill({ label: 'Case', selector: '.hero h1', property: 'text-transform', kind: 'choice', unit: '', min: 0, max: 0, step: 0, value: null, from: null });
        const r = window.__slTuneCheck([], [tn], true);
        const shown = getComputedStyle(document.querySelector('.hero h1')).textTransform;
        window.__slTuneDrop(r.id);
        return { filled: filled && { value: filled.value, from: filled.from }, off: r.off, css: /text-transform:\s*uppercase/.test(r.css), shown, after: getComputedStyle(document.querySelector('.hero h1')).textTransform };
      });
      if (j(built) !== j({ filled: { value: 'none', from: 'none' }, off: [], css: true, shown: 'uppercase', after: 'none' })) throw new Error(`a keyword built by today's code: ${j(built)}`);
      // a choice in the card's set (as one kept with the switch on would be): no row for it; another slider moved builds it too, and it is posted back as it is
      await p.evaluate((id) => {
        const t = window.__stardustLive.state.threads.find((x) => x.id === id);
        t.entries.find((e) => e.tuners?.length).tuners.push({ label: 'Case', selector: '.hero h1', property: 'text-transform', kind: 'choice', unit: '', min: 0, max: 0, step: 0, why: '', value: 'uppercase', from: 'none' });
      }, tid);
      await sl.focus();
      await p.keyboard.press('ArrowRight');
      await p.waitForFunction(() => { const cs = getComputedStyle(document.querySelector('.hero h1')); return cs.fontSize === '59px' && cs.textTransform === 'uppercase'; }, null, { timeout: T(10) })
        .catch(async () => { throw new Error(`a slider moved beside a kept choice: ${j(await p.evaluate(() => { const cs = getComputedStyle(document.querySelector('.hero h1')); return [cs.fontSize, cs.textTransform]; }))}`); });
      const card0 = await p.evaluate(() => { const r = document.getElementById('stardust-host').shadowRoot; return { rows: r.querySelectorAll('.card .tnr .tnf').length, lists: r.querySelectorAll('.card select, .nx-ch').length, tuned: r.querySelector('.card .tnr .tnd')?.textContent || '' }; });
      if (card0.rows !== 1 || card0.lists || !/text-transform none → uppercase/.test(card0.tuned)) throw new Error(`today's card beside a kept choice: ${j(card0)}`);
      const t0 = Date.now();
      let stored = [];
      while (Date.now() - t0 < T(10)) {
        stored = (await held(p)).flatMap((t) => t.entries).flatMap((e) => e.tuners || []);
        if (stored.some((x) => x.property === 'font-size' && x.value === 59)) break;
        await p.waitForTimeout(200);
      }
      const ch = stored.find((x) => x.property === 'text-transform');
      if (!ch || ch.kind !== 'choice' || ch.value !== 'uppercase' || ch.off) throw new Error(`the kept choice after today's save: ${j(stored)}`);
    } finally {
      await c.close();
    }
  });
}
