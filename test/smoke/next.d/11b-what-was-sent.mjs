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
// Step 11, part B, after its review: "Saved" speaks of what was sent and of nothing newer; half a save says which half; what came of one draft
// is not said of another, and is said somewhere wherever the person is meanwhile. Every step is a save with the extension.
import { NEWPAGE_SPACE, PAGES_SPACE } from '../harness.mjs';
import { QUOTE, SHORT, boardKit, must, same } from '../next-board.mjs';
import { EXT, extension } from '../next-ext.mjs';
import { SEEDED_NEWPAGE } from '../seed-pages.mjs';

const [CARDS, DIRECTION, BLOCK] = ['/eds?sl-component=cards', 'block:cards-editorial', 'block:offer-cards'];
const BOARD = '/blocks?sl-variants';
const DRAFT = '/blocks?sl-draft=vs_aaaaa1:quote-first';
const SAVED = 'Saved · for the developers to review';
const NEWPAGE = `newpage:${SEEDED_NEWPAGE.thread}`;
// a no, or a yes, that the test gives when it wants
const gate = () => { let go; const p = new Promise((r) => { go = r; }); return { p, go }; };

export default async (h) => {
  const { step, up, RUN } = boardKit(h);
  const way = (x) => x.$('.nx-card.open').locator('.nx-need, .nx-frame').last();
  const text = async (x) => (await way(x).innerText()).replace(/\s+/g, ' ');
  const says = async (x, re) => { await way(x).getByText(re).first().waitFor({ timeout: h.T(12) }).catch(async () => must(false, `never: ${re}`, [await text(x), await notes(x)])); return text(x); };
  const press = (x, words) => way(x).getByRole('button', { name: words, exact: true }).click();
  const button = (x, words) => way(x).getByRole('button', { name: words, exact: true }).count();
  const notes = (x) => x.page.evaluate(() => window.__slNext.notes().map((n) => n.words || n));
  const noted = (x, words) => x.until((w) => window.__slNext.notes().some((n) => (n.words || n).includes(w)), words, 8).catch(async () => must(false, `never beside it: ${words}`, [await notes(x), await x.page.evaluate(() => window.__slNext.toasts())]));
  const label = (x, id) => x.page.evaluate((i) => window.__slNext.labels().find((l) => l.id === i)?.says, id);
  const close = async (x) => { await x.key('c'); await x.until(() => !window.__slNext.panel().open); };
  const did = (x, name) => x.ops.filter((o) => o.name === name);
  const asked = async (x) => { for (let i = 0; i < 160 && !did(x, 'confirmWrites').length; i += 1) await x.page.waitForTimeout(50); must(did(x, 'confirmWrites').length === 1, 'its card asks', x.ops.map((o) => o.name)); };
  const GOES = { confirmWrites: () => ({ grant: 'g1' }), writeCode: () => ({ branch: 'sl-made', left: [] }), openPullRequest: () => ({ pr: 'https://github.example/made/up/pull/7', left: [] }), writeDocument: () => ({ written: true }), preview: (o) => ({ urls: { [o.paths[0]]: `${h.api}/tall?there` }, left: [] }) };
  // told: what the server was told of a block's code; `kept` says how many changes it has on record
  const board = async (where, ops, { kept = () => 1, open = true, space = PAGES_SPACE, data = null } = {}) => {
    const x = await up(where, { space, ...EXT, data: async (y) => {
      await extension(y, { ...GOES, ...ops });
      y.told = [];
      await y.ctx.route('**/api/block/written', (r) => { const b = r.request().postDataJSON(); y.told.push(b); return r.fulfill({ json: { saved: b.asked === false ? 0 : kept(), branch: b.branch } }); });
      await y.ctx.route('**/api/site/progress', (r) => r.fulfill({ json: { unsaved: [], saved: [] } }));
      if (data) await data(y);
    } });
    if (/sl-draft/.test(where)) await x.until(() => window.__slNext.where?.().view === 'full' && !window.__slNext.moving() && window.__slNext.draft());
    else await x.board();
    if (open) await x.open();
    return x;
  };
  // the direction as an answer revises it: other words of its style, and the time the server gives them
  const revise = (x, css) => x.page.evaluate((c) => {
    const e = window.__stardustLive.state.threads.flatMap((t) => t.entries).find((y) => y.proposal?.block?.name === 'cards-editorial');
    e.proposal.ops = [...e.proposal.ops, { op: 'style', css: c }];
    e.updatedAt = new Date().toISOString();
  }, css);

  await step('a change that comes while the extension asks is not in what is saved: the save is told for when it was read, and the frame can be saved again', async () => {
    const yes = gate();
    const x = await board(CARDS, { confirmWrites: () => yes.p });
    await x.pick(DIRECTION);
    await press(x, 'Save for the developers');
    await asked(x);
    await revise(x, '.cards { --newer: 1 }');
    await x.page.waitForTimeout(600);
    yes.go({ grant: 'g1' });
    for (let i = 0; i < 160 && !x.told.length; i += 1) await x.page.waitForTimeout(50);
    await x.$('.nx-bar .nx-words').filter({ hasText: 'Saved for the developers' }).waitFor({ timeout: h.T(10) });
    must(!/--newer/.test(JSON.stringify(did(x, 'writeCode')[0])) && x.told[0].ago >= 600 && x.told[0].ago < 60000, 'what was sent, and when it was read', x.told);
    must(await label(x, DIRECTION) !== SAVED && await button(x, 'Save for the developers') === 1, 'the newer one is not saved', [await label(x, DIRECTION), await text(x)]);
    await press(x, 'Save for the developers');
    await x.until(([i, w]) => window.__slNext.labels().find((l) => l.id === i)?.says === w, [DIRECTION, SAVED], 10);
    must(/--newer/.test(JSON.stringify(did(x, 'writeCode')[1])), 'saved with it', did(x, 'writeCode').length);
  });

  await step('the server has nothing of it on record: not saved, whatever it answered', async () => {
    const x = await board(CARDS, {}, { kept: () => 0 });
    await x.pick(BLOCK);
    await press(x, 'Save for the developers');
    const words = await says(x, /Stardust has no record of it/);
    must(!/\bSaved\b/.test(words) && await label(x, BLOCK) !== SAVED, 'no saved', [words, await label(x, BLOCK)]);
  });

  await step('written, and the developers not asked: it says which half, beside the frame when its card is closed, and can be saved again', async () => {
    let pr = { pr: null, left: ['the code is on sl-made; no pull request could be opened for it (403 Resource not accessible)'] };
    const x = await board(CARDS, { openPullRequest: () => pr }, { open: false });
    await x.pick(DIRECTION);
    await x.page.locator('.sl-bd-tools [data-t="code"]').click();
    await noted(x, 'the developers were not asked to take it in. GitHub answered: 403 Resource not accessible.');
    must(x.told[0].asked === false && !x.told[0].pr && await label(x, DIRECTION) !== SAVED && !/Saved/.test(await x.$('.nx-bar .nx-words').innerText().catch(() => '')), 'not saved', [x.told, await label(x, DIRECTION)]);
    await h.shot('11b-half-developers', x.page);
    await x.open();
    const words = await says(x, /the developers were not asked/);
    must(!/\bSaved\b|sl-made/.test(words), 'on its card', words);
    pr = GOES.openPullRequest();
    await press(x, 'Save again');
    await says(x, /Saved for the developers: Editorial/);
  });

  await step('written, and its preview did not come: a new page and a page’s next version say so, now and from the record', async () => {
    const dark = { preview: (o) => ({ urls: { [o.paths[0]]: `${h.api}/tall?there` }, unpreviewed: [o.paths[0]], left: ['the preview of it: HTTP 403'] }) };
    const sent = [];
    const x = await board(BOARD, dark, { space: NEWPAGE_SPACE, data: (y) => y.ctx.route('**/api/page/written', (q) => { const b = q.request().postDataJSON(); sent.push(b); return q.fulfill({ json: { written: { url: b.href, at: new Date().toISOString(), ...(b.preview === false ? { preview: false } : {}) } } }); }) });
    await x.pick(NEWPAGE);
    await press(x, 'Save to the site');
    let words = await says(x, /its preview did not come/);
    must(sent[0].preview === false && !/Saved to the site, in its preview|open/i.test(words), 'a new page', [words, sent]);
    await h.shot('11b-half-preview', x.page);
    const r = RUN('c11', 'This page for people who come back', { names: ['For returning visitors'], output: 'changed-page', doc: { for: 'people who come back' } });
    const id = `variant:${r.made[0].variant.path}`;
    const v = { slug: 'v', path: '/drafts/stardust/blocks/versions/v', url: `${h.api}/tall?kept` };
    const y = await board(BOARD, { confirmWrites: () => ({ grant: 'g1', version: v }), preview: () => ({ error: 'the preview service is away' }) }, { data: async (z) => {
      z.world.threads.push(r.done());
      z.world.sets.push(r.set);
      await z.ctx.route('**/api/variants/written', (q) => { const b = q.request().postDataJSON(); sent.push(b); r.set.variants[0].preview = b.preview; z.world.saved[`${r.set.id}/for-returning-visitors`] = b.version.url; return q.fulfill({ json: { sets: z.sets() } }); });
    } });
    await y.pick(id);
    await press(y, 'Keep as the page');
    words = await says(y, /its preview did not come/);
    must(sent[1].preview === false && /the preview service is away/.test(words) && !/Kept as the page|open it/.test(words) && await label(y, id) === 'Written, with no preview', 'its next version', [words, sent[1], await label(y, id)]);
    must(same(y.ops.filter((o) => /^write/.test(o.name)).map((o) => o.name), ['writeCode', 'writeDocument']), 'its code before its document', y.ops.map((o) => o.name));
  });

  await step('the drafts of a run: what came of one is not said of another at full size, and a failure is said when another frame, or full size, is open meanwhile', async () => {
    let no = gate();
    const x = await board(BOARD, { confirmWrites: () => no.p });
    await x.pick(QUOTE);
    await press(x, 'Save to the site');
    await asked(x);
    await x.pick(SHORT);
    no.go({ error: 'The folder of Quote is locked.' });
    await noted(x, 'The folder of Quote is locked.');
    must(!/locked/.test(await text(x)), 'not on the other one’s card', await text(x));
    await h.shot('11b-other-frame', x.page);
    // at full size on the other one
    await x.frame(SHORT).locator('.sl-bd-lbl .name').dblclick();
    await x.until(() => window.__slNext.where().view === 'full' && !window.__slNext.moving() && window.__slNext.draft());
    no = gate();
    x.ops.length = 0;
    await x.$('.nx-bar [data-n=versions]').click();
    await asked(x);
    must(!(await x.$('.nx-dsave').count()) && did(x, 'confirmWrites')[0].plan.docs[0].endsWith('/short'), 'its own save is asked for at once', did(x, 'confirmWrites')[0].plan);
    no.go({ error: 'The folder of Short is locked.' });
    await x.$('.nx-dsave').getByText(/The folder of Short is locked/).waitFor({ timeout: h.T(10) });
    must(!/of Quote/.test(await x.$('.nx-dsave').innerText()), 'its own words', await x.$('.nx-dsave').innerText());
  });

  await step('a draft that is made again while the extension asks is not written in its older form; at full size what is seen is what is written', async () => {
    let words = 'as the board drew it';
    const yes = gate();
    let ok = () => yes.p;
    const written = [];
    const x = await board(BOARD, { confirmWrites: () => ok() }, { data: async (y) => {
      await y.ctx.route('**/api/variants/doc*', async (q) => { const b = q.request().postDataJSON(); if (b.slug !== 'quote-first') return q.fallback(); const a = await q.fetch(); const j = await a.json(); return q.fulfill({ response: a, json: { ...j, html: `<body><main><div><p>${words}</p></div></main></body>` } }); });
      await y.ctx.route('**/api/variants/written', (q) => { written.push(q.request().postDataJSON()); return q.fulfill({ json: { sets: y.sets() } }); });
    } });
    await x.pick(QUOTE);
    await press(x, 'Save to the site');
    await asked(x);
    words = 'made again since';
    yes.go({ grant: 'g1' });
    const said = await says(x, /It was changed while it was being saved/);
    must(/Nothing was written/.test(said) && !did(x, 'writeDocument').length && !written.length, 'nothing written', [said, x.ops.map((o) => o.name)]);
    words = 'as it is at full size';
    ok = () => ({ grant: 'g1' });
    await x.frame(QUOTE).locator('.sl-bd-lbl .name').dblclick();
    await x.until(() => window.__slNext.where().view === 'full' && !window.__slNext.moving() && window.__slNext.draft());
    await x.$('.nx-bar [data-n=versions]').click();
    await x.$('.nx-dsave').getByRole('button', { name: 'Save again', exact: true }).click();
    for (let i = 0; i < 160 && !did(x, 'writeDocument').length; i += 1) await x.page.waitForTimeout(50);
    must(/as it is at full size/.test(did(x, 'writeDocument')[0]?.html), 'what is seen', did(x, 'writeDocument')[0]);
  });

  await step('a new page that is written and not on record: "Look again" tells the server once more; it is never offered to be written twice', async () => {
    let rec = false;
    let n = 0;
    const x = await board(BOARD, {}, { space: NEWPAGE_SPACE, data: async (y) => {
      let w = null;
      await y.ctx.route('**/api/page/written', (q) => { n += 1; if (!rec) return q.abort(); w = { url: q.request().postDataJSON().href, at: new Date().toISOString() }; return q.fulfill({ json: { written: w } }); });
      await y.ctx.route(/\/api\/threads\?/, async (q) => { const a = await q.fetch(); const j = await a.json(); for (const t of j.threads) for (const e of t.entries) if (w && e.newPage) e.newPage.written = w; return q.fulfill({ response: a, json: j }); });
    } });
    await x.pick(NEWPAGE);
    await press(x, 'Save to the site');
    await says(x, /Stardust has no record of it/);
    await press(x, 'Look again');
    await x.until(() => !/Looking/.test(document.body.innerText));
    for (let i = 0; i < 160 && n < 2; i += 1) await x.page.waitForTimeout(50);
    let words = await says(x, /Stardust has no record of it/);
    must(n === 2 && await button(x, 'Save again') === 0, 'told again, still not kept', [n, words]);
    rec = true;
    await press(x, 'Look again');
    words = await says(x, /is saved\./);
    must(n === 3 && did(x, 'writeDocument').length === 1, 'on record, written once', [n, words]);
  });

  await step('while Stardust still works on it nothing of it is saved: it says so, and asks nothing', async () => {
    const r = RUN('b11', 'Three ways to open', { names: ['Calm', 'Loud'] });
    const x = await board(BOARD, {}, { data: async (y) => { const t = r.done(); y.world.threads.push({ ...t, busy: { at: new Date().toISOString() } }); y.world.sets.push(r.set); } });
    const id = `variant:${r.made[0].variant.path}`;
    await x.pick(id);
    await x.page.locator('.sl-bd-tools [data-t="da"]').click();
    await noted(x, 'A change to this design is still being made. Save it when that is done.');
    must(!x.ops.some((o) => o.name === 'confirmWrites'), 'nothing asked', x.ops.map((o) => o.name));
  });

  await step('the new looks of a run, a second time: what the board has then is sent; no answer is not taken for the first one', async () => {
    const look = (css) => ({ block: 'teaser', class: 'calm', css, js: '', note: 'calm' });
    const r = RUN('k11', 'A calmer page', { names: ['Calm'], setMore: { made: { looks: [look('.teaser.calm { color: red }')], blocks: [] } } });
    let code = { error: 'Failed to fetch' };
    const x = await board(BOARD, { writeCode: () => code }, { data: async (y) => {
      y.world.threads.push(r.done());
      y.world.sets.push(r.set);
      await y.ctx.route('**/api/variants/written', (q) => { const b = q.request().postDataJSON(); y.told.push(b); r.set.branch = b.branch; return q.fulfill({ json: { sets: y.sets() } }); });
    } });
    await x.pick(`variant:${r.made[0].variant.path}`);
    const menu = async () => { await x.page.locator('.sl-bd-tools [data-t="more"]').click(); await x.page.locator('.sl-bd-menu [data-m="code"]').click(); };
    await menu();
    await says(x, /We could not tell/);
    // revised meanwhile, and the board has it
    r.set.made = { looks: [look('.teaser.calm { color: blue }')], blocks: [] };
    await way(x).locator('[data-k="said-look"]').click();
    await says(x, /is not recorded as saved/);
    code = { branch: 'sl-calm', left: [] };
    await way(x).locator('[data-k="said-again"]').click();
    await says(x, /Saved for the developers: its new looks and blocks/);
    must(/blue/.test(did(x, 'writeCode')[1].looks[0].css) && x.told[0].code === true && x.told[0].ago >= 0, 'as it is now', [did(x, 'writeCode')[1].looks, x.told]);
    code = { error: 'Failed to fetch' };
    await menu();
    await says(x, /We could not tell/);
    await way(x).locator('[data-k="said-look"]').click();
    const words = await says(x, /It is not known if this save went/);
    must(!/\bSaved for\b/.test(words) && await way(x).locator('[data-k="said-again"]').count() === 1, 'not known', words);
  });
};
