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
// The files of the new interface's smoke (docs/NEXT.md), in next.d/, one pair a piece, so that no piece edits another's:
//   NN-<piece>.mjs          its steps: export default async (h) => { … } (h: next.mjs)
//   NN-<piece>.server.mjs   what it needs of the server, if anything (loaded by next.mjs's servers only):
//     export const pages = { '/its-page': '<!doctype html>…' }        a page, or (req, res, url, tools) => true for any answer; an address may
//                                                                    be one of the API's (/api/…): it is then answered here
//     export const answers = [(req, how) => …]                        the model's answers, asked before the fixed ones, in the files' order: req
//                                                                    is the model's request, how 'stream' or 'create'. Return undefined to
//                                                                    pass (know your own request by its words), else the text, or
//                                                                    { text | content: [blocks], thinking, wait: ms, fail: 'words', stop_reason }
import { readdir } from 'node:fs/promises'; import path from 'node:path'; import { fileURLToPath, pathToFileURL } from 'node:url';

const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'next.d');
const all = async () => (await readdir(DIR)).filter((f) => /^\d\d[a-z]?-.+\.mjs$/.test(f)).sort();
export const stepFiles = async () => (await all()).filter((f) => !f.endsWith('.server.mjs'));
export const load = (f) => import(pathToFileURL(path.join(DIR, f)).href);
// every file's pages and answers together; one that does not load, or an address two files claim, is a problem said by the file's name
export async function nextServers() { const pages = {}; const answers = []; const problems = [];
  for (const f of (await all()).filter((x) => x.endsWith('.server.mjs'))) { try { const m = await load(f);
    for (const [k, v] of Object.entries(m.pages || {})) { if (Object.hasOwn(pages, k)) problems.push(`${f}: ${k} is another file's page`); else pages[k] = v; } answers.push(...(m.answers || [])); }
    catch (e) { problems.push(`${f}: ${String(e?.message || e).split('\n')[0]}`); } }
  return { pages, answers, problems }; }
