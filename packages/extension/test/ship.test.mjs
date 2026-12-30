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
// A build people get puts nothing on the window that a script of the page could save, change the draft or start a run with (ship.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { spawnSync } from 'node:child_process';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { OVERLAY } from '../see-build.mjs';
import { withoutTestHooks, storeLeftovers, carried, TEST_HOOKS } from '../ship.mjs';

const BUILD = fileURLToPath(new URL('../build.mjs', import.meta.url));
const built = async (...args) => { const dir = await mkdtemp(path.join(os.tmpdir(), 'sl-ship-')); try { const r = spawnSync(process.execPath, [BUILD, '--api', 'http://127.0.0.1:4999', '--out', path.join(dir, 'ext'), ...args], { encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr); return await readFile(path.join(dir, 'ext', 'overlay.js'), 'utf8'); } finally { await rm(dir, { recursive: true, force: true }); } };

test('each is left out once, the script still reads, and what the overlay takes off by itself is all of these', async () => { const source = await readFile(OVERLAY, 'utf8'); const out = withoutTestHooks(source);
  assert.doesNotThrow(() => new vm.Script(out)); for (const n of TEST_HOOKS) { assert.ok(source.includes(`window.${n} = `), n); assert.ok(!out.includes(`window.${n} = `), n); }
  const off = /off\(window, \[([^\]]+)\]\)/.exec(source)[1].match(/__sl\w+/g); assert.deepEqual(off.filter((n) => !TEST_HOOKS.includes(n)), [], 'taken off after the load, but put there in a build');
  assert.throws(() => withoutTestHooks(source.replace('window.__slPvSave = ', 'window.__slPvSave  = ')), /__slPvSave.*0 times/); });
test('a build without the tests\' sites has none of the tests\' functions on the window, with the switch or without it; a tests\' build has them', async () => { const whole = await readFile(OVERLAY, 'utf8'); const source = carried(whole); const cut = carried(withoutTestHooks(whole));
  assert.equal(await built(), cut, 'no flag: what people get'); assert.equal(await built('--ui', 'switch'), cut); assert.equal(await built('--ui', 'next'), cut);
  for (const flags of [['--test-hosts'], ['--test-hosts', 'edge'], ['--ui', 'next', '--test-hosts'], ['--ui', 'switch', '--test-hosts', 'edge']]) assert.equal(await built(...flags), source, flags.join(' ')); });

// The overlay as an extension carries it (ship.mjs carried): the same file with one line changed. It starts nothing by itself: it asks its
// bridge with a message of the window to itself and starts with the values the answer brings. The source, as a site loads it, starts by itself.
// (the file run in a window made for the test: `said` its messages to itself, `answer(m)` a message of that window to itself, `from(m)` one
// from another window, `started()` whether the overlay began its start: it reads what the page's storage keeps for it, first thing)
const windowWith = (code, { api = '' } = {}) => { const heard = new Set(); const said = []; let reads = 0;
  const window = { addEventListener: (type, fn) => { if (type === 'message') heard.add(fn); }, removeEventListener: (type, fn) => { heard.delete(fn); }, postMessage: (m) => { said.push(m); }, ...(api ? { __SL_API: api } : {}) };
  const document = { currentScript: null, documentElement: { hasAttribute: () => false } };
  let error = null; try { vm.runInNewContext(code, { window, document, location: { origin: 'https://www.example.com', port: '', hash: '', search: '', pathname: '/', href: 'https://www.example.com/' }, localStorage: { getItem: () => { reads += 1; throw new Error('the overlay started'); } }, navigator: {}, setTimeout: () => 0, clearTimeout: () => {}, Math, Object, console }); } catch (e) { error = e; }
  const tell = (source) => (data) => { let err = null; for (const fn of [...heard]) { try { fn({ source, data }); } catch (e) { err = e; } } return err; };
  return { window, said, error, waiting: () => heard.size, answer: tell(window), from: tell({}), started: () => reads > 0 }; };
test('the overlay an extension carries starts nothing by itself: it asks its bridge, and starts with the values the answer brings', async () => { const source = await readFile(OVERLAY, 'utf8'); const built = carried(source);
  assert.doesNotThrow(() => new vm.Script(built)); assert.notEqual(built, source); assert.equal(built.length, source.length - 1);
  assert.throws(() => carried(built), /CARRIED = false.*0 times/); assert.throws(() => carried(`${source}\n  const CARRIED = false;\n`), /2 times/);
  const x = windowWith(built); assert.equal(x.error, null); assert.equal(x.started(), false); assert.equal(x.waiting(), 1);
  assert.equal(x.said.length, 1); assert.equal(x.said[0].__sl, 'start?'); const { ask } = x.said[0]; assert.equal(typeof ask, 'string');
  // (only this window's own message that names the question is the answer; values are the names the overlay reads, nothing else)
  x.from({ __sl: 'start', ask, values: { __SL_API: 'https://api.example', __SL_BRIDGE: true } }); x.answer({ __sl: 'start', ask: `${ask}x`, values: { __SL_API: 'https://api.example', __SL_BRIDGE: true } }); x.answer({ __sl: 'res', ask });
  assert.equal(x.started(), false); assert.equal(x.window.__SL_API, undefined); assert.equal(x.waiting(), 1);
  x.answer({ __sl: 'start', ask, values: { __SL_API: 'https://api.example', __SL_BRIDGE: true, __SL_MODE: 'extension', other: 1 } });
  assert.equal(x.started(), true); assert.equal(x.window.__SL_API, 'https://api.example'); assert.equal(x.window.__SL_BRIDGE, true); assert.equal(x.window.other, undefined); assert.equal(x.waiting(), 0); });
test('with the values of an extension on the window but no word of its bridge, the overlay an extension carries does not start; without a server it never does', async () => { const built = carried(await readFile(OVERLAY, 'utf8'));
  const x = windowWith(built, { api: 'https://api.example' }); assert.equal(x.error, null); assert.equal(x.started(), false);
  const y = windowWith(built); y.answer({ __sl: 'start', ask: y.said[0].ask, values: { __SL_BRIDGE: true } }); assert.equal(y.started(), false);
  assert.equal(y.window.Stardust.mount({ transport: 'fetch' }), null); assert.equal(y.window.Stardust.mount({}), null); assert.equal(y.started(), false); });
test('the overlay as a site loads it starts by itself, as before', async () => { const source = await readFile(OVERLAY, 'utf8');
  const x = windowWith(source, { api: 'https://api.example' }); assert.equal(x.started(), true); assert.equal(x.said.length, 0); assert.match(String(x.error?.message), /the overlay started/); });

// A build for the store (build.mjs --store): the same cut, and it does not finish with what the store's package must not hold.
// (a build's run: its exit, what it said, and whether its folder is there afterwards; `add` makes an add-on folder of the given files)
const stored = async (args, add = null) => { const dir = await mkdtemp(path.join(os.tmpdir(), 'sl-store-')); const out = path.join(dir, 'ext');
  try { if (add) { await mkdir(path.join(dir, 'add')); for (const [f, text] of Object.entries(add)) await writeFile(path.join(dir, 'add', f), text); }
    const r = spawnSync(process.execPath, [BUILD, '--out', out, '--store', ...(add ? ['--add', path.join(dir, 'add')] : []), ...args], { encoding: 'utf8' });
    return { status: r.status, said: r.stderr, overlay: await readFile(path.join(out, 'overlay.js'), 'utf8').catch(() => null) }; } finally { await rm(dir, { recursive: true, force: true }); } };
test('a build for the store holds no code made of a text and no script element made for a page; the sandbox\'s own files aside', async () => {
  for (const [file, text] of [['more.js', "const s = document.createElement('script'); s.textContent = js;"], ['more.js', 'const f = new Function(js);'], ['more.mjs', 'eval(js)'], ['shared/x.mjs', 'const e = document.createElement( "script" )']]) assert.equal(storeLeftovers([{ file, text }]).length, 1, text);
  for (const [file, text] of [['sandbox.js', 'eval(js)'], ['more.js', 'const r = medieval(js); scope.evaluate(1); new Functions()'], ['a.html', '<script src="a.js"></script>']]) assert.deepEqual(storeLeftovers([{ file, text }]), [], text); });
test('a build for the store has none of the tests\' functions, with or without the switch, and takes no test flag', async () => { const source = await readFile(OVERLAY, 'utf8');
  const plain = await stored(['--api', 'https://stardust.example']); assert.equal(plain.status, 0, plain.said); assert.equal(plain.overlay, carried(withoutTestHooks(source)));
  for (const flags of [['--test-hosts'], ['--test-hosts', 'edge'], ['--test-sources', 'http://127.0.0.1:4999']]) { const r = await stored(flags); assert.notEqual(r.status, 0, flags.join(' ')); assert.match(r.said, /--store.*takes no --test-sources and no --test-hosts/); assert.equal(r.overlay, null); } });
test('a build for the store does not finish, and leaves no folder, when a file of it names the address of a script it must not load', async () => {
  const figma = await stored(['--add', fileURLToPath(new URL('../../figma/addon', import.meta.url))]); assert.notEqual(figma.status, 0); assert.match(figma.said, /figma\.js: the address of Figma's capture script/); assert.equal(figma.overlay, null);
  const sdk = await stored([], { 'editor.js': "const s = document.createElement('script'); s.src = 'https://cc-embed.adobe.com/sdk/v4/CCEverywhere.js';\n" });
  assert.notEqual(sdk.status, 0); assert.match(sdk.said, /editor\.js: the address of Adobe Express's SDK/); assert.equal(sdk.overlay, null);
  const fine = await stored([], { 'editor.js': "const s = 'a file of the package';\n" }); assert.equal(fine.status, 0, fine.said); });
test('what a build for the store must not hold: the two addresses, a test\'s function on the window, a test build\'s sources and hosts', () => {
  assert.deepEqual(storeLeftovers([{ file: 'a.js', text: 'ok' }, { file: 'config.json', text: '{"api":"https://stardust.example"}' }, { file: 'manifest.json', text: '{"host_permissions":["https://stardust.example/*"]}' }]), []);
  assert.deepEqual(storeLeftovers([{ file: 'overlay.js', text: 'window.__slPvSave = () => {};' }]), ["overlay.js: the tests' __slPvSave on the window"]);
  // (an address is found in any letter case, and with or without what stands before it)
  assert.deepEqual(storeLeftovers([{ file: 'a.js', text: "s.src = '//CC-Embed.Adobe.com/sdk/v4/CCEverywhere.js'" }, { file: 'b.js', text: 'API + "/api/Figma/Capture.js"' }]), ["a.js: the address of Adobe Express's SDK", "b.js: the address of Figma's capture script"]);
  assert.deepEqual(storeLeftovers([{ file: 'config.json', text: '{"skillsFrom":"http://127.0.0.1:1","optelEndpoint":"http://127.0.0.1:1","testHosts":"all"}' }]).length, 3);
  assert.deepEqual(storeLeftovers([{ file: 'manifest.json', text: '{"host_permissions":["<all_urls>"]}' }]), ['manifest.json: every site held from the start, as a test build has']); });
