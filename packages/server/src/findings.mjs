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
// Findings and intents: one shape for what any source of evidence observes, and one for what a piece of work is for.
//   finding  what is observed, where, for whom, how strongly, and from where: { id: 'f_…', source: { kind, id, at }, kind, says, where,
//            who, numbers: [{ name, value, of, sampled }], strength, quote, measure, about }. Every source gives findings (usage data, a skill,
//            an attachment, the creator's words, an audit, an outcome); nothing downstream knows which source a finding came from, except to
//            cite it. fix: what the source itself says to do about it, one plain request. An outcome (measures.mjs) says what it is about: the intent, the version, the change, the probe.
//   intent   what a piece of work is for: { id: 'i_…', says, who, reach, where, rests: [finding ids], goal, source, status }.
// findingOf / intentOf check one and trim it to its shape (else { error }); checkFindings / checkIntent say what is wrong with a set
// (figures without their sample, an intent resting on findings that are not there). Today's page data converts to findings one to one:
// the audiences an audiences skill sized (skills.mjs audiencesOf) and the data view (signals.mjs dataView), and findingsText writes them
// for the agent exactly as the data was written before (signalsText), so nothing a run is told changes.
export const SOURCE_KINDS = ['optel', 'skill', 'attachment', 'words', 'audit', 'outcome'];
export const STRENGTHS = ['measured', 'estimated', 'reported', 'assumed'];
// a finding's kind is open (a source may add its own); these are the ones the agent and the checks know
export const KINDS = ['audience', 'traffic', 'reach', 'flow', 'friction', 'content-gap', 'sentiment', 'performance', 'accessibility', 'seo', 'design', 'outcome'];
export const MEASURES = ['reach', 'fold', 'after', 'keep', 'clicks-to', 'nowhere'];
export const REACHES = ['element', 'page', 'block', 'design system'];
export const INTENT_SOURCES = ['stated', 'proposed', 'memory'];
export const INTENT_STATUSES = ['proposed', 'chosen', 'declined', 'done'];

const clip = (s, n) => String(s ?? '').slice(0, n);
const str = (s, n) => { const v = clip(s, n).trim(); return v || undefined; };
const share = (v) => (v != null && Number.isFinite(+v) && +v >= 0 && +v <= 1 ? +v : null);
const num = (v) => (v != null && Number.isFinite(+v) ? +v : null);
const obj = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));
const KIND = /^[a-z][a-z0-9-]{1,40}$/; const FID = /^f_[a-z0-9]{4,40}$/; const IID = /^i_[a-z0-9]{4,40}$/;
const pct = (x) => Math.round(x * 100);

// an id from what a finding is (its source, kind, place and group): the same data read again gives the same ids, so an intent's rests hold
const hash = (s) => { let a = 0x811c9dc5, b = 0x01000193; for (let i = 0; i < s.length; i += 1) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 0x01000193) >>> 0; b = Math.imul(b ^ c, 0x5bd1e995) >>> 0; }
  return `${a.toString(36)}${b.toString(36)}`.slice(0, 14); };
// Words a person reads never carry a finding's id: the run cites findings by id beside its words (cites), and an id that slipped into them is
// taken out. With words after it ("Answers finding f_…: most visits leave"), those say it; alone, what the finding says takes its place.
// known: the findings ({ id, says }), or none
const IDS = /[ \t]*[([]?\b(?:(?:the\s+)?findings?\s+)?\bf_[a-z0-9]{4,40}\b(?:\s*(?:,|&|and|,\s*and)\s*(?:findings?\s+)?f_[a-z0-9]{4,40}\b)*[)\]]?/gi;
export function withoutIds(text, known = []) { const t = String(text ?? ''); if (!/\bf_[a-z0-9]{4,40}\b/i.test(t)) return t;
  const says = new Map((known || []).filter((f) => f?.id && f.says).map((f) => [f.id, String(f.says).replace(/\s+/g, ' ').trim().replace(/[.\s]+$/, '')]));
  const short = (s) => (s.length > 110 ? `${s.slice(0, 110).replace(/\s+\S*$/, '')}…` : s);
  return t.replace(IDS, (all, at) => { const ids = all.match(/f_[a-z0-9]{4,40}/gi); const after = t.slice(at + all.length); const n = ids.length;
    if (/^\s*[([]/.test(all)) return ''; // (a reference beside words that say it)
    const said = [...new Set(ids.map((id) => says.get(id)).filter(Boolean))];
    if (/^\s*[:\u2013\u2014-]\s*\S/.test(after) || !said.length) return n === 1 ? ' a finding' : ` ${n} findings`;
    return ` ${said.map((s) => `“${short(s)}”`).join(' and ')}`; })
    .replace(/[ \t]{2,}/g, ' ').replace(/[ \t]+([.,;:!?])/g, '$1').trim(); }
export const findingId = (...parts) => `f_${hash(parts.map((p) => String(p ?? '')).join('\u0000'))}`;
export const intentId = (...parts) => `i_${hash(parts.map((p) => String(p ?? '')).join('\u0000'))}`;

// (text: the block's own words on the page, its heading, so a person knows which block is meant; selector: where it is on the page)
const whereOf = (w) => (w && typeof w === 'object' ? obj({ site: str(w.site, 160), page: str(w.page, 300), block: str(w.block, 60), text: str(w.text, 120), part: str(w.part, 120), selector: str(w.selector, 300) }) : {});
const whoOf = (w) => (w && typeof w === 'object' && str(w.label, 160) ? obj({ id: str(w.id, 80), label: str(w.label, 160), share: share(w.share), experience: str(w.experience, 160), device: str(w.device, 20), channel: str(w.channel, 80) }) : undefined);
// a measure (DESIGNER.md, Measures): what to count (kind) where (locate), the target in words; a click's destination (to, a path) and the
// device it is read on narrow it; after's block to clear (below); now: its value today, sampled: on how many views
const measureOf = (m) => (m && typeof m === 'object' && MEASURES.includes(m.kind) ? obj({ kind: m.kind, locate: whereOf(m.locate), target: str(m.target, 200), to: str(m.to, 300),
  device: ['mobile', 'desktop'].includes(m.device) ? m.device : undefined, below: m.below && typeof m.below === 'object' ? whereOf(m.below) : undefined, now: share(m.now) ?? undefined,
  sampled: num(m.sampled) ?? undefined }) : undefined);
// what an outcome is about (kind outcome): the intent it answers, the version it was read on, the change it measures, its probe, and what
// its read said (better, worse, the same, or the first number)
const aboutOf = (a) => (a && typeof a === 'object' ? obj({ intent: IID.test(a.intent || '') ? a.intent : undefined, version: str(a.version, 300), change: str(a.change, 300), probe: str(a.probe, 60),
  verdict: ['better', 'worse', 'same', 'baseline'].includes(a.verdict) ? a.verdict : undefined }) : undefined);
const numberOf = (n) => (n && typeof n === 'object' && str(n.name, 120) ? obj({ name: str(n.name, 120), label: str(n.label, 160), from: str(n.from, 160), to: str(n.to, 160), value: num(n.value), of: str(n.of, 120),
  sampled: n.sampled == null ? undefined : num(n.sampled), target: str(n.target, 160), low: n.low === true || undefined, upper: n.upper === true || undefined }) : null);

// one finding, checked and trimmed to its shape, else { error }
export function findingOf(x) {
  if (!x || typeof x !== 'object') return { error: 'No finding.' };
  if (!FID.test(x.id || '')) return { error: 'A finding needs an id (f_…).' };
  const s = x.source || {}; if (!SOURCE_KINDS.includes(s.kind)) return { error: `A finding comes from one of: ${SOURCE_KINDS.join(', ')}.` };
  if (!KIND.test(x.kind || '')) return { error: 'A finding needs a kind: lowercase words joined by hyphens.' };
  const says = str(x.says, 600); if (!says) return { error: 'A finding says what is observed.' };
  if (!STRENGTHS.includes(x.strength)) return { error: `A finding is ${STRENGTHS.join(', ')}.` };
  return obj({ id: x.id, source: obj({ kind: s.kind, id: clip(s.id, 160), at: clip(s.at, 40), label: str(s.label, 80), start: str(s.start, 40), end: str(s.end, 40), days: num(s.days) ?? undefined }),
    kind: x.kind, says, where: whereOf(x.where), who: whoOf(x.who), numbers: (Array.isArray(x.numbers) ? x.numbers : []).slice(0, 40).map(numberOf).filter(Boolean),
    strength: x.strength, quote: str(x.quote, 400), fix: str(x.fix, 300), measure: measureOf(x.measure), about: aboutOf(x.about) });
}

// what is wrong with a set of findings: the figures rule (every figure cited as given, with what it counts and on what sample), shapes
export function checkFindings(list) {
  const out = []; const seen = new Set();
  for (const f of Array.isArray(list) ? list : []) { const at = f?.id || '(no id)'; const c = findingOf(f); if (c.error) { out.push(`${at}: ${c.error}`); continue; }
    if (seen.has(c.id)) out.push(`${at}: the same id twice`); seen.add(c.id);
    for (const n of c.numbers) if (!n.of) out.push(`${at}: the figure "${n.name}" does not say what it counts or is a share of`);
    if ((c.strength === 'measured' || c.strength === 'estimated') && c.numbers.length && !c.numbers.some((n) => n.sampled != null)) out.push(`${at}: a ${c.strength} finding gives the sample its figures rest on`);
    if (c.strength === 'assumed' && c.numbers.length && !c.quote) out.push(`${at}: an assumed finding has figures only in the creator's own words (a quote)`);
    if (c.kind === 'audience' && !c.who) out.push(`${at}: an audience says who it is`); }
  return out;
}

// one intent, checked and trimmed to its shape, else { error }
export function intentOf(x) {
  if (!x || typeof x !== 'object') return { error: 'No intent.' };
  if (!IID.test(x.id || '')) return { error: 'An intent needs an id (i_…).' };
  const says = str(x.says, 600); if (!says) return { error: 'An intent says what the work is for.' };
  if (!REACHES.includes(x.reach)) return { error: `An intent reaches one of: ${REACHES.join(', ')}.` };
  if (!INTENT_SOURCES.includes(x.source)) return { error: `An intent is ${INTENT_SOURCES.join(', ')}.` };
  if (!INTENT_STATUSES.includes(x.status)) return { error: `An intent is ${INTENT_STATUSES.join(', ')}.` };
  const g = x.goal && typeof x.goal === 'object' ? x.goal : null;
  return obj({ id: x.id, says, who: whoOf(x.who), reach: x.reach, where: whereOf(x.where), rests: (Array.isArray(x.rests) ? x.rests : []).filter((r) => FID.test(r || '')).slice(0, 40),
    goal: g && measureOf(g.measure) ? obj({ measure: measureOf(g.measure), now: share(g.now) ?? undefined, aim: ['up', 'down'].includes(g.aim) ? g.aim : undefined }) : undefined, source: x.source, status: x.status });
}

// what is wrong with an intent among the findings known: it rests on findings that are there, a proposed one on at least one (a stated one
// needs none), its reach names where it applies
export function checkIntent(x, findings = []) {
  const c = intentOf(x); if (c.error) return [c.error]; const out = []; const have = new Set((findings || []).map((f) => f?.id));
  for (const r of c.rests) if (!have.has(r)) out.push(`it rests on ${r}, which is not among the findings`);
  if (c.source === 'proposed' && !c.rests.length) out.push('a proposed intent rests on at least one finding');
  if (c.reach === 'block' && !c.where.block) out.push('an intent for a block names the block');
  if (c.reach === 'page' && !c.where.page) out.push('an intent for a page names the page');
  if (c.reach === 'element' && !c.where.selector && !c.where.part) out.push('an intent for an element names it (its selector or part)');
  return out;
}

// The findings a brief starts from (DESIGNER.md, decided 6): measured and large first, about a dozen ticked, the rest left out (tickable)
const RANK = { measured: 0, estimated: 1, reported: 2, assumed: 3 };
export function cutFindings(list, { max = 12 } = {}) {
  const sorted = [...(list || [])].sort((a, b) => (RANK[a.strength] ?? 9) - (RANK[b.strength] ?? 9) || (b.who?.share ?? -1) - (a.who?.share ?? -1));
  return { ticked: sorted.slice(0, max), left: sorted.slice(max) };
}

// ---------- today's page data as findings ----------

// the audiences an audiences skill sized in the creator's browser (skills.mjs audiencesOf): the page's traffic, one finding per audience,
// the flow between them
export function audienceFindings(d) {
  if (!d?.audiences?.length) return [];
  const k = d.skill || {}; const s = d.source || {}; const f = d.facts || {}; const sampled = num(f.sampled);
  const source = obj({ kind: 'skill', id: k.ref ? `${k.id || ''}@${k.ref}` : clip(k.id, 60), at: clip(s.end, 10), label: str(k.id, 60), start: str(s.start, 40), end: str(s.end, 40), days: num(f.days) ?? undefined });
  const where = obj({ site: str(s.domain, 160), page: str(s.path, 300) }); const id = (...p) => findingId('skill', source.id, where.site, where.page, ...p);
  const traffic = { id: id('traffic'), source, kind: 'traffic', where, strength: 'measured',
    says: `${f.views || '?'} views (${f.sampled || '?'} sampled)${f.didNothing != null ? `; ${pct(f.didNothing)}% did nothing on the page` : ''}`,
    numbers: [{ name: 'views', value: num(f.views), of: 'the page', sampled }, ...(f.didNothing != null ? [{ name: 'did nothing', value: f.didNothing, of: 'views', sampled }] : [])] };
  const each = d.audiences.map((x) => ({ id: id('audience', x.id), source, kind: 'audience', where, strength: x.modelled ? 'estimated' : 'measured', says: audienceLine(x),
    who: obj({ id: str(x.id, 80), label: x.label, share: x.share, experience: str(x.experience, 160) }),
    numbers: [{ name: 'views', value: x.share, of: 'the page\'s views', sampled: num(x.sampled), low: x.lowSample || undefined, upper: x.firstVisitAssumed || undefined },
      ...(x.views != null ? [{ name: 'estimated views', value: x.views, of: 'the page' }] : []),
      ...(x.didNothing != null ? [{ name: 'did nothing', value: x.didNothing, of: 'its views' }] : []),
      ...(x.goalRate != null ? [{ name: 'reach its goal', value: x.goalRate, of: 'its views', target: str(x.goal, 120) }] : []),
      ...(x.supportRate != null ? [{ name: 'reach support', value: x.supportRate, of: 'its views', target: str(x.support, 120) }] : []),
      ...(x.topClicks || []).map((c) => ({ name: 'top click', label: c.label, value: c.share, of: 'its clicks' }))] }));
  return [traffic, ...each, ...flowFinding(d.flow, source, where, id, sampled)];
}
const audienceLine = (x) => `${x.label}: ${pct(x.share)}% of views (${x.sampled ?? '?'} sampled${x.lowSample ? ', too few to judge' : ''}${x.modelled ? ', estimated' : ''}${x.firstVisitAssumed ? ', an upper bound' : ''})${x.didNothing != null ? `; ${pct(x.didNothing)}% did nothing` : ''}${x.goalRate != null ? `; ${pct(x.goalRate)}% reach its goal${x.goal ? ` (${x.goal})` : ''}` : ''}${x.topClicks?.length ? `; top clicks: ${x.topClicks.slice(0, 4).map((c) => `${c.label} ${pct(c.share)}%`).join(', ')}` : ''}${x.experience ? `; the experience it is for: ${x.experience}` : ''}`;
const flowFinding = (flow, source, where, id, sampled) => (flow?.links?.length ? [{ id: id('flow'), source, kind: 'flow', where, strength: 'measured', says: 'How visits move through the page: where they come from, what they click first, where they go.',
  numbers: flow.links.map((l) => ({ name: 'visits', from: l.source, to: l.target, value: l.value, of: 'visits', sampled })) }] : []);

// the data view of the page's Optel read (signals.mjs dataView): its traffic, what each block gets, the groups worth a variant, the flow
// a block's numbers per device, when each device has enough views to say something; said in a finding when they are this far apart
const DEVICE_MIN = 20; const DEVICE_GAP = 0.15;
// where visitors stop: a block seen by this many more views (of all views) than anything below it, at the least
export const STOP = 0.25; const DEVICE_LABEL = { mobile: 'phones', desktop: 'desktops' };
const devicesOf = (x) => Object.entries(DEVICE_LABEL).map(([dv, label]) => { const v = x.devices?.[dv]; return v && num(v.sampled) >= DEVICE_MIN ? { label, saw: share(v.saw), ...(share(v.most) > share(v.saw) ? { most: share(v.most) } : {}), clicked: share(v.clicked) ?? 0, sampled: num(v.sampled) } : null; }).filter(Boolean);
// (how far apart two devices are at the least: two ranges that meet are not known to differ)
const sawApart = (a, b) => (a.saw == null || b.saw == null ? 0 : Math.max(a.saw - (b.most ?? b.saw), b.saw - (a.most ?? a.saw), 0));
export function dataViewFindings(d) {
  if (!d?.facts) return [];
  const f = d.facts; const s = d.source || {}; const sampled = num(f.sampled);
  const source = obj({ kind: 'optel', id: `${s.domain || ''}${s.path || ''}`, at: '', days: num(f.days) ?? undefined });
  const where = obj({ site: str(s.domain, 160), page: str(s.path, 300) }); const id = (...p) => findingId('optel', source.id, ...p);
  const traffic = { id: id('traffic'), source, kind: 'traffic', where, strength: 'measured',
    says: `${f.views} views${f.days ? ` in ${f.days} day${f.days === 1 ? '' : 's'}` : ''} (${f.sampled} sampled); ${pct(f.bounce)}% of visits leave without a click`,
    numbers: [{ name: 'views', value: num(f.views), of: 'the page', sampled }, { name: 'leave without a click', value: num(f.bounce), of: 'visits', sampled },
      ...(f.devices || []).map((x) => ({ name: 'device', label: x.device, value: share(x.share), of: 'views' }))] };
  // one finding per block with a reading, said in the page's own block and its words. How many saw it is said only where the visits
  // record it (saw: null where they do not), as certain as it is: a number, or a floor and the most it can be where a view saw or clicked
  // something that could not be placed (most; estimated, not measured). The devices are said inside the finding, where they differ
  const sawSaid = (x) => (x.most == null ? `${pct(x.saw)}%` : x.most >= 1 ? `at least ${pct(x.saw)}%` : `between ${pct(x.saw)}% and ${pct(x.most)}%`);
  const nth = new Map(); const named = (d.sections || []).filter((x) => x.saw != null || x.clicked).map((x) => { const k = (nth.get(x.block) || 0) + 1; nth.set(x.block, k); return { x, k, name: `${x.block}${x.text ? ` ("${x.text}")` : ''}` }; });
  const reach = named.map(({ x, k, name }) => { const dv = devicesOf(x); const apart = dv.length === 2 && (sawApart(dv[0], dv[1]) >= DEVICE_GAP || Math.abs(dv[0].clicked - dv[1].clicked) >= DEVICE_GAP);
    const one = (v) => `${v.saw != null ? `${sawSaid(v)} saw it, ` : ''}${pct(v.clicked)}% clicked in it`;
    return { id: id('reach', x.block, ...(k > 1 ? [k] : [])), source, kind: 'reach', where: obj({ ...where, block: x.block, text: str(x.text, 120), selector: str(x.selector, 300) }), strength: x.most != null ? 'estimated' : 'measured',
      says: `${name}: ${x.saw != null ? `${sawSaid(x)} of views saw it, ${pct(x.clicked)}% clicked in it` : `${pct(x.clicked)}% of views clicked in it`}${apart ? `; ${dv.map((v) => `on ${v.label} ${one(v)}`).join(', ')}` : ''}`,
      numbers: [...(x.saw != null ? [{ name: 'saw', value: x.saw, of: 'views', sampled }, ...(x.most != null ? [{ name: 'saw at most', value: x.most, of: 'views', sampled }] : [])] : []), { name: 'clicked', value: x.clicked, of: 'views', sampled },
        ...dv.flatMap((v) => [...(v.saw != null ? [{ name: 'saw', label: v.label, value: v.saw, of: `views on ${v.label}`, sampled: v.sampled }] : []), ...(v.most != null ? [{ name: 'saw at most', label: v.label, value: v.most, of: `views on ${v.label}`, sampled: v.sampled }] : []), { name: 'clicked', label: v.label, value: v.clicked, of: `views on ${v.label}`, sampled: v.sampled }])],
      ...(x.saw != null ? { measure: { kind: 'reach', locate: { block: x.block }, target: `the ${x.block} block`, now: x.saw, sampled: sampled ?? undefined } } : {}) }; });
  // where visitors stop: a block (placed on the page) that far more views see than anything below it, counted at its surest: the fewest
  // that saw the block against the most that may have seen what comes next. Said of the block that is seen, by what is measured; a block
  // with no reading of its own is never the one named
  const placed = named.filter(({ x }) => x.at != null && x.saw != null);
  const stops = placed.slice(0, -1).map(({ x, k, name }, n) => { const next = placed[n + 1].x; const most = next.most ?? next.saw; if (x.saw - most < STOP) return null;
    return { id: id('stop', x.block, ...(k > 1 ? [k] : [])), source, kind: 'reach', where: obj({ ...where, block: x.block, text: str(x.text, 120), selector: str(x.selector, 300) }), strength: x.most != null || next.most != null ? 'estimated' : 'measured',
      says: `Few visitors go on past ${name}: ${sawSaid(x)} of views saw it, ${sawSaid(next)} saw anything below it`,
      numbers: [{ name: 'saw', value: x.saw, of: 'views', sampled }, { name: 'went on below', value: next.saw, of: 'views', sampled }, ...(next.most != null ? [{ name: 'went on below at most', value: next.most, of: 'views', sampled }] : [])],
      measure: { kind: 'reach', locate: { block: next.block }, target: `what comes after the ${x.block} block`, now: next.saw, sampled: sampled ?? undefined } }; }).filter(Boolean);
  const groups = (d.groups || []).map((g) => ({ id: id('audience', g.key || g.label), source, kind: 'audience', where: obj({ ...where, block: str(g.topBlock, 60) }), strength: 'measured',
    says: `${g.label}: ${pct(g.share)}% of visits, ${pct(g.bounce)}% leave without a click${g.topBlock ? `, most clicks in ${g.topBlock}` : ''}`,
    who: obj({ id: str(g.key, 80), label: g.label, share: g.share, device: str(g.device, 20), channel: str(g.channel, 80) }),
    numbers: [{ name: 'visits', value: g.share, of: 'visits', sampled }, { name: 'leave without a click', value: g.bounce, of: 'its visits' }] }));
  return [traffic, ...reach, ...stops, ...groups, ...flowFinding(d.flow, source, where, id, sampled)];
}
// the page data as findings, whichever its source; each checked (one that fails its shape is left out)
export const findingsOfData = (d) => (d?.audiences ? audienceFindings(d) : dataViewFindings(d)).map(findingOf).filter((f) => !f.error);

// ---------- findings for the agent ----------
const numberNamed = (f, name, label) => f.numbers?.find((n) => n.name === name && (label === undefined || n.label === label));
// a skill's findings as the audiences were written (signals.mjs audiencesText)
function skillText(fs) { const t = fs.find((f) => f.kind === 'traffic'); const s = (t || fs[0]).source; const w = (t || fs[0]).where || {};
  const views = t && numberNamed(t, 'views'); const dn = t && numberNamed(t, 'did nothing');
  const head = `Audiences of ${w.site || 'the page'}${w.page ? w.page : ''} from its real traffic (${s.label || 'an audiences skill'}${s.start ? `, ${String(s.start).slice(0, 10)} to ${String(s.end || '').slice(0, 10)}` : ''}): ${views?.value || '?'} views (${views?.sampled || '?'} sampled)${dn ? `; ${pct(dn.value)}% did nothing on the page` : ''}.`;
  return [head, ...fs.filter((f) => f.kind === 'audience').map((f) => `- ${f.says}.`)].join('\n'); }
// the data view's findings as the data view was written (signals.mjs signalsText)
function optelText(fs) { const t = fs.find((f) => f.kind === 'traffic'); const views = t && numberNamed(t, 'views'); const b = t && numberNamed(t, 'leave without a click'); const days = t?.source?.days;
  const dev = (d) => { const n = t && numberNamed(t, 'device', d); return `${d} ${n?.value == null ? '?' : pct(n.value)}%`; };
  const stop = (f) => f.numbers?.some((n) => n.name === 'went on below'); const reach = fs.filter((f) => f.kind === 'reach' && !stop(f)); const stops = fs.filter((f) => f.kind === 'reach' && stop(f)); const groups = fs.filter((f) => f.kind === 'audience'); const flow = fs.find((f) => f.kind === 'flow');
  return [`${views?.value} views${days ? ` in ${days} days` : ''} (${views?.sampled} sampled); ${pct(b?.value || 0)}% of visits leave without a click; ${['mobile', 'desktop'].map(dev).join(', ')}.`,
    `Blocks (share of views that saw it / clicked in it): ${reach.map((f) => { const saw = f.numbers?.find((n) => n.name === 'saw' && !n.label); const dv = f.says.includes('; on ') ? ` (${f.says.split('; ').slice(1).join('; ')})` : '';
      const most = f.numbers?.find((n) => n.name === 'saw at most'); return `${f.where.block}${f.where.text ? ` ("${f.where.text}")` : ''} ${saw ? `${most ? (most.value >= 1 ? 'at least ' : `${pct(saw.value)}% to `) : ''}${pct(most && most.value < 1 ? most.value : saw.value)}%` : '?'}/${pct(f.numbers?.find((n) => n.name === 'clicked' && !n.label)?.value || 0)}%${dv}`; }).join(', ')}.`,
    ...(stops.length ? [`Where visitors stop: ${stops.map((f) => f.says).join('; ')}.`] : []),
    `Groups worth a variant: ${groups.map((f) => f.says).join('; ') || 'none stands out'}.`,
    `Flow of visits: ${(flow?.numbers || []).slice(0, 14).map((n) => `${n.from} → ${n.to} ${pct(n.value)}%`).join('; ')}.`].join('\n'); }
// any other source's findings: what each says, how strongly, its quote
const HEADS = { optel: 'From the page\'s real visits (Optel)', skill: 'From an evidence skill', attachment: 'From a file the creator attached', words: 'In the creator\'s words', audit: 'From an audit', outcome: 'From what a saved change did' };
const otherText = (fs) => { const s = fs[0].source || {}; const days = s.days ? `${s.days} day${s.days === 1 ? '' : 's'}` : ''; const label = s.label || (s.kind === 'attachment' ? s.id : '');
  const said = [label, days].filter(Boolean).join(', ');
  return [`${HEADS[s.kind] || 'Findings'}${said ? ` (${said})` : ''}:`, ...fs.map((f) => `- ${f.says}${f.strength === 'measured' ? '' : ` (${f.strength})`}${f.quote ? ` ${f.quote}` : ''}${f.where?.selector ? ` [${f.where.selector}]` : ''}`)].join('\n'); };
// the findings as the agent reads them, grouped by their source in the order they came
export function findingsText(findings) {
  const groups = new Map(); for (const f of findings || []) { const k = `${f.source?.kind}\u0000${f.source?.id}`; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(f); }
  // (a usage read, an audiences skill's or the data view's, as it was written before; any other, friction or an evidence skill, as findings)
  const usage = (fs) => fs.some((f) => f.kind === 'traffic');
  return [...groups.values()].map((fs) => (fs[0].source.kind === 'skill' && usage(fs) ? skillText(fs) : fs[0].source.kind === 'optel' && usage(fs) ? optelText(fs) : otherText(fs))).join('\n\n');
}
// a run's findings as it keeps them, for its card: what each says, its kind and strength, and who
export const findingsCard = (findings) => (findings || []).map((f) => obj({ id: f.id, kind: f.kind, says: f.says, strength: f.strength, who: f.who?.label }));
