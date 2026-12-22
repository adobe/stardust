# Infuse a reference (inspiration board)

Designers keep boards of patterns, components and styles they like from many sites (Dribbble, curated.design, Mobbin, Craftwork, 21st.dev,
Refero). The usual way to use one is to screenshot it, give it to a model and go back and forth until it looks right. For a visual thinker
an image is easier to share than a long description; the board makes it more than an image.

## What it does

1. **Save the ingredient, not the picture.** The extension saves the element itself: a crop, plus its structure, the CSS that styles it, its
   hover and motion rules, and its computed look. On a Refero style page, it also saves the style's whole DESIGN.md. The board knows how the
   reference *behaves*, not only how it looks.
2. **Infuse, not copy.** Stardust takes the qualities that make the reference what it is (structure, depth, rhythm, motion, interaction) and
   rebuilds them in the page's own design: its fonts, its colours, its corners. The reference's colours, fonts, words and images stay behind.
   The answer says what was taken and what was kept.

## The flow

1. **Collect.** On any site, click the extension, then the toolbar's **Save** tool (bookmark). Hovering outlines elements with a *Save* tag;
   a click saves one. Stardust reads it in about two seconds, and a toast names what it saw: *Saved: stacked cards · layered depth, hover
   lift*. The Save tool counts the board. On a Refero style page, a save also takes the page's DESIGN.md.
2. **Infuse.** On the page being redesigned, select a part and open a comment. The comment card's bookmark opens the board; click a
   reference (or drag it into the field) to attach it, up to three. Type a few words ("this, but ours") or nothing, and send.
   In the new interface (`NEXT.md`) a reference is attached at the ask like a file: attach (+), then "A reference", opens the board;
   click a reference to attach it, up to three.
3. **Answer.** Stardust's reply names what it took and what it kept, and the change lands in place as a proposal (Show / Hide, versions),
   like any other change.

On a site with no usage data, the overlay opens with the toolbar alone, so saving on a gallery site is quiet.

## Where it lives

- `packages/server/src/board.mjs`: the board per board id (`board:<id>` in the store, light entries with a small thumbnail; the full
  reference in `ref:<id>:<ref>`; without the extension, the browser's space), the read on save (the `stardust.board.read` task: crop + CSS →
  a title, qualities, a short description and search words, all about the look and behaviour, never the content or the brand), and the
  reference pack for replies. Routes: `board`, `board/save`, `board/remove`, `board/search`, `board/locate`, `board/source`, `board/entry`;
  `reply` takes `refs: [id]`.
- `packages/server/src/llm.mjs`: the infusion rules, added to Stardust's system prompt when a reply carries references.
- `packages/overlay/src/capture.js` (injected by the extension): what a save keeps besides the picture: the HTML, every rule that styles the
  element or its children (media queries and `:hover` / `:focus` states included, the keyframes they use), a computed summary, the page's
  description, a Refero page's DESIGN.md. Resets that style everything (`*`, `html`, `body`) are left out. A save also measures what the
  element *does* and writes it in words (`behaviour`): scripted hover and cursor response (synthetic pointer events, so CSS `:hover` stays out
  and what changes is script), motion at rest (a ticker, a counter), an entrance when it comes back into view, and what the page declares
  (data-aos, Swiper, GSAP, Lenis, Framer, autoplay video…). An infusion gets it as *How it behaves*, to rebuild with CSS or a little script
  of Stardust's own. JavaScript itself is never captured.
- `packages/overlay/src/overlay.js`: Save mode (toolbar bookmark, count badge, Esc leaves it), the board in the comment card, references
  on the designer's entry.
- `packages/extension/background.js`: one board id and the designer's name in `chrome.storage.local`, handed to every page (a page's own
  storage is per origin, so a board saved on one site would not show on another otherwise).

## How a save works

- **The pick.** A click picks a *thing*: from the deepest element up to one at least 140×90 px with words or media in it, then up through
  wrappers that are barely bigger (a card's back layer, its tab). When the element under the pointer is page-sized (a background layer, a
  grid's gap), it starts from the first layer at that point that is a thing, else the nearest thing within 240 px. Climbing never goes past
  about one screen. **↑ / ↓** move the pick a level up or down (over an iframe, the top page relays the keys to the frame). In Save mode, a
  press on the picked element never reaches the page, so a carousel can't take the drag for a swipe.
- **Any site.** Stylesheets served from another domain cannot be read from the page: their text comes through the extension and is parsed
  into a sheet of the overlay's own, so hover rules and keyframes come along there too.
- **Frames.** Component previews often live in cross-origin iframes. Save mode injects `capture.js` into every frame (isolated world). The
  frame draws its own outline and sends its save to the background, which forwards it to the top frame. The overlay places it through its
  iframe and crops the picture.
- **Follow the reference.** On a gallery site (curated.design, Land-book, Godly, Refero, SiteInspire, Lapa Ninja, Awwwards…: the list is in
  `capture.js`), the save finds the shot's link to the real site, with `?ref=`/`utm_` stripped. Right after the save, the background opens
  that site in an inactive tab and injects the capture; the server says which section the gallery's picture shows (`board/locate`), that
  section is captured and kept with the reference (`board/source`), and the tab closes. The picture stays the gallery's (what the designer
  chose); the code is the live site's. Toasts: *Saved … reading the real thing on example.com…*, then *From example.com: …*. If nothing
  matches (the site has changed since the shot): *Picture only*. Shots with no live site (concepts, native apps) stay pictures.
- **One reference per thing.** A reference has an identity (`keyOf` in `board.mjs`: the page's URL without its fragment and the thing's HTML,
  whitespace aside, or a style page's DESIGN.md): saving the same thing again returns the reference already on the board, with no second read
  and no second entry, and the overlay says *Already on the board*.
- **Live across tabs.** After a save, the extension tells every other tab with the overlay to reread the board. A tab also rereads it when it
  becomes visible or focused. The badge and an open comment's board update without a reload.

## The gallery of references

The toolbar's bookmark and the comment card's bookmark open the board as a gallery over the toolbar: one horizontal, scrollable row, each
reference its picture and its title (a name for the design, not the content: "frosted glass card", "segmented pill tabs"); its qualities and
site on hover. The search is Stardust's, as the designer types (`board/search`): it reads the description against each reference's index,
written when the reference was saved.

- A click opens the reference's page in split view with the extension in Save mode, to drag any part of it onto an element here.
- A reference can also be dragged straight from the gallery onto an element (a comment opens with it attached) or into a comment's field.
- Opened from a comment card's bookmark, the gallery is that comment's: a click attaches the reference to it and closes the gallery.
- The toolbar's bookmark has a chevron that chooses its mode: **Select** (parts of the page highlight on hover, a click keeps one, a drag
  takes it onto the page being redesigned) or **Gallery**; the choice is kept, and the icon shows it.
- A tile's × (on hover or focus), or Delete on a focused tile, removes the reference: gone at once, with *Undo* in the toast for six
  seconds, after which the server forgets it (`board/remove`); comments that already used it keep it.

## Drag a reference into the page (split view)

One side the site being redesigned, the other side the reference; drag from the reference onto the site, a comment opens, Stardust infuses.
Native drag and drop crosses Chrome's split panes with every type intact, so the gesture is a native drag.

1. On the site, open the gallery and click a reference. Its page opens in Chrome's split view next to the page (both zoomed to show desktop
   layouts), with the overlay in Save mode and a toast: *Drag anything from here into the page beside. ↑ ↓ pick a bigger or smaller part.*
   The toolbar's split-view tool (with the extension) opens the same split for any other page. With the new interface the toolbar
   holds no tool of its own for this: “Split view” and “Wall” are rows behind the Stardust mark, and keeping a part of a page as a
   reference starts from attach, at the ask. The hint is said on the toolbar's line for five seconds (a toast where the line is
   folded away, as in a narrow pane), and what the extension read from the real page afterwards is one line on the reference's
   tile, said on the toolbar's line too when the gallery is closed.
2. On the reference, hover (the Save outline, ↑ / ↓) and drag. Pressing makes the pick natively draggable (the browser draws the element
   itself as the drag image). On `dragstart` the reference is saved to the board and the drag carries its id. This works inside component
   iframes too.
3. On the site, the component under the pointer is outlined (*Infuse into · article.feat*). On drop, a comment card opens there with the
   reference attached and *What to infuse? Or just send*. If the save is still running, the reference says *Reading it from …* until it
   lands, and a reply waits up to 20 s for it.
4. Send → the infusion as before; the change is a proposal in the thread.

**Any site, both sides.** The reference can be any site, and so can the page: the change is the overlay's DOM patch, kept by the API. On a
page whose server knows its design system, "ours" is the system's brief; elsewhere it is the page's own CSS.

**Picks (shared by save and drop):** page-sized layers fall back to the nearest thing; wrappers with no box (an inline `<picture>`) are
passed through; one of several alike siblings (an `<article>` among articles, a card in a grid) is the component, and a pick inside one moves
up to it. A drop climbs further than a save.

## Attach a file to a message

The comment card's field is two lines of text with its tools on a row inside it: attach (a paperclip) and the board on the left, Send on the
right, which shows only when there is something to send.

In the new interface the ask is one line with its tools on it: attach at the start (a file, a reference, save a part of this page as a
reference), then the add-ons' tools; the reach and Send at the end. A file that cannot be taken (a kind Stardust cannot read, one that is
too large, an upload that failed) is said in the ask: its label stays, struck through, with one sentence under the words. While a file is
still being read, Send waits.

The paperclip, a drop on the field or a paste attaches an image, a PDF or a text file (up to three per message, references included). Files
go with the message to Stardust like board references (`board/save` with `attach`, kind `file`), but they stay off the board and aren't read
on save. Stardust gets an image as a picture, a PDF as a document and text inline, with its own instruction: use the file the way the words
say (a look to match, a sketch, an image to place, a brief or content). An image is also stored as it is and its URL goes with it, so
Stardust can put it on the page.

## Selection is the scope

How much changes depends on what the designer selects, the same way for an attached reference and a drop. One card selected → that card;
the series selected → the series. Siblings change only when asked ("same for the others"). Select mode uses the same component pick as Save
and drop, with ↑ / ↓. A level chosen with ↑ / ↓ holds while the pointer stays inside the picked element, so a click's jitter does not undo it.

## Site chrome

A designer may change the header and footer. Stardust changes them when the designer selects or names them, and its note says so (*Site
footer: shown here, meant for every page*). Out of reach: the cookie or consent banner, how forms submit, third-party widgets.

**Timing.** A patch waits for what it changes: every element its ops name must exist, and a header or footer it touches must be loaded (Edge
Delivery Services pages fill them after the page and replace their content). It waits up to 15 s, then applies.

## Ideas
- Usage data on the reference: "carousels on this site go unused; same look, as tabs?".
- A taste profile: what the board says about the designer, used on a fresh page.
- Mixing: "the depth from this one, the type rhythm from that one".
