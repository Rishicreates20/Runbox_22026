import sys
it = sys.stdin.read().split()
n, m = int(it[0]), int(it[1])
a = [it[2 + r * m: 2 + (r + 1) * m] for r in range(n)]
out = []
t, b, l, r = 0, n - 1, 0, m - 1
while t <= b and l <= r:
    out += a[t][l:r + 1]
    out += [a[i][r] for i in range(t + 1, b + 1)]
    if t < b:
        out += a[b][l:r][::-1]
    if l < r:
        out += [a[i][l] for i in range(b - 1, t, -1)]
    t, b, l, r = t + 1, b - 1, l + 1, r - 1
print(" ".join(out))
