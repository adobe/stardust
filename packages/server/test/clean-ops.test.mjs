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
// cleanOps (handlers.mjs): what a client may post as a change's ops (edit/keep, proposal/tune).
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { cleanOps } from '../src/handlers.mjs';

const kept = (ops, held) => { const r = cleanOps(ops, held); assert.equal(r.error, undefined, `refused: ${r.error}`); return r.ops; };
const refused = (ops, held, re) => { const r = cleanOps(ops, held); assert.ok(r.error, `kept: ${String(JSON.stringify(r.ops)).slice(0, 200)}`); assert.equal(r.ops, undefined); if (re) assert.match(r.error, re); return r.error; };
const content = (html, target = '.ev-hero h1') => ({ op: 'content', target, html });

describe('cleanOps: ops written by hand are kept', () => {
  test('a style op', () => { assert.deepEqual(kept([{ op: 'style', css: '.ev-hero h1 { font-size: 72px; }' }]), [{ op: 'style', css: '.ev-hero h1 { font-size: 72px; }' }]); });
  test('a content op (words in place, inline markup)', () => { assert.deepEqual(kept([content('Join us <em>in person</em><br>in LA')]), [content('Join us <em>in person</em><br>in LA')]); });
  test('an attr op on an image, with set and remove', () => {
    const op = { op: 'attr', target: '.ev-hero picture img', set: { src: 'https://example.com/a.jpg', alt: 'Stage', width: '1200' }, remove: ['srcset', 'sizes'] };
    assert.deepEqual(kept([op]), [op]); });
  test('an attr op without remove has no remove key', () => { assert.deepEqual(kept([{ op: 'attr', target: 'img', set: { src: './media_1.jpg' }, remove: [] }]), [{ op: 'attr', target: 'img', set: { src: './media_1.jpg' } }]); });
  test('unknown keys of a hand op are dropped, the known ones kept', () => {
    assert.deepEqual(kept([{ op: 'style', css: 'a{}', js: 'alert(1)', extra: 1 }, { op: 'content', target: 'h1', html: 'x', text: 'y', position: 'beforeend' }]), [{ op: 'style', css: 'a{}' }, { op: 'content', target: 'h1', html: 'x' }]); });
  test('several ops keep their order', () => { const ops = [{ op: 'style', css: 'a{}' }, content('one'), { op: 'attr', target: 'img', set: { alt: 'x' } }, { op: 'style', css: 'b{}' }]; assert.deepEqual(kept(ops).map((o) => o.op), ['style', 'content', 'attr', 'style']); });
  test('not an array is an empty change, not an error', () => { for (const v of [undefined, null, 'x', { op: 'style' }, 3]) assert.deepEqual(cleanOps(v), { ops: [] }); });
  test('an empty list', () => { assert.deepEqual(cleanOps([]), { ops: [] }); });
});

describe('cleanOps: ops the server already holds pass as they are', () => {
  const insert = { op: 'insert', parent: '.ev-hero', position: 'beforeend', html: '<div onclick="x()"><script>1</script></div>' };
  const script = { op: 'script', js: '(() => { document.title = 1; })()' };
  const move = { op: 'move', target: '.a', parent: '.b', position: 'afterbegin' };
  test('a held insert, script and move come back unchanged (same object)', () => { const out = kept([insert, script, move], [insert, script, move]); assert.deepEqual(out, [insert, script, move]); assert.equal(out[1], script); });
  test('a held op next to a new hand op', () => { assert.deepEqual(kept([script, { op: 'style', css: 'a{}' }], [script]), [script, { op: 'style', css: 'a{}' }]); });
  test('a held op changed by one character is a new op', () => { refused([{ ...script, js: `${script.js};` }], [script], /script cannot be kept/); });
  test('a held op with one more key is a new op', () => { refused([{ ...insert, extra: 1 }], [insert], /insert cannot be kept/); });
  test('held is matched as written: another key order is a new op', () => { refused([{ js: script.js, op: 'script' }], [script]); });
  test('held that is not a list holds nothing', () => { refused([script], 'nope'); refused([script], null); });
  test('a held op counts towards the size of the change', () => { const big = { op: 'script', js: 'x'.repeat(300000) }; refused([big, { op: 'style', css: 'y'.repeat(110000) }], [big], /too large/); });
});

describe('cleanOps: refused', () => {
  test('a new script, insert, move, wrap or click', () => {
    for (const o of [{ op: 'script', js: 'alert(1)' }, { op: 'insert', parent: 'main', position: 'beforeend', html: '<p>x</p>' }, { op: 'move', target: '.a', parent: '.b', position: 'beforeend' }, { op: 'wrap', target: '.a', html: '<div></div>' }, { op: 'click', target: '.tab' }]) refused([o], [], new RegExp(`a ${o.op} cannot be kept`)); });
  test('an op of no kind, or not an object', () => { refused([{}]); refused([{ op: 'STYLE', css: 'a{}' }]); refused([null], [], /not an op/); refused(['style'], [], /not an op/); refused([42], [], /not an op/); });
  test('one bad op refuses the whole change', () => { refused([{ op: 'style', css: 'a{}' }, { op: 'script', js: '1' }, content('fine')]); });
  describe('content', () => {
    for (const [name, html] of Object.entries({ 'a <script>': 'Hi <script>alert(1)</script>', 'a < script with a space': '< script src=x>', 'an upper-case <SCRIPT': '<SCRIPT>1</SCRIPT>', 'an iframe': '<iframe src="https://example.com"></iframe>', 'an object': '<object data="x"></object>', 'an embed': '<embed src=x>', 'a link': '<link rel=stylesheet href=x>', 'a meta': '<meta http-equiv=refresh content=0>', 'a base': '<base href="//evil.example/">', 'a form': '<form action="//evil.example/"><input name=q></form>',
      'an on…= handler': '<img src=x onerror=alert(1)>', 'an on…= handler with spaces': '<b onmouseover = "x()">hi</b>', 'an on…= handler after a line break': '<b\nonclick="x()">hi</b>', 'an upper-case handler': '<b ONCLICK="x()">hi</b>', 'a javascript: link': '<a href="javascript:alert(1)">x</a>', 'a JavaScript: link': '<a href="JavaScript:alert(1)">x</a>' })) test(name, () => { refused([content(html)], [], /words of the change/); });
    test('html that is not a string, or missing', () => { refused([{ op: 'content', target: 'h1' }]); refused([{ op: 'content', target: 'h1', html: 5 }]); refused([{ op: 'content', target: 'h1', text: 'plain' }]); });
    test('html of 20 000 characters is kept, one more is not', () => { kept([content('x'.repeat(20000))]); refused([content('x'.repeat(20001))]); });
  });
  describe('selectors (content and attr targets)', () => {
    for (const bad of ['h1 { color: red }', 'h1}', 'h1; x', 'h1<script>', '', 'x'.repeat(601)]) test(`"${bad.slice(0, 24)}${bad.length > 24 ? '…' : ''}" (${bad.length} chars)`, () => { refused([content('x', bad)], [], /words/); refused([{ op: 'attr', target: bad, set: { alt: 'x' } }], [], /image/); });
    test('a selector that is not a string', () => { refused([content('x', null)]); refused([content('x', ['h1'])]); refused([{ op: 'attr', target: 7, set: {} }]); });
    test('a selector of 600 characters is kept', () => { kept([content('x', 'a'.repeat(600))]); });
    test('attribute and pseudo selectors are kept', () => { kept([content('x', '[data-slp="c1-n4"] > h2:first-of-type'), { op: 'attr', target: 'main .ev-hero:nth-of-type(2) img[alt="a b"]', set: { alt: 'x' } }]); });
  });
  describe('attr', () => {
    test('href, and any attribute off the image list', () => { for (const k of ['href', 'onerror', 'style', 'class', 'id', 'srcdoc', 'action', 'formaction', 'data-x', 'SRC']) refused([{ op: 'attr', target: 'a', set: { [k]: 'x' } }], [], /image of the change/); });
    test('a javascript: value, however written at its start', () => { for (const v of ['javascript:alert(1)', '  javascript:alert(1)', 'JAVASCRIPT:alert(1)', '\n\tjavascript:alert(1)', 'data:text/html,<script>1</script>', ' DATA:TEXT/HTML;base64,PHA+']) refused([{ op: 'attr', target: 'img', set: { src: v } }], [], /image of the change/); });
    test('a value that is not a string, or over 2 000 characters', () => { refused([{ op: 'attr', target: 'img', set: { width: 1200 } }]); refused([{ op: 'attr', target: 'img', set: { alt: null } }]); refused([{ op: 'attr', target: 'img', set: { src: `https://x/${'a'.repeat(2000)}` } }]); kept([{ op: 'attr', target: 'img', set: { src: `/${'a'.repeat(1999)}` } }]); refused([{ op: 'attr', target: 'img', set: { src: 'a'.repeat(2000) } }]); });
    test('removing an attribute off the list', () => { refused([{ op: 'attr', target: 'img', set: {}, remove: ['href'] }]); refused([{ op: 'attr', target: 'img', set: {}, remove: ['src', 5] }]); });
    test('one bad attribute among good ones', () => { refused([{ op: 'attr', target: 'img', set: { src: 'a.jpg', alt: 'x', href: '/x' } }]); });
    test('a data: image is refused: a dropped image is uploaded and set by its address', () => { refused([{ op: 'attr', target: 'img', set: { src: 'data:image/png;base64,iVBORw0KGgo=' } }]); });
  });
  describe('style', () => {
    for (const [name, css] of Object.entries({ '@import': '@import url("https://evil.example/x.css"); a{}', '@IMPORT': '@IMPORT "x.css";', '</style': 'a{} </style><script>alert(1)</script>', '</STYLE': 'a{} </STYLE >', 'expression(': 'a { width: expression(alert(1)) }', 'expression (': 'a { width: expression (alert(1)) }', 'javascript:': 'a { background: url(javascript:alert(1)) }' })) test(name, () => { refused([{ op: 'style', css }], [], /style of the change/); });
    test('css that is not a string', () => { refused([{ op: 'style' }]); refused([{ op: 'style', css: ['a{}'] }]); });
    test('css of 120 000 characters is kept, one more is not', () => { kept([{ op: 'style', css: 'a'.repeat(120000) }]); refused([{ op: 'style', css: 'a'.repeat(120001) }]); });
  });
  describe('size', () => {
    const one = { op: 'style', css: 'a{}' };
    test('200 ops are kept, 201 are not', () => { assert.equal(kept(Array(200).fill(one)).length, 200); refused(Array(201).fill(one), [], /too many parts/); });
    test('the cap is the third argument', () => { assert.match(cleanOps([one, one, one], [], 2).error, /too many/); assert.equal(cleanOps([one, one], [], 2).ops.length, 2); });
    test('a change over 400 000 characters in all', () => { const op = { op: 'style', css: 'a'.repeat(110000) }; assert.equal(kept([op, op, op]).length, 3); refused([op, op, op, op], [], /too large/); });
  });
});

// Found while writing these tests (2026-11-10), reported, not fixed: inputs the filter keeps today although they run or load something.
// Each is a todo: it fails without failing the run, and passes once cleanOps refuses the input.
describe('cleanOps: the gaps the first pattern left (closed 2026-11-10 by allow-lists)', () => {
  const gap = (name, op) => test(name, () => { assert.ok(cleanOps([op]).error, 'kept'); });
  gap('an on…= handler after a slash instead of a space', content('<img/src=x/onerror=alert(1)>'));
  gap('a handler straight after a quoted attribute', content('<img src="x"onerror=alert(1)>'));
  gap('javascript: written with a character reference', content('<a href="jav&#x61;script:alert(1)">x</a>'));
  gap('javascript: with a tab inside', content('<a href="java\tscript:alert(1)">x</a>'));
  gap('a data:text/html link', content('<a href="data:text/html,<b>x</b>">x</a>'));
  gap('a <style> with @import inside the words', content('<style>@import url(//evil.example/x.css);</style>'));
  gap('@import written with a CSS escape', { op: 'style', css: '@\\69mport url(//evil.example/x.css);' });
  gap('src set on an iframe (the target is any selector)', { op: 'attr', target: 'iframe', set: { src: 'https://evil.example/' } });
  gap('javascript: after a control character', { op: 'attr', target: 'iframe', set: { src: '\u0001javascript:alert(1)' } });
});

describe('cleanOps: words as a designer edits them are kept', () => {
  const keep = (name, html) => test(name, () => { assert.equal(cleanOps([content(html)]).error, undefined, html); });
  keep('plain words', 'Two hundred sessions. One you.');
  keep('emphasis, a line break, a link to a path and to a site', 'Learn <em>more</em><br>at <a href="/attend" class="link" data-x="1">MAX</a> or <a href="https://www.example.com/max.html" target="_blank" rel="noopener">online</a>');
  keep('a span with a class and an inline colour', '<span class="hl" style="color: #f06">New</span> this year');
  keep('an ampersand and a quote', 'R&amp;D says "hello"');
  test('a tag outside inline text, an unquoted attribute, a stray bracket are refused', () => { for (const h of ['<div>x</div>', '<img src="/a.png">', '<a href=/x>y</a>', 'a < b', '<span onclick="x()">y</span>', '<a href="//evil.example">x</a>', '<span style="background:url(//e)">x</span>']) assert.ok(cleanOps([content(h)]).error, h); });
});
