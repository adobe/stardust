# The block canvas

A block's canvas shows its instances side by side as frames, drawn by the site's own code, on any page of an Edge Delivery site:

- `?sl-component=<block>`: the block's canvas on this page (its instances here, or its library document's).
- `?sl-component` with no block: the block list, which is the navigator, open, beside an empty canvas.
- `?sl-new-block`: a new block's canvas, where Stardust makes one from a request ([ENGINE.md](ENGINE.md)).
- `/system/components/<block>`: a prepared component page, where the site has them.

A page has a board too (`?sl-variants`). In the new interface ([NEXT.md](NEXT.md), "Out to the board and in again") it is put over the page
and taken off it with no load: stepping out adds one entry to the history, stepping in goes back from it, and the page stays in its document,
hidden, all the while. A draft's frame opens in the same way, over the page, at the draft's own address. A block's board is put over the page, or over the board that is up, in the same way.

## Panels

Two panels sit over the canvas, like a design tool's: they never resize it. Both start folded; each stays as the creator left it, from
canvas to canvas. Nothing opens or closes a panel by itself, with one exception: in the new interface the conversation slides in when a
request is sent.

- **The navigator**, in the new interface, on the left of every board (its button at the left of the bar, or ⌘\\): the site in lists with counts.
  On this page (a page's and a block's board), Colours and type, Blocks, Page types, All pages, In progress, Signals. One field finds a page,
  a block or a colour. Choosing a block draws its board in place: the bar, the panels and the conversation stay, the address follows, back
  and forward switch too; ⌘-click puts it under the ones shown, and on a page's or the site's board opens a new tab. Choosing a page goes
  into it, which loads it. It opens and shuts by its button or its key only, and comes back as it was left. It stands in place of **Blocks**.
- **Details**, in the new interface, on a block's board (its button at the right of the bar, or ⌘.): what **Properties** holds, as a face of the
  conversation's panel.
- **Blocks**, in today's interface, on the left (its button at the left of the bar, or ⌘\\): the site's blocks, one name each, kept apart by a hairline by
  where they come from: on this page, in the site's library, made in Stardust, and in its design system only (greyed: a canvas needs a
  page that has the block). Hover says which. Its header finds a block and starts a new one. Choosing a block draws its canvas in place:
  the bar, the panels and the comments stay, the address follows, back and forward switch too; a modified click opens a new tab. On a
  prepared component page each block is its own page.
- **Properties**, in today's interface, on the right (its button at the right of the bar, or ⌘.): what the block is, how to use it, its variants (one
  picked from here) and, from the block's contract in the site's design system (route `design/contract`), its fields, parts and looks.
  Comments move to its left while it is open.
- **The conversation**, in the new interface ([NEXT.md](NEXT.md), "A board's conversation"), on the right (C, or "changes" on the
  toolbar): the cards of this page or block, the same as at full size. Selecting a frame opens the card of the request that made it; that
  card carries the frame's one action in words, and the frame keeps its icon toolbar. A run is told in its card, while it runs and
  afterwards.

## Zoom

- **Fit** fits the frames whole in the space the open panels leave, centred there, and fits again when a panel folds or opens. It
  never zooms past 100 %.
- **100%** is the real size: one frame takes the page's full width, the panels over it.
- **−**, **+** or a typed value set the zoom and leave Fit.
