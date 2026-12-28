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
// Refine in Figma, the server module (createHandler({ modules: [figmaModule()] }), packages/server/src/handlers.mjs): the routes of the page
// (figma/*: captures, a stretch of Figma work as a thread entry, kept as a change, a removal restored) and of the Figma plugin, which holds no
// session and names a capture by its id instead (random, kept for a time: image.mjs). Turns on the overlay's `figma` feature and names its add-on (figma-ui.js, which
// loads figma.js, the capture client). The live line to the page: in memory on the Node host; on Workers, ctx.relay (relayOf(env), relay.mjs).
import { figmaRoute, figmaReset } from './figma.mjs';
import { figmaLimits, captureOf } from './image.mjs';

// the Figma plugin's own calls: no session
const FIGMA_PLUGIN = new Set(['ack', 'cap', 'closed', 'edit', 'hello', 'linked', 'plugin', 'plugin-typings', 'probe', 'selftest', 'img', 'capture.js', 'image']);

export function figmaModule() {
  return { name: 'figma', features: ['figma'], overlay: ['figma-ui.js'], // the overlay's add-on (it loads figma.js, Figma's capture client)
    open: (route) => route.startsWith('figma/') && FIGMA_PLUGIN.has(route.split('/')[1]),
    reset: (ctx, { url, space }) => figmaReset(ctx, url, space),
    comments: ['figma/session', 'figma/keep', 'figma/restore'], // these change a comment of the page: they take turns with the server's own
    async route({ route, method, body, query, ctx, pid, needPage, ok, err, clip, mkId, now, loadThreads, saveThreads, scopeOps, reachOf, siteEdit, addonOps, heldParts, markupFinding }) {
    // a stretch of Figma work as one thread entry (the net change, updated in place), and that entry kept as a proposal
    if (route === 'figma/session' || route === 'figma/keep') { const bad = needPage(); if (bad) return bad; const en = route === 'figma/session' ? body.entry : body.entry; if (!en?.id || !/^fs[a-z0-9]{4,20}$/.test(en.id)) return err('entry needs an id');
      const c = await captureOf(ctx.store, ctx.env, en.cap || body.cap, typeof ctx.clock === 'function' ? ctx.clock() : Date.now()); if (!c) return err('no such capture', 404);
      const threads = await loadThreads(ctx, pid); const t = threads.find((x) => x.id === (en.threadId || c.threadId)); if (!t) return err('no such thread', 404);
      let e = t.entries.find((x) => x.id === en.id); const lines = (Array.isArray(en.lines) ? en.lines : []).map((l) => clip(l, 160)).slice(0, 40);
      if (!e) { e = { id: en.id, author: 'designer', at: now(), text: '', figma: {} }; t.entries.push(e); }
      e.text = lines.length ? lines.join('\n') : 'Back to how it was'; e.figma = { cap: c.cap, live: route === 'figma/session', lines, edits: Number(en.edits) || 0, minutes: Number(en.minutes) || 1, removed: (Array.isArray(en.removed) ? en.removed : []).slice(0, 40).map((r) => ({ cap: c.cap, n: clip(r.n, 60), el: clip(r.el || r.n, 60), label: clip(r.label, 80) })) }; e.updatedAt = now();
      // what is kept is what the add-on writes (a mark, a style, words, an icon, a link's address, a picture, a move), each part checked
      // (addonOps); a part the page's comments already hold is kept as it is. A stretch with any other part is not kept, and says why
      // kept at the card's block or variant level (figma.js wrote its styles from the block): the styles go in the site's list too, as an Edit
      // panel change does, so every instance on every page shows them; the marked parts (words, images, moves) stay this page's
      let wide = null; if (route === 'figma/keep') { const reach = reachOf?.(body.reach) || null; if (!lines.length) t.entries = t.entries.filter((x) => x !== e);
        else { const cl = addonOps((Array.isArray(body.ops) ? body.ops : []).slice(0, 400), heldParts(threads)); if (cl.error) return err(`This stretch of Figma work cannot be kept: ${cl.error.replace(/^the change cannot be kept: /, '')}.`, 400); const ops = cl.ops; e.proposal = { id: mkId('p'), ops: reach ? scopeOps(ops, reach) : ops, note: `Refined in Figma: ${lines.slice(0, 3).join('; ')}`, kind: 'figma', shown: true, ...(reach ? { reach } : {}) };
          if (reach) wide = { proposalId: e.proposal.id, threadId: t.id, page: pid, pageUrl: clip(body.url, 400), level: reach.level, block: reach.block, ...(reach.classes ? { classes: reach.classes } : {}), ops: e.proposal.ops.filter((o) => o.op === 'style' && !/\[data-slp=/.test(o.css || '')), note: e.proposal.note, shown: true, at: now() }; }
        c.edits = {}; c.session = null; } else c.session = { id: e.id, edits: e.figma.edits };
      c.seen = new Date(typeof ctx.clock === 'function' ? ctx.clock() : Date.now()).toISOString(); await ctx.store.put(`figma:${c.cap}`, c, { ttl: figmaLimits(ctx.env).capture }); await saveThreads(ctx, pid, threads); if (wide?.ops.length) await siteEdit(ctx, body.url, (l) => [...l.filter((x) => x.proposalId !== wide.proposalId), wide]); return ok({ thread: t, entry: e }); }
    // a removal kept in a Figma proposal, undone on the page only: its display: none (or emptied words) leave the patch
    if (route === 'figma/restore') { const bad = needPage(); if (bad) return bad; const threads = await loadThreads(ctx, pid); const t = threads.find((x) => x.id === body.threadId); const e = t?.entries.find((x) => x.id === body.entryId); if (!e?.figma) return err('no such entry', 404);
      const r = (e.figma.removed || []).find((x) => x.n === body.n); if (!r) return err('not removed here', 404); r.restored = true;
      if (e.proposal) { const tok = `[data-slp="${e.figma.cap}-${r.el}"]`; e.proposal.ops = e.proposal.ops.map((o) => (o.op === 'style' ? { ...o, css: o.css.split('\n').map((rule) => (rule.startsWith(tok) ? rule.replace(/display: none !important; ?/, '') : rule)).filter((rule) => !/\{\s*\}$/.test(rule)).join('\n') } : o)).filter((o) => !(o.op === 'content' && o.target === tok && o.text === '')); }
      e.text = String(e.text).split('\n').map((l) => (l === `${r.label}: removed` ? `${r.label}: removed, restored on the page` : l)).join('\n'); e.figma.lines = e.text.split('\n');
      await saveThreads(ctx, pid, threads); return ok({ thread: t, entry: e }); }
    if (route.startsWith('figma/')) return figmaRoute(route, body, query, ctx, method, { markupFinding }); // refine in Figma: captures, edits from the plugin, the page's live stream
      return null; } };
}

