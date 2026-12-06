import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const migrationsDir = path.join(root, 'supabase', 'migrations');
const COMPLETE_LEDGER_QUERY = 'SELECT version, COUNT(*) OVER ()::text AS total FROM supabase_migrations.schema_migrations ORDER BY version;';
export const CLI_VERSION = '2.117.0';
export const PUSH_CONFIRMATION_ENV = 'SUPABASE_CONFIRM_PUSH';
export const HISTORY_APPROVAL_ENV = 'SUPABASE_MIGRATION_HISTORY_APPROVED';

function isValidMigrationVersion(version) {
  const match = /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})$/.exec(version);
  if (!match) return false;
  const [, year, month, day, hour, minute, second] = match;
  const date = new Date(`${year}-${month}-${day}T${hour}:${minute}:${second}Z`);
  return Number.isFinite(date.getTime()) &&
    date.toISOString() === `${year}-${month}-${day}T${hour}:${minute}:${second}.000Z`;
}

function migrationVersionFromFile(file) {
  return /^([^_]+)_/.exec(file)?.[1] ?? '';
}

export function validateMigrations(directory = migrationsDir) {
  if (!existsSync(directory)) {
    return { migrations: [], problems: ['supabase/migrations is missing.'] };
  }

  const versions = new Map();
  const problems = [];
  const migrations = [];

  for (const file of readdirSync(directory).filter((entry) => entry.endsWith('.sql')).sort()) {
    const version = migrationVersionFromFile(file);
    const fullPath = path.join(directory, file);
    const content = readFileSync(fullPath);
    const contentHash = createHash('sha256').update(content).digest('hex');
    const canonicalName = /^(\d{14})_[a-z0-9][a-z0-9_-]*\.sql$/i.exec(file);
    const fileProblems = [];

    if (!canonicalName || !isValidMigrationVersion(canonicalName[1])) {
      fileProblems.push(`${file}: names must start with a valid 14-digit UTC timestamp.`);
    }

    if (version && versions.has(version)) {
      fileProblems.push(`${file}: duplicate migration version ${version}.`);
    }
    if (version) versions.set(version, file);

    if (statSync(fullPath).size === 0) {
      fileProblems.push(`${file}: migration files must not be empty.`);
    }

    problems.push(...fileProblems);
    migrations.push({ version, file, contentHash, problems: fileProblems });
  }

  return { migrations, problems };
}

function unwrapMigrationList(output) {
  let payload;
  try {
    payload = JSON.parse(output);
  } catch {
    throw new Error('Supabase CLI migration list stdout was not valid JSON.');
  }

  if (payload?.message === 'Migrations listed' && Array.isArray(payload?.migrations)) {
    return payload.migrations;
  }
  if (
    payload?.type === 'success' &&
    payload?.message === 'Migrations listed' &&
    Array.isArray(payload?.data?.migrations)
  ) {
    return payload.data.migrations;
  }
  throw new Error('Supabase CLI migration list stdout did not contain the recognized migrations payload.');
}

export function parseMigrationListOutput(output) {
  const rows = unwrapMigrationList(output);
  const localVersions = new Set();
  const remoteVersions = new Set();
  const localOnly = [];
  const remoteOnly = [];
  const invalidVersions = [];
  const problems = [];
  const entries = [];

  for (const [index, row] of rows.entries()) {
    if (
      typeof row?.local !== 'string' ||
      typeof row?.remote !== 'string' ||
      typeof row?.time !== 'string' ||
      !row.time
    ) {
      problems.push(`Migration list row ${index + 1} has an invalid shape.`);
      continue;
    }
    if (!row.local && !row.remote) {
      problems.push(`Migration list row ${index + 1} has neither a local nor remote version.`);
      continue;
    }

    if (row.local) {
      if (localVersions.has(row.local)) problems.push(`Duplicate local version in CLI output: ${row.local}.`);
      localVersions.add(row.local);
      if (!isValidMigrationVersion(row.local)) invalidVersions.push({ side: 'local', version: row.local });
    }
    if (row.remote) {
      if (remoteVersions.has(row.remote)) problems.push(`Duplicate remote version in CLI output: ${row.remote}.`);
      remoteVersions.add(row.remote);
      if (!isValidMigrationVersion(row.remote)) invalidVersions.push({ side: 'remote', version: row.remote });
    }

    if (row.local && row.remote && row.local !== row.remote) {
      problems.push(`CLI paired different local and remote versions: ${row.local} / ${row.remote}.`);
    }
    if (row.local && !row.remote) localOnly.push(row.local);
    if (row.remote && !row.local) remoteOnly.push(row.remote);
    entries.push({ local: row.local || null, remote: row.remote || null, time: row.time });
  }

  return {
    localVersions: [...localVersions].sort(),
    remoteVersions: [...remoteVersions].sort(),
    localOnly: localOnly.sort(),
    remoteOnly: remoteOnly.sort(),
    invalidVersions,
    entries,
    problems,
  };
}

export function parseCompleteLedgerOutput(output) {
  let payload;
  try {
    payload = JSON.parse(output);
  } catch {
    throw new Error('Supabase db query stdout was not valid JSON.');
  }

  const rows = Array.isArray(payload) ? payload : payload?.rows;
  if (!Array.isArray(rows)) {
    throw new Error('Supabase db query stdout did not contain a recognized rows array.');
  }

  const remoteVersions = [];
  const invalidVersions = [];
  const problems = [];
  let expectedTotal;

  for (const [index, row] of rows.entries()) {
    if (typeof row?.version !== 'string' || row.version.length === 0) {
      problems.push(`Complete-ledger query row ${index + 1} has no string version.`);
      continue;
    }
    if (!/^\d+$/.test(row.version)) {
      invalidVersions.push(row.version);
    } else if (!isValidMigrationVersion(row.version)) {
      invalidVersions.push(row.version);
    }

    const total = Number(row.total);
    if (!Number.isSafeInteger(total) || total < 0) {
      problems.push(`Complete-ledger query row ${index + 1} has an invalid total count.`);
    } else if (expectedTotal === undefined) {
      expectedTotal = total;
    } else if (expectedTotal !== total) {
      problems.push('Complete-ledger query rows report inconsistent total counts.');
    }
    remoteVersions.push(row.version);
  }

  if (expectedTotal === undefined && rows.length > 0) {
    problems.push('Complete-ledger query did not report a total count.');
  } else if (expectedTotal !== undefined && expectedTotal !== rows.length) {
    problems.push(`Complete-ledger query returned ${rows.length} of ${expectedTotal} remote versions.`);
  }

  const uniqueVersions = new Set(remoteVersions);
  if (uniqueVersions.size !== remoteVersions.length) {
    problems.push('Complete-ledger query returned duplicate migration versions.');
  }

  return {
    remoteVersions: [...uniqueVersions].sort(),
    invalidVersions: [...new Set(invalidVersions)].sort(),
    problems,
  };
}

export function compareLedgers(localMigrations, migrationList, completeLedger) {
  const problems = [...migrationList.problems, ...completeLedger.problems];
  const fileVersions = localMigrations.map(({ version }) => version).filter(Boolean).sort();
  const cliLocalVersions = [...migrationList.localVersions].sort();
  if (JSON.stringify(fileVersions) !== JSON.stringify(cliLocalVersions)) {
    problems.push('CLI local versions do not match the repository migration files.');
  }

  const cliRemoteVersions = [...migrationList.remoteVersions].sort();
  const queryRemoteVersions = [...completeLedger.remoteVersions].sort();
  if (JSON.stringify(cliRemoteVersions) !== JSON.stringify(queryRemoteVersions)) {
    problems.push('Migration list and complete-ledger query returned different remote versions; ledger completeness is unverified.');
  }

  const localVersions = new Set(fileVersions);
  const remoteVersions = new Set(queryRemoteVersions);
  const localOnly = [...localVersions].filter((version) => !remoteVersions.has(version)).sort();
  const remoteOnly = [...remoteVersions].filter((version) => !localVersions.has(version)).sort();
  const allVersions = [...new Set([...localVersions, ...remoteVersions])].sort();
  const entries = allVersions.map((version) => {
    const localFiles = localMigrations.filter((migration) => migration.version === version).map(({ file }) => file);
    const localValid = localMigrations
      .filter((migration) => migration.version === version)
      .every((migration) => migration.problems.length === 0);
    const validVersion = isValidMigrationVersion(version);
    let finding = 'Matched';
    if (localFiles.length > 1) finding = 'Ambiguous: duplicate local files';
    else if (!validVersion) finding = 'Invalid or unparseable version';
    else if (!localFiles.length) finding = 'Remote-only';
    else if (!remoteVersions.has(version)) finding = 'Local-only (pending remotely)';
    else if (!localValid) finding = 'Matched ledger version; invalid local file';
    return { version, localFiles, remotePresent: remoteVersions.has(version), finding, validVersion };
  });

  return {
    localVersions: [...localVersions].sort(),
    remoteVersions: [...remoteVersions].sort(),
    localOnly,
    remoteOnly,
    invalidVersions: [...new Set([
      ...migrationList.invalidVersions.map(({ version }) => version),
      ...completeLedger.invalidVersions,
    ])].sort(),
    entries,
    problems,
  };
}

export function createHistoryApprovalToken(localMigrations, ledger, projectRef) {
  if (!projectRef) throw new Error('Cannot create an approval token without the linked Supabase project ref.');
  const snapshot = {
    projectRef,
    localMigrations: localMigrations
      .map(({ version, file, contentHash }) => ({ version, file, contentHash }))
      .sort((a, b) => `${a.version}:${a.file}`.localeCompare(`${b.version}:${b.file}`)),
    remoteVersions: [...ledger.remoteVersions].sort(),
    pendingVersions: [...ledger.localOnly].sort(),
  };
  return createHash('sha256').update(JSON.stringify(snapshot)).digest('hex');
}

function getLinkedProjectRef() {
  const environmentRef = process.env.SUPABASE_PROJECT_ID?.trim();
  if (environmentRef) return environmentRef;
  const refPath = path.join(root, 'supabase', '.temp', 'project-ref');
  return existsSync(refPath) ? readFileSync(refPath, 'utf8').trim() : '';
}

function redactDiagnostic(message) {
  let result = String(message ?? '');
  for (const secret of [
    process.env.SUPABASE_ACCESS_TOKEN,
    process.env.DB_PASSWORD,
    process.env.SUPABASE_DB_PASSWORD,
  ]) {
    if (secret) result = result.split(secret).join('[REDACTED]');
  }
  return result
    .replace(/(postgres(?:ql)?:\/\/)[^/\s@]+:[^/\s@]+@/gi, '$1[REDACTED]@')
    .replace(/((?:access[_-]?token|password|secret|api[_-]?key)\s*[=:]\s*)[^\s,;]+/gi, '$1[REDACTED]')
    .slice(0, 2000);
}

function runSupabaseCli(args, input = '') {
  const result = spawnSync(
    'npx',
    ['--yes', `supabase@${CLI_VERSION}`, ...args],
    {
      cwd: root,
      encoding: 'utf8',
      input,
      shell: process.platform === 'win32',
      windowsHide: true,
    },
  );
  if (result.error) throw result.error;
  return { status: result.status, stdout: result.stdout ?? '', stderr: result.stderr ?? '' };
}

function invokeCli(runCli, args, label, input, write) {
  try {
    const result = runCli(args, input);
    if (typeof result === 'string') return result;
    if (!result || typeof result.stdout !== 'string' || typeof result.stderr !== 'string') {
      throw new Error('CLI runner returned an invalid result.');
    }
    if (result.stderr.trim()) write(`${label} stderr: ${redactDiagnostic(result.stderr.trim())}`);
    if (result.status !== 0) {
      throw new Error(`CLI exited with status ${result.status}${result.stderr.trim() ? `: ${redactDiagnostic(result.stderr.trim())}` : ''}`);
    }
    return result.stdout;
  } catch (cause) {
    const stderr = cause?.stderr ? redactDiagnostic(cause.stderr) : '';
    throw new Error(`${label} command failed${stderr ? `: ${stderr}` : cause instanceof Error ? `: ${redactDiagnostic(cause.message)}` : '.'}`);
  }
}

function printLocalValidation(validation, write) {
  write(`Local migration validation: ${validation.problems.length ? 'FAIL' : 'PASS'}`);
  for (const problem of validation.problems) write(`  - ${problem}`);
}

function printRemoteLedger(ledger, write) {
  write(`Remote migration ledger: ${ledger.problems.length ? 'INCOMPLETE / REVIEW REQUIRED' : 'READ'}`);
  write(`  Matched migrations: ${ledger.entries.filter(({ finding }) => finding === 'Matched').length}`);
  write(`  Local-only migrations: ${ledger.localOnly.length ? ledger.localOnly.join(', ') : 'none'}`);
  write(`  Remote-only migrations: ${ledger.remoteOnly.length ? ledger.remoteOnly.join(', ') : 'none'}`);
  write(`  Invalid/unparseable versions: ${ledger.invalidVersions.length ? ledger.invalidVersions.join(', ') : 'none'}`);
  for (const problem of ledger.problems) write(`  Ledger issue: ${problem}`);
  write('  Version | Local file(s) | Remote ledger | Finding');
  for (const entry of ledger.entries) {
    write(`  ${entry.version || '(missing)'} | ${entry.localFiles.length ? entry.localFiles.join(', ') : '—'} | ${entry.remotePresent ? 'present' : 'missing'} | ${entry.finding}`);
  }
}

export function runWorkflow({
  command,
  env = process.env,
  runCli = runSupabaseCli,
  validation = validateMigrations(),
  projectRef = getLinkedProjectRef(),
  write = console.log,
  error = console.error,
} = {}) {
  if (!['status', 'push', 'repair-guide'].includes(command)) {
    error('Use status, push, or repair-guide.');
    return 1;
  }
  if (command === 'repair-guide') {
    write(readFileSync(path.join(root, 'docs', 'SUPABASE_MIGRATIONS.md'), 'utf8'));
    return 0;
  }

  printLocalValidation(validation, write);

  let migrationList;
  let completeLedger;
  let listFailure;
  let queryFailure;

  try {
    const output = invokeCli(
      runCli,
      ['migration', 'list', '--linked', '--output-format', 'json'],
      'Migration list',
      '',
      write,
    );
    migrationList = parseMigrationListOutput(output);
  } catch (cause) {
    listFailure = cause;
    error(`Migration list: FAILED (${redactDiagnostic(cause instanceof Error ? cause.message : cause)})`);
  }

  try {
    const output = invokeCli(
      runCli,
      ['db', 'query', '--linked', '--output', 'json'],
      'Complete-ledger query',
      COMPLETE_LEDGER_QUERY,
      write,
    );
    completeLedger = parseCompleteLedgerOutput(output);
  } catch (cause) {
    queryFailure = cause;
    error(`Complete-ledger query: FAILED (${redactDiagnostic(cause instanceof Error ? cause.message : cause)})`);
  }

  if (migrationList && completeLedger) {
    const ledger = compareLedgers(validation.migrations, migrationList, completeLedger);
    printRemoteLedger(ledger, write);
    if (listFailure || queryFailure || validation.problems.length || ledger.problems.length || ledger.remoteOnly.length || ledger.invalidVersions.length) {
      if (command === 'push') error('Push blocked: local validation or remote migration history has unresolved discrepancies.');
      return 1;
    }

    write(`Linked project: ${projectRef || 'unknown'}`);
    let approvalToken;
    try {
      approvalToken = createHistoryApprovalToken(validation.migrations, ledger, projectRef);
    } catch (cause) {
      error(`Push approval unavailable: ${cause instanceof Error ? cause.message : String(cause)}`);
      return 1;
    }
    write(`Reviewed history approval token: ${approvalToken}`);
    if (command === 'status') return 0;
    if (env[HISTORY_APPROVAL_ENV] !== approvalToken) {
      error(`Push blocked: review the status report, then set ${HISTORY_APPROVAL_ENV} to the exact approval token above.`);
      return 1;
    }
    if (env[PUSH_CONFIRMATION_ENV] !== '1') {
      error(`Push blocked: set ${PUSH_CONFIRMATION_ENV}=1 after reviewing the status report.`);
      return 1;
    }
    try {
      const result = runCli(['db', 'push', '--linked']);
      if (result?.status !== 0) {
        throw new Error(`Supabase CLI db push exited with status ${result?.status ?? 'unknown'}.`);
      }
      if (result.stderr?.trim()) write(`Push stderr: ${redactDiagnostic(result.stderr.trim())}`);
      if (result.stdout?.trim()) write(result.stdout.trim());
      return 0;
    } catch (cause) {
      error(`Supabase migration push failed: ${redactDiagnostic(cause instanceof Error ? cause.message : cause)}`);
      return 1;
    }
  }

  if (migrationList) {
    write('CLI migration-list comparison:');
    write(`  Local versions reported: ${migrationList.localVersions.join(', ') || 'none'}`);
    write(`  Remote versions reported: ${migrationList.remoteVersions.join(', ') || 'none'}`);
    write(`  Local-only: ${migrationList.localOnly.join(', ') || 'none'}`);
    write(`  Remote-only: ${migrationList.remoteOnly.join(', ') || 'none'}`);
    write(`  Invalid versions: ${migrationList.invalidVersions.map(({ version }) => version).join(', ') || 'none'}`);
  }
  if (completeLedger) {
    write('Complete-ledger query result:');
    write(`  Remote versions returned: ${completeLedger.remoteVersions.join(', ') || 'none'}`);
    write(`  Invalid/unparseable: ${completeLedger.invalidVersions.join(', ') || 'none'}`);
    for (const problem of completeLedger.problems) write(`  Ledger issue: ${problem}`);
  }
  if (command === 'push') error('Push blocked: remote migration history could not be verified completely.');
  return 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = runWorkflow({ command: process.argv[2] ?? 'status' });
}
