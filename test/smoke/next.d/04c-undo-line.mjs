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
// The one line of undo (docs/NEXT.md, "the undo line"). Every step of the page is on one line, whatever made it: a change by request,
// a slider, words typed in place, a dropped picture, the person's own switch, a version opened. Command-Z takes the last one back and
// says what and where; Shift-Command-Z puts it back; a card's Undo takes back its own part's last step. Read through
// window.__slNext.line() and on the page itself (computed styles, words, a picture's address). Each step has a page of its own
// (/line, /line-b …: server.mjs), so none starts on another's comments.
// Until the card's piece and the by-hand piece land, the slider is today's row in today's card and the switch is today's Show
// switch: `slide` and `flip` below are the two places to change when those pieces replace them.
import { cardUndo } from '../harness.mjs';

export default async function undoLine({ browser, page, $, step, open, tags, before, watch, problems, API, T }) {
  const inHost = (p) => (s) => p.locator(`#stardust-host ${s}`);
  const line = (p = page) => p.evaluate(() => window.__slNext.line());
  // what the page shows: the heading's size and weight, the paragraph's words, the picture's address
  const look = (p = page) => p.evaluate(() => {
    const cs = getComputedStyle(document.querySelector('.hero h1'));
    const img = document.querySelector('.hero img');
    return { size: cs.fontSize, weight: cs.fontWeight, words: document.querySelector('.hero p').textContent, pic: img.currentSrc || img.src };
  });
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const j = (x) => JSON.stringify(x);
  // the line at n steps with r to put back
  const at = async (n, r, what, p = page) => {
    await p.waitForFunction(([steps, redo]) => { const l = window.__slNext.line(); return l.steps.length === steps && l.redo === redo; }, [n, r], { timeout: T(15) })
      .catch(async () => { throw new Error(`${what}: the line is not at ${n} steps with ${r} to put back: ${j(await line(p))}`); });
    return line(p);
  };
  const shows = async (want, what, p = page) => {
    await p.waitForFunction((w) => {
      const cs = getComputedStyle(document.querySelector('.hero h1'));
      const img = document.querySelector('.hero img');
      const got = { size: cs.fontSize, weight: cs.fontWeight, words: document.querySelector('.hero p').textContent, pic: img.currentSrc || img.src };
      return Object.keys(w).every((k) => got[k] === w[k]);
    }, want, { timeout: T(10) }).catch(async () => { throw new Error(`${what}: the page shows ${j(await look(p))}, not ${j(want)}`); });
  };
  // a request on a part, answered by the fake (a change, then its slider); the comment's id
  const request = async (sel, text, p = page) => {
    const tid = await p.evaluate(([s, tx]) => window.__slAsk(document.querySelector(s), tx).then((t) => t.id), [sel, text]);
    await p.waitForFunction((id) => !window.__stardustLive.state.working[id] && !!window.__slTuners(id).tuners?.length, tid, { timeout: T(60) })
      .catch(() => { throw new Error(`"${text}" was not answered with a change and its slider`); });
    return tid;
  };
  const again = async (tid, text, p = page) => {
    await p.evaluate(([id, tx]) => window.__slReply(id, tx).then(() => true), [tid, text]);
    await p.waitForFunction((id) => !window.__stardustLive.state.working[id], tid, { timeout: T(60) });
  };
  // a slider moved in the card: its row in the open card of the panel (today's row in today's card where the switch is off), one
  // step to the right with the keyboard (one gesture)
  const slide = async (p = page) => {
    const s = inHost(p)(':is(.nx-card.open, .card:not(.min)) .tnf:not(.words) input.tns').first();
    await s.waitFor({ timeout: T(10) });
    await s.focus();
    await p.keyboard.press('ArrowRight');
    return s;
  };
  // A switch on a change that is not the line's own: the new card has no Show switch (its Undo is the line's: a step taken back,
  // which the card's own smoke holds), so the switch is the one an add-on has in its kit (setShown, as the Figma add-on's live
  // switch): an add-on registered here keeps the kit
  const flip = async (pid, p = page) => {
    await p.evaluate((id) => {
      if (!window.__lineKit) window.Stardust.use({ name: 'smoke-line', setup: (kit) => { window.__lineKit = kit; return {}; } });
      return window.__lineKit.setShown({ [id]: false });
    }, pid);
  };
  // words typed in place: a double click on the words, typed over, Enter
  const typeInPlace = async (sel, words, p = page) => {
    // (words are edited in place while parts can be pointed at: V turns that on where no request has yet)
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
  // an image file dropped on a picture
  const dropPicture = (sel, p = page) => p.evaluate((s) => {
    const img = document.querySelector(s);
    const bytes = Uint8Array.from(atob('R0lGODlhAQABAIAAAP8AAP///ywAAAAAAQABAAACAUwAOw=='), (c) => c.charCodeAt(0));
    const dt = new DataTransfer();
    dt.items.add(new File([bytes], 'new.gif', { type: 'image/gif' }));
    for (const type of ['dragenter', 'dragover', 'drop']) img.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, composed: true, dataTransfer: dt }));
  }, sel);
  // the keys, from nowhere in particular: nothing has the cursor
  const nowhere = (p = page) => p.evaluate(() => {
    document.getElementById('stardust-host').shadowRoot.activeElement?.blur();
    document.activeElement?.blur?.();
  });
  const back = async (p = page) => { await p.keyboard.press('Meta+z'); };
  const forth = async (p = page) => { await p.keyboard.press('Shift+Meta+z'); };
  const pids = (tid, p = page) => p.evaluate((id) => window.__stardustLive.state.threads.find((t) => t.id === id).entries.map((e) => e.proposal?.id).filter(Boolean), tid);
  const fresh = async (address, p = page) => {
    await open(p, address);
    await inHost(p)('.nx-bar').waitFor({ timeout: T(15) });
    const l = await line(p).catch(() => null);
    if (!l || l.steps.length || l.redo) throw new Error(`${address} does not start with an empty line: ${j(l)}`);
  };

  let first = null; // the heading's comment on /line, kept for the second step
  let words = null; // the paragraph's
  await step('one undo across four kinds: a request, a slider, words typed in place, a dropped picture', async () => {
    await fresh(`${API}/line`);
    const start = await look();
    // 1 a change by request: adopted when it lands, said in its own words
    first = await request('.hero h1', 'Make it bolder');
    let l = await at(1, 0, 'after the request');
    if (l.steps[0].kind !== 'change' || l.steps[0].tid !== first || !/bolder/i.test(l.steps[0].say) || !l.steps[0].tag) throw new Error(`the request's step: ${j(l.steps[0])}`);
    await shows({ size: '58px', weight: '600' }, 'after the request');
    // 2 a slider moved in the card: one gesture, one step
    await slide();
    l = await at(2, 0, 'after the slider');
    if (l.steps[1].kind !== 'hand' || l.steps[1].tid !== first || !/58 → 59 px/.test(l.steps[1].say)) throw new Error(`the slider's step: ${j(l.steps[1])}`);
    await shows({ size: '59px' }, 'after the slider');
    // 3 words typed in place, on another part: its own comment, one step
    await typeInPlace('.hero p', 'Other words.');
    l = await at(3, 0, 'after the words');
    words = l.steps[2].tid;
    if (l.steps[2].kind !== 'hand' || words === first || !/Other words/.test(l.steps[2].say)) throw new Error(`the words' step: ${j(l.steps[2])}`);
    await shows({ words: 'Other words.' }, 'after the words');
    // 4 a picture dropped on the picture: one step
    await dropPicture('.hero img');
    l = await at(4, 0, 'after the picture');
    if (l.steps[3].kind !== 'hand' || !/picture replaced/.test(l.steps[3].say)) throw new Error(`the picture's step: ${j(l.steps[3])}`);
    const end = await look();
    if (end.pic === start.pic || !end.pic.startsWith(API)) throw new Error(`the dropped picture is not on the page: ${j(end)}`);
    if (j(l.steps.map((s) => s.kind)) !== j(['change', 'hand', 'hand', 'hand'])) throw new Error(`the four steps: ${j(l.steps)}`);

    // Command-Z four times, from nowhere in particular: the last step first, whatever its kind and its part; each time the toolbar's
    // line says "Taken back:" and the part first, and the part pulses once
    await nowhere();
    const backs = [];
    for (let i = 1; i <= 4; i += 1) {
      await back();
      l = await at(4 - i, i, `Command-Z ${i}`);
      backs.push(l.said);
      const tag = [null, 'pic', 'words', 'slider', 'request'][i];
      if (!/^↶ Taken back: \S.* · ⇧⌘Z redoes$/.test(l.said)) throw new Error(`Command-Z ${i} (${tag}) said "${l.said}"`);
      const seen = await page.evaluate(() => document.getElementById('stardust-host').shadowRoot.textContent.includes('Taken back:'));
      if (!seen) throw new Error(`Command-Z ${i}: nothing on screen says "Taken back:"`);
      if (i === 1) await $('.nx-line-pulse').first().waitFor({ state: 'attached', timeout: T(2) }).catch(() => { throw new Error('the part did not pulse'); });
    }
    await shows(start, 'after four Command-Z');
    if (!same(await look(), start)) throw new Error(`after four Command-Z the page is ${j(await look())}, it started as ${j(start)}`);
    if (!/as it was before/.test(backs[0]) || !/to “Its words\.”/.test(backs[1]) || !/, to 58 px/.test(backs[2]) || !/bolder/i.test(backs[3])) throw new Error(`what the four said: ${j(backs)}`);
    // a fifth has nothing to take back, and says so
    await back();
    await page.waitForFunction(() => window.__slNext.line().said === 'Nothing to take back on this page', null, { timeout: T(5) }).catch(async () => { throw new Error(`a fifth Command-Z said "${(await line()).said}"`); });

    // Shift-Command-Z four times: the page as it ended
    for (let i = 1; i <= 4; i += 1) {
      await forth();
      l = await at(i, 4 - i, `Shift-Command-Z ${i}`);
      if (!/^↷ Put back: \S.* · ⌘Z takes it back$/.test(l.said)) throw new Error(`Shift-Command-Z ${i} said "${l.said}"`);
    }
    await shows(end, 'after four Shift-Command-Z');
    if (j(l.steps.map((s) => s.kind)) !== j(['change', 'hand', 'hand', 'hand'])) throw new Error(`the four steps put back: ${j(l.steps)}`);
    await forth();
    await page.waitForFunction(() => window.__slNext.line().said === 'Nothing to put back on this page', null, { timeout: T(5) }).catch(async () => { throw new Error(`a fifth Shift-Command-Z said "${(await line()).said}"`); });
  });

  await step("a card's Undo takes back its own part's last step and leaves the other parts alone", async () => {
    if (!first || !words) throw new Error('the step before did not leave its comments');
    // the line holds the heading's two steps, then the words', then the picture's (made last). The words' card's Undo:
    const was = await look();
    const word = await cardUndo(page, words);
    if (word !== 'Undo') throw new Error(`the card's button reads ${word}`);
    let l = await at(3, 1, "after the card's Undo");
    await shows({ ...was, words: 'Its words.' }, "after the card's Undo");
    if (l.steps.some((s) => s.tid === words) || l.steps[2].kind !== 'hand' || !/picture/.test(l.steps[2].say)) throw new Error(`the steps left: ${j(l.steps)}`);
    // Shift-Command-Z puts it back; it is the last step now
    await nowhere();
    await forth();
    l = await at(4, 0, 'the words put back');
    await shows(was, 'the words put back');
    if (l.steps[3].tid !== words) throw new Error(`the step put back is not the last: ${j(l.steps)}`);
    // the heading's card: its last step is the slider, though two steps of other parts were made after it
    await cardUndo(page, first);
    l = await at(3, 1, "after the heading's card's Undo");
    await shows({ ...was, size: '58px' }, "after the heading's card's Undo");
    // (a card's Undo is its button, pressed: no hook on window takes a step back, so nothing here asks one for a comment that is not there)
    if (await page.evaluate(() => 'undoCard' in window.__slNext)) throw new Error('window.__slNext still has a hook that takes a step back');
  });

  await step('a change that took the place of another, taken back, brings the earlier one back as it was tuned', async () => {
    await fresh(`${API}/line-b`);
    const start = await look();
    const tid = await request('.hero h1', 'Make it bolder');
    await slide();
    await at(2, 0, 'the change and its slider');
    // (the tuning is kept before the next request reads the comment)
    await again(tid, 'Make it lighter, in its place');
    // the second change took the first one's place: the first is off, its gesture is no longer a step of its own
    const l = await at(2, 0, 'after the change that took its place');
    if (j(l.steps.map((s) => s.kind)) !== j(['change', 'change'])) throw new Error(`the line after the second change: ${j(l.steps)}`);
    await shows({ size: '40px', weight: '300' }, 'the second change');
    const [one, two] = await pids(tid);
    const on = () => page.evaluate(([a, b]) => [!!window.__slPatches[a], !!window.__slPatches[b]], [one, two]);
    if (!same(await on(), [false, true])) throw new Error(`which change is on: ${j(await on())}`);
    // Command-Z: the second goes off and the first is back, tuned
    await nowhere();
    await back();
    const l1 = await at(1, 1, 'Command-Z once');
    await shows({ size: '59px', weight: '600' }, 'the first change back, as tuned');
    if (!same(await on(), [true, false]) || !/the change before it is back/.test(l1.said)) throw new Error(`after Command-Z: ${j(await on())}, "${l1.said}"`);
    // again: the first change is off, the page as it started
    await back();
    await at(0, 2, 'Command-Z twice');
    await shows(start, 'both changes off');
    // and forth twice: the first on, then the second in its place again
    await forth();
    await at(1, 1, 'Shift-Command-Z once');
    await shows({ size: '59px', weight: '600' }, 'the first change put back');
    await forth();
    await at(2, 0, 'Shift-Command-Z twice');
    await shows({ size: '40px', weight: '300' }, 'the second change put back');
    if (!same(await on(), [false, true])) throw new Error(`after both were put back: ${j(await on())}`);
    // the earlier change, back on, is stored so (the server keeps it marked as the one that was replaced, and that is no hindrance):
    // after a reload it is the one on the page, as tuned, and the line's one step
    // (the switch is posted before the page is loaded again: every post of it that starts is waited for, then a quiet moment)
    const posts = { seen: 0, open: new Set() };
    const isShow = (rq) => rq.method() === 'POST' && new URL(rq.url()).pathname === '/api/show';
    const onStart = (rq) => { if (isShow(rq)) { posts.seen += 1; posts.open.add(rq); } };
    const onEnd = (rq) => { posts.open.delete(rq); };
    page.on('request', onStart);
    page.on('requestfinished', onEnd);
    page.on('requestfailed', onEnd);
    await back();
    await at(1, 1, 'the second change taken back again');
    for (let i = 0, quiet = 0; i < 100 && quiet < 3; i += 1) {
      quiet = posts.seen > 0 && posts.open.size === 0 ? quiet + 1 : 0;
      await page.waitForTimeout(100);
    }
    page.off('request', onStart);
    page.off('requestfinished', onEnd);
    page.off('requestfailed', onEnd);
    if (!posts.seen || posts.open.size) throw new Error(`the switch was not posted before the reload: ${posts.seen} started, ${posts.open.size} with no answer yet`);
    await page.reload();
    await tags(page);
    const l2 = await at(1, 0, 'after a reload');
    await shows({ size: '59px', weight: '600' }, 'the earlier change after a reload');
    if (!same(await on(), [true, false]) || l2.steps[0].kind !== 'change' || l2.steps[0].tid !== tid) throw new Error(`after a reload: ${j(await on())}, ${j(l2.steps)}`);
  });

  await step("the person's own switch is a step; a version saved is a mark, a version opened a step, and undo never removes a saved version", async () => {
    await fresh(`${API}/line-c`);
    const start = await look();
    const tid = await request('.hero h1', 'Make it bolder');
    const [pid] = await pids(tid);
    await at(1, 0, 'the change');
    // the Show switch, by the person: a step; taken back, the change is on again
    await flip(pid);
    let l = await at(2, 0, 'the switch off');
    if (l.steps[1].kind !== 'shown' || !/^Switched off/.test(l.steps[1].say)) throw new Error(`the switch's step: ${j(l.steps[1])}`);
    await shows(start, 'the change switched off');
    await nowhere();
    await back();
    l = await at(1, 1, 'the switch taken back');
    await shows({ size: '58px', weight: '600' }, 'the change on again');
    if (!/on again/.test(l.said)) throw new Error(`the switch taken back said "${l.said}"`);

    // (a version saved and a version opened are events every part hears: of two more parts on each, the first answers, and the
    // second is called all the same)
    await page.evaluate(() => {
      window.__nxHeard = [];
      for (const name of ['saveVersion:saved', 'applyView:opened']) {
        window.__slNext.seam(name, () => { window.__nxHeard.push(`${name} 1`); return true; });
        window.__slNext.seam(name, () => { window.__nxHeard.push(`${name} 2`); });
      }
    });
    // a version saved: a mark after the last step; no step
    await $('.nx-bar [data-n="versions"]').click();
    await $('.menu [data-vs="new"]').click();
    await page.waitForFunction(() => window.__slNext.line().marks.length === 1, null, { timeout: T(15) }).catch(async () => { throw new Error(`saving a version left no mark: ${j(await line())}`); });
    l = await line();
    const saved = l.marks[0].view;
    if (l.steps.length !== 1 || l.marks[0].after !== l.steps[0].id || !/^Saved “.+”$/.test(l.marks[0].say)) throw new Error(`the mark: ${j(l)}`);
    const kept = () => page.evaluate((id) => window.__stardustLive.state.views.some((v) => v.id === id), saved);
    const open2 = () => page.evaluate(() => window.__stardustLive.state.viewId || null);
    await page.keyboard.press('Escape');
    await $('.menu [data-v=""]').waitFor({ state: 'detached', timeout: T(5) });

    // work in progress after the save: words typed in place on another part (a change the saved version does not hold)
    await typeInPlace('.hero p', 'Other words.');
    await at(2, 0, 'words after the save');
    // Original opened: one step, whatever it switched. The work in progress was kept as the Unsaved entry
    await $('.nx-bar [data-n="versions"]').click();
    await $('.menu [data-v=""]').click();
    l = await at(3, 0, 'Original opened');
    if (l.steps[2].kind !== 'version' || !/^Opened “Original”$/.test(l.steps[2].say)) throw new Error(`the version's step: ${j(l.steps[2])}`);
    await shows(start, 'Original');
    const heard = await page.evaluate(() => window.__nxHeard);
    if (j(heard) !== j(['saveVersion:saved 1', 'saveVersion:saved 2', 'applyView:opened 1', 'applyView:opened 2'])) throw new Error(`the parts that heard the two events: ${j(heard)}`);
    await page.keyboard.press('Escape');
    await $('.menu [data-v=""]').waitFor({ state: 'detached', timeout: T(5) });
    // a version that cannot be opened (here a part that takes applyView's call and opens nothing, as a call that ends early does):
    // its step stays where it was, the page too, and the line says so
    await page.evaluate(() => { window.__slNext.seam('applyView', () => (window.__nxHold ? Promise.resolve() : undefined)); window.__nxHold = true; });
    await nowhere();
    await back();
    await page.waitForFunction(() => /^Could not open “.+”: nothing was taken back$/.test(window.__slNext.line().said), null, { timeout: T(5) }).catch(async () => { throw new Error(`a version that could not be opened: "${(await line()).said}"`); });
    l = await at(3, 0, 'a version that could not be opened');
    await shows(start, 'a version that could not be opened');
    if (l.steps[2].kind !== 'version' || (await open2()) !== null) throw new Error(`a version that could not be opened: ${j(l.steps)}, open ${await open2()}`);
    await page.evaluate(() => { window.__nxHold = false; });
    // Command-Z goes back to what was open before, with its unsaved work: the Unsaved entry
    await back();
    l = await at(2, 1, 'the version taken back');
    await shows({ size: '58px', weight: '600', words: 'Other words.' }, 'what was open before, with its unsaved work');
    const openKind = () => page.evaluate(() => { const s = window.__stardustLive.state; return s.views.find((v) => v.id === s.viewId)?.kind || null; });
    if ((await openKind()) !== 'unsaved' || !(await kept()) || !/^↶ Taken back: The page, back to “/.test(l.said)) throw new Error(`after the version was taken back: open ${await open2()} (${await openKind()}), "${l.said}"`);
    await forth();
    await at(3, 0, 'the version put back');
    await shows(start, 'Original again');
    if ((await open2()) !== null) throw new Error(`Original put back, open: ${await open2()}`);
    // back past the mark: the page changes, the saved version stays
    await back();
    await at(2, 1, 'the version taken back again');
    await back();
    await at(1, 2, 'the words taken back');
    await shows({ size: '58px', weight: '600', words: 'Its words.' }, 'the words taken back');
    await back();
    await at(0, 3, 'the change taken back, past the mark');
    await shows(start, 'the change off');
    l = await line();
    if (!(await kept()) || l.marks.length !== 1) throw new Error(`after undo past the mark: the version kept ${await kept()}, ${j(l.marks)}`);
  });

  await step('after a reload the line holds one step for each change that is on, in the order they were made', async () => {
    await fresh(`${API}/line-d`);
    const tid = await request('.hero h1', 'Make it bolder');
    await slide();
    await typeInPlace('.hero p', 'Other words.');
    const l0 = await at(3, 0, 'a change, its slider, words by hand');
    const wordsTid = l0.steps[2].tid;
    await shows({ size: '59px', weight: '600', words: 'Other words.' }, 'before the reload');
    // a third part's words, typed and taken back whole: its change stays stored, and on, with nothing in it
    await typeInPlace('.second p', 'Changed.');
    await at(4, 0, 'words on a third part');
    await nowhere();
    await back();
    await at(3, 1, 'the third part taken back');
    const second = () => page.evaluate(() => document.querySelector('.second p').textContent);
    if ((await second()) !== 'More words.') throw new Error(`the third part's words after Command-Z: "${await second()}"`);
    // (the tunings are kept 700 ms after a gesture: all are stored before the page goes)
    await page.waitForTimeout(1500);
    await page.waitForFunction(([a, b]) => { const s = window.__stardustLive.state; const kept = (id) => !!s.threads.find((t) => t.id === id)?.entries.some((e) => e.tuned?.length && e.updatedAt); return kept(a) && kept(b); }, [tid, wordsTid], { timeout: T(10) })
      .catch(() => { throw new Error('the two tunings were not kept'); });
    await page.reload();
    await tags(page);
    const l = await at(2, 0, 'after the reload');
    if (j(l.steps.map((s) => [s.kind, s.tid])) !== j([['change', tid], ['change', wordsTid]])) throw new Error(`the line after the reload: ${j(l.steps)}`);
    // (three changes are on: the one with nothing in it is no step)
    const onNow = await page.evaluate(() => window.__stardustLive.state.threads.flatMap((t) => t.entries.map((e) => e.proposal?.id)).filter((id) => id && window.__slPatches[id]).length);
    if (onNow !== 3 || (await second()) !== 'More words.') throw new Error(`after the reload ${onNow} changes are on, the third part says "${await second()}"`);
    await shows({ size: '59px', weight: '600', words: 'Other words.' }, 'after the reload');
    // Command-Z takes the later one off whole: the gestures inside a tuning are not kept
    await nowhere();
    await back();
    await at(1, 1, 'Command-Z after the reload');
    await shows({ size: '59px', weight: '600', words: 'Its words.' }, 'the later change off');
    await back();
    await at(0, 2, 'Command-Z again');
    await shows({ size: '40px', weight: '400', words: 'Its words.' }, 'both off');
  });

  await step('the words are said as typed; a server that stalls or fails does not hold the line; a step that fails keeps its gesture', async () => {
    await fresh(`${API}/line-g`);
    // words with what a markup escapes, typed in place: the line says them as typed, on screen too
    const typed = 'Black & white <b>x</b> "q"';
    await typeInPlace('.second p', typed);
    let l = await at(1, 0, 'the words');
    const second = () => page.evaluate(() => document.querySelector('.second p').textContent);
    if ((await second()) !== typed || !l.steps[0].say.includes(`“${typed}”`)) throw new Error(`the words typed: "${await second()}", ${j(l.steps[0])}`);
    await nowhere();
    await back();
    await at(0, 1, 'the words taken back');
    await forth();
    l = await at(1, 0, 'the words put back');
    const onScreen = await page.evaluate(() => document.getElementById('stardust-host').shadowRoot.textContent);
    if (!l.said.includes(`, to “${typed}” · ⌘Z takes it back`) || !onScreen.includes(`, to “${typed}”`)) throw new Error(`the words put back said "${l.said}"`);

    // a change, then the server stops answering the switch: the page follows at once, and the next Command-Z (words typed in place:
    // it needs no post) is not held for good. It waits its turn, 4 seconds at most
    const tid = await request('.hero h1', 'Make it bolder');
    await at(2, 0, 'the words and a change');
    const held = [];
    await page.route('**/api/show', (route) => { held.push(route); });
    await nowhere();
    await back();
    await at(1, 1, 'the change taken back, its post held');
    await shows({ size: '40px', weight: '400' }, 'the change taken back, its post held');
    await back();
    await page.waitForTimeout(1500);
    l = await line();
    if (l.steps.length !== 1 || l.redo !== 1 || held.length !== 1) throw new Error(`while the post is held the next step waits its turn: ${j(l)}, ${held.length} held`);
    await at(0, 2, 'the next Command-Z, after the post stalled');
    if ((await second()) !== 'More words.') throw new Error(`the words after the stalled post: "${await second()}"`);
    for (const route of held) await route.continue();
    await page.unroute('**/api/show');
    await forth();
    await forth();
    await at(2, 0, 'both put back');
    // the server refuses the switch: the page followed, and the step is on the redo side (the card's Undo, pressed)
    await page.route('**/api/show', (route) => route.abort());
    const unheard = page.waitForEvent('requestfailed', { predicate: (rq) => new URL(rq.url()).pathname === '/api/show', timeout: T(10) });
    // (the card stays open, as the person left it: its slider is moved below)
    await cardUndo(page, tid, { rest: false });
    await nowhere();
    await unheard.catch(() => { throw new Error('the card\'s Undo posted no switch'); });
    await page.unroute('**/api/show');
    l = await at(1, 1, 'a switch the server did not hear');
    await shows({ size: '40px', weight: '400' }, 'a switch the server did not hear');
    await forth();
    await at(2, 0, 'the change put back');
    await shows({ size: '58px', weight: '600' }, 'the change put back');

    // a step that fails as it is made (here the clock gives no time while the gesture ends): the gesture is on the page and is
    // kept all the same, and the line holds no step for it
    const keptPost = page.waitForRequest((rq) => rq.url().endsWith('/api/proposal/tune') && rq.method() === 'POST', { timeout: T(8) });
    const warned = [];
    const onConsole = (m) => { if (m.text().includes('a gesture is no step')) warned.push(m.text()); };
    page.on('console', onConsole);
    await page.evaluate(() => { window.__iso = Date.prototype.toISOString; Date.prototype.toISOString = function noTime() { throw new Error('no time'); }; });
    await slide();
    await shows({ size: '59px' }, 'a gesture whose step failed');
    await page.evaluate(() => { Date.prototype.toISOString = window.__iso; });
    await keptPost.catch(() => { throw new Error('a gesture whose step failed was not kept'); });
    page.off('console', onConsole);
    l = await line();
    if (warned.length !== 1 || l.steps.length !== 2 || l.steps.some((x) => /58 → 59/.test(x.say))) throw new Error(`a gesture whose step failed: warned ${warned.length} times, ${j(l.steps)}`);
  });

  // which keys the overlay takes. Each Command-Z is noted once it has been through every listener: "taken" when its default was
  // prevented (the overlay took the key), "kept" when the browser's own undo was left to run
  // And a listener of the site's own (on its document, as a site's undo would be): `siteHeard` counts the Command-Z it was given
  const watchKeys = (p) => p.evaluate(() => {
    window.__zSeen = [];
    window.__zSite = 0;
    window.addEventListener('keydown', (e) => {
      if (String(e.key).toLowerCase() !== 'z' || !(e.metaKey || e.ctrlKey)) return;
      setTimeout(() => window.__zSeen.push(e.defaultPrevented ? 'taken' : 'kept'), 0);
    }, true);
    document.addEventListener('keydown', (e) => {
      if (String(e.key).toLowerCase() === 'z' && (e.metaKey || e.ctrlKey)) window.__zSite += 1;
    });
  });
  const siteHeard = (p) => p.evaluate(() => window.__zSite);
  const keysSeen = async (p) => { await p.waitForTimeout(80); return p.evaluate(() => { const s = window.__zSeen; window.__zSeen = []; return s; }); };
  const stack = (tid, p) => p.evaluate((id) => window.__slTuners(id).undo, tid);

  await step("the keys: a field where words are typed keeps its own undo; a slider's field, an empty ask and nowhere are the line's", async () => {
    await fresh(`${API}/line-e`);
    await watchKeys(page);
    // with nothing to take back the key stays the page's, as today: its default is kept and the site's own listener is called. The
    // line only says that there is nothing
    await nowhere();
    await back();
    await page.waitForFunction(() => window.__slNext.line().said === 'Nothing to take back on this page', null, { timeout: T(5) }).catch(async () => { throw new Error(`Command-Z on an empty line said "${(await line()).said}"`); });
    await forth();
    await page.waitForFunction(() => window.__slNext.line().said === 'Nothing to put back on this page', null, { timeout: T(5) }).catch(async () => { throw new Error(`Shift-Command-Z on an empty line said "${(await line()).said}"`); });
    let seen = await keysSeen(page);
    if (!same(seen, ['kept', 'kept']) || (await siteHeard(page)) !== 2) throw new Error(`two keys on an empty line: ${j(seen)}, the site's listener heard ${await siteHeard(page)}`);
    const tid = await request('.hero h1', 'Make it bolder');
    const s = await slide();
    await at(2, 0, 'the change and its slider');
    // on the slider itself: the line's
    await back();
    await at(1, 1, 'Command-Z on the slider');
    await shows({ size: '58px' }, 'Command-Z on the slider');
    if ((await s.inputValue()) !== '58') throw new Error(`the slider shows ${await s.inputValue()} after its step was taken back`);
    await forth();
    await at(2, 0, 'Shift-Command-Z on the slider');
    // in the slider's own value field: the line's, and the field shows the value that came back
    const field = $('.nx-card.open .tnf:not(.words) .tnc input.ein').first();
    await field.focus();
    await back();
    await at(1, 1, "Command-Z in the slider's value field");
    if ((await field.inputValue()) !== '58') throw new Error(`the slider's value field shows ${await field.inputValue()}`);
    // in the ask with words in it: the field's own; the line does not move and the browser's undo is left to run
    // (a key the line took never reaches the site's listener)
    seen = await keysSeen(page);
    if (!same(seen, ['taken', 'taken', 'taken']) || (await siteHeard(page)) !== 2) throw new Error(`three Command-Z on the slider and in its field: ${j(seen)}, the site's listener heard ${await siteHeard(page)}`);
    const askBox = $('.nx-ask textarea').first();
    await askBox.fill('a few words');
    await back();
    await page.waitForTimeout(300);
    const l = await line();
    seen = await keysSeen(page);
    if (l.steps.length !== 1 || l.redo !== 1 || !same(seen, ['kept'])) throw new Error(`Command-Z in an ask with words: ${j(seen)}, ${j(l)}`);
    // in an empty ask: the line's
    await askBox.fill('');
    await back();
    await at(0, 2, 'Command-Z in an empty ask');
    await shows({ size: '40px', weight: '400' }, 'Command-Z in an empty ask');
    // with nothing open and the cursor nowhere: the line's (today the keys do nothing there)
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !window.__stardustLive.state.open, null, { timeout: T(5) });
    await nowhere();
    await forth();
    await at(1, 1, 'Shift-Command-Z with nothing open');
    await shows({ size: '58px', weight: '600' }, 'Shift-Command-Z with nothing open');
    seen = await keysSeen(page);
    if (!same(seen, ['taken', 'taken'])) throw new Error(`Command-Z in an empty ask and with nothing open: ${j(seen)}`);
    // the comment's own stack followed the line all along
    if ((await stack(tid, page)) !== 0) throw new Error(`the comment's own stack holds ${await stack(tid, page)} after its gesture was taken back`);
  });

  await step("with the switch off the keys are today's: the open comment's sliders, a field's own undo, nothing with nothing open", async () => {
    const c = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await before(c, { __SL_API: API });
    try {
      const p = await c.newPage();
      watch(p, API, problems);
      const $p = inHost(p);
      await open(p, `${API}/line-f`);
      await $p('.bar').waitFor({ timeout: T(15) });
      if (await p.evaluate(() => window.__stardustLive.ui !== 'now' || 'line' in (window.__slNext || {}))) throw new Error("the page is not in today's interface");
      await watchKeys(p);
      const tid = await request('.hero h1', 'Make it bolder', p);
      // (a) an open comment with sliders: Command-Z on a slider takes back that comment's last gesture, Shift-Command-Z redoes it
      const s = await slide(p);
      await p.waitForFunction((id) => window.__slTuners(id).undo === 1, tid, { timeout: T(5) });
      await shows({ size: '59px' }, 'the slider, switch off', p);
      await back(p);
      await shows({ size: '58px' }, 'Command-Z on the slider, switch off', p);
      if ((await stack(tid, p)) !== 0 || (await s.inputValue()) !== '58') throw new Error(`switch off, Command-Z on the slider: stack ${await stack(tid, p)}, slider ${await s.inputValue()}`);
      await forth(p);
      await shows({ size: '59px' }, 'Shift-Command-Z on the slider, switch off', p);
      if ((await stack(tid, p)) !== 1) throw new Error(`switch off, Shift-Command-Z on the slider: stack ${await stack(tid, p)}`);
      // the same from nowhere in particular while the comment is open: still the comment's sliders
      await nowhere(p);
      await back(p);
      await shows({ size: '58px' }, 'Command-Z with the comment open, switch off', p);
      await forth(p);
      await shows({ size: '59px' }, 'Shift-Command-Z with the comment open, switch off', p);
      let seen = await keysSeen(p);
      if (!same(seen, ['taken', 'taken', 'taken', 'taken'])) throw new Error(`switch off, four Command-Z with the comment open: ${j(seen)}`);
      // (b) in a field with words: the field's own undo; the sliders do not move and the browser's undo is left to run
      const box = $p('.card:not(.min) .reply textarea').first();
      await box.fill('a few words');
      await back(p);
      await p.waitForTimeout(300);
      seen = await keysSeen(p);
      if ((await stack(tid, p)) !== 1 || (await look(p)).size !== '59px' || !same(seen, ['kept'])) throw new Error(`switch off, Command-Z in a field with words: ${j(seen)}, stack ${await stack(tid, p)}, ${j(await look(p))}`);
      await box.fill('');
      // (c) with nothing open: nothing happens, and the keys are left to the page
      await p.keyboard.press('Escape');
      await p.waitForFunction(() => !window.__stardustLive.state.open, null, { timeout: T(5) });
      await nowhere(p);
      await back(p);
      await forth(p);
      await p.waitForTimeout(300);
      seen = await keysSeen(p);
      if ((await stack(tid, p)) !== 1 || (await look(p)).size !== '59px' || !same(seen, ['kept', 'kept'])) throw new Error(`switch off, Command-Z with nothing open: ${j(seen)}, stack ${await stack(tid, p)}, ${j(await look(p))}`);
    } finally {
      await c.close();
    }
  });
}
