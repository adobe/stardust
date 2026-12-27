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
// The site's board in the smoke of the new interface: a server of the site made here (the smoke's pages are on this machine, which is no Edge
// Delivery host), and a page opened with it. For the files of next.d/ that need them.

export const must = (ok, words, seen) => { if (!ok) throw new Error(`${words}: ${JSON.stringify(seen)}`); };
export const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
export const FIELD = '.nx-ask textarea';
export const HOME = '/harbour';
export const css = (value, uses, name = '') => ({ name, value, from: 'css', uses });
const tok = (path, value, role = '') => ({ name: path.split('.').pop(), path, css: `--${path.replace(/\./g, '-')}`, value, role, from: 'tokens' });
export const FOUND = { colours: [css('#b3261e', 9), css('#1f2430', 7), css('#fffdf8', 3)], families: [css('Georgia, serif', 4)], sizes: [css('44px', 2), css('16px', 5)], radii: [css('12px', 3)], spacing: [css('48px 40px', 4), css('24px', 2)], measures: [], shadows: [], borders: [], others: [], weights: [css('700', 3)], lineHeights: [css('1.5', 2)], letterSpacing: [], gaps: [css('24px', 2)], breakpoints: [css('900px', 4), css('600px', 2)], buttons: { selector: 'a.button', kinds: ['secondary'] }, roles: {}, contrast: [{ pair: 'text on the background', fg: '#1f2430', bg: '#fffdf8', ratio: 15.1, ok: true }], missing: ['No colours in the tokens: 3 read from the CSS', 'Nothing says which colour is the link'], broken: [], counts: { tokens: 0, drawn: 9, fromTokens: 0, fromCss: 9, untyped: 0, missing: 2, broken: 0 } };
export const TYPES = [{ name: 'Home', example: HOME, pages: [HOME], blocks: ['hero', 'cards', 'quote'], from: 'template' }, { name: 'Goods', example: '/harbour/goods/rope', pages: ['/harbour/goods/rope', '/harbour/goods/lamps'], blocks: ['hero', 'cards'], from: 'template' }, { name: 'Help', example: '/harbour/help/returns', pages: ['/harbour/help/returns'], blocks: ['hero', 'quote'], from: 'template' }];
export const BLOCKS = [{ name: 'hero', title: 'Hero', design: false, where: [HOME, '/harbour/goods/rope'] }, { name: 'cards', title: 'Cards', design: false, where: ['/harbour/goods/rope'] }, { name: 'quote', title: 'Quote', design: false, where: ['/harbour/help/returns'] }, { name: 'banner', title: 'Banner', design: true, where: [] }];
export const PAGES = { read: 4, known: 4, from: 'index', complete: true, whole: true, typed: 4, at: '2026-12-20T08:00:00.000Z', fresh: true };
export const DESIGN = { site: 'made/up', state: 'none', from: null, sha: '', tokens: 0, contracts: 0, name: '', upload: null };
// a server of the site: what it says can be changed by a step (`as`), what it was asked is kept (`asked`), its drafts live here
export const server = (x) => {
  const at = '2026-12-20T09:00:00.000Z';
  const s = { asked: [], meant: [], as: {}, drafts: [], n: 0, hold: null };
  s.site = () => ({ site: 'made/up', state: 'none', mapped: true, pageTypes: TYPES, pageTypesFrom: 'template', blocks: BLOCKS, pages: PAGES, design: DESIGN, ...s.as.site });
  s.make = (name, more = {}) => { s.n += 1; const d = { id: `ds_made0${s.n}`, name, version: 1, by: 'Sam', at, from: null, ...more }; s.drafts.push({ ...d, css: '', versions: [{ n: 1, by: 'Sam', at, note: '' }] }); return s.drafts.at(-1); };
  const meta = ({ css: c, versions, ...d }) => d;
  const all = () => s.drafts.map(meta);
  const shown = (d) => ({ draft: meta(d), files: {}, css: d.css, cssText: d.css, versions: [...d.versions].reverse() });
  const of = (b) => s.drafts.find((d) => d.id === b.id);
  const gone = { status: 404, json: { error: 'No such draft.' } };
  const change = (d, note, rule) => { d.version += 1; d.css = rule; d.versions.push({ n: d.version, by: 'Sam', at, note, css: rule }); return d; };
  // what a request did, kept with its version (says.mjs), and what it reaches: counted from the names the browser sends
  s.says = {};
  // the pages drawn in a draft, and what was saved for the developers
  s.pages = {};
  s.pushed = {};
  let tick = 0;
  const when = () => new Date(Date.parse(at) + (tick += 1000)).toISOString();
  const pages = (b) => (s.pages[b.id] ||= []);
  s.page = (id, path, more = {}) => { const l = pages({ id }); const m = { path, version: s.drafts.find((d) => d.id === id).version, at: when(), by: 'Sam', status: 'draft', notes: [], checks: [], drawn: [], type: TYPES.find((t) => t.example === path)?.name, html: `<main><div><h1>${path} in the design</h1><p>Made by the water.</p></div></main>`, ...more }; s.pages[id] = [...l.filter((y) => y.path !== path), m]; return m; };
  const keep = (d, x) => { const say = { n: d.version, base: d.version - 1, at, by: 'Sam', text: '', on: null, say: '', wrote: '', said: [], values: [], counts: null, ...x }; (s.says[d.id] ||= []).push(say); return { n: say.n, values: say.values, kept: say }; };
  const reach = (raw) => { const l = TYPES.filter((t) => raw.types.includes(t.name)); return { types: l.map((t) => t.name), blocks: raw.blocks, notDrawn: raw.notDrawn, of: TYPES.length, pages: l.flatMap((t) => t.pages).length, whole: !raw.notDrawn && !!l.length && (s.site().pages || {}).whole === true }; };
  s.change = (id, note, rule, say = {}) => { const d = change(s.drafts.find((y) => y.id === id), note, rule); keep(d, { text: note, ...say }); return d; }; // (somebody else's)
  s.rule = (text) => `:root { --brand: ${/green/.test(text) ? 'rgb(0, 128, 0)' : 'rgb(200, 16, 46)'}; }`; // (a step may put its own)
  const answers = {
    'design/site': () => ({ json: s.site() }),
    'design/drafts': (b) => ({ json: { site: 'made/up', drafts: b.pushes ? all().map((d) => (s.pushed[d.id] ? { ...d, pushed: { version: s.pushed[d.id].version, at: s.pushed[d.id].at, examples: s.pushed[d.id].examples } } : d)) : all() } }),
    'design/foundation': () => ({ json: { of: { state: 'none' }, foundation: FOUND, css: { read: true, properties: 3, declarations: 40, at }, ...s.as.foundation } }),
    'design/draft/new': (b) => { if (b.from) { const o = s.drafts.find((d) => d.id === b.from); return { json: { ...shown(s.make(b.name, { from: b.from })), css: o?.css, drafts: all() } }; } if (!b.empty) return { json: { need: 'empty', error: 'This site has no design system.' } }; const d = s.make(b.name); return { json: { ...shown(d), drafts: all() } }; },
    'design/draft/board': (b) => (of(b) ? { json: { ...shown(of(b)), pageTypes: TYPES, pageTypesFrom: 'template', blocks: BLOCKS, mapped: true } } : gone),
    'design/draft/ask': (b) => {
      const d = of(b);
      if (!d) return gone;
      if (b.checked) {
        const say = '2 of 2 rules look different.';
        const got = b.checked.reach ? reach(b.checked.reach) : null;
        const kept = (s.says[d.id] || []).find((y) => y.n === b.checked.n);
        if (kept) Object.assign(kept, { drawn: { changed: 2 }, drawnSays: say, ...(got ? { reach: got } : {}) });
        return { json: { changed: false, say, final: true, drawn: { changed: 2 }, ...(got ? { reach: got } : {}), ...shown(d) } };
      }
      const rule = s.rule(b.text);
      const was = /--brand: ([^;]+)/.exec(d.css)?.[1] || null;
      change(d, b.text, rule);
      const kept = 'on' in b ? keep(d, { text: b.text, on: b.on, say: 'A deeper red.', wrote: '1 rule overridden in 1 stylesheet.', values: /--brand: /.test(rule) ? [{ token: 'color.brand', name: 'brand', from: was || '#b3261e', to: /--brand: ([^;]+)/.exec(rule)[1] }] : [], counts: { overridden: 0, files: 0 } }) : {};
      return { json: { changed: true, say: 'A deeper red.', ...shown(d), check: { targets: [], left: [] }, ...kept } };
    },
    'design/draft/change': (b) => { const d = of(b); if (!d) return gone; const [c] = b.changes; const was = /--brand: ([^;]+)/.exec(d.css)?.[1] || '#b3261e'; change(d, b.note, `:root { --brand: ${c.value}; }`); return { json: { ...shown(d), said: [`the token ${c.token} is ${c.value}`], ...keep(d, { text: b.note, on: b.on, hand: true, values: [{ token: c.token, name: 'brand', from: was, to: c.value }] }) } }; },
    'design/draft/says': (b) => (of(b) ? { json: { says: (s.says[b.id] || []).map((y) => ({ ...y })) } } : gone),
    'design/draft/named': (b) => { for (const y of s.says[b.id] || []) if (b.n.includes(y.n)) y.named = true; return { json: { named: b.n } }; },
    'design/draft/coverage': (b) => ({ json: { coverage: { version: of(b)?.version || 1, counts: { measured: 0, cells: 0, findings: 0, system: 0, uncovered: 0 }, rows: [], blocks: [], uncovered: [], system: [] } } }),
    'design/draft/pages': (b) => ({ json: { pages: pages(b).map(({ html, ...m }) => m) } }),
    'design/draft/page': (b) => { const m = pages(b).find((y) => y.path === b.path); return m ? { json: { page: m } } : { status: 404, json: { error: 'That page is not migrated to this draft.' } }; },
    'design/draft/migrate': (b) => { const d = of(b); if (!d) return gone; if (b.base !== d.version) return { status: 409, json: { error: 'The draft changed since. Look, then press again.', version: d.version } }; if (!b.again && pages(b).find((y) => y.path === b.path)?.status === 'approved') return { status: 409, json: { error: 'It is approved: the approved page stays.', approved: true } }; return { json: { page: s.page(d.id, b.path) } }; },
    'design/draft/page/approve': (b) => { const m = pages(b).find((y) => y.path === b.path); if (b.at !== m.at) return { status: 409, json: { error: 'The page was drawn again since. Look, then press again.' } }; Object.assign(m, { status: b.approved ? 'approved' : 'draft', at: when() }); const { html, ...meta2 } = m; return { json: { page: meta2 } }; },
    'design/draft/page/drawn': (b) => { const m = pages(b).find((y) => y.path === b.path); if (m && m.version === b.version) m.drawn = b.findings; return { json: { page: m || {} } }; },
    'design/draft/prompt': (b) => ({ json: { prompt: 'Use the stardust skills. </textarea><b>x</b>', pushed: s.pushed[b.id] || null } }),
    'design/draft/push/plan': (b) => { const d = of(b); if (b.base !== d.version) return { status: 409, json: { error: 'The draft changed since. Look, then press again.', version: d.version } }; return { json: { name: `design ${d.name}`, branch: `sl-design-${d.id}`, version: d.version, title: d.name, body: '', files: [{ path: 'design/DESIGN.md', content: '#' }], examples: pages(b).filter((m) => m.status === 'approved' && m.type).map(({ type, path }) => ({ type, path, file: `design/examples/${type.toLowerCase()}.html` })) } }; },
    'pages/design': (b) => ({ json: { branch: `sl-design-${s.drafts.find((d) => `design ${d.name}` === b.name)?.id}`, pr: 'https://github.com/made/up/pull/7', left: [] } }),
    'design/draft/pushed': (b) => { s.pushed[b.id] = { at: when(), by: 'Sam', branch: b.branch, pr: b.pr, version: b.version, examples: b.examples }; return { json: { pushed: s.pushed[b.id] } }; },
    'design/draft/restore': (b) => { const d = of(b); if (!d) return gone; if (b.base !== d.version) return { status: 409, json: { error: 'Somebody changed it meanwhile.', version: d.version } }; const v = d.versions.find((y) => y.n === b.version); change(d, `version ${b.version} brought back`, v.css || ''); return { json: shown(d) }; },
    'design/draft/rename': (b) => { const d = of(b); if (!d) return gone; d.name = b.name.replace(/\*\//g, ' '); return { json: shown(d) }; },
    'design/draft/remove': (b) => { s.drafts = s.drafts.filter((d) => d.id !== b.id); return { json: { drafts: all() } }; },
    'design/draft': (b) => (of(b) ? { json: shown(of(b)) } : gone),
    'design/upload': (b) => ({ json: { counts: { files: Object.keys(b.files).length, tokens: 2, contracts: 0 }, left: [], kept: 'site' } }),
    'design/remove': () => ({ json: { ok: true } }),
    'site/read': () => ({ json: { have: true, pages: 4 } }),
  };
  s.answer = (route, b) => (answers[route] ? answers[route](b) : null); // (its own answer, for a step that only holds it)
  s.on = () => x.ctx.route(/\/api\/(design\/|pages\/design|site\/(read|pages|progress))/, async (r) => {
    const route = new URL(r.request().url()).pathname.slice(5);
    const body = r.request().postDataJSON() || {};
    s.asked.push({ route, ...body });
    const own = s.as[route];
    const a = (typeof own === 'function' ? await own(body, s) : own) || (answers[route] ? await answers[route](body) : null);
    if (a?.status >= 500) s.meant.push(`API ${a.status} on ${route}`);
    return a ? r.fulfill(a).catch(() => {}) : r.continue();
  });
  s.routes = () => s.asked.map((a) => a.route);
  s.of = (route) => s.asked.filter((a) => a.route === route);
  return s;
};
// what would start a model's work or write something
export const WORK = /\/api\/(design\/draft(?!s)|design\/(upload|remove)|elements\/save|ask\/|reply|variants\/make|page\/new|thread|define|migrate)/;

// what the site's files share: step() closes the page it opened with up()
export const siteKit = (h) => {
  const { T } = h;
  let on = null;
  const step = (label, fn) => h.step(label, async () => {
    try {
      await fn();
      for (const m of on.s.meant) { const i = h.problems.indexOf(m); if (i >= 0) h.problems.splice(i, 1); } // (the refusals a step asked for)
    } finally { await on?.ctx.close(); on = null; }
  });
  const up = async (where, { as = {}, drafts = [], local = {}, ...more } = {}) => {
    const x = await h.open(more);
    on = x;
    await x.ctx.addInitScript((l) => { try { localStorage.setItem('sl:seen', '1'); if (!sessionStorage.getItem('t:set')) { sessionStorage.setItem('t:set', '1'); for (const [k, v] of Object.entries(l)) localStorage.setItem(k, v); } } catch {} }, local);
    x.s = server(x);
    Object.assign(x.s.as, as);
    for (const d of drafts) x.s.make(d);
    await x.s.on();
    await x.ctx.route('**/api/variants/data', (r) => r.fulfill({ contentType: 'text/event-stream', body: 'data: {"type":"result"}\n\n' })); // (a page's board: no usage data)
    x.work = [];
    x.page.on('request', (r) => { if (WORK.test(r.url())) x.work.push(new URL(r.url()).pathname.slice(5)); });
    // (what was waited for, and how the site's cards stood, are in the failure)
    x.until = (fn, arg) => x.page.waitForFunction(fn, arg, { timeout: T(20) }).catch(async (e) => { throw new Error(`waited for ${String(fn).replace(/\s+/g, ' ')} (${JSON.stringify(arg)}): ${JSON.stringify(await x.page.evaluate(() => window.__slNext?.system()).catch(() => null))}: ${String(e.message).split('\n')[0]}`); });
    x.site = () => x.page.evaluate(() => window.__slNext.site());
    x.where = () => x.page.evaluate(() => window.__slNext.where());
    x.is = async (view) => { await x.until((v) => window.__slNext.where().view === v && !window.__slNext.moving(), view); };
    x.read = () => x.until(() => { const s = window.__slNext.site(); return s && !s.reading && (s.bad || document.querySelector('.nx-fd h5')); });
    x.drawn = () => x.until(() => { const { frames, nodes } = window.__slSystem.state || {}; return nodes?.length > 1 && new RegExp(`^(live|still){${nodes.length - 1}}$`).test(frames.replace('-', '')); }); // (the first card has no frame)
    x.words = () => x.$(FIELD).inputValue();
    x.ask = async (words) => { await x.$(FIELD).fill(words); await x.$(FIELD).press('Enter'); };
    x.nav = async () => { if (!(await x.page.evaluate(() => window.__slNext.nav().open))) await x.page.locator('.sl-cv-navtg:not(.sl-cv-proptg)').click(); await x.until(() => window.__slNext.nav().rows.length); };
    x.sites = async () => { await x.page.locator('.sl-cv-bar [data-nx-drafts]').click(); };
    x.root = () => x.page.locator('.sl-sys-system .box').innerText();
    x.areas = () => x.page.$$eval('.nx-area', (l) => l.map((e) => e.innerText.replace(/\s+/g, ' ').trim()));
    if (where) await x.visit(where);
    return x;
  };
  return { step, up, now: () => on };
};
