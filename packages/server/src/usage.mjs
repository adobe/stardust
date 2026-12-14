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
// How a site writes its blocks (GENERATION.md, "thin contracts"): read from its own pages' authored markup (.plain.html; structure and looks,
// a little text), so Stardust writes a block the way the site does: with the looks it uses, rows as its pages have them. Per block: how many
// times each combination of looks is used, and an example or two of each, shortened. Pages are found by the site's index, else its sitemap,
// else by following its links from the page, its navigation and its footer (a site copied without an index). Kept a day per site.

const SKIP = new Set(['section-metadata', 'metadata', 'library-metadata']);
const MAX_PAGES = 60;
const short = (html) => html.replace(/<picture>[\s\S]*?<\/picture>/g, '<picture>…</picture>').replace(/>([^<]{60})[^<]+</g, '>$1…<').replace(/\s+/g, ' ').trim();

// every block in a page's markup: its classes, and its outer markup (the div up to its matching close)
export function blocksIn(html) {
  const out = []; const re = /<div class="([a-z0-9][a-z0-9 -]*)">/g; let m;
  while ((m = re.exec(html))) { const cls = m[1].split(/\s+/).filter(Boolean); if (SKIP.has(cls[0])) continue; let depth = 0, end = -1; const tag = /<(\/?)div\b[^>]*>/g; tag.lastIndex = m.index;
    for (let t; (t = tag.exec(html));) { if (!t[1]) depth += 1; else { depth -= 1; if (!depth) { end = t.index + t[0].length; break; } } }
    if (end > 0) out.push({ name: cls[0], looks: cls.slice(1).sort(), html: html.slice(m.index, end) }); }
  return out;
}

// the usage, from a list of pages' markup: { block: { total, combos: { 'look a' | '': count }, examples: { combo: [markup…] } } }
export function usageOf(pages) {
  const u = {}; for (const html of pages) for (const b of blocksIn(html)) { const x = u[b.name] ||= { total: 0, combos: {}, examples: {} }; const k = b.looks.join(' ');
    x.total += 1; x.combos[k] = (x.combos[k] || 0) + 1; const ex = x.examples[k] ||= []; if (ex.length < 2 && b.html.length < 20000) ex.push(short(b.html).slice(0, 2500)); }
  return u;
}

// a block written in a way the site never writes it (it uses the block at least 3 times, never with these looks): what to say, else null
export function offPattern(usage, name, looks) {
  const x = usage?.[name]; if (!x || x.total < 3) return null; const k = [...looks].sort().join(' '); if (x.combos[k]) return null;
  const known = new Set(Object.keys(x.combos).flatMap((c) => c.split(' ')).filter(Boolean)); const odd = looks.filter((l) => !known.has(l));
  const used = Object.entries(x.combos).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([c, n]) => `${c || '(no look)'} ${n}`).join(', ');
  return `${name}${looks.length ? ` with ${looks.join(' ')}` : ' without a look'}: this site never writes it so${odd.length ? ` (${odd.join(', ')} is no look of it)` : ''}; it uses ${used}. Write it as read_block_examples("${name}") shows.`;
}

// the site's pages, found and read (60 at most, four at a time)
export async function readUsage({ origin, path = '/', fetch: get = globalThis.fetch }) {
  const plain = (p) => `${origin}${p === '/' ? '/index' : p.replace(/\/$/, '').replace(/\.html$/, '')}.plain.html`;
  const text = async (u) => { try { const r = await get(u, { signal: AbortSignal.timeout(8000) }); return r.ok ? r.text() : null; } catch { return null; } };
  let paths = [];
  const qi = await text(`${origin}/query-index.json?limit=500`); if (qi) { try { paths = (JSON.parse(qi).data || []).map((r) => r.path).filter((p) => typeof p === 'string'); } catch {} }
  if (!paths.length) { const sm = await text(`${origin}/sitemap.xml`); if (sm) paths = [...sm.matchAll(/<loc>([^<]+)<\/loc>/g)].map((x) => { try { const u = new URL(x[1]); return u.origin === origin ? u.pathname : null; } catch { return null; } }).filter(Boolean); }
  const pages = []; const seen = new Set();
  if (paths.length) { const pick = paths.filter((p) => !/^\/(nav|footer|fragments)\b/.test(p)).slice(0, MAX_PAGES);
    for (let i = 0; i < pick.length; i += 4) { const got = await Promise.all(pick.slice(i, i + 4).map((p) => text(plain(p)))); pages.push(...got.filter(Boolean)); } }
  else { // follow the links: the page, its navigation and footer, then what they link to, breadth first
    const queue = [path, '/nav', '/footer'];
    while (queue.length && pages.length < MAX_PAGES) { const batch = queue.splice(0, 4).filter((p) => !seen.has(p)); batch.forEach((p) => seen.add(p)); if (!batch.length) continue;
      const got = await Promise.all(batch.map((p) => text(plain(p))));
      for (const h of got) { if (!h) continue; pages.push(h); for (const m of h.matchAll(/href="([^"#?]+)"/g)) { let p; try { const u = new URL(m[1], origin); if (u.origin !== origin) continue; p = u.pathname.replace(/\.html$/, ''); } catch { continue; }
        if (/\.[a-z0-9]{2,5}$/i.test(p) || seen.has(p) || queue.includes(p)) continue; queue.push(p); } } } }
  return { pages: pages.length, usage: usageOf(pages), at: new Date().toISOString() };
}

// the usage of a page's site, from the store when read in the last day
export async function siteUsage(ctx, site, origin, path, { fetch: get } = {}) {
  const key = `blockusage:${site}`; const had = await ctx.store.get(key); if (had?.usage && Date.now() - Date.parse(had.at) < 86400e3) return had;
  const fresh = await readUsage({ origin, path, ...(get ? { fetch: get } : {}) }); if (fresh.pages) await ctx.store.put(key, fresh); return fresh;
}

// what the agent reads: how the site uses one block, with its examples
export function examplesText(usage, name) {
  const x = usage?.[name]; if (!x) return `This site's pages do not use ${name} (as far as its pages read).`;
  const combos = Object.entries(x.combos).sort((a, b) => b[1] - a[1]);
  return `On this site ${name} is used ${x.total} times: ${combos.map(([c, n]) => `${c || '(no look)'} ${n}`).join(', ')}.${x.combos[''] ? '' : ` It is never written without a look.`}\nExamples as its pages write it (text shortened):\n${combos.slice(0, 4).flatMap(([c]) => (x.examples[c] || []).slice(0, 1).map((h) => `- ${c || '(no look)'}:\n${h}`)).join('\n')}`;
}
// for the request: every block's looks in one line each
export const usageText = (usage) => Object.entries(usage || {}).sort((a, b) => b[1].total - a[1].total).slice(0, 40).map(([n, x]) => `${n} (${x.total}): ${Object.entries(x.combos).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([c, k]) => `${c || '(no look)'} ${k}`).join(', ')}`).join('\n');
