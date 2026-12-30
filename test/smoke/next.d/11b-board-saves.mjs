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
// Step 11, part B: a board's saves. Who a save reaches stands on its card before it is pressed; "Saved" is said from the server's record alone; an
// answer that did not come is looked for again; a press is a person's.
import { NEWPAGE_SPACE, PAGES_SPACE } from '../harness.mjs';
import { BOLDER, boardKit, must, same } from '../next-board.mjs';
import { EXT, extension } from '../next-ext.mjs';
import { SEEDED_NEWPAGE } from '../seed-pages.mjs';

const REACH = {
  site: 'Others can open it in the site’s preview. It does not go to the public site.',
  developers: 'The site’s developers get it to review. Nothing on the site changes until they take it in.',
  page: 'It is kept as the page’s next version, in the site’s preview. The page people see stays as it is until the site’s developers publish it.',
};
const CARDS = '/eds?sl-component=cards';
const [DIRECTION, BLOCK] = ['block:cards-editorial', 'block:offer-cards'];
const NOT_WORDS = /\bDA\b|\bcode\b|\bpush\b|\bbranch\b|\bpull request\b|\bcommit\b/i;

export default async (h) => {
  const { step, up, RUN } = boardKit(h);
  const way = (x) => x.$('.nx-card.open').locator('.nx-need, .nx-frame').last();
  const text = async (x) => (await way(x).innerText()).replace(/\s+/g, ' ');
  const says = async (x, re) => { await way(x).getByText(re).first().waitFor({ timeout: h.T(15) }).catch(async () => must(false, `never: ${re}`, await text(x))); return text(x); };
  const press = (x, words) => way(x).getByRole('button', { name: words, exact: true }).click();
  const toasts = (x) => x.page.evaluate(() => window.__slNext.toasts());
  const label = (x, id) => x.page.evaluate((i) => window.__slNext.labels().find((l) => l.id === i)?.says, id);
  const labelled = (x, id, words) => x.until(([i, w]) => window.__slNext.labels().find((l) => l.id === i)?.says === w, [id, words], 8).catch(async (e) => must(false, e.message, [await x.page.evaluate(() => window.__slNext.labels()), await text(x)]));
  const tip = (x, k) => x.page.locator(`.sl-bd-tools [data-t="${k}"]`).getAttribute('data-tip');
  // every word on a frame's tools, its menus and its label
  const allTips = (x) => x.page.locator('.sl-bd-tools [data-tip], .sl-bd-menu, .sl-bd-node [data-tip]').evaluateAll((l) => l.map((e) => `${e.dataset.tip || ''} ${e.classList.contains('sl-bd-menu') ? e.innerText : ''}`));
  const there = async (where, o = {}) => { const x = await up(where, { space: PAGES_SPACE, ...o }); await x.board(); await x.open(); return x; };

  await step('before a save: the card, the tools, the menus and the labels say where it goes and who it reaches, with no word of how', async () => {
    const r = RUN('c11', 'This page for people who come back', { names: ['For returning visitors'], output: 'changed-page', doc: { for: 'people who come back' } });
    const x = await there('/blocks?sl-variants', { data: async (y) => { y.world.threads.push(r.done()); y.world.sets.push(r.set); } });
    await x.pick(BOLDER);
    must((await text(x)).includes(REACH.site) && await way(x).getByRole('button', { name: 'Save to the site', exact: true }).count() === 1, 'a draft', await text(x));
    must(/^Save to the site/.test(await tip(x, 'da')), 'its tool', await tip(x, 'da'));
    await h.shot('11b-draft', x.page);
    await x.page.locator('.sl-bd-tools [data-t="more"]').click();
    must(!(await allTips(x)).some((w) => NOT_WORDS.test(w)), 'no word of how, on the board', (await allTips(x)).filter((w) => NOT_WORDS.test(w)));
    await h.shot('11b-menu', x.page);
    await x.key('Escape');
    await x.pick(`variant:${r.made[0].variant.path}`);
    must((await text(x)).includes(REACH.page) && await way(x).getByRole('button', { name: 'Keep as the page', exact: true }).count() === 1 && /^Keep as the page/.test(await tip(x, 'da')), 'a changed page', [await text(x), await tip(x, 'da')]);
    await h.shot('11b-page', x.page);
    const b = await there(CARDS);
    for (const id of [DIRECTION, BLOCK]) {
      await b.pick(id);
      must((await text(b)).includes(REACH.developers) && await way(b).getByRole('button', { name: 'Save for the developers', exact: true }).count() === 1 && /^Save for the developers/.test(await tip(b, 'code')), id, [await text(b), await tip(b, 'code')]);
    }
    must(!(await allTips(b)).some((w) => NOT_WORDS.test(w)), 'no word of how, on a block\'s board', (await allTips(b)).filter((w) => NOT_WORDS.test(w)));
    await h.shot('11b-block', b.page);
    const n = await up('/blocks?sl-variants', { space: NEWPAGE_SPACE });
    await n.board();
    await n.open();
    await n.pick(`newpage:${SEEDED_NEWPAGE.thread}`);
    must((await text(n)).includes(REACH.site) && await way(n).getByRole('button', { name: 'Save to the site', exact: true }).count() === 1, 'a new page', await text(n));
    await h.shot('11b-newpage', n.page);
  });

  // the extension's answers for a save of code that goes well; `more` changes one of them
  const GOES = { confirmWrites: () => ({ grant: 'g1' }), writeCode: () => ({ branch: 'sl-made', left: [] }), openPullRequest: () => ({ pr: 'https://github.example/made/up/pull/7' }) };
  // (as the server answers: how many of the changes it was told of it has on record)
  const count = (b) => (b.looks?.length || 0) + (b.revisions?.length ? 1 : 0) + (b.made ? 1 : 0);
  const record = async (x, on) => {
    x.told = [];
    await x.ctx.route('**/api/block/written', (r) => {
      const b = r.request().postDataJSON();
      x.told.push(b);
      return on(b) ? r.fulfill({ json: { saved: b.asked === false ? 0 : count(b), branch: b.branch } }) : r.abort();
    });
  };
  const blocks = async (ops, { kept = () => true, saved = () => ({ unsaved: [], saved: [] }) } = {}) => {
    const x = await there(CARDS, { ...EXT, data: async (y) => { await extension(y, { ...GOES, ...ops }); await record(y, kept); await y.ctx.route('**/api/site/progress', (r) => { const a = saved(); return a ? r.fulfill({ json: a }) : r.abort(); }); } });
    return x;
  };
  const wrote = (x) => x.ops.filter((o) => ['writeCode', 'writeDocument', 'openPullRequest'].includes(o.name)).length;

  await step('a direction and a new block, saved for the developers: the card that asks has their names; saved once the server has the record, how it went behind "Details"', async () => {
    const x = await blocks({});
    for (const [id, name, of, made, tail] of [[DIRECTION, 'Editorial', 'cards', 'cards-editorial', /Choosing it replaces the block’s code on every page that uses it\./], [BLOCK, 'Offer cards', 'offer-cards', 'offer-cards', /No page uses it until an author places it\./]]) {
      x.ops.length = 0;
      x.told.length = 0;
      await x.pick(id);
      // a script of the page presses nothing
      await x.$('.nx-card.open [data-k="run-act"]').evaluate((b) => b.click());
      await x.page.evaluate(() => document.querySelector('.sl-bd-tools [data-t="code"]').click());
      await x.page.waitForTimeout(400);
      must(!x.ops.some((o) => o.name === 'confirmWrites') && !x.told.length, 'not by a script', [x.ops.map((o) => o.name), x.told]);
      await press(x, 'Save for the developers');
      const words = await says(x, /Saved for the developers: /);
      const plan = x.ops.find((o) => o.name === 'confirmWrites').plan;
      must(plan.kind === 'block' && plan.block === of && same(plan.says.map((y) => y.name || y).slice(0, 1).map((y) => String(y).toLowerCase()), [name.toLowerCase()]), 'what the card that asks says', plan);
      must(x.told.length === 1 && x.told[0].branch === 'sl-made' && x.told[0].made === made && /pull\/7/.test(x.told[0].pr), 'the server told', x.told);
      must(tail.test(words) && !NOT_WORDS.test(words.replace(/block’s code/, '')) && !/Save for the developers|Save again/.test(words), 'saved, with no word of how and no button to save it again', words);
      await way(x).getByText('Details').click();
      must(/On sl-made, with a pull request\./.test(await text(x)) && /pull\/7$/.test(await way(x).locator('.nx-saved a').getAttribute('href')), 'behind Details', await text(x));
      await labelled(x, id, 'Saved · for the developers to review');
      must((await x.$('.nx-bar .nx-words').innerText()).startsWith(`✓ Saved for the developers: ${name}`), 'the toolbar\'s line', await x.$('.nx-bar .nx-words').innerText());
      await h.shot(`11b-saved-${of}`, x.page);
    }
    must(!(await toasts(x)).length, 'no toast', await toasts(x));
  });

  await step('a save for the developers that is refused, that nobody answers, that is written with no record, and called off: each says so, none says saved', async () => {
    let [ok, w, kept] = [{ error: 'You have no access to this site.' }, { error: 'The site\'s main copy moved.' }, false];
    let left = () => ({ unsaved: [], saved: [] });
    const x = await blocks({ confirmWrites: () => ok, writeCode: () => w }, { kept: () => kept, saved: () => left() });
    await x.pick(BLOCK);
    await press(x, 'Save for the developers');
    let words = await says(x, 'Not saved for the developers');
    must(/You have no access to this site\. Nothing was written\./.test(words) && !wrote(x) && !/\bSaved\b/.test(words), 'refused before', words);
    await h.shot('11b-refused', x.page);
    ok = { grant: 'g1' };
    await press(x, 'Save again');
    words = await says(x, /main copy moved/);
    must(/Not saved for the developers/.test(words) && /Nothing was written\./.test(words) && !x.told.length, 'refused at the write', words);
    // no answer: not known, looked for, and not there
    w = { error: 'Failed to fetch' };
    await press(x, 'Save again');
    words = await says(x, /We could not tell if it was saved for the developers/);
    must(!/Nothing was written|Save again|\bSaved\b/.test(words), 'not known', words);
    await h.shot('11b-unsure', x.page);
    await press(x, 'Look again');
    words = await says(x, /is not recorded as saved/);
    must(!/\bSaved\b/.test(words), 'looked for', words);
    // nobody to ask
    left = () => null;
    await press(x, 'Save again');
    await says(x, /We could not tell/);
    await press(x, 'Look again');
    words = await says(x, /Stardust cannot be reached/);
    must(/Look again/.test(words) && !/not recorded|\bSaved\b/.test(words), 'not known still', words);
    // written, and the server did not answer
    w = { branch: 'sl-made', left: [] };
    left = () => ({ unsaved: [], saved: [] });
    await press(x, 'Look again');
    await says(x, /is not recorded as saved/);
    await press(x, 'Save again');
    words = await says(x, /Stardust has no record of it/);
    must(x.told.length === 1 && !/\bSaved\b/.test(words) && await label(x, BLOCK) !== 'Saved · for the developers to review', 'written, no record', [words, await label(x, BLOCK)]);
    // looked for: the server is told once more, and has it
    kept = true;
    await press(x, 'Look again');
    words = await says(x, /Offer cards is saved\./);
    must(x.told.length === 2 && same(x.told[0], { ...x.told[1], ago: x.told[0].ago }) && x.told[1].ago > x.told[0].ago && await label(x, BLOCK) === 'Saved · for the developers to review', 'told again, not written again', [words, x.told.length, x.ops.map((o) => o.name)]);
    await x.pick(DIRECTION);
    ok = { error: 'No.', code: 'not_confirmed' };
    const n = wrote(x);
    await press(x, 'Save for the developers');
    await x.page.waitForTimeout(400);
    await way(x).getByRole('button', { name: 'Save for the developers', exact: true }).waitFor({ timeout: h.T(10) });
    words = await text(x);
    must(wrote(x) === n && /Not saved yet/.test(words) && !/Not saved(?! yet)|\bSaved\b|could not/.test(words), 'called off: as it was before', words);
    must(!(await toasts(x)).length, 'no toast', await toasts(x));
  });

  await step('a save for the developers with no extension, or with one that is not signed in: said where it was pressed or on the toolbar, nothing sent', async () => {
    const x = await there(CARDS);
    const posts = [];
    x.page.on('request', (r) => { if (r.method() === 'POST' && /\/api\/(blocks\/code|pages\/(code|write)|block\/written)/.test(r.url())) posts.push(r.url()); });
    await x.pick(DIRECTION);
    await press(x, 'Save for the developers');
    await x.until(() => window.__slNext.notes().some((n) => /Saving for the developers needs the Stardust extension\./.test(n.words || n)));
    must(!posts.length && !(await toasts(x)).length && await way(x).getByRole('button', { name: 'Save for the developers', exact: true }).count() === 1, 'its button stays', [posts, await toasts(x), await text(x)]);
    await h.shot('11b-no-extension', x.page);
    const y = await blocks({ confirmWrites: () => ({ error: 'No such operation.' }) });
    await y.pick(DIRECTION);
    await press(y, 'Save for the developers');
    await y.until(() => (window.__slNext.setup() || []).some?.((s) => /signed in/.test(JSON.stringify(s))) || /signed in/.test(JSON.stringify(window.__slNext.setup())));
    must(!wrote(y) && !y.told.length && !(await toasts(y)).length, 'nothing written', [y.ops.map((o) => o.name), await toasts(y)]);
    await h.shot('11b-sign-in', y.page);
  });

  // a look of the block of the board, made on another page
  const LOOK = { proposalId: 'p_far1', threadId: 't_far', level: 'variant', block: 'cards', classes: ['night'], look: { class: 'night', note: 'A dark look' }, node: 'look:cards:night', from: 'block:cards', ops: [{ op: 'style', css: '.cards.night { background: rgb(20, 20, 40); }' }], note: 'A dark look', shown: true, at: '2026-12-16T11:00:00.000Z' };
  const looks = (y) => y.ctx.route('**/api/site/changes', async (r) => { const a = await r.fetch(); const j = await a.json(); return r.fulfill({ response: a, json: { ...j, changes: [...j.changes, { ...LOOK, pageUrl: `${h.api}/tall` }] } }); });

  await step('a look of the block: the window shows it on the pages, who it reaches and the one verb; what came of it stands on its card', async () => {
    const x = await up(CARDS, { space: PAGES_SPACE, data: looks });
    let code = { error: 'The site\'s main copy moved.' };
    const asked = [];
    await x.ctx.route('**/api/blocks/code', (r) => { asked.push(r.request().postDataJSON()); return code ? r.fulfill({ json: code }) : r.abort(); });
    await record(x, () => true);
    await x.board();
    await x.open();
    await x.pick('look:cards:night');
    must((await text(x)).includes(REACH.developers), 'who it reaches', await text(x));
    const w = x.page.locator('.cvsave');
    const save = w.locator('[data-cs="save"]');
    const open = async (words) => { await press(x, words); await x.page.locator('.cvsave [data-cs="save"]:enabled').waitFor({ timeout: h.T(40) }); };
    await open('Save for the developers');
    must(await w.locator('h2').innerText() === 'Save Cards for the developers' && (await w.innerText()).includes(REACH.developers) && await save.innerText() === 'Save for the developers', 'the window', await w.innerText());
    must(!/\bDA\b|\bcode\b|\bbranch\b/i.test(await w.innerText()), 'no word of how', await w.innerText());
    await h.shot('11b-window', x.page);
    await save.evaluate((b) => b.click());
    await x.page.waitForTimeout(300);
    must(!asked.length && await save.isEnabled(), 'not by a script', asked);
    await save.click();
    await w.waitFor({ state: 'detached', timeout: h.T(15) });
    let words = await says(x, 'Not saved for the developers');
    must(/main copy moved\. Nothing was written\./.test(words) && same(asked[0].says.map((y) => y.name || y), ['Night']), 'refused', [words, asked]);
    code = { branch: 'sl-cards', pr: 'https://github.example/made/up/pull/8', left: [] };
    await open('Save again');
    await save.click();
    words = await says(x, /Saved for the developers: Cards\./);
    must(x.told.length === 1 && same(x.told[0].looks, ['night']) && /Details/.test(words) && !/sl-cards/.test(words), 'saved', [words, x.told]);
    must(!(await toasts(x)).length, 'no toast', await toasts(x));
    await h.shot('11b-look-saved', x.page);
  });

  await step('a new page and a changed page: saved by the server\'s record alone, "Look again" when no answer came, "Save again" when it was refused; closed, it is said beside the frame', async () => {
    const r = RUN('c11', 'This page for people who come back', { names: ['For returning visitors'], output: 'changed-page', doc: { for: 'people who come back' } });
    const id = `variant:${r.made[0].variant.path}`;
    const x = await up('/blocks?sl-variants', { space: PAGES_SPACE, data: async (y) => { y.world.threads.push(r.done()); y.world.sets.push(r.set); } });
    let write = null;
    let kept = false;
    const asked = [];
    await x.ctx.route('**/api/pages/write', (q) => { asked.push(q.request().postDataJSON()); return write ? q.fulfill({ json: write }) : q.abort(); });
    await x.ctx.route('**/api/variants/written', (q) => { const b = q.request().postDataJSON(); if (kept) x.world.saved[`${r.set.id}/for-returning-visitors`] = b.version.url; return q.fulfill({ json: { sets: x.sets() } }); });
    await x.board();
    await x.open();
    await x.pick(id);
    await press(x, 'Keep as the page');
    let words = await says(x, /We could not tell if it was kept as the page/);
    must(!/\bKept\b|\bSaved\b/.test(words) && same(asked[0].says.map((y) => y.name || y), ['For returning visitors']), 'no answer', [words, asked[0].says]);
    await press(x, 'Look again');
    await says(x, /not recorded as saved/);
    write = { version: { slug: 'v', branch: 'sl-returning', path: '/drafts/stardust/blocks/versions/v', url: `${h.api}/tall?kept` }, branch: 'sl-returning', left: [] };
    await press(x, 'Save again');
    words = await says(x, /Stardust has no record of it/);
    must(!/\bKept\b/.test(words), 'written, no record', words);
    // the card closed: beside the frame, until it is closed
    write = { error: 'The folder is locked.' };
    await press(x, 'Look again');
    await says(x, /not recorded as saved/);
    await x.key('c');
    await x.until(() => !window.__slNext.panel().open);
    await x.page.locator('.sl-bd-tools [data-t="da"]').click();
    await x.until(() => window.__slNext.notes().some((n) => /Not kept as the page\. The folder is locked\./.test(n.words || n)));
    await h.shot('11b-beside', x.page);
    kept = true;
    write = { version: { slug: 'v', branch: 'sl-returning', path: '/drafts/stardust/blocks/versions/v', url: `${h.api}/tall?kept` }, branch: 'sl-returning', left: [] };
    await x.open();
    await press(x, 'Save again');
    words = await says(x, /Kept as the page\./);
    must(/The page people see is untouched/.test(words) && !/sl-returning/.test(words) && await label(x, id) === 'Kept as the page' && !(await way(x).getByRole('button', { name: 'Keep as the page' }).count()), 'kept', [words, await label(x, id)]);
    must(!(await x.page.evaluate(() => window.__slNext.notes().length)), 'and nothing of the earlier one beside the frame', null);
    await way(x).getByText('Details').click();
    must(/On sl-returning\./.test(await text(x)), 'behind Details', await text(x));
    await h.shot('11b-kept', x.page);
    must(!(await toasts(x)).length && await x.$('.nx-bar .nx-words').innerText() === '✓ Kept as the page', 'no toast: the line, without the name it has no room for', [await toasts(x), await x.$('.nx-bar .nx-words').innerText()]);

    const n = await up('/blocks?sl-variants', { space: NEWPAGE_SPACE });
    let [w, rec] = [{ error: 'The folder is locked.' }, false];
    const wants = [];
    await n.ctx.route('**/api/pages/write', (q) => { wants.push(q.request().postDataJSON()); return w ? q.fulfill({ json: w }) : q.abort(); });
    await n.ctx.route('**/api/page/written', (q) => q.fulfill({ json: rec ? { written: { url: q.request().postDataJSON().href, at: new Date().toISOString() } } : {} }));
    await n.board();
    await n.open();
    await n.pick(`newpage:${SEEDED_NEWPAGE.thread}`);
    await press(n, 'Save to the site');
    words = await says(n, 'Not saved to the site');
    must(/The folder is locked\./.test(words) && same(wants[0].says.map((y) => y.what || y).slice(0, 1), ['a new page']), 'refused', [words, wants[0].says]);
    w = { url: `${h.api}/tall?new`, left: [] };
    await n.page.locator('.sl-bd-tools [data-t="da"]').click();
    words = await says(n, /Stardust has no record of it/);
    must(!/\bSaved\b/.test(words), 'written, no record', words);
    rec = true;
    await n.page.locator('.sl-bd-tools [data-t="da"]').click();
    words = await says(n, /Saved to the site, in its preview/);
    must(await label(n, `newpage:${SEEDED_NEWPAGE.thread}`) === 'Saved to the site' && !(await toasts(n)).length, 'saved', [words, await label(n, `newpage:${SEEDED_NEWPAGE.thread}`), await toasts(n)]);
    await h.shot('11b-newpage-saved', n.page);
  });

  await step('what is said beside a frame: nothing to save, its version writes it, an address that could not be copied', async () => {
    const x = await there('/blocks?sl-variants', { data: (y) => y.ctx.addInitScript(() => { Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: () => Promise.reject(new Error('no')) } }); }) });
    const notes = () => x.page.evaluate(() => window.__slNext.notes().map((n) => n.words || n));
    await x.pick(BOLDER);
    await x.page.locator('.sl-bd-tools [data-t="more"]').click();
    await x.page.locator('.sl-bd-menu [data-m="copy"]').click();
    await x.until(() => window.__slNext.notes().some((n) => /It could not be copied\. Copy it by hand:/.test(n.words || n)));
    const field = x.$('.nx-hint input');
    must(/^http.*\/blocks/.test(await field.inputValue()) && await field.evaluate((i) => i.selectionEnd - i.selectionStart === i.value.length), 'the address, selected', [await field.inputValue(), await notes()]);
    await h.shot('11b-copy', x.page);
    must(!(await toasts(x)).length, 'no toast', await toasts(x));
    // a look of the block that was switched off meanwhile: nothing to save
    const y = await there(CARDS, { data: looks });
    await y.pick('look:cards:night');
    await y.page.evaluate(() => { for (const c of window.__stardustLive.state.site) c.shown = false; });
    await y.page.locator('.sl-bd-tools [data-t="code"]').click();
    await y.until(() => window.__slNext.notes().some((n) => /Nothing of Cards is changed yet: there is nothing to save\./i.test(n.words || n)));
    must(!(await y.page.locator('.cvsave').count()) && !(await toasts(y)).length, 'no window and no toast', await toasts(y));
    const z = await there('/eds?sl-component=cards-editorial');
    // on a made block's own board, the version of the page is what writes it: "Versions" opens and says so
    await z.pick('look:cards-editorial:airy');
    await z.page.locator('.sl-bd-tools [data-t="code"]').click();
    await z.$('.nx-vers').waitFor({ timeout: h.T(10) });
    must(/Saving the version to the site writes this block’s code\./.test((await z.$('.nx-vers').innerText()).trim()) && !(await toasts(z)).length, 'in the versions card', [await z.$('.nx-vers').innerText(), await toasts(z)]);
    await h.shot('11b-version-writes', z.page);
  });

  // a draft at full size: its save is where a page's versions are
  const DRAFT = '/blocks?sl-draft=vs_aaaaa1:quote-first';
  const SHORT_PATH = '/blocks/variants/set-aaaaa1/quote-first';
  const card = (x) => x.$('.nx-dsave');
  const cardSays = async (x, re) => { await card(x).getByText(re).first().waitFor({ timeout: h.T(15) }).catch(async () => must(false, `never: ${re}`, [await card(x).allInnerTexts(), await x.page.evaluate(() => window.__slNext.notes())])); return (await card(x).innerText()).replace(/\s+/g, ' '); };
  const full = async (o, where = DRAFT) => {
    const x = await up(where, { space: PAGES_SPACE, ...o });
    x.asked = [];
    x.write = null;
    x.kept = false;
    await x.ctx.route('**/api/pages/write', (q) => { x.asked.push(q.request().postDataJSON()); return x.write ? q.fulfill({ json: x.write }) : q.abort(); });
    await x.ctx.route('**/api/variants/written', (q) => { const b = q.request().postDataJSON(); if (x.kept) for (const [path, url] of Object.entries(b.urls)) x.world.saved[`${b.setId}/${path.split('/').pop()}`] = url; return q.fulfill({ json: { sets: x.sets() } }); });
    await x.until(() => window.__slNext.where?.().view === 'full' && !window.__slNext.moving() && window.__slNext.draft());
    x.chip = async () => (await x.$('.nx-chip, .nx-where').first().innerText()).replace(/\s+/g, ' ');
    return x;
  };
  const versions = (x) => x.$('.nx-bar [data-n=versions]').click();

  await step('a draft at full size, no extension: a card asks first and says who it reaches; refused, no answer, no record, saved', async () => {
    const x = await full();
    await versions(x);
    let words = await cardSays(x, 'Save this variant to the site?');
    must(words.includes(REACH.site) && /Quote first/.test(words) && !x.asked.length && !(await x.$('.nx-vers').count()), 'it asks, and nothing is sent', [words, x.asked]);
    await h.shot('11b-draft-asks', x.page);
    const go = (name) => card(x).getByRole('button', { name, exact: true });
    await go('Save to the site').evaluate((b) => b.click());
    await x.page.waitForTimeout(300);
    must(!x.asked.length, 'not by a script', x.asked);
    x.write = { error: 'The folder is locked.' };
    await go('Save to the site').click();
    words = await cardSays(x, 'Not saved to the site');
    must(/The folder is locked\./.test(words) && x.asked.length === 1 && x.asked[0].says?.[0], 'refused', [words, x.asked[0].says]);
    x.write = null;
    await go('Save again').click();
    words = await cardSays(x, /We could not tell if it was saved/);
    must(!/\bSaved\b/.test(words), 'no answer', words);
    await go('Look again').click();
    await cardSays(x, /is not recorded as saved/);
    x.write = { urls: { [SHORT_PATH]: `${h.api}/tall?quote` } };
    await go('Save again').click();
    words = await cardSays(x, /Stardust has no record of it/);
    must(!/\bSaved\b/.test(words) && /Draft/.test(await x.chip()), 'written, no record', [words, await x.chip()]);
    await go('Look again').click();
    await cardSays(x, /is not recorded as saved/);
    x.kept = true;
    await go('Save again').click();
    words = await cardSays(x, /Saved to the site, in its preview/);
    must(/Saved/.test(await x.chip()) && !/Draft/.test(await x.chip()) && !(await card(x).getByRole('button', { name: /^Save/ }).count()) && !(await toasts(x)).length, 'saved, on the card and in the place', [words, await x.chip(), await toasts(x)]);
    await h.shot('11b-draft-saved', x.page);
    // loaded again it stands as the record has it
    await x.ctx.route('**/api/variants/doc', async (q) => { const a = await q.fetch(); const j = await a.json(); return q.fulfill({ response: a, json: { ...j, variant: { ...j.variant, url: `${h.api}/tall?quote` } } }); });
    await x.visit(DRAFT);
    await x.until(() => window.__slNext.where?.().view === 'full' && !window.__slNext.moving() && window.__slNext.draft());
    must(/Saved/.test(await x.chip()), 'after a load', await x.chip());
  });

  await step('a draft at full size, with the extension: its card asks, so one press and no card of ours; a no leaves it as it was', async () => {
    let ok = { error: 'No.', code: 'not_confirmed' };
    const x = await full({ ...EXT, data: (y) => extension(y, { confirmWrites: () => ok, writeDocument: () => ({ ok: true }), preview: (o) => ({ urls: { [o.paths[0]]: `${h.api}/tall?quote` }, left: [] }) }) });
    await versions(x);
    await x.until(() => window.__slNext.where().view === 'full');
    for (let i = 0; i < 100 && !x.ops.some((o) => o.name === 'confirmWrites'); i += 1) await x.page.waitForTimeout(50);
    const { plan } = x.ops.find((o) => o.name === 'confirmWrites');
    await x.page.waitForTimeout(400);
    must(plan.kind === 'drafts' && plan.says?.[0] && !wrote(x) && !(await card(x).count()) && /Draft/.test(await x.chip()), 'a no', [plan, x.ops.map((o) => o.name), await x.chip()]);
    ok = { grant: 'g1' };
    x.kept = true;
    await versions(x);
    await x.$('.nx-bar .nx-words').filter({ hasText: 'Saved to the site' }).waitFor({ timeout: h.T(15) });
    must(wrote(x) === 1 && /Saved/.test(await x.chip()) && !(await toasts(x)).length, 'saved', [x.ops.map((o) => o.name), await x.chip(), await toasts(x)]);
    await h.shot('11b-draft-extension', x.page);
  });

  await step('a new page whose block needs a GitHub token: its message has the way to it, first until it is pressed; a token that cannot is another one; then it saves', async () => {
    let code = { branch: null, left: ['the new block (snow-strip) stays in Stardust, drawn live, until it is saved with your GitHub token'] };
    const x = await full({ space: NEWPAGE_SPACE, ...EXT, data: async (y) => {
      await extension(y, { confirmWrites: () => ({ grant: 'g1' }), writeCode: () => code, writeDocument: () => ({ ok: true }), preview: (o) => ({ urls: { [o.paths[0]]: `${h.api}/tall?winter` }, left: [] }) });
      await y.ctx.route('**/api/page/draft', (r) => r.fulfill({ json: { html: '<body><main><div><h1>Winter</h1></div></main></body>', title: 'Winter', path: '/blocks/winter', blocks: [{ name: 'snow-strip', css: '.snow-strip{color:red}', js: '' }], images: [] } }));
    } }, `/blocks?sl-np=${SEEDED_NEWPAGE.thread}`);
    const go = (name) => card(x).getByRole('button', { name, exact: true });
    const filled = (name) => go(name).evaluate((b) => b.classList.contains('fill'));
    await versions(x);
    let words = await cardSays(x, 'Not saved to the site');
    must(/until it is saved with your GitHub token\./.test(words) && /Nothing was written\./.test(words) && !/extension's options/.test(words) && !x.ops.some((o) => o.name === 'writeDocument'), 'refused', [words, x.ops.map((o) => o.name)]);
    must(await filled('Connect GitHub') && !(await filled('Save again')), 'the token first', words);
    await h.shot('11b-token', x.page);
    await go('Connect GitHub').click({ timeout: 6000 });
    await x.until(() => window.t_github === 1);
    must(!(await filled('Connect GitHub')) && await filled('Save again'), 'then the save', await card(x).innerText());
    code = { branch: null, left: ['your GitHub token cannot change the site'] };
    await go('Save again').click({ timeout: 6000 });
    await card(x).getByText('cannot change the site').first().waitFor({ timeout: h.T(10) });
    must(await filled('Connect GitHub'), 'the same way again', await card(x).innerText());
    code = { error: 'GitHub did not answer.' };
    await go('Save again').click({ timeout: 6000 });
    words = await cardSays(x, /GitHub did not answer\./);
    must(!(await card(x).getByRole('button', { name: /GitHub/ }).count()) && await filled('Save again'), 'not about a token', words);
    code = { branch: 'sl-winter', left: [] };
    await x.ctx.route('**/api/page/written', (q) => q.fulfill({ json: { written: { url: q.request().postDataJSON().href, at: new Date().toISOString() } } }));
    await go('Save again').click({ timeout: 6000 });
    await x.$('.nx-bar .nx-words').filter({ hasText: 'Saved to the site' }).waitFor({ timeout: h.T(15) });
  });

  await step('a new page at full size, and a draft that someone else shared: the first is saved there, the second says who saves it', async () => {
    const x = await full({ space: NEWPAGE_SPACE }, `/blocks?sl-np=${SEEDED_NEWPAGE.thread}`);
    await versions(x);
    const words = await cardSays(x, 'Save this new page to the site?');
    must(words.includes(REACH.site) && /a new page/.test(words), 'it asks', words);
    await h.shot('11b-newpage-asks', x.page);
    const r = RUN('s11', 'A calmer page', { names: ['Calmer'], setMore: { fromOthers: true, by: 'Ana' } });
    const y = await full({ data: async (z) => { z.world.sets.push({ ...r.set, shared: true }); } }, `/blocks?sl-draft=${r.set.id}:calmer`);
    await versions(y);
    const said = await cardSays(y, /Shared by someone else: they save it\./);
    must(!(await card(y).getByRole('button').count()) && !said.includes(REACH.site), 'no button', said);
  });
};
