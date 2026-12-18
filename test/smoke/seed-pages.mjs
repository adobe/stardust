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
// The page's board for the smoke test: /blocks with two runs of variants, the second made from a variant of the first (each a draft, its
// document in its run's thread, each section's source and whether it changed recorded as the engine records them), written into a fresh
// state before the API starts, for one space.
import { writeFile } from 'node:fs/promises';
import path from 'node:path';

const SEC = { teaser: '<div class="teaser"><div><div><h2>A teaser</h2><p>Its words.</p></div></div></div>', wide: '<div class="teaser wide"><div><div><h2>A wide teaser</h2><p>Its words.</p></div></div></div>', quote: '<div class="quote"><div><div><p>A quote.</p></div></div></div>' };
const long = (n) => Array.from({ length: n }, (_, i) => `<div><h2>Section ${i + 4}</h2><p>${'Words that make the page long. '.repeat(30)}</p></div>`).join('');
const doc = (secs, n) => `<body><header></header><main>${secs.map((x) => `<div>${x}</div>`).join('')}${long(n)}</main><footer></footer></body>`;
const AT = '2026-12-16T10:00:00.000Z', AT2 = '2026-12-16T11:00:00.000Z';
// (the first set is one from before, beside its page; the second is kept among the site's drafts, where sets are written now: site-write.mjs)
const BESIDE = '/blocks/variants', DRAFTS = '/drafts/stardust/blocks/variants';
function variant(setId, folder, slug, title, secs, from, changed, extra = 0, base = BESIDE) {
  return { setId, path: `${base}/${folder}/${slug}`, slug, title, description: title, intent: `${title}.`, audience: 'Everyone', signals: '', bends: '', html: doc(secs, extra), plan: '[]', blocks: [], looks: [],
    from: [...from, ...Array(extra).fill(null)], changed: [...changed, ...Array(extra).fill(false).map((_, i) => i === 4)], callId: `c_${slug}` }; }
// the looks made in the seeded runs, kept with their sets: one of CSS only, one with behaviour (a script that marks its blocks)
const LOOKS = [{ block: 'quote', class: 'bold-quote', note: 'A bolder quote', css: '.quote.bold-quote p { letter-spacing: 3px; }', js: '' },
  { block: 'teaser', class: 'clicky', note: 'A teaser that opens', css: '.teaser.clicky h2 { letter-spacing: 2px; }', js: "(function(){document.querySelectorAll('.teaser.clicky').forEach(function(b){b.dataset.clicky='1';});})()" }];
export const SEEDED = { quoteFirst: `${BESIDE}/set-aaaaa1/quote-first`, bolder: `${DRAFTS}/set-bbbbb2/quote-first-bold`, runLook: 'p_runlook1', commentChange: 'p_comment1', short: `${BESIDE}/set-aaaaa1/short` };
// /eds (an Edge Delivery page decorated by its site's code in the browser): one run, one draft, the cards block moved to the top
const EDS = { hero: '<div class="hero"><div><div><h1>An opening</h1><p>Its words.</p></div></div></div>', cards: '<div class="cards"><div><div><h3>One</h3><p>The first card.</p></div></div><div><div><h3>Two</h3><p>The second card.</p></div></div><div><div><h3>Three</h3><p>The third card.</p></div></div></div>', text: '<p>A closing paragraph.</p>' };
export const SEEDED_EDS = { set: 'vs_eeeee5', cardsFirst: '/drafts/stardust/eds/variants/set-eeeee5/cards-first' };
export async function seedPages(dir, { port, space }) {
  const pid = `u_127_0_0_1_${port}_blocks`; const file = (k) => path.join(dir, `${k.replace(/[:/]/g, '_')}.json`);
  const A = [variant('vs_aaaaa1', 'set-aaaaa1', 'quote-first', 'Quote first', [SEC.quote, SEC.teaser.replace('A teaser', 'The teaser, sharper'), SEC.wide], [2, 0, 1], [false, true, false], 10),
    variant('vs_aaaaa1', 'set-aaaaa1', 'short', 'Short page', [SEC.teaser.replace('class="teaser"', 'class="teaser clicky"'), SEC.wide.replace('Its words.', 'Fewer words.')], [0, 1], [true, true]),
    variant('vs_aaaaa1', 'set-aaaaa1', 'wide-only', 'Wide only', [SEC.wide.replace('A wide teaser', 'Only the wide one'), SEC.quote], [1, 2], [true, false], 10)];
  const B = [variant('vs_bbbbb2', 'set-bbbbb2', 'quote-first-bold', 'Quote first, bolder', [SEC.quote.replace('A quote.', 'A bolder quote.').replace('class="quote"', 'class="quote bold-quote"'), SEC.teaser, SEC.wide], [0, 1, 2], [true, false, false], 10, DRAFTS)];
  const entry = (v, from) => ({ id: `e_${v.slug}`, author: 'stardust', text: v.title, at: AT, variant: v, node: `variant:${v.path}`, from });
  const thread = (id, setId, at, text, vs, from) => ({ id, kind: 'designer', selector: 'main', offset: { x: 0.5, y: 0 }, label: 'Variants of this page', title: 'Variants of this page', createdAt: at, variants: { setId }, engine: { conv: 1, sub: 1, done: true }, entries: [{ id: `e_${id}`, author: 'designer', text, at }, ...vs.map((v) => entry(v, from))] });
  const draft = ({ html, callId, plan, ...v }) => ({ ...v, draft: true });
  const set = (id, at, threadId, followUp, vs, from) => ({ id, folder: vs[0].path.replace(/\/[^/]+$/, ''), at, threadId, ...(from ? { from } : {}), doc: { kind: 'variants', url: `http://127.0.0.1:${port}/blocks`, path: '/blocks' }, followUp, variants: vs.map(draft), made: { looks: LOOKS.filter((l) => vs.some((v) => v.html.includes(l.class))), blocks: [] } });
  // (the first run also made a look, kept in its thread as shown, and a comment of the page changed it: the page draws the comment's change
  // and nothing of the run, which lives on the board)
  const runs = [thread('t_a', 'vs_aaaaa1', AT, 'Make 3 variants', A, 'page:/blocks'), thread('t_b', 'vs_bbbbb2', AT2, 'Make a variant of it', B, `variant:${A[0].path}`)];
  runs[0].entries.push({ id: 'e_runlook', author: 'stardust', text: 'run-look: a look made in the run', at: AT, proposal: { id: SEEDED.runLook, note: 'A look made in the run', shown: true, ops: [{ op: 'style', css: '.teaser.run-look { outline: 3px solid rgb(255, 0, 0); }\nmain { --sl-run-look: 1; }' }], reach: { level: 'variant', block: 'teaser', classes: ['run-look'], look: { class: 'run-look', note: 'A look made in the run', from: [] } } } });
  const comment = { id: 't_c', kind: 'designer', selector: 'main', offset: { x: 0.5, y: 0 }, label: 'Page', createdAt: AT2, entries: [{ id: 'e_c1', author: 'designer', text: 'More air around the page', at: AT2 }, { id: 'e_c2', author: 'stardust', text: 'More air around the page.', at: AT2, proposal: { id: SEEDED.commentChange, note: 'More air', shown: true, ops: [{ op: 'style', css: 'main { --sl-comment-change: 1; }' }] } }] };
  { const epid = `u_127_0_0_1_${port}_eds`; const html = `<body><header></header><main><div>${EDS.cards}</div><div>${EDS.hero}</div><div>${EDS.text}</div></main><footer></footer></body>`;
    const v = { setId: SEEDED_EDS.set, path: SEEDED_EDS.cardsFirst, slug: 'cards-first', title: 'Cards first', description: 'Cards first', intent: 'Cards first.', audience: 'Everyone', signals: '', bends: '', html, plan: '[]', blocks: [], looks: [], from: [1, 0, 2], changed: [false, false, false], callId: 'c_cards-first' };
    const t = { id: 't_e', kind: 'designer', selector: 'main', offset: { x: 0.5, y: 0 }, label: 'Variants of this page', title: 'Variants of this page', createdAt: AT, variants: { setId: SEEDED_EDS.set }, engine: { conv: 1, sub: 1, done: true }, entries: [{ id: 'e_t_e', author: 'designer', text: 'Cards first', at: AT }, { id: 'e_cards-first', author: 'stardust', text: v.title, at: AT, variant: v, node: `variant:${v.path}`, from: 'page:/eds' }] };
    const { html: _h, callId: _c, plan: _p, ...rest } = v;
    // on the cards block's board: a direction of the block (the block itself rewritten: two columns, its own module) and a block spun off
    // from it, each a block made in Stardust that says what it descends from (FEEDBACK F40)
    const blk = (name, css, extra) => ({ name, title: name === 'offer-cards' ? 'Offer cards' : 'Editorial', note: 'Another take on the cards.', css, js: `export default function decorate(block) { block.dataset.direction = '1'; [...block.children].forEach((c) => c.classList.add('card')); }`, contract: { $schema: 'https://stardust/schema/component/1', name, title: 'Cards', looks: [{ name: 'default' }] }, sample: `<div class="${name}"><div><div><h3>One</h3><p>The first card.</p></div></div><div><div><h3>Two</h3><p>The second card.</p></div></div></div>`, md: `# ${name}\n`, from: 'block:cards', ...extra });
    const made = [blk('cards-editorial', '.cards-editorial{display:grid;grid-template-columns:repeat(2,1fr);gap:24px}.cards-editorial>.card{padding:32px;background:rgb(250,246,240)}', { direction: { of: 'cards', slug: 'editorial' } }), blk('offer-cards', '.offer-cards{display:grid;grid-template-columns:1fr;gap:8px}', { spun: { from: 'cards' } })];
    // (the direction has a variant of its own: a look its contract declares, drawn under it on the block's board too)
    made[0].contract.looks.push({ name: 'airy', class: 'airy', description: 'More room between the cards.' }); made[0].css += '.cards-editorial.airy{gap:64px}';
    const td = { id: 't_d', kind: 'designer', selector: 'main .cards', offset: { x: 0.5, y: 0 }, label: 'Cards', title: 'Directions', createdAt: AT2, entries: [{ id: 'e_td', author: 'designer', text: 'A new direction for the cards, and spin one off', at: AT2 },
      ...made.map((b, i) => ({ id: `e_made${i}`, author: 'stardust', text: `${b.title}: ${b.note}`, at: AT2, node: `block:${b.name}`, from: 'block:cards', proposal: { id: `p_made${i}`, note: b.note, shown: true, ops: [{ op: 'style', css: b.css }], reach: { level: 'block', block: b.name }, block: b } }))] };
    await writeFile(file(`threads:${epid}:${space}`), JSON.stringify([t, td]));
    // (the same page in a space of its own with three drafts: a board of four frames, for the host that refuses when asked for much at once)
    { const sp = 'sp_smokecrowd'; const vs = ['a', 'b', 'c'].map((k) => ({ ...v, path: `${SEEDED_EDS.cardsFirst}-${k}`, slug: `cards-first-${k}`, title: `Cards first ${k}`, callId: `c_cards-first-${k}` }));
      const tc = { ...t, id: 't_crowd', entries: [t.entries[0], ...vs.map((x) => ({ id: `e_${x.slug}`, author: 'stardust', text: x.title, at: AT, variant: x, node: `variant:${x.path}`, from: 'page:/eds' }))] };
      await writeFile(file(`threads:${epid}:${sp}`), JSON.stringify([tc]));
      await writeFile(file(`variants:${epid}:${sp}`), JSON.stringify([{ id: SEEDED_EDS.set, folder: SEEDED_EDS.cardsFirst.replace(/\/[^/]+$/, ''), at: AT, threadId: 't_crowd', doc: { kind: 'variants', url: `http://127.0.0.1:${port}/eds`, path: '/eds' }, followUp: 'Cards first', variants: vs.map(({ html: _a, callId: _b, plan: _c, ...r }) => ({ ...r, draft: true })), made: { looks: [], blocks: [] } }])); }
    await writeFile(file(`variants:${epid}:${space}`), JSON.stringify([{ id: SEEDED_EDS.set, folder: SEEDED_EDS.cardsFirst.replace(/\/[^/]+$/, ''), at: AT, threadId: 't_e', doc: { kind: 'variants', url: `http://127.0.0.1:${port}/eds`, path: '/eds' }, followUp: 'Cards first', variants: [{ ...rest, draft: true }], made: { looks: [], blocks: [] } }])); }
  await writeFile(file(`threads:${pid}:${space}`), JSON.stringify([...runs, comment]));
  await writeFile(file(`variants:${pid}:${space}`), JSON.stringify([set('vs_aaaaa1', AT, 't_a', 'Make 3 variants', A), set('vs_bbbbb2', AT2, 't_b', 'Make a variant of it', B, `variant:${A[0].path}`)]));
}

// A new page made from /blocks, kept as a draft by its thread (FEEDBACK F41: its node on the page's board), in a space of its own: the
// site's own blocks, and what its checks left out as the server lists it
export const SEEDED_NEWPAGE = { thread: 't_seednp', path: '/blocks/a-seeded-new-page', title: 'A seeded new page' };
export async function seedNewPage(dir, { port, space }) { const pid = `u_127_0_0_1_${port}_blocks`; const file = (k) => path.join(dir, `${k.replace(/[:/]/g, '_')}.json`);
  const html = `<body><header></header><main><div><h1>${SEEDED_NEWPAGE.title}</h1><p>Made by the smoke test's seed.</p></div><div>${SEC.quote}</div><div>${SEC.teaser}<div class="metadata"><div><div>Title</div><div>${SEEDED_NEWPAGE.title}</div></div></div></div></main><footer></footer></body>`;
  const checks = { links: { given: 2, kept: 1, plain: [{ label: 'Our menu', href: '/menu' }] }, parts: { total: 9, placed: 8, missing: ['A part that was left out.'] }, placeholders: [], images: { given: 0, unused: [] }, cut: [],
    lines: [{ kind: 'parts', title: 'Not on the page: 1 part of what you gave (8 of 9 are on it)', items: ['A part that was left out.'] }, { kind: 'links', title: '1 link you gave is not a link on the page (1 of 2 are)', items: ['Our menu: /menu'] }] };
  await writeFile(file(`threads:${pid}:${space}`), JSON.stringify([{ id: SEEDED_NEWPAGE.thread, kind: 'designer', selector: 'main', offset: { x: 0.5, y: 0 }, label: 'New page', title: `New page ${SEEDED_NEWPAGE.path}`, createdAt: AT, newPage: { path: SEEDED_NEWPAGE.path },
    entries: [{ id: 'e_np0', author: 'designer', text: 'A page for the smoke test, from the words attached.', at: AT }, { id: 'e_np1', author: 'stardust', text: 'The page with its opening, a quote and a teaser.', at: AT, newPage: { path: SEEDED_NEWPAGE.path, title: SEEDED_NEWPAGE.title, description: '', html, blocks: [], images: [], checks } }] }])); }
