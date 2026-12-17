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
// Skills plugged into Stardust Live: a site's own way of thinking at a named point of the flow (a slot), from an Agent Skill in a git
// repository pinned to a commit. Two slots so far, both evidence (DESIGNER.md, "Evidence skills"): they run in the creator's browser, in the
// extension's sandbox (a Worker in an offscreen document, its network only through the background's named operations: BROWSER.md, decided 4),
// never in the page, and what they return becomes the page's findings (findings.mjs).
//   audiences  who visits a page, from its real traffic: the first slot, kept for the skills installed in it
//   evidence   anything a team writes that reads evidence into findings
//   instructions  how the site wants Stardust to work at a point of the flow: its remedies for friction (kind remedies, a Markdown file
//              read by the server at install, never run), which extend the agent's catalogue, or replace it (front matter `mode: replace`)
// A kind is how Stardust runs a skill, not what it is about:
//   browser-module  a module of the skill's ({ files: { module } }) exporting run({ page, optel }) → { findings }: `optel` is the Optel client
//                   (optel-client.js, plain) whose loadBundles reads the page's site through the background, the domain key held there
//   optel-cohorts   the first audiences skill, unchanged for its author (an Optel client, a sizing function and the site's rules), run through
//                   an adapter as a browser module: its sizing becomes the audiences (audiencesOf), then findings (audienceFindings)
// Stardust keeps the flow and its checks; a skill informs a run, it never bypasses them.
import { findingOf, checkFindings } from './findings.mjs';

export const SLOTS = ['audiences', 'evidence', 'instructions'];
export const KINDS = ['optel-cohorts', 'browser-module', 'remedies'];
// the files each kind runs, as paths in the skill's repository
export const FILES = { 'optel-cohorts': ['client', 'size', 'rules'], 'browser-module': ['module'], remedies: ['text'] };
const REPO = /^[A-Za-z0-9_.-]{1,60}\/[A-Za-z0-9_.-]{1,80}$/; const REF = /^[0-9a-f]{7,40}$/; const FILE = /^[A-Za-z0-9_./-]{1,160}\.m?js$/; const MD = /^[A-Za-z0-9_./-]{1,160}\.md$/; const ID = /^[a-z0-9][a-z0-9-]{0,40}$/;
const clip = (s, n) => String(s ?? '').slice(0, n);
// a click a brief can use: consent, cookie and dialog clicks, undefined, a picture's path and generated class names are left out (the same rule as the canvas)
const BARE = /^(a|button|nav|header|footer|main|div|span|li|ul|ol|section|article|aside|img|picture|svg|p|h[1-6]|form|input|label|select)(\s+(a|button|nav|header|footer|main|div|span|li|ul|ol|section|article|aside|img|picture|svg|p|h[1-6]|form|input|label|select))*$/i;
export const clickOk = (l) => { const s = String(l || '').trim(); return !!s && !/^(undefined|null)$/i.test(s) && !BARE.test(s) && !/consent|cookie|onetrust|accept\s*all|#ens|gdpr|privacy-?banner|\bclose\b|dismiss|modal|dialog/i.test(s)
  && !/\.(png|jpe?g|svg|gif|webp|ico)(\?|$)/i.test(s) && !/\.(sc|css|jsx|emotion)-[a-z0-9]+|[#.][a-z]*-?[0-9a-f]{6,}\b/.test(s); };
export const skillsKey = (site) => `skills:${site.org}/${site.site}`;
// a skill as installed for a site, checked: { id, slot, kind, repo, ref, label, files: { client, size, rules } | { module } }, else { error }.
// Its id, when not given, is made from its name (else its repository's): what the install screen asks for is what a person knows.
const idFrom = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 41).replace(/-+$/, '');
export function skillOf(x) {
  if (!x || typeof x !== 'object') return { error: 'No skill.' };
  const id = x.id ? String(x.id) : idFrom(x.label) || idFrom(String(x.repo || '').split('/')[1]);
  if (!ID.test(id)) return { error: 'A skill needs an id: lowercase words joined by hyphens.' };
  if (!SLOTS.includes(x.slot)) return { error: `A skill plugs into one of: ${SLOTS.join(', ')}.` };
  if (!KINDS.includes(x.kind)) return { error: `A skill runs as one of: ${KINDS.join(', ')}.` };
  if (x.kind === 'optel-cohorts' && x.slot !== 'audiences') return { error: 'An optel-cohorts skill plugs into the audiences slot.' };
  // (the audiences slot runs the cohorts kind only: a browser module installed there would never run)
  if (x.kind === 'browser-module' && x.slot !== 'evidence') return { error: 'A browser module plugs into the evidence slot.' };
  if ((x.kind === 'remedies') !== (x.slot === 'instructions')) return { error: 'An instruction skill is a remedies file, in the instructions slot.' };
  if (!REPO.test(x.repo || '') || !REF.test(x.ref || '')) return { error: 'A skill comes from a GitHub repository (owner/name) pinned to a commit.' };
  const files = x.files && typeof x.files === 'object' ? x.files : {}; for (const k of FILES[x.kind]) if (!(x.kind === 'remedies' ? MD : FILE).test(files[k] || '') || files[k].includes('..')) return { error: `The skill's ${k} file is a path in its repository.` };
  return { id, slot: x.slot, kind: x.kind, repo: x.repo, ref: x.ref, label: clip(x.label || id, 80), files: Object.fromEntries(FILES[x.kind].map((k) => [k, files[k]])) };
}
// How many of each slot run on a page (the extension's evidence operation): one audiences skill, up to four evidence skills.
export const RUNS = { audiences: 1, evidence: 4 };
// A checked skill added to a site's list (skillOf first), as the install screen adds it: the same id again takes its own place (a new
// commit); a second audiences skill takes the first one's place (only one sizes the audiences); a fifth evidence skill is refused, since it
// would not run. { list, replaced: [ids] } or { error }
// ---------- the files a skill runs, checked by their content (docs/security.md, "Skills") ----------
// A skill's files are code from someone's repository, run in every teammate's sandbox. Its commit pins them; a digest of each file's content,
// recorded by this server when the skill is installed, makes that a check: the sandbox runs a file only when what it fetched has the digest
// recorded. A skill's files are its entry files and what they import from their own repository (relative imports, followed).
const hexOf = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
export const sha256Hex = async (text) => hexOf(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(text))));
export const MAX_SKILL_FILES = 60; const MAX_SKILL_BYTES = 2_000_000;
// what a module's text imports from its own repository: { 'the specifier as written': the file's path }. Found by the words (from '…',
// import '…', import('…')), so a specifier quoted in a comment is found too: it is asked for like the others and left out when not there
const SPEC = /(?:\bfrom\s*|\bimport\s*\(?\s*)(['"])(\.{1,2}\/[^'"\n]{1,300})\1/g;
export function importsOf(text, path) { const out = {}; for (const m of String(text || '').matchAll(SPEC)) { let p = null; try { p = decodeURIComponent(new URL(m[2], `https://r/${path}`).pathname.slice(1)); } catch {}
  if (p && p !== path && FILE.test(p) && !p.includes('..')) out[m[2]] = p; } return out; }
// At install: every file of the skill read where the browser will read it (its repository at the pinned commit), each with the digest of its
// content. → { digests: { path: sha256 } }, or { missing: { path, why } } for an entry file that is not there, or { error }
export async function skillDigests(sk, get = globalThis.fetch, { cdn } = {}) { const base = skillBase(sk, cdn); const entries = new Set(Object.values(sk.files || {})); const queue = [...entries]; const digests = {};
  while (queue.length) { const p = queue.shift(); if (p in digests) continue; const entry = entries.has(p); if (Object.keys(digests).length >= MAX_SKILL_FILES) return { error: `The skill has more than ${MAX_SKILL_FILES} files.` };
    let r = null; try { r = await get(base + p); } catch { if (entry) return { missing: { path: p, why: 'could not be reached' } }; return { error: `${p} could not be reached.` }; }
    if (!r?.ok) { if (entry) return { missing: { path: p, why: r?.status === 404 ? 'is not there' : `answered ${r?.status}` } }; if (r?.status === 404) continue; return { error: `${p} answered ${r?.status}.` }; } // (not there: a specifier in a comment, or a file the skill reaches for only elsewhere)
    const text = await r.text(); if (text.length > MAX_SKILL_BYTES) return { error: `${p} is too large for a skill's file.` };
    digests[p] = await sha256Hex(text); queue.push(...Object.values(importsOf(text, p))); }
  return { digests }; }
// In the browser, before a skill runs: each of its files fetched (get) and kept only when its content has the digest recorded at install.
// → { sources: { path: text }, imports: { path: { specifier: path } } } for the sandbox, or { error } saying which file and why: nothing runs
export const NO_DIGESTS = 'This skill was installed before its files were checked: it runs once Stardust has recorded them (open the page again), or install it again.';
export async function skillSources(sk, base, get) { const digests = sk?.digests && typeof sk.digests === 'object' ? sk.digests : null; const entries = Object.values(sk?.files || {});
  if (!digests || !entries.length || !entries.every((f) => /^[0-9a-f]{64}$/.test(digests[f] || ''))) return { error: NO_DIGESTS }; const sources = {};
  for (const [p, d] of Object.entries(digests).slice(0, MAX_SKILL_FILES)) { if (!FILE.test(p) || p.includes('..')) return { error: `The skill names a file that is not a path in its repository: not run.` }; let text = null;
    try { const r = await get(base + p); if (!r?.ok) return { error: `The skill's file ${p} could not be read (${r?.status}): the skill was not run.` }; text = await r.text(); } catch { return { error: `The skill's file ${p} could not be reached: the skill was not run.` }; }
    if ((await sha256Hex(text)) !== d) return { error: `The skill's file ${p} is not the file that was installed: its content has changed where it is kept. The skill was not run; install it again if the change is meant.` };
    sources[p] = text; }
  return { sources, imports: Object.fromEntries(Object.keys(sources).map((p) => [p, Object.fromEntries(Object.entries(importsOf(sources[p], p)).filter(([, dep]) => dep in sources))])) }; }

export function installSkill(list, sk, { by = '', at = '' } = {}) {
  const have = (Array.isArray(list) ? list : []).filter((x) => x?.id !== sk.id); const replaced = (list || []).some((x) => x?.id === sk.id) ? [sk.id] : [];
  const same = have.filter((x) => x.slot === sk.slot);
  if (sk.slot === 'evidence' && same.length >= RUNS.evidence) return { error: `A page runs up to ${RUNS.evidence} evidence skills: remove one of ${same.map((x) => x.label || x.id).join(', ')} first.` };
  const one = sk.slot === 'audiences' || sk.slot === 'instructions'; // (one audiences skill sizes the audiences; one set of the site's remedies)
  const out = one ? have.filter((x) => x.slot !== sk.slot) : have; if (one) replaced.push(...same.map((x) => x.id));
  return { list: [...out, { ...sk, by: clip(by, 120), at: clip(at, 40) }], replaced };
}
// an instruction skill's text as kept (read at install, where the browser would load it): its front matter's mode (replace, else extend)
// and its body, at most 8000 characters; null when there is nothing to read
export function instructionsOf(md) { const s = String(md || ''); const fm = /^---\s*\n([\s\S]*?)\n---\s*\n?/.exec(s); const body = (fm ? s.slice(fm[0].length) : s).trim();
  if (!body) return null; return { mode: /^mode:\s*replace\s*$/im.test(fm?.[1] || '') ? 'replace' : 'extend', text: body.slice(0, 8000) }; }
// where the extension's sandbox loads a skill's files from: its repository at the pinned commit, as jsDelivr serves GitHub
export const skillBase = (sk, cdn = 'https://cdn.jsdelivr.net/gh/') => `${cdn}${sk.repo}@${sk.ref}/`;
// what a browser module returned, as findings: each checked and given the skill as its source (a skill cannot claim another source), the
// figures rule applied (a finding that breaks it is left out, with why); { findings, left: [why…] }
export function evidenceOf(result, sk, { at = '' } = {}) {
  const list = Array.isArray(result?.findings) ? result.findings.slice(0, 60) : []; const source = { kind: 'skill', id: `${clip(sk?.id, 60)}@${clip(sk?.ref, 40)}`, at: clip(at, 10), label: clip(sk?.label || sk?.id, 80) };
  const left = []; const findings = [];
  for (const raw of list) { const f = findingOf({ ...(raw && typeof raw === 'object' ? raw : {}), source: { ...source, ...(raw?.source?.start ? { start: raw.source.start, end: raw.source.end } : {}) } });
    if (f.error) { left.push(`${raw?.id || '(no id)'}: ${f.error}`); continue; } const bad = checkFindings([f]); if (bad.length) { left.push(...bad); continue; }
    if (findings.some((x) => x.id === f.id)) { left.push(`${f.id}: the same id twice`); continue; } findings.push(f); }
  return { findings, left };
}
// what a browser sized for a page (an audiences skill's result), checked and trimmed to what a run and the canvas need
const num = (v, lo = 0, hi = 1e12) => (Number.isFinite(+v) && +v >= lo && +v <= hi ? +v : null);
const share = (v) => num(v, 0, 1);
export function audiencesOf(d) {
  if (!d || typeof d !== 'object' || !Array.isArray(d.audiences)) return null;
  const aud = d.audiences.slice(0, 16).map((x) => ({ id: clip(x?.id, 60), label: clip(x?.label, 120), experience: clip(x?.experience, 120), share: share(x?.share), views: num(x?.views), sampled: num(x?.sampled),
    lowSample: !!x?.lowSample, modelled: !!x?.modelled, firstVisitAssumed: !!x?.firstVisitAssumed, didNothing: share(x?.didNothing), goalRate: share(x?.goalRate), supportRate: share(x?.supportRate), goal: clip(x?.goal, 120), support: clip(x?.support, 120),
    topClicks: (Array.isArray(x?.topClicks) ? x.topClicks : []).slice(0, 24).map((c) => ({ label: clip(c?.label, 120), share: share(c?.share) })).filter((c) => clickOk(c.label)).slice(0, 6) })).filter((x) => x.id && x.label && x.share != null);
  if (!aud.length) return null;
  const f = d.facts || {}; const s = d.source || {}; const k = d.skill || {};
  const flow = { nodes: (Array.isArray(d.flow?.nodes) ? d.flow.nodes : []).slice(0, 40).map((n) => clip(n, 120)), links: (Array.isArray(d.flow?.links) ? d.flow.links : []).slice(0, 80).map((l) => ({ source: clip(l?.source, 120), target: clip(l?.target, 120), value: share(l?.value) })).filter((l) => l.value) };
  return { kind: 'audiences', skill: { id: clip(k.id, 60), repo: clip(k.repo, 140), ref: clip(k.ref, 40) }, source: { domain: clip(s.domain, 120), path: clip(s.path, 200), start: clip(s.start, 40), end: clip(s.end, 40), weeks: num(s.weeks, 0, 520) },
    facts: { views: num(f.views), sampled: num(f.sampled), didNothing: share(f.didNothing), days: num(f.days, 0, 3650) }, audiences: aud, flow, groups: [] };
}
