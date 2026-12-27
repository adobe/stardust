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
// overlay.js is one classic script whose body, start(O), is one closure in sloppy mode: a second function of the same name there replaces the
// first without a word, for the whole file. In strict code a block refuses it, so start's body is parsed as one: any name declared twice at
// its top level (a stub left beside the real function, two parts that chose one name) fails here, with the name and the line.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';
import { transform } from 'esbuild';
import { OVERLAY } from '../see-build.mjs';

const HEAD = '  function start(O) {\n'; const END = '\n  return window.__stardustLive;\n  }\n';
const asBlock = (source) => { for (const mark of [HEAD, END]) assert.equal(source.split(mark).length, 2, `overlay.js has ${JSON.stringify(mark)} once`);
  return source.replace(HEAD, "  function start(O) { 'use strict'; {\n").replace(END, () => '\n  return window.__stardustLive;\n  } }\n'); };
const parse = (source) => new vm.Script(asBlock(source), { filename: 'overlay.js' });

test('no name is declared twice at the top level of start', async () => { const overlay = await readFile(OVERLAY, 'utf8');
  assert.doesNotThrow(() => parse(overlay));
  // (the check itself: a second function, under an anchor of its own, is caught by name)
  assert.throws(() => parse(overlay.replace(END, () => `\n  function nxTheme(k) { return k; }${END}`)), /nxTheme.*already been declared/);
  // and one inside another function is not (its own scope)
  assert.doesNotThrow(() => parse(overlay.replace(END, () => `\n  function nxOther() { const nxTheme = 1; return nxTheme; }${END}`))); });

test('a part is added to a seam that is asked, and every shared seam is in docs/NEXT.md', async () => { const overlay = await readFile(OVERLAY, 'utf8'); const doc = await readFile(new URL('../../../docs/NEXT.md', import.meta.url), 'utf8');
  const named = (re, text = overlay) => [...new Set([...text.matchAll(re)].map((m) => m[1]))]; const asked = named(/\bnx(?:Seam|Each)\('([^']+)'/g);
  const orphans = (text) => named(/\bnxOn\('([^']+)'/g, text).filter((n) => !asked.includes(n));
  assert.deepEqual(orphans(overlay), [], 'added to a seam nobody asks'); assert.deepEqual(orphans("nxOn('xrAtc', f); nxOn('xrAct', f);"), ['xrAtc']);
  assert.deepEqual(asked.filter((n) => !doc.includes(`\n| \`${n}\` |`)), [], 'not in the table of docs/NEXT.md'); });

// What `node --check` lets through: a name declared with const and written to later throws only when that line is reached (a new page asked for
// on a board, once). esbuild says it as it reads the file
test('nothing written to a constant, and nothing esbuild cannot read', async () => { const overlay = await readFile(OVERLAY, 'utf8');
  const wrong = async (source) => { try { return (await transform(source, { logLevel: 'silent' })).warnings.filter((w) => w.id === 'assign-to-constant').map((w) => `${w.location?.line}: ${w.text}`); } catch (e) { return e.errors?.map((x) => `${x.location?.line}: ${x.text}`) || [String(e)]; } };
  assert.deepEqual(await wrong(overlay), []);
  // (the check itself)
  assert.match((await wrong(overlay.replace(END, () => `\n  function nxOther(o) { const { a } = o; a = 1; return a; }${END}`))).join(), /"a" is a constant/); });
