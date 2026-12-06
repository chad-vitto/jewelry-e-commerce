import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  CLI_VERSION,
  compareLedgers,
  createHistoryApprovalToken,
  HISTORY_APPROVAL_ENV,
  parseCompleteLedgerOutput,
  parseMigrationListOutput,
  PUSH_CONFIRMATION_ENV,
  runWorkflow,
  validateMigrations,
} from './supabase-workflow.mjs';

function migrationList(rows) {
  return JSON.stringify({ migrations: rows, message: 'Migrations listed' });
}

function fullLedger(versions) {
  return JSON.stringify({
    boundary: 'fixture',
    rows: versions.map((version) => ({ version, total: String(versions.length) })),
    warning: 'fixture warning',
  });
}

function cliResult(stdout, stderr = '') {
  return { status: 0, stdout, stderr };
}

function validMigration(version, contentHash = `hash-${version}`) {
  return { version, file: `${version}_migration.sql`, contentHash, problems: [] };
}

function createCli({ listRows, remoteVersions, stderr = 'Connecting to remote database...' }) {
  const calls = [];
  const runCli = (args, input = '') => {
    calls.push({ args, input });
    if (args[0] === 'migration') return cliResult(migrationList(listRows), stderr);
    if (args[0] === 'db' && args[1] === 'query') return cliResult(fullLedger(remoteVersions), stderr);
    if (args[0] === 'db' && args[1] === 'push') return cliResult('Push ran');
    throw new Error(`Unexpected CLI command: ${args.join(' ')}`);
  };
  return { calls, runCli };
}

function matchingRows(versions) {
  return versions.map((version) => ({
    local: version,
    remote: version,
    time: version,
  }));
}

test('local validation reports invalid names, duplicate versions, and empty files', () => {
  const directory = mkdtempSync(path.join(os.tmpdir(), 'supabase-migration-validation-'));
  try {
    writeFileSync(path.join(directory, '20260531_003_storage_buckets.sql'), '');
    writeFileSync(path.join(directory, '20260531000000_first.sql'), 'select 1;');
    writeFileSync(path.join(directory, '20260531000000_second.sql'), 'select 2;');
    writeFileSync(path.join(directory, '20260230000000_invalid_date.sql'), 'select 3;');

    const result = validateMigrations(directory);
    assert.ok(result.problems.some((problem) => problem.includes('valid 14-digit UTC timestamp')));
    assert.ok(result.problems.some((problem) => problem.includes('duplicate migration version')));
    assert.ok(result.problems.some((problem) => problem.includes('must not be empty')));
    assert.equal(result.migrations.find((migration) => migration.file.startsWith('20260531_'))?.version, '20260531');
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('pinned CLI v2.117.0 migration-list stdout shape parses successfully', () => {
  const rows = [
    { local: '20260531', remote: '20260531', time: '20260531' },
    { local: '', remote: '20260718000000', time: '2026-07-18 00:00:00' },
    { local: '20260806000300', remote: '', time: '2026-08-06 00:03:00' },
  ];
  const parsed = parseMigrationListOutput(migrationList(rows));

  assert.equal(CLI_VERSION, '2.117.0');
  assert.deepEqual(parsed.localOnly, ['20260806000300']);
  assert.deepEqual(parsed.remoteOnly, ['20260718000000']);
  assert.deepEqual(parsed.invalidVersions.map(({ version }) => version), ['20260531', '20260531']);
  assert.equal(parsed.entries.length, 3);
});

test('pinned CLI structured success envelope is also recognized', () => {
  const parsed = parseMigrationListOutput(JSON.stringify({
    type: 'success',
    message: 'Migrations listed',
    data: { migrations: matchingRows(['20261106000100']) },
  }));
  assert.deepEqual(parsed.remoteVersions, ['20261106000100']);
});

test('stdout is parsed while stderr diagnostics remain separate and visible', () => {
  const local = [validMigration('20261106000100')];
  const cli = createCli({
    listRows: matchingRows(['20261106000100']),
    remoteVersions: ['20261106000100'],
    stderr: 'Connecting to remote database...',
  });
  const messages = [];
  const result = runWorkflow({
    command: 'status',
    runCli: cli.runCli,
    validation: { migrations: local, problems: [] },
    projectRef: 'test-project',
    write: (message) => messages.push(message),
    error: (message) => messages.push(message),
  });

  assert.equal(result, 0);
  assert.ok(messages.includes('Migration list stderr: Connecting to remote database...'));
  assert.deepEqual(cli.calls[0].args, ['migration', 'list', '--linked', '--output-format', 'json']);
  assert.deepEqual(cli.calls[1].args, ['db', 'query', '--linked', '--output', 'json']);
  assert.match(cli.calls[1].input, /SELECT version, COUNT\(\*\) OVER/);
});

test('missing and malformed migration-list payloads fail closed', () => {
  assert.throws(() => parseMigrationListOutput('not JSON'), /not valid JSON/);
  assert.throws(() => parseMigrationListOutput(JSON.stringify({ migrations: [] })), /recognized migrations payload/);
  assert.throws(() => parseMigrationListOutput(JSON.stringify({ message: 'Migrations listed', migrations: {} })), /recognized migrations payload/);
});

test('incomplete full ledger count is explicitly rejected', () => {
  const parsed = parseCompleteLedgerOutput(JSON.stringify({
    rows: [{ version: '20261106000100', total: '2' }],
  }));
  assert.ok(parsed.problems.some((problem) => problem.includes('returned 1 of 2')));
});

test('local validation failure does not hide a complete remote ledger report', () => {
  const versions = ['20261106000100'];
  const cli = createCli({ listRows: matchingRows(versions), remoteVersions: versions });
  const output = [];
  const result = runWorkflow({
    command: 'status',
    runCli: cli.runCli,
    validation: { migrations: [validMigration(versions[0])], problems: ['invalid historical migration'] },
    projectRef: 'test-project',
    write: (message) => output.push(message),
    error: (message) => output.push(message),
  });

  assert.equal(result, 1);
  assert.ok(output.includes('Local migration validation: FAIL'));
  assert.ok(output.some((message) => message.startsWith('Remote migration ledger: READ')));
  assert.ok(output.some((message) => message.includes('20261106000100 | 20261106000100_migration.sql | present | Matched')));
  assert.equal(cli.calls.length, 2);
});

test('local-only migrations are reported pending and can be approved in a snapshot', () => {
  const local = [validMigration('20261106000100')];
  const cli = createCli({ listRows: [{ local: '20261106000100', remote: '', time: '2026-11-06' }], remoteVersions: [] });
  const ledger = compareLedgers(
    local,
    parseMigrationListOutput(migrationList([{ local: '20261106000100', remote: '', time: '2026-11-06' }])),
    parseCompleteLedgerOutput(fullLedger([])),
  );
  const token = createHistoryApprovalToken(local, ledger, 'test-project');
  const options = {
    command: 'push',
    env: { [HISTORY_APPROVAL_ENV]: token, [PUSH_CONFIRMATION_ENV]: '1' },
    runCli: cli.runCli,
    validation: { migrations: local, problems: [] },
    projectRef: 'test-project',
    write: () => {},
    error: () => {},
  };

  assert.equal(runWorkflow(options), 0);
  assert.equal(cli.calls.filter(({ args }) => args[1] === 'push').length, 1);
});

test('remote-only migrations are reported and block push', () => {
  const local = [validMigration('20261106000100')];
  const cli = createCli({
    listRows: [
      { local: '20261106000100', remote: '20261106000100', time: '2026-11-06' },
      { local: '', remote: '20260718000000', time: '2026-07-18' },
    ],
    remoteVersions: ['20260718000000', '20261106000100'],
  });
  const messages = [];
  const result = runWorkflow({
    command: 'push',
    env: { [HISTORY_APPROVAL_ENV]: 'anything', [PUSH_CONFIRMATION_ENV]: '1' },
    runCli: cli.runCli,
    validation: { migrations: local, problems: [] },
    projectRef: 'test-project',
    write: (message) => messages.push(message),
    error: (message) => messages.push(message),
  });

  assert.equal(result, 1);
  assert.ok(messages.some((message) => message.includes('Remote-only migrations: 20260718000000')));
  assert.equal(cli.calls.some(({ args }) => args[1] === 'push'), false);
});

test('CLI list omissions are detected against the full remote ledger query', () => {
  const local = [validMigration('20261106000100')];
  const cli = createCli({
    listRows: matchingRows(['20261106000100']),
    remoteVersions: ['malformed-version', '20261106000100'],
  });
  const messages = [];
  const result = runWorkflow({
    command: 'status',
    runCli: cli.runCli,
    validation: { migrations: local, problems: [] },
    projectRef: 'test-project',
    write: (message) => messages.push(message),
    error: (message) => messages.push(message),
  });

  assert.equal(result, 1);
  assert.ok(messages.some((message) => message.includes('malformed-version')));
  assert.ok(messages.some((message) => message.includes('returned different remote versions')));
});

test('invalid migration versions remain visible instead of being discarded', () => {
  const parsed = parseCompleteLedgerOutput(fullLedger(['not-a-version', '20260531']));
  assert.deepEqual(parsed.invalidVersions, ['20260531', 'not-a-version']);
  assert.deepEqual(parsed.remoteVersions, ['20260531', 'not-a-version']);
});

test('approval token is invalidated by SQL, remote ledger, or project changes', () => {
  const first = [validMigration('20261106000100', 'sql-hash-a')];
  const changedFile = [validMigration('20261106000100', 'sql-hash-b')];
  const firstLedger = { remoteVersions: [], localOnly: ['20261106000100'] };
  const changedLedger = { remoteVersions: ['20261106000200'], localOnly: ['20261106000100'] };
  const token = createHistoryApprovalToken(first, firstLedger, 'test-project');

  assert.notEqual(token, createHistoryApprovalToken(changedFile, firstLedger, 'test-project'));
  assert.notEqual(token, createHistoryApprovalToken(first, changedLedger, 'test-project'));
  assert.notEqual(token, createHistoryApprovalToken(first, firstLedger, 'other-project'));
});

test('missing or stale approval and missing explicit confirmation block push', () => {
  const local = [validMigration('20261106000100')];
  const cli = createCli({ listRows: matchingRows(['20261106000100']), remoteVersions: ['20261106000100'] });
  const ledger = compareLedgers(
    local,
    parseMigrationListOutput(migrationList(matchingRows(['20261106000100']))),
    parseCompleteLedgerOutput(fullLedger(['20261106000100'])),
  );
  const token = createHistoryApprovalToken(local, ledger, 'test-project');
  const options = {
    command: 'push',
    runCli: cli.runCli,
    validation: { migrations: local, problems: [] },
    projectRef: 'test-project',
    write: () => {},
    error: () => {},
  };

  assert.equal(runWorkflow({ ...options, env: { [PUSH_CONFIRMATION_ENV]: '1' } }), 1);
  assert.equal(runWorkflow({ ...options, env: { [HISTORY_APPROVAL_ENV]: 'stale', [PUSH_CONFIRMATION_ENV]: '1' } }), 1);
  assert.equal(runWorkflow({ ...options, env: { [HISTORY_APPROVAL_ENV]: token } }), 1);
  assert.equal(cli.calls.some(({ args }) => args[1] === 'push'), false);
});

test('remote query failure and malformed rows block push after preserving diagnostics', () => {
  const local = [validMigration('20261106000100')];
  const calls = [];
  const messages = [];
  const runCli = (args) => {
    calls.push(args);
    if (args[0] === 'migration') return cliResult(migrationList(matchingRows(['20261106000100'])));
    return { status: 1, stdout: '', stderr: 'database connection failed' };
  };
  const result = runWorkflow({
    command: 'push',
    env: { [HISTORY_APPROVAL_ENV]: 'token', [PUSH_CONFIRMATION_ENV]: '1' },
    runCli,
    validation: { migrations: local, problems: [] },
    projectRef: 'test-project',
    write: (message) => messages.push(message),
    error: (message) => messages.push(message),
  });

  assert.equal(result, 1);
  assert.ok(messages.some((message) => message.includes('Complete-ledger query: FAILED')));
  assert.ok(messages.some((message) => message.includes('Push blocked')));
  assert.equal(calls.some(([command, subcommand]) => command === 'db' && subcommand === 'push'), false);
});
