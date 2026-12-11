# The overlay on a phone

The overlay has a phone layout: at phone width it keeps the page on top, the tools in one sheet at the bottom, and a finger points the way a
mouse hovers. This page says how it works and why each choice keeps the desktop's outcome.

## Two cases, one design

| | Desktop Chrome in device mode | A real phone |
|---|---|---|
| How the overlay gets there | the extension, as on desktop | the page embeds the overlay, or the server's hosted copy (`/s/<host>/<path>`, `SL_PROXY=on`) |
| Input | the mouse acts as a finger: no hover; the keyboard still works | touch, on-screen keyboard, pinch zoom |
| What's available | everything the extension gives: screen capture, split view | no extension: no split view |

Both are designed as one: **narrow and touch**. The layout follows the width of what the designer can see, and the input follows the
pointer (`pointer: coarse`). Desktop-only tools (split view, dragging a reference between panes) depend on whether the tool can actually
work, not on the width: in device mode on a desktop they keep working; on a real phone they are not shown.

Device mode is where the designer checks phone issues without leaving the desk; the real phone is where they feel the page.

## What the phone keeps from the desktop

| The desktop's outcome | What the phone keeps |
|---|---|
| The page is the work; the tool is barely there | the page keeps most of the screen; the tool lives at the bottom edge |
| Nothing competes with the design: no second way to do one thing, short labels | no phone-only buttons where a desktop control can be resized or moved instead |
| Point precisely and see the scope before acting (hover highlights any element at any level; the element stays outlined while its comment works) | a preview before acting, a size control, the outline kept while the comment is open |
| See the change while talking about it (cards can be moved, collapsed, at most half the screen tall) | the open card never takes more than half the screen, and the element is scrolled into the other half |
| The page stays visible while it is being rewritten | every long panel collapses to one header line; collapsed is the default while the page is being rewritten |
| An overview of what has been done: one column of comments, oldest first, collapsed with a headline and Show switches | one list in the same order, the same collapsed rows, and tap linking both ways |
| One anchor: a toolbar icon lights while its card is open and toggles it | the bottom sheet *is* that docked card; the icon lights and toggles it as on desktop |
| Issues differ by device, so the device must be read right | device detection is right on any page, responsive or not |
| Suggested replies under an answer | on a phone they matter more: tap instead of type |
| Versions stays open after an action, so the designer stays oriented | the same, on a phone |

## The layout: page on top, one sheet, the toolbar

```
┌──────────────────────┐
│                      │
│  the page            │  ≥ half the screen; what's being discussed is scrolled here
│  (outline, pins,     │
│   tints)             │
├──────────────────────┤
│ ▾ header line        │  the sheet: one panel at a time, docked to the toolbar,
│   …                  │  ≤ about half the visible height, collapsible to its header
├──────────────────────┤
│ ✦ ▸˅ ⌑˅ ▥˅ ✧ ≋  ≡    │  the toolbar: full width, bottom edge, safe-area inset
└──────────────────────┘
```

**Two layers.**
- **Page-anchored layer:** the outline, the label, pins and tints, in page coordinates.
- **Chrome layer:** toolbar, sheet, menus and toasts. It follows `visualViewport`: placed at its offset, sized to its width and height, and
  scaled by `1/visualViewport.scale` (folded into the overlay's zoom factor), with `resize`/`scroll` listeners on `visualViewport`.

On a page wider than the phone (a site that isn't responsive widens the layout viewport) or under pinch zoom, a `position:fixed` layer in the
layout viewport would land off screen; following the visual viewport keeps the chrome on screen, and on a real phone keeps the sheet above
the on-screen keyboard. Heights use the visual viewport, not `100vh`.

**Device detection:** the device width is the visible width at scale 1 (`visualViewport.width × visualViewport.scale`), so a page with a
1560 px layout on a 390 px phone reads as a phone. Phones are under 900.

**Phone layout:** under 600 visible CSS px. Touch behaviour: `(pointer: coarse)`. Tap targets are 44 px, and inputs are 16 px on coarse
pointers (no iOS zoom on focus).

**The sheet.** One panel is expanded at a time; opening another folds the current one to its header line. The comment column sits above the
toolbar and above the panel docked on it, at most about 55% of the height. An open comment folds the docked panel to its header; a menu or
the gallery puts the column away. The last opened wins: tapping a folded panel's header brings it back. Panels with a header (usage data,
the redesign progress) fold with its chevron; the progress panel is folded while it runs and opens when done; the run card is folded by
default on phones.

**The toolbar** is fixed at the bottom edge on a phone, with 44 px segments; it isn't draggable, because there's no room and the bottom is
where thumbs are.
- **Logo:** tucks the toolbar into the corner and hides the panels, so what sits at the bottom of the page (a cookie banner, a sticky call to
  action) can be reached; tap again to bring it back.
- **Tool icons:** each is icon + chevron in one segment; the icon toggles the tool, the chevron opens its menu.
- **Split view:** hidden when there's no second pane.
- **Close** is the last item of ≡ on a phone.

**Tap outside** closes a menu or the gallery, on desktop too.

## Each function on a phone

**Pointing: Select and Save.** The first tap points, the second acts: hover then click, done with a finger.
- **First tap:** outlines the element under the finger and shows its label with ⌃ ⌄ to make the part bigger or smaller (the arrow keys keep
  working in device mode), and the verb (Comment / Save). Tapping elsewhere moves the outline. The page doesn't react: in Select and Save,
  and in Comments on a commented element, the overlay stops the press at the window (`stopPropagation`, no `preventDefault`), so the page
  never sees it but native scrolling still works and the Save drag still works. A touch that moves is a scroll, not a tap. The mouse events
  a browser emulates after a finger are ignored.
- **Second tap** on the outlined element, or the label's verb: Select opens a new comment; Save keeps the part. The outline stays while the
  comment is open.
- **Long press:** while a comment is open and still unsent, a long press on another element adds it to that comment (Shift-click on desktop).

**A comment.** It opens in the sheet, and the page scrolls so its element sits in the upper part of the screen, outlined: the page is never
covered from the top.
- **Header:** stays in view: the headline, collapse, resolve, delete.
- **Body:** the thread scrolls under the header, so a long thread can't lose its controls.
- **Reply:** at the sheet's foot: the input, then its tools, then send.
- **Suggestions:** short chips under the last reply, the main way to answer on a phone.

Tapping a commented element opens its comment instead of passing the tap to the page (desktop too). Tapping a collapsed comment scrolls to its
element and outlines it. On touch the card↔element link doesn't use `mouseenter`, so nothing stays stuck.

**Comments mode.** The sheet shows the list: the same collapsed rows as the column, oldest at the top, each with its headline and named Show
switches.

**Usage data.** The read status in the sheet; collapsed, its header is the status line with the counts. Issues are rows in the comment list.
Tints and figures stay on the page.

**The redesign.** Split view isn't on a phone, so a redesign runs in this tab. The run card is the sheet, folded to its header while building,
and the page builds section by section above it.

**Save mode and the gallery.** Save works as Pointing. The gallery is a strip that scrolls sideways in the sheet; each tile's remove × is
always shown on touch, and the search doesn't take focus (no keyboard popping up). A reference opens in split view in device mode, in a new
tab on a real phone. Dragging a reference onto the page is a desktop gesture between two panes; on a phone a reference reaches a part
through the comment's board tool (attach it, then say what to do with it).

**Versions.** In the sheet. Tapping a version applies it; tapping the open version's name renames it. It stays open after an action, with a
soft blink on the row being saved.

**Toasts.** At the top, under the safe area.

## Not yet
- A pass on real devices (on-screen keyboards, iOS).
- The label in words (the outline still shows the element's tag and classes).
- Each icon's name at the top of its panel (icons are labelled by their tooltips, which a phone doesn't show).
