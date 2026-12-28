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
// "How text reads": a row opens under itself, its two colours can be changed, how the text reads is said while one chooses, where it is used is
// said, and the change goes into a draft with one press and no model. Where a change goes is said before the first one.
import { FOUND, HOME, must, same, siteKit } from '../next-site.mjs';

const rule = (selector, prop) => ({ file: 'styles/styles.css', media: '', selector, prop });
const PAIR = { pair: 'button text on the accent', fg: '#ffffff', bg: '#b3261e', ratio: 6.54, ok: true,
  fgOf: { role: 'on-accent', name: 'paper', css: '--paper', n: 2, shared: 7, rules: [rule('a.button:any-link, button.button', 'color'), rule('a.button.primary', 'color')] },
  bgOf: { role: 'accent', name: 'brand', css: '--brand', path: 'color.brand', n: 1, shared: 0, rules: [rule('a.button:any-link, button.button', 'background-color')] } };
const AS = { foundation: { foundation: { ...FOUND, contrast: [{ ...FOUND.contrast[0] }, PAIR] } } };

export default async (h) => {
  const kit = siteKit(h);
  const { step } = kit;
  const ROW = '[data-reads="button text on the accent"]';
  const up = async () => { const x = await kit.up(`${HOME}?sl-system`, { as: AS }); await x.read(); x.$b = (q) => x.page.locator(`.nx-fd ${q}`); x.says = async (q) => (await x.$b(q).innerText()).replace(/\s+/g, ' ').trim(); return x; };

  await step('a row opens: its two colours, how it reads as one chooses, where it is used, and where the change goes', async () => {
    const x = await up();
    must(await x.says('.nx-fd-to') === 'What you change goes into a draft of this design. The site stays as it is until you save it.', 'said before anything', await x.root());
    must((await x.$b('[data-reads]').count()) === 1, 'a row with no place to write is only shown', null);
    await x.$b(ROW).click();
    must(await x.says('.nx-reads-r') === '6.53:1 · readable' || await x.says('.nx-reads-r') === '6.54:1 · readable', 'as it is', await x.says('.nx-reads-r'));
    const said = await x.says('.nx-reads');
    must(/Text: the words on the site’s buttons, 2 rules of the CSS\. paper stays as it is in 7 other places\./.test(said) && /Ground: the ground of the site’s buttons, 1 rule of the CSS\./.test(said) && /It starts a draft of this design\. The site stays as it is until you save it\./.test(said), 'where it is used', said);
    must(await x.$b('[data-reads-do=set]').isDisabled(), 'nothing chosen yet', null);
    await x.$b('input[type=text][data-c=fg]').fill('#80');
    must(await x.$b('[data-reads-do=set]').isDisabled(), 'half a value is none', null);
    await x.$b('input[type=text][data-c=fg]').fill('#800080');
    const bad = await x.says('.nx-reads-r');
    must(/^1\.\d+:1 · hard to read \(4\.5:1 needed\)$/.test(bad) && await x.$b('.nx-reads-r.bad').count() === 1, 'hard to read', bad);
    must(await x.$b('input[type=color][data-c=fg]').inputValue() === '#800080', 'both fields say it', null);
    await h.shot('hard', x.page);
    await x.$b('input[type=color][data-c=fg]').fill('#f3e8ff');
    must(/^5\.\d+:1 · readable$/.test(await x.says('.nx-reads-r')) && await x.$b('input[type=text][data-c=fg]').inputValue() === '#f3e8ff', 'as one chooses', await x.says('.nx-reads-r'));
    await h.shot('open', x.page);
    must(!x.work.length, 'nothing written yet', x.work);
    await x.page.keyboard.press('Escape');
    await x.until(() => !document.querySelector('.nx-reads') && !!document.querySelector('.nx-fd'));
  });

  await step('changed: one draft, the rules of the buttons alone, no request to the model; a colour nothing else uses is its token', async () => {
    const x = await up();
    await x.$b(ROW).click();
    await x.$b('input[type=text][data-c=fg]').fill('#f3e8ff');
    await x.$b('input[type=text][data-c=bg]').fill('#5b21b6');
    await x.$b('[data-reads-do=set]').click();
    await x.until(() => !!window.__slSystem.state.id);
    for (let i = 0; i < 100 && !x.s.of('design/draft/change').length; i += 1) await x.page.waitForTimeout(50);
    const [c] = x.s.of('design/draft/change');
    must(same(c.changes, [{ token: 'color.button-text', value: '#f3e8ff', type: 'color' }, { overrides: [{ file: 'styles/styles.css', media: '', selector: 'a.button:any-link, button.button', set: { color: 'var(--color-button-text)' } }, { file: 'styles/styles.css', media: '', selector: 'a.button.primary', set: { color: 'var(--color-button-text)' } }] }, { token: 'color.brand', value: '#5b21b6' }]), 'what is written', c.changes);
    must(same(c.on, { group: 'How text reads', name: 'button text on the accent' }) && /^Button text on the accent: text #ffffff becomes #f3e8ff, ground #b3261e becomes #5b21b6$/.test(c.note), 'its card', c);
    must(!x.s.of('design/draft/ask').some((a) => !a.checked), 'no request', x.s.of('design/draft/ask'));
    await x.until(() => /^Changes go into the draft “/.test(document.querySelector('.nx-fd-to')?.textContent || ''));
    await x.page.waitForTimeout(1200);
    await h.shot('changed', x.page);
  });
};
