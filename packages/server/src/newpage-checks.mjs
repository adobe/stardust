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
// A new page against what the creator gave (their words and their files' text), checked in code when make_page writes it:
// - its links: the site's own and the ones the material gives (other sites, phone numbers, emails), with their targets as given; a link in
//   neither is refused, and so is "#" where the material gives that label a target;
// - its coverage: the material's sentences that are not on the page (sent back to the agent once, then listed to the creator);
// - what was left out, as data the page shows as lists: links left as plain text, parts not placed, placeholders, images not used, files
//   longer than Stardust reads.
// Plain JavaScript (no Node or Worker dependency).

const one = (v, n = 400) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const decode = (s) => String(s || '').replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (all, e) => { if (e[0] === '#') { const n = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : all; } return ENT[e.toLowerCase()] ?? all; });
// spaces, zero-width characters, curly quotes and dashes in one form (nothing else is forgiven: the words are kept as they are)
export const norm = (s) => String(s || '').replace(/[\u200b\u200c\u200d\ufeff]/g, '').replace(/\u00a0/g, ' ').replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, '-').replace(/\s+/g, ' ').trim();
const squeeze = (s) => norm(s).replace(/\s+/g, '');
// a document's text, as a reader gets it (block rows and cells apart, inline marks joined)
export const textOf = (html) => norm(decode(String(html || '').replace(/<(script|style)\b[\s\S]*?<\/\1\s*>/gi, ' ').replace(/<\/?(a|strong|em|b|i|u|span|sup|sub|code|mark|small)\b[^>]*>/gi, '').replace(/<[^>]+>/g, ' ')));

// ---- links ---------------------------------------------------------------------------------------------------------------------------------
// one form of a target, to compare the page's with the material's: a phone number by its digits, an email by its address, an address by
// its host and path (a trailing slash and .html apart), its query and fragment kept
export function linkKey(href, base = null) { const h = String(href || '').trim(); if (!h) return '';
  if (/^tel:/i.test(h)) return `tel:${h.slice(4).replace(/[^\d+]/g, '').replace(/^00/, '+')}`;
  if (/^mailto:/i.test(h)) return `mailto:${h.slice(7).split('?')[0].trim().toLowerCase()}`;
  if (h.startsWith('#')) return h;
  let u; try { u = new URL(h, base || 'https://x.invalid/'); } catch { return h; } if (!/^https?:$/.test(u.protocol)) return h;
  const host = u.hostname === 'x.invalid' ? '' : `${u.protocol}//${u.host.toLowerCase()}`; return `${host}${u.pathname.replace(/\.html$/, '').replace(/\/index$/, '/').replace(/(.)\/$/, '$1')}${u.search}${u.hash}`; }
const digits = (s) => String(s || '').replace(/\D/g, '');
// the links a text gives: [label](target) and <a href>, bare addresses, emails, phone numbers (as tel: with their digits)
// (soft: an email or a phone number written out as plain words: the page may link it, and it is not counted as a link the creator gave)
// (had: a link the page had before a change to it: it may stay, and the creator did not give it)
export function linksIn(text) { const t = String(text || ''); const out = []; const seen = new Set(); const add = (href, label = '', soft = false) => { const h = String(href || '').trim().replace(/[.,;:!?]+$/, ''); if (!h) return; const k = `${linkKey(h)}|${norm(label).toLowerCase()}`; if (seen.has(k)) return; seen.add(k); out.push({ href: h, label: one(norm(label), 200), ...(soft ? { soft: true } : {}) }); };
  for (const m of t.matchAll(/\[([^\]\n]{0,300})\]\(\s*<?((?:tel:|mailto:)[^)\n>]{3,80}|[^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/g)) add(m[2], m[1].replace(/[*_`]/g, ''));
  for (const m of t.matchAll(/<a\b[^>]*\shref\s*=\s*["']([^"']+)["'][^>]*>([\s\S]{0,300}?)<\/a>/gi)) add(decode(m[1]), textOf(m[2]));
  const bare = t.replace(/\[([^\]\n]{0,300})\]\([^)]*\)/g, ' $1 ').replace(/<a\b[^>]*>/gi, ' ');
  for (const m of bare.matchAll(/\b(?:https?:\/\/|www\.)[^\s<>()[\]"']+/gi)) add(/^www\./i.test(m[0]) ? `https://${m[0]}` : m[0]);
  for (const m of bare.matchAll(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g)) add(`mailto:${m[0]}`, m[0], true);
  for (const m of bare.matchAll(/(?:\+|\b)\d[\d\s().-]{6,18}\d\b/g)) { const d = digits(m[0]); if (d.length >= 7 && d.length <= 15) add(`tel:${m[0].trim().startsWith('+') ? '+' : ''}${d}`, m[0].trim(), true); }
  return out; }
// links a PDF's own file names, where they are readable in it (a link's /URI entry, an address written out): best effort, labels unknown
export function pdfLinks(b64) { let bin = ''; try { bin = atob(String(b64 || '').slice(0, 12_000_000)); } catch { return []; } const out = new Set();
  for (const m of bin.matchAll(/\/URI\s*\(((?:\\.|[^\\)]){4,600})\)/g)) out.add(m[1].replace(/\\([()\\])/g, '$1'));
  return [...out].filter((h) => /^(https?:|mailto:|tel:)/i.test(h)).slice(0, 400).map((href) => ({ href, label: '' })); }

// A file that lists files (a table of pictures: a name, a place, a description) says where things go: it is the creator's note, not words for
// the page. So is a line that names a picture's file
const PICTURE_FILE = /[\w)-]\.(?:jpe?g|png|webp|gif|avif|svg|heic|tiff?)\b/i;
export const listsFiles = (text) => { const l = String(text || '').split(/\n+/).filter((x) => x.trim()); return l.length > 1 && l.slice(1).filter((x) => PICTURE_FILE.test(x)).length >= (l.length - 1) * 0.6; };

// What the creator gave, for the checks: { text (their content files' text, else their own words when they are long), links, cut }.
// intent: the request's words; files: [{ label, text, pdf, role, left }] (left: characters of the file Stardust did not keep)
// a brief: it tells of the page (called one by its name or its first line, or it names the other files), and is not its words where another file holds them
const BRIEF = /(?:^|[^a-z])(?:brief|briefing|instructions?|guidelines?)(?:[^a-z]|$)/i;
const isBrief = (f, files) => BRIEF.test(String(f.label || '')) || /^\W*(?:the\s+)?(?:brief|briefing|instructions?|guidelines?)\b\W*(?::|$)/i.test(String(f.text).trim().split('\n')[0]) || files.some((x) => x !== f && /\.\w{2,5}$/.test(x?.label || '') && f.text.includes(x.label));
export function materialOf({ intent = '', files = [] } = {}) { const told = files.filter((f) => f?.text && f.role !== 'evidence' && !listsFiles(f.text)); const words = told.filter((f) => !isBrief(f, files)); const texts = (words.length ? words : told).map((f) => String(f.text));
  // (the request itself is an instruction; it is content only when it carries the words: no text file, and more than a few lines of its own)
  const own = String(intent || ''); const ownIsContent = !texts.length && own.split(/\s+/).length > 80;
  const text = (texts.length ? texts : ownIsContent ? [own.split('\n').slice(1).join('\n')] : []).join('\n\n').slice(0, 240000);
  const links = [...linksIn(own), ...files.flatMap((f) => [...(f?.text ? linksIn(f.text) : []), ...(f?.pdf ? pdfLinks(f.pdf) : [])])];
  const cut = files.filter((f) => f?.left > 0).map((f) => ({ file: one(f.label, 80), left: f.left }));
  return { text, links: links.slice(0, 1200), cut, pdf: files.some((f) => f?.pdf), pictures: files.some((f) => f?.image && !f?.text) }; }

// what a page rests on, with what a later request for it brought
export function withMaterial(had, more) { if (!more) return had; return { ...had, text: [had.text, more.text].filter(Boolean).join('\n\n').slice(0, 240000), links: [...(had.links || []), ...(more.links || [])].slice(0, 1200), cut: [...(had.cut || []), ...(more.cut || [])], pdf: !!(had.pdf || more.pdf), pictures: !!(had.pictures || more.pictures) }; }

const anchorsOf = (html) => [...String(html || '').matchAll(/<a\b[^>]*?\shref\s*=\s*(["'])(.*?)\1[^>]*>([\s\S]*?)<\/a>/gi)].map((m) => ({ href: decode(m[2]).trim(), label: one(textOf(m[3]), 200) }));
const labelKey = (s) => norm(s).toLowerCase().replace(/[\s>›→»:]+$/g, '').trim();
// The page's links against the site's and the material's. siteOk: (href) => the site has it (variant.mjs siteLinks: anchors always pass).
// { error } when a link is in neither or a target the material gives was emptied, else { kept: [keys] }
export function checkLinks(html, { material = { links: [] }, siteOk = () => false, base = null } = {}) {
  const given = new Map(); const byLabel = new Map(); for (const l of material.links || []) { const k = linkKey(l.href, base); if (!k) continue; given.set(k, l); const lk = labelKey(l.label); if (!lk || l.soft || l.href.startsWith('#')) continue; const had = byLabel.get(lk); if (!had) byLabel.set(lk, { href: l.href, more: 0, keys: new Set([k]) }); else if (!had.keys.has(k)) { had.keys.add(k); had.more += 1; } }
  const to = (g) => `${g.href}${g.more ? ` (and ${g.more} other target${g.more === 1 ? '' : 's'} under the same words, each where the material has it)` : ''}`;
  const telOk = (k) => { const d = digits(k); return d.length >= 7 && [...given.keys()].some((g) => g.startsWith('tel:') && (digits(g).endsWith(d.slice(-8)) || d.endsWith(digits(g).slice(-8)))); };
  const invented = [], emptied = [];
  for (const a of anchorsOf(html)) { const h = a.href; const lk = labelKey(a.label);
    if (!h || h === '#') { const g = byLabel.get(lk); if (g) emptied.push({ label: a.label, href: to(g) }); continue; }
    if (/^(javascript|data|vbscript):/i.test(h)) continue; // (taken out of the document by its own check)
    const k = linkKey(h, base); if (given.has(k) || (k.startsWith('tel:') && telOk(k))) continue; if (siteOk(h)) continue;
    const g = byLabel.get(lk); invented.push({ href: h, label: a.label, ...(g ? { given: to(g) } : {}) }); }
  if (invented.length || emptied.length) { const say = [];
    if (invented.length) say.push(`${invented.length === 1 ? 'A link' : `${invented.length} links`} that neither the creator's material nor the site has: ${invented.slice(0, 12).map((x) => `${x.href}${x.label ? ` ("${one(x.label, 50)}")` : ''}${x.given ? `: the material gives it ${x.given}` : ''}`).join('; ')}${invented.length > 12 ? '…' : ''}.`);
    if (emptied.length) say.push(`${emptied.length === 1 ? 'A link' : `${emptied.length} links`} emptied to "#" though the creator's material gives the target: ${emptied.slice(0, 12).map((x) => `"${one(x.label, 50)}" goes to ${x.href}`).join('; ')}${emptied.length > 12 ? '…' : ''}.`);
    return { error: `${say.join(' ')} ${NEWPAGE_LINK_RULE}`, invented, emptied }; }
  return { ok: true }; }
export const NEWPAGE_LINK_RULE = "A new page links where the creator's material links, with the targets exactly as given (other sites, a phone number as tel:, an email as mailto:), and to the site's own pages. Where the material gives no target, write the words without a link: never a made-up address, never \"#\".";

// ---- coverage ------------------------------------------------------------------------------------------------------------------------------
// the material's units of text: its lines (headings, paragraphs, list items, table cells) cut into sentences, marks and link targets taken
// off, each once; pictures' lines ([image: …]) are not text, nor is a bare identifier (an id on a line of its own)
const plainOf = (line) => line.replace(/!\[[^\]]*\]\([^)]*\)/g, ' ').replace(/\[image:[^\]]*\]/gi, ' ').replace(/\[([^\]\n]*)\]\([^)]*\)/g, '$1').replace(/<[^>]+>/g, ' ').replace(/^\s{0,3}(#{1,6}|[-*+]|\d+[.)]|>)\s+/, '').replace(/(\*\*|__|`)/g, '').replace(/(^|\s)[*_](?=\S)|(?<=\S)[*_](?=\s|$)/g, '$1');
export function sentencesOf(text) { const out = []; const seen = new Set();
  for (const raw of String(text || '').split(/\n+/)) { if (/^\s*([-=*_]{3,}|\|?\s*:?-{3,}.*)\s*$/.test(raw) || PICTURE_FILE.test(plainOf(raw))) continue;
    for (const cell of (/^\s*\|.*\|\s*$/.test(raw) ? raw.split('|') : [raw])) { const line = norm(decode(plainOf(cell))); if (!line) continue;
      for (const s of line.split(/(?<=[.!?])\s+(?=["'(A-Z0-9$])/)) { const x = s.trim(); if (x.length < 2 || !/[A-Za-z0-9]/.test(x) || /^[a-z0-9]+([-_][a-z0-9]+)+$/.test(x)) continue; const k = squeeze(x); if (seen.has(k)) continue; seen.add(k); out.push(x); } } }
  return out; }
// The lines of the material that speak to who makes the page, as the agent named them (make_page's notes): a list of words
export const notesOf = (raw) => { let l = raw; if (typeof l === 'string') { try { l = JSON.parse(l); } catch { l = l.split(/\n+/); } } return (Array.isArray(l) ? l : []).map((x) => one(typeof x === 'string' ? x : '', 600)).filter(Boolean).slice(0, 120); };
const isHeading = (raw) => /^\s{0,3}(#{1,6})\s+\S/.exec(raw)?.[1].length || 0;
// Which of the material's sentences those are: the ones named, and all that stands under a heading named, up to the next heading of its size or
// larger, where no word under it is on the page (a heading over parts that are on it stands for itself alone)
function notedIn(materialText, notes, on) { const said = notes.flatMap((n) => sentencesOf(n)).map(squeeze).filter(Boolean); if (!said.length) return () => false;
  const named = new Set(said); const lines = String(materialText || '').split(/\n+/);
  for (const [i, raw] of lines.entries()) { const level = isHeading(raw); if (!level || !sentencesOf(raw).every((s) => named.has(squeeze(s)))) continue; const under = [];
    for (let k = i + 1; k < lines.length && !(isHeading(lines[k]) && isHeading(lines[k]) <= level); k += 1) under.push(...sentencesOf(lines[k])); if (!under.some(on)) for (const s of under) named.add(squeeze(s)); }
  return (s) => named.has(squeeze(s)); }
// the material's sentences that are not on the page, word for word (a label before the words, "Button: …", is the material's own note; a line of
// two halves, "Day 1: You call.", is on it when both are, wherever each stands). notes: what the agent read as said to it, counted apart
export function materialCoverage(materialText, pageHtml, notes = []) { const every = sentencesOf(materialText); if (!every.length) return { total: 0, placed: 0, missing: [], share: 1 };
  const page = squeeze(textOf(pageHtml)); const has = (s) => page.includes(squeeze(s)) || bare(s); const on = (s) => has(s) || (/^[A-Z][A-Za-z ]{1,20}:\s+\S/.test(s) && has(s.replace(/^[^:]+:\s+/, ''))) || halves(s);
  // (a button or a small heading drops the stop or the colon a brief ends it with)
  const bare = (s) => { const x = s.replace(/[.:]$/, ''); return x !== s && x.length > 5 && x.split(' ').length <= 8 && page.includes(squeeze(x)); };
  const halves = (s) => { const h = /^([^:]{2,80}):\s+(\S.*)$/.exec(s); return !!h && page.includes(squeeze(h[1])) && has(h[2]); };
  const noted = notedIn(materialText, notes, on); const told = every.filter((s) => !on(s) && noted(s)); const all = every.filter((s) => !told.includes(s)); if (!all.length) return { total: 0, placed: 0, missing: [], share: 1, notes: told };
  const missing = all.filter((s) => !on(s)); return { ...(told.length ? { notes: told } : {}), total: all.length, placed: all.length - missing.length, missing, share: (all.length - missing.length) / all.length }; }
// below this share of the material's sentences on the page, the missing ones go back to the agent (once)
export const COVERAGE_ASK = 0.98;
export const coverageAsk = (cov) => `${cov.missing.length} part${cov.missing.length === 1 ? '' : 's'} of the creator's material ${cov.missing.length === 1 ? 'is' : 'are'} not on the page (${cov.placed} of ${cov.total} are): ${cov.missing.slice(0, 60).map((s) => `"${one(s, 160)}"`).join('; ')}${cov.missing.length > 60 ? `; and ${cov.missing.length - 60} more, further down the material` : ''}. Call make_page once more with the whole page and these placed where they belong, word for word (it takes this page's place); one that speaks to you about the page and is no words for its readers stays off it: name it in notes (a heading of the material stands for all under it). The creator is shown what is still missing.`;

// ---- what was left out, for the creator ------------------------------------------------------------------------------------------------------
// the rules the creator's material sets for the page (how a part behaves, what it must never do), as the agent went through them: the ones not
// kept, each with why. { rule, kept, why }
export const rulesOf = (raw) => { let l = raw; if (typeof l === 'string') { try { l = JSON.parse(l); } catch { l = []; } } return (Array.isArray(l) ? l : []).filter((x) => x && typeof x.rule === 'string' && x.rule.trim()).slice(0, 30).map((x) => ({ rule: one(x.rule, 200), kept: x.kept === true || /^(yes|true|kept)$/i.test(String(x.kept)), why: one(x.why, 200) })); };
// links whose words the material gives no target for, and the page has one: Stardust chose where they lead
export function chosenLinks(html, { material = null, base = null } = {}) { const given = new Set((material?.links || []).filter((l) => !l.had).map((l) => linkKey(l.href, base))); const seen = new Set();
  return anchorsOf(html).filter((a) => { if (!a.href || a.href.startsWith('#') || /^(tel|mailto):/i.test(a.href)) return false; const k = linkKey(a.href, base); const s = `${k}|${labelKey(a.label)}`; if (given.has(k) || seen.has(s)) return false; seen.add(s); return true; }).slice(0, 40); }
export const placeholdersIn = (html) => [...new Set([...textOf(html).matchAll(/\[[^\[\]]{2,80}\]/g)].map((m) => m[0]).concat((/lorem ipsum/i.test(html) ? ['lorem ipsum'] : [])))].slice(0, 60);
// { links: { given, kept, plain: [{ label, href }] }, parts: { total, placed, missing: [] }, placeholders: [], images: { given, unused: [labels] },
//   cut: [{ file, left }] }: every list whole (capped only against runaway input), for the page to show as lists
export function resultsOf({ html, material = null, images = [], used = [], base = null, siteOk = () => false, rules = [], notes = [] } = {}) { const m = material || { text: '', links: [], cut: [] };
  const on = new Set(anchorsOf(html).filter((a) => a.href && a.href !== '#').map((a) => linkKey(a.href, base))); const onTel = [...on].filter((k) => k.startsWith('tel:')).map(digits);
  const seen = new Set(); const targets = (m.links || []).filter((l) => !l.soft && !l.had).filter((l) => { const k = linkKey(l.href, base); if (!k || seen.has(k)) return false; seen.add(k); return true; });
  const has = (l) => { const k = linkKey(l.href, base); return on.has(k) || (k.startsWith('tel:') && onTel.some((d) => d.endsWith(digits(k).slice(-8)) || digits(k).endsWith(d.slice(-8)))); };
  const plain = targets.filter((l) => !has(l)).map((l) => ({ label: l.label, href: l.href })); const cov = materialCoverage(m.text, html, notes);
  return { links: { given: targets.length, kept: targets.length - plain.length, plain: plain.slice(0, 300) }, parts: { total: cov.total, placed: cov.placed, missing: cov.missing.slice(0, 300).map((s) => one(s, 300)), ...(cov.notes?.length ? { notes: cov.notes.slice(0, 300).map((s) => one(s, 300)) } : {}) },
    placeholders: placeholdersIn(html), images: { given: images.length, unused: images.filter((im) => !im.parts && !used.includes(im.n)).map((im) => one(im.label, 80)) }, cut: (m.cut || []).slice(0, 20), rules: rules.filter((r) => !r.kept), chosen: chosenLinks(html, { material: m, base }) }; }
// the same as the lines the creator reads (the dialog, the thread, a run panel): [{ title, items: [] }], none when nothing was left out
export function resultLines(r) { if (!r) return []; const out = []; const n = (k, a, b) => `${k} ${k === 1 ? a : b}`;
  if (r.rules?.length) out.push({ kind: 'rules', title: `${n(r.rules.length, 'thing', 'things')} you asked for ${r.rules.length === 1 ? 'is' : 'are'} not done`, items: r.rules.map((x) => `${x.rule}${x.why ? `: ${x.why}` : ''}`) });
  if (r.cut?.length) out.push({ kind: 'cut', title: `${n(r.cut.length, 'file is', 'files are')} longer than Stardust reads: the end was not read`, items: r.cut.map((c) => `${c.file}: its last ${c.left.toLocaleString('en')} characters`) });
  if (r.parts?.missing?.length) out.push({ kind: 'parts', title: `Not on the page: ${n(r.parts.missing.length, 'part', 'parts')} of what you gave (${r.parts.placed} of ${r.parts.total} are on it)`, items: r.parts.missing });
  if (r.links?.plain?.length) out.push({ kind: 'links', title: `${n(r.links.plain.length, 'link', 'links')} you gave ${r.links.plain.length === 1 ? 'is' : 'are'} not a link on the page (${r.links.kept} of ${r.links.given} are)`, items: r.links.plain.map((l) => (l.label ? `${l.label}: ${l.href}` : l.href)) });
  if (r.placeholders?.length) out.push({ kind: 'placeholders', title: `${n(r.placeholders.length, 'placeholder', 'placeholders')} to fill in`, items: r.placeholders });
  if (r.chosen?.length) out.push({ kind: 'chosen', title: `Stardust chose where ${n(r.chosen.length, 'link leads', 'links lead')}`, items: r.chosen.map((l) => `${l.label || 'A link'}: ${l.href}`) });
  if (r.images?.unused?.length) out.push({ kind: 'images', title: `${n(r.images.unused.length, 'image', 'images')} you attached ${r.images.unused.length === 1 ? 'is' : 'are'} not on the page`, items: r.images.unused });
  if (r.parts?.notes?.length) out.push({ kind: 'notes', title: `${n(r.parts.notes.length, 'line', 'lines')} of your files read as notes to Stardust, not words for the page`, items: r.parts.notes });
  return out; }
// blocks the page uses that another draft made and the site's code does not have yet: the creator is told, and saving the page writes their
// code too (a page is never written with a block the site lacks)
export const earlierLine = (blocks) => ({ kind: 'blocks', title: `This page uses ${blocks.length} block${blocks.length === 1 ? '' : 's'} made in another draft, not in the site's code yet: saving the page writes ${blocks.length === 1 ? 'its' : 'their'} code too`, items: blocks.map((b) => (b.title && b.title !== b.name ? `${b.name}: ${b.title}` : b.name)) });
