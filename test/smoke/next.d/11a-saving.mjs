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
// The new interface's smoke, step 11, its first part (docs/NEXT.md, "next: saving"): Versions as a card above the toolbar, the
// standing line's states, the note beside a control, the card that frames a save card, and the toasts that stay toasts. Each
// window here is a context of its own, so a space of its own: the page has no comment when the first step starts.
//   NEXT_SHOTS=<folder>  also writes the pictures 11a-core-*.png there (dark and light)
import path from 'node:path';

const j = (x) => JSON.stringify(x);
const SAVED = '✓ Saved as a version, named from what changed';

// The toasts that stay toasts for good, each by words of its own statement in the served overlay.js: the plan's passing
// confirmations and its one hint for touch, and "The link is copied.". (One of the plan's fifteen is not a call of toast( any
// more: the taste question's "Kept: …" is said through nxTell, which is a toast where there is no card to say it in.)
const STAY = [
  'Long-press to add a part.',
  'The prompt is copied.',
  'Already on the board: ${',
  'reading the real thing on ${',
  'toast(`Saved: ${res.entry.label}${res.entry.qualities',
  'toast(`Removed: ${r.label}`',
  'is off the board.',
  'is off the board: its change is switched off',
  'Noted: not your taste.',
  'Its address is copied.',
  'Comments and changes on this page will carry your name.',
  'The link is copied.',
];
// The toasts this step's first part takes: each has a seam, and its words are still in the file for the switch off
const MINE = [
  'Could not save: ${', 'Could not remove ${', 'This reference has no page to open.', 'No split view: ${', 'No wall: ${', 'That redesign is no longer stored.',
  'That version is no longer on this page.', 'toast(read, 6000)', 'could not be opened from here: right-click', 'toast(forwardedProblemText, 6000)', 'toast(e.data.text.slice(0, 400), 12000)',
  'toast(said, 3500)', "nxNoteAt('versions:save', r.error) : toast(r.error, 4000)", 'toast(r.error, 4000); else g.ids', 'toast(x.error, 4000); versionsMenu()', 'Drag anything from here into the page beside.', 'Stardust is not reading this site',
  'GitHub does not accept the GitHub token', 'The GitHub token the extension has cannot read', 'toast(ev.note, 10000', 'toast(String(r.error).slice(0, 90), 4000)',
];
// The toasts this step's second part takes (a board's saves, next.d/11b-board-saves.mjs): each has a seam, and its words are
// still in the file for the switch off. (Two more of that part are not listed: the address shown when the browser refuses a
// copy stands on the statement of "Its address is copied.", which stays.)
const BOARDS = [
  'These variants have no new looks or blocks to save.', 'Saving a direction to the site needs the Stardust extension.', 'Saving a direction to the site needs the Stardust extension, signed in.',
  'Saving a block to the site needs the Stardust extension.', 'Saving a block to the site needs the Stardust extension, signed in.', 'toast(`Not saved: ${ex.error}`, 7000)', 'toast(`Not saved: ${w.error}`, 7000)',
  'direction is saved on ${w.branch}', 'is saved as a new block on ${w.branch}', "block's code to save yet.", 'Save in Versions.',
];
// reached only in today's interface: its function hands over at its first statement when the switch is on
const HANDED = ["toast(String(words || 'To save, sign in again.')"];
// How many toasts are left that are neither: those of the pieces not built on this branch (a board's saves, the design system,
// the block's board, by hand), of what the plan leaves as it is (the older redesign runs, today's tools the new interface does
// not show), and the fall-backs inside the new interface's own functions. Each piece that lands lowers it and writes the new count here; the step
// fails on any other number, more or fewer. (80 since the roll-out and the save: the toast of a migrated page that is gone
// and the toast after Approve have a seam; 65 since a board's saves: thirteen of its toasts have a seam, and the two of a new
// page saved from its thread's card are said in that card)
const REST = 65;

export default async function saving({ browser, step, problems, before, watch, open, sweep, API, API_OFF, OUT, T, NAVY, WHITE, PAGES_SPACE }) {
  const made = [];
  // a window of its own: the switch on (or `ui: null`, today's interface), a theme, and an add-on that keeps the kit and has the
  // three hooks of the versions menu, at rest until a step turns them on
  const tab = async ({ api = API, ui = 'next', theme = 'dark', space = '' } = {}) => {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    made.push(ctx);
    await ctx.grantPermissions(['clipboard-read', 'clipboard-write']).catch(() => {});
    await before(ctx, ui ? { __SL_API: api, __SL_UI: ui } : { __SL_API: api });
    await ctx.addInitScript(([th, sp]) => {
      try {
        localStorage.setItem('sl:theme', th);
        if (sp) localStorage.setItem('sl:space', sp);
      } catch {}
      window.__s11 = { row: false, menus: 0, saved: [], pressed: [] };
      (window.__slAddons = window.__slAddons || []).push({
        name: 'smoke-saving',
        setup: (kit) => {
          window.__s11.kit = kit;
          return {
            versionSub: (v) => (window.__s11.row ? `to the site · ${v.patches.length}` : null),
            versionRow: (v) => (window.__s11.row ? `<button class="vi sw" data-eds="${v.id}">Save to the site</button>` : ''),
            versionsMenu: (m) => {
              window.__s11.menus += 1;
              window.__s11.card = !!m.querySelector('.vm.nx-vers');
              m.querySelectorAll('[data-eds]').forEach((b) => {
                b.onclick = () => window.__s11.pressed.push(b.dataset.eds);
              });
            },
            saved: (view) => {
              window.__s11.saved.push(view.id);
            },
          };
        },
      });
    }, [theme, space]);
    const p = await ctx.newPage();
    mode.set(p, !!ui);
    watch(p, api, problems);
    return p;
  };
  const $in = (p) => (q) => p.locator(`#stardust-host ${q}`);
  // the Versions place: on the new toolbar, or today's button where the switch is off
  const mode = new WeakMap();
  const VERSIONS = (p) => (mode.get(p) ? '.nx-bar [data-n="versions"]' : '.bar .views');
  const bar = (p) => p.evaluate(() => window.__slNext.bar());
  const nx = (p, name) => p.evaluate((n) => window.__slNext[n](), name);
  const until = (p, fn, arg, what, s = 15) => p.waitForFunction(fn, arg, { timeout: T(s) }).catch(async () => {
    throw new Error(`${what}: ${j(await nx(p, 'versions').catch(() => null))}`);
  });
  const drawn = (p, q, props) => p.evaluate(([sel, ps]) => {
    const el = document.getElementById('stardust-host').shadowRoot.querySelector(sel);
    if (!el) throw new Error(`nothing drawn matches ${sel}`);
    const cs = getComputedStyle(el);
    return Object.fromEntries(ps.map((k) => [k, cs[k]]));
  }, [q, props]);
  const boxOf = (p, q) => p.evaluate((sel) => {
    const r = document.getElementById('stardust-host').shadowRoot.querySelector(sel).getBoundingClientRect();
    return { x: r.left, y: r.top, w: r.width, h: r.height };
  }, q);
  // how far two boxes are from each other (0 when they touch or overlap)
  const apart = (a, b) => Math.max(0, Math.max(a.x - (b.x + b.w), b.x - (a.x + a.w)), Math.max(a.y - (b.y + b.h), b.y - (a.y + a.h)));
  const shot = async (p, name) => {
    await p.screenshot({ path: path.join(OUT, `11a-${name}.png`) }).catch(() => {});
    if (process.env.NEXT_SHOTS) await p.screenshot({ path: path.join(process.env.NEXT_SHOTS, `11a-core-${name}.png`) }).catch(() => {});
  };
  // a request on a part, answered by the fake with a change
  const request = async (p, sel, text) => {
    const tid = await p.evaluate(([s, tx]) => window.__slAsk(document.querySelector(s), tx).then((t) => t.id), [sel, text]);
    await p.waitForFunction((id) => {
      const s = window.__stardustLive.state;
      return !s.working[id] && s.threads.find((t) => t.id === id)?.entries.some((e) => e.proposal);
    }, tid, { timeout: T(60) }).catch(() => {
      throw new Error(`"${text}" was not answered with a change`);
    });
    return tid;
  };
  // Versions open (the card, or today's menu), whatever was open before
  const menu = async (p) => {
    if (!(await $in(p)('.menu .vm').count())) await $in(p)(VERSIONS(p)).click();
    await $in(p)('.menu .vm').waitFor({ state: 'attached', timeout: T(5) });
  };
  const versions = async (p) => {
    await menu(p);
    return nx(p, 'versions');
  };
  const shut = async (p) => {
    if (await $in(p)('.menu').count()) await p.keyboard.press('Escape');
    await $in(p)('.menu').waitFor({ state: 'detached', timeout: T(5) });
  };
  // a press somewhere that is no control of Stardust's and no part of the page
  const press = (p) => p.evaluate(() => {
    document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true }));
  });
  // the page scrolled by so much; how far it went
  const scroll = (p, dy) => p.evaluate((d) => {
    const y0 = scrollY;
    scrollBy(0, d);
    return scrollY - y0;
  }, dy);
  // a press on a control of Stardust's, named when it cannot be pressed
  const tap = (p, q) => $in(p)(q).click({ timeout: T(8) }).catch((e) => {
    throw new Error(`${q} could not be pressed: ${String(e.message).split('\n')[0]}`);
  });
  // the calls of a page to the API, by route, with what was posted
  const calls = (p, api = API) => {
    const seen = [];
    p.on('request', (rq) => {
      const u = rq.url();
      if (u.startsWith(`${api}/api/`)) seen.push({ route: new URL(u).pathname.slice(5), body: rq.postData() || '' });
    });
    return seen;
  };
  // an answer of the API replaced once by a refusal in its own words
  const refuse = (p, route, error) => p.route(`**/api/${route}`, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ error }) }), { times: 1 });

  let page = null;
  let seen = null;
  let first = '';
  let saveOn = '';

  try {
    await step('Versions is a card: 460 px wide above the toolbar, on the ground; with nothing to save it has no head; Original is the open row, outlined', async () => {
      page = await tab();
      seen = calls(page);
      await open(page, `${API}/demo`);
      const v = await versions(page);
      if (!v.open || v.head || v.acts.length) throw new Error(`the card with nothing to save: ${j(v)}`);
      if (v.rows.length !== 1 || v.rows[0].id !== '' || v.rows[0].name !== 'Original' || v.rows[0].sub !== 'as designed' || !v.rows[0].on || v.rows[0].acts.length) throw new Error(`its rows: ${j(v.rows)}`);
      const tb = await boxOf(page, '.nx-bar');
      // (the ask stands above the toolbar: what is docked stands above the ask)
      const ask = await $in(page)('.nx-ask[data-at="bar"]').count() ? await boxOf(page, '.nx-ask[data-at="bar"]') : tb;
      const under = Math.min(ask.y, tb.y);
      if (Math.abs(v.box.w - 460) > 1) throw new Error(`the card is ${v.box.w} px wide`);
      if (v.box.y + v.box.h > under || under - (v.box.y + v.box.h) > 16) throw new Error(`the card is not just above the toolbar and its ask: ${j(v.box)} over ${j(ask)} and ${j(tb)}`);
      if (Math.abs(v.box.x + v.box.w / 2 - (tb.x + tb.w / 2)) > 1.5) throw new Error(`the card is not centred over the toolbar: ${j(v.box)} over ${j(tb)}`);
      if (!(await bar(page)).lit.includes('versions')) throw new Error('the Versions place is not lit while its card is open');
      const ground = await drawn(page, '.menu', ['backgroundColor']);
      if (ground.backgroundColor !== NAVY) throw new Error(`the card's ground: ${j(ground)}`);
      const ring = await drawn(page, '.menu .vr.nx-on', ['boxShadow']);
      if (!/rgb\(242, 169, 59\).*1\.5px inset/.test(ring.boxShadow)) throw new Error(`the open row's outline: ${j(ring)}`);
      if (!(await page.evaluate(() => window.__s11.card && window.__s11.menus === 1))) throw new Error(`the add-ons' hook versionsMenu was not given the card: ${j(await page.evaluate(() => window.__s11))}`);
      await shut(page);
      // just ask's move "versions" opens Versions through versionsMenu(): it opens this card, and answers as it did
      const moved = await page.evaluate(() => Promise.resolve(window.__slNext.move({ move: 'versions' })));
      const byMove = await nx(page, 'versions');
      if (moved !== true || !byMove.open || byMove.rows.length !== 1) throw new Error(`the move "versions": ${j(moved)} ${j(byMove)}`);
      await shut(page);
    });

    await step('a change: "Not saved yet · 1 part changed" and Save as new; after the save the head says so, no toast, nothing sent to a site; the new row has Rename and Copy link and nothing that saves to a site', async () => {
      await request(page, '.hero h1', 'Make the heading bolder');
      let v = await versions(page);
      if (v.head !== 'Not saved yet · 1 part changed' || j(v.acts) !== j(['Save as new'])) throw new Error(`the head with one change: ${j(v)}`);
      const filled = await drawn(page, '.menu .vh button:last-child', ['backgroundColor', 'color']);
      if (filled.backgroundColor !== WHITE || filled.color !== NAVY) throw new Error(`Save as new is not the filled button: ${j(filled)}`);
      await shot(page, 'versions-not-saved-dark');
      seen.length = 0;
      await $in(page)('.menu [data-vs="new"]').click();
      await until(page, (w) => window.__slNext.versions().head === w, SAVED, 'the head after a save');
      v = await nx(page, 'versions');
      const saves = seen.filter((c) => c.route === 'views/save');
      const out = seen.filter((c) => /eds|written|write|preview|push|site\/save/.test(c.route));
      if (saves.length !== 1 || out.length) throw new Error(`the calls of a save: ${j(seen.map((c) => c.route))}`);
      saveOn = saves[0].body;
      const toasts = await nx(page, 'toasts');
      if (toasts.some((t) => /^Saved/.test(t)) || await $in(page)('.toast').count()) throw new Error(`a save still raised a toast: ${j(toasts)}`);
      if (await $in(page)('.startwrap > *').count()) throw new Error('a card came by itself after the save');
      const row = v.rows[0];
      if (!row.id || !row.on || !row.name || j(row.acts) !== j(['Rename', 'Copy link']) || !/^1 change · /.test(row.sub)) throw new Error(`the saved version's row: ${j(v.rows)}`);
      const last = v.rows[v.rows.length - 1];
      if (v.rows.length !== 2 || last.id !== '' || last.on || last.acts.length) throw new Error(`Original closes the list: ${j(v.rows)}`);
      first = row.id;
      const hook = await page.evaluate(() => window.__s11.saved);
      if (j(hook) !== j([first])) throw new Error(`the add-ons' hook saved: ${j(hook)}`);
      const bold = await drawn(page, '.menu .vr.nx-on .vn', ['fontWeight']);
      if (Number(bold.fontWeight) < 600) throw new Error(`the open version's name is not bold: ${j(bold)}`);
      await sweep(page, 'with the versions card open');
      await shot(page, 'versions-saved-dark');
      // closed and opened again later: nothing to save, no head
      await shut(page);
      await page.waitForTimeout(4200);
      v = await versions(page);
      if (v.head) throw new Error(`the head long after the save: ${j(v.head)}`);
    });

    await step('Rename: the name is a field, the card is not drawn again while a name is typed, Enter keeps it; a refusal is said under the name, not in a toast, until Rename is pressed again', async () => {
      await versions(page);
      await $in(page)('.menu [data-nx-vers="rename"]').click();
      const field = $in(page)('.menu .vr input');
      await field.waitFor({ timeout: T(5) });
      await field.fill('Spr');
      await page.evaluate(() => window.__s11.kit.versions.redraw());
      await page.waitForTimeout(200);
      if ((await field.inputValue().catch(() => null)) !== 'Spr') throw new Error('the card was drawn again while a name was typed');
      await field.fill('Spring');
      await field.press('Enter');
      await until(page, () => window.__slNext.versions().rows[0]?.name === 'Spring', null, 'the name after Enter');
      // refused by the server
      await refuse(page, 'views/rename', 'That name is taken.');
      await $in(page)('.menu .vr.nx-on .vn').click();
      await field.waitFor({ timeout: T(5) });
      await field.fill('Summer');
      await field.press('Enter');
      await until(page, () => window.__slNext.notes().some((n) => n.at === 'versions:name'), null, 'the refusal under the name');
      let notes = await nx(page, 'notes');
      const n = notes.find((x) => x.at === 'versions:name');
      if (n.words !== 'That name is taken.' || apart(n.box, n.by) > 24) throw new Error(`the note: ${j(notes)}`);
      if ((await nx(page, 'toasts')).includes('That name is taken.')) throw new Error('the refusal was a toast');
      if ((await nx(page, 'versions')).rows[0].name !== 'Spring') throw new Error('a refused name was kept');
      await $in(page)('.menu [data-nx-vers="rename"]').click();
      await field.waitFor({ timeout: T(5) });
      await field.press('Escape');
      await until(page, () => window.__slNext.versions().open && !window.__slNext.notes().length, null, 'the note after Rename was pressed again');
      notes = await nx(page, 'notes');
      if (notes.length) throw new Error(`a note stayed: ${j(notes)}`);
      await shut(page);
    });

    await step('a save that fails is said beside Save and stays there, card closed and opened; the next save takes it away', async () => {
      await request(page, '.hero p', 'Make these words larger');
      let v = await versions(page);
      if (v.head !== 'Not saved yet · 1 part changed' || j(v.acts) !== j(['Save', 'Save as new'])) throw new Error(`the head on a saved version with one more change: ${j(v)}`);
      await refuse(page, 'views/save', 'The version could not be kept.');
      await $in(page)('.menu [data-vs="save"]').click();
      await until(page, () => window.__slNext.notes().some((n) => n.at === 'versions:save'), null, 'the failure beside Save');
      const said = async () => (await nx(page, 'notes')).find((x) => x.at === 'versions:save');
      let n = await said();
      if (n.words !== 'The version could not be kept.' || apart(n.box, n.by) > 24) throw new Error(`the note: ${j(n)}`);
      v = await nx(page, 'versions');
      if (j(v.acts) !== j(['Save', 'Save as new'])) throw new Error(`the buttons after a failure: ${j(v)}`);
      await shot(page, 'versions-note-dark');
      // longer than any toast lasts
      await page.waitForTimeout(6000);
      if (!(await said())) throw new Error('the note went by itself');
      await shut(page);
      await versions(page);
      if (!(await said())) throw new Error('the note was lost when the card closed');
      if ((await nx(page, 'toasts')).includes('The version could not be kept.')) throw new Error('the failure was a toast');
      // Save pressed while the name's field is open: the field gives way, the card is drawn again
      await $in(page)('.menu [data-nx-vers="rename"]').click();
      await $in(page)('.menu .vr input').waitFor({ timeout: T(5) });
      await $in(page)('.menu [data-vs="save"]').click();
      // (Save over a version the person named: the head says that name, not "named from what changed")
      await until(page, () => window.__slNext.versions().head === '✓ Saved “Spring”', null, 'the head after Save over a named version, pressed while its name was being typed');
      if (await $in(page)('.menu .vr input').count()) throw new Error('the name\'s field stayed after Save');
      if (await said()) throw new Error('the note stayed after a save that went');
      v = await nx(page, 'versions');
      if (v.rows.length !== 2 || v.rows[0].id !== first || !/^2 changes · /.test(v.rows[0].sub)) throw new Error(`Save wrote over the open version: ${j(v.rows)}`);
      await shut(page);
    });

    await step('a save that fails after the card was closed is said beside the Versions place, where it stays until Versions is pressed; the card then has it beside Save', async () => {
      await request(page, '.hero h1', 'Make the heading larger');
      await versions(page);
      // the server's refusal comes after the card is closed
      await page.route('**/api/views/save', async (r) => {
        await new Promise((ok) => setTimeout(ok, 700));
        await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ error: 'The version could not be kept.' }) });
      }, { times: 1 });
      await $in(page)('.menu [data-vs="save"]').click();
      await shut(page);
      await until(page, () => window.__slNext.notes().some((n) => n.at === 'bar:versions'), null, 'the failure beside the Versions place');
      const said = async () => (await nx(page, 'notes')).find((x) => x.at === 'bar:versions');
      const n = await said();
      if (n.words !== 'The version could not be kept.' || apart(n.box, n.by) > 24) throw new Error(`the note: ${j(n)}`);
      if ((await nx(page, 'versions')).open) throw new Error('the card opened by itself');
      await shot(page, 'versions-failed-closed-dark');
      // longer than a toast lasts, and a press elsewhere
      await page.waitForTimeout(6000);
      await press(page);
      if (!(await said())) throw new Error('the note went before it was read');
      if ((await nx(page, 'toasts')).includes('The version could not be kept.')) throw new Error('the failure was a toast');
      // Versions pressed: the note goes, and the card has the sentence beside Save
      const v = await versions(page);
      const notes = await nx(page, 'notes');
      if (!v.open || notes.length !== 1 || notes[0].at !== 'versions:save' || notes[0].words !== 'The version could not be kept.') throw new Error(`after Versions was pressed: ${j(notes)}`);
      await $in(page)('.menu [data-vs="save"]').click();
      await until(page, () => /^✓ Saved/.test(window.__slNext.versions().head), null, 'the head after the save that went');
      await shut(page);
    });

    await step('an add-on\'s act on a row, in words, wired by its hook; its note stands on the row; what is in a save, by part; Copy link', async () => {
      await page.evaluate(() => {
        window.__s11.row = true;
      });
      let v = await versions(page);
      if (j(v.rows[0].acts) !== j(['Rename', 'Copy link', 'Save to the site']) || !/^to the site · 3$/.test(v.rows[0].sub)) throw new Error(`the open row with an add-on: ${j(v.rows)}`);
      await $in(page)(`.menu [data-eds="${first}"]`).click();
      if (j(await page.evaluate(() => window.__s11.pressed)) !== j([first])) throw new Error('the add-on\'s button was not wired by its hook');
      // its note: given the row's element, it is the row's own line, there after the card is drawn again
      await page.evaluate((id) => {
        const k = window.__s11.kit;
        const row = document.getElementById('stardust-host').shadowRoot.querySelector(`.menu [data-v="${id}"]`).closest('.vr');
        k.note(row, 'Nothing in this version can be saved to the site yet.', { version: id });
        k.versions.redraw();
      }, first);
      let notes = await nx(page, 'notes');
      let n = notes.find((x) => x.at === 'versions:row');
      if (!n || n.words !== 'Nothing in this version can be saved to the site yet.' || apart(n.box, n.by) > 24) throw new Error(`the row's note: ${j(notes)}`);
      await shot(page, 'versions-addon-dark');
      await page.evaluate((id) => window.__s11.kit.note('versions:row', '', { version: id }), first);
      if ((await nx(page, 'notes')).length) throw new Error('the row\'s note stayed after it was taken away');
      // by its name, with the card closed: the card opens with it
      await shut(page);
      await page.evaluate((id) => window.__s11.kit.note('versions:row', 'A save of “Spring” is under way.', { version: id }), first);
      await $in(page)('.menu .vm.nx-vers').waitFor({ state: 'attached', timeout: T(5) });
      n = (await nx(page, 'notes')).find((x) => x.at === 'versions:row');
      if (!n || n.words !== 'A save of “Spring” is under way.') throw new Error('a row\'s note did not open the card');
      // the row pressed again: it goes
      await $in(page)(`.menu [data-v="${first}"] .sub`).click();
      await until(page, () => !window.__slNext.notes().length, null, 'the row\'s note after the row was pressed');
      // what is in the version: a line for each part, its name and its values
      const says = await page.evaluate((id) => {
        const k = window.__s11.kit;
        const view = k.state.views.find((x) => x.id === id);
        return { version: k.saveSays('version', { view }), page: k.saveSays('page', { path: '/spring', title: 'Spring' }), drafts: k.saveSays('drafts', { variants: Array.from({ length: 9 }, (_, i) => ({ title: `Variant ${i}`, description: 'x'.repeat(300) })) }) };
      }, first);
      if (says.version.length !== 2 || says.version.some((l) => !l.name || !l.what || l.name.length > 60 || l.what.length > 140)) throw new Error(`what is in the version: ${j(says.version)}`);
      if (j(says.page) !== j([{ name: '/spring', what: 'Spring' }])) throw new Error(`what is in a new page: ${j(says.page)}`);
      if (says.drafts.length !== 6 || says.drafts[0].what.length !== 140 || j(says.drafts[5]) !== j({ name: '', what: 'and 4 more' })) throw new Error(`nine variants: ${j(says.drafts)}`);
      // Copy link: the page's address with the version's id; a toast, one of those that stay
      await $in(page)('.menu [data-nx-vers="link"]').click();
      await until(page, () => window.__slNext.toasts().includes('The link is copied.'), null, 'the toast of Copy link');
      const copied = await page.evaluate(() => navigator.clipboard.readText().catch(() => ''));
      if (copied !== `${API}/demo#sl-version=${first}`) throw new Error(`what was copied: ${copied}`);
      // refused by the browser: the address beside the word, selected, until a press elsewhere
      await page.evaluate(() => {
        navigator.clipboard.writeText = () => Promise.reject(new Error('refused'));
      });
      await $in(page)('.menu [data-nx-vers="link"]').click();
      await until(page, (w) => window.__slNext.notes().some((x) => x.words === w), copied, 'the address beside Copy link');
      const sel = await page.evaluate(() => String(getSelection()));
      if (sel !== copied) throw new Error(`the address is not selected: "${sel}"`);
      await press(page);
      await until(page, () => !window.__slNext.notes().length, null, 'the address after a press elsewhere');
      await shut(page);
      await page.evaluate(() => {
        window.__s11.row = false;
      });
    });

    await step('a linked version that is gone: the card opens and says so at its head, no toast', async () => {
      await page.goto('about:blank');
      await open(page, `${API}/demo#sl-version=v_gone00000`);
      await $in(page)('.menu .vm.nx-vers').waitFor({ state: 'attached', timeout: T(10) });
      const notes = await nx(page, 'notes');
      if (notes.length !== 1 || notes[0].at !== 'versions:head' || notes[0].words !== 'That version is no longer on this page.') throw new Error(`the head's note: ${j(notes)}`);
      if ((await nx(page, 'toasts')).length) throw new Error(`a toast: ${j(await nx(page, 'toasts'))}`);
      // the card closed and opened again: it has been said
      await shut(page);
      await versions(page);
      if ((await nx(page, 'notes')).length) throw new Error('the head\'s note came back');
      await shut(page);
    });

    await step('the standing line: one set-up state at a time on the toolbar\'s line, the most blocking first, with its button, each until it ends, never a timer', async () => {
      const set = (fn, ...a) => page.evaluate(([f, args]) => window.__slNext.saving[f](...args), [fn, a]);
      // what the toolbar's line shows: its words, its tooltip, its one button
      const line = () => page.evaluate(() => {
        const root = document.getElementById('stardust-host').shadowRoot;
        const w = root.querySelector('.nx-bar .nx-say-w');
        const b = root.querySelector('.nx-bar .nx-say-b');
        const shown = w.getBoundingClientRect().width > 0;
        return { words: shown ? w.textContent.replace(/\s+/g, ' ').trim() : null, tip: w.title || '', button: b.hidden ? null : b.textContent, held: window.__slNext.setup()?.held || [] };
      });
      const rest = await line();
      if (rest.held.length || /⚠/.test(rest.words || '') || rest.button) throw new Error(`a state stands at rest: ${j(rest)}`);
      await set('github', 'no-source');
      let s = await line();
      if (s.words !== '⚠ Not following this site’s design system: no GitHub token' || !/no GitHub token was given/.test(s.tip) || s.button !== null) throw new Error(`no GitHub token: ${j(s)}`);
      await set('access', 'Stardust was not given this site: it works on this page until you leave it. The extension’s options give it (Site access).');
      s = await line();
      if (s.words !== '⚠ Stardust was not given this site' || s.button !== null || !/Site access/.test(s.tip) || j(s.held) !== j(['access', 'github'])) throw new Error(`the site not given: ${j(s)}`);
      await page.evaluate(() => {
        window.__s11.signed = 0;
        window.__slNext.saving.setup('signin', { html: '⚠ To save, sign in again', tip: 'To save, sign in again.', button: 'Sign in', run: () => { window.__s11.signed += 1; } });
        window.__slNext.saving.setup('usage', { html: 'This page collects no usage data' });
      });
      s = await line();
      if (s.words !== '⚠ To save, sign in again' || s.button !== 'Sign in' || j(s.held) !== j(['signin', 'access', 'github', 'usage'])) throw new Error(`signed out for a save: ${j(s)}`);
      // its button does the fix, once for a press
      await $in(page)('.nx-bar .nx-say-b').click();
      if ((await page.evaluate(() => window.__s11.signed)) !== 1) throw new Error('the line\'s button did not run the state\'s fix once');
      // a state under it said again in other words: the line keeps the most blocking one
      await set('github', 'token');
      s = await line();
      if (s.words !== '⚠ To save, sign in again' || j(s.held) !== j(['signin', 'access', 'github', 'usage'])) throw new Error(`a state under it said again: ${j(s)}`);
      // a key the line does not know, a state with no words: refused
      if (await set('setup', 'other', { html: 'x' }) || await set('setup', 'server', {})) throw new Error('a state the line does not know was kept');
      // longer than a toast or a passing line lasts; and what passes meanwhile does not take its place
      await page.evaluate(() => window.__slNext.bar.say('Opened “Original”', 1500));
      await page.waitForTimeout(6500);
      s = await line();
      if (s.words !== '⚠ To save, sign in again' || s.button !== 'Sign in') throw new Error(`the state went by itself: ${j(s)}`);
      // each ends, and the next in the order stands on the line
      const order = [];
      for (const k of ['signin', 'access', 'github', 'usage']) {
        await set('setupOff', k);
        order.push((await line()).words);
      }
      if (j(order.slice(0, 3)) !== j(['⚠ Stardust was not given this site', '⚠ GitHub no longer accepts the token', 'This page collects no usage data']) || /⚠|usage data/.test(order[3] || '')) throw new Error(`the line as the states end: ${j(order)}`);
      if ((await line()).button !== null) throw new Error('a button stayed on the line after the last state ended');
      // the same key in other words, then with another whole sentence: the line and its tooltip follow
      await set('github', 'token');
      const a = await line();
      await set('github', 'options');
      const b = await line();
      await set('github', 'note', 'The design folder could not be read: 404.');
      const c = await line();
      await set('github', 'note', 'The design folder could not be read: 403.');
      const d = await line();
      await set('setupOff', 'github');
      if (a.words !== '⚠ GitHub no longer accepts the token' || b.words !== 'Right-click the Stardust icon, Options, then GitHub' || b.button !== null) throw new Error(`the token's states: ${j([a, b])}`);
      if (c.words !== '⚠ Not following this site’s design system' || c.tip !== 'The design folder could not be read: 404.' || d.words !== c.words || d.tip !== 'The design folder could not be read: 403.') throw new Error(`the server's note as the tooltip: ${j([c, d])}`);
      // another piece's state on the line (the site as found has two): a set-up state that blocks stands before it, said again
      // too; the other's is kept and shows when this one ends; one that blocks nothing (usage) waits behind it
      await page.evaluate(() => window.__slNext.bar.stand('site', { html: 'The site as the browser reads it', tip: 'Not on Edge Delivery.' }));
      const order2 = [(await line()).words];
      await page.evaluate(() => window.__slNext.saving.setup('signin', { html: '⚠ To save, sign in again', button: 'Sign in', run: () => {} }));
      order2.push((await line()).words);
      await page.evaluate(() => window.__slNext.saving.setup('signin', { html: '⚠ To save, sign in again', button: 'Sign in', run: () => {} }));
      order2.push((await line()).words);
      await set('setupOff', 'signin');
      order2.push((await line()).words);
      await page.evaluate(() => window.__slNext.saving.setup('usage', { html: 'This page collects no usage data' }));
      order2.push((await line()).words);
      await page.evaluate(() => window.__slNext.bar.standOff('site'));
      order2.push((await line()).words);
      await set('setupOff', 'usage');
      if (j(order2) !== j(['The site as the browser reads it', '⚠ To save, sign in again', '⚠ To save, sign in again', 'The site as the browser reads it', 'The site as the browser reads it', 'This page collects no usage data'])) throw new Error(`with another piece's state on the line: ${j(order2)}`);
      const said = await nx(page, 'toasts');
      if (said.some((t) => /sign in again|not given this site|GitHub|usage data/.test(t))) throw new Error(`a state was a toast where the line can be read: ${j(said)}`);
    });

    await step('where the toolbar\'s line is folded away (700 px): a state is a toast with its button and a note at the mark with the same button, which stays; said again, it is a toast again; it goes when the state ends', async () => {
      const narrow = await tab();
      await narrow.setViewportSize({ width: 700, height: 800 });
      await open(narrow, `${API}/demo`);
      if (!(await bar(narrow)).folded) throw new Error('at 700 px the toolbar\'s line is not folded away');
      const refuse1 = () => narrow.evaluate(() => {
        window.__s11.signed = window.__s11.signed || 0;
        return window.__slNext.saving.setup('signin', { html: '⚠ To save, sign in again', tip: 'To save, sign in again: Stardust keeps your sign-in only while the browser is open.', button: 'Sign in', run: () => { window.__s11.signed += 1; } });
      });
      const toasts = async () => (await nx(narrow, 'toasts')).filter((t) => t === '⚠ To save, sign in again').length;
      const reach = async () => (await nx(narrow, 'notes')).find((x) => x.at === 'bar:setup');
      await refuse1();
      if ((await toasts()) !== 1) throw new Error(`the first refusal: ${j(await nx(narrow, 'toasts'))}`);
      let n = await reach();
      if (!n || n.words !== 'To save, sign in again' || apart(n.box, n.by) > 24) throw new Error(`the note at the mark: ${j(await nx(narrow, 'notes'))}`);
      await shot(narrow, 'setup-folded-dark');
      // the toast is gone; the state is still reachable
      await narrow.waitForTimeout(6500);
      if (await $in(narrow)('.toast').count()) throw new Error('the toast stayed');
      n = await reach();
      if (!n) throw new Error('with the toast gone nothing on screen says the state');
      // refused again: said again
      await refuse1();
      if ((await toasts()) !== 2) throw new Error(`a refusal that happens again is not said again: ${j(await nx(narrow, 'toasts'))}`);
      if (!(await $in(narrow)('.toast button').count())) throw new Error('the toast said again has no button');
      // the note's button does the fix; a press on the mark does not take the note away
      await $in(narrow)('.nx-note-at .nx-note-btn').click();
      if ((await narrow.evaluate(() => window.__s11.signed)) !== 1) throw new Error('the note\'s button did not run the fix');
      await $in(narrow)('.nx-bar [data-n="mark"]').click();
      await narrow.keyboard.press('Escape');
      if (!(await reach())) throw new Error('the note went at a press on the mark');
      // wide again: the line can be read, the note goes and the line has the state
      await narrow.setViewportSize({ width: 1440, height: 800 });
      await narrow.waitForFunction(() => !window.__slNext.bar().folded && !window.__slNext.notes().length && window.__slNext.bar().words === '⚠ To save, sign in again' && window.__slNext.bar().button === 'Sign in', null, { timeout: T(5) })
        .catch(async () => { throw new Error(`wide again: ${j(await bar(narrow))} ${j(await nx(narrow, 'notes'))}`); });
      await narrow.setViewportSize({ width: 700, height: 800 });
      await narrow.waitForFunction(() => window.__slNext.notes().some((x) => x.at === 'bar:setup'), null, { timeout: T(5) }).catch(() => { throw new Error('narrow again: the note did not come back'); });
      // the state ends: the note goes
      await narrow.evaluate(() => window.__slNext.saving.setupOff('signin'));
      if (await reach()) throw new Error('the note stayed after the state ended');
    });

    await step('a note beside a control: one for each place, within 24 px of it, there until that control is used again or what it speaks of changes; it follows its control', async () => {
      await page.evaluate(() => window.scrollTo(0, 0));
      const note = (at, words, o) => page.evaluate(([a, w, opt]) => {
        const el = typeof a === 'string' && a.startsWith('page:') ? document.querySelector(a.slice(5)) : a;
        const more = opt?.until ? { ...opt, until: () => !!window.__s11.changed } : opt;
        return window.__slNext.saving.note(el, w, more);
      }, [at, words, o || null]);
      const notes = () => nx(page, 'notes');
      await note('bar:versions', 'No split view: the window is too narrow.');
      await note('page:.hero h1', 'Could not keep this part: no picture of it.');
      let all = await notes();
      if (all.length !== 2 || all.some((n) => !n.box || !n.by || apart(n.box, n.by) > 24)) throw new Error(`two notes, each by its control: ${j(all)}`);
      const ink = await drawn(page, '.nx-note-at', ['color']);
      if (ink.color !== 'rgb(169, 179, 224)') throw new Error(`the note's ink: ${j(ink)}`);
      await shot(page, 'notes-dark');
      // longer than a note of five seconds, and a press elsewhere
      await page.waitForTimeout(5600);
      await press(page);
      await page.waitForTimeout(200);
      if ((await notes()).length !== 2) throw new Error(`a note went by itself or at a press elsewhere: ${j(await notes())}`);
      // the page scrolled: the part's note goes with the part, the toolbar's stays
      const before0 = (await notes()).find((n) => n.at.startsWith('h1'));
      if ((await scroll(page, 60)) !== 60) throw new Error('the page did not scroll');
      await page.waitForFunction((y) => { const n = window.__slNext.notes().find((x) => x.at.startsWith('h1')); return n && Math.abs(n.box.y - (y - 60)) <= 2; }, before0.box.y, { timeout: T(5) })
        .catch(async () => { throw new Error(`the note did not follow its part: ${j(await notes())} (it was at ${before0.box.y})`); });
      await scroll(page, -60);
      // the same place again: its words change, still one note there
      await note('bar:versions', 'No wall: the window is too narrow.');
      all = await notes();
      if (all.length !== 2 || !all.some((n) => n.words === 'No wall: the window is too narrow.')) throw new Error(`a place said again: ${j(all)}`);
      // its control used again: that note goes, the other stays
      await $in(page)(VERSIONS(page)).click();
      await shut(page);
      all = await notes();
      if (all.length !== 1 || !all[0].at.startsWith('h1')) throw new Error(`after the control was used again: ${j(all)}`);
      // no words: it goes
      await note('page:.hero h1', '');
      if ((await notes()).length) throw new Error('a note stayed after it was taken away');
      // until what it speaks of changes
      await note('page:.hero p', 'Could not keep this part: it is being changed.', { until: true });
      if ((await notes()).length !== 1) throw new Error('the note with a subject was not shown');
      await page.evaluate(() => {
        window.__s11.changed = true;
      });
      await scroll(page, 20);
      await page.waitForFunction(() => !window.__slNext.notes().length, null, { timeout: T(5) }).catch(() => { throw new Error('the note stayed after its subject changed'); });
      await scroll(page, -20);
      // a place on the page with no control: said there, gone at the next press
      await note({ x: 400, y: 300, w: 200, h: 40 }, 'Could not keep this part: the page did not answer.');
      all = await notes();
      if (all.length !== 1 || all[0].at !== '' || apart(all[0].box, { x: 400, y: 300, w: 200, h: 40 }) > 24) throw new Error(`a note at a place: ${j(all)}`);
      await press(page);
      await page.waitForFunction(() => !window.__slNext.notes().length, null, { timeout: T(5) }).catch(() => { throw new Error('the note at a place stayed after a press'); });
      // through the kit, as an add-on says it; and the line, which is not a note
      await page.evaluate(() => window.__s11.kit.note(document.querySelector('.hero h1'), 'No image in this part.'));
      all = await notes();
      if (all.length !== 1 || all[0].words !== 'No image in this part.') throw new Error(`the kit's note: ${j(all)}`);
      await page.evaluate(() => window.__s11.kit.note(document.querySelector('.hero h1'), ''));
      const none = await nx(page, 'toasts');
      if (none.some((t) => /Could not keep|No split view|No wall|No image/.test(t))) throw new Error(`a note was a toast: ${j(none)}`);
    });

    await step('a reference\'s tile: what was read of it is one line under its name, put back each time the tiles are drawn; a note by the tile\'s name stands beside it', async () => {
      // (the smoke's server keeps the references off: the tiles are put where the gallery draws them)
      const tiles = () => page.evaluate(() => {
        const w = document.getElementById('stardust-host').shadowRoot.querySelector('.galwrap');
        w.innerHTML = '<div class="gal" style="left:400px;top:300px;bottom:auto;transform:none"><div class="gr"><div class="gt" data-gm="ref_smoke1"><i class="gi"></i><span>A quiet header</span><i class="gx">×</i></div><div class="gt" data-gm="ref_smoke2"><i class="gi"></i><span>A loud footer</span><i class="gx">×</i></div></div></div>';
        return new Promise((ok) => setTimeout(() => ok([...w.querySelectorAll('.gt')].map((t) => [...t.querySelectorAll('span')].map((x) => `${x.className}:${x.textContent}`))), 60));
      });
      await page.evaluate(() => window.__slNext.saving.refSaid('ref_smoke1', 'Picture only: the site no longer shows it'));
      // (kept with the gallery closed: no tile is drawn, so the toolbar's line says it once)
      if ((await bar(page)).words !== 'Picture only: the site no longer shows it') throw new Error(`with no tile drawn the line says: ${j((await bar(page)).words)}`);
      const want = [[':A quiet header', 'nx-ref-said:Picture only: the site no longer shows it'], [':A loud footer']];
      if (j(await tiles()) !== j(want)) throw new Error(`the tile's line: ${j(await tiles())}`);
      if (j(await tiles()) !== j(want)) throw new Error('the line was not put back when the tiles were drawn again');
      await page.evaluate(() => window.__slNext.saving.note('ref:ref_smoke2', 'This reference has no page to open.'));
      let n = (await nx(page, 'notes')).find((x) => x.at === 'ref:ref_smoke2');
      if (!n || apart(n.box, n.by) > 24) throw new Error(`the note beside the tile: ${j(await nx(page, 'notes'))}`);
      await shot(page, 'references-dark');
      // the tiles drawn again: the note finds its tile again; the tile gone: the note goes
      await tiles();
      // (what is docked is placed again over the toolbar: the note goes with its tile at the next draw)
      await page.waitForTimeout(400);
      await scroll(page, 10);
      await page.waitForFunction(() => {
        const x = window.__slNext.notes().find((y) => y.at === 'ref:ref_smoke2');
        if (!x || !x.by) return false;
        const d = Math.max(0, Math.max(x.box.x - (x.by.x + x.by.w), x.by.x - (x.box.x + x.box.w)), Math.max(x.box.y - (x.by.y + x.by.h), x.by.y - (x.box.y + x.box.h)));
        return d <= 24;
      }, null, { timeout: T(5) }).catch(async () => { throw new Error(`the note after the tiles were drawn again: ${j(await nx(page, 'notes'))}`); });
      await page.evaluate(() => {
        document.getElementById('stardust-host').shadowRoot.querySelector('.galwrap').innerHTML = '';
      });
      await scroll(page, -10);
      await page.waitForFunction(() => !window.__slNext.notes().length, null, { timeout: T(5) }).catch(() => { throw new Error('the note stayed after its tile was gone'); });
      if ((await nx(page, 'toasts')).some((t) => /Picture only|no page to open/.test(t))) throw new Error('a toast was raised');
      // with its tile drawn the line is not used for it
      await tiles();
      await page.evaluate(() => window.__slNext.saving.refSaid('ref_smoke2', 'From the site: A loud footer'));
      if ((await bar(page)).words === 'From the site: A loud footer') throw new Error('the line said what the tile says');
      await page.evaluate(() => {
        document.getElementById('stardust-host').shadowRoot.querySelector('.galwrap').innerHTML = '';
      });
    });

    await step('the card that frames a save card: 460 px wide on the ground, centred over the toolbar, its frame inside it; "Details" folds a result\'s paths away', async () => {
      await page.evaluate(() => {
        window.__s11.kit.startCard('<iframe class="slcf" title="Confirm the save" srcdoc="<p>Save this version to the site?</p>"></iframe>');
      });
      await $in(page)('.startwrap .start .slcf').waitFor({ timeout: T(5) });
      const card = await boxOf(page, '.startwrap .start');
      const frame = await boxOf(page, '.startwrap .start .slcf');
      const tb = await boxOf(page, '.nx-bar');
      if (Math.abs(card.w - 460) > 1) throw new Error(`the framing card is ${card.w} px wide`);
      if (Math.abs(card.x + card.w / 2 - (tb.x + tb.w / 2)) > 1.5) throw new Error(`it is not centred over the toolbar: ${j(card)} over ${j(tb)}`);
      if (frame.x < card.x || frame.x + frame.w > card.x + card.w + 0.5) throw new Error(`the frame stands out of its card: ${j(frame)} in ${j(card)}`);
      const ground = await drawn(page, '.startwrap .start', ['backgroundColor']);
      if (ground.backgroundColor !== NAVY) throw new Error(`its ground: ${j(ground)}`);
      await shot(page, 'save-card-frame-dark');
      await page.evaluate(() => window.__s11.kit.startCard(''));
      // "Details": the quiet word, and what it unfolds, as text
      const d = await page.evaluate(() => {
        const html = window.__slNext.saving.details(['The branch sl-spring', { html: '<a href="/x">its pull request</a>' }, '<b>not markup</b>']);
        window.__s11.kit.startCard(`<p>Saved for the developers: Spring.</p>${html}`);
        const root = document.getElementById('stardust-host').shadowRoot;
        const b = root.querySelector('.start .nx-details-more');
        const fold = root.querySelector('.start .nx-details-in');
        const was = { word: b.textContent, hidden: fold.hidden, shown: getComputedStyle(fold).display };
        b.click();
        const open = { word: b.textContent, hidden: fold.hidden, text: fold.textContent, links: fold.querySelectorAll('a').length, bold: fold.querySelectorAll('b').length };
        b.click();
        return { was, open, shut: { word: b.textContent, hidden: fold.hidden }, none: window.__slNext.saving.details([]) };
      });
      if (j(d.was) !== j({ word: 'Details', hidden: true, shown: 'none' }) || d.open.word !== 'Hide details' || d.open.hidden || d.open.text !== 'The branch sl-springits pull request<b>not markup</b>' || d.open.links !== 1 || d.open.bold !== 0 || j(d.shut) !== j({ word: 'Details', hidden: true }) || d.none !== '') throw new Error(`Details: ${j(d)}`);
      await page.evaluate(() => window.__s11.kit.startCard(''));
      // what happened, on the toolbar's line (a toast until the toolbar is built): one verb for each place a save goes
      const lines = await page.evaluate(() => {
        const s = window.__slNext.saving;
        return [s.saved('site', 'Regulars · desktop'), s.saved('developers', 'The Tailfin Cut'), s.saved('page', 'Easier to scan'), s.saved('elsewhere', 'x')];
      });
      if (j(lines) !== j([true, true, true, false])) throw new Error(`the passing line: ${j(lines)}`);
    });

    await step('the light theme: the card on white, the open row\'s outline and the note in their light values', async () => {
      const light = await tab({ theme: 'light' });
      await open(light, `${API}/demo`);
      await request(light, '.hero h1', 'Make the heading bolder');
      await $in(light)(VERSIONS(light)).click();
      await $in(light)('.menu [data-vs="new"]').click();
      await until(light, (w) => window.__slNext.versions().head === w, SAVED, 'the head after a save, in light');
      const ground = await drawn(light, '.menu', ['backgroundColor']);
      const ring = await drawn(light, '.menu .vr.nx-on', ['boxShadow']);
      const filledHead = await drawn(light, '.menu .vh span', ['color']);
      if (ground.backgroundColor !== WHITE || !/rgb\(166, 109, 0\)/.test(ring.boxShadow) || filledHead.color !== 'rgb(29, 29, 31)') throw new Error(`the card in light: ${j({ ground, ring, filledHead })}`);
      await sweep(light, 'with the versions card open, in light');
      await shot(light, 'versions-saved-light');
      await light.evaluate(() => {
        const s = window.__slNext.saving;
        s.note('versions:row', 'That redesign is no longer stored.', { version: window.__stardustLive.state.viewId });
        s.note(document.querySelector('.hero h1'), 'Could not keep this part: no picture of it.');
      });
      const inks = [await drawn(light, '.menu .nx-vers-note', ['color']), await drawn(light, '.nx-note-at', ['color', 'backgroundColor'])];
      if (inks[0].color !== 'rgb(99, 99, 107)' || inks[1].color !== 'rgb(99, 99, 107)' || inks[1].backgroundColor !== WHITE) throw new Error(`the notes in light: ${j(inks)}`);
      await sweep(light, 'with a note on a row and one beside a part, in light');
      await shot(light, 'versions-note-light');
      await light.evaluate(() => window.__s11.kit.startCard('<iframe class="slcf" title="Confirm the save" srcdoc="<p>Save this version to the site?</p>"></iframe>'));
      await $in(light)('.startwrap .start .slcf').waitFor({ timeout: T(5) });
      const card = await drawn(light, '.startwrap .start', ['backgroundColor', 'width']);
      if (card.backgroundColor !== WHITE || card.width !== '460px') throw new Error(`the framing card in light: ${j(card)}`);
      await shot(light, 'save-card-frame-light');
    });

    await step('at a draft shown at full size Versions does not open: one sentence on the toolbar\'s line, said once, whoever asks for the card', async () => {
      const WHY = 'Versions are the page\'s. Step out of the draft to open or save one.';
      const d = await tab({ space: PAGES_SPACE });
      await open(d, `${API}/blocks?sl-draft=vs_aaaaa1:quote-first`);
      await d.waitForFunction(() => window.__slNext.where?.()?.view === 'draft' || /draft/i.test(JSON.stringify(window.__slNext.where?.() || {})), null, { timeout: T(15) }).catch(async () => { throw new Error(`the draft did not show: ${j(await d.evaluate(() => window.__slNext.where?.()))}`); });
      const state = () => d.evaluate(() => ({ card: !!document.getElementById('stardust-host').shadowRoot.querySelector('.menu'), line: window.__slNext.bar().words, notes: window.__slNext.notes().map((n) => n.words), toasts: window.__slNext.toasts() }));
      await $in(d)(VERSIONS(d)).click();
      await d.waitForFunction((w) => window.__slNext.bar().words === w, WHY, { timeout: T(5) }).catch(async () => { throw new Error(`Versions pressed at a draft: ${j(await state())}`); });
      let s = await state();
      if (s.card || s.notes.length || s.toasts.includes(WHY)) throw new Error(`said more than once, or the card opened: ${j(s)}`);
      // a sentence for the card's head, and one for a row: the card stays shut, the same sentence, nothing beside it
      await d.evaluate(() => {
        window.__slNext.saving.note('versions:head', 'That version is no longer on this page.');
        window.__slNext.saving.note('versions:row', 'That redesign is no longer stored.', { version: 'v_none' });
        window.__s11.kit.versions.redraw();
      });
      s = await state();
      if (s.card || s.line !== WHY || s.notes.length || s.toasts.includes(WHY)) throw new Error(`a note that opens the card, at a draft: ${j(s)}`);
    });

    await step('the toasts that stay: every toast the served overlay still raises with no word of the switch on its statement is one that stays, or another piece\'s', async () => {
      const text = await (await fetch(`${API}/overlay.js`)).text();
      // every call of toast(: not its own definition, not a name in a list (the kit's), not a property (toast.t)
      const found = [];
      const re = /(?<![.\w$])toast\(/g;
      for (let m = re.exec(text); m; m = re.exec(text)) {
        const lineStart = text.lastIndexOf('\n', m.index) + 1;
        const lineEnd = text.indexOf('\n', m.index);
        const line = text.slice(lineStart, lineEnd < 0 ? undefined : lineEnd);
        if (/^\s*(\/\/|\*|\/\*)/.test(line)) continue;
        // its statement: from the last "; " (or the line's start) before the call
        const from = Math.max(lineStart, text.lastIndexOf('; ', m.index) + 2);
        const lead = text.slice(from, m.index);
        const call = text.slice(m.index, Math.min(text.length, m.index + 160));
        found.push({ lead, call, seam: /\bNEXT\b/.test(lead) });
      }
      if (found.length < 60) throw new Error(`only ${found.length} calls of toast( were found`);
      const has = (f, w) => `${f.lead}${f.call}`.includes(w);
      const plain = found.filter((f) => !f.seam);
      // each toast that stays is there, with no seam
      const missing = STAY.filter((w) => !plain.some((f) => has(f, w)));
      if (missing.length) throw new Error(`a toast that stays is gone, or has a seam: ${j(missing)}`);
      // each toast of this step's first part has a seam, and none of them is left without one
      const bare = [...MINE, ...BOARDS].filter((w) => plain.some((f) => has(f, w)));
      if (bare.length) throw new Error(`a toast of this step has no seam: ${j(bare)}`);
      const lost = [...MINE, ...BOARDS].filter((w) => !found.some((f) => f.seam && has(f, w)));
      if (lost.length) throw new Error(`a toast of this step is not in the file any more (the switch off needs it): ${j(lost)}`);
      const handed = HANDED.filter((w) => !plain.some((f) => has(f, w)));
      if (handed.length) throw new Error(`not found: ${j(handed)}`);
      // what is left is counted: a toast added without a seam is seen
      const rest = plain.filter((f) => ![...STAY, ...HANDED].some((w) => has(f, w)));
      console.log(`    toast(: ${found.length} calls; ${found.length - plain.length} with a seam, ${plain.length - rest.length} that stay or are handed over, ${rest.length} left to other pieces`);
      if (rest.length !== REST) throw new Error(`${rest.length} toasts have no seam and are not among those that stay, and this file says ${REST}. More: a toast was added without a seam. Fewer: a piece gave some a seam, or took them out; set REST to the new count in the same commit. The last three: ${j(rest.slice(-3).map((f) => f.call.slice(0, 60)))}`);
    });

    await step('with the switch off: today\'s versions menu, today\'s toasts, and a save writes what it wrote', async () => {
      const off = await tab({ api: API_OFF, ui: null });
      const sent = calls(off, API_OFF);
      await open(off, `${API_OFF}/demo`);
      if (await off.evaluate(() => typeof window.__slNext !== 'undefined')) throw new Error('window.__slNext is there with the switch off');
      await request(off, '.hero h1', 'Make the heading bolder');
      await menu(off);
      const today = () => off.evaluate(() => {
        const m = document.getElementById('stardust-host').shadowRoot.querySelector('.menu');
        const t = (el) => (el ? el.textContent.replace(/\s+/g, ' ').trim() : '');
        return { card: !!m.querySelector('.nx-vers'), head: t(m.querySelector('.vh span')), acts: [...m.querySelectorAll('.vh button')].map(t), wide: Math.round(m.getBoundingClientRect().width - m.getRootNode().querySelector('.bar').getBoundingClientRect().width),
          rows: [...m.querySelectorAll('.vr')].map((r) => ({ id: r.querySelector('[data-v]').dataset.v, on: r.querySelector('[data-v]').classList.contains('on'), more: r.querySelectorAll('button').length - 1, outline: r.classList.contains('nx-on') })) };
      });
      let m = await today();
      if (m.card || m.head !== 'Edited since Original' || j(m.acts) !== j(['Save as new']) || m.wide !== 0 || j(m.rows) !== j([{ id: '', on: true, more: 0, outline: false }])) throw new Error(`today's menu with one change: ${j(m)}`);
      await tap(off, '.menu [data-vs="new"]');
      const toast = $in(off)('.toast');
      await toast.waitFor({ timeout: T(15) });
      const said = await toast.textContent();
      if (!/^Saved as “.+”\.$/.test(said)) throw new Error(`today's toast after a save: "${said}"`);
      await off.waitForFunction(() => document.getElementById('stardust-host').shadowRoot.querySelectorAll('.menu .vr').length === 2, null, { timeout: T(10) });
      m = await today();
      // today's order: Original first, then the versions; the open one ticked, no outline, no words to rename or copy; as wide as the toolbar
      if (m.card || m.head || m.rows.length !== 2 || m.rows[0].id !== '' || m.rows[0].on || !m.rows[1].on || m.rows.some((r) => r.more || r.outline)) throw new Error(`today's menu after the save: ${j(m)}`);
      const saves = sent.filter((c) => c.route === 'views/save');
      if (saves.length !== 1) throw new Error(`the calls of today's save: ${j(sent.map((c) => c.route))}`);
      // the same request saved in the two interfaces: the same call, but for the ids the server gave each change
      const shape = (body) => {
        const b = JSON.parse(body);
        return j({ keys: Object.keys(b), viewId: b.viewId, runId: b.runId, patches: b.patches.map((p) => ({ keys: Object.keys(p), ops: p.ops })) });
      };
      if (shape(saves[0].body) !== shape(saveOn)) throw new Error(`a save writes ${shape(saveOn)} with the switch on and ${shape(saves[0].body)} with it off`);
      // a failure and a refused name: toasts, as today
      await shut(off);
      await request(off, '.hero p', 'Make these words larger');
      await refuse(off, 'views/save', 'The version could not be kept.');
      await menu(off);
      await tap(off, '.menu [data-vs="save"]');
      await off.waitForFunction(() => document.getElementById('stardust-host').shadowRoot.querySelector('.toast')?.textContent === 'The version could not be kept.', null, { timeout: T(10) })
        .catch(() => { throw new Error('today\'s toast for a save that failed did not come'); });
      await refuse(off, 'views/rename', 'That name is taken.');
      await menu(off);
      await tap(off, '.menu [data-v].on .vn');
      await $in(off)('.menu .vr input').fill('Summer');
      await $in(off)('.menu .vr input').press('Enter');
      await off.waitForFunction(() => document.getElementById('stardust-host').shadowRoot.querySelector('.toast')?.textContent === 'That name is taken.', null, { timeout: T(10) })
        .catch(() => { throw new Error('today\'s toast for a refused name did not come'); });
      // the kit: a note is a toast, and nothing says what is in a save
      const kit = await off.evaluate(() => {
        const k = window.__s11.kit;
        k.note(document.querySelector('.hero h1'), 'No image in this part.');
        const root = document.getElementById('stardust-host').shadowRoot;
        return { next: k.next, toast: root.querySelector('.toast')?.textContent, notes: root.querySelectorAll('.nx-note-at, .nx-vers-note').length, says: k.saveSays('version', {}) };
      });
      if (kit.next !== false || kit.toast !== 'No image in this part.' || kit.notes || j(kit.says) !== '[]') throw new Error(`the kit with the switch off: ${j(kit)}`);
      // a linked version that is gone: today's toast
      await off.goto('about:blank');
      await open(off, `${API_OFF}/demo#sl-version=v_gone00000`);
      await off.waitForFunction(() => document.getElementById('stardust-host').shadowRoot.querySelector('.toast')?.textContent === 'That version is no longer on this page.', null, { timeout: T(10) })
        .catch(() => { throw new Error('today\'s toast for a linked version that is gone did not come'); });
      if (await $in(off)('.menu').count()) throw new Error('a menu opened by itself with the switch off');
    });
  } finally {
    for (const c of made) await c.close().catch(() => {});
  }
}
