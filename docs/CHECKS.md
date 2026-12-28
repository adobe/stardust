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

The server always makes its own check of what it keeps and what it writes, whoever sent it:

| What | Checked by the server |
|---|---|
| A change kept by hand (`edit/keep`, `proposal/tune`), in the person's own thread or with a block or site reach | in full, always (`cleanOps`) |
| A version's changes (`views/save`, `views/redesign`) | each part the page's comments, the site's list or the page's versions already hold is kept as it is; any other part in full (`cleanOps`) |
| A stretch of work an add-on keeps (`figma/keep`, a deployment's own such routes) | each part in full, and held to what the add-on writes (`addonOps`: an attribute, words or a move on its own marked parts only, elsewhere only its mark; a deployment's own route: `cleanOps` and its add-on's own shape) |
| Code the server writes (`writeCode`, and a deployment's own write routes) | in full, always (`codeFindings`) |
| A change the model wrote (the engine's `change` and its make tools, a single call's answer, a prepared answer) | each part by its kind (`modelOps`): a style by `cleanCss`, a script by the rules for generated scripts, markup put in by `markupFinding` (tags and attributes one by one against a list, an address a web address, a path or an anchor), an attribute by its name and value. On the engine a part refused refuses the whole and the model is told; on a single call, which has no second turn, the answer keeps none of the change and its words say why. Nothing of such a change reaches the site's list |
| A document of sections: a new page and a variant the model wrote (`pageDocOf`, and what is streamed while a new page is written), a variant's section given back from the page's own document (`variants/revert`), a page migrated (`migrationOf`) | mended, then read (`docMended`, `docFinding`): tag by tag and attribute by attribute against the list for a document (the tags a change's markup may hold and the document's own `body`; no style attribute; an address read as a browser reads it: no scheme, or `http`, `https`, and for a link `mailto`, `tel`, `sms`; an attached picture as `attachment:N`). What a document does not hold is taken out and said (a new page's `left`, a migrated page's notes); a document the reader still does not pass is not kept: the model is told, or the route answers the error |
| A document saved or pushed: a page or a set of variants written to DA (`docOk`, in the extension's background and in a deployment's write route), a design's example page pushed to a design branch (`designFilesOk`) | its shape, then the same reader (`docFinding`); refused whole |
| A style sheet written into a site's code or pushed with a design (`cssRuns`, from `codeFindings` and `designFilesOk`), and a style kept as a change (`cleanCss`) | read as a browser reads it: as written, with its escapes decoded, and once more with its comments taken out. An import of another sheet, an expression, a binding, a script address or a closing style tag in any of the three readings refuses it. A site's own at-rules pass in a style sheet (`@page`, `@counter-style`, `@font-face`, `@namespace`); a style kept as a change is also held to the layout at-rules |

**In the page**, whatever a server hands over: the overlay reads an operation's markup by the document first and takes out what runs or
loads by itself (`opMarkup`), and judges an `attr` operation by the element it lands on (`opAttr`: a frame, a style sheet's link, a form and
the like keep their attributes; no handler, no address that runs). A draft's document (a new page, a variant, a migrated page) is parsed in
a document of its own and cleaned the same way (`opClean`) before its sections are in the page, on the board and in the extension's hidden
frames. The Figma add-on does the same for an icon (`iconIn`).

**What a request says of a check made elsewhere skips nothing.** The extension's background still adds `x-sl-checked: 1` after its own
check, and its requests come from an extension's origin (`browserChecked` reads both), but a client outside a browser can send both, so the
server runs `cleanOps` on every change all the same. For a person with the extension the check runs twice (well under a millisecond for a
change of ordinary size, see below): once in the browser so they hear at once, once here.

## Measured

Each check the server runs records its time on the request's context (`ctx.checks`: name and milliseconds; `cleanOps`,
`codeFindings`), which a deployment can log per call to compare the server's work before
and after checks moved to the browser.

The readers of a document and of a style sheet read their text once: twice the text takes about twice the time. On the largest inputs each
takes (a document of 400,000 characters, a design file of 1,500,000, a push of 6,000,000 together) a read takes some tens of milliseconds,
also for text shaped to make a pattern go back over it (a long run of white space, tags, quotes or comments left open);
`packages/server/test/documents-read.test.mjs` holds a bound on it.
