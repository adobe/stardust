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
// What the steps on the work of the hand share (next.d/04c to 04f): a page of theirs (/hand, 04c-undo-line.server.mjs), a request sent and answered, a
// slider moved, words typed in place and a picture dropped as a person does it, the line of undo and the toolbar's words read.
import path from 'node:path';
import { writeFile } from 'node:fs/promises';

export const must = (ok, words, seen) => { if (!ok) throw new Error(`${words}${seen === undefined ? '' : `: ${JSON.stringify(seen).slice(0, 900)}`}`); };
export const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
export const FIELD = '.nx-ask textarea';
export const OPEN = '.nx-card.open';
export const GROUND = '  /* ---------- next: the ground ---------- (docs/NEXT.md) */\n';

export function hand(h, name) {
  const { T } = h;
  let on = null; // the page the step is on: its picture when it fails
  const step = (label, fn) => h.step(label, async () => { try { await fn(); } catch (e) { await on?.page.screenshot({ path: path.join(h.OUT, `${name}-failed-${label.slice(0, 24).replace(/\W+/g, '-')}.png`) }).catch(() => {}); throw e; } });
  // expose: names of the overlay's own that the step asks for (window.t_hand)
  const up = async (where = '/hand', { expose = '', ...how } = {}) => {
    const x = await h.open(how);
    on = x;
    await x.ctx.addInitScript(() => { try { localStorage.setItem('sl:seen', '1'); localStorage.setItem('sl:first', '1'); } catch {} });
    if (expose) {
      const source = await (await fetch(`${h.api}/overlay.js`)).text();
      must(source.split(GROUND).length === 2, 'the first piece\'s line, once');
      await x.ctx.route('**/overlay.js', (r) => r.fulfill({ contentType: 'text/javascript; charset=utf-8', body: source.replace(GROUND, () => `${GROUND}window.t_hand = () => ({ ${expose} });\n`) }));
    }
    x.calls = [];
    x.page.on('request', (r) => { if (r.method() === 'POST') { let body = null; try { body = r.postDataJSON(); } catch {} x.calls.push({ route: new URL(r.url()).pathname.slice(5), body }); } });
    x.n = (route) => x.calls.filter((c) => c.route === route).length;
    x.do = (fn, arg) => x.page.evaluate(`(async (a) => (${fn})(window.t_hand(), a))(${JSON.stringify(arg ?? null)})`);
    x.until = (fn, words, arg) => x.page.waitForFunction(fn, arg, { timeout: T(12) }).catch(async () => must(false, `never: ${words}`, { line: await x.line(), said: await x.said(), css: await x.css('.hero h1', 'font-size') }));
    x.css = (q, p) => x.page.evaluate(([s, k]) => getComputedStyle(document.querySelector(s)).getPropertyValue(k), [q, p]);
    x.text = (q) => x.page.evaluate((s) => document.querySelector(s).innerHTML, q);
    // the parts of the page as they are: their markup and what one sees of them
    x.see = () => x.page.evaluate(() => { const l = [...document.querySelectorAll('main *')].filter((e) => !e.closest('[data-sl-chrome]')); return JSON.stringify([document.querySelector('main').innerHTML.replace(/ data-sl-n="\d+"/g, ''), l.map((e) => { const c = getComputedStyle(e); return ['font-size', 'font-weight', 'color', 'line-height', 'padding', 'background-color', 'border-radius', 'width'].map((p) => c.getPropertyValue(p)).join(); })]); });
    x.line = () => x.page.evaluate(() => window.__slNext.line());
    x.kinds = async () => { const l = await x.line(); return [l.steps.map((s) => s.kind).join(), l.redo.map((s) => s.kind).join()]; };
    x.panel = () => x.page.evaluate(() => window.__slNext.panel());
    x.ask = () => x.page.evaluate(() => window.__slNext.ask());
    // the line on the toolbar, or, where the words do not fit in it, over the page
    x.said = () => x.shadow((root) => { const t = root.querySelector('.toastwrap .toast'); const b = window.__slNext.bar().words; return /^[↶↷]|not kept|Nothing/.test(b) || !t ? b : t.textContent.trim(); });
    x.toasts = () => x.shadow((root) => [...root.querySelectorAll('.toastwrap .toast')].map((e) => e.textContent.trim()));
    x.card = async () => (await x.panel()).cards.find((c) => c.open) || null;
    x.idle = () => x.page.waitForFunction(() => { const S = window.__stardustLive.state; return !Object.keys(S.working).length && !S.threads.some((t) => t._sent) && !S.following?.size; }, null, { timeout: T(40) });
    x.kept = async () => { await x.page.waitForTimeout(800); await x.page.waitForLoadState('networkidle'); };
    x.point = async () => { if (!(await x.$('.nx-bar [data-n=point].on').count())) await x.$('.nx-bar [data-n=point]').click(); };
    x.at = async (q) => { await x.page.locator(q).click(); await x.page.waitForTimeout(350); };
    x.send = async (words) => { await x.$(FIELD).fill(words); await x.page.keyboard.press('Enter'); };
    x.tell = async (words) => { await x.send(words); await x.page.waitForTimeout(80); await x.idle(); await x.page.waitForTimeout(500); };
    x.row = (label) => x.$(`${OPEN} .tnf:has(label:has-text("${label}"))`).first();
    x.slide = async (label, v) => { const f = x.row(label).locator('input.ein'); await f.fill(String(v)); await f.press('Enter'); await x.page.waitForTimeout(60); };
    x.type = async (q, words) => { await x.page.locator(q).dblclick(); await x.until((s) => document.querySelector(s).isContentEditable, 'the words can be typed', q); await x.page.keyboard.press('Meta+a'); await x.page.keyboard.type(words); await x.page.keyboard.press('Enter'); await x.until(([s, w]) => document.querySelector(s).textContent === w && !document.querySelector(s).isContentEditable, 'the words are typed', [q, words]); await x.page.waitForTimeout(250); };
    // a press at a place, dragged and let go; a handle of the part, by its property
    x.pull = async (at, dx, dy) => { await x.page.mouse.move(at.x, at.y); await x.page.mouse.down(); await x.page.mouse.move(at.x + dx, at.y + dy, { steps: 6 }); await x.page.mouse.up(); await x.page.waitForTimeout(80); };
    x.grip = async (prop) => { await x.page.mouse.move(700, 420); await x.page.waitForTimeout(120); return x.page.evaluate((p) => window.__slHandles().find((g) => g.tk.endsWith(`|${p}`)) || null, prop); };
    x.grab = async (prop, dx, dy) => { const g = await x.grip(prop); must(g, `a handle for ${prop}`, await x.page.evaluate(() => window.__slHandles().map((k) => k.tk))); await x.pull(g, dx, dy); };
    // a file dragged from the desktop, as the browser says it
    x.drag = async (at, file) => {
      const cdp = await x.ctx.newCDPSession(x.page);
      const data = { items: [], files: [file], dragOperationsMask: 1 };
      for (const type of ['dragEnter', 'dragOver', 'drop']) await cdp.send('Input.dispatchDragEvent', { type, x: at.x, y: at.y, data });
    };
    x.drop = async (q, file) => { const b = await x.page.locator(q).boundingBox(); await x.drag({ x: b.x + b.width / 2, y: b.y + b.height / 2 }, file); };
    x.undo = () => x.page.keyboard.press('Meta+z');
    x.redo = () => x.page.keyboard.press('Meta+Shift+z');
    x.again = async () => { await x.visit(where); await x.page.waitForTimeout(250); };
    x.shot = async (what) => { await x.page.waitForTimeout(250); await h.shot(what, x.page); };
    await x.visit(where);
    await x.point();
    return x;
  };
  return { up, step };
}

// a small picture as a file, one of its own by its colour
const PNG = { red: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==', blue: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPj/HwADBwIAMCbHYQAAAABJRU5ErkJggg==' };
export async function picture(h, colour) { const f = path.join(h.OUT, `${colour}.png`); await writeFile(f, Buffer.from(PNG[colour], 'base64')); return f; }
