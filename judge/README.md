# Code+ judge

The server that makes Code+ judge for real. It compiles every submission and runs it on the problem's hidden tests, each step inside [`runbox`](../README.md), and answers the API the web app's `RemoteJudge` already speaks.

```
make                                               # builds ../runbox
sudo ./scripts/make-judge-rootfs.sh /var/lib/runbox/judge-rootfs   # GCC 13 + Python 3.12, ~300 MB
cd judge && npm install && npm run gen-tests       # hidden tests for the built-in problems
sudo node src/server.ts                            # :8080, Node 22.18+ runs the TypeScript directly
node tests/e2e.ts http://localhost:8080            # 23 end-to-end checks
```

Or with Docker (the container has to be privileged, because runbox makes namespaces, mounts and cgroups):

```
docker build -f judge/Dockerfile -t codeplus-judge .
docker run -d --privileged --cgroupns=private -p 8080:8080 \
  -e SUPABASE_URL=https://xxxx.supabase.co -e SUPABASE_SERVICE_ROLE_KEY=... \
  -e ALLOWED_ORIGINS=https://your-codeplus-site codeplus-judge
```

It needs a real Linux machine or VM (a small VPS works). Serverless hosts such as Vercel can't run it, since they don't allow namespaces or cgroups.

## How a submission is judged

1. The source is copied into a fresh sandbox and compiled there: `g++ -O2 -std=c++17`, `gcc -O2 -std=c11 -lm`, or `python3 -m py_compile` (10 s CPU, 1 GB). A failure is **CE** with the compiler's message. The compiler runs in the sandbox too, so `#include "/etc/passwd"` and friends find nothing.
2. Each hidden test runs in its own sandbox with the problem's time, memory and output limits. runbox's verdict passes through (TLE, MLE, RE, SV, OLE, IE). On a clean exit the output is compared line by line, ignoring trailing spaces and trailing blank lines: **AC** or **WA**.
3. Judging stops at the first failed test. With Supabase configured, the judge saves the submission row itself.

The sandbox rootfs is built from dpkg's file lists of GCC, Python, coreutils and dash only, so none of the server's files or secrets are inside it. At most `JUDGE_WORKERS` sandboxes run at once; the rest wait in a queue. Each user may have one submission and two runs going at a time.

## Where tests come from

| Problem | Tests |
|---|---|
| Built-in (ids below 1000, in `web/src/data/problems.ts`) | `judge/data/<id>/<n>.in` and `.out`, made by `tests/generate.py`. Samples first, then edge cases, then random and maximum-size cases, with a fixed seed. Expected outputs come from Python reference solutions, and `tests/solutions/` holds separate C, C++ and Python solutions that the end-to-end test checks against them. |
| Created by an admin | The files in the private `testcases` bucket listed in `problem_tests`. |
| Imported from a PDF | The problem's samples. |

## API

| Method & path | Body | Response |
|---|---|---|
| `POST /run` | `{ language, source, cases, problemId? }`. Each case is an input string, or `{ input, output }` to compare with. Up to 8 cases. | `RunReport`: `{ verdict, compileOutput?, cases: [{ verdict, passed, stdout, expected, stderr?, cpuMs, memoryKb }] }` |
| `POST /submissions` | `{ problemId, language, source, filePath? }` | `{ id }` |
| `GET /submissions/:id` | | `{ status, tests, report? }`, polled until `status` is `done` |
| `GET /health` | | `{ ok, workers, busy, queued, supabase }` |

`language` is `cpp`, `c` or `py`. Without `problemId`, `/run` uses 2 s, 256 MB and 16 MB of output.

**Auth.** Code+ sends the signed-in user's Supabase access token as `Authorization: Bearer ...`; the judge checks it with Supabase Auth. Another app (for example StudyPilot) can instead send a shared secret as `X-Judge-Key`, set with `JUDGE_API_KEY`. Its submissions are judged but not saved to Code+'s history. It can also send `X-Judge-User` with its own id for the learner, so each learner gets their own limit of two runs and one submission at a time instead of sharing them. With neither Supabase nor a key configured the judge is open, which is only for local development.

```js
// From another app's backend. Keep the key on the server, never in browser code.
const res = await fetch('https://judge.example.com/run', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', 'X-Judge-Key': process.env.JUDGE_API_KEY, 'X-Judge-User': learnerId },
  body: JSON.stringify({
    language: 'py',
    source: 'print(sum(map(int, input().split())))',
    cases: [{ input: '2 40', output: '42' }],
  }),
});
const report = await res.json(); // { verdict: 'AC', cases: [{ verdict: 'AC', stdout: '42\n', ... }] }
```

## Settings

| Variable | Default | |
|---|---|---|
| `PORT` | `8080` | |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | | Turns on sign-in checks, admin and imported problems, and saving submissions. The service role key stays on this server. |
| `ALLOWED_ORIGINS` | `*` | Comma-separated sites allowed to call the API from a browser. |
| `JUDGE_API_KEY` | | Shared secret for other apps (`X-Judge-Key`). |
| `JUDGE_WORKERS` | CPU cores − 1, at most 4 | Sandboxes at once. |
| `RUNBOX_BIN`, `RUNBOX_ROOTFS`, `RUNBOX_CGROUP_PARENT` | `../runbox`, `/var/lib/runbox/judge-rootfs` | |
| `JUDGE_DATA_DIR`, `JUDGE_JOBS_DIR` | `judge/data`, `$TMPDIR/codeplus-jobs` | |

Point the web app at it with `VITE_JUDGE_URL=https://judge.example.com`. Once it is live with the service role key, apply `supabase/migrations/20261230090000_judge_server_saves_submissions.sql` so browsers can no longer write their own verdicts.
