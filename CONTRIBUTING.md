# Contributing

Thanks for helping improve creator-ledger.

## Ground rules

- **Privacy first.** Never include real account names, balances, or personal
  data in issues, PRs, tests, or examples. Use fictional sample data
  (see `examples/sample-ledger.json`).
- **Zero network requests.** The app must keep working fully offline from a
  single file. No CDNs, fonts, analytics, or external assets.
- **No build step.** `app/index.html` is edited and shipped as-is. Keep the
  code readable — no minification, no framework.
- **Data format changes** need a note in `docs/data-format.md`, an updated
  `schema/ledger.schema.json`, matching validator changes in
  `tools/validate.mjs`, and tests. Breaking changes bump `version`.

## Development

```sh
npm test                 # validator + summary tests (Node >= 18)
npm run validate:sample  # sanity-check the sample ledger
```

Open `app/index.html` in a browser to try UI changes. Please check both
languages (EN/中文 toggle), light and dark mode, and a narrow mobile width.

## Pull requests

- Keep PRs focused; describe what changed and how you tested it.
- Add or update tests for validator/summary logic changes.
- Update `CHANGELOG.md` under "Unreleased".
