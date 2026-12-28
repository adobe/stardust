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
// Step 4: a change taken off leaves the page as it was, whatever was taken off and put back before it. What the page must be is asked of a
// second page: the untouched markup with the same changes put on from nothing, in their order, by today's own code (applyPatch only, never a
// change taken off), so nothing here checks the new code with itself.
import { CHANGES } from './04a-patch-order.server.mjs';

const must = (ok, words, seen) => { if (!ok) throw new Error(`${words}${seen === undefined ? '' : `: ${JSON.stringify(seen).slice(0, 700)}`}`); };

// in the page: what it is now (markup, sheets, the computed styles of every element; `all`: every property), and how to begin again
function tools() {
  const parts = () => ['header', 'main', 'footer'].map((x) => document.querySelector(x));
  const PROPS = ['color', 'display', 'letter-spacing', 'width', 'height', 'font-weight', 'content', 'opacity'];
  window.Stardust.use({ name: 'order-kit', setup: (kit) => { window.__kit = kit; return {}; } });
  const first = parts().map((x) => x.innerHTML);
  const nodes = () => parts().flatMap((x) => { const out = []; const w = document.createTreeWalker(x, NodeFilter.SHOW_ALL); while (w.nextNode()) out.push(w.currentNode); return out; });
  const start = nodes();
  const css = (all) => parts().flatMap((x) => [x, ...x.querySelectorAll('*')]).map((el) => { const cs = getComputedStyle(el); return (all ? [...cs] : PROPS).map((k) => cs.getPropertyValue(k)).join(';'); }).join('\n');
  // (an element's attributes by name: the order they were set in says nothing)
  const html = (x) => { const c = x.cloneNode(true); for (const el of [c, ...c.querySelectorAll('*')]) { const at = [...el.attributes].sort((a, b) => (a.name < b.name ? -1 : 1)); for (const a of at) { el.removeAttribute(a.name); el.setAttribute(a.name, a.value); } } return c.outerHTML; };
  window.__t = {
    see: (all = false) => JSON.stringify([parts().map(html), [...document.adoptedStyleSheets].map((s) => [...s.cssRules].map((r) => r.cssText)), css(all), all && [...document.querySelectorAll('img')].map((i) => i.currentSrc.slice(-30)), Object.keys(window.__slPatches).sort()]),
    sameNodes: () => { const now = nodes(); return now.length === start.length && now.every((n, i) => n === start[i]); },
    // (the second page's: every trace of a change dropped by hand, never through removePatch)
    reset: () => { for (const id of Object.keys(window.__slPatches)) delete window.__slPatches[id]; document.adoptedStyleSheets = []; document.querySelectorAll('body > script[data-sl-patch]').forEach((s) => s.remove());
      parts().forEach((x, i) => { x.innerHTML = first[i]; for (const a of [...x.attributes]) x.removeAttribute(a.name); }); document.querySelectorAll('main .section').forEach((x, i) => x.setAttribute('data-sl-n', String(i))); window.__site.init(); },
    on: (id, ops) => window.__stardustLive.applyPatch({ id, ops: ops || window.__ops[id] }, true),
    off: (id) => window.__stardustLive.removePatch(id) };
}
const open = async (h, globals) => { const x = await h.open({ globals }); await x.visit('/order'); await x.page.evaluate(tools); return x; };

// one change of each kind at an element, its words its own (x)
const KINDS = {
  style: (t, x) => [{ op: 'style', css: `${t} { letter-spacing: ${x === 'A' ? 1 : 2}px; color: rgb(${x === 'A' ? 200 : 0}, 0, 0); }` }],
  attribute: (t, x) => [{ op: 'attr', target: t, set: { title: x, 'data-only': `${x}` } }],
  taken: (t, x) => [{ op: 'attr', target: t, set: { lang: x }, remove: ['title', 'data-only'] }],
  class: (t, x) => [{ op: 'attr', target: t, set: { class: `${t.slice(1)} is-${x}` } }],
  text: (t, x) => [{ op: 'content', target: t, index: 0, text: `${x} words` }],
  spans: (t, x) => [{ op: 'content', target: t, index: 0, html: `${x} <b>spans</b> ` }],
  markup: (t, x) => [{ op: 'content', target: t, html: t === '.box' ? `<h2 class="title">${x} title</h2><p>${x}</p>` : `${x} <u>markup</u>` }],
  before: (t, x) => [{ op: 'insert', parent: t, position: 'beforebegin', html: `<p class="n-${x}">${x} before</p>` }],
  after: (t, x) => [{ op: 'insert', parent: t, position: 'afterend', html: `${x} bare <p class="n-${x}">${x} after</p>` }],
  first: (t, x) => [{ op: 'insert', parent: t, position: 'afterbegin', html: `<i>${x} first</i>` }],
  last: (t, x) => [{ op: 'insert', parent: t, html: `<i>${x} last</i>` }],
  move: (t, x) => [{ op: 'move', target: t, parent: '.dock', position: x === 'A' ? 'beforeend' : 'afterbegin' }],
  wrap: (t, x) => [{ op: 'wrap', target: t, html: `<div class="w-${x}"><div class="in"></div></div>`, into: '.in' }],
  script: (t, x) => [{ op: 'script', js: `var el = document.querySelector('${t}'); if (el) { el.dataset.ran = '${x}'; var s = document.createElement('s'); s.textContent = '${x} script'; el.append(s); } window.__slStop[PATCH_ID] = function () { window.__stops = (window.__stops || 0) + 1; };` }],
  // (these stand where they stand, whatever the element)
  click: (t, x) => [{ op: 'click', target: x === 'B' ? '.tab.third' : '.tab.second' }],
  block: (t, x) => [{ op: 'block', target: t, block: 'note', html: `<div class="note"><div><div>${x} note</div></div></div>` }],
  picture: (t, x) => [{ op: 'attr', target: '.box img', set: { src: `/${x}.svg` }, remove: ['alt'] }],
};
// the same changes with the selectors the overlay itself writes (selectorFor), and with others that depend on what is around the element
const PATHS = { own: { '.title': 'main > div.one:nth-of-type(1) > div.box > h2.title', '.box': 'main > div.one:nth-of-type(1) > div.box', '.after': 'main > div.one:nth-of-type(1) > p.after', '.dock': 'main > div.two:nth-of-type(2) > div.dock' },
  near: { '.title': '.box > :nth-child(1)', '.box': 'main > div > div:not(.dock):first-child', '.after': '.box + p', '.dock': 'main > div:nth-child(2) > *' } };
const by = (ops, path) => ops.map((o) => { const x = { ...o }; for (const [t, sel] of Object.entries(PATHS[path] || {})) { for (const k of ['target', 'parent']) if (x[k] === t) x[k] = sel; if (x.css) x.css = x.css.replace(`${t} {`, `${sel} {`); if (x.js) x.js = x.js.replace(`'${t}'`, `'${sel}'`); } return x; });
const ALONE = { ...Object.fromEntries(Object.entries(KINDS).map(([k, f]) => [k, f('.title', 'A')])), ...Object.fromEntries(['style', 'text', 'markup', 'before', 'move', 'wrap', 'block'].map((k) => [`${k}, by its path`, by(KINDS[k]('.title', 'A'), 'own')])),
  'a picture with its sources': [{ op: 'attr', target: '.pic', set: { src: '/one.svg' }, remove: ['srcset'] }, { op: 'attr', target: '.box > picture > source', set: { srcset: '/two.svg' } }],
  'one attribute set twice': [{ op: 'attr', target: '.title', set: { title: 'first' } }, { op: 'attr', target: 'h2', set: { title: 'second' } }],
  'an element put in, then its parent\'s markup': [{ op: 'insert', parent: '.box', html: '<i class="gone">x</i>' }, { op: 'content', target: '.box', html: '<p>new</p>' }],
  'a markup, then something in it': [{ op: 'content', target: '.title', html: 'n <b class="nb">b</b>' }, { op: 'attr', target: '.nb', set: { id: 'nb' } }, { op: 'move', target: '.nb', parent: '.dock' }],
  'a wrap, then an attribute and a text in it': [{ op: 'wrap', target: '.title', html: '<div class="mine"></div>' }, { op: 'attr', target: '.mine', set: { title: 'w' } }, { op: 'content', target: '.mine .title', index: 0, text: 'in ' }] };

// cases run in both pages; each case: ops by id, then what is done, step by step ('+A', '-A'); the first page does it, the second is asked what
// the changes then on look like from nothing. Gives the cases that differ, each once
async function differ(next, now, cases, nodes = true) { const bad = [];
  const got = await next.page.evaluate((list) => list.map(({ ops, order, steps }) => { window.__ops = ops; const on = new Set(); const out = [];
    order.forEach((id) => { window.__t.on(id); on.add(id); }); out.push(window.__t.see());
    for (const s of steps) { const id = s.slice(1); if (s[0] === '-') { window.__t.off(id); on.delete(id); } else { window.__t.on(id); on.add(id); } out.push(window.__t.see()); }
    for (const id of [...on].reverse()) window.__t.off(id); return { out, same: window.__t.sameNodes() }; }), cases);
  const want = await now.page.evaluate((list) => { const known = new Map(); return list.map(({ ops, order, steps }, n) => { window.__ops = ops; const on = new Set(order);
    const from0 = () => { const ids = order.filter((id) => on.has(id)); const k = `${n}|${ids}`; if (!known.has(k)) { window.__t.reset(); ids.forEach((id) => window.__t.on(id)); known.set(k, window.__t.see()); } return known.get(k); };
    const out = [from0()]; for (const s of steps) { if (s[0] === '-') on.delete(s.slice(1)); else on.add(s.slice(1)); out.push(from0()); } window.__t.reset(); return out; }); }, cases);
  cases.forEach((c, i) => { const at = want[i].findIndex((w, j) => w !== got[i].out[j]); if (at < 0 && (got[i].same || !nodes)) return; const w = want[i][at] || '', g = got[i].out[at] || ''; const p = [...w].findIndex((ch, j) => ch !== g[j]);
    bad.push({ name: c.name, after: at < 0 ? 'the end: not the page\'s own nodes' : [c.order, ...c.steps].slice(0, at + 1).join(' '), want: w.slice(Math.max(0, p - 60), p + 90), got: g.slice(Math.max(0, p - 60), p + 90) }); });
  return bad; }
const says = (bad, of) => `${bad.length} of ${of} differ (${bad.slice(0, 6).map((b) => b.name).join('; ')})`;

const single = Object.entries(ALONE).map(([name, ops]) => ({ name, ops: { A: ops }, order: ['A'], steps: ['-A', '+A', '+A', '-A'] }));
const PLACES = { 'one element': ['.title', '.title'], 'a part, then something in it': ['.box', '.title'], 'something, then the part around it': ['.title', '.box'], 'two elements': ['.title', '.after'] };
// (a path finds something else only after a change that puts in, takes out or moves)
const MAKES = ['spans', 'markup', 'before', 'after', 'first', 'last', 'move', 'wrap', 'script', 'block'];
const pairs = (steps, path) => Object.entries(PLACES).flatMap(([where, [a, b]]) => Object.keys(KINDS).filter((k) => !path || MAKES.includes(k)).flatMap((k) => Object.keys(KINDS).map((l) => ({ name: `${k} and ${l} on ${where}${path ? ` (${path})` : ''}`, ops: { A: by(KINDS[k](a, 'A'), path), B: by(KINDS[l](b, 'B'), path) }, order: ['A', 'B'], steps }))));
// five changes, switched at random (a seed a case, so that a fault can be seen again)
const rand = (seed) => () => { let t = (seed += 0x6d2b79f5); t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const walks = (n, from = 1) => Array.from({ length: n }, (_, i) => { const r = rand(from + i); const ids = ['A', 'B', 'C', 'D', 'E']; const of = (l) => l[Math.floor(r() * l.length)]; const kinds = ids.map(() => of(Object.keys(KINDS)));
  const on = new Set(ids); return { name: `seed ${from + i} (${kinds.join(', ')})`, ops: Object.fromEntries(ids.map((id, j) => [id, by(KINDS[kinds[j]](of(['.box', '.title', '.title', '.after', '.dock']), id), of(['', 'own', 'near']))])), order: ids,
    steps: Array.from({ length: 9 }, () => { const id = of(ids); if (on.delete(id)) return `-${id}`; on.add(id); return `+${id}`; }) }; });

export default async (h) => { const { step } = h; 
  // (with the select tool on, today's interface keeps every click from the site, a change's too, and the new one lets a change's through: off in every page here)
  const still = async (x) => { if (await x.$('.nx-bar').count()) await x.$('.nx-bar [data-n=point].on').click(); else if (await x.$('.bar .sel.on').count()) await x.$('.bar .sel').click(); return x; };
  const next = await still(await open(h, {})); const now = await still(await open(h, { __SL_UI: '' }));
  must(await now.page.evaluate(() => window.__stardustLive.ui) === 'now' && await next.page.evaluate(() => window.__stardustLive.ui) === 'next', 'the two pages');

  await step('each kind of change, taken off, leaves the page as it was, every style and its own nodes', async () => {
    const all = await next.page.evaluate((list) => { const was = window.__t.see(true); return list.filter(([, ops]) => { window.__t.on('A', ops); const on = window.__t.see(true); window.__t.off('A'); return on === was || window.__t.see(true) !== was; }).map(([name]) => name); }, Object.entries(ALONE));
    must(!all.length, 'did nothing, or left something', all); const bad = await differ(next, now, single); must(!bad.length, says(bad, single.length), bad[0]); });

  await step('two changes, taken off in the order they came on and the other way round, one put back under the other, by class, by the overlay\'s own paths and by what is around them', async () => {
    for (const path of [undefined, 'own', 'near']) { const list = pairs(['-B', '-A', '+A', '+B', '-A', '+A', '-A', '-B'], path); const bad = await differ(next, now, list); must(!bad.length, says(bad, list.length), bad[0]); } });

  await step('five changes switched at random are always the page they make from nothing', async () => { const list = [...walks(150), ...[792, 1364, 10357, 30829, 31902, 40771, 61387, 292, 358, 936, 1010, 1467, 1798, 100047, 100735, 101123, 101307, 200190, 200365, 201189, 201687, 201957, 300362, 300534, 301143, 100472, 101337, 201825].flatMap((n) => walks(1, n)), { name: 'one control clicked by two', ops: { A: KINDS.click('', 'A'), B: KINDS.click('', 'A') }, order: ['A', 'B'], steps: ['-A', '+A', '-B', '+B', '-B', '-A'] }]; const bad = await differ(next, now, list); must(!bad.length, says(bad, list.length), bad[0]); });

  const fresh = async () => still(await open(h, {}));
  const { page } = await fresh(); const T = h.T;
  const again = async () => { await page.evaluate(() => { for (const id of Object.keys(window.__slPatches).reverse()) window.__t.off(id); }); };

  await step('a change that does not meet the one taken off is not touched: its nodes stay, its script does not run again', async () => {
    const r = await page.evaluate(() => { const { on, off } = window.__t; window.__runs = 0; const js = "window.__runs += 1; window.__slStop[PATCH_ID] = function () { window.__runs += 100; };";
      on('u1', [{ op: 'attr', target: '.title', set: { title: 'x' } }]); on('u2', [{ op: 'insert', parent: '.dock', html: '<b class="far">far</b>' }]); on('u3', [{ op: 'script', js }]); on('u4', [{ op: 'attr', target: '.title', set: { lang: 'fr' } }]);
      const far = document.querySelector('.far'); const seen = []; const mo = new MutationObserver((l) => seen.push(...l.filter((m) => m.target !== document.querySelector('.title')))); mo.observe(document.querySelector('main'), { subtree: true, childList: true, attributes: true });
      off('u1'); on('u1', [{ op: 'attr', target: '.title', set: { title: 'y' } }]); seen.push(...mo.takeRecords().filter((m) => m.target !== document.querySelector('.title'))); mo.disconnect(); return { same: document.querySelector('.far') === far, runs: window.__runs, seen: seen.length, title: document.querySelector('.title').title, other: (() => { on('u5', [{ op: 'script', js: "window.__slStop[PATCH_ID] = function () { window.__runs += 1000; };" }]); window.__runs = 0; off('u3'); return window.__runs; })() }; });
    must(r.other === 100 && r.same && r.runs === 1 && !r.seen && r.title === 'y', 'touched', r); await again(); });

  await step('nor is one elsewhere with a path of its own, a script beside it, or an op that finds nothing any more', async () => {
    const r = await page.evaluate(([title, dock]) => { const { on, off } = window.__t; window.__runs = 0; const x = [{ op: 'insert', parent: title, html: '<i class="x">x</i>' }]; const js = `var d = document.querySelector('.dock'); d.dataset.ran = '1'; window.__runs += 1; window.__slStop[PATCH_ID] = function () { window.__runs += 100; };`;
      on('v1', x); on('v2', [{ op: 'insert', parent: dock, html: '<b class="far">far</b>' }, { op: 'script', js }]); on('v3', [{ op: 'attr', target: `${dock} > p.gone`, set: { title: 'x' } }, { op: 'insert', parent: dock, html: '<b class="far">far too</b>' }]); on('v4', [{ op: 'wrap', target: 'main > div.four:nth-of-type(4) > ul.list', html: '<div class="round"></div>' }]);
      const all = () => [...document.querySelectorAll('.far, .round')]; const was = all(); off('v1'); const gone = !document.querySelector('.x'); on('v1', x); const now = all(); return { same: was.length === 3 && was.every((n, i) => n === now[i]), runs: window.__runs, gone, back: !!document.querySelector('.x') }; }, [PATHS.own['.title'], PATHS.own['.dock']]);
    must(r.same && r.runs === 1 && r.gone && r.back, 'touched', r); await again(); });

  await step('several switched off together: each script stops once and runs once; a style put back goes under the later ones', async () => {
    const r = await page.evaluate(async () => { const { on, off } = window.__t; window.__log = []; const ids = ['m1', 'm2', 'm3', 'm4', 'm5'];
      ids.forEach((id) => on(id, [{ op: 'insert', parent: '.title', html: `<i>${id}</i>` }, { op: 'script', js: `window.__log.push('+${id}'); window.__slStop[PATCH_ID] = function () { window.__log.push('-${id}'); };` }])); window.__log = [];
      await window.__kit.setShown({ m1: false, m2: false, m4: false }); const log = window.__log.join(' '); const left = Object.keys(window.__slPatches).join(); const text = document.querySelector('.title').textContent;
      on('s1', [{ op: 'style', css: '.after { color: rgb(1, 1, 1); }' }]); on('s2', [{ op: 'style', css: '.after { color: rgb(2, 2, 2); }' }]); off('s1'); on('s1', [{ op: 'style', css: '.after { color: rgb(1, 1, 1); }' }]); return { log, left, text, color: getComputedStyle(document.querySelector('.after')).color }; });
    must(r.log === '-m5 -m4 -m3 -m2 -m1 +m3 +m5' && r.left === 'm3,m5' && /here\s*m3m5$/.test(r.text) && r.color === 'rgb(2, 2, 2)', 'in one go', r); await again(); });

  await step('nxOrder: in it the page is as it was; after it, whatever happened, the changes are back in their order', async () => {
    const r = await page.evaluate((ops) => { const { on, see } = window.__t; const { run, pile } = window.__slNext.order; const start = see(); on('A', ops.A); on('B', ops.B); on('C', ops.C); const full = see(); const ids = () => pile().map((x) => x.id).join(''); const out = {};
      out.answer = run(['C', 'A', 'B', 'gone'], () => (see() === start ? 'as it was' : 'not as it was')); out.back = see() === full && ids() === 'ABC';
      out.step = run(['A', 'B', 'C'], () => { on('plan_1', ops.A); const t = document.querySelector('.title').title; window.__t.off('plan_1'); return t + (see() === start); });
      try { run(['A'], () => { throw new Error('stop'); }); } catch (e) { out.threw = e.message; } out.after = see() === full && ids() === 'ABC';
      run(['A', 'B', 'C'], () => { window.__t.off('B'); window.__t.on('A', [{ op: 'attr', target: '.title', set: { title: 'other', lang: 'it' } }]); }); out.changed = ids() + document.querySelector('.title').lang + document.querySelector('.title').title; return out; }, CHANGES);
    must(r.answer === 'as it was' && r.back && r.step === 'Atrue' && r.threw === 'stop' && r.after && r.changed === 'ACitC', 'the helper', r); await again(); });

  await step('a change that rests on another goes and comes back with it; two that hold each other stop, and it is said', async () => {
    const r = await page.evaluate(() => { const { on, off } = window.__t; const { pile } = window.__slNext.order; const out = {}; const has = (s) => !!document.querySelector(s);
      const x = [{ op: 'insert', parent: '.dock', html: '<b class="x">x</b>' }]; on('r1', x); on('r2', [{ op: 'insert', parent: '.x', html: '<i class="y">y</i>' }]); on('r3', [{ op: 'attr', target: '.y', set: { title: 'z' } }]);
      off('r1'); out.gone = !has('.x') && !has('.y') && pile().length === 2; on('r1', x); out.back = document.querySelector('.x .y')?.title === 'z'; off('r2'); out.r3 = !has('.y'); off('r3'); off('r1'); out.clean = document.querySelector('.dock').innerHTML;
      // older words in something a later change put in (typed there by hand): they stay, on top
      on('r1', [{ op: 'attr', target: '.dock', set: { title: 'old' } }]); on('r2', x); off('r1'); on('r1', [{ op: 'attr', target: '.dock', set: { title: 'old' } }, { op: 'attr', target: '.x', set: { title: 'mine' } }]); out.kept = document.querySelector('.x').title; out.quiet = !document.querySelector('#stardust-host').shadowRoot.querySelector('.toast');
      // and now the later one takes something of the older one's: neither can be under the other
      off('r1'); off('r2'); on('h1', [{ op: 'insert', parent: '.dock', html: '<b class="p">p</b>' }]); on('h2', [{ op: 'insert', parent: '.dock', html: '<b class="q">q</b>' }, { op: 'attr', target: '.p', set: { lang: 'it' } }]);
      off('h1'); on('h1', [{ op: 'insert', parent: '.dock', html: '<b class="p">p</b>' }, { op: 'attr', target: '.q', set: { lang: 'fr' } }]); out.q = document.querySelector('.q')?.lang; out.said = document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-hint')?.textContent || ''; off('h2'); off('h1'); out.end = document.querySelector('.dock').innerHTML; return out; });
    must(r.gone && r.back && r.r3 && r.clean === '<span>The dock</span>' && r.kept === 'mine' && r.quiet && r.q === 'fr' && /rest on each other/.test(r.said) && r.end === '<span>The dock</span>', 'resting', r); });

  await step('what the site draws or writes over a change stays when the change goes', async () => {
    const r = await page.evaluate(() => { const { on, off } = window.__t; const out = {}; const list = () => document.querySelector('.list').textContent;
      on('d1', [{ op: 'content', target: '.list', html: '<li>ours</li>' }]); on('d2', [{ op: 'attr', target: '.list li', set: { title: 'ours' } }]); window.__site.redraw(7); off('d1'); out.drawn = list(); off('d2'); out.still = list();
      on('d3', [{ op: 'attr', target: '.box', set: { class: 'box ours' } }]); document.querySelector('.box').classList.add('seen'); off('d3'); out.cls = document.querySelector('.box').className; document.querySelector('.box').className = 'box';
      on('d4', [{ op: 'content', target: '.after', index: 0, text: 'ours' }]); document.querySelector('.after').firstChild.nodeValue = 'the site’s'; off('d4'); out.text = document.querySelector('.after').textContent; document.querySelector('.after').firstChild.nodeValue = 'After the box.'; return out; });
    must(r.drawn === 'One (7)Two (7)' && r.still === 'One (7)Two (7)' && r.cls === 'box seen' && r.text === 'the site’s', 'the site’s own', r); });

  await step('a script\'s later work goes with it, and is not taken for another change\'s', async () => {
    const js = "var el = document.querySelector('.title'); el.dataset.now = '1'; setTimeout(function () { el.title = 'late'; el.insertAdjacentHTML('beforeend', '<s>late</s>'); window.__late = 1; }, 60); window.__slStop[PATCH_ID] = function () {};";
    await page.evaluate((code) => { window.__late = 0; window.__was = window.__t.see(); window.__t.on('l1', [{ op: 'script', js: code }]); window.__t.on('l2', [{ op: 'attr', target: '.title', set: { title: 'over' } }]); window.__t.on('l3', [{ op: 'attr', target: '.after', set: { title: 'elsewhere' } }]); }, js);
    await page.waitForFunction(() => window.__late === 1); const r = await page.evaluate(() => { const { off } = window.__t; const title = () => document.querySelector('.title').getAttribute('title'); const out = { on: title() }; off('l3'); off('l2'); out.under = title(); off('l1'); out.end = window.__t.see() === window.__was; out.elsewhere = document.querySelector('.after').hasAttribute('title'); return out; });
    must(r.on === 'late' && r.under === 'late' && r.end && !r.elsewhere, 'late', r); });

  await step('words typed on words another change wrote: both come off, in any order, and no empty class is left', async () => {
    const x = await fresh(); const p = x.page; const start = await p.evaluate(() => window.__t.see()); await p.evaluate(() => window.__t.on('w1', [{ op: 'content', target: '.after', index: 0, text: 'Written.' }]));
    await p.evaluate(() => window.__slTextEdit(document.querySelector('.after'), 'Typed <b>here</b>')); await p.waitForFunction(() => Object.keys(window.__slPatches).length === 2, null, { timeout: T(5) });
    const r = await p.evaluate(() => { const after = document.querySelector('.after'); const pt = Object.keys(window.__slPatches).find((k) => k !== 'w1'); const out = { typed: after.innerHTML }; window.__t.off('w1'); out.alone = after.innerHTML; window.__t.on('w1', [{ op: 'content', target: '.after', index: 0, text: 'Written.' }]); out.again = after.innerHTML; window.__t.off(pt); out.written = after.outerHTML; window.__t.off('w1'); out.end = window.__t.see(); return out; });
    must(r.typed === 'Typed <b>here</b>' && r.alone === r.typed && r.again === r.typed && r.written === '<p class="after">Written.</p>' && r.end === start, 'typed', { ...r, end: r.end === start });
    // a text with no class has none after; and words being typed are kept when a change moves what is around them
    const bare = await p.evaluate(() => { const el = document.querySelector('header p'); window.__slTextEdit(el, el.innerHTML); return el.outerHTML; }); must(bare === '<p>Order</p>', 'an empty class', bare);
    if (!(await x.$('.nx-bar [data-n=point].on').count())) await x.$('.nx-bar [data-n=point]').click(); await p.locator('.after').dblclick(); await p.waitForFunction(() => document.querySelector('.after').isContentEditable); await p.keyboard.type('Half a sent');
    await p.evaluate(() => window.__t.on('w2', [{ op: 'wrap', target: '.after', html: '<div class="around"></div>' }])); await p.waitForFunction(() => document.querySelector('.around .after')?.textContent === 'Half a sent', null, { timeout: T(5) }); });

  await step('a slider of an older change moves nothing but its own style, and is under the later ones', async () => { const x = await fresh();
    const r = await x.page.evaluate(() => { const base = [{ op: 'style', css: '.title { font-size: 30px; }' }, { op: 'insert', parent: '.title', html: '<i class="mk">m</i>' }]; const tn = (value) => [{ label: 'Size', selector: '.title', property: 'font-size', unit: 'px', min: 10, max: 90, step: 1, from: 30, value }];
      const first = window.__slTuneCheck(base, tn(40), true); window.__t.on('later', [{ op: 'attr', target: '.mk', set: { title: 'on it' } }]); const mk = document.querySelector('.mk'); window.__slTuneDrop(first.id); const again = window.__slTuneCheck(base, tn(50), true);
      // a step that has to write its rule again (the page's own is stronger): the change's own nodes are put in once, not at each writing
      window.__slTuneDrop(again.id); window.__t.off('later'); document.querySelector('.title').style.fontSize = '20px'; let put = 0; const mo = new MutationObserver((l) => { put += l.filter((m) => [...m.addedNodes].some((n) => n.className === 'mk')).length; }); mo.observe(document.querySelector('main'), { subtree: true, childList: true });
      const strong = window.__slTuneCheck(base, tn(60), true); put += mo.takeRecords().filter((m) => [...m.addedNodes].some((n) => n.className === 'mk')).length; mo.disconnect(); again.got.push(strong.got[0], put);
      return { got: [first.got[0].got, again.got[0].got, again.got[1].got, again.got[2]], n: document.querySelectorAll('.mk').length, title: document.querySelector('.mk')?.title, size: getComputedStyle(document.querySelector('.title')).fontSize, mk: !!mk }; });
    must(r.got.join() === '40,50,60,1' && r.n === 1 && r.size === '60px', 'tuned', r); });

  await step('three requests in two comments: after a reload the page is in the order they were made, and so are a version and its plan', async () => { const x = await fresh(); const { page: p, api } = x;
    const space = await p.evaluate(() => localStorage.getItem('sl:space')); const post = async (route, body) => (await fetch(`${api}/api/${route}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ url: `${api}/order`, space, ...body }) })).text();
    const one = JSON.parse(await post('threads', { selector: '.title', label: 'Title', text: 'The title' })).thread; const two = JSON.parse(await post('threads', { selector: '.title', label: 'Title', text: 'The title again' })).thread;
    const ask = async (t, c) => { const said = await post('reply', { threadId: t.id, text: `put on change ${c}`, target: { html: '<h2>', css: {} } }); must(/"type":"result"/.test(said), `change ${c}`, said.slice(-300)); }; await ask(one, 'A'); await ask(two, 'B'); await ask(one, 'C');
    const ids = JSON.parse(await (await fetch(`${api}/api/threads?url=${encodeURIComponent(`${api}/order`)}&space=${space}`)).text()).threads; const at = Object.fromEntries(ids.flatMap((t) => t.entries).filter((e) => e.proposal).map((e) => [e.proposal.note.match(/Change ([ABC])/)[1], e.proposal.id]));
    await x.visit('/order'); await p.evaluate(tools); await p.waitForFunction(() => Object.keys(window.__slPatches).length === 3, null, { timeout: T(10) });
    const want = (list) => now.page.evaluate(([l, ops, names]) => { window.__t.reset(); l.forEach((c) => window.__t.on(names[c], ops[c])); const s = window.__t.see(); window.__t.reset(); return s; }, [list, CHANGES, at]);
    const seen = () => p.evaluate(() => window.__t.see()); must(await seen() === await want(['A', 'B', 'C']), 'the reload', (await seen()).slice(0, 500));
    for (const [map, list] of [[{ A: false }, ['B', 'C']], [{ A: true, B: false }, ['A', 'C']], [{ C: false, A: false, B: true }, ['B']], [{ C: true, B: false, A: true }, ['A', 'C']], [{ B: true }, ['A', 'B', 'C']]]) {
      await p.evaluate((m) => window.__kit.setShown(m), Object.fromEntries(Object.entries(map).map(([c, on]) => [at[c], on]))); must(await seen() === await want(list), `after ${JSON.stringify(map)}`); }
    const order = await p.evaluate(([a, b, c]) => { const css = (n) => [{ op: 'style', css: `.title { opacity: .${n}; }` }]; return { sorted: window.__slNext.order.sorted([c, b, a]).join() === [a, b, c].join(), plan: JSON.stringify(window.__slSitePlan({ patches: [{ id: c, ops: css(3), reach: { level: 'style' } }, { id: a, ops: css(1), reach: { level: 'style' } }, { id: b, ops: css(2), reach: { level: 'style' } }] })).match(/opacity: 0\.\d/g) }; }, [at.A, at.B, at.C]);
    must(order.sorted && order.plan?.join() === 'opacity: 0.1,opacity: 0.2,opacity: 0.3', 'the plan', order);
    // the page is loaded again with one of them off
    await p.evaluate((m) => window.__kit.setShown(m), { [at.A]: false }); await x.visit('/order'); await p.evaluate(tools); await p.waitForFunction(() => Object.keys(window.__slPatches).length === 2, null, { timeout: T(10) }); must(await seen() === await want(['B', 'C']), 'loaded again with one off'); });

  await step('a placed change waits for what it needs under the switch too; a script with no way to stop is said', async () => { const x = await fresh();
    await x.page.evaluate(() => { window.__stardustLive.applyPatch({ id: 'wait', ops: [{ op: 'attr', target: '.comes', set: { title: 'here' } }] }); window.__t.on('noisy', [{ op: 'script', js: 'window.__noisy = 1;' }]); });
    must(await x.page.evaluate(() => !window.__slPatches.wait), 'it waits'); await x.page.evaluate(() => document.querySelector('.dock').insertAdjacentHTML('beforeend', '<b class="comes">c</b>')); await x.page.waitForFunction(() => document.querySelector('.comes').title === 'here');
    await x.page.evaluate(() => window.__kit.setShown({ noisy: false })); await x.$('.nx-hint').waitFor({ timeout: T(5) }); must(/cannot be stopped/.test(await x.$('.nx-hint').textContent()), 'what is said'); });

  await step('what the site does while a script or a click has just run is the site\'s: it stays when that change is lifted, and when it goes', async () => { const x = await fresh(); const p = x.page;
    await p.evaluate(() => { const { on } = window.__t; const insert = [{ op: 'insert', parent: '.dock', html: '<b class="old">old</b>' }]; window.__ops = { insert }; on('o1', insert); on('o2', [{ op: 'script', js: 'window.__quiet = (window.__quiet || 0) + 1; var f = document.querySelector("footer p"); f.style.opacity = ".5"; f.title = f.lang = "ours"; f.firstChild.nodeValue = "ours"; window.__slStop[PATCH_ID] = function () {};' }]); on('o3', [{ op: 'click', target: '.tab.second' }]); });
    // (the site, on its own)
    await p.evaluate(() => { document.querySelector('.list').insertAdjacentHTML('beforeend', '<li class="feed">Three</li>'); document.querySelector('.list li').firstChild.nodeValue = 'Price 10'; document.querySelector('.list li:nth-child(2)').remove(); document.querySelector('.four').classList.add('decorated'); const f = document.querySelector('footer p'); f.style.color = 'red'; f.title = f.firstChild.nodeValue = 'theirs'; document.querySelector('.after').replaceChildren('Drawn by the site'); });
    const site = () => p.evaluate(() => [document.querySelector('.four').outerHTML.replace(/\n/g, ''), document.querySelector('.after').textContent, document.querySelector('.panel.active').textContent, window.__quiet].join(' | '));
    const want = '<div class="four decorated"><ul class="list"><li>Price 10</li><li class="feed">Three</li></ul></div> | Drawn by the site | '; const seen = [await site()];
    await p.evaluate(() => { window.__t.off('o1'); window.__t.on('o1', window.__ops.insert); }); seen.push(await site()); await p.evaluate(() => window.__t.off('o2')); seen.push(await site()); await p.evaluate(() => window.__t.off('o3')); seen.push(await site());
    const foot = await p.evaluate(() => document.querySelector('footer p').outerHTML); must(foot === '<p title="theirs" style="color: red;">theirs</p>', 'what both wrote', foot);
    must(seen.slice(0, 3).every((s) => s === `${want}Second panel | 1`) && seen[3] === `${want}First panel | 1`, 'the site’s own', seen); });

  await step('a script\'s later work is known by what it set itself: timers, frames, observers; one that goes on after its change went leaves nothing', async () => { const x = await fresh(); const p = x.page;
    const js = "var el = document.querySelector('.title'); var n = function (w) { var s = document.createElement('s'); s.className = 'late ' + w; el.append(s); window.__did.push(w); }; new IntersectionObserver(function (l, o) { o.disconnect(); n('seen'); }).observe(el); requestAnimationFrame(function () { n('frame'); setTimeout(function () { n('nested'); }, 20); }); var o = new MutationObserver(function () { o.disconnect(); n('heard'); }); o.observe(document.querySelector('.dock'), { attributes: true }); document.querySelector('.dock').setAttribute('data-touched', '1'); setTimeout(function () { n('after'); }, 400);";
    await p.evaluate((code) => { window.__did = []; window.__was = window.__t.see(); window.__own = setTimeout; window.__t.on('k1', [{ op: 'script', js: code }]); window.__same = window.__own === setTimeout; }, js);
    await p.waitForFunction(() => window.__did.length === 4); const on = await p.evaluate(() => document.querySelectorAll('.late').length); await p.evaluate(() => { window.__t.off('k1'); window.__gone = window.__t.see() === window.__was; }); await p.waitForFunction(() => window.__did.length === 5);
    const r = await p.evaluate(() => ({ same: window.__same, gone: window.__gone, end: window.__t.see() === window.__was })); must(on === 4 && r.same && r.gone && r.end, 'its later work', { on, ...r }); });

  await step('a load with a change that waits and a site that decorates late: the site\'s work stays, and each script runs once', async () => { const x = await h.open({}); const { page: p, api } = x; await x.visit('/late');
    const space = await p.evaluate(() => localStorage.getItem('sl:space')); const post = async (route, body) => (await fetch(`${api}/api/${route}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ url: `${api}/late`, space, ...body }) })).text();
    const [one, two] = [JSON.parse(await post('threads', { selector: '.title', label: 'Title', text: 'The title' })).thread, JSON.parse(await post('threads', { selector: '.title', label: 'Title', text: 'The title again' })).thread];
    // (made in turn in two comments: read comment by comment, an older change comes after a newer script)
    for (const [i, t] of [one, two, one, two].entries()) { const said = await post('reply', { threadId: t.id, text: 'put on late change', target: { html: '<h2>', css: {} } }); must(/"type":"result"/.test(said), `change ${i}`, said.slice(-300)); }
    await x.visit('/late'); await p.waitForFunction(() => document.querySelector('.mine') && Object.keys(window.__slPatches).length === 4, null, { timeout: T(10) }); await p.waitForTimeout(100);
    const r = await p.evaluate(() => { document.dispatchEvent(new Event('ping')); return { runs: window.__runs.join(), heard: window.__heard.join(), block: document.querySelector('.block').outerHTML, part: document.querySelector('.part').textContent, on: document.querySelector('.title').textContent }; });
    must(r.runs === 'q,s' && r.heard === 'q,s' && r.block === '<div class="block done"><p>One</p><p>Two</p></div>' && r.part === 'Drawnours' && r.on === '1 A title2 q s', 'the load', r);
    // two put back by one press, both under the scripts: each runs once
    const ids = (await (await fetch(`${api}/api/threads?url=${encodeURIComponent(`${api}/late`)}&space=${space}`)).json()).threads.flatMap((t) => t.entries).filter((e) => e.proposal).sort((a, b) => Date.parse(a.at) - Date.parse(b.at)).map((e) => e.proposal.id);
    const pressed = await p.evaluate(async ([a, b]) => { window.Stardust.use({ name: 'late-kit', setup: (kit) => { window.__kit = kit; return {}; } }); const title = () => document.querySelector('.title').textContent; const out = []; for (const on of [false, true]) { window.__runs = []; await window.__kit.setShown({ [b]: on, [a]: on }); out.push(window.__runs.join(), title()); } return out; }, ids);
    must(pressed.join('|') === 'q,s|A title q s|q,s|1 A title2 q s', 'one press', pressed);
    // a change that waited, and would come under a script that has run: the script is not run again
    const w = await p.evaluate(async () => { const { applyPatch } = window.__stardustLive; const js = "window.__runs.push('w'); var el = document.querySelector('.two'); if (el) el.title = 'w'; window.__slStop[PATCH_ID] = function () {};"; window.__runs = [];
      applyPatch({ id: 'w1', ops: [{ op: 'attr', target: '.comes', set: { lang: 'it' } }, { op: 'attr', target: '.two', set: { title: 'first' } }] }); window.__slNext.order.sorted(['w1', 'w2', 'w3']); applyPatch({ id: 'w2', ops: [{ op: 'script', js }] }, true);
      document.querySelector('.part').insertAdjacentHTML('beforeend', '<b class="comes">c</b>'); await new Promise((res) => { setTimeout(res, 50); }); return { runs: window.__runs.join(), lang: document.querySelector('.comes').lang }; }); must(w.runs === 'w' && w.lang === 'it', 'it waited', w);
    // a change of the site's from another page, with a script, made after this page's: it is not on before them, to run again under each
    await p.route('**/api/site/changes*', (q) => q.fulfill({ contentType: 'application/json', body: JSON.stringify({ changes: [{ proposalId: 'p_site', at: new Date().toISOString(), shown: true, ops: [{ op: 'script', js: "window.__runs.push('site'); var el = document.querySelector('.title'); el.append(' site'); window.__slStop[PATCH_ID] = function () {};" }] }] }) }));
    await x.visit('/late'); await p.waitForFunction(() => document.querySelector('.mine') && Object.keys(window.__slPatches).length === 5, null, { timeout: T(10) }); const site = await p.evaluate(() => [window.__runs.join(), document.querySelector('.title').textContent]); must(site.join('|') === 'q,s,site|1 A title2 q s site', 'a change of the site', site); });

  await step('one switch runs a script once and clicks a control once, also for a change that meets others on its way', async () => { const x = await fresh();
    const r = await x.page.evaluate(() => { const { on, off } = window.__t; window.__log = []; const say = (id, sel) => ({ op: 'script', js: `window.__log.push('+${id}'); var el = document.querySelector('${sel}'); if (el) el.append(document.createElement('s')); window.__slStop[PATCH_ID] = function () { window.__log.push('-${id}'); };` });
      const out = {}; const done = (k) => { out[k] = window.__log.join(' '); window.__log = []; }; document.querySelector('.tab.second').addEventListener('click', () => window.__log.push('click'));
      const a = [{ op: 'insert', parent: '.title', position: 'beforebegin', html: '<p class="na">a</p>' }, say('a', '.box')]; on('a', a); on('b', [{ op: 'insert', parent: '.title', html: '<i>b</i>' }]); on('c', [{ op: 'click', target: '.tab.second' }, { op: 'attr', target: '.na', set: { title: 'c' } }]); on('d', [{ op: 'attr', target: '.box', set: { title: 'd' } }, { op: 'insert', parent: '.box', html: '<i>d</i>' }, say('d', '.na')]); done('first');
      off('a'); done('off'); on('a', a); done('on'); for (const id of ['d', 'c', 'b', 'a']) off(id); window.__log = [];
      const p = [say('p', '.box'), { op: 'attr', target: '.box', set: { title: 'p' } }]; on('p', p); on('q', [{ op: 'attr', target: '.box', set: { title: 'q' } }]); off('p'); on('p', p); done('attr'); out.title = document.querySelector('.box').title;
      // a control that does nothing when it is on already, clicked by two changes: the first off, it is on by the other
      document.querySelector('.dock').insertAdjacentHTML('beforeend', '<div><button class="k active">1</button><button class="k two">2</button></div>'); const ks = [...document.querySelectorAll('.k')]; ks.forEach((k) => { k.onclick = () => { if (!k.classList.contains('active')) ks.forEach((o) => { o.className = o === k ? 'k active two' : 'k'; }); }; }); const two = [{ op: 'click', target: '.k:last-child' }]; on('k1', two); on('k2', two); off('k1'); out.k = ks[1].className; return out; });
    must(r.first === '+a click +d' && r.off === '-d -a click +d' && r.on === '-d +a click +d' && r.attr === '+p -p +p' && r.title === 'q' && r.k === 'k active two', 'one run each', r); });

  await step('a change of styles only disturbs no other, whatever the others still miss', async () => { const x = await fresh();
    const r = await x.page.evaluate(() => { const { on, off } = window.__t; window.__runs = 0; const css = [{ op: 'style', css: '.title { opacity: .5; }' }]; on('s1', css); on('s2', [{ op: 'insert', parent: '.dock', html: '<b class="far">far</b>' }, { op: 'attr', target: '.not-here', set: { title: 'x' } }, { op: 'script', js: 'window.__runs += 1; window.__slStop[PATCH_ID] = function () {};' }]);
      const far = document.querySelector('.far'); let moved = 0; const mo = new MutationObserver((l) => { moved += l.length; }); mo.observe(document.querySelector('main'), { subtree: true, childList: true, attributes: true }); off('s1'); on('s1', css); window.__slNext.order.run(['s1'], () => {}); moved += mo.takeRecords().length; mo.disconnect(); return { same: far === document.querySelector('.far'), runs: window.__runs, moved }; });
    must(r.same && r.runs === 1 && !r.moved, 'disturbed', r); });

  await step('the focus, the words being typed in a field, a selection and an inner scroll stay when a neighbour is switched', async () => { const x = await fresh(); const p = x.page;
    const r = await p.evaluate(() => { const { on, off } = window.__t; document.querySelector('.four').insertAdjacentHTML('beforeend', '<input class="field" value="some words"><div class="roll" style="height:40px;overflow:auto;scroll-behavior:smooth"><p style="height:400px">Long</p></div>');
      const wrap = [{ op: 'wrap', target: '.four', html: '<div class="around"></div>' }]; on('f1', [{ op: 'insert', parent: '.three', position: 'afterend', html: '<div class="new">new</div>' }]); on('f2', wrap); const field = document.querySelector('.field'); const roll = document.querySelector('.roll'); const out = {};
      const see = () => [document.activeElement === field, field.selectionStart, field.selectionEnd, roll.scrollTop].join(); roll.scrollTo({ top: 120, behavior: 'instant' }); field.focus(); field.setSelectionRange(2, 6); const y = scrollY; out.was = see(); off('f1'); out.off = see(); out.page = scrollY === y;
      on('f1', [{ op: 'insert', parent: '.three', position: 'afterend', html: '<div class="new">new</div>' }]); out.on = see(); field.blur(); const words = document.querySelector('.list li').firstChild; getSelection().setBaseAndExtent(words, 0, words, 3); off('f1'); out.sel = getSelection().toString(); return out; });
    must(r.was === 'true,2,6,120' && r.off === r.was && r.on === r.was && r.page && r.sel === 'One', 'kept', r); });

  await step('an attribute with a framework\'s name goes and comes back; what fails in one part of a change leaves none of the rest', async () => { const x = await fresh();
    const r = await x.page.evaluate(async () => { const { on, off, see } = window.__t; const names = ['xml:lang', 'x-on:click', ':class', '@click', 'data-a.b']; const box = document.querySelector('.box'); const t = document.createElement('template'); t.innerHTML = `<div ${names.map((n) => `${n}="was"`).join(' ')}></div>`; for (const a of [...t.content.firstChild.attributes]) box.setAttributeNode(a.cloneNode());
      box.insertAdjacentHTML('beforeend', '<svg class="s" viewBox="0 0 1 1"><use xlink:href="#a"></use></svg>'); const start = see(); const back = box.outerHTML; const out = {}; on('n1', [{ op: 'attr', target: '.box', set: { title: 'x' }, remove: names }, { op: 'attr', target: '.s use', remove: ['xlink:href'] }]); out.taken = !names.some((n) => box.hasAttribute(n)); off('n1'); out.back = see() === start; out.left = Object.keys(window.__slPatches).length; if (!out.back) out.html = [back, box.outerHTML].map((y) => y.slice(0, 200)).concat(box.outerHTML.slice(-160));
      on('n2', [{ op: 'attr', target: '.dock', set: { title: 'n2' } }, { op: 'script', js: "window.__slStop[PATCH_ID] = function () { throw new Error('no'); };" }]); off('n2'); out.threw = !document.querySelector('.dock').title && !window.__slPatches.n2; return out; });
    must(r.taken && r.back && !r.left && r.threw, 'names', r); });

  await step('today\'s interface: what fails is written down, not asserted', async () => { const x = await open(h, { __SL_UI: '' });
    const list = [['alone', single], ['two, one put back under', pairs(['-A', '+A', '-B', '-A'])]]; const said = [];
    for (const [name, cases] of list) { let bad = 0; for (const c of cases) { bad += (await differ(x, now, [c], false)).length ? 1 : 0; await x.page.evaluate(() => window.__t.reset()); } said.push(`${name}: ${bad} of ${cases.length}`); }
    console.log(`  today's fault (the switch off), page not as it should be: ${said.join(' · ')}`); });
};
