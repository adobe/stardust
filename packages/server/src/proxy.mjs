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
// The hosted copy of any page: /s/<host>/<path> on our origin serves that page from the site, its CSP and cookies dropped, its
// same-site links, images, styles and form actions kept on our origin, and the overlay appended, so a page gets Stardust
// without the extension (a reviewer's browser, a phone). Nothing is stored; the first request is the only wait. Shared by the local
// server (server.mjs) and the Pages function (functions/[[path]].js). Plain string rewriting: pages are small, and it runs the same
// in Node and in Workers. Ported from the voice branch (there the copy also carries the voice layer).
export const parsePath = (pathname) => { const m = pathname.match(/^\/s\/([a-z0-9][a-z0-9.-]*(?::\d+)?)(\/.*)?$/i); return m ? { host: m[1].toLowerCase(), path: m[2] || '/' } : null; };
const DROP = /^(content-security-policy|content-security-policy-report-only|set-cookie|content-encoding|content-length|transfer-encoding|x-frame-options|strict-transport-security|report-to|nel|alt-svc|cross-origin-opener-policy|cross-origin-embedder-policy|link)$/i;
const PASS = /^(accept|accept-language|user-agent|range|if-none-match|if-modified-since)$/i;

// one URL as the page wrote it → where it lives on our origin (same-site only; other hosts stay where they are)
export function rewriteUrl(value, host, pagePath = '/') { const v = String(value || '').trim(); if (!v || /^(#|data:|blob:|mailto:|tel:|javascript:|about:)/i.test(v)) return value;
  const esc = (h) => `/s/${h}`;
  // absolute: the page's own host comes with us; other hosts (CDNs, widgets) stay where they are
  const abs = v.match(/^(https?:)?\/\/([^/?#]+)([^#]*)(#.*)?$/i); if (abs) { const h = abs[2].toLowerCase(); return h === host || h === `www.${host}` || `www.${h}` === host ? `${esc(host)}${abs[3] || '/'}${abs[4] || ''}` : value; }
  if (v.startsWith('/')) return `${esc(host)}${v}`;
  if (/^[a-z][a-z0-9+.-]*:/i.test(v)) return value; // another scheme
  // relative: resolve against the page's path
  const dir = pagePath.replace(/[^/]*$/, ''); try { return `${esc(host)}${new URL(v, `https://${host}${dir}`).pathname}${new URL(v, `https://${host}${dir}`).search}`; } catch { return value; } }
const rewriteSrcset = (v, host, pagePath) => String(v).split(',').map((part) => { const m = part.trim().match(/^(\S+)(\s+.*)?$/); return m ? `${rewriteUrl(m[1], host, pagePath)}${m[2] || ''}` : part; }).join(', ');
export const rewriteCss = (css, host, pagePath = '/') => String(css).replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/gi, (m, q, u) => `url(${q}${rewriteUrl(u, host, pagePath)}${q})`).replace(/@import\s+(['"])([^'"]+)\1/gi, (m, q, u) => `@import ${q}${rewriteUrl(u, host, pagePath)}${q}`);

export function rewriteHtml(html, host, pagePath, inject) { let out = String(html);
  out = out.replace(/<meta[^>]+http-equiv=["']?content-security-policy["']?[^>]*>/gi, '').replace(/<base\b[^>]*>/gi, '');
  // attributes that carry a URL
  out = out.replace(/(\s(?:href|src|action|poster|data-src|data-href|data-url|formaction)\s*=\s*)(["'])(.*?)\2/gis, (m, pre, q, v) => `${pre}${q}${rewriteUrl(v, host, pagePath)}${q}`);
  out = out.replace(/(\s(?:srcset|data-srcset)\s*=\s*)(["'])(.*?)\2/gis, (m, pre, q, v) => `${pre}${q}${rewriteSrcset(v, host, pagePath)}${q}`);
  out = out.replace(/(\sstyle\s*=\s*)(["'])(.*?)\2/gis, (m, pre, q, v) => `${pre}${q}${rewriteCss(v, host, pagePath)}${q}`);
  out = out.replace(/<style\b[^>]*>([\s\S]*?)<\/style>/gi, (m, css) => m.replace(css, rewriteCss(css, host, pagePath)));
  // the integrity of a script or sheet is about its bytes, which we do not change; crossorigin would make our same-origin copy fail
  out = out.replace(/\s(crossorigin)(=(["']).*?\3)?/gi, '');
  if (inject) out = /<\/body>/i.test(out) ? out.replace(/<\/body>/i, `${inject}</body>`) : `${out}${inject}`;
  return out; }

// the request as the site should see it; our origin's own identity stays out (no cookies, no referer)
export async function fetchUpstream(request, host, path, search) {
  const headers = {}; for (const [k, v] of request.headers) if (PASS.test(k)) headers[k] = v; headers.accept = headers.accept || '*/*'; headers['accept-language'] = headers['accept-language'] || 'en'; headers['accept-encoding'] = 'identity';
  return fetch(`https://${host}${path}${search || ''}`, { method: request.method === 'HEAD' ? 'HEAD' : 'GET', headers, redirect: 'manual' }); }

// the whole thing, for a host that gives us a fetch Request and wants a Response (Workers; the local server adapts around it)
export async function proxyRequest(request, { host, path, search, inject }) {
  let r; try { r = await fetchUpstream(request, host, path, search); } catch (e) { return new Response(`Could not reach ${host}: ${e.message}`, { status: 502 }); }
  const headers = new Headers(); for (const [k, v] of r.headers) if (!DROP.test(k)) headers.set(k, v); headers.set('x-robots-tag', 'noindex, nofollow'); headers.set('cache-control', 'no-store');
  // a redirect to another host follows as a copy of that host (a www. hop, a locale redirect); same host stays on our origin
  const loc = r.headers.get('location'); if (loc) { const m = loc.match(/^(https?:)?\/\/([^/?#]+)([^#]*)$/i); headers.set('location', m && m[2].toLowerCase() !== host ? `/s/${m[2].toLowerCase()}${m[3] || '/'}` : rewriteUrl(loc, host, path)); }
  const type = r.headers.get('content-type') || '';
  if (/text\/html/i.test(type)) { const html = await r.text(); if (inject) headers.append('set-cookie', `sl_copy=${encodeURIComponent(host)}; Path=/; SameSite=Lax`); return new Response(rewriteHtml(html, host, path, inject), { status: r.status, headers }); }
  if (/text\/css/i.test(type)) { const css = await r.text(); return new Response(rewriteCss(css, host, path), { status: r.status, headers }); }
  return new Response(r.body, { status: r.status, headers }); }

// A request the copy's own scripts made root-relative (nav.plain.html, a block's files, the favicon, a lazy image): it lands on our origin,
// and the Referer says which copy it came from. Sub-resources are served from that host; a navigation is redirected to the copy's URL, so the
// page gets the overlay and its own requests find their way back here.
// A request with no usable Referer (a module a site's own library imports from its own origin for the copied site: the referrer is then that
// library's script, not our copy) falls back to the copy this browser last opened, kept in a cookie by the copy's own document (sl_copy, the host).
export function copyOf(request, origin) { const ref = request.headers.get('referer');
  if (ref) { try { const u = new URL(ref); if (u.origin === origin) { const c = parsePath(u.pathname); if (c) return c; } } catch {} }
  const m = /(?:^|;\s*)sl_copy=([a-z0-9.-]+(?:%3A|:)?\d*)/i.exec(request.headers.get('cookie') || ''); return m ? { host: decodeURIComponent(m[1]).toLowerCase(), path: '/' } : null; }
export const isNavigation = (request) => request.headers.get('sec-fetch-dest') === 'document' || request.headers.get('sec-fetch-mode') === 'navigate';
export function fromCopy(request, url) { const from = copyOf(request, url.origin); if (!from) return null;
  if (isNavigation(request)) return Response.redirect(`${url.origin}/s/${from.host}${url.pathname}${url.search}`, 302);
  return proxyRequest(request, { host: from.host, path: url.pathname, search: url.search, inject: null }); }

// what the copy carries: the page's real identity for the API (window.__SL_PAGE_URL: the overlay sends it as the page URL, so the
// registry, threads and views apply as on the real page), then the overlay in viewer mode, top frame only
export const injection = ({ host, path, overlaySrc = '/overlay.js', api = '' }) => { const url = `https://${host}${path}`;
  return `<script>window.__SL_PAGE_URL=${JSON.stringify(url)};window.__SL_API=${JSON.stringify(api)};</script><script>(function(){if(window.top!==window)return;var s=document.createElement('script');s.src=${JSON.stringify(overlaySrc)};s.async=false;s.dataset.mode='viewer';s.dataset.url=${JSON.stringify(url)};s.dataset.api=${JSON.stringify(api)};document.body.appendChild(s);})();</script>`; };
// a copied page gets the overlay unless its path is plainly a file (an image, a script, a sheet); .html and extension-less paths are pages
export const injectFor = (copy) => (/\.[a-z0-9]{2,5}$/i.test(copy.path) && !/\.html?$/i.test(copy.path) ? null : injection(copy));
