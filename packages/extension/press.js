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
//   run     a press in the last minute; once. It opens a lease: what follows a run by itself (a look at it, a repair, a second round) goes
//           while the run is open and two minutes after, a few times. A request that has to wait its turn is told at the press (hold): its
//           words, kept as a digest, then go once within the hour
//   save    a press in the last two minutes; the card then asks. One press may save several things: a few cards, while the first is open
// Kept in chrome.storage.session, by tab, where no page can read or write.
export const NOT_PRESSED = 'Stardust saw no press of yours for this, so it was not done. Press it again.';
const LIVES = { remove: 10e3, run: 60e3, save: 120e3 }; const AFTER = { run: 120e3, save: 60e3 }; const MORE = { run: 8, many: 60, save: 12 };
const HOLD_MS = 60 * 60e3; const HOLDS = 20; const HELD = 6; const KEPT = 12;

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
    p.used = true; p.held = (p.held || 0) + 1; // (one press may ask for a few things: "Do these")
    s.holds = [...s.holds.filter((h) => h.until > now()), { d: await digest(words.trim()), until: now() + HOLD_MS }].slice(-HOLDS); await write(tab, s); return true; });
  // a tab opened by a press, or a tab that goes on for it: the press goes there, and is not left behind to be spent twice
  const handOn = async (from, to) => { if (from == null || to == null || from === to) return; const l = await inTurn(from, async () => { const s = await read(from); const go = s.presses.filter((p) => !p.used); s.presses = s.presses.filter((p) => p.used); await write(from, s); return go; });
    await inTurn(to, async () => { const s = await read(to); await write(to, { ...s, presses: [...s.presses, ...l].slice(-KEPT) }); }); };
  const forget = (tab) => inTurn(tab, () => storage.remove(key(tab)));

  // may it go? named: a removal's control must have named the draft (the new interface's do)
  const admit = (tab, { act, subject = '', many = false }, { named = true } = {}) => inTurn(tab, async () => { const s = await read(tab);
    if (act === 'remove') { const p = fresh(s, act).reverse().find((x) => (x.rm ? x.rm.split('\n').includes(subject) : !named)); if (!p) return false;
      if (p.rm) { p.rm = p.rm.split('\n').filter((x) => x !== subject).join('\n'); if (!p.rm) p.used = true; } else p.used = true;
      await write(tab, s); return true; }
    const d = act === 'run' && subject ? await digest(subject) : null; const l = s.leases[act]; const on = !!l && l.left > 0 && (l.open > 0 || l.until > now());
    // (inside a run's lease: the same words again, or none)
    if (on && (!d || l.words.includes(d))) { l.left -= 1; l.open += 1; await write(tab, s); return true; } const held = d && s.holds.find((h) => h.d === d && h.until > now());
    const p = held ? null : fresh(s, act).pop(); if (!p && !held) return false;
    if (held) s.holds = s.holds.filter((h) => h !== held); else p.used = true;
    s.leases[act] = { left: Math.min(MORE.many, (on ? l.left : 0) + (act === 'run' ? (many ? MORE.many : MORE.run) : MORE.save)), open: (l?.open || 0) + 1, until: 0, words: [...(on ? l.words : []), ...(d ? [d] : [])].slice(-6) }; await write(tab, s); return true; });
  // a request that was admitted has ended: what follows it by itself has a while
  const done = (tab, { act }) => inTurn(tab, async () => { const s = await read(tab); const l = s.leases[act]; if (!l) return; l.open = Math.max(0, l.open - 1); l.until = now() + AFTER[act]; await write(tab, s); });
  return { pressed, hold, handOn, forget, admit, done };
}
