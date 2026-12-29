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
// The overlay's reading of markup an operation brings (overlay.js opMarkup), in a real browser and on a blank page of its own (no server, no
// network): what can run or load by itself is taken out before the markup is in the page, the rest is kept as written, an icon's parts
// stay SVG, and applyPatch puts markup in only through it. The Figma add-on's reading of an icon (figma.js iconIn) is held the same way.
//   node test/smoke/op-markup.mjs
import { chromium } from 'playwright';
import { fenced } from './harness.mjs';
import { readFile } from 'node:fs/promises'; import path from 'node:path'; import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url)); const src = await readFile(path.join(HERE, '../../packages/overlay/src/overlay.js'), 'utf8');
const results = []; const check = (ok, what, more = '') => { results.push(ok); console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${ok || !more ? '' : `\n     ${more}`}`); };
const a = src.indexOf('// [op-markup]'), b = src.indexOf('// [/op-markup]'); check(a > 0 && b > a, 'overlay.js has the one function markup goes through (opMarkup)');
// applyPatch and the plan's replay put an operation's markup in through it only
const lines = src.split('\n'); const used = lines.map((l, i) => [i + 1, l]).filter(([, l]) => /innerHTML = (String\()?o\.html/.test(l)).map(([n]) => n);
check(a > 0 && used.length === 0, "no line sets an operation's markup as innerHTML by itself", `lines ${used.join(', ')}`);
if (a > 0 && b > a) {
  const browser = await chromium.launch(); const page = await (await fenced(await browser.newContext())).newPage(); const errors = []; page.on('pageerror', (e) => errors.push(String(e)));
  await page.setContent('<main><div class="hero"><h1>Title</h1><svg id="icon" viewBox="0 0 24 24"><path d="M0 0"></path></svg></div></main>');
  const out = await page.evaluate(async (fn) => { // eslint-disable-next-line no-new-func
    const opMarkup = new Function(`${fn}\nreturn opMarkup;`)(); const hero = document.querySelector('.hero'); const put = (html) => { const box = document.createElement('div'); box.append(...opMarkup(html).content.childNodes); hero.append(box); return box; };
    const kept = put('<div class="badge" data-marker="1" style="color: red"><a href="/tickets" class="button" target="_blank">Tickets</a><picture><source srcset="./a.png 750w"><img src="./a.png" alt="A"></picture><button type="button" aria-label="Go">Go</button><style>.badge { gap: 4px; }</style></div>');
    const runs = put('<img src="x" onerror="window.MARKER = 1"><svg onload="window.MARKER = 2"><script>window.MARKER = 3</script><a xlink:href="javascript:window.MARKER = 4"><text>t</text></a></svg><iframe src="javascript:window.MARKER = 5"></iframe><iframe srcdoc="x"></iframe><frame src="/x"><object data="x"></object><embed src="x"><base href="https://www.example.com/"><meta http-equiv="refresh" content="0"><link rel="stylesheet" href="x.css"><script src="x.js"></script>'
      + '<a id="l1" href="javascript:window.MARKER = 6">a</a><a id="l2" href=" JaVa\tScRiPt:window.MARKER = 7">b</a><a id="l3" href="jav&#97;script:window.MARKER = 8">c</a><a id="l4" href="vbscript:x">d</a><a id="l5" href="data:text/html,x">e</a><a id="l6" href="/ok">f</a><form id="f1" action="javascript:window.MARKER = 9"><button id="b1" formaction="javascript:window.MARKER = 10">g</button></form><input id="i1" autofocus onfocus="window.MARKER = 11"><details open ontoggle="window.MARKER = 12">h</details><p id="p1" ONCLICK="window.MARKER = 13">i</p>');
    const icon = document.getElementById('icon'); icon.replaceChildren(...opMarkup('<circle cx="5" cy="5" r="2" onclick="window.MARKER = 14"></circle><script>window.MARKER = 15</script>', icon).content.childNodes);
    for (const id of ['l1', 'l2', 'l3', 'l4', 'l5', 'p1']) document.getElementById(id)?.click(); // (not the form's button: with its address gone it would send the form to this page) await new Promise((r) => { setTimeout(r, 400); });
    return { marker: window.MARKER ?? null, kept: kept.innerHTML, left: [...runs.querySelectorAll('script, iframe, frame, object, embed, base, meta, link')].map((e) => e.localName), on: [...hero.querySelectorAll('*')].flatMap((e) => [...e.attributes].filter((x) => /^on/i.test(x.name)).map((x) => `${e.localName}.${x.name}`)),
      hrefs: ['l1', 'l2', 'l3', 'l4', 'l5', 'l6'].map((id) => document.getElementById(id)?.getAttribute('href')), action: document.getElementById('f1')?.getAttribute('action'), formaction: document.getElementById('b1')?.getAttribute('formaction'), xlink: runs.querySelector('svg a')?.getAttribute('xlink:href') ?? null,
      circle: icon.firstElementChild?.namespaceURI, iconKids: [...icon.children].map((e) => e.localName), base: document.baseURI, here: location.href };
  }, src.slice(a, b));
  check(out.marker === null && errors.length === 0, 'nothing of the markup ran, on its own or when pressed', `MARKER ${out.marker} ${errors.join(' | ')}`);
  check(out.kept === '<div class="badge" data-marker="1" style="color: red"><a href="/tickets" class="button" target="_blank">Tickets</a><picture><source srcset="./a.png 750w"><img src="./a.png" alt="A"></picture><button type="button" aria-label="Go">Go</button><style>.badge { gap: 4px; }</style></div>', 'ordinary markup is in the page as written', out.kept);
  check(out.left.length === 0, 'a script, a frame, an object, an embed, a base, a meta and a link are taken out', out.left.join(', '));
  check(out.on.length === 0, 'no attribute whose name begins with "on" is left', out.on.join(', '));
  check(JSON.stringify(out.hrefs) === JSON.stringify([null, null, null, null, null, '/ok']) && out.action === null && out.formaction === null && out.xlink === null, 'an address that begins javascript:, vbscript: or data:text/html is taken out, however it is spelled; a path stays', JSON.stringify([out.hrefs, out.action, out.formaction, out.xlink]));
  check(out.circle === 'http://www.w3.org/2000/svg' && out.iconKids.join() === 'circle', "an icon's parts are read as the icon's own (SVG), without what runs", `${out.circle} ${out.iconKids}`);
  check(out.base === out.here, "the page's base address is its own");
  // a person's own words go into the content a run starts from the same way (nxOwnPlain, the new interface): what a content operation
  // brings is read by opMarkup before its words are in that content
  const po = lines.findIndex((l) => /^ {2}function nxOwnPlain\(plain\) \{$/.test(l)); const pe = po < 0 ? -1 : lines.findIndex((l, i) => i > po && l === '  }');
  check(po > 0 && pe > po, "overlay.js has the one function that puts a person's own words into the content a run starts from (nxOwnPlain)");
  if (po > 0 && pe > po) {
    const own = await page.evaluate(([ops, fn]) => { // eslint-disable-next-line no-new-func
      const frame = new DOMParser().parseFromString('<main><div><h1 id="o1">Title</h1><p id="o2">Some words here</p><p id="o3">Old text</p></div></main>', 'text/html');
      const list = [{ id: 'c1', ops: [{ op: 'content', target: '#o1', html: 'New <b class="x" onclick="window.MARKER = 80">title</b><script>window.MARKER = 81</script>' },
        { op: 'content', target: '#o2', html: 'Read <a href="javascript:window.MARKER = 82">this</a>, <a href=" JaVa\tScRiPt:window.MARKER = 83">that</a> and <a href="/about" class="x" target="_blank">the rest</a>' },
        { op: 'content', target: '#o3', index: 0, html: '<em onmouseover="window.MARKER = 84">now</em><iframe src="javascript:window.MARKER = 85"></iframe>' }] }];
      const nxOwnPlain = new Function('list', 'frame', `${ops}\nconst nxOwnList = () => list; const nxFrameDoc = () => frame; const nxNorm = (x) => String(x || '').replace(/\\s+/g, ' ').trim(); const nxFrameBare = (f) => f(); const nxOwnName = (id) => id; const nxAdd = (l, x) => { if (!l.includes(x)) l.push(x); };\n${fn}\nreturn nxOwnPlain;`)(list, frame);
      const got = nxOwnPlain('<main><div><h1>Title</h1><p>Some words here</p><p>Old text</p></div></main>'); return { plain: got.plain, own: got.own };
    }, [src.slice(a, b), lines.slice(po, pe + 1).join('\n')]);
    check(own.plain === '<main><div><h1>New <b>title</b></h1><p>Read <a>this</a>, <a>that</a> and <a href="/about">the rest</a></p><p><em>now</em></p></div></main>' && own.own.with.join() === 'c1' && own.own.without.length === 0, "a person's own words are in that content as written: the text, and what is inline with its address", JSON.stringify(own));
    check(!/MARKER|script:/i.test(own.plain), "that content holds no script's text, no handler and no address that runs", own.plain);
  }
  await browser.close();
}
// an attr operation is judged by the element it lands on (opAttr), in both places that set an operation's attributes
const loops = lines.map((l, i) => [i + 1, l]).filter(([, l]) => /of Object\.entries\(o\.set \|\| \{\}\)\) \w+\.setAttribute\(k, v\)/.test(l)).map(([n]) => n);
check(a > 0 && /function opAttr\(/.test(src.slice(a, b)) && loops.length === 0, "no line sets an operation's attributes by itself (opAttr says what may be set where)", `lines ${loops.join(', ')}`);
if (a > 0 && /function opAttr\(/.test(src.slice(a, b))) {
  const browser = await chromium.launch(); const page = await (await fenced(await browser.newContext())).newPage();
  await page.setContent('<head><link id="x6" rel="stylesheet" href="data:text/css,"></head><main><a id="x1" href="/ok">a</a><iframe id="x2" src="about:blank"></iframe><form id="x3" action="/ok"></form><p id="x4">p</p><img id="x5" src="./a.png" srcset="./a.png 2x"></main>');
  const out = await page.evaluate(async (fn) => { // eslint-disable-next-line no-new-func
    const opAttr = new Function(`${fn}\nreturn opAttr;`)(); const put = (id, o) => { const el = document.getElementById(id); const may = opAttr(el, o); if (!may) return null; for (const [k, v] of may.set) el.setAttribute(k, v); for (const k of may.remove) el.removeAttribute(k); return may.set.map(([k]) => k).join(); };
    const did = { frame: put('x2', { set: { src: 'https://www.example.com/marker', title: 't' } }), sheet: put('x6', { set: { href: 'https://www.example.com/marker.css' } }), form: put('x3', { set: { action: 'https://www.example.com/marker', class: 'm' } }), formMark: put('x3', { set: { 'data-slp': 'c-1', action: 'https://www.example.com/marker' } }),
      p: put('x4', { set: { onclick: 'window.MARKER = 30', ONMOUSEOVER: 'window.MARKER = 31', class: 'ok', title: 't' } }), runs: put('x1', { set: { href: ' JaVa\tScRiPt:window.MARKER = 32' } }), link: put('x1', { set: { title: 'Tickets' } }), img: put('x5', { set: { src: './b.png' }, remove: ['srcset'] }) };
    document.getElementById('x4').click(); document.getElementById('x1').addEventListener('click', (e) => e.preventDefault()); document.getElementById('x1').click(); await new Promise((r) => { setTimeout(r, 300); });
    const at = (id, k) => document.getElementById(id).getAttribute(k);
    return { did, marker: window.MARKER ?? null, now: [at('x2', 'src'), at('x2', 'title'), at('x6', 'href'), at('x3', 'action'), at('x3', 'class'), at('x3', 'data-slp'), at('x4', 'class'), at('x4', 'onclick'), at('x1', 'href'), at('x1', 'title'), at('x5', 'src'), at('x5', 'srcset')] };
  }, src.slice(a, b));
  check(out.marker === null && JSON.stringify(out.now) === JSON.stringify(['about:blank', null, 'data:text/css,', '/ok', null, 'c-1', 'ok', null, '/ok', 'Tickets', './b.png', null]), "a frame, a style sheet's link and a form keep their attributes (a form takes the add-on's mark only); a handler and an address that runs are not set; the rest is", JSON.stringify(out));
  await browser.close();
}
// a draft's document (a new page, a variant, a migrated page) is cleaned the same way before its sections are in the page: pvDrawDoc parses
// it in a document of its own, cleans that (opClean), and only then writes main's contents into the page
const draw = lines.find((l) => /async function pvDrawDoc\(/.test(l)) || ''; const drawAt = lines.indexOf(draw); const body = lines.slice(drawAt, drawAt + 8).join('\n');
check(a > 0 && /function opClean\(root\)/.test(src.slice(a, b)) && body.indexOf('opClean(src)') > 0 && body.indexOf('opClean(src)') < body.indexOf('pvHtml('), "a draft's document is cleaned (opClean) before pvDrawDoc puts its sections in the page");
if (a > 0 && /function opClean\(root\)/.test(src.slice(a, b))) {
  const browser = await chromium.launch(); const page = await (await fenced(await browser.newContext())).newPage(); const errors = []; page.on('pageerror', (e) => errors.push(String(e)));
  await page.setContent('<body><header></header><main><div><p>the page it is drawn on</p></div></main><footer></footer></body>');
  const out = await page.evaluate(async (fn) => { // eslint-disable-next-line no-new-func
    const opClean = new Function(`${fn}\nreturn opClean;`)();
    const fine = '<div><h1 id="t">Our team</h1><p>Who we are. <a id="d6" href="/about" title="About">About</a></p><picture><source type="image/webp" srcset="./a.png?width=750" media="(min-width: 600px)"><img loading="lazy" alt="A" src="./a.png" width="16" height="9"></picture><div class="cards wide"><div><div><p>Ana</p></div><div><p><a href="mailto:a@example.com">Write</a></p></div></div></div><div class="section-metadata"><div><div>Style</div><div>calm</div></div></div></div>';
    const runs = '<div><p id="d0" onclick="window.MARKER = 40">x</p><img src="x" onerror="window.MARKER = 41"><svg onload="window.MARKER = 42"><script>window.MARKER = 43</script></svg><svg/onload="window.MARKER = 44"></svg><iframe src="javascript:window.MARKER = 45"></iframe><iframe srcdoc="x"></iframe><object data="x"></object><embed src="x"><meta http-equiv="refresh" content="0;url=https://www.example.com/"><link rel="stylesheet" href="x.css"><base href="https://www.example.com/">'
      + '<a id="d1" href="javascript:window.MARKER = 46">a</a><a id="d2" href=" JaVa\tScRiPt:window.MARKER = 47">b</a><a id="d3" href="jav&#97;script:window.MARKER = 48">c</a><details open ontoggle="window.MARKER = 49">d</details><math><a id="d4" xlink:href="javascript:window.MARKER = 50">z</a></math></div>'
      // markup written as text inside a value (a < kept as &lt;): it stays a value through the second reading, whatever element holds it
      + '<div><p title="&lt;/p&gt;&lt;img src=x onerror=&quot;window.MARKER = 51&quot;&gt;">v</p><svg viewBox="0 0 1 1"><title><a title="&lt;/title&gt;&lt;img src=x onerror=&quot;window.MARKER = 52&quot;&gt;">t</a></title><desc><p title="&lt;/desc&gt;&lt;/svg&gt;&lt;img src=x onerror=&quot;window.MARKER = 53&quot;&gt;">d</p></desc></svg>'
      + '<table><tr><td title="&lt;/td&gt;&lt;/table&gt;&lt;img src=x onerror=&quot;window.MARKER = 54&quot;&gt;">c</td></tr></table><select><option title="&lt;/select&gt;&lt;img src=x onerror=&quot;window.MARKER = 55&quot;&gt;">o</option></select><a href="/x" title="&quot;&gt;&lt;img src=x onerror=&quot;window.MARKER = 56&quot;&gt;">l</a><img alt="a &lt; b &gt; c" src="./a.png"></div>';
    // as pvDrawDoc does: parsed where nothing runs, cleaned there, then main's contents written into the page
    const srcMain = new DOMParser().parseFromString(`<body><header></header><main>${fine}${runs}</main><footer></footer></body>`, 'text/html').querySelector('main'); opClean(srcMain);
    const main = document.querySelector('main'); main.innerHTML = srcMain.innerHTML;
    for (const id of ['d0', 'd1', 'd2', 'd3', 'd4']) document.getElementById(id)?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })); await new Promise((r) => { setTimeout(r, 400); });
    return { marker: window.MARKER ?? null, first: main.firstElementChild.outerHTML === fine, got: main.firstElementChild.outerHTML, left: [...main.querySelectorAll('script, iframe, frame, object, embed, base, meta, link')].map((e) => e.localName),
      on: [...main.querySelectorAll('*')].flatMap((e) => [...e.attributes].filter((x) => /^on/i.test(x.name)).map((x) => `${e.localName}.${x.name}`)), hrefs: ['d1', 'd2', 'd3', 'd6'].map((id) => document.getElementById(id)?.getAttribute('href')), xlink: document.getElementById('d4')?.getAttribute('xlink:href') ?? null, base: document.baseURI, here: location.href, alt: main.querySelector('img[alt^="a "]')?.getAttribute('alt') ?? null, broken: main.querySelectorAll('img[src="x"]').length };
  }, src.slice(a, b));
  check(out.marker === null && errors.length === 0, "nothing of a draft's document ran, on its own or when pressed", `MARKER ${out.marker} ${errors.join(' | ')}`);
  check(out.alt === 'a < b > c' && out.broken === 1, 'markup written as text inside a value stays a value: no element comes out of it', JSON.stringify([out.alt, out.broken]));
  check(out.first, "a draft's ordinary sections are in the page as written (headings, links, pictures, a block's rows, section metadata)", out.got);
  check(out.left.length === 0 && out.on.length === 0 && JSON.stringify(out.hrefs) === JSON.stringify([null, null, null, '/about']) && out.xlink === null && out.base === out.here, "a draft's document keeps no script, frame, object, embed, base, meta or link, no handler and no address that runs", JSON.stringify(out));
  await browser.close();
}
// the Figma add-on's reading of an icon on its way into the page (figma.js iconIn), the same way
const fig = await readFile(path.join(HERE, '../../packages/figma/addon/figma.js'), 'utf8'); const fa = fig.indexOf('// [icon-in]'), fb = fig.indexOf('// [/icon-in]');
check(fa > 0 && fb > fa && /iconIn\(root\)/.test(fig.slice(fb)), 'figma.js has the one function an icon goes through (iconIn), and setSvg uses it');
if (fa > 0 && fb > fa) {
  const browser = await chromium.launch(); const page = await (await fenced(await browser.newContext())).newPage(); await page.setContent('<main><svg id="icon" viewBox="0 0 24 24"><path d="M0 0"></path></svg></main>');
  const out = await page.evaluate(async (fn) => { // eslint-disable-next-line no-new-func
    const iconIn = new Function(`${fn}\nreturn iconIn;`)();
    const doc = new DOMParser().parseFromString('<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" onload="window.MARKER = 20" viewBox="0 0 24 24"><g onclick ="window.MARKER = 21" id="g1"><path d="M1 1L9 9" fill="url(#p)"/></g><script>window.MARKER = 22</script><a id="a1" xlink:href="javascript:window.MARKER = 23"><circle cx="5" cy="5" r="2"/></a><foreignObject><p onclick="window.MARKER = 24">x</p></foreignObject></svg>', 'image/svg+xml');
    const root = iconIn(doc.documentElement); const icon = document.getElementById('icon'); icon.replaceChildren(...[...root.childNodes].map((c) => document.importNode(c, true)));
    for (const id of ['g1', 'a1']) document.getElementById(id)?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })); await new Promise((r) => { setTimeout(r, 400); });
    return { marker: window.MARKER ?? null, kids: [...icon.children].map((e) => e.localName), on: [...icon.querySelectorAll('*'), root].flatMap((e) => [...e.attributes].filter((x) => /^on/i.test(x.name)).map((x) => `${e.localName}.${x.name}`)), xlink: document.getElementById('a1')?.getAttribute('xlink:href') ?? null, fill: icon.querySelector('path')?.getAttribute('fill') };
  }, fig.slice(fa, fb));
  check(out.marker === null, 'nothing of the icon ran, on its own or when pressed', `MARKER ${out.marker}`);
  check(out.kids.join() === 'g,a' && out.on.length === 0 && out.xlink === null && out.fill === 'url(#p)', "the icon's shapes are in the page as drawn, without a script, HTML inside it, a handler or an address that runs", JSON.stringify(out));
  await browser.close();
}
// the board's frame of the page is drawn a change's operations the same way (nxFrameOp, the new interface): what an operation brings is
// cleaned before it is in the frame, and an attr operation is judged by the element it lands on
const fo = lines.findIndex((l) => /^ {2}function nxFrameOp\(doc, patch, o\) \{$/.test(l)); const fe = fo < 0 ? -1 : lines.findIndex((l, i) => i > fo && l === '  }');
check(fo > 0 && fe > fo, "overlay.js has the one function that draws a change's operation on the board's frame of the page (nxFrameOp)");
if (a > 0 && b > a && fo > 0 && fe > fo) {
  const browser = await chromium.launch(); const page = await (await fenced(await browser.newContext())).newPage(); const errors = []; page.on('pageerror', (e) => errors.push(String(e)));
  await page.setContent('<main><div class="hero"><h1 id="t">Title</h1><p id="x1">words</p><a id="x2" href="/ok">a link</a><svg id="icon" viewBox="0 0 24 24"><path d="M0 0"></path></svg></div></main>');
  const out = await page.evaluate(async ([ops, fn]) => { // eslint-disable-next-line no-new-func
    const nxFrameOp = new Function(`${ops}\nconst FC = { undo: [] }; const pvHtml = (win, el, html) => { el.innerHTML = html; };\n${fn}\nreturn nxFrameOp;`)(); const draw = (o) => nxFrameOp(document, {}, o);
    draw({ op: 'insert', parent: '.hero', html: '<p id="f0" onclick="window.MARKER = 60">added</p><img id="f5" src="x" onerror="window.MARKER = 61"><script>window.MARKER = 62</script><iframe src="javascript:window.MARKER = 63"></iframe>' });
    draw({ op: 'content', target: '#t', html: 'New <b id="f1" onclick="window.MARKER = 64">title</b><img src="x" onerror="window.MARKER = 65">' });
    draw({ op: 'content', target: '#icon', html: '<path id="f2" d="M1 1L9 9" onclick="window.MARKER = 66"/><script>window.MARKER = 67</script>' });
    draw({ op: 'content', target: '#x1', index: 0, html: '<i id="f4" onclick="window.MARKER = 68">more</i>' });
    draw({ op: 'wrap', target: '#x1', html: '<div id="f3" onclick="window.MARKER = 69"></div>' });
    draw({ op: 'attr', target: '#x1', set: { onclick: 'window.MARKER = 70', title: 'kept' } }); draw({ op: 'attr', target: '#x2', set: { href: 'javascript:window.MARKER = 71', rel: 'kept' } });
    for (const id of ['f0', 'f1', 'f2', 'f3', 'f4', 'x1']) document.getElementById(id)?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })); await new Promise((r) => { setTimeout(r, 400); });
    const hero = document.querySelector('.hero'); const at = (id) => document.getElementById(id);
    return { marker: window.MARKER ?? null, on: [...hero.querySelectorAll('*')].flatMap((e) => [...e.attributes].filter((x) => /^on/i.test(x.name)).map((x) => `${e.localName}.${x.name}`)), left: [...hero.querySelectorAll('script, iframe')].map((e) => e.localName),
      there: ['f0', 'f1', 'f2', 'f3', 'f4', 'f5'].filter((id) => at(id)).join(), title: at('t').textContent, svg: at('f2')?.namespaceURI === 'http://www.w3.org/2000/svg', wrapped: at('f3')?.contains(at('x1')) === true, x1: at('x1').getAttribute('title'), x2: `${at('x2').getAttribute('href')} ${at('x2').getAttribute('rel')}` };
  }, [src.slice(a, b), lines.slice(fo, fe + 1).join('\n')]);
  check(out.marker === null && errors.length === 0, 'nothing an operation brought ran in the frame, on its own or when pressed', `MARKER ${out.marker} ${errors.join(' | ')}`);
  check(out.there === 'f0,f1,f2,f3,f4,f5' && out.title === 'New title' && out.svg && out.wrapped && out.x1 === 'kept' && out.x2 === '/ok kept', "a change's ordinary markup and attributes are in the frame as written", JSON.stringify(out));
  check(out.on.length === 0 && out.left.length === 0, 'the frame keeps no script, frame or handler an operation brought', JSON.stringify(out));
  await browser.close();
}
console.log(`${results.filter(Boolean).length} of ${results.length} hold`); process.exit(results.every(Boolean) ? 0 : 1);
