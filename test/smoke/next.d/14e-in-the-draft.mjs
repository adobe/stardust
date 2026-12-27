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
// A block's board opened from a draft of the design system stays in the draft and says so (C2): one press shows it as the site has it, a request
// there changes the draft, and one that needs the block's code asks first.
import { FIELD, HOME, must, same, siteKit } from '../next-site.mjs';

const DRAFT = `${HOME}?sl-system=ds_made01`;

export default async (h) => {
  const { step, up: open } = siteKit(h);
  const up = async () => {
    const x = await open(null, { drafts: ['Calmer'] });
    await x.ctx.route('**/api/ask/route', (r) => r.fulfill({ status: 404, json: { error: 'none' } }));
    x.s.change('ds_made01', 'Green', ':root { --brand: rgb(0, 128, 0); }');
    await x.visit(DRAFT);
    await x.read();
    await x.drawn();
    await x.page.locator('.sl-bd-node[data-id="sblock:cards"]').dblclick();
    await x.is('board');
    await x.until(() => window.__slNext.where().crumbs.at(-1).name && window.__slBoard.nodes().length);
    x.state = async () => (await x.where()).state;
    x.brand = () => x.page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--brand').trim());
    x.said = async () => (await x.$('.nx-in').innerText()).replace(/\s+/g, ' ').trim();
    x.send = async (words) => { await x.$(FIELD).fill(words); await x.$(FIELD).press('Enter'); };
    x.inout = (v) => x.page.locator(`.sl-cv-bar [data-inout="${v}"]`).click();
    return x;
  };

  await step('it stays in the draft and says so, also after a load; one press shows it as the site has it, and one back', async () => {
    const x = await up();
    must(/In the draft “Calmer”/.test(await x.state()) && await x.brand() === 'rgb(0, 128, 0)' && /sl-in=ds_made01/.test(x.page.url()), 'in the draft', [await x.state(), await x.brand(), x.page.url()]);
    await h.shot('in-the-draft', x.page);
    await x.inout('0');
    must(/As the site has it/.test(await x.state()) && await x.brand() !== 'rgb(0, 128, 0)', 'as the site has it', [await x.state(), await x.brand()]);
    await x.inout('1');
    must(/In the draft/.test(await x.state()) && await x.brand() === 'rgb(0, 128, 0)', 'back', await x.state());
    const u = new URL(x.page.url());
    await x.visit(`${u.pathname}${u.search}`);
    await x.until(() => window.__slNext?.where?.().view === 'board' && /In the draft/.test(window.__slNext.where().state));
    must(await x.brand() === 'rgb(0, 128, 0)', 'after a load', await x.brand());
    await x.page.locator('.sl-cv-bar [data-nx-site]').click();
    await x.is('site');
    must(!(await x.page.locator('#sl-in-css').count()), 'out of it, nothing stays', null);
  });

  await step('a request there changes the draft, on this block; it is taken back by its own Undo, and seen on the whole site', async () => {
    const x = await up();
    await x.send('Make the corners rounder');
    await x.until(() => /See it on the whole site/.test(document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-in')?.innerText || ''));
    const [sent] = x.s.of('design/draft/ask');
    must(await x.words() === '', 'the ask is empty again', await x.words());
    must(sent.id === 'ds_made01' && same(sent.on, { group: 'Blocks', name: 'cards' }) && sent.text === 'Make the corners rounder', 'what was sent', sent);
    must(!x.work.some((r) => /^(define|elements\/save|variants\/make|thread)/.test(r)) && await x.brand() === 'rgb(200, 16, 46)', 'the draft changed, not the site', [x.work, await x.brand()]);
    must(/Make the corners rounder .*rgb\(200, 16, 46\) A deeper red\.( Nothing looks different on this block yet: say what should change, or where\.)? Undo See it on the whole site/.test(await x.said()), 'its card', await x.said());
    await h.shot('changed', x.page);
    await x.$('.nx-in [data-in="undo"]').click();
    await x.until(() => /Taken back\./.test(document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-in').innerText));
    must(await x.brand() === 'rgb(0, 128, 0)', 'as before', await x.brand());
  });

  await step('one that needs the block\'s own code changes nothing and asks first; left, nothing of the site was touched', async () => {
    const x = await up();
    x.s.as['design/draft/ask'] = { json: { changed: false, code: true, say: 'A picture in each card is markup, not a style.' } };
    await x.send('Add a picture to each card');
    await x.until(() => document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-in [data-in="site"]'));
    must(/This needs the block’s own code\. Change the site’s cards instead\?/i.test(await x.said()) && await x.brand() === 'rgb(0, 128, 0)', 'asked', await x.said());
    await h.shot('needs-code', x.page);
    await x.$('.nx-in [data-in="leave"]').click();
    must(!/instead\?/.test(await x.said()) && !x.work.some((r) => !/^design\//.test(r) && r !== 'ask/route'), 'left', [await x.said(), x.work]);
  });
};
