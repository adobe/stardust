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
// The engine's library is pinned to one exact version, in the package and in the lockfile: its API and stored format are experimental, and
// engine.mjs deletes rows of its tables by name (engine.forget). A range here would let an install bring another version.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const json = async (p) => JSON.parse(await readFile(new URL(p, import.meta.url), 'utf8'));
test('every package of the engine\'s library is at one exact version, the same in the lockfile, with its integrity', async () => {
  const deps = Object.entries((await json('../package.json')).dependencies).filter(([n]) => n.startsWith('@earendil-works/')); assert.ok(deps.length >= 3);
  for (const [name, v] of deps) assert.match(v, /^\d+\.\d+\.\d+$/, `${name} is pinned exactly, not a range (${v})`); assert.equal(new Set(deps.map(([, v]) => v)).size, 1, 'one version for all of them');
  const lock = (await json('../../../package-lock.json')).packages; for (const [name, v] of deps) { const e = lock[`packages/server/node_modules/${name}`] || lock[`node_modules/${name}`]; assert.equal(e?.version, v, `${name} in the lockfile`); assert.match(e.integrity || '', /^sha512-/); }
});
