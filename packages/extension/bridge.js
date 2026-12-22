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
  const connect = () => { const p = chrome.runtime.connect({ name: 'stardust-live' }); port = p; p.onMessage.addListener((m) => { if (m.done) open.delete(m.id); window.postMessage({ __sl: 'res', ...m }, '*'); });
    // if it is stopped anyway, every open request fails instead of waiting forever (a port let go before, whose end is reported late, ends nothing of the one in hand)
    p.onDisconnect.addListener(() => { void chrome.runtime.lastError; if (port !== p) return; port = null; for (const id of open) window.postMessage({ __sl: 'res', id, done: true, error: 'Lost the connection to Stardust. Try again.' }, '*'); open.clear(); }); };
  // a page the browser brings back from its own cache (Back, Forward) comes with a port the browser closed while the page was away,
  // and nothing here was told: the port is let go, so the next message connects again, and what was open fails instead of waiting forever
  window.addEventListener('pageshow', (e) => { if (!e.persisted || !port) return; try { port.disconnect(); } catch {} port = null; for (const id of open) window.postMessage({ __sl: 'res', id, done: true, error: 'Lost the connection to Stardust. Try again.' }, '*'); open.clear(); });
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
  window.addEventListener('message', (e) => { if (e.source !== window || e.data?.__sl !== 'req') return; if (!port) connect(); const { __sl, ...m } = e.data; open.add(m.id); keepAlive(); port.postMessage(m); });
})();
