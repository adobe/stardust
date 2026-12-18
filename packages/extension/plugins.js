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
// Plugins of the background (none in the open-source build). beforeApi gets copies of url and req; it may return { reply, headers,
// body: string, url }. A reply ends the request; headers are a plain string map, body is for non-GET/HEAD requests, and url stays under api.
// After headers are added, later plugins may only add headers or reply. A plugin is
// { name, setup?(ctx), beforeApi?({ api, url, req, sender }), scripts?: [files the overlay may load from the extension],
// renderers?: [site renderer files: classic scripts that register a renderer with Stardust.use (packages/overlay/README.md, "Site
// renderers"); the background loads them with the overlay, and the build puts them into see-frame.js for the hidden frames], options?(element),
// confirmWrites?({ plan, sender, api }) → { ok } (the person's yes or no to a write of writes.js, in the extension's own card; the first plugin
// with one shows it, and without one the extension writes nothing itself: the overlay asks the server) }.
// contentScripts?: [{ id, matches, js, runAt }] (scripts of the plugin's own that run at a page's start: the background registers each
// while every host it matches is granted, and takes it back when one is removed; none is declared in the manifest, FEEDBACK F32).
// A build with --add takes plugins.js from the folder passed to --add, replacing this one.
export const plugins = [];
