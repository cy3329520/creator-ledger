#!/usr/bin/env node
/**
 * creator-ledger validator (zero dependencies, Node >= 18).
 *
 * Validates a ledger JSON file against the format described in
 * docs/data-format.md / schema/ledger.schema.json and prints a summary.
 *
 * Usage:
 *   node tools/validate.mjs <ledger.json> [--json]
 *
 * Exit codes: 0 = valid, 1 = invalid data, 2 = usage / IO error.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const LEDGER_VERSION = 1;
export const ASSET_TYPES = ['game', 'video', 'article', 'novel', 'app', 'website', 'account', 'other'];
export const ASSET_STATUSES = ['draft', 'active', 'published', 'paused', 'archived'];

const CURRENCY_RE = /^[A-Z]{3,5}$/;

function isPlainObject(v) {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function checkString(errors, path, value, { required = false, maxLength = 500 } = {}) {
  if (value === undefined || value === '') {
    if (required) errors.push(`${path}: is required and must be a non-empty string`);
    return;
  }
  if (typeof value !== 'string') {
    errors.push(`${path}: must be a string, got ${typeof value}`);
  } else if (value.length > maxLength) {
    errors.push(`${path}: must be at most ${maxLength} characters`);
  }
}

function validateAsset(asset, i, errors, seenIds) {
  const p = `assets[${i}]`;
  if (!isPlainObject(asset)) {
    errors.push(`${p}: must be an object`);
    return;
  }
  checkString(errors, `${p}.id`, asset.id, { required: true, maxLength: 100 });
  if (typeof asset.id === 'string' && asset.id) {
    if (seenIds.has(asset.id)) errors.push(`${p}.id: duplicate id "${asset.id}"`);
    seenIds.add(asset.id);
  }
  checkString(errors, `${p}.name`, asset.name, { required: true, maxLength: 200 });
  if (!ASSET_TYPES.includes(asset.type)) {
    errors.push(`${p}.type: must be one of ${ASSET_TYPES.join(', ')}`);
  }
  checkString(errors, `${p}.platform`, asset.platform, { required: true, maxLength: 100 });
  if (!ASSET_STATUSES.includes(asset.status)) {
    errors.push(`${p}.status: must be one of ${ASSET_STATUSES.join(', ')}`);
  }
  checkString(errors, `${p}.url`, asset.url, { maxLength: 2000 });
  checkString(errors, `${p}.notes`, asset.notes, { maxLength: 2000 });
  checkString(errors, `${p}.createdAt`, asset.createdAt, { maxLength: 40 });
  checkString(errors, `${p}.updatedAt`, asset.updatedAt, { maxLength: 40 });
}

function validateBalance(balance, i, errors, seenIds) {
  const p = `balances[${i}]`;
  if (!isPlainObject(balance)) {
    errors.push(`${p}: must be an object`);
    return;
  }
  checkString(errors, `${p}.id`, balance.id, { required: true, maxLength: 100 });
  if (typeof balance.id === 'string' && balance.id) {
    if (seenIds.has(balance.id)) errors.push(`${p}.id: duplicate id "${balance.id}"`);
    seenIds.add(balance.id);
  }
  checkString(errors, `${p}.platform`, balance.platform, { required: true, maxLength: 100 });
  if (typeof balance.currency !== 'string' || !CURRENCY_RE.test(balance.currency)) {
    errors.push(`${p}.currency: must be an uppercase currency code (3-5 letters, e.g. USD, CNY, USDT)`);
  }
  if (typeof balance.amount !== 'number' || !Number.isFinite(balance.amount)) {
    errors.push(`${p}.amount: must be a finite number`);
  }
  checkString(errors, `${p}.note`, balance.note, { maxLength: 500 });
  checkString(errors, `${p}.updatedAt`, balance.updatedAt, { maxLength: 40 });
}

/**
 * Validate a parsed ledger object.
 * @returns {{ ok: boolean, errors: string[], summary: object|null }}
 */
export function validateLedger(data) {
  const errors = [];
  if (!isPlainObject(data)) {
    return { ok: false, errors: ['root: must be a JSON object'], summary: null };
  }
  if (data.version !== LEDGER_VERSION) {
    errors.push(
      `version: must be ${LEDGER_VERSION} (got ${JSON.stringify(data.version)}); ` +
        'see docs/data-format.md for migration notes',
    );
  }
  checkString(errors, 'exportedAt', data.exportedAt, { maxLength: 40 });

  if (!Array.isArray(data.assets)) {
    errors.push('assets: must be an array');
  } else {
    const seen = new Set();
    data.assets.forEach((a, i) => validateAsset(a, i, errors, seen));
  }
  if (!Array.isArray(data.balances)) {
    errors.push('balances: must be an array');
  } else {
    const seen = new Set();
    data.balances.forEach((b, i) => validateBalance(b, i, errors, seen));
  }

  return { ok: errors.length === 0, errors, summary: errors.length === 0 ? summarize(data) : null };
}

/** Compute counts and per-currency balance totals for a valid ledger. */
export function summarize(data) {
  const byType = {};
  const byStatus = {};
  const platforms = new Set();
  for (const a of data.assets ?? []) {
    byType[a.type] = (byType[a.type] ?? 0) + 1;
    byStatus[a.status] = (byStatus[a.status] ?? 0) + 1;
    if (a.platform) platforms.add(a.platform);
  }
  const totalsByCurrency = {};
  for (const b of data.balances ?? []) {
    if (b.platform) platforms.add(b.platform);
    // Round to cents to avoid float noise like 0.30000000000000004.
    totalsByCurrency[b.currency] = Math.round(((totalsByCurrency[b.currency] ?? 0) + b.amount) * 100) / 100;
  }
  return {
    assetCount: (data.assets ?? []).length,
    balanceCount: (data.balances ?? []).length,
    platformCount: platforms.size,
    byType,
    byStatus,
    totalsByCurrency,
  };
}

function printHuman(file, result) {
  if (!result.ok) {
    console.error(`✗ ${file} is not a valid creator-ledger file:`);
    for (const e of result.errors) console.error(`  - ${e}`);
    return;
  }
  const s = result.summary;
  console.log(`✓ ${file} is valid (format version ${LEDGER_VERSION})`);
  console.log(`  Assets:    ${s.assetCount} across ${s.platformCount} platform(s)`);
  const types = Object.entries(s.byType).map(([k, v]) => `${k}=${v}`).join(', ');
  if (types) console.log(`  By type:   ${types}`);
  const statuses = Object.entries(s.byStatus).map(([k, v]) => `${k}=${v}`).join(', ');
  if (statuses) console.log(`  By status: ${statuses}`);
  const totals = Object.entries(s.totalsByCurrency)
    .map(([cur, amt]) => `${cur} ${amt.toFixed(2)}`)
    .join(', ');
  console.log(`  Balances:  ${s.balanceCount} entr${s.balanceCount === 1 ? 'y' : 'ies'}${totals ? ` — ${totals}` : ''}`);
}

function main(argv) {
  const args = argv.slice(2);
  const json = args.includes('--json');
  const file = args.find((a) => !a.startsWith('--'));
  if (!file || args.includes('--help') || args.includes('-h')) {
    console.error('Usage: node tools/validate.mjs <ledger.json> [--json]');
    return file ? 0 : 2;
  }
  let raw;
  try {
    raw = readFileSync(file, 'utf8');
  } catch (err) {
    console.error(`Cannot read ${file}: ${err.message}`);
    return 2;
  }
  let data;
  try {
    data = JSON.parse(raw);
  } catch (err) {
    console.error(`✗ ${file} is not valid JSON: ${err.message}`);
    return 1;
  }
  const result = validateLedger(data);
  if (json) console.log(JSON.stringify(result, null, 2));
  else printHuman(file, result);
  return result.ok ? 0 : 1;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  process.exit(main(process.argv));
}
