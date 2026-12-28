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
// Stardust — usage data keys, in the browser first. A site's usage data key is a company's secret: it is entered in the extension's own page
// (key.html: never in a site's page, whose scripts could read it), kept here in chrome.storage.local per production domain, and used by the
// background's reads (ops.js). The server never hands a key out; a person may share one with everyone on a site, and then the server keeps
// a copy it reads with itself (key.js sends it).
// Kept beside the keys, per site: where its pages' data comes from ("Data from": the production domain a copy stands for, and the
// production path of each page that named one), sent with the reads, so a copy needs no profile on the server.
//   optelKeys  { <domain>: { key, at } }
//   optelFrom  { <site>: { domain, paths: { <the page's path>: <its production path> } } }     (a site: eds-url.mjs siteKey)
export const DOMAIN = /^(?=.{3,253}$)[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/i;
export const KEY = /^[A-Za-z0-9-]{20,80}$/;
export const PATH = /^\/[^\s?#]{0,300}$/;
// an address a site is built or previewed at (Edge Delivery's own hosts, this computer): not the one its visitors use, so its data is
// almost always under another domain
export const notLive = (host) => /(^|\.)((aem|hlx)\.(page|live)|preview\.aem\.new|localhost)$|^127\.0\.0\.1$/i.test(String(host || ''));
// what a person gives as the live site: a domain, or an address copied from the browser, which says the page's path too. { domain, path }
export function liveOf(text) { const t = String(text || '').trim(); const bare = t.replace(/^https?:\/\//i, '').split(/[/?#]/)[0].replace(/:\d+$/, '').toLowerCase();
  let path = null; if (/^https?:\/\//i.test(t) || /^[^/?#]+\/./.test(t)) { try { path = new URL(/^https?:/i.test(t) ? t : `https://${t}`).pathname; } catch { /* not an address */ } }
  return { domain: bare, path: path === '/' ? null : path }; } // (a site's front page says nothing of this page's path)

export function createKeys({ storage, siteKey, normalizePath = (p) => p, now = () => Date.now() }) {
  const local = storage.local;
  const all = async (name) => { const { [name]: v } = await local.get(name); return v && typeof v === 'object' ? v : {}; };
  // a page's own path, as its data is read: no .html, no trailing index
  const own = (url) => normalizePath(new URL(url).pathname).replace(/\.html$/, '');
  // ---------- the keys ----------
  const keys = () => all('optelKeys');
  const keyOf = async (domain) => { const k = (await keys())[String(domain || '').toLowerCase()]?.key; return typeof k === 'string' && KEY.test(k) ? k : null; };
  async function setKey(domain, key) { const d = String(domain || '').toLowerCase(); if (!DOMAIN.test(d) || !KEY.test(String(key || ''))) throw new Error('That does not look like a usage data key.');
    await local.set({ optelKeys: { ...(await keys()), [d]: { key: String(key), at: new Date(now()).toISOString() } } }); }
  async function dropKey(domain) { const k = { ...(await keys()) }; delete k[String(domain || '').toLowerCase()]; await local.set({ optelKeys: k }); }
  // ---------- where a site's pages read their data ----------
  const froms = () => all('optelFrom');
  // this page's: { domain, path } when its site has one kept, else null (its own host and path)
  async function fromOf(url) { const site = siteKey(url); const rec = site ? (await froms())[site] : null; if (!rec || !DOMAIN.test(String(rec.domain || ''))) return null;
    const p = own(url); const to = rec.paths?.[p]; return { domain: rec.domain, path: typeof to === 'string' && PATH.test(to) ? to : p }; }
  // kept for this page's site: its domain, and this page's production path when it is not its own; null: the site reads its own host again
  async function setFrom(url, from) { const site = siteKey(url); if (!site) throw new Error('Not a page.'); const all0 = { ...(await froms()) };
    if (!from) { delete all0[site]; await local.set({ optelFrom: all0 }); return null; }
    const domain = String(from.domain || '').toLowerCase(); const path = normalizePath(String(from.path || '')).replace(/\.html$/, ''); if (!DOMAIN.test(domain) || !PATH.test(path)) throw new Error('Say the production domain and the page\'s path there.');
    const p = own(url); const had = all0[site]?.domain === domain ? all0[site].paths || {} : {}; const paths = { ...had }; if (path === p) delete paths[p]; else paths[p] = path;
    // (a site reading its own host at its own paths needs nothing kept)
    if (domain === new URL(url).hostname.toLowerCase() && !Object.keys(paths).length) { delete all0[site]; await local.set({ optelFrom: all0 }); return null; }
    all0[site] = { domain, paths }; await local.set({ optelFrom: all0 }); return { domain, path }; }
  const dropFrom = async (site) => { const f = { ...(await froms()) }; delete f[site]; await local.set({ optelFrom: f }); };
  return { keys, keyOf, setKey, dropKey, froms, fromOf, setFrom, dropFrom };
}
