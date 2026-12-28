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
// A new block asked for alone is made two ways at once: two frames, two comments, one press; one is picked, the other stays beside it as its
// alternative and can be picked later; a switch where the block is asked for makes it one.
import { BLOCKS, HOME, must, siteKit } from '../next-site.mjs';

const AS = { 'site/progress': { json: { unsaved: [], saved: [], partial: false } }, 'design/blocks': { json: { site: 'made/up', blocks: BLOCKS } } };

export default async (h) => {
  const kit = siteKit(h);
  const { step } = kit;
  // a new block's board, its replies held until the test lets each go under a name
  const up = async (o = {}) => {
    const x = await kit.up(null, { as: { ...AS, ...o.as } });
    x.replies = [];
    x.picks = [];
    x.made = [];
    x.held = [];
    await x.ctx.route('**/api/threads*', async (r) => {
      if (r.request().method() === 'POST') x.made.push(r.request().postDataJSON());
      await r.fallback();
    });
    await x.ctx.route('**/api/ask/route', (r) => r.fulfill({ json: { act: { output: 'element', text: r.request().postDataJSON().text } } }));
    await x.ctx.route('**/api/block/pick', (r) => { x.picks.push(r.request().postDataJSON().name); return r.fulfill(o.pick || { json: { picked: x.picks.at(-1) } }); });
    await x.ctx.route('**/api/reply', async (r) => {
      const b = r.request().postDataJSON();
      x.replies.push(b);
      const i = x.replies.length - 1;
      const name = await new Promise((ok) => { x.held[i] = ok; });
      const at = new Date().toISOString();
      const tw = x.made.find((t) => t.twin?.n === (i ? 2 : 1))?.twin;
      const entry = { id: `e_${name}`, author: 'stardust', at, text: 'Made.', proposal: { id: `p_${name}`, ops: [], shown: true, reach: { level: 'block', block: name }, block: { name, title: name[0].toUpperCase() + name.slice(1), ...(tw ? { twin: tw } : {}), js: 'export default function decorate() {}', sample: `<div class="${name}"><div><div>The ${name}</div></div></div>`, contract: {} } } };
      const thread = { id: b.threadId, kind: 'designer', selector: '#sl-cv-new', createdAt: at, ...(tw ? { twin: tw } : {}), entries: [{ id: `d_${name}`, author: 'designer', at, text: b.text }, entry] };
      Object.assign(entry, o.entry?.(name) || {});
      Object.assign(entry.proposal, o.proposal?.(name) || {});
      await r.fulfill({ contentType: 'text/event-stream', body: `data: ${JSON.stringify({ type: 'result', thread, entry })}\n\n` }).catch(() => {});
    });
    x.sent = async (n) => { for (let i = 0; i < 100 && x.held.filter(Boolean).length < n; i += 1) await x.page.waitForTimeout(50); return x.replies.length; };
    x.nodes = () => x.page.evaluate(() => window.__slBoard.nodes().map((n) => ({ id: n.id, state: n.state, name: n.name, parent: n.parent })));
    x.node = (id) => x.until((k) => window.__slBoard.nodes().some((n) => n.id === k), id);
    await x.visit(`${HOME}?sl-new-block`);
    await x.until(() => !!document.getElementById('sl-cv-new') && !window.__slNext.moving());
    return x;
  };
  const pick = async (x, id, words) => {
    await x.page.evaluate((k) => window.__slBoard.select(k), id);
    const b = x.page.locator('button', { hasText: words }).locator('visible=true').first();
    await b.click();
  };

  await step('a new block asked for alone: two frames fill at once, the one that lands second is beside the first; one is picked, then the other', async () => {
    const x = await up();
    await x.ask('A block with the tides');
    must(await x.sent(2) === 2, 'two runs from one press', x.replies.map((r) => r.text));
    const [a, b] = x.made.map((t) => t.twin);
    must(a?.set && a.set === b?.set && a.n === 1 && b.n === 2, 'a pair', x.made);
    must(x.replies[0].text === x.replies[1].text && x.replies.every((r) => r.reach?.newBlock && !r.reach.newBlock.name), 'the same words, each a block of its own', x.replies.map((r) => r.reach));
    const making = await x.nodes();
    must(making.length === 2 && making.every((n) => n.state === 'making'), 'two frames at once', making);
    await h.shot('two-making', x.page);
    // the second lands first: the board is its, the other still being made beside it
    x.held[1]('moon');
    await x.node('block:moon');
    let l = await x.nodes();
    must(l.length === 2 && l[1].state === 'making' && l[1].parent === 'block:moon', 'the other is still being made', l);
    x.held[0]('tides');
    await x.node('block:tides');
    await x.page.waitForTimeout(1200);
    await h.shot('two-made', x.page);
    l = await x.nodes();
    must(l.length === 2 && l[0].id === 'block:moon' && l[1].id === 'block:tides', 'both, side by side', l);
    must(await x.page.evaluate(() => ['moon', 'tides'].every((n) => [...document.querySelectorAll(`[data-id="block:${n}"]`)].some((e) => e.textContent.includes(`The ${n}`)))), 'each holds its own content', await x.page.evaluate(() => [...document.querySelectorAll('[data-id^="block:"]')].map((e) => e.outerHTML.slice(0, 1500))));
    await pick(x, 'block:tides', 'Use this one');
    await x.until(() => window.__slBoard.nodes()[0]?.id === 'block:tides' && window.__slBoard.nodes().length === 2);
    for (let i = 0; i < 40 && !x.picks.length; i += 1) await x.page.waitForTimeout(50);
    must(x.picks.join() === 'tides' && /sl-component=tides/.test(x.page.url()), 'picked: its board, the other beside it', [x.picks, x.page.url()]);
    await x.page.waitForTimeout(400);
    await h.shot('picked', x.page);
    must(/your pick/.test(await x.page.locator('.sl-cv-stage [data-id="block:tides"] .sl-bd-lbl').innerText()) && /an alternative/.test(await x.page.locator('.sl-cv-stage [data-id="block:moon"] .sl-bd-lbl').innerText()), 'each says what it is', null);
    await pick(x, 'block:moon', 'Use this one instead');
    await x.until(() => window.__slBoard.nodes()[0]?.id === 'block:moon');
    for (let i = 0; i < 40 && x.picks.length < 2; i += 1) await x.page.waitForTimeout(50);
    must(x.picks.join() === 'tides,moon', 'the other, later', x.picks);
  });

  await step('the first way made is shown while its run goes on and the other is being made; what the second plans is its own frame\'s name: never a look of the first', async () => {
    const x = await up();
    await x.page.evaluate(() => {
      const real = window.fetch;
      window.t_streams = [];
      window.fetch = (u, o) => {
        if (!/\/api\/reply$/.test(String(u?.url || u))) return real(u, o);
        const l = { body: JSON.parse(o.body) };
        window.t_streams.push(l);
        return Promise.resolve(new Response(new ReadableStream({ start(c) { l.say = (e) => c.enqueue(new TextEncoder().encode(`data: ${JSON.stringify(e)}\n\n`)); l.end = () => c.close(); } }), { headers: { 'content-type': 'text/event-stream' } }));
      };
    });
    await x.ask('A block with the tides');
    await x.until(() => window.t_streams.length === 2);
    const at = new Date().toISOString();
    const made = (i, name, over = true) => x.page.evaluate(([n, k, when, tw, end]) => {
      const l = window.t_streams[n];
      const entry = { id: `e_${k}`, author: 'stardust', at: when, text: 'Made.', proposal: { id: `p_${k}`, ops: [], shown: true, reach: { level: 'block', block: k }, block: { name: k, title: k, twin: tw, js: 'export default function decorate() {}', sample: `<div class="${k}"><div><div>The ${k}</div></div></div>`, contract: {} } } };
      l.say({ type: 'result', entry, thread: { id: l.body.threadId, kind: 'designer', selector: '#sl-cv-new', createdAt: when, twin: tw, entries: [{ id: `d_${k}`, author: 'designer', at: when, text: l.body.text }, entry] } });
      if (end) l.end();
    }, [i, name, at, x.made[i].twin, over]);
    // the first is drawn when it is made, its own run still going on (it looks at it yet) and the other not begun
    await made(0, 'tides', false);
    await x.node('block:tides');
    await x.until(() => [...document.querySelectorAll('[data-id="block:tides"]')].some((e) => e.textContent.includes('The tides')));
    const early = await x.nodes();
    must(early.length === 2 && early[0].id === 'block:tides' && early[1].state === 'making', 'the first is there, the other being made', early);
    await h.shot('first-ready', x.page);
    await x.page.evaluate(() => window.t_streams[0].end());
    await x.page.evaluate(([when, tw]) => {
      const l = window.t_streams[1];
      const entry = { id: 'e_plan', author: 'stardust', at: when, text: 'Planned.', plan: { name: 'moon-line', title: 'Moon line', what: 'The tides as a line.' } };
      l.say({ type: 'result', entry, thread: { id: l.body.threadId, kind: 'designer', selector: '#sl-cv-new', createdAt: when, twin: tw, entries: [{ id: 'd_plan', author: 'designer', at: when, text: l.body.text }, entry] } });
    }, [at, x.made[1].twin]);
    await x.until(() => window.__slBoard.nodes().some((n) => n.name === 'Moon line'));
    const l = await x.nodes();
    must(l.length === 2 && /^pending:/.test(l[1].id) && l[1].state === 'making', 'one frame for it, by its name', l);
    await made(1, 'moon-line');
    await x.node('block:moon-line');
    must((await x.nodes()).length === 2, 'and in it, the block', await x.nodes());
  });

  await step('one way: the switch by the words, kept for the next time; a count in the words, or a question, is never doubled', async () => {
    const x = await up();
    const sw = x.page.locator('.nx-ask-twin');
    must(await sw.isVisible() && (await sw.innerText()) === 'Two ways', 'two is the default', null);
    await sw.click();
    must((await sw.innerText()) === 'One way', 'off', null);
    await h.shot('one-way', x.page);
    await x.ask('A block with the ferries');
    await x.sent(1);
    await x.page.waitForTimeout(700);
    must(x.replies.length === 1 && !x.made[0].twin && (await x.nodes()).length === 1, 'one run, one frame', [x.replies.length, x.made]);
    must(await sw.isHidden(), 'no switch once it is asked for', null);
    x.held[0]('ferries');
    await x.node('block:ferries');
    await x.visit(`${HOME}?sl-new-block`);
    await x.until(() => !!document.getElementById('sl-cv-new') && !window.__slNext.moving());
    must((await sw.innerText()) === 'One way', 'kept', null);
    await sw.click();
    await x.ask('2 variants of a block with the wind');
    await x.sent(2);
    await x.page.waitForTimeout(700);
    must(x.replies.length === 2 && !x.made.at(-1).twin, 'a count in the words is what is made', x.made);
  });

  await step('a part that shows only after a click: the card says how and opens it on the board; what its sample content leaves to fill in is listed', async () => {
    const x = await up({ entry: (n) => ({ node: `block:${n}`, from: null }), proposal: (n) => ({ ops: [{ op: 'style', css: `.${n} { padding: 24px; }` }], opens: { says: 'Pick a harbour to see its tides.', at: '.harbour' }, fill: ['the harbour master\u2019s name', 'the address the form is sent to'] }) });
    await x.page.locator('.nx-ask-twin').click();
    await x.ask('A block with the tides');
    await x.sent(1);
    x.held[0]('tides');
    await x.node('block:tides');
    const frame = x.page.locator('.sl-cv-stage [data-id="block:tides"]');
    await frame.evaluate((e) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'harbour'; b.textContent = 'North'; const p = document.createElement('p'); p.hidden = true; p.className = 'open-tides'; p.textContent = 'High at noon'; b.addEventListener('click', () => { p.hidden = false; }); e.querySelector('.tides').append(b, p); });
    await x.page.waitForTimeout(600);
    const card = x.page.locator('.nx-card.open');
    if (!(await card.count())) await x.page.locator('.nx-card [data-k=open]').first().click();
    const said = (await card.locator('.nx-more1').allInnerTexts()).map((l) => l.replace(/\s+/g, ' ').trim());
    must(/^To see all of it: Pick a harbour to see its tides\./.test(said[0]) && /^Still to fill in: the harbour master’s name, the address the form is sent to\.$/.test(said[1]), 'both said', said);
    await h.shot('rest', x.page);
    await card.locator('[data-k=open-part]').click();
    await x.until(() => [...document.querySelectorAll('.open-tides')].some((p) => !p.hidden));
    await h.shot('opened', x.page);
  });

  await step('a pick that is not kept says so, and neither is marked', async () => {
    const x = await up({ pick: { json: { error: 'no room' } } });
    await x.ask('A block with the tides');
    await x.sent(2);
    x.held[0]('tides');
    await x.node('block:tides');
    x.held[1]('moon');
    await x.node('block:moon');
    await pick(x, 'block:tides', 'Use this one');
    await x.until(() => /Not kept as your pick/.test(document.querySelector('stardust-live, [data-sl-host]')?.shadowRoot?.textContent || document.documentElement.innerText + [...document.querySelectorAll('*')].map((e) => e.shadowRoot?.textContent || '').join(' ')));
    must(/one of two/.test(await x.page.locator('.sl-cv-stage [data-id="block:tides"] .sl-bd-lbl').innerText()), 'not marked', null);
  });
};
