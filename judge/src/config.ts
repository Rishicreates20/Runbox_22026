import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const env = (name: string, fallback = ''): string => (process.env[name] ?? fallback).trim();
const int = (name: string, fallback: number): number => {
  const v = Number.parseInt(env(name), 10);
  return Number.isFinite(v) && v > 0 ? v : fallback;
};

export const config = {
  port: int('PORT', 8080),
  /** The runbox binary and the rootfs made by scripts/make-judge-rootfs.sh. */
  runbox: env('RUNBOX_BIN', path.resolve(here, '../../runbox')),
  rootfs: env('RUNBOX_ROOTFS', '/var/lib/runbox/judge-rootfs'),
  cgroupParent: env('RUNBOX_CGROUP_PARENT'),
  /** Hidden tests for the built-in problems, made by judge/tests/generate.py. */
  dataDir: env('JUDGE_DATA_DIR', path.resolve(here, '../data')),
  jobsDir: env('JUDGE_JOBS_DIR', path.join(os.tmpdir(), 'codeplus-jobs')),
  /** Sandboxed runs at once. Each one takes a CPU, so keep this at or below the core count. */
  workers: int('JUDGE_WORKERS', Math.max(1, Math.min(4, os.cpus().length - 1))),
  maxQueue: int('JUDGE_MAX_QUEUE', 100),
  /** Comma-separated origins allowed to call the API, or * for any. */
  allowedOrigins: env('ALLOWED_ORIGINS', '*')
    .split(',')
    .map((s) => s.trim().replace(/\/+$/, ''))
    .filter(Boolean),
  supabaseUrl: env('SUPABASE_URL').replace(/\/+$/, ''),
  /** The service role key: reads hidden tests and saves verdicts. Never ship it to a browser. */
  supabaseServiceKey: env('SUPABASE_SERVICE_ROLE_KEY'),
  /** Optional shared secret for other apps (sent as X-Judge-Key) that have no Supabase user. */
  apiKey: env('JUDGE_API_KEY'),
};

export const SUPABASE = config.supabaseUrl !== '' && config.supabaseServiceKey !== '';
