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
// Stardust — the gate: where the overlay may be, and what a page may ask of the server through it. The overlay runs in the page's own world,
// so every script of a page that has it can drive it and the bridge. Three rules keep that to the page's own site:
//   1. A page never starts the overlay. It comes on the person's click on the toolbar icon, on a site they turned on ("Always on this site",
//      kept here, in chrome.storage.local, where no page can write), or in a tab the background itself opened or sent on (a mark it keeps in
//      chrome.storage.session: never anything in the address or the page). A mark is for one site: a tab that goes to another site loses it.
//      And where it comes, nothing starts before the bridge has asked for its own document and got a yes (hello, below).
//   2. What a page asks of the server is about its own site: a request that names another site's address is refused here.
//   3. What is the person's own across sites (everything Stardust remembers of them: to see, export or delete) is asked from the extension's
//      own pages only, never for a page.
// A site is an Edge Delivery repository (every branch, .aem.page and .aem.live) or, for any other page, its origin (eds-url.mjs siteKey).

// the routes a page never gets through the bridge (rule 3), by their path under the server's address
export const PERSONAL = new Set(['/api/memory/mine', '/api/memory/forget', '/api/memory/export']);
export const NOT_FOR_PAGES = 'That is asked from Stardust\'s own page, not from a site: open the extension\'s options.';
export const OTHER_SITE = 'Only for the page\'s own site.';
// What a delete of everything of a person's left, for the options page to say after the counts, in the server's own words (memory/forget's
// answers, one a call): what stays (kept.named: under a space named in an address; kept.uploads: uploads that are not theirs alone) and
// what the server could not look at (note: its store's listing was cut, or cannot list). Each line once. → { stays: [text], unseen: [text] }
export function deleteLeft(answers) { const stays = new Set(); const unseen = new Set(); const text = (v) => typeof v === 'string' && v.length > 0;
  for (const r of Array.isArray(answers) ? answers : []) { for (const k of ['named', 'uploads']) if (text(r?.kept?.[k])) stays.add(r.kept[k]); if (text(r?.note)) unseen.add(r.note); }
  return { stays: [...stays], unseen: [...unseen] }; }
// The first line after a delete of everything when something stays: what was deleted and what was not, in one sentence. What stays is
// said by the lead of each of the server's lines (up to its first colon or full stop); a line that is not text is left out. sites: what
// they wrote to sites was removed too. → the sentence
export function staysSaid(stays, { sites = false } = {}) { const lead = (t) => { const s = typeof t === 'string' ? t.split(/[:.]/)[0].trim() : ''; return s ? s[0].toLowerCase() + s.slice(1) : ''; };
  const what = (Array.isArray(stays) ? stays : []).map(lead).filter(Boolean);
  return `${sites ? 'What you wrote to sites is removed as said below, and what' : 'What'} Stardust holds of you is deleted, except: ${what.join('; ')}. You are signed out.`; }
// a page on this computer (a site's own development server) may name the page it stands for, as the local server takes such a page's word
const LOCAL = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;

// a site's name as a person reads it: an Edge Delivery site by its repository, another by its host
export const siteLabel = (site) => { const s = String(site || ''); if (s.startsWith('eds:')) return s.slice(4); try { return new URL(s).host; } catch { return s; } };

export function createGate({ storage, siteKey, now = () => Date.now() }) {
  const local = storage.local; const session = storage.session;
  const onKey = (tabId) => `on:${tabId}`; const goKey = (tabId) => `go:${tabId}`;
  const siteOf = (url) => (typeof url === 'string' && url ? siteKey(url) : null);

  // ---------- the sites the person turned on ----------
  const always = async () => { const { always: a } = await local.get('always'); return a && typeof a === 'object' ? a : {}; };
  const isAlways = async (site) => !!site && Object.hasOwn(await always(), site);
  async function setAlways(site, on) { if (!site) return false; const a = { ...(await always()) }; if (on) a[site] = { at: new Date(now()).toISOString() }; else delete a[site]; await local.set({ always: a }); return !!on; }

  // ---------- a tab's mark: the overlay is on it, for one site ----------
  // (a mark without a site, as a test or an older build leaves it, takes the site of the page it first meets)
  async function markOf(tabId) { const k = onKey(tabId); const { [k]: m } = await session.get(k); return m === true ? { site: null } : m && typeof m === 'object' ? m : null; }
  const mark = async (tabId, site) => { if (site) await session.set({ [onKey(tabId)]: { site } }); };
  const unmark = (tabId) => session.remove([onKey(tabId), goKey(tabId)]);
  // the tab is about to show another address with the overlay (the background opened it there, or sent it on): good once, for that site, a minute
  const pass = async (tabId, site, opts = {}) => { if (site) await session.set({ [goKey(tabId)]: { site, until: now() + 60e3, opts } }); };

  // A page has loaded in a tab (or its content script asks): does the overlay come? { opts } when it does (the options its opener left for
  // it), null when it does not. The mark follows: kept for its own site, taken for a site turned on or a pass, dropped anywhere else
  async function wants(tabId, url) { const site = siteOf(url); if (tabId == null) return null; const gk = goKey(tabId);
    const { [gk]: go } = await session.get(gk);
    if (go && site && go.site === site && go.until > now()) { await session.remove(gk); await mark(tabId, site); return { opts: go.opts || {} }; }
    const m = await markOf(tabId);
    if (m && site && (m.site === site || m.site === null)) { if (m.site === null) await mark(tabId, site); return { opts: {} }; }
    if (site && await isAlways(site)) { await mark(tabId, site); return { opts: {} }; }
    if (m) await session.remove(onKey(tabId));
    return null; }
  // the site a tab's overlay is on: its mark's, else its address's
  const tabSite = async (tabId, tabUrl) => (await markOf(tabId))?.site || siteOf(tabUrl);
  // a frame of a tab (the wall's): the overlay only where it shows the tab's own site. A site the person turned on gets it in its own tabs
  async function frameOk(tabId, tabUrl, frameUrl) { const f = siteOf(frameUrl); return !!f && f === await tabSite(tabId, tabUrl); }

  // ---------- the bridge's question ----------
  // The bridge asks the background, when it starts in a document, whether that document may have the overlay (bridge.js: the hello), and
  // nothing starts or passes there before a yes. The answer is for the document that asks, by what the browser says of it (its tab, its
  // frame, its own address: url), never by anything a page says: a tab's top document on a tab marked for its site, on a site the person
  // turned on, or where the background starts the overlay now (below); a frame where it shows the tab's own site (frameOk). Asking keeps
  // and drops nothing: the tab's mark and its pass are as they were
  async function hello({ tabId, tabUrl = '', url, frameId = 0 }) { const site = siteOf(url); if (tabId == null || !site) return false;
    if (frameId) return frameOk(tabId, tabUrl, url);
    const s = starts.get(tabId); if (s && s.until <= now()) starts.delete(tabId); else if (s && s.site === site) return true;
    const m = await markOf(tabId); return (!!m && (m.site === site || m.site === null)) || isAlways(site); }
  // the background starts the overlay on a tab's page without a mark (the icon's click, a pane of a split, a reference opened beside the
  // page): for the site of the address it started it on, for the moment the start takes; kept in memory only
  const starts = new Map(); const starting = (tabId, url) => { const site = siteOf(url); if (tabId != null && site) starts.set(tabId, { site, until: now() + 30e3 }); };

  // ---------- what a page may ask of the server ----------
  // the site a sender stands for: its own; a hosted copy on the server's own origin (/s/<host>/…) stands for that host
  function senderSite(senderUrl, api) { let u; try { u = new URL(senderUrl); } catch { return null; }
    if (api) { try { const a = new URL(api); const m = u.origin === a.origin && /^\/s\/([a-z0-9][a-z0-9.-]*(?::\d+)?)(\/|$)/i.exec(u.pathname.slice(a.pathname.replace(/\/$/, '').length)); if (m) return siteOf(`https://${m[1].toLowerCase()}/`); } catch {} }
    return siteOf(u.href); }
  // a request of a page to the server: null when it may go, else why not. route is its path under the server's address (/api/…); url the
  // request's address (its query may name a page), body what it sends (JSON names the page as `url`), own the routes kept for the
  // extension itself (the background's)
  function apiScope({ route, url, body, senderUrl, api, own }) {
    // (the route as a server reads it: a host may decode the path, so an encoded spelling of a route is the same route; one that cannot be
    // decoded is refused)
    let rt; try { rt = decodeURIComponent(String(route || '')); } catch { return NOT_FOR_PAGES; }
    if (/%/.test(rt) || PERSONAL.has(rt.replace(/\/+$/, '')) || own?.has(rt.replace(/\/+$/, ''))) return NOT_FOR_PAGES;
    // (an address names the page once, as the server holds it too: of two, one reader takes the first and another the last, so every
    // one the address carries is read, and more than one is refused, whoever asks)
    const named = []; try { const q = url?.searchParams?.getAll('url') || []; if (q.length > 1) return OTHER_SITE; named.push(...q); } catch {}
    // (a body is JSON, as the server reads it: one this cannot read the same way is refused, so nothing named in it goes unseen)
    if (typeof body === 'string' && body) { let b; try { b = JSON.parse(body); } catch { return OTHER_SITE; } if (b && typeof b === 'object' && b.url != null) named.push(b.url); }
    else if (body != null && body !== '') return OTHER_SITE;
    if (!named.length) return null;
    let origin = ''; try { origin = new URL(senderUrl).origin; } catch {} if (LOCAL.test(origin)) return null;
    const mine = senderSite(senderUrl, api); if (!mine) return OTHER_SITE;
    for (const n of named) { const s = typeof n === 'string' ? siteOf(n) : null; if (!s || s !== mine) return OTHER_SITE; }
    return null; }

  return { siteOf, always, isAlways, setAlways, markOf, mark, unmark, pass, wants, tabSite, frameOk, hello, starting, senderSite, apiScope };
}
