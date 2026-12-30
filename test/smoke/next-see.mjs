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
// The extension's hidden frames themselves, on the test's site: its own files (see-host.js, see-run.js, see-frame.js as the build makes it), with
// the extension's page and the site on one address here, so only who the extension is (SELF) is said another way.
import { readFile } from 'node:fs/promises';
import { codesIn, installer } from '../../packages/extension/code.js';

const EXT_DIR = new URL('../../packages/extension/', import.meta.url);

// before the first page opens (up's data): the files, and the frame's side in every frame of the host's page
export async function seeSite(y) {
  const { buildSeeFrame } = await import(new URL('see-build.mjs', EXT_DIR));
  const src = await buildSeeFrame();
  const frame = src.replace(/const SELF = \(\(\) => \{.*\}\)\(\);/, 'const SELF = location.origin;');
  if (frame === src) throw new Error('see-frame.js says who it is in another way than this test knows');
  await y.ctx.route((u) => u.pathname.startsWith('/__see/'), async (r) => {
    const f = new URL(r.request().url()).pathname.split('/').pop();
    await r.fulfill(f === 'host.html' ? { contentType: 'text/html', body: '<!doctype html><body></body>' } : { contentType: 'text/javascript', body: await readFile(new URL(f, EXT_DIR), 'utf8') });
  });
  await y.ctx.addInitScript(`if (window !== window.top && parent.location.pathname.startsWith('/__see/')) { ${frame} }`);
}
// one look: what it answers. read: a function's text, given each frame's document as the frame goes; its answers come by the frame's width
export async function look(x, job, read = '() => ({})') {
  const p = await x.ctx.newPage();
  // (the job's drafts' code, put into its frames as the page begins, as Chrome's user scripts are: packages/extension/see.js)
  for (const [name, c] of codesIn(job)) await p.addInitScript(installer(name, c, new URL(x.page.url()).origin));
  try {
    await p.goto(new URL('/__see/host.html', x.page.url()).href);
    await p.evaluate(() => { window.chrome = { runtime: { connect: () => ({ onMessage: { addListener: (f) => { window.t_job = f; } }, postMessage: (m) => { if (m.done) window.t_done = m.done; } }) } }; });
    await p.addScriptTag({ type: 'module', url: '/__see/see-host.js' });
    await p.waitForFunction(() => window.t_job);
    await p.evaluate(([fn, j]) => {
      window.t_seen = {};
      const f = new Function(`return (${fn})`)();
      const gone = Element.prototype.remove;
      Element.prototype.remove = function remove() { if (this.localName === 'iframe' && this.contentDocument?.querySelector('main')) window.t_seen[this.clientWidth] = { frame: this.clientHeight, ...f(this.contentDocument) }; return gone.call(this); };
      window.t_job({ job: { ...j, url: new URL(j.url, location.origin).href } });
    }, [read, job]);
    await p.waitForFunction(() => window.t_done, null, { timeout: 60000 });
    return await p.evaluate(() => ({ done: window.t_done, seen: window.t_seen }));
  } finally { await p.close(); }
}
