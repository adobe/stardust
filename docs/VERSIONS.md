# Versions

Versions are named snapshots of the page, like tags in Git. The designer opens one, keeps changing, and saves over it or as a new one.

## The model

- **What the page shows is the work in progress:** the changes switched on (each change's Show switch; in the new interface, behind
  its switch, a change is taken off by its card's Undo and shown as it was by Compare, which stores nothing) and, on a page with a
  redesign, the redesign under them.
- **A version** stores which changes are on (with their edits) and the redesign, if any; a name, a date, and how many changes. Stardust
  names a new version from what its changes did ("Warmer hero, tighter tracking"); the designer can rename it (click the open version's
  name, Enter saves, Escape leaves it).
- **Edited since…:** once the page differs from the version it came from (Original when none), the versions icon gets a dot and the menu
  starts with *Edited since ‹name›*, **Save** (over that version) and **Save as new**. With the new interface the dot is on “Versions”
  on the toolbar, the toolbar’s line of words counts the parts that are changed, and the tooltip of “Versions” names the version that
  is shown.
- **Unsaved:** opening another version with edits not saved keeps them, automatically, as one *Unsaved* entry; opening it brings them back,
  and while it is open the menu starts with *Unsaved changes since ‹version›*, **Save** (over that version) and **Save as new**; any save
  clears it.
- **A point on the line** (the new interface, behind its switch): the page has one line of undo (`NEXT.md`, “the undo line”). Saving a
  version puts a mark on it; opening a version is a step on it, so ⌘Z goes back to what was open before, with its unsaved work. Undo
  changes the page, never a saved version.
- **Link:** each version copies a link that opens the page in this comment space at that version (`#space=…&sl-version=…`).
- Redesigns ("Redesign 1") are versions in the same list.
- The menu stays open through every action, so the designer sees what happens: the row acted on lights up softly and fades, Save / Save as
  new read *Saving…* until the row appears.

**The new interface (behind its switch, December 2026).** Versions is a card above the toolbar with the same rows, the newest first and
Original last. Its head says what is not saved yet (“Not saved yet · 2 parts changed”) and holds Save and Save as new; after a save it
reads “Saved as a version, named from what changed”. The open version's row is outlined and has Rename and Copy link (the link the list
above names). “Saved” means kept in Stardust: saving a version writes nothing to the site. A deployment's add-on may offer one more act
on the row, “Save to the site”, which is asked in the extension's card. A save that fails, a name that is refused and a version that is
no longer there are said in the card, beside what was pressed, and stay there until it is pressed again. At a draft shown at full size
the card does not open: a draft has no versions.

A version records which changes are on, not a copy of the page: deleting a comment removes its changes from every version.

A server may add a module that also turns a saved version into a page of the site (for example a branch and a document of an Edge Delivery
Services site). Without one, the server reports that feature off and the overlay keeps versions in its own store only.

## Where it lives

- Overlay (`packages/overlay/src/overlay.js`): `versionsMenu`, `applyView`, `saveVersion`, `keepUnsaved`, `openLinkedVersion`.
- API: `views/save` (new, over one, or the Unsaved entry; names a new version), `views/rename`; versions are the page's views
  (`views:<page>[:<space>]` in the store). `SL_OFF=versions` hides Save and Save as new.

## Changes that reach every page

A change can be made for the selection on this page, for every block of its name, or for the site's shared styles
(`PROMPT-SCOPE-LEVELS.md`). Block and style changes are kept for the site, not the page (`sitechanges:‹site›[:‹space›]`; on an Edge Delivery
Services site the site is `‹org›/‹site›`, and a change made on a branch stays with that branch's pages while `main`'s show on every branch):
`{ proposalId, threadId, page, pageUrl, level, block, ops, note, shown, at }`. `site/changes` returns them for any URL, and the overlay
applies the shown ones before the page's own, on pages it has never seen too. Show, delete and reset keep the list in step, and every reply
to a comment on another page of the site reads them (`siteChangesText` in `memory.mjs`). A version includes the site's block and style
changes that are shown, even those made on another page, each with its reach.

**The check.** Before the usual page check, an answer at block or style level is sorted into layers: at block level every rule must stay
inside the block, at style level it must be global, nothing left over, narrowed or swapping an image, and no edit of the page's words at
style level. A miss goes to the single repair round with the reason ("a rule reached outside the cards block: …"); still missing after it,
the change is switched off, since it would land on every page.

## A changed page, saved as a version

A plain change asked of a page on its board (no number, no variants named) makes **a changed page**: one draft of the page answering the
request, made by the variants agent with its brief and plan (`variants/make` with `output: 'changed-page'`), drawn under the page on the
board and looked at and gated like variants. Saved, it becomes a version of the page, the page itself untouched until it is promoted:

- its document among the page's versions in the site's drafts (`/drafts/stardust/<page path>/versions/<slug>`, below), and the branch
  `sl-<slug>` of the site's code with the draft's new looks and blocks, or, with none, one commit of the page's code as it is, so the
  version's own address serves it (`https://sl-<slug>--<site>--<org>.aem.page/drafts/stardust/<page path>/versions/<slug>`;
  `site-write.mjs` `versionOf`);
- written by the extension's background with the person's tokens once they confirm (kind `version`, `docs/WRITES.md`), else by a
  deployment's own write route;
- told to the server with `variants/written` (`version`): the set keeps it, and the page's versions list it as `kind: 'changed'`, which
  opens its address rather than switching changes on the page; saving changes over it makes another version.

The new interface calls this act “Keep as the page”. It does what is written here and no more: the page people see changes only when
the version is promoted, which is not built (below). The card says so before the person agrees.

Promoting a version (its document over the page's, its branch merged) is not built: it stays an explicit action for later. When it is,
it copies the version's document over the page's path and must take out what the draft carries for its own place (below): the rows of the
page's path, `Robots` and `Canonical`.

## Where drafts are kept

Everything Stardust writes to a site that is not yet a page is under `/drafts/stardust/`, mirroring the page's path, apart from the
site's own tree (`site-write.mjs`: `DRAFTS`, `variantsFolder`, `versionsFolder`, `versionOf`, `draftOf`):

| What | Where |
|---|---|
| a variant of a page | `/drafts/stardust/<page path>/variants/<set>/<name>` (the home page's: `/drafts/stardust/variants/<set>/<name>`) |
| a version of a page | `/drafts/stardust/<page path>/versions/<name>` (the home page's: `/drafts/stardust/versions/<name>`), its code on `sl-<name>` |
| a new page | its final path, as before |

Why there: the Edge Delivery convention (the boilerplate's index leaves `/drafts/**` out of the query index, search, lists and the
sitemap), no collision with a real page, one folder for permissions and cleanup, and promotion a copy over the page's path.

**A draft carries what the page's own path decides for it.** Away from the page's path, what a site decides by path no longer reaches
the draft: bulk metadata by path (template, theme, locale…), and a nav or footer found from the address. So a draft's document has them
as its metadata: the overlay reads the page's head (which holds the page's own metadata and what bulk metadata gave its path) and the nav
and footer the page loaded (named as `nav` and `footer` when no metadata names them), the server keeps of these how the site draws the
page and not what is the page's own (its title, description, indexing, social cards: `drawnMetaOf`), and they are written as rows of the
draft's metadata block (a variant's and a changed page's when it is made; `withDrawnMeta` adds the rows a copied document lacks). A
variant also says `Robots: noindex, nofollow` and names the page as its `Canonical`. What a site's scripts read from the address itself
(a language taken from the first folder, the nav item marked as the current section) cannot be carried by a document.

**The Versions menu lists the folder.** With the extension, the menu also lists the page's versions as DA lists
`/drafts/stardust/<page path>/versions/` for the person (the background's `listVersions`: read only, that folder of the tab's own site,
their own Adobe sign-in), under this browser's own versions: one saved from another browser or by a teammate is there too, and opens on
its branch.

**What was written before stays where it is**: a variant beside its page (`<page>/variants/<set>/<name>`), a version in a folder of its
own (`/<name>/<page path>`). Nothing is moved or removed: those are still read, listed, saved again where they are and offered for
removal (`draftOf` reads both places of a variant; `versionPlaceOk` and `versionOfBefore` name a version's place from before, which an
extension from before these still writes to).

