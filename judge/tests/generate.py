#!/usr/bin/env python3
"""Generates the hidden tests for Code+'s built-in problems.

Usage: python3 judge/tests/generate.py OUTDIR

Writes OUTDIR/<problem id>/<n>.in and <n>.out. Every problem gets exactly as
many tests as its `hiddenTests` count in web/src/data/problems.ts: the
statement's samples first, then small edge cases, then random and maximum-size
cases. The seed is fixed, so the same tests come out on every machine.
Expected outputs come from the reference solutions below.
"""
import heapq
import os
import random
import sys
from collections import deque

# ---------------------------------------------------------------- solutions


def solve_42(inp):  # Bracket Balance
    lines = inp.split("\n")
    t = int(lines[0])
    pair = {")": "(", "]": "[", "}": "{"}
    out = []
    for s in lines[1 : 1 + t]:
        st = []
        ok = True
        for ch in s:
            if ch in "([{":
                st.append(ch)
            elif not st or st.pop() != pair[ch]:
                ok = False
                break
        out.append("YES" if ok and not st else "NO")
    return "\n".join(out)


def solve_57(inp):  # Island Bridges
    it = inp.split()
    n, m = int(it[0]), int(it[1])
    g = [[int(it[2 + r * m + c]) for c in range(m)] for r in range(n)]
    start = next((r, c) for r in range(n) for c in range(m) if g[r][c])
    dist = [[-1] * m for _ in range(n)]
    q = deque([start])
    first = [start]
    seen = {start}
    while q:  # flood the first island
        r, c = q.popleft()
        for dr, dc in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            a, b = r + dr, c + dc
            if 0 <= a < n and 0 <= b < m and g[a][b] and (a, b) not in seen:
                seen.add((a, b))
                first.append((a, b))
                q.append((a, b))
    q = deque(first)
    for r, c in first:
        dist[r][c] = 0
    while q:
        r, c = q.popleft()
        for dr, dc in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            a, b = r + dr, c + dc
            if 0 <= a < n and 0 <= b < m and dist[a][b] < 0:
                if g[a][b]:
                    return str(dist[r][c])
                dist[a][b] = dist[r][c] + 1
                q.append((a, b))
    raise ValueError("only one island")


def solve_63(inp):  # Rolling Median, smaller middle when even
    it = inp.split()
    n = int(it[0])
    lo, hi, out = [], [], []
    for i in range(n):
        x = int(it[1 + i])
        if not lo or x <= -lo[0]:
            heapq.heappush(lo, -x)
        else:
            heapq.heappush(hi, x)
        if len(lo) > len(hi) + 1:
            heapq.heappush(hi, -heapq.heappop(lo))
        elif len(hi) > len(lo):
            heapq.heappush(lo, -heapq.heappop(hi))
        out.append(-lo[0])
    return " ".join(map(str, out))


def solve_71(inp):  # Coin Ladder: start on the ground, land on rung n
    it = inp.split()
    n = int(it[0])
    NEG = float("-inf")
    prev2, prev1 = NEG, 0  # dp[-1], dp[0] (ground)
    for i in range(n):
        cur = int(it[1 + i]) + max(prev1, prev2)
        prev2, prev1 = prev1, cur
    return str(prev1)


def solve_88(inp):  # Prefix Lanterns
    it = inp.split()
    n, q = int(it[0]), int(it[1])
    pre = [0] * (n + 1)
    for i in range(n):
        pre[i + 1] = pre[i] + int(it[2 + i])
    out = []
    p = 2 + n
    for _ in range(q):
        l, r = int(it[p]), int(it[p + 1])
        p += 2
        out.append(str(pre[r] - pre[l - 1]))
    return "\n".join(out)


def solve_94(inp):  # Warehouse Robots: leading L's and trailing R's never stop
    s = inp.strip()
    lead = len(s) - len(s.lstrip("L"))
    trail = len(s) - len(s.rstrip("R"))
    if lead == len(s):
        return str(len(s))
    return str(lead + trail)


def solve_102(inp):  # Spiral Walk
    it = inp.split()
    n, m = int(it[0]), int(it[1])
    a = [[it[2 + r * m + c] for c in range(m)] for r in range(n)]
    top, bot, left, right = 0, n - 1, 0, m - 1
    out = []
    while top <= bot and left <= right:
        for c in range(left, right + 1):
            out.append(a[top][c])
        for r in range(top + 1, bot + 1):
            out.append(a[r][right])
        if top < bot:
            for c in range(right - 1, left - 1, -1):
                out.append(a[bot][c])
        if left < right:
            for r in range(bot - 1, top, -1):
                out.append(a[r][left])
        top, bot, left, right = top + 1, bot - 1, left + 1, right - 1
    return " ".join(out)


def solve_117(inp):  # Longest Calm Streak
    it = inp.split()
    n, k = int(it[0]), int(it[1])
    a = list(map(int, it[2 : 2 + n]))
    mx, mn = deque(), deque()
    best = lo = 0
    for i, x in enumerate(a):
        while mx and a[mx[-1]] <= x:
            mx.pop()
        mx.append(i)
        while mn and a[mn[-1]] >= x:
            mn.pop()
        mn.append(i)
        while a[mx[0]] - a[mn[0]] > k:
            lo += 1
            if mx[0] < lo:
                mx.popleft()
            if mn[0] < lo:
                mn.popleft()
        best = max(best, i - lo + 1)
    return str(best)


def solve_125(inp):  # Bitwise Lanterns: maximum XOR of a pair
    it = inp.split()
    n = int(it[0])
    a = list(map(int, it[1 : 1 + n]))
    ans = mask = 0
    for b in range(29, -1, -1):
        mask |= 1 << b
        want = ans | (1 << b)
        pref = {x & mask for x in a}
        if any((want ^ p) in pref for p in pref):
            ans = want
    return str(ans)


def solve_139(inp):  # Shortest Pipeline: Dijkstra on (station, free pipes used)
    it = inp.split()
    n, m, k = int(it[0]), int(it[1]), int(it[2])
    adj = [[] for _ in range(n + 1)]
    for e in range(m):
        u, v, w = int(it[3 + 3 * e]), int(it[4 + 3 * e]), int(it[5 + 3 * e])
        adj[u].append((v, w))
    INF = float("inf")
    dist = [[INF] * (k + 1) for _ in range(n + 1)]
    dist[1][0] = 0
    pq = [(0, 1, 0)]
    while pq:
        d, u, used = heapq.heappop(pq)
        if d > dist[u][used]:
            continue
        for v, w in adj[u]:
            if d + w < dist[v][used]:
                dist[v][used] = d + w
                heapq.heappush(pq, (d + w, v, used))
            if used < k and d < dist[v][used + 1]:
                dist[v][used + 1] = d
                heapq.heappush(pq, (d, v, used + 1))
    best = min(dist[n])
    return str(best) if best < INF else "-1"


# --------------------------------------------------------------- generators


def gen_42(r, size):
    t = {"tiny": 5, "small": 50, "mid": 2000, "max": 10**4}[size]
    total = {"tiny": 40, "small": 2000, "mid": 2 * 10**5, "max": 10**6}[size]
    per = max(1, total // t)
    lines = []
    for _ in range(t):
        ln = r.randint(1, per)
        if r.random() < 0.5:  # balanced, maybe with one corruption
            st, s = [], []
            for _ in range(ln):
                if st and (r.random() < 0.5 or len(s) + len(st) >= ln):
                    s.append({"(": ")", "[": "]", "{": "}"}[st.pop()])
                else:
                    o = r.choice("([{")
                    st.append(o)
                    s.append(o)
            while st:
                s.append({"(": ")", "[": "]", "{": "}"}[st.pop()])
            if r.random() < 0.4 and s:
                s[r.randrange(len(s))] = r.choice("()[]{}")
            lines.append("".join(s)[: max(1, per)])
        else:
            lines.append("".join(r.choice("()[]{}") for _ in range(ln)))
    return f"{t}\n" + "\n".join(lines)


def gen_57(r, size):
    n, m = {"tiny": (3, 4), "small": (30, 40), "mid": (300, 300), "max": (1000, 1000)}[size]
    while True:
        g = [[0] * m for _ in range(n)]

        def blob(cr, cc, cells, mark):
            pts = [(cr, cc)]
            g[cr][cc] = mark
            for _ in range(cells):
                pr, pc = r.choice(pts)
                dr, dc = r.choice(((1, 0), (-1, 0), (0, 1), (0, -1)))
                a, b = pr + dr, pc + dc
                if 0 <= a < n and 0 <= b < m and g[a][b] == 0:
                    g[a][b] = mark
                    pts.append((a, b))

        cells = max(1, n * m // 20)
        blob(r.randrange(n // 2 + 1), r.randrange(m // 2 + 1), r.randint(0, cells), 1)
        blob(r.randrange(n // 2, n), r.randrange(m // 2, m), r.randint(0, cells), 2)
        # Valid only if the two blobs never touch, so there are exactly two islands.
        touching = any(
            g[i][j] == 1 and 0 <= i + di < n and 0 <= j + dj < m and g[i + di][j + dj] == 2
            for i in range(n) for j in range(m)
            for di, dj in ((1, 0), (-1, 0), (0, 1), (0, -1))
        ) if n * m <= 10**5 else _touching_fast(g, n, m)
        if not touching:
            break
    body = "\n".join(" ".join("1" if x else "0" for x in row) for row in g)
    return f"{n} {m}\n{body}"


def _touching_fast(g, n, m):
    for i in range(n):
        row, nxt = g[i], g[i + 1] if i + 1 < n else None
        for j in range(m):
            v = row[j]
            if not v:
                continue
            if j + 1 < m and row[j + 1] and row[j + 1] != v:
                return True
            if nxt is not None and nxt[j] and nxt[j] != v:
                return True
    return False


def gen_63(r, size):
    n = {"tiny": r.randint(1, 6), "small": 100, "mid": 20000, "max": 2 * 10**5}[size]
    lim = 10**9 if size != "tiny" else 10
    a = [r.randint(-lim, lim) for _ in range(n)]
    return f"{n}\n" + " ".join(map(str, a))


def gen_71(r, size):
    n = {"tiny": r.randint(1, 4), "small": 100, "mid": 10**5, "max": 10**6}[size]
    a = [r.randint(-10**4, 10**4) for _ in range(n)]
    return f"{n}\n" + " ".join(map(str, a))


def gen_88(r, size):
    n = {"tiny": r.randint(1, 5), "small": 100, "mid": 20000, "max": 2 * 10**5}[size]
    q = {"tiny": 4, "small": 100, "mid": 20000, "max": 2 * 10**5}[size]
    a = [r.randint(0, 10**9) for _ in range(n)]
    qs = []
    for _ in range(q):
        l = r.randint(1, n)
        qs.append(f"{l} {r.randint(l, n)}")
    return f"{n} {q}\n" + " ".join(map(str, a)) + "\n" + "\n".join(qs)


def gen_94(r, size):
    n = {"tiny": r.randint(1, 6), "small": 200, "mid": 10**5, "max": 10**6}[size]
    s = "".join(r.choice("LR") for _ in range(n))
    if size != "tiny" and r.random() < 0.5:  # long runs at both ends
        k = r.randint(0, n // 3)
        s = "L" * k + s[k : n - k] + "R" * k
    return s


def gen_102(r, size):
    n, m = {"tiny": (r.randint(1, 3), r.randint(1, 3)), "small": (7, 11), "mid": (120, 80), "max": (500, 500)}[size]
    rows = [" ".join(str(r.randint(-1000, 1000)) for _ in range(m)) for _ in range(n)]
    return f"{n} {m}\n" + "\n".join(rows)


def gen_117(r, size):
    n = {"tiny": r.randint(1, 6), "small": 200, "mid": 10**5, "max": 10**6}[size]
    k = r.choice([0, r.randint(0, 10), r.randint(0, 10**9)])
    if r.random() < 0.5:  # random walk, so calm runs are long
        x, a = r.randint(0, 10**9), []
        for _ in range(n):
            x = min(10**9, max(0, x + r.randint(-5, 5)))
            a.append(x)
    else:
        a = [r.randint(0, 20 if size == "tiny" else 10**9) for _ in range(n)]
    return f"{n} {k}\n" + " ".join(map(str, a))


def gen_125(r, size):
    n = {"tiny": r.randint(2, 5), "small": 100, "mid": 20000, "max": 2 * 10**5}[size]
    a = [r.randrange(1 << 30) for _ in range(n)]
    return f"{n}\n" + " ".join(map(str, a))


def gen_139(r, size):
    n, m = {"tiny": (r.randint(2, 5), r.randint(1, 6)), "small": (50, 200), "mid": (2000, 10000), "max": (10**4, 5 * 10**4)}[size]
    k = r.randint(0, 10 if size != "tiny" else 2)
    edges = []
    if r.random() < 0.8:  # usually make station n reachable
        path = [1] + r.sample(range(2, n), min(n - 2, r.randint(0, 20))) + [n]
        for u, v in zip(path, path[1:]):
            if len(edges) < m:
                edges.append((u, v, r.randint(1, 10**6)))
    while len(edges) < m:
        u, v = r.randint(1, n), r.randint(1, n)
        if u != v:
            edges.append((u, v, r.randint(1, 10**6)))
    r.shuffle(edges)
    return f"{n} {m} {k}\n" + "\n".join(f"{u} {v} {w}" for u, v, w in edges)


# ------------------------------------------------------------------- driver

# id: (hidden test count, samples from the statement, fixed edge cases)
PROBLEMS = {
    42: (12, ["3\n([]{})\n([)]\n((", "1\n{[()()]}", "2\n)(\n[[]]"], ["1\n(", "1\n()", "3\n}\n[]{}()\n(((())))"]),
    57: (18, ["3 3\n1 1 0\n0 0 0\n0 0 1", "2 3\n1 0 1\n1 0 1"], ["2 2\n1 0\n0 1", "1 3\n1 0 1", "2 5\n1 0 0 0 1\n1 0 0 0 1"]),
    63: (20, ["5\n5 15 1 3 8"], ["1\n7", "2\n-3 -3", "4\n1000000000 -1000000000 0 0", "6\n1 2 3 4 5 6"]),
    71: (15, ["5\n3 -1 4 -2 5"], ["1\n-5", "2\n-1 -1", "3\n-10000 -10000 -10000", "4\n10000 -1 -1 10000"]),
    88: (10, ["5 3\n2 7 1 8 2\n1 3\n2 5\n4 4"], ["1 1\n1000000000\n1 1", "3 2\n0 0 0\n1 3\n2 2"]),
    94: (14, ["LLRLRRLR"], ["L", "R", "RL", "LR", "RRRLLL", "LLLL"]),
    102: (10, ["3 3\n1 2 3\n4 5 6\n7 8 9"], ["1 1\n5", "1 4\n1 2 3 4", "4 1\n1\n2\n3\n4", "2 3\n1 2 3\n4 5 6"]),
    117: (16, ["7 2\n4 6 5 9 8 8 7"], ["1 0\n5", "3 0\n2 2 2", "4 0\n1 2 3 4", "5 1000000000\n0 1000000000 5 7 1"]),
    125: (15, ["4\n3 10 5 25"], ["2\n0 0", "2\n0 1073741823", "3\n7 7 7"]),
    139: (22, ["4 4 1\n1 2 5\n2 4 5\n1 3 2\n3 4 10"], ["2 1 0\n1 2 7", "2 1 1\n1 2 7", "3 1 0\n1 2 5", "3 3 0\n1 2 1\n2 3 1\n1 3 5"]),
}

SOLVE = {pid: globals()[f"solve_{pid}"] for pid in PROBLEMS}
GEN = {pid: globals()[f"gen_{pid}"] for pid in PROBLEMS}


def main():
    out = sys.argv[1] if len(sys.argv) > 1 else "judge/data"
    for pid, (count, samples, edges) in PROBLEMS.items():
        r = random.Random(20261230 + pid)
        inputs = samples + edges
        rest = count - len(inputs)
        sizes = ["tiny"] * (rest // 4) + ["small"] * (rest // 4) + ["mid"] * (rest - 2 * (rest // 4) - 2) + ["max"] * 2
        for s in sizes[:rest]:
            inputs.append(GEN[pid](r, s))
        assert len(inputs) == count, (pid, len(inputs), count)
        d = os.path.join(out, str(pid))
        os.makedirs(d, exist_ok=True)
        for i, inp in enumerate(inputs, 1):
            with open(os.path.join(d, f"{i}.in"), "w") as f:
                f.write(inp + "\n")
            with open(os.path.join(d, f"{i}.out"), "w") as f:
                f.write(SOLVE[pid](inp) + "\n")
        print(f"problem {pid}: {count} tests")


if __name__ == "__main__":
    main()
