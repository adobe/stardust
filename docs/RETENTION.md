# How long things are kept, and deleting a person's

Stardust keeps what people work on so the work goes on tomorrow. Some of it should not be kept forever: what people upload, and what is
read from a site only they can open. And a person can have everything of theirs deleted. Code: `packages/server/src/retention.mjs`; the
hosts' stores (`packages/node/server.mjs` `fileStore`, `packages/worker/src/engine-proxy.mjs` `kvStore`, `sharedStore`).

## What is kept how long

| What | Kept | Counted from |
|---|---|---|
| An uploaded image (`img:<hash>`), a file attached to a message (`ref:<board>:<id>`), an image swapped in Figma | 30 days (`SL_UPLOAD_TTL_S`) | when it was last given: given again, it is kept from then |
| What holds the content of a **site behind a login**: threads, versions, variant sets and their data, drafts, the changes kept for the site, captures, the site's map, its design files as read, a redesign's drafts and migrated pages | 7 days (`SL_PROTECTED_TTL_S`) | its last write |
| The same of an open site | kept | |
| A draft that was taken away (a variant, a new page's draft, a draft of the design system): `removed:<page>:<space>`, `removed:<org>/<site>` | 7 days, thirty at most (`removed.mjs`) | when it was taken away. It can be put back until then (`removed`, `removed/back`, `design/draft/removed`, `design/draft/back`) |
| A person's memory (records, preferences, taste), what is agreed for a site, skills, usage data keys | kept (the memory until the person deletes it) | |
| A person's model use (`MODEL-USAGE.md`) | kept; after they delete everything, the week's totals only, until the week is over | |

An upload past its time no longer counts toward the person's 200 MB (`MODEL-USAGE.md`).

**How.** A host's store keeps a value for a time: `put(key, value, { ttl: seconds })`. A Worker's KV ends the key itself; a thread, which a
Worker also keeps in its Durable Object, has its end beside it there and is deleted when read past it or by an hourly look; the Node
host's file store keeps the ends in `_expires.json` and deletes the files when read past them and every hour. What a database holds of a
site behind a login (a redesign's drafts with their versions, migrated pages, coverage and pushes) is deleted by `sweepRetention`, looked
for once an hour while requests come, with the uploads' rows past their time.

## Is a site behind a login?

Known per host, with when and why (`protectionOf`), kept a day:

- its host is a login proxy's (`<ref>--<site>--<org>.preview.aem.new`): yes, by its name;
- else this server reads the page once, with no credentials: answered `401` or `407`, or sent to a sign-in on another host (a
  redirect whose address reads as a login), it is; answered otherwise, it is not. A `403` alone does not count: sites that keep automated
  readers out answer it to a server and open to a person's browser, and their threads must not get an end;
- a read that fails (no answer, a server error) says nothing: what was known stands;
- a run whose own read was refused that way (`401`, `407`, a sign-in) and answered by the person's browser instead marks the site (`markProtected`);
- this computer's own pages (`localhost`) are never asked about; a deployment names hosts that refuse it for another reason than a login in
  `SL_OPEN_HOSTS` (comma-separated).

A request's store (and a run's) is made for its page (`storeFor`): when the site is behind a login, every key it writes gets its end,
except what is not the site's content (`isContentKey`: sessions, usage, access as checked, usage data keys, skills, what is agreed for a
site, a person's memory and taste, uploads and the board, which have their own time). The site is asked about only when something is
written.

## One site's content of one person, dropped at once

`dropSiteContent(ctx, { url, person })` deletes what the store keeps of the site in that person's browsers' spaces (threads, versions,
variant sets and their data, the changes kept for the site there), on every host and branch of the site. It is for when a person's access
to a site ends: whatever checks access calls it. Their memory of the site stays theirs; what everyone on the site shares stays for those
who still have access. It needs a store that lists and deletes (`{ keys: 0, unsupported: true }` otherwise).

What a person keeps of a site as their own (a personal reach: `docs/security.md`, "Who sees a site's data") is named with their own id
as a browser space's keys are with the space: it goes with the site's content dropped here, and with everything of theirs below (the
design drafts and what is "agreed for the site" that a database keeps as theirs too). The access check calls this when a yes kept for a
person becomes a no (`site/access`), for a site behind a login.

## Everything of a person, deleted

`POST /api/memory/forget { all: true }` (`forgetEverything`) removes what this server holds of the signed-in person and answers what was
removed, in counts:

| | What goes |
|---|---|
| `memory`, `browsers` | their records, pages, findings, intents, taste, access as checked; their name and email; the claims of their browsers' spaces |
| `keys` (`threads`, `versions`, `sets`, `board` among them) | every key written in their browsers' spaces: threads, versions, variant sets and their data, drafts and what was taken away in the last week, the changes kept for a site there, their inspiration board and the files on it |
| `uploads` | their uploads that have gone from the store: an image nobody else gave in its time, a file attached to a message on a board that is theirs. The account of them goes whole |
| `captures` | captures made in their browsers |
| `conversations` | the engine's conversations of their threads (below) |
| `usage` | the rows of their model use |
| `sessions` | every session of theirs, this one too: they are signed out |

- **What they made the site's stays the site's**: what is agreed for a site, a draft design system, a site's skills.
- **Usage totals stay for the week**, under a one-way hash of who they are (`hashOwner`; `SL_HASH_SALT` salts it): the day's total (the
  day's cap for everyone reads it), this week's per day, and the requests of the last hour. So a delete never frees a limit. They hold no
  content, and go when the week is over.
- **A store with many keys**: a call deletes up to 500 and answers `more: true`; the client calls again until it does not.
- **The engine's conversations.** The engine's library keeps conversations as rows of its own tables and has no call to delete one:
  `engine.forget(ids)` deletes a conversation's rows (entries, runs, documents and their revisions, what it started) in one transaction,
  through the same database handle the library uses. A conversation with a run still going is stopped and waits; so do all of them when
  the engine cannot delete yet (a Durable Object still on the code from before a deploy). Those wait in the store (`engine:forget`) and are
  deleted when the engine next starts.
- **A deployment's own**: an auth ends the person's sessions (`auth.forget`); whatever a deployment keeps beside core (a usage log) it
  deletes itself, around this route.
- Without a database the store keeps who has a browser's space (`space:<name>`, `docs/security.md`): the keys of every browser of
  theirs go, from whichever one they ask, as with a database.
- **Uploads.** The person's account of uploads names an attached file with the board it is kept on (`ref:<board>:<id>`), so it is found
  whether the request names that board or not. It goes when the board is theirs: one of their browsers' spaces, their own id, or an id a
  client makes at random that is no other person's browser. An image goes when nobody else gave the same one in its time: the
  database's account says so, and without a database the store keeps who gave an image beside it (`usage:gave:img:<hash>`, for the
  image's own time). `uploads` counts what has gone from the store. What is not theirs alone stays for its own time, and the answer says
  how many (`kept.uploads`): an image somebody else gave too (or one already there when the store's account of it began), a file on a
  board named by a plain word or that is someone else's browser, a file counted before its board was kept with it (`ref:<id>`) that did
  not go with a board of theirs.
- **A server given its database after uploads were counted.** What was counted before is in the store's accounts (a person's uploads:
  `usage:up:<owner>`; who gave an image: `usage:gave:img:<hash>`, where that was kept), and the database's account begins without it.
  With a database both are read (`model-usage.mjs`, `usageStore`): a person's uploads are the database's rows and what the store's
  account names beside them, in the delete and in the export; somebody else gave an image when the database says so, or the store's
  account of who gave it, or, where the store keeps none for it, another person's account of uploads there. An image that is already
  in the store when its first giver is counted in the database, and of which neither account names a giver, was given by someone they
  cannot name: it is never taken as one person's alone and stays for its time. The store's account of a person goes with their delete;
  at the hourly look an upload past its time leaves it, and the last one takes the account with it (one counted with no time is
  taken as given at the first look). No new upload is counted in the store, and the sizes a person may give are read from the database.
- **A store that lists only so many names.** A Worker's store lists 100,000 names at most, in the order of the alphabet (`kvStore`,
  `listMax`). When a listing stopped there, the answer says that not everything was looked at: `unseen: { listed, from, families }` (how
  many names were listed, the family the listing ended in, the families of a person's own keys it did not reach) and `note`, the same in
  words. What was listed is deleted as always. `memory/written` and one site's content dropped answer `unseen` the same way. The
  options page shows `note` (and `kept.named`, `kept.uploads`) under the counts. Its first line says that everything is deleted only
  when nothing stays and everything was looked at; when something stays it says what was deleted and what stays, in one sentence
  (`staysSaid`); when the listing was cut, that not everything could be looked at. The overlay's own delete shows the note and what
  stays too, and then does not say that everything is deleted.
- A key is taken as written in a browser's space only when the space is named as the overlay names one (`sp_…`) and the key's family is
  one written with the space as its last part (threads, versions, variant sets and their data and records, fixes, probes, what was taken
  away, a site's changes, and the memory's keys of before a database). A key that ends in the person's own id is theirs, whatever its
  family. What was kept under a space given any other name (one named in an address) is not matched by that name: it stays, here and
  where one site's content is dropped, and is not listed among what they wrote. The answer then says so (`kept.named`). A usage read
  (`optelread:<page>:<space>:<device>`) is matched by the space before its device, the same way.
- A space a person was given behind a name that is someone else's (`<name>:<their own id>`, `docs/security.md`) ends in their own id.
  So what they kept there is theirs: its keys, its usage reads and the captures made in it go with them, from whichever browser they
  ask, and the answer names nothing left. What the name's own person kept is not touched; their delete takes none of the second person's.
  A name stays taken after its person deleted everything, so what stayed under a name from an address is read by nobody who names it later.
- A board and what is on it go when the board's id is one a client makes at random (the extension's `bd_` and 12 hex, a browser's space
  of the overlay's) or the person's own id. A board named by a plain word (the one of a request that names none, a name from an address)
  is no one person's and stays.

## Everything of a person, exported

`POST /api/memory/export` (`everythingOf`) reads what the delete above would remove from the store: the same walk over the store's
names by the same tests (the keys of their browsers' spaces, of their own id and of their board, what the memory keeps under their name
where there is no database, their captures), each key with its value, and their account of uploads (`uploads`: id, size, kind, when;
an image they gave is their own file, its content is not copied) and the names of their browsers (`browsers`). The files they attached
to messages are taken from that account, by the test the delete uses (`ref:<board>:<id>` on a board that is theirs), whether the
request names the board or not. A board the request names by an id a client makes is read by that id alone: of what is kept on it the
export holds the board's list, what the list has, and the files the person's own account names (one counted before its board was
kept with it, `ref:<id>`, by its id); a file somebody else attached there is not in it. The keys come in the order
of their names, as many as about 4 MB take: `more: true` and `after` say where the next call goes on (`{ after }`). A listing that was
cut is said as the delete says it (`unseen`, `note`). Not in it: their sessions, the engine's conversations, their model use
(`usage/mine` has it) and whatever a deployment keeps beside core (a usage log).

"Export everything of yours" on the extension's options page puts it in its file as `kept`, beside the memory's rows (`mine`:
`memory/mine`, where the server has a memory database) and what they prefer (`taste`). A server without a database gives `kept` alone;
one from before this route gives `mine` alone. The route is the person's own across sites: like `memory/mine` and `memory/forget`, the
extension never asks it for a page.

## What a person wrote to sites

`POST /api/memory/written` lists what the person wrote to sites through Stardust, per site: the documents saved to its content (a
variant, a new page, a version saved as a page: their address, path and how they were written) and the branches written to its code with
their pull requests (a set's new blocks, a new page's, a version's, a block's own). It reads the state of every browser of theirs, so it
must be asked before everything is deleted. Stardust cannot remove those: they are in the site's content and repository, written with
the person's own access, and only that access removes them.

The list holds only what the server itself knows to be the place. When a write is recorded (`variants/written`, `page/written`,
`block/written`), an address is kept only when it is on the request's own site (the same organisation and site, any branch or host) and
at the document the server names: a variant's own path, the new page's path as its thread planned it, a version's place as derived from
its name and the page (`/drafts/stardust/<page path>/versions/<slug>`, or `/<slug>/…` for one written before; the branch `sl-<slug>`). A branch is kept only when it is named as Stardust names its own (`sl-…`), a
pull request only when it is of the site's repository. Anything else is refused (400, "nothing was recorded") and nothing of that call
is kept. `memory/written` applies the same test again when it lists: a record that holds an address on another site, or at another path
than its set, thread or version names, is left out, so it is never offered for removal.

### Removed by the extension, with the person's own tokens

"Delete everything of yours" is on the extension's options page ("What Stardust keeps of you"). After its second click the page reads
`memory/written`; when it lists anything, the page shows it (per site: the documents, the branches and their pull requests) and asks once
more, with three ways on: **Remove these too, then delete**, **Delete only what Stardust holds**, **Cancel**. Nothing is deleted while it asks.

Removing is the background's (`packages/extension/writes.js` `removeWritten`), asked by the options page alone: it is no operation a page can
ask for through the bridge. It reads the list from the server itself and removes only what the page showed and the server lists:

- **A document**: its state is read at the admin service first. One that is **published is left as it is** (Stardust writes and removes
  drafts and previews only, and never unpublishes); so is one whose state is not told. Otherwise its preview is removed, then the document
  is deleted in DA.
- **A branch**: only one named as Stardust names its own (`sl-…`), never the repository's own branch, and only when its last commit is one
  Stardust made (the mark `site-write.mjs` writes into its commits). Its open pull requests are closed, then the branch is deleted.
- **The tokens** are the person's own, as for the writes (`WRITES.md`): the Adobe token to `admin.da.live` and `admin.hlx.page` only, the
  GitHub token to `api.github.com` only.
- **Each failure is said, for the thing it is about**, and nothing is tried twice: published, not Stardust's, no right on the site. A
  missing sign-in or token (the Adobe sign-in is kept only while the browser is open; no GitHub token given) stops there: the page says
  what to do, and **nothing Stardust holds is deleted yet**, since the list would go with it.

Then everything Stardust holds is deleted (`memory/forget { all: true }`, asked again while it answers `more`), the extension signs out,
and the page says in counts what was removed on each site, what was left there and why, and what Stardust held. A server that lists
nothing, or does not know the list, gets the server's part only.

Not removed: the pictures a new page brought into the site's media folder (they are named by their content and may be shared).

## What a host's store must do

`get(key)`, `put(key, value, { ttl })`, `delete(key)`, `list(prefix)` → the keys' names. A store that names its keys without their
separators (the Node host's files: `lossy: true`) is matched by how a name starts and ends; there a browser's space is found at the end
of a file's name. There two keys that differ only where one has `:` or `/` and the other `_` are one file. So without a database, what is
kept there under a person's name (access as checked, taste, model use, the uploads' account) is one for two people whose names differ only
so: two ids that differ only so, or a person with a realm and one without whose id is so (`realm:stage:x@example.com`, of the realm
`stage`, and `realm_stage_x@example.com`: `docs/security.md`, "Signing people in"). A personal reach's site data is not: it is kept under
the person's own id (`me~<hash>`), which differs for any two people. A deployment that takes more than one IMS environment needs a store
that keeps keys as they are, or a database.
