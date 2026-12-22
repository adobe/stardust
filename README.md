# Stardust

A design agent on the page. Select any part of a live web page, comment on it, and Stardust answers in the thread with a change it applies
to the page in your browser: no source is edited, every change can be switched off, tuned by hand, and kept in named versions.

Three pieces, usable apart:

| Package | What it is |
|---|---|
| `packages/overlay` | The overlay: selection, comment threads, changes and versions. One script, host-agnostic: mount it in any page or app. |
| `packages/extension` | A Chrome extension that puts the overlay on any page you visit. |
| `packages/server` | The API behind the overlay: threads, versions, the design agent and its model calls. Runs on Node (`packages/node`) or Cloudflare Workers (`packages/worker`). |
| `packages/figma` | Optional module, Refine in Figma: a part of the page goes to Figma as layers, edits there show on the page and become a change (its server module, host routes, overlay add-on, Figma plugin and relay; see its README). |

You bring the model key; the server never ships with one.

## Run it on your machine

```sh
npm install
export ANTHROPIC_API_KEY=…            # or ANTHROPIC_FOUNDRY_API_KEY + ANTHROPIC_FOUNDRY_RESOURCE, or OPENAI_API_KEY
npm start                             # → http://127.0.0.1:4330
```

The Node host keeps post-response jobs until they settle. `server.jobsDone()` waits for them. A job that never settles keeps it waiting.
The host logs a rejected job's message once and consumes the rejection.

Try it on the demo page: open http://127.0.0.1:4330/demo?overlay (a fictional product page with the overlay added).

Then, on your own pages, either:

- **Extension**: `npm run build --workspace @adobe/stardust-extension`, open `chrome://extensions`, turn on Developer mode, *Load unpacked*
  → `packages/extension/dist`. In the extension's options set the API to `http://127.0.0.1:4330`. Click the icon on any page (or Alt+Shift+S). The overlay comes only on that click, or on a site you turned on (right-click the icon: Always on this site); a page cannot start it.
- **A page of your own**: add the overlay with a script tag:

  ```html
  <script src="http://127.0.0.1:4330/overlay.js" data-api="http://127.0.0.1:4330" data-mode="viewer"></script>
  ```

- **An app**: load the script with `data-manual` and mount it yourself (see `packages/overlay/README.md`, and `examples/embed` for a
  page that does it):

  ```js
  window.Stardust.mount({ api: 'https://your-api.example', mode: 'app', transport: 'fetch', user: { name: 'Ada' },
    headers: { authorization: `Bearer ${token}` } });  // headers: your app's own auth, if your server asks for it
  ```

## Deploy the API to Cloudflare

See `packages/worker/wrangler.example.jsonc`: create a KV namespace, set your model key as a secret, `npm run deploy
--workspace @adobe/stardust-worker`. A Worker with no sign-in answers nobody until you open it on purpose: a passcode (`SL_CODE`, asked
for every model call), `SL_OPEN=1` (anyone who finds the URL may use it and spend your model key), or a sign-in (below).
The example lets the platform serve files in `public/` before the Worker runs: `run_worker_first` names only `/api/*` and `/s/*`.
Those files are served whatever the request's headers are. Forwarding covers every path the Worker itself answers. Set
`run_worker_first` to `true` when the rule must cover those files too.

## Configuration

Every setting is an environment variable; `.env.example` lists them (`node --env-file=.env packages/node/server.mjs`).

| Variable | |
|---|---|
| `ANTHROPIC_API_KEY` | Claude through the Claude API. A `-fast` model id (`claude-opus-5-5-fast`) runs that model in fast mode. |
| `ANTHROPIC_FOUNDRY_API_KEY`, `ANTHROPIC_FOUNDRY_RESOURCE` | Claude in Microsoft Foundry. |
| `OPENAI_API_KEY` | OpenAI, behind the same request shape. |
| `SL_MODELS` | Which model does which task, JSON over the defaults in `packages/server/src/models.mjs`. |
| `SL_CODE` | A passcode the overlay must send for every model call. With no sign-in, it also opens the server to requests from anywhere. Wrong values are bounded per caller address; `SL_CODE_NEXT` is accepted too while the passcode is being changed (`docs/security.md`). |
| `SL_OPEN=1` | With no sign-in, answer requests from anywhere. Without it (or `SL_CODE`) the Node server answers only this computer (its localhost pages, the extension, local processes) and a Worker answers nobody. |
| `SL_FORWARD_SECRET` | The forwarding service's primary secret, 32 to 256 characters in the forwarded-sign-in grammar. Read only by a host given `forwarded: true`; the shipped server and Worker are not. |
| `SL_FORWARD_SECRET_NEXT` | Its next secret during replacement. Read only by a host given `forwarded: true`; leave it out otherwise, not empty. |
| `SL_RATE_HOUR`, `SL_UPLOAD_MAX_MB`, `SL_UPLOAD_TOTAL_MB`, `SL_DAILY_CAP_USD`, `SL_PRICES` | The limits on model use and uploads and the prices its cost is estimated with (`docs/MODEL-USAGE.md`): 60 requests an hour per signed-in person, 10 MB an upload, 200 MB a person, no cap on a day's cost unless set. |
| `SL_UPLOAD_TTL_S`, `SL_PROTECTED_TTL_S`, `SL_OPEN_HOSTS`, `SL_HASH_SALT` | How long uploads (30 days) and the content of a site behind a login (7 days) are kept, in seconds; hosts never taken for one; the salt of the hash a deleted person's usage totals are kept under (`docs/RETENTION.md`). |
| `SL_OFF` | Tools to hide in the overlay, comma-separated. |
| `SL_PROXY=on` | Serve any page at `/s/<host>/<path>` with the overlay added. It drops the page's CSP: local use only. |

## Extending the server

`createHandler({ auth, modules })` (`packages/server/src/handlers.mjs`) is what both hosts run:

- **auth**: who is asking. The default is anonymous (threads are still kept per browser), for this computer only unless opened with
  `SL_CODE` or `SL_OPEN=1`; a website open in the same browser cannot use your local server. `imsAuth({ signIn, label })`
  (`packages/server/src/auth-ims.mjs`) signs people in with Adobe IMS through a sign-in website you run (it trades their IMS token for a
  Stardust session; the page only ever holds the session; `allow` limits who may sign in, e.g. `allowList('@example.com, org:<id>@AdobeOrg')`). `forwardedAuth({ profileUrl, message, otherwise, timeout, clock })`
  (`packages/server/src/auth-forwarded.mjs`) checks an IMS token added by a trusted forwarding service. The default timeout is 10 seconds.
  `profileUrl` is the IMS profile address (production IMS by default), or a function of the token for a service that signs people in at
  more than one IMS environment: it answers the address, `{ url, realm }` (the person then carries `realm`), or `null` (not taken);
  `tokenIssuer(token)` (`packages/server/src/auth-ims.mjs`) reads the environment a token names, unverified (see `docs/security.md`).
  Set `forwarded: true` on a host and use the marked auth:

  ```js
  await startServer({ auth: forwardedAuth(), forwarded: true, env: process.env });
  export default makeWorker({ auth: forwardedAuth(), forwarded: true });
  ```

  The host reads `SL_FORWARD_SECRET` and, when present, `SL_FORWARD_SECRET_NEXT`; the option never names entries. The primary entry is
  required. Each present value is 32 to 256 characters and uses only `A-Z a-z 0-9 . _ ~ + / = -`. Length is not strength: make it
  random, for example 32 random bytes encoded as base64. Node reads the entries at start. The Worker reads them with every request.
  `forwardedAuth()` returns `forwarded: true`. That mark promises that every request with a string `req.bearer` uses
  `forwardedAuth`'s own `user` and `route`, never another auth, so every identity it accepts is checked with IMS. The host can require the
  mark but cannot check the promise. Spreading `forwardedAuth()` into another object carries the mark; code that then replaces `user` or
  `route` takes the promise over. A host refuses `forwarded` with an unmarked auth, so a forwarded token cannot fall into the default
  anonymous auth.

  The service sends `x-sl-forwarded: {secret}` exactly once and `authorization: Bearer {token}`. With `forwarded`, the server takes
  `authorization` from that service only, on every path; a host route can rely on an authorization header having crossed the trusted
  service. `Bearer` ignores case. One or more spaces follow it. The token uses letters, digits, `-._~+/`, and final `=` characters; spaces
  may follow it. Any other authorization value gives the forwarded auth no usable token. A token longer than 10,000 characters is refused
  without asking IMS.
  Consequently nothing else can use `authorization` on this server: a page mounting the overlay with its own authorization header, a
  host route taking that header from somebody else, or a gate that makes the browser send it all get the fixed 403 without the service
  secret when the caller is of the same origin or is not a browser. A page of another origin never gets that far: its preflight comes
  back without `authorization`, so the browser does not send the call.

  For `/api/`:

  | `x-sl-forwarded` | `authorization` | Result |
  |---|---|---|
  | Matches once | Present | Forwarded. `req.bearer` is the token, or `''` for an unusable or repeated authorization header; the route then decides its status. |
  | Matches once | Absent | Forwarded with `req.bearer: ''`; a protected route normally answers `401` with the auth's message. |
  | Absent, wrong or repeated | Either header is present | `403 This request was not forwarded by the trusted service.` before routes, auth, sessions or modules. |
  | Absent | Absent | An ordinary page call, subject only to the differences below. |

  For every other path:

  | `x-sl-forwarded` | `authorization` | Result |
  |---|---|---|
  | Matches once | Present | The request continues with `authorization` unchanged and `x-sl-forwarded` removed; the route, file, proxy or asset decides its status. |
  | Matches once | Absent | The request continues without `x-sl-forwarded`; what follows decides its status. |
  | Absent, wrong or repeated | Either header is present | `403 This request was not forwarded by the trusted service.` before routes, files, the proxy or assets. |
  | Absent | Absent | The ordinary host behavior, subject only to the differences below. |

  These tables cover every path the Node host answers and every path the Worker itself answers. With the example Worker asset setting,
  files in `public/` are served whatever their request headers are, before the Worker sees them; use `run_worker_first: true` when files
  must follow the rule. On a usable forwarded host, a request with neither service header differs from the same request without the
  option only in these ways: a `bearer` returned by `requestExtras` is dropped; every answer carries the fixed filtered allowed-header
  list, so a preflight gets that list rather than the list it asks for; and the environment handed on lacks both secret entries. Node
  uses the copy made at start, including for its own per-request `SL_PROXY` check. The Worker makes a new copy for every request and hands
  it to `routes` and `requestExtras`.

  Any option value except `true`, `false` or absence is unusable. Node does not start when the option, auth mark or entries are unusable,
  and its entry error names the entry and whether it is missing, short, long or has a forbidden character without showing the value or
  its length. `makeWorker` throws for an unusable option or auth mark. With usable code configuration but unusable entries, a Worker
  request carrying either service header answers `503 Forwarded sign-in is not configured.` on every path the Worker answers before
  routes, request extras, the handler or assets. With no option, host behavior is unchanged.

  With `forwarded`, a preflight never allows `authorization`, `x-sl-forwarded` or `*`, including through the host's `headers` option. On a
  trusted API call the host supplies `query` and `bearer`, removes `sessionId`, and withholds the raw request; `requestExtras` values for
  `query`, `sessionId`, and `bearer` are not used. The secret header and both secret entries are not handed to routes, request extras, the
  handler, an auth or a module, and they are absent from the environment those receive. Node removes the header from the request object
  itself before its first `await`. This removal promise covers everything the host hands the request to. On a request carrying
  `x-sl-forwarded`, a listener added to the Node server normally runs after that synchronous redaction but before the trust comparison
  finishes: it can still see `authorization` and act before the request is accepted or refused. A prepended listener or runtime observer
  that runs earlier can see the original header. On a Worker, anything the platform logs or runs before the Worker can see the original
  request. These are outside the downstream handoff. Code in the same Node process or the same Worker can still read the runtime's own
  environment. Node hands downstream code a copy made at start.

  The forwarding service must:

  - Send its secret as `x-sl-forwarded` exactly once on every call it forwards, and never pass on an `x-sl-forwarded` that the request
    brought. The secret says that the call came through the service. Keep it where no page can read it, and use a private or encrypted
    connection to the server.
  - Send the token of the person signed in at the service as `authorization: Bearer {token}`, once: the token that the request brought in
    its own `authorization` header, or else the one that the service's own sign-in holds. The token says who; this server checks it with
    IMS and takes nothing else about the person from the service.
  - Not let a page of another site make it send a call: forward the API under its own origin, and when the token comes from its cookie,
    refuse calls from other sites. Both hosts accept a `text/plain` POST body as JSON, so a plain cross-site form post through a service
    that accepts other sites could otherwise act as the signed-in person.

  The service need not pass on `x-sl-session` or `sls`; this server ignores both on a forwarded call.

  The service need not send `authorization` outside `/api/`. If it does, host routes and files, and assets the Worker itself handles, see
  the person's token. The proxy drops it before its upstream request.

  Replace a secret without a gap:

  1. Check the new value against the 32-to-256-character grammar, then put it in `SL_FORWARD_SECRET_NEXT`; both values are accepted. A bad
     next value prevents Node from starting and makes every forwarded Worker call answer 503. Restart every Node instance; the Worker
     sees the entry on the next request.
  2. Only after every Node instance has restarted, switch the forwarding service to the new value; it remains accepted.
  3. Put the new value in `SL_FORWARD_SECRET` first, then remove `SL_FORWARD_SECRET_NEXT`. Removed means the entry is gone, not empty: an
     empty entry is unusable. Restart every Node instance; the Worker sees each change on the next request.

  At every step the value sent by the service is accepted. A page behind the service needs neither the token nor a Stardust session. A
  host that wants only its own people to reach the API must keep the API itself off the public network; the code does not do that.
  A forwarded refusal carries this auth's `message`. For a page call with neither service header, a protected route carries
  `otherwise.message` when it has one, else this auth's message. A module that needs the checked person's token uses `ctx.user.token`.
  Or plug in your own with
  `{ config, user(ctx, req), route?, open?, message? }`; `user` may return a person, `null`, an `Error`, or an object or function with its
  own `error` property. An `Error` and a value with that own property are refusals. `status` is used only when it is an integer from 400
  through 599, otherwise 401; the text is `error` only when it is a non-empty string, otherwise the auth's `message` or the default. An
  `Error`'s message is not shown.
  `null` answers 401 on a route that needs a person. The overlay and the extension read `GET /api/auth/config` to know whether to show a
  sign-in, and where.
- **modules**: features outside the core, each `{ name, features, route(kit), open?(route), reset?(ctx, where) }`. A feature no module
  provides is reported as off, and the overlay hides its tools. Both hosts put `waitUntil` on `ctx`, also without `forwarded`; a module
  passes it a promise for work that must finish after the response. `packages/figma` is one, with the host routes and overlay add-on it brings.

## Tests

```sh
npm test                                   # the API: unit tests
cd test/smoke && npm install && npm run smoke   # the overlay on the demo page, headless
npm run smoke:forwarded                    # (in test/smoke) the overlay in forwarded mode
npm run smoke:next                         # (in test/smoke) the interface being built, with its switch on (docs/NEXT.md)
```

The smoke test answers with a fixed fake model (`test/smoke/server.mjs`): no key, nothing billed, the same answer every time.

## Security

Who a server answers, how a sign-in plugs in, what the extension lets a page do: `docs/security.md`. Report a vulnerability privately:
`SECURITY.md`.

## Contributing

Issues and pull requests are welcome: `CONTRIBUTING.md` (the Adobe CLA, how to test a change) and `CODE_OF_CONDUCT.md`.

## License

Apache-2.0, see `LICENSE`. Third-party notices: `NOTICE`.
