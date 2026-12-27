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
// "The new interface" (docs/NEXT.md): what the page's overlay is told of it (window.__SL_UI). A build without the switch (config.json with no
// `ui`: what people get) says 'off', which no page's address can change; with it, the person's choice in the options, else the build's own
// (a test build's 'next'), else nothing: the overlay then listens to the tab's address only
export const uiFor = (built, stored) => (!built?.ui ? 'off' : stored === 'next' || built.ui === 'next' ? 'next' : '');
