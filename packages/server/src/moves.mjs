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
// The moves (docs/AGENT.md, "The moves"): what Stardust may do with its own interface, in view, inside the answer to a person's request.
// A closed list with its check, as the outputs of act or ask are (intake.mjs). A move only shows: none saves, writes, sends, approves,
// removes or signs in, and there is no row here for those. Sent by act or ask in code (act.moves), by an answer (show), and by the agent
// (the tool move on the engine, the tag <move> in the one call): each time through moveOf.
//   moveOf(raw)              the move, trimmed to what its kind takes, or null
//   movesIn(entries, move)   why one more cannot be made since the person's last request (three at most, one undo), or null
//   pageKnown(path, list)    is this path on the site's own list of its pages, as this server read it (usage.mjs: its index or its sitemap)
//   moveSays(move)           what it asks for, in a few words, when the agent gave none
import { sitePath, pathKey } from './eds-url.mjs';
export const MOVES = ['point', 'view', 'width', 'card', 'page', 'versions', 'undo', 'block'];
export const VIEWS = ['site', 'board', 'full', 'used']; // used: the page as it is used (its signals on)
export const WIDTHS = ['desktop', 'tablet', 'phone'];
export const MOVES_MAX = 3;

const plain = (v) => (typeof v === 'string' ? v.trim() : '');
const TAKES = {
  point: (r) => { const selector = plain(r.selector); return selector && selector.length <= 300 && !/[<{};`\p{C}]/u.test(selector) && { selector }; },
  view: (r) => VIEWS.includes(plain(r.view)) && { view: plain(r.view) },
  width: (r) => WIDTHS.includes(plain(r.width)) && { width: plain(r.width) },
  card: (r) => /^[\w:.-]{1,80}$/.test(plain(r.thread)) && { thread: plain(r.thread) },
  page: (r) => { const path = sitePath(r.path); return path && { path }; },
  versions: () => ({}), undo: () => ({}),
  block: (r) => { const block = plain(r.block).toLowerCase(); return /^[a-z][a-z0-9-]{0,59}$/.test(block) && { block }; } };
export function moveOf(raw) { if (!raw || typeof raw !== 'object') return null; const move = plain(raw.move); if (!MOVES.includes(move)) return null;
  const takes = TAKES[move](raw); return takes ? { move, ...takes } : null; }

export function movesIn(entries, move) { const list = entries || []; const since = list.slice(list.findLastIndex((e) => e.author === 'designer') + 1).filter((e) => e.move);
  return since.length >= MOVES_MAX || (move.move === 'undo' && since.some((e) => e.move.move === 'undo')) ? 'Three moves a request at most, one of them undo: go on without it.' : null; }

// (from the list of the site's own pages that this server read, its index or its sitemap: a page only linked from another, or named by a browser,
// is not one Stardust goes to by itself)
export const pageKnown = (path, list) => { const k = pathKey(path); return !!list && list.by !== 'browser' && ['index', 'sitemap'].includes(list.from) && (list.rows || []).some((c) => pathKey(c?.path) === k); };

// (as it was asked: whether it was done is the interface's to say, which runs it)
export const moveSays = (m) => ({ point: 'Point at the part', view: { site: 'Show the site', board: 'Show the board', full: 'Show the page at full size', used: 'Show the page as it is used' }[m.view], width: `Show the page at ${m.width} width`,
  card: 'Open the card', page: `Open the page ${m.path}`, versions: 'Open Versions', undo: 'Take back the last step', block: `Open the board of the block ${m.block}` })[m.move];
