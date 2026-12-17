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
  await writeFile(file(`threads:${pid}:${space}`), JSON.stringify([...runs, comment]));
  await writeFile(file(`variants:${pid}:${space}`), JSON.stringify([set('vs_aaaaa1', AT, 't_a', 'Make 3 variants', A), set('vs_bbbbb2', AT2, 't_b', 'Make a variant of it', B, `variant:${A[0].path}`)]));
}
