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
| `nxNote(el, text)` | the first of the boards' conversation and saving | a toast |
| `nxUndo()`, `nxRedo()` | the undo line | what Command-Z and Shift-Command-Z do today: Edit's own while a change is edited, else the open card's sliders; `true` when it was handled (Edit's own stack answers `true` with nothing to take back) |
| `nxUndoCard(t)` | the undo line | the last change of the card's part that is on is switched off; `true` when there was one |
| `nxWidth(w)` | width | built: the page at a phone's or a tablet's width (“width”, under “The pieces”); `true` when it then shows as asked, `false` where it cannot |
| `nxWhere()` | where you are | `{ view, crumbs, state }` read from today's top bar: `'board'` or `'full'`, the crumbs as drawn, no state |
| `nxStepOut()` | out and in | today's `pvMount` |
| `nxStepIn()`, `nxBoardLeave()` | out and in | today's link back, a load |
| `nxUnsaved()` | the boards' conversation | the open page's changes that are on and in no saved version, each `{ id, threadId }`; nothing for the site |
| `nxSayFor(threadId)` | the boards' conversation | returns the run panel's line, else a toast |
| `nxFrameAct(n)` | the boards' conversation | `null`: the frame keeps its own tools |
| `nxLabel(n)` | the boards' conversation | today's label, drawn again |
| `nxGoPage(path)` | the first of just ask and the site as found | on a board the page's frame is selected; at full size the page is loaded |
| `nxMove(m)` | just ask | refuses in words; `false` |
| `nxSysSave(id)` | roll-out and save | today's push |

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

Not built yet.

### out and in (`next-05b-out-and-in`)

Not built yet.

### a draft at full size (`next-05c-draft-at-full-size`)

Not built yet.

### the boards' conversation (`next-06b-board-cards`)

Not built yet.

### the signals (`next-07b-signals`)

Step 7, part A: the signals at full size. “As it is used” on the toolbar, and D, show the page as it is used, where one stands:
marks on the page and the signals in the panel, as its second face. Nothing is loaded and the view does not move. Off until turned
on, and not kept from one page to the next. D again puts back what was there: the marks leave, the panel shows “Changes” again with
the card that was open, or closes if the signals had opened it. On a board today's Usage data panel still answers (the signals on
boards are the next piece).

- The truth of the figures. Every number drawn is one the server gave, in its unit, with its days and how many were sampled. A
  share is drawn with the other parts of its whole, and the parts add to the whole the server gave: whole percent where they add
  to 100 so, else one place, else two (`nxSgPcts`). A part under 1% is never said as a whole percent (0.8% is “0.8%”), nothing is
  “0%”, and a share that is not the whole is never “100%” (`nxSgPct`). What the parts fall short of the whole is “Other”; parts
  that run over it by more than 0.01 are not drawn. What is not known is an empty track and “?”. Fewer than 40 sampled visits:
  the panel says so in words and draws no figure, no picture and no mark. No usage data: “This page has no usage data yet.” and,
  where a key is missing, “Connect usage data”.
- Text, never markup. A name from the server, a file or the page goes through `esc`. An address is shown as text and is never a
  link. A selector the visits recorded is never used: a block is found by its place in the page's own list and its name, a clicked
  thing by its address in the server's own form (`nxSgLinkKey`, as `place.mjs` `linkKey`), a part whose clicks do nothing by its
  block and the read's word for the part.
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
  `nx-sg-on` hides the list, the list by day and the head's tools; the subtitle says “As it is used”; `nx-sg-wide` makes the panel
  640 px (never wider than the window less 24 px) only while the flow shows, and the toolbar centres in the room that is left. The
  ask's grey words are “Ask about how this page is used…”, set through `NX.ask.ph`.
- What is read when the signals turn on, in this order, none of it a call to the model: the site's evidence skills (the extension's
  operation `evidence`, kept with `findings/keep`; an audiences skill's view with `variants/audiences`), the page's data view
  (`uxData`), the friction (`pvFriction`), the suggested actions (`define/actions`, with its `sources`). They fill the stores the
  runs read (`PV.data`, `PV.failed`, `AC`). One work line while it reads. Read once for a page; “Read again” under “Usage data”.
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
  click does nothing; a dashed amber outline at the selected action's place. Measured at every draw, never kept. Pointing passes
  through; resting the pointer on a mark shows its sentence. None on a draft shown at full size (`nxDraftOn`): the panel then says
  the signals are the live page's.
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
  suggested actions.
- An answer of the usage data in a card: one line in `nxNeed` (the card's section) calls `nxSgVoice(e)`, which draws the entry's
  `figure` large, once, as given (with `%` the value is the percentage), its `shares` as a bar, a pie or a ruler, and “Show me”.
  “Show me” goes through `nxMove` where just ask has built it, else it turns the signals on.
- A request for a change turns the signals off (a part on `reply:sent`); so do a board, the sign-in gate and a wall's frame.
  Stardust hidden: nothing stays on the page.
- Seams through the list, new: `usageOpen`, `pvActs`, `pvActsDraw`, each
  `if (NEXT) { const r = nxSeam('<name>', …); if (r !== undefined) return r; }` as the first statement. At full size the part
  takes the call; on a board it answers `undefined` and today's code runs.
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
- Tests: `test/smoke/next.d/07b-signals.mjs`, seven steps. The smoke's server has no usage data key, so a made-up view is sent to
  the server's own `variants/data/keep` and what the server answers is what the page's read is given. D and the toolbar where one
  stands, every figure set against the server's, the marks, names drawn as text, D again; too few visits and no usage data in
  words; a part selected and the flow at 640 px; an action selected, ticked, reworded, and “Do these” stepping out; a file and
  the skills; the keys, a request for a change, the light theme; and the switch off. Not held by the smoke: “Look closer” (it
  needs a key and the model), the extension's reads, “Connect usage data” with the extension, a draft at full size.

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

Not built yet.

### roll-out and save (`next-10c-rollout-save`)

Not built yet.

### designs (`next-10d-designs`)

Not built yet.

### saving (`next-11a-saving`)

Not built yet.

### a board's saves (`next-11b-board-saves`)

Not built yet.
