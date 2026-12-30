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
// Stardust — the person's yes to what is sent. Stardust sends the page it is opened on, and more, to its server, and the server to a model's
// provider. So before the first page is read, a window of the extension (consent.html) says what is sent and to whom, and only the person's
// click there starts it. Until then nothing of a page leaves: the background gives no page the overlay and answers no page's bridge.
//   The words are the package's (consent.html) with what is the deployment's own from consent.json (an add-on folder's file replaces the empty one):
//     { words, model, sends: [more lines], more, privacy }   words: a number. When what is said changes in what it means, it goes up, and
//     everyone is asked again; WORDS is the same for the package's own part
//   The yes is kept in this browser (chrome.storage.local `consent`: { v, at }), where no page can write. The options page shows it, and takes it
//   back: every tab's overlay goes, and nothing is sent until a new yes.
//   A test build (build.mjs --test-hosts) has its yes from the start, as it has every site: nobody is there to click. A test that is about this asks
//   for the window with `consent:ask` in chrome.storage.session.
export const WORDS = 1;
export function createConsent({ api = chrome, config = async () => ({}), now = () => new Date().toISOString() } = {}) {
  // the deployment's part, a file of the package
  let own = null; const file = () => (own ||= fetch(api.runtime.getURL('consent.json')).then((r) => (r.ok ? r.json() : {})).catch(() => ({})));
  const version = async () => `${WORDS}.${Number((await file()).words) || 0}`;
  const kept = async () => (await api.storage.local.get('consent')).consent || null;
  async function given() { if ((await config())?.testHosts && !(await api.storage.session.get('consent:ask'))['consent:ask']) return true; return (await kept())?.v === await version(); }
  const give = async () => { await api.storage.local.set({ consent: { v: await version(), at: now() } }); };
  const take = () => api.storage.local.remove('consent');
  // for the window and the options page: what the deployment says of itself, and when the yes was given (null: none, or one to other words)
  async function state() { const f = await file(); const text = (v, n) => (typeof v === 'string' ? v.slice(0, n) : ''); const k = await kept();
    return { given: await given(), at: k && k.v === await version() ? k.at : null, model: text(f.model, 200), sends: (Array.isArray(f.sends) ? f.sends : []).map((x) => text(x, 300)).filter(Boolean).slice(0, 6), more: text(f.more, 400), privacy: /^https:\/\/\S+$/.test(f.privacy || '') ? f.privacy : '' }; }
  return { given, give, take, state, version }; }
