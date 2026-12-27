# The engine

Stardust answers as an agent with tools, on [Pi Durable](https://www.npmjs.com/package/@earendil-works/pi-durable) (MIT), instead of one
model call whose answer the server parses: on a block's canvas, and in any other thread on a page. Requests that infuse board references
or attachments, and the repair round after the page check, still take the one-call path.

## What it does

- **A thread is a Pi conversation.** What a request knows (the block as rendered, its CSS, the site's design system, the thread) is
  a document of that conversation, so a run interrupted by a restart goes on with it.
- **Tools** (`packages/server/src/engine.mjs`): `read_block`, `read_design`, `read_contract` read; `make_look` makes or revises a new
  look of the block, `change` changes the block that exists at the card's reach. Calls run in parallel.
- **A new block** (`?sl-new-block` on any page, or "New block" at the head of the block list, `?sl-component` with no block named):
  `make_block` makes the whole block in one call (its CSS, its module, its contract, its sample content; `block.mjs` checks each) and
  revises it when called again; `read_site` reads what the site serves (an index's columns and first rows, a page's authored content,
  the page's own origin only), for a block that shows the site's content when it runs. The block is a change at its own reach carrying
  its files: the canvas draws its sample content, decorated by the site's own code and then by the block's module; Save writes its
  module, its CSS, its contract and its reference document (`plan.newBlocks`).
- **A block added here, on a page**: `add_block` places one of the site's blocks (or one made in Stardust) by the selection, in a section
  of its own, its rows authored (`sampleOf` cleans them); the overlay decorates it with the site's own code, and the save puts it in the
  document (`plan.placed`). When none fits, `new_block` hands the request over: the card links to a new block's canvas in a new tab,
  which sends it (in the new interface the press opens the block's board in place and sends it there; a modified click opens a tab, where it waits); the block made there remembers the page's thread (`block.for`), and that thread places it once it is made.
- **A new page** (asked for in the ask; in today's interface also the menu's "New page"; route `page/new`): the creator's words and files
  (up to 20) and the path it takes, shown and editable, in the new page's form of the ask (today: the Ask bar's composer) (each file content or evidence; a tall picture says it is read in parts). It is made on the page's
  board: a node at once, connected to the page it was started from and named by its path; the stream gives an `outline` (how many
  sections the material's headings promise, and the attached pictures) and, as `make_page` is written, `draft` events with its sections so
  far (cleaned as the document will be), which the node's frame draws with the site's own code over grey bands holding the places of
  the sections to come; the run's card tells the run and lists what the checks left out (today: the run panel); afterwards the page's draft is a node of the
  board (open in a tab, save to DA through the card, compare, delete; variants once it is saved, on its own board). The server lists the blocks the page may use (`siteBlockList` in `newpage.mjs`): the blocks of the page it was started
  from, the design system's components, the ones the site's pages use (the site's map) and the ones made in Stardust, each with what
  its contract says it holds, its looks, how often the site's pages use it and a page that does; the dialog's own list (the page it
  is open on) is only one of the four sources. A run of its own kind (`newPageExtension`) reads the site's design system, goes
  through the content part by part looking for the site's block for each kind of part, makes the blocks the
  page needs and the site lacks (`make_block`, which must say which of the site's blocks it considered, by name, and why none fits:
  kept in the block's note, which the creator reads), then the whole document (`make_page`, checked by `newpage.mjs`: sections as authored,
  only the site's blocks or the ones just made, only the attached images, the title and description as metadata). `make_page` also
  checks the page against what the creator gave (`newpage-checks.mjs`; the route keeps it in the run's document as `material`: the
  content files' text, the links the words and files give, what was cut). Links: the material's, with their targets as given (another
  site, a phone number as `tel:`, an email as `mailto:`), and the site's own; a link in neither is refused, and so is `#` where the
  material gives the words a target. Coverage: the material's sentences that are not on the page word for word are sent back to the
  agent once (below 98%); the page is written either way and a second `make_page` takes its place. What was left out is kept with
  the page as data (`newPage.checks`: links not kept, parts not placed, placeholders, images not used, files longer than is read,
  and `lines`, the same as titled lists), which the dialog and the thread show in full; the agent's own sentence stays short. A new
  page's content files reach the agent whole (`pack`'s `textMax`), where other outputs get a file's first 30,000 characters. A page
  may use a block another draft made and the site's code does not have yet (the dialog sends the ones made in Stardust): the creator
  is told (`newPage.earlier`, first among the lists), `page/draft` gives that block's code with the page's own new blocks (from the
  site's list of changes; `missing` names a block whose draft is gone), and a save writes the blocks' code before the document: a
  page is never written with a block the site lacks (no GitHub token, or a missing block: nothing is written, and why is said).
  A test server can keep pages out of a run's reach (`SL_TEST_HIDE=1`, the paths in its store under `test:hidden`), for
  measurements that rebuild a page from its own text. Writing it (DA, its
  images, the branch of its new blocks) is a save module's route, `pages/write`. A page that uses a block made in Stardust whose code
  is not on the site yet draws it live with its module.
  The blocks made in Stardust before are listed with the content each was made with: they go on the page as they are, and `make_block` refuses
  a name that another comment's block has. A page that is still a draft is changed by asking (`page/change`): its conversation goes on with the
  words, the page as it is and the blocks there are now, and the page made again takes the place of the one before; a saved page is refused.
- **Page variants** (the menu's "Variants of this page", `?sl-variants`): the page canvas. First the data view (`signals.mjs`, read by the
  extension's background and kept by `variants/data/keep`; the route `variants/data` without the extension: `INPUTS.md`): the page's
  usage data read where it is served in production (a host's profile maps an EDS copy to its production path), as the flow of visits
  (where they come from, where they first click, where that goes: a Sankey), its blocks, and the groups of visitors that behave
  differently enough to be worth a variant; from them, the default follow-up, which the creator edits and adds
  context to. Then a run of its own kind (`variantsExtension`, route `variants/make`) reads the page as authored, the design system and
  the site, makes the blocks the variants need, and writes N variants (`make_variant`): each a whole page among the site's drafts
  (`/drafts/stardust/<page path>/variants/<set>/<slug>`: `VERSIONS.md`, "Where drafts are kept"),
  made from the page itself (`variant.mjs`). The request carries the page's sections, numbered, as authored; a variant is a plan of
  sections: the page's own by number, in the order its intent needs, or one copied whole from another of the site's pages
  (`read_sections`), with words replaced inside a section (a heading, a line, a button, a link, a picture) and a block's items swapped
  for items of the same shape. The server builds the document from the plan and refuses any step that does not hold (words not found
  once, an edit that changes a block, a row unlike the rows it replaces, a section used twice), so the page only changes in ways the site
  already draws. What a variant shows for its group comes from the site's content (`find_content`: its pages, the items they list with
  their pictures and links, its large pictures, read with the block usage below). Each variant is never indexed and points at the page, using the page's and the site's own images, with its intent, its audience, the facts it rests
  on and the rules it bends. A save module writes the set (`pages/write` with `pages`: every document, their new blocks on one branch);
  the canvas then shows the original and the variants as frames, desktop or phone, to select and open, each with its card (why it is
  there), which the variant's own page shows too (`variants/explain`).
- **Variants show their intent through design.** `plan_variants` gives each variant one or two signature moments: where its intent becomes
  visible, as a new look of one of the site's blocks or a new block when none fits, and why (shown in the plan card, the chat and the
  frame). The run makes them: `make_look` names the block it is a look of (with the canvas's checks: the look's class, its scope, the
  tokens, its script), `read_block` reads each block as the page draws it (the overlay sends its first instance's markup and CSS; a look's
  class that matches nothing in it is named in the check), and a plan step puts a look on a section's block (`"look": {"block", "class"}`);
  a block made in the run is a section of its own (`{"html"}`). The usage check accepts looks made in the same run, for their block only;
  everywhere else the page's own sections and their looks stay the rule. Before designing, the run sees the page as it is drawn: its
  outline measured on the canvas (each section's height, ground, type, pictures, columns) and, with the extension, pictures of it.
- **A look stays in the design system, by role.** A moment amplifies what the block already is (each part in its contract's pattern: an
  arrow link list stays arrow links, a card a card) and invents a new form only when that pattern cannot carry the intent. `read_block`
  gives the block's contract and DESIGN.md's Shapes, Elevation & Depth, Components and Do's and Don'ts, with the corners by role read from
  them (`shapesOf` in `design.mjs`: the front matter's components and the Shapes and Components text). `make_look`'s check names corners the
  system has not, corners or a lift a part's role does not take (the part's role from its contract's anatomy, `partRolesOf`), and a link
  given a card's skin (`roleFindings`); the review gets the same findings for each look, beside what the canvas measures on the drawn
  pieces (a lifted box inside a lifted box among them). A look for visitors on one device (`make_look`'s `device`: `phone` or `desktop`)
  is scoped to the block's own breakpoint (its CSS's first `min-width`, else 768px), and the block stays as it is on the other.
- **Not broken by default.** A run starts only with what it needs (`preflight` in `handlers.mjs`): the page's own content, its blocks as the
  page draws them (the canvas sends them; a look is written on that markup), and the site's design system when it has one; missing, it stops
  and says what. `make_look` refuses a block it has no drawn markup of. The usage check counts the page's own blocks in (`withPage`), so its
  own sections always pass. A draft gets the delivery pipeline's shape before the site's code decorates it (pictures as `<picture>`, each
  section's settings applied). After the review, the canvas's gate measures each draft on a desktop and a phone for what makes it broken,
  where the original is not so already: in a new piece, a sideways spill, a block not drawn, text over text, a control that cannot be seen, a
  look that changes nothing on screen; elsewhere, a picture not loaded, a block not drawn, settings shown as text, a sideways spill. What
  fails is taken back (`variants/revert`, `revertVariant`): the look removed, the new block removed, the section given back as the page has
  it; the run says what and why.
- **New pieces are drawn at once, before any code is on the site.** A set keeps the looks and blocks its variants use (`made`); the canvas
  adds their CSS and runs their modules in the frames (same origin), while a variant is built and once it is written, and a variant's own
  page draws its pieces from `variants/explain`. Variants stay on the page's own address, so measuring, the phone view and the review see
  them whole. Written with the set, their code (each look's CSS added to its block's stylesheet and declared in its contract, the new
  blocks whole) goes on the set's branch and becomes a pull request for the code owner (`pages/write`, and `pages/code` when a review
  revises a look); without a GitHub token they stay drawn live. The review looks at the new pieces first, close up on a desktop and on a
  phone, measured for a picture turned into one flat colour, a block that uses only part of its width and an empty box with a ground.
- **While a look or a block is being made** the designer sees it come: the agent first calls `plan` on its own (the look's name, what it
  changes, its colours as swatches from the tokens, the rule it bends), which sets a frame for it on the canvas, marked as being made;
  it builds a look in layers (colours and grounds, then layout and type, then hover and motion), each drawn as it lands; and while a make
  tool is being written, the request reads the call's arguments so far (Pi's live partial, `partial()`) and the canvas applies each CSS
  rule as soon as it is complete. The design system, the block and its contract come with the request, so it reads less before making.
  A look of a block made in Stardust is a patch: the model writes the look's CSS only, and the host adds it to the block (marked with
  the look's name, so a later layer takes its place) and declares it in the block's contract.
- **Blocks written the way the site writes them** (`usage.mjs`): Stardust reads the site's pages (its index, else its sitemap, else
  following its links; 100 pages at most), sees which looks each block is used with and how often, and keeps an example of each,
  along with what each page offers (its title, headings, the items its blocks list, its large pictures) for `find_content`. A new page or a set of
  variants gets that list with the request, `read_block_examples` gives the examples, and a block written in a way the site never writes
  it (it uses the block at least three times, never like that) is refused, with how the site does write it.
- **Stardust looks at what it made** and fixes it, once: after a look or a block on a canvas, the overlay takes a picture of each new
  frame as drawn (the extension's capture of the tab) and measures it (blocks the site's code left undecorated, what spills out
  sideways, text below its contrast), and the same thread is asked to fix what is off (`review` on the request: pictures and findings);
  after a set of variants is written, the overlay looks at each one in its frame (down to its third screen where the frame is on the
  site's own address, and measured there; only its top on a branch's address), after a new branch's code has reached its preview, and
  the set's conversation fixes what is off (`variants/review`), the fixed pages written again. The thread shows the review as Stardust's
  own step.
- **A run's thread is the board's, not one of the page's comments.** The thread of a run made on a page's board (variants, a changed
  page: its `variants.setId`) keeps what was asked and made, and the looks made in the run as proposals. The overlay keeps such threads
  apart from the page's comments: on the page itself nothing of a run is listed, pinned, switched or applied. Its drafts are on the board,
  each in its node, and a draft's looks are drawn only where the draft is: its node's frame, the draft opened in a tab of its own
  (`?sl-draft=<set>:<slug>`), its saved page. The page shows the page as it is, plus what its comments changed. The run's card
  is built from the thread, so a draft selected after a reload, or a draft of an earlier run, has its run there (in today's interface the
  board's run panel reads the thread the same way). Its first entry is the request in the person's words only (a run's title); what they
  gave with it (the usage data's box, their notes) is kept beside it (`given`) and reaches the run as the content given.
- **On a page** (`pageExtension`): the same rules and context as the one-call reply (`system` with `tools: true`, `userMessage`, the
  screenshot), the answer a `change` tool (the whole patch, the earlier changes it replaces by their c-labels, a title) whose result is
  the server's check of the patch; `read_design` and `read_contract` read the design system. A question needs no tool. If the engine
  cannot start a run, a page reply falls back to the one call.
- **Every change is an ordinary proposal in the thread**, written by the host (`engineHost` in `handlers.mjs`) with the server's
  checks whatever the model wrote: a look's name, `scope.mjs`, CSS that cannot carry a script, the design system's rules. A
  thread's writes are serialised; a call replayed after a restart finds its entry by its call id instead of making a second one.
- **The run settles where the engine lives**, with or without the request that started it: its answer becomes the thread's
  closing entry. Open runs are listed (`engine:runs`) and settle again when the host starts.
- **The reply streams** each tool call as a line in the card and each change as soon as it is written. If the stream breaks (a
  closed tab, a restart), the card follows the thread until the run is done.

## Hosts

- **Node** (`packages/node/server.mjs`): the engine runs in the server process, its runs in SQLite beside the state
  (`engine-pi<minor>.sqlite`: one file per Pi minor version, since a minor version cannot read another's stored conversations).
  On when the server uses its own model key (Claude directly or in Foundry).
- **Worker**: one Durable Object holds the engine (`packages/worker/src/engine-do.mjs`), its runs in the object's SQLite. Requests
  reach it by RPC (`engine-proxy.mjs`) and follow the thread in KV. While a run is open an alarm every 30 s keeps the object awake
  and wakes it after an eviction, when Pi goes on from its last checkpoint. Bind it:

  ```jsonc
  "durable_objects": { "bindings": [{ "name": "SL_ENGINE_DO", "class_name": "StardustEngine" }] },
  "migrations": [{ "tag": "engine-v1", "new_sqlite_classes": ["StardustEngine"] }]
  ```

  and export `StardustEngine = engineDurableObject()` from the Worker's module.
- `SL_ENGINE=off` turns it off on either host; `SL_ENGINE_PAGE=off` keeps page replies on the one call.

Pi Durable is pinned to one version in `packages/server/package.json` (1.9.1, the version Cloudflare's Agents SDK supports): its API
and stored format are experimental, and only `engine.mjs` and `engine-node.mjs` import it.

## A block's canvas: a variant, a direction, a spin-off

The canvas extension has a tool for each thing that can be asked from a block: `make_look` (a variant: a class layered on the block),
`make_direction` (a direction: the block itself rewritten under its own name, one call per direction; with `spin_off`, a new block under
the name given) and `make_block` (a new block on its own canvas). The request's own words decide which: a variant is never made as a
direction, nor a direction as a look. The host (`handlers.mjs`, kind `direction`) makes a direction as a block of a name of its own,
connected to the node it was asked from, and leaves every other block of the thread as it is, so several directions asked at once all
stay. Directions of a new block are made the same way (they were looks stacked on the block before).

A request asked from a direction's node, on the board of the block it comes from, is sent as on the direction's own canvas (the overlay
names that block in `reach.newBlock`): a change revises the direction, a new variant makes a look of it. A direction stays the direction
it was, and a spun-off block says where it came from, through every revision and look (the host carries `direction` and `spun` over).
The same on a new block's board, where one thread holds the block and the directions made from it: the block a request is about is the one
it names (with no name, the thread's own block, never the last direction made), and a new version takes the place only of an earlier
version of that block: revising one direction leaves the others on the board.

