# The page's memory across comments

Each comment thread is its own conversation with Stardust. On their own, threads don't see each other, so every request would be answered as
if it were the only one. The memory makes them one design: what the designer decided in one comment shapes the answers in the others, on the
same page and on the other pages of the site.

Code: `packages/server/src/memory.mjs`; wired in `handlers.mjs` (`remembered`, `stardustReply`) and `llm.mjs` (`MEMORY_RULES`, `elsewhere`).

## Three parts

**Decision records** (`decisions:<page>[:<space>]` in the store, one record per thread). After every reply in a thread, a short model call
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

**The site.** A site is the domain a page's data comes from (`siteOf` in `optel.mjs`). A page joins `sitepages:<domain>[:<space>]` when its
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

## Limits

- **Scope:** one site and one space. Preferences that follow a designer across sites are not there yet.
- **Preferences pile up:** they can repeat or contradict each other across threads and pages, and nothing merges or retires them yet.
- **Concurrent writes on Workers:** the records are one JSON value per page. Two records landing at the same moment in KV (eventually
  consistent) can drop one; the thread's next reply rewrites it.
- **Deleting a comment** deletes its record. A reset clears all records.
