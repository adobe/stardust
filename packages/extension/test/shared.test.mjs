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
// The server's plain-JavaScript modules in the built extension: the same files, byte for byte, every one the entry needs and nothing else,
// loaded and answering as the server's do; the background imports them; an import the extension could not load is refused at build time.
// (That Chrome loads them in the extension's service worker: test/smoke/run.mjs, its last step.)
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process'; import { promisify } from 'node:util';
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises'; import os from 'node:os'; import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { SERVER_SRC, SHARED_DIR, SHARED_ENTRY, sharedFiles, importsOf } from '../shared-files.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const BUILD = path.resolve(HERE, '../build.mjs');
const walk = async (dir, at = '') => (await Promise.all((await readdir(dir, { withFileTypes: true })).map((e) => (e.isDirectory() ? walk(path.join(dir, e.name), `${at}${e.name}/`) : [`${at}${e.name}`])))).flat();

describe('the shared modules in the built extension', () => {
  let out; let tmp; let files;
  before(async () => { tmp = await mkdtemp(path.join(os.tmpdir(), 'sl-ext-shared-')); out = path.join(tmp, 'ext');
    await promisify(execFile)(process.execPath, [BUILD, '--out', out]); files = await sharedFiles(); });
  after(() => rm(tmp, { recursive: true, force: true }));

  test('the entry and what it imports: the checks, the composition, the design pack, the Optel client, findings, skills, friction, the GitHub read, the site\'s writes', () => {
    assert.equal(files[0], SHARED_ENTRY);
    for (const f of ['checks.mjs', 'scope.mjs', 'block.mjs', 'newpage.mjs', 'variant.mjs', 'usage.mjs', 'design-pack.mjs', 'eds-url.mjs', 'vendor/optel-client.js',
      'findings.mjs', 'skills.mjs', 'friction.mjs', 'signals.mjs', 'design-github.mjs', 'site-write.mjs', 'change-checks.mjs']) assert.ok(files.includes(f), f);
    // server-only modules stay out: the design sources (GitHub, a folder on disk, the store), the model, the handlers
    for (const f of ['design.mjs', 'handlers.mjs', 'llm.mjs', 'optel.mjs']) assert.ok(!files.includes(f), f); });

  test('every one copied byte for byte from packages/server/src, and nothing else in shared/', async () => {
    assert.deepEqual((await walk(path.join(out, SHARED_DIR))).sort(), [...files].sort());
    for (const f of files) assert.ok((await readFile(path.join(out, SHARED_DIR, f))).equals(await readFile(path.join(SERVER_SRC, f))), `${f} differs from the server's`); });

  test('loaded from the build, they export what the server\'s export and answer the same', async () => {
    const built = await import(pathToFileURL(path.join(out, SHARED_DIR, SHARED_ENTRY)).href); const own = await import(pathToFileURL(path.join(SERVER_SRC, SHARED_ENTRY)).href);
    assert.deepEqual(Object.keys(built).sort(), Object.keys(own).sort());
    for (const k of Object.keys(own)) assert.deepEqual(Object.keys(built[k]).sort(), Object.keys(own[k]).sort(), k);
    const page = '<div><div class="hero"><div><div><h1>Hi</h1></div></div></div></div><div><div class="cards"><div><div>a</div></div></div></div>';
    for (const m of [built, own]) assert.equal(m.newpage.topDivs(page).length, 2);
    assert.deepEqual(built.usage.usageOf([page]), own.usage.usageOf([page]));
    assert.deepEqual(built.checks.scriptFindings('eval("x")'), own.checks.scriptFindings('eval("x")'));
    assert.equal(built.scope.scopeCss('h1 { color: red; }', 'hero'), own.scope.scopeCss('h1 { color: red; }', 'hero'));
    const pack = (m) => m.designPack.parsePack(new Map([['DESIGN.md', '# D\n\n## Shapes\nCards 8px.\n'], ['tokens/tokens.json', '{"color":{"ink":{"$value":"#000"}}}']]), 'abc');
    assert.deepEqual(pack(built), pack(own)); });

  test('the background imports them', async () => {
    const bg = await readFile(path.join(out, 'background.js'), 'utf8'); assert.ok(importsOf(bg).includes(`./${SHARED_DIR}/${SHARED_ENTRY}`)); });

  test('an import the extension cannot load (a package, node:…, outside the server\'s src) is refused', async () => {
    const root = path.join(tmp, 'src'); await mkdir(root, { recursive: true });
    for (const bad of ["import { readFile } from 'node:fs/promises';", "import Anthropic from '@anthropic-ai/sdk';", "export * from '../outside.mjs';"]) {
      await writeFile(path.join(root, SHARED_ENTRY), "export * as a from './a.mjs';\n"); await writeFile(path.join(root, 'a.mjs'), `${bad}\nexport const a = 1;\n`);
      await assert.rejects(sharedFiles(root), /imports/, bad); }
    await writeFile(path.join(root, 'a.mjs'), "import { b } from './sub/b.mjs';\nexport const a = b;\n"); await mkdir(path.join(root, 'sub')); await writeFile(path.join(root, 'sub/b.mjs'), 'export const b = 1;\n');
    assert.deepEqual(await sharedFiles(root), [SHARED_ENTRY, 'a.mjs', 'sub/b.mjs']); });
});
