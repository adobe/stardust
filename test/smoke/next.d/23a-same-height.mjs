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
// One height everywhere: what goes by the screen's height is as tall on the page's board, in a phone's view, in a still copy and in the
// extension's hidden frames as on a screen; whether the site wrote it, a change brings it, or a script reads it.
import { readFile } from 'node:fs/promises';
import { boardKit, must } from '../next-board.mjs';
import { PAGES_SPACE } from '../harness.mjs';

const EXT_DIR = new URL('../../../packages/extension/', import.meta.url);
const at = new Date().toISOString();
const BOX = {
  vh: 'min-height:60vh', dvh: 'min-height:60dvh', svh: 'min-height:60svh', lvh: 'height:30lvh', vmax: 'min-height:30vmax', vmin: 'min-height:30vmin', vb: 'min-height:40vb',
  calc: 'min-height:calc(50vh - 20px)', var: 'min-height:var(--u-h)', short: 'padding:10vh var(--u-0)', px: 'min-height:200px', vw: 'min-height:10vw',
};
const ASK = {
  low: '(max-height:950px)', high: '(min-height:1300px)', range: '(400px <= height <= 950px)', em: '(height < 60em)', tall: '(orientation:portrait)', ratio: '(min-aspect-ratio:1/1)', both: 'screen and (min-width:300px) and (min-height:2000px)',
};
const CSS = `:root{--u-h:50vh;--u-0:0px}.u{box-sizing:content-box}${Object.entries(BOX).map(([k, v]) => `.u-${k}{${v}}`).join('')}${Object.entries(ASK).map(([k, q]) => `.u-${k}{min-height:40px}@media ${q}{.u-${k}{min-height:300px}}`).join('')}`;
const HTML = [...Object.keys(BOX), ...Object.keys(ASK), 'own', 'told'].map((n) => `<div class="u u-${n}"${n === 'own' ? ' style="min-height:45vh"' : ''}></div>`).join('');
// (a script that goes by the screen's height, and again each time the window's size changes)
const TOLD = 'const told=()=>document.querySelectorAll(".u-told").forEach((e)=>{e.style.minHeight=`${Math.round(innerHeight/2)}px`});addEventListener("resize",told);addEventListener("DOMContentLoaded",told);';
const read = '(d) => Object.fromEntries([...d.querySelectorAll(".u")].map((e) => [e.className.slice(4), Math.round(e.getBoundingClientRect().height)]))';
const off = (truth, got, but = []) => Object.entries(truth).filter(([k, v]) => !but.includes(k) && Math.abs(v - (got[k] ?? -1)) > 1).map(([k, v]) => `${k}: ${v} on a screen, ${got[k]} here`);

export default async (h) => {
  const { step, up } = boardKit(h);
  const site = async (y) => y.ctx.route((u) => u.pathname === '/blocks', async (r) => {
    if (!r.request().isNavigationRequest()) { await r.fallback(); return; }
    const a = await r.fetch();
    await r.fulfill({ response: a, body: (await a.text()).replace('</head>', `<style>${CSS}</style><script>${TOLD}</script></head>`).replace(/(<main[^>]*>\s*<div[^>]*>)/, `$1${HTML}`) });
  });
  const change = async (y) => { y.world.threads.push({ id: 't_u', kind: 'designer', selector: 'main h2', offset: { x: 0.5, y: 0.5 }, label: 'The title', createdAt: at, entries: [{ id: 'e_1', author: 'designer', text: 'Heights', at }, { id: 'e_2', author: 'stardust', text: 'Done.', at, proposal: { id: 'p_u', shown: true, ops: [{ op: 'style', css: CSS }, { op: 'insert', parent: 'main h2', position: 'afterend', html: HTML }] } }] }); };
  // as on a screen: the same page in a frame of a screen's size that never grows
  const screen = (x, w, vh) => x.page.evaluate(async ([css, html, told, wide, tall, fn]) => {
    const f = document.createElement('iframe');
    f.style.cssText = `position:fixed;left:0;top:0;width:${wide}px;height:${tall}px;border:0;visibility:hidden`;
    f.srcdoc = `<!doctype html><style>${css}</style><script>${told}</script><body style="margin:0">${html}</body>`;
    document.documentElement.append(f);
    await new Promise((ok) => { f.onload = ok; });
    const got = new Function(`return (${fn})`)()(f.contentDocument);
    f.remove();
    return got;
  }, [CSS, HTML, TOLD, w, vh, read]);
  const onBoard = (x) => x.page.evaluate(`(() => { const f = document.querySelector('.sl-bd-node[data-key="original"] iframe'); return { frame: f.clientHeight, ...(${read})(f.contentDocument) }; })()`);
  // until its frame stays as tall as it is
  const still = async (x) => { let was = 0; for (let i = 0; i < 40; i += 1) { await x.page.waitForTimeout(400); const { frame } = await onBoard(x); if (frame > 1000 && frame === was) return; was = frame; } };

  for (const [who, data, but] of [['the site\'s own styles', site, []], ['a change of the page', change, ['told']]]) {
    await step(`${who}: as tall on the page's board as on a screen, on a desktop and on a phone`, async () => {
      const x = await up('/blocks?sl-variants', { space: PAGES_SPACE, data });
      await x.board();
      await still(x);
      let got = await onBoard(x);
      let bad = off(await screen(x, 1440, 900), got, but);
      must(!bad.length && got.frame < 20000, 'on a desktop', { bad, frame: got.frame });
      await x.page.evaluate(() => { const f = document.querySelector('.sl-bd-node[data-key="original"] iframe'); f.style.width = '390px'; window.__slHold(f.contentDocument, 844); });
      got = await onBoard(x);
      bad = off(await screen(x, 390, 844), got, [...but, 'told']);
      must(!bad.length, 'on a phone, after a desktop', bad);
      await h.shot('23a-board', x.page);
    });
  }

  await step('in the extension\'s hidden frames, grown as tall as the page: its pictures and its measures are of the page as on a screen', async () => {
    const { buildSeeFrame } = await import(new URL('see-build.mjs', EXT_DIR));
    // (the extension's page and the site on one address here: only who it is, SELF, is said another way)
    const src = await buildSeeFrame();
    const frame = src.replace(/const SELF = \(\(\) => \{.*\}\)\(\);/, 'const SELF = location.origin;');
    must(frame !== src, 'the frame\'s side is as this test knows it');
    const x = await up('/demo', { data: async (y) => {
      await site(y);
      await y.ctx.route((u) => u.pathname.startsWith('/__see/'), async (r) => { const f = new URL(r.request().url()).pathname.split('/').pop(); await r.fulfill(f === 'host.html' ? { contentType: 'text/html', body: '<!doctype html><body></body>' } : { contentType: 'text/javascript', body: await readFile(new URL(f, EXT_DIR), 'utf8') }); });
      await y.ctx.addInitScript(`if (window !== window.top && parent.location.pathname.startsWith('/__see/')) { ${frame} }`);
    } });
    const p = await x.ctx.newPage();
    await p.goto(new URL('/__see/host.html', x.page.url()).href);
    await p.evaluate(() => { window.chrome = { runtime: { connect: () => ({ onMessage: { addListener: (f) => { window.t_job = f; } }, postMessage: (m) => { if (m.done) window.t_done = m.done; } }) } }; });
    await p.addScriptTag({ type: 'module', url: '/__see/see-host.js' });
    await p.waitForFunction(() => window.t_job);
    // (each frame's boxes are read as it goes)
    await p.evaluate((fn) => {
      window.t_seen = {};
      const f = new Function(`return (${fn})`)();
      const gone = Element.prototype.remove;
      Element.prototype.remove = function remove() { if (this.localName === 'iframe' && this.contentDocument?.querySelector('.u')) window.t_seen[this.clientWidth] = { frame: this.clientHeight, ...f(this.contentDocument) }; return gone.call(this); };
      window.t_job({ job: { url: new URL('/blocks', location.origin).href, next: true, made: { looks: [], blocks: [] }, drafts: [], original: { pictures: 2, phone: true, sizes: true } } });
    }, read);
    await p.waitForFunction(() => window.t_done, null, { timeout: 60000 });
    const { done, seen } = await p.evaluate(() => ({ done: { why: window.t_done.error || window.t_done.blocked, n: window.t_done.original?.length }, seen: window.t_seen }));
    must(!done.why && done.n > 0 && seen[1440] && seen[390], 'both widths were looked at', { done, seen });
    must(seen[1440].frame > 2000 && seen[1440].frame < 15000, 'the frame grew as tall as the page, and no more', seen[1440].frame);
    for (const [w, vh] of [[1440, 900], [390, 844]]) { const bad = off(await screen(x, w, vh), seen[w]); must(!bad.length, `${w} wide`, bad); }
    await p.close();
  });
};
