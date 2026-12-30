import { spawn } from 'node:child_process';
import { config } from './config.ts';

/** The JSON object runbox prints for one run (see the repo README). */
export interface RunboxResult {
  verdict: 'OK' | 'TLE' | 'MLE' | 'RE' | 'SV' | 'OLE' | 'IE';
  detail: string;
  exit_code: number | null;
  signal: string | null;
  cpu_time_ms: number;
  wall_time_ms: number;
  memory_kb: number;
  cgroup: 'v1' | 'v2';
  stdout_b64?: string;
  stdout_truncated?: boolean;
  stderr_b64?: string;
}

export interface RunboxJob {
  /** host path -> sandbox path */
  files: [string, string][];
  argv: string[];
  stdinB64File?: string;
  timeMs: number;
  wallMs?: number;
  memMb: number;
  outputMb: number;
  pids?: number;
}

/** A small FIFO semaphore, so at most `config.workers` sandboxes run at once. */
class Pool {
  private active = 0;
  private waiting: (() => void)[] = [];
  private readonly size: number;
  constructor(size: number) {
    this.size = size;
  }
  get busy() {
    return this.active;
  }
  get queued() {
    return this.waiting.length;
  }
  async use<T>(fn: () => Promise<T>): Promise<T> {
    if (this.active >= this.size) await new Promise<void>((r) => this.waiting.push(r));
    this.active++;
    try {
      return await fn();
    } finally {
      this.active--;
      this.waiting.shift()?.();
    }
  }
}

export const pool = new Pool(config.workers);

export function runbox(job: RunboxJob): Promise<RunboxResult> {
  const args = [
    '--rootfs', config.rootfs,
    '--time', String(job.timeMs),
    '--mem', `${job.memMb}M`,
    '--output', `${job.outputMb}M`,
    '--pids', String(job.pids ?? 64),
    '--workroot', config.jobsDir + '/runbox',
  ];
  if (job.wallMs) args.push('--wall', String(job.wallMs));
  if (config.cgroupParent) args.push('--cgroup-parent', config.cgroupParent);
  if (job.stdinB64File) args.push('--stdin-b64', job.stdinB64File);
  for (const [src, dst] of job.files) args.push('--file', `${src}:${dst}`);
  args.push('--', ...job.argv);

  return pool.use(
    () =>
      new Promise<RunboxResult>((resolve) => {
        const child = spawn(config.runbox, args, { stdio: ['ignore', 'pipe', 'pipe'] });
        const out: Buffer[] = [];
        const err: Buffer[] = [];
        child.stdout.on('data', (d: Buffer) => out.push(d));
        child.stderr.on('data', (d: Buffer) => err.push(d));
        const internal = (detail: string): RunboxResult => ({
          verdict: 'IE', detail, exit_code: null, signal: null, cpu_time_ms: 0, wall_time_ms: 0, memory_kb: 0, cgroup: 'v2',
        });
        child.on('error', (e) => resolve(internal(`could not start runbox: ${e.message}`)));
        child.on('close', () => {
          const text = Buffer.concat(out).toString('utf8').trim();
          try {
            resolve(JSON.parse(text) as RunboxResult);
          } catch {
            const why = Buffer.concat(err).toString('utf8').trim().slice(0, 500);
            resolve(internal(why || 'runbox printed no verdict'));
          }
        });
      }),
  );
}

export const decode = (b64: string | undefined): string => (b64 ? Buffer.from(b64, 'base64').toString('utf8') : '');
