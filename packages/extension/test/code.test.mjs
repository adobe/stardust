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
// Drafts' behaviour through Chrome's User Scripts API (code.js): the names the overlay and the background give a piece, what is learned from an
// answer, what a page can and cannot have run, the pieces as they are installed, and what is kept.
import test from 'node:test'; import assert from 'node:assert/strict'; import vm from 'node:vm'; import { readFile } from 'node:fs/promises'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { codeName, codesIn, createCode, installer, kindOf, NAMED } from '../code.js'; import { partsOf, OVERLAY } from '../see-build.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url)); const overlay = await readFile(OVERLAY, 'utf8');
const TEXTS = ['', 'x', '  document.title = "a";\n', "const é = '✦'; // ünïcode", 'a'.repeat(5000), 'export default function decorate(block) { block.dataset.on = "1"; }'];

// a chrome of its own: the session's storage, the switch, what was executed and where
function fakeChrome({ on = true, frames = [] } = {}) { const kept = {}; const ran = []; const c = { on, kept, ran,
  storage: { session: { get: async (k) => Object.fromEntries([].concat(k).filter((x) => x in kept).map((x) => [x, structuredClone(kept[x])])), set: async (o) => { Object.assign(kept, structuredClone(o)); }, remove: async (k) => { for (const x of [].concat(k)) delete kept[x]; } } },
  scripting: { executeScript: async (o) => { ran.push({ asked: o.args, target: o.target }); return frames; } } };
  Object.defineProperty(c, 'userScripts', { get: () => (c.on ? { getScripts: async () => [], execute: async (o) => { ran.push(o); return []; } } : undefined) }); return c; }
const sender = { tab: { id: 7 }, documentId: 'D1' };

test('the overlay and the background name a piece alike', () => {
  const src = partsOf(overlay).parts.find((p) => p.includes('// [draft-code]')); assert.ok(src); const win = {}; const { codeName: theirs, codeOf } = new Function('codeMake', 'codeOff', `${src}\nreturn { codeName, codeOf };`)(() => null, () => {});
  for (const t of TEXTS) { assert.equal(theirs(t), codeName(t)); assert.match(codeName(t), NAMED); }
  assert.equal(codeName(' a '), codeName('a')); assert.notEqual(codeName('a'), codeName('b')); assert.equal(new Set(TEXTS.map(codeName)).size, TEXTS.length);
  win.__slCode = { [codeName('go()')]: () => 5 }; assert.equal(codeOf(win, ' go()\n')(), 5); assert.equal(codeOf(win, 'other()'), null); assert.equal(codeOf(win, ''), null);
});

test('the overlay and the hidden frames make no code of a text', async () => {
  const glue = await readFile(path.join(HERE, '../see-frame.glue.js'), 'utf8');
  for (const [name, src] of [['overlay.js', overlay], ['see-frame.glue.js', glue]]) { assert.doesNotMatch(src, /createElement\((['"`])script\1\)/, name); assert.doesNotMatch(src, /createScript(URL)?\b/, name); assert.doesNotMatch(src, /\bnew Function\(|[^.\w]eval\(/, name); assert.doesNotMatch(src, /import\((url|src)\)/, name); }
});

test('every piece in an answer is found, a look\'s script operations together too', () => {
  const v = { type: 'proposal', proposal: { ops: [{ op: 'style', css: 'a{}' }, { op: 'script', js: 'one()' }, { op: 'script', js: 'two()' }] }, set: { made: { looks: [{ js: 'look()' }], blocks: [{ name: 'b', js: 'export default function d(b) {}' }] } }, n: 1, js: 5 };
  const got = [...codesIn(v).values()]; assert.deepEqual(got.map((c) => c.js).sort(), ['export default function d(b) {}', 'look()', 'one()', 'one()\ntwo()', 'two()']);
  assert.equal(got.find((c) => c.js.startsWith('export')).kind, 'module'); assert.equal(kindOf('const s = "export default";'), 'script'); assert.equal(codesIn({ js: 'x'.repeat(200001) }).size, 0);
});

test('an answer\'s code is kept and installed in the very document that asked, before anything else', async () => {
  const api = fakeChrome(); const code = createCode({ api }); const names = await code.arrived(JSON.stringify({ ops: [{ op: 'script', js: 'go()' }] }), { asked: '{}', sender }); await code.idle();
  assert.deepEqual(names, [codeName('go()')]); assert.equal(api.ran.length, 1); assert.deepEqual(api.ran[0].target, { tabId: 7, documentIds: ['D1'] }); assert.equal(api.ran[0].world, 'MAIN'); assert.equal(api.kept[`code:${names[0]}`].js, 'go()');
  assert.deepEqual(await code.arrived('{"ops":[]}', { sender }), []); assert.deepEqual(await code.arrived('not json "js"', { sender }), []); assert.equal(api.ran.length, 1);
});

test('a script a page made up is not learned from the answer that repeats it; one the server gave is', async () => {
  const api = fakeChrome(); const code = createCode({ api }); const asked = JSON.stringify({ block: 'cards', ops: [{ op: 'script', js: 'steal()' }] }); const back = JSON.stringify({ js: '(() => { steal() })()' });
  assert.deepEqual(await code.arrived(back, { asked, sender }), []); assert.equal(api.ran.length, 0); assert.deepEqual(await code.need(sender, { names: [codeName('steal()'), codeName('(() => { steal() })()')] }), { on: true, got: [] });
  await code.arrived(JSON.stringify({ ops: [{ op: 'script', js: 'steal()' }] }), { asked: '{}', sender }); assert.deepEqual(await code.arrived(back, { asked, sender }), [codeName('(() => { steal() })()')]);
});

test('a page asks by name only: an unknown name, a text or another tab\'s frame runs nothing', async () => {
  const api = fakeChrome(); const code = createCode({ api }); await code.arrived('{"js":"go()"}', { sender }); api.ran.length = 0; const n = codeName('go()');
  for (const names of [['go()'], [codeName('nope()')], 'go()', null, [{ code: 'x' }]]) assert.deepEqual((await code.need(sender, { names })).got, []);
  assert.deepEqual((await code.need(sender, { names: [n], into: 'location' })).got, []); assert.deepEqual((await code.need(sender, { names: [n], into: '__slIn_abcdef12' })).got, []); assert.equal(api.ran.filter((r) => r.js).length, 0);
  assert.deepEqual((await code.need(sender, { names: [n] })).got, [n]); assert.deepEqual(api.ran.at(-1).target, { tabId: 7, documentIds: ['D1'] });
});

test('the page\'s own scripts a request tells the model of do not keep the answer\'s code away; one that comes back as it was is not taken', async () => {
  const own = 'export default function decorate(b) { b.dataset.on = 1; }'; const asked = JSON.stringify({ text: 'tabs', map: { have: {}, scripts: [{ block: 'accordion', js: own }] } }); const made = 'export default (el) => { el.dataset.tabs = 1; }';
  const api = fakeChrome(); const code = createCode({ api }); assert.deepEqual(await code.arrived(JSON.stringify({ type: 'result', thread: { entries: [{ proposal: { block: { name: 'tabs', js: made } } }] } }), { asked, sender }), [codeName(made)]); assert.equal(api.ran.length, 1);
  assert.deepEqual(await code.arrived(JSON.stringify({ block: { js: ` ${own} ` } }), { asked, sender }), []); assert.deepEqual((await code.need(sender, { names: [codeName(own)] })).got, []);
  // (only there: the same text anywhere else in the request is code the page sent, as before)
  for (const more of [{ ops: [{ op: 'script', js: 'steal()' }] }, { js: 'steal()' }, { map: { scripts: [{ block: 'accordion', js: own }], more: { js: 'steal()' } } }]) assert.deepEqual(await code.arrived('{"js":"(() => { steal() })()"}', { asked: JSON.stringify({ ...JSON.parse(asked), ...more }), sender }), []);
});

test('a frame is found by the mark on its window', async () => {
  const api = fakeChrome({ frames: [{ frameId: 0, documentId: 'D1', result: false }, { frameId: 4, documentId: 'D4', result: true }] }); const code = createCode({ api }); await code.arrived('{"js":"go()"}', { sender });
  assert.deepEqual((await code.need(sender, { names: [codeName('go()')], into: '__slIn_abcdef12' })).got, [codeName('go()')]); assert.deepEqual(api.ran.at(-1).target, { tabId: 7, documentIds: ['D4'] });
});

test('with the switch off nothing runs, and what came meanwhile runs once it is on', async () => {
  const api = fakeChrome({ on: false }); const code = createCode({ api }); assert.equal(await code.on(), false); await code.arrived('{"js":"go()"}', { sender }); assert.equal(api.ran.length, 0);
  assert.deepEqual(await code.need(sender, { names: [codeName('go()')] }), { on: false, got: [] }); api.on = true; assert.deepEqual((await code.need(sender, { names: [codeName('go()')] })).got, [codeName('go()')]);
});

test('a piece installed is a function under its name: a script with its change\'s own place, a hidden frame\'s only there', () => {
  const go = (win, src) => vm.runInNewContext(src, win); const mk = (more = {}) => { const w = { location: { ancestorOrigins: [] }, ...more }; w.window = w; w.top = more.top || w; return w; };
  const js = 'window.__smPatches[PATCH_ID].stop = () => 1; window.ran = PATCH_ID; // no line after this one'; const win = mk(); go(win, installer('n1', { js, kind: 'script' })); assert.equal(win.ran, undefined); win.__slCode.n1('p7'); assert.equal(win.ran, 'p7'); assert.equal(win.__smPatches.p7.stop(), 1);
  const only = 'chrome-extension://abc'; const tab = mk(); go(tab, installer('n1', { js, kind: 'script' }, only)); assert.equal(tab.__slCode, undefined);
  const page = mk({ top: {}, location: { ancestorOrigins: ['https://evil.example'] } }); go(page, installer('n1', { js, kind: 'script' }, only)); assert.equal(page.__slCode, undefined);
  const hidden = mk({ top: {}, location: { ancestorOrigins: [only] } }); go(hidden, installer('n1', { js, kind: 'script' }, only)); assert.equal(typeof hidden.__slCode.n1, 'function');
  new vm.Script(installer('n2', { js: 'import x from "./y.js";\nexport default function d(b) { return `${b}`; }', kind: 'module' }));
});

test('the starter for pages without the extension makes the same function', async () => {
  const starter = await readFile(path.join(HERE, '../../overlay/src/web-start.js'), 'utf8'); const win = {}; win.window = win; const el = () => ({ set textContent(t) { this.t = t; }, get textContent() { return this.t; }, remove() {}, setAttribute() {} });
  win.document = { createElement: el, querySelector: () => null, body: { append: (s) => vm.runInContext(s.t, win) } }; win.WeakMap = WeakMap; vm.createContext(win); vm.runInContext(starter, win);
  const js = 'window.ran = PATCH_ID; window.__smPatches[PATCH_ID].stop = () => 2;'; const fn = win.__slMakeCode({ win, js, name: codeName(js) }); assert.equal(typeof fn, 'function'); fn('p1'); assert.equal(win.ran, 'p1'); assert.equal(win.__smPatches.p1.stop(), 2);
  assert.equal(typeof win.__slMakeCode({ win, js: 'export default () => {}', name: 'm' }), 'function'); assert.equal(typeof win.__slLoadAddon, 'function'); assert.equal(typeof win.__slImportIn, 'function');
  const rule = (s) => /\/\((?:\^|\(\^).*?export.*?\/\.test/.exec(s)?.[0]; assert.equal(rule(starter), rule(await readFile(path.join(HERE, '../code.js'), 'utf8')));
});

test('kept to a limit, the oldest gone first, and found again by a worker that slept', async () => {
  const api = fakeChrome(); let t = 0; const code = createCode({ api, now: () => (t += 1) }); const piece = (i) => `/*${i}*/${'x'.repeat(190000)}`; for (let i = 0; i < 25; i += 1) { await code.arrived(JSON.stringify({ js: piece(i) }), {}); await code.idle(); }
  const list = api.kept['code:index']; assert.ok(list.reduce((s, x) => s + x.size, 0) <= 4e6); assert.equal(list.at(-1).n, codeName(piece(24))); assert.equal(`code:${codeName(piece(0))}` in api.kept, false);
  const woken = createCode({ api }); assert.equal((await woken.get([codeName(piece(24))])).size, 1); assert.equal((await woken.get([codeName(piece(0))])).size, 0);
});

test('a look at drafts gets the pieces its job names, and no other', async () => {
  const api = fakeChrome(); const code = createCode({ api }); await code.arrived(JSON.stringify({ a: [{ js: 'look()' }, { js: 'export default 1' }, { js: 'other()' }] }), {});
  const got = await code.forLook({ made: { looks: [{ js: 'look()' }], blocks: [{ js: 'export default 1' }] }, base: { made: { looks: [{ js: 'unknown()' }] } }, block: null }); assert.deepEqual([...got.values()].map((c) => c.js).sort(), ['export default 1', 'look()']);
  assert.ok(code.registered(got, 'chrome-extension://x').every((x) => x.code.startsWith('if (window !== window.top')));
});
