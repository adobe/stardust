# Writes: where a page and its code are written from

Saving a draft to DA, saving a new page, and saving a set's new code (a branch and its pull request) write to the site as the person. With
the extension, its background writes them with the person's own tokens; the server writes them where there is no extension (a page that
loads the overlay itself, the viewer) or the extension cannot. Either way the server keeps the record of what was written, so shared state
and memory stay whole.

## The operations

Named operations of the extension's background (`packages/extension/writes.js`), asked by the overlay through the bridge like the reads in
`INPUTS.md`. Each takes the site of the tab that asks (its host, `<ref>--<site>--<org>.aem.page`), refuses any other, and needs a grant:

| Operation | Writes | Sent to |
|---|---|---|
| `confirmWrites` | nothing: shows the person what will be written where, as whom, in the extension's own card; a yes gives a grant (these targets, this tab, ten minutes). The plan hands over what each document holds (`html`) and names its images (`pictures`), in every build; the card is shown a digest of each document and of the images' addresses (`sums`, `pictures`), and the yes is kept for those digests | — |
| `writeImages` | the images the plan named (their addresses make the grant's digest), once, into the site's DA media folder (`media/stardust-live/`, named by their content), read from the Stardust server or the page's own site only | `admin.da.live` |
| `writeDocument` | one document at a path the grant names (a new page's only where no page is): the content whose digest the card was shown, once, its images where `writeImages` put them. A set's variant among the site's drafts is written again; one beside its page (a set from before: the plan the card is shown names those paths, `beside`) only where no document is, or again where the server's record of a set of the tab's page names it as a variant written at that address (`own` in the plan the card is shown; the background asks the server's `variants` route for the page, in the space the plan names) | `admin.da.live` |
| `preview` | the documents' preview, never published | `admin.hlx.page` |
| `writeCode` | a set's or a new page's new blocks and looks on the branch the grant names (`sl-…`, never the site's own branch), the code the card showed (pinned by its digest); Code Sync asked for the branch | `api.github.com`, `admin.hlx.page` |
| `openPullRequest` | that branch's pull request for the site's code owner, with the title and the text the card was shown (`code.pull`): both are made from the pieces the grant's digest pins (`site-write.mjs` `pullWords`), and the grant keeps their digest too. A redesign's push (`writeDesign`) takes its title and text from the plan, shows them in the card (`pull`) and pins them the same way | `api.github.com` |
| `writeRules` | rules agreed for the site into its `design/DESIGN.md` (under Do's and Don'ts), on `sl-design-rules` with its pull request (`MEMORY.md`, "The site's memory"); needs only the GitHub token | `api.github.com` |

One read goes the same way, without a grant since it writes nothing: `listVersions`, the page's versions as DA lists their folder
(`/drafts/stardust/<page path>/versions/`) for the person, for the Versions menu; only that folder of the tab's own site, sent to
`admin.da.live`.

Where the documents go: a set's drafts among the site's drafts (`/drafts/stardust/<page path>/variants/<set>/<name>`), a version among
the page's versions there, a new page at its final path (`docs/VERSIONS.md`, "Where drafts are kept"). Kind `drafts` takes only a
variant's path, there or (a set from before) beside its page.

A changed page saved as a version uses kind `version` (`docs/VERSIONS.md`); a block's own code (Save code on its board) uses kind `block`:
its new looks and revisions on `sl-block-<name>` with a pull request, no document written (a new look is for authors to apply), the server
told after (`block/written`; `made`: the name of a direction or a new block whose code this was, so its own record says that it is saved; `ago`: how long ago, in ms, the code was read, so that a change made since is not taken for saved; with it a second save is recorded too and `saved` counts what is on record; `asked: false` with it: no pull request, so it is written and not saved. `page/written` and `variants/written` with a version take `preview: false`: written, and its preview did not come). Before that card, the overlay draws the change as drafts on the pages it changes most (the most viewed that
use the block, from its evidence) and checks it there on a desktop and a phone.

The composition is the server's own (`packages/server/src/site-write.mjs`: branch names, the files of new blocks and looks, the looks declared
in the design system's contracts, the commit, the pull request's words), copied into the extension's `shared/` by its build: both paths write
the same thing.

## Removing what was written

The same background removes what a person wrote, when they delete everything of theirs and say so (`removeWritten`, asked by the
extension's options page only; `RETENTION.md`, "Removed by the extension"): a draft's preview and document, a Stardust branch and its pull
request, with the same two tokens going to the same hosts. Nothing published is touched, and no branch Stardust did not make. A document
is removed only when its address is on the site it is listed under and is the document its listed path names; a pair that does not match
is left, with why.

## The tokens

- **The server keeps no Adobe token**: a session says who, nothing more. Where a deployment's server writes as the person (the fallback
  below), the background sends the token with that request (`x-sl-adobe-token`), only on the routes a plugin names (`adobeRoutes`), only
  for the tab's own site; the server takes it for that request alone, after checking it names the session's own person.
- **Adobe**: the sign-in trades the token for a Stardust session, and the background keeps the token in `chrome.storage.session` (memory
  only, gone when the browser closes; not readable by content scripts or the page) for as long as that session. It is sent to
  `admin.da.live` and `admin.hlx.page` only, by these operations, and dropped on sign-out or when the server no longer knows the session.
- **GitHub**: the token the person gave the extension (in its card or options, kept in `chrome.storage.local`; or one kept for the browser
  session only, in `chrome.storage.session`), sent to `api.github.com` only.
- The page never holds either: it gets results (where a page opens, a branch, a pull request), never a token.

## The confirmation

`confirmWrites` hands what it means to write to a plugin's `confirmWrites({ plan, sender })` (`packages/extension/plugins.js`), which shows it
in a page of the extension the site's page cannot read or click. Only a yes there gives a grant; the other operations refuse without one
(`not_confirmed`). A build without such a plugin writes nothing itself.

For new code the plan carries what each file gets (`plan.code.parts`, from `site-write.mjs` `codeParts`: a new file whole, for a file the
site has what is added to it, and whether it is a script), made from the very blocks, looks and revisions the grant's digest pins. A card
can so flag every script the save adds or changes, new ones told from changed ones, and let the person read what will be written before
they say yes: a script runs in the browser of everyone who opens a page that uses it.

What a card says, and in which order (the new interface, `NEXT.md`, December 2026). The plan may carry `says`: up to six lines, each a name and
a few words, that say what is in the save as the person knows it ("Heading: Size 40 → 52 px"), and `left`: what could not be written, one
sentence for each change. They come from the page, like the name of a version, and a card draws them as text, under the count it made itself;
characters that hide or turn text are taken out. A card built for the new interface asks first who the save reaches, then shows what is in it,
then as whom; where it goes exactly (each path, the branch, the repository, the files, what each file gets) stands behind one fold, "Details",
word for word as before. The scripts a save adds or changes are flagged outside the fold. What the background checks, pins and writes does not
depend on `says`. The new card is drawn only by a build whose `config.json` has the switch, and only such a build hands `says` on.

## Nothing merges itself

A write to a site's repository is a commit on a branch of Stardust's own (`sl-…`, made, or moved only when Stardust made it) and, for a
set's code, a block's, rules and a design system, a pull request for the site's code owner. No write merges a pull request, asks for one
to merge itself, or moves the site's own branch: `packages/server/test/code-parts.test.mjs` pins the calls each write makes to GitHub.

## The fallback, and the server told

The overlay asks the server to write (`pages/write`, `pages/code`, in a deployment that has them) when the background answers `no_site` (a
page off an Edge Delivery site) or `no_confirm` (no card in this build), and when there is no extension or one without these operations.
A no in the card ends the save quietly. `no_token` (no Adobe token kept: the browser was restarted since the sign-in, and the token is in
memory only) is not the server's to help with, since it keeps none: from the background or from the server's own answer, the overlay says
to sign in again and offers the way. In the new interface it says so as a line that stands on the toolbar, with the sign-in's button, until the
person is signed in again; any other refusal is said beside the control that was pressed, or in the card of what was being saved. The codes are
what the overlay acts on: a sentence may be reworded, a code may not. A server asked to write with a session alone (a page without the extension) answers `no_token` too.

After a write from the browser the overlay records it on the server, as after the server's own: `variants/written` (the drafts written and
where they open; a set's branch and pull request) and `page/written` (where the new page opens, its branch), each with `via: 'browser'` or
`'server'`. A set's code written again after a review stays on the server's path. A deployment whose server writes should let no page
write through it: its extension plugin can hold those calls for its card (`beforeApi`: ask the route what it would write, show it, send
the held call only on a yes, with a confirmation header the server requires from an extension), as ours does; the overlay ends a held
write the person declined (`code: 'not_confirmed'`) quietly, and after a review says the fix is drawn here and the branch as it was.

The server keeps of these only what it knows to be the place: an address on the request's own site, at the variant's own path, the new
page's planned path or the version's derived place; a branch named `sl-…`; a pull request of the site's repository. Another address, path,
branch or pull request is refused with a 400 and nothing of the call is recorded (`RETENTION.md`, "What a person wrote to sites").

## A direction of a block

From a block three things can be made, and each is saved its own way:

- **a variant** (a look): a class layered on the block, applied by authors. Saved by adding its rules to the block's stylesheet and
  declaring it in the block's contract (Save code, the block's branch `sl-block-<block>`);
- **a direction**: the block itself rewritten (its whole stylesheet, its module, its contract), a block in its own right beside the one
  it comes from. While it is a draft it is a block made in Stardust under a name of its own (`<block>-<slug>`, `block.mjs`
  `directionArgs`), so its rules and the block's never meet on a page that draws both. Saved, it is the block's own code again
  (`directionAsBlock`: the block's name in its selectors, its module's selectors, its contract and its reference document), written
  over the block's files on a branch of its own (`directionBranch`: the block and the direction, or where a site's names leave no
  room, the block's name cut and a few letters of its own), with a pull request that says choosing it replaces the block's code. The
  confirmation card shows each file as taking the place of the site's. A new block may never take a file the site has; a direction's
  files are the only ones that do;
- **a block spun off**: a copy under the name the person gave it, independent from then on: a new block like any other, saved in a
  folder of its own. From its node it is saved on a branch named for it (`sl-block-<name>`), with its pull request; a name the site
  already has is refused.

`madeOf` (site-write.mjs) turns a direction into the block's own code wherever code is listed, shown or written, so the card, the
digest the grant pins and the write all see the same files.

