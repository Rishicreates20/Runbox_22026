import { randomUUID, timingSafeEqual } from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import { SUPABASE, config } from './config.ts';
import { LANGUAGES, clip, compile, failureDetail, runCase, type Language, type Verdict } from './grader.ts';
import { DEFAULT_LIMITS, HttpError, getProblem, type Limits } from './problems.ts';
import { pool, type RunboxResult } from './runbox.ts';
import { insert, userFromToken, type AuthUser } from './supabase.ts';

/*
 * Code+ judge API. The web app's RemoteJudge (web/src/lib/judge.ts) calls it:
 *   POST /run               sample or custom cases -> RunReport
 *   POST /submissions       queue a submission on the hidden tests -> { id }
 *   GET  /submissions/:id   progress, then the final JudgeReport
 *   GET  /health
 * Every program is compiled and run inside runbox.
 */

const MAX_SOURCE = 64 * 1024;
const MAX_CASES = 8;
const MAX_CASE_INPUT = 1024 * 1024;

type TestState = 'pending' | 'running' | 'passed' | 'failed' | 'skipped';
interface TestResult {
  index: number;
  state: TestState;
  verdict?: Verdict;
  cpuMs?: number;
  memoryKb?: number;
}
interface JudgeReport {
  verdict: Verdict;
  detail: string;
  passed: number;
  total: number;
  failedTest?: number;
  cpuMs: number;
  wallMs: number;
  memoryKb: number;
  tests: TestResult[];
  raw: RunboxResult | null;
  compileOutput?: string;
  /** True when the judge saved the submission row itself. */
  saved?: boolean;
  submissionId?: string;
}
interface SubmissionJob {
  owner: string;
  status: 'queued' | 'compiling' | 'running' | 'done';
  tests: TestResult[];
  report?: JudgeReport;
  finishedAt?: number;
}

const jobs = new Map<string, SubmissionJob>();
const activeByOwner = new Map<string, number>();

// Finished submissions are kept for 10 minutes so the browser can collect them.
setInterval(() => {
  const cutoff = Date.now() - 10 * 60_000;
  for (const [id, j] of jobs) if (j.finishedAt && j.finishedAt < cutoff) jobs.delete(id);
}, 60_000).unref();

/* ------------------------------------------------------------- helpers */

interface Caller {
  key: string;
  user: AuthUser | null;
}

async function authenticate(req: http.IncomingMessage): Promise<Caller> {
  const judgeKey = String(req.headers['x-judge-key'] ?? '');
  if (config.apiKey && judgeKey) {
    const a = Buffer.from(judgeKey);
    const b = Buffer.from(config.apiKey);
    if (a.length === b.length && timingSafeEqual(a, b)) {
      // The calling app may name its own user, so each one gets their own run slots.
      const who = String(req.headers['x-judge-user'] ?? '').trim().slice(0, 128);
      return { key: who ? `app:${who}` : 'app', user: null };
    }
    throw new HttpError(401, 'The judge key is wrong.');
  }
  const auth = String(req.headers.authorization ?? '');
  const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  if (SUPABASE) {
    const user = token ? await userFromToken(token) : null;
    if (!user) throw new HttpError(401, 'Sign in to run code.');
    return { key: user.id, user };
  }
  if (config.apiKey) throw new HttpError(401, 'Send X-Judge-Key.');
  // No Supabase and no key: an open judge for local development.
  return { key: req.socket.remoteAddress ?? 'local', user: null };
}

function cors(req: http.IncomingMessage, res: http.ServerResponse) {
  const origin = String(req.headers.origin ?? '').replace(/\/+$/, '');
  if (!origin) return;
  const any = config.allowedOrigins.includes('*');
  if (any || config.allowedOrigins.includes(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Judge-Key, X-Judge-User');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Max-Age', '600');
  }
}

function send(res: http.ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(body));
}

async function readJson(req: http.IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const c of req) {
    size += (c as Buffer).length;
    if (size > 10 * 1024 * 1024) throw new HttpError(413, 'The request is too large.');
    chunks.push(c as Buffer);
  }
  try {
    const v = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (v && typeof v === 'object' && !Array.isArray(v)) return v as Record<string, unknown>;
  } catch {
    /* fall through */
  }
  throw new HttpError(400, 'The body must be a JSON object.');
}

function parseCode(body: Record<string, unknown>): { language: Language; source: string } {
  const language = body.language as Language;
  if (!LANGUAGES.includes(language)) throw new HttpError(400, `language must be one of ${LANGUAGES.join(', ')}.`);
  const source = body.source;
  if (typeof source !== 'string' || !source.trim()) throw new HttpError(400, 'source is empty.');
  if (Buffer.byteLength(source) > MAX_SOURCE) throw new HttpError(413, 'source is over 64 KB.');
  return { language, source };
}

function claim(owner: string, max: number) {
  const n = activeByOwner.get(owner) ?? 0;
  if (n >= max) throw new HttpError(429, 'You already have code running. Wait for it to finish.');
  if (pool.queued > config.maxQueue) throw new HttpError(503, 'The judge is busy. Try again in a minute.');
  activeByOwner.set(owner, n + 1);
  return () => {
    const left = (activeByOwner.get(owner) ?? 1) - 1;
    if (left > 0) activeByOwner.set(owner, left);
    else activeByOwner.delete(owner);
  };
}

/* ---------------------------------------------------------------- /run */

async function handleRun(caller: Caller, body: Record<string, unknown>) {
  const { language, source } = parseCode(body);
  const limits: Limits = body.problemId != null ? await getProblem(Number(body.problemId), caller.user) : DEFAULT_LIMITS;
  const raw = Array.isArray(body.cases) ? body.cases : [];
  if (!raw.length) throw new HttpError(400, 'Send at least one case.');
  if (raw.length > MAX_CASES) throw new HttpError(400, `Send at most ${MAX_CASES} cases.`);
  // Each case is an input string, or { input, output } to compare against.
  const cases = raw.map((c) => {
    const input = typeof c === 'string' ? c : String((c as { input?: unknown })?.input ?? '');
    const out = typeof c === 'string' ? null : (c as { output?: unknown })?.output;
    const expected = typeof out === 'string' && out.trim() !== '' ? out : null;
    if (Buffer.byteLength(input) > MAX_CASE_INPUT) throw new HttpError(413, 'A case input is over 1 MB.');
    return { input, expected };
  });

  const release = claim(caller.key, 2);
  const job = await compile(language, source).catch((e) => {
    release();
    throw e;
  });
  try {
    if (job.compileError !== undefined) return { verdict: 'CE', compileOutput: job.compileError, cases: [] };
    if (job.internalError !== undefined) throw new HttpError(500, `The sandbox failed: ${job.internalError}`);
    const results = [];
    for (const [index, c] of cases.entries()) {
      const r = await runCase(job, c.input, c.expected, limits);
      results.push({
        index,
        passed: r.verdict === 'AC',
        verdict: r.verdict,
        stdout: clip(r.stdout),
        expected: c.expected ?? '',
        stderr: clip(r.stderr, 8000) || undefined,
        cpuMs: r.cpuMs,
        memoryKb: r.memoryKb,
      });
    }
    const firstFail = results.find((c) => !c.passed);
    return { verdict: firstFail ? firstFail.verdict : 'AC', cases: results };
  } finally {
    release();
    await job.cleanup();
  }
}

/* -------------------------------------------------------- /submissions */

async function handleSubmit(caller: Caller, body: Record<string, unknown>) {
  const { language, source } = parseCode(body);
  const problem = await getProblem(Number(body.problemId), caller.user);
  const tests = await problem.tests();
  if (!tests.length) throw new HttpError(409, 'This problem has no tests to judge against.');
  const filePath = typeof body.filePath === 'string' && caller.user && body.filePath.startsWith(`${caller.user.id}/`) ? body.filePath : null;

  const release = claim(caller.key, 1);
  const id = randomUUID();
  const sub: SubmissionJob = {
    owner: caller.key,
    status: 'queued',
    tests: tests.map((_, i) => ({ index: i + 1, state: 'pending' })),
  };
  jobs.set(id, sub);

  const finish = async (report: JudgeReport) => {
    if (caller.user && SUPABASE) {
      try {
        await insert('submissions', {
          id,
          user_id: caller.user.id,
          problem_id: problem.id,
          language,
          verdict: report.verdict,
          cpu_ms: report.cpuMs,
          memory_kb: report.memoryKb,
          failed_test: report.failedTest ?? null,
          source,
          file_path: filePath,
        });
        report.saved = true;
        report.submissionId = id;
      } catch (e) {
        console.error(`saving submission ${id} failed:`, e);
      }
    }
    sub.report = report;
    sub.tests = report.tests;
    sub.status = 'done';
    sub.finishedAt = Date.now();
  };

  void (async () => {
    sub.status = 'compiling';
    const job = await compile(language, source);
    try {
      const total = tests.length;
      if (job.compileError !== undefined || job.internalError !== undefined) {
        const ce = job.compileError !== undefined;
        await finish({
          verdict: ce ? 'CE' : 'IE',
          detail: ce ? 'Compilation failed, so no tests were run.' : `The sandbox could not compile the code (${job.internalError}). Try again.`,
          passed: 0, total, cpuMs: 0, wallMs: 0, memoryKb: 0,
          tests: sub.tests.map((t) => ({ ...t, state: 'skipped' })),
          raw: null,
          compileOutput: job.compileError,
        });
        return;
      }
      sub.status = 'running';
      let peakCpu = 0, peakWall = 0, peakMem = 0;
      let last: RunboxResult | null = null;
      for (let i = 0; i < total; i++) {
        sub.tests[i] = { index: i + 1, state: 'running' };
        const r = await runCase(job, tests[i].input, tests[i].output, problem);
        last = r.raw;
        peakCpu = Math.max(peakCpu, r.cpuMs);
        peakWall = Math.max(peakWall, r.wallMs);
        peakMem = Math.max(peakMem, r.memoryKb);
        if (r.verdict !== 'AC') {
          sub.tests[i] = { index: i + 1, state: 'failed', verdict: r.verdict, cpuMs: r.cpuMs, memoryKb: r.memoryKb };
          for (let j = i + 1; j < total; j++) sub.tests[j] = { index: j + 1, state: 'skipped' };
          await finish({
            verdict: r.verdict,
            detail: failureDetail(r.verdict, i + 1, problem, r.raw),
            passed: i, total, failedTest: i + 1,
            cpuMs: r.cpuMs, wallMs: r.wallMs, memoryKb: r.memoryKb,
            tests: sub.tests.map((t) => ({ ...t })),
            raw: r.raw,
          });
          return;
        }
        sub.tests[i] = { index: i + 1, state: 'passed', verdict: 'AC', cpuMs: r.cpuMs, memoryKb: r.memoryKb };
      }
      await finish({
        verdict: 'AC',
        detail: `All ${total} tests passed in the sandbox.`,
        passed: total, total,
        cpuMs: peakCpu, wallMs: peakWall, memoryKb: peakMem,
        tests: sub.tests.map((t) => ({ ...t })),
        raw: last,
      });
    } finally {
      release();
      await job.cleanup();
    }
  })().catch(async (e) => {
    console.error(`submission ${id} crashed:`, e);
    await finish({
      verdict: 'IE', detail: 'The judge hit an internal error. Try again.',
      passed: 0, total: sub.tests.length, cpuMs: 0, wallMs: 0, memoryKb: 0, tests: sub.tests, raw: null,
    });
  });

  return { id };
}

function handleStatus(caller: Caller, id: string) {
  const sub = jobs.get(id);
  if (!sub || sub.owner !== caller.key) throw new HttpError(404, 'That submission was not found.');
  return { status: sub.status, tests: sub.tests, report: sub.report };
}

/* -------------------------------------------------------------- server */

const server = http.createServer(async (req, res) => {
  cors(req, res);
  if (req.method === 'OPTIONS') {
    res.writeHead(204).end();
    return;
  }
  const url = new URL(req.url ?? '/', 'http://judge');
  try {
    if (req.method === 'GET' && url.pathname === '/health') {
      send(res, 200, { ok: true, workers: config.workers, busy: pool.busy, queued: pool.queued, supabase: SUPABASE });
      return;
    }
    if (req.method === 'POST' && url.pathname === '/run') {
      const caller = await authenticate(req);
      send(res, 200, await handleRun(caller, await readJson(req)));
      return;
    }
    if (req.method === 'POST' && url.pathname === '/submissions') {
      const caller = await authenticate(req);
      send(res, 202, await handleSubmit(caller, await readJson(req)));
      return;
    }
    const m = /^\/submissions\/([0-9a-f-]{36})$/.exec(url.pathname);
    if (req.method === 'GET' && m) {
      const caller = await authenticate(req);
      send(res, 200, handleStatus(caller, m[1]));
      return;
    }
    send(res, 404, { error: 'Not found.' });
  } catch (e) {
    if (e instanceof HttpError) {
      send(res, e.status, { error: e.message });
    } else {
      console.error(e);
      send(res, 500, { error: 'The judge hit an internal error.' });
    }
  }
});

for (const [what, p] of [['runbox', config.runbox], ['rootfs', config.rootfs]] as const) {
  if (!fs.existsSync(p)) console.warn(`warning: ${what} not found at ${p}`);
}
server.listen(config.port, () => {
  console.log(`Code+ judge on :${config.port} (${config.workers} workers, supabase ${SUPABASE ? 'on' : 'off'}, rootfs ${config.rootfs})`);
});
