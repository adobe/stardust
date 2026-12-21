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
// The switch "The new interface" in the extension (docs/NEXT.md): what the background tells the overlay (ui.js), what the build writes
// for it (build.mjs --ui), and the options page's row, hidden until a build made with the switch shows it.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process'; import { promisify } from 'node:util';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises'; import os from 'node:os'; import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { uiFor } from '../ui.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const BUILD = path.resolve(HERE, '../build.mjs');
const build = (...args) => promisify(execFile)(process.execPath, [BUILD, ...args]);
const config = async (out) => JSON.parse(await readFile(path.join(out, 'config.json'), 'utf8').catch(() => 'null'));

describe('what the background tells the overlay (uiFor)', () => {
  test('a build made without the switch says off, whatever is stored', () => {
    for (const built of [{}, { api: 'https://stardust.example' }, { ui: '' }, { ui: 'on' }, null, undefined]) for (const stored of ['next', '', undefined, 'now']) assert.equal(uiFor(built, stored), 'off', JSON.stringify([built, stored])); });
  test('a build with the switch gives what is stored, or nothing', () => {
    assert.equal(uiFor({ ui: 'switch' }, 'next'), 'next'); assert.equal(uiFor({ ui: 'switch' }, ''), ''); assert.equal(uiFor({ ui: 'switch' }, undefined), ''); assert.equal(uiFor({ ui: 'switch' }, 'off'), ''); });
  test('a build whose default is the new interface gives it when nothing is stored', () => {
    assert.equal(uiFor({ ui: 'next' }, undefined), 'next'); assert.equal(uiFor({ ui: 'next' }, ''), 'next'); assert.equal(uiFor({ ui: 'next' }, 'next'), 'next'); });
});

describe('the build (--ui)', () => {
  let tmp;
  before(async () => { tmp = await mkdtemp(path.join(os.tmpdir(), 'sl-ext-ui-')); });
  after(() => rm(tmp, { recursive: true, force: true }));
  test('without the flag config.json holds no ui: the build people get has no switch', async () => {
    const plain = path.join(tmp, 'plain'); await build('--out', plain); assert.equal(await config(plain), null, 'no flag at all: no config.json');
    const served = path.join(tmp, 'served'); await build('--api', 'https://stardust.example', '--out', served); assert.deepEqual(await config(served), { api: 'https://stardust.example' }); });
  test('--ui switch: config.json says so, and ui.js is among the files', async () => {
    const out = path.join(tmp, 'switch'); await build('--ui', 'switch', '--out', out); assert.deepEqual(await config(out), { ui: 'switch' }); assert.ok((await readdir(out)).includes('ui.js'));
    const both = path.join(tmp, 'both'); await build('--api', 'https://stardust.example', '--ui', 'switch', '--out', both); assert.deepEqual(await config(both), { api: 'https://stardust.example', ui: 'switch' }); });
  test('--ui next: the new interface is the build\'s default', async () => {
    const out = path.join(tmp, 'next'); await build('--ui', 'next', '--out', out); assert.deepEqual(await config(out), { ui: 'next' }); });
  test('--ui with any other word, or none, throws and builds nothing', async () => {
    for (const word of ['on', 'off', 'now', 'true', '']) { const out = path.join(tmp, `bad-${word || 'none'}`);
      await assert.rejects(build('--out', out, '--ui', word), /--ui is switch or next/, word); await assert.rejects(readdir(out), `nothing built for ${JSON.stringify(word)}`); }
    await assert.rejects(build('--out', path.join(tmp, 'bad-last'), '--ui'), /--ui is switch or next/); });
});

describe('the options page and the background, read as text', () => {
  test('the row of the tick box id="ui" is hidden by default, and shown only when the built config has ui', async () => {
    const html = await readFile(path.join(HERE, '../options.html'), 'utf8');
    const row = /<label id="uiRow" style="([^"]*)">\s*<input id="ui" type="checkbox"[^>]*>(.*?)<\/label>/s.exec(html); assert.ok(row, 'the row and its tick box');
    assert.match(row[1], /(^|;)display:none(;|$)/); assert.match(row[2], /The new interface/); assert.equal((html.match(/id="ui"/g) || []).length, 1);
    const js = await readFile(path.join(HERE, '../options.js'), 'utf8');
    assert.match(js, /if \(cfg\.ui\) \{ \$\('uiRow'\)\.style\.display = 'flex'; \$\('ui'\)\.checked = ui === 'next'; \}/);
    assert.equal((js.match(/\$\('uiRow'\)\.style\.display/g) || []).length, 1, 'nothing else shows it');
    assert.match(js, /\$\('ui'\)\.onchange = async \(\) => \{ if \(\$\('ui'\)\.checked\) await chrome\.storage\.sync\.set\(\{ ui: 'next' \}\); else await chrome\.storage\.sync\.remove\('ui'\); \};/); });
  test('the background passes uiFor(the built config, what is stored) to the page as window.__SL_UI', async () => {
    const js = await readFile(path.join(HERE, '../background.js'), 'utf8');
    assert.match(js, /import \{ uiFor \} from '\.\/ui\.js';/); assert.match(js, /chrome\.storage\.sync\.get\(\['code', 'model', 'effort', 'ui'\]\)/);
    assert.match(js, /window\.__SL_UI = ui; \}, args: \[[^\]]*, uiFor\(await built, ui\)\] \}\);/); });
});
