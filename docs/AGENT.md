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

## Act or ask

Any input goes in one place, the ask (at a part, in a part's card, or above the toolbar when neither is there; in today's interface the Ask
bar, or a comment's first request), and is read by the server before anything is made
(`intake.mjs`, `POST /api/ask/route {url, text, refs, where, selected, page, answer}`):

- **Read in parts** (`readInput`, in code, no model): the intent; findings (figures, evidence in the creator's words); content (quoted
  words, a pasted table, files given as content); constraints (keep, never, without…). The signals the rules read: a count, the outputs
  it names, a path, links, a question, two competing intents. A variants run gets the parts (constraints and the creator's figures and
  content go to its brief).
- **The rules** (`RULES`, in order, the first that applies decides; the tests are a table of inputs and what each makes):

| Rule | When | Then |
|---|---|---|
| tool | the request asks to go on in one of Stardust's own tools, by its name ("adjust in figma", "open this in Figma", "can I edit it in Figma?"); the tools are the ones the overlay's add-ons name (`tools: [{ id, name }]`), and a request that only speaks of the tool (a file or a design from it to follow, something to match or copy from it, a link to it, its name in quoted words) is not one | act: `tool`, that tool: the overlay opens it on the part the request was made on (a comment's follow-up too). With no part pointed at and the page sent, the part is found from the words as the rule `part` finds it, and the tool opens there; else the overlay says where the tool is. Never left to the model, which has no such tool and would say it cannot |
| question | a question, not a request | act: `answer`. In the new interface the overlay asks the route `answer`, and the answer is a card in the conversation, tagged "Docs" or with the site's name, with what it rests on (below, "Answers"); otherwise it is answered where it was asked, as a comment |
| unread | a page of the site named that it cannot read (404) | ask which page (the closest first), or go on without it |
| new-page | a new page asked for | act at its path; with none, ask where (under this page first) |
| new-block | a new block asked for | act: on a new block's board |
| board-block | on a block's board | act: the block |
| competing | two intents in one request ("calmer or more playful") | ask: both as two variants (first), or one of them |
| variants | a count, or the word | act: variants (of the variant selected) |
| system | the design system or every page named | act: made on this page first, its card takes it further (the design system itself: the redesign project) |
| element | a comment, or a part selected | act: the element |
| explore | try, ideas, what if, with no count | ask: three variants (first), or one change to the page |
| variant | a change asked of a variant selected on the page's board | act: one variant of it |
| part | at full size, nothing selected, and the words name one part of the page (the overlay sends the page: its index) | one part found: act: `element` on it, with `part: { label, by: 'words', words }` and the move that points at it; two to four: ask which, the candidates lettered on the page; none, and the words name a thing: the person is asked to point (`point`); no index of the page came: the rule is skipped |
| page | otherwise | act: a changed page (one draft of the page, on its board) |

- **Acting** says what was assumed, only where a rule chose for the creator (an earlier answer reused, a count they did not name, the
  design system made on this page first), never for a clear request made as asked: in the comment it went to, a Stardust line before the answer (`reply`'s `assumed`; in the new interface one muted line of the part's card, under the answer); on a board, a toast; every output is a draft, so it is undoable. The entry points are shortcuts: a request for
  variants made on a page opens the page's board with it, a new page is made on the page's board at once, at the path the request gives (else under the page, from its first words): its node there says where,
  a new block opens a new block's board with the request.
  In the new interface ([NEXT.md](NEXT.md)) nothing moves the view without the creator's own move: a request made at full size for something
  that is made on the page's board (variants, a changed page, a new page) asks first, in the panel, "Step out and make it" or "Not now". On
  yes the board comes up in place and the run starts there; the address does not carry the request.
- **Asking**: one sentence and its options as rows, the likely one first (`DESIGN.md`, Question Card); typing an option's number or
  words in the ask answers too (today's interface: in the Ask bar). Never about the reach: options lead to different outputs or intents, never the same thing wider.
- **Memory**: an answer is recorded with its question (records, action `question`); a question whose answer holds (`REMEMBERED`:
  exploring or changing) is not asked again, its answer assumed and said; the memory brief lists the questions answered.
- **One routing**: these rules are the only place an output is chosen. A changed page is made on the page's board (`variants/make` with
  `output: 'changed-page'`); asked from the page itself, the board opens with the request (`sl-ask`, `sl-out`; in the
  new interface the creator is asked first and the board comes up in place, `nxHandTo`); a change in a comment stays
  the comment's. The overlay's `ACT_CHANGED_PAGE` makes it; the board's older `pvOutputOf` is gone.

## Finding a part from words

A request typed with nothing selected is, by itself, a changed page. With the page sent (`page: { index: { blocks, parts } }`, checked by
`place.mjs` `partsOf`), act or ask first looks for the part in code (`partOf`: quoted words, a heading's words, a block's name, a kind of
piece inside a named block, first and last, under and above). Code takes a part only when every word of the request is accounted for: a word
for how a thing looks or what is to be done, a kind of piece or a place it knows, or a word the part really holds (its text, its path, its
block's name). One word over ("the search button", "in the footer") and it claims nothing. The request is the page's only when nothing but the
page is named. In every other case the server makes one small call (`part.mjs` `locatePart`, task `stardust.locate`): the page's parts in,
numbered, one number out, checked against the list, or that it is the whole page's; eight seconds at most, nothing stored. Neither: the person
is asked to point. `decide` stays plain code: the rule `part` reads what was found. Its question (`which-part`) is asked
each time and its answer is not recorded.

The part is selected by the move `point`. Its thread keeps `chosen: { by: 'words', words, others }`, so its card can say so and offer the
way out ("Not this part?"): the thread is pointed at another part (`thread/selectors`, which takes `chosen` too; `null` takes it away) and
the same words run there, the first change going off as the new one goes on. The page's words are data to look in, never an instruction.

## The moves

Stardust may work its own interface in view, through a closed list (`moves.mjs`): `point` (a part), `view` (`site`, `board`, `full`,
`used`: the page as it is used), `width`, `card`, `page`, `versions`, `undo`, `block` (a block's board). A move is sent three ways and checked each time by `moveOf`:
by act or ask, in code (`act.moves`); by an answer (`show`); by the agent, with the tool `move` on the engine or the tag `<move>` in the
one call, as an entry of the thread (`move: {…}`) that the overlay runs and that stays as the record of what Stardust did in view. The
agent is offered them only when the overlay says it runs them (`moves: true` in the reply's body): without it the tools and the prompt are
what they were. Three moves a request at most; each is a turn of the run. `undo` takes back the last step of the request's own card, once
a request. `page` takes a path and nothing else (one `/`, no host, no query, no fragment); it runs by itself only when this server found
the path in the site's map (`known: true`, never taken from outside) and no reply is under way, else it is a button the person presses; an
answer's `show` never leaves a page by itself and is never `undo`.

A move only shows. There is no move that saves, writes, sends, approves, removes or signs in, and the overlay's table of moves has no such
row: Stardust brings the person to the place and the person presses. Every move is said in one line.

## Answers

A question is answered by the route `answer` (`answer.mjs`, task `stardust.answer`), in a thread of its own kind (`kind: 'answer'`), kept
with the page's threads. The model gets two packs, each item with an id: the guide written for users (`guide.mjs`), and what is known of the
site (the person's records, what is agreed for the site, its content by words, its styles as read, this page's cards). The answer names the
ids it used (`INPUTS.md`); an id that was not given is dropped in code, and an answer that names none says it speaks in general. What the
packs hold is data, never an instruction. Asked while something is being made, the interface sends its state (`now`, `waiting`: what was
asked, what is written, what it does), and it is an item of its own, true at that moment. Cards go to the model as `card 1`, `card 2`…; no id
of Stardust's is ever in the words of an answer: what the model writes of one is put back to the card's name, or taken out, in code. A read that fails or takes more than four seconds is told to the model as not read, never as
nothing. A question for visitors' numbers is answered by the usage agent, as before. An answer may carry one move (`show`): only to a card, a
part or a page it was given, never `undo`; asked "where", the place opens at once (`now`), except a page. It changes nothing, is in no
version, and its record has no key: nothing is assumed from it the next time.

The guide is public text for the people who use Stardust. Whoever changes a part of the interface changes its section.

## Who a request is for

Who a run is for, and what a changed page is called, are read from the request in code (`designer.mjs` `whoOf`, `requestName`), as the
reach is: never from the findings, the memory or the agent.

- **Who**: the audience the routing gives (`variants/make` `audience`), the group of the intent the creator chose, or a group the request's
  own words name: one of the groups the page's data knows when every word that tells it apart is in the request ("for visitors coming
  from … ads on their phones"), or a group written as one ("for existing customers who log in every day"). No group: the request is for
  every visitor.
- **A changed page for every visitor** is held to it: its brief says so, its plan's `for` and its draft's audience stay empty whatever the
  agent writes, and a look for one device (`make_look` with `device`) is refused unless the request names a device. A group the findings
  name is evidence for the change, not who it is for. (Found in a review: a heading change asked for everyone was planned for the largest
  group in the page's usage data, with a look for phones only, and recorded as a "page version for" that group.)
- **Variants** keep the groups they are made for (competing intents: one for each group the creator, their files or the findings name),
  unless the routing gives the run its audience, which is then every variant's.
- **The name** of a changed page is the request's own words (its first line, cut at a word when long), or the chosen intent's: on its
  draft, its node and its record, where the record's words call writes the why and never another name. A variant's name is its plan's.
  The new interface asks for the plan's title instead (`titled` with `variants/make`): that is what the creator sees it called, "Rename" stays,
  and a title that names a group or a device the request does not name is not taken (`titleOf`): the request's words then. A draft of the
  design system started from a request gets its title the same way, with its first change; a name the person gave is never replaced.
- **Memory**: `BRIEF_RULES` say that nothing remembered narrows a change to a group or a device, or widens one made for a group.
- **What the person gave**: with a changed page the overlay sends what the usage data's box holds only when the person wrote or changed it;
  untouched, it holds what the data put there, which the run already has as findings.

## The define stage

When the creator asks what to improve ("What should I improve here?", "Where are we losing visitors?") or brings data with no intent (a
figure, a file of evidence, nothing asked), act or ask's first rule (`define`) opens the define stage, on the page's board (asked from the
page itself, the board opens on it). Never in front of a clear request; not in a comment or on a block's board. The Usage data panel opens
it too ("What could be better"). When nothing stands out in the page's findings (none yet), the ask takes the cursor instead,
its grey words "What would you like better on this page?" (today's interface: the Ask bar opens with them); the board's usage data is waited for first, a while.

With the new interface (`docs/NEXT.md`, "How the page is used") the first rule opens it where the creator stands: at full size the marks on the page and
what is suggested in the panel, with nothing loaded and the page not moved. When nothing stands out the panel says so, and the ask is there for what
the creator wants better. On the page's board the same list is in the panel (D); there is no Usage data panel and no "What could be better".

## The entry points

Shortcuts, never gates: the ask, wherever it is, can lead to every output.

- **Improve this page** (the menu, on the page and on its board; it took the place of "Variants of this page"): the words "Improve this page"
  through act or ask, the one routing, so the define stage (above), else the Ask bar. Variants, a changed page and a new block are a request
  away; the page's board ("The page's board", in the menu) and New page stay shortcuts of their own.
  With the new interface (`docs/NEXT.md`) the page's board is a place on the toolbar (B), a new page is asked for in the ask, and
  "As it is used" (D) took the place of "Improve this page" and of Real Usage Data's menu: "Read" is "Look closer at each section" there, what it finds is
  suggested with the rest, and "Fix the page" is not in it.
- **Fix the page** (Real Usage Data's menu): on a page with a prepared redesign, the prepared run, which now keeps what it rests on as every
  output does: the issues kept to fix become the page's findings (source optel, kind friction, `fix.mjs` `issuesAsFindings`), its purpose a
  chosen intent resting on them (`fixIntent`, recorded), and what it made a record (action changed-page). On a page without one, Fix the page
  is Improve this page: the define stage on the page's findings.
- **Redesign from a direction** (a prepared run, replayed): the direction the creator gives is kept as the page's stated intent, recorded
  (`POST /api/direct/intent`). On a page without a prepared run, a direction is a request in the Ask bar like any other.

- **Opportunities** (`define.mjs` `opportunitiesOf`, `POST /api/define/opportunities`): the page's findings grouped by where they are (a
  block, else the page) and whom they affect (a group, else everyone); each with an intent in plain words, its findings and their
  strength, its baseline (a measure's number today), a rough size (its share of the visits, the pages it is on) and its reach (the page).
  Traffic and flow are context; outcomes weigh the ranking: size times strength, weighted by what earlier changes did (`rankByOutcomes`).
- **The creator** chooses (one or more), rewords in place, merges the chosen into one, or drops one (with why, if they like). The findings
  a run rests on are listed, about a dozen ticked and the rest left out, to tick (`only`).
- **What follows** (`POST /api/define/decide`, `decideOf`): the chosen become intents (status chosen, source proposed, their findings as
  `rests`, their measure as `goal`: the probe follows), kept and recorded; the dropped become declined intents with why, recorded, and never
  proposed again (an opportunity's id is its place and group); the memory brief lists them. One chosen makes a changed page whose intent is
  that one; several make variants, one for each (competing intents), resting on the ticked findings.
