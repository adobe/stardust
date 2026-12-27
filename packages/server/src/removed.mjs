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
// What was taken away can be put back for a week: a draft of a page (a variant, a changed page), a new page's draft, a draft of the design
// system. A removal needs a real press (acts.mjs), and a press can be a mistake, or steered by a page that draws over the control. Kept
// beside the page it was on, in the person's own space (a draft of the design system: for the site, as the draft was), for seven days
// from the removal and at most thirty at a time. A key of these is deleted with the space's others (retention.mjs) and by itself after the week
// (a person's own of a site, in a personal reach, is named with their id by the store itself: site-access.mjs)
export const WEEK = 7 * 864e5; const MOST = 30;
export const removedKey = (pid, space) => `removed:${pid}${space ? `:${space}` : ''}`; export const removedSiteKey = (site) => `removed:${site}`;
const young = (l, now) => (Array.isArray(l) ? l : []).filter((x) => x?.id && now - Date.parse(x.at) < WEEK);

export async function removedOf(store, key, now = Date.now()) { return young(await store.get(key), now); }
export async function keepRemoved(store, key, item, now = Date.now()) {
  const l = [...(await removedOf(store, key, now)).filter((x) => x.id !== item.id), { ...item, at: new Date(now).toISOString() }].slice(-MOST);
  await store.put(key, l, { ttl: WEEK / 1000 }); return l; }
export async function dropRemoved(store, key, id, now = Date.now()) { const l = (await removedOf(store, key, now)).filter((x) => x.id !== id);
  await store.put(key, l.length ? l : null, { ttl: l.length ? WEEK / 1000 : 60 }); return l; }
// as a page is told of them: never what they hold
export const removedSaid = (l) => l.map(({ id, kind, title, at }) => ({ id, kind, title, at }));
