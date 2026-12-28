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
// Step 0: the switch (where it comes from, who may say no) and the ground (the one colour rule on the pieces that stand today).
const GOLD = 'rgb(231, 165, 45)'; const NAVY = 'rgb(18, 27, 46)'; const WHITE = 'rgb(245, 245, 245)'; const ELECTRIC = 'rgb(30, 72, 157)';
const must = (ok, words, seen) => { if (!ok) throw new Error(`${words}: ${JSON.stringify(seen)}`); };
// what says which interface is up (in the page)
const facts = () => { const host = document.querySelector('#stardust-host'); return { ui: window.__stardustLive?.ui, attr: host?.getAttribute('data-ui') ?? null, cls: document.documentElement.classList.contains('sl-nx'), hook: window.__slNext?.on ?? null,
  sheets: host?.shadowRoot.adoptedStyleSheets.length, phone: host?.hasAttribute('data-ph'), kept: sessionStorage.getItem('sl:ui-next'), refused: localStorage.getItem('sl:ui-refused'), search: location.search }; };
const isNext = (f) => f.ui === 'next' && f.attr === 'next' && f.cls && f.hook === true && f.sheets === 3;
const isNow = (f) => f.ui === 'now' && f.attr === null && !f.cls && f.hook === null && f.sheets === 2;
const css = (h, sel, props, pseudo) => h.shadow((root, [s, ps, pe]) => { const el = root.querySelector(s); if (!el) return null; const cs = getComputedStyle(el, pe || undefined); return Object.fromEntries(ps.map((p) => [p, cs.getPropertyValue(p)])); }, [sel, props, pseudo]);

export default async (h) => { const { page, step, $ } = h;
  await step('open: the switch on', async () => { const r = await h.visit('/demo'); must(r.ui === 'next' && r.stopped === null, 'the start', r); const f = await page.evaluate(facts); must(isNext(f), 'the new interface', f); });

  await step('the address says it for one tab, across a reload, and is left as the site wrote it', async () => {
    await h.visit('/demo?flag&sl-ui=now&q=a%20b'); let f = await page.evaluate(facts); must(isNow(f) && f.kept === '0' && f.search === '?flag&q=a%20b', '?sl-ui=now', f);
    await h.visit('/demo'); f = await page.evaluate(facts); must(isNow(f), 'the same tab later', f);
    await h.visit('/demo?sl-ui=next'); f = await page.evaluate(facts); must(isNext(f) && f.kept === '1' && f.search === '', '?sl-ui=next', f);
    const other = await h.open(); await other.visit('/demo'); f = await other.page.evaluate(facts); must(isNext(f) && f.kept === null, 'another tab', f); });

  await step('a build without the switch: the address says nothing', async () => { const off = await h.open({ globals: { __SL_UI: 'off' } }); await off.visit('/demo?sl-ui=next'); const f = await off.page.evaluate(facts); must(isNow(f), "ui 'off'", f);
    const none = await h.open({ globals: { __SL_UI: '' } }); await none.visit('/demo'); const g = await none.page.evaluate(facts); must(isNow(g), 'nothing said', g); });

  await step("a phone keeps today's; a window made narrow later keeps the new one, whole", async () => {
    const small = await h.open({ width: 480 }); await small.visit('/demo'); const f = await small.page.evaluate(facts); must(isNow(f) && f.phone, 'a phone', f);
    const wide = await h.open(); await wide.visit('/demo'); await wide.page.setViewportSize({ width: 480, height: 900 }); await wide.page.waitForFunction(() => innerWidth === 480 && getComputedStyle(document.querySelector('#stardust-host')).getPropertyValue('--vw').trim() === '480px');
    const g = await wide.page.evaluate(facts); must(isNext(g) && !g.phone, 'made narrow', g); if (!(await wide.$('.nx-bar [data-n=point].on').count())) await wide.$('.nx-bar [data-n=point]').click();
    await wide.page.locator('.hero h1').click(); await wide.$('.xsel').waitFor({ timeout: h.T(10) }); });

  await step("a server that says no: today's after one more load, remembered, what was typed kept", async () => {
    const x = await h.open({ api: h.no }); let loads = 0; x.page.on('load', () => { loads += 1; });
    // words left by the page before, not sent yet (kept in the tab as the overlay keeps them)
    await x.page.goto(`${h.no}/demo`); await x.page.evaluate(() => sessionStorage.setItem('sl:ui:/demo?overlay', JSON.stringify({ select: true, comments: true, open: 't_kept1', exp: ['t_kept1'], round: [], drafts: [{ id: 't_kept1', selector: '.hero h1', offset: { x: 0.5, y: 0.5 }, label: 'Heading', createdAt: new Date().toISOString() }], typed: { t_kept1: 'Not sent yet' } })));
    loads = 0; await x.page.goto(`${h.no}/demo?overlay`); await x.page.waitForFunction(() => window.__stardustLive?.ready && window.__stardustLive.ui === 'now', null, { timeout: h.T(15) });
    const f = await x.page.evaluate(facts); must(isNow(f) && f.refused === h.no && f.kept === null && loads === 2, `the start, ${loads} loads`, f);
    const typed = await x.$('.card:not(.min) .reply textarea').inputValue(); must(typed === 'Not sent yet', 'the words of the page before', typed);
    loads = 0; await x.page.goto(`${h.no}/demo?overlay&again`); await x.ready(); const g = await x.page.evaluate(facts); must(isNow(g) && loads === 1, `the next visit, ${loads} loads`, g); });

  await step('a refusal goes when that server stops saying no; another server does not touch it', async () => {
    const x = await h.open(); await x.page.goto(`${h.api}/demo`); await x.page.evaluate((a) => localStorage.setItem('sl:ui-refused', a), h.api);
    await x.visit('/demo'); let f = await x.page.evaluate(facts); must(isNow(f) && f.refused === null, 'held back once', f); await x.visit('/demo'); f = await x.page.evaluate(facts); must(isNext(f), 'the load after', f);
    await x.page.evaluate(() => localStorage.setItem('sl:ui-refused', 'https://another.example')); await x.visit('/demo'); f = await x.page.evaluate(facts); must(isNext(f) && f.refused === 'https://another.example', "another server's refusal", f); });

  await step('a site that empties its storage as it loads: the no is remembered all the same, or the page stays as it is; never loaded again and again', async () => {
    // (what the site does at each load, before its page is read; then how many loads, over three seconds, and which interface stays)
    const loads = async (site, first = true) => { const x = await h.open({ api: h.no }); let n = 0; x.page.on('load', () => { n += 1; }); const said = []; x.page.on('console', (m) => said.push(m.text())); await x.ctx.addInitScript(site);
      await x.page.goto(`${h.no}/demo?overlay`); if (first) await x.page.waitForFunction(() => window.__stardustLive?.ready && window.__stardustLive.ui === 'now', null, { timeout: h.T(15) }); await x.page.waitForTimeout(3000); await x.ready(); return { n, said: said.some((t) => /no room to remember/.test(t)), ...(await x.page.evaluate(facts)), state: await x.page.evaluate(() => history.state) }; };
    let r = await loads(() => localStorage.clear()); must(r.n === 2 && isNow(r), 'its local storage emptied', r);
    r = await loads(() => { localStorage.clear(); sessionStorage.clear(); }); must(r.n === 2 && isNow(r) && r.state?.slUiRefused === h.no, 'both emptied', r);
    r = await loads(() => { const set = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { if (/^sl:ui-/.test(k)) throw new Error('full'); return set.call(this, k, v); }; }); must(r.n === 2 && isNow(r), 'no room in either', r);
    r = await loads(() => { localStorage.clear(); sessionStorage.clear(); history.replaceState({ page: 1 }, ''); }, false); must(r.n === 2 && r.ui === 'next' && r.said, 'its history too', r); });

  await step('the words of an ask not sent, typed before the server said no, are there again', async () => { const x = await h.open({ api: h.no }); let go = null; const held = new Promise((ok) => { go = ok; }); let n = 0; await x.page.route('**/api/identify', async (r) => { n += 1; if (n === 1) await held; await r.continue(); });
    await x.page.goto(`${h.no}/demo?overlay`); await x.$('.nx-bar [data-n=point]').waitFor(); if (!(await x.$('.nx-bar [data-n=point].on').count())) await x.$('.nx-bar [data-n=point]').click(); await x.page.locator('.hero h1').click(); await x.$('.nx-ask[data-at="part"] textarea').fill('Typed while waiting'); go();
    await x.page.waitForFunction(() => window.__stardustLive?.ready && window.__stardustLive.ui === 'now', null, { timeout: h.T(15) }); await x.$('.card:not(.min) .reply textarea').waitFor({ timeout: h.T(10) }); const f = await x.page.evaluate(() => { const S = window.__stardustLive.state; return { words: document.querySelector('#stardust-host').shadowRoot.querySelector('.card:not(.min) .reply textarea').value, at: S.threads.map((t) => t.selector), sent: S.threads.some((t) => t.entries.length) }; });
    must(f.words === 'Typed while waiting' && f.at.length === 1 && /h1/.test(f.at[0]) && !f.sent, 'the words', f); 
    // a server that begins to say no later (Reset this page asks it again): the comments not sent yet are kept as at any reload
    const y = await h.open(); let k = 0; await y.page.route('**/api/identify', async (r) => { k += 1; if (k !== 2) return r.continue(); await y.page.waitForFunction(() => window.__typed).catch(() => {}); const a = await r.fetch(); await r.fulfill({ response: a, json: { ...(await a.json()), off: ['next'] } }); });
    await y.page.goto(`${h.api}/demo?overlay`); await y.ready(); await y.$('.nx-bar [data-n=mark]').click(); const asked = y.page.waitForRequest('**/api/identify'); await y.$('.menu [data-a=reset]').click(); await asked; if (!(await y.$('.nx-bar [data-n=point].on').count())) await y.$('.nx-bar [data-n=point]').click();
    await y.page.evaluate(() => { const S = window.__stardustLive.state; S.threads.push({ id: 'tmp_later', selector: '.hero p', offset: { x: 0.5, y: 0.5 }, label: 'Text', kind: 'designer', entries: [], draft: true, createdAt: new Date().toISOString() }); S.round.add('tmp_later'); S.exp.add('tmp_later'); S.open = 'tmp_later'; window.dispatchEvent(new Event('resize')); });
    await y.$('.nx-card.open .reply textarea').waitFor({ state: 'attached' }); await y.shadow((root) => { const ta = root.querySelector('.nx-card.open .reply textarea'); ta.value = 'A comment not sent'; window.__typed = true; });
    await y.page.waitForFunction(() => window.__stardustLive?.ready && window.__stardustLive.ui === 'now', null, { timeout: h.T(15) }); await y.$('.card:not(.min) .reply textarea').waitFor({ timeout: h.T(10) }); const g = await y.$('.card:not(.min) .reply textarea').inputValue(); must(g === 'A comment not sent', 'a comment not sent', g); });

  await step('a host that forwards the sign-in: signed out before the no came, the no still counts', async () => { const x = await h.open({ api: h.no, globals: { __SL_MANUAL: true } }); const json = (body, wait) => async (r) => { if (wait) await new Promise((ok) => { setTimeout(ok, wait); }); await r.fulfill({ status: 401, contentType: 'application/json', body: JSON.stringify(body) }).catch(() => {}); };
    await x.page.route('**/api/auth/me', json({ error: 'Sign in to use Stardust.' })); await x.page.route('**/api/identify', json({ error: 'Sign in to use Stardust.', off: ['next'] }, 700));
    await x.page.goto(`${h.no}/demo`); await x.page.addScriptTag({ url: `${h.no}/overlay.js` }); await x.page.evaluate((api) => { window.Stardust.mount({ api, mode: 'viewer', auth: 'forwarded', ui: 'next' }); }, h.no); await x.page.waitForFunction((a) => localStorage.getItem('sl:ui-refused') === a, h.no, { timeout: h.T(10) }); });

  await step('where the start stops: said, and signed out the no still counts', async () => {
    const at = async (api, answer) => { const x = await h.open({ api }); await x.page.route('**/api/identify', answer); await x.page.goto(`${api}/demo?overlay`); await x.page.waitForFunction(() => window.__stardustLive?.ready, null, { timeout: h.T(15) }); return x; };
    const json = (status, body) => (r) => r.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
    let x = await at(h.api, (r) => r.abort()); let s = await x.page.evaluate(() => window.__stardustLive.stopped); must(s === 'no-server', 'no server', s);
    x = await at(h.api, json(200, { page: null, off: [] })); s = await x.page.evaluate(() => window.__stardustLive.stopped); must(s === 'no-page', 'no page', s);
    x = await at(h.api, json(401, { error: 'Sign in to use Stardust.', off: [] })); s = await x.page.evaluate(() => [window.__stardustLive.stopped, window.__stardustLive.ui]); must(s.join() === 'signed-out,next', 'signed out', s);
    x = await at(h.no, json(401, { error: 'Sign in to use Stardust.', off: ['next'] })); await x.page.waitForFunction(() => window.__stardustLive?.ready && window.__stardustLive.ui === 'now', null, { timeout: h.T(15) }); s = await x.page.evaluate(() => window.__stardustLive.stopped); must(s === 'signed-out', 'signed out, the server says no', s); });

  // ----- the ground -----
  await step('the ground: what is selected is gold, with navy words', async () => { await h.visit('/demo'); const t = await css(h, '.nx-bar', ['--sl-chrome', '--sl-accent', '--nx-ground']); must(t['--sl-chrome'].toLowerCase() === '#121b2e' && t['--sl-accent'].toLowerCase() === '#f5f5f5', 'the tokens', t);
    if (!(await $('.nx-bar [data-n=point].on').count())) await $('.nx-bar [data-n=point]').click(); await page.locator('.hero h1').hover(); await $('.xhovchip').waitFor({ timeout: h.T(10) }); await h.shot('part-under-the-pointer');
    await page.locator('.hero h1').click(); await $('.xsel .xselchip').waitFor({ timeout: h.T(10) }); await h.shot('selected');
    const o = await h.shadow((root) => { const c = getComputedStyle(root.querySelector('.xsel'), '::before'); return { 'border-top-color': c.borderTopColor, width: c.borderTopWidth, round: c.borderRadius }; }); const tag = await css(h, '.xselchip', ['background-color', 'color']); must(o['border-top-color'] === GOLD && o.width === '2px' && o.round === '0px' && tag['background-color'] === GOLD && tag.color === NAVY, 'the outline and its tag', { o, tag }); });

  await step('the ground: send is electric when there is something to send, the mark is white, focus is white', async () => {
    const send = () => css(h, '.nx-ask[data-at="part"] .nx-send', ['background-color', 'color']); let s = await send(); must(s['background-color'] === 'rgba(0, 0, 0, 0)', 'send with nothing to send (a ring)', s);
    await $('.nx-ask[data-at="part"] textarea').fill('Make this heading bolder and a little larger.'); s = await send(); must(s['background-color'] === ELECTRIC && s.color === WHITE, 'send', s);
    const m = await css(h, '.nx-bar [data-n=mark] rect.core', ['fill']); must(m.fill === WHITE, 'the mark', m); const line = await css(h, '.nx-ask[data-at="part"]', ['background-color']); must(line['background-color'] === NAVY, 'the ask at a part', line);
    await $('.nx-ask[data-at="part"] textarea').press('Enter'); await page.waitForFunction(() => { const r = document.querySelector('#stardust-host').shadowRoot; return !!r.querySelector('.nx-card[data-kind=change]') && !Object.keys(window.__stardustLive.state.working).length; }, null, { timeout: h.T(60) }); await h.shot('a-card');
    const c = await css(h, '.nx-card.open', ['background-color', 'border-top-color']); must(c['background-color'] === NAVY, 'a card', c); await $('.nx-bar [data-n=point]').focus(); await page.keyboard.press('Tab'); const at = await h.shadow((root) => { const el = root.activeElement; const cs = getComputedStyle(el); return { in: !!el.closest('.nx-bar'), color: cs.outlineColor, style: cs.outlineStyle, width: cs.outlineWidth }; });
    must(at.in && at.color === WHITE && at.style === 'solid' && at.width === '2px', 'the focus ring of a tool', at); });

  // white on white, from a rule nobody listed: no element with words of its own has them in the colour of its own ground
  const sweep = (x) => x.shadow((root) => { const bad = []; for (const el of root.querySelectorAll('*')) { const cs = getComputedStyle(el); if (!/^rgb\(/.test(cs.backgroundColor) || cs.display === 'none' || cs.backgroundColor !== cs.color) continue; if (![...el.childNodes].some((n) => n.nodeType === 3 && n.data.trim()) && !el.querySelector(':scope > svg')) continue; bad.push(`${el.localName}.${el.className?.baseVal ?? el.className} ${cs.color}`); } return bad; });
  // the filled pieces this smoke does not open, drawn here from their classes: their words must show too
  const FILLED = '<div class="npdlg"><button class="go">w</button></div><div class="tour"><button class="next">w</button></div><div class="first"><div class="coach">w</div></div><div class="xdef"><div class="ft"><button class="go">w</button></div></div><div class="cka"><button>w</button></div><div class="cpn"><button class="cp">1</button></div><div class="edsel drag"><span class="lbl">w</span></div><div class="tnh show"><div class="th chip on">w</div><div class="th sq"><span class="pill">w</span></div></div><div class="xbox"><span class="xtag">w</span></div><div class="menu"><div class="vh"><button>w</button><button>w</button></div></div><div class="ckm"><i data-t="w"></i></div>';
  await step('the ground: menus and start cards stand on it, and no words are lost on their own ground, in both themes', async () => {
    for (const theme of ['dark', 'light']) { if (theme === 'light') { await $('.nx-bar [data-n=mark]').click(); await $('.menu [data-a=theme]').click(); } const G = theme === 'dark' ? NAVY : 'rgb(255, 255, 255)';
      const l = await page.evaluate(() => [document.querySelector('#stardust-host').className, document.documentElement.classList.contains('sl-nx-light')]); must(l[0] === `t-${theme}` && l[1] === (theme === 'light'), 'the theme', l);
      await h.shadow((root, html) => { const d = document.createElement('div'); d.id = 'filled'; d.innerHTML = html; root.append(d); }, FILLED); let bad = await sweep(h); await h.shadow((root) => root.querySelector('#filled').remove()); must(!bad.length, `${theme}: words in the colour of their ground`, bad); await $('.nx-bar [data-n=mark]').click(); const m = await css(h, '.menu', ['background-color']); must(m['background-color'] === G, `${theme}: the menu`, m); bad = await sweep(h); must(!bad.length, `${theme}, the menu`, bad); await h.shot(`menu-${theme}`);
      await $('.menu [data-a=memory]').click(); await $('.xmem').waitFor({ timeout: h.T(10) }); bad = await sweep(h); must(!bad.length, `${theme}, the memory`, bad); const g = await css(h, '.xmem', ['background-color']); must(g['background-color'] === G, `${theme}: the memory`, g); await $('.xmem [data-m=close]').click();
      const c = await css(h, '.nx-card.open', ['background-color']); must(c['background-color'] === G, `${theme}: a card`, c); const r = await css(h, '.nx-card.open .nx-req', ['background-color']); must(r['background-color'] === (theme === 'dark' ? ELECTRIC : 'rgb(243, 244, 248)'), `${theme}: a request's box`, r); }
    await page.locator('.hero p').first().hover(); await $('.xhovchip').waitFor({ timeout: h.T(5) }); await page.waitForTimeout(400); await h.shot('light');
    const pale = await h.shadow((root) => { const lum = (c) => { const [r, g, b] = c.match(/[\d.]+/g).map((v) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; }; return [...root.querySelectorAll('.xhovchip .walk, .xhovchip b')].map((e) => [e.textContent, (lum(getComputedStyle(e).color) + 0.05) / (lum(getComputedStyle(e.closest('.xhovchip')).backgroundColor) + 0.05)]).filter(([, r]) => r < 4.5); }); must(!pale.length, 'light: words too pale on the tag under the pointer', pale); const sel = await css(h, '.hl, .xsel, .xbox', ['border-top-color']); must(!sel || sel['border-top-color'] === GOLD, 'light: a selection stays gold', sel);
    // a look stored that has no place here draws as navy, and stays stored
    await page.evaluate(() => localStorage.setItem('sl:theme', 'indigo')); await h.visit('/demo'); const i = await page.evaluate(() => [document.querySelector('#stardust-host').className, localStorage.getItem('sl:theme')]); must(i.join() === 't-dark,indigo', 'a stored Indigo', i); });

  await step('the ground: the usage data\'s head, the ring on the close button, a slider that takes no effect', async () => { const lum = (c) => { const [r, g, b] = c.match(/[\d.]+/g).map((v) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; }; const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
    const x = await h.open(); await x.visit('/demo'); for (const theme of ['dark', 'light']) { if (theme === 'light') { await x.$('.nx-bar [data-n=mark]').click(); await x.$('.menu [data-a=theme]').click(); } const ink = theme === 'dark' ? WHITE : 'rgb(29, 29, 31)';
      // (the two marks a head carries, the slider: drawn here from their classes, on the menu's ground)
      const c = await x.shadow((root) => { const d = document.createElement('div'); d.innerHTML = '<div class="optel-read"><div class="hd2"><svg fill="#ffd98a"><rect width="2" height="2"/></svg></div></div><div class="optel-read"><div class="hd2"><svg fill="none"><g fill="#e8b95e"><rect width="2" height="2"/></g><rect class="core" fill="#fff0c2" width="2" height="2"/></svg></div></div><div class="tnr"><div class="tnf off"><label>Size</label></div></div>'; root.append(d); const cs = (q, k) => getComputedStyle(d.querySelector(q))[k];
        const out = { bars: cs('svg[fill="#ffd98a"] rect', 'fill'), mark: cs('g rect', 'fill'), core: cs('.core', 'fill'), off: cs('.tnf.off > label', 'color') }; d.remove(); return out; }); must(c.bars === ink && c.mark === ink && c.core === ink, `${theme}: gold in the head`, c); if (theme === 'dark') must(ratio(c.off, NAVY) >= 4.5, 'a slider with no effect', { ...c, ratio: ratio(c.off, NAVY) }); }
    await x.$('.nx-bar [data-n=mark]').focus(); await x.page.keyboard.press('Tab'); await x.$('.nx-bar [data-n=close]').focus(); const r = await x.shadow((root) => { const b = root.querySelector('.nx-bar [data-n=close]'); const cs = getComputedStyle(b); const [i, o] = [b.getBoundingClientRect(), b.closest('.nx-bar').getBoundingClientRect()]; const out = parseFloat(cs.outlineOffset) + parseFloat(cs.outlineWidth); return { seen: b.matches(':focus-visible'), style: cs.outlineStyle, cut: [o.right - i.right - out, i.top - o.top - out, o.bottom - i.bottom - out].some((v) => v < 0), out }; }); must(r.seen && r.style === 'solid' && !r.cut, 'the ring on the close button', r); });

  await step('what a request says of the site holds none of our colours', async () => { const x = await h.open(); await x.visit('/demo'); await x.page.evaluate(() => { document.documentElement.style.setProperty('--site-ink', '#123456'); const st = document.createElement('style'); st.textContent = 'html.sl-nx{--nx-ground:#1d2a63}'; document.head.append(st); });
    if (!(await x.$('.nx-bar [data-n=point].on').count())) await x.$('.nx-bar [data-n=point]').click(); await x.page.locator('.hero h1').click(); await x.$('.nx-ask[data-at="part"] textarea').fill('Make this heading bolder.'); const sent = x.page.waitForRequest((r) => r.method() === 'POST' && (r.postData() || '').includes('--site-ink'), { timeout: h.T(20) }); await x.$('.nx-ask[data-at="part"] textarea').press('Enter');
    const body = (await sent).postData(); must(!/--nx-/.test(body), 'our colours in the request', body.match(/.{20}--nx-.{20}/)?.[0]); await x.page.waitForFunction(() => !Object.keys(window.__stardustLive.state.working).length, null, { timeout: h.T(60) }); });

  await step("a save's card is asked for in the new look", async () => { const x = await h.open({ globals: { __SL_BRIDGE: true } }); const n = h.problems.length; await x.page.goto(`${h.api}/demo`); for (const f of ['capture.js', 'overlay.js']) await x.page.addScriptTag({ url: `${h.api}/${f}` });
    await x.page.evaluate((src) => window.postMessage({ __sl: 'confirm', src }, '*'), `chrome-extension://${'a'.repeat(32)}/confirm.html#${'0'.repeat(24)}`); await x.$('.slcf').waitFor({ state: 'attached', timeout: h.T(10) }); const src = await x.$('.slcf').getAttribute('src'); must(src.endsWith('&theme=dark&ui=next'), "the frame's address", src); h.problems.splice(n); });

  await step('a board: the selected frame and its line amber, lines at rest paler, the buttons white', async () => {
    const x = await h.open(); await x.page.goto(`${h.api}/demo`); await x.page.evaluate(() => localStorage.setItem('sl:space', 'sp_smokepages')); await x.visit('/blocks?sl-variants'); const p = x.page; await p.locator('.sl-bd-node.sl-pv-frame').first().waitFor({ timeout: h.T(30) }); await p.waitForFunction(() => document.querySelectorAll('.sl-bd-wires path').length > 1 && document.querySelector('.sl-bd-world.on'), null, { timeout: h.T(30) });
    const ids = await p.evaluate(() => [!!document.getElementById('sl-cv-css'), !!document.getElementById('sl-nx-css'), document.documentElement.classList.contains('sl-nx')]); must(ids.every(Boolean), "the board's sheets", ids);
    await p.locator('.sl-bd-node.sl-pv-frame .box').first().click(); await p.locator('.sl-bd-wires path.sel').first().waitFor({ state: 'attached', timeout: h.T(10) }); await p.waitForTimeout(400); await p.screenshot({ path: `${h.OUT}/00-ground-board.png` });
    const s = await p.evaluate(() => { const c = (q, k) => { const el = document.querySelector(q); return el ? getComputedStyle(el)[k] : null; }; return { ring: getComputedStyle(document.querySelector('.sl-bd-node.sel'), '::before').boxShadow, sel: c('.sl-bd-wires path.sel', 'stroke'), rest: c('.sl-bd-wires path:not(.sel):not(.pending)', 'stroke'), mark: c('.sl-cv-bar .mark', 'color'), badge: c('.sl-bd-port .badge', 'backgroundColor'), ask: c('.sl-bd-tools button.ask svg', 'color') }; });
    must(s.ring?.startsWith(GOLD) && s.sel === GOLD && s.rest === 'rgb(90, 114, 154)' && [null, 'rgb(18, 27, 46)'].includes(s.badge) && [null, WHITE].includes(s.ask), 'the colours', s);
    const blue = await p.evaluate(() => { const out = new Set(); for (const el of document.querySelectorAll('[class*="sl-bd"],[class*="sl-bd"] *,[class*="sl-cv-"],[class*="sl-cv-"] *,[class*="sl-pg"] *')) { if (el.matches(':focus-visible') || el.closest('.sl-bd-st')) continue; const cs = getComputedStyle(el); for (const k of ['backgroundColor', 'color', 'boxShadow', 'stroke', 'borderTopColor']) if (/79, 105, 242|255, 217, 138/.test(cs[k])) out.add(`${el.localName}.${el.className?.baseVal ?? el.className} ${k}`); } return [...out]; }); must(!blue.length, 'blue or gold left on the board', blue);
    await p.waitForTimeout(500); for (let i = h.problems.length - 1; i >= 0; i -= 1) if (/^variants\/data: There is no usage data key/.test(h.problems[i])) h.problems.splice(i, 1); }); // (this board's space has none, which its board says once)
};
