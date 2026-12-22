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
// Stardust — which interface the overlay is told to show (docs/NEXT.md): today's, or the one being built behind a switch. The background
// passes the answer to the page as window.__SL_UI. A file of its own, so that a test can read it (the background runs only in Chrome).
//   built:  the build's config.json. Its `ui` is 'switch' (the options page has the tick box "The new interface"), 'next' (it has it, and
//           the new interface is this build's default: test runs), or absent (a build made without --ui: no switch)
//   stored: chrome.storage.sync's `ui`: 'next' while the box is ticked, absent otherwise
// 'off' says there is no switch here, and the overlay then ignores the page's address too; 'next' the new interface; '' today's, unless
// the address of one tab asks for the new one (?sl-ui=next)
export const uiFor = (built, stored) => { const b = built?.ui; if (b !== 'switch' && b !== 'next') return 'off'; return stored === 'next' || b === 'next' ? 'next' : ''; };
