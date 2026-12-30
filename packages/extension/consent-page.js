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
// Stardust — the window that says what is sent, and takes the yes (consent.html#<what to go on with>), opened by the background before anything of
// a page is read (consent.js). A window of the extension: a site's page cannot read it or click it. What goes on after the yes is the
// background's: the tab the icon was clicked on, the site turned on, the sign-in. #read: opened from the options, to read again
const $ = (id) => document.getElementById(id); const then = location.hash.slice(1);
const s = await chrome.runtime.sendMessage({ type: 'sl-consent-state' }).catch(() => null);
if (s?.model) $('model').textContent = s.model;
for (const line of s?.sends || []) { const li = document.createElement('li'); const [, head, rest] = /^([^:]{2,40})(:.*)$/s.exec(line) || [, '', line]; if (head) { const b = document.createElement('b'); b.textContent = head; li.append(b); } li.append(rest); $('sends').append(li); }
if (s?.more) $('more').textContent = s.more;
if (s?.privacy) { $('privacy').href = s.privacy; $('privacy').hidden = false; }
if (then === 'read' && s?.given) { $('yes').hidden = true; $('no').textContent = 'Close'; }
$('yes').onclick = async () => { $('err').textContent = ''; const r = await chrome.runtime.sendMessage({ type: 'sl-consent-yes', then }).catch(() => null); if (r?.ok) window.close(); else $('err').textContent = 'That did not get through: try again.'; };
$('no').onclick = () => window.close(); addEventListener('keydown', (e) => { if (e.key === 'Escape') window.close(); });
