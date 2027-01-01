import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { validateLedger, summarize, LEDGER_VERSION } from '../tools/validate.mjs';

const sample = JSON.parse(readFileSync(new URL('../examples/sample-ledger.json', import.meta.url), 'utf8'));

function minimal(overrides = {}) {
  return { version: LEDGER_VERSION, assets: [], balances: [], ...overrides };
}

test('sample ledger is valid', () => {
  const r = validateLedger(sample);
  assert.equal(r.ok, true, r.errors.join('; '));
  assert.equal(r.summary.assetCount, 4);
  assert.equal(r.summary.balanceCount, 3);
});

test('empty ledger is valid', () => {
  const r = validateLedger(minimal());
  assert.equal(r.ok, true);
  assert.equal(r.summary.assetCount, 0);
  assert.deepEqual(r.summary.totalsByCurrency, {});
});

test('wrong version is rejected with a readable error', () => {
  const r = validateLedger(minimal({ version: 99 }));
  assert.equal(r.ok, false);
  assert.match(r.errors[0], /version/);
});

test('missing assets/balances arrays are rejected', () => {
  const r = validateLedger({ version: 1 });
  assert.equal(r.ok, false);
  assert.ok(r.errors.some((e) => e.startsWith('assets')));
  assert.ok(r.errors.some((e) => e.startsWith('balances')));
});

test('asset field validation: bad type, status, missing name', () => {
  const r = validateLedger(minimal({
    assets: [{ id: 'a1', name: '', type: 'spaceship', platform: 'P', status: 'flying' }],
  }));
  assert.equal(r.ok, false);
  assert.ok(r.errors.some((e) => e.includes('assets[0].name')));
  assert.ok(r.errors.some((e) => e.includes('assets[0].type')));
  assert.ok(r.errors.some((e) => e.includes('assets[0].status')));
});

test('duplicate asset and balance ids are rejected', () => {
  const asset = { id: 'dup', name: 'A', type: 'game', platform: 'P', status: 'active' };
  const balance = { id: 'dup', platform: 'P', currency: 'USD', amount: 1 };
  const r = validateLedger(minimal({ assets: [asset, { ...asset }], balances: [balance, { ...balance }] }));
  assert.equal(r.ok, false);
  assert.equal(r.errors.filter((e) => e.includes('duplicate')).length, 2);
});

test('balance validation: currency pattern and finite amount', () => {
  const r = validateLedger(minimal({
    balances: [
      { id: 'b1', platform: 'P', currency: 'usd', amount: 1 },
      { id: 'b2', platform: 'P', currency: 'USD', amount: 'lots' },
      { id: 'b3', platform: 'P', currency: 'USDT', amount: 5 },
    ],
  }));
  assert.equal(r.ok, false);
  assert.ok(r.errors.some((e) => e.includes('balances[0].currency')));
  assert.ok(r.errors.some((e) => e.includes('balances[1].amount')));
  assert.ok(!r.errors.some((e) => e.includes('balances[2]')));
});

test('non-object root is rejected', () => {
  assert.equal(validateLedger(null).ok, false);
  assert.equal(validateLedger([1, 2]).ok, false);
  assert.equal(validateLedger('nope').ok, false);
});

test('summarize groups totals per currency and rounds float noise', () => {
  const s = summarize(minimal({
    balances: [
      { id: 'b1', platform: 'P1', currency: 'USD', amount: 0.1 },
      { id: 'b2', platform: 'P2', currency: 'USD', amount: 0.2 },
      { id: 'b3', platform: 'P1', currency: 'CNY', amount: 42 },
    ],
  }));
  assert.equal(s.totalsByCurrency.USD, 0.3);
  assert.equal(s.totalsByCurrency.CNY, 42);
  assert.equal(s.platformCount, 2);
});

test('summarize counts by type and status', () => {
  const s = summarize(sample);
  assert.equal(s.byType.game, 1);
  assert.equal(s.byStatus.published, 2);
  assert.equal(s.totalsByCurrency.USD, 15.75);
});

test('CLI validates the sample file and exits 0', () => {
  const out = execFileSync('node', ['tools/validate.mjs', 'examples/sample-ledger.json'], {
    cwd: new URL('..', import.meta.url),
    encoding: 'utf8',
  });
  assert.match(out, /is valid/);
  assert.match(out, /USD 15\.75/);
});

test('CLI exits non-zero for a missing file', () => {
  assert.throws(() =>
    execFileSync('node', ['tools/validate.mjs', 'examples/does-not-exist.json'], {
      cwd: new URL('..', import.meta.url),
      encoding: 'utf8',
      stdio: 'pipe',
    }),
  );
});

test('date fields must be ISO dates, url must be a plain web address', () => {
  const asset = { id: 'a1', name: 'A', type: 'game', platform: 'P', status: 'active' };
  const bad = validateLedger(minimal({
    exportedAt: 'yesterday',
    assets: [{ ...asset, url: 'javascript:alert(1)', createdAt: '01/02/2026', updatedAt: '2026-13-40' }],
    balances: [{ id: 'b1', platform: 'P', currency: 'USD', amount: 1, updatedAt: 'soon' }],
  }));
  assert.equal(bad.ok, false);
  for (const path of ['exportedAt', 'assets[0].url', 'assets[0].createdAt', 'assets[0].updatedAt', 'balances[0].updatedAt']) {
    assert.ok(bad.errors.some((e) => e.startsWith(path)), path);
  }
  const good = validateLedger(minimal({
    exportedAt: '2026-01-01T00:00:00.000Z',
    assets: [{ ...asset, url: 'example.com/game', createdAt: '2026-01-01', updatedAt: '2026-01-02T10:30:00Z' }],
  }));
  assert.equal(good.ok, true, good.errors.join('; '));
});

test('impossible calendar dates are rejected, leap day accepted', () => {
  const asset = { id: 'a1', name: 'A', type: 'game', platform: 'P', status: 'active' };
  for (const bad of ['2026-02-31', '2026-02-29', '2026-04-31', '2026-01-01T10:00:00Z'.replace('01-01', '02-30')]) {
    const r = validateLedger(minimal({ assets: [{ ...asset, createdAt: bad }] }));
    assert.equal(r.ok, false, bad);
    assert.ok(r.errors.some((e) => e.startsWith('assets[0].createdAt')), bad);
  }
  const leap = validateLedger(minimal({ assets: [{ ...asset, createdAt: '2024-02-29' }] }));
  assert.equal(leap.ok, true, leap.errors.join('; '));
});

test('asset updatedAt before createdAt is rejected, equal/later accepted', () => {
  const asset = { id: 'a1', name: 'A', type: 'game', platform: 'P', status: 'active' };
  const bad = validateLedger(minimal({
    assets: [{ ...asset, createdAt: '2026-02-01', updatedAt: '2026-01-01' }],
  }));
  assert.equal(bad.ok, false);
  assert.ok(bad.errors.some((e) => e.startsWith('assets[0].updatedAt')), bad.errors.join('; '));
  for (const updatedAt of ['2026-02-01', '2026-02-01T00:00:00Z', '2026-03-01']) {
    const good = validateLedger(minimal({
      assets: [{ ...asset, createdAt: '2026-02-01', updatedAt }],
    }));
    assert.equal(good.ok, true, `${updatedAt}: ${good.errors.join('; ')}`);
  }
});

test('whitespace-only required strings count as empty', () => {
  const bad = validateLedger(minimal({
    assets: [{ id: ' ', name: '  ', type: 'game', platform: '\t', status: 'draft' }],
    balances: [{ id: 'b1', platform: ' ', currency: 'USD', amount: 1 }],
  }));
  assert.equal(bad.ok, false);
  for (const path of ['assets[0].id', 'assets[0].name', 'assets[0].platform', 'balances[0].platform']) {
    assert.ok(bad.errors.some((e) => e.startsWith(path)), path);
  }
  // Optional whitespace-only fields are simply absent, not errors.
  const good = validateLedger(minimal({
    assets: [{ id: 'a1', name: 'A', type: 'game', platform: 'P', status: 'active', url: ' ', notes: '  ' }],
  }));
  assert.equal(good.ok, true, good.errors.join('; '));
});

test('summarize keeps sub-cent crypto precision in totals', () => {
  const s = summarize(minimal({
    balances: [
      { id: 'b1', platform: 'P1', currency: 'USDT', amount: 0.12345678 },
      { id: 'b2', platform: 'P2', currency: 'USDT', amount: 0.00000001 },
    ],
  }));
  assert.equal(s.totalsByCurrency.USDT, 0.12345679);
});
