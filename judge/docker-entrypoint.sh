#!/bin/sh
# With cgroup v2, a cgroup that holds processes can't hand controllers to its
# children. Move everything into /init and give runbox its own /jobs subtree.
set -e
cg=/sys/fs/cgroup
if [ -f "$cg/cgroup.controllers" ] && [ -z "${RUNBOX_CGROUP_PARENT:-}" ]; then
  mkdir -p "$cg/init"
  for p in $(cat "$cg/cgroup.procs"); do echo "$p" > "$cg/init/cgroup.procs" 2>/dev/null || true; done
  echo "+memory +pids +cpu" > "$cg/cgroup.subtree_control"
  mkdir -p "$cg/jobs"
  export RUNBOX_CGROUP_PARENT="$cg/jobs"
fi
# OverlayFS can't put a job's upperdir on the container's own overlay root,
# so per-job directories live on a tmpfs.
jobs=${JUDGE_JOBS_DIR:-/tmp/codeplus-jobs}
mkdir -p "$jobs"
if [ "$(stat -f -c %T "$jobs")" = "overlayfs" ]; then
  mount -t tmpfs -o "size=${JUDGE_JOBS_TMPFS:-2g},mode=0711" tmpfs "$jobs"
fi
export JUDGE_JOBS_DIR="$jobs"
exec "$@"
