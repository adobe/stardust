# The new interface, behind a switch

The overlay's interface is being rebuilt in steps. Until the last step both interfaces live in `packages/overlay/src/overlay.js`, and
one constant chooses between them: `NEXT`.

## The switch

`NEXT` is set once in `start(O)` and never changes while the overlay is mounted. First that speaks:

1. `ui: 'off'`: off, whatever the address says. The extension passes it from a build made without `--ui`.
2. The address, for one tab: `?sl-ui=next` or `?sl-ui=now`. Kept in `sessionStorage['sl:ui-next']`, then taken out of the address.
3. The mount option `ui: 'next'`: `Stardust.mount({ ui })`, the script's `data-ui`, or `window.__SL_UI` (the extension passes what its
   options page stored).
4. Otherwise off.

A window narrower than 600 px at start keeps today's interface.

A server can keep it off. `next` is on the not-ready list (`UNREADY`, `packages/server/src/handlers.mjs`), so `identify` answers `off`
with `next` unless the server's `SL_ON` names it. An overlay that started in the new interface and reads that starts again in today's,
once, and remembers it for the site. `identify`'s refusal of someone signed out carries the same `off`, so the lock holds on the sign-in
card too; a server from before that sends none there, and the overlay then stays as it started. Where the server cannot be reached
nothing can be asked: the one card that says so is shown in the interface the overlay started in. In forwarded mode a refusal for want
of a sign-in ends the overlay at its gate, also as it started.

The extension's build: `--ui switch` shows “The new interface” on the options page; `--ui next` also makes it the build's default (test
runs); with no flag the build has no switch.

While it is on: the overlay's host carries `data-ui="next"`, `<html>` carries the class `sl-nx`, `window.__slNext` exists, and the
add-ons' kit says `next: true`. In both interfaces `window.__stardustLive.ui` is `'now'` or `'next'`, and `window.__stardustLive.ready`
is true once boot has drawn. Where boot stops on a card instead, `ready` is true too and `window.__stardustLive.stopped` says which:
`'no-server'`, `'signed-out'`, `'no-page'`, or `'no-start'` in forwarded mode. In forwarded mode the host's sign-in can end at any
moment, during boot or after it: the overlay ends at its gate for good, and from then on `ready` is true and `stopped` is `'signed-out'`.

## How it is housed

1. New code lives in new sections of `overlay.js`, headed `/* ---------- next: <name> ---------- */`, together, just before the add-ons
   section. New names start with `nx`; the state object is `NX`.
2. An old function is not rewritten inside. Where the old interface is entered, one line hands over: a seam. Every seam names `NEXT` and
   is listed below.
3. Code both interfaces share is changed in place and leaves today's interface as it was. The tests, run with the switch off, say so.
4. No seam and no `nx` name inside a part marked `// <see-frame>`: those parts are cut out for the extension's hidden frames, and a test
   checks that they call nothing outside themselves.
5. Styles: `CSS_TEXT` is not touched. The new rules are `NX_CSS`, adopted as one more sheet of the shadow root when `NEXT` is on. New
   pieces have class names that start `nx-`. A board's new rules are `NX_PAGE_CSS`, in the page's head as `#sl-nx-css`, every rule under
   `html.sl-nx`.
6. Colours are custom properties named `--nx-…` on `:host([data-ui="next"])`, with light values on `:host([data-ui="next"].t-light)`.
   Under the switch today's `--sl-…` properties are set again to them, so the pieces that are kept stand on the same ground.
7. Add-ons keep their hooks, called by the new pieces at the same moments.

## The colours

`--nx-ground`, `--nx-box`, `--nx-line`, `--nx-line-2`: surfaces and lines. `--nx-ink`, `--nx-ink-2`, `--nx-ink-3`: text; the third for
grey words in an empty field only. `--nx-fill`, `--nx-fill-ink`: the one filled control. `--nx-signal`, `--nx-signal-ink`,
`--nx-signal-edge`, `--nx-signal-soft`: what is selected, and nothing else. `--nx-focus`: keyboard focus, and nothing else.
`--nx-hover`, `--nx-shadow`. `--nx-d1`, `--nx-d1-soft`, `--nx-d2`, `--nx-d3`: data in charts.

`NX_CSS` holds them, then today's properties set again, then one rule for each place where today's accent meant “selected” or where a
rule writes a colour of its own. Each of those rules is today's selector after `:host([data-ui="next"])`, so it outweighs the rule it
answers. Not set again: `--sl-bar` and its three, `--sl-deep`, `--sl-tip` and its two (the toolbar's navy, the mark's tile, the
tooltips). Menus, the gallery, start cards and dialogs draw on `--sl-bar` today, so one rule puts them on `--nx-ground`.

On a board the same set is declared on `html.sl-nx`, with the light values on `html.sl-nx.sl-nx-light` (`setTheme` mirrors the theme
there). Today's board keeps its navy bars in both themes, so the rules of `NX_PAGE_CSS` that answer it write their colours out. The
board's pieces of later steps draw with the properties.

## The sections

| Section | Holds | Since |
|---|---|---|
| next: the ground | `nxRefuse`, `NX`, `window.__slNext`, `NX_CSS` and the statement that adopts it as the shadow root's third sheet, `NX_PAGE_CSS` | step 0 |

## The seams

| Where | The line | Since |
|---|---|---|
| `start(O)`, beside `MODE` | `let nxRefused`, `const NEXT = …` | step 0 |
| the `start` event | `ui: NEXT ? 'next' : 'now'` | step 0 |
| where the host is made, and `setTheme` | `data-ui`, the class `sl-nx`, the theme's class | step 0 |
| where the save card is framed | `&ui=next` | step 0 |
| `canvasMount` | `#sl-nx-css`, right after `#sl-cv-css` | step 0 |
| `addonKit` | `next: NEXT` | step 0 |
| `boot`, at `identify`'s refusal of someone signed out and after `off` is read | start again when the server says no (`nxRefuse`, in the section); forget a refusal the server took back | step 0 |
| `window.__stardustLive` | `ui` | step 0 |

## The tests

`npm run smoke:next` in `test/smoke` runs the overlay with the switch on, on a server of its own with `SL_ON=next`. It reads the colours
as they are drawn, in both themes and on a board, and sweeps every piece it opens for words in the colour of their own ground.
`packages/extension/test/ui.test.mjs` holds the build's and the options page's part. `packages/server/test/seams.test.mjs` holds the
not-ready list.
