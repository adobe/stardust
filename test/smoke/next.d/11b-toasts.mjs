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
// Step 11: the toasts that stay. With the switch on a message that goes by itself is a confirmation only: every statement of the overlay that
// raises one is in a list below, by its words, or answers the switch itself. A new one makes this red: say it where it belongs (a card, a note
// beside the control, the toolbar's line) or say here why not.
const must = (ok, words, seen) => { if (!ok) throw new Error(`${words}: ${JSON.stringify(seen, null, 1).slice(0, 1600)}`); };

// confirmations that stay, and one hint for touch
const STAY = [
  "'Long-press to add a part.'",
  "r?.error ? `Not kept: ${r.error}` : o.id === 'neither'", // (with the switch on its failure is said in the question: tasteAsk)
  "'The prompt is copied.'",
  '`Already on the board: ${res.entry.label}`',
  '`Saved: ${res.entry.label} · reading the real thing',
  '`Saved: ${res.entry.label}${res.entry.qualities',
  '`Removed: ${r.label}`',
  '`${n.name} is off the board.`, 4000',
  '`${n.name} is off the board: its change is switched off',
  "`${n.name} is off the board.`, 6000, { label: 'Not my taste'",
  "w?.error ? `Not noted: ${w.error}` : 'Noted: not your taste.",
  "'Its address is copied.'",
  '`Hi ${given}. Comments and changes on this page',
  '`Hi ${n}. Comments and changes on this page',
  "'The link is copied.'",
];
// where a note or a line of the new interface has no place on the screen (its control is hidden, the line is too short for the words): never lost
const LAST = { 'function nxNotKept(': ['say, 3500'], 'kit.say = (': ['words, 5000'], 'function nxBarSay(': ['words, time'], 'function nxBarStand(': ['nxPlain(pass), 4000'], 'function nxNote(': ['nxPlain(words), Math.max(ms, 5000)'] };
// what only today's interface reaches: the line that keeps the new one out of it, and what is said behind it
const TODAY = {
  // (each of the three gives the words to the frame's card: nxSayFor)
  "NEXT ? nxSeam('pvSave:say', 'pvSave', st, vs)": ["h.replace(/<[^>]+>/g, '')"],
  "nxOn('pvRun', (o) => {": ["'Variants are being made: wait for them", "'The files are still being read.'"],
  "nxOn('npRun', (o) => {": ["'Something is being made on this board"],
  'function xrAskBar(o = {}) { if (NEXT) return nxAskFocus(o);': ["'The path: lowercase words", "'The files are still being read.'", '`The request did not go: ${msg}.'],
  "async function dsPushFrom(id, name, back = false) { if (!id) return; if (NEXT) { const r = nxSeam('dsPushFrom'": ["'Getting the design system ready to push"],
  "if (NEXT) return nxDoThese();": ["'Something is being made: wait for it, or stop it.'", '`Nothing was started:'],
  'async function analyse() { if (NEXT) return nxSigOpen(': ['r.audienceLine'],
  "if (NEXT) { const r = nxSeam('versionsMenu'); if (r !== undefined) return r; }": ['x.error, 4000); versionsMenu()'],
  "r.error) { nxEach('saveVersion:failed', r.error); return; }": ['r.error, 4000'],
  'if (NEXT) return nxModelSaid(r, x);': ['x?.error ? `No split view:'],
  "function dsSay(ev, t = null) { if (NEXT) { const r = nxSeam('dsSay', ev, t); if (r !== undefined) return r; }": ['String(ev.brief || ev.said)', 'ev.note, 10000', "`Following this site's design system", "`Stardust is not reading this site's design system", '"GitHub does not accept the GitHub token', '"The GitHub token the extension has cannot read'],
  'async function tnImageDrop(file, target, at) { if (NEXT) { await nxPicDrop(file, target, at); return; }': ["'Only an image can be dropped", "'Drop the image on a picture.'", "'Use a PNG, JPEG, GIF or WebP image.'", "'That image is over 15 MB", "'Placing the image…'", "up.error || 'The image did not upload.'", "'The image is on the page.'"],
  'async function sysStart() { if (NEXT) return nxSiteStart();': ["'That redesign is not there any more.'"],
  'async function sysMigrate(path) { if (NEXT) return nxMigrate(path);': ['`Stardust is migrating ${cvPageName(path)}', '`Not migrated: ${r.error}`', '`${cvPageName(path)} migrated:'],
  "async function migShow(id, path) { if (NEXT) { const r = nxSeam('migShow', id, path); if (r !== undefined) return r; }": ['`${path}, migrated to'],
  "if (NEXT) { const r = nxSeam('sysEdit', changes, note); if (r !== undefined) return r; }": ['`Not changed: ${r?.error', "sysLine(c?.say) || 'Changed.'"],
  "if (NEXT) { const r = nxSeam('sysAsk', text, on); if (r !== undefined) return r; }": ["'Stardust is changing the draft…'", '`Not changed: ${r.error}`', "r.say || 'Nothing changed.'", "round === 1 ? 'Looking at what changed", 'sysLine(numbers) ||'],
  'if (NEXT) return nxMadeSave(name, mm);': ["'Saving a direction to the site needs", '`Not saved: ${ex.error}`', '`Not saved: ${w.error}`', '`The ${cvWords(m.block.direction.slug', "'Saving a block to the site needs", '`${cvWords(name)} is saved as a new block'],
  'if (NEXT && nxStopped(tid, r)) return;': ['`It could not be stopped: ${r.error}`', "r?.done ? 'It was already done.'"],
  "nxOn('bdAct', (k, b, n) => { if (k !== 'approve' || !n.mig || !CV.system) return undefined; nxSysApprove(n); return null; });": ["r.page.status === 'approved' ? `Approved:"],
  "data-m=\"aside\"${NEXT && PV.running ? ' disabled": ["'Variants are being made: set them aside"],
  'if (dr && NEXT) nxDraftOpen();': ["'That draft is not there any more.'", '`Draft “${x.variant.title'],
  'if (nt && NEXT) nxDraftOpen();': ["'That new page is not there any more.'", 'x.written ? `The new page'],
  // the drafts' list in the project's window, the comment's own card, the bar and the menus of today: the new interface draws its own
  "nxOn('sysPrompt'": ["'Select it and copy it"],
  'async function redesignCard() {': ["r.error || 'Could not open the redesign'", "'Crafting a new design is not built yet.'", '`Not written: ${w.error}`', '`Written and previewed: ${w.url}`'],
  'function edOpen(t) {': ['r.error, 4000', "'Drop the image on a picture.'", "'That is not an image.'", "'Placing the image…'", "up.error || 'The image did not upload.'", "'The image is on the page.'"],
  "nxOn('usageOpen'": ["'Read the page\\'s real usage data first.'", "'Nothing to fix.'", 'x.error); }); }; });', "'A redesign is already running.'", "'This site cannot show a redesign in place yet.'", '`Section ${ev.id}:'],
  'async function migHere() {': ['`Stardust is migrating this page', '`Not migrated: ${r.error}`'],
  'function wireStart(prompt) {': ["'Copied'"],
  // the redesign prepared for a page (its flow is "direct"), which has one interface
  'async function directRun(ask) {': ['`${b.dataset.tool} is not connected here.`', "'Connectors are not built yet.'", "r.error || 'No redesign is prepared", "'Select anything on the page and tell Stardust", "'Every word and image kept."],
};

export default async (h) => {
  await h.step('the toasts that stay: every message that goes by itself is a confirmation of the list, or answers the switch', async () => {
    const source = await (await fetch(`${h.api}/overlay.js`)).text();
    const known = [...STAY, ...Object.values(LAST).flat(), ...Object.values(TODAY).flat()];
    const met = new Set();
    const more = [];
    let n = 0;
    source.split('\n').forEach((line, i) => {
      if (/^\s*(\/\/|\*)/.test(line)) return;
      for (const m of line.matchAll(/(?<![\w$.'"-])toast\(/g)) {
        const before = line.slice(0, m.index);
        if (/function $/.test(before) || /(^|\s)\/\/ [^'"`]*$/.test(before)) continue;
        n += 1;
        // it answers the switch itself: NEXT ? … : toast( · if (NEXT) … else toast( · if (!NEXT) toast(
        if (/NEXT \?.*:\s*$/.test(before.slice(-260)) || /if \(NEXT\b.*\belse (if \([^()]*\) )?$/.test(before.slice(-420)) || /!NEXT\b[^;]*$/.test(before)) continue;
        const words = line.slice(m.index + 6);
        const k = known.find((w) => words.startsWith(w));
        if (k) met.add(k); else more.push(`${i + 1}: ${words.slice(0, 90)}`);
      }
    });
    must(n > 100, 'the statements are found', n);
    must(!more.length, 'messages that go by themselves, and are in no list', more);
    must(known.every((w) => met.has(w)), 'in a list, and nowhere in the overlay any more', known.filter((w) => !met.has(w)));
    const doors = [...Object.keys(LAST), ...Object.keys(TODAY)].filter((d) => !source.includes(d));
    must(!doors.length, 'what keeps the new interface out is there', doors);
  });
};
