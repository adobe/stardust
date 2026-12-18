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
// A new page (GENERATION.md use case 1): newpage.mjs's checks of the document, the host writing it into its thread, and the route.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { pageDocOf, pagePathOf, cleanMarkup, sitePictures, siteBlockList, blockListText, consideredOf, outlineBands } from '../src/newpage.mjs';
import { engineHost } from '../src/handlers.mjs';
import { offPattern, declaredLooks } from '../src/usage.mjs';
import { makeCtx, post, stored, quiet, THREADS_KEY, PID, URL_ATTEND } from './helpers.mjs';

const KNOWN = new Set(['cards', 'quote']); const IMAGES = [{ n: 2, label: 'team.jpg', url: 'https://x/team.jpg' }];
describe('newpage.mjs: the document checked in code', () => {
  test('sections as the site\'s documents have them, the title and description as metadata in the last section', () => {
    const d = pageDocOf({ title: 'Our team', description: 'Who we are.', html: '<div><h1>Our team</h1><p>Words.</p></div><div><div class="cards"><div><div><img src="attachment:2" alt="The team"></div><div>Ana</div></div></div></div>' }, { known: KNOWN, images: IMAGES });
    assert.equal(d.sections, 2); assert.deepEqual(d.blocks, ['cards']); assert.deepEqual(d.images, [2]); assert.deepEqual(d.left, []);
    assert.equal(d.html, '<body><header></header><main><div><h1>Our team</h1><p>Words.</p></div><div><div class="cards"><div><div><img src="attachment:2" alt="The team"></div><div>Ana</div></div></div><div class="metadata"><div><div>Title</div><div>Our team</div></div><div><div>Description</div><div>Who we are.</div></div></div></div></main><footer></footer></body>'); });
  test('a block the site does not have is refused; an image not attached, a script, a handler never reach the document', () => {
    assert.match(pageDocOf({ title: 'x', html: '<div><div class="carousel"></div></div>' }, { known: KNOWN }).error, /blocks the site does not have: carousel.*make_block/);
    const d = pageDocOf({ title: 'x', html: '<div><p onclick="x()">a</p><script>steal()</script><img src="https://elsewhere/x.png"><a href="javascript:x()">b</a></div>' }, { known: KNOWN });
    assert.doesNotMatch(d.html, /onclick|script|elsewhere|javascript/); assert.deepEqual(d.left, ['an image that was not attached was left out']);
    assert.match(pageDocOf({ title: '', html: '<div></div>' }).error, /title/); assert.match(pageDocOf({ title: 'x', html: 'no sections' }).error, /no sections/);
    assert.equal(cleanMarkup('<div style="color:red">a</div>'), '<div>a</div>'); });
  test('the site\'s pictures in one form, however written: the site\'s preview address and the picture\'s path, its query kept; others as they are', () => {
    const site = 'https://main--site--org.aem.page/home';
    const out = sitePictures('<img src="./media_0a1b.jpg?width=750" alt="a"><img alt="b" src="media_0c0d.png"><img src="https://main--site--org.aem.page/media_0e0f.jpg"><img src="https://elsewhere.example/media_0a1b.jpg"><img src="./logo.svg">', site);
    assert.deepEqual([...out.matchAll(/src="([^"]*)"/g)].map((m) => m[1]), ['https://main--site--org.aem.page/media_0a1b.jpg?width=750', 'https://main--site--org.aem.page/media_0c0d.png', 'https://main--site--org.aem.page/media_0e0f.jpg', 'https://elsewhere.example/media_0a1b.jpg', './logo.svg']);
    assert.equal(sitePictures('<img src="./media_0a1b.jpg">', null), '<img src="./media_0a1b.jpg">'); });
  test('a look the block\'s contract declares is a way to write it, whether or not a page read does so yet; a look nothing declares is not', () => {
    const usage = { 'info-cards': { total: 5, combos: { '': 3, wide: 2 }, examples: {} } }; const pack = { components: { 'info-cards': { contract: { looks: [{ name: 'default' }, { name: 'wide', class: 'wide' }, { name: 'dialogs', class: 'dialogs' }] } }, plain: { contract: {} } } };
    const declared = declaredLooks(pack); assert.deepEqual(declared, { 'info-cards': ['wide', 'dialogs'], plain: [] });
    assert.match(offPattern(usage, 'info-cards', ['dialogs']), /this site never writes it so \(dialogs is no look of it\)/, 'as before, without the contract');
    assert.equal(offPattern(usage, 'info-cards', ['dialogs'], { declared: declared['info-cards'] }), null, 'declared, alone');
    assert.equal(offPattern(usage, 'info-cards', ['dialogs', 'wide'], { declared: declared['info-cards'] }), null, 'declared, on a way the site writes');
    assert.match(offPattern(usage, 'info-cards', ['dialogs', 'odd'], { declared: declared['info-cards'] }), /never writes it so/, 'with a look nothing declares');
    assert.match(offPattern(usage, 'info-cards', ['odd'], { declared: declared['info-cards'] }), /odd is no look of it/);
    const html = '<div><div class="info-cards dialogs"><div><div>Terms</div></div></div></div>'; const known = new Set(['info-cards']);
    assert.match(pageDocOf({ title: 'x', html }, { known, usage }).error, /never writes it so/); assert.deepEqual(pageDocOf({ title: 'x', html }, { known, usage, declared }).blocks, ['info-cards']); });
  test('the path: under the page it was started from, its slug from the words; at the top from the home page', () => {
    assert.equal(pagePathOf('/about/', 'Our Team & Values!'), '/about/our-team-values'); assert.equal(pagePathOf('/', 'Café menu'), '/cafe-menu'); assert.equal(pagePathOf('/index', ''), '/new-page'); });
});

describe('newpage.mjs: the blocks a new page may use, listed by the server', () => {
  const COMPONENTS = { 'hero-wide': { contract: { title: 'Hero, wide', anatomy: [{ part: 'panel' }, { part: 'headline' }, { part: 'actions' }], looks: [{ name: 'default' }, { name: 'dark', class: 'dark' }] } }, cards: { contract: { title: 'Cards' } }, quote: { contract: { title: 'Quote', properties: [{ name: 'words' }, { name: 'by' }] } }, header: { contract: { title: 'Header' } } };
  const USAGE = { 'hero-wide': { total: 8, combos: { '': 6, dark: 2 } }, 'jump-nav': { total: 5, combos: { '': 3, sticky: 2 } }, cards: { total: 3, combos: { '': 3 } }, metadata: { total: 9, combos: {} } };
  const WHERE = { 'hero-wide': ['/products', '/about'], 'jump-nav': ['/products'], cards: ['/'] };
  test('the page\'s blocks, the design system\'s components, the ones the site\'s pages use and the ones made in Stardust: one list, the most used first', () => {
    const list = siteBlockList({ page: ['cards', 'teaser', 'made-here'], components: COMPONENTS, usage: USAGE, where: WHERE, made: [{ name: 'made-here', title: 'Made here' }, { name: 'cards', title: 'x' }] });
    assert.deepEqual(list.map((b) => b.name), ['hero-wide', 'jump-nav', 'cards', 'quote', 'teaser', 'made-here'], 'no metadata, no header; the block made in Stardust last, though the page draws it');
    assert.deepEqual(list[0], { name: 'hero-wide', title: 'Hero, wide', parts: ['panel', 'headline', 'actions'], looks: ['dark'], uses: 8, on: '/products', design: true, made: false });
    assert.deepEqual([list[1].design, list[1].looks, list[1].on], [false, ['sticky'], '/products'], 'a block only the pages use: its looks from how they write it');
    assert.equal(list.find((b) => b.name === 'cards').made, false, 'a block the site has is the site\'s, whatever was made under its name'); assert.equal(list.at(-1).made, true);
    assert.deepEqual(siteBlockList({}), []); assert.equal(siteBlockList({ page: Array.from({ length: 300 }, (_, i) => `b-${i}`) }).length, 200); });
  test('as the agent reads it: a line a block with what it holds, how often and where; the made ones apart', () => {
    const text = blockListText(siteBlockList({ page: ['teaser'], components: COMPONENTS, usage: USAGE, where: WHERE, made: [{ name: 'made-here', title: 'Made here' }] }));
    assert.match(text, /^The site's blocks \(5;/); assert.match(text, /- hero-wide: Hero, wide · holds panel, headline, actions · looks dark · 8 uses, e\.g\. on \/products\n/);
    assert.match(text, /- jump-nav · looks sticky · 5 uses, e\.g\. on \/products\n/); assert.match(text, /- quote · holds words, by · in the design system, on no page read\n/); assert.match(text, /- teaser · on the page the request was started from\n/);
    assert.match(text, /Made in Stardust before, not in the site's code yet[^\n]*: made-here \("Made here"\)\.$/); assert.equal(blockListText([]), "The site's blocks: none known."); });
  test('a new block says which of the site\'s blocks were considered: by name on a site that has blocks, kept after its note', () => {
    const c = consideredOf('jump-nav holds links only; this part needs a search field too.', ['hero-wide', 'jump-nav']); assert.deepEqual(c.named, ['jump-nav']);
    assert.equal(c.note('Links with a search field'), 'Links with a search field. Site blocks considered: jump-nav holds links only; this part needs a search field too.');
    assert.match(consideredOf('nothing fits', ['hero-wide', 'jump-nav']).error, /by name \(the site has hero-wide, jump-nav\)/); assert.match(consideredOf('', ['cards']).error, /considered/);
    assert.match(consideredOf('I looked at hero-wide-two', ['hero-wide']).error, /by name/, 'another block\'s name does not count');
    assert.equal(consideredOf('', []).note('A map.'), 'A map.', 'a site with no blocks known: nothing to consider'); });
});

const thread = () => ({ id: 't_n', kind: 'designer', selector: 'main', label: 'New page', createdAt: 'x', newPage: { path: '/about/team' }, entries: [{ id: 'e_n1', author: 'designer', text: 'a team page', at: 'x' }] });
const DOC = { kind: 'newpage', threadId: 't_n', pageId: PID, url: URL_ATTEND, space: '', path: '/about/team', blocks: ['cards'], made: [], images: IMAGES, packKey: null };
const BLOCK = { name: 'team-grid', title: 'Team grid', note: 'People in a grid.', considered: 'cards holds a picture and a line per item, not a person with a role and a quote.', css: '.team-grid { display: grid; }', js: 'export default function decorate() {}', contract: '{}', sample: '<div class="team-grid"><div><div>[Name]</div></div></div>' };
describe('the host: a new page in its thread', () => {
  test('the blocks it makes, then the page using them; a second page takes the first one\'s place', async () => {
    const ctx = makeCtx({ seed: { [THREADS_KEY]: [thread()] } }); const host = engineHost(ctx.store);
    assert.match((await host.made(DOC, 'newpage', { title: 'Team', html: '<div><div class="team-grid"></div></div>' }, 'c0')).text, /does not have: team-grid/);
    assert.match((await host.made(DOC, 'block', { ...BLOCK, considered: 'none of them fits' }, 'c0b')).text, /which of the site's blocks you looked at.*the site has cards.*Nothing was made/, 'a new block names the site blocks it considered');
    await host.made(DOC, 'block', BLOCK, 'c1'); await host.made(DOC, 'block', { ...BLOCK, name: 'team-quote', sample: '<div class="team-quote"></div>' }, 'c2');
    assert.equal((await stored(ctx))[0].entries.find((e) => e.proposal?.block?.name === 'team-grid').proposal.block.note, 'People in a grid. Site blocks considered: cards holds a picture and a line per item, not a person with a role and a quote.');
    const ps = (await stored(ctx))[0].entries.filter((e) => e.proposal).map((e) => e.proposal); assert.deepEqual(ps.map((p) => [p.block.name, !!p.replacedBy]), [['team-grid', false], ['team-quote', false]], 'two blocks, neither a revision of the other');
    const r = await host.made(DOC, 'newpage', { title: 'Team', description: 'd', html: '<div><h1>Team</h1></div><div><div class="team-grid"><div><div><img src="attachment:2" alt=""></div></div></div><div class="cards"></div></div>', note: 'The team page.' }, 'c3');
    assert.match(r.text, /ready: 2 sections, blocks: team-grid, cards/);
    const e = (await stored(ctx))[0].entries.at(-1); assert.equal(e.newPage.path, '/about/team'); assert.deepEqual(e.newPage.blocks, ['team-grid']); assert.deepEqual(e.newPage.images, IMAGES); assert.equal(e.newPage.callId, 'c3');
    assert.match((await host.made(DOC, 'newpage', { title: 'Team', html: '<div></div>' }, 'c3')).text, /^Already made/);
    await host.made(DOC, 'newpage', { title: 'Team 2', html: '<div><h1>Team</h1></div>' }, 'c4'); const pages = (await stored(ctx))[0].entries.filter((x) => x.newPage); assert.equal(pages[0].newPage.replacedBy, pages[1].id); });
});

describe('the route', () => {
  test('a new page goes to the engine in a thread of its own with the path, the site\'s blocks and the attached images; a bad path or no engine is refused', async () => {
    const ctx = makeCtx({ seed: { [THREADS_KEY]: [] } }); const host = engineHost(ctx.store); const calls = [];
    const engine = { async start(o) { calls.push(o); host.started(o.doc, { conv: 4, sub: 1 }); return { convId: 4, subId: 1 }; }, tools: async () => [], wait: async () => ({ status: 'done', answer: 1 }), answer: async () => 'A team page.', progress: (k, s) => host.progress(k, s) };
    host.attach(engine); ctx.engine = engine; ctx.waitUntil = () => {};
    const ev = await quiet(async () => { const r = await post(ctx, 'page/new', { intent: 'a page for our team', path: '/about/team', blocks: ['cards'] }); const out = []; for await (const x of r.stream) out.push(x); return out; });
    assert.equal(ev[0].type, 'thread'); assert.equal(calls[0].kind, 'newpage'); assert.equal(calls[0].doc.path, '/about/team'); assert.deepEqual(calls[0].doc.blocks, ['cards']); assert.deepEqual(calls[0].doc.blockList.map((b) => b.name), ['cards']); assert.match(calls[0].input[0].text, /new page at \/about\/team/);
    const t = (await stored(ctx))[0]; assert.equal(t.newPage.path, '/about/team'); assert.equal(t.entries[0].text, 'a page for our team'); assert.equal(t.entries.at(-1).text, 'A team page.');
    // the board's node: the places of the page's parts, told before anything is written (the material's headings), and its pictures
    assert.deepEqual(ev[1], { type: 'outline', bands: 3, images: [] }); assert.equal(outlineBands('# A\n\ntext\n\n## B\n\n## C\n### not counted\n'), 3); assert.equal(outlineBands('<h1>A</h1><h2>B</h2><h3>c</h3>'), 2); assert.equal(outlineBands(Array.from({ length: 30 }, (_, i) => `## H${i}`).join('\n')), 10); assert.equal(outlineBands(''), 3);
    assert.equal((await quiet(() => post(ctx, 'page/new', { intent: 'x', path: '/About Us' }))).status, 400);
    const off = makeCtx(); assert.equal((await quiet(() => post(off, 'page/new', { intent: 'x', path: '/a' }))).status, 409); });
});

describe('the route lists the site\'s blocks itself', () => {
  test('the dialog\'s page blocks, the uploaded design system\'s components and the site\'s map reach the run as one list; a block made in Stardust apart', async () => {
    const ctx = makeCtx({ seed: { [THREADS_KEY]: [], 'blockusage2:example/demo': { pages: 3, usage: { 'hero-wide': { total: 8, combos: { '': 8 }, examples: {} }, 'jump-nav': { total: 5, combos: { '': 5 }, examples: {} } }, content: [], where: { 'hero-wide': ['/products'], 'jump-nav': ['/products'] }, at: new Date().toISOString() } } });
    assert.equal((await post(ctx, 'design/upload', { files: { 'DESIGN.md': '---\nname: "Demo"\n---\n', 'components/quote.json': JSON.stringify({ name: 'quote', title: 'Quote', anatomy: [{ part: 'words', selector: '.quote-words' }] }) } })).status, 200);
    const host = engineHost(ctx.store); const calls = [];
    const engine = { async start(o) { calls.push(o); host.started(o.doc, { conv: 5, sub: 2 }); return { convId: 5, subId: 2 }; }, tools: async () => [], wait: async () => ({ status: 'done', answer: 1 }), answer: async () => 'A page.', progress: (k, s) => host.progress(k, s) };
    host.attach(engine); ctx.engine = engine; ctx.waitUntil = () => {};
    await quiet(async () => { const r = await post(ctx, 'page/new', { intent: 'a products page', path: '/products/new', blocks: ['cards', 'made-here'], made: [{ name: 'made-here', title: 'Made here', sample: '<div class="made-here"></div>' }] }); for await (const x of r.stream) void x; });
    const d = calls[0].doc; assert.deepEqual(d.blockList.map((b) => [b.name, b.made]), [['hero-wide', false], ['jump-nav', false], ['quote', false], ['cards', false], ['made-here', true]]);
    assert.deepEqual(d.blocks, ['hero-wide', 'jump-nav', 'quote', 'cards']); assert.deepEqual(d.made.map((m) => m.name), ['made-here']); assert.deepEqual(d.blockList.find((b) => b.name === 'quote').parts, ['words']);
    // and the run may place a block the dialog never listed, because the site's pages use it
    const t = (await stored(ctx))[0]; const r = await host.made({ ...d, threadId: t.id }, 'newpage', { title: 'Products', html: '<div><div class="hero-wide"><div><div><h1>Products</h1></div></div></div></div><div><div class="jump-nav"><div><div>Rates</div></div></div></div>' }, 'cz');
    assert.match(r.text, /ready: 2 sections, blocks: hero-wide, jump-nav/);
    // a new block named like one of the site's own is refused: the design system's (its contract), a block its pages use, a block of the start page
    assert.ok(await host.pack(d), 'the run reads the design system the route read');
    for (const name of ['quote', 'jump-nav', 'cards']) { const no = await host.made({ ...d, threadId: t.id }, 'block', { ...BLOCK, name, sample: `<div class="${name}"><div><div>x</div></div></div>`, considered: 'cards does not hold this.' }, `cb-${name}`);
      assert.match(no.text, new RegExp(`The site already has a block named "${name}"`), `${name} is taken`); }
    assert.equal((await stored(ctx))[0].entries.filter((e) => e.proposal?.block).length, 0); });
});

describe('a new page as it is written', () => {
  test('what make_page is writing is streamed to the board as it grows, cleaned as the document will be', async () => {
    const ctx = makeCtx({ seed: { [THREADS_KEY]: [] } }); const host = engineHost(ctx.store); let polls = 0;
    const partial = async () => { polls += 1; return [{ name: 'make_page', callId: 'c9', args: { title: 'Team', html: `<div><h1>Team</h1><p onclick="x()">We are here.</p></div><div><script>steal()</script><p>${'More words. '.repeat(30)}</p></div><div><p>unfinished` } }]; };
    const engine = { async start(o) { host.started(o.doc, { conv: 7, sub: 4 }); return { convId: 7, subId: 4 }; }, tools: async () => [], partial, wait: async () => (polls >= 3 ? { status: 'done', answer: 1 } : { status: 'running' }), answer: async () => 'A page.', progress: (k, s) => host.progress(k, s) };
    host.attach(engine); ctx.engine = engine; ctx.waitUntil = () => {};
    const ev = await quiet(async () => { const r = await post(ctx, 'page/new', { intent: 'a team page', path: '/about/team' }); const out = []; for await (const x of r.stream) out.push(x); return out; });
    const drafts = ev.filter((x) => x.type === 'draft' && x.tool === 'make_page'); assert.ok(drafts.length >= 1, `${drafts.length} drafts`); assert.equal(drafts[0].callId, 'c9'); assert.equal(drafts[0].title, 'Team');
    assert.match(drafts.at(-1).html, /<div><h1>Team<\/h1><p>We are here\.<\/p><\/div><div><p>More words\./); assert.match(drafts.at(-1).html, /<div><p>unfinished$/, 'as far as it is written'); assert.doesNotMatch(drafts.at(-1).html, /script|onclick|steal/); });
});

describe('a test server can keep a page out of a run\'s reach', () => {
  test('with SL_TEST_HIDE=1 the paths kept under test:hidden are answered as not there; without it nothing is hidden', async () => {
    const seed = { 'test:hidden': ['/products/secret'] }; const got = []; const get = async (u) => { got.push(String(u)); return new Response('<div><p>the page</p></div>', { status: 200 }); };
    const hid = engineHost(makeCtx({ seed }).store, { SL_TEST_HIDE: '1' }, { fetch: get }); const doc = { url: URL_ATTEND, pageId: PID, space: '' };
    assert.equal(await hid.site(doc, '/products/secret'), 'Nothing at /products/secret (HTTP 404).'); assert.equal(await hid.site(doc, '/products/secret.html'), 'Nothing at /products/secret.html (HTTP 404).'); assert.deepEqual(got, []);
    assert.match(await hid.site(doc, '/products/other'), /The content of \/products\/other as authored/); assert.equal(got.length, 1);
    const open = engineHost(makeCtx({ seed }).store, {}, { fetch: get }); assert.match(await open.site(doc, '/products/secret'), /The content of \/products\/secret as authored/); });
});

describe('a new page is a draft until it is saved', () => {
  const made = () => ({ ...thread(), entries: [...thread().entries,
    { id: 'e_b', author: 'stardust', text: 'a block', at: 'x', proposal: { id: 'p_b', block: { name: 'team-grid', title: 'Team grid', note: 'n', js: 'export default function decorate() {}', contract: '{}', md: '# Team grid' }, ops: [{ op: 'style', css: '.team-grid { display: grid; }' }] } },
    { id: 'e_p1', author: 'stardust', text: 'first', at: 'x', newPage: { path: '/about/team', title: 'Team', html: '<body><main><div>old</div></main></body>', blocks: [], images: [], replacedBy: 'e_p2' } },
    { id: 'e_p2', author: 'stardust', text: 'second', at: 'x', newPage: { path: '/about/team', title: 'Team', description: 'd', html: '<body><main><div><div class="team-grid"></div></div></main></body>', blocks: ['team-grid'], images: IMAGES } }] });
  test('its draft: the page as made last, its images, its new blocks with the files a save writes; none for another thread', async () => {
    const ctx = makeCtx({ seed: { [THREADS_KEY]: [made()] } }); const r = await post(ctx, 'page/draft', { threadId: 't_n' }); assert.equal(r.status, 200);
    assert.equal(r.body.threadId, 't_n'); assert.equal(r.body.path, '/about/team'); assert.match(r.body.html, /team-grid/); assert.deepEqual(r.body.images, IMAGES); assert.equal(r.body.written, undefined);
    assert.deepEqual(r.body.blocks, [{ name: 'team-grid', title: 'Team grid', note: 'n', js: 'export default function decorate() {}', css: '.team-grid { display: grid; }', contract: '{}', md: '# Team grid' }]);
    assert.equal((await post(ctx, 'page/draft', { threadId: 't_other' })).status, 404); });
  test('a page that uses a block another draft made: the creator is told, its draft carries that block\'s code for the save; a block whose draft is gone is said to be missing', async () => {
    // the run: the block is one made before (the dialog sends it), not made in this run
    const ctx = makeCtx({ seed: { [THREADS_KEY]: [thread()], 'sitechanges:example/demo': [
      { proposalId: 'p_old', threadId: 't_x', shown: false, at: '2026-01-01', ops: [{ op: 'style', css: '.jump-links { color: red; }' }], block: { name: 'jump-links', title: 'Jump links', note: 'first', js: 'export default function decorate() { /* 1 */ }', contract: { title: 'Jump links' }, md: '# 1' } },
      { proposalId: 'p_new', threadId: 't_x', shown: true, at: '2026-01-02', ops: [{ op: 'style', css: '.jump-links { display: flex; }' }], block: { name: 'jump-links', title: 'Jump links', note: 'second', js: 'export default function decorate() { /* 2 */ }', contract: { title: 'Jump links' }, md: '# 2' } }] } });
    const host = engineHost(ctx.store); const doc = { ...DOC, made: [{ name: 'jump-links', title: 'Jump links', sample: '<div class="jump-links"></div>' }, { name: 'gone-block', title: 'Gone' }] };
    const r = await host.made(doc, 'newpage', { title: 'Team', html: '<div><div class="jump-links"><div><div>Rates</div></div></div><div class="gone-block"></div><div class="cards"></div></div>' }, 'c1');
    assert.match(r.text, /It uses jump-links, gone-block, made in another draft and not in the site's code yet: the creator is told, and saving the page writes their code too\./);
    const e = (await stored(ctx))[0].entries.at(-1); assert.deepEqual(e.newPage.earlier, ['jump-links', 'gone-block']); assert.deepEqual(e.newPage.blocks, []);
    assert.deepEqual(e.newPage.checks.lines[0], { kind: 'blocks', title: 'This page uses 2 blocks made in another draft, not in the site\'s code yet: saving the page writes their code too', items: ['jump-links: Jump links', 'gone-block: Gone'] });
    // its draft, for the save: the block's code as the site's list keeps it now (the one shown), and the one that is gone named
    const d = (await post(ctx, 'page/draft', { threadId: 't_n' })).body;
    assert.deepEqual(d.blocks, [{ name: 'jump-links', title: 'Jump links', note: 'second', js: 'export default function decorate() { /* 2 */ }', css: '.jump-links { display: flex; }', contract: { title: 'Jump links' }, md: '# 2', earlier: true }]);
    assert.deepEqual(d.missing, ['gone-block']); assert.equal((await post(makeCtx({ seed: { [THREADS_KEY]: [made()] } }), 'page/draft', { threadId: 't_n' })).body.missing, undefined, 'a page of its own blocks misses none'); });
  test('written: where, recorded on the page as made last and given back with its draft; an address that is not one is refused', async () => {
    const ctx = makeCtx({ seed: { [THREADS_KEY]: [made()] } });
    assert.equal((await post(ctx, 'page/written', { threadId: 't_n', href: 'javascript:x()' })).status, 400);
    assert.equal((await post(ctx, 'page/written', { threadId: 't_n', href: 'https://main--site--org.aem.page/about/team' })).status, 400, 'another site\'s address'); assert.equal((await post(ctx, 'page/written', { threadId: 't_n', href: 'https://main--demo--example.aem.page/about' })).status, 400, 'another path than the new page\'s');
    const r = await post(ctx, 'page/written', { threadId: 't_n', href: 'https://main--demo--example.aem.page/about/team', branch: 'sl-np-team' }); assert.equal(r.status, 200);
    const e = (await stored(ctx))[0].entries.find((x) => x.id === 'e_p2'); assert.equal(e.newPage.written.url, 'https://main--demo--example.aem.page/about/team'); assert.equal(e.newPage.written.branch, 'sl-np-team');
    assert.equal((await stored(ctx))[0].entries.find((x) => x.id === 'e_p1').newPage.written, undefined);
    assert.equal((await post(ctx, 'page/draft', { threadId: 't_n' })).body.written.url, 'https://main--demo--example.aem.page/about/team'); });
});
