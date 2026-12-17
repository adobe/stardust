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
// The smoke test's server: the open-source Node host with a fixed fake model, so the design agent's steps run with no key, nothing
// billed and the same answer every time. Stardust's reply makes the hero heading semibold and larger; the short calls around it
// (suggestions, tuners, the thread's memory, a version's name) get answers of the right shape. /demo?direct is the demo page as a page whose
// flow is the redesign from a direction (identify → flow: 'direct'), with no run prepared.
import { startServer } from '../../packages/node/server.mjs';

export const REPLY = '<title>Hero heading weight</title>\n<note>Made the hero heading semibold and a touch larger.</note>\n<patch>{"ops":[{"op":"style","css":".hero h1 { font-weight: 600; font-size: 58px; }"}]}</patch>';
const usage = { input_tokens: 1, output_tokens: 1 };
const message = (text) => ({ model: 'fake', role: 'assistant', stop_reason: 'end_turn', usage, content: [{ type: 'text', text }] });
const short = (system) => { const s = JSON.stringify(system || '');
  if (s.includes('hand controls (tuners)')) return '{"tuners":[{"label":"Heading size","selector":".hero h1","property":"font-size","unit":"px","min":24,"max":96,"step":1,"why":"the request was about its size"}]}';
  if (s.includes('empty request box')) return '{"suggest":["Make the title bolder","More air around it","Calmer colour"]}';
  if (/"changes"|ruledOut/.test(s)) return '{"target":"the hero heading","changes":["semibold and larger"],"ruledOut":[],"prefs":[],"open":""}';
  return 'Bolder hero'; };
export const fake = { providers: { claude: { via: 'fake' } }, messages: {
  stream: () => ({ async* [Symbol.asyncIterator]() {
      yield { type: 'message_start', message: { model: 'fake', usage } }; yield { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } };
      for (let i = 0; i < REPLY.length; i += 40) yield { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: REPLY.slice(i, i + 40) } };
      yield { type: 'content_block_stop', index: 0 }; yield { type: 'message_delta', delta: { stop_reason: 'end_turn' }, usage }; yield { type: 'message_stop' }; },
    finalMessage: async () => message(REPLY) }),
  create: async (req) => message(short(req.system)) } };

export const DIRECT = { id: 'smoke_demo_direct', name: 'Demo (direct flow)', flow: 'direct', data: {}, match: (u) => /^\/demo\/?$/.test(u.pathname) && u.searchParams.has('direct') };

// /blocks: a page as Edge Delivery serves it once decorated (sections, blocks with their names and status), two teasers (one of them a
// look, wide) and a quote, for the canvas's steps; it has no authored markup (.plain.html), so the canvas copies the blocks as rendered
export const BLOCKS_PAGE = `<!doctype html><html><head><meta charset="utf-8"><title>Blocks</title><style>body{margin:0;font:16px system-ui}main>.section{padding:40px}.teaser{padding:24px;background:#eef}.teaser.wide{background:#fee}.quote{font-style:italic}</style></head><body><header></header><main>
<div class="section"><div class="teaser-wrapper"><div class="teaser block" data-block-name="teaser" data-block-status="loaded"><h2>A teaser</h2><p>Its words.</p></div></div></div>
<div class="section"><div class="teaser-wrapper"><div class="teaser wide block" data-block-name="teaser" data-block-status="loaded"><h2>A wide teaser</h2><p>Its words.</p></div></div></div>
<div class="section"><div class="quote-wrapper"><div class="quote block" data-block-name="quote" data-block-status="loaded"><p>A quote.</p></div></div></div>
</main><footer></footer></body></html>`;
// /late.gif: a picture that comes 3 s late (the gate waits for pictures, and counts only those that fail)
const GIF = Buffer.from('R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==', 'base64');
const routes = async (req, res, url) => { if (url.pathname === '/late.gif') { await new Promise((ok) => { setTimeout(ok, 3000); }); res.writeHead(200, { 'content-type': 'image/gif' }); res.end(GIF); return true; }
  // /walled: the same page behind a wall that lets a tab in and answers any frame with its sign-in (as a login whose cookie a frame of
  // another site's page does not carry)
  if (url.pathname === '/walled') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(req.headers['sec-fetch-dest'] === 'iframe' ? '<!doctype html><html><head><meta charset="utf-8"><title>Sign in</title></head><body><form><input name="user"><button>Sign in</button></form></body></html>' : BLOCKS_PAGE); return true; }
  // /unframed: the same page from a site that refuses to be framed, both ways a site says so (the extension's hidden frames let it in)
  if (url.pathname === '/unframed') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'x-frame-options': 'DENY', 'content-security-policy': "frame-ancestors 'none'" }); res.end(BLOCKS_PAGE); return true; }
  if (url.pathname !== '/blocks') return false; res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(BLOCKS_PAGE); return true; };

// a skill's files are checked where the browser loads them from: the smoke's made-up skills are there
await startServer({ llm: fake, profiles: { pages: [DIRECT] }, routes, skillFetch: async () => new Response(null, { status: 200 }) });
