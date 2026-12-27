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
// The boards' conversation (step 6), for the files of next.d/ that check it: a page with its runs on the server, whose requests to the model the
// test answers itself, line by line (x.live()), and the threads and sets a run leaves (RUN).
import { SEEDED } from './seed-pages.mjs';

export const must = (ok, words, seen) => { if (!ok) throw new Error(`${words}: ${JSON.stringify(seen)}`); };
export const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
export const sse = (...evs) => ({ contentType: 'text/event-stream', body: evs.map((e) => `data: ${JSON.stringify(e)}\n\n`).join('') });
export const FIELD = '.nx-ask textarea';
export const [QUOTE, SHORT, WIDE] = ['quote-first', 'short', 'wide-only'].map((s) => `variant:/blocks/variants/set-aaaaa1/${s}`);
export const BOLDER = `variant:${SEEDED.bolder}`;

// a request to the server that goes on until the test ends it: said line by line (window.t_live[route]), never by a model
const lives = () => {
  window.t_live = {};
  const real = window.fetch;
  window.fetch = function f(url, o) {
    const route = ['variants/make', 'page/new', 'page/change'].find((r) => String(url?.url || url).includes(`/api/${r}`));
    if (!route) return real.call(this, url, o);
    let to = null;
    const body = new ReadableStream({ start: (c) => { to = c; } });
    const l = window.t_live[route] = { n: (window.t_live[route]?.n || 0) + 1, body: JSON.parse(o.body), say: (...evs) => evs.forEach((e) => to.enqueue(new TextEncoder().encode(`data: ${JSON.stringify(e)}\n\n`))), end: () => { to.close(); l.ended = true; }, lose: () => { to.error(new TypeError('network error')); l.ended = true; } };
    return Promise.resolve(new Response(body, { headers: { 'content-type': 'text/event-stream' } }));
  };
};

export const boardKit = (h) => {
  const { T } = h;
  let on = null;
  const step = (label, fn) => h.step(label, async () => { try { await fn(); } catch (e) { await on?.page.screenshot({ path: `${h.OUT}/06b-failed-${label.slice(0, 24).replace(/\W+/g, '-')}.png` }).catch(() => {}); throw e; } });
  const up = async (where, { space = '', data = null, ...more } = {}) => {
    const x = await h.open(more);
    on = x;
    await x.ctx.addInitScript((s) => { try { localStorage.setItem('sl:seen', '1'); if (s) localStorage.setItem('sl:space', s); } catch {} }, space);
    await x.ctx.addInitScript(lives);
    await x.ctx.addInitScript(() => addEventListener('DOMContentLoaded', () => { if (!document.querySelector('main > .section')) document.querySelector('main')?.firstElementChild?.classList.add('section'); }));
    await x.ctx.route('**/api/variants/data', (r) => r.fulfill(sse({ type: 'result' })));
    x.act = (act) => x.ctx.route('**/api/ask/route', (r) => r.fulfill({ json: { act: { ...act, text: r.request().postDataJSON().text } } }));
    // what the server holds besides its seed: runs and their sets, put there by the test as they end
    const w = x.world = { threads: [], sets: [], gone: [], saved: {} };
    const add = (l, more) => [...(l || []).filter((y) => !more.some((z) => z.id === y.id)), ...more];
    const patched = (url, fn) => x.ctx.route(url, async (r) => {
      const a = await r.fetch().catch(() => null);
      if (!a) return r.abort().catch(() => {});
      const json = await a.json().catch(() => ({}));
      return r.fulfill({ response: a, json: fn(json, r.request()) }).catch(() => {});
    });
    await patched('**/api/identify*', (j) => (j.page ? { ...j, threads: add(j.threads, w.threads) } : j));
    await patched(/\/api\/threads\?/, (j) => ({ ...j, threads: add(j.threads, w.threads) }));
    let held = [];
    const there = (l) => l.map((y) => ({ ...y, variants: y.variants.filter((v) => !w.gone.includes(`${y.id}/${v.slug}`)).map((v) => (w.saved[`${y.id}/${v.slug}`] ? { ...v, draft: false, url: w.saved[`${y.id}/${v.slug}`] } : v)) }));
    x.sets = () => there(held);
    await patched(/\/api\/variants\?/, (j) => { held = add(j.sets, w.sets); return { ...j, sets: there(held) }; });
    // (a draft discarded: the server's answer, its seed left as it is)
    await x.ctx.route('**/api/variants/remove', (r) => { const b = r.request().postDataJSON(); w.gone.push(`${b.setId}/${b.slug}`); return r.fulfill({ json: { ok: true, sets: there(held), ...(w.week ? { back: `variant:${b.setId}:${b.slug}` } : {}) } }); });
    // (w.week: the server keeps what was taken away, and puts it back)
    const kept = () => w.gone.map((g) => { const [set, slug] = g.split('/'); return { id: `variant:${set}:${slug}`, kind: 'variant', title: held.find((y) => y.id === set)?.variants.find((v) => v.slug === slug)?.title || slug, at: new Date().toISOString() }; });
    await x.ctx.route('**/api/removed', (r) => (w.week ? r.fulfill({ json: { removed: kept() } }) : r.fallback()));
    await x.ctx.route('**/api/removed/back', (r) => { const [, set, slug] = r.request().postDataJSON().id.split(':'); w.gone = w.gone.filter((g) => g !== `${set}/${slug}`); const v = held.find((y) => y.id === set)?.variants.find((y) => y.slug === slug); return r.fulfill({ json: { sets: there(held), id: `variant:${v?.path}`, removed: kept() } }); });
    await x.ctx.route('**/api/variants/doc*', (r) => { const b = r.request().postDataJSON(); const v = w.sets.find((y) => y.id === b.setId)?.variants.find((y) => y.slug === b.slug); return v ? r.fulfill({ json: { html: '<body><main><div><h2>Made</h2><p>Its words.</p></div></main></body>', variant: v, made: null } }) : r.fallback(); });
    if (data) await data(x);
    x.until = (fn, arg, s = 20) => x.page.waitForFunction(fn, arg, { timeout: T(s) }).catch((e) => { throw new Error(`${String(e.message).split('\n')[0]} waiting for ${String(fn).slice(0, 220)}`); });
    x.nx = (what, arg) => x.page.evaluate(([w, a]) => window.__slNext[w](a), [what, arg]);
    x.key = (k) => x.page.keyboard.press(k);
    x.words = () => x.$(FIELD).inputValue();
    x.ask = async (words) => { await x.$(FIELD).fill(words); await x.$(FIELD).press('Enter'); };
    x.frame = (id) => x.page.locator(`.sl-bd-node[data-id="${id}"]`);
    // (a frame that stands under the panel, or out of the window: the board is moved first, as a person does)
    x.pick = async (id) => {
      const l = await x.frame(id).locator('.sl-bd-lbl .name').boundingBox();
      if (!l || l.x < 60 || l.x > 760) { await x.page.mouse.move(640, 560); await x.page.mouse.wheel((l?.x || 0) - 420, 0); }
      await x.frame(id).locator('.sl-bd-lbl .name').click();
      await x.until((i) => window.__slNext.board().sel === i, id);
    };
    x.board = async () => { await x.until(() => window.__slNext.where?.()?.view === 'board' && !window.__slNext.moving() && window.__slNext.board().frames.length); };
    x.card = (id) => x.page.evaluate((i) => window.__slNext.panel().cards.find((c) => c.id === i) || null, id);
    x.open = async () => { if (!(await x.nx('panel')).open) { await x.key('c'); await x.until(() => window.__slNext.panel().open); } };
    x.live = (route = 'variants/make') => ({
      up: () => x.until((r) => window.t_live[r] && !window.t_live[r].ended, route),
      body: () => x.page.evaluate((r) => window.t_live[r].body, route),
      say: (...evs) => x.page.evaluate(([r, l]) => window.t_live[r].say(...l), [route, evs]),
      end: () => x.page.evaluate((r) => window.t_live[r].end(), route),
      lose: () => x.page.evaluate((r) => window.t_live[r].lose(), route) });
    await x.visit(where);
    return x;
  };

  // what a run of variants says, event by event, and the set it leaves (the server's own answers with this run added: x.world)
  const RUN = (id, text, { names = ['One', 'Two', 'Three'], output = '', group = null, doc = {}, setMore = {}, only = names.length } = {}) => {
    const at = new Date().toISOString();
    const slug = (n) => n.toLowerCase().replace(/\W+/g, '-');
    const path = (n) => `/drafts/stardust/blocks/variants/set-${id}/${slug(n)}`;
    const thread = { id: `t_${id}`, kind: 'designer', selector: 'main', offset: { x: 0.5, y: 0 }, label: 'Variants of this page', title: 'Variants of this page', createdAt: at, variants: { setId: `vs_${id}`, ...(output ? { output } : {}), ...(group ? { group } : {}) }, engine: { conv: 1, sub: 1, at }, entries: [{ id: `e_${id}`, author: 'designer', text, at }] };
    const plans = { id: `e_${id}p`, author: 'stardust', text: 'The plan', at, plans: { items: names.map((n) => ({ slug: slug(n), title: n, intent: `${n} says what it is for.`, changes: [{ kind: 'structure', what: `the opening of ${n} first` }, { kind: 'content', what: 'shorter words', choice: true }] })) } };
    const made = names.slice(0, only).map((n) => ({ id: `e_${id}_${slug(n)}`, author: 'stardust', text: n, at, variant: { setId: `vs_${id}`, path: path(n), slug: slug(n), title: n, intent: `${n} says what it is for.`, audience: 'Everyone', plan: '', html: '<body><main><div><h2>Made</h2></div></main></body>' } }));
    const set = { id: `vs_${id}`, folder: `/drafts/stardust/blocks/variants/set-${id}`, at, threadId: thread.id, ...(output ? { output } : {}), doc: { kind: 'variants', path: '/blocks', ...doc }, followUp: text, made: { looks: [], blocks: [] }, variants: made.map(({ variant: { html, plan, setId, ...v } }) => ({ ...v, draft: true, cites: ['f1', 'f2'], answers: 'Fewer leave early.', changes: [{ kind: 'structure', what: 'the opening first' }, { kind: 'content', what: 'shorter words', choice: true }] })), probes: made.length ? { [made[0].variant.path]: [{ id: 'm1', label: 'the clicks that go nowhere', now: 0.25 }] } : {}, findings: [{ id: 'f1', says: 'Of 1,000 visits, 62% leave before the second section.' }, { id: 'f2', says: 'The card is pressed 140 times and goes nowhere.' }, { id: 'f3', says: 'Not cited.' }], data: { facts: { days: 30 } }, ...setMore };
    return { thread, plans, made, set, done: () => ({ ...thread, engine: { ...thread.engine, done: true }, entries: [...thread.entries, plans, ...made] }) };
  };
  return { step, up, RUN };
};
