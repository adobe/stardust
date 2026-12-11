# Stardust in an app

The overlay mounted by a page of your own, without the extension (`packages/overlay/README.md` has every option).

```sh
npm start                                              # the Stardust server → http://127.0.0.1:4330 (from the repository's root)
python3 -m http.server 4331 -d examples/embed           # this page → http://localhost:4331 (any static server will do)
```

Open http://localhost:4331 and click **Design this page**. The local server answers pages on `localhost` only (docs/security.md); a
deployed server needs a passcode, `SL_OPEN=1` or a sign-in, and the page passes what it asks for (`code`, or `headers`).
