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
// The extension's background plugins when it is built with this folder (packages/extension/build.mjs --add packages/figma/addon): Figma's
// add-on scripts, loaded from the extension into the page on request. A build with other add-on folders lists them all in its own plugins.js.
import figma from './figma-plugin.js';
export const plugins = [figma];
