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
export function pageFor(urlString, title, profiles = NO_PROFILES) { const known = identify(urlString, profiles); if (known) return known; let u; try { u = new URL(urlString); } catch { return null; }
  if (!/^https?:$/.test(u.protocol)) return null; const path = u.pathname.replace(/\.html$/, '').replace(/\/$/, '') || '/';
  return { id: `u_${(u.host + path).replace(/[^a-z0-9]+/gi, '_').slice(0, 80)}`, name: title || `${u.host}${path}`, generic: true, data: {} }; }
