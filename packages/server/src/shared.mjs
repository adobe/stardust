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
// The modules both paths run: plain JavaScript, no Node or Worker dependency and nothing but relative imports, imported by the server as
// they are and bundled into the extension as they are (packages/extension/build.mjs copies this file and every file it imports, unchanged,
// into the extension's shared/ folder, where the background imports them). One source of truth: the checks and the composition the server
// runs are the ones the browser can run, never a copy that drifts. A module added here must stay plain: the build refuses an import that is
// not relative, and the extension's test checks that every file is the server's own, byte for byte.
export * as checks from './checks.mjs';
export * as scope from './scope.mjs';
export * as block from './block.mjs';
export * as newpage from './newpage.mjs';
export * as variant from './variant.mjs';
export * as usage from './usage.mjs';
export * as designPack from './design-pack.mjs';
export * as edsUrl from './eds-url.mjs';
export * as optel from './vendor/optel-client.js';
export * as optelPack from './optel-pack.mjs';
export * as signals from './signals.mjs';
export * as place from './place.mjs';
export * as findings from './findings.mjs';
export * as skills from './skills.mjs';
export * as friction from './friction.mjs';
export * as measures from './measures.mjs';
export * as designGithub from './design-github.mjs';
export * as siteWrite from './site-write.mjs';
export * as changeChecks from './change-checks.mjs';
export * as blockEvidence from './block-evidence.mjs';
export * as acts from './acts.mjs';
