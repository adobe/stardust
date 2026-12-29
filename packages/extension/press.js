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
// Stardust — the press: a page's request that takes a draft away, starts a run or saves goes only after a real press of the person's on
// Stardust's own controls. The overlay and the page's scripts share one world, so neither the overlay's word nor a message of the page's says
// that anybody pressed; the bridge's isolated world does (bridge.js: the browser's own trusted events). What this proves: a person pressed
// something of Stardust's in this tab, just now, and for a removal that the control pressed named that very draft. What it cannot prove is
// what they believed they pressed: the control is drawn in the page. So a save still ends in the extension's own card, and a draft taken
// away can be put back for a week.
//
//   remove  a press in the last 10 s whose control names the draft; once
//   run     a press in the last minute; once. It opens a lease, a few requests long: the same words again, with the same beside them, go
//           while the run is open and two minutes after, and so does a request of files alone; what follows a run by itself and carries
//           no words (its look at what was made, a review, a repair) goes for ten minutes after, as long as the overlay may take for it;
//           nothing else without words does, but a migration's next pages. A request that leaves later than its
//           press lasts is told at the press (hold): its words, kept as a digest, then go once within the hour
//   save    a press in the last two minutes; the card then asks. One press may save several things: a few cards, while the first is open
// Kept in chrome.storage.session, by tab, where no page can read or write.
export const NOT_PRESSED = 'Stardust saw no press of yours for this, so it was not done. Press it again.';
// (Stardust's own look, review or repair that came too late to go: the person pressed nothing for it, and has nothing to press again)
export const LOOK_SKIPPED = 'Stardust did not look again at what it made: too much time had passed since you asked. What was made is kept as it is.';
export const refusalOf = (a) => (a?.act === 'run' && a.follows ? LOOK_SKIPPED : NOT_PRESSED);
const LIVES = { remove: 10e3, run: 60e3, save: 120e3 }; const AFTER = { run: 120e3, save: 60e3 }; const MORE = { run: 8, many: 60, save: 12 };
// how long after a run what follows it by itself with no words may still go (the overlay's own look at what was made can take minutes)
const FOLLOW_MS = 10 * 60e3;
const HOLD_MS = 60 * 60e3; const HOLDS = 20; const HELD = 6; const KEPT = 12;
// What a build asks for before one of the three: a press, in every build, with the new interface's switch or without it. Only a test build
// (--test-hosts) in a tab that a program drives goes without (null), unless a test asks for the press (strict). named: whether the
// interface's controls name the draft a removal is for (the new interface's do)
export const pressAsked = (built, { automated = false, strict = false, ui = 'off' } = {}) => (built?.testHosts && automated && !strict ? null : { named: ui === 'next' });

export function createPress({ storage, now = () => Date.now(), digest }) {
  const key = (tab) => `press:${tab}`; const busy = new Map();
  // one at a time for a tab: a press is stored before the request that follows it is asked about
  const inTurn = (tab, f) => { const p = (busy.get(tab) || Promise.resolve()).then(f); const q = p.catch(() => {}); busy.set(tab, q); q.then(() => { if (busy.get(tab) === q) busy.delete(tab); }); return p; };
  const read = async (tab) => ({ presses: [], leases: {}, holds: [], ...(await storage.get(key(tab)))[key(tab)] });
  const write = (tab, s) => storage.set({ [key(tab)]: s });
  const fresh = (s, act) => s.presses.filter((p) => !p.used && now() - p.at <= LIVES[act]);

  // a press, as the bridge saw it: what its control takes away, when it says so
  const pressed = (tab, { rm = '' } = {}) => inTurn(tab, async () => { const s = await read(tab);
    s.presses = [...s.presses.filter((p) => now() - p.at <= LIVES.save), { at: now(), rm: typeof rm === 'string' ? rm.slice(0, 400) : '' }].slice(-KEPT); await write(tab, s); });
  // a request that waits its turn: the press that asked for it is spent on its words
  const hold = (tab, words) => inTurn(tab, async () => { const s = await read(tab); const p = s.presses.filter((x) => now() - x.at <= LIVES.run && (x.held ? x.held < HELD : !x.used)).pop(); if (!p || typeof words !== 'string' || !words.trim()) return false;
    const d = await digest(words.trim()); if ((p.told || []).includes(d)) return true; // (the same words told twice at one press are kept once)
    p.used = true; p.held = (p.held || 0) + 1; p.told = [...(p.told || []), d]; // (one press may ask for a few things: "Do these")
    s.holds = [...s.holds.filter((h) => h.until > now()), { d, until: now() + HOLD_MS }].slice(-HOLDS); await write(tab, s); return true; });
  // a tab opened by a press, or a tab that goes on for it: the press goes there, and is not left behind to be spent twice
  const handOn = async (from, to) => { if (from == null || to == null || from === to) return; const l = await inTurn(from, async () => { const s = await read(from); const go = s.presses.filter((p) => !p.used); s.presses = s.presses.filter((p) => p.used); await write(from, s); return go; });
    await inTurn(to, async () => { const s = await read(to); await write(to, { ...s, presses: [...s.presses, ...l].slice(-KEPT) }); }); };
  const forget = (tab) => inTurn(tab, () => storage.remove(key(tab)));

  // may it go? named: a removal's control must have named the draft (the new interface's do)
  const admit = (tab, { act, subject = '', more = '', many = false, follows = false, files = false }, { named = true } = {}) => inTurn(tab, async () => { const s = await read(tab);
    if (typeof subject !== 'string') return false; // (words that are not text: acts.mjs)
    if (act === 'remove') { const p = fresh(s, act).reverse().find((x) => (x.rm ? x.rm.split('\n').includes(subject) : !named)); if (!p) return false;
      if (p.rm) { p.rm = p.rm.split('\n').filter((x) => x !== subject).join('\n'); if (!p.rm) p.used = true; } else p.used = true;
      await write(tab, s); return true; }
    // (d: the words, as a hold knows them; all: the words with what else of the person's goes beside them, as a lease keeps them)
    const d = act === 'run' && subject ? await digest(subject) : null; const all = d && more ? await digest(`${subject}\n${more}`) : d;
    const l = s.leases[act]; const live = (until) => !!l && l.left > 0 && (l.open > 0 || until > now()); const on = live(l?.until || 0);
    // (inside a lease. A run: the same words again with the same beside them; with none, only what follows a run by itself and a
    // migration's next page, which have longer, and a request of files alone. A save: the next card)
    const inside = d ? on && l.words.includes(all) : act !== 'run' || files ? on : (follows || (many && !!l?.many)) && live(Math.max(l?.until || 0, l?.follow || 0));
    if (inside) { l.left -= 1; l.open += 1; await write(tab, s); return true; } const held = d && s.holds.find((h) => h.d === d && h.until > now());
    const p = held ? null : fresh(s, act).pop(); if (!p && !held) return false;
    if (held) s.holds = s.holds.filter((h) => h !== held); else p.used = true;
    s.leases[act] = { left: Math.min(MORE.many, (on ? l.left : 0) + (act === 'run' ? (many ? MORE.many : MORE.run) : MORE.save)), open: (l?.open || 0) + 1, until: 0, words: [...(on ? l.words : []), ...(all ? [all] : [])].slice(-6), ...(many || (on && l.many) ? { many: true } : {}) }; await write(tab, s); return true; });
  // a request that was admitted has ended: what follows it by itself has a while
  const done = (tab, { act }) => inTurn(tab, async () => { const s = await read(tab); const l = s.leases[act]; if (!l) return; l.open = Math.max(0, l.open - 1); l.until = now() + AFTER[act]; if (act === 'run') l.follow = now() + FOLLOW_MS; await write(tab, s); });
  return { pressed, hold, handOn, forget, admit, done };
}
