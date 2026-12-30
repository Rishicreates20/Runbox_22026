import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { config } from './config.ts';
import type { Limits, TestCase } from './problems.ts';
import { decode, runbox, type RunboxResult } from './runbox.ts';

export type Language = 'cpp' | 'c' | 'py';
export type Verdict = 'AC' | 'WA' | 'TLE' | 'MLE' | 'RE' | 'SV' | 'OLE' | 'CE' | 'IE';
export const LANGUAGES: Language[] = ['cpp', 'c', 'py'];

const SOURCE = { cpp: 'main.cpp', c: 'main.c', py: 'main.py' } as const;

/** Compilers run inside runbox too, with roomier limits than the programs. */
const COMPILE: Record<Language, string> = {
  // base64 because cat uses copy_file_range, which the seccomp filter blocks.
  cpp: 'g++ -O2 -std=c++17 -pipe -o prog main.cpp >&2 && base64 -w0 prog',
  c: 'gcc -O2 -std=c11 -pipe -o prog main.c -lm >&2 && base64 -w0 prog',
  py: 'python3 -m py_compile main.py',
};
const COMPILE_LIMITS = { timeMs: 10_000, wallMs: 20_000, memMb: 1024, outputMb: 64 };

const MAX_TEXT = 64 * 1024;
const clip = (s: string, n = MAX_TEXT) => (s.length > n ? `${s.slice(0, n)}\n… (cut at ${n} characters)` : s);

/** Line by line, ignoring trailing spaces and trailing blank lines (\r\n counts as \n). */
export function sameOutput(got: string, want: string): boolean {
  const norm = (s: string) => {
    const lines = s.replace(/\r\n?/g, '\n').split('\n').map((l) => l.trimEnd());
    while (lines.length && lines[lines.length - 1] === '') lines.pop();
    return lines.join('\n');
  };
  return norm(got) === norm(want);
}

export interface CompiledJob {
  dir: string;
  language: Language;
  /** Set when compilation failed. */
  compileError?: string;
  /** Set when the sandbox itself failed during compilation. */
  internalError?: string;
  cleanup: () => Promise<void>;
}

export async function compile(language: Language, source: string): Promise<CompiledJob> {
  const dir = path.join(config.jobsDir, randomUUID());
  await fs.mkdir(dir, { recursive: true });
  const cleanup = () => fs.rm(dir, { recursive: true, force: true });
  const src = path.join(dir, SOURCE[language]);
  await fs.writeFile(src, source);
  const r = await runbox({
    files: [[src, `/box/${SOURCE[language]}`]],
    argv: ['/bin/sh', '-c', COMPILE[language]],
    ...COMPILE_LIMITS,
  });
  const job: CompiledJob = { dir, language, cleanup };
  if (r.verdict === 'IE') {
    job.internalError = r.detail;
  } else if (r.verdict !== 'OK') {
    const log = decode(r.stderr_b64).trim() || decode(r.stdout_b64).trim();
    job.compileError = clip(r.verdict === 'TLE' ? `Compilation took too long (${r.detail}).\n${log}` : log || `Compilation failed (${r.detail}).`, 16_000);
  } else if (language !== 'py') {
    const binary = Buffer.from(decode(r.stdout_b64), 'base64');
    await fs.writeFile(path.join(dir, 'prog'), binary, { mode: 0o755 });
  }
  return job;
}

export interface CaseOutcome {
  verdict: Verdict;
  stdout: string;
  stderr: string;
  cpuMs: number;
  wallMs: number;
  memoryKb: number;
  raw: RunboxResult;
}

let caseCounter = 0;

/** Runs the compiled program on one input. `expected` null means there is nothing to compare with. */
export async function runCase(job: CompiledJob, input: string, expected: string | null, limits: Limits): Promise<CaseOutcome> {
  const inFile = path.join(job.dir, `in${caseCounter++}.b64`);
  await fs.writeFile(inFile, Buffer.from(input, 'utf8').toString('base64'));
  const py = job.language === 'py';
  const r = await runbox({
    files: py ? [[path.join(job.dir, 'main.py'), '/box/main.py']] : [[path.join(job.dir, 'prog'), '/box/prog']],
    argv: py ? ['/usr/bin/python3', '/box/main.py'] : ['/box/prog'],
    stdinB64File: inFile,
    timeMs: limits.timeLimitMs,
    memMb: limits.memoryMb,
    outputMb: limits.outputMb,
  });
  await fs.rm(inFile, { force: true });
  const stdout = decode(r.stdout_b64);
  let verdict: Verdict;
  if (r.verdict === 'OK') verdict = expected === null || sameOutput(stdout, expected) ? 'AC' : 'WA';
  else verdict = r.verdict;
  const { stdout_b64: _o, stderr_b64: _e, ...raw } = r;
  return {
    verdict,
    stdout,
    stderr: decode(r.stderr_b64),
    cpuMs: r.cpu_time_ms,
    wallMs: r.wall_time_ms,
    memoryKb: r.memory_kb,
    raw: raw as RunboxResult,
  };
}

export function failureDetail(verdict: Verdict, test: number, limits: Limits, raw: RunboxResult): string {
  switch (verdict) {
    case 'WA':
      return `Test ${test}: the output differs from the expected answer. The sandbox run itself was clean.`;
    case 'TLE':
      return raw.detail.includes('wall')
        ? `Test ${test}: wall-clock time went over the limit (the program may be waiting for input it never gets).`
        : `Test ${test}: CPU time went over the ${limits.timeLimitMs} ms limit.`;
    case 'MLE':
      return `Test ${test}: the program went over the ${limits.memoryMb} MB memory limit.`;
    case 'RE':
      return raw.signal ? `Test ${test}: killed by ${raw.signal}.` : `Test ${test}: the program exited with code ${raw.exit_code}.`;
    case 'SV':
      return `Test ${test}: a blocked system call was made, and seccomp stopped the process.`;
    case 'OLE':
      return `Test ${test}: output went over the ${limits.outputMb} MB limit.`;
    case 'IE':
      return `Test ${test}: the sandbox could not be set up (${raw.detail}). This was not caused by your code. Try again.`;
    default:
      return '';
  }
}

export type { TestCase };
export { clip };
