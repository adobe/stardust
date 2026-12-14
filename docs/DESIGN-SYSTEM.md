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
- **A folder on disk**, for local work: `SL_DESIGN_DIRS` maps a site (or a site at a branch) to its `design/` folder.
- **Neither:** Stardust works as before, without the design system, and the overlay says once per site what a token would give.

One GitHub call resolves `design/` at the branch to its tree SHA, which also proves the token can read the repository. The parsed
pack is cached under that SHA (`design:<source>@<sha>`, `packages/server/src/design.mjs`), so a second call reads the files only
when the folder changed. A token GitHub refuses, or one that cannot see the repository, is said once in the overlay.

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

- **New blocks** (`block.mjs`): named for what they are, never a block or contract the site has; CSS kept to `.<name>`; the module an
  ES module with a default export, importing only the site's own scripts, within the rules for generated scripts; a contract the
  schema accepts (unknown fields dropped and said); sample content as an author writes it, with no script or handler. The reference
  document says Stardust made it and carries its intent as the first requirement, marked for review.

What a check changed or found is shown under the answer in its card.
