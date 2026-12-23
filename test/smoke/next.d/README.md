# The pieces' steps of the new interface's smoke

`../next.mjs` runs its own twelve steps, then every file of this folder in name order. A piece adds a file here and never edits `next.mjs`.

- The name is `NN-<piece>.mjs`: the step's number, then the piece (`02-card.mjs`, `05-where.mjs`). Two digits first, or it is not loaded.
  The letter of the piece's pull request may follow the digits (`04c-undo-line.mjs`).
- The file exports one function as its default. It is given one object and calls `step(label, fn)` for each of its steps:
  `export default async function card({ page, $, step, open, API, T }) { await step('the panel opens', async () => { … }); }`
- What it is given: `page`, `ctx`, `browser`, `$` (a selector inside the overlay), `step`, `problems`, `API`, `API_OFF`, `API_OUT`, `OUT`, `T`;
  `open`, `tags`, `up`, `said`, `on`, `now`, `must`, `tokens`, `drawn`, `hue`, `sweep`, the four colours, `before`, `watch`; `shut` (the
  panel closed by its cross) and `away` (Escape, then the panel closed: the ask is above the toolbar again); `PAGES_SPACE` and `SEEDED`
  (the pages `run.mjs` seeds, in their own space: `/blocks` with two runs of variants and a comment); and the ask's
  helpers `ask`, `askAt`, `settled`, `rect`, `box`, `near`, `focused`, `threads`, `watchAsks`, `click`, `choose`, `answered`, `posted`.
- The page, the context and the three servers are shared, and so is what the steps before left there. Open the page you need first
  (`await open(page, `${API}/demo`)`), and write a step that holds on a page that already has comments.
- One file alone, without the twelve: `NEXT_ONLY=card SMOKE_PORT=4540 node core/test/smoke/next.mjs` (a word of the file's name; several
  with commas). A failing file does not stop the files after it. Its steps are listed as `NN-<piece> · <label>`.
- No file asks the open network. A page that must be an Edge Delivery site's says so with `window.__SL_PAGE_URL` on a made-up site;
  what the smoke's server then asks of that site is answered by the server itself (`../server.mjs`: `SMOKE_SITE`, a site with nothing
  on it; `ACME_SITE`, the made-up shop). Any other address that is not this machine's is not asked for, and fails the run with its
  address when the file's server is stopped (`startApi`'s `stop` in `../harness.mjs`). The browser's side is `watch()`'s.
- A helper more than one file needs goes into `../harness.mjs`, exported, as an addition. A fake answer of the model goes into `../server.mjs`.
