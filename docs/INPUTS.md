# Inputs: what a run starts from

A run of Stardust Live starts from findings: what is known about a page and its visitors, each with where it comes from. This note says
where they come from, and where each is read.

## Findings

One shape for every source (`packages/server/src/findings.mjs`): a kind (traffic, audience, flow, reach, friction, content gap,
sentiment…), what it says, its figures with what each is of, its sample, and its source. Each source keeps its own findings: reading a
source again replaces only that source's (`saveFindings`). The brief writes them under their source (`findingsText`).

## Sources

| Source | Read where | Kept as |
|---|---|---|
| The page's usage data (Optel), its data view | the extension's background; the server without the extension | traffic, reach, audience, flow |
| An audiences skill (`optel-cohorts`) | the extension's sandbox | audience, flow |
| An evidence skill (`browser-module`) | the extension's sandbox | whatever the skill finds, checked |
| Friction from Optel (`friction.mjs`) | the extension's background | friction |
| A block's friction across the site (`block-evidence.mjs`): the 30 most viewed pages that use it, summed | the extension's background (operation `blockEvidence`); kept by the server at block reach (`block/evidence/keep`) | friction, at block reach |
| Fix the page's read of Optel (its issues) | the extension's background; the server without the extension | the page's issues (the model, on the server) |
| A file the creator attaches as evidence | the model, on the server (`findings/attachments`) | friction, content gap, sentiment… |
| What the creator types | the run itself | the run's intent |
| A version's own visits, read with its probe (`measures.mjs`, `MEASURES.md`) | the extension's background; the server without the extension | outcome |

## What an answer may name as its source

An answer in the conversation (`AGENT.md`, Answers) rests on things Stardust was given, and names them. Each has an id the server checks.

| Source | Its id | What the card says |
|---|---|---|
| A section of the guide | `g:<section>` | the section's heading |
| A record of the person's work on the site | `r_…` | what was done, and when |
| Something agreed for the site | `sm_…` | its words, who agreed it |
| A page of the site, from its map | `p:<path>` | the page's title |
| The site's styles as read | `css` | "The site's styles" |
| The site's map | `map` | how many pages were read |
| The changes on this page | `mine` | "Your changes here" |
| The page's usage data | `usage` | the days it covers |

### A block's evidence: how it is read

- **The site's hourly usage files, newest first** (`block-evidence.mjs` `readHours`), the same read in the extension's background and on
  the server: the last day, then the week, then the month, ending at a stage's end with 300 views of the block's pages. Each file is
  read as it comes (`hourViews`): only the views of the block's pages are parsed, a file is never held whole.
- **Bounded**, so it fits a run on a site of any size: 40 seconds (`SL_BLOCK_READ_MS` on a server) and 1 GB of files as they unpack
  (`SL_BLOCK_READ_MB`). A production site with heavy traffic writes tens of MB an hour: its read ends with the hours it had time for.
- **Never silent**: what the read covered is kept with the evidence (`window`: hours read, of how many, how it ended) and said in plain
  words ("the usage data was too large to read in time: read 14 of 24 hours"); a read that keeps nothing says why (no key in the browser
  or on the server, a key refused, the browser's own failure, a block on no page). `block/evidence` gives it as `note`, and the views page
  by page; the server's own read is made once a day, or again with `again: true`, sent for a person's own "Read again" (the new interface). The block run's
  brief carries it, and the server and the extension log it. A request that waits for the read says so on its card.
- **Placed on the site's own blocks** (`place.mjs`, per page: `friction.mjs` `frictionOfPages`): the overlay lists the blocks of the
  block's pages from each page's document as authored (`.plain.html`), and what was clicked on the live site is placed on them, so a block
  on a copy gets its own findings where the live site's markup names its parts otherwise. A part placed in another block is not this
  block's and is left out; one that cannot be placed is not guessed; a page whose blocks are not known is read by its selector's names,
  its other parts as "nearby".

## Where things run

- **Skills** run in a sandbox the extension opens (an offscreen document framing `sandbox.html`, one Worker per job), with no network of
  their own. A skill's Optel requests go through the background, which accepts only the page's own bundle files and adds the key there.
- **The usage data key is the browser's first** (`packages/extension/keys.js`). A site's key is a company's secret: it is given in the
  extension's own page (`key.html`, a window the background opens when the overlay asks: never a field in the site's page, whose scripts
  could read it), checked with Optel, and kept in `chrome.storage.local` by production domain; the options page lists the domains, each
  with Remove. The background reads with it and never sends it to the page. The server hands no key out: `optel/access` (the extension's
  own to ask) answers where a page's data comes from, the read's settings and whether the server holds a shared copy.
- **Shared with everyone on a site** (a checkbox in that page): the extension sends the server a copy (`optel/key`, refused from a page's
  origin), kept with the sites it was shared for. The server reads with it itself, for the paths with no extension and for people with no
  key of their own, only for people who may: `sharedKeyOk(ctx, url)` in `optel.mjs` is the one decision behind every such read (today:
  anyone signed in). With no key in the browser and a shared copy on the server, the background leaves the read to the server (the
  overlay takes the server's path, as without the extension).
- **Where a page's data comes from** ("Data from", in the same page): a copy of a site says the production domain it stands for, and a
  page its path there. Kept per site in the extension and sent with what a page asks (`dataFrom`, a field of its own: a page's own `from` means other things and is left as it is), so a copy needs no profile on the server. At an address visitors do not come to
  (Edge Delivery's own hosts) the window asks which live site the page is from and fills nothing in; a whole address may be pasted. The
  server's own profiles come first, and a shared key carries the site's "data from" for the paths with no extension. A domain a page
  names is read only with a key shared for that page's own site: naming a domain never reads another company's data.
- **Without the extension** a page cannot add a key (nothing secret is typed in a page): it reads with a copy shared for its site. On a
  server of your own, a key can be shared from a terminal: `POST /api/optel/key { url, domain, key }` (a request with no browser behind it).
- **Optel is read in the browser.** The page's read (`optel-pack.mjs`: its bundles, 30 days, else 90, else hour by hour, made into what
  each view saw and clicked, per device) runs in the extension's background, its bundle files fetched there with the key; the background
  keeps the read a few hours. From it the board's Usage data panel gets the data view (`signals.mjs` `dataView`, operation `data`), which
  the server checks and keeps as its own read (`variants/data/keep`: the view trimmed to its shape, its source and follow-up the
  server's, its findings by the same converter, `findings.mjs`); Fix the page gets the read itself (operation `pack`), places it on the
  page and asks the server for the issues (`optel/issues`, the model). Without the extension, or with one that has not these operations,
  the server reads it as before (`variants/data`, `optel/read`, the same module with the copy shared for the site). In the new interface the view is
  drawn on the page and in the panel (`docs/NEXT.md`, "How the page is used"), and the read itself is asked for there ("Look closer at each section"),
  as the device most visits use shows the page. There is no Usage data panel there: on a page's board the same view is the panel's signals (D).
- **Reading the site** is the browser's first: the site's map is crawled in the extension and kept a day for everyone on the site; during
  a run the page's own site is read through the browser first, the server's read the fallback; the design system is read by the
  extension with its own GitHub token, so a server without one still has it.
- **A tall picture is read in parts.** A picture much taller than wide (more than 2.5 times: a full-page screenshot) would be shrunk
  until its words cannot be read (a picture reaches the model at 1568 px on its longest side). The browser cuts it when it is attached
  (`tallParts` in the overlay): parts from top to bottom, each at most 1568 px on its longest side once drawn, overlapping by 8%, twelve
  at most (a taller picture gets taller parts at a smaller scale). The run gets the whole of it small, then each part named ("Part 3 of
  10"), `board.mjs` `pack`. The New page dialog says so when the file is attached and when the run starts.
- **An SVG is a picture**, not text: drawn by the browser for the run to look at (512 px on its longest side, or its own size when
  larger), and kept by the image store as SVG (`svgOnly`: scripts, handlers, script addresses, foreign content and frames taken out) so
  that a new page saved with it keeps the drawing.
- **Attachments** are evidence or content: a toggle on each file, evidence by default for variants, content for a new page. Evidence is
  read into findings the creator ticks before the run. In the new interface the toggle is on the file's label in the new page's form of the ask.

## Installing a skill

Evidence skills (and audiences skills) are installed on a screen of their own, in the board's Usage data panel ("Evidence skills"): anyone
signed in on the site adds one (what it brings, evidence or audiences; its GitHub repository and the commit it is pinned to; its files;
a name: an address of its file at a commit pasted in fills in the rest), sees the ones there, with who added them, and removes one. The
server checks it (`skills.mjs` `skillOf`, its id made from its name when not given) and keeps only what runs (`installSkill`): one
audiences skill per site, a new one in the place of the one there; up to four evidence skills, a fifth refused; the same skill at another
commit in its own place; a browser module only in the evidence slot. Back to the usage data, the page is read again with them.
An install also records the digest of each of the skill's files (the ones it names and what they import from their repository), and the
sandbox runs a file only when what was fetched has it (`docs/security.md`, "Skills run only as installed"). A skill's files import each
other by relative paths; one that imports from another address does not load.
In the new interface the same screen is in the panel's signals, on the page and on its board, behind a skill among the sources or "Add a source"; adding or removing one takes the person's own press.

## Not yet

None.
