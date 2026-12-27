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
// Step 11: what a save writes is what the screen shows. The plan of a version is run on the untouched page as the site runs it (its rules in a
// sheet, its ops by the site's own replay, its pictures and marks in the document), and compared with a page made here by hand (expect): the
// untouched one with the same changes on it, which has to be the screen as it was saved, and what the plan says it left taken back from it. So
// nothing here checks the plan with itself. WALKS, WALK_FROM: how many walks and from which; WALK_STEPS: longer ones; WALK_SAY: those that differ, whole;
// WRITER: the server's module that writes the document
import { replaySnippet } from '../../../packages/server/src/site-write.mjs';

const must = (ok, words, seen) => { if (!ok) throw new Error(`${words}${seen === undefined ? '' : `: ${JSON.stringify(seen).slice(0, 900)}`}`); };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const IMG = (h) => `http://127.0.0.1/img/${h.repeat(16)}.png`;

function tools() {
  window.Stardust.use({ name: 'plan-kit', setup: (kit) => { window.__kit = kit; return {}; } });
  const main = document.querySelector('main');
  const first = main.innerHTML;
  const PROPS = ['color', 'font-size', 'letter-spacing', 'font-weight', 'display', 'padding-top', 'animation-name'];
  const see = () => {
    const c = main.cloneNode(true);
    for (const el of [c, ...c.querySelectorAll('*')]) {
      for (const k of [...el.classList]) if (/^sl-mark-/.test(k)) el.classList.remove(k);
      if (!el.className) el.removeAttribute('class');
      const at = [...el.attributes].filter((a) => !/^data-(sl-|ran)/.test(a.name)).sort((a, b) => (a.name < b.name ? -1 : 1)).map((a) => [a.name, a.value]);
      for (const a of [...el.attributes]) el.removeAttribute(a.name);
      for (const [k, v] of at) el.setAttribute(k, v);
    }
    c.normalize();
    return [c.innerHTML.replace(/>\s+</g, '><').trim(), ...[...main.querySelectorAll('*')].map((el) => PROPS.map((p) => getComputedStyle(el).getPropertyValue(p)).join(';'))];
  };
  const drawn = (sc) => {
    const b = sc.firstElementChild;
    const name = b.classList[0];
    const w = document.createElement('div');
    w.className = `${name}-wrapper`;
    Object.assign(b.dataset, { blockName: name, blockStatus: 'loaded' });
    b.classList.add('block');
    b.replaceWith(w);
    w.append(b);
    sc.classList.add('section', `${name}-container`);
    return sc;
  };
  // (a block that is placed is decorated in its turn, by the site and not by the change: the change's own watch does not hear of it)
  const MO = window.MutationObserver;
  const ears = new Set();
  window.MutationObserver = class extends MO {
    constructor(fn) { super(fn); this.kept = []; ears.add(this); }
    takeRecords() { return [...this.kept.splice(0), ...super.takeRecords()]; }
  };
  const taken = (x) => MO.prototype.takeRecords.call(x);
  let live = false;
  for (const k of ['before', 'after']) {
    const own = Element.prototype[k];
    Element.prototype[k] = function put(...n) {
      own.apply(this, n);
      if (!live || n[0]?.style?.display !== 'contents') return;
      for (const x of ears) x.kept.push(...taken(x));
      n[0].replaceWith(drawn(n[0].firstElementChild));
      ears.forEach(taken);
    };
  }
  const act = (fn) => { live = true; ears.clear(); try { fn(window.__stardustLive); } finally { live = false; } };
  const on = (id, ops) => act((sl) => sl.applyPatch({ id, ops }, true));
  const off1 = (id) => act((sl) => sl.removePatch(id, true));
  /* What a save must give, made without the overlay: the document, with the version's ops put on by hand in the order they lie in on the screen.
     whole: all of them, which has to be the screen as it was saved. less: the same page, where what the plan says is left is taken back from it at
     the end, piece by piece. So every op and every rule stands for the parts it found on the screen, and for no other: what a kept one would
     find when a left one is not there (the like of a part, the next in a row) does not count as what the screen showed.
     (sides: when what a left behaviour or move moved goes back, something that a kept change put beside it since has more than one right place. next: it
     stays where it is, after the part that goes back beside the one that followed it. prev: the same, the part beside the one that was before it. with:
     it goes along with the part, for it was put beside that one, and is beside it on the screen; and so does what the part was wrapped in. A part beside words that were
     wrapped since goes back beside what they are in)
     saved: [{ id, ops }]; pile: the order of their ops (ids); sheets: the order of their styles; said: { id: { gone: [an op's place], part: { place: op } } } */
  const expect = ({ saved, pile, sheets, said = {}, sides = {} }) => {
    reset();
    const of = new Map(saved.map((x) => [x.id, x]));
    const list = pile.map((id) => of.get(id)).filter(Boolean);
    if (list.length !== saved.length) return { whole: ['a change that was saved was not on the page'], less: null };
    const all = (q) => { try { return [...document.querySelectorAll(q)]; } catch { return []; } };
    const frag = (h) => { const t = document.createElement('template'); t.innerHTML = String(h || '').trim(); return [...t.content.childNodes]; };
    const wrote = new Map(); // el -> attribute -> the last that wrote it
    const last = new Map(); // el -> the last that moved it
    const stays = (el, me) => (last.get(el) || []).filter((p) => !p.off).at(-1) === me; // (moved again since by one that is kept: it stays there)
    const moved = (el, me) => last.set(el, [...(last.get(el) || []), me]);
    const done = []; // what was done, piece by piece: { left, back }
    const beside = new Map(); // what was put beside a part, and where
    const wraps = new Map(); // what was wrapped, and in what
    const follow = (el, seen = new Set([el])) => { for (const [y, { ref, pos, up }] of [...beside]) if (ref === el && y.parentNode === up && !seen.has(y)) { seen.add(y); place(el, pos, [y]); follow(y, seen); } };
    const place = (ref, pos, nodes) => { if (/^(beforebegin|afterend)$/.test(pos)) nodes.forEach((n) => beside.set(n, { ref, pos, up: ref.parentNode })); if (pos === 'afterbegin') ref.prepend(...nodes); else if (pos === 'beforebegin') ref.before(...nodes); else if (pos === 'afterend') ref.after(...nodes); else ref.append(...nodes); };
    for (const x of list) {
      x.ops.forEach((o, i) => {
        const gone = !!said[x.id]?.gone.includes(i);
        const part = gone && o.op !== 'style' ? said[x.id].part?.[i] : null;
        const left = gone && !part;
        if (o.op === 'attr') {
          const own = part && new Set(all(part.target));
          for (const el of all(o.target)) {
            for (const [k, v] of [...Object.entries(o.set || {}), ...(o.remove || []).map((r) => [r, null])]) {
              const old = el.getAttribute(k);
              const me = { left: left || (part && !(own.has(el) && (v == null ? (part.remove || []).includes(k) : part.set?.[k] === v))), back: () => { if (wrote.get(el).get(k).filter((w) => !w.off).at(-1) !== me) return; if (old == null) el.removeAttribute(k); else el.setAttribute(k, old); } };
              if (v == null) el.removeAttribute(k); else el.setAttribute(k, v);
              if (!wrote.has(el)) wrote.set(el, new Map());
              wrote.get(el).set(k, [...(wrote.get(el).get(k) || []), me]);
              done.push(me);
            }
          }
        } else if (o.op === 'insert' || o.op === 'block') {
          const ref = all(o.op === 'block' ? o.target : o.parent)[0];
          const sec = o.op === 'block' && ref && [...main.children].find((c) => c.contains(ref));
          if (!(o.op === 'block' ? sec : ref)) return;
          let nodes = frag(o.html);
          if (o.op === 'block') { const sc = document.createElement('div'); sc.append(...nodes); nodes = [drawn(sc)]; }
          place(sec || ref, o.op === 'block' ? (o.position === 'beforebegin' ? 'beforebegin' : 'afterend') : o.position, nodes);
          done.push({ left, back: () => nodes.forEach((n) => n.remove()) });
        } else if (o.op === 'move' || o.op === 'wrap') {
          const els = all(o.target);
          const ref = o.op === 'move' ? all(o.parent)[0] : els[0];
          if (!els.length || !ref) return;
          const was = els.map((el) => [el, el.parentNode, el.previousSibling, el.nextSibling]);
          const me = { left };
          done.push(me);
          els.forEach((el) => moved(el, me));
          const home = () => { for (const [el, p, a, b] of [...was].reverse()) if (!stays(el, me)) continue; else if (b?.parentNode === p) p.insertBefore(el, b); else if (a?.parentNode === p) a.after(el); else p[a ? 'append' : 'prepend'](el); };
          if (o.op === 'move') {
            for (const el of /^after/.test(o.position) ? [...els].reverse() : els) place(ref, o.position, [el]);
            me.back = () => {
              home();
              if (sides[`${x.id} ${i}`] === 'with') els.forEach((el) => follow(el));
            };
          } else {
            const [w] = frag(o.html);
            els[0].before(w);
            w.append(...els);
            els.forEach((el) => wraps.set(el, { w, me }));
            me.back = () => { if (els.every((el) => el.parentNode === w)) { w.before(document.createComment('')); const at = w.previousSibling; const more = [...w.childNodes].filter((n) => !els.includes(n)); w.remove(); home(); at.replaceWith(...more); } else w.replaceWith(...w.childNodes); };
          }
        } else if (o.op === 'content') {
          const [el] = all(o.target);
          if (!el) return;
          if (o.index != null) {
            const tn = el.childNodes[o.index];
            if (tn?.nodeType !== 3) return;
            const old = tn.nodeValue;
            tn.nodeValue = o.text;
            done.push({ left, back: () => { if (tn.nodeValue === o.text) tn.nodeValue = old; } });
          } else {
            const old = [...el.childNodes];
            const now = frag(o.html);
            el.replaceChildren(...now);
            done.push({ left, back: () => { now.forEach((n) => n.remove()); el.prepend(...old); } });
          }
        } else if (o.op === 'script') {
          const mo = new MO(() => {});
          mo.observe(main, { subtree: true, childList: true, attributes: true, attributeOldValue: true });
          (0, eval)(o.js);
          const did = mo.takeRecords();
          mo.disconnect();
          const me = { left };
          const prev = sides[`${x.id} ${i}`] === 'prev';
          const along = sides[`${x.id} ${i}`] === 'with';
          for (const m of did) for (const n of m.addedNodes) moved(n, me);
          for (const { type, target: el, attributeName: k } of did) if (type === 'attributes') { if (!wrote.has(el)) wrote.set(el, new Map()); wrote.get(el).set(k, [...(wrote.get(el).get(k) || []).filter((w) => w !== me), me]); }
          done.push(me);
          me.back = () => { for (const m of [...did].reverse()) { if (m.type === 'attributes') { if (wrote.get(m.target).get(m.attributeName).filter((w) => !w.off).at(-1) !== me) continue; if (m.oldValue == null) m.target.removeAttribute(m.attributeName); else m.target.setAttribute(m.attributeName, m.oldValue); continue; } const back = (n) => { const o = along && wraps.get(n); return o && !o.me.off && stays(n, o.me) && n.parentNode === o.w && o.w.parentNode === m.target ? o.w : n; }; m.addedNodes.forEach((n) => { if (back(n) !== n) back(n).remove(); else if (stays(n, me)) n.remove(); }); for (const x0 of [...m.removedNodes].reverse()) { const n = x0.parentNode && !x0.isConnected && along && wraps.get(x0)?.w === x0.parentNode && !x0.parentNode.parentNode ? x0.parentNode : x0; if (n.parentNode) continue; const [ahead, after] = [m.previousSibling, m.nextSibling].map((y) => { const w = y && y.parentNode !== m.target && wraps.get(y)?.w; return w && y.parentNode === w && w.parentNode === m.target ? w : y; }); if (prev && !ahead) m.target.prepend(n); else if (!prev && !after) m.target.append(n); else if (after?.parentNode === m.target && !(prev && ahead.parentNode === m.target)) m.target.insertBefore(n, after); else if (ahead?.parentNode === m.target) ahead.after(n); else m.target.append(n); if (along) follow(n); } } };
        } else if (o.op !== 'style') throw new Error(`the test does not know a ${o.op}`);
      });
    }
    const css = (yes) => sheets.flatMap((id) => of.get(id).ops.map((o, i) => (o.op !== 'style' ? '' : yes || !said[id]?.gone.includes(i) ? o.css : said[id].part?.[i]?.css || ''))).filter(Boolean).map((c) => { const s = new CSSStyleSheet(); s.replaceSync(c); return s; });
    document.adoptedStyleSheets = css(true);
    const whole = see();
    // (each rule for the parts it is for now, exactly as heavy as it was)
    let n = 0;
    const each = (q) => { const out = ['']; let d = 0; for (const c of q) { if (c === '(' || c === '[') d += 1; if (c === ')' || c === ']') d -= 1; if (c === ',' && !d) out.push(''); else out[out.length - 1] += c; } return out.map((s) => s.trim()); };
    const hold = (rules, up) => [...rules].map((r) => {
      if (r.type === 4) return `@media ${r.conditionText} { ${hold(r.cssRules, up)} }`;
      if (r.type !== 1 && !(up && r.style)) return r.cssText;
      const qs = r.type !== 1 ? up : each(r.selectorText).map((q) => (!up ? q : q.includes('&') ? q.replace(/&/g, `:is(${up.join(', ')})`) : `:is(${up.join(', ')}) ${q}`));
      const own = r.style.cssText && qs.map((q) => { n += 1; for (const el of main.querySelectorAll(q)) el.setAttribute(`data-sl-h${n}`, ''); return `:where([data-sl-h${n}]):not(${q}:where(sl-none)) { ${r.style.cssText} }`; }).join('\n');
      return `${own || ''}\n${hold(r.cssRules || [], qs)}`;
    }).join('\n');
    const held = css(false).map((s) => hold(s.cssRules, null));
    for (const p of [...done].reverse()) if (p.left) { p.back(); p.off = true; }
    document.adoptedStyleSheets = held.map((c) => { const s = new CSSStyleSheet(); s.replaceSync(c); return s; });
    return { whole, less: see() };
  };
  const reset = () => {
    for (const id of Object.keys(window.__slPatches)) delete window.__slPatches[id];
    document.adoptedStyleSheets = [];
    document.querySelectorAll('body > script[data-sl-patch], #ran').forEach((x) => x.remove());
    delete window.__slRan;
    main.innerHTML = first;
    document.querySelectorAll('main .section').forEach((x, i) => x.setAttribute('data-sl-n', String(i)));
  };
  // the plan, run as the site runs it: the document as the writer leaves it (the marks, the sections in their order, the placed blocks each beside
  // the section of its number as they are then, the pictures by name or by place), decorated, then the code. html: the document by the writer itself
  const run = (plan, snippets, html) => {
    const blocks = (name) => [...main.querySelectorAll('.block, main > div:not(.section) > div')].filter((x) => x.classList[0] === name);
    const pics = (box, all) => [...box.querySelectorAll('picture, img')].filter((x) => (x.localName === 'picture' || !x.closest('picture')) && (all || !x.closest('.block, main > div:not(.section) > div')));
    const names = pics(main, true).map((p) => p.innerHTML.match(/media_\w+/)?.[0]);
    if (html) {
      main.innerHTML = html;
      for (const m of main.querySelectorAll('.section-metadata')) { m.parentElement.classList.add(...m.textContent.replace('style', '').split(',').map((c) => c.trim())); m.remove(); }
    } else {
      for (const mk of plan.marks || []) {
        const sec = main.querySelector(`[data-sl-n="${mk.section}"]`);
        (mk.block ? [...sec.querySelectorAll('.block')].filter((x) => x.classList[0] === mk.block)[mk.index] : sec).classList.add(mk.cls);
      }
      // (it knows a section by its heading, and leaves the order as it is when one is another)
      const say = (t) => t.replace(/\s+/g, ' ').trim();
      for (const s of plan.sections || []) if (!say(s.text).includes(say(main.querySelector(`[data-sl-n="${s.n}"]`).querySelector('h1, h2, h3')?.textContent || ''))) throw new Error(`the writer does not know section ${s.n} by its words`);
      if (plan.sections) main.append(...plan.sections.map((s) => main.querySelector(`[data-sl-n="${s.n}"]`)));
      const chunks = [...main.children];
      const by = (n, position) => (plan.placed || []).filter((p) => p.section === n && (p.position === 'before' ? 'before' : 'after') === position).map((p) => { const d = document.createElement('div'); d.innerHTML = p.html; return d; });
      main.append(...chunks.flatMap((c, i) => [...by(i, 'before'), c, ...by(i, 'after')]));
    }
    for (const im of plan.images) {
      if (im.css) continue;
      const docs = pics(main, true);
      const pic = im.media && names.length === docs.length && names.includes(im.media.split('.')[0]) ? docs[names.indexOf(im.media.split('.')[0])] : pics(im.block ? blocks(im.block)[im.blockIndex] : main, !!im.block)[im.index];
      pic.querySelectorAll('source').forEach((s) => s.setAttribute('srcset', im.url));
      const img = pic.querySelector('img');
      img.setAttribute('src', im.url);
      img.setAttribute('alt', im.alt);
    }
    for (const sc of [...main.children]) if (!sc.matches('.section')) drawn(sc);
    const st = document.createElement('style');
    st.id = 'ran';
    st.textContent = Object.values(plan.code).flatMap((p) => p.css.map((r) => (r.media ? `@media ${r.media} { ${r.sel} { ${r.ds.join(';')} } }` : `${r.sel} { ${r.ds.join(';')} }`)).concat(p.raw || [])).join('\n');
    document.head.append(st);
    // (the site decorates the blocks of the document, and only those: not what a change puts in)
    const doc = new Set(main.querySelectorAll('.block'));
    for (const s of snippets) {
      document.querySelectorAll = (q) => { delete document.querySelectorAll; return [...document.querySelectorAll(q)].filter((x) => doc.has(x)); };
      (0, eval)(s);
    }
  };
  // changes as a person's requests make them, at an element of the page as it stands, with the selector the overlay writes for it; and what a
  // person does besides: a slider moved, a change switched off and on again. The version is what was on at one of these moments
  // runs: behaviours too, which work on the page when their change comes on. long: how many changes at least
  // more: blocks placed, copied, moved and changed as a whole among them. load: the page is loaded again before the version is planned: what is on
  // comes on in its order, and nothing is known of before (other ids tell the page nothing)
  let walks = 0;
  const walk = (n, more = false, long = 0, runs = false, load = false) => {
    reset();
    let s = n * 7919;
    const rnd = (k) => { s = (s * 1103515245 + 12345) % 2147483648; return Math.floor(s / 65536) % k; };
    const pick = (list) => list[rnd(list.length)];
    const sel = (el) => window.__kit.selectorFor(el);
    const img = (x) => `http://127.0.0.1/img/${String(x).replace(/\D/g, '').padStart(16, '0').slice(-16)}.png`;
    const all = new Map(); // every change as it is now, in the order they were made
    const off = new Set();
    walks += 1;
    const id = (i) => `u${n}-${i}~${walks}`; // (ids of its own: a page remembers where a change stood)
    let saved = null;
    let seen = null;
    let lies = null;
    const log = [];
    const away = (i) => { off1(id(i)); log.push([id(i)]); };
    const put = (i) => { on(id(i), all.get(i)); log.push([id(i), JSON.parse(JSON.stringify(all.get(i)))]); };
    const again = (i) => { away(i); put(i); };
    const PLACED = [
      (w) => `<div class="quote"><p>Placed ${w}.</p><p>By ${w}.</p></div>`,
      (w) => `<div class="cards"><div class="card"><div class="card-image"><picture><source srcset="/p.webp"><img src="/p${w}.png" alt="P ${w}"></picture></div><div class="card-body"><h3 class="card-title">Placed ${w}</h3><p>Words.</p></div></div></div>`,
      (w) => `<div class="hero"><div class="hero-text"><h1 class="hero-title">Placed ${w}</h1><p class="lead">Lead.</p></div></div>`,
      (w) => `<div class="promo"><p>Promo ${w}</p></div>`,
    ];
    const make = (w) => {
      const els = [...document.querySelectorAll('main .block *')].filter((x) => !/^(EM|B|I|PICTURE|SOURCE|IMG)$/.test(x.tagName));
      const el = pick(els);
      const b = el.closest('.block');
      const at = sel(el);
      const bat = sel(b);
      const inside = [...b.querySelectorAll('*')].filter((x) => x !== el && !x.contains(el) && !el.contains(x) && !x.closest('picture'));
      const color = () => `rgb(${rnd(200)}, ${rnd(200)}, 0)`;
      const tag = pick(['p', 'h3', 'h1', '.card-title', '.lead', '.card', '.more']);
      const pics = [...document.querySelectorAll('main picture')];
      const pic = pick(pics);
      const drop = (q, x, more) => [{ op: 'attr', target: `${q} > img`, set: { src: img(x), ...more }, remove: ['srcset'] }, { op: 'attr', target: `${q} > source`, set: { srcset: img(x) } }];
      const many = pick(['.cards .card-image > picture', `${bat} picture`, 'main picture', '.cards .card:first-child picture']);
      const css = (t) => [{ op: 'style', css: t }];
      const block = [
        () => [{ op: 'block', target: rnd(3) ? at : pick(['.hero h1', '.cards', '.quote', 'main h2']), position: pick(['afterend', 'afterend', 'beforebegin']), block: 'x', html: pick(PLACED)(w) }],
        () => [{ op: 'attr', target: bat, set: { title: `b${w}` } }],
        () => [{ op: 'attr', target: bat, set: { class: `${b.className} k${w}` } }],
        () => [{ op: 'insert', parent: bat, position: pick(['beforebegin', 'afterend']), html: b.outerHTML }],
        () => { const secs = [...document.querySelectorAll('main > .section')]; const a = pick(secs); const c = pick(secs.filter((x) => x !== a)); return c ? [{ op: 'move', target: sel(a), parent: sel(c), position: pick(['beforebegin', 'afterend']) }] : null; },
      ];
      if (runs && rnd(4) === 0) {
        const js = (what) => [{ op: 'script', js: `(function () { var e = document.querySelector(${JSON.stringify(at)}); if (!e) return; var d = document.createElement('p'); d.className = 's${w}'; d.textContent = 'Made ${w}'; ${what} })();` }];
        return pick([() => js('e.before(d);'), () => js('e.after(d);'), () => js('e.append(d);'), () => js(`e.classList.add('r${w}');`), () => js('e.parentNode.append(e);'), () => [...js('e.before(d);'), { op: 'attr', target: `${bat} .s${w}`, set: { title: `made ${w}` } }]])();
      }
      if (more && rnd(3) === 0) return pick([...block, block[0], block[0], block[1]])();
      return pick([
        () => css(`${at} { letter-spacing: ${1 + rnd(5)}px; color: ${color()}; }`),
        () => css(`${bat} ${tag}, ${at} { padding-top: ${1 + rnd(20)}px; }`),
        () => css(`@media (min-width: 10px) { ${at} { padding-top: ${1 + rnd(20)}px; } }`),
        () => css(`@keyframes a${w} { from { opacity: 0.9; } to { opacity: 1; } } ${at} { animation: a${w} 1ms; }`),
        () => css(`${bat} { letter-spacing: ${1 + rnd(5)}px; & ${tag} { color: ${color()}; } }`),
        () => css(`${at} { & { font-weight: 700; } &.${el.classList[0] || 'none'} { padding-top: ${1 + rnd(20)}px; } p, & > p { color: ${color()}; } }`),
        () => css(`${bat} { ${tag} { & em, & b { letter-spacing: 4px; } @media (min-width: 10px) { padding-top: ${1 + rnd(20)}px; } } color: ${color()}; }`),
        () => css(`${bat}, ${at} { ${tag} { color: ${color()}; } .hero-text & { letter-spacing: 2px; } }`),
        () => css(`${at} { display: none; }`),
        () => [{ op: 'attr', target: at, set: { title: w } }],
        () => [{ op: 'attr', target: at, set: { hidden: '' } }],
        () => [{ op: 'attr', target: `${bat} ${tag}`, set: { title: w, class: `m${w}` } }],
        () => [{ op: 'attr', target: `.cards ${tag}`, set: { title: `every ${w}` } }],
        () => [{ op: 'attr', target: at, set: { class: `${el.className} k${w}`.trim() } }],
        () => [{ op: 'attr', target: at, set: { class: `only${w}` } }],
        () => [{ op: 'attr', target: at, remove: ['class', 'title'] }],
        () => (el.childNodes[0]?.nodeType === 3 ? [{ op: 'content', target: at, index: 0, text: `Words ${w} ` }, ...css(`${at} { font-size: ${20 + rnd(30)}px; }`)] : null),
        () => (el.children.length ? null : [{ op: 'content', target: at, html: `Marked <b class="b${w}">${w}</b>` }]),
        () => [{ op: 'insert', parent: at, position: pick(['beforebegin', 'afterend', 'afterbegin', 'beforeend']), html: `<p class="n${w}">New ${w}</p>` }],
        () => [{ op: 'insert', parent: at, position: 'afterend', html: `<div class="n${w}"><picture><source srcset="/n.webp"><img src="/n.png" alt="New ${w}"></picture></div>` }],
        () => (inside.length ? [{ op: 'move', target: at, parent: sel(pick(inside)), position: pick(['beforebegin', 'afterend']) }] : null),
        () => [{ op: 'wrap', target: at, html: `<div class="w${w}"></div>` }],
        () => (pic ? drop(sel(pic), w, rnd(2) ? { alt: `Alt ${w}` } : {}) : null),
        () => (pic ? drop(sel(pic), w, rnd(2) ? { alt: `Alt ${w}`, title: 'T' } : {}) : null),
        () => drop(many, w, rnd(2) ? { alt: `All ${w}` } : {}),
        () => (pic ? [drop(sel(pic), w, {})[rnd(2)]] : null),
        () => (pic ? [{ op: 'attr', target: `${sel(pic)} > img`, set: { alt: `Only ${w}` } }] : null),
        () => (pic ? [{ op: 'attr', target: `${sel(pic)} > img`, set: { src: '/other.png', alt: `Other ${w}` } }, { op: 'attr', target: `${sel(pic)} > source`, set: { srcset: '/other.webp' } }] : null),
      ])();
    };
    const steps = (long || 5) + rnd(4);
    const when = 1 + rnd(steps - 1);
    for (let i = 0; i < steps; i += 1) {
      const ops = [];
      for (let k = 0; k <= rnd(3); k += 1) {
        const o = make(`${n}x${i}${k}`);
        if (!o) continue;
        ops.push(...o);
        all.set(i, [...ops]);
        again(i);
      }
      const old = [...all.keys()].filter((x) => x !== i);
      if (old.length && rnd(2)) { // a slider of an earlier one, or other words
        const x = pick(old);
        const turn = (c) => c.replace(/(\d+)px(?=;)/g, () => `${1 + rnd(40)}px`).replace(/rgb\(\d+/g, () => `rgb(${rnd(200)}`);
        all.set(x, all.get(x).map((o) => (o.op === 'style' ? { ...o, css: turn(o.css) } : o.text ? { ...o, text: `Later ${rnd(99)} ` } : o)));
        if (!off.has(x)) again(x);
      }
      if (old.length && !rnd(3)) { const x = pick(old); if (off.delete(x)) put(x); else { off.add(x); away(x); } }
      if (i === when || (!saved && i === steps - 1)) { saved = [...all].filter(([x]) => !off.has(x)).map(([x, o]) => ({ id: id(x), ops: JSON.parse(JSON.stringify(o)) })); seen = see(); lies = lie(saved); lies.at = log.length; }
    }
    if (load) {
      const anew = (x) => `${x}l`;
      const order = window.__slNext.order.sorted([...all.keys()].filter((x) => !off.has(x)).map(id));
      reset();
      for (const x of order) { const i = [...all.keys()].find((k) => id(k) === x); on(anew(x), JSON.parse(JSON.stringify(all.get(i)))); }
      saved = saved.map((x) => ({ ...x, id: anew(x.id) }));
      lies = { ...lies, pile: lies.sheets.map(anew), sheets: lies.sheets.map(anew) };
    }
    const shown = see();
    const before = JSON.stringify(shown);
    const was = nodes();
    const plan = window.__slSitePlan({ id: 'v1', patches: saved });
    const isOn = [...all].filter(([x]) => !off.has(x)).map(([x, o]) => ({ id: load ? `${id(x)}l` : id(x), ops: o }));
    if (JSON.stringify(isOn) === JSON.stringify(saved)) seen = shown; // (nothing newer on the page: the version is what it shows now)
    const now = nodes();
    return { saved, seen, lies, log, plan, planned: window.__slNext.planned?.() || null, same: before === JSON.stringify(see()), nodes: now.length === was.length && now.every((x, i) => x === was[i]), page: [...all].map(([x, o]) => [id(x), off.has(x) ? 'off' : o]) };
  };
  // the order the saved ones lie in: their ops, and their styles
  const lie = (list) => { const ids = list.map((x) => x.id); return { pile: window.__slNext.order.pile().map((x) => x.id).filter((x) => ids.includes(x)), sheets: window.__slNext.order.sorted(ids) }; };
  // changes that come on ([id, ops]) and go off ([id]), one after the other; the version is what was on after the first `at` of them
  const go = (events, at = events.length) => {
    reset();
    const now = new Map();
    let kept = null;
    const save = () => { const saved = [...now].filter(([, x]) => x.on).map(([id, x]) => ({ id, ops: JSON.parse(JSON.stringify(x.ops)) })); kept = { saved, seen: see(), lies: lie(saved) }; };
    events.forEach(([id, ops], i) => {
      if (i === at) save();
      if (now.get(id)?.on) off1(id);
      if (ops) on(id, ops);
      now.set(id, { ops: ops || now.get(id).ops, on: !!ops });
    });
    if (!kept) save();
    const before = JSON.stringify(see());
    const was = nodes();
    const plan = window.__slSitePlan({ id: 'v1', patches: kept.saved });
    const then = nodes();
    return { ...kept, plan, planned: window.__slNext.planned?.() || null, same: before === JSON.stringify(see()), nodes: then.length === was.length && then.every((x, i) => x === was[i]) };
  };
  const nodes = () => { const out = []; const w = document.createTreeWalker(document.body, NodeFilter.SHOW_ALL); while (w.nextNode()) out.push(w.currentNode); return out; };
  window.__t = { see, on, reset, run, nodes, walk, go, lie, expect, off1, kit: window.__kit, plan: (list, id = 'v1') => window.__slSitePlan({ id, patches: list }), planned: () => window.__slNext.planned?.() || null };
}

export default async (h) => {
  const { step } = h;
  const open = async () => { const x = await h.open(); await x.visit('/plan'); await x.page.evaluate(tools); return x; };
  const screen = await open();
  const site = await open();
  const want = await open();

  // list: [{ id, ops }] put on in order; what the plan says, whether the page is the same before and after, and what the two other pages give
  // (ids of its own at every try: a page remembers where a change stood)
  // (WRITER: the module of the server that writes the document, tried in the place of what is done here)
  const writer = process.env.WRITER ? await import(process.env.WRITER) : null;
  const first = writer && await site.page.evaluate(() => { window.__t.reset(); return document.querySelector('main').innerHTML; });
  const written = (plan) => {
    let html = `<main>${first}</main>`;
    const left = [];
    for (const [k, fn] of [['marks', writer.markDoc], ['sections', writer.reorderSections], ['placed', writer.placeBlocks]]) if (plan[k]?.length) { const r = fn(html, plan[k]); html = r.html; left.push(...r.left); }
    must(!left.length, 'the writer left something', left);
    return html.slice(6, -7);
  };
  // the site's page with this plan, and the page the save must give (expect)
  const play = async (plan, planned, version, lies, seen, loaded = false) => {
    const snippets = Object.entries(plan.code).filter(([k, p]) => k !== '_global' && p.ops.length).map(([k, p]) => replaySnippet(k, p.ops));
    const ran = await site.page.evaluate(({ plan: p, snippets: s, html: d }) => { window.__t.reset(); window.__t.run(p, s, d); return window.__t.see(); }, { plan, snippets, html: writer ? written(plan) : null });
    const said = Object.fromEntries((planned?.changes || []).map((c) => [c.id, c]));
    const o = { saved: version, ...lies, ...(planned ? { pile: planned.changes.map((c) => c.id) } : {}), said };
    const got = await want.page.evaluate((x) => window.__t.expect(x), o);
    // (a version of before is put together in the order of its changes; when they lay in another one, that is the one that gives the screen. After
    // a load they lie in the order the load gave them)
    if (planned && seen && !loaded && differ(got.whole, seen)) {
      const lay = await want.page.evaluate((x) => window.__t.expect(x), { ...o, pile: lies.pile });
      if (!differ(lay.whole, seen)) { o.pile = lies.pile; Object.assign(got, lay); }
    }
    const acts = version.flatMap((x) => x.ops.flatMap((op, i) => (/^(script|move)$/.test(op.op) && said[x.id]?.gone.includes(i) ? [`${x.id} ${i}`] : []))).slice(0, 4);
    for (let n = 1; n < 3 ** acts.length && differ(ran, got.less); n += 1) {
      const sides = Object.fromEntries(acts.map((k, i) => [k, ['next', 'prev', 'with'][Math.floor(n / 3 ** i) % 3]]));
      const { less } = await want.page.evaluate((x) => window.__t.expect(x), { ...o, sides });
      if (!differ(ran, less)) got.less = less;
    }
    return { ran, ...got };
  };
  // what is wrong with a save: null, or what it is and where. seen: the screen as it was saved
  const wrong = ({ plan, planned, seen, ran, whole, less }) => {
    const d = seen && differ(whole, seen);
    if (d) return { what: 'the screen is not what its changes give, in the order they lie in', d };
    const e = differ(ran, less);
    if (e) return { what: 'the site gets another page than the screen shows', d: e };
    const names = plan.left.find((x) => /[>#{}]|:nth|\.section|sl-mark|\ba (attr|content)\b/.test(x));
    if (names) return { what: 'what is left is said with a selector', d: names };
    const gone = (planned?.changes || []).filter((c) => c.gone.length).length;
    return gone > plan.left.length ? { what: 'something is left and not said', d: planned.changes } : null;
  };
  let tries = 0;
  const tryIt = async (mine, { version: asked = mine } = {}) => {
    tries += 1;
    const [list, version] = [mine, asked].map((l) => l.map((x) => ({ ...x, id: `${x.id}~${tries}` })));
    const got = await screen.page.evaluate(({ list: l, version: v }) => {
      const t = window.__t;
      t.reset();
      for (const x of l) t.on(x.id, x.ops);
      const was = t.nodes();
      const before = JSON.stringify(t.see());
      const plan = t.plan(v);
      const now = t.nodes();
      return { plan, planned: t.planned(), lies: t.lie(v), seen: t.see(), same: before === JSON.stringify(t.see()), nodes: now.length === was.length && now.every((n, i) => n === was[i]), pile: window.__slNext.order.pile().map((x) => x.id) };
    }, { list, version });
    // (a version that is not what the page shows: its changes in the order it has them)
    if (asked !== mine) got.lies = { pile: version.map((x) => x.id), sheets: version.map((x) => x.id) };
    Object.assign(got, await play(got.plan, got.planned, version, got.lies));
    got.wrong = wrong(asked === mine ? got : { ...got, seen: null });
    got.left = got.plan.left;
    for (const c of got.planned?.changes || []) c.id = c.id.split('~')[0];
    got.pile = got.pile.map((x) => x.split('~')[0]);
    return got;
  };
  const differ = (a, b) => { const i = a.findIndex((x, k) => x !== b[k]); return i < 0 ? (a.length === b.length ? null : ['as many parts', a.length, b.length]) : i ? [i, a[i], b[i]] : (() => { let k = 0; while (a[0][k] === b[0][k]) k += 1; return [a[0].slice(Math.max(0, k - 80), k + 160), b[0].slice(Math.max(0, k - 80), k + 160)]; })(); };
  const whole = async (what, list, o) => {
    const r = await tryIt(list, o);
    must(r.same, `${what}: the page is not the same after the plan`);
    // (a version that is not what the page shows is put on for the plan, and the page's own changes after it, afresh: 4a2's order)
    must(r.nodes || o?.version, `${what}: the page's nodes are not the same ones after the plan`);
    must(!r.wrong, `${what}: ${r.wrong?.what}`, { differ: r.wrong?.d, left: r.left, plan: r.plan });
    return r;
  };
  const all = (r, what) => must(!r.left.length, `${what}: something is left out`, r.left);

  // the same with changes that go and come (go)
  const lived = async (what, events, at) => {
    tries += 1;
    const id = (x) => `${x}~${tries}`;
    const got = await screen.page.evaluate(([e, n]) => window.__t.go(e, n), [events.map(([x, ...o]) => [id(x), ...o]), at]);
    Object.assign(got, await play(got.plan, got.planned, got.saved, got.lies, got.seen));
    must(got.same && got.nodes, `${what}: the page is not the same after the plan`);
    const bad = wrong(got);
    must(!bad, `${what}: ${bad?.what}`, { differ: bad?.d, left: got.plan.left, plan: got.plan });
    for (const c of got.planned.changes) c.id = c.id.split('~')[0];
    return { ...got, left: got.plan.left };
  };

  const T1 = 'main > div.hero-container:nth-of-type(1) > div.hero-wrapper > div.hero > div.hero-text > h1.hero-title';
  const LEAD = 'main > div.hero-container:nth-of-type(1) > div.hero-wrapper > div.hero > div.hero-text > p.lead';

  await step('A save, a class that a later change adds: it is never in what an earlier one writes', async () => {
    const r = await whole('a class added later', [
      { id: 'a', ops: [{ op: 'style', css: `${T1} { letter-spacing: 3px; }` }, { op: 'attr', target: T1, set: { title: 'first' } }] },
      { id: 'b', ops: [{ op: 'attr', target: T1, set: { class: 'hero-title big' } }, { op: 'style', css: '.hero .big { font-size: 52px; }' }] }]);
    all(r, 'a class added later');
    const [first] = r.plan.code.hero.ops;
    must(!/big/.test(first.target) && !r.plan.code.hero.css[0].sel.includes('big'), 'the earlier change names the later one\'s class', r.plan.code.hero);
  });

  await step('A save, a move under a later change, and words changed after a move', async () => {
    const list = [
      { id: 'a', ops: [{ op: 'move', target: LEAD, parent: T1, position: 'beforebegin' }, { op: 'wrap', target: T1, html: '<div class="boxed"></div>' }] },
      { id: 'b', ops: [{ op: 'content', target: '.hero .boxed .hero-title', index: 0, text: 'Another title ' }, { op: 'attr', target: '.hero .boxed', set: { class: 'boxed wide' } }] },
      { id: 'c', ops: [{ op: 'style', css: '.hero .wide { letter-spacing: 2px; }' }] }];
    all(await whole('a move under', list), 'a move under');
    // the move is not in the version: what was done at the place it made has none, on the site and in the plan
    const r = await whole('words after a move that is not saved', list, { version: list.slice(1) });
    must(same(r.left, ['changed words or markup: nothing on the page matches, an attribute: nothing on the page matches', 'a style: nothing on the page matches']) && r.planned.changes.find((c) => c.id === 'b').gone.length === 2, 'the words after a move that is not there are not in what is left', r.planned);
  });

  await step('A save, a change on the block itself, on one of several, and on more than one', async () => {
    const one = 'main > div.cards-container:nth-of-type(2) > div.cards-wrapper:nth-of-type(2) > div.cards';
    const r = await whole('the block itself', [
      { id: 'a', ops: [{ op: 'attr', target: one, set: { class: 'cards block wide' } }, { op: 'insert', parent: one, position: 'afterbegin', html: '<p class="intro">In</p>' }] },
      { id: 'b', ops: [{ op: 'content', target: `${one} > .intro`, html: 'Intro <b>words</b>' }, { op: 'style', css: `${one}.wide { padding-top: 9px; }` }] }]);
    all(r, 'the block itself');
    must(r.plan.code.cards.ops[0].target === ':scope', 'the block itself is not named', r.plan.code.cards.ops);
    const both = await whole('a block and its parts', [{ id: 'a', ops: [{ op: 'attr', target: '.hero, .hero .lead', set: { title: 'both' } }] }]);
    all(both, 'a block and its parts');
    // (parts in several blocks: each block's code gets its own; one in no block is said, and the others are written)
    all(await whole('every block of a name', [{ id: 'a', ops: [{ op: 'attr', target: '.cards, .hero .lead', set: { title: 'every' } }] }]), 'every block of a name');
    const some = await whole('blocks and a part in none', [{ id: 'a', ops: [{ op: 'attr', target: '.card-title, main h2', set: { title: 'some' } }] }]);
    must(some.left.join() === 'a part of an attribute outside a block' && some.planned.changes[0].kept === 0 && JSON.stringify(some.plan.code).includes('some'), 'the part in no block is not said, or the others are not written', some.planned);
  });

  await step('A save, a change on a block and a like one placed later: each gets its own, and the placed ones stand as on the page', async () => {
    const quote = 'main > div.section:nth-of-type(3) > div.quote-wrapper > div.quote';
    const placed = (id, w, name = 'quote') => ({ id, ops: [{ op: 'block', target: '.hero h1', position: 'afterend', block: name, html: `<div class="${name}"><p>${w}</p><p>Said ${w}</p></div>` }] });
    const mine = (id, target) => ({ id, ops: [{ op: 'attr', target, set: { title: 'mine' } }, { op: 'attr', target: `${target} > p:nth-of-type(1)`, set: { class: 'big' } }, { op: 'style', css: '.quote[title=mine] > p { letter-spacing: 3px; }' }] });
    const one = await whole('a like block placed later', [mine('a', quote), placed('b', 'Placed')]);
    all(one, 'a like block placed later');
    must(one.ran.filter((x) => /;3px;/.test(x)).length === 2 && one.ran[0].split('title="mine"').length === 2, 'the change is on one quote', one.ran[0]);
    const two = await whole('two placed under one section', [placed('a', 'First'), placed('b', 'Second', 'promo'), placed('c', 'Third')]);
    all(two, 'two placed under one section');
    must(two.plan.placed.map((p) => p.html.match(/First|Second|Third/)[0]).join() === 'Third,Second,First', 'the last one stands right under it', two.plan.placed);
    const other = await whole('a placed one changed, and another above it', [placed('a', 'First'), mine('b', 'main > div.section:nth-of-type(2) > div.quote-wrapper > div.quote'), placed('c', 'Second')]);
    all(other, 'a placed one changed');
    must(/<div class="quote"[^>]*title="mine"[^>]*><p class="big">First/.test(other.ran[0].replace(/ block"/g, '"')) || /title="mine"[^>]*><p class="big">First/.test(other.ran[0]), 'the first one has it', other.ran[0]);
    // a picture of the document, under a placed block of its name with a picture; sections in a new order
    const img = '.cards-wrapper:nth-of-type(2) .card-image';
    const pics = await whole('a picture under a like block', [
      { id: 'a', ops: [{ op: 'attr', target: `${img} img`, set: { src: IMG('7') } }, { op: 'attr', target: `${img} source`, set: { srcset: IMG('7') } }] },
      { id: 'b', ops: [{ op: 'block', target: '.hero h1', position: 'afterend', block: 'cards', html: '<div class="cards"><div class="card"><div class="card-image"><picture><source srcset="/p.webp"><img src="/p.png" alt="P"></picture></div></div></div>' }] },
      { id: 'c', ops: [{ op: 'move', target: 'main > div.section.hero-container', parent: 'main > div.section:last-of-type', position: 'afterend' }] }]);
    all(pics, 'a picture under a like block');
    // a copy inside the page's code is no block of the document: a change on it is said
    const copy = await whole('a copied block', [{ id: 'a', ops: [{ op: 'insert', parent: quote, position: 'afterend', html: '<div class="quote block copy"><p>Copied</p></div>' }] }, { id: 'b', ops: [{ op: 'attr', target: '.quote.copy', set: { title: 'x' } }] }, { id: 'c', ops: [{ op: 'attr', target: `${quote}`, set: { title: 'own' } }] }]);
    must(copy.left.length === 2 && copy.left.every((l) => /put in by another change/.test(l)) && /title="own"/.test(copy.ran[0]), 'said, and the document\'s own has it', copy.left);
    // the same above a block that was placed, in its section: the placed one is still the one it was
    const twin = 'main > div.section:nth-of-type(2) > div.quote-wrapper > div.quote';
    const above = await whole('a copy above a placed block', [placed('a', 'First'), { id: 'b', ops: [{ op: 'insert', parent: twin, position: 'beforebegin', html: '<div class="quote block"><p>Copied</p></div>' }] }, { id: 'c', ops: [{ op: 'attr', target: `${twin}:nth-of-type(1)`, set: { title: 'copy' } }, { op: 'attr', target: `${twin}:nth-of-type(2)`, set: { title: 'placed' } }] }]);
    must(!above.ran[0].includes('title="copy"') && /title="placed"[^>]*><p>First/.test(above.ran[0]) && above.left.length === 1, 'what is for the copy went to the placed one', { left: above.left, ran: above.ran[0] });
  });

  await step('A save, a picture dropped in: both of its ops, in the document and in a part a change put in', async () => {
    const img = 'main > div.cards-container:nth-of-type(2) > div.cards-wrapper:nth-of-type(1) > div.cards > div.card:nth-of-type(2) > div.card-image > picture > img';
    const drop = (sel, x) => [{ op: 'attr', target: sel, set: { src: IMG(x) }, remove: ['srcset'] }, { op: 'attr', target: `${sel.replace(/ > img$/, '')} > source`, set: { srcset: IMG(x) } }];
    let r = await whole('a picture', [
      { id: 'in', ops: [{ op: 'insert', parent: 'main > div.cards-container:nth-of-type(2) > div.cards-wrapper:nth-of-type(1) > div.cards', position: 'afterbegin', html: '<div class="card new"><picture><source srcset="/n.webp"><img src="/n.png" alt="New"></picture></div>' }] },
      { id: 'a', ops: drop(img.replace('nth-of-type(2) > div.card-image', 'nth-of-type(3) > div.card-image'), 'a') },
      { id: 'b', ops: drop('.cards .new picture > img', 'b') },
      { id: 'c', ops: drop(img.replace('nth-of-type(2) > div.card-image', 'nth-of-type(3) > div.card-image'), 'c') }]);
    all(r, 'a picture');
    const doc = r.plan.images.filter((x) => !x.css);
    must(doc.length === 1 && doc[0].hash === 'c'.repeat(16) && doc[0].index === 1 && doc[0].media?.startsWith('media_333'), 'the picture of the document is not the last one, at its place in the document', r.plan.images);
    must(r.plan.images.some((x) => x.css && x.hash === 'b'.repeat(16)), 'the file of the other does not go with the code', r.plan.images);
    r = await whole('a picture and its words', [{ id: 'a', ops: drop(img, 'd').map((o, i) => (i ? o : { ...o, set: { ...o.set, alt: 'Other words', title: 'T' } })) }]);
    must(r.plan.images[0].alt === 'Other words' && r.plan.code.cards.ops[0].set.title === 'T', 'the picture\'s own words are not kept', r.plan);
  });

  await step('A save, an op that cannot be written: said for its change, and nothing rests on it', async () => {
    const H2 = 'main > div:nth-of-type(3) > div.default-content-wrapper > h2';
    const r = await whole('something left', [
      { id: 'a', ops: [{ op: 'attr', target: H2, set: { class: 'loud' } }, { op: 'attr', target: '.hero .nowhere', set: { title: 'x' } }] },
      { id: 'b', ops: [{ op: 'style', css: '.loud { letter-spacing: 5px; }' }, { op: 'style', css: `${T1} { color: rgb(1, 2, 3); }` }] }]);
    must(!JSON.stringify(r.plan.code).includes('loud'), 'the save aims at a class the site does not have', r.plan.code);
    must(JSON.stringify(r.planned.changes.map((c) => [c.id, c.kept, c.gone])) === '[["a",0,[0,1]],["b",1,[0]]]', 'what is kept and left, change by change', r.planned);
    must(r.left.length && !r.left.some((x) => /\ba (attr|content)\b|[.#][a-z-]+[ :]/.test(x)), 'what is left is not said in words, with no selector', r.left);
  });

  await step('A save, an op that throws: it is left, the rest is written, the page is as it was', async () => {
    const r = await screen.page.evaluate((sel) => {
      const t = window.__t;
      t.reset();
      t.on('a', [{ op: 'attr', target: sel, set: { class: 'hero-title x1' } }]);
      t.on('b', [{ op: 'move', target: sel, parent: '.hero .lead', position: 'afterend' }, { op: 'attr', target: '.hero .x1', set: { title: 'b' } }]);
      const before = JSON.stringify(t.see());
      let threw = false;
      const list = ['a', 'b'].map((id) => ({ id, ops: window.__slPatches[id].patch.ops }));
      // (an op that cannot be read while it is planned)
      Object.defineProperty(list[1].ops[1], 'set', { enumerable: true, get() { if (/ planOf /.test(new Error().stack)) { threw = true; throw new TypeError('no'); } return { title: 'b' }; } });
      const plan = t.plan(list);
      return { same: before === JSON.stringify(t.see()), threw, plan, on: Object.keys(window.__slPatches) };
    }, T1);
    must(r.threw && r.same && r.on.join() === 'a,b', 'the page is not as it was after an op that threw', r);
    must(r.plan.left.some((x) => /could not be worked out/.test(x)) && r.plan.code.hero.ops.length, 'what threw is not said, or took the rest with it', r.plan);
  });

  await step('A save, sections in a new order: the document\'s, of the page as it is at the end', async () => {
    const r = await whole('sections', [
      { id: 'a', ops: [{ op: 'move', target: 'main > .section:nth-of-type(3)', parent: 'main > .section:nth-of-type(1)', position: 'beforebegin' }] },
      { id: 'b', ops: [{ op: 'attr', target: 'main > .section:nth-of-type(1) .quote', set: { title: 'q' } }, { op: 'move', target: 'main > .section:nth-of-type(3)', parent: 'main > .section:nth-of-type(1)', position: 'beforebegin' }] }]);
    all(r, 'sections');
    must(r.plan.sections.map((s) => s.n).join() === '1,2,0', 'the order of the sections', r.plan.sections);
    // (the first heading of one has other words by then)
    const said = await whole('sections, one with another heading', [{ id: 'a', ops: [{ op: 'content', target: '.cards-wrapper:nth-of-type(1) .card:nth-of-type(1) h3', html: 'Other words' }] }, { id: 'b', ops: [{ op: 'move', target: 'main > .section:nth-of-type(2)', parent: 'main > .section:nth-of-type(1)', position: 'beforebegin' }] }]);
    all(said, 'sections, one with another heading');
    must(said.plan.sections.map((s) => s.n).join() === '1,0,2' && said.plan.sections[0].text.startsWith('Card 2'), 'a section is told by the words of the document', said.plan.sections);
  });

  await step('A version is written as it was saved, whatever the page shows now', async () => {
    const size = (n) => [{ op: 'style', css: `${T1} { font-size: ${n}px; }` }];
    const later = { id: 'z', ops: [{ op: 'attr', target: T1, set: { class: 'hero-title extra' } }] };
    const r = await whole('a version', [{ id: 'a', ops: size(40) }, later], { version: [{ id: 'a', ops: size(52) }] });
    must(JSON.stringify(r.plan).includes('52px') && !/40px|extra/.test(JSON.stringify(r.plan)), 'the plan has what the page shows, not what was saved', r.plan);
    must(r.pile.join() === 'a,z', 'the changes on the page are not the same after the plan', r.pile);
  });

  await step('A version with changes over it that are not saved: each of its own is planned on what it stood on', async () => {
    const words = (n) => ({ id: 'a', ops: [{ op: 'content', target: T1, index: 0, text: 'New words ' }, { op: 'style', css: `${T1} { font-size: ${n}px; }` }] });
    const b = { id: 'b', ops: [{ op: 'attr', target: T1, set: { class: 'hero-title promise' } }] };
    for (const [what, page] of [['at another size', [words(60), b]], ['off', [b]], ['with one more on it', [words(60), b, { id: 'z', ops: [{ op: 'attr', target: '.hero .promise', set: { title: 'z' } }] }]]]) {
      const r = await whole(what, page, { version: [words(52), b] });
      all(r, what);
      const [first] = r.plan.code.hero.ops;
      must(first.op === 'content' && !/promise/.test(first.target) && /52px/.test(JSON.stringify(r.plan)), `${what}: the words name the class of a later change`, r.plan.code.hero);
    }
  });

  await step('A save, one op on several pictures, a picture replaced twice, a rule inside a rule', async () => {
    const all4 = (x, more) => [{ op: 'attr', target: '.cards .card-image img', set: { src: IMG(x), ...more }, remove: ['srcset'] }, { op: 'attr', target: '.cards .card-image source', set: { srcset: IMG(x) } }];
    let r = await whole('several pictures', [{ id: 'a', ops: all4('a') }]);
    all(r, 'several pictures');
    must(r.plan.images.filter((x) => !x.css).map((x) => `${x.block} ${x.blockIndex} ${x.index}`).join() === 'cards 0 0,cards 0 1,cards 1 0', 'each of them is in the save', r.plan.images);
    r = await whole('replaced twice', [{ id: 'a', ops: all4('a', { alt: 'The words' }) }, { id: 'b', ops: all4('b') }]);
    must(r.plan.images.length === 3 && r.plan.images.every((x) => x.alt === 'The words' && x.hash === 'b'.repeat(16)), 'the words of the first one stay', r.plan.images);
    r = await whole('one half of a picture', [{ id: 'a', ops: all4('a').slice(0, 1) }]);
    must(r.left.join() === 'a picture: only some of its sizes were changed' && !r.plan.images.length, 'half of a picture is said', r.left);
    r = await whole('a rule in a rule', [{ id: 'a', ops: [{ op: 'style', css: '.hero { color: rgb(1, 2, 3); & .lead { color: rgb(4, 5, 6); } }' }, { op: 'style', css: '.hero-text { .more { color: rgb(7, 8, 9); } @media (min-width: 1px) { letter-spacing: 3px; } }' }] }]);
    all(r, 'a rule in a rule');
    must(r.plan.code.hero.css.length === 4, 'each rule is written on its own', r.plan.code.hero.css);
  });

  // (sections and blocks as the overlay names them, and blocks to place)
  const HERO = 'main > div.section.hero-container:nth-of-type(1) > div.hero-wrapper > div.hero.block';
  const CARDS = 'main > div.section.cards-container:nth-of-type(2) > div.cards-wrapper:nth-of-type(1) > div.cards.block';
  const QUOTE = 'main > div.section:nth-of-type(3) > div.quote-wrapper:nth-of-type(2) > div.quote.block';
  const title = (target, t) => ({ op: 'attr', target, set: { title: t } });
  const place = (target, name, position = 'afterend') => ({ op: 'block', target, position, block: name, html: `<div class="${name}"><p>Placed</p><p>Words</p></div>` });
  const like = (target, position, name, words) => ({ op: 'insert', parent: target, position, html: `<div class="${name} block" data-block-name="${name}" data-block-status="loaded"><div class="${name === 'hero' ? 'hero-text' : 'card'}"><div class="card-body"><h3 class="card-title">${words}</h3><p class="lead">${words}</p></div></div></div>` });
  const has = (page, words) => page[0].includes(words);

  await step('A change that comes back under one that moved what its way counts shows again, and is saved', async () => {
    // (the third section is the fourth, once a block is placed above it)
    const way = [
      ['a title', [title(`${QUOTE} > p:nth-of-type(2)`, 'back')]],
      ['a part put in', [{ op: 'insert', parent: `${QUOTE} > p:nth-of-type(1)`, position: 'afterend', html: '<p title="back">In</p>' }]],
      ['a class of the block', [{ op: 'attr', target: QUOTE, set: { class: 'quote block back', title: 'back' } }]],
    ];
    for (const [what, ops] of way) {
      const r = await lived(what, [['a', ops], ['b', [place(`${HERO} h1`, 'promo')]], ['a'], ['a', ops]]);
      all(r, what);
      must(has(r.seen, 'title="back"') && has(r.ran, 'title="back"'), `${what}: it is not on the screen, or not on the site`, r.seen[0].slice(-600));
    }
    // and one that found its part only while the other was on goes with it, whatever else it holds that found nothing
    const r = await lived('found with another on', [['a', [place(`${HERO} h1`, 'promo')]], ['b', [title(`${QUOTE.replace('(3)', '(4)')} > p:nth-of-type(2)`, 'gone'), { op: 'wrap', target: `${QUOTE.replace('(3)', '(4)')} > p:nth-of-type(2)`, html: '<div class="gone"></div>' }, title('.quote .nowhere', 'x')]], ['a']]);
    must(!has(r.seen, 'gone') && !has(r.ran, 'gone') && r.left.length === 1, 'a load would not show it', r.left);
  });

  await step('A save, what stands on something that is left: each op and each rule is for the part it was for on the screen, or is said', async () => {
    // a copy of a copy is left. The next op of the change counts it
    let r = await lived('after a left op of its own change', [['a', [like(HERO, 'beforebegin', 'hero', 'One')]], ['b', [like(`${HERO}:nth-of-type(1)`, 'afterend', 'hero', 'Two'), { op: 'attr', target: `${HERO}:nth-of-type(2) .lead`, set: { hidden: '' } }]]]);
    must(!has(r.ran, 'hidden') && r.planned.changes[1].gone.join() === '0,1', 'the lead of another block is hidden on the site', r.planned);
    r = await lived('beside a left copy', [['a', [like(HERO, 'beforebegin', 'hero', 'One')]], ['b', [like(`${HERO}:nth-of-type(1)`, 'afterend', 'hero', 'Two')]], ['c', [title(`${HERO}:nth-of-type(3) .lead`, 'the document\'s'), { op: 'style', css: `${HERO}:nth-of-type(3) .hero-title { letter-spacing: 6px; }` }]]]);
    must(r.planned.changes[2].kept === 2 && has(r.ran, 'title="the document\'s"'), 'what is for the document\'s own block is not written', r.planned);
    // a rule for the document's block, which stood second when it was made and stands third now, after a left copy
    r = await lived('a rule for a block that a left copy came before', [['a', [like(CARDS, 'afterend', 'cards', 'One')]], ['b', [{ op: 'style', css: `${CARDS}:nth-of-type(2) { letter-spacing: 6px; }` }]], ['c', [like(CARDS, 'beforebegin', 'cards', 'Zero')]], ['d', [like(`${CARDS}:nth-of-type(1)`, 'afterend', 'cards', 'Two')]]]);
    must(r.left.length, 'nothing is said', r.planned);
    r = await lived('a rule, and a class taken from the like of it', [['a', [{ op: 'style', css: `${HERO} > .hero-text > p.lead { letter-spacing: 6px; }` }, { op: 'insert', parent: HERO, position: 'beforebegin', html: '<div class="hero block" data-block-name="hero" data-block-status="loaded"><div class="hero-text"><p class="lead">Copied</p></div></div>' }]], ['b', [{ op: 'attr', target: `${HERO}:nth-of-type(1) > .hero-text`, remove: ['class'] }]]]);
    must(r.planned.changes[0].kept === 2 && r.planned.changes[1].gone.length === 1, 'the rule is not written for the document\'s lead alone', r.planned);
    // a part put in that is left, and a way that counts it
    r = await lived('a move in a block that is not the document\'s', [['a', [like(CARDS, 'beforebegin', 'cards', 'One')]], ['b', [{ op: 'move', target: `${CARDS}:nth-of-type(1) .card`, parent: `${CARDS}:nth-of-type(2) .card:nth-of-type(1)`, position: 'beforebegin' }]], ['c', [title(`${CARDS}:nth-of-type(2) > .card:nth-of-type(2)`, 'the first'), { op: 'style', css: `${CARDS}:nth-of-type(2) > .card:nth-of-type(3) { letter-spacing: 6px; }` }]]]);
    must(r.planned.changes[1].gone.length === 1 && r.planned.changes[2].kept === 2 && has(r.ran, '<div class="card" title="the first"><div class="card-image">'), 'the cards of the document do not have what they had', r.planned);
  });

  await step('A save, sections in a new order beside a section the site does not get: the document\'s are written in theirs', async () => {
    const r = await lived('a section put in by hand', [['a', [{ op: 'insert', parent: 'main > .section:nth-of-type(1)', position: 'afterend', html: '<div class="section"><p>By hand</p></div>' }]], ['b', [{ op: 'move', target: 'main > .section:nth-of-type(4)', parent: 'main > .section:nth-of-type(1)', position: 'beforebegin' }]]]);
    must(r.plan.sections.map((s) => s.n).join() === '2,0,1' && r.planned.changes[1].kept === 1 && r.left.length === 1, 'the order is not written', r.planned);
  });

  await step('A save, a block whose class is taken away: what comes after still finds it on the site', async () => {
    all(await lived('no class', [['a', [{ op: 'attr', target: CARDS, remove: ['class'] }]], ['b', [title('.cards-container [data-block-name=cards]:not(.cards) .card:nth-of-type(1)', 'after')]]]), 'no class');
  });

  await step('A save, a behaviour: what counts the parts it put in, and what it counts itself', async () => {
    const js = (sel, what) => ({ op: 'script', js: `(function () { var e = document.querySelector(${JSON.stringify(sel)}); if (!e) return; var d = document.createElement('p'); d.className = 'made'; d.textContent = 'Made'; ${what} })();` });
    const first = `${CARDS} > div.card:nth-of-type(1)`;
    const later = [title(`${first} > .card-body`, 'its card'), { op: 'content', target: `${first} h3`, index: 0, text: 'Other words' }, { op: 'style', css: `${first} > .card-image { letter-spacing: 6px; }` }];
    all(await lived('under it', [['a', [js(first, 'e.before(d);')]], ['b', later]]), 'under it');
    all(await lived('in its own change', [['a', [js(first, 'e.before(d);'), ...later]]]), 'in its own change');
    // (a version of before: a change that is not in it came since, and the behaviour does not run again)
    const r = await lived('a version under later changes', [['a', [js(first, 'e.before(d);'), ...later]], ['b', [title(`${HERO} h1`, 'since')]], ['a', [js(first, 'e.before(d);'), ...later.slice(0, 1)]]], 1);
    all(r, 'a version under later changes');
    // a block placed above it since: on the site it finds nothing there
    const s = await lived('its way counts the sections', [['a', [js(first, 'e.before(d);')]], ['b', [place(`${HERO} h1`, 'promo')]]]);
    must(s.left.length === 1 && s.planned.changes[0].gone.length === 1, 'a behaviour that does nothing on the site is not said', s.planned);
  });

  await step('A save, a behaviour on the second block of a name: it comes after the changes it stands on there', async () => {
    const js = (sel, what) => ({ op: 'script', js: `(function () { var e = document.querySelector(${JSON.stringify(sel)}); if (!e) return; var d = document.createElement('p'); d.className = 'made'; d.textContent = 'Made'; ${what} })();` });
    const second = `${CARDS.replace('nth-of-type(1) > div.cards.block', 'nth-of-type(2) > div.cards.block')} > div.card`;
    const named = { op: 'attr', target: `${second} > .card-body`, set: { class: 'named' } };
    all(await lived('what it names is given there', [['a', [named]], ['b', [js(`${second} > .named`, "e.classList.add('ran');")]]]), 'what it names is given there');
    all(await lived('what it stands beside was moved there', [['a', [{ op: 'move', target: `${second} h3`, parent: `${second} p`, position: 'afterend' }]], ['b', [js(`${second} h3`, 'e.after(d);')]]]), 'what it stands beside was moved there');
  });

  await step('A part that a later change put the place of an earlier one in: taken off, nothing of the page is lost', async () => {
    const [one, two] = [1, 2].map((n) => `${CARDS} > div.card:nth-of-type(${n})`);
    const body = (x) => `${x} > div.card-body:nth-of-type(2)`;
    const r = await lived('the first of the two goes', [['a', [{ op: 'move', target: body(two), parent: body(one), position: 'beforebegin' }]], ['b', [{ op: 'move', target: two, parent: `${body(one)} > h3`, position: 'beforebegin' }]], ['a']]);
    must(['Card 2', 'Some words 2.', 'Card 3', 'Some words 3.'].every((w) => r.seen[0].includes(w)), 'words of the page are lost', r.seen[0].slice(0, 900));
  });

  await step('A save, a version of before whose behaviour did something else since: the site gets what it did when the version was on the page', async () => {
    const js = (sel, what) => ({ op: 'script', js: `(function () { var e = document.querySelector(${JSON.stringify(sel)}); if (!e) return; ${what} })();` });
    const body = `${CARDS} > div.card:nth-of-type(1) > .card-body`;
    const r = await lived('its class went', [['a', [{ op: 'attr', target: body, set: { class: 'named' } }]], ['b', [js(`${CARDS} > div.card:nth-of-type(1) > .named`, "e.classList.add('ran');")]], ['a']], 2);
    all(r, 'its class went');
    const at = CARDS.replace('nth-of-type(2)', 'nth-of-type(3)');
    const s = await lived('what counts the cards it moved', [['a', [{ op: 'move', target: CARDS.split(' > ').slice(0, 2).join(' > '), parent: 'main > div.section:nth-of-type(3)', position: 'afterend' }]],
      ['b', [{ op: 'style', css: `${at} > div.card:nth-of-type(1) > .card-body { padding-top: 13px; }` }]], ['c', [js(`${at} > div.card:nth-of-type(1)`, 'e.parentNode.append(e);')]], ['a'], ['c', [js(`${at} > div.card:nth-of-type(1)`, 'e.parentNode.append(e);')]]], 3);
    all(s, 'what counts the cards it moved');
  });

  await step('A save, a part that was never there, and a placed block that is off the page now', async () => {
    const r = await lived('a title for a part that is not there', [['a', [title(HERO, 'the block'), title(`${HERO} .nowhere`, 'lost')]]]);
    must(r.left.length === 1 && r.planned.changes[0].gone.join() === '1', 'it is not said', r.planned);
    // (its own change took the class that the rule finds: that is not written on a placed block, so the rule is for the first one by its mark)
    const hero = { op: 'block', target: '.quote', position: 'beforebegin', block: 'hero', html: '<div class="hero"><div class="hero-text"><h1 class="hero-title">Placed</h1><p>Words</p></div></div>' };
    await lived('a placed block of before', [['a', [{ op: 'style', css: `${T1} { padding-top: 10px; }` }]], ['b', [hero, { op: 'attr', target: 'main > div.section.hero-container:nth-of-type(3) > div.hero-wrapper > div.hero.block > div.hero-text', remove: ['class'] }]], ['b']], 2);
  });

  await step('A save runs no script again and presses nothing on the site', async () => {
    const r = await screen.page.evaluate(() => {
      const t = window.__t;
      t.reset();
      window.__runs = 0;
      window.__clicks = 0;
      document.querySelector('.more').addEventListener('click', () => { window.__clicks += 1; });
      const list = [
        { id: 'a', ops: [{ op: 'script', js: "window.__runs += 1; var d = document.createElement('i'); d.className = 'dots'; d.textContent = 'o'; document.querySelector('.hero-text').append(d);" }, { op: 'click', target: '.hero .more' }] },
        { id: 'b', ops: [{ op: 'attr', target: '.hero .dots', set: { title: 'dots' } }, { op: 'style', css: '.hero .dots { color: rgb(9, 9, 9); }' }] }];
      for (const x of list) t.on(x.id, x.ops);
      const before = [window.__runs, window.__clicks];
      const plan = t.plan(list);
      return { before, after: [window.__runs, window.__clicks], left: plan.left, ops: plan.code.hero.ops.map((o) => o.op), css: plan.code.hero.css.length };
    });
    must(r.before.join() === '1,1' && r.after.join() === '1,1', 'the save ran a script, or pressed a control, again', r);
    must(!r.left.length && r.ops.join() === 'script,click,attr' && r.css === 1, 'what rests on a script\'s work is not in the save', r);
    // nor does the plan of a version under it run one of the page's own
    const over = await screen.page.evaluate((sel) => {
      const t = window.__t;
      t.reset();
      window.__runs = 0;
      t.on('a~s', [{ op: 'attr', target: sel, set: { title: 'on the page' } }]);
      t.on('b~s', [{ op: 'script', js: "window.__runs += 1; document.querySelector('.hero-title').classList.add('ran');" }]);
      const before = JSON.stringify(t.see());
      const plan = t.plan([{ id: 'a~s', ops: [{ op: 'attr', target: sel, set: { title: 'saved' } }] }]);
      return { runs: window.__runs, same: before === JSON.stringify(t.see()), plan: plan.code.hero.ops, on: Object.keys(window.__slPatches) };
    }, T1);
    must(over.runs === 1 && over.same && over.plan[0].set.title === 'saved' && over.on.join() === 'a~s,b~s', 'a script of the page ran again for the plan', over);
  });

  // changes as a person's requests make them: at an element of the page as it stands, with the selector the overlay writes for it
  await step('A save, 220 walks of changes on one page: the site gets what the screen shows', async () => {
    const bad = [];
    let left = 0;
    let ops = 0;
    for (let seed = 1; seed <= 220; seed += 1) {
      const list = await screen.page.evaluate((n) => {
        const t = window.__t;
        t.reset();
        let s = n * 7919;
        const rnd = (k) => { s = (s * 1103515245 + 12345) % 2147483648; return s % k; };
        const made = [];
        const box = () => { const all = [...document.querySelectorAll('main .block, main .block *')].filter((x) => !/^(EM|B|PICTURE|SOURCE|IMG)$/.test(x.tagName)); return all[rnd(all.length)]; };
        for (let i = 0; i < 4; i += 1) {
          const change = [];
          for (let k = 0; k <= rnd(3); k += 1) {
            const el = box();
            const b = el.closest('.block');
            const sel = t.kit.selectorFor(el);
            const w = `${n}${i}${k}`;
            const inside = [...b.querySelectorAll('*')].filter((x) => x !== el && !x.contains(el) && !el.contains(x) && !x.closest('picture'));
            const o = [
              () => ({ op: 'style', css: `${sel} { letter-spacing: ${1 + rnd(5)}px; color: rgb(${rnd(200)}, 0, 0); }` }),
              () => ({ op: 'attr', target: sel, set: { title: w } }),
              () => (el === b ? null : { op: 'attr', target: sel, set: { class: `${el.className} k${w}`.trim() } }),
              () => (el.childNodes[0]?.nodeType === 3 ? { op: 'content', target: sel, index: 0, text: `Words ${w} ` } : null),
              () => (el === b ? null : { op: 'insert', parent: sel, position: ['beforebegin', 'afterend', 'afterbegin', 'beforeend'][rnd(4)], html: `<p class="n${w}">New ${w}</p>` }),
              () => (el === b || !inside.length ? null : { op: 'move', target: sel, parent: t.kit.selectorFor(inside[rnd(inside.length)]), position: ['beforebegin', 'afterend'][rnd(2)] }),
              () => (el === b ? null : { op: 'wrap', target: sel, html: `<div class="w${w}"></div>` }),
            ][rnd(7)]();
            if (!o) continue;
            change.push(o);
            // (the next one is made on the page with this one on)
            window.__stardustLive.removePatch(`w${n}-${i}`);
            t.on(`w${n}-${i}`, change);
          }
          if (change.length) made.push({ id: `w${n}-${i}`, ops: change });
        }
        return made;
      }, seed);
      const r = await tryIt(list);
      ops += list.flatMap((x) => x.ops).length;
      left += (r.planned?.changes || []).flatMap((c) => c.gone).length;
      const d = !r.same || !r.nodes ? 'the page moved' : r.wrong;
      if (d) bad.push({ seed, d, left: r.left });
    }
    console.log(`     (${ops} ops, ${left} left and said, ${bad.length} of 220 walks different: ${bad.slice(0, 12).map((b) => b.seed).join(' ')})`);
    must(!bad.length, `${bad.length} walks give another page`, bad.slice(0, 2));
    must(left < ops / 10, 'too much is left out', { ops, left });
  });

  await step('The walks that gave another page once, or were said to', async () => {
    const bad = [];
    for (const seed of [79, 42316, 1201, 1649, 1930, 1961, 1994, 2159, 2323, 2400, 2459, 2513, 2673, 2769, 2826, 2916, 2949, 3011, 3042, 3128, 3162, 3333, 3438, 3584, 3775, 3783, 3866, 3948, 4196, 4498, 4553, 4573, 4785, 4873, 4920, 4963, 5070, 5071, 5086, 5154, 5226, 5314, 5435, 5502, 9616, 11336]) {
      const r = await screen.page.evaluate((n) => window.__t.walk(n, true), seed);
      const d = !r.same || !r.nodes ? 'the page moved' : wrong({ ...r, ...await play(r.plan, r.planned, r.saved, r.lies, r.seen) });
      if (d) bad.push({ seed, d });
    }
    must(!bad.length, `${bad.length} walks give another page (${bad.map((b) => b.seed).join(' ')})`, bad.slice(0, 2));
  });

  for (const more of [false, true]) await step(more ? 'A version with blocks placed, copied and alike in it, 400 walks: the writer makes of it what the screen showed' : 'A version is written as it was saved, 400 walks: sliders, words and switches since, several at once, rules in rules, pictures again', async () => {
    const bad = [];
    let left = 0;
    let ops = 0;
    const from = +(process.env.WALK_FROM || 1);
    const walks = +(process.env.WALKS || 400);
    for (let seed = from; seed < from + walks; seed += 1) {
      const r = await screen.page.evaluate(([n, m, l, s]) => window.__t.walk(n, m, l, s), [seed, more, +(process.env.WALK_STEPS || 0), !!process.env.WALK_RUNS]);
      const got = { ...r, ...await play(r.plan, r.planned, r.saved, r.lies, r.seen) };
      ops += r.saved.flatMap((x) => x.ops).length;
      left += (r.planned?.changes || []).flatMap((c) => c.gone).length;
      const d = !r.same || !r.nodes ? 'the page moved' : wrong(got);
      if (d) bad.push({ seed, d, left: r.plan.left, saved: r.saved, plan: r.plan, page: r.page });
    }
    console.log(`     (${ops} ops, ${left} left and said, ${bad.length} of ${walks} walks different: ${bad.slice(0, 40).map((b) => b.seed).join(' ')})`);
    if (process.env.WALK_SAY) for (const b of bad.slice(0, +process.env.WALK_SAY)) console.log(JSON.stringify(b, null, 1));
    must(!bad.length, `${bad.length} walks give another page`, bad.slice(0, 2).map(({ seed, d, left: l }) => ({ seed, d, left: l })));
    must(left < ops / (more ? 3 : 4), 'too much is left out', { ops, left });
  });

  // (the page does not run a behaviour again when another change goes or comes under it, so the screen can hold what a load would not: then there
  // is no page to compare with, and the site has the screen or something is said. A site that has the screen, whole, is right whatever is said)
  const behaved = async (seed, long = +(process.env.WALK_STEPS || 0), runs = true) => {
    const r = await screen.page.evaluate(([n, l, b]) => window.__t.walk(n, true, l, b), [seed, long, runs]);
    const got = { ...r, ...await play(r.plan, r.planned, r.saved, r.lies, r.seen) };
    const load = !differ(got.whole, r.seen);
    return { r, d: !r.same || !r.nodes ? 'the page moved' : !differ(got.ran, r.seen) ? null : load ? wrong(got) : r.plan.left.length ? null : 'the site gets another page than the screen shows, and nothing is said' };
  };
  await step('The walks with behaviours, and the longer ones, that gave another page once', async () => {
    const bad = [];
    for (const seed of [60, 336, 480, 569, 571, 799, 1200, 1410, 1413, 1484, 1487, 1722, 1763, 1942, 2113, 2162, 2489, 2629, 2652, 3745, 3866, 3996, 4014, 4120, 5221, 6265, 9190, 9659, 9722, 10688, 11560, 11959, 44455, 1638]) {
      const { r, d } = await behaved(seed, 0);
      if (d) bad.push({ seed, d, left: r.plan.left });
    }
    // (longer ones: twelve changes and more)
    for (const [seed, runs] of [[20226, false], [21079, false], [32225, false], [32242, false], [32542, false], [33187, false], [30104, true], [30208, true], [30270, true], [30403, true], [30472, true], [30565, true], [20267, true], [1942, true], [20232, true], [20293, true], [20983, true]]) {
      const { r, d } = await behaved(seed, 12, runs);
      if (d) bad.push({ seed, d, left: r.plan.left });
    }
    must(!bad.length, `${bad.length} walks give another page (${bad.map((b) => b.seed).join(' ')})`, bad.slice(0, 2));
  });

  await step('A version of before on a page that was loaded again, 200 walks: nothing is written that the screen did not show', async () => {
    const bad = [];
    let left = 0;
    let ops = 0;
    let other = 0;
    const from = +(process.env.WALK_FROM || 1);
    const long = +(process.env.WALK_STEPS || 0);
    // (first those that gave another page once)
    const once = [146, 1116, 1199, 1226, 1484, 1513, 1722, 1772, 1929].map((n) => [n, 0, true]).concat([[9766, 0, true], [51394, 12, false], [20757, 12, false]]);
    for (const [seed, l, b] of [...once, ...Array.from({ length: +(process.env.WALKS || 200) }, (_, i) => [from + i, long, (from + i) % 2 === 0])]) {
      const r = await screen.page.evaluate(([n, k, w]) => window.__t.walk(n, true, k, w, true), [seed, l, b]);
      const got = { ...r, ...await play(r.plan, r.planned, r.saved, r.lies, r.seen, true) };
      ops += r.saved.flatMap((x) => x.ops).length;
      left += r.planned.changes.flatMap((c) => c.gone).length;
      // (a screen that no load gives cannot be known after one)
      const load = !differ(got.whole, r.seen);
      if (!load) other += 1;
      const d = !r.same || !r.nodes ? 'the page moved' : !load || !differ(got.ran, r.seen) ? null : wrong(got);
      if (d) bad.push({ seed, d, left: r.plan.left });
    }
    console.log(`     (${ops} ops, ${left} left and said, ${other} of a screen no load gives, ${bad.length} walks different: ${bad.slice(0, 40).map((b) => b.seed).join(' ')})`);
    must(!bad.length, `${bad.length} walks give another page`, bad.slice(0, 2));
  });

  await step('A version with behaviours in it, 200 walks: the site gets what the screen showed, and what it does not get is said', async () => {
    const bad = [];
    let left = 0;
    let ops = 0;
    for (let seed = +(process.env.WALK_FROM || 1), to = seed + +(process.env.WALKS || 200); seed < to; seed += 1) {
      const { r, d } = await behaved(seed);
      ops += r.saved.flatMap((x) => x.ops).length;
      left += r.planned.changes.flatMap((c) => c.gone).length;
      if (d) bad.push({ seed, d, left: r.plan.left });
    }
    console.log(`     (${ops} ops, ${left} left and said, ${bad.length} walks different: ${bad.slice(0, 40).map((b) => b.seed).join(' ')})`);
    must(!bad.length, `${bad.length} walks give another page`, bad.slice(0, 2));
  });
};
