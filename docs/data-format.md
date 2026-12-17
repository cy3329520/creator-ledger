# Data format

creator-ledger stores everything in one plain JSON document. The app keeps it
in `localStorage`; export/import moves it as a `.json` file. The machine-readable
definition is [`schema/ledger.schema.json`](../schema/ledger.schema.json), and
`tools/validate.mjs` checks files against the same rules.

## Top level

| Field        | Type   | Required | Notes                                            |
|--------------|--------|----------|--------------------------------------------------|
| `version`    | number | yes      | Format version. Currently `1`.                   |
| `exportedAt` | string | no       | ISO 8601 timestamp of the export.                |
| `assets`     | array  | yes      | Asset entries (below). May be empty.             |
| `balances`   | array  | yes      | Platform balance entries (below). May be empty.  |

Unknown extra fields are allowed everywhere (forward compatibility): readers
must ignore fields they do not understand, and the app preserves only the
fields it knows on re-export.

## Asset

| Field       | Type   | Required | Notes                                                              |
|-------------|--------|----------|--------------------------------------------------------------------|
| `id`        | string | yes      | Unique within `assets`. Any stable string.                          |
| `name`      | string | yes      | Display name, 1–200 chars.                                          |
| `type`      | string | yes      | One of `game`, `video`, `article`, `novel`, `app`, `website`, `account`, `other`. |
| `platform`  | string | yes      | Where it lives, free text (e.g. a portal or site name).             |
| `status`    | string | yes      | One of `draft`, `active`, `published`, `paused`, `archived`.        |
| `url`       | string | no       | Link to the asset; scheme optional (`example.com/x` works).         |
| `notes`     | string | no       | Free text, up to 2000 chars.                                        |
| `createdAt` | string | no       | ISO 8601 timestamp.                                                 |
| `updatedAt` | string | no       | ISO 8601 timestamp.                                                 |

## Balance

| Field       | Type   | Required | Notes                                                          |
|-------------|--------|----------|----------------------------------------------------------------|
| `id`        | string | yes      | Unique within `balances`.                                       |
| `platform`  | string | yes      | Platform the balance sits on, free text.                        |
| `currency`  | string | yes      | Uppercase code, 3–5 letters (`USD`, `CNY`, `USDT`, …).          |
| `amount`    | number | yes      | Finite number in that currency.                                 |
| `note`      | string | no       | Free text, up to 500 chars.                                     |
| `updatedAt` | string | no       | ISO 8601 timestamp of the last balance check.                   |

Totals are always grouped **per currency** and never converted — exchange
rates change, and a ledger should record what the platform actually shows.

## Versioning & migration

- `version` bumps only on **breaking** changes (removed/renamed fields, changed
  meaning). Additive changes (new optional fields, new enum values are *not*
  additive for strict validators, so they also bump) keep old files readable
  only when they cannot break a version-1 reader.
- A reader that meets a higher `version` than it supports must refuse the file
  with a readable error instead of silently dropping data. The app and the
  validator both do this.
- When a future version ships, the app will migrate older files on import and
  this document will describe the transformation. Until then, version 1 files
  are the whole spec.

## Validating a file

```sh
node tools/validate.mjs my-ledger.json          # human-readable summary
node tools/validate.mjs my-ledger.json --json   # machine-readable result
```

Exit code `0` means valid; `1` means invalid data (errors are listed);
`2` means usage/IO error.
