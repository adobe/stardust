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
// Step 4, task A1: a change taken off leaves the page as it was. The patches' own checks, written before anything rests on them (the
// one line of undo, the card's Undo). No product code: each check drives what the overlay has today (applyPatch and removePatch on
// window.__stardustLive, the tuners' test hooks, words typed in place, a picture dropped, the Show switch through setShown, ⌘Z, the
// versions menu) and reads the page: the markup of its header, main and footer, the computed style of every element in them, the
// sheets adopted by the document, the pictures' current sources. "As it was" is all of that, equal.
//
// The page is the demo page at http://localhost:<port>/demo: the same page as the other steps' /demo, but another host, so the server
// keeps it as a page of its own and the comments the steps before left on /demo are not on it. Before the overlay comes, the page is
// given a picture with two sources and one element with an inline !important style (what a tuner cannot beat).
export default async function patchChecks({ page, browser, $, step, tags, open, before, ask, API, API_OFF, T }) {
  const HERE = API.replace('127.0.0.1', 'localhost');
  const ADDRESS = `${HERE}/demo`;

  // ---- in the page: a snapshot of what a change may touch, and the differences between two ----
  const INSTALL = () => {
    const roots = () => [...document.querySelectorAll('body > header, body > main, body > footer')];
    const pathOf = (el) => {
      const p = [];
      for (let n = el; n && n !== document.body; n = n.parentElement) p.unshift(`${n.localName}:${[...n.parentElement.children].indexOf(n) + 1}`);
      return p.join('>');
    };
    const snap = () => {
      const els = roots().flatMap((r) => [r, ...r.querySelectorAll('*')]);
      return {
        html: roots().map((r) => r.outerHTML).join('\n'),
        styles: els.map((el) => {
          const cs = getComputedStyle(el);
          const o = {};
          for (let i = 0; i < cs.length; i += 1) o[cs[i]] = cs.getPropertyValue(cs[i]);
          return [pathOf(el), o];
        }),
        sheets: document.adoptedStyleSheets.length,
        marked: document.querySelectorAll('[data-sl-patch]').length,
        pics: [...document.querySelectorAll('img')].map((i) => i.currentSrc),
      };
    };
    const cut = (s, i) => JSON.stringify(String(s).slice(Math.max(0, i - 30), i + 50));
    const short = (s) => (String(s).length > 60 ? `${String(s).slice(0, 57)}…` : String(s));
    const diff = (a, b) => {
      const out = [];
      if (a.html !== b.html) {
        let i = 0;
        while (i < a.html.length && a.html[i] === b.html[i]) i += 1;
        out.push(`markup: ${cut(a.html, i)} became ${cut(b.html, i)}`);
      }
      if (a.sheets !== b.sheets) out.push(`adopted sheets: ${a.sheets} became ${b.sheets}`);
      if (a.marked !== b.marked) out.push(`elements marked data-sl-patch: ${a.marked} became ${b.marked}`);
      if (a.pics.join('\n') !== b.pics.join('\n')) out.push(`pictures' current sources: ${a.pics.map(short).join(', ')} became ${b.pics.map(short).join(', ')}`);
      if (a.styles.length !== b.styles.length) out.push(`elements: ${a.styles.length} became ${b.styles.length}`);
      let n = 0;
      for (let i = 0; i < Math.min(a.styles.length, b.styles.length) && n < 4; i += 1) {
        const [pa, sa] = a.styles[i];
        const [pb, sb] = b.styles[i];
        if (pa !== pb) {
          out.push(`element ${i}: ${pa} became ${pb}`);
          n += 1;
          continue;
        }
        const keys = Object.keys(sa).filter((k) => sa[k] !== sb[k]);
        if (!keys.length) continue;
        out.push(`${pa} computed ${keys.slice(0, 3).map((k) => `${k} ${short(sa[k])} → ${short(sb[k])}`).join(', ')}${keys.length > 3 ? ` (+${keys.length - 3})` : ''}`);
        n += 1;
      }
      return out;
    };
    window.__pc = {
      snaps: {},
      snap: (name) => {
        window.__pc.snaps[name] = snap();
        return true;
      },
      diff: (a, b) => diff(window.__pc.snaps[a], b ? window.__pc.snaps[b] : snap()),
    };
  };
  // the page as the steps find it: a picture with two sources (the first one is the one shown), and the footer with an inline
  // letter-spacing marked !important. Both before the overlay comes, so a change waiting for them finds them at once
  const SVG = (fill) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="120" height="80"><rect width="120" height="80" fill="${fill}"/></svg>`)}`;
  const PIC = { a: SVG('rgb(200,60,60)'), b: SVG('rgb(60,200,60)'), c: SVG('rgb(60,60,200)'), d: SVG('rgb(230,200,40)') };
  const SETUP = (pic) => {
    const p = document.createElement('picture');
    p.innerHTML = `<source media="(min-width: 1px)" srcset="${pic.a}"><source srcset="${pic.b}"><img src="${pic.c}" alt="A picture for the checks" style="display: block; width: 120px; height: 80px">`;
    document.querySelector('.hero .card').appendChild(p);
    document.querySelector('footer').setAttribute('style', 'letter-spacing: 1px !important');
    document.querySelector('.features article').setAttribute('data-pc', 'a1');
  };

  const snap = (name) => page.evaluate((n) => window.__pc.snap(n), name);
  const diff = (a, b = null) => page.evaluate(([x, y]) => window.__pc.diff(x, y), [a, b]);
  // the page now equals a snapshot: at once (applyPatch and removePatch are synchronous), or within a while (a picture loads, a
  // request answers)
  const same = async (name, what) => {
    const d = await diff(name);
    if (d.length) throw new Error(`${what}: ${d.join(' | ')}`);
  };
  // (with a list, a difference is added to it and the step goes on: the step says every difference at its end)
  const becomes = async (name, what, ms = T(10), found = null) => {
    const t0 = Date.now();
    let d = await diff(name);
    while (d.length && Date.now() - t0 < ms) {
      await page.waitForTimeout(150);
      d = await diff(name);
    }
    if (d.length && found) found.push(`${what}: ${d.join(' | ')}`);
    else if (d.length) throw new Error(`${what}: ${d.join(' | ')}`);
  };
  const said = (found) => {
    if (found.length) throw new Error(found.join(' || '));
  };
  // the page differs from a snapshot (a check that the change did something, or the checks after it would prove nothing)
  const changed = async (name, what) => {
    const d = await diff(name);
    if (!d.length) throw new Error(`${what}: the page did not change`);
    return d;
  };
  const apply = (patch) => page.evaluate((p) => window.__stardustLive.applyPatch(p), patch);
  const remove = (id) => page.evaluate((x) => window.__stardustLive.removePatch(x), id);
  const rand = () => Math.random().toString(36).slice(2, 8);

  // every change of this page that is on is applied, and the page holds still for a moment
  const settle = async () => {
    await page.waitForFunction(() => {
      const L = window.__stardustLive;
      if (!L?.ready) return false;
      const all = L.state.threads.flatMap((t) => t.entries.map((e) => e.proposal).filter(Boolean));
      return all.filter((pr) => pr.shown ?? !pr.discarded).every((pr) => window.__slPatches[pr.id]);
    }, null, { timeout: T(15) });
    await snap('settle');
    for (let i = 0; i < 20; i += 1) {
      await page.waitForTimeout(250);
      if (!(await diff('settle')).length) return;
      await snap('settle');
    }
    throw new Error('the page did not hold still after the overlay came');
  };
  // the demo page on its own host, set up, its snapshot "orig" taken before the overlay comes; then the overlay, an add-on that hands
  // this file the kit (setShown, the versions), the open card closed, and the page settled
  const load = async () => {
    await page.goto(ADDRESS);
    await page.evaluate(SETUP, PIC);
    await page.evaluate(INSTALL);
    await snap('orig');
    await tags(page, API);
    await page.evaluate(() => window.Stardust.use({ name: 'smoke-patch-checks', setup: (kit) => { window.__pcKit = kit; return {}; } }));
    await page.waitForFunction(() => !!window.__pcKit, null, { timeout: T(5) });
    await $('.nx-bar').waitFor({ timeout: T(15) });
    for (let i = 0; i < 3 && (await ask()).at !== 'bar'; i += 1) {
      await page.keyboard.press('Escape');
      await page.waitForTimeout(300);
    }
    await page.mouse.move(720, 40);
    await settle();
  };
  // the comment open now, its latest set of sliders and the change they edit
  const tuned = () => page.evaluate(() => window.__slTuners());
  const setShown = (map) => page.evaluate((m) => window.__pcKit.setShown(m), map);
  // the server holds the change with its ops (a change is switched on or off on the server by its id: it must be stored first). Asked
  // through the kit, so that the question carries what the overlay's own does (the page's address, the space)
  const stored = async (id, what) => {
    const t0 = Date.now();
    let b = {};
    while (Date.now() - t0 < T(10)) {
      b = await page.evaluate(() => window.__pcKit.api('identify', {})).catch(() => ({}));
      const pr = (b.threads || []).flatMap((t) => t.entries.map((e) => e.proposal).filter(Boolean)).find((p) => p.id === id);
      if (pr?.ops?.length) return pr;
      await page.waitForTimeout(250);
    }
    const held = (b.threads || []).map((t) => `${t.id}: ${t.entries.map((e) => `${e.author}${e.proposal ? `/${e.proposal.id}(${e.proposal.ops?.length ?? '-'} ops)` : ''}${e.tuners ? `/${e.tuners.length} tuners` : ''}`).join(' ')}`);
    throw new Error(`${what}: the server does not hold the change ${id} (page ${b.page?.id}; ${held.join(' | ') || 'no comment'})`);
  };
  // the steps of this file go on after one fails (each loads the page again); the one that failed has said so itself
  const run = async (label, fn) => {
    await step(label, fn).catch(() => {});
  };

  // ---- 1. each kind of op ----
  const KINDS = [
    ['a style (an adopted sheet)', [{ op: 'style', css: ':root { --accent: rgb(160, 40, 90); } .hero h1 { font-weight: 700; letter-spacing: 2px; } .features { gap: 60px; }' }]],
    ['attributes set and removed, on one element and on several', [
      { op: 'attr', target: '.hero .button', set: { style: 'padding: 30px', 'data-pc-x': '1', href: '#elsewhere' } },
      { op: 'attr', target: 'header nav a', set: { title: 'A link' }, remove: ['href'] },
      { op: 'attr', target: '#features', remove: ['id'] },
    ]],
    ['the words of a text node', [{ op: 'content', target: '.hero h1', index: 0, text: 'Other words entirely' }]],
    ['a text node made styled spans', [{ op: 'content', target: '.hero p', index: 0, html: '<em>Fieldnote</em> keeps <strong>notes</strong> in place.' }]],
    ["an element's markup", [{ op: 'content', target: '.hero .card .tag', html: '<b>Newer</b> still' }]],
    ['inserts at the four places', [
      { op: 'insert', parent: '.hero h1', position: 'beforebegin', html: '<p class="pc-in">Before the heading</p>' },
      { op: 'insert', parent: '.hero h1', position: 'afterend', html: '<p class="pc-in">After the heading</p><p class="pc-in">And another</p>' },
      { op: 'insert', parent: '.features', position: 'afterbegin', html: '<article><h2>First</h2></article>' },
      { op: 'insert', parent: '.features', html: '<article><h2>Last</h2></article>' },
    ]],
    ['moves, of one element and of three at once', [
      { op: 'move', target: '.features article', parent: '.pricing', position: 'afterbegin' },
      { op: 'move', target: '.hero .button', parent: 'header', position: 'beforeend' },
    ]],
    ['a wrap of three elements', [{ op: 'wrap', target: '.features article', html: '<div class="pc-wrap" style="display: grid; gap: 4px; border: 3px solid red"><div class="pc-in"></div></div>', into: '.pc-in' }]],
  ];
  await run('each kind of op, taken off, leaves the page as it was; a change applied twice is applied once', async () => {
    await load();
    for (const [kind, ops] of KINDS) {
      const id = `pc_${rand()}`;
      await snap('s0');
      await apply({ id, ops });
      await changed('s0', `${kind}, applied`);
      await snap('s1');
      // applied again under the same id: nothing more on the page
      await apply({ id, ops });
      await same('s1', `${kind}, applied twice`);
      await remove(id);
      await same('s0', `${kind}, taken off`);
      // on and off once more: the same page each time
      await apply({ id, ops });
      await same('s1', `${kind}, applied again after it was taken off`);
      await remove(id);
      await same('s0', `${kind}, taken off again`);
    }
  });

  // ---- 2. two changes on different parts, taken off out of order ----
  const A = [
    { op: 'style', css: '.hero h1 { color: rgb(150, 30, 30); }' },
    { op: 'attr', target: '.hero .button', set: { 'data-pc-a': '1', style: 'outline: 4px solid red' } },
    { op: 'content', target: '.hero .card .tag', html: 'A' },
    { op: 'insert', parent: '.features', position: 'afterbegin', html: '<article><h2>A</h2></article>' },
  ];
  const B = [
    { op: 'style', css: '.pricing h2 { font-size: 50px; }' },
    { op: 'attr', target: 'header nav a', remove: ['href'] },
    { op: 'content', target: '.pricing h2', index: 0, text: 'B' },
    { op: 'wrap', target: '.plans .plan', html: '<div class="pc-b" style="display: flex"></div>' },
  ];
  await run('two changes on different parts, taken off out of order, leave the page as it was', async () => {
    await load();
    const a = `pc_a${rand()}`;
    const b = `pc_b${rand()}`;
    await snap('s0');
    // each alone, as a reference (and seen to come on: a change that waits for its element would prove nothing)
    await apply({ id: a, ops: A });
    await changed('s0', 'A alone, applied');
    await snap('a');
    await remove(a);
    await same('s0', 'A alone, taken off');
    await apply({ id: b, ops: B });
    await changed('s0', 'B alone, applied');
    await snap('b');
    await remove(b);
    await same('s0', 'B alone, taken off');
    // A, then B; A taken off first: the page is B's alone; then B taken off: the page as it was
    await apply({ id: a, ops: A });
    await changed('s0', 'A applied, before B');
    await apply({ id: b, ops: B });
    await changed('a', 'B applied, after A');
    await remove(a);
    await same('b', 'A then B on, A taken off (the page should be B alone)');
    await remove(b);
    await same('s0', 'A then B on, taken off A first, then B');
    // and in the order they came: B taken off first leaves A alone
    await apply({ id: a, ops: A });
    await changed('s0', 'A applied again, before B');
    await apply({ id: b, ops: B });
    await changed('a', 'B applied again, after A');
    await remove(b);
    await same('a', 'A then B on, B taken off (the page should be A alone)');
    await remove(a);
    await same('s0', 'A then B on, taken off B first, then A');
  });

  // ---- 3. a tuned change (the tuners' own build: rules rewritten, a rule of its own, then !important, then off) ----
  await run('a tuned change, a tuner that does not take and a picture with its sources, taken off, leave the page as it was', async () => {
    await load();
    const base = [{ op: 'style', css: '.hero h1 { font-weight: 600; font-size: 58px; }' }];
    const tuners = () => [
      { label: 'Size', selector: '.hero h1', property: 'font-size', unit: 'px', min: 24, max: 96, step: 1, value: 64, from: 58 },
      { label: 'Weight', selector: '.hero h1', property: 'font-weight', unit: '', min: 100, max: 900, step: 100, value: 800, from: 600 },
      // the footer's inline !important wins over any rule: the build tries a rule of its own, then !important, and marks it off
      { label: 'Tracking', selector: 'footer', property: 'letter-spacing', unit: 'px', min: 0, max: 10, step: 0.5, value: 4, from: 1 },
    ];
    await snap('s0');
    const r = await page.evaluate(([b, t]) => window.__slTuneCheck(b, t, false), [base, tuners()]);
    if (r.got?.[0]?.got !== 64 || r.got?.[1]?.got !== 800 || r.got?.[2]?.got !== 1 || r.off.join() !== 'footer|letter-spacing') throw new Error(`the tuners as the page showed them: ${JSON.stringify({ got: r.got, off: r.off })}`);
    await same('s0', 'the tuned change, built, checked and taken off');
    // kept on the page: the heading at the tuned values, one sheet more however many times the build applied it
    const k = await page.evaluate(([b, t]) => window.__slTuneCheck(b, t, true), [base, tuners()]);
    const h = await page.evaluate(() => {
      const cs = getComputedStyle(document.querySelector('.hero h1'));
      return { size: cs.fontSize, weight: cs.fontWeight, sheets: document.adoptedStyleSheets.length };
    });
    const s0 = await page.evaluate(() => window.__pc.snaps.s0.sheets);
    if (h.size !== '64px' || h.weight !== '800' || h.sheets !== s0 + 1) throw new Error(`the tuned change on the page: ${JSON.stringify(h)}, ${s0} sheets before`);
    await page.evaluate((id) => window.__slTuneDrop(id), k.id);
    await same('s0', 'the tuned change kept, then taken off');
    // a picture: its src and both sources' srcset, then taken off; what it shows follows (it loads: read within a while)
    const img = '.hero .card picture img';
    const pic = [{ label: 'Image', selector: img, property: 'image', kind: 'image', unit: '', min: 0, max: 0, step: 0, value: PIC.d, from: PIC.a }];
    const p = await page.evaluate((t) => window.__slTuneCheck([], t, true), pic);
    const seen = await page.evaluate((q) => {
      const i = document.querySelector(q);
      return { src: i.getAttribute('src'), sources: [...i.parentElement.querySelectorAll('source')].map((s) => s.getAttribute('srcset')) };
    }, img);
    if (seen.src !== PIC.d || seen.sources.length !== 2 || seen.sources.some((s) => s !== PIC.d)) throw new Error(`the picture replaced: ${JSON.stringify({ ops: p.ops, seen }).slice(0, 400)}`);
    await page.waitForFunction(([q, want]) => document.querySelector(q).currentSrc === want, [img, PIC.d], { timeout: T(5) }).catch(() => { throw new Error('the picture replaced does not show the new image'); });
    await page.evaluate((id) => window.__slTuneDrop(id), p.id);
    await becomes('s0', 'the picture replaced, then taken off');
  });

  // ---- 4. words typed in place: a comment made, a change of its own; off by the Show switch and by ⌘Z ----
  await run('words typed in place, taken off by the Show switch and by ⌘Z, leave the page as it was', async () => {
    await load();
    const part = '.features article:nth-of-type(3) h2';
    await snap('s0');
    await page.evaluate((q) => window.__slTextEdit(document.querySelector(q), 'Yours, to take anywhere'), part);
    // (with the switch on the typed words stay in sight while their comment is made: the change is on a moment after them)
    await page.waitForFunction((q) => document.querySelector(q).innerHTML === 'Yours, to take anywhere' && !!window.__slTuners().proposalId, part, { timeout: T(15) }).catch(() => { throw new Error('the words typed in place did not come on the page with their change'); });
    const t = await tuned();
    if (!t.proposalId || !/^pt/.test(t.proposalId) || t.open !== t.threadId) throw new Error(`the words' comment and change: ${JSON.stringify(t).slice(0, 300)}`);
    await stored(t.proposalId, 'the words typed in place');
    await snap('s1');
    const found = [];
    // the Show switch: off, on, off
    await setShown({ [t.proposalId]: false });
    await becomes('s0', 'the words switched off', 0, found);
    await setShown({ [t.proposalId]: true });
    await becomes('s1', 'the words switched on again', 0, found);
    // ⌘Z, ⇧⌘Z, ⌘Z: the comment's own undo (it is open, nothing is being typed)
    await page.evaluate(() => {
      document.getElementById('stardust-host').shadowRoot.activeElement?.blur();
      document.activeElement?.blur();
    });
    await page.keyboard.press('Control+z');
    await becomes('s0', 'the words taken back by ⌘Z', T(3), found);
    await page.keyboard.press('Control+Shift+z');
    await becomes('s1', 'the words put back by ⇧⌘Z', T(3), found);
    await page.keyboard.press('Control+z');
    await becomes('s0', 'the words taken back by ⌘Z again', T(3), found);
    // left switched off, so the steps after find the page without it
    await setShown({ [t.proposalId]: false });
    await becomes('s0', 'the words switched off at the end', 0, found);
    said(found);
  });

  // ---- 5. a picture dropped on a picture: uploaded, a comment made, its sources replaced; off by the Show switch ----
  await run('a picture dropped on the page, taken off by the Show switch, leaves the page as it was', async () => {
    await load();
    const img = '.hero .card picture img';
    await snap('s0');
    const posted = await page.evaluate(async (q) => {
      const c = document.createElement('canvas');
      c.width = 120;
      c.height = 80;
      const g = c.getContext('2d');
      g.fillStyle = 'rgb(40, 160, 160)';
      g.fillRect(0, 0, 120, 80);
      const blob = await new Promise((ok) => { c.toBlob(ok, 'image/png'); });
      const dt = new DataTransfer();
      dt.items.add(new File([blob], 'dropped.png', { type: 'image/png' }));
      const i = document.querySelector(q);
      const r = i.getBoundingClientRect();
      i.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, composed: true, dataTransfer: dt, clientX: r.left + 10, clientY: r.top + 10 }));
      return dt.files.length;
    }, img);
    if (posted !== 1) throw new Error('the file was not in the drop');
    await page.waitForFunction((q) => {
      const t = window.__slTuners();
      const tn = t?.tuners?.find((x) => x.kind === 'image');
      return !!tn && tn.value !== tn.from && document.querySelector(q).getAttribute('src') === tn.value && !!t.proposalId;
    }, img, { timeout: T(15) }).catch(() => { throw new Error('the dropped picture did not come on the page'); });
    const t = await tuned();
    const url = t.tuners.find((x) => x.kind === 'image').value;
    const seen = await page.evaluate((q) => [...document.querySelector(q).parentElement.querySelectorAll('source')].map((s) => s.getAttribute('srcset')), img);
    if (seen.length !== 2 || seen.some((s) => s !== url)) throw new Error(`the dropped picture's sources: ${JSON.stringify(seen)}, not ${url}`);
    await page.waitForFunction(([q, u]) => document.querySelector(q).currentSrc === new URL(u, location.href).href, [img, url], { timeout: T(10) }).catch(() => { throw new Error('the dropped picture does not show'); });
    await stored(t.proposalId, 'the dropped picture');
    await snap('s1');
    await setShown({ [t.proposalId]: false });
    await becomes('s0', 'the dropped picture switched off');
    await setShown({ [t.proposalId]: true });
    await becomes('s1', 'the dropped picture switched on again');
    await setShown({ [t.proposalId]: false });
    await becomes('s0', 'the dropped picture switched off again');
  });

  // ---- 6. a version: saved with a change on, Original opened, the version opened again, Original again ----
  await run('a version opened and closed leaves the page as it was', async () => {
    await load();
    // every change of this page switched off (a step before that failed may have left one on): the overlay alone changes nothing
    const on = await page.evaluate(() => window.__stardustLive.state.threads.flatMap((t) => t.entries.map((e) => e.proposal).filter(Boolean)).filter((pr) => window.__slPatches[pr.id]).map((pr) => pr.id));
    if (on.length) await setShown(Object.fromEntries(on.map((id) => [id, false])));
    await becomes('orig', `the page with the overlay and no change on (${on.length} switched off), against the page before the overlay came`, T(5));
    await snap('s0');
    const part = '.features article:nth-of-type(2) h2';
    await page.evaluate((q) => window.__slTextEdit(document.querySelector(q), 'Quiet, always'), part);
    await page.waitForFunction((q) => document.querySelector(q).innerHTML === 'Quiet, always' && !!window.__slTuners().proposalId, part, { timeout: T(15) }).catch(() => { throw new Error('the words typed in place did not come on the page with their change'); });
    const t = await tuned();
    await stored(t.proposalId, 'the change of the version');
    await snap('s1');
    const found = [];
    // saved as a new version, from the versions menu
    await page.keyboard.press('Escape');
    await $('.nx-bar [data-n="versions"]').click();
    await $('.menu [data-vs="new"]').click({ timeout: T(5) });
    await page.waitForFunction(() => !!window.__pcKit.versions.current()?.id && window.__pcKit.versions.current().kind !== 'unsaved' && !window.__pcKit.versions.edited(), null, { timeout: T(10) }).catch(() => { throw new Error('the version was not saved'); });
    const v = await page.evaluate(() => window.__pcKit.versions.current().id);
    const pick = async (id, what) => {
      if (!(await $('.menu [data-v=""]').count())) await $('.nx-bar [data-n="versions"]').click();
      await $(`.menu [data-v="${id}"]`).click({ timeout: T(5) });
      await page.waitForFunction((x) => (window.__pcKit.versions.current()?.id || '') === x, id, { timeout: T(10) }).catch(() => { throw new Error(`${what} did not open`); });
    };
    await pick('', 'Original');
    await becomes('orig', 'Original opened', T(5), found);
    await pick(v, 'the version');
    await becomes('s1', 'the version opened again', T(5), found);
    await pick('', 'Original');
    await becomes('orig', 'Original opened again', T(5), found);
    if (await $('.menu').count()) await page.keyboard.press('Escape');
    said(found);
  });

  // ---- 7. two changes on the same part, taken off out of order ----
  // Each kind alone: A and B both change one element; A is taken off while B is on, then B. The page should be B's alone, then as it was
  const SAME = [
    ['a style', [{ op: 'style', css: '.hero h1 { font-weight: 300; }' }], [{ op: 'style', css: '.hero h1 { font-weight: 800; }' }]],
    ['an attribute', [{ op: 'attr', target: '.hero h1', set: { title: 'A' } }], [{ op: 'attr', target: '.hero h1', set: { title: 'B' } }]],
    ["an element's markup", [{ op: 'content', target: '.hero .card .tag', html: 'A' }], [{ op: 'content', target: '.hero .card .tag', html: 'B' }]],
    ['the words of a text node', [{ op: 'content', target: '.hero h1', index: 0, text: 'A' }], [{ op: 'content', target: '.hero h1', index: 0, text: 'B' }]],
    ['an insert', [{ op: 'insert', parent: '.hero h1', position: 'afterend', html: '<p>A</p>' }], [{ op: 'insert', parent: '.hero h1', position: 'afterend', html: '<p>B</p>' }]],
    ['a move', [{ op: 'move', target: '[data-pc="a1"]', parent: '.pricing' }], [{ op: 'move', target: '[data-pc="a1"]', parent: 'header' }]],
    ['a wrap', [{ op: 'wrap', target: '.features article', html: '<div class="pc-a"></div>' }], [{ op: 'wrap', target: '.features article', html: '<div class="pc-b"></div>' }]],
  ];
  await run('two changes on the same part, taken off out of order, leave the page as it was', async () => {
    await load();
    const found = [];
    for (const [kind, opsA, opsB] of SAME) {
      const a = `pc_a${rand()}`;
      const b = `pc_b${rand()}`;
      await snap('s0');
      await apply({ id: b, ops: opsB });
      await snap('b');
      await remove(b);
      await same('s0', `${kind}: B alone, taken off`);
      await apply({ id: a, ops: opsA });
      await apply({ id: b, ops: opsB });
      await remove(a);
      const mid = await diff('b');
      await remove(b);
      const end = await diff('s0');
      if (mid.length) found.push(`${kind}: A taken off first, the page is not B's alone: ${mid[0]}`);
      if (end.length) found.push(`${kind}: both taken off, the page is not as it was: ${end[0]}`);
      // whatever is left is put back from the snapshot's markup, so the next kind starts from the start
      if (end.length) {
        await load();
      }
    }
    if (found.length) throw new Error(found.join(' || '));
  });

  // ---- 8. three changes on the same part, taken off in each of the six orders ----
  // In the page, in one go: each change alone and each two (in the order they come on) are the references; then all three on, taken off
  // in an order: after each, the page is what the ones still on make alone, and at the end as it was. It stops at the first order that
  // fails (what it leaves on the page would spoil the next)
  const THREE = [
    ['an attribute', ['A', 'B', 'C'].map((x) => [{ op: 'attr', target: '.hero h1', set: { title: x } }])],
    ["an element's markup", ['A', 'B', 'C'].map((x) => [{ op: 'content', target: '.hero .card .tag', html: `<b>${x}</b>` }])],
    ['the words of a text node', ['A', 'B', 'C'].map((x) => [{ op: 'content', target: '.hero h1', index: 0, text: x }])],
    ['a move', ['.pricing', 'header', '.plans'].map((parent) => [{ op: 'move', target: '[data-pc="a1"]', parent }])],
    ['a wrap', ['a', 'b', 'c'].map((x) => [{ op: 'wrap', target: '.features article', html: `<div class="pc-${x}"></div>` }])],
    ['an attribute, then a wrap, then words and an attribute', [
      [{ op: 'attr', target: '.hero h1', set: { title: 'A', 'data-pc-a': '1' } }],
      [{ op: 'wrap', target: '.hero h1', html: '<div class="pc-b" style="padding: 8px"></div>' }],
      [{ op: 'content', target: '.hero h1', index: 0, text: 'C' }, { op: 'attr', target: '.hero h1', set: { title: 'C' } }],
    ]],
    // B meets A, C does not: but C came on after B where B put something (a rule, an element, words), and stays after it
    ['an attribute (A), the attribute and a style (B), a style that wins over it (C)', [
      [{ op: 'attr', target: '.hero h1', set: { title: 'A' } }],
      [{ op: 'attr', target: '.hero h1', set: { title: 'B' } }, { op: 'style', css: '.hero h1 { color: rgb(150, 30, 30); letter-spacing: 1px; }' }],
      [{ op: 'style', css: '.hero h1 { color: rgb(30, 30, 150); }' }],
    ]],
    ['an attribute (A), the attribute and an element put in (B), an element put in at the same place (C)', [
      [{ op: 'attr', target: '.hero h1', set: { title: 'A' } }],
      [{ op: 'attr', target: '.hero h1', set: { title: 'B' } }, { op: 'insert', parent: '.hero h1', position: 'afterend', html: '<p class="pc-in">B</p>' }],
      [{ op: 'insert', parent: '.hero h1', position: 'afterend', html: '<p class="pc-in">C</p>' }],
    ]],
    ['words (A), the same words (B), an element put in before them (C)', [
      [{ op: 'content', target: '.hero h1', index: 0, text: 'A' }],
      [{ op: 'content', target: '.hero h1', index: 0, text: 'B' }],
      [{ op: 'insert', parent: '.hero h1', position: 'afterbegin', html: '<em class="pc-in">C </em>' }],
    ]],
  ];
  const SEVERAL = ([ops, orders, tag]) => {
    const L = window.__stardustLive;
    const pc = window.__pc;
    const names = ['A', 'B', 'C'].slice(0, ops.length);
    const ids = names.map((x) => `pc_${x.toLowerCase()}${tag}`);
    const said = (list) => list.map((i) => names[i]).join(' then ');
    // (a change whose element is not there, or in a header or footer still empty, waits: it would prove nothing here)
    const on = (list) => list.forEach((i) => {
      L.applyPatch({ id: ids[i], ops: ops[i] });
      if (!window.__slPatches[ids[i]]) throw new Error(`${names[i]} did not come on at once`);
    });
    const all = names.map((x, i) => i);
    pc.snap('t');
    // the references: every set smaller than all of them, on in the order they come, then off last first
    const sets = [];
    for (let m = 1; m < (1 << ops.length) - 1; m += 1) sets.push(all.filter((i) => m & (1 << i)));
    for (const set of sets) {
      on(set);
      if (!pc.diff('t').length) return [`${said(set)} on: the page did not change`];
      pc.snap(`t${set.join('')}`);
      [...set].reverse().forEach((i) => L.removePatch(ids[i]));
      const d = pc.diff('t');
      if (d.length) return [`${said(set)} on, taken off last first, the page is not as it was: ${d[0]}`];
    }
    const found = [];
    for (const order of orders) {
      on(all);
      const left = [...all];
      for (const i of order) {
        L.removePatch(ids[i]);
        left.splice(left.indexOf(i), 1);
        const d = pc.diff(left.length ? `t${left.join('')}` : 't');
        if (d.length) found.push(`${said(all)} on, taken off ${said(order)}: after ${names[i]}, the page is not ${left.length ? `what ${said(left)} alone make${left.length > 1 ? '' : 's'}` : 'as it was'}: ${d[0]}`);
      }
      if (found.length) break;
    }
    return found;
  };
  const several = async (kind, ops, orders, found) => {
    const got = await page.evaluate(SEVERAL, [ops, orders, rand()]);
    for (const g of got) found.push(`${kind}: ${g}`);
    // whatever a failure left is gone with the page: the next kind starts from the start
    if (got.length) await load();
  };
  await run('three changes on the same part, taken off in each order, leave the page as it was', async () => {
    await load();
    const found = [];
    const orders = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]];
    for (const [kind, ops] of THREE) await several(kind, ops, orders, found);
    said(found);
  });

  // ---- 9. the markup of an element and a change inside it, in both orders of coming on and of going off ----
  const INSIDE = '.features article:nth-of-type(2)';
  const PARENT = [{ op: 'content', target: INSIDE, html: '<h2>Another heading</h2><p>Other words, <em>newly made</em>.</p>' }];
  const CHILD = [
    { op: 'attr', target: `${INSIDE} h2`, set: { title: 'Of the child', 'data-pc-c': '1' } },
    { op: 'content', target: `${INSIDE} h2`, index: 0, text: 'The child says' },
    { op: 'insert', parent: `${INSIDE} h2`, position: 'afterend', html: '<p class="pc-in">Put in by the child</p>' },
  ];
  await run("an element's markup and a change inside it, taken off in either order, leave the page as it was", async () => {
    await load();
    const found = [];
    const orders = [[0, 1], [1, 0]];
    await several('the change inside (A) came first, then the markup (B)', [CHILD, PARENT], orders, found);
    await several('the markup (A) came first, then the change inside (B)', [PARENT, CHILD], orders, found);
    // and three, one inside the other: the markup of the article (A), the markup of its heading (B), an attribute and words of the
    // heading (C)
    await several('the markup (A), the markup of an element inside it (B), a change of that element (C)', [
      PARENT,
      [{ op: 'content', target: `${INSIDE} h2`, html: 'A heading <i>of the second</i>' }],
      [{ op: 'attr', target: `${INSIDE} h2`, set: { title: 'Of the third' } }, { op: 'content', target: `${INSIDE} h2`, index: 0, text: 'The third says ' }],
    ], [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]], found);
    said(found);
  });

  // ---- 10. a change that rests on another: off with it, quietly, and back with it ----
  // B changes what A put on the page. With A off, B has nothing to change: it stays on (its record is there) and shows nothing. When A
  // comes on again, B is on it again. Taken off while A is off, it does not come back
  const RESTS = [
    ['an element another change put in', [{ op: 'insert', parent: '.features', html: '<article class="pc-new"><h2>Put in</h2><p>By the first change.</p></article>' }],
      [{ op: 'attr', target: '.features .pc-new h2', set: { title: 'On it' } }, { op: 'content', target: '.features .pc-new h2', index: 0, text: 'Changed by the second' }, { op: 'insert', parent: '.features .pc-new', html: '<p class="pc-in">And more</p>' }]],
    ['the markup another change made', [{ op: 'content', target: '.hero .card .tag', html: '<b class="pc-b">Newer</b> still' }],
      [{ op: 'attr', target: '.hero .card .tag .pc-b', set: { style: 'letter-spacing: 3px' } }, { op: 'move', target: '.hero .button', parent: '.hero .card .tag .pc-b' }]],
  ];
  await run('a change that rests on another goes off with it and comes back with it', async () => {
    await load();
    const found = [];
    const on = (id) => page.evaluate((x) => !!window.__slPatches[x], id);
    for (const [kind, opsA, opsB] of RESTS) {
      const a = `pc_a${rand()}`;
      const b = `pc_b${rand()}`;
      const note = async (name, what) => {
        const d = await diff(name);
        if (d.length) found.push(`${kind}: ${what}: ${d[0]}`);
      };
      await snap('s0');
      await apply({ id: a, ops: opsA });
      await changed('s0', `${kind}: the first change, applied`);
      await snap('a');
      await apply({ id: b, ops: opsB });
      await changed('a', `${kind}: the second change, applied`);
      await snap('ab');
      await remove(a);
      await note('s0', 'the first taken off, the page is not as it was');
      if (!(await on(b))) found.push(`${kind}: the first taken off, the second is no longer on`);
      await apply({ id: a, ops: opsA });
      await note('ab', 'the first on again, the second is not back on it');
      await remove(b);
      await note('a', 'the second taken off, the page is not the first alone');
      // and the second taken off while the first is off: it stays off when the first comes back
      await apply({ id: b, ops: opsB });
      await note('ab', 'the second on again');
      await remove(a);
      await remove(b);
      await note('s0', 'both taken off, the first first, the page is not as it was');
      await apply({ id: a, ops: opsA });
      await note('a', 'the first on again after both were off, the page is not the first alone');
      await remove(a);
      const end = await diff('s0');
      if (end.length) {
        found.push(`${kind}: all taken off, the page is not as it was: ${end[0]}`);
        await load();
      }
    }
    // a chain: C rests on what B put in, and B, which puts in an element of its own, on what A put in. With A off, B's own element
    // stays and C on it; with A on again, all three are as they were
    {
      const [a, b, c] = ['a', 'b', 'c'].map((k) => `pc_${k}${rand()}`);
      const opsA = [{ op: 'insert', parent: '.features', html: '<article class="pc-new"><h2>Put in by the first</h2></article>' }];
      const own = { op: 'insert', parent: '.features', html: '<article class="pc-own"><h2>Put in by the second</h2></article>' };
      const opsB = [{ op: 'attr', target: '.features .pc-new', set: { title: 'Of the second' } }, own];
      const opsC = [{ op: 'attr', target: '.features .pc-own h2', set: { title: 'Of the third' } }, { op: 'content', target: '.features .pc-own h2', index: 0, text: 'Changed by the third' }];
      const note = async (name, what) => {
        const df = await diff(name);
        if (df.length) found.push(`a chain of three: ${what}: ${df[0]}`);
      };
      await snap('s0');
      // the reference for "A off": the second's own element alone (under the second's id), and the third on it
      await apply({ id: b, ops: [own] });
      await apply({ id: c, ops: opsC });
      await changed('s0', 'a chain of three: the reference, applied');
      await snap('bc');
      await remove(c);
      await remove(b);
      await same('s0', 'a chain of three: the reference, taken off');
      await apply({ id: a, ops: opsA });
      await apply({ id: b, ops: opsB });
      await apply({ id: c, ops: opsC });
      await snap('abc');
      await remove(a);
      await note('bc', 'the first taken off, the page is not what the other two make without it');
      await apply({ id: a, ops: opsA });
      await note('abc', 'the first on again, the page is not the three as they were');
      await remove(b);
      await remove(c);
      await remove(a);
      await note('s0', 'all taken off, the second first, the page is not as it was');
      if ((await diff('s0')).length) await load();
    }
    said(found);
  });

  // ---- 11. what is not touched: changes elsewhere, a change that was never on, one change with an attribute set twice ----
  await run('taking a change off leaves the changes elsewhere alone; a change never on, and one that sets an attribute twice', async () => {
    await load();
    const found = [];
    const a = `pc_a${rand()}`;
    const b = `pc_b${rand()}`;
    await snap('s0');
    // B, the later one, is elsewhere: taking A off does not take B off and on again (the element it put in is the same element,
    // its wrapper the same wrapper, and nothing was added to or taken from the page under them meanwhile). Elsewhere is also another
    // attribute of the same element (.plans: A's data-pc-a, B's title) and an element around B's (main)
    const opsB = [
      { op: 'insert', parent: '.pricing h2', position: 'afterend', html: '<p class="pc-keep">Kept</p>' },
      { op: 'wrap', target: '.plans .plan', html: '<div class="pc-b" style="display: flex"></div>' },
      { op: 'attr', target: '.plans', set: { title: 'B' } },
      { op: 'content', target: '.hero .card .tag', html: 'B' },
    ];
    await apply({ id: b, ops: opsB });
    if ((await page.evaluate((q) => document.querySelectorAll(q).length, '.pc-keep, .pc-b, .plans[title="B"]')) !== 3) throw new Error('B did not come on at once');
    await snap('b');
    await remove(b);
    await same('s0', 'B alone, taken off');
    await apply({ id: a, ops: [{ op: 'attr', target: '.hero h1', set: { title: 'A' } }, { op: 'content', target: '.hero h1', index: 0, text: 'A' }, { op: 'move', target: '.hero .button', parent: 'header' }, { op: 'attr', target: 'main, .plans', set: { 'data-pc-a': '1' } }] });
    await apply({ id: b, ops: opsB });
    const seen = await page.evaluate(async (id) => {
      const parts = ['.pc-keep', '.pc-b', '.hero .card .tag'];
      const marks = parts.map((q) => document.querySelector(q));
      const kid = document.querySelector('.hero .card .tag').firstChild;
      let n = 0;
      const mo = new MutationObserver((list) => { n += list.filter((m) => m.attributeName !== 'data-pc-a' && (m.target.nodeType === 1 ? m.target : m.target.parentElement)?.closest('.pricing, footer, .hero .card')).length; });
      mo.observe(document.body, { childList: true, subtree: true, attributes: true, characterData: true });
      window.__stardustLive.removePatch(id);
      await new Promise((ok) => { setTimeout(ok, 50); });
      mo.disconnect();
      const other = parts.filter((q, i) => !marks[i] || marks[i] !== document.querySelector(q));
      if (kid !== document.querySelector('.hero .card .tag').firstChild) other.push('the words B put in .tag');
      return { other, n };
    }, a);
    if (seen.other.length || seen.n) found.push(`A taken off, B elsewhere was touched: ${seen.n} of its nodes changed, no longer the same: ${seen.other.join(', ') || 'none'}`);
    const d = await diff('b');
    if (d.length) found.push(`A taken off, the page is not B alone: ${d[0]}`);
    await remove(b);
    // a change that was never on, and one taken off twice: nothing happens, nothing is thrown
    const threw = await page.evaluate(([x, y]) => {
      try {
        window.__stardustLive.removePatch(x);
        window.__stardustLive.removePatch(y);
        window.__stardustLive.removePatch(y);
        return '';
      } catch (e) { return String(e); }
    }, [`pc_never${rand()}`, b]);
    if (threw) found.push(`a change never on, taken off: ${threw}`);
    const e = await diff('s0');
    if (e.length) found.push(`all taken off, the page is not as it was: ${e[0]}`);
    // one change that sets the same attribute of one element twice (two ops that find the same element)
    const c = `pc_c${rand()}`;
    await apply({ id: c, ops: [{ op: 'attr', target: '.hero h1', set: { title: 'First' } }, { op: 'attr', target: 'main h1', set: { title: 'Second' }, remove: ['data-none'] }] });
    await changed('s0', 'an attribute set twice by one change');
    await remove(c);
    const t = await diff('s0');
    if (t.length) found.push(`one change that sets an attribute twice, taken off: ${t[0]}`);
    said(found);
  });

  // ---- 12. a change that rests on its own earlier op ----
  // X sets an attribute of a page element, puts an element in, and sets an attribute of that element. Before it is on, a look at the
  // page finds no such element: it must be judged whole from what the apply did. Y, later, rests on X's element and on the page element
  await run('a change that rests on its own op goes back on whole, is not marked, and settles with one that rests on it', async () => {
    await load();
    const got = await page.evaluate((tag) => {
      const L = window.__stardustLive;
      const pc = window.__pc;
      const P = window.__slPatches;
      const [a, x, y, z, z2] = ['a', 'x', 'y', 'z', 'zz'].map((k) => `pc_${k}${tag}`);
      const opsA = [{ op: 'attr', target: '.hero .button', set: { 'data-pc-o': 'A' } }];
      const opsX = [{ op: 'attr', target: '.hero .button', set: { 'data-pc-o': 'X' } }, { op: 'insert', parent: '.hero', html: '<div class="pc-own">Its own</div>' }, { op: 'attr', target: '.hero .pc-own', set: { title: 'On its own element' } }];
      const opsY = [{ op: 'attr', target: '.hero .pc-own', set: { class: 'pc-own more' } }, { op: 'attr', target: '.hero .button', set: { 'data-pc-o': 'Y' } }];
      const style = (css) => [{ op: 'style', css }];
      const found = [];
      const lost = () => Object.values(P).filter((r) => r.lost).map((r) => r.id.slice(0, 4));
      const must = (name, what) => {
        const d = pc.diff(name);
        if (d.length) found.push(`${what}: ${d[0]}`);
      };
      pc.snap('t');
      // the references: X alone, then X and Y
      L.applyPatch({ id: x, ops: opsX }, true);
      if (!document.querySelector('.hero .pc-own[title]')) return ['X alone did not come on whole'];
      pc.snap('x');
      L.applyPatch({ id: y, ops: opsY });
      pc.snap('xy');
      L.removePatch(y);
      L.removePatch(x);
      must('t', 'X and Y on, taken off last first');
      // A, then X: A taken off, X goes back on
      L.applyPatch({ id: a, ops: opsA });
      L.applyPatch({ id: x, ops: opsX }, true);
      L.removePatch(a);
      must('x', 'A taken off, the page is not X alone');
      if (lost().length) found.push(`A taken off, marked lost though all of it is on: ${lost()}`);
      // an unrelated change comes on: X's element is not made again
      let own = document.querySelector('.hero .pc-own');
      L.applyPatch({ id: z, ops: style('footer { color: rgb(150, 30, 30); }') });
      if (document.querySelector('.hero .pc-own') !== own) found.push('X was taken off and on again when an unrelated change came on');
      L.removePatch(z);
      // Y on; X taken off and applied again, as a slider does: Y goes off and on with it, and the two are as they were
      L.applyPatch({ id: y, ops: opsY });
      L.removePatch(x);
      L.applyPatch({ id: x, ops: opsX }, true);
      must('xy', 'X taken off and on again under Y, the page is not X and Y');
      if (lost().length) found.push(`X taken off and on again under Y, marked lost: ${lost()}`);
      // … and they settle: two more unrelated changes make nothing again
      own = document.querySelector('.hero .pc-own');
      let made = 0;
      const mo = new MutationObserver((list) => { for (const m of list) for (const n of m.addedNodes) if (n.classList?.contains('pc-own')) made += 1; });
      mo.observe(document.body, { childList: true, subtree: true });
      L.applyPatch({ id: z2, ops: style('footer { letter-spacing: 2px; }') });
      L.removePatch(z2);
      for (const m of mo.takeRecords()) for (const n of m.addedNodes) if (n.classList?.contains('pc-own')) made += 1;
      mo.disconnect();
      if (made || document.querySelector('.hero .pc-own') !== own) found.push(`X and Y do not settle: X's element made ${made} more times by an unrelated change`);
      L.removePatch(x);
      L.removePatch(y);
      must('t', 'all taken off, X before Y');
      return found;
    }, rand());
    if (got.length) throw new Error(got.join(' || '));
  });

  // ---- 13. changes with a script ----
  await run('a change with a script that goes back on records its own work only; a script on an element made again hears it; several switched off together run nothing again', async () => {
    await load();
    const found = [];
    const [d, a, b] = ['d', 'a', 'b'].map((k) => `pc_${k}${rand()}`);
    // B's script sets an attribute of a page element and puts an element in, with nothing of its own to take them back: the record does
    const opsB = [{ op: 'attr', target: '.hero h1', set: { title: 'B' } }, { op: 'script', js: "window.__pcRuns = (window.__pcRuns || 0) + 1; document.querySelector('.hero .button').setAttribute('data-pc-s', '1'); var i = document.createElement('i'); i.className = 'pc-s'; document.querySelector('.hero').appendChild(i);" }];
    await snap('s0');
    await apply({ id: b, ops: opsB });
    await page.waitForFunction(() => !!document.querySelector('.hero .pc-s'), null, { timeout: T(5) });
    await snap('b');
    await remove(b);
    await same('s0', 'the change with a script, alone, taken off');
    await apply({ id: d, ops: [{ op: 'attr', target: '.hero p', set: { 'data-pc-d': '1', title: 'D' } }] });
    await apply({ id: a, ops: [{ op: 'attr', target: '.hero h1', set: { title: 'A' } }] });
    await apply({ id: b, ops: opsB });
    // A off: B goes back on (its script runs again). Then D, elsewhere, off at once, while B would still be watching the page
    await remove(a);
    await remove(d);
    const mid = await diff('b');
    if (mid.length) found.push(`A and D taken off, the page is not the script's change alone: ${mid[0]}`);
    await page.waitForTimeout(300);
    await remove(b);
    const end = await diff('s0');
    if (end.length) found.push(`the script's change taken off after it went back on, the page is not as it was: ${end[0]}`);
    const runs = await page.evaluate(() => window.__pcRuns);
    if (runs !== 3) found.push(`the script ran ${runs} times, not 3 (alone, with A, back on)`);
    if (end.length) {
      await load();
      await snap('s0');
    }
    // a later change that is only a script, listening on an element another change put in; an earlier change that meets that one goes off
    const heard = await page.evaluate((tag) => {
      const L = window.__stardustLive;
      window.__pcHeard = 0;
      const ping = () => document.querySelector('.pc-next').dispatchEvent(new Event('pcping'));
      L.applyPatch({ id: `pc_ca${tag}`, ops: [{ op: 'attr', target: '.features article', set: { title: 'A' } }] });
      L.applyPatch({ id: `pc_cb${tag}`, ops: [{ op: 'wrap', target: '.features article', html: '<div class="pc-track"></div>' }, { op: 'insert', parent: '.features', html: '<button class="pc-next">Next</button>' }] });
      L.applyPatch({ id: `pc_cs${tag}`, ops: [{ op: 'script', js: "var b = document.querySelector('.pc-next'); var f = function () { window.__pcHeard += 1; }; b.addEventListener('pcping', f); window.__slStop[PATCH_ID] = function () { b.removeEventListener('pcping', f); };" }] });
      ping();
      const before = window.__pcHeard;
      L.removePatch(`pc_ca${tag}`);
      ping();
      const after = window.__pcHeard - before;
      L.removePatch(`pc_cs${tag}`);
      ping();
      const off = window.__pcHeard - before - after;
      L.removePatch(`pc_cb${tag}`);
      return { before, after, off };
    }, rand());
    if (heard.before !== 1 || heard.after !== 1 || heard.off !== 0) found.push(`a script listening on an element another change put in: heard ${heard.before} time before an earlier change went off, ${heard.after} after, ${heard.off} once it was off itself (1, 1 and 0)`);
    const c = await diff('s0');
    if (c.length) {
      found.push(`the three taken off, the page is not as it was: ${c[0]}`);
      await load();
      await snap('s0');
    }
    // six changes on one element, each with an element put in and a script, switched off together through the Show switches' own
    // function, oldest first in what it is given: they go last first, so no script runs again
    const six = await page.evaluate(async (tag) => {
      window.__pcRun = {};
      window.__pcStop = {};
      const ids = [];
      for (let i = 0; i < 6; i += 1) {
        ids.push(`pc_r${i}${tag}`);
        window.__stardustLive.applyPatch({ id: ids[i], ops: [{ op: 'attr', target: '.hero h1', set: { title: `t${i}` } }, { op: 'insert', parent: '.hero', html: `<i class="pc-r">${i}</i>` }, { op: 'script', js: `window.__pcRun[${i}] = (window.__pcRun[${i}] || 0) + 1; window.__slStop[PATCH_ID] = function () { window.__pcStop[${i}] = (window.__pcStop[${i}] || 0) + 1; };` }] });
      }
      await window.__pcKit.setShown(Object.fromEntries(ids.map((id) => [id, false])));
      return { runs: Object.values(window.__pcRun).join(' '), stops: Object.values(window.__pcStop).join(' '), left: ids.filter((id) => window.__slPatches[id]).length };
    }, rand());
    if (six.runs !== '1 1 1 1 1 1' || six.stops !== '1 1 1 1 1 1' || six.left) found.push(`six switched off together: runs ${six.runs}, stops ${six.stops}, ${six.left} left on (each once, none left)`);
    const e = await diff('s0');
    if (e.length) found.push(`six switched off together, the page is not as it was: ${e[0]}`);
    said(found);
  });

  // ---- 14. a save's plan, on a page of blocks ----
  // The plan takes a change off and replays it op by op (a wrap, then two ops on its wrapper). A later change that rests on the wrapper
  // must not be back on the page while the ops after the wrap are planned: its class would be in their selectors, and on the site, where
  // the ops run in order, that class is not there yet
  await run("a save's plan of a change is made on a page without the later change that rests on it", async () => {
    await page.goto(`${HERE}/eds`);
    await tags(page, API);
    await page.waitForFunction(() => document.querySelectorAll('.cards .cards-card').length === 3, null, { timeout: T(15) });
    await page.waitForTimeout(500);
    const got = await page.evaluate(() => {
      const L = window.__stardustLive;
      const P = window.__slPatches;
      // (the first change on a page of sections numbers them, data-sl-n: not part of what a change leaves)
      const main = () => document.querySelector('main').outerHTML.replace(/ data-sl-n="\d+"/g, '');
      const p1 = { id: 'pc_plan_p', ops: [{ op: 'wrap', target: '.cards > div', html: '<div class="track"></div>' }, { op: 'attr', target: '.cards .track', set: { 'data-y': '1' } }, { op: 'attr', target: '.cards .track > div', set: { 'data-z': '1' } }] };
      const l = { id: 'pc_plan_l', ops: [{ op: 'attr', target: '.cards .track', set: { class: 'fancy track' } }, { op: 'attr', target: '.cards .cards-card', set: { 'data-l': '1' } }] };
      const start = main();
      L.applyPatch(p1, true);
      L.applyPatch(l, true);
      const before = main();
      const plan = window.__slSitePlan({ patches: [p1, l] });
      const out = { ui: L.ui, ops: (plan.code?.cards?.ops || []).map((o) => `${o.op} ${o.target}${o.set ? ` ${Object.keys(o.set)}` : ''}`), left: plan.left };
      out.same = main() === before;
      out.on = Object.values(P).filter((r) => /^pc_plan/.test(r.id)).sort((a, b) => a.n - b.n).map((r) => `${r.id.slice(8)}${r.lost ? ' (lost)' : ''}`).join(', ');
      // two unrelated changes after the save: nothing of the two is made again
      let made = 0;
      const count = (list) => { for (const m of list) for (const n of m.addedNodes) if (n.classList?.contains('track')) made += 1; };
      const mo = new MutationObserver(count);
      mo.observe(document.body, { childList: true, subtree: true });
      L.applyPatch({ id: 'pc_plan_z', ops: [{ op: 'style', css: 'footer { color: red; }' }] });
      L.removePatch('pc_plan_z');
      count(mo.takeRecords());
      mo.disconnect();
      out.made = made;
      L.removePatch('pc_plan_l');
      L.removePatch('pc_plan_p');
      out.end = main() === start;
      return out;
    });
    const y = got.ops.find((o) => /data-y/.test(o)) || '';
    if (got.ui !== 'next' || !y || /fancy/.test(y) || got.left.length) throw new Error(`the plan: ${JSON.stringify(got.ops)}, left ${JSON.stringify(got.left)} (the op that sets data-y names the wrapper without the later change's class)`);
    if (!got.same || got.on !== 'p, l' || got.made || !got.end) throw new Error(`after the plan: the page ${got.same ? 'as before it' : 'not as before it'}, on in this order: ${got.on} (p, l), wrappers made by an unrelated change: ${got.made}, at the end ${got.end ? 'as it was' : 'not as it was'}`);
  });

  // ---- 15. with the switch off ----
  // Changes taken off in any order are behind the switch. In today's interface a change is taken off as before this piece: the later
  // changes are not touched, a record carries no order and no list of what its ops missed, an element's markup is kept as text only.
  // (What that leaves on the page when changes meet is today's fault, written down here as it is: it changes when the switch is lifted)
  await run('with the switch off a change is taken off as before: the later ones are not touched, the records are as they were', async () => {
    const c = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    try {
      await before(c, { __SL_API: API_OFF });
      const p = await c.newPage();
      await open(p, `${API_OFF}/demo`);
      const got = await p.evaluate(() => {
        const L = window.__stardustLive;
        const P = window.__slPatches;
        const h1 = document.querySelector('.hero h1');
        L.applyPatch({ id: 'pc_off_a', ops: [{ op: 'attr', target: '.hero h1', set: { title: 'A' } }] });
        L.applyPatch({ id: 'pc_off_b', ops: [{ op: 'attr', target: '.hero h1', set: { title: 'B' } }, { op: 'insert', parent: '.hero h1', position: 'afterend', html: '<p class="pc-in">B</p>' }, { op: 'content', target: '.hero .card .tag', html: '<b>B</b>' }, { op: 'attr', target: '.no-such-element', set: { title: 'B' } }] }, true);
        const node = document.querySelector('.pc-in');
        const out = { ui: L.ui, keys: Object.keys(P.pc_off_b).sort().join(' '), content: Object.keys(P.pc_off_b.content[0]).sort().join(' ') };
        L.removePatch('pc_off_a');
        out.same = node === document.querySelector('.pc-in');
        out.mid = h1.getAttribute('title');
        L.removePatch('pc_off_b');
        out.end = h1.getAttribute('title');
        return out;
      });
      const want = { ui: 'now', keys: 'added attrs content id level mut nodes patch stopObserving', content: 'el html viewBox', same: true, mid: null, end: 'A' };
      if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error(`with the switch off: ${JSON.stringify(got)}, not ${JSON.stringify(want)}`);
    } finally {
      await c.close();
    }
  });
}
