# Edit on the page

> **Retired on 2026-12-23.** No button opens the Edit tool: the card's tools no longer make one. In the new interface (behind the switch,
> `NEXT.md`) its fields live in a part's card, folded under "More to tune"; words and pictures are changed on the page; and its undo is the
> page's one line of undo (all in `TUNERS.md`). The code described here still runs behind today's interface and leaves with it. The route
> `edit/keep` stays as a way to keep a change from the page. This document is kept as history until then.

The comment card's **Edit** tool (the sliders icon) opens a panel under the card, in the same column: the card stays at the top, the
panel takes the rest of the column's height. The same implementation runs in the extension and on a page that embeds the overlay
(`packages/overlay/src/overlay.js`, the `edit on the page` section).

## The flow
1. Open a comment on a part of the page and press Edit. The part is selected (a solid outline); the panel shows its name, its block and
   its properties, in sections: Layout, Size, Typography, Fill, Stroke, Corner radius, Effects, Visibility.
2. Pick another part by clicking it: the exact element under the pointer that has a box (an image is the image, not its card), wrappers
   without a box passed through. ↑ ↓ pick a bigger or smaller part along the chain. A click inside the selection drills to the child under
   the pointer; ⌘-click or a double-click on something that is not a text picks the exact element under the pointer wherever the pick would
   have landed.
3. Change a value. Every field takes a raw value (a number is px); ◇ offers the site's tokens, the custom properties its root rules define
   (`:root`, `html`, `body…`), of the field's kind, with their values; when a value is a token's, the token is named under the field
   (a click binds it). The four sides of padding, margin, radius and border width are one field while linked. The page follows every
   gesture as it runs: a colour wheel, a value typed letter by letter, ↑ ↓ held, and drags: a field's label or short (Aa, ↔, ↕, %)
   dragged sideways scrubs its value (⇧ ten times faster). On the page the selection has handles: a mid-side square resizes one way, a
   corner both (the width or height property; with content-box sizing less the padding and borders), and the zone inside each edge is the
   padding, dragged, its value shown while you hover or drag.
4. Double-click a text to change its words in place (Enter keeps, Esc drops). Drop an image file on a picture to replace it.
5. ⌘Z / ⇧⌘Z undo and redo within the stretch, one gesture at a time (a whole drag, a whole colour pick, a value typed): they work from the
   page and from the panel, except inside a text field, where they are the field's. Esc (or Done) closes the panel and ends the stretch.

## What a stretch is
One entry in the thread, the designer's, updated in place while the panel is open ("Editing on the page", then "Edited on the page"):
one line per part, its properties in plain words ("Part “Pricing”: padding 16px → 24px, color #000000 → #ff3366"), sides that changed
alike as one. The entry carries a proposal (`kind: 'edit'`) whose id is the patch on the page, so Show, versions and the site's changes take
it like any change of Stardust's. Its ops are the ones Stardust writes: one `style` op (a rule per selector, as specific as the site's own
rule for the property), `content` ops for words, `attr` ops for an image. A stretch that undoes itself leaves no entry.

**Reach.** The panel's switch is the card's: this element (the part's own selector, this page), all blocks of the name (a selector from the
block, offered while every changed part is in one block), every page (the kind of element, unscoped). The proposal keeps `reach`; block and
site changes also go to the site's list, as a Stardust change at that reach would (see `PROMPT-SCOPE-LEVELS.md`).

**Kept.** `POST /api/edit/keep` upserts the entry and its proposal with the designer's ids (`ed…`, `pe…`), debounced while editing and once
more when the panel closes; with no ops it removes the entry. The server accepts only the ops the overlay writes by hand (a style, words in
place, an image's attributes), checked and sized. A draft comment is saved first (the stretch follows its new id).

## Not yet
Breakpoints and states (an edit applies at the current viewport, written as an unconditional rule), gap handles and redlines, a layers tree.
Touch devices do not get the tool.
