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
// It gives the overlay two more ways, for the same reason: a draft's behaviour made a function in the window the draft is drawn in
// (__slMakeCode; a host's own: Stardust.mount({ makeCode })), and a page's own modules imported in that page (__slImportIn). Both by a script
// element of that page, under its policy: its nonce, and Trusted Types where it asks for them. In the extension, Chrome's User Scripts API and
// the background do the two (packages/extension/code.js).
(() => {
  if (typeof window.__slLoadAddon !== 'function') window.__slLoadAddon = ({ name, url, api }) => new Promise((ok, no) => {
    const s = document.createElement('script'); s.src = url; if (api) s.dataset.api = api;
    s.onload = () => ok(); s.onerror = () => no(new Error(`${name} did not load`)); document.head.appendChild(s);
  });
  const policies = new WeakMap();
  const policy = (win) => { if (!policies.has(win)) { let p = null; try { p = win.trustedTypes?.createPolicy?.(`sl-code-${Math.random().toString(36).slice(2, 8)}`, { createScript: (x) => x }) || null; } catch {} policies.set(win, p); } return policies.get(win); };
  // a script of that page's, run as it is put in, and taken out again
  const put = (win, text, type) => { const d = win.document; const s = d.createElement('script'); s.setAttribute('data-sl-code', ''); if (type) s.type = type; const n = d.querySelector('script[nonce]'); const nonce = n?.nonce || n?.getAttribute('nonce'); if (nonce) s.nonce = nonce;
    s.textContent = policy(win)?.createScript(text) ?? text; (d.body || d.documentElement).append(s); s.remove(); };
  // a piece made a function under its name: a script gets the change it is for (PATCH_ID), a new block's module is imported from its text, the
  // files it names found from where the block's own file will be (as packages/extension/code.js has them: a test holds the two together)
  window.__slMakeCode ||= ({ win, js, name }) => { const at = `(window.__slCode = window.__slCode || {})[${JSON.stringify(name)}]`;
    const module = /(^|[\n;])\s*export\s+(default\b|async\b|function\b|const\b|let\b|var\b|class\b|\{)/.test(js);
    if (module) (win.__slCode ||= {})[name] = (base) => { const src = js.replace(/(\b(?:import|export)\s+(?:[\w$*{}\s,]+?\s+from\s+)?)(['"])([^'"]+)\2/g, (x, a, q, spec) => a + q + new URL(spec, base).href + q);
      const url = URL.createObjectURL(new Blob([src], { type: 'text/javascript' })); return import(url).finally(() => URL.revokeObjectURL(url)); };
    else put(win, `${at} = function (PATCH_ID) { var __id = PATCH_ID; if (__id) { window.__smPatches = window.__smPatches || {}; window.__smPatches[__id] = window.__smPatches[__id] || {}; }\n${js}\n};`);
    return win.__slCode?.[name] || null; };
  window.__slImportIn ||= (win, urls) => new Promise((ok, no) => { const id = `__slImport${Math.random().toString(36).slice(2, 10)}`;
    const t = setTimeout(() => { delete win[id]; no(new Error('the page did not run the import')); }, 8000); win[id] = (mods) => { clearTimeout(t); delete win[id]; ok(mods); };
    try { put(win, `Promise.all(${JSON.stringify(urls)}.map((u) => import(u).catch(() => null))).then((m) => window[${JSON.stringify(id)}]?.(m));`, 'module'); } catch (e) { clearTimeout(t); delete win[id]; no(e); } });
})();
