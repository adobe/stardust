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
// Refine in Figma, its routes (README.md). The page sends a part to Figma (capture: the layer tree for the plugin, the
// element map for the page), the Figma plugin sends the designer's edits (edit), and the page listens and restyles the
// real element. Captures and their accumulated edits are kept per page and space, so a reload shows them. The live line to
// the page is keyed by space + page (another visitor of the page doesn't get this designer's edits): in memory (SSE) on the
// local server; on a Worker host, ctx.relay (relay.mjs: the relay Worker of relay/, a Durable Object per key, WebSockets).
import { handoffBoth } from './handoff.mjs';
import { CAP_ID, figmaLimits, captureEnded, captureOf } from './image.mjs';

const subs = new Map(); // space|page → Set of push(ev)
const ok = (body, status = 200) => ({ status, body });
const err = (message, status = 400) => ({ status, body: { error: message } });
const capOk = (c) => typeof c === 'string' && CAP_ID.test(c);
// how much is kept, as the JSON it is kept in
const sizeOf = (x) => { try { return JSON.stringify(x ?? null).length; } catch { return Infinity; } };
const SELFTEST_MAX = 300000;
// the request's clock; a capture as a request reads it: there, and not ended (image.mjs captureOf)
const nowOf = (ctx) => (typeof ctx?.clock === 'function' ? ctx.clock() : Date.now());
const capFor = (ctx, cap) => captureOf(ctx.store, ctx.env, cap, nowOf(ctx));
const pageKey = (u) => String(u || '').split('#')[0];
// a space as a request has it: the browser's own name, or the one the server gives a person in a space that is someone else's
// (<name>:<their own id>: site-access.mjs spaceFor); the request's is the handler's (ctx.space), else, without one, what it sent
const SPACE_OK = /^[a-z0-9_-]{4,40}(:me~[0-9a-f]{32})?$/i;
const spaceIn = (ctx, body, query) => (typeof ctx?.space === 'string' ? ctx.space : query?.space || body?.space || '');
const lineKey = (space, url) => `${SPACE_OK.test(space || '') ? space : '-'}|${pageKey(url)}`;
const CSS_PROP = /^-?[a-z][a-z-]{1,40}$/;
const list = (x, len = 60) => (Array.isArray(x) ? x : []).slice(0, 6).map((v) => String(v).slice(0, len));

async function emit(ctx, key, ev) { if (ctx.relay) return ctx.relay.send(key, ev); const set = subs.get(key) || new Set(); for (const push of set) push(ev); return { listening: set.size }; }

// the self-test asks the page what it shows (computed style, text, markup, order) for one node of a part
const probes = new Map();
function askPage(ctx, key, q) { const id = `q${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`; if (ctx.relay) return ctx.relay.ask(key, { id, ...q });
  return new Promise((res) => { const t = setTimeout(() => { probes.delete(id); res({ error: 'the page did not answer (is it open?)' }); }, 3500); probes.set(id, (r) => { clearTimeout(t); res(r); }); emit(ctx, key, { type: 'probe', id, ...q }); }); }

// the plugin in Figma Desktop: its file (where a part opens), a line to send it commands, and acks for those commands
let plugin = null; const acks = new Map();
// parts the plugin has linked lately: the proof a paste landed (figma-desktop.mjs waits for it)
const linkedAt = new Map();
export function waitLinked(cap, ms) { const t0 = Date.now(); return new Promise((res) => { const tick = () => { if ((linkedAt.get(cap) || 0) >= t0 - 500) return res(true); if (Date.now() - t0 > ms) return res(false); setTimeout(tick, 150); }; tick(); }); }
export const pluginState = () => (plugin && Date.now() - plugin.at < 30000 ? plugin : null);
export function preparePlugin() { const p = pluginState(); if (!p?.push) return Promise.resolve(false); const id = `p${Date.now().toString(36)}`;
  return new Promise((res) => { const t = setTimeout(() => { acks.delete(id); res(false); }, 900); acks.set(id, (info) => { clearTimeout(t); res({ ok: true, ...info }); }); p.push({ type: 'prepare', id }); }); }

async function* stream(url, onPush) {
  const queue = []; let wake = null; const push = (ev) => { queue.push(ev); if (wake) { wake(); wake = null; } };
  if (onPush) onPush(push); else { if (!subs.has(url)) subs.set(url, new Set()); subs.get(url).add(push); }
  try {
    yield { type: 'hello' };
    for (;;) {
      if (!queue.length) await new Promise((res) => { wake = res; setTimeout(res, 15000); }); // a ping every 15 s keeps the line open and lets the server notice a closed page
      yield queue.length ? queue.shift() : { type: 'ping' };
    }
  } finally { if (onPush) { if (plugin?.push === push) plugin.push = null; } else subs.get(url)?.delete(push); }
}

// a node of a part, as the add-on names it: letters, digits, - _ : . What is kept by node (an edit, a key of the map) is kept under such
// a name only, and never under one that every object answers to
const NOT_A_NODE = new Set(['__proto__', 'constructor', 'prototype']);
const nodeOk = (n) => typeof n === 'string' && /^[\w:.-]{1,60}$/.test(n) && !NOT_A_NODE.has(n);
// an edit from the plugin: css (property → value, null to drop) and/or new text, for one payload node
// null for any field: back to the page's own (the override dropped, the text, link or icon restored)
// A value goes into a rule of the page as text. One that leaves a bracket, a quote or a comment open would take the rules after it with
// it: such a value is left out (undefined). null: the override is dropped
const closed = (s) => { const open = []; let q = ''; for (let i = 0; i < s.length; i += 1) { const ch = s[i];
  if (q) { if (ch === '\\') i += 1; else if (ch === q) q = ''; else if (ch === '\n' || ch === '\r' || ch === '\f') return false; continue; }
  if (ch === '"' || ch === "'") q = ch; else if (ch === '\\') i += 1; else if (ch === '/' && s[i + 1] === '*') return false; else if (ch === '(' || ch === '[') open.push(ch);
  else if (ch === ')' || ch === ']') { if (open.pop() !== (ch === ')' ? '(' : '[')) return false; } }
  return !q && !open.length; };
const cssVal = (v) => { if (v == null) return null; const s = String(v).replace(/[;{}<>]/g, '').slice(0, 20000); return closed(s) ? s : undefined; }; // data: SVG backgrounds are long
const cssOf = (o) => { const out = {}; for (const [k, v] of Object.entries(o || {})) if (CSS_PROP.test(k)) { const val = cssVal(v); if (val !== undefined) out[k] = val; } return out; };
// an icon redrawn in Figma: the whole <svg> read tag by tag by the server's reader with its list for an icon (markupFinding, handed over by
// the module), not by patterns over its text; with no reader, or anything the reader does not know, no icon goes to the page
const svgOk = (v, reader) => (typeof v === 'string' && /^\s*<svg[\s>]/i.test(v) && typeof reader === 'function' && !reader(v, 200000, true) ? v : null);
// a picture's address: one that parses, http or https, with nothing in it that could end the url("…") the page writes it into (a
// quote, a bracket, a backslash, a space; addon/figma.js pictureAt holds the same where it writes); any other is not kept
const OUT_OF_URL = /["'()\\\s<>{}]/;
const pictureAt = (v) => { if (typeof v !== 'string' || v.length > 500 || OUT_OF_URL.test(v)) return null; let u; try { u = new URL(v); } catch { return null; } return /^https?:$/.test(u.protocol) && !OUT_OF_URL.test(u.href) ? u.href : null; };
const clean = (e, reader) => { const out = { n: String(e?.n || '').slice(0, 60) }; if (!nodeOk(out.n)) return null;
  if (e.css && typeof e.css === 'object') out.css = cssOf(e.css);
  if ('text' in (e || {})) out.text = typeof e.text === 'string' ? e.text.slice(0, 4000) : null;
  if ('segments' in e) out.segments = Array.isArray(e.segments) ? e.segments.slice(0, 200).map((g) => ({ text: String(g?.text ?? '').slice(0, 4000), css: cssOf(g?.css) })) : null;
  if ('svg' in e) out.svg = svgOk(e.svg, reader);
  if ('attr' in e) out.attr = e.attr && /^(https?:|mailto:|tel:|\/|#)/i.test(String(e.attr.href || '')) ? { href: String(e.attr.href).slice(0, 2000) } : null;
  if ('img' in e) out.img = e.img && pictureAt(e.img.src) ? { src: pictureAt(e.img.src), fit: ['cover', 'contain', 'fill', 'none'].includes(e.img.fit) ? e.img.fit : 'cover' } : null;
  if ('order' in e) out.order = Array.isArray(e.order) ? e.order.map((x) => String(x).slice(0, 60)).filter(nodeOk).slice(0, 200) : null;
  if (Array.isArray(e.kids)) out.kids = e.kids.map((x) => String(x).slice(0, 60)).filter(nodeOk).slice(0, 40); // the elements a frame's children are (merged frames)
  if ('removed' in e) out.removed = e.removed ? true : null; // deleted in Figma (null: back)
  if (e.test) out.test = true;
  return Object.keys(out).length > 1 ? out : null; };
// (an edit with a part that cannot be read as a word, an object with no text of its own where a name or a value goes, is not an edit)
const edit = (e, reader) => { try { return clean(e, reader); } catch { return null; } };
const FIELDS = ['text', 'segments', 'svg', 'attr', 'order', 'img', 'removed', 'kids'];

// "Reset this page": the parts sent to Figma from it and their edits are forgotten
export async function figmaReset(ctx, url, space) { const page = pageKey(url); const list = (await ctx.store.get(`figma-page:${page}`)) || []; const keep = [];
  for (const k of list) { const c = await ctx.store.get(`figma:${k}`); if (c && lineKey(c.space, c.url) !== lineKey(space, page)) keep.push(k); else await ctx.store.put(`figma:${k}`, null); }
  await ctx.store.put(`figma-page:${page}`, keep); await emit(ctx, lineKey(space, page), { type: 'reset' }); }

export async function figmaRoute(route, body, query, ctx, method = 'POST', { markupFinding } = {}) {
  if (route === 'figma/capture') { const { cap, url, label, tree, map } = body; if (!capOk(cap) || !url || !tree) return err('capture needs cap, url and tree'); const lim = figmaLimits(ctx.env);
    if (map && typeof map === 'object' && !Object.keys(map).every(nodeOk)) return err('a capture\'s map is kept by the names of its nodes');
    if (sizeOf(tree) > lim.chars || sizeOf(map) > lim.chars) return err('this part is too large to send to Figma', 413);
    // an id that is already the capture of another space or page is not written over (a space sends its own again); a capture is kept
    // for a time from its last write (image.mjs figmaLimits): past it, it reads as no such capture
    const page = pageKey(url); const space = spaceIn(ctx, body, query); const had = await capFor(ctx, cap); if (had && lineKey(had.space, had.url) !== lineKey(space, page)) return err('this capture id is taken', 409);
    await ctx.store.put(`figma:${cap}`, { cap, url: page, space, label: String(label || '').slice(0, 120), tree, map: map || {}, edits: {}, threadId: body.threadId ? String(body.threadId).slice(0, 40) : null, session: null, at: new Date(nowOf(ctx)).toISOString() }, { ttl: lim.capture });
    const list = (await ctx.store.get(`figma-page:${page}`)) || []; if (!list.includes(cap)) list.push(cap); await ctx.store.put(`figma-page:${page}`, list.slice(-40));
    return ok({ cap }); }
  if (route === 'figma/cap') { const c = await capFor(ctx, query.cap); return c ? ok({ cap: c.cap, label: c.label, url: c.url, tree: c.tree, threadId: c.threadId || null }) : err('no such capture', 404); }
  if (route === 'figma/edit') { const cap = body.cap; const c = await capFor(ctx, cap); if (!c) return err('no such capture', 404);
    const edits = (Array.isArray(body.edits) ? body.edits : []).map((e) => edit(e, markupFinding)).filter(Boolean).slice(0, 200); if (!edits.length) return ok({ applied: 0 });
    // live (body.live): to the page at once, nothing written; the plugin saves the merged edits apart, about once a second (a store such as
    // Workers KV takes about one write a second per key: a dragged colour picker sends many more). A save the store refuses still reaches
    // the page and answers saved: false, for the plugin to save again
    const sent = await emit(ctx, lineKey(c.space, c.url), { type: 'edits', cap, edits });
    if (body.live) return ok({ applied: edits.length, listening: sent?.listening || 0, saved: false, live: true });
    for (const e of edits) { const cur = Object.hasOwn(c.edits, e.n) ? c.edits[e.n] : {}; // (the capture's own edit of that node, or a new one)
      if (e.css) cur.css = { ...(cur.css || {}), ...e.css }; for (const k of FIELDS) if (k in e) cur[k] = e[k]; c.edits[e.n] = cur; }
    // (the edits a capture holds stay within a size: past it they have reached the page and are not saved)
    const lim = figmaLimits(ctx.env); if (sizeOf(c.edits) > lim.chars) return ok({ applied: edits.length, listening: sent?.listening || 0, saved: false, error: 'this part holds all the edits it can keep' }, 413);
    c.seen = new Date(nowOf(ctx)).toISOString(); // (its last write: its time counts from here)
    let saved = true; try { await ctx.store.put(`figma:${cap}`, c, { ttl: lim.capture }); } catch { saved = false; }
    return ok({ applied: edits.length, listening: sent?.listening || 0, saved }); }
  if (route === 'figma/state') { const page = pageKey(query.url || body.url); const list = (await ctx.store.get(`figma-page:${page}`)) || []; const mine = lineKey(spaceIn(ctx, body, query), page);
    const caps = (await Promise.all(list.map((k) => ctx.store.get(`figma:${k}`)))).filter((c) => c && !captureEnded(c, ctx.env, nowOf(ctx)) && lineKey(c.space, c.url) === mine).map((c) => ({ cap: c.cap, label: c.label, map: c.map, edits: c.edits, threadId: c.threadId || null, session: c.session || null }));
    return ok({ caps }); }
  if (route === 'figma/hello') { const f = body.file || {}; plugin = { ...(plugin || {}), file: f.key ? { key: String(f.key).slice(0, 40), name: String(f.name || '').slice(0, 120) } : null, version: body.version ? String(body.version).slice(0, 40) : null, at: Date.now(), hello: Date.now() }; return ok({ ok: true }); }
  if (route === 'figma/plugin-state') { const p = pluginState(); return ok(p ? { running: true, version: p.version || null, file: p.file } : { running: false }); }
  if (route === 'figma/plugin') return { stream: stream(null, (push) => { plugin = { ...(plugin || {}), push, at: Date.now(), started: Date.now() }; }) };
  if (route === 'figma/ack') { acks.get(String(body.id || ''))?.({ uiFocused: !!body.uiFocused }); acks.delete(String(body.id || '')); return ok({ ok: true }); }
  if (route === 'figma/linked') { const c = await capFor(ctx, body.cap); if (!c) return err('no such capture', 404); linkedAt.set(c.cap, Date.now());
    if (body.file?.key) await ctx.store.put(`figma-file:${c.space || '-'}`, { key: String(body.file.key).slice(0, 40), name: String(body.file.name || '').slice(0, 120) }); // where this designer's parts open next time
    await emit(ctx, lineKey(c.space, c.url), { type: 'linked', cap: c.cap, linked: Number(body.linked) || 0, total: Number(body.total) || 0, missingFonts: list(body.missingFonts), missingFamilies: list(body.missingFamilies), swappedFonts: list(body.swappedFonts, 120), unlinked: Math.max(0, Math.min(5000, Number(body.unlinked) || 0)), grown: Math.max(0, Math.min(5000, Number(body.grown) || 0)) }); return ok({ ok: true }); }
  // the part deleted in Figma: its link is closed, the page keeps everything
  if (route === 'figma/closed') { const c = await capFor(ctx, body.cap); if (!c) return err('no such capture', 404); await emit(ctx, lineKey(c.space, c.url), { type: 'closed', cap: c.cap, label: c.label }); return ok({ ok: true }); }
  if (route === 'figma/probe') { const c = await capFor(ctx, body.cap); if (!c) return err('no such capture', 404); const key = lineKey(c.space, c.url); if (!ctx.relay && !subs.get(key)?.size) return ok({ error: 'the page is not open' });
    return ok(await askPage(ctx, key, { cap: c.cap, n: String(body.n || '').slice(0, 60), ask: body.ask && sizeOf(body.ask) <= 4000 ? body.ask : {} })); }
  if (route === 'figma/probe-result') { const w = probes.get(String(body.id || '')); if (w) { probes.delete(String(body.id)); w(body.result || {}); } return ok({ ok: !!w }); }
  // the self-test, started from here (no click in Figma: it runs while the designer works elsewhere)
  if (route === 'figma/selftest/run') { const p = pluginState(); if (!p?.push) return err('the plugin is not running', 409); p.push({ type: 'selftest', only: String(body.only || '').slice(0, 80) }); return ok({ started: true }); }
  // (its result: one key, written for a capture that exists and within a size; anyone reads it, so it does not name the capture)
  if (route === 'figma/selftest') { if (method === 'POST') { const c = await capFor(ctx, body.cap); if (!c) return err('no such capture', 404);
      const kept = { at: new Date().toISOString(), summary: body.summary, rows: (Array.isArray(body.rows) ? body.rows : []).slice(0, 200) }; if (sizeOf(kept) > SELFTEST_MAX) return err('the self-test result is too large', 413);
      await ctx.store.put('figma-selftest', kept); return ok({ ok: true }); } return ok((await ctx.store.get('figma-selftest')) || {}); }
  if (route === 'figma/stream') { const page = pageKey(query.url); if (!page) return err('stream needs url'); return { stream: stream(lineKey(spaceIn(ctx, body, query), page)) }; }
  // how the page listens (a relay on Pages), and what a page off this Mac can do to open Figma: the designer's file, for a ⌘V
  if (route === 'figma/info') return ok({ relay: ctx.relay ? ctx.relay.url : null });
  if (route === 'figma/open') { const r = { pasted: false, ready: false, why: 'Figma opens by itself only with the local server', file: (await ctx.store.get(`figma-file:${SPACE_OK.test(spaceIn(ctx, body, query)) ? spaceIn(ctx, body, query) : '-'}`)) || null };
    // (what the page says of it: the part waits on the clipboard for a paste, the plugin started there first: handoff.mjs)
    return ok({ ...r, ...handoffBoth(r, { parts: (Array.isArray(body.parts) ? body.parts : [body]).length, pluginName: ctx.env?.SL_FIGMA_PLUGIN || 'Stardust', local: false }) }); }
  return err('unknown figma route', 404);
}
