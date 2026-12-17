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
// Stardust — the offscreen document (BROWSER.md, decided 4): it frames the skills' sandbox and carries messages between it and the background,
// over a port the background checks is this page's. The Optel client a browser module gets is the extension's own (shared/), read here.
const frame = document.querySelector('iframe'); let ready; const isReady = new Promise((ok) => { ready = ok; });
const port = chrome.runtime.connect({ name: 'sl-sandbox' });
window.addEventListener('message', (e) => { if (e.source !== frame.contentWindow) return; const d = e.data || {};
  if (d.slSandbox === 'ready') { ready(); return; } if (d.fetch || d.progress || d.done) port.postMessage(d); });
// (the sandbox says it is ready when it loads, and again when asked: it may have loaded before this listened)
frame.contentWindow?.postMessage({ ping: 1 }, '*'); frame.addEventListener('load', () => frame.contentWindow.postMessage({ ping: 1 }, '*'));
port.onMessage.addListener(async (m) => { await isReady;
  if (m.fetched) { frame.contentWindow.postMessage({ fetched: m.fetched }, '*'); return; }
  if (!m.job) return; const client = m.job.skill?.kind === 'browser-module' ? await fetch(chrome.runtime.getURL('shared/vendor/optel-client.js')).then((r) => r.text()).catch(() => null) : null;
  frame.contentWindow.postMessage({ job: m.job, client }, '*'); });
