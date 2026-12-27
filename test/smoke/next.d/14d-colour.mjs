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
// A colour is changed by changing it (C1): the value before and after, no "New"; the token's name is asked about once, and declined it stays.
import { DESIGN, FIELD, FOUND, HOME, must, same, siteKit } from '../next-site.mjs';

const SITE = `${HOME}?sl-system`;
const WITH = { site: { design: { ...DESIGN, state: 'read', name: 'Harbour', tokens: 1 } }, foundation: { foundation: { ...FOUND, counts: { ...FOUND.counts } } } };

export default async (h) => {
  const { step, up: open } = siteKit(h);
  const up = async () => {
    const x = await open(null, { as: WITH });
    await x.ctx.route('**/api/ask/route', (r) => r.fulfill({ status: 404, json: { error: 'none' } }));
    const { answer } = x.s;
    // the server's answer for a token that says plum and holds a green (says.mjs values, with the name it would have)
    x.s.as['design/draft/ask'] = async (b) => { const a = await answer('design/draft/ask', b); if (!b.checked) { const v = [{ token: 'harbour.plum', name: 'plum', from: '#61126b', to: '#1f7a4d', rename: 'harbour.green' }]; a.json.values = v; a.json.kept.values = v; } return a; };
    x.s.as['design/draft/change'] = async (b) => { const [c] = b.changes; if (!c.rename) return null; const a = await answer('design/draft/change', { ...b, changes: [{ token: 'harbour.plum', value: '#1f7a4d' }] }); const said = [`the token ${c.rename} is called ${c.to}`]; Object.assign(a.json, { said, values: [] }); Object.assign(a.json.kept, { said, values: [] }); return a; };
    x.sys = () => x.page.evaluate(() => window.__slNext.system());
    x.done = (n) => x.until((k) => { const s = window.__slNext.system(); return s?.read === 'read' && s.cards.length === k && s.cards.every((c) => !c.live && !c.looking); }, n);
    x.card = async () => (await x.$('.nx-sys.open').innerText()).replace(/\s+/g, ' ').trim();
    x.press = (words) => x.page.locator('#stardust-host .nx-sys.open button', { hasText: words }).first().click();
    x.again = async () => { await x.visit(`${SITE}=ds_made01`); await x.read(); };
    await x.visit(SITE);
    await x.read();
    await x.drawn();
    await x.$(FIELD).fill('change the general plum into green');
    await x.page.keyboard.press('Enter');
    await x.done(1);
    return x;
  };

  await step('the value before and after; the old name is asked about once: renamed by a press, as a change that can be taken back', async () => {
    const x = await up();
    const words = await x.card();
    must(/plum #61126b → #1f7a4d/.test(words) && !/New:/.test(words) && /The token is still called plum\. Keep the name Rename it to green/.test(words), 'the card', words);
    await h.shot('plum', x.page);
    await x.press('Rename it to green');
    await x.done(2);
    const sent = x.s.of('design/draft/change');
    must(sent.length === 1 && same(sent[0].changes, [{ rename: 'harbour.plum', to: 'harbour.green' }]) && same(x.s.of('design/draft/named').map((a) => a.n), [[2]]), 'what was sent', [sent, x.s.of('design/draft/named')]);
    const t = await x.card();
    must(/The token harbour\.plum is called harbour\.green/.test(t) && /Undo/.test(t) && !/still called/.test(t), 'its own card', t);
    await h.shot('renamed', x.page);
  });

  await step('declined it keeps its name, and it is not asked again, also after a load', async () => {
    const x = await up();
    await x.press('Keep the name');
    must(!/still called/.test(await x.card()) && !x.s.of('design/draft/change').length, 'declined', await x.card());
    await x.again();
    await x.done(1);
    if (!(await x.$('.nx-sys.open').count())) await x.$('.nx-sys').first().click();
    must(/plum #61126b → #1f7a4d/.test(await x.card()) && !/still called/.test(await x.card()), 'after a load', await x.card());
  });
};
