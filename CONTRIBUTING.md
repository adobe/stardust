# Contributing to Stardust

Thanks for your interest. Stardust welcomes issues and pull requests from everyone who finds it useful or lacking.

## Code of Conduct

This project adheres to the Adobe [code of conduct](CODE_OF_CONDUCT.md). By participating, you are expected to uphold this code. Please
report unacceptable behavior to Grp-opensourceoffice@adobe.com.

## Contributor License Agreement

All third-party contributions to this project must be accompanied by a signed contributor license agreement. This gives Adobe permission
to redistribute your contributions as part of the project. [Sign our CLA](https://opensource.adobe.com/cla.html). You only need to sign it
once: if you have signed an Adobe CLA before, you are good to go.

## Before you contribute

- Look for an existing issue, or open one, so the change can be discussed first.
- Check the open pull requests for one that overlaps or conflicts with yours.
- Security problems never go in a public issue: see [SECURITY.md](SECURITY.md).

## Making a change

1. Fork the repository and make your change on a branch.
2. Run the tests: `npm install`, then `npm test` (the server's unit tests, no network, no model key needed). For a change to the overlay
   or the extension, also try it on the demo page (`npm start`, then http://127.0.0.1:4330/demo?overlay) and run the smoke test
   (`cd test/smoke && npm install && npm run smoke`: headless, with a fixed fake model, no key). Forwarded-mode changes also run
   `npm run smoke:forwarded`, and a change to the interface being built behind its switch (`docs/NEXT.md`) also runs
   `npm run smoke:next`. The tests need Node 22 or later.
3. Open a pull request that names the issue and says what the change does, how, and what it could break (the
   [template](.github/pull_request_template.md) asks for it).

Keep a change small and focused. New behaviour comes with a test. The overlay, the extension and the server talk only through the API
(`packages/server`): keep it that way, so the overlay can be mounted in any app and the server can run on any host.

Never commit credentials, model keys or tokens (`.env` is ignored; `.env.example` lists the settings), nor pages, data or brands that are
not yours to share: tests and examples use the fictional demo page.

## How contributions get reviewed

A maintainer looks at a pull request within a week and gives feedback in writing, on GitHub.
