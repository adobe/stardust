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
// The designer agent (designer.mjs): the brief in a designer's order and its cut, the plan's shape and its citations, the kinds of change,
// friction's remedies and a site's instruction skill; through a variants run: the plan, the variant that carries it, the records.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { planOf, sameSkeleton, designBrief, cutForBrief, findingLine, remediesText, FRICTION_REMEDIES, KINDS, DESIGNER_RULES } from '../src/designer.mjs';
import { skillOf, installSkill, instructionsOf } from '../src/skills.mjs';
import { engineHost } from '../src/handlers.mjs';
import { variantsExtension } from '../src/engine.mjs';
import { memoryFor } from '../src/memorydb.mjs';
import { nodeDb } from '../src/db-node.mjs';
import { fold } from '../src/records.mjs';
import { makeCtx, post, stored, quiet, THREADS_KEY, PID, URL_ATTEND } from './helpers.mjs';

const f = (id, x = {}) => ({ id, source: { kind: 'optel', id: 'p' }, kind: 'reach', says: `finding ${id}`, strength: 'measured', ...x });
const FS = [f('f_aaaa1111', { kind: 'audience', says: 'Phone visitors from search: 54% of visits', who: { label: 'Phone from search', share: 0.54 } }),
  f('f_bbbb2222', { kind: 'friction', says: 'Clicks on the cards\' pictures go nowhere (31% of the cards\' clicks)', where: { block: 'cards' } }),
  f('f_cccc3333', { strength: 'assumed', says: 'Members want rates first' })];

describe('the plan: competing intents, their changes by kind, their citations', () => {
  test('each variant has its intent, the findings it cites and its changes in a designer\'s order; the board keeps its moments', () => {
    const r = planOf({ variants: JSON.stringify([{ slug: 'Phone First', title: 'Phone first', intent: 'Phone visitors from search reach a product in one tap.', for: 'Phone from search', cites: ['f_aaaa1111'],
      changes: [{ kind: 'block', name: 'quick-links', what: 'A strip of product shortcuts', why: 'no block of the site lists shortcuts', cites: ['f_aaaa1111'] },
        { kind: 'behaviour', block: 'cards', name: 'whole-card', what: 'The whole card links to its product', section: 2, cites: ['f_bbbb2222'] },
        { kind: 'content', what: 'The hero line speaks to visitors from search', section: 0, cites: ['f_aaaa1111'] },
        { kind: 'structure', what: 'The cards move up, after the hero', section: 2, cites: ['f_aaaa1111'] }] }]) }, { findings: FS, n: 1 });
    assert.deepEqual(r.said, []); const [v] = r.items; assert.equal(v.slug, 'phone-first'); assert.equal(v.intent, 'Phone visitors from search reach a product in one tap.');
    assert.deepEqual(v.changes.map((c) => c.kind), ['content', 'structure', 'behaviour', 'block']); assert.deepEqual(KINDS, ['content', 'structure', 'design', 'behaviour', 'block']);
    assert.deepEqual(v.cites, ['f_aaaa1111', 'f_bbbb2222']);
    assert.deepEqual(v.moments.map((m) => [m.kind, m.name, m.block]), [['look', 'whole-card', 'cards'], ['block', 'quick-links', '']]); });
  test('a citation of a finding the run does not have is dropped and said; a change citing none says it is a design choice, or is asked to', () => {
    const r = planOf({ variants: [{ slug: 'calm', intent: 'A calmer page.', cites: ['f_zzzz9999'], changes: [{ kind: 'design', block: 'hero', name: 'quiet', what: 'A quieter hero', cites: ['f_zzzz9999', 'f_bbbb2222'] }, { kind: 'content', what: 'Shorter words' }, { kind: 'design', what: 'Softer grounds', choice: true }] }] }, { findings: FS });
    const [v] = r.items; assert.deepEqual(v.changes.find((c) => c.name === 'quiet').cites, ['f_bbbb2222']); assert.equal(v.changes.find((c) => c.what === 'Softer grounds').choice, true);
    assert.match(r.said[0], /^calm: f_zzzz9999 is not among the findings: not cited; "Shorter words" cites no finding: cite the ones behind it, or mark it a design choice/);
    assert.doesNotMatch(r.said.join(' '), /Softer grounds/); });
  test('a new block without why, a change of no known kind, a count that is not the one asked; without findings no citation is asked for', () => {
    const r = planOf({ variants: JSON.stringify([{ slug: 'a', intent: 'x', changes: [{ kind: 'block', name: 'strip', what: 'A strip' }, { kind: 'magic', what: 'Sparkles' }, { kind: 'look', block: 'hero', name: 'warm', what: 'A warmer hero' }] }]) }, { findings: [], n: 2 });
    assert.match(r.said.join(' '), /the new block strip says why no block of the site can carry it/); assert.match(r.said.join(' '), /a change needs a kind .* "Sparkles" left out/);
    assert.match(r.said.join(' '), /the creator asked for 2, the plan has 1/); assert.doesNotMatch(r.said.join(' '), /cites no finding/);
    assert.deepEqual(r.items[0].changes.map((c) => c.kind), ['design', 'block'], 'an older "look" is a design change');
    assert.ok(r.items[0].changes.every((c) => c.choice === true), 'with no findings, a change can only be a design choice');
    const g = planOf({ variants: [{ slug: 'g', intent: 'x', goal: { measure: 'clicks-to', block: 'cards', target: 'the card\'s link', aim: 'up' }, changes: [{ kind: 'content', what: 'y', choice: true }] }, { slug: 'h', intent: 'x', goal: { measure: 'joy' }, changes: [{ kind: 'content', what: 'y', choice: true }] }] }, { findings: [] });
    assert.deepEqual(g.items[0].goal, { measure: { kind: 'clicks-to', locate: { block: 'cards' }, target: 'the card\'s link' }, aim: 'up' }); assert.equal(g.items[1].goal, undefined); assert.match(g.said.join(' '), /h: its goal's measure is one of/);
    assert.match(planOf({ variants: 'nope' }).error, /not a JSON array/); assert.match(planOf({ variants: '[{"slug": ""}]' }).error, /names no variant/); });
});

describe('the brief: the intent and its findings first, in a designer\'s order', () => {
  test('intent, findings with their ids (ticked), left out, content, constraints, memory, output and reach, in that order', () => {
    const b = designBrief({ intent: { id: 'i_abcd1234', says: 'Help phone visitors find a product.', source: 'stated' }, findings: FS, content: 'Group A: 40% of members', files: 1, constraints: 'Keep the legal footer.', memory: 'What Stardust remembers…\n\nMemory:\n\n- a note', output: { what: '2 variants of /attend', reach: 'this page' }, max: 2 });
    const order = ['The intent (i_abcd1234, stated by the creator):\nHelp phone visitors find a product.', 'The findings it rests on, each with its id to cite (2 of 3', 'Left out (weaker or smaller', 'Content and context the creator gave', 'in the 1 file attached below', 'Constraints (what must or must not change):\nKeep the legal footer.', 'Memory:', 'The output: 2 variants of /attend\nIts reach: this page. Nothing you make changes more than that.'];
    const at = order.map((x) => b.text.indexOf(x)); assert.ok(at.every((x) => x >= 0), JSON.stringify(at)); assert.deepEqual([...at].sort((x, y) => x - y), at);
    assert.match(b.text, /- f_aaaa1111 \(audience, measured; Phone from search, 54%\): Phone visitors from search/); assert.match(b.text, /Left out[^\n]*: 1\n- f_cccc3333: Members want rates first/);
    assert.deepEqual(b.ticked.map((x) => x.id), ['f_aaaa1111', 'f_bbbb2222']); });
  test('the cut: measured and large first, about a dozen ticked; the creator\'s picks always in; one ticked back in', () => {
    const many = Array.from({ length: 15 }, (_, i) => f(`f_many${String(i).padStart(4, '0')}`, { strength: i < 3 ? 'assumed' : 'measured', who: { label: `g${i}`, share: i / 100 } }));
    const c = cutForBrief(many); assert.equal(c.ticked.length, 12); assert.equal(c.left.length, 3); assert.ok(c.left.every((x) => x.strength === 'assumed'));
    assert.equal(c.ticked[0].id, 'f_many0014', 'the largest first');
    const p = cutForBrief(many, { picked: ['f_many0000'], tick: ['f_many0001'] }); assert.equal(p.ticked.length, 12); assert.deepEqual(p.ticked.slice(0, 2).map((x) => x.id), ['f_many0000', 'f_many0001']);
    assert.match(designBrief({ intent: { says: 'x' }, findings: [] }).text, /The findings it rests on: none/);
    assert.match(findingLine(f('f_flow0001', { kind: 'flow', says: 'How visits move', numbers: [{ name: 'visits', from: 'search', to: 'cards', value: 0.4 }] })), /How visits move search → cards 40%/); });
});

describe('friction\'s remedies: a catalogue, or the site\'s own', () => {
  test('by default the catalogue; an instruction skill extends it, or replaces it (its front matter says so)', () => {
    assert.match(FRICTION_REMEDIES, /the whole card or tile links to its destination/); assert.equal(remediesText([]), FRICTION_REMEDIES);
    const ext = [{ slot: 'instructions', id: 'ours', label: 'Our remedies', text: '- Dead clicks on tiles: add a "More" link.', mode: 'extend' }];
    assert.match(remediesText(ext), /whole card or tile[\s\S]*The site's own remedies \(Our remedies; guidance, not rules\):\n- Dead clicks on tiles/);
    const rep = remediesText([{ ...ext[0], mode: 'replace' }]); assert.doesNotMatch(rep, /whole card or tile/); assert.match(rep, /Dead clicks on tiles/);
    assert.deepEqual(instructionsOf('---\nmode: replace\n---\n# Ours\n- x'), { mode: 'replace', text: '# Ours\n- x' }); assert.equal(instructionsOf('- y').mode, 'extend'); assert.equal(instructionsOf('---\nmode: replace\n---\n'), null);
    const sk = skillOf({ slot: 'instructions', kind: 'remedies', repo: 'acme/skills', ref: 'abcdef1', files: { text: 'remedies.md' }, label: 'Our remedies' }); assert.equal(sk.id, 'our-remedies');
    assert.ok(skillOf({ slot: 'instructions', kind: 'remedies', repo: 'acme/skills', ref: 'abcdef1', files: { text: 'run.js' } }).error); assert.ok(skillOf({ slot: 'evidence', kind: 'remedies', repo: 'acme/skills', ref: 'abcdef1', files: { text: 'a.md' } }).error);
    const two = installSkill(installSkill([], sk).list, { ...sk, id: 'other' }); assert.deepEqual(two.list.map((x) => x.id), ['other']); assert.deepEqual(two.replaced, ['our-remedies']); });
  test('installed from its repository (read once, never run), the run gets its remedies in its instructions', async () => {
    const ctx = makeCtx({}); ctx.skillFetch = async (u) => (/remedies\.md$/.test(u) ? new Response('---\nmode: replace\n---\n- Tiles: one link each.') : new Response('', { status: 404 }));
    const r = await post(ctx, 'skills/install', { skill: { slot: 'instructions', kind: 'remedies', repo: 'acme/skills', ref: 'abcdef1', files: { text: 'remedies.md' }, label: 'Ours' } });
    assert.equal(r.status, 200); const kept = r.body.skills[0]; assert.equal(kept.mode, 'replace'); assert.equal(kept.text, '- Tiles: one link each.');
    assert.equal((await post(ctx, 'skills/install', { skill: { slot: 'instructions', kind: 'remedies', repo: 'acme/skills', ref: 'abcdef1', files: { text: 'gone.md' } } })).status, 422); });
});

// a variants run with the real host: the page's findings, a plan that cites them, a variant that carries it, the run's record
const PLAIN = '<div>\n<div class="hero">\n<div>\n<div>\n<h1>Come along</h1>\n<p>Join us.</p>\n<p><strong><a href="/tickets">Get tickets</a></strong></p>\n</div>\n</div>\n</div>\n</div>\n<div>\n<div class="cards">\n<div><div><p>A talk</p><p><a href="/a">Read</a></p></div></div>\n</div>\n</div>';
const DRAWN = [{ block: 'hero', classes: [], html: '<div class="hero block"><div><div><h1>Attend</h1></div></div></div>', css: '' }, { block: 'cards', classes: [], html: '<div class="cards block"></div>', css: '' }];
const USAGE = { 'blockusage2:example/demo': { usage: { hero: { total: 4, combos: { '': 4 }, examples: {} }, cards: { total: 3, combos: { '': 3 }, examples: {} } }, content: [], pages: 3, where: {}, at: new Date().toISOString() } };
const VIEW = { facts: { views: 1300, sampled: 13, days: 30, bounce: 0.54, devices: [{ device: 'mobile', share: 0.5 }] }, source: { domain: 'main--demo--example.aem.page', path: '/attend' },
  sections: [{ block: 'hero', saw: 1, clicked: 0.08 }, { block: 'cards', saw: 0.85, clicked: 0.38 }], groups: [{ key: 'mobile-search', label: 'Phone visitors from search', share: 0.54, bounce: 0.86, topBlock: 'hero', device: 'mobile' }], flow: { links: [] } };
describe('a variants run: the plan, its citations and kinds, carried to the variant and its records', () => {
  test('the plan cites the page\'s findings by id; the variant carries its intent, citations and changes; the record keeps each change\'s kind, intent and citations', async () => {
    const ctx = { ...makeCtx({ seed: { [THREADS_KEY]: [], [`variantsdata:${PID}`]: VIEW, ...USAGE } }), db: nodeDb(':memory:') }; const host = engineHost(ctx.store, {}, { db: ctx.db }); const calls = [];
    const engine = { async start(o) { calls.push(o); const [phone, cards] = o.doc.findings.filter((id) => /^f_/.test(id)); void cards;
        await host.made(o.doc, 'plans', { variants: JSON.stringify([{ slug: 'phone-first', title: 'Phone first', intent: 'Phone visitors from search reach the talks in one tap.', for: 'Phone visitors from search', cites: [phone], goal: { measure: 'clicks-to', block: 'cards', target: 'a talk', aim: 'up' },
          changes: [{ kind: 'design', block: 'hero', name: 'quick-start', what: 'A hero that leads to the talks', section: 0, cites: [phone] }, { kind: 'structure', what: 'The talks move up', section: 1, cites: [phone] }, { kind: 'content', what: 'A friendlier line', choice: true }] }]) }, 'c0');
        await host.made(o.doc, 'look', { block: 'hero', class: 'quick-start', note: 'Leads to the talks.', css: '.hero.quick-start { padding: 1rem; }' }, 'c1');
        await host.made(o.doc, 'variant', { slug: 'phone-first', title: 'Attend', intent: 'For phone visitors from search.', signals: '54% of visits', sections: JSON.stringify([{ from: 1 }, { from: 0, look: { block: 'hero', class: 'quick-start' } }]) }, 'c2');
        host.started(o.doc, { conv: 5, sub: 1 }); return { convId: 5, subId: 1 }; },
      tools: async () => [], wait: async () => ({ status: 'done', answer: 1 }), answer: async () => 'One variant.', progress: (k, s) => host.progress(k, s) };
    host.attach(engine); ctx.engine = engine; ctx.waitUntil = () => {};
    const ev = await quiet(async () => { const r = await post(ctx, 'variants/make', { followUp: 'help phone visitors reach the talks', constraints: 'Keep the tickets button.', n: 1, blocks: ['hero', 'cards'], rendered: DRAWN, plain: PLAIN }); const out = []; for await (const x of r.stream) out.push(x); await r.job; return out; });
    const input = calls[0].input; assert.match(input, /^The intent \(i_[a-z0-9]+, stated by the creator\):\nhelp phone visitors reach the talks\n\nThe findings it rests on, each with its id to cite/); assert.match(input, /Constraints \(what must or must not change\):\nKeep the tickets button\./);
    assert.ok(input.indexOf('Constraints') < input.indexOf('The output:') && input.indexOf('The output:') < input.indexOf('The page as it is'));
    assert.match(calls[0].doc.remedies, /whole card or tile links/);
    const plans = (await stored(ctx)).at(-1).entries.find((e) => e.plans); assert.deepEqual(plans.plans.items[0].changes.map((c) => c.kind), ['content', 'structure', 'design']);
    const v = ev.at(-1).set.variants[0]; assert.equal(v.name, 'Phone first', 'the plan\'s name, not the document\'s title'); assert.equal(v.title, 'Attend');
    assert.equal(ev.at(-1).set.probes?.[v.path]?.[0]?.kind, 'clicks-to', 'its probe from the goal the plan gives its intent'); assert.equal(v.answers, 'Phone visitors from search reach the talks in one tap.'); assert.equal(v.cites.length, 1); assert.deepEqual(v.changes.map((c) => c.kind), ['content', 'structure', 'design']);
    const recs = (await memoryFor({ ...ctx, memory: null }).records({ site: 'main--demo--example.aem.page', pages: [PID] })).filter((r) => r.step === 'run');
    const ch = recs[0].changes; const box = ch.find((c) => c.on?.startsWith('variant:')); const look = ch.find((c) => c.on === 'look:hero:quick-start');
    assert.equal(box.kind, 'page'); assert.match(box.intent, /^i_/); assert.deepEqual(box.cites, v.cites);
    assert.deepEqual(ch.filter((c) => c.in === box.on).map((c) => [c.kind, c.choice || false]), [['content', true], ['structure', false]]); assert.equal(look.kind, 'design'); assert.deepEqual(look.cites, v.cites); assert.equal(look.intent, box.intent);
    const intents = await ctx.db.prepare("SELECT status, source, data FROM intents WHERE id = ?").bind(box.intent).first(); assert.equal(intents.status, 'proposed'); assert.equal(JSON.parse(intents.data).says, v.answers);
    // a saved variant: its own changes stand where it stands
    await post(ctx, 'variants/written', { setId: ev.at(-1).set.id, urls: { [v.path]: `https://main--demo--example.aem.page${v.path}` } });
    const all = await memoryFor({ ...ctx, memory: null }).records({ site: 'main--demo--example.aem.page', pages: [PID] }); assert.ok(fold(all).filter((c) => c.in === box.on).every((c) => c.status === 'saved')); });
  test('the agent\'s instructions: the designer\'s rules and the remedies; the plan tool; no signature moments', () => {
    const ext = variantsExtension({}); const names = ext.tools.map((t) => t.name); assert.ok(names.includes('plan') && names.includes('plan_look') && !names.includes('plan_variants'));
    assert.match(DESIGNER_RULES, /content .*, structure .*, design .*, behaviour .*, and a new block where no block of the site, even with a new look, gives the part the form it needs/); assert.match(DESIGNER_RULES, /a design choice, and says so/); assert.match(DESIGNER_RULES, /never propose a wider one/);
    void URL_ATTEND; });
});

describe('two variants that would read as one page', () => {
  const V = (...vs) => ({ variants: JSON.stringify(vs.map(([slug, parts]) => ({ slug, intent: 'x', changes: [{ kind: 'design', what: 'x' }], parts }))) });
  const own = (...n) => n.map((from) => ({ from }));
  test('the same parts in the same order, the same opening, or the page as it is but for its opening: said, to be planned again', () => {
    assert.match(sameSkeleton(V(['a', own(0, 2, 1)], ['b', own(0, 2, 1)]), { total: 3 }), /a and b have the same parts in the same order/);
    assert.match(sameSkeleton(V(['a', own(0, 2, 1)], ['b', own(0, 1)]), { total: 3 }), /a and b open the same way \(the page's section 0\)/);
    assert.match(sameSkeleton(V(['a', [{ block: 'strip' }, ...own(1, 2, 3)]], ['b', own(2, 1)]), { total: 4 }), /^a is the page as it is, but for its opening$/); });
  test('two of their own, a look of its own on the opening, one variant, or one thing asked to vary: nothing said', () => {
    assert.equal(sameSkeleton(V(['a', [{ block: 'statement' }, ...own(2, 1)]], ['b', own(1, 0, 3)]), { total: 4 }), '');
    assert.equal(sameSkeleton(V(['a', [{ from: 0, look: 'panel' }, ...own(2)]], ['b', [{ from: 0, look: 'figures' }, ...own(3, 1)]]), { total: 4 }), '');
    assert.equal(sameSkeleton(V(['a', own(0, 1, 2)]), { total: 3 }), ''); assert.equal(sameSkeleton({ ...V(['a', own(0, 1, 2)], ['b', own(0, 1, 2)]), only: 'the heading' }, { total: 3 }), '');
    assert.equal(sameSkeleton({ variants: 'nope' }), ''); assert.equal(sameSkeleton(V(['a', []], ['b', []]), { total: 3 }), '', 'no parts told: not held against it'); });
});
