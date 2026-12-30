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
// Stardust — the window that explains "Allow User Scripts" (behaviour.html), opened by the background when a draft was drawn without its
// behaviour and the person asks how to allow it, or from the options. Only the person can turn the switch on, on Chrome's own page for this
// extension: this window opens that page, sees the switch turned on, has the background tell the tabs, and says so. A window of the
// extension: no page can read it or press in it.
const $ = (id) => document.getElementById(id);
const on = async () => { try { await chrome.userScripts.getScripts(); return true; } catch { return false; } };
let was = null;
async function look() { const now = await on(); if (now === was) return; const turned = was === false && now; was = now;
  $('now').textContent = now ? 'It is on. Drafts now do what they are made to do.' : 'It is off now.'; $('no').textContent = now ? 'Close' : 'Not now'; $('yes').hidden = now;
  if (now) await chrome.runtime.sendMessage({ type: 'sl-code-on' }).catch(() => {}); if (turned) setTimeout(() => window.close(), 2500); }
$('yes').onclick = () => chrome.tabs.create({ url: `chrome://extensions/?id=${chrome.runtime.id}` });
$('no').onclick = () => window.close(); addEventListener('keydown', (e) => { if (e.key === 'Escape') window.close(); });
await look(); setInterval(look, 700);
