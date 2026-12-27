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
// Step 2: one card for each part that was asked about, twin of the tag its part wears, in one panel; what a request says back is in its card.
// The functions the pieces of the new interface share, before their owners build them: each does today's thing. The piece that builds one
// for good deletes its lines here with the stand-in.

const must = (ok, words, seen) => { if (!ok) throw new Error(`${words}: ${JSON.stringify(seen)}`); };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const LINE = '  /* ---------- next: the ground ---------- (docs/NEXT.md) */\n';
const NAMES = ['nxUndo', 'nxRedo', 'nxUndoCard', 'nxThreadOf', 'nxTurn', 'nxStepOut', 'nxUnsaved', 'nxSigOpen', 'nxMove', 'nxGoPage', 'nxSiteMount', 'nxSysSave', 'nxPanelOpen', 'nxPanelClose', 'nxPanelToggle', 'nxTell', 'nxFail'];

export default async (h) => {
  const { T, step } = h;
  const source = await (await fetch(`${h.api}/overlay.js`)).text();
  must(source.split(LINE).length === 2, 'the first piece\'s line, once', null);
  const up = async (where) => {
    const x = await h.open();
    await x.ctx.addInitScript(() => localStorage.setItem('sl:seen', '1'));
    await x.ctx.route('**/overlay.js', (r) => r.fulfill({ contentType: 'text/javascript; charset=utf-8', body: source.replace(LINE, () => `${LINE}window.t_nx = () => ({ ${NAMES.join(', ')} });\n`) }));
    x.do = (fn, arg) => x.page.evaluate(`(async (a) => { const n = window.t_nx(); return (${fn})(n, a); })(${JSON.stringify(arg ?? null)})`);
    x.toast = async () => (await x.$('.toastwrap').innerText()).trim() || x.$('.nx-words').innerText(); // (said on the toolbar's line, or over the page)
    await x.visit(where);
    return x;
  };

  await step('the shared functions of pieces to come: a turn waits for the one before, a path only, a part not built says null', async () => {
    const x = await up('/demo');
    must((await x.do((n) => Object.values(n).every((f) => typeof f === 'function'))) === true, 'every name', null);
    must(await x.do(async (n) => { const ran = []; const wait = (ms) => new Promise((ok) => { setTimeout(ok, ms); }); const first = n.nxTurn(async () => { await wait(60); ran.push(1); throw new Error('not kept'); }).catch(() => ran.push('no')); const p = n.nxTurn(() => { ran.push(2); return 'kept'; }); await first; return p instanceof Promise && (await p) === 'kept' && ran.join() === '1,no,2'; }), 'a turn waits for the one before, also one that fails', null);
    must(await x.page.evaluate(() => ['site', 'nav', 'system', 'setup'].every((k) => window.__slNext[k]() === null)), 'parts not built', null);
    const bad = ['//evil.test', '/\\evil.test', 'https://evil.test/', 'javascript:alert(1)', '/a?b=1', '/a#b', '/\t/evil.test', '', null, 'demo', `/${'a'.repeat(300)}`, '/..//evil.test'];
    const went = await x.do((n, l) => l.filter((p) => n.nxGoPage(p) !== false), bad);
    await x.page.waitForTimeout(150);
    must(!went.length && new URL(x.page.url()).pathname === '/demo', 'only a path of this site', { went, at: x.page.url() });
  });

  await step('what is changed and not saved, and the undo behind the shared names', async () => {
    const x = await up('/demo');
    must(same(await x.do((n) => n.nxUnsaved()), []), 'nothing changed', null);
    if (!(await x.$('.nx-bar [data-n=point].on').count())) await x.$('.nx-bar [data-n=point]').click();
    await x.page.locator('.hero h1').click();
    await x.$('.nx-ask textarea').fill('Bolder, zz-bolder');
    await x.page.keyboard.press('Enter');
    await x.page.waitForFunction(() => window.__slShown().length === 1 && !Object.keys(window.__stardustLive.state.working).length, null, { timeout: T(30) });
    const now = await x.do((n) => ({ u: n.nxUnsaved(), t: n.nxThreadOf(document.querySelector('.hero h1'))?.id, none: n.nxThreadOf(document.querySelector('.hero p')) }));
    must(now.u.length === 1 && now.u[0].card === now.t && now.none === null, 'one part changed', now);
    await x.$('.nx-bar [data-n=versions]').click();
    await x.$('.menu [data-vs="new"]').click();
    await x.page.waitForFunction(() => window.__stardustLive.state.views.length > 0, null, { timeout: T(15) });
    await x.page.keyboard.press('Escape');
    must((await x.do((n) => n.nxUnsaved().length)) === 0, 'saved: nothing left to save', await x.do((n) => n.nxUnsaved()));
    must(same(await x.do(async (n) => { const on = () => window.__slShown().length; const out = []; for (const f of [n.nxRedo, n.nxUndo, n.nxUndo, n.nxRedo]) { const p = f(); out.push(p instanceof Promise && (await p) !== null, on()); } return out; }), [false, 1, true, 0, false, 0, true, 1]), 'nothing to put back, taken back, nothing more, put back', null);
    await x.do((n) => n.nxUndoCard(n.nxThreadOf(document.querySelector('.hero h1'))));
    must(!(await x.page.evaluate(() => window.__slShown().length)), 'the card\'s undo', null);
  });

  await step('out to the board, and a page of it picked by its path', async () => {
    const x = await up('/demo');
    await x.page.route('**/api/variants/data', (r) => r.fulfill({ contentType: 'text/event-stream', body: 'data: {"type":"result"}\n\n' }));
    await x.page.evaluate(() => document.querySelector('main').firstElementChild.classList.add('section')); // (a board waits for the page's own sections)
    must(await x.do((n) => n.nxStepOut()) === true, 'out', null);
    await x.page.locator('.sl-bd-node').first().waitFor({ timeout: T(20) });
    must(await x.do((n) => n.nxGoPage('/demo')) === true && await x.page.evaluate(() => window.__slBoard.sel?.() ?? document.querySelector('.sl-bd-node.sel')?.dataset.id) === 'page:/demo', 'a page of the board is selected', null);
  });
};
