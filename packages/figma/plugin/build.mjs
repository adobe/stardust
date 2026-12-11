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
// The Figma plugin for a deployment: a copy of this folder whose plugin also reaches the deployment's hosted server (beside the local one),
// under its own name and id. Import the result in Figma Desktop: Plugins → Development → Import plugin from manifest.
//   node packages/figma/plugin/build.mjs --api https://stardust.example.com [--name "Stardust"] [--id stardust-dev] [--out <dir>]
// Without --api, the plugin as it is here: the local server only (http://localhost:4330).
import { readFile, writeFile, mkdir, copyFile } from 'node:fs/promises'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url)); const args = process.argv.slice(2);
const opt = (n) => { const i = args.indexOf(`--${n}`); return i < 0 ? null : args[i + 1]; };
const API = opt('api'), NAME = opt('name'), ID = opt('id'); const OUT = path.resolve(opt('out') || path.join(HERE, 'dist'));
if (API && !/^https:\/\/[^\s/]+$/.test(API)) throw new Error(`--api needs a server's https origin (no path), got ${API}`);
if (ID && !/^[a-z0-9-]{3,60}$/.test(ID)) throw new Error(`--id: lowercase letters, digits and dashes, got ${ID}`);
if (OUT === HERE) throw new Error('--out must be another folder');
await mkdir(OUT, { recursive: true });
const manifest = JSON.parse(await readFile(path.join(HERE, 'manifest.json'), 'utf8'));
if (NAME) manifest.name = NAME; if (ID) manifest.id = ID; if (API) manifest.networkAccess.allowedDomains = [API];
await writeFile(path.join(OUT, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
let ui = await readFile(path.join(HERE, 'ui.html'), 'utf8'); const at = "HOSTED = ''";
if (!ui.includes(at)) throw new Error('ui.html: the HOSTED setting moved'); if (API) ui = ui.replace(at, `HOSTED = ${JSON.stringify(API)}`);
if (NAME) ui = ui.replace('<i id="dot"></i>Stardust</b>', `<i id="dot"></i>${NAME.replace(/[<&]/g, '')}</b>`);
await writeFile(path.join(OUT, 'ui.html'), ui); await copyFile(path.join(HERE, 'code.js'), path.join(OUT, 'code.js'));
console.log(`Figma plugin "${manifest.name}" (${manifest.id}) → ${OUT}${API ? `, hosted server ${API}` : ', local server only'}`);
