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

const { deleteLeft } = gate;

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

describe('the export of everything of a person', () => {
  test('what the server keeps as theirs is asked from the options page alone, never for a page', () => { assert.ok(gate.PERSONAL.has('/api/memory/export')); });
  test('the options page asks for it in parts until there is no more, and puts it in the file beside the memory\'s rows; a server that has only one of the two still gives a file', async () => {
    const src = await readFile(path.join(HERE, '../options.js'), 'utf8'); assert.match(src, /ask\('memory\/export', \{ \.\.\.\(board \? \{ board \} : \{\}\), \.\.\.\(after \? \{ after \} : \{\}\) \}\)/); assert.match(src, /if \(!r\.more \|\| !r\.after\) break; after = r\.after;/);
    assert.match(src, /if \(mine\?\.error && !kept\.keys\) \{ say\(`Not exported/); assert.match(src, /mine: mine\?\.error \? null : mine, .*kept: kept\.keys \? kept : null/); });
});
