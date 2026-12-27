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
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { OVERLAY } from '../see-build.mjs';
import { withoutTestHooks, TEST_HOOKS } from '../ship.mjs';

const BUILD = fileURLToPath(new URL('../build.mjs', import.meta.url));
const built = async (...args) => { const dir = await mkdtemp(path.join(os.tmpdir(), 'sl-ship-')); try { const r = spawnSync(process.execPath, [BUILD, '--api', 'http://127.0.0.1:4999', '--out', path.join(dir, 'ext'), ...args], { encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr); return await readFile(path.join(dir, 'ext', 'overlay.js'), 'utf8'); } finally { await rm(dir, { recursive: true, force: true }); } };

test('each is left out once, the script still reads, and what the overlay takes off by itself is all of these', async () => { const source = await readFile(OVERLAY, 'utf8'); const out = withoutTestHooks(source);
  assert.doesNotThrow(() => new vm.Script(out)); for (const n of TEST_HOOKS) { assert.ok(source.includes(`window.${n} = `), n); assert.ok(!out.includes(`window.${n} = `), n); }
  const off = /off\(window, \[([^\]]+)\]\)/.exec(source)[1].match(/__sl\w+/g); assert.deepEqual(off.filter((n) => !TEST_HOOKS.includes(n)), [], 'taken off after the load, but put there in a build');
  assert.throws(() => withoutTestHooks(source.replace('window.__slPvSave = ', 'window.__slPvSave  = ')), /__slPvSave.*0 times/); });
test('a build with the new interface has none; a test build keeps them; a build without the switch is as it was', async () => { const source = await readFile(OVERLAY, 'utf8');
  assert.equal(await built('--ui', 'next'), withoutTestHooks(source)); assert.equal(await built('--ui', 'next', '--test-hosts'), source); assert.equal(await built(), source); });
