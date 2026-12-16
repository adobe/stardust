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
// The server's plain-JavaScript modules the extension bundles (packages/server/src/shared.mjs and every file it imports): their paths, read
// from the source each time, so the build copies exactly what the server runs. Only relative imports are followed; any other (a package,
// node:…) is refused, since the extension has no bundler and its service worker loads them as they are.
import { readFile } from 'node:fs/promises'; import path from 'node:path'; import { fileURLToPath } from 'node:url';

export const SERVER_SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../server/src');
export const SHARED_ENTRY = 'shared.mjs';
// the folder they go to in the built extension (background.js imports ./shared/shared.mjs)
export const SHARED_DIR = 'shared';

// static imports and re-exports of a module (one per statement, as the server's modules write them)
const IMPORTS = /^\s*(?:import|export)\b[^'"`;]*?\bfrom\s*['"]([^'"]+)['"]|^\s*import\s*['"]([^'"]+)['"]/gm;
export const importsOf = (code) => [...String(code).matchAll(IMPORTS)].map((m) => m[1] || m[2]);

// every file the entry needs, relative to packages/server/src ('/' separated), the entry first
export async function sharedFiles(root = SERVER_SRC) {
  const out = []; const seen = new Set(); const queue = [SHARED_ENTRY];
  while (queue.length) { const rel = queue.shift(); if (seen.has(rel)) continue; seen.add(rel); out.push(rel);
    for (const spec of importsOf(await readFile(path.join(root, rel), 'utf8'))) {
      if (!/^\.\.?\//.test(spec)) throw new Error(`${rel} imports ${spec}: a shared module imports only other plain modules, by a relative path`);
      const next = path.posix.normalize(path.posix.join(path.posix.dirname(rel), spec));
      if (next.startsWith('../')) throw new Error(`${rel} imports ${spec}, outside packages/server/src`);
      queue.push(next); } }
  return out;
}
