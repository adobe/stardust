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
// What the look measures: words are judged in the colour of what holds them. A paragraph whose words are all a link's has a colour of its own
// that nobody sees; it was reported as unreadable, and the model asked to mend it. Today's interface measures as it did.
import { readFile } from 'node:fs/promises';
import { must, siteKit } from '../next-site.mjs';
import { partsOf, OVERLAY } from '../../../packages/extension/see-build.mjs';

export default async (h) => {
  const { step, up } = siteKit(h);
  await step('a white link in a plum paragraph on plum is read as white; words that cannot be read are still found, wherever they are', async () => {
    const x = await up(null, {});
    const code = partsOf(await readFile(OVERLAY, 'utf8')).parts.join('\n');
    const found = (next) => x.page.evaluate(([src, n]) => {
      const area = document.createElement('div');
      area.innerHTML = `<div style="background:#4f145b;color:#61126b"><p><a href="#a" style="color:#fff">Book online</a></p><p>Plain and lost</p><p><a href="#b" style="color:#61126b">A lost link</a></p><p><strong>Bold and lost</strong></p></div>`;
      document.body.append(area);
      try { return new Function('NEXT', 'PV', `${src}\nreturn measureArea;`)(n, {})(area, 'x').filter((f) => /reads at/.test(f)).map((f) => /"(.*?)"/.exec(f)[1]); } finally { area.remove(); }
    }, [code, next]);
    const now = await found(true);
    must(now.join() === 'Plain and lost,A lost link,Bold and lost', 'what is lost, once each', now);
    const today = await found(false);
    must(today[0] === 'Book online', 'today\'s as it was', today);
  });
};
