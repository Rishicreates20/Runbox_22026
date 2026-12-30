import sys
s = sys.stdin.readline().strip()
lead = len(s) - len(s.lstrip("L"))
trail = len(s) - len(s.rstrip("R"))
print(len(s) if lead == len(s) else lead + trail)
