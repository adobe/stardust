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
// Applies beforeApi plugins to request copies. A plugin is told whether the request goes to the person's own server (own: the one their sign-in was for, signin.js); to another, a header of a plugin's that carries a session or a token (HELD) is not added. A reply ends the request; headers are a plain map of HTTP token names to Latin-1 strings without line breaks or NUL, a body is a string for a non-GET/HEAD request, and a URL stays under api's scheme, origin and path with no user information or #. After headers are added, later plugins may only add headers or reply.

const HELD = /^(authorization|x-sl-session|x-sl-[a-z-]*token)$/i;

export async function applyBeforeApi(plugins, { api, url, req, sender, own = true }) {
  let u = new URL(url.href); const r = structuredClone(req); const base = new URL(api); const basePath = base.pathname.replace(/\/+$/, '') || '/'; let headersAdded = false;
  for (const pl of plugins) {
    const c = await pl.beforeApi?.({ api, url: new URL(u.href), req: structuredClone(r), sender, own: own === true });
    const reply = c?.reply; if (reply) return { reply };
    let added = false;
    const headers = c?.headers; if (headers !== undefined) {
      const prototype = headers !== null && typeof headers === 'object' ? Object.getPrototypeOf(headers) : undefined;
      if (prototype !== null && (prototype === undefined || Object.getPrototypeOf(prototype) !== null)) {
        throw new Error("A plugin's beforeApi headers must be a plain object with HTTP token names and Latin-1 string values without line breaks or NUL.");
      }
      const entries = Object.entries(headers);
      if (entries.some(([name, value]) => !/^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/.test(name) || typeof value !== 'string' || /[\0\r\n\u0100-\uffff]/.test(value))) {
        throw new Error("A plugin's beforeApi headers must be a plain object with HTTP token names and Latin-1 string values without line breaks or NUL.");
      }
      const kept = own === true ? entries : entries.filter(([name]) => !HELD.test(name));
      for (const [name, value] of kept) Object.defineProperty(r.headers, name, { configurable: true, enumerable: true, value, writable: true });
      added = entries.length > 0;
    }
    const body = c?.body; if (body !== undefined) {
      if (headersAdded) throw new Error("A plugin's beforeApi body cannot change after an earlier plugin added headers.");
      if (typeof body !== 'string') throw new Error("A plugin's beforeApi body must be a string.");
      if (/^(GET|HEAD)$/i.test(r.method || 'GET')) throw new Error("A plugin's beforeApi body cannot be used with GET or HEAD requests.");
      r.body = body;
    }
    const urlValue = c?.url; if (urlValue !== undefined) {
      if (headersAdded) throw new Error("A plugin's beforeApi URL cannot change after an earlier plugin added headers.");
      const address = urlValue instanceof URL ? urlValue.href : urlValue;
      if (typeof address !== 'string') throw new Error('Not an address.');
      if (!address.replace(/[\0-\x20]/g, '').trim()) throw new Error("A plugin's beforeApi URL must not be empty.");
      if (address.includes('#')) throw new Error("A plugin's beforeApi URL must not contain #.");
      let next; try { next = new URL(address, u); } catch { throw new Error('Not an address.'); }
      if (next.protocol !== base.protocol) throw new Error("A plugin's beforeApi URL must use the server's scheme.");
      if (next.username || next.password) throw new Error("A plugin's beforeApi URL must not contain user information.");
      if (next.origin !== base.origin || (basePath !== '/' && next.pathname !== basePath && !next.pathname.startsWith(`${basePath}/`))) throw new Error('Stardust only sends requests to its own server.');
      u = next;
    }
    if (added) headersAdded = true;
  }
  return { url: u, req: r };
}
