# The page's memory across comments

Each comment thread is its own conversation with Stardust. On their own, threads don't see each other, so every request would be answered as
if it were the only one. The memory makes them one design: what the designer decided in one comment shapes the answers in the others, on the
same page and on the other pages of the site.

Code: `packages/server/src/memory.mjs`; wired in `handlers.mjs` (`remembered`, `stardustReply`) and `llm.mjs` (`MEMORY_RULES`, `elsewhere`). Where it
is kept: `memorydb.mjs` (see Storage). What the other actions leave, and the brief every action reads: `records.mjs` (see Records for every
action).

## Three parts

**Decision records** (one per thread, the signed-in person's: see Storage). After every reply in a thread, a short model call
(the `stardust.memory` task, low effort) reads the whole thread again and rewrites its record. The call runs after the answer has streamed,
so the designer never waits for it; on Workers it is the response's background job. A record holds:
- `target`: what the comment is about, in plain words
- `changes`: one per proposal: what changed (element, property, from → to) and why (in the designer's terms)
- `ruledOut`: what the designer rejected, in their words and with their scope
- `prefs`: preferences that hold beyond this element ("no sticky things on phones")
- `open`: what they still want

**The ledger.** Built at reply time from every other thread on the page, oldest first. It carries what the designer asked, each change with
its status as it is now (on the page, tried then hidden, kept in a named version), what they ruled out and what they still want, plus every
preference stated on the page. Without a record (not written yet, or the call failed), the thread's own words and the changes' notes stand in.

**The site.** A site is the domain a page's data comes from (`siteOf` in `optel.mjs`). A page joins the person's pages of that site when its
first record is written. Each reply gets a summary of the site's other pages (up to 8), read at that moment so every status is current:
- **Same block first.** The overlay sends the element's block with each reply (`data-block-name`, or the block's class), and the thread keeps
  it. Changes and refusals on the same block elsewhere come with their CSS, so Stardust can carry a change over exactly.
- **Then other changes.** A few other changes kept on other pages, newest first, up to 12 lines in total.
- **Then preferences.** Every preference stated on another page.

The server picks what goes in, not the model through tools, so there's no extra round trip.

## What Stardust does with it

These rules are in the system prompt whenever the ledger is not empty:
- **Consistent:** the same kind of element gets the same treatment, and the note says so ("same as the plan buy buttons").
- **No repeats:** never offer what was ruled out or hidden. If the designer asks for it, do it and name the rule it breaks ("an exception to
  your no-sticky-on-phones rule").
- **Conflicts:** a request that would undo a kept change, or defeat its purpose, gets one short question naming that change, no patch.
- **Spread:** after a change, offer it for elements that share what changed ("Same for Download now?"). A yes changes them.
- **Across the site:** a block looks and works the same on every page. Follow a change made to it elsewhere and say so ("as on the pricing
  page"). Preferences from other pages hold here. A change made for another page's own purpose is a precedent, not a rule.

Inspect it with `POST /api/memory {url, space, threadId}`: the records, the page ledger that thread's next reply gets, and `site` (pass
`block` for a thread that has none yet).

## An example

- **Plans thread:** the designer asks to bring the plans up after the tool cards, says no sticky things on phones, and makes the buy buttons
  black pills.
- **Links thread:** the designer asks to move a list right after the tool cards. Stardust asks whether it should go before or after the plans,
  since the plans now sit there.
- **Card links thread:** the links become "solid black pills, same as the plan buy buttons", followed by the offer "Same for Download now?".
- **Another page of the site:** "These tabs feel weak" gets the same CSS as the tabs changed on the first page, "as on the pricing page".
  Asked to pin a heading on phones, Stardust does it: "an exception to your no-sticky-on-phones rule".

## Storage

The memory belongs to the person signed in, not to the browser (`memorydb.mjs`). It lives in a database the host gives the API as `ctx.db`:
on a Worker, a D1 database bound as `SL_MEMORY`; on the Node server, a SQLite file beside the state (`memory.sqlite`, or `SL_MEMORY=<file>`;
`SL_MEMORY=off` for none). Rows per site and per person, one row per record, so two replies landing at once never lose one:

| Table | Holds |
|---|---|
| `records` | a record per thread (`action: comment`): its owner, the browser it was written in, site, page, thread, block, the record as JSON |
| `pages` | the pages of a site the memory has seen, per person and browser (their threads are read from that browser's space) |
| `findings`, `intents` | what a page's evidence says and what a run was for (`findings.mjs`) |
| `people`, `spaces` | who signed in; which browser's space went to whom |
| `imported` | the keys of before already copied in |

- **Who owns a row**: `p:<IMS user id>` (else the email; for a person of a named IMS environment, `realm:` and its realm before it,
  `p:realm:<realm>:<IMS user id>`: `docs/security.md`, "Signing people in") when someone is signed in, else `s:<space>`. The memory follows
  the person: on another browser they get the site's other pages they worked on, read from the browser where those threads are.
- **Before sign-in**: a browser's records (under the keys of before, `decisions:<page>:<space>` and `sitepages:<site>:<space>`, and any
  written signed out) go to the first person who signs in on that browser, never to anyone after.
- **The keys of before** are read once, when first needed, copied in and left as they were; reads fall back to them until then.
- **Without a database** (`ctx.db` absent) the memory stays under those keys, as before. In a space the overlay made (`sp_…`) they end
  in it (`decisions:<page>:<space>`) and are kept as written in every reach: per browser. In a shared reach every key is kept as written:
  a space of another name is shared by whoever uses it, and a request without a space uses keys without one (`decisions:<page>`,
  `sitepages:<site>`), shared by everyone who can read the site, whatever their browser. In a personal reach with another space
  (`#space=team-review`) or none, it is kept as the person's own
  (`decisions:<page>[:<space>]:me~<a hash of their name>`): `docs/security.md`, "Who sees a site's data" and "Signing people in".
- **A person's own**: `memory/mine` answers everything the memory keeps of them (records, pages, findings, intents, their browsers), to see
  and export; `memory/forget` deletes a page's (`{ page }`) or one row (`{ kind, id }`), and the keys of before those rows came from, so
  nothing comes back. Both need the database. `memory/forget { all: true }` deletes everything this server holds of the person, not only
  their memory: their threads and versions in every browser of theirs, uploads, sessions, the engine's conversations, their model use
  (`RETENTION.md`, "Everything of a person, deleted"); `memory/written` lists what they wrote to sites, which only they can remove there.

## Records for every action

Comments are not the only work that leaves something for the next request. A variants run, its review, New page and a block's board each
write **records** (`packages/server/src/records.mjs`), kept with the person's memory (the same `records` table, by action; without a
database, one list per site under `records:<site>:<space>`):

```json
{ "id": "r_…", "at": "…", "by": "p:<person>", "scope": { "site": "…", "page": "<page id>", "path": "/attend", "block": "cards", "from": "/" },
  "action": "variants | new-page | block | intent", "step": "run | review | save | discard | gate | show | chosen",
  "intent": "i_…", "findings": ["f_…"],
  "changes": [{ "what": "…", "kind": "content | structure | design | behaviour | page", "status": "made | saved | discarded | taken-back | promoted", "why": "…", "on": "variant:/drafts/stardust/attend/variants/set-1/members", "block": "hero" }],
  "ruledOut": ["…"], "prefs": ["…"], "open": "…", "ref": { "set": "vs_…", "thread": "t_…" } }
```

- **A record per event**, never rewritten: a run's record says what it made (each a draft); later ones say a draft was saved, discarded,
  taken back by the gate. A change is named by its node on the board (`on`), and where it stands now is its last record's status
  (`fold`). A status already recorded is not recorded again.
- **Statuses are facts** the server writes from what the action did. Only the words (what, why, ruled out, preferences, still wants) come
  from a small model call after a run (`recordWords`, the `stardust.memory` task), with the comment memory's rules: only the creator's
  own words make preferences and things ruled out, their scope kept. Without a model, the facts' own words stand and no preference is
  made up.
- **A discard is a fact about that draft**, never a dislike of its kind: its `why` is only the creator's own words, when they give them.
- **Chosen intents are records too** (`action: intent`): a variants run's request and a new page's.

| Action | Made | Saved | Discarded | Taken back |
|---|---|---|---|---|
| Variants (`variants/make`; its review, `variants/review`) | each variant (kind `page`), each look and block its variants use | a draft written (`variants/written`); its looks and blocks when their code is written (`code: true`) | a draft deleted (`variants/remove`) | what the gate takes back (`variants/revert`), with the gate's why |
| New page (`page/new`) | the page and the blocks made for it | written (`page/written`), its blocks with their branch | its thread deleted before it was written | |
| A block's board (`reply` on a canvas) | each look (a new block's directions) and block, in the words of the thread's own record | kept in a saved version (`views/save`) | taken off the board (`show`, off), or its thread deleted | |

## The memory brief and `recall`

Every action gets one **brief**, built by the server (`briefText`) from the person's records on the site, filtered by the action's scope
and reach, after the request in the message (nothing is added when nothing is remembered):
- **A page** (variants, their review, a changed page): the page's earlier work and where each piece stands; its comments (the ledger);
  the blocks it has as worked on elsewhere on the site, as **precedents** made for those pages, not rules; what was made for every page;
  what was ruled out here or on these blocks; the preferences stated on the site, as stated. A review gets only what changed since the run.
- **A new page**: the new pages made before on the site and where each stands; the rest as for a page.
- **A block's board**: the block's history across the site, its comments elsewhere, what was made for every page of that block.
- **A comment**: its own memory as above, plus the other actions' work on the page and on the element's block.

`BRIEF_RULES` are the rules for using it, `MEMORY_RULES` generalised: work at the reach asked for, nothing wider (memory never widens a
change); who a request is for is the request's to say (memory never narrows a change to a group of visitors or a device: `AGENT.md`, "Who a
request is for"); a preference holds in the scope it was stated in; never offer again what was ruled out; a discard is a fact about that one; what
the check took back was broken as drawn; what was saved is kept. The site's rules (agreed with access to the site) and the person's
confirmed taste have their places in the brief, empty until they exist.

Older and wider history (other pages, earlier runs) is not pasted: the agent calls **`recall`** (a tool of every engine run: `about`,
`page`, `block`), which reads the person's records on the run's site where the engine runs (the run's document says whose: `memory`),
ranked by the words asked about. The same as `POST /api/memory/recall {url, about, page, block}`; `POST /api/memory/brief {url, action,
blocks}` gives the brief an action would get.

## How far a preference holds

What a person says in one request, a preference or a thing ruled out, is kept at that request's scope (`packages/server/src/prefs.mjs`):

| Said in | Holds |
|---|---|
| a comment or a run about a block (its board, a new block's, a part inside it) | for that block, wherever it is worked on: its own board, a page that has it |
| a run on a page (variants, a changed page), a comment on a part outside any block | for that page; not on a block's own board (its reach is every page), not for a new page |
| a new page's request | for the page it made |
| words that say every page themselves ("on every page", "across the site", "everywhere", "from now on") | for the whole site |

- **Nothing is generalised from one instruction.** "Always" and "never" are an emphasis, not a reach: said about one block, they stay
  that block's. The models that write a record's words are told to keep the person's own words for how far a thing holds, and to add none.
- **The same thing said again is one item.** In the same scope, sayings that share most of their words (`sameSaying`: half of all their
  words, or most of the shorter one's, three at least) are one item with the newest words, a count, and the other wordings; said as a
  preference and again as a thing ruled out counts as the same thing.
- **Read that way everywhere**, from the records as they are (nothing stored is rewritten): the brief of a run (`briefText`: only what
  holds for the action, each line saying where it was said), a comment's ledgers (`memory.mjs`: this page's and other pages' preferences
  only for the same block, or said for every page), and the view (`ownPrefs`: `where`, `count`, `same`).
- **Editing the words changes how far they hold**: a person who rewrites an item to say "on every page" has said it is general.
- **Made the site's, an item keeps its scope**: its words gain "(for the cards block)" or "(on /pricing)", since the site's memory is
  given to every run on the site. People with access edit it there.

## The site's memory

(Who "everyone working on a site" is: the people who can read the site's content, as the server asked its content store; for anyone
else, and where that cannot be asked, what is "the site's" below is kept as their own, seen by nobody else: `docs/security.md`, "Who sees a
site's data".)

A person's memory is theirs. What is agreed for a **site** is read by every action of everyone working on it, and changed only by people
with **GitHub access** to the site's repository; without it, a person shapes only their own memory. Code: `packages/server/src/sitememory.mjs`,
the routes `memory/site*` in `handlers.mjs`, the view "What Stardust remembers" in the overlay (its menu).

- **Access** is the server's own check. On one call, `memory/site/access`, the extension's background sends the GitHub token it keeps
  (`x-sl-gh-token`, only for the tab's own site, never on any other call); the server asks GitHub whether that token can push to the site's
  repository (`GET /repos/<org>/<site>`, `permissions.push`) and keeps the answer for the person (`access`: yes or no, and when), never the
  token. A yes holds 12 hours; a token sent again within 10 minutes of a yes is not asked about again, a no is asked about every time. Without
  the extension there is no token, so nobody changes a site's memory from there. The page's or a client's word for access is never taken.
- **What is said of it is what was checked**: a token, never the person's account (a person who can push to a repository may hold a
  token that cannot: one not authorised for the organisation's single sign-on, or limited to other repositories). A no keeps the reason
  GitHub gave (`access_why`): the token reads the repository and cannot push (`no-push`), cannot see it (`not-visible`: "it may not be
  authorised for the organisation (single sign-on), or it is limited to other repositories"), is refused (`token-refused`), or none came
  (`no-token`: "no GitHub token given"; a call without a token also replaces an earlier token's no). `accessLine` and `noAccessText`
  (`sitememory.mjs`) are the only words for it; the answer carries `says` and `fix` (`replace`, `add`), and the view offers **Use
  another token** or **Give a token**, which open the extension's options at their GitHub part.
- **Kept per site**: per repository for an Edge Delivery page (`repo:<org>/<site>`: every branch and host of it), else per the page's site.
- **The site's items** (`site_items`): its preferences, things ruled out and rules, each in the words it was agreed in, with who made it the
  site's and when. A person with access **promotes** one of their own (`memory/site/promote {record, kind, says}`: only words they stated, in
  a record of theirs), **edits** or **removes** any (`memory/site/edit`, `memory/site/remove`). They are nobody's own memory: a person's
  `memory/forget` leaves them.
- **Rules go into the design system**, not into a list: "Make it a rule" writes the item into the site's `design/DESIGN.md`, under its Do's
  and Don'ts in a part of its own ("Agreed in Stardust Live", each rule dated), on the branch `sl-design-rules` with a pull request for the
  site's code owner (`site-write.mjs` `rulesOf`, `rulesMd`, `writeRules`). Rules agreed while that pull request is open join it. The
  extension's background writes it (`writeRules`, after the person's yes in its card, `docs/WRITES.md`); a deployment's server can do the
  same where the extension cannot. Then `memory/site/rules {ids, branch, pr}` marks the items as rules waiting in that pull request (the
  site's own repository's only). A site with no `design/DESIGN.md` keeps its rules in its memory.
- **What people with access do is the site's**: a record written while the person has access is listed as the site's too (`site_records`).
  Everyone else reads of it only what was saved or promoted, what was ruled out, the intents chosen and declined, and what was measured
  (`sharedView`): never a draft, a preference (theirs until promoted) or what they still want.
- **In the brief**: "The site's rules and preferences" (every item, for every action on the site, a rule waiting in its pull request said so),
  and "What others with access to the site saved, ruled out and decided here" (on this page and its blocks), as precedents. A preference of
  the person's that the site has too is said once, as the site's. `recall` reads the site's records too. `BRIEF_RULES` say the site's rules
  hold for everyone in the scope their words name, and a request against one is still done as asked, naming the rule it breaks.
- **The view**: "What Stardust remembers" (the menu) shows what is agreed for the site (with Edit, Remove, Make it a rule for a person with
  access), what people with access saved and decided there, and the person's own preferences and things ruled out (Make it the site's, with
  access). `memory/site` answers the same. An answer in the conversation reads the same records and the same site items as this view, from the
  same place. Something agreed for the site that an answer names is a row of this view. A record it names is a row here only when the
  view lists it (a preference, a thing ruled out, what people with access saved and decided): a person's other records (a comment, a
  run) are read by the answer and have no row. The answer's label can open the view at a row only for those that have one. A record
  that states something is named on the answer's card by what it states (a preference first, then a thing ruled out: `answer.mjs`
  `answerPacks`), which are the row's own words; in the new interface a press on the label opens the view at that row, in sight and
  marked (a record of someone else's: its line among what people with access did, unfolded), and for a record with no row the view's
  foot says that it lists nothing of it.

## Taste

What a person tends to want, learned from what they do: private to them, on every site (`packages/server/src/taste.mjs`, the routes
`memory/taste*`, "Your taste" in "What Stardust remembers"). No model call: traits are read from the properties themselves.

- **Signals**, the strongest only, each a trait (removes borders, rounder corners, bolder or larger type, more space, uppercase, and their
  opposites) in a context (the block, the page, the site):
  - **their own edits** (`edit/keep`, and `proposal/tune` when it is sent with `learn`: a tuner, a handle, by hand): each property's before
    and after, in the edited part's block; an edit undone takes its signal back;
  - **a choice between variants**: one saved out of several (`variants/written`), the looks it uses (their CSS);
  - **a discard they say is not their taste**: the one optional tap after a draft leaves the board ("Not my taste", `variants/why`), a
    counterexample of its looks. A discard alone says nothing; "not now" and "broken" are said in its record, not learned from.
- **Tendencies**, one per trait and context, with counts ("On cards blocks: removes borders, 5 times on 3 pages, 2 sites"): **proposed** only
  after 3 times on 2 different pages, the last within 90 days, and more than its own counterexamples; **confirmed** only when the person says
  "That's me" (then in their words, if they edit it); **"Not me"** declines it for good. Since its confirmation, one counterexample (the
  opposite done, or a "not my taste") **weakens** it, a second **fades** it out of the brief ("Still me" confirms it again); 180 days without a
  signal **retires** it.
- **Contradictions become one question**: a tendency and its opposite in one context, held or proposed, are never mixed silently. The
  question card asks once the page has settled (once a session until answered; also at the top of the memory view; in the new
  interface, behind its switch, it is a card at the end of the panel's list, tagged "Your taste", which waits until the panel is open
  and never opens it): the one done most lately,
  the other, or "it depends on the page". The answer keeps one (or neither) and is not asked again (a decision `q:<key>`, and a question record).
- **In the brief**: "Their confirmed taste, on every site (defaults, never rules)", confirmed and weakened tendencies that bear on the action
  (anywhere, or a block it touches), with their counts; none while a question about it waits. `BRIEF_RULES` say taste orders what is
  offered and decides a close call, and never overrides the request or the design system.
- **Kept**: `taste_signals` and `taste` (decisions), per person; claimed with a browser's space, in `memory/mine`, deleted by
  `memory/forget { all }` and per tendency ("Delete": it and every signal it was learned from).

## What Stardust remembers

The view in the menu, per site and per person: what is agreed for the site (above), what people with access did there, the person's own
preferences and things ruled out (Edit and Delete: `memory/prefs/edit`, `memory/prefs/forget`; Make it the site's, with access), their taste
(That's me, Not me, Edit, Delete, Still me), any question waiting, **Export everything of yours** (one JSON file: `memory/mine`, their taste,
and the site's items they see) and **Delete everything of yours** (a second click; what is agreed for the site stays the site's; everything else this server holds of
them goes, and they are signed out: `RETENTION.md`).

With the extension, those two are on the extension's own options page ("What Stardust keeps of you"), and the view's buttons open it:
everything of a person's reaches across sites, and a page's scripts can drive the overlay, so the extension's background never forwards
`memory/mine` or `memory/forget` for a page (`docs/security.md`, "The extension"). The file there holds `memory/mine` and their taste; the
site's items stay in the view. Without the extension (a page that mounts the overlay itself) the view does both, with that page's own
sign-in.

Preferences unused for long fade too: one stated more than 180 days ago is left out of the brief (its record stays as history). A rule the
site's `DESIGN.md` already holds, as Stardust reads its design system, counts as merged: the brief leaves it to the design system and the
view says it is in `DESIGN.md`.

An answer in the conversation reads the same records and the same site items as this view, from the same place. Something agreed for
the site that an answer names is a row of this view. A record it names is a row here only when the view lists it (a preference, a thing
ruled out, what people with access saved and decided): a person's other records (a comment, a run) are read by the answer and have no
row. The answer's label can open the view at a row only for those that have one.

## Limits

- **Scope:** one site per person. Preferences that follow a designer across sites are not there yet, nor taste. The site's own memory is
  described above; comments' records are not shared with the site (only the other actions' records are).
- **Recall** matches words, not meaning; similar requests (a vector index) come later.
- **Records without a database** stay in their browser's list, and are not copied in when a database comes.
- **Preferences in words** can repeat or contradict each other across threads and pages: nothing merges them, and only taste's
  contradictions (a trait and its opposite) are asked about. Unused ones fade from the brief after 180 days.
- **Deleting a comment** deletes its record. A reset clears the page's records.
