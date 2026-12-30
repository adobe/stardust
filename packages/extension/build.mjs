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
// Builds the Chrome extension into a folder Chrome can load (chrome://extensions → Developer mode → Load unpacked).
//   node packages/extension/build.mjs                          → packages/extension/dist
//   node packages/extension/build.mjs --api <url>              with a default server (otherwise the options must set one)
//   node packages/extension/build.mjs --test-sources <origin>   tests only: skills and Optel bundles from that origin (<origin>/gh/…, <origin>/bundles/…)
//                                                              instead of the skills' CDN and Optel's bundler (the background fetches both; the sandbox loads nothing)
//   node packages/extension/build.mjs --test-hosts [edge]      tests only: every site held from the start (<all_urls>), or with "edge" only
//                                                              Edge Delivery's hosts, for a browser nobody can answer a prompt in (the smoke,
//                                                              the end-to-end runs); never a build people get. Only such a build keeps on
//                                                              the window what the tests call (ship.mjs): every other one is made without
//   node packages/extension/build.mjs --ui switch              "The new interface" (docs/NEXT.md) on the options page, off until ticked; --ui next:
//                                                              also the build's default (test runs). Without it the build has no switch: what people get
//   node packages/extension/build.mjs --store                  the build for the store: no test flag, and not finished (its folder removed) when a file of it
//                                                              holds what the store's package must not (ship.mjs says what)
//   node packages/extension/build.mjs --no-key                 without the manifest's key (an add-on folder's): the package uploaded to the store, which
//                                                              gives the extension its key and so its id. Every other build keeps the id people have. Not made without
//                                                              the privacy policy's address and the model's name (an add-on folder's consent.json)
//   node packages/extension/build.mjs --version 1.4.0          its version (the manifest's, as Chrome shows it): one release, one number
//   node packages/extension/build.mjs --add <dir> --out <dir>  with an add-on folder: its files are copied over the extension's (its
//                                                              plugins.js replaces the empty one: background.js loads the plugins it lists)
//                                                              and its manifest.patch.json is merged over the manifest
// No bundler: the overlay is one classic script, the background a module service worker. The server's plain-JavaScript modules (the
// checks, the composition: packages/server/src/shared.mjs and what it imports) are copied as they are into shared/, for the background.
import { cp, mkdir, readFile, rm, writeFile, readdir } from 'node:fs/promises';
import path from 'node:path'; import { fileURLToPath, pathToFileURL } from 'node:url';
import { SERVER_SRC, SHARED_DIR, sharedFiles } from './shared-files.mjs';
import { withoutTestHooks, storeLeftovers, carried } from './ship.mjs';
import { buildSeeFrame } from './see-build.mjs';
import { serverOf } from './signin.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const args = process.argv.slice(2); const ADD = []; let OUT = path.join(HERE, 'dist');
let API = ''; let VERSION = ''; let TEST = ''; let TEST_HOSTS = ''; let UI = null; let STORE = false; let KEY = true;
for (let i = 0; i < args.length; i += 1) { if (args[i] === '--store') STORE = true; else if (args[i] === '--no-key') KEY = false; else if (args[i] === '--add') ADD.push(path.resolve(args[++i])); else if (args[i] === '--out') OUT = path.resolve(args[++i]); else if (args[i] === '--api') API = String(args[++i] || '').replace(/\/$/, ''); else if (args[i] === '--version') VERSION = String(args[++i] || ''); else if (args[i] === '--test-sources') TEST = String(args[++i] || '').replace(/\/$/, ''); else if (args[i] === '--test-hosts') { TEST_HOSTS = 'all'; if (args[i + 1] === 'edge' || args[i + 1] === 'all') TEST_HOSTS = args[++i]; } else if (args[i] === '--ui') UI = String(args[++i] || ''); }
if (VERSION && !/^\d{1,5}(\.\d{1,5}){0,3}$/.test(VERSION)) throw new Error(`--version is up to four numbers joined by dots (as Chrome takes it), got ${VERSION}`);
if (UI !== null && !['switch', 'next'].includes(UI)) throw new Error(`--ui is switch or next, got ${UI || 'nothing'}`);
if (TEST && !/^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(TEST)) throw new Error(`--test-sources is a local address (http://127.0.0.1:<port>), got ${TEST}`);
if (API && (!/^https?:\/\/[^\s/]+$/.test(API) || !serverOf(API))) throw new Error(`--api needs a server address (https…, or http… on this computer: 127.0.0.1 or localhost), got ${API}`);
if (STORE && (TEST || TEST_HOSTS)) throw new Error('--store is the build people get: it takes no --test-sources and no --test-hosts');

const OWN = ['background.js', 'before-api.js', 'bridge.js', 'code.js', 'behaviour.html', 'behaviour.js', 'consent.js', 'consent.json', 'consent.html', 'consent-page.js', 'signin.js', 'gate.js', 'press.js', 'panes.js', 'ops.js', 'writes.js', 'offscreen.html', 'offscreen.js', 'sandbox.html', 'sandbox.js', 'skill-runner.js', 'options.html', 'options.js', 'plugins.js', 'icons',
  'keys.js', 'key.html', 'key.js', 'access.js', 'access.html', 'access-page.js', 'see.js', 'see-run.js', 'see.html', 'see-host.js', 'pictures.html', 'pictures.js', 'ui.js'];
const OVERLAY = ['overlay.js', 'capture.js'].map((f) => path.join(ROOT, 'packages/overlay/src', f));

await rm(OUT, { recursive: true, force: true });
await mkdir(OUT, { recursive: true });
for (const f of OWN) await cp(path.join(HERE, f), path.join(OUT, f), { recursive: true });
for (const f of OVERLAY) await cp(f, path.join(OUT, path.basename(f)));
// (every build but a tests' one, with the new interface's switch or without it: without what the overlay keeps on the window for the tests;
// and every build: the overlay as an extension carries it, which starts at its bridge's word: ship.mjs)
{ const source = await readFile(OVERLAY[0], 'utf8'); await writeFile(path.join(OUT, 'overlay.js'), carried(TEST_HOSTS ? source : withoutTestHooks(source))); }
for (const f of await sharedFiles()) await cp(path.join(SERVER_SRC, f), path.join(OUT, SHARED_DIR, f));
let manifest = JSON.parse(await readFile(path.join(HERE, 'manifest.json'), 'utf8'));
for (const dir of ADD) {
  for (const f of await readdir(dir)) if (f !== 'manifest.patch.json') await cp(path.join(dir, f), path.join(OUT, f), { recursive: true, dereference: true });
  const patch = JSON.parse(await readFile(path.join(dir, 'manifest.patch.json'), 'utf8').catch(() => '{}')); delete patch._comment;
  manifest = { ...manifest, ...patch };
}
// the page's side of a look at drafts in hidden frames: the overlay's own drawing and measuring code with see-frame.glue.js (see-build.mjs),
// then the site renderers the plugins list (a plugin's `renderers`), so the hidden frames decorate as the board does (the background loads
// the same files with the overlay). The plugins are read from the folder built (an add-on's plugins.js replaces the empty one)
const { plugins = [] } = await import(pathToFileURL(path.join(OUT, 'plugins.js')).href);
const RENDERERS = [...new Set(plugins.flatMap((pl) => pl.renderers || []))];
for (const f of RENDERERS) if (!/^[\w.-]+\.js$/.test(f) || f.startsWith('.')) throw new Error(`a plugin's renderer is a file of the extension's folder (name.js), got ${f}`);
await writeFile(path.join(OUT, 'see-frame.js'), await buildSeeFrame(await Promise.all(RENDERERS.map(async (file) => ({ file, source: await readFile(path.join(OUT, file), 'utf8') })))));
if (VERSION) manifest.version = VERSION; if (!KEY) delete manifest.key;
// The hosts held from the start (FEEDBACK F32): the manifest's fixed ones and the Stardust server this build is made for; every site is asked
// for when Stardust is first used there (access.js). A test build holds every site instead, and says so in its name
if (API) manifest.host_permissions = [...new Set([...(manifest.host_permissions || []), `${new URL(API).origin}/*`])];
if (TEST_HOSTS) { const more = TEST_HOSTS === 'edge' ? ['https://*.aem.page/*', 'https://*.aem.live/*', 'https://*.preview.aem.new/*'] : ['<all_urls>'];
  manifest.host_permissions = [...new Set([...(manifest.host_permissions || []), ...more])]; manifest.name = `${manifest.name} (test build: ${TEST_HOSTS === 'edge' ? 'Edge Delivery sites' : 'every site'})`; }
// the server it talks to until the options say another (and, in a test build, where skills and Optel bundles come from); the new interface's switch
if (API || TEST || TEST_HOSTS || UI) await writeFile(path.join(OUT, 'config.json'), `${JSON.stringify({ ...(API ? { api: API } : {}), ...(TEST ? { skillsFrom: TEST, optelEndpoint: TEST } : {}), ...(TEST_HOSTS ? { testHosts: TEST_HOSTS } : {}), ...(UI ? { ui: UI } : {}) })}\n`);
await writeFile(path.join(OUT, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
// the package uploaded to the store says where its privacy policy is, in the window that asks for the person's yes (consent.json, consent.js): the
// store wants the same address in its own form
if (!KEY) { const c = JSON.parse(await readFile(path.join(OUT, 'consent.json'), 'utf8')); const left = [!/^https:\/\/\S+$/.test(c.privacy || '') && 'the address of the privacy policy (privacy)', !String(c.model || '').trim() && 'whose AI model it is (model)'].filter(Boolean);
  if (left.length) { await rm(OUT, { recursive: true, force: true }); throw new Error(`not a package to upload, so none was made: consent.json does not give ${left.join(', nor ')}`); } }
// the build for the store: every file of it read once more (pictures aside), and the folder removed when one holds what it must not
if (STORE) { const files = [];
  for (const f of await readdir(OUT, { recursive: true, withFileTypes: true })) { if (!f.isFile() || /\.(png|jpe?g|gif|webp|ico|woff2?)$/i.test(f.name)) continue; const at = path.join(f.parentPath || f.path, f.name); files.push({ file: path.relative(OUT, at).split(path.sep).join('/'), text: await readFile(at, 'utf8') }); }
  const left = storeLeftovers(files);
  if (left.length) { await rm(OUT, { recursive: true, force: true }); throw new Error(`not a build for the store, so none was made. It would hold:\n  ${left.join('\n  ')}`); } }
console.log(`Stardust extension → ${path.relative(ROOT, OUT)} (${(await readdir(OUT)).length} entries)`);
