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
// A board's saves in three verbs (docs/NEXT.md, "next-11b-board-saves"): the twins of today's two board steps (run.mjs, "the
// page's board…" and "a block's board…"), which read the save words on a frame's tools, its card, its state and its menu; a
// save as the person's own press; what a save says in its card, behind "Details" and on the toolbar's line; the toasts of
// the boards' saves where they went; and two small faults (what is in a version, a source that is something remembered).
// The steps need boards with drafts, a new page, a changed page and things saved, so this file brings a server of its own
// with the smoke's seeded pages (seed-pages.mjs) on the port after the other files', and windows of its own. The smoke has
// no extension and no deployment: the write a deployment's server would make (pages/write, blocks/code) is answered by the
// step itself, the same for both interfaces, and nothing leaves this machine.
import path from 'node:path';
import { readFile, writeFile } from 'node:fs/promises';
import { startApi } from '../harness.mjs';
import { seedPages, seedNewPage, SEEDED, SEEDED_NEWPAGE } from '../seed-pages.mjs';

const PAGES = 'sp_smokepages';
const NEWPAGE = 'sp_smokenewpage';
const KEEP = 'sp_smokekeep';
const KEPT = 'sp_smokekept';
const LOOKS = 'sp_smokesavelook';
const SAYS = 'sp_smokesays';
const MEM = 'sp_smokeremembers';
// (the steps after the review: each on pages nothing saved before)
const CLOSED = 'sp_smokesaveclosed';
const TOAST = 'sp_smokesavetoast';
const PRESS = 'sp_smokesavepress';
const MENU = 'sp_smokesavemenu';
const ALSO = 'sp_smokesavealso';
const TWO = 'sp_smoketwosaves';
// a look a run made, which its save gives to the developers
const MADE = { looks: [{ block: 'quote', class: 'bold-quote', css: '.quote.bold-quote{letter-spacing:3px}', note: 'A bolder quote' }], blocks: [] };
const VERBS = ['Save to the site', 'Save for the developers', 'Keep as the page'];
// what the new interface never says on a tool, a state, a menu's row or a card's button
const OLD = /\bDA\b|\bcode\b|\bPush\b|\bbranch\b|as a version/;

export default async function boardSaves({ browser, step: step0, before, watch, up, API, OUT, T }) {
  // (NEXT_GO_ON=1: a step that fails does not stop the ones after it, so that one run shows every failure)
  const step = process.env.NEXT_GO_ON ? (label, fn) => step0(label, fn).catch((e) => console.log(`    [${label.slice(0, 40)}…] ${String(e?.stack || e).split('\n').slice(0, 12).join('\n    ')}`)) : step0;
  const port = Number(new URL(API).port) + 14;
  const MINE = `http://127.0.0.1:${port}`;
  const j = (x) => JSON.stringify(x);
  const AT = '2026-12-16T11:00:00.000Z';
  // the fourteen things one person stated, a day apart, the oldest first: the view lists the newest first
  const STATED = ['no sticky bars on phones', 'headings in sentence case', 'photographs before illustrations', 'one accent colour a page', 'buttons with square corners', 'prices never in grey', 'footers on a dark ground', 'no carousels in the hero', 'tables striped lightly',
    'links underlined in body text', 'forms in one column', 'icons drawn in outline', 'captions under every picture', 'white space around the logo'];
  const PREFS = STATED.map((says, i) => ({ thread: `tm${String(i + 1).padStart(2, '0')}`, at: `2026-12-${String(i + 1).padStart(2, '0')}T10:00:00.000Z`, says }));
  const seed = async (state) => {
    const file = (kind, space, page = 'blocks') => path.join(state, `${kind}_u_127_0_0_1_${port}_${page}_${space}.json`);
    await seedPages(state, { port, space: PAGES });
    await seedNewPage(state, { port, space: NEWPAGE });
    // a changed page, a draft: the second run's one draft was made for everyone
    await seedPages(state, { port, space: KEEP });
    const keep = JSON.parse(await readFile(file('variants', KEEP), 'utf8'));
    keep[1].output = 'changed-page';
    await writeFile(file('variants', KEEP), JSON.stringify(keep));
    // things saved before: a variant on the site, a changed page kept as the page
    await seedPages(state, { port, space: KEPT });
    const kept = JSON.parse(await readFile(file('variants', KEPT), 'utf8'));
    for (const v of kept[0].variants) {
      if (v.slug !== 'short') continue;
      delete v.draft;
      v.url = `${MINE}${v.path}`;
      v.savedAt = AT;
    }
    kept[1].output = 'changed-page';
    delete kept[1].variants[0].draft;
    kept[1].variants[0].url = `${MINE}${kept[1].variants[0].path}`;
    kept[1].variants[0].savedAt = AT;
    await writeFile(file('variants', KEPT), JSON.stringify(kept));
    // the pages of the steps after the review: as seeded; one where the second run made a look; one where it also made a
    // changed page
    for (const sp of [CLOSED, TOAST, PRESS, MENU, ALSO, TWO]) await seedPages(state, { port, space: sp });
    for (const sp of [MENU, ALSO]) {
      const sets = JSON.parse(await readFile(file('variants', sp), 'utf8'));
      sets[1].made = MADE;
      if (sp === ALSO) {
        sets[1].output = 'changed-page';
        // (the draft uses that look: the server gives a draft the looks it names)
        sets[1].variants[0].looks = [{ block: 'quote', class: 'bold-quote' }];
      }
      await writeFile(file('variants', sp), JSON.stringify(sets));
    }
    // what is in a version: two parts of one name (the two teasers' headings) with the same change, and a second comment
    // at the first of them with another
    const change = (id, sel, pid, css, did) => ({ id, kind: 'designer', selector: sel, offset: { x: 0.5, y: 0.5 }, label: 'Heading', createdAt: AT, entries: [{ id: `e_${id}a`, author: 'designer', text: did, at: AT }, { id: `e_${id}b`, author: 'stardust', text: `${did}.`, did, at: AT, proposal: { id: pid, note: did, shown: true, ops: [{ op: 'style', css }] } }] });
    await writeFile(file('threads', SAYS), JSON.stringify([
      change('t_s1', 'main .teaser:not(.wide) h2', 'p_says1', 'main .teaser:not(.wide) h2 { letter-spacing: 1px; }', 'Opened the letters'),
      change('t_s2', 'main .teaser.wide h2', 'p_says2', 'main .teaser.wide h2 { letter-spacing: 1px; }', 'Opened the letters'),
      change('t_s3', 'main .teaser:not(.wide) h2', 'p_says3', 'main .teaser:not(.wide) h2 { text-transform: uppercase; }', 'Set it in capitals'),
    ]));
    // what Stardust remembers: fourteen records of the person's own, each with what they stated (the server reads a comment's
    // record of before as r_<thread>), and an answer that rests on the oldest of them and on a record that states nothing
    const recs = Object.fromEntries(PREFS.map((x) => [x.thread, { threadId: x.thread, at: x.at, entries: 2, target: `the heading, the ${x.thread}`, changes: [], ruledOut: [], prefs: [x.says], open: '' }]));
    recs.tmdone = { threadId: 'tmdone', at: '2026-12-20T10:00:00.000Z', entries: 2, target: 'the quote', changes: [], ruledOut: [], prefs: [], open: '' };
    await writeFile(file('decisions', MEM), JSON.stringify(recs));
    const first = PREFS[0];
    await writeFile(file('threads', MEM), JSON.stringify([{ id: 't_ans', kind: 'answer', selector: 'main', about: 'site', label: 'Page', title: 'What did I say about bars?', createdAt: AT, entries: [
      { id: 'e_ans0', author: 'designer', text: 'What did I say about bars?', at: AT },
      { id: 'e_ans1', author: 'stardust', text: 'No sticky bars on phones. You said it on the first of the month.', at: AT, answer: { about: 'site', first: 'No sticky bars on phones.', facts: [], show: null,
        sources: [{ id: `r_${first.thread}`, title: `${first.says} · ${first.at.slice(0, 10)}`, kind: 'record' }, { id: 'r_tmdone', title: 'the quote · 2026-12-20', kind: 'record' }] } }] }]));
  };
  const api = await startApi({ port, env: { SL_ON: 'next' }, seed });
  const made = [];
  // a window of its own: the switch as asked (null: today's interface), a space
  const tab = async ({ ui = 'next', space = '' } = {}) => {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    made.push(ctx);
    await before(ctx, ui ? { __SL_API: MINE, __SL_UI: ui } : { __SL_API: MINE });
    await ctx.addInitScript((sp) => {
      try {
        if (sp) localStorage.setItem('sl:space', sp);
        localStorage.setItem('sl:theme', 'dark');
      } catch {}
    }, space);
    const p = await ctx.newPage();
    const problems = watch(p, MINE);
    return { p, problems };
  };
  const open = async (p, address, { next = true } = {}) => {
    await p.goto(`${MINE}${address}`);
    await p.addScriptTag({ url: `${MINE}/capture.js` });
    await p.addScriptTag({ url: `${MINE}/overlay.js` });
    if (next) await up(p);
  };
  // (a page's board on a site with no usage data key says so once; a route the step answers itself is no problem of the page)
  const clean = (problems, what) => {
    const real = problems.filter((x) => !/no usage data key/.test(x));
    problems.length = 0;
    if (real.length) throw new Error(`${what}: ${real.join('; ')}`);
  };
  const shot = (p, name) => p.screenshot({ path: path.join(OUT, `11b-${name}.png`) }).catch(() => {});
  const nx = (p, what, ...a) => p.evaluate(([w, args]) => window.__slNext[w](...args), [what, a]);
  const host = (p) => (s) => p.locator(`#stardust-host ${s}`);
  const board = async (p, address, nodes, o) => {
    await open(p, address, o);
    await p.waitForFunction((n) => (window.__slBoard?.nodes() || []).length === n, nodes, { timeout: T(25) }).catch(async () => {
      throw new Error(`the board of ${address} does not hold ${nodes} frames: ${j(await p.evaluate(() => (window.__slBoard?.nodes() || []).map((n) => n.id)))}`);
    });
    await p.waitForTimeout(1200);
  };
  const panelOn = async (p) => {
    if (!(await nx(p, 'panel')).open) await p.keyboard.press('c');
    await host(p)('.nx-panel.open').waitFor({ timeout: T(5) });
    await p.waitForTimeout(350);
  };
  const select = async (p, id) => {
    await p.evaluate((x) => window.__slBoard.select(x), id);
    await p.waitForTimeout(250);
  };
  const tools = (p) => p.locator('.sl-bd-tools button[data-tip]:not(.chev)').evaluateAll((b) => b.map((x) => x.dataset.tip));
  // a press as a person makes it, which says what could not be pressed
  const press = (loc, what) => loc.click({ timeout: T(10) }).catch(async (e) => {
    const over = await loc.evaluate((el) => {
      const b = el.getBoundingClientRect();
      const root = document.getElementById('stardust-host').shadowRoot;
      const top = root.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2) || document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
      return top ? `${top.localName}.${[...top.classList].join('.')} "${(top.textContent || '').replace(/\s+/g, ' ').slice(0, 80)}"` : 'nothing';
    }).catch(() => 'not read');
    throw new Error(`${what} could not be pressed (over it: ${over}): ${String(e?.message || e).split('\n')[0]}`);
  });
  const tool = (p, k) => p.locator(`.sl-bd-tools button[data-t="${k}"]`);
  const state = (p, id) => p.evaluate((x) => document.querySelector(`.sl-bd-node[data-id="${x}"] .sl-bd-st`)?.dataset.tip || '', id);
  const toasts = (p) => host(p)('.toast').allInnerTexts();
  // a note at a frame stands over the frame's toolbar and covers none of its tools
  const overTools = (p) => p.evaluate(() => {
    const n = document.getElementById('stardust-host').shadowRoot.querySelector('.nx-note-at')?.getBoundingClientRect();
    const t = document.querySelector('.sl-bd-tools:not([hidden])')?.getBoundingClientRect();
    if (!n || !t) return { note: !!n, tools: !!t };
    return { clear: n.bottom <= t.top + 1 || n.top >= t.bottom - 1, near: Math.abs(n.bottom - t.top) < 24 || Math.abs(n.top - t.bottom) < 24 };
  });
  // the calls of one route the page makes, with their bodies; answered by the step when `answer` is given (a function of the
  // body, or an object)
  const routed = async (p, route, answer) => {
    const got = [];
    await p.route(`**/api/${route}`, async (r) => {
      let body = null;
      try {
        body = r.request().postDataJSON();
      } catch {}
      got.push(body);
      if (answer === undefined) return r.continue();
      const a = typeof answer === 'function' ? answer(body) : answer;
      return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(a) });
    });
    return got;
  };
  // a save's lines in the open run's card, as drawn
  const told = (p) => host(p)('.nx-card.nx-run.open .nx-run-told').evaluateAll((els) => els.map((el) => ({ cls: el.className.replace('nx-run-told', '').trim(), spin: !!el.querySelector('.nx-spin'), text: el.textContent.replace(/\s+/g, ' ').trim() })));
  const settled = (p, tid) => p.waitForFunction((id) => {
    const x = window.__slNext.run(id)?.told;
    return !!x && x.kind !== 'work';
  }, tid, { timeout: T(12) }).catch(async () => {
    throw new Error(`the save did not end in its card: ${j(await told(p))}`);
  });
  const qf = `variant:${SEEDED.quoteFirst}`;
  const bold = `variant:${SEEDED.bolder}`;
  const short = `variant:${SEEDED.short}`;
  const np = `newpage:${SEEDED_NEWPAGE.thread}`;

  try {
    await step("the page's board (the twin of today's): a frame's tools, its card, its state and its More menu say a save in one of three verbs; with the switch off they are today's, word for word", async () => {
      // today's first: exactly what today's step holds of a variant's tools
      const off = await tab({ ui: null, space: PAGES });
      await board(off.p, '/blocks?sl-variants', 5, { next: false });
      await select(off.p, qf);
      const today = await tools(off.p);
      if (['Ask', 'Desktop view', 'Compare with what it came from', 'Open in a tab', 'Review', 'Save to DA', 'Delete', 'More'].join() !== today.join()) throw new Error(`a variant's tools: ${today}`);
      if (await off.p.evaluate(() => typeof window.__slNext !== 'undefined')) throw new Error('window.__slNext is there with the switch off');
      clean(off.problems, 'problems with the switch off');
      // the new interface: a draft variant
      const { p, problems } = await tab({ space: PAGES });
      await board(p, '/blocks?sl-variants', 5);
      await select(p, qf);
      let t = await tools(p);
      if (j(t) !== j(['Ask', 'Desktop view', 'Compare with what it came from', 'Open at full size', 'Review', 'Save to the site', 'Delete', 'More'])) throw new Error(`a variant's tools: ${j(t)}`);
      await panelOn(p);
      let r = await nx(p, 'run', 't_a');
      if (r.action.words !== 'Save to the site' || r.drawn.filled !== 1 || r.drawn.buttons.filter((b) => VERBS.includes(b)).length !== 1) throw new Error(`the card's one action: ${j(r.action)} ${j(r.drawn)}`);
      if (await state(p, qf) !== 'Draft') throw new Error(`a draft's state: ${await state(p, qf)}`);
      // its More menu: no row says code, and none says where a save goes in another word
      await tool(p, 'more').click();
      const rows = await p.locator('.sl-bd-menu button').allInnerTexts();
      await p.keyboard.press('Escape');
      if (!rows.length || rows.some((x) => OLD.test(x))) throw new Error(`the More menu's rows: ${j(rows)}`);
      // the verbs, as the hook says them
      const saves = await nx(p, 'saves');
      if (j(Object.values(saves.verbs).sort()) !== j([...VERBS].sort())) throw new Error(`the three verbs: ${j(saves.verbs)}`);
      await shot(p, 'page-board-variant');
      clean(problems, 'problems');
      // a new page's draft
      const n = await tab({ space: NEWPAGE });
      await board(n.p, '/blocks?sl-variants', 2);
      await select(n.p, np);
      t = await tools(n.p);
      if (!t.includes('Save to the site') || t.some((x) => OLD.test(x))) throw new Error(`a new page's tools: ${j(t)}`);
      clean(n.problems, 'problems on a new page');
      // a changed page, a draft: Keep as the page, on its tool and on its card
      const k = await tab({ space: KEEP });
      await board(k.p, '/blocks?sl-variants', 5);
      await select(k.p, bold);
      t = await tools(k.p);
      if (!t.includes('Keep as the page') || t.includes('Save to the site') || t.some((x) => OLD.test(x))) throw new Error(`a changed page's tools: ${j(t)}`);
      await panelOn(k.p);
      r = await nx(k.p, 'run', 't_b');
      if (r.action.words !== 'Keep as the page' || r.drawn.filled !== 1) throw new Error(`a changed page's card: ${j(r.action)} ${j(r.drawn)}`);
      if (await state(k.p, bold) !== 'A changed page, a draft') throw new Error(`a changed page's state: ${await state(k.p, bold)}`);
      clean(k.problems, 'problems on a changed page');
      // saved before: the states, why the tools are off, and the card with nothing more to save
      const s = await tab({ space: KEPT });
      await board(s.p, '/blocks?sl-variants', 5);
      await select(s.p, short);
      const offTips = () => s.p.locator('.sl-bd-tools button[aria-disabled="true"]').evaluateAll((b) => b.map((x) => `${x.dataset.t}: ${x.dataset.tip}`));
      let whys = await offTips();
      if (await state(s.p, short) !== 'Saved to the site' || j(whys) !== j(['da: It is saved to the site', 'del: It is on the site: it stays there'])) throw new Error(`a variant saved to the site: ${await state(s.p, short)} ${j(whys)}`);
      await select(s.p, bold);
      whys = await offTips();
      if (await state(s.p, bold) !== 'Kept as the page' || j(whys) !== j(['da: It is kept as the page', 'del: It is on the site: it stays there'])) throw new Error(`a changed page kept: ${await state(s.p, bold)} ${j(whys)}`);
      await panelOn(s.p);
      r = await nx(s.p, 'run', 't_b');
      if (VERBS.includes(r.action?.words) || r.drawn.buttons.some((b) => VERBS.includes(b)) || !/kept as the page/.test(r.lines.at(-1))) throw new Error(`the card of a changed page that is kept: ${j(r.action)} ${j(r.drawn)} ${j(r.lines.at(-1))}`);
      const rs = await nx(s.p, 'run', 't_a');
      if (!/3 variants made: 1 saved to the site/.test(rs.lines.at(-1))) throw new Error(`the run of a variant saved: ${j(rs.lines.at(-1))}`);
      // with the switch off the same things are today's
      const o2 = await tab({ ui: null, space: KEPT });
      await board(o2.p, '/blocks?sl-variants', 5, { next: false });
      await select(o2.p, short);
      const was = { state: await state(o2.p, short), whys: await o2.p.locator('.sl-bd-tools button[aria-disabled="true"]').evaluateAll((b) => b.map((x) => `${x.dataset.t}: ${x.dataset.tip}`)) };
      if (was.state !== 'Saved to DA' || j(was.whys) !== j(['da: It is saved to DA', 'del: It is written to DA: it stays there'])) throw new Error(`today's saved variant: ${j(was)}`);
      await select(o2.p, bold);
      const wasKept = { state: await state(o2.p, bold), whys: await o2.p.locator('.sl-bd-tools button[aria-disabled="true"]').evaluateAll((b) => b.map((x) => `${x.dataset.t}: ${x.dataset.tip}`)) };
      if (wasKept.state !== 'Saved as a version' || j(wasKept.whys) !== j(['da: It is saved as a version', 'del: It is written to DA: it stays there'])) throw new Error(`today's changed page saved: ${j(wasKept)}`);
      clean(s.problems, 'problems on what was saved');
      clean(o2.problems, 'problems with the switch off, saved');
    });

    await step("a block's board (the twin of today's): a direction and a block spun off are saved for the developers; with the switch off their tools are today's, word for word; without the extension the save says so beside the frame", async () => {
      const off = await tab({ ui: null, space: PAGES });
      await open(off.p, '/eds?sl-component=cards', { next: false });
      const ready = (p) => p.waitForFunction(() => (window.__slBoard?.nodes() || []).some((x) => x.kind === 'direction') && document.querySelector('.sl-bd-node[data-id="block:cards-editorial"] .cards-editorial')?.dataset.direction === '1', null, { timeout: T(25) });
      await ready(off.p);
      await off.p.waitForTimeout(1200);
      await select(off.p, 'block:cards-editorial');
      const today = await tools(off.p);
      if (today.join(' | ') !== 'Ask | Desktop view | Compare with what it came from | Open its board: a block in its own right, with its own variants and directions | Review | Save it on a branch of its own: choosing it replaces the block\'s code | Delete | More') throw new Error(`a direction's tools: ${today.join(' | ')}`);
      await select(off.p, 'block:offer-cards');
      const todaySpun = await tools(off.p);
      if (!todaySpun.includes('Save it as a new block, on a branch of its own') || !todaySpun.includes('Delete')) throw new Error(`a spun-off block's tools: ${todaySpun.join(' | ')}`);
      // (today, without the extension, the save is a toast)
      await tool(off.p, 'code').click();
      await host(off.p)('.toast').first().waitFor({ timeout: T(5) });
      const said = await toasts(off.p);
      if (j(said) !== j(['Saving a block to the site needs the Stardust extension.'])) throw new Error(`today's toast: ${j(said)}`);
      clean(off.problems, 'problems with the switch off');
      // the new interface
      const { p, problems } = await tab({ space: PAGES });
      await open(p, '/eds?sl-component=cards');
      await ready(p);
      await p.waitForTimeout(1200);
      await select(p, 'block:cards-editorial');
      let t = await tools(p);
      if (t.join(' | ') !== 'Ask | Desktop view | Compare with what it came from | Open its board: a block in its own right, with its own variants and directions | Review | Save for the developers: choosing it replaces the block\'s code | Delete | More') throw new Error(`a direction's tools: ${t.join(' | ')}`);
      await select(p, 'block:offer-cards');
      t = await tools(p);
      if (!t.includes('Save for the developers, as a new block') || !t.includes('Delete') || t.some((x) => /\bbranch\b|\bDA\b/.test(x))) throw new Error(`a spun-off block's tools: ${t.join(' | ')}`);
      const b = await nx(p, 'board');
      const acts = b.frames.filter((f) => ['block:cards-editorial', 'block:offer-cards'].includes(f.id)).map((f) => f.action?.words);
      if (j(acts) !== j(['Save for the developers', 'Save for the developers'])) throw new Error(`their one action: ${j(acts)}`);
      // pressed, with no extension: a note at the frame, which stays; no toast; nothing asked of the server
      const wrote = await routed(p, 'block/written');
      await tool(p, 'code').click();
      await p.waitForFunction(() => window.__slNext.notes().some((x) => x.words === 'Saving for the developers needs the Stardust extension.'), null, { timeout: T(5) }).catch(async () => {
        throw new Error(`the save without the extension: ${j({ notes: await nx(p, 'notes'), toasts: await toasts(p) })}`);
      });
      const note = (await nx(p, 'notes')).find((x) => x.words === 'Saving for the developers needs the Stardust extension.');
      const where = await overTools(p);
      if (note.at !== 'div.sl-bd-tools' || !where.clear || !where.near || (await nx(p, 'saves')).frame !== 'block:offer-cards' || (await toasts(p)).length || wrote.length) throw new Error(`where the note stands: ${j({ note, where, saves: await nx(p, 'saves'), toasts: await toasts(p), wrote })}`);
      await p.waitForTimeout(6000);
      if (!(await nx(p, 'notes')).some((x) => x.words === note.words)) throw new Error('the note went by itself');
      await shot(p, 'block-board-spun');
      clean(problems, 'problems');
    });

    await step('a save is the person\'s own press: a click made by code, on the tool or on the card\'s button, saves nothing; the person\'s press saves once, the plan says what is in it, and the card, "Details", the frame and the toolbar\'s line say where it went', async () => {
      const { p, problems } = await tab({ space: PAGES });
      await board(p, '/blocks?sl-variants', 5);
      const url = `${MINE}${SEEDED.bolder}`;
      const writes = await routed(p, 'pages/write', (body) => ({ urls: Object.fromEntries((body?.pages || []).map((d) => [d.path, `${MINE}${d.path}`])), left: [], via: 'server' }));
      // (and its record of what was written: this smoke's server keeps none for an address that is not a site's preview)
      const sets = await p.evaluate(() => JSON.parse(JSON.stringify(window.__slBoard.pages.state.sets)));
      for (const v of sets.find((x) => x.id === 'vs_bbbbb2').variants) {
        delete v.draft;
        v.url = url;
      }
      const kept = await routed(p, 'variants/written', { sets });
      await panelOn(p);
      await select(p, bold);
      // a script of the page clicks the tool, then the card's button, in every way it can; and a label for the tool is pressed
      const tried = await p.evaluate(async () => {
        const root = document.getElementById('stardust-host').shadowRoot;
        const tl = document.querySelector('.sl-bd-tools button[data-t="da"]');
        const card = root.querySelector('.nx-card.nx-run.open .nx-btn.fill');
        const n = [tl, card].filter(Boolean).length;
        for (const b of [tl, card]) {
          b.click();
          b.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true, cancelable: true }));
          b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true }));
          b.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true, cancelable: true }));
          await new Promise((ok) => setTimeout(ok, 0));
          b.click();
          await new Promise((ok) => requestAnimationFrame(ok));
          b.click();
        }
        return n;
      });
      await p.waitForTimeout(600);
      let s = await nx(p, 'saves');
      let r = await nx(p, 'run', 't_b');
      if (tried !== 2 || writes.length || r.told || s.refused < 6 || s.frame) throw new Error(`clicks made by code: ${j({ tried, writes: writes.length, told: r.told, saves: s })}`);
      // a key held on a button of the page's own while a script clicks the tool: nothing
      await p.evaluate(() => {
        const b = document.createElement('button');
        b.id = 'elsewhere';
        b.textContent = 'Elsewhere';
        b.style.cssText = 'position:fixed;left:0;bottom:0;z-index:2147483647';
        document.body.append(b);
        b.focus();
      });
      await p.keyboard.down(' ');
      await p.evaluate(() => document.querySelector('.sl-bd-tools button[data-t="da"]').click());
      await p.keyboard.up(' ');
      await p.evaluate(() => document.getElementById('elsewhere').remove());
      await p.waitForTimeout(300);
      if (writes.length || (await p.evaluate(() => window.__slBoard.nodes().length)) !== 5) throw new Error(`a click made by code inside a key held elsewhere: ${writes.length} writes, ${await p.evaluate(() => window.__slBoard.nodes().length)} frames`);
      // the person's press on the card's button: one save
      await host(p)('.nx-card.nx-run.open .nx-btn.fill').click();
      await settled(p, 't_b');
      await p.waitForTimeout(500);
      r = await nx(p, 'run', 't_b');
      s = await nx(p, 'saves');
      if (writes.length !== 1 || s.frame !== bold || kept.length !== 1 || kept[0].setId !== 'vs_bbbbb2' || j(kept[0].urls) !== j({ [SEEDED.bolder]: url })) throw new Error(`the person's press: ${j({ writes: writes.length, saves: s, kept })}`);
      if (writes[0].says?.length !== 1 || writes[0].says[0].name !== 'Quote first, bolder' || typeof writes[0].says[0].what !== 'string') throw new Error(`what is in the save: ${j(writes[0].says)}`);
      // the toolbar's line said it, once, as the save ended
      await p.waitForFunction(() => window.__slNext.bar().words === '✓ Saved to the site: Quote first, bolder', null, { timeout: T(3) }).catch(async () => {
        throw new Error(`the toolbar's line after the save: ${j((await nx(p, 'bar')).words)}`);
      });
      const drawn = await told(p);
      const done = drawn.find((x) => x.cls === 'done');
      if (!done || !done.text.startsWith('Saved to the site, in its preview: 1 of 1.') || drawn.some((x) => x.spin || x.cls === 'failed') || (await toasts(p)).length) throw new Error(`what the card says: ${j({ drawn, toasts: await toasts(p) })}`);
      // (what the card was told, as words: the sentence, and nothing of what "Details" folds)
      if (r.told.words !== 'Saved to the site, in its preview: 1 of 1.') throw new Error(`the words of what the card was told: ${j(r.told.words)}`);
      // "Details": folded, and no address stands outside it; pressed, the address
      const det = host(p)('.nx-card.nx-run.open .nx-run-told.done .nx-details');
      const fold = async () => ({ more: await det.locator('.nx-details-more').innerText(), hidden: await det.locator('.nx-details-in').evaluate((el) => el.hidden), inside: await det.locator('.nx-details-in').evaluate((el) => el.textContent), out: await host(p)('.nx-card.nx-run.open .nx-run-told.done > span').evaluate((el) => [...el.childNodes].filter((x) => !(x.classList && x.classList.contains('nx-details'))).map((x) => x.textContent).join('')) });
      let f = await fold();
      if (f.more !== 'Details' || !f.hidden || f.out.includes('http') || f.out.includes('/drafts/') || !f.inside.includes(url)) throw new Error(`"Details", folded: ${j(f)}`);
      await det.locator('.nx-details-more').click();
      f = await fold();
      if (f.more !== 'Hide details' || f.hidden) throw new Error(`"Details", pressed: ${j(f)}`);
      // the frame, its card's way forward, and the toolbar's line
      await p.waitForFunction((id) => document.querySelector(`.sl-bd-node[data-id="${id}"] .sl-bd-st`)?.dataset.tip === 'Saved to the site', bold, { timeout: T(6) }).catch(async () => {
        throw new Error(`the frame after its save: ${j({ state: await state(p, bold), nodes: await p.evaluate(() => window.__slBoard.nodes().map((n) => `${n.id} ${n.state}`)) })}`);
      });
      r = await nx(p, 'run', 't_b');
      if (VERBS.includes(r.action?.words)) throw new Error(`the card still offers a save: ${j(r.action)}`);
      await shot(p, 'saved-to-the-site');
      clean(problems, 'problems');
      // with the switch off the same save sends today's call, with no `says`, and says it in today's words
      const off = await tab({ ui: null, space: KEEP });
      await board(off.p, '/blocks?sl-variants', 5, { next: false });
      const w0 = await routed(off.p, 'pages/write', (body) => ({ urls: Object.fromEntries((body?.pages || []).map((d) => [d.path, `${MINE}${d.path}`])), left: [], via: 'server' }));
      await select(off.p, qf);
      await tool(off.p, 'da').click();
      await off.p.waitForFunction(() => [...document.querySelectorAll('.sl-cv-props.sl-pg-panel .sl-pv-log li')].some((l) => /^Saved to DA and previewed, never published: 1 of 1\.$/.test(l.textContent)), null, { timeout: T(12) }).catch(async () => {
        throw new Error(`today's save: ${j(await off.p.evaluate(() => [...document.querySelectorAll('.sl-cv-props.sl-pg-panel .sl-pv-log li')].map((l) => l.textContent).slice(-4)))}`);
      });
      const lines = await off.p.evaluate(() => [...document.querySelectorAll('.sl-cv-props.sl-pg-panel .sl-pv-log li')].map((l) => l.textContent));
      // (the call's fields are the same in both interfaces but for `says`, which only the new one sends)
      const fields = (b) => Object.keys(b).filter((x) => x !== 'says').sort();
      if (w0.length !== 1 || 'says' in w0[0] || j(fields(w0[0])) !== j(fields(writes[0])) || !['path', 'set', 'pages', 'blocks', 'looks'].every((x) => x in w0[0]) || !lines.includes('Saving quote-first to DA…')) throw new Error(`today's call and words: ${j({ off: Object.keys(w0[0] || {}), on: Object.keys(writes[0]), lines: lines.slice(-4) })}`);
      clean(off.problems, 'problems with the switch off');
    });

    await step('a save that fails, a changed page kept and a new page saved each say it in their verb\'s words, in the card; no toast', async () => {
      // a failure
      const a = await tab({ space: KEEP });
      await board(a.p, '/blocks?sl-variants', 5);
      let answer = { error: 'The site said no.' };
      const writes = await routed(a.p, 'pages/write', () => answer);
      await panelOn(a.p);
      await select(a.p, qf);
      await host(a.p)('.nx-card.nx-run.open .nx-btn.fill').click();
      await settled(a.p, 't_a');
      let r = await nx(a.p, 'run', 't_a');
      if (r.told.kind !== 'failed' || r.told.words !== 'Not saved to the site. The site said no.' || (await toasts(a.p)).length || r.action.words !== 'Save to the site') throw new Error(`a save that failed: ${j({ told: r.told, action: r.action, toasts: await toasts(a.p) })}`);
      // a changed page: Keep as the page, pressed on the frame's own tool
      answer = { version: { slug: 'quote-first-bold', branch: 'sl-quote-first-bold', path: '/drafts/stardust/blocks/versions/quote-first-bold', url: `${MINE}/drafts/stardust/blocks/versions/quote-first-bold` }, left: [] };
      await select(a.p, bold);
      await tool(a.p, 'da').click();
      await settled(a.p, 't_b');
      await a.p.waitForFunction(() => window.__slNext.bar().words === '✓ Kept as the page: Quote first, bolder', null, { timeout: T(3) }).catch(async () => {
        throw new Error(`the toolbar's line after a page was kept: ${j((await nx(a.p, 'bar')).words)}`);
      });
      r = await nx(a.p, 'run', 't_b');
      const kept = writes.at(-1);
      if (r.told.kind !== 'done' || !r.told.words.startsWith('Kept as the page. The page people see is untouched: open it.') || kept.version !== 'Quote first, bolder' || kept.says?.[0]?.name !== 'Quote first, bolder') throw new Error(`a changed page kept: ${j({ told: r.told, body: { version: kept.version, says: kept.says } })}`);
      const shown = await host(a.p)('.nx-card.nx-run.open .nx-run-told.done > span').evaluate((el) => ({ out: [...el.childNodes].filter((x) => !(x.classList && x.classList.contains('nx-details'))).map((x) => x.textContent).join(''), inside: el.querySelector('.nx-details-in')?.textContent || '', hidden: el.querySelector('.nx-details-in')?.hidden }));
      if (/sl-quote-first-bold|\bbranch\b/.test(shown.out) || !shown.inside.includes('On the branch sl-quote-first-bold.') || !shown.hidden) throw new Error(`the branch stands only behind "Details": ${j(shown)}`);
      if ((await toasts(a.p)).length) throw new Error(`a toast after a page was kept: ${j(await toasts(a.p))}`);
      if (!(await nx(a.p, 'toasts')).every((x) => !/Kept|Saved|Not saved/.test(x))) throw new Error(`a save was said in a toast: ${j(await nx(a.p, 'toasts'))}`);
      await shot(a.p, 'kept-as-the-page');
      clean(a.problems, 'problems');
      // a new page
      const n = await tab({ space: NEWPAGE });
      await board(n.p, '/blocks?sl-variants', 2);
      const w2 = await routed(n.p, 'pages/write', () => ({ url: `${MINE}${SEEDED_NEWPAGE.path}`, branch: 'sl-a-seeded-new-page', left: [], via: 'server' }));
      await panelOn(n.p);
      await select(n.p, np);
      await tool(n.p, 'da').click();
      await settled(n.p, SEEDED_NEWPAGE.thread);
      await n.p.waitForTimeout(400);
      r = await nx(n.p, 'run', SEEDED_NEWPAGE.thread);
      if (!r.told.words.startsWith(`Saved to the site, in its preview: open ${SEEDED_NEWPAGE.path}. Its new blocks are saved for the developers.`) || j(w2[0]?.says) !== j([{ name: SEEDED_NEWPAGE.path, what: SEEDED_NEWPAGE.title }]) || (await toasts(n.p)).length) throw new Error(`a new page saved: ${j({ told: r.told, says: w2[0]?.says, toasts: await toasts(n.p) })}`);
      // (whether the frame then reads as written is the server's record of the page, which this smoke has no deployment for)
      clean(n.problems, 'problems on a new page');
    });

    await step("a block's board: a look saved for the developers through its window, by the person's press alone; the result is in the window's list, in the frame's card and on the line; a copy the browser refuses is a note with the address; a block made here opens Versions with one grey line", async () => {
      const { p, problems } = await tab({ space: LOOKS });
      await open(p, '/blocks?sl-component=teaser');
      await p.waitForSelector('.sl-bd-node [data-block-name="teaser"]', { timeout: T(15) });
      await p.waitForTimeout(800);
      await select(p, 'block:teaser');
      await press(tool(p, 'ask'), "the frame's Ask");
      await host(p)('.nx-ask textarea').fill('Make a new variant with a bolder title');
      await host(p)('.nx-ask textarea').press('Enter');
      await p.waitForFunction(() => window.__slBoard.nodes().some((n) => n.kind === 'look') && !Object.keys(window.__stardustLive.state.working).length, null, { timeout: T(25) });
      await p.waitForTimeout(900);
      const look = (await nx(p, 'board')).frames.find((x) => x.id.startsWith('look:'));
      await select(p, 'block:teaser');
      await select(p, look.id);
      const t = await tools(p);
      if (!t.includes('Save for the developers') || t.some((x) => OLD.test(x)) || look.action?.words !== 'Save for the developers') throw new Error(`the look's tools and action: ${j(t)} ${j(look.action)}`);
      const codes = await routed(p, 'blocks/code', { branch: 'sl-teaser-look', pr: 'https://example.com/pull/7', left: [], via: 'server' });
      await routed(p, 'block/written', { ok: true });
      // the card's button opens the window: its title and its button are the verb
      await press(host(p)('.nx-card.open .nx-way-box .nx-btn.fill'), "the card's Save for the developers");
      const dlg = host(p)('.npdlg.cvsave');
      await dlg.waitFor({ timeout: T(10) });
      const go = dlg.locator('[data-cs="save"]');
      await p.waitForFunction(() => document.getElementById('stardust-host').shadowRoot.querySelector('.npdlg.cvsave [data-cs="save"]')?.disabled === false, null, { timeout: T(40) }).catch(async () => {
        throw new Error(`the window never offered the save: ${j(await dlg.innerText().catch(() => ''))}`);
      });
      const win = { title: await dlg.locator('h2').innerText(), label: await dlg.getAttribute('aria-label'), button: await go.innerText() };
      if (win.title !== 'Save Teaser for the developers' || win.label !== 'Save the block for the developers' || win.button !== 'Save for the developers') throw new Error(`the window's words: ${j(win)}`);
      // a script's click on the window's button writes nothing
      await p.evaluate(() => {
        const b = document.getElementById('stardust-host').shadowRoot.querySelector('.npdlg.cvsave [data-cs="save"]');
        b.click();
        b.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }));
      });
      await p.waitForTimeout(400);
      if (codes.length || await go.innerText() !== 'Save for the developers') throw new Error(`a click made by code on the window's button: ${codes.length} calls, the button reads ${await go.innerText()}`);
      // the person's press
      await press(go, "the window's Save for the developers");
      await p.waitForFunction(() => (window.__slNext.saves().told || []).some((x) => x.kind === 'done'), null, { timeout: T(12) }).catch(async () => {
        throw new Error(`the save did not end: ${j({ saves: await nx(p, 'saves'), list: await dlg.locator('.np-log').innerText().catch(() => '') })}`);
      });
      const list = await dlg.locator('.np-log li').last().evaluate((el) => ({ out: [...el.childNodes].filter((x) => !(x.classList && x.classList.contains('nx-details'))).map((x) => x.textContent).join(''), inside: el.querySelector('.nx-details-in')?.textContent || '' }));
      if (codes.length !== 1 || !Array.isArray(codes[0].says) || !codes[0].says.length || list.out !== 'Saved for the developers: Teaser.' || !list.inside.includes('On the branch sl-teaser-look.') || !list.inside.includes('https://example.com/pull/7')) throw new Error(`the window's list: ${j({ calls: codes.length, says: codes[0]?.says, list })}`);
      // the window goes by itself; the result stays in the frame's card, and was said on the line
      await dlg.waitFor({ state: 'detached', timeout: T(8) });
      const s = await nx(p, 'saves');
      const inCard = await host(p)('.nx-card.open .nx-bs-told').evaluate((el) => ({ text: el.querySelector('.nx-run-told > span').firstChild.textContent, details: el.querySelector('.nx-details-more')?.textContent, hidden: el.querySelector('.nx-details-in')?.hidden })).catch(() => null);
      if (s.frame !== look.id || s.told[0]?.frame !== look.id || !inCard || inCard.text !== 'Saved for the developers: Teaser.' || inCard.details !== 'Details' || !inCard.hidden || (await toasts(p)).length) throw new Error(`the result in the frame's card: ${j({ saves: s, inCard, toasts: await toasts(p) })}`);
      if (!(await nx(p, 'toasts')).every((x) => !/saved|Saved/.test(x))) throw new Error(`the save was said in a toast: ${j(await nx(p, 'toasts'))}`);
      await shot(p, 'saved-for-the-developers');
      // a write that fails: the window's list and the frame's card say so in the verb's words
      await p.unroute('**/api/blocks/code');
      await routed(p, 'blocks/code', { error: 'The repository said no.' });
      await host(p)('.nx-card.open .nx-way-box .nx-btn.fill').click().catch(() => tool(p, 'code').click());
      await dlg.waitFor({ timeout: T(10) });
      await p.waitForFunction(() => document.getElementById('stardust-host').shadowRoot.querySelector('.npdlg.cvsave [data-cs="save"]')?.disabled === false, null, { timeout: T(40) });
      await go.click();
      await p.waitForFunction(() => (window.__slNext.saves().told || []).some((x) => x.kind === 'failed'), null, { timeout: T(12) });
      const failed = { list: await dlg.locator('.np-log li').last().innerText(), told: (await nx(p, 'saves')).told[0], button: await go.innerText() };
      if (failed.list !== 'Not saved for the developers. The repository said no.' || failed.told.words !== 'Not saved for the developers. The repository said no. Nothing was written.' || failed.button !== 'Save for the developers' || (await toasts(p)).length) throw new Error(`a write that failed: ${j(failed)}`);
      await dlg.locator('[data-cs="cancel"]').click();
      // a copy the browser refuses: a note at the frame with the address, selected, which stays; "Its address is copied." is still a toast
      await p.evaluate(() => {
        window.__copies = 0;
        Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: () => { window.__copies += 1; return window.__copyOk ? Promise.resolve() : Promise.reject(new Error('refused')); } } });
      });
      await select(p, look.id);
      await press(tool(p, 'more'), "the frame's More");
      await press(p.locator('.sl-bd-menu [data-m="copy"]'), "the menu's Copy its address");
      await p.waitForFunction(() => window.__slNext.notes().some((x) => /^http/.test(x.words)), null, { timeout: T(5) }).catch(async () => {
        throw new Error(`the refused copy: ${j({ notes: await nx(p, 'notes'), toasts: await toasts(p) })}`);
      });
      const copied = (await nx(p, 'notes')).find((x) => /^http/.test(x.words));
      const picked = await host(p)('.nx-note-at.nx-note-sel').count();
      const where = await overTools(p);
      if (copied.at !== 'div.sl-bd-tools' || !where.clear || !copied.words.includes('sl-component=teaser') || (await toasts(p)).length || picked !== 1) throw new Error(`the note of a refused copy: ${j({ copied, where, picked, toasts: await toasts(p) })}`);
      await p.waitForTimeout(6500);
      if (!(await nx(p, 'notes')).some((x) => x.words === copied.words)) throw new Error('the note with the address went by itself');
      await p.evaluate(() => { window.__copyOk = true; });
      await press(tool(p, 'more'), "the frame's More, again");
      await press(p.locator('.sl-bd-menu [data-m="copy"]'), "the menu's Copy its address, again");
      await host(p)('.toast').first().waitFor({ timeout: T(5) });
      if (j(await toasts(p)) !== j(['Its address is copied.'])) throw new Error(`a copy that works: ${j(await toasts(p))}`);
      clean(problems, 'problems');
      // a block made here (a direction's own board): its look has no code of its own to save; the tool opens Versions with
      // one grey line at its head, and raises no toast
      const m = await tab({ space: PAGES });
      await open(m.p, '/eds?sl-component=cards-editorial');
      await m.p.waitForFunction(() => (window.__slBoard?.nodes() || []).some((x) => x.kind === 'look'), null, { timeout: T(25) });
      await m.p.waitForTimeout(1200);
      const airy = (await nx(m.p, 'board')).frames.find((x) => x.id.startsWith('look:'));
      await select(m.p, airy.id);
      await tool(m.p, 'code').click();
      await m.p.waitForFunction(() => !!window.__slNext.versions?.()?.open, null, { timeout: T(8) }).catch(async () => {
        throw new Error(`Versions did not open: ${j({ versions: await nx(m.p, 'versions'), notes: await nx(m.p, 'notes'), toasts: await toasts(m.p) })}`);
      });
      const head = (await nx(m.p, 'notes')).find((x) => x.at === 'versions:head');
      if (head?.words !== "Saving the version to the site writes this block's code." || (await toasts(m.p)).length) throw new Error(`the versions card's line: ${j({ head, toasts: await toasts(m.p) })}`);
      await m.p.keyboard.press('Escape');
      clean(m.problems, 'problems on a block made here');
    });

    await step('what is in a version: one line for each part the save writes; two parts of one name are two lines, each with its change, and two comments at one part are one', async () => {
      const { p, problems } = await tab({ space: SAYS });
      await open(p, '/blocks');
      await p.waitForFunction(() => (window.__slNext.panel?.().cards || []).filter((c) => c.kind === 'change').length === 3 || window.__stardustLive.state.threads.length === 3, null, { timeout: T(15) });
      await p.waitForTimeout(600);
      const got = await p.evaluate(() => ({ says: window.__slNext.saving.says('version', {}), on: [...document.querySelectorAll('main .teaser h2')].map((h) => `${getComputedStyle(h).letterSpacing} ${getComputedStyle(h).textTransform}`) }));
      if (j(got.on) !== j(['1px uppercase', '1px none'])) throw new Error(`the three changes are not on the page: ${j(got.on)}`);
      const says = got.says;
      if (says.length !== 2) throw new Error(`${says.length} lines for two parts: ${j(says)}`);
      if (says[0].name !== says[1].name || !says[0].name) throw new Error(`the two parts are not of one name (the step needs them to be): ${j(says)}`);
      const first = says[0].what.split(', ');
      if (first.length !== 2 || first[0] === first[1] || says[1].what !== first[0]) throw new Error(`the first part's two changes in one line, the second part's own change in its line: ${j(says)}`);
      clean(problems, 'problems');
    });

    await step('a source that is something Stardust remembers opens "What Stardust remembers" at its row: the row holds the label\'s words, is in sight and is marked; a record that states nothing is said by its label', async () => {
      const { p, problems } = await tab({ space: MEM });
      await open(p, '/blocks');
      const first = PREFS[0];
      await panelOn(p);
      const card = host(p)('.nx-panel .nx-card').filter({ hasText: 'No sticky bars on phones.' }).first();
      await card.waitFor({ timeout: T(8) });
      if (!(await card.evaluate((el) => el.classList.contains('open')))) await press(card, "the answer's card");
      const src = host(p)('.nx-card.open .nx-srcs [data-nxa="src"]');
      await src.first().waitFor({ timeout: T(5) }).catch(async () => {
        throw new Error(`the answer's card shows no source: ${j({ cards: (await nx(p, 'panel')).cards, card: await host(p)('.nx-card.open').innerText().catch(() => '') }).slice(0, 700)}`);
      });
      const labels = (await src.allInnerTexts()).map((x) => x.replace(/\s+/g, ' ').trim());
      if (labels.length !== 2 || !labels[0].startsWith(first.says)) throw new Error(`the answer's sources: ${j(labels)}`);
      await press(src.nth(0), "the first source's label");
      await host(p)('.xmem .it').first().waitFor({ timeout: T(10) }).catch(async () => {
        throw new Error(`the view did not list anything: ${j(await host(p)('.xmem').innerText().catch(() => ''))}`);
      });
      await p.waitForTimeout(400);
      const at = await p.evaluate((words) => {
        const v = document.getElementById('stardust-host').shadowRoot.querySelector('.xmem');
        const body = v.querySelector('.body').getBoundingClientRect();
        const rows = [...v.querySelectorAll('.it')];
        const row = rows.find((x) => x.querySelector('.say')?.textContent === words);
        const b = row?.getBoundingClientRect();
        return { rows: rows.length, found: !!row, marked: rows.filter((x) => x.classList.contains('nx-mem-at')).map((x) => x.querySelector('.say')?.textContent), inSight: !!b && b.height > 0 && b.top >= body.top - 1 && b.bottom <= Math.min(body.bottom, innerHeight) + 1, last: rows.at(-1)?.querySelector('.say')?.textContent };
      }, first.says);
      if (at.rows < 14 || !at.found) throw new Error(`the view does not list what the record states: ${j(at)}`);
      if (!at.inSight || j(at.marked) !== j([first.says])) throw new Error(`the view did not open at the row of the label: ${j(at)}`);
      await shot(p, 'remembers-at-its-row');
      await press(host(p)('.xmem [data-m="close"]'), "the view's Close");
      await host(p)('.xmem').waitFor({ state: 'detached', timeout: T(5) });
      // a record that states nothing has no row: the view says so, by the label
      await press(src.nth(1), "the second source's label");
      await host(p)('.xmem .ft .note').waitFor({ timeout: T(10) });
      await p.waitForFunction(() => /is a record of what was done/.test(document.getElementById('stardust-host').shadowRoot.querySelector('.xmem .ft .note')?.textContent || ''), null, { timeout: T(8) }).catch(async () => {
        throw new Error(`a record with no row: ${j(await host(p)('.xmem .ft .note').innerText().catch(() => ''))}`);
      });
      const foot = await host(p)('.xmem .ft .note').innerText();
      if (foot !== '“the quote” is a record of what was done. This view lists what was stated or agreed, and that record states nothing.' || await host(p)('.xmem .nx-mem-at').count()) throw new Error(`the view's foot: ${j(foot)}`);
      await press(host(p)('.xmem [data-m="close"]'), "the view's Close");
      clean(problems, 'problems');
    });

    await step('after the review: a save that fails with the conversation closed is said at the frame, in sight; with its card open the card says it and no note is added', async () => {
      const { p, problems } = await tab({ space: CLOSED });
      await board(p, '/blocks?sl-variants', 5);
      await routed(p, 'pages/write', { error: 'The site said no.' });
      await select(p, qf);
      await press(tool(p, 'da'), "the frame's Save to the site");
      await p.waitForFunction(() => window.__slNext.run('t_a')?.told?.kind === 'failed', null, { timeout: T(12) });
      await p.waitForTimeout(300);
      let seen = { panel: (await nx(p, 'panel')).open, notes: (await nx(p, 'notes')).map((x) => `${x.at}: ${x.words}`), toasts: await toasts(p), where: await overTools(p) };
      if (seen.panel || j(seen.notes) !== j(['div.sl-bd-tools: Not saved to the site. The site said no.']) || seen.toasts.length || !seen.where.clear) throw new Error(`a save that failed with the conversation closed: ${j(seen)}`);
      // with the card open the card says it, and no note is added
      await panelOn(p);
      await select(p, bold);
      await select(p, qf);
      await press(host(p)('.nx-card.nx-run.open .nx-btn.fill'), "the card's Save to the site");
      await p.waitForTimeout(1200);
      seen = { told: (await nx(p, 'run', 't_a')).told, notes: (await nx(p, 'notes')).map((x) => x.words) };
      if (seen.told.kind !== 'failed' || seen.notes.length) throw new Error(`a save that failed with its card open: ${j(seen)}`);
      clean(problems, 'problems');
    });

    await step('after the review: a save of which nothing reached the preview is a failure line, never a result, and the toolbar\'s line says no save', async () => {
      const { p, problems } = await tab({ space: CLOSED });
      await board(p, '/blocks?sl-variants', 5);
      // the write went, no address came back
      await routed(p, 'pages/write', { urls: {}, left: ['The preview said no.'], via: 'server' });
      await panelOn(p);
      await select(p, qf);
      await press(host(p)('.nx-card.nx-run.open .nx-btn.fill'), "the card's Save to the site");
      await p.waitForFunction(() => /^(Saved|Not saved) to the site/.test(window.__slNext.run('t_a')?.told?.words || ''), null, { timeout: T(12) }).catch(async () => {
        throw new Error(`the save did not end: ${j((await nx(p, 'run', 't_a')).told)}`);
      });
      const r = await nx(p, 'run', 't_a');
      const drawn = await told(p);
      if (r.told.kind !== 'failed' || r.told.words !== "Not saved to the site. It did not reach the site's preview." || drawn.some((x) => x.cls === 'done') || r.action.words !== 'Save to the site' || (await nx(p, 'bar')).words.startsWith('✓') || (await toasts(p)).length) throw new Error(`nothing reached the preview: ${j({ told: r.told, drawn, action: r.action, line: (await nx(p, 'bar')).words })}`);
      clean(problems, 'problems');
    });

    await step('after the review: the note at a frame goes when another frame is selected, when the frame is let go, and at Escape', async () => {
      const { p, problems } = await tab({ space: PAGES });
      await open(p, '/eds?sl-component=cards');
      await p.waitForFunction(() => (window.__slBoard?.nodes() || []).some((x) => x.kind === 'direction') && document.querySelector('.sl-bd-node[data-id="block:cards-editorial"] .cards-editorial')?.dataset.direction === '1', null, { timeout: T(25) });
      await p.waitForTimeout(1200);
      const WORDS = 'Saving for the developers needs the Stardust extension.';
      const noted = async () => (await nx(p, 'notes')).filter((x) => x.words === WORDS).length;
      const raise = async (id) => {
        await select(p, id);
        await press(tool(p, 'code'), `the Save for the developers of ${id}`);
        await p.waitForFunction((w) => window.__slNext.notes().some((x) => x.words === w), WORDS, { timeout: T(5) });
      };
      const gone = (what) => p.waitForFunction((w) => !window.__slNext.notes().some((x) => x.words === w) && !document.getElementById('stardust-host').shadowRoot.querySelector('.nx-note-at'), WORDS, { timeout: T(2) }).catch(async () => {
        throw new Error(`the note is still there after ${what}: ${j(await nx(p, 'notes'))}`);
      });
      await raise('block:offer-cards');
      await select(p, 'block:cards-editorial');
      await gone('another frame was selected');
      await raise('block:cards-editorial');
      await select(p, null);
      await gone('the frame was let go');
      await raise('block:offer-cards');
      await p.keyboard.press('Escape');
      await gone('Escape');
      if (await noted() || (await toasts(p)).length) throw new Error(`after the three: ${j({ notes: await nx(p, 'notes'), toasts: await toasts(p) })}`);
      clean(problems, 'problems');
    });

    await step('after the review: where a save has no card to say it and its words are a toast, nothing of "Details" is in the toast', async () => {
      const { p, problems } = await tab({ space: TOAST });
      await board(p, '/blocks?sl-variants', 5);
      await routed(p, 'pages/write', (body) => ({ urls: Object.fromEntries((body?.pages || []).map((d) => [d.path, `${MINE}${d.path}`])), left: [], via: 'server' }));
      // (forced: a set with no thread has no run's card. No seeded set is so, and none is known to be made so)
      await p.evaluate(() => {
        window.__slBoard.pages.state.sets.find((x) => x.id === 'vs_aaaaa1').threadId = '';
      });
      await select(p, qf);
      await press(tool(p, 'da'), "the frame's Save to the site");
      await p.waitForFunction(() => window.__slNext.toasts().some((x) => /^Saved to the site/.test(x)), null, { timeout: T(12) }).catch(async () => {
        throw new Error(`the save said nothing: ${j({ toasts: await nx(p, 'toasts'), notes: await nx(p, 'notes') })}`);
      });
      const said = (await nx(p, 'toasts')).filter((x) => /^Saved to the site/.test(x));
      if (j(said) !== j(['Saved to the site, in its preview: 1 of 1.'])) throw new Error(`the toast of a save with no card: ${j(said)}`);
      clean(problems, 'problems');
    });

    await step("after the review: the card's button is held to what it named when the press started: renamed to the save inside the press, it saves nothing; the person's press on the save still saves once", async () => {
      const { p, problems } = await tab({ space: PRESS });
      await board(p, '/blocks?sl-variants', 5);
      const writes = await routed(p, 'pages/write', (body) => ({ urls: Object.fromEntries((body?.pages || []).map((d) => [d.path, `${MINE}${d.path}`])), left: [], via: 'server' }));
      await panelOn(p);
      await select(p, bold);
      const quiet = host(p)('.nx-card.nx-run.open .nx-btn:not(.fill)[data-nx-act]');
      const was = await quiet.first().evaluate((b) => `${b.textContent.trim()} [${b.dataset.nxAct}]`);
      if (was !== 'Discard [del]') throw new Error(`the card's quiet button: ${was}`);
      // a listener of the page's renames the button to the save between the person's pointer down and their click
      await p.evaluate(() => {
        window.addEventListener('pointerup', function once() {
          const b = document.getElementById('stardust-host').shadowRoot.querySelector('.nx-card.nx-run.open .nx-btn:not(.fill)[data-nx-act]');
          if (b) b.dataset.nxAct = 'da';
          window.removeEventListener('pointerup', once, true);
        }, true);
      });
      const before = (await nx(p, 'saves')).refused;
      await press(quiet.first(), "the card's Discard");
      await p.waitForTimeout(800);
      const after = await nx(p, 'saves');
      if (writes.length || after.refused !== before + 1 || after.frame || (await p.evaluate(() => window.__slBoard.nodes().length)) !== 5) throw new Error(`a button renamed inside the press: ${j({ writes: writes.length, refused: [before, after.refused], frame: after.frame })}`);
      // the person's own press on the save
      await select(p, qf);
      await select(p, bold);
      await press(host(p)('.nx-card.nx-run.open .nx-btn.fill'), "the card's Save to the site");
      await settled(p, 't_b');
      if (writes.length !== 1 || (await nx(p, 'saves')).frame !== bold) throw new Error(`the person's press after it: ${j({ writes: writes.length, saves: await nx(p, 'saves') })}`);
      clean(problems, 'problems');
    });

    await step('after the review: with the conversation open a frame\'s More menu opens whole beside it, and its row "Save its new looks and blocks for the developers" is pressed by the mouse: one save, said in the card', async () => {
      const { p, problems } = await tab({ space: MENU });
      await board(p, '/blocks?sl-variants', 5);
      const codes = await routed(p, 'pages/code', { branch: 'sl-set-bbbbb2', pr: 'https://example.com/pull/9', left: [], via: 'server' });
      await panelOn(p);
      await select(p, bold);
      await press(tool(p, 'more'), "the frame's More");
      await p.waitForTimeout(450);
      const at = await p.evaluate(() => {
        const b = document.querySelector('.sl-bd-menu [data-m="code"]');
        const m = document.querySelector('.sl-bd-menu')?.getBoundingClientRect();
        const pn = document.getElementById('stardust-host').shadowRoot.querySelector('.nx-panel.open')?.getBoundingClientRect();
        if (!b || !m || !pn) return { row: !!b, menu: !!m, panel: !!pn };
        const r = b.getBoundingClientRect();
        return { words: b.textContent.replace(/\s+/g, ' ').trim(), x: r.left + r.width / 2, y: r.top + r.height / 2, under: m.right > pn.left && m.left < pn.right && m.bottom > pn.top && m.top < pn.bottom, inside: m.left >= 0 && m.right <= innerWidth };
      });
      if (!at.words?.startsWith('Save its new looks and blocks for the developers') || at.under || !at.inside) throw new Error(`the More menu beside the conversation: ${j(at)}`);
      await p.mouse.click(at.x, at.y);
      await settled(p, 't_b');
      const r = await nx(p, 'run', 't_b');
      if (codes.length !== 1 || j(codes[0].says) !== j([{ name: 'bold-quote', what: 'a new look of quote' }]) || r.told.kind !== 'done' || r.told.words !== 'Saved for the developers: bold-quote.' || (await toasts(p)).length) throw new Error(`the row pressed: ${j({ calls: codes.length, says: codes[0]?.says, told: r.told, saves: await nx(p, 'saves'), toasts: await toasts(p) })}`);
      const inside = await host(p)('.nx-card.nx-run.open .nx-run-told.done .nx-details-in').evaluate((el) => el.textContent);
      if (!inside.includes('On the branch sl-set-bbbbb2.') || !inside.includes('https://example.com/pull/9')) throw new Error(`behind "Details": ${j(inside)}`);
      clean(problems, 'problems');
    });

    await step('after the review: what is in "Keep as the page" names what else the save writes, its new looks and blocks for the developers, as a line of its own, and the card says so', async () => {
      const { p, problems } = await tab({ space: ALSO });
      await board(p, '/blocks?sl-variants', 5);
      const writes = await routed(p, 'pages/write', { version: { slug: 'quote-first-bold', branch: 'sl-quote-first-bold', path: '/drafts/stardust/blocks/versions/quote-first-bold', url: `${MINE}/drafts/stardust/blocks/versions/quote-first-bold` }, branch: 'sl-quote-first-bold', left: [] });
      await panelOn(p);
      await select(p, bold);
      await press(host(p)('.nx-card.nx-run.open .nx-btn.fill'), "the card's Keep as the page");
      await settled(p, 't_b');
      const body = writes.at(-1);
      const r = await nx(p, 'run', 't_b');
      if (body?.looks?.length !== 1 || body.says?.length !== 2 || body.says[0].name !== 'Quote first, bolder' || j(body.says[1]) !== j({ name: 'For the developers', what: '1 new look' })) throw new Error(`what is in the save: ${j({ looks: body?.looks?.length, says: body?.says })}`);
      if (r.told.words !== 'Kept as the page. The page people see is untouched: open it. Its new looks and blocks are saved for the developers.') throw new Error(`what the card says: ${j(r.told)}`);
      clean(problems, 'problems');
    });

    await step("after the review: a result on a block's board is kept by the frame that was saved, not by the frame whose save was pressed last", async () => {
      const { p, problems } = await tab({ space: TWO });
      await open(p, '/eds?sl-component=cards');
      await p.waitForFunction(() => (window.__slBoard?.nodes() || []).some((x) => x.kind === 'direction') && document.querySelector('.sl-bd-node[data-id="block:cards-editorial"] .cards-editorial')?.dataset.direction === '1', null, { timeout: T(25) });
      await p.waitForTimeout(1200);
      await select(p, 'block:cards');
      await press(tool(p, 'ask'), "the frame's Ask");
      await host(p)('.nx-ask textarea').fill('Make a new variant with a bolder title');
      await host(p)('.nx-ask textarea').press('Enter');
      await p.waitForFunction(() => window.__slBoard.nodes().some((n) => n.kind === 'look') && !Object.keys(window.__stardustLive.state.working).length, null, { timeout: T(25) }).catch(async () => {
        throw new Error(`the request made no look: ${j(await p.evaluate(() => window.__slBoard.nodes().map((n) => `${n.id} ${n.kind}`)))}`);
      });
      await p.waitForTimeout(900);
      const look = (await nx(p, 'board')).frames.find((x) => x.id.startsWith('look:') && x.action?.words === 'Save for the developers');
      if (!look) throw new Error(`no look to save: ${j((await nx(p, 'board')).frames.map((f) => `${f.id} ${f.action?.words}`))}`);
      // the write is held until the step lets it go
      let go = null;
      const held = new Promise((ok) => { go = ok; });
      let asked = 0;
      await p.route('**/api/blocks/code', async (r) => {
        asked += 1;
        await held;
        await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ branch: 'sl-cards-look', pr: '', left: [], via: 'server' }) });
      });
      await routed(p, 'block/written', { ok: true });
      await select(p, 'block:cards');
      await select(p, look.id);
      await press(host(p)('.nx-card.open .nx-way-box .nx-btn.fill'), "the look's Save for the developers");
      const dlg = host(p)('.npdlg.cvsave');
      await dlg.waitFor({ timeout: T(10) });
      await p.waitForFunction(() => document.getElementById('stardust-host').shadowRoot.querySelector('.npdlg.cvsave [data-cs="save"]')?.disabled === false, null, { timeout: T(40) });
      await press(dlg.locator('[data-cs="save"]'), "the window's Save for the developers");
      await p.waitForFunction(() => true, null, { timeout: T(1) });
      for (let i = 0; i < 40 && !asked; i += 1) await p.waitForTimeout(100);
      if (!asked) throw new Error('the write was not asked');
      // while it is on its way: the window is closed, and the save of another frame is pressed
      await press(dlg.locator('[data-cs="cancel"]'), "the window's Cancel");
      await select(p, 'block:offer-cards');
      await press(tool(p, 'code'), "the spun-off block's Save for the developers");
      await p.waitForFunction(() => window.__slNext.saves().frame === 'block:offer-cards', null, { timeout: T(5) });
      go();
      await p.waitForFunction(() => window.__slNext.saves().told.some((x) => x.kind === 'done'), null, { timeout: T(12) }).catch(async () => {
        throw new Error(`the save's result came nowhere: ${j(await nx(p, 'saves'))}`);
      });
      const s = await nx(p, 'saves');
      if (j(s.told.map((x) => `${x.frame}: ${x.words}`)) !== j([`${look.id}: Saved for the developers: Cards.`])) throw new Error(`whose card has the result: ${j(s)}`);
      clean(problems, 'problems');
    });
  } finally {
    for (const c of made) await c.close().catch(() => {});
    await api.stop();
  }
}
