# The block canvas

A block's canvas shows its instances side by side as frames, drawn by the site's own code, on any page of an Edge Delivery site:

- `?sl-component=<block>`: the block's canvas on this page (its instances here, or its library document's).
- `?sl-component` with no block: the block list, which is the navigator, open, beside an empty canvas.
- `?sl-new-block`: a new block's canvas, where Stardust makes one from a request ([ENGINE.md](ENGINE.md)).
- `/system/components/<block>`: a prepared component page, where the site has them.

The addresses stay, so a link still opens its board. In the new interface a page's board is also entered and left in place:
stepping out adds `sl-variants` to the address as a history entry and mounts the board in the same document; stepping in takes the
board down (`nxBoardLeave`) and goes back over that entry. The page is not loaded again: it was hidden under the board, not
removed. Back and Forward step in and out. A draft's frame on a page's board opens at full size in place too: the draft is drawn
in a `main` of its own before the page's, the address carries `sl-draft` or `sl-np` as an entry of its own, and stepping out
removes it. The site's board and a block's board are entered and left in place too (step 9 of the new interface,
[NEXT.md](NEXT.md)): the address gains `sl-system` or `sl-component` as a history entry, and the board that was up is taken down.

## Panels

Two panels sit over the canvas, full height, like a design tool's: they never resize it. Both start folded; each stays as the creator
left it, from canvas to canvas. In the new interface ([NEXT.md](NEXT.md)) nothing opens or closes a panel by itself, with one
exception: the conversation slides in when a request is sent.

- **Blocks**, on the left (its button at the left of the bar, or ⌘\\): the site's blocks, one name each, kept apart by a hairline by
  where they come from: on this page, in the site's library, made in Stardust, and in its design system only (greyed: a canvas needs a
  page that has the block). Hover says which. Its header finds a block and starts a new one. Choosing a block draws its canvas in place:
  the bar, the panels and the comments stay, the address follows, back and forward switch too; a modified click opens a new tab. On a
  prepared component page each block is its own page.
- **Properties**, on the right (its button at the right of the bar, or ⌘.): what the block is, how to use it, its variants (one
  picked from here) and, from the block's contract in the site's design system (route `design/contract`), its fields, parts and looks.
  Comments move to its left while it is open. In the new interface the conversation sits to its left while it is open.
- **The conversation**, on the right, in the new interface (C, or the Comments button): the cards of this page or block, the same
  as at full size. Selecting a frame opens the card of the request that made it; that card carries the frame's one action in
  words, and the frame keeps its icon toolbar. A run is told in its card, while it runs and afterwards: a page's board has no run
  panel there, and its top bar no button for one. After the address and the state the top bar holds the switch Everything |
  In progress: on, what is not saved yet and what was saved lately have their names on a band in their state's own colours, and the
  conversation lists both. Nothing is hidden and nothing is faded.

In the new interface ([NEXT.md](NEXT.md), "the navigator and a block in place") the two panels are these:

- **The navigator**, on the left of every board (its button at the left of the bar, or ⌘\\): the site in lists with counts. On this
  page (a page's and a block's board), Colours and type, Blocks, Page types, All pages, In progress, Signals. One field finds a page,
  a block or a colour. Choosing a block draws its board in place: the bar, the panels and the conversation stay, the address
  follows, back and forward switch too; a modified click opens a new tab. Choosing a page goes into it, which loads it (the page
  this document is: its board, in place). It opens and shuts only by its button or its key, and comes back as it was left. A count
  of pages is said only where the site's map is whole. On a prepared component page the two panels above stay.
- **Details**, on a block's board (its button at the right of the bar, or ⌘.): the block's properties as a face of the panel on the
  right: how far it reaches, where its code and content live, then what Properties holds.

## Zoom

- **Fit** fits the frames whole in the space the open panels leave, centred there, and fits again when a panel folds or opens. It
  never zooms past 100 %.
- **100%** is the real size: one frame takes the page's full width, the panels over it.
- **−**, **+** or a typed value set the zoom and leave Fit.
