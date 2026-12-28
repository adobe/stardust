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
// Stardust — what passes between the two panes of a split view. The overlays of the two tabs talk through the background (a redesign's run
// on the page and its draft beside it; a reference picked from beside the page), and a page's own scripts can speak for its overlay. So the
// background passes a message on only as the few things it can be, each field read as what it is (a number in its range, a short text, the
// name of a file of the server's own) and nothing else, and between two sites only what the pair it made itself needs:
//   a page and its redesign's draft (a draft the server names for that page, opened by the background)
//     the page → the draft    build, fin, designs, keys, scroll
//     the draft → the page    hello, keys, unit, done, dsat, dschoose, picked, scroll
//   a page and a reference opened to pick from
//     the reference → the page    ref-alias (a saved part was on the board already); nothing the other way
//   two panes of one site: any of the above. Two sites the background did not pair: nothing.
// A change to the page (the wall's messages) never passes between tabs: it goes between the frames of one tab's wall, to those that show
// the sending frame's site (wallTo). Nothing here becomes markup, a script, an address outside the server's own files, or a call: the
// receiving overlay reads the fields below and no others.
const text = (v, n) => (typeof v === 'string' ? v.slice(0, n) : '');
const num = (v, lo, hi) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : lo);
const int = (v, lo, hi) => Math.round(num(v, lo, hi));
const oneOf = (v, list) => (list.includes(v) ? v : null);
// a file of the server's own, by its path under a base: plain segments, no scheme, no host, no way up
const SEG = /^[A-Za-z0-9_-][A-Za-z0-9._-]*$/;
const file = (v) => (typeof v === 'string' && v.length <= 200 && v.split('/').every((s) => SEG.test(s)) ? v : null);
const base = (v) => (typeof v === 'string' && v.length <= 200 && v.startsWith('/') && v.endsWith('/') && (v === '/' || v.slice(1, -1).split('/').every((s) => SEG.test(s))) ? v : null);
const ID = /^[A-Za-z0-9_-]{1,80}$/;
// a page's headings, as the two panes line their scroll up by them
const keys = (v) => (Array.isArray(v) ? v : []).filter((k) => typeof k === 'string').slice(0, 400).map((k) => k.slice(0, 48));
const timing = (o) => ({ skel: num(o.skel, 0, 60000), hold: num(o.hold, 0, 30000), scroll: num(o.scroll, 0, 60000) });
const design = (d) => { if (!d || typeof d !== 'object' || !ID.test(d.id) || !file(d.img)) return null;
  return { id: d.id, img: d.img, gen: file(d.gen), name: text(d.name, 80), line: text(d.line, 200), ...(d.built === true ? { built: true } : {}), ...(file(d.proto) ? { proto: d.proto } : {}) }; };
const designs = (v, n) => (Array.isArray(v) ? v : []).slice(0, n).map(design).filter(Boolean);

// each kind of message, as the only thing it can be (null: not that)
const SHAPES = {
  hello: (m) => ({ keys: keys(m.keys) }),
  keys: (m) => ({ keys: keys(m.keys) }),
  scroll: (m) => (typeof m.a === 'string' && typeof m.b === 'string' ? { a: m.a.slice(0, 48), b: m.b.slice(0, 48), t: num(m.t, 0, 1) } : null),
  build: (m) => { const i = m.info && typeof m.info === 'object' ? m.info : {}; const q = i.quick && typeof i.quick === 'object' && base(i.quick.base) && file(i.quick.img) ? i.quick : null;
    return { info: { ask: text(i.ask, 600), ms: num(i.ms, 0, 3600e3), blocks: int(i.blocks, 0, 2000), keepChrome: i.keepChrome === true,
      quick: q ? { name: text(q.name, 80), ...timing(q), base: q.base, img: q.img, gen: file(q.gen) } : null } }; },
  unit: (m) => (oneOf(m.s, ['now', 'ok']) ? { k: int(m.k, 0, 2000), n: int(m.n, 0, 2000), s: m.s } : null),
  done: () => ({}),
  fin: (m) => ({ total: num(m.total, 0, 3600e3) }),
  designs: (m) => { const st = m.st && typeof m.st === 'object' ? m.st : null; if (!st || !base(st.base)) return null; const ds = designs(st.designs, 24); if (!ds.length) return null;
    return { st: { base: st.base, ...timing(st), designs: ds, thumbs: designs(st.thumbs, 48) } }; },
  dsat: (m) => (oneOf(m.s, ['now', 'gen', 'scroll', 'ok']) ? { i: int(m.i, 0, 100), s: m.s } : null),
  dschoose: () => ({}),
  picked: () => ({}),
  'ref-alias': (m) => (ID.test(m.from) && ID.test(m.to) ? { from: m.from, to: m.to } : null),
};
export const TYPES = Object.keys(SHAPES);
// a message as the background passes it on: its type and its own fields, read as above; null for anything else
export function shape(m) { if (!m || typeof m !== 'object' || typeof m.type !== 'string' || !Object.hasOwn(SHAPES, m.type)) return null;
  const s = SHAPES[m.type](m); return s ? { type: m.type, ...s } : null; }

// which kinds a pane may send the other, between two sites the background paired itself
const BETWEEN = {
  draft: { origin: ['build', 'fin', 'designs', 'keys', 'scroll'], draft: ['hello', 'keys', 'unit', 'done', 'dsat', 'dschoose', 'picked', 'scroll'] },
  model: { page: [], model: ['ref-alias'] },
};
// The message one pane sends, as the other gets it, or null when it gets nothing. from, to: the sites of the two panes now; pair: what the
// background kept of the sender when it opened one beside the other ({ kind: draft | model, role, site, other }), else null
export function pass(m, { from, to, pair = null } = {}) { const s = shape(m); if (!s || !from || !to) return null;
  if (from === to) return s;
  if (!pair || pair.site !== from || pair.other !== to) return null;
  return BETWEEN[pair.kind]?.[pair.role]?.includes(s.type) ? s : null; }
// between the frames of one tab's wall: a change made in one, for the others (the overlay checks a change as it checks any it applies)
export const wallType = (m) => (m && typeof m === 'object' && ['wall-apply', 'wall-remove'].includes(m.type) ? m.type : null);
// a page's path, as two frames compare theirs: no host, hash or query, no .html or trailing index
const pathOf = (u) => { try { return (new URL(u).pathname.replace(/\.html$/, '').replace(/\/index$/, '/').replace(/(.)\/$/, '$1')) || '/'; } catch { return String(u || '').replace(/\.html$/, '').replace(/\/index$/, '/').replace(/(.)\/$/, '$1') || '/'; } };
// The frames a wall's message goes to, by their ids. from: the id of the frame that sent it (0: the page under the wall); frames: the page
// under the wall and the frames the wall made, each { id, url, site } as the background holds it (the page it shows and that page's site).
// Only a frame the list holds sends, and a frame gets the message only when it shows the sender's site. A change made for one element goes
// to the frames showing the sender's page only (a frame says its page as m.from; a selector by position would land on another section
// elsewhere), one made for every block of a name or for the site's shared styles to all of them
export function wallTo(m, { from = 0, frames = [] } = {}) { if (!wallType(m)) return []; const me = frames.find((f) => f.id === from); if (!me?.site) return [];
  const here = (m.level || 'element') === 'element' ? pathOf(from ? m.from || '' : me.url) : null;
  return frames.filter((f) => f.id !== from && f.site === me.site && (here === null || pathOf(f.url) === here)).map((f) => f.id); }

// A redesign's draft is another site's page the overlay goes on to from the page it redesigns. Which page that is, is the server's word, never
// the page's: what the server answers for the page (identify: its prepared redesign; direct/run: its run), asked here with the session. An
// address is a page's draft when it is that same page (origin and path; the query and what follows # are the run's own)
const samePage = (a, b) => { try { const x = new URL(a), y = new URL(b); const p = (u) => u.pathname.replace(/\.html$/, '').replace(/\/index$/, '/').replace(/(.)\/$/, '$1'); return /^https?:$/.test(x.protocol) && x.origin === y.origin && p(x) === p(y); } catch { return false; } };
export function createDrafts({ apiBase, session, fetch: fetchImpl = (...a) => fetch(...a), now = () => Date.now() }) {
  const kept = new Map(); // a page's drafts, kept two minutes
  async function draftsOf(pageUrl) { const k = String(pageUrl).split('#')[0]; const had = kept.get(k); if (had && now() - had.at < 120e3) return had.drafts;
    const api = await apiBase(); const a = await session(api); const head = a ? { 'x-sl-session': a.session } : {}; const drafts = []; // (the session of that server: signin.js)
    const ask = (route, init) => fetchImpl(`${api}/api/${route}`, { credentials: 'omit', cache: 'no-store', ...init }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    const id = api ? await ask(`identify?url=${encodeURIComponent(k)}`, { headers: head }) : null;
    if (typeof id?.page?.redesign?.draftUrl === 'string') drafts.push(id.page.redesign.draftUrl);
    if (id?.page?.run) { const r = await ask('direct/run', { method: 'POST', headers: { ...head, 'content-type': 'application/json' }, body: JSON.stringify({ url: k }) }); if (typeof r?.run?.draftUrl === 'string') drafts.push(r.run.draftUrl); }
    if (id) kept.set(k, { at: now(), drafts }); return drafts; }
  const isDraftOf = async (pageUrl, url) => (await draftsOf(pageUrl)).some((d) => samePage(d, url));
  return { draftsOf, isDraftOf };
}
