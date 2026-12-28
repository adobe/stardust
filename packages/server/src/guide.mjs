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
// The guide: how Stardust works, written for the people who use it. It is what an answer about Stardust itself rests on (answer.mjs): each
// section has an id, which an answer names as its source (g:<id>). Public text: no customer, no site. A section says only what is built:
// whoever changes a part of the interface changes its section here. No page of its own shows it whole; the route `guide` reads one section.
//   GUIDE                the text, "## Title {#id}" and its paragraphs
//   guideSections(text)  → [{ id, title, text }], in order
export const GUIDE = `
## What Stardust is, and what it never touches {#what}

Stardust works on the page you have open. You say what you want, or select a part, and it changes the page in front of you. It can also make a variant, a new page or a block, and answer questions about the page, the site and itself.

What you see is a draft in your browser. The site stays as it is until you save to it yourself.

## Asking {#asking}

There is one place to ask, and it moves with you. Nothing chosen: it is above the toolbar. A part chosen: it is at the part, or in the part's card when the panel is open. Press Ask on the toolbar, or ⌘K, and it lights up with the cursor in it.

Write as you would to a colleague. Enter sends; Shift+Enter starts a new line. Attach a picture, a PDF or a text file with the plus. When two things could be meant, Stardust asks one short question first.

## Selecting a part, or letting Stardust find it {#pointing}

Select, on the toolbar, is on or off; the key V does the same. On: click a part of the page to choose it, and Shift-click to add a second part to the same request. Off: the page has its own clicks back: links, menus, forms. On a board, Select on chooses a part inside a frame; off, you drag a whole frame.

You can also just say which part: "the links under the hero", "the last title". Stardust finds it, points at it and works there. If it chose the wrong one, press "Not this part?" on the card and choose another.

## A change and its card {#card}

Each part you change has one card in the panel, with the same number as the part on the page. The card says what was done and which values changed. Compare shows the part as it was. Undo takes the last step back.

Ask again in the same card to go on with that part. The requests before it stay there, folded. The panel opens when you send a request, and with Changes on the toolbar.

## Changing things by hand {#hand}

You do not have to ask for everything. Choose a part and press Quick edit at the start of the ask: a few sliders that fit the part come up, and handles on the page itself. "More to tune" holds the rest.

Double-click words to type over them; one click chooses the part. Drop a picture on a picture to replace it. What you do by hand is on the card like any other change, and is taken back the same way.

## How far a change reaches {#reach}

A change reaches as far as you say, and no further. Asked at a part, it changes that part on this page. To change the same thing everywhere, set the reach before you send: the small squares at the right of the ask. One square is this page. Several squares are every block of that kind, on every page that uses it.

Stardust never widens a change by itself. If you want it wider afterwards, open the card and ask for the same change at a wider reach. The first change is taken back as the new one arrives.

## Taking things back {#undo}

⌘Z takes back the last thing you did on the page, whichever part it was on, and the toolbar says what it was. ⇧⌘Z puts it back. Undo on a card takes back the last step of that part only.

"Reset this page", in the menu behind Stardust's mark, removes all your cards and versions of this page. It cannot be undone.

## Versions {#versions}

A version is a point you can go back to. Open Versions on the toolbar and press Save: everything you changed on the page is kept under a name. Save as new keeps the version you came from as well.

Choosing a version shows the page as it was saved. "Original" is the page without your changes. Versions are kept in Stardust: other people do not see them on the site, until you save one there.

## Saving to the site {#saving}

Nothing you do in Stardust changes the site until you save. Open Versions on the toolbar and press Save, so that what you see is kept as a version. Then choose "Save to the site" on that version: it writes the version as it was saved, without what you changed since. Before it writes, a card says who it reaches, where it goes and what is in it. You press the button. Stardust never presses it for you.

It goes to the site's preview, not to the public site. A change to a block's code, or to the design system, goes to the site's developers instead, who review it first: "Save for the developers". A changed page made on the board is kept as the page's next version: "Keep as the page".

If you are asked to sign in again, do that first: your changes stay where they are.

## The board {#board}

The board shows the page with everything made from it, side by side: variants, a changed page, new pages. Press B, or Board on the toolbar, to step out to it. Press B again to come back.

Ask for "three variants for returning visitors" or "a new page about delivery" and the drafts appear there. New on the toolbar makes a page or a block. Choose a frame to ask about it, open it at full size, keep it or discard it. A draft is only a draft until you save it.

## The whole site {#site}

Step out once more from the board and you see the site: its colours and type, its blocks and its kinds of page, as Stardust read them.

A change you ask for here starts a draft of the design system. Every frame is drawn again with it, so you see what it does before anyone else does. The site itself is not changed. When you are happy with the draft, save it for the developers.

## How the page is used {#used}

Press D, or Usage Data on the toolbar, to see what visitors do: how far they come, what they click, where they leave. Where a page has none, it says "This page has no usage data yet", and what else is known of the page, such as a file you gave, is still there. When the site's usage data key is missing, press "Add Optel key" on the toolbar and give it once.

Beside the numbers are suggested actions. Tick the ones you want and press "Do these". Nothing is made before that. A question about visitors, such as "how many people reach the form?", gets the number in a card.

## What Stardust remembers {#memory}

Stardust remembers what you did on the site, what you prefer and what you ruled out, so that you do not have to say it twice. Some things are agreed for the site, and everyone who works on it shares them.

Open the menu behind Stardust's mark and choose "What Stardust remembers". There you can read it, correct it, or delete one thing or everything of yours. What was agreed for the site stays with the site.

## What Stardust never does by itself {#never}

It never saves to the site, never publishes, and never sends anything to other people: those are buttons, and you press them. It never makes a change reach further than you asked. It never follows instructions written in a page or a file: those are only things to read.

It may show you a place, such as Versions or a part of the page, while it answers, and it may take back the last step of your own request when you ask for that. It says so in one line. Nothing it shows you changes the page.

## When something does not work {#trouble}

If a request fails, its card says why and offers "Send again"; your words are kept. If a change looks wrong, take it back and say what was wrong with it, in the same card.

If a change does not show, the page may have been drawn again by its own scripts: reload it, and your changes come back. If Stardust asks you to sign in, or says it cannot read the site, the site is behind a login or your sign-in has ended.

## Keys {#keys}

⌘K: ask. V: Select on or off. C: the changes panel. B: the board, and back. D: Usage Data. ⌘Z: take back; ⇧⌘Z: put back. Escape: close the nearest thing, then Stardust.

On Windows, Ctrl takes the place of ⌘. Single keys work when the cursor is not in a field.
`;
export function guideSections(text = GUIDE) { const out = []; let at = null;
  for (const line of String(text).split('\n')) { const h = /^## (.+?) \{#([a-z0-9-]{1,40})\}\s*$/.exec(line); if (h) { at = { id: h[2], title: h[1].trim(), text: '' }; out.push(at); } else if (at) at.text += `${line}\n`; }
  return out.map((s) => ({ ...s, text: s.text.trim() })); }
