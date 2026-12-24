# Changelog

All notable changes to this project are documented here.
The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added

- Validator rejects an asset whose `updatedAt` is before its
  `createdAt` (hand-edited or clock-skewed exports).
- Validator now checks date fields (`exportedAt`, `createdAt`,
  `updatedAt`) are ISO dates/datetimes and asset `url` is a plain web
  address (bare domains still allowed; spaces and
  `javascript:`/`data:` URLs rejected).

## [0.1.0] - 2026-12-17

### Added

- Single-file offline web app (`app/index.html`): asset CRUD with
  search and type/status/platform filters, platform balances with
  per-currency totals, overview stats, JSON import/export with validation,
  fictional sample data, English/中文 UI, system light/dark theme.
- Data format v1: `schema/ledger.schema.json` + `docs/data-format.md`.
- Zero-dependency CLI validator (`tools/validate.mjs`) with human and
  `--json` output.
- Test suite (`npm test`) covering validation rules and summary math.
