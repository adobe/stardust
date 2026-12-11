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
// Every source file of the repository carries Adobe's licence header; vendored files (a vendor/ folder) keep their own, named in NOTICE.
import { test } from 'node:test'; import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const SKIP = new Set(['node_modules', '.git', 'vendor', 'state', 'dist']);
async function* sources(dir) { for (const e of await readdir(dir, { withFileTypes: true })) { if (SKIP.has(e.name)) continue; const p = path.join(dir, e.name);
  if (e.isDirectory()) yield* sources(p); else if (/\.(m?js|cjs|css)$/.test(e.name)) yield p; } }
test('every source file starts with the licence header', async () => {
  const missing = []; for await (const f of sources(ROOT)) { const head = (await readFile(f, 'utf8')).replace(/^#!.*\n/, '').slice(0, 300); if (!/^\/\*\n \* Copyright 20\d\d Adobe\. All rights reserved\.\n \* This file is licensed to you under the Apache License, Version 2\.0/.test(head)) missing.push(path.relative(ROOT, f)); }
  assert.deepEqual(missing, []);
});
