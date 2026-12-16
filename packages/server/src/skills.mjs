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
// repository pinned to a commit. The first slot is `audiences`: who visits a page, from its real traffic, sized by the skill in the
// creator's browser (which reads the data with what it has access to) and kept as the page's findings (findings.mjs), the variants'
// brief and facts.
// Stardust keeps the flow and its checks; a skill informs a run, it never bypasses them.
export const SLOTS = ['audiences'];
// how an audiences skill is run in the browser: `optel-cohorts` loads an Optel client and a sizing function from the skill's repository
export const KINDS = ['optel-cohorts'];
const REPO = /^[A-Za-z0-9_.-]{1,60}\/[A-Za-z0-9_.-]{1,80}$/; const REF = /^[0-9a-f]{7,40}$/; const FILE = /^[A-Za-z0-9_./-]{1,160}\.m?js$/; const ID = /^[a-z0-9][a-z0-9-]{0,40}$/;
const clip = (s, n) => String(s ?? '').slice(0, n);
// a click a brief can use: consent, cookie and dialog clicks, undefined, a picture's path and generated class names are left out (the same rule as the canvas)
const BARE = /^(a|button|nav|header|footer|main|div|span|li|ul|ol|section|article|aside|img|picture|svg|p|h[1-6]|form|input|label|select)(\s+(a|button|nav|header|footer|main|div|span|li|ul|ol|section|article|aside|img|picture|svg|p|h[1-6]|form|input|label|select))*$/i;
export const clickOk = (l) => { const s = String(l || '').trim(); return !!s && !/^(undefined|null)$/i.test(s) && !BARE.test(s) && !/consent|cookie|onetrust|accept\s*all|#ens|gdpr|privacy-?banner|\bclose\b|dismiss|modal|dialog/i.test(s)
  && !/\.(png|jpe?g|svg|gif|webp|ico)(\?|$)/i.test(s) && !/\.(sc|css|jsx|emotion)-[a-z0-9]+|[#.][a-z]*-?[0-9a-f]{6,}\b/.test(s); };
export const skillsKey = (site) => `skills:${site.org}/${site.site}`;
// a skill as installed for a site, checked: { id, slot, kind, repo, ref, label, files: { client, size, rules } }, else { error }
export function skillOf(x) {
  if (!x || typeof x !== 'object') return { error: 'No skill.' };
  if (!ID.test(x.id || '')) return { error: 'A skill needs an id: lowercase words joined by hyphens.' };
  if (!SLOTS.includes(x.slot)) return { error: `A skill plugs into one of: ${SLOTS.join(', ')}.` };
  if (!KINDS.includes(x.kind)) return { error: `A skill runs as one of: ${KINDS.join(', ')}.` };
  if (!REPO.test(x.repo || '') || !REF.test(x.ref || '')) return { error: 'A skill comes from a GitHub repository (owner/name) pinned to a commit.' };
  const files = x.files && typeof x.files === 'object' ? x.files : {}; for (const k of ['client', 'size', 'rules']) if (!FILE.test(files[k] || '') || files[k].includes('..')) return { error: `The skill's ${k} file is a path in its repository.` };
  return { id: x.id, slot: x.slot, kind: x.kind, repo: x.repo, ref: x.ref, label: clip(x.label || x.id, 80), files: { client: files.client, size: files.size, rules: files.rules } };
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
