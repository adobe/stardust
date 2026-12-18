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
// Stardust — the starter for pages that include the overlay by a script element. Served joined after overlay.js (served.mjs: the local
// server, the Worker), it gives the overlay its way to load the add-ons the server names: a script element at the address the overlay
// gives, carrying the API's address for the add-on to read. The overlay itself loads no script (overlay.js, loadScript); the extension
// never carries this file: it loads add-ons from its own package. A host that mounts the overlay itself may pass Stardust.mount({ load })
// instead, which comes first. A loader set before this one (a host's own) is kept.
(() => {
  if (typeof window.__slLoadAddon === 'function') return;
  window.__slLoadAddon = ({ name, url, api }) => new Promise((ok, no) => {
    const s = document.createElement('script'); s.src = url; if (api) s.dataset.api = api;
    s.onload = () => ok(); s.onerror = () => no(new Error(`${name} did not load`)); document.head.appendChild(s);
  });
})();
