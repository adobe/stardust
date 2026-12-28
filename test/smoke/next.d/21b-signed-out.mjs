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
// Signed out, there is one thing to do. The places are off and say so, nothing can be typed or chosen, the panel and a board are out of reach, and
// one filled button stands above the toolbar. What was typed, open and chosen comes back with the sign-in, with no load.
// And the button for the site's usage data key, which stands on the line only while Usage Data is asked for.
const must = (ok, what, got) => { if (!ok) throw new Error(`${what}: ${JSON.stringify(got)}`); };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const LINE = '  /* ---------- next: the ground ---------- (docs/NEXT.md) */\n';
const OFF = ['ask', 'changes', 'point', 'board', 'used', 'new', 'versions'];

export default async (h) => {
  const { T } = h;
  let on = null;
  const step = (label, fn) => h.step(label, async () => { try { await fn(); } catch (e) { await on?.page.screenshot({ path: `${h.OUT}/21b-failed.png` }).catch(() => {}); throw e; } });
  const source = await (await fetch(`${h.api}/overlay.js`)).text();
  const EXPOSE = `${LINE}window.t_nx = { out: () => { imsOn = true; AUTH.label = 'Sign in with Adobe'; return signedOut(); }, back: () => signedIn(), nx: () => NX, render: () => render() };\n`;
  const up = async (where) => {
    const x = await h.open({});
    on = x;
    await x.ctx.addInitScript(() => localStorage.setItem('sl:seen', '1'));
    await x.ctx.addInitScript(() => addEventListener('DOMContentLoaded', () => document.querySelector('main')?.firstElementChild?.classList.add('section')));
    await x.ctx.route('**/overlay.js', (r) => r.fulfill({ contentType: 'text/javascript; charset=utf-8', body: source.replace(LINE, () => EXPOSE) }));
    x.do = (fn) => x.page.evaluate(`(async () => (${fn})(window.t_nx))()`);
    x.nx = (n) => x.page.evaluate((k) => window.__slNext[k](), n);
    x.until = (fn, arg) => x.page.waitForFunction(fn, arg, { timeout: T(20) });
    await x.ctx.route('**/api/variants/data', (r) => r.fulfill({ contentType: 'text/event-stream', body: 'data: {"type":"result"}\n\n' }));
    await x.visit(where);
    return x;
  };
  const gate = (x) => x.$('.startwrap .nx-gate');

  await step('signed out: every place but the mark and Close is off and says so; no line to type in, no panel, nothing to choose; one button', async () => {
    const x = await up('/demo');
    await x.page.keyboard.press('c');
    await x.until(() => window.__slNext.panel().open);
    await x.do((n) => { n.nx().bar.stands.set('signin', { html: 'To save, sign in again', button: 'Sign in with Adobe' }); });
    await x.page.evaluate(() => { window.t_mark = 1; });
    await x.$('.nx-ask textarea').fill('Half a request');
    await x.do((n) => n.out());
    await gate(x).waitFor();
    await x.until(() => !document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-ask-ghost'));
    const b = await x.nx('bar');
    must(same(b.off, OFF) && !b.lit.length && b.words === '' && b.button === null, 'the places', b);
    must(/^Select: Sign in with Adobe first$/.test(await x.$('.nx-bar [data-n=point]').getAttribute('data-tip')), 'why', await x.$('.nx-bar [data-n=point]').getAttribute('data-tip'));
    must((await x.nx('ask')).at === null && !(await x.nx('panel')).open && !(await x.$('textarea:visible').count()), 'no line, no panel', [await x.nx('ask'), await x.nx('panel')]);
    must(await x.$('.startwrap .start > .x').count() === 0 && await x.$('button:visible').filter({ hasText: 'Sign in with Adobe' }).count() === 1, 'one button, no cross', await x.shadow((r) => [...r.querySelectorAll('button')].filter((e) => /Sign in/.test(e.textContent)).map((e) => [e.outerHTML.slice(0, 200), e.getClientRects().length])));
    await x.page.locator('.hero h1').click();
    must((await x.nx('ask')).at === null && !(await x.page.evaluate(() => window.__stardustLive.state.select)), 'nothing is chosen', await x.nx('ask'));
    const [c, k] = [await gate(x).boundingBox(), await x.$('.nx-bar').boundingBox()];
    must(Math.abs((c.x + c.width / 2) - (k.x + k.width / 2)) < 3, 'in the middle of the toolbar', [c, k]);
    await h.shot('signed-out', x.page);
    // a press on what is off, or its key, goes to the button
    for (const go of [() => x.$('.nx-bar [data-n=ask]').click({ force: true }), () => x.page.keyboard.press('b'), () => x.page.keyboard.press('v')]) {
      await x.shadow((root) => root.activeElement?.blur());
      await go();
      must(await x.shadow((root) => root.activeElement?.matches('[data-signin]')), 'the button', null);
    }
    must((await x.nx('where')).view === 'full' && !(await x.page.evaluate(() => window.__stardustLive.state.select)), 'still off', null);
    await x.do((n) => n.back());
    await x.until(() => window.__slNext.panel().open && window.__stardustLive.state.select);
    const a = await x.nx('bar');
    must(!a.off.length && a.lit.includes('point') && !(await gate(x).count()) && await x.page.evaluate(() => window.t_mark === 1), 'all of it back, with no load', a);
    must(await x.$('.nx-ask textarea').inputValue() === 'Half a request', 'the words', await x.$('.nx-ask textarea').inputValue());
  });

  await step('signed out on a board: the board stands, out of reach; signed in, it answers again', async () => {
    const x = await up('/blocks');
    await x.page.keyboard.press('b');
    await x.until(() => window.__slNext.where().view === 'board' && !window.__slNext.moving());
    await x.do((n) => n.out());
    await gate(x).waitFor();
    must(await x.page.evaluate(() => document.querySelector('.sl-cv-bar').inert && document.querySelector('.sl-cv-stage').inert), 'inert', null);
    await h.shot('signed-out-board', x.page);
    await x.do((n) => n.back());
    await x.until(() => !document.querySelector('.sl-cv-bar').inert && !document.querySelector('.sl-cv-stage').inert);
    await x.page.keyboard.press('b');
    await x.until(() => window.__slNext.where().view === 'full' && !window.__slNext.moving());
  });

  await step('Usage Data without the site\'s key: "Add Optel key" on the line, only while it is asked for, before what stands all the time', async () => {
    const x = await up('/demo');
    await x.do((n) => { n.nx().bar.stands.set('github', { html: 'Design not followed', button: 'Connect GitHub', run() {} }); n.render(); });
    must((await x.nx('bar')).button === 'Connect GitHub', 'before', await x.nx('bar'));
    await x.page.keyboard.press('d');
    await x.until(() => window.__slNext.signals().on);
    await x.do((n) => { const G = n.nx().sig; G.work = ''; G.failed = { code: 'nokey', domain: 'www.example.com' }; n.render(); });
    await x.until(() => window.__slNext.bar().button === 'Add Optel key');
    must((await x.nx('bar')).words === 'No usage data yet', 'its words', await x.nx('bar'));
    must(!(await x.nx('bar')).lit.includes('changes'), 'the panel is Usage Data\'s now', await x.nx('bar'));
    await x.page.waitForTimeout(500);
    const [b, p] = [await x.$('.nx-bar').boundingBox(), await x.$('.nx-panel').boundingBox()];
    must(b.x + b.width <= p.x || p.y + p.height <= b.y, 'clear of the panel', [b, p]);
    await h.shot('add-key', x.page);
    await x.page.keyboard.press('d');
    await x.until(() => !window.__slNext.signals().on && window.__slNext.bar().button === 'Connect GitHub');
  });
};
