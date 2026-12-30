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
// It asks first (the hello): when it starts in a document, and each time it connects, it asks the background whether this document may have
// the overlay. The background answers from what the browser says of the sender, never from the page (gate.js). Until a yes the bridge passes
// nothing, either way, and tells the page nothing; what the page asked meanwhile goes on after the yes, in its order. On a no it takes
// itself out: its listeners go, its connection is closed, nothing of it is left in the page. After a yes it gives the overlay the values
// the extension has for it, when the overlay's file asks (an extension's build of overlay.js starts only then, with those values).
(() => { if (window.__slBridge) return; window.__slBridge = true; let port = null; const open = new Set(); let ping = null;
  // the background's answer on the connection there is (said: a promise of yes or no), whether this document had a yes (had), and what
  // the bridge listens to (undo: how each listener is taken off again)
  let said = Promise.resolve(false); let answer = () => {}; let had = false; const undo = [];
  const on = (type, fn, opts) => { window.addEventListener(type, fn, opts); undo.push(() => window.removeEventListener(type, fn, opts)); };
  // every open request fails instead of waiting forever
  const lose = () => { for (const id of open) window.postMessage({ __sl: 'res', id, done: true, error: 'Lost the connection to Stardust. Try again.', lost: true }, '*'); open.clear(); };
  // A no, or an extension that is no longer there: the bridge takes itself out. A document that never had a yes is told nothing; one that
  // had the overlay is told that its bridge is gone ('gone': the overlay takes itself away, and the next start is a whole one)
  const leave = () => { for (const off of undo.splice(0)) off(); if (ping) { clearInterval(ping); ping = null; } const p = port; port = null; try { p?.disconnect(); } catch {} window.__slBridge = false;
    if (had) { lose(); window.postMessage({ __sl: 'gone' }, '*'); } else open.clear(); };
  // Chrome stops the background's service worker after ~30 s without incoming messages, even mid-fetch (a model reply thinks for longer): ping it while a request is open
  const keepAlive = () => { if (ping) return; ping = setInterval(() => { if (!open.size) { clearInterval(ping); ping = null; return; } try { port?.postMessage({ ping: true }); } catch {} }, 20000); };
  // a connection starts with the question (a document that had its yes says so: the service worker stopped meanwhile, or the page came back
  // from the back-forward cache); the answer is the first thing read on it
  const connect = () => { const p = chrome.runtime.connect({ name: 'stardust-live' }); port = p; said = new Promise((ok) => { answer = ok; }); const heard = answer; p.postMessage({ hello: had ? 'again' : true });
    if (navigator.webdriver) send({ automated: true }); /* (a browser that a program drives says so from its first message: a tests' build alone listens, press.js) */
    p.onMessage.addListener((m) => { if (p !== port) return; if ('hello' in m) { if (m.hello === true) { had = true; heard(true); give(); } else { heard(false); leave(); } return; } if (!had) return; if (m.done) open.delete(m.id); window.postMessage({ __sl: 'res', ...m }, '*'); });
    // if it is stopped anyway, every open request fails instead of waiting forever
    p.onDisconnect.addListener(() => { void chrome.runtime.lastError; heard(false); if (p !== port) return; port = null; lose(); }); };
  // what goes to the background: on a connection the background said yes on, never before (what waits for the answer goes on in its order)
  const send = (m) => { try { if (!port) connect(); } catch { leave(); return; } const p = port; said.then((yes) => { if (!yes) return; try { p.postMessage(m); } catch { if (p === port) { port = null; lose(); } } }); };
  // the overlay's values for this start, from the background: kept here, in the extension's world, and given to the overlay's file for each
  // question it asks ('start?', a message of the page's own window that names the question), once the background has said yes
  let values = null; const asks = []; let given = false;
  const give = () => { if (!had || !values) return; for (const ask of asks.splice(0)) window.postMessage({ __sl: 'start', ask, values }, '*'); };
  on('message', (e) => { if (e.source !== window || e.data?.__sl !== 'start?' || typeof e.data.ask !== 'string') return; asks.push(e.data.ask.slice(0, 40)); if (asks.length > 8) asks.shift(); give(); });
  // a page kept by the back-forward cache comes back with its connection closed: the port is forgotten, what was open fails, and the bridge
  // connects again, with its question
  on('pageshow', (e) => { if (!e.persisted) return; const p = port; port = null; try { p?.disconnect(); } catch {} lose(); try { connect(); } catch { leave(); } });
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
    send({ pressed: { rm: rm.slice(0, 400) }, ...(navigator.webdriver ? { automated: true } : {}) }); };
  for (const type of ['click', 'keydown', 'drop']) on(type, saw, { capture: true, passive: true });
  // from the background: the overlay's values for a start (the reply says whether this document has its yes: the background puts the
  // overlay's file in only then), the split partner's messages, and this page's zoom; before a yes the page is told none of them.
  // A start that only brings the overlay back (restore: a page that loaded, not the icon's click) is given to a document once, when no
  // start was given there before: the overlay's file starts a moment after it is put in, and the same start asked again meanwhile gets
  // a no here, so the file is not put in twice (a second file closes the overlay, as a second click on the icon does)
  const told = (m, _sender, reply) => { if (m?.__slStart) { if (m.restore && given) { reply(false); return undefined; } values = m.__slStart; try { if (!port) connect(); } catch { reply(false); leave(); return undefined; } said.then((yes) => { if (yes) given = true; reply(yes); if (yes) give(); }); return true; }
    if (!had) return undefined; if (m?.__slBoard) window.postMessage({ __sl: 'board' }, '*'); if (m?.__slFollowed) window.postMessage({ __sl: 'followed', data: m.__slFollowed }, '*'); if (m?.__slCode) window.postMessage({ __sl: 'code', on: !!m.__slCode.on }, '*'); if (m?.__slFrameSaved) window.postMessage({ __sl: 'frame-saved', data: m.__slFrameSaved }, '*'); if (m?.__slRelay) window.postMessage({ __sl: 'relay', data: m.__slRelay }, '*'); if (m?.__slZoom) window.postMessage({ __sl: 'zoom', z: m.__slZoom }, '*'); if (m?.__slSplit != null) window.postMessage({ __sl: 'split', on: !!m.__slSplit }, '*'); if (m?.__slAuth) window.postMessage({ __sl: 'auth', me: m.__slAuth.me || null }, '*'); if (m?.__slConfirm) window.postMessage({ __sl: 'confirm', src: m.__slConfirm.src || '', close: !!m.__slConfirm.close }, '*');
    // the usage data key's page is done (a key kept, shared or removed for this page's data): the overlay reads again; never the key itself
    // what the extension has to say to the person on this page (a site it was not given): a toast of the overlay's
    if (typeof m?.__slNotice === 'string') window.postMessage({ __sl: 'notice', text: m.__slNotice.slice(0, 400) }, '*');
    if (m?.__slKey) window.postMessage({ __sl: 'key', domain: String(m.__slKey.domain || '').slice(0, 253), removed: !!m.__slKey.removed, cancelled: !!m.__slKey.cancelled }, '*'); return undefined; };
  chrome.runtime.onMessage.addListener(told); undo.push(() => chrome.runtime.onMessage.removeListener(told));
  // a save on this page: every other tab with the overlay rereads the board
  on('message', (e) => { if (e.source !== window || e.data?.__sl !== 'board-changed') return; send({ boardChanged: true }); });
  // ↑ / ↓ for a frame's pick, and a gallery save to follow to the real site: both handled by the background
  on('message', (e) => { if (e.source !== window) return; const d = e.data; if (d?.__sl === 'frame-key' || d?.__sl === 'follow') send(d.__sl === 'follow' ? { follow: { id: d.id, url: d.url } } : { frameKey: d.dir }); });
  // the overlay shown or closed: the background keeps it on this tab across reloads, or not
  on('message', (e) => { if (e.source !== window || e.data?.__sl !== 'shown') return; send({ shown: !!e.data.on }); });
  // Save mode on / off, for the page's child frames
  on('message', (e) => { if (e.source !== window || e.data?.__sl !== 'frames') return; send({ frames: !!e.data.on }); });
  // the designer's name, kept by the extension for every site
  on('message', (e) => { if (had && e.source === window && e.data?.__sl === 'name' && typeof e.data.name === 'string') chrome.storage.local.set({ name: e.data.name.slice(0, 40) }); });
  // fire-and-forget to the split partner (no answer, nothing kept open)
  on('message', (e) => { if (e.source !== window || e.data?.__sl !== 'relay-out') return; send({ relay: e.data.data }); });
  on('message', (e) => { if (e.source !== window || e.data?.__sl !== 'wall-out') return; send({ wallcast: e.data.data }); });
  on('message', (e) => { if (e.source !== window || e.data?.__sl !== 'req') return; const { __sl, pressed, automated, hello, ...m } = e.data; /* (a press, and the question, are this world's word only: never taken from the page) */ open.add(m.id); keepAlive(); send(m); });
  // the question, asked as the bridge starts in its document
  try { connect(); } catch { leave(); }
})();
