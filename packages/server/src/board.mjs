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
// The designer's inspiration board (INFUSE.md): references saved from any site with the extension, kept per space.
// A reference is the ingredient, not only the picture: a crop, the element's HTML, the CSS that styles it (hover and motion
// included), its computed look and, from a Refero style page, the style's DESIGN.md. Stardust reads it once on save.
import { ROLE_TEXT } from './attachments.mjs';
import { id as mkId } from './text.mjs';
import { params } from './models.mjs';

const clip = (s, n) => String(s ?? '').slice(0, n);
const now = () => new Date().toISOString();
const listKey = (space) => `board:${space || 'shared'}`;
const refKey = (space, id) => `ref:${space || 'shared'}:${id}`;
// base64, all of it: the whole value is read, not its start (a picture, a tall picture's parts, a PDF, the small picture)
const isB64 = (s) => typeof s === 'string' && /^[A-Za-z0-9+/=]+$/.test(s);
const b64 = (s, max) => (typeof s === 'string' && s.length <= max && isB64(s) ? s : '');
// An entry as a client is given it: with its small picture only when all of it is base64 (the overlay writes it into a picture's
// address), else as an entry that has none. One kept before the whole value was read may still hold another.
export const plainThumb = (r) => (r?.thumb && !isB64(r.thumb) ? { ...r, thumb: '' } : r);

export const list = async (ctx, space) => ((await ctx.store.get(listKey(space))) || []).map(plainThumb);
// What makes two saves the same reference: the same page (its URL without the fragment) and the same thing on it (for a style page, its
// DESIGN.md; for an element, its tags, image alts and words, without attributes: generated class names change on every load, and the
// capture's clip cuts at a different place, so only the first part counts). Picture-only saves have no key and are never merged.
const fnv = (s) => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i += 1) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(36); };
const KV = 2; // the key's version: entries keyed before are keyed again, once
const shape = (html) => String(html || '').replace(/<!--[\s\S]*?-->/g, '').replace(/<[^>]*$/, '')
  .replace(/<(\/?[a-zA-Z][\w-]*)\b([^>]*)>/g, (m, tag, attrs) => { const alt = /^img$/i.test(tag) && /\salt="([^"]*)"/i.exec(attrs); return `<${tag.toLowerCase()}${alt ? ` ${alt[1]}` : ''}>`; })
  .replace(/\s+/g, ' ').trim().slice(0, 2000);
export const keyOf = (ref) => { const body = ref.designMd ? String(ref.designMd).replace(/\s+/g, ' ').trim() : shape(ref.html); return body ? `${ref.kind}:${fnv(String(ref.source?.url || '').split('#')[0])}:${fnv(body)}` : ''; };

// What makes this reference worth keeping, in a designer's words: a label and 3–5 qualities, each one concrete enough to rebuild;
// and its index for the gallery's search: what the design is and does, and the words a designer would look for it by.
async function read(ctx, ref) {
  if (!ctx.llm) return { label: ref.label || 'Reference', qualities: [], design: '', tags: [] };
  const content = [...(ref.image ? [{ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: ref.image } }] : []),
    { type: 'text', text: [`Saved from ${ref.source.host} ("${clip(ref.source.title, 120)}").${ref.source.about ? ` The page says: ${ref.source.about}` : ''}`, ref.designMd ? `The page is the style's DESIGN.md:\n${clip(ref.designMd, 6000)}` : '',
      ref.css ? `CSS that styles it (hover and motion included):\n${clip(ref.css, 5000)}` : '', ref.behaviour ? `Behaviour measured on the page (what script does; CSS :hover and keyframes are in the CSS above):\n${clip(ref.behaviour, 1500)}` : '', ref.computed ? `Computed look:\n${clip(ref.computed, 1500)}` : '', ref.html ? `HTML (clipped):\n${clip(ref.html, 2500)}` : ''].filter(Boolean).join('\n\n') }];
  try {
    const r = await ctx.llm.messages.create({ ...params(ctx, 'stardust.board.read'),
      system: `A designer saved this from a website to their inspiration board. Name what it is and what makes it worth keeping, so a design agent can later rebuild those qualities in another brand.
Answer JSON only: {"label":"what it is, as a design, 2–4 words (e.g. stacked feature cards); never its content or subject","qualities":["3–5 qualities, each at most 8 words, concrete and rebuildable: structure, depth, rhythm, type contrast, motion, interaction (e.g. hover lifts 6px in 200 ms; the measured behaviour counts, in words a builder can act on)"],"design":"its design in at most 60 words, for search: the component and layout, surface and depth, shape, type, colour roles, density, motion and interaction, mood, and where it would fit on a page","tags":["8–15 short search words a designer would use for it (e.g. glassmorphism, bento grid, dark, editorial, playful, pricing, hero, carousel)"]}
Never name the source brand's colours, fonts or logo as a quality; name what they do (e.g. one warm accent rationed to actions). The design and tags describe the look and behaviour, not the words or the brand.`,
      messages: [{ role: 'user', content }] });
    const out = (r.content || []).filter((b) => b.type === 'text').map((b) => b.text).join(''); const j = JSON.parse(out.slice(out.indexOf('{'), out.lastIndexOf('}') + 1));
    return { label: clip(j.label, 60) || ref.label, qualities: (j.qualities || []).slice(0, 5).map((q) => clip(q, 80)), design: clip(j.design, 500), tags: (j.tags || []).slice(0, 15).map((x) => clip(x, 30)) };
  } catch (e) { console.error('[board] read', e?.message || e); return { label: ref.label || 'Reference', qualities: [], design: '', tags: [] }; }
}

// where the element sits on its page (capture.js), so opening the reference again scrolls to it and marks it
const whereOf = (w) => (w && typeof w === 'object' && w.sel ? { sel: clip(w.sel, 600), tag: clip(w.tag, 20), text: clip(w.text, 80), y: Math.max(0, Math.round(+w.y || 0)), frame: !!w.frame } : null);

// A reference by the id a drag gave it: the entry it is kept as (the one already on the board when it was a duplicate), or null while
// it is still being read. The page that received the drop asks here, so it does not depend on the other pane's message reaching it.
export async function entry(ctx, space, id) {
  if (!/^r_[a-z0-9]{8,24}$/.test(id)) return null; const r = await ctx.store.get(refKey(space, id)); if (!r) return null;
  const { image, parts, html, css, computed, behaviour, designMd, ...rest } = r; return plainThumb({ ...rest, ...(parts?.length ? { parts: parts.length } : {}) });
}

// how much of an attached file's text is kept (the rest is said to be left out: `left`, the characters not kept)
export const FILE_TEXT = 120000;
// how many parts a tall picture is read in, at most
export const FILE_PARTS = 12;
export async function save(ctx, space, body) {
  const src = body.source || {}; let host = ''; try { host = new URL(src.url).host; } catch {}
  // a drag names its reference before it is saved (the drop on the other pane already holds the id)
  const ref = { id: /^r_[a-z0-9]{8,24}$/.test(body.id || '') ? body.id : mkId('r'), kind: body.kind === 'style' ? 'style' : 'element', at: now(), source: { url: clip(src.url, 600), title: clip(src.title, 200), about: clip(src.about, 400), host },
    follow: /^https?:\/\//.test(body.follow || '') ? clip(body.follow, 600) : '',
    label: clip(body.label, 80), image: b64(body.image, 2_500_000), html: clip(body.html, 14000), behaviour: clip(body.behaviour, 1500), css: clip(body.css, 12000), computed: clip(body.computed, 3000), designMd: clip(body.designMd, 30000), box: body.box || null, where: whereOf(body.where) };
  // a file attached to one message (the card's +): kept with that message's references, not on the board, and not read
  if (body.attach) { const f = { id: ref.id, kind: 'file', at: ref.at, source: { url: '', title: clip(body.label, 200), about: '', host: '' }, label: clip(body.label, 80) || 'Attachment', mime: clip(body.mime, 80),
    image: ref.image, url: /^https?:\/\//.test(body.url || '') ? clip(body.url, 600) : '', text: clip(body.text, FILE_TEXT), ...(String(body.text ?? '').length > FILE_TEXT ? { left: String(body.text).length - FILE_TEXT } : {}),
      // a picture too tall to read whole (a full-page screenshot): its parts, top to bottom, as the browser cut them (image: the whole of it, small)
      ...((Array.isArray(body.parts) ? body.parts : []).slice(0, FILE_PARTS).map((x) => b64(x, 1_500_000)).filter(Boolean).length > 1 ? { parts: body.parts.slice(0, FILE_PARTS).map((x) => b64(x, 1_500_000)).filter(Boolean) } : {}), pdf: b64(body.pdf, 8_000_000), thumb: b64(body.thumb, 120_000) };
    if (!f.image && !f.text && !f.pdf) throw new Error('Nothing to attach.'); await ctx.store.put(refKey(space, f.id), f, ctx.keep?.upload ? { ttl: ctx.keep.upload } : undefined); return { id: f.id, kind: 'file', label: f.label, mime: f.mime, thumb: f.thumb }; }
  if (!ref.image && !ref.html && !ref.designMd) throw new Error('Nothing to save.');
  // the same thing saved again is the reference already on the board, not a second one (entries keyed before this key's version get theirs here, once)
  const key = keyOf(ref); const board = await list(ctx, space); let keyed = false;
  for (const e of board) if (e.kv !== KV && e.kind !== 'file') { const r = await ctx.store.get(refKey(space, e.id)); e.key = r ? keyOf(r) : ''; e.kv = KV; keyed = true; }
  const dup = key ? board.find((e) => e.key === key) : null;
  if (dup) { // saved before references kept where they sit: this save brings it
    if (!dup.where && ref.where) { dup.where = ref.where; keyed = true; const have = await ctx.store.get(refKey(space, dup.id)); if (have) await ctx.store.put(refKey(space, dup.id), { ...have, where: ref.where }); }
    if (keyed) await ctx.store.put(listKey(space), board);
    // a drag named its reference before saving and the drop beside already holds that id: it finds the existing reference under it too
    if (body.id && ref.id !== dup.id) { const have = await ctx.store.get(refKey(space, dup.id)); if (have) await ctx.store.put(refKey(space, ref.id), have); }
    return { ...dup, dup: true }; }
  Object.assign(ref, await read(ctx, ref));
  const entry = { id: ref.id, kind: ref.kind, at: ref.at, source: ref.source, label: ref.label, qualities: ref.qualities, design: ref.design, tags: ref.tags, thumb: b64(body.thumb, 300_000), key, kv: KV, where: ref.where };
  await ctx.store.put(refKey(space, ref.id), ref);
  board.unshift(entry); await ctx.store.put(listKey(space), board.slice(0, 60));
  return entry;
}

// Follow (INFUSE.md): a gallery shot of a live site. The background read the real site's sections; which one does the shot show?
export async function locate(ctx, space, id, outline) {
  const ref = await ctx.store.get(refKey(space, id)); if (!ref) throw new Error('No such reference.');
  const secs = (outline?.sections || []).slice(0, 25); if (!secs.length) return { index: null, why: 'the page had no sections to compare' }; if (!ctx.llm) return { index: 0, why: 'no model: first section' };
  const list = secs.map((x) => `${x.i}. y ${x.y}, ${x.w}×${x.h}, ${x.media} media · ${x.headings.join(' / ') || '(no heading)'} · "${x.text}"`).join('\n');
  const r = await ctx.llm.messages.create({ ...params(ctx, 'stardust.board.locate'),
    system: `A designer saved the picture from a design gallery; it shows part of a live website. You get the website's sections as they are now (top to bottom, from a ${outline.viewport?.w}×${outline.viewport?.h} window). Say which section the picture shows: match on headings and words first, then layout and media. Gallery shots are often the first screen. The site may have changed since the shot: if no section shows the same thing, answer null.
Answer JSON only: {"index": <section number or null>, "why": "at most 12 words"}`,
    messages: [{ role: 'user', content: [...(ref.image ? [{ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: ref.image } }] : []), { type: 'text', text: `Gallery: ${ref.source.host} ("${clip(ref.source.title, 100)}"). The site: ${clip(outline.title, 100)}.\n\nSections:\n${list}` }] }] });
  try { const out = (r.content || []).filter((b) => b.type === 'text').map((b) => b.text).join(''); const j = JSON.parse(out.slice(out.indexOf('{'), out.lastIndexOf('}') + 1));
    return { index: Number.isInteger(j.index) && secs.some((x) => x.i === j.index) ? j.index : null, why: clip(j.why, 120) }; } catch { return { index: null, why: 'could not compare' }; }
}

// The real thing, kept with the reference: the gallery's picture stays (what the designer chose), the code is the live site's.
export async function source(ctx, space, body) {
  const ref = await ctx.store.get(refKey(space, String(body.id || ''))); if (!ref) throw new Error('No such reference.');
  let host = ''; try { host = new URL(body.url).hostname.replace(/^www\./, ''); } catch { throw new Error('bad url'); }
  if (body.miss || !body.pack) ref.live = { url: clip(body.url, 600), host, miss: clip(body.miss || 'not found', 160) };
  else { const p = body.pack; ref.seen = { html: ref.html, css: ref.css };
    Object.assign(ref, { html: clip(p.html, 14000), css: clip(p.css, 12000), computed: clip(p.computed, 3000), live: { url: clip(body.url, 600), host, section: clip(body.section?.headings?.join(' / ') || body.section?.text, 160) } });
    ref.source = { ...ref.source, about: clip(p.about, 400) || ref.source.about };
    Object.assign(ref, await read(ctx, { ...ref, source: { ...ref.source, host: `${host} (seen on ${ref.source.host})` } })); }
  await ctx.store.put(refKey(space, ref.id), ref);
  const board = await list(ctx, space); const e = board.find((x) => x.id === ref.id); if (e) Object.assign(e, { label: ref.label, qualities: ref.qualities, design: ref.design, tags: ref.tags, live: { host, miss: !!ref.live.miss } }); await ctx.store.put(listKey(space), board);
  return e || null;
}

// AI search (the gallery): the designer describes a look or a component; Stardust lists the references that fit, best first
export async function search(ctx, space, q) {
  const board = await list(ctx, space); if (!board.length) return []; if (!ctx.llm) throw new Error('Search needs the model.');
  const items = board.map((r, i) => `${i}. ${r.label}${r.design ? `: ${r.design}` : r.qualities?.length ? `: ${r.qualities.join('; ')}` : ''}${r.tags?.length ? ` [${r.tags.join(', ')}]` : ''}`).join('\n');
  const r = await ctx.llm.messages.create({ ...params(ctx, 'stardust.board.read'),
    system: `A designer searches the design references they saved from websites (each: what it is, its design, and search words). They describe a look, a component, a mood or a quality, often in a few words. List the references that fit, best first; leave out those that don't.
Answer JSON only: {"ids":[reference numbers]}`,
    messages: [{ role: 'user', content: `Search: ${clip(q, 300)}\n\nReferences:\n${items}` }] });
  try { const out = (r.content || []).filter((b) => b.type === 'text').map((b) => b.text).join(''); const j = JSON.parse(out.slice(out.indexOf('{'), out.lastIndexOf('}') + 1));
    return (j.ids || []).map((i) => board[i]?.id).filter(Boolean); } catch { return []; }
}

export async function remove(ctx, space, id) { const board = (await list(ctx, space)).filter((r) => r.id !== id); await ctx.store.put(listKey(space), board); await ctx.store.put(refKey(space, id), null); return board; }

// The references a reply carries, as message content for Stardust: each one's picture, then what it is and what makes it.
// roles: a file's role where the creator gave its files to an output (attachments.mjs: evidence or content), said with it to the agent
// textMax: how much of a file's text the agent is given (a new page's content files whole, as kept: its words are the page's)
export async function pack(ctx, space, ids, max = 3, roles = null, { textMax = 30000 } = {}) {
  // a reference dropped a moment ago may still be saving on the other pane: wait for it (up to 20 s)
  const want = (ids || []).slice(0, max).map(String); let refs = [];
  for (let i = 0; i < 40; i += 1) { refs = (await Promise.all(want.map((x) => ctx.store.get(refKey(space, x))))).filter(Boolean).map(plainThumb); if (refs.length === want.length) break; await new Promise((ok) => setTimeout(ok, 500)); }
  const img = (data) => ({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data } });
  // a tall picture: the whole of it small, then its parts in order, each named (part k of n), so its words can be read
  const tall = (r, i) => [{ type: 'text', text: `Attachment ${i + 1}, "${r.label}", is a picture too tall to read whole. First the whole of it, small, for its layout; then its ${r.parts.length} parts from top to bottom, each overlapping the one before a little: read the words in the parts.` },
    ...(r.image ? [img(r.image)] : []), ...r.parts.flatMap((x, k) => [{ type: 'text', text: `Part ${k + 1} of ${r.parts.length}${k === 0 ? ' (the top)' : k === r.parts.length - 1 ? ' (the bottom)' : ''}:` }, img(x)])];
  return { refs, content: refs.flatMap((r, i) => (r.kind === 'file' ? [
    ...(r.parts?.length ? tall(r, i) : r.image ? [{ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: r.image } }] : []),
    ...(r.pdf ? [{ type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: r.pdf } }] : []),
    { type: 'text', text: [`Attachment ${i + 1}${r.parts?.length ? ' (the picture and its parts above)' : r.image ? ' (the picture above)' : r.pdf ? ' (the PDF above)' : ''}: "${r.label}", a file the designer attached to this message.`, roles?.[r.id] ? ROLE_TEXT[roles[r.id]] : '',
      r.url ? `It is served at ${r.url}: use that URL to put it on the page.` : '', r.text ? `Its content${r.text.length > textMax || r.left ? ` (the file is longer: its first ${Math.min(r.text.length, textMax)} characters)` : ''}:\n\`\`\`\n${clip(r.text, textMax)}\n\`\`\`` : ''].filter(Boolean).join('\n') }] : [
    ...(r.image ? [{ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: r.image } }] : []),
    { type: 'text', text: [`Reference ${i + 1}${r.image ? ' (the picture above)' : ''}: "${r.label}", saved from ${r.source.host}${r.kind === 'style' ? ' (a whole style system)' : ''}.${r.source.about ? ` Its page says: ${r.source.about}` : ''}`,
      r.live && !r.live.miss ? `The picture is from the gallery ${r.source.host}; the HTML and CSS below are the real thing, read on the live site ${r.live.host}${r.live.section ? ` ("${r.live.section}")` : ''}.` : '',
      r.qualities?.length ? `What makes it: ${r.qualities.join('; ')}.` : '',
      r.designMd ? `Its DESIGN.md:\n${clip(r.designMd, 12000)}` : '',
      r.html ? `Its HTML (the source site's, for structure only):\n\`\`\`html\n${clip(r.html, 8000)}\n\`\`\`` : '',
      r.css ? `Its CSS (hover and motion included):\n\`\`\`css\n${clip(r.css, 8000)}\n\`\`\`` : '',
      r.behaviour ? `How it behaves, measured on the source page (scripted behaviour the CSS does not show; rebuild it with CSS or a little script of our own):\n${clip(r.behaviour, 1500)}` : '',
      r.computed ? `Its computed look:\n${r.computed}` : ''].filter(Boolean).join('\n\n') }])) };
}
