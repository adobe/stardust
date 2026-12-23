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
// Step 4, a save's plan with the switch on (docs/NEXT.md, "a save's plan"). A save writes a plan: the ops of the changes that are on,
// each with a selector that starts at its block, and the block's code runs them in their order on the page as the site serves it.
// With the switch on changes are taken off and put back in any order, so the page a plan is read from may hold a later change. The
// proof here: the plan's ops, run by the code a saved block runs (replaySnippet of the server's site-write.mjs) on the page as it
// was found, give the markup the screen showed. For changes that rest on each other, in the order they came on, whatever order they
// are handed to the plan in. And the plan is read from a copy of the page that is not shown: making it changes nothing on the
// page a person is looking at, and what it leaves out it says, change by change. No product code in this file: it drives applyPatch and removePatch on window.__stardustLive and the
// plan's hook for tests (window.__slSitePlan, the function a save calls), and reads the markup of <main>.
//
// The page is /eds (server.mjs): a hero and a block of three cards, decorated in the browser by the page's own scripts. It is opened
// on another host than the other steps' pages, so the server keeps no comment of theirs on it. Nothing is stored and nothing is saved.
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { startApi } from '../harness.mjs';

const HERE_DIR = path.dirname(fileURLToPath(import.meta.url));
const { replaySnippet } = await import(pathToFileURL(path.resolve(HERE_DIR, '../../../packages/server/src/site-write.mjs')).href);

// the changes of each case (ids start pg_), the walk (a change put on or taken off, in this order) and the order handed to the plan
const CARD2 = '.cards .cards-card:nth-child(2)';
const CASES = [
  {
    name: 'two class changes on one element',
    changes: [
      { id: 'pg_a', ops: [{ op: 'attr', target: CARD2, set: { class: 'cards-card big' } }] },
      { id: 'pg_b', ops: [{ op: 'attr', target: '.cards .cards-card.big', set: { class: 'cards-card big bold' } }] },
    ],
    walk: [['on', 'pg_a'], ['on', 'pg_b']],
    given: ['pg_a', 'pg_b'],
  },
  {
    name: 'a class change, then an attribute on the element that carries the class',
    changes: [
      { id: 'pg_a', ops: [{ op: 'attr', target: CARD2, set: { class: 'cards-card big' } }] },
      { id: 'pg_b', ops: [{ op: 'attr', target: '.cards .cards-card.big', set: { 'data-y': '1' } }] },
    ],
    walk: [['on', 'pg_a'], ['on', 'pg_b']],
    given: ['pg_a', 'pg_b'],
  },
  {
    name: 'an attribute, then a class change on the same element',
    changes: [
      { id: 'pg_a', ops: [{ op: 'attr', target: CARD2, set: { 'data-y': '1' } }] },
      { id: 'pg_b', ops: [{ op: 'attr', target: '.cards .cards-card[data-y]', set: { class: 'cards-card big' } }] },
    ],
    walk: [['on', 'pg_a'], ['on', 'pg_b']],
    given: ['pg_a', 'pg_b'],
  },
  {
    name: 'a class change, then a move of the element that carries the class',
    changes: [
      { id: 'pg_a', ops: [{ op: 'attr', target: `${CARD2} h3`, set: { class: 'lead' } }] },
      { id: 'pg_b', ops: [{ op: 'move', target: '.cards h3.lead', parent: '.cards .cards-card:nth-child(1) > div', position: 'beforeend' }] },
    ],
    walk: [['on', 'pg_a'], ['on', 'pg_b']],
    given: ['pg_a', 'pg_b'],
  },
  {
    name: 'a change taken off and put back out of order before the save',
    changes: [
      { id: 'pg_a', ops: [{ op: 'style', css: '.cards h3 { color: rgb(200, 0, 0); }' }, { op: 'attr', target: CARD2, set: { class: 'cards-card warm' } }] },
      { id: 'pg_b', ops: [{ op: 'style', css: '.cards h3 { color: rgb(0, 0, 200); }' }, { op: 'attr', target: CARD2, set: { class: 'cards-card cool' } }] },
    ],
    walk: [['on', 'pg_a'], ['on', 'pg_b'], ['off', 'pg_a'], ['on', 'pg_a']],
    given: ['pg_a', 'pg_b'],
    // (the change put back last is the one the screen shows: its class, and its rule after the other's)
    shows: { card: 'cards-card warm', color: 'rgb(200, 0, 0)' },
  },
  {
    name: 'a wrap and an attribute on its wrapper, then a class on the wrapper and on a page element',
    changes: [
      { id: 'pg_a', ops: [{ op: 'wrap', target: '.cards > div', html: '<div class="track"></div>' }, { op: 'attr', target: '.cards .track', set: { 'data-y': '1' } }] },
      { id: 'pg_b', ops: [{ op: 'attr', target: '.cards .track', set: { class: 'fancy track' } }, { op: 'attr', target: '.cards h3', set: { class: 'big' } }] },
    ],
    walk: [['on', 'pg_a'], ['on', 'pg_b']],
    given: ['pg_a', 'pg_b'],
  },
  {
    name: 'three that rest on each other, the middle one taken off and put back',
    changes: [
      { id: 'pg_a', ops: [{ op: 'insert', parent: '.cards .cards-card:nth-child(1) > div', html: '<div class="note">A note</div>' }] },
      { id: 'pg_b', ops: [{ op: 'attr', target: '.cards .note', set: { class: 'note warm' } }] },
      { id: 'pg_c', ops: [{ op: 'attr', target: '.cards .note.warm', set: { 'data-z': '1' } }, { op: 'content', target: '.cards .note.warm', index: 0, text: 'A warm note' }] },
    ],
    walk: [['on', 'pg_a'], ['on', 'pg_b'], ['on', 'pg_c'], ['off', 'pg_b'], ['on', 'pg_b']],
    given: ['pg_a', 'pg_b', 'pg_c'],
    // (the middle one put back, the third came on before it and still rests on it: each op is written for the elements its change
    // holds, in the order the changes came on, and that order is not touched)
    before: 'a, c, b',
  },
  {
    // (b is found through a's class and sets a title; c, later, sets the same title by place: the screen shows c's. a is then
    // taken off and put back, so b finds nothing by its selector any more. The site must get c's title, and the page must not move)
    name: 'a change found through a class, a later one at odds with it, then the class taken off and put back',
    changes: [
      { id: 'pg_a', ops: [{ op: 'attr', target: CARD2, set: { class: 'cards-card big' } }] },
      { id: 'pg_b', ops: [{ op: 'attr', target: '.cards .cards-card.big', set: { title: 'B' } }] },
      { id: 'pg_c', ops: [{ op: 'attr', target: CARD2, set: { title: 'C' } }] },
    ],
    walk: [['on', 'pg_a'], ['on', 'pg_b'], ['on', 'pg_c'], ['off', 'pg_a'], ['on', 'pg_a']],
    given: ['pg_a', 'pg_b', 'pg_c'],
    before: 'b, c, a',
  },
  {
    name: 'a behaviour beside two attribute ops, the second found by the class the first sets',
    changes: [
      { id: 'pg_a', ops: [{ op: 'script', js: 'window.__pgRan = (window.__pgRan || 0) + 1;' }, { op: 'attr', target: CARD2, set: { class: 'cards-card big' } }, { op: 'attr', target: '.cards .cards-card.big', set: { 'data-y': '1' } }] },
    ],
    walk: [['on', 'pg_a']],
    given: ['pg_a'],
  },
];

// with the switch off the plan of each case is today's, as the overlay made it before this piece (read on its commit before, the
// same walk on the same page): the faults of today's plan are in it as they are, and change when the switch is lifted. `same`: whether
// the page after the plan was as before it
const TODAY = {
  'two class changes on one element': {
    same: true,
    plan: '{"code":{"cards":{"css":[],"ops":[{"op":"attr","set":{"class":"cards-card big"},"target":":scope .cards-card.big.bold"},{"op":"attr","set":{"class":"cards-card big bold"},"target":":scope .cards-card.big.bold"}]}},"images":[],"left":[]}',
    back: '{"code":{"cards":{"css":[],"ops":[{"op":"attr","set":{"class":"cards-card big bold"},"target":":scope .cards-card.big.bold"},{"op":"attr","set":{"class":"cards-card big"},"target":":scope .cards-card.big.bold"}]}},"images":[],"left":[]}',
  },
  'a class change, then an attribute on the element that carries the class': {
    same: true,
    plan: '{"code":{"cards":{"css":[],"ops":[{"op":"attr","set":{"class":"cards-card big"},"target":":scope .cards-card.big"},{"op":"attr","set":{"data-y":"1"},"target":":scope .cards-card.big"}]}},"images":[],"left":[]}',
    back: '{"code":{"cards":{"css":[],"ops":[{"op":"attr","set":{"data-y":"1"},"target":":scope .cards-card.big"},{"op":"attr","set":{"class":"cards-card big"},"target":":scope .cards-card.big"}]}},"images":[],"left":[]}',
  },
  'an attribute, then a class change on the same element': {
    same: true,
    plan: '{"code":{"cards":{"css":[],"ops":[{"op":"attr","set":{"data-y":"1"},"target":":scope .cards-card.big"},{"op":"attr","set":{"class":"cards-card big"},"target":":scope .cards-card.big"}]}},"images":[],"left":[]}',
    back: '{"code":{"cards":{"css":[],"ops":[{"op":"attr","set":{"class":"cards-card big"},"target":":scope .cards-card.big"},{"op":"attr","set":{"data-y":"1"},"target":":scope .cards-card.big"}]}},"images":[],"left":[]}',
  },
  'a class change, then a move of the element that carries the class': {
    same: true,
    plan: '{"code":{"cards":{"css":[],"ops":[{"op":"attr","set":{"class":"lead"},"target":":scope > .cards-card > div:nth-child(1) > h3:nth-child(3)"},{"op":"move","position":"beforeend","target":":scope .lead","parent":":scope > div:nth-child(1) > div:nth-child(1)"}]}},"images":[],"left":[]}',
    back: '{"code":{"cards":{"css":[],"ops":[{"op":"move","position":"beforeend","target":":scope .lead","parent":":scope > div:nth-child(1) > div:nth-child(1)"},{"op":"attr","set":{"class":"lead"},"target":":scope > .cards-card > div:nth-child(1) > h3:nth-child(3)"}]}},"images":[],"left":[]}',
  },
  'a change taken off and put back out of order before the save': {
    same: true,
    plan: '{"code":{"cards":{"css":[{"sel":".cards h3","ds":["color: rgb(200, 0, 0)"],"media":null},{"sel":".cards h3","ds":["color: rgb(0, 0, 200)"],"media":null}],"ops":[{"op":"attr","set":{"class":"cards-card warm"},"target":":scope .cards-card.warm"},{"op":"attr","set":{"class":"cards-card cool"},"target":":scope .cards-card.warm"}]}},"images":[],"left":[]}',
    back: '{"code":{"cards":{"css":[{"sel":".cards h3","ds":["color: rgb(0, 0, 200)"],"media":null},{"sel":".cards h3","ds":["color: rgb(200, 0, 0)"],"media":null}],"ops":[{"op":"attr","set":{"class":"cards-card cool"},"target":":scope .cards-card.warm"},{"op":"attr","set":{"class":"cards-card warm"},"target":":scope .cards-card.warm"}]}},"images":[],"left":[]}',
  },
  'a wrap and an attribute on its wrapper, then a class on the wrapper and on a page element': {
    same: false,
    plan: '{"code":{"cards":{"css":[],"ops":[{"op":"wrap","html":"<div class=\\"track\\"></div>","target":":scope .cards-card"},{"op":"attr","set":{"data-y":"1"},"target":":scope .track"},{"op":"attr","set":{"class":"fancy track"},"target":":scope .track"},{"op":"attr","set":{"class":"big"},"target":":scope .big"}]}},"images":[],"left":[]}',
    back: '{"code":{"cards":{"css":[],"ops":[{"op":"attr","set":{"class":"fancy track"},"target":":scope .track"},{"op":"attr","set":{"class":"big"},"target":":scope .big"},{"op":"wrap","html":"<div class=\\"track\\"></div>","target":":scope .cards-card"},{"op":"attr","set":{"data-y":"1"},"target":":scope .track"}]}},"images":[],"left":[]}',
  },
  'three that rest on each other, the middle one taken off and put back': {
    same: true,
    plan: '{"code":{"cards":{"css":[],"ops":[{"op":"insert","html":"<div class=\\"note\\">A note</div>","target":":scope > div:nth-child(1) > div:nth-child(1)"},{"op":"attr","set":{"class":"note warm"},"target":":scope .note.warm"},{"op":"attr","set":{"data-z":"1"},"target":":scope .note.warm"},{"op":"content","index":0,"text":"A warm note","target":":scope .note.warm"}]}},"images":[],"left":[]}',
    back: '{"code":{"cards":{"css":[],"ops":[{"op":"attr","set":{"data-z":"1"},"target":":scope .note.warm"},{"op":"content","index":0,"text":"A warm note","target":":scope .note.warm"},{"op":"attr","set":{"class":"note warm"},"target":":scope .note.warm"},{"op":"insert","html":"<div class=\\"note\\">A note</div>","target":":scope > div:nth-child(1) > div:nth-child(1)"}]}},"images":[],"left":[]}',
  },
  'a change found through a class, a later one at odds with it, then the class taken off and put back': {
    same: true,
    plan: '{"code":{"cards":{"css":[],"ops":[{"op":"attr","set":{"class":"cards-card big"},"target":":scope .cards-card.big"},{"op":"attr","set":{"title":"B"},"target":":scope .cards-card.big"},{"op":"attr","set":{"title":"C"},"target":":scope .cards-card.big"}]}},"images":[],"left":[]}',
    back: '{"code":{"cards":{"css":[],"ops":[{"op":"attr","set":{"title":"C"},"target":":scope .cards-card.big"},{"op":"attr","set":{"title":"B"},"target":":scope .cards-card.big"},{"op":"attr","set":{"class":"cards-card big"},"target":":scope .cards-card.big"}]}},"images":[],"left":[]}',
  },
  'a behaviour beside two attribute ops, the second found by the class the first sets': {
    same: true,
    plan: '{"code":{"_global":{"css":[],"ops":[{"op":"script","js":"window.__pgRan = (window.__pgRan || 0) + 1;"}]},"cards":{"css":[],"ops":[{"op":"attr","set":{"class":"cards-card big"},"target":":scope .cards-card.big"},{"op":"attr","set":{"data-y":"1"},"target":":scope .cards-card.big"}]}},"images":[],"left":[]}',
    back: '{"code":{"_global":{"css":[],"ops":[{"op":"script","js":"window.__pgRan = (window.__pgRan || 0) + 1;"}]},"cards":{"css":[],"ops":[{"op":"attr","set":{"class":"cards-card big"},"target":":scope .cards-card.big"},{"op":"attr","set":{"data-y":"1"},"target":":scope .cards-card.big"}]}},"images":[],"left":[]}',
  },
};

export default async function savePlan({ page, browser, step, tags, before, up, API, API_OFF, T }) {
  const HERE = API.replace('127.0.0.1', 'localhost');
  const HERE_OFF = API_OFF.replace('127.0.0.1', 'localhost');
  const j = (x) => JSON.stringify(x);
  const run = async (label, fn) => {
    await step(label, fn).catch(() => {});
  };
  // the page of blocks, decorated, with the overlay on it and no change
  const fresh = async (p = page, here = HERE, api = API) => {
    await p.goto(`${here}/eds`);
    await tags(p, api);
    await p.waitForFunction(() => document.querySelectorAll('.cards .cards-card').length === 3 && [...document.querySelectorAll('main .block')].every((b) => b.dataset.blockStatus === 'loaded'), null, { timeout: T(15) });
    await p.waitForTimeout(300);
  };
  // <main> as a save would find it: without the numbers the first change gives the sections, the mark on what a change put in, the
  // mark a replay leaves on its block
  const MAIN = () => document.querySelector('main').outerHTML.replace(/ data-sl-n="\d+"/g, '').replace(/ data-sl-patch="[^"]*"/g, '').replace(/ data-sl-replayed=""/g, '');
  // in the page: the walk, the plan (twice: as handed, and handed the other way round), then every change off, last first
  const WALK = ({ changes, walk, given }) => {
    const L = window.__stardustLive;
    const P = window.__slPatches;
    const by = Object.fromEntries(changes.map((c) => [c.id, c]));
    const main = () => document.querySelector('main').outerHTML.replace(/ data-sl-n="\d+"/g, '').replace(/ data-sl-patch="[^"]*"/g, '').replace(/ data-sl-replayed=""/g, '');
    // (a record's key is written when its change comes on: the keys are in the order the changes came on)
    const on = () => Object.keys(P).filter((id) => by[id]).map((id) => `${id.slice(3)}${P[id].lost ? ' (lost)' : ''}`).join(', ');
    const out = { ui: L.ui, start: main() };
    for (const [what, id] of walk) {
      if (what === 'on') L.applyPatch(by[id], true);
      else L.removePatch(id);
    }
    out.screen = main();
    out.on = on();
    out.missed = Object.keys(P).filter((id) => by[id] && P[id].missed?.length).map((id) => id.slice(3));
    out.card = document.querySelector('.cards > div:nth-child(2), .cards .track > div:nth-child(2)')?.className || null;
    out.color = getComputedStyle(document.querySelector('.cards h3')).color;
    try {
      out.plan = window.__slSitePlan({ patches: given.map((id) => by[id]) });
    } catch (e) {
      out.threw = String(e?.message || e);
    }
    out.after = main();
    out.onAfter = on();
    try {
      out.planBack = window.__slSitePlan({ patches: [...given].reverse().map((id) => by[id]) });
    } catch (e) {
      out.threw = String(e?.message || e);
    }
    out.afterBack = main();
    for (const id of Object.keys(P).filter((x) => by[x] || /^plan_/.test(x)).reverse()) L.removePatch(id);
    out.off = main();
    return out;
  };
  const opsOf = (plan) => Object.entries(plan?.code || {}).flatMap(([name, part]) => (part.ops || []).map((o) => `${name}: ${o.op} ${o.target}${o.parent ? ` to ${o.parent}` : ''}${o.set ? ` set ${Object.entries(o.set).map(([k, v]) => `${k}="${v}"`).join(' ')}` : ''}`));
  // the plan's ops run on the page as it is now, block by block, by the code a saved block runs
  const replay = async (plan, p = page) => {
    for (const [name, part] of Object.entries(plan.code || {})) {
      if (name === '_global' || !part.ops?.length) continue;
      await p.evaluate((src) => new Function(src)(), replaySnippet(name, part.ops));
    }
    return p.evaluate(MAIN);
  };
  const first = (a, b) => {
    let i = 0;
    while (i < a.length && a[i] === b[i]) i += 1;
    return `the screen ${j(a.slice(Math.max(0, i - 40), i + 80))}, the plan ${j(b.slice(Math.max(0, i - 40), i + 80))}`;
  };

  // ---- 1. the plan, replayed on the page as found, gives what the screen showed ----
  for (const c of CASES) {
    await run(`a save's plan gives the site what the screen shows: ${c.name}`, async () => {
      await fresh();
      const got = await page.evaluate(WALK, c);
      if (got.ui !== 'next') throw new Error(`the page is not in the new interface: ${got.ui}`);
      if (got.screen === got.start || got.missed.length) throw new Error(`the changes did not all come on whole: on ${got.on}, with ops that found nothing ${j(got.missed)}`);
      if (c.before && got.on !== c.before) throw new Error(`before the plan the changes are on in this order: ${got.on}, not ${c.before}`);
      if (c.shows && (got.card !== c.shows.card || got.color !== c.shows.color)) throw new Error(`the screen before the plan: the card ${got.card}, the headings ${got.color}; not ${j(c.shows)}`);
      if (got.threw || !got.plan) throw new Error(`the plan was not made: ${got.threw}`);
      if (got.off !== got.start) throw new Error(`every change off, the page is not as it was found: ${first(got.start, got.off)}`);
      const replayed = await replay(got.plan);
      if (replayed !== got.screen) throw new Error(`run on the page as found, the plan does not give what the screen showed: ${first(got.screen, replayed)}; its ops: ${j(opsOf(got.plan))}`);
      if (got.plan.left.length) throw new Error(`the plan leaves out: ${j(got.plan.left)}; its ops: ${j(opsOf(got.plan))}`);
      if (got.after !== got.screen || got.onAfter !== (c.after || got.on)) throw new Error(`after the plan the page is ${got.after === got.screen ? 'as before it' : `not as before it (${first(got.screen, got.after)})`}, the changes on: ${got.onAfter} (before: ${got.on}${c.after ? `; after it they must be: ${c.after}` : ''})`);
      if (j(got.planBack?.code) !== j(got.plan.code) || got.afterBack !== got.screen) throw new Error(`handed the changes the other way round, the plan is ${j(opsOf(got.planBack))}, not ${j(opsOf(got.plan))}; the page after it ${got.afterBack === got.screen ? 'as before' : 'not as before'}`);
      if (c.shows) {
        // the rules for the headings' colour, in the plan's order: the last one is the one the screen showed
        const rules = (got.plan.code.cards?.css || []).filter((r) => r.sel.includes('h3')).map((r) => r.ds.join(';'));
        if (!rules.length || !rules[rules.length - 1].includes(c.shows.color)) throw new Error(`the plan's rules for the headings, in order: ${j(rules)}; the screen showed ${c.shows.color}, which must be the last`);
      }
    });
  }

  // ---- 2. what a plan must not leave behind ----
  // Two changes that rest on each other in a circle: X's last op is about an element Y makes, Y's last op about one X makes. An older
  // change taken off puts both back, X without that last op. The plan is made once and ends; what it cannot write it says (left);
  // the page after it is as before it, and made a second time it is the same plan
  await run("a save's plan of two changes that rest on each other in a circle ends, says what it leaves out, and leaves the page as it was", async () => {
    await fresh();
    const got = await page.evaluate(() => {
      const L = window.__stardustLive;
      const P = window.__slPatches;
      const main = () => document.querySelector('main').outerHTML.replace(/ data-sl-n="\d+"/g, '').replace(/ data-sl-patch="[^"]*"/g, '');
      const at = '.cards .cards-card:nth-child(1) > div';
      const o = { id: 'pg_o', ops: [{ op: 'attr', target: '.cards .cards-card:nth-child(1) h3', set: { title: 'O' } }] };
      const x = { id: 'pg_x', ops: [{ op: 'attr', target: '.cards .cards-card:nth-child(1) h3', set: { title: 'X' } }, { op: 'insert', parent: at, html: '<div class="mx">x</div>' }, { op: 'attr', target: '.cards .my', set: { 'data-x': '1' } }] };
      const y = { id: 'pg_y', ops: [{ op: 'insert', parent: at, html: '<div class="my">y</div>' }, { op: 'attr', target: '.cards .mx', set: { 'data-y': '1' } }] };
      const state = () => `x${P.pg_x?.lost ? ' (lost)' : ''} data-x=${document.querySelector('.cards .my')?.getAttribute('data-x')}, y${P.pg_y?.lost ? ' (lost)' : ''} data-y=${document.querySelector('.cards .mx')?.getAttribute('data-y')}`;
      const out = { ui: L.ui, start: main() };
      L.applyPatch(o, true);
      L.applyPatch(x, true);
      L.applyPatch(y, true);
      L.removePatch('pg_o');
      out.screen = main();
      out.state = state();
      let made = 0;
      const count = (list) => { for (const m of list) for (const n of m.addedNodes) if (n.classList?.contains('mx') || n.classList?.contains('my')) made += 1; };
      const mo = new MutationObserver(count);
      mo.observe(document.body, { childList: true, subtree: true });
      // an unrelated change before the plan: how many of the two changes' elements are made again for it
      L.applyPatch({ id: 'pg_w', ops: [{ op: 'style', css: 'footer { color: red; }' }] }, true);
      L.removePatch('pg_w');
      count(mo.takeRecords());
      out.madeBefore = made;
      made = 0;
      out.screen = main();
      out.state = state();
      const t0 = performance.now();
      try {
        out.plan = window.__slSitePlan({ patches: [x, y] });
        out.again = window.__slSitePlan({ patches: [x, y] });
      } catch (e) {
        out.threw = String(e?.message || e);
      }
      out.ms = Math.round(performance.now() - t0);
      count(mo.takeRecords());
      out.made = made;
      out.after = main();
      out.stateAfter = state();
      // an unrelated change after the plan: neither of the two is made again for it
      made = 0;
      L.applyPatch({ id: 'pg_z', ops: [{ op: 'style', css: 'footer { color: red; }' }] }, true);
      L.removePatch('pg_z');
      count(mo.takeRecords());
      mo.disconnect();
      out.madeAfter = made;
      out.plans = Object.keys(P).filter((id) => /^plan_/.test(id));
      for (const id of Object.keys(P).filter((k) => /^pg_/.test(k)).reverse()) L.removePatch(id);
      out.off = main();
      return out;
    });
    if (got.ui !== 'next' || got.threw || !got.plan) throw new Error(`the plan was not made: ${got.threw || got.ui}`);
    if (got.ms > 2000) throw new Error(`the two plans took ${got.ms} ms`);
    if (got.made) throw new Error(`the two plans made ${got.made} of the two changes' elements again on the page: a plan makes nothing there`);
    if (j(got.again) !== j(got.plan)) throw new Error(`made a second time the plan is another: ${j(opsOf(got.again))} left ${j(got.again.left)}, not ${j(opsOf(got.plan))} left ${j(got.plan.left)}`);
    if (got.after !== got.screen || got.stateAfter !== got.state || got.plans.length) throw new Error(`after the plan the page is ${got.after === got.screen ? 'as before it' : `not as before it (${first(got.screen, got.after)})`}: ${got.stateAfter} (before: ${got.state}); copies of the plan's own left on: ${j(got.plans)}`);
    // (two changes in a circle are made again at every change that comes on, plan or no plan: that is the pass that brings a lost
    // change back, not the plan, and it is not held here. What the plan owes: it does not add to it)
    if (got.madeAfter > got.madeBefore) throw new Error(`after the plan an unrelated change makes more of the two changes' elements again than before it: ${got.madeAfter}, before ${got.madeBefore}`);
    if (got.off !== got.start) throw new Error(`every change off, the page is not as it was found: ${first(got.start, got.off)}`);
    const replayed = await replay(got.plan);
    // what the plan does not write it says: with nothing left out the site must be what the screen showed
    if (!got.plan.left.length && replayed !== got.screen) throw new Error(`the plan says it leaves nothing out, and run on the page as found it does not give what the screen showed (${got.state}): ${first(got.screen, replayed)}; its ops: ${j(opsOf(got.plan))}`);
    console.log(`     (the circle: on screen ${got.state}; left out ${j(got.plan.left)}; the site ${replayed === got.screen ? 'as the screen' : 'not as the screen'}; an unrelated change makes ${got.madeBefore} of the two changes' elements again before the plan, ${got.madeAfter} after it)`);
  });

  // A plan that throws half way (an op that cannot be read) leaves no change off the page and no copy of its own on it, and lets
  // go of the hold it has on the pass that brings a lost change back: a change that lost its element comes back when the element does
  await run("a save's plan that throws leaves every change on as it was, and a lost change still comes back after it", async () => {
    await fresh();
    const got = await page.evaluate(() => {
      const L = window.__stardustLive;
      const P = window.__slPatches;
      const main = () => document.querySelector('main').outerHTML.replace(/ data-sl-n="\d+"/g, '').replace(/ data-sl-patch="[^"]*"/g, '');
      const on = () => Object.keys(P).filter((id) => /^(pg|plan)_/.test(id)).map((id) => `${id.replace(/^pg_/, '')}${P[id].lost ? ' (lost)' : ''}`).join(', ');
      // (the op that cannot be read: its `parent` throws once. Of an op that sets an attribute only the plan reads it, at the top
      // of the op's turn: applying the op never does)
      const bomb = { op: 'attr', target: '.cards .track', set: { 'data-y': '1' } };
      Object.defineProperty(bomb, 'parent', {
        enumerable: false,
        get() {
          if (!window.__pgBoom) return undefined;
          window.__pgBoom = false;
          throw new Error('this op cannot be read');
        },
      });
      const a = { id: 'pg_a', ops: [{ op: 'wrap', target: '.cards > div', html: '<div class="track"></div>' }, bomb, { op: 'attr', target: '.cards .track > div', set: { 'data-z': '1' } }] };
      const b = { id: 'pg_b', ops: [{ op: 'attr', target: '.cards .track', set: { class: 'fancy track' } }] };
      // a change that rests on an element another one puts in: the other taken off, it is lost; the other back on, it comes back
      const e = { id: 'pg_e', ops: [{ op: 'insert', parent: '.hero h1', position: 'afterend', html: '<p class="pg-e">E</p>' }] };
      const r = { id: 'pg_r', ops: [{ op: 'attr', target: '.hero .pg-e', set: { title: 'R' } }] };
      const out = { ui: L.ui, start: main() };
      L.applyPatch(a, true);
      L.applyPatch(b, true);
      L.applyPatch(e, true);
      L.applyPatch(r, true);
      L.removePatch('pg_e');
      out.screen = main();
      out.on = on();
      window.__pgBoom = true;
      try {
        window.__slSitePlan({ patches: [a, b] });
      } catch (err) {
        out.threw = String(err?.message || err);
      }
      out.after = main();
      out.onAfter = on();
      L.applyPatch(e, true);
      out.back = document.querySelector('.hero .pg-e')?.getAttribute('title') || null;
      out.onEnd = on();
      for (const id of Object.keys(P).filter((k) => /^(pg|plan)_/.test(k)).reverse()) L.removePatch(id);
      out.off = main();
      return out;
    });
    if (got.ui !== 'next' || got.on !== 'a, b, r (lost)') throw new Error(`before the plan: ${got.ui}, on ${got.on} (a, b, r (lost))`);
    if (!/cannot be read/.test(got.threw || '')) throw new Error(`the plan did not throw as set up: ${got.threw}`);
    if (got.after !== got.screen || got.onAfter !== got.on) throw new Error(`after the plan that threw the page is ${got.after === got.screen ? 'as before it' : `not as before it (${first(got.screen, got.after)})`}, on: ${got.onAfter} (before: ${got.on})`);
    if (got.back !== 'R' || got.onEnd !== 'a, b, e, r') throw new Error(`the element back, the change that had lost it is ${got.back === 'R' ? 'back' : 'not back'}: on ${got.onEnd} (a, b, e, r)`);
    if (got.off !== got.start) throw new Error(`every change off, the page is not as it was found: ${first(got.start, got.off)}`);
  });

  // Two blocks of one name with no class to tell them apart: the plan tells them apart by a class of its own, on the page while it
  // is made. A change that sets the class of such a block goes back on after the plan without keeping that class as the page's own
  await run("a save's plan of a class change on one of two like blocks says it leaves the block's own class out, and leaves no class of its own on the page", async () => {
    await page.goto(`${HERE}/eds`);
    // (a second block of cards, before the page's scripts decorate: asked for as markup, so that both are decorated alike)
    await page.evaluate(() => {
      const sec = document.querySelector('main .cards').closest('main > div');
      const twin = sec.cloneNode(true);
      twin.removeAttribute('class');
      for (const el of twin.querySelectorAll('[class]')) el.className = el === twin.querySelector('div > div') || /cards/.test(el.className) ? 'cards' : '';
      twin.innerHTML = '<div class="cards"><div><div><h3>Four</h3><p>The fourth card.</p></div></div></div>';
      sec.after(twin);
      twin.classList.add('section');
      twin.dataset.sectionStatus = 'loaded';
      const w = document.createElement('div');
      w.className = 'cards-wrapper';
      w.append(twin.firstElementChild);
      twin.append(w);
      const blk = w.firstElementChild;
      blk.classList.add('block');
      blk.dataset.blockName = 'cards';
      blk.dataset.blockStatus = 'loaded';
      [...blk.children].forEach((c) => c.classList.add('cards-card'));
    });
    await tags(page, API);
    await page.waitForFunction(() => document.querySelectorAll('main .cards.block').length === 2 && [...document.querySelectorAll('main .block')].every((b) => b.dataset.blockStatus === 'loaded'), null, { timeout: T(15) });
    await page.waitForTimeout(300);
    const got = await page.evaluate(() => {
      const L = window.__stardustLive;
      const main = () => document.querySelector('main').outerHTML.replace(/ data-sl-patch="[^"]*"/g, '');
      const a = { id: 'pg_a', ops: [{ op: 'attr', target: 'main > .section:nth-child(3) .cards', set: { class: 'cards block dark' } }, { op: 'attr', target: 'main > .section:nth-child(3) .cards h3', set: { title: 'Dark' } }] };
      const out = { ui: L.ui };
      L.applyPatch(a, true);
      // (the sections are numbered by the first change: the start is read after it, without it)
      L.removePatch('pg_a');
      out.start = main();
      L.applyPatch(a, true);
      out.screen = main();
      out.plan = window.__slSitePlan({ patches: [a] });
      out.after = main();
      L.removePatch('pg_a');
      out.off = main();
      return out;
    });
    const marks = (s) => (s.match(/sl-mark-[\d-]+/g) || []).join(' ');
    if (got.ui !== 'next' || got.screen === got.start) throw new Error(`the change did not come on: ${got.ui}`);
    if (got.plan.marks?.length !== 1 || !/sl-mark/.test(j(got.plan.code))) throw new Error(`the plan did not tell the two blocks apart by one class of its own: ${j(got.plan)}`);
    // (the class on the block itself is not written: the block's code cannot reach its own element. The plan says so, for that change)
    if (got.plan.left.length !== 1 || !/block itself/.test(got.plan.left[0]) || got.plan.leftBy?.[0]?.id !== 'pg_a' || /:scope >["']/.test(j(got.plan.code))) throw new Error(`the op on the block itself: left ${j(got.plan.left)}, by ${j(got.plan.leftBy)}, the ops ${j(opsOf(got.plan))}`);
    if (got.after !== got.screen || marks(got.after)) throw new Error(`after the plan the page is ${got.after === got.screen ? 'as before it' : `not as before it (${first(got.screen, got.after)})`}; the plan's own classes on it: ${marks(got.after) || 'none'}`);
    if (got.off !== got.start || marks(got.off)) throw new Error(`the change off, the page is ${got.off === got.start ? 'as it was found' : `not as it was found (${first(got.start, got.off)})`}; the plan's own classes on it: ${marks(got.off) || 'none'}`);
  });

  // The plan is read from a copy: on the page nothing is written, added, taken away or moved while it is made, a field keeps its
  // words and the cursor, and the changes are on as they were (the same records, so no script runs again and no element is new)
  await run("a save's plan changes nothing on the page it is made of", async () => {
    await fresh();
    const got = await page.evaluate(() => {
      const L = window.__stardustLive;
      const P = window.__slPatches;
      const a = { id: 'pg_a', ops: [{ op: 'wrap', target: '.cards > div', html: '<div class="track"></div>' }, { op: 'attr', target: '.cards .track', set: { 'data-y': '1' } }] };
      const b = { id: 'pg_b', ops: [{ op: 'insert', parent: '.cards .cards-card:nth-child(1) > div', html: '<input class="pg-field" type="text">' }, { op: 'script', js: 'window.__pgRuns = (window.__pgRuns || 0) + 1;' }] };
      const c = { id: 'pg_c', ops: [{ op: 'attr', target: '.cards .track', set: { class: 'fancy track' } }, { op: 'content', target: '.cards .cards-card:nth-child(2) h3', index: 0, text: 'Two, reworded' }] };
      L.applyPatch(a, true);
      L.applyPatch(b, true);
      L.applyPatch(c, true);
      const field = document.querySelector('.pg-field');
      field.focus();
      field.value = 'typed by the person';
      const recs = ['pg_a', 'pg_b', 'pg_c'].map((id) => P[id]);
      const seen = [];
      const mo = new MutationObserver(() => {});
      mo.observe(document.documentElement, { attributes: true, childList: true, characterData: true, subtree: true });
      const sheets = [...document.adoptedStyleSheets];
      const plan = window.__slSitePlan({ patches: [a, b, c] });
      for (const m of mo.takeRecords()) seen.push(`${m.type} on ${m.target.nodeName.toLowerCase()}${m.attributeName ? ` (${m.attributeName})` : ''}`);
      mo.disconnect();
      const out = { ui: L.ui, seen, ops: (plan.code?.cards?.ops || []).length, left: plan.left, runs: window.__pgRuns };
      out.field = document.querySelector('.pg-field') === field && field.value === 'typed by the person' && document.activeElement === field;
      out.same = ['pg_a', 'pg_b', 'pg_c'].every((id, i) => P[id] === recs[i]);
      out.sheets = sheets.length === document.adoptedStyleSheets.length && sheets.every((sh, i) => document.adoptedStyleSheets[i] === sh);
      for (const id of ['pg_c', 'pg_b', 'pg_a']) L.removePatch(id);
      return out;
    });
    if (got.ui !== 'next' || got.ops < 5 || got.left.length) throw new Error(`the plan: ${got.ops} ops for the cards, left ${j(got.left)}`);
    if (got.seen.length) throw new Error(`while the plan was made the page changed ${got.seen.length} times: ${j(got.seen.slice(0, 6))}`);
    if (!got.field || !got.same || !got.sheets || got.runs !== 1) throw new Error(`after the plan: the field with its words and the cursor ${got.field ? 'as before' : 'not as before'}, the changes' records ${got.same ? 'the same' : 'made again'}, the sheets ${got.sheets ? 'the same' : 'not the same'}, the behaviour ran ${got.runs} times (1)`);
  });

  // A block placed on the page is decorated a moment later by the site's own code. A change on a part that decoration makes is
  // planned in the block's code, the block in the document; the change stays on the screen through the plan and after it
  await run("a save's plan with a placed block: a later change on what the block's code makes is written, and stays on the screen", async () => {
    await fresh();
    await page.evaluate(() => {
      const L = window.__stardustLive;
      window.__pgA = { id: 'pg_a', ops: [{ op: 'attr', target: '.cards .cards-card:nth-child(2) h3', set: { class: 'big' } }] };
      window.__pgP = { id: 'pg_p', ops: [{ op: 'block', target: '.hero h1', position: 'afterend', block: 'cards', html: '<div class="cards"><div><div><h3>Placed</h3><p>Placed words.</p></div></div></div>' }] };
      window.__pgL = { id: 'pg_l', ops: [{ op: 'attr', target: 'main > div:nth-child(2) .cards-card h3', set: { class: 'on-placed' } }] };
      L.applyPatch(window.__pgA, true);
      L.applyPatch(window.__pgP, true);
    });
    await page.waitForFunction(() => !!document.querySelector('main > div:nth-child(2) .cards-card h3'), null, { timeout: T(10) }).catch(() => { throw new Error('the placed block was not decorated by the site\'s code'); });
    const got = await page.evaluate(() => {
      const L = window.__stardustLive;
      const P = window.__slPatches;
      const main = () => document.querySelector('main').outerHTML;
      L.applyPatch(window.__pgL, true);
      const out = { ui: L.ui, on: !!document.querySelector('main h3.on-placed'), screen: main() };
      const plan = window.__slSitePlan({ patches: [window.__pgA, window.__pgP, window.__pgL] });
      out.after = main() === out.screen;
      out.lost = Object.keys(P).filter((id) => P[id].lost || P[id].missed?.length);
      out.left = plan.left;
      out.placed = (plan.placed || []).map((x) => `${x.block} ${x.position} section ${x.section}`);
      out.ops = (plan.code?.cards?.ops || []).map((o) => `${o.op} ${o.target} ${Object.values(o.set || {}).join(' ')}${o.nth != null ? ` nth ${o.nth}` : ''}${o.only ? ` only ${o.only}` : ''}`);
      return out;
    });
    await page.waitForTimeout(1500);
    const later = await page.evaluate(() => ({ on: !!document.querySelector('main h3.on-placed'), lost: Object.keys(window.__slPatches).filter((id) => window.__slPatches[id].lost) }));
    await page.evaluate(() => { for (const id of ['pg_l', 'pg_p', 'pg_a']) window.__stardustLive.removePatch(id); });
    if (got.ui !== 'next' || !got.on) throw new Error('the change on the placed block did not come on');
    if (got.left.length || got.placed.length !== 1 || !got.ops.some((o) => /on-placed/.test(o)) || !got.ops.some((o) => / big/.test(o))) throw new Error(`the plan: placed ${j(got.placed)}, ops ${j(got.ops)}, left ${j(got.left)}`);
    if (!got.after || got.lost.length || !later.on || later.lost.length) throw new Error(`after the plan the page is ${got.after ? 'as before it' : 'not as before it'}, lost ${j(got.lost)}; a moment later the change is ${later.on ? 'on the screen' : 'off the screen'}, lost ${j(later.lost)}`);
  });

  // Two changes that each replace one picture: the screen shows the second one's, and so does the plan, for the picture the page had
  await run("a save's plan of two changes that replace one picture holds the picture the screen shows", async () => {
    await page.goto(`${HERE}/eds`);
    await page.waitForFunction(() => document.querySelectorAll('.cards .cards-card').length === 3, null, { timeout: T(15) });
    await page.evaluate(() => {
      const p = document.createElement('picture');
      p.innerHTML = '<img alt="one" src="./media_1234567890abcdef1234567890abcdef12345678.png?width=750">';
      document.querySelector('.cards .cards-card:nth-child(1) > div').prepend(p);
    });
    await tags(page, API);
    await page.waitForTimeout(300);
    const got = await page.evaluate(() => {
      const L = window.__stardustLive;
      const a = { id: 'pg_a', ops: [{ op: 'attr', target: '.cards .cards-card:nth-child(1) img', set: { src: '/img/aaaaaaaaaaaaaaaa.png', alt: 'the first' } }] };
      const b = { id: 'pg_b', ops: [{ op: 'attr', target: '.cards .cards-card:nth-child(1) img', set: { src: '/img/bbbbbbbbbbbbbbbb.png', alt: 'the second' } }] };
      L.applyPatch(a, true);
      L.applyPatch(b, true);
      const img = document.querySelector('.cards .cards-card:nth-child(1) img');
      const out = { ui: L.ui, screen: `${img.getAttribute('src')} ${img.alt}` };
      const plan = window.__slSitePlan({ patches: [a, b] });
      out.images = (plan.images || []).map((im) => `${im.url} ${im.alt} for ${im.media}`);
      out.left = plan.left;
      out.kept = (plan.byChange || []).map((c) => `${c.id}: ${c.written} written, ${c.left} left`);
      L.removePatch('pg_b');
      L.removePatch('pg_a');
      return out;
    });
    const want = ['/img/bbbbbbbbbbbbbbbb.png the second for media_1234567890abcdef1234567890abcdef12345678.png'];
    if (got.ui !== 'next' || got.screen !== '/img/bbbbbbbbbbbbbbbb.png the second' || j(got.images) !== j(want) || got.left.length) throw new Error(`the screen shows ${got.screen}; the plan's pictures ${j(got.images)}, not ${j(want)}; left ${j(got.left)}`);
    // the picture the plan holds is the second change's: written for that one, and nothing of the first is
    if (j(got.kept) !== j(['pg_a: 0 written, 0 left', 'pg_b: 1 written, 0 left'])) throw new Error(`what the plan kept of the two changes: ${j(got.kept)}`);
  });

  // What a plan leaves out it says, for the change it is of, with a reason a person can act on; and where a save asks for its
  // plan (the add-ons' kit), the toolbar's line says that something is left out: whole, and for as long as the card is up
  await run("what a save's plan leaves out is told, change by change, and stands on the toolbar's line from the plan to the card's end", async () => {
    await fresh();
    await page.evaluate(() => window.Stardust.use({ name: 'smoke-save-plan', setup: (kit) => { window.__pgKit = kit; return {}; } }));
    await page.waitForFunction(() => !!window.__pgKit, null, { timeout: T(5) });
    const line = () => page.evaluate(() => {
      const words = window.__slNext.bar().words;
      const el = [...document.getElementById('stardust-host').shadowRoot.querySelectorAll('.nx-bar *')].find((e) => !e.children.length && e.textContent.trim() === words);
      return { words, whole: !!el && el.scrollWidth <= el.clientWidth + 1 };
    });
    const got = await page.evaluate(() => {
      const L = window.__stardustLive;
      window.__pgA = { id: 'pg_a', ops: [{ op: 'attr', target: '.cards .cards-card:nth-child(2)', set: { class: 'cards-card big' } }] };
      // (the closing paragraph stands in no block: a change on it is the document's, and the block's code cannot hold it)
      window.__pgB = { id: 'pg_b', ops: [{ op: 'attr', target: 'main > div:nth-child(3) p', set: { class: 'closing' } }] };
      L.applyPatch(window.__pgA, true);
      L.applyPatch(window.__pgB, true);
      const quiet = window.__pgKit.plan({ patches: [window.__pgA] });
      const before = window.__slNext.bar().words;
      const plan = window.__pgKit.plan({ patches: [window.__pgA, window.__pgB] });
      return { ui: L.ui, quiet: quiet.left.length, before, left: plan.left, by: plan.leftBy || null, notes: plan.notes || null, ops: (plan.code?.cards?.ops || []).length, done: typeof window.__pgKit.planDone };
    });
    const SAYS = 'A save would leave 1 thing out.';
    if (got.ui !== 'next' || got.quiet || /leave/.test(got.before)) throw new Error(`a plan that leaves nothing out: left ${got.quiet}, the toolbar's line ${j(got.before)}`);
    const it = got.by?.[0] || {};
    if (got.left.length !== 1 || got.ops !== 1 || got.by?.length !== 1 || got.notes) throw new Error(`the plan: ${got.ops} op, left ${j(got.left)}, by ${j(got.by)}, notes ${j(got.notes)}`);
    if (j(Object.keys(it)) !== j(['id', 'thread', 'card', 'says', 'what', 'why', 'line']) || it.id !== 'pg_b' || it.line !== got.left[0] || it.what !== 'a class or an attribute' || !/stands in no block.*Change that part in the document/.test(it.why)) throw new Error(`what the plan says of the change it leaves out: ${j(it)}`);
    await page.waitForFunction((w) => window.__slNext.bar().words === w, SAYS, { timeout: T(5) }).catch(async () => { throw new Error(`the toolbar's line does not say that the save leaves something out: ${j(await line())}`); });
    // it stands (a passing word would be gone, and a draw of the cards does not take it off), and it is whole
    await page.waitForTimeout(1200);
    await page.evaluate(() => window.__slNext.bar.say('A passing word'));
    await page.waitForTimeout(300);
    let l = await line();
    if (l.words !== SAYS || !l.whole) throw new Error(`a moment later the toolbar's line is ${j(l)}: it must stand, whole`);
    // the card closed (the kit's planDone): the line goes
    if (got.done !== 'function') throw new Error(`the kit has no planDone: ${got.done}`);
    await page.evaluate(() => window.__pgKit.planDone());
    await page.waitForFunction((w) => window.__slNext.bar().words !== w, SAYS, { timeout: T(5) }).catch(() => { throw new Error('the card closed, and the line still says a save would leave something out'); });
    // asked again, it stands again; a change that comes on makes the plan another: the line goes by itself
    await page.evaluate(() => window.__pgKit.plan({ patches: [window.__pgA, window.__pgB] }));
    l = await line();
    if (l.words !== SAYS) throw new Error(`asked again, the line is ${j(l)}`);
    // (in use a change that comes on is followed by a draw; this file's own way to put one on draws nothing, so Stardust is
    // hidden and shown once: two draws)
    await page.evaluate(() => {
      const L = window.__stardustLive;
      L.applyPatch({ id: 'pg_c', ops: [{ op: 'style', css: 'footer { color: red; }' }] });
      L.toggle();
      L.toggle();
    });
    await page.waitForFunction((w) => window.__slNext.bar().words !== w, SAYS, { timeout: T(5) }).catch(() => { throw new Error('a change came on, and the line still speaks of the plan made before it'); });
    await page.evaluate(() => { for (const id of ['pg_c', 'pg_b', 'pg_a']) window.__stardustLive.removePatch(id); });
  });

  // A change on a block, then a like block placed by a later change: the op was read when the page had one block of the name.
  // On the site the block's code runs on every block of the name: the op must carry what tells its own block apart, so that
  // the placed block does not get it
  await run("a save's plan of a change on a block, with a like block placed after it: the placed block does not get the change", async () => {
    await fresh();
    await page.evaluate(() => {
      const L = window.__stardustLive;
      window.__pgA = { id: 'pg_a', ops: [{ op: 'attr', target: '.cards .cards-card:nth-child(2) h3', set: { class: 'big' } }] };
      window.__pgP = { id: 'pg_p', ops: [{ op: 'block', target: '.hero h1', position: 'afterend', block: 'cards', html: '<div class="cards"><div><div><h3>P one</h3><p>Placed.</p></div></div><div><div><h3>P two</h3><p>Placed.</p></div></div></div>' }] };
      L.applyPatch(window.__pgA, true);
      L.applyPatch(window.__pgP, true);
    });
    await page.waitForFunction(() => document.querySelectorAll('main > div:nth-child(2) .cards-card h3').length === 2, null, { timeout: T(10) }).catch(() => { throw new Error('the placed block was not decorated by the site\'s code'); });
    const got = await page.evaluate(() => {
      const L = window.__stardustLive;
      const out = { ui: L.ui, big: [...document.querySelectorAll('main h3.big')].map((h) => h.textContent) };
      const plan = window.__slSitePlan({ patches: [window.__pgA, window.__pgP] });
      out.plan = plan;
      L.removePatch('pg_p');
      L.removePatch('pg_a');
      return out;
    });
    const ops = got.plan.code?.cards?.ops || [];
    if (got.ui !== 'next' || j(got.big) !== j(['Two']) || got.plan.left.length || ops.length !== 1 || (got.plan.placed || []).length !== 1) throw new Error(`on screen the class is on ${j(got.big)}; the plan: ${j(opsOf(got.plan))}, placed ${j(got.plan.placed)}, left ${j(got.plan.left)}`);
    if (!ops[0].only && ops[0].nth == null) throw new Error(`the op does not say which block of cards it is for: ${j(ops[0])}`);
    // the site: the page as found, the plan's class on the block it marks, the placed block in a section of its own as the
    // document will hold it (drawn as the block's code draws it), then the ops by the code a saved block runs
    await page.goto(`${HERE}/eds`);
    await page.waitForFunction(() => document.querySelectorAll('.cards .cards-card').length === 3 && [...document.querySelectorAll('main .block')].every((b) => b.dataset.blockStatus === 'loaded'), null, { timeout: T(15) });
    await page.evaluate(({ marks, placed }) => {
      const secs = [...document.querySelectorAll('main .section')];
      for (const mk of marks || []) {
        const sec = secs[mk.section];
        if (mk.block == null) sec.classList.add(mk.cls);
        else [...sec.querySelectorAll(`.${mk.block}`)][mk.index].classList.add(mk.cls);
      }
      for (const x of placed) {
        const sec = document.createElement('div');
        sec.className = 'section';
        sec.innerHTML = `<div class="${x.block}-wrapper">${x.html}</div>`;
        const blk = sec.querySelector(`.${x.block}`);
        blk.classList.add('block');
        blk.dataset.blockName = x.block;
        blk.dataset.blockStatus = 'loaded';
        [...blk.children].forEach((c) => c.classList.add('cards-card'));
        if (x.position === 'before') secs[x.section].before(sec);
        else secs[x.section].after(sec);
      }
    }, { marks: got.plan.marks || [], placed: got.plan.placed });
    await page.evaluate((src) => new Function(src)(), replaySnippet('cards', ops));
    const site = await page.evaluate(() => [...document.querySelectorAll('main h3.big')].map((h) => h.textContent));
    if (j(site) !== j(['Two'])) throw new Error(`on the site the class is on ${j(site)}, on the screen on ["Two"]; the op: ${j(ops[0])}`);
  });

  // A part that a behaviour made, and a later change on it: the op is written, so it is no thing left out. The plan says it
  // as a caution, in a field of its own
  await run("a save's plan of a change on a part a behaviour made writes it, and says its caution apart from what it leaves out", async () => {
    await fresh();
    await page.evaluate(() => {
      window.__pgS = { id: 'pg_s', ops: [{ op: 'script', js: "var d = document.createElement('div'); d.className = 'made'; d.textContent = 'made'; document.querySelector('.cards').appendChild(d); window.__slStop[PATCH_ID] = function () { d.remove(); };" }] };
      window.__pgL = { id: 'pg_l', ops: [{ op: 'attr', target: '.cards .made', set: { class: 'made lit' } }] };
      window.__stardustLive.applyPatch(window.__pgS, true);
    });
    // (the record learns what the script made a moment after it ran)
    await page.waitForTimeout(400);
    const got = await page.evaluate(() => {
      const L = window.__stardustLive;
      L.applyPatch(window.__pgL, true);
      const plan = window.__slSitePlan({ patches: [window.__pgS, window.__pgL] });
      const out = { ui: L.ui, lit: !!document.querySelector('.cards .made.lit'), left: plan.left, by: plan.leftBy || null, notes: plan.notes || null, ops: (plan.code?.cards?.ops || []).map((o) => `${o.op}${o.target ? ` ${o.target}` : ''}`) };
      L.removePatch('pg_l');
      L.removePatch('pg_s');
      return out;
    });
    if (got.ui !== 'next' || !got.lit) throw new Error('the change on the part the behaviour made did not come on');
    if (got.left.length || got.by || !got.ops.some((o) => /^attr .*\.made/.test(o))) throw new Error(`the plan: ops ${j(got.ops)}, left ${j(got.left)}, by ${j(got.by)} (the op is written and nothing is left out)`);
    if (got.notes?.length !== 1 || got.notes[0].id !== 'pg_l' || !/^It is written\./.test(got.notes[0].why)) throw new Error(`the caution: ${j(got.notes)}`);
  });

  // A line the plan adds after its changes (the new order of sections, which it cannot write while the page holds a section that
  // a change put in: a placed block stands in one) has its item as every other line has: the card is told of each thing left out
  await run("a line a save's plan adds after its changes has its item too: the new order of sections beside a placed block, alone and with another thing left out", async () => {
    await fresh();
    await page.evaluate(() => window.Stardust.use({ name: 'smoke-save-plan-order', setup: (kit) => { window.__pgKit = kit; return {}; } }));
    await page.waitForFunction(() => !!window.__pgKit, null, { timeout: T(5) });
    await page.evaluate(() => {
      window.__pgP = { id: 'pg_p', ops: [{ op: 'block', target: '.hero h1', position: 'afterend', block: 'cards', html: '<div class="cards"><div><div><h3>P one</h3><p>Placed.</p></div></div><div><div><h3>P two</h3><p>Placed.</p></div></div></div>' }] };
      window.__stardustLive.applyPatch(window.__pgP, true);
    });
    await page.waitForFunction(() => document.querySelectorAll('main [data-sl-patch="pg_p"] .cards-card h3').length === 2, null, { timeout: T(10) }).catch(() => { throw new Error('the placed block was not decorated by the site\'s code'); });
    const got = await page.evaluate(() => {
      const L = window.__stardustLive;
      const order = () => [...document.querySelectorAll('main > .section[data-sl-n]')].map((s) => s.dataset.slN).join(' ');
      const out = { ui: L.ui, was: order() };
      // (the first section moved after the second: a new order of sections; the closing paragraph stands in no block)
      const m = { id: 'pg_m', ops: [{ op: 'move', target: 'main > .section[data-sl-n="0"]', parent: 'main > .section[data-sl-n="1"]', position: 'afterend' }] };
      const b = { id: 'pg_b', ops: [{ op: 'attr', target: 'main > .section[data-sl-n="2"] p', set: { class: 'closing' } }] };
      L.applyPatch(m, true);
      L.applyPatch(b, true);
      out.now = order();
      const alone = window.__pgKit.plan({ patches: [window.__pgP, m] });
      const bar = document.getElementById('stardust-host').shadowRoot.querySelector('.nx-bar');
      out.alone = { left: alone.left, by: alone.leftBy || null, sections: alone.sections || null, placed: (alone.placed || []).length, words: window.__slNext.bar().words, tips: [...bar.querySelectorAll('[title]')].map((e) => e.title) };
      window.__pgKit.planDone();
      const beside = window.__slSitePlan({ patches: [window.__pgP, b, m] });
      out.beside = { left: beside.left, by: beside.leftBy || null };
      for (const id of ['pg_b', 'pg_m', 'pg_p']) L.removePatch(id);
      return out;
    });
    if (got.ui !== 'next' || got.was !== '0 1 2' || got.now !== '1 0 2') throw new Error(`the sections were ${got.was} and are ${got.now} after the move (0 1 2, then 1 0 2)`);
    const a = got.alone;
    if (a.left.length !== 1 || !/^the new order of sections/.test(a.left[0]) || a.sections || a.placed !== 1) throw new Error(`the plan of the placed block and the move: left ${j(a.left)}, sections ${j(a.sections)}, ${a.placed} placed`);
    const it = a.by?.[0] || {};
    if (a.by?.length !== 1) throw new Error(`the plan leaves out ${j(a.left)} and has ${a.by ? a.by.length : 'no'} item for it: ${j(a.by)}`);
    if (j(Object.keys(it)) !== j(['id', 'thread', 'card', 'says', 'what', 'why', 'line']) || it.id !== null || it.thread !== null || it.what !== 'the order of the sections' || it.line !== a.left[0] || it.why === it.line || !/order/.test(it.why) || !/section/.test(it.why)) throw new Error(`what the plan says of the order it leaves out: ${j(it)}`);
    if (a.words !== 'A save would leave 1 thing out.' || !a.tips.some((t) => t.includes(it.why))) throw new Error(`the toolbar's line is ${j(a.words)}, its tooltips ${j(a.tips)}: the reason must be there (${j(it.why)})`);
    const s = got.beside;
    if (s.left.length !== 2 || s.by?.length !== 2 || s.by.some((y, i) => y.line !== s.left[i]) || s.by[0].id !== 'pg_b' || s.by[1].id !== null || s.by[1].what !== 'the order of the sections') throw new Error(`with another thing left out beside it: left ${j(s.left)}, the items ${j(s.by)} (one item for each line, in the same order)`);
  });

  // Two like blocks placed after one section: the one placed last stands first on screen (each goes right after the section).
  // The document gets the placed blocks of one section and side in the plan's order, so the plan must hand them over as the
  // screen has them; and an op on one of them that tells its block by its place (nth) then means the same block on the site
  const PLACED = (w) => `<div class="cards"><div><div><h3>${w} one</h3><p>${w} first.</p></div></div><div><div><h3>${w} two</h3><p>${w} second.</p></div></div><div><div><h3>${w} three</h3><p>${w} third.</p></div></div></div>`;
  // the site's page: the plan's class on the block it marks, each placed block in a section of its own where the save puts it
  // (those before a section in the plan's order, then the section, then those after it in the plan's order), drawn as the
  // block's code draws it
  const SITE = ({ marks, placed }) => {
    const secs = [...document.querySelectorAll('main .section')];
    for (const mk of marks || []) {
      const sec = secs[mk.section];
      if (mk.block == null) sec.classList.add(mk.cls);
      else [...sec.querySelectorAll(`.${mk.block}`)][mk.index].classList.add(mk.cls);
    }
    const last = new Map();
    for (const x of placed || []) {
      const sec = document.createElement('div');
      sec.className = 'section';
      sec.innerHTML = `<div class="${x.block}-wrapper">${x.html}</div>`;
      const blk = sec.querySelector(`.${x.block}`);
      blk.classList.add('block');
      blk.dataset.blockName = x.block;
      blk.dataset.blockStatus = 'loaded';
      [...blk.children].forEach((c) => c.classList.add('cards-card'));
      if (x.position === 'before') {
        secs[x.section].before(sec);
        continue;
      }
      (last.get(x.section) || secs[x.section]).after(sec);
      last.set(x.section, sec);
    }
  };
  const BLOCKS = () => ({ blocks: [...document.querySelectorAll('main .cards')].map((b) => b.querySelector('h3')?.textContent || ''), big: [...document.querySelectorAll('main h3.big')].map((h) => h.textContent) });
  await run("a save's plan with two like blocks placed after one section: the site gets them in the order the screen has them, and a change on one of them lands on that one", async () => {
    await fresh();
    await page.evaluate((src) => {
      const html = new Function('w', `return (${src})(w)`);
      const L = window.__stardustLive;
      const at = (id, w, target, position) => ({ id, ops: [{ op: 'block', target, position, block: 'cards', html: html(w) }] });
      // (P and Q after the hero, R and S before the closing section)
      window.__pgPlaced = [at('pg_p', 'P', '.hero h1', 'afterend'), at('pg_q', 'Q', '.hero h1', 'afterend'), at('pg_r', 'R', 'main > .section[data-sl-n="2"] p', 'beforebegin'), at('pg_s', 'S', 'main > .section[data-sl-n="2"] p', 'beforebegin')];
      for (const c of window.__pgPlaced) L.applyPatch(c, true);
    }, PLACED.toString());
    await page.waitForFunction(() => ['pg_p', 'pg_q', 'pg_r', 'pg_s'].every((id) => document.querySelectorAll(`main [data-sl-patch="${id}"] .cards-card h3`).length === 3), null, { timeout: T(10) }).catch(() => { throw new Error('the four placed blocks were not decorated by the site\'s code'); });
    const got = await page.evaluate((src) => {
      const L = window.__stardustLive;
      // (a class on the second heading of the block placed first, which stands second on screen)
      const a = { id: 'pg_a', ops: [{ op: 'attr', target: '[data-sl-patch="pg_p"] .cards > :nth-child(2) h3', set: { class: 'big' } }] };
      L.applyPatch(a, true);
      const out = { ui: L.ui, screen: new Function(`return (${src})()`)() };
      out.plan = window.__slSitePlan({ patches: [...window.__pgPlaced, a] });
      for (const id of ['pg_a', 'pg_s', 'pg_r', 'pg_q', 'pg_p']) L.removePatch(id);
      return out;
    }, BLOCKS.toString());
    const ops = got.plan.code?.cards?.ops || [];
    if (got.ui !== 'next' || j(got.screen.blocks) !== j(['Q one', 'P one', 'One', 'R one', 'S one']) || j(got.screen.big) !== j(['P two'])) throw new Error(`on screen the blocks of cards are ${j(got.screen.blocks)} and the class is on ${j(got.screen.big)}`);
    if (got.plan.left.length || ops.length !== 1 || (got.plan.placed || []).length !== 4) throw new Error(`the plan: ${j(opsOf(got.plan))}, ${(got.plan.placed || []).length} placed, left ${j(got.plan.left)}`);
    await page.goto(`${HERE}/eds`);
    await page.waitForFunction(() => document.querySelectorAll('.cards .cards-card').length === 3 && [...document.querySelectorAll('main .block')].every((b) => b.dataset.blockStatus === 'loaded'), null, { timeout: T(15) });
    await page.evaluate(SITE, { marks: got.plan.marks || [], placed: got.plan.placed });
    await page.evaluate((src) => new Function(src)(), replaySnippet('cards', ops));
    const site = await page.evaluate(BLOCKS);
    const said = `the plan's placed blocks ${j(got.plan.placed.map((x) => `${/<h3>(\w+) one/.exec(x.html)?.[1]} ${x.position} ${x.section}`))}, its op ${j(ops[0])}`;
    if (j(site.blocks) !== j(got.screen.blocks) || j(site.big) !== j(got.screen.big)) throw new Error(`on the site the blocks of cards are ${j(site.blocks)} and the class is on ${j(site.big)}; on the screen ${j(got.screen.blocks)}, the class on ${j(got.screen.big)}; ${said}`);
  });

  // What the plan kept of each change, for the save's card (`byChange`: { id, written, left }): the card cannot count it from
  // the changes' ops, because what an op becomes is the plan's to know. Each shape here is one the card got wrong by counting:
  // a move of sections that is not written, a picture set on a part that is no picture, an inline style (all three dropped
  // with no word by today's plan: they have their line here), a mark whose rule is written though its attribute is left out,
  // a made block's own change that the plan brings along, a placed block
  await run("a save's plan says for each change what it kept: how many things it writes and how many it leaves out, also for what today's plan drops with no word", async () => {
    await fresh();
    const got = await page.evaluate(() => {
      const L = window.__stardustLive;
      const st = L.state;
      const out = { ui: L.ui };
      // (on the block itself: left out, with a line)
      const BLOCK = { op: 'attr', target: 'main .cards', set: { class: 'cards block dark' } };
      const KEPT = { id: 'pg_k', ops: [{ op: 'attr', target: 'main .cards h3', set: { title: 'Kept' } }] };
      const MOVE = { op: 'move', target: 'main > .section:nth-child(3)', parent: 'main > .section:nth-child(1)', position: 'beforebegin' };
      const tell = (plan) => ({
        left: plan.left,
        by: (plan.leftBy || []).map((y) => `${y.id}: ${y.what}`),
        whys: (plan.leftBy || []).map((y) => y.why),
        lines: (plan.leftBy || []).every((y, i) => y.line === plan.left[i]) && (plan.leftBy || []).length === plan.left.length,
        kept: Object.fromEntries((plan.byChange || []).map((c) => [c.id, `${c.written} written, ${c.left} left`])),
        fields: (plan.byChange || []).map((c) => Object.keys(c).join(' ')).filter((k, i, all) => all.indexOf(k) === i),
        sections: (plan.sections || []).length,
        placed: (plan.placed || []).length,
        made: (plan.newBlocks || []).map((b) => b.name),
        pictures: (plan.images || []).length,
        rules: Object.values(plan.code).reduce((n, part) => n + part.css.length, 0),
        ops: Object.values(plan.code).reduce((n, part) => n + part.ops.length, 0),
      });
      const run = (name, change, more = {}) => {
        L.applyPatch(change, true);
        L.applyPatch(KEPT, true);
        try {
          out[name] = tell(window.__slSitePlan({ ...more, patches: [change, KEPT] }));
        } catch (e) {
          out[name] = { threw: String(e?.message || e) };
        }
        L.removePatch('pg_k');
        L.removePatch(change.id);
      };
      // (a first change numbers the sections)
      L.applyPatch(KEPT, true);
      L.removePatch('pg_k');
      run('run', { id: 'pg_a', ops: [MOVE, BLOCK] }, { runId: 'r1' });
      run('own', { id: 'pg_b', ops: [MOVE, BLOCK] });
      run('picture', { id: 'pg_c', ops: [{ op: 'attr', target: 'main .cards h3', set: { src: '/img/0123456789abcdef0123.png' } }, BLOCK] });
      run('mark', { id: 'pg_d', reach: { level: 'style' }, ops: [{ op: 'attr', target: 'main .cards h3', set: { 'data-slp': 'k1' } }, { op: 'style', css: '[data-slp="k1"] { color: red }' }] });
      run('honest', { id: 'pg_e', ops: [{ op: 'attr', target: 'main .cards h3', set: { title: 'Dark' } }, BLOCK] });
      run('inline', { id: 'pg_i', ops: [{ op: 'attr', target: 'main .cards h3', set: { style: 'color: red' } }, { op: 'attr', target: 'main .cards p', set: { title: 'Said' } }] });
      // a rule with a picture: the rule is the thing. Where the rule is left out the picture the plan still holds is no thing
      // written of the change (no rule uses it); where the rule is written it counts once, as the rule
      run('ruleLeft', { id: 'pg_r', ops: [{ op: 'style', css: 'main p.nothing-here { background-image: url(/img/cccccccccccccccc.png); }' }] });
      run('ruleKept', { id: 'pg_s', ops: [{ op: 'style', css: '.cards h3 { background-image: url(/img/dddddddddddddddd.png); }' }] });
      // a block made in Stardust (its change is in a comment of the page) placed by a change that is not on: the plan brings
      // the made block's own change along. Its two rules are written, and its files are one thing more; where its one rule
      // reaches outside the block and is left out, its files are still written
      const placing = { id: 'pg_p', ops: [{ op: 'block', target: '.hero h1', position: 'afterend', block: 'promo', html: '<div class="promo"><div><div><h3>Promo</h3></div></div></div>' }] };
      const makes = (name, css) => {
        const made = { id: 'pg_made', shown: true, note: 'A promo block', block: { name: 'promo', title: 'Promo', js: 'export default function decorate(b) { b.dataset.promo = "1"; }' }, ops: [{ op: 'style', css }] };
        st.threads.push({ id: 'th_made', label: 'Promo', selector: 'main', entries: [{ id: 'e_made', author: 'stardust', proposal: made }] });
        try {
          out[name] = tell(window.__slSitePlan({ patches: [placing] }));
        } catch (e) {
          out[name] = { threw: String(e?.message || e) };
        }
        st.threads.splice(st.threads.findIndex((t) => t.id === 'th_made'), 1);
      };
      makes('made', '.promo { color: red; } .promo h3 { margin: 0; }');
      makes('madeLeft', 'main .section h3 { margin: 0; }');
      return out;
    });
    if (got.ui !== 'next') throw new Error(`the page is not in the new interface: ${got.ui}`);
    const BLOCK_LINE = "a attr on the cards block itself, not on a part inside it: the block's code cannot reach it";
    const WANT = {
      // a redesign's version: the move is not written (the document is the redesign's sections), and nothing of the change is
      run: { left: [BLOCK_LINE, 'the new order of sections: a redesign is saved with the sections it made, in their order'], by: ['pg_a: a class or an attribute', 'null: the order of the sections'], kept: { pg_a: '0 written, 2 left', pg_k: '1 written, 0 left' }, sections: 0, ops: 1 },
      // a version of its own: the new order is written
      own: { left: [BLOCK_LINE], by: ['pg_b: a class or an attribute'], kept: { pg_b: '1 written, 1 left', pg_k: '1 written, 0 left' }, sections: 3, ops: 1 },
      picture: { left: ['a picture set on a part that is no picture on the page', BLOCK_LINE], by: ['pg_c: a picture', 'pg_c: a class or an attribute'], kept: { pg_c: '0 written, 2 left', pg_k: '1 written, 0 left' }, sections: 0, ops: 1 },
      // the mark's attribute is left out, its rule is written into the block's CSS
      mark: { left: ['a attr: a style for every page is CSS only'], by: ['pg_d: a class or an attribute'], kept: { pg_d: '1 written, 1 left', pg_k: '1 written, 0 left' }, sections: 0, ops: 1, rules: 1 },
      honest: { left: [BLOCK_LINE], by: ['pg_e: a class or an attribute'], kept: { pg_e: '1 written, 1 left', pg_k: '1 written, 0 left' }, sections: 0, ops: 2 },
      inline: { left: ['a attr that sets only an inline style: a save writes rules'], by: ['pg_i: a class or an attribute'], kept: { pg_i: '1 written, 1 left', pg_k: '1 written, 0 left' }, sections: 0, ops: 2 },
      ruleLeft: { left: ['a style for main p.nothing-here: nothing on the page matches'], by: ['pg_r: a rule'], kept: { pg_r: '0 written, 1 left', pg_k: '1 written, 0 left' }, rules: 0, pictures: 1 },
      ruleKept: { left: [], by: [], kept: { pg_s: '1 written, 0 left', pg_k: '1 written, 0 left' }, rules: 1, pictures: 1 },
      made: { left: [], by: [], kept: { pg_made: '3 written, 0 left', pg_p: '1 written, 0 left' }, sections: 0, ops: 0, rules: 2, placed: 1, made: ['promo'] },
      madeLeft: { left: ['a rule reached outside the promo block: main .section h3'], by: ['pg_made: a rule'], kept: { pg_made: '1 written, 1 left', pg_p: '1 written, 0 left' }, rules: 0, placed: 1, made: ['promo'] },
    };
    const bad = [];
    for (const [name, want] of Object.entries(WANT)) {
      const g = got[name] || {};
      const off = Object.keys(want).filter((k) => j(g[k]) !== j(want[k]));
      if (g.threw || off.length) bad.push(`${name}: ${g.threw || off.map((k) => `${k} ${j(g[k])}, not ${j(want[k])}`).join('; ')}`);
      else if (!g.lines || (g.fields.length && j(g.fields) !== j(['id written left']))) bad.push(`${name}: one item for each line ${g.lines}, the fields of an entry ${j(g.fields)}`);
      else if (g.whys.some((w, i) => !w || w === g.left[i])) bad.push(`${name}: a reason is missing or is the plan's own line: ${j(g.whys)}`);
    }
    if (bad.length) throw new Error(bad.join(' || '));
  });

  // A picture replaced by hand. A picture of an Edge Delivery page stands in a `picture` with its sources, and the overlay's
  // own change for it has two ops: the address on the `img`, and the same address on the sources (one way writes them when a
  // picture is dropped on the page, the other in the edit of a comment's part: the same two ops). The save replaces the
  // picture whole, so the op on the sources is nothing left out: no line, the change is whole, the toolbar says nothing
  await run("a save's plan of a picture replaced by hand, in a picture with two sources: the picture is written, nothing is left out, and the change is whole", async () => {
    // (a page of its own for the server: the picture dropped here makes a comment)
    await page.goto(`${HERE}/eds?picture`);
    await page.waitForFunction(() => document.querySelectorAll('.cards .cards-card').length === 3, null, { timeout: T(15) });
    await page.evaluate(() => {
      const p = document.createElement('picture');
      p.innerHTML = '<source type="image/webp" srcset="./media_1234567890abcdef1234567890abcdef12345678.png?width=2000&format=webply" media="(min-width: 600px)"><source type="image/webp" srcset="./media_1234567890abcdef1234567890abcdef12345678.png?width=750&format=webply"><img alt="one" src="./media_1234567890abcdef1234567890abcdef12345678.png?width=750" width="120" height="80" style="display:block;background:#ccd">';
      document.querySelector('.cards .cards-card:nth-child(1) > div').prepend(p);
    });
    await tags(page, API);
    await page.evaluate(() => window.Stardust.use({ name: 'smoke-save-plan-picture', setup: (kit) => { window.__pgKit = kit; return {}; } }));
    await page.waitForFunction(() => !!window.__pgKit, null, { timeout: T(5) });
    await page.waitForTimeout(300);
    const IMG = '.cards .cards-card:nth-child(1) img';
    const told = (plan) => ({ left: plan.left, by: plan.leftBy || null, kept: (plan.byChange || []).map((c) => `${c.written} written, ${c.left} left`), images: (plan.images || []).map((im) => `${im.url} for ${im.media}`) });
    // the two ops written out (the edit's way to write them), for this page and for every block of the name
    const written = await page.evaluate(([img, src]) => {
      const L = window.__stardustLive;
      const told = new Function('plan', `return (${src})(plan)`);
      const ops = [{ op: 'attr', target: img, set: { src: '/img/aaaaaaaaaaaaaaaa.png' }, remove: ['srcset'] }, { op: 'attr', target: '.cards .cards-card:nth-child(1) picture > source', set: { srcset: '/img/aaaaaaaaaaaaaaaa.png' } }];
      const out = { ui: L.ui };
      L.applyPatch({ id: 'pg_h', ops }, true);
      out.sources = [...document.querySelectorAll('.cards picture > source')].map((x) => x.getAttribute('srcset'));
      out.page = told(window.__pgKit.plan({ patches: [{ id: 'pg_h', ops }] }));
      out.line = window.__slNext.bar().words;
      window.__pgKit.planDone();
      out.block = told(window.__slSitePlan({ patches: [{ id: 'pg_h', ops, reach: { level: 'block', block: 'cards' } }] }));
      L.removePatch('pg_h');
      return out;
    }, [IMG, told.toString()]);
    const WHOLE = { left: [], by: null, kept: ['1 written, 0 left'], images: ['/img/aaaaaaaaaaaaaaaa.png for media_1234567890abcdef1234567890abcdef12345678.png'] };
    const bad = [];
    if (written.ui !== 'next' || j(written.sources) !== j(['/img/aaaaaaaaaaaaaaaa.png', '/img/aaaaaaaaaaaaaaaa.png'])) throw new Error(`the change did not come on the two sources: ${j(written.sources)}`);
    if (j(written.page) !== j(WHOLE) || /leave/.test(written.line)) bad.push(`the two ops written out: the plan ${j(written.page)}, the toolbar's line ${j(written.line)}`);
    if (j(written.block) !== j(WHOLE)) bad.push(`the two ops written out, for every block of the name: ${j(written.block)}`);
    // a picture dropped on the page (the hand's own way): the overlay writes the change
    await page.evaluate((sel) => {
      const img = document.querySelector(sel);
      const bytes = Uint8Array.from(atob('R0lGODlhAQABAIAAAP8AAP///ywAAAAAAQABAAACAUwAOw=='), (c) => c.charCodeAt(0));
      const dt = new DataTransfer();
      dt.items.add(new File([bytes], 'new.gif', { type: 'image/gif' }));
      for (const type of ['dragenter', 'dragover', 'drop']) img.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, composed: true, dataTransfer: dt }));
    }, IMG);
    await page.waitForFunction(() => Object.values(window.__slPatches).some((r) => (r.patch?.ops || []).some((o) => o.op === 'attr' && o.set?.src)), null, { timeout: T(15) })
      .catch(async () => { throw new Error(`the dropped picture did not become a change: ${j(await page.evaluate(() => ({ line: window.__slNext.bar().words, changes: Object.keys(window.__slPatches) })))}`); });
    await page.waitForTimeout(300);
    const dropped = await page.evaluate((src) => {
      const told = new Function('plan', `return (${src})(plan)`);
      const shown = window.__slShown();
      const out = { ops: shown.flatMap((c) => c.ops.map((o) => `${o.op} ${/> source$/.test(o.target) ? 'the sources' : 'the img'} ${Object.keys(o.set || {}).join(' ')}`)), src: document.querySelector('.cards .cards-card:nth-child(1) img').getAttribute('src') };
      out.plan = told(window.__pgKit.plan({ patches: shown }));
      out.line = window.__slNext.bar().words;
      window.__pgKit.planDone();
      return out;
    }, told.toString());
    if (j(dropped.ops) !== j(['attr the img src', 'attr the sources srcset'])) bad.push(`the change the overlay wrote for the dropped picture: ${j(dropped.ops)}`);
    const want = { ...WHOLE, images: [`${dropped.src} for media_1234567890abcdef1234567890abcdef12345678.png`] };
    if (j(dropped.plan) !== j(want) || /leave/.test(dropped.line)) bad.push(`the picture dropped: the plan ${j(dropped.plan)}, not ${j(want)}; the toolbar's line ${j(dropped.line)}`);
    if (bad.length) throw new Error(bad.join(' || '));
  });

  // A change made on a block's board is planned by the same code, for every block of the name. In the page: two changes on the
  // board's block (a class on its first heading or paragraph, then an attribute found through that class), the plan, and its ops
  // run on the block as it was found
  const BOARD = ([at, name]) => {
    const L = window.__stardustLive;
    const blk = document.querySelector(at);
    const head = blk?.querySelector('h1, h2, h3, p');
    if (!head) return { error: `no ${name} with a heading or a paragraph on the board: ${String(blk?.outerHTML).slice(0, 200)}` };
    const sel = `${at} ${head.localName}`;
    const reach = { level: 'block', block: name };
    const a = { id: 'pg_a', reach, ops: [{ op: 'attr', target: sel, set: { class: 'big' } }] };
    const b = { id: 'pg_b', reach, ops: [{ op: 'attr', target: `${sel}.big`, set: { 'data-y': '1' } }] };
    // (asked of the page itself, with no change on: the plan then makes no copy)
    const plain = window.__slSitePlan({ patches: [{ id: 'pg_none', reach, ops: [{ op: 'attr', target: sel, set: { title: 'x' } }] }] });
    const found = blk.cloneNode(true);
    L.applyPatch(a, true);
    L.applyPatch(b, true);
    const out = { ui: L.ui, n: document.querySelectorAll(`${sel}.big[data-y]`).length, screen: blk.outerHTML, plain: plain.left, decorated: !!head.closest('.block, [data-block-status], [data-block]') };
    const mo = new MutationObserver(() => {});
    mo.observe(document.documentElement, { attributes: true, childList: true, characterData: true, subtree: true });
    const plan = window.__slSitePlan({ patches: [a, b] });
    out.touched = mo.takeRecords().length;
    mo.disconnect();
    out.left = plan.left;
    const ops = plan.code?.[name]?.ops || [];
    out.ops = ops.map((o) => `${o.op} ${o.target} set ${Object.entries(o.set || {}).map(([k, v]) => `${k}="${v}"`).join(' ')}`);
    // the ops on the block as it was found, as a block's code runs an op that sets attributes: on what its selector finds in the block
    for (const o of ops) for (const el of found.querySelectorAll(o.target)) for (const [k, v] of Object.entries(o.set || {})) el.setAttribute(k, v);
    out.site = found.outerHTML;
    L.removePatch('pg_b');
    L.removePatch('pg_a');
    return out;
  };

  // a block's board, opened by its address on a page whose blocks the site's code has drawn (the pages this smoke brings)
  await run("a save's plan of two changes made on a block's board: the site's block gets what the board shows", async () => {
    await page.goto(`${API}/blocks?sl-component=teaser`);
    await tags(page, API);
    await page.waitForSelector('.sl-bd-node [data-block-name="teaser"]', { timeout: T(20) });
    await page.waitForTimeout(500);
    const got = await page.evaluate(BOARD, ['.sl-bd-node [data-block-name="teaser"]', 'teaser']);
    if (got.error) throw new Error(got.error);
    if (got.ui !== 'next' || !got.n || !got.decorated) throw new Error(`the two changes are on ${got.n} parts of the teaser; the block is ${got.decorated ? 'drawn by its code' : 'not drawn by its code'}`);
    if (got.left.length || got.ops.length !== 2 || /\.big/.test(got.ops[0]) || !/\.big/.test(got.ops[1])) throw new Error(`the plan for the teaser: ${j(got.ops)}, left ${j(got.left)} (the class op names its part without the class, the op after it by the class)`);
    if (got.touched) throw new Error(`while the plan was made the board changed ${got.touched} times`);
    if (got.site !== got.screen) throw new Error(`run on the block as found, the plan does not give what the board showed: ${first(got.screen, got.site)}; its ops: ${j(got.ops)}`);
  });

  // The same on a block's board opened in place from the site (docs/NEXT.md, "the navigator and a block in place"): a server and
  // a window of their own, on a page of the made-up site. There the board's block is not drawn by its code (the site has none
  // on this machine), and a plan takes no part outside a drawn block: what is held is that the plan read from the copy says of
  // each op what the plan read from the page says, and that the board is not touched
  await run("a save's plan on a block's board opened in place says what the plan read from the page says, and does not touch the board", async () => {
    const port = Number(new URL(API).port) + 13;
    const MINE = `http://127.0.0.1:${port}`;
    const api = await startApi({ port, env: { SL_ON: 'next' } });
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    try {
      await before(ctx, { __SL_API: MINE, __SL_UI: 'next' });
      await ctx.addInitScript((origin) => {
        if (window === window.top) window.__SL_PAGE_URL = `${origin}${location.pathname}`;
      }, 'https://main--shop--acme.aem.page');
      const p = await ctx.newPage();
      const until = (fn, arg, what) => p.waitForFunction(fn, arg, { timeout: T(30) }).catch(() => { throw new Error(what); });
      await p.goto(`${MINE}/acme/home?sl-system`);
      await p.addScriptTag({ url: `${MINE}/capture.js` });
      await p.addScriptTag({ url: `${MINE}/overlay.js` });
      await up(p);
      await until(() => { const st = window.__slNext.site?.(); return !!st && st.up && !st.reading && st.groups.length > 0; }, null, 'the site was not drawn');
      if (!(await p.evaluate(() => window.__slNext.nav().open))) await p.locator('.sl-cv-bar .sl-cv-navtg:not(.sl-cv-proptg)').click({ timeout: T(8) });
      await until(() => { const n = window.__slNext.nav?.(); return !!n && n.open && n.loaded && !n.loading; }, null, 'the navigator did not list the site');
      await p.evaluate(() => { window.__pgMark = 1; });
      await p.locator('.nx-nav .nx-nav-gr[data-g="blocks"] .nx-nav-it', { hasText: 'Hero' }).first().click({ timeout: T(8) });
      await until(() => { const b = window.__slNext.block?.(); return !!b && b.up && b.id === 'hero' && !!document.querySelector('.sl-bd-node .hero'); }, null, 'the board of the hero did not come in place');
      await p.waitForTimeout(500);
      const inPlace = await p.evaluate(() => window.__pgMark === 1);
      const got = await p.evaluate(BOARD, ['.sl-bd-node .hero', 'hero']);
      if (got.error) throw new Error(got.error);
      if (!inPlace || got.ui !== 'next' || !got.n) throw new Error(`the board came ${inPlace ? 'in place' : 'with a load'}; the two changes are on ${got.n} parts of the hero`);
      if (got.decorated) throw new Error('the hero on this board is drawn by its code: this step is written for one that is not (hold the case of the step before here too)');
      if (got.plain.length !== 1 || got.left.length !== 2 || got.left.some((l) => l !== got.plain[0]) || got.ops.length) throw new Error(`read from the page the plan says ${j(got.plain)} of an op on the hero; read from the copy ${j(got.left)}, ops ${j(got.ops)}`);
      if (got.touched) throw new Error(`while the plan was made the board changed ${got.touched} times`);
    } finally {
      await ctx.close();
      await api.stop();
    }
  });

  // ---- 3. with the switch off the plan is today's ----
  await run("with the switch off a save's plan is today's, to the letter", async () => {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    try {
      await before(ctx, { __SL_API: API_OFF });
      const p = await ctx.newPage();
      const found = [];
      const seen = {};
      for (const c of CASES) {
        await fresh(p, HERE_OFF, API_OFF);
        const got = await p.evaluate(WALK, c);
        if (got.ui !== 'now') throw new Error(`the page is not in today's interface: ${got.ui}`);
        seen[c.name] = { same: got.after === got.screen, plan: j(got.plan || got.threw), back: j(got.planBack || got.threw) };
        if (j(seen[c.name]) !== j(TODAY[c.name])) found.push(`${c.name}: ${j(seen[c.name])}, not ${j(TODAY[c.name])}`);
      }
      if (process.env.SAVE_PLAN_TODAY) console.log(`TODAY = ${j(seen)}`);
      // two like blocks placed after one section, then a class on a heading of the first one placed: today's plan hands the
      // placed blocks over in the order they came on and names the block by its place on screen (read on the overlay from
      // before the new interface: the fault is in it as it is)
      await fresh(p, HERE_OFF, API_OFF);
      await p.evaluate((src) => {
        const html = new Function('w', `return (${src})(w)`);
        window.__pgPlaced = ['P', 'Q'].map((w) => ({ id: `pg_${w.toLowerCase()}`, ops: [{ op: 'block', target: '.hero h1', position: 'afterend', block: 'cards', html: html(w) }] }));
        for (const c of window.__pgPlaced) window.__stardustLive.applyPatch(c, true);
      }, PLACED.toString());
      await p.waitForFunction(() => ['pg_p', 'pg_q'].every((id) => document.querySelectorAll(`main [data-sl-patch="${id}"] .cards-card h3`).length === 3), null, { timeout: T(10) }).catch(() => { throw new Error('with the switch off the two placed blocks were not decorated by the site\'s code'); });
      const two = await p.evaluate(() => {
        const L = window.__stardustLive;
        const a = { id: 'pg_a', ops: [{ op: 'attr', target: '[data-sl-patch="pg_p"] .cards > :nth-child(2) h3', set: { class: 'big' } }] };
        L.applyPatch(a, true);
        const plan = JSON.stringify(window.__slSitePlan({ patches: [...window.__pgPlaced, a] }));
        for (const id of ['pg_a', 'pg_q', 'pg_p']) L.removePatch(id);
        return { ui: L.ui, plan };
      });
      const today = j({ code: { cards: { css: [], ops: [{ op: 'attr', set: { class: 'big' }, target: ':scope .big', nth: 1 }] } }, images: [], left: [], placed: ['P', 'Q'].map((w) => ({ section: 0, position: 'after', block: 'cards', html: PLACED(w) })) });
      if (two.ui !== 'now' || two.plan !== today) found.push(`two like blocks placed after one section: ${two.plan}, not ${today}`);
      if (found.length) throw new Error(found.join(' || '));
    } finally {
      await ctx.close();
    }
  });
}
