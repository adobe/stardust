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
// Stardust — the skills' sandbox page, framed by the offscreen document. Each job runs in a Worker of its own made from skill-runner.js
// (the Worker cannot fetch: what it reads it asks of the background, through this page and the offscreen document), and ends with it.
// Only the offscreen document that frames this page talks to it.
parent.postMessage({ slSandbox: 'ready' }, '*');
let worker = null;
window.addEventListener('message', (e) => { if (e.source !== parent) return; const d = e.data || {};
  if (d.ping) { parent.postMessage({ slSandbox: 'ready' }, '*'); return; }
  if (d.fetched) { worker?.postMessage({ fetched: d.fetched }); return; }
  if (!d.job) return; worker?.terminate();
  worker = new Worker(URL.createObjectURL(new Blob([`(${slSkillRunner})();`], { type: 'text/javascript' })));
  worker.onmessage = (m) => { const x = m.data || {}; if (x.fetch) parent.postMessage({ fetch: x.fetch }, '*'); else if (x.progress) parent.postMessage({ progress: String(x.progress).slice(0, 200) }, '*');
    else if (x.done) { parent.postMessage({ done: x.done }, '*'); worker.terminate(); worker = null; } };
  worker.onerror = (x) => { parent.postMessage({ done: { error: `The skill stopped: ${x.message || 'an error in its code'}` } }, '*'); worker?.terminate(); worker = null; };
  worker.postMessage({ job: d.job, client: d.client || null }); });
