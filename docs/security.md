# Security model

Stardust acts for a person on a live page: it calls a language model with your key, keeps threads and versions, and can read a site's
usage data. This page says who a Stardust server answers, how a sign-in plugs in, what the extension lets a page do, and where secrets
live. Report a problem privately: [SECURITY.md](../SECURITY.md).

## Who a server answers

The server's **auth** (`createHandler({ auth })`, `packages/server/src/auth.mjs`) decides who is asking. Without one it is **anonymous**:
no sign-in, threads and versions kept per browser ("space"). Anonymous is safe by default:

- **The local server** (`packages/node`) listens on `127.0.0.1` and answers **this computer only**: requests from this machine that come
  from a page on localhost, an extension, or a process here. A website open in the same browser sends its own `Origin` and is refused,
  so it cannot spend your model key or read your threads.
- **A Worker** (`packages/worker`) is never "this computer": with no sign-in it **answers nobody**.
- Open a server to others **on purpose**: `SL_CODE` (a passcode the overlay sends with every model call; with no sign-in it also lets
  requests in from anywhere), `SL_OPEN=1` (anyone who reaches the server may use it and spend its model key), or a sign-in.

The list of models (`GET /api/models`) and the sign-in's own configuration (`GET /api/auth/config`) never need a person.
The Node host refuses a target it cannot parse or decode with `400 {"error":"Bad request."}` before routing. The API keeps its existing
`500` answer with the error's sentence; the host logs any other uncaught request failure and answers `500 {"error":"Internal server error."}`
if no answer began, or closes the connection if an answer began but did not end; a client which was told the length or reads chunks sees that the answer was cut.

## What a person can spend

A server opened to others spends its model key for them. Each model call is kept with its tokens and estimated cost, per person
(`docs/MODEL-USAGE.md`), and three limits bound it: requests that start model work per signed-in person per hour (60), the size of an
upload (10 MB) and of a person's uploads together (200 MB), and, when `SL_DAILY_CAP_USD` is set, a day's estimated cost for everyone
together, after which model work is refused until midnight UTC.

## What is kept, and for how long

Uploads are kept 30 days. What holds the content of a site behind a login (threads, versions, variant sets, drafts, captures, the site's
map and design files, migrated pages) is kept 7 days from its last write; a site is behind a login when this server's own read of its
page is refused or sent to a sign-in. A person deletes everything this server holds of them with `memory/forget { all: true }`, and is
told what they wrote to sites, which only their own access can remove (`docs/RETENTION.md`).

## Who sees a site's data

What Stardust keeps for a site and shows to everyone working on it is for the people who can read the site, and nobody else
(`packages/server/src/site-access.mjs`). That is: the changes and the board kept for the site, sets of variants shared on a page,
threads and versions kept with no browser space, the site's skills, its usage data key and reads, its map, its design system as uploaded
or read, a redesign's drafts with their versions, pages and coverage, what is agreed for the site and the records that are the site's.

- **The read.** The server asks the site's content store itself whether a person can read the site (a listing of the site's folder in
  DA, with the person's own token: `contentRead`). The token comes on one call, `site/access { url }`, which the extension's background
  makes for the tab's own site before it forwards the tab's first call (and again after an hour); nothing keeps the token. The answer
  is kept for the person and the repository, with the access rows of the memory (`da:<org>/<site>`):

  | The store answers | Taken as | Kept |
  |---|---|---|
  | `200` with a listing that lists something | yes | 12 hours; not asked again within 10 minutes |
  | `403` | no | until a token comes again: a no is asked again every time |
  | `200` with an empty listing, `404` | no (it says nothing of access: a folder the store does not have lists nothing, to anyone) | the same |
  | `401`, `5xx`, no answer, an answer that is not a listing | nothing | nothing: what was kept stands |

  What the overlay is told (`reachWords`) is what was checked, the person's Adobe sign-in asked of the store, and what the store answered,
  never more: "DA refused your Adobe sign-in for … (403)" for a refusal, "DA lists nothing in … for your Adobe sign-in: the site's content
  may be kept elsewhere, or not shared with it" for an empty listing (the reason is kept with the no), "DA no longer accepts your Adobe
  sign-in" when the check could not be made for a sign-in that ended, and that no sign-in came with the request when none did. Never
  that the person's account cannot read the site.

- **The reach of a request**, known once the person is (`reachOf`): `shared` only for a person signed in with a session, on an Edge
  Delivery page that is not a prepared one (a profile's), with a yes still holding. Everything else is `personal`: no answer yet or a no,
  a page that signs in by itself (no token ever comes), a forwarding service's person, the developer's own token, a page off Edge
  Delivery, a prepared page, a call that names no page. With the anonymous auth (no people, this computer only) nothing changes.
- **Personal means the person's own, by default.** In a personal reach the request's store is a view that names every key with the
  person's own id (`<key>:me~<a hash of who they are>`: a form no browser's space can have), except:
  - the families that are not a site's data (`GLOBAL`): sessions (`authsess`), uploads by their hash (`img`), the inspiration board and
    what is on it (`board`, `ref`: by the board's own id, the person's across sites), the Figma add-on's captures (`figma`, `figma-page`,
    `figma-img`, `figma-file`: by their ids, which its plug-in asks without a person), what is counted and bounded (`usage`), access as
    checked (`access`), taste (`taste`), the engine's own lists (`engine`), what is known of a host (`siteguard`);
  - the keys of the request's own browser space (they end in it: threads, a space's versions, variants and their data, the memory's keys
    of before), which were nobody else's already, so nobody loses their own comments and drafts when a site's reach is personal. Only a
    space named as the overlay names one (`sp_…`) is taken so: a space named like a page's id or a block would otherwise make a shared key
    look like one of its own.
- **A browser's space is the person's who first used it**, whatever its name (`site-access.mjs`, `spaceFor`). A request never has a space
  because it names it: the claim is the memory's (`spaces`) where there is a database, else the store's (`space:<name>`, holding the
  person's own id and nothing else of them), and it is known before the request reads or keeps anything. Anyone else who names the space
  keeps their own behind the same name (`<key>:<space>:me~…`), in a shared reach and in a personal one: they read and change nothing of
  the first person's, and nothing is refused. So two people who use one browser, or who open the same `#space=` address, each have their
  own threads, versions and drafts there. A name once claimed is never given to anyone else: after a delete of everything of theirs, the
  names of a person's spaces stay taken, by nobody (nothing is kept of who had them), and whoever names one afterwards, they too, has
  their own behind it. A board named by a space that someone else has is the person's own instead. The overlay makes a space from
  the browser's random source, never lets an address replace the one it keeps, and takes none from an address where the extension put it.

  A family nobody listed is the person's own, never shared. What a database keeps per site (what is agreed for it, the records that are
  the site's, design drafts) is keyed by `ctx.siteKey(key)`: the site's when shared, `<key>~me~…` otherwise. A run started by such a
  request works in the same store (its document says whose: `memory.me`).
- **What else finds data.** Every route finds a site's data from the request's `url` (the page, its site, its repository); an id it
  takes (a set, a draft, a thread, a version, a run) is looked up inside that page's or site's own lists. The board and the Figma
  captures are found by their own unguessable ids, as before. A usage data key is kept only for the domain the page's own data comes from.
- **A read that ends** (a yes kept, then a no from the store): the next request is personal at once; what is kept of a site behind a
  login in that person's browsers goes at once (`RETENTION.md`).
- **Skills**: installing or removing one takes the right to push to the site's repository (GitHub's answer, as for the site's memory:
  `MEMORY.md`), since a skill's code runs in the extension of everyone working on the site.
- **A test's own answer** (`SL_TEST_ACCESS=yes|no`, the Node host's environment) stands in for the content store on a developer's
  computer; it is ignored where a deployment says it is hosted (`SL_HOSTED`, `SL_CHANNEL`), and a Worker host never hands it on.
- **Not covered**: what was kept for a site before this stays where it was, the shared reach's; what people kept on pages that are now
  personal and that was not kept per browser space is out of their reach (no migration).

## Passcodes and sign-in attempts

Three things a caller can try values against: the server's passcode (`SL_CODE`), a deployment's own passcodes (an admin passcode, where
it has one) and the sign-in (`auth/session`). Each is bounded per caller address (`packages/server/src/attempts.mjs`; the host says the
address: the Node host its socket's, a Worker `cf-connecting-ip`):

- **A small number of failures in a window, then nothing is looked at**: five wrong passcodes, or ten failed sign-ins, in ten minutes from
  one address; every further attempt from it is answered `429` with when to try again, the right value too, until the oldest failure is ten
  minutes old. A request that sends no value is not an attempt. Callers behind one address (an office, a forwarding service) share a count.
- **Constant time**: a passcode is compared by the digests of both values, every byte looked at.
- **Nothing of an attempt is kept or logged**: the count is kept by a hash of the address for the window; the log says that a passcode
  was wrong, never which was tried, nor from where.
- **Changing a passcode**: a second value is accepted while it changes (`SL_CODE_NEXT`): set the next one beside the current, move the
  clients over, make it the current one and drop the old.

## Skills run only as installed

A site's skill is code from someone's repository, run in the sandbox of everyone who works on the site (`docs/INPUTS.md`). It is pinned to
a commit, and each of its files is checked by its content (`packages/server/src/skills.mjs`):

- **At install** the server reads every file of the skill where the browser will read it (its repository at the pinned commit): the
  files the skill names and what they import from their own repository, followed. It keeps a SHA-256 digest of each with the skill.
- **Before a run** the extension's background fetches those files and hands the sandbox only a file whose content has the digest
  recorded. One that differs stops the run, which says which file and why; nothing of the skill runs.
- **The sandbox loads nothing**: it runs the checked text from blobs, a skill's imports of its own files pointing at each other's. Its
  policy lets in scripts of the extension and blobs only: no address, not the skills' CDN either. A file that imports from another
  address does not load.
- A skill installed before digests were recorded gets them the next time the site's skills are read, as an install would record them;
  until then it does not run.

The engine's library is pinned to one exact version in the package and the lockfile (a test holds it), and CI audits the lockfile against
known advisories (`npm audit --omit=dev --audit-level=high`).

## Signing people in

An auth is `{ config, user(ctx, req), route?, open?, message?, forwarded? }`. `user` returns a person, `null`, an `Error`, or an object or
function with its own `error` property. An `Error` and a value with that own property are refusals. Their status is `status` when that is
an integer from 400 through 599, otherwise 401. Their text is `error` when that is a non-empty string, otherwise the auth's `message` or
the default text; an `Error`'s message is not shown. A protected route answers with the refusal, and `null` also answers 401. An open route
continues with `ctx.user` set to `null` after a refusal; `null` stays `null`. The overlay and the extension read `GET /api/auth/config`
(`{ required, signIn, label }`) to know whether to show a sign-in, and where.

The server names a person by their `userId`, else their `email`: both are strings, the first that is not empty names the person (cut to
120 characters). A person with neither is nobody: the server serves them as it serves a computer with no people (the reach `no-people`,
`site-access.mjs`): every key is kept as written, what it keeps per person is kept by the browser's space instead (`s:<space>`), shared
with whoever else uses it, and a delete of everything of theirs is refused. A person may carry `realm`, the IMS environment they signed in
at: a string of 1 to 32 of `a-z 0-9 -`, or nothing (absent, `undefined` or `null`). Any other value (`''`, `0`, `false`, a capital, a
`:`) fails the request where the server first names the person, before the server keeps anything of them: the handler throws a
`TypeError` that says what a realm is. What an auth did on its own before it answered, and what its own routes do, is its own. The Node
host answers `500` with the message; on a host that does not catch it (the Worker), the request ends in the platform's own error, without
the message. A person object an auth returns answers the same `userId`, `email` and `realm` every time they are read: the server reads
them more than once in a request. A person with a realm is someone else than the same `userId` or email without one or with another
realm: their name is
`realm:<realm>:` before their `userId` or email. A person without a realm keeps the name they had, with one exception: an id that, after
any leading `:`, begins `realm:`, a realm and a `:` (`realm:stage:42`) gets a `:` in front (`:realm:stage:42`), so that nobody without a
realm is named as someone with one. An auth of your own whose ids begin so would find those people renamed, and what was kept under their
old names left behind; an id such as `team:42` keeps its name. An auth of your own that already gives its people a property called
`realm` for something else finds it taken as this one by an upgrade: a value of that shape renames each such person (what was kept of
them is left behind under their old name), and any other value fails every request that names them, which is every one but
`auth/config`, an uploaded image (`img/…`) and what the auth's own routes answer (`auth/me`, for example). Rename such a property before
upgrading.

`imsAuth({ signIn, label })` (`packages/server/src/auth-ims.mjs`) signs people in with **Adobe IMS** through a sign-in website you run:

- The sign-in website runs on **its own origin**, the one your IMS client allows, and nothing else: any script on that origin could ask
  IMS for a token of a visitor who has an IMS session.
- For the extension, the website keeps **its own list of the servers it signs people in for**. The extension tells it which server the
  sign-in is for (`api`, beside `ext` and `state`); the website serves only a server on its list, and names it in its answer
  (`chrome.runtime.sendMessage(ext, { type: 'sl-signin', token, state, api })`). The extension takes an answer only when it names the
  server it asked for ("The extension", below). A deployment of your own runs its own website, with its own list, and an extension
  built for it (its manifest's `externally_connectable` names that website).
- It gets the person's IMS access token and hands it to the server (`POST /api/auth/session`), which reads the profile from IMS (a verified
  email is required) and answers with a **Stardust session** (`as_…`). The page only ever holds the session (`x-sl-session`). The session
  record says who (IMS id, email, name) and when it ends, never the token: **the server keeps no IMS token**. A stolen session, or a read
  of the store, reaches this Stardust server alone, never the person's account elsewhere. A session ends when the token it was made with
  would.
- What the server does as the person elsewhere needs their token **with that request**: `x-sl-adobe-token` (`req.adobeToken`), taken for
  that request only when its payload names the session's own person and it has not ended (`requestToken`; `403 not_your_token` else), and
  handed to the route as `user.token`. The extension's background sends it only on the routes a plugin names, for the tab's own site; a
  page cannot send it (the bridge drops a page's headers, and a preflight is never allowed it). Nothing stores or logs it.
- **Which IMS clients' tokens are taken** is the deployment's to say: `imsAuth({ clients })`, else `SL_IMS_CLIENTS` in the environment, a
  list of client ids separated by commas or spaces. With a list, a token is taken only when its payload names a listed client
  (`client_id`): at sign-in, once IMS has answered for the token (`403`); with one request (`403 not_your_token`); and the developer's own
  token. A forwarded person's token has a list of its own, `forwardedAuth({ clients })`, else `SL_FORWARD_CLIENTS` (`401`): a forwarding
  service signs people in with its own client, so it never falls back to the sign-in's list. No list: a token of any client is taken. A
  list that is set and names no client id takes no token at all, and the server's log says so.
- The extension's background also keeps the token, for the writes the person confirms there (`docs/WRITES.md`): in `chrome.storage.session`
  (memory only, gone when the browser closes, readable by the extension's own pages and background, not by content scripts or the page),
  sent to `admin.da.live` and `admin.hlx.page` only, dropped with the session (sign-out, or a 401 from the server).
- On a page that mounts the overlay (`viewer` mode), the website returns to the page with `#sl-session=…&sl-state=…`; the overlay checks the
  state it sent, takes the session out of the address at once and keeps it in the page's storage.
- **Who may sign in** is the deployment's to say: `imsAuth({ allow, denied })`. `allow(profile, { token, ctx })` is asked when a session
  is made, after IMS has said who the token is (and for the developer's own token on a local server): `true` signs the person in, `false`
  refuses them (`403` with `denied`, no session), `{ error, status }` says it could not be checked. `allowList(entries)` makes such a rule
  from a list of email addresses, domains (`@example.com`) and IMS organisations (`org:<id>@AdobeOrg`: the account is that organisation's
  own, the profile's `ownerOrg`, or the person belongs to it, read from IMS with their token only when needed). Without `allow`, anyone
  with a verified email signs in. A session already made is not checked again.

`forwardedAuth({ profileUrl, message, otherwise, timeout, clock })` (`packages/server/src/auth-forwarded.mjs`) is for an API behind a
trusted service that has signed the person in already:

- `profileUrl` selects the IMS profile endpoint. `message` selects the forwarded 401 text. `otherwise` handles page calls, which carry
  neither service header. `timeout` is the IMS time limit in milliseconds; it defaults to 10 seconds. `clock` supplies the time for tests.
  `forwardedAuth()` returns an auth marked `forwarded: true`. The mark promises that every request with a string `req.bearer` uses
  `forwardedAuth`'s own `user` and `route`, never another auth, so every identity it accepts is checked with IMS. The host can require the
  mark but cannot check the promise. Spreading `forwardedAuth()` into another object carries the mark; code that then replaces `user` or
  `route` takes the promise over.
- `profileUrl` may also be a function, for a service that signs people in at more than one IMS environment (a production one and a stage
  one) and one deployment that serves both. It gets the token and answers where to check it: an address; or `{ url, realm }`, the address
  and a name for its environment (1 to 32 of `a-z 0-9 -`), which the checked person then carries as `realm` and `auth/me` answers; or `null`
  or `undefined`: the token is not taken (the forwarded 401, no request). It answers at once: a promise (its rejection, if it rejects, is
  caught), a throw or any other answer is `503 Could not check your sign-in: try again.`, with no request, and nothing is remembered. It is
  asked only for a token neither remembered nor already being looked up. `tokenIssuer(token)` (`packages/server/src/auth-ims.mjs`) reads the
  environment a token names (its payload's `as`, for example `ims-na1` or `ims-na1-stg1`), else `null`:

  ```js
  const ims = new Map([['ims-na1', 'https://ims-na1.adobelogin.com/ims/profile/v1'],
    ['ims-na1-stg1', { url: 'https://ims-na1-stg1.adobelogin.com/ims/profile/v1', realm: 'stage' }]]);
  forwardedAuth({ profileUrl: (token) => ims.get(tokenIssuer(token)) });
  ```

  Give a realm only to the environment you add (the stage one here), never to one whose people the deployment already serves (the
  production one here, or the one `imsAuth`'s own sign-in uses): a realm given to an environment whose people it knew before without one
  makes them new people. What the server kept of them is then no longer theirs to see, export or delete, their limits start again, and a
  delete of everything of theirs no longer ends their sessions.

  That field is read, not verified: it only chooses whom to ask. Stardust does not check which environment issued a token: it relies on
  each IMS accepting only the tokens it issued. The realm a person carries is the one your table gives for the address that accepted their
  token, never the token's word, which is why the address and the realm belong in one table and are answered together. Answer only the
  fixed addresses of the environments you take, never an address made from the token, from a table that answers nothing for a name it does
  not hold (a `Map`, not a plain object). The function sees the token: it must not keep or log it.
- The same email address in two environments is two people (whoever holds an address in a stage environment is not the production
  account of it), and nothing promises that their `userId`s differ. Stardust keeps the people of different realms apart in what it keys by
  person: a person with a realm is `realm:<realm>:<userId>` to it, else `realm:<realm>:<email>`, and a person without one is their
  `userId`, else their email address, as before, so what it kept of them stays theirs (an id that, after any leading `:`, itself begins
  `realm:`, a realm and a `:`, which no IMS user id or email address does, gets a `:` in front, so the two never meet: see `realm` above).
  Keyed by person, and so kept apart: where the server has a database, their memory's records, pages, findings and intents (and so what
  an engine run recalls); with or without one, their access and taste, their model use (an engine run's too) and its limits, and their
  uploads' account. What is keyed by a browser's space (threads, versions and variant sets, and, without a database, the memory's records,
  pages, findings and intents, and so what a run recalls) follows the request's reach ("Who sees a site's data"). A forwarded person's is
  always personal: a key is kept as written, and so shared with whoever else uses that browser, only when it ends in a space the overlay
  made (`sp_…`); in another space (one a page's address names, `#space=team-review`) or none it is written as the person's own
  (`<key>:me~<a hash of their name>`), and so kept apart, by realm too. The inspiration board is the exception: it is kept by its own id,
  and its keys (`board`, `ref`) are kept as written in every reach. Its id is the extension's board id when there is one, else the
  request's space when it is the person's own, and then it is not kept apart; with neither, the person's own id (`board:me~…`, in a
  personal reach or a shared one), and then it is. The overlay always sends a space, so that last case is a call made without the overlay. Two people who open
  `#space=team-review` without the extension each have their own board (the first to use the name has the space); with the extension, two people on one browser share its board in every space.
  A person signed in with a session has a personal reach too unless the site's read holds; in a shared reach every key is kept as written,
  so what is kept in a browser's space, whatever its name, is
  the person's who has that space (above), and what is kept in none is shared by everyone who can read the site (such a person has no realm). A delete
  of everything of theirs removes what is theirs by person and what the browsers tied to them hold (`docs/RETENTION.md`). Sessions are
  made only by `imsAuth`'s own sign-in, whose people carry no realm, so a delete of everything of a person with a realm ends none. Without
  a database, the host's store keeps under the person's name only their access as checked, taste, model use and uploads' account; a
  personal reach's site data is under their own id (`me~<hash>`) instead. The Node host's file store names a key's `:` and `/` as `_`, so
  there the first are one file for two people whose names differ only where one has `:` and the other `_` or `/`: two ids that differ only
  so, or a person with a realm and one without whose id is so (`realm:stage:x@example.com`, of the realm `stage`, and
  `realm_stage_x@example.com`); the second never are, since each one's `me~` id differs. A deployment that takes more than one IMS
  environment needs a store that keeps keys as they are, or a database. What a deployment still has to do is the same for the keys of its
  own: wherever its own code decides by who the person is or keeps something per person (a module, a wrapper, a store of its own), an
  email address or a domain says nothing of the environment, and `realm` is there to tell the people apart. A person without a realm (a
  string `profileUrl`, none, or an answer without one) has no `realm` key, as before.
- `forwarded: true` on `startServer` or `makeWorker` enables the host check. No other present value is usable. The host reads
  `SL_FORWARD_SECRET` and, when present, `SL_FORWARD_SECRET_NEXT`; the option cannot name another entry. The primary entry is required.
  Every present value must be 32 to 256 characters and contain only `A-Z a-z 0-9 . _ ~ + / = -`. Length is not strength: make the
  secret random, for example 32 random bytes encoded as base64. Node resolves and checks the entries at startup:

  ```js
  await startServer({ auth: forwardedAuth(), forwarded: true, env: process.env });
  ```

  A Worker resolves them from the `env` passed to each request:

  ```js
  export default makeWorker({ auth: forwardedAuth(), forwarded: true });
  ```

  Node does not start when the option, auth mark or entries are unusable. Its entry error names the entry and says whether it is missing,
  shorter than 32 characters, longer than 256 characters or contains a forbidden character, without showing the value or its length.
  `makeWorker` throws when the option or auth mark is unusable. With usable code configuration but unusable entries, a Worker request
  carrying `authorization` or `x-sl-forwarded` answers `503 Forwarded sign-in is not configured.` on every path the Worker answers before
  routes, request extras, the handler or assets. With no option the hosts keep their ordinary request and preflight behavior.
- The service sends its secret exactly once as `x-sl-forwarded: {secret}` and the person's token as `authorization: Bearer {token}`.
  With `forwarded`, `authorization` belongs to the forwarding service on every path. The call is trusted only after the secret matches.
  `Bearer` ignores case. One or more spaces follow it. The token uses letters, digits, `-._~+/`, and final `=` characters; spaces may
  follow it. Any other authorization value is a forwarded call without a usable token.
  Consequently nothing else can use `authorization` on this server: a page mounting the overlay with its own authorization header, a
  host route taking that header from somebody else, or a gate that makes the browser send it all get the fixed 403 without the service
  secret when the caller is of the same origin or is not a browser. A page of another origin never gets that far: its preflight comes
  back without `authorization`, so the browser does not send the call.

  For `/api/`:

  | `x-sl-forwarded` | `authorization` | Result |
  |---|---|---|
  | Matches once | Present | Forwarded. Except for `auth/config`, the auth's own answer to `auth/logout`, and an answer from a host's `routes` or `wrap`, the auth resolves the usable token through IMS or its still-usable memory/shared lookup before the route says whether it is open; an unusable or repeated authorization header gives `req.bearer: ''`. |
  | Matches once | Absent | Forwarded with `req.bearer: ''`; a protected route answers the forwarded 401. |
  | Absent, wrong or repeated | Either header is present | `403 This request was not forwarded by the trusted service.` before routes, auth, sessions or modules. |
  | Absent | Absent | An ordinary page call, subject only to the differences below. |

  For every other path:

  | `x-sl-forwarded` | `authorization` | Result |
  |---|---|---|
  | Matches once | Present | The request continues with `authorization` unchanged and `x-sl-forwarded` removed; the route, file, proxy or asset decides its status. |
  | Matches once | Absent | The request continues without `x-sl-forwarded`; what follows decides its status. |
  | Absent, wrong or repeated | Either header is present | `403 This request was not forwarded by the trusted service.` before routes, files, the proxy or assets. |
  | Absent | Absent | The ordinary host behavior, subject only to the differences below. |

  These tables cover every path the Node host answers and every path the Worker itself answers. The example Worker asset setting lets the
  platform serve files in `public/` first because `run_worker_first` names only `/api/*` and `/s/*`; those files are served whatever their
  request headers are. Set it to `true` when files must follow the rule too. On a usable forwarded host, a request with neither service
  header differs from the same request without the option only in these ways: a `bearer` returned by `requestExtras` is dropped; every
  answer carries the fixed filtered allowed-header list, so a preflight gets that list rather than the list it asks for; and the
  environment handed on lacks both secret entries. Node uses the copy made at start, including for its own per-request `SL_PROXY` check.
  The Worker makes a new copy for every request and hands it to `routes` and `requestExtras`.

- The forwarding service must:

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
- Another browser origin must preflight either service header. With `forwarded`, a preflight never allows `authorization`,
  `x-sl-forwarded` or `*`, including through the host's `headers` option. An app that sends other headers of its own must list them there.
- Replace a secret without a gap:

  1. Check the new value against the 32-to-256-character grammar, then put it in `SL_FORWARD_SECRET_NEXT`; both values are accepted. A bad
     next value prevents Node from starting and makes every forwarded Worker call answer 503. Restart every Node instance; the Worker
     reads the entry on the next request.
  2. Only after every Node instance has restarted, switch the forwarding service to the new value; it remains accepted.
  3. Put the new value in `SL_FORWARD_SECRET` first, then remove `SL_FORWARD_SECRET_NEXT`. Removed means the entry is gone, not empty: an
     empty entry is unusable. Restart every Node instance; the Worker reads each change on the next request.

  At every step the value sent by the service is accepted.
- The comparison uses Web Crypto SHA-256 in Node and Workers. Configured values are hashed at Node startup and for each Worker claim; the
  caller's value is hashed once, then all 32 bytes of every configured digest are XORed without an early return. A match does not skip the
  remaining configured secrets.
- The secret stays at the host boundary. Its header and both environment entries are removed before routes, `requestExtras`, the handler,
  an auth or a module receives the request or environment. A trusted Worker call also has no `ctx.request`. Node removes the header from
  the request object itself, including `headers`, `headersDistinct` and `rawHeaders`, before its first `await`. This removal promise covers
  everything the host hands the request to. On a request carrying `x-sl-forwarded`, a listener added to the Node server normally runs
  after that synchronous redaction but before the trust comparison finishes: it can still see `authorization` and act before the request
  is accepted or refused. A prepended listener or runtime observer that runs earlier can see the original header. On a Worker, anything
  the platform logs or runs before the Worker can see the original request. These are outside the downstream handoff. Fixed refusals and
  startup errors do not contain a value or its length. Code in the same Node process or the same Worker can still read the runtime's own
  environment. Node hands downstream code a copy made at start.
- A host that wants only its own people to reach the API must keep the API itself off the public network. The code does not enforce that.
- The service normally forwards the API under a path on the page's own origin. A page behind it needs neither the token nor a Stardust
  session; a session header the page sends anyway is dropped when the call is forwarded.
- On a forwarded call the host supplies `query` and `bearer` and removes `sessionId`; values returned for `query`, `sessionId`, and
  `bearer` by `requestExtras` are not used. It carries no Stardust session, including one in the address.
- A non-empty usable token of at most 10,000 characters is checked with IMS unless a still-usable memory entry or shared lookup already
  covers it. A longer token is refused without asking IMS. A 400, 401, or 403 is a refusal. A profile without a verified email is a refusal.
  A token with less than one minute left is a refusal. Exactly one minute left is still valid. With no `otherwise`, its default answer is
  `401 Sign in to use Stardust.` A forwarded refusal carries this auth's `message`. For a page call with neither service header, a route
  that needs a person carries `otherwise`'s `message` when it has one, else this auth's message.
- The token payload normally supplies its end. If the end cannot be read, the auth uses 20 hours from the IMS check. The person's `exp`
  is capped at 24 hours from that check.
- A failed connection, the 10-second limit, a 5xx, an unexpected status, or unreadable JSON is unavailable. It answers
  `503 Could not check your sign-in: try again.` A parsed JSON value without a verified email is a refusal.
- Each `forwardedAuth` has its own memory. It remembers up to 300 tokens and drops the oldest first. An entry is used for at most five
  minutes and never into the token's last minute. An entry past that time stays in the map, with its token, until that token comes again or
  300 newer tokens push it out. It remembers no failure. Calls for the same token share one IMS lookup. Every call gets its own copy of the
  person. The person has `via: 'forwarded'`, and the `realm` a `profileUrl` function answered when it answered one; the memory keeps the
  realm with the person.
- The memory never uses the store. After the service secret matches, `req.bearer` is the token for an authorization header in the form
  above; it is `''` when that header is absent, unusable or repeated. An open route receives it even when IMS refused it or could not be
  asked. A module or wrapper can read its copy of the checked person from `ctx.user`, including `ctx.user.token`; a refused or unavailable
  `auth/me` leaves `ctx.user` as `null`.
- `otherwise` handles page calls with neither service header. Its config and open routes also apply to forwarded calls. Its user and routes
  do not replace a forwarded person or refusal.
- A forwarded call never creates, reads, or ends a session. `POST auth/session` with a usable token reaches no auth route and answers
  `404 no such api`; a refused or unavailable token answers its 401 or 503 first. `auth/me` returns `{ name, first, email, exp }` for a
  checked person, with `realm` when the person has one, or the forwarded 401/503. `auth/logout` returns `{ ok: true }`, asks IMS nothing,
  and ends no session.
- The Node host keeps post-response jobs until they settle. `server.jobsDone()` waits for them. A job that never settles keeps it waiting.
  The host logs a rejected job's message once and consumes the rejection.

## The extension

The overlay runs in the page's own JavaScript world (its changes must see the page's scripts), so **any script on the page can drive the
overlay**. What it can then do is held in the background:

- **A page never starts the overlay** (`packages/extension/gate.js`). It comes on the person's click on the toolbar icon (or its shortcut),
  on a site they turned on, or in a tab the background itself opened or sent on. Nothing a page says and nothing in its address brings it:
  a content script that asks for it (a deployment's own, for a site that installs the overlay itself) gets the gate's answer, and a no is
  said back to the page (`stardust:extension-declined`), where the site's own copy then mounts.
- **Taking a draft away, starting a run and saving need a press of the person's** (`packages/extension/press.js`; which requests these are:
  `packages/server/src/acts.mjs`). The bridge, in its isolated world, sees real presses (`isTrusted`) on Stardust's own controls and tells
  the background, which lets one act through for each: a removal within 10 seconds and only of the draft the control named (where the
  interface's controls name one: the new interface's), a run within 60, a save within 120. Otherwise it answers `409 not_pressed`,
  whether the request came from the overlay or straight from the page. In every build, with the new interface's switch or without it.
  - It proves a press, not what the person believed they pressed: the page can draw over the control. So a removed draft is kept a week
    (`removed.mjs`; not a plain comment, nor a page drawn for a redesign, which can be drawn again), a save ends in the extension's own card, and its yes is for the content it was asked with, each document once.
  - A script can use a press meant for one run for another, within the minute. Reading threads and changing them needs none.
  - A run's words are read from the one field its route takes them from (`acts.mjs`, `WORDS_IN`), by the extension and by the server
    alike; words that are not text are refused by both (the server: 400). Once a run has gone, a few more requests go without a press
    of their own: the same words again, with the same beside them (what variants are given as context and constraints), while the run
    is open and two minutes after, and so does a request of files alone; what follows a run by itself and carries no words
    (Stardust's look at what it made, a review, a repair), for ten minutes after, as long as the overlay may take for it; a
    migration's next pages. Other words, and anything else without words, wait for a press of their own. A look that comes later
    still is skipped, and the person is told so.
  - A request that leaves later than its press lasts (its board opens first, the page is looked at as drawn) is told to the background
    at the press, as a digest of its words, whole: it then goes once, within the hour. Today's interface tells every run it starts so;
    the new one, a request that waits in line.
  - Only the extension has this witness. Where a site mounts the overlay itself (its own loader, a forwarded host), a script of that page
    can do what the person can there: the site vouches for its scripts.
- **A build people get keeps none of the tests' functions on the window** (`packages/extension/ship.mjs`): every build is made without
  them but a tests' one (`build.mjs --test-hosts`).
  - **"Always on this site"** is the person's own switch, in the icon's menu (right-click the icon) and in the options page ("Always on
    these sites", with Remove), kept in `chrome.storage.local`. Neither place can be reached by a page.
  - **A tab's mark is for one site** (`chrome.storage.session`, `on:<tab>`: the site it was clicked or opened on). A page of that site
    loading in the tab gets the overlay back; a page of another site does not, and the mark goes. A frame gets the overlay only where it
    shows the tab's own site.
  - **The bridge asks before anything starts in its document** (`bridge.js`, `gate.js` `hello`). When the bridge starts in a document, and
    each time it connects, it asks the background whether that document may have the overlay. The background answers from what the browser
    says of the sender (its tab, its frame, its own address), nothing the page says: a tab's top document on a tab marked for its site, on
    a site turned on, or where the background itself starts the overlay now (the icon's click, a pane of a split, a reference opened beside
    the page: for the site of the address it started on); a frame where it shows the tab's own site. Until a yes the bridge passes nothing,
    either way, and tells the page nothing, and the background reads nothing else on that connection; on a no the bridge takes itself out
    and the connection is closed. A bridge that had its yes says so when it connects again (the service worker stopped meanwhile, or the
    page came back from the back-forward cache: the bridge then forgets its port and connects again).
  - **The overlay starts at its bridge's word, with the values the bridge gives.** The overlay's values (the server's address, the
    passcode, the board, the name) go from the background to the bridge, in the extension's world, and the overlay's file is put in once the
    bridge has its yes. The build of `overlay.js` an extension carries (`ship.mjs` `carried`: one line of the file changed by `build.mjs`)
    starts nothing by itself: it asks its bridge with a message of the window to itself, and starts with the values the answer brings.
    Only a message of the window to itself is read, so another document cannot give that answer. That build has no server but the one it
    is given, and does not start without one. An overlay told by its bridge that the bridge is gone takes itself away, and the next start
    is a whole one.
  - **A site** is an Edge Delivery repository (every branch of it, on `.aem.page`, `.aem.live` and its login proxy) or, for any other page,
    its origin (`eds-url.mjs` `siteKey`).
  - **Tabs the background opens** at the overlay's asking are marked on its side: a canvas, a variant or a page beside this one, for the
    asking page's own site; and two kinds of page that are another site's by nature, a reference opened to pick from and a redesign's
    draft. A draft is the one the server names for the asking page (`identify`, `direct/run`, asked by the background with the session:
    `packages/extension/panes.js`), never an address that only looks like one. There the overlay reaches that site only (the next point),
    never the one it came from.
- **A page asks the server about its own site only.** A request through the bridge that names a page (`url`, in its JSON body or its
  query) of another site than the frame it comes from is refused in the background, as the named operations already were. A page on
  localhost may name the page it stands for (a site's own development server), and a hosted copy stands for the host it copies.
- **What is the person's own across sites is never asked for a page.** `memory/mine` and `memory/forget` are refused to the bridge; the
  options page ("What Stardust keeps of you": Export everything of yours, Delete everything of yours) asks them from the extension itself.
  The overlay's two buttons in "What Stardust remembers" open that page. Taste (traits, no content) and the inspiration board (one board on
  every site, by design) stay reachable from a page that has the overlay.
- **Between the panes of a split view** the two overlays talk through the background, and a page's scripts can speak for its overlay. So
  the background passes a message on only as one of the few things it can be (`packages/extension/panes.js`: a run's steps, the scroll, a
  reference's id), each field read as what it is: a number in its range, a short text, the name of a file of the server's own (a plain
  path under its base: no scheme, no host, no way up). Anything else is dropped; nothing of a message becomes markup, an address elsewhere
  or a call in the receiving page. Between two sites only what the pair the background made itself needs, each way: a page and its draft
  (the page sends the build, the designs, the end, its headings and its scroll; the draft its steps), a page and a reference (the reference
  only says that a saved part was on the board already; nothing goes to it). Two sites it did not pair pass nothing, so a page's headings
  never reach a page of another site the person merely put beside it. A change to the page passes only between the frames of one tab's wall:
  from the page under the wall or a frame the wall made, to those of them that show the sender's site (`panes.js`, `wallTo`). The overlay
  that gets one reads its markup and attributes as it reads any change's, and applies its script operations only where it holds that change
  with that script from the server (a comment's change on the page, a change kept for the site: `overlay.js`, `wallPatch`); when it later
  has the change from the server itself, that one takes the place of the one that came without its script.
  What a draft's address carries of a run (`#sl-run`, `#sl-direct`) is read the same way: titles as text, colours as colours, numbers in range.

- **Nothing of a page is sent before the person has agreed** (`packages/extension/consent.js`). The first click on the icon, the first "Always on
  this site" and the first sign-in open a window of the extension (`consent.html`) that says what is sent, that a model gets it and whose it
  is, and how to stop. Until "Agree and start" no page is given the overlay, and the bridge's question gets a no, so a page's own messages
  go nowhere either.
  - The words are the package's; a deployment adds its own in `consent.json` in its add-on folder: `model` (whose model it is), `sends`
    (more lines), `more`, `privacy` (its policy's address) and `words`, a number to raise when what is said changes in meaning: everyone is
    then asked again.
  - The yes is kept in `chrome.storage.local`, where no page can write. The options show it, with the words, and "Stop sending" takes it
    back: every connection ends and every tab's overlay goes. What the server already holds is deleted with "Delete everything of yours".
  - A package made for the store (`build.mjs --no-key`) is not made without the policy's address and the model's name. A test build
    (`--test-hosts`) has its yes from the start.
  - Where a site mounts the overlay itself, asking is the site's to do.
- **What a draft does runs through Chrome's User Scripts API only** (`packages/extension/code.js`), once the person has turned on "Allow
  User Scripts" for Stardust. A change's script, a look's script and a new block's module are written by the model and checked by the server
  (`change-checks.mjs`); the extension makes code of a text in no other way, and the overlay in none.
  - **The code comes from the server, never from a page.** Every answer to a request of the overlay's passes the background, which keeps the
    code in it (`chrome.storage.session`) under a name made from its text, and installs it in the document that asked, as a function under
    that name, before the page is given the answer. A page sends names. A name nothing was kept under runs nothing, and a text a page sends
    is never run.
  - An answer to a request that itself carried code the server never gave is not learned from, since the server may hand such code back.
    The page's own scripts a request tells the model of (`map.scripts`) are told apart: the server puts them in no answer, and one that comes
    back as it was sent is not taken.
  - **It runs with the page's own rights**, in the page's own world, as it will once it is saved: no extension API is there. The page's
    scripts can call an installed function, as they can call any of the page's; what they can do they could do before.
  - A frame of the board is found by a mark the overlay leaves on its window; the background installs in the one document of that tab that
    has it. In the extension's hidden frames the pieces are registered for the looked-at site while a look runs, and wake only inside the
    extension's own hidden document.
  - The site's own modules, which a frame of the board needs, are imported by a function of the package, from the frame's own site or one its
    page already has a script from.
  - **Without the switch** a draft is drawn without its behaviour. The overlay says so once, with a button to a window of the extension's
    own (`behaviour.html`) that explains the switch and opens Chrome's page for it. No check of the drawn page counts what did not run, and a
    save leaves such a behaviour out and says why. A person can read a draft's code ("Show its code", in its menu).
  - Where a site mounts the overlay itself there is no extension: the starter, or the host, makes the code run (`packages/overlay/README.md`).

- **Identity lives in the background**, never in the page: the session (from the server's sign-in website, which hands it over only to
  this extension, and only from that website's origin: the manifest's `externally_connectable` must name it) is added to requests there.
- **A sign-in is for one server** (`signin.js`): the extension opens the server's sign-in website with its own id, a nonce and the
  server's address (`?ext=…&state=…&api=…`). The website answers with the token, the nonce and the server it signed the person in for
  (`{ type: 'sl-signin', token, state, api }`). The token is posted to that server (`POST /api/auth/session`) only when it is the one
  the extension asked for, and the session is kept with it. The session, the Adobe token kept with it, the GitHub token and the usage
  data keys go with a request only to the server the sign-in was for: with another server in the options none of them goes there, and
  the person signs in again for that one. A plugin is told the same (`beforeApi`'s `own`), and a header of its that carries a session or
  a token is added only then. A server on this computer that asks for no sign-in may use the GitHub token and the usage data keys.
- **The network**: the bridge sends the overlay's requests to the configured Stardust server's origin only, without cookies, with only
  `content-type` kept from the page. Anything else is a plain `GET` answered only if it is a stylesheet or an image (the inspiration board's
  captures). A page cannot use the extension to reach other sites or to send a session or token elsewhere.
- **Plugins** (`plugins.js`, none in the open-source build) get copies of a request before it goes (`beforeApi`), e.g. to have the person
  confirm a write in a page of the extension's own, which the web page can neither read nor click. They may return a reply (which ends the
  request), plain string headers, a string body for a non-`GET`/`HEAD` request or a URL at or below the configured server address. Once a
  plugin adds headers, later plugins may only add headers or reply. Anything else is refused and nothing is sent.
- The extension has **no default server**: until one is set in its options, it opens the options. **A server's address is `https`**,
  or `http` on this computer (`127.0.0.1`, `localhost`): the options take no other, a build's default is checked the same way
  (`build.mjs --api`), and any other address kept from before reads as no server set.

## Secrets

- **Model keys live on the server** (environment, or a Worker's secrets: `.env.example`), never in the overlay or the extension, where any
  script on the page could read them.
- **A site's usage data key is the browser's first**: given in the extension's own page, kept in the extension, read with there. The server
  hands none out. It keeps a copy only when a person shares the key with everyone on a site, reads with it itself, and only for people
  who may (`optel.mjs` `sharedKeyOk`) and for the sites it was shared for (`docs/INPUTS.md`).
- The server never sends cookies to anything and asks for none: every credential is a header, so `Access-Control-Allow-Origin: *` exposes
  nothing on its own.
- **The hosted copy** of a page (`SL_PROXY=on`, `/s/<host>/<path>`) drops that page's security headers and serves it from the server's
  origin: it is off by default and for local use only, never on a public server.
