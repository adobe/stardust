# How far a comment's change reaches

When the designer comments on something, they pick how far the change reaches instead of saying it in words. On a site with a library of
its blocks (component pages, or an Edge Delivery Services site whose Sidekick config names a block library), the comment card shows a small
switch at the end of its tool row.

In the new interface (`NEXT.md`) the reach is one icon on the ask's line, at the part and in its card, shown only where a wider reach
exists. It opens the same choices as a list headed "The change reaches": This page; the blocks with this look; all blocks of the name,
with the number of pages they are on where the site's map says; on the block's own board, a new look.

The levels:

| Level | Reaches | What Stardust may change |
|---|---|---|
| **This page** (the default) | the selection, on this page only | anything: style, moves, inserts, words, images |
| **This variant** | every block of the selection's name with the same variant classes (`cards tagged`), on every page; no other variant | the block's look and structure, with selectors that name the block and its variant classes |
| **All ‹block› blocks** | every block of the name, every variant, on every page | the block's look and structure, with selectors that start at the block (`.cards …`) |
| **New variant** (on the block's canvas) | no block that exists: a new look, shown where its class is put on a block | the new look's CSS, with selectors that start at the block and its new class (`.cards.text-only …`) |

Where the site has no block library, there is no switch: changes stay on this page. A block's canvas (`?sl-component=‹block›`, a virtual one
drawn from the page too) is the block's own place, so there the switch is always offered, with New variant at its end. Hovering an option outlines what it reaches on this page.
The level is kept on the thread and on each proposal made under it (`proposal.reach`).

The server also accepts a fourth level, **style** (the site's shared styles, every page: root variables, section styles, default content,
shared classes; CSS only, global selectors), which the card no longer offers.

## Rules for block and variant changes

- Structural ops (move, insert, wrap) are relative to the block and run on every instance.
- **No words or image changes:** content belongs to each page. If a block-level comment asks for a text change, Stardust says in one line
  that text is per page and offers This page; no patch.
- A colour or spacing request changes the custom property the rules use, and a `var()` uses only the page's own custom property names (a
  token name from a brief that the CSS doesn't define would make a button invisible).

## New variant

On a block's canvas the designer can ask for a new look of the block: with the switch's **New variant**, or in so many words ("build a new
variant…", "another look"), in a comment or in the toolbar's Ask (which on a canvas is about the block in view, not the page). In the new
interface: in a part's ask, or in the ask above the toolbar (which on a board is about the frame selected, else the board's root, not
the page). A frame's Ask tool and the Ask menu's choices put the request there: the card that is open closes first.

- **The request** goes at the `new` reach, `{ level: 'new', block, classes, looks }`: the classes of the instance it starts from and the looks
  the canvas knows, so the new one is none of them. The block's whole CSS goes with it, as at block level.
- **The answer names the look**: `<look class="text-only">what it is for</look>` before the patch. A name the block already has takes `-2`
  (in the CSS too); without `<look>`, the request's title names it. A look is CSS only: the answer's other ops are dropped, and an answer with
  no CSS makes no change and says so.
- **It becomes a variant of one class.** The proposal's reach is `{ level: 'variant', block, classes: [class], look: { class, note, from } }`,
  scoped by `scope.mjs` like any variant (`.step h3` → `.step.text-only h3`), kept for the site, and the thread goes on in it: the next
  request in the thread is at that variant, on the look's frame.
- **On the canvas** the look is an instance of its own beside the one it came from: a copy of that instance with the class added (frame
  `#sl-cv-look-‹class›`), listed with the block's variants as new, while a change of it is on. Switched off, it leaves the canvas; back on, it
  returns.
- **Like any change** it stays local until a version is saved. The save plan lists it (`plan.looks: [{ block, class, note, from }]`) with
  its CSS in the block's code, so the save can declare it in the site's design system (`design/components/‹block›.json` looks).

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
- On the step canvas, "a new variant with just the text, no mock": the look `text-only`, `.step.text-only .mock { display: none }`, drawn
  beside the step it came from; no step on any page changes until an author gives it the class.
