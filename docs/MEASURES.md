# Measures: how a change is judged, and what it did

Every change Stardust Live makes answers an intent. When an intent has a goal that can be measured, the version that answers it (a
variant, a draft, a saved change) carries a **probe**: what to count, where, and its number today. Once the version has visits, the same
probe is read on them, and what it reads comes back as an **outcome**: a finding about the intent, the version and the change, which the
next run reads and which ranks what is proposed next. Serving versions to visitors and reading A/B results are not Stardust's: an outcome
is a version's own visits against the number it started from.

## Probes

`packages/server/src/measures.mjs`, plain JavaScript run in the extension's background and on the server.

| Kind | What it counts on a version's visits (Optel) |
|---|---|
| `reach` | the share of views that see the block (as the data view counts it) |
| `fold`, `keep` | read as `reach`; the layout half of `fold` (inside the first screen) is checked on the drawn page, as Fix the page's probes are |
| `after` | the share of views that reach the block it clears the way to (`below`) |
| `clicks-to` | the share of a block's clicks that reach its target: a link or button that works, a part of it (by its selector), a destination (`to`, a path); on one device when it says so |
| `nowhere` | the share of a block's clicks that go nowhere (at a part of it, by its selector) |

- **One definition for the baseline and the outcome.** Friction's findings (`friction.mjs`) and the data view's (`findings.mjs`) carry
  their measure with the number they read; the probe reads the same number the same way, so the first read of an unchanged page gives
  the finding's figure back (tested).
- **A block's probe is summed over the pages that use it**: each page's counts added, then one share, never an average of shares. A
  block's version carries its pages (`version.pages`): given, else the site's block map's for the block.
- A probe that finds its place by words or a link (Fix the page's `text`, `href`) is not in the visits: it is checked on the drawn page.

## Where a probe comes from

An intent's own goal (`goal.measure`, `now`, `aim`). An intent stated in words has none yet; until the agent states goals, the goal is
the measure of a finding the intent rests on that bears on the version: about a block the version changed, or one the request names. One
with a number today first, friction before reach, then by size times strength, earlier outcomes weighing in (`rankByOutcomes`). No
finding bears on it: no probe, and nothing else changes.

- A variants run leaves its probes on its set (`set.probes`, per variant), kept with the page's probes (`probes:<page>`).
- `measures/attach` leaves one on any version: its kind, its address once it is visited and since when, the change, and the intent.

## Reading

- With the extension, the background reads the version's bundles from when it went live (the last 30 days when that is not known), the
  key held there, and sends back the counts only (operation `measure`); the server makes them an outcome (`measures/keep`). Without it,
  the server reads them with the key it keeps (`measures/read`).
- The board reads each saved variant's probes once a day at most, when it opens. A version with too few views says so and keeps nothing.
- The first read of a version not yet visited (`baseline: true`) is its number today, kept as the probe's baseline when it has none.

## Outcomes

- **A finding** (`kind: outcome`, `source.kind: outcome`, `source.id` the probe): what the visits did, in words and figures with their
  sample, the probe as its measure, and `about`: the intent, the version, the change, the probe, the verdict (better, worse, the same, or
  the first number). One per probe: a later read takes the place of the earlier one.
- **A record** of the change it measures, through the records of every action (`records.mjs` `recordOf`, `memorydb.mjs` `saveRecord`:
  a row of the person's, else the site's records key): `action: outcome`, its change named by the board's node (`variant:<path>`,
  `block:<name>`, `page:<path>`), its why the outcome in words, its `outcome` the numbers. It is history (one per read) and changes no
  status (`fold` leaves it out); `recall` and `memory/mine` return it.
- **One path into the brief**: the memory brief's outcomes slot (`briefText`) reads the page's outcome findings, each with the change
  it measured; they are not added again to the run's findings.

## The card

The run's card says, under what was planned, what each variant is measured by and its number today ("Measured by the cards block's
clicks that go nowhere: 25% today"); "Why this variant" says the same, and the outcome once it is read. Nothing is drawn on the board's
nodes.

In the new interface ([NEXT.md](NEXT.md)) there is no window "Why this variant". The run's card says what each variant is measured
by and its number today ("Measured by the cards block's clicks that go nowhere: 25% today") as its grey line, and, under the open
line of what the selected draft rests on, that draft's own measure and its outcome once it is read. Nothing is drawn on the
board's nodes.
