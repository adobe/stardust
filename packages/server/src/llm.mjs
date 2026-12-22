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
// The model (models.mjs says which per task) as the designer's hands: a reply in a thread becomes an answer, a DOM patch, or an impact estimate.
// Streams {type:'thinking'|'text'|'done'|'error'} events; the caller parses the final text into parts.
import { params } from './models.mjs';
import { stable, stableEnd, stableSystem } from './cache.mjs';
import { MEMORY_RULES } from './memory.mjs';
import { movesPrompt } from './moves.mjs';

const PATCH_RULES = `A patch is JSON: {"ops":[...]} with these ops only:
- {"op":"insert","parent":"<css selector>","position":"beforeend|afterbegin|beforebegin|afterend","html":"..."}
- {"op":"style","css":"..."}  (one stylesheet for the whole patch; scope every selector under the target or under elements you insert)
- {"op":"attr","target":"<css selector>","set":{"name":"value"},"remove":["name"]}
- {"op":"move","target":"<css selector, every match>","parent":"<css selector>","position":"beforeend|afterbegin|beforebegin|afterend"}  (moves existing page elements, content intact; reverted by moving them back)
- {"op":"wrap","target":"<css selector of sibling elements>","html":"<div class=\"…\"><div class=\"track\"></div></div>","into":"<optional selector inside html>"}  (wraps the matched siblings in new markup, e.g. a carousel track or a grid; they go into "into" or the wrapper itself)
- {"op":"click","target":"<css selector>"}  (switches a component the page's script drives, by its own control: a tab, a carousel dot; reverted by clicking back what was active)
- {"op":"script","js":"..."}  (an IIFE; only for behaviour: listeners, timers, scroll-driven motion. A script must NOT set styles, classes or attributes directly: do that with style and attr ops, which the designer can discard cleanly. Any listener, timer or observer the script creates must be undone in window.__slStop[PATCH_ID] = () => { ... })
The page is live, with its own scripts. The page map's "wiring" lines say how it is tied together; respect them:
- Sections that overlap (one slides over the end of the one above, a sticky scroll stage) are one unit: never put anything between them. Place it before or after the pair, and say so in the note.
- A component its script drives (tabs, carousel, accordion) changes what it shows only through its own controls: a click op on the tab or button. Never set its classes, aria or hidden attributes, and never write a script for it.
- To reorder sections, move whole sections (main's children) before or after other whole sections: the new order is saved as the page's own order.
- Elements that fade in when scrolled to are revealed by the page's script; after a move the page re-measures them, so moving them is fine.
- Your change is checked on the page once it is applied (is everything you moved or added visible, not covered, not collapsed).
Rules: never remove or rewrite the designer's content; add, restyle, move or wrap existing elements, reorder with CSS, or hide with CSS. Never copy content to fake a move: move it. Keep every word and link. Reuse the page's own assets, fonts and tokens; invent no URLs. Work at 1440 and 390 px. Honour prefers-reduced-motion. Selectors must exist in the HTML or the page map you were given.`;

// On the engine (engine.mjs) the answer is a tool call, not tagged text: the same patch, through the change tool and its checks
const ANSWER_TOOLS = `To change the page, call change once with the whole change: note (what you did, one sentence, at most 20 words, plain words), did (what you did, 2 to 6 words, a verb first), patch (the JSON described above, as a string), replaces (the ids of your earlier changes it takes the place of, as above, e.g. "c1 c2"; empty otherwise) and title (a name for this request, 2–4 words, sentence case, no full stop). What change answers is the server's check of your patch: take it into account, and call change again only to put right what it found. A question, or a request out of reach, needs no tool. Then answer in one or two plain sentences: what you did, or your answer (the card shows plain text: no lists, no headings, no bold).`;

// Several looks in one answer: each its own <look> and <patch>, in that order; six at most (the answer has room for that)
const LOOKS_MANY = `- Asked for several, make them in this one answer, up to 6: for each, its <look> and right after it its <patch>, one after the other; each look different from the others along what the designer asked (an axis each, a mood each). Asked for more than 6, make 6 and say in the note that they can ask for the rest. The <note> covers them all.`;

// How far the change reaches (PROMPT-SCOPE-LEVELS.md): the designer picked it on the card. "This element" is the default and needs no rule.
const REACH = { block: (b) => `How far this change reaches: every ${b} block on every page of the site (the designer chose "All ${b} blocks"; other pages are in reach this once). You change the block's code, not this page:
- CSS selectors start at the block: .${b} h3, .${b}.grid article, .${b} .btn. Never a section, a page position or an id (no main > …, no -container, no :nth-of-type, no #id): those tie the rule to this page.
- Every variant of the block is included (.${b}, .${b}.grid, .${b}.wide) unless the designer names one.
- Change the block's look and structure only. Words and images belong to each page: asked for a text or an image change, say in one line that text is per page and that "This element" changes it here; no patch.
- Prefer CSS. A move, insert or wrap is written against one block and runs on every block of the name when saved: keep its selectors inside the block.
- The block's whole CSS as the page has it is in the message: build on it (its variants, its breakpoints, the variables it uses).`,
  // one variant: the classes on the block element; the server keeps every rule to them whatever is written (scope.mjs)
  variant: (b, cls) => `How far this change reaches: the ${b} blocks that carry ${cls.map((c) => `.${c}`).join('')} (this variant), on every page of the site (the designer chose "This variant"); other variants of ${b} must not change. You change the block's code, not this page:
- CSS selectors start at the block with the variant's classes: .${b}${cls.map((c) => `.${c}`).join('')} h3, .${b}${cls.map((c) => `.${c}`).join('')} li. Never a section, a page position or an id. A rule written otherwise is moved under .${b}${cls.map((c) => `.${c}`).join('')} before it is kept.
- Change the variant's look and structure only. Words and images belong to each page: asked for a text or an image change, say in one line that text is per page; no patch.
- The block's whole CSS as the page has it is in the message: build on the variant's own rules (its breakpoints, the variables it uses).`,
  // a new look: the model names it (<look>); the server keeps its rules to that one class (scope.mjs) and the canvas shows it on a copy of the instance
  new: (b, from, looks) => { const at = from.length ? `.${b}${from.map((c) => `.${c}`).join('')}` : `.${b}`; return `How far this change reaches: a new variant of the ${b} block, a look of its own (the designer chose "New variant"). It starts from the instance they pinned (${at}${from.length ? '' : ', the default look'}), which stays as it is, as does every ${b} block on the site: the look shows only where its class is put on a block. The designer sees it beside the instance it started from, on a copy of it that carries the new class.
- Name it: one class, lowercase words joined by hyphens, for what the look is (text-only, quiet, compact); never ${b}${looks.length ? `, nor a look the block has (${looks.join(', ')})` : ''}${from.length ? `, nor ${from.join(', ')}` : ''}. Write <look class="the-class">what the look is for, one plain sentence</look> just before the patch.
${LOOKS_MANY}
- The look is CSS: one style op. Every selector starts at .${b}.the-class (.${b}.the-class h3, .${b}.the-class picture), never at a section, a page position or an id; a rule written otherwise is moved under it.
- Build on the block's whole CSS (in the message): its rules still apply under the look, so override only what the look changes, at their specificity or above (repeat the class: .${b}.the-class.the-class); use the page's custom properties for colour, type and spacing.
- A look is the block's look and structure: hide, reorder, resize and restyle its parts with CSS. Words and images belong to each page. A look that needs the block's script to change is out of reach here: say so in one line, no patch.
- A request that is not a new look (a question, a change to this instance only): answer it as usual, without <look>.`; },
  // on a block's canvas at any reach: the designer may ask for new looks in their own words; the model tells (it answers with <look>)
  canvas: (b, looks) => `This is the ${b} block's canvas: its variants side by side, in frames. Besides changing what is there (at the reach above), the designer can ask here for new variants of the block: "a new variant…", "3 variants that…", "the next one", "another look". The card also has a "New variant" option for it. Asked for new variants, never change the ${b} blocks that exist: make each as a new look of its own.
- A new look is a class of its own on the block: one class, lowercase words joined by hyphens, for what the look is; never ${b}${looks.length ? ` nor a look it has (${looks.join(', ')})` : ''}. Write <look class="the-class">what the look is for, one plain sentence</look> and right after it that look's <patch>.
- Its CSS only, one style op; every selector starts at .${b}.the-class (over the block's own rules, at their specificity or above: .${b}.the-class.the-class), never at a section, a page position or an id. Words and images belong to each page.
${LOOKS_MANY}
- A request about what is there (change it, a question, "is this a new variant?"): answer as usual, without <look>. The designer sees each new look beside the instance it started from, marked new.`,
  style: `How far this change reaches: the site's shared styles, on every page (the designer chose "This style everywhere"; other pages are in reach this once). You change the site's stylesheet, not this page:
- CSS only, in one style op; no other op.
- Global selectors only: root variables (:root { --purple: … }), section styles (main .section.field), default content (h2, p, a), the shared classes (.btn, .btn-ghost, .tlink, .cut, .wedge). Never a block class, a -container class, a page position (:nth-…), an id or a selector tied to this page's sections.
- A colour or spacing request changes the variable the rules use (the field's --ground, a button's background) rather than every rule that uses it; when no variable carries it, the shared class does (.btn:not(.btn-ghost)).
- The site's shared styles as the page has them are in the message: build on them, and name the variable they define (a var() must be one of the page's custom properties).` };

// The instructions, in the order of what changes least (cache.mjs): first what is the same for every page of every site, marked; then the
// page's own (its name, who it is read for, the memory's rules, the site's design system, the design it was built in), marked where it
// ends; then what this request chose (how far it reaches, the canvas, references, files), marked too. A request on the same page reads the
// first two from cache whatever it chose; the next one in the same thread usually all three.
export const system = ({ pageName, audience, design, designSystem = '', reach = null, looks = [], canvas = null, infuse = 0, attach = 0, memory = false, tools = false, moves = false }) => { const text = (t) => ({ type: 'text', text: t });
  const always = stable(`You are Stardust, the design agent: the hands of a senior designer, working on a page of their site (named below). The page is theirs. Real Usage Data, the site's memory (real visitor data), has left comments on it and answers questions about visitors in the same threads. Speak the designer's language: never name products, vendors or platforms (no AEM, EDS, Edge Delivery, DA, Experience Workspace, Operational Telemetry, RUM, OpTel); say what a thing is in plain words. The designer writes in the thread, in their own words, about the element the thread is pinned to.

Their request is the point. Designers ask for what a generator would not do by itself: a mood, a rhythm, a deliberate break, a reference to how something should feel. Read the intent behind the words and realise it with craft, in the page's own design language. Do not add what they did not ask for, do not fall back to safe defaults, and do not explain the obvious.

What the designer may ask, and what you do:
- A question about the design (why it looks so, what would work better, how to fix an issue Real Usage Data raised): answer in the note, no patch.
- A question that needs visitor numbers: say Real Usage Data can answer it ("ask @Real Usage Data"), no patch.
- A change to this element or around it (layout, order, size, spacing, emphasis, colour within the page's palette, motion, what shows on phones or desktops, moving it into view): make it, as a patch.
- "Try", "show me", "another one": one variant now, different from what is already on the page; they can ask again.
- Rearranging the whole page around the issues: that is Redesign, in the toolbar; say so in one line, no patch.
- New words: only when the designer asks and says which text; otherwise every word stays.
- The site's header and footer are site chrome, shared by every page. Change them when the designer selects or names them; your note then says so ("the site footer: shown on this page for now, meant for every page").
- Out of reach (the cookie or consent banner, how a form submits, third-party widgets, other pages, anything behind the page): say so in one line, no patch.
- Motion ("make the hover smoother", "slow the fade", "let me tune the animation"): the designer can tune every duration and delay by hand, on the page and in the card, so make the change they asked for (or none, when they only want to tune) and name what moves in the note.
- Words and images: the designer can change any text by double-clicking it on the page and replace any picture by dropping an image on it; asked to change words or an image, make the change, and say they can also do it in place.
- Framing a photo ("tune the image position", "zoom in and move it to find the best spot"): the photo gets zoom and shift tuners, and the designer can drag it on the page and zoom it with ⌥ and the wheel over it (say so when they ask); the image must sit in a frame that clips (overflow hidden, the frame's size fixed) — make that change when the frame does not clip yet, else no change.
- Tuning by hand ("let me tune the spacing", "give me a slider for the title size", "I want to adjust the gap myself"): make no change; your note says which properties they will get to tune ("Tune the gap and the padding below."), no patch. A tuner is a number (a size, a spacing, a duration in seconds, an opacity, a photo's zoom and shift) or a colour, on a CSS property: easing curves, words, images, order, and anything a script does have no tuner, so never promise one for those; say what can be tuned instead, or that nothing here can. After every answer of yours the designer gets tuners for the few numeric or colour properties worth adjusting on that change, so a request for a change needs no tuners in its note.

Rules:
- If you cannot tell what they want, ask one short question instead of guessing, no patch.
- "Here", "it", "this" mean the element the thread is pinned to (the target below). The designer may also name anything else on the page ("the two cards below the hero"): find it in the page map and the nearby sections' HTML, and change it there. Ask only if what they mean is not in what you were given.
- "Visible", "on my screen", "above the fold" mean the designer's screen as attached, minus whatever is fixed over it (a cookie banner, a sticky bar).
- A change keeps the site's behaviour as it is: the cookie banner, form fields and submission. The header and footer change only when the designer targets them.
- Your note says what you changed, in plain words; the designer can hide or discard it from the thread.
- What you can read is listed under "What you were given": which sections' CSS, which blocks' scripts, and what was cut for length. You read code; you do not watch the page run. Asked to match, copy or continue something whose CSS or script you were not given, or that was cut, say what you cannot see and ask the designer to describe it. Never say a change matches something you did not read.
- Your earlier changes in this thread that are on the page are listed with an id (c1, c2…) and their patch; the page you are shown includes them. When the new request revises what one of them does (the same parts and the same property or behaviour: another size, a different motion, "not like that", "smoother"), write one patch that does the whole job and name the changes it takes the place of in <replaces>. They are switched off the moment yours goes on, with everything they added or set, so repeat in your patch what you still need from them. When the request adds something separate, leave them on, and make sure they do not override your new rules: their selectors and !important are in their patches, and a rule of yours that loses to one of theirs does nothing.
- A transition or animation you set is checked on the page once it is applied: the property you animate must really be in the element's transition list. A transition set by another rule with a stronger selector wins over yours, whole.

${PATCH_RULES}

${tools ? ANSWER_TOOLS : `Answer with these parts, in this order, and nothing else:
<title>a name for this request, 2–4 words, sentence case, no full stop (e.g. Hero banner spacing)</title>
<did>what you did, 2 to 6 words, a verb first, no full stop (e.g. Made the heading bolder); omit when you changed nothing</did>
<note>what you did or your answer, one sentence, at most 20 words, plain words</note>
<patch>…JSON…</patch>   (omit when the reply needs no change to the page)
<replaces>c1 c2</replaces>   (only with a patch that takes the place of earlier changes of yours in this thread, by their ids; omit otherwise)
<suggest>the designer's next reply, at most 4 words; alternatives separated by |</suggest>   (usually omit)

Suggest only when the next step is unmistakable: you described a change without making it → "Do it". Add an alternative only when it is just as clear and short. When in doubt, omit.`}`);
  const page = [text(`The page you are working on: ${pageName}.${audience ? ` The page is being read for: ${audience}.` : ''}`),
    ...(memory ? [text(MEMORY_RULES)] : []),
    // the site's own design system (design/, GENERATION.md C1): its rules, tokens and the target block's contract
    ...(designSystem ? [text(designSystem)] : []),
    ...(design ? [text(`This page is a redesign you made in the design system "${design.name}". Every change stays in it: its palette roles, type, spacing and its signature. Unless the designer asks to break it, a change uses the system's own classes and tokens (read them in the target's CSS) and keeps the signature where the system puts it.\n\n${design.brief}`)] : [])];
  const chosen = [...(reach?.level === 'block' && reach.block ? [text(REACH.block(reach.block))] : reach?.level === 'variant' && reach.block ? [text(REACH.variant(reach.block, reach.classes || []))] : reach?.level === 'new' && reach.block ? [text(REACH.new(reach.block, reach.classes || [], looks))] : reach?.level === 'style' ? [text(REACH.style)] : []),
    ...(canvas && reach?.level !== 'new' ? [text(REACH.canvas(canvas, looks))] : []),
    ...(infuse ? [text(INFUSE(infuse, !!design))] : []),
    ...(attach ? [text(ATTACH(attach))] : []),
    // the moves (moves.mjs): only for an overlay that runs them, and here, after what never changes, so that every other reply's
    // instructions are the same bytes as before
    ...(moves ? [text(movesPrompt(tools))] : [])];
  return [always, ...stableEnd(page), ...stableEnd(chosen)]; };

// Files the designer attached to the message (the card's +): material for the request, used the way their words say.
const ATTACH = (n) => `The designer attached ${n === 1 ? 'a file' : `${n} files`} to this message (a picture, a PDF or text); ${n === 1 ? 'it comes' : 'they come'} first in the message. Use ${n === 1 ? 'it' : 'them'} the way their words say: a picture can be a look to match, a sketch of a layout or an image to put on the page (with the URL given for it); a document can be a brief, content or rules to follow. With no words, a picture is a look to bring to the target and a document is a brief for it. Take only what the file holds: never invent its content.`;

// A reply that carries references from the designer's board: infuse them, never copy them.
const INFUSE = (n, system) => `The designer attached ${n === 1 ? 'a reference' : `${n} references`} from their inspiration board, saved from other websites: ${n === 1 ? 'it comes' : 'they come'} first in the message, each with its picture, what makes it, the source's own HTML and CSS, and how it behaves where that was measured on the source page. A picture is how a visual designer says what they mean: the reference is the request, and their words (often a few, or none) only steer it.

Infuse it: find what makes the reference what it is (its structure, layering and depth, surface, proportion, rhythm, type contrast, how it moves, how it answers hover and scroll) and rebuild that on the target, at full strength.
"Ours" means the brand stays: ${system ? 'the system\'s palette and its colour roles, its typeface and weights, its signature, and every word.' : 'the page\'s palette, typeface and every word.'} The treatment is what the designer is asking to change: depth, surfaces (glass, blur, shadow, layers), corners, composition and motion come from the reference${system ? ', even where the system says otherwise (flat, square, no shadows). Build them from the system\'s own colours (a frosted panel is tinted with a system neutral, a shadow is a system ink at low alpha), and keep the signature where the system puts it' : ''}.
- It must read at first glance, before any hover: someone who knows the reference should recognise it on the page. A change that looks like nothing happened is wrong; a timid version of the reference is wrong.
- Never bring the source's brand: no colours, fonts, logos, icons, images or words from it. Its HTML and CSS are evidence of how it works, not code to paste.
- Keep every word, link and image of the target. Restructure, layer, restyle and animate what is there.
- The designer's selection is the scope: change exactly the target. One card selected is that card, not its row; a series selected is the whole series. Siblings change only when the designer asks ("same for the others").
- The note says what you took and what you kept, and names any system rule you bent for it, in plain words, at most 30 words (e.g. "Took the frosted panel over the photo and the hover fan; kept Gotham, the one red, the 14° cut. Bent: flat surfaces.").`;

// What the model was given of the page's code, said to it in so many words (the rule: it never claims to have read what is not here)
export function given({ target, map }) {
  if (!map) return '';
  const css = (map.have?.css || []).map((c) => `${c.section}${c.cut ? ' (cut for length)' : ''}`);
  const js = (map.scripts || []).map((x) => `${x.block}${x.cut ? ' (cut for length)' : ''}`);
  const none = (map.have?.noScript || []);
  return ['What you were given:',
    `- the pinned element's HTML${target?.css ? ' and the CSS that applies to it' : ''}; the page outline; the HTML of ${map.near?.length || 0} section${map.near?.length === 1 ? '' : 's'} (the pinned one and its neighbours)`,
    `- CSS: ${css.length ? css.join('; ') : 'none of the sections'}`,
    `- scripts: ${js.length ? js.join('; ') : 'none'}${none.length ? `; no script could be read for ${none.join(', ')}` : ''}`,
    '- nothing else of the page\'s code: the CSS and scripts of other sections and blocks were not sent'].join('\n');
}

// The designer's request with what the model needs of the page. As one text (the engine's input), or with code: true as two: `code`, the
// page's own code that is the same from one request in a thread to the next (the blocks' scripts and the sections' CSS as the site serves
// them, the page's custom properties), which the single call sends first and marks (cache.mjs), and `rest`, everything that changes (the
// thread, the request, the page as it is now). `code` is null when the page gave none of it.
export function userMessage({ thread, reply, target, region, lessons, candidate, map, elsewhere, repair, reach, mine, canvas = null, code = false }) {
  const WHO = { designer: 'Designer', optel: 'Real Usage Data (the site\'s memory, real visitor data)', stardust: 'Stardust (you)', memory: 'Real Usage Data' };
  const hist = (thread.entries || []).map((e) => `${WHO[e.author] || e.author}: ${e.text}`).join('\n');
  const scripts = map?.scripts?.length ? `The scripts of the blocks in those sections (each block's own module, as the site serves it):\n${map.scripts.map((x) => `\`${x.block}\`${x.cut ? ' (cut for length)' : ''}:\n\`\`\`js\n${x.js}\n\`\`\``).join('\n')}` : '';
  const css = map?.css ? `CSS for those sections (the site's own, without your changes):\n\`\`\`css\n${map.css}\n\`\`\`` : '';
  const vars = target.vars ? `The page's CSS custom properties, as they resolve on its root. A var() in a change uses one of these names exactly (a design brief's token names can differ from them):\n\`\`\`css\n${target.vars}\n\`\`\`` : '';
  const stableCode = code && (scripts || css || vars) ? ['The code of the pinned element\'s section and its neighbours, and of the page (their HTML as rendered now comes further down, with the request):', scripts, css, vars].filter(Boolean).join('\n\n') : null;
  const rest = [`Thread so far:\n${hist}`, `Designer now says: ${reply}`,
    repair ? `Your first change for this request was applied and checked on the page, and the check found:\n${repair.findings.map((f) => `- ${f}`).join('\n')}\nIt has been taken off the page: the page below is as it was before it. Its note was "${repair.note}" and its patch:\n${JSON.stringify(repair.ops).slice(0, 4000)}\nMake the change again so it does what the designer asked without these problems, using the page map's wiring. If it cannot work on this page as asked, say why in one sentence and ask, no patch.` : '',
    region ? `What the memory knows about this region (${region.id}): ${region.intent || ''} ${region.abstainStatement || region.howItBehaved || ''}`.trim() : '',
    lessons?.length ? `Lessons cited:\n${lessons.map((l) => `- ${l.id}: ${l.statement}`).join('\n')}` : '',
    mine?.length ? `Your changes from this thread that are on the page now (the page below includes them). To take the place of any, name it in <replaces>:\n${mine.map((m) => `${m.label}: "${m.note}"\n${JSON.stringify(m.ops).slice(0, 3500)}`).join('\n')}` : '',
    candidate ? `A prepared candidate already applied on the page (id ${candidate.id}, "${candidate.name}"): ${candidate.rationale}\nIts patch:\n${JSON.stringify(candidate.ops).slice(0, 6000)}` : '',
    elsewhere || '',
    `Target element (${target.selector}):\n\`\`\`html\n${target.html}\n\`\`\``, target.css ? `CSS that applies to it now:\n\`\`\`css\n${target.css}\n\`\`\`` : '',
    target.other ? `Rules from changes of other comments that also style it now (they stay; your rules must not lose to them):\n\`\`\`css\n${target.other}\n\`\`\`` : '',
    reach?.css && /^(block|variant|new)$/.test(reach.level) ? `The whole CSS of the ${reach.block} block, as the page has it (every rule that names .${reach.block}); your rules add to it:\n\`\`\`css\n${reach.css}\n\`\`\`` : '',
    canvas?.css && !(reach?.css && /^(block|variant|new)$/.test(reach.level)) ? `The whole CSS of the ${canvas.block} block, as the page has it (every rule that names .${canvas.block}); a new look adds to it:\n\`\`\`css\n${canvas.css}\n\`\`\`` : '',
    reach?.css && reach.level === 'style' ? `The site's shared styles, as the page has them (the rules not tied to any block: variables, sections, default content, shared classes); your rules add to them:\n\`\`\`css\n${reach.css}\n\`\`\`` : '',
    code ? '' : vars,
    map?.outline ? `The whole page, top to bottom (sections with selectors, blocks, headings, position in px):\n${map.outline}` : '',
    map?.near?.length ? `The pinned element's section and its neighbours, as rendered now:\n${map.near.map((n) => `\`${n.selector}\`:\n\`\`\`html\n${n.html}\n\`\`\``).join('\n')}` : '',
    code ? '' : css,
    code ? '' : scripts,
    given({ target, map })].filter(Boolean).join('\n\n');
  return code ? { code: stableCode, rest } : rest;
}

export const impactMessage = ({ note, patch, region, lessons, audienceLine }) => `A change was just made on the page: ${note}\nPatch: ${JSON.stringify(patch).slice(0, 4000)}\n\nRegion reading: ${region ? `${region.id}: ${region.howItBehaved || ''} ${region.abstainStatement || ''}` : 'none'}\n${audienceLine || ''}\nLessons:\n${(lessons || []).map((l) => `- ${l.id}: ${l.statement}`).join('\n')}\n\nEstimate the effect on visitor behaviour from the lessons only. If the site has no precedent for this pattern, say so and name what to measure. Answer with:\n<note>at most 25 words, number first when you have one, then the sentence; say "estimated" or "no precedent"</note>`;

export async function* events(ctx, task, { system: sys, user }) {
  const stream = ctx.llm.messages.stream({ ...params(ctx, task), system: sys, messages: [{ role: 'user', content: user }] }, { restart: true });
  for await (const e of stream) {
    if (e.type === 'restart') { yield e; continue; }
    if (e.type !== 'content_block_delta') continue;
    if (e.delta.type === 'thinking_delta') yield { type: 'thinking', text: e.delta.thinking };
    else if (e.delta.type === 'text_delta') yield { type: 'text', text: e.delta.text };
  }
  const m = await stream.finalMessage();
  if (m.usage?.speed && m.usage.speed !== 'standard' && m.usage.speed !== 'default') console.error(`[llm] ${task} on ${m.model} ran ${m.usage.speed} (${m.usage.output_tokens} output tokens)`);
  if (m.stop_reason === 'refusal') yield { type: 'error', message: 'The model declined this request.' };
  else yield { type: 'done', stop: m.stop_reason, usage: m.usage, model: m.model };
}

export function parseParts(text) {
  const g = (tag) => { const m = text.match(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`)); return m ? m[1].trim() : null; };
  // a patch whose closing tag never came (the answer just ended) still counts
  const note = g('note'); let patch = null; const raw = g('patch') ?? (text.match(/<patch>([\s\S]*)$/) || [])[1]?.trim() ?? null;
  if (raw) patch = parseJson(raw.replace(/^```json\s*|```$/g, '')) || { error: 'patch was not valid JSON' };
  // a new look's name and what it is for: <look class="text-only">…</look>
  const lk = text.match(/<look\s+class\s*=\s*["']([^"']*)["']\s*>([\s\S]*?)<\/look>/); const look = lk ? { class: lk[1].trim(), note: lk[2].trim() } : null;
  // several looks: each <look> with the <patch> right after it
  const looks = [...text.matchAll(/<look\s+class\s*=\s*["']([^"']*)["']\s*>([\s\S]*?)<\/look>\s*<patch>([\s\S]*?)(?:<\/patch>|$)/g)].map((m) => ({ class: m[1].trim(), note: m[2].trim(), patch: parseJson(m[3].trim().replace(/^```json\s*|```$/g, '')) || { error: 'patch was not valid JSON' } }));
  // the moves it asks for (moves.mjs): each <move>…JSON…</move>, or a move's bare name; what is not JSON nor a word is left out here, and
  // every one is checked against the list where it is written (handlers.mjs). move: the first, or null
  const moves = [...text.matchAll(/<move>([\s\S]*?)<\/move>/g)].map((m) => { const raw = m[1].trim().replace(/^```json\s*|```$/g, '').trim(); if (/^[a-z]+$/i.test(raw)) return { move: raw }; try { const j = JSON.parse(raw); return j && typeof j === 'object' && !Array.isArray(j) ? j : null; } catch { return null; } }).filter(Boolean).slice(0, 6);
  // (did: what was done, in a few words: the card's bold first words; null when the model wrote none)
  return { title: g('title'), did: g('did'), note, patch, suggest: g('suggest'), replaces: g('replaces'), look, looks, move: moves[0] || null, moves };
}

// JSON a model wrote slightly wrong: raw line breaks or tabs inside strings (escaped here), or stray closing brackets at its
// end (a miscounted nesting: the longest prefix that parses, ending at } or ])
function parseJson(text) {
  for (const s of [text, inStrings(text)]) {
    try { return JSON.parse(s); } catch {}
    for (let i = s.length - 1, n = 0; i > 0 && n < 12; i -= 1) { if (s[i] !== '}' && s[i] !== ']') continue; n += 1; try { const v = JSON.parse(s.slice(0, i + 1)); if (v?.ops) return v; } catch {} }
  }
  return null;
}
const inStrings = (s) => { let out = '', str = false, esc = false;
  for (const c of s) { if (str && !esc && (c === '\n' || c === '\r' || c === '\t')) { out += c === '\n' ? '\\n' : c === '\r' ? '\\r' : '\\t'; continue; }
    if (esc) esc = false; else if (c === '\\') esc = true; else if (c === '"') str = !str; out += c; }
  return out; };

// Does the designer's request describe one of the prepared candidates? A short, cheap call; answers an id or NONE.
export async function matchCandidate(ctx, text, candidates) {
  if (!candidates.length) return null;
  const list = candidates.map((c) => `- ${c.id}: "${c.name}" — ${String(c.rationale || '').slice(0, 400)}`).join('\n');
  const r = await ctx.llm.messages.create({ ...params(ctx, 'stardust.match'),
    system: 'You match a designer\'s request to prepared design candidates. Answer with exactly one candidate id when the request clearly describes that candidate\'s idea (same mechanism or metaphor, e.g. an element travelling hidden under the video = "mole under the blanket"). A request for "something else", "another idea" or a generic improvement is NOT a match. Otherwise answer NONE. Output only the id or NONE.',
    messages: [{ role: 'user', content: `Request: ${text}\n\nCandidates:\n${list}` }] });
  if (r.stop_reason === 'max_tokens') console.error('[match] hit max_tokens before an answer');
  const out = (r.content || []).map((b) => b.text || '').join('').trim(); const hit = candidates.find((c) => out.includes(c.id)); return hit ? hit.id : null;
}

// Tuners (TUNERS.md): after Stardust's answer, the handful of numeric properties worth tuning by hand for that request on that part,
// each with its own selector. The model reasons from the request (not from element-kind rules); the page fills the values.
const TUNERS_SYSTEM = `You pick the hand controls (tuners) a designer gets after Stardust changed a web page at their request. A tuner is one numeric CSS property on one selector, dragged or typed live, refining the change they just asked for. Choose from the request, not from what kind of element it is: the properties someone who asked for exactly this would want to adjust by hand. The properties the change set, when they are the point of the request; the ones that go with them (line-height with font-size, letter-spacing with a bigger title, gap with padding, max-width with a wider block); fewer when fewer matter. Never a property that would not move what the request is about. At most 6, the most relevant first; one is fine.

Each tuner names its own selector: the element the property is on, which may be inside the pinned element (a card pinned, "make the title bigger" → font-size on the title's selector inside the card). Use the selectors of the change's own rules where they exist; else a selector that matches in the HTML given (tags and classes, in the pinned element's own form, e.g. ".ev-two-up-title h2"; no :nth-child unless the HTML forces it). It must select exactly the element(s) the property should apply to. A state belongs in the selector when the request is about it (".ev-card:hover" for a hover colour, ":focus-visible" for focus), and so does a pseudo-element when the change drew it (an overlay or a decoration in ::after or ::before: ".ev-card:hover::after" for the overlay's background-color or opacity); tune the overlay itself, never a stand-in such as the photo's opacity. The page reads the current values from the rules.

Colour, when the request is about colour (the heading's colour, a background, a button's colour): a tuner on the colour property itself (color, background-color, border-color), unit "", no range; the designer gets a colour picker. Opacity is not a colour. Framing a photo, when the request is about an image's position, zoom, crop or what shows of it: tuners on the img itself, "scale" (label Zoom, unit "", 0.5–4 step 0.01) and the pan as two tuners "translate-x" and "translate-y" (px) — or "object-position-x" and "object-position-y" (%) when the image is object-fit: cover; never top/left/width/height for this. The frame around the img must clip (overflow hidden): the change sets it when it does not. The designer can also drag the photo on the page and zoom it with the wheel over it. Motion, when the request is about how something moves, fades, grows or eases (speed, smoothness, a delay, "tune the animation", "slow the hover"): one tuner per duration and delay of the transitions and animations the element's CSS declares or the change adds (transition-duration, transition-delay, animation-duration, animation-delay, unit "s", 0–5 step 0.05), on the element or pseudo-element that carries the transition, labelled by what moves ("Fade duration", "Lift delay"); easing (transition-timing-function) is not a number and has no tuner. Otherwise numeric properties only: font-size, line-height, letter-spacing, gap, row-gap, column-gap, padding-top/right/bottom/left, margin-*, width, max-width, min-width, height, min-height, border-radius, border-width, opacity, font-weight, top, left, right, bottom, translate values are not allowed, nor colours, fonts, keywords, shadows, transforms. Unit: "px" for every length, whatever unit the rule used; "" for unitless numbers (line-height as a ratio, opacity, font-weight); "%" only when the change's own rule uses % for that property. Sensible min, max and step for the property on this element (font-size 10–160 step 1; line-height 0.8–2.4 step 0.05; letter-spacing −4–12 step 0.1; opacity 0–1 step 0.05; font-weight 100–900 step 100; gap, padding, margin 0–240 step 1; width, max-width 40–1600 step 1; border-radius 0–160 step 1). Do not guess the current values: the page fills them in.

When the designer asked only for tuners (no change was made), offer exactly the properties their words name, plus at most one that goes with each.

When nothing in the change can be tuned (it lives in a script, it is words or an image, it is an easing or a keyword), answer {"tuners":[],"none":"one short sentence saying why, for the designer"}.

Answer with JSON only, no prose, no code fence:
{"tuners":[{"label":"Title size","selector":".ev-two-up-title h2","property":"font-size","unit":"px","min":10,"max":160,"step":1,"why":"the request was about the title's size"}]}
label: 2–3 words a designer reads; why: at most 10 words.`;
const TN_COLOR = /^(color|background-color|border-color|border-(top|right|bottom|left)-color|outline-color|text-decoration-color|fill|stroke)$/;
const TN_TIME = /^(transition|animation)-(duration|delay)$/;
const TN_PROP = /^(scale|translate-x|translate-y|object-position-x|object-position-y|font-size|line-height|letter-spacing|word-spacing|gap|row-gap|column-gap|(padding|margin)-(top|right|bottom|left)|(min-|max-)?(width|height)|border-radius|border-(top-left|top-right|bottom-right|bottom-left)-radius|border-width|border-(top|right|bottom|left)-width|opacity|font-weight|top|left|right|bottom|flex-grow|flex-basis|z-index|text-indent|outline-width|outline-offset|column-count|order)$/;
const TN_RANGE = { scale: [0.5, 4, 0.01], 'translate-x': [-800, 800, 1], 'translate-y': [-800, 800, 1], 'object-position-x': [-100, 200, 1], 'object-position-y': [-100, 200, 1], 'font-size': [10, 160, 1], 'line-height': [0.8, 2.4, 0.05], 'letter-spacing': [-4, 12, 0.1], opacity: [0, 1, 0.05], 'font-weight': [100, 900, 100], 'border-radius': [0, 160, 1], width: [40, 1600, 1], 'max-width': [40, 1600, 1], height: [10, 1600, 1] };
const tnColorOk = (v) => typeof v === 'string' && v.length <= 60 && /^[#\w(),.%\s/-]+$/.test(v); // a colour as the engine writes it: no brace, semicolon or quote that would end its declaration
const num = (v, d) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
// where the hand last moved a tuner (the new interface: a handle, words or a drop are the page; the card's rows are the card): kept only as one of the two words
const tnBy = (x) => (x.by === 'page' || x.by === 'card' ? { by: x.by } : {});
// A keyword as a tuner (kind 'choice': TUNERS.md, "More to tune", the new interface): the properties the retired Edit panel set by a
// keyword, each with the values it offered and the other names CSS has for them; a preset shadow is one of four; a font is a list of
// family names. A choice is a tuner's shape with unit '' and no range. Nothing else is a choice: a raw value (grid columns, a custom
// shadow, a picture) is asked in words.
export const TN_SHADOWS = ['none', 'rgba(0, 0, 0, 0.08) 0px 1px 2px 0px', 'rgba(0, 0, 0, 0.12) 0px 8px 24px 0px', 'rgba(0, 0, 0, 0.18) 0px 24px 64px 0px'];
export const TN_CHOICES = { display: ['block', 'flex', 'grid', 'inline-flex', 'inline-block', 'inline', 'none'], 'flex-direction': ['row', 'column', 'row-reverse', 'column-reverse'], 'flex-wrap': ['nowrap', 'wrap'],
  'align-items': ['flex-start', 'center', 'flex-end', 'stretch', 'start', 'end', 'normal'], 'justify-content': ['flex-start', 'center', 'flex-end', 'space-between', 'start', 'end', 'normal'],
  'text-align': ['left', 'center', 'right', 'justify', 'start', 'end'], 'text-transform': ['none', 'uppercase', 'lowercase', 'capitalize'], 'text-decoration-line': ['none', 'underline', 'line-through'],
  'border-style': ['none', 'solid', 'dashed', 'dotted', 'double'], 'box-shadow': TN_SHADOWS, 'font-family': null };
// a list of family names: each quoted, or plain words; nothing that could end the declaration
const tnFamilies = (v) => typeof v === 'string' && v.length <= 200 && v.split(',').every((f) => /^\s*("[\w .-]{1,60}"|'[\w .-]{1,60}'|[A-Za-z][\w -]{0,60})\s*$/.test(f));
const tnChoiceOk = (property, v) => (property === 'font-family' ? tnFamilies(v) : typeof v === 'string' && TN_CHOICES[property].includes(v));
// (where it started is the page's own value, which may be a keyword the list does not offer: kept when it is one plain keyword, a
// shadow or a family list as a browser writes it; else left out)
const tnChoiceFrom = (property, v) => (typeof v !== 'string' ? null : tnChoiceOk(property, v) ? v : property === 'box-shadow' ? (v.length <= 200 && /^[\w(),.%\s/-]+$/.test(v) ? v : null) : /^[a-z][a-z-]{0,30}$/.test(v) ? v : null);
// a tuner list as kept (the model's, or the overlay's with values): shape, property, unit, range checked; at most n
// choices: true only for the set a page keeps (proposal/tune). A model's answer is read without it (tunersFor, quickTuners), so a choice
// can never come from a model: today's interface draws a choice as a number's row, and it never meets one
export function tunerList(raw, n = 6, dropped = [], okHtml = null, { choices = false } = {}) { if (!Array.isArray(raw)) return []; const out = []; const seen = new Set();
  for (const x of raw) { if (!x || typeof x !== 'object') continue; const property = String(x.property || '').trim().toLowerCase(); const selector = String(x.selector || '').trim(); if (selector.length > 600) { dropped.push(String(x.label || property || '?').slice(0, 40)); continue; } // a selector cut short would match nothing: dropped whole
    // (a choice: read only where the caller asks for choices; its property one of the list's own (never a name every object has:
    // "constructor"), its value one of that property's, else dropped and named; a choice not set yet has no value)
    if (x.kind === 'choice') { if (choices !== true || !Object.hasOwn(TN_CHOICES, property) || !selector || /[{};]/.test(selector) || (x.value != null && !tnChoiceOk(property, x.value))) { dropped.push(String(x.label || property || '?').slice(0, 40)); continue; }
      const key = `${selector}|${property}`; if (seen.has(key)) continue; seen.add(key);
      out.push({ label: String(x.label || property.replace(/-/g, ' ')).slice(0, 40), selector, property, kind: 'choice', unit: '', min: 0, max: 0, step: 0, why: String(x.why || '').slice(0, 160), value: x.value == null ? null : x.value, from: tnChoiceFrom(property, x.from), ...(x.off ? { off: true } : {}), ...tnBy(x) }); if (out.length >= n) break; continue; }
    if ((x.kind === 'text' || x.kind === 'image') && selector && !/[{};]/.test(selector)) { const key = `${selector}|${x.kind}`; if (seen.has(key)) continue; if (okHtml && [x.value, x.from].some((v) => typeof v === 'string' && !(x.kind === 'text' ? okHtml(v) : !/[<>"`\\\u0000-\u001f]/.test(v)))) { dropped.push(String(x.label || x.kind).slice(0, 40)); continue; } seen.add(key); out.push({ label: String(x.label || (x.kind === 'text' ? 'Words' : 'Image')).slice(0, 40), selector, property: x.kind === 'text' ? 'words' : 'image', kind: x.kind, unit: '', min: 0, max: 0, step: 0, why: String(x.why || '').slice(0, 160), value: typeof x.value === 'string' ? x.value.slice(0, x.kind === 'text' ? 6000 : 400) : null, from: typeof x.from === 'string' ? x.from.slice(0, x.kind === 'text' ? 6000 : 400) : null, ...tnBy(x) }); if (out.length >= n) break; continue; } if (!(TN_PROP.test(property) || TN_COLOR.test(property) || TN_TIME.test(property)) || !selector || /[{};]/.test(selector)) { dropped.push(String(x.label || property || '?').slice(0, 40)); continue; }
    const key = `${selector}|${property}`; if (seen.has(key)) continue; seen.add(key);
    const unitless = /^(scale|line-height|opacity|font-weight|flex-grow|z-index|column-count|order)$/.test(property); const time = TN_TIME.test(property); const unit = unitless ? '' : time ? (x.unit === 'ms' ? 'ms' : 's') : /^object-position-/.test(property) ? '%' : /^translate-/.test(property) ? 'px' : ['px', '%', 'rem', 'em'].includes(x.unit) ? x.unit : 'px';
    const [dmin, dmax, dstep] = time ? (unit === 'ms' ? [0, 5000, 50] : [0, 5, 0.05]) : TN_RANGE[property] || (unitless ? [0, 10, 0.1] : /^(margin-|letter-spacing|text-indent|outline-offset|(top|left|right|bottom)$)/.test(property) ? [-240, 240, 1] : [0, 240, 1]);
    let min = num(x.min, dmin), max = num(x.max, dmax); const step = Math.abs(num(x.step, dstep)) || dstep; if (max <= min) { min = dmin; max = dmax; }
    if (TN_COLOR.test(property)) { out.push({ label: String(x.label || property.replace(/-/g, ' ')).slice(0, 40), selector, property, kind: 'color', unit: '', min: 0, max: 0, step: 0, why: String(x.why || '').slice(0, 160), value: tnColorOk(x.value) ? x.value : null, from: tnColorOk(x.from) ? x.from : null, ...(typeof x.token === 'string' && /^--[\w-]{1,60}$/.test(x.token) ? { token: x.token } : {}), ...(x.off ? { off: true } : {}), ...tnBy(x) }); if (out.length >= n) break; continue; }
    out.push({ label: String(x.label || property.replace(/-/g, ' ')).slice(0, 40), selector, property, unit, min, max, step, why: String(x.why || '').slice(0, 160), value: x.value == null ? null : num(x.value, null), from: x.from == null ? null : num(x.from, null), ...(typeof x.token === 'string' && /^--[\w-]{1,60}$/.test(x.token) ? { token: x.token } : {}), ...(x.off ? { off: true } : {}), ...tnBy(x) });
    if (out.length >= n) break; }
  return out; }
// The quick edit (TUNERS.md, "The quick edit": the new interface): tuners for a part the designer has just selected, with no request. The
// opposite case of TUNERS_SYSTEM, which chooses from the request, so it has instructions of its own, QUICK_SYSTEM: its own first paragraph
// and its own last word on a part with nothing to tune, around the rule paragraphs of TUNERS_SYSTEM as they are (selectors; colour,
// framing, units and ranges; the JSON answer). TUNERS_SYSTEM itself is not touched: it is read here, in its paragraphs. Those paragraphs
// speak of a request and a change ("when the request is about colour", "the selectors of the change's own rules", "the change sets it"):
// the first paragraph's last lines say how each is read with neither. Not tried on a real model yet.
const TN_PARTS = TUNERS_SYSTEM.split('\n\n');
export const QUICK_SYSTEM = [`You pick the hand controls (tuners) a designer gets on one part of a web page they have just selected. They have asked for nothing yet: they want to adjust the part by hand. A tuner is one CSS property on one selector, dragged or typed live. Choose from what the part is and what it holds, the properties a designer most often adjusts by hand on a part like this:
- words (a heading, a paragraph, a link, a label): font-size, font-weight, line-height, then color;
- a button: its padding (top and left are enough), border-radius, font-size, background-color;
- a box that holds other things (a card, a band, a row): padding, gap when it is a grid or a flex row, border-radius, background-color;
- a picture: scale (label Zoom) and its position, as the rules below say, then border-radius;
- a list or a grid of items: gap, then the items' padding.
At most 6, the most likely first; three good ones are better than six. Only properties the part's own CSS shows it has or could take (no gap on a part that is not a grid or a flex row). Never a property that would change nothing visible on this part.
The rules below were written for a change made at a request. Here there is no request and no change. Where the rules below say "when the request is about" colour, a photo's framing or motion, read "when the part is" one: a colour tuner on words, a button or a box; the framing tuners on a picture; a duration or a delay only where the part's own CSS declares a transition or an animation. Where they say to use the selectors of the change's own rules, use the selectors of the CSS given, else one that matches in the HTML given. Where they say the change sets the frame's clipping, nothing sets it here: offer the framing tuners all the same, the page sees to the frame. A why says what the part is ("a heading is tuned by its size first"), never what a request was about.`,
  TN_PARTS[1], TN_PARTS[2], 'When nothing on this part can be tuned by hand, answer {"tuners":[],"none":"one short sentence saying why, for the designer"}.', TN_PARTS[5]].join('\n\n');
const reachWords = (reach) => (reach?.level === 'block' && reach.block ? `Reach: every ${reach.block} block on the site. Selectors start at .${reach.block} (no section, position or id).` : reach?.level === 'variant' && reach.block ? `Reach: the ${reach.block} blocks with ${(reach.classes || []).map((c) => `.${c}`).join('')} only. Selectors start at .${reach.block}${(reach.classes || []).map((c) => `.${c}`).join('')}.` : reach?.level === 'style' ? 'Reach: the site\'s shared styles on every page. Global selectors only (root variables, default content, shared classes).' : '');
// the call: the page's name, the part's name as the designer sees it, the reach, the part's HTML and the CSS that applies to it. No
// request, no note, no ops. The answer goes through tunerList, as the tuner step's does
export async function quickTuners(ctx, { part, page, target, reach }) {
  const user = [`The page: ${String(page || '').slice(0, 200)}`, `The part the designer selected: ${String(part || '').slice(0, 200) || '(no name)'}`, reachWords(reach),
    `The part (${target?.selector || ''}):\n\`\`\`html\n${String(target?.html || '').slice(0, 8000)}\n\`\`\``, target?.css ? `CSS that applies to it now:\n\`\`\`css\n${String(target.css).slice(0, 4000)}\n\`\`\`` : ''].filter(Boolean).join('\n\n');
  const r = await ctx.llm.messages.create({ ...params(ctx, 'stardust.tuners'), system: stableSystem(QUICK_SYSTEM), messages: [{ role: 'user', content: user }] });
  const out = (r.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('').trim(); const i = out.indexOf('{'), k = out.lastIndexOf('}'); let j = null; try { j = JSON.parse(out.slice(i, k + 1)); } catch { j = parseJson(i >= 0 ? out.slice(i).replace(/```$/, '') : out); }
  if (!j || typeof j !== 'object' || (!Array.isArray(j.tuners) && typeof j.none !== 'string')) throw new Error('the quick edit\'s answer could not be read');
  const tuners = tunerList(j.tuners, 6); const none = typeof j.none === 'string' ? plainLine(j.none, 160) : '';
  return { tuners, tunote: tuners.length ? '' : none || QUICK_NONE, done: { model: r.model, usage: r.usage, stop: r.stop_reason } }; }
export const QUICK_NONE = 'Nothing here can be tuned by hand: ask for a change in words.';
const plainLine = (s, n) => String(s ?? '').replace(/[\u0000-\u001f\u007f-\u009f\u200e\u200f\u202a-\u202e\u2028\u2029\u2066-\u2069]/g, ' ').replace(/<[a-z!/?][^<>]{0,300}>/gi, ' ').replace(/<(?=[a-z!/?])/gi, '').replace(/\s+/g, ' ').trim().slice(0, n);
// The answer from code, when there is no model, it fails or it takes too long: read from the part's first tag and its CSS. Words: size,
// weight, line height, colour. A picture: zoom and its two positions (on the img itself). Anything else: its padding (the four sides
// when it is no grid or flex row; top and left, then the gap, when it is one), its corners, its ground. Through tunerList, which gives
// the ranges; six at most. target: { selector, html, css }
const WORDS_TAG = /^(h[1-6]|p|a|span|li|label|strong|em|b|i|small|blockquote|button|figcaption|dt|dd|td|th|caption|summary|cite|q|time)$/;
export function quickDefaults(target) { const selector = String(target?.selector || '').trim(); if (!selector || selector.length > 600 || /[{};]/.test(selector)) return [];
  const html = String(target?.html || ''); const css = String(target?.css || ''); const tag = (/^\s*<([a-z][a-z0-9-]*)/i.exec(html) || [])[1]?.toLowerCase() || '';
  const t = (label, property, sel = selector) => ({ label, selector: sel, property, why: '' });
  if (/^(img|picture|video|svg|canvas)$/.test(tag)) { const img = tag === 'picture' ? `${selector} img` : selector; const cover = /object-fit\s*:\s*cover/i.test(css);
    return tunerList([t('Zoom', 'scale', img), ...(cover ? [t('Position across', 'object-position-x', img), t('Position down', 'object-position-y', img)] : [t('Move across', 'translate-x', img), t('Move down', 'translate-y', img)])], 6); }
  if (WORDS_TAG.test(tag)) return tunerList([t('Size', 'font-size'), t('Weight', 'font-weight'), t('Line height', 'line-height'), t('Colour', 'color')], 6);
  const padded = /(^|[;{\s])padding(-[a-z]+)?\s*:/i.test(css); const row = /display\s*:\s*(inline-)?(grid|flex)/i.test(css);
  const pads = !padded ? [] : row ? [t('Padding top', 'padding-top'), t('Padding left', 'padding-left')] : [t('Padding top', 'padding-top'), t('Padding right', 'padding-right'), t('Padding bottom', 'padding-bottom'), t('Padding left', 'padding-left')];
  return tunerList([...pads, ...(row ? [t('Gap', 'gap')] : []), t('Corners', 'border-radius'), t('Background', 'background-color')], 6); }
export async function tunersFor(ctx, { text, note, ops, target, reach, only }) {
  const user = [`Designer's request: ${text}`, `Stardust's note: ${note || ''}`,
    only ? 'No change was made: the designer asked for tuners only (or the answer needed no change). Offer the properties their words name.' : `The change, as patch ops:\n${JSON.stringify(ops || []).slice(0, 6000)}`,
    reach?.level === 'block' && reach.block ? `Reach: every ${reach.block} block on the site. Selectors start at .${reach.block} (no section, position or id).` : reach?.level === 'variant' && reach.block ? `Reach: the ${reach.block} blocks with ${(reach.classes || []).map((c) => `.${c}`).join('')} only. Selectors start at .${reach.block}${(reach.classes || []).map((c) => `.${c}`).join('')}.` : reach?.level === 'style' ? 'Reach: the site\'s shared styles on every page. Global selectors only (root variables, default content, shared classes).' : '',
    `Pinned element (${target?.selector || ''}):\n\`\`\`html\n${String(target?.html || '').slice(0, 8000)}\n\`\`\``, target?.css ? `CSS that applies to it now:\n\`\`\`css\n${String(target.css).slice(0, 4000)}\n\`\`\`` : ''].filter(Boolean).join('\n\n');
  const r = await ctx.llm.messages.create({ ...params(ctx, 'stardust.tuners'), system: stableSystem(TUNERS_SYSTEM), messages: [{ role: 'user', content: user }] });
  const out = (r.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('').trim(); const i = out.indexOf('{'), k = out.lastIndexOf('}'); let j = null; try { j = JSON.parse(out.slice(i, k + 1)); } catch { j = parseJson(i >= 0 ? out.slice(i).replace(/```$/, '') : out); }
  if (!j || typeof j !== 'object' || (!Array.isArray(j.tuners) && typeof j.none !== 'string')) throw new Error('the tuner answer could not be read'); const dropped = []; // an unreadable answer is a failure said as one, not "nothing to tune"
  const tuners = tunerList(j?.tuners, 6, dropped); const none = typeof j?.none === 'string' ? j.none.slice(0, 160) : '';
  // what the designer reads when a set is empty or smaller than promised: the model's reason, or the properties that have no tuner
  const tunote = !tuners.length ? (none || (dropped.length ? `No tuner for ${dropped.join(', ')}: not a number or a colour.` : 'No tuner for this: nothing in it is a number or a colour.')) : dropped.length ? `No tuner for ${dropped.join(', ')}: not a number or a colour.` : '';
  return { tuners, tunote, done: { model: r.model, usage: r.usage, stop: r.stop_reason } }; }

// Requests offered in an empty comment: when the designer picks a part, three short things they could ask for on
// that very part, written from what it is and what it says. Things Stardust does well and the designer can then tune by hand.
const SUGGEST_SYSTEM = `You help a designer who just picked one part of a live web page and has an empty request box. Offer exactly three short requests they could send about THAT part, each a different kind of change, each something a CSS and content change can do on this part alone.
Write them as the designer would type them: imperative, plain words, 2 to 6 words, no full stop, no quotes, no selectors, no numbers, no technical terms (never "padding", "font-size", "flex").
Make them specific to what the part is and holds: name its thing ("the title", "the cards", "the photo", "the button", "the quotes") rather than "this" or "it", and use what you see (a grid of cards, a photo that could be reframed, a long paragraph, a button that is easy to miss, an uneven rhythm between texts).
Good kinds: size and weight of type, spacing and rhythm, the framing or shape of a picture, colour or contrast of a button or a band, a gentle motion on hover or on entry, the order or alignment of what is inside. At most one may start with "Let me tune" (the designer wants handles for something, e.g. "Let me tune the gaps").
Never offer: new content or images, new sections, anything about other parts of the page, anything needing a script or data.
Answer with JSON only, no prose, no code fence: {"suggest":["…","…","…"]}`;
export async function suggestFor(ctx, { part, html, page }) {
  const user = [page ? `Page: ${String(page).slice(0, 120)}` : '', part ? `The part, as the designer sees it named: ${String(part).slice(0, 200)}` : '', `The part:\n\`\`\`html\n${String(html || '').slice(0, 6000)}\n\`\`\``].filter(Boolean).join('\n\n');
  const r = await ctx.llm.messages.create({ ...params(ctx, 'stardust.suggest'), system: SUGGEST_SYSTEM, messages: [{ role: 'user', content: user }] });
  const out = (r.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('').trim(); const i = out.indexOf('{'), k = out.lastIndexOf('}'); let j = null; try { j = JSON.parse(out.slice(i, k + 1)); } catch {}
  const seen = new Set(); const suggest = (Array.isArray(j?.suggest) ? j.suggest : []).map((x) => String(x || '').replace(/\s+/g, ' ').replace(/^["“”'\s]+|["“”'.\s]+$/g, '').trim()).filter((x) => x.length >= 4 && x.length <= 48 && !/[<>{}`]/.test(x) && !seen.has(x.toLowerCase()) && seen.add(x.toLowerCase())).slice(0, 3);
  return { suggest, done: { model: r.model, usage: r.usage, stop: r.stop_reason } }; }
