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
// The base64 a board reference or an attached file carries (board.mjs): its picture, a tall picture's parts, a PDF and the small picture
// the overlay draws. A value is kept only when all of it is base64; a small picture kept earlier that is not is handed to no client; and
// the overlay gives a picture's address only for base64.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { pack, keyOf } from '../src/board.mjs';
import { makeCtx, post, quiet, seedThread, stored, THREADS_KEY } from './helpers.mjs';

// base64 throughout; and base64 for its first 200 characters, then something else
const PLAIN = `/9j/4AAQSkZJRgABAQ${'A'.repeat(300)}==`;
const MIXED = `${'A'.repeat(200)}" title="note`;
const TAIL = MIXED.slice(200);
const CARD = { kind: 'element', html: '<p>A card</p>', source: { url: 'https://example.com/gallery', title: 'Gallery', host: 'example.com' } };
const kept = (ctx, id) => ctx.store.get(`ref:shared:${id}`);

// what a store holds from before: a reference on the board and a file, each with a small picture that is not base64 throughout, a
// reference with a plain one, and a thread whose message carries all three
const earlier = () => {
  const card = { id: 'r_card00001', kind: 'element', at: '2026-11-10T10:00:00.000Z', source: CARD.source, label: 'A card', qualities: [], design: '', tags: [], thumb: MIXED, key: keyOf(CARD), kv: 2, where: null };
  const tile = { ...card, id: 'r_tile00001', label: 'A tile', thumb: PLAIN, key: 'element:x:y' };
  const file = { id: 'r_file00001', kind: 'file', at: card.at, source: { url: '', title: 'notes.txt', about: '', host: '' }, label: 'notes.txt', mime: 'text/plain', image: '', url: '', text: 'A note.', pdf: '', thumb: MIXED };
  const t = seedThread({ proposal: false, tuners: false });
  t.entries[0].refs = [{ id: file.id, label: file.label, host: '', thumb: MIXED, file: 'text/plain' }, { id: card.id, label: card.label, host: 'example.com', thumb: MIXED }, { id: tile.id, label: tile.label, host: 'example.com', thumb: PLAIN }];
  return { 'board:shared': [card, tile], 'ref:shared:r_card00001': { ...CARD, id: card.id, at: card.at, label: card.label, image: '' }, 'ref:shared:r_tile00001': { ...CARD, id: tile.id, at: card.at, label: tile.label, html: '<p>A tile</p>', image: '' }, 'ref:shared:r_file00001': file, [THREADS_KEY]: [t] };
};
const thumbs = (list) => Object.fromEntries(list.map((r) => [r.id, r.thumb]));

describe('the base64 of a board reference and of an attached file', () => {
  test('a reference\'s picture is kept only when all of it is base64', async () => {
    const ctx = makeCtx(); const r = await post(ctx, 'board/save', { ref: { ...CARD, image: MIXED } }); assert.equal(r.status, 200);
    assert.equal((await kept(ctx, r.body.entry.id)).image, '');
    const ok = await post(ctx, 'board/save', { ref: { ...CARD, html: '<p>Another</p>', image: PLAIN } }); assert.equal((await kept(ctx, ok.body.entry.id)).image, PLAIN); });
  test('a reference\'s small picture is kept only when all of it is base64', async () => {
    const ctx = makeCtx(); const r = await post(ctx, 'board/save', { ref: { ...CARD, thumb: MIXED } });
    assert.equal(r.body.entry.thumb, ''); assert.deepEqual(r.body.board.map((e) => e.thumb), ['']); assert.equal((await stored(ctx, 'board:shared'))[0].thumb, ''); });
  test('a file\'s picture, its parts, its PDF and its small picture are each kept only when all of it is base64', async () => {
    const ctx = makeCtx(); const r = await post(ctx, 'board/save', { ref: { attach: true, label: 'notes.txt', mime: 'text/plain', text: 'A note.', image: MIXED, parts: [PLAIN, MIXED, PLAIN], pdf: MIXED, thumb: MIXED } });
    assert.equal(r.status, 200); assert.equal(r.body.entry.thumb, ''); const f = await kept(ctx, r.body.entry.id);
    assert.equal(f.image, ''); assert.deepEqual(f.parts, [PLAIN, PLAIN]); assert.equal(f.pdf, ''); assert.equal(f.thumb, ''); assert.equal(f.text, 'A note.');
    assert.equal((await post(ctx, 'board/save', { ref: { attach: true, label: 'scan.pdf', pdf: MIXED } })).status, 400, 'nothing left to attach'); });
  test('base64 with anything else in it is not kept, wherever that is: a line break at the end, a space in the middle', async () => {
    for (const s of [`${PLAIN}\n`, `${PLAIN} ${PLAIN}`, `${PLAIN}<`]) { const ctx = makeCtx(); assert.equal((await post(ctx, 'board/save', { ref: { ...CARD, thumb: s } })).body.entry.thumb, '', JSON.stringify(s.slice(-8))); } });
  test('a picture a request brings of the result as drawn counts only when all of it is base64', async () => {
    const looked = async (data) => { const ctx = makeCtx({ seed: { [THREADS_KEY]: [seedThread({ proposal: false, tuners: false })] } });
      await quiet(async () => { const r = await post(ctx, 'reply', { threadId: 't_seed1', text: 'As drawn.', review: { images: [{ data, label: 'The page' }] } }); if (r.stream) for await (const _ of r.stream); });
      return (await stored(ctx))[0].entries.find((e) => e.text === 'As drawn.').review === true; };
    assert.equal(await looked(PLAIN), true); assert.equal(await looked(MIXED), false, 'nothing left to look at'); });
  test('a plain base64 picture comes back: from the save, the board, the entry, and on the message it goes with', async () => {
    const ctx = makeCtx({ seed: { [THREADS_KEY]: [seedThread({ proposal: false, tuners: false })] } });
    const card = await post(ctx, 'board/save', { ref: { ...CARD, image: PLAIN, thumb: PLAIN } }); assert.equal(card.body.entry.thumb, PLAIN); assert.equal((await post(ctx, 'board', {})).body.board[0].thumb, PLAIN);
    const file = await post(ctx, 'board/save', { ref: { attach: true, label: 'photo.jpg', mime: 'image/jpeg', image: PLAIN, parts: [PLAIN, PLAIN], pdf: PLAIN, thumb: PLAIN } }); assert.equal(file.body.entry.thumb, PLAIN);
    const f = await kept(ctx, file.body.entry.id); assert.deepEqual([f.image, f.parts, f.pdf, f.thumb], [PLAIN, [PLAIN, PLAIN], PLAIN, PLAIN]);
    assert.equal((await post(ctx, 'board/entry', { id: file.body.entry.id })).body.entry.thumb, PLAIN);
    await quiet(async () => { const r = await post(ctx, 'reply', { threadId: 't_seed1', text: 'With these.', refs: [file.body.entry.id, card.body.entry.id] }); if (r.stream) for await (const _ of r.stream); });
    const said = (await post(ctx, 'threads', {}, { method: 'GET' })).body.threads[0].entries.find((e) => e.text === 'With these.'); assert.deepEqual(said.refs.map((x) => x.thumb), [PLAIN, PLAIN]); });
});

describe('a small picture kept earlier that is not base64 throughout is handed to no client', () => {
  test('the board\'s list is given without it, and the plain one beside it as it is', async () => {
    const ctx = makeCtx({ seed: earlier() }); assert.deepEqual(thumbs((await post(ctx, 'board', {})).body.board), { r_card00001: '', r_tile00001: PLAIN }); });
  test('an entry asked for by its id is given without it', async () => {
    const ctx = makeCtx({ seed: earlier() }); const e = (await post(ctx, 'board/entry', { id: 'r_file00001' })).body.entry; assert.equal(e.label, 'notes.txt'); assert.equal(e.thumb, ''); });
  test('a save answers without it: the entry already on the board, and the board', async () => {
    const ctx = makeCtx({ seed: earlier() }); const r = await post(ctx, 'board/save', { ref: { ...CARD } }); assert.equal(r.body.entry.dup, true); assert.equal(r.body.entry.id, 'r_card00001'); assert.equal(r.body.entry.thumb, '');
    assert.deepEqual(thumbs(r.body.board), { r_card00001: '', r_tile00001: PLAIN }); });
  test('an entry read again on its live site, and the board after a removal, are given without it', async () => {
    const ctx = makeCtx({ seed: earlier() }); const s = await post(ctx, 'board/source', { id: 'r_card00001', url: 'https://example.org/', miss: 'not found' }); assert.equal(s.body.entry.id, 'r_card00001'); assert.equal(s.body.entry.thumb, '');
    const ctx2 = makeCtx({ seed: earlier() }); assert.deepEqual(thumbs((await post(ctx2, 'board/remove', { id: 'r_tile00001' })).body.board), { r_card00001: '' }); });
  test('a page\'s threads are given without it on the messages that carry it', async () => {
    const ctx = makeCtx({ seed: earlier() }); const refs = (await post(ctx, 'threads', {}, { method: 'GET' })).body.threads[0].entries[0].refs;
    assert.deepEqual(thumbs(refs), { r_file00001: '', r_card00001: '', r_tile00001: PLAIN }); assert.equal(refs[0].label, 'notes.txt'); });
  test('a message sent with such a file or reference is kept, and answered, without it', async () => {
    const ctx = makeCtx({ seed: earlier() }); assert.deepEqual(thumbs((await pack(ctx, '', ['r_file00001'])).refs), { r_file00001: '' });
    let out = ''; await quiet(async () => { const r = await post(ctx, 'reply', { threadId: 't_seed1', text: 'With these.', refs: ['r_file00001', 'r_card00001', 'r_tile00001'] }); if (r.stream) for await (const ev of r.stream) out += JSON.stringify(ev); else out = JSON.stringify(r.body); });
    const said = (await stored(ctx))[0].entries.find((e) => e.text === 'With these.'); assert.deepEqual(thumbs(said.refs), { r_file00001: '', r_card00001: '', r_tile00001: PLAIN });
    assert.ok(!out.includes(JSON.stringify(TAIL).slice(1, -1)), 'not in what the request answers'); });
});

describe('the overlay draws a small picture only from base64', () => {
  const overlay = () => readFile(new URL('../../overlay/src/overlay.js', import.meta.url), 'utf8');
  const thumbOf = (src) => { const def = /^ {2}const boardThumb = .*;$/m.exec(src); assert.ok(def, 'the overlay\'s boardThumb was not found'); return new Function(`${def[0]} return boardThumb;`)(); }; // eslint-disable-line no-new-func
  test('a picture\'s address is given only for a value that is base64 throughout', async () => {
    const boardThumb = thumbOf(await overlay()); assert.equal(boardThumb({ thumb: PLAIN }), `data:image/jpeg;base64,${PLAIN}`);
    for (const v of [MIXED, `${PLAIN}\n`, `${PLAIN} `, ' ', '', 7, null, undefined, [PLAIN], { length: 4 }]) assert.equal(boardThumb({ thumb: v }), '', JSON.stringify(v)?.slice(-12)); });
  test('a message\'s file whose small picture is not base64 throughout is drawn with no picture, and the value adds nothing to the markup', async () => {
    const src = await overlay(); const fig = /\(r\) => `<figure>.*?<\/figure>`/.exec(src); assert.ok(fig, 'how the overlay draws a message\'s files was not found');
    const draw = new Function('boardThumb', 'esc', 'I', `return ${fig[0]};`)(thumbOf(src), (s) => String(s).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`), { file: '<svg></svg>' }); // eslint-disable-line no-new-func
    assert.equal(draw({ id: 'r_file00001', label: 'notes.txt', host: '', thumb: MIXED, file: 'text/plain' }), '<figure><span class="fi"><svg></svg></span><figcaption title="notes.txt">notes.txt</figcaption></figure>');
    assert.equal(draw({ id: 'r_tile00001', label: 'A tile', host: 'example.com', thumb: PLAIN }), `<figure><img src="data:image/jpeg;base64,${PLAIN}" alt=""><figcaption title="example.com">example.com</figcaption></figure>`); });
  test('every picture the overlay draws from a small picture takes its address from that one place, and is drawn only when there is one', async () => {
    const src = await overlay(); assert.equal([...src.matchAll(/\$\{\w+\.thumb\}/g)].length, 1, 'a small picture is written into markup in one place');
    const drawn = [...src.matchAll(/<img src="\$\{boardThumb\((\w+)\)\}"/g)]; assert.equal(drawn.length, 4);
    assert.equal([...src.matchAll(/boardThumb\((\w+)\) \? `<img src="\$\{boardThumb\(\1\)\}"/g)].length, drawn.length); });
});
