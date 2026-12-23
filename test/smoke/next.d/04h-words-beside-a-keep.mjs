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
// Step 4, by hand on two parts at once (docs/NEXT.md, "by hand, one at a time"). A slider's keep goes to the server 700 ms after the
// gesture. Words typed in place on another part make a comment of their own. The server keeps a page's comments as one record: a
// request reads the record, changes its comment and writes the record back. Two such requests under way at once, and the one that
// writes last writes the record as it read it: what the other wrote is gone. So words typed while a keep was on its way were lost:
// at once (the new comment was no longer there when its entry was added) or after a reload (the comment went with the keep's write).
// Here the store is made slow to write for one request (/smoke/hold, server.mjs), so that the two overlap on every run. Each step
// has a page of its own (/line-a, /line-a1 to /line-a8).
export default async function wordsBesideAKeep({ page, step, open, API, T }) {
  const inHost = (s) => page.locator(`#stardust-host ${s}`);
  const j = (x) => JSON.stringify(x);
  const WORDS = 'Other words here';
  // (a step that fails does not stop the ones after it: each has a page of its own)
  const run = async (label, fn) => {
    await step(label, fn).catch(() => {});
  };
  const holdWrites = async (route, ms, n = 1) => {
    const r = await fetch(`${API}/smoke/hold?route=${encodeURIComponent(route)}&key=threads:&ms=${ms}&n=${n}`);
    if (!r.ok) throw new Error(`the server did not take the hold: ${r.status}`);
  };
  // the page with one comment on its heading, answered by the fake with a change and a slider; its card open
  const start = async (address) => {
    await open(page, address);
    await inHost('.nx-bar').waitFor({ timeout: T(15) });
    const tid = await page.evaluate(([s, tx]) => window.__slAsk(document.querySelector(s), tx).then((t) => t.id), ['.hero h1', 'Make this heading larger']);
    await page.waitForFunction((id) => !window.__stardustLive.state.working[id] && !!window.__slTuners(id).tuners?.length, tid, { timeout: T(60) })
      .catch(() => { throw new Error('the request was not answered with a change and its slider'); });
    await page.waitForTimeout(1200);
    return tid;
  };
  // the slider of the open card, one step to the right (one gesture: its keep is posted 700 ms later)
  const slide = async () => {
    const s = inHost(':is(.nx-card.open, .card:not(.min)) .tnf:not(.words) input.tns').first();
    await s.waitFor({ timeout: T(10) });
    await s.focus();
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Escape');
  };
  const typeInPlace = async (sel, words) => {
    if (!(await page.evaluate(() => { const st = window.__stardustLive.state; return st.select || st.comments; }))) {
      await page.mouse.move(720, 40);
      await page.keyboard.press('v');
      await page.waitForFunction(() => window.__stardustLive.state.select, null, { timeout: T(5) });
    }
    await page.locator(sel).dblclick();
    await page.waitForFunction((s) => document.querySelector(s).isContentEditable, sel, { timeout: T(5) }).catch(() => { throw new Error(`a double click on ${sel} did not make its words editable in place`); });
    await page.keyboard.type(words);
    await page.keyboard.press('Enter');
  };
  // every POST to the API from here on, by route
  const posts = () => {
    const seen = [];
    const on = (rq) => { if (rq.method() === 'POST' && rq.url().startsWith(`${API}/api/`)) seen.push(new URL(rq.url()).pathname.slice(5)); };
    page.on('request', on);
    return { seen, count: (route) => seen.filter((x) => x === route).length, off: () => page.off('request', on) };
  };
  const entryOf = (e) => `${e.author}${e.kind ? `/${e.kind}` : ''}${e.tuners?.length ? `[${e.tuners.map((x) => x.kind || x.property).join(',')}]` : ''}`;
  const look = () => page.evaluate((src) => {
    const of = new Function('e', `return (${src})(e)`);
    const st = window.__stardustLive.state;
    return {
      words: document.querySelector('.second h2').textContent,
      size: getComputedStyle(document.querySelector('.hero h1')).fontSize,
      comments: st.threads.map((t) => `${t.draft ? 'draft' : 'kept'}: ${(t.entries || []).map(of).join(' ')}`),
      steps: window.__slNext.line().steps.map((s) => s.kind).join(' '),
    };
  }, entryOf.toString());
  // the page again, as the server holds it
  const again = async (address, tid) => {
    await open(page, address);
    await inHost('.nx-bar').waitFor({ timeout: T(15) });
    await page.waitForFunction((id) => window.__stardustLive.state.threads.some((t) => t.id === id), tid, { timeout: T(15) });
    await page.waitForTimeout(1200);
    return look();
  };
  // what must hold after the two gestures, and after a reload
  const holds = async (address, tid, p, size, what) => {
    await page.waitForFunction((w) => document.querySelector('.second h2').textContent === w && window.__slNext.line().steps.length === 3, WORDS, { timeout: T(12) })
      .catch(async () => { throw new Error(`${what}: the words are not on the page with their step: ${j(await look())}; posted ${j(p.seen)}`); });
    // (the words' own keep, 700 ms after them, and the slow write: both are over before the page is read again)
    await page.waitForTimeout(4500);
    const now = await look();
    if (p.count('threads') !== 1 || p.count('thread/add') !== 1) throw new Error(`${what}: one comment is made with one entry by hand; posted ${j(p.seen)}`);
    if (now.words !== WORDS || now.steps !== 'change hand hand' || now.comments.length !== 2 || now.comments[1] !== 'kept: stardust/hand[text]') throw new Error(`${what}: ${j(now)}`);
    const after = await again(address, tid);
    if (after.words !== WORDS || after.comments.length !== 2 || after.comments[1] !== 'kept: stardust/hand[text]') throw new Error(`${what}, after a reload the words are ${after.words === WORDS ? 'there' : 'gone'}: ${j(after)}`);
    if (after.size !== size) throw new Error(`${what}, after a reload the heading is ${after.size}, not the ${size} the slider left`);
  };

  await run("words typed on another part while a slider's keep is being written are there after a reload", async () => {
    const address = `${API}/line-a`;
    const tid = await start(address);
    const p = posts();
    try {
      await holdWrites('proposal/tune', 2500);
      const kept = page.waitForRequest((rq) => rq.url() === `${API}/api/proposal/tune`, { timeout: T(10) });
      await slide();
      const size = (await look()).size;
      await kept;
      await typeInPlace('.second h2', WORDS);
      await holds(address, tid, p, size, 'the keep written 2.5 s late');
    } finally {
      p.off();
    }
  });

  await run("words typed on another part while a slider's keep is being written are not lost at once", async () => {
    const address = `${API}/line-a1`;
    const tid = await start(address);
    const p = posts();
    // (the entry by hand reaches the server after the keep's late write: the comment must still be there)
    await page.route(`${API}/api/thread/add`, async (r) => { await new Promise((ok) => { setTimeout(ok, 2500); }); await r.continue().catch(() => {}); });
    try {
      await holdWrites('proposal/tune', 1500);
      const kept = page.waitForRequest((rq) => rq.url() === `${API}/api/proposal/tune`, { timeout: T(10) });
      await slide();
      const size = (await look()).size;
      await kept;
      await typeInPlace('.second h2', WORDS);
      await holds(address, tid, p, size, 'the keep written 1.5 s late, the entry by hand sent after it');
    } finally {
      await page.unroute(`${API}/api/thread/add`);
      p.off();
    }
  });

  // A write that hangs for 10 s: the words typed meanwhile stay in sight, the toolbar's line says a change is waiting (from
  // the first second of waiting: the steps below hold when), and the comment is made when the write before it is answered,
  // not by a clock
  await run("words typed while a slider's keep hangs for 10 s stay in sight, the line says they wait, and they are kept", async () => {
    const address = `${API}/line-a3`;
    const tid = await start(address);
    const p = posts();
    try {
      await holdWrites('proposal/tune', 10000);
      const kept = page.waitForRequest((rq) => rq.url() === `${API}/api/proposal/tune`, { timeout: T(10) });
      await slide();
      const size = (await look()).size;
      await kept;
      await typeInPlace('.second h2', WORDS);
      await page.waitForTimeout(1500);
      const waiting = await look();
      if (waiting.words !== WORDS || p.count('threads')) throw new Error(`while the keep hangs the heading shows ${j(waiting.words)} (the typed words must stay in sight), and ${p.count('threads')} comment was made beside it`);
      await page.waitForFunction(() => window.__slNext.bar().words === 'A change by hand is waiting.', null, { timeout: T(9) })
        .catch(async () => { throw new Error(`9 s after the words the toolbar's line does not say that a change waits: ${j(await page.evaluate(() => window.__slNext.bar().words))}; posted ${j(p.seen)}`); });
      await holds(address, tid, p, size, 'the keep written 10 s late');
    } finally {
      p.off();
    }
  });

  // every write by hand from here on (a keep, a comment made, an entry added): when it left, when it was answered or failed,
  // and whether one left while another was under way
  const WAITS = 'A change by hand is waiting.';
  const writes = () => {
    const t0 = Date.now();
    const sent = [];
    const over = [];
    const flying = new Set();
    const route = (rq) => new URL(rq.url()).pathname.slice(5);
    const mine = (rq) => rq.method() === 'POST' && rq.url().startsWith(`${API}/api/`) && /^(proposal\/tune|threads|thread\/add)$/.test(route(rq));
    const on = (rq) => {
      if (!mine(rq)) return;
      sent.push(route(rq));
      if (flying.size) over.push(`${route(rq)} left after ${Date.now() - t0} ms while ${[...flying].map(route).join(', ')} was under way`);
      flying.add(rq);
    };
    const done = (rq) => { flying.delete(rq); };
    page.on('request', on);
    page.on('requestfinished', done);
    page.on('requestfailed', done);
    return { sent, over, since: () => Date.now() - t0, off: () => { page.off('request', on); page.off('requestfinished', done); page.off('requestfailed', done); } };
  };
  // the hold the server was given is taken (the held request has reached its write): another can be given
  const holdTaken = async () => {
    for (let i = 0; i < 50; i += 1) {
      const left = await fetch(`${API}/smoke/hold?peek`).then((r) => r.json());
      if (!left.n) return;
      await page.waitForTimeout(100);
    }
    throw new Error('the held write was never reached');
  };
  const bar = () => page.evaluate(() => window.__slNext.bar().words);
  // the changes of words that are on, in the order they came on
  const typed = () => page.evaluate(() => Object.values(window.__slPatches).filter((r) => (r.patch?.ops || []).some((o) => o.op === 'content')).sort((a, b) => a.n - b.n).map((r) => r.id));

  // Words typed twice into one heading while the first still waits for its turn. The second words stay in sight until their own
  // change comes on, the line says that a change waits for as long as one does (and from the first second), and the first change
  // keeps the page's own words as what the heading held: with both changes off the heading reads them again
  await run('words typed twice into one heading while a keep hangs: the second words stay in sight, the line says a change waits until the last has its turn, and with both off the heading reads its own words', async () => {
    const address = `${API}/line-a4`;
    const tid = await start(address);
    const own = (await look()).words;
    const w = writes();
    const bad = [];
    try {
      await holdWrites('proposal/tune', 6000);
      const kept = page.waitForRequest((rq) => rq.url() === `${API}/api/proposal/tune`, { timeout: T(10) });
      await slide();
      await kept;
      // (the two comments' own writes take 2.5 s each: the second words wait on while the first change is on)
      await holdTaken();
      await holdWrites('threads', 2500, 2);
      await typeInPlace('.second h2', 'First words');
      const entered = Date.now();
      await page.waitForTimeout(400);
      await typeInPlace('.second h2', 'Second words');
      await page.waitForFunction((s) => window.__slNext.bar().words === s, WAITS, { timeout: Math.max(1, 3000 - (Date.now() - entered)) })
        .catch(async () => { bad.push(`3 s after the first words the line does not say that a change waits: ${j(await bar())}`); });
      const both = await look();
      if (both.words !== 'Second words' || w.sent.includes('threads')) bad.push(`while both wait the heading shows ${j(both.words)}, and ${w.sent.filter((x) => x === 'threads').length} comment was made beside the keep`);
      // the keep is answered and the first words have their turn (their comment is being made, slowly): the second words
      // still wait behind it, so the line still says so
      const t0 = Date.now();
      while (!w.sent.includes('threads') && Date.now() - t0 < T(12)) await page.waitForTimeout(50);
      const turn = await page.evaluate(() => ({ words: document.querySelector('.second h2').textContent, bar: window.__slNext.bar().words, on: Object.values(window.__slPatches).filter((r) => (r.patch?.ops || []).some((o) => o.op === 'content')).length }));
      if (!w.sent.includes('threads') || turn.on) bad.push(`the first words' turn was not seen: sent ${j(w.sent)}, ${turn.on} changes of words on`);
      else if (turn.words !== 'Second words' || turn.bar !== WAITS) bad.push(`with the first words' comment being made and the second words waiting behind it, the heading shows ${j(turn.words)} and the line says ${j(turn.bar)}`);
      // the first words' change is on, the second words are no change yet
      await page.waitForFunction(() => Object.values(window.__slPatches).some((r) => (r.patch?.ops || []).some((o) => o.op === 'content')), null, { timeout: T(15) })
        .catch(() => { throw new Error(`the first words never became a change; sent ${j(w.sent)}`); });
      const mid = await page.evaluate(() => ({ words: document.querySelector('.second h2').textContent, on: Object.values(window.__slPatches).filter((r) => (r.patch?.ops || []).some((o) => o.op === 'content')).length }));
      if (mid.on !== 1) bad.push(`the moment between the two changes was not seen: ${mid.on} changes of words are on`);
      else if (mid.words !== 'Second words') bad.push(`with the first change on and the second words not kept yet, the heading shows ${j(mid.words)}`);
      await page.waitForFunction(() => Object.values(window.__slPatches).filter((r) => (r.patch?.ops || []).some((o) => o.op === 'content')).length === 2, null, { timeout: T(15) })
        .catch(() => { throw new Error(`the second words never became a change; sent ${j(w.sent)}`); });
      // (the words' own keeps, 700 ms after them)
      await page.waitForTimeout(2500);
      const end = await look();
      const line = await bar();
      if (end.words !== 'Second words' || line === WAITS) bad.push(`settled, the heading shows ${j(end.words)} and the line says ${j(line)}`);
      if (w.over.length) bad.push(`a write by hand left beside another: ${j(w.over)}`);
      // both changes of words off, last first: what the heading held before any of them
      const ids = await typed();
      const off = await page.evaluate((list) => {
        for (const id of [...list].reverse()) window.__stardustLive.removePatch(id);
        return document.querySelector('.second h2').textContent;
      }, ids);
      if (off !== own) bad.push(`with both changes off the heading reads ${j(off)}, not its own words ${j(own)}`);
      const after = await again(address, tid);
      if (after.words !== 'Second words') bad.push(`after a reload the heading reads ${j(after.words)}: ${j(after.comments)}`);
      if (bad.length) throw new Error(bad.join(' || '));
    } finally {
      w.off();
    }
  });

  // Words typed twice, and the first change taken off while the second words still wait. The second words stay in sight;
  // their change, when its turn comes, starts from what the heading holds by then (its own words: the first change is off);
  // with every change of words off the heading reads its own words
  await run('words typed twice, the first change taken off while the second words still wait: they stay in sight, and with every change of words off the heading reads its own words', async () => {
    const address = `${API}/line-a7`;
    await start(address);
    const own = (await look()).words;
    const w = writes();
    const bad = [];
    const on = () => Object.values(window.__slPatches).filter((r) => (r.patch?.ops || []).some((o) => o.op === 'content')).length;
    try {
      await holdWrites('proposal/tune', 5000);
      const kept = page.waitForRequest((rq) => rq.url() === `${API}/api/proposal/tune`, { timeout: T(10) });
      await slide();
      await kept;
      await holdTaken();
      await holdWrites('threads', 2500, 2);
      await typeInPlace('.second h2', 'First words');
      await page.waitForTimeout(400);
      await typeInPlace('.second h2', 'Second words');
      await page.waitForFunction(on, null, { timeout: T(15) }).catch(() => { throw new Error(`the first words never became a change; sent ${j(w.sent)}`); });
      const first = (await typed())[0];
      await page.evaluate((id) => window.__stardustLive.removePatch(id), first);
      // (read in a task of its own: what a person sees after the change went off)
      const after = await page.evaluate((fn) => ({ words: document.querySelector('.second h2').textContent, on: new Function(`return (${fn})()`)() }), on.toString());
      if (after.on) bad.push(`the moment after the first change went off was not seen: ${after.on} changes of words are on`);
      else if (after.words !== 'Second words') bad.push(`right after the first change went off the heading shows ${j(after.words)}: the second words wait and must stay in sight`);
      await page.waitForFunction(on, null, { timeout: T(15) }).catch(() => { throw new Error(`the second words never became a change; sent ${j(w.sent)}`); });
      await page.waitForTimeout(2500);
      const end = await page.evaluate(() => ({ words: document.querySelector('.second h2').textContent, was: Object.values(window.__slPatches).filter((r) => (r.patch?.ops || []).some((o) => o.op === 'content')).map((r) => { const d = document.createElement('div'); d.append(...(r.content[0].kids || []).map((n) => n.cloneNode(true))); return r.content[0].kids ? d.textContent : r.content[0].html; }) }));
      if (end.words !== 'Second words' || j(end.was) !== j([own])) bad.push(`settled, the heading shows ${j(end.words)}, and its change keeps ${j(end.was)} as what the heading held before it (its own words: ${j(own)})`);
      const off = await page.evaluate((list) => {
        for (const id of [...list].reverse()) window.__stardustLive.removePatch(id);
        return document.querySelector('.second h2').textContent;
      }, await typed());
      if (off !== own) bad.push(`with every change of words off the heading reads ${j(off)}, not its own words ${j(own)}`);
      if (w.over.length) bad.push(`a write by hand left beside another: ${j(w.over)}`);
      if (bad.length) throw new Error(bad.join(' || '));
    } finally {
      w.off();
    }
  });

  // The page hidden while typed words wait, and shown again (as a page that comes back from the browser's own keep of it:
  // the two events are made here, the smoke has no such keep). No turn starts while the page is hidden; the words stay in
  // sight and the line says that they wait; when the page is shown again the turns go on, and the words are kept
  await run('the page hidden while typed words wait, then shown again: no comment is made meanwhile, the words stay in sight with the line, and they are kept when the page is back', async () => {
    const address = `${API}/line-a8`;
    const tid = await start(address);
    const w = writes();
    const bad = [];
    try {
      await holdWrites('proposal/tune', 4000);
      const kept = page.waitForRequest((rq) => rq.url() === `${API}/api/proposal/tune`, { timeout: T(10) });
      await slide();
      const size = (await look()).size;
      await kept;
      await typeInPlace('.second h2', WORDS);
      await page.waitForTimeout(1000);
      await page.evaluate(() => { window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true })); });
      // the held keep is answered while the page is hidden
      await page.waitForTimeout(Math.max(0, 6500 - w.since()));
      const hidden = { words: (await look()).words, line: await bar(), made: w.sent.filter((x) => x !== 'proposal/tune') };
      if (hidden.made.length) bad.push(`while the page was hidden ${j(hidden.made)} was sent`);
      if (hidden.words !== WORDS || hidden.line !== WAITS) bad.push(`while the page was hidden, the keep answered: the heading shows ${j(hidden.words)}, the line says ${j(hidden.line)}`);
      await page.evaluate(() => { window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })); });
      await page.waitForFunction((s) => document.querySelector('.second h2').textContent === s && Object.values(window.__slPatches).some((r) => (r.patch?.ops || []).some((o) => o.op === 'content')), WORDS, { timeout: T(10) })
        .catch(async () => { bad.push(`after the page was shown again the words did not become a change: the heading shows ${j((await look()).words)}; sent ${j(w.sent)}`); });
      await page.waitForTimeout(2500);
      if (await bar() === WAITS) bad.push('settled, the line still says that a change waits');
      if (w.over.length) bad.push(`a write by hand left beside another: ${j(w.over)}`);
      const after = await again(address, tid);
      if (after.words !== WORDS || after.size !== size) bad.push(`after a reload the heading reads ${j(after.words)} and the first heading is ${after.size} (the slider left ${size}): ${j(after.comments)}`);
      if (bad.length) throw new Error(bad.join(' || '));
    } finally {
      w.off();
    }
  });

  // The page left while typed words wait for their turn. The line says that they wait within a second or two; a save's plan
  // asked for meanwhile says that they are not in it; and as the page goes no turn starts: no comment is made that the page
  // would never fill
  await run('the page left while typed words wait: the line says they wait, a save\'s plan says they are not in it, and no comment is made as the page goes', async () => {
    const address = `${API}/line-a5`;
    const tid = await start(address);
    const own = (await look()).words;
    await page.evaluate(() => window.Stardust.use({ name: 'smoke-hand-plan', setup: (kit) => { window.__pgKit = kit; return {}; } }));
    await page.waitForFunction(() => !!window.__pgKit, null, { timeout: T(5) });
    const w = writes();
    const bad = [];
    try {
      await holdWrites('proposal/tune', 6000);
      const kept = page.waitForRequest((rq) => rq.url() === `${API}/api/proposal/tune`, { timeout: T(10) });
      await slide();
      await kept;
      await typeInPlace('.second h2', WORDS);
      const entered = Date.now();
      await page.waitForFunction((s) => window.__slNext.bar().words === s, WAITS, { timeout: 2500 })
        .catch(async () => { bad.push(`2.5 s after the words the line does not say that a change waits: ${j(await bar())}`); });
      const said = Date.now() - entered;
      const plan = await page.evaluate(() => {
        const pl = window.__pgKit.plan({ patches: window.__slShown() });
        const out = { shows: document.querySelector('.second h2').textContent, left: pl.left, by: pl.leftBy || null, holds: JSON.stringify(pl.code).includes('Other words here') };
        window.__pgKit.planDone();
        return out;
      });
      // (the plan's other line is of the page's first change, a rule on a page that has no blocks)
      const at = plan.left.findIndex((l) => /by hand/.test(l));
      const it = plan.by?.[at] || {};
      if (plan.shows !== WORDS) bad.push(`while they wait the heading shows ${j(plan.shows)}`);
      if (plan.holds) bad.push('the plan holds the words that are not kept yet');
      else if (at < 0 || !plan.left[at].includes(WORDS) || plan.by?.length !== plan.left.length || it.line !== plan.left[at] || it.id !== null || it.what !== 'words typed by hand' || !/wait/.test(it.why)) bad.push(`a save's plan asked for while the words wait does not hold them, and says: left ${j(plan.left)}, the items ${j(plan.by)}`);
      // the page goes
      const before = w.sent.length;
      await open(page, address);
      await inHost('.nx-bar').waitFor({ timeout: T(15) });
      await page.waitForTimeout(1500);
      const going = w.sent.slice(before).filter((x) => x !== 'proposal/tune');
      if (going.length) bad.push(`as the page went, ${j(going)} was sent (the words had waited ${said} ms)`);
      // the held keep's write is over: the page as the server holds it
      await page.waitForTimeout(Math.max(0, 7500 - w.since()));
      const after = await again(address, tid);
      if (after.words !== own || after.comments.length !== 1) bad.push(`after the held write and a reload the heading reads ${j(after.words)}, the comments are ${j(after.comments)}`);
      if (bad.length) throw new Error(bad.join(' || '));
    } finally {
      w.off();
    }
  });

  // A new comment's own write that takes longer than its request waits (20 s). The card says at 20 s that the request did not
  // go, and the old words come back. The turn still ends only when that request is answered: the slider's keep and the words
  // typed on another part meanwhile leave after it, never beside it, and both are there after a reload
  await run("a new comment's write that takes longer than its request waits holds the writes after it: none leaves beside it, and the slider's keep is there after a reload", async () => {
    const address = `${API}/line-a6`;
    const tid = await start(address);
    const HOLD = 23000;
    const w = writes();
    const bad = [];
    try {
      await holdWrites('threads', HOLD);
      await slide();
      const size = (await look()).size;
      await typeInPlace('.second h2', WORDS);
      await page.waitForTimeout(300);
      await typeInPlace('.second p', 'Third words');
      // past the 20 s the first comment's request waits: it has given up, and its write is still under way
      await page.waitForTimeout(Math.max(0, 21500 - w.since()));
      const gaveUp = await page.evaluate(() => document.querySelector('.second h2').textContent);
      if (w.over.length) bad.push(`at 21.5 s: ${j(w.over)}`);
      if (gaveUp === WORDS) bad.push('at 21.5 s the heading still shows the typed words: its request has not given up, and this step holds nothing');
      // the held write lands, then the writes that waited
      await page.waitForFunction(() => document.querySelector('.second p').textContent === 'Third words' && Object.values(window.__slPatches).some((r) => (r.patch?.ops || []).some((o) => o.op === 'content')), null, { timeout: T(15) })
        .catch(async () => { bad.push(`the words typed on the paragraph never became a change: ${j(await page.evaluate(() => document.querySelector('.second p').textContent))}; sent ${j(w.sent)}`); });
      await page.waitForTimeout(2500);
      if (w.over.length) bad.push(`a write by hand left beside another: ${j(w.over)}`);
      if (!w.sent.includes('proposal/tune')) bad.push(`the slider's keep was never sent: ${j(w.sent)}`);
      await open(page, address);
      await inHost('.nx-bar').waitFor({ timeout: T(15) });
      await page.waitForFunction((id) => window.__stardustLive.state.threads.some((t) => t.id === id), tid, { timeout: T(15) });
      await page.waitForTimeout(1200);
      const after = await page.evaluate(() => ({ size: getComputedStyle(document.querySelector('.hero h1')).fontSize, words: document.querySelector('.second p').textContent }));
      if (after.size !== size) bad.push(`after a reload the heading is ${after.size}, not the ${size} the slider left`);
      if (after.words !== 'Third words') bad.push(`after a reload the paragraph reads ${j(after.words)}`);
      if (bad.length) throw new Error(`${bad.join(' || ')}; sent ${j(w.sent)}`);
    } finally {
      w.off();
    }
  });

  await run('a slider moved just before words are typed on another part is kept, though the new comment is written late', async () => {
    const address = `${API}/line-a2`;
    const tid = await start(address);
    const p = posts();
    try {
      // (the new comment's own write waits; the slider's keep is posted and written meanwhile)
      await holdWrites('threads', 2500);
      await slide();
      const size = (await look()).size;
      await typeInPlace('.second h2', WORDS);
      await holds(address, tid, p, size, 'the new comment written 2.5 s late');
    } finally {
      p.off();
    }
  });
}
