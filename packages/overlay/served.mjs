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
// The overlay as it is served to pages at /overlay.js: overlay.js, then the starter (src/web-start.js) that gives it its way to load
// add-ons. Used by the local server, the Worker's build and the tests that serve the overlay to a page. The extension does not use this:
// it injects overlay.js alone (packages/extension/build.mjs).
import { readFile } from 'node:fs/promises'; import path from 'node:path'; import { fileURLToPath } from 'node:url';

export const SRC = path.join(path.dirname(fileURLToPath(import.meta.url)), 'src');
export const joinServed = (overlay, starter) => `${String(overlay).replace(/\n*$/, '\n')}${starter}`;
export async function servedOverlay(src = SRC) { const [overlay, starter] = await Promise.all(['overlay.js', 'web-start.js'].map((f) => readFile(path.join(src, f), 'utf8'))); return joinServed(overlay, starter); }
