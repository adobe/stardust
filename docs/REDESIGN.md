# The redesign project

A redesign of a site's design system, explored in Stardust Live as in a design tool, on the real site, and then applied to the whole site.
Every other output is one request and one draft. A redesign is days or weeks of exploring, so it is a **project**: a draft design system that
several people change, with its own versions and its alternatives side by side.

## The draft

Code: `packages/server/src/draft.mjs`, the routes `design/draft*` in `handlers.mjs`, the "Redesign" part of the menu's Design system.
In the new interface (`docs/NEXT.md`, "the site as found"): the site's menu and the root's card in the overlay.

- **A named direction**: a copy of the site's `design/` folder (`DESIGN.md`, `PRODUCT.md`, `context.json`, `tokens/`, `components/`) and the
  CSS it drives. It starts from the site's design system as Stardust reads it (the repository with the person's token, what their browser
  read, or the one uploaded for the site), or from an empty one when the site has none (asked first). In the new interface it starts
  by itself, at the first change made on the site, named from that request. When the site has no design system it starts from an
  empty one, and the site's standing line says so. When the site has one that could not be read, nothing starts: the site says why
  and offers another token, or to start from nothing.
- **Kept in the memory database** (D1 on a Worker, SQLite on a Node host: the tables `drafts`, `draft_versions`, `draft_blobs`), **shared by
  everyone signed in on the site** who can read it (`docs/security.md`, "Who sees a site's data"; otherwise a person's drafts are their own). A version is a row, never rewritten: a change inserts the next one, and when two changes take the same
  number at once, the second is made again on the first, so none is lost; the draft is its newest version. A version names its files by the
  hash of their content (one row per distinct file: a change to one token stores only `tokens/tokens.json` again); a file is at most 1.5 MB, as
  a D1 row holds 2 MB. Without a database, the store's keys (`designdrafts:<org>/<site>`, one value per draft): on a Worker's KV a read can
  return the value from before a write for up to a minute, and two changes at once can lose one.
  Anyone signed in may change a draft; pushing it to the site's repository needs GitHub access (`MEMORY.md`, "The site's memory").
- **Alternatives** are sibling drafts: a copy of one (`from` it), changed on its own.
- **Designs** (the new interface): designs are drafts with a name, side by side: a copy of one (`from` it), changed on its own.
  They stand on the site's Redesign view (the site's address with `sl-root=redesign`), each drawn on the home page with its own
  CSS beside the page as found; a press on one chooses it, and the chosen design is the one a request about the design system
  goes to from a page (the browser's “project open”, kept in this browser alone: nothing on the server says it). A design is
  renamed on its card (`design/draft/rename`; a name is plain words, 40 characters, with no `* / { } @ ; < > \`: the server
  cleans it where it is taken, writes no name into a draft's CSS, and cleans the stored name again where a push writes it
  into a comment of the site's stylesheets), copied by “Make another from this” (`design/draft/new { from }`,
  named “name 2”) and removed by Delete, asked twice (`design/draft/remove`). Each of these reads `design/drafts` first and
  stops when the design is no longer what the screen shows. A design is made one at a time, or several from one request:
  a request for several designs made with nothing selected is sent with `open: true`, and may be answered with two to four
  directions, each a name, a line and a brief, and nothing written. The answer is a card that says how many designs a press
  makes and what that uses; on the person's own press Stardust makes a design for each with the calls above (a new draft from
  the one the request was sent to, then the brief as its request, never with `open`), two at a time. Every call of
  `design/draft/ask` is one of the person's requests of the hour: a design is up to three, with its measure.
- **Versions**: every change is a version (who, when, what it changed); all are kept in the database (the list shows the last 30), and any of
  those can be brought back (as a new version). Without a database, the last 30.
- **Decisions become the system**: what is agreed is written into the draft itself, never into a list of preferences. One change, or several
  together as one version (all or none, `design/draft/change { id, changes, note }`):

| Change | Writes |
|---|---|
| `{ token, value, type? }` | a token's `$value` in `tokens/tokens.json` (made, with its `$type`, when it is new) |
| `{ rule }` | a rule in `DESIGN.md`, under Do's and Don'ts in the part "Agreed in Stardust Live", dated (as the site's memory writes rules) |
| `{ section, text }` | a section of `DESIGN.md` given new words (made at its end when it has none) |
| `{ contract, set }` | fields of a block's contract (`components/<block>.json`: title, description, looks, states, content, parts, rules, variants) |
| `{ css, text }` | a stylesheet the draft adds: the site's (`styles/<name>.css`) or a block's (`blocks/<name>/<name>.css`); nothing that runs or loads (the same check as a change's CSS); empty takes it out |
| `{ pageTypes }` | the page types the creator keeps, in `context.json` (below, The board) |

- **The CSS it drives** (`draftCss`): its tokens as the custom properties the site's CSS reads (each token's own name, from the pack), on
  `:root`, then the stylesheets it adds. A page or block drawn with the draft gets that CSS after its own.

Routes: `design/drafts` (the list), `design/draft { id }` (one: its files, CSS, versions), `design/draft/new { name, from?, empty? }`,
`design/draft/change`, `design/draft/restore { id, version, base? }`, `design/draft/rename { id, name }`, `design/draft/remove { id }`.
`base` is the draft's version as the caller saw it. When it is given and the draft is at another version, nothing is written and the
answer is 409 with `{ error, version }`, the draft's version, for the caller to read the draft and ask again. Without it the route is
as it was.

## The board

`?sl-system=<draft>` (the menu's Design system: Open its board): the board rooted on the draft design system node.

In the new interface: `?sl-system` is the site as found, and `?sl-system=<draft>` the same board drawn with that draft. Both are
entered in place, from the site's name in a page's board's address; the addresses also work as links. Its descendants are one page
per page type and the site's blocks (those its map finds on a page; 24 are drawn, and the area's title says how many there are).

- **The system node** (the root): its specimens, drawn from the draft's files: the colours (each token's swatch and name), the type (its
  font tokens, else the families `DESIGN.md`'s front matter names), the type sizes and corners, its blocks' looks and states (their
  contracts).
- **Its descendants**: one page per **page type** and the site's **blocks** (those its map finds on a page, 24 at most), each drawn by the
  site in a frame (the example page; for a block, the first page it is on, with everything but that block hidden), with the draft's CSS
  after the site's own (its custom properties on `html:root`, the style kept last in the frame's head as the site's stylesheets load).
  Laid out to the right of the system node in two bands (page types, then blocks), six columns each. The connections run out of the
  system node along the gutter to its right, along the gap above each row and down the gap before each column into the node's port
  (corners rounded): none passes behind or over another node.
- **Drawn live in view, pictures otherwise**: a frame is live only while it is in view at a readable zoom (its content at 30% of its size or
  more); elsewhere (off screen, or zoomed out as at Fit) a picture of it stands in its place: a still copy of its document as drawn, no
  scripts. A frame not drawn yet is drawn live once, three at a time (those in view first), then pictured. The draft's CSS is in the
  pictures too, swapped in place on a change, so none is ever stale.
- **A change redraws every node at once**: the draft's CSS swapped in every frame, live or pictured, the specimens drawn again, the top bar's
  version. View at 100% shows the system node at its own size.
- **The project's other drafts** are sibling system nodes under the root, with nothing drawn between them; each opens its own board.
- **Page types** (`packages/server/src/pagetypes.mjs`; decision: a group of pages sharing a template and their blocks, each with an
  example): from the draft's `context.json` (`pageTypes`), else the pages' `template` (the site's query index, kept in the site's map),
  else the site's map grouped by the blocks each page uses (the home page its own type, the example the shortest path, named by the section
  its pages are in), 12 at most. Adjusted by a change `{ pageTypes: [{ name, example, pages? }] }`, written into the draft's `context.json`.
  `design/draft/board { id }` answers the draft, its page types and the site's blocks with their pages.
- **Requests in the project** go through act or ask: on the project's board every request is for the draft (the rule `project`, reach the
  design system; a question is answered there too); on a page, a request naming the design system goes to the project open in this
  browser (the board last opened), said so, else it is made on that page first as before. `design/draft/ask { id, text }`: one model call
  (task `stardust.system`) reads the draft (its `DESIGN.md`, its tokens with their paths and values, its contracts, its stylesheets) and
  answers the changes as JSON in the shapes above, written as one version with every change's checks, then drawn; a question or an unclear
  request changes nothing and says what it needs. Its record: action `design-system`.

## The foundation

One view of what a design system stands on (`packages/server/src/foundation.mjs`, the route `design/foundation { id? }`: a draft's, or
the site's system as Stardust reads it), made to hold for a system that is incomplete or written by hand:

- **Every token is drawn by what it is.** Its `$type` when it has one the view knows, else its value: a colour, a font stack, a shadow,
  a dimension, a line, a weight, a duration (`kindOfValue`). A dimension is a corner, a space, a size of type or a measure of the layout
  by its name. A value that names another token (`{group.name}`, or its custom property) is followed.
- **What the tokens lack is filled from the site's own CSS**, marked "from the CSS": its custom properties the tokens do not have
  (`site-css.mjs`), and, for a part the tokens have nothing of, what its stylesheets write (`design-inventory.mjs`): the sizes of type,
  the corners, the spacing of its sections, its shadows, its lines, most used first.
- **Roles and contrast.** The role a colour plays (text, background, accent, link) from the token, else from its name, else from what
  the site's CSS does with it (the body's colour and ground, a link's colour, the button's ground and text); how text reads on its
  ground as a ratio (text and link on the background, the button's text on the accent), under 4.5:1 said as broken.
- **What is missing or broken is said**: a part of a foundation the tokens do not have (with how much was read from the CSS in its
  place), a role nothing plays, tokens with no type, a value that points at a name nothing defines, a reference in the system's own
  files (`{rounded.primary}` in DESIGN.md or a contract) to no token.
- **On a draft's board** the system node's card draws it (the overlay's `fdHtml`), read again whenever the draft changes. Each item
  can be changed there: a token's value at once (`design/draft/change`), then looked at on the board's frames as a request's change
  is; a value read from the CSS, which has no token, as a request (below), which makes its token and points the site's rules to it.
  What the last change did (its words, the answer, the numbers) is the card's first part, kept for the tab; the toast is one line.
- **With the new interface** (`docs/NEXT.md`) an item of the foundations is selected like a part of a page: its outline, its tag,
  the ask at it. A request there, or a value alone typed there (a colour as it is written, one to four numbers with their
  units), is a card of the conversation. Nothing is said in a toast, and the system's card has no "last change".
- **In the menu's Design system** the same view, read-only, for the site's current system.
- **In the new interface, on the site** the root's card draws it, read again whenever the draft changes: Colour and Type open, the
  other groups folded with their count (five more are read from the site's CSS: weights, line heights, letter spacing, gaps,
  breakpoints; and the site's buttons), what could not be found last. It is the same card with no draft, read from the site. An
  item is selected like a part of a page and asked at; what a request did is still the card's first part, until a request on the
  design system is a card of the conversation.
- **What an open reads.** The design folder is read once for each SHA: its text is kept beside the design files as read
  (`design.mjs` `sourceTexts`, `designtexts:<source>@<sha>`), so an open with a GitHub token makes one call, for the SHA. The site's
  CSS and what its stylesheets write are read from the site and stand for ten minutes, in the server's memory. A view that sends
  `keep: true` (the new interface's) takes a reading up to a day old, kept in the store (`sitecss:`, `siteinv:`), so it opens without
  a read of the site; `again: true` reads the site again, once a minute for a site at most. A request that changes a draft, a run and
  this window send neither: they never get a reading older than ten minutes, since a draft's overrides name exact rules of the site.
  How long each is kept: `RETENTION.md`.

## A request reaches the site's CSS

A site's CSS draws part of its design outside the tokens: a shadow, a radius or a section's spacing written in a block's stylesheet.
A request that only changes tokens changes what reads them and nothing else, and one that writes a rule of its own guesses selectors
and reaches too far. So a request works from what the site's CSS writes (`packages/server/src/design-inventory.mjs`,
`design-ask.mjs`):

- **The inventory.** The site's stylesheets as it serves them (the page's own, the conventional ones, each block's
  `blocks/<name>/<name>.css` from the site's map; an Edge Delivery site only, kept ten minutes) are walked into every design
  declaration: its file, the media queries around it, its selector, its state, the property (shadow, border, radius, colour, type,
  space), the value, and whether it is a token or a literal. Each has a number.
- **Up to three readings by the model**, each one call, no tools. First the draft and the inventory in short (per property, its values
  and how many declarations have each): it answers a change the tokens carry at once, or `needs`, the declarations it has to see (by
  property or group, by words of the value, by where). Then those declarations, numbered: it answers the whole change, the tokens and
  `overrides: [{ at, set }]`. What cannot be taken goes back to it once.
- **Exact overrides.** An override names a declaration by its number, so it is written with that declaration's own file, media query
  and selector (the change `overrides`, put into the draft's stylesheet for that file, a rule already there changed in place): never
  a selector the site does not have, never a rule for every element. A stylesheet of the model's own is not taken when the site's
  could be read. A value keeps `!important` only where the site's own declaration has it. An override may set other design properties
  of the same rule (a border where a shadow was).
- **Honest names.** A token named for a colour never holds another colour, and a shadow token never holds a line: such a change is
  sent back, and the request makes the token it lacks (a new colour, a radius, a spacing, a border), named for what it is, and points
  the overrides to it.
- **Counted.** The answer says how much of what it was shown it reached: rules overridden, declarations changed through a token it
  changed, declarations left as written.
- **Measured after drawing.** The board takes what its own frames draw (every element's shadow, borders, radius, grounds, colour,
  type and spacing) before the draft changes and again after, and sends it back (`design/draft/ask` with `checked` and `round`):
  how many elements look different, for each overridden rule how many elements it matches and how many of those changed, and the
  elements that changed outside those rules (through the tokens), by where they are. The rules that drew no change go back to the
  model once, with what those stylesheets still write for the same properties (round 1); the last answer says the numbers. A
  request that changed nothing visible says "Nothing visible changed" instead of done. A rule for a state (hover, focus) or for a
  width the frames do not have is not measured.
- A site whose stylesheets the server cannot read (behind a login) gets the request as before, on the draft alone, and the answer
  says so.
- **Kept.** What a request did is kept with the version it made (`draft_says`, the store's `designsay:` keys without a database;
  the route `design/draft/says`): the request and what it was asked at, Stardust's words, each token's value before and after
  (read in code where the token is set, never written by the model), the counts above, the numbers measured after drawing, and
  how far the change reached on the board's frames. A value set by hand keeps the same, marked as by hand. The last 30 are
  kept, as versions are. With the new interface the overlay sends the request's version (`n`) with every measure, so the
  numbers join their own request; today's interface sends none, and the server takes the newest say of the same words.
- **Said on a card** (the new interface). The card of a request is built from that record: the values ("Red #e1163c → #c8102e"),
  then how far it reaches and what needs a look, then Stardust's words. "Reaches" counts the page types whose example drew a
  change (the board's measure answers the count for each frame, `by`), and says their pages only when the server says it holds
  every page of the site; it never says a page was updated, since a draft changes no page. "Need a look" counts what the
  coverage finds after the change that it did not find before, in the places measured before it. The counts of declarations
  and of elements stay, word for word, under the card's folded work. Undo brings back the version before the request, as a
  new version: the changes made after that request go off the draft with it, so the card names them before the press, and
  nothing is brought back on a draft that changed since the board drew it.

## Coverage

Every block on every page type, drawn with the draft, measured and pictured, so nothing is left in the old design; and checks in code, never
a model's reading (`packages/server/src/coverage.mjs`, `design/draft/coverage`, the project's board).

- **The cells**: each page type's blocks (its example's, from the site's map), one cell each. The board measures them where they are drawn
  (a frame drawn live once, with the draft's CSS): each block decorated by the site's code, nothing spilling out sideways, its text readable
  on its ground (WCAG: 4.5:1, 3:1 for large text), its size as drawn; a block the map lists and the page does not draw is said. The cells go
  to the server with the version they were measured on (kept per draft: a newer version's measure is never replaced by an older one's); a
  change makes a new version, and every frame (live or pictured) is measured again for it. Blocks folded away (a closed accordion) have no
  size.
- **The system's own**, from the draft's files: its components' text on their ground (`DESIGN.md`'s front matter: `textColor` on
  `backgroundColor`, references resolved through its colours or its tokens), the colours they name that it does not define, and the
  stylesheets it adds against its own shapes (the corners and lifts `DESIGN.md` gives each role: `roleFindings`).
- **Not covered**: the site's blocks on no page type's example.
- **Shown** as states, never as findings on the board: each page type's and block's state icon (covered: approved; something to look at:
  needs review; being measured: draft), its words in the icon's tooltip (one line: how many, the first); the system node's state sums it up
  (measured, to look at, in the system itself, on no page type); the top bar counts what there is to look at. The words in full are in the
  menu's Design system: each draft's Coverage lists the counts, the system's own checks, the blocks on no page type and each thing to look at.
  With the new interface the words in full are on the design's card: one line (how many blocks are measured, how many things there are to
  look at), and behind a fold the blocks on no page type, the system's own checks and each thing to look at. A page type's row of that card
  says its own while its frame is selected. The address's state counts what there is to look at. A coverage that could not be read is said
  as that, with "Try again": never as nothing to look at.

## A page migrated

Any page the creator opens, and each page type's example, migrated by Stardust Live itself (`packages/server/src/migrate.mjs`, the routes
`design/draft/migrate` and `design/draft/page*`): its document rewritten for the draft, drawn as a draft with the draft's code, checked like
any draft; the site's documents are never written.

- **The rewrite**: one model call (task `stardust.migrate`, streamed: a whole page is a long answer) reads the draft (its `DESIGN.md`, its
  blocks' contracts and their looks), the site's blocks and the page's document as authored (read by the browser in the page's own site,
  else by the server), and answers the document rewritten in the site's authoring format (blocks replaced or renamed, the looks and section
  styles it must name, content recomposed where the system needs it) and a line for each thing it changed.
- **Checked in code**: the shape of a page Stardust writes (nothing in it that runs), the blocks it names are the system's or the site's,
  the page's sentences, pictures and links all still there, at most a tenth of its words new. Where it is drawn on the board, measured as
  coverage measures (decorated, nothing spilling, text readable on its ground).
- **Kept with the draft** (D1 `draft_pages`, the store's keys without a database): one per page, for the draft's version it was made for
  (said when the draft has moved on), a draft until the creator **approves** it; an approved example goes with the design branch (below).
- **Drawn**: on the project's board, under its page type (its own band, between the page types and the blocks), the page's frame with the
  migrated document drawn in it by the site's code and the draft's CSS after it; its state an icon (approved, needs review, draft), its
  words in the tooltip; its tools: Open (in a tab of its own, `?sl-mig=<draft>:<path>`, the page drawn as migrated), Approve, Delete. A page
  type's tools add "Migrate its page". On a page, with a project open, the menu has "Migrate this page": migrated, then drawn there.
- **Rolled out** (the new interface): the design's card, the first of the panel's list on a design's board, carries "Roll out to the page
  types". It migrates each page type's example that is not drawn for the design's version, two at a time, and lists them: the type, its
  page, its state (not started, waiting, being redrawn, a draft, a draft with what its checks found, approved, drawn for another version,
  not redrawn with the server's reason and "Try again"). One more row, "Also this page", stands for the page Stardust was opened on when it
  is no type's example, with a button of its own; a page type's tool reads "Redraw its page in this design" and is the same call. Each row
  is one call of `design/draft/migrate`, and one of the person's requests to the model for the hour. Nothing loads another page: a migrated
  page is drawn on the board, and opened at full size from there.
- **Only on a person's press**: before the press the card says exactly how many calls a press makes now, for which page types, what it
  leaves, that each is a draft and that each uses a request of the hour. The press must be the person's own: the browser's own click,
  still being handed around, on the control itself. A click made by code starts nothing, whatever it lands beside. "Stop" starts nothing
  more; a page being redrawn ends by itself. A refusal for the hour's or the day's requests stops the roll-out. What it could not do
  stands right under the card's first words, open and folded: each page that could not be redrawn with the server's words, and the page
  types a stop left not started.
- **Only what the server does not hold**: before any call the design's version and the pages the server holds are read. When the design
  moved on since the board showed it, nothing starts and the card says so, with "Show version N". When pages were redrawn, approved or
  deleted elsewhere since, nothing starts either: the card names them and says the new count, and the next press does that. A page that
  is approved is never redrawn by a roll-out (its row has "Redraw it as a draft"). A page asked for before a reload reads "Being
  redrawn" and is not asked for again until it comes or four minutes pass; one being redrawn for someone else is not known (no route
  says it). Nothing of a roll-out is kept that could start it again, and a row is "Not redrawn yet" only when the server said which
  pages are redrawn (a read that failed says so, with "Try again").

## Pushed

When the draft is right, someone with GitHub access to the site pushes it (`packages/server/src/push.mjs`, `site-write.mjs` `writeDesign`,
the routes `design/draft/push/plan`, `design/draft/pushed` and `design/draft/prompt`): from the Design system dialog ("Push to a design
branch") or the project's board (the system node's tool). The plan takes an optional `base`, the draft's version as the caller saw it
(`design/draft/push/plan { id, base? }`): when the draft is at another version nothing is planned, so nothing is written, and the
answer is 409 with `{ error, version }`. Without it the plan is of the draft as it is. `design/draft/pushed`, the record of a push
already written, takes none.

With the new interface the act is named for what it does, "Save for the developers", on the design's card and on the system's selection
toolbar. What is written, where and how do not change: it is the same plan, the same save card, the same write and the same record. The
card says before the press which version it takes, with how many changes and approved examples, and reads the server first (a design
that moved on is not saved from an older board). From that read to its answer no request on the design is taken in this tab. What the
card says was saved is what the push itself wrote: when a change made elsewhere landed between the read and the plan, the card says
first that a newer version was saved than the board shows, and offers to show it (the plan takes no base version, so the server cannot refuse it). After it the card
reads "Saved for the developers", with the branch and the pull request behind "Details" in the push's own words, and the design's state
reads "Saved · for the developers to review"; a design or an approved example changed since says so. A record that could not be kept
and a pull request that was not opened are said in the card's first lines. A save that was not confirmed, and one that failed or was
refused (the server's words, under the button), each end the card's work and say which.

- **Who**: the server's own access check (the site's memory: push access to the site's repository, checked with GitHub with the token the
  extension sends); without it the plan is refused in plain words. Everyone on the site sees the prompt.
- **What the branch holds**: the draft's `design/` (its text files: DESIGN.md, tokens, contracts, context), the CSS it drives added to the
  site's stylesheets (its tokens' custom properties and its part of `styles/styles.css`, then each block's stylesheet it adds to: the site's
  own CSS kept, the draft's part after it, marked with the draft's name and version), and each approved example as
  `design/examples/<page type>.html`. Nothing that runs: no script, no picture in `design/`, no example or CSS that runs or loads something.
- **Where**: one commit on `sl-design-<name>`, from the site's ref, with a pull request for the site's code owner. Pushed again, the branch is
  written again from the ref (still one commit) and its pull request kept; a branch of that name Stardust did not make is refused.
- **How**: the extension's background writes it, with the person's GitHub token, once they say yes in its card (the branch, the files, the
  examples, as whom; the grant pins the files); without the extension's write path, a deployment's server writes it with the token sent
  on that call. The server then keeps the push (D1 `draft_pushes`): the branch, its pull request, the version, who, which way.
- **The prompt for the whole site**: the rest of the site is migrated with the stardust skills, a long task Stardust Live does not run itself.
  The prompt is filled with the project's facts (the site, the design branch, the page types with the page that stands for each, the
  approved one first) and shown in the dialog for copying into Claude Code or another agent. Its setup lines are the default's, or a
  deployment's own (a module's `promptSetup`). With the new interface the prompt is on the site's own card, under "For the
  developers", in a read-only box with Copy and the line that says where the design was pushed; the design's card and the system's
  toolbar open it there. It is there before a save (it names the branch the design will have) and after.
