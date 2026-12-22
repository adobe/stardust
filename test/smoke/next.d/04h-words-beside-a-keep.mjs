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
// has a page of its own (/line-a, /line-a1, /line-a2, /line-a3).
export default async function wordsBesideAKeep({ page, step, open, API, T }) {
  const inHost = (s) => page.locator(`#stardust-host ${s}`);
  const j = (x) => JSON.stringify(x);
  const WORDS = 'Other words here';
  // (a step that fails does not stop the ones after it: each has a page of its own)
  const run = async (label, fn) => {
    await step(label, fn).catch(() => {});
  };
  const holdWrites = async (route, ms) => {
    const r = await fetch(`${API}/smoke/hold?route=${encodeURIComponent(route)}&key=threads:&ms=${ms}&n=1`);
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

  // A write that takes longer than 8 s: the words typed meanwhile stay in sight, the toolbar's line says a change is waiting,
  // and the comment is made when the write before it is answered, not by a clock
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
        .catch(async () => { throw new Error(`after 8 s the toolbar's line does not say that a change waits: ${j(await page.evaluate(() => window.__slNext.bar().words))}; posted ${j(p.seen)}`); });
      await holds(address, tid, p, size, 'the keep written 10 s late');
    } finally {
      p.off();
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
