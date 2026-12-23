# Tuners: the right properties to tune by hand, after a request or on their own

The designer asks for a change in words; Stardust makes it; the thread then offers the handful of properties that matter for that change,
each tunable by hand (drag, typed number, ↑ ↓), applied live, refining the same change. The overlay side is the `tuners` section of
`packages/overlay/src/overlay.js`; the server side is `tunerStep` in `handlers.mjs` and `tunersFor` / `tunerList` in `llm.mjs`.

## Principles
1. **A request first, or the quick edit.** Tuners come after a request in the thread, for a change ("make the title bigger") or for tuners
   only ("let me tune the spacing"). In the new interface (behind the switch, `NEXT.md`) a designer can also press the quick edit on a
   selected part: Stardust then picks the tuners from what the part is and holds, with no request (see "The quick edit"). Today's
   interface still offers none from a bare selection.
2. **The model picks the tuners.** After Stardust's answer a second call (the `stardust.tuners` task, low effort, no thinking) decides which
   properties make the most sense to tune *that* change on *that* part: not merely what changed, possibly fewer, possibly related ones
   (line-height with font-size, gap with padding). Each tuner carries its own selector, which may differ from the pinned element (a card
   pinned, "make the title bigger" → font-size on the title inside it). Relevance comes from the request, not from element-kind rules.
3. **In place.** Tuning rewrites Stardust's proposal: the same ops (Stardust's kept as `base`). In the new interface the card says it as
   value lines ("font-size 56 → 84px") and the card's Undo takes the change off; in the interface of today the entry is marked "Tuned by
   you" and keeps its Show switch. One change in the thread.
4. **Inline.** Tuners render inside the card, under the answer, not in a panel of their own. Compare is the before and after (the Show
   switch, in the interface of today).
5. **More tuners on request.** "Let me also tune the spacing" adds tuners at their current values and changes nothing. They join the
   thread's latest set, which moves to the new answer (where the designer looks) and keeps editing the earlier proposal (`tunes`). A request
   for a change starts a new proposal with its own tuners.
6. **Handles on the page too.** While a thread with tuners is open its part keeps handles (mid-side and corner squares for width and height,
   the padding zones inside the edges). A drag adds the matching tuner to the latest set, at the thread's selector, and applies it live.
7. **Undo:** one gesture, one step. In today's interface ⌘Z / ⇧⌘Z work while the thread is open. In the new interface every gesture is a
   step on the page's one line of time, with Stardust's changes and the versions opened: ⌘Z takes back the last step wherever it was and
   says what and where; a card's Undo takes back that part's last step (see "One line of undo").

## The flow
1. The designer selects a part and asks. Stardust answers as usual. The reply prompt knows a tuners-only request ("let me tune…"): no
   change, a note naming the properties.
2. The **tuner step** runs after the answer, as a late `tuners` event of the same stream: its input is the request, the proposal's ops, the
   pinned element's HTML and CSS, the reach; its output is JSON tuners `[{ label, selector, property, unit, min, max, step, why }]`, at most
   6, most relevant first (numeric properties and colours only, px for lengths, unitless for ratios, ranges checked). The server cannot
   measure: `value` is null.
3. The overlay fills the values (`tnFill`): the proposal's own declaration for that selector and property as the page stands now (`@media`
   rules count only when they match), else the computed style (line-height as a ratio; % cannot be measured, px then). A tuner whose
   selector matches nothing, or names an element and property another tuner already has, is dropped. The start value is kept (`from`).
4. The entry renders the tuners: label (a grip: drag to scrub, ⇧ ×10), number, unit, ◇ token (the site's custom properties; the value
   becomes `var(--x)`). Typing, ↑ ↓ (⇧ ×10) and drags apply live through the proposal's ops: the style op is rewritten from `base`, every
   tuner that left its start value written into every rule for its selector that sets the property (the breakpoints follow the hand) or into
   the top-level rule, as specific as the site's own. The card says "font-size 56 → 84px" as a value line; the interface of today says
   "Tuned by you: font-size 56 → 84px". A rule that sets a shorthand
   (`padding: 40px 24px`) gets the tuner's longhand too, after the shorthand, so a breakpoint's shorthand cannot undo it. A typed value widens
   the tuner's range instead of being capped (drags and ↑ ↓ stay within it). A gesture survives the card being rebuilt.
5. Debounced (700 ms) and at the end of each gesture, `POST /api/proposal/tune` keeps the proposal's ops and base, the tuners with values,
   and the entry's lines; a block or site reach updates the site's list. A tuners-only set gets its proposal (`pt…`, kind `tuned`) the first
   time a tuner moves. Show, versions and the site's changes take it unchanged: the proposal keeps its shape.

## Measured, not trusted
A tuned value must be the value the page has. After every apply, each tuner that left its start value is measured on its element (computed
px, a line-height ratio, a colour through the engine, a duration in seconds). One the page does not show gets a rule of its own at the end of
the style op, padded above every rule that matches the element (the site's sheets and the live patches' own), then with `!important`; one
that still does not take is marked **off** (red dotted label, "(not taking on this page)" in the line) and left out of the CSS.

**Transitions.** A transition on the property would make the first reading the old value. Transitions and animations are off on the element
while a tuner is measured (the pseudo-element included), so the reading is the value the page will have; a time tuner (transition-duration
itself) is measured with transitions on.

**Start values are shown from the first frame**, so a first touch never commits an empty value.

## Kinds of tuner
- **Number** (lengths in px, rem, em; ratios; opacity; font-weight): a slider, a number field with ↑ ↓ (⇧ ×10); the label drags too.
- **Colour** (`color`, `background-color`, `border-color`…): a swatch (the native picker), a field for any colour the engine accepts, ◇ for
  the site's colour tokens. Values are compared through the engine.
- **Time** (`transition-duration`, `animation-duration`, delays): seconds, 0–5 step 0.05. Easing is not a number: no tuner.
- **Choice** (the new interface): a keyword from a closed list (`display`, the flex alignments, `text-align`, `text-transform`,
  `text-decoration-line`, `border-style`, a preset `box-shadow`, `font-family`): a list in its row. Made only from "More to tune".
- **A state in the selector** (`.card:hover`, `:focus-visible`), when the request is about it: the element is read without the state (the
  start value comes from the rules that name that state on the element), the rule keeps it, a new rule is padded above the rules that name
  that state. A state cannot be measured unhovered: written, not checked.
- **A pseudo-element** (`.tile::after`, an overlay a change drew): the host is found, the pseudo is read and measured with
  `getComputedStyle(el, '::after')`, the rule keeps it.
- **Framing a photo** ("zoom in and out and move it to find the best spot"): `scale` (Zoom) and the pan as a pair, `translate-x` /
  `translate-y` in px or `object-position-x` / `object-position-y` in % for a cover-fit image, on the img itself, written as one declaration
  (`translate: 9px -18px`, `object-position: 39% 54%`). The frame must clip: Stardust sets `overflow: hidden` when it does not. On the page
  the selection frames the photo with a move surface: a drag pans it, ⌥ + the wheel zooms (never below ×1; the plain wheel scrolls the
  page); each is one gesture, one ⌘Z.
- **Tokens** (◇): the picker lists the tokens the property is about first (spacing names for padding, margin and gap; radius names for
  corners; type names for font-size…), the rest under "Other lengths", or says the site has none for this. A bound token lights the ◇ and
  is named in its title and in the line.
- **A set that moves** to a later answer keeps the values its tuners have; only new tuners are read from the page.
- **Words and a picture:** made on the page (a double click on a text; an image file dropped on a picture), never by the model. Kinds
  `text` and `image`; a content op and attribute ops after the style.
- **Weight on the page** (the new interface): a "B" chip after "Aa"; a drag sideways steps the weight by 100 for every 14 px.

## When no tuner can be made
The reply prompt says what a tuner can be (a number or a colour on a CSS property; never easing, words, images, order or a script's
behaviour) and tells the designer when nothing can be tuned. The tuner step then returns a reason, or the properties it had to drop, kept as
the entry's `tunote` and rendered where the tuners would be ("No tuner for easing: not a number or a colour"). An empty set is never silent.
The quick edit is never silent either: with nothing to tune on a part the card says why, in the model's sentence or "Nothing here can
be tuned by hand: ask for a change in words."

## The reach switched on a card with a change
Switching the reach (see `PROMPT-SCOPE-LEVELS.md`) on a card that already has a change makes the change again at the new reach: the thread
gets the designer's words ("Same change, for all cards blocks: ‹Stardust's note›"), and Stardust answers with the change at that reach, its
own tuners following. The earlier changes stay on the page until the new one lands and go off in the same frame; when the answer brings no
change they stay. The old tuner sets are retired. On a card without a change the switch only holds for the next request.

## Saving and the server's checks
One pending save per entry, sent in order per thread, flushed before a request and when the page is left. `proposal/tune` and `edit/keep`
take the passcode like `reply` and keep only ops the server already holds for that change or ones that pass allow-lists (`cleanOps`,
`cleanHtml`, `cleanCss` in `handlers.mjs`): a style with plain layout at-rules, words as inline tags with known attributes, an image's
`src`/`srcset` as web addresses. The tuner step has 12 s and writes "The tuners could not be worked out this time" when it fails.

## The quick edit (the new interface)
The ask at a part has a quick edit button while the part has no tuners (at the part, and in its card). Pressed, the overlay posts
`POST /api/tune/offer` with the part's name, HTML and CSS and the reach. One model call (the `stardust.tuners` task, its own prompt,
`QUICK_SYSTEM` in `llm.mjs`) picks at most six properties a designer most often adjusts by hand on a part of that kind; the list goes
through `tunerList`. With no model, a failure or more than 8 s, the list comes from code (words: size, weight, line height, colour; a
picture: zoom and position; a box: padding, gap, radius, background). Nothing is stored: the set lives on a draft comment in the browser.
The first gesture saves the comment, adds an entry of Stardust's with `kind: 'hand'`, and keeps the set through `proposal/tune`, as words
typed in place do. A part left with nothing moved leaves no comment.

The overlay holds what it is offered to the part: a tuner whose selector matches nothing, or matches anything outside the part, is left
out (the part's markup is what the model read, and a page can talk it into another selector). The framing of a picture (its zoom, its
place by `translate`) is offered only where the frame around the picture clips: a request's change sets the clip when the frame has none,
and the quick edit has no change to set it in. A tuner's label and its reason are drawn as text.

## More to tune (the new interface)
Under the card's tuners a folded line, "More to tune", holds what the retired Edit panel offered, in its eight groups: Layout, Size,
Typography, Fill, Stroke, Corner radius, Effects, Visibility. A row becomes a tuner of the card's set the first time it is touched, at the
card's reach, and is kept like any other. Numbers and colours are tuners as before. A keyword (display, alignment, case, a border's
style, a preset shadow, a font of the page, hidden or shown) is a tuner of kind `choice`: its property and its values come from closed
lists in `tunerList`, read only in `proposal/tune` (a model's answer never holds one). A choice is measured on the page by its computed
keyword; a shadow and a font are written and not measured. Raw values (grid columns, a background image, a custom shadow) have no row:
they are asked in words. An entry keeps 24 tuners at most: a full set takes no more, and the card says so.

The overlay offers only what the server keeps: a keyword of the list, and for a font the families the page has loaded whose names are
written in the basic alphabet (the row says which ones it left out). The value a part started from may be none of the list (a list
item's `display`): the row offers it too, said as it is, and choosing it, or taking the choice back, takes the tuner off the set, since
the server would not keep it; when it was the set's only tuner the set is retired and its change kept as the page then has it. A choice kept while the new interface was on is still built as a
keyword by today's interface, which draws no row for it.

## By hand (the new interface)
Behind the switch (`NEXT.md`), a tuner moved by hand, words typed in place and a picture dropped on a picture are the same thing: a tuner
that left its start value. The part's card holds the tuners as rows under its answer (a label that drags, a thin track, the value, which is
a field when clicked, with its start value in grey before it once moved) and shows one value line for each property, from its first value
to its last, however many requests and gestures moved it ("Size 40px → 61px"). One grey sentence says what was by hand ("Size: moved by
hand, on the page", "By hand.", "The words: typed on the page, by hand.", "Dropped on the page, by hand. Its size and its words are as
they were."); a dropped picture is said as "Picture replaced" with the two pictures, small; the folded card counts the hand ("2 requests,
1 change by hand"). The comment made for words or a picture on a part with no card holds an entry of kind `hand`, whose own words
("Edited on the page.") are not drawn. Each tuner keeps where the hand last moved it (`by`: `page` for a handle, words or a drop; `card`
for the card's rows). `proposal/tune`, sent with `learn: true`, keeps the taste signals of the tuners that moved, as `edit/keep` does for
an edit; a value put back takes its signal back. Today's interface sends no `learn` and has no handle for the weight. An entry keeps 24
tuners at most.

## One line of undo (the new interface)
The overlay keeps one list of steps for the page, in time order. A gesture's step is pushed where every gesture ends (`tnScrubOff`) and is
taken back by the thread's own stack (`tnUndo`). A change of Stardust's, or one an add-on brings, becomes a step when it appears on the page
and is taken back by switching it off; where it took the place of earlier changes, those come back on. Opening a version is a step; saving
one is a mark. When a change takes the place of an earlier one, the gestures made on the earlier one stop being steps: taking the new change
back brings the earlier one back as tuned. After a reload the line holds one step for each change that is on. The server keeps no history:
`proposal/tune` overwrites, as before.

## Not yet
Breakpoint-specific tuning (a tuned value goes to every breakpoint Stardust set), easing curves, keywords in today's interface, a tuner on a different element
than the model chose (pick another part and ask), touch devices (no handles).
