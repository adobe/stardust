# The page's memory across comments

Each comment thread is its own conversation with Stardust. On their own, threads don't see each other, so every request would be answered as
if it were the only one. The memory makes them one design: what the designer decided in one comment shapes the answers in the others, on the
same page and on the other pages of the site.

Code: `packages/server/src/memory.mjs`; wired in `handlers.mjs` (`remembered`, `stardustReply`) and `llm.mjs` (`MEMORY_RULES`, `elsewhere`). Where it
is kept: `memorydb.mjs` (see Storage).

## Three parts

**Decision records** (one per thread, the signed-in person's: see Storage). After every reply in a thread, a short model call
(the `stardust.memory` task, low effort) reads the whole thread again and rewrites its record. The call runs after the answer has streamed,
so the designer never waits for it; on Workers it is the response's background job. A record holds:
- `target`: what the comment is about, in plain words
- `changes`: one per proposal: what changed (element, property, from → to) and why (in the designer's terms)
- `ruledOut`: what the designer rejected, in their words and with their scope
- `prefs`: preferences that hold beyond this element ("no sticky things on phones")
- `open`: what they still want

**The ledger.** Built at reply time from every other thread on the page, oldest first. It carries what the designer asked, each change with
its status as it is now (on the page, tried then hidden, kept in a named version), what they ruled out and what they still want, plus every
preference stated on the page. Without a record (not written yet, or the call failed), the thread's own words and the changes' notes stand in.

**The site.** A site is the domain a page's data comes from (`siteOf` in `optel.mjs`). A page joins the person's pages of that site when its
first record is written. Each reply gets a summary of the site's other pages (up to 8), read at that moment so every status is current:
- **Same block first.** The overlay sends the element's block with each reply (`data-block-name`, or the block's class), and the thread keeps
  it. Changes and refusals on the same block elsewhere come with their CSS, so Stardust can carry a change over exactly.
- **Then other changes.** A few other changes kept on other pages, newest first, up to 12 lines in total.
- **Then preferences.** Every preference stated on another page.

The server picks what goes in, not the model through tools, so there's no extra round trip.

## What Stardust does with it

These rules are in the system prompt whenever the ledger is not empty:
- **Consistent:** the same kind of element gets the same treatment, and the note says so ("same as the plan buy buttons").
- **No repeats:** never offer what was ruled out or hidden. If the designer asks for it, do it and name the rule it breaks ("an exception to
  your no-sticky-on-phones rule").
- **Conflicts:** a request that would undo a kept change, or defeat its purpose, gets one short question naming that change, no patch.
- **Spread:** after a change, offer it for elements that share what changed ("Same for Download now?"). A yes changes them.
- **Across the site:** a block looks and works the same on every page. Follow a change made to it elsewhere and say so ("as on the pricing
  page"). Preferences from other pages hold here. A change made for another page's own purpose is a precedent, not a rule.

Inspect it with `POST /api/memory {url, space, threadId}`: the records, the page ledger that thread's next reply gets, and `site` (pass
`block` for a thread that has none yet).

## An example

- **Plans thread:** the designer asks to bring the plans up after the tool cards, says no sticky things on phones, and makes the buy buttons
  black pills.
- **Links thread:** the designer asks to move a list right after the tool cards. Stardust asks whether it should go before or after the plans,
  since the plans now sit there.
- **Card links thread:** the links become "solid black pills, same as the plan buy buttons", followed by the offer "Same for Download now?".
- **Another page of the site:** "These tabs feel weak" gets the same CSS as the tabs changed on the first page, "as on the pricing page".
  Asked to pin a heading on phones, Stardust does it: "an exception to your no-sticky-on-phones rule".

## Storage

The memory belongs to the person signed in, not to the browser (`memorydb.mjs`). It lives in a database the host gives the API as `ctx.db`:
on a Worker, a D1 database bound as `SL_MEMORY`; on the Node server, a SQLite file beside the state (`memory.sqlite`, or `SL_MEMORY=<file>`;
`SL_MEMORY=off` for none). Rows per site and per person, one row per record, so two replies landing at once never lose one:

| Table | Holds |
|---|---|
| `records` | a record per thread (`action: comment`): its owner, the browser it was written in, site, page, thread, block, the record as JSON |
| `pages` | the pages of a site the memory has seen, per person and browser (their threads are read from that browser's space) |
| `findings`, `intents` | what a page's evidence says and what a run was for (`findings.mjs`) |
| `people`, `spaces` | who signed in; which browser's space went to whom |
| `imported` | the keys of before already copied in |

- **Who owns a row**: `p:<IMS user id>` (else the email) when someone is signed in, else `s:<space>`. The memory follows the person: on
  another browser they get the site's other pages they worked on, read from the browser where those threads are.
- **Before sign-in**: a browser's records (under the keys of before, `decisions:<page>:<space>` and `sitepages:<site>:<space>`, and any
  written signed out) go to the first person who signs in on that browser, never to anyone after.
- **The keys of before** are read once, when first needed, copied in and left as they were; reads fall back to them until then.
- **Without a database** (`ctx.db` absent) the memory stays under those keys, per browser, as before.
- **A person's own**: `memory/mine` answers everything the memory keeps of them (records, pages, findings, intents, their browsers), to see
  and export; `memory/forget` deletes everything (`{ all: true }`), a page's (`{ page }`) or one row (`{ kind, id }`), and empties the keys
  of before those rows came from, so nothing comes back. Both need the database.

## Limits

- **Scope:** one site per person. Preferences that follow a designer across sites are not there yet.
- **Preferences pile up:** they can repeat or contradict each other across threads and pages, and nothing merges or retires them yet.
- **Deleting a comment** deletes its record. A reset clears the page's records.
