# creator-ledger

A local-first asset ledger for independent creators. If you ship games, videos,
articles, novels or apps across several platforms, your assets, accounts and
balances end up scattered across dashboards you rarely open. creator-ledger
puts them in one place — **one offline HTML file, plain JSON data, no server,
no account, no tracking.**

## Try it in 30 seconds

1. Download or clone this repo.
2. Open [`app/index.html`](app/index.html) in any modern browser. That's it —
   it works offline, straight from disk.
3. Click **Load sample data** to look around with fictional entries, then
   clear it and add your own.

Your data is stored in the browser's `localStorage`. Use **Export JSON** to
back it up or move it to another machine, and **Import JSON** to restore it.

## What it does

- **Assets**: name, type (game / video / article / novel / app / website /
  account / other), platform, status (draft → published → archived), link,
  notes. Full add / edit / delete.
- **Platform balances**: one entry per platform + currency, with totals
  grouped per currency (never auto-converted — the ledger records what each
  platform actually shows).
- **Find things fast**: full-text search plus filters by type, status and
  platform.
- **Overview stats**: asset count by type, platform count, balance totals.
- **Import / export**: a documented, versioned JSON format
  ([`docs/data-format.md`](docs/data-format.md),
  [`schema/ledger.schema.json`](schema/ledger.schema.json)). Imports are
  validated and rejected with readable errors instead of silently corrupting
  your data.
- **English / 中文** UI toggle, light/dark follows your system, usable on
  mobile.

What the interface looks like: a header with import/export actions, three
stat cards (assets, platforms, balances), then an assets table with search and
filters, then a balances table with per-currency total chips. (No screenshots
yet — open the file, it's faster than reading about it.)

## Privacy

Everything stays on your machine. The app makes **zero network requests** —
there is nothing to phone home to. The sample data is fictional; the repo
contains no real accounts or balances.

## Validate a ledger file from the CLI

Zero-dependency Node tool (Node ≥ 18):

```sh
node tools/validate.mjs examples/sample-ledger.json
# ✓ examples/sample-ledger.json is valid (format version 1)
#   Assets:    4 across 4 platform(s)
#   ...
#   Balances:  3 entries — USD 15.75, CNY 42.00

node tools/validate.mjs my-ledger.json --json   # machine-readable
```

## Development

```sh
npm test                 # node:test suite for the validator + summary math
npm run validate:sample  # validate the bundled sample ledger
```

The app itself has no build step: edit `app/index.html` and reload.

## Roadmap

- [ ] CSV export for spreadsheets
- [ ] Balance history snapshots (track growth over time)
- [ ] Tags and saved filter views
- [ ] Optional encrypted export (passphrase, WebCrypto)
- [ ] More UI languages

## Contributing

Issues and pull requests welcome — see [CONTRIBUTING.md](CONTRIBUTING.md).
Please never paste real account names or balances into issues; use fictional
sample data.

## License

[MIT](LICENSE)
