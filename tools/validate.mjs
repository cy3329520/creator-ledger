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
  // Whitespace-only counts as empty: a hand-edited export with id " "
  // and name "  " previously validated as a real asset.
  if (value === undefined || (typeof value === 'string' && value.trim() === '')) {
    if (required) errors.push(`${path}: is required and must be a non-empty string`);
    return;
  }
  if (typeof value !== 'string') {
    errors.push(`${path}: must be a string, got ${typeof value}`);
  } else if (value.length > maxLength) {
    errors.push(`${path}: must be at most ${maxLength} characters`);
  }
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}([T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?)?$/;

function checkDate(errors, path, value) {
  if (value === undefined || (typeof value === 'string' && value.trim() === '')) return;
  if (typeof value !== 'string' || !DATE_RE.test(value) || Number.isNaN(Date.parse(value))) {
    errors.push(`${path}: must be an ISO date or datetime (e.g. 2026-01-01 or 2026-01-01T00:00:00.000Z)`);
    return;
  }
  // Date.parse rolls impossible dates over (2026-02-31 -> 2026-03-03)
  // instead of rejecting them, so verify the calendar date explicitly.
  const [y, m, d] = value.slice(0, 10).split('-').map(Number);
  const daysInMonth = [31, (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0 ? 29 : 28,
    31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1];
  if (m < 1 || m > 12 || d < 1 || d > daysInMonth) {
    errors.push(`${path}: "${value.slice(0, 10)}" is not a real calendar date`);
  }
}

function checkUrl(errors, path, value) {
  if (value === undefined || (typeof value === 'string' && value.trim() === '')) return;
  if (typeof value !== 'string') return; // type error already reported
  if (/\s/.test(value) || /^(javascript|data|vbscript):/i.test(value)) {
    errors.push(`${path}: must be a plain web address (no spaces, no javascript:/data: URLs)`);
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
  checkUrl(errors, `${p}.url`, asset.url);
  checkString(errors, `${p}.notes`, asset.notes, { maxLength: 2000 });
  checkString(errors, `${p}.createdAt`, asset.createdAt, { maxLength: 40 });
  checkDate(errors, `${p}.createdAt`, asset.createdAt);
  checkString(errors, `${p}.updatedAt`, asset.updatedAt, { maxLength: 40 });
  checkDate(errors, `${p}.updatedAt`, asset.updatedAt);
  // An asset cannot be updated before it was created; that ordering
  // almost always means a hand-edited or clock-skewed export.
  const created = Date.parse(asset.createdAt ?? '');
  const updated = Date.parse(asset.updatedAt ?? '');
  if (!Number.isNaN(created) && !Number.isNaN(updated) && updated < created) {
    errors.push(`${p}.updatedAt: "${asset.updatedAt}" is before createdAt "${asset.createdAt}"`);
  }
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
  checkDate(errors, `${p}.updatedAt`, balance.updatedAt);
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
  checkDate(errors, 'exportedAt', data.exportedAt);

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
    // Round to 8 decimals to kill float noise (0.30000000000000004)
    // without truncating crypto balances (USDT/BTC) to whole cents.
    totalsByCurrency[b.currency] =
      Math.round(((totalsByCurrency[b.currency] ?? 0) + b.amount) * 1e8) / 1e8;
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
