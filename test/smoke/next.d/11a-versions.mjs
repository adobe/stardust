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
// Step 11: the versions card, what stands on the toolbar until it is put right, and what is said beside a control. A save in Stardust says so in
// the card, a save that failed says why, and nothing typed is lost on the way.
import { hand, must, same } from '../next-hand.mjs';

export default async (h) => {
  const { up, step } = hand(h, '11a');
  const V = (x) => x.page.evaluate(() => window.__slNext.versions());
  const setup = (x) => x.page.evaluate(() => window.__slNext.setup());
  const notes = (x) => x.page.evaluate(() => window.__slNext.notes());
  const toasts = (x) => x.page.evaluate(() => window.__slNext.toasts());
  const open = async (x) => { if (!(await V(x)).open) await x.$('.nx-bar [data-n=versions]').click(); await x.page.waitForTimeout(80); };
  const shut = async (x) => { if ((await V(x)).open) await x.$('.nx-bar [data-n=versions]').click(); };
  const press = (x, words) => x.$(`.nx-vers button:text-is("${words}")`).first().click();
  const now = (v) => v.rows.find((r) => r.on);
  const says = async (x, words, fn, arg) => { await x.page.waitForFunction(fn, arg, { timeout: h.T(8) }).catch(async () => must(false, `never: ${words}`, [await V(x), await setup(x), await notes(x)])); };
  const headIs = (x, re) => says(x, `the head ${re}`, (r) => new RegExp(r).test(window.__slNext.versions().head), re.source);

  await step('the card: what is not saved in how many parts, a save says so in its head and raises no toast, the open version is outlined with what can be done with it', async () => {
    const x = await up();
    await open(x);
    let v = await V(x);
    must(v.open && !v.head && !v.acts.length && same(v.rows.map((r) => [r.name, r.sub, r.on, r.acts.length]), [['Original', 'as designed', true, 0]]), 'nothing changed: no head', v);
    await shut(x);
    await x.at('.hero h1');
    await x.tell('Larger, zz-usize');
    await x.at('.second h2');
    await x.tell('In red, zz-usecond');
    await open(x);
    v = await V(x);
    must(v.head === 'Not saved yet · 2 parts changed' && same(v.acts, ['Save as new']), 'two parts, and nothing to save over', v);
    const box = await x.$('.menu').evaluate((m) => m.getBoundingClientRect().width);
    must(Math.abs(box - 460) < 2, 'as wide as drawn', box);
    await x.shot('versions-unsaved');
    const n = (await toasts(x)).length;
    // a script of the page saves nothing
    await x.page.evaluate(() => document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-vers [data-vs=new]').click());
    await x.page.waitForTimeout(300);
    must(/^Not saved yet/.test((await V(x)).head) && (await V(x)).rows.length === v.rows.length, 'not by a script', await V(x));
    await press(x, 'Save as new');
    await headIs(x, /^✓ Saved as a version, named from what changed$/);
    v = await V(x);
    must(!v.acts.length && same(now(v)?.acts, ['Rename', 'Copy link']) && now(v).name && /^2 changes · /.test(now(v).sub) && v.rows.at(-1).name === 'Original', 'the row', v);
    must((await toasts(x)).length === n, 'no toast', await toasts(x));
    await x.shot('versions-saved');
    // changed again: one part, over the version open or as a new one
    await shut(x);
    await x.at('.hero h1');
    await x.slide('Heading size', 60);
    await open(x);
    v = await V(x);
    must(v.head === 'Not saved yet · 1 part changed' && same(v.acts, ['Save', 'Save as new']), 'one part since', v);
    await press(x, 'Save');
    await headIs(x, /^✓ Saved in “/);
    // what is in it, short: a line for each part, with no value (the card of the change has them, and the save's "Details")
    await x.slide('Heading size', 44);
    const { rows } = await V(x);
    const l = await x.page.evaluate((id) => window.__slNext.says(id), now({ rows }).id);
    must(l.length === 2 && l[0].what === 'size' && !/ px|→/.test(JSON.stringify(l)) && l.every((y) => y.name && y.what && y.name.length <= 60 && y.what.length <= 140), 'what is in the save', l);
  });

  await step('a version is opened by its row, the page as designed by the last; its link is copied, and opens it; one that is gone is said in the card', async () => {
    const x = await up('/hand', { permissions: ['clipboard-read', 'clipboard-write'] });
    await x.at('.hero h1');
    await x.tell('Larger, zz-usize');
    await open(x);
    await press(x, 'Save as new');
    await headIs(x, /^✓ Saved/);
    const { id } = now(await V(x));
    await press(x, 'Copy link');
    await x.until(() => window.__slNext.toasts().includes('The link is copied.'), 'the link');
    const to = await x.page.evaluate(() => navigator.clipboard.readText());
    must(to.endsWith(`/hand#sl-version=${id}`), 'its address', to);
    await x.$('.nx-vers [data-v=""]').click();
    await says(x, 'as designed', () => window.__slNext.versions().rows.at(-1).on);
    must(await x.css('.hero h1', 'font-size') === '40px' && !(await V(x)).head, 'the original', await V(x));
    // no hand of a script presses a row
    await x.page.evaluate((v) => document.querySelector('#stardust-host').shadowRoot.querySelector(`.nx-vers [data-v="${v}"]`).click(), id);
    await x.page.waitForTimeout(300);
    must(await x.css('.hero h1', 'font-size') === '40px', 'a script\'s press', null);
    await x.visit(`/hand?again=1#sl-version=${id}`);
    await x.until(() => getComputedStyle(document.querySelector('.hero h1')).fontSize === '48px', 'the link opens it');
    await x.visit('/hand?again=2#sl-version=v_not_here');
    await says(x, 'said in the card', () => /no longer on this page/.test(window.__slNext.versions().note?.words || ''));
    must((await V(x)).open && /That version is no longer on this page\./.test(await x.$('.nx-vers .nx-vnote').innerText()), 'a note at its head', await V(x));
  });

  await step('a link that cannot be copied is there to copy by hand', async () => {
    const x = await up();
    await x.page.evaluate(() => { Object.defineProperty(navigator, 'clipboard', { value: { writeText: () => Promise.reject(new Error('no')) } }); });
    await x.at('.hero h1');
    await x.tell('Larger, zz-usize');
    await open(x);
    await press(x, 'Save as new');
    await headIs(x, /^✓ Saved/);
    await press(x, 'Copy link');
    await x.$('.nx-vnote input').waitFor();
    must(/#sl-version=/.test(await x.$('.nx-vnote input').inputValue()) && !(await toasts(x)).some((t) => /copied/.test(t)), 'the address', await V(x));
  });

  await step('a save that did not come through: said beside Save, in the card or at Versions when it is closed; no answer is neither saved nor failed: Look again', async () => {
    const x = await up();
    await x.at('.hero h1');
    await x.tell('Larger, zz-usize');
    let how = 'refuse';
    let hold = null;
    await x.ctx.route('**/api/views/save', async (r) => {
      if (hold) await hold;
      if (how === 'refuse') { await r.fulfill({ json: { error: 'There is no room for one more.' } }); return; }
      if (how === 'kept') await r.fetch();
      await r.abort();
    });
    await open(x);
    const n = (await toasts(x)).length;
    await press(x, 'Save as new');
    await x.$('.nx-vnote').waitFor();
    let v = await V(x);
    must(v.note.words === 'Not saved: There is no room for one more.' && v.head === 'Not saved yet · 1 part changed' && same(v.acts, ['Save as new']) && (await toasts(x)).length === n, 'in the card', v);
    await x.shot('versions-not-saved');
    let go;
    hold = new Promise((ok) => { go = ok; });
    await press(x, 'Save as new');
    await headIs(x, /^Saving…$/);
    must(!(await V(x)).note, 'pressed again: what was said goes', await V(x));
    await shut(x);
    go();
    hold = null;
    await says(x, 'at Versions', () => window.__slNext.notes().some((y) => y.at === 'versions' && /^Not saved: /.test(y.words)));
    await x.page.waitForTimeout(4600);
    must((await notes(x)).length === 1, 'it stays', await notes(x));
    await x.shot('note-at-versions');
    await open(x);
    v = await V(x);
    must(!(await notes(x)).length && /^Not saved: /.test(v.note?.words || ''), 'in the card as it opens', [v, await notes(x)]);
    await shut(x);
    await open(x);
    must(!(await V(x)).note, 'once', await V(x));
    // no answer: not written, then written
    how = 'lost';
    await press(x, 'Save as new');
    await x.$('.nx-vnote').waitFor();
    must(/^No answer came\. It is not known if it was saved\.$/.test((await V(x)).note.words), 'neither', await V(x));
    await press(x, 'Look again');
    await says(x, 'it was not', () => window.__slNext.versions().note?.words === 'It was not saved. Save it again.');
    how = 'kept';
    await press(x, 'Save as new');
    await x.$('.nx-vnote button').waitFor();
    await press(x, 'Look again');
    await headIs(x, /^✓ It is saved: “/);
    must(now(await V(x)).name !== 'Original' && !(await V(x)).note, 'it was', await V(x));
  });

  await step('a name: typed in place; a draw, a refusal and the card closed keep what was typed; Escape leaves it', async () => {
    const x = await up('/hand', { expose: 'render' });
    await x.at('.hero h1');
    await x.tell('Larger, zz-usize');
    await open(x);
    await press(x, 'Save as new');
    await headIs(x, /^✓ Saved/);
    const was = now(await V(x)).name;
    const field = x.$('.nx-vname input');
    await press(x, 'Rename');
    await field.waitFor();
    await x.page.waitForTimeout(100);
    await x.page.keyboard.type('The larger');
    await field.evaluate((i) => { window.__field = i; });
    await x.do((n) => { for (let i = 0; i < 3; i += 1) n.render(); });
    must(await field.evaluate((i) => i === window.__field && i.getRootNode().activeElement === i) && await field.inputValue() === 'The larger', 'a draw leaves the field', null);
    await x.ctx.route('**/api/views/rename', (r) => r.fulfill({ json: { error: 'The name is taken.' } }));
    await x.page.keyboard.type(' one');
    await x.page.keyboard.press('Enter');
    await x.$('.nx-vnote').waitFor();
    must(/Not renamed: The name is taken\./.test(await x.$('.nx-vnote').innerText()) && await field.inputValue() === 'The larger one', 'refused: what was typed stays', await V(x));
    await shut(x);
    await open(x);
    must(await field.inputValue() === 'The larger one', 'and when the card was closed', await V(x));
    await x.ctx.unroute('**/api/views/rename');
    await field.press('Enter');
    await says(x, 'renamed', () => window.__slNext.versions().rows[0].name === 'The larger one' && window.__slNext.versions().rows[0].acts.length);
    await press(x, 'Rename');
    await x.page.waitForTimeout(100);
    await x.page.keyboard.type('Another');
    await x.page.keyboard.press('Escape');
    const v = await V(x);
    must(v.open && now(v).name === 'The larger one' && was !== 'The larger one', 'Escape leaves it, and the card open', v);
  });

  await step('an add-on\'s act stands on the open row alone, in words, and the card says what it writes when the page has changed since; its notes stand in the card', async () => {
    const x = await up();
    await x.page.evaluate(() => {
      window.__eds = [];
      window.Stardust.use({ name: 'eds-like', setup: (kit) => { window.__kit = kit; return { saved: () => { window.__eds.push('saved'); }, versionSub: () => 'Saved to the site · now', versionRow: (v) => `<button data-eds="${v.id}">Save to the site</button>`, versionsMenu: (m) => m.querySelectorAll('[data-eds]').forEach((b) => { b.onclick = (e) => { e.stopPropagation(); window.__eds.push(b.dataset.eds); }; }) }; } });
    });
    await x.at('.hero h1');
    await x.tell('Larger, zz-usize');
    await open(x);
    await press(x, 'Save as new');
    await headIs(x, /^✓ Saved/);
    let v = await V(x);
    must(same(now(v).acts, ['Rename', 'Copy link', 'Save to the site']) && now(v).sub === 'Saved to the site · now' && !(await x.$('.nx-vers .vr .nx-grey').count()), 'its act', v);
    await press(x, 'Save to the site');
    must(same(await x.page.evaluate(() => window.__eds), ['saved', now(v).id]), 'pressed', await x.page.evaluate(() => window.__eds));
    await x.page.evaluate((id) => window.__kit.note(document.querySelector('#stardust-host').shadowRoot.querySelector(`[data-eds="${id}"]`), 'Nothing in it can be saved to the site yet.'), now(v).id);
    v = await V(x);
    must(v.note?.at === now(v).id && !(await notes(x)).length, 'its note, under the row', v);
    await shut(x);
    await x.at('.second h2');
    await x.tell('In red, zz-usecond');
    await open(x);
    must(/writes this version as it was saved\. To have in it what changed since, save it first\./.test(await x.$('.nx-vers .vr.now .nx-grey').innerText()), 'what it writes', await V(x));
    await x.shot('versions-changed-since');
    await x.$('.nx-vers [data-v=""]').click();
    await says(x, 'as designed', () => window.__slNext.versions().rows.at(-1).on);
    v = await V(x);
    must(v.rows.every((r) => !r.acts.length), 'on no other row', v);
    must((await x.page.evaluate(() => [typeof window.__kit.says, typeof window.__kit.line, typeof window.__kit.note])).join() === 'function,function,function', 'the kit', null);
  });

  await step('what has to be put right stands on the toolbar until it is: one at a time, what blocks most first, with the whole sentence to read', async () => {
    const x = await up('/hand', { expose: 'dsSay, nxSetup, nxSetupOff, nxSignInState, nxBarSay, tokenFix' });
    must(await setup(x) === null, 'nothing', await setup(x));
    await x.do((n) => n.dsSay({ state: 'error', code: 'token', note: 'GitHub does not accept the token: the design system is not read afresh.' }));
    let s = await setup(x);
    must(s?.key === 'github' && s.words === 'GitHub no longer accepts the token' && /not read afresh/.test(s.tip) && !(await toasts(x)).length, 'the token, no toast', [s, await toasts(x)]);
    must(/not read afresh/.test(await x.$('.nx-say').getAttribute('data-tip')), 'to read whole', null);
    await x.do((n) => n.nxSetup('signin', n.nxSignInState('The sign-in ended.')));
    s = await setup(x);
    must(s.key === 'signin' && /^To save, sign in/.test(s.words) && s.button && await x.$('.nx-put').isVisible(), 'the sign-in is first', s);
    await x.shot('standing-signin');
    await x.page.waitForTimeout(4500);
    must((await setup(x)).key === 'signin', 'it does not go by itself', null);
    await x.do((n) => n.nxBarSay('Something happened'));
    must((await setup(x)).key === 'signin' && (await toasts(x)).includes('Something happened'), 'what happens meanwhile is said over the page', await toasts(x));
    await x.do((n) => n.nxSetupOff('signin'));
    must((await setup(x)).key === 'github', 'then the next', await setup(x));
    await x.do((n) => n.dsSay({ state: 'read', sha: 'abc' }));
    must(await setup(x) === null, 'read: put right', await setup(x));
  });

  await step('the sign-in is asked for while there is something to save, and no longer once there is not; what a failed save asks for stays', async () => {
    // (a server of one's own asks for no sign-in: this address of it is not known as one)
    const x = await up('/hand', { globals: { __SL_MODE: 'viewer', __SL_API: h.api.replace('127.0.0.1', 'LOCALHOST') }, expose: 'nxSetup, nxSignInState, signs: (on) => { AUTH.on = true; imsOn = true; imsSigned = !on; }' });
    await x.at('.hero h1');
    await x.tell('Larger, zz-usize');
    await x.do((n) => n.signs(true));
    must(await setup(x) === null, 'not before the card is looked at', await setup(x));
    await open(x);
    must((await setup(x))?.key === 'signin', 'something to save', await setup(x));
    await shut(x);
    await x.undo();
    await says(x, 'nothing to save: not asked', () => window.__slNext.setup() === null);
    await x.redo();
    await open(x);
    must((await setup(x))?.key === 'signin', 'again', await setup(x));
    await x.do((n) => n.nxSetup('signin', n.nxSignInState('The save found no sign-in.')));
    await shut(x);
    await x.undo();
    await x.page.waitForTimeout(400);
    must(/found no sign-in/.test((await setup(x))?.tip), 'what a save asked for', await setup(x));
  });

  await step('back from the options with another token: the design system is read again, and the line asks no more; one refused again is still asked for', async () => {
    const x = await up('/hand', { expose: 'designRead' });
    // the page as in the extension: what its background answers
    await x.ctx.addInitScript(() => {
      window.__SL_BRIDGE = true;
      window.t_design = { state: 'error', code: 'token' };
      window.t_ops = [];
      window.addEventListener('message', async (e) => {
        const d = e.data;
        if (d?.__sl !== 'req') return;
        const say = (o) => window.postMessage({ __sl: 'res', id: d.id, done: true, ...o }, '*');
        window.t_ops.push(d.op?.name || (d.github ? 'options' : ''));
        if (d.op?.name === 'design') say({ result: window.t_design });
        else if (d.github) say({ ok: true });
        else if (d.url) { const r = await fetch(d.url, d.init); say({ status: r.status, text: await r.text() }); } else say({ error: 'no extension' });
      });
    });
    await x.again();
    const back = () => x.page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    const reads = () => x.page.evaluate(() => window.t_ops.filter((o) => o === 'design').length);
    for (const good of [{ state: 'read', sha: 'abc' }, { state: 'none' }]) {
      await x.page.evaluate(() => { window.t_design = { state: 'error', code: 'token' }; });
      if (!(await setup(x))) { await x.again(); await x.do((n) => n.designRead()); }
      await says(x, 'asked for', () => window.__slNext.setup()?.key === 'github');
      must((await setup(x)).button === 'Connect GitHub', 'its button', await setup(x));
      await x.$('.nx-put').click();
      await says(x, 'the options', () => window.t_ops.includes('options'));
      const n = await reads();
      await back();
      await says(x, 'read again', (k) => window.t_ops.filter((o) => o === 'design').length === k + 1, n);
      await x.page.waitForTimeout(200);
      must((await setup(x))?.key === 'github', 'refused again: still asked for', await setup(x));
      await x.$('.nx-put').click();
      await x.page.waitForTimeout(150);
      await x.page.evaluate((r) => { window.t_design = r; }, good);
      await back();
      await says(x, `${good.state}: put right`, () => window.__slNext.setup() === null);
      const m = await reads();
      await back();
      await x.page.waitForTimeout(150);
      must(await reads() === m, 'not at every return', [m, await reads()]);
    }
  });

  await step('no answer from the server as the page opens: said on the line, Try again starts over', async () => {
    const x = await h.open();
    await x.ctx.addInitScript(() => { try { localStorage.setItem('sl:seen', '1'); localStorage.setItem('sl:first', '1'); } catch {} });
    await x.ctx.route('**/api/identify', (r) => r.abort());
    await x.visit('/hand');
    let s = await setup(x);
    must(s?.key === 'server' && s.words === 'Stardust cannot reach its server' && s.button === 'Try again', 'the line', s);
    must(/npm start|node/.test(await x.$('.startwrap').innerText()), 'a server of one\'s own keeps its card', await x.$('.startwrap').innerText());
    await x.$('.nx-put').click();
    await x.page.waitForTimeout(500);
    must((await setup(x))?.key === 'server', 'still not', await setup(x));
    await x.ctx.unroute('**/api/identify');
    await x.$('.nx-put').click();
    await x.page.waitForFunction(() => window.__slNext.setup() === null && window.__stardustLive.state.page, null, { timeout: h.T(10) });
    must(!(await x.$('.startwrap .start').count()), 'the card is gone', null);
  });

  await step('a note stays beside its control until that is pressed again, moves with a part of the page, can be closed; without a control on the screen it is said over the page', async () => {
    const x = await up('/hand', { expose: 'nxNote, nxMarkSay' });
    await x.do((n) => n.nxMarkSay('No split view: not here', 5000));
    must(same(await notes(x), [{ at: 'mark', words: 'No split view: not here' }]) && !(await toasts(x)).length, 'at the mark', await notes(x));
    await x.page.waitForTimeout(4600);
    must((await notes(x)).length === 1, 'it stays', await notes(x));
    await x.$('.nx-bar [data-n=mark]').click();
    must(!(await notes(x)).length, 'the mark pressed again', await notes(x));
    await x.page.keyboard.press('Escape');
    await x.do((n) => n.nxNote(document.querySelector('.second h2'), 'About this part', { stay: true }));
    const top = () => x.$('.nx-hint').evaluate((e) => e.getBoundingClientRect().top - document.querySelector('.second h2').getBoundingClientRect().top);
    const a = await top();
    await x.page.mouse.wheel(0, 60);
    await x.page.waitForTimeout(250);
    must(Math.abs(await top() - a) < 2, 'it goes with the part', [a, await top()]);
    await x.$('.nx-hint button').click();
    must(!(await notes(x)).length, 'closed', await notes(x));
    await x.do((n) => n.nxNote(document.querySelector('.second h2'), 'About this part', { stay: true }));
    await x.page.evaluate(() => { document.querySelector('.second h2').style.display = 'none'; });
    await x.page.waitForTimeout(100);
    must(!(await notes(x)).length, 'its part is gone', await notes(x));
    await x.do((n) => n.nxNote(null, 'Said over the page', { stay: true }));
    must((await toasts(x)).includes('Said over the page'), 'no control', await toasts(x));
  });

  await step('the references: what went wrong is said on the tile or under the field, not over the page', async () => {
    const x = await up('/hand', { expose: 'S, galleryToggle, galleryDraw, removeRef, flushRemove, openModel, nxRefSay' });
    await x.do((n) => { n.S.board = [{ id: 'r_one', label: 'One', qualities: [], source: { host: 'one.test' } }, { id: 'r_two', label: 'Two', qualities: [], source: { url: 'https://example.com/' } }]; });
    await x.ctx.route('**/api/board/search', (r) => r.fulfill({ json: { error: 'the search is busy' } }));
    await x.ctx.route('**/api/board/remove', (r) => r.fulfill({ json: { error: 'not now' } }));
    await x.ctx.route('**/api/board', (r) => r.fulfill({ json: {} }));
    await x.do((n) => n.galleryToggle());
    await x.do((n) => n.openModel(n.S.board[0]));
    must(same(await notes(x), [{ at: 'r_one', words: 'This reference has no page to open.' }]), 'on its tile', await notes(x));
    await x.do((n) => n.nxRefSay({ id: 'r_two', host: 'example.com', miss: true }));
    must(/Picture only: example\.com no longer shows it/.test(await x.$('.gal [data-gm=r_two] em').innerText()), 'what was read of it, under its name', null);
    await x.$('.gal input').fill('calm');
    await x.$('.nx-galno').waitFor();
    must(/The search did not work: the search is busy/.test(await x.$('.nx-galno').innerText()), 'under the field', null);
    await x.$('.gal input').fill('');
    await x.page.waitForTimeout(200);
    const n = (await toasts(x)).length;
    await x.do((k) => { k.removeRef(k.S.board[1]); k.flushRemove(); });
    await says(x, 'not removed', () => window.__slNext.notes().some((y) => y.at === 'r_two' && /^Could not remove Two: not now/.test(y.words)));
    must((await toasts(x)).slice(n).every((t) => /^Removed: Two/.test(t)), 'only the removal is said over the page', await toasts(x));
  });
};
