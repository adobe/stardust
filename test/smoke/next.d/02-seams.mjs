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
// The seam list (docs/NEXT.md, "The seam list"). An old function that more than one piece enters hands over through nxSeam: with no
// part added today's code runs; a part that returns nothing lets it run; a part that returns anything else took the call. Read on two
// of the functions: the versions menu (no argument) and the toolbar's single keys (the key and its event), and on the draw's own seam.
export default async function seams({ page, $, step, open, ask, API, T }) {
  await step("a part added for an old function is reached, and today's code runs when no part takes the call", async () => {
    await open(page, `${API}/demo`);
    await $('.nx-bar').waitFor({ timeout: T(15) });
    // (a card kept open across the load closes first; Escape with nothing open would close Stardust)
    for (let i = 0; i < 3 && (await ask()).at !== 'bar'; i += 1) {
      await page.keyboard.press('Escape');
      await page.waitForTimeout(300);
    }
    const hook = await page.evaluate(() => typeof window.__slNext?.seam);
    if (hook !== 'function') throw new Error(`window.__slNext.seam is ${hook}`);
    // the versions menu: open after a press on its button, or not; closed again either way
    const versions = async () => {
      await $('.nx-bar [data-n="versions"]').click();
      const opened = await $('.menu [data-v=""]').waitFor({ timeout: T(2) }).then(() => true, () => false);
      if (opened) await page.keyboard.press('Escape');
      await $('.menu [data-v=""]').waitFor({ state: 'detached', timeout: T(5) });
      return opened;
    };
    const selectOn = async () => (await $('.nx-bar [data-n="point"].on').count()) > 0;
    const test = () => page.evaluate(() => window.__nxSeamTest);
    const set = (o) => page.evaluate((x) => { window.__nxSeamTest = x; }, o);

    // no part added: today's code
    if (!(await versions())) throw new Error('with no part added the versions menu did not open');

    // three parts added from the page. Each does nothing unless the test is on; then it notes the call and takes it only when told to
    await page.evaluate(() => {
      const part = (name) => (...a) => {
        const t = window.__nxSeamTest;
        if (!t) return undefined;
        t.calls.push([name, ...a.map((x) => (x instanceof Event ? x.type : x))].join(':'));
        return t.take ? null : undefined;
      };
      window.__slNext.seam('versionsMenu', part('versionsMenu'));
      window.__slNext.seam('slKeys', part('slKeys'));
      window.__slNext.seam('drawn', () => {
        if (window.__nxSeamTest) window.__nxSeamTest.drawn += 1;
      });
    });

    // a part that returns nothing: it is reached, and today's code runs after it
    await set({ calls: [], take: false, drawn: 0 });
    if (!(await versions())) throw new Error('a part that returned nothing kept the versions menu from opening');
    let t = await test();
    if (t.calls.join() !== 'versionsMenu') throw new Error(`the part of versionsMenu was called ${JSON.stringify(t.calls)}`);

    // a part that takes the call: today's code does not run
    await set({ calls: [], take: true, drawn: 0 });
    if (await versions()) throw new Error('a part took the call and the versions menu opened all the same');
    t = await test();
    if (t.calls.join() !== 'versionsMenu') throw new Error(`the part that took versionsMenu was called ${JSON.stringify(t.calls)}`);

    // the single keys: the part is given the key and its event. Taken: Select stays as it was. Passed on: V switches it, and the draw
    // that follows reaches the parts added to "drawn"
    const was = await selectOn();
    await page.mouse.move(720, 40);
    await page.keyboard.press('v');
    await page.waitForTimeout(300);
    t = await test();
    if (t.calls.join() !== 'versionsMenu,slKeys:v:keydown' || (await selectOn()) !== was) throw new Error(`V taken by a part: ${JSON.stringify(t.calls)}, Select ${await selectOn()} (it was ${was})`);
    await set({ calls: [], take: false, drawn: 0 });
    await page.keyboard.press('v');
    await page.waitForFunction((on) => !!document.getElementById('stardust-host').shadowRoot.querySelector('.nx-bar [data-n="point"].on') !== on, was, { timeout: T(5) }).catch(() => { throw new Error('V passed on by a part did not switch Select'); });
    t = await test();
    if (t.calls.join() !== 'slKeys:v:keydown' || t.drawn < 1) throw new Error(`V passed on by a part: ${JSON.stringify(t)}`);
    await page.keyboard.press('v');
    await page.waitForFunction((on) => !!document.getElementById('stardust-host').shadowRoot.querySelector('.nx-bar [data-n="point"].on') === on, was, { timeout: T(5) });

    // the test off: the parts stay and do nothing, and everything is today's again
    await set(null);
    if (!(await versions())) throw new Error('with its parts at rest the versions menu did not open');
  });
}
