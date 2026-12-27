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
// "The new interface" (docs/NEXT.md): what the background tells the overlay of it, and which builds have its switch.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process'; import { promisify } from 'node:util';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises'; import os from 'node:os'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { uiFor } from '../ui.js';

const HERE = path.dirname(fileURLToPath(import.meta.url)); const run = promisify(execFile);

describe('what the overlay is told', () => {
  test('a build without the switch says off, whatever is stored', () => { for (const built of [{}, null, { api: 'https://x.example' }]) for (const stored of [undefined, '', 'next']) assert.equal(uiFor(built, stored), 'off'); });
  test("with the switch: the person's choice, or nothing", () => { assert.equal(uiFor({ ui: 'switch' }, 'next'), 'next'); assert.equal(uiFor({ ui: 'switch' }, undefined), ''); assert.equal(uiFor({ ui: 'switch' }, 'other'), ''); });
  test("a test build's default is the new interface", () => { assert.equal(uiFor({ ui: 'next' }, undefined), 'next'); });
});

describe('the build', () => {
  let tmp; before(async () => { tmp = await mkdtemp(path.join(os.tmpdir(), 'sl-ext-ui-')); }); after(() => rm(tmp, { recursive: true, force: true }));
  const build = async (name, ...args) => { const out = path.join(tmp, name); await run(process.execPath, [path.join(HERE, '../build.mjs'), '--out', out, ...args]); return { files: await readdir(out), cfg: JSON.parse(await readFile(path.join(out, 'config.json'), 'utf8').catch(() => '{}')) }; };
  test('without --ui there is no switch in it', async () => { assert.ok(!('ui' in (await build('plain')).cfg)); assert.deepEqual((await build('api', '--api', 'https://x.example')).cfg, { api: 'https://x.example' }); });
  test('--ui switch and --ui next are written, and the module goes along', async () => { const a = await build('switch', '--ui', 'switch'); assert.deepEqual(a.cfg, { ui: 'switch' }); assert.ok(a.files.includes('ui.js')); assert.deepEqual((await build('next', '--ui', 'next')).cfg, { ui: 'next' }); });
  test('any other word is refused', async () => { for (const args of [['--ui', 'on'], ['--ui']]) await assert.rejects(build('bad', ...args), /--ui is switch or next/); });
  test("the options page's row is hidden until the build says it has the switch", async () => { const html = await readFile(path.join(HERE, '../options.html'), 'utf8'); assert.match(html, /<label id="uiRow" style="display:none;[^>]*><input id="ui" type="checkbox"/); });
});
