# The redesign project

A redesign of a site's design system, explored in Stardust Live as in a design tool, on the real site, and then applied to the whole site.
Every other output is one request and one draft. A redesign is days or weeks of exploring, so it is a **project**: a draft design system that
several people change, with its own versions and its alternatives side by side.

## The draft

Code: `packages/server/src/draft.mjs`, the routes `design/draft*` in `handlers.mjs`, the "Redesign" part of the menu's Design system.

- **A named direction**: a copy of the site's `design/` folder (`DESIGN.md`, `PRODUCT.md`, `context.json`, `tokens/`, `components/`) and the
  CSS it drives. It starts from the site's design system as Stardust reads it (the repository with the person's token, what their browser
  read, or the one uploaded for the site), or from an empty one when the site has none (asked first).
- **Kept in the memory database** (D1 on a Worker, SQLite on a Node host: the tables `drafts`, `draft_versions`, `draft_blobs`), **shared by
  everyone signed in on the site**. A version is a row, never rewritten: a change inserts the next one, and when two changes take the same
  number at once, the second is made again on the first, so none is lost; the draft is its newest version. A version names its files by the
  hash of their content (one row per distinct file: a change to one token stores only `tokens/tokens.json` again); a file is at most 1.5 MB, as
  a D1 row holds 2 MB. Without a database, the store's keys (`designdrafts:<org>/<site>`, one value per draft): on a Worker's KV a read can
  return the value from before a write for up to a minute, and two changes at once can lose one.
  Anyone signed in may change a draft; pushing it to the site's repository needs GitHub access (`MEMORY.md`, "The site's memory").
- **Alternatives** are sibling drafts: a copy of one (`from` it), changed on its own.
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

- **The CSS it drives** (`draftCss`): its tokens as the custom properties the site's CSS reads (each token's own name, from the pack), on
  `:root`, then the stylesheets it adds. A page or block drawn with the draft gets that CSS after its own.

Routes: `design/drafts` (the list), `design/draft { id }` (one: its files, CSS, versions), `design/draft/new { name, from?, empty? }`,
`design/draft/change`, `design/draft/restore { id, version }`, `design/draft/rename { id, name }`, `design/draft/remove { id }`.

## Still to come

The board rooted on the draft (its specimens, the site's blocks and one page per page type drawn with it), coverage, pages migrated as
drafts, and the push to a design branch with the approved examples and the prompt for the whole-site run.
