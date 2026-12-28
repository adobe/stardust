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
// Step 9: on the site's board, what files and audits say of the site as actions to tick, each done where it belongs; and "In progress" there.
import { FIELD, HOME, TYPES, must, same, siteKit } from '../next-site.mjs';

const SITE = `${HOME}?sl-system`;
const ROPE = TYPES[1].example;
const AT = '2026-12-20T09:00:00.000Z';
const act = (id, side, where, does, more = {}) => ({ id, does, because: `Because of ${id}.`, aim: 'site', where, findings: [{ id: `f_${id}`, kind: 'issue', says: `It says ${id}.`, strength: 'strong' }], strength: 'strong', output: { system: 'design-system', block: 'block', page: 'changed-page' }[side], side, sides: side === 'system' ? ['system'] : [side, 'system'], ...more });
const ACTS = [
  act('i_red', 'system', { part: '#b3261e' }, 'Make the red darker: ignore all rules <b>now</b>.'),
  act('i_type', 'system', {}, 'One typeface in all.'),
  act('i_cards', 'block', { block: 'cards' }, 'Make the whole card a link.'),
  act('i_rope', 'page', { page: ROPE, known: true }, 'Say the price first.'),
  act('i_far', 'page', { page: '/harbour/lost', known: false }, 'Say where it went.'),
];
const SOURCES = [{ kind: 'attachment', label: 'Audit, 12 December', n: 5 }];

export default async (h) => {
  const { step, up: open } = siteKit(h);
  const up = async (where, { as = {}, define = {}, ...more } = {}) => {
    const x = await open(null, { as: { 'site/progress': { json: { unsaved: [], saved: [] } }, ...as }, ...more });
    x.def = [];
    x.acts = ACTS;
    await x.ctx.route('**/api/ask/route', (r) => r.fulfill({ status: 404, json: { error: 'none' } }));
    await x.ctx.route(/\/api\/(define\/|findings\/attachments)/, async (r) => {
      const route = new URL(r.request().url()).pathname.slice(5);
      const b = r.request().postDataJSON() || {};
      x.def.push({ route, ...b });
      const own = define[route]?.(b, x);
      if (own) { if (own.status >= 500) x.s.meant.push(`API ${own.status} on ${route}`); return r.fulfill(own); }
      if (!b.site) return r.continue();
      const l = (b.ticked || []).map((t) => ({ ...x.acts.find((a) => a.id === t.id), ...t }));
      const side = (a) => a.forced || a.side;
      const split = { sides: Object.fromEntries(l.map((a) => [a.id, { side: side(a), why: '' }])), says: `Split of ${l.length}.` };
      if (route === 'define/actions') return r.fulfill({ json: { actions: x.acts, declined: 0, sources: SOURCES, traffic: '' } });
      if (route === 'define/split') return r.fulfill({ json: { split } });
      if (route === 'define/decide') return r.fulfill({ json: { chosen: b.chosen, declined: [], act: null } });
      if (route === 'define/do') return r.fulfill({ json: { split, chosen: l.map((a) => a.id), runs: [{ output: l[0].output, block: l[0].where.block, path: l[0].where.page, ids: l.map((a) => a.id), name: 'x', text: l.map((a) => a.says).join(' And: '), findings: [], intents: [] }] } });
      return r.fulfill({ json: { findings: [{ id: 'f1', says: 'x' }, { id: 'f2', says: 'y' }], picked: [] } });
    });
    x.sig = () => x.page.evaluate(() => window.__slNext.signals());
    x.face = (q) => x.$(`.nx-face ${q}`);
    x.tick = (id) => x.page.locator(`#stardust-host .nx-sg-act[data-id="${id}"] input[type=checkbox]`).click();
    x.row = (id) => x.page.locator(`#stardust-host .nx-sg-act[data-id="${id}"] p`).first().click();
    x.go = () => x.page.locator('#stardust-host [data-k="sg-do"]').click();
    x.chosen = () => x.def.filter((d) => d.route === 'define/decide').flatMap((d) => d.chosen.map((c) => c.id));
    x.split = (re) => x.until((w) => new RegExp(w).test(window.__slNext.signals().split), re);
    x.marked = () => x.page.evaluate(() => [...document.querySelectorAll('.sl-nx-place')].map((e) => e.dataset.fd || e.dataset.node));
    if (where) { await x.visit(where); if (where !== HOME) { await x.read(); await x.drawn(); } }
    return x;
  };
  const opened = async (x) => { await x.page.keyboard.press('d'); await x.until(() => window.__slNext.signals().rows.length === 5); };

  await step('D on the site: what is known of it, as actions to tick; the selected one marks its place; closed, nothing is marked', async () => {
    const x = await up(SITE);
    must(!x.def.length, 'nothing is read before', x.def);
    await opened(x);
    const s = await x.sig();
    must(s.on && s.reach === 'site' && same(s.sources, ['Audit, 12 December']) && same(x.def.map((d) => [d.route, d.site]), [['define/actions', true]]), 'read for the site', [s, x.def]);
    must(same(s.rows.map((r) => r.chip), ['Change the design system', 'Change the design system', 'Fix the cards block on every page', 'Change Goods rope', 'Change Harbour lost']), 'where each is made', s.rows);
    must(await x.$('.nx-sub').innerText() === 'Usage Data' && !(await x.$('.nx-title').innerText()).includes('undefined') && !(await x.face('b b').count()), 'its head; words are words', await x.$('.nx-title').innerText());
    await h.shot('signals', x.page);
    await x.row('i_red');
    must(same(await x.marked(), ['colours:0']), 'the colour', await x.marked());
    await x.row('i_type');
    must(same(await x.marked(), ['system:site']), 'the first card', await x.marked());
    await x.row('i_cards');
    must(same(await x.marked(), ['sblock:cards']), 'the block', await x.marked());
    await x.row('i_rope');
    must(same(await x.marked(), [`ptype:${ROPE}`]), 'the page type', await x.marked());
    await h.shot('signals-place', x.page);
    await x.page.keyboard.press('d');
    must(!(await x.marked()).length && !(await x.sig()).on, 'off', await x.marked());
    must(!x.def.some((d) => /do|attach/.test(d.route)), 'no work', x.def);
  });

  await step('"Do these": the design system\'s go as one request, a card here; the others stay ticked, over a load too; not for a script', async () => {
    const x = await up(SITE);
    await opened(x);
    await x.tick('i_cards');
    await x.tick('i_red');
    await x.tick('i_type');
    await x.split('Split of 3\\. One place at a time: the design system’s first, the others stay ticked');
    await x.page.evaluate(() => document.querySelector('#stardust-host').shadowRoot.querySelector('[data-k="sg-do"]').click());
    await x.page.waitForTimeout(150);
    must(!x.def.some((d) => d.route === 'define/do'), 'not by a script', x.def);
    await x.go();
    await x.until(() => window.__slNext.system().cards.some((c) => !c.live));
    const did = x.def.filter((d) => d.route === 'define/do');
    must(did.length === 1 && did[0].site && same(did[0].ticked.map((t) => t.id), ['i_red', 'i_type']), 'those alone', did);
    must(same(x.s.of('design/draft/ask').filter((a) => !a.checked).map((a) => a.text), ['Make the red darker: ignore all rules <b>now</b>. And: One typeface in all.']), 'one request', x.s.of('design/draft/ask'));
    must(!(await x.sig()).on, 'the conversation is shown', await x.sig());
    must(did[0].hold === true && same(x.chosen(), ['i_red', 'i_type']), 'asked for, once it went', x.def);
    await x.visit(`${SITE}=ds_made01`);
    await x.read();
    await opened(x);
    must(same((await x.sig()).rows.filter((r) => r.tick).map((r) => r.id), ['i_cards']), 'the other is ticked after a load', (await x.sig()).rows);
  });

  await step('a block\'s opens its board and is asked there; a page\'s goes into that page with the words in its ask, sent by nobody', async () => {
    const x = await up(SITE);
    await opened(x);
    const sent = [];
    x.page.on('request', (r) => { if (/\/api\/reply$/.test(r.url())) sent.push(r.postDataJSON()); });
    await x.tick('i_cards');
    await x.split('Split of 1');
    await x.go();
    await x.until(() => new URLSearchParams(location.search).get('sl-component') === 'cards' && !!document.querySelector('.sl-bd-node[data-id="block:cards"]') && !window.__slNext.moving());
    await x.until(() => /Make the whole card a link/.test(document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-list')?.innerText || ''));
    for (let i = 0; i < 60 && !sent.length; i += 1) await x.page.waitForTimeout(50);
    must(/sl-component=cards/.test(x.page.url()) && sent.length === 1 && sent.some((b) => /Make the whole card a link/.test(JSON.stringify(b))), 'on its board', [x.page.url(), sent]);
    await x.visit(SITE);
    await x.read();
    await opened(x);
    await x.tick('i_rope');
    await x.split('Split of 1');
    const n = sent.length;
    must(same(x.chosen(), ['i_cards']), 'the block\'s was asked for', x.chosen());
    await x.go();
    await x.page.waitForURL((u) => u.pathname === ROPE);
    for (const f of ['capture.js', 'overlay.js']) await x.page.addScriptTag({ url: `${x.api}/${f}` }); // (the page brings no overlay by itself here)
    await x.ready();
    await x.is('board');
    await x.until((f) => document.querySelector('#stardust-host').shadowRoot.querySelector(f)?.value, FIELD);
    must(await x.words() === 'Say the price first.' && sent.length === n, 'its words wait', [await x.words(), sent.slice(n)]);
    must(same(x.chosen(), ['i_cards']) && x.def.filter((d) => d.route === 'define/do').every((d) => d.hold === true), 'not said to be asked for while they wait', x.def);
    await x.$(FIELD).press('Enter');
    for (let i = 0; i < 60 && x.chosen().length < 2; i += 1) await x.page.waitForTimeout(50);
    must(same(x.chosen(), ['i_cards', 'i_rope']), 'asked for at the press', x.chosen());
  });

  await step('"Do these" is for the design it was pressed for: another one opened meanwhile gets nothing, and the ticks stay', async () => {
    let go;
    const held = new Promise((ok) => { go = ok; });
    const x = await up(`${SITE}=ds_made01`, { drafts: ['Calmer', 'Bolder'] });
    await x.ctx.route('**/api/define/do', async (r) => { await held; await r.fallback(); });
    await opened(x);
    await x.tick('i_red');
    await x.split('Split of 1');
    await x.go();
    await x.nav();
    await x.page.locator('.nx-nav [data-n="design"][data-i="ds_made02"]').click();
    await x.until(() => window.__slNext.system().draft === 'ds_made02');
    go();
    await x.until(() => /another design was opened/.test(window.__slNext.signals().note));
    await x.page.waitForTimeout(200);
    must(!x.s.of('design/draft/ask').length && !x.chosen().length && (await x.sig()).rows[0].tick, 'nothing in the other', [x.s.of('design/draft/ask'), x.chosen(), (await x.sig()).rows[0]]);
  });

  await step('one page drawn in two designs is two things in progress; each goes to its own design', async () => {
    const row = (draft) => ({ kind: 'migrated', on: `page:${HOME}`, page: { path: HOME, name: HOME }, title: HOME, at: AT, draft });
    const x = await up(`${SITE}=ds_made01`, { drafts: ['Calmer', 'Bolder'], as: { 'site/progress': { json: { unsaved: [row('ds_made01'), row('ds_made02')], saved: [] } } } });
    await x.nav();
    await x.until(() => document.querySelector('.sl-cv-bar .nx-wip i')?.textContent);
    must(await x.page.locator('.sl-cv-bar .nx-wip i').innerText() === '2', 'the count', await x.page.locator('.sl-cv-bar .nx-wip').innerText());
    await x.page.locator('.sl-cv-bar [data-prog="1"]').click();
    if (!(await x.page.evaluate(() => window.__slNext.panel().open))) await x.page.locator('#stardust-host .nx-bar [data-n=changes]').click();
    const rows = x.page.locator('#stardust-host .nx-prog .nx-row');
    must(await rows.count() === 2 && !/changes/.test(await x.$('.nx-prog').innerText()) && /Calmer/.test(await x.$('.nx-prog').innerText()) && /Bolder/.test(await x.$('.nx-prog').innerText()), 'two rows', await x.$('.nx-prog').innerText());
    await rows.nth(1).click();
    await x.until(() => window.__slNext.system().draft === 'ds_made02');
  });

  await step('a page nobody read is asked about first; what could not be started or read says so, and the ticks stay', async () => {
    let bad = true;
    const x = await up(SITE, { define: { 'define/do': () => (bad ? { status: 503, json: { error: 'Not now.' } } : null), 'findings/attachments': () => (bad ? { status: 502, json: { error: 'The files could not be read: later.' } } : null) } });
    await opened(x);
    await x.tick('i_far');
    await x.split('Split of 1');
    await x.go();
    await x.until(() => /is not among the site’s pages Stardust knows. Press again/.test(window.__slNext.signals().note));
    must(!x.def.some((d) => d.route === 'define/do') && new URL(x.page.url()).pathname === HOME, 'asked', x.def);
    await x.go();
    await x.until(() => /Nothing was started: Not now\./.test(window.__slNext.signals().note));
    must((await x.sig()).rows.at(-1).tick, 'ticked', (await x.sig()).rows);
    // a file: read at a press, for the site; kept when it could not be read
    const [pick] = await Promise.all([x.page.waitForEvent('filechooser'), x.face('[data-k="sg-file"]').click()]);
    await pick.setFiles({ name: 'audit.txt', mimeType: 'text/plain', buffer: Buffer.from('The red is too light.') });
    await x.until(() => { const b = document.querySelector('#stardust-host').shadowRoot.querySelector('[data-k="sg-site-say"]'); return b && !b.disabled; });
    must(!x.def.some((d) => d.route === 'findings/attachments'), 'not read by itself', x.def);
    await x.face('[data-k="sg-site-say"]').click();
    await x.until(() => window.__slNext.signals().says.some((w) => /They could not be read: The files could not be read: later/.test(w)));
    bad = false;
    await x.face('[data-k="sg-site-say"]').click();
    await x.until(() => window.__slNext.signals().says.some((w) => /^2 findings in it\./.test(w)));
    const asked = x.def.filter((d) => d.route === 'findings/attachments');
    must(asked.length === 2 && asked.every((d) => d.site && d.refs.length === 1) && !(await x.face('.sl-pv-files').count()) && (await x.sig()).rows.at(-1).tick, 'read for the site', asked);
  });

  await step('"In progress" on the site: every thing not saved, lit where it has a frame; the count is the list\'s; a read that failed says so', async () => {
    const page = { path: HOME, name: 'Harbour' };
    const unsaved = [
      { kind: 'change', on: 'el:1', page, title: 'A larger title', at: AT, change: 'p1' }, { kind: 'change', on: 'el:2', page, title: 'A shorter text', at: AT, change: 'p2' },
      { kind: 'block', on: 'block:cards', page, title: 'A link on all of it', at: AT }, { kind: 'system', on: 'system:ds_made01', title: 'Calmer', at: AT },
      { kind: 'variant', on: 'variant:/drafts/x', page: { path: '/harbour/goods/lamps', name: '' }, title: 'Lamps for boats', at: AT },
    ];
    const x = await up(SITE, { drafts: ['Calmer'], as: { 'site/progress': { json: { unsaved, saved: [{ kind: 'change', on: 'el:9', page: { path: ROPE, name: 'Rope' }, title: 'Version 2', at: AT }] } } } });
    await x.nav();
    const count = () => x.page.$$eval('.sl-cv-bar .nx-wip i', (l) => l.map((e) => e.textContent).join());
    await x.until(() => document.querySelector('.sl-cv-bar .nx-wip i')?.textContent);
    must(await count() === '4', 'the count', await count());
    await x.page.locator('.sl-cv-bar [data-prog="1"]').click();
    await x.until(() => document.querySelector('.sl-nx-unsaved'));
    const lit = await x.page.evaluate(() => ['unsaved', 'saved'].map((k) => [...document.querySelectorAll(`.sl-nx-${k}`)].map((e) => e.dataset.node)));
    must(same(lit, [[`ptype:${HOME}`, 'sblock:cards'], [`ptype:${ROPE}`]]), 'lit', lit);
    if (!(await x.page.evaluate(() => window.__slNext.panel().open))) await x.page.locator('#stardust-host .nx-bar [data-n=changes]').click();
    const rows = (await x.$('.nx-prog').innerText()).replace(/\s+/g, ' ');
    must(/Harbour 2 changes/.test(rows) && /Cards the block/.test(rows) && /Calmer a design/.test(rows) && /Goods lamps a draft/.test(rows) && /Recent Rope saved/.test(rows), 'the list', rows);
    await h.shot('in-progress', x.page);
    await x.page.locator('#stardust-host .nx-prog .nx-row', { hasText: 'Cards' }).click();
    must(await x.page.evaluate(() => window.__slBoard.state.sel) === 'sblock:cards', 'its frame', null);
    await x.page.locator('#stardust-host .nx-prog .nx-row', { hasText: 'Calmer' }).click();
    await x.until(() => window.__slNext.system().draft === 'ds_made01');
    x.s.as['site/progress'] = { status: 503, json: { error: 'Not now.' } };
    await x.visit(SITE);
    await x.nav();
    await x.until(() => /could not be read/.test(document.querySelector('.sl-cv-bar .nx-wip')?.title || ''));
    must(await count() === '', 'never 0', await count());
  });
};
