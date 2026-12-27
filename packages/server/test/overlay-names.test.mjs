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
// overlay.js is one long scope: a helper that takes the name of another function replaces it without a word, and what called the other one
// breaks (a button that asks again, once)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('no function of the overlay is declared twice in its scope', async () => {
  const src = await readFile(new URL('../../overlay/src/overlay.js', import.meta.url), 'utf8');
  const names = [...src.matchAll(/^ {2}(?:async )?function\*? ([\w$]+)/gm)].map((m) => m[1]);
  assert.ok(names.length > 1000, `the functions were not found (${names.length})`);
  assert.deepEqual([...new Set(names.filter((n, i) => names.indexOf(n) !== i))], []);
});
