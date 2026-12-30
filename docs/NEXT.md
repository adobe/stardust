# The new interface, behind a switch

The overlay's interface is being rebuilt in steps. Until the last step both interfaces live in `packages/overlay/src/overlay.js`, and one
constant chooses between them: `NEXT`. With the switch off nothing differs from today: no request, no storage, no markup.

## The switch

`NEXT` is set once in `start(O)` and never changes while the overlay is mounted. First that speaks:

1. `ui: 'off'`: off, whatever the address says. The extension passes it from a build made without `--ui`.
2. The address, for one tab: `?sl-ui=next` or `?sl-ui=now`. Kept in `sessionStorage['sl:ui-next']`, then taken out of the address.
3. The mount option `ui: 'next'`: `Stardust.mount({ ui })`, the script's `data-ui`, or `window.__SL_UI` (the extension passes what its
   options page stored).
4. Otherwise off.

A window narrower than 600 px at start keeps today's interface. One made narrow later keeps the new one.

A server can keep it off. `next` is on the not-ready list (`UNREADY`, `packages/server/src/handlers.mjs`), so `identify` answers `off`
with `next` unless the server's `SL_ON` names it, also when it refuses somebody who is not signed in. An overlay that started in the new
interface and reads that remembers it for the site and starts again in today's, once. It is remembered as `sl:ui-refused` (the server's
address) in the local and the session storage, and as `slUiRefused` in `history.state`, since a site may empty its storage as it loads.
What was typed and not sent is there again: what the page before had left, the comments not sent yet, and the words of the ask, which come
back as a comment not sent. The next start with that server is in today's interface at once, and when the server no longer says no, the one
after is in the new one. The overlay stays in the new interface, and says so in the console, where a second start could go on for ever: on a
page that takes the word in none of the three places, and on a load that is itself a reload, less than a minute old, that found the site's
storage without anything of Stardust's.

The extension's build: `--ui switch` shows "The new interface" on the options page; `--ui next` also makes it the build's default (test
runs); with no flag the build has no switch.

While it is on: the overlay's host carries `data-ui="next"`, `<html>` carries the class `sl-nx` (and `sl-nx-light` in the light theme),
`window.__slNext` exists, and the add-ons' kit says `next: true`.

In both interfaces `window.__stardustLive` says `ui` (`'now'` or `'next'`), `ready` (true once boot has drawn) and `stopped`: why it has
not, `'no-server'`, `'no-start'`, `'signed-out'` or `'no-page'`, else `null`.

## How it is housed

1. New code lives in new sections of `overlay.js`, headed `/* ---------- next: <name> ---------- */`, together, just before the add-ons
   section, one statement a line. New names start with `nx`; the state object is `NX`. All of `start(O)` is one scope, where a second
   function of a name silently replaces the first: `packages/extension/test/one-name.test.mjs` fails on one.
2. An old function is not rewritten inside. Where the old interface is entered, one line hands over: a seam. Every seam names `NEXT` and is
   listed below.
3. Code both interfaces share is changed in place and leaves today's interface as it was. The tests, run with the switch off, say so.
4. No seam and no `nx` name inside a part marked `// <see-frame>`: those parts are cut out for the extension's hidden frames, and a test
   checks that they call nothing outside themselves.
5. Styles: `CSS_TEXT` is not touched. The new rules are in one more sheet of the shadow root when `NEXT` is on: `NX_CSS` for the ground, and
   each section's own (`NX_ASK_CSS`…), added with `nxCss(text)`. New
   pieces have class names that start `nx-`. A board's new rules are `NX_PAGE_CSS`, in the page's head as `#sl-nx-css`, every rule under
   `html.sl-nx`. A section's own go in the same sheet with `nxPageRules(text)`.
6. Colours are custom properties named `--nx-…` on `:host([data-ui="next"])`, with light values on `:host([data-ui="next"].t-light)`. Under
   the switch today's `--sl-…` properties are set again to them, so the pieces that are kept stand on the same ground. Where the accent
   meant "selected", or a colour is written out, a rule of `NX_CSS` says it.
7. Add-ons keep their hooks, called by the new pieces at the same moments.

## The colours

| | |
|---|---|
| `--nx-ground`, `--nx-box`, `--nx-line`, `--nx-line-2` | surfaces and lines |
| `--nx-ink`, `--nx-ink-2`, `--nx-ink-3` | text; the third for grey words in an empty field and for marks only |
| `--nx-fill`, `--nx-fill-ink` | the one filled control |
| `--nx-signal`, `--nx-signal-ink`, `--nx-signal-edge`, `--nx-signal-soft` | what is selected, and nothing else; the edge is for a line inside our own surface |
| `--nx-focus` | keyboard focus, and nothing else |
| `--nx-hover`, `--nx-shadow` | |
| `--nx-d1`, `--nx-d1-soft`, `--nx-d2`, `--nx-d3` | data in charts |

A board's lines at rest are `#b9bfce`; the selected one is `--nx-signal`.

## The one ask

One line to type in (`.nx-ask`), one element for as long as the overlay is mounted, in three places: at the part that was clicked
(`data-at="part"`), at the foot of the panel while it is open (`panel`), above the toolbar (`bar`). What it is about is another matter:
`about` is `'card'` (the open card), `'part'` (one with no card yet) or `'page'`. `nxAskWhere()` says where, or nowhere: Stardust hidden, or a
card with a line of its own docked on the toolbar. A menu, the references and the other cards stand over it. `nxAskSync()` makes the screen agree and never calls `render`; `nxAskTick()` asks for
one sync after the current work, and is what a seam calls.

- **Its words.** A card's words are the card's own: the ask writes them through to the card's composer, which stays in the card and is not
  drawn, so what reads that field works as before. The others are one set, `NX.ask.words`, with their files under `__askbar`: typed above the
  toolbar they go along to a part, and come back when it is let go. Kept across a reload in the overlay's own entry of the tab's storage.
- **A request on its way** is in its card, not in the field: the field is empty at once, for the next request. The words are kept until the
  comment has them (`t._sent`, then `NX.fail`, below). While a question of Stardust's waits, the field is for the answer.
- **It is sent** by a real press or Enter (`isTrusted`). With the extension, the background refuses a run, a save or a removal that no such
  press came before, also one a script of the page asks for itself (`security.md`, "The extension").
- **A new page** asked for in words opens the ask's form first: the path and each file's role. `xrAct` opens it for every way in.
- A chosen part has a 2 px square outline on its own box and a pill with its path (`nxRimOf`: gold when selected, blue under the pointer, the same shape). Where the part is
  not in sight the ask says so in its gold label ("not in sight"), and a press on it brings it back (`nxBringBack`).
- A carousel is held at the slide a selected part is in (`nxHoldSync`). A site's clock cannot be stopped, so its turn is taken back in the same moment, before it is drawn:
  at the carousel's own control for that slide (`nxTurnTo`), or where it scrolls. It turns again when the part is let go, and a slide the person turns to stays.
- **On a board.** On a block's board the frame's white room is the block (`nxBoardPart`), and there are no sections. On a page's board a press goes into the frame
  (`nxFrameUnder`): a frame takes no pointer, so the part is looked up in its document. In the page's own frame the page's part is chosen, the one under the board, and
  drawn where its copy is (`nxTwin`, `nxRectOf`): everything after that is as on the page. In a variant's or a new page's frame that frame is chosen with the part said
  beside it (`NX.inPart`), and the request starts with the part's name and first words. Seen small, what is chosen is big enough to aim at, at most the block.
- As it leaves the toolbar a picture of it fades (`.nx-ask-ghost`, 220 ms). It is not the ask: reach the ask's pieces by `.nx-ask …`.

`window.__slNext.ask()` answers `{ at, about, words, label, files, form, n }`: the place, the grey words, the labels above the line, the names of the
files, `'new-page'` or `null`, and how many asks there are.

## The card and the panel

A card for each part that was asked about, drawn from its comment (`nxCard(t)`), all of them in one panel (`nxPanel`). `render` hands over to
`nxRender` before today's column: the panel, the marks on the page, then the event `drawn`. Nothing of a card is stored: it is told from the
comment's entries, from what is on the page (`nxIsOn`) and from `NX`.

- **The tag** is one function, `nxTagHtml(t)`, for the card's head and for the part (`nxMarks`), so the two never differ: number, icon, name
  (`nxNameOf(el)`), a word for the state (`nxWord`). Numbers follow the age of the page's comments that hold a request.
- **A card's boxes**, in order, each written only when its markup changed (`nxWrite`, which gives the cursor back): head, folded line, what
  is under way, the answer (`nxAnswer`), the sliders (`nxSliders`, today's `tnHtml` and `tnWire`), what needs the person (`nxNeeds`: a question, a
  finding, a failure; the newest open, the others a line each), the requests and the work. A new line goes in the function of its box.
- **What a change moved** is measured on the page before and after it is applied: `nxSnap(ops)`, then `nxValues(t, entry, snap)`, which puts
  `values` on the entry and sends them once (`proposal/values`).
- **Another face of the panel**: `nxFace({ name, sub, width, grey, draw(el) })` in place of the list, drawn at each render; `nxFace(null)`: the
  list. By day is one.
- **What a card is told**: `nxTell(t, { note } | { work } | { failed })`: a muted line, a line of the work, a failure; about no card, or with the switch
  off, today's toast. `nxFail(t, { what, why, now, text, refs })` holds a request that did not go, with its words, until it is sent again,
  changed or taken back.
- **A request whose answer was cut off** may have arrived, so it is looked for (`followRun`, `nxFollowed`) and not offered again meanwhile. It is
  held arrived once the server has one more request with its words than before (`t._mine`, `nxTimes`).
- **A line of requests**: typed while a card works, they wait in it (`NX.wait`) and go one by one (`nxDrain`). One kept across a reload has
  `hold`: it goes on a press. "Send" is there whenever nothing under way and no question holds the line.
  A request is read with the board that is up, so one goes only where it was asked (`on`, `nxWaitPlace`): on its block's board, or on the page. The line
  says what it waits for; what is asked of a new block that is made already goes from anywhere.
- **Undo, Redo, Compare**: `nxUndoCard(t)` turns the card's last change off (`setShown`, with `back`) and what it replaced on again; what Redo
  puts back is told from the card as it stands (`nxRedoOf`), so it is there after a reload. A switch that was not kept puts the page back first.
  `nxCompare(t)` takes the card's changes off the page here only, and nothing is sent; it ends when nothing on the screen could end it.
- **The marks** on the page are looked at in every frame while one moves, three times a second at rest (`nxWatch`).
- **The keyboard's place**: a control that a draw took away gives it to what stands there now (`nxFocusBack`).
- **A question** is in the card of its part, or in a card of its own (the page's, or on taste): `nxQuestion(q, pick, anchor)`, `NX.q`.
- **A click** on any control of the panel comes to `nxClick`, which hears a person only; a control says what it does with `data-k`.

Across a reload the panel, what waits, a failure and a request that had not arrived are kept (`nxPanel`, `nxWait`, `nxOut` in the tab's entry). What
was held by a card deleted elsewhere goes to the page's ask.

`window.__slNext.panel()` answers `{ open, title, day, face, cards }`, each card as it is read on the screen (`tag`, `did`, `values`, `note`, `grey`, `says`,
`buttons`, `requests`, `waiting`…); `window.__slNext.marks()` the tags and numbers on the page.

**Stored**, on an answer: `did` (its first words), `values` (what moved: `{ prop, from, to, … }`), `over` (the words of a note that was cut). The route
`proposal/values` keeps the second. `show` takes `replaces: true` (Undo turns a change off for good) and `back: true` (and what it replaced on). An
answer without `did` shows its note.

**For add-ons**, in the kit: `kit.say(threadId, …)` and `kit.openCard(threadId)` (`packages/overlay/README.md`).

## Where you are

One address and one state, said the same in a board's top bar, in the chip at full size (`.nx-where`) and by `window.__slNext.where()`:
`{ view, crumbs, state, on }`. `nxWhere()` makes them and nothing else does, so the two places never differ.

- **`view`** is `'board'` or `'full'`, told from the board being mounted, not from the address.
- **`crumbs`**: the site, the page, then what the page is drawn as (a draft, a new page) or the frame the board starts from. The last is
  `here`; one with `go` is a way (`way` for the tests). A page's own name in its board's top bar is the way in. A block's board and a
  design's keep today's address (`NX.where.bar`, what `bdBar` made).
- **`state`** starts with one of `Live page`, `Draft`, `Saved`; then the changes on the page and what the board holds, each kind by its name
  ("Live page · 2 changes · 1 changed page · 2 variants, 1 saved").
- **`on`**: the id of the frame this is on the board, or null.
- **The page's frame shows what its name counts.** The frame loads the page as it is saved; the page's changes that are on are put on it there
  (`nxFrameChanges`: what is seen of them, not their scripts or presses), and come off, all at once, while a run or the check reads the page its
  drafts are made from (`nxFrameBare`). Drafts are made from the page as it is saved, and their card says which of its changes are not in them
  (`nxRunWithout`).
- **The page's name** is one function too, `nxPageName()`: the frame, the address, the panel and the tag say the same.
- **The chip** stands only where what is drawn at full size is not the live page: "Draft · its name · Back to the board" for a draft or a new page, and Draft or
  Site while a design draft is on. At the left of the window on the toolbar's line; at the right when the toolbar stands at the left; over the toolbar and the
  ask when there is no room beside them. Under 720 px the name goes. On the live page the changes are counted on the toolbar, what is not saved ("3 not saved", "All saved") is in the
  panel's header, and the site is one step above the page's board.
- **A draft at full size** (`?sl-draft`, `?sl-np`, `?sl-mig`) is said by the chip, not in passing: `nxAt(kind, { name, node, saved })`.
  `nxToBoard()` is its way to the board. One that is gone, or could not be read, has a card that stays: `nxGone(words, { button, run })`.
- `nxAddress(board)`: the page's address without the words that open a view (`sl-variants`, `sl-root`, `sl-draft`, `sl-np`, `sl-mig`, `sl-ask`, `sl-n`,
  `sl-out`), or its board's. The site's own words in it are left as written. Every address of a page or its board is made there.

Two more shared seams, in both places: `where:state` and `where:switch`, below.

## The toolbar

One toolbar (`.nx-bar`, in `bar`) at full size, on a page's board and on the site's. It says where one is, what a click does and how the page is
used. It holds nothing to type in and does nothing to a part. Its places, in order (`NX_PLACES`): the mark | Ask, Changes | Select, Board | Usage Data, New |
Versions | a line of words with one small button at most | Close.

- **None of its places moves under a pointer.** With nothing to say it ends after its places, in the middle of the window. The line and what divides it from
  them stand in a room (`.nx-room`) that opens to the right when something is said and closes 260 ms after the last word is gone, in one move of
  340 ms (`nxBarRoom`; none with reduced motion); while the pointer is on the toolbar the room stays as it is, and a line that would need the places to move
  is a toast. `nxBarFit()` measures: `span` is where it stands at full width; the panel, the chip and the ask are placed by that, so they stay too. The
  line gives way in a narrow window; where the panel would meet the toolbar the panel ends above it (`nxPlace`). A place that cannot work here stays, at 38%,
  is reached with the keyboard, and says why in its tooltip and on a press. Only Versions goes, where a site has turned versions off.
- **A press does what its key does**: `nxBarAct(name)`. The keys are today's: V turns Select on or off, C, B, D, ⌘K, Escape. The key of a
  place that is off says why, as the place does. "Usage Data" is never off on a page: what is not known is said in the panel.
- **Ask** (`nxAskShow`) puts the cursor in the ask where it is (panel, part, above the toolbar, or a docked comment's line) and lights it for a
  moment; a card about something out of sight is let go first. The + of the ask holds only what is added.
- **Select** is one button, on or off (`nxPointTurn`). On, a click chooses a part, of the page or inside a frame. Off, a page's links and menus work as for a
  visitor and a board's frames are moved. Its tooltip says what a click does now and what a press changes (`nxPointSays`).
- **New** opens two rows (`nxNewMenu`): Block, on a board of its own (`nxBlockOpen('')`), and Page, the ask's form for one (`nxAskNew`): on a page, its board, a
  block's board and the site's. At a draft, and while a draft of the design is on, it is off and says why.
- **Changes** carries the number of parts that are changed (`nxChanged`).
- **Signed out** (`nxShut`, `nxGateOn`, `nxGateOff`), every place but the mark and Close is off and says who to sign in with; a press or a key lights the one
  button, on the card above the toolbar (`nxGateLight`). There is no line to type in, the panel is closed, nothing can be chosen and a board is inert. What was typed,
  open and chosen comes back with the sign-in, with no load.
- **Usage Data without the site's key** says "No usage data yet" on the line with "Add Optel key", which opens the extension's own window (`nxUsageState`,
  `nxSigKey`). It stands only while Usage Data is asked for, before what stands all the time (`NX_SETUP`).
- **6 px between places, 10 px beside a rule.** `nxBarClose` sets `data-fit` in a small window: Ask without its word, then closer, then smaller.
- **`nxBarSync()`** says what is lit, off, busy or changed, at every draw. It writes only what changed.
- **`nxBarItem(name)`** is a place's button, for what opens from it, or null when it is not on the screen.
- **The line** (`nxBarWords`) shows the first that holds: a state that stands, what just happened, a way of clicking or showing that is on,
  how many parts are changed. What is cut stands whole in the slot's tooltip.
- **`nxBarSay(html, ms)`**: what just happened, for four seconds or as long as it takes to read, longer under the pointer. When a state stands
  on the line, or the words would be cut, it is said over the page instead (`toast`), so it is never lost. Both are heard by a screen reader.
- **`nxBarStand(key, { html, button, run, tip })`**, `nxBarStandOff(key)`: a state that stands until it is put right. The first holds the line; a line it
  cut short is said again over the page. Whoever sets one takes it off. `run` hears a person only.
- **`html` is ours.** What comes from a page, a person or a server is escaped by whoever calls.
- **`nxChanged()`**: `{ n, last }`, the parts of the page with a change that is on, each once, and when the newest was made (an ISO time, or '').
  Whatever became of its comment: resolved, one of usage data, with no card. A panel with no card in it says so while a change is on (`nxNoCards`).
- **What opens from it** stands over the ask too (`nxDockBox`, through `dock:box`), and says so to the keyboard: `aria-expanded`, the first row takes the
  focus when it was opened with a key, the arrows walk it, and Escape goes back to the place.
- **Behind the mark** (`nxMarkMenu`): who is signed in, what the toolbar says (`nxKeyCard`), the theme, the memory, and what has no place of its
  own yet. `signOut` and `resetPage` are shared with today's menus.

`window.__slNext.bar()` answers `{ items, lit, off, words, button, width, person }`.

## How the page is used

"Usage Data", D, or a request like "what should be better here?" shows how the page is used where one stands, at full size: marks on the page, and
the panel's second face (`nxSigFace`). Nothing loads, nothing moves, nothing is said in passing, and it is never on by itself. On a board the same face
stands in the panel (below).

- **On and off**: `nxSigOpen(from)`, `nxSigToggle(from)`, `nxSigClose(why)`. The panel comes back as it was. C puts the panel away and leaves the marks. A request for
  a change turns them off, a question does not. Off too with Stardust closed and on the way to a board or from it; not remembered over a load.
- **What is read** (`nxSigRead`, once a page load): the site's evidence skills, the page's data view, its friction, then the suggested actions. None of it asks a
  model. Each may fail alone and then says so with "Read again"; "no usage data yet" is said only when that is what came back:
  files of visits that did not come are counted (`facts.unread: { files, of }`), so an empty read with some of them missing is a failed one,
  and a figure read without them says so.
- **A number is one the server counted.** `nxWhole` makes parts whole numbers that add to 100 and says what they leave open ("Other", "Not known"); parts that make
  no whole are not drawn as one. A share from the fewest to the most it can be is a bar in two shades (`nxReach`); not known is an empty track and "?"; a share that
  rounds to nothing is "under 1%", and has no mark on the page.
- **The drawings** return markup and escape what they are given: `nxFigure`, `nxParts`, `nxPie`, `nxRuler`, `nxSplit`, `nxDots`, `nxFlow`, `nxBefore`, `nxSure`. The panel holds one large number.
  The flow is 640 px wide, and a list in a window under 1,120 px.
- **The marks** (`nxSigMarks`, `nxSigMarksOff`, `NX_SIG_MARKS_CSS`) are one element at the end of `body` with a root of its own, placed against itself, so a page's own layout does not
  move them; drawn again when the page scrolls or changes size; nothing in them takes the pointer. A bar for each block that is known, a circle on what is clicked and leads
  somewhere, a ring on what does nothing, the place of the action that is selected. A block that cannot be told from another of its name has none. No picture sent with
  a request has them (`captureScreen`).
- **A part that is chosen**, or whose card is open, comes first: its block's figures, and the actions about it.
- **The suggested actions** are one list for the page and its board (`AC`); `pvActsTake` and `pvRunThese` are shared with today's panel. "Do these" (`nxDoThese`)
  asks for the runs, steps out, then starts them; when the board does not open nothing is started and what was ticked stays ticked.
- **A source opens where it lives** (`nxSigScreen`): the usage data, the evidence skills (`pvInstallDraw`), what one knows (`pvKnow`, in an element that stays). The words go along to the board.
- **On a page's board** the panel is 640 px wide with the flow, in a window of 1,240 px or more, else 360 px. The bars and the pie are one line that opens. No mark is drawn on a
  frame: only a dashed outline at the place of the selected action (`pvActMark`). "Do these" runs where it stands. "Look closer" is offered at full size only.
- **What a run on a board rests on** is read as the board opens, with nothing shown (`nxSigQuiet`, in place of `pvData`): the data view, the friction, the findings, and
  `PV.know()` from the words kept for the page. What full size read in this document is taken as it is; a read that failed is made again.
- **On a block's board** the face is the block's: its views, added up over the pages that were read (thirty at most, and then it says so), what was read in the server's own words (`cvEvidence`, `block/evidence`), and its
  actions, each a fix on every page (`define/actions { block }`). "Do these" is one request in the block's comment (`nxBlockDo`). `AC` holds one list at a time: `nxSigShelf`
  puts the page's away, with its ticks, while a block's is shown, and back. What the server's answer says is told apart in `nxBlockTold`: no key and no page with
  the block are "no usage data yet", no visit is said as that, any other reason is a failed read with "Read again", which is a new read (`again`).
- **While something is made** "Do these" is off and says why, on a page's board and on a block's: a second one does not wait behind the first.
- **In the navigator** the list "Signals" opens the face, and each source its home (`nav:rows`, `nav:press`).
- **"Look closer at each section"** (`nxLookCloser`) is the read section by section: only on a press, as the device most visits use shows the page, with "Stop"; no card and no
  tint. It is the one thing here that asks a model.

`window.__slNext.signals()` answers `{ on, face, reach, wide, width, work, figure, sources, charts: [{ kind, name, parts }], rows: [{ id, text, tick, chip, sel }], split,
note, says, marks: { bars, chips, circles, rings, place }, screen }`.

## The first time

"Get started" (`.nx-first`): a list at the bottom left, the first time Stardust opens for a person, with four things to try on the page that is open.
It is the only thing that opens by itself, once. It takes the place of today's tour, its first-use line and the toolbar's field for a name: with the
switch on `tourStart` does nothing and the start waits for no name.

| Thing | What the person does | It is done when |
|---|---|---|
| 1 Change something | types over a heading, asks at a part, undoes it, brings it back, saves a version | a version is saved (with versions off: it was brought back) |
| 2 Open it on a board | Board, the navigator, a block | a block's board is up |
| 3 Make a block or a page | New, the words, send; for a block one of its two ways, then variants | the page is on the board; the block has variants, or the person says it is enough |
| 4 Use the usage data | Usage Data, one sentence from the numbers, variants asked for or suggestions ticked | new variants are there |

- **When**: 1.4 s after the page is drawn at full size (`nxFirst`, in `maybeTour`'s place), when nothing is under way that it would lie over
  (`nxFirstBusy`): then it comes at another start. Never by itself in an automated browser; a test shows it with `window.__slNext.first.show()`.
- **It folds** to a small button at Escape or the first other thing the person does: a press outside it, a key that does something, one in the ask,
  Enter or Space on a control. It only listens: what was pressed happens. The button stays for as long as the tab is open. "Not now" and × take it
  away, and say once that it is behind Stardust's mark, where the menu's first row opens it on any page or board (`nxGuideMenu`).
- **It never** sends, saves, asks a model or opens anything by itself. "Use these words" puts words in the ask, as if typed (`nxGuideUse`).
- **It reads what the person does** (`nxGuideLook`, 2.5 times a second while it is open and at every drawing) from what is there: the undo line, the
  comments at work, the board, the runs. A step that was done stays done. `nxGuideStep` says the next one, with a mark on the part or the place
  (`nxGuideMarks`); a mark on the page goes at any press, before a picture for the model is taken.
- **What it says of a page is found by rules**, so that it holds on any site: the heading to type over (`nxGuideHead`: on the screen, not in a
  carousel, nothing over it), the part to ask about (`nxGuidePart`), the block to open (`nxGuideBlock`, the list's first), the sentence on the visitors
  (`nxGuideSaw`: only what more than half of them do; under 40 sampled visits it says they are few). No site and no person is named in it.
- **What cannot be done is said**: no usage data key (with the way to add it), no visits, boards or usage data turned off, a request that failed.
- **While something is made** the person can leave: the small button tells how long it has taken, then that it is ready. It never opens it.
- **The star** is Stardust's mark, an arm for each thing done. At the end of each, one line says what was really done, with its real time. "What you
  made" lists what was kept, with a small picture where the extension can take one; a press opens it.
- **What is remembered**: that it was seen, and the numbers of the things done, by the extension once for every site (the message `first`; `firstSeen`,
  `firstGuide` in its storage: numbers only, since a page may ask for them), else, and with an extension from before it, by the site's storage
  (`sl:first`, `sl:first-done`). What was made is kept for its site only (`sl:first-made`), the step one is at for the tab (`sl:first-at`).
- **A name** is asked for only where there is no extension and none is known, and is kept whichever way the list goes.
- **Its words are true today.** Each piece that changes what they say changes them: times, names of buttons, what is saved where.
- **Select is on** when Stardust opens in a tab (`nxPointAtStart`), and after that as it was left.

`window.__slNext.first`: `{ on, mode, step, done, made, show(), away(), start(n), saw(facts), words() }`.

## Just ask

What is typed with nothing pointed at may name a part, or be a question. The server decides (`ask/route`, rules `question` and `part`: `AGENT.md`); this is what the overlay does.

- **The page goes along as a list** (`nxPageIndex`): its blocks and pieces, at most 80 and 200, 80 characters each, only what is drawn, links by their path. Only at full
  size with nothing pointed at (`nxRouteMore`); without it the server answers as it does today.
- **A part found** (`nxFoundAt`): its card, pointed at in view, and the request goes there. The comment keeps `chosen: { by: 'words', words, others }`. While it works the tag
  says "chosen from your words"; after it, one grey line does, with "Not this part?": the others that were possible, else a press on the page (`NX.aim`). The request that
  was found so (`t._chose`, kept for the tab) is made again there with its files, and only what it changed goes off, as the new change goes on (`nxRePart`). The card
  goes with it when it held nothing before; else, or when the other part has a card, this card stays. `NX.left` says which card's next change takes the place of each
  change left behind: `nxAskReply` sends them as `replaces`, also after a failure. The waiting ends with Escape, Select, the card or the panel.
- **Several fit**: the question `which-part`, its parts dashed and lettered on the page (`nxCandidates`, drawn from `NX.q`). A letter, a number, a press on an option or on
  any part answers it; nothing is asked of the server again. While it waits a letter is an answer, not a key of the toolbar.
- **None fits**: the words stay in the ask with a note, and the next press on a part sends them there (as long as they are the same words).
- **A question** makes a thread of kind `answer` (`nxAskAnswer`, the route `answer`), drawn by `nxAnsCard`: no number, not counted, no Undo, its × removes it. What is sent in it is read as
  anywhere (`nxAnsOn`): a question goes on in it, also when it could not be told what it is; a change is a request of its own, at the part the question was asked at.
  A question asked at a draft at full size is answered there. Before a card goes, its words are given to the ask (`nxLetGo`). It names what it rests on; a section of the guide unfolds under it. Asked at a part, it is told the part and makes no comment there. On the site as found it starts no draft.
- **The moves** (`NX_MOVES`, between the marks `// <moves>`; `nxMove(m, { t, pressed })` answers true or false): point, view, width, card, page, versions, undo. The one way Stardust works
  its own interface. A new one needs a row there and on the server (`moves.mjs`), and may never save, send, approve, remove or sign in. Another page is only gone to on a person's
  press (`pressed`). At a draft only the board and the site can be shown. Several of one answer are said in one line; each is listed in the card's folded work; one that comes
  when the person is no longer where they asked is not made (`nxStillAt`), and is a button on an answer's card; none is made twice
  (`NX.ran`, kept over a reload). What Stardust presses goes through `nxOurPress`.

**What was asked of a part stays with it.** A part's request that led to a question keeps its part (`NX.q.part`): an answer in words that hold on to
it ("No, just these, here") goes there with both the words (`nxOfPart`). "Take" as what something does ("these cards take too much room") asks for
no variants (`intake.mjs`, `TAKES`), and at a part only new ones asked for do (`signals.fresh`).

**What is made is measured, and measured again.** Beside a picture, a look sends what the hidden frames measure: a button cut off at the edge of the
screen (`pvCut`), boxes and tags a little out of line (`pvLined`), a new block's heading beside the line the page's other headings begin on, at two
desktop widths (`pvEdges`, `WIDER`), and a last button against the footer, on a phone too (`pvTight`). After a fix the page is measured again, once
more mended when something measured is still so, and what stays then is said as it is, whatever the answer said (`nxFirm`, `nxNotRight`).

**A brief speaks to two readers.** Its words for the page's readers go on the page; its lines to who makes it (who it is for, its tone, what a part
is for) are named in `make_page`'s `notes`, stay off the page, and are listed apart, folded. Its own `Page: /address` line names the new page
(`nxPathIn`).

## Out to the board and in again

A page's board is put over the page and taken off it again, with no load. The page never leaves its document: under its board it is hidden
(`opacity`, `visibility`), inert, and as wide, as tall and as far scrolled as it was, so what runs in it goes on and measures the same.
The board stands in `body`, beside `main` and not in it (a `main` with a filter, a transform or a finished animation would hold it), and only the
window stops scrolling: `body` is left able to overflow, or it would become a box of its own and forget where it was.

- `nxStepOut({ select, still })` puts the board up; `nxStepIn(id, { still })` takes it down. Both answer a promise of true or false, false when
  they did nothing: there already, a block's board, something being made (`nxMaking()`: a run, its last check, the suggestions being done one
  after the other). A run that begins during the motion in keeps the board: the motion is taken back. `nxStepsIn(n)` says at once whether a frame can be stepped into: the
  page's own, a draft's, a new page's. `still`: without the motion.
- **One move at a time.** `NX.moving` is the move's promise, also while a board opened by its address comes up. A press during it is dropped with
  "One moment."; Back or Forward during it is followed after it (`NX.late`).
- **What the page had** is in `NX.step`: its scroll, whether Select was on, the part with the ask at it, where the keyboard was. The words typed are the ask's, an open
  card stays open, and what was typed under "What you know" and ticked in the suggestions is on the next board again. All of it survives a
  reload on the board (`kept.nxStep`).
- **The ways in**: a press on the page's frame when it is the selected one, Enter, the page's name in the address, its Open tool, B. **Out**: B,
  the chip at a draft, a request that needs the board.
- **The address** says it: a step out adds one entry (`history.state.slNx`), a step in goes back from it, and `nxFollow()` makes the view agree
  with the address on Back and Forward. A script of the page that listens to `popstate` does hear them; if it loads the page, the page comes
  back with the words typed.
- **A draft at full size** (`NX.draft`) is drawn over the page, in place: in a `main` of its own, before the page's, which stays in the document hidden, as wide as it
  was, with its changes held off (`nxBegin`, `nxEnd`) and its comments set aside. An answer for the page that comes meanwhile waits with them. The ways in: its frame
  pressed when it is the selected one, Enter, its Open tool, "Open at full size" on its card, its address, Forward. Out: the board, with its frame selected.
  A draft written as a page of its own on this site is that page: the tab goes there, a load. A design drawn over a page (`?sl-mig`) is a load too, as before.
- **What is asked at a draft makes a draft from it**, after a yes, on the board; the part it was asked at goes with the words. The hand changes nothing there: no quick
  edit, no slider, no words typed in place, no undo, no other width, no usage data, and no version is saved or applied (`nxDraftNo` says "You are at a draft. Step out first.").
  The page's comments are set aside meanwhile: `S.threads` holds only what was asked at the draft. **Whoever keeps, follows or looks for a
  comment of the page asks `nxComments()`**, which is the page's in either case. A request of the page is read from the page, so no draft is
  opened until that is done (`nxReads()`), and one that starts while a draft stands there waits in its card until the page is back. A block's
  board and the site come in place from a draft too: the page is given back first (`nxDraftLeft`).
  Whoever adds something that writes to the page asks `NX.draft` first. A new page's draft is not changed there: it is saved first.
- **`nxBoardLeave()`** takes down everything `pvMount`, `canvasMount` and `pvStart` put up: whoever adds something to a board (an element
  outside the stage, a listener on the window, a timer, a class) takes it down there. A child of `body` with `data-sl-chrome` goes by itself. The smoke
  counts elements, listeners and timers after one round and after ten. What answers later asks whether its board is still there.
- **What the page looks like is not judged while it is hidden**: `nxUnder()` is true then. The parts wear no marks, `checkChange` finds nothing
  (its record says `not-looked`), no picture of a part is taken, and the card's Show steps in first. Whoever draws over a part of the page or
  looks at one asks `nxUnder()`.
- **What is carried over a load arrives in the ask, unsent, and one press sends it**: a request sent from a block's board (`nxCarry`, read by
  `nxArrive`: the words, the files, a new page's path) and the words of an address (`?sl-ask`). The tab's storage and the address are the page's
  scripts' too, so nothing found there starts a run. Only a view may open by itself once the board is up (`nxWhenUp`).
- **A request that needs the board** (`pvHandTo`, `npStart`), made at full size, asks first (`nxAskOut`). "Not now", Skip and a step that does not
  happen give the words and the files back. Where boards are turned off it says so in place of the question.
- **The motion** (`nxZoom`, 480 ms out, 430 ms in): the page's frame starts at the size of the window. Until its page is drawn, it is covered by
  a picture of the tab where the extension gives one within 250 ms, else by the page's ground and its name. None with reduced motion, on Back
  and Forward, and when the board takes more than 700 ms to come up.

Why in place, and why the board is taken down and put up again: measured in a trial before this was built, on copies of real sites. A second
board came up fast enough, while a hidden one would have made the 99 places that ask `CV.on` ask two things. A real consent manager was not
tried: it is hidden by a style only and left as it was. Nor were browsers other than Chrome.

## A variant does what it says

A draft is made to be compared, so what its words say has to be there to see.

- **Sizes** (`nxSizes(doc)`): of each section its height, largest heading, text, button and largest picture, and what stands on the first screen, as
  drawn. The extension's look measures the page and each draft at 1440 and 390 px (`see` with `sizes`); without it the board's own frames are used.
- **Before**: the sizes of today, at both widths, go with the request (`outline`). A request that speaks of phones brings a picture on a phone too.
- **After**: `nxToldOf` reads the promises of size in the draft's words (its intent, its plan's changes) and holds them to the measures; a first screen
  that is nearly the page's own is said to be. Both go to the review, which mends the draft or its words. What still is so at the end is kept on
  the draft (`variants/told`, `v.told`) and stands on its card.
- **For phones** (`nxOnPhone`: it says so, or its looks are all for phones): its frame is a phone's, and the page has a second frame, on a phone,
  beside it (`original@phone`). Everything measured starts from the first frame. A person can turn any frame to the other width.
- **Rotating parts** stand on their first slide in every frame of a page's board (`nxFrameHold`), and are turned to it before they are measured.
- **What the person changed and did not save**: their words go into the content the drafts are made from (`nxOwnPlain`), where they are found
  exactly once; a change's CSS is drawn on every draft, on its frame and at full size (`nxOwnFrames`, `nxOwnFull`), and is not part of the draft's
  document: it is saved on its own. What cannot come along is named on the card (`set.own`).

## The site, as found

The site's board (`?sl-system`) needs no draft. Its first card is the site's colours and type, read from its tokens and its CSS; beside it one
page for each page type and the site's blocks, each drawn by the site. Opening it starts no run and writes nothing: the page types and blocks
come from what the server keeps of the site (`design/site`), and the pages' map is read only when nobody has read it.

- **`nxSiteMount(draft)`** puts the board up in place of what is shown: `null` as found, an id with that draft, nothing at all for the draft
  this browser had open last, else as found. The board says which in the top bar. It answers a promise of true or false. `nxSiteGo()` is a
  person's way to it: the site's name in a board's address.
- **A request there is a card** ("The design system's cards", below).
- **The first change starts a draft.** What is typed on the board goes through `nxSiteSend(text, at)`: act or ask is read, a question of it is shown
  and answered here, and then every request goes through `nxSiteAsk(text, at)`, one after the other: `{ changed, why }`. With no draft it makes one,
  named from the request, and puts the same board under its address. Requests sent meanwhile go into the same draft. When none could be started
  the words are in the ask again; only a press starts one from nothing when the site's design system could not be read.
- **A request stays with the design it was sent on.** `at` (`nxSiteAt()`) says which that was; another one opened meanwhile, or the board left, gives
  the words back with the reason. A question about the site starts no draft. When no answer came to a start, the site's drafts are read for the
  one it may have made; not found, the board says it is not known, with "Look again".
- **A number is one that was counted.** Pages are counted only when the site's list of pages is whole (`pages.whole`); otherwise the board says
  how many were read, and a type the design system only names has no number. A read that failed, or came in part, is said on the standing line (`.nx-stand`) with "Try again", and never as "none".
- **A site that is not on Edge Delivery** has no server read: `nxPageFoundation()` reads the page that is open. A request starts nothing there.
- **Text and addresses** from the site are escaped, and an address is used only when `nxOwnPath(path)` answers it: a path of this site.
- **The drafts** are behind the arrow of the navigator's head (`nxSiteMenu(from)`), on every board; a draft's versions under "versions". What is followed, the design/
  folder, the push and the prompt for the developers are the first card of the panel's list there (`nxSiteCard`).
- **What the extension reads of the design system with the person's token comes first** (`designReady`): the board is drawn meanwhile and says it is reading
  (`NX.site.asking`), then the site is read again. Nothing is said of a token before that.
- **A page is loaded once** (`nxSrcPump`, `nxSrcLoad`): out of sight, six pages at a time, and the picture of each part that is on the board is taken from
  that one load as soon as the part stands still (`nxSrcStill`: its styles, fonts and images in view are there and its size does not move). A name that
  is a section's own style, not a block, is drawn as that section. After a refusal the site is asked for two at a time.
- **A board that is left keeps its frames** (`nxKeepSite`, `nxKeepPage`): they are moved, without a load, to a place out of sight and are put back on the way
  in. One older than a minute is drawn again behind what is shown. After a load of the page the pictures of last time are shown first, in a draft too
  (with the draft's CSS put in). A page's own frame is kept only while the changes on it are the same (`nxKeptSig`, `nxKeptOps`).
- **A page the site refuses in a frame** (429, 5xx) is loaded again after a pause, three times (`nxSrcLoad`, `nxSiteFrameIn`), keeping its turn, so a site that says no is
  asked for nothing more; the standing line says so, then "Try again". The same for a page's own frame on its board (`nxPageRefused`): what is
  asked there (`nxPageSlow()`) waits with its words until the page is in its frame.
- **State** is `NX.site`, made new at each mount; what answers later compares it. `nxSiteOff()` ends it, from `nxBoardLeave`.

## The design system's cards

What a request on the design system did is a card in the panel of the site's board, not a toast and no "last change". It is told from what the server
keeps with each version (`design/draft/says`: the request, what it was asked at, the values before and after, how far it reaches) and from what this
tab has sent; never from what is drawn. `NX.sys` holds both.

- **`nxSysCards()`** makes them, oldest first. Its id is `sys:<draft>:<version>`, or `sys:<key>` for a request with no version (on its way, refused,
  one that changed nothing); `nxMadeId` knows both. The round after drawing is its own request's work. "Fix the two" is the same card's next request, told
  after a load by how it begins (`NX_FIX`). A version nobody kept a say for has a card with its words and "Made before answers were kept.", only when
  the says were read; else "The answers could not be read. Read again" stands above the list.
- **`nxSysAsk(m, text, on)`** runs a request (today's rounds, `sysCompare` and all), `nxSysSet(m, { changes, note }, on)` a value set by hand. Both are
  reached through `nxSiteAsk`, one after the other. A value alone, typed at an item, never asks a model what it is: set at a token, a request with
  its own words at a value read from the CSS (`nxSysValue`).
- **"Reaches 4 pages"** is the server's sum, said only when every page of the site is known; else page types. The overlay names what its frames drew
  differently (`nxSysReach`), and says how many page types were not drawn yet.
- **"n need a look"** counts places, by what is found on the frames now that was not found before the change (`nxSysFound`, `nxSysLooks`): it goes as the
  finding goes. "Leave them" puts the offer away, not the count.
- **Back and forward** (`nxSysTurn`; ⌘Z and ⇧⌘Z on this board are `nxSysKey`): one more version of the draft, sent with the version this tab has (`base`). When
  somebody changed it since, nothing is brought back: the draft is drawn as it is and the card says so. Undo stands on the last change the draft
  holds, "Bring back the version before this" on an older one, with how many go with it (`nxSysLine`).
- **What did not go keeps its words on its card**, also over a load, and only a press sends it again. No answer: it is looked for in the draft's
  versions, and else said not to be known. What had not gone yet, behind another, is in the ask after a load.
- A piece that shows one of these cards elsewhere asks `nxSysAbout(on)` (the newest about an item, with its number) and `nxSysOpen(card)`.

`window.__slNext.system()` answers `{ draft, version, state, read, cards: [{ id, n, tag, requests, values, reach, look, looking, live, failed, on, undo, redo }] }`;
null on another board.

## Roll out, and save for the developers

Both are on the design's card (`nxSiteCard`), with a draft open. `NX.roll` holds, for each draft, what this tab has under way.

- **Roll out** (`nxRollOut`) draws the example page of each page type again with the design, `NX_ROLL_AT_ONCE` (two) at a time, each a call of
  `design/draft/migrate` and a draft kept with the design. The button counts what it will draw (`nxRollDue`): never a page that is approved, drawn
  for this version, or that may be on its way. What is there is read again before each page, so one approved or drawn meanwhile by somebody is left.
  Until the list is read (`NX.site.pagesIn`) there is no count and no button. Each call says the version it was asked for (`base`): when the draft moved
  on, what waits ends, the board is read again and the card says so. Nothing begins once the board is left; what waits is there for a press.
- **One page** (`nxMigrate(path)`): its own row, the page that is open ("Also this page"), a page from the navigator ("Show it in this design"), a page
  type's tool on the board. An approved one is asked about first, on its row: drawn again, its approval goes (`again` in the call; without it the server
  keeps a page that was approved while it was drawn). From the navigator a page drawn for this version is gone to (`nxRollGo`).
- **A row says how it stands** (`nxRollRows`: none, waiting, drawing, failed, draft, old, approved) from the server's list; one that failed says why and has
  "Try again". When no answer came it may still be drawn: "Look again" reads the list, and it is begun again only by a press. The same after a load
  in the middle (`keep`, `resumed`). What waited behind it is not begun.
- **Approve** on a page's frame (`nxSysApprove`) is of the page as it was seen (`at`), off while the page is drawn again, and says beside it that the developers get it as its type's example, once the design is saved for them.
- **Save for the developers** (`nxSysSave(id)`, the draft that is open) is today's push (`dsPush`): what is written, and the yes for it, are the extension's
  card's. It says the version on the board (`base`); when the draft moved on nothing is written, the board is read again and a second press saves.
  "Saved" is said only when the server's record of it came (`design/draft/pushed`, with the examples the plan held, so one approved since is said not to be in it); written and not recorded says that, and so does a write
  nobody answered for (`nxUnsaid`), by its branch. The state in the address and the
  card then compare the version saved with the draft's (`nxSaved`). The branch and the pull request stand behind "Details" (`nxSaveDetails`).
- **The prompt for the whole site** is behind its fold on the same card, with Copy (`nxPromptCopy`).

`window.__slNext.system()` has them too: `roll: [{ type, path, state }]`, `saved` (the version, or null) and `prompt`.

## Named designs, side by side

A draft is a design with a name. `?sl-system&sl-root=redesign` shows the site as it is and each design (`nxDesigns()`, the 24 newest), each the site's
home page drawn in that design's own CSS (`nxLooksRead`, read three at a time and kept by version in `NX.looks`). It is the site's board with other frames
(`NX.site.side`, `nxSideModel`): the bar, the panel, the ask and the navigator stay.

- **A click chooses** (`nxChoose`): that design is open, in this browser alone; requests go into it and are drawn in its frame. Nothing is saved, and
  nothing is asked of a model. A press on a card of the panel opens the card and leaves the choice as it is. The site as it is: none is chosen. "Open" goes to the design with every page type.
- **A change is looked for in the chosen design's frame alone** (`nxSysSnap`). On every board a frame counts as looked at only with its page in it,
  styles and blocks too, and the draft's CSS of the version asked about (`nxFrameIn`, `nxSysSeenIn`). A picture on its way into its frame and the
  page of a design just made are waited for, a few seconds (`nxFramesIn`). Not in by then, the request goes and the page is said not to have been
  looked at. A page drawn in the draft that could not be read has no frame: the site's own is not shown, or measured, in its place.
- **A name is text.** It is changed on the card (`nxName…`, `design/draft/rename`), with what was typed kept over a load and a refusal; it never
  becomes CSS, a class or an address. "Make another from this" copies the version that is open and gives the copy the next number.
- **One that could not be read** says so in its place, never the site's look under its name. Removing asks for a second press.
- The navigator's list "Redesign" (`nav:rows`, `'designs'`) opens them from every board.

## What a script of the page can call

`window.__sl…` holds what the tests read and press. With this interface, those of it that can save, change a draft or start a model's work do so in an
automated browser alone. An extension people get never puts them there (`packages/extension/ship.mjs`); where a site mounts the overlay itself they
are taken off after the load (`nxTestsOnly`, `navigator.webdriver`), which a script of that page can get round. A new one that acts goes in both lists.

**A control that takes something away** names it for the extension: `nxBtn(…, { rm })`, `nxRm(el, …)` (`data-sl-rm`). Without it the background refuses
the removal. A run started later than its press (a queue, the later runs of "Do these") is kept with `nxPressKept(words)` as it is asked. Stardust's own look at
a change needs none, in its own words only (`LOOK_WORDS`, acts.mjs). "Reset this page" names itself (`reset`), and new pages not saved yet are kept the week.

## The site's signals, and its work in progress

On the site's board D, or "Usage Data", opens the panel's face with what files and audits said of the site (`define/actions` with `site: true`), each
an action to tick. Nothing is read of it before, and nothing there calls a model but "Read what the files say", at a press (`findings/attachments`, `site: true`).

- **The selected action marks its place** (`nxSiteSpot`): the block's frame, the page type's, or the item of the first card it names, else that card.
  Only while the face is open.
- **"Do these" does one place at a time** (`nxSiteFirst`, `nxSiteDo`): all that is for the design system goes as one request through `nxSiteAsk`; else a
  block's board is opened and the request made there; else the page is gone into with the words in its ask, sent by a press there. What is ticked for
  another place stays ticked, also over a load. A page Stardust does not know of is asked about first. The design system's go into the design that was open at the press; another
  one opened meanwhile, nothing is started and the ticks stay.
- **"Asked for before" is said of what was sent** (`nxSiteKept`): `define/do` with `hold: true` keeps nothing as chosen; `define/decide` with
  `chosen` does, once the request went. Words that wait in a page's ask are remembered in the tab (`sl:nx-asked`) and count at the press there
  (`nxSiteSent`), when they are still in what is sent.
- **What a file or an audit says is text**: escaped here, and data to the model.
- **"n not saved"** ("All saved" when nothing is) is the boards' switch: every row of `site/progress`, those with a frame lit by the same marks (`nxSiteProg`). One page drawn in two
  designs is two rows, each opening its own design. The navigator's count is
  the list's length; when it could not be read it says so. A row with no frame goes to where the thing was made.

## The navigator, and a block in place

**Several at once.** ⌘-click (Ctrl on Windows) on a block or a page type takes one more, or takes it off; Shift-click takes every row up to it (`nxSomePress`). They stand
side by side on the site's board, from whichever board they were chosen (`NX.site.some`, in the address as `sl-some`); the board's other frames are parked out of sight, not thrown
away. "Put together" sets the chosen blocks one under the other in one frame. On a page's board the rows of its frames bring those frames into view together.

One panel at the left of every board, `nxNav()` (`CV.nav`): the site in lists, an area each: Blocks, Page types, Foundations, then In progress and Signals. The
same on the site's board, a page's and a block's; on the last two Blocks is told apart in "On this page" and "Not on this page" (two lists, `here` and
`blocks`, drawn as one area), and no block is listed twice. Not at full size.

- **It opens and shuts by its button and ⌘\\ only**, and comes back as it was left (`sl:nx-nav`, one key for every board). What it lists is read when it
  is first open, once for a document, and again when something says it changed (`CV.navReload`).
- **What it says is `nxNavModel()`**: lists of rows with a kind. A count is one the server gave: "30 or more" where the count stops, "at least" when the
  site's list of pages is not whole, "On the 100 pages read" under blocks and page types then. What could not be read says so in its own list.
  A list of your own is a part on `nav:rows`, what its rows do one on `nav:press`; for a row that is a link of a known kind nothing else is needed.
- **The field** narrows every list; pages are looked for on the server (`site/pages`), 250 ms after the last key. A page Stardust did not read is found too,
  marked "not read". Every address is a path of this site (`nxOwnPath`).
- **A press**: a block, `nxBlockOpen(name)`; a page type, its example page on its own board (`nxNavPage`; as found, also from a draft); a foundation, `nxToPlace({ group })` or
  `{ item }`: the site's board, gone to in place, and then to that group of the first card (`nxFdZoom`), as large as it fits and never under full size. While the site is
  still read the card may be drawn again: the board stays on the group until the person moves it (`nxFdStay`). A page, by a load.

A block's board (`?sl-component=<block>`, `?sl-new-block`) is put over the page, or in place of the board that is up, with no load.

- **`nxBlockOpen(name, { at, thread })`** answers a promise of true or false; `''` is a new block. On a block's board it is `cvSwitch`. It is the way from the
  navigator, the site's frame (Open, or two presses), a card's more, "Reached from here" behind the panel's title, and the crumbs. A click with a
  key held on a link is the browser's. `nxBlockFollow()` makes the view agree with the address on Back and Forward; `nxBlockOff()` ends what a block's
  board has of its own, from `nxBoardLeave()`.
- **A request for a block, sent on a page**, goes there and is sent there once: `nxBlockAsk(name, text, refs)`. The press was the person's. The board that did
  not open, or was left on the way, gives the words back; a load on the way too: they are in the ask again, not sent.
- **An address starts nothing.** Its words are read by parsing (`nxInAddress()`: the query and what follows `#`), whatever their order or how their names are
  written; `sl-ask` goes to the ask, unsent, and `sl-ask`, `sl-n` and `sl-out` leave the address. `sl-new-block` alone stays: it is the board's address.
- **A new block has a comment of its own** (`nxNewThread`): what is said on its board goes there, also while it is made (`nxMadeBy`), and a block made in another
  comment does not take the board (`nxNotHere`).
- **A run that ends when another board is up** is not looked at there: its card says so (`nxNotLooked`).
- **A request for the design system, sent on a page**, asks first (`nxToSite`): "Open the site", or "Change this page only", and says into which draft it would go, or that it starts
  one.
- **Details** (`nxBlockDetails()`, ⌘.) is a face of the panel: today's properties (`cvPropsHtml`), a variant picked from its list.

`window.__slNext.nav()` answers `{ open, data, reading, lit, rows: [{ group, label, count }] }`; a row with no label is a list's title. Null without a board.

## How text reads

- A row of the first card opens in its place (`nxReadsHtml`, `NX.site.reads`): both colours, how the text reads while they are chosen, where
  each is written. `foundation.mjs` says where (`contrast[].fgOf`, `bgOf`: the rules that give it; `path`, its token, only when nothing else uses
  it). "Change it" is one change by hand (`nxSiteAsk` with `set`): the token, or a token of its own and overrides of those rules. No model.
- Before the first change the card, the open row and the ask say that it goes into a draft of this design (`nxFdWhere`, `nxNewDraft`).
- An override acts as if the site's rule were edited where it stands (`tiedAfter`): the site's later rules of the same weight, on what may be the
  same element, are put after it as they were. A text colour for every button leaves the second kind of button its own.

## Two ways of a new block

A new block asked for alone is made twice at once, for the person to pick one (`nxTwin…`). The same words go to two runs, each in a comment of
its own; both comments hold the pair, `twin: { set, n }`, and so does each block made in them. The second run is told to go another way
(`TWIN_SAYS`, handlers.mjs); a name both think of is given to the later one with a number (`apart`, block.mjs).

- On the board: two frames from the start. The one that lands first has the board, the other is beside it, under the name it plans (`nxTwinPlan`): never a look of the first. "Use this one" (`block/pick`) puts the
  picked one first and marks both; the other stays as its alternative, and can be picked later. An alternative is not offered to a new page, a
  variant or the navigator.
- "Two ways" in the ask turns it off, for good (`sl:nx-one-way`); it shows on the board of a new block, before the request.
- Each way is drawn when it is made, its own run going on and the other still being made.
- The run is given what the page and the site say (`site-about.mjs`), and every value of a custom property with its window size (`site-css.mjs`).
  The same block sent again is not made twice; an attempt that left nothing keeps its reason in the server's log and on its thread
  (`refused`, the last ten).
- The card says what the drawing cannot (`nxRestHtml`): how to see a part that shows only after a click or on hover (`proposal.opens`, with
  "Show it", which clicks that control in the frame), and what the sample content leaves to fill in (`proposal.fill`).
- One only: words that hold a count, a question, and a block a page's comment asks for, which is made for a place on that page.

## From a block's looks to the page

**What is selected is what a request means.** With a part selected, "3 variants" is of the block it is in, on that block's board, with the part told to
who makes them (`intake.mjs` `variantsOf`, `variantsAct`). Of the page only when the words speak of the page. A part in no block has no board: its
variants are of the page and change that part alone, and the card says so.

**"Make page variants with these"** stands on a finished card that made looks, on the board of a block that is on this page (`nxLooksFor`,
`nxLooksGo`). It opens the page's board and starts a run with one variant for each look. `variants/make` takes them by their nodes (`looks:
['look:<block>:<class>']`); `looksGiven` puts copies in the run's own thread (`given: true`), so its variants use them, and they are drawn, checked and
saved, as looks the run made. The board's own stay as they are. A look that is gone: 409, nothing is made. The run is told to keep the rest of the page.

## A board's conversation

What was made from the page (variants, a changed page, a new page) is in the panel of the page, at full size and on every board: one card for
each request, with the page's other cards, in one order and one sequence of numbers. There is no run panel and no "Why this variant".

- **A run's card** is told from its thread (`S.runs`, or the page's own for a new page) and its set, by `nxRunCards()`, `nxRunSee(c)`, `nxRunCard(c)`. Its id
  is `run:<thread>`, or `run:<group>` for the runs one "Do these" started (`variants.group`, sent with each). Such an id is no comment's: ask
  `nxMadeId(id)` before looking for one in `S.threads`. The drafts of a run whose thread is not here (shared by someone) have a card on the board, with no number.
- **A run under way here** is `NX.run.live`, a record of what it said; by its thread's id once it has one. `pvRunPanel` gives the run its `say`
  (`nxRunSay`), so today's sentences are the card's lines, word for word; `nxRunLines(t, set)` makes the same ones from the thread after a load. It ends in
  `nxRan`. A number in it is a thing the run said or drew. A run that never reached the server has no thread: `NX.runUnsent`, kept for the tab.
- **A run going on the server** and not here (begun before a load, elsewhere, or its stream broke) is shown as going and asked for every 4 seconds until it
  ended (`nxGoing`, `nxRunFollow`). Marked going with nothing heard of it for ten minutes (`nxSilent`: from its last line, not from its start), it is
  asked for once more, then says so with "Look again" (`nxRunLook`): whether it goes, and whether anything was made, is not known.
- **"Send again"** is there only where this tab still has the request as it was sent, and for one run (`nxRunAsWas`); else its words come back.
- **A card that cannot be drawn** keeps what it last showed (`nxCardSafe`, `console.warn`) and takes nothing else with it.
- **Two requests**: `nxRunWait(kind, args)` puts the second in line (`NX.runWait`; the comments' own line is `NX.wait`). It starts when the first has ended
  (`nxRunNext`), keeps the frame it was for, and says so when that frame is gone. After a load each is held until a person presses Send; when the
  board is taken down the words go back to the ask. "Do these" does not wait: `pvRun` with `these: true`.
- **A frame and its card**: `nxFrameCard(id)` (`{ card, far }`), `nxFramesOf(card)`, `nxFrameNumber(id)`. On a page's board it is the run's card; on a block's, the comment
  whose change made the look or the block, or a card that says on which page it was asked for (`far:<change>`). Selecting a frame opens
  its card only while the panel is open.
- **What a run could not do** (`nxMissed`) is in its card after a load too: its lines are kept in this browser, by thread, the last twenty runs (`sl:nx-missed`).
- **The one action of a frame** in words: `nxFrameAct(n)` gives `{ words, run, quiet }` or null, by the same rules as its tool (`bdWhyNot`); it ends in `bdAct`. A
  piece with an action of its own for a kind of frame adds it there. At full size the card's action is "Open the draft".
- **A correction stays the same look.** A request with a look selected goes on in the card that made it (`nxLookCard`), at that look's reach; the server keeps its class
  (`make_look` of the look the request is about revises it, whichever thread made it). Another look is made only when another is asked for. Compare shows it as it was
  before the last request (`nxLookWas`). The frame selected and the open card are always the same thing (`nxOpen`, `nxFreshIn`).
- **GitHub is connected in one way, wherever it is missed** (`tokenFix`, `nxConnected`): the button "Connect GitHub" on the toolbar's state, on a save that wants a token
  (`nxTokenWay`, `nxTokenGo`), on the site's board and on the card of what was made without the site's design system (`nxNoDesignHtml`: one gold line; a comment's entry
  marked `designUnread`, or a run's line that names the token). It asks the extension with `{ github: 'here' }`: a build whose plugin has a window for it (`connectGithub`)
  shows it over the page, for the repository of the tab's address, and answers `connected`; the card then says "GitHub connected" and offers "Make them again with it". Any
  other extension opens its options at their GitHub part, and what is asked is read again when the person comes back to the tab.
- **Of the two ways of a new block none is saved unasked** (`nxVersTwins`): Versions asks which one, and a save waits; the other one is in no version.
- **A save's lines are short** (`nxSaveWhat`): a part and what was changed of it, no values.
- In the card of a draft at full size "Connect GitHub" is the filled button until it is pressed, then "Save again" is.
- **"Replace <the look it was made from>"** (`nxReplaces`, `nxReplace`, `elements/replace`): on a look made from another look of this page, among its frame's tools and on its
  card. One change that holds what both did takes the place of both: the first keeps its class, name, place and number, the other is off the board, Undo brings both back.
  Not offered where a third look is made from the one that would go.
- **A save is told on the card**: `nxSaving(key, frame, run, { dest, name, code })` around it, `nxSayFor(key)` for its lines ("Versions and saving"). `nxFrameSay(id, words)`: one line about a frame that something was refused for.
- **`nxNote(at, words, { ms, ok, stay, copy })`** (`kit.note`; `stay` and `copy`: "Versions and saving"): one line (`ok`: of something done, not refused) beside an element, a frame, the toolbar (`'bar'`) or a point, gone by itself and at Escape; one at a
  time. `nxRunAssumed(list)` puts what was assumed on the card of the request just sent, false when there is none.
- **The name row of a frame** is `nxLabel(el, n)`: the card's number, the name, a grey word for what it is (`nxWhat`), how it stands.
- **n not saved** (`NX.prog`, `where:switch`): what is not saved where one stands, and what was saved lately. The list and what is lit are one
  thing, `nxProgress()`: `rows` and `marks` (by frame, or by card at full size). What the page holds is known here (`nxUnsaved()`: a change on, or held by the Unsaved
  entry, that no version has as it is now); the rest is `site/progress`'s to say. A draft of the page with no frame is counted: "4 drafts set aside". Asked for when it is switched on, when one goes elsewhere and
  after a save, and when drafts come or go, never on a timer. Not read: it says so, and never "Everything is saved".

`window.__slNext.board()` answers `{ sel, frames: [{ id, name, what, state, n, card, mark }] }`; `run(threadId)` `{ id, live, going, lines, lists, first, action }` or
null (`'live'`: the one under way); `waiting()`; `progress()` `{ on, state, unsaved, saved, other, partial }`.

## Versions and saving

A save in Stardust and a save to the site are two acts. "Saved" alone is Stardust's own. What reaches others has a verb for each place it goes:
"Save to the site", "Save for the developers", "Keep as the page"; paths and branches are behind "Details".

- **The plan of a save** (`sitePlan`, with the switch on) is made as the page was. Each change is planned on the page as it found it: the site with
  the changes under it on and none above. What the changes did is undone by their journals and put back node by node, so no script runs twice, no
  control is pressed, and the page is the same after it, also when an op throws. Where the page is not as the version has it (a change since, a
  slider moved, one switched off), everything from the lowest change that differs up is taken off by the journals, the version's own put on in its
  order for the plan alone, and the page put back node by node. An op that cannot be written is left, with why, and what rests on it is left too:
  `plan.left` has one sentence for each change that is not whole, with no selector; `NX.planned` says it op by op.
- **What is written is tried** (`nxPlanTried`, for a version): when something is left, or a behaviour is in it, the plan is put on the page with
  nothing else on, as the site will do it, and each op and rule has to find the parts it had on the screen. One that finds others is told anew by its
  block's mark or by the way from there; when it cannot be, it is left and said. The nodes a change made are told by its id, the op and their number
  (`NX_MADE`), so one made again is known.
- **A behaviour in a plan** never runs: what it did is in its change's journal (`rec.nx.runs`, and what its selectors found, `rec.nx.asks`) and is
  done again by hand (`nxDoByHand`). On the site it runs once, with the first block of its name; when a change it comes after is for a later one, the
  op says which (`only`) and it runs with that. In a version of before it is done again as it was
  when the page showed that version (`NX.o.shown`, below). After a load that is not known: what it did counts only when it always found the same
  (`NX.o.did`) and its work is still there, else it is left and said, and so is all that is for the blocks it names.
- **What the page showed is remembered** (`nxShownNow`, `NX.o.shown`): for each set of changes that was on, the order they lay in and what each
  did. A version of before is planned by it; shown in more than one way, only what is written the same by all of them is written. Of the many states
  a slider passes the oldest are forgotten, those of a version never.
- **An op is written in parts** when it has to be: attributes over several blocks, a part for each block; several pictures, each its own image; a
  rule inside a rule, unfolded with the same weight (`nxUnfold`). What of it has no part to be written in is left as "a part of …" (`part` in
  `planned()`). A picture replaced twice keeps what the first said of it (its `alt`). Rules keep the order in which the page weighs them.
- **Like blocks, and blocks placed**: a change on one block is written for that one only, also when a like block was placed later: by its mark
  (`only`). A placed block has its mark in its own html, `sl-mark-<change>-<op>`, when a change is on it. Placed blocks are in the order of the page,
  each beside a section of the document in its new order (as `placeBlocks` reads it), and the pictures are counted with them there. What stands in a
  block that a change put in as markup (a copy) is left, said: the site does not decorate it.
- **`nxVersions()`**: the versions card, 460 px, over the toolbar. It is drawn again in place, a row at a time (`nxVersDraw`), so a name being typed,
  the cursor and the place in the list stay. The add-ons' hooks (`versionSub`, `versionRow`, `versionsMenu`) are today's; `versionRow` is asked for
  the open version only, whose row has the acts. Presses are the person's own.
- **`nxVersNote(at, words, { copy, look })`**: what did not work, in the card, under a version's row (its id; `''` the page as designed) or at its
  head (null). With the card closed it stands at "Versions" on the toolbar, and in the card when it is opened next.
- **`nxSaveSays(kind, { view | items })`** (`kit.says`): what is in a save, `[{ name, what }]`, for the plan's `says`. A version: a line for each part
  with a change in it, with the values the version keeps. Another kind: `items`, clipped.
- **`nxSaveDetails(lines, id)`**: the fold "Details", for a card that `render()` draws. **`nxSavedSay(dest, name)`**: the passing line, "✓ Saved to
  the site: name" (`'site'`, `'developers'`, `'page'`).
- **`nxSetup(key, { html, tip, button, run, again })`**, `nxSetupOff(key)`: what has to be put right, on the toolbar's line until it is. The keys,
  what blocks most first: `server`, `signin`, `who`, `access`, `github`, `usage`. `tip`: the whole sentence. `again`: a press met it once more.
  `nxSignInState(words)` is the state of a save that found no sign-in; the versions card asks for it too, and takes it off when nothing is
  unsaved any more (`nxSignInAsk`). `github` ends when the design system is read, also on the way back from the options (`nxTokenBack`).
- **A note that stays** (`nxNote(at, words, { stay: true })`): beside its control until that is pressed again, or is not there any more; it goes
  along with a part of the page and with a frame, and can be closed. `at` may be a place of the toolbar (`'mark'`, `'versions'`). `copy`: an address
  to copy by hand, selected. With no control on the screen it is said at the top of the window.
- **A board's saves**: `NX_SAVE` has the three verbs, `site`, `developers` and `page`, each with who it reaches and what is said when it did not go;
  `nxSaveTo(n)` is where a frame's save goes. The frame's card says who it reaches, above its button, before the press; the extension's card then
  asks in the same sentences (a deployment's own card may hold them in a file of its own: a test there keeps the two equal).
- **`nxSaving(key, on, run, { dest, name, code })`** goes around every one of them. `key`: the run's thread, or the frame of a block's board. `run`
  gives back what was written with `kept: true` when the server's answer has it on record. Only then is it "Saved". Written with no record: "We
  could not tell if it was saved", with "Look again", which reads the record. No answer: the same. Refused: what did not happen, why, and
  "Nothing was written." only when that is known (`nxNoSave(dest, why, sure)`); its button is "Save again". A no in the extension's card ends it
  with no word. Where the frame's card is not what is seen (closed, another frame, another face), the end of a save is a note beside the frame.
- **"Saved" speaks of what was sent.** What is on the board is noted as it is read (`nxReadNow()`, given to `run` and sent as `ago` with
  `block/written`), after a slider just moved is kept: a change made while the extension asks is not saved. A draft made again meanwhile is not
  written (`nxNewer`), and nothing is saved while Stardust still works on it (`nxSaveHeld`). A save of code is on record when the server counts
  every change of it (`saved`, `nxTellCode`). "Look again" tells the server once more before it reads (`tell`).
- **Half a save** says which: `NX_UNASKED` (written, with no pull request; not saved, so it can be saved again), `NX_DARK` (written, with no
  preview: the draft keeps `preview: false`, and its label says so after a load too).
- **On a block's board** a frame is saved when `site/progress` has it so, or when this page saved it as it is now (`nxStateOf(n)`): its label, its
  card and "n not saved" read the same thing. A direction or a new block whose code was saved is on record as such: `block/written` takes
  `made`, its name. A look, or a change of the block: the window that draws it on the pages first (`nxCodeWindow`), its button the verb.
- **At full size on a draft** "Versions" is that draft's save (`nxDraftSave`): the extension's card asks. With no extension a card there asks first
  (`nxDraftCard`), and nothing goes before its button is pressed.
- **`nxBarSay(html, ms, short)`**: `short` is said where the whole does not fit the line.
- What still is a toast: a passing confirmation that needs no place afterwards (a copy made, a reference kept or removed with its Undo, a thing
  taken off a board, a name taken).

`window.__slNext.versions()` answers `{ open, head, acts, note, rows: [{ id, name, sub, on, acts }] }`; `setup()` `{ key, words, tip, button }` or
null; `notes()`; `toasts()`, every one raised since the page loaded; `says(id)`; `planned()`.

## The functions the pieces share

Each exists, and does today's thing until the piece that owns it is in. It stands under that piece's line; the owner deletes it as it adds
the real one (two functions of one name do not fail in this file: the later wins; `one-name.test.mjs` does).

| | Whose | Until then |
|---|---|---|
| `nxMove(m)` | 8d | says it is not here yet, false |

`nxThreadOf(el)`, `nxUndoCard(t)`, `nxPanelOpen(why)`, `nxPanelClose(why)`, `nxPanelToggle(why)`, `nxTell`, `nxFail`, `nxWhere()` and
`nxGone(words, { button, run })` are real, and so are the toolbar's ("The toolbar"), `nxSiteMount(draft)`, `nxBlockOpen(name, o)`, `nxGoPage(path, { board })` (a path of this site only, else false), `nxStepOut(o)`, `nxStepIn(id)`, `nxStepsIn(n)`, `nxWhenUp(run, words)`, `nxNote`, `nxUnsaved()`, `nxSayFor(threadId)`,
`nxFrameAct(n)`, `nxLabel(el, n)`, `nxMigrate(path)` and `nxSysSave(id)`. A part of `window.__slNext` that is not built
answers null (`move()`…). `nxUndo()`, `nxRedo()`, `nxTurn(fn)` are real ("One line of undo"). `nxSigOpen(from)` is real too ("How the page is used").

## The sections

| Section | Holds | Since |
|---|---|---|
| next: the ground | `NX`, `window.__slNext`, `nxTheme`, `NX_CSS`, `NX_PAGE_CSS`, `nxPageCss`, `nxCss`, `nxRefused`, `nxKeepAsk` | step 0 |
| next: the one ask | `NX.ask`, `NX_ASK_CSS`, `nxAsk…`, `nxPathPlace`, `window.__slNext.ask` | step 1 |
| next: the card and the panel | `NX.panel`, `NX.q`, `NX.wait`, `NX.fail`, `NX.cmp`, `NX_CARD_CSS`, `nxCard`, `nxPanel…`, `nxMarks`, `nxTell`, `nxFail`, `window.__slNext.panel`, `.marks` | step 2 |
| next: the toolbar | `NX.bar`, `NX_PLACES`, `NX_BAR_CSS`, `nxBar…`, `nxStanding`, `nxChanged`, `nxDock…`, `nxMenuOn`, `nxMenuOff`, `nxPerson…`, `nxMarkMenu`, `nxKeyCard`, `window.__slNext.bar` | step 3 |
| next: the first time | `NX.first`, `NX_FIRST_CSS`, `NX_GUIDE`, `NX_ARMS`, `nxStar`, `nxPointAtStart`, `nxFirst…`, `nxGuide…`, `nxNameKeep`, `window.__slNext.first` | step 3, "Get started" |
| next: where you are | `NX.where`, `NX_WHERE_CSS`, `NX_WHERE_PAGE_CSS`, `nxWhere`, `nxAddress`, `nxSiteName`, `nxChip…`, `nxAt`, `nxGone`, `nxToBoard`, `window.__slNext.where` | step 5 |
| next: stepping out and in | `NX.step`, `NX.moving`, `NX_STEP_CSS`, `NX_STEP_PAGE_CSS`, `nxStepOut`, `nxStepIn`, `nxStepsIn`, `nxBoardLeave`, `nxWhenUp`, `nxFollow`, `nxZoom`, `nxAskOut`, `window.__slNext.moving` | step 5 |
| next: a draft at full size | `NX.draft`, `NX_DRAFT_SAYS`, `NX_AT_DRAFT`, `nxDraftIn`, `nxDraftShow`, `nxDraftOpen`, `nxDraftAway`, `nxDraftOut`, `nxDraftFollow`, `nxDraftSend`, `nxDraftNo`, `nxDraftOf`, `nxDraftWord`, `nxDraftAsked`, `nxDraftRead`, `nxDraftLeft`, `nxComments`, `nxReading`, `nxReads`, `NX.reads`, `window.__slNext.draft` | step 5 |
| next: just ask | `NX.moved`, `NX.ran`, `NX.which`, `NX.aim`, `NX.guide`, `NX_MOVES`, `NX_VIEWS`, `nxPageIndex`, `nxRouteMore`, `nxMove…`, `nxFoundAt`, `nxPartChosen`, `nxChosen…`, `nxAim…`, `nxWhich`, `nxCandidates`, `nxNotThis`, `nxRePart`, `nxAskAnswer`, `nxAns…`, `nxTalkClick`, `nxGoPage`, `nxOwnPath`, `NX.left`, `nxLetGo`, `nxPartsSet`, `nxStillAt`, `nxChoseAt`, `window.__slNext.moves`, `.moveNames`, `.move`, `.index` | step 8 |
| next: the site | `NX.site`, `NX.siteCard`, `NX_SITE_CSS`, `NX_SITE_PAGE_CSS`, `nxSite…`, `nxFd…`, `nxPageFoundation`, `nxDraftStart`, `nxNoBoard`, `nxOdd`, `window.__slNext.site` | step 9 |
| next: the navigator, a block in place | `NX.nav`, `NX_NAV_CSS`, `NX_NAV_PAGE_CSS`, `nxNav…`, `nxToPlace`, `nxBlock…`, `nxInAddress`, `nxNewThread`, `nxOurPress`, `nxTodoOpen`, `nxReached`, `nxToSite`, `window.__slNext.nav` | step 9 |
| next: the design system's cards | `NX.sys`, `NX_FIX`, `NX_SYS_CSS`, `NX_SYS_PAGE_CSS`, `nxSys…`, `nxCovLines`, `window.__slNext.system` | step 10 |
| next: roll out, and save for the developers | `NX.roll`, `NX_ROLL_AT_ONCE`, `NX_ROLL_CSS`, `NX_ROLL_PAGE_CSS`, `nxRoll…`, `nxMigrate`, `nxSysApprove`, `nxSaved`, `nxSysSave`, `nxSaveHtml`, `nxSysPrompt`, `nxPromptCopy`, `nxNoMig` | step 10 |
| next: named designs | `NX.looks`, `NX.site.side`, `nxDesigns`, `nxLooksRead`, `nxSide…`, `nxChoose`, `nxName…`, `nxDesignAnother`, `nxDraftDrop` | step 10 |
| next: the site's signals, and its work in progress | `NX.sig.site`, `NX_SITE`, `nxSiteSeen`, `nxSiteFile…`, `nxSiteFirst`, `nxSiteDo`, `nxSiteSpot`, `nxSiteMarks`, `nxSiteProg…`, `nxSiteSig…` | step 9 |
| next: a board's saves | `NX_SAVE`, `NX_NO_RECORD`, `NX_SAVES_CSS`, `NX.savedNow`, `NX.codeOn`, `NX.saveAsks`, `nxSaveTo`, `nxSaveKey`, `nxNoSave`, `nxUntold`, `nxVarSays`, `nxIn…`, `nxWhereLines`, `nxSaid…`, `nxSaved…`, `nxStateOf`, `NX_UNASKED`, `NX_DARK`, `NX_NOT_SEEN`, `NX_NEWER`, `nxDark`, `nxSentence`, `nxKeepAll`, `nxReadNow`, `nxAgo`, `nxTellCode`, `nxNewer…`, `nxPageAt`, `nxSaveHeld`, `nxSaveOther`, `nxRunCode`, `nxCardShows`, `nxSaveDraft`, `nxBlockSave`, `nxMadeSave`, `nxCode…`, `nxDraft…` (the save of one at full size) | step 11 |
| next: versions and saving | `NX_MADE`, `NX.o.did`, `nxDid…`, `nxDoByHand`, `nxFoundOther`, `nxWorkGone`, `NX.vers`, `NX.notes`, `NX.refSaid`, `NX.plan`, `NX.planned`, `NX_PLAN_LEFT`, `NX_SETUP`, `NX_SAVED`, `NX_VERS_CSS`, `nxPlan…`, `nxStill`, `nxPlaced`, `nxLeft…`, `nxVers…`, `nxSave…`, `nxSetup…`, `nxSignInState`, `nxSignInAsk`, `nxTokenBack`, `nxUnfold`, `nxWhoState`, `nxNoServer`, `nxDesignState`, `nxUsageState`, `nxRefTile`, `nxRefSay`, `nxGalSay`, `nxModelSaid`, `nxMarkSay`, `nxWarn`; `window.__slNext.versions`, `.setup`, `.notes`, `.toasts`, `.says`, `.planned` | step 11 |
| next: a board's conversation | `NX.run`, `NX.runWait`, `NX.runSaid`, `NX.prog`, `NX.hint`, `NX_RUN_CSS`, `NX_RUN_PAGE_CSS`, `nxRun…`, `nxFrame…`, `nxNote`, `nxLabel`, `nxProg…`, `window.__slNext.board`, `.run`, `.waiting`, `.progress` | step 6 |
| next: the signals | `NX.sig`, `NX_SIG_CSS`, `NX_SIG_MARKS_CSS`, `nxSig…`, `nxAct…`, `nxDoThese`, `nxSources`, `nxSkills`, `nxLook…`, the drawings, `window.__slNext.signals` | step 7 |
| next: the signals on boards | `nxSigHere`, `nxSigWhere`, `nxSigFlow`, `nxSigFit`, `nxSigShelf`, `nxSigQuiet`, `nxSigBars`, `nxBlockRead`, `nxBlockSeen`, `nxBlockDo`, `NX.sig.blocks`, `NX.sig.shelf` | step 7 |
| next: the order of changes | `nxOrder(ids, fn)`, `nxSorted(list, idOf)`, the journal of a change (`rec.nx`), what the seams below call | step 4 |
| next: more to tune | `NX_MORE`, `NX_CHOICES`, `nxMore…` (the card's menu is `nxMore` alone), `nxChoice…`, `nxSides`, `window.__slNext.more` | step 4 |
| next: the quick edit | `nxQuick…`, `NX.quick`, `window.__slNext.quick` | step 4 |
| next: by hand | `nxSpot`, `nxTuned`, `nxTuners…`, `nxSliders`, `nxTunerHot`, `nxHand…`, `nxHolder`, `nxPicDrop`, `NX.drops`, `window.__slNext.tuners` | step 4 |
| next: one line of undo | `NX.line`, `NX.redo`, `NX.known`, `NX.owed`, `NX_LINE`, `nxStep…`, `nxUndo`, `nxRedo`, `nxUndoCard`, `nxLine…`, `nxPageState`, `nxShow`, `nxAsSaved`, `nxTurn`, `window.__slNext.line`, `.undo`, `.redo` | step 4 |

## The seams

| Where | What it does | Since |
|---|---|---|
| `start(O)`, beside `MODE` | `const NEXT = …`; `nxOn`, `nxSeam`, `nxEach`, `nxPress`, `nxByHand` ("The shared seams") | step 0, step 1 |
| the `start` event | `ui: 'next'`, sent only when it is on | step 0 |
| `fit` | the host is not marked as a phone's | step 0 |
| `setTheme` | `data-ui`, the classes on `<html>`, the theme's class | step 0 |
| where the save card is framed | `&ui=next` | step 0 |
| `canvasMount` | `#sl-nx-css` | step 0 |
| `addonKit` | `next: NEXT` | step 0 |
| `boot`, as `identify` answers | start again when the server says no; `forwardedNo` keeps the refusal's `off` for it | step 0 |
| `keepUi` (as the page goes away) | nothing more is put away on that second start: `nxRefused` has done it | step 0 |
| `window.__stardustLive` | `ui` | step 0 |
| `render`, `xrDismiss`, `xrAskBarScope`, `bdSelect` | the ask follows (`nxAskTick`) | step 1 |
| `xrAskBar`; `bdAct`'s Ask and the Ask menu's choice | `nxAskFocus`: the cursor in the ask; a frame's Ask closes the open card first | step 1 |
| `xrPin`, `xrLevel`; `onClick`, with shift | `nxAskAt`, `nxAskLevel`; `nxAskAdd` | step 1 |
| `xrHover` | `nxHover`: the shape of a selected part, in blue (`nxRimOf`) | step 1 |
| the presses that let a part go (`pointerdown`, `dblclick`) | not one in the ask (`nxAskKeep`) | step 1 |
| `askHere`; `xrAct`, a new page | `nxAskHere`; `nxAskForm` | step 1 |
| `fsugLoad` | no suggested requests asked for | step 1 |
| `inTuner` | ⌘Z in an empty ask is the sliders' | step 1 |
| `keepUi`, `resume` | the words not sent (`ask`) | step 1 |
| `render`; `placeCards` | `nxRender` in place of the column; `nxPlace`: the panel under the card of a run | step 2 |
| `scopeMarks` | no corners of the open comment: the tag marks it | step 2 |
| `.cmt`; `setCm('comments')`; Select or Comments going off | the panel opens or closes; an open card stays | step 2 |
| `captureScreen` | the panel is one of ours in the picture; a piece inside another is not named twice (`nxDrawn`) | step 2 |
| `newThread`, `attachToggle`, `drop` | the cursor goes to the ask (`nxAskPut`) | step 2 |
| `xrName`, `xrSelect` | a part's name as its tag says it (`nxNameOf`) | step 2 |
| `saveDraft` | the comment's new id reaches what `NX` keeps by id (`nxRenamed`) | step 2 |
| `reply`: sent; its steps; its error; its answer applied; its end | `nxSent`; the card's work; `nxTell`; `nxSnap`, `nxValues`; no toast, `nxDrain` | step 2 |
| `followRun`; `verify`'s repair | `nxFollowed`, `nxDrain`; `nxSnap`, `nxValues` | step 2 |
| `use`, `setShown`, `tnKeep`, `deleteThread`, `verify`: a no from the server | `nxTell` in place of the toast | step 2 |
| `optelStatus`, `optelRun`, `analyse` | `nxSigToggle`, `nxSigOpen`: no card, no read by itself | step 7 |
| `pvActs`, `pvActsDraw`, `pvDoThese`, `pvData` | `nxActs`, `nxActsDraw`, `nxDoThese`, `nxSigQuiet`; `pvActsSplit` asks nothing for a block's; `pvStart` keeps the list and its ticks | step 7 |
| `paintPage`; `onDevice` | no section is tinted; a window that changes size reads nothing | step 7 |
| `pvInstallDraw`, `pvKnow` | in the panel's screens; after a key is given `nxSigRead` | step 7 |
| `typing` | a box that is ticked takes no letters: D and C go on | step 7 |
| `toolAct`; `memAsk` | the card says it (`nxToolSay`); the question on taste is a card of the panel's (`nxNotKept`) | step 2 |
| `slKeyFree` | a waiting question leaves the single keys free | step 2 |
| `pvMount` | the page's name (`nxPageName`); the page hidden (`nxPageHide`), the board's promise kept (`nxMounting`) | step 5 |
| `CV_PAGE_CSS`; `cvNoConsent` | the rules that take the page away are not for a page hidden softly (`sl-nx-pg`); a consent manager is hidden by the style alone | step 5 |
| `checkChange`, `verify` | a page under its board is not looked at (`nxUnder`) | step 5 |
| `pvTurn` | the end of a frame's turn is on the frame (`_slTurnEnd`); no difference by itself | step 5 |
| `pvStart` | the page is not scrolled; what the board was opened to do goes through `nxWhenUp` | step 5 |
| `npStart`; `xrAct` and `ACT_CHANGED_PAGE`, their `pvHandTo` | `nxNewPage`; the files and the parts go along | step 5 |
| the menu's "The page's board" | `nxStepOut` | step 5 |
| `keepUi` | the key follows the address, which changes with no load | step 5 |
| `migShow`; `boot`, `?sl-draft` and `?sl-np` | `nxAt`, `nxNoDraft` in place of the toasts; the last two are `nxDraftOpen`'s | step 5 |
| `askRoute`; `saveDraft`; `reply` | the page's list; `chosen`; `moves: true` | step 8 |
| `xrPin`; `tnThreadFor` | a press on a part answers what waits for one (`nxAimed`); an answer's card holds nothing done by hand | step 8 |
| `saveVersion`, `applyView`, `newThread`, `toolAct`, `tnTextStart` | at a draft: refused, and said (`nxDraftNo`) | step 5 |
| `reply` | counted while it reads the page (`nxReading`); at a draft it waits in its card | step 5 |
| `keepUi`, `landed` | the page's comments, also at a draft (`nxComments`) | step 5 |
| the way back of a board's own tab (`.sl-cv-back`) | not for a page's board: the page is under it | step 5 |
| `pvRunPanel`; `cvPropsSet`, on a page's board | `nxRunSay`: the run's card; nothing to open | step 6 |
| `pvDoThese`; `variants/make` | `group`, one name for its runs (`nxGroupOf`); `these`: they do not wait | step 6 |
| `bdStop` | `nxStopped`: said on the card, a no beside Stop | step 6 |
| `bdMenu`, `pgAct`, `bdAct`: a refusal, a failure | `nxFrameSay` in place of the toast; no row "Why this variant"; "Save its new code" through `nxSaving` | step 6 |
| `bdFitTo` | `nxFitIds`: what is lit, while In progress is on | step 6 |
| the key L; the top bar's "The run" | not on a page's board | step 6 |
| `dropDrafts` | an open card that is no comment's stays (`nxMadeId`) | step 6 |
| the markup, `bar` | `.nx-bar` beside today's toolbar, and `bar` is that one: what is placed by the toolbar follows | step 3 |
| `dock`; `versionsMenu`; `startFrom` | as wide as asked for, no notch over the ask, never above the window; `nxBarItem('versions')`; `nxBarFrom` | step 3 |
| `openMenu`, `closeMenu`; the arrow keys of a selected part | `nxMenuOn`, `nxMenuOff`; not while a menu is open | step 3 |
| `saveToggle`; `openLinkedVersion` | the line says it, not a toast | step 3 |
| `sitePlan`; `planOf` (a rule, a picture, the block itself, a placed block) | `nxPlanOf`; `nxPlanRule`, `nxPlanPic`, `:scope`, `nxPlanNear` | step 11 |
| `applyPatch` (a block put on again for the plan), `markOf` (a placed block) | `nxPlaced`, the mark without a section | step 11 |
| `saveVersion` | its failure and its result are the card's, no toast | step 11 |
| `signInAgain`, `extWrites`, the `auth` message; `tokenFix`; the `notice` message; `forwardedProblem`, `authUi`; `boot` (no server) | `nxSetup`, `nxSetupOff` | step 11 |
| `saveRef`, `keep`, the `followed` message, `galleryDraw`, `flushRemove`, `openModel`; Split view and Wall; `showRedesign` | a note beside its control, or a line on the tile | step 11 |
| `toast` | counted, for `window.__slNext.toasts()` | step 11 |
| `pvSave`, `pvSaveVersion`, `pvSaveCode`, `pvCode`, `npSave`, `npSaveNode`, `cvSaveMade`, `cvSaveCode`, `memRule`, `extWrites` | the words of the three verbs, what is in it (`says`), and whether the record has it (`kept`); `nxMadeSave`, `nxCodeWindow` in place of the block's two | step 11 |
| `bdTools`, `bdWhyNot`, `bdMenu` | the verb of a frame's save, and how it is said to be saved | step 11 |
| `saveRef`, `tnWordsTuner`, `askSaid`, `attachFiles`, the shared link's words | a note beside its control in place of the toast | step 11 |
| `nxAskWhere`; `nxAskKeep`; `nxShowPart` | not at a part under a picture; a press on Width keeps the part; the picture goes first | step 3 |
| `maybeTour`, `tourStart`; `firstUse`, `askName` | `nxFirst`, nothing; the parts of the seams below | step 3 |
| the menu's sign out and reset | `signOut()`, `resetPage()`: lifted out, both interfaces call them | step 3 |
| `applyPatch` | `nxPut`: a change comes on in its place, under the later ones it meets; `nxOpStart`, `nxOpsDone`: its journal | step 4 |
| `removePatch` | `nxTakeOff`: the later ones that meet it come off first and go back after it; the journal is undone | step 4 |
| `setShown`, `deleteThread` | `nxSwitch`, `nxDrop`: all of one press in one move: off at once, on at its end, a script once | step 4 |
| the start: `S.site`, `proposals()` | `nxLoad`: the changes of a load in their order, the site's scripts among them | step 4 |
| `working`, `sitePlan` | `nxSorted`: a version and the plan of a save hold the changes in their order | step 4 |
| `tnBuild` | `nxRestyle`: a slider's step writes the change's styles again in place | step 4 |
| `tnTextStart`, `tnTextCommit` | `nxWordsOn`, `nxWordsOff`: the text's own nodes come back, and no empty `class` | step 4 |
| the keys, before today's ⌘Z | `nxUndoKey`: the page's line, wherever the last step was | step 4 |
| `tnSet`, `tnPush`, `tnScrubOff`, `tnSwap`; `tnApply` | an item names its set (`eid`); `nxHandStep`: the gesture's step; a change the gesture switched on is off again with it | step 4 |
| `tnEntry` | the latest set whose change is on (`nxSetOn`) | step 4 |
| `tnFlush`, `tnKeep`; `tnThreadFor`; `setShown` | one queue for the page (`nxTurn`); `nxTellShow`: a switch not answered is told again as the page goes away | step 4 |
| `tnRefresh`; `tnhRowHot` | `nxTunersRefresh`; `nxTunerHot`: the rows of the card | step 4 |
| `tnhKind`, `tnhMake` | a handle for the weight; the chips of a text side by side | step 4 |
| `tnTextCommit`; `tnImageDrop`, the drop | `nxHandPut`; `nxPicDrop`: notes and the card in place of the toasts, a script's drop refused | step 4 |
| `tnSched`, `tnKeep`; `tnAdopt` | `nxHandKeep`: a set the server does not have yet; it stays when the comment comes from the server; `learn` | step 4 |
| `tnFill`, `tnSet`, `tnTakes`; `inTuner` | a keyword (`nxChoice`): read, set as it is, measured by its name; ⌘Z on its list is the page's | step 4 |
| `saveDraft` | one call however many want it; not under the hand; the card that is open stays; the stacks follow the id (`nxHandRenamed`) | step 4 |
| the tuners' `pagehide` | words being typed are taken as they are | step 4 |
| Escape | closes one thing at a time (a menu, a note, the selection, the panel) and never Stardust: `nxEscape` | step 24 |
| Escape | in a slider's field, or its menu, it leaves that first | step 4 |
| `reply` | waits for the queue (`nxTurns1`); `replaces`; the tuners of a change it took the place of stay, for its undo | step 4 |
| `workingPatches`; `edited`, `keepUnsaved`; `applyView` | where the tuners stand goes into a version (`nxWithSliders`) and comes back from it (`nxAsSaved`); a value moved since is unsaved work (`nxAsKept`) | step 4 |

## The shared seams

An old function that more than one piece enters asks once, by name; each piece adds its part from its own section and never touches the old
line again. The functions stand beside `NEXT`, so they are there before anything runs. With no part everything answers as today.

- `nxSeam(name, ...)` is a call one part takes: the first that returns something other than `undefined`, in the order they were added. A part is
  never `async`: it decides at once, and may return a promise. When it takes the call it returns what the old function's caller reads, `null`
  where nobody does. A call that stands first in its function comes before that function's own checks (a page that ended, an empty text,
  something running) and its `track`: the part then does them.
- `nxEach(name, ...)` is an event: every part hears it, though one throws. What only adds to what others do hangs on an event.
- `nxOn(name, fn)` adds a part, from a section, inside `if (NEXT)`. `nxOn(name, fn, true)` puts it before those added so far: for one that only
  listens and passes, or that must be asked first.
- `nxPress(el, fn)`: `fn` runs on a person's own click on that control: not a script's, nor one a `<label>` passes on. Every control that
  starts a model's work, a save, a roll-out, a review state or a carried request is wired with it. `nxByHand(e, el)` is the same question for a
  listener of your own. Behind both stands one gate for all of Stardust (the window's, new interface only): a click, or Enter or Space, that a script made on
  anything in `#stardust-host` or `[data-sl-chrome]` goes no further. What Stardust presses itself goes through `nxOurPress(el)`; better, call the function. The gate
  does not see a file field's `change`, nor a page that calls an old `.onclick()` itself: so `nxPress` is still what you use.

| Event | Where it stands | Its arguments | |
|---|---|---|---|
| `draw` | `nxRender`, first: before the panel and the marks |  | what is over by now ends here (the waiting of "Not this part?"); ended in `drawn`, a card would show it until something else draws; never call `render` in it |
| `drawn` | `render`, after the toolbar's part; every render, also with the panel closed |  | `nxRender` says it, after the panel and the marks; never call `render` in it |
| `keep` | `keepUi`, as the page goes away | `kept` | add your own key to `kept`: it is stored for the tab |
| `resumed` | `resume`, its end | `u` | what was kept, or null; read your key |
| `shut` | `forwardedShut`, its end |  | close what you opened |
| `addonKit` | `addonKit`, before it is given | `kit` | add to `kit` |
| `reply:applied` | an answer in its comment, its change on the page: each result of `reply`'s stream, and those that come without it (`followRun`, `landed`) | `t, ev` | `ev.entry` is the answer; without the stream `ev` holds nothing else |
| `bdSelect` | `bdSelect`, its end | `id` | the frame selected, or null |
| `bdDrawn` | `bdRender`, its end: every drawing of a board |  | never call `render` or `bdRender` in it |
| `ran` | a run or "Do these" ended, however it did: the `finally` of `pvRun`, `npRun` and `pvDoThese` | `setId, failed` | the set the server made, or null, and its error |
| `words:on` | `nxWordsOn`: words on the page start to be typed over | `w` | `{ el, before }` |
| `grew` | `npBuild`: a new page's frame drew more of it |  |  |
| `bdBar:drawn` | `bdBar`, its end, only when its markup changed | `bar` | wire what is yours |
| `applyView:start` | `applyView`, after its `track`, before anything is kept | `id` |  |
| `applyView:shown` | `applyView`, at every end (`finally`) | `id` |  |
| `saveVersion:saved` | `saveVersion`, the version saved and drawn | `view, over` |  |
| `saveVersion:failed` | `saveVersion`: the server's no, or no answer | `words` |  |

| Call | Where it stands | Its arguments | What a part returns when it takes it |
|---|---|---|---|
| `key` | the single keys' listener, after its checks and its `track` | `k` | `'v'`, `'c'`, `'d'`, `'b'`; null: the key is yours |
| `esc:first` | Escape outside a field, before everything else |  | true: it closed something of yours, which lay over the page and what is open on it |
| `esc` | Escape, after the gallery and the run's cards, an open menu closed first, before Save mode and the open card |  | true: it closed something of yours |
| `openThread` | `openThread`, first | `t` | null |
| `dropDrafts` | `dropDrafts`, for each draft | `t` | true keeps it, false drops it; undefined: today's rule |
| `reply:routed` | `reply`, a comment's first request, once act or ask has read it, before its question or its act | `t, text, refs, r` | null, or a promise: yours, the words are not given back (the comment is still a draft); a promise of false: not gone, they are |
| `xrAct` | `xrAct`, after its `track`, before a new page's form | `a, o` | true, or a promise of true |
| `xrQuestion` | `xrQuestion`, first | `q, pick, anchor` | null. `anchor`: the comment it is about, `'taste'`, or null (the page). `NX.q` holds the one that waits; the card of step 2 has it |
| `tnBox` | `tnBox`, first (each render) |  | null: no sliders of today's |
| `tnhSync` | `tnhSync`, first (each render) |  | null: no handles of today's |
| `takeBg` | `takeBg`, after its own reasons not to |  | null: no picture now |
| `captureScreen` | `captureScreen`, first | `target` | null: no picture goes with the request |
| `bdAct` | `bdAct`, its node known, after its `track` | `k, b, n` | null |
| `bdBar:html` | `bdBar`, in its markup | `{ crumbs, name, count, navOn }` | the markup of the whole header; it is wired on `bdBar:drawn` |
| `where:state` | `nxWhere`, its end (new code) | `w` | the state in other words. Never call `nxWhere` in it |
| `where:switch` | the header's address and the chip, after the state (new code) | `w` | markup of your own; escape it, and wire it on `bdBar:drawn` or on the chip |
| `bdTools` | `bdTools`, the list of a frame's tools | `n` | the list, as `BD_TOOLS` writes one |
| `bdTools:why` | `bdTools`, for each tool that is on | `k, n` | why it is off (its words) |
| `bdTools:tip` | `bdTools`, for each tool | `k, n, tip, why` | the words in place of `why` when there is one, else of `tip` |
| `bdRoom` | `bdRoom`, its end | `{ w, h, l, r }` | the room, the same four |
| `bdLabel` | `bdLabel`, its row found | `el, n, lbl` | null (each render of the board: keep a key of your own) |
| `bdMenu` | `bdMenu`, first | `from, html, wire` | null |
| `pgAct` | `pgAct`, first | `k, b, n` | null |
| `pvRun` | `pvRun`, first: before it says that something is being made | `o` | null, or a promise |
| `npRun` | `npRun`, first: the same | `o` | null, or a promise |
| `nav:rows` | the navigator's lists (new code) | `'designs'` or `'signals'` | `{ name, count, rows: [{ kind, id, label, says }] }`: the list; none without a part |
| `nav:press` | a press on a row of such a list (new code) | `kind, id, button` | null |
| `usageOpen` | `usageOpen`, first | `from` | null |
| `pvHandTo` | `pvHandTo`, first: before the address is left | `text, { n, output, refs, parts }` | null |
| `popstate` | the `popstate` listener, first: also with no board | `e` | null |
| `boot:view` | `boot`, before the address's board is mounted | `r` | null: you drew it. `r` is what `identify` said |
| `askName` | `askName`, first |  | null, or a promise `boot` waits for |
| `firstUse` | `firstUse`, first |  | null |
| `startCard` | `startCard`, never for the gate of a forwarded page | `html` | null |
| `dock:box` | `dock`, the box a card is docked to | `el, from, want` | a box as `getBoundingClientRect` gives one |
| `reset` | `resetPage`, once the server has reset, before the page's data is emptied |  |  |
| `versionsMenu` | `versionsMenu`, first |  | null |
| `openLinkedVersion` | `openLinkedVersion`, the address's version read and taken out of it | `id` | null |
| `pvSave:say` | the four saves of a board, for who says their lines | `what, …` | a `say(html, cls)`. `what`: `pvSave` (st, vs), `pvSaveCode` (st), `pvSaveVersion` (st, v), `npSaveNode` (n) |
| `dsSay` | `dsSay`, first | `ev` | null |
| `migShow` | `migShow`, first | `id, path` | a promise |
| `sysLoad` | `sysLoad`, first |  | a promise |
| `sysAsk` | `sysAsk`, after its empty and ended checks | `text, on` | a promise of `{ changed }` |
| `sysEdit` | `sysEdit`, first | `changes, note` | a promise |
| `sysPrompt` | `sysPrompt`, on the system's board |  | null |
| `sysPush` | `sysPush`, first |  | a promise |
| `dsPushFrom` | `dsPushFrom`, with a draft's id | `id, name, back` | a promise |
| `fdHtml` | `fdHtml`, with a foundation | `F, { edit, files, last }` | the markup |

What an old function shows by itself after an event (a toast) stays until the piece that says it elsewhere puts it under `!NEXT`.
| `sysStart`, `fdLoad`, `sysModel`, `sysNodeEl`, `sysPlace` | `nxSiteStart`, `nxFdLoad`, `nxSiteModel`, `nxSiteRoot`, `nxSitePlace`: the site's board and its first card | step 9 |
| `sysProject`, `sysDraft` | the draft on the board; none when the site is shown as found | step 9 |
| `bdFitTo` | `nxSiteMax`, `nxSiteTop`: never under 18%, clear of the standing line and the ask | step 9 |
| `dsOpen`; the menu's Design system | `nxSiteMount`; no row | step 9 |
| `sysLive`, `sysFrame` | a frame of a board that was left does nothing (`RP.n`); no difference by itself | step 9 |
| `sysAsk` | what it was asked at goes along (`on`) | step 9 |
| `sysTake`; `sysCompare`; `window.__slSystem.last` | `nxSysTook`; `by`, how much each frame drew differently; the newest say | step 10 |
| `sysMigrate`; `migShow`, a page that is not there; the menu's Migrate this page | `nxMigrate`; `nxNoMig`; no row | step 10 |
| `dsPush` | takes the version it is made from (`base`) and answers it, `moved` and the record (`pushed`); no difference by itself | step 10 |
| `sysLive`; the load of a page's board's frames (`pvNodeEl`, `pvSwap`) | `nxSiteFrameIn`; `nxPageRefused` | step 9 |
| `sysFrame`, a migrated page's | a frame of a board that was left does nothing (`RP.n`); no difference by itself | step 10 |
| `bdTools`, a page type's redraw | its icon (`look`: today's names one that does not exist) | step 10 |
| `pvSiteRead` | the site's list of pages goes along (`index`) | step 9 |
| `cvSwitch`, `boot`, `canvasMount`: a board that cannot be drawn | `nxNoBoard`, `nxOdd` in place of the toasts | step 9 |
| `canvasMount`, its panels; `cvNavKey`, `cvNavSet`, ⌘\\ | `nxNav`; one key for every board; `nxNavRead`, `nxNavToggle` | step 9 |
| `canvasMount`: a request in the address | read by `nxBlockAsked`, into the ask; the board never sends it | step 9 |
| `bdTools`, `bdMenu`, "Do these": a press | through `nxByHand` | step 9 |
| `cvReview`; `reply`, its end | not on another board than the one that asked (`nxNotLooked`); a new block's follow-up is for the block it made | step 9 |
| `cvDocs`, `cvBlockList` | `render`; the way to the navigator (`nxPickWay`) | step 9 |
| a click on `[data-cmpl]`; `cmpLink`, `handoffLink` | `nxBlockLink`: in place; "Open the … block" | step 9 |
| `cvFrame` | a frame copied from a page under its board is not inert | step 9 |
| `shotOf` | what carries `data-nx-ui` is hidden for the picture of a frame | step 9 |

**Pictures.** A new piece in the shadow root carries `data-nx-ui` (`panel`, `toolbar`, `ask`, `card` or `note`): the picture of the tab that goes with
a request covers it and says what it is. No list to keep.

**Where a piece's code goes.** Under its own line, `/* ---------- next: <name> ---------- (piece <n>) */`, in the order of the steps, between the one
ask and the add-ons.

`attachFiles` has one more optional argument, what to do with a file it refuses; without it, today's toasts.

Two shared places know the new names without a seam: `cssVars` leaves `--nx-…` out of what a request says of the site's own variables, and
`bdSnapHtml` keeps `#sl-nx-css` in a board's picture.

## The order of changes

With the switch on the page shows what a fresh load would show with the same changes on: they lie on it in the order of their entries.
Take changes off for a while with `nxOrder(ids, fn)` only: the ids and every later change that meets one of them come off, the last first,
`fn` runs at once (it is not waited for), and they go back on, the first first, also when `fn` throws. A plain `applyPatch` or
`removePatch` keeps the order by itself.

- A change is taken again only when it meets the one that moves: by what it did, or because its selectors (the ones a script names too) find
  something else now. A script that gives no way to stop is not run again for its selectors.
- A script runs once in one move, and once at a load, also under a change that waited for its part of the page: that one stays on top of it.
- What a script or a click does later is its own only through the timers, frames and observers it set while it ran, for 1.5 s. The rest is the
  site's and stays when the change goes; so does what the site wrote over a change.
- A path that counts (`nth-of-type`) follows the reload: words changed after a move are off the page while the move is off.
- Focus, the selection and the inner scroll places are kept; an iframe inside a part that moves loads again.

## One line of undo

What was done on the page stands on one line, in time order, whatever did it; `TUNERS.md` ("One line of undo") says the rules. For a piece
that changes the page:

- A change that appears in the data needs nothing: it is found at the next drawing (`nxLineAdopt`). Something that moves several changes at
  once and is one step for the person raises `NX.held` while it runs and adds its step with `nxStepAdd({ kind, tid, … })`; its kind has its
  function in `NX_LINE` (`(step, back)`, a promise when the server is told).
- What the hand writes to the server goes through `nxTurn(fn)`.
- Not on the line: what is not on the page (a comment deleted, a preference, a request sent), a board, and the design system's window, which
  has its own.

## The tests

`npm run smoke:next` in `test/smoke` runs the overlay with the switch on, on a server of its own with `SL_ON=next`, beside one that says no
(ports 4404 and 4405; `SMOKE_PORT=<n>` for `n` and `n + 1`). It fails when a step does.

- A piece adds its steps in `next.d/NN-<piece>.mjs`: one default async function that gets the harness (`next.mjs` says what is in it).
  The files run in the order of their names, each in a browser context of its own; one that does not load fails by name.
- Pages and the fake model's answers a piece needs go in `next.d/NN-<piece>.server.mjs` (`next-files.mjs` says how).
- `next-ext.mjs` puts an extension in a page that has none (`extension(x, ops)`): the overlay's messages to it are answered by the test and kept in `x.ops`. Nothing
  is written anywhere.
- `NEXT_ONLY=<part of a name>` runs the files whose name holds it.

`packages/extension/test/one-name.test.mjs` fails when a name is declared twice in the overlay, when a constant is written to, when a part is added to a seam nobody asks, and
when a shared seam is not in this file. `packages/extension/test/ui.test.mjs` holds the build's and the options page's part, `packages/server/test/seams.test.mjs` the not-ready
list and what a refusal says. `npm run smoke` stays the test of today's interface, and of the switch being off.
