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
// Signals (GENERATION.md C3): what visitors do on one page, as the creator sees it before stating an intent and as facts the agent cites.
// From an Optel pack (optel.mjs read): where visits come from, what they click and where they go (the flow, for a Sankey), what each
// block of the page gets (seen, clicked), the groups of visitors that behave differently enough to be worth a variant, and the default
// follow-up those groups suggest. Every number is a share of the page's sampled views, weighted as Optel weighs them.
// The data view is kept as the page's findings (findings.mjs dataViewFindings), which a run's brief reads; signalsText is how they are written.
import { placerOf, isChrome, linkKey, CHROME as CHROME_PART } from './place.mjs';
import { frictionOfPack } from './friction.mjs';

const CHROME = /(^|-)(header|footer|nav|navigation|menu|breadcrumbs?|cookie|consent|flags?|lang|language|locale|skip)(-|$)/;
// a block by the first class of an Optel source selector (".cards .card-body" → cards); the site's chrome is no block of the page
export const blockOfSource = (s) => { const m = /(?:^|[\s>])\.([a-z][a-z0-9-]*)/.exec(String(s || '')); const b = m?.[1]?.replace(/-(wrapper|container)$/, '') || null; return b && !CHROME.test(b) ? b : null; };
// where a visit came from, as people say it (Optel's "earned:search:google" → Google search)
const cap = (x) => (x ? x[0].toUpperCase() + x.slice(1) : x);
const NAMES = { chatgpt: 'ChatGPT', linkedin: 'LinkedIn', youtube: 'YouTube', bing: 'Bing', google: 'Google', perplexity: 'Perplexity', facebook: 'Facebook', x: 'X' };
export function channelName(c) { const [type, kind, who] = String(c || 'unknown').split(':'); const name = NAMES[who] || cap(who);
  if (kind === 'direct' || c === 'direct') return 'direct visits'; if (kind === 'search') return type === 'paid' ? `${name || 'search'} ads` : `${name || 'a'} search`;
  if (kind === 'ai' || kind === 'llm') return name || 'AI assistants'; if (kind === 'social') return type === 'paid' ? `${name || 'social'} ads` : name || 'social media'; if (kind === 'affiliate') return 'affiliates';
  if (kind === 'email') return 'email'; if (kind === 'referral') return who ? `links on ${who}` : 'links on other sites'; if (kind === 'display') return 'display ads'; return [kind, who].filter(Boolean).join(' ') || type || 'unknown'; }
const pct = (x) => Math.round(x * 100);
const where = (t) => { const p = String(t || ''); if (!p) return null; if (/^https?:/.test(p)) return 'another site'; const seg = p.split(/[?#]/)[0].split('/').filter(Boolean)[0]; return seg ? `/${seg}` : 'this page'; };

// one device's records (pack.byDevice[d]) as plain views: weight, visit, channel, blocks seen, clicks (block, destination). With the page's
// own blocks (a placer, place.mjs) what was seen and clicked is placed on them (seen and at: places in the page's list); without, a block is
// the first class of the recorded selector, as the site that was visited writes it
const viewsOf = (d, device, P = null) => (d?.views || []).map((r) => { const D = d.dict; const base = { w: r.w || 1, visit: !!r.v, device, channel: r.a >= 0 ? channelName(D[r.a]) : null };
  if (!P) return { ...base, seen: [...new Set((r.b || []).map((i) => blockOfSource(D[i])).filter(Boolean))], clicks: (r.c || []).filter((c) => !c[2]).map(([s, t]) => ({ block: blockOfSource(D[s]), to: where(D[t]), link: linkOf(D[t]) })) };
  // (parts: what this view saw or clicked that is placed, each with its block's place; lost: what it saw or clicked on the page that
  // could not be placed, a picture of the page's content, a block, a click outside the header and menus: where it got to is not fully known)
  const seen = new Set(); const parts = []; const lost = []; let picture = false;
  for (const i of r.b || []) { const at = P.view(D[i]); if (at != null) { seen.add(at); parts.push([`b ${D[i]}`, at]); } else if (!isChrome(D[i])) lost.push(`b ${D[i]}`); }
  for (const i of r.m || []) { const at = P.media(D[i]); if (at != null) { seen.add(at); parts.push([`m ${D[i]}`, at]); } else if (PICTURE.test(D[i]) && !FURNITURE.test(D[i])) { lost.push(`m ${D[i]}`); picture = true; } }
  const clicks = (r.c || []).filter((c) => !c[2]).map(([s, t]) => { const at = P.click(D[s], D[t]); const i = at && at !== CHROME_PART ? at.i : null; const k = `c ${D[s]}\u0000${D[t]}`;
    if (i != null) parts.push([k, i]); else if (at !== CHROME_PART) lost.push(k);
    return { block: i == null ? null : P.blocks[i].block, at: i, chrome: at === CHROME_PART, to: where(D[t]), link: linkOf(D[t]), text: i == null ? '' : at.text }; });
  return { ...base, seen: [...seen], parts, lost, picture, clicks }; });
const DEVICES = ['mobile', 'desktop'];
// where a click went, as an address of the site (place.mjs linkKey: no host, no query): '' when it went nowhere or only to its own picture
const linkOf = (t) => { const s = String(t || ''); return !s || PICTURE_FILE.test(s.split(/[?#]/)[0]) ? '' : s.startsWith('#') ? s.toLowerCase() : linkKey(s); };
const PICTURE_FILE = /\.(png|jpe?g|gif|webp|avif|svg|mp4|webm|mov)$|\/media_[0-9a-f]+/i;
// Shares of one whole: rounded so that they add to exactly 1 (what rounding leaves goes to the parts that lost the most by it)
function whole(list, digits = 3) { const all = list.reduce((a, x) => a + x.w, 0); if (!(all > 0)) return []; const k = 10 ** digits; const at = list.map((x) => ({ x, v: (x.w / all) * k })).map((o) => ({ ...o, n: Math.floor(o.v + 1e-9) }));
  let left = k - at.reduce((a, o) => a + o.n, 0); for (const o of [...at].sort((a, b) => (b.v - b.n) - (a.v - a.n))) { if (left <= 0) break; o.n += 1; left -= 1; } return at.map((o) => o.n / k); }
const withShare = (list, digits, name = 'share') => { const sh = whole(list, digits); return sh.length ? list.map(({ w, ...x }, i) => ({ ...x, [name]: sh[i] })) : []; };
export const LEFT = 'left without a click';
const OTHER = { from: 'other sources', did: 'other blocks', to: 'other pages' };
// What visits do here (left, clicked and stayed, went to another page), where they come from, and the flow as rows (paths): each adds to
// its whole. A visit is told by the click that took it to another page, else by its first. A path under half a percent is folded into the
// other blocks and pages of its source, then into the other sources: never dropped
const FOLD = 0.005; const row = (x) => `${x.from}\u0000${x.did}\u0000${x.to}`;
function wholes(visits, { own, inOf, chs }) {
  const away = (c) => !!c.link && c.link.split('#')[0] !== '' && c.link.split('#')[0] !== own; const does = { left: 0, clicked: 0, went: 0 }; const ch = new Map(), told = []; let W = 0;
  for (const v of visits) { const c = v.clicks.find(away) || v.clicks[0]; const key = !c ? 'left' : away(c) ? 'went' : 'clicked'; const from = chs.has(v.channel || 'unknown') ? v.channel || 'unknown' : OTHER.from; W += v.w; does[key] += v.w; ch.set(from, (ch.get(from) || 0) + v.w);
    told.push({ from, did: c ? inOf(c) : LEFT, to: !c ? LEFT : away(c) ? c.to || OTHER.to : 'this page', w: v.w }); }
  const most = (k, n) => { const m = new Map(); for (const x of told) if (x.did !== LEFT) m.set(x[k], (m.get(x[k]) || 0) + x.w); return new Set([...m].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, n).map(([x]) => x)); };
  const dids = most('did', 6), tos = most('to', 5); const gather = (list) => { const m = new Map(); for (const x of list) { const k = row(x); if (m.has(k)) m.get(k).w += x.w; else m.set(k, { ...x }); } return [...m.values()]; };
  let paths = gather(told.map((x) => (x.did === LEFT ? x : { ...x, did: dids.has(x.did) ? x.did : OTHER.did, to: tos.has(x.to) ? x.to : OTHER.to })));
  paths = gather(paths.map((x) => (x.w / W < FOLD && x.did !== LEFT ? { ...x, did: OTHER.did, to: OTHER.to } : x))); paths = gather(paths.map((x) => (x.w / W < FOLD ? { ...x, from: OTHER.from } : x)));
  paths.sort((a, b) => b.w - a.w || row(a).localeCompare(row(b)));
  return { does: withShare(Object.entries(does).map(([key, w]) => ({ key, w }))), channels: withShare([...ch].map(([name, w]) => ({ name, w })).sort((a, b) => (a.name === OTHER.from) - (b.name === OTHER.from) || b.w - a.w || a.name.localeCompare(b.name))),
    paths: withShare(paths, 4, 'value').map((x) => ({ ...x, by: x.from })) }; }
// The same two from the flow's links, for a view made by an extension from before they were (its links under half a percent are not in it:
// what it holds is taken as the whole)
function wholesOfLinks(links, path = '') { const own = `/${String(path).split('/').filter(Boolean)[0] || ''}`; const alone = String(path).split('/').filter(Boolean).length <= 1; const ch = new Map(); let left = 0, went = 0, all = 0;
  for (const l of links) { if (l.source.startsWith('from ')) { const n = l.source.slice(5); ch.set(n, (ch.get(n) || 0) + l.value); all += l.value; if (l.target === LEFT) left += l.value; } else if (l.source.startsWith('clicked in ') && l.target !== 'to this page' && !(alone && l.target === `to ${own}`)) went += l.value; }
  if (!all) return { does: [], channels: [] }; went = Math.min(went, all - left);
  return { does: withShare([{ key: 'left', w: left }, { key: 'clicked', w: Math.max(0, all - left - went) }, { key: 'went', w: went }]), channels: withShare([...ch].map(([name, w]) => ({ name, w })).sort((a, b) => (a.name === OTHER.from) - (b.name === OTHER.from) || b.w - a.w || a.name.localeCompare(b.name))) }; }
// What is clicked in each block, of that block's clicks: its links by where they go (targets) and its parts that go nowhere (dead, from the
// friction read), 4 at most of each. in(x): the section a click, or a friction group, is in
const PER_BLOCK = 4;
function clicksOf(views, groups, inOfClick, inOfGroup) { const at = new Map(); const get = (k) => { if (!at.has(k)) at.set(k, { w: 0, to: new Map(), dead: [] }); return at.get(k); };
  for (const v of views) for (const c of v.clicks) { const k = inOfClick(c); if (k == null) continue; const b = get(k); b.w += v.w; if (!c.link) continue; const t = b.to.get(c.link) || { to: c.link.slice(0, 300), text: '', w: 0 }; t.w += v.w; if (!t.text && c.text) t.text = c.text.slice(0, 80); b.to.set(c.link, t); }
  for (const g of groups) { if (g.kind !== 'nowhere') continue; const b = at.get(inOfGroup(g)); if (b) b.dead.push({ part: g.part.slice(0, 60), selector: g.selector.slice(0, 300), ...(g.text ? { text: g.text.slice(0, 80) } : {}), share: g.share }); }
  return (k) => { const b = at.get(k); if (!b) return {}; const targets = [...b.to.values()].sort((x, y) => y.w - x.w || x.to.localeCompare(y.to)).slice(0, PER_BLOCK).map(({ w, ...t }) => ({ ...t, share: +(w / b.w).toFixed(3) })).filter((t) => t.share); const dead = b.dead.slice(0, PER_BLOCK); return { ...(targets.length ? { targets } : {}), ...(dead.length ? { dead } : {}) }; }; }
// a picture of the page's content, as its file is named: not a logo, an icon or a spacer (the site's furniture, on every page)
const PICTURE = /\.(jpe?g|png|webp|avif|mp4|webm|mov)$/i; const FURNITURE = /logo|icon|sprite|spacer|pixel|placeholder|favicon/i;
const sum = (vs) => vs.reduce((a, v) => a + v.w, 0);
const r2 = (x) => pct(x) / 100;
// The page's own blocks with what the visits say of each, in the page's order (placed views). Only a block with a reading of its own is
// listed: something of it seen, or a click in it. A view that saw or clicked a block got at least that far down the page, so it counts for
// every block above too: saw is the share of views that got as far as the block. Where the visits record nothing seen that far down, it is
// not known (null), never 0.
// saw is a floor wherever a view saw or clicked something that could not be placed: that part may lie at or below the block, and the view
// is not counted. So each block also gets the most it can be (most), counting those views in, unless the part is known to lie above the
// block: a part seen by (nearly) every view that saw a placed part of an earlier block comes before that part on the page, visitors going
// down a page in its order. most is left out where it equals saw: the number is certain. Each block carries its numbers per device, each
// device's most counted the same way over its own views.
const BEFORE = 0.15; const ANCHOR_MIN = 5;
function placedSections(views, P) {
  const depthOf = (v) => Math.max(-1, ...v.seen, ...v.clicks.map((c) => (c.at == null ? -1 : c.at)));
  const deepest = Math.max(-1, ...views.flatMap((v) => v.seen)); const own = new Set(views.flatMap((v) => v.parts.map(([, at]) => at)));
  // who saw each part (placed and not), and for a part that could not be placed the last block it can lie in (Infinity: anywhere)
  const who = new Map(); const at = new Map(); views.forEach((v, n) => { for (const [k, i] of v.parts) { if (!who.has(k)) who.set(k, new Set()); who.get(k).add(n); at.set(k, i); } for (const k of v.lost) { if (!who.has(k)) who.set(k, new Set()); who.get(k).add(n); } });
  const wOf = (set) => { let w = 0; for (const n of set) w += views[n].w; return w; };
  const anchors = [...at].map(([k, i]) => ({ i, set: who.get(k) })).filter((a) => a.set.size >= ANCHOR_MIN).map((a) => ({ ...a, w: wOf(a.set) }));
  const last = new Map(); for (const k of new Set(views.flatMap((v) => v.lost))) { const set = who.get(k); let j = Infinity;
    for (const a of anchors) { if (a.i >= j) continue; let out = 0; for (const n of a.set) if (!set.has(n)) out += views[n].w; if (out <= BEFORE * a.w) j = a.i; } last.set(k, j); }
  const depth = views.map(depthOf); const reach = views.map((v) => Math.max(-1, ...v.lost.map((k) => last.get(k)))); // the furthest block a view's unplaced parts may lie in
  const nth = new Map(views.map((v, n) => [v, n]));
  // (i: the blocks in the page's order, one after the other: the most it can be is never more than the block above it)
  const read = (vs) => { const w = sum(vs) || 1; let cap = 1; const d = vs.map((v) => ({ w: v.w, d: depth[nth.get(v)], r: reach[nth.get(v)], c: new Set(v.clicks.map((c) => c.at).filter((x) => x != null)) }));
    return (i) => { const saw = i <= deepest ? r2(d.filter((x) => x.d >= i).reduce((a, x) => a + x.w, 0) / w) : null; const clicked = r2(d.filter((x) => x.c.has(i)).reduce((a, x) => a + x.w, 0) / w); if (saw == null) return { saw, clicked };
      const most = cap = Math.min(cap, Math.max(saw, r2(d.filter((x) => x.d >= i || x.r >= i).reduce((a, x) => a + x.w, 0) / w))); return { saw, ...(most > saw ? { most } : {}), clicked }; }; };
  const all = read(views); const by = DEVICES.map((dv) => { const vs = views.filter((v) => v.device === dv); return { dv, n: vs.length, of: read(vs) }; }).filter((x) => x.n);
  return P.blocks.map((b, i) => { const a = all(i); const each = by.map((x) => [x.dv, { ...x.of(i), sampled: x.n }]);
    if (!own.has(i) || (a.saw == null && !a.clicked)) return null;
    return { block: b.block, at: i, ...(b.text ? { text: b.text } : {}), ...(b.selector ? { selector: b.selector } : {}), ...a,
      devices: Object.fromEntries(each) }; }).filter(Boolean).slice(0, 24);
}

// page: the page's own blocks as its browser lists them (place.mjs pageIndexOf); with them the view is said in the page's blocks, whatever
// markup the visits were recorded on. All the page's visits are read together, whichever device they came from; a device is a dimension of
// what is found (a block's numbers per device, the groups worth a variant), never a separate read.
export function dataView(pack, { blocks = [], page = null } = {}) {
  const P = page?.blocks?.length ? placerOf(page, { path: pack?.path }) : null;
  const views = DEVICES.flatMap((dv) => viewsOf(pack?.byDevice?.[dv], dv, P)); const W = views.reduce((a, v) => a + v.w, 0) || 1;
  const visits = views.filter((v) => v.visit); const VW = visits.reduce((a, v) => a + v.w, 0) || 1;
  const bounceOf = (vs) => { const w = vs.reduce((a, v) => a + v.w, 0) || 1; return vs.filter((v) => !v.clicks.length).reduce((a, v) => a + v.w, 0) / w; };
  let sections;
  if (P) sections = placedSections(views, P);
  else {
    // the page's blocks: the ones Optel saw, in the order the page has them when given (ties by name: the same views in any order, the same view)
    const seenAll = new Map(); for (const v of views) { for (const b of v.seen) seenAll.set(b, (seenAll.get(b) || 0) + v.w); for (const c of v.clicks) if (c.block && !seenAll.has(c.block)) seenAll.set(c.block, 0); }
    const order = [...new Set([...blocks.filter((b) => seenAll.has(b)), ...[...seenAll.keys()].sort((a, b) => seenAll.get(b) - seenAll.get(a) || a.localeCompare(b))])];
    // (visits that record nothing as seen, a site that does not report its blocks: how many saw a block is not known, never 0)
    const sighted = views.some((v) => v.seen.length);
    sections = order.slice(0, 16).map((b) => { const clicked = views.filter((v) => v.clicks.some((c) => c.block === b)); return { block: b, saw: sighted ? pct((seenAll.get(b) || 0) / W) / 100 : null, clicked: pct(sum(clicked) / W) / 100 }; })
      .filter((x) => x.saw != null || x.clicked); }
  // (what is clicked in each block, and what of it goes nowhere)
  { const fr = frictionOfPack(pack, { index: page }).groups; const nth = (g) => P.blocks.findIndex((b) => b.block === g.block && b.selector === g.on?.selector && b.text === g.on?.text);
    const more = P ? clicksOf(views, fr, (c) => c.at, nth) : clicksOf(views, fr, (c) => c.block, (g) => g.block); sections = sections.map((x) => ({ ...x, ...more(P ? x.at : x.block) })); }
  // where a click was, for the flow: the block it was placed in, the site's header and menus (no block of the page), or elsewhere on the page
  const inOf = (c) => c.block || (c.chrome ? 'the header or menus' : 'elsewhere on the page');
  // the flow, over visits: where they came from → the block they first clicked in (or no click) → where that click went
  const top = (m, n) => new Set([...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, n).map(([k]) => k));
  const chW = new Map(), blW = new Map(), toW = new Map(); for (const v of visits) { const c = v.clicks[0]; chW.set(v.channel || 'unknown', (chW.get(v.channel || 'unknown') || 0) + v.w); if (c) { blW.set(inOf(c), (blW.get(inOf(c)) || 0) + v.w); toW.set(c.to || 'this page', (toW.get(c.to || 'this page') || 0) + v.w); } }
  const chs = top(chW, 5), bls = top(blW, 6), tos = top(toW, 5); const links = new Map(); const add = (a, b, w) => { const k = `${a}\u0000${b}`; links.set(k, (links.get(k) || 0) + w); };
  for (const v of visits) { const c = v.clicks[0]; const ch = `from ${chs.has(v.channel || 'unknown') ? v.channel || 'unknown' : 'other sources'}`;
    if (!c) { add(ch, 'left without a click', v.w); continue; } const bl = `clicked in ${bls.has(inOf(c)) ? inOf(c) : 'other blocks'}`; add(ch, bl, v.w); add(bl, `to ${tos.has(c.to || 'this page') ? c.to || 'this page' : 'other pages'}`, v.w); }
  const flowLinks = [...links].map(([k, w]) => { const [source, target] = k.split('\u0000'); return { source, target, value: +(w / VW).toFixed(4) }; }).filter((l) => l.value >= 0.005)
    .sort((a, b) => b.value - a.value || a.source.localeCompare(b.source) || a.target.localeCompare(b.target));
  const wh = wholes(visits, { own: linkKey(pack?.path || '/'), inOf, chs });
  const flow = { nodes: [...new Set(flowLinks.flatMap((l) => [l.source, l.target]))], links: flowLinks, ...(wh.paths.length ? { paths: wh.paths } : {}) };
  // groups: device × where the visit came from; worth a variant when big enough and behaving unlike the page as a whole
  const all = bounceOf(visits); const groups = new Map(); for (const v of visits) { const k = `${v.device}|${v.channel || 'unknown'}`; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(v); }
  const gs = [...groups].map(([k, vs]) => { const [device, channel] = k.split('|'); const share = sum(vs) / VW; const bounce = bounceOf(vs); const bw = new Map(); for (const v of vs) for (const c of v.clicks) if (c.block) bw.set(c.block, (bw.get(c.block) || 0) + v.w);
    const topBlock = [...bw].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0] || null; return { key: k, device, channel, share: +share.toFixed(3), bounce: +bounce.toFixed(3), topBlock, score: share * (1 + Math.abs(bounce - all) * 3) }; })
    .filter((g) => g.share >= 0.05).sort((a, b) => b.score - a.score || a.key.localeCompare(b.key));
  const worth = gs.slice(0, 3).map(({ score, ...g }) => ({ ...g, label: `${g.device === 'mobile' ? 'Phone' : 'Desktop'} visitors from ${g.channel}` }));
  const facts = { views: Math.round(pack?.byDevice ? ['mobile', 'desktop'].reduce((a, d) => a + (pack.byDevice[d]?.estViews || 0), 0) : W), days: pack?.days || null, sampled: views.length, bounce: +all.toFixed(3), ...(pack?.unread ? { unread: pack.unread } : {}),
    devices: ['mobile', 'desktop'].map((d) => ({ device: d, share: pack?.byDevice?.[d]?.deviceShare ?? null })), ...(wh.does.length ? { does: wh.does, channels: wh.channels } : {}) };
  // (placed: of the clicks on the page itself, not its header or menus, the share that could not be placed on one of its blocks)
  // (unseen: the share of views that saw a picture of the page that could not be placed; what that does to each block's reach is the
  // block's own to say: its most)
  if (P) facts.unseen = +(views.filter((v) => v.picture).reduce((a, v) => a + v.w, 0) / W).toFixed(3);
  if (P) { const cs = views.flatMap((v) => v.clicks.filter((c) => !c.chrome).map((c) => ({ w: v.w, at: c.at }))); const cw = cs.reduce((a, c) => a + c.w, 0); facts.unplaced = cw ? +(cs.filter((c) => c.at == null).reduce((a, c) => a + c.w, 0) / cw).toFixed(3) : 0; }
  return { facts, flow, sections, groups: worth, followUp: followUpOf(worth, facts) };
}

// the default follow-up: one variant per group worth one, said with its numbers; the creator edits it and adds context
export function followUpOf(groups, facts) {
  if (!groups.length) return 'Make 3 variants of this page, each testing a different idea of what visitors come for, keeping its content.';
  const one = (g) => `${g.label} (${pct(g.share)}% of visits, ${pct(g.bounce)}% leave without a click${g.topBlock ? `, most clicks in ${g.topBlock}` : ''})`;
  return `Make ${groups.length} variant${groups.length === 1 ? '' : 's'} of this page, one for each group: ${groups.map(one).join('; ')}. Across the page ${pct(facts.bounce)}% of visits leave without a click. Keep the page's content and voice; change what each group meets first and what it is offered.`;
}

// A data view the creator's browser made (the extension's background reads the pack and runs dataView: BROWSER.md, step 3), checked and
// trimmed to dataView's shape before it is kept: its numbers in range, its names short, its labels and follow-up written here again from
// what it holds; where the data comes from is the server's to say (`source`). Else null.
const clip = (s, n) => String(s ?? '').slice(0, n);
const numIn = (v, lo = 0, hi = 1e12) => (v != null && Number.isFinite(+v) && +v >= lo && +v <= hi ? +v : null);
const shareOf = (v) => numIn(v, 0, 1);
const BLOCK = /^[a-z][a-z0-9-]{0,60}$/;
export function dataViewOf(d, source = {}) {
  if (!d || typeof d !== 'object' || !d.facts || typeof d.facts !== 'object') return null;
  const f = d.facts; const views = numIn(f.views); const sampled = numIn(f.sampled); if (views == null || sampled == null) return null;
  const devs = Array.isArray(f.devices) ? f.devices : [];
  const facts = { views: Math.round(views), days: numIn(f.days, 0, 3650), sampled: Math.round(sampled), bounce: shareOf(f.bounce) ?? 0, devices: DEVICES.map((device) => ({ device, share: shareOf(devs.find((x) => x?.device === device)?.share) })) , ...(shareOf(f.unplaced) != null ? { unplaced: shareOf(f.unplaced) } : {}), ...(shareOf(f.unseen) != null ? { unseen: shareOf(f.unseen) } : {}), ...(numIn(f.unread?.files) && numIn(f.unread?.of) ? { unread: { files: Math.round(f.unread.files), of: Math.round(f.unread.of) } } : {}) };
  const links = (Array.isArray(d.flow?.links) ? d.flow.links : []).slice(0, 80).map((l) => ({ source: clip(l?.source, 120), target: clip(l?.target, 120), value: shareOf(l?.value) })).filter((l) => l.source && l.target && l.value);
  // (parts of a whole are kept only when they are one: a list that does not add to 1, or names what is not there, is made again from the links)
  const adds = (l, k) => l.length && Math.abs(l.reduce((a, x) => a + x[k], 0) - 1) <= 0.02; const was = wholesOfLinks(links, source.path);
  const does = ['left', 'clicked', 'went'].map((key) => ({ key, share: shareOf((Array.isArray(f.does) ? f.does : []).find((x) => x?.key === key)?.share) })); const chans = (Array.isArray(f.channels) ? f.channels : []).slice(0, 6).map((x) => ({ name: clip(x?.name, 80), share: shareOf(x?.share) }));
  const told = { does: does.every((x) => x.share != null) && adds(does, 'share') ? does : was.does, channels: chans.every((x) => x.name && x.share != null) && adds(chans, 'share') ? chans : was.channels }; for (const k of ['does', 'channels']) if (told[k].length) facts[k] = told[k];
  const rows = (Array.isArray(d.flow?.paths) ? d.flow.paths : []).slice(0, 260).map((x) => ({ from: clip(x?.from, 120), did: clip(x?.did, 120), to: clip(x?.to, 120), value: shareOf(x?.value), by: clip(x?.by || x?.from, 120) }));
  const paths = rows.every((x) => x.from && x.did && x.to && x.value != null) && adds(rows, 'value') ? rows : null;
  const flow = { nodes: [...new Set(links.flatMap((l) => [l.source, l.target]))], links, ...(paths ? { paths } : {}) };
  const partsOf = (l, keys) => (Array.isArray(l) ? l : []).slice(0, PER_BLOCK).map((x) => ({ ...Object.fromEntries(keys.map(([k, n]) => [k, clip(typeof x?.[k] === 'string' ? x[k] : '', n)])), share: shareOf(x?.share) })).filter((x) => x.share && x[keys[0][0]]);
  // (a block placed on the page carries its place, its words and where it is; a block nobody is recorded to have seen has no saw: null)
  const devOf = (v) => (v && typeof v === 'object' ? Object.fromEntries(DEVICES.filter((dv) => v[dv] && typeof v[dv] === 'object').map((dv) => [dv, { saw: shareOf(v[dv].saw), ...(shareOf(v[dv].saw) != null && shareOf(v[dv].most) > shareOf(v[dv].saw) ? { most: shareOf(v[dv].most) } : {}), clicked: shareOf(v[dv].clicked) ?? 0, sampled: Math.round(numIn(v[dv].sampled) ?? 0) }])) : null);
  const sections = (Array.isArray(d.sections) ? d.sections : []).slice(0, 24).filter((x) => BLOCK.test(x?.block || '')).map((x) => { const at = numIn(x.at, 0, 500); const dev = devOf(x.devices);
    return { block: x.block, ...(at != null ? { at: Math.round(at) } : {}), ...(clip(x.text, 120) ? { text: clip(x.text, 120) } : {}), ...(clip(x.selector, 300) ? { selector: clip(x.selector, 300) } : {}),
      saw: x.saw === null ? null : shareOf(x.saw) ?? 0, ...(x.saw != null && shareOf(x.most) > (shareOf(x.saw) ?? 0) ? { most: shareOf(x.most) } : {}), clicked: shareOf(x.clicked) ?? 0, ...(dev && Object.keys(dev).length ? { devices: dev } : {}),
      ...((t) => (t.length ? { targets: t } : {}))(partsOf(x.targets, [['to', 300], ['text', 80]])), ...((t) => (t.length ? { dead: t } : {}))(partsOf(x.dead, [['part', 60], ['selector', 300], ['text', 80]]).map(({ text, ...y }) => (text ? { part: y.part, selector: y.selector, text, share: y.share } : y))) }; });
  const groups = (Array.isArray(d.groups) ? d.groups : []).slice(0, 3).filter((g) => DEVICES.includes(g?.device) && shareOf(g.share) != null).map((g) => { const channel = clip(g.channel || 'unknown', 80);
    return { key: `${g.device}|${channel}`, device: g.device, channel, share: shareOf(g.share), bounce: shareOf(g.bounce) ?? 0, topBlock: BLOCK.test(g.topBlock || '') ? g.topBlock : null, label: `${g.device === 'mobile' ? 'Phone' : 'Desktop'} visitors from ${channel}` }; });
  return { facts, flow, sections, groups, followUp: followUpOf(groups, facts), source: { domain: clip(source.domain, 160), path: clip(source.path, 300), mapped: !!source.mapped } };
}

// the facts a variant may cite, as plain lines for the agent
// the audiences an audiences skill sized in the creator's browser (skills.mjs): what the run cites as its facts
export const audiencesText = (d) => { const a = d.audiences || []; const f = d.facts || {}; const src = d.source || {};
  return [`Audiences of ${src.domain || 'the page'}${src.path ? src.path : ''} from its real traffic (${d.skill?.id || 'an audiences skill'}${src.start ? `, ${String(src.start).slice(0, 10)} to ${String(src.end || '').slice(0, 10)}` : ''}): ${f.views || '?'} views (${f.sampled || '?'} sampled)${f.didNothing != null ? `; ${pct(f.didNothing)}% did nothing on the page` : ''}.`,
    ...a.map((x) => `- ${x.label}: ${pct(x.share)}% of views (${x.sampled} sampled${x.lowSample ? ', too few to judge' : ''}${x.modelled ? ', estimated' : ''}${x.firstVisitAssumed ? ', an upper bound' : ''})${x.didNothing != null ? `; ${pct(x.didNothing)}% did nothing` : ''}${x.goalRate != null ? `; ${pct(x.goalRate)}% reach its goal${x.goal ? ` (${x.goal})` : ''}` : ''}${x.topClicks?.length ? `; top clicks: ${x.topClicks.slice(0, 4).map((c) => `${c.label} ${pct(c.share)}%`).join(', ')}` : ''}${x.experience ? `; the experience it is for: ${x.experience}` : ''}.`)].join('\n'); };
export const signalsText = (d) => (d?.audiences ? audiencesText(d) : [`${d.facts.views} views${d.facts.days ? ` in ${d.facts.days} days` : ''} (${d.facts.sampled} sampled); ${pct(d.facts.bounce)}% of visits leave without a click; ${d.facts.devices.map((x) => `${x.device} ${x.share == null ? '?' : pct(x.share)}%`).join(', ')}.`,
  `Blocks (share of views that saw it / clicked in it): ${d.sections.map((s) => `${s.block} ${s.saw == null ? '?' : `${pct(s.saw)}%`}/${pct(s.clicked)}%`).join(', ')}.`,
  `Groups worth a variant: ${d.groups.map((g) => `${g.label}: ${pct(g.share)}% of visits, ${pct(g.bounce)}% leave without a click${g.topBlock ? `, most clicks in ${g.topBlock}` : ''}`).join('; ') || 'none stands out'}.`,
  `Flow of visits: ${d.flow.links.slice(0, 14).map((l) => `${l.source} → ${l.target} ${pct(l.value)}%`).join('; ')}.`].join('\n'));
