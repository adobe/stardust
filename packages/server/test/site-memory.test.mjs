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
// The site's memory (sitememory.mjs): two people on one site, one with GitHub access to its repository and one without. Access is the server's
// own check with GitHub (a token on one call, never kept); a person's preference promoted to the site by them; the site's items read by
// everyone and changed only with access; the records written with access read by everyone as the site's; rules written into DESIGN.md.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { createHandler } from '../src/handlers.mjs';
import { memoryWith } from '../src/memorydb.mjs';
import { nodeDb } from '../src/db-node.mjs';
import { recordOf } from '../src/records.mjs';
import { githubAccess, accessNow, itemOf, ownPrefs, sharedView, siteBrief, siteKeyOf, ACCESS_FRESH } from '../src/sitememory.mjs';
import { rulesMd, rulesOf, writeRules, RULES_PART } from '../src/site-write.mjs';
import { makeCtx, URL_ATTEND, PID } from './helpers.mjs';

const SITE = 'main--demo--example.aem.page'; const KEY = 'repo:example/demo';
const PEOPLE = { ana: { email: 'ana@example.com', name: 'Ana', userId: 'U_ANA', via: 'session' }, ben: { email: 'ben@example.com', name: 'Ben', userId: 'U_BEN', via: 'session' } };
const signedIn = createHandler({ auth: { config: { required: true, signIn: null }, user: async (ctx, req) => PEOPLE[req.body?.who] || { email: '', name: '', first: '', via: 'anonymous' } } });
// GitHub as the server sees it: Ana's token can push to example/demo, Ben's can only read it
const TOKENS = { ana: 'ghp_anaTOKEN000000000000000000000', ben: 'ghp_benTOKEN000000000000000000000' };
const github = (asked = []) => async (url, init) => { asked.push(url); const tok = String(init?.headers?.authorization || '').replace(/^Bearer /, '');
  if (!/\/repos\/example\/demo$/.test(url)) return new Response('{}', { status: 404 });
  if (tok === TOKENS.ana) return Response.json({ permissions: { push: true, pull: true } }); if (tok === TOKENS.ben) return Response.json({ permissions: { push: false, pull: true } });
  return new Response('{}', { status: 401 }); };
const as = (ctx, who, route, body = {}, gh = null) => signedIn({ method: 'POST', route, body: { url: URL_ATTEND, who, space: `sp_${who}1`, ...body }, query: {}, ...(gh ? { ghToken: gh } : {}) }, ctx);
const withDb = () => { const asked = []; return { ...makeCtx({}), db: nodeDb(':memory:'), ghFetch: github(asked), asked }; };
// a record of a person's on the page, as an action leaves it (its preferences and what was ruled out are the person's own words)
async function seedRecord(ctx, who, extra = {}) { const mem = memoryWith({ db: ctx.db, store: ctx.store, person: PEOPLE[who].userId, space: `sp_${who}1` });
  const r = recordOf({ action: 'variants', step: 'run', by: `p:${PEOPLE[who].userId}`, scope: { site: SITE, page: PID, path: '/attend' }, changes: [{ what: `${who}'s variant`, status: 'made', on: `variant:/attend/variants/set-1/${who}` }], ...extra });
  await mem.saveRecord(PID, r); await mem.notePage(SITE, { pid: PID, url: URL_ATTEND, name: 'Attend' }); return r; }

describe('site memory: who has GitHub access to the site', () => {
  test('GitHub\'s own answer: push or not, a refused token, a repository it cannot see; a failure keeps nothing', async () => {
    const f = github(); assert.deepEqual(await githubAccess({ token: TOKENS.ana, repo: 'example/demo', fetch: f }), { push: true, why: 'push' });
    assert.deepEqual(await githubAccess({ token: TOKENS.ben, repo: 'example/demo', fetch: f }), { push: false, why: 'no-push' });
    assert.equal((await githubAccess({ token: 'ghp_someoneELSE00000000000000000000', repo: 'example/demo', fetch: f })).why, 'token-refused');
    assert.equal((await githubAccess({ token: TOKENS.ana, repo: 'example/other', fetch: f })).why, 'not-visible');
    assert.equal((await githubAccess({ token: 'short', repo: 'example/demo', fetch: f })).why, 'no-token');
    assert.equal((await githubAccess({ token: TOKENS.ana, repo: 'example/demo', fetch: async () => new Response('', { status: 502 }) })).error, true);
    assert.deepEqual(accessNow({ push: true, at: new Date(Date.now() - ACCESS_FRESH - 1000).toISOString() }), { has: false, why: 'expired' });
  });

  test('memory/site/access: checked with the token the request carries, kept for the person (never the token); without one, the answer kept', async () => {
    const ctx = withDb();
    assert.deepEqual((await as(ctx, 'ana', 'memory/site/access')).body, { has: false, why: 'not-checked', repo: 'example/demo', at: null, says: "No GitHub token given. You see the site's memory and change only yours.", fix: 'add', checked: false });
    const a = (await as(ctx, 'ana', 'memory/site/access', {}, TOKENS.ana)).body; assert.equal(a.has, true); assert.equal(a.checked, true);
    assert.equal(ctx.asked.length, 1); assert.ok(!JSON.stringify(await ctx.db.prepare('SELECT * FROM access').all()).includes('ghp_'));
    // asked again soon: the kept yes, GitHub not asked again; without a token: the kept yes
    assert.equal((await as(ctx, 'ana', 'memory/site/access', {}, TOKENS.ana)).body.has, true); assert.equal(ctx.asked.length, 1);
    assert.equal((await as(ctx, 'ana', 'memory/site/access')).body.has, true);
    // Ben's token can read the repository, not push: no access, and asked again each time (access given later counts at once)
    const b = (await as(ctx, 'ben', 'memory/site/access', {}, TOKENS.ben)).body; assert.equal(b.has, false); assert.equal(b.why, 'no-push');
    await as(ctx, 'ben', 'memory/site/access', {}, TOKENS.ben); assert.equal(ctx.asked.length, 3);
    // a page off a repository: nobody changes its memory here
    assert.equal((await as(ctx, 'ana', 'memory/site/access', { url: 'https://www.example.com/x' }, TOKENS.ana)).body.why, 'no-repo');
  });
});

describe('site memory: two people on one site, one with access and one without', () => {
  const setup = async () => { const ctx = withDb();
    const ra = await seedRecord(ctx, 'ana', { prefs: ['no sticky bars on phones'], ruledOut: ['a carousel in the hero'] });
    const rb = await seedRecord(ctx, 'ben', { prefs: ['bigger body text on this page'] });
    await as(ctx, 'ana', 'memory/site/access', {}, TOKENS.ana); return { ctx, ra, rb }; };

  test('Ana promotes her own preference; Ben sees it, in the memory view and in his brief, and cannot change it', async () => {
    const { ctx, ra, rb } = await setup();
    const mine = (await as(ctx, 'ana', 'memory/site')).body; assert.equal(mine.access.has, true); assert.deepEqual(mine.mine.map((x) => [x.kind, x.says]), [['preference', 'no sticky bars on phones'], ['ruled-out', 'a carousel in the hero']]);
    const p = await as(ctx, 'ana', 'memory/site/promote', { record: ra.id, kind: 'preference', says: 'no sticky bars on phones' }); assert.equal(p.status, 200);
    assert.equal(p.body.item.by.owner, 'p:U_ANA'); assert.equal(p.body.item.from.record, ra.id); assert.equal(p.body.item.from.path, '/attend');
    // the same again: not a second item
    assert.equal((await as(ctx, 'ana', 'memory/site/promote', { record: ra.id, kind: 'preference', says: 'No sticky bars on phones' })).body.already, true);
    // only her own words: not Ben's record, not words she never said
    assert.equal((await as(ctx, 'ana', 'memory/site/promote', { record: rb.id, kind: 'preference', says: 'bigger body text on this page' })).status, 400);
    assert.equal((await as(ctx, 'ana', 'memory/site/promote', { record: ra.id, kind: 'preference', says: 'all buttons are pills' })).status, 400);
    // Ben: the site's item, his own preference (not Ana's), no access; each change refused with the reason
    const ben = (await as(ctx, 'ben', 'memory/site')).body; assert.deepEqual(ben.items.map((i) => i.says), ['no sticky bars on phones (on /attend)'], 'made the site\'s, it keeps the scope it was said in'); assert.equal(ben.access.has, false);
    assert.deepEqual(ben.mine.map((x) => x.says), ['bigger body text on this page']);
    const id = ben.items[0].id;
    for (const [route, body] of [['memory/site/promote', { record: rb.id, kind: 'preference', says: 'bigger body text on this page' }], ['memory/site/edit', { id, says: 'sticky bars are fine' }], ['memory/site/remove', { id }], ['memory/site/rules', { ids: [id], branch: 'sl-design-rules', pr: 'https://github.com/example/demo/pull/3' }]]) {
      const r = await as(ctx, 'ben', route, body); assert.equal(r.status, 403, route); assert.match(r.body.error, /needs push access to example\/demo: no GitHub token given/); }
    // with a token that cannot push, the reason says what GitHub answered about the token (never about his account), and what helps
    await as(ctx, 'ben', 'memory/site/access', {}, TOKENS.ben); { const e = (await as(ctx, 'ben', 'memory/site/remove', { id })).body.error; assert.match(e, /the GitHub token the extension has can read example\/demo but cannot push to it\. Use another token/); assert.doesNotMatch(e, /account/); }
    // Ben's brief: the site's preference, for everyone; his own preference stays his, and Ana's own (not promoted) never reaches him
    const bb = (await as(ctx, 'ben', 'memory/brief', { action: 'variants' })).body.brief;
    assert.match(bb, /The site's rules and preferences[^\n]*\n- no sticky bars on phones/); assert.match(bb, /bigger body text on this page/); assert.doesNotMatch(bb, /carousel/);
    // Ana's brief says her promoted preference once, as the site's
    const ab = (await as(ctx, 'ana', 'memory/brief', { action: 'variants' })).body.brief; assert.equal(ab.match(/no sticky bars on phones/g).length, 1); assert.match(ab, /The site's rules/);
    // a comment's part of the brief carries the site's too
    assert.match((await as(ctx, 'ben', 'memory/brief', { action: 'comment' })).body.brief, /no sticky bars on phones/);
  });

  test('Ana edits and removes the site\'s items; her forgetting her own memory leaves the site\'s', async () => {
    const { ctx, ra } = await setup(); const id = (await as(ctx, 'ana', 'memory/site/promote', { record: ra.id, kind: 'ruled-out', says: 'a carousel in the hero' })).body.item.id;
    const e = (await as(ctx, 'ana', 'memory/site/edit', { id, says: 'no carousel in any hero' })).body; assert.equal(e.item.says, 'no carousel in any hero'); assert.equal(e.item.edited.owner, 'p:U_ANA'); assert.equal(e.item.kind, 'ruled-out');
    assert.equal((await as(ctx, 'ana', 'memory/site/edit', { id, says: 'x' })).status, 400);
    await as(ctx, 'ana', 'memory/forget', { all: true }); assert.equal((await as(ctx, 'ben', 'memory/site')).body.items.length, 1);
    await as(ctx, 'ana', 'memory/site/access', {}, TOKENS.ana); // (forgetting everything took her kept access too)
    assert.equal((await as(ctx, 'ana', 'memory/site/remove', { id })).body.removed, 1); assert.equal((await as(ctx, 'ben', 'memory/site')).body.items.length, 0);
    assert.equal((await as(ctx, 'ana', 'memory/site/remove', { id })).status, 404);
  });

  test('what Ana does with access is the site\'s (everyone reads it); what Ben does stays his', async () => {
    const { ctx } = await setup();
    await as(ctx, 'ana', 'define/decide', { dropped: [{ id: 'i_heroana1', says: 'Redo the hero for members', why: 'the hero is being redone by the brand team' }] });
    await as(ctx, 'ben', 'define/decide', { dropped: [{ id: 'i_footben1', says: 'Shorten the footer', why: 'legal needs it' }] });
    assert.equal((await ctx.db.prepare('SELECT COUNT(*) AS n FROM site_records').first()).n, 1);
    const bb = (await as(ctx, 'ben', 'memory/brief', { action: 'variants' })).body.brief; assert.match(bb, /What others with access to the site saved[^\n]*\n- an intent declined: "Redo the hero for members" \(why: the hero is being redone/);
    const ab = (await as(ctx, 'ana', 'memory/brief', { action: 'variants' })).body.brief; assert.doesNotMatch(ab, /Shorten the footer/);
    // the view lists the site's records for everyone; recall finds them too
    assert.equal((await as(ctx, 'ben', 'memory/site')).body.shared[0].says, 'Redo the hero for members');
    assert.match((await as(ctx, 'ben', 'memory/recall', { about: 'hero' })).body.text, /Redo the hero for members/);
  });

  test('a rule into the design system: the item marked with its pull request (the site\'s own only), the brief says where it waits', async () => {
    const { ctx, ra } = await setup(); const id = (await as(ctx, 'ana', 'memory/site/promote', { record: ra.id, kind: 'preference', says: 'no sticky bars on phones' })).body.item.id;
    assert.equal((await as(ctx, 'ana', 'memory/site/rules', { ids: [id], branch: 'sl-design-rules', pr: 'https://github.com/someone/else/pull/3' })).status, 400);
    const r = (await as(ctx, 'ana', 'memory/site/rules', { ids: [id], branch: 'sl-design-rules', pr: 'https://github.com/example/demo/pull/3', via: 'browser' })).body;
    assert.equal(r.items[0].kind, 'rule'); assert.equal(r.items[0].status, 'proposed'); assert.equal(r.items[0].design.pr, 'https://github.com/example/demo/pull/3');
    assert.match((await as(ctx, 'ben', 'memory/brief', { action: 'variants' })).body.brief, /- no sticky bars on phones \(on \/attend\) \(a rule of the design system: in DESIGN\.md once its pull request is merged\)/);
  });

  test('without a database: the same, kept in the store', async () => {
    const ctx = { ...makeCtx({}), ghFetch: github() }; await as(ctx, 'ana', 'memory/site/access', {}, TOKENS.ana);
    // (a record the person stated, kept in the store's list)
    const mem = (await import('../src/memorydb.mjs')).kvMemory(ctx.store, { person: 'U_ANA', space: 'sp_ana1' }); const rec = recordOf({ action: 'variants', step: 'run', scope: { site: SITE, page: PID }, changes: [{ what: 'a', status: 'made' }], prefs: ['short headings'] }); await mem.saveRecord(PID, rec);
    assert.equal((await as(ctx, 'ana', 'memory/site/promote', { record: rec.id, kind: 'preference', says: 'short headings' })).status, 200);
    assert.deepEqual((await ctx.store.get(`siteitems:${KEY}`)).map((i) => i.says), ['short headings']);
    assert.equal((await as(ctx, 'ben', 'memory/site/remove', { id: (await ctx.store.get(`siteitems:${KEY}`))[0].id })).status, 403);
    assert.match((await as(ctx, 'ben', 'memory/brief', { action: 'variants' })).body.brief, /short headings/);
  });
});

describe('site memory: its pieces', () => {
  test('a site\'s memory is kept per repository for an Edge Delivery page (every branch and host), else per its site', () => {
    assert.equal(siteKeyOf('https://main--demo--example.aem.page/x'), KEY); assert.equal(siteKeyOf('https://sl-foo--demo--example.aem.live/'), KEY);
    assert.equal(siteKeyOf('https://www.example.com/x'), 'www.example.com');
  });
  test('an item: its kinds, its words on one line, a rule waiting in its pull request', () => {
    assert.ok(itemOf({ kind: 'taste', says: 'x y z' }).error); assert.ok(itemOf({ kind: 'preference', says: 'ab' }).error);
    assert.equal(itemOf({ kind: 'preference', says: 'one\nline   only' }).says, 'one line only');
    assert.equal(itemOf({ kind: 'rule', says: 'no shadows', design: { branch: 'sl-design-rules', pr: 'https://github.com/a/b/pull/1' } }).status, 'proposed');
    assert.equal(itemOf({ kind: 'rule', says: 'no shadows', design: { pr: 'javascript:x' } }).design, undefined);
  });
  test('a person\'s own, newest first, each once, the site\'s marked', () => {
    const recs = [{ id: 'r_old1', at: '2026-12-01', prefs: ['short headings'], scope: { path: '/x' } }, { id: 'r_new1', at: '2026-12-10', prefs: ['Short headings.'], ruledOut: ['autoplay video'], scope: { path: '/x' } }];
    const where = { scope: { level: 'page', path: '/x' }, where: 'for the page /x' };
    assert.deepEqual(ownPrefs(recs, [{ says: 'autoplay video (on /x)' }]), [{ kind: 'preference', says: 'Short headings.', record: 'r_new1', path: '/x', at: '2026-12-10', ...where, count: 2, same: [{ record: 'r_old1', kind: 'preference', says: 'short headings', at: '2026-12-01' }] },
      { kind: 'ruled-out', says: 'autoplay video', record: 'r_new1', path: '/x', at: '2026-12-10', ...where, count: 1, same: [], site: true }]);
  });
  test('what of another person\'s record is the site\'s: saved, ruled out, decided, measured; never a draft or a preference', () => {
    assert.equal(sharedView({ action: 'variants', step: 'run', changes: [{ what: 'a', status: 'made' }], prefs: ['x'] }), null);
    const v = sharedView({ action: 'variants', step: 'save', changes: [{ what: 'a', status: 'saved', on: 'variant:/a' }], ruledOut: ['b'], prefs: ['x'], open: 'y' });
    assert.deepEqual([v.changes, v.ruledOut, v.prefs, v.open], [[{ what: 'a', status: 'saved' }], ['b'], [], undefined]);
    assert.equal(sharedView({ action: 'question', says: 'q' }), null); assert.equal(sharedView({ action: 'intent', step: 'chosen', says: 'i' }).says, 'i');
    const sb = siteBrief({ items: [{ kind: 'ruled-out', says: 'autoplay' }], records: [v && { ...v, scope: { page: PID, path: '/attend' } }], scope: { page: PID } });
    assert.deepEqual(sb.rules, ['- Ruled out: autoplay']); assert.deepEqual(sb.facts, ['- a: saved, on /attend []', '- ruled out: b (on /attend)']);
  });
});

describe('site memory: rules into DESIGN.md (site-write.mjs)', () => {
  const MD = "# Site\n\n## Overview\n\nPlain.\n\n## Do's and Don'ts\n\n- Do keep red for actions.\n\n## Later\n\nMore.\n";
  test('added under Do\'s and Don\'ts in a part of their own, each once, dated; the section made when there is none', () => {
    const a = rulesMd(MD, ['No sticky bars on phones', '- Do keep red for actions.', '# heading?'], '2026-12-17');
    assert.deepEqual(a.added, ['No sticky bars on phones', 'heading?']); assert.match(a.text, new RegExp(`- Do keep red for actions\\.\\n\\n${RULES_PART}\\n\\n- No sticky bars on phones \\(2026-12-17\\)\\n- heading\\? \\(2026-12-17\\)\\n\\n## Later`));
    const b = rulesMd(a.text, ['Buttons are pills'], '2026-12-18'); assert.match(b.text, /- heading\? \(2026-12-17\)\n- Buttons are pills \(2026-12-18\)\n\n## Later/); assert.equal(b.text.split(RULES_PART).length, 2);
    assert.equal(rulesMd(b.text, ['buttons are pills']), null);
    assert.match(rulesMd('# S\n\n## Overview\n\nx\n', ['r one'], 'd').text, /x\n\n## Do's and Don'ts\n\n### Agreed in Stardust Live\n\n- r one \(d\)\n$/);
    assert.deepEqual(rulesOf(['a\nb c', 'A B C', '', 'x'.repeat(301), '<script>no</script>']), ['a b c']);
  });
  // GitHub as a map of calls, for writeRules
  const fakeGh = ({ branch = null, open = null, design = MD } = {}) => { const calls = []; const gh = async (m, p, b) => { calls.push([m, p.replace(/\?.*$/, ''), b]);
    if (m === 'GET' && p.startsWith('/repos/example/demo/pulls')) return open ? [{ html_url: open }] : [];
    if (m === 'GET' && p === '/repos/example/demo/git/ref/heads/sl-design-rules') { if (!branch) throw Object.assign(new Error('no'), { status: 404 }); return { object: { sha: 'headsha' } }; }
    if (m === 'GET' && p === '/repos/example/demo/git/commits/headsha') return { message: branch, tree: { sha: 'headtree' } };
    if (m === 'GET' && p === '/repos/example/demo/git/ref/heads/main') return { object: { sha: 'mainsha' } };
    if (m === 'GET' && p.startsWith('/repos/example/demo/git/commits/')) return { tree: { sha: 'tree0' } };
    if (m === 'GET' && p.startsWith('/repos/example/demo/contents/design/DESIGN.md')) { if (!design) throw Object.assign(new Error('no'), { status: 404 }); return { content: Buffer.from(design).toString('base64') }; }
    if (m === 'POST' && p.endsWith('/git/trees')) return { sha: 'newtree' }; if (m === 'POST' && p.endsWith('/git/commits')) return { sha: 'newcommit' };
    if (m === 'POST' && p.endsWith('/pulls')) return { html_url: 'https://github.com/example/demo/pull/7' }; return {}; }; return { gh, calls }; };
  const site = { org: 'example', site: 'demo', ref: 'main' };
  test('a new branch from the site\'s ref, one commit of DESIGN.md, its pull request', async () => {
    const { gh, calls } = fakeGh(); const r = await writeRules({ site, rules: ['No sticky bars on phones'], gh, day: '2026-12-17' });
    assert.deepEqual([r.branch, r.pr, r.file, r.added], ['sl-design-rules', 'https://github.com/example/demo/pull/7', 'design/DESIGN.md', ['No sticky bars on phones']]);
    const commit = calls.find((c) => c[0] === 'POST' && c[1].endsWith('/git/commits'))[2]; assert.deepEqual(commit.parents, ['mainsha']); assert.match(commit.message, /^Design rules: No sticky bars on phones\n\nSaved from Stardust Live \(2026-12-17\)$/);
    assert.match(calls.find((c) => c[1].endsWith('/git/trees'))[2].tree[0].content, /### Agreed in Stardust Live\n\n- No sticky bars on phones \(2026-12-17\)/);
    assert.ok(calls.some((c) => c[0] === 'POST' && c[1].endsWith('/git/refs')));
  });
  test('while its pull request is open, on top of its branch; a branch Stardust did not make, or no DESIGN.md, refused', async () => {
    const open = fakeGh({ branch: 'Design rules: a\n\nSaved from Stardust Live (2026-12-16)', open: 'https://github.com/example/demo/pull/5' });
    const r = await writeRules({ site, rules: ['Buttons are pills'], gh: open.gh }); assert.equal(r.pr, 'https://github.com/example/demo/pull/5');
    assert.deepEqual(open.calls.find((c) => c[1].endsWith('/git/commits') && c[0] === 'POST')[2].parents, ['headsha']); assert.ok(open.calls.some((c) => c[0] === 'PATCH')); assert.ok(!open.calls.some((c) => c[1].endsWith('/pulls') && c[0] === 'POST'));
    assert.equal((await writeRules({ site, rules: ['x y z'], gh: fakeGh({ branch: 'someone else\'s' }).gh })).status, 409);
    assert.match((await writeRules({ site, rules: ['x y z'], gh: fakeGh({ design: '' }).gh })).error, /no design\/DESIGN\.md yet/);
    assert.equal((await writeRules({ site, rules: ['Do keep red for actions.'], gh: fakeGh().gh })).added.length, 0);
  });
});
