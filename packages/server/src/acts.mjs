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
// The three acts of a page that must start with the person's own press (docs/security.md, "The extension"): taking a draft away, starting a run
// of the model's, saving to the site. One table, read by the extension's background (packages/extension/press.js) and by anything of the
// server's that asks the same question. A route in none of the three needs no press.
const REMOVE = {
  'variants/remove': (b) => `${b.setId}:${b.slug}`,
  'thread/delete': (b) => `${b.threadId}`,
  'design/draft/remove': (b) => `${b.id}`,
  'design/draft/page/remove': (b) => `${b.id}:${b.path}`,
  reset: () => 'reset', // (the page from scratch: every comment of it)
};
// what a person asks for, and what follows from it by itself: a look at what was made, a second round
// (reading usage data and files given, optel/issues and findings/attachments, are no runs of the person's: they go as they went)
const RUN = new Set(['reply', 'variants/make', 'page/new', 'page/change', 'fix', 'design/draft/ask', 'design/draft/migrate', 'variants/review', 'page/review']);
const SAVE = new Set(['pages/write', 'pages/code', 'blocks/code', 'pages/rules', 'pages/design', 'views/eds']);
export const RUN_ROUTES = [...RUN]; export const SAVE_ROUTES = [...SAVE]; export const REMOVE_ROUTES = Object.keys(REMOVE);

// Stardust's own look at what a run made (the overlay's cvReview): a request of the comment, in these words, and nobody's
export const LOOK_WORDS = 'Look at the result as drawn and fix what is off.';
// the words a run was asked with; '' when the request carries none of a person's (a look, a repair)
export const wordsOf = (b) => { const w = b?.text ?? b?.followUp ?? b?.intent; return typeof w !== 'string' || (b.review && w.trim() === LOOK_WORDS) ? '' : w.trim(); };
// actOf('variants/remove', body) → { act: 'remove' | 'run' | 'save', subject } or null
export function actOf(route, body) {
  const r = String(route || '').replace(/\/{2,}/g, '/').replace(/^\/?(api\/)?/, '').replace(/\/+$/, '');
  const b = body && typeof body === 'object' ? body : {};
  if (Object.hasOwn(REMOVE, r)) return { act: 'remove', subject: REMOVE[r](b) };
  if (RUN.has(r)) return { act: 'run', subject: wordsOf(b), many: r === 'design/draft/migrate' };
  if (SAVE.has(r)) return { act: 'save', subject: '' };
  return null;
}
