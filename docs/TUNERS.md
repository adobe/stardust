# Tuners: the right properties to tune by hand, after a request or on their own

The designer asks for a change in words; Stardust makes it; the thread then offers the handful of properties that matter for that change,
each tunable by hand (drag, typed number, ↑ ↓), applied live, refining the same change. The overlay side is the `tuners` section of
`packages/overlay/src/overlay.js`; the server side is `tunerStep` in `handlers.mjs` and `tunersFor` / `tunerList` in `llm.mjs`.

## Principles
1. **A request first, or the quick edit.** Tuners come after a request in the thread, for a change ("make the title bigger") or for tuners
   only ("let me tune the spacing"). In the new interface (behind the switch, `NEXT.md`) a designer can also press the quick edit on a
   selected part: Stardust then picks the tuners from what the part is and holds, with no request (see "The quick edit"). Today's interface
   still offers none from a bare selection.
2. **The model picks the tuners.** After Stardust's answer a second call (the `stardust.tuners` task, low effort, no thinking) decides which
   properties make the most sense to tune *that* change on *that* part: not merely what changed, possibly fewer, possibly related ones
   (line-height with font-size, gap with padding). Each tuner carries its own selector, which may differ from the pinned element (a card
   pinned, "make the title bigger" → font-size on the title inside it). Relevance comes from the request, not from element-kind rules.
3. **In place.** Tuning rewrites Stardust's proposal: the same ops (Stardust's kept as `base`). In the new interface the card says it
   as a value line ("Size 32 → 36 px") and the card's Undo takes the change off; in the interface of today the entry is marked "Tuned by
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
   the top-level rule, as specific as the site's own. The card says "Size 56 → 84 px" as a value line; the interface of
   today says "Tuned by you: font-size 56 → 84px". A rule that sets a shorthand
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
- **Words and a picture**: made on the page (a double click on a text; an image file dropped on a picture), never by the model. Kinds `text`
  and `image`; a content op and attribute ops after the style.
- **Weight on the page** (the new interface): a "B" chip after "Aa"; a drag sideways steps the weight by 100, one step every 14 px.
- **Tokens** (◇): the picker lists the tokens the property is about first (spacing names for padding, margin and gap; radius names for
  corners; type names for font-size…), the rest under "Other lengths", or says the site has none for this. A bound token lights the ◇ and
  is named in its title and in the line.
- **A set that moves** to a later answer keeps the values its tuners have; only new tuners are read from the page.

## When no tuner can be made
The reply prompt says what a tuner can be (a number or a colour on a CSS property; never easing, words, images, order or a script's
behaviour) and tells the designer when nothing can be tuned. The tuner step then returns a reason, or the properties it had to drop, kept as
the entry's `tunote` and rendered where the tuners would be ("No tuner for easing: not a number or a colour"). An empty set is never silent.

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

The ask at a part has a quick edit button while the part has no tuners. Pressed, the overlay posts `POST /api/tune/offer` with the part's
selector, name, HTML and CSS and the reach. One model call (the `stardust.tuners` task, its own prompt, `QUICK_SYSTEM` in `llm.mjs`) picks at
most six properties a designer most often adjusts by hand on a part of that kind; the list goes through `tunerList`, and each selector is
held to the part (`partSelector` in `scope.mjs`), or to the block at a wider reach: one that names nothing in the part is dropped. With no
model, a failure or more than 8 s, the list comes from code (words: size, weight, line height, colour; a picture: zoom and position; a
button: padding, radius, size, background; a box: padding, gap, radius, background, the first six that apply). The answer says which
(`from: 'model' | 'code'`). Nothing is stored: the set lives on a draft comment in the browser (an entry with `local` and `quick`), at the
page's own values. The first gesture saves the comment, adds an entry of Stardust's with `kind: 'hand'`, and keeps the set through
`proposal/tune`, as words typed in place do; when that first keep is refused the card says so, the tuners go back and ⇧⌘Z tries again. A part
left with nothing moved leaves no comment, and a request sent meanwhile takes the untouched set's place. It is never silent either: with
nothing to tune on a part the card says why, in the model's sentence or "Nothing here can be tuned by hand: ask for a change in words."

## By hand (the new interface)

With `sayLost: true` (the new interface) `proposal/tune` answers an error for words or a picture the server does not keep, and a start it does
not keep goes as null. Without it, as before: such a set is dropped and the answer is ok.

A tuner moved by hand, words typed in place and a picture dropped on a picture are the same thing: a tuner that left its start value. The
part's card shows one value line for each property, from its first value to its last (joined by the part it finds and the property, whatever
each set calls it), and one sentence that says what was by hand ("Size: moved by hand, on the page", "The words: typed on the page, by
hand."). Each tuner keeps where the hand last moved it (`by`: `page` for a handle, words or a drop; `card` for the card's rows).
`proposal/tune`, sent with `learn: true`, keeps the taste signals of the tuners that moved, as `edit/keep` does for an edit; a value put back
takes its signal back.

- The rows are the sliders of every change that is on, a property once (the newest set has it). Words and a picture have no row: they are
  changed on the page.
- Words and a picture go to the open comment when the part is in its part, else to the part's own, else to a new one. They join a set whose
  change is on; where there is none, or it reaches other places, or a later change writes the same words, they get an entry of their own
  (kind `hand`, text "Edited on the page.", which the card never shows).
- That entry is this browser's first (`local`): the page has the words at once, the comment and the entry are made after (`nxHandKeep`). What
  is refused stays on the page, says "Not kept", and goes with the next gesture or request. A page left before the server had it puts it back
  at the next load and keeps it at the first press there; a load alone writes nothing.

## More to tune (the new interface)

Under the card's tuners a folded line, "More to tune", holds eight groups: Layout, Size, Typography, Fill, Stroke, Corner radius, Effects,
Visibility. A row becomes a tuner of the card's set the first time it is touched, at the card's reach, and is kept like any other. Numbers
and colours are tuners as before. A keyword (display, alignment, case, a border's style, a preset shadow, a font of the page, hidden or
shown) is a tuner of kind `choice`: its property and its values come from closed lists (`TN_CHOICES` in `llm.mjs`), and what the page had
(`from`) can always be put back; it is measured on the page like any tuner, by what the browser says it is. Four sides (padding, margin, a
border's width and colour, the corners) are one row while they are alike: one gesture, one line on the card. A row that does not apply is
not there (the rows of a flex or grid part, a width on words in a line). A choice is taken from the page's own set only (`proposal/tune`, a version's sliders), never from a
model's answer. Raw values (grid columns, a background image, a custom shadow) have no row: they are asked in words. An entry keeps 24
tuners at most.

## One line of undo (the new interface)

The overlay keeps one list of steps for the page, in time order. A gesture's step is pushed where every gesture ends (`tnScrubOff`) and is
taken back by the thread's own stack (`tnUndo`); it names the entry whose tuner moved, and where that set has gone the newest one that holds
the property owns it. A gesture that ends where it began is no step. A change of Stardust's, or one an add-on brings, becomes a step when it
appears on the page and is taken back by switching it off; where it took the place of earlier changes, those come back on. "On" is what the
data says, not what is drawn at that moment. Opening a version is a step, and taking it back puts back what was on the page, unsaved work
included; saving one is a mark. When a change takes the place of an earlier one, the gestures made on the earlier one stop being steps:
taking the new change back brings the earlier one back as tuned, with its tuners. Only one that was on when the
new change came comes back, and one with no step of its own gets it then. A step about a change that is off is passed over, and
runs once the change is on again. Where two changes touch one element, taking one off takes the later one off first and puts it back after
(`nxOrder`). A step that could not be kept leaves the page and the line as they were, and says so. What was deleted, or reset, is brought
back by no step. After a reload the line holds one step for
each change that is on. The server keeps no history: `proposal/tune` overwrites, as before. What the hand writes goes to the server in one
queue (`nxTurn`), and a request waits for it.

## Not yet
Breakpoint-specific tuning (a tuned value goes to every breakpoint Stardust set), easing curves, a tuner on a different element
than the model chose (pick another part and ask), touch devices (no handles).
