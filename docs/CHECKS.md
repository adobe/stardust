# Checks: where what a client sends is checked

What the overlay sends to be kept or written (a change edited or tuned on the page, the code of a new block or look) is checked with one
module, `packages/server/src/change-checks.mjs`, shared: the server imports it, and the extension's build copies it into the background
(`shared/`). The browser checks first; the server checks again where it matters.

## In the browser

- **A change kept** (`edit/keep`, `proposal/tune`): the extension's background runs `cleanOps` on the ops the page posts before it sends
  them (words, styles and an image's attributes only, nothing that runs). What passes goes as it was cleaned, with `x-sl-checked: 1`; what
  does not goes as it was and unvouched (it may be an op the server already holds for that change, which only the server can see). The page
  cannot set that header through the bridge: the background keeps only `content-type` of a page's headers.
- **Code written from the browser** (`writes.js`, `docs/WRITES.md`): `codeFindings` (a block's module that would not run as one, CSS that
  runs or loads something, a look's script the behaviour rules refuse) refuses it before the confirmation card shows it. `site-write.mjs`
  runs the same check again inside `writeCode`, whichever path writes.

## On the server

The server checks everything when no extension checked it first, and always checks what others see and what it writes:

| What | Checked by the server |
|---|---|
| A change kept in the person's own thread, vouched for by the extension | its shape only (an array of at most 200 ops of the kinds the background vouches for, 400 kB) |
| The same without the extension (a page loading the overlay itself, any other client) | in full (`cleanOps`) |
| A change the site's list takes (a block or site reach: every page and every person on the site sees it) | in full, always |
| Code the server writes (`writeCode`, and a deployment's own write routes) | in full, always (`codeFindings`) |

**How the server knows** a request was checked by the extension: the header `x-sl-checked: 1` and the request's `Origin` being an
extension's (`chrome-extension://<id>`), which a page in a browser cannot claim (`browserChecked`). A client outside a browser could claim
both; that is why the server skips its own check only on what is that caller's alone, never on what others see or the server writes.

## Measured

Each check the server runs records its time on the request's context (`ctx.checks`: name and milliseconds; `cleanOps`,
`cleanOps:browser` for a vouched change's shape, `codeFindings`), which a deployment can log per call to compare the server's work before
and after checks moved to the browser.
