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
// Stardust — which sites the extension may reach (FEEDBACK F32). At install it holds only the hosts its background reads itself (the usage
// data service, DA and its admin service, GitHub, and the Stardust server the build is made for). Every site is asked for, in the
// extension's own window (access.html), the first time Stardust is used there:
//   Edge Delivery   one grant for *.aem.page, *.aem.live and *.preview.aem.new: every site, branch, version and variant host (a pattern
//                   cannot name part of a host, so one site's hosts cannot be told from another's)
//   any other site  one grant for that origin (a production domain, a reference)
// Without a grant the overlay still comes on a click of the icon (Chrome gives the clicked tab to the extension until the tab leaves the
// site: activeTab), and works on that page. What needs the grant: coming back by itself (a site turned on, a tab Stardust opened, another
// branch's address), looking at drafts in hidden frames, reading the site from the background, a pane beside the page. A no is kept and
// said, never asked again by itself; the options page lists what is granted, gives and removes.
export const EDGE = ['https://*.aem.page/*', 'https://*.aem.live/*', 'https://*.preview.aem.new/*'];
const EDGE_HOST = /(^|\.)(aem\.page|aem\.live|preview\.aem\.new)$/;
// every site, as an earlier version of the extension held it at install: an update keeps it granted, so it is given back once (narrow)
export const EVERY = ['<all_urls>', '*://*/*', 'https://*/*', 'http://*/*'];
const page = (url) => { try { const u = new URL(String(url)); return /^https?:$/.test(u.protocol) ? u : null; } catch { return null; } };
export const isEdge = (url) => { const u = page(url); return !!u && u.protocol === 'https:' && EDGE_HOST.test(u.hostname); };
// the grant a page's site needs: its key (kept when refused), the patterns asked of Chrome, and its name for a person
export function grantOf(url) { const u = page(url); if (!u) return null;
  return isEdge(u.href) ? { key: 'edge', origins: EDGE, name: 'Edge Delivery sites', says: 'every aem.page, aem.live and preview.aem.new address' } : { key: u.origin, origins: [`${u.origin}/*`], name: u.host, says: u.host }; }
// a granted pattern as the options page names it
export const patternName = (p) => (EVERY.includes(p) ? 'Every site' : p.replace(/^https?:\/\//, '').replace(/^\*\./, 'every ').replace(/\/\*$/, ''));

export function createAccess({ api = chrome, fixed = [] } = {}) {
  const own = new Set(fixed);
  const has = async (url) => { const u = page(url); if (!u) return false; return api.permissions.contains({ origins: [`${u.origin}/*`] }).catch(() => false); };
  const refused = async () => (await api.storage.local.get('accessRefused')).accessRefused || {};
  const refuse = async (key) => { const r = await refused(); r[key] = new Date().toISOString(); await api.storage.local.set({ accessRefused: r }); };
  const forget = async (key) => { const r = await refused(); if (key in r) { delete r[key]; await api.storage.local.set({ accessRefused: r }); } };
  // what a page's site still needs before Stardust can work there on its own: nothing (granted), or its grant with whether it was refused
  async function need(url) { const g = grantOf(url); if (!g) return null; if (await has(url)) return null; return { ...g, refused: !!(await refused())[g.key] }; }
  // what is granted beyond the hosts the extension holds from the start, for the options page: Edge Delivery as one line
  async function list() { const all = (await api.permissions.getAll()).origins || []; const rest = all.filter((p) => !own.has(p)); const out = [];
    if (EDGE.every((p) => rest.includes(p))) out.push({ key: 'edge', name: 'Edge Delivery sites', says: 'every aem.page, aem.live and preview.aem.new address', origins: EDGE });
    for (const p of rest) { if (EDGE.includes(p) && out[0]?.key === 'edge') continue; out.push({ key: p, name: patternName(p), says: EVERY.includes(p) ? 'kept from an earlier version of the extension' : '', origins: [p], every: EVERY.includes(p) }); }
    return out; }
  const remove = (origins) => api.permissions.remove({ origins }).catch(() => false);
  // An update from a version that held every site at install keeps every site granted (Chrome keeps what was granted and is still
  // optional). Given back, once, so the person is asked site by site like anyone who installs today; nothing else is touched
  // (once: every site given later in Chrome's own settings is the person's choice, and stays)
  // (a build that holds every site itself, a test's or an earlier one, has nothing to give back and does not count as the once)
  async function narrow() { if (EVERY.some((p) => own.has(p)) || (await api.storage.local.get('accessNarrowed')).accessNarrowed) return []; await api.storage.local.set({ accessNarrowed: true });
    const all = (await api.permissions.getAll()).origins || []; const wide = all.filter((p) => EVERY.includes(p) && !own.has(p)); if (wide.length) await remove(wide); return wide; }
  return { has, need, refuse, forget, refused, list, remove, narrow, grantOf, isEdge }; }
