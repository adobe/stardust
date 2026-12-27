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
// "Go on from here": an answer that stopped is gone on with, not made again. The overlay sends what had come of it (the looks planned, the
// rules written so far), since nothing of an unfinished answer is kept on the server; the model is told to finish those.
const clip = (s, n) => String(s ?? '').slice(0, n);
const flat = (s, n) => clip(String(s ?? '').replace(/\s+/g, ' ').trim(), n);
const NAME = /^[a-z][a-z0-9-]{0,59}$/i;

/** what a request says had come, checked: { asked, left, looks: [{ class, title, what, css }] }, or null */
export function partialOf(p) {
  if (!p || typeof p !== 'object' || Array.isArray(p)) return null;
  const looks = (Array.isArray(p.looks) ? p.looks : []).filter((l) => l && NAME.test(String(l.class || ''))).slice(0, 8)
    .map((l) => ({ class: String(l.class), title: flat(l.title, 80), what: flat(l.what, 400), css: clip(l.css, 16000).trim() }));
  const left = Math.min(8, Math.max(0, Math.trunc(Number(p.left)) || 0));
  return looks.length || left ? { asked: clip(p.asked, 2000).trim(), left, looks } : null;
}

/** the same in words for the model, after the person's own; '' when there is nothing */
export function goOnWords(p) {
  const q = partialOf(p);
  if (!q) return '';
  const one = (l) => `- "${l.class}"${l.title ? ` (${l.title})` : ''}${l.what ? `: ${l.what}` : ''}\n${l.css ? `  Written before it stopped:\n\`\`\`css\n${l.css.replaceAll('```', '')}\n\`\`\`` : '  Nothing of it was written.'}`;
  return `\n\nYour last answer stopped before it was done.${q.asked ? ` It answered this request: "${q.asked}"` : ''}\n${q.looks.length ? `What was planned and not finished:\n${q.looks.map(one).join('\n')}\nFinish each one under the same class name, going on from the rules written: keep what is there unless it is wrong, and give the whole of its CSS. ` : ''}${q.left ? `${q.left} more ${q.left === 1 ? 'was' : 'were'} asked for and not begun: make ${q.left === 1 ? 'it' : 'them'} too. ` : ''}Do not make again what is already made.`;
}
