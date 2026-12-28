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
export const pct = (x, d = 0) => (x == null ? '—' : `${(x * 100).toFixed(d)}%`);
export const firstSentence = (t) => { const m = String(t || '').match(/^.*?[.!?](?=\s|$)/); return m ? m[0] : String(t || ''); };
export const clause = (t) => { const m = String(t || '').match(/^.*?(?=[;:]|[.!?](?=\s|$))/); return m && m[0].trim() ? `${m[0].trim()}.` : firstSentence(t); };
export const words = (t, n = 25) => { const w = String(t || '').trim().split(/\s+/); return w.length <= n ? w.join(' ') : `${w.slice(0, n).join(' ')}…`; };
// at most n words, cut at the end of a sentence (a cut mid-sentence reads as broken); one long sentence is cut by words
// (whole sentences while they fit: a cut in mid-sentence reads as broken)
const whole = (t, n) => (countWords(t) <= n ? words(t, n) : sentences(t, n));
// an agent's closing words, at most n of them; the sentence that says what was asked and not done ("Not done: …", to the end of its paragraph) is
// kept beside them, never cut off with the rest
export const closing = (t, n = 60) => { const m = /(?:^|\s)(Not done:\s*\S[^\n]*)/.exec(String(t || '')); if (!m) return whole(t, n);
  const at = m.index + m[0].length - m[1].length; const rest = `${t.slice(0, at)} ${t.slice(at + m[1].length)}`.trim(); return [rest && whole(rest, n), whole(m[1], 60)].filter(Boolean).join(' '); };
export const countWords = (t) => String(t || '').trim().split(/\s+/).filter(Boolean).length;
export const sentences = (t, n) => { const parts = String(t).trim().split(/(?<=[.!?])\s+/); let out = '';
  for (const p of parts) { const next = out ? `${out} ${p}` : p; if (countWords(next) > n) break; out = next; } return out.trim() || words(t, n); };
export const id = (p = 'c') => `${p}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
// the next replies an agent offers the designer, one click each: "a | b" → at most 3, each at most 4 words
export const suggestions = (s) => String(s || '').split('|').map((x) => x.trim().replace(/^["'“]|["'”]$/g, '')).filter((x) => x && x.split(/\s+/).length <= 4).slice(0, 3);
// one plain line, for a name or a title shown in a sentence: no control or direction characters, one space between words, n characters at most
export const plainLine = (s, n = 200) => String(s ?? '').replace(/\p{Cc}+/gu, ' ').replace(/\p{Cf}/gu, '').replace(/\s+/g, ' ').trim().slice(0, n).trim();
