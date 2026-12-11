# How far a comment's change reaches

When the designer comments on something, they pick how far the change reaches instead of saying it in words. On a site with a library of
its blocks (component pages, or an Edge Delivery Services site whose Sidekick config names a block library), the comment card shows a small
switch at the end of its tool row:

| Level | Reaches | What Stardust may change |
|---|---|---|
| **This page** (the default) | the selection, on this page only | anything: style, moves, inserts, words, images |
| **This variant** | every block of the selection's name with the same variant classes (`cards tagged`), on every page; no other variant | the block's look and structure, with selectors that name the block and its variant classes |
| **All ‹block› blocks** | every block of the name, every variant, on every page | the block's look and structure, with selectors that start at the block (`.cards …`) |

Where the site has no block library, there is no switch: changes stay on this page. Hovering an option outlines what it reaches on this page.
The level is kept on the thread and on each proposal made under it (`proposal.reach`).

The server also accepts a fourth level, **style** (the site's shared styles, every page: root variables, section styles, default content,
shared classes; CSS only, global selectors), which the card no longer offers.

## Rules for block and variant changes

- Structural ops (move, insert, wrap) are relative to the block and run on every instance.
- **No words or image changes:** content belongs to each page. If a block-level comment asks for a text change, Stardust says in one line
  that text is per page and offers This page; no patch.
- A colour or spacing request changes the custom property the rules use, and a `var()` uses only the page's own custom property names (a
  token name from a brief that the CSS doesn't define would make a button invisible).

## How it works

1. **The request** carries `reach: { level, block, classes?, css }`: at block or variant level the block's whole CSS as the page has it
   (every rule naming `.‹block›`), at style level the shared styles (rules not tied to any block), on top of the page's custom properties.
   `llm.mjs` adds one short set of rules per level.
2. **Kept to its reach by construction.** Whatever selectors the model wrote, every rule of a block or variant change is rewritten by the
   server to name the block, and at variant level its classes too: `.cards h3` → `.cards.tagged h3`; a rule that does not name the block goes
   under it (`.section h2` → `.cards.tagged h2`; a leading `html`, `body`, `main`, `:root` or `section` is dropped). `@media`, `@supports`,
   `@container` and `@layer` are rewritten inside; `@keyframes` and `@font-face` are kept as they are (`packages/server/src/scope.mjs`).
3. **The check.** Before the usual page check, the answer is sorted into layers: at block level every rule must stay in the block's code, at
   style level in the global styles, nothing left over or narrowed to one instance. A miss goes to the single repair round with the reason
   ("a rule reached outside the cards block: …"); still missing after it, the change is switched off, since it would land on every page.
   The overlay also renders every variant of the block from the library once, out of sight, takes the change off and puts it back, and says
   on the card which variants it reached.
4. **Kept for the site**, not the page (`sitechanges:‹site›[:‹space›]`; on an Edge Delivery Services site `‹org›/‹site›`, and a change made
   on a branch stays with that branch's pages while `main`'s show on every branch). `site/changes` returns them for any URL; the overlay
   applies the shown ones before the page's own, on pages it has never seen too. Show, delete and reset keep the list in step, and comments
   on other pages of the site see them (`memory.mjs`, see `MEMORY.md`).

## Examples

- On a card, "make the card titles larger" at **All cards blocks**: `.cards h3 { font-size: … }`, on every page with a cards block.
- On a tagged card, "make the tag pill green" at **This variant**: `.cards.tagged .tag { … }`; untagged cards elsewhere don't change.
- On the hero, "make the headline bolder" at **This page**: a rule for this hero on this page only.
