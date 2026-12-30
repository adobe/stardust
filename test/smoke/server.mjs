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
import { nextServers } from './next-files.mjs';

export const REPLY = '<title>Hero heading weight</title>\n<did>Made the heading bolder</did>\n<note>Made the hero heading semibold and a touch larger.</note>\n<patch>{"ops":[{"op":"style","css":".hero h1 { font-weight: 600; font-size: 58px; }"}]}</patch>';
// the same change with a note of 31 words (the prompt asks for 20), in a comment where someone said "with a long note"
export const LONG_NOTE = 'Made the hero heading semibold and a touch larger. It now leads the page the way the picture beside it does, and the words under it keep their size and colour.';
export const REPLY_LONG = REPLY.replace(/<note>.*<\/note>/, `<note>${LONG_NOTE}</note>`);
export const THINKING = 'The heading should carry more weight. A semibold weight and a larger size will do it without new wording for screen readers. I am settling on 58px';
const usage = { input_tokens: 1, output_tokens: 1 };
const message = (text) => ({ model: 'fake', role: 'assistant', stop_reason: 'end_turn', usage, content: [{ type: 'text', text }] });
// the quick edit's sliders (its prompt holds the words of the tuners' too: asked first): one, on the part it was asked for
const quick = (req) => (JSON.stringify(req.system || '').includes('one part of a web page they have just selected') ? JSON.stringify({ tuners: [{ label: 'Size', selector: /The part \(([^\n]*)\):\n/.exec(req.messages.map((m) => (typeof m.content === 'string' ? m.content : m.content.map((x) => x.text || '').join('\n'))).join('\n'))?.[1], property: 'font-size', unit: 'px', min: 10, max: 120, step: 1, why: 'its words' }] }) : null);
const short = (system) => { const s = JSON.stringify(system || '');
  if (s.includes('hand controls (tuners)')) return '{"tuners":[{"label":"Heading size","selector":".hero h1","property":"font-size","unit":"px","min":24,"max":96,"step":1,"why":"the request was about its size"}]}';
  if (s.includes('empty request box')) return '{"suggest":["Make the title bolder","More air around it","Calmer colour"]}';
  if (/"changes"|ruledOut/.test(s)) return '{"target":"the hero heading","changes":["semibold and larger"],"ruledOut":[],"prefs":[],"open":""}';
  return 'Bolder hero'; };
export const fake = { providers: { claude: { via: 'fake' } }, messages: {
  stream: (req) => { const said = /with a long note/i.test(JSON.stringify(req?.messages || [])) ? REPLY_LONG : REPLY; return { async* [Symbol.asyncIterator]() {
      yield { type: 'message_start', message: { model: 'fake', usage } };
      // its working text first, in pieces cut anywhere (inside words), as a model streams it
      yield { type: 'content_block_start', index: 0, content_block: { type: 'thinking', thinking: '' } };
      for (let i = 0; i < THINKING.length; i += 7) yield { type: 'content_block_delta', index: 0, delta: { type: 'thinking_delta', thinking: THINKING.slice(i, i + 7) } };
      yield { type: 'content_block_stop', index: 0 }; yield { type: 'content_block_start', index: 1, content_block: { type: 'text', text: '' } };
      for (let i = 0; i < said.length; i += 40) yield { type: 'content_block_delta', index: 1, delta: { type: 'text_delta', text: said.slice(i, i + 40) } };
      yield { type: 'content_block_stop', index: 1 }; yield { type: 'message_delta', delta: { stop_reason: 'end_turn' }, usage }; yield { type: 'message_stop' }; },
    finalMessage: async () => message(said) }; },
  create: async (req) => message(quick(req) || short(req.system)) } };

export const DIRECT = { id: 'smoke_demo_direct', name: 'Demo (direct flow)', flow: 'direct', data: {}, match: (u) => /^\/demo\/?$/.test(u.pathname) && u.searchParams.has('direct') };

// /blocks: a page as Edge Delivery serves it once decorated (sections, blocks with their names and status), two teasers (one of them a
// look, wide) and a quote, for the canvas's steps; it has no authored markup (.plain.html), so the canvas copies the blocks as rendered
export const BLOCKS_PAGE = `<!doctype html><html><head><meta charset="utf-8"><title>Blocks</title><style>body{margin:0;font:16px system-ui}main>.section{padding:40px}.teaser{padding:24px;background:#eef}.teaser.wide{background:#fee}.quote{font-style:italic}</style></head><body><header></header><main>
<div class="section"><div class="teaser-wrapper"><div class="teaser block" data-block-name="teaser" data-block-status="loaded"><h2>A teaser</h2><p>Its words.</p></div></div></div>
<div class="section"><div class="teaser-wrapper"><div class="teaser wide block" data-block-name="teaser" data-block-status="loaded"><h2>A wide teaser</h2><p>Its words.</p></div></div></div>
<div class="section"><div class="quote-wrapper"><div class="quote block" data-block-name="quote" data-block-status="loaded"><p>A quote.</p></div></div></div>
</main><footer></footer></body></html>`;
// /eds: a page as an Edge Delivery site serves it, before its code has run: its sections and blocks are decorated in the browser by the
// site's own scripts (/eds-site/scripts/scripts.js and aem.js, written here after the boilerplate's shape), each block's stylesheet and
// script asked for then (/eds-site/blocks/<name>/<name>.css, .js) and the block marked "loaded" whether or not they came, as the
// boilerplate does. /eds-site/refuse?css=N&js=N[&skip=K][&only=<text>]: the next N requests for the cards block's stylesheet or script
// are refused (a 503, after letting K through; only those whose asking page's address holds <text>), as a host asked for much at once
// does: a block left on the page without its styles (FEEDBACK F45)
export const EDS_PAGE = `<!doctype html><html><head><meta charset="utf-8"><title>Edge</title><style>body{margin:0;font:16px system-ui}main>.section{padding:40px}</style><script type="module" src="/eds-site/scripts/scripts.js"></script></head><body><header></header><main>
<div><div class="hero"><div><div><h1>An opening</h1><p>Its words.</p></div></div></div></div>
<div><div class="cards"><div><div><h3>One</h3><p>The first card.</p></div></div><div><div><h3>Two</h3><p>The second card.</p></div></div><div><div><h3>Three</h3><p>The third card.</p></div></div></div></div>
<div><p>A closing paragraph.</p></div>
</main><footer></footer></body></html>`;
const EDS_FILES = { '/eds-site/scripts/aem.js': `window.hlx = window.hlx || { codeBasePath: '/eds-site' };
export function loadCSS(href) { return new Promise((resolve, reject) => { if (document.querySelector('head > link[href="' + href + '"]')) { resolve(); return; } const link = document.createElement('link'); link.rel = 'stylesheet'; link.href = href; link.onload = resolve; link.onerror = reject; document.head.append(link); }); }
export function decorateSections(main) { main.querySelectorAll(':scope > div:not([data-section-status])').forEach((section) => { [...section.children].forEach((el) => { const w = document.createElement('div'); w.className = el.localName === 'div' ? '' : 'default-content-wrapper'; el.replaceWith(w); w.append(el); }); section.classList.add('section'); section.dataset.sectionStatus = 'initialized'; }); }
export function decorateBlock(block) { const name = block.classList[0]; if (!name || block.dataset.blockStatus) return; block.classList.add('block'); block.dataset.blockName = name; block.dataset.blockStatus = 'initialized'; block.parentElement.classList.add(name + '-wrapper'); }
export function decorateBlocks(main) { main.querySelectorAll('div.section > div > div[class]').forEach(decorateBlock); }
export async function loadBlock(block) { const status = block.dataset.blockStatus; if (status === 'loading' || status === 'loaded') return block; block.dataset.blockStatus = 'loading'; const name = block.dataset.blockName;
  try { const css = loadCSS(window.hlx.codeBasePath + '/blocks/' + name + '/' + name + '.css');
    const js = (async () => { try { const mod = await import(window.hlx.codeBasePath + '/blocks/' + name + '/' + name + '.js'); if (mod.default) await mod.default(block); } catch (e) { console.log('failed to load module for ' + name, e); } })();
    await Promise.all([css, js]); } catch (e) { console.log('failed to load block ' + name, e); }
  block.dataset.blockStatus = 'loaded'; return block; }
export async function loadSections(main) { for (const section of main.querySelectorAll('div.section')) { if (section.dataset.sectionStatus === 'loaded') continue; section.dataset.sectionStatus = 'loading'; for (const b of section.querySelectorAll('div.block')) await loadBlock(b); section.dataset.sectionStatus = 'loaded'; } }
`, '/eds-site/scripts/scripts.js': `import { decorateSections, decorateBlocks, loadSections } from './aem.js';
export function decorateMain(main) { decorateSections(main); decorateBlocks(main); }
const main = document.querySelector('main'); if (main) { decorateMain(main); loadSections(main); }
`, '/eds-site/blocks/hero/hero.css': '.hero{padding:48px;background:rgb(20,26,51);color:rgb(255,255,255)}', '/eds-site/blocks/hero/hero.js': 'export default function decorate(block) { block.dataset.decorated = "1"; }',
  '/eds-site/blocks/cards/cards.css': '.cards{display:grid;grid-template-columns:repeat(3,1fr);gap:16px}.cards>div{padding:24px;background:rgb(255,255,255);box-shadow:0 0 0 1px rgb(200,204,220)}',
  '/eds-site/blocks/cards/cards.js': 'export default function decorate(block) { block.dataset.decorated = "1"; [...block.children].forEach((c) => c.classList.add("cards-card")); }' };
const refuse = { css: 0, js: 0, skip: 0, only: '', crowd: 0, refused: 0 }; const asked = []; // (asked: when each page of /eds was asked for)
// /late.gif: a picture that comes 3 s late (the gate waits for pictures, and counts only those that fail)
const GIF = Buffer.from('R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==', 'base64');
const routes = async (req, res, url) => { if (url.pathname === '/late.gif') { await new Promise((ok) => { setTimeout(ok, 3000); }); res.writeHead(200, { 'content-type': 'image/gif' }); res.end(GIF); return true; }
  // /walled: the same page behind a wall that lets a tab in and answers any frame with its sign-in (as a login whose cookie a frame of
  // another site's page does not carry)
  if (url.pathname === '/walled') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(req.headers['sec-fetch-dest'] === 'iframe' ? '<!doctype html><html><head><meta charset="utf-8"><title>Sign in</title></head><body><form><input name="user"><button>Sign in</button></form></body></html>' : BLOCKS_PAGE); return true; }
  // /unframed: the same page from a site that refuses to be framed by X-Frame-Options (the extension's hidden frames let it in);
  // /unframed-policy: from a site whose policy names who may frame it (the policy is kept, so the hidden frames do not show it)
  if (url.pathname === '/unframed') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'x-frame-options': 'DENY' }); res.end(BLOCKS_PAGE); return true; }
  if (url.pathname === '/unframed-policy') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'content-security-policy': "frame-ancestors 'none'" }); res.end(BLOCKS_PAGE); return true; }
  if (url.pathname === '/eds') { asked.push(Date.now()); if (asked.length > 50) asked.shift(); res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(EDS_PAGE); return true; }
  if (url.pathname === '/eds-site/refuse' && url.searchParams.has('peek')) { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(refuse)); return true; }
  if (url.pathname === '/eds-site/refuse') { Object.assign(refuse, { css: Number(url.searchParams.get('css')) || 0, js: Number(url.searchParams.get('js')) || 0, skip: Number(url.searchParams.get('skip')) || 0, only: url.searchParams.get('only') || '', crowd: Number(url.searchParams.get('crowd')) || 0, refused: 0 }); res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(refuse)); return true; }
  if (Object.hasOwn(EDS_FILES, url.pathname)) { const kind = url.pathname.endsWith('.css') ? 'css' : 'js';
    // (crowd=N: a host asked for more than N of its pages within a moment refuses a block's files, as a host asked for much at once does)
    if (refuse.crowd && /\/blocks\/cards\//.test(url.pathname) && asked.filter((t) => Date.now() - t < 300).length > refuse.crowd) { refuse.refused += 1; res.writeHead(503, { 'content-type': 'text/plain', 'cache-control': 'no-store' }); res.end('asked for too much at once'); return true; }
    if (/\/blocks\/cards\//.test(url.pathname) && refuse[kind] > 0 && (!refuse.only || String(req.headers.referer || '').includes(refuse.only))) { if (refuse.skip > 0) refuse.skip -= 1; else { refuse[kind] -= 1; res.writeHead(503, { 'content-type': 'text/plain', 'cache-control': 'no-store' }); res.end('asked for too much at once'); return true; } }
    res.writeHead(200, { 'content-type': kind === 'css' ? 'text/css' : 'text/javascript', 'cache-control': 'no-store' }); res.end(EDS_FILES[url.pathname]); return true; }
  // /blocks?policy=strict: the same page under a strict policy (scripts by a nonce alone): no script element of another's runs there
  if (url.pathname === '/blocks' && url.searchParams.get('policy') === 'strict') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'content-security-policy': "script-src 'nonce-smoke'; object-src 'none'; base-uri 'none'" }); res.end(BLOCKS_PAGE); return true; }
  if (url.pathname !== '/blocks') return false; res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(BLOCKS_PAGE); return true; };

// The new interface's smoke (next.mjs sets SMOKE_NEXT): each of its files may bring pages and answers of its own (next-files.mjs says how)
const own = process.env.SMOKE_NEXT ? await nextServers() : { pages: {}, answers: [], problems: [] }; for (const x of own.problems) console.log(`[next.d] ${x}`);
const answerOf = async (req, how) => { for (const f of own.answers) { const a = await f(req, how); if (a != null) return typeof a === 'string' ? { text: a } : a; } return null; };
const contentOf = (a) => a.content || [{ type: 'text', text: a.text || '' }];
const late = async (a) => { if (a.wait) await new Promise((ok) => { setTimeout(ok, a.wait); }); if (a.fail) throw new Error(a.fail); };
const model = own.answers.length ? { ...fake, messages: {
  create: async (req) => { const a = await answerOf(req, 'create'); if (!a) return fake.messages.create(req); await late(a); return { ...message(''), content: contentOf(a), stop_reason: a.stop_reason || 'end_turn' }; },
  stream: (req) => { const asked = answerOf(req, 'stream'); asked.catch(() => {}); const theirs = fake.messages.stream(req);
    return { async* [Symbol.asyncIterator]() { const a = await asked; if (!a) { yield* theirs; return; }
        yield { type: 'message_start', message: { model: 'fake', usage } }; const all = [...(a.thinking ? [{ type: 'thinking', thinking: a.thinking }] : []), ...contentOf(a)];
        for (const [index, b] of all.entries()) { if (b.type !== 'thinking') await late(a);
          const [start, delta] = b.type === 'thinking' ? [{ ...b, thinking: '' }, { type: 'thinking_delta', thinking: b.thinking }] : b.type === 'text' ? [{ ...b, text: '' }, { type: 'text_delta', text: b.text }] : [{ ...b, input: {} }, { type: 'input_json_delta', partial_json: JSON.stringify(b.input || {}) }];
          yield { type: 'content_block_start', index, content_block: start }; yield { type: 'content_block_delta', index, delta }; yield { type: 'content_block_stop', index }; }
        yield { type: 'message_delta', delta: { stop_reason: a.stop_reason || 'end_turn' }, usage }; yield { type: 'message_stop' }; },
      finalMessage: async () => { const a = await asked; if (!a) return theirs.finalMessage(); if (a.fail) throw new Error(a.fail); return { ...message(''), content: contentOf(a), stop_reason: a.stop_reason || 'end_turn' }; } }; } } } : fake;
const ownRoutes = async (req, res, url, tools) => { const p = Object.hasOwn(own.pages, url.pathname) ? own.pages[url.pathname] : null; if (p == null) return routes(req, res, url, tools);
  if (typeof p === 'function') return p(req, res, url, tools); res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }); res.end(p); return true; };

// a skill's files are checked where the browser loads them from: the smoke's made-up skills are there
await startServer({ llm: model, profiles: { pages: [DIRECT] }, routes: ownRoutes, skillFetch: async () => new Response(null, { status: 200 }) });
