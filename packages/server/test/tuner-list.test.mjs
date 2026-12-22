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
// tunerList (llm.mjs): a tuner list as kept, whether the model wrote it or the overlay posted it back with values.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { tunerList, TN_CHOICES, TN_SHADOWS } from '../src/llm.mjs';

const tn = (property, more = {}) => ({ label: 'L', selector: '.ev-hero h1', property, ...more });
const one = (x) => { const out = tunerList([x]); assert.equal(out.length, 1, `dropped: ${JSON.stringify(x)}`); return out[0]; };

describe('tunerList: shape', () => {
  test('not a list is an empty list', () => { for (const v of [undefined, null, {}, 'x', 3]) assert.deepEqual(tunerList(v), []); });
  test('entries that are not objects are skipped, silently', () => { const dropped = []; assert.deepEqual(tunerList([null, 'font-size', 4, undefined], 6, dropped), []); assert.deepEqual(dropped, []); });
  test('a numeric tuner, whole', () => {
    assert.deepEqual(one({ label: 'Title size', selector: ' .ev-hero h1 ', property: ' Font-Size ', unit: 'px', min: 20, max: 120, step: 2, why: 'the request was about the title', value: 64, from: 48, extra: 'x' }),
      { label: 'Title size', selector: '.ev-hero h1', property: 'font-size', unit: 'px', min: 20, max: 120, step: 2, why: 'the request was about the title', value: 64, from: 48 }); });
  test('label, why are cut (40, 160); a missing label is the property in words', () => { const t = one(tn('padding-top', { label: 'x'.repeat(50), why: 'y'.repeat(200) })); assert.equal(t.label.length, 40); assert.equal(t.why.length, 160); assert.equal(one({ selector: 'h1', property: 'padding-top' }).label, 'padding top'); });
  test('value and from: a number or null', () => { const t = one(tn('font-size', { value: '64', from: NaN })); assert.equal(t.value, null); assert.equal(t.from, null); assert.equal(one(tn('font-size')).value, null); assert.equal(one(tn('opacity', { value: 0, from: 0 })).value, 0); });
  test('off is kept only when set', () => { assert.equal(one(tn('font-size', { off: true })).off, true); assert.ok(!('off' in one(tn('font-size', { off: false })))); });
});

describe('tunerList: property whitelist', () => {
  const yes = ['font-size', 'line-height', 'letter-spacing', 'word-spacing', 'gap', 'row-gap', 'column-gap', 'padding-top', 'padding-left', 'margin-bottom', 'margin-right', 'width', 'max-width', 'min-width', 'height', 'min-height', 'max-height', 'border-radius', 'border-top-left-radius', 'border-width', 'border-left-width', 'opacity', 'font-weight', 'top', 'left', 'right', 'bottom', 'flex-grow', 'flex-basis', 'z-index', 'text-indent', 'outline-width', 'outline-offset', 'column-count', 'order',
    'scale', 'translate-x', 'translate-y', 'object-position-x', 'object-position-y', 'transition-duration', 'transition-delay', 'animation-duration', 'animation-delay', 'color', 'background-color', 'border-color', 'border-top-color', 'outline-color', 'text-decoration-color', 'fill', 'stroke'];
  const no = ['padding', 'margin', 'transform', 'translate', 'box-shadow', 'font-family', 'display', 'position', 'background', 'background-image', 'transition-timing-function', 'transition', 'animation', 'content', 'border', 'filter', 'font-size; color', 'x-font-size', 'font-sizes', '--my-var', ''];
  for (const p of yes) test(`${p} is kept`, () => { assert.equal(one(tn(p)).property, p); });
  for (const p of no) test(`"${p}" is dropped, and named`, () => { const dropped = []; assert.deepEqual(tunerList([tn(p, { label: 'Shadow' })], 6, dropped), []); assert.deepEqual(dropped, ['Shadow']); });
  test('a dropped tuner without a label is named by its property, then "?"', () => { const dropped = []; tunerList([{ selector: 'h1', property: 'transform' }, { selector: 'h1' }], 6, dropped); assert.deepEqual(dropped, ['transform', '?']); });
  test('a dropped name is cut at 40 characters', () => { const dropped = []; tunerList([tn('transform', { label: 'x'.repeat(90) })], 6, dropped); assert.equal(dropped[0].length, 40); });
  test('no dropped list given: still fine', () => { assert.deepEqual(tunerList([tn('transform')]), []); });
});

describe('tunerList: units', () => {
  test('a length takes px, %, rem or em as given, else px', () => { for (const u of ['px', '%', 'rem', 'em']) assert.equal(one(tn('font-size', { unit: u })).unit, u); for (const u of ['vw', 'pt', '', undefined, 5, 'PX']) assert.equal(one(tn('font-size', { unit: u })).unit, 'px'); });
  test('unitless properties ignore the unit', () => { for (const p of ['scale', 'line-height', 'opacity', 'font-weight', 'flex-grow', 'z-index', 'column-count', 'order']) assert.equal(one(tn(p, { unit: 'px' })).unit, ''); });
  test('durations and delays: s, or ms when asked', () => { assert.equal(one(tn('transition-duration')).unit, 's'); assert.equal(one(tn('transition-duration', { unit: 'px' })).unit, 's'); assert.equal(one(tn('animation-delay', { unit: 'ms' })).unit, 'ms'); });
  test('object-position is %, translate is px, whatever was asked', () => { assert.equal(one(tn('object-position-x', { unit: 'px' })).unit, '%'); assert.equal(one(tn('translate-y', { unit: '%' })).unit, 'px'); });
});

describe('tunerList: ranges', () => {
  const range = (p, more) => { const t = one(tn(p, more)); return [t.min, t.max, t.step]; };
  test('defaults per property', () => {
    for (const [p, r] of Object.entries({ scale: [0.5, 4, 0.01], 'translate-x': [-800, 800, 1], 'object-position-y': [-100, 200, 1], 'font-size': [10, 160, 1], 'line-height': [0.8, 2.4, 0.05], 'letter-spacing': [-4, 12, 0.1], opacity: [0, 1, 0.05], 'font-weight': [100, 900, 100], 'border-radius': [0, 160, 1], width: [40, 1600, 1], 'max-width': [40, 1600, 1], height: [10, 1600, 1] })) assert.deepEqual(range(p), r, p); });
  test('defaults by family: unitless 0–10, offsets and margins ±240, other lengths 0–240', () => {
    assert.deepEqual(range('z-index'), [0, 10, 0.1]); assert.deepEqual(range('flex-grow'), [0, 10, 0.1]);
    for (const p of ['margin-top', 'top', 'left', 'right', 'bottom', 'text-indent']) assert.deepEqual(range(p), [-240, 240, 1], p);
    for (const p of ['gap', 'row-gap', 'border-width', 'min-width', 'flex-basis', 'word-spacing', 'outline-width']) assert.deepEqual(range(p), [0, 240, 1], p); });
  // found while writing these tests (2026-11-10), reported, not fixed: the ±240 family is matched by /top|left|right|bottom/ anywhere in the name,
  // so a side's padding, border width or corner radius defaults to −240…240 although none of them can be negative
  test('a side\'s padding, border width and corner radius default to 0–240, not ±240', () => {
    for (const p of ['padding-top', 'padding-left', 'border-top-width', 'border-top-left-radius']) assert.deepEqual(range(p), [0, 240, 1], p); });
  test('time: 0–5 s by 0.05, 0–5000 ms by 50', () => { assert.deepEqual(range('transition-duration'), [0, 5, 0.05]); assert.deepEqual(range('transition-delay', { unit: 'ms' }), [0, 5000, 50]); });
  test('a given range is kept', () => { assert.deepEqual(range('font-size', { min: 24, max: 96, step: 4 }), [24, 96, 4]); assert.deepEqual(range('margin-top', { min: -40, max: 0 }), [-40, 0, 1]); });
  test('max <= min: both go back to the defaults', () => { assert.deepEqual(range('font-size', { min: 50, max: 50 }), [10, 160, 1]); assert.deepEqual(range('font-size', { min: 90, max: 20, step: 5 }), [10, 160, 5]); assert.deepEqual(range('opacity', { min: 2 }), [0, 1, 0.05]); });
  test('a bound that is not a finite number takes its default', () => { assert.deepEqual(range('font-size', { min: '20', max: Infinity }), [10, 160, 1]); assert.deepEqual(range('font-size', { min: NaN, max: 80 }), [10, 80, 1]); });
  test('step: negative is made positive, zero or not a number is the default', () => { assert.equal(range('font-size', { step: -2 })[2], 2); assert.equal(range('font-size', { step: 0 })[2], 1); assert.equal(range('line-height', { step: 'x' })[2], 0.05); });
});

describe('tunerList: selectors', () => {
  for (const bad of ['h1 { color: red }', 'h1 }', 'h1; h2']) test(`"${bad}" is dropped into dropped`, () => { const dropped = []; assert.deepEqual(tunerList([tn('font-size', { selector: bad, label: 'Size' })], 6, dropped), []); assert.deepEqual(dropped, ['Size']); });
  test('no selector is dropped', () => { const dropped = []; assert.deepEqual(tunerList([{ label: 'Size', property: 'font-size' }, tn('font-size', { selector: '   ' })], 6, dropped), []); assert.equal(dropped.length, 2); });
  test('600 characters are kept, 601 dropped whole (never cut short)', () => { const dropped = []; const out = tunerList([tn('font-size', { selector: 'a'.repeat(600) }), tn('gap', { selector: 'a'.repeat(601), label: 'Gap' })], 6, dropped); assert.equal(out.length, 1); assert.equal(out[0].selector.length, 600); assert.deepEqual(dropped, ['Gap']); });
  test('a text tuner over 600 characters is dropped too', () => { const dropped = []; assert.deepEqual(tunerList([{ kind: 'text', selector: 'a'.repeat(601) }], 6, dropped), []); assert.equal(dropped.length, 1); });
  test('states and pseudo-elements are kept', () => { for (const s of ['.ev-card:hover', '.ev-card:hover::after', 'a:focus-visible', '.ev-two-up-title h2', '[data-slp="c1-n2"] > img']) assert.equal(one(tn('opacity', { selector: s })).selector, s); });
});

describe('tunerList: duplicates and count', () => {
  test('the same property on the same selector: the first stays', () => { const out = tunerList([tn('font-size', { label: 'A', min: 20, max: 30 }), tn('font-size', { label: 'B' }), tn('FONT-SIZE', { label: 'C' })]); assert.deepEqual(out.map((x) => x.label), ['A']); });
  test('the same property on another selector, or another property, stays', () => { assert.equal(tunerList([tn('font-size'), tn('font-size', { selector: 'h2' }), tn('line-height')]).length, 3); });
  test('a duplicate is not counted as dropped', () => { const dropped = []; tunerList([tn('gap'), tn('gap')], 6, dropped); assert.deepEqual(dropped, []); });
  test('the same colour, or the same words, twice', () => { assert.equal(tunerList([tn('color'), tn('color'), { kind: 'text', selector: 'h1' }, { kind: 'text', selector: 'h1' }, { kind: 'image', selector: 'h1' }]).length, 3); });
  const many = ['font-size', 'line-height', 'letter-spacing', 'gap', 'padding-top', 'padding-bottom', 'margin-top', 'margin-bottom', 'width', 'max-width', 'height', 'opacity', 'font-weight', 'border-radius'].map((p) => tn(p));
  test('six by default, the first six', () => { assert.deepEqual(tunerList(many).map((x) => x.property), many.slice(0, 6).map((x) => x.property)); });
  test('the cap is the second argument (24 for a set posted by the overlay)', () => { assert.equal(tunerList(many, 12).length, 12); assert.equal(tunerList(many, 1).length, 1); });
  test('a set of 24 is kept whole; of a set of 25 the 25th is dropped', () => { const sel = (i) => `.ev-hero .p${i}`; const set = (k) => Array.from({ length: k }, (_, i) => tn('font-size', { selector: sel(i) }));
    assert.equal(tunerList(set(24), 24).length, 24); const out = tunerList(set(25), 24); assert.equal(out.length, 24); assert.equal(out[23].selector, sel(23)); assert.ok(!out.some((x) => x.selector === sel(24))); });
  test('dropped ones do not use up the cap', () => { assert.equal(tunerList([tn('transform'), tn('display'), ...many], 6).length, 6); });
  test('the cap counts words, images and colours too', () => { assert.equal(tunerList([{ kind: 'text', selector: 'h1' }, { kind: 'image', selector: 'img' }, tn('color'), tn('gap')], 3).length, 3); assert.equal(tunerList([tn('color'), tn('background-color'), tn('gap')], 2).length, 2); });
});

describe('tunerList: words and images', () => {
  test('a text tuner', () => { assert.deepEqual(one({ kind: 'text', selector: '.ev-hero h1', property: 'anything', value: 'New <em>words</em>', from: 'Old words', why: 'edited on the page', min: 4, max: 9 }),
    { label: 'Words', selector: '.ev-hero h1', property: 'words', kind: 'text', unit: '', min: 0, max: 0, step: 0, why: 'edited on the page', value: 'New <em>words</em>', from: 'Old words' }); });
  test('an image tuner', () => { const t = one({ kind: 'image', selector: '.ev-hero img', label: 'Photo', value: 'https://example.com/a.jpg', from: './media_1.jpg' }); assert.equal(t.property, 'image'); assert.equal(t.kind, 'image'); assert.equal(t.label, 'Photo'); assert.equal(t.value, 'https://example.com/a.jpg'); assert.equal(one({ kind: 'image', selector: 'img' }).label, 'Image'); });
  test('values are strings or null, cut at 6 000 (words) and 400 (image)', () => { assert.equal(one({ kind: 'text', selector: 'h1', value: 'x'.repeat(7000), from: 5 }).value.length, 6000); assert.equal(one({ kind: 'text', selector: 'h1', from: 5 }).from, null); assert.equal(one({ kind: 'image', selector: 'img', value: 'x'.repeat(500), from: 'y'.repeat(500) }).from.length, 400); });
  test('a text tuner with a selector that holds { } ; is dropped', () => { const dropped = []; assert.deepEqual(tunerList([{ kind: 'text', selector: 'h1 { }', label: 'Words' }, { kind: 'image', selector: 'img; x' }], 6, dropped), []); assert.equal(dropped.length, 2); });
  test('another kind is read as a property tuner', () => { assert.equal(tunerList([{ kind: 'video', selector: 'h1' }]).length, 0); assert.equal(one({ kind: 'video', selector: 'h1', property: 'gap' }).kind, undefined); });
});

describe('tunerList: colours', () => {
  test('a colour tuner has kind color, no unit, no range, string values', () => { assert.deepEqual(one(tn('background-color', { label: 'Card colour', unit: 'px', min: 1, max: 9, step: 1, value: '#ff0000', from: 'rgb(0, 0, 0)' })),
    { label: 'Card colour', selector: '.ev-hero h1', property: 'background-color', kind: 'color', unit: '', min: 0, max: 0, step: 0, why: '', value: '#ff0000', from: 'rgb(0, 0, 0)' }); });
  test('a colour value that is not a string, is over 60 characters or could end its declaration is null', () => { const t = one(tn('color', { value: 16711680, from: 'x'.repeat(80) })); assert.equal(t.value, null); assert.equal(t.from, null); assert.equal(one(tn('color', { value: 'red;} body{display:none' })).value, null); assert.equal(one(tn('color', { value: 'rgb(0 0 0 / 50%)' })).value, 'rgb(0 0 0 / 50%)'); });
  test('opacity is a number, not a colour', () => { assert.equal(one(tn('opacity')).kind, undefined); });
});

describe('tunerList: tokens', () => {
  test('a custom property name is kept, on a colour and on a number', () => { assert.equal(one(tn('color', { token: '--brand-red' })).token, '--brand-red'); assert.equal(one(tn('gap', { token: '--space_4' })).token, '--space_4'); });
  for (const bad of ['brand-red', '-brand', '--', '--a b', '--a;color:red', 'var(--a)', `--${'a'.repeat(61)}`, 5, null]) test(`token ${JSON.stringify(bad).slice(0, 30)} is left out`, () => { assert.ok(!('token' in one(tn('color', { token: bad })))); assert.ok(!('token' in one(tn('gap', { token: bad })))); });
  test('60 characters after the dashes is the longest', () => { assert.ok(one(tn('gap', { token: `--${'a'.repeat(60)}` })).token); });
});

// where the hand last moved a tuner (the new interface writes it; today's never sends it)
describe('tunerList: by', () => {
  test('page and card are kept, on a number, a colour, words and an image', () => {
    for (const by of ['page', 'card']) { assert.equal(one(tn('font-size', { by })).by, by); assert.equal(one(tn('color', { by })).by, by); assert.equal(one({ kind: 'text', selector: 'h1', by }).by, by); assert.equal(one({ kind: 'image', selector: 'img', by }).by, by); } });
  for (const bad of [undefined, null, '', 'hand', 'Page', 'CARD', ' page', 'page ', 'model', true, 1, ['page'], { by: 'page' }]) test(`by ${JSON.stringify(bad)} is left out`, () => {
    assert.ok(!('by' in one(tn('font-size', { by: bad })))); assert.ok(!('by' in one(tn('color', { by: bad })))); assert.ok(!('by' in one({ kind: 'text', selector: 'h1', by: bad }))); assert.ok(!('by' in one({ kind: 'image', selector: 'img', by: bad }))); });
  test('a tuner without by is exactly what it was', () => { assert.deepEqual(one({ label: 'Title size', selector: '.ev-hero h1', property: 'font-size', unit: 'px', min: 20, max: 120, step: 2, why: 'w', value: 64, from: 48 }), { label: 'Title size', selector: '.ev-hero h1', property: 'font-size', unit: 'px', min: 20, max: 120, step: 2, why: 'w', value: 64, from: 48 }); });
  test('by sits beside token and off, and is the last key', () => { const t = one(tn('gap', { token: '--space_4', off: true, by: 'card', value: 8, from: 4 })); assert.equal(t.token, '--space_4'); assert.equal(t.off, true); assert.equal(t.by, 'card'); assert.equal(Object.keys(t).pop(), 'by'); });
});

// a keyword as a tuner (the new interface's "More to tune" makes it; today's interface and the model never send the kind)
describe('tunerList: choices', () => {
  const ch = (property, more = {}) => ({ kind: 'choice', label: 'L', selector: '.ev-hero h1', property, ...more });
  // (a choice is read only where the caller says so, { choices: true }: proposal/tune, the set as the page keeps it. Never from a model's answer)
  const kept = (raw, n = 6, dropped = []) => tunerList(raw, n, dropped, null, { choices: true }); const one = (x) => { const out = kept([x]); assert.equal(out.length, 1, `dropped: ${JSON.stringify(x)}`); return out[0]; };
  test('a choice is a tuner\'s shape with no unit and no range, its value one of its property\'s', () => {
    assert.deepEqual(one(ch('text-transform', { label: 'Case', value: 'uppercase', from: 'none', why: 'touched in More to tune', unit: 'px', min: 1, max: 9, step: 2 })),
      { label: 'Case', selector: '.ev-hero h1', property: 'text-transform', kind: 'choice', unit: '', min: 0, max: 0, step: 0, why: 'touched in More to tune', value: 'uppercase', from: 'none' }); });
  test('the closed list: eleven properties, each with the values the Edit panel offered and their other names', () => {
    assert.deepEqual(Object.keys(TN_CHOICES), ['display', 'flex-direction', 'flex-wrap', 'align-items', 'justify-content', 'text-align', 'text-transform', 'text-decoration-line', 'border-style', 'box-shadow', 'font-family']);
    for (const [property, values] of Object.entries(TN_CHOICES)) for (const value of values || []) assert.equal(one(ch(property, { value })).value, value, `${property}: ${value}`);
    assert.deepEqual(TN_CHOICES.display, ['block', 'flex', 'grid', 'inline-flex', 'inline-block', 'inline', 'none'], 'hidden is display none; shown is where it started'); assert.equal(TN_SHADOWS.length, 4, 'None, Small, Medium, Large'); });
  test('a value off the list is dropped and named; a choice not set yet has no value', () => {
    const dropped = []; assert.deepEqual(kept([ch('text-transform', { label: 'Case', value: 'full-width' }), ch('display', { label: 'Display', value: 'none; color: red' }), ch('box-shadow', { label: 'Shadow', value: '0 0 0 9999px red' }), ch('text-align', { label: 'Align', value: 7 })], 6, dropped), []); assert.deepEqual(dropped, ['Case', 'Display', 'Shadow', 'Align']);
    assert.equal(one(ch('display')).value, null); assert.equal(one(ch('display', { value: null })).value, null); });
  test('a property that is no choice is dropped and named, also when it is a number\'s; a selector that holds { } ; too', () => {
    const dropped = []; assert.deepEqual(kept([ch('grid-template-columns', { label: 'Columns', value: '1fr 1fr' }), ch('font-size', { label: 'Size', value: 'large' }), ch('background-image', { value: 'none' }), ch('display', { label: 'Display', selector: 'h1 { }', value: 'none' })], 6, dropped), []); assert.deepEqual(dropped, ['Columns', 'Size', 'L', 'Display']); });
  test('where it started is the page\'s own value: any one plain keyword, a shadow or a family list as a browser writes it; anything else is left out', () => {
    assert.equal(one(ch('display', { value: 'none', from: 'table-cell' })).from, 'table-cell'); assert.equal(one(ch('justify-content', { value: 'center', from: 'space-around' })).from, 'space-around');
    assert.equal(one(ch('box-shadow', { value: 'none', from: 'rgba(0, 0, 0, 0.3) 0px 2px 4px 0px, rgb(255 0 0 / 50%) 0px 0px 0px 1px inset' })).from, 'rgba(0, 0, 0, 0.3) 0px 2px 4px 0px, rgb(255 0 0 / 50%) 0px 0px 0px 1px inset');
    for (const from of ['none; color: red', '<b>', 'x'.repeat(40), 5, { a: 1 }, '"quoted"']) assert.equal(one(ch('display', { value: 'none', from })).from, null, JSON.stringify(from));
    assert.equal(one(ch('box-shadow', { value: 'none', from: 'url(x) 0 0 red; }' })).from, null); });
  test('a font is a list of family names, quoted or plain; nothing that could end its declaration', () => {
    for (const value of ['"Helvetica Neue", Arial, sans-serif', 'Georgia', "'Acme Sans', system-ui", 'acme-regular, acme-fallback']) assert.equal(one(ch('font-family', { value })).value, value);
    const dropped = []; for (const value of ['Arial; color: red', 'url(x)', '"Arial', 'Arial, , serif', `${'a'.repeat(201)}`, 'var(--font)', '<b>']) assert.deepEqual(kept([ch('font-family', { label: 'Font', value })], 6, dropped), [], value); assert.equal(dropped.length, 7);
    assert.equal(one(ch('font-family', { value: 'Georgia', from: '"Acme Sans", sans-serif' })).from, '"Acme Sans", sans-serif'); });
  test('off and by are kept as on any tuner; one a selector and property; a choice counts toward the cap', () => {
    const t = one(ch('display', { value: 'none', from: 'block', off: true, by: 'card' })); assert.deepEqual([t.off, t.by, Object.keys(t).pop()], [true, 'card', 'by']);
    assert.equal(kept([ch('display', { value: 'none' }), ch('display', { value: 'block' }), tn('display')]).length, 1, 'display is no number\'s property');
    assert.equal(kept([ch('text-align', { value: 'center' }), tn('font-size'), ch('text-transform', { value: 'uppercase' })], 2).length, 2); });
  // (the review of 4f, should fix 1: "property in TN_CHOICES" is true of what every object has, and the list's check then threw)
  test('a property every object has is no choice: dropped and named, nothing thrown, with a value, with none, with where it started alone', () => {
    for (const property of ['constructor', '__proto__', 'toString', 'hasOwnProperty', 'valueOf']) for (const more of [{ value: 'x' }, {}, { from: 'x' }, { value: 'x', from: 'y' }]) { const dropped = []; assert.deepEqual(kept([ch(property, { label: 'Odd', ...more })], 6, dropped), [], `${property} ${JSON.stringify(more)}`); assert.deepEqual(dropped, ['Odd']); }
    assert.deepEqual(kept(JSON.parse('[{"kind":"choice","selector":"h1","property":"__proto__","value":"x"}]')), []); });
  // (the review of 4f, should fix 2: the same list reads what the model answers, so a model could give today's interface a choice)
  test('a choice is read only where it is asked for: without { choices: true } the kind is dropped and named, whatever its property', () => {
    const dropped = []; assert.deepEqual(tunerList([ch('text-transform', { label: 'Case', value: 'uppercase' }), ch('display', { label: 'Display' }), ch('font-size', { label: 'Size', value: 20 }), tn('font-size')], 6, dropped).map((t) => [t.property, t.kind]), [['font-size', undefined]]); assert.deepEqual(dropped, ['Case', 'Display', 'Size']);
    assert.deepEqual(tunerList([ch('text-transform', { value: 'uppercase' })], 6, [], null, { choices: 'yes' }), [], 'true itself'); assert.equal(kept([ch('text-transform', { value: 'uppercase' })]).length, 1); });
  test('without the kind a keyword property is not taken, as before', () => { const dropped = []; assert.deepEqual(tunerList([tn('text-transform', { value: 'uppercase' }), tn('display', { kind: 'color', value: 'none' })], 6, dropped), []); assert.equal(dropped.length, 2); });
});

