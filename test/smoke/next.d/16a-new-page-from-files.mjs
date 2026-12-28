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
// A new page from a brief and its pictures: what a walk through it showed to be off.
import { deflateRawSync } from 'node:zlib';
import { boardKit, must, same, sse, FIELD } from '../next-board.mjs';
import { EXT, extension } from '../next-ext.mjs';
import { PAGES_SPACE } from '../harness.mjs';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAIAAAACUFjqAAAAEklEQVR4nGOIqjiBBzGMSmNDANQWoCl4ZqdQAAAAAElFTkSuQmCC', 'base64');
const pic = (n) => ({ name: `photo-${n}.png`, mimeType: 'image/png', buffer: PNG });
const text = (name, words) => ({ name, mimeType: 'text/plain', buffer: Buffer.from(words) });
const range = (n) => [...Array(n).keys()].map((i) => i + 1);

// a Word file, as small as one can be: its parts packed as Word packs them (the names' checksums are not read)
function docx(parts) {
  const files = []; const dir = []; let at = 0;
  for (const [name, words] of Object.entries(parts)) {
    const n = Buffer.from(name); const raw = Buffer.from(words); const z = deflateRawSync(raw);
    const head = Buffer.alloc(30); head.writeUInt32LE(0x04034b50, 0); head.writeUInt16LE(8, 8); head.writeUInt32LE(z.length, 18); head.writeUInt32LE(raw.length, 22); head.writeUInt16LE(n.length, 26);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(8, 10); c.writeUInt32LE(z.length, 20); c.writeUInt32LE(raw.length, 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(at, 42);
    files.push(head, n, z); dir.push(c, n); at += 30 + n.length + z.length;
  }
  const d = Buffer.concat(dir); const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(dir.length / 2, 8); end.writeUInt16LE(dir.length / 2, 10); end.writeUInt32LE(d.length, 12); end.writeUInt32LE(at, 16);
  return Buffer.concat([...files, d, end]);
}
const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
const run = (t, more = '') => `<w:r>${more ? `<w:rPr>${more}</w:rPr>` : ''}<w:t>${t}</w:t></w:r>`;
const BRIEF = docx({
  'word/document.xml': `<?xml version="1.0"?><w:document ${W}><w:body>
    <w:p>${run('The brief', '<w:b/><w:sz w:val="36"/>')}</w:p>
    <w:p>${run('Page name: ', '<w:sz w:val="22"/>')}${run('Winter tyres, fitted', '<w:sz w:val="22"/>')}</w:p>
    <w:p><w:pPr><w:pStyle w:val="H2"/></w:pPr>${run('What it says')}</w:p>
    <w:p><w:pPr><w:numPr/></w:pPr>${run('No prices', '<w:sz w:val="22"/>')}</w:p>
    <w:p><w:pPr><w:numPr/></w:pPr>${run('See ')}<w:hyperlink r:id="r1">${run('the terms')}</w:hyperlink><w:del><w:r><w:t>struck out</w:t></w:r></w:del></w:p>
    <w:tbl><w:tr><w:tc><w:p>${run('File')}</w:p></w:tc><w:tc><w:p>${run('Alt')}</w:p></w:tc></w:tr><w:tr><w:tc><w:p>${run('a.jpg')}</w:p></w:tc><w:tc><w:p>${run('A car')}</w:p></w:tc></w:tr></w:tbl>
    <w:p><w:r><w:drawing/></w:r></w:p></w:body></w:document>`,
  'word/styles.xml': `<w:styles ${W}><w:style w:styleId="H2"><w:name w:val="heading 2"/></w:style></w:styles>`,
  'word/_rels/document.xml.rels': '<Relationships><Relationship Id="r1" Target="https://www.example.com/terms"/></Relationships>',
});

const at = new Date().toISOString();
const thread = { id: 't_np1', kind: 'designer', selector: 'main', offset: { x: 0.5, y: 0 }, label: 'New page', title: 'New page /blocks/winter', createdAt: at, newPage: { path: '/blocks/winter' }, engine: { conv: 1, sub: 1, done: true, at }, entries: [{ id: 'e_np1', author: 'designer', text: 'A page about winter', at }] };
const page = (id, words, more = {}) => ({ id, author: 'stardust', text: words, at, newPage: { path: '/blocks/winter', title: 'Winter', description: '', html: '<body><main><div><h1>Winter</h1></div></main></body>', blocks: [], images: [], ...more } });

export default async (h) => {
  const { step, up } = boardKit(h);
  const attach = async (x, files) => {
    await x.$('.nx-ask input[type=file]').setInputFiles(files);
    await x.until(() => { const r = document.querySelector('#stardust-host').shadowRoot; return window.__slNext.ask().files.length && !r.querySelector('.nx-ask .nx-ask-spin'); }, null, 60);
  };
  const note = (x) => x.$('.nx-ask .nx-ask-note').innerText();

  await step('files: twelve go with any request, their number is said, each picture is a small picture; past twenty the ones left out are named', async () => {
    const x = await up('/blocks');
    await attach(x, [text('copy.md', '# Winter tyres'), text('pictures.csv', 'file,alt'), ...range(10).map(pic)]);
    const a = await x.page.evaluate(() => { const r = document.querySelector('#stardust-host').shadowRoot; return { n: window.__slNext.ask().files.length, said: r.querySelector('.nx-ask-n')?.textContent, pics: r.querySelectorAll('.nx-ask-pic img').length, docs: r.querySelectorAll('.nx-ask-file').length }; });
    must(same(a, { n: 12, said: '2 files, 10 pictures', pics: 10, docs: 2 }), 'all twelve', a);
    await h.shot('16a-files', x.page);
    await attach(x, range(11).map((n) => pic(20 + n)));
    must((await x.nx('ask')).files.length === 23 && (await x.$('.nx-ask .nx-ask-file.no').count()) === 3 && /Stardust takes 20 files with a request\. Left out: photo-29\.png, photo-30\.png and photo-31\.png\./.test(await note(x)), 'the ones left out are named', [(await x.nx('ask')).files.length, await note(x)]);
  });

  await step('a Word file is read: headings, lists, links and tables; what was struck out is not, its pictures are said; the page is named by it', async () => {
    const x = await up('/blocks');
    const saved = [];
    await x.ctx.route('**/api/board/save', (r) => { saved.push(r.request().postDataJSON().ref); return r.continue(); });
    await attach(x, [{ name: 'brief.docx', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', buffer: BRIEF }]);
    must(saved[0]?.text === '# The brief\n\nPage name: Winter tyres, fitted\n\n## What it says\n\n- No prices\n- See [the terms](https://www.example.com/terms)\n\n| File | Alt |\n| --- | --- |\n| a.jpg | A car |', 'its words', saved[0]?.text);
    must(/brief\.docx: its words are read, the picture in it is not\. Attach it as a file to use it\./.test(await note(x)), 'its picture', await note(x));
    await x.act({ output: 'new-page' });
    await x.ask('Make a new page from this brief');
    await x.until(() => window.__slNext.ask().form === 'new-page');
    const path = () => x.$('.nx-ask .nx-ask-path input').inputValue();
    must(await path() === '/blocks/winter-tyres-fitted', 'named by the brief', await path());
    await x.$(FIELD).fill('Make a new page about returns made simple');
    must(await path() === '/blocks/winter-tyres-fitted', 'still', await path());
    await x.$('.nx-ask .nx-ask-file .as').click();
    must(await path() === '/blocks/returns-made-simple' && await x.$('.nx-ask .nx-ask-file .as').textContent() === 'to read only', 'by the request, once the file is only read', await path());
    await x.$('.nx-ask input[type=file]').setInputFiles({ name: 'old.doc', mimeType: 'application/msword', buffer: Buffer.from('x') });
    await x.until(() => /cannot read old\.doc: save it as \.docx or PDF first/.test(document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-ask .nx-ask-note').innerText));
  });

  await step('"New page" in the toolbar, over the page and over its board: its form at once; the + is for files', async () => {
    const x = await up('/blocks?sl-variants', { space: PAGES_SPACE });
    await x.board();
    must(!/New page/.test(await x.page.locator('.sl-cv-bar').innerText()), 'the board has no second one', null);
    await x.$('.nx-bar [data-n=newpage]').click();
    await x.until(() => window.__slNext.ask().form === 'new-page');
    await h.shot('16a-new-page', x.page);
    await x.key('Escape');
    await x.until(() => window.__slNext.ask().form === null);
    const y = await up('/blocks');
    // (the + holds only what is added to a request: with no gallery here, that is a file, asked for at once)
    const [chooser] = await Promise.all([y.page.waitForEvent('filechooser', { timeout: h.T(5) }), y.$('.nx-ask [data-k=attach]').click()]);
    must(chooser && !(await y.$('.nx-ask-menu').count()), 'a file, at once', null);
    await y.$('.nx-bar [data-n=newpage]').click();
    await y.until(() => window.__slNext.ask().form === 'new-page');
  });

  const made = async (more, data = null, where = '/blocks?sl-variants') => {
    const x = await up(where, { ...EXT, space: PAGES_SPACE, data: async (y) => {
      y.world.threads.push({ ...thread, entries: [...thread.entries, page('e_np2', 'An opening about winter.', more)] });
      await y.ctx.route('**/api/page/draft', (r) => r.fulfill({ json: { html: '<body><main><div><h1>Winter</h1></div></main></body>', title: 'Winter', path: '/blocks/winter', blocks: [], images: [] } }));
      await (data || ((z) => extension(z, {})))(y);
    } });
    return x;
  };
  const card = (x) => x.$('.nx-card.nx-run.open').innerText();

  await step('the card says what is not done, what is to fill in and where Stardust chose; the rest stays folded', async () => {
    const x = await made({ checks: { lines: [{ kind: 'rules', title: '1 thing you asked for is not done', items: ['No other pictures: the news part shows two more'] }, { kind: 'parts', title: 'Not on the page: 1 part', items: ['The table'] }, { kind: 'placeholders', title: '1 placeholder to fill in', items: ['The expert’s name'] }, { kind: 'chosen', title: 'Stardust chose where 1 link leads', items: ['Book a call: /contact'] }] } });
    await x.board();
    await x.page.evaluate(() => window.__slBoard.select('newpage:t_np1'));
    await x.open();
    await x.until(() => document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-card.nx-run.open .nx-ck'));
    const c = await card(x);
    const l = ['Not done as you asked', 'No other pictures: the news part shows two more', 'To fill in', 'The expert’s name', 'Stardust chose where these lead', 'Book a call: /contact', 'Not on the page: 1 part'].map((w) => c.indexOf(w));
    must(l.every((n, i) => n >= 0 && (!i || n > l[i - 1])) && !/The table/.test(c), 'said in its card', [l, c]);
    await h.shot('16a-card', x.page);
  });

  await step('a page changed by asking and then not looked at: said with its reason, never "nothing to put right"; "Look now" looks', async () => {
    let no = true;
    const x = await made({}, async (y) => {
      await extension(y, { see: () => ({ via: 'hidden frames', ms: 5, gate: { desktop: {}, phone: {} }, review: { pieces: [], measured: {}, pages: [{ slug: 'new-page', pictures: [{ part: 'the top', data: 'iVBORw0KGgo=' }] }] } }) });
      y.reviews = 0;
      await y.ctx.route('**/api/page/review', (r) => { y.reviews += 1; return r.fulfill(no ? sse({ type: 'error', message: 'Press the button once more in Stardust.' }) : sse({ type: 'result', entry: { id: 'e_r', author: 'stardust', text: 'Every part has its room. - **Left edge:** it starts where the other headings do, on a desktop.', at } }, { type: 'revised', page: false, blocks: [] })); });
    });
    await x.board();
    await x.page.evaluate(() => window.__slBoard.select('newpage:t_np1'));
    await x.act({ output: 'variants' });
    await x.ask('Say it is a cold winter');
    const live = x.live('page/change');
    await live.up();
    const next = page('e_np4', 'The heading says how cold it is.');
    await live.say({ type: 'asked', threadId: 't_np1', entry: { id: 'e_np3', author: 'designer', text: 'Say it is a cold winter', at } }, { type: 'making', tool: 'make_block', title: 'Snow strip' });
    await x.until(() => /Drawing the block “Snow strip”/.test(document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-card.nx-run.open')?.innerText || ''));
    await live.say({ type: 'result', entry: next }, { type: 'revised', page: true, blocks: [] });
    x.world.threads[0] = { ...thread, entries: [...thread.entries, page('e_np2', 'An opening about winter.'), { id: 'e_np3', author: 'designer', text: 'Say it is a cold winter', at }, next] };
    await live.end();
    await x.until(() => /did not look at the page as it is drawn/.test(document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-card.nx-run.open')?.innerText || ''), null, 40);
    await x.until(() => document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-card.nx-run.open [data-k=run-look]'));
    let c = await card(x);
    must(/drawn: press the button once more in Stardust\./.test(c) && !/nothing to put right|put right the page/i.test(c), 'said as it is', c);
    await h.shot('16a-not-looked-at', x.page);
    no = false;
    await x.$('.nx-card.nx-run.open [data-k=run-look]').click();
    await x.until(() => { const t = document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-card.nx-run.open')?.innerText || ''; return /nothing to put right|Every part has its room/i.test(t) && !/did not look/.test(t); }, null, 40);
    c = await card(x);
    must(!/Left edge/.test(c), 'its first words, not the list after them', c);
    must(x.reviews === 2 && (await x.page.evaluate(() => window.t_live['page/change'].n)) === 1, 'one look more, no change asked for', [x.reviews, c]);
    for (let i = h.problems.length - 1; i >= 0; i -= 1) if (/^page\/review: Press the button/.test(h.problems[i])) h.problems.splice(i, 1); // (the refusal this step asked for)
  });

  await step('a finished draft is there to be tried: its controls work, at a phone\'s width too; Back to the board is the page\'s own, the draft chosen', async () => {
    const x = await made({});
    await x.board();
    await x.page.evaluate(() => window.__slBoard.select('newpage:t_np1'));
    await x.page.locator('.sl-bd-tools [data-t=open]').click();
    await x.until(() => window.__slNext.where().view === 'full' && !window.__slNext.moving() && window.__slNext.draft());
    must(!(await x.page.evaluate(() => window.__stardustLive.state.select)) && await x.$('.nx-bar [data-n=width]').getAttribute('aria-disabled') !== 'true', 'in Use, the width there', null);
    await x.$('.nx-bar [data-n=width]').click();
    await x.$('.menu [data-w="390"]').click();
    await x.until(() => { const w = window.__slNext.width(); return w.w === 390 && w.drawn && !w.late; }, null, 40);
    const seen = await x.page.evaluate(() => { const d = document.querySelector('#stardust-host').shadowRoot.querySelector('.nx-sheet iframe').contentDocument; return [d.querySelectorAll('main').length, d.querySelector('main h1')?.textContent]; });
    must(same(seen, [1, 'Winter']), 'the draft alone, on a phone', seen);
    await h.shot('16a-phone', x.page);
    await x.$('.nx-bar [data-n=width]').click();
    await x.$('.menu [data-w="0"], .menu [data-w=""]').first().click();
    await x.until(() => !window.__slNext.width().w);
    const w = await x.nx('where');
    must(w.crumbs[0].name !== '' && w.crumbs[0].way, 'where', w);
    await x.key('b');
    await x.board();
    must(/\?sl-variants/.test(x.page.url()) && (await x.nx('board')).sel === 'newpage:t_np1', 'the page\'s board, the draft chosen', [x.page.url(), (await x.nx('board')).sel]);
    // its tools leave its name to be read, with all of it in view; its own block that is on is no change of the live page
    await x.page.evaluate(() => { const s = window.__stardustLive.state; s.threads.find((t) => t.id === 't_np1').entries.push({ id: 'e_b', author: 'stardust', text: 'Snow strip', at: new Date().toISOString(), proposal: { id: 'p_b', ops: [{ op: 'style', css: '.snow{color:red}' }], block: { name: 'snow', title: 'Snow strip' } } }); window.__stardustLive.removePatch('p_comment1'); window.__stardustLive.applyPatch({ id: 'p_b', ops: [{ op: 'style', css: '.snow{color:red}' }] }); });
    await x.page.locator('[data-size=menu]').click();
    await x.page.locator('.nx-sizes [data-m=fit]').click();
    await x.page.evaluate(() => window.__slBoard.render());
    await x.page.waitForTimeout(700);
    const at2 = await x.page.evaluate(() => ({ tools: document.querySelector('.sl-bd-tools').getBoundingClientRect().bottom, name: Math.min(...[...document.querySelectorAll('.sl-bd-lbl')].map((l) => l.getBoundingClientRect().top)), live: document.querySelector('.sl-bd-lbl').innerText, on: [...document.querySelectorAll('style')].some((x) => x.textContent.includes('.snow')) || [...document.adoptedStyleSheets].some((x) => [...x.cssRules].some((r) => r.cssText.includes('.snow'))) }));
    await h.shot('16a-fit', x.page);
    must(at2.tools <= at2.name + 1, 'the tools above the name', at2);
    must(!/change/.test(at2.live) && at2.on, 'the live page counts its own changes only', at2);
  });

  await step('the controls of a new block are used once: what does nothing, what fails and what is never shown are said; a photo drawn as an icon and a button without room too', async () => {
    const x = await up('/blocks');
    const see = (js, extra = '') => x.page.evaluate(async ([code, more]) => {
      const f = document.createElement('iframe'); f.style.cssText = 'position:fixed;inset:0;width:1200px;height:800px;border:0'; document.body.append(f);
      const d = f.contentDocument; d.open(); d.write(`<!doctype html><body><main><div data-block-name="car"><div class="track" style="display:flex;overflow-x:auto;scroll-behavior:smooth;gap:16px;width:900px">${[1, 2, 3, 4, 5].map((n) => `<div class="s" style="flex:0 0 400px;height:200px"><h3>Step ${n}</h3></div>`).join('')}</div><button class="prev" aria-label="Previous step">p</button><button class="next" aria-label="Next step">n</button></div>${more}</main></body><script>(()=>{const T=document.querySelector('.track'),S=[...document.querySelectorAll('.s')],pr=document.querySelector('.prev'),nx=document.querySelector('.next');let i=0;${code}})()<\/script>`); d.close();
      const out = await window.__slPress(d, ['car'], 'the block {}'); const tight = window.__slTight(d.querySelector('main'), 'here'); f.remove(); return { out, tight };
    }, [js, extra]);
    const go = (last) => `const go=(n)=>{i=Math.max(0,Math.min(${last},n));T.scrollTo({left:S[i].offsetLeft-T.offsetLeft,behavior:'smooth'});};nx.onclick=()=>go(i+1);pr.onclick=()=>go(i-1);`;
    let r = await see(go(4));
    must(!r.out.length, 'one that works', r);
    r = await see('');
    must(r.out.length === 1 && /"Next step" does nothing when pressed/.test(r.out[0]), 'one that does nothing', r);
    r = await see('nx.onclick=()=>{throw new Error("no such item")};');
    must(/pressing "Next step" fails: .*no such item/.test(r.out[0]) && r.out.length === 1, 'one that fails', r);
    for (let i = h.problems.length - 1; i >= 0; i -= 1) if (/no such item/.test(h.problems[i])) h.problems.splice(i, 1); // (meant)
    r = await see(go(2));
    must(r.out.some((l) => /never brings the item "Step 5" into view/.test(l)), 'one that stops early', r);
    const photo = await x.page.evaluate(() => { const c = document.createElement('canvas'); c.width = 600; c.height = 400; c.getContext('2d').fillRect(0, 0, 300, 400); return c.toDataURL(); });
    r = await see(go(4), `<div style="padding-top:40px"><img alt="A house" src="${photo}" style="width:60px"><p style="margin:0"><a href="#">Book a call</a></p></div></main><footer style="background:#123;height:200px"></footer>`);
    must(r.tight.length === 2 && /a photo is drawn as small as an icon \("A house" 60 by 40px\)/.test(r.tight[0]) && /"Book a call" stands right against the end of its part, where the footer begins/.test(r.tight[1]), 'too small, and no room', r.tight);
  });
};
