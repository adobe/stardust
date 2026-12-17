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
// Stardust — the window that asks for a site (access.html#<ask>), opened by the background the first time Stardust is used on a site it
// may not reach yet (access.js). A window of the extension: the site's page cannot read it or click it, and only a click here can ask
// Chrome for the site. The background is told the answer and closes the window.
const $ = (id) => document.getElementById(id); const id = location.hash.slice(1);
const tell = (answer) => chrome.runtime.sendMessage({ type: 'sl-access-answer', id, answer }).catch(() => {}).then(() => window.close());
const asked = await chrome.runtime.sendMessage({ type: 'sl-access-ask', id }).catch(() => ({})); const origins = Array.isArray(asked?.origins) ? asked.origins : [];
if (asked?.name) $('site').textContent = asked.name;
if (asked?.key === 'edge') $('lead').textContent = 'One answer for every Edge Delivery site: every aem.page, aem.live and preview.aem.new address (a site\'s branches, versions and variants each have an address of their own, and Chrome cannot be asked for one site\'s only).';
else if (asked?.name) $('lead').textContent = `Stardust asks for each site the first time you use it there. This is for ${asked.name} only.`;
if (asked?.why) $('with').textContent = `${asked.why} ${$('with').textContent}`;
if (!origins.length) { $('lead').textContent = 'The page this was opened for is gone: close this window and click the Stardust icon on the page again.'; $('yes').disabled = true; }
// (the site is asked for in the click itself: Chrome gives it only to a person's own action)
$('yes').onclick = () => { if (!origins.length) return; $('err').textContent = ''; chrome.permissions.request({ origins }).then((ok) => tell(ok ? 'yes' : 'refused'), () => tell('refused')); };
$('no').onclick = () => tell('no'); addEventListener('keydown', (e) => { if (e.key === 'Escape') tell('no'); });
