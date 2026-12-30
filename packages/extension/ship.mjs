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
// What the overlay keeps on the window for the tests and can save, change the draft or start a model's work, left out of a build people get.
// The overlay runs in the page's own world, where a script of the site can put a setter on window.__slPvSave before Stardust comes, or say
// that this is an automated browser (navigator.webdriver): taken off afterwards (nxTestsOnly) is too late for the first, and is not done for
// the second. So a build without --test-hosts never puts them there, with the new interface's switch or without it. What the page can do otherwise with the overlay
// it is drawn beside is held by the press (press.js). Each cut must fit exactly once: a build that finds one changed fails and says which.
const NAMES = ['__slPvSave', '__slPvSaveCode', '__slPvSaveVersion', '__slVariantsWritten', '__slNpSave', '__slSaveDirection', '__slCvSaveCode', '__slGateRead', '__slAsk', '__slReply', '__slTextEdit', '__slActOrAsk', '__slDrafts'];
const CUTS = [
  ...NAMES.map((name) => [`window.${name} = `, `;({}).${name} = `]),
  ['window.__slSystem = { migrate: (path) => sysMigrate(path), ask: (text, on) => sysAsk(text, on), edit: (changes, note) => sysEdit(changes, note), ', 'window.__slSystem = { '],
  ["change: async (changes, note = '') => { const r = await api('design/draft/change'", "change: async (changes, note = '') => { return null; const r = await api('design/draft/change'"],
  ['pages: { state: PV, gate: async (setId) => { const said = [];', 'pages: { state: PV, gate: async (setId) => { return null; const said = [];'],
  ['Object.assign(window.__slNext, { undo: () => nxUndo(), redo: () => nxRedo() });', ''],
  // nothing left to take off
  ['  function nxTestsOnly() {\n    if (navigator.webdriver) return;\n', '  function nxTestsOnly() {\n    if (window) return;\n'],
];
export function withoutTestHooks(source) {
  let out = source;
  for (const [from, to] of CUTS) {
    const n = out.split(from).length - 1;
    if (n !== 1) throw new Error(`the overlay's "${from.trim().slice(0, 70)}" is there ${n} times, not once: packages/extension/ship.mjs names what a build leaves out`);
    out = out.replace(from, () => to);
  }
  return out;
}
export const TEST_HOOKS = NAMES;

// The overlay as an extension carries it: the same file with one line changed, so that it starts nothing by itself and waits for its
// bridge's word (overlay.js: CARRIED, and its last lines). The source as a site loads it starts by itself, as before. The line must be
// there exactly once: a build that finds it changed fails and says so
const SITE_COPY = '\n  const CARRIED = false;\n'; const CARRIED_COPY = '\n  const CARRIED = true;\n';
export function carried(source) { const n = source.split(SITE_COPY).length - 1;
  if (n !== 1) throw new Error(`the overlay's "const CARRIED = false;" is there ${n} times, not once: packages/extension/ship.mjs makes the build an extension carries from it`);
  return source.replace(SITE_COPY, () => CARRIED_COPY); }

// What a build for the store must not hold in any of its files, called or not (the store reads the package, not what runs): the address of
// Adobe Express's SDK and of Figma's capture script, which an add-on loads into the page from elsewhere (such add-ons are for the builds we
// run ourselves); and what only a test build has: the functions above on the window, the test sources and the test hosts.
// It is there for a slip (an add-on folder or a test flag given to this build by mistake), and is no proof of what a package holds: it
// looks for these words as they are written (the addresses in any letter case), so an address put together from pieces, another address,
// or a file it does not read (a picture) passes it.
const ADDRESSES = [['cc-embed.adobe.com', "the address of Adobe Express's SDK"], ['figma/capture.js', "the address of Figma's capture script"]];
const ON_WINDOW = NAMES.map((name) => [`window.${name} = `, `the tests' ${name} on the window`]);
const MAKES = [[/createElement\(\s*(['"`])script\1\s*\)/, 'a script element made for a page'], [/\bnew Function\s*\(|(^|[^.\w])eval\s*\(/m, 'code made of a text (Function, eval)']];
const read = (text) => { try { return JSON.parse(text) || {}; } catch { return {}; } };
// files: [{ file, text }], every file of the built folder → what was found, a line each (none: the build may go)
export function storeLeftovers(files) { const found = [];
  for (const { file, text } of files) { const low = text.toLowerCase(); for (const [mark, what] of ADDRESSES) if (low.includes(mark)) found.push(`${file}: ${what}`);
    for (const [mark, what] of ON_WINDOW) if (text.includes(mark)) found.push(`${file}: ${what}`);
    // (code made of a text, or a script put into a page: drafts' behaviour runs through Chrome's User Scripts API alone, code.js. The sandbox's
    // two files are the skills' own, apart from every page)
    if (/\.m?js$/.test(file) && !/^(sandbox|skill-runner)\.js$/.test(file)) for (const [mark, what] of MAKES) if (mark.test(text)) found.push(`${file}: ${what}`);
    if (file === 'config.json') for (const k of ['skillsFrom', 'optelEndpoint', 'testHosts']) if (k in read(text)) found.push(`config.json: a test build's ${k}`);
    if (file === 'manifest.json' && (read(text).host_permissions || []).includes('<all_urls>')) found.push('manifest.json: every site held from the start, as a test build has'); }
  return found; }
