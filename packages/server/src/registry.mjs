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
// Which page a URL is. Any http(s) page gets an identity from its host and path, so threads, versions and the usage read work everywhere.
// A host may know more about some pages and say so with profiles (createHandler({ profiles })):
//   pages    [{ id, name, match(url) | resolve(url) → page, design?, data?: { design, components, reading, regions, lessons, candidates,
//            catalog, … } (JSON paths the host's assets serve), optel?: { audience, device, prepared }, eds?, … }]
//            the first page whose match(url) is true, or whose resolve(url) returns one, is the page
//   sources  [{ match(url), domain, path?, locales?, hourly?, minDays? }]  a page that reads another site's usage data (a copy of a
//            production page reads the production page's)
//   sites    [{ match: RegExp on the host, site }]                        which site a host belongs to, for the memory across pages
// A page's identity is host-independent: the same page served locally, from a Worker, or seen through the extension is one page.
export const NO_PROFILES = { pages: [], sources: [], sites: [] };
export const profilesOf = (p) => ({ pages: p?.pages || [], sources: p?.sources || [], sites: p?.sites || [] });

export function identify(urlString, profiles = NO_PROFILES) { let u; try { u = new URL(urlString); } catch { return null; }
  for (const p of profilesOf(profiles).pages) { if (p.resolve) { const r = p.resolve(u); if (r) return r; } else if (p.match?.(u)) return p; }
  return null; }
// A page's id is its host and path, cut at 80. The variants of one set differ only after that cut on a site with a long name, so a comment on
// one stood on all of them: there the id goes on with a sum of the whole address. Other long addresses keep the id their data is under.
const sum = (s) => { let a = 0xdeadbeef, b = 0x41c6ce57; for (const ch of s) { const c = ch.codePointAt(0); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); } return ((a ^ (a >>> 16)) >>> 0).toString(36).padStart(7, '0').slice(-7) + ((b ^ (b >>> 16)) >>> 0).toString(36).padStart(7, '0').slice(-3); };
function idOf(whole, path) { const id = whole.replace(/[^a-z0-9]+/gi, '_'); return `u_${id.slice(0, 80)}${id.length > 80 && /\/variants\/set-[a-z0-9]+\/[^/]+$/i.test(path) ? `_${sum(whole)}` : ''}`; }
// the id such a page had before, shared with the others of its set: what was kept under it is read until the page has its own; else null
export const sharedIdOf = (id) => /^(u_[a-z0-9_]{80})_[a-z0-9]{10}$/i.exec(String(id || ''))?.[1] || null;
export function pageFor(urlString, title, profiles = NO_PROFILES) { const known = identify(urlString, profiles); if (known) return known; let u; try { u = new URL(urlString); } catch { return null; }
  if (!/^https?:$/.test(u.protocol)) return null; const path = u.pathname.replace(/\.html$/, '').replace(/\/$/, '') || '/';
  return { id: idOf(u.host + path, path), name: title || `${u.host}${path}`, generic: true, data: {} }; }
