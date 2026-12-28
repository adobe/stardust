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
// A new page against what the creator gave (newpage-checks.mjs): the links it may carry, the material's sentences it must carry, what was
// left out as lists; then the host: a link in neither refused, the missing parts sent back once, the lists kept with the page.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { linkKey, linksIn, pdfLinks, materialOf, checkLinks, sentencesOf, materialCoverage, coverageAsk, notesOf, resultsOf, resultLines, textOf, COVERAGE_ASK } from '../src/newpage-checks.mjs';
import { siteLinks } from '../src/variant.mjs';
import { engineHost, handle } from '../src/handlers.mjs';
import { save as boardSave, pack as boardPack, FILE_TEXT } from '../src/board.mjs';
import { makeCtx, post, stored, quiet, THREADS_KEY, PID, URL_ATTEND } from './helpers.mjs';

const SITE = 'https://main--demo--example.aem.page/attend';
const TEXT = `# Visit us

We are open every day. Call us on 1300 555 010 or write to hello@example.org.

- [Book a table](https://bookings.example.net/demo?from=site)
- [Our menu](/menu)
- [Call the kitchen](tel:+61 2 5550 1234)
- [Write to the chef](mailto:Chef@Example.org)
- [Learn more](https://partner.example.com/a.html)
- [Learn more](https://partner.example.com/b.html)

Button: [Find us](https://maps.example.com/demo)

[image: The dining room]

| Day | Hours |
| --- | --- |
| Monday | 9 to 5 |

opening-hours
See www.example.org/news for news.`;
const MATERIAL = materialOf({ intent: 'A page with the content attached. Keep the words.', files: [{ label: 'visit.md', text: TEXT, role: 'content' }] });
const siteOk = siteLinks(SITE, { content: [{ path: '/menu', items: [] }, { path: '/about', items: [] }] });

describe('the links a new page may carry', () => {
  test('one form of a target: a phone by its digits, an email by its address, an address without .html or a last slash', () => {
    assert.equal(linkKey('tel:+61 2 5550 1234'), 'tel:+61255501234'); assert.equal(linkKey('mailto:Chef@Example.org?subject=x'), 'mailto:chef@example.org');
    assert.equal(linkKey('https://Partner.example.com/a.html'), 'https://partner.example.com/a'); assert.equal(linkKey('https://partner.example.com/a/'), 'https://partner.example.com/a');
    assert.equal(linkKey('/menu.html', SITE), 'https://main--demo--example.aem.page/menu'); assert.equal(linkKey('#top'), '#top'); assert.equal(linkKey('https://x.example/a?b=1#c'), 'https://x.example/a?b=1#c'); });
  test('what a text gives: its links with their words, bare addresses, and emails and phone numbers written out (allowed, not counted as given)', () => {
    const ls = linksIn(TEXT); const by = (h) => ls.find((l) => l.href === h);
    assert.equal(by('https://bookings.example.net/demo?from=site').label, 'Book a table'); assert.equal(by('/menu').label, 'Our menu'); assert.equal(by('tel:+61 2 5550 1234').label, 'Call the kitchen');
    assert.ok(by('https://www.example.org/news'), 'a bare www address'); assert.equal(by('mailto:hello@example.org').soft, true); assert.equal(ls.find((l) => l.href === 'tel:1300555010').soft, true);
    assert.equal(ls.filter((l) => l.label === 'Learn more').length, 2); assert.deepEqual(linksIn('<a href="https://a.example/x?y=1&amp;z=2">Go <b>now</b></a>'), [{ href: 'https://a.example/x?y=1&z=2', label: 'Go now' }]); });
  test('a PDF\'s own links, where its file names them', () => {
    const pdf = Buffer.from('%PDF-1.4\n1 0 obj << /Type /Annot /A << /S /URI /URI (https://docs.example.com/terms\\(2026\\).pdf) >> >>\n2 0 obj << /URI (mailto:legal@example.com) >> /URI (file:///etc/passwd)', 'latin1').toString('base64');
    assert.deepEqual(pdfLinks(pdf).map((l) => l.href), ['https://docs.example.com/terms(2026).pdf', 'mailto:legal@example.com']); assert.deepEqual(pdfLinks('not base64 !!'), []); });
  test('the material: the content files\' text, every link the words and files give; the request is content only when it carries the words', () => {
    assert.equal(MATERIAL.text, TEXT); assert.ok(MATERIAL.links.length >= 9); assert.deepEqual(MATERIAL.cut, []);
    assert.equal(materialOf({ intent: 'Make a page about our hours.', files: [] }).text, '', 'a short request is an instruction');
    const long = `A page for the event.\n${'These are the words of the page, sentence after sentence. '.repeat(12)}`; assert.match(materialOf({ intent: long, files: [] }).text, /^These are the words/);
    assert.equal(materialOf({ intent: 'x', files: [{ label: 'survey.csv', text: 'what people said', role: 'evidence' }] }).text, '', 'evidence is not the page\'s words');
    assert.deepEqual(materialOf({ intent: 'x', files: [{ label: 'long.md', text: 'a', role: 'content', left: 5200 }] }).cut, [{ file: 'long.md', left: 5200 }]); });
  test('kept: the material\'s links as given (another site, a phone, an email, a phone or email written out) and the site\'s own pages', () => {
    const page = `<div><p><a href="https://bookings.example.net/demo?from=site">Book a table</a> <a href="/menu">Our menu</a> <a href="tel:+61255501234">Call</a> <a href="mailto:chef@example.org">Write</a>
      <a href="tel:1300555010">1300 555 010</a> <a href="mailto:hello@example.org">hello@example.org</a> <a href="/about">About</a> <a href="#hours">Hours</a> <a href="https://partner.example.com/b">Learn more</a></p></div>`;
    assert.deepEqual(checkLinks(page, { material: MATERIAL, siteOk, base: SITE }), { ok: true }); });
  test('refused: a link in neither, said with the target the material gives those words; and "#" where the material gives a target', () => {
    const r = checkLinks('<div><a href="https://made-up.example.com/book">Book a table</a><a href="/no-such-page">x</a><a href="tel:0000000">y</a></div>', { material: MATERIAL, siteOk, base: SITE });
    assert.equal(r.invented.length, 3); assert.match(r.error, /3 links that neither the creator's material nor the site has: https:\/\/made-up\.example\.com\/book \("Book a table"\): the material gives it https:\/\/bookings\.example\.net\/demo\?from=site/); assert.match(r.error, /never "#"/);
    const e = checkLinks('<div><a href="#">Book a table</a> <a href="#">Learn more</a> <a href="#">Nothing given</a> <a href="">Find us</a></div>', { material: MATERIAL, siteOk, base: SITE });
    assert.deepEqual(e.emptied.map((x) => x.label), ['Book a table', 'Learn more', 'Find us']); assert.match(e.error, /3 links emptied to "#"/); assert.match(e.error, /"Learn more" goes to https:\/\/partner\.example\.com\/a\.html \(and 1 other target under the same words/);
    assert.deepEqual(checkLinks('<div><a href="#">Nothing given</a><a href="#hours">Hours</a></div>', { material: MATERIAL, siteOk, base: SITE }), { ok: true }, '"#" where the material gives no target stays allowed'); });
});

describe('what the material says and the page must carry', () => {
  test('the material\'s sentences: lines cut into sentences, marks and targets off, table cells apart; no pictures, no bare identifiers, each once', () => {
    const s = sentencesOf(TEXT); assert.ok(s.includes('Visit us')); assert.ok(s.includes('We are open every day.')); assert.ok(s.includes('Call us on 1300 555 010 or write to hello@example.org.')); assert.ok(s.includes('Book a table'));
    assert.ok(s.includes('Button: Find us')); assert.ok(s.includes('Monday') && s.includes('9 to 5')); assert.ok(!s.some((x) => /image|opening-hours|---/.test(x))); assert.equal(s.filter((x) => x === 'Learn more').length, 1); });
  test('on the page word for word, whatever the marks and spaces between the words; a label before the words is the material\'s own note', () => {
    const page = `<div><h1>Visit us</h1><p>We are open every   day. Call us on <a href="tel:1300555010">1300 555 010</a> or write to <strong>hello@example.org</strong>.</p><div class="cards"><div><div>Book a table</div><div>Our menu</div></div></div><p><a href="https://maps.example.com/demo">Find us</a></p><p>Monday</p><p>9&nbsp;to 5</p></div>`;
    const c = materialCoverage(TEXT, page); assert.deepEqual(c.missing, ['Call the kitchen', 'Write to the chef', 'Learn more', 'Day', 'Hours', 'See www.example.org/news for news.']); assert.equal(c.total, 14); assert.equal(c.placed, 8);
    assert.ok(c.share < COVERAGE_ASK); assert.match(coverageAsk(c), /^6 parts of the creator's material are not on the page \(8 of 14 are\): "Call the kitchen"; .*Call make_page once more/);
    assert.deepEqual(materialCoverage('', page), { total: 0, placed: 0, missing: [], share: 1 }); assert.equal(textOf('<p>a<b>b</b> c</p><p>d</p>'), 'ab c d'); });
  const BRIEF = `# Brief: a page about our workshop\n\nPage: /workshop\nOwner: the shop team.\n\n## Who it is for\nPeople with an old bicycle. They think a repair takes weeks.\n\n## The content\n\n### Opening\nMessage: Your bicycle, fixed by Friday.\nAction: Book a repair.\n\n### How it goes\nThe most important part of the page.\n- Day 1: You bring it in.\n- Day 3 to [the shop team to confirm]: You ride it home.\nWhat you do:\n- Bring the lock key.`;
  const SHOP = '<div><h1>Your bicycle, fixed by Friday.</h1><p><a href="/x">Book a repair</a></p></div><div><h2>How it goes</h2><div class="steps"><div><div>Day 1</div><div>You bring it in.</div></div><div><div>Day 3 to [the shop team to confirm]</div><div>You ride it home.</div></div></div><h3>What you do</h3></div>';
  test('a brief\'s line is on the page in the form the page gives it: its two halves apart, a button without its stop, a heading without its colon', () => {
    const { missing } = materialCoverage(BRIEF, SHOP); for (const s of ['Day 1: You bring it in.', 'Day 3 to [the shop team to confirm]: You ride it home.', 'Action: Book a repair.', 'What you do:']) assert.ok(!missing.includes(s), s);
    assert.ok(missing.includes('Bring the lock key.')); assert.ok(materialCoverage('Day 2: We call you.', SHOP).missing.length, 'one half alone is not enough'); });
  test('what a brief says to who makes the page is no missing word: named in notes, a heading for all under it, and shown apart', () => {
    const notes = notesOf(JSON.stringify(['Brief: a page about our workshop', 'Page: /workshop', 'Owner: the shop team.', 'Who it is for', 'The content', 'Opening', 'The most important part of the page.']));
    const c = materialCoverage(BRIEF, SHOP, notes); assert.deepEqual(c.missing, ['Bring the lock key.'], 'a word for the reader that is not there is still said, though its heading was named'); assert.ok(c.notes.includes('They think a repair takes weeks.'));
    const lines = resultLines(resultsOf({ html: SHOP, material: { text: BRIEF, links: [], cut: [] }, base: SITE, notes })); assert.deepEqual(lines.find((l) => l.kind === 'parts').items, ['Bring the lock key.']);
    assert.match(lines.find((l) => l.kind === 'notes').title, /^\d+ lines of your files read as notes to Stardust, not words for the page$/); assert.match(coverageAsk(c), /name it in notes/);
    assert.deepEqual(notesOf('nonsense'), ['nonsense']); assert.deepEqual(notesOf(undefined), []); assert.equal(materialCoverage(BRIEF, SHOP, ['something the brief does not say']).notes, undefined); });
  test('what was left out, as lists: the links not kept, the parts not placed, the placeholders, the images not used, the files cut', () => {
    const page = '<div><h1>Visit us</h1><p>We are open every day.</p><p><a href="https://bookings.example.net/demo?from=site">Book a table</a> Our menu [Opening date] [Phone number]</p><img src="attachment:1" alt=""></div>';
    const m = materialOf({ intent: 'x', files: [{ label: 'visit.md', text: TEXT, role: 'content', left: 3303 }] });
    const r = resultsOf({ html: page, material: m, images: [{ n: 1, label: 'room.jpg' }, { n: 2, label: 'chef.jpg' }], used: [1], base: SITE });
    assert.deepEqual([r.links.given, r.links.kept], [8, 1]); assert.ok(r.links.plain.some((l) => l.label === 'Our menu' && l.href === '/menu')); assert.ok(!r.links.plain.some((l) => /hello@|1300/.test(l.href)), 'an email or phone written out is not a link the creator gave');
    assert.deepEqual(r.placeholders, ['[Opening date]', '[Phone number]']); assert.deepEqual(r.images, { given: 2, unused: ['chef.jpg'] }); assert.equal(r.parts.total, 14); assert.deepEqual(r.cut, [{ file: 'visit.md', left: 3303 }]);
    const lines = resultLines(r); assert.deepEqual(lines.map((l) => l.kind), ['cut', 'parts', 'links', 'placeholders', 'images']);
    assert.equal(lines[0].title, '1 file is longer than Stardust reads: the end was not read'); assert.deepEqual(lines[0].items, ['visit.md: its last 3,303 characters']);
    assert.match(lines[1].title, /^Not on the page: \d+ parts of what you gave \(\d+ of 14 are on it\)$/); assert.match(lines[2].title, /^7 links you gave are not a link on the page \(1 of 8 are\)$/); assert.ok(lines[2].items.includes('Our menu: /menu'));
    assert.equal(lines[3].title, '2 placeholders to fill in'); assert.equal(lines[4].title, '1 image you attached is not on the page');
    assert.deepEqual(resultsOf({ html: page, material: m, images: [{ n: 1, label: 'room.jpg' }, { n: 3, label: 'full-page.png', parts: 7 }], used: [1], base: SITE }).images.unused, [], 'a picture read in parts is content to read, not an image left out');
    assert.deepEqual(resultLines(resultsOf({ html: '<div><p>Hello.</p></div>' })), [], 'nothing left out, nothing to say'); });
});

const thread = () => ({ id: 't_n', kind: 'designer', selector: 'main', label: 'New page', createdAt: 'x', newPage: { path: '/visit' }, entries: [{ id: 'e_n1', author: 'designer', text: 'a page', at: 'x' }] });
const DOC = { kind: 'newpage', threadId: 't_n', pageId: PID, url: URL_ATTEND, space: '', path: '/visit', blocks: ['cards'], made: [], images: [], packKey: null, material: MATERIAL };
const FULL = `<div><h1>Visit us</h1><p>We are open every day. Call us on 1300 555 010 or write to hello@example.org.</p><ul><li><a href="https://bookings.example.net/demo?from=site">Book a table</a></li><li>Our menu</li>
  <li><a href="tel:+61255501234">Call the kitchen</a></li><li><a href="mailto:chef@example.org">Write to the chef</a></li><li><a href="https://partner.example.com/a.html">Learn more</a></li></ul><p><a href="https://maps.example.com/demo">Find us</a></p><p>Monday: 9 to 5</p></div>`;
describe('the host: make_page checked against what the creator gave', () => {
  test('a link the material does not give is refused; its own links are kept, though the site has none of them', async () => {
    const ctx = makeCtx({ seed: { [THREADS_KEY]: [thread()] } }); const host = engineHost(ctx.store);
    const no = await quiet(() => host.made(DOC, 'newpage', { title: 'Visit', html: '<div><h1>Visit us</h1><p><a href="https://made-up.example.com/">Book a table</a></p></div>' }, 'c1'));
    assert.match(no.text, /A link that neither the creator's material nor the site has: https:\/\/made-up\.example\.com\/.*Nothing was written\./); assert.equal((await stored(ctx))[0].entries.length, 1);
    const no2 = await quiet(() => host.made(DOC, 'newpage', { title: 'Visit', html: '<div><h1>Visit us</h1><p><a href="#">Book a table</a></p></div>' }, 'c2')); assert.match(no2.text, /emptied to "#".*"Book a table" goes to https:\/\/bookings\.example\.net/);
    const yes = await quiet(() => host.made({ ...DOC, material: { ...MATERIAL, text: '' } }, 'newpage', { title: 'Visit', html: FULL }, 'c3')); assert.match(yes.text, /^The page for \/visit is ready/); });
  test('parts of the material not on the page: the page is written and they are sent back once; the second page takes its place and what is still missing is kept as lists', async () => {
    const ctx = makeCtx({ seed: { [THREADS_KEY]: [thread()] } }); const host = engineHost(ctx.store);
    const first = await quiet(() => host.made(DOC, 'newpage', { title: 'Visit', html: '<div><h1>Visit us</h1><p>We are open every day.</p></div>', note: 'The page.' }, 'c1'));
    assert.match(first.text, /^The page for \/visit is ready: 1 section.* But \d+ parts of the creator's material are not on the page \(2 of 14 are\): "Call us on 1300 555 010/); assert.match(first.text, /Call make_page once more/);
    let t = (await stored(ctx))[0]; assert.equal(t.newPage.coverageAsked, true); assert.equal(t.entries.at(-1).newPage.checks.parts.missing.length, 12);
    const second = await quiet(() => host.made(DOC, 'newpage', { title: 'Visit', html: FULL.replace('<p>Monday: 9 to 5</p>', ''), note: 'The page.' }, 'c2'));
    assert.match(second.text, /^The page for \/visit is ready/); assert.doesNotMatch(second.text, /Call make_page once more/); assert.match(second.text, /parts of the creator's material are still not on it: the creator is shown which/);
    t = (await stored(ctx))[0]; const pages = t.entries.filter((e) => e.newPage); assert.equal(pages[0].newPage.replacedBy, pages[1].id); const ck = pages[1].newPage.checks;
    assert.deepEqual(ck.parts.missing, ['Day', 'Hours', 'Monday', '9 to 5', 'See www.example.org/news for news.'], '"Button: Find us" is on the page as "Find us"'); assert.deepEqual(ck.lines.map((l) => l.kind), ['parts', 'links']);
    assert.ok(ck.links.plain.some((l) => l.label === 'Our menu')); assert.equal(ck.links.kept, 5); });
  test('nothing missing: no second round, no lists', async () => {
    const ctx = makeCtx({ seed: { [THREADS_KEY]: [thread()] } }); const host = engineHost(ctx.store); const m = materialOf({ intent: 'x', files: [{ label: 'a.md', text: '# Hello\n\nWe are here. [Our menu](/menu)', role: 'content' }] });
    const r = await quiet(() => host.made({ ...DOC, material: m }, 'newpage', { title: 'Hello', html: '<div><h1>Hello</h1><p>We are here. <a href="/menu">Our menu</a></p></div>' }, 'c1'));
    assert.equal(r.text, 'The page for /visit is ready: 1 section, blocks: none.'); const t = (await stored(ctx))[0]; assert.equal(t.newPage.coverageAsked, undefined); assert.deepEqual(t.entries.at(-1).newPage.checks.lines, []); });
});

describe('a new page\'s files reach the run whole', () => {
  test('a text file is kept up to its limit and said to be cut beyond it; a new page\'s run gets the whole of what is kept, another output its first part', async () => {
    const ctx = makeCtx(); const long = `${'word '.repeat(7000)}THE END`; assert.ok(long.length > 30000 && long.length < FILE_TEXT);
    const a = await boardSave(ctx, 'sp', { attach: true, label: 'long.md', text: long }); const b = await boardSave(ctx, 'sp', { attach: true, label: 'huge.md', text: 'x'.repeat(FILE_TEXT + 250) });
    const whole = await boardPack(ctx, 'sp', [a.id, b.id], 20, null, { textMax: FILE_TEXT }); assert.match(whole.content[0].text, /THE END/); assert.equal(whole.refs[1].left, 250); assert.match(whole.content[1].text, /the file is longer: its first 120000 characters/);
    const part = await boardPack(ctx, 'sp', [a.id], 3); assert.doesNotMatch(part.content[0].text, /THE END/); assert.match(part.content[0].text, /the file is longer: its first 30000 characters/); });
  test('a picture too tall to read whole: its parts are kept and given to the run in order, each named, after the whole of it small', async () => {
    const ctx = makeCtx(); const P = (c) => Buffer.from(`part ${c}`).toString('base64');
    const a = await boardSave(ctx, 'sp', { attach: true, label: 'page.png', image: P('whole'), parts: [P(1), P(2), P(3)], url: 'https://x.example/api/img/abc.png' }); const one = await boardSave(ctx, 'sp', { attach: true, label: 'photo.jpg', image: P('photo'), parts: [P('only')] });
    const { content, refs } = await boardPack(ctx, 'sp', [a.id, one.id], 20); assert.equal(refs[0].parts.length, 3); assert.equal(refs[1].parts, undefined, 'one part is no cut');
    const shape = content.map((b) => (b.type === 'image' ? `img:${Buffer.from(b.source.data, 'base64')}` : b.text.split('\n')[0].slice(0, 46)));
    assert.deepEqual(shape, ['Attachment 1, "page.png", is a picture too tal', 'img:part whole', 'Part 1 of 3 (the top):', 'img:part 1', 'Part 2 of 3:', 'img:part 2', 'Part 3 of 3 (the bottom):', 'img:part 3', 'Attachment 1 (the picture and its parts above)', 'img:part photo', 'Attachment 2 (the picture above): "photo.jpg",']);
    assert.match(content[0].text, /its 3 parts from top to bottom, each overlapping the one before a little/);
    assert.equal((await boardSave(ctx, 'sp', { attach: true, label: 'x.png', image: P('w'), parts: Array.from({ length: 20 }, (_, i) => P(i)) }).then((r) => boardPack(ctx, 'sp', [r.id], 20))).refs[0].parts.length, 12, 'twelve parts at most'); });
  test('an SVG is kept by the image store as a drawing only (what could run taken out) and served as SVG; text that is no picture is refused', async () => {
    const ctx = makeCtx(); const enc = (t) => Buffer.from(t).toString('base64'); const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10" onload="x()"><script>x()</script><circle r="4"/></svg>';
    const r = await post(ctx, 'image', { hash: 'a'.repeat(40), data: enc(svg) }); assert.equal(r.status, 200); assert.match(r.body.url, /\/api\/img\/a{40}\.svg$/);
    const got = await handle({ method: 'GET', route: `img/${'a'.repeat(40)}.svg`, body: {}, query: {} }, ctx); assert.equal(got.raw.type, 'image/svg+xml'); assert.equal(Buffer.from(got.raw.data, 'base64').toString(), '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><circle r="4"/></svg>');
    assert.equal((await quiet(() => post(ctx, 'image', { hash: 'b'.repeat(40), data: enc('just some words, no picture at all') }))).status, 400); });
  test('the route gives the run what the creator gave: the material for the checks, the whole text for the agent', async () => {
    const ctx = makeCtx({ seed: { [THREADS_KEY]: [] } }); const host = engineHost(ctx.store); const calls = [];
    const engine = { async start(o) { calls.push(o); host.started(o.doc, { conv: 6, sub: 3 }); return { convId: 6, subId: 3 }; }, tools: async () => [], wait: async () => ({ status: 'done', answer: 1 }), answer: async () => 'A page.', progress: (k, s) => host.progress(k, s) };
    host.attach(engine); ctx.engine = engine; ctx.waitUntil = () => {}; const long = `${TEXT}\n\n${'More words here. '.repeat(2200)}\n\nThe very last line.`;
    const f = (await post(ctx, 'board/save', { ref: { attach: true, label: 'visit.md', text: long } })).body.entry;
    await quiet(async () => { const r = await post(ctx, 'page/new', { intent: 'A page with the content attached.', path: '/visit', refs: [f.id] }); for await (const x of r.stream) void x; });
    const d = calls[0].doc; assert.match(d.material.text, /The very last line\.$/); assert.ok(d.material.links.some((l) => l.href === 'https://bookings.example.net/demo?from=site'));
    assert.ok(calls[0].input.some((b) => b.type === 'text' && /The very last line\./.test(b.text)), 'the agent reads the file to its end'); });
});
