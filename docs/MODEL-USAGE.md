# Model use: recorded and bounded

Every call to the model is kept with its tokens and an estimate of its cost, per person, per run and per kind of output. A few limits keep
one person, or everyone together, from spending without end. Code: `packages/server/src/model-usage.mjs`; prices in `models.mjs`; wired in
`handlers.mjs` (every request) and where the engine settles a run (`engineSettle`).

## What is recorded

One row per model call (`usage_calls`, in the memory's database: `MEMORY.md`, "Storage"):

| Field | Holds |
|---|---|
| `at`, `day`, `week` | when (UTC); the week is the calendar week, named by its Monday |
| `owner` | whose call it is: the memory's owner id (`p:<person>` signed in, else `s:<browser's space>`) |
| `site`, `route`, `task` | the site the request was for, the API route, the model task (`models.mjs` TASKS; `engine` for a run's calls) |
| `kind` | the kind of output: `comment`, `block`, `variants`, `variants-review`, `changed-page`, `new-page`, `migration`, `redesign`, `fix`, `issues`, `evidence`, `answer` (a question answered in a card), `locate` (a part found from words), `memory` (a record's words), `suggest`, `tuners`, `router`, `board`, else the route |
| `run`, `thread` | the run it belongs to (`engine:<conversation>:<submission>` for an engine run, `rq_…` for the calls of one request) and its thread |
| `model`, `source` | the model asked for; `call` (a single call) or `engine` (a call of an engine run) |
| `input`, `output`, `cache_read`, `cache_write` | its tokens |
| `cost`, `priced` | the estimate in dollars; `priced` 0 when the model has no price (its tokens are counted, its cost is 0) |

- **Single calls** (replies off the engine, suggestions, tuners, a record's words, a page's migration, a redesign's request, evidence read
  from files…) go through the one client (`ctx.llm`), which each request wraps (`usageFor(ctx).metered`): a call is noted when it answers, a
  streamed one when its stream ends (each attempt of a stream that dropped and opened again is a call). The task comes with the request
  (`params()` marks it; the mark never reaches the provider).
- **An engine run's calls** are read from the run's conversation, where the engine keeps each call's usage (`engine.usage(conv)`), when the
  run settles, in the process that holds the engine (the Node host, a Worker's Durable Object): they are kept whether or not the tab that
  asked is still open. The request leaves whose run it is on the run's document (`doc.usage`). Each call is named by its conversation and
  entry, so a run settled again after a restart is counted once.
- **The estimate** prices input, output, cache reads and cache writes each at the model's price (`PRICES` in `models.mjs`, dollars per
  million tokens: the provider's list prices). `SL_PRICES` (JSON, merged over them) sets a deployment's own. It is an estimate, not a bill.

## What is read from cache

The provider keeps the beginning of a request, up to a mark, for five minutes (each read starts the five minutes again); a later request
that begins with the very same bytes reads that part for a fraction of the input price (on the default model a twentieth; writing it costs
a quarter more than plain input, once). So each single call is built with what does not change first, a mark where that ends, and what
changes after it. Code: `packages/server/src/cache.mjs` (the marks and their rules); the tests in `test/prompt-caching.test.mjs` ask each
kind twice and hold the unchanging part to the same bytes. A row's `cache_write` and `cache_read` say what a call wrote and read; `input`
is only what was neither.

| Call (`task`) | What is kept, in order | Read again by |
|---|---|---|
| A comment's reply off the engine (`stardust.reply`) | the instructions that are the same for every page; then the page's own (its name, the memory's rules, the site's design system, the design it was built in); then what the request chose (its reach, the canvas, references); in the message, the page's own code first (the blocks' scripts, the sections' CSS as the site serves it, the page's custom properties) | any reply (the first part); a reply on the same page; the next reply in the thread |
| A question answered in a card (`stardust.answer`) | the instructions with the guide | every question |
| The tuners after an answer (`stardust.tuners`) | the instructions | every tuner call |
| A question to the usage data (`optel.answer`) | the tools and the instructions; then the conversation so far, marked at its end each turn | every question (tools and instructions); the next turn of the same question's tool loop |
| A page's issues (`optel.issues`) | the instructions; a design that replaces a live page adds its own part after them | every page read |
| Fix the page (`stardust.fix`) | the instructions (with the device most visitors use and the site's rules); as before | the same site's pages fixed again |
| A page's migration (`stardust.migrate`) | the instructions and the draft system (its DESIGN.md, its blocks' contracts) | the next page migrated to that version of the draft |
| A request in a redesign project (`stardust.system`) | the instructions; then the draft in three parts: DESIGN.md, the tokens, the contracts and stylesheets (its name and version are said last, with the request) | the next request: every part up to the first one the last request changed |

- **Four marks at most** in a request (the provider's limit), and nothing that changes with each request (a date, an id, the person's
  words) before a mark: one byte of difference and nothing after it is read.
- **A minimum size**: under the model's minimum (512 tokens on the default model) nothing is kept, and no error says so. The calls whose
  unchanging part is shorter carry no mark and are left as they are: the router, the candidate match, the suggestions, a thread's record
  and an action's record (`stardust.memory`), the fixes list, an estimate of a change's effect, the evidence read from files, the board's
  reads. Their instructions are 100 to 450 tokens and everything after them is the request's own.
- **What starts a cache anew**: another model, fast mode against standard (a model's fast deployment keeps its own), another effort. The
  designer's model or effort pick (`models.mjs`) therefore reads nothing the default wrote.
- **An engine run** caches by itself (the engine marks its conversation); the table is about the single calls.
- **The other provider** (`openai.mjs`) ignores the marks and keeps a request's beginning by itself; the same order serves it.

## Reading it

- `POST /api/usage/mine`: the person's own: this week (calls, tokens, cost, and by kind of output), today, their uploads, and the limits
  they have on this server. Nothing of anyone else.
- A deployment reads everyone's with `usageStore({ db, store }).report({ since })`: per person and week, per kind of output, per day, and
  the models that had no price. Core has no route for it: who may read it is the deployment's to say.

## The limits

| Limit | Default | Set with | Refusal |
|---|---|---|---|
| Requests that start model work, per person, per hour | 60 | `SL_RATE_HOUR` (`off`: none) | 429, with when the next one can go |
| The overlay's own helpers that reach the model (suggestions, routing, names), per person, per hour | 5 times as many | `SL_RATE_HOUR_LIGHT` | the helper answers empty; the model is not called |
| One upload (an image, a file attached to a message) | 10 MB | `SL_UPLOAD_MAX_MB` | 413 |
| One SVG picture (it is read and cleaned before it is kept) | 200 KB | `SL_SVG_MAX_KB` | 400 |
| A person's uploads together | 200 MB | `SL_UPLOAD_TOTAL_MB` | 413 |
| The day's estimated cost, everyone together (UTC day) | none | `SL_DAILY_CAP_USD` | 503 (`day-cap`) until midnight UTC, or for a few minutes when only work going on is in the way |
| A person's estimated cost in a calendar week (Monday 00:00 UTC) | none | `SL_WEEK_CAP_USD`; for named people `SL_WEEK_CAPS_USD` (JSON: an email address or owner id to dollars; `0`: no week's limit; a value that is no number names nobody, so the common limit holds) | 429 (`week-cap`), with the Monday it starts again |
| A person's estimated cost in a day (UTC); not for a person named with a week of their own, whom that week bounds | none | `SL_PERSON_DAY_CAP_USD` | 429 (`person-day`) until midnight UTC |
| What a request is taken to cost before it runs, by kind of output | a block $0.50, a new or changed page $1, each variant asked for $0.60 (six when not said), issues and evidence $0.25, any other request $0.50, a helper $0.05 | `SL_ESTIMATES_USD` (JSON by kind; `main`, `light`) | |
| How long a request holds its estimate when it never gives it back | 40 minutes; never less than the longest a run may go on (`SL_RUN_MAX_S`) and ten minutes more, whatever is set: a run's hold does not end before the run may | `SL_RESERVE_TTL_S` | |
| One engine run: its estimated cost, its time | $10, 30 minutes (looked at every 15 s) | `SL_RUN_MAX_USD`, `SL_RUN_MAX_S` (`off`: none), `SL_RUN_CHECK_S` | the run is stopped, what it made is kept, its closing entry says why |

- **A request, not a call**: a reply, a variants run, a new page, Fix the page, a page's migration (`MAIN_ROUTES`) count as one request each,
  whatever they call inside, and are refused before the model is called. Counted by the route, whatever the method it is asked by. A
  variants request is taken for what it will make (one changed page, else each variant asked for), whatever output it names. Any other route that reaches the model is counted as a helper.
- **Per person** where a person is known. Nobody signed in (the anonymous auth, a server for its own computer) has no hourly or upload
  total limit; the size of one upload and the day's cap hold for everyone.
- **Counted and checked in one step**: a request's row is written only when the person's requests of the last hour are under the limit
  (one statement), so requests sent at the same moment cannot all read the same count.
- **The caps are ceilings: hold, then settle.** At its admission a request holds an estimate of its cost (`usage_reserved`), in the one
  statement that checks that what was spent, what is held and this estimate are not over the day's cap, the person's week and the
  person's day. What it holds is given back when the request ends (its answer, its stream and the job behind it), or, for a request that
  started an engine run, where the run settles: the real cost, written as before, stands in its place. A request that fails before the
  model is called gives it back at once; one that never does (a host that stopped) no longer counts after `SL_RESERVE_TTL_S`. So a
  day can pass its cap only by what requests cost above their estimates between two looks at a run.
- **A run's hold follows its cost.** Each time a run is looked at (`SL_RUN_CHECK_S`), what it holds is raised to what its model calls
  have cost so far, so the day's cap and its person's week and day count the run before it settles. A run is stopped once the day has
  reached its cap for everyone, and a run that has cost more than it held is stopped when the day has no room for the rest; a run
  within what it held is never stopped for another's cost. A run that has started is never stopped for its person's week or day: a
  person is refused before a run starts, never halfway; what the run has cost counts toward them, so their next request is refused. On a Worker the engine's object must be given the caps the
  Worker's `fetch` has: `engineDurableObject` takes what the host adds as it is, or as a function of the deployment's environment.
- **A person's week** is theirs alone (no pool): estimated cost, what they hold included. Over it, only that person is refused, before
  the model is called. `usage/mine` gives `week.share` (used, 0 to 1), `week.left`, `week.resets` and, from 80%, `week.warn` and a
  sentence (`week.note`). None unless set, so a server run for oneself is as before.
- **The limits fail open**: when their own store cannot be read, the request goes on (and the failure is logged).
- The clock is the host's (`ctx.clock`), so a test turns the hour and the day.

## After a person deletes everything of theirs

Their rows go (`RETENTION.md`). What the limits read stays, under a one-way hash of who they are (`usage_kept`, `hashOwner`): each day's
totals of this week, their requests of the last hour and what they hold now, so a delete never frees a limit; the day's cap and the
person's week and day read the kept totals too.
`usage/mine` shows them as one kind, `before-delete`. They go when the week is over. An upload is kept 30 days from when it was last
given, and counts toward the person's total as long.

## Without a database

Where a host gives no database (`ctx.db` absent), the store keeps sums only: per day (`usage:day:<day>`) and per person and day
(`usage:own:<owner>:<day>`), each with its kinds, for 60 days; a person's request times and upload sizes, one value each. Each is read and
written again. Inside one process whoever changes one takes turns (a person's requests, what is held, a call's sums), so the limits
hold there as with a database; across processes (a Worker's isolates) two at once can still lose one: counts there are approximate, and
the limits can be passed by what crosses. An engine run's calls are counted while the run is in
the list of open runs (once, unless the host stops between counting and settling). `usage/mine` and the limits work the same.
