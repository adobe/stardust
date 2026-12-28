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
// Stardust — bridge (isolated world). Relays API requests from the overlay (main world) to the background over a port.
(() => { if (window.__slBridge) return; window.__slBridge = true; let port = null; const open = new Set(); let ping = null;
  // Chrome stops the background's service worker after ~30 s without incoming messages, even mid-fetch (a model reply thinks for longer): ping it while a request is open
  const keepAlive = () => { if (ping) return; ping = setInterval(() => { if (!open.size) { clearInterval(ping); ping = null; return; } try { port?.postMessage({ ping: true }); } catch {} }, 20000); };
  const connect = () => { port = chrome.runtime.connect({ name: 'stardust-live' }); if (navigator.webdriver) port.postMessage({ automated: true }); /* (a browser that a program drives says so from its first message: a tests' build alone listens, press.js) */ port.onMessage.addListener((m) => { if (m.done) open.delete(m.id); window.postMessage({ __sl: 'res', ...m }, '*'); });
    // if it is stopped anyway, every open request fails instead of waiting forever
    port.onDisconnect.addListener(() => { void chrome.runtime.lastError; port = null; for (const id of open) window.postMessage({ __sl: 'res', id, done: true, error: 'Lost the connection to Stardust. Try again.', lost: true }, '*'); open.clear(); }); };
  // A press of the person's on Stardust's own controls, told to the background, which lets a page's request take a draft away, start a run or
  // save only after one (press.js). Seen here because the page cannot reach this world: a script's own event is not trusted, and nothing of the
  // page's calls these listeners. Read: that it was on Stardust, and which draft the control takes away (data-sl-rm). Never the words typed, never
  // a press on the site itself
  const OURS = '#stardust-host, [data-sl-chrome], .sl-cv-stage, .sl-cv-bar, .sl-bd-tools, .nx-stand';
  // (the page can write these marks on what is its own: never on the whole of it, nor on what holds its content)
  const SITE = (x) => x === document.documentElement || x === document.body || x.matches('main:not(.sl-cv-area)') || !!x.querySelector('main:not(.sl-cv-area)');
  const deepest = (x, y) => { let el = document.elementFromPoint(x, y); for (let i = 0; el?.shadowRoot && i < 5; i += 1) { const n = el.shadowRoot.elementFromPoint(x, y); if (!n || n === el) break; el = n; } return el; };
  const saw = (e) => { if (!e.isTrusted || (e.type === 'keydown' && ((e.key !== 'Enter' && e.key !== ' ') || e.repeat))) return;
    const path = e.composedPath().filter((x) => x instanceof Element); const ours = path.filter((x) => !SITE(x)); if (!ours.some((x) => x.matches(OURS))) return;
    // (a click the browser passes on from a label elsewhere is trusted too: what is under the pointer must be what was pressed)
    if (e.type === 'click' && e.detail > 0) { const at = deepest(e.clientX, e.clientY); if (at && !path.includes(at) && !at.contains(path[0])) return; }
    const rm = ours.find((x) => x.hasAttribute('data-sl-rm'))?.getAttribute('data-sl-rm') || '';
    if (!port) connect(); port.postMessage({ pressed: { rm: rm.slice(0, 400) }, ...(navigator.webdriver ? { automated: true } : {}) }); };
  for (const type of ['click', 'keydown', 'drop']) window.addEventListener(type, saw, { capture: true, passive: true });
  // from the background: the split partner's messages, and this page's zoom
  chrome.runtime.onMessage.addListener((m) => { if (m?.__slBoard) window.postMessage({ __sl: 'board' }, '*'); if (m?.__slFollowed) window.postMessage({ __sl: 'followed', data: m.__slFollowed }, '*'); if (m?.__slFrameSaved) window.postMessage({ __sl: 'frame-saved', data: m.__slFrameSaved }, '*'); if (m?.__slRelay) window.postMessage({ __sl: 'relay', data: m.__slRelay }, '*'); if (m?.__slZoom) window.postMessage({ __sl: 'zoom', z: m.__slZoom }, '*'); if (m?.__slSplit != null) window.postMessage({ __sl: 'split', on: !!m.__slSplit }, '*'); if (m?.__slAuth) window.postMessage({ __sl: 'auth', me: m.__slAuth.me || null }, '*'); if (m?.__slConfirm) window.postMessage({ __sl: 'confirm', src: m.__slConfirm.src || '', close: !!m.__slConfirm.close }, '*');
    // the usage data key's page is done (a key kept, shared or removed for this page's data): the overlay reads again; never the key itself
    // what the extension has to say to the person on this page (a site it was not given): a toast of the overlay's
    if (typeof m?.__slNotice === 'string') window.postMessage({ __sl: 'notice', text: m.__slNotice.slice(0, 400) }, '*');
    if (m?.__slKey) window.postMessage({ __sl: 'key', domain: String(m.__slKey.domain || '').slice(0, 253), removed: !!m.__slKey.removed, cancelled: !!m.__slKey.cancelled }, '*'); });
  // a save on this page: every other tab with the overlay rereads the board
  window.addEventListener('message', (e) => { if (e.source !== window || e.data?.__sl !== 'board-changed') return; if (!port) connect(); port.postMessage({ boardChanged: true }); });
  // ↑ / ↓ for a frame's pick, and a gallery save to follow to the real site: both handled by the background
  window.addEventListener('message', (e) => { if (e.source !== window) return; const d = e.data; if (d?.__sl === 'frame-key' || d?.__sl === 'follow') { if (!port) connect(); port.postMessage(d.__sl === 'follow' ? { follow: { id: d.id, url: d.url } } : { frameKey: d.dir }); } });
  // the overlay shown or closed: the background keeps it on this tab across reloads, or not
  window.addEventListener('message', (e) => { if (e.source !== window || e.data?.__sl !== 'shown') return; if (!port) connect(); port.postMessage({ shown: !!e.data.on }); });
  // Save mode on / off, for the page's child frames
  window.addEventListener('message', (e) => { if (e.source !== window || e.data?.__sl !== 'frames') return; if (!port) connect(); port.postMessage({ frames: !!e.data.on }); });
  // the designer's name, kept by the extension for every site
  window.addEventListener('message', (e) => { if (e.source === window && e.data?.__sl === 'name' && typeof e.data.name === 'string') chrome.storage.local.set({ name: e.data.name.slice(0, 40) }); });
  // fire-and-forget to the split partner (no answer, nothing kept open)
  window.addEventListener('message', (e) => { if (e.source !== window || e.data?.__sl !== 'relay-out') return; if (!port) connect(); port.postMessage({ relay: e.data.data }); });
  window.addEventListener('message', (e) => { if (e.source !== window || e.data?.__sl !== 'wall-out') return; if (!port) connect(); port.postMessage({ wallcast: e.data.data }); });
  window.addEventListener('message', (e) => { if (e.source !== window || e.data?.__sl !== 'req') return; if (!port) connect(); const { __sl, pressed, automated, ...m } = e.data; /* (a press is this world's word only: never taken from the page) */ open.add(m.id); keepAlive(); port.postMessage(m); });
})();
