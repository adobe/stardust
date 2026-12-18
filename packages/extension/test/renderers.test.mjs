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
// Site renderers (packages/overlay/README.md, "Site renderers"): which code decorates a page's areas, the site's own contract first, then a
// renderer an add-on brought, then the Edge Delivery boilerplate's; and the renderer files the build puts into see-frame.js. The choice is a
// shared part of the overlay (it is in see-frame.js too): it is run here on its own, with a page and its modules made up.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';
import { partsOf, seeFrameSource, OVERLAY, GLUE } from '../see-build.mjs';

const overlay = await readFile(OVERLAY, 'utf8'); const glue = await readFile(GLUE, 'utf8');
const part = partsOf(overlay).parts.find((p) => /function rendererPick\b/.test(p));
// the part, run in a window of its own: its functions, and what it warned
function choice(addons = []) { const warned = []; const win = { __slAddons: addons, console: { warn: (...a) => warned.push(a.map(String).join(' ')) }, CSS: { escape: (x) => x }, URL, Promise, WeakMap, Set, Map, String };
  win.window = win; const fns = vm.runInNewContext(`${part}\n;({ rendererPick, renderersNow })`, win); return { ...fns, win, warned }; }
// a made-up page's kit: its scripts.js module, and the modules import() gives by address
const kitOf = (site, mods = {}) => ({ scripts: 'https://site.example/scripts/scripts.js', here: false, site: async () => site, import: async (urls) => [].concat(urls).map((u) => mods[u.split('/').pop()] || null) });
const page = { document: {}, location: { origin: 'https://site.example' } };
const renderer = (name, match, render = () => {}, extra = {}) => ({ name, match, load: async () => ({ render, ...extra }) });

describe('the renderer choice', () => {
  test('there is one, in a shared part (the hidden frames choose as the board does)', () => { assert.ok(part, 'rendererPick is in a see-frame part'); for (const n of ['siteRenderer', 'rendererKit', 'RENDERER_DEFAULT', 'pvDecorate']) assert.match(part, new RegExp(`(?:function|const)\\s+${n}\\b`)); });
  test('the site\'s own contract first: its scripts.js exports stardustDecorate, and no renderer is asked', async () => { const { rendererPick } = choice(); const asked = []; const areas = [];
    const site = { stardustDecorate: async (area) => { areas.push(area); }, decorateMain: () => assert.fail('the default') };
    const r = await rendererPick(page, kitOf(site, { 'aem.js': { decorateBlocks() {} } }), [renderer('family', () => { asked.push('family'); return true; })]);
    assert.equal(r.name, 'site'); assert.deepEqual(asked, []); await r.render('the area', { block: 'cards' }); assert.deepEqual(areas, ['the area']); });
  test('then the first renderer whose match says yes, given the page\'s window and kit', async () => { const { rendererPick } = choice(); const seen = []; const drawn = [];
    const list = [renderer('no', (win) => { seen.push(['no', win === page]); return false; }), renderer('yes', async (win, kit) => { seen.push(['yes', typeof kit.import === 'function']); return true; }, (area, opts) => drawn.push([area, opts.block])), renderer('later', () => assert.fail('asked after a yes'))];
    const r = await rendererPick(page, kitOf({ getThing() {} }), list); assert.equal(r.name, 'yes'); assert.deepEqual(seen, [['no', true], ['yes', true]]);
    await r.render('main', { block: 'hero' }); assert.deepEqual(drawn, [['main', 'hero']]);
    // a renderer with no block step: a late block is decorated by its own module; one with it, by the renderer
    const done = []; await r.block('el', { default: (el) => done.push(['module', el]) }); assert.deepEqual(done, [['module', 'el']]);
    const r2 = await rendererPick(page, kitOf(null), [renderer('own', () => true, () => {}, { block: (el, mod) => done.push(['renderer', el, typeof mod.default]) })]); await r2.block('el2', { default() {} }); assert.deepEqual(done.at(-1), ['renderer', 'el2', 'function']); });
  test('a renderer whose match throws, or whose load fails or gives no render, is passed over', async () => { const { rendererPick, warned } = choice();
    const list = [renderer('broken', () => { throw new Error('no page'); }), { name: 'unloadable', match: () => true, load: async () => { throw new Error('gone'); } }, { name: 'empty', match: () => true, load: async () => ({}) }, renderer('fine', () => true)];
    assert.equal((await rendererPick(page, kitOf(null), list)).name, 'fine'); assert.equal(warned.length, 2); assert.match(warned[0], /broken renderer: match/); assert.match(warned[1], /unloadable renderer: load/); });
  test('then the default, the boilerplate\'s: decorateMain, made blocks before loading, loadSections', async () => { const { rendererPick } = choice(); const steps = [];
    const aem = { decorateBlocks: () => steps.push('decorateBlocks'), decorateButtons: (a) => steps.push(`buttons ${a}`), decorateIcons: (a) => steps.push(`icons ${a}`), loadSections: async (a) => steps.push(`load ${a}`) };
    const site = { decorateMain: async (a) => steps.push(`main ${a}`) }; const area = { querySelectorAll: () => [], dataset: {}, toString: () => 'area' };
    const r = await rendererPick(page, kitOf(site, { 'aem.js': aem }), [renderer('no', () => false)]); assert.equal(r.name, 'default');
    await r.render(area, { block: 'cards', beforeLoad: async (a) => steps.push(`made ${a}`) }); assert.deepEqual(steps, ['main area', 'made area', 'load area']);
    steps.length = 0; await r.content('sec'); assert.deepEqual(steps, ['buttons sec', 'icons sec']);
    // the older lib-franklin.js when aem.js has no block loader; nothing at all: no renderer
    assert.equal((await rendererPick(page, kitOf(null, { 'aem.js': {}, 'lib-franklin.js': aem }), [])).name, 'default');
    assert.equal(await rendererPick(page, kitOf(null, {}), []), null);
    // (lib-franklin.js asked for only when aem.js has no block loader)
    const asked = []; const k = kitOf(null, { 'aem.js': aem }); const imp = k.import; k.import = (urls) => { asked.push(...[].concat(urls).map((u) => u.split('/').pop())); return imp(urls); };
    await rendererPick(page, k, []); assert.deepEqual(asked, ['aem.js']); });
  test('the default\'s decorateMain stopping half way: aem.js finishes the caller\'s block only, and says so on the area', async () => { const { rendererPick } = choice(); const steps = [];
    const aem = { decorateSections: () => steps.push('sections'), decorateBlock: (b) => steps.push(`block ${b}`), decorateBlocks: () => steps.push('every block'), loadSections: async () => steps.push('load') };
    const site = { decorateMain: () => { throw new Error('a lone section'); } }; const area = { querySelectorAll: (q) => (/^\.cards:not/.test(q) ? ['c1'] : []), dataset: {} };
    const r = await rendererPick(page, kitOf(site, { 'aem.js': aem }), []); await r.render(area, { block: 'cards' }); assert.deepEqual(steps, ['sections', 'block c1', 'load']); assert.equal(area.dataset.slPartial, 'a lone section');
    steps.length = 0; await r.render({ querySelectorAll: () => [], dataset: {} }, {}); assert.deepEqual(steps, ['sections', 'every block', 'load']); });
  test('renderers come from the add-ons kept in window.__slAddons, once each by name, an add-on without a renderer left out', () => { const r = { name: 'family', match: () => true, load: async () => ({ render() {} }) };
    const { renderersNow, win } = choice([{ name: 'tools', setup() {} }, { name: 'family', renderer: r }, { name: 'family-again', renderer: r }, { name: 'bad', renderer: { match: () => true } }]);
    assert.deepEqual([...renderersNow().map((x) => x.name)], ['family']); win.__slAddons.push({ name: 'other', renderer: { name: 'other', match: () => false, load: async () => null } }); assert.deepEqual([...renderersNow().map((x) => x.name)], ['family', 'other']); });
  test('Stardust.use keeps an add-on\'s renderer where the choice reads it, with or without setup', () => { const top = overlay.slice(0, overlay.indexOf('  function start(O) {'));
    const useSrc = top.match(/^ {2}const use = [\s\S]*?addonUse\?\.\(a\); };$/m)?.[0]; assert.ok(useSrc, 'use() is where it was'); const win = {}; win.window = win;
    const use = vm.runInNewContext(`const ADDONS = []; let addonUse = null; ${useSrc}; use`, win); const a = { name: 'family', renderer: { match() {}, load() {} } };
    use(a); use(a); use({ name: 'plain', setup() {} }); assert.deepEqual([...win.__slAddons.map((x) => x.name)], ['family']); });
});

describe('see-frame.js with the plugins\' renderers', () => {
  const R = '(() => { const addon = { name: \'fam\', renderer: { name: \'fam\', match: () => true, load: async () => ({ render() {} }) } }; (window.__slAddons = window.__slAddons || []).push(addon); window.Stardust?.use?.(addon); })();';
  test('each renderer file follows the overlay\'s parts, before the page\'s steps, and the whole compiles', () => { const src = seeFrameSource(overlay, glue, [{ file: 'fam-renderer.js', source: R }]);
    assert.doesNotThrow(() => new vm.Script(src)); const at = src.indexOf(R); assert.ok(at > src.indexOf('(the overlay\'s parts end here)') && at < src.indexOf('const API = {'));
    assert.match(src, /the site renderer fam-renderer\.js/); assert.equal(seeFrameSource(overlay, glue).indexOf('the site renderer'), -1); });
  test('a renderer file that is not a classic script is refused', () => { assert.throws(() => seeFrameSource(overlay, glue, [{ file: 'mod.js', source: 'export default {};' }]), /mod\.js is not a classic script/); });
  test('in the extension\'s hidden frame the renderer registers where the choice reads it; asleep elsewhere', () => { const src = seeFrameSource(overlay, glue, [{ file: 'fam-renderer.js', source: R }]); const SELF = 'chrome-extension://abcdefghijklmnopabcdefghijklmnop';
    const hidden = { top: {}, addEventListener: () => {}, location: { ancestorOrigins: [SELF] }, performance, setTimeout, clearTimeout, parent: { postMessage: () => {} } }; hidden.window = hidden;
    vm.runInNewContext(src, hidden, { filename: `${SELF}/see-frame.js` }); assert.deepEqual([...hidden.__slAddons.map((a) => a.renderer.name)], ['fam']);
    const asleep = { top: null, parent: { postMessage: () => {} }, addEventListener: () => {}, location: { ancestorOrigins: [] }, performance, setTimeout, clearTimeout }; asleep.window = asleep; asleep.top = asleep;
    vm.runInNewContext(src, asleep, { filename: `${SELF}/see-frame.js` }); assert.equal(asleep.__slAddons, undefined); });
});
