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
// The engine (GENERATION.md C4): Stardust as an agent with tools on Pi Durable, behind this adapter (the only module that imports it, pinned
// to one version: its API and stored format are experimental). A Stardust thread is a Pi conversation; what a request knows (the block, its
// CSS, the design system's pack, the thread) is a document of that conversation, so a run that a restart interrupts goes on with it. Tools
// read, and make changes through the host (handlers.mjs engineHost), which writes each one into the thread as an ordinary proposal, with the
// server's checks (scope.mjs, the design system's rules) whatever the model wrote.
import { BACKGROUND_CONTEXT as BG } from '@earendil-works/chord/context';
import { createRegistry, defineDoc, defineExtension, defineTool, section, Harness, LiveDoc } from '@earendil-works/pi-durable';
import { obj, opt, str } from '@earendil-works/pi-schema';
import { createModels } from '@earendil-works/pi-ai/models';
import { DESIGNER_RULES } from './designer.mjs';
import { blockListText } from './newpage.mjs';
import { anthropicProvider } from '@earendil-works/pi-ai/providers/anthropic';

// what a request knows, kept with its conversation: { threadId, pageId, url, space, block, html, css, vars, own, looks, reach, packKey }; on a new
// block's canvas { newBlock: true, blocks (the site's), made (the block so far) }
export const CanvasDoc = defineDoc({ kind: 'stardust.canvas', version: 1, scope: 'conversation', history: 'latest', fork: 'initial', initial: () => ({}), checkpointWhen: () => true });

// The model, from the host's environment: Claude directly (ANTHROPIC_API_KEY), or in Microsoft Foundry (the same Messages API at the
// resource's address, which the Foundry SDK the server already uses gives). The key goes to pi-ai through its auth context, never into
// the process environment.
export async function piModels(env = {}) {
  const foundry = env.ANTHROPIC_FOUNDRY_API_KEY && env.ANTHROPIC_FOUNDRY_RESOURCE; const key = foundry ? env.ANTHROPIC_FOUNDRY_API_KEY : env.ANTHROPIC_API_KEY; if (!key) return null;
  const models = createModels({ authContext: { env: async (n) => (n === 'ANTHROPIC_API_KEY' ? key : undefined), fileExists: async () => false } });
  const base = anthropicProvider();
  if (!foundry) { models.setProvider(base); return models; }
  const { default: AnthropicFoundry } = await import('@anthropic-ai/foundry-sdk'); const baseUrl = String(new AnthropicFoundry({ apiKey: key, resource: env.ANTHROPIC_FOUNDRY_RESOURCE }).baseURL).replace(/\/+$/, '');
  models.setProvider({ ...base, baseUrl, getModels: () => base.getModels().map((m) => ({ ...m, baseUrl })), getAllModels: () => base.getAllModels().map((m) => ({ ...m, baseUrl })) });
  return models;
}
const modelIdOf = (id) => String(id || 'claude-opus-5-5').replace(/-fast$/, '');

// what a page request knows: { threadId, pageId, url, space, block, reach, packKey, mine: [{ label, id }], system (the rules, rendered as the
// conversation's prompt), target: { selector, html, css } }
export const PageDoc = defineDoc({ kind: 'stardust.page', version: 1, scope: 'conversation', history: 'latest', fork: 'initial', initial: () => ({}), checkpointWhen: () => true });

const text = (s) => ({ output: [{ type: 'text', text: String(s) }] });
const docOf = (api, context) => api.commit(async (tx) => JSON.parse(JSON.stringify(await tx.doc(CanvasDoc, api.conversationId))), context);

// recall (docs/MEMORY.md, "The memory brief"): older and wider history than the brief the request carries, read where the engine runs
// (host.recall: the person's records on the run's site, doc.memory saying whose). One tool for every kind of run; read fn: the run's doc.
const recallTool = (host, read) => defineTool({ name: 'recall', description: "What Stardust remembers of this creator's earlier work on the site, beyond the memory in the request: other pages, earlier runs, a block's history, what they ruled out or preferred, each change with where it stands now (made, saved, discarded, taken back by the check). A precedent, never a rule that widens a change.",
  parameters: obj({ about: str({ description: 'the words to look for, e.g. "hero on phones", "pricing cards"' }), page: opt(str({ description: 'only this page: its path, e.g. /pricing' })), block: opt(str({ description: "only this block's history, by its name" })) }),
  replay: 'safe', execute: async (a, api, c) => text(host.recall ? await host.recall(await read(api, c), a) : 'Nothing is remembered here.') });

// read_design's answer: the design system (when Stardust could read it) and what the site's own CSS gives every page (its custom properties
// by name, its button, its fonts: site-css.mjs); with neither, `none`
const designText = async (host, d, none) => { const p = await host.pack(d); const site = host.siteText ? await Promise.resolve(host.siteText(d)).catch(() => '') : '';
  return [p ? host.designFor(p, { task: 'generate' }) : site ? "Stardust could not read this site's design system (its design/ folder): what follows is what the site's own CSS gives every page, and a block is written on it." : '', site].filter(Boolean).join('\n\n') || none; };
// The block canvas (use case 4, and changes to the block that exists): what the agent can read and make. host: { pack(doc), made(doc, kind,
// args, callId) → { text } }.
export function canvasExtension(host) {
  const readBlock = defineTool({ name: 'read_block', description: 'The block as the page renders it (the instance pinned on the canvas), every CSS rule that applies to it, and the page\'s custom properties.', parameters: obj({}), replay: 'safe',
    execute: async (_a, api, c) => { const d = await docOf(api, c); if (d.newBlock) return text(d.made ? `The new block so far (${d.made.name}, "${d.made.title}"): ${d.made.note}\n\nCSS:\n${d.made.css}\n\nModule:\n${d.made.js}\n\nContract:\n${JSON.stringify(d.made.contract, null, 2)}\n\nSample content:\n${d.made.sample}` : `There is no block yet: this is the canvas of a new block. The site's blocks (a new one is none of them): ${(d.blocks || []).join(', ') || 'none known'}.`);
      return text(`The ${d.block} block, instance classes: ${(d.own || []).join(' ') || '(default look)'}; looks it has: ${(d.looks || []).join(', ') || 'none besides the default'}.\n\nHTML:\n${d.html || ''}\n\nCSS (every rule naming .${d.block}):\n${d.css || ''}\n\nCustom properties:\n${d.vars || ''}`); } });
  const readContract = defineTool({ name: 'read_contract', description: "The block's contract in the site's design system: its parts and their selectors, its author fields, its looks; and its reference document.", parameters: obj({}), replay: 'safe',
    execute: async (_a, api, c) => { const d = await docOf(api, c); const p = await host.pack(d); return text(p ? host.contractText(p, d.block) || `The ${d.block} block has no contract in the design system.` : 'This site has no design system Stardust can read (no design/ folder, or no token to read it).'); } });
  const readDesign = defineTool({ name: 'read_design', description: "The site's design system: DESIGN.md (colours and their roles, typography, layout, elevation, shapes, components, do's and don'ts) and the tokens with their custom property names.", parameters: obj({}), replay: 'safe',
    execute: async (_a, api, c) => text(await designText(host, await docOf(api, c), 'This site has no design system Stardust can read: follow the page\'s own CSS and custom properties.')) });
  const makeLook = defineTool({ name: 'make_look', description: 'Make a new look (variant) of the block, or revise one you made in this thread (the same class): a class of its own on the block, its CSS, and its behaviour when the look needs one. One call per look; it is shown beside the instance it starts from, and no block that exists changes.',
    parameters: obj({ class: str({ description: "the look's class: lowercase words joined by hyphens, for what the look is" }), note: str({ description: 'what the look is for, one plain sentence; name any design system rule it bends' }), css: str({ description: 'its CSS; every selector starts at .<block>.<class>' }),
      js: opt(str({ description: "only when the look needs behaviour: an IIFE, run once, that finds the look's blocks with document.querySelectorAll('.<block>.<class>') and acts on each; it may fetch only the site's own paths (e.g. /query-index.json)" })) }),
    replay: 'safe', execute: async (a, api, c) => text((await host.made(await docOf(api, c), 'look', a, api.callId)).text) });
  const change = defineTool({ name: 'change', description: 'Change the block that exists, at the reach the designer chose on the card (this instance, its variant, or every block of the name): CSS, and at every block of the name a behaviour (js) when the request asks for one or CSS cannot do it. Use it only when the request is about what is there, never for a new variant.',
    parameters: obj({ note: str({ description: 'what changed, one plain sentence' }), css: str({ description: 'the CSS (empty when the change is a behaviour only)' }),
      js: opt(str({ description: "a behaviour for every block of the name: JavaScript run once after the blocks are decorated, finding its blocks itself by their class (document.querySelectorAll('.<block>')), never by eval or new Function; it becomes part of the block's own code when saved" })) }),
    replay: 'safe', execute: async (a, api, c) => text((await host.made(await docOf(api, c), 'change', a, api.callId)).text) });
  // a new block (use cases 2 and 3): the whole block in one call, checked by the host (block.mjs) and drawn by the site's own block loading
  const makeBlock = defineTool({ name: 'make_block', description: "Make the new block the designer asked for on this canvas, or revise it (call again with the same name and the whole block): its CSS, its module, its contract in the site's design system and its sample content, in one call. It is drawn on the canvas as the site draws its blocks.",
    parameters: obj({ name: str({ description: "the block's name, for what it is: lowercase words joined by hyphens, none of the site's blocks" }), title: str({ description: 'its title, a few words' }), note: str({ description: 'what the block is for, one plain sentence; name any design system rule it bends' }),
      css: str({ description: 'its stylesheet: every selector starts at .<name>; colour, type and spacing on the custom properties the site defines (a var() of any other name is refused)' }),
      js: str({ description: "its module: an ES module whose default export decorates the block, export default function decorate(block), turning the authored rows into the block's markup; it may import from '../../scripts/aem.js' and fetch only the site's own paths" }),
      contract: str({ description: 'its contract as JSON: {"title", "anatomy": [{"part", "selector", "description"}], "properties": [{"name", "type", "required", "part", "description"}], "looks": [{"name"}]}; selectors are in the decorated markup; types: text, richtext, image, link, boolean, select, number, date, list' }),
      sample: str({ description: 'its sample content, the block as an author writes it: <div class="<name>"><div><div>…</div></div></div>, one div per row, one per cell' }) }),
    replay: 'safe', execute: async (a, api, c) => text((await host.made(await docOf(api, c), 'block', a, api.callId)).text) });
  // a direction (FEEDBACK F40): the block itself rewritten, a block in its own right beside the one it comes from; or, spun off, a new block
  const makeDirection = defineTool({ name: 'make_direction', description: "Make a new direction of the block on this canvas: the block itself rewritten under its own name (its whole stylesheet, its module, its contract), for when the designer asks for a new direction, an alternative or a rework of the block, not a look layered on it. It is drawn beside the block as a node of its own and the block stays as it is; saved, it goes on a branch of its own, and choosing it replaces the block's code. With spin_off it is made as a new block instead: a copy under that name, independent from then on. One call per direction.",
    parameters: obj({ slug: str({ description: 'what makes this direction different: lowercase words joined by hyphens, two or three words (e.g. editorial-grid)' }), title: str({ description: 'its name for people, two or three words' }), note: str({ description: 'what this direction is and why, one plain sentence; name any design system rule it bends' }),
      css: str({ description: "the block's whole stylesheet as this direction writes it: every selector starts at .<the block's name>; none of the block's current rules apply to it, so it is complete on its own; colour, type and spacing on the custom properties the site defines" }),
      js: str({ description: "the block's module as this direction writes it: an ES module whose default export decorates the block, export default function decorate(block), from the same authored rows" }),
      contract: str({ description: 'its contract as JSON, as make_block\'s: {"title", "anatomy": [...], "properties": [...], "looks": [{"name"}]}' }),
      sample: str({ description: 'the block as an author writes it, the same rows it has on this page (read_site of the page shows them; a new block: its own sample content), so the direction is seen on the same content: <div class="<the block\'s name>"><div><div>…</div></div></div>' }),
      spin_off: opt(str({ description: "only when the designer asks to spin it off into a new block: the new block's name, lowercase words joined by hyphens, none of the site's blocks" })) }),
    replay: 'safe', execute: async (a, api, c) => text((await host.made(await docOf(api, c), 'direction', a, api.callId)).text) });
  // what the site serves (C2), for a block that shows its content: an index's columns and first rows, or a page's content
  const readSite = defineTool({ name: 'read_site', description: "What the site serves, for a block that shows the site's own content when it runs: an index (a path ending in .json, e.g. /query-index.json) as its columns and first rows, or a page's authored content (its path).",
    parameters: obj({ path: str({ description: 'a path on the site, starting with /' }) }), replay: 'safe', execute: async (a, api, c) => text(await host.site(await docOf(api, c), a.path)) });
  // what it is about to make, shown at once (the look's name, what it changes, its colours, the rule it bends) while it is being made
  const plan = defineTool({ name: 'plan', description: 'Say what you are about to make, before making it: shown to the designer at once, and a frame is set for it on the canvas while you make it. One call per look or block.',
    parameters: obj({ name: str({ description: "the look's class (or the new block's name) you will give it" }), title: str({ description: 'its name for people, two or three words' }), what: str({ description: 'what it changes, one plain sentence' }),
      colors: opt(str({ description: "the design system's colours it uses, as custom properties or token names, comma-separated (e.g. --color-gold, --color-navy)" })), bends: opt(str({ description: 'the design system rule it bends, if any, and why, one sentence' })),
      kind: opt(str({ description: 'the kind of change: design (a look or a revision of the block\'s CSS), behaviour (its JS), direction (the block rewritten: name it by its slug), or block (a new block)' })), cites: opt(str({ description: 'the ids of the findings it answers (f_…), comma-separated, when the request gave findings; none: it is a design choice' })) }),
    replay: 'safe', execute: async (a, api, c) => text((await host.made(await docOf(api, c), 'plan', a, api.callId)).text) });
  return defineExtension({ name: 'stardust-canvas', tools: [plan, readBlock, readContract, readDesign, makeLook, change, makeBlock, makeDirection, readSite, recallTool(host, docOf)],
    sections: [section('stardust', () => CANVAS_PROMPT, { tag: false })] });
}

// A page (any thread not on a block's canvas): the same rules and context as the one-call reply (llm.mjs system and userMessage), the answer
// a change tool whose result is the server's check. host: { pack(doc), made(doc, kind, args, callId), contractText, designFor }.
export function pageExtension(host) {
  const pageDoc = (api, context) => api.commit(async (tx) => JSON.parse(JSON.stringify(await tx.doc(PageDoc, api.conversationId))), context);
  const readDesign = defineTool({ name: 'read_design', description: "The site's whole design system: DESIGN.md and the tokens with their custom property names (the rules that matter to a change are already in your instructions).", parameters: obj({}), replay: 'safe',
    execute: async (_a, api, c) => { const d = await pageDoc(api, c); const p = await host.pack(d); return text(p ? host.designFor(p, { task: 'generate' }) : 'This site has no design system Stardust can read.'); } });
  const readContract = defineTool({ name: 'read_contract', description: "A block's contract in the site's design system (its parts, author fields, looks) and its reference document.", parameters: obj({ block: str({ description: "the block's name, e.g. cards" }) }), replay: 'safe',
    execute: async (a, api, c) => { const d = await pageDoc(api, c); const p = await host.pack(d); return text(p ? host.contractText(p, a.block) || `No contract for ${a.block}.` : 'This site has no design system Stardust can read.'); } });
  const change = defineTool({ name: 'change', description: 'Make the change on the page: the whole change at once, as the patch described in your instructions.',
    parameters: obj({ note: str({ description: 'what you did, one sentence, at most 20 words' }), did: opt(str({ description: 'what you did, 2 to 6 words, a verb first, no full stop (e.g. Made the heading bolder)' })), patch: str({ description: 'the patch JSON, as a string: {"ops":[…]}' }), replaces: opt(str({ description: 'ids of your earlier changes it takes the place of, e.g. "c1 c2"' })), title: opt(str({ description: 'a name for this request, 2–4 words' })) }),
    replay: 'safe', execute: async (a, api, c) => text((await host.made(await pageDoc(api, c), 'page', a, api.callId)).text) });
  // a block added here (use case 2, GENERATION.md "Add a block here"): one of the site's blocks placed by the selection, its rows authored;
  // none fits: the request goes to a new block's canvas, and the block is placed here once made
  const addBlock = defineTool({ name: 'add_block', description: "Place one of the site's blocks on this page, in a section of its own right after (or before) the selection's section, with its rows as an author writes them.",
    parameters: obj({ block: str({ description: "the block's name: one of the site's blocks, or one made in Stardust" }), html: str({ description: 'the block as authored: <div class="<block> [look]"><div><div>…</div></div></div>, one div per row, one per cell' }),
      where: opt(str({ description: '"after" (the default) or "before" the selection\'s section' })), note: str({ description: 'what you placed and why that block, one sentence, at most 20 words' }), did: opt(str({ description: 'what you did, 2 to 6 words, a verb first, no full stop (e.g. Added a cards block)' })), title: opt(str({ description: 'a name for this request, 2–4 words' })) }),
    replay: 'safe', execute: async (a, api, c) => text((await host.made(await pageDoc(api, c), 'place', a, api.callId)).text) });
  const newBlock = defineTool({ name: 'new_block', description: "When none of the site's blocks fits, or the creator asks for a new one: hand the request to a new block's canvas, where the block is made; it is placed here once made.",
    parameters: obj({ request: str({ description: "what the block is for, what it shows and how, in the creator's words plus what the page tells you" }), note: str({ description: 'one sentence for the creator: why a new block, and that it opens on its canvas' }) }),
    replay: 'safe', execute: async (a, api, c) => text((await host.made(await pageDoc(api, c), 'handoff', a, api.callId)).text) });
  const readSite = defineTool({ name: 'read_site', description: "What the site serves: a page's authored content (its path; this page's shows how its blocks are authored), or an index (a path ending in .json).",
    parameters: obj({ path: str({ description: 'a path on the site, starting with /' }) }), replay: 'safe', execute: async (a, api, c) => text(await host.site(await pageDoc(api, c), a.path)) });
  const blocksText = (d) => (d?.blocks?.length || d?.made?.length ? `${PLACE_PROMPT}\nThe site's blocks: ${(d.blocks || []).join(', ') || 'none known'}.${d.made?.length ? ` Made in Stardust (place one with its sample content): ${d.made.map((m) => `${m.name} ("${m.title}")`).join(', ')}.` : ''}` : undefined);
  const blockExamples = defineTool({ name: 'read_block_examples', description: "How this site writes one of its blocks: the looks it uses it with, how often, and an example of each as its pages write it.",
    parameters: obj({ block: str({ description: "the block's name" }) }), replay: 'safe', execute: async (a, api, c) => text(await host.examples(await pageDoc(api, c), a.block)) });
  return defineExtension({ name: 'stardust-page', tools: [readDesign, readContract, change, addBlock, newBlock, readSite, blockExamples, recallTool(host, pageDoc)],
    sections: [section('stardust-page', async (input, c) => (await input.read.snapshot(PageDoc, input.conversationId, c).catch(() => null))?.system || undefined, { tag: false }),
      section('stardust-blocks', async (input, c) => blocksText(await input.read.snapshot(PageDoc, input.conversationId, c).catch(() => null)), { tag: false })] });
}

// A new page (use case 1): the site's blocks and the ones it makes (make_block), then the whole document (make_page). host: { pack, made, site,
// contractText, designFor }.
export function newPageExtension(host) {
  const pageDoc = (api, context) => api.commit(async (tx) => JSON.parse(JSON.stringify(await tx.doc(PageDoc, api.conversationId))), context);
  const readDesign = defineTool({ name: 'read_design', description: "The site's design system: DESIGN.md, PRODUCT.md's voice and the tokens.", parameters: obj({}), replay: 'safe',
    execute: async (_a, api, c) => text(await designText(host, await pageDoc(api, c), 'This site has no design system Stardust can read: follow its pages.')) });
  const readContract = defineTool({ name: 'read_contract', description: "A block's contract in the site's design system (its parts, author fields, looks) and its reference document.", parameters: obj({ block: str({ description: "the block's name" }) }), replay: 'safe',
    execute: async (a, api, c) => { const d = await pageDoc(api, c); const p = await host.pack(d); return text(p ? host.contractText(p, a.block) || `No contract for ${a.block}.` : 'This site has no design system Stardust can read.'); } });
  const readSite = defineTool({ name: 'read_site', description: "A page of the site as authored (its path): how the site writes its sections and blocks. Only for structure: no words or images from it go on the new page.",
    parameters: obj({ path: str({ description: 'a path on the site, starting with /' }) }), replay: 'safe', execute: async (a, api, c) => text(await host.site(await pageDoc(api, c), a.path)) });
  const makeBlock = defineTool({ name: 'make_block', description: "A block the page needs and the site does not have: made whole (CSS, module, contract, sample content), named for what it is. Called again with the same name, it revises it.",
    parameters: obj({ name: str({ description: 'lowercase words joined by hyphens, none of the site\'s blocks' }), title: str({ description: 'its title' }), note: str({ description: 'what it is for, one sentence' }),
      considered: str({ description: "which of the site's blocks you looked at for this part (by name, from the list) and why none of them fits, one or two sentences: the creator reads it" }),
      css: str({ description: 'its stylesheet, every selector at .<name>, on the custom properties the site defines (read_design names them; a var() of any other name is refused)' }), js: str({ description: "its module: export default function decorate(block), turning the authored rows into its markup; it may import from '../../scripts/aem.js'" }),
      contract: str({ description: 'its contract as JSON: {"title", "anatomy": [{"part", "selector"}], "properties": [{"name", "type", "part"}], "looks": [{"name"}]}' }), sample: str({ description: 'its sample content as authored: <div class="<name>"><div><div>…</div></div></div>' }) }),
    replay: 'safe', execute: async (a, api, c) => text((await host.made(await pageDoc(api, c), 'block', a, api.callId)).text) });
  const blockExamples = defineTool({ name: 'read_block_examples', description: "How this site writes one of its blocks: the looks it uses it with, how often, and an example of each as its pages write it. Read it before writing a block you have not seen written here.",
    parameters: obj({ block: str({ description: "the block's name" }) }), replay: 'safe', execute: async (a, api, c) => text(await host.examples(await pageDoc(api, c), a.block)) });
  const makePage = defineTool({ name: 'make_page', description: 'Write the new page: its title, its description and its sections as the site\'s documents have them. Its links and its coverage of the creator\'s material are checked: it says what to fix. Called again, it replaces the page.',
    parameters: obj({ title: str({ description: "the page's title" }), description: str({ description: 'one sentence for search and sharing' }), html: str({ description: 'the sections: each a <div>, with default content (headings, paragraphs, lists, links) and blocks as authored rows (<div class="name look"><div><div>…</div></div></div>); a section-metadata block for a section\'s style' }),
      note: str({ description: 'for the creator, one sentence: what the page has' }) }),
    replay: 'safe', execute: async (a, api, c) => text((await host.made(await pageDoc(api, c), 'newpage', a, api.callId)).text) });
  const listText = (d) => (d ? `The new page's path: ${d.path}.\n${d.blockList?.length ? blockListText(d.blockList) : `The site's blocks: ${(d.blocks || []).join(', ') || 'none known'}.${d.made?.length ? ` Made in Stardust before: ${d.made.map((m) => m.name).join(', ')}.` : ''}`}\nAttached images: ${d.images?.length ? d.images.map((im) => `attachment:${im.n} ("${im.label}")`).join(', ') : 'none'}.` : undefined);
  return defineExtension({ name: 'stardust-newpage', tools: [readDesign, readContract, readSite, blockExamples, makeBlock, makePage, recallTool(host, pageDoc)],
    sections: [section('stardust-newpage', () => NEWPAGE_PROMPT, { tag: false }), section('stardust-newpage-site', async (input, c) => listText(await input.read.snapshot(PageDoc, input.conversationId, c).catch(() => null)), { tag: false })] });
}

// Page variants (use case 5): N variants of one page from the creator's intent and what its visitors do. Each is a whole page (its sections,
// the site's blocks or ones made here, dynamic ones reading the site), written as a document of its own. host: { pack, made, site, contractText, designFor }.
export function variantsExtension(host) {
  const doc = (api, context) => api.commit(async (tx) => JSON.parse(JSON.stringify(await tx.doc(PageDoc, api.conversationId))), context);
  const base = newPageExtension(host).tools.filter((t) => ['read_design', 'read_contract', 'make_block'].includes(t.name));
  const blockExamples = defineTool({ name: 'read_block_examples', description: "How this site writes one of its blocks: the looks it uses it with, how often, and an example of each as its pages write it. Read it before writing a block you have not seen written here.",
    parameters: obj({ block: str({ description: "the block's name" }) }), replay: 'safe', execute: async (a, api, c) => text(await host.examples(await doc(api, c), a.block)) });
  const makeVariant = defineTool({ name: 'make_variant', description: "Write one variant of the page, made from the page itself: its sections in the order the intent needs, sections copied whole from the site's other pages, words and pictures replaced inside them, a block's items swapped, and its looks and blocks made in this run, as its plan says. One call per variant, after its plan; the same slug again replaces it.",
    parameters: obj({ slug: str({ description: 'its name in the address: lowercase words joined by hyphens, for what it is for' }), title: str({ description: "the page's title (as the original's, or adapted)" }), description: opt(str({ description: 'one sentence for search' })),
      intent: str({ description: 'the intent it answers and what it changes, two plain sentences, for the creator' }), audience: opt(str({ description: 'the group of visitors it is for, as the findings name it, when it is for one' })),
      signals: str({ description: 'the findings it rests on, in words with their numbers, one per line (the creator reads them on its card)' }), bends: opt(str({ description: "any design system rule it bends, and why" })),
      sections: str({ description: 'JSON array, the variant\'s sections in order. Each: {"from": n} (the page\'s section n) or {"page": "/path", "section": n} (another page\'s section, whole), with optional "edits": [{"find": "exact words or markup in that section", "replace": "the new words (inline markup and links allowed)"}], optional "rows": [{"block": "cards hub", "first": 1, "last": 5, "html": "<div><div>…</div></div>…"}] (rows first..last of that block replaced by rows of the same shape) and optional "look": {"block": "hero", "class": "member-welcome"} (a look made in this run with make_look, put on that block of the section). {"html": "<div class=\\"<name>\\">…</div>"} is a section holding a block made in this run (make_block), its rows filled with the page\'s and the site\'s content.' }) }),
    replay: 'safe', execute: async (a, api, c) => text((await host.made(await doc(api, c), 'variant', a, api.callId)).text) });
  // a variant's design change, made in the run: a new look of one of the site's blocks (the canvas's make_look, for the block named), with
  // its plan first (a frame is set for it at once)
  const makeLook = defineTool({ name: 'make_look', description: "Make a new look of one of the site's blocks for a variant's design (or behaviour) change, or revise one made in this run (the same block and class): a class of its own on the block, its CSS, its behaviour when it needs one. No block that exists changes: the look shows only where a variant puts it (a section's \"look\").",
    parameters: obj({ block: str({ description: "the block it is a look of: one of the site's blocks, e.g. hero" }), class: str({ description: "the look's class: lowercase words joined by hyphens, for what it is (e.g. member-welcome), none of the block's looks" }), note: str({ description: 'what the look is for, one plain sentence; name any design system rule it bends' }),
      css: str({ description: 'its CSS; every selector starts at .<block>.<class>, the site\'s custom properties for colour, type and spacing' }),
      device: opt(str({ description: "'phone' or 'desktop' when the look is for visitors on one device (an audience the data finds on phones): the server scopes the CSS to that width, and the block stays as it is on the other; leave it out for every device" })),
      js: opt(str({ description: "only when the look needs behaviour: an IIFE, run once, that finds the look's blocks with document.querySelectorAll('.<block>.<class>') and acts on each; it may fetch only the site's own paths" })) }),
    replay: 'safe', execute: async (a, api, c) => text((await host.made(await doc(api, c), 'look', a, api.callId)).text) });
  const readBlock = defineTool({ name: 'read_block', description: "One of the page's blocks as the site draws it: its markup after the site's code decorated it (its first instance on the page), every CSS rule naming it, its contract (its parts and the pattern each follows) and the design system's shapes, depth and components. A look is written on this markup, within that system.",
    parameters: obj({ block: str({ description: "the block's name, e.g. hero" }) }), replay: 'safe',
    execute: async (a, api, c) => { const d = await doc(api, c); const r = (d.rendered || []).find((x) => x.block === String(a.block || '').trim().toLowerCase());
      const sys = r && host.blockSystem ? await host.blockSystem(d, r.block).catch(() => '') : '';
      return text(r ? `The ${r.block} block as the page draws it (its classes: ${r.classes.join(' ') || 'none besides its name'}):\n${r.html}\n\nIts CSS (every rule naming .${r.block}):\n${r.css || '(none read)'}${sys ? `\n\n${sys}` : ''}` : `The ${a.block} block is not on this page as drawn: read_block_examples shows how the site's pages author it.`); } });
  const planLook = defineTool({ name: 'plan_look', description: 'Say what new look or block you are about to make for a variant (a design, behaviour or new block change of its plan), before making it: shown to the creator at once. One call per look or block.',
    parameters: obj({ name: str({ description: "the look's class (or the new block's name) you will give it" }), title: str({ description: 'its name for people, two or three words' }), what: str({ description: 'what it changes, one plain sentence' }),
      block: opt(str({ description: 'for a look: the block it is a look of' })), colors: opt(str({ description: "the design system's colours it uses, as custom properties or token names, comma-separated" })), bends: opt(str({ description: 'the design system rule it bends, if any, and why, one sentence' })) }),
    replay: 'safe', execute: async (a, api, c) => text((await host.made(await doc(api, c), 'plan', a, api.callId)).text) });
  const findContent = defineTool({ name: 'find_content', description: "The site's own content for some words (a subject, an audience): its pages, the items its pages list (articles, stories, products: title, label, link, picture with its size) and its large pictures. What a variant shows comes from here.",
    parameters: obj({ query: str({ description: 'the words to look for, e.g. "retirement income annuities"' }) }), replay: 'safe', execute: async (a, api, c) => text(await host.content(await doc(api, c), a.query)) });
  const readSections = defineTool({ name: 'read_sections', description: "Another page of the site, its sections numbered as a variant copies them ({\"page\": path, \"section\": n}).",
    parameters: obj({ path: str({ description: 'a path on the site, starting with /' }) }), replay: 'safe', execute: async (a, api, c) => text(await host.sections(await doc(api, c), a.path)) });
  // the plan (DESIGNER.md, The designer agent): every variant it is about to write, at once, each with its intent, the findings it cites and its
  // changes by kind; the creator sees them, and the board sets a node for each while they are made (designer.mjs planOf checks it)
  const plan = defineTool({ name: 'plan', description: 'Say the variants you are about to write, all of them, before making anything: each with the intent it answers, the findings it cites by id, and its changes in a designer\'s order (content, structure, design, behaviour, a new block last). Shown to the creator at once, with a node set for each.',
    parameters: obj({ variants: str({ description: 'JSON array, one entry per variant: [{"slug": "…", "title": "…", "intent": "what it achieves, one sentence", "for": "the group it is for, when one", "cites": ["f_…"], "goal": {"measure": "clicks-to" | "nowhere" | "reach" | "fold" | "after" | "keep", "block": "where", "target": "what is clicked to, for clicks-to", "aim": "up" | "down"} (optional: how its intent would show as achieved), "changes": [{"kind": "content" | "structure" | "design" | "behaviour" | "block", "what": "what it does, one sentence", "section": n, "block": "for a look: the site\'s block", "name": "the look\'s class or the new block\'s name", "cites": ["f_…"], "choice": true (only for a design choice that answers no intent), "why": "for a new block: why no block of the site can carry it"}]}]' }) }),
    replay: 'safe', execute: async (a, api, c) => text((await host.made(await doc(api, c), 'plans', a, api.callId)).text) });
  const ctxText = (d) => (d ? `The page: ${d.path}; its variants go under ${d.variantsBase}/. ${d.n ? `Make exactly ${d.n} variant${d.n === 1 ? '' : 's'} (the creator chose how many: when the intent names more groups, take the ${d.n} most worth it).` : 'Make one variant for each intent in what the creator gave (a goal, or a group of visitors; their words and their files): find them there, name each as they name it; with one intent, competing ways to meet it; at most 6, the ones most worth it when there are more; at least one.'}\nThe site's blocks: ${(d.blocks || []).join(', ') || 'none known'}.${d.made?.length ? ` Made in Stardust: ${d.made.map((m) => m.name).join(', ')}.` : ''}\nThe intent and its findings (each with its id) are in the request.${d.remedies ? `\n\n${d.remedies}` : ''}` : undefined);
  return defineExtension({ name: 'stardust-variants', tools: [plan, planLook, ...base, readBlock, makeLook, findContent, readSections, blockExamples, makeVariant, recallTool(host, doc)],
    sections: [section('stardust-variants', () => VARIANTS_PROMPT, { tag: false }), section('stardust-variants-page', async (input, c) => ctxText(await input.read.snapshot(PageDoc, input.conversationId, c).catch(() => null)), { tag: false })] });
}

const VARIANTS_PROMPT = `You are Stardust, the design agent, making variants of one page of a website, to be tried against the original: each a whole page answering one intent. Variants are competing intents (the creator names several goals or groups: one variant each) or competing ways to meet the one intent they stated (one way each). Speak the creator's language: never name products, vendors or platforms.
${DESIGNER_RULES}
- Each variant says its intent (what it achieves, and for whom when the findings or the creator name a group) and is made of changes that answer it, each citing its findings. When the output is a changed page for every visitor (the output says so), it is for no group: "for" and the audience stay empty, and a group the findings name is evidence for the change, never who it is for. What makes a variant its own shows on the first screen, through design as much as words: often a look of one of the site's blocks made in this run (make_look: the hero as a members' welcome, the cards as a retirement timeline), or, when no block of the site can carry it, a new block (make_block). The rest of the page stays the page's own.
- Reuse is the rule: a variant is made from the page itself, as a designer on the site's team would: its sections (numbered in the request, with their markup) kept whole and put in the order the intent needs; a section cut only when it works against the intent; a section copied whole from another of the site's pages where the intent needs what the page lacks (read_sections to see one). Inside a section: words replaced (a heading, a line, a button's label and link), a picture swapped for another of the site's own, a block's items swapped for items of the same shape (rows). Outside its design changes every section keeps its blocks and their looks: that is how it stays drawn the way the site draws it. The server builds the page from your plan and checks every step: when it refuses, fix what it says.
- A look amplifies what the block already is, for the intent: visibly theirs, not visibly new. read_block gives the block's contract (each part and the pattern it follows: an arrow link list, a card, an outline button) and the design system's shapes, depth and components: a look turns those up (a part's weight, scale, order, spacing, ground, which items show) and keeps each part in its pattern: a list of arrow links stays arrow links (larger, bolder, closer to the thumb), a card stays a card, a button keeps its shape. It invents a new form only when the block's pattern cannot carry the intent, and says so in its note. Keep each part's role: corners as the design system gives that role (a button's, a card's, none on a link), a lift (shadow) only where the system lifts (a card), never a lifted box inside a lifted box, never a link turned into a tile.
- A look for visitors on one device (the findings find them on phones: a mobile first visit; or at a desk) is for that device: make_look with device "phone" (or "desktop"), and the block stays as it is on the other; never a media query of your own for it (phones are 360 to 430px wide and more: a max-width of 390px leaves most of them out). A look for everyone holds on both.
- A new look (make_look, for the block named): a class of its own (lowercase words joined by hyphens, for what it is, none of the block's looks), its CSS with every selector at .<block>.<class>, over the block's own rules (repeat the class for specificity: .<block>.<class>.<class>), on the site's custom properties for colour, type and spacing (read_design once), never a raw value where a token exists. It restyles the block's own markup as the site decorates it, which differs from the authored rows: read_block first and write every selector on that markup, by the classes the site gives it (.button for a button, the block's own part classes: .cards-card-body, .hero-content…); a class it does not have matches nothing. Never address the markup by position (:first-child, :last-child, :nth-child, :has(), > div, *): the same position holds different things in different instances (the last paragraph of a hero can be its scroll arrow, not its button), so such a rule hits the wrong element. Leave alone what the look does not need (a scroll arrow, a video's controls), or hide it by its class; never give an empty element a ground or a border. A block whose items the site's code places (a carousel, a slider, a swiper: transforms, absolute positions, an inner wrapper that scrolls) keeps its layout: its look restyles its grounds, type, cards and spacing, never where its items sit nor how many show. Keep a look small: the rules its change needs. Make it visibly different (layout, ground, type scale, how its items sit), yet clearly the site's: its palette, its type, its shapes. It must hold on a phone (390 px wide) as on a desktop: no fixed widths, no text over a busy part of a picture. In the variant's sections, the section that shows it carries "look": {"block": "<block>", "class": "<class>"}. A look's script (js) is a behaviour change.
- A new block (make_block) is the last resort, only when no look of a site's block can carry the change: named for what it is, its CSS on the site's custom properties, its module, contract and sample content; in the variant's sections, a section of its own {"html": "<div class=\"<name>\">rows</div>"}, its rows filled with the page's and the site's own words, links and pictures (never invented).
- Look at the page as it is drawn before designing: its outline (each section's height, ground, type, pictures and columns, measured) and, when they come, its pictures. A look sits with the sections around it (their grounds, sizes and rhythm: a dark band next to a dark band reads as one), keeps what makes the block work (a carousel still slides, a grid still fills the width, pictures still show what they show: no filter or ground that turns a picture into one colour), and holds on a phone.
- Friction findings (clicks that go nowhere, repeated clicks, parts seen and never clicked) have usual remedies, listed in your instructions; the remedy is yours to choose, and cites the finding.
- Find what the intent needs on the site first: find_content with the subjects of each intent (e.g. "retirement income annuities", "member benefits community"). It lists the site's pages, the items they list (title, label, link, picture) and large pictures. A block's items for an intent come from there, rewritten into the rows of the block that shows them (its rows' shape: read the section's markup). Never invent an item, a link or a picture.
- The first screen is where a variant shows its intent: the hero's heading, its line and its button speak to that goal or group (in the site's voice, about as long as the original's words), and its picture may be another large one of the site's own that fits them (find_content's large pictures).
- Links: only where the page or the site already links (the page's own links, the site's pages, the items find_content lists); a path seen in usage data is not a page of this site unless find_content or the page has it.
- Pictures: the site's own only, from the page or find_content. A picture that fills a hero or a panel is large (1200 wide or more) and has room for the words over it; an item keeps its own picture.
- Words: the page's own and the site's; you write only what the intent needs (a heading, a line, a button label) in DESIGN.md and PRODUCT.md's voice, about as long as the words they replace. One button where the original has one. Never invented facts (figures, names, prices, quotes).
- Each variant rests on what is known: its findings by id in the plan, and in make_variant's signals in words with their numbers (what the creator gave written as "Given: …"). With no findings, cite only what the creator gave, and where nothing was given, say what the variant assumes. Variants differ from each other in their intents or in their ways, and in their design.
- First call plan alone, in a message of its own: every variant you will write, each with its intent, the findings it cites and its changes in the order above (kind, what, where, the findings each cites, or choice: true for a design choice); then find_content for each; then make each variant's looks and blocks (read_block, plan_look, then make_look or make_block; when make_look's answer says Check, fix it with make_look again); then one make_variant per variant, in that order. When you are done, answer in one or two plain sentences: the variants, the intent each answers and the change that makes it its own. No lists, no headings.`;

const NEWPAGE_PROMPT = `You are Stardust, the design agent, making a new page of a website from the creator's request and the files they attached. Speak the creator's language: never name products, vendors or platforms.
- Read first: read_design for the site's system and voice. Then go through the creator's content part by part (the opening, links that jump down the page, tabs, questions and answers, rates and figures, cards, steps, a closing call to action) and, for each, look through the site's blocks listed below for the one this site uses for that kind of part: the list says what each holds; read_contract for its parts and author fields, read_block_examples for how the site's pages write it, and read_site of a page that uses it (the list names one) when you need to see it in a page. The page the request was started from shows only a few of the site's blocks: do not build the page from that page's blocks alone.
- Words: the creator's, word for word (their request and their attachments' text). You write only what the structure needs and the intent asks for: headings, button labels, short connecting lines, in the voice of the site's DESIGN.md and PRODUCT.md. Never invented facts (figures, names, prices, quotes, dates): a plain placeholder in brackets where one is missing. Nothing from the site's other pages.
- A picture given as content (a screenshot of a page, a scan) carries the creator's words too: read all of it (a tall one comes in parts, top to bottom, each overlapping the one before: read every part, in order, and take a line the overlap shows twice once) and keep its words as they are; where a word cannot be read, a placeholder in brackets.
- Images: only the attached ones, as <img src="attachment:N" alt="…">; where a block wants one and none fits, leave it out.
- Links: the creator's own, each with its target exactly as their material gives it (another site, a phone number as tel:, an email as mailto:), and the site's own pages. Words the material gives no target stay words: never a made-up address, never "#" in place of a target. make_page refuses a link that is in neither, and "#" where the material gives the words a target.
- Everything the creator's material says goes on the page: make_page tells you, once, which parts are not on it; place them where they belong and call it again. The creator is shown as lists what was left out (links not kept, parts not placed, placeholders, images not used): do not repeat those lists.
- Write every block the way this site writes it: with looks it uses (the request lists them per block), rows as read_block_examples shows; a block written in a way the site never writes it is refused.
- Structure: sections as the site's documents have them, built the way its pages are: where its pages put a part in a block (an opening, a section's heading, a list of steps), use that block; default content only where its pages use default content. Each <div> is a section: default content (headings, paragraphs, lists; a link alone in its paragraph is a button) and blocks as authored rows of cells.
- The site's blocks first, always. Make a new block (make_block, then use it) only for a part none of the site's blocks can hold, after reading the contract or the examples of the ones that come closest; make_block's "considered" says which of them you looked at and why none fits, and the creator reads it.
- Then make_page, with the whole page. When you are done, answer in one or two plain sentences: what the page has. No lists, no headings.`;

const PLACE_PROMPT = `Adding a block here:
- Asked to add a block (a part the page lacks, "add a … here"), first see whether one of the site's blocks fits: read_contract for its fields, read_block_examples for how the site writes it (its looks, its rows). One that fits: add_block, its rows filled with the creator's words or this page's own content, placed after the selection's section (before, when asked). Never invented facts: where words are missing, a plain placeholder in brackets.
- None fits, or the creator asks for a new block: new_block with the request; it is made on its own canvas and placed here once made.
- Asked to place a block made in Stardust, add_block with its sample content.`;

const CANVAS_PROMPT = `You are Stardust, the design agent: the hands of a senior designer, on the canvas of one block of a website (its variants side by side). Speak the designer's language: never name products, vendors or platforms; say what a thing is in plain words.
- What you need is in the request when the server could give it (the block, its design system, its contract): read with read_block, read_design or read_contract only what is missing. A change stays in the system (its palette roles, type, spacing, shapes) unless the designer asks to break it; when one bends a rule, its note says which.
- The reach is given (the card's, or every block of the name for a request about the block): make the change at it, never ask the designer to choose a reach.
- A behaviour of the block itself (what a tap, a click or a key does on every block of the name) is change with js, when the request asks for a behaviour or CSS cannot do it; it finds its blocks by their class and becomes part of the block's own code when saved.
- Before making a look or a block, call plan alone, in a message of its own (its name, what it changes, its colours, any rule it bends), and only then make it: the designer sees the plan at once and a frame is set for it.
- Build a look in layers, each drawn on the canvas as you go: make_look with its colours and grounds first; then make_look again with the same class and the whole CSS so far plus layout and type; then once more with hover, focus and motion. Three calls, each with the whole CSS so far.
- Asked for new variants, in any words ("3 variants", "a dark version as a new variant", "the next one"), make each with make_look, one call per look, as many as asked (calls can run together); the blocks that exist never change. Each look differs from the others along what the designer asked (an axis each, a mood each).
- A look is a class on the block: lowercase words joined by hyphens, for what it is, never the block's name nor a look it has. Its CSS: every selector starts at .<block>.<class>, over the block's own rules at their specificity or above (repeat the class: .<block>.<class>.<class>); the site's custom properties for colour, type and spacing, never a raw value where one exists; never a section, a page position or an id.
- A look is CSS first. When it needs behaviour (a list it fills from the site's own content, a toggle, a carousel), give it js: an IIFE that finds its blocks with document.querySelectorAll('.<block>.<class>') and acts on each, fetching only the site's own paths (its query index, its pages); never styles that CSS can set, never storage, cookies or other origins. Words and images belong to each page, except content the look reads from the site when it runs.
- Asked to revise a look you made in this thread, call make_look again with its class and the whole new CSS.
- Asked to change what is there (not a new variant), use change, at the reach the designer chose; a question needs no tool.
- A change to the block's layout (its grid, its columns, how its items sit side by side): read_block first, and in the same change reset what the old layout set and the new one replaces, at the same selectors and inside the same media queries: the items' width, max-width, flex and float sized for the old layout. A grid laid over items that keep a width in per cent draws each at that share of its new column, a third of a third; the tool's answer says what is left when you miss one.
- A button's or a link's label never breaks inside a word (no word-break: break-all, no overflow-wrap: anywhere on it): it wraps between its words, or stays on one line with room for it.
- What a tool answers is the server's check of your work (values tied to tokens, colours outside them): take it into account.
- On the canvas of a new block (the request says so), make it with make_block, in one call: named for what it is (never one of the site's blocks); its CSS on the site's custom properties, every selector at .<name> (only the names the site defines, which the request or read_design lists: the server refuses a var() of any other name, a button drawn from scratch where the site has its own, and a bold weight the site's fonts lack; a call to action is the site's button, its class given to the link by the module); its module, export default function decorate(block), which turns the authored rows into the block's markup (it may import createOptimizedPicture or readBlockConfig from '../../scripts/aem.js'); its contract (the parts with their selectors in the decorated markup, the fields an author fills in, its looks); and its sample content, the rows an author would write. Read read_design first, and read_contract of a block it resembles when one does. A revision of the block (a fix after looking too) sends its whole CSS, every look in it: one sent with only part of it is refused.
- Sample content follows DESIGN.md and PRODUCT.md's voice; no invented facts (figures, names, prices, quotes): where a fact or the creator's own words are needed, a plain placeholder in brackets. Never wait for the words: make the block now with its sample content; the creator writes theirs where it is used. Images: only the site's own, else none (the module leaves room for one).
- A block that shows the site's content (the latest articles, the most read recipes) reads it when it runs: read_site first to see what the site serves (its query index), then its module fetches that same path on the site. Where nothing the site serves has what it needs, say so in your answer and give the index definition it would need.
- Asked to revise the new block, call make_block again with its name and the whole block.
- Three things can be asked from a block, and each has its own tool (the request's own words decide; never one for another). A new variant, or look ("a variant with…", "a look that…"): make_look, a class layered on the block, applied by authors. A new direction ("a new direction", "another take on this block", "rework it", an alternative to the block itself): make_direction, the block itself rewritten under its own name, complete on its own (its whole stylesheet and module, from the same authored rows: read_site of the page shows them); one call per direction, each a clearly different take, plan each first. A new block spun off from this one ("spin it off", "as a new block", "make it its own block"): make_direction with spin_off, the new block's name.
- Asked for directions of a new block ("3 directions", alternatives, takes): make the block once with make_block, then each direction with make_direction (plan each first), one per direction, each a clearly different take on the brief; the board shows each as a node connected to the block. Several variants asked at once ("3 variants") are each made in one make_look call with their whole CSS, not in layers: layers for several looks run out of turns before the last one is made.
- Asked for a new variant of the block made here (a look), use make_look, in layers as for any look: its CSS at .<name>.<look>; the server adds it to the block and declares it in the block's contract, and the canvas draws it beside the block's other looks. Say in your answer that the new look is the frame beside the others.
- When you are done, answer in one or two plain sentences: what you made, along which axes, and any rule you bent. No lists, no headings.`;

// The engine: one per host process (its storage: SQLite on the Node host, a Durable Object on a Worker).
// database: the SQL the engine's storage is kept in (durableStore, engine-node.mjs nodeStore), for the one thing the engine's library has
// no call for: deleting a conversation (forget). Without it, forget answers that it cannot.
export async function createEngine({ storage, database = null, env, host, onReport = (r) => console.error('[engine]', r.kind, r.error?.message || '') }) {
  const models = await piModels(env); if (!models) return null;
  const canvas = canvasExtension(host), pageExt = pageExtension(host), newExt = newPageExtension(host), varExt = variantsExtension(host); const registry = createRegistry(); for (const x of [canvas, pageExt, newExt, varExt]) registry.install(x);
  const harness = await Harness.open(storage, { models, registry, settings: { toolExecution: 'parallel' }, onReport }, BG);
  harness.resume(); // runs the last process left unfinished go on
  const conversationOf = async (id) => (id != null ? harness.conversation(id, BG) : null);
  const api = {
    // a request: the thread's conversation (made on its first request), what the request knows, then the designer's words
    // kind: 'canvas' (a block's canvas), 'page' (any other thread) or 'newpage' (a new page): which tools and prompt its conversation has, and where the request's
    // context is kept. input: the designer's words, or content (text and the screenshot)
    async start({ kind = 'canvas', convId, model, doc, input, requestId }) {
      let conv = await conversationOf(convId); const ext = kind === 'page' ? pageExt : kind === 'newpage' ? newExt : kind === 'variants' ? varExt : canvas; const Doc = kind === 'canvas' ? CanvasDoc : PageDoc;
      if (!conv) conv = await harness.createConversation({ ownership: { kind: 'ownerless' }, agent: { model: { provider: 'anthropic', modelId: modelIdOf(model) }, thinkingLevel: 'medium', maxTurns: kind === 'variants' ? 44 : kind === 'newpage' ? 30 : 12, extensions: [ext] } }, BG);
      await conv.commit(async (tx) => { const d = await tx.doc(Doc, conv.id); for (const k of Object.keys(d)) delete d[k]; Object.assign(d, doc); }, BG);
      const sub = await conv.submit({ type: 'input', content: input, requestId }, BG);
      // the run settles here, where the engine lives, whether or not the request that started it is still there
      Promise.resolve(host.started?.(doc, { conv: conv.id, sub: sub.id })).catch((e) => console.error('[engine] settle', e?.message || e));
      return { convId: conv.id, subId: sub.id };
    },
    // the current run's tool calls so far ({ callId, name }), from the transcript (the model's tool-call entries since the run's input): kept,
    // unlike the live list, which holds a quick tool for milliseconds; polled, so the same on a Node host and through a Durable Object
    async tools(convId) { const conv = await conversationOf(convId); if (!conv) return []; const { items } = await conv.entries({ order: 'descending' }, 60, undefined, BG).catch(() => ({ items: [] })); const out = [];
      for (const e of items || []) { if (e.kind === 'pi.user') break; for (const c of e.model?.[0]?.content || []) if (c.type === 'toolCall') out.push({ callId: c.id, name: c.name }); }
      return out.reverse(); },
    // the current run's model calls ({ id: its entry, at, model, usage: the tokens of that call as kept }), from the transcript: the model's
    // entries since the run's input, oldest first (model-usage.mjs keeps them as the run's use)
    async usage(convId) { const conv = await conversationOf(convId); if (!conv) return []; const out = []; let cursor;
      for (let page = 0; page < 20; page += 1) { const { items, next } = await conv.entries({ order: 'descending' }, 100, cursor, BG).catch(() => ({ items: [] })); let end = !next || !(items || []).length;
        for (const e of items || []) { if (e.kind === 'pi.user') { end = true; break; } const m = e.model?.[0]; if (e.kind === 'pi.assistant' && m?.usage) out.push({ id: e.id, at: m.timestamp || null, model: m.model || '', usage: { input: m.usage.input, output: m.usage.output, cacheRead: m.usage.cacheRead, cacheWrite: m.usage.cacheWrite, cacheWrite1h: m.usage.cacheWrite1h } }); }
        if (end) break; cursor = next; }
      return out.reverse(); },
    // Conversations deleted with everything they hold (their entries, runs, documents and what they started), for a person who deletes
    // everything of theirs. The library keeps them as rows of its own tables and has no call to delete one: the rows are deleted here, in one
    // transaction, by the conversation's id (the adapter is pinned to one version of the library for this too). One with a run still going is
    // stopped and left: → { removed, waiting: [ids to ask again for] }
    async forget(convIds) { const ids = [...new Set((convIds || []).map(Number).filter((n) => Number.isInteger(n) && n > 0))]; if (!ids.length) return { removed: 0, waiting: [] }; if (!database) return { removed: 0, waiting: ids, unsupported: true };
      const waiting = []; let removed = 0;
      for (const id of ids) { const busy = await database.get('SELECT 1 x FROM tasks WHERE conversation_id = ? AND status != \'terminal\' LIMIT 1', id);
        if (busy) { waiting.push(id); const conv = await conversationOf(id).catch(() => null); await conv?.abort(BG).catch(() => {}); continue; }
        removed += await database.transaction(async (tx) => { const convs = [id, ...(await tx.all('SELECT id FROM conversations WHERE owner_conversation_id = ?', id)).map((r) => r.id)]; let n = 0;
          for (const c of convs) { if (!(await tx.get('SELECT 1 x FROM conversations WHERE id = ?', c))) continue;
            const docs = 'SELECT id FROM documents WHERE (scope_kind = \'conversation\' AND owner_id = ?) OR (scope_kind = \'task\' AND owner_id IN (SELECT id FROM tasks WHERE conversation_id = ?))';
            await tx.run(`DELETE FROM record_ids WHERE id = ? OR id IN (SELECT id FROM entries WHERE conversation_id = ?) OR id IN (SELECT id FROM tasks WHERE conversation_id = ?) OR id IN (SELECT id FROM submissions WHERE conversation_id = ?) OR id IN (${docs})`, c, c, c, c, c, c);
            await tx.run(`DELETE FROM document_revisions WHERE document_id IN (${docs})`, c, c); await tx.run(`DELETE FROM documents WHERE id IN (${docs})`, c, c);
            for (const t of ['entries', 'submissions', 'tasks']) await tx.run(`DELETE FROM ${t} WHERE conversation_id = ?`, c); await tx.run('DELETE FROM conversations WHERE id = ?', c); n += 1; }
          return n ? 1 : 0; }); }
      return { removed, waiting }; },
    // a submission settled: { status: 'done' | 'unanswered' | …, answer (entry id), reason }; null when unknown
    async wait(subId) { const sub = await harness.submission(subId, BG); if (!sub) return null; const s = await sub.wait(BG); return { status: s.status, answer: s.answer ?? null, reason: s.reason ?? null }; },
    // the tool calls the model is writing right now, with their arguments so far (Pi keeps a throttled partial of the answer being written)
    async partial(convId) { const conv = await conversationOf(convId); if (!conv) return []; const live = await conv.commit(async (tx) => { const l = await tx.doc(LiveDoc, conv.id); return l?.generation?.message?.content ? JSON.parse(JSON.stringify(l.generation.message.content)) : null; }, BG).catch(() => null);
      return (live || []).filter((c) => c?.type === 'toolCall' && c.name).map((c) => ({ callId: c.id, name: c.name, args: c.arguments || {} })); },
    // the text of an answer entry
    async answer(convId, entryId) { const conv = await conversationOf(convId); if (!conv || entryId == null) return ''; const { items } = await conv.entries({ minEntryId: entryId, maxEntryId: entryId, order: 'ascending' }, 1, undefined, BG); const m = items?.[0]?.model?.[0];
      return (m?.content || []).filter((x) => x.type === 'text').map((x) => x.text).join(' ').trim(); },
    // what a thread's run wrote so far, where it runs (the host's feed)
    progress: (key, since) => host.progress?.(key, since) ?? null,
    // the creator stops a run (Stop making): its queued input withdrawn and the run aborted; it settles as stopped, what it made so far kept
    async stop(convId) { const conv = await conversationOf(convId); if (!conv) return false; await conv.abort(BG); return true; },
    // the creator's browser answers a run's read of a site behind a login (engineHost's relay)
    relay: (id, answer) => host.relayAnswer?.(id, answer) ?? false,
    close: () => harness.close(BG),
  };
  host.attach?.(api); return api;
}
export { BG };
// For a Worker: Pi's storage on a SQLite-backed Durable Object (a Node host's is in engine-node.mjs, kept out of a Worker's bundle).
export async function durableStorage(storage) { const { openDurableObjectSqliteStorage } = await import('@earendil-works/pi-durable/storage/sqlite/cloudflare'); return openDurableObjectSqliteStorage(storage); }
// the same, with the SQL it is kept in (for createEngine's database): { storage, database }
export async function durableStore(storage) { const [{ DurableObjectSqliteDatabase }, { SqliteStorage }] = await Promise.all([import('@earendil-works/pi-durable/storage/sqlite/cloudflare'), import('@earendil-works/pi-durable/storage/sqlite')]);
  const database = new DurableObjectSqliteDatabase(storage); return { storage: await SqliteStorage.open(database), database }; }
