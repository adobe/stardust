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
// see-frame.js (see-build.mjs): the page's side of a look, made from the overlay's own drawing and measuring code (its see-frame parts) and
// see-frame.glue.js. One source, so a hidden frame judges a draft as the board does: the parts must stand without the rest of the overlay.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';
import { partsOf, seeFrameSource, buildSeeFrame, OVERLAY, GLUE } from '../see-build.mjs';

const overlay = await readFile(OVERLAY, 'utf8'); const glue = await readFile(GLUE, 'utf8');
const DECL = /(?:^\s*|;\s*)(?:const|let|var|(?:async\s+)?function\*?|class)\s+([A-Za-z_$][\w$]*)/g;
// the names the overlay declares at its own level, outside the parts (the first of each line, and the next ones where the line is plain)
function topNames(rest) { const top = new Set(); for (const line of rest.split('\n')) { if (!/^ {2}(?:const|let|var|async function|function|class)\b/.test(line)) continue; let depth = 0; let last = 0; let murky = false;
  for (const m of line.matchAll(DECL)) { const between = line.slice(last, m.index); if (/['"`]|\/[^/ ]/.test(between.replace(/'[^'\\]*'|"[^"\\]*"/g, ''))) murky = true;
    for (const ch of between) { if ('({['.includes(ch)) depth += 1; else if (')}]'.includes(ch)) depth -= 1; } last = m.index; if (m.index === line.search(/\S/) || (depth === 0 && !murky)) top.add(m[1]); } } return top; }
// what the parts call, and the state they name (ALL CAPITALS), that the rest of the overlay declares and neither they nor the glue do
function leaks(source, glueSource) { const { parts, rest } = partsOf(source); const top = topNames(rest); const body = parts.join('\n');
  const own = new Set([...body.matchAll(/(?:const|let|var|(?:async\s+)?function\*?|class)\s+([A-Za-z_$][\w$]*)/g)].map((m) => m[1]));
  const mine = new Set([...glueSource.matchAll(/^(?:const|let|var|(?:async\s+)?function\*?|class)\s+([A-Za-z_$][\w$]*)/gm)].map((m) => m[1]));
  const code = body.replace(/^\s*\/\/.*$/gm, '').replace(/\s\/\/ .*$/gm, '');
  const used = new Set([...[...code.matchAll(/(?<![.\w$])([A-Za-z_$][\w$]*)\s*\(/g)].map((m) => m[1]), ...[...code.matchAll(/(?<![.\w$'"`-])([A-Z][A-Z0-9_]+)\b(?!['"`-])/g)].map((m) => m[1])]);
  return [...used].filter((n) => top.has(n) && !own.has(n) && !mine.has(n)); }

describe('see-frame.js, built from the overlay and the glue', () => {
  test('the overlay marks its shared parts in pairs, and they hold what the page\'s side asks of them', () => { const { parts } = partsOf(overlay); assert.ok(parts.length >= 8); const body = parts.join('\n');
    for (const name of ['pvReady', 'pvDrawDoc', 'pvDressDoc', 'pvMadeBlocks', 'pvPolicy', 'pvMadeFor', 'pvPieces', 'pvPieceFindings', 'pvGateFound', 'pvGateOrig', 'pvGateLoads', 'pvGateOne', 'pvPicturesSettled', 'pvUnstyled', 'pvRestyle', 'pvUnstyledWhy', 'pvKeepRequests', 'measureArea', 'pvTight', 'pvPress', 'cvMadeModule', 'pause', 'BLOCK_RE'])
      assert.match(body, new RegExp(`(?:function|const)\\s+${name}\\b`), `${name} is in a part`);
    assert.throws(() => partsOf('  // <see-frame>\n  const a = 1;\n'), /without its pair|no <see-frame>/); assert.throws(() => partsOf('const a = 1;\n'), /no <see-frame>/); });
  test('the built script is one script that compiles, the parts where the glue says', async () => { const src = await buildSeeFrame(); assert.doesNotThrow(() => new vm.Script(src, { filename: 'see-frame.js' }));
    assert.ok(src.indexOf('const HIDDEN') < src.indexOf('function pvGateFound') && src.indexOf('function pvGateFound') < src.indexOf('const API = {'), 'asleep first, then the parts, then the steps');
    assert.match(src, /^\/\*\n \* Copyright/); assert.throws(() => seeFrameSource(overlay, 'const a = 1;\n'), /names no place/); });
  test('the parts call nothing of the overlay outside themselves, and name none of its state but what the glue gives them', () => {
    assert.deepEqual(leaks(overlay, glue), []);
    // (the check itself: a part that calls the overlay's own toast, or reads the board's state, is caught)
    const leaky = overlay.replace('  // <see-frame>\n', '  // <see-frame>\n  const seeLeak = () => { toast(\'x\'); return CV.on; };\n');
    assert.deepEqual(leaks(leaky, glue).sort(), ['CV', 'toast']); });
  test('asleep everywhere but the extension\'s own frame: no hello to a page, no steps for a tab', async () => { const src = await buildSeeFrame(); const posted = []; const listened = [];
    const run = (over) => { const win = { top: null, parent: { postMessage: (m, to) => posted.push([m, to]) }, addEventListener: (t) => listened.push(t), location: { ancestorOrigins: [] }, performance, setTimeout, clearTimeout, ...over }; win.window = win; if (!win.top) win.top = win;
      vm.runInNewContext(src, win, { filename: 'chrome-extension://abcdefghijklmnopabcdefghijklmnop/see-frame.js' }); return win; };
    const tab = run({}); assert.equal(tab.__slSee, undefined); assert.equal(typeof tab.requestAnimationFrame, 'undefined');
    // a frame of a web page (its parent the site, or another extension's page): asleep, the page's own timing left alone
    const top = {}; const inPage = run({ top, location: { ancestorOrigins: ['https://www.example.com'] } }); assert.equal(inPage.requestAnimationFrame, undefined);
    const other = run({ top, location: { ancestorOrigins: ['chrome-extension://ponmlkjihgfedcbaponmlkjihgfedcba'] } }); assert.equal(other.requestAnimationFrame, undefined);
    assert.deepEqual(posted, []); assert.deepEqual(listened, []); });
  test('awake in a frame whose only ancestor is this extension\'s own page: it says hello there, and answers that page alone', async () => { const src = await buildSeeFrame(); const posted = []; const handlers = []; const SELF = 'chrome-extension://abcdefghijklmnopabcdefghijklmnop';
    const win = { top: {}, addEventListener: (t, f) => handlers.push([t, f]), location: { ancestorOrigins: [SELF] }, performance, setTimeout, clearTimeout }; win.parent = { postMessage: (m, to) => posted.push([m, to]) }; win.window = win;
    vm.runInNewContext(src, win, { filename: `${SELF}/see-frame.js` });
    assert.equal(JSON.stringify(posted), JSON.stringify([[{ see: 'hello' }, SELF]])); assert.equal(typeof win.requestAnimationFrame, 'function'); assert.equal(handlers.length, 1); const [, onMessage] = handlers[0];
    // a message from the page itself, or from another address, is not a step
    onMessage({ source: win, origin: SELF, data: { see: 'call', id: 'a', fn: 'state' } }); onMessage({ source: win.parent, origin: 'https://www.example.com', data: { see: 'call', id: 'b', fn: 'state' } });
    // its own parent asks for a step that does not exist: answered with an error, to that page only
    onMessage({ source: win.parent, origin: SELF, data: { see: 'call', id: 'c', fn: 'constructor' } }); await new Promise((ok) => setTimeout(ok, 20));
    assert.equal(JSON.stringify(posted.slice(1)), JSON.stringify([[{ see: 'done', id: 'c', error: 'No such step.' }, SELF]]));
    // on the overlay's own page, when the background has said so: one thing, a picture of an element; the page's timing left alone
    const here = { addEventListener: () => assert.fail('listens'), location: { ancestorOrigins: [] }, performance, setTimeout, clearTimeout, __slSeeHere: true }; here.window = here; here.top = here; here.parent = here;
    vm.runInNewContext(src, here, { filename: `${SELF}/see-frame.js` }); assert.equal(typeof here.__slSeePicture, 'function'); assert.equal(here.requestAnimationFrame, undefined); assert.equal(here.__slSee, undefined);
    // a frame inside the page's frame (the site's own embed): its timing made to run, but it is asked nothing
    const inner = { top: {}, addEventListener: () => assert.fail('listens'), location: { ancestorOrigins: ['https://www.example.com', SELF] }, performance, setTimeout, clearTimeout, parent: { postMessage: () => assert.fail('says hello') } }; inner.window = inner;
    vm.runInNewContext(src, inner, { filename: `${SELF}/see-frame.js` }); assert.equal(typeof inner.requestAnimationFrame, 'function'); });
});

describe('the manifest', () => {
  test('Chrome\'s screenshot command is a permission the extension only may ask for, never one it has from the start', async () => {
    const m = JSON.parse(await readFile(new URL('../manifest.json', import.meta.url), 'utf8')); assert.ok(m.optional_permissions.includes('debugger')); assert.ok(!m.permissions.includes('debugger'));
    for (const p of ['offscreen', 'scripting', 'declarativeNetRequest']) assert.ok(m.permissions.includes(p)); });
});
