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
// Stardust — see-frame.js, made from two sources (FEEDBACK F31): the overlay's own code for drawing a draft on a page and measuring it (the
// parts of overlay.js between its "<see-frame>" and "</see-frame>" marks: one source, so a hidden frame judges a draft as the board does)
// and the page's side of a look (see-frame.glue.js), which names where they go ("<parts>"). Used by build.mjs and by the tests.
// The site renderers the extension's plugins list (a plugin's `renderers`, packages/overlay/README.md "Site renderers") follow the parts,
// so a hidden frame decorates a draft with the same code as the board: each a classic script that registers itself in window.__slAddons.
import { readFile } from 'node:fs/promises'; import path from 'node:path'; import { fileURLToPath } from 'node:url'; import vm from 'node:vm';
const HERE = path.dirname(fileURLToPath(import.meta.url));
export const OVERLAY = path.resolve(HERE, '../overlay/src/overlay.js'); export const GLUE = path.join(HERE, 'see-frame.glue.js');
const PART = /^ {2}\/\/ <see-frame>\n([\s\S]*?)^ {2}\/\/ <\/see-frame>\n/gm;
// the overlay's shared parts, in its own order; and the rest of it (what the parts must not lean on)
export function partsOf(overlay) { const parts = [...overlay.matchAll(PART)].map((m) => m[1]); if (!parts.length) throw new Error('overlay.js has no <see-frame> part');
  if ((overlay.match(/^ {2}\/\/ <see-frame>$/gm) || []).length !== parts.length || (overlay.match(/^ {2}\/\/ <\/see-frame>$/gm) || []).length !== parts.length) throw new Error('overlay.js: a <see-frame> mark without its pair');
  return { parts, rest: overlay.replace(PART, '') }; }
// renderers: [{ file, source }], the plugins' renderer files (each must compile alone as a classic script: no import or export)
export function seeFrameSource(overlay, glue, renderers = []) { const at = glue.split(/^\/\/ <parts>.*\n/m); if (at.length !== 2) throw new Error('see-frame.glue.js names no place for the overlay\'s parts');
  const more = renderers.map(({ file, source }) => { try { new vm.Script(source, { filename: file }); } catch (e) { throw new Error(`the renderer ${file} is not a classic script: ${e.message}`); }
    return `// (the site renderer ${file}, from a plugin of the extension, by build.mjs)\n${source.replace(/\n?$/, '\n')}`; }).join('');
  return `${at[0]}// (from overlay.js, by build.mjs: change it there)\n${partsOf(overlay).parts.join('')}// (the overlay's parts end here)\n${more}${at[1]}`; }
export async function buildSeeFrame(renderers = []) { return seeFrameSource(await readFile(OVERLAY, 'utf8'), await readFile(GLUE, 'utf8'), renderers); }
