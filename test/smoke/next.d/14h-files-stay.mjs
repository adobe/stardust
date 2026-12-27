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
// Files given with a request are that request's only and its card says so; kept, they are the page's sources: also after a load, and a later question
// is told of them (F1).
import { FIELD, OPEN, hand, must } from '../next-hand.mjs';

export default async (h) => {
  const { up, step } = hand(h, '14h');
  await step('a file of a request: "Used for this request", kept by one press, there after a load, and a question asked later has it', async () => {
    const x = await up();
    await x.page.route('**/api/ask/route', (r) => (/\?$/.test(r.request().postDataJSON().text) ? r.fulfill({ json: { act: { output: 'answer', text: r.request().postDataJSON().text } } }) : r.fallback()));
    await x.at('.hero h1');
    await x.$('.nx-ask input[type=file]').setInputFiles({ name: 'audit.txt', mimeType: 'text/plain', buffer: Buffer.from('Visitors leave at the form.') });
    await x.until(() => window.__slNext.ask().files.length && !document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-ask .nx-ask-spin'), 'the file is read');
    await x.tell('Larger, zz-usize');
    const line = () => x.$(`${OPEN} .nx-keepf`).first().innerText();
    must(/^Used for this request\. Use it in every request on this page$/.test(await line()), 'said', await line());
    await h.shot('14h-file', x.page);
    await x.page.evaluate(() => document.querySelector('#stardust-host').shadowRoot.querySelector('[data-k=keepf]').click());
    await x.page.waitForTimeout(150);
    must(/^Used for this/.test(await line()), 'not by a script', await line());
    await x.$(`${OPEN} [data-k=keepf]`).first().click();
    await x.page.waitForTimeout(150);
    must(/^Used in every request on this page/.test(await line()), 'kept', await line());
    await x.again();
    if ((await x.panel()).open) await x.$('.nx-panel [data-k=close]').click();
    must(!(await x.ask()).files.length, 'the ask is empty after a load', await x.ask());
    await x.$(FIELD).fill('What did I give you?');
    await x.page.keyboard.press('Enter');
    await x.page.waitForTimeout(800);
    const q = x.calls.find((c) => c.route === 'answer')?.body;
    must(q?.sources?.length === 1 && !q.refs, 'the question is told of it', [q, await x.page.evaluate(() => Object.entries(localStorage).filter(([k]) => k.startsWith('sl:files')))]);
  });
};
