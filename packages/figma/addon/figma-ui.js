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
// Refine in Figma (an add-on of the overlay: packages/overlay/README.md, "Add-ons"). The open comment's part goes to Figma as layers
// through figma.js (Figma's capture client, ours); edits made there come back live, as a thread entry that becomes a change. The server
// side is server/modules.mjs (figmaModule) and the routes of server/node.mjs; this script is loaded when the server names it.
(() => {
  const addon = { name: 'figma', feature: 'figma', css: `.rmpin{position:absolute;pointer-events:auto;cursor:pointer;display:flex;align-items:center;gap:6px;height:24px;padding:0 10px 0 4px;border-radius:12px;background:var(--sl-bar);color:var(--sl-fg);box-shadow:var(--sl-shadow);border:1.5px dashed #ff7a59;font-size:11.5px;white-space:nowrap;zoom:var(--uz,1)} .rmpin.on{border-style:solid} .rmpin i{width:16px;height:16px;border-radius:50%;background:#ff7a59;color:#fff;display:inline-flex;align-items:center;justify-content:center;font:700 12px/1 -apple-system,sans-serif} :is(.reply,.xchip,.nx-ask) .fg.on{background:var(--sl-hover);color:var(--sl-fg)} .xchip .fg{color:var(--sl-muted)} .xchip .fg:hover{color:var(--sl-fg)} .xchip .fg svg{width:16px;height:16px} :is(.reply,.xchip,.nx-ask) .fg.on{animation:pulse 1.2s ease-in-out infinite} :is(.reply,.xchip,.nx-ask) .fg:hover .fa{fill:#f24e1e;stroke:#f24e1e} :is(.reply,.xchip,.nx-ask) .fg:hover .fb{fill:#ff7262;stroke:#ff7262} :is(.reply,.xchip,.nx-ask) .fg:hover .fc{fill:#a259ff;stroke:#a259ff} :is(.reply,.xchip,.nx-ask) .fg:hover .fd{fill:#0acf83;stroke:#0acf83} :is(.reply,.xchip,.nx-ask) .fg:hover .fe{fill:#1abcfe;stroke:#1abcfe} .start .fgs{margin:0 0 4px;padding-left:18px;line-height:1.45} .start .fgs li{margin:0 0 6px}`,
    setup(kit) {
      const { api, apiBase: API, bridged: BR, state: S, patches: P, $, esc, ago, avatar, nameOf, showTgl, toast, startCard, render, dropDrafts, applyPatch, removePatch, setShown, selsOf, labelFor, saveDraft } = kit;
      const bridgeReq = kit.bridge; const TOUCH = kit.touch;
      // What is said about a comment's part. In the new interface (kit.next, docs/NEXT.md) it is said in that comment's card, where it
      // stays: `o` is the card's shape ({ work }, { note }, { failed }, or a string for one small line). Else it is today's toast: `was`,
      // the words as they are today, for `ms`
      const tell = (t, o, ms, was) => (kit.next && typeof kit.say === 'function' && t ? kit.say(t.id, o, ms) : toast(was, ms));
      // What Figma reports about a part it holds (closed there, its layers linked): in the new interface it is said in the card of
      // the comment whose session has that capture; with no such comment, on the toolbar's line (kit.line). Else today's toast
      const told = (cap, words, ms) => { const t = kit.next && cap ? S.threads.find((x) => (x.entries || []).some((e) => e.figma?.cap === cap)) : null;
        if (t) return tell(t, { note: words }, ms, words); return kit.next && typeof kit.line === 'function' ? kit.line(esc(words), ms) : toast(words, ms); };
      const ICON = `<svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.1"><path class="fa" d="M7 1.5v3.6H5.2a1.8 1.8 0 0 1 0-3.6H7Z"/><path class="fb" d="M7 1.5h1.8a1.8 1.8 0 0 1 0 3.6H7V1.5Z"/><path class="fc" d="M7 5.1v3.6H5.2a1.8 1.8 0 0 1 0-3.6H7Z"/><path class="fd" d="M7 8.7v1.8a1.8 1.8 0 1 1-1.8-1.8H7Z"/><circle class="fe" cx="8.8" cy="6.9" r="1.8"/></svg>`;
      window.__slFigmaCtx = () => ({ space: kit.space }); // figma.js writes Figma sessions into this space's threads
      // the card's switch decides how far what comes back from Figma reaches: at block or variant level figma.js writes its styles from the block
      const reachAt = (t) => { const r = t && kit.reach?.of(t); return r && (r.level === 'block' || r.level === 'variant') ? r : null; };
      window.__slFigmaReach = (threadId) => { const r = reachAt(S.threads.find((x) => x.id === threadId)); return r ? { reach: r, sel: (el) => kit.reach.sel(el, r.level) } : null; };
      // with the extension, figma.js comes from it and its calls go through it: a page loading from or calling the local API asks for local network access
      if (kit.net) window.__slNet = kit.net;
      const figmaJs = () => (window.__slFigma ? Promise.resolve() : kit.load('figma.js').then(() => { if (!window.__slFigma) throw new Error('figma.js did not load'); }));
    // the comment card's Figma tool: with the local API it pastes into Figma Desktop by itself; hosted, it waits for a ⌘V
    // What the hand-off says (FEEDBACK F48): while it is under way, a second click is answered (never a button that seems dead); a server
    // slow to answer is said; and when Figma did not take the part by itself, what to do stays on the page until it is closed, in the
    // server's words (handoff.mjs: press ⌘V there, start the plugin first, give the Accessibility permission to paste by itself)
    let opening = null;
    const handoffCard = (said) => startCard(`<p>${esc(said.says)}</p><ol class="fgs">${said.steps.map((x) => `<li>${esc(x)}</li>`).join('')}</ol>`);
    async function toFigma(t, btn, o = {}) { if (opening) { const wait = `${opening.said} One moment: this says what to do if Figma does not take it by itself.`; tell(t, wait, 6000, wait); return; } const top = (el) => el.getBoundingClientRect().top + scrollY; // in page order, whatever order they were picked in
      const pairs = selsOf(t).map((x) => { try { return [x, document.querySelector(x)]; } catch { return [x, null]; } }).filter((p) => p[1]).sort((a, b) => top(a[1]) - top(b[1]) || a[1].getBoundingClientRect().left - b[1].getBoundingClientRect().left); const els = pairs.map((p) => p[1]); if (!els.length) return kit.next && typeof kit.note === 'function' && btn ? kit.note(btn, 'This part is not on the page now.') : tell(t, 'This part is not on the page now.', 3000, 'This part is not on the page now.');
      btn?.classList.add('on'); const wide = reachAt(t); const goes = wide ? ` Styles you change there go to ${kit.reach.label(wide).replace(/^All/, 'all').replace(/^This/, 'this')}.` : ''; opening = { said: els.length > 1 ? `Opening ${els.length} parts in Figma…` : 'Opening in Figma…' }; tell(t, { work: opening.said }, 60000, `${opening.said}${goes}`); const host = location.hostname.replace(/^www\./, ''); let done = 0;
      // a server slow to answer (Figma coming forward, a paste tried again): said, so the wait is not taken for a hang
      const slow = [setTimeout(() => { if (opening) { opening.said = 'Still opening in Figma: bringing it forward and pasting can take a few seconds…'; tell(t, { work: opening.said }, 60000, opening.said); } }, 9000),
        setTimeout(() => { if (opening) { opening.said = 'Figma has not answered yet: still trying…'; tell(t, { work: opening.said }, 60000, opening.said); } }, 30000)];
      // with the local API, this window goes to the left of the screen and Figma to the right: the page is zoomed to 50% once
      // the parts are captured, so it keeps its desktop layout there; not moved (Figma didn't open), its zoom goes back
      const beside = BR && /^http:\/\/(localhost|127\.)/.test(API);
      try { await figmaJs(); if (!(await saveDraft(t))) return;
        // a part sent from its own card (the button there), with no comment yet: its new comment says what it is for (what comes back lands there)
        if (o.from === 'part' && !t.entries.length) { const r0 = await api('thread/add', { threadId: t.id, entries: [{ author: 'stardust', text: 'Sent to Figma from this part: what you change there comes back here.' }] }).catch(() => null); if (r0?.thread) { Object.assign(t, r0.thread); render(); } }
        await window.__slFigma.keepThread(t.id);
        const r = await window.__slFigma.openParts(els.map((el, i) => ({ root: el, rootSel: pairs[i][0], label: `${(el.querySelector('h1,h2,h3,h4')?.textContent || '').trim().slice(0, 50) || labelFor(el)} · ${host}` })), t.id, `${els.length} parts · ${host}`, beside ? () => bridgeReq({ zoom: 0.5 }) : null); done = r.pasted ? els.length : 0;
        if (beside) { if (r.beside) besideFigma(); else bridgeReq({ zoom: 0 }); }
        // the server's words for it; steps to take stay in a card until it is closed (a toast would be gone before they are read)
        const said = r.said && typeof r.said.says === 'string' ? { says: r.said.says, steps: (Array.isArray(r.said.steps) ? r.said.steps : []).map(String).slice(0, 6) } : null;
        if (said?.steps.length) { tell(t, goes.trim() ? { note: goes.trim() } : { work: '' }, goes ? 5000 : 1, goes.trim() || ' '); handoffCard(said); } // (the card says it: the toast only makes way)
        else if (said) tell(t, { note: `${said.says}${goes}` }, 6000, `${said.says}${goes}`);
        // no answer from the server at all: what the page itself knows (whether its own copy went through)
        else if (!r.answered) { const s2 = { says: 'Stardust\'s server did not answer for Figma.', steps: ['Start the Stardust plugin in Figma, if it is not running, so your edits come back here.', r.copied ? 'Then press ⌘V in Figma: the part is on the clipboard.' : 'The part did not reach the clipboard: press the Figma button again.'] }; tell(t, { work: '' }, 1, ' '); handoffCard(s2); }
        // (a server from before these words)
        else { const done2 = `${r.pasted && !r.live ? 'Opened in Figma. To see your edits here, run the Stardust plugin there.' : r.pasted ? (els.length > 1 ? `Opened ${done} parts in Figma. Edits there show here.` : 'Opened in Figma. Edits there show here.') : done ? `Opened ${done} of ${els.length} parts in Figma${r.why ? `: ${r.why}` : ''}.` : r.file ? `Copied for Figma: press ⌘V in “${r.file.name || 'your file'}”.` : `Copied for Figma: press ⌘V there.${r.why && /^http:\/\/(localhost|127\.)/.test(API) ? ` (${r.why})` : ''}`}${goes}`; tell(t, { note: done2 }, 6000, done2); } }
      catch (e) { tell(t, { failed: { what: 'Figma did not open.', why: e.message, now: 'Nothing is changed on the page.', again: () => toFigma(t, btn, o) } }, 6000, `Figma: ${e.message}`); } finally { slow.forEach(clearTimeout); opening = null; btn?.classList.remove('on'); } }
    // out of the Split View with Figma, the window grown (Figma's green button or ⌃⌘F there leaves the browser full screen): the page's zoom
    // goes back. Measured against the window's width beside Figma, at the same zoom
    let besideW = 0; function besideFigma() { if (besideW) return; besideW = outerWidth; const on = () => { if (outerWidth < besideW * 1.4) return; besideW = 0; removeEventListener('resize', on); bridgeReq({ zoom: 0 }); }; addEventListener('resize', on); }
    // the session's entry, live: added or updated in place in its thread; kept: it carries its proposal, shown
    addEventListener('sl-figma-session', (ev) => { const d = ev.detail; const t = S.threads.find((x) => x.id === d.threadId); if (!t) return; let e = t.entries.find((x) => x.id === d.id);
      if (!e) { e = { id: d.id, author: 'designer', at: new Date().toISOString() }; t.entries.push(e); S.scroll[t.id] = 1e6; } Object.assign(e, { text: d.text, updatedAt: new Date().toISOString(), figma: { cap: d.cap, live: d.live, lines: d.lines, edits: d.edits, minutes: d.minutes, removed: d.removed || [] } }); render(); });
    addEventListener('sl-figma-kept', (ev) => { const th = ev.detail.thread; const t = th && S.threads.find((x) => x.id === th.id); if (!t) return; Object.assign(t, th); const e = t.entries.find((x) => x.id === ev.detail.entryId); if (e?.proposal) applyPatch({ id: e.proposal.id, ops: e.proposal.ops }); render(); });
    // removed in Figma, still away on the page: in a live session, or in a kept one that is shown
    const rmLeft = (e) => (e.figma?.removed || []).filter((r) => !r.restored && (e.figma.live || (e.proposal && P[e.proposal.id])));
    async function restoreRemoved(t, entryId, n) { const e = t.entries.find((x) => x.id === entryId); const r = e?.figma?.removed?.find((x) => x.n === n); if (!r) return;
      if (e.figma.live) { await window.__slFigma?.unremove(r.cap, n); return; }
      const res = await api('figma/restore', { threadId: t.id, entryId, n }); if (res.error) return tell(t, { note: res.error, lead: 'Not restored' }, 4000, res.error);
      const was = e.proposal && P[e.proposal.id]; if (e.proposal) removePatch(e.proposal.id); Object.assign(t, res.thread); const ne = t.entries.find((x) => x.id === entryId); if (was && ne?.proposal) applyPatch({ id: ne.proposal.id, ops: ne.proposal.ops }); tell(t, `${r.label} is back on the page.`, 3500, `${r.label} is back on the page.`); render(); }
    addEventListener('sl-figma-closed', (ev) => told(ev.detail.cap, `Closed in Figma: ${String(ev.detail.label || 'the part').split(' · ')[0]}. The page is unchanged.`, 5000));
    // a font Figma doesn't have breaks the match with the page: the site's fonts, converted and named as Figma asks for them
    // after a paste: the layers linked, the fonts Figma shows by their plain name (interVariable as Inter), and the ones it does not have.
    // A site on Adobe Fonts: the designer activates them (Creative Cloud), which Figma then uses. Otherwise, on the local server only, the
    // site's font files can be made installable; whether that is allowed is the font's licence's to say
    const adobeFonts = () => !!document.querySelector('link[href*="typekit.net"], script[src*="typekit.net"]') || performance.getEntriesByType('resource').some((r) => /^https:\/\/(use|p)\.typekit\.net\//.test(r.name));
    addEventListener('sl-figma-linked', (e) => { const d = e.detail; const swapped = (d.swappedFonts || []).map((x) => x.split(' → ')).filter((x) => x.length === 2);
      const shown = swapped.length ? ` Figma shows ${swapped.map(([a, b]) => `${a} as ${b}`).join(', ')}.` : '';
      // (the layers with no element of the page behind them: said, since what is changed on them stays in Figma; the plugin lists and marks them)
      const rest = `${d.unlinked ? ` ${d.unlinked} ${d.unlinked === 1 ? 'is' : 'are'} not: edits to ${d.unlinked === 1 ? 'it' : 'them'} stay in Figma (the plugin lists ${d.unlinked === 1 ? 'it' : 'them'}).` : ''}${d.grown ? ` ${d.grown} text layer${d.grown === 1 ? ' was' : 's were'} made taller there to hold ${d.grown === 1 ? 'its' : 'their'} lines.` : ''}`;
      if (!d.missingFonts?.length) return told(d.cap, `In Figma: ${d.linked} of ${d.total} layers linked to the page.${rest}${shown}`, swapped.length || rest ? 8000 : 5000);
      const fams = d.missingFamilies?.length ? d.missingFamilies : d.missingFonts; const missing = `Figma is missing ${esc(d.missingFonts.join(', '))}, so the part there won't match the page.`;
      if (adobeFonts()) { startCard(`<p>${missing}</p><p class="sub">This site's fonts come from Adobe Fonts: activate ${esc(fams.join(', '))} with your Creative Cloud account, then open the part in Figma again.</p><div class="acts"><button data-adobe>Find in Adobe Fonts</button></div>`);
        $('.startwrap [data-adobe]').onclick = () => window.open(`https://fonts.adobe.com/search?query=${encodeURIComponent(String(fams[0]).replace(/[-_]+/g, ' '))}`, '_blank', 'noopener'); return; }
      if (!/^http:\/\/(localhost|127\.)/.test(API)) return startCard(`<p>${missing}</p><p class="sub">Install ${esc(fams.join(', '))} on this computer, if its licence allows, then open the part in Figma again.</p>`);
      startCard(`<p>${missing}</p><p class="sub">The site's own font files can be made installable for Figma, if their licence allows installing them on your computer.</p><div class="acts"><button data-fonts>Get the site's fonts</button></div>`);
      $('.startwrap [data-fonts]').onclick = async () => { startCard('<p><span class="dots"><i></i><i></i><i></i></span> Preparing the fonts for Figma…</p>'); let r; try { r = await window.__slFigma.fonts(d.cap); } catch (err) { r = { error: err.message }; }
        startCard(r.error ? `<p>${esc(r.error)}</p>` : `<p>Downloaded ${r.fonts.length} font${r.fonts.length === 1 ? '' : 's'} for Figma${r.skipped?.length ? ` (${r.skipped.length} could not be read)` : ''}. Install them, then open the part in Figma again.</p>`); }; });
    // a part kept from Figma in another frame of the wall: its live layer here gives way to the kept change (which marks the part's elements data-slp="<cap>-<n>")
    const wallFigma = (patch) => { const caps = new Set((patch.ops || []).map((o) => o.set?.['data-slp']).filter(Boolean).map((v) => v.replace(/-[^-]*$/, ''))); for (const c of caps) window.__slFigma?.dropCap?.(c); };
      figmaJs().catch(() => {}); // parts refined in Figma: their edits come back after a reload
      return {
        tools: () => `<button class="fg${TOUCH() && !BR ? ' hidden' : ''}" title="Refine in Figma: opens this part there, edits come back live">${ICON}</button>`,
        // the same button in the card of a part with no comment yet: the overlay makes the part a comment, then opens this tool on it (handoff).
        // In the new interface the ask calls it with the part, and with the part's comment when it has one: the same button in both
        partTools: () => `<button type="button" class="ic fg${TOUCH() && !BR ? ' hidden' : ''}" data-tool="figma" title="Refine in Figma: opens this part there, edits come back live">${ICON}</button>`,
        // a request that asks for Figma by name ("adjust in figma") is this tool, on the comment's part: the button's own way in
        // (it lights its button while it works: the open card's; in the new interface, docs/NEXT.md, the one on the ask)
        handoff: () => ({ id: 'figma', name: 'Figma', can: () => !(TOUCH() && !BR), cannot: 'Figma opens from a computer: the Figma button in a comment\'s card, there.', open: (t, o) => toFigma(t, $(kit.next ? '.nx-ask [data-tool="figma"]' : '.card:not(.min) .reply .fg'), o) }),
        // (in the new interface the card is .nx-card and the Figma button is on the ask, which opens the hand-off itself: here only
        // what this add-on's own entry draws is wired)
        card: (c, t) => { c.querySelector('.reply .fg')?.addEventListener('click', (e) => toFigma(t, e.currentTarget));
          c.querySelectorAll('[data-livefig]').forEach((b) => { b.onclick = async () => { b.querySelector('.tgl')?.classList.remove('on'); await window.__slFigma?.keepThread(t.id); const e = t.entries.find((x) => x.id === b.dataset.livefig); if (e?.proposal) setShown({ [e.proposal.id]: false }); }; });
          c.querySelectorAll('[data-restore]').forEach((b) => { b.onclick = () => restoreRemoved(t, b.dataset.entry, b.dataset.restore); }); },
        // the collapsed card's switch for a session still live in Figma
        // (in the new interface a folded card has no switch: one muted line says the session is live)
        toggle: (t, e) => (!e.proposal && e.figma?.live && e.figma.lines?.length ? (kit.next ? '<p class="nx-note">Refining in Figma</p>' : showTgl(`data-livefig="${esc(e.id)}"`, true, 'Refining in Figma')) : ''),
        entryKey: (e) => (e.figma ? `f${e.figma.edits}${e.figma.live ? 'L' : ''}${e.text.length}` : ''),
        entry: (t, e, acts) => {
      // a stretch of work in Figma: the net change, one line per property (live while the designer is there)
    if (e.figma) { const f = e.figma; const ls = f.lines || []; const more = ls.length > 6 ? `<li class="more">+${ls.length - 6} more</li>` : '';
      // the new interface: the body of the entry only (no face, no name, no time): what it is, its lines, how much work it was, and
      // its ways back as quiet links (Restore for what was removed in Figma; a live session taken off the page)
      if (kit.next) { const left = rmLeft(e).map((r) => `<button type="button" class="nx-btn sm" data-restore="${esc(r.n)}" data-entry="${esc(e.id)}" title="Back on the page (the Figma copy stays without it)">Restore ${esc(r.label)}</button>`).join('');
        const off = f.live && ls.length ? `<button type="button" class="nx-btn sm" data-livefig="${esc(e.id)}" title="What was changed in Figma is kept as a change of this card, off the page">Take it off the page</button>` : '';
        return `<div class="nx-entry"><p class="nx-entry-h">${f.live ? 'Refining in Figma' : 'Refined in Figma'}</p>${ls.length ? `${ls.slice(0, 6).map((l) => `<p class="nx-val">${esc(l)}</p>`).join('')}${ls.length > 6 ? `<p class="nx-val nx-more">and ${ls.length - 6} more</p>` : ''}` : `<p class="nx-plain">${esc(e.text)}</p>`}<p class="nx-note">${f.edits} edit${f.edits === 1 ? '' : 's'}${f.minutes > 1 ? ` · ${f.minutes} min` : ''}</p>${left || off ? `<div class="nx-links">${left}${off}</div>` : ''}</div>`; }
      return `<div class="en">${avatar(e.author)}<div class="b"><div class="who"><b>${nameOf(e.author)}</b><span class="src">${f.live ? 'Refining in Figma' : 'Refined in Figma'}</span><time>${ago(e.updatedAt || e.at)}</time></div>${ls.length ? `<ul class="fgl">${ls.slice(0, 6).map((l) => `<li>${esc(l)}</li>`).join('')}${more}</ul>` : `<p>${esc(e.text)}</p>`}<div class="fgm">${f.edits} edit${f.edits === 1 ? '' : 's'}${f.minutes > 1 ? ` · ${f.minutes} min` : ''}</div>${rmLeft(e).length ? `<div class="acts">${rmLeft(e).map((r) => `<button class="sec" data-restore="${esc(r.n)}" data-entry="${esc(e.id)}" title="Back on the page (the Figma copy stays without it)">Restore ${esc(r.label)}</button>`).join('')}</div>` : ''}${acts || (f.live && ls.length ? `<div class="acts">${showTgl(`data-livefig="${esc(e.id)}"`, true)}</div>` : '')}</div></div>`; }
          return null; },
        keep: (tid) => window.__slFigma?.keepThread(tid),
        live: () => S.threads.some((t) => t.entries.some((e) => e.figma?.live && e.figma.lines?.length)),
        // where an element removed in Figma was, a dashed pin that opens its comment (the entry there has Restore)
        marks: ({ box }) => { if (!window.__slFigma) return;
      for (const t of S.threads) for (const e of t.entries) for (const r of rmLeft(e)) { const node = window.__slFigma.nodeOf(r.cap, r.el); if (!node) continue; const el = node.el;
      // the gap: after the visible element before it, else before the one after it, else the top of its parent
      let a = el.previousElementSibling; while (a && !a.getClientRects().length) a = a.previousElementSibling; let b = el.nextElementSibling; while (b && !b.getClientRects().length) b = b.nextElementSibling;
      const pr = (el.parentElement || document.body).getBoundingClientRect(); const ar = a?.getBoundingClientRect(), br = b?.getBoundingClientRect(); const y = ar ? ar.bottom + 16 : br ? br.top - 16 : pr.top + 16; const x = (ar || br || pr).left; // its middle in the gap, clear of the text around it
      if (y < -30 || y > innerHeight + 30) continue; const pin = box(`rm:${r.cap}:${r.n}`, { left: x, top: y - 12 }, `rmpin${S.exp.has(t.id) ? ' on' : ''}`, true);
      if (!pin.dataset.ready) { pin.dataset.ready = 1; pin.innerHTML = `<i>−</i><span>${esc(r.label)} removed in Figma</span>`; pin.title = 'Removed in Figma. Open the comment to restore it.'; } pin.onclick = (ev) => { ev.stopPropagation(); S.exp.add(t.id); S.open = t.id; dropDrafts(); render(); }; } },
        reset: () => window.__slFigma?.reset(),
        // the wall: a part's live layer in another frame, and a part kept there
        relay: (m) => { if (m.type === 'wall-figma') { window.__slFigma?.fromWall?.(m.cap, m.map, m.edits); return true; } if (m.type === 'wall-apply' && m.patch) wallFigma(m.patch); return false; },
      };
    } };
  (window.__slAddons = window.__slAddons || []).push(addon); window.Stardust?.use?.(addon);
})();
