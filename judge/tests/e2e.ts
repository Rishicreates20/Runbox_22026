/**
 * End-to-end checks against a running judge: node tests/e2e.ts [http://localhost:8080]
 * Needs the server started without Supabase (an open local judge) or with JUDGE_API_KEY
 * set in the environment of both. Every built-in problem is judged with an independent
 * reference solution from tests/solutions, then broken programs check every verdict.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const base = (process.argv[2] ?? 'http://localhost:8080').replace(/\/+$/, '');
const here = path.dirname(fileURLToPath(import.meta.url));
const headers: Record<string, string> = { 'Content-Type': 'application/json' };
if (process.env.JUDGE_API_KEY) headers['X-Judge-Key'] = process.env.JUDGE_API_KEY;

async function post(p: string, body: unknown) {
  const res = await fetch(base + p, { method: 'POST', headers, body: JSON.stringify(body) });
  const json = await res.json();
  if (!res.ok) throw new Error(`${p} ${res.status}: ${JSON.stringify(json)}`);
  return json;
}

async function submit(problemId: number, language: string, source: string) {
  const t0 = Date.now();
  const { id } = await post('/submissions', { problemId, language, source });
  for (;;) {
    const s = await (await fetch(`${base}/submissions/${id}`, { headers })).json();
    if (s.status === 'done') return { ...s.report, seconds: (Date.now() - t0) / 1000 };
    await new Promise((r) => setTimeout(r, 300));
  }
}

let failed = 0;
function check(name: string, got: string, want: string, extra = '') {
  const ok = got === want;
  if (!ok) failed++;
  console.log(`[${ok ? 'PASS' : 'FAIL'}] ${name.padEnd(46)} got=${got.padEnd(4)} want=${want.padEnd(4)} ${extra}`);
}

const LANG: Record<string, string> = { '.cpp': 'cpp', '.c': 'c', '.py': 'py' };
const dir = path.join(here, 'solutions');
for (const f of fs.readdirSync(dir).sort((a, b) => parseInt(a) - parseInt(b))) {
  const r = await submit(parseInt(f), LANG[path.extname(f)], fs.readFileSync(path.join(dir, f), 'utf8'));
  check(`reference ${f}`, r.verdict, 'AC', `${r.passed}/${r.total} tests, peak ${r.cpuMs.toFixed(0)} ms, ${r.seconds.toFixed(1)} s ${r.detail}`);
}

const sum = (x: string) => `#include <bits/stdc++.h>\nint main(){${x}}`;
const broken: [string, number, string, string, string][] = [
  ['starter code prints nothing', 42, 'cpp', sum('return 0;'), 'WA'],
  ['always YES', 42, 'py', 'import sys\nt=int(input())\nprint("\\n".join(["YES"]*t))', 'WA'],
  ['syntax error (C++)', 71, 'cpp', sum('int x = ; return 0;'), 'CE'],
  ['syntax error (Python)', 71, 'py', 'print(1', 'CE'],
  ['O(n^2) prefix sums', 88, 'cpp', sum('int n,q;scanf("%d %d",&n,&q);std::vector<long long>a(n);for(auto&x:a)scanf("%lld",&x);while(q--){int l,r;scanf("%d %d",&l,&r);long long s=0;for(int i=l-1;i<r;i++)s+=a[i];for(int rep=0;rep<50;rep++)s+=0*a[rep%n];printf("%lld\\n",s);}'), 'TLE'],
  ['infinite loop', 94, 'c', '#include <stdio.h>\nint main(void){volatile int x=0;for(;;)x++;}', 'TLE'],
  ['allocates 1 GiB (128 MB limit)', 71, 'cpp', sum('std::vector<char> v(1<<30, 1); printf("%d\\n", v[12345]);'), 'MLE'],
  ['null pointer write', 63, 'cpp', sum('int *p = nullptr; *p = 1; return 0;'), 'RE'],
  ['Python exception', 63, 'py', 'raise ValueError("boom")', 'RE'],
  ['int overflow on totals (int not long long)', 88, 'cpp', sum('int n,q;scanf("%d %d",&n,&q);std::vector<int>p(n+1);for(int i=1;i<=n;i++){int x;scanf("%d",&x);p[i]=p[i-1]+x;}while(q--){int l,r;scanf("%d %d",&l,&r);printf("%d\\n",p[r]-p[l-1]);}'), 'WA'],
  ['tries to open a socket and mount', 94, 'c', '#include <sys/mount.h>\nint main(void){mount("x","/box","tmpfs",0,0);return 0;}', 'SV'],
];
for (const [name, pid, lang, src, want] of broken) {
  const r = await submit(pid, lang, src);
  check(name, r.verdict, want, r.detail);
}

// /run with custom input and no expected output, the way another app would call it.
const run = await post('/run', { language: 'py', source: 'print(sum(map(int, input().split())))', cases: ['2 40', { input: '1 1', output: '3' }] });
check('/run custom input, no problem', `${run.cases[0].verdict}:${run.cases[0].stdout.trim()}`, 'AC:42');
check('/run compares when output is given', run.cases[1].verdict, 'WA');

console.log(failed ? `\n${failed} check(s) failed` : '\nall checks passed');
process.exit(failed ? 1 : 0);
