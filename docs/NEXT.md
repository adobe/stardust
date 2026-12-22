# The new interface, behind a switch

The overlay's interface is being rebuilt in steps. Until the last step both interfaces live in `packages/overlay/src/overlay.js`, and
one constant chooses between them: `NEXT`.

## The switch

`NEXT` is set once in `start(O)` and never changes while the overlay is mounted. First that speaks:

1. `ui: 'off'`: off, whatever the address says. The extension passes it from a build made without `--ui`.
2. The address, for one tab: `?sl-ui=next` or `?sl-ui=now`. Kept in `sessionStorage['sl:ui-next']`, then taken out of the address.
3. The mount option `ui: 'next'`: `Stardust.mount({ ui })`, the script's `data-ui`, or `window.__SL_UI` (the extension passes what its
   options page stored).
4. Otherwise off.

A window narrower than 600 px at start keeps today's interface.

A server can keep it off. `next` is on the not-ready list (`UNREADY`, `packages/server/src/handlers.mjs`), so `identify` answers `off`
with `next` unless the server's `SL_ON` names it. An overlay that started in the new interface and reads that starts again in today's,
once, and remembers it for the site. `identify`'s refusal of someone signed out carries the same `off`, so the lock holds on the sign-in
card too; a server from before that sends none there, and the overlay then stays as it started. Where the server cannot be reached
nothing can be asked: the one card that says so is shown in the interface the overlay started in. In forwarded mode a refusal for want
of a sign-in ends the overlay at its gate, also as it started.

The extension's build: `--ui switch` shows “The new interface” on the options page; `--ui next` also makes it the build's default (test
runs); with no flag the build has no switch.

While it is on: the overlay's host carries `data-ui="next"`, `<html>` carries the class `sl-nx`, `window.__slNext` exists, and the
add-ons' kit says `next: true`. In both interfaces `window.__stardustLive.ui` is `'now'` or `'next'`, and `window.__stardustLive.ready`
is true once boot has drawn. Where boot stops on a card instead, `ready` is true too and `window.__stardustLive.stopped` says which:
`'no-server'`, `'signed-out'`, `'no-page'`, or `'no-start'` in forwarded mode. In forwarded mode the host's sign-in can end at any
moment, during boot or after it: the overlay ends at its gate for good, and from then on `ready` is true and `stopped` is `'signed-out'`.

## How it is housed

1. New code lives in new sections of `overlay.js`, headed `/* ---------- next: <name> ---------- */`, together, just before the add-ons
   section. New names start with `nx`; the state object is `NX`.
2. An old function is not rewritten inside. Where the old interface is entered, one line hands over: a seam. Every seam names `NEXT` and
   is listed below.
3. Code both interfaces share is changed in place and leaves today's interface as it was. The tests, run with the switch off, say so.
4. No seam and no `nx` name inside a part marked `// <see-frame>`: those parts are cut out for the extension's hidden frames, and a test
   checks that they call nothing outside themselves.
5. Styles: `CSS_TEXT` is not touched. The new rules are `NX_CSS`, adopted as one more sheet of the shadow root when `NEXT` is on. New
   pieces have class names that start `nx-`. A board's new rules are `NX_PAGE_CSS`, in the page's head as `#sl-nx-css`, every rule under
   `html.sl-nx`.
6. Colours are custom properties named `--nx-…` on `:host([data-ui="next"])`, with light values on `:host([data-ui="next"].t-light)`.
   Under the switch today's `--sl-…` properties are set again to them, so the pieces that are kept stand on the same ground.
7. Add-ons keep their hooks, called by the new pieces at the same moments.

## The colours

`--nx-ground`, `--nx-box`, `--nx-line`, `--nx-line-2`: surfaces and lines. `--nx-ink`, `--nx-ink-2`, `--nx-ink-3`: text; the third for
grey words in an empty field only. `--nx-fill`, `--nx-fill-ink`: the one filled control. `--nx-signal`, `--nx-signal-ink`,
`--nx-signal-edge`, `--nx-signal-soft`: what is selected, and nothing else. `--nx-focus`: keyboard focus, and nothing else.
`--nx-hover`, `--nx-shadow`. `--nx-d1`, `--nx-d1-soft`, `--nx-d2`, `--nx-d3`: data in charts.

`NX_CSS` holds them, then today's properties set again, then one rule for each place where today's accent meant “selected” or where a
rule writes a colour of its own. Each of those rules is today's selector after `:host([data-ui="next"])`, so it outweighs the rule it
answers. Not set again: `--sl-bar` and its three, `--sl-deep`, `--sl-tip` and its two (the toolbar's navy, the mark's tile, the
tooltips). Menus, the gallery, start cards and dialogs draw on `--sl-bar` today, so one rule puts them on `--nx-ground`.

On a board the same set is declared on `html.sl-nx`, with the light values on `html.sl-nx.sl-nx-light` (`setTheme` mirrors the theme
there). Today's board keeps its navy bars in both themes, so the rules of `NX_PAGE_CSS` that answer it write their colours out. The
board's pieces of later steps draw with the properties.

## The one ask

From step 1 there is one line to type in, and one at a time. It is one piece, `.nx-ask`, in three places:

- at the part that was clicked (`at: 'part'`): 380 px wide, 10 px under the part (under the lowest one, once parts were added with
  shift-click), its left edge on the part's. It follows the part as the page scrolls and stays inside the window, clear of the toolbar.
  It is held in `XR.card`, where today's ask card is held, so what closes that card closes it: Escape, a press elsewhere in Stardust,
  Select going off, a double-click on the page (a double-click in the ask is the field's: it selects a word). When the part leaves
  the page it is let go, and the ask is above the toolbar again with the words typed at the part; a part that is only hidden leaves
  the ask where it was;
- in the open card of today's column (`at: 'panel'`), as the card's last child, in place of its composer. The composer stays in the card
  and is not drawn. What is typed in the ask is written through to the composer's field and read from it, so what reads that field
  keeps working (an empty draft is dropped only when really empty, a card that is built again keeps the words, a reload brings them back);
- above the toolbar (`at: 'bar'`) when neither is there: 460 px wide, centred over the toolbar wherever it was dragged, 12 px above it,
  under it when there is no room. It gives way while a menu, the references or a start card is docked on the toolbar.

`nxAskWhere()` says the place. `nxAskSync()` makes the screen agree: one piece, in that place, with its grey words, labels and send. It
never calls `render`. `nxAskTick()` queues one sync after the work in hand; `render`, `xrDismiss` and `xrAskBarScope` each ask for one,
and so do four observers (the three wraps docked on the toolbar, a question coming or going, the toolbar moving, the window resized).

Above the toolbar the piece leaves in 220 ms and comes back in 240 ms, never under reduced motion. While it fades out it is no longer
an ask: its class is `nx-ask-gone`, it takes no key and no press. Nothing travels between the three places.

What is not drawn while the switch is on: the toolbar's Ask tool, the Ask bar, the ask card at a part, the composer of a card in the
column, the three suggested requests of an empty comment, the menu's “New page”, the first-use line.

Sending. At a part: the part becomes a comment and the words its first request (`nxAskGo`); with parts added by shift-click the comment
holds them all. In a card: a request on that comment. Above the toolbar: read by act or ask, as the Ask bar's send does (`nxAskSend`);
a question sits over the ask. A question belongs to the place it was asked in (above the toolbar, or the card it sits over): only the
ask there shows its grey words and reads its number or first words, typed, as the answer. The ask at a part never does, and an ask
elsewhere sends what is typed as its own request.

Words are not lost before the request is under way. Above the toolbar they stay in the ask until then, and a request that did not go
is said under them. Sent from a part or in a card they leave the field at once; when the comment could not be saved they are back in
the ask of its card, with the cursor, and a toast says why.

A click on a part that is the one part of a comment not resolved opens that comment's card. It does not start a second comment.
When that card is open already, the cursor goes to its ask. A comment whose card is never drawn (a finding for the other device) does
not count.

On the ask's row, from the start: attach, the tools an add-on brings for the part, the words, the reach, send.

- Attach (+) opens the file chooser at once. Where the references are on (the feature `gallery`) it opens a small list: “A file”,
  “A reference” (the references open for this ask; at a part the part is kept while one is chosen), and with the extension “Save a
  part of this page as a reference” (Save mode). What is attached shows as a label before the words. A file still being read has a
  small spinner, and send waits and says so. A file that cannot be taken (a kind that cannot be read, too large, an upload that
  failed) is said in the ask and never in a toast: its label stays, struck through, with the sentence under the words, until attach is
  used again or its × is pressed. `attachFiles` takes a fifth argument for this, `onRefuse(name, sentence)`; it is shared code, changed
  in place, and holds no check of `NEXT`: called without it, the three toasts are today's.
- The add-ons' tools come right after attach wherever the ask has a part: at a part the hook is `partTools(el)`, in a card
  `partTools(el, thread)`. Each button is `button[data-tool="<id>"]`. A press at a part makes the part a comment at once, no words and
  no model call, and opens the add-on's `handoff()` of that id on it (`xrTool`; with parts added or a reach chosen the comment holds
  them); in a card it opens on the card's comment. Above the toolbar there is no part and no such button. The add-ons are asked for
  their buttons when the ask comes to a part and when the part's comment gets its id, not at every draw.
- The reach is one icon before send, at a part and in a card, only where a wider reach exists (`libHas`). One square: this page; four:
  a wider reach is set. It opens a list headed “The change reaches”: This page; Blocks with this look, when the block has classes of
  its own; All blocks of the name, with the pages they are on where the site's map says (30 a block at most: at that limit “30 pages
  or more”; unknown, no number; the look has none); on the block's own board, A new look. The list never starts a read of the site:
  the numbers come from a board's map where one is there, else from what the server keeps (`design/blocks`, asked once); a site with
  no map shows none. The choices and their tooltips are the
  card's switch's (`reachOf`, `reachHtml`). At a part with no comment the choice waits in `NX.ask.reach`; in a card it holds for the
  comment and, where the comment has a change, asks for the same change at the new reach (`rescope`). A row under the pointer outlines
  what it reaches on this page.
- The lists are drawn inside the piece, one at a time. Escape closes a list before anything else hears the key; so does a press outside it.

The new page's form. A new page asked for in words does not start at once: where act or ask answers a new page, or its question about
the path, the ask above the toolbar becomes the form, the words and the files kept. A row above the words holds “New page” with × to
leave the form, the path as a field (the one the words named, else under this page from the first line, which it follows until it is
edited), and each file with its role (a click switches content and evidence; twenty files at most). A tall picture says under them that
it is read in parts. One more Enter starts the page (`npStart`). A path that does not pass is said under the field. Escape leaves the
form; the words and the files stay.

On a board the ask above the toolbar is about the frame selected, else about the board's root: the frame's name is a label in the row
above, with × to let it go (none for the root). A frame's Ask tool and the Ask menu's choices are about the frame, so they bring the
ask there: a part is let go, the card that is open closes, the cursor is in the ask, and a choice's first words are written in it.
What is sent from it is a new request on that frame. While a run goes on (`xrAskRun`) the label says what is being made, the request stays,
read only, send is Stop (`bdStop`), and a thin line runs along the foot, still under reduced motion. Until step 6 a request on a
block's board is a comment whose card takes the ask: there send is Stop too while that comment's run goes on. On the system's board
an answer of “Not changed: …” keeps the words in the ask.

For tests, `window.__slNext.ask()` answers `{ at, words, label, files, form, n }`: the place (`'part'`, `'panel'`, `'bar'` or `null`), the
grey words shown, the labels in the row above, the names of what is attached, the form, and how many asks are in the shadow root (never
more than 1). It also answers `text` (what is typed), `send` (`'off'`, `'send'` or `'stop'`), `refused` (the files that could not be
taken), `note` (the sentence under the words), `path` (the form's), `tools` (the ids of the add-ons' buttons), `reach` (the reach that is
set, where the icon is shown), `menu` (the list that is open: `'attach'`, `'reach'` or `null`), `fading` (a piece is fading out), and
three counts: `ticks` (the syncs asked for: every draw asks for one), `syncs` (the ones run), `draws` (the ones that changed the screen).

## The seam list

From step 2 on the pieces of the new interface are built side by side. An old function that more than one piece enters has one seam,
and the pieces add their parts to it from their own sections. Three functions stand beside `NEXT` at the top of `start(O)`:

- `NXS`: for each old function's name, the parts the pieces added, in the order of the file.
- `nxOn(name, fn)`: adds a part.
- `nxSeam(name, ...a)`: calls the parts in order. The first that returns anything but `undefined` took the call, and its answer is
  the old function's answer. `null` will do for a function that returns nothing.

The seam, once in the old function: `if (NEXT) { const r = nxSeam('<name>', …); if (r !== undefined) return r; }`. A piece's part, in
its own section: `if (NEXT) nxOn('xrAct', (a, o) => { if (a.output === 'define') { nxSigOpen(a); return true; } });` (a part that took the call returns anything but `undefined`: one that did its work and returns nothing passes the call on, and today's code runs too). With no part added, or
when every part returns `undefined`, today's code runs. The old line is never touched again.

The rules:

1. The parts run in the order of the sections, which is the order of the steps. After a part took the call no later part is called.
2. A part decides at once. A function marked `async` always returns a promise, so it always takes the call: write a plain function
   that returns `undefined` to pass, or the promise of its work to take.
3. A part that takes the call does all of the old function's work from the seam on. What the function did before the seam has run;
   the table says what that is.
4. A part that takes every call ends the list. From the card's piece on, `render` is such a function: its part draws the new
   interface and returns. A piece that adds something to every draw adds it to `drawn`, a seam of the new interface's own:
   `nxOn('drawn', (dk) => { … })`. `drawn` is an event: every part runs, whatever one of them returns. Until the card's piece lands,
   a stub calls `drawn` from `render`'s seam, before today's column is drawn; from then on it is called at the end of the card's
   draw. It also runs while Stardust is hidden and while neither pointing nor the panel is on, so a part reads the state, never
   the column's nodes. A part that throws is not caught: it stops the draw, and the smoke sees it.
   An event with another name (a view was opened, a version was saved, the address was drawn) is called with `nxEach(name, …)`,
   which runs every part: `nxSeam` stops at the first part that answers, and is for a call that one part takes over.
5. A piece that must enter an old function at another point adds a line of its own there, named for the point
   (`nxSeam('saveVersion:saved', r.view)`) when another piece will enter there too, in the plain form when not. It lists the line
   under its own heading below.

| Old function | The seam's name; what a part is given | Where the seam stands |
|---|---|---|
| `render` | `render`; `dk`, the comment docked on the toolbar | after the toolbar's part, on the line `paintDock(); const dk = dockId();`, before the column is drawn. Step 1's line stays the first statement |
| `openThread` | `openThread`; `t` | first statement |
| `xrAct` | `xrAct`; `a`, `o` | after its `track('ask', …)` |
| the single keys (`slKeys`, read by the window's `keydown` listener) | `slKeys`; `k`, the event | in the listener, where the key is acted on: the key is in the table, it is free (`slKeyFree`), it was kept from the page and tracked. A part that takes it stands in for `slKeys[k]()`. A new key joins the table from the piece's section (`if (NEXT) slKeys.w = …`) |
| `bdAct` | `bdAct`; `k`, `b`, and the selected frame `n` | after the frame is found (no frame: nothing) and its `track('board', …)`. Step 1's two lines further down stay |
| `pvPanels` | `pvPanels`; nothing | first statement |
| `pvDoThese` | `pvDoThese`; nothing | first statement, before its guard (nothing ticked, busy, a forwarded sign-in ended) and its word that something is being made |
| `versionsMenu` | `versionsMenu`; nothing | first statement |
| `applyView` | `applyView`; `id`, `keep` | after its `track('version', …)` |
| `saveVersion` | `saveVersion`; `over` | first statement |
| `pvSave` | `pvSave`; `st`, `vs` | first statement |
| `pvSaveCode` | `pvSaveCode`; `st` | first statement |
| `pvSaveVersion` | `pvSaveVersion`; `st`, `v`, `name` | first statement |
| `npSaveNode` | `npSaveNode`; `n` | first statement |
| `bdMenu` | `bdMenu`; `from`, `html`, `wire` | first statement |
| `sysAsk` | `sysAsk`; `text` | first statement, before its guard and its `track` |
| `sysLoad` | `sysLoad`; nothing | first statement |
| `sysPrompt` | `sysPrompt`; nothing | first statement |
| `fdHtml` | `fdHtml`; `F`, `{ edit, files, last }` | first statement. It returns markup: a part that takes the call returns a string |
| `startCard` | `startCard`; `html` | second statement: after the line that lets nothing but the gate be drawn once a forwarded sign-in has ended |
| `shotOf` | `shotOf`; `el`, `max`, `opts` | first statement |

Left for the piece that enters it first:

- `reply`: it is entered at several points (a request sent, a failure, a result, its end). The card's piece adds named seams there.
- `slKeys` itself is a table of arrows, with no statement to stand before: its seam is in the listener that reads it.

In forwarded mode a part minds `forwardedOut` as the old function does: the seams that are first statements stand before the old
function's own check.

## The stubs

A piece calls a function another piece owns. Until the owner lands, the function is a stub in the section “next: the stubs”: the name
and the arguments its builder gives it, doing today's thing. The owner replaces it in place, in that section, and never writes a
second copy. The stubs are declarations, so they exist before anything runs. Until its owner lands, each is called only by the pieces that meet it; the kit's `say`, `note` and `line` call `nxTell`, `nxNote` and `nxBarSay`.

| Stub | Owner | Meanwhile |
|---|---|---|
| `nxPanelOpen(why)`, `nxPanelClose(why)`, `nxPanelToggle()` | the card and the panel | landed: the panel opens and closes (“the card and the panel”, below) |
| `nxTell(t, o, ms)` | the card and the panel | landed: said in the comment's card; a toast with the switch off or with no comment |
| `nxFail(t, o)` | the card and the panel | landed: a failure in the comment's card, through `nxTell` |
| `nxBarSay(html, ms)` | the toolbar | a toast with the markup's words |
| `nxBarStand(key, o)`, `nxBarStandOff(key)` | the toolbar; saving gives the real states | a toast once for each key; off forgets the key |
| `nxNote(el, text, o)` | the boards' conversation (built there, for saving too) | built: a note beside the control that was pressed, in the page or in Stardust, for five seconds (`o.ms`) or until the next press; with no control in sight, over the toolbar; `true` when shown |
| `nxUndo()`, `nxRedo()` | the undo line | what Command-Z and Shift-Command-Z do today: Edit's own while a change is edited, else the open card's sliders; `true` when it was handled (Edit's own stack answers `true` with nothing to take back) |
| `nxUndoCard(t)` | the undo line | the last change of the card's part that is on is switched off; `true` when there was one |
| `nxWidth(w)` | width | built: the page at a phone's or a tablet's width (“width”, under “The pieces”); `true` when it then shows as asked, `false` where it cannot |
| `nxWhere()` | where you are | built: the address and the state as the screen says them (under “where you are”) |
| `nxStepOut(o)` | out and in | built: from a page to its board, in place (under “out and in”) |
| `nxStepIn(id, o)`, `nxBoardLeave()` | out and in | built: from a page's board into the page, in place; on a block's and the design system's board still today's link back, a load |
| `nxUnsaved()` | the boards' conversation | built: the open page's changes that are on and in no saved version, with no call, each `{ id, threadId, kind: 'change', on, page, title, part, at, thread }` (a new page's thread is not a part); what a board adds and what was saved lately: `nxProgress()` (under “the boards' conversation”) |
| `nxSayFor(threadId)` | the boards' conversation | built: returns the function that says a line (markup) in the card of the run whose thread this is: a line that ends with “…” is its live line, a result or a failure a line of its own, and all join the run's sentences; with no such card, today's toast |
| `nxFrameAct(n)` | the boards' conversation | built: `{ words, k, quiet: [{ words, k }] }` for a node of the board (`k`: the tool of the frame's own toolbar the button presses; `'full'`: it steps into the frame), or `null` when the frame has no action in words |
| `nxLabel(n, el)` | the boards' conversation | built: the row above a frame, drawn (the seam in `bdLabel`); `el` is the frame's node, its own when left out |
| `nxGoPage(path)` | the first of just ask and the site as found | on a board the page's frame is selected; at full size the page is loaded |
| `nxMove(m)` | just ask | refuses in words; `false` |
| `nxSysSave(id)` | roll-out and save | built: “Save for the developers”: today's push (`dsPush`), said in the design's card; a promise of `{ saved, branch, pr }`, `{ cancelled }` when the save card said no, or `{ error }`; `null` when it did not start (a save, a roll-out or a change under way; a design that moved on). With the switch off: today's push through the window |

The add-ons' kit has three calls that go through them: `kit.say(threadId, o, ms)` (`nxTell`), `kit.note(el, words)` (`nxNote`) and
`kit.line(html, ms)` (`nxBarSay`). With the switch off each is today's toast.

For tests, a part of `window.__slNext` that is not built yet is not there: a driver reads `window.__slNext.panel?.() ?? null`.
`window.__slNext.seam(name, fn)` adds a part from the page, as `nxOn` does; the smoke's step on the seam list uses it.

## The sections

| Section | Holds | Since |
|---|---|---|
| next: the ground | `nxRefuse`, `NX`, `window.__slNext`, `NX_CSS` and the statement that adopts it as the shadow root's third sheet, `NX_PAGE_CSS` | step 0 |
| next: the one ask | `NX.ask`; `nxAskWhere`, `nxAskSync`, `nxAskTick`, `nxAskLeave`; `nxAskEl`, `nxAskWords`; `nxAskPlace`, `nxAskUnder`; `nxAskGone`; `nxAskSend`, `nxAskAnswer`, `nxAskHere`, `nxAskBack`, `nxAskNote`; `nxAskAsked`, `nxAskQ`; `nxAskForm`, `nxAskFormOff`; `nxAskFocus`; `nxAskAt`, `nxAskLevel`, `nxAskThread`, `nxAskGo`, `nxAskTool`; `nxAskAdd`, `nxAskDrop`, `nxAskOver`; `nxAskReachT`, `nxAskReachRows`, `nxAskCount`; `nxAskRunSays`; `nxAskKeep`; `nxPathPlace`; `window.__slNext.ask`; the observers, the two listeners that close a list and the one that keeps a double-click in the ask for its field. Its rules are in `NX_CSS`, under “step 1: the one ask” | step 1 |
| next: the stubs | the stubs of the table above, `window.__slNext.seam` | the seam list |
| one section for each piece, named as under “The pieces” below | empty until its piece lands; a comment of the same name in `NX_CSS` and in `NX_PAGE_CSS` marks the place of its rules | the seam list |

## The seams

| Where | The line | Since |
|---|---|---|
| `start(O)`, beside `MODE` | `let nxRefused`, `const NEXT = …` | step 0 |
| the `start` event | `ui: NEXT ? 'next' : 'now'` | step 0 |
| where the host is made, and `setTheme` | `data-ui`, the class `sl-nx`, the theme's class | step 0 |
| where the save card is framed | `&ui=next` | step 0 |
| `canvasMount` | `#sl-nx-css`, right after `#sl-cv-css` | step 0 |
| `addonKit` | `next: NEXT` | step 0 |
| `boot`, at `identify`'s refusal of someone signed out and after `off` is read | start again when the server says no (`nxRefuse`, in the section); forget a refusal the server took back | step 0 |
| `window.__stardustLive` | `ui` | step 0 |
| `xrAskBar`, first statement | `if (NEXT) return nxAskFocus(o);` (⌘K, the empty new block's board, the usage data's prompt, the menu's row, the toolbar's button) | step 1 |
| `xrAskBarScope`, first statement | `if (NEXT) return nxAskTick();` (the runs refresh the ask where they refresh the bar) | step 1 |
| `bdSelect` | `if (XR?.bar \|\| NEXT) xrAskBarScope();` (a board's selection: with no Ask bar the call would not be made) | step 1 |
| `xrPin`, first statement | `if (NEXT) return nxAskAt(n, x, y);` (the click on a part) | step 1 |
| `xrLevel`, first statement | `if (NEXT) return nxAskLevel(x);` (the outline chip's ↑ ↓) | step 1 |
| `xrDismiss`, first statement | `if (NEXT) nxAskLet();` (the ask comes back above the toolbar when a part is let go; from step 2 the words typed at a part that has a card first go to that card's field) | step 1, step 2 |
| `xrHover`, last statement | `if (NEXT) nxPathPlace(n); else xrAt(XR.ghost, XR.mx + 14, XR.my + 18);` (the path's place) | step 1 |
| `onClick`, before the shift-click line | `if (NEXT && e.shiftKey && nxAskAdd(el)) { hover = null; return; }` (a second part before any comment exists) | step 1 |
| `xrQuestion`, first statement | `if (NEXT) return nxQuestion(q, pick, anchor);` (the question is drawn in a card; `nxQuestion` notes where it was asked, as step 1's `nxAskAsked` did here) | step 1, step 2 |
| `askHere`, first statement | `if (NEXT) return nxAskHere(v, refs, { reach, assumed });` (a failure stays in the ask) | step 1 |
| `fsugLoad`, first statement | `if (NEXT) return;` (no call to `suggest`) | step 1 |
| `inTuner`, in its condition | `\|\| (NEXT && n?.localName === 'textarea' && !n.value && !!n.closest?.('.nx-ask'))` (⌘Z in an empty ask is the sliders') | step 1 |
| `bdAct`, the Ask menu's callback, after the menu closes | `if (NEXT && m !== 'block') return nxAskFocus({ start: m, name: n.name });` (the menu's choice is about the frame: the open card closes, and its words reach the ask above the toolbar) | step 1 |
| `bdAct`, a line of its own before today's line for the frame's Ask tool | `if (NEXT && k === 'ask') return nxAskFocus({ start: 'ask', name: n.name });` (the frame's Ask tool is about the frame: the open card closes, and the cursor is in the ask above the toolbar) | step 1 |
| `render`, first statement | `if (NEXT) nxAskTick();` (the ask follows every change of what is open) | step 1 |
| the window's `pointerdown` listener that dismisses the ask card (a press elsewhere in Stardust) | `if (p.some(ours) && !(NEXT && nxAskKeep(p))) xrDismiss();` (a press in the references opened for the ask at a part does not let the part go) | step 1 |

## The tests

`npm run smoke:next` in `test/smoke` runs the overlay with the switch on, on a server of its own with `SL_ON=next`. It reads the colours
as they are drawn, in both themes and on a board, and sweeps every piece it opens for words in the colour of their own ground. From
step 1 it also holds the ask's rules: where it is at rest, while pointing, at a part and in a card; that there is exactly one, and none
of today's three places to type; that a still page asks for next to no sync and draws none; that attach is first on the row and an
add-on's tool comes right after it, at a part and in its card; that a press on it at a part makes the comment and calls the add-on's
hand-off with no model call; that a file that cannot be read is said in the ask and raises no toast; that a question is answered
only where it was asked; that a double-click on a typed word keeps the ask and the words; that a comment that cannot be saved keeps
the words, sent from a part and in its card; that a click on the part of an open, empty comment keeps the comment; that the ask
comes back above the toolbar with its words when its part leaves the page; that on a board a frame's Ask tool and the Ask menu's
choices are about the frame, whatever card is open.
`npm run smoke:forwarded` runs both ways (`E2E_UI=next`): its steps reach the ask, the ask at a part, the references and Edit through
helpers that know both interfaces. `packages/figma/test/ui.test.mjs` holds the Figma button's part: the same button whatever
`partTools` is given, and the hand-off lighting the one on the ask.
`packages/extension/test/ui.test.mjs` holds the build's and the options page's part. `packages/server/test/seams.test.mjs` holds the
not-ready list.

From the seam list on, the smoke takes each piece's steps from a file of its own, `test/smoke/next.d/NN-<piece>.mjs` (its `README.md`
says how). `02-seams.mjs` holds the seam list's rule: a part added to an old function is reached, today's code runs when it passes,
and does not when it takes the call.

## The pieces

Each piece writes under its own heading, and nowhere else in this document: the parts it added with `nxOn`, the lines it added to old
functions, what its section holds, the stubs it replaced, what it added to `window.__slNext`, its tests. Its section in `overlay.js`
is `/* ---------- next: <the heading> ---------- */`, and its rules stand under `/* next: <the heading> */` in `NX_CSS` and in
`NX_PAGE_CSS`. New code is written one statement a line, between the piece's comment and the empty line under it.

### the card and the panel (`next-02b-card`)

A comment is a card, the twin of its part. The part wears a tag (its number, its icon, its name, then a word for its state) and the
card's head is the same tag, drawn by the same function. The cards live in one panel on the right: newest last, the selected part's
card open, the others folded to two lines. A part whose card is not open wears only its number. Everything a request says back is
said inside its card: the answer in parts, a question, what a check found, a failure, the requests that wait. The panel opens when
a request is sent, by the Comments button and by C. It closes by its cross, that button and C. Nothing else opens or closes it.
Today's column of cards, the question card and the numbered pins are not drawn.

**The parts it adds with `nxOn`**

| Name | Kind | Given | The part |
|---|---|---|---|
| `render` | a call one part takes over | `dk` | `nxRender`: it empties today's column, draws the list, the panel, the waiting requests and the marks, then what `render` does after its cards (the handles, the reach's outline, the add-ons' marks). It ends with `nxEach('drawn', dk)`, also when Stardust is hidden |
| `openThread` | a call one part takes over | `t` | `nxOpen(t)`: that card is the open one. The panel stays as it is |
| `reply:sent` | an event | `t, mine, opts` | a comparison ends; a failure, a result and a small line the card was told go; the card's work starts again; the panel opens. Not for a review (`opts.review`), not for a request that waited (`opts.waited`), not for the docked conversation |
| `reply:asked` | an event | `t, text, refs` | a question is about to be asked for a comment's first request: `nxQuestion` then draws it in that comment's card, with the request's words in their box |
| `reply:line` | an event | `t, s, step` | a label that ends with … joins the steps of the folded work |
| `reply:failed` | a call one part takes over | `t, ev` | `nxTell(t, { failed: ev.message }, 6000)`: the failure is in the card, and today's toast is not raised |
| `reply:before` | an event | `t, entry` | `nxSnap`: what the page has is read before a change goes on. Also at the check's repair |
| `reply:after` | an event | `t, entry` | `nxValues`: what the page has now; the lines are kept with the entry |
| `reply:end` | an event | `t` | the lines posted while the request ran are posted once more; then the next request that waits for the card is sent |

A part on `reply:before` or `reply:after` never throws into `reply`: whatever goes wrong while the page is read, the change still
goes on the page.

**The lines it adds to today's code**

| Where | The line |
|---|---|
| `xrQuestion`, first statement | `if (NEXT) return nxQuestion(q, pick, anchor);` (step 1's line there called `nxAskAsked`; `nxQuestion` calls it) |
| `xrDismiss`, first statement | `if (NEXT) nxAskLet();` (step 1's line there called `nxAskTick`; `nxAskLet` calls it, after the words typed at a part that has a card went to that card's field) |
| `reply`, where the designer's entry is pushed | `if (NEXT) nxEach('reply:sent', t, mine, opts);` before the draw |
| `reply`, where a question is asked for a comment's first request | `if (NEXT) nxEach('reply:asked', t, text, refs);` before `xrQuestion` |
| `reply`, its `line` | `if (NEXT) nxEach('reply:line', t, s, step);` and the live line's selector gains `, .nx-live` (so does the step's clock) |
| `reply`, the stream's `error` | `if (!NEXT \|\| nxSeam('reply:failed', t, ev) === undefined) toast(ev.message, 6000);` |
| `reply`, the result, and `verify`, the repair | `if (NEXT) nxEach('reply:before', t, …);` before the changes it replaces come off, `if (NEXT) nxEach('reply:after', t, …);` right after `applyPatch` |
| `reply`, the stream's `design` event | `dsSay(ev, t)`: the design system's line is said with the comment |
| `reply`, its end | `if (NEXT) nxEach('reply:end', t); else if (…) toast('A thread has an answer', 2500);` |
| `scopeMarks` | `const lit = NEXT ? [] : S.threads.filter(…)`: the tag and its outline mark the open card's part; the reach's outline and the add-ons' `marks` hook run as today |
| `setCm` | `if (!NEXT && !S.select && !S.comments) { … }`: turning pointing off no longer closes the open card |
| the Comments button | `$('.cmt').onclick = () => (NEXT ? nxPanelToggle() : setCm('comments', !S.comments));` (the key C calls this click) |
| the single keys' guard, `slKeyFree` | `(NEXT \|\| !XR?.q)`: a question waits in a card and does not hold V, C, B and D |
| `captureScreen`, `takeBg`, `bdRoom` | each list of our pieces gains `.nx-panel` (a picture names it “panel”; “a card is shown” and a board's Fit also mean `.nx-panel.open`) |
| `tnBox`, `tnhSync` | `&& !S.cmp`: no handles while a card shows its part as it was |
| the `pagehide` listener, `resume` | the kept state gains `nx: nxKept()` (the panel open or closed, the requests that wait) and `nxResume(u.nx)` brings it back |
| 15 toasts (the table below) | each `toast(…)` is `nxTell(t, …)` |
| `memAsk` | the taste answer that was not kept is said in the taste question's card: `nxTell(r?.error ? nxOwn('taste') : null, …, 3500)`; the other two answers stay toasts |

**Step 1's section, changed in place.** `nxAskOpen`, `nxAskWhere` (with the panel open and no card open the ask is the panel's
foot; a start card on the toolbar takes the ask away there too, the open card's ask stays), `nxAskAsked`, `nxAskWords` (“Ask for
another change…”, “Type to queue the next request…” while the card works), `nxAskEl`'s `draw` (the field stays open while the
card works; it is off only during a board's run, whose send is Stop), `nxAskSync`, `nxAskPlace`, `nxAskSend` (a request sent while
the card works waits: `nxWaitAdd`; a question with no part is asked with its request: `NX.asking`), `nxAskAnswer`, `nxAskHere`
(a request that did not go is a failure in its comment's card once the comment exists), `nxAskAt`, `nxAskGo`, `nxAskTool`,
`nxAskLeave`, `window.__slNext.ask` (`at` is `'panel'` for an ask inside the panel).

**The section** `next: the card and the panel` holds:

- The state: `NX.panel` (`open`, `day`, `menu` and its nodes), `NX.cmp` and `NX.cmpOff` (the card being compared and the changes
  taken off meanwhile; `S.cmp` mirrors it for the handles), `NX.q` (a question waiting, by comment, or `page`, or `taste`),
  `NX.fail`, `NX.wait` (the requests that wait, by comment), `NX.said`, `NX.told`, `NX.live` (one small line, a result and a line
  of work a card was told), `NX.work` and `NX.workOpen` (the latest work of a card, in this tab), `NX.vals` and `NX.snaps` (the
  value lines measured in this tab), `NX.own` and `NX.ownOpen` (the cards kept in the overlay only), `NX.held`, `NX.asking`,
  `NX.taste`, `NX.more`, `NX.confirm`, `NX.drain`, `NX.cardRedo`, `NX.mk` (the marks).
- The tag: `nxName`, `nxNumber` (the card's place among the page's own request cards, oldest first; worked out, never stored),
  `nxPart`, `nxParts`, `nxWord` (“waiting for you”, “1 found”, “as it was”, “did not go”), `nxKind`, `nxTagHtml`.
- The marks: `nxMarks`, `nxMarksTick`, `nxEdge`. Nothing is drawn over a frame of a board, and none for a card of the overlay's own.
- The panel: `nxPanel`, `nxList`, `nxPanelSync`, `nxPanelTitle`, `nxPanelFit`, `nxWaitSync`, `nxByDay` and `nxDayHtml` (the list
  by day behind the clock: every card, the ones that are done with too, with “Bring back”), `nxTitleMenu` (behind the title: this
  page, and the changes of this site that reach beyond a page, from `S.site`), `nxKept`, `nxResume`.
- The card: `nxCard`, `nxCardKey`, `nxFoldHtml`, `nxOpenHtml`, `nxOpen`, `nxFold`, `nxCardWire`, `nxCardAct`. A card is a
  persistent node registered in `cardNodes`, built again when its key changes and never during a slider gesture. It keeps today's
  field (`.reply textarea`, not drawn) for the words typed for it. A button pressed by the keyboard keeps the cursor when the card
  is built again.
- The answer in parts: `nxAnswerOf`, `nxAnswer`, `nxLines`, `nxGrey`, `nxSliders`, `nxEmbeds`, `nxSuggest`, `nxRequests`,
  `nxWorkOf`, `nxWorkLine`, `nxTold`.
- What needs the person: `nxNeed` (a question, a failure, a finding, a second voice), `nxQuestionHtml`, `nxFailHtml`, `nxFinding`,
  `nxFailOf`, `nxNoAnswer`. At most one filled button in a card: when two things ask for one, the older keeps it and the other
  waits folded to one line.
- A question: `nxQuestion(q, pick, anchor)`, `nxPick`, `nxSkip`, `nxTasteAsk`. It sets `XR.q`, `XR.qPick` and `XR.qOpts` as
  today's question card does, so a typed answer (`askTyped`) and the taste question's own guard hold. `XR.q` is an object whose
  `remove()` takes the question out of its card. A question with no part has a card of its own, tagged with the page's name and
  kept in the overlay only; the panel opens for it, since a request was sent. The taste question has a card of its own tagged
  “Your taste”, the last of the list, with no number. It never opens the panel: it is kept until the panel is open.
- The cards of the overlay's own: `nxOwn`, `nxPage`, `nxOwnTidy`, `nxOwnDrop`.
- A failure: `nxAgain` (“Send again”), `nxWordsBack` (“Change the words”), `nxFailReq`, `nxAskPut`. A request with no answer and
  nothing at work on it reads “No answer came.”, also after a reload (at full size, on a plain comment).
- The requests that wait: `nxWaitAdd(t, text, refs)`, `nxDrain(t)`, `nxDrainIdle`. They are sent one by one when the work ends,
  and stay waiting while the card holds a failure or a question.
- “more”: `nxDone(t, on)` (“Done with this” and “Bring back”: `thread/resolve`, after `keepLive`), Delete with its question in the
  card (`deleteThread`).
- The value lines: `nxSnap`, `nxValues`, `nxValuesPost`, `nxValuesAgain`, `nxDecls`, `nxShort`, `nxRead`.
- Undo and Compare: `nxCardUndo`, `nxRedoable`, `nxCompare`, `nxCompareEnd`, `nxReport`, `nxReportSync`, `nxAskHas`, `nxAskLet`,
  `nxSelect`. The card's Undo is the undo line's `nxUndoCard(t)`. Its button says Redo, and calls `nxRedo()`, only while the step
  taken back last is this card's. A comparison ends when it is pressed again, when another card opens, when the panel closes,
  when a request is sent and when its card is gone. No sliders are drawn while it is lit.
- The draw: `nxRender`.

**The stubs it replaced**, in the section “next: the stubs”: `nxPanelOpen(why)`, `nxPanelClose(why)`, `nxPanelToggle()`,
`nxTell(t, o, ms)`, `nxFail(t, o)`. `nxDrawnStub` is gone: the card's draw ends with `nxEach('drawn', dk)`.

**`nxTell(t, o, ms)`** says something in a comment's card, where it stays. `o` is:

- a string, or `{ note, lead, under }`: one small line. `lead` is said before the words, in the card only (“Not kept: …”).
  `under: 'sliders'` puts the line under the sliders; a line told while a finding is shown stands under the finding;
- `{ work }`: a line of work. It joins the steps of the folded work, and is the card's live line while nothing else works on the
  card, for `ms` when given. `{ work: '' }` ends it;
- `{ did, lines, note }`: a result;
- `{ failed }`: a failure. Its words, or `{ what, why, now, again }`. Beside it `text` and `refs` (the request to send again) or
  `again` (a function that tries again: the card then offers “Try again”);
- `{ held }`: words the comment already holds. Nothing more is drawn.

With the switch off, or with no comment, it is today's toast: the same words, for `ms`. `track('said', { where: 'card', text })`
keeps what the toast's tracking gave. `kit.say(threadId, o, ms)` is the same call for add-ons.

| Toast (of today's code) | With the switch on |
|---|---|
| `askHere`: “The request did not go: … Your words are in the card: send them again.” | never reached: `nxAskHere` says the failure in the comment's card |
| `toolAct`: “… is not part of this Stardust.”, “… opens from a computer …”, “… works on a part of the page …” | the answer of the request's card; with no part, of a card tagged with the page's name, kept in the overlay only |
| `toolAct`: the tool's own error | the card's failure, with “Try again” |
| `askSaid`: “Making a changed page. Assumed: …” | a toast still: it fires when a run starts on a board, and a run has no card until the boards' conversation |
| `deleteThread`: the server's error | the card stays, with “Not deleted: …” |
| `saveDraft`: “Could not save the comment”, “Stardust did not answer in 20 seconds” | the card's failure; the words are in the ask again |
| `reply`: the stream's error | the card's failure |
| `reply`: “A thread has an answer” | nothing: the part's number says it |
| `verify`: the repair's error | one small line under the finding |
| `use`: its two errors | one small line (nothing calls `use` from a card today) |
| `setShown`: the server's error | “Not kept: …” |
| `tnKeep`: the server's error | “Not kept: …”, under the sliders |
| `dsSay`: a new block made where the design system was not read | nothing: the comment holds the sentence |
| `dsSay`: “Following this site's design system (…).” | one line of the card's folded work |

**What is stored.** A comment becomes a card with no migration. An entry of Stardust's may carry `did` (what was done, 2 to 6
words), `values` (the value lines, up to 12 of 120 characters, measured by the overlay) and `over` (the model's count of words
when the note was cut to 20). “Leave it” adds one entry `{ author: 'stardust', kind: 'left', text: 'Left as it is.' }` through
`thread/add`; it is never drawn. The route `proposal/values` (`{ threadId, entryId, proposalId, lines }`) keeps an entry's lines.
A value line is the label, a no-break space, the value before, ` → `, the value after. Everything a card draws that came from
the model, the page, the server or the person goes through `esc(`.

**For add-ons.** The hooks are called at the same moments: `card(el, thread)` with the new card's element (`.nx-card`; the open one
is `.nx-card.open`), `entry` for each entry (the card shows what it returns, and shows no face, no name and no time), `entryKey`,
`toggle` in the folded card, `marks`, `keep`, `handoff`, and the others where today's code calls them. `partTools(part, comment)`
fills the ask's line wherever the ask has a part; `tools(thread)` is not called. An entry an add-on draws is no request of the
card. `kit.say` says a line of work, a result or a failure in a comment's card.

**`window.__slNext`** gains `panel()` (`{ open, shown, title, day, days, menu, waiting, cards }`; a card: `id`, `own`, `tag`, `n`,
`open`, `kind` (`working`, `question`, `failure`, `finding`, `change`, `plain`), `did`, `bold`, `values`, `more`, `note`, `grey`,
`greys`, `options`, `buttons` (`{ words, filled }`), `waiting`, `question`, `need`, `said`, `told`, `menu`, `confirm`, `requests`,
`live`, `work`, `count`, `line`, `sliders`) and `marks()` (`[{ id, tag, n, quiet, seen, edge }]`: what the parts wear).

**Tests.** `test/smoke/next.d/02b-card.mjs`, 16 steps: a change and its card; Undo and Compare; the note's cap; with the panel
closed, the number on the part and the report at the part; the page as it is; Fit clear of the panel; a question in its card; a
failure in its card; a request that waits; a finding, across a reload, and Leave it; more, the list by day and Bring back; the
menu behind the title and the taste question; what an add-on says, a start card on the toolbar, words typed at a part; a tool that is not here, a request with no answer and a
switch the server does not keep; no marks
on a node; and, with the switch off, the same words as today's toasts. `packages/figma/test/ui.test.mjs` holds the Figma add-on's
part: its entry with no face in the new interface and as it was with it off, and its words about a comment through `kit.say`.

### the toolbar (`next-03a-toolbar`)

Not built yet.

### width (`next-03b-width`)

The page at a phone's or a tablet's width, at full size. It is a still: the open page as it stands, with its changes, written as a
document (`nxSnapPage`, made the way `bdSnapHtml` makes one of a page's frame) and drawn by `bdStill` in a frame 390 or 768 px wide,
on a ground that covers the page, its name above it (“Phone · 390 px wide · a picture”). The site's styles lay it out again at that
width. No script of the site runs for it: the frame runs none, and the copy of the page is made in a document of its own, so no
picture is asked for again in the page and no `onload` or `onerror` of the page runs again. A layout a script makes does not follow
the width; the name says “a picture” and its tooltip says why. Nothing in it can be pointed at. `bdStill`, `bdCss` and `bdSnapHtml`
are used as they are.

- The stub replaced, in “next: the stubs”: `nxWidth(w)`. `w` is `'phone'` or `'tablet'` (or `390`, `768`); `'desktop'` or `null`
  leaves the view. It answers `true` when the page then shows as asked, `false` where it cannot. `nxWidthWhyNot(w)` has the words
  for each case: a word that is no width, a board, Stardust hidden, the sign-in gate, a wall's frame, the switch off.
- The section “next: width” holds `NX_WIDTHS`, `NX.width`; `nxWidthOf`, `nxWidthName`, `nxWidthSays`, `nxWidthWhyNot`; `nxSnapPage`;
  `nxWidthPath`, `nxWidthIn`, `nxWidthAt`, `nxWidthPlace`; `nxWidthSettle`, `nxWidthSwap`, `nxWidthDraw`, `nxWidthAsk`;
  `nxWidthAfter`; `nxWidthShow`, `nxWidthOff`; `nxWidthTick`; `nxWidthMenu`; one listener for Escape. Its rules are under
  “next: width” in `NX_CSS`; `NX_PAGE_CSS` has none (the view is not for boards).
- Added with `nxOn`: one part on `drawn`. The view is left where it cannot show, and a change that just landed is in the still at once.
- One line in an old function: `grab` (the picture of the tab, for `captureScreen` and `takeBg`), first statement,
  `if (NEXT && NX.width?.w) return null;`. While a width shows, a picture of the tab would be a picture of the view, so none goes
  with a request and none is kept as the page's. A request then goes as it does without the extension.
- Called as they are: `bdStill`, `bdCss`, `pvHold` (the still's screen-height units are held at one screen of the device: 844 px
  for the phone, 1024 px for the tablet), `openMenu`, `closeMenu`, `nxAskGone`, `xrDismiss`, `nxBarSay`. Read: `patchedAt`, which
  `applyPatch` and `removePatch` set.
- What the still keeps of the page: the head's stylesheets and styles, the changes' styles, the rules a script wrote into a `style`
  element that has no text, and what the page wrote on its `html` and `body` elements. What it leaves out of the body: scripts,
  `noscript`, frames, `object`, `embed`, a `link` that is no stylesheet, Stardust's own pieces. A `video` or an `audio` does not
  start and is not asked for (`preload="none"`). In a still narrower than 900 px a header's menu that the site's script opened for
  a desktop is closed (`header nav[aria-expanded]`), as that script leaves it there.
- It opens where the person is on the page: a part that was in the window's upper half (the smallest under a few points) is as far
  from the window's top in the view as it was on the page. At the page's top the view starts at its top.
- It does not wait for every picture. The first still shows at once and gets its height, its held units and its place as soon as
  its parts and its styles are there. A still made again takes the place of the one before when it is drawn, or after four seconds
  as it is.
- It is made again when a change lands or is taken off while it shows, and once more 1.6 s later for what a change's script did.
  One still is made at a time, and at most one every 150 ms.
- How it is left: Escape; `nxWidth(null)`; “As wide as the window” in its menu; Stardust hidden; a board; the sign-in gate. Escape
  goes to what is nearer first: a field of Stardust's that has the cursor, a menu, the references, a start card, the first-time
  card, a dialog, the memory view, Edit. Then the view, then an open part, then Stardust. A part that was pointed at is let go when
  the view comes, and the ask is above the toolbar again with its words. An open card stays.
- The view takes the focus when it comes, unless the cursor is in a field of Stardust's: Page Down, Space and End scroll the view,
  and Tab starts from it.
- The view never draws inside a draw: leaving and coming ask for the next draw (`nxWidthAfter`).
- For the toolbar's place (the toolbar's piece): a press calls `nxWidthMenu(button)`, which opens “As wide as the window”,
  “Tablet · 768 px wide”, “Phone · 390 px wide” with `openMenu`, the one that shows ticked. The place is lit while `NX.width?.w`
  holds a width (read with `?.`: this section runs after the toolbar's). The line of words is `nxWidthSays()` (“Phone · 390 wide”,
  “Tablet · 768 wide”, or nothing). Where `nxWidthWhyNot()` answers words the place is drawn off, with those words in its tooltip.
  The view keeps to the room the panel leaves through `--nx-room` on the host.
- Tracked: `width`, with `w` (390, 768, or 0 when it is left).
- `window.__slNext.width()` answers `{ w, name, line, h, stills, why }`: the width that shows or `null`, the frame's name, the
  toolbar's line, the frame's height, the stills made for this view, why it cannot show here. `width.show(w)` is `nxWidth(w)`;
  `width.why(w)` is `nxWidthWhyNot(w)`; `width.menu()` is the place pressed.
- Tests: `test/smoke/next.d/03-width.mjs`, four steps. A phone's width shows the page in one column with a change that is on, as tall
  as the page, with a part 1.2 screens tall held at 1.2 of a phone's screen, also while a picture has not come; no script, no
  object, embed or link, the film not started, the rules a script wrote kept; the view has the focus; the pointer names no part
  and a click follows no link. A change of styles and one of the page's parts land and leave while it shows; thirteen changes in a
  row make few stills; a still whose picture does not come shows after four seconds; the page's own pictures are loaded once and
  their handlers run once. A tablet's width. The menu's three rows. Escape closes the menu first, then the view, and Stardust
  stays open; from the ask it is the field's first. With the page scrolled, a part keeps its place. Hidden, it is left. Not on a
  board. Not held by the smoke: the line in `grab` (it needs the extension).

### the first-time card (`next-03c-first-time`)

One card in place of the first-run tour and of the first-use line: the first time Stardust opens for a person, once. It comes by
itself 1.4 s after a start, as the tour did, and is the only thing that does. It never comes in an automated browser, on a phone, on
a board, in a wall's tile, in Save mode, behind the sign-in gate, while a menu, the references or a card is docked on the toolbar,
while a question of Stardust's or a run's card is shown, or once the person is at work (a part chosen, the cursor in a field of
Stardust's). It stands above the ask when the ask is above the
toolbar, else above the toolbar, 12 px above and centred. It goes at the first thing the person does (Start, Escape, a press outside
it, a single key of Stardust's, a key in the ask, Enter or Space on a button of Stardust's) and is marked seen then. Tab is not such
a key: it is how Start is reached from the keyboard. The mark: `localStorage['sl:first']` on the site, and with the
extension its flag `firstSeen` for every site. Taken away by what is not the person's doing (the gate, a card coming to the toolbar,
a question of Stardust's or a run's card coming, the toolbar switched off by a redesign run's split) it is not marked and comes at
the next start. Where there is no extension and no name yet it has one field, “Your first name”; a
name given is kept as today's form keeps it, with its toast; left empty, the person is “You”. The field takes the cursor only
when nothing of the page has it.

The lines added to old functions (plain form: only this piece enters them):

| Where | The line |
|---|---|
| `tourStart`, first statement | `if (NEXT) return;` (the tour never starts with the switch on, from anywhere) |
| `maybeTour`, first statement | `if (NEXT) return nxFirst();` (each start, once the sign-in is done) |
| `askName`, first statement | `if (NEXT) return Promise.resolve('');` (boot does not wait for a name: the card asks it) |
| `firstUse`, after `setCm('select', true);` | `if (NEXT) return;` (pointing is turned on as today, and the first-use line is not drawn). The toolbar's piece moves this to the first statement with its own rule for pointing at a start |

The parts, all three passing the call on:

| Seam | The part |
|---|---|
| `slKeys` | `nxFirstKeys`: the card goes, marked, and the key does what it does. **This one part stands first in the list, on purpose**, against rule 1 above: it is put there with `NXS.slKeys.unshift(…)`, not with `nxOn`. The key cannot be heard by a listener (today's stops the event at once), and a part in file order would stand behind every piece whose part takes these keys. It always passes the call on, so standing first changes nothing for the others, and no piece has to remember the card |
| `startCard` | with `nxOn`: a card coming to the toolbar takes the first-time card away, not marked (the sign-in gate's card comes this way too) |
| `drawn` | with `nxOn`: the card never stays over the gate or a toolbar that was switched off (not marked), nor while Stardust is hidden, Save mode is on or a board is up (marked) |

The section “next: the first-time card” holds `NX.first`; `nxFirst`, `nxFirstCome`, `nxFirstMay`; `nxFirstSeen`, `nxFirstMark`;
`nxFirstShow`, `nxFirstPlace`, `nxFirstName`, `nxFirstAway(done, by)`; `nxFirstKey`, `nxFirstPress` (the window's two listeners,
there only while the card is shown); `nxFirstKeys` and the two other parts; `window.__slNext.first`. Its rules are under “next: the first-time card” in
`NX_CSS`, with one rule that takes “Take the tour” out of today's menu while the switch is on. No stub is replaced. Tracked: `first`
with `step` (`shown`, `start` or `away`) and `by` (how it went).

The extension: the background answers one more message of the bridge, `{ first: 'get' | 'done' }` with `{ seen }` (`'done'` sets
`firstSeen` in `chrome.storage.local`), beside the tour's. No new permission. An extension that does not know the message answers an
error, and the overlay goes by the site's own mark.

For tests, `window.__slNext.first`: `on` (the card is shown); `show()` (what a start does once its wait is over, without the check
for an automated browser: a promise of whether the card came, so `false` once it was seen, on a board, or while Stardust is hidden);
`away()` (taken away, not marked); `keysFirst` (its part is the first of the parts on the single keys).
`test/smoke/next.d/03c-first-time.mjs` holds its rules: its words and its place, once, what takes it away and what marks it, Tab
reaching Start, Enter on a button taking the card away before a menu opens, a single key taking it away when another part takes
the key, a question taking its place, Escape closing it alone, the name's field, the tour and the first-use line kept away with the switch on,
and both of them and the toolbar's name form as today with the switch off. In `test/smoke/forwarded.mjs` the step “the gate closes
Ask, toast and tour …” starts the first-time card where it started the tour when it runs with `E2E_UI=next`, and reads that the
gate takes it away.

Until the pieces around it land: the first row reads “Say what you want in your own words, above the toolbar” (just ask gives it its
full words: “in your own words: Stardust finds the place, shows it, and does it”); the card stands over today's toolbar, and follows
`bar` to the new one.

### the undo line (`next-04c-undo-line`)

One line of undo for the page. Every step is on it, whatever made it: a change by request, a slider, a handle, words typed in place,
a dropped picture, the person's own switch on a change, a version opened. ⌘Z takes the last step back, on whichever part, and says
what and where; ⇧⌘Z puts it back; a card's Undo takes back its own part's last step and leaves the other parts as they are. The
line orders. What existed keeps doing the work: a gesture is taken back by its comment's own stack (`tnUndo`), a change by its
switch (`setShown`), a version by opening the one that was open before (`applyView`). Nothing of the line is stored.

**The section** `next: the undo line` holds:

- The state: `NX.line` (the steps, in time order), `NX.redo` (the steps taken back), `NX.lineMarks` (the saved versions),
  `NX.lineKnown` (the changes the line has seen, each on or off).
- A step: `{ id, at, kind, tid, tag, say, undo, redo }`. `kind` is `change`, `hand`, `shown` or `version`; `tid` the card's thread
  (none for a version); `tag` the part's name; `say` what the step did in a few words.
- `nxStep(step)`: a new step joins the line. It empties the redo side of the line and of every comment's stack.
- `nxHandStep(t, sc)`: a gesture ended. Its step holds the group that `tnScrubOff` just put on the comment's stack. It writes `by`
  on the gesture's sliders: `page` for a handle, words typed in place and a dropped picture, `card` otherwise.
- `nxLineAdopt()`: every other change is adopted, not announced. At each draw the changes of this page's comments are read. One
  that is on and that the line does not know becomes a `change` step, at its entry's time: a reply's answer, a repair after a
  check, a change an add-on brings, and each change that is on after a reload, in the order they were made. One the line knows
  that the person switched off or on becomes a `shown` step. Not a step: what a running request, a running gesture or an opening
  version switches; a change that a new one took the place of; a change that is off the page for a moment while it is checked; a
  change by hand whose sliders are all back at their start; a block or a look made on a board.
- A change that took the place of earlier ones (`proposal.replaces`): its step keeps their ids. Taken back, it goes off and they
  come back on in one call, tuning included; put back, they go off again. The gestures made on the earlier ones leave the line
  and their comment's stack when the new change lands (`nxLineRetire`).
- `nxStepOk(step, back)`: a step is checked before it runs. A gesture's group must be on top of its comment's stack and its sliders
  still there; a change must exist and stand as the step left it; a version's step must stand on the version it opened. A step that
  fails leaves the line (`nxLineDrop`; a gesture's step takes its comment's other gestures and its stack with it) and the one before
  it is tried.
- `nxUndo()`, `nxRedo()`, `nxUndoCard(t)`: declared among the stubs, where they stood. Each answers a promise of `true` when the
  page followed, whatever the server then answered, and of `false` when there was nothing to move or the page did not follow.
  They run one at a time, in the order asked (`nxLineQueue`): a step that waits for the server ends before the next is chosen.
  The server is given 4 seconds to hear a step (`nxLineHeard`): a post that stalls does not hold the steps after it, and one that
  fails does not undo what the page did (as with today's Show switch, a reload then shows what the server holds).
- A step that passed its check and still did not move the page (`nxLineStays`): a version that could not be opened stays where
  it was, on the line or on the redo side, and the line says “Could not open “…”: nothing was taken back”; the same key tries
  again. Any other step leaves the line.
- `nxLineView(from, to)`: a version was opened. One `version` step, whatever it switched. `from` is what taking it back opens: the
  Unsaved entry when the work in progress was kept as one. `nxLineMark(view)`: a version was saved; a mark after the last step.
  Undo never takes a mark back.
- `nxLineSay(step, back)`: the words for the toolbar's line through `nxBarSay`, the part named first: “↶ Taken back: Heading size, to
  32 px · ⇧⌘Z redoes”, “↷ Put back: Heading size, to 36 px · ⌘Z takes it back”; with nothing to move, “Nothing to take back on this
  page” and “Nothing to put back on this page”. The part pulses once (`.nx-line-pulse`, under `next: the undo line` in `NX_CSS`), and
  its card opens when the panel is open (`NX.panel.open`, the card's piece).
- `nxUndoKey(e)`: which keys are the line's. Not in a field where words are typed (the browser's own undo stays there); a slider's
  own field and an empty ask are the line's, as today (`inTuner`). Not while the overlay is hidden. The key is taken from the page
  (`preventDefault`, `stopPropagation`) only when the line has a step to move or a gesture is running; with nothing to move it
  stays the page's, as today, and the line only says that there is nothing.
- `nxHandStep` keeps what fails in it to itself: it stands before the gesture's saves are scheduled, so the gesture is kept
  whatever happens to its step.
- `nxLineRekey(old, id)`: a comment that got another id keeps its steps and its stack (for the piece that saves a draft that
  already holds a set).
- `nxLineTag(t)` names the part with the card's own name (`nxName`) once the card's piece is here, and with the part's role until then.

**Parts added to the seam list** (`nxOn`):

| Seam | What the part does |
|---|---|
| `drawn` | `nxLineAdopt()`; returns nothing |
| `applyView` | notes what is on the page and which version is open, so that nothing is adopted while the version opens; passes the call on |
| `keydown` (new, below) | answers only for a ⌘Z or ⇧⌘Z it took (`nxUndoKey`); every other key, and one it left alone, goes on to the parts after it and to today's code |
| `applyView:opened` (new, below; an event) | `nxLineView(from, to)` |
| `saveVersion:saved` (new, below; an event) | `nxLineMark(view)` |

**Lines added to old functions:**

| Function | The line | Where |
|---|---|---|
| the capture `keydown` listener that holds today's two undo branches | `if (NEXT) { const r = nxSeam('keydown', e); if (r !== undefined) return r; }` | after its guard for a signed-out page and for words being typed in place, before both branches. Named, since other pieces enter this listener for other keys. The first part that answers ends it. With the switch on the two branches see only a ⌘Z the line left alone, and find nothing to take back: the comments' stacks hold what the line holds |
| `tnScrubOff` | `if (NEXT) nxHandStep(t, sc);` | right after the gesture joins the comment's stack, before the saves are scheduled and before `render()` |
| `applyView` | `if (NEXT) nxEach('applyView:opened', prev?.id \|\| null, v ? v.id : null);` | at its end, once the version is shown, before the last `render()`. An event: every part runs. A part that takes the `applyView` call at its start must call it too |
| `saveVersion` | `if (NEXT) nxEach('saveVersion:saved', r.view);` | after the save is kept in `S.views`, before `render()`. An event: every part runs |

**The stubs replaced:** `nxUndo()`, `nxRedo()`, `nxUndoCard(t)`. They answer a promise where the stubs answered `true` or `false`.

**`window.__slNext`:** `line()` answers `{ steps: [{ id, kind, tid, tag, say }], redo, marks: [{ view, say, after }], said }`:
the steps, the count of steps that can be put back, the marks, and the words the line said last. `undoCard(tid)` is a card's Undo,
for tests.

**Tracked:** `undo`, with `{ kind, back, card }`, each time a step is taken back or put back.

**Tests:** `test/smoke/next.d/04c-undo-line.mjs`, eight steps on pages of its own (`/line`, `/line-b` … in `test/smoke/server.mjs`;
the fake model gains a change that names another as the one it takes the place of): one undo across four kinds; a card's Undo;
a change that took the place of another, taken back; the switch, a version saved and a version opened (the two events heard by
every part, a version that cannot be opened); after a reload; words said as typed, a server that stalls or fails, a step that
fails as it is made; which keys the line takes, and that a key with nothing to take back stays the page's; and, with the switch
off, the keys as they are today. The loader takes a file named with its piece's letter.

### by hand (`next-04d-by-hand`)

Not built yet.

### the quick edit (`next-04e-quick-edit`)

Not built yet.

### more to tune (`next-04f-more-to-tune`)

Not built yet.

### where you are (`next-05a-where`)

One address and one state, in sight in every view. The address is Site, then the page or the block, then a draft. The state says
in words what that is and what it holds (“Live page · 2 changes · 1 changed page · 2 variants, 1 saved”). On a board both stand in
the top bar. At full size they stand in a chip at the bottom left, on the toolbar's line. One model gives the words to both, and to
the tests. Stepping out and in is the next piece's: a stop that is a way calls `nxStepOut`, `nxStepIn` or `bdRoot`, and does nothing
else. Beside a draft the page keeps its own name: it is read when Stardust starts, before a draft is drawn over the document. A
draft is named as the person named it on the board, where they did (what the site keeps of its boards), else by its own title.

The words, by view:

| Where | The address | The state |
|---|---|---|
| the live page at full size | Site, the page | “Live page”, then “n changes”: the parts with a change that is on |
| a draft at full size (`?sl-draft`) | Site, the page, the draft | “Draft”, or “Saved” once it is written |
| a new page's draft at full size (`?sl-np`) | Site, the last part of its path | “Draft · new page”, or “Saved · new page” |
| a migrated page (`?sl-mig`) | Site, the page, the design's name | “Draft of the system”, then “approved” |
| a page's board | Site, the page | “Live page”, the changes, then what the board holds, each kind by its name, with “, n saved” after a kind |
| a page's board that starts on a variant | Site, the page, the variant | the variant's own state, then what was made from it |
| a block's board | the page it was opened from, the block | “Used on n pages” where the site's map knows them, then today's counts |
| the design system's board | the page, Redesign, the draft's name | today's words |

The chip shows the last two stops. Which stops are ways: at full size the page above a draft (it steps out); on a page's board the
page's own name (it steps in) and, above a variant, the page (the board one level up, `bdRoot`); on a block's and the design
system's board the first stop, which keeps today's way back. The site's name is drawn and is no way until the site is a stop.

The lines added to old functions (seven; none is in a `see-frame` part), and one line of shared code changed in place:

| Where | The line |
|---|---|
| `bdBar`, where its markup is built | `${NEXT ? nxCrumbsHtml() : …}` in place of the crumbs and the count |
| `bdBar`, after its markup is set | `if (NEXT) nxCrumbsWire(bar);` |
| `migShow`, its last statement | `NEXT ? nxAt('migrated', { path, name, approved }) : toast(…)` |
| the start, a draft opened by its address (`sl-draft`), the draft missing | `return NEXT ? nxGone('draft') : toast(…)` |
| the same, the draft drawn | `NEXT ? nxAt('draft', { variant, set, slug }) : toast(…)` |
| the start, a new page's draft opened by its address (`sl-np`), the draft missing | `return NEXT ? nxGone('newpage') : toast(…)` |
| the same, the draft drawn | `NEXT ? nxAt('newpage', { thread, path, title, written }) : toast(…)` |
| `captureScreen`, the list of Stardust's own pieces blanked in the picture of the tab | `, .nx-ask, .nx-where, .nx-gone` joins the list (with the switch off no such piece exists) |

The part added with `nxOn`: `drawn`, which draws the chip and the standing card again, and on a board the top bar (`nxWhereDraw`).

Three seams of the new interface's own, for the pieces after this one:

- `where`, given the model before it is drawn: `{ view, crumbs, lead, rest, on }`. A part changes it in place. It is an event, as
  `drawn` is: every part runs, whatever a part returns.
  `crumbs` are the stops, each `{ name, here, way }` with what the screen needs to take its way (`go`, `href`, `key`, `title`);
  `lead` is the state's first words, drawn bold; `rest` the words after it. The site and the design system's cards give their
  address and their state here.
- `where:switch`, given the model and `'bar'` or `'chip'`: the markup of a switch that stands after the state (in the top bar it
  is drawn after the gap, before the zoom). The first part that returns markup gives it.
- `where:wire`, given the switch's slot once its markup is in the document, the model and `'bar'` or `'chip'`. A part wires it.
  It is an event too: every part runs.

`nxWhereDraw()` draws the address and the state again: call it after anything that changes them.

The section “next: where you are” holds: `NX.where` (through `nxW`); `nxSiteName`, `nxPageName`, `nxWhereChanges`, `nxWhereHolds`;
`nxWhereFull`, `nxWherePage`, `nxWhereBlock`, `nxWhereSystem`, `nxWhereModel`; `nxStateHtml`; `nxCrumbHtml`, `nxCrumbsHtml`,
`nxCrumbGo`, `nxWhereWire`, `nxCrumbsWire`; `nxChipStop`, `nxChip`, `nxChipPlace`; `nxAt`, `nxAtNamed`, `nxGone`, `nxGoneOut`,
`nxGoneOff`, `nxGoneDraw`; `nxWhereDraw`.
Its rules: the chip (`.nx-where`), the state (`.nx-state`) and the standing card (`.nx-gone`) in `NX_CSS`; the stops, the state
and the switch's slot in a board's top bar in `NX_PAGE_CSS`.

The stub replaced, in place: `nxWhere()`. It answers `{ view: 'full' | 'board', crumbs: [{ name, here, way }], state, on }`:
`state` is the words as drawn, or `null` where there are none; `on` is the id of what one is on (`page:/…`, `variant:/…`,
`newpage:<thread>`, a block), or `null`. `window.__slNext.where()` answers the same.

What a person sees, beside the address:

- The chip takes the toolbar's height, corners and line from the toolbar as it is drawn, and the toolbar's ground. Where the
  address would run under the toolbar its stops are cut to the room there is, with “…”. Where that room is under about 220 px,
  and in a window under 720 px, it shows the state alone; where that has no room, the state's first words alone; where nothing has
  room beside the toolbar, it is not drawn. It follows the toolbar while the toolbar is dragged. It is not drawn on a board, on a
  phone, in a pane whose toolbar is off, in a wall's tile, or while Stardust is closed.
- A link to a draft or a new page that is not there any more shows a card that stands in the view: “This draft is not there any
  more.” and one button, “Step out to the board”. The button takes the word that named the draft out of the address and steps
  out. Any other step out beside the card does the same (`nxGoneOff`), so the card does not stand again after stepping in.
  `nxGone` also takes other words as the card's words.
- A board's top bar is navy in both themes, as before this piece. The address and the state keep the bar's own inks there, named
  once as four properties on the bar; the piece that makes the bar follow the theme sets them again for the light theme.

The tests: `test/smoke/next.d/05a-where.mjs`, nine steps, on a server of its own with the smoke's seeded pages (the port after
the three of `next.mjs`). The chip on the live page with its place beside the toolbar; a draft and a new page's draft opened by
their address; a draft that is gone; a page's board and one opened on a variant; a block's board opened by its address (the twin
of the first smoke's step on the block's board); a page with a heading beside a draft with another, the draft's own name, names
of ordinary length and the toolbar dragged over the chip; the light theme; a narrow window and a phone; and the switch off, where the top
bar, the page and the toasts are today's. The smoke's loader takes a piece's letter after its step's number
(`NNa-<piece>.mjs`), so that the pieces of one step each have a file.

### out and in (`next-05b-out-and-in`)

A page's board is entered and left in place. Stepping out mounts the board in the same document, as B always did, and adds the
board's word to the address as a history entry. Stepping in takes the board down and goes back over that entry. No document is
loaded either way: a mark set on `window` before is still there after. The page comes back as it was: its scroll, the heights of
its parts, its changes, its classes. Nothing of the board is left in the document. What was selected is selected again.

The ways:

| Move | How |
|---|---|
| Out, from full size | B; the chip's ancestor beside a draft; “Step out and make it” on a request that is made on the board; “Step out to the board” on the standing card; Forward of the browser |
| In, from a page's board | B; a press on the frame that already wears the selection, let go where it was pressed; Enter with the page's frame selected; the page's name in the top bar; Back of the browser |

A first press on a frame selects it, as before. A frame that is not the page's is the next piece's to step into (the seam
`stepIn`). On a block's board and on the design system's board B and the first stop keep today's way back, a load. A press during
a move is dropped. Back or Forward during a move is taken when the move has ended. While a draft is being made, stepping in is
not done, by any way: “A draft is being made. Stop it, or wait.” (through `nxNote`), and after Back the address is the board's
again. Under reduced motion nothing moves: the view changes at once.

The motion is the board's own view. Out: once the page's frame holds its page and is measured tall enough for what the window
showed (0.7 s at most), the view is the frame at its real size, its corner at the window's, moved up by the page's scroll; it
moves to the fitted board in 480 ms (`cubic-bezier(.2,.7,.2,1)`), and the top bar, the names and the lines come in over 300 ms,
200 ms later. Until the frame holds its page a layer in the page's ground colour, with the page's name, stands over the window;
it fades as the frame shrinks. In: the bars go, the view moves to the same place in 430 ms (`cubic-bezier(.4,0,.2,1)`), and the
board is taken from under the frame in the same turn. A board that starts on a variant has no frame of the page: no motion.

A request made at full size that is made on the board asks first, in the shape of act or ask's questions, and is not sent to the
server: “This makes a draft of the whole page. Drafts live on the board, beside the page.” (a changed page, variants) or “A new
page is made on the board, beside this page.”, with “Step out and make it” and “Not now”. On yes the board is entered in place
and the run starts there; the address carries no request, and what was attached above the toolbar goes with it. “Not now” puts
the words back in the ask (the new page's form, for a new page). “What to improve” has no question: the press steps out and
opens the usage data, and says “Usage data is shown on the board.” (through `nxBarSay`).

What a page's board does differently with the switch on, whoever mounts it (B, the menu's row, the address):

- The page under it is hidden with opacity and visibility, never with `display: none` (the class `sl-nx-pg` on `<html>`, set in
  the same turn as `sl-cv`). A block's board and the design system's board hide the page as before.
- Nothing Stardust ties to a part of the page is drawn there: the pins, the numbers, the outlines and the handles (the attribute
  `data-nx-pg` on the host hides their layer), and the ask at a part goes home. Its part, its words and what was attached are
  kept, and the ask is at the part again after stepping in. A piece that draws on a part asks `nxPartsOff()` first.
- The consent manager is hidden by the style and not removed (on every board, with the switch on); its scroll lock is put back
  on leaving.

The lines added to old functions (three; none is in a `see-frame` part):

| Where | The line |
|---|---|
| `pvHandTo`, first statement | `if (NEXT && nxHandTo(text, { n, output })) return;` |
| `npStart`, after its first statement | `if (NEXT && nxNewPage(req)) return;` |
| the history listener (`popstate`), first statement | `if (NEXT && nxPop()) return;` |

Each answers false where it does not take the call (from a block's board, or where the boards are off), and today's code runs.

Shared code changed in place, neutral with the switch off:

| Where | What |
|---|---|
| `CV_PAGE_CSS`, its first rule | each of its three selectors starts `html:not(.sl-nx-pg)`. The class is set only by this piece, so with the switch off the rule hides what it hid |
| `pvTurn` | `fr._slTurnEnd = end;`: the end of a frame's turn is kept on the frame, so that leaving can give the turn back |
| `cvNoConsent` | the observer is kept (`cvNoConsent.mo`); with the switch on its sweep removes no node and keeps what it took off the page (`cvNoConsent.locks`: the node, the lock classes, whether `overflow` was hidden) |

The parts added with `nxOn`: `slKeys` (B: it takes the key at full size and on a page's board, and passes it on a block's and
the design system's board); `pvPanels` (it returns nothing: it is where a page's board says it is coming, inside `canvasMount`
and before anything is drawn).

Three seams of the new interface's own, for the pieces after this one. Each is a decision: the first part that answers takes it.

- `stepOut`, given `o`, before stepping out. A draft at full size puts the page back first. A part that takes it returns true or
  false.
- `stepIn`, given the frame's node and `o`, for a frame that is not the page's. A part that takes it returns true or false.
- `pop`, given the address's query, on Back and Forward, before this piece reads the address. A part that took the step returns
  true.

The stubs replaced, in place: `nxStepOut(o)` (`o.select`: the frame to select on the board; it answers true when the board is
coming and does not wait), `nxStepIn(id, o)` (`id`: the frame, none for the page; `o.el`: the control pressed, for the note),
`nxBoardLeave()` (the board taken down at once; it moves neither the address nor the scroll). `nxMoved()` is the promise of the
move under way. `NX.where` gains `back` (the page's scroll and selected part while on the board), `pushed` (this document pushed
the board's entry), `moving`, `wait`, `left` (what the board had selected when it was taken down).

The section “next: out and in” holds: `nxO`, `nxPartsOff`, `nxMoved`, `nxMounted`, `nxWhenMounted`; `nxPartKeep`, `nxPartBack`,
`nxOpenPart`; `nxComing`; `nxPush`, `nxOut`, `nxOutRun`, `nxOutFailed`; `nxInEl`, `nxIn`, `nxInRun`, `nxAddressIn`; `nxLeave`;
`nxPop`; `nxB`; the three listeners (Enter, and a press on the selected frame); `nxBezier`, `nxStageTop`, `nxViewAt`,
`nxFrameHeld`, `nxZoom`, `nxZoomEnd`, `nxCoverOn`, `nxCoverOff`, `nxZoomOut`, `nxZoomIn`; `nxOutAsk`, `nxOutThen`, `nxOutWords`,
`nxHandTo`, `nxNewPage`; `window.__slNext.move`. Its rules: the layer over the window and the pins' layer on a page's board in
`NX_CSS`; the softer hiding and the bars during a move in `NX_PAGE_CSS`.

For tests: `window.__slNext.move()` answers `{ moving, pushed, back: { x, y, part } or null, mounted, partsOff }`.

The tests: `test/smoke/next.d/05b-out-and-in.mjs`, ten steps, on a server of its own with the smoke's seeded pages (the second
port after the three of `next.mjs`), the page made a few screens tall. Three rounds out and in by B with the page at its middle
and a part selected: no load, the page equal each time, nothing of the board left, the part selected again with its words, the
motion read at every frame. The ways in. A frame still loading gives its turn back, and a press during a move is dropped. Five
rounds with the board's two panels open: the document holds what it held before any board. A request that is made on the board
asks first (the twin of the request handed to the board), and nothing steps in while a draft is being made. A new page asked for
at full size (the twin of the new page's step). B, never in a field, with a modifier or while closed (the twin of the keys'
step). A consent manager and a carousel that waits for the end of a transition, both made up for the test. A board opened by its
address, the standing card, reduced motion. And the switch off and a phone, where B, the hiding, the consent manager and a
request are today's.

#### Step 5's spike: what was tried

Tried on three real pages and on the smoke's pages, with no model. A page's board can be taken down in place: `nxBoardLeave()`
removes what mounting added, and the page is as it was (its scroll, the heights of its parts, its classes, nothing of the board
left), three rounds on each page. Mounting again is quick: the page's own frame holds its page 0.05 to 0.15 s after stepping out,
so no board is kept hidden. Leaving has to do five things that mounting does not suggest. The page under a board is hidden with
opacity and visibility, never with `display: none`: a carousel that waits for the end of a transition stopped for good under
`display: none` and kept turning otherwise. A frame still loading gives its turn back, or the next board waits 12 s. The consent
manager is hidden by a style and its scroll lock is put back; removed, it stays gone. `#sl-nx-css` leaves the head, or its
properties are sent to the model as the page's. Stepping in waits for the mount to end. A draft is stepped into at full size in
place too: it is drawn in a `main` of its own, put before the page's `main`, which stays in the document, hidden; the site's code
decorates it within 0.1 s; stepping out removes it and the page is as it was. Setting the page's content aside, out of the
document, stopped the same carousel, so that way is not taken. A load in the same tab, the fall-back, is not needed. The motion is
the board's own view moved to the frame at its real size at the window's corner: there the frame equals the page, except for what
the page fixes to the window. Not tried: a real consent manager, a site that loads slowly, a run under way, a block's board.

What the build added to it: `#sl-cv-css` leaves the head as well, so that the head holds what it held before any board. A frame
is one screen tall until it is measured, some time after its page has loaded: the motion out measures it and waits for it. The
build was run for three rounds on one real page with a carousel: the page equal each time, the carousel turning under the board
and after, no load, no error.

### a draft at full size (`next-05c-draft-at-full-size`)

Not built yet.

### the boards' conversation (`next-06b-board-cards`)

On a board a frame is told by its name, its card and its state. A run is told once, in its card. One switch shows what is not
saved yet.

**The panel on a board** is the panel of the page: the same cards, the same ask, the same place (58 px under the top bar, left of
Properties while Properties is open; Fit keeps the frames clear of it, never under 18%). Its list takes in, by time, the cards of
what was made from the page: one card for each run of variants, of a changed page and of a new page. The threads “Do these”
started together carry one group (`variants/make` takes `group`) and are one card. The numbers run in one sequence over the parts'
cards and the runs' cards. The same list shows at full size: a run's card is in the page's conversation, and nothing of a run is
switched or drawn on the page (no number on a part, no outline, no Undo, no Compare, no Show). On a block's board the runs of the
page are not listed: they are the page's.

**A run's card.** While the run goes: a spinner in its tag, one line of where it stands (“Making the drafts: 1 of 3…”, “Making the
page: 4 of 6…”, else the latest sentence said), then its plan, one line a step (a kind, then what): a tick when made, a filled dot
on what is being made, a ring on what is to come; the last line is the check on a desktop and a phone. The ask shows Stop. When
it is over: bold first words chosen by the overlay from what was made (“A draft beside the page”, “3 variants beside the page”, a
new page's title, “Three things made from what you ticked”); the plain lines (a draft's intent; one line a frame when it made
several, the selected frame's line lit); one grey line, the first that exists (what was assumed, what it is measured by, what
the split was, what a new page's checks left out); what the selected draft rests on under an open line (“Rests on 3 findings”:
who it is for, each finding with its number bold, its changes by kind, its own measure); the way forward; then, under a hairline,
the request in its box and the work folded to one line (“Worked for 38s · 9 steps”). Opened, the work lists the run's sentences,
each ticked, and the lists of what a new page's checks left out, whole.

**The sentences are today's, word for word.** While a run goes every line said through `PV.say` is kept as said (`nxRunSay`, in
place of the run panel's log; `NX.run`, by the thread's id). A run that is over, or was made before a reload, is told from its
thread by `nxRunLines`, which writes what `pvRunOf` and `npRunOf` write. A save's lines (`nxSayFor`) join them. A run that ended
with no thread (it stopped before the server named one) keeps its card until the next run starts.

**A frame's card** is the card of the request that made it (`nxFrameCard`): on a page's board a draft's run (its set's thread), a
new page's thread, the run under way for a frame being made; on a block's board the comment that holds the change that made the
look, the direction or the block, and a short card from the site's list when that comment lives on another page (“Open where it
was made”). The page and the block as it is have none: the list shows with nothing open. Selecting a frame opens its card when
the panel is open (`nxFrameSel`) and never opens the panel; opening the panel with a frame selected opens that frame's card.

**The row above a frame** stays as built (`DESIGN.md`) and gains, after the name, one grey word for what the frame is (“Live page ·
2 changes”, “for everyone”, “variant”, “new page”, “a look”, “a direction”, “a new block”, “as it is · on 7 pages”, “being made”),
which gives way first when the row is narrow. A frame that has a card wears the card's number, quiet; selected, its name is the
tag (the number in a navy disc, the icon, the name, on amber), the twin of the tag at the head of its card.

**The one action in words** (`nxFrameAct`), on the card of the selected frame (of the only frame, when the card made one). The
button presses the frame's own tool, so the two cannot differ; a button whose tool cannot work is not drawn. The words of saving
are today's until step 11.

| Frame, state | The filled button | Its tool | Quiet |
|---|---|---|---|
| a changed page, a draft | “Save as a version of the page” | `da` | “Discard” |
| a variant, a draft | “Save to DA” | `da` | “Discard” |
| a new page, a draft | “Open at full size” | `nxStepIn(id, { el })`; where that answers false (a draft at full size is the next piece's, by the seam `stepIn`), the frame's Open, a tab | “Discard” |
| a look, a direction, a block spun off, not known to be saved | “Save code” | `code` | “Discard” where Delete allows it |
| a block fix waiting on a page's board | “Open its board” | `open` | “Discard” |
| anything saved, the page, the block as it is | none | | “Open” where the toolbar has it |
| anything being made | none | | Stop, on the ask |

At full size a run's card says “Open the draft” (“Open the drafts”): `nxStepOut({ select })`, the board in place with the draft
selected; and “Discard” for one draft. At the left of the way forward, in grey: “To review”, “n to review”, or the review's state.

**Requests wait.** A request sent while something is being made on the board joins `NX.bd.wait` (`nxRunWait`; `nxWaitAdd` is the card's, for a request typed while its card works) and is listed over the ask
(“Waiting: 1”, the request in its box, a cross to drop it). It starts when the run ends.

**Everything | In progress** (`nxProgSet`; kept for the tab). The switch stands after the state: in a board's top bar (5a's slot)
and in the chip at full size. On, what is not saved yet has its name on a band in its state's own pair and a soft band of that
ground around it (Draft; Needs review when its review says so), and what was saved lately the Saved pair with its age (“saved
today”, “saved 12 Dec”); at full size a part wears the same band and a chip. A status stays a filled form: never an outline, and
the amber ring stays the selection's alone. Nothing is hidden and nothing is faded; Fit frames what is highlighted. The panel's
subtitle reads “In progress” and its list is two groups of rows, “Not saved yet” and “Recent” (the last ten); a press on a row
selects its thing. `nxProgress()` works out both lists. For a page (at full size and on its board) from what the overlay holds:
its changes that are on and in no version (`nxUnsaved()`), the drafts of its sets, its new pages not written; its versions, its
written variants and new pages. What it cannot know (whether a look's or a block's code is saved; on a block's board, everything)
comes from the route `site/progress`, asked when the switch is turned on and a moment after a save, never on a timer. One thing is
one row. A run still going is in neither list. Where the server has no memory database the list says “This page and this board
only”.

**The note beside a control** (`nxNote(el, text, o)`): a refusal said where it was met, never a toast.

Lines added to old functions (none is in a `see-frame` part):

| Where | The line |
|---|---|
| `pvPanels`, before the run panel is made | `if (NEXT) return;` |
| `pvRunPanel`, first statement | `if (NEXT) return nxRunSay(text);` |
| `pvRun`, `npRun`, `pvDoThese`, where a second request is turned away | `if (PV.running) { if (NEXT) return nxRunWait('variants', arguments[0]); toast(…); return; }` (`'newpage'`; `'these'` with no argument) |
| `pvRun`, `npRun`, `pvDoThese`, where the run panel was opened | `if (NEXT) nxPanelOpen('sent'); else cvPropsSet(true);` |
| `pvRun`, the body sent to `variants/make` | `...(NEXT ? nxRunBody() : {})` (the group) |
| `pvRun`, `npRun`, the end of their `finally` | `if (NEXT) nxRunEnded();` |
| `bdSelect`, last statement | `if (NEXT) nxFrameSel(BD.sel);` |
| `bdLabel`, first statement | `if (NEXT) return nxLabel(n, el);` |
| `npSaveNode`, the toast beside its line | `if (!NEXT) toast(…);` |
| `pgAct`, its `say` | `const say = NEXT ? nxSayFor(st?.threadId) : (h) => toast(…);` |
| `pgAct` (a draft not deleted; a run not shared), `bdAct` (a new page not deleted), `pvDuplicate`, `bdDuplicate` | `NEXT ? nxFrameNote(n, …) : toast(…)` |
| `bdStop`, its two toasts | `if (NEXT) nxStopSaid(tid, …, failed); else toast(…);` |
| the key L's listener, first statement | `if (NEXT) return;` |
| `captureScreen`, the list of Stardust's own pieces in the picture of the tab | `, .nx-note-at, .nx-prog-chip` joins the list (with the switch off no such piece exists) |

Parts added with `nxOn`: `drawn` (the waiting requests, the way forward on a comment's card of a block's board, the frames' rows,
“In progress”); `pvPanels` (the sets are the board's own again); `pvDoThese` (the group; it passes the call on); `pvSave`,
`pvSaveVersion`, `pvSaveCode`, `npSaveNode` (the save's lines go to the frame's card: `PV.say` is set to `nxSayFor(thread)` unless
a run is going; they pass the call on, except `pvSaveCode` with nothing to save, which says so in the card); `bdMenu` (the row “Why
this variant” is taken out of a More menu and “Set these variants aside” is off while a run goes: the menu is opened again, once,
with the markup changed); `keydown` (Escape folds an open run's card, after everything today's handler closes first);
`saveVersion:saved`; `where:switch` and `where:wire` (the switch).

Seams of the new interface's own, added to the panel's section as lines of their own (no line of that section is changed):

| Name | Where | Kind | Given | What a part does |
|---|---|---|---|---|
| `threads` | `nxThreads` | a call (`nxSeam`), asked for each comment | `t` | answers `false` to take a comment out of the parts' cards (it is another piece's kind of card) |
| `number` | `nxNumber` | a call | `t, counts` | answers the number, for a piece whose cards are numbered among the parts' |
| `list` | `nxList` | an event (`nxEach`) | `list` | adds its own cards to the list (each `{ id, createdAt, … }`), among the comments by time; the overlay's own cards (`own`) stay last |
| `card` | `nxCard` | a call | `t` | draws a card of its own kind and answers its node, registered in `cardNodes` under the card's `id`, with the class `nx-card` |

For the boards that come later (the site, the design system's), four seams of this section, each a call asked first:
`frame:card` (n) answers the card of a frame, or `null`; `frame:act` (n) its one action; `frame:what` (n) its grey word;
`progress:here` (r) whether a row of `site/progress` is about the view one stands in.

A run's card is open by `NX.bd.open`, never by `S.open`: `dropDrafts` clears an open id that is no comment's, and nothing that reads
the open comment (the ask, the handles, the marks on the parts) may take a run for one. One card is open at most: a run's card
folds when a comment's opens, when one of the overlay's own opens (`NX.ownOpen`) and when the panel closes; opening a run's card folds those.

Not drawn with the switch on, by a rule and not by a change of its markup: the menu's row “Why this variant” (`NX_CSS`), the top
bar's button for the run panel on a page's board (`NX_PAGE_CSS`; the bar's own wiring still finds the button). `pvRunOf` and
`npRunOf` have no seam: with no run panel they return at their own first test.

The section is “next: the boards' conversation”; its rules stand under the comment of the same name in `NX_CSS` and in
`NX_PAGE_CSS`. Stubs replaced in place: `nxUnsaved`, `nxSayFor`, `nxFrameAct`, `nxLabel`, `nxNote`.

For tests, `window.__slNext` gains: `board()` (`{ sel, frames: [{ id, name, what, state, n, card, tag, mark, age, action }] }`),
`run(threadId)` (`{ id, n, kind, live, open, tag, first, lines, lists, from: 'told' | 'thread', grey, now, plan, of, frames,
threads, action: { words, quiet, review }, why, told, drawn }`; with no id: the open run's card), `waiting()`, `progress(on)`
(`{ on, unsaved, saved, partial, asked, rows }`; given `true` or `false` it sets the switch first), and `runTry(step, …)`, which
stands a run in on a page's board without the model, through the same functions a run's stream calls (`start`, `thread`, `plan`,
`say`, `check`, `end`). `panel()` lists the runs' cards among the others, each of kind `run`, and says the subtitle (`sub`).

`test/smoke/next.d/06b-board-cards.mjs` holds nine steps, on a server of its own with the smoke's seeded pages: Fit beside the
conversation, with both panels, never under 18%, and no run panel; a seeded draft selected shows its run in its card, in the
sentences today's run panel says with the switch off, with its one action in words; a run under way (the panel slides in, the
card live with its plan, the frames at once, then told once); requests that wait, and Stop; one run in one place at full size;
a new page with its lists whole; a block's board (the look's frame has the request's card, no marks on a node, Fit clear of
Properties and the conversation); “In progress” (the list is what is not saved, the marked frames are the list, saving moves a
row to the top of “Recent”, nothing is faded); and with the switch off, and on a phone, today's boards.

### the signals (`next-07b-signals`)

Not built yet.

### the signals on boards (`next-07c-signals-boards`)

Not built yet.

### just ask (`next-08d-just-ask`)

Not built yet.

### the site as found (`next-09b-site`)

Not built yet.

### the navigator and a block in place (`next-09c-navigator-block`)

Not built yet.

### the site's signals (`next-09d-site-signals`)

Not built yet.

### a system request is a card (`next-10b-system-cards`)

On the design system's board a request is a card of the panel, as a change to a page is. Nothing is said in a toast.

**The card.** Its tag (the card's number, a swatch for a colour, the name of the item the ask was at, else the design's name);
Undo; then the value lines, four and "and n more" ("brand #e1163c → #c8102e"; a new token "New: color.brand.deep #c8102e";
"12 rules overridden in 5 stylesheets"; a token back at the value it had, "brand #ffffff, as it was"); how far the change
reaches; one grey paragraph (Stardust's own sentences, what needs a look, the page types not drawn yet; a value set by hand:
"By hand."); "Leave it" and the filled "Fix it" ("Leave them", "Fix the two", "Fix the n") while something needs a look; then,
under a hairline, the request in its box and the work folded to one line ("Worked for 21s · 4 steps"). Opened, the work keeps
today's numbers word for word: the sentence of the declarations a request touched, the sentence of what the frames drew, what a
round after drawing said, what was written, who asked. A request that changed nothing shows Stardust's words and "Nothing is
changed."; one that did not go shows "Not changed.", the server's sentence, "The draft is as it was." and "Send again". Both are
cards of this tab alone (the first lasts for the tab: `sessionStorage['sl:nx-sys-asked:<draft>']`). Compare is not offered.

**Built from what is kept.** `design/draft/says` is read when a draft's board loads (`nxSysCards`, sysLoad's part), and the
draft's versions come with every answer that gives the draft (the event `sysTake`). One card for each say that is no round
after drawing, in the order of the versions (`nxSysCardList`); a round folds into its request's card. A version with no say is
a card with its request alone and "Made before answers were kept."; version 1 and a version brought back are none. What the tab
was answered is used as it came: the store's read only fills what the tab does not hold, and says how many pages a reach is
and whether the site's map is whole. A request sent from a card ("Fix it") folds into that card in this tab
(`sessionStorage['sl:nx-sys-tab:<draft>']`, with what the frames found before the newest change, the offer put away and how long
each request took); elsewhere it is a card of its own.

**What is sent.** `design/draft/ask` and `design/draft/change` get `on` (what the ask was at: `{ group, name, path, css }`, the
group being the foundations' own key, `colours`, `sizes`, …). Every measure (`checked`) gets the request's version `n`, `on` and
`checked.reach`: `{ types, blocks, notDrawn, pages }`, counted on the frames from what `sysCompare` now answers for each frame's
node (`by`). A measure's answer joins the say of its own version, and never over the numbers of a measure sent after it for
the same card (`nxSysMeasured`).

**"Reaches …"** (`nxSysReachLine`): "Reaches n pages" only when the say's `reach.whole` is true, which the server alone says;
else "Reaches 1 of 2 page types"; with only blocks' own frames changed, "Reaches n blocks"; with no page type drawn, "Not seen on
a page yet". Then "· 1 needs a look", or "· looking at how it reads…" while the frames are measured again.

**What needs a look** (`nxSysLookOf`): the findings of the coverage's own measure (`RP.cov`) after the change that were not there
before it, in the places measured before it; a finding is told from another by its words with the numbers taken out. Only for the
newest change, while the draft stands at it. "Fix it" sends "Put right what this change made worse: …", each finding with its
place, as the card's next request (`nxSysFix`).

**An item of the foundations, selected** (`nxSysPick`, fdEditOpen's seam): its outline (square, 2 px, outside), its tag, and the
one ask at it, in its place at a part (step 1's piece, held in `XR.card`: Escape and a press elsewhere let it go). Its reach is
lit and fixed ("The change reaches the whole site"). Attach and the add-ons' tools are not drawn there: a request on the system
takes words alone. A value alone typed there is set at once (a token: `nxSysSet`; a value read from the CSS goes as a request
that makes its token, in today's words). The open card's item wears the card's tag ("2 brand"), and the ask in the panel's foot
then reads "Ask for another change to brand…"; a request sent from there is about that item.

**Undo.** A system's change is a step on the one line of undo, of kind `version` with `sys: true` (`nxSysStep`): taking it back
posts `design/draft/restore` with the version before the request, putting it back with the request's last version, each a new
version of the draft. The card's Undo is that step ("Redo" once the change is off the draft, and the card says "This change is
off the draft."). Whether the draft holds a change is read from the versions' notes (`nxSysHolds`). After a reload each change the
draft holds is a step again.

**The state after the address** (`nxSysState`, a part on `where`): "Draft of the system · 2 changes · 1 to look at" (the changes
the draft holds; what the coverage found, in today's words). `nxCovLines(c)` gives the coverage as one line and a list, for the
design's card of the next piece.

Lines added to old functions (none is in a `see-frame` part):

| Where | The line |
|---|---|
| `fdEditOpen`, first statement | `if (NEXT) return nxSysPick(box, g, i);` |
| `sysEdit`, first statement | `if (NEXT) return nxSysSet(changes, note);` |
| `sysTake`, last statement | `if (NEXT) nxEach('sysTake', r);` (the draft as an answer gives it: the load, a request, a value by hand, a version brought back) |

Shared code changed in place: `sysCompare` answers `by: [{ node, changed }]` too, for each frame the id of its node on the board
and how many of its elements look different. It rides in `checked` with the switch off too; the server reads no field it does
not know.

Parts added with `nxOn`: `sysAsk` (the request is a card; the same answer, `{ say, drawn, rounds, version }`), `sysLoad` (the says
are read; the call passes on), `sysTake`, `fdHtml` ("The last change" is not drawn: the call is made again with `last: null`),
`threads` (on the design system's board the comments of the page under it are not its cards; one made on that board in this tab
stays), `list`, `card`, `drawn`, `where`, and the three below. The part on `number` is put before the boards' conversation's
(which answers every call): `NXS.number.unshift(…)`.

Seams of the new interface's own, added to the undo line's section as lines of their own (no line of that section is changed):

| Name | Where | Kind | Given | What a part does |
|---|---|---|---|---|
| `step:ok` | `nxStepOk`, first statements | a call | `step, back` | answers whether a step of its own can run |
| `step:now` | `nxLineNow`, first statements | a call | `step, back` | answers its step's words |
| `step:stays` | `nxLineStays`, first statement | a call | `step, back` | answers anything to keep its step where it was when it did not run |

For the pieces after this one, two seams of this section, each a call: `sys:body` (text, on) answers fields to add to a
request's first call; `sys:answer` (r, text, on, live) takes an answer that changed nothing and is that piece's to tell (what
the part answers is what `nxSysAsk` returns). With no part such an answer is a card of the tab.

The section is "next: a system request is a card"; its rules stand under the comment of the same name in `NX_CSS`. Its state is
`NX.sys`. `nxSysSave(id)` stays the stub (the next piece's). The card is open by `NX.bd.open` (an id that starts `sys:`), so one
card is open at most, with the comments', the overlay's own and the runs'.

For tests, `window.__slNext.system()` answers `{ draft, version, state, busy, cards: [{ id, n, last, num, tag, on, kind, values,
reach, line, look, held, live, open, requests, text }], picked, mark, coverage, steps, designs, roll, prompt }` (`designs`, `roll`
and `prompt` are `null` until their pieces land); `panel()` lists the system's cards, each of kind `system`. With the switch on
`window.__slSystem.last` reads the newest say, in the shape today's "last change" has.

`test/smoke/next.d/10b-system-cards.mjs` holds six steps, on a server of its own (the tenth port after `next.mjs`'s), with a
draft made through the routes and two page types whose examples are the smoke's own pages: a request at a colour is a card (no
toast, the ask at the item, the value before and after, how far it reaches, what it made worse, the state, `n` and `on` sent
with every measure); after a reload the cards are there, and Command-Z and Shift-Command-Z each make a version; a value alone
is set by hand, and the card's Undo; "Fix it" on the same card, "Leave it", a question and a failure as cards of the tab, with
markup in the words drawn as words; another window and the light theme; and with the switch off, and on a phone, today's
board (the field under an item, the toast, "The last change").

### roll-out and save (`next-10c-rollout-save`)

On a design's board the design has a card of its own, the first of the panel's list (`design:<draft>`, open by `NX.bd.open`). It
is not one of the requests' cards: `panel().cards` does not list it and it has no number.

**The card.** Its tag (the design's name); while it works, the live line (a roll-out's has "Stop"); its first words ("Rolled out
to the three page types", "Rolled out to 2 of the 4 page types") and, right under them, what could not be done; one row for each
page type (its name, its example's path, its state), then "Also this page" when the page Stardust was opened on is no type's
example, then any other page redrawn before; one grey paragraph; the coverage in one line (`nxCovLines`) with its list behind a
fold; what a press does now and what a save takes with it; "Save for the developers" and "Roll out to the page types", one of
them filled (the roll-out while a page type is to be redrawn); what came of a save; "The prompt for the whole site". Folded: the
design's name, how many page types, and one line in which what could not be done comes first.

**A row's state**: "Not redrawn yet" (only when the server said which pages are redrawn), "Reading…" and "Not known" (that read
has not come, or failed), "Waiting", "Being redrawn…", "Not redrawn" with the server's reason and "Try again", "Being redrawn"
(asked for before this page was loaded, no answer yet), "A draft", "A draft · n to look at", "Approved", "Drawn for version N"
and "Approved for version N" (for another version than the design's).

**The roll-out** (`nxRollOut(id, o)`, `nxMigrate(path, o)`). Each page is one call of `design/draft/migrate` through `migRun`, as
today, two at a time, in the order of the rows. A press redraws the examples that are not redrawn, failed, or were drawn for
another version and are not approved (`nxRollView`'s `todo`). A page that is approved is never redrawn by a roll-out, whatever
its version: its row has "Redraw it as a draft". Before the press the card says exactly how many calls a press makes now, for
which page types, what it leaves, that each is a draft and that each uses a request of the hour (`nxRollPlanSays`). "Stop"
starts nothing more (`nxRollHalt`): a call under way ends by itself, and one that does not answer in four minutes is given up.
A refusal with the code `rate` or `day-cap` stops the run. While it goes `NX.sys.busy` is true, so a request on the design is
held off. A run belongs to the board that started it (`epoch`): a board loaded again, an answer that comes after its board is
gone and a board left start nothing and draw nothing. `nxMigrate` (sysMigrate's part: a page type's tool; a page shown in this
design) redraws one page and joins the run under way; it answers a promise of `{ page }`, `{ error }` or `{ stopped }`.

**A person's own press** (`nxRollPressed(e, b)`): the browser's own click (`isTrusted`, of type `click`), while it is still being
handed around (`eventPhase` is not 0), on the control itself (`composedPath()` holds `b`). No flag and no timer: an event kept
from earlier has no phase and no path. The card's buttons that roll out, redraw a page or save ask it of their own click.
`nxRollOut` and `nxMigrate` ask it of `o.press` and `o.el`; without one `nxRollOut` shows the card and starts nothing. The tools
of a frame's toolbar hand no event to `bdAct`, so a capture listener on the window keeps the last clicks (the events
themselves, the browser's and those made by code alike) and the part on `bdAct` asks the newest one that still has a phase
(`nxRollPressOn(b)`): a page redrawn, a page approved or taken back, a redrawn page deleted and the design saved are taken, and
nothing is done, when that click is not the browser's own on that tool. `window.__slSystem.migrate` is a hook for tests and
asks for none, as today.

**The server read before anything starts** (`nxRollGate`). A roll-out, one page redrawn and a save read `design/draft` and
`design/draft/pages` first, and the board's pages are made to follow the server's (`nxRollPagesTake`: a page redrawn, approved,
taken back or deleted elsewhere). When the server's version is not the board's, nothing starts: the card says "The design moved
on: it is at version N, and this board shows version M…" and offers "Show version N" (`nxRollCatch`: the draft taken as an
answer gives it, `sysApply`). When what the press would do is no longer what the card said (the calls of a roll-out, a row's
state, what a save takes), nothing starts either: the card names the rows that changed and says the new count; the next press
does what it says. A page that comes back made for a later version stops the run. A read that fails starts nothing and says why;
a press that meets a read under way is told so beside its control.

**A page asked for before a reload.** The pages this tab asked for and has no answer for are kept for the tab
(`sessionStorage['sl:nx-roll-asked:<draft>']`: when, and the time of the page the server held then). A call the browser cuts off
while the page is left is no answer. After a reload such a page reads "Being redrawn", is left by a press, and the pages are read
again every five seconds: when the server holds another page for it, its row says so; after four minutes with none it reads
"Not redrawn yet" again. Nothing kept there starts anything. A page being redrawn for another tab or another person is not
known: no route says it.

**What it could not do** (`nxRollFaults`), each a sentence with the alert icon, right under the first words and first in the
folded line: a save that took another version than the board shows; a design that moved on; why nothing started; a read that
failed; what a save left undone (its record not kept, no pull request); each page that could not be redrawn, with the server's
words; the page types a stop left not started. After some are redrawn, the ones that are not are named ("Not redrawn for this
version: …"). A number of pages is said only when the newest reach is the server's own, says the site's map is whole, reached
every page type there is, and no page type holds as many pages as a type lists (`nxRollWhole`); page types otherwise.

**What the card reads for itself** (`nxRollRead`, when a design's board loads and on "Try again"): `design/draft/pages`,
`design/draft/prompt` (the prompt and the last save), and `design/draft/coverage` when the board has none. A read that fails is
kept as a failure with the server's words. A page the server holds and the board does not is given to the board (`nxRollMend`).

**Save for the developers** (`nxSysSave(id)`, the stub replaced in place; its body is `nxSysSaveRun`). The work line "Getting
the design ready…", the server read, then `dsPush(id)`: the plan, the save card, the write, `design/draft/pushed`. Nothing is
added to what those calls send. From its read to its answer the save holds `NX.sys.busy`, so this tab cannot change the design
under it. What the card says was saved is what the push itself says it wrote: with the switch on `dsPush` also answers the
plan's `version` and the `paths` of its examples. When that version is later than the board's (a change made elsewhere landed
between the read and the plan), the card says first "Saved at version N, newer than this board shows (version M): a change made
elsewhere went with it." and offers "Show version N". Saved: "Saved for the developers" in the card, with "Details" (the
sentence `pushSaid` makes today, less its last one, and the pull request's link when it is GitHub's), the toolbar's line through
`nxBarSay` and the state. A record that could not be kept and a pull request that was not opened are said in the card's first
lines. Not confirmed: "The save was not confirmed: nothing was written." Failed or refused: "Not saved." and the server's words,
under the buttons. Each ends the card's work.

**Saved, or changed since** (`nxRollSavedAs`): saved when the design's version holds what the saved one held (a version brought
back holds what the one it names held) and the approved examples are the ones the save sent (their paths, and none approved
after it). Else the card and the state say which: "changed since it was saved" (the design, or its approved examples), "saved
at a newer version".

**The prompt** (`nxSysPrompt(id)`, sysPrompt's part): unfolded in the card, a read-only box, the line that says whether the
design was saved and on which branch, "Copy the prompt" ("Copied" for a moment; a copy the browser refuses leaves the text
selected and a note beside the button).

**The state after the address** (`nxRollState`, a part on `where` after the card piece's): "Draft of the system · 1 change · 3
page types redrawn · 1 to look at"; "Saved · for the developers to review" (then what there is to look at) when saved as above;
"· changed since it was saved"; "· saved at a newer version".

Lines changed in old functions (none is in a `see-frame` part):

| Where | The line |
|---|---|
| `sysMigrate`, first statement | `if (NEXT) return nxMigrate(path);` |
| `migShow`, the "gone" toast | `NEXT ? nxGone('migrated') : toast('That migrated page is not there any more.', 4000)` |
| `sysPush` | `(NEXT ? nxSysSave(CV.system) : dsPushFrom(CV.system, RP.d?.name))` |
| `dsPush`, its answer | `...(NEXT ? { version: plan.version, paths: plan.examples.map((x) => x.path) } : {})` (what was written, for the card; nothing is sent) |
| `bdAct`, the toast after Approve | `NEXT ? nxSysApproved(n, r.page) : toast(…)` |
| `bdTools`, two tooltips | `NEXT ? 'Redraw its page in this design' : 'Migrate its page to the draft system'`; `NEXT ? 'Save for the developers' : 'Push it to a design branch'` |
| `sysFrame`, a redrawn page's frame, before its document is drawn | `if (NEXT && !doc.defaultView) return;` (a frame taken off the board while its page was being read: today's code throws there) |

Parts added with `nxOn`: `sysLoad` (the run of the board before is over, the card's reads start; the call passes on),
`sysPrompt`, `bdAct` (the guarded tools, above; a page deleted is let go; every other call passes on), `list` (the card is put
first; a frame the card is about opens it when selected), `card`, `drawn`, `where`, `frame:what` (a redrawn page's grey word: "a
draft", "to look at", "approved", "for version N"; it is also where the card learns that the board was drawn again). No new
seam name is called.

The menu's row "Migrate this page" is not drawn: a rule on `.menu button[data-a="migrate"]` under this piece's comment in
`NX_CSS`, where the other rules of the section stand (the tokens of step 0 only).

The section is "next: roll-out and save". Its state is `NX.sys.roll` and `NX.sys.prompt`.

For tests, `window.__slNext.system()` gains `roll: [{ type, kind, path, state, words, why }]`, `prompt` (the prompt's text once
read) and `design: { id, name, open, first, faults, plan: { pages, calls, types, total, says }, run, review, told, stale, reads,
takes, saving, said, saved: { branch, pr, version, same, as, examples, words }, bar, promptOpen, buttons, live, text }`;
`window.__slNext.rollHold(n)` holds a press to its first n page types (0: all), and the card says the held number before the
press; `window.__slNext.rollPatience(ms)` sets how long a page asked for is waited for.

`test/smoke/next.d/10c-rollout-save.mjs` holds ten steps, on a server of its own (the eleventh port after `next.mjs`'s): what
the card says before the press, a press made by code, two at a time; a refusal for the hour and for the day, a failure with
markup in its words, Stop, folded, a reload; "Also this page", a page type's tool, today's hook, Approve, Delete; a save
refused, not confirmed, failed, written with its record not kept, and saved, with what it sent; a design that moved on, the
prompt and Copy, the coverage's line, a page that comes back for a later version; a read that fails and "Try again", the light
theme; clicks made by code right after a person's press and inside a held key, 50 each, against every guarded tool; a change
that lands while a design is saved; pages redrawn and approved elsewhere, a reload while pages are being redrawn, a roll-out
from a design that moved on; and with the switch off today's migration, push and coverage, what they send compared with what
the new interface sent, the menu's row, a phone. The fake model answers a migration with the page's own document
(`test/smoke/server.mjs`, `MIGRATE_DROPS`). A step counts what the page asked for only after `settle` (two frames, then a call
of its own answered).

### designs (`next-10d-designs`)

Not built yet.

### saving (`next-11a-saving`)

Not built yet.

### a board's saves (`next-11b-board-saves`)

Not built yet.
