# Seeing: how Stardust looks at a page without disturbing the person

When drafts are made (variants, a changed page), Stardust looks at them before the person does: it **checks** each one on a desktop and on
a phone (the gate: what is broken is taken back) and it **reviews** them (pictures and measures sent back to the conversation, which fixes
what is off). With the extension, both happen away from the person's tab: nothing on the board moves, the page is not scrolled, no tab opens
beside it, and the tab may be in the background. Without the extension the board's own frames are measured as before, and no picture is
taken.

## Two routes, one set of steps

`packages/extension/see-run.js` holds the steps of a look: the page opened at 1440 px, then at 390 px; at each width the page itself first
(what it already shows is never held against a draft), then each draft drawn on it; the gate's measures; each new look or block close up;
on a desktop, the page in pictures. It asks an *env* to open pages one at a time and does not know which route it runs on.

1. **Hidden frames** (the default, `see-host.js` in `see.html`). The background opens an offscreen document that frames the page. The
   page's side, `see-frame.js`, is registered as a content script in the page's world, for the page's own site, only while a look runs.
2. **A background tab** (the fallback, `see.js`). The page is opened in a tab of a minimised window and driven with Chrome's debugger
   protocol: the same `see-frame.js` added before the page starts, each step evaluated in the page, each picture taken with
   `Page.captureScreenshot` (exact pixels, the whole page, any width). Chrome shows its "started debugging this browser" bar while it runs.

The fallback is taken when the hidden frame shows another page than the site's (a sign-in) or never opens, or when the person asked for
exact pictures in the extension's options. A login kept in a cookie does reach the hidden frame where the extension holds the site's host
permission: Chrome treats a frame of the extension's own page as the site's own for cookies (seen with `SameSite` Lax, Strict and unset
cookies in headless Chromium). A login that still does not get through (another kind of wall, a browser set to refuse it) is what the
fallback is for.

## A block's board, and its code before it is saved

- **Stardust's look at a new look** (a block's own board): the look's cell is one of the board's own elements, in the page the overlay
  is on. It is pictured from the element itself by the same picture step, which the background puts on the overlay's page when the
  overlay asks (`seeHere`: there `see-frame.js` does that one thing, and leaves the page's timing alone). Nothing is captured, and the
  board is not moved to the look.
- **Save code's check** (the change drawn on the pages it changes most, checked on a desktop and on a phone): the steps have a part for
  it (`job.block`, the page's `blockCheck`): each page in a hidden frame at 1440 and 390 px, the new looks and the revisions' styles on
  it, each look put on the block's instances, the revisions' behaviour run, then what the pieces show. The card still draws each page
  in a small frame of its own, which keeps its width.
- **A revision of the block** (a change of the block itself, asked on its board): once it is made, Stardust looks at the block as its
  node draws it (pictured from the element; measured for what a change of layout brings: a row that spills, a label broken inside a
  word or drawn one word a line) and, in hidden frames, on the two other pages that use the block most, at 1440 and 390 px: the block's
  instances are measured before the revision is put on and after, and only what it brought is said. What is off goes back to the same
  conversation once, with the picture, as for a new look.
- Both fall back to what they did before when the extension gives no answer: the visible tab's picture with the board moved to the
  look, and the card's own frame made a phone's width for a moment.
- **Coverage** (a redesign's page types and blocks) is measured on the board's own frames as each loads: they are what the board shows,
  and measuring them scrolls nothing, resizes nothing and captures nothing.

## A page is looked at only whole

A site's code marks a block "loaded" whether or not its stylesheet and script came: a host asked for much at once refuses some files, and
the block stays on the page without its styles, with nothing on it that says so. Neither the board nor a hidden frame takes such a page
for what the draft looks like (`pvUnstyled`, one of the shared parts):

- what is read is the page's own record of its requests: the last answer to each block's stylesheet and script (`/blocks/<name>/<name>.css`,
  `.js`). A refusal counts (a 4xx or 5xx, or no answer), unless asking again shows the site has no such file (a 404: a block without a
  stylesheet, a block made in Stardust); so does a stylesheet's link that still has no sheet after a moment;
- what a block lacks is asked for again in place (`pvRestyle`): the file alone, not the page, since a host that refused one file would be
  asked for all of them once more. The stylesheet's link is put in again; the script is imported again in the page's own realm and the
  blocks it was for are decorated by it. After a pause, twice at most;
- on the board, the node is covered meanwhile; still without them, it says which block came without its styles and offers to draw the page
  again. When the host answers a frame with a page of its own (a "too many requests"), the page itself is asked for again after a longer
  pause, twice at most, then the node says so. A draft counts as drawn (for the gate, Compare and the review) only once its blocks' styles
  are in;
- in a hidden frame (the page's side: `draw` and `ready`), the same; a draft that still lacks them is reported as not checked, with the
  block named; the page the drafts were made from sends the look to the other route. The look's answer says how often it asked again.

Not seen: a script that loads and then fails, and a site that does not load its blocks' code a file per block.

What makes a host refuse is being asked for much at once, so a page's board asks for less: its frames are opened two at a time (a node
waits its turn covered, as while it is built), and a frame's page is kept under its own name, so it is not loaded again each time the
board is drawn (it was: twice as the board opened). A block's own board, whose cells are drawn in the page itself by the site's code,
checks once that the page's blocks have their files and asks again, in place, for what the page was refused. The redesign project's
board already opens its frames a few at a time (`sysPump`); the check is not applied to its frames.

## One source for drawing and measuring

A hidden frame must judge a draft as the board does. So `see-frame.js` is not written twice: the build (`see-build.mjs`) makes it from

- the overlay's own code for drawing a draft on a page and for measuring it: the parts of `packages/overlay/src/overlay.js` between the
  marks `// <see-frame>` and `// </see-frame>` (the draft's sections put in the page and decorated by the site's own code, the run's new
  looks and blocks, the gate's findings, the pieces' findings, what is measured on an area);
- `see-frame.glue.js`: the steps a look asks of the page (`state`, `draw`, `dress`, `ready`, `grown`, `gateOrig`, `gateLoads`, `gateOne`,
  `pieces`, `measured`, `picture`) and the picture itself.

The board runs the same functions on its own frames (`pvGateAt` calls `pvGateOne` for each draft; `pvGateMerge` adds a result, from either
route, to what the gate holds). A test (`packages/extension/test/see-frame.test.mjs`) fails when a marked part calls something of the
overlay outside the parts, or names its state.

## A page nobody looks at

An offscreen document is never painted. Three things follow, each handled in `see-host.js` or `see-frame.glue.js`:

- **Layout happens only when asked.** The host asks each frame's box a few times a second, which gives the frame its size and its page its
  layout (media queries, `getBoundingClientRect`, `elementFromPoint` all answer as at that width).
- **Nothing comes from the screen.** `requestAnimationFrame`, `IntersectionObserver` and `ResizeObserver` never call back. In a hidden
  frame they are replaced before the page's scripts run: a frame after 16 ms, everything observed "in view", sizes told when observed and
  when the frame grows. A frame is made as tall as its page (16,000 px at most), so everything on it is in view, as on the board.
- **Lazy pictures never start.** Before measuring, pictures marked lazy are asked for, six at a time; animations are taken at their end.

## The picture

Drawn by the browser, not captured: each element of the page copied with the styles the browser computed for it (only what differs from
the browser's own for that kind of element, or from its parent for what is inherited), sizes and margins kept as they were set ("auto"
stays "auto"), `::before` and `::after` as elements, pictures and backgrounds as data, the fonts the page loaded as `@font-face` rules
carrying their files. The copy goes into an SVG (`foreignObject`), the SVG onto a canvas, and each asked part is cut from it (JPEG, at
most 1000 px on its longer side). Close, not exact: boxes are not scrolled, frames inside the page are empty, shadow trees are not
entered, and a picture another site does not share is left grey.

## What keeps it to the extension's own frames

- **The page's side wakes in one place.** `see-frame.js` reads the extension's address from where it was loaded and does nothing unless
  the top of its frame chain is that address; steps are taken only in the frame whose parent is the extension's page, only from that
  parent, and only by name. In every tab and every other frame it returns at once. It has no extension API, no session and no token; it
  runs in the page's world with the page's own rights.
- **A site that refuses frames is let into those frames alone.** A session rule (declarativeNetRequest) removes `X-Frame-Options` from the
  answers to frames asked for by the extension's own page, outside any tab, for the hosts being looked at. That is the one header it
  removes: a site's `Content-Security-Policy` is never taken off. A page that still does not open (its policy names who may frame it) is
  looked at in the background tab, or on the board, like any page the frames cannot show. A tab's page, and a frame inside
  any page, keep the site's refusal. The rule and the content script are removed when the look ends.
- **Only the tab's own site.** The operation is one of the background's named operations (`see`, in `ops.js`): the address must be the
  asking tab's site, a draft is a document to draw or an address on the same site (the same origin, or another branch of the same Edge
  Delivery repository), and what is sent is cut to shape (`jobOf`). A page can therefore have its own site's pages drawn and measured,
  which it can do itself; it gets no other site's.
- **The debugger is asked for, never taken.** `debugger` is in the manifest's `optional_permissions` only. The first time a page needs it,
  the background opens the extension's own window (`pictures.html`); only a click there can ask Chrome for it. "Not now" and a refusal by
  Chrome or a policy are kept (`seeAsked`), and the look is left to the board's own frames and the picture of the screen. The options page
  ("Looking at pages") gives it, takes it back, and turns exact pictures on.
- **The background tab is Stardust's own.** The overlay is never put on it, whatever the site's setting.

One offscreen document exists at a time: a look and a skill's run wait for each other (`ops.js`).

## Tests

- `packages/extension/test/see.test.mjs`: what a page may ask, the rule, the steps with a made-up page (a block's check among them), which
  route is taken when.
- `packages/extension/test/see-frame.test.mjs`: the built script, its parts, where it wakes.
- `test/smoke/run.mjs`: in a real Chromium with the built extension: a draft checked at both widths and pictured in hidden frames, the
  tab untouched; a site that refuses frames; a page behind a wall, the permission's window and a "Not now"; the background tab with the
  permission given.
