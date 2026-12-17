# The designer agent

How a run is told what to do, and what it answers with before it makes anything. Code: `packages/server/src/designer.mjs`, wired in
`handlers.mjs` (`variantsMake`, the host's `plans` and `variant`) and `engine.mjs` (the variants extension and its prompt).

## The brief, in a designer's order

`designBrief` writes the request a run starts from:

1. **The intent**: the creator's words, with its id (`i_…`).
2. **The findings it rests on**, each with its id to cite (`- f_… (kind, strength; who, share): says`). They are cut by strength and
   share (`cutForBrief`): the findings the creator picked from their files are always in, then the measured and largest, about a dozen
   in all; the rest are listed as **left out** (a request may tick one back in with `tick: [ids]`).
3. **Content and context** the creator gave, kept as given.
4. **Constraints**: what must or must not change (`constraints`, the form's "Anything to keep or avoid").
5. **Memory**: the memory brief (`records.mjs`, see `MEMORY.md`).
6. **The output and its reach**: how many variants, of which page, as drafts; nothing beyond the page changes.

Then the page as it is: its sections, as drawn, how the site writes its blocks.

## The plan

Before it makes anything, the agent calls `plan` (it was `plan_variants`) with every variant it will write. Variants are **competing
intents** (several goals or groups named: one variant each) or **competing ways to meet one intent**. Each variant has:

- its `intent` (what it achieves) and `for` (a group, when one),
- the findings it `cites` by id,
- optionally its `goal` (`{ measure, block, target, aim }`, a measure of `MEASURES.md`): the probe its variant leaves is judged by it; without
  one, the measures take one from the findings it cites (`measureSet`, per variant),
- its `changes`, each `{ kind, what, section, block, name, cites, choice, why }`.

The kinds, in the order a designer reaches for them: **content** (words, pictures, items from the site), **structure** (sections kept,
moved, cut, copied), **design** (a look of one of the site's blocks), **behaviour** (a look's script), **block** (a new block, last: it
says why no block of the site can carry the change). A change that answers no intent is a design choice (`choice: true`).

`planOf` checks the plan and the answer says what to fix: a cited id that is not among the run's findings is dropped; a change that cites
nothing while there are findings is asked to cite them or to say it is a design choice; a new block without why; a count other than the
one asked for. The plan is shown at once (the board sets a node for each variant); its design and new-block changes are the board's
`moments`. A look or block is then planned with `plan_look` and made with `make_look` / `make_block`; `make_variant` writes the page, and
the variant carries its plan (`name`: the plan's title, on its board node and card; `answers`, `cites`, `changes`, `goal`), which its
card shows.

## Records

A run's record (see `MEMORY.md`) keeps each variant (kind `page`), each change of its plan with its kind, the intent it answers (each
variant's intent is kept as a proposed intent) and the findings it cites; a variant's own words and sections are `in` it and stand where
it stands once it is saved or discarded.

## Friction's remedies

The agent's instructions carry a short catalogue of the usual remedies for friction findings (`FRICTION_REMEDIES`: clicks that go nowhere,
clicks on parts that are not links, repeated clicks, parts seen and never clicked, small targets on phones). They are guidance: the agent
chooses and cites the finding. A site replaces or extends them with an **instruction skill** (`skills.mjs`, slot `instructions`, kind
`remedies`): a Markdown file in a repository at a commit, read once at install and never run; front matter `mode: replace` replaces the
catalogue, otherwise it extends it.

## Reach

The reach is the one the creator asked for: the request names it ("this page, as its variants: no block's code for every page, no other
page, no design system"), the rules say nothing widens it, and memory never does (`MEMORY.md`).
