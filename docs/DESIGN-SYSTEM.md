# The site's design system

Stardust follows the design system a site keeps in its `design/` folder, as the stardust skills write it (adobe/skills #856):
`DESIGN.md`, `PRODUCT.md`, `context.json`, `tokens/tokens.json` and a contract per block in `components/<block>.json` and `.md`.

## Where it is read from

- **GitHub, with the designer's own token.** The host sends it with a request (`x-sl-gh-token`); the server uses it for that request and
  never keeps it. The page's address gives the repository and the branch (`<ref>--<site>--<org>.aem.page` → `org/site` at `ref`), so a
  page on an `sl-*` branch reads that branch's design system. `SL_DESIGN_REPOS` maps a site to another repository.
- **Uploaded in Stardust** (the menu's Design system, routes `design/upload`, `design/state`, `design/remove`): a design/ folder uploaded
  from the creator's computer, checked (only a design system's files, JSON that parses, at most 400 files and 4 MB) and kept in Stardust's
  store for the site, so everyone working on it reads it, whatever their access to the site's repository. The site's repository comes
  first when it has a design/ and can be read.
  In the new interface the upload is on the site: the root's card ("The design folder"), or the standing line's "Add a design
  folder" when none was read.
- **A folder on disk**, for local work: `SL_DESIGN_DIRS` maps a site (or a site at a branch) to its `design/` folder.
- **Neither:** Stardust works as before, without the design system, and the overlay says once per site what a token would give.
  What the site's own CSS gives every page is still read (below), and a new block is made on it.
  In the new interface the site says so in one standing line and still shows what the site's own CSS gives every page, each
  value marked "read from the CSS", and what could not be found.

## What the site's own CSS gives every page

A site's `design/` folder can be out of reach (a private repository and no token, a token GitHub refuses, no folder at all); its
stylesheets never are, for whoever can open its pages. `packages/server/src/site-css.mjs` reads them: the stylesheets the page's head
links, the ones an Edge Delivery site loads by convention (`/styles/styles.css`, `/styles/fonts.css`, `/styles/lazy-styles.css`) and what
each imports, from the site's own origin only, a dozen files at most, kept ten minutes where they were read. Only an Edge Delivery
site is read by the server; a run reads through the creator's browser where the server is refused (a site behind a login), and a
request on a new block's board carries the custom properties the browser sees on the page's root, which stand in when nothing else
could be read. From them:

- **the custom properties** defined where every block of a page gets them (`:root`, `html`, `body`, `main`), by name, with their
  first value;
- **the site's button**: whether its shared styles draw `a.button`, and the kinds it has (`.primary`, `.secondary`);
- **its fonts**: whether any font file it declares has a bold weight, and which custom properties are one of its font families (a
  site whose heavier cuts are families of their own has no bold: `font-weight: 700` there is faked by the browser).

The model gets them in words with a new block's request and from `read_design` (after the design system when there is one, alone
when there is none), for the new-block board and for a new page's blocks alike.

One GitHub call resolves `design/` at the branch to its tree SHA, which also proves the token can read the repository. The parsed
pack is cached under that SHA (`design:<source>@<sha>`, `packages/server/src/design.mjs`), so a second call reads the files only
when the folder changed.

**When the repository cannot be read with the token that came** (GitHub refuses the token, does not show it the repository, or does not
answer), nothing stops: Stardust follows the design system it has without that token, the repository's own first (`designOf`,
`sourceFor`'s `instead`):

1. what the creator's browser last read from the repository (kept a week);
2. what was last read here with a token that worked (`designlast:<site>@<ref>` points at that pack);
3. the one uploaded for the site;
4. the repository as anyone reads it, when it is public and the token was refused (GitHub's REST trees and raw files, no token).

The read then says `instead: { code, of }`, and `designNote` puts it in words that say what was checked: the token, never the person's
account ("GitHub does not accept the GitHub token the extension has (it has expired or was revoked): Stardust follows the design system
as it was last read from the repository. Replace the token in the extension's options (GitHub: Replace)."). A run's `design` event
carries that `note`, its thread keeps it, the Design system dialog shows it (in the new interface: the site's standing line), and the overlay offers **Use another token**, which opens
the extension's options at their GitHub part. With nothing kept anywhere, what is made is made without the design system and says so.
Only a run asked to require the design system (`requireDesign`) stops for it.

## What the model gets

In a thread reply: DESIGN.md's Overview, Colors, Typography, Shapes, Elevation and Do's and Don'ts; the tokens with their custom
property names, roles and descriptions; the target block's contract and reference document. On a block's canvas (new looks) all of
DESIGN.md. Each part is named as the design system's, so the model can say which rule a change bends.

## Its rules, checked in code

`packages/server/src/checks.mjs`, on every change Stardust makes, whatever the model wrote:

- **Tokens only.** A raw value that is exactly one of the site's tokens is written as that token (`#081e3d` → `var(--color-navy)`),
  only with a token of the property's own kind, read from its name: spacing for gaps, padding and margins, radius for corners, the
  type scale for font sizes, line heights, letter spacing, font families. A colour no token has is reported, not changed.
- **Declared looks only.** A change kept to a variant names a look the block's contract declares, or a look made in Stardust.

- **New blocks on the site's own names** (`block.mjs` with `site-css.mjs`), wherever one is made (the new-block board, a new page, a
  variants run), whether or not the design system was read. Refused, with what the site has instead, so the model writes it again:
  a `var(--…)` of a name neither the site's CSS nor the design system's tokens define (a literal fallback does not save it; the
  block's own properties, set in its CSS or by its module, are its own); a button drawn from scratch (a link, or a class named for a
  button or a call to action, given a ground and padding) where the site has its own, unless the block's note says the link is "not
  a call to action"; a bold `font-weight` where the site's fonts have none. A colour written as a literal that one of the site's
  custom properties already has is written as that property, also when there is no design system (the site's colour and font
  properties stand in for tokens); a colour none has is reported. A look added to a block made before is checked for what it adds.
  When nothing of the site could be read (no design system, no stylesheet, no property from the browser), nothing is checked.
- **Said before making.** On a new block's board, a design system that was not read is said in the thread before anything is made,
  once: what could not be read and why (no GitHub token, a token refused, no `design/` folder), what the block is made on instead
  (the site's custom properties and its button, or the page's styles alone when its CSS could not be read either), and how to give
  the design system (the token in the extension's options, or an upload). A toast says it in a line when the run starts. In the new
  interface it is a line that stands on the toolbar while it is true, with the way to give or replace the GitHub token; once the
  design system is read the line goes.

- **New blocks** (`block.mjs`): named for what they are, never a block or contract the site has; CSS kept to `.<name>`; the module an
  ES module with a default export, importing only the site's own scripts, within the rules for generated scripts; a contract the
  schema accepts (unknown fields dropped and said); sample content as an author writes it, with no script or handler. The reference
  document says Stardust made it and carries its intent as the first requirement, marked for review.

What a check changed or found is shown under the answer in its card.
