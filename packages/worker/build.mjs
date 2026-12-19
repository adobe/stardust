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
// The Worker's static assets: the overlay and the scripts it loads, from packages/overlay/src, into ./public.
import { cp, rm, mkdir, readdir, writeFile } from 'node:fs/promises'; import { servedOverlay } from '../overlay/served.mjs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url)); const SRC = path.resolve(HERE, '../overlay/src'); const OUT = path.join(HERE, 'public');
await rm(OUT, { recursive: true, force: true }); await mkdir(OUT, { recursive: true });
for (const f of await readdir(SRC)) if (f.endsWith('.js')) await cp(path.join(SRC, f), path.join(OUT, f));
// the overlay as pages get it: with its starter (packages/overlay/served.mjs)
await writeFile(path.join(OUT, 'overlay.js'), await servedOverlay(SRC));
await mkdir(path.join(OUT, 'demo'), { recursive: true }); await cp(path.resolve(HERE, '../node/demo/index.html'), path.join(OUT, 'demo/index.html')); // the demo page
await writeFile(path.join(OUT, '_headers'), '/*.js\n  Access-Control-Allow-Origin: *\n');
await writeFile(path.join(OUT, 'index.html'), '<!doctype html><meta charset="utf-8"><title>Stardust</title><body style="font:15px/1.5 system-ui,sans-serif;padding:40px">Stardust: the API is at /api, the overlay at /overlay.js.</body>\n');
console.log('assets in', OUT);
