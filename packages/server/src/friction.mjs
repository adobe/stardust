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
// Friction (DESIGNER.md, "Friction: Optel read for behaviour"): one page's Optel bundles read for what visitors try and fail to do, as
// findings (findings.mjs, kind friction). Optel records, per click, the element clicked (a selector: `.cards .cards-card-image img`) and where
// it went (its link, else nothing); read per block and part, that gives:
//   nowhere   clicks on a block's parts that go nowhere (no link, no button), while the block's links get fewer of its clicks
//   repeated  the same part clicked three times or more in one view (it seems to promise something it does not do)
//   phones    a target clicked far less on phones than on desktops (a small target, out of thumb reach)
// Consent banners and the site's chrome (header, navigation, footer, dialogs) are left out: noise for a page's design. Parts are named for
// people: words a person sees (the page's own text for the selector, when the browser gives it), the block and the part, never a generated
// class or `undefined` (the click naming of skills.mjs). Plain JavaScript: run in the creator's browser (the extension's background) on the
// bundles it reads with the key it holds, and in Node by the tests.
//   frictionOf(bundles, { page: { domain, path }, days }) → { views, sampled, groups: [{ kind, block, part, selector, … }], selectors }
//   frictionOfPack(pack, { page, index }) → the same, from the page's one read, placed on the page's own blocks (index: place.mjs)
//   frictionFindings(read, { names: { selector: text } }) → findings, checked (findingOf), the strongest first
import * as optel from './vendor/optel-client.js';
import { blockOfSource } from './signals.mjs';
import { clickOk } from './skills.mjs';
import { findingOf, findingId } from './findings.mjs';
import { placerOf, linkKey, CHROME } from './place.mjs';

export const SOURCE_ID = 'optel-friction';
// the fewest sampled views behind a finding (fewer: too few to say anything)
export const MIN_SAMPLED = 8;
// a part's clicks that go nowhere, as a share of its block's clicks, worth saying
const NOWHERE_SHARE = 0.15;
const CHROME_TAG = /^(header|nav|footer|dialog|aside)\b/;
const CONSENT = /consent|cookie|onetrust|truste|didomi|usercentrics|cookiebot|gdpr|privacy-?banner|#ens\b/i;
const MEDIA = /\.(png|jpe?g|gif|webp|avif|svg|mp4|webm|mov)(\?|#|$)|\/media_[0-9a-f]+/i;
const pct = (x) => Math.round(x * 100);

// the block a click is in, else null (no block, or the site's chrome): a region named by an id a person could read (`#hero-section .arrow`,
// not `#container-1dcd066dbd`), else the first class of its selector, as the data view reads it
export function blockOf(source) { const s = String(source || '').trim(); if (!s || CHROME_TAG.test(s) || CONSENT.test(s)) return null;
  const id = /^#([a-z][\w-]*)$/i.exec(s.split(/\s+/)[0])?.[1]; if (id && !GENERATED.test(id) && s.includes(' ')) return blockOfSource(`.${id.toLowerCase()}`);
  return blockOfSource(s); }
// the part of the block a click hit, in words: its element (a picture, a link, a button, a heading) or its class without the block's name
const TAGS = { img: 'picture', picture: 'picture', video: 'video', a: 'link', button: 'button', form: 'form', input: 'field', select: 'field', textarea: 'field', h1: 'heading', h2: 'heading', h3: 'heading', h4: 'heading', h5: 'heading', h6: 'heading', p: 'text', span: 'text' };
const GENERATED = /^(sc|css|jsx|emotion)-[a-z0-9]+$|[0-9a-f]{6,}|\d{3,}/i;
export function partOf(source, block) { const last = String(source || '').trim().split(/\s+/).pop() || ''; const tag = /^([a-z][a-z0-9]*)/i.exec(last)?.[1]?.toLowerCase();
  if (tag && TAGS[tag]) return TAGS[tag];
  const cls = (/\.([a-z][\w-]*)/i.exec(last)?.[1] || '').toLowerCase(); if (/^h[1-6]$/.test(cls)) return 'heading'; if (!cls || GENERATED.test(cls) || cls === block) return block ? 'the block itself' : null;
  const words = cls.replace(new RegExp(`^${String(block || '').replace(/[-]/g, '\\-')}[-_]*`), '').split(/[-_]+/).filter((w) => w && !/^(wrapper|container|inner|outer|content|item|el|elem)$/.test(w));
  const said = words.join(' ').replace(/\bimage\b/, 'picture').replace(/\bimg\b/, 'picture').replace(/\btitle\b/, 'title').trim(); return said || 'the block itself'; }
// a click that goes nowhere: no link and no button (classifyClick's dead), or a picture whose only target is itself
export const goesNowhere = (e, pageUrl) => { const k = optel.classifyClick(e, pageUrl); return k === 'dead' || (k === 'media' && (!e.target || MEDIA.test(e.target))); };
const nowhere = goesNowhere;

// The views friction is read from, whatever they came as: { w, dev, clicks: [{ src, target, dead }] }, consent clicks left out.
//   from bundles (a site-wide read, a block's evidence), each click as Optel recorded it
//   from a page's pack (optel-pack.mjs: the one read of all its visits, both devices), whose click targets carry no host any more
const viewsOfBundles = (bundles, pageUrl) => (bundles || []).filter(optel.isHumanView).map((b) => ({ w: b.weight || 0, dev: optel.device(b), url: b.url,
  clicks: optel.events(b, 'click').map((e) => ({ src: String(e.source || '').trim(), target: e.target ? String(e.target) : '', dead: nowhere(e, pageUrl) })).filter((c) => !optel.classifyConsent(c.src)) }));
const viewsOfPack = (pack, pageUrl) => ['mobile', 'desktop'].flatMap((dev) => { const d = pack?.byDevice?.[dev]; const D = d?.dict || []; const abs = (t) => (t && t.startsWith('/') && pack.domain ? `https://${pack.domain}${t}` : t);
  return (d?.views || []).map((r) => ({ w: r.w || 0, dev, clicks: (r.c || []).filter((c) => !c[2]).map(([si, ti]) => { const src = String(D[si] || '').trim(); const target = String(D[ti] || '');
    return { src, target, dead: nowhere({ source: src, target: abs(target) }, pageUrl) }; }) })); });

// one page's bundles read for friction: per block and part, who clicked where, weighted as Optel weighs them
export function frictionOf(bundles, { page = {}, days = null } = {}) { const pageUrl = page.domain ? `https://${page.domain}${page.path || '/'}` : ''; return readFriction(viewsOfBundles(bundles, pageUrl), { page, days }); }
// the same read on a page's pack, placed on the page's own blocks when the browser lists them (index: place.mjs pageIndexOf): a click is in
// the block of the page that carries what was clicked, named by its words there; a click that cannot be placed is left out
export function frictionOfPack(pack, { page = {}, index = null } = {}) { const at = { domain: page.domain || pack?.domain || '', path: page.path || pack?.path || '/' }; const pageUrl = at.domain ? `https://${at.domain}${at.path}` : '';
  return readFriction(viewsOfPack(pack, pageUrl), { page: at, days: pack?.days || null, placer: index?.blocks?.length ? placerOf(index, { path: at.path }) : null }); }
// Several pages' views read together (a block's evidence across a site, block-evidence.mjs): placerFor(view) gives the placer of the page
// that view was on (view.url), when that page's own blocks are known. Its clicks are then placed on those blocks, the blocks summed by name
// across the pages and a part by what was clicked (one that cannot be placed is left out, as on one page); a view of a page whose blocks
// are not known is read by its selector's own names, as frictionOf reads it. limit: how many groups, the strongest first
export function frictionOfPages(bundles, { page = {}, days = null, placerFor = null, limit = 12 } = {}) { const pageUrl = page.domain ? `https://${page.domain}${page.path || '/'}` : '';
  return readFriction(viewsOfBundles(bundles, pageUrl), { page, days, placer: typeof placerFor === 'function' ? placerFor : null, limit }); }
function readFriction(views, { page = {}, days = null, placer = null, limit = 12 } = {}) {
  const per = typeof placer === 'function'; // (a placer for each view's own page)
  const W = views.reduce((a, v) => a + v.w, 0) || 0;
  const byDevice = { mobile: 0, desktop: 0 }; for (const v of views) if (v.dev in byDevice) byDevice[v.dev] += v.w;
  const parts = new Map(); const blocks = new Map();
  const at = (m, k, mk) => { if (!m.has(k)) m.set(k, mk()); return m.get(k); };
  for (const v of views) { const w = v.w; const dev = v.dev; const seenPart = new Set(); const seenBlock = new Set(); const counts = new Map(); const pl = per ? placer(v) : placer;
    for (const c of v.clicks) { const src = c.src; let block; let bk0; let key; let on = null; let text = '';
      // (placed: the block is one of the page's own, a part is one thing clicked there, a link by where it goes)
      if (pl && per) { const p = pl.click(src, c.target); if (!p || p === CHROME) continue; const b = pl.blocks[p.i]; block = b.block; bk0 = `=${block}`; on = { text: '', selector: '' }; text = p.text; key = `${bk0}\u0000${src}`; }
      else if (pl) { const p = pl.click(src, c.target); if (!p || p === CHROME) continue; const b = pl.blocks[p.i]; block = b.block; bk0 = `#${p.i}`; on = { text: b.text, selector: b.selector }; text = p.text; key = `${bk0}\u0000${src}\u0000${c.dead ? '' : linkKey(c.target)}`; }
      else { block = blockOf(src); if (!block) continue; bk0 = block; key = `${block}\u0000${src}`; }
      const part = partOf(src, block); const dead = c.dead;
      counts.set(key, (counts.get(key) || 0) + 1);
      const bk = at(blocks, bk0, () => ({ block, clicks: 0, dead: 0, linked: 0, views: 0, sampled: 0, mobile: 0, mobileSampled: 0 })); bk.clicks += w; if (dead) bk.dead += w; else bk.linked += w;
      if (dev === 'mobile') bk.mobile += w;
      if (!seenBlock.has(bk0)) { seenBlock.add(bk0); bk.views += w; bk.sampled += 1; if (dev === 'mobile') bk.mobileSampled += 1; }
      const pt = at(parts, key, () => ({ block, bk0, part, selector: src, on, text, clicks: 0, dead: 0, views: 0, sampled: 0, repeated: 0, repeatedSampled: 0, dev: { mobile: 0, desktop: 0 }, mobileOk: 0, target: '' })); pt.clicks += w; if (dead) pt.dead += w; else { if (!pt.target && c.target) pt.target = String(c.target); if (dev === 'mobile') pt.mobileOk += w; }
      if (!seenPart.has(key)) { seenPart.add(key); pt.views += w; pt.sampled += 1; if (dev in pt.dev) pt.dev[dev] += w; } }
    for (const [key, n] of counts) if (n >= 3) { const pt = parts.get(key); pt.repeated += w; pt.repeatedSampled += 1; } }
  const groups = [];
  for (const pt of parts.values()) { const bk = blocks.get(pt.bk0); if (!bk?.clicks) continue;
    // (a placed part says which block of the page it is in, and the words clicked)
    const more = pt.on ? { on: pt.on, ...(pt.text ? { text: pt.text } : {}), ...(pt.target && !per ? { to: linkKey(pt.target) } : {}) } : {};
    // nowhere: a part whose clicks go nowhere, a good share of its block's clicks
    if (pt.dead && pt.sampled >= MIN_SAMPLED && pt.dead / bk.clicks >= NOWHERE_SHARE) groups.push({ kind: 'nowhere', block: pt.block, part: pt.part, selector: pt.selector, ...more, share: +(pt.dead / bk.clicks).toFixed(3), views: +(pt.views / (W || 1)).toFixed(3), sampled: pt.sampled, blockLinked: +(bk.linked / bk.clicks).toFixed(3), blockSampled: bk.sampled });
    // repeated: views that click the same part three times or more, of the views that click it
    if (pt.repeatedSampled >= Math.max(3, Math.ceil(MIN_SAMPLED / 2)) && pt.repeated / (pt.views || 1) >= 0.2) groups.push({ kind: 'repeated', block: pt.block, part: pt.part, selector: pt.selector, ...more, share: +(pt.repeated / pt.views).toFixed(3), sampled: pt.sampled, repeatedSampled: pt.repeatedSampled });
    // phones: a working target clicked by far fewer of the views on phones than on desktops
    if (!pt.dead && byDevice.mobile && byDevice.desktop && pt.sampled >= MIN_SAMPLED) { const m = pt.dev.mobile / byDevice.mobile, d = pt.dev.desktop / byDevice.desktop;
      // (its measure: the share of the block's clicks on phones that reach it, measures.mjs clicks-to)
      if (d >= 0.03 && m <= d / 2) groups.push({ kind: 'phones', block: pt.block, part: pt.part, selector: pt.selector, ...more, mobile: +m.toFixed(3), desktop: +d.toFixed(3), sampled: pt.sampled, target: pt.target,
        reached: bk.mobile ? +(pt.mobileOk / bk.mobile).toFixed(3) : null, blockMobileSampled: bk.mobileSampled }); } }
  const rank = (g) => (g.kind === 'nowhere' ? g.share * (g.views || 0.01) : g.kind === 'repeated' ? g.share * 0.5 : (g.desktop - g.mobile));
  groups.sort((a, b) => rank(b) - rank(a));
  return { page: { domain: page.domain || '', path: page.path || '/' }, days, views: Math.round(W), sampled: views.length, placed: !!placer, groups: groups.slice(0, limit), selectors: [...new Set(groups.slice(0, limit).map((g) => g.selector))] };
}

// a part as a person says it: the words the page shows for it (from the browser, when given), its part and its block
export function partLabel(g, names = {}) { const text = String(g.text || names?.[g.selector] || '').replace(/\s+/g, ' ').trim().slice(0, 60);
  const said = g.part === 'the block itself' ? `the ${g.block} block` : `the ${g.part} in the ${g.block} block`; return text && clickOk(text) ? `"${text}" (${said})` : said; }
const where = (path) => { try { return new URL(path).pathname; } catch { return String(path || '').split(/[?#]/)[0]; } };

// the read as findings, each checked; the selector kept for the agent (where.selector), the label for people
export function frictionFindings(read, { names = {}, at = '' } = {}) {
  if (!read?.groups?.length) return [];
  const source = { kind: 'optel', id: SOURCE_ID, at: String(at || '').slice(0, 10), ...(read.days ? { days: read.days } : {}) };
  const page = read.page || {}; const base = { site: page.domain || undefined, page: page.path || '/' };
  const id = (...p) => findingId('optel', SOURCE_ID, page.domain, page.path, ...p);
  // (a part placed on the page's own block: where it is there, the block's words; its probe finds it by its block and part, the recorded
  // selector being another page's markup)
  const out = read.groups.map((g) => { const label = partLabel(g, names); const w = g.on ? { ...base, block: g.block, text: g.on.text || undefined, part: g.part, selector: g.on.selector || undefined } : { ...base, block: g.block, part: g.part, selector: g.selector };
    const locate = g.on ? { block: g.block, part: g.part } : { block: g.block, part: g.part, selector: g.selector }; const key = g.on ? [g.selector, g.block, g.to || ''] : [g.selector];
    if (g.kind === 'nowhere') return { id: id('nowhere', ...key), source, kind: 'friction', where: w, strength: 'measured',
      says: `Visitors click ${label} and nothing happens: ${pct(g.share)}% of the ${g.block} block's clicks go nowhere there${g.blockLinked < 0.5 ? `, while ${pct(g.blockLinked)}% reach a link or button` : ''}.`,
      numbers: [{ name: 'clicks that go nowhere', label, value: g.share, of: `the ${g.block} block's clicks`, sampled: g.sampled }, { name: 'clicks that reach a link or button', value: g.blockLinked, of: `the ${g.block} block's clicks`, sampled: g.blockSampled }],
      measure: { kind: 'nowhere', locate, target: label, now: g.share, sampled: g.blockSampled } };
    if (g.kind === 'repeated') return { id: id('repeated', ...key), source, kind: 'friction', where: w, strength: 'measured',
      says: `Visitors click ${label} again and again: ${pct(g.share)}% of the views that click it click it three times or more.`,
      numbers: [{ name: 'repeated clicks', label, value: g.share, of: 'the views that click it', sampled: g.repeatedSampled }] };
    return { id: id('phones', ...key), source, kind: 'friction', where: w, strength: 'measured', who: { label: 'Visitors on phones', device: 'mobile' },
      says: `On phones ${label}${g.target ? ` (to ${where(g.target)})` : ''} is clicked by ${pct(g.mobile)}% of views, on desktops by ${pct(g.desktop)}%: a small target, or out of reach.`,
      numbers: [{ name: 'clicked on phones', label, value: g.mobile, of: 'views on phones', sampled: g.sampled }, { name: 'clicked on desktops', label, value: g.desktop, of: 'views on desktops', sampled: g.sampled }],
      measure: { kind: 'clicks-to', locate, target: label, device: 'mobile', ...(g.reached != null ? { now: g.reached, sampled: g.blockMobileSampled } : {}) } }; });
  return out.map(findingOf).filter((f) => !f.error);
}
