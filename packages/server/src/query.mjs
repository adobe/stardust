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
// What a request names, read one way. A request says which page it is about (`url`), in which space, with which board: in its address
// (a GET) or in its body (a POST). Everything it reads and keeps follows from those three, and more than one program reads them: the
// extension's gate before the request leaves the browser, the host that makes the query, the handler, a module's own routes. Two readers
// of one request must not be able to read two different pages. So each of the three is named once, and is text.

// the names a request gives once
export const ONCE = ['url', 'space', 'board'];
const twice = (name) => `A request names its ${name === 'url' ? 'page (url)' : name} once.`;

// The query a host hands to the handler, from an address's search parameters: { query }, each name with its value (of any other name
// given more than once, the last, as before), or { error } when the address names the page, the space or the board more than once
export function queryOf(searchParams) {
  for (const name of ONCE) if (searchParams.getAll(name).length > 1) return { error: twice(name) };
  return { query: Object.fromEntries(searchParams) }; }

// What the handler holds a request to before any route reads it: null when it may go on, else why not. The page, the space and the
// board are text (a list or an object is not made into text: a list of one address reads as that address), and one named in the body
// and in the address is the same in both (a name left out or empty in one of them is not named there)
export function namesOnce(body, query) {
  for (const name of ONCE) { const b = body?.[name], q = query?.[name];
    if ((b != null && typeof b !== 'string') || (q != null && typeof q !== 'string')) return `A request's ${name} is text.`;
    if (b && q && b !== q) return twice(name); }
  return null; }
