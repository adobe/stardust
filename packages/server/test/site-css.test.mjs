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
// A new block is made on the site's design system, or says it cannot: what the site's own CSS gives every page (site-css.mjs), a new block
// checked against it (block.mjs), the host keeping to it for the new-block board and for a new page's blocks alike, and what a run on a new
// block's canvas says first when the design system was not read.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { siteCssOf, readSiteCss, siteFromVars, definedOf, siteTokens, blockFindings, siteCssText, rulesOf, resolved } from '../src/site-css.mjs';
import { madeBlock } from '../src/block.mjs';
import { engineHost, siteCssFor, designUnreadSays, designUnreadBrief } from '../src/handlers.mjs';
import { designNote } from '../src/design.mjs';
import { makeCtx, post, stored, quiet } from './helpers.mjs';

// a made-up site: its tokens in a stylesheet of their own, its shared styles (the button), its fonts as one family a cut, none bold
const TOKENS = `/* generated */\n:root {\n  --acme-tail: helvetica, arial, sans-serif;\n  --acme-regular: "Acme-Regular", acme-fallback, var(--acme-tail);\n  --acme-bold: "Acme-Bold", acme-fallback, var(--acme-tail);\n  --acme-ink: #101820;\n  --acme-paper: #ffffff;\n  --acme-accent: #0c6cce;\n  --acme-rule: #ccc;\n  --acme-gutter: 8px;\n  --acme-shadow: 0 2px 4px 0 rgb(0 0 0 / 10%);\n}\n@media (width >= 900px) { :root { --acme-gutter: 24px; } }\n.hero { --hero-height: 400px; }`;
const STYLES = `@import url("extra.css");\n@font-face { font-family: acme-fallback; src: local('Arial'); font-weight: bold; }\nbody { --page-max: 1200px; font-family: var(--acme-regular); }\np.button-wrapper { margin: 0; }\na.button:any-link, button.button { display: inline-block; padding: 12px 24px; background: var(--acme-accent); color: var(--acme-paper); }\na.button.secondary, button.button.secondary { background: none; border: 1px solid var(--acme-accent); }\n.cards a.button.ghost { border: 0; }`;
const FONTS = `@font-face { font-family: Acme-Regular; src: url('/fonts/acme-regular.woff2') format('woff2'); font-weight: normal; }\n@font-face { font-family: "Acme-Bold"; src: url(/fonts/acme-bold.woff2); font-weight: 400; }`;
const SITE = () => siteCssOf([{ path: '/styles/tokens.css', css: TOKENS }, { path: '/styles/styles.css', css: STYLES }, { path: '/styles/fonts.css', css: FONTS }]);

describe('site-css.mjs: what the site\'s own CSS gives every page', () => {
  test('its custom properties (the ones every page gets, their first value), its button and its kinds, its fonts and whether they have a bold', () => {
    const s = SITE();
    assert.deepEqual(Object.keys(s.vars), ['--acme-tail', '--acme-regular', '--acme-bold', '--acme-ink', '--acme-paper', '--acme-accent', '--acme-rule', '--acme-gutter', '--acme-shadow', '--page-max']);
    assert.equal(s.vars['--acme-gutter'], '8px', 'the value outside a media query'); assert.equal(s.vars['--hero-height'], undefined, 'a block\'s own property is not the site\'s');
    assert.deepEqual(s.button, { selector: 'a.button', kinds: ['secondary'] }, 'a kind a block gives the button (ghost) is not the site\'s');
    assert.deepEqual(s.fonts, { faces: 2, bold: false, cuts: ['--acme-regular', '--acme-bold'] }, 'a fallback made of local fonts is no face of the site');
    assert.equal(resolved(s.vars['--acme-bold'], s.vars), '"Acme-Bold", acme-fallback, helvetica, arial, sans-serif');
    assert.deepEqual(siteTokens(s).map((t) => `${t.css}=${t.type}`), ['--acme-regular=fontFamily', '--acme-bold=fontFamily', '--acme-ink=color', '--acme-paper=color', '--acme-accent=color', '--acme-rule=color']); });
  test('a site with a bold weight, with no button, with no custom properties', () => {
    const s = siteCssOf([{ path: '/a.css', css: '@font-face { font-family: X; src: url(x.woff2); font-weight: 100 900; } .cards a.button { padding: 4px; background: red; }' }]);
    assert.equal(s.fonts.bold, true); assert.equal(s.button, null); assert.deepEqual(s.vars, {}); assert.equal(siteCssText(s), ''); });
  test('rules are read through comments, media queries and values with semicolons in them', () => {
    const r = rulesOf('/* a { b: c } */ @media (width > 1px) { .x { background: url("data:image/svg+xml;base64,AA;BB"); color: red } } .y{--z:1}');
    assert.deepEqual(r.map((x) => [x.selector, x.decls.map((d) => d.prop).join()]), [['.x', 'background,color'], ['.y', '--z']]); });
  test('read from the site: the stylesheets the page links, the ones by convention, what they import; the site\'s own origin only', async () => {
    const asked = []; const files = { '/plans': '<html><head><link rel="stylesheet" href="/styles/tokens.css"><link rel=stylesheet href="https://cdn.example/x.css"><link rel="icon" href="/favicon.css"></head></html>',
      '/styles/tokens.css': TOKENS, '/styles/styles.css': STYLES, '/styles/extra.css': ':root { --acme-extra: 1px; }', '/styles/lazy-styles.css': '<!DOCTYPE html><html>not found</html>' };
    const get = async (u) => { const x = new URL(u); asked.push(x.origin === 'https://main--shop--acme.aem.page' ? x.pathname : u); return x.pathname in files ? new Response(files[x.pathname], { status: 200 }) : new Response('', { status: 404 }); };
    const s = await readSiteCss(get, 'https://main--shop--acme.aem.page/plans?sl-new-block');
    assert.deepEqual(s.files, ['/styles/tokens.css', '/styles/styles.css', '/styles/extra.css']); assert.equal(s.vars['--acme-extra'], '1px'); assert.ok(s.button);
    assert.deepEqual(asked, ['/plans', '/styles/tokens.css', '/styles/styles.css', '/styles/fonts.css', '/styles/lazy-styles.css', '/styles/extra.css'], 'nothing asked of another origin');
    assert.equal(await readSiteCss(async () => new Response('', { status: 401 }), 'https://main--shop--acme.aem.page/'), null); });
  test('what a browser saw on the page\'s root stands in where the server cannot read', () => {
    const s = siteFromVars('--acme-ink: #101820\n--acme-gutter: 8px;\nnot a property\n--acme-ink: red');
    assert.deepEqual(s.vars, { '--acme-ink': '#101820', '--acme-gutter': '8px' }); assert.equal(s.from, 'browser'); assert.equal(s.button, null); assert.equal(siteFromVars(''), null); });
  test('for the model: the names by name, the button, the fonts', () => {
    const t = siteCssText(SITE()); assert.match(t, /A var\(\) in a block is one of these, by name/); assert.match(t, /--acme-accent: #0c6cce/);
    assert.match(t, /A call to action is the site's own button: a\.button \(with \.secondary\)/); assert.match(t, /no bold weight: heavier text is one of its font families \(var\(--acme-regular\), var\(--acme-bold\)\)/); });
});

const OK_CSS = '.plans { color: var(--acme-ink); font-family: var(--acme-regular); --plans-cols: 3; grid-template-columns: repeat(var(--plans-cols), 1fr); } .plans .plans-cta a.button { margin-top: var(--acme-gutter); } .plans th { font-family: var(--acme-bold); font-weight: normal; }';
describe('a new block against the site (F38)', () => {
  test('a block on the site\'s own names passes; its own properties, in its CSS or set by its module, are its own', () => {
    assert.deepEqual(blockFindings({ css: OK_CSS, js: '' }, SITE()).refuse, []);
    assert.deepEqual(blockFindings({ css: '.plans li { width: var(--plans-w); }', js: "export default function decorate(b) { b.style.setProperty('--plans-w', '10px'); }" }, SITE()).refuse, []); });
  test('a var() of a name the site does not define is refused, with the site\'s names; a literal fallback does not save it', () => {
    const f = blockFindings({ css: '.plans { color: var(--text-color, #000); background: var(--background-color); border-color: var(--acme-rule); }' }, SITE());
    assert.equal(f.refuse.length, 1); assert.match(f.refuse[0], /custom properties this site does not define: --text-color, --background-color/); assert.match(f.refuse[0], /Use the site's own, by name:\n--acme-tail/); assert.match(f.refuse[0], /--acme-ink: #101820/); assert.doesNotMatch(f.refuse[0], /--acme-rule,/); });
  test('the design system\'s tokens are names too; with only the names a browser saw, they are listed', () => {
    const pack = { tokens: [{ css: '--color-brand', path: 'color.brand', value: '#123456' }] };
    assert.deepEqual(blockFindings({ css: '.plans { color: var(--color-brand); }' }, SITE(), { defined: definedOf(SITE(), pack) }).refuse, []);
    assert.match(blockFindings({ css: '.plans { color: var(--nope); }' }, null, { defined: definedOf(null, pack) }).refuse[0], /Use the site's own, by name: --color-brand/);
    assert.match(blockFindings({ css: '.plans { color: var(--nope); }' }, siteCssOf([{ path: '/a.css', css: 'a { color: red }' }])).refuse[0], /defines no custom properties/); });
  test('a call to action drawn from scratch is refused where the site has its button; the site\'s button placed, or a link that is not one, is kept', () => {
    const drawn = '.plans a.plans-cta { background: var(--acme-accent); padding: 8px 16px; border-radius: 999px; }';
    assert.match(blockFindings({ css: drawn, note: 'Plans.' }, SITE()).refuse[0], /draws a button of its own \(\.plans a\.plans-cta\) where the site has one: a\.button \(with \.secondary\)/);
    assert.match(blockFindings({ css: '.plans .plans-btn { background-color: #000; padding: 4px; }' }, SITE()).refuse[0], /button of its own/);
    assert.deepEqual(blockFindings({ css: '.plans a.button { margin: 0 auto; padding: 4px; background: var(--acme-ink); }' }, SITE()).refuse, []);
    assert.deepEqual(blockFindings({ css: drawn, note: 'Tabs: each tab is a link, not a call to action.' }, SITE()).refuse, []);
    assert.deepEqual(blockFindings({ css: '.plans a { color: var(--acme-accent); } .plans button.plans-next { background: var(--acme-ink); padding: 4px; }' }, SITE()).refuse, [], 'a control is not a call to action');
    assert.deepEqual(blockFindings({ css: drawn }, siteCssOf([{ path: '/a.css', css: ':root { --acme-accent: red; }' }])).refuse, [], 'a site with no button of its own'); });
  test('a bold the site\'s fonts lack is refused, naming its cuts; a site with a bold weight, or no fonts read, says nothing', () => {
    const f = blockFindings({ css: '.plans th { font-weight: 700; } .plans b { font-weight: bold } .plans p { font-weight: 400 }' }, SITE());
    assert.match(f.refuse[0], /sets a bold font-weight 2 times, and this site's fonts have no bold weight/); assert.match(f.refuse[0], /var\(--acme-bold\)\) with font-weight: normal/);
    assert.deepEqual(blockFindings({ css: '.plans th { font-weight: 700; }' }, siteCssOf([{ path: '/a.css', css: '@font-face { font-family: X; src: url(x.woff2); font-weight: 700; }' }])).refuse, []);
    assert.deepEqual(blockFindings({ css: '.plans th { font-weight: 700; }' }, siteFromVars('--a: 1')).refuse, []); });
  test('nothing known of the site: nothing is checked', () => { assert.deepEqual(blockFindings({ css: '.plans { color: var(--anything); font-weight: 700 }' }, null), { refuse: [], flags: [] }); });
});

const ARGS = { name: 'plans', title: 'Plans', note: 'Compares the plans.', css: OK_CSS, js: "export default function decorate(block) { block.querySelectorAll('a').forEach((a) => a.classList.add('button')); }",
  contract: JSON.stringify({ title: 'Plans', looks: [{ name: 'default' }] }), sample: '<div class="plans"><div><div>Basic</div></div></div>' };
describe('make_block keeps to the site', () => {
  test('madeBlock: made when it fits, refused with what the site has when it does not', () => {
    assert.equal(madeBlock(ARGS, { site: SITE() }).block.name, 'plans');
    const r = madeBlock({ ...ARGS, css: '.plans { color: var(--text-color); } .plans th { font-weight: 700 }' }, { site: SITE() });
    assert.match(r.error, /^The block does not fit this site yet:\n- its CSS uses a custom property this site does not define: --text-color/); assert.match(r.error, /\n- it sets a bold font-weight once/); assert.match(r.error, /Nothing was made: call it again with the whole block, these put right\.$/);
    assert.equal(madeBlock({ ...ARGS, css: '.plans { color: var(--text-color); }' }).block.name, 'plans', 'with nothing known of the site, as before'); });
  test('a look added to a block made before is checked for what it adds, on the block\'s own names too', () => {
    const base = '.plans { --plans-cols: 3; color: var(--old-generic); }'; const look = '.plans.dark { background: var(--acme-ink); gap: var(--plans-cols); }';
    assert.equal(madeBlock({ ...ARGS, css: `${base}\n/* look: dark */\n${look}` }, { site: SITE(), only: look }).block.name, 'plans');
    assert.match(madeBlock({ ...ARGS, css: `${base}\n/* look: dark */\n.plans.dark { color: var(--nope); }` }, { site: SITE(), only: '.plans.dark { color: var(--nope); }' }).error, /^The look does not fit this site yet:[\s\S]*--nope[\s\S]*with the look, these put right/); });
});

// a page of the made-up site, its thread, and what a run knows
const PAGE = 'https://main--shop--acme.aem.page/plans'; const PID = 'u_main_shop_acme_aem_page_plans'; const KEY = `threads:${PID}`;
const thread = () => ({ id: 't_1', kind: 'designer', selector: '#sl-cv-new', label: 'New block', createdAt: '2026-12-18T10:00:00.000Z', entries: [{ id: 'e_d1', author: 'designer', text: 'a comparison of the plans', at: '2026-12-18T10:00:00.000Z' }] });
const DOC = { threadId: 't_1', pageId: PID, url: PAGE, space: '', newBlock: true, block: '', blocks: ['cards'], made: null, reach: null, packKey: null };
const { files: _f, ...KEPT } = SITE();
describe('the host: the same check wherever a block is made', () => {
  test('on the new-block board: refused with the site\'s names; made, with a literal the site has as a property written as that property', async () => {
    const ctx = makeCtx({ seed: { [KEY]: [thread()] } }); const host = engineHost(ctx.store); const doc = { ...DOC, site: KEPT };
    const no = await host.made(doc, 'block', { ...ARGS, css: '.plans { color: var(--text-color, #101820); }' }, 'c1'); assert.match(no.text, /does not fit this site yet/); assert.match(no.text, /--acme-ink: #101820/); assert.equal((await stored(ctx, KEY))[0].entries.length, 1, 'nothing written');
    const yes = await host.made(doc, 'block', { ...ARGS, css: `${OK_CSS} .plans td { border-bottom: 1px solid #CCC; background: #fafafa; }` }, 'c2'); assert.match(yes.text, /Block "plans" made/);
    const e = (await stored(ctx, KEY))[0].entries.at(-1); assert.match(e.proposal.ops[0].css, /border-bottom: 1px solid var\(--acme-rule\)/); assert.deepEqual(e.checks.fixed, ['#CCC → var(--acme-rule)']); assert.match(e.checks.findings[0], /A colour outside the design system's tokens: #fafafa/); });
  test('in a new page\'s run (no site given with the request): read from the site through the run\'s own fetch, and checked the same', async () => {
    const asked = []; const get = async (u) => { const p = new URL(u).pathname; asked.push(p); return p === '/styles/styles.css' ? new Response(`${TOKENS}\n${STYLES}`, { status: 200 }) : new Response('', { status: 404 }); };
    const url = 'https://main--store--acme.aem.page/'; const pid = 'u_main_store_acme_aem_page_'; const ctx = makeCtx({ seed: { [`threads:${pid}`]: [thread()] } }); const host = engineHost(ctx.store, {}, { fetch: get });
    const doc = { threadId: 't_1', pageId: pid, url, space: '', kind: 'newpage', blocks: ['cards'], packKey: null };
    const NP = { ...ARGS, considered: 'cards: it lists items in a grid, not plans side by side.' }; // (a new page's block says which of the site's blocks it looked at)
    assert.match((await host.made(doc, 'block', { ...NP, css: '.plans { color: var(--text-color); }' }, 'c1')).text, /this site does not define: --text-color[\s\S]*--acme-ink/); assert.ok(asked.includes('/styles/styles.css'));
    const n = asked.length; assert.match((await host.made(doc, 'block', NP, 'c2')).text, /Block "plans" made/); assert.equal(asked.length, n, 'read once, kept');
    assert.match(await host.siteText(doc), /--acme-accent: #0c6cce/); });
  test('a page that is not on Edge Delivery is not read by the server: what the browser saw stands in', async () => {
    let n = 0; const get = async () => { n += 1; return new Response(':root { --x: 1 }', { status: 200 }); };
    assert.equal(await siteCssFor('https://www.example.com/', get), null); assert.deepEqual((await siteCssFor('https://www.example.com/', get, '--seen: 2px')).vars, { '--seen': '2px' }); assert.equal(n, 0); });
});

describe('a run on a new block\'s canvas says first what it is made on', () => {
  test('a token GitHub refuses: the event carries the note every run shows (the toast, with its way to replace the token) and the thread\'s sentence begins with those words', async () => {
    const url = 'https://main--loans--acme.aem.page/'; const pid = 'u_main_loans_acme_aem_page_'; const ctx = makeCtx({ seed: { [`threads:${pid}`]: [{ ...thread(), entries: [] }] } }); const host = engineHost(ctx.store);
    const engine = { async start(o) { host.started(o.doc, { conv: 4, sub: 1 }); return { convId: 4, subId: 1 }; }, tools: async () => [], wait: async () => ({ status: 'done', answer: 1 }), answer: async () => 'Done.', progress: (k, s) => host.progress(k, s) };
    host.attach(engine); ctx.engine = engine; ctx.waitUntil = () => {};
    const real = globalThis.fetch; globalThis.fetch = async (u) => { const x = new URL(String(u)); if (x.hostname === 'api.github.com') return new Response('{"message":"Bad credentials"}', { status: 401 }); return x.hostname === 'main--loans--acme.aem.page' && x.pathname === '/styles/styles.css' ? new Response(`${TOKENS}\n${STYLES}\n${FONTS}`, { status: 200 }) : new Response('', { status: 404 }); };
    try { const ev = await quiet(async () => { const r = await post(ctx, 'reply', { url, threadId: 't_1', text: 'a comparison of the plans', target: { html: '' }, reach: { level: 'new-block', newBlock: { blocks: ['cards'] } } }, { ghToken: 'ghp_refusedrefusedrefused0000' }); const out = []; for await (const x of r.stream) out.push(x); return out; });
      const d = ev.filter((x) => x.type === 'design'); assert.equal(d.length, 1, 'one event, so one toast'); assert.equal(d[0].code, 'token'); assert.match(d[0].note, /^GitHub does not accept the GitHub token the extension has[\s\S]*This block is made without the site's design system\./);
      assert.equal(d[0].said, `${d[0].note} It is made on the 10 custom properties the site's own CSS defines, and on its button.`); assert.equal((await stored(ctx, `threads:${pid}`))[0].entries.filter((e) => e.designUnread)[0].text, d[0].said);
    } finally { globalThis.fetch = real; } });
  test('what is said: no token, a token refused, no design/ at all, and the site\'s CSS unread too', () => {
    assert.equal(designUnreadSays({ state: 'read' }, KEPT), '');
    assert.equal(designUnreadSays({ state: 'no-source' }, KEPT), "The site's design system (its design/ folder) could not be read: Stardust has no GitHub token for this site's repository. This block is made on the 10 custom properties the site's own CSS defines, and on its button. To make it on the design system itself, add your GitHub token in the extension's options, or upload design/ (the menu's Design system), then ask again.");
    // a token GitHub refuses: the words every run uses for it (what was checked, where to replace the token), then what the block is made on
    const refused = { state: 'error', code: 'token', error: 'GitHub does not accept this token' }; const note = designNote(refused, { made: 'This block' });
    assert.match(note, /^GitHub does not accept the GitHub token the extension has[\s\S]*This block is made without the site's design system\./); assert.equal(designUnreadSays(refused, KEPT), `${note} It is made on the 10 custom properties the site's own CSS defines, and on its button.`);
    assert.match(designUnreadSays({ state: 'error', code: 'github', error: 'a timeout' }, KEPT), /could not be read from GitHub just now \(a timeout\): This block is made without the site's design system\. It is made on the 10 custom properties/);
    assert.match(designUnreadSays({ state: 'error', error: 'x' }, KEPT), /^The site's design system could not be read \(x\)\. This block is made on the 10 custom properties/);
    assert.equal(designUnreadSays({ state: 'none' }, siteFromVars('--a: 1')), "This site has no design system Stardust can read (no design/ folder in its repository). This block is made on the 1 custom properties the site's own CSS defines.");
    assert.equal(designUnreadBrief({ state: 'read' }, KEPT), ''); assert.match(designUnreadBrief({ state: 'no-source' }, KEPT), /^The site's design system could not be read: this block is made on what the site's own CSS defines\. Why, and how to give it, is in its thread\.$/);
    assert.match(designUnreadBrief({ state: 'none' }, KEPT), /^This site has no design system:/); assert.match(designUnreadBrief({ state: 'error' }, null), /^Neither the site's design system nor its CSS could be read/);
    assert.match(designUnreadSays({ state: 'no-source' }, null), /This block is made on the page's styles alone, and may not match the site: the site's own CSS could not be read either\. To make it on the design system itself/); });
  test('the request: the sentence in the thread before anything is made (once), sent with the design state, and the site\'s names given to the model', async () => {
    const url = 'https://main--bank--acme.aem.page/plans'; const pid = 'u_main_bank_acme_aem_page_plans'; const ctx = makeCtx({ seed: { [`threads:${pid}`]: [{ ...thread(), entries: [] }] } }); const host = engineHost(ctx.store); const calls = [];
    const engine = { async start(o) { calls.push(o); host.started(o.doc, { conv: 3, sub: 1 }); return { convId: 3, subId: 1 }; }, tools: async () => [], wait: async () => ({ status: 'done', answer: 1 }), answer: async () => 'Done.', progress: (k, s) => host.progress(k, s) };
    host.attach(engine); ctx.engine = engine; ctx.waitUntil = () => {};
    const real = globalThis.fetch; globalThis.fetch = async (u) => { const x = new URL(String(u)); return x.hostname === 'main--bank--acme.aem.page' && x.pathname === '/styles/styles.css' ? new Response(`${TOKENS}\n${STYLES}\n${FONTS}`, { status: 200 }) : new Response('', { status: 404 }); };
    try {
      const ask = async (text) => quiet(async () => { const r = await post(ctx, 'reply', { url, threadId: 't_1', text, target: { html: '' }, reach: { level: 'new-block', newBlock: { blocks: ['cards'], vars: '--from-the-browser: 1px' } } }); const ev = []; for await (const x of r.stream) ev.push(x); return ev; });
      const ev = await ask('a comparison of the plans'); const d = ev.find((x) => x.type === 'design'); assert.equal(d.state, 'no-source'); assert.match(d.brief, /could not be read: this block is made on what the site's own CSS defines/); assert.match(d.said, /could not be read: Stardust has no GitHub token[\s\S]*made on the 10 custom properties the site's own CSS defines, and on its button/);
      const t = (await stored(ctx, `threads:${pid}`))[0]; const said = t.entries.filter((e) => e.designUnread); assert.equal(said.length, 1); assert.equal(said[0].text, d.said); assert.equal(said[0].author, 'stardust');
      assert.ok(t.entries.findIndex((e) => e.designUnread) < t.entries.findIndex((e) => e.text === 'Done.'), 'said before the answer');
      assert.match(calls[0].input, /The custom properties this site's own CSS defines for every page[\s\S]*--acme-accent: #0c6cce[\s\S]*A call to action is the site's own button/); assert.deepEqual(Object.keys(calls[0].doc.site.vars).length, 10); assert.equal(calls[0].doc.site.files, undefined);
      const again = await ask('make it wider'); assert.equal(again.find((x) => x.type === 'design').said, undefined, 'once in a thread'); assert.equal((await stored(ctx, `threads:${pid}`))[0].entries.filter((e) => e.designUnread).length, 1);
    } finally { globalThis.fetch = real; } });
});

test('a property that changes with the window is told with every value and its width, not the first alone', async () => {
  const { widthsOf } = await import('../src/site-css.mjs');
  const css = `:root { --gutter: 8px; --band: 40px; --ink: #111; --far: 10px }
    @media (width >= 768px) { :root { --gutter: 16px; --band: 40px } }
    @media (min-width: 80em) { @supports (display: grid) { body, :root { --gutter: 40px } } }
    @media (max-width: 599px) { :root { --far: 4px } }
    @media print { :root { --ink: #000 } }
    @media (prefers-color-scheme: dark) { :root { --ink: #fff } }
    @media (width >= 768px) { .cards { --gutter: 99px } }`;
  const site = siteCssOf([{ path: '/styles/styles.css', css }]);
  assert.equal(site.vars['--gutter'], '8px'); assert.equal(site.vars['--ink'], '#111');
  assert.deepEqual(site.sizes, { '--gutter': [{ from: 0, value: '8px' }, { from: 768, value: '16px' }, { from: 1280, value: '40px' }], '--far': [{ from: 0, value: '4px' }, { from: 600, value: '10px' }] });
  const text = siteCssText(site); assert.match(text, /--gutter: 8px, from 768px wide 16px, from 1280px wide 40px\n/); assert.match(text, /--band: 40px\n/); assert.match(text, /changes with the width of the window/);
  assert.doesNotMatch(siteCssText(siteCssOf([{ path: '/a.css', css: ':root { --ink: #111 }' }])), /width of the window/);
  assert.deepEqual([widthsOf('screen and (min-width: 48em) and (max-width: 1023px)'), widthsOf('(600px <= width < 900px)'), widthsOf('print'), widthsOf('(hover: hover)')], [{ min: 768, max: 1023 }, { min: 600, max: 899.98 }, null, null]);
});
