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
// A part that turns away by itself: a carousel's slide. While a part of it is selected the carousel is held at that slide, with nothing else drawn
// in between; let go, it turns again. Turned by the person it is theirs: the label says the part is not in sight, and brings it back.
const must = (ok, what, got) => { if (!ok) throw new Error(`${what}: ${JSON.stringify(got)}`); };

export default async (h) => {
  const { T } = h;
  let on = null;
  const step = (label, fn) => h.step(label, async () => { try { await fn(); } catch (e) { await on?.page.screenshot({ path: `${h.OUT}/01b-failed.png` }).catch(() => {}); throw e; } });
  // kind: tabs (each slide has its links, as real heroes do), next (only two arrows), scroll (a strip that scrolls)
  const up = async (kind) => {
    const x = await h.open({});
    on = x;
    await x.ctx.addInitScript(() => localStorage.setItem('sl:seen', '1'));
    await x.visit('/demo');
    await x.page.evaluate((k) => {
      const s = document.createElement('div');
      s.className = 'section';
      s.innerHTML = `<div class="turning block"><div class="strip">${[1, 2, 3].map((i) => `<div class="slide" id="slide-${i}"><h2>Slide ${i}</h2><p>What slide ${i} says</p>${k === 'tabs' ? `<ol>${[1, 2, 3].map((j) => `<li><a href="#slide-${j}">${j}</a></li>`).join('')}</ol>` : ''}</div>`).join('')}</div>${k === 'next' ? '<button class="prev" aria-label="Previous">‹</button><button class="next" aria-label="Next">›</button>' : ''}</div>`;
      const st = document.createElement('style');
      st.textContent = `.turning{height:200px;margin:140px 60px 60px;background:#dfe7f5;color:#111;overflow:hidden} .turning .slide{padding:20px;min-height:140px} .turning ol{display:flex;gap:20px} ${k === 'scroll' ? '.turning .strip{display:flex;overflow-x:auto} .turning .slide{flex:0 0 100%;box-sizing:border-box}' : '.turning .slide.away{display:none}'}`;
      document.head.append(st);
      document.querySelector('main').prepend(s);
      const all = [...s.querySelectorAll('.slide')];
      const strip = s.querySelector('.strip');
      let at = 0;
      const show = (i) => { at = (i + 3) % 3; if (k === 'scroll') strip.scrollTo({ left: at * strip.clientWidth, behavior: 'smooth' }); else all.forEach((e, n) => { e.classList.toggle('away', n !== at); e.setAttribute('aria-hidden', String(n !== at)); }); };
      show(0);
      s.addEventListener('click', (e) => { const a = e.target.closest('a'); if (a) show(+a.hash.slice(-1) - 1); if (e.target.closest('.next')) show(at + 1); if (e.target.closest('.prev')) show(at - 1); });
      window.turn = { n: 0, seen: [], shown: () => (k === 'scroll' ? Math.round(strip.scrollLeft / strip.clientWidth * 100) / 100 : at) + 1, start: (ms) => { window.turn.t = setInterval(() => { window.turn.n += 1; show(at + 1); }, ms); }, stop: () => clearInterval(window.turn.t), show: (i) => show(i - 1) };
      const eye = () => { window.turn.seen.push(window.turn.shown()); requestAnimationFrame(eye); };
      eye();
      document.addEventListener('click', () => { window.turn.heard = (window.turn.heard || 0) + 1; });
    }, kind);
    if (!(await x.$('.nx-bar [data-n=point].on').count())) await x.$('.nx-bar [data-n=point]').click();
    return x;
  };
  const take = async (x) => { await x.page.locator('#slide-1 h2').click(); await x.page.waitForFunction(() => window.__slNext.ask().at === 'part', null, { timeout: T(10) }); };

  for (const kind of ['tabs', 'next', 'scroll']) {
    await step(`held at the slide a part is selected in: ${kind}`, async () => {
      const x = await up(kind);
      await take(x);
      await x.page.evaluate(() => { window.turn.seen = []; window.turn.heard = 0; window.turn.start(1100); });
      await x.page.waitForTimeout(3600);
      const r = await x.page.evaluate(() => ({ n: window.turn.n, seen: [...new Set(window.turn.seen)], heard: window.turn.heard, hash: location.hash }));
      must(r.n >= 3 && r.seen.join() === '1' && !r.heard && !r.hash, 'held, nothing else drawn, the page heard no press', r);
      must(await x.$('.xselchip').isVisible() && await x.page.evaluate(() => window.__slNext.ask().at === 'part'), 'still selected', null);
      await x.page.keyboard.press('Escape');
      await x.page.waitForFunction(() => window.turn.shown() !== 1, null, { timeout: T(5) });
    });
  }

  await step('out of sight: the label says so in gold, and a press brings it back', async () => {
    const x = await up('tabs');
    await take(x);
    await x.page.mouse.wheel(0, 1400);
    const lab = x.$('.nx-ask .nx-ask-lab.sel.lost');
    await lab.waitFor({ timeout: T(5) });
    const c = await x.shadow((root) => { const c = getComputedStyle(root.querySelector('.nx-ask .nx-ask-lab.sel')); return { bg: c.backgroundColor, ink: c.color }; });
    must(/Slide 1|Heading/.test(await lab.innerText()) && /not in sight/.test(await lab.innerText()) && c.bg === 'rgb(231, 165, 45)' && c.ink === 'rgb(18, 27, 46)', 'the label', [await lab.innerText(), c]);
    await h.shot('not-in-sight', x.page);
    await lab.locator('.nx-ask-go').click();
    await x.page.waitForFunction(() => { const r = document.querySelector('#slide-1 h2').getBoundingClientRect(); return r.top > 0 && r.bottom < innerHeight; }, null, { timeout: T(5) });
    await lab.waitFor({ state: 'detached', timeout: T(5) });
    must(await x.$('.xselchip').isVisible(), 'selected as it was', null);
  });

  await step('turned by the person with Select off: theirs, the part stays the one asked about', async () => {
    const x = await up('tabs');
    await take(x);
    await x.$('.nx-ask textarea').fill('Shorter');
    await x.$('.nx-bar [data-n=point].on').click();
    const kept = await x.page.evaluate(() => window.__slNext.ask().at);
    await x.page.locator('#slide-1 a').nth(1).click();
    await x.page.waitForTimeout(300);
    must(await x.page.evaluate(() => window.turn.shown()) === 2, 'their slide stays', kept);
  });
};
