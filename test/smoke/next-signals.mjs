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
// What the signals' files share: a page with known visits (07b-signals.server.mjs), the server's answers about it, and one reader of what is drawn.
// Nothing here may reach a model: every route that does is counted (x.model).
import { boardKit, must, same, sse, FIELD } from './next-board.mjs';

export { must, same, sse, FIELD };
const LINE = '  /* ---------- next: the ground ---------- (docs/NEXT.md) */\n';
export const LEFT = 'left without a click';
const sec = (at, block, text, selector, saw, most, clicked, more = {}) => ({ at, block, text, selector, saw, most, clicked, ...more });
export const S5 = ['main > .section:nth-of-type(1) > .hero', 'main > .section:nth-of-type(2) > .columns', 'main > .section:nth-of-type(3) > .columns', 'main > .section:nth-of-type(4) > .accordion', 'main > .section:nth-of-type(5) > .teaser'];
export const DATA = {
  source: { domain: 'www.example.com', path: '/used', mapped: false },
  facts: { views: 8200, days: 30, sampled: 82, bounce: 0.62, devices: [{ device: 'mobile', share: 0.71 }, { device: 'desktop', share: 0.29 }], does: [{ key: 'left', share: 0.615 }, { key: 'clicked', share: 0.245 }, { key: 'went', share: 0.14 }], channels: [{ name: 'earned:search:google', share: 0.505 }, { name: 'direct', share: 0.355 }, { name: 'paid', share: 0.09 }] },
  sections: [
    sec(0, 'hero', 'A page that is used', S5[0], 0.98, null, 0.21, { targets: [{ to: '/plans', text: 'See the plans', share: 0.64 }, { to: '/used#ask', text: 'Questions', share: 0.2 }, { to: '/gone', text: 'Gone', share: 0.05 }], devices: { mobile: { saw: 0.97, clicked: 0.2, sampled: 50 }, desktop: { saw: 0.99, clicked: 0.2, sampled: 20 } } }),
    sec(1, 'columns', 'Morning', S5[1], 0.71, null, 0.05, { dead: [{ part: 'picture', selector: 'img', share: 0.4 }], devices: { mobile: { saw: 0.62, clicked: 0.05, sampled: 50 }, desktop: { saw: 0.9, clicked: 0.05, sampled: 20 } } }),
    sec(2, 'columns', 'Evening', S5[2], 0.38, 0.46, 0),
    sec(3, 'accordion', 'What does it cost?', S5[3], null, null, 0.01),
    sec(4, 'teaser', 'Ask us', S5[4], 0.003, null, 0.001, { targets: [{ to: '/contact', text: 'Write to us', share: 1 }] }),
  ],
  flow: { nodes: [], links: [], paths: [
    { from: 'earned:search:google', did: LEFT, to: LEFT, value: 0.33 }, { from: 'earned:search:google', did: 'hero', to: '/plans', value: 0.175 },
    { from: 'direct', did: LEFT, to: LEFT, value: 0.25 }, { from: 'direct', did: 'hero', to: 'this page', value: 0.105 },
    { from: 'paid', did: LEFT, to: LEFT, value: 0.035 }, { from: 'paid', did: 'columns', to: '/plans', value: 0.055 },
    { from: 'other sources', did: 'teaser', to: '/contact', value: 0.02 }, { from: 'other sources', did: 'hero', to: '/plans', value: 0.03 }] },
};
export const act = (id, does, block, selector, side, sides, more = {}) => ({ id, does, because: `Why ${id}.`, aim: '', where: block ? { block, text: '', selector } : null, who: null, findings: [{ says: `62 of 100 find ${id}.` }], sides, side, chosen: false, issue: false, ...more });
export const ACTS = [
  act('a_hero', 'Say in the first words what the page is for', 'hero', S5[0], 'variant', ['variant', 'page']),
  act('a_cols', 'Make the picture lead somewhere', 'columns', S5[1], 'page', ['page', 'variant', 'block']),
  act('a_who', 'Open with what people on phones come for', null, null, 'variant', ['variant'], { who: { label: 'People on phones' } }),
];
export const SOURCES = [{ kind: 'optel', label: 'Usage data', at: '', n: 4 }, { kind: 'attachment', label: 'survey.csv', at: '', n: 2 }];
export const MODEL = ['optel/issues', 'optel/read', 'variants/make', 'page/new', 'ask/route', 'reply', 'define/do', 'findings/attachments'];

export const signalsKit = async (h) => {
  const kit = boardKit(h);
  const source = await (await fetch(`${h.api}/overlay.js`)).text();
  const EXPOSE = `${LINE}window.t_nx = { flow: (f, w, t) => nxFlow('Flow', f, w, t), whole: (l) => nxWhole(l), split: (...a) => nxSplit(...a), dots: (...a) => nxDots(...a), before: (...a) => nxBefore(...a), sure: (...a) => nxSure(...a), link: (l) => nxLinkTo(l), out: (fn) => { pvMount = fn; }, routed: (r) => nxSeam('reply:routed', {}, 'words', [], r), sync: () => nxAskSync(), render: () => render(), crowd: (c) => { Object.assign(NX.sig, { crowd: c, by: 'Cohorts' }); nxSigTick(); }, theme: (t) => setTheme(t), acts: () => nxActs(), skills: (r) => { nxSigSkills = async () => r; }, friction: (r) => { nxSigFriction = async () => r; } };\n`;
  const up = async (where = '/used', { data = DATA, acts = ACTS, more = {} } = {}) => {
    const x = await kit.up(where, { ...more, data: async (y) => {
      y.model = [];
      y.got = { data, acts, sources: SOURCES };
      y.page.on('request', (r) => { const m = MODEL.find((k) => new URL(r.url()).pathname.endsWith(`/api/${k}`)); if (m) y.model.push(m); });
      await y.ctx.route('**/overlay.js', (r) => r.fulfill({ contentType: 'text/javascript; charset=utf-8', body: source.replace(LINE, () => EXPOSE) }));
      await y.ctx.route('**/api/variants/data', async (r) => { y.reads = (y.reads || 0) + 1; if (y.got.wait) await y.got.wait; const d = y.got.data; return r.fulfill(d?.error ? sse({ type: 'error', message: d.error, ...(d.code ? { code: d.code, domain: 'www.example.com' } : {}) }) : sse({ type: 'progress', done: 1, total: 2 }, { type: 'data', data: d })).catch(() => {}); });
      await y.ctx.route('**/api/define/actions', (r) => r.fulfill(y.got.acts?.error ? { status: 400, json: { error: y.got.acts.error } } : { json: { actions: y.got.acts, sources: y.got.sources, ...(y.got.failed ? { failed: y.got.failed } : {}) } }));
      await y.ctx.route('**/api/define/split', (r) => { const l = r.request().postDataJSON().ticked; return r.fulfill({ json: { split: { sides: Object.fromEntries(l.map((t) => [t.id, { side: t.forced || ACTS.find((a) => a.id === t.id).side }])), says: `The server says ${l.length}: one page and one variant.` } } }); });
    } });
    x.s = () => x.nx('signals');
    x.d = async () => { await x.key('d'); };
    x.read = () => x.until(() => { const s = window.__slNext.signals(); return s.on && !s.work && s.rows.length; });
    x.marks = () => x.page.evaluate(() => { const l = document.querySelector('[data-sl-signals]')?.shadowRoot; const box = (e) => { const r = e.getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map((n) => Math.round(n * 10) / 10); }; return l ? { bars: [...l.querySelectorAll('.bar')].map(box), chips: [...l.querySelectorAll('.chip')].map((e) => [e.textContent, ...box(e)]), dots: [...l.querySelectorAll('.dot')].map(box), place: [...l.querySelectorAll('.place')].map(box), tip: l.querySelector('.tip').hidden ? '' : l.querySelector('.tip').textContent } : null; });
    x.box = (q) => x.page.evaluate((s) => { const r = document.querySelector(s).getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map((n) => Math.round(n * 10) / 10); }, q);
    x.row = (id) => x.$(`.nx-sg-act[data-id="${id}"]`);
    x.toasts = () => x.$('.toastwrap').innerText();
    return x;
  };
  const drop = (re) => { for (let i = h.problems.length - 1; i >= 0; i -= 1) if (re.test(h.problems[i])) h.problems.splice(i, 1); };
  // an error in a stream that the test asked for: the harness reads the stream after the page does, so it is waited for (n of
  // them), then left out. None came: the test fails
  const dropped = async (re, n = 1) => {
    for (const end = Date.now() + h.T(10); h.problems.filter((p) => re.test(p)).length < n; await new Promise((ok) => { setTimeout(ok, 20); })) must(Date.now() < end, `no such error: ${re}`, h.problems);
    drop(re);
  };
  const adds = (parts) => parts.every((n) => n > 0) && parts.reduce((a, n) => a + n, 0) === 100;
  return { ...kit, up, drop, dropped, adds };
};
