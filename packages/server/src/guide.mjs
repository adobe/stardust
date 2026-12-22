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
// The guide: how Stardust works, written for the people who use it, in the product's plain voice. It is what an answer tagged "Docs"
// rests on (answer.mjs gives it to the model in sections, each with an id an answer may cite: g:<id>) and what "Show me" on such an
// answer unfolds (the route guide). A module, not a file beside the server: every host loads it the same way, and the unit test reads
// the same text. Public text: it names no customer and no site.
// Its form: a section is "## Heading {#id}" and the paragraphs under it; 80 to 200 words, 1,500 characters at most; ids are unique.
// A section says only what is built. The sections that wait for their step are not here yet, and are written with that step: by hand
// (sliders, handles, words and pictures), taking things back, the board, the site, how the page is used. Until then "Keys" says in one
// line each what B, D and Command Z do. The three verbs of a save ("Saving to the site") are the new interface's.
export const GUIDE = `## What Stardust is, and what it never touches until you save {#what}

Stardust is a design agent that works on the page you have open. You say what you want in your own words. It changes the page in front of you, and says what it did.

Every change is a draft. It shows on this page while Stardust is open. Stardust keeps it on its own server, with the page it belongs to. Nothing is written to the site: the site stays as it is, and its visitors see nothing of your work, until you save. You can take any change back.

Your changes stay with their page. Close Stardust and open it again, and they are where you left them.

Stardust reads the page, and what the site's own styles give every page, so that a change fits the design that is there. It keeps every word and every picture of yours unless you ask for a change to them.

## Asking: one place, at a part, in the panel or above the toolbar {#asking}

There is one place to ask, and it takes anything: a change, a question about the page, about the site or about Stardust itself.

It is one line, and it stands where your attention is. Above the toolbar when nothing is chosen. At a part, once you have pointed at one. At the foot of the panel, when the panel is open. The grey words in it say what your next words will be about.

Type and press Enter. While Stardust works, the send button becomes a stop button.

When a request can be read in more than one way, Stardust asks one short question and offers a few answers, the likely one first. Pick one, or say it in your own words.

A question gets an answer in a card of the same list as your changes. The card names what the answer rests on.

## Pointing at a part, and letting Stardust find it {#pointing}

Point at a part of the page and click it. The part gets an outline and a tag with its name, and the ask stands under it. What you ask there is about that part.

You do not have to point. With nothing chosen, name the part in your words: "make the links under the hero easier to read". Stardust finds the part, outlines it, and marks it "chosen from your words" while it works. The change is made there.

If it chose the wrong part, the card has "Not this part?". Press it and Stardust shows the other parts it could be, or lets you point. The change moves to the part you choose.

If several parts fit your words, Stardust asks which, and letters them on the page. If it finds none, it asks you to point at the part, or to say where it is.

## A change and its card: what was done, the values, Compare, Undo {#card}

Every request gets a card in the panel. Open the panel with Changes on the toolbar.

A card says what was done in a few words, then the values that changed, from what they were to what they are: "Weight 300 → 700". Under them, at most one grey line says what was kept or assumed. Your request and the work behind it are folded at the bottom of the card.

Compare shows the part as it was. Undo takes the change back.

A part that has a change carries a number, and its card carries the same number. The other cards fold to one line each, so the list stays short. Click a folded card to open it.

After a change Stardust checks it on the page. If the check finds something, the card says what, and offers to fix it or to leave it.

## How far a change reaches {#reach}

A change reaches as far as you say, and no further. Asked at a part, it changes that part on this page. To change the same thing everywhere, set the reach before you send: the small squares at the right of the ask. One square is this page. Several squares are every block of that kind, on every page that uses it. The card says how far that is: a number of pages where Stardust has read the whole site, a number of page types where it has not.

Stardust never widens a change by itself, and never asks you to. If you want it wider afterwards, open the card and ask for the same change at a wider reach. The first change is taken back as the new one arrives.

## Versions {#versions}

A version is a point you can return to. It holds the changes that are on the page at the moment you save it.

Open Versions on the toolbar. Save a version when the page is in a state worth keeping. Stardust names it from what changed, and you can go back to it later, whatever you try after it.

The original is always in the list. It is the page as it was before any change of yours. Choose it to see the page without your work, and choose your version to return.

Saving a version keeps your changes in Stardust. It does not change the site. That is a step of its own: see "Saving to the site".

## Saving to the site {#saving}

Nothing you do in Stardust changes the site until you save. Until then your changes are yours: they show on this page, and you can take any of them back.

Open Versions on the toolbar. A version is a point you can return to; saving one keeps your changes in Stardust.

The step that reaches other people has three names. "Save to the site" puts your work in the site's preview, where others can open it, never on the public site. "Save for the developers" gives the site's developers a change to its code to review: nothing on the site changes until they take it in. "Keep as the page" keeps a draft of the whole page as the page's next version: the page people see stays as it is until the developers publish it.

Before any of them writes, a card says who it reaches, where it goes and what is in it. You press the button. Stardust never presses it for you.

On a site Stardust cannot save to, there is no save: your changes stay in Stardust.

If the card asks you to sign in again, do that first: your changes stay where they are.

## What Stardust remembers, and how to make it forget {#memory}

Stardust remembers your work on a site, so that the next request starts from what you already decided.

It keeps what you asked for and what came of it: what was made, saved, discarded or taken back. It keeps what you said you prefer and what you ruled out. From your own edits and choices it learns what you tend to want, and asks before it treats that as yours.

Some things are agreed for a whole site, for everyone who works on it. Only a person who may change the site can add to those.

Open "What Stardust remembers" from Stardust's mark on the toolbar. Everything is listed there in plain words. You can edit or delete any preference of yours, and say "Not me" to a tendency it learned. "Delete everything of yours" removes all it holds of you. What is agreed for the site stays with the site.

An answer about a site names the same things this view shows.

## What Stardust never does by itself {#never}

Stardust never saves to the site, and never saves anything for its developers. It never sends, approves or removes anything that other people would see. Those steps are yours: Stardust can bring you to the place, and you press the button.

It never widens a change. A change reaches the part and the pages you said, and no others.

It never changes your words or your pictures unless you ask for that.

It never moves the view by itself. When you ask where something is, or when showing is better than telling, it may do one of seven things: point at a part, show another view, show the page at another width, open a card, go to another page of the site, open Versions, or take back the last step. Each happens only inside the answer to your own request, and it says each one in one line.

It does not guess between two parts that fit your words equally well. It asks.

## When something does not work {#trouble}

If a request did not go through, its card says so and keeps your words. Send it again from the card.

If the change is on the wrong part, use "Not this part?" on the card, or undo it and point at the part yourself.

If a change looks wrong on the page, undo it, or say what is off in the same card: Stardust revises its own change and takes the first one back.

If Stardust says it cannot find a part, point at it. A part inside a menu or a window that opens on a click may need the page to be used first, so that the part is on screen.

If you are asked to sign in again, sign in. Nothing is lost: your changes are kept with the page.

If Stardust is told it has reached a limit of requests for the hour, wait for the time it gives. What is on the page stays.

## Keys {#keys}

The keys work while Stardust is open and the cursor is in no field.

V switches between pointing at parts and using the page as a visitor does.

C opens and closes the panel with your changes.

B steps out to the board: the page, with what was made from it beside it. Pressed there, it steps back in.

D shows the page as it is used: what visitors saw and clicked, marked on its parts and listed in the panel. Pressed again, it puts that away.

Command K, or Control K, puts the cursor in the ask. Enter sends.

Command Z takes back the last step, whichever part it was on. With Shift, it brings the step back.

Escape closes the nearest thing first: a menu, a card that stands over the page, a part you opened. Pressed again, it closes Stardust. Your changes stay with the page.
`;

// The guide in sections: [{ id, title, text }], in the guide's order. A section's text is its paragraphs as written, one blank line
// between them, 1,500 characters at most (a longer one is cut at the end of a sentence); a section with no id, no words, or an id
// seen before is left out.
export const SECTION_MAX = 1500;
export function guideSections(text = GUIDE) {
  const out = []; const seen = new Set();
  for (const part of String(text || '').split(/^## /m).slice(1)) { const nl = part.indexOf('\n'); const head = (nl < 0 ? part : part.slice(0, nl)).trim(); const m = /^(.*?)\s*\{#([a-z][a-z0-9-]{0,39})\}$/.exec(head); if (!m || !m[1] || seen.has(m[2])) continue;
    let body = (nl < 0 ? '' : part.slice(nl + 1)).replace(/\r/g, '').split(/\n{2,}/).map((p) => p.replace(/\s+/g, ' ').trim()).filter(Boolean).join('\n\n'); if (!body) continue;
    if (body.length > SECTION_MAX) { const cut = body.slice(0, SECTION_MAX); const at = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('.\n')); body = (at > SECTION_MAX / 2 ? cut.slice(0, at + 1) : cut).trim(); }
    seen.add(m[2]); out.push({ id: m[2], title: m[1].trim(), text: body }); }
  return out;
}
// one section by its id (with or without the g: an answer cites it by), or null
export const guideSection = (id, text = GUIDE) => guideSections(text).find((s) => s.id === String(id || '').replace(/^g:/, '')) || null;
