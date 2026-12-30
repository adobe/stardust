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
// Stardust — a draft's behaviour, run through Chrome's User Scripts API and in no other way. A draft can have code: a change's script, a new
// look's script, a new block's module, a block's revision replayed. The model wrote it for the person who asked, the server checked it
// (change-checks.mjs) and keeps it with the draft. It is not in this package, so Chrome lets an extension run it through one door made for that
// (chrome.userScripts), once the person has turned on "Allow User Scripts" for Stardust. Without the switch a draft is drawn without its
// behaviour, and the overlay says so.
//
//   The code comes from the server, never from a page. Every request of the overlay's to the server goes through the background, so the
//   background has read each answer itself: the code in it is kept here under a name (codeName: made from its text), and what a page may
//   send is such names. A name nothing was kept under runs nothing. An answer to a request that itself carried code the server never gave is
//   not learned from (block/replay puts the scripts it is sent into its answer): only what was known before is put in place then.
//   It is installed first and called later. As an answer with code arrives, before the page is given it, each piece is put into that very
//   document as a function (window.__slCode[name]) by chrome.userScripts.execute, in the page's own world: a change's script works on what
//   the page's scripts work on. The overlay then calls it where the change comes on, in its place among the others (what a change did is
//   recorded as it runs, to be undone), and never makes code of a text.
//   Frames: a board's frames show the site's own pages; the overlay leaves a mark on a frame's window (a function under a name it made up),
//   the background finds the one document of the tab that has it, and installs there.
//   The hidden frames (see.js): the pieces a look needs are registered for the looked-at site while the look runs, and wake only inside this
//   extension's own offscreen document.
//   The site's own modules (its scripts.js, its blocks) are not drafts' code: a frame imports them itself, from its own site, by a function of
//   this package (modules).
// Kept in chrome.storage.session: gone when the browser closes, where no page can read or write.

// a piece's name, from its text: its length and two 32-bit hashes of it, spaces around it aside. Not a secret and not a proof of anything:
// whatever a name leads to is a text this background got from the server. The overlay makes the same (overlay.js codeName; a test holds them
// to each other)
export function codeName(js) { const s = String(js || '').trim(); let a = 0xdeadbeef ^ s.length, b = 0x41c6ce57 ^ s.length;
  for (let i = 0; i < s.length; i += 1) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909); b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return `c${s.length.toString(36)}_${(a >>> 0).toString(36)}_${(b >>> 0).toString(36)}`; }
export const NAMED = /^c[0-9a-z]{1,6}_[0-9a-z]{1,7}_[0-9a-z]{1,7}$/; const MARK = /^__slIn_[a-z0-9]{6,40}$/;
const MOST = 200000; const KEEP = 4e6; const EACH = 80; // (a piece's length, all that is kept, how many a request may name)
// a new block's code is a module (it exports its decorate); a script is what a change and a look have
export const kindOf = (js) => (/(^|[\n;])\s*export\s+(default\b|async\b|function\b|const\b|let\b|var\b|class\b|\{)/.test(js) ? 'module' : 'script');

// Every piece of code in an answer of the server's: each `js` text, and a change's scripts taken together as the overlay takes them for a look
// (its script operations, a line between). → Map name → { js, kind }
export function codesIn(value, out = new Map(), deep = 0) {
  if (!value || typeof value !== 'object' || deep > 40) return out;
  const put = (js) => { const s = String(js).trim(); if (s && s.length <= MOST) out.set(codeName(s), { js: s, kind: kindOf(s) }); };
  if (Array.isArray(value)) { const all = value.filter((o) => o?.op === 'script' && typeof o.js === 'string').map((o) => o.js); if (all.length > 1) put(all.join('\n')); for (const v of value) codesIn(v, out, deep + 1); return out; }
  if (typeof value.js === 'string') put(value.js); for (const v of Object.values(value)) if (v && typeof v === 'object') codesIn(v, out, deep + 1); return out; }
// the code a request of the page's carries
const scriptsOf = (value, out = [], deep = 0) => { if (!value || typeof value !== 'object' || deep > 40) return out; if (typeof value.js === 'string' && value.js.trim()) out.push(value.js.trim());
  for (const v of Object.values(value)) if (v && typeof v === 'object') scriptsOf(v, out, deep + 1); return out; };
// but the page's own scripts a request tells of (its map: the modules of the blocks a request is about, llm.mjs) are there for the model to
// read, and the server puts them in no answer. They say nothing against what the model wrote; one that did come back as it was is not taken
const toldOf = (body) => (Array.isArray(body?.map?.scripts) ? body.map.scripts : []).map((x) => (typeof x?.js === 'string' ? x.js.trim() : '')).filter(Boolean);
const without = (body) => (Array.isArray(body?.map?.scripts) ? { ...body, map: { ...body.map, scripts: null } } : body);
const read = (text) => { if (typeof text !== 'string' || !text.includes('"js"')) return null; try { return JSON.parse(text); } catch { return null; } };

// A piece as the user script that installs it: a function under its name. A script gets the change it is for, as it always had it (PATCH_ID, and
// the change's own place in __smPatches, where it leaves how to stop it); a module is imported from its text when called, the files it names
// found from where the block's own file will be (base). only: installed in this extension's own hidden frames and nowhere else
export function installer(name, { js, kind }, only = '') { const at = `(window.__slCode = window.__slCode || {})[${JSON.stringify(name)}]`;
  const fn = kind === 'module'
    ? `function (base) { const src = ${JSON.stringify(js)}.replace(/(\\b(?:import|export)\\s+(?:[\\w$*{}\\s,]+?\\s+from\\s+)?)(['"])([^'"]+)\\2/g, (x, a, q, spec) => a + q + new URL(spec, base).href + q);
  const url = URL.createObjectURL(new Blob([src], { type: 'text/javascript' })); return import(url).finally(() => URL.revokeObjectURL(url)); }`
    : `function (PATCH_ID) { var __id = PATCH_ID; if (__id) { window.__smPatches = window.__smPatches || {}; window.__smPatches[__id] = window.__smPatches[__id] || {}; }\n${js}\n}`;
  return only ? `if (window !== window.top && [...(location.ancestorOrigins || [])].at(-1) === ${JSON.stringify(only)}) ${at} = ${fn};` : `${at} = ${fn};`; }

export function createCode({ api = chrome, now = () => Date.now() } = {}) {
  const store = api.storage.session; const mem = new Map(); const KEY = 'code:'; const INDEX = 'code:index'; let writing = Promise.resolve();
  // is the switch on? Chrome gives the API to an extension only then
  const on = async () => { try { await api.userScripts.getScripts(); return true; } catch { return false; } };
  // kept with the newest last; past the limit the oldest go
  const keep = (found) => { writing = writing.then(async () => { const fresh = [...found].filter(([n]) => !mem.has(n)); for (const [n, c] of found) mem.set(n, c); if (!fresh.length) return;
    const { [INDEX]: had = [] } = await store.get(INDEX); const names = new Set(fresh.map(([n]) => n)); let list = [...had.filter((x) => !names.has(x.n)), ...fresh.map(([n, c]) => ({ n, size: c.js.length, at: now() }))];
    let all = list.reduce((s, x) => s + x.size, 0); const gone = []; while (all > KEEP && list.length > fresh.length) { const x = list.shift(); all -= x.size; gone.push(x.n); }
    if (gone.length) await store.remove(gone.map((n) => KEY + n)); await store.set({ ...Object.fromEntries(fresh.map(([n, c]) => [KEY + n, c])), [INDEX]: list }); }).catch(() => {}); return writing; };
  async function get(names) { const out = new Map(); const want = [...new Set(names)].filter((n) => NAMED.test(n)).slice(0, EACH); const far = want.filter((n) => !mem.has(n));
    if (far.length) { await writing; const got = await store.get(far.map((n) => KEY + n)).catch(() => ({})); for (const n of far) if (got[KEY + n]) mem.set(n, got[KEY + n]); }
    for (const n of want) if (mem.has(n)) out.set(n, mem.get(n)); return out; }
  const all = async (names) => { const own = [...new Set(names)]; for (let i = 0; i < own.length; i += EACH) if ((await get(own.slice(i, i + EACH))).size < own.slice(i, i + EACH).length) return false; return true; };
  // put into one document of a tab. One that does not compile leaves the others standing (each is a script of its own)
  async function install(target, codes) { if (!codes.size || !(await on())) return false;
    try { await api.userScripts.execute({ target, world: 'MAIN', js: [...codes].map(([n, c]) => ({ code: installer(n, c) })) }); return true; } catch { return false; } }
  const docOf = (sender) => (sender?.tab?.id == null ? null : sender.documentId ? { tabId: sender.tab.id, documentIds: [sender.documentId] } : { tabId: sender.tab.id, frameIds: [sender.frameId || 0] });
  // An answer of the server's, before the page is given it: its code kept, and installed in the document that asked
  async function arrived(text, { asked = '', sender = null } = {}) { const v = read(text); if (!v) return []; const found = codesIn(v); if (!found.size) return [];
    // (the page itself sent code the server never gave: nothing new is taken from what comes back, whatever was made of it)
    const body = read(asked); const known = found.size && toldOf(body).length ? await get(toldOf(body).map(codeName)) : new Map(); for (const js of toldOf(body)) if (!known.has(codeName(js))) found.delete(codeName(js));
    const sent = scriptsOf(without(body)); if (sent.some((js) => js.length > MOST) || (sent.length && !(await all(sent.map(codeName))))) { const known = await get([...found.keys()]); for (const n of [...found.keys()]) if (!known.has(n)) found.delete(n); }
    if (!found.size) return []; keep(found); const target = docOf(sender); if (target) await install(target, found); return [...found.keys()]; }
  // the document of this tab whose window has the overlay's mark
  async function marked(sender, mark) { if (!MARK.test(String(mark || ''))) return null; const tabId = sender?.tab?.id; if (tabId == null) return null;
    const all = await api.scripting.executeScript({ target: { tabId, allFrames: true }, world: 'MAIN', func: (k) => typeof window[k] === 'function', args: [mark] }).catch(() => []);
    const hit = all.find((x) => x.result === true); return hit ? { tabId, ...(hit.documentId ? { documentIds: [hit.documentId] } : { frameIds: [hit.frameId] }) } : null; }
  // what the overlay asks: { need: names, into: a frame's mark, or its own document }. → { on, got: the names installed }
  async function need(sender, { names, into }) { const yes = await on(); if (!yes) return { on: false, got: [] }; const codes = await get(Array.isArray(names) ? names : []);
    if (!codes.size) return { on: true, got: [] }; const target = into ? await marked(sender, into) : docOf(sender); return { on: true, got: target && await install(target, codes) ? [...codes.keys()] : [] }; }
  // the site's own modules, imported by the frame that shows it: addresses of that frame's own site, or of a site its page has a script from.
  // The frame hands them to the overlay itself, through the mark
  async function modules(sender, { urls, into }) { const target = await marked(sender, into); if (!target) return { ran: false }; const list = (Array.isArray(urls) ? urls : []).filter((u) => typeof u === 'string' && /^https?:\/\//.test(u)).slice(0, 8);
    const [r] = await api.scripting.executeScript({ target, world: 'MAIN', args: [into, list], func: async (mark, all) => { const from = new Set([location.origin, ...[...document.scripts].map((s) => { try { return new URL(s.src).origin; } catch { return ''; } })]);
      const mods = await Promise.all(all.map((u) => (from.has(new URL(u).origin) ? import(u).catch(() => null) : null))); if (typeof window[mark] !== 'function') return false; window[mark](mods); return true; } }).catch(() => []);
    return { ran: r?.result === true }; }
  // The pieces a look at drafts needs (see.js), by the texts its job names: what the server gave, as user scripts for the hidden frames
  async function forLook(job) { const texts = []; for (const m of [job.made, job.base?.made]) for (const x of [...(m?.looks || []), ...(m?.blocks || [])]) if (x.js) texts.push(x.js);
    for (const l of job.block?.looks || []) if (l.js) texts.push(l.js); if (job.block?.js) texts.push(job.block.js); const names = [...new Set(texts.map(codeName))]; return names.length ? get(names) : new Map(); }
  const registered = (codes, only) => [...codes].map(([n, c]) => ({ code: installer(n, c, only) }));
  return { on, arrived, need, modules, forLook, registered, install, get, idle: () => writing }; }
