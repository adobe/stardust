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
  under it when there is no room. A menu, the references or a start card is docked over it and it stays in sight (“the toolbar”,
  under “The pieces”); it gives way only under the sign-in gate's card and under the older redesign's docked card.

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
| `nxBarSay(html, ms)` | the toolbar | landed: the toolbar's passing line, as markup, for 4 s when no time is given (“the toolbar”, below); a toast where the line cannot be read |
| `nxBarStand(key, o)`, `nxBarStandOff(key)` | the toolbar; saving gives the real states | landed: a state that stands on the toolbar's line with at most one small button, `o` is `{ html, button, run, tip }`; a toast once where the line cannot be read |
| `nxNote(el, text, o)` | the boards' conversation (built there, for saving too) | built: a note beside the control that was pressed, in the page or in Stardust, for five seconds (`o.ms`) or until the next press; with no control in sight, over the toolbar; `true` when shown |
| `nxUndo()`, `nxRedo()` | the undo line | what Command-Z and Shift-Command-Z do today: Edit's own while a change is edited, else the open card's sliders; `true` when it was handled (Edit's own stack answers `true` with nothing to take back) |
| `nxUndoCard(t)` | the undo line | the last change of the card's part that is on is switched off; `true` when there was one |
| `nxWidth(w)` | width | built: the page at a phone's or a tablet's width (“width”, under “The pieces”); `true` when it then shows as asked, `false` where it cannot |
| `nxWhere()` | where you are | built: the address and the state as the screen says them (under “where you are”) |
| `nxStepOut(o)` | out and in | built: from a page to its board, in place (under “out and in”) |
| `nxStepIn(id, o)`, `nxBoardLeave()` | out and in | built: from a page's board into the page, in place; on a block's and the design system's board still today's link back, a load |
| `nxGoPage(path)` | the first of just ask and the site as found | built (under “the site as found”): a path of this site only; at full size the page is loaded; on a page's board its frame is selected; from the site and from a block's board the page is gone into |
| `nxMove(m, o)` | just ask | built: one of the seven moves, checked and run (“just ask”, under “The pieces”); a promise of `true` when the move was made, of `false` when it was refused |
| `nxUnsaved()` | the boards' conversation | built: the open page's changes that are on and in no saved version, with no call, each `{ id, threadId, kind: 'change', on, page, title, part, at, thread }` (a new page's thread is not a part); what a board adds and what was saved lately: `nxProgress()` (under “the boards' conversation”) |
| `nxSayFor(threadId)` | the boards' conversation | built: returns the function that says a line (markup) in the card of the run whose thread this is: a line that ends with “…” is its live line, a result or a failure a line of its own, and all join the run's sentences; with no such card, today's toast |
| `nxFrameAct(n)` | the boards' conversation | built: `{ words, k, quiet: [{ words, k }] }` for a node of the board (`k`: the tool of the frame's own toolbar the button presses; `'full'`: it steps into the frame), or `null` when the frame has no action in words |
| `nxLabel(n, el)` | the boards' conversation | built: the row above a frame, drawn (the seam in `bdLabel`); `el` is the frame's node, its own when left out |
| `nxSysSave(id)` | roll-out and save | built: “Save for the developers”: today's push (`dsPush`), said in the design's card; a promise of `{ saved, branch, pr }`, `{ cancelled }` when the save card said no, or `{ error }`; `null` when it did not start (a save, a roll-out or a change under way; a design that moved on). With the switch off: today's push through the window |
| `nxPressed(b, e, o)` | roll-out and save (for any control of the new interface whose press costs, writes, approves or deletes) | built: whether the person pressed the control `b`: the press started on it and ended on it (“roll-out and save”, “A person's own press”). `e` is the click; with none, the newest click the window saw that is still being handed around. `o.own`, `o.event`, `o.past`: the other pieces' conditions |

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
| `dropDrafts`, its test | `&& !(NEXT && nxDraftKept(t))`: a draft whose question waits (or whose answer is on its way) is kept, with the question and the request's words in its card |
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
  “Your taste”, the last of the list, with no number. It never opens the panel: it is kept until the panel is open, and while
  it is kept unseen it is not marked as asked for the tab (`nxTasteMark`), so a page loaded again brings it again.
- A question is asked for a comment's first request, so its comment is still a draft with nothing in it. The draft is kept
  while its question waits (`nxDraftKept`): Escape, the panel's cross and another part chosen fold the card, and the question
  waits in it with the request. The words of a request are never dropped with its question (`nxWordsKeep`, `nxQuestionBack`):
  a question that gives way to another, and Skip, put them in the ask of its card, after what is typed there; the cross of the
  page's own card, and a question whose comment is gone (`nxQuestionGone`, at every draw, which also frees `XR.q`), put them in
  the ask with no card. Delete, and a request sent in its place, close the question.
- The cards of the overlay's own: `nxOwn`, `nxPage`, `nxOwnTidy`, `nxOwnDrop`.
- A failure: `nxAgain` (“Send again”), `nxWordsBack` (“Change the words”), `nxFailReq`, `nxAskPut`. A request with no answer and
  nothing at work on it reads “No answer came.”, also after a reload (at full size, on a plain comment).
- The requests that wait: `nxWaitAdd(t, text, refs)`, `nxDrain(t)`, `nxDrainIdle`. They are sent one by one when the work ends,
  and stay waiting while the card holds a failure or a question, and while the card is done with. A request sent from the ask at
  a part whose card works waits too (`nxAskWaits`, one line in step 1's `nxAskGo`).
- “more”: `nxDone(t, on)` (“Done with this” and “Bring back”: `thread/resolve`, after `keepLive`), Delete with its question in the
  card (`deleteThread`). “Done with this” is off while the card works or has requests waiting (`nxDoneOff`). The cursor stays in
  the card: on Cancel after Delete, back on “more” after Cancel or Escape (`nxCursor`), on the card a row of the list by day
  opened (`nxCursorCard`). The list by day is left when a card opens, a request is sent or the panel closes.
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

**Tests.** `test/smoke/next.d/02b-card.mjs`, 23 steps: a change and its card; Undo and Compare; the note's cap; with the panel
closed, the number on the part and the report at the part; the page as it is; Fit clear of the panel; a question in its card; a
failure in its card; a request that waits; a finding, across a reload, and Leave it; more, the list by day and Bring back; the
menu behind the title and the taste question; what an add-on says, a start card on the toolbar, words typed at a part; a tool that is not here, a request with no answer and a
switch the server does not keep; no marks
on a node; with the switch off, the same words as today's toasts; then what a review found: a question that waits is kept with its
request; a request sent from a part while its card works waits; the list by day gives way to the cards; the taste question not seen
is asked again; “Done with this” is off while the card works; the cursor after Delete, Cancel and a row of the list by day; Skip
and the cross of the page's own card keep the request's words. In `test/smoke/forwarded.mjs`, the steps that need a card's picture
use, with `E2E_UI=next`, the picture of an add-on's entry in the open card: the new card draws no older redesign run, so no
thumbnail of one (three steps where the picture fails; four more: the picture keeps the API's own address and makes no blob URL, a
401 on it asks who is signed in once and raises the gate, a picture of another origin is given its address and not fetched, a card
drawn behind the gate gives its pictures no address of the API's). Two more of its steps read the new interface with the switch on:
a passcode's refusal is read in the request's card (no gate), and Resolve is “Done with this” (it stops when the gate comes while
an add-on keeps). One step is not made with the switch on, and says so (`◌`, “not made: …”, never a plain pass): “an overlay-built
bare-origin image outside api is not requested after the gate” is about an address the overlay builds for an older redesign run's
thumbnail, which the new card never draws; it shows in its place that the address is on no picture and is not asked for, and that
the new card's own pictures of the API's are neither asked for nor given their address behind the gate.
`packages/figma/test/ui.test.mjs` holds the Figma add-on's
part: its entry with no face in the new interface and as it was with it off, and its words about a comment through `kit.say`.

### the toolbar (`next-03a-toolbar`)

The toolbar says where one is, what a click does and how the page is shown. It holds no input, never acts on a thing and keeps its
width. It is a second element, `.nx-bar`, beside today's toolbar: today's stays in the tree, not drawn (its buttons are wired at the
top level, and a phone draws with it), and `bar` names the new one while the switch is on, so what measures or marks the toolbar
follows it (`dock`, `placeBar`, `closeMenu`, the ask's place, the first-time card's place).

Its places, in order, each a button with its name in `data-n`: `mark` (its menu) and `board` (B) | `point` and `use`, one switch of
two (V) | `used`, “As it is used” (D), and `width` | `changes` (C) and `versions` | the line of words, with at most one small button |
`close` (Esc). The pill follows `DESIGN.md`: 16 px rounded, 6 px padding, 40 px places with 19 px icons and 10 px corners, centred
14 px above the bottom edge, solid navy (white over a blur in the light theme); the mark is white on its deep tile in both themes.
A place that is lit is a square in the fill pair. A place that cannot work here is drawn at 38%, says why in its tooltip, and says
it on the line when it is pressed. Tooltips are today's one white label (`barTipOn`): a name, an em space, its key.

- **The mark.** A press opens the menu; a press that moves more than 4 px drags the toolbar, which stays where it was left
  (`placeBar`, `sl:barpos`, as today); a double press puts it back. In a wall's tile a press tucks the toolbar to its mark, as today.
  While its menu or the key card is open it wears a ring in the fill colour; while Stardust works, a softer ring, and the mark breathes.
- **Behind the mark** (`nxMarkMenu`, drawn with `openMenu`): the person first (“Signed in as …” with the address and “Sign out”;
  the sign-in's own label when signed out; where the host carries the sign-in “Signed in as …”, “Checking who is signed in”, or
  “Who is signed in could not be checked” with “Try again”; no row where there is no sign-in), then the rows of today's menu that
  stay, with today's names in `data-a`, today's conditions and today's handlers: `theme`, `memory`, `design`, `improve`, `migrate`,
  `why`, `split` and `wall` (with the extension, when the feature is on), `key` (“What the toolbar says”, where “Take the tour”
  stood), `reset`, `close`. Not there: the older redesign's row, “New page”, “The page's board”, the tour.
- **The key card** (`nxKeyCard`): five questions, each with the places that answer it, drawn as a menu.
- **Point or Use.** Always one. `point` is `setCm('select', true)`, `use` is `setCm('select', false)`: they set, they do not switch;
  V switches. Pointing is on at the first open in a tab (`nxPointAtStart`: not in Save mode, on a touch screen, in a wall's tile,
  with the toolbar switched off, or on a board); across a reload the tab keeps the choice, as today.
- **The line of words** (`nxWords`), in a slot 268 px wide, so the toolbar never changes width when the words do; words that are
  cut stand whole in the tooltip. One line at a time, the first that holds: a set-up state that stands, with at most one small
  button (`nxBarStand`); what just happened, for 4 s (`nxBarSay`); a way of clicking or showing that is on (“Keeping references ·
  click a part · Esc ends”, the width view's words, “Using the page · V to point at parts again”); what is changed (“2 parts
  changed”, with “, the last yesterday” when the newest change is from an earlier day); else nothing. The count (`nxChanged`) is the
  cards the panel numbers that have a change on the page. Where the line cannot be read (the toolbar switched off or tucked to its
  mark, its line folded away, Stardust hidden) a passing line is today's toast, and a standing state is a toast once, with its
  button. What passes while a state stands is a toast too, so that it is not lost. Behind the sign-in gate the line says nothing.
- **The room beside the panel.** `nxBarSync` sets `--nx-room` on the host to the room the open panel takes (its width and its
  distance from the right edge: 372 px), and the toolbar centres in what is left. Where less than 740 px are left, the line folds
  away (`.nx-tight`) so that the places still fit.
- **Docked over the ask.** A menu, the references or a start card is docked over the ask when the ask stands above the toolbar, and
  the ask stays in sight (until this piece it gave way). A menu and a start card are as wide as the ask (460 px, more when they ask
  for more), the references as wide as the toolbar; none has a notch (the place that opened it is lit). The ask gives way only
  under the sign-in gate's card and the older redesign's docked card; and, by the card's rule, the panel's foot holds no ask
  while a start card is up and no card is open. A press on Stardust outside a menu and outside the toolbar closes the menu.
- **The board where the page's board is switched off** (the server's list holds `variants`): drawn off, with its reason. On a
  board the place is the way back, whatever is switched off.
- **The keyboard.** Every place shows the focus ring. The menu stands before the toolbar in the tree, so a menu opened from the
  keyboard takes the focus on its first row (`nxMenuFocus`; the key card on itself), and the place that opened it gets the focus
  back at Escape or after a row pressed from the keyboard (`nxMenuBack`). Opened with the pointer a menu takes no focus, and a
  place pressed with the pointer does not keep it. The places with a menu say `aria-expanded` and promise no popup role.
- **The sign-in gate** (`nxShut`): the first-time card and the width view are taken away, the panel is closed through
  `nxPanelClose('gate')`, “Changes” is not lit, and what the line was saying ends.
- **Escape.** A menu or the key card closes before anything else, before Save mode ends (a listener of the toolbar's own; a field of
  the menu keeps its own Escape). `nxEsc()` closes the first-time card, else the width view, when neither closed by its own
  listener, before Stardust closes.

The lines added to old functions (plain form: only this piece enters them), and the lines changed in place:

| Where | The line |
|---|---|
| the markup, after today's toolbar | `${NEXT ? '<div class="nx-bar" role="toolbar" aria-label="Stardust"></div>' : ''}` (empty here; `nxBarMount` fills it) |
| `bar` | `const bar = $(NEXT ? '.nx-bar' : '.bar');` |
| `versionsMenu`, its last line | `NEXT ? nxBarItem('versions') : $('.views')` as the button the menu opens from |
| `dock`, the box it docks on | `const b = NEXT ? nxDockBox(el) : bar.getBoundingClientRect();` |
| `startFrom`, first statement | `if (NEXT) return nxBarFrom(c);` |
| `saveToggle`, its toast | `if (!NEXT && !S.board.length) toast(…)` (the line says it while the mode is on) |
| `forwardedShut`, first statement | `if (NEXT) nxShut();` |
| the last Escape handler, before `toggle()` | `if (NEXT && nxEsc()) return;` |
| `firstUse`, first statement | `if (NEXT) return nxPointAtStart();` (the first-time card's line after `setCm` is gone) |
| `openLinkedVersion` | `NEXT ? nxBarSay(…) : toast(…)`: “Showing ‘name’” on the line |
| `nxAskWhere` (step 1's) | one clause: `if ($('.startwrap > *') && (NX.panel?.open || gated || $('.startwrap > .card.docked'))) return null;`. The ask is nowhere under a start card only while the panel is open (the card's rule), under the sign-in gate's card and under the older redesign's docked card; no longer under every menu, the references or a start card |
| `captureScreen`, its list | `.nx-bar` joins the pieces of the interface a picture of the screen names (kind “toolbar”) |
| the menu's handler | the reset is lifted out, word for word, into `resetPage()`; today's row calls it, and so does the new menu |
| the person's menu | the sign-out is lifted out, word for word, into `imsSignOut()`; today's row calls it, and so does the new menu |
| the first-time card, its first row (`nxFirstShow`) | `nxMarkSvg(16)` in place of the four-point spark: the row begins with the icon the mark has on the toolbar |

The parts:

| Seam | The part |
|---|---|
| `slKeys` | `nxKey`: it takes no key and passes each on. While the switch is on today's table does what the places do: V is `setCm('select', …)`, C is `nxPanelToggle` (the card's seam in today's Comments handler), B the way back from a board or the page's board, D the Usage data tool. So out and in takes B and the signals take D when they are there, and no later part is cut off. The part only brings the toolbar up to date after the key |
| `drawn` | `nxBarSync`: what is lit, what is off, the room, the line |

The stubs replaced in place: `nxBarSay(html, ms)` (markup; 4 s when no time is given), `nxBarStand(key, o)` (`o` is `{ html, button,
run, tip }`: the button's label and what it does, or `button: { label, run }`; set again under its key it is drawn again; with
several keys the first set shows) and `nxBarStandOff(key)`.

The section “next: the toolbar” holds `NX.bar`; the icons (`NX_BAR_I`, `nxBarSvg`, `nxMarkSvg`, `nxBarBars`); `nxBarText`;
`nxBarMount`, `nxBarDrag`; `nxBarItem(name)`, `nxBarFrom(card)`; `nxBarPress`, `nxBarAct(name)`, `nxBarTuck`, `nxBarBoard`,
`nxBarUsed(from)`, `nxBarWidth`, `nxMenuFocus`, `nxMenuBack`; `nxKey`; `nxBarUsedWhy`, `nxBarBoardWhy`, `nxBarWidthWhy`, `nxBarEdited`,
`nxBarVersion`, `nxBarSync`; `nxChanged`, `nxBarDay`,
`nxBarMode`, `nxWords`, `nxBarReads`; `nxPerson`, `nxMarkMenu`, `nxKeyCard`; `nxPointAtStart`, `nxEsc`, `nxShut`; `nxDockBox`,
`nxDockTick`; two listeners on the window (Escape, a press), two observers (a card coming to the toolbar, a menu closing). Its rules
are under “next: the toolbar” in `NX_CSS`, every one under `.nx-bar` but four: today's toolbar is not drawn, no notch on what is
docked, and the key card's inside a menu. Nothing in `NX_PAGE_CSS`. Tracked: `bar` with `place` (and `row` for a row behind the
mark, `moved` for a drag); `says` with `text` and `kind` (`passing`, `standing`).

What it calls of other pieces: `nxPanelToggle` (Changes); `nxStepOut`, or `nxB` when out and in is there (the board); `nxWidthMenu`,
`nxWidthWhyNot`, `nxWidthSays`, `NX.width.w` and `nxWidth(null)` (Width: its menu, why it is off, its words on the line, whether it
is lit, and leaving the view at Escape and at the gate); `nxFirstAway` (Escape, the gate); `usageBtn` (“As it is used”, in `nxBarUsed`: the signals replace that one body, and what lights the place and draws it off
in `nxBarSync` and `nxBarUsedWhy`).

For tests, `window.__slNext.bar()`: `items` (the places drawn, in order), `lit`, `off`, `words` and `button` (the line's words, and
its button's label or `null`), `width` (the toolbar's own), `person` (`{ state: 'signed' | 'out' | 'checking' | 'unknown' | 'none',
name }`), and more than the plan gives: `tips` (each place's tooltip), `busy`, `folded`, `room`. `window.__slNext.bar.say`, `.stand`
and `.standOff` are the line's three functions. `test/smoke/next.d/03a-toolbar.mjs` holds its rules: the nine places, nothing to
type in, one width at rest, with a part selected and with the panel open; Point or Use, always one, and Use giving the page back
to its visitor; the keys, never with a modifier, in a field or while closed; behind the mark, the key card and a menu over the ask;
the line and its order (what passes while a state stands is a toast); Versions and a version opened from a link; Width from its
place; the mark dragged, keyboard focus, and the focus in and out of a menu opened from the keyboard; the reset; a block's board;
D and B from a page; a narrow window (a standing state's toast keeps its button); and today's toolbar, menu and keys with the
switch off. In `test/smoke/forwarded.mjs` the steps that read the toolbar ask the page which one it draws; “the gate closes tools
and menus” holds, with `E2E_UI=next`, that the panel is closed, “Changes” not lit and the line empty behind the gate. The steps of `next.mjs` and of the pieces before this one
that pressed today's toolbar press the new one.

Until the pieces around it land: the board is today's way out and back (a load on the way back); “As it is used” is today's Usage data tool; the standing line has no real state.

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
| `firstUse` | no line of this piece any more: the toolbar's `if (NEXT) return nxPointAtStart();` is its first statement, so the first-use line is not drawn and pointing is turned on by the toolbar's rule (“the toolbar”, above) |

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
the steps, the count of steps that can be put back, the marks, and the words the line said last. No hook takes a step back: a
card's Undo is its button, pressed, and ⌘Z (the smoke presses them: `cardUndo` in `test/smoke/harness.mjs`).

**Tracked:** `undo`, with `{ kind, back, card }`, each time a step is taken back or put back.

**Tests:** `test/smoke/next.d/04c-undo-line.mjs`, eight steps on pages of its own (`/line`, `/line-b` … in `test/smoke/server.mjs`;
the fake model gains a change that names another as the one it takes the place of): one undo across four kinds; a card's Undo;
a change that took the place of another, taken back; the switch, a version saved and a version opened (the two events heard by
every part, a version that cannot be opened); after a reload; words said as typed, a server that stalls or fails, a step that
fails as it is made; which keys the line takes, and that a key with nothing to take back stays the page's; and, with the switch
off, the keys as they are today. The loader takes a file named with its piece's letter.

Raised by another piece: `NX.lineBusy` is also raised by a draft at full size, from the moment a draft stands in the document
until the page is back (`nxDraftDraw`, `nxDraftAway`, under “a draft at full size”). The page's comments are set aside and its
changes are off the page then, so a draw would find no change and the line would drop every step; with the counter raised the
line adopts nothing, and it is as it was when the page comes back. Command-Z is taken there too, before the line's own part.

### by hand (`next-04d-by-hand`)

What is faster done than said is in the same card as what was asked. The sliders of a part are rows in its card; a slider, a
handle on the part, words typed in place and a dropped picture are each a line of that card. The tuners' own model (`TN`, `tnSet`,
`tnScrubOn`, `tnScrubOff`, `tnApply`, `tnKeep`) is shared and does the work, as today (`TUNERS.md`, "By hand").

**The section** `next: by hand` holds:

- The rows: `nxTunersHtml(t)`, `nxTunersWire(c, t)`, `nxTunersRefresh(t)`, `nxTunerHot(tk, on)`. A row is the label (it drags, ⇧
  ten times faster; the part's name is left out of it), a thin track with its knob, the value (a field when clicked; ↑ ↓ step it)
  with its start value in grey before it once moved, and ◇ for a token of the site. A colour is a disc and its value; words are a
  field; a dropped picture has no row. The rows carry today's class names where something reads them by name (`.tnf`, `.tns`,
  `.tnc`, `.ein`, `.etok`): ⌘Z in a slider's field (`inTuner`), the handles' lit row, the tests. A card that is built again gives the
  cursor back to the control that had it.
- Which sliders a card shows, and the hand moves. `nxTunerLive(t)`: the card's live sets, every set but one whose change is off the
  page (a set with no change yet is live). A card may hold several: a set made by hand and a request's, two requests'. Where two
  hold a slider on one property of one part the later one is the page's: the earlier is shadowed (`nxTunerShadowed`) and has no
  row and no handle. `nxTunerSets(t)` is what the card shows (none while it shows its part as it was); `nxTunerSet(t)` the set the
  handles are for; `nxTunerSetFor(t, prop)` the set a drag on the selection's box moves. `nxTunerOwner(t, key, eid)` is the set
  that owns a slider: the one the gesture was made on (a gesture's items keep its entry, `eid`), else the last live set that
  holds it. `nxHandSetFor(t, el, kind)` is the set that takes words or a picture: the live set that already holds that part's,
  else the last live set, else a holder entry of its own; never a set whose change is off the page.
- The card's lines: `nxCardValues(t, e, out)` joins the hand's values into the change's measured lines, one line for each property
  from its first value to its last; `nxByHand(t)` says what the hand moved, in every live set of the card (numbers and colours, words,
  pictures, how many, whether every gesture was on the page) and `nxHandSays` makes the one sentence of the grey line; `nxHandAnswer(t, A)` puts them in the
  card's answer (a holder entry's own words are not drawn; "Picture replaced" with the two pictures); `nxHandCount(t, reqs)` is the
  folded card's count; `nxHandWord(t)` the tag's words ("words changed"); `nxHandCard(t)` gives a card made by hand its number.
- Behind a host's sign-in (forwarded): the second of the two pictures has an address of the API's (the API keeps a dropped
  picture). Once that sign-in has ended, `nxHandPics` gives no picture an address of the API's, so a card drawn behind the gate
  asks the API for nothing (as `imgUrl` gives none to a card's other pictures). Before the gate the markup is what it was.
- The weight's handle: `nxWeightHandle` ("B" after "Aa"; a drag sideways steps the weight by 100 for every 14 px) and
  `nxWeightShift` (the tracking's chip steps aside for it).
- What the toasts of words and pictures become: `nxHandSay(kind, el, words)`. `part` and `drop` are notes (`nxNote`); `placing` is
  the card's work line while the picture's part has a card (`nxTell`'s line of work), else a working tag on the picture; `failed`
  is one small line of the card ("Not placed: …", through `nxTell`, until the next try), else a note on the picture; `placed`
  says nothing.
- `window.__slNext.tuners(tid)`: the rows as the card draws them, `[{ key, label, kind, value, from, by, off, token, drawn }]`.

**Lines added to old functions** (each behind `NEXT`, none in a marked part):

| Function | The line |
|---|---|
| `tnWire` | `if (NEXT && c.classList.contains('nx-card')) return nxTunersWire(c, t);` first |
| `tnRefresh` | `if (NEXT && nxTunersRefresh(t)) return;` first (it answers false for a card that is today's, the docked one) |
| `tnhRowHot` | `if (NEXT) return nxTunerHot(tk, on);` first |
| `tnhKind` | `if (p === 'font-weight') return NEXT ? 'weight' : null;` |
| `tnhMake` | `if (kind === 'weight') return nxWeightHandle(t, e, tn, el, add, set);` and, where the tracking's chip is put, `+ (NEXT && kind === 'track' ? nxWeightShift(t, e, el) : 0)` |
| `tnhEntry`, `tnBox`, `tnHandle` | the set is `NEXT ? nxTunerSet(t) : …` (`nxTunerSetFor(t, prop)` in `tnHandle`; today's choice after the colon, unchanged) |
| `tnOwner` | `(NEXT && nxTunerOwner(t, key, eid)) \|\| <today's answer>`; its callers `tnScrubOff`, `tnSwap` and the undo line's `nxHandStep` pass the item's `eid` |
| `tnSet`, `tnSwap` | a gesture's item keeps its entry: `...(NEXT ? { eid: e.id } : {})`, carried through an undo |
| `tnhSync` | a shadowed slider has no handle: `if (tn.off \|\| (NEXT && nxTunerShadowed(t, e, tn))) continue;` |
| `tnWordsTuner` | the set that takes the words or the picture: `NEXT ? await nxHandSetFor(t, el, kind) : tnSetFor(t)` |
| `tnTextStart`, `tnImageDrop` | `if (NEXT && nxHandOff(true)) return;`: on a draft shown at full size nothing is changed by hand, and the toolbar's line says "A draft is changed by asking." (`nxHandOff` reads `nxDraftOn`, the piece "a draft at full size", only where that function is in the file; `nxTunerSets` answers none there too, so no rows, no handles, no box) |
| `tnThreadFor` | the entry it adds: `{ author: 'stardust', text: 'Edited on the page.', ...(NEXT ? { kind: 'hand' } : {}) }` |
| `tnWordsTuner`, `tnImageDrop` | each of the eight toasts: `NEXT ? nxHandSay('<kind>', <element>, '<words>') : toast(…)` |
| `tnKeep` | `...(NEXT ? { learn: true } : {})` in the body of `proposal/tune` |

**Lines of the card's section** (`next: the card and the panel`) that call this one: `nxNumber` (a card made by hand counts),
`nxWord` (the tag's words), `nxLines` (the hand's lines, in place of today's "Tuned by you" wording), `nxAnswerOf` and `nxAnswer`
(the sentence, the pictures), `nxSliders` (the rows), `nxFoldHtml` (the count), `nxWorkOf` (a holder entry is no answer).

**Stored and sent:** a tuner's `by`; an entry's `kind: 'hand'` (through `thread/add`, which keeps it); `learn: true` in
`proposal/tune`. Nothing else. Rules under `/* next: by hand */` in `NX_CSS`; none in `NX_PAGE_CSS`.

**Tests:** `test/smoke/next.d/04d-by-hand.mjs`, nine steps on pages of their own (`/line-h` to `/line-l`, `/line-v` to `/line-z`; the fake gives a second
slider, the weight, for a request that names it): the rows (a label dragged, a value typed, one line for each property, ⌘Z in the
field, no rows and no handles while Compare is lit, `learn` and `by` as posted); the handles with "B" (its place, its drag, the
row it lights, the sentence, the folded count); words typed in place (a card with its number, the line, the sentence, the tag,
the entry of kind `hand`, kept across a reload); a dropped picture (the working tag, the card, the two pictures, the card's work
line for a second one, one that does not arrive); two requests on one card, then its slider (kept on the set the row is of, taken
back, there after a reload); a change by hand that a request follows (it stays in the card); words typed twice with a request
between (one slider, from the page's own words), and words on a part whose change is off (it stays off); two pictures on their way
at once; and, with the switch off, today's rows, no handle for the weight, a
tuning kept without `learn`, today's entry and today's toasts. In `test/smoke/forwarded.mjs`, with `E2E_UI=next`, three steps hold
a card with a picture replaced by hand: drawn behind the gate it asks the API for nothing (under a path of the host, and with the
API at the bare origin), and before the gate its second picture keeps the API's own address, makes no blob URL, and a failure of
it is followed by the check of who is signed in.

### the quick edit (`next-04e-quick-edit`)

A part is tuned with no request (`TUNERS.md`, "The quick edit"). The ask has an icon, after the words and before the reach and
send, while it has one part with no sliders yet: at a part, and in the card of a comment. Never above the toolbar (there is no part), on a touch screen, on a
board, on a draft shown at full size (by hand's guard, `nxHandOff`), on the page itself, on a request about several parts, or on a
card that works, asks or failed.

**The section** `next: the quick edit` holds:

- Where it is offered, and the press: `nxQuickPart(at, t)` and `nxQuick()`. At a part the part becomes a comment first (the one it
  has, else a draft as a request makes it: `nxAskThread`), the words typed there go with it, and the panel opens on its card. The
  comment gets one entry that only the browser holds, `{ id: 'q…', author: 'stardust', kind: 'hand', quick: true, tuners: [] }`,
  and `POST /api/tune/offer` is asked once with `{ part, selector, html, css, reach }` (the part's name, its markup through
  `compactHtml` when long, 8,000 characters at most, the CSS that applies to it through `cssPack`, 4,000). It answers
  `{ tuners, tunote, from }` and stores nothing.
- While it chooses: the card's live line "Choosing what to tune here…" (`nxTell`'s line of work), a spinner in the tag and a dashed
  outline on the part (`nxQuickMarks`, after each draw), and in the card's ask Stop in the place of send and the grey words "Or ask
  for a change to …" (`nxQuickAsk`). `nxQuickStop(t)` takes the entry away; the answer of a call that was stopped, or whose card
  is gone, is not looked at. A request sent meanwhile, or while the sliders wait, takes their place, and so does a request that is
  asked a question first (`nxQuickDrop`, on `reply:sent` and `reply:asked`). A call the server refuses says the server's sentence
  (`nxQuickRefused`: the passcode in today's words); one that did not reach it says the quick edit did not answer.
- What is taken of the answer: `nxQuickShape` reads each tuner again (a number or a colour on one selector; its label and its why
  are only ever drawn as text), `nxQuickInPart` holds its selector to the part (it must match something in the part and nothing
  outside it; at a wider reach, what it matches elsewhere must be in a block of the reach's name), `nxQuickClips` leaves out the
  framing of a picture (`scale`, `translate-x`, `translate-y`) whose frame does not clip, and `nxQuickFill` fills the rest from
  the page (`tnFill`). With none left the card says why: the server's sentence, else "Nothing here can be tuned by hand: ask for a
  change in words."
- Ready: the rows and the handles are 4d's (`nxTunerSets` shows a set that has no change yet); the card's one grey line is
  "Nothing is changed yet. Move a handle on the page or a slider here, or ask." (`nxQuickAnswer`). The card has no number, no Undo
  and no Compare: nothing is changed.
- The first keep: `nxQuickKeep(t, e)`, when the first gesture ends. The draft is saved (`saveDraft`), the comment's stack and its
  steps on the line follow its new id (`nxLineRekey`), an entry of kind `hand` is added (`thread/add`, as words typed in place add
  one), the set and the change the gesture made move onto it, and it is kept as any tuning (`proposal/tune`, with `learn`). Where
  the draft is saved another way before a slider moved (words typed in place, a dropped picture), the sliders join the entry made
  for that change (`nxQuickSched`). A save that is refused is said under the sliders ("Not kept: …"), not as a request that
  failed, and tried again at the next gesture; the set moves to its stored entry only once no gesture runs.
- A part left with nothing moved leaves no card: `nxQuickIdle(t)`.
- `window.__slNext.quick(tid)`: `'idle' | 'choosing' | 'ready'`, for a comment (the open one when none is named).

**Lines added to old functions** (each behind `NEXT`, none in a marked part):

| Function | The line |
|---|---|
| `tnSched` | `if (NEXT && nxQuickSched(t, e)) return;` first (the first keep of a quick set is the quick edit's own) |
| `dropDrafts` | `(!t.entries.length \|\| (NEXT && nxQuickIdle(t)))` where it read `!t.entries.length` (a draft that holds only a quick set nobody moved counts as empty) |

**Lines of other sections of the new interface** that call this one: `nxAskEl`, at the end of its `draw`:
`nxEach('ask:drawn', el, at, t);` (an event every piece can hear: the ask was drawn; this piece adds its icon and Stop there);
`nxAnswerOf`, after `nxHandAnswer(t, A);`: `nxQuickAnswer(t, A);` (the grey line). Parts added from the section:
`nxOn('ask:drawn', nxQuickAsk)`, `nxOn('drawn', nxQuickMarks)`, `nxOn('reply:sent', …)`, `nxOn('reply:asked', …)`.

**Stored and sent:** nothing new is stored. Sent: `tune/offer`. The first keep sends what words typed in place send
(`threads`, `thread/add` with `kind: 'hand'`, `proposal/tune`). Rules under `/* next: the quick edit */` in `NX_CSS`; none in
`NX_PAGE_CSS`.

**Tests:** `test/smoke/next.d/04e-quick-edit.mjs`, six steps on a page of its own (`/quick`, at an address for each step: a
heading, a picture in a frame that clips and one in a frame that does not, a title whose answer is not to be trusted, a rule, a
title whose answer comes late). The icon, the sliders at the page's values and nothing stored, then the first handle: one
comment, one entry of kind `hand`, a change `pt…`, the tag's number, "By hand, on the page.", ⌘Z on the stack that followed the
new id. Choosing (the live line, the tag, Stop), a part left untouched, a request in the place of sliders nobody moved. What is
offered held to the part: a tuner on the page's body, one on the part and another title, one on nothing, markup in a label, a
zoom only where the frame clips, nothing to tune. Words typed in place while the sliders wait. After its review: a refused call's
sentence, a first keep refused and tried again, a row held across the first keep, a question in the place of sliders nobody moved.
With the switch off: no quick
edit anywhere, nothing offered, a tuning kept by today's save, a draft that goes or stays by today's rule. The smoke's server
answered `tune/offer` itself, in the route's shape, until the server had the route (`server.mjs`: it steps aside now that `llm.mjs`
exports `quickTuners`), and its fake model answers the quick edit's call by what the part is.

### more to tune (`next-04f-more-to-tune`)

What the retired Edit panel offered is folded at the foot of a card's sliders (`TUNERS.md`, "More to tune"): one line, "More to
tune", then eight groups, each folded: Layout, Size, Typography, Fill, Stroke, Corner radius, Effects, Visibility. A row is a
slider, a colour or a choice, at the page's own value. It is on a comment's open card on one part of the page, with a pointer; not
on a board, not on the page itself, not while the card works, asks or failed, not while it shows its part as it was, not when its
change is off the page. A card with no sliders has the fold alone.

**The section** `next: more to tune` holds:

- A choice, a keyword as a slider (`kind: 'choice'`, `unit: ''`, no range): `NX_CH`, the closed list of properties and values (the
  server's own, `tunerList` in `proposal/tune`); `nxChoiceFonts` (the families the page has loaded; one whose name has other
  letters than the basic alphabet is not offered, and the row says which); `nxChoiceFill`, `nxChoiceTakes` (today's `tnFill` and
  `tnTakes` hand over: the computed keyword is read, a border's style on its top side, and compared; a shadow and a font are
  written and not measured); `nxChoiceRow` and `nxChoiceWire`, its row among the card's sliders (a list, its start value in grey
  before it once it moved; choosing is one gesture).
- The fold: `nxMorePart(t)` (where a card has it), `nxMoreDefs(el)` (the rows a part can have: the flex rows only on a flex part,
  the gap where there is one, four sides as one row while they are equal), `nxMoreGroups(t)` (the rows that are not sliders yet),
  `nxMoreCands` (a row's sliders as they would be made, at the card's reach: `nxMoreSel`), `nxMoreHtml(t)`, `nxMoreRowWire`.
- A row touched: `nxMoreTake(t, cands)` adds its sliders to the card's set and the row's control sets them, as one gesture (a
  step on the line of undo); when the gesture ends the card is drawn again and the row stands among its sliders. The set is the
  last live one that holds the slider, else the one the handles are for, else Stardust's last answer whose change is on the page,
  else a set only the browser holds until that first gesture ends (the quick edit's way: `nxQuickKeep` saves the comment and adds
  the entry of kind `hand`). A set holds 24 sliders at most: a full one takes no more, and the card says "This card holds 24
  sliders: ask in words for more." `nxMoreTuner(t, property)` is the same for one property.
- A choice put back to where it started, where that start value is not one the server keeps (a list item's `display`):
  `nxChoiceBack(t, e)`, from `tnSched`'s seam (first in `nxQuickSched`). The slider leaves the set and is a row of the fold again;
  the set's other sliders are kept as any tuning. When it was the set's only slider, a set only the browser holds goes with its
  change, and a stored one is retired (`nxChoiceRetire`: the change's ops as they are now, kept with the choice as one that is
  not set, then the set with nothing in it). Nothing is posted that the server refuses, and after a reload the page is as it was left.
- A gesture of a row of the fold ends once (`nxMoreRowWire`): the draw that follows takes the row out of the page, which fires
  its control's `blur`.
- `nxMoreSync`, on `drawn`: the fold is put into the open card after each draw (after the sliders, or in a block of its own), and
  the card's choice rows are wired. No line of the card's own code draws it.
- `window.__slNext.more(tid)`: `{ open, drawn, groups: [{ name, open, rows: [{ key, label, kind, value }] }] }`, or `null` where a
  card has no fold.

**Lines added to old functions** (a choice is a kind only the new interface makes; each line is reached only by one, and says so):

| Function | The line |
|---|---|
| `tnFill` | `if (tn.kind === 'choice') return nxChoiceFill(tn, el);` after the element is found |
| `tnSet` | `\|\| tn.kind === 'choice'` in what is set as it is (no rounding, no range) |
| `tnTakes` | `if (tn.kind === 'choice') return nxChoiceTakes(tn, el);` first |
| `tnHtml` (today's rows) | `if (tn.kind === 'choice') return '';` first in a row: a keyword has no row in today's card |

**This is the one place where today's functions take a branch that does not name `NEXT` in its test** (each names it in a
comment beside the branch, so a search for `NEXT` finds all four). The reason: a choice kept while the switch was on must still
be built as a keyword when the switch is off. With `NEXT &&` there, today's code reads the keyword as 0, finds that the page does
not take it, marks it off and takes it out of the change the next time another slider of that change moves; and its row would be
a number's with a keyword in its field. The branches are neutral: nothing makes a choice with the switch off (the only makers are
this section's, behind `nxMorePart`), a model's answer never carries one, and an entry stored before this piece cannot hold one.
The review of the piece tried both forms on a copy and ruled for this one.

**Lines of other sections of the new interface** that call this one: `nxTunerRow` (by hand), first:
`if (tn.kind === 'choice') return nxChoiceRow(t, tn, i);`. A part added from the section: `nxOn('drawn', nxMoreSync)`.

**Stored and sent:** a tuner of kind `choice` in `proposal/tune` (`{ label, selector, property, kind: 'choice', unit: '', value,
from, by }`). Nothing else. Rules under `/* next: more to tune */` in `NX_CSS`; none in `NX_PAGE_CSS`.

**Tests:** `test/smoke/next.d/04f-more-to-tune.mjs`, six steps on a page of its own (`/more`: a heading, a flex row with the same
padding on its four sides, a title whose quick edit comes late, a list). The fold under the sliders, its eight groups and the rows that
apply; Weight touched is one step and stands among the sliders; Case set to uppercase is a choice, one step, measured on the
page, taken back and put back, kept with its kind and `learn`, there after a reload. A flex row's rows; four equal sides as one
row and one step; hidden and back; a card with no sliders that takes its set from the fold; 24 as the most. After its review: a
track dragged and one stepped with a key, with no error on the page; a list item hidden by its only slider and shown again, by
the list and by ⌘Z, with nothing refused and the item shown after a reload. No fold while Compare is lit. With the switch off: no fold, no choice made or posted; a choice already kept has no row in today's card, is built as a
keyword and stays kept. The smoke's server kept a choice itself until `tunerList` read one (`server.mjs`: it steps aside now).

### a save's plan, and by hand one at a time (`next-04-save-plan`)

Two faults of step 4, each in a section of its own in `overlay.js`.

**A save's plan** (section `next: a save's plan`). A plan's ops run in their order on the page as the site serves it. With the switch
on changes come off and go back on in any order, so the page on screen can hold a later change, and an op read there was written
with a later change's class in its selector: it found nothing on the site.

With the switch on the plan is read from a copy of the page that is not shown. On the page a person is looking at no change
comes off, no script runs again, no element is made again, no field, focus, scroll or frame moves. One thing is still written on
the page itself, as today: where two like blocks have no class to tell them apart, the plan puts a class of its own on them
(`sl-mark-…`) while it reads the rules, and takes it off in the same task. A page's own observer sees those two changes.

- The copy is a clone of the document in a document of its own. No script runs there and nothing loads.
- In the copy the changes that are on are undone from their records, last first, from the first one of the plan with an op read by
  its element. What is undone is kept, so that it can be done again exactly as it was.
- Then the changes go back in the order they came on. A change of the plan goes back op by op: each op is planned on the copy as
  that op found it, then done again. Any other change goes back whole.
- An op is written for the elements its record holds. The plan does not look for them again by the op's selector. So two changes
  at odds are written as the screen shows them, and a change whose selector no longer finds its part is still written.
- What a script made and a placed block are in the copy as they are on screen.
- An op the plan leaves out stays undone in the copy: the ops after it are read without it, as the site will be.
- The rules are read first, from the page itself, in the order of their sheets.
- The plan's ops are in the order the changes came on, whatever order they are handed over in.
- Which block an op is for is read on the copy as it ends, which is the page the site will have. An op read when the page had
  one block of its name does not run on a like block that a later change placed: it carries `only` (a class of the block's own,
  else the plan's mark) or `nth` (its place), as today's plan gives an op on one of several like blocks.
- The placed blocks (`placed`) of one section and side are handed over in the order the screen has them. A block placed after a
  section stands right after it, above the ones placed there before it, and the save puts the placed blocks of one section and
  side into the document in the plan's order. So those placed after one section are handed over last first. Two like blocks
  placed after one section come out on the site as on screen, and an op's `nth` means there the block it meant on screen.
  Today's plan hands them over in the order they came on: on the site the two stand the other way round, and a change made
  on one of them lands on the other.

**What a plan says of a change, for the save's card.** Four fields:

- `left`: a line for each thing the plan does not write, as today (strings). Nothing that is written is in it.
- `leftBy`: one item for each line of `left`, in the same order. There only when something is left out. A line that is of no
  change has its item too, with `id: null`: the new order of sections that cannot be written (below), and words typed by hand
  that still wait (below).
- `notes`: one item for each thing that is written with a caution. There only when there is one. Today the one caution is an op
  on a part that a behaviour of a change made: it shows on the site only where the behaviour has made that part by the time the
  block is drawn. Nothing reads `notes` as left out: the check of a change for every page and a block's code read `left` only.

- `byChange`: what the plan kept of each change handed to it, `{ id, written, left }`, whole numbers. One entry for each
  change, also a made block's own change that the plan brings along with the change that places the block (its `id` is that
  change's). In no promised order. There whenever the plan was handed a change. The card rests on it to say "saved in part"
  (`written` and `left` both above 0) or "not in this save" (`written` 0, `left` above 0): what an op becomes is the plan's to
  know, and counting ops against lines was wrong both ways.

**What counts as one thing.**

- One thing written is one entry the plan holds for the save: a rule for one selector in a block's or the site's CSS (a rule
  with three selectors is three: each is placed on its own); a keyframes rule; an op in a block's code (a class or an
  attribute, words, a part put in, moved or wrapped, a press, a behaviour); a picture that replaces a picture of the document
  (`images`); a placed block (`placed`); a move of whole sections, where the plan holds the new order (`sections`); the files
  of a block made in Stardust (`newBlocks`: its module, its contract, its document), one thing for the block, of the block's
  own change.
- One thing left is one line of `left` that the change brought: each has its item in `leftBy` under the change's `id`. And a
  move of whole sections whose new order is not written: it counts in the `left` of the change that moved, and its line is one
  for the plan, of no change (`id: null`). So `left` of a change is the number of `leftBy` items with its `id`, plus its
  moves of sections where the order is not written.
- Not a thing, either way: an op with nothing to write (a behaviour with no code, a rule with no declaration, an attribute op
  that sets only the mark an add-on puts on a part for its own rules; in a change for every page that op has today's line,
  "a attr: a style for every page is CSS only", and counts as left).
- A picture that a later change of the plan replaces again counts for the later change only: the plan holds one picture
  there, the one the screen shows.
- A picture that a rule names (`images` with `css`) is no thing of its own: the rule is the thing. Where the rule is written
  it counts once, as the rule. Where the rule is left out the plan still holds the picture's file, and nothing of the change
  is written.
- A picture replaced by hand in a `picture` has two ops: the address on the `img`, and the same on the `source`s. The save
  replaces the picture whole: the op on the sources is no thing either way, and has no line. (An op on a `source` whose
  picture no op replaces is dropped with no word, as today.)
- A made block's own change counts its rules, each as written or left, and its files as one thing written. So it never reads
  `written: 0` while the save adds the block's files. A new look (`looks`) is not counted: it comes with the change's rules.
- What the server drops as it writes (a picture that is not in the document, a section it does not find) is not known to the
  plan: `written` says what the plan hands over.

An item of `leftBy` or `notes` is `{ id, thread, card, says, what, why, line }`:

| Field | What it holds |
|---|---|
| `id` | the change's id; `null` where the line is of no change |
| `thread` | its comment's id, or `null` where it has none |
| `card` | the name of the comment's part, as the card's tag shows it ("Heading"); `''` where it has none |
| `says` | the change's own words on its card (its note); `''` where it has none |
| `what` | what of the change the item is about: "a class or an attribute", "words", "a part put in", "a part moved", "parts wrapped", "a press", "a rule", "a behaviour", "a picture"; "the order of the sections" and "words typed by hand" for the lines of no change; `''` where the line names none |
| `why` | the reason, in words a person can act on ("It is on a part that stands in no block, and a save writes the code of blocks. Change that part in the document itself.") |
| `line` | the plan's own line, the same words as in `left` |

Where a save asks for its plan (the add-ons' kit, `plan`) and the plan leaves something out, the toolbar's line says "A save would
leave 1 thing out." It is whole (it fits the line), and it stands. Its tooltip says "Open the card to see which." and each `why`.
It goes when the card says it is closed (`kit.planDone()`, new with the switch on), when a plan is asked for that leaves nothing
out, or at the first draw after a change came on or went off. Until the card calls `planDone` the line stays up after a save or
a cancel until one of the other two happens.

Two lines are of no change:

- **The new order of sections.** Sections moved on a page that holds a section a change put in (a placed block stands in one)
  cannot be written: the document does not have that section yet. Today's line says so ("the new order of sections: a section
  on the page was not there before the changes"). It is added after the changes had their turns, and its item is
  `{ id: null, what: 'the order of the sections', why: … }`. Sections moved in a redesign's version are not written either:
  the document is written with the sections the redesign made, in their order. Today's plan drops that move with no word.
  With the switch on it has its line ("the new order of sections: a redesign is saved with the sections it made, in their
  order") and the same kind of item. Which change moved is in `byChange` (its `left`).
- **Words typed by hand that still wait.** Words typed in place stay in sight while their comment waits for its turn (below).
  They are on screen and are no change yet, so no plan can hold them. Where a save asks for its plan (the kit's `plan`) while
  they wait, the plan says so: a line in `left` for each part ("words typed by hand (“…”): they wait to be kept, and are not in
  this save"), with its item (`id: null`, `what: 'words typed by hand'`). The plan does not wait for the turn instead: the kit's
  `plan` is answered at once, and a request that never answers would hold it for good. A plan asked for another way (the
  check of a change for every page, a block's code, the tests' `__slSitePlan`) does not carry this line.

| Where | The line | What it keeps off with the switch off |
|---|---|---|
| `applyPatch`, after each op | `if (NEXT) nxPlanSlice(rec);` | how much the record holds after each op (`by`) |
| `edQ`, `blocksNamed`, a picture's block, a placed block's section | `(NEXT ? nxPlanDoc() : document)` | the copy as the document the plan reads |
| `sitePlan`, the marks | `plan.marks = NEXT ? <each class once> : marks;` | a class of the plan's own named once |
| `planOf`, before its loop | `const nxp = NEXT ? nxPlanStart(v.patches \|\| [], DOM_OP, plan) : null;` then `try {` | the plan's own lists |
| `planOf`, the loop's head | `for (const p of (NEXT ? nxp.list : v.patches \|\| []))` | the order the changes came on in |
| `planOf`, a change's turn | `const steps = NEXT ? false : <today's test>;` | today's replay on the page itself |
| `planOf`, a picture | `if (pics.has(pic)) { if (NEXT) nxPlanPic(nxp, pic, ref); continue; }` and `if (NEXT) nxp.pics.set(pic, plan.images.length);` | the later picture in the earlier one's place |
| `planOf`, an op's elements | `if (NEXT) sets = nxPlanSets(nxp, o, sets);` and `if (!NEXT && o.op === 'attr' && !sets[0].length)` | the elements the record holds |
| `planOf`, an op on the block | `if (NEXT && sets.some((els) => els.includes(b))) { plan.left.push(…); continue; }` | the op left out, and said |
| `planOf`, which block an op is for | `&& !(NEXT && nxPlanLater(nxp, op, b, name))` in the test before today's lines | the block told apart on the copy as it ends |
| `planOf`, after each op | `finally { if (NEXT) nxPlanDid(nxp, o); <today's> }` | the op done again in the copy |
| `planOf`, after its loop | `} finally { if (NEXT) nxPlanEnd(nxp); }` | the copy let go, `leftBy` |
| `planOf`, its end | `if (NEXT) nxPlanTail(nxp);` before `return plan;` | the item of a line added after the changes, the placed blocks in the screen's order, `byChange` |
| `planOf`, a picture on a part that is no `img` | `if (!img) { if (NEXT && el?.localName !== 'source') plan.left.push(…); continue; }` | its line (today: dropped with no word); none for the sources of a picture |
| `sitePlan`, after `plan.newBlocks` | `if (NEXT) nxPlanMade(plan, withReach.patches);` | a made block's files counted as one thing written of its change |
| `planOf`, an attribute op that sets only `style` | `{ if (NEXT) plan.left.push(…); continue; }` | its line (today: dropped with no word) |
| `planOf`, a move of whole sections | `{ reorder = true; if (NEXT) nxPlanMoved(nxp, p); continue; }` | which change moved, for `byChange` and the line in a redesign's version |
| the add-ons' kit | `plan: (v) => (NEXT ? nxPlanSaid(sitePlan(v)) : sitePlan(v))` and `...(NEXT ? { planDone: () => nxPlanUnsaid() } : {})` | the toolbar's line, and the way to take it off |
| the event `drawn` | `nxOn('drawn', …)` in the section | the line taken off once the page's changes are others |

New names: `nxPlanDoc`, `nxPlanSlice`, `nxPlanSort`, `nxPlanStart`, `nxPlanList`, `nxPlanLeft`, `nxPlanPair`, `nxPlanTwin`,
`nxPlanCopy`, `nxPlanUndo`, `nxPlanRedo`, `nxPlanBefore`, `nxPlanSets`, `nxPlanDid`, `nxPlanAfter`, `nxPlanPic`, `nxPlanEnd`,
`nxPlanSaid`, `nxPlanUnsaid`, `nxPlanItem`, `nxPlanLater`, `nxPlanWhich`, `nxPlanTail`, `nxPlanLate`, `nxPlanPlaced`,
`nxPlanHand`, `nxPlanKept`, `nxPlanSize`, `nxPlanMoved`, `nxPlanOrder`, `nxPlanMade`, `NX_PLAN_WHAT`, `NX_PLAN_WHY`, `NX_PLAN_ORDER`,
`NX_PLAN_ORDER_RUN`, `NX_PLAN_RUN`, `NX_PLAN_HAND`; `NX.planDoc`, `NX.planSaid`.

What the plan leaves out, and says:

- An op on the block itself (its class, an element put into it at its top): the block's code cannot reach its own element.
- An op that found nothing when its change came on.
- A change outside every block, and what today's plan leaves out.
- A new order of sections on a page that holds a section a change put in, or in a redesign's version, and words typed by
  hand that still wait (above).
- A picture set on a part that is no picture on the page ("a picture set on a part that is no picture on the page"), and an
  attribute op that sets only an inline style ("a attr that sets only an inline style: a save writes rules"). Today's plan
  drops both with no word, and so does the plan with the switch off.

For a change made for every block of a name these lines are findings of the check after the answer, as every line of `left` is:
an op on the block itself, which was written `:scope >` and passed unseen before, now has the check find the change broken.

Known, and not mended:

- An element where one is put in or moved to, a click's element, and a picture's element are still found by the op's selector, in
  the copy. Only attributes, words, markup, moves and wraps are read from the record.
- A part a script makes later than a second and a half after it ran is in no record. A change on it is written and nothing is
  said. A part it makes within that time gets the caution, and the site still lacks the change where the part comes after the
  block is drawn.
- A change that is off and still handed to a plan is written if its selector finds something; its picture takes the place of
  the one on screen. A change handed over twice is written twice. No save hands a plan either.
- A plan of one change among others (the check of a change for every page) is read with the changes before it on.
- A record made by an overlay from before this piece does not tell its ops apart: its change is planned on the copy that holds it.
- Two changes that rest on each other in a circle: the plan says what it leaves out. The pass that brings a lost change back
  still makes both again at every change that comes on.
- On a board where a block is not drawn by its code, a plan takes no part of it, in both interfaces.
- With the switch off the plan is today's, with today's faults: a class op with its own class in its selector, an op on the block
  itself written `:scope >`, the first of two pictures saved, the page touched by a change that moves, wraps or inserts, two like
  blocks placed after one section handed over in the other order.
- The order of the placed blocks is made by the rule above, from the order the changes came on. It is not read from the screen.
- An op that sets a picture and other attributes at once is planned as the picture only: the other attributes are dropped with
  no word, and not counted (the picture's words, `alt`, are carried). Read in the code, not run.
- Where sections are moved and the new order is not written, an op that tells its block by its place (`nth`) is read on a
  copy with the sections as on screen, which the site will not have. Read in the code, not run.
- The two new lines are findings of the check after the answer too, for a change made for every block of a name.
- A new order of sections beside a placed block is said and not written. What a person can do about it is not tested: the
  item's `why` says only what holds (a save writes a new order when every section on the page is one of the document's).

**By hand, one at a time** (section `next: by hand, one at a time`). The server keeps a page's comments as one record. A request
reads it, changes its comment and writes all of it back. A slider's keep and the comment that words typed in place make, under way
at once, took each other's work away. With the switch on what the hand writes takes turns for the whole page (`nxHandTurn`).
A turn waits for the one before it to be over, never for a clock. A turn is over when what it does is done and every comment
it asked the server to make is answered or has failed. The request that makes a comment gives up after 20 seconds (`saveDraft`,
today's clock): the card then says that the request did not go and the old words come back, as today. Its write can still be
under way, so the turn is held until that request is answered, and the keep or the comment after it leaves only then.

Once a turn has waited a second the toolbar's line says "A change by hand is waiting." It stands for as long as any turn waits,
and goes when none does. No turn starts once the page is going (`pagehide`): the request that was under way is cut by
the browser, and the turn after it would make a comment that the page never fills. A turn whose time comes then waits on,
and counts as waiting. On a page that is gone it never starts: typed words that waited are lost with the page, and the line
said that they waited. On a page that is shown again (`pageshow`: it came back from the browser's own keep of it) the turns go
on from there: the words stayed in sight with the line, and they are kept. Nothing is passed over.

Words typed in place stay on the page while their comment waits; the old words go back only for the moment the change is
applied, in the same task. Words typed a second time into a part that still waits: the part's own words stay what the first
change keeps as its start, and they are the start of the second change too. With both changes off the part reads its own
words. Two comments are made, one for each time, as before. When the first has had its turn the second words are in sight
again until theirs.

A change that comes on or goes off while typed words are in sight reads and keeps the part itself, never the typed words.
Before any change comes on or goes off, each part whose typed words are in sight holds again what it holds under them; when
the changes of that task are done, what the part holds then is read again and the words are back in sight (before the next
paint). So with the first change taken off while the second words wait, the second change starts from the part's own words,
and with every change of words off the part reads its own words. A part that is being typed in is left alone.

| Where | The line | What it keeps off with the switch off |
|---|---|---|
| `tnKeep` | `if (NEXT) return nxHandTurn(run);` before today's chain | a keep waits for the page's turn (today: for its comment's) |
| `tnThreadFor` | `return NEXT ? nxHandTurn(make) : make();` | the comment made by words or a picture waits for its turn |
| `nxHandSetFor` (by hand's) | `await nxHandTurn(() => api('thread/add', …))` | an entry by hand waits for its turn |
| `nxChoiceRetire` (more to tune's) | `nxHandTurn(run);` | a choice put back waits for its turn |
| `tnTextCommit` | `if (NEXT) nxHandWords(el, before, after, …); else tnWordsTuner(…);` | the typed words in sight while their comment waits |
| `tnWordsTuner` | `if (NEXT) nxHandPut(el);` before the change is applied | the old words back for the moment the change is applied |
| `saveDraft` | `(NEXT ? nxHandAsk : api)('threads', …)` in place of `api('threads', …)` | the request that makes a comment in a turn by hand is remembered until it is answered |
| the events `pagehide`, `pageshow` | `if (NEXT) { addEventListener(…) }` in the section | no turn starts while the page is going; the turns go on when it is shown again |
| `applyPatch`, `removePatch`, at their start | `if (NEXT) nxHandUnder();` | a part with typed words in sight holds what is under them while a change comes on or goes off |

New names: `nxHandTurn`, `nxHandSlow`, `nxHandAsk`, `nxHandAsked`, `nxHandHides`, `nxHandComes`, `nxHandWords`, `nxHandPut`,
`nxHandShow`, `nxHandUnder`, `nxHandOver`; `NX.handTurn`, `NX.handWaits`, `NX.handIn`, `NX.handAsks`, `NX.handLeft`,
`NX.handBack`, `NX.handBackNow`, `NX.handShown`, `NX.handTyped`, `NX.handBare`.

Known, and not mended:

- A request that never answers holds every later write by hand, with the line saying so.
- A comment whose request gave up after 20 seconds and whose write landed later is on the server with no entry, and the page
  still holds its draft with the card's "did not go". As today. The writes after it are no longer lost to it.
- Typed words whose own request is slow, with no turn waiting behind another, are in sight with no line. A save's plan asked
  for meanwhile says that they are not in it.
- A change that an earlier request wrote into a part's text by its place (not by hand) loses its hold on that text once words
  are typed in place there, waiting or not. As today (read in the code, not run).
- `pagehide` with no `pageshow` after it on a page that stays (no browser does this): the turns wait for good, with the line.
- The server's own fault. Two people on one page, two tabs, a request's answer beside a keep, and today's interface can still
  lose a write in the same way. The mend is on the server: one page's writes one at a time.

The tests: `test/smoke/next.d/04g-save-plan.mjs` (25 steps) and `04h-words-beside-a-keep.mjs` (9 steps). In `04g`: a line added
after the changes has its item (a like block placed by the hero, then a section moved; alone, and with another thing left out
beside it); two like blocks placed after one section and two before another come out on the site as on screen, with a change
on one of them; `byChange` for ten shapes (sections moved in a redesign's version and in a version of its own, a picture on
a part that is no picture, a mark whose rule is written, one op of two left, an inline style, a rule with a picture left out
and written, a made block placed with its rules written and with its one rule left out) and for two changes that replace one
picture; a picture in a `picture` with two sources replaced by hand (the two ops written out, for this page and for every
block, and a picture dropped on the page: the overlay's own change), whole in the plan, in `byChange` and on the toolbar's
line; with the switch off the plan of two like blocks placed after one section is today's, and no
plan of that step holds `byChange` (each is compared whole). In `04h`: words typed twice
into one heading while a keep hangs; the page left while typed words wait (the line within 2.5 s, the kit's plan, no comment
made as the page goes); a new comment's write held 23 s, longer than the 20 s its request waits (no write beside it, the
keep and the later words there after a reload); words typed twice with the first change taken off while the second wait;
the page hidden while typed words wait and shown again (the two events are made by the step). The smoke's server can make one request's store writes slow:
`/smoke/hold?route=…&key=…&ms=…&n=…` (`?peek` says how many are left).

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
| a new page's draft at full size (`?sl-np`) | Site, the page it was asked from (the way out to its board), the last part of its path | “Draft · new page”, or “Saved · new page” |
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
  and in a window under 720 px, it shows the state alone; where that has no room, the state's first words alone. Where nothing
  has room beside the toolbar (the toolbar with its line of words leaves none under about 1,000 px), the chip stands above the
  toolbar's line, at the left, 36 px high, with the state alone, or its first words alone where it would run under the ask or
  what is docked above the toolbar; where even that has no room, or the toolbar was dragged over its place, it is not drawn.
  It follows the toolbar while the toolbar is dragged (by its mark, the new toolbar's and today's). It is not drawn on a board, on a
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
the words back in the ask (the new page's form, for a new page). “What to improve” typed in words asks first as well: “What to
improve is read from the usage data, which is shown on the board.”, with “Step out and show it” and “Not now”. Only the press
(the usage data's tool, its key D) steps out with no question, opens the usage data, and says “Usage data is shown on the
board.” (through `nxBarSay`). What “Step out and make it” starts is held until it has started (`nxHold`): a step in asked for
meanwhile waits, then is taken or says that a draft is being made, so the request is never dropped. The question is drawn in a
card of the panel, as every question is (the card's piece): the request's words stand above it (`NX.asking`), and Skip puts
them back in the ask as “Not now” does. While it waits, words sent that do not answer it (an option's number or first words)
are not sent: they stay where they were typed and the ask says “Answer the question first.”, so neither request's words are
lost (a part on the seam `askSend`, below under “a draft at full size”). The same holds for a
request a board is handed by its address (`sl-ask`) or by the page before (a new page): it starts a moment after the mount, and
a step in within that moment waits for it, so it never starts on a page.

What a page's board does differently with the switch on, whoever mounts it (B, the menu's row, the address):

- The page under it is hidden with opacity and visibility, never with `display: none` (the class `sl-nx-pg` on `<html>`, set in
  the same turn as `sl-cv`). A block's board and the design system's board hide the page as before.
- Nothing Stardust ties to a part of the page is drawn there: the pins, the numbers, the outlines and the handles (the attribute
  `data-nx-pg` on the host hides their layer), and the ask at a part goes home. Its part, its words and what was attached are
  kept, and the ask is at the part again after stepping in. A piece that draws on a part asks `nxPartsOff()` first.
- The consent manager is hidden by the style and not removed (on every board, with the switch on), and nothing is taken off
  the page for it: a scroll lock stays the page's own, so one the page takes off itself under the board is not put back on
  leaving.
- The page's parts under the board are `inert` (set when the board comes, taken off when it leaves), so a part the site itself
  keeps `visibility: visible` takes no cursor and is not read while it is not seen.
- Leaving puts back what of the page had the cursor, the scroll restoration the site had, and a `<body>` with no class
  attribute where it had none.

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
| `CV_PAGE_CSS`, its first rule | each of its three selectors starts `:where(html:not(.sl-nx-pg))`. The class is set only by this piece, so with the switch off the rule hides what it hid, with the weight it had (`:where` adds none: a site's own rule wins and loses against it as before) |
| `pvTurn` | `fr._slTurnEnd = end;`: the end of a frame's turn is kept on the frame, so that leaving can give the turn back |
| `cvNoConsent` | the observer is kept (`cvNoConsent.mo`); with the switch on its sweep does nothing: no node removed, no scroll lock taken off |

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
`nxBoardLeave()` (the board taken down at once; it moves neither the address nor the scroll; a board still mounting is not
left, and it answers false). `nxMoved()` is the promise of the move under way. `NX.where` gains `back` (the page's scroll and
selected part while on the board), `pushed` (this document pushed the board's entry), `moving`, `wait`, `left` (what the board
had selected when it was taken down), `hold` (the promise of a request about to start on the board), `inert`, `had` (what of
the page had the cursor), `restoration`.

The section “next: out and in” holds: `nxO`, `nxPartsOff`, `nxMoved`, `nxMounted`, `nxWhenMounted`; `nxPartKeep`, `nxPartBack`,
`nxOpenPart`; `nxComing`, `nxHold`; `nxPush`, `nxOut`, `nxOutRun`, `nxOutFailed`; `nxInEl`, `nxIn`, `nxInRun`, `nxAddressIn`; `nxBoardDown` (the body of `nxBoardLeave()`; the card's piece has an `nxLeave` of its own, “Leave it” on a finding);
`nxPop`; `nxB` (the key B, and the toolbar's board place, which calls it); the three listeners (Enter, and a press on the selected frame); `nxBezier`, `nxStageTop`, `nxViewAt`,
`nxFrameHeld`, `nxZoom`, `nxZoomEnd`, `nxCoverOn`, `nxCoverOff`, `nxZoomOut`, `nxZoomIn`; `nxOutAsk`, `nxOutWaits` and its part on the ask's send, `nxOutThen`, `nxOutWords`,
`nxHandTo`, `nxNewPage`; `window.__slNext.step`. Its rules: the layer over the window and the pins' layer on a page's board in
`NX_CSS`; the softer hiding and the bars during a move in `NX_PAGE_CSS`.

For tests: `window.__slNext.step()` answers `{ moving, pushed, back: { x, y, part } or null, mounted, partsOff }`.
(`window.__slNext.move` is just ask's: it shows a move, for tests. It never takes a step back and never goes to another page:
“the hooks” under the small faults of the overlay.)

How a later piece tells that out and in is there: in the overlay, `nxStepIn.length >= 1` (the function takes the frame and
`o`; the stub it replaced declared no argument), which is what just ask's move to full size reads; in a test,
`typeof window.__slNext.step === 'function'`.

The tests: `test/smoke/next.d/05b-out-and-in.mjs`, twelve steps, on a server of its own with the smoke's seeded pages (the second
port after the three of `next.mjs`), the page made a few screens tall. Three rounds out and in by B with the page at its middle
and a part selected: no load, the page equal each time, nothing of the board left, the part selected again with its words, the
motion read at every frame. The ways in. A frame still loading gives its turn back, and a press during a move is dropped. Five
rounds with the board's two panels open: the document holds what it held before any board. A request that is made on the board
asks first (the twin of the request handed to the board), and nothing steps in while a draft is being made. A new page asked for
at full size (the twin of the new page's step). B, never in a field, with a modifier or while closed (the twin of the keys'
step). A consent manager and a carousel that waits for the end of a transition, both made up for the test. A board opened by its
address, the standing card, reduced motion. After the piece's review: a scroll lock the page takes off itself under the board
is not put back; a request handed to a board starts before a step in is taken; “what to improve” typed asks first and the press
does not; a request that waits after “Step out and make it” is not dropped by B; nothing of the page takes the cursor under the
board, and the cursor, the scroll restoration and a body with no class come back. And the switch off and a phone, where B, the
hiding (a site's own rule against it wins as before), the consent manager and a request are today's.

#### Step 5's spike: what was tried

Tried on three real pages and on the smoke's pages, with no model. A page's board can be taken down in place: `nxBoardLeave()`
removes what mounting added, and the page is as it was (its scroll, the heights of its parts, its classes, nothing of the board
left), three rounds on each page. Mounting again is quick: the page's own frame holds its page 0.05 to 0.15 s after stepping out,
so no board is kept hidden. Leaving has to do five things that mounting does not suggest. The page under a board is hidden with
opacity and visibility, never with `display: none`: a carousel that waits for the end of a transition stopped for good under
`display: none` and kept turning otherwise. A frame still loading gives its turn back, or the next board waits 12 s. The consent
manager is hidden by a style and its scroll lock is put back; removed, it stays gone (the build, after its review, takes no
lock off at all: one put back could be one the page has since taken off itself). `#sl-nx-css` leaves the head, or its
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

A draft is opened at full size and left again in place: no document is loaded and no tab is opened. From its frame on a page's
board (the Open tool, whose tip reads “Open at full size” there; a press on the frame that wears the selection; Enter) the frame
grows to the window in 430 ms and the draft is the page. Stepping out (B, the page's name in the chip, Back) comes back to the
board with the draft's frame selected, the draft shrinking into its frame in 480 ms. The address and the state say the draft: the
chip reads Page, the draft's name, “Draft” (or “Draft · new page”), and the address carries `sl-draft=<set>:<slug>` or
`sl-np=<thread>` as a history entry of its own, so a reload stays and Back and Forward move between the page, its board and the
draft. Stepping out goes back over that entry; a draft opened by its address (a link, a reload) has nothing to go back over, and
its entry becomes the board's.

How a draft stands in the document (the way the spike chose, below under “out and in”):

- It is drawn in a `main` of its own, put before the page's `main`, by the function that draws a draft today (`pvDrawDoc`, which
  takes the document's first `main`; not changed). The page's `main` stays in the document, drawn and not seen
  (`data-sl-nx-kept`, and `inert`), so what the site runs on it keeps running. An `id` on the page's `main` is worn by the
  draft's meanwhile, so it stays the only one of its name. Stepping out removes the draft's `main` and the page is as it was.
- From a board the draft is drawn under the board while its frame grows, so when the board goes from under the frame the draft
  is there.
- The page's changes that are on are taken off (`removePatch(id, true)`, last first by the order they came on, so that none
  comes off and on again for another's sake) and put back after, in the order they came on (`applyPatch(patch, true)`): their
  selectors would find the draft's parts. What is kept at a draft is a list in that order: a change taken off there leaves
  it, one put on joins its end, so the page after is what the same calls would have made of it with no draft. A change of the page that arrives meanwhile (an
  answer that lands, another window's change) is kept for the page and goes back as it came, forced or not, when the page
  comes back.
- Versions are the page's, and a save reads what is on the page: while a draft stands the Versions menu does not open, no
  version is saved and none is opened (parts on the seams `versionsMenu`, `saveVersion`, `applyView`), each saying “Versions
  are the page's. Step out of the draft to open or save one.” on the toolbar's line (`nxBarSay`); the toolbar's Versions
  place wears no dot there and is not lit. Command-Z takes
  nothing of the page back at a draft, and the one line of undo reads nothing while a draft stands (`NX.lineBusy`), so the
  page's steps are neither dropped nor taken for switched off.
- The page's comments are set aside (`S.threads`), so no pin, card or number of the page is drawn on the draft, and a press on a
  part of the draft never opens a comment of the page. They come back joined by id: the same objects, or the newer one where
  a comment was read again meanwhile.
- What was added for the draft leaves with it: its style for the looks and blocks made in its run (`#sl-pv-made`), a look's
  script, the scripts the overlay used to import the site's code, the page's title where a new page's draft set its own. What
  the site's own code added while decorating the draft (a block's stylesheet it had not loaded yet) is the site's, and stays.
- A draft opened by its address is drawn the same way (two seams at the start), once the start has drawn the page's own
  comments and changes; so stepping out from it loads nothing either.

Nothing asked at a draft becomes a comment of the page (the plan's default: a change asked of a draft makes a draft from it).
A request sent there, at a part or above the toolbar, asks first, as every request that is made on the board does: “This makes a
draft from this one. Drafts live on the board, beside the page.”, with “Step out and make it” and “Not now”. On yes the board
is entered in place with the draft's frame selected and the run starts from the draft (`pvRun({ from })`), the part the ask was
at named in the request's words (“About this part of the draft: …” with its name and its selector). “Not now” keeps the words
where they were typed. Act or ask is not called at a draft. A new page's draft has nothing made from it yet: the ask says “A new
page's draft cannot be changed by asking yet.” and keeps the words. Changes by hand are off on a draft: words typed in place and
a picture dropped on the page are taken before today's listeners see them, so is a press on an add-on's tool in the ask at a
part (it would make the part a comment at once and take the ask down with its words), a press with Comments on makes no
comment, and the ask says the one line, “A draft is changed by asking.” (the ask at a part of a draft carries it from the start). A piece that
draws sliders or handles asks `nxDraftOn()` first.

A draft that is written has an address of its own: the frame grows, then the tab goes there (a load, in the same tab; with no
extension the address names this server, as a tab opened from the board does). Back returns to the board's address; where the
browser brings the board's document back from its own cache, the move ends as the document is shown again (`pageshow`) and the
board is as it was. With the extension, such a document came with a port the browser had closed: the extension's bridge
(`packages/extension/bridge.js`) lets that port go on `pageshow` when the page was kept, so the next message connects again,
and a port's end reported late ends nothing of the port in hand. No message and no permission is new. This one listener runs
for everyone, with the switch off too, and was never run in a real extension: one run there before a release.

With the switch off, and on a phone, nothing changes: the Open tool reads “Open in a tab” and opens one, and `?sl-draft` draws
the draft over the page's own `main` with today's toast.

The lines added to old functions (seven; none is in a `see-frame` part):

| Where | The line |
|---|---|
| `applyPatch`, first statement | `if (NEXT && nxDraftHolds(patch, force)) return;` (a change of the page that arrives while a draft stands is kept for the page) |
| `removePatch`, first statement | `if (NEXT) nxDraftLets(id);` (one switched off meanwhile is not put back) |
| `newThread`, first statement | `if (NEXT && nxDraftNoComment()) return;` (at a draft no comment of the page is made) |
| `nxAskSend` (the one ask), a line of its own before the ask at a part sends | `{ const r = nxSeam('askSend', at, x); if (r !== undefined) return r; }` |
| `bdTools`, the Open tool's tip | `NEXT && CV.page ? 'Open at full size' : 'Open in a tab'` |
| the start, `sl-draft`, before the draft is drawn | `if (NEXT) return nxDraftStart({ kind: 'draft', set: dr[1], slug: dr[2] }, x);` |
| the start, `sl-np`, before the draft is drawn | `if (NEXT) return nxDraftStart({ kind: 'newpage', thread: nt }, x);` |

The two at the start leave the earlier piece's two (`NEXT ? nxAt(…) : toast(…)`) unreached with the switch on: `nxDraftStart`
says the same through `nxAt` once the draft is drawn. Outside the overlay: the one listener in `bridge.js`.

The parts added with `nxOn`: `stepIn` (a frame that is a draft's), `stepOut` (from a draft, its own way out), `pop` (Back and
Forward: the address names a draft, or names none while a draft is the view), `bdAct` (Open on a page's board steps in: the
page's frame to the page, a draft's to the draft; anything else there keeps today's Open), `pvPanels` (a page's board mounted
by another way while a draft is the view: the page is put back first, in the same turn), `askSend`, `versionsMenu`,
`saveVersion`, `applyView` (each taken while a draft stands) and `drawn` (the dot off the Versions button there).

One seam of the new interface's own, for the pieces after this one: `askSend`, given the ask's place (`'part'`, `'panel'`,
`'bar'`) and the ask's own object, when the ask is sent and before it becomes a comment or a routed request. A part that takes
the request returns `null`; one that passes returns nothing.

What the boards' conversation calls for “Open at full size” and “Open the draft” on a frame's card: `nxStepIn(n.id, { el })`,
with the frame's node id and the control pressed. It answers true when the step is taken; a note beside the control says why
not while a draft is being made.

The section “next: a draft at full size” holds: `NX_DRAFT_CSS` (the one rule for the page's kept `main`, put in the page's
head as `#sl-nx-kept` only while a draft is the view: the board's sheet leaves the head with the board), `nxDr`, `nxDraftOn`;
`nxDraftOf`, `nxDraftNamed`, `nxDraftSame`, `nxDraftAddress`, `nxDraftDoc`, `nxDraftSig`; `nxDraftDraw`, `nxDraftDress`,
`nxDraftShow`, `nxDraftAway`; `nxDraftHolds`, `nxDraftLets`, `nxDraftNoComment`; `nxDraftStart`; `nxDraftZoomIn`, `nxDraftIn`,
`nxDraftInRun`, `nxDraftGo`; `nxDraftAddressOut`, `nxDraftFrameIs`, `nxDraftZoomOut`, `nxDraftOutRun`, `nxDraftToPage`; `nxDraftNoVersions`; the
listeners for changes by hand, an add-on's tool, the ask's line and Command-Z; `window.__slNext.draft`. `NX.where` gains `draft`: what is kept while a
draft stands in the document.

For tests: `window.__slNext.draft()` answers null, or `{ kind, node, shown, drawn, pushed, off: [ids of the page's changes kept],
forced: [those that go back forced], kept: the count of the page's comments set aside }`.

The tests: `test/smoke/next.d/05c-draft-at-full-size.mjs`, eleven steps, on a server of its own with the smoke's seeded pages (the
third port after the three of `next.mjs`). Three rounds in and out of a draft, by each way in and each way out, with the page at
its middle and a part selected: no load, the address and the state at each stop, the two `main`s and how the page's is kept, the
page's change off under the draft, the motion read at every frame, the page equal after each round with its change on and its
part selected again. A draft its site decorates, five rounds. A request at a part of a draft: the line, the question, “Not
now”, then the run asked from the draft on the board, and no call that makes or answers a comment. Above the toolbar, with
Comments on, and at a new page's draft. Back and Forward across the three views, a reload, and a draft opened by its address
left with no load. A new page's draft, and reduced motion. A change that arrives at a draft (one forced, one not), the comments
read again meanwhile, and a written draft. After the piece's review: at a draft of a page on a saved version nothing is saved
or opened, the version holds its change on the server after, the line of undo is as it was; an add-on's tool keeps the words;
a second request while the question waits. Two changes of one part (an attribute, an element's markup, a style), on at the
page or arriving at the draft, taken off and put back there in another order: the page after is what that order makes, and
they come off in any order; and the line of undo across a draft, with a change taken back out of order after. “Leave it” on a
finding, at full size and with the board up (two pieces had a
function of one name, and the later one won). The switch off and a phone.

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

**A card never reads better than what happened.** What a run could not do stands right under its first words, with the alert
icon, open and folded, and while the run goes: “Made 1 of the 3 planned.” when fewer things were made than planned, then the
run's own sentences that say so (`NX_FAULT`: it stopped, the design system could not be read, the drafts were not looked at
or could not be drawn, a draft was taken back), a stop first. A save's failure stands there too, until the next save starts.
Folded, the card says “1 of 3 made” and the first of them. A run that still goes where the engine runs, started before the
page was loaded (its thread's mark is younger than ten minutes and this tab did not tell it), says so and offers nothing. A
run that ended with no thread keeps a card of its own until the page is loaded again (the last six).

**A save ends in the card.** Each save's part runs the save itself, once (`nxSaveVia`), so its end is known: a save that says
“Saving …” and ends without another word (the write was not confirmed: the save's card answered no, or was closed) leaves no
spinner; the card says “The save was not confirmed: nothing was written.”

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
| a new page, a draft | “Open at full size” | `nxStepIn(id, { el })`: the draft at full size, in place (“a draft at full size”); where that answers false, the frame's own Open | “Discard” |
| a look, a direction, a block spun off, not known to be saved | “Save code” | `code` | “Discard” where Delete allows it |
| a block fix waiting on a page's board | “Open its board” | `open` | “Discard” |
| anything saved, the page, the block as it is | none | | “Open” where the toolbar has it |
| anything being made | none | | Stop, on the ask |

At full size a run's card says “Open the draft” (“Open the drafts”): `nxStepOut({ select })`, the board in place with the draft
selected; and “Discard” for one draft. At the left of the way forward, in grey: “To review”, “n to review”, or the review's state.

**Requests wait.** A request sent while something is being made on the board joins `NX.bd.wait` (`nxRunWait`; `nxWaitAdd` is the card's, for a request typed while its card works) and is listed over the ask
(“Waiting: 1”, the request in its box, a cross to drop it). It starts when the run ends, and goes on waiting while files are
still being read. A request that can no longer run as it was asked (the draft it was about is off the board; nothing of what
was ticked is suggested any more) stays in the list, held, with the reason: it is never changed into another request and
never dropped without a word. The list is kept for the tab, by page (not what was attached); after a reload the requests are
back, held, each with Send and its cross: nothing starts by itself.

**Everything | In progress** (`nxProgSet`; kept for the tab). On a board the switch stands after the state, in the top bar (5a's slot).
At full size it stands in the panel's head, in the subtitle's place, where its list is: beside the toolbar the chip has
no room for the address, the state and the switch (338 px at 1,440), and the address is the chip's first matter. On, what is not saved yet has its name on a band in its state's own pair and a soft band of that
ground around it (Draft; Needs review when its review says so), and what was saved lately the Saved pair with its age (“saved
today”, “saved 12 Dec”); at full size a part wears the same band and a chip while the panel is open (the switch is in its head: nothing stands on the page that cannot be turned off there). A status stays a filled form: never an outline, and
the amber ring stays the selection's alone. Nothing is hidden and nothing is faded; Fit frames what is highlighted. The panel's
subtitle reads “In progress” and its list is two groups of rows, “Not saved yet” and “Recent” (the last ten); a press on a row
selects its thing. `nxProgress()` works out both lists. For a page (at full size and on its board) from what the overlay holds:
its changes that are on and in no version (`nxUnsaved()`), the drafts of its sets, its new pages not written; its versions, its
written variants and new pages. What it cannot know (whether a look's or a block's code is saved; on a block's board, everything)
comes from the route `site/progress`, asked when the switch is turned on, at the first draw after a reload with the switch kept
on, and a moment after a save or after a request ended (it can have made a look), never on a timer. Until the site has answered
the list says it is reading, never that everything is saved; what it answered about a look's code is not used once a request
ended after it. One thing is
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
| `pvRunOf`, `npRunOf`, first statement | `if (NEXT) return;` |
| `pgAct`, its `say` | `const say = NEXT ? nxSayFor(st?.threadId) : (h) => toast(…);` |
| `pgAct` (a draft not deleted; a run not shared), `bdAct` (a new page not deleted), `pvDuplicate`, `bdDuplicate` | `NEXT ? nxFrameNote(n, …) : toast(…)` |
| `bdStop`, its two toasts | `if (NEXT) nxStopSaid(tid, …, failed); else toast(…);` |
| the key L's listener, first statement | `if (NEXT) return;` |
| `captureScreen`, the list of Stardust's own pieces in the picture of the tab | `, .nx-note-at, .nx-prog-chip` joins the list (with the switch off no such piece exists) |

Parts added with `nxOn`: `drawn` (the waiting requests, the way forward on a comment's card of a block's board, the frames' rows,
“In progress”); `pvPanels` (the sets are the board's own again); `pvDoThese` (the group; it passes the call on); `pvSave`,
`pvSaveVersion`, `pvSaveCode`, `npSaveNode` (the save's lines go to the frame's card: `PV.say` is set to `nxSayFor(thread)` unless
a run is going. Each part takes the call and runs the save itself, once: the call it makes passes through every part to today's
function, and the part answers that call's promise. `pvSaveCode` with nothing to save says so in the card); `reply:end` (what
the site said of a look's code is stale); `bdMenu` (the row “Why
this variant” is taken out of a More menu and “Set these variants aside” is off while a run goes: the menu is opened again, once,
with the markup changed); `keydown` (Escape folds an open run's card, after everything today's handler closes first);
`saveVersion:saved`; `where:switch` and `where:wire` (the switch, in a board's top bar only).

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
bar's button for the run panel on a page's board (`NX_PAGE_CSS`; the bar's own wiring still finds the button).

The section is “next: the boards' conversation”; its rules stand under the comment of the same name in `NX_CSS` and in
`NX_PAGE_CSS`. Stubs replaced in place: `nxUnsaved`, `nxSayFor`, `nxFrameAct`, `nxLabel`, `nxNote`.

For tests, `window.__slNext` gains: `board()` (`{ sel, frames: [{ id, name, what, state, n, card, tag, mark, age, action }] }`),
`run(threadId)` (`{ id, n, kind, live, open, tag, first, lines, lists, from: 'told' | 'thread', grey, now, plan, of, frames,
threads, action: { words, quiet, review }, why, told, drawn, faults, requests, going }`; with no id: the open run's card, else
the last), `waiting()`, `progress(on)`
(`{ on, unsaved, saved, partial, asked, rows }`; given `true` or `false` it sets the switch first), and `runTry(step, …)`, which
stands a run in on a page's board without the model, through the same functions a run's stream calls (`start`, `thread`, `plan`,
`say`, `check`, `end`). `panel()` lists the runs' cards among the others, each of kind `run`, and says the subtitle (`sub`).

`test/smoke/next.d/06b-board-cards.mjs` holds twelve steps, on a server of its own with the smoke's seeded pages: Fit beside the
conversation, with both panels, never under 18%, and no run panel; a seeded draft selected shows its run in its card, in the
sentences today's run panel says with the switch off, with its one action in words; a run under way (the panel slides in, the
card live with its plan, the frames at once, then told once); a run that planned three, made one, stopped and was not looked
at says each on its card with the work folded; a save that is not confirmed, then one that fails, ends in the card; requests
that wait start in order when the run ends, each keeps its card, one comes back held after a reload, and Stop; one run in one
place at full size; a new page with its lists whole; a block's board (the look's frame has the request's card, no marks on a
node, Fit clear of Properties and the conversation); “In progress” after a reload asks the site and says it is reading until
the answer; “In progress” (the list is what is not saved, the marked frames are the list, saving moves a row to the top of
“Recent”, nothing is faded; a run still going on the server; Discard pressed in a card); and with the switch off, and on a
phone, today's boards. `NEXT_GO_ON=1` lets the file go on after a step that fails, to see every failure in one run.

### the signals (`next-07b-signals`)

Step 7, part A: the signals at full size. “As it is used” on the toolbar, and D, show the page as it is used, where one stands:
marks on the page and the signals in the panel, as its second face. Nothing is loaded and the view does not move. Off until turned
on, and not kept from one page to the next. D again puts back what was there: the marks leave, the panel shows “Changes” again with
the card that was open, or closes if the signals had opened it. On a board: the next piece, “the signals on boards”, below.

- The truth of the figures. Every number drawn is one the server gave, in its unit, with its days and how many were sampled. A
  share is drawn with the other parts of its whole, and the parts add to the whole the server gave: whole percent where they add
  to 100 so, else one place, else two (`nxSgPcts`). A part under 1% is never said as a whole percent (0.8% is “0.8%”), nothing is
  “0%”, and a share that is not the whole is never “100%” (`nxSgPct`). What the parts fall short of the whole is “Other”; parts
  that run over it by more than 0.01 are not drawn, and a share over 1 is no share. What is not known is an empty track and “?”.
  Fewer than 40 sampled views, where the view gives that count: the panel says so in words and draws no figure, no picture and
  no mark; a view that gives no count is not called thin, and no count is said of it.
- A read with no data, in words (`nxSgNoData`). “This page has no usage data yet.” only when that was the answer: no key (with
  “Connect usage data”), or a view that counts no view. A read that failed (an error the server said, an answer that is none, a
  request with no answer) says “The usage data could not be read: <why>” with “Read again”, in the panel and under “Usage
  data”. A read that throws is caught: the work line ends and the suggested actions are read all the same.
- The unit of each whole stands in its head: “What they do” and “Where they come from” are of visits, “What they click” a
  share of views, the large figure views.
- Text, never markup. A name from the server, a file or the page goes through `esc`. An address is shown as text and is never a
  link. A selector the visits recorded is never used: a block is found by its place in the page's own list and its name, a clicked
  thing by its address in the server's own form (`nxSgLinkKey`, as `place.mjs` `linkKey`), a part whose clicks do nothing by its
  block and the read's word for the part. The list of blocks is `uxIndex`'s own, the one the sections' places count in: each
  of its blocks carries the selector this browser just made for it, and the element is the one that selector finds, when it
  finds one only (`nxSgBlocks`, kept two seconds, dropped when a size changes on the page).
- The section “next: the signals” holds `NX.sig`, `NX_SG_ASK`, `NX_SG_THIN`, `NX_SG_MARKS_CSS`; the numbers (`nxSgNum`, `nxSgPct`,
  `nxSgPcts`, `nxSgWhole`, `nxSgSaw`, `nxSgHue`); the nine drawings (`nxSgFigure`, `nxSgParts`, `nxSgPie`, `nxSgRuler`,
  `nxSgSplit`, `nxSgDots`, `nxSgBefore`, `nxSgSure`, `nxSgFlow`); on and off (`nxSigOpen`, `nxSigClose`, `nxSigToggle`,
  `nxSgShow`); the reads (`nxSigRead`, `nxSgActs`); where a thing is on the page (`nxSgBlocks`, `nxSgPlaces`, `nxSgLinkKey`,
  `nxSgTargetEl`, `nxSgDeadEl`, `nxSgPart`, `nxSgPlaceEl`); the marks (`nxSgMarks`, `nxSgMarksOff`, `nxSgHover`); the face
  (`nxSgBody`, `nxSgSources`, `nxSgPage`, `nxSgFlowLine`, `nxSgPartHtml`, `nxSgActRow`, `nxSgActsHtml`, `nxSgFootHtml`,
  `nxSigDraw`, `nxSigSync`, `nxSgPartCheck`, `nxSgClick`, `nxSgChange`, `nxSgConnect`, `nxSgBack`); the sources' homes
  (`nxSgScreen`, `nxSgUsage`, `nxSgKnow`, `nxSgSkills`, `nxSgSkillsDraw`); `nxSgDoThese`; `nxSgLook`; an answer's figure in a
  card (`nxSgShares`, `nxSgVoice`). Its rules are under “next: the signals” in `NX_CSS` (`.nx-sg…`); `NX_PAGE_CSS` has none: the
  marks have a shadow root and a sheet of their own.
- The names. The plan's `nxMarks`, `nxParts` and `nxRead` were taken by the card, so every name of this piece but the three moves
  and the two the plan fixed (`nxSigRead`, `nxSigDraw`) starts `nxSg`.
- The panel is step 2's, and nothing of it is rebuilt. The face is one node of its own put before the panel's foot; the class
  `nx-sg-on` hides the list, the list by day and the head's tools, and the changes' own switch and list (“Everything”, “In
  progress”, the boards' conversation's, which stand in the head at full size); the subtitle says “As it is used” while the
  signals show and what it said before when they leave (it is never written otherwise); `nx-sg-wide` makes the panel
  640 px only while the flow shows, and the toolbar centres in the room that is left. The panel goes wide only where the window
  leaves the toolbar its places beside it (1,120 px or more: `nxSgRoomy`); in a narrower window the flow is drawn in the panel as
  wide as it is, at its own size, scrolled sideways, and the panel says so: the flow never moves the toolbar there. When the panel's width changes the chip that says
  where one is is placed again (`nxChipPlace`, the piece “where you are”), beside the toolbar or above it. The ask's grey words
  are “Ask about how this page is used…”, set through `NX.ask.ph` (at a draft the ask keeps the draft's own words).
- What is read when the signals turn on, in this order, none of it a call to the model: the site's evidence skills (the extension's
  operation `evidence`, kept with `findings/keep`; an audiences skill's view with `variants/audiences`), the page's data view
  (`uxData`), the friction (`pvFriction`), the suggested actions (`define/actions`, with its `sources`). They fill the stores the
  runs read (`PV.data`, `PV.failed`, `AC`). One work line while it reads. A read that gave data is not made again when the
  signals are turned on again on the same page (“Read again” under “Usage data”); one that gave none, or failed, is made again
  at the next turn on, and “Read again” stands under the failure.
- The body, in order: the one large figure (22/28), the sources as small labels, “On what”, “What they do”, “Where they come
  from” (a pie), “How far they get” (the ruler), “What they click”, the line “How visits flow”, the suggested actions, “Look closer
  at each section”. With a part selected, its block first: who saw it, who clicked in it, phones against desktop where they differ
  by 5 points or more, its clicks that do nothing; then the actions about that block; then the page's, under a rule.
- The flow is drawn from the whole paths (`flow.paths`), 608 by 214: three columns, ribbons coloured by the three largest sources,
  leaving at the bottom. In each column what is under 4% is “Other”, which is drawn, so each column adds to its whole. A view read
  before the paths existed is drawn as today's chart (`pvSankey`), with a line that says what it leaves out.
- The marks, at full size only: a layer of its own in the page's document, with a shadow root, marked `data-sl-chrome` and
  `data-nx-sg`. A 24 px strip down the left edge; a bar for each block whose reach is known, as wide as the share of views that
  saw it, paler to “at most”, with a navy chip; a circle on each thing clicked, its area the share of views; a dashed ring where a
  click does nothing; a dashed amber outline at the selected action's place. Pointing passes through; resting the pointer on a
  mark shows its sentence. Not shown at another width (the page is a still there): the panel says so.
- Where the marks are. Each is placed from its part's own box against the layer's own corner (not the document's), so a `body`
  that is positioned and set off (centred, pushed down, moved by a transform) and a page that scrolls inside a container are
  right; the strip, its bars and their chips stand at the document's left edge, seen from the layer, and the strip runs down
  the page's `main`. Measured at every draw (each scroll frame, a resize, a press), never kept; and when the page's layout moves
  with no scroll: a `ResizeObserver` on the document, its `body`, its `main` and every marked block measures them again at the
  next frame (`nxSgWatch`). At rest nothing is measured. Measuring 40 marks (20 bars, 20 circles) took 0.08 ms, and 0.5 ms
  when the list of blocks is made again (the smoke's machine, headless). A part that moves with no size changing anywhere is
  followed at the next scroll or draw. Without a `ResizeObserver`: twice a second.
- At a draft shown at full size (`nxDraftOn`) the signals are the page's own, and the panel says so first: “These are the signals
  of the page as it is live. The draft on screen has no visits yet, so nothing is marked on it.” What was read on the page shows;
  nothing is marked on the draft; no part of the draft is a block of the page; “Look closer” is not offered; “Do these” is off,
  with “These are about the page. Step out of the draft to make them.” beside it. Nothing is read there: the document's first
  `main` is the draft's, so a read would place the page's visits on the draft's blocks and keep that as the page's. With nothing
  read yet the panel says one line: “A draft has no visits yet. The page’s own signals are read on the page: step out of the
  draft, and turn them on there.”
- The suggested actions are on the shared state `AC`, in the server's order: a tick box, the words, a chip that is a menu of the
  sides the action can take (`acChip`), its findings behind a chevron, “Reword” on the selected row. The split is asked through
  `pvActsSplit` and said in the server's words above the foot. “Do these” is off while something is being made, with the reason
  beside it; a failure stands beside it too. No toast.
- “Do these” at full size steps out to the page's board (`nxStepOut`) and the board makes the drafts with its own `pvDoThese`; the
  toolbar's line says “Making n drafts on the board”. What was ticked, reworded and moved, and what was typed under “Your notes”,
  is put on the board's own once the board has read the actions again.
- The sources' homes, each a screen in the face's place with a way back: “Usage data” (its site, its days, how many were sampled,
  “Read again”, “Connect usage data”), “Your notes” (today's two fields, the files with their evidence or content switch, what the
  files say; it sets `PV.know` with today's contract and holds the files as today's box does, `PV.knowT`), “Evidence skills”
  (`SK_KINDS`, the routes `skills`, `skills/install`, `skills/remove`). A file goes only where today's box sends it.
- “Look closer at each section” is today's read section by section (`optel/read` or the operation `pack`, `frameFor`, `settle`,
  `placeVisits`, `optel/issues`: one call to the model), asked for by a press. The device is the one most visits use, never the
  window's. Its progress is the panel's work line; nothing is tinted and no card is drawn over the page; what it finds joins the
  suggested actions. “Stop” stands under its row until the model is asked (the visits pulled, the page drawn and placed:
  nothing has cost anything yet). Once the model is asked the call cannot be ended from the page (a stream has no way to end
  one, as today's “Read” has none): Stop is no longer offered, and the row says so.
- An answer of the usage data in a card: one line in `nxNeed` (the card's section) calls `nxSgVoice(e)`, which draws the entry's
  `figure` large, once, as given (with `%` the value is the percentage), its `shares` as a bar, a pie or a ruler, and “Show me”.
  “Show me” goes through `nxMove` where just ask has built it, else it turns the signals on.
- A request for a change turns the signals off (a part on `reply:sent`), and so does an answer of just ask's that comes in a
  card of its own while they show (the face would hide it); so do a view that changes (a board that comes or goes, another
  block's board), the sign-in gate and a wall's frame.
  Stardust hidden: nothing stays on the page.
- Seams through the list, new: `usageOpen`, `pvActs`, `pvActsDraw`, each
  `if (NEXT) { const r = nxSeam('<name>', …); if (r !== undefined) return r; }` as the first statement. At full size the part
  takes the call; so it does on a page's board and on a block's (the signals on boards); on a board that has no signals it answers
  `undefined` and today's code runs.
- Seams in the plain form, each the first statement: `optelStatus` (`if (NEXT) return nxSigToggle('toolbar');`), `optelRun` and
  `analyse` (`if (NEXT) return nxSigOpen('read');`), `onDevice` (`if (NEXT) return;`), `paintPage` (`if (NEXT || !S.comments)
  return untint(document);`). One more condition in `takeBg` and in `captureScreen`: `NEXT && NX.sig?.on` takes no picture.
- Added with `nxOn`: `slKeys` (D at full size), `usageOpen`, `pvActs`, `pvActsDraw`, `pvDoThese`, `xrAct` (the output `define`
  opens the signals where one stands), `move:view` (just ask's move, for `used`), `reply:sent`, `drawn`.
- The toolbar's three stand-ins replaced in place: `nxBarUsed` (the signals at full size, today's tool on a page's board),
  `nxBarUsedWhy` (at full size it always can), the line `lit('used', …)`. The mark's menu has no “Improve this page”.
- `window.__slActs` keeps its name and its shape; at full size `mark()` answers for the place on the page.
- Tracked, with today's names: `usage` (`open`, `from`, `flow`, `source`, `looked`), `define` (`open`, `tick`, `moved`,
  `reworded`, `chosen`).
- `window.__slNext.signals()` answers what is on screen: `on`, `face`, `reach`, `wide`, `width`, `sub`, `figure`, `sources`,
  `charts` (each with its parts as drawn; the flow its three columns), `rows`, `split`, `note`, `go`, `heads`, `none`, `work`,
  `part`, `look`, `marks` (`bars`, `circles`, `rings`, `place`, `chips`, `text`), `screen`, `reading`.
- With just ask in: its move “show how this page is used” is this piece's part on `move:view`: made, said on the toolbar's
  line, and it writes nothing (it reads the usage data and the suggested actions). On a page with no usage data key the move
  is made all the same and the face says “This page has no usage data yet.” with “Connect usage data”. “Show me” under an
  answer's figure runs that move and awaits it. On the design system's board the move is refused in words, D does nothing and
  the place is drawn off with its reason; on a page's board and on a block's the move is made (the signals on boards).
- Tests: `test/smoke/next.d/07b-signals.mjs`, fourteen steps. The smoke's server has no usage data key, so a made-up view is sent to
  the server's own `variants/data/keep` and what the server answers is what the page's read is given (the kept view is the sent
  one, checked and trimmed: the steps hold that what is drawn is what was kept, not that the server's numbers are right). D and
  the toolbar where one stands: the large figure, the three wholes, the ruler, the rows of “What they click” and the chips on
  the page against the kept view; the marks; names drawn as text; D again. Too few views, awkward shares (0.4% beside 99.6%,
  0.04% beside 99.96%, a block 99.6% saw, one under half a percent saw) and no usage data, in words. A part selected, its facts
  against the kept section; the flow at 640 px, each column against the kept paths. An action selected, ticked, reworded, and
  “Do these” stepping out. A file and the skills. The keys, a request for a change, the light theme. The wide panel beside the
  toolbar and the chip at 1,440, 860, 820 and 720 px. A draft at full size. A read that fails three ways. A layout that moves
  with no scroll. A `body` set off three ways and a page that scrolls inside a container. The move on a page with no key; an
  answer's figure in a card and “Show me”; the design system's board. The switch off. `08d-just-ask.mjs` holds the move
  itself, with a made-up view. Not held by the smoke: “Look closer” (it
  needs a key and the model), the extension's reads, “Connect usage data” with the extension.

### the signals on boards (`next-07c-signals-boards`)

Step 7, part B: the signals on a page's board and on a block's board. “As it is used” on the toolbar, and D, open the signals in
the panel, where one stands: the view does not move and nothing is loaded. With the switch on a page's board builds no Usage data
panel (and no run panel: the boards' conversation); the board's left panel is the navigator, and the top bar's left button is
the navigator's. Nothing of a finding is on a
frame at rest. The suggested action selected in the panel marks its place on its frame, and only that; it leaves with the signals.

- Where one stands, for the signals (`nxSgbReach`): `''` at full size, `'board'` on a page's board, `'block'` on a block's board,
  `null` on a board that has none (the design system's and the site's, the list of blocks, a new block with nothing yet). There
  D does nothing, the place is drawn off with its reason, just ask's move is refused in words. A view that changes turns the
  signals off (`nxSgbAt`, kept as `NX.sig.at` when they turn on).
- A page's board, “<page> · Signals”. The face is the page's own (the piece above), with three differences. The flow comes first,
  and shows from the start where the window is 1,240 px wide or more and the flow's line is drawn (the panel is then 640 px);
  in a narrower window the panel starts at 360 px with the line “How visits flow”. The panel is wide only while that line is
  drawn (`nxSgFlows`, at full size too): with too few views, or none, there is no flow and no line, and the panel is 360 px
  whatever was pressed before. The three shares are behind one line (“On what · What they do · Where they
  come from”), and how far they get and what they click behind another: a line names what it holds, and a press opens it.
  “Look closer at each section” is not offered on a board. Nothing is marked on the page (it is under the board).
- What is read, and when. The page's data is read when the board opens, as today's board reads it, whether or not the signals are
  turned on: a run made on the board rests on it. In today's order, each read once: the skills and the data view (`pvData`'s seam:
  `nxSgbData`, which is `nxSigRead`'s first part), then the friction (the board's own start, as it is), then the suggested actions
  (`pvActs`'s part on a board: `nxSgbActs`, with today's waits). Turning the signals on shows what was read, and reads again where
  that gave nothing.
- What a run on the board is sent with its request (`PV.know`). Today's box “What you know” starts from what the usage data says
  of who visits (an audiences skill's audiences, else the data view's groups), and a run of variants is sent those words unless
  the person wrote their own. With no Usage data panel the same start, in the same words (`nxSgbFromData`), goes into “What you
  know” under “Your notes” when the board has read the data (`nxSgbKnowStart`): it shows there, and words the person typed are
  never written over.
- A block's board, “<block> · Signals”, 360 px. The block's evidence across the site is read once for each block and tab as its
  board opens (`cvEvidence`, as today); the face asks `define/actions` with the block. It says how many views the block's pages
  had, in how many days, on how many pages, and what the read covered: the server's own numbers and its own sentence (`evidence`
  in the answer: `pages`, `views`, `hours`, `days`, `at`, `says`). A read that kept nothing says why, in the server's words, with
  “Read again”; “This block has no usage data yet.” only for a read that counted no view. Then the block's findings as suggested
  actions, each “Fix the <block> block on every page”. No flow, no reach: a block has friction findings only. The sources are
  labels with no home there. The ask's grey words are “Ask about how this block is used…”. The block's actions are not the
  page's: they leave the shared list when the signals leave.
- The server, for a block: `define/actions`, `define/split` and `define/do` with `{ block: <name> }` (`define.mjs`
  `blockActionsOf`, `blockSplitOf`, `blockRunsOf`). One action for each finding kept for the block that is about the block
  itself (a finding kept with it about another part of its pages is left out), with `output: 'block'` and `sides: ['block']`;
  the split's sentence; `define/do` keeps the ticked ones as chosen intents of the block (under `block:<site>:<block>`) and
  answers one run, one request on the block's board. A page's and the site's answers are as they were.
- The selected action's place. Today's mark (`pvActMark`: a box on the page's frame, a child of the frame's node, placed from the
  block's box inside the frame at the frame's scale, so the board's pan and zoom carry it), drawn from outside the frame and
  restyled under `html.sl-nx`: a dashed amber outline, 2 px, no fill. It is as wide as the frame and as tall as the block; it is
  placed to the whole pixel of the board's own grid, as today. It shows only while the signals show and an action is selected
  (`nxSgbMark`). Today's frame places it again whenever the frame is sized; with the switch on it also follows the page inside
  the frame when its layout moves or the frame is drawn again: an observer on the frame's box and on the framed document, and a
  tick twice a second while a mark shows (`nxSgbWatch`, `nxSgbFollow`). At rest nothing runs. When the signals leave a page's
  board the action is no longer the selected one (today's frame draws the place of a selected action each time it is sized);
  it is remembered, and selected again when they come back.
- “Do these” starts runs that cost, so it counts only as the person's own press on the button itself, at full size, on a
  page's board and on a block's: one test, `nxSgOwn(e, b)`, in the signals' section. The browser's own event (`isTrusted`),
  read while it is dispatched, begun on the control or inside it (`composedPath()`), the control in Stardust's own shadow root
  and named or held by no label (`b.labels`), and a pointer's click inside the control's own box. So a script's click starts
  nothing, and neither does a person's click on a label a script made for the button, away from it. The rule is the one of
  the site's signals (`nxSsOwn`): the two are written alike so that they can become one function. What it does not hold: the
  root is open, so a script that moves the real button under the pointer gets the person's click on it.
- A tick, a side (the chip) and rewording change what is sent, and take the same test. A tick is taken from its press, never
  from the change that follows (the browser's own `change` after a script's `click()` on the box would pass); words are taken
  from the person's own typing, and when the field is left it is what was taken that stays, not what the field holds. A tick
  or words a script put on screen leave: the face is drawn again as Stardust holds it. What is posted is what Stardust holds
  and shows. (Words a script wrote into the field before the person types there are taken with the person's next letter:
  they are in the field the person is typing in.)
- What a run of variants is sent that nobody typed is in sight before the press: one line above “Do these” (“Also sent with a
  variant: who visits, from the usage data”), which opens the words as text, with “Change it in Your notes” (`nxSgbSentHtml`).
  “Your notes” is among the sources whenever its box holds words. The start is put in when the data is read, at full size too,
  so it is on screen there before the press that steps out. The line is not drawn once the person wrote their own there, nor
  on a block's board (its request carries none).
- A page's board whose data answers after today's 30 s: the board's start stops waiting, as today, and reads what is suggested
  without it; the work line says “The usage data is slow to answer. Still reading it…”, and when the data answers the
  suggested actions are read again and the read ends (`nxSgbReadEnd`).
- On a block's board an answer is the block's only when it says so: it names the block, carries `evidence`, and every action
  is the block's (`nxSgbNot`). A server on older code does not know the block in the request and answers for the page (an
  engine or a Worker can run older code for some minutes after a deploy): nothing of that answer is listed, the face says
  “This block's signals could not be read: the server did not answer for this block…” with “Read again”, and there is no “Do
  these”. The split and the run are checked the same way before anything is sent.
- Once: while something is being made the button is
  off, with the reason beside it. What it will do is said above it before the press, in the server's words. On a page's board
  today's `pvDoThese` makes them where one stands, and the run's card tells it (the boards' conversation). On a block's board it
  is one request there, sent as a request handed to the board is sent (`askHere`). The signals give way to the request's card
  once the runs have come back from the server. What stops it (“Nothing was started: <why>”) stands beside the button, never in a
  toast; when the press was made at full size and the board has come, on the toolbar's line.
- “Do these” at full size is not as the plan words it (step 7, task 23: stay at full size, the run's card tells it, with “Open
  the draft”). Not built: a run needs the board's frames. What a person sees today: the press moves the view to the page's
  board, in place; the toolbar's line says “Making 1 draft on the board”; the frames being made come on the board and the
  run's card tells the run in the panel there. Stepping back in (B) shows the page at full size, where the same card stands in
  the panel with “Open the draft”. Whether to build the plan's wording is open. The board reads the actions again as it opens; the wait in
  `nxSgDoThese` ends when it has.
- Fit beside the wide panel. `bdRoom` counted a card or the panel at the right only when its left edge is in the right half of
  the board. The 640 px panel starts left of that in a window under 1,304 px, so Fit put the frames under it. With the switch on
  the panel is counted wherever it starts.
- The section “next: the signals on boards” holds `nxSgbReach`, `nxSgbAt`, `nxSgbRoomy`, `nxSgbHasFlow`, `nxSgbAsk`, `nxSgbGot`,
  `nxSgbSplit`; on and off (`nxSgbShown`, `nxSgbOff`); what a page's board reads (`nxSgbData`, `nxSgbActs`, `nxSgbFromData`,
  `nxSgbKnowStart`); the face (`nxSgbFolds`, `nxSgbPress`, `nxSgbBody`, `nxSgbBlockRead`); the place (`nxSgbMark`, `nxSgbUnmark`,
  `nxSgbWatch`, `nxSgbFollow`); “Do these” (`nxSgbDoThese`, `nxSgbSaid`, `nxSgbBlockDo`); `nxPgPanels`. Its rules are under
  “next: the signals on boards” in `NX_CSS` (`.nx-sgb-…`) and in `NX_PAGE_CSS` (the mark). After the review the section also
  holds `nxSgbNot`, `nxSgbReadEnd`, `nxSgbKnowHolds`, `nxSgbSentHtml`, and the signals' section `nxSgOwn`, `nxSgNotOwn`,
  `nxSgFlows`.
- With the navigator in (the piece “the navigator and a block in place”). The navigator is made before `pvPanels` is called
  and is the board's left panel (`CV.nav`); `nxPgPanels` touches nothing of it, and Fit leaves it its room. The top bar's
  left button is the navigator's on a page's board too (the rule that hid it is gone, and so is the navigator's rule for
  standing beside the Usage data panel). The line that lights “as it is used” reads `CV.nav` open on a page's board, which
  is the navigator now: one more line of this piece's own after it (`if (CV.page) lit('used', !!NX.sig?.on);`). A block's
  board entered in place (`nxBlockOpen`) changes where one stands, so the signals and the mark leave with the view; D there
  is the block's face; back on the page's board D is the page's own.
- Seams added in today's functions, each naming `NEXT`, today's branch as it was:
  - `pvData`, first statement: `if (NEXT) return nxSgbData();` (plain form: only this piece enters it).
  - `pvDoThese`, where the server said no: `if (NEXT) nxSgbSaid(…); else toast(…, 5000);` (the same words).
  - `pvDoThese`, after its `track('define', { chosen … })`: `if (NEXT) nxEach('pvDoThese:started', r.runs);` (an event: the
    runs have come back and are about to be drawn. A piece that starts “Do these” elsewhere adds its part).
  - `bdRoom`, its test of what lies at the right: `|| (NEXT && c.classList.contains('nx-panel'))`.
- Added with `nxOn`: `pvPanels` (`nxPgPanels`: it takes the call on a page's board, so a part added to `pvPanels` after this
  section is not reached there), `pvDoThese:started`, `drawn`. A new event, called from `nxPgPanels`: `board:panels` (a page's
  board is being mounted and builds neither of today's panels: a piece that puts something beside a page's board as it is
  mounted adds its part there).
- Lines changed in the section “next: the signals” (the same step): `nxSigOpen` and `nxSigSync` (a board is no longer a reason
  to answer nothing or to turn off: a view that changes is), `nxSigRead` (its first part alone, for a board's opening),
  `nxSgActs` (the block; an answer that comes after the view changed is not taken), `nxSgPart` (no part on a board), `nxSgPage`
  (the lines), `nxSigDraw` (a block's body; the place), `nxSgClick`, `nxSgChange` and `nxSgDoThese` (the boards' presses), the
  parts on `slKeys`, `usageOpen`, `pvActs`, `pvActsDraw`, `xrAct`, `move:view`, and `reach` in the hook.
- In the toolbar's section, two lines of this piece's own, so that another piece can add its own to the same functions:
  one in `nxBarAct` before the line of `used` (on a page's board and on a block's the place turns the signals on and off:
  `nxSigToggle('toolbar')`), one in `nxBarUsedWhy` (a block's board has its signals). `nxBarUsed` and the line
  `lit('used', …)` are as they were: on a page's board `nxBarUsed`'s branch for today's tool is no longer reached from the
  toolbar, and the second half of the line that lights the place is never true there (no Usage data panel is built).
- `window.__slNext.signals()` on a board: `reach` is `'board'` or `'block'`; `marks.place` counts the marks on frames; `board`
  holds `reach`, `folds`, `lines` (the lines' words), `on` and `says` (a block's two lines), `nav` and `run` (whether today's two
  panels, the Usage data panel and the run panel, exist). `board` is `null` at full size.
- Tests: `test/smoke/next.d/07c-signals-boards.mjs`, nine steps, with a made-up data view kept by the server's own route and a
  block's evidence made by the server's own `blockFriction` and kept through `block/evidence/keep`. A page's board at rest and
  with the signals (the figures against the kept view, Fit beside the 640 px panel, D, the toolbar, just ask's move); a narrower
  window and the light theme; the place on its frame while the board is panned, zoomed, the framed page moves and the frames
  are drawn again, and gone with the signals; “Do these” (a script's click, the server's no, the person's press twice, what the
  run is sent); a block's board; the switch off. `packages/server/test/actions.test.mjs` holds the block's reach. Changed in
  other files, where a check read what this piece replaces: `03a-toolbar.mjs` (two steps: D on a block's board and on a page's
  board is the signals'), `05b-out-and-in.mjs` (the five rounds: the navigator and the signals open on the board, and the
  signals gone at full size), `06b-board-cards.mjs` (Fit beside the navigator and the conversation; no Usage data panel).
  After the review: thirty clicks on a label of “Do these” (fifteen on a label that names the button, far from it, fifteen
  on a label put around it) start nothing, on a page's board, on a block's board and at full size; a script's tick and a
  script's words are not taken; what a run is sent is in sight before the press; a server that ignores the block; too few
  views in a panel 360 px wide, and the wide panel back to 360 px when the flow leaves; a read that fails on a board; data
  that answers after 31 s; a block's board entered in place from the page's board and left again.
  Not held by the smoke: the extension's reads on a board, an audiences skill's view, a run that makes its variants.

### just ask (`next-08d-just-ask`)

Someone who does not know where a thing is done says it in the ask above the toolbar. At full size, with nothing selected, act or
ask is sent the page and answers one of three new things. A part found from the words: Stardust points at it, the part becomes a
comment tagged “chosen from your words” while Stardust works, and the request runs there; the card's grey line then says
“Chosen from your words, “…”. Not this part?”, its last words a link. Two to four parts that fit: one question in the page's
card, “Which titles?”, its options lettered, the candidates outlined dashed on the page with the same letters, and “Or point at
them on the page”. Nothing found: the words stay in the ask with “Point at the part, or say where it is.” under them, and the
next click on a part runs them there. A question is answered in a card of the same list: a comment of kind `answer`, tagged
“Docs” or with the site's name, with no number, no part and no change. And Stardust may work its own interface in view, through a
closed table of seven moves. On a board and with the switch off none of this runs.

**The parts it adds with `nxOn`**

| Name | Kind | Given | The part |
|---|---|---|---|
| `xrAct` | a call one part takes over | `a`, `o` | `nxAct`: at full size, `answer` goes to `nxAnswerSend`; `element` with `part.by === 'words'` to `nxFound`; `tool` with such a part, when the tool is there and can open, to `nxFound`, which opens the tool on the part's comment. Anything else passes |
| `reply` | a call one part takes over | `t, text, refs, opts` | in a comment of kind `answer` what is sent (its ask, a request that waited, “Send again”) is a follow-up question: `nxAnswerSend` with the comment's id. Any other comment passes |
| `reply:sent` | an event | `t` | the card of a part found from words: its work starts with “Found · the words: the part” |
| `drawn` | an event | | the panel hears this piece's presses (once), the host carries `data-nx-ring` while the open card is an answer, the candidates leave with their question, a card's wait for another part ends when its card is no longer the open one, “Not this part?” becomes a link, a page a card's answer offered becomes a button |
| `move:view` | a call one part takes over, new | `view` | none of its own. The move `view` asks it first: a piece that can show `site` or `used` adds its part and answers `{ ok, says }` |

**The lines it adds to today's code**

| Where | The line |
|---|---|
| `askRoute`, in the body | `...(NEXT && where === 'page' && !selected ? nxPageSent() : {})`: `page: { outline, index }`, only at full size on a page that has blocks. Shared code, changed in place |
| `saveDraft`, in the body of `threads` | `...(t.chosen ? { chosen: t.chosen } : {})`. Shared code, changed in place; no `NEXT` in it: only this piece sets `chosen` |
| `reply`, first statement | `if (NEXT) { const r = nxSeam('reply', t, text, refs, opts); if (r !== undefined) return r; }` |
| `reply`, in the body of the stream | `...(NEXT ? { moves: true } : {})`: the overlay says it runs moves |
| `reply`, at a result, after `tnAdopt` | `if (NEXT && ev.entry.move) nxMove(ev.entry.move, { thread: t, entry: ev.entry });` |

**Quoted words** (the server: `intake.mjs` `outside`). A request of the new interface is read outside its quoted words: what is
quoted is what the person points at (a heading's own words, a label, content for the page), never what is asked. So "Make
“Explore our product range” bolder" is a change to that heading, not a wish to explore. `ask/route` reads a request so when its
body says `outsideQuotes: true`, or carries `page` as an object: either one. `define/actions`, `define/split` and `define/do`
read an action's words so when their body says `outsideQuotes: true`. With neither mark the request is today's interface's, read
whole and answered as before. The overlay does not send `outsideQuotes` yet: until it does, only a request at full size with
nothing selected (the one that carries the page) is read so; one from a board or with a selection is read as today's.

**Other pieces' sections, changed in place** (each one line, all reached with the switch on only):

- The one ask: `nxAskSend` and `nxAskAnswer`, right after act or ask answered: `if (nxRouted(decided, { text: v, refs })) return;`
  (a part to point at, which part); `nxAskWords`: `if (nxAskMore(at, t)) return nxAskMore(at, t);` (“Ask more about this…” in an
  answer's card; “Ask Stardust…” above the toolbar when the list holds answers).
- The card and the panel: `nxNumber` (`x.kind !== 'answer'`: an answer has no number and is not counted); `nxParts` (an answer has
  no part); `nxPart` (`nxAnsPart(t)`: its tag); `nxKind` (`'answer'`, after the kinds that need the person); `nxWord` (“chosen from
  your words” while the card works); `nxPlain` (`!e.move`: a move's entry is no answer in words); `nxGrey` (`nxChosenLine(t)`, after
  what a check found); `nxQuestionHtml` (an option's key is its `letter` when it has one; the foot says the question's `or` when it
  has one); `nxFoldHtml` and `nxOpenHtml` (first statement: an answer's card is drawn by `nxAnsFoldHtml`, `nxAnsOpenHtml`);
  `nxMarks` (no mark for an answer).

**The section** `next: just ask` holds:

- The state: `NX.moved` (the moves run in this tab), `NX.just` (`which`, `point`, `repoint`: what waits for a click; `n`: the moves
  counted for a card's request; `go`: a move to another page kept until the answer has ended; `wait`), `NX.ans` (`open`, `guide`, `ran`).
- The checks: `nxSelOk`, `nxPathOk`, `nxPartEl` (a selector is only ever given to `querySelector`; never one of Stardust's own
  pieces, never the page as a whole, never a piece a person cannot see), `nxSeen` and `nxSeenText` (what is drawn: a box of 2 px
  each way, nothing hiding it or what holds it, no clip, not off the page), `nxMoveOf` (the overlay's twin of the server's `moveOf`).
- The page: `nxAskPageRead()`, `nxPageIndex()`, `nxPageSent()`, `nxLinkPath`, `NX_PAGE`. What is sent is what `partOf` reads and no
  more: 80 blocks, each its name, selector, first words, 12 headings and 12 links (the words, and the link's path on this site:
  never a query, a fragment or another site's address); 200 named pieces (headings, links, buttons, pictures with words); an
  outline made from the same blocks; no picture's address, no id, no form field, nothing that is not drawn. The whole is held to
  120,000 characters: past that the links go, then all but 3 headings a block, then half the pieces at a time; a page that still
  does not fit is not sent. `nxLocated()`: “Finding the part…” stands under the words once act or ask has taken 0.9 s.
- The moves, between the marks `// <moves>` and `// </moves>`: `nxPoint`, `nxView`, `nxWidthMove`, `nxOpenCard`, `nxPageMove`,
  `nxVersions`, `nxUndoMove`, and the table `NX_MOVES`. Each answers `{ ok, says }`. Nothing between the marks saves, publishes,
  sends, approves, removes or signs in, none calls a route, and none presses anything. What they call outside the marks is a
  closed list, read too. `packages/server/test/moves.test.mjs` holds all of it as text. One move changes something the page
  keeps: `undo` switches one change of its card off (the route `show`, through the undo line); the smoke counts it, once.
- The runner: `nxMoveRun(m, o)` (what `nxMove` calls), `nxMoveDone`, `nxMoveSay`, `nxMoveWords`. It refuses what `nxMoveOf`
  refuses, holds a card's request to three moves (the point that found the card's part is the first) and to one `undo`, never goes
  to another page without a press, says the move's line with `nxBarSay` (several moves made within a moment stand in one line),
  lists it in the card's work and adds it to `NX.moved`. `o.pressed` is a press of the person's (“Show me”, “Go to /path”): not counted.
- A part found: `nxFound(a, o)`, `nxAct`, `nxRouted`, `nxPointAsk`, `nxActSels`, `nxOthers`.
- Which part: `nxWhich(ask, { text, refs, thread })`, `nxWhichPick`, `nxWhichEnd`, `nxPickClick` (a click on a part while something
  waits for one, heard at the window before today's click), `nxPicked`. Nothing is sent to act or ask for this answer.
- “Not this part?”: `nxChosenLine`, `nxChosenLink`, `nxNotThis(t)`, `nxRepoint` and `nxRepointRun` (`thread/selectors` with
  `chosen: null`, then the comment's first request again with `replaces`; when it does not go, the card's “Try again” sends it the
  same way). With no other candidate the card waits for a click on a part: `nxRepointWait`, `nxRepointEnd`, `nxRepointSeen`,
  `nxPickTipAt`. The wait is seen (the card says “Point at the part on the page, or press Escape to leave it as it is.”, a label
  follows the pointer) and can be left: Escape, the panel closed, the card folded or another opened, pointing off, Stardust
  hidden, a request sent in the card. Each says “Left as it is: the card stays on its part” and the way out is back in the card.
- A page offered: `nxGoOffer(t)`, `nxGoLink()` (“Go to /path” under the open card's answer, read from the comment's entries, so
  it is there after a reload).
- An answer's card: `nxAnswerSend(text, refs, { threadId, started })` (the route `answer`), `nxAnsEntry`, `nxAnsPart`,
  `nxAnsSources`, `nxAnsSrcHtml`, `nxAnsBody`, `nxShowOf` (what an answer may show: never `undo`), `nxAnsMoved`, `nxAnsReqs`,
  `nxAnsOpenHtml`, `nxAnsFoldHtml`, `nxAnsSrc` (a section of the guide unfolds: the route `guide`), `nxAnsClick`, `nxAskMore`,
  `nxRing()`. A server with no route `answer`: the question is a comment on the page, as today.

**The moves, and what each needs.** `point`: the part exists on the page and can be seen; it is brought into view with one
pulse. `width`: `nxWidth`. `card`: a comment of this page. `versions`: the versions' list is opened; nothing in it is pressed.
`undo`: only in a card's answer, `nxUndoCard(t)`: that card's own last step, once a request; with no card it is refused; the undo
line says its own line. `page`: never without a press. In a card's answer it is offered as a button; anywhere else it is refused
in words. On the press: `nxGoPage(path)`, after the path passed `nxPathOk`; at full size `sessionStorage['sl:nx-arrived']` keeps
the path, and the line is said on arrival only when it is that page's own path, letter for letter. `view`: `board` is
`nxStepOut()`; `full` is `nxStepIn(null, {})` from a page's own board (from another board the page is a load away, which a move
never makes: refused in words); `site` and `used` are refused in words until a piece answers the seam `move:view`.

**The stub it replaced**, in “next: the stubs”: `nxMove(m, o)`. It answers a promise where the stub answered `false`. `nxGoPage`
is called and not replaced.

**What is stored.** A comment may carry `chosen: { by: 'words', words, others }` (sent with `threads`, taken away with
`thread/selectors`). A comment of kind `answer` and its entries' `answer` are the server's (`docs/AGENT.md`, “Answers”); an
entry's `move` too (“The moves”). A move is run once, when it comes in a live result, never when a comment is read again; a card
read again says what was opened from what its entry keeps. Everything a card draws here goes through `esc(`; a source is drawn
from the server's title, and what a press on it does is read from its id alone (a section of the guide, a row of what Stardust
remembers, a path of this site that passes `nxPathOk`, the one link an answer's card may hold).

**`window.__slNext`** gains `moves()` (the moves run in this tab, in order: the move, `ok`, `says`, `at`), `moveNames()` (the
table's keys), `move(m, o)` (runs one; `o.thread` may be a comment's id), `ring()`, `just()` (`which`: the question's sentence, its letters, how many outlines;
`point`: the words that wait for a click; `repoint`; `index()`: what act or ask would be sent), and in `panel().cards` an answer
has `kind: 'answer'` with `about`, `first`, `sources`, `moved`, `show`, `source`, `general`; a card whose part was chosen from words has `chosen`; a card
that offers a page has `go`.

**Its rules** stand under `/* next: just ask */` in `NX_CSS`: the candidates (`.xbox.nx-cand`), the pulse (`.xbox.nx-point`), the
source labels (`.nx-srcs`, `.nx-src`, `.nx-src-text`), “Show me” and “Go to /path” (`.nx-ans-acts`), the link (`.nx-link`), the
label at the pointer (`.nx-pick-tip`), the mark's ring (`[data-nx-ring]` on the host: one rule on the toolbar's mark, over its
soft ring). No new colour. Nothing in `NX_PAGE_CSS`.

**Tests.** `test/smoke/next.d/08d-just-ask.mjs`, 15 steps, each on a page of its own (`/ask`, `/ask-b` …, `server.mjs`): a part
found from words; “Not this part?”; which part; a thing that is not on the page; an answer's card, across a reload, its ring as
drawn, the toolbar's count, and its cross; “Show me”, a follow-up, a section of the guide; a move that comes in a card's answer,
read in the card's work; the seven moves, each really made (the board and back, a width, a card, Versions, a point, an undo, a
page on a press and the line on arrival), the fourth move, what is refused, and what they post (one `show`, undo's); an undo in
a card's answer; a card that waits for another part, and every way to leave it; what is sent of the page (nothing hidden, a
link's path alone, its size); “Finding the part…”; a page offered and gone to on the press; what an answer may never show; and,
with the switch off, that no page is sent, no move is offered and a question is a comment as today.
`packages/server/test/moves.test.mjs` holds the overlay's table as text, and what the seven call outside it.

### the site as found (`next-09b-site`)

One step out from a page's board is the site: what it is made of, as Stardust reads it, with no draft and nothing set up. It is
the design system's board with another root. The root is the site's design system as read, on one card. Its descendants are one
page for each page type and the site's blocks. `CV.system` is `'site'` while the site is as found and a draft's id while one is
open; `sysDraft()` is the id or null, and `RP.d` is the draft or null. The first change made there starts a draft by itself, and
the same board is then drawn with it.

What a person sees, with the switch on:

- **The address and the state.** The site's name, and “As found · read from the site”. With a draft open: “Draft of the system ·
  1 change” (the draft's version less one; “no changes yet” at version 1). On a host that is not an Edge Delivery address: “As
  found · read from this page”.
- **The root's card, on the board.** The foundations in one order: Colour, How text reads, Type (families, sizes, weights, line
  heights, letter spacing), Space (the spacing of sections, the gaps), Shape, Elevation, Lines, Measures, Breakpoints, Motion,
  Buttons. A group is drawn only when the reading gives it. Colour and Type are open; the others are one line each with their
  count and where their values were read (“from the tokens”, “read from the CSS”), opened by a press, in place. What a group
  lacks is one grey line, in the reading's own sentence. “What Stardust could not find” closes the card: each sentence a row,
  with “Ask” where a change could put it right. “Ask” writes the sentence as a request into the ask above the toolbar and sends
  nothing. Where the site's stylesheets could not be read the card says so in its first line.
- **An item of the card** is chosen like a part of a page: the outline, its tag, the one ask at it. Sent, the request goes to
  the site with the item named, and never becomes a comment of the page.
- **The areas.** A title over each grid. “Page types · 12 · 22 of 38 pages” where the site's map is whole (the server's own
  word, `pages.whole`); where it is not, “Page types · 12”, with no count of pages. Under it, in grey, how the types were found:
  “As the design system names them”, “From the pages' templates”, “Grouped by the blocks they use”, or “No page types found: this
  page stands for the site”; it ends “, among the pages read” where the map is not whole. “Blocks · 24 of 61 · the others are in
  the navigator”. A page type's frame is named by the type; its pages are its grey word (`word` on the node, for the piece that
  draws the row above a frame) and are in its state's tooltip, both only where the map is whole.
- **The standing line**, only when the design system itself was not read. It stands on the toolbar's line (`nxBarStand`, key
  `site`): the slot is 268 px, so the line holds short words and its one button, and the whole sentence is its tooltip and the
  first line of the root's card in the panel. No design folder: “No design folder” (“This site has no design folder. Stardust
  shows what its CSS says.”) with “Add a design folder”. No way to the repository: “Repository not read” (“Stardust cannot read
  this site's repository.”) with “Connect GitHub” (the extension) or “Add a design folder”. A read that went another way: “Read
  another way” (the server's note), with “Use another token”. A draft started from nothing: “The draft starts from nothing”. A
  host that is not an Edge Delivery address: “Not an Edge Delivery site”. It stays until it is true no more.
- **The first change.** A request on the site as found first makes a draft (`design/draft/new`, named from the request's first
  six words), then changes it with today's `sysAsk`. The address becomes `?sl-system=<draft>`, the draft is remembered as the one
  open in this browser, the root keeps its element under its new id, the arrangement people made is carried to the draft's board
  with one save, and every frame is given the draft's CSS in place. One draft is started at a time: a request sent while it
  is on its way waits for it and goes to the same draft, in the order sent. A site with no design system starts from nothing. Where a
  design system exists and could not be read, nothing starts: the standing line says why, with “Start from nothing”.
- **Nothing acts on a draft the screen does not show.** As found the root has Ask only, a page type Ask and Open (no
  Migrate), and `sysProject()` on the system's board is the draft on screen or none, never the one the browser remembers. A
  request in the address (`?sl-system&sl-ask=…`) is put in the ask, unsent: an address never starts work.
- **A site that could not be read** says so: “As found · the site could not be read”, the same under the area's title and on
  the root's card, and “Try again” on the toolbar's line. A re-read that fails is said over what was read before.
- **The site's menu**: “As found”, then the drafts, each with its version, who and when, and “an alternative to …”. A press draws
  the same board with that draft, or with none, with no frame loaded again. Behind a draft's “more”: “An alternative” and
  “Remove” (a second press within four seconds). Its button stands in the top bar after the state until the navigator's head
  takes it.
- **The root's card in the panel**, open while the root is selected: what Stardust follows, in the sentence the Design system
  window said it in; “The design folder” (the upload and its removal, and who gets it); with a draft, “What needs a look” (the
  coverage in words) and “For the developers” (what was pushed, and the prompt for the whole site, read only, with “Copy the
  prompt”).
- **“versions” on the site** lists the open draft's versions, newest first, each with “Bring back”. As found: “As found: nothing
  to go back to yet”.
- **A host that is not an Edge Delivery address**: the card is drawn from what the browser reads on the open page (every custom
  property of its root, and the values the page draws with: the text and its ground, the body's and the first heading's type, a
  link, a button), that page is the one example, there are no blocks, and the one standing line says “Stardust reads a design
  system on Edge Delivery sites. Here it shows what this page gives.” Nothing can be chosen or changed there.
- **What a board cannot draw is said on the toolbar's line** (`nxBarStand`, key `site-cannot`), standing with one button at
  most until it is put right: a draft that is gone (“See the site as found”), a block this page or no page has (“Back to the
  site”), components that did not load (“Try again”), a page with nothing to draw a board from (“Try again”). The count of
  instances that differs is a passing line (`nxBarSay`).

In and out. The site is entered in place from a page's board (the site's name in its address) and from full size (the menu's
row “Design system”, which no longer opens the window), and the address gains `?sl-system` or `?sl-system=<draft>` as a history
entry. B on the site goes back to where one came from; Back and Forward leave and come back; the page is where it was, at its
scroll, with the ask at its part. It opens on the draft last open in this browser for this site when there is one, else as
found. From a block's board the site is reached by a load until a block's board is taken down in place. Open on a page type's
frame goes into its example page: its board, in place when it is the page this document is, else by a load of
`<path>?sl-variants`.

The load, in this order: `site/read` with `keep: true` (the read that looks at the navigation and the footer, after which the
server alone can call the map whole), then `design/site`, then `design/foundation` with `keep: true`. With a draft:
`design/draft/board` after the map. No route of a draft is called as found.

The lines added to old functions (`packages/overlay/src/overlay.js`; none is in a `see-frame` part):

| Where | The line |
|---|---|
| beside `sysProject` | `const sysDraft = () => (CV.system && CV.system !== 'site' ? CV.system : null);`, used in `sysProject`, `migHref` and the test hook's `state.id` |
| `sysStart`, first statement | `if (NEXT) return nxSiteStart();` |
| `sysModel`, first statement | `if (NEXT) return nxSiteModel();` |
| `fdLoad`, first statement | `if (NEXT) return nxFdLoad();` |
| `sysNodeEl`, the root's branch | `if (NEXT) return nxSiteRootEl(el, n, box);` |
| `sysPlace`, last statement | `if (NEXT) nxSiteAreas(P);` |
| `bdKind` | `NEXT && n.kind === 'system' && !n.sibling && !sysDraft() ? 'found' : NEXT && n.kind === 'ptype' && !sysDraft() ? 'typefound' : …`, with `found: ['ask']` and `typefound: ['ask', 'open']` in `BD_TOOLS` |
| `sysProject`, `sysMigrate` | `if (CV.system) return sysDraft();` (on the system's board the project is the draft on screen); `if (!sysDraft()) return;` |
| the start, before the draft's board | `else if (NEXT && /[?&]sl-system(?=[&#=]\|$)/.test(location.search)) nxSiteMount(nxSiteIdIn(location.search), { start: true });` |
| `dsOpen`, first statement | `if (NEXT) return nxSiteOpen();` |
| `dsPushFrom`, first statement | `if (NEXT) return nxSitePush(id, name);` |
| `nxBarBoard` (the toolbar's board place), first statement | `if (CV.on && CV.system) { nxSiteLeave(); return; }`: the site has no link back, it is left in place |
| `cvSwitch`, a block no page has | `NEXT ? nxStand(said, { button: 'Back to the site', run: 'site' }) : toast(said, 7000)` |
| `canvasMount`, four toasts | `NEXT ? nxStand(…) : toast(…)` for a block this page does not have, components that did not load and a component that is not there; `NEXT ? nxStandLine(said) : toast(said, 6000)` for the count of instances |
| the start, a page with no content | `NEXT ? nxStand(…, { button: 'Try again', run: 'again' }) : toast(…)` |

Shared code changed in place, neutral with the switch off (`RP.gen` changes only when the site's board is taken down):

| Where | What |
|---|---|
| `sysLive` | it keeps `RP.gen` as it was when the frame was made; its `end` and its load handler do nothing more once the board has changed; the 30 s timer is kept on the node (`el._end`) so that it can be stopped |
| `sysFrame` | after each of its waits it returns when the board has changed |
| `covPost` | `RP.d?.version` where it read `RP.d.version` after its wait |

Added with `nxOn`: `sysLoad` (the site's load, every call), `sysAsk` (as found: a draft first), `sysPrompt` (the root's card,
“For the developers”), `versionsMenu` (on the site only), `bdAct` (Open on a page type's frame), `askSend` (the ask at an item),
`slKeys` (B on the site), `pop`, `where`, `where:switch`, `where:wire`, `drawn`. `fdHtml`'s one seam is not used: with the switch
on the root's card is drawn by `nxSiteRootEl`, so `fdHtml` is not called.

The stub replaced in place: `nxGoPage(path)`. A path of this site only. At full size the page is loaded. On a page's board the
frame whose page it is is selected. From the site, and from a block's board, the page is gone into (`nxSiteToPage`).

The section “next: the site as found”, its rules under the same comment in `NX_CSS` (the root's card in the panel, “versions”)
and in `NX_PAGE_CSS` (the root's card, the areas' titles, the site's menu). For tests: `window.__slNext.site()` answers null where no site is up, else `{ draft, state: 'found' | 'draft',
up, eds, reading, types, typesFrom, blocks, more, pages, drawn, groups, gaps, find, standing, stand, areas, frames, loading,
sel, drafts, card, menu, from, pushed }`. `window.__slSystem` keeps its name and works with no draft (`state.id` is null).

For the pieces after this one:

- **The navigator** takes the site's menu behind its head (`nxSiteMenu(from)`; the part on `where:switch` then goes), opens a
  group of the root's card with `nxFdOpen(key)`, and takes a block's Open in place (`bdAct`'s part passes it on today).
- **The panel on boards** puts the root's card where a selected frame's card stands: `nxSiteCardHtml()` is its markup,
  `nxSiteCardAct(b)` its presses, `nxSiteCardDraw()` what draws it today at the foot of the panel's list (the selection has no
  seam yet, so it is drawn again after a press and a key).
- **A request on the design system as a card** hangs on `sysAsk` after this piece's part, which passes the call on once a draft
  is open. “The last change” is still the card's first part with a draft.
- **A picture of a frame** (`shotOf`) does not yet hide the site's menu.

Tests: `test/smoke/next.d/09b-site.mjs`, on a made-up Edge Delivery site of the smoke's server (`/acme/…`: four pages, a query
index with two templates, a navigation and a footer, one stylesheet; `window.__SL_PAGE_URL` names the page's address on that
site, and what the server asks of the site is answered by the same server). Eighteen steps: the site as found; the foundations;
an item and the first change; the site's menu; the root's card and the upload; a draft's versions; a draft that is gone; a
design system that could not be read; out and in ten times (frames, nodes and listeners counted); into a page; a host that is
not Edge Delivery; what a board cannot draw; and, after the review: the tools as found; a request in the address; two requests
before the first draft is back; a map that is not whole; a site that could not be read; then the switch off and a phone. Three checks of `05a-where.mjs` follow: on a page's board the site's name is a way now (a link to
`?sl-system`), where it was drawn and no way.

#### Step 9's spike: what it costs to draw the site with no draft (22 December 2026)

Tried on five Edge Delivery sites (38 to 103 pages read; one with a query index of 189 rows; one behind a login) and on three hosts
that are not Edge Delivery addresses, on the Node server, with no model call. The site's map, read by the server for the first time,
took 0.7 s to 12.3 s (41 to 106 requests) and is a store read after that. One site of five had a query index and none had a template
column. With a GitHub token every design route makes one call to GitHub (about 0.35 s) even when everything is kept.
`design/foundation` with no draft answered in 2.3 s to 3.6 s cold and 1.3 s to 2.4 s warm where the site has a design folder, because
the folder is read again on every call; 3.0 s cold and 0.35 s warm where it has none. The site's CSS reading and its inventory cost
0.4 s to 2.6 s and 22 to 41 requests each time they are not in memory; kept, they are 1 to 8 KB and 260 to 350 KB. Asked before the
map is there, `design/foundation` reads the site's pages itself. With no draft, `design/draft/board`, `coverage`, `pages` and `prompt`
answer 404 "No such draft.". On a host that is not an Edge Delivery address `design/foundation` and every `design/draft` route answer
400, `site/read` answers 400 "This page is not on a site Stardust knows.", and `design/state` and `design/blocks` answer with nothing
in them; two of the three pages had no custom property on their root. The page types of real design folders have names and no example
page, so they were never taken: on five of five sites the types were grouped by blocks, always 12 of 17 to 36 groups, 1 to 9 of the 12
a single page. A draft's board, which draws the same frames, showed its root's card 0.2 s to 1.2 s after the address, the first page
type at 0.9 s to 1.8 s, all 12 at 2.8 s to 4.7 s, and all 33 to 36 frames as pictures at 6 s to 8 s (13 s where one block never
draws). It made 2,556 to 3,490 requests and the tab grew by 60 MB to 490 MB. At Fit, 36 frames sit at 34% to 37% in a window of 1440
by 900. Taken down in place and mounted again ten times, the board left nothing behind for good. For 30 seconds after a leave the old
frames' documents stay, held by one timer a frame, and those timers change the next board's count of frames loading (one at a time,
or six) unless they are told the board has changed.

What this decides. Three frames at a time, 24 blocks and the order (page types first) stay. The folder's text is kept by its SHA and
the SHA already resolved is passed on, which brings the warm card to about 0.4 s. The CSS reading and the inventory are kept in the
store for a day. The site asks for the map before the foundation, and `design/site` reads the map from the store only. The site keeps
to 18% at Fit. Taking the board down sets the count of frames loading to zero and stops the old frames' timers. On a host that is not
an Edge Delivery address the card is drawn from what the browser reads on the open page, computed values included.

As built, on one site of 38 pages with no way to its repository (the server's own state fresh): the root's card 1.0 s after the
overlay started and the first page type a picture at 1.3 s; the second time 0.2 s and 0.8 s; entered in place from the page's
board 0.1 s and 0.7 s. All 12 page types at 2.7 s to 3.3 s. 36 frames at 40% at Fit.

### the navigator and a block in place (`next-09c-navigator-block`)

The navigator is the same panel at the left of every board: the site, a page's board, a block's board. A block opens where one
is, with no new tab and no load. On a block's board "Details" is a face of the panel. A request for the design system typed on a
page asks first, and is made on the site.

What a person sees, with the switch on:

- **The navigator.** 290 px, at the left of the board, over it. Its head is the site's name and, under it, what is on screen of
  the site: "As found: read from the site" or the open draft's name on the site; elsewhere how much of the site was read ("37
  pages" where the map is whole, "100 pages read" where it is not). On the site the head opens the site's menu (As found, and
  the drafts); elsewhere it is the step out to the site. Then one field, "Find a page, a block, a colour…", and the lists:
  - "On this page", on a page's and a block's board: the blocks of the page Stardust was opened on.
  - "Colours and type": one row for each group that was read, with its count. A press shows the site with that group open on the
    root's card.
  - "Blocks", with a "+" for a new block: each block with the pages it is on. A block that is on no page is greyed. A press opens
    the block's board, in place. With Command (Ctrl off a Mac) on a block's board the block goes under the ones shown, as today.
  - "Page types": a press shows the site with that type's frame selected.
  - "All pages": the pages the site's index names, the page one came from first ("you came from here"), 50 at a time; a page not
    read is said so. With no index the title is "Pages read". A press goes into the page: its board (this page in place, another
    page by a load).
  - "In progress": how many things are not saved yet (`site/progress`). Without the memory's database the count is of this board,
    and the list says so.
  - "Signals": only where a piece gives the sources (the seam `nav:signals`); none does yet.
  The field narrows every list at once and searches the pages on the server (`site/pages`, 250 ms after the last key). The row of
  what is on the canvas is lit. A read that fails says so in its group, with "Try again". On a host that is not Edge Delivery the
  navigator says so and lists what the page has.
- **On the site with a draft open** the state's tooltip in the top bar names the draft: the head that names it may be shut.
- **Opened by the person only.** The navigator opens and shuts by its button at the left of the top bar and by Command-\ (Ctrl
  off a Mac), and by nothing else. It comes back as it was left, on every board (`localStorage['sl:nx-nav']`). What it lists is
  read when it is first open on a board, not before.
- **Counts say what they count.** A number of pages is said only where the server calls the map whole (`pages.whole`): "Hero ·
  3 pages", "30 pages or more" at the cap. Otherwise "3 of the pages read", and a page type carries no count.
- **A block, in place.** From the navigator, from Open on a block's frame of the site (and a double click on its name), from
  "Open the … block" under a card's "more" at full size, from a block's link in the ask, and when act or ask names a block for
  every page. The board that is up is taken down, the address gains `sl-component` (and `sl-at`) as a history entry, and the
  block's board is drawn in this document. Back and Forward leave and come back. B and the toolbar's board place go back to
  where one came from. The site's name in the address steps out to the site, in place. A modified click is the browser's: a
  new tab. From a draft at full size, and on a prepared component page, it is a load.
- **How far a block reaches is said before anything is asked.** In the top bar's state ("Reaches 3 pages"; "Reaches 2 of 4 page
  types" where the map is not whole; "Not seen on a page yet"), and on a card that stands above the panel's list on a block's
  board: the block's name, the same line, "A change made here changes this block on every page that has it. Nothing is written
  to the site until you save, and saving asks first.", and "Details". Where it could not be read the card says so, with "Try
  again".
- **Details**, a face of the panel on a block's board (its button at the right of the top bar, Command-., the card's button): the
  panel's title is the block, its subtitle "Details". Where it reaches. Where it lives: the block's code (its files as this page
  loaded them, else Edge Delivery's convention, said as a convention; "kept in Stardust" for a block made here), its contract in
  the design folder, the pages whose documents hold its content. Then what the Properties panel holds, a variant's row picking
  it on the board. The Properties aside is not made. A card that opens takes the panel back.
- **A request for the design system typed on a page** does not move the view. Its card asks: "This changes the design system,
  for every page. Open the site to make it there?", with "Open the site" (and where it will go: "It goes into the draft …", or
  "It starts a draft of the design system, named from your words.") and "Change this page only" (today's way: a comment of the
  page). "Open the site" opens the site in place and sends the request there.
- **An address never starts work.** A request in a block's address (`sl-ask`) is put in the ask, unsent, on a block's board and on
  a new block's board. With the switch off it is sent, as today.

The site is opened and the request sent only for a press of the person's on that answer (`nxOwnPress`, read in the question's
pick from the event that reached it): the browser's own event (`isTrusted`), still being handed around (its phase), and either
a click whose path holds the answer's own control or the key of its number. No flag is kept and nothing is timed. A script's
click, a script's key, or a call that reaches the pick makes nothing: the words are in the ask again, unsent, and the ask says
so. Typed, that answer does not open the site either: the ask says to press it. On a host no design route reads the question
does not offer the site: it says why, and offers "Change this page only".

How the press on "Open the site" is carried (`nxToSiteGo`): one object, made by the press, held in memory only. It is used once,
and only if all of this holds once the site has been read: it is still that object; the board up is the one that press mounted;
the site shows the draft the answer named, or is as found when it named none; the site was read; less than 30 seconds went by.
Otherwise nothing is sent and the words are put in the ask. No address holds the words and nothing is stored, so a reload, a
link, Back or a late answer finds nothing to send. Two presses make one request.

The lines added to old functions (`packages/overlay/src/overlay.js`; none is in a `see-frame` part):

| Where | The line |
|---|---|
| `canvasMount`, where the panels are made | `if (NEXT && nxNav(page)) { … } else` before today's three branches. `nxNav` makes the navigator on every board and answers true only on a block's board drawn in this document, where it stands in for `cvNav()` and `cvProps()` |
| `canvasMount`, a new block's board handed a request by its address | `if (NEXT) { nxBlockHanded(ask); return; }` before the request is sent |
| `canvasMount`, a block's board handed a request by its address | `if (NEXT) { nxBlockHanded(ask); return; }` before the request is sent |
| `bdBar`, last statement | `if (NEXT) { const r = nxSeam('bdBar', bar); if (r !== undefined) return r; }` (a new seam name: the bar was drawn and wired; a part answers nothing, so every part runs) |
| the listener of Command-\ | `if (NEXT && nxNavKey(e)) return;` as its first statement |
| the root's listener for a link to a block's board (`[data-cmpl]`) | `if (NEXT && nxBlockLink(a, e)) return;` before `cvOpenTab` |
| where the ask's chip of a block gets its link | its title, `NEXT ?` “Open the … block: every variant of it on the site” `:` today's words (a new tab) |
| `bdTools`, the Open tool's words | `: NEXT && n.sys && (n.kind === 'sblock' \|\| n.kind === 'ptype') ? nxOpenTip(n) : 'Open in a tab'` |
| `nxBarBoard` (the toolbar's board place) | `if (nxBlockLeave()) return;` after the site's line |
| `nxBoardDown` (out and in), a board that is no page's | `if (!CV.system && nxBlockLeave()) return true;` before today's link back |
| the card and the panel: the card's click listener, `nxCardAct`, `nxPick`, the question's `XR.qPick` (in `nxQuestion`), the key of an answer's number | the event of the press goes down to the question's pick as one more argument, last and optional (`nxCardAct(t, what, b, e)`, `nxPick(t, id, e)`, `XR.qPick(o, e)`, `pick(o, e)`): a question whose answer starts work reads it. No other caller changes |
| `nxChipPlace` (where you are) | `if (CV.on) return;` after its first test: a board entered in place finds the chip made at full size, and the toolbar moving under an open panel must not bring it back |

Shared code changed in place: `shotOf`'s list of what a frame's picture hides gains `.nx-nav, .nx-site-menu` (with the switch off
no such piece exists).

Changed in "next: the site as found", as its notes asked: `nxSiteMount` takes a block's board down in place (`nxBlockAway`) where
it loaded the site's address; its part on `pop` passes on an address that names a block; the site's menu's button is the
navigator's head, so its parts on `where:switch` and `where:wire` and the five rules of the button in the top bar are gone.

Added with `nxOn`: `bdBar` (the two panel buttons), `drawn` (three parts: the navigator, the block's card and Details, the row
under a card's "more"), `bdAct` (Open on a block's frame of the site), `slKeys` (B on a block's board), `pop`, `where` (the
address and the state on a block's board), `xrAct` (a request for the design system at full size; a block named for every page
and a new block, in place), `askSend` (while the question waits), `move:view` (just ask's move "show the site": the site as
found, in place; it starts no draft and sends nothing).

Seams of this piece's own, for the pieces after it. Each is a call: the first part that answers gives it.

- `nav:progress`, given nothing: `{ unsaved: a number, partial }` from what a piece has read already. With no part, or when the
  part answers nothing, the navigator asks `site/progress` itself. This piece adds the part for the boards' conversation: what
  its switch has read (`NX.prog.got`), while it is not stale.
- `nav:progress:open`, given nothing: the press on "In progress" (turn the switch). This piece adds the part: `nxProgSet(true)`.
  The row is a button where something is not saved; else words.
- `nav:signals`, given nothing: the sources, `[{ label, word }]`. With no part there is no "Signals" list.
- `nav:signals:open`, given the row's place in that list: the press on a source.

The section "next: the navigator and a block in place" holds: `NX.nav` (through `nxNv`); `nxNav`, `nxNavSet`, `nxNavKey`,
`nxNavBar`; `nxNavSiteRead`, `nxNavSiteUp`, `nxNavLoad`, `nxNavReload`, `nxNavFd`, `nxNavPages`, `nxNavMore`, `nxNavProgress`, `nxNavFind`;
`nxNavBlocks`, `nxNavGroups`, `nxNavHead`, `nxNavHeadHtml`, `nxNavListHtml`, `nxNavPageRow`, `nxNavDraw`; `nxNavClick`,
`nxNavSite`, `nxNavWhenSite`, `nxNavGroup`, `nxNavType`, `nxNavPage`; `nxBlockHref`, `nxBlockUp`, `nxBlockWhenUp`, `nxBlockDown`, `nxBlockAway`, `nxBlockLanded`, `nxBlockLeave`,
`nxBlockMount`, `nxBlockOpen`, `nxBlockSend`, `nxBlockHanded`, `nxBlockLink`, `nxOpenTip`; `nxBlockReach`, `nxBlockLives`,
`nxBlockSay`, `nxBlockAgain`, `nxBlockCardDraw`; `nxBlockDetails` (the page's `nxDetails`: that name is saving's), `nxDetailsHtml`, `nxDetailsSync`, `nxDetailsClick`; `nxToSite`,
`nxToSiteAsk`, `nxOwnPress`, `nxToSiteGo`; `nxNavWords`. Its rules: the block's card and Details in `NX_CSS`; the navigator in `NX_PAGE_CSS`,
with step 0's properties, so the light theme follows.

For tests: `window.__slNext.nav()` answers null where no board with a navigator is up, else `{ open, board, head: { name, state,
menu, way }, groups: [{ key, title, count, said, again }], rows: [{ group, kind, v, label, count, lit, dim, href }], lit, said,
q, finding, loaded, loading, whole }`. `window.__slNext.block()` answers null off a block's board, else `{ id, up, fresh, from,
pushed, reach, card, details, carry }`. `where()` answers the site's name, Blocks and the block on a block's board.

Tests: `test/smoke/next.d/09c-navigator-block.mjs`, sixteen steps on the made-up Edge Delivery site of the smoke's server, with a
server of its own: the navigator on the site; the field, the server's words as text, a read that fails; a block in place with
Back, Forward and B; Open on a block's frame; another block, Command-click, the card, Details (the twins of the first smoke's
steps on a block's board); the light theme; the navigator on a page's board; a design-system request and the press that carries
it (the answer pressed with the page's own mouse and key); what does not send it (a late answer after Back, Back then Forward,
a second press, a draft that is gone); a press nobody made (a script's click, a script's key, a request nobody typed then a
script's click: none of thirty each sends; a typed answer does not open the site); where the site is not what the answer said
(the drafts not read, the site not read, more than thirty seconds, a host that is not Edge Delivery); a block named for every page and a
request in a block's address; "Open the … block" under a card's "more"; a map that is not whole and a reach that could not be
read; a host that is not Edge Delivery; the switch off and a phone. Four files of other pieces follow: `09b-site.mjs` opens the
site's menu behind the navigator's head; `05a-where.mjs` holds the new address of a block's board; `06b-board-cards.mjs` holds
Fit with the navigator and the conversation open, where it held the Properties aside; `08d-just-ask.mjs` holds the move "show
the site" made and said, with nothing written, where it held it refused.

### the site's signals (`next-09d-site-signals`)

The signals and the work in progress at the site's reach, on the site's board (`?sl-system`) and nowhere else. The server's half
(`define/actions`, `define/split`, `define/do`, `define/decide`, `findings/attachments` and `findings` with `site: true`) is in
`packages/server`; this is the overlay's.

What a person sees, with the switch on:

- **D, and “as it is used” on the toolbar, show the site's signals**: the panel's second face, its title the site's name, its
  subtitle “Signals”. At the head the sources (“An audit · 5 findings”, a file by its name) and “Add a file”. Under them
  “Suggested, from what the files say”: one row for each finding a file gave, with what to do in plain words, a label for where
  it goes (“Change the design system”, “Fix the Hero block on every page”, “Change the page /contact”), where it comes from,
  the finding itself behind the chevron, and “Not this”. With nothing read yet: “Nothing is suggested for this site yet.”
- **A file** (an audit, a brief, a spreadsheet) is attached with “Add a file”. It is uploaded as any attached file is
  (`attachFiles`, `board/save`) and goes nowhere else. It is read only when the person presses “Read this file”: today's
  route `findings/attachments`, with `site: true`, one request to the model, said before the press. A read that fails says so
  and keeps the file. What the read found is the site's suggested actions, read again.
- **Text.** A file's name, a finding, what to do about it, a source's label: all drawn as text (`esc`), never as markup. A
  page a file names is drawn as a way only when it is a path of this site, checked in the overlay again (`nxSsPath`: the
  site's own pattern for a path, this origin, that very path); anything else reads “It names a page that is no page of this
  site.”
- **The selected action marks its place, and nothing else is marked**, only while the face is on screen (the panel closed:
  no mark, and the toolbar's place is not lit): a dashed amber outline around the block's frame, around
  the frame of the page type that holds the page, or around the item of the root's card its words name. A page of no page
  type drawn, and words no item fits, mark nothing.
- **Before “Do these” is pressed** the foot says, for what is ticked: where each goes (the server's sentence, `define/split`),
  how far they reach (“Reaches every page type (2): 4 pages, …”: pages only when the server says the site's map is whole,
  page types otherwise; a page's action always by its path, “Reaches the page /contact.”, whatever page type holds it) and what the press uses (“The press sends one request on the design
  system: 1 to 3 of the requests you can make to the model in an hour. The first change starts a draft.”). The button is off
  until the split is read.
- **A tick, a rewording, a file read, a decline, a way and “Do these” take the person's own press** (`nxSsOwn`; a tick is
  taken from the click on its box, never from the box's `change`, which the browser sends as its own also after a script's
  `click()`): the browser's
  own event, read while it is dispatched, begun on the control itself, the control in Stardust's own shadow root, no label
  naming or holding it, a pointer's click inside its box. No flag outlives the event and nothing waits on a timer. A change or
  a click a script makes, and a click on a label the page adds for the control, do nothing; a box a script ticked is put
  back. The words of a row are the server's, or what the person typed into its field (what the browser says was typed): a
  value a script writes there is not kept, drawn or posted. **What cannot be held:** the shadow root is open, so a script of
  the page that moves the real control under the pointer gets a real press.
- **“Do these”, once.** A second press while the first is kept does nothing. The press keeps what was ticked (`define/do`,
  `site: true`, no model call) and starts one thing: everything of the design system's, as one request through `nxSiteAsk`
  (the first change starts a draft). What is about one block or one page is **not started**: the face's first lines say how
  many, and each such row carries its way (“Go to /contact”; “Open the Hero block”). A block that is on no page of the
  site as Stardust read it has no board to open: its row says so and has no way. What could not be done is said in the face's first lines, before everything else.
- **A row says only what is true.** The server keeps what was ticked when “Do these” was pressed (`chosen`). Such a row
  reads “ticked before”; a block's or a page's reads “ticked before, not started” and carries its way for as long as it is
  chosen, after a load too (the way is made from the row, which the server gives). “asked for” is said only of the design
  system's, and only once its request was sent and answered in this document; while it is made, “its request is under way”;
  refused (the hour is full, no draft), “ticked before, its request was not sent”, and the refusal is the face's first line.
- **A way puts the request in the ask, unsent.** In place (the page this document is; a block's board once it is up) the
  words never leave Stardust's memory: the cursor is in the ask and the toolbar's line says “From the site's signals: the
  request is in the ask. Nothing is sent until you send it.” Where the way is a load, the words are kept for the tab in
  `sessionStorage`, which the site's own scripts can write: **Stardust does not vouch for them**. They are taken only when
  written before this document began and within the ten minutes before now (a time ahead is refused), for the very page or
  block they name; put as one run of words (no empty lines), only when they are 700 characters at most and the field shows
  them whole; the cursor is not put in the ask (Enter sends nothing); and the line says “Words carried from the site's page:
  read them before you send”. A block's board that did not come, or came with no block on it, is said in the first lines,
  and nothing is put anywhere. Back from where a way led brings the site with the face as it was.
- **Nothing starts later.** An answer that comes after the site or the signals were left starts nothing, also when they
  were turned on again meanwhile, and the face says so. After a load nothing is sent.
- **“Not this” declines an action on the server** (`define/decide`, `site: true`, `dropped`): it is not suggested again, after
  a load either. “1 declined before: not suggested again.” stands under the list.
- **In progress, on the site.** Step 6's switch “Everything | In progress”. With it on, the frames that hold something not
  saved yet, or saved lately, wear their state's pair, and the panel lists the same rows under “Not saved yet” and “Recent”
  (a page's changes and drafts are one row; a look or a block; a new page; a draft of the design system; a migrated page). A
  row pressed selects its frame. The list is read from `site/progress`. Until it answered the list says that it is reading;
  “Nothing is in progress: everything Stardust knows of on this site is saved.” is said only on the server's word, and never
  while a request on the design system is being made here or the answer is read again (the list is read again when the
  draft on the board changes and when a request ended); a read
  that failed says “What is in progress could not be read: …” with “Try again”, and nothing of an earlier answer stays. The
  switch stands in the top bar, after the state (the part on `where:switch`), whole with the navigator open and shut.
- **In the navigator, on the site.** “Signals” lists the sources by name with what each gave (“audit.pdf · 5 findings”); a
  press shows the site's signals. They are read when the navigator first asks (`define/actions` with `site: true`, no model
  call). “In progress”: pressed, it turns the switch and the list comes; while the switch is on and the site answered, its
  count is the list's rows, so the navigator and the panel say the same number (a request being made here counts as one).
  With the switch off the count is the navigator's own.

With the switch off none of this exists: no face, no hook, no request with `site: true`, no read of `site/progress`.

**Lines added to old functions, and to other pieces' sections.**

| Where | The line |
|---|---|
| `nxLabelDraw` (the boards' conversation) | `const mark = CV.system ? nxSeam('progress:mark', n) \|\| null : nxProgMark(n.id);` (it was `CV.system ? null : …`): the new seam `progress:mark` |
| `nxBarUsed` (the toolbar), first statement | `if (CV.on && CV.system) { nxSsToggle(from); return; }` |
| `nxBarUsedWhy` (the toolbar), first statement | `if (CV.on && CV.system) return '';` |
| `nxBarSync` (the toolbar) | `lit('used', !!NX.sig?.on \|\| nxSsShown() \|\| …)` |
| `nxNavProgress` (the navigator), after its own read of `site/progress` | `const late = nxSeam('nav:progress');` and, when it answers a number, that count (seven lines): the seam is asked again when the read ends, so the count is the list's whichever read ended last |

| `render` (today's function), its second statement | `if (XR && (XR.card \|\| XR.ghost) && !xrOn() && !(NEXT && nxFdAsked())) xrClear();` (the condition `&& !(NEXT && nxFdAsked())` added): a draw does not let go the ask at an item of the root's card. With the switch off the test is as it was |
| “the site as found”, before `nxFdPick` | the new `nxFdAsked()`: the ask is at an item of the root's card that is still on the card |

One line of today's interface is touched, `render`'s, and it is the same with the switch off; the other five are in sections
of the new interface.

**An item of the root's card stays chosen when Stardust draws again.** An item is chosen with pointing off, and `render` let
go any ask at a part while pointing is off. So the draw `boot` makes 2.5 s after a load, and any draw an answer brings
(the work in progress read again, a late read), let the item go while the person typed: the ask went back above the toolbar
without its words and without the cursor, and the next Escape closed Stardust. Found at the join: the design system's
cards' first step failed whenever its board came up in under 2.5 s. Now the item stays, with its words and the cursor, until
Escape, a press elsewhere, a send, the card drawn again without it, or the site left.

**Parts added with `nxOn`:** `slKeys` (D on the site), `progress:mark` (new: a frame's mark on the site, `{ kind, at }` or
`null`), `where:switch` (the switch in the top bar's slot on the site), `where:wire`, `drawn`, `nav:signals`, `nav:signals:open`; and,
put first in their lists so that they answer on the site before the parts that answer for a page and a block,
`nav:progress` and `nav:progress:open`.

**The section** “next: the site's signals” holds `NX.ss`; `nxSsUp`, `nxSsOwn`, `nxSsShown`, `nxSsPath`, `nxSsTypeNode`, `nxSsItem`, `nxSsPlaceOf`,
`nxSsPlace`, `nxSsSelect`; `nxSsRead`, `nxSsSplit`; `nxSsReach`, `nxSsCost`, `nxSsOff`; the face (`nxSsBodyEl`, `nxSsRow`,
`nxSsWayOf`, `nxSsSaidHtml`, `nxSsHeadHtml`, `nxSsHtml`, `nxSsFootHtml`, `nxSsDraw`, `nxSsClick`, `nxSsChange`); the files (`nxSsAttach`,
`nxSsFilesRead`); `nxSsDrop`; `nxSsDo`, `nxSsDoRun`, `nxSsWay`, `nxSsGo`, `nxSsPut`, `nxSsHand`, `nxSsHandDrop`; `nxSsOpen`, `nxSsClose`, `nxSsToggle`,
`nxSsSources`; in progress (`nxSsProgRead`, `nxSsProgNode`, `nxSsProgMarks`, `nxSsProgRows`, `nxSsProgHtml`, `nxSsProgCount`,
`nxSsProgSync`, `nxSsBusy`, `nxSsNavTell`); `nxSsSync`. Its rules stand under its comment in `NX_CSS` (the face reuses the signals' rows, sources and
foot: `.nx-sg-act`, `.nx-sg-srcs`, `.nx-sg-foot`) and in `NX_PAGE_CSS` (the one mark, `.nx-ss-place`).

**For the pieces beside it.** `nxSsOpen(from)` shows the site's signals; `nxSsSources()` answers `[{ kind, label, n }]` as
last read, or `null` before a read; `nxSsProgCount()` the number of rows not saved yet across the site, or `null` until the
server answered. After each of its reads this piece calls the navigator's `nxNavProgress`, which asks `nav:progress` again.

**Kept in the browser:** `sessionStorage['sl:nx-ss-hand']`, only between a press on a way that is a load and the arrival
there: `{ path | block, text, at }`, read on that page or block's board of this tab and removed; a page that is not the one
leaves it, and it is refused once ten minutes old. It puts words in the ask as words Stardust does not vouch for (above).
It never sends.

**For tests:** `window.__slNext.siteSignals()` (null where no site is up): `on`, `shown`, `title`, `sub`, `sources`, `files`,
`rows` (`id`, `says`, `chip`, `from`, `tick`, `sel`, `before`, `label`, `way`, `whys`, `page`), `said`, `ways`, `first`, `split`, `reach`,
`cost`, `note`, `go`, `doing`, `sent`, `place`, `lit`, `declined`, and `progress` (`on`, `answered`, `failed`, `where`,
`listed`, `text`, `unsaved`, `saved`, `count`, `marks`). It starts nothing.

**Tests:** `test/smoke/next.d/09d-site-signals.mjs`, fifteen steps on the smoke's made-up site, with a server of its own. The
files are read by the smoke's fake model (`SITE_FINDINGS` in `test/smoke/server.mjs`). It holds: D and the toolbar's place;
a file read only on the press, with `site: true`, and never by a click a script makes; markup, a script, an address and a
climbing path drawn as text and as no way; the three kinds of mark, none at rest and none with the panel closed; the reach
(a page of a page type by its path) and the cost before the press; a tick and a rewording a script makes (a `change`, and `click()` on
the box, after which the browser's own `change` says nothing of who pressed: the tick is taken from the press), and a click
on a label the page adds, doing nothing, and the words posted being the words typed; one `define/do`, one draft and one request
for a double press, none for a script's click; the block's and the page's not started, said first, each with its way on its
row, still there after two loads; “asked for” only on the rows whose request was answered, “ticked before” after a load;
a refused request said first and on its row; the request in the ask of the page gone to, unsent, the cursor not in it, the
line not vouching for it; nothing started after a load; a declined action gone after a load; an answer that comes after
the signals were left, and turned on again, starting nothing; a failed read of the work in progress, then the frames' pairs
and the rows, then the server's “nothing”, and not “nothing” while a request is under way; words the page itself leaves
(a time ahead refused, empty lines taken out, too long refused, Enter sending nothing); a block's way in place (its board
with no load, the request in its ask, unsent and whole, Back to the site with the face as it was; a block on no page with
no way); the navigator's Signals and In progress on the site, the same count in both, the switch in the top bar at 1,440
and 860 px with the navigator open and shut; an item of the root's card chosen, words typed, the work in progress read
meanwhile: the item, the words and the cursor stay, and Escape lets the item go without closing Stardust; the light theme; the switch off and
a phone, on a page and on the site's address. One step of `07b-signals.mjs` reads
the site's board anew: D and the place show the site's signals there, and the page's own stay off.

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
a card with its request alone and "Made before answers were kept."; version 1 and a version brought back are none. That
sentence is said only once the read answered (`NX.sys.read`: `'wait'`, `'ok'`, `'failed'`). Until then a card of a version says
the version's note and "What was said is being read…"; when the read failed, "What was said could not be read." with "Try
again" (the read is tried again by itself after 2, 6 and 15 s), and no card is a step of the undo line before it came. A
version with no say after one that has a say reads "Its answer was not kept." (a say can be lost on a server with no
database). A version is read as brought back only when it has no say: a request typed in those words is a request. What the tab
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
place, as the card's next request (`nxSysFix`). The fix is then counted against what the frames held before the card's first
change, so a fix that does not fix leaves it said, with the offer; and the card's reach is its requests' together.

**An item of the root's card** is selected by the site's piece (“the site as found”: `nxFdPick`, step 1's ask at a part, its
send taken on `askSend`). This section adds, there: the item is what the request's card is about (a part put before the
site's on `askSend` keeps it, `NX.sys.items`; the site's piece ends the request's words with "About the colour brand …" for
the model, and the card draws the person's own words, `nxSysShown`); a value alone typed at a token is set by hand
(`nxSysHand`, then `nxSysSet`; as found the first change starts the site's one draft first, `nxSiteDraft`); a value alone at a
value read from the CSS goes on as today's sentence, which makes its token; and the ask's reach is lit and fixed ("The change
reaches the whole site"), with attach and the add-ons' tools not drawn: a request on the system takes words alone
(`nxSysDress`, a moment after the click). The open card's item wears the card's tag ("2 brand", square, 2 px, outside), and
the ask in the panel's foot then reads "Ask for another change to brand…"; a request sent from there is about that item. A
request from elsewhere (the tests' hook, one handed from a page) is about no item. "Send again" on a request that did not go
sends it whole (the card draws and keeps its first 300 characters).

**As found there is no draft and no card** (`nxSysId()` is `sysDraft()`): the site's piece starts the draft at the first
change and then passes `sysAsk` on, so the request's card is the card of the draft it started. The says are read the first
time a draft is taken (the event `sysTake`): the load itself is the site's piece's, which takes `sysLoad` whole.

**Undo.** A system's change is a step on the one line of undo, of kind `version` with `sys: true` (`nxSysStep`): taking it back
posts `design/draft/restore` with the version before the request, putting it back with the request's last version, each a new
version of the draft. The card's Undo is that step ("Redo" once the change is off the draft, and the card says "This change is
off the draft."). Whether the draft holds a change is read from the versions' notes (`nxSysHolds`). After a reload each change the
draft holds is a step again.

A version brought back is the draft as it stood then, whatever was made since, and the draft is shared. So, in `nxSysRestore`:
the draft is read first (`design/draft`), and when its version is not the one this tab drew, nothing is brought back: the draft
is drawn as it is, with what was said since, and the card says "The draft changed since. Look, then press again.". What else a
press takes off the draft, or puts back, is named before it: Undo on a card that is not the newest reads "Undo this and 1 after
it", with a line in the card ("Undo also takes off what was made after it: other #123456 → #abcdef (by Sam)."); Redo on a card
whose change is off names what was made since ("Redo takes off what was made since: …") (`nxSysMoves`). It is named after it on
the toolbar's line ("Taken back: brand #ffffff → #eeeeee, and 1 made after it: other #123456 → #abcdef"). A press that would
take other changes with it runs only from the card that named them, as it stands: Command-Z, and a card drawn before the draft
moved, stop and say so. The server takes a base with `design/draft/restore` (`base`, the version the caller saw: when the
draft is at another, 409 with `{ error, version }` and nothing written). The overlay does not send it yet: until it does,
between the read and the restore another person's change can still slip in, and is then off the draft with its card saying so.

**The state after the address** (`nxSysState`, a part on `where`): "Draft of the system · 2 changes · 1 to look at" (the changes
the draft holds; what the coverage found, in today's words). `nxCovLines(c)` gives the coverage as one line and a list, for the
design's card of the next piece.

Lines added to old functions (none is in a `see-frame` part):

| Where | The line |
|---|---|
| `sysEdit`, first statement | `if (NEXT) return nxSysSet(changes, note);` |
| `sysTake`, last statement | `if (NEXT) nxEach('sysTake', r);` (the draft as an answer gives it: the load, a request, a value by hand, a version brought back) |

Shared code changed in place: with the switch on `sysCompare` answers `by: [{ node, changed }]` too, for each frame the id of
its node on the board and how many of its elements look different (`...(NEXT ? { by } : {})`). With the switch off its answer,
and so every measure sent and what `window.__slSystem.ask()` answers, is today's field for field: the smoke compares the bytes.

Parts added with `nxOn`: `sysAsk` (a request that reaches a draft is a card; the same answer, `{ say, drawn, rounds, version }`),
`sysTake` (the versions; the says the first time; `RP.last` emptied, so "The last change" is not drawn on the root's card),
`threads` (on the site the comments of the page under it are not its cards; one made there in this tab stays), `list`, `card`,
`drawn`, `where` (after the site's: the changes the draft holds, "no changes yet", what there is to look at), and the three
below. Two parts are put before the others': on `number` (the boards' conversation's answers every call) and on `askSend` (the
site's takes every send at an item): `NXS.number.unshift(…)`, `NXS.askSend.unshift(…)`. One listener on the window (a click on
an item, in the capture phase) dresses the ask the site's piece puts there.

Seams of the new interface's own, added to the undo line's section as lines of their own (no line of that section is changed):

| Name | Where | Kind | Given | What a part does |
|---|---|---|---|---|
| `step:ok` | `nxStepOk`, first statements | a call | `step, back` | answers whether a step of its own can run |
| `step:now` | `nxLineNow`, first statements | a call | `step, back` | answers its step's words |
| `step:stays` | `nxLineStays`, first statement | a call | `step, back` | answers anything to keep its step where it was when it did not run (this section's part says why on the toolbar's line, with the panel closed too) |

For the pieces after this one, two seams of this section, each a call: `sys:body` (text, on) answers fields to add to a
request's first call; `sys:answer` (r, text, on, live) takes an answer that changed nothing and is that piece's to tell (what
the part answers is what `nxSysAsk` returns). With no part such an answer is a card of the tab.

The section is "next: a system request is a card"; its rules stand under the comment of the same name in `NX_CSS`. Its state is
`NX.sys`. `nxSysSave(id)` stays the stub (the next piece's). The card is open by `NX.bd.open` (an id that starts `sys:`), so one
card is open at most, with the comments', the overlay's own and the runs'.

For tests, `window.__slNext.system()` answers `{ draft, version, state, busy, read, cards: [{ id, n, last, num, tag, on, kind, values,
reach, line, look, held, live, open, requests, text }], picked, mark, coverage, steps, designs, roll, prompt }` (`designs`, `roll`
and `prompt` are `null` until their pieces land); `panel()` lists the system's cards, each of kind `system`. With the switch on
`window.__slSystem.last` reads the newest say, in the shape today's "last change" has.

`test/smoke/next.d/10b-system-cards.mjs` holds ten steps, on a server of its own (the tenth port after `next.mjs`'s), with
drafts made through the routes and two page types whose examples are the smoke's own pages: a request at a colour is a card (no
toast, the ask at the item, the value before and after, how far it reaches, what it made worse, the state, `n` and `on` sent
with every measure); after a reload the cards are there, and Command-Z and Shift-Command-Z each make a version; a value alone
is set by hand, and the card's Undo; "Fix it" on the same card, "Leave it" (which stays away after a reload), a question and a
failure as cards of the tab, with markup in the words drawn as words; another window and the light theme; as found, two requests before the first is back start one draft and each is a card of
it; Undo and Redo on a
draft another person changed meanwhile (nothing is brought back, the draft is drawn, what goes with a press is named before
and after); a read of what was said that fails, then is slow; a fix that does not fix, a step that did not run said on the
toolbar's line, a say with an odd place, "Send again" whole; and with the switch off, and on a phone, today's board (the field
under an item, the toast, "The last change", and every measure byte for byte today's).

### roll-out and save (`next-10c-rollout-save`)

On a design's board (the site with a draft open: `nxSysId()` is the draft) the design has a card of its own, the first of the
panel's list (`design:<draft>`, open by `NX.bd.open`). It is not one of the requests' cards: `panel().cards` does not list it and
it has no number. The site's own card ("Colours and type": what Stardust follows, the design folder, what needs a look, "For the
developers") stays at the foot of the list.

**As found** (`CV.system === 'site'`: no draft) the card is `design:site` and says "As found: nothing to roll out or save yet",
with one grey paragraph and no control: nothing of it starts a draft. The first change starts the draft (the site's piece), and
the card is then that draft's.

**On a block's board** (a block in place, or opened by its address) there are no page types to roll out to: the card is not
drawn, its parts answer nothing there (`nxSysId()` is null), and a run under way when the board changes ends for this tab.
"Show it in this design" for a page of the navigator is not wired: a page's row there is one link that goes into the page, so
a second control needs a place in the navigator's row; `nxMigrate(path, { press, el })` is the call, and wants the person's
own press on that control.

**The card.** Its tag (the design's name); while it works, the live line (a roll-out's has "Stop"); its first words ("Rolled out
to the three page types", "Rolled out to 2 of the 4 page types") and, right under them, what could not be done; one row for each
page type (its name, its example's path, its state), then "Also this page" when the page Stardust was opened on is no type's
example, then any other page redrawn before; one grey paragraph; the coverage in one line (`nxCovLines`) with its list behind a
fold; what a press does now and what a save takes with it; "Save for the developers" and "Roll out to the page types", one of
them filled (the roll-out while a page type is to be redrawn); what came of a save; "The prompt for the whole site", which opens
the prompt where it is, on the site's card. Folded: the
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

**A person's own press** (`nxPressed(b, e, o)`, in the stubs' section: one function for any control of the new interface). A
press counts only when it started on the control and ended on it. It ended on it: the click is the browser's own (`isTrusted`,
of type `click`), still being handed around (`eventPhase` is not 0), with the control in its `composedPath()`. It started on it:
the last pointer down or key down of the browser's own before it (`NX.press.start`, kept by capture listeners on the window
with its path as it was then) had the control in its path; for a pointer, its point and the click's are inside the control's
box; for a key, it was Enter or Space on the control, which still holds the focus when the click comes. A start belongs to one
click, and a control a label names is never pressed. So none of these is a press: a click made by code, at any moment; the
click the browser gives a control when a label for it is pressed; the click that follows a key pressed elsewhere when a script
moved the focus onto the control inside the key. The card's buttons that roll out, redraw a page or save ask it of their own
click; `nxRollOut` and `nxMigrate` of `o.press` and `o.el`. It is the one test of a press of the new interface: the designs'
(`nxRdPress`), the signals' (`nxSgOwn`), the site's signals' (`nxSsOwn`) and the navigator's click on an answer (`nxOwnPress`)
call it. Their extra conditions are its options or their own lines: `o.own` (the control is in Stardust's own shadow root),
`o.event` (another event of the browser's own than a click: the pointer down that chooses a design, a tick's change, typed
words' input: held to the rest of the rule, with no start to match), `o.past` (the test is asked after the control may have
been drawn again, as the navigator's answer is: the control need not be in the document any more, and the paths the start
and the click kept are the proof); the navigator's key of an answer's number stays its own line. From them it gained: the control is in the document, the event is aimed at it or at what is in it, and a control of
Stardust's own tree takes no event aimed outside that tree.

The tools of a frame's toolbar hand no event to `bdAct`, and their toolbar is in the page's own document. When a press starts
on one, this piece keeps which tool it was and which frame was selected (`NX.sys.roll.tool`). The part on `bdAct` lets a page
be redrawn, approved or taken back, a redrawn page deleted and the design saved only for that press, that tool and that frame,
once: a tool renamed or a selection changed inside the press does nothing, and three clicks made by code inside one press are
one call. Today's hook `window.__slSystem.migrate(path)` goes through `nxMigrate` with the switch on: called by a script it
redraws nothing and the design's card is shown; with the switch off it is as it was.

**What the press test holds, and what it does not.** It holds: no code, no other piece and no stray click presses a control,
and a person's press on something else is not a press on it. It does not hold three presses that do start on the control
(Stardust's shadow root is open and the page's scripts run beside it). The focus put on the control before the person's key: a
person types in a field of the page, a script puts the focus on the control between two keys, and the next space or Enter
presses it; nothing in the press says who put the focus there (Stardust's own redraws put it back by code, and so does a
screen reader). The control moved or restyled so that it lies under the pointer before the person presses. The control, or
the selection it acts on, rewritten by a listener of the page's that runs before Stardust's. It is not a wall against a
page's script, which can ask the server itself through the add-ons' kit.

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
"Not redrawn yet" again. Nothing kept there starts anything.

**What stays open against another tab or another person.** A page being redrawn is known only to the tab that asked for it. In
another tab, in a tab opened anew, or for another person it reads "Not redrawn yet" and the press is offered: two tabs that
roll one design out at once make two calls for each page (6 calls for 3 pages), each a request of the hour. One page is kept
for a path and the last answer wins, so an answer that comes late can turn a page redrawn and approved meanwhile back into a
draft, unsaid. It closes only on the server: `design/draft/migrate` takes `base` (the version the person saw) and answers 409
with the newer one, as `design/draft/push/plan` does now; `design/draft/pages` says the paths being made, with their start,
and `design/draft/migrate` refuses a path that is being made. A save is closed: its plan takes the base.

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
sentence `pushSaid` makes today, less its last one, and the pull request's link when it is GitHub's: the versions card's
`nxDetails`), the toolbar's line (`nxSaved('developers', name)`) and the state. A note beside a control goes through
`nxNoteAt`. `nxSaveSays` has no kind for a design: the save card's words for it are the save card's own, by its kind. A record that could not be kept and a pull request that was not opened are said in the card's first
lines. Not confirmed: "The save was not confirmed: nothing was written." Failed or refused: "Not saved." and the server's words,
under the buttons. Each ends the card's work.

**The plan takes a base.** With the switch on `dsPush(id, base)` asks `design/draft/push/plan` with `base`, the version the
board shows; with the switch off it sends none (today's bytes). The server plans that version or refuses (409, the version it
holds): a plan refused saves nothing, and the card says the design moved on, with "Show version N". So a change made elsewhere
between this tab's read and the plan no longer goes with the save.

**A save that gets no answer** has a way out: "Stop waiting" on its live line; where no extension holds a save card, also by
itself after four minutes. Letting go stops the waiting, not the save, whose request cannot be taken back. So it is not
forgotten (`NX.sys.prompt.left`): the design takes requests again, the card says "The save has not answered. A save is still
on its way: it may yet land. This card says what it wrote when its answer comes.", no other save starts meanwhile ("The
earlier save has not answered yet: it may yet land."), and when its answer comes the card says what it wrote.

**On the Redesign view** (the designs piece's, `nxRdOn()`) one card speaks for a design: the designs piece's own. This card is
not drawn there. This piece answers the seam `design:way` with the words the designs piece gave its button, "See it on the
page types": the person's press on it goes to the design's own board with this card open, where the count is said and the
press that starts a roll-out is made. Nothing is redrawn by the press on the Redesign view. A save
asked for there (the frame's tool) is made the same way (the hold, the base) and says what came of it on the toolbar's line
or beside it. The prompt asked for there opens on the site's card (the designs piece's own way: no part on `design:prompt`).

**Saved, or changed since** (`nxRollSavedAs`): saved when the design's version holds what the saved one held (a version brought
back holds what the one it names held) and the approved examples are the ones the save sent (their paths, and none approved
after it). Else the card and the state say which: "changed since it was saved" (the design, or its approved examples), "saved
at a newer version".

**The prompt** (`nxSysPrompt(id)`): the prompt for the whole site is on the site's own card, under "For the developers" (the
site's piece: its read-only box, its Copy, the line that says where the design was pushed; the toolbar's tool opens it there
too). The design's card has one quiet line that opens it there, and no box of its own. The line there that says where the
design was saved is drawn from the same source as the design's card (`nxRollSavedLine`: what this tab holds of the last save,
`NX.sys.prompt.pushed`, else the record the site's card read): "Saved for the developers on … (version N, …): its pull
request." or "Not saved for the developers yet: …". One old line of the site's section calls it.

**The state after the address** (`nxRollState`, a part on `where` after the card piece's): "Draft of the system · 1 change · 3
page types redrawn · 1 to look at"; "Saved · for the developers to review" (then what there is to look at) when saved as above;
"· changed since it was saved"; "· saved at a newer version".

Lines changed in old functions (none is in a `see-frame` part):

| Where | The line |
|---|---|
| `sysMigrate`, first statement | `if (NEXT) return nxMigrate(path);` |
| `migShow`, the "gone" toast | `NEXT ? nxGone('migrated') : toast('That migrated page is not there any more.', 4000)` |
| `sysPush` | `(NEXT ? nxSysSave(sysDraft()) : dsPushFrom(CV.system, RP.d?.name))` |
| the site's card, "For the developers" (the site's section, `nxSiteCardHtml`) | `const pushed = nxRollSavedLine(p?.pushed);` in place of its own two sentences |
| `dsPush(id, base)` | the plan's call gains `...(NEXT && Number.isInteger(base) ? { base } : {})`; a refusal's answer `...(NEXT && Number.isInteger(plan.version) ? { version: plan.version } : {})`; its answer `...(NEXT ? { version: plan.version, paths: plan.examples.map((x) => x.path) } : {})` (what was written, for the card). With the switch off nothing is sent or answered that today's code does not |
| `bdAct`, the toast after Approve | `NEXT ? nxSysApproved(n, r.page) : toast(…)` |
| `bdTools`, two tooltips | `NEXT ? 'Redraw its page in this design' : 'Migrate its page to the draft system'`; `NEXT ? 'Save for the developers' : 'Push it to a design branch'` |
| `sysFrame`, a redrawn page's frame, before its document is drawn | `if (NEXT && !doc.defaultView) return;` (a frame taken off the board while its page was being read: today's code throws there) |

Parts added with `nxOn`: `sysTake` (the first time a draft is taken on a board, a run of the board before is over and the
card's reads start: the load is the site's, so no part on `sysLoad` is reached), `bdAct` (the guarded tools, above; a page
deleted is let go; every other call passes on; the site's part before it takes every tool that needs a draft as found), `list`
(the card is put first; a page type's frame or a redrawn page's opens it when selected), `card`, `drawn`, `where`, `frame:what` (a redrawn page's grey word: "a
draft", "to look at", "approved", "for version N"; it is also where the card learns that the board was drawn again). No new
seam name is called.

The menu's row "Migrate this page" is out of the mark's menu: its row and its act are taken out of the toolbar's section (as
"Improve this page" was by the signals). The section's rules stand under its comment in `NX_CSS` (the tokens of step 0 only).

The section is "next: roll-out and save". Its state is `NX.sys.roll` and `NX.sys.prompt`.

For tests, `window.__slNext.system()` gains `roll: [{ type, kind, path, state, words, why }]`, `prompt` (the prompt's text once
read) and `design: { id, name, open, first, faults, plan: { pages, calls, types, total, says }, run, review, told, stale, reads,
takes, saving, said, saved: { branch, pr, version, same, as, examples, words }, bar, buttons, live, text }` (as found: `{ id,
found: true, open, buttons, text }`);
`window.__slNext.rollHold(n)` holds a press to its first n page types (0: all), and the card says the held number before the
press; `window.__slNext.rollPatience(ms)` sets how long a page asked for, and a save, is waited for. Both are there only where
the browser says a test drives it (`navigator.webdriver`).

`test/smoke/next.d/10c-rollout-save.mjs` holds thirteen steps, on a server of its own (the eleventh port after `next.mjs`'s): what
the card says before the press, a press made by code, two at a time; a refusal for the hour and for the day, a failure with
markup in its words, Stop, folded, a reload; "Also this page", a page type's tool, today's hook, Approve, Delete; a save
refused, not confirmed, failed, written with its record not kept, and saved, with what it sent; a design that moved on, the
prompt opened on the site's card, the coverage's line, a page that comes back for a later version; a read that fails and "Try again", the light
theme; clicks made by code right after a person's press and inside a held key, 50 each, against every guarded tool; a change
that lands while a design is saved (the plan is asked with the card's version and refused, nothing is written, then the new
version is saved; then a save let go with "Stop waiting", which offers no second save until its answer comes); pages redrawn and approved elsewhere, a reload while pages are being redrawn, a roll-out
from a design that moved on; a label the page adds for a control and the focus moved onto it inside Enter, 30 presses each over
the seven guarded controls, then a tool renamed, a selection changed and the toolbar clicked by code inside a real press;
today's hook called by a script; the site as found (nothing to roll out, no press starts a draft, the first change gives the card
its draft); and with the switch off today's migration, push and coverage, what they send compared with what
the new interface sent, the menu's row, a phone. The fake model answers a migration with the page's own document
(`test/smoke/server.mjs`, `MIGRATE_DROPS`). A step counts what the page asked for only after `settle` (two frames, then a call
of its own answered).

### designs (`next-10d-designs`)

A design is a draft of the design system with a name. The designs of a site stand side by side on the Redesign view, each
drawn on the home page; one is chosen. Nothing here makes several designs from one request: a design is made one at a time.

**The Redesign view** is the site's board with another root: the site's address with `sl-root=redesign`, in place (the board's
own way of re-rooting, `BD.rootCls`). Its address reads “site › Redesign”; its state “3 designs · 1 chosen”, “· none chosen”,
“No designs yet”, “Reading the designs…”, or “Redesign · the designs could not be read” (then the toolbar's line says so, with
“Try again”). On the left the home page as found, “The site, as it is”; wired to it one frame for each design, the same page
drawn with that design's CSS (`design/draft` answers `cssText`, read once for each version), under the design's name. The home
page is `/` where a page type holds it, else the first page type's example, else the page Stardust was opened on. A design whose
CSS is not read yet is not shown as the site: its frame is covered (“Reading this design…”); one that could not be read says
so, with “Try again”. The view is entered from the site's menu (“Redesign · 3 designs, side by side on the home page”; the
navigator's row calls `nxDesignsView(true)`), left by “Back to the site” there, by the address's first stop and by B; Back and
Forward follow. The address re-roots the view and does nothing else: arriving makes, chooses and writes nothing. **An address
never chooses a design**: on the view the chosen design is this browser's own (below), so an address or a history entry of
the view that names another draft, or none while one is remembered, is written again with this browser's before the site
reads it.

**Chosen** is what the site's piece keeps already: the draft the site's board holds, remembered for the site in this browser
(`localStorage['sl:project:<org/site>']`). So the site's menu and the view are one list with one tick, and nothing new is kept
on the server. A press on a design's frame (the person's own: a trusted `pointerdown` on its picture or on the row above
it) selects it and chooses it, through the site's own swap (`nxChoose(id)` is `nxSiteSwap(id)`, one read at a time, the
last press wins). It does so whether Point is on or off. The press is read as it comes down, before the board has it
(`nxRdDown`, a listener in the capture phase): the board draws the row of a frame it selects again, so a press on the name
of a frame that was not selected was aimed at a part that was gone by the time it was tested, and chose nothing. With Point
on the board selects a frame by its row only, so a press on a design's picture selected and chose nothing: there the frame
is selected by the view. A control inside a picture, which the board passes over, chooses nothing. A click made by code
chooses nothing. “As found” in the menu chooses none. A request sent on the view goes to the chosen design and is its card
(“a system request is a card”); with a design selected the card is about the design (`on: { design: true }`). A request sent
while a design is being chosen waits for it; one sent with a design selected that the board does not hold is not sent.

**A design's card** (the panel, on the view; `named:<draft>`, first in the list, in the board's order): its tag with its name,
“Rename” (the name is typed in place, 40 characters, `design/draft/rename`); “Chosen. A request about the design system goes
to this design, from any page of the site, in this browser.”; where it came from, its version, who, when; “Drawn on the home
page: no page of the site is changed.”; the quiet “Make another from this” (`design/draft/new { from }`, named “name 2”: the
next number no design has) and one filled action. That action is the next piece's (“Roll out to the page types”, by the seam
`design:way`); until it is there it reads “See it on the page types” and opens the design's own board.

**A design's tools** on its frame: Ask, Open (“Open its board”: the site's board drawn with it, in place), Save for the
developers (`nxSysSave(id)`: the next piece's, today's push until then, whose words are still today's), The prompt for the whole
site (the seam `design:prompt`; until a part answers, the design's own board is opened with the root's card at the prompt),
Delete. The site as it is: Ask, Open (its page). The Ask's choices open no list there.

**What writes or chooses a design** (a new name, a copy, a removal, the save; a choice, Open, the prompt) runs only on the
person's own press on its control (`nxRdPress(e, control)`): the browser's own event, while it is dispatched, aimed at the
control itself (the control or what is in it; a control of Stardust's own tree takes no event aimed outside that tree), for
a pointer inside the control's box, for a key on the focused control, **and never when the control has a label**
(`control.labels`): a label the page adds for a button, in the page or inside Stardust's tree, forwards a person's click to
it, and that is no press. In a card it is the click itself; on the frame's toolbar and in the site's menu, whose code is
handed no event, it is the click the browser is handing around (`nxRdPressed`: the event kept by a capture listener, no flag,
no timer). What is left: a label laid exactly over the control and taken away by an earlier listener of the same click. Each reads `design/drafts` first (`nxDesignGate`): a design whose name
or version is no longer what the screen shows is not written, the list is drawn as it is, and the card (the note beside the
toolbar, the menu's line) says “It changed since: it is at version 3. Look, then press again.”; a read that fails says “The
designs could not be read: … Nothing was done.”. One act at a time: a second press while one goes makes nothing. Delete is
asked twice: the first press says “Press Delete again to remove “name” for everyone, with its versions.”; the second counts
half a second after it at the earliest (a double press is one press) and within six seconds, and only while the same frame
is selected. The menu's Remove asks the same way (“Remove it”, four seconds).

**The site's menu** is drawn by this piece (the seam `site:menu`) from the same list: “As found”, the designs newest first
with the tick on the chosen one, behind “more” the same “Make another from this” and “Remove”, and the row to the view.

**A name is plain words, and never CSS.** Where a name is made (Rename, a copy's “name 2”) it keeps no `* / { } @ ; < > \`
and no control or direction character, as the server keeps one (`draft.mjs` `designName`; 40 characters): the field leaves
them out as they are typed, shows the name that will be kept and says so (“A name is plain words: … are left out. The name is
the design's, for everyone on the site.”). The server's CSS for a draft names no design; the first line of a draft's CSS,
where older servers wrote the name, is given to no frame with the switch on (`nxDesignCss`, `nxRdBare`), on the view, on a
design's board and on a migrated page. Every name is drawn as text (`esc(`), cut at 40 characters where a stored one is
longer.

Lines added to old functions (none is in a `see-frame` part; each is behind `NEXT`):

| Function | The line |
|---|---|
| `sysModel`, first statement | `if (NEXT) { const r = nxSeam('sysModel'); if (r !== undefined) return r; }` (before the site's own line) |
| `sysPlace`, first statement | `if (NEXT) { const r = nxSeam('sysPlace', P, root); if (r !== undefined) return r; }` |
| `sysCssIn`, its arguments and the one line that writes the CSS | `sysCssIn(doc, still = false, css = NEXT ? nxDesignCss(doc) : RP.css)`; `st.textContent = css.replace(…)` |
| `covMeasure`, first statement | `if (NEXT && (n.kind === 'design' \|\| n.kind === 'asis')) return;` (a frame of the view is no page type's and no block's: it is not measured into the chosen draft's coverage) |
| `bdTools`, Open's tooltip | `NEXT && n.kind === 'design' ? 'Open its board' : …` |

In the site's section (“the site as found”), two seams, each lines of their own: `nxSiteMenuDraw` (`if (nxSeam('site:menu', m)
!== undefined) return;`) and `nxSiteMenuAct` (`if (nxSeam('site:menu:act', what, id) !== undefined) return;`).

Parts added with `nxOn`: `sysModel`, `sysPlace`, `sysTake`, `frame:card`, `frame:act`, `frame:what`, `list`, `card`,
`site:menu`, `site:menu:act`, `where`, `drawn`. Put first with `unshift` (each answers `undefined` off the view): `bdAct` (the
site's part takes a tool that needs a draft while none is chosen), `sysAsk`, `pop`; on `slKeys` right after the first-time
card's part, which stands first there. `BD_TOOLS.design` and
`BD_TOOLS.asis` are set from the section. New seam names: `design:way` (design) and `design:prompt` (id), for the next piece.
Listeners at the top level, each inside `if (NEXT)`: `click` on the window (capture: the event kept for `nxRdPressed`),
`pointerdown` on the document twice (capture: `nxRdDown`, the press on a design's frame as it comes down; then the one that
chooses) and `click` on the document.

Section “next: designs”: `nxDesignsList`, `nxDesignsHome`, `nxDesignsModel`, `nxDesignCss`, `nxDesignsRead`, `nxDesignsView`,
`nxChoose`, `nxDesignOpen`, `nxDesignGate`, `nxDesignAnother`, `nxDesignRename`, `nxDesignRemove`, `nxDesignDelete`,
`nxDesignSave`, `nxDesignPrompt`, `nxDesignCard`, `nxDesignsMenu`, `nxDesignsMenuAct`; its rules under the same comment in
`NX_CSS` and `NX_PAGE_CSS`. For tests: `window.__slNext.designs()`, `window.__slNext.choose(id)`, and `system().designs`.

With the switch off, and on a phone, nothing changes: the address with `sl-root=redesign` is today's board of the draft, every
frame gets the draft's CSS and is measured as today.

Tests: `test/smoke/next.d/10d-designs.mjs`, 12 steps (the view by its address; choosing; a press on a design's picture and
on its name with Point on and off, and a click made by code; an address never chooses; a design's card; a design that moved
on; a name never becomes CSS; a label is no press; Open, B, Back and Forward; a request at a design; nothing offers several
designs; the switch off and a phone).

### several designs from one request (`next-10e-directions`)

The last piece of step 10, in a pull request of its own that can be left out: without it nothing offers or makes several
designs, and “designs” above stands whole. It holds the server's half (`open: true` in `design/draft/ask`, the answer's
`directions`, the paragraph `ASK_DIRECTIONS`) and the overlay's.

**What sends `open: true`.** Only a request made on the site with nothing selected (no item of the foundations, no design, no
frame but the site's own) that asks for several designs in its own words (`NX_DIR_ASKS`): the request begins with a count (two, three, four, 2, 3, 4,
“several”, “a few”) and, within two words, “designs” or “directions” (“Three designs for the whole site: warmer, more
editorial”), or it says such a count of designs or directions “for” or “of” the site, the design system or the brand (“give
me four directions for the site”). “Use different button designs on mobile”, “the arrows point in two directions” and “make
it 3 designs” send none. The words only allow the model to answer directions: the model still decides. It rides on the
request's first call alone (the seam `sys:body`); the measure's rounds and every other request never carry it. On the
Redesign view the Ask's choices on the site as it is offer “Several designs from one request”, which puts “Three designs for
the whole site: ” in the ask, unsent: the words are what asks.

**The answer is a card, and nothing is made** (the seam `sys:answer`; `nxDirections`). The server writes nothing for
directions. The card (`dirs:<n>`, about the site, kept for the tab in `sessionStorage['sl:nx-dirs:<site>']`) says “Three
directions for the whole site”, Stardust's sentence, each direction's name and line, and what a press makes and uses:
“Nothing is made yet. “Make the three designs” makes a design of its own for each, two at a time, drawn on the home page: up
to 9 of your requests to Stardust this hour (one for each design, and up to two more each to look at what it drew), and 3 to
12 calls to the model.” Then “Not now” and the filled “Make the three designs”. Every call of `design/draft/ask` counts as one
of the person's requests of the hour, the measure's rounds too: a design is up to three.

**Made only on the person's own press** on that button, and Stop the same. The piece has no press test of its own: it asks
`nxRdPress`, as a design's own acts do, which is the one press test of the new interface (`nxPressed`, “What the press test
holds, and what it does not” above): the browser's own click that started on the button and ended on it, inside its box,
never a label's. A press counts half a second after the one before it. An address,
a reload, a move, a late answer, a click made by code or a pointer down, pointer up and click a script makes start nothing. The press reads `design/drafts` first: the design the
request was sent to must be there, at the version it had when Stardust answered; else nothing starts and the card says why
(“… changed since Stardust answered: it is at version 4. The designs would be made from it as it is now. Look, then press
again.”). Then the Redesign view comes up (in place) and each direction is made with the calls that exist, two at a time:
`design/draft/new { name, from }` (no model; a name another design has becomes “name 2”, and the row says “Its design is named “name 2”.”), then
`design/draft/ask { id, text: brief, on: { design: true } }`, never with `open`, then the measure as a request's (what the
design's own frame drew before and after, sent back twice at most with the request's version). When the request started its
own draft (the site as found), the first direction is made in that draft, last and alone, after the copies were made of it as
it was, and the draft takes the direction's name. While it runs `NX.sys.busy` holds other requests off.

**Stop, a refusal, what was not made.** “Stop” starts no other design; the ones under way end (“Stopping: “Warm paper” and
“Quiet ink” are still being made…”). An answer with the code `rate` or `day-cap` stops the rest the same way. A direction
whose brief did not go (refused, failed, or answered with no change) is not left as a design: its copy is removed again. The
card's first lines then say it, with the names: “Stopped: That is 60 requests to the model in an hour… 2 of 3 designs were
made. Not made: “Bright signal”.”; the row keeps the reason. “Make the one not made” makes what is left, on another press,
with its cost said first. After a reload nothing is started again: the card says “The page was loaded again while the designs
were being made: nothing was started again.”, and a direction that was being made says “It was being made when the page was
loaded again. See whether it is among the designs.” and is not made again by a press. The same holds for a call that got no
answer, or none in five minutes (“No answer came back for it.”): the server may still be making it, so nothing is removed and
nothing is made twice. A page that comes back from the browser's cache finds its run ended: nothing more is started. A copy
that is removed while the board holds it (a press on its frame chose it) leaves none chosen.

**Every word of a direction is drawn as text**, and checked here as on the server: two to four, named apart, a name of 40
characters, a line of 80, a brief of 600. A direction's name is a design's name: plain words, with nothing that could be CSS
(the server's `designName` in `directionsOf`, the same in the card: the card shows the name the design will have). **What a
press will send is on the card, whole**: under each direction not made yet, its brief.

**What is kept for the tab is the page's to write** (`sessionStorage`), so a card read back after a reload offers nothing
until it was checked against the designs the server holds (`nxDirCheck`; “Checking what was kept of this against the
designs…”; a check that fails says so, with “Try again”). The design the request was sent to must be there. The first
direction is made in that design itself only while it is still as it was started (version 1): else every direction is a
copy, at the reload and at every press. A direction kept as made must be a design that is there and a copy of that one. A
kept value that does not match is not used: “This cannot be continued. …”, and the card offers nothing.

No line of an old function is touched. Parts: `sys:body`, `sys:answer`, `list`, `card` (with `nxOn`); `sysAsk` and `bdAct`
put first (`unshift`; the first only notes that a request came in with no draft on the board, the second takes the Ask's
choices of the site as it is on the Redesign view). Section “next: several designs from one request”, after “next: designs”:
`nxDirections`, `nxDirAsks`, `nxDirRows`, `nxDirGo`, `nxDirRun`, `nxDirMake`, `nxDirSnap`, `nxDirFrame`, `nxDirCard`,
`nxDirCards`; its rules under the same comment in `NX_CSS`. For tests: `window.__slNext.directions()`, a reader (it takes
nothing and writes nothing).

With the switch off, and on a phone, nothing changes: the same words are today's request, with no `open`.

Tests: `test/smoke/next.d/10e-directions.mjs`, nine steps (what sends `open`, and the card; nothing without a press; the run;
what is kept for the tab; a label for the button; Stop, a refusal, what was not made; as found, and a model's words as text;
a reload; the switch off and a phone). Every press in it is the mouse's on the control, and no hook is asked to act:
`window.__slNext.directions()` reads and takes nothing. The fake
model answers directions and each brief (`test/smoke/server.mjs`). Server: `packages/server/test/draft.test.mjs`.

### saving (`next-11a-saving`)

Step 11, its first part. Versions is a card above the toolbar. A thing that needs setting up stands on the toolbar's line until it is
set up. A thing that cannot be done is said beside the control that was pressed, and stays there until that control is used again.
“Saved” alone is Stardust's own save: saving a version writes nothing to a site and asks nothing. With the switch off, and on a
phone, every menu, word and toast is today's.

**The section** `next: saving` holds:

- The state: `NX.vers` (`saved`: the version a save just made, for the head; `typing`: the name's field while it is open; `notes`:
  the sentences at the card's places), `NX.setup` (`held`: the set-up states that hold, by key; `shown`: the one on the line),
  `NX.notes` (the notes that stay, by place), `NX.refs` (what was read of a reference, by its id), `NX.toasts` (every toast raised,
  for tests).
- `nxVersCard()`: the card (the plan calls it `nxVersCard`; just ask has a move of that name, which opens Versions through
  `versionsMenu()` and so opens this card). It is drawn through `openMenu` with today's mark `.vm` and the class `nx-vers`, so `menuOpen`, `redraw`
  and the read of the versions among the site's drafts work as they did; `dock` is asked for 460 px. The head: “Not saved yet · n
  parts changed” with Save (over the version open, when there is one) and Save as new; right after a save “✓ Saved as a version,
  named from what changed”; with nothing to save, none. The rows: the Unsaved entry, the versions newest first, Original, then the
  versions among the site's drafts. The open row is outlined and has Rename and Copy link. Rows keep the class `vr` and `data-v`,
  `data-vs`, `data-vf`; `hookFirst('versionSub')`, `hookHtml('versionRow')` and `hooks('versionsMenu', card)` are called where
  today's menu calls them. It is not drawn again while a name is typed; a press on Save or on a row ends the typing. At a draft
  shown at full size it does not open: the draft's own part on `versionsMenu` answers first and says why on the toolbar's line,
  once; the card's own lock (`nxDraftOn`) says nothing. It answers `null`: it took the call.
- `nxVersPart`: the part on `versionsMenu`. It asks the parts added after it first, then draws the card: the card stands where
  today's menu stood, so a part of another piece (or of a test) is still asked before it.
- `nxVersParts(over)`: how many parts differ from the version a Save would write over. `nxVersRename(v, row)`: today's `rename`,
  with the card held still while the field is open. `nxVersLink(v, button)`: Copy link (the page's address with `#sl-version=` and
  the version's id; the toast “The link is copied.”, or the address beside the word, selected, when the browser refuses).
- `nxVersSaved(view, over)`: after a save, the head says it: “Saved as a version, named from what changed” for a new version,
  “Saved “name”” for Save over a version (it keeps its name); with the card closed the toolbar's line does, once.
- `nxVersNote(place, words, o)`: a sentence at a place of the card: `save` (under the head, beside Save), `name` (under the open
  version's name), `row` (on the row of `o.version`), `head` (`o.grey`: one grey line with no icon). It is part of the card, so it is
  there each time the card is drawn, until that control is used again. A row's and the head's open the card. A save or a name
  that fails after the card was closed is a note beside the Versions place (`bar:versions`), which stays until Versions is
  pressed; the card then has it at its place. A failure beside Save goes when nothing is left to save.
- `nxSaveSays(kind, o)`: what is in a save, as the list `says` of a plan (`docs/WRITES.md`): `'version'` (`o.view`, or what is on
  the page now: a line for each part, its name and its card's value lines), `'drafts'` (`o.variants`: title and description),
  `'page'` (`o.path`, `o.title`), `'block'` (`o.looks`, `o.revisions`, `o.direction`, `o.spun`). Clipped by `nxSaysClip`: six lines,
  a name of 60 characters, 140 of words, with the extension's two classes of characters taken out (`writes.js` `SAY_CTL`,
  `SAY_OUT`; a unit test holds the two files together); more than six parts end “and n more”; two comments at one part are one
  line.
- `nxSaved(dest, name)`: a save that reached others, on the toolbar's line for four seconds: `'site'` (“✓ Saved to the site: …”),
  `'developers'` (“✓ Saved for the developers: …”), `'page'` (“✓ Kept as the page: …”).
- `nxDetails(lines)`: markup for a card's result: the quiet word “Details” and, folded under it, the lines (a string is drawn as
  text; `{ html }` is the caller's own markup). A press unfolds it in place (`nxDetailsPress`, one listener on the shadow root).
- `nxSetup(key, o)`, `nxSetupOff(key)`: the standing states. `o` is `{ html, tip, button, run }`: the short words for the line, the
  whole sentence for its tooltip, the button's word and what it does. One state is shown at a time through `nxBarStand`, in the
  order `server`, `signin`, `who`, `access`, `github`, `usage`; `nxBarStandOff` when none holds. Never a timer. A state that
  changed (its words, its button, its tooltip) is put on the line anew. So is one set again as it stood, because what it speaks
  of happened again: the toolbar draws it again where its line can be read and says it again in a toast with its button where it
  cannot (`o.again: false` for a caller that sets its state at every draw). Where the line cannot be read (folded away under
  740 px, the toolbar tucked to its mark) the state is also a note at the mark with the same words and the same button
  (`nxSetupReach`, the place `bar:setup`), until the state ends or the line can be read again. Among the pieces: the toolbar
  shows the first state set, and the site as found sets two of its own (`site`, `site-cannot`) straight through `nxBarStand`. A
  set-up state that blocks (`server`, `signin`, `who`, `access`, `github`) is put before them (`nxSetupFirst`): it answers what
  the person just did or cannot do, with the button that puts it right; the site's state is kept and shows again when it ends.
  `usage` blocks nothing and waits behind them. Each state's maker:
  `nxSetupServer` (“Try again” starts again), `nxSetupSignin(words, why)`, `nxSetupWho` (“Try again” checks again),
  `nxSetupAccess(text)` (no button), `nxSetupGithub(why, note)` (`no-source`, `token`, `repo`, `note`, `options`).

  | Key | The line | The button | Set by | Ends when |
  |---|---|---|---|---|
  | `server` | ⚠ Stardust cannot reach its server | Try again | `boot`, when `identify` fails | the button is pressed (a start that fails sets it again) |
  | `signin` | ⚠ To save, sign in again | the sign-in's own label | `signInAgain` (a write answered `no_token`); the versions card, signed out on a viewer with something to save | the bridge says someone is signed in; `extWrites` gets a grant or a no in the card (an answer that got past the token); on a viewer, the card is drawn signed in |
  | `who` | ⚠ Could not check who is signed in | Try again | `forwardedProblem`, `forwardedProblemShow` | the check answers (`authUi`) |
  | `access` | ⚠ Stardust was not given this site | none | the extension's notice | the tab is left or loaded again |
  | `github` | ⚠ Not following this site's design system: no GitHub token · ⚠ GitHub no longer accepts the token · ⚠ The GitHub token cannot read this site · Right-click the Stardust icon, Options, then GitHub | Give a token · Use another token · none | `dsSay`, `tokenFix` | `dsSay` hears the state `read` |
  | `usage` | given by its caller | none | not set by this piece: the signals' lens sets it while it is lit | the lens is put out |

- `nxNoteAt(at, words, o)`: the note's places and how long it stays, as a layer over `nxNote` (the boards' conversation). `at` is
  an element; a name (`versions:save`, `versions:name`, `versions:row`, `versions:head`: a place of the versions card, which is a
  line of the card; `bar:mark`, `bar:versions`: a control of the toolbar; `ref:<id>`: a reference's tile); a frame's id on a board;
  or `{ x, y, w, h }`, a place on the page. One note for one place: a new one takes its place. A note beside a control stays until
  that control is pressed again, until `o.until()` is true, until the control is gone, or until `nxNoteAt(at, '')`; it follows its
  control when the page moves. `o.select`: the words are selected, to copy, and the note goes at the next press outside it.
  `o.button` and `o.run`: one small button in it; `o.keep`: a press on its control does not take it away; `o.tip`: its tooltip. A place
  on the page has `nxNote`'s own rule (a few seconds, or the next press). A row of the versions card given as an element is that
  row's place. `nxNotePress`, `nxNoteSync`, `nxNoteCtl`, `nxNoteDrop` are its parts.
  **To fold into `nxNote` when the two are joined:** the names and the frame's id (`nxNoteCtl`); one note for each place
  (`NX.notes`, where `nxNote` has one note in all); a note that stays (`nxNoteAt` takes the element `nxNote` drew out of
  `NX.noteAt` and stops its timer: `nxNote` needs `o.stay` and `o.until` of its own); `o.select`; the event `said` with
  `where: 'note'` (`nxNote` tracks `note`).
- `nxRefSaid(id, words)`, `nxRefDraw()`: what the extension read of a reference after it was kept, as one line on its tile in the
  gallery, for the session; where its tile is not drawn (the gallery closed) the toolbar's line says it once.

**The seams.** Each is one line that names `NEXT`; with the switch off the line is today's.

| Where | The line |
|---|---|
| `versionsMenu` | no new line: the part `nxVersPart` on the seam that is there |
| `saveVersion`, the failure | `return NEXT ? nxNoteAt('versions:save', r.error) : toast(r.error, 4000);` |
| `saveVersion`, the confirmation | `NEXT ? nxVersSaved(r.view, over) : toast(said, 3500);` |
| `rename` | `NEXT ? nxNoteAt('versions:name', x.error) : toast(x.error, 4000);` |
| `applyView` | no new line: a part on the event `applyView:opened` (the head no longer says “Saved”) |
| `signInAgain`, after its own guard | `if (NEXT) return nxSetupSignin(words);` |
| `extWrites` | `if (c.code === 'no_token') signInAgain(c.error); else if (NEXT && (!c.error \|\| c.code === 'not_confirmed')) nxSetupOff('signin');` |
| `tokenFix` | `NEXT ? nxSetupGithub('options') : toast(…)` |
| `dsSay`, first statement | `if (NEXT && ev.state === 'read' && !ev.note) nxSetupOff('github');` |
| `dsSay`, four toasts | `NEXT ? nxSetupGithub(…) : toast(…)`: the server's note, `no-source`, `token`, `repo` |
| the bridge's notice | `NEXT ? nxSetupAccess(…) : toast(…)` |
| `forwardedProblem`, `forwardedProblemShow` | `NEXT ? nxSetupWho() : toast(forwardedProblemText, 6000);`, twice |
| `authUi`, once the forwarded check answered | `if (NEXT && !r.error) nxSetupOff('who');` |
| `boot`, `identify` not reached | `if (NEXT) nxSetupServer(); if (!NEXT \|\| API_LOCAL) startCard(…)`: the card stays for a local server, where it says how to start it |
| `boot`, the hint of a reference's pane | `NEXT ? nxBarSay('Drag anything from here…', 5000) : toast(…)`: the toolbar's passing line, a toast where the line is folded away (a split pane usually is) |
| `saveRef`, `keep` | `NEXT ? nxNoteAt(el \| rect, 'Could not keep this part: …') : toast('Could not save: …')`, twice |
| the bridge's `followed` | `const read = …; NEXT ? nxRefSaid(d.id, read) : toast(read, 6000);` |
| `galleryDraw`, the search | `NEXT ? nxNoteAt(inp, r.error, { until: … }) : toast(r.error, 4000);` (it goes with the next search) |
| `flushRemove` | `NEXT ? nxNoteAt('ref:<id>', …) : toast(…)` |
| `openModel` | `NEXT ? nxNoteAt('ref:<id>', …) : toast(…)`; the split view's answer: `NEXT ? (x?.error ? nxNoteAt(…) : nxBarSay(…)) : toast(…)` |
| the split view's tool (two toasts), `wallOpen` | `NEXT ? nxNoteAt('bar:mark', …) : toast(…)`, three times |
| `showRedesign` | `NEXT ? nxNoteAt('versions:row', …, { version: view.id }) : toast(…)` |
| `openLinkedVersion`, the first of its two toasts | `NEXT ? nxNoteAt('versions:head', …) : toast(…)` |

**Shared code changed in place.** The add-ons' kit: `note: (at, words, o)` goes through `nxNoteAt` (with the switch off, today's
toast), and it gains `saveSays: (kind, o)` (`nxSaveSays`; an empty list with the switch off). In the extension: `writes.js`, what
`confirmWrites` shows gains `says` (`saysOf`, beside `list`) only when the plan carries lines and only in a build that has the
switch (`ops.js` asks the build's own `config.json`: the published build drops it); `background.js`, the plugins' `setup` is handed
`ui`. No refusal's code or sentence changed.

**The rules** are under `next: saving` in `NX_CSS`: `.menu:has(.nx-vers)` and its rows, `.nx-vers-acts`, `.nx-vers-act`,
`.nx-vers-note`; `.start:has(.slcf)` on the ground (the toolbar's dock makes it 460 px wide and centres it) and its frame as wide
as the card lets it; `.nx-note-at.nx-note-sel`, `.nx-note-act` and `.nx-note-btn`; `.nx-ref-said`; `.nx-details`. Every colour is a
property of the ground, so the light values follow.

**For tests** (`window.__slNext`): `versions()` (`{ open, head, acts, box, rows: [{ id, name, sub, on, acts, note }] }`), `setup()`
(`{ key, words, button, tip, held } | null`), `notes()` (`[{ at, words, box, by }]`: the notes now shown, each with its control's
box), `toasts()` (every toast raised since the page loaded), `saving` (the section's functions, as its seams call them).

**The smoke** (`test/smoke/next.d/11a-saving.mjs`): the card's size, place and ground; the head before and after a save, with no
toast, no card and no call that writes to a site; Rename and a refused name; a save that fails; an add-on's act on a row and its
note; what is in a save; Copy link; a linked version that is gone; the standing states' order and their ending; the note's places and
how long it stays; the card that frames a save card; “Details”; the light values; the toasts that stay; and, with the switch off,
today's menu, today's toasts and the same call to `views/save`.

**Waiting for other pieces.** The signals: `usage`. The note (`nxNote`): the fold above. A board's saves are built (below).

### a board's saves (`next-11b-board-saves`)

Step 11, its second part. A save from a board says where it goes in one of three verbs: “Save to the site” (a variant, a new page:
the site's preview), “Keep as the page” (a changed page), “Save for the developers” (a look, a block's changes, a direction, a block
spun off, a set's new looks and blocks, a design). A path, a branch or a pull request stands only behind “Details”. What a save
writes, where and as whom is today's. With the switch off, and on a phone, every word, toast and call is today's.

**The section** `next: a board's saves` holds:

- The state `NX.bs`: `frame` (the frame whose save was pressed last), `win` (the frame whose save opened the window before a
  block is saved), `press` (the card's button a press started on, with what it named then), `told` (what a save said of a frame
  of a block's board, by the frame's id), `refused` (how many presses on a save were not the person's own), `notes` (the places
  of this piece's notes).
- The words: `NX_BS_VERB`; `nxBsDest(n)` (where a frame's save goes: `site`, `page`, `developers`); `nxBsVerb(n)` (the card's one
  filled button: `nxActOf` of the boards' conversation reads it); `nxBsTip(k, n)` (the tooltips of the tools `da` and `code`);
  `nxBsState(state, words)` (“Saved to the site”, “Kept as the page”: `nxLabelDraw` reads them, `BD_STATE` keeps today's);
  `nxBsDrafts(changed)` (the line that closes a run that made drafts).
- What a save says: `nxBsSays(kind, o, also)` (`{ says }` for a plan and for the call a deployment's server holds, from
  `nxSaveSays`, which gains the kinds `code` and `design`; `also`: the looks and blocks the same save gives to the developers,
  said as one line more, “For the developers · 1 new look and 2 new blocks”, of counts only, from the plan's own lists);
  `nxBsNot(dest, why, at)` (a failure: “Not saved to the site. …”, “Not kept as the page. …”, “Not saved for the developers.
  …”); `nxBsDone(kind, o)` (a result: its sentence, `nxDetails` with the branch, the pull request and the address, `nxSaved`
  once on the toolbar's line; variants of which none reached the preview are a failure, “Not saved to the site. It did not
  reach the site's preview.”, never “0 of 1”); `nxBsFail(why, made)` and `nxBsTold(kind, html, id)` (a direction's and a
  spun-off block's save have no window and no run's card: what came of them is kept by the frame); `nxBsSync()` (after every
  draw, what a save said of the selected frame of a block's board stands in its comment's card, over the way forward).
- Which frame a save is of: `nxBsAt(at)`. It is carried with the save, never read when the answer comes: a variant, a set, a
  node, the name of a block made here, or `{ win }` (the frame whose save opened the window, which the window's save takes
  with it when its button is pressed). A result or a failure on a block's board is kept by that frame, whatever was pressed
  since. `nxBsShown(id)`: whether that frame's card is the open one in the open conversation.
- Where a refusal goes: `nxBsNote(words, o)` (a note over the toolbar of the frame, clear of its tools; `o.at`: the frame;
  `o.select`: an address to copy); `nxBsSignin()` (the standing state `signin`); `nxBsVersions()` (the versions card opens with
  one grey line at its head). The note goes when the toolbar is used again, when another frame is selected or the frame is let
  go (`nxFrameSel` of the boards' conversation calls `nxNoteSync()`), and at Escape (`nxBsNotesOff`).
- The press: `nxBsPress(b, e, carry)` (the one press test, `nxPressed`, counted when refused); `nxBsNpSave(t, b, e)` (a new page
  saved from its thread's card, where that card is drawn).
- `nxBsMenuPlace()`: a frame's menu beside the open conversation. Where today's place would put it under the panel, it opens
  whole to the left of it, so that its rows can be pressed (a part on `bdMenu` asks it once the menu is drawn; nothing of
  today's placing is changed, and with the conversation closed the menu is where it was).

**A save is the person's own press.** A part on `bdAct` takes the tools `da` and `code` on a page's and a block's board (a
design's board is the roll-out's): the call passes only for a press that started and ended on the tool of the frame's toolbar,
for the tool it was and the frame that was selected when the press started (the start the roll-out keeps in
`NX.sys.roll.tool`), or on the button of the frame's card, for the tool and the frame it named when the press started
(`NX.bs.press`, kept by two capture listeners as the roll-out keeps a tool's) and still names at the click. A button renamed
inside the press saves nothing. One press is one save. The More
menu's row and the button of the window before a block is saved ask the same test in their own lines. A click made by code, a
label, and a key held elsewhere save nothing. Today's hooks for tests (`__slPvSave`, `__slPvSaveCode`, `__slPvSaveVersion`,
`__slNpSave`, `__slCvSaveCode`, `__slSaveDirection`) are as they were, with the switch off and on; each still goes through the
save card of the extension or the hold of a deployment's server, and they are the owner's to decide with the other hooks.

**Where a save is said.** On a page's board a save's lines go to the card of the frame saved (the boards' conversation's
`nxSayFor`): the live line while it works, then the result or the failure. On a block's board a look's or the block's own save
keeps its window, whose list says the result; the window closes by itself, so the result is also kept by the frame and drawn in
its card. The toolbar's line says a result once (“✓ Saved to the site: …”, “✓ Kept as the page: …”, “✓ Saved for the
developers: …”). **A save that fails is said in sight**: when the frame's card is not the open one in the open conversation
(the conversation closed, another card open), the failure is also a note at the frame. No save of this piece raises a toast.
One fall-back is left, the boards' conversation's: a set that has no thread has no card, and its save's words are a toast;
the words then hold nothing of “Details” (`nxMarkupWords` takes the fold's markup out whole, for a toast, a folded line and
what `run().told.words` answers).

**The seams** (each a ternary or a spread that names `NEXT`; nothing in a `see-frame` part):

| Old function | What the seam changes |
|---|---|
| `pvSave` | “Saving … to the site…”; `says` in the plan and in `pages/write`, of the drafts whose documents are written; three failures (`nxBsNot('site', …, drafts[0])`); the result (`nxBsDone('drafts', …)`) |
| `pvSaveVersion` | “Keeping “…” as the page…”; `says` in the plan and in `pages/write`, with the line for its new looks and blocks; four failures (`nxBsNot('page', …, v)`); the result (`nxBsDone('version', …)`, which says “Its new looks and blocks are saved for the developers.” when it wrote any) |
| `pvSaveCode` | the toast for a set with no code (`nxBsNote`); “Saving for the developers…” |
| `pvCode` | `says` in the plan and in `pages/code`; the failures (`nxBsNot('developers' \| 'again' \| 'held', …)`); the result (`nxBsDone('code', …)`) |
| `pvRun` | the line that closes a run (`nxBsDrafts`); “nothing saved yet” |
| `npRun`, `npHtml` | “nothing saved yet”; the button's word in the thread's card |
| `npSave` | `says` in the plan and in `pages/write`, with the line for its new blocks |
| `npSaveNode` | “Saving to the site…”; the failure; the result (`nxBsDone('newpage', …)`) |
| `dsPush` | `says` in the plan handed to the extension (the calls to the server are as they were) |
| `cvSaveDirection`, `cvSaveMade` | `says` in the plan; five toasts each: no extension (`nxBsNote`), two failures (`nxBsFail`), not signed in (`nxBsSignin`), the result (`nxBsDone('direction' \| 'spun', …)`) |
| `cvSaveCode` | the toast for a block with nothing to save (`nxBsNote`); the window's label, title and button; the press on its button (`nxBsPress`) |
| `cvWriteCode` | `says` in the plan and in `blocks/code`; two failures (`nxBsNot('developers', …, true)`); the result (`nxBsDone('block', …)`) |
| `bdWhyNot` | five reasons: “It is saved to the site”, “It is kept as the page”, “It is on the site: it stays there” |
| `bdTools` | the tooltips of `da` and `code` (`nxBsTip`) |
| `bdAct` | a look of a block made here: `nxBsVersions()` in place of the toast; a copy the browser refuses: `nxBsNote(address, { select: true })` |
| `pgAct` | the More menu's row “Save its new looks and blocks for the developers”, pressed (`nxBsPress`); a copy the browser refuses |
| `bdWire` (the board's `pointerdown` listener) | `if (e.button !== 0 \|\| forwardedOut \|\| (NEXT && e.isTrusted !== true)) return;`: with the switch on a pointer down that is not the browser's own selects no frame, starts no drag and pans nothing |

Parts added with `nxOn`: `bdAct` (the press), `bdMenu` (`nxBsMenuPlace`), `drawn` (`nxBsSync`). Listeners, with the switch on
only: `pointerdown` and `keydown` on the window (the card's button a press started on), `keydown` (Escape). Changed in the new
interface's own code, in place: `nxActOf` and `nxLabelDraw` (the words), `nxRunLines` and `NX_FAULT` (the sentences from a
thread, and the failures' first words), the line a run's card draws for what a save told (a block, not a paragraph, so that
“Details” holds its lines), `nxMarkupWords` (above), `nxFrameSel` (one call of `nxNoteSync()`), the card's button of a new page
(`nxBsNpSave`), `nxSaveSays` (below).

**A pointer down a script makes is no press on the board.** Today's listener took any `pointerdown` on a frame: it selected
the frame and started a drag of it. A script's pointer down on a frame's name left that drag on (the name is drawn again when
its frame is selected, so the script's pointer up never reached the board): at the person's next move the frame came under
their mouse and took their press, and on the Redesign view the wrong design was chosen. With the switch on the listener
passes only the browser's own events; with it off it is today's. Held by `10d-designs`, “a pointer down a script makes on a
design's frame …”.

**The toasts of the step's second part** (the audit's numbers): 5 and 124 are notes at the frame; 114 and 119 a note (“Saving for
the developers needs the Stardust extension.”); 116 and 121 the standing state `signin`; 115, 117, 120, 122 the failure in the
frame's card, and a note at the frame when that card is not in sight; 118 and 123 the result in the frame's card with “Details”,
and the toolbar's line; 131 the versions card with one grey line; 134 and 140 a note with the address, selected. That is 15 of
15. The two toasts of a new page saved from its thread's card are said in that card. `11a-saving`'s count of toasts left
without a seam is 65.

**The Figma add-on** (`packages/figma/addon/figma-ui.js`): a part that is gone is `kit.note` beside its button; “Closed in
Figma: …” and “In Figma: n of N layers linked …” are said in the card of the comment whose session holds that capture, else on
the toolbar's line (`kit.line`). With the switch off: today's toasts.

**Two small faults mended here.** What is in a version (`nxSaveSays('version', …)`) is one line for each part the save writes:
it joined two parts of one name into one line and dropped the second part's change when it was the same; a line is now kept by
the part itself (two comments at one part are still one line). A source of an answer that is something Stardust remembers opens
“What Stardust remembers” at its row (`nxAnsMem`, in `next: just ask`): the row in sight and marked; a record the view lists
nothing of is said in the view's foot. The server titles a record that states something by what it states (`answer.mjs`), so the
label and the row are the same words.

**For tests**: `window.__slNext.saves()` answers `{ verbs, frame, refused, told: [{ frame, kind, words }] }`; it reads.

**The smoke** `next.d/11b-board-saves.mjs`, fifteen steps: the twins of today's two board steps (the words on a frame's tools, its
card, its state, its menu, both ways); a save as the person's own press, with what the plan says, “Details”, the frame and the
line; a failure, a changed page kept and a new page saved; a look saved through its window, a copy refused, a block made here;
what is in a version; a source that is something remembered; and eight after the review: a failure with the conversation
closed; nothing reached the preview; the note goes with its frame and at Escape; a toast holds nothing of “Details”; a card's
button renamed inside the press; the More menu's row pressed with the conversation open; what else “Keep as the page” writes;
the result kept by the frame that was saved.

**Not built.** The frames' marks “not saved yet” and “saved lately” on a design's board; “Save again” as a button of its own on
a failure (the card's one filled button is the verb itself); the server's refusal sentences are shown as given.

### small faults of the overlay (`next-small-overlay`)

Six small things the end-to-end drivers and the reviews showed, and one mark for the server. Each is mended in the function that
had it; each has a step in the smoke file of the piece it belongs to.

| What a person saw | What changed | Where | The smoke's step |
|---|---|---|---|
| What an add-on said (`kit.say`) to a comment whose card was folded was nowhere on screen | The folded row says it in place of its own line: a line of work while it is live, with the spinner; one small line or a result until the card is opened. Where the card's row is not in sight (the panel closed, or open on the signals, “In progress” or the list by day: `nxCardShown`) the toolbar's line says it too, 6 s at most (a toast where the line cannot be read); a line of work leaves the line when the work ends | `nxTell` (two calls of `nxToldUnseen`), `nxFoldHtml`, `nxCardKey`; new under the card's anchor: `NX.unseen`, `NX.unseenBar`, `nxToldUnseen`, `nxFoldTold`, a part of `drawn`; new under the toolbar's: `nxBarUnsay` | `02b-card`, “what a card is told while nobody sees it is still seen …” |
| “Chosen from your words, ““Our products””.” | Words that hold quotes of their own, alone or beside other words, are given no pair round them (“the heading “An opening””  is now: the heading “An opening”) | `nxChosenLine` | `08d-just-ask`, “a part found from quoted words …” |
| At 720 px the open panel pushed the toolbar off the left edge, and lay over its right end | Where the room beside the panel is less than the folded toolbar (432 px) and 8 px each side, the panel ends 8 px above the toolbar and the toolbar keeps the whole width. At 820 px and wider nothing changes; `--nx-room` is not changed | `nxBarSync` (two lines); new under the toolbar's anchor: `nxBarOver`, `NX_BAR_FOLDED`, the host's `data-nx-over`, two rules in `NX_CSS` | `03a-toolbar`, “every place of the toolbar can be reached at 860, 820, 720 and 640 px …” |
| On the site the navigator listed no “Colours and type” when it was open before they were read | The navigator is drawn again when the site's foundation is read, or fails; meanwhile the group's place is held (“Reading…”), and when the list is built again the row under the pointer stays under it where the list scrolls and the focused row keeps the focus | `nxFdLoad` (`CV.navDraw?.()`, twice), `nxNavListHtml` (one condition), `nxNavDraw` | `09c-navigator-block`, “the navigator open on the site before the colours and type are read …” |
| A new page's draft at full size read Site › the new page | Site › the page › the new page, the page the way out to its board, as for a draft | `nxWhereFull` (one line) | `05a-where`, “a draft and a new page's draft opened by their address …” |
| A draft's CSS still said a value typed at a token after version 1 was brought back | Nothing in the overlay: the draft was clean, and the one line was the CSS's head comment, which named the draft (a draft started by a value typed is named from the token and the value). Named designs took the name out of that head (`draft.mjs`, `draftCss`); the step holds it | none | `09b-site`, “a draft started by a value typed at a token …” |

**The mark `outsideQuotes: true`.** The server reads quoted words in a request as content only for a request that carries it.
With the switch on every request to `ask/route`, `define/actions`, `define/split` and `define/do` carries it: `askRoute` (the one
caller of act or ask), `pvActs`, `pvActsSplit`, `pvDoThese` (each `...(NEXT ? { outsideQuotes: true } : {})`), `nxSgActs`, and the
board's and the site's own calls (`nxSgb…`, `nxSs…`). With the switch off the bodies are today's, byte for byte. The smoke
(`07b-signals`, “act or ask and the suggested actions are sent the mark …”) compares one body of each route both ways and names
any line of the overlay that asks one of the four routes without the mark: **a piece that adds a caller adds the mark.**

**The hooks on `window.__slNext` read, or show in this tab; none writes.** A hook on `window` is any script's of the page to
call, so none starts a write, a call that costs, an approval or a delete. Two did, and are mended: `undoCard(tid)` is gone (a
card's Undo is its button, pressed, and ⌘Z); `move(m, o)` goes through `nxMoveShown`: it shows a point, a view, a width, a card
or the versions' list, gives an `undo` no card (the runner refuses it in words: the model's undo comes in a card's answer) and
never says a press was made (another page is gone to only by the person's press on “Go to …”). **What a hook is handed is
read once**: `nxMoveShown` hands the runner the plain copy `nxMoveOf` made, never the outside object (one that answered
“versions” when checked and “undo” when run took the step back); and every other hook that takes an object (`bar.say`,
`bar.stand`, `runTry`, `saving.*`) is handed a plain copy (`nxOutside`, `nxHanded`: each own field read once, five levels down,
functions and nodes as they are). A move in a reply's stream is JSON as the server sent it. The smoke
(`08d-just-ask`, “no hook on window takes a step back or leaves the page …”) calls them as a script of the page would and holds
that nothing is posted that writes or changes what is kept, then presses the card's Undo and holds its one switch. **A piece
that adds a hook adds a reader**; what must act for a test is reached by the control (the smoke's `cardUndo`) or by the fake's
reply. Today's hooks (`__slAsk`, `__slReply`, `__slSystem.ask/edit/change/migrate`, `__slActOrAsk.act`, the saves) are as they
were, with the switch off and on: they are listed in the run's notes, for the owner to decide.
