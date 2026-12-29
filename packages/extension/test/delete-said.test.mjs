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
// What the options page says after "Delete everything of yours" beyond the counts (gate.js deleteLeft): the server's own lines for what
// stays (under a space named in an address, uploads that are not the person's alone) and for what it could not look at. And its export:
// what the server keeps under the person's own keys, asked from the options page alone.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import * as gate from '../gate.js';

const { deleteLeft, staysSaid } = gate;

const HERE = path.dirname(fileURLToPath(import.meta.url));
const NAMED = 'What is kept under a space named in an address stays.'; const UPLOADS = '1 upload stays until its time ends: an image someone else gave too, or a file attached on a board that is not yours alone.';
const NOTE = 'This server\'s store listed its first 100,000 names only: what it keeps under names from "designfiles" on, in the order of the alphabet, was not looked at.';

describe('what a delete of everything left, as the options page says it', () => {
  test('an ordinary answer leaves nothing to say', () => {
    assert.deepEqual(deleteLeft([{ removed: { threads: 2 }, kept: { site: 'What you made the site\'s stays the site\'s.', usage: 'This week\'s totals stay.' } }]), { stays: [], unseen: [] });
    assert.deepEqual(deleteLeft([]), { stays: [], unseen: [] }); assert.deepEqual(deleteLeft(undefined), { stays: [], unseen: [] }); });
  test('what stays is said in the server\'s words, each line once over the calls a delete took; what was not looked at apart from it', () => {
    const calls = [{ removed: { keys: 500 }, more: true, kept: { uploads: UPLOADS } }, { removed: { keys: 3 }, kept: { site: 'x', usage: 'y', named: NAMED, uploads: UPLOADS }, unseen: { listed: 100000, from: 'designfiles', families: ['threads'] }, note: NOTE }];
    assert.deepEqual(deleteLeft(calls), { stays: [UPLOADS, NAMED], unseen: [NOTE] }); });
  test('a line that is not text is left out', () => { assert.deepEqual(deleteLeft([{ kept: { named: { html: '<b>x</b>' }, uploads: 3 }, note: ['x'] }]), { stays: [], unseen: [] }); });
  test('the options page shows both after the counts, and does not say that everything is deleted when something was not looked at', async () => {
    const src = await readFile(path.join(HERE, '../options.js'), 'utf8'); assert.match(src, /left: deleteLeft\(/); assert.match(src, /for \(const t of f\.left\.stays\) lines\.push/); assert.match(src, /for \(const t of f\.left\.unseen\) lines\.push/);
    assert.match(src, /if \(f\.left\.unseen\.length\) say\('Not everything of yours could be looked at[^']+', true\);\s+else say\(/); });
});

// When something stays, the first line does not say that everything is deleted: it says what was deleted and what was not, in one
// sentence (gate.js staysSaid), from the server's own lines, each by its lead.
describe('the first line after a delete of everything, when something stays', () => {
  test('it says what was deleted and what stays, in one sentence, and never that everything is deleted', () => {
    const one = staysSaid([UPLOADS]); assert.equal(one, 'What Stardust holds of you is deleted, except: 1 upload stays until its time ends. You are signed out.'); assert.ok(!/everything/i.test(one));
    assert.equal(staysSaid([UPLOADS, NAMED]), 'What Stardust holds of you is deleted, except: 1 upload stays until its time ends; what is kept under a space named in an address stays. You are signed out.');
    assert.equal(staysSaid([UPLOADS], { sites: true }), 'What you wrote to sites is removed as said below, and what Stardust holds of you is deleted, except: 1 upload stays until its time ends. You are signed out.'); });
  test('a line that is not text or is empty is left out of it', () => { assert.equal(staysSaid([UPLOADS, '', null, { html: '<b>x</b>' }]), staysSaid([UPLOADS])); });
  test('the options page says it instead of the line that everything is deleted; with nothing staying it says everything, as before', async () => {
    const src = await readFile(path.join(HERE, '../options.js'), 'utf8'); assert.match(src, /else say\(f\.left\.stays\.length \? staysSaid\(f\.left\.stays, \{ sites \}\) : sites \? 'Everything of yours is deleted, [^']+' : 'Everything Stardust holds of you is deleted\. You are signed out\.'\);/); });
  test('the overlay\'s own delete shows what stays too, and then does not say that everything is deleted', async () => {
    const src = await readFile(path.join(HERE, '../../overlay/src/overlay.js'), 'utf8'); const at = src.indexOf('async function memChange('); assert.ok(at > 0); const fn = src.slice(at, src.indexOf('\n  // ', at)); assert.ok(fn.length < 2000, 'the function alone');
    assert.match(fn, /\['uploads', 'named'\]\.map\(\(k\) => r\?\.kept\?\.\[k\]\)/); assert.match(fn, /stays\.length \? `What Stardust holds of you is deleted, but: \$\{stays\.join\(' '\)\}/); assert.match(fn, /`Not everything of yours could be looked at: what Stardust found is deleted\. \$\{r\.note\}\$\{stays\.length \? ` \$\{stays\.join\(' '\)\}` : ''\}`/); });
});

describe('the export of everything of a person', () => {
  test('what the server keeps as theirs is asked from the options page alone, never for a page', () => { assert.ok(gate.PERSONAL.has('/api/memory/export')); });
  test('the options page asks for it in parts until there is no more, and puts it in the file beside the memory\'s rows; a server that has only one of the two still gives a file', async () => {
    const src = await readFile(path.join(HERE, '../options.js'), 'utf8'); assert.match(src, /ask\('memory\/export', \{ \.\.\.\(board \? \{ board \} : \{\}\), \.\.\.\(after \? \{ after \} : \{\}\) \}\)/); assert.match(src, /if \(!r\.more \|\| !r\.after\) break; after = r\.after;/);
    assert.match(src, /if \(mine\?\.error && !kept\.keys\) \{ say\(`Not exported/); assert.match(src, /mine: mine\?\.error \? null : mine, .*kept: kept\.keys \? kept : null/); });
});
