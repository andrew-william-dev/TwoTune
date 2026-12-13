import { dirname, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';

const npmCli =
  process.platform === 'win32'
    ? process.env.npm_execpath ??
      resolve(dirname(process.execPath), 'node_modules/npm/bin/npm-cli.js')
    : undefined;

function run(args) {
  const command = npmCli ? process.execPath : 'npm';
  const commandArgs = npmCli ? [npmCli, ...args] : args;
  const result = spawnSync(command, commandArgs, { stdio: 'inherit' });
  if (result.error) {
    throw result.error;
  }
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

if (process.env.VERCEL_ENV === 'production') {
  const databaseUrl = process.env.DATABASE_URL ?? '';
  const sessionSecret = process.env.SESSION_SECRET ?? '';
  const tokenEncryptionKey = process.env.SPOTIFY_TOKEN_ENCRYPTION_KEY ?? '';

  if (!/^postgres(?:ql)?:\/\//.test(databaseUrl)) {
    throw new Error('Production Vercel builds require a PostgreSQL DATABASE_URL.');
  }
  if (
    sessionSecret.length < 16 ||
    sessionSecret === 'dev-session-secret-change-in-production-32bytes'
  ) {
    throw new Error('Set a unique production SESSION_SECRET before deploying.');
  }
  if (
    !/^[0-9a-fA-F]{64}$/.test(tokenEncryptionKey) ||
    tokenEncryptionKey === '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef'
  ) {
    throw new Error('Set a unique 64-character hexadecimal token encryption key before deploying.');
  }

  run(['run', 'db:migrate', '--workspace=@twotune/api']);
}

run(['run', 'build']);
