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
// the one field each run takes the person's words from: the server reads them there and nowhere else (handlers.mjs), so what is written in
// another field of the request is not what was asked. A run in none of these carries no words of a person's
export const WORDS_IN = { reply: 'text', 'variants/make': 'followUp', 'page/new': 'intent', 'page/change': 'text', 'design/draft/ask': 'text' };
// the words a run was asked with; '' when the request carries none of a person's (a look, a repair); null when what is there is not text,
// which is never taken for none (the server refuses it)
export const wordsOf = (route, b) => { const w = Object.hasOwn(WORDS_IN, route) ? b?.[WORDS_IN[route]] : null; if (w == null) return ''; if (typeof w !== 'string') return null; return b.review && w.trim() === LOOK_WORDS ? '' : w.trim(); };
// what else of the person's a run carries beside its words: compared with them when the same words come again. Not text there: as for the words
const BESIDE = { 'variants/make': ['context', 'constraints'] };
const besideOf = (route, b) => { let all = ''; for (const f of (Object.hasOwn(BESIDE, route) ? BESIDE[route] : [])) { const v = b[f]; if (v == null) continue; if (typeof v !== 'string') return null; if (v.trim()) all += `\n${f}: ${v.trim()}`; } return all; };
// what follows a run by itself and carries no words of a person's, as the overlay marks it: its look at what was made, a repair, a review
const followsRun = (route, b) => route === 'variants/review' || route === 'page/review' || (route === 'reply' && !!(b.review || b.repair));
// a request of files alone: no words, the files given (the new interface sends one that waited behind a working card by itself, later)
const filesAlone = (route, b) => route === 'reply' && Array.isArray(b.refs) && b.refs.length > 0;
// actOf('variants/remove', body) → { act: 'remove' | 'run' | 'save', subject } or null; a run also: many (a migration, whose next pages go
// with it), more (what goes beside its words), and when it carries no words: follows (it follows a run by itself), files (files alone)
export function actOf(route, body) {
  const r = String(route || '').replace(/\/{2,}/g, '/').replace(/^\/?(api\/)?/, '').replace(/\/+$/, '');
  const b = body && typeof body === 'object' ? body : {};
  if (Object.hasOwn(REMOVE, r)) return { act: 'remove', subject: REMOVE[r](b) };
  if (RUN.has(r)) { const subject = wordsOf(r, b); const more = besideOf(r, b);
    return { act: 'run', subject: more === null ? null : subject, many: r === 'design/draft/migrate', ...(more ? { more } : {}), ...(subject === '' && followsRun(r, b) ? { follows: true } : subject === '' && filesAlone(r, b) ? { files: true } : {}) }; }
  if (SAVE.has(r)) return { act: 'save', subject: '' };
  return null;
}
