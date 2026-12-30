import fs from 'node:fs/promises';
import path from 'node:path';
import { PROBLEMS } from '../../web/src/data/problems.ts';
import { SUPABASE, config } from './config.ts';
import { download, rest, type AuthUser } from './supabase.ts';

export interface Limits {
  timeLimitMs: number;
  memoryMb: number;
  outputMb: number;
}

export interface TestCase {
  input: string;
  output: string;
}

export interface JudgeProblem extends Limits {
  id: number;
  samples: TestCase[];
  /** Loads the hidden tests on first use. */
  tests: () => Promise<TestCase[]>;
}

export class HttpError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

const testCache = new Map<number, { tests: Promise<TestCase[]>; until: number }>();

function cached(id: number, ttlMs: number, load: () => Promise<TestCase[]>): () => Promise<TestCase[]> {
  return () => {
    const hit = testCache.get(id);
    if (hit && hit.until > Date.now()) return hit.tests;
    const tests = load();
    testCache.set(id, { tests, until: Date.now() + ttlMs });
    tests.catch(() => testCache.delete(id));
    return tests;
  };
}

/** Reads <dir>/1.in, 1.out, 2.in, ... until a pair is missing. */
async function readTestDir(dir: string): Promise<TestCase[]> {
  const tests: TestCase[] = [];
  for (let i = 1; ; i++) {
    try {
      const [input, output] = await Promise.all([
        fs.readFile(path.join(dir, `${i}.in`), 'utf8'),
        fs.readFile(path.join(dir, `${i}.out`), 'utf8'),
      ]);
      tests.push({ input, output });
    } catch {
      return tests;
    }
  }
}

interface ProblemRow {
  id: number;
  time_limit_ms: number;
  memory_mb: number;
  output_mb: number;
  samples: { input: string; output: string }[];
  published: boolean;
  created_by: string | null;
  paper: string | null;
}

/**
 * Finds a problem and checks the caller may judge it.
 * Built-in problems (ids below 1000) come from the web app's catalog with tests from JUDGE_DATA_DIR.
 * The rest are rows in Supabase: imported papers are judged on their samples, admin problems on
 * the files in the private "testcases" bucket.
 */
export async function getProblem(id: number, user: AuthUser | null): Promise<JudgeProblem> {
  if (!Number.isInteger(id) || id <= 0) throw new HttpError(400, 'problemId must be a positive integer.');
  const builtin = PROBLEMS.find((p) => p.id === id);
  if (builtin) {
    return {
      id,
      timeLimitMs: builtin.timeLimitMs,
      memoryMb: builtin.memoryMb,
      outputMb: builtin.outputMb,
      samples: builtin.samples.map((s) => ({ input: s.input, output: s.output })),
      tests: cached(id, Infinity, async () => {
        const tests = await readTestDir(path.join(config.dataDir, String(id)));
        if (!tests.length) throw new HttpError(503, `No hidden tests are installed for problem ${id}. Run judge/tests/generate.py.`);
        return tests;
      }),
    };
  }
  if (!SUPABASE) throw new HttpError(404, `Problem ${id} was not found.`);
  const rows = await rest<ProblemRow[]>(
    `problems?id=eq.${id}&select=id,time_limit_ms,memory_mb,output_mb,samples,published,created_by,paper`,
  );
  const row = rows[0];
  const allowed = row && (row.published || user?.admin || (user && row.created_by === user.id));
  if (!row || !allowed) throw new HttpError(404, `Problem ${id} was not found.`);
  const samples = (row.samples ?? []).map((s) => ({ input: String(s.input ?? ''), output: String(s.output ?? '') }));
  return {
    id,
    timeLimitMs: row.time_limit_ms,
    memoryMb: row.memory_mb,
    outputMb: row.output_mb,
    samples,
    tests: row.paper
      ? async () => samples
      : cached(id, 5 * 60_000, async () => {
          const files = await rest<{ idx: number; input_path: string; output_path: string }[]>(
            `problem_tests?problem_id=eq.${id}&select=idx,input_path,output_path&order=idx`,
          );
          if (!files.length) return samples;
          return Promise.all(
            files.map(async (f) => ({
              input: (await download('testcases', f.input_path)).toString('utf8'),
              output: (await download('testcases', f.output_path)).toString('utf8'),
            })),
          );
        }),
  };
}

/** Limits for a run when no problem is named (for example another app calling /run). */
export const DEFAULT_LIMITS: Limits = { timeLimitMs: 2000, memoryMb: 256, outputMb: 16 };
