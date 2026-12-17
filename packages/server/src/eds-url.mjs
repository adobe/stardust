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
// An Edge Delivery Services page's site from its preview or live host: <ref>--<site>--<org>.aem.page|live → { ref, site, org, doc }. A site
// behind a login, previewed through its login proxy (<ref>--<site>--<org>.preview.aem.new), is the same site: { …, proxy: its origin }.
export function edsOf(url) { let u; try { u = new URL(url); } catch { return null; }
  const m = /^([a-z0-9-]+)--([a-z0-9-]+)--([a-z0-9-]+)\.(aem\.page|aem\.live|preview\.aem\.new)$/.exec(u.hostname); if (!m) return null;
  const doc = u.pathname.endsWith('/') ? `${u.pathname}index` : u.pathname.replace(/\.html$/, '');
  return { ref: m[1], site: m[2], org: m[3], doc, ...(m[4] === 'preview.aem.new' ? { proxy: u.origin } : {}) }; }
// the site's preview address, as its documents name its pictures (never a proxy's, which the pipeline cannot read)
export const previewOrigin = (url) => { const e = edsOf(url); return e ? `https://${e.ref}--${e.site}--${e.org}.aem.page` : null; };
// The site a page belongs to, as one key: an Edge Delivery site by its repository (eds:<org>/<site>: every branch of it, on .aem.page,
// .aem.live and its login proxy), any other page by its origin; null for an address that is not a web page's. What a person turns on, or a
// tab may ask about, is a site in this sense
export const siteKey = (url) => { const e = edsOf(url); if (e) return `eds:${e.org}/${e.site}`; try { const u = new URL(url); return /^https?:$/.test(u.protocol) ? u.origin : null; } catch { return null; } };
